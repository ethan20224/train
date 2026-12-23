import * as THREE from 'three';
import { LANDINGS, TIME_BRIDGE as TB, timeBridgeBay } from '../../layoutMetro';
import { GeoBag, boxMM, latheMeters, v3, type P2 } from '../concourse/geo';
import { hdrFromKelvin } from './materials';
import { planSlab } from './megaLift';
import { guardRun } from './openingGuard';

/**
 * Landing L1 as the "time bridge" (y -10): where the escalators from the 1910 hall arrive, a balcony of the same year. A stone mosaic floor
 * (key border, rosettes in opus vermiculatum), bronze lantern standards on the rail line, and a bowed lookout with turned bronze balusters
 * facing the amber grille of the Ghost Station, with the depth cast on its rail. The east end past the mosaic is left as it was.
 */

const Y = LANDINGS.L1.y, Z0 = LANDINGS.L1.zMin, Z1 = LANDINGS.L1.zMax;
/** Rail line: inset from both edges, as on the other landings. */
const RAIL_IN = 0.07;

export interface TimeBridgeBags {
  deck: GeoBag; soffit: GeoBag; kerb: GeoBag; bronze: GeoBag; brass: GeoBag;
  light(g: THREE.BufferGeometry, c: THREE.Color): void;
}

/** Plan points of the bay's edge moved inward by `inset`, from its west corner to its east corner on the line z = `zEdge`. */
function bayArc(inset: number, zEdge: number, n = 14): Array<[number, number]> {
  const { cz, r } = timeBridgeBay(), R = r - inset, a = Math.acos((zEdge - cz) / R);
  return Array.from({ length: n + 1 }, (_, i) => { const t = -a + (2 * a * i) / n; return [TB.bay.x + R * Math.sin(t), cz + R * Math.cos(t)] as [number, number]; });
}

/** Bronze standard with a six-sided lantern (local origin on the floor), and the lit glass inside it. */
function lantern(): { bronze: THREE.BufferGeometry[]; glow: THREE.BufferGeometry } {
  const post: P2[] = [[0.09, 0], [0.09, 0.11], [0.074, 0.14], [0.05, 0.18], [0.036, 0.3], [0.03, 0.62], [0.034, 1.02], [0.052, 1.09], [0.052, 1.13], [0.03, 1.18], [0.022, 1.3], [0.022, 1.46], [0.04, 1.52], [0.086, 1.57], [0.092, 1.6], [0.08, 1.615], [0, 1.615]];
  const cap: P2[] = [[0.128, 1.925], [0.13, 1.945], [0.112, 1.965], [0.07, 2.02], [0.034, 2.06], [0.022, 2.085], [0.034, 2.11], [0.026, 2.135], [0, 2.17]];
  const bronze = [latheMeters(post, 12, 1, 1), latheMeters(cap, 6, 1, 1)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, rib = new THREE.BoxGeometry(0.011, 0.325, 0.011);
    rib.rotateZ(-0.09).translate(0.094, 1.77, 0).rotateY(a + Math.PI / 2);
    bronze.push(rib);
  }
  return { bronze, glow: latheMeters([[0.066, 1.615], [0.096, 1.925]], 6, 1, 1) };
}
const BALUSTER: P2[] = [[0.02, 0], [0.026, 0.02], [0.02, 0.05], [0.013, 0.1], [0.022, 0.24], [0.025, 0.33], [0.014, 0.56], [0.011, 0.8], [0.02, 0.86], [0.02, 0.88], [0.011, 0.92], [0.011, 0.955]];

/** x of the bay's corners on the rail line: the straight rail of the landing stops there. */
export const bayRailCorners = (): readonly [number, number] => { const p = bayArc(RAIL_IN, Z1 - RAIL_IN); return [p[0]![0], p[p.length - 1]![0]]; };

