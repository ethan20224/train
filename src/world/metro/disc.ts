import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary, MaterialName } from '../../core/types';
import { CROSSING, DISC, DISC_DETAIL as DD, OCULUS, OCULUS_CONTROLS, SKY, discScreenTransform } from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { GeoBag, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import type { MetroAssets } from './assets';
import type { DiscDisplays } from './discDisplays';
import { buildDoorEtchingPair, type DoorEtchingAtlas, type DoorEtchingPair } from './discDoorArt';
import { vertexGlow } from './glow';
import type { MetroMaterials } from './materials';
import { DISC_MACHINE, glazing } from './discGlass';
import { LIFT_DETAIL, bare, filleted, guideArm, mastFrame, plate, rbox } from './megaLift';

/**
 * The Sinking Floor (spec §2.4): a round glass car on a floor of the hall's own marble with an inlaid medallion echoing the kiosk floor. Curved
 * clear walls between slim white mullions, two sliding leaves toward the gangway, a white crown under a shallow glass dome; a ring of glass
 * let into the floor between medallion and outer band, so riders see the shaft fall away between the ribs that carry it; bronze shells below
 * with rings of warm light. The hoist ropes take hold of the crown over the four guide arms, whose roller carriages run on the mega-lift masts.
 * Local y = 0 is the walking surface; the group sits at world y = disc.y every displayed frame.
 * Geometry is built at world x / z so the marble's world-projected texture continues the hall floor when the disc is docked.
 * Also builds the Crossing-floor well gate (curved leaves at the well rim, driven by the same phase as the car's doors).
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;
const SOUTH = Math.PI * 1.5;
const N = DD.segments;
const UP = v3(0, 1, 0);

/** Flat disc / annulus at height y with the shared 96-gon (exact shared vertices between neighbouring rings, so no cracks). */
function flat(r0: number, r1: number, y = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const P = (r: number, i: number): [number, number, number] => [CX + r * Math.cos((i / N) * TAU), y, CZ + r * Math.sin((i / N) * TAU)];
  for (let i = 0; i < N; i++) {
    // wound so the normal faces +y (angle increases from +x toward +z)
    if (r0 === 0) pos.push(CX, y, CZ, ...P(r1, i + 1), ...P(r1, i));
    else pos.push(...P(r0, i), ...P(r1, i + 1), ...P(r1, i), ...P(r0, i), ...P(r0, i + 1), ...P(r1, i + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Marble disc r < ringInner with the star cut out, and the star itself (dark marble), as two shape geometries in the XZ plane. */
function starParts(): { field: THREE.BufferGeometry; star: THREE.BufferGeometry } {
  const { points, outer, inner } = DD.star;
  // the star apex points at due south so it lines up with the gangway; the shape is in (x, -z) so it can be rotated flat
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = SOUTH + (i / (points * 2)) * TAU;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(new THREE.Vector2(CX + r * Math.cos(a), -(CZ + r * Math.sin(a))));
  }
  const star = new THREE.ShapeGeometry(new THREE.Shape(pts));
  const field = new THREE.Shape();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const p = new THREE.Vector2(CX + DD.ringR[0] * Math.cos(a), -(CZ + DD.ringR[0] * Math.sin(a)));
    if (i === 0) field.moveTo(p.x, p.y); else field.lineTo(p.x, p.y);
  }
  field.holes.push(new THREE.Path([...pts].reverse()));
  const fieldGeo = new THREE.ShapeGeometry(field);
  for (const g of [star, fieldGeo]) g.rotateX(-Math.PI / 2);
  return { field: fieldGeo, star };
}

const ringFrames = (r: number, y: number, a0: number, a1: number, n: number): Frame[] => {
  const out: Frame[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    const radial = v3(Math.cos(t), 0, Math.sin(t));
    out.push({ o: v3(CX + r * radial.x, y, CZ + r * radial.z), a: radial, b: UP.clone() });
  }
  return out;
};

/** Bowl surface below the slab: depth at radius r. */
const bowlY = (r: number): number => {
  const k = Math.min(1, r / (DISC.r - 0.04));
  return -DD.slabT - 0.05 - (DD.bowlDepth - 0.05) * (1 - k * k) ** 1.35;
};

/** On every guide arm (mast frame): the lug the hall's docking claws take hold of. */
export function armFittings(): THREE.BufferGeometry[] {
  const { lug } = DISC_MACHINE;
  const p: P2[] = [[0.034, -0.1], [0.034, -0.052], [0.022, -0.036], [0.014, -0.026], [0.014, lug.y - 0.026], [lug.headR, lug.y - 0.02], [lug.headR, lug.y - 0.006], [lug.headR - 0.006, lug.y], [0, lug.y]];
  return [bare(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 24).translate(lug.r, 0, 0))];
}

/** Azimuths of the car's mullions: they line up with those of the hall enclosure; the four over the guide arms carry the floor from the crown. */
const MULLIONS = Array.from({ length: 13 }, (_, i) => SOUTH + ((45 + 22.5 * i) * Math.PI) / 180);
const ARMS = [1, 3, 5, 7].map((k) => (k * Math.PI) / 4);
const isArm = (a: number): boolean => ARMS.some((q) => Math.abs(Math.sin((a - q) / 2)) < 1e-6);
/** Glass dome of the car: height at radius r, from the crown to the hub. */
const DOME = { r0: 3.26, y0: 2.5, r1: 0.92, rise: 0.36 } as const;
const domeY = (r: number): number => DOME.y0 + DOME.rise * (1 - Math.max(0, (r - DOME.r1) / (DOME.r0 - DOME.r1)) ** 2);

export interface DiscHelmState {
  press: { helmTop: number; helmBottom: number; helmHold: number };
  docked: 'top' | 'bottom' | null;
  target: 'top' | 'bottom';
  paused: boolean;
  canHold: boolean;
  sealed: boolean;
  exhibition?: boolean;
  carDoorGlow?: THREE.Vector3;
  wellDoorGlow?: THREE.Vector3;
}

export interface DiscVisuals {
  /** Everything that moves with the disc (world y = disc.y). */
  group: THREE.Group;
  /** 2035 Monolith curved sliding glass well-gate leaves at the Crossing-floor level (no bronze/brass). */
  wellGate: THREE.Group;
  /** Deep-environment materials owned by wellGate (for metro.userData.deepMaterials). */
  wellDeepMaterials: THREE.Material[];
  /** Interior materials shared across void and deep zones (populated by mountInterior). */
  bothZoneMaterials: THREE.Material[];
  /** Mount sculpted interior hero pieces (screen blades, Helm lectern, north crescent bench, rail rests, dome compass ring) and split-compass door etchings. */
  mountInterior(assets: MetroAssets, displays: DiscDisplays, doorEtching?: DoorEtchingAtlas): THREE.Material[];
  /** Per displayed frame: height, and the door phases (0 shut, 1 open) of the well gate at the Crossing and of the car itself. */
  update(y: number, wellGate: number, carDoors: number, helm?: DiscHelmState, realClock?: number): void;
}

/** Eased open fraction of the leaves for a phase. */
export const gateOpenFraction = (phase: number): number => phase * phase * (3 - 2 * phase);

/** Wall of the car: radius, height, half-angle of the south doorway; the leaves run on their own radius just outside the fixed glass. */
export const DISC_BARRIER = { r: DD.rimR, height: DD.wallHeight, gapHalf: (17 * Math.PI) / 180, leafR: DD.rimR + 0.042, leafTop: 2.35, glassT: 0.016 } as const;

/** Curved horizontal arc-strip solid in local space around (0, 0, 0), spanning angles [a0, a1] at radius r, thickness t, y0..y1. */
function curvedArcStrip(r: number, t: number, y0: number, y1: number, a0: number, a1: number, segs: number): THREE.BufferGeometry {
  const prof: P2[] = [[-t / 2, y0], [t / 2, y0], [t / 2, y1], [-t / 2, y1]];
  const frames: Frame[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const rad = v3(Math.cos(a), 0, Math.sin(a));
    frames.push({ o: v3(r * rad.x, 0, r * rad.z), a: rad, b: UP.clone() });
  }
  return sweep(prof, frames, { closed: true, caps: true });
}

/** Single curved Monolith sliding leaf prototype centred around SOUTH (-pi/2), spanning [-halfArc, +halfArc]. */
function buildCurvedWellLeaf(rLeaf: number, halfArc: number): { frame: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const h = LIFT_DETAIL.wellGlass.height;
  const topH = 0.044, botH = 0.088, frameT = 0.028, glassT = 0.012;
  const stileArc = 0.032 / rLeaf; // 32 mm slim stainless end stiles
  const gapArc = 0.004 / rLeaf;   // 4 mm hairline meeting clearance
  const a0 = SOUTH - halfArc + gapArc;
  const a1 = SOUTH + halfArc - gapArc;
  const segs = 12;

  const norm = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const out = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
    if (!out.getAttribute('normal')) out.computeVertexNormals();
    return out;
  };
  const fParts = [
    norm(curvedArcStrip(rLeaf, frameT, 0.012, 0.012 + botH, a0, a1, segs)),
    norm(curvedArcStrip(rLeaf, frameT, h - topH, h, a0, a1, segs)),
    norm(curvedArcStrip(rLeaf, frameT, 0.012 + botH, h - topH, a0, a0 + stileArc, 2)),
    norm(curvedArcStrip(rLeaf, frameT, 0.012 + botH, h - topH, a1 - stileArc, a1, 2)),
  ];
  const frame = mergeGeometries(fParts, false)!;
  for (const p of fParts) p.dispose();
  frame.computeBoundingSphere();

  const glass = norm(curvedArcStrip(rLeaf, glassT, 0.012 + botH - 0.005, h - topH + 0.005, a0 + stileArc - 0.002, a1 - stileArc + 0.002, segs));
  glass.computeBoundingSphere();
  return { frame, glass };
}

const _leafMat = new THREE.Matrix4();

/** Direct sun on the car's metal and paint: none in the hall and the void (the car is not in the static shadow map, so the low hall sun would burn on it), all of it under the buried sky. */
const uSun = { value: 0 };
const sunAt = (y: number): number => { const t = Math.min(1, Math.max(0, (SKY.y + 1 - y) / 3)); return t * t * (3 - 2 * t); };
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothRange = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Century-Shift interior crown/hub rim light: 0 = 1910 warm ivory at Grand Hall, 1 = 2035 warm-neutral 3900 K below Buried Sky; dims through dark bedrock (-10..-22 m). */
const uEraT = { value: 0 };
const uEraDim = { value: 1 };
const uCarDoorGlow = { value: new THREE.Vector3(0.42, 0.36, 0.27) };
const HELM_BTN_NORMAL = v3(0, 0.8480, 0.5299).normalize();
const HELM_PLUNGE_M = 0.0025;

function sunByHeight(mat: THREE.MeshStandardMaterial): void {
  const call = 'getDirectionalLightInfo( directionalLight, directLight );', chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(call)) throw new Error('disc: three.js light chunk changed');
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uSun = uSun;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSun;')
      .replace('#include <lights_fragment_begin>', chunk.replace(call, `${call}\n\t\tdirectLight.color *= uSun;`));
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|carSun`;
}

/** Modulates emissive vertices tagged with aEraRing = 1 (interior crown & hub light rings) for the Century-Shift transition. */
function eraShift(mat: THREE.MeshStandardMaterial): void {
  const prev = mat.onBeforeCompile.bind(mat);
  const needle = 'totalEmissiveRadiance += vColor.rgb * vgGlow;';
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    if (!shader.fragmentShader.includes(needle)) throw new Error('disc: vertexGlow chunk changed');
    shader.uniforms.uEraT = uEraT;
    shader.uniforms.uEraDim = uEraDim;
    shader.uniforms.uCarDoorGlow = uCarDoorGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEraRing;\nvarying float vEraRing;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEraRing = aEraRing;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uEraT;\nuniform float uEraDim;\nuniform vec3 uCarDoorGlow;\nvarying float vEraRing;')
      .replace(
        needle,
        'if (vEraRing > 1.5) { totalEmissiveRadiance += uCarDoorGlow; diffuseColor.rgb = vec3(0.06); } else { totalEmissiveRadiance += mix(vColor.rgb, mix(vColor.rgb, vec3(2.35, 2.24, 2.10), uEraT) * uEraDim, vEraRing) * vgGlow; }',
      );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|eraShift`;
}

