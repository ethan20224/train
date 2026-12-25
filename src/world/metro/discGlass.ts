import * as THREE from 'three';
import { farmed } from '../../core/farm';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import { DISC, DISC_GLASS as DG, GANGWAY, MEGA_LIFT as ML, OCULUS } from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { sweep, v3, type Frame, type P2 } from '../concourse/geo';
import { bare, filleted, mastFrame, planSlab, plate, rbox } from './megaLift';
import { voidMaterial } from './threshold/glbParts';

/**
 * The glass enclosure of the Sinking Floor at the hall: a cylinder of clear safety glass in white steel standing in the oculus round the
 * docked disc, open to the ceiling, with sliding doors at the end of the gangway and a sleeve of the same glass hanging below the floor.
 * The mega-lift's machine sits on its rim, in the open:
 *  - doors: one gear between two racks (one per leaf) over the doorway, so the leaves can only part together;
 *  - hoist: from the car's crown, over each guide arm, two ropes rise inside the tube to a pair of sheaves on the rim and come down on the
 *    mast, in line with the ropes of the counterweights that hang there;
 *  - line shaft: joins the four inner sheaves round the rim; at the east, north and west it drives, geared down, a chain loop with a weight
 *    that climbs the outside of the glass while the disc sinks;
 *  - docking: over each arm a pin and two claws take hold of a lug on the arm.
 *
 * Parts are modelled in the mast frame (x = distance from the axis, y = height, z = along the circle; `mastFrame`). Everything that moves is
 * one mesh per material: each vertex carries its pivot, axis and rates, and `uDrive` = (disc height, door angle, clamps) moves it.
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;
const SOUTH = Math.PI * 1.5;
const UP = v3(0, 1, 0);
const rad = (d: number): number => (d * Math.PI) / 180;

// ---------------------------------------------------------------------------------------------
// the machine: every ratio and centre in one place (scripts/disc-glass-test.ts checks that it meshes)
// ---------------------------------------------------------------------------------------------
const RS = 0.2;
const ROPE_X = 3.53, SHAFT_R = ROPE_X + RS, SHAFT_Y = 2.98;
/** Chain sprocket: teeth, pitch, and the radius the chain runs on. */
const CHAIN = { teeth: 9, pitch: 0.07, links: 340 } as const;
const CR = (CHAIN.teeth * CHAIN.pitch) / TAU;
const PINION = 12, WHEEL = 46, GEAR_M = 0.01;
const GEAR_DIST = ((PINION + WHEEL) * GEAR_M) / 2;
const CHAIN_X = 3.9 + CR;
const CHAIN_TOP = SHAFT_Y - Math.sqrt(GEAR_DIST ** 2 - (SHAFT_R - CHAIN_X) ** 2);
const CHAIN_H = (CHAIN.links * CHAIN.pitch - TAU * CR) / 2;
/** Chain (and weight) travel per metre of the disc's. */
const CHAIN_RATE = ((PINION / WHEEL) * CR) / RS;
const DOOR_M = 0.016, DOOR_Z = 20, DOOR_GEAR_R = (DOOR_Z * DOOR_M) / 2;
const RACK_R = 3.86, DOOR_Y = 2.61;

export const DISC_MACHINE = {
  sheaveR: RS, ropeR: ROPE_X, ropeZ: 0.022, shaft: { r: SHAFT_R, y: SHAFT_Y }, outerSheaveR: 5.08 - RS,
  /** Rope sockets on the car's crown, and the docking lug on the guide arm (heights relative to the car's floor). */
  anchorY: 2.55, lug: { r: 3.8, y: 0.06, headR: 0.036 },
  chain: { ...CHAIN, r: CR, x: CHAIN_X, yTop: CHAIN_TOP, yBottom: CHAIN_TOP - CHAIN_H, rate: CHAIN_RATE },
  gears: { pinion: PINION, wheel: WHEEL, m: GEAR_M, distance: GEAR_DIST },
  door: { m: DOOR_M, teeth: DOOR_Z, gearR: DOOR_GEAR_R, rackR: RACK_R, y: DOOR_Y },
  weight: { r: 3.9, half: 0.065, height: 1.3, yDocked: -7.85 },
  /** Stroke of the locking pin, swing of the claws. */
  lock: { stroke: 0.15, swing: rad(48) },
} as const;
const DM = DISC_MACHINE;

/** Azimuths of the guide arms, and of the chain weights (east, north, west). */
const ARMS = ML.azimuthsDeg.map(rad);
const CHAINS = [0, Math.PI / 2, Math.PI];

/** Height of a chain weight's centre for a disc height: down while the disc is at the hall, up while it is away. */
export const chainWeightY = (discY: number): number => DM.weight.yDocked - discY * CHAIN_RATE;
/** Angle (rad) each door leaf has slid for a door phase: ease in and out. */
export const doorAngle = (phase: number): number => rad(DG.slideDeg) * phase * phase * (3 - 2 * phase);

// ---------------------------------------------------------------------------------------------
// moving parts: per-vertex kinematics
// ---------------------------------------------------------------------------------------------
type V = readonly [number, number, number];
interface Motion {
  /** A point on the axis of rotation and its direction, in the frame the part is placed with (default: the oculus axis). */
  pivot?: V; axis?: V;
  /** Angle per metre of disc height, per radian of door angle, per unit of the clamps. */
  spin?: V;
  /** Rise (m) per the same three. */
  lift?: V;
}
const uDrive = { value: new THREE.Vector3() };
const uDoorGlow = { value: new THREE.Vector3(0.42, 0.36, 0.27) };
const ZERO: V = [0, 0, 0];

function kinematic(mat: THREE.MeshStandardMaterial, withDoorGlow = false): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uDrive = uDrive;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aPivot; attribute vec3 aAxis; attribute vec3 aSpin; attribute vec3 aLift;${withDoorGlow ? ' attribute float aDoorGlow; varying float vDoorGlow;' : ''}
uniform vec3 uDrive;
vec3 kTurn(vec3 v, float a) { float c = cos(a), s = sin(a); return v * c + cross(aAxis, v) * s + aAxis * dot(aAxis, v) * (1.0 - c); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  float kA = dot(aSpin, uDrive);\n  objectNormal = kTurn(objectNormal, kA);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed = aPivot + kTurn(transformed - aPivot, kA);\n  transformed.y += dot(aLift, uDrive);${withDoorGlow ? '\n  vDoorGlow = aDoorGlow;' : ''}`);
    if (withDoorGlow) {
      shader.uniforms.uDoorGlow = uDoorGlow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uDoorGlow;\nvarying float vDoorGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  if (vDoorGlow > 0.5) { totalEmissiveRadiance += uDoorGlow; diffuseColor.rgb = vec3(0.06); }');
    }
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|discMachine${withDoorGlow ? 'G' : ''}`;
}