/** Everything that shares a material with the void shell. */
export function addTimeBridge(b: TimeBridgeBags): void {
  // lookout: stone deck with a bronze edge, on a stepped corbel
  const poly = (inset: number, dz = 0): P2[] => [...bayArc(inset, Z1 - 0.01)].map(([x, z]): P2 => [x, z - dz]);
  b.deck.add(planSlab([...poly(0), [TB.bay.x + 1, Z1 - 0.02], [TB.bay.x - 1, Z1 - 0.02]], Y - 0.08, Y, 0.008));
  for (const [inset, y0, y1] of [[0.03, -0.24, -0.08], [0.13, -0.34, -0.24], [0.27, -0.44, -0.34], [0.45, -0.52, -0.44]] as const) b.soffit.add(planSlab(poly(inset), Y + y0, Y + y1, 0.012));
  const arc = bayArc(RAIL_IN, Z1 - RAIL_IN);
  const g = guardRun(arc, Y);
  for (const k of g.kerb) b.kerb.add(k);
  for (const k of g.rail) b.bronze.add(k);
  // turned balusters in place of glass
  const { cz, r } = timeBridgeBay(), R = r - RAIL_IN, a = Math.acos((Z1 - RAIL_IN - cz) / R), n = Math.round((2 * a * R) / TB.bay.balusterPitch);
  const bal = latheMeters(BALUSTER, 8, 1, 1);
  for (let i = 1; i < n; i++) { const t = -a + (2 * a * i) / n; b.bronze.add(bal, new THREE.Matrix4().makeTranslation(TB.bay.x + R * Math.sin(t), Y + 0.1, cz + R * Math.cos(t))); }

  const L = lantern(), warm = hdrFromKelvin(2300, 2.3);
  for (const [x, z] of lanternSpots()) {
    const m = new THREE.Matrix4().makeTranslation(x, Y, z);
    for (const p of L.bronze) b.bronze.add(p, m);
    b.light(L.glow.clone().applyMatrix4(m), warm);
  }
  // the mosaic is framed by a brass strip at each end; its long sides run under the kerbs
  for (const s of [-1, 1]) b.brass.add(boxMM(s * TB.mosaic.halfX - 0.02, Y - 0.002, Z0 + 0.06, s * TB.mosaic.halfX + 0.02, Y + 0.006, Z1 - 0.06));
  // lectern under the plaque
  const [px, py, pz] = plaqueAt(), t = TB.plaque;
  b.bronze.add(new THREE.BoxGeometry(t.w + 0.05, 0.018, t.h + 0.05).rotateX(t.tilt).translate(px, py, pz));
  for (const s of [-1, 1]) b.bronze.add(boxMM(px + s * t.w * 0.3 - 0.012, Y + 1.06, pz - 0.012, px + s * t.w * 0.3 + 0.012, py, pz + 0.012));
}

/** Lantern positions on the rail line (x, z): both corners of the lookout, along the north rail and either side of the south rail's middle bay. */
export function lanternSpots(): Array<[number, number]> {
  const [x0, x1] = bayRailCorners();
  return [...[...TB.lanternsNorth, x0, x1].map((x): [number, number] => [x, Z1 - RAIL_IN]), ...TB.lanternsSouth.map((x): [number, number] => [x, Z0 + RAIL_IN])];
}
const plaqueAt = (): [number, number, number] => { const { cz, r } = timeBridgeBay(); return [TB.bay.x, Y + 1.185, cz + r - RAIL_IN - 0.02]; };

// ---- the mosaic -------------------------------------------------------------------------------------------------------------------

type C3 = readonly [number, number, number];
const INK = { cream: [226, 214, 188], ivory: [238, 229, 208], ochre: [184, 132, 54], green: [38, 74, 58], oxblood: [112, 38, 32], black: [30, 28, 26] } as const satisfies Record<string, C3>;
/** Running key: stroke of one unit on an 8 x 7 cell grid. */
const KEY: ReadonlyArray<readonly [number, number, number, number]> = [[0, 6, 8, 6], [0, 0, 0, 6], [0, 0, 6, 0], [6, 0, 6, 4], [3, 4, 6, 4], [3, 2, 3, 4]];
const M = TB.mosaic.module, KEY_CELL = M / 12 / 8;
const onKey = (u: number, v: number): boolean => KEY.some(([x0, y0, x1, y1]) => u >= x0 - 0.5 && u <= x1 + 0.5 && v >= y0 - 0.5 && v <= y1 + 0.5) || (u >= 7.5 && v >= -0.5 && v <= 6.5);