const eraTagged = (g: THREE.BufferGeometry, k: 0 | 1 | 2): THREE.BufferGeometry => {
  g.setAttribute('aEraRing', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));
  return g;
};

/** Clone a library material preserving shader hooks (antiTile, darkenStone, brushSteel), gated by disc-height sun mask. */
function cloneCarMat(lib: MaterialLibrary, name: MaterialName, tag: string): THREE.MeshStandardMaterial {
  const src = lib.get(name) as THREE.MeshStandardMaterial;
  const c = src.clone();
  c.name = `${tag}:${name}`;
  c.onBeforeCompile = src.onBeforeCompile;
  c.customProgramCacheKey = src.customProgramCacheKey;
  sunByHeight(c);
  return c;
}

/** Angle (rad) each barrier leaf has slid from closed. */
const uLeaf = { value: 0 };
/** Turns vertices about the disc axis by `aLeaf` (0 fixed, +-1 the two leaves) times the open angle. */
function slideLeaves(mat: THREE.MeshStandardMaterial): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uLeaf = uLeaf;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLeaf;\nuniform float uLeaf;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float lfA = aLeaf * uLeaf;
  mat2 lfR = mat2(cos(lfA), sin(lfA), -sin(lfA), cos(lfA));
  objectNormal.xz = lfR * objectNormal.xz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  transformed.xz = lfR * (transformed.xz - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)})) + vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)});`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|discLeaves`;
}
const leafed = (g: THREE.BufferGeometry, k: -1 | 0 | 1): THREE.BufferGeometry => {
  g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));
  return g;
};

