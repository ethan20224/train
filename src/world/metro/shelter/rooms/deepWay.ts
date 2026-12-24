import * as THREE from 'three';
import { SHELTER } from '../../../../layoutMetro';
import { sweep, v3, type Frame, type P2 } from '../../../concourse/geo';
import { PAT, S, T, block, cut, tint, type Surf } from '../bag';
import type { Lamp } from '../light';
import { PADS, ROOMS, RUNS, VILLAGE, type Flight } from '../plan';
import { drawEmblem, text, wear } from '../print';
import { HORN, WATER, enamel, framed } from './entrance';
import { TUNGSTEN, Kit, crayon, sheetOfPaper, type P3 } from './kit';
import { bucket, folded, lantern, tray, wool } from './props';
import { GAPS } from '../wings/plan';
import { reveal } from './shell';

/**
 * The Deep Way: a horseshoe of board-marked concrete driven round the cavern, stairs over the Meridian bores, a long barrow ramp, a level
 * stretch with seats, and a last stair into the refuge. Built in seven pieces, each lit by its own lamps and those just beyond its ends.
 */
const EAST = GAPS.find((g) => g.a === 'way' || g.a === 'lock')!;
const D = SHELTER.deepWay, STEPS = 32, L = D.pad;
const arch = (g = 0, seg = 18, foot = 0): P2[] => { const h = D.half - g, p: P2[] = [[-h, foot], [-h, D.spring]]; for (let i = 1; i < seg; i++) { const a = Math.PI - (Math.PI * i) / seg; p.push([h * Math.cos(a), D.spring + (D.crown - g - D.spring) * Math.sin(a)]); } return [...p, [h, D.spring], [h, foot]]; };
const frames = (r: Flight, pts: ReadonlyArray<readonly [number, number]>): Frame[] => pts.map(([s, y]) => (r.axis === 'x' ? { o: v3(s, y, r.across), a: v3(0, 0, 1), b: v3(0, 1, 0) } : { o: v3(r.across, y, s), a: v3(1, 0, 0), b: v3(0, 1, 0) }));
/** Which runs and pads belong to a piece. */
const PIECES: ReadonlyArray<{ runs: readonly number[]; pads: readonly number[] }> = [
  { runs: [0, 1], pads: [0] }, { runs: [2, 3], pads: [] }, { runs: [4, 5], pads: [] }, { runs: [6, 7], pads: [1] }, { runs: [8], pads: [] }, { runs: [9], pads: [] }, { runs: [10], pads: [2] },
];
const PAD_OPEN = ['se', 'ws', 'nwe'] as const;
/** In the Restored station the last piece, the stair down to Main Street, is not there: the level stretch comes out on the balcony of the Great Lock. */
export const WAY_IDS = PIECES.slice(0, VILLAGE ? 6 : 7).map((_, i) => `way${i}`);

/** Cage lamps on the wall opposite the handrail, about every 6.6 m. */
interface Fit { readonly at: P3; readonly out: P3; readonly run: number }
const FITS: readonly Fit[] = RUNS.flatMap((r, i): Fit[] => {
  const len = Math.abs(r.to - r.from), n = Math.max(len < 4 ? 0 : 1, Math.round(len / 6.6)), sg = Math.sign(r.to - r.from);
  return Array.from({ length: n }, (_, q): Fit => { const t = (q + 0.5) / n, s = r.from + sg * len * t, y = r.yFrom + (r.yTo - r.yFrom) * t + 1.92, o = D.half - 0.02; return { run: i, at: r.axis === 'x' ? [s, y, r.across + o] : [r.across + o, y, s], out: r.axis === 'x' ? [0, 0, -1] : [-1, 0, 0] }; });
});
const PAD_FITS: readonly Fit[] = PADS.map(([x, z, y], i): Fit => (i === 0 ? { run: -1, at: [x - L + 0.02, y + 2.15, z], out: [1, 0, 0] } : i === 1 ? { run: -1, at: [x + L - 0.02, y + 2.15, z], out: [-1, 0, 0] } : { run: -1, at: [x, y + 2.4, z - L + 0.02], out: [0, 0, 1] }));