/** Stone colour of the design at (x, z) metres from the centre of a module. */
function stoneAt(x: number, z: number): C3 {
  const e = M / 2 - Math.abs(z);
  if (e < 0.07) return INK.black;
  if (e < 0.11) return INK.ivory;
  if (e < 0.11 + 7 * KEY_CELL) return onKey((((x + M / 2) / KEY_CELL) % 8) - 0.5, (e - 0.11) / KEY_CELL - 0.5) ? INK.green : INK.ivory;
  if (e < 0.44) return INK.ivory;
  if (e < 0.48) return INK.ochre;
  if (e < 0.5) return INK.black;
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  if (r < 1.32) {
    if (r < 0.08) return INK.ochre;
    // eight-pointed star, each point split into a light and a dark facet
    const k = (((a / (Math.PI / 4)) % 1) + 1) % 1, half = Math.abs(k - 0.5) * 2, turn = Math.round(a / (Math.PI / 4) - 0.5);
    if (r < 0.2 + 0.36 * half ** 1.6) return (k < 0.5) === (turn % 2 === 0) ? INK.oxblood : INK.ochre;
    if (r < 0.6) return INK.ivory;
    if (r < 0.64) return INK.black;
    if (r < 0.84) { const w = 0.055 * Math.sin(12 * a); return Math.abs(r - 0.74 - w) < 0.024 ? INK.green : Math.abs(r - 0.74 + w) < 0.024 ? INK.ochre : INK.ivory; }
    if (r < 0.88) return INK.black;
    if (r > 1.26) return INK.green;
    return INK.cream;
  }
  // lozenge between two rosettes
  const d = Math.abs(M / 2 - Math.abs(x)) / 0.3 + Math.abs(z) / 0.62;
  if (d < 1) return d > 0.86 ? INK.black : d > 0.62 ? INK.ivory : d > 0.5 ? INK.ochre : INK.oxblood;
  return INK.cream;
}

