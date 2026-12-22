import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FUNICULAR, LIFTS, OCULUS, SKY, THRESHOLD, funicularCrownAt } from '../../layoutMetro';
import { tagThresholdEnv } from '../../lighting/looks';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { sweep, v3, type Frame, type P2 } from '../concourse/geo';
import { vertexGlow } from './glow';
import { bare, filleted } from './megaLift';
import { THRESHOLD_LOOK } from './threshold/thresholdLight';
import { installCapturedBandAmbient, installSharedVoidLight } from './voidLight';

/**
 * Machinery of the funicular and the capsule lifts: one vertex-driven material carries white paint, satin steel, rubber, stone-toned decks
 * and warm emitters in a single draw call. Every vertex has a linear `color` and `aMat` = (metalness, roughness, own light), where the
 * last is warm light from nearby lamps baked as a fraction of the albedo. Colours above 1.2 are HDR emitters (see vertexGlow).
 */
export interface Finish { readonly rgb: readonly [number, number, number]; readonly metal: number; readonly rough: number; readonly light?: number }

export const PAINT: Finish = { rgb: [0.66, 0.62, 0.55], metal: 0, rough: 0.44 };
export const STEEL: Finish = { rgb: [0.49, 0.505, 0.52], metal: 1, rough: 0.27 };
export const BRIGHT: Finish = { rgb: [0.68, 0.695, 0.71], metal: 1, rough: 0.2 };
export const IRON: Finish = { rgb: [0.105, 0.1, 0.095], metal: 0.75, rough: 0.46 };
export const RUBBER: Finish = { rgb: [0.016, 0.0155, 0.015], metal: 0, rough: 0.72 };
export const DECK: Finish = { rgb: [0.36, 0.33, 0.275], metal: 0, rough: 0.34 };
export const DARK_STONE: Finish = { rgb: [0.05, 0.045, 0.04], metal: 0, rough: 0.4 };
/** Warm lamps, about 3200 K. */
export const LAMP: Finish = { rgb: [2.5, 1.66, 0.94], metal: 0, rough: 1 };
/** The lens under a lift car: brighter, so it still reads as a lamp against the daylit sky. */
export const LENS: Finish = { rgb: [4.4, 2.75, 1.42], metal: 0, rough: 1 };
export const LAMP_SOFT: Finish = { rgb: [1.5, 1.05, 0.64], metal: 0, rough: 1 };
export const lit = (f: Finish, light: number): Finish => ({ ...f, light });

/** Position + normal + `color` + `aMat`, non-indexed, so every part of a machine merges with every other. */
export function part(g: THREE.BufferGeometry, f: Finish): THREE.BufferGeometry {
  const out = bare(g), n = out.getAttribute('position').count;
  const col = new Float32Array(n * 3), mat = new Float32Array(n * 3), m = [f.metal, f.rough, f.light ?? 0] as const;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { col[i * 3 + k] = f.rgb[k]!; mat[i * 3 + k] = m[k]!; }
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
  return out;
}
export function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('machine: mergeGeometries failed');
  for (const p of parts) p.dispose();
  parts.length = 0;
  g.computeBoundingSphere();
  return g;
}
export type AddPart = (g: THREE.BufferGeometry, f: Finish) => void;

// ---------------------------------------------------------------------------------------------
// light
// ---------------------------------------------------------------------------------------------
const f3 = (n: number): string => n.toFixed(4);
/** Floor heights of the two lift cars (world y), read by the lantern wash. */
export const liftCarY = { value: new THREE.Vector2(-30, -70) };

const TS = FUNICULAR.topStation;
/**
 * Light of the funicular's top station: glowing vault and side walls round a bay outside the drum, where the Threshold's own band light has
 * faded out, running on down the tunnel and spilling through the portal onto the Threshold floor.
 */