export function buildWay(i: number): Kit {
  const k = new Kit(`way${i}`, i === 5 || i === 0 ? 1024 : 512, 71 + i), piece = PIECES[i]!;
  k.prime();
  for (const q of piece.runs) run(k, RUNS[q]!);
  for (const q of piece.pads) pad(k, q);
  for (const f of [...FITS.filter((f) => piece.runs.includes(f.run)), ...PAD_FITS.filter((_, q) => piece.pads.includes(q))]) k.at(f.at[0], f.at[1], f.at[2], Math.atan2(f.out[0], f.out[2]), () => k.cage(0, 0, 0, 0.0));
  // light: every fitting near this piece, the closest eight
  const ends = piece.runs.map((q) => RUNS[q]!), lo = (a: number, b: number, v: number): number => Math.max(0, Math.min(a, b) - v, v - Math.max(a, b));
  const dist = (p: P3): number => Math.min(...ends.map((r) => (r.axis === 'x' ? Math.hypot(lo(r.from, r.to, p[0]), p[2] - r.across) : Math.hypot(lo(r.from, r.to, p[2]), p[0] - r.across))));
  const near = [...FITS, ...PAD_FITS].map((f, n) => ({ f, d: dist(f.at), n })).filter((e) => e.d < 9).sort((a, b) => a.d - b.d).slice(0, 8);
  k.lamps.length = 0;
  k.lamps.push(...near.map(({ f, n }): Lamp => ({ a: [f.at[0] + f.out[0] * 0.3, f.at[1], f.at[2] + f.out[2] * 0.3], color: TUNGSTEN, power: 9 * [1, 0.8, 1.1, 0.65, 0.95, 1][n % 6]!, reach: 9.5 })));
  if (i === 0) signs0(k);
  if (i === 5) level(k);
  if (i === 6) foot(k);
  return k;
}