export function buildDisc(lib: MaterialLibrary, kit: MetroMaterials, wellY: number): DiscVisuals {
  const group = new THREE.Group();
  group.name = 'metroDisc';

  // hall-lit materials (the disc is lit by whichever sun is active at its height). Every metal of the disc is one mesh: the material is
  // white and the vertex colour carries brass, bronze or steel (above 1.2: an emitter).
  const hallBrass = (lib.get('brass') as THREE.MeshStandardMaterial).clone();
  hallBrass.name = 'discBrass';
  const brassCol = hallBrass.color.clone();
  hallBrass.color.set(0xffffff);
  vertexGlow(hallBrass);
  eraShift(hallBrass);
  slideLeaves(hallBrass);
  sunByHeight(hallBrass);
  hallBrass.side = THREE.DoubleSide;

  const marble = new GeoBag(lib, 'floorMarble');
  const dark = new GeoBag(lib, 'darkMarble');
  const brass = new GeoBag(lib, 'brass');

  // ---- top ---------------------------------------------------------------------------------------
  const { field, star } = starParts();
  marble.add(field);
  dark.add(star);
  marble.add(flat(DD.bandR[1] + DD.bandLine, DISC.r));
  dark.add(flat(DD.bandR[0] + DD.bandLine, DD.bandR[1]));
  brass.add(flat(DD.ringR[0], DD.ringR[1]));
  brass.add(flat(DD.bandR[0], DD.bandR[0] + DD.bandLine));
  brass.add(flat(DD.bandR[1], DD.bandR[1] + DD.bandLine));
  // glass floor: clear pane top and bottom on a steel seat, its fired edge fading out in dots
  const [gl0, gl1] = DD.glassR;
  const glass = new GeoBag(lib, 'glass', 1);
  glass.add(flat(gl0, gl1));
  glass.add(flat(gl0, gl1, 0.05).rotateX(Math.PI).translate(0, 0, 2 * CZ)); // the underside, facing down
  const seat = new GeoBag(lib, 'brass'), frit = new GeoBag(lib, 'brass');
  seat.add(flat(DD.ringR[1], gl0)); seat.add(flat(gl1, DD.bandR[0]));
  frit.add(flat(gl0, gl0 + DD.frit * 0.45, 0.0006)); frit.add(flat(gl1 - DD.frit * 0.45, gl1, 0.0006));
  for (const [r0, dir] of [[gl0 + DD.frit * 0.45, 1], [gl1 - DD.frit * 0.45, -1]] as const) for (let row = 0; row < 3; row++) {
    const rr = r0 + dir * (0.016 + row * 0.021), size = 0.0088 - row * 0.0023, n = Math.round((TAU * rr) / 0.03);
    const dot = new THREE.CircleGeometry(size, 6).rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) { const t = ((i + (row % 2) / 2) / n) * TAU; frit.add(dot, new THREE.Matrix4().makeTranslation(CX + rr * Math.cos(t), 0.0006, CZ + rr * Math.sin(t))); }
  }
  // slab edge band
  const edge = new THREE.CylinderGeometry(DISC.r, DISC.r, DD.slabT, N, 1, true);
  edge.translate(CX, -DD.slabT / 2, CZ);
  marble.add(edge);

  // ---- the car: glass walls, white mullions and crown, glass dome, sliding leaves ------------------------------------------------------
  const BR = DISC_BARRIER;
  const paint = new GeoBag(lib, 'metroWhitePaint', 1);
  const satin = new GeoBag(lib, 'brass'), lamp: THREE.BufferGeometry[] = [];
  const leafSteel = [new GeoBag(lib, 'brass'), new GeoBag(lib, 'brass')] as const;
  const leafGlow = [new GeoBag(lib, 'brass'), new GeoBag(lib, 'brass')] as const;
  const leafGlassBag = [new GeoBag(lib, 'glass', 1), new GeoBag(lib, 'glass', 1)] as const;
  {
    const sec = (x0: number, x1: number, y0: number, y1: number, r: number): P2[] => filleted([[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]], 3);
    const run = (bag: GeoBag, p: P2[], r: number, a0: number, a1: number, closed = false): void => {
      bag.add(sweep(p, ringFrames(r, 0, a0, a1, Math.max(2, Math.ceil((a1 - a0) / 0.05))), { closed: true, caps: !closed }));
    };
    const post = (bag: GeoBag, r: number, a: number, w: number, d: number, y0: number, y1: number, f = 0.005): void => { bag.add(rbox(d, y1 - y0, w, r, (y0 + y1) / 2, 0, f), mastFrame(a)); };
    const s0 = SOUTH + BR.gapHalf, s1 = SOUTH + TAU - BR.gapHalf, H = BR.height, r = BR.r;
    // floor channel, broken at the doorway, with a flush track for the leaves in front of it
    run(paint, sec(-0.026, 0.022, 0, 0.07, 0.01), r, s0, s1);
    run(satin, sec(-0.016, 0.016, -0.004, 0.005, 0.002), BR.leafR, SOUTH - 0.62, SOUTH + 0.62);
    // panes from mullion to mullion
    const cuts = [s0 + 0.012, ...MULLIONS, s1 - 0.012], g = 0.004 / r;
    for (let i = 0; i + 1 < cuts.length; i++) run(glass, sec(-BR.glassT / 2, BR.glassT / 2, 0.055, H, 0.002), r, cuts[i]! + g, cuts[i + 1]! - g);
    for (const a of MULLIONS) post(paint, r - 0.004, a, isArm(a) ? 0.046 : 0.022, 0.05, 0.02, H, 0.009);
    for (const a of [s0 + 0.007, s1 - 0.007]) post(paint, r - 0.006, a, 0.04, 0.052, 0, H, 0.009);
    // crown: one closed ring over walls and doorway
    run(paint, filleted([[-0.14, 2.43, 0.03], [-0.03, 2.36, 0.02], [0.026, 2.36, 0.012], [0.07, 2.4, 0.03], [0.07, 2.47, 0.03], [0.0, 2.525, 0.04], [-0.14, 2.505, 0.02]], 4), r, 0, TAU, true);
    run(satin, sec(0.066, 0.0725, 2.43, 2.438, 0.002), r, 0, TAU, true);
    // dome: ribs over every second mullion and over the doorway, one glass shell, hub
    const rib = ((): THREE.BufferGeometry => {
      const top: P2[] = [], low: P2[] = [];
      for (let i = 0; i <= 14; i++) { const q = 0.9 + ((3.27 - 0.9) * i) / 14; top.push([q, domeY(q) - 0.008]); low.push([q, domeY(q) - 0.045 - 0.03 * (i / 14) ** 2]); }
      return plate([...low, ...top.reverse()], 0.026, 0, 0.005);
    })();
    for (let k = 0; k < 8; k++) paint.add(rib, mastFrame(k * (Math.PI / 4)));
    const shell: THREE.Vector2[] = [];
    for (let i = 0; i <= 12; i++) { const q = DOME.r1 + 0.02 + ((DOME.r0 - DOME.r1 - 0.02) * i) / 12; shell.push(new THREE.Vector2(q, domeY(q))); }
    glass.add(new THREE.LatheGeometry([...shell].reverse(), 72).translate(CX, 0, CZ)); // outside
    glass.add(new THREE.LatheGeometry(shell.map((v) => new THREE.Vector2(v.x, v.y - 0.012)), 72).translate(CX, 0, CZ)); // inside
    const hy = DOME.y0 + DOME.rise;
    run(paint, filleted([[-0.09, -0.05, 0.02], [0.09, -0.05, 0.02], [0.1, 0.0, 0.03], [0.02, 0.05, 0.03], [-0.09, 0.04, 0.02]], 4).map(([x, y]): P2 => [x, y + hy]), 0.86, 0, TAU, true);
    glass.add(new THREE.CircleGeometry(0.79, 48).rotateX(-Math.PI / 2).translate(CX, hy + 0.02, CZ));
    glass.add(new THREE.CircleGeometry(0.79, 48).rotateX(Math.PI / 2).translate(CX, hy + 0.008, CZ));
    // warm light: a line under the hub and one under the crown
    const downRing = (q0: number, q1: number, y: number): THREE.BufferGeometry => { const o = new THREE.RingGeometry(q0, q1, 96); o.rotateX(Math.PI / 2); o.translate(CX, y, CZ); return o; };
    lamp.push(downRing(0.815, 0.9, hy - 0.052), downRing(3.272, 3.292, 2.404));
    // hoist brackets on the crown over the guide arms, a socket for each rope
    const bracket = plate(filleted([[3.43, 2.375, 0.01], [3.5, 2.4, 0.03], [3.562, 2.455, 0.02], [3.562, 2.497, 0.012], [3.43, 2.515, 0.01]], 4), 0.086, 0, 0.008);
    const { ropeR, ropeZ, anchorY } = DISC_MACHINE;
    const socket = new THREE.LatheGeometry(([[0.0195, 2.485], [0.0195, anchorY - 0.02], [0.0125, anchorY + 0.03], [0, anchorY + 0.03]] as const).map(([a, y]) => new THREE.Vector2(a, y)), 14);
    for (const a of ARMS) {
      const M = mastFrame(a);
      paint.add(bracket, M);
      for (const z of [-ropeZ, ropeZ]) satin.add(socket.clone().translate(ropeR, 0, z), M);
    }
    // handrail on stand-offs from the mullions
    const tube: P2[] = Array.from({ length: 12 }, (_, i): P2 => [0.018 * Math.cos((i / 12) * TAU), DD.railHeight + 0.018 * Math.sin((i / 12) * TAU)]);
    run(satin, tube, DD.railR, s0 + 0.03, s1 - 0.03);
    for (const a of MULLIONS) satin.add(rbox(0.075, 0.012, 0.012, DD.railR + 0.042, DD.railHeight - 0.012, 0, 0.004), mastFrame(a));
    // leaves: glass in a slim satin frame, outside the fixed glass, with sculpted brushed-stainless pull-bars & recessed seam edge-light
    const mid = 0.0015 / BR.leafR, st = 0.026 / BR.leafR, T = BR.leafTop;
    for (const [k, a0, a1] of [[0, SOUTH + mid, s0 + 0.012], [1, s1 - TAU - 0.012, SOUTH - mid]] as const) {
      const s = k === 0 ? 1 : -1;
      run(leafSteel[k], sec(-0.011, 0.011, T - 0.045, T, 0.005), BR.leafR, a0, a1);
      run(leafSteel[k], sec(-0.011, 0.011, 0.012, 0.085, 0.005), BR.leafR, a0, a1);
      for (const a of [a0 + st / 2, a1 - st / 2]) post(leafSteel[k], BR.leafR, a, 0.026, 0.022, 0.012, T);
      run(leafGlassBag[k], sec(-0.006, 0.006, 0.075, T - 0.035, 0.002), BR.leafR, a0 + st - 0.001, a1 - st + 0.001);
      // Sculpted brushed-stainless vertical pull-bar on the meeting edge (outside + subtle flush inner reveal)
      const pullM = mastFrame(SOUTH + s * (0.092 / BR.leafR));
      const cyl = (rad: number, h: number, yMid: number, xOff: number): THREE.BufferGeometry =>
        new THREE.CylinderGeometry(rad, rad, h, 12).translate(xOff, yMid, 0);
      leafSteel[k].add(cyl(0.0105, 0.68, 1.14, BR.leafR + 0.024), pullM);
      for (const cy of [0.825, 1.455]) leafSteel[k].add(cyl(0.0145, 0.024, cy, BR.leafR + 0.024), pullM);
      for (const sy of [0.88, 1.40]) leafSteel[k].add(rbox(0.026, 0.014, 0.014, BR.leafR + 0.011, sy, 0, 0.003), pullM);
      leafSteel[k].add(rbox(0.008, 0.68, 0.018, BR.leafR - 0.012, 1.14, 0, 0.003), pullM);
      // Whisper-thin recessed vertical seam edge-light strip (emits uCarDoorGlow via aEraRing = 2, zero extra draw calls!)
      leafGlow[k].add(rbox(0.020, 2.18, 0.005, BR.leafR, 1.19, 0, 0.001), mastFrame(SOUTH + s * (mid + 0.003 / BR.leafR)));
    }
  }

  // ---- underside: bronze bowl, with the downlight ring ---------------------------------------------------
  const shellOf = (r0: number, r1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const q = r0 + ((r1 - r0) * i) / n; return [q, bowlY(q)]; });
  const bronze = new GeoBag(lib, 'brass');
  const lathe = (p: P2[]): THREE.BufferGeometry => new THREE.LatheGeometry(p.map(([q, y]) => new THREE.Vector2(q, y)), N).translate(CX, 0, CZ);
  bronze.add(lathe(shellOf(0, gl0 - 0.01, 14)));
  bronze.add(lathe([...shellOf(gl1 + 0.01, DISC.r - 0.04, 14), [DISC.r - 0.01, -DD.slabT - 0.015], [DISC.r + 0.01, -DD.slabT]]));
  // the well of the glass floor: white cheeks, and eight ribs from the hub to the rim, their tops just under the glass
  paint.add(lathe([[gl0 - 0.01, bowlY(gl0)], [gl0 - 0.01, -0.052]]));
  paint.add(lathe([[gl1 + 0.01, -0.052], [gl1 + 0.01, bowlY(gl1)]]));
  {
    const yi = bowlY(gl0) + 0.02, yo = bowlY(gl1) + 0.02, at = (t: number): number => gl0 + (gl1 - gl0) * t;
    const hole = (t: number, q: number): P2[] => Array.from({ length: 16 }, (_, i): P2 => [at(t) + q * Math.cos((i / 16) * TAU), -0.062 + (yi + (yo - yi) * t) / 2 + 0.02 + q * Math.sin((i / 16) * TAU)]);
    const rib = plate([[gl0 - 0.02, -0.06], [gl0 - 0.02, yi], [at(0.33), yi + 0.05], [at(0.67), yo + 0.05], [gl1 + 0.02, yo], [gl1 + 0.02, -0.06]].map(([x, y]): P2 => [x!, y!]).reverse(), 0.03, 0, 0.005, [hole(0.2, 0.05), hole(0.42, 0.05), hole(0.64, 0.045), hole(0.83, 0.035)]);
    for (let k = 0; k < 8; k++) paint.add(rib, mastFrame(((k + 0.5) * Math.PI) / 4));
  }
  // a shallow stepped lip where the bowl meets the slab edge
  bronze.add(sweep([[-0.03, 0], [0.03, 0], [0.03, -0.05], [-0.01, -0.07]] as P2[], ringFrames(DISC.r - 0.02, -DD.slabT, 0, TAU, N), { closed: true }));

  const glowRing = (r0: number, r1: number): THREE.BufferGeometry => {
    const lightProf: THREE.Vector2[] = [];
    for (let i = 0; i <= 4; i++) { const r = r0 + ((r1 - r0) * i) / 4; lightProf.push(new THREE.Vector2(r, bowlY(r) - 0.006)); }
    const g = new THREE.LatheGeometry(lightProf, N);
    g.translate(CX, 0, CZ);
    return g;
  };
  const lightGeo = glowRing(DD.downlightR[0], DD.downlightR[1]);
  const rimGlow = glowRing(3.165, 3.235); // wide outer ring: the disc carries its own light down the masts
  const hubGlow = glowRing(1.3, 1.37);

  // ---- meshes ----------------------------------------------------------------------------------------------
  const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, target: THREE.Group = group): THREE.Mesh | null => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.userData.noShadow = true; // it moves: the static shadow map must not carry it
    target.add(m);
    return m;
  };
  add(marble.merge(), lib.get('floorMarble'), 'discMarble');
  add(dark.merge(), lib.get('darkMarble'), 'discInlay');
  const tinted = (g: THREE.BufferGeometry | null, rgb: [number, number, number]): THREE.BufferGeometry | null => {
    if (!g) return null;
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  const lightG = tinted(lightGeo.toNonIndexed(), [3.0, 2.15, 1.35])!;
  const rimG = tinted(rimGlow.toNonIndexed(), [1.6, 1.12, 0.69])!;
  const hubG = tinted(hubGlow.toNonIndexed(), [2.4, 1.72, 1.08])!;
  const lampG = lamp.map((g) => leafed(tinted(g.toNonIndexed(), [2.6, 2.02, 1.4])!, 0));
  const STEEL: [number, number, number] = [0.66, 0.65, 0.63];
  const B: [number, number, number] = [brassCol.r, brassCol.g, brassCol.b];
  // guide arms: satin steel, dark tyres
  const arm = guideArm();
  const steelBag = new GeoBag(lib, 'brass'), tyreBag = new GeoBag(lib, 'brass');
  arm.steel.push(...armFittings());
  for (const a of ARMS) {
    for (const g of arm.steel) steelBag.add(g, mastFrame(a));
    for (const g of arm.dark) tyreBag.add(g, mastFrame(a));
  }
  const parts = [
    eraTagged(leafed(tinted(brass.merge(), B)!, 0), 0), eraTagged(leafed(tinted(bronze.merge(), [B[0] * 0.5, B[1] * 0.36, B[2] * 0.24])!, 0), 0), eraTagged(leafed(lightG, 0), 0), eraTagged(leafed(rimG, 0), 0),
    eraTagged(leafed(tinted(steelBag.merge(), [0.66, 0.645, 0.62])!, 0), 0), eraTagged(leafed(tinted(tyreBag.merge(), [0.03, 0.03, 0.032])!, 0), 0),
    eraTagged(leafed(hubG, 0), 0), ...lampG.map((g) => eraTagged(g, 1)), eraTagged(leafed(tinted(seat.merge(), STEEL)!, 0), 0), eraTagged(leafed(tinted(satin.merge(), STEEL)!, 0), 0), eraTagged(leafed(tinted(frit.merge(), [0.045, 0.047, 0.05])!, 0), 0),
    eraTagged(leafed(tinted(leafSteel[0].merge(), STEEL)!, 1), 0), eraTagged(leafed(tinted(leafSteel[1].merge(), STEEL)!, -1), 0),
    eraTagged(leafed(tinted(leafGlow[0].merge(), [2, 2, 2])!, 1), 2), eraTagged(leafed(tinted(leafGlow[1].merge(), [2, 2, 2])!, -1), 2),
  ];
  add(mergeGeometries(parts, false), hallBrass, 'discMetal');
  const paintMat = (lib.get('metroWhitePaint') as THREE.MeshStandardMaterial).clone();
  paintMat.name = 'discPaint';
  paintMat.color.set(0xefeae0); paintMat.roughness = 0.36;
  sunByHeight(paintMat);
  add(paint.merge(), paintMat, 'discPaint');

  // ---- glass: walls, dome, floor ring and both leaves in one mesh (the leaves turn about the axis in the vertex shader) ----
  const discGlass = (lib.get('metroGlassClear') as THREE.MeshPhysicalMaterial).clone();
  discGlass.name = 'discGlass';
  // clearer than the library glass: it stands in front of the whole hall, whose bright reflections would turn it milky
  discGlass.opacity = 0.085; discGlass.envMapIntensity = 1.25; discGlass.color.set(0xeef5f1);
  glazing(discGlass, false, [0.8, 2.4]); // stronger than the enclosure's: against the bright cavern the car must read as a glass vessel
  excludeDirectionalLight(discGlass); // reflections only: the low hall sun would burn a glare spot into every pane
  slideLeaves(discGlass);
  const glassMesh = add(mergeGeometries([leafed(glass.merge()!, 0), leafed(leafGlassBag[0].merge()!, 1), leafed(leafGlassBag[1].merge()!, -1)], false), discGlass, 'discGlass')!;
  glassMesh.renderOrder = 2;

  // ---- Crossing-floor well gate (2035 Monolith, P3-4): two curved sliding glass leaves in slim stainless frames ----
  // Slides concentrically just inside the r = 4.06 static glass balustrade ring built by crossing.ts. Zero bronze/brass.
  const wellGate = new THREE.Group();
  wellGate.name = 'metroWellGate';
  wellGate.position.set(CX, wellY, CZ);

  const gapHalf = CROSSING.wellGateHalfAngle; // 17.5 deg each side of SOUTH -> 2.44 m clear gangway
  const leafHalf = gapHalf / 2;
  const rLeaf = DISC.wellR + 0.022;           // 38 mm radially inside the r = 4.06 fixed ring glass (clean clearance)
  const leafProto = buildCurvedWellLeaf(rLeaf, leafHalf);

  const wellStainless = new THREE.MeshStandardMaterial({
    name: 'metroDeepWellGateStainless',
    color: 0xd0d6dc,
    metalness: 1.0,
    roughness: 0.22,
    envMapIntensity: 1.25,
  });
  const wellDoorGlowMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepWellGateSeamGlow',
    color: 0x0e1218,
    emissive: 0x6b7b8e,
    emissiveIntensity: 1.0,
    roughness: 0.25,
    metalness: 0.0,
  });
  excludeDirectionalLight(wellDoorGlowMat);

  // Separate non-mirrored West (-X) and East (+X) leaf hardware so pull-bars & seam edge-lights sit ONLY on the inner meeting edge (zero bronze/brass)
  const buildWellLeafExtras = (side: -1 | 1): { frame: THREE.BufferGeometry; glow: THREE.BufferGeometry } => {
    const bare = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      const o = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k);
      if (!o.getAttribute('normal')) o.computeVertexNormals();
      return o;
    };
    const pullA = SOUTH + side * (-leafHalf + 0.092 / rLeaf);
    const seamA = SOUTH + side * (-leafHalf + 0.004 / rLeaf);
    const localFrame = (a: number): THREE.Matrix4 => {
      const c = Math.cos(a), s = Math.sin(a);
      return new THREE.Matrix4().makeBasis(v3(c, 0, s), v3(0, 1, 0), v3(-s, 0, c));
    };
    const pM = localFrame(pullA);
    const parts: THREE.BufferGeometry[] = [bare(leafProto.frame.clone())];
    parts.push(bare(new THREE.CylinderGeometry(0.0115, 0.0115, 0.74, 12).translate(rLeaf - 0.028, 1.15, 0).applyMatrix4(pM)));
    for (const cy of [0.805, 1.495]) parts.push(bare(new THREE.CylinderGeometry(0.0155, 0.0155, 0.024, 12).translate(rLeaf - 0.028, cy, 0).applyMatrix4(pM)));
    for (const sy of [0.86, 1.44]) parts.push(bare(rbox(0.032, 0.015, 0.015, rLeaf - 0.014, sy, 0, 0.003).applyMatrix4(pM)));
    parts.push(bare(rbox(0.008, 0.74, 0.018, rLeaf + 0.017, 1.15, 0, 0.003).applyMatrix4(pM)));
    const frame = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    const glow = bare(rbox(0.028, 2.02, 0.006, rLeaf, 1.12, 0, 0.001).applyMatrix4(localFrame(seamA)));
    return { frame, glow };
  };

  const westExtras = buildWellLeafExtras(-1);
  const eastExtras = buildWellLeafExtras(1);
  const westFrame = new THREE.Mesh(westExtras.frame, wellStainless);
  const eastFrame = new THREE.Mesh(eastExtras.frame, wellStainless);
  const westGlow = new THREE.Mesh(westExtras.glow, wellDoorGlowMat);
  const eastGlow = new THREE.Mesh(eastExtras.glow, wellDoorGlowMat);
  westFrame.name = 'wellGateFrameWest';
  eastFrame.name = 'wellGateFrameEast';
  westGlow.name = 'wellGateGlowWest';
  eastGlow.name = 'wellGateGlowEast';
  for (const m of [westFrame, eastFrame, westGlow, eastGlow]) m.userData.noShadow = true;

  const leafGlass = new THREE.InstancedMesh(leafProto.glass, kit.deep.glass, 2);
  leafGlass.name = 'wellGateLeafGlass';
  leafGlass.renderOrder = (kit.deep.glass.userData.renderOrder as number) ?? 2;
  leafGlass.userData.noShadow = true;
  // Bounding sphere covering the full ring diameter so sliding leaves never frustum-cull early
  const ringSphere = new THREE.Sphere(new THREE.Vector3(0, LIFT_DETAIL.wellGlass.height / 2, 0), rLeaf + 1);
  for (const m of [westFrame, eastFrame, westGlow, eastGlow, leafGlass]) m.geometry.boundingSphere = ringSphere.clone();
  leafGlass.boundingSphere = ringSphere.clone();
  wellGate.add(westFrame, eastFrame, westGlow, eastGlow, leafGlass);

  let wellDoorEtching: DoorEtchingPair | null = null;
  let carDoorEtching: DoorEtchingPair | null = null;

  const setWellLeaves = (open01: number): void => {
    const t = open01 * open01 * (3 - 2 * open01); // smooth ease in-out, like the car's own doors
    const travel = gapHalf * 1.02 * t;
    // Positive rotateY swings SOUTH toward WEST (-x); negative rotateY swings SOUTH toward EAST (+x).
    const westRot = +(leafHalf + travel);
    const eastRot = -(leafHalf + travel);
    westFrame.rotation.y = westRot;
    westGlow.rotation.y = westRot;
    eastFrame.rotation.y = eastRot;
    eastGlow.rotation.y = eastRot;
    _leafMat.makeRotationY(westRot);
    leafGlass.setMatrixAt(0, _leafMat);
    _leafMat.makeRotationY(eastRot);
    leafGlass.setMatrixAt(1, _leafMat);
    leafGlass.instanceMatrix.needsUpdate = true;
    wellDoorEtching?.setOpen(travel);
  };

  let phase = 0, carPhase = 1; // the car boots docked at the top
  const setCarLeaves = (p: number): void => {
    uLeaf.value = BR.gapHalf * 1.03 * gateOpenFraction(p);
    carDoorEtching?.setOpen(uLeaf.value);
  };
  setCarLeaves(carPhase);
  setWellLeaves(0);

  // Sculpted interior handles (populated when mountInterior is called after GLB load)
  const bothZoneMaterials: THREE.Material[] = [];
  let interiorMounted = false;
  let domeRing: THREE.Object3D | null = null;
  let helmBtns: { top: THREE.Object3D; bottom: THREE.Object3D; hold: THREE.Object3D } | null = null;
  let helmBase: { top: THREE.Vector3; bottom: THREE.Vector3; hold: THREE.Vector3 } | null = null;
  let helmRings: { top: THREE.MeshStandardMaterial; bottom: THREE.MeshStandardMaterial; hold: THREE.MeshStandardMaterial } | null = null;

  const mountInterior = (assets: MetroAssets, displays: DiscDisplays, doorEtching?: DoorEtchingAtlas): THREE.Material[] => {
    if (interiorMounted) return bothZoneMaterials;
    interiorMounted = true;

    const interiorGroup = new THREE.Group();
    interiorGroup.name = 'discInterior';

    if (doorEtching) {
      carDoorEtching = buildDoorEtchingPair({
        radius: BR.leafR - 0.0085,
        yBottom: 0.10,
        yTop: 2.30,
        gapAngle: 0.0015 / BR.leafR,
        endAngle: BR.gapHalf - 0.026 / BR.leafR,
        bandIndex: 1,
        material: doorEtching.material,
        pivotCenter: [CX, CZ],
        name: 'discCarDoorEtching',
      });
      carDoorEtching.setOpen(uLeaf.value);
      interiorGroup.add(carDoorEtching.group);

      wellDoorEtching = buildDoorEtchingPair({
        radius: rLeaf + 0.008,
        yBottom: 0.10,
        yTop: LIFT_DETAIL.wellGlass.height - 0.06,
        gapAngle: 0.004 / rLeaf,
        endAngle: gapHalf - 0.032 / rLeaf,
        bandIndex: 2,
        material: doorEtching.material,
        name: 'crossingWellDoorEtching',
      });
      wellDoorEtching.setOpen(gapHalf * 1.02 * (phase * phase * (3 - 2 * phase)));
      wellGate.add(wellDoorEtching.group);
    }

    const matMap = new Map<string, THREE.MeshStandardMaterial>();
    const getMat = (name: string): THREE.MeshStandardMaterial => {
      const hit = matMap.get(name);
      if (hit) return hit;
      const m = cloneCarMat(lib, name as MaterialName, 'discInt');
      matMap.set(name, m);
      bothZoneMaterials.push(m);
      return m;
    };

    const benchGlowMat = new THREE.MeshStandardMaterial({
      name: 'discInt:benchGlow',
      color: 0x2a1d12,
      emissive: 0xffd2a1,
      emissiveIntensity: 1.4,
      roughness: 0.4,
      metalness: 0.0,
    });
    excludeDirectionalLight(benchGlowMat);
    bothZoneMaterials.push(benchGlowMat);

    const makeRingMat = (name: string, emissive: number): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({
        name,
        color: 0x18181a,
        emissive,
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.0,
      });
      excludeDirectionalLight(m);
      bothZoneMaterials.push(m);
      return m;
    };
    const ringTopMat = makeRingMat('discInt:helmRingTop', 0xffe0b2);
    const ringBotMat = makeRingMat('discInt:helmRingBottom', 0xe6f0fa);
    const ringHoldMat = makeRingMat('discInt:helmRingHold', 0xf2ede4);
    helmRings = { top: ringTopMat, bottom: ringBotMat, hold: ringHoldMat };

    const bindMesh = (mesh: THREE.Mesh, regionMap?: Record<string, 'screen0' | 'screen1' | 'helmDial'>): void => {
      mesh.userData.noShadow = true;
      const n = String(mesh.userData.name ?? mesh.name);
      const region = regionMap?.[n];
      if (region) {
        mesh.geometry = mesh.geometry.clone();
        displays.applyRegionUVs(mesh.geometry, region);
        mesh.material = displays.material;
        return;
      }
      if (n === 'oculus:bench_glow') { mesh.material = benchGlowMat; return; }
      if (n === 'oculus:helm_ring_top') { mesh.material = ringTopMat; return; }
      if (n === 'oculus:helm_ring_bottom') { mesh.material = ringBotMat; return; }
      if (n === 'oculus:helm_ring_hold') { mesh.material = ringHoldMat; return; }
      const matName = String(mesh.userData.mat ?? '');
      if (matName && matName !== 'metroEmit') mesh.material = getMat(matName);
    };

    const nodeName = (o: THREE.Object3D): string => String(o.userData.name ?? o.name);

    // 1. Two live architectural glass display blades at SOUTH ±56.25°, r = 3.22 m, facing inward (+Z -> car center)
    const bladeSrc = assets.node('oculus:screen_blade');
    for (const idx of [0, 1] as const) {
      const tr = discScreenTransform(idx);
      const blade = bladeSrc.clone(true);
      blade.name = `discScreenBlade${idx}`;
      blade.position.set(tr.x, 0, tr.z);
      blade.rotation.set(0, tr.yaw, 0);
      const regionKey = idx === 0 ? 'screen0' : 'screen1';
      blade.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) bindMesh(o as THREE.Mesh, { 'oculus:screen_face': regionKey });
      });
      interiorGroup.add(blade);
    }

    // 2. Interior Helm lectern at SOUTH + 27°, r = 3.04 m, facing inward (+Z -> car center)
    const H = OCULUS_CONTROLS.interior.helm;
    const helmAngle = SOUTH + (H.angleDeg * Math.PI) / 180;
    const helmNode = assets.node('oculus:helm').clone(true);
    helmNode.name = 'discHelm';
    helmNode.position.set(CX + H.r * Math.cos(helmAngle), 0, CZ + H.r * Math.sin(helmAngle));
    helmNode.rotation.set(0, Math.atan2(-Math.cos(helmAngle), -Math.sin(helmAngle)), 0);
    let bTop: THREE.Object3D | null = null;
    let bBot: THREE.Object3D | null = null;
    let bHold: THREE.Object3D | null = null;
    helmNode.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) bindMesh(o as THREE.Mesh, { 'oculus:helm_dial': 'helmDial' });
      const n = nodeName(o);
      if (n === 'oculus:helm_btn_top') bTop = o;
      else if (n === 'oculus:helm_btn_bottom') bBot = o;
      else if (n === 'oculus:helm_btn_hold') bHold = o;
    });
    if (bTop && bBot && bHold) {
      helmBtns = { top: bTop, bottom: bBot, hold: bHold };
      helmBase = {
        top: (bTop as THREE.Object3D).position.clone(),
        bottom: (bBot as THREE.Object3D).position.clone(),
        hold: (bHold as THREE.Object3D).position.clone(),
      };
    }
    interiorGroup.add(helmNode);

    // 3. Floating crescent observatory bench: glTF arc is centered at -Z (SOUTH), rotate Math.PI around +Y -> NORTH (+Z)
    const benchNode = assets.node('oculus:bench').clone(true);
    benchNode.name = 'discBench';
    benchNode.position.set(CX, 0, CZ);
    benchNode.rotation.set(0, Math.PI, 0);
    benchNode.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) bindMesh(o as THREE.Mesh);
    });
    interiorGroup.add(benchNode);

    // 4. East & West sculpted viewing-rest rail cuffs (glTF arc centered at -Z; rotateY(-deg) moves -Z to SOUTH + deg)
    const restSrc = assets.node('oculus:rail_rest');
    for (const [i, deg] of OCULUS_CONTROLS.interior.railRests.anglesDeg.entries()) {
      const rest = restSrc.clone(true);
      rest.name = `discRailRest${i}`;
      rest.position.set(CX, 0, CZ);
      rest.rotation.set(0, (-deg * Math.PI) / 180, 0);
      rest.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) bindMesh(o as THREE.Mesh);
      });
      interiorGroup.add(rest);
    }

    // 5. Overhead kinetic dome compass ring (centered at car axis, y = 2.74 m)
    domeRing = assets.node('oculus:dome_ring').clone(true);
    domeRing.name = 'discDomeRing';
    domeRing.position.set(CX, OCULUS_CONTROLS.interior.domeRing.y, CZ);
    domeRing.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) bindMesh(o as THREE.Mesh);
    });
    interiorGroup.add(domeRing);

    group.add(interiorGroup);
    return bothZoneMaterials;
  };

  return {
    group, wellGate,
    wellDeepMaterials: [wellStainless, wellDoorGlowMat],
    bothZoneMaterials,
    mountInterior,
    update(y: number, well: number, car: number, helm?: DiscHelmState, realClock = 0): void {
      group.position.y = y;
      uSun.value = sunAt(y);
      uEraT.value = smoothRange(-30, -34, y);
      const baseDim = 1 - 0.62 * smoothRange(-4, -12, y) * (1 - smoothRange(-22, -31, y));
      uEraDim.value = helm?.exhibition ? baseDim * 0.58 : baseDim;
      if (helm?.carDoorGlow) uCarDoorGlow.value.copy(helm.carDoorGlow);
      if (helm?.wellDoorGlow) wellDoorGlowMat.emissive.setRGB(helm.wellDoorGlow.x, helm.wellDoorGlow.y, helm.wellDoorGlow.z);
      if (domeRing) domeRing.rotation.y = (y / DISC.bottomY) * TAU * 1.5;
      if (helm && helmBtns && helmBase && helmRings) {
        helmBtns.top.position.copy(helmBase.top).addScaledVector(HELM_BTN_NORMAL, -HELM_PLUNGE_M * helm.press.helmTop);
        helmBtns.bottom.position.copy(helmBase.bottom).addScaledVector(HELM_BTN_NORMAL, -HELM_PLUNGE_M * helm.press.helmBottom);
        helmBtns.hold.position.copy(helmBase.hold).addScaledVector(HELM_BTN_NORMAL, -HELM_PLUNGE_M * helm.press.helmHold);

        if (helm.sealed) {
          helmRings.top.emissive.setHex(0xd89a45); helmRings.top.emissiveIntensity = 0.5;
          helmRings.bottom.emissive.setHex(0xd89a45); helmRings.bottom.emissiveIntensity = 0.5;
          helmRings.hold.emissive.setHex(0xd89a45); helmRings.hold.emissiveIntensity = 0.35;
        } else {
          helmRings.top.emissive.setHex(0xffe0b2);
          helmRings.top.emissiveIntensity = helm.docked === 'top' ? 0.22 : (helm.target === 'top' && helm.docked === null ? 1.55 : 0.85);
          helmRings.bottom.emissive.setHex(0xe6f0fa);
          helmRings.bottom.emissiveIntensity = helm.docked === 'bottom' ? 0.22 : (helm.target === 'bottom' && helm.docked === null ? 1.55 : 0.85);
          if (helm.paused) {
            helmRings.hold.emissive.setHex(0xd89a45);
            helmRings.hold.emissiveIntensity = 0.85 + 0.55 * (0.5 + 0.5 * Math.sin(realClock * 3.0));
          } else if (helm.exhibition) {
            helmRings.hold.emissive.setHex(0x9ec4e8);
            helmRings.hold.emissiveIntensity = 0.55 + 0.25 * (0.5 + 0.5 * Math.sin(realClock * 1.6));
          } else {
            helmRings.hold.emissive.setHex(0x9aa4b0);
            helmRings.hold.emissiveIntensity = 0.14;
          }
        }
      }
      if (car !== carPhase) { carPhase = car; setCarLeaves(car); }
      if (well !== phase) { phase = well; setWellLeaves(well); }
    },
  };
}