const BAY_GLSL = `
vec3 funBayLight(vec3 P, vec3 N) {
  if (P.x < 13.0 || P.y > -22.0) return vec3(0.0); // everywhere else in the station: free
  float dz = abs(P.z - ${f3(FUNICULAR.z)});
  float inX = smoothstep(19.9, 21.0, P.x) * (1.0 - smoothstep(${f3(FUNICULAR.skySlot.xMax - 1)}, ${f3(FUNICULAR.skySlot.xMax + 2.5)}, P.x));
  float spill = 0.42 * exp(-0.55 * max(20.4 - P.x, 0.0)) * (1.0 - smoothstep(2.5, 6.5, dz)) * (1.0 - smoothstep(20.4, 21.4, P.x));
  float inY = smoothstep(-34.5, -31.0, P.y) * mix(0.42, 1.0, smoothstep(-31.2, -29.9, P.y));
  float side = 0.5 + 0.5 * smoothstep(0.0, 3.6, dz);
  float e = 0.36 + 0.34 * max(N.y, 0.0) + 0.16 * max(-N.y, 0.0) + 0.24 * abs(N.z) * side + 0.14 * abs(N.x);
  return vec3(1.0, 0.75, 0.51) * (e * 1.5 * inY * (inX + spill));
}`;
/** Light a lift car throws down its shaft from the lens under its floor, and out through its glass. */
const LANTERN_GLSL = `
uniform vec2 uCarY;
vec3 liftLantern(vec3 P, vec3 N) {
  float e = 0.0;
  for (int i = 0; i < 2; i++) {
    float cy = i == 0 ? uCarY.x : uCarY.y;
    vec2 ax = i == 0 ? vec2(${LIFTS.positions[0]!.map(f3).join()}) : vec2(${LIFTS.positions[1]!.map(f3).join()});
    vec3 q = vec3(ax.x - P.x, cy - 0.3 - P.y, ax.y - P.z);
    if (q.y > 9.0 || q.y < -5.0 || abs(q.z) > 3.0) continue;
    float d = length(q);
    e += 2.6 * max(q.y / d, 0.0) * max(0.25 + 0.75 * dot(N, q / d), 0.0) / (d * d + 0.7);
    vec3 b = vec3(q.x, cy + clamp(P.y - cy, 0.3, 2.4) - P.y, q.z);
    float bd = length(b);
    e += 0.75 * max(0.3 + 0.7 * dot(N, b / bd), 0.0) / (bd * bd + 0.4);
  }
  return vec3(1.0, 0.72, 0.46) * e;
}`;

/** Adds `code`'s light function to a standard material as albedo x light (own varyings, so it stacks on the void light). */
function installLight(mat: THREE.MeshStandardMaterial, id: string, code: string, call: string, uniforms: Record<string, THREE.IUniform> = {}): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const w = `v${id}W`, n = `v${id}N`;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `varying vec3 ${w};\nvarying vec3 ${n};\nvoid main() {`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  {
    vec4 mlP = vec4(transformed, 1.0);
    vec3 mlN = objectNormal;
    #ifdef USE_INSTANCING
      mlP = instanceMatrix * mlP;
      mlN = mat3(instanceMatrix) * mlN;
    #endif
    ${w} = (modelMatrix * mlP).xyz;
    ${n} = normalize(mat3(modelMatrix) * mlN);
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 ${w};\nvarying vec3 ${n};${code}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${call}(${w}, normalize(${n}) * (gl_FrontFacing ? 1.0 : -1.0)) * (1.0 - 0.8 * metalnessFactor);`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|${id}`;
}
export const installBayLight = (mat: THREE.MeshStandardMaterial): void => installLight(mat, 'FunBay', BAY_GLSL, 'funBayLight');
export const installLantern = (mat: THREE.MeshStandardMaterial): void => installLight(mat, 'LiftLamp', LANTERN_GLSL, 'liftLantern', { uCarY: liftCarY });