/** Clear face on, reflecting toward grazing angles (Schlick), so the cylinder shows its curve; polished pane edges (`edges`: vertex colour 0) show pale green. `rim`: strength and power. */
export function glazing(mat: THREE.MeshPhysicalMaterial, edges = true, rim: readonly [number, number] = [0.5, 4]): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${edges ? 'attribute vec3 color;\n' : ''}varying float vEdge;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vEdge = ${edges ? '1.0 - color.r' : '0.0'};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEdge;')
      .replace('#include <opaque_fragment>', `{
    float gzF = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), ${rim[1].toFixed(2)});
    diffuseColor.a = mix(diffuseColor.a + ${rim[0].toFixed(2)} * gzF, 0.55, vEdge);
    outgoingLight = mix(outgoingLight, outgoingLight * 0.5 + vec3(0.26, 0.36, 0.31), vEdge);
  }
  #include <opaque_fragment>`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|discGlazing${edges ? 'E' : ''}${rim.join('/')}`;
}

type RGB = readonly [number, number, number];
const SATIN: RGB = [0.7, 0.7, 0.69], BRIGHT: RGB = [0.86, 0.86, 0.85], GUN: RGB = [0.15, 0.155, 0.165], WHITE: RGB = [1, 1, 1], CHAMPAGNE_BRASS: RGB = [0.78, 0.63, 0.36];

/** Collects parts of one material: position, normal and colour; `moving` bags also carry the motion attributes and optional door seam glow flag. */
class Bag {
  private readonly parts: THREE.BufferGeometry[] = [];
  constructor(private readonly moving = false) {}
  add(g: THREE.BufferGeometry, M: THREE.Matrix4 | null = null, rgb: RGB = SATIN, k: Motion = {}, glow = 0): this {
    const o = bare(g.clone());
    if (M) o.applyMatrix4(M);
    const n = o.getAttribute('position').count;
    const fill = (name: string, v: V | RGB): void => {
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set(v, i * 3);
      o.setAttribute(name, new THREE.BufferAttribute(a, 3));
    };
    fill('color', rgb);
    if (this.moving) {
      const p = k.pivot ? v3(...k.pivot) : v3(CX, 0, CZ), a = v3(...(k.axis ?? [0, 1, 0]));
      if (M && k.pivot) { p.applyMatrix4(M); a.transformDirection(M); }
      fill('aPivot', [p.x, p.y, p.z]); fill('aAxis', [a.x, a.y, a.z]); fill('aSpin', k.spin ?? ZERO); fill('aLift', k.lift ?? ZERO);
      o.setAttribute('aDoorGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1));
    }
    this.parts.push(o);
    return this;
  }
  merge(): THREE.BufferGeometry { return mergeGeometries(this.parts, false)!; }
}

// ---------------------------------------------------------------------------------------------
// shapes
// ---------------------------------------------------------------------------------------------
const arcFrames = (r: number, y: number, a0: number, a1: number, stepDeg = 2.5): Frame[] => {
  const n = Math.max(1, Math.ceil((a1 - a0) / rad(stepDeg) - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a0 + ((a1 - a0) * i) / n, e = v3(Math.cos(t), 0, Math.sin(t));
    return { o: v3(CX + r * e.x, y, CZ + r * e.z), a: e, b: UP.clone() };
  });
};
/** Rounded-rectangle section: radial x0..x1, height y0..y1 (offsets from the arc's radius and height). */
const box2 = (x0: number, x1: number, y0: number, y1: number, r: number, seg = 3): P2[] => filleted([[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]], seg);
/** A bar of section `p` bent round the axis from a0 to a1 (world space). */
const arcBar = (p: P2[], r: number, a0: number, a1: number, step?: number): THREE.BufferGeometry => bare(sweep(p, arcFrames(r, 0, a0, a1, step), { closed: true, caps: true }));

type Axis = 'x' | 'y' | 'z';
/** Turned part: profile [radius, along the axis], centred at (x, y, z). */
function turned(p: ReadonlyArray<readonly [number, number]>, axis: Axis, x: number, y: number, z: number, seg = 24): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), seg);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return bare(g);
}
/** Solid cylinder with chamfered ends, from `a` to `b` along the axis. */
const rod = (r: number, a: number, b: number, axis: Axis, x: number, y: number, z: number, seg = 20, ch = Math.min(0.004, r * 0.25)): THREE.BufferGeometry =>
  turned([[0, a], [r - ch, a], [r - ch, a], [r, a + ch], [r, a + ch], [r, b - ch], [r, b - ch], [r - ch, b], [r - ch, b], [0, b]], axis, x, y, z, seg);
const circle = (r: number, x = 0, y = 0, n = 20): P2[] => Array.from({ length: n }, (_, i): P2 => [x + r * Math.cos((i / n) * TAU), y + r * Math.sin((i / n) * TAU)]);

/** Tooth in modules: half-widths at tip and root, height above and below the pitch line. Slim enough that the straight flanks never bite. */
const TOOTH = { tip: 0.34, root: 0.95, add: 0.95, ded: 1.2 } as const;
/** Gear blank with straight-flanked teeth; tooth 0 points along +x. */
export function gearOutline(z: number, m: number): P2[] {
  const rp = (z * m) / 2, ra = rp + TOOTH.add * m, rf = rp - TOOTH.ded * m;
  const tip = (TOOTH.tip * m) / ra, root = (TOOTH.root * m) / rf;
  return Array.from({ length: z }, (_, i) => (i / z) * TAU).flatMap((c): P2[] =>
    ([[rf, -root], [ra, -tip], [ra, tip], [rf, root]] as const).map(([r, a]): P2 => [r * Math.cos(c + a), r * Math.sin(c + a)]));
}
/** Spur gear about z at the origin, webbed, with a raised hub. */
function gear(z: number, m: number, t: number, bore: number, holes: number): THREE.BufferGeometry[] {
  const rf = (z * m) / 2 - 1.2 * m, hub = bore * 2, rim = rf - 0.9 * m * 1.6;
  const mid = (hub + rim) / 2, hr = Math.min((rim - hub) / 2 - 0.004, (Math.PI * mid) / holes - 0.006);
  const cut = holes > 0 ? Array.from({ length: holes }, (_, i) => circle(hr, mid * Math.cos(((i + 0.5) / holes) * TAU), mid * Math.sin(((i + 0.5) / holes) * TAU), 18)) : [];
  return [plate(gearOutline(z, m), t, 0, 0.0018, cut), rod(hub, -t / 2 - 0.008, t / 2 + 0.008, 'z', 0, 0, 0, 24)];
}
/** Chain sprocket about z at the origin; the first roller seat points along `a0`. */
function sprocketOutline(a0: number): P2[] {
  const step = TAU / CHAIN.teeth, seat = 0.0165;
  return Array.from({ length: CHAIN.teeth }, (_, i) => a0 + i * step).flatMap((c): P2[] => {
    const out: P2[] = [];
    for (let k = -2; k <= 2; k++) { const b = c + Math.PI + (k / 2) * 1.25; out.push([CR * Math.cos(c) + seat * Math.cos(b), CR * Math.sin(c) + seat * Math.sin(b)]); }
    // `b` sweeps the inner side of the roller; the tooth tip follows, half a step on
    for (const d of [0.4, 0.6]) out.push([(CR + 0.019) * Math.cos(c + d * step), (CR + 0.019) * Math.sin(c + d * step)]);
    return out;
  });
}
/** Two-groove rope sheave about z at the origin: grooved rim, six spokes, hub. */
function sheave(): THREE.BufferGeometry[] {
  const g = DM.ropeZ, w = 0.036;
  const rim = turned([
    [RS - 0.034, -w], [RS + 0.012, -w], [RS + 0.014, -w + 0.004], [RS - 0.008, -g], [RS + 0.014, -0.006], [RS + 0.014, 0.006], [RS - 0.008, g], [RS + 0.014, w - 0.004], [RS + 0.012, w],
    [RS - 0.034, w], [RS - 0.04, w - 0.008], [RS - 0.04, -w + 0.008], [RS - 0.034, -w],
  ], 'z', 0, 0, 0, 48);
  const spoke = plate(filleted([[0.03, -0.022, 0.004], [RS - 0.036, -0.011], [RS - 0.036, 0.011], [0.03, 0.022, 0.004]]), 0.022, 0, 0.004);
  return [rim, rod(0.045, -w - 0.004, w + 0.004, 'z', 0, 0, 0, 28), ...Array.from({ length: 6 }, (_, i) => spoke.clone().applyMatrix4(new THREE.Matrix4().makeRotationZ((i / 6) * TAU)))];
}
/** Bends a part drawn flat (x along the arc, y up, z outward) onto radius r about the oculus axis, its middle at azimuth `a`. */
function bend(g: THREE.BufferGeometry, r: number, a: number): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const t = a + p.getX(i) / r, q = r + p.getZ(i), c = Math.cos(t), s = Math.sin(t), nt = n.getX(i), nr = n.getZ(i);
    p.setXYZ(i, CX + q * c, p.getY(i), CZ + q * s);
    n.setXYZ(i, nr * c - nt * s, n.getY(i), nr * s + nt * c);
  }
  // (along, up, out) is mirrored against (x, y, z) about the vertical axis: swap two corners of every triangle
  for (const at of [p, n]) for (let i = 0; i < at.count; i += 3) {
    const x = at.getX(i + 1), y = at.getY(i + 1), z = at.getZ(i + 1);
    at.setXYZ(i + 1, at.getX(i + 2), at.getY(i + 2), at.getZ(i + 2)); at.setXYZ(i + 2, x, y, z);
  }
  return g;
}
/** Rack from azimuth SOUTH + a0 to SOUTH + a1; teeth up (dir 1) or down, pitch line at y; a gap stands at SOUTH. */
function rack(y: number, dir: 1 | -1, a0: number, a1: number): THREE.BufferGeometry[] {
  const m = DOOR_M, pitch = Math.PI * m, t = 0.026;
  const back = dir * -(1.2 * m + 0.03), foot = dir * -(1.2 * m - 0.002);
  const out = [arcBar(box2(-t / 2, t / 2, y + Math.min(back, foot), y + Math.max(back, foot), 0.004), RACK_R, SOUTH + a0, SOUTH + a1, 1.5)];
  const tooth = ((): THREE.BufferGeometry => {
    const o: P2[] = [[-TOOTH.root * m, -TOOTH.ded * m - 0.001], [TOOTH.root * m, -TOOTH.ded * m - 0.001], [TOOTH.tip * m, TOOTH.add * m], [-TOOTH.tip * m, TOOTH.add * m]];
    return plate(dir > 0 ? o : o.map(([x, b]): P2 => [-x, -b]), t, 0, 0.0018);
  })();
  for (let i = Math.ceil((a0 * RACK_R) / pitch - 0.5 + 0.4); (i + 0.5) * pitch < a1 * RACK_R - 0.4 * pitch; i++) out.push(bend(tooth.clone().translate(0, y, 0), RACK_R, SOUTH + ((i + 0.5) * pitch) / RACK_R));
  return out;
}

// ---------------------------------------------------------------------------------------------
// ropes and chain
// ---------------------------------------------------------------------------------------------
const ROPE_R = 0.0105;
/** Eight ropes: from the car's crown up over both sheaves and down to the mast head. `aS` is the length along the rope, `aHang` marks the free span whose foot follows the disc. */
function ropeGeometry(): THREE.BufferGeometry {
  const seg = 8, pos: number[] = [], nor: number[] = [], len: number[] = [], phi: number[] = [], hang: number[] = [];
  const [xa, xb] = [SHAFT_R, DM.outerSheaveR];
  // centre line after the free span: over the first sheave, level across, over the second, down
  const line: Array<{ x: number; y: number; nx: number; ny: number; s: number }> = [];
  let s = SHAFT_Y;
  for (let i = 0; i <= 8; i++) { const t = Math.PI - (i / 8) * (Math.PI / 2); line.push({ x: xa + RS * Math.cos(t), y: SHAFT_Y + RS * Math.sin(t), nx: Math.cos(t), ny: Math.sin(t), s: s + (i / 8) * (Math.PI / 2) * RS }); }
  s += (Math.PI / 2) * RS + (xb - xa);
  for (let i = 0; i <= 8; i++) { const t = Math.PI / 2 - (i / 8) * (Math.PI / 2); line.push({ x: xb + RS * Math.cos(t), y: SHAFT_Y + RS * Math.sin(t), nx: Math.cos(t), ny: Math.sin(t), s: s + (i / 8) * (Math.PI / 2) * RS }); }
  s += (Math.PI / 2) * RS;
  line.push({ x: xb + RS, y: -1.82, nx: 1, ny: 0, s: s + SHAFT_Y + 1.82 });
  const ring = (q: { x: number; y: number; nx: number; ny: number }, z: number, i: number): { p: V; n: V } => {
    const t = (i / seg) * TAU, c = Math.cos(t), d = Math.sin(t);
    return { p: [q.x + ROPE_R * c * q.nx, q.y + ROPE_R * c * q.ny, z + ROPE_R * d], n: [c * q.nx, c * q.ny, d] };
  };
  const free = [{ x: DM.ropeR, y: 0, nx: -1, ny: 0, s: 0 }, { x: DM.ropeR, y: SHAFT_Y, nx: -1, ny: 0, s: SHAFT_Y }];
  for (const a of ARMS) {
    const M = mastFrame(a), R = new THREE.Matrix3().setFromMatrix4(M), p = v3(), n = v3();
    for (const z of [-DM.ropeZ, DM.ropeZ]) for (const [pts, h] of [[free, 1], [line, 0]] as const) for (let k = 0; k + 1 < pts.length; k++) for (let i = 0; i < seg; i++) {
      for (const [e, j] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] as const) {
        const q = pts[k + e]!, r = ring(q, z, i + j);
        p.set(...r.p).applyMatrix4(M); n.set(...r.n).applyMatrix3(R);
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); len.push(q.s); phi.push((i + j) / seg); hang.push(h === 1 && e === 0 ? 1 : 0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, arr, size] of [['position', pos, 3], ['normal', nor, 3], ['aS', len, 1], ['aPhi', phi, 1], ['aHang', hang, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, size));
  g.boundingSphere = new THREE.Sphere(v3(CX, (DISC.topY + DISC.bottomY) / 2, CZ), 45);
  return g;
}
/** Laid strands that run with the rope; they fade to their mean where a strand is finer than a pixel. */
function ropeMaterial(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uDrive = uDrive;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aS; attribute float aPhi; attribute float aHang;\nuniform vec3 uDrive;\nvarying float vLay;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  float rpY = uDrive.x + ${DM.anchorY.toFixed(3)};
  transformed.y = mix(transformed.y, rpY, aHang);
  vLay = (mix(aS, rpY, aHang) - uDrive.x) / 0.05 + aPhi * 2.0;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLay;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float rpF = abs(fract(vLay) - 0.5) * 2.0;
    diffuseColor.rgb *= mix(0.35 + 0.85 * smoothstep(0.0, 0.7, 1.0 - rpF), 0.85, smoothstep(0.25, 0.7, fwidth(vLay)));
  }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|discRope`;
  return mat;
}