/** One module of the floor drawn stone by stone: straight courses, laid in rings round the rosette. */
function mosaicTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null; // layout tests build the shell without a DOM
  const S = 2048, px = S / M, stone = M / 194, half = M / 2;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(92,82,68)'; g.fillRect(0, 0, S, S);
  let seed = 1910;
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const lay = (x: number, z: number, angle: number): void => {
    const [r0, g0, b0] = stoneAt(x, z), t = 0.88 + 0.2 * rnd(), warm = (rnd() - 0.5) * 9, w = stone * (0.84 + 0.07 * rnd()) * px, h = stone * (0.84 + 0.07 * rnd()) * px;
    g.fillStyle = `rgb(${Math.min(255, r0 * t + warm) | 0},${Math.min(255, g0 * t) | 0},${Math.min(255, Math.max(0, b0 * t - warm)) | 0})`;
    g.setTransform(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), (x + half) * px, (z + half) * px);
    g.fillRect(-w / 2, -h / 2, w, h);
  };
  const R = 1.32;
  for (let i = 0; i < 194; i++) for (let j = 0; j < 194; j++) { const x = -half + (i + 0.5) * stone, z = -half + (j + 0.5) * stone; if (Math.hypot(x, z) > R) lay(x, z, (rnd() - 0.5) * 0.08); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = 'rgb(92,82,68)'; g.beginPath(); g.arc(S / 2, S / 2, R * px, 0, Math.PI * 2); g.fill();
  for (let r = stone / 2; r < R; r += stone) { const n = Math.max(1, Math.round((2 * Math.PI * r) / stone)), o = rnd() * 6; for (let k = 0; k < n; k++) { const a = o + (k / n) * Math.PI * 2; lay(r * Math.cos(a), r * Math.sin(a), a + (rnd() - 0.5) * 0.06); } }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

function plaqueTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * TB.plaque.h) / TB.plaque.w);
  const g = c.getContext('2d')!, W = c.width, H = c.height;
  g.fillStyle = '#3a2816'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c99a58'; g.lineWidth = 7; g.strokeRect(22, 22, W - 44, H - 44); g.lineWidth = 2.5; g.strokeRect(36, 36, W - 72, H - 72);
  g.font = `600 ${Math.round(H * 0.46)}px Georgia, "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#120b05'; g.fillText(TB.plaque.text, W / 2 + 3, H * 0.52 + 4);
  g.fillStyle = '#e2b877'; g.fillText(TB.plaque.text, W / 2, H * 0.52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const plane = (corners: ReadonlyArray<THREE.Vector3>, uv: ReadonlyArray<readonly [number, number]>, n: THREE.Vector3): THREE.BufferGeometry => {
  const flip = corners[1]!.clone().sub(corners[0]!).cross(corners[2]!.clone().sub(corners[0]!)).dot(n) < 0, order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((i) => corners[i]!.toArray()), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(order.flatMap(() => n.toArray()), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(order.flatMap((i) => [...uv[i]!]), 2));
  return g;
};

/** The two textured faces: the floor and the plaque. The caller installs the void light on both materials. */
export function timeBridgeFaces(): Array<{ name: string; geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }> {
  const hx = TB.mosaic.halfX, z0 = Z0 + 0.06, z1 = Z1 - 0.06, y = Y + 0.003, n = (2 * hx) / M;
  const floor = plane([v3(-hx, y, z0), v3(hx, y, z0), v3(hx, y, z1), v3(-hx, y, z1)], [[0, 0], [n, 0], [n, 1], [0, 1]], v3(0, 1, 0));
  const mosaic = new THREE.MeshStandardMaterial({ name: 'timeBridgeMosaic', map: mosaicTexture(), roughness: 0.36, metalness: 0, envMapIntensity: 0.7 });
  mosaic.color.setRGB(...TB.mosaic.tint);
  // pools of lantern light on the stones
  const spots = lanternSpots();
  mosaic.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec2 vTbP;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTbP = position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec2 vTbP;\nconst vec2 TB_L[${spots.length}] = vec2[${spots.length}](${spots.map(([x, z]) => `vec2(${x.toFixed(3)}, ${z.toFixed(3)})`).join(', ')});\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  for (int i = 0; i < ${spots.length}; i++) { vec2 d = vTbP - TB_L[i]; float q = dot(d, d) + 3.1; totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.3) * ${TB.poolGain.toFixed(3)} * 5.4 / (q * sqrt(q)); }`);
  };
  mosaic.customProgramCacheKey = () => 'timeBridgeMosaic';
  // plaque face, tilted to the reader who looks north: its text runs from +x to -x
  const [px, py, pz] = plaqueAt(), t = TB.plaque, m = new THREE.Matrix4().makeTranslation(px, py, pz).multiply(new THREE.Matrix4().makeRotationX(t.tilt));
  const q = ([[1, -1], [-1, -1], [-1, 1], [1, 1]] as const).map(([a, b]) => v3((a * t.w) / 2, 0.0105, (b * t.h) / 2).applyMatrix4(m));
  const plaque = plane(q, [[0, 0], [1, 0], [1, 1], [0, 1]], v3(0, 1, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(t.tilt)));
  const plaqueMat = new THREE.MeshStandardMaterial({ name: 'timeBridgePlaque', map: plaqueTexture(), roughness: 0.42, metalness: 0.55, envMapIntensity: 1.1 });
  return [{ name: 'timeBridgeMosaic', geo: floor, mat: mosaic }, { name: 'timeBridgePlaque', geo: plaque, mat: plaqueMat }];
}