export interface MachineOptions {
  /** 'deep' takes the cavern sun; 'void' and 'both' do not. 'void' also takes the void's analytic ring and rib-wall light. */
  readonly zone: 'void' | 'deep' | 'both';
  /** Reflects the Threshold's rib wall. */
  readonly threshold?: boolean;
  readonly bay?: boolean;
  readonly lantern?: boolean;
}
export function machineMaterial(name: string, o: MachineOptions): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name, color: 0xffffff, metalness: 1, roughness: 1, envMapIntensity: 1.15 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMat;\nvarying vec3 vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMat = aMat;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMat;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.76, 0.52) * vMat.z;');
  };
  m.customProgramCacheKey = () => 'machine';
  if (o.zone === 'void') installSharedVoidLight(m, name);
  if (o.bay) installBayLight(m);
  if (o.lantern) installLantern(m);
  if (o.zone !== 'deep') excludeDirectionalLight(m);
  if (o.threshold) {
    m.userData.brushStretch = 0.45;
    if (o.zone === 'void') installCapturedBandAmbient(m, { cx: OCULUS.cx, cz: OCULUS.cz, radius: THRESHOLD.rOuter, holeR: THRESHOLD.rInner }, THRESHOLD_LOOK.fill);
    tagThresholdEnv(m);
  }
  vertexGlow(m); // last, so it drops an emitter's albedo before any of the light terms above read it
  return m;
}
/** Height of the portal arch (and of the vault behind it) over the station floor at `dz` metres off the track axis; 0 outside it. */
export const BAY_ARCH = { half: TS.zMax - FUNICULAR.z, springY: THRESHOLD.y + 1.75, crownY: THRESHOLD.y + TS.portalHeight - 0.03 } as const;
export const bayArchY = (dz: number): number => {
  const q = 1 - (dz / BAY_ARCH.half) ** 2;
  return q <= 0 ? BAY_ARCH.springY : BAY_ARCH.springY + (BAY_ARCH.crownY - BAY_ARCH.springY) * Math.sqrt(q);
};
/** Ceiling of the tunnel that takes the funicular from the bay's end wall down to the sky slot. */
export const tunnelCeilY = (x: number): number => Math.max(funicularCrownAt(x) + 0.42, SKY.y + 0.55);
/** The arch as (z - axis, y) points from the floor on one side over the crown to the floor on the other; `inset` moves it inward. */
export function bayArchPath(inset = 0, segs = 28): P2[] {
  const a = BAY_ARCH.half - inset, b = BAY_ARCH.crownY - BAY_ARCH.springY - inset;
  const out: P2[] = [[-a, THRESHOLD.y]];
  for (let i = 0; i <= segs; i++) { const t = Math.PI - (Math.PI * i) / segs; out.push([a * Math.cos(t), BAY_ARCH.springY + b * Math.sin(t)]); }
  out.push([a, THRESHOLD.y]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// geometry
// ---------------------------------------------------------------------------------------------
const TAU = Math.PI * 2;
/** Rounded rectangle section a0..a1 x b0..b1. */
export const roundRect = (a0: number, a1: number, b0: number, b1: number, r: number, seg = 2): P2[] => filleted([[a0, b0, r], [a1, b0, r], [a1, b1, r], [a0, b1, r]], seg);
export const circleSec = (r: number, n: number, ca = 0, cb = 0): P2[] => Array.from({ length: n }, (_, i): P2 => [ca + r * Math.cos((i / n) * TAU), cb + r * Math.sin((i / n) * TAU)]);

const axes = (d: THREE.Vector3, up: THREE.Vector3): { a: THREE.Vector3; b: THREE.Vector3 } => {
  const a = up.clone().cross(d).normalize();
  return { a, b: d.clone().cross(a).normalize() };
};
/** Bar between two points with a constant section (a = across, b = toward `up`). */
export function bar(p0: THREE.Vector3, p1: THREE.Vector3, sec: readonly P2[], up = v3(0, 1, 0), caps = true): THREE.BufferGeometry {
  const { a, b } = axes(p1.clone().sub(p0).normalize(), up);
  return bare(sweep(sec, [{ o: p0.clone(), a, b }, { o: p1.clone(), a, b }], { closed: true, caps }));
}
/** Round rod between two points. */
export function rod(p0: THREE.Vector3, p1: THREE.Vector3, r: number, n = 10): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, p0.distanceTo(p1), n);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), p1.clone().sub(p0).normalize()));
  g.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
  return bare(g);
}
/** Tube along a smooth curve through `pts`. */
export function tube(pts: readonly THREE.Vector3[], r: number, segs: number, n = 10): THREE.BufferGeometry {
  return bare(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...pts], false, 'centripetal'), segs, r, n));
}
/** Member along a curve whose rounded section goes from (w0 x d0) to (w1 x d1); w along `side`. */
export function member(pts: readonly THREE.Vector3[], side: THREE.Vector3, s0: readonly [number, number], s1: readonly [number, number], segs: number, round = 0.4): THREE.BufferGeometry {
  const curve = pts.length === 2 ? new THREE.LineCurve3(pts[0]!, pts[1]!) : new THREE.CatmullRomCurve3([...pts], false, 'centripetal');
  const base = roundRect(-0.5, 0.5, -0.5, 0.5, round * 0.5, 3), n = base.length;
  const rings = Array.from({ length: segs + 1 }, (_, i) => {
    const t = i / segs, o = curve.getPoint(t), d = curve.getTangent(t).normalize();
    const b = d.clone().cross(side).normalize(), a = b.clone().cross(d).normalize();
    const w = s0[0] + (s1[0] - s0[0]) * t, h = s0[1] + (s1[1] - s0[1]) * t;
    return base.map(([p, q]) => o.clone().addScaledVector(a, p * w).addScaledVector(b, q * h));
  });
  const pos: number[] = [], idx: number[] = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < segs; i++) for (let k = 0; k < n; k++) { const p = i * n + k, q = i * n + ((k + 1) % n); idx.push(p, q, q + n, p, q + n, p + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // outward winding: compare one face with its offset from the ring centre
  const c0 = curve.getPoint(0), e1 = rings[0]![1]!.clone().sub(rings[0]![0]!), e2 = rings[1]![1]!.clone().sub(rings[0]![0]!);
  if (e1.cross(e2).dot(rings[0]![0]!.clone().sub(c0)) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } g.setIndex(idx); }
  g.computeVertexNormals();
  return bare(g);
}
/** Lathe about an axis: profile (radius, along the axis), axis `d` through `o`. */
export function turned(prof: readonly P2[], o: THREE.Vector3, d: THREE.Vector3, segs = 24): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), segs);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.clone().normalize()));
  g.translate(o.x, o.y, o.z);
  return bare(g);
}
/** Frames round a closed plan outline (x, z), counter-clockwise: a = outward (mitred), b = up. */
export function outlineFrames(pts: ReadonlyArray<readonly [number, number]>, y: number, keep: (x: number, z: number) => boolean = () => true): Frame[] {
  const n = pts.length, out: Frame[] = [];
  const nrm = (i: number): [number, number] => { const p = pts[i % n]!, q = pts[(i + 1) % n]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; };
  let start = 0;
  for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n]!, b = pts[i]!; if (!keep(a[0], a[1]) && keep(b[0], b[1])) { start = i; break; } }
  for (let k = 0; k <= n; k++) {
    const i = (start + k) % n, [x, z] = pts[i]!;
    if (!keep(x, z)) break;
    const n0 = nrm((i + n - 1) % n), n1 = nrm(i), s = 1 / Math.max(0.35, (1 + n0[0] * n1[0] + n0[1] * n1[1]));
    out.push({ o: v3(x, y, z), a: v3((n0[0] + n1[0]) * s, 0, (n0[1] + n1[1]) * s), b: v3(0, 1, 0) });
  }
  return out;
}