/** Point of the chain loop at length s: up the inner strand, over the sprocket, down the outer strand, round the idler. */
export function chainPoint(s: number): P2 {
  const L = CHAIN.links * CHAIN.pitch, { x, yTop, yBottom } = DM.chain, arc = Math.PI * CR;
  let u = ((s % L) + L) % L;
  if (u < CHAIN_H) return [x - CR, yBottom + u];
  u -= CHAIN_H;
  if (u < arc) return [x + CR * Math.cos(Math.PI - u / CR), yTop + CR * Math.sin(Math.PI - u / CR)];
  u -= arc;
  if (u < CHAIN_H) return [x + CR, yTop - u];
  u -= CHAIN_H;
  return [x + CR * Math.cos(-u / CR), yBottom + CR * Math.sin(-u / CR)];
}
/** One link lying along +x from its first roller: two plates, the roller, the pin. `aSide` spreads the plates of every other link outward. */
function linkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], side: number[] = [];
  const put = (g: THREE.BufferGeometry, s: number): void => { const o = bare(g); parts.push(o); for (let i = 0; i < o.getAttribute('position').count; i++) side.push(s); };
  const P = CHAIN.pitch, r = 0.023, half: P2[] = [-0.85, 0, 0.85].map((t): P2 => [r * Math.cos(t), r * Math.sin(t)]);
  const outline = [...half.map(([x, y]): P2 => [P + x, y]), [P / 2, 0.0145] as P2, ...half.map(([x, y]): P2 => [-x, -y]), [P / 2, -0.0145] as P2];
  for (const s of [-1, 1]) {
    const e = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.006, bevelEnabled: false });
    put(e.translate(0, 0, s * 0.0165 - 0.003), s);
    const pin = new THREE.ConeGeometry(0.0085, 0.006, 6, 1, true).rotateX((s * Math.PI) / 2); // riveted pin head
    put(pin.translate(0, 0, s * 0.0225), s);
  }
  put(new THREE.CylinderGeometry(0.0145, 0.0145, 0.027, 8, 1, true).rotateX(Math.PI / 2), 0);
  const g = mergeGeometries(parts, false)!;
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  return g;
}
function chainMaterial(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile.bind(mat);
  const f = (n: number): string => n.toFixed(6), c = DM.chain;
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uDrive = uDrive;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aSide; attribute float aLink;
uniform vec3 uDrive;
vec2 chAt(float s) {
  float u = mod(s, ${f(CHAIN.links * CHAIN.pitch)});
  if (u < ${f(CHAIN_H)}) return vec2(${f(c.x - CR)}, ${f(c.yBottom)} + u);
  u -= ${f(CHAIN_H)};
  if (u < ${f(Math.PI * CR)}) { float a = PI - u / ${f(CR)}; return vec2(${f(c.x)}, ${f(c.yTop)}) + ${f(CR)} * vec2(cos(a), sin(a)); }
  u -= ${f(Math.PI * CR)};
  if (u < ${f(CHAIN_H)}) return vec2(${f(c.x + CR)}, ${f(c.yTop)} - u);
  u -= ${f(CHAIN_H)};
  float b = -u / ${f(CR)};
  return vec2(${f(c.x)}, ${f(c.yBottom)}) + ${f(CR)} * vec2(cos(b), sin(b));
}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float chS = aLink * ${f(CHAIN.pitch)} - uDrive.x * ${f(CHAIN_RATE)};
  vec2 chP = chAt(chS), chD = normalize(chAt(chS + ${f(CHAIN.pitch)}) - chP);
  mat2 chR = mat2(chD, vec2(-chD.y, chD.x));
  objectNormal.xy = chR * objectNormal.xy;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.xy = chP + chR * transformed.xy;\n  transformed.z += aSide * 0.007 * mod(aLink, 2.0);');
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|discChain`;
  return mat;
}

// ---------------------------------------------------------------------------------------------
// builder
// ---------------------------------------------------------------------------------------------
export interface DiscGlassBuild {
  group: THREE.Group;
  /** Per displayed frame: disc height, door phase, clamps (src/metro/disc.ts), and optional vertical seam edge-light glow. */
  update(discY: number, doors: number, clamps: number, doorGlow?: THREE.Vector3): void;
  stats: { calls: number; triangles: number };
}

/** Steel threshold that carries the gangway to the disc, through the doorway. */
export function enclosureSill(): THREE.BufferGeometry {
  const hw = GANGWAY.halfWidth + 0.02, r = DISC.r + GANGWAY.discClearance, h = Math.asin(hw / r), pts: P2[] = [];
  for (let i = 0; i <= 16; i++) { const t = SOUTH - h + (2 * h * i) / 16; pts.push([CX + r * Math.cos(t), CZ + r * Math.sin(t)]); }
  pts.push([CX + hw, CZ - ENCLOSURE_DECK_END - 0.02], [CX - hw, CZ - ENCLOSURE_DECK_END - 0.02]);
  return planSlab(pts, -0.1, 0, 0.006);
}
/** The hall gangway's deck stops this far south of the axis (under the threshold) and its parapets run on to the doors. */
export const ENCLOSURE_DECK_END = 3.82, ENCLOSURE_PARAPET_END = 3.635;

interface DiscGlassShapes { frame: THREE.BufferGeometry; steel: THREE.BufferGeometry; sleeveFrame: THREE.BufferGeometry; sleeveSteel: THREE.BufferGeometry; machine: THREE.BufferGeometry; ropes: THREE.BufferGeometry; panes: THREE.BufferGeometry }
export function discGlassShapes(): DiscGlassShapes {
  // `hall`: above the floor (hall sun, casts shadows); `low`: below it (the void's own light)
  const white = { hall: new Bag(), low: new Bag() }, steel = { hall: new Bag(), low: new Bag() };
  const mover = new Bag(true);
  const R = DG.r, tg = DG.glassT / 2;
  const S = mastFrame(SOUTH);
  const door = rad(DG.doorHalfDeg);
  const jamb = door + 0.01;

  // ---- frame above the floor ----------------------------------------------------------------------------------------------------------
  const a0 = SOUTH + jamb, a1 = SOUTH + TAU - jamb;
  white.hall.add(arcBar(filleted([[-0.055, -0.02, 0.008], [0.055, -0.02, 0.008], [0.055, 0.06, 0.02], [0.03, 0.1, 0.012], [-0.03, 0.1, 0.012], [-0.055, 0.06, 0.02]], 3), R, a0, a1), null, WHITE);
  white.hall.add(bare(sweep(filleted([[-0.08, DG.glassTop + 0.02, 0.02], [-0.05, DG.glassTop, 0.01], [0.05, DG.glassTop, 0.01], [0.08, DG.glassTop + 0.02, 0.02], [0.08, DG.beamTop, 0.025], [-0.08, DG.beamTop, 0.025]], 3), arcFrames(R, 0, 0, TAU), { closed: true })), null, WHITE);
  // two satin lines let into the beam
  for (const s of [-1, 1]) steel.hall.add(arcBar(box2(-0.002, 0.002, 2.592, 2.604, 0.001, 1), R + s * 0.0805, s > 0 ? SOUTH + rad(44) : 0, s > 0 ? SOUTH + TAU - rad(44) : TAU));
  const mullions: number[] = [];
  for (let d = 45; d <= 315; d += 22.5) mullions.push(rad(d));
  const post = plate(filleted([[-0.034, -0.012, 0.006], [0.028, -0.015, 0.006], [0.036, -0.006, 0.005], [0.036, 0.006, 0.005], [0.028, 0.015, 0.006], [-0.034, 0.012, 0.006]], 3), DG.glassTop - 0.07, 0, 0.001).rotateX(-Math.PI / 2);
  for (const d of mullions) white.hall.add(post, mastFrame(SOUTH + d).multiply(new THREE.Matrix4().makeTranslation(R, 0.08 + (DG.glassTop - 0.07) / 2, 0)), WHITE);
  for (const s of [-1, 1]) white.hall.add(rbox(0.09, DG.glassTop + 0.05, 0.05, R - 0.008, (DG.glassTop + 0.05) / 2 - 0.02, 0, 0.012), mastFrame(SOUTH + s * (jamb + 0.004)), WHITE);
  white.hall.add(arcBar(box2(-0.03, 0.03, DG.glassTop - 0.06, DG.glassTop + 0.01, 0.008), R - 0.01, SOUTH - jamb, SOUTH + jamb), null, WHITE); // door head
  steel.hall.add(enclosureSill(), null, SATIN);
  steel.hall.add(arcBar(box2(-0.02, 0.02, -0.03, 0.004, 0.002, 1), DG.leafR, SOUTH - rad(41), SOUTH + rad(41)), null, GUN); // the leaves' bottom guide

  // ---- glass --------------------------------------------------------------------------------------------------------------------------
  const glass = new Bag(true);
  const pane = (r: number, y0: number, y1: number, p0: number, p1: number, k?: Motion): void => {
    glass.add(arcBar(box2(-tg, tg, y0, y1, 0.003, 1), r, p0, p1, 3), null, WHITE, k);
    // polished edges at the joints (colour 0 marks them for the shader)
    const w = 0.0022 / r;
    for (const a of [p0 - w * 0.2, p1 - w * 0.8]) glass.add(arcBar([[-tg - 0.0006, y0], [tg + 0.0006, y0], [tg + 0.0006, y1], [-tg - 0.0006, y1]], r, a, a + w), null, [0, 0, 0], k);
  };
  const gap = 0.005 / R, cuts = [door + 0.01, ...mullions, TAU - door - 0.01];
  for (let i = 0; i + 1 < cuts.length; i++) pane(R, 0.085, DG.glassTop + 0.015, SOUTH + cuts[i]! + gap, SOUTH + cuts[i + 1]! - gap);

  // ---- sleeve below the floor -----------------------------------------------------------------------------------------------------------
  const slot = (DG.slotHalf + 0.028) / R, yFoot = DG.sleeveBottom;
  const ringYs: number[] = [];
  for (let y = -0.75; y > yFoot + 0.5; y -= DG.ringPitch) ringYs.push(y);
  const lip = SOUTH + rad(20.5);
  for (const a of ARMS) {
    const b = a + Math.PI / 2, M = mastFrame(a);
    for (const y of ringYs) steel.low.add(arcBar(box2(0.012, 0.046, y - 0.022, y + 0.022, 0.008, 2), R, a + slot, b - slot, 4));
    white.low.add(arcBar(filleted([[-0.042, yFoot, 0.012], [0.05, yFoot, 0.012], [0.05, yFoot + 0.07, 0.02], [0.02, yFoot + 0.1, 0.01], [-0.022, yFoot + 0.1, 0.01], [-0.042, yFoot + 0.07, 0.02]], 3), R, a + slot, b - slot), null, WHITE);
    for (const s of [-1, 1]) {
      white.low.add(rbox(0.088, -yFoot - 0.02, 0.028, R + 0.006, yFoot / 2 - 0.01, s * (DG.slotHalf + 0.014), 0.007), M, WHITE);
      // satin wear strip on the slot's cheek
      steel.low.add(rbox(0.05, -yFoot - 0.1, 0.003, R + 0.006, yFoot / 2 - 0.03, s * (DG.slotHalf + 0.0005), 0.001), M);
    }
    const south = Math.abs(a + Math.PI / 4 - SOUTH) < 0.01;
    for (let i = 0; i < 4; i++) {
      const p0 = a + slot + ((b - a - 2 * slot) * i) / 4, p1 = a + slot + ((b - a - 2 * slot) * (i + 1)) / 4;
      pane(R, yFoot + 0.085, south ? -0.13 : -0.01, p0 + gap * 0.8, p1 - gap * 0.8);
    }
  }
  white.low.add(arcBar(box2(-0.045, 0.05, -0.17, -0.1, 0.012), R, SOUTH - rad(20.5), lip), null, WHITE); // under the threshold

  // struts from the mega-lift's crown to the sleeve
  {
    const y = ringYs[1]!, tie = turned([[0.012, 0], [0.018, 0], [0.018, 0.06], [0.03, 0.12], [0.036, 0.42], [0.036, 0.6], [0.03, 0.9], [0.018, 0.96], [0.018, 1.03], [0.012, 1.03]], 'x', R + 0.045, 0, 0, 18);
    for (const a of ARMS) for (const s of [-1, 1]) {
      const M = mastFrame(a + s * rad(17), y);
      white.low.add(tie, M, WHITE);
      white.low.add(rbox(0.03, 0.15, 0.1, R + 0.052, 0, 0, 0.01), M, WHITE);
      steel.low.add(rod(0.05, 0, 0.03, 'x', ML.r - 0.17, 0, 0, 20), M);
      for (const u of [-0.05, 0.05]) steel.low.add(rod(0.01, 0, 0.012, 'x', R + 0.066, u, 0.034, 8), M).add(rod(0.01, 0, 0.012, 'x', R + 0.066, u, -0.034, 8), M);
    }
  }

  // ---- door leaves and their drive --------------------------------------------------------------------------------------------------------
  const leafLen = rad(DG.doorHalfDeg + 0.95);
  const leafMotion = (s: 1 | -1): Motion => ({ spin: [0, -s, 0] });
  const LT = 2.4, L0 = 0.018;
  for (const s of [1, -1] as const) {
    const k = leafMotion(s), lo = 0.0012, [p0, p1] = s > 0 ? [SOUTH + lo, SOUTH + leafLen] : [SOUTH - leafLen, SOUTH - lo];
    const st = 0.034 / DG.leafR;
    mover.add(arcBar(box2(-0.014, 0.014, L0, L0 + 0.085, 0.006), DG.leafR, p0, p1), null, SATIN, k);
    mover.add(arcBar(box2(-0.014, 0.014, LT - 0.06, LT, 0.006), DG.leafR, p0, p1), null, SATIN, k);
    for (const a of [p0 + st / 2, p1 - st / 2]) mover.add(rbox(0.026, LT - L0 - 0.02, 0.034, DG.leafR, (LT + L0) / 2, 0, 0.006), mastFrame(a), SATIN, k);
    pane(DG.leafR, L0 + 0.07, LT - 0.045, p0 + st - 0.001, p1 - st + 0.001, k);
    // Whisper recessed vertical seam edge-light strip along the inner meeting stile
    mover.add(rbox(0.028, 2.22, 0.0055, DG.leafR, 1.22, 0, 0.001), mastFrame(SOUTH + s * (lo + 0.004 / DG.leafR)), WHITE, k, 1);
    // Sculpted warm champagne-brass vertical pull-bar framing the meeting edge (machined end caps, collars, twin standoffs)
    const pull = mastFrame(SOUTH + (s * 0.098) / DG.leafR);
    mover.add(rod(0.012, 0.78, 1.52, 'y', DG.leafR + 0.044, 0, 0, 14), pull, CHAMPAGNE_BRASS, k);
    for (const cy of [0.81, 1.49]) mover.add(rod(0.0165, cy - 0.014, cy + 0.014, 'y', DG.leafR + 0.044, 0, 0, 14), pull, CHAMPAGNE_BRASS, k);
    for (const sy of [0.86, 1.44]) mover.add(rod(0.0085, 0, 0.042, 'x', DG.leafR + 0.004, sy, 0, 10), pull, CHAMPAGNE_BRASS, k);
    // hangers: a plate, two wheels on the track, and for the second leaf an arm up to the upper rack
    const yUp = DOOR_Y + DOOR_GEAR_R;
    for (const d of [7, 16.5]) {
      const M = mastFrame(SOUTH + s * rad(d)), top = s > 0 ? 2.605 : yUp + 0.045;
      mover.add(rbox(0.05, 0.05, 0.12, DG.leafR + 0.03, LT - 0.025, 0, 0.008), M, SATIN, k);
      const arm = plate(filleted(s > 0 ? [[-0.1, LT - 0.05, 0.02], [0.1, LT - 0.05, 0.02], [0.1, top, 0.03], [-0.1, top, 0.03]] : [[-0.1, LT - 0.05, 0.02], [0.1, LT - 0.05, 0.02], [0.1, 2.605, 0.03], [0.03, 2.66, 0.05], [0.03, top, 0.01], [-0.03, top, 0.01], [-0.03, 2.66, 0.05], [-0.1, 2.605, 0.03]]), 0.012, 0, 0.002);
      mover.add(arm.rotateY(Math.PI / 2).translate(3.828, 0, 0), M, SATIN, k);
      for (const z of [-0.06, 0.06]) {
        const w = 0.028, c: V = [0, 2.532 + w, z];
        mover.add(turned([[0.006, 3.784], [w + 0.006, 3.784], [w + 0.006, 3.788], [w, 3.79], [w, 3.812], [0.006, 3.814]], 'x', 0, c[1], c[2], 18), M, GUN, k);
        mover.add(rod(0.011, 3.81, 3.842, 'x', 0, c[1], c[2], 10), M, BRIGHT, k);
      }
      const ry = s > 0 ? DOOR_Y - DOOR_GEAR_R - 0.034 : yUp + 0.034;
      for (const z of [-0.045, 0.045]) if (s > 0 || Math.abs(z) < 0.02) mover.add(rod(0.008, 3.832, 3.881, 'x', 0, ry, z, 8), M, BRIGHT, k);
      if (s < 0) mover.add(rod(0.008, 3.832, 3.881, 'x', 0, ry, 0, 8), M, BRIGHT, k);
    }
    // racks: the first leaf's runs under the gear, the second one's over it
    const [r0, r1] = [-leafLen, rad(17.5)].map((a) => a * s).sort((a, b) => a - b) as [number, number];
    for (const g of rack(DOOR_Y - s * DOOR_GEAR_R, s, r0, r1)) mover.add(g, null, BRIGHT, k);
  }
  // track, back plate, gears (axis = the radius through the middle of the doorway)
  steel.hall.add(arcBar(filleted([[-0.045, 2.504, 0.002], [0.016, 2.504, 0.003], [0.016, 2.53, 0.004], [0.002, 2.53, 0.004], [0.002, 2.518], [-0.045, 2.518, 0.002]], 2), 3.8, SOUTH - rad(41), SOUTH + rad(41)), null, BRIGHT);
  const toAxis = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  const face = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => g.clone().applyMatrix4(toAxis).translate(x, y, z);
  white.hall.add(face(plate(filleted([[-0.34, 2.53, 0.05], [0.34, 2.53, 0.05], [0.34, 2.69, 0.05], [0.13, 2.72, 0.06], [0.09, 2.755, 0.04], [-0.09, 2.755, 0.04], [-0.13, 2.72, 0.06], [-0.34, 2.69, 0.05]]), 0.018, 0, 0.004), 3.772, 0, 0), S, WHITE);
  const doorRate = RACK_R / DOOR_GEAR_R;
  for (const g of gear(DOOR_Z, DOOR_M, 0.03, 0.02, 5)) mover.add(face(g, RACK_R, DOOR_Y, 0), S, GUN, { pivot: [0, DOOR_Y, 0], axis: [1, 0, 0], spin: [0, -doorRate, 0] });
  mover.add(rod(0.022, 3.76, 3.9, 'x', 0, DOOR_Y, 0, 20), S, BRIGHT, { pivot: [0, DOOR_Y, 0], axis: [1, 0, 0], spin: [0, -doorRate, 0] });
  for (const s of [-1, 1]) {
    const z = s * (DOOR_GEAR_R + (10 * DOOR_M) / 2), k: Motion = { pivot: [0, DOOR_Y, z], axis: [1, 0, 0], spin: [0, 2 * doorRate, 0] };
    for (const g of gear(10, DOOR_M, 0.034, 0.013, 0)) mover.add(face(g.clone().applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 10)), RACK_R, DOOR_Y, z), S, BRIGHT, k);
    mover.add(rbox(0.012, 0.012, 0.05, RACK_R + 0.03, DOOR_Y, z, 0.003), S, GUN, k); // key across the shaft end: shows it turn
    // motor on the inside of the beam: finned can and end bell
    // (flat, so that the car's crown passes inside it)
    const prof: Array<[number, number]> = [[0, 3.5], [0.05, 3.5], [0.062, 3.508]];
    for (let i = 0; i < 3; i++) { const x = 3.514 + i * 0.018; prof.push([0.058, x], [0.07, x + 0.002], [0.07, x + 0.008], [0.058, x + 0.01]); }
    prof.push([0.066, 3.572], [0.066, 3.605], [0, 3.605]);
    steel.hall.add(turned(prof, 'x', 0, DOOR_Y, z, 24), S, GUN);
    steel.hall.add(rod(0.05, 3.755, 3.792, 'x', 0, DOOR_Y, z, 24), S);
  }
  steel.hall.add(rod(0.062, 3.755, 3.8, 'x', 0, DOOR_Y, 0, 28), S);
  for (let i = 0; i < 6; i++) steel.hall.add(rod(0.006, 3.8, 3.808, 'x', 0, DOOR_Y + 0.048 * Math.sin((i / 6) * TAU), 0.048 * Math.cos((i / 6) * TAU), 6), S, BRIGHT);
  // rollers that hold the upper rack down on the gear
  for (const s of [-1, 1]) {
    const M = mastFrame(SOUTH + s * rad(2.6)), y = DOOR_Y + DOOR_GEAR_R + 1.2 * DOOR_M + 0.03 + 0.022;
    mover.add(rod(0.022, 3.845, 3.876, 'x', 0, y, 0, 18), M, GUN);
    steel.hall.add(rod(0.008, 3.77, 3.888, 'x', 0, y, 0, 10), M, BRIGHT);
    white.hall.add(rbox(0.016, 0.2, 0.05, 3.772, y - 0.075, 0, 0.006), M, WHITE);
  }

  // ---- hoist: posts, sheave heads, line shaft -----------------------------------------------------------------------------------------------
  const spinShaft: V = [-1 / RS, 0, 0];
  const onShaft: Motion = { pivot: [SHAFT_R, SHAFT_Y, 0], axis: [0, 0, 1], spin: spinShaft };
  const xb = DM.outerSheaveR;
  const cheek = plate(filleted([
    [3.615, 2.69, 0.006], [3.765, 2.69, 0.02], [3.86, 2.895, 0.1], [4.72, 2.9, 0.1], [4.8, 2.62, 0.03], [4.95, 2.62, 0.03], [5.0, 2.94, 0.06], [4.96, 3.05, 0.05], [3.69, 3.05, 0.05], [3.615, 2.93, 0.06],
  ], 5), 0.018, 0, 0.004, [0, 1, 2, 3, 4].map((i) => circle(0.032, 4.0 + i * 0.14, 2.975, 18)));
  const wheels = sheave();
  for (const a of ARMS) {
    const M = mastFrame(a);
    for (const s of [-1, 1]) {
      white.hall.add(cheek.clone().translate(0, 0, s * 0.06), M, WHITE);
      steel.hall.add(rod(0.05, 0, 0.022, 'z', SHAFT_R, SHAFT_Y, s > 0 ? 0.066 : -0.088, 24), M);
      steel.hall.add(rod(0.042, 0, 0.018, 'z', xb, SHAFT_Y, s > 0 ? 0.066 : -0.084, 24), M);
      for (let i = 0; i < 4; i++) steel.hall.add(rod(0.0065, 0, 0.008, 'z', SHAFT_R + 0.038 * Math.cos((i + 0.5) * Math.PI / 2), SHAFT_Y + 0.038 * Math.sin((i + 0.5) * Math.PI / 2), s > 0 ? 0.088 : -0.096, 6), M, BRIGHT);
      // feet of the post straddle the mast's own rope sheave and stand on the crown
      white.low.add(plate(filleted([[4.8, -2.04, 0.01], [4.965, -2.04, 0.01], [4.95, -0.72, 0.01], [4.8, -0.72, 0.01]]), 0.022, s * 0.083, 0.004), M, WHITE);
      steel.low.add(rbox(0.2, 0.024, 0.05, 4.885, -1.99, s * 0.105, 0.005), M);
    }
    for (const g of wheels) {
      mover.add(g.clone().translate(SHAFT_R, SHAFT_Y, 0), M, SATIN, onShaft);
      mover.add(g.clone().translate(xb, SHAFT_Y, 0), M, SATIN, { ...onShaft, pivot: [xb, SHAFT_Y, 0] });
    }
    mover.add(rod(0.02, -0.078, 0.078, 'z', xb, SHAFT_Y, 0, 16), M, BRIGHT, { ...onShaft, pivot: [xb, SHAFT_Y, 0] });
    const shaftOf = (y0: number, y1: number, w0: number, w1: number): THREE.BufferGeometry => {
      const sec = (w: number): P2[] => filleted([[-0.075, -w, 0.02], [0.075, -w, 0.02], [0.075, w, 0.02], [-0.075, w, 0.02]], 3);
      const fr = [[y0, w0], [y1, w1]] as const;
      const g = new THREE.BufferGeometry(), pos: number[] = [], lo = sec(fr[0][1]), hi = sec(fr[1][1]);
      for (let i = 0; i < lo.length; i++) {
        const j = (i + 1) % lo.length, P = (q: P2, y: number): number[] => [4.875 + q[0], y, q[1]];
        pos.push(...P(lo[i]!, y0), ...P(hi[i]!, y1), ...P(hi[j]!, y1), ...P(lo[i]!, y0), ...P(hi[j]!, y1), ...P(lo[j]!, y0));
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      return bare(g);
    };
    white.low.add(rbox(0.158, 0.16, 0.19, 4.876, -0.7, 0, 0.012), M, WHITE);
    white.low.add(shaftOf(-0.64, -0.1, 0.082, 0.078), M, WHITE);
    white.hall.add(shaftOf(-0.1, 2.7, 0.078, 0.05), M, WHITE);
    steel.hall.add(rbox(0.162, 0.05, 0.17, 4.875, -0.1, 0, 0.01), M); // splice at the floor line
    white.hall.add(rbox(0.15, 0.03, 0.1, 4.875, 2.69, 0, 0.008), M, WHITE);
  }

  // line shaft: a stub at every node, universal joints, straight lengths between; pedestals carry it where there is no wheel
  const joint = 0.165, nodes = Array.from({ length: 13 }, (_, i) => SOUTH + rad(45 + 22.5 * i));
  const pedestal = plate(filleted([[3.63, 2.69, 0.006], [3.76, 2.69, 0.006], [3.752, 2.9, 0.06], [3.79, 2.98, 0.04], [3.76, 3.035, 0.03], [3.7, 3.035, 0.03], [3.67, 2.98, 0.04], [3.69, 2.9, 0.06]], 4), 0.026, 0, 0.005);
  nodes.forEach((a, i) => {
    const M = mastFrame(a), kind = i % 2 === 1 ? 'pedestal' : ARMS.some((q) => Math.abs(Math.sin((a - q) / 2)) < 1e-6) ? 'rope' : 'chain';
    const ends = [i > 0 ? -1 : 0, i < nodes.length - 1 ? 1 : 0].filter((s) => s !== 0);
    mover.add(rod(0.021, i > 0 ? -joint : -0.11, i < nodes.length - 1 ? joint : 0.11, 'z', SHAFT_R, SHAFT_Y, 0, 16), M, BRIGHT, onShaft);
    if (kind === 'pedestal') {
      white.hall.add(pedestal, M, WHITE);
      steel.hall.add(rod(0.046, -0.032, 0.032, 'z', SHAFT_R, SHAFT_Y, 0, 24), M);
    }
    for (const s of ends) {
      // flange with bolts, yoke, cross
      if (kind !== 'chain') {
        mover.add(rod(0.05, 0, 0.012, 'z', SHAFT_R, SHAFT_Y, s > 0 ? 0.106 : -0.118, 24), M, SATIN, onShaft);
        for (let b = 0; b < 4; b++) mover.add(rod(0.007, 0, 0.022, 'z', SHAFT_R + 0.036 * Math.cos(b * Math.PI / 2), SHAFT_Y + 0.036 * Math.sin(b * Math.PI / 2), s > 0 ? 0.101 : -0.123, 6), M, BRIGHT, onShaft);
      }
      for (const u of [-1, 1]) mover.add(rbox(0.012, 0.036, 0.062, SHAFT_R + u * 0.027, SHAFT_Y, s * (joint - 0.012), 0.004), M, SATIN, onShaft);
      mover.add(rod(0.0095, -0.036, 0.036, 'x', SHAFT_R, SHAFT_Y, s * joint, 10), M, BRIGHT, onShaft);
      mover.add(rod(0.0095, -0.036, 0.036, 'y', SHAFT_R, SHAFT_Y, s * joint, 10), M, BRIGHT, onShaft);
    }
    if (i === nodes.length - 1) return;
    const p0 = v3(SHAFT_R, SHAFT_Y, joint).applyMatrix4(M), p1 = v3(SHAFT_R, SHAFT_Y, -joint).applyMatrix4(mastFrame(nodes[i + 1]!));
    const d = p1.clone().sub(p0), L = d.length();
    const T = new THREE.Matrix4().compose(p0, new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), d.normalize()), v3(1, 1, 1));
    const k: Motion = { pivot: [0, 0, 0], axis: [0, 0, 1], spin: spinShaft };
    mover.add(rod(0.026, 0.05, L - 0.05, 'z', 0, 0, 0, 18), T, SATIN, k);
    for (const e of [0, 1]) for (const u of [-1, 1]) mover.add(rbox(0.036, 0.012, 0.062, 0, u * 0.027, e === 0 ? 0.022 : L - 0.022, 0.004), T, SATIN, k);
    // a flat milled along the shaft catches the light once a turn
    mover.add(rbox(0.012, 0.006, L - 0.24, 0, 0.025, L / 2, 0.002), T, GUN, k);
  });

  // ---- chain weights: reduction gear, sprockets, guides, weight -------------------------------------------------------------------------------
  const C = DM.chain, pitchA = CHAIN.pitch / CR;
  const lineA = Math.atan2(C.yTop - SHAFT_Y, C.x - SHAFT_R); // shaft -> countershaft
  const wheelK: Motion = { pivot: [C.x, C.yTop, 0], axis: [0, 0, 1], spin: [PINION / WHEEL / RS, 0, 0] };
  const idlerK: Motion = { ...wheelK, pivot: [C.x, C.yBottom, 0] };
  const seatTop = Math.PI + CHAIN_H / CR, seatFoot = (2 * CHAIN_H + Math.PI * CR) / CR;
  const plateSide = plate(filleted([[3.615, 2.69, 0.006], [3.79, 2.69, 0.04], [3.97, 2.81, 0.06], [4.05, 2.82, 0.04], [4.06, 2.92, 0.04], [3.99, 2.935, 0.05], [3.79, 3.045, 0.06], [3.68, 3.045, 0.04], [3.615, 2.92, 0.06]], 4), 0.016, 0, 0.004);
  for (const a of CHAINS) {
    const M = mastFrame(a), zg = 0.068;
    const zRot = (r: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationZ(r);
    for (const g of gear(PINION, GEAR_M, 0.036, 0.0215, 0).slice(0, 1)) mover.add(g.clone().applyMatrix4(zRot(lineA)).translate(SHAFT_R, SHAFT_Y, zg), M, BRIGHT, onShaft);
    for (const g of gear(WHEEL, GEAR_M, 0.028, 0.024, 6)) mover.add(g.clone().applyMatrix4(zRot(lineA + Math.PI + Math.PI / WHEEL)).translate(C.x, C.yTop, zg), M, SATIN, wheelK);
    for (const [y, seat, k] of [[C.yTop, seatTop, wheelK], [C.yBottom, seatFoot, idlerK]] as const) {
      mover.add(plate(sprocketOutline(seat % pitchA), 0.022, 0, 0.002, y === C.yBottom ? [0, 1, 2, 3].map((i) => circle(0.017, 0.055 * Math.cos((i * Math.PI) / 2), 0.055 * Math.sin((i * Math.PI) / 2), 14)) : []).translate(C.x, y, 0), M, GUN, k);
      mover.add(rod(0.034, -0.03, 0.03, 'z', C.x, y, 0, 20), M, SATIN, k);
    }
    mover.add(rod(0.02, -0.075, 0.125, 'z', C.x, C.yTop, 0, 16), M, BRIGHT, wheelK);
    mover.add(rod(0.016, -0.08, 0.08, 'z', C.x, C.yBottom, 0, 14), M, BRIGHT, idlerK);
    for (const z of [-0.056, 0.106]) {
      white.hall.add(plateSide.clone().translate(0, 0, z), M, WHITE);
      for (const [x, y] of [[SHAFT_R, SHAFT_Y], [C.x, C.yTop]] as const) steel.hall.add(rod(0.038, -0.013, 0.013, 'z', x, y, z, 24), M);
    }
    // foot: bracket off the sleeve's bottom ring round the idler
    for (const s of [-1, 1]) {
      white.low.add(plate(filleted([[R + 0.03, yFoot + 0.01, 0.01], [3.86, yFoot + 0.01, 0.05], [4.04, C.yBottom - 0.04, 0.04], [4.04, C.yBottom + 0.04, 0.04], [3.95, C.yBottom + 0.05, 0.04], [R + 0.03, yFoot + 0.34, 0.02]], 4), 0.016, s * 0.062, 0.004), M, WHITE);
      steel.low.add(rod(0.03, -0.012, 0.012, 'z', C.x, C.yBottom, s * 0.066, 20), M);
    }
    // guides: a T-rail each side of the weight, carried on every ring and on the mullion above the floor
    const gz = 0.205, gx = 3.79;
    for (const s of [-1, 1]) {
      const head = (y0: number, y1: number): THREE.BufferGeometry[] => [rbox(0.05, y1 - y0, 0.01, gx + 0.025, (y0 + y1) / 2, s * gz, 0.002), rbox(0.01, y1 - y0, 0.05, gx, (y0 + y1) / 2, s * gz, 0.002)];
      for (const g of head(-8.75, -0.06)) steel.low.add(g, M);
      for (const g of head(-0.06, 2.3)) steel.hall.add(g, M);
    }
    const arm = (y: number, bag: Bag): void => { bag.add(rbox(0.018, 0.045, 2 * gz + 0.07, gx - 0.014, y, 0, 0.005), M, WHITE).add(rbox(0.06, 0.045, 0.05, gx - 0.05, y, 0, 0.005), M, WHITE); };
    for (const y of [...ringYs, yFoot + 0.42]) arm(y, white.low);
    for (const y of [0.3, 1.25, 2.2]) arm(y, white.hall);
    // the weight: white frame, a stack of dark plates, rollers on the rails; the chain runs through its middle
    const W = DM.weight, y0 = W.yDocked, h = W.height, hw = 0.17, k: Motion = { lift: [-CHAIN_RATE, 0, 0] };
    const put = (g: THREE.BufferGeometry, rgb: RGB): void => { mover.add(g.translate(0, y0, 0), M, rgb, k); };
    for (const s of [-1, 1]) put(rbox(2 * W.half, h, 0.022, W.r, 0, s * (hw - 0.011), 0.006), BRIGHT);
    for (const s of [-1, 1]) for (const z of [-1, 1]) put(rbox(2 * W.half, 0.07, hw - 0.035, W.r, s * (h / 2 - 0.035), z * (hw + 0.035) / 2, 0.01), BRIGHT);
    const n = 9, ph = (h - 0.16) / n;
    for (let i = 0; i < n; i++) for (const z of [-1, 1]) put(rbox(2 * W.half - 0.016, ph - 0.006, hw - 0.055, W.r, -h / 2 + 0.08 + ph * (i + 0.5), z * (0.035 + (hw - 0.055) / 2), 0.006), i % 3 === 1 ? SATIN : GUN);
    for (const s of [-1, 1]) for (const z of [-1, 1]) {
      put(rod(0.021, -0.011, 0.011, 'x', gx + 0.034, s * (h / 2 - 0.12), z * (gz - 0.028), 16), GUN);
      put(rbox(0.05, 0.05, 0.03, gx + 0.05, s * (h / 2 - 0.12), z * (hw + 0.002), 0.005), SATIN);
    }
    // clevis blocks clamp the chain above and below
    for (const s of [-1, 1]) put(rbox(0.075, 0.1, 0.075, W.r, s * (h / 2 + 0.03), 0, 0.012), SATIN);
  }

  // ---- docking: pin and claws over each arm -------------------------------------------------------------------------------------------------
  const L = DM.lug, lockLift: V = [0, 0, -DM.lock.stroke];
  const yoke = plate(filleted([[-0.15, 0.13, 0.03], [0.15, 0.13, 0.03], [0.15, 0.25, 0.04], [0.065, 0.36, 0.06], [0.055, 0.9, 0.03], [-0.055, 0.9, 0.03], [-0.065, 0.36, 0.06], [-0.15, 0.25, 0.04]], 4), 0.026, 0, 0.005, [circle(0.026, 0, 0.27)]);
  const clawOut: P2[] = filleted([[-0.018, 0.028, 0.02], [0.022, 0.026, 0.02], [0.03, -0.06, 0.05], [0.012, -0.2, 0.05], [-0.07, -0.214, 0.012], [-0.076, -0.186, 0.01], [-0.03, -0.165, 0.03], [-0.014, -0.07, 0.05]], 4);
  for (const a of ARMS) {
    const M = mastFrame(a);
    white.hall.add(face(yoke, 3.735, 0, 0), M, WHITE);
    for (const y of [0.52, 0.82]) white.hall.add(rbox(0.06, 0.04, 0.11, 3.77, y, 0, 0.008), M, WHITE);
    steel.hall.add(turned([[0, 0.4], [0.026, 0.4], [0.04, 0.412], [0.04, 0.44], [0.034, 0.446], [0.034, 0.83], [0.04, 0.836], [0.04, 0.872], [0.028, 0.884], [0, 0.884]], 'y', L.r, 0, 0, 28), M);
    steel.hall.add(rod(0.008, 0, 0.05, 'z', L.r, 0.855, 0.03, 10), M, BRIGHT); // hydraulic port
    // pin: polished rod, foot with a seat for the lug (modelled raised)
    const raised = L.y + DM.lock.stroke;
    mover.add(turned([[0, raised], [0.03, raised], [0.036, raised + 0.006], [0.036, raised + 0.03], [0.016, raised + 0.045], [0.016, raised + 0.045], [0.016, raised + 0.44], [0, raised + 0.44]], 'y', L.r, 0, 0, 24), M, BRIGHT, { lift: lockLift });
    for (const s of [-1, 1]) {
      const pz = s * 0.1, py = 0.215, k: Motion = { pivot: [L.r, py, pz], axis: [1, 0, 0], spin: [0, 0, s * DM.lock.swing] };
      const claw = plate(clawOut.map(([u, y]): P2 => [u, y]), 0.028, 0, 0.004).rotateY(Math.PI / 2); // drawn for the -z side, tip toward +z
      if (s > 0) { claw.scale(1, 1, -1); flip(claw); }
      // modelled closed, then swung open: the clamps' rate brings it back
      claw.applyMatrix4(new THREE.Matrix4().makeRotationX(-s * DM.lock.swing)).translate(L.r, py, pz);
      mover.add(claw, M, GUN, k);
      mover.add(rod(0.02, 3.747, 3.822, 'x', 0, py, pz, 18), M, BRIGHT, k);
    }
  }

  return { frame: white.hall.merge(), steel: steel.hall.merge(), sleeveFrame: white.low.merge(), sleeveSteel: steel.low.merge(), machine: mover.merge(), ropes: ropeGeometry(), panes: glass.merge() };
}

export function buildDiscGlass(lib: MaterialLibrary): DiscGlassBuild {
  const group = new THREE.Group();
  group.name = 'discGlass';
  const shapes = farmed('void/discGlass', discGlassShapes);

  // ---- materials -------------------------------------------------------------------------------------------------------------------------------
  const paintHall = (lib.get('metroWhitePaint') as THREE.MeshStandardMaterial).clone();
  paintHall.name = 'discGlassPaint';
  paintHall.color.set(0xf3ede1); paintHall.roughness = 0.4;
  const paintLow = voidMaterial(lib, 'metroWhitePaint', { voidLight: true, tag: 'discGlass' });
  paintLow.color.set(0xdad1c0);
  const satin = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => { m.color.set(0xffffff); m.roughness = 0.34; m.vertexColors = true; return m; };
  const steelHall = satin((lib.get('metroSteelSatin') as THREE.MeshStandardMaterial).clone());
  steelHall.name = 'discGlassSteel';
  const steelLow = satin(voidMaterial(lib, 'metroSteelSatin', { voidLight: true, tag: 'discGlass' }));
  const moverMat = steelHall.clone();
  moverMat.name = 'discGlassMachine';
  excludeDirectionalLight(moverMat); // it moves through the static shadow map: the hall's sky and lamps light it, not the unshadowed sun
  kinematic(moverMat, true);
  const unsunned = (): THREE.MeshStandardMaterial => { const m = steelHall.clone(); excludeDirectionalLight(m); return m; };
  const ropeMat = ropeMaterial(unsunned());
  ropeMat.name = 'discGlassRope'; ropeMat.vertexColors = false; ropeMat.color.set(0x8f9092); ropeMat.roughness = 0.42;
  const chainMat = chainMaterial(unsunned());
  chainMat.name = 'discGlassChain'; chainMat.vertexColors = false; chainMat.color.set(0x5c5e62); chainMat.roughness = 0.36;
  const glassMat = (lib.get('metroGlassClear') as THREE.MeshPhysicalMaterial).clone();
  glassMat.name = 'discGlassPanes';
  glassMat.opacity = 0.07; glassMat.envMapIntensity = 1.1; glassMat.color.set(0xe6f3ec);
  glazing(glassMat);
  excludeDirectionalLight(glassMat); // reflections only: the low hall sun would burn a glare spot into every pane
  kinematic(glassMat);

  // ---- meshes ----------------------------------------------------------------------------------------------------------------------------------
  let calls = 0, triangles = 0;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, shadow: boolean): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (!shadow) m.userData.noShadow = true;
    group.add(m);
    calls++; triangles += (geo.index ?? geo.getAttribute('position')).count / 3;
    return m;
  };
  add(shapes.frame, paintHall, 'discGlassFrame', true);
  add(shapes.steel, steelHall, 'discGlassSteel', true);
  add(shapes.sleeveFrame, paintLow, 'discGlassSleeveFrame', false);
  add(shapes.sleeveSteel, steelLow, 'discGlassSleeveSteel', false);
  const machine = add(shapes.machine, moverMat, 'discGlassMachine', false);
  machine.geometry.computeBoundingSphere(); // the chain weights stay between their sprockets, the leaves under the beam
  machine.geometry.boundingSphere!.radius += 1;
  add(shapes.ropes, ropeMat, 'discGlassRopes', false);
  add(shapes.panes, glassMat, 'discGlassPanes', false).renderOrder = 2;

  const C = DM.chain, link = linkGeometry(), nLinks = CHAIN.links * CHAINS.length;
  const ids = new Float32Array(nLinks), chain = new THREE.InstancedMesh(link, chainMat, nLinks);
  CHAINS.forEach((a, c) => { const M = mastFrame(a); for (let i = 0; i < CHAIN.links; i++) { chain.setMatrixAt(c * CHAIN.links + i, M); ids[c * CHAIN.links + i] = i; } });
  link.setAttribute('aLink', new THREE.InstancedBufferAttribute(ids, 1));
  chain.name = 'discGlassChains';
  chain.userData.noShadow = true;
  chain.boundingSphere = new THREE.Sphere(v3(CX, (C.yTop + C.yBottom) / 2, CZ), 7.5);
  group.add(chain);
  calls++; triangles += (link.getAttribute('position').count / 3) * nLinks;

  const update = (discY: number, doors: number, clamps: number, doorGlow?: THREE.Vector3): void => {
    uDrive.value.set(discY, doorAngle(doors), clamps * clamps * (3 - 2 * clamps));
    if (doorGlow) uDoorGlow.value.copy(doorGlow);
  };
  update(DISC.topY, 1, 1);
  return { group, update, stats: { calls, triangles } };
}

/** Reverses the winding of a mirrored part. */
function flip(g: THREE.BufferGeometry): void {
  for (const at of [g.getAttribute('position'), g.getAttribute('normal')] as THREE.BufferAttribute[]) for (let i = 0; i < at.count; i += 3) {
    const x = at.getX(i + 1), y = at.getY(i + 1), z = at.getZ(i + 1);
    at.setXYZ(i + 1, at.getX(i + 2), at.getY(i + 2), at.getZ(i + 2)); at.setXYZ(i + 2, x, y, z);
  }
}