function run(k: Kit, r: Flight): void {
  const sg = Math.sign(r.to - r.from), len = Math.abs(r.to - r.from), drop = r.yFrom - r.yTo, slope = (r.yTo - r.yFrom) / (r.to - r.from), stair = drop > 0 && drop / len > 0.3, conc = S.concrete;
  k.bag.add(sweep(arch(0, 18, -0.4), frames(r, [[r.from, r.yFrom], [r.to, r.yTo]]), { smooth: 40 }), conc, undefined, 'keep');
  const n = Math.max(1, Math.round(len / 3.3)); // construction joints: a shallow rib at each lift
  for (let i = 1; i < n; i++) { const s = r.from + (sg * len * i) / n, y = r.yFrom + (r.yTo - r.yFrom) * (i / n), w = 0.11; k.bag.add(sweep(arch(0.05, 18, -0.05), frames(r, [[s - w, y - slope * w], [s + w, y + slope * w]]), { smooth: 40 }), tint(conc, 1.12), undefined, 'keep'); for (const e of [-1, 1]) { const a = arch(0.05), b = arch(-0.01), pos: number[] = []; for (let q = 0; q + 1 < a.length; q++) for (const [t, h] of [a[q]!, a[q + 1]!, b[q + 1]!, a[q]!, b[q + 1]!, b[q]!]) { const ss = s + e * w, yy = y + slope * e * w + h; pos.push(...(r.axis === 'x' ? [ss, yy, r.across + t] : [r.across + t, yy, ss])); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.bag.add(g, tint(conc, 0.95)); } }
  // everything else in a frame that walks down the run: +x forward, y from the start's floor, z across
  const ry = r.axis === 'x' ? (sg > 0 ? 0 : Math.PI) : sg > 0 ? -Math.PI / 2 : Math.PI / 2, at = r.axis === 'x' ? [r.from, r.across] as const : [r.across, r.from] as const, H = D.half;
  k.at(at[0], r.yFrom, at[1], ry, () => {
    const Y = (x: number): number => (-drop * x) / len, side = (r.axis === 'x') === (sg > 0) ? 1 : -1; // lamps hang on world +z / +x: `side` is that wall here
    const lamp = r.axis === 'x' ? side : -side;
    if (stair) {
      const rise = drop / STEPS, t = len / STEPS, pts: P2[] = [[0, -0.7]]; for (let q = 0; q < STEPS; q++) { const y = -rise * (q + 0.5); pts.push([q * t, y], [(q + 1) * t, y]); } pts.push([len, -drop - 0.5]);
      k.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 2 * H + 0.1, bevelEnabled: false }).translate(0, 0, -H - 0.05), { ...S.screed, r: 0.75 });
      for (let q = 0; q < STEPS; q++) k.box((q + 1) * t - 0.05, -rise * (q + 0.5) - 0.012, -H + 0.12, (q + 1) * t + 0.006, -rise * (q + 0.5) + 0.004, H - 0.12, q % 8 === 7 ? { c: [0.5, 0.33, 0.05], r: 0.6, m: 0, p: PAT.chipped } : S.galv, 0.002); // steel nosing, every eighth painted
    } else {
      const g = new THREE.BufferGeometry(), a = [0, 0, -H - 0.02], b = [len, -drop, -H - 0.02], c = [len, -drop, H + 0.02], d = [0, 0, H + 0.02]; g.setAttribute('position', new THREE.Float32BufferAttribute([a, d, c, a, c, b].flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([[0, 0], [0, 2 * H], [len, 2 * H], [0, 0], [len, 2 * H], [len, 0]].flat(), 2)); g.computeVertexNormals(); k.add(g, S.screed, 0, 0, 0, 0, 0, 0, 'keep');
      if (drop > 0) for (let x = 0.6; x < len; x += 0.75) k.add(cut(-0.03, 0, -H + 0.25, 0.03, 0.022, H - 0.25, 0.006), S.timberV, x, Y(x), 0, 0, 0, Math.atan2(-drop, len)); // cleats of the barrow ramp
      k.box(0, Y(0) - (drop > 0 ? 9 : 0), 0, 0.001, Y(0) - (drop > 0 ? 9 : 0) + 0.001, 0.001, S.screed, 0);
      if (drop === 0 && len > 3) for (const s of [-1, 1]) k.box(0, 0.001, s * (H - 0.17) - 0.05, len, 0.008, s * (H - 0.17) + 0.05, tint(S.galv, 0.35), 0.001); // drains
    }
    const line = (z: number, y: number, rr: number, s: Surf): void => { k.rod([0, y, z], [len, Y(len) + y, z], rr, s, 8); for (let x = 0.6; x < len; x += 2.2) k.box(x - 0.012, Y(x) + y - 0.02, Math.min(z, Math.sign(z) * H), x + 0.012, Y(x) + y + 0.02, Math.max(z, Math.sign(z) * H), S.galv, 0.003); };
    line(-lamp * (H - 0.1), 0.95, 0.021, S.timber); line(lamp * (H - 0.08), 1.62, 0.03, S.glossGreen); line(lamp * (H - 0.07), 1.5, 0.018, S.copper); line(lamp * (H - 0.05), 2.02, 0.011, S.rubber); line(-lamp * (H - 0.07), 1.6, 0.013, S.rubber); line(-lamp * (H - 0.07), 1.64, 0.013, S.rubber);
  });
}
/** Square chamber where the way turns. */
function pad(k: Kit, i: number): void {
  const [x, z, y] = D.pads[i]!, H = 2.95, open = PAD_OPEN[i]!, door = i === 2;
  k.bag.add(block(x - L, y - 0.12, z - L, x + L, y, z + L, 0.002), S.screed); k.bag.add(cut(x - L, y + H, z - L, x + L, y + H + 0.1, z + L), tint(S.concrete, 0.85));
  for (const s of ['n', 's', 'w', 'e'] as const) { // n = low z here, as in the rooms
    const side = s === 'n' ? 's' : s === 's' ? 'n' : s, isOpen = open.includes(i === 2 ? (s === 's' ? 'n' : s) : s === 'n' ? 's' : s === 's' ? 'n' : s), [m, ry] = s === 'n' ? [[x, z - L], 0] as const : s === 's' ? [[x, z + L], Math.PI] as const : s === 'w' ? [[x - L, z], Math.PI / 2] as const : [[x + L, z], -Math.PI / 2] as const;
    void side; const f = T(m[0], y, m[1], ry), rectDoor = door && s === 'w', shape = new THREE.Shape([[-L, 0], [L, 0], [L, H], [-L, H]].map(([a, b]) => new THREE.Vector2(a, b)));
    const east = door && s === 'e'; // on into East Street (wings/)
    if (isOpen) shape.holes.push(new THREE.Path((rectDoor ? [[-D.door.w / 2, 0], [D.door.w / 2, 0], [D.door.w / 2, D.door.h], [-D.door.w / 2, D.door.h]] as P2[] : east ? [[-EAST.w / 2, 0], [EAST.w / 2, 0], [EAST.w / 2, EAST.h], [-EAST.w / 2, EAST.h]] as P2[] : arch(0)).map(([a, b]) => new THREE.Vector2(a, b))));
    k.bag.add(new THREE.ShapeGeometry(shape), S.concrete, f);
    if (rectDoor) reveal(k, f, { u: 0, w: D.door.w, h: D.door.h, sill: 0, kind: 'blast', depth: (D.pads[2]![0] - D.pad - ROOMS.spine.x1) / 2 }, S.concrete);
    if (east) reveal(k, f, { u: 0, w: EAST.w, h: EAST.h, sill: 0, kind: 'blast', depth: (EAST.p1 - EAST.p0) / 2 }, S.concrete);
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.bag.add(cut(x + a * (L - 0.09) - 0.1, y, z + b * (L - 0.09) - 0.1, x + a * (L - 0.09) + 0.1, y + H, z + b * (L - 0.09) + 0.1, 0.02), tint(S.concrete, 1.08));
  k.at(x, y + 0.002, z, 0, () => { k.box(-0.24, 0, -0.24, 0.24, 0.008, 0.24, S.oldIron, 0.002); for (let q = 0; q < 6; q++) k.box(-0.2, 0.006, -0.19 + q * 0.07, 0.2, 0.012, -0.16 + q * 0.07, tint(S.oldIron, 0.3), 0.001); });
}
const painted = (line: string, sub: string) => (g: CanvasRenderingContext2D, w: number, h: number): void => { drawEmblem(g, h * 0.5, h * 0.5, h * 0.42, '#d9ceb0'); text(g, line, h * 1.08, h * 0.36, h * 0.34, '#d9ceb0', { align: 'left', max: w - h * 1.12 }); text(g, sub, h * 1.08, h * 0.74, h * 0.2, '#d9ceb0', { align: 'left', weight: 500, max: w - h * 1.12 }); wear(g, w, h, 0.9); };
function signs0(k: Kit): void {
  const [x, z, y] = D.pads[0]!; k.print(1.9, 0.5, 260, painted('THE DEEP WAY', 'TO THE REFUGE  190 m  →'), x, y + 1.62, z + L - 0.006, Math.PI, 0, 0, undefined, { r: 0.85 }); k.print(1.5, 0.4, 260, painted('REFUGE', 'MIND THE STEPS'), 12, y + 1.4, 141 - D.half + 0.006, 0, 0, 0, undefined, { r: 0.85 });
  k.at(x - 0.5, y, z + L - 0.2, Math.PI, () => { for (const q of [-0.2, 0.2]) bucket(k, q - 0.4, 0, 0); });
}
/** Half way: seats let down from the wall, blankets, somebody's drawings. */
function level(k: Kit): void {
  const x = 66.4, y = -65.2; k.at(x - D.half, y, 76, Math.PI / 2, () => {
    for (let i = 0; i < 8; i++) { const u = -7 + i * 2 + (i > 3 ? 0.6 : 0); k.box(u - 0.8, 0.43, 0.01, u + 0.8, 0.465, 0.3, S.timber, 0.006); for (const q of [-0.6, 0.6]) k.pipe([[u + q, 0.44, 0.27], [u + q, 0.16, 0.02]], 0.01, S.galv, 0.02); if (i % 3 === 1) folded(k, u + 0.4, 0.465, 0.15, 0.36, 0.24, 2, wool(i)); if (i === 4) lantern(k, u - 0.3, 0.465, 0.15); }
    framed(k, 0.55, 0.73, 330, HORN, -8.6, 1.5); framed(k, 0.55, 0.73, 330, WATER, 9.2, 1.5); for (let i = 0; i < 5; i++) k.print(0.36, 0.26, 300, crayon(i * 2 + 1), -2.6 + i * 0.44, 1.32 + 0.04 * Math.sin(i * 4), 0.006, 0, 0, 0.06 * Math.sin(i * 5));
    k.print(2.2, 0.36, 200, (g, w, h) => { text(g, 'HALF WAY. SIT DOWN.', w / 2, h / 2, h * 0.7, '#d9ceb0', { max: w * 0.95 }); wear(g, w, h, 0.8); }, 3.4, 1.4, 0.006, 0, 0, 0, undefined, { r: 0.85 }); framed(k, 0.4, 0.52, 330, sheetOfPaper('WALKED TODAY', ['Ada|4 times', 'Fox|11 times', 'Fox|stop']), -5.4, 1.45);
  });
}
function foot(k: Kit): void {
  const [x, z, y] = D.pads[2]!; k.at(x, y, z - L, 0, () => { k.print(1.9, 0.5, 260, painted('MAIN STREET', '← COMMAND  CANTEEN  BUNKS'), 0, 1.7, 0.006, 0, 0, 0, undefined, { r: 0.85 }); });
  k.print(1.15, 0.24, 300, enamel('THE REFUGE'), x - L + 0.05, y + 2.62, z, Math.PI / 2, 0, 0, undefined, { r: 0.28 }); k.print(1.5, 0.3, 300, enamel('EAST STREET', 'VAULT  LIBRARY  PICTURES  GARRISON'), x + L - 0.05, y + 2.62, z, -Math.PI / 2, 0, 0, undefined, { r: 0.28 }); void tray;
}