/**
 * Spoked wheel about +Z, outer radius 1, width 1 (scaled per instance): grooved rim, hub cap and web with rounded windows, so its turning
 * reads at a distance.
 */
export function spokedWheel(spokes: number, segs: number, grooves: number, rimDepth: number): THREE.BufferGeometry {
  const rim: P2[] = [[1 - rimDepth, -0.5], [0.985, -0.5], [1, -0.44]];
  for (let g = 0; g < grooves; g++) {
    const c = -0.5 + 0.1 + (0.8 * (g + 0.5)) / grooves, h = (0.8 / grooves) * 0.36;
    rim.push([1, c - h], [0.955, c - h * 0.35], [0.955, c + h * 0.35], [1, c + h]);
  }
  rim.push([1, 0.44], [0.985, 0.5], [1 - rimDepth, 0.5], [1 - rimDepth, -0.5]);
  const Z = v3(0, 0, 1), O = v3();
  const out = [part(turned(rim, O, Z, segs), lit(STEEL, 0.1))];
  const web = new THREE.Shape(circleSec(1 - rimDepth + 0.01, segs).map(([x, y]) => new THREE.Vector2(x, y)));
  const r0 = 0.3, r1 = 1 - rimDepth - 0.07;
  for (let k = 0; k < spokes; k++) {
    const a0 = (k / spokes) * TAU, a1 = ((k + 1) / spokes) * TAU, w = 0.055;
    const pts: P2[] = [], m = 6;
    for (let i = 0; i <= m; i++) { const a = a0 + w / r1 + ((a1 - a0 - (2 * w) / r1) * i) / m; pts.push([r1 * Math.cos(a), r1 * Math.sin(a)]); }
    for (let i = 0; i <= 2; i++) { const a = a1 - w / r0 - ((a1 - a0 - (2 * w) / r0) * i) / 2; pts.push([r0 * Math.cos(a), r0 * Math.sin(a)]); }
    web.holes.push(new THREE.Path(pts.reverse().map(([x, y]) => new THREE.Vector2(x, y))));
  }
  const plateG = new THREE.ExtrudeGeometry(web, { depth: 0.24, bevelEnabled: false, curveSegments: 4 });
  plateG.translate(0, 0, -0.12);
  out.push(part(plateG, lit(PAINT, 0.18)));
  out.push(part(turned([[0, -0.56], [0.13, -0.56], [0.15, -0.5], [0.2, -0.34], [0.2, 0.34], [0.15, 0.5], [0.13, 0.56], [0, 0.56]], O, Z, 18), BRIGHT));
  return mergeParts(out);
}

/** Ultra-clear glass for movers that cross both zones: green grazing edge, no sun. */
export function bothZoneGlass(name: string): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    name, color: 0xe4f2ee, metalness: 0, roughness: 0.035, transparent: true, opacity: 0.11, depthWrite: false,
    envMapIntensity: 1.55, ior: 1.5, specularIntensity: 1, side: THREE.DoubleSide,
  });
  excludeDirectionalLight(m);
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `float edgeF = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0);
       outgoingLight = mix(outgoingLight, vec3(0.30, 0.62, 0.50), edgeF * 0.45);
       diffuseColor.a = mix(diffuseColor.a, 0.58, edgeF);
       #include <opaque_fragment>`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|glassEdge`;
  return m;
}

/** Glass parts merge as position + normal + uv. */
export function glassPart(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = bare(g);
  out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2));
  return out;
}
