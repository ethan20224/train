import * as THREE from 'three';
import { PAT, S, T, block, rod, tint, turn, type Surf } from '../bag';
import { rng } from '../../../concourse/geo';
import { text } from '../print';
import { crayon, type Draw, type P3 } from '../rooms/kit';
import { cushion } from '../rooms/cloth';
import { NOTE, basket, books, drape, folded, mug, pillow, plant } from '../rooms/props';
import { D, G, LAMP } from './finish';
import { MORE } from './patterns';
import { signboard, streetLamp, type Lodge } from './kit';

const VELVET: readonly Surf[] = [D.oatWool, D.roseWool, G.linenCloth];
/** Oak two-tier bunk along x (length l), wall at z = 0, open side +z: panelled ends, patchwork quilts, reading lamps, curtains tied back. */
export function oakBunk(k: Lodge, l: number, d: number, seed: number, name: string, closed: readonly [number, number]): void {
  const o = G.oakS, tiers = [0.38, 1.3] as const, H = 2.14, q = seed; k.shade(0, l, 0, d);
  for (const x of [0.04, l - 0.04]) { for (const z of [0.04, d - 0.04]) { k.box(x - 0.04, 0, z - 0.04, x + 0.04, H, z + 0.04, o, 0.01); k.turn([[0.026, 0], [0.034, 0.02], [0.03, 0.045], [0, 0.058]], o, x, H, z, 12); } for (const y of tiers) k.box(x - 0.012, y - 0.08, 0.06, x + 0.012, y + 0.42, d - 0.06, G.oakV, 0.004); }
  for (const y of tiers) { k.box(0.02, y - 0.13, d - 0.055, l - 0.02, y + 0.05, d - 0.018, G.oak, 0.008); k.box(0.02, y - 0.1, 0.01, l - 0.02, y + 0.06, 0.035, o); k.box(0.04, y - 0.06, 0.03, l - 0.04, y - 0.035, d - 0.04, tint(o, 0.6)); }
  k.box(0.0, H - 0.13, d - 0.055, l, H - 0.02, d - 0.018, G.oak, 0.008); k.box(0.02, H - 0.1, 0.01, l - 0.02, H - 0.02, 0.035, o); k.box(l * 0.36, tiers[1] + 0.12, d - 0.05, l - 0.07, tiers[1] + 0.21, d - 0.024, o); // rail of the top bunk
  for (const x of [l * 0.1, l * 0.29]) k.box(x - 0.018, 0, d - 0.018, x + 0.018, tiers[1] + 0.12, d + 0.018, o, 0.006); for (let i = 0; i < 4; i++) k.box(l * 0.1, 0.26 + i * 0.28, d - 0.014, l * 0.29, 0.29 + i * 0.28, d + 0.016, o, 0.006);
  if (seed % 2) for (const x of [0.42, 1.36]) { k.box(x - 0.36, 0.05, d * 0.35, x + 0.36, 0.22, d - 0.03, G.oak, 0.008); k.turn([[0.011, 0], [0.018, 0.018], [0, 0.024]], G.brass, x, 0.14, d - 0.03, 10, Math.PI / 2); } // drawers under the bed
  tiers.forEach((y, t) => {
    const throwS = [D.plaidRose, D.plaidOat, G.knit][(q + t) % 3]!; k.add(block(0.06, y - 0.03, 0.045, l - 0.06, y + 0.1, d - 0.058, 0.045), S.linen);
    k.add(cushion(0.56, y + 0.0, 0.04, l - 0.05, y + 0.138, d - 0.05, 0.05, 0.016, q + t * 2), { ...G.quilt, c: [0.1 + 0.07 * ((q * 3 + t) % 7), 0.3, 0.1 + 0.05 * ((q + t * 2) % 5)] }); k.add(cushion(0.5, y + 0.02, 0.043, 0.7, y + 0.152, d - 0.052, 0.05, 0.01, q + 5), tint(S.linen, 1.05));
    pillow(k, 0.28, y + 0.09, d * 0.48, 0.4, d * 0.64, S.linen, 0.06 * Math.sin(q * 7 + t)); if ((q + t) % 2) pillow(k, 0.42, y + 0.15, d * 0.42, 0.3, 0.32, [D.roseWool, D.oatWool, G.checkRust][q % 3]!, 0.3, -0.25);
    folded(k, l - 0.34, y + 0.142, d * 0.45, 0.44, d * 0.72, 2, throwS, 0.03);
    // wall side: shelf, lamp, pictures
    k.box(0.62, y + 0.5, 0.0, 1.5, y + 0.522, 0.15, o, 0.004); books(k, 0.66, 0.78 + 0.05 * ((q * 5 + t * 3) % 5), y + 0.522, 0.14, q * 13 + t * 7); mug(k, 1.12, y + 0.522, 0.07, [[0.5, 0.46, 0.38], [0.45, 0.1, 0.06], [0.08, 0.17, 0.11]][(q + t) % 3] as unknown as P3, q); if ((q + t) % 3 === 0) plant(k, 1.36, y + 0.522, 0.075, 0.15, 2);
    const lx = 0.36; k.turn([[0.03, 0], [0.032, 0.01], [0.012, 0.016]], G.brass, lx, y + 0.56, 0.0, 14, Math.PI / 2); k.pipe([[lx, y + 0.56, 0.01], [lx, y + 0.6, 0.08], [lx, y + 0.57, 0.12]], 0.006, G.brass, 0.03, 6); k.many('bedLamp', (b) => { b.add(turn([[0.066, -0.05], [0.036, 0.045]], 18), { c: [1, 0.7, 0.4], r: 0.8, m: 0, e: 2.8, p: PAT.lit }); b.add(turn([[0.0345, 0.044], [0.0645, -0.049]], 18), { c: [1, 0.8, 0.5], r: 0.9, m: 0, e: 1.4 }); for (const [r, y] of [[0.0665, -0.05], [0.0365, 0.045]] as const) b.add(new THREE.TorusGeometry(r, 0.0022, 3, 16).rotateX(Math.PI / 2), G.brass, T(0, y, 0)); b.add(new THREE.SphereGeometry(0.018, 8, 6), { c: LAMP, r: 0.4, m: 0, e: 8 }); }, lx, y + 0.54, 0.12); k.glow(0.86, 0.9, lx + 0.1, y + 0.42, 0.012, 1.05); k.glow(0.66, 0.6, lx + 0.02, y + 0.17, d * 0.42, 0.42, LAMP, -Math.PI / 2);
    for (let i = 0; i < 3; i++) { const n = (q * 2 + t + i) % NOTE.length, kid = (q + t + i) % 3 === 1; k.print(0.19, 0.14, 300, kid ? crayon((q + i) % 8) : NOTE[n]!, 0.78 + i * 0.36, y + 0.7 + 0.03 * Math.sin(q * 3 + i * 2), 0.037 * (i === 0 ? 0.3 : 0.3), 0, 0, 0.09 * Math.sin(q * 5 + t + i * 3), kid ? `kid${(q + i) % 8}` : `note${n}`); }
    k.at(0.06, t ? H - 0.14 : tiers[1] - 0.15, d + 0.03, 0, () => { const c = VELVET[(q + (q >> 2)) % 3]!, hem = c === G.linenCloth ? D.roseWool : G.linenCloth; curtain(k, l - 0.12, t ? H - tiers[1] - 0.12 : tiers[1] - tiers[0] - 0.1, closed[t as 0 | 1], c, { seed: q + t * 3, hem, from: 'r' }); });
  });
  k.many('namePlate', (b) => b.add(block(-0.1, -0.04, 0, 0.1, 0.04, 0.008, 0.004), G.brass), l * 0.64, tiers[1] - 0.045, d - 0.019); k.print(0.17, 0.06, 330, (g, w, h) => text(g, name, w / 2, h * 0.53, h * 0.72, '#2a1c0a', { max: w * 0.92, spacing: 0.04 }), l * 0.64, tiers[1] - 0.045, d - 0.0105);
}

/** Captain's chair in buttoned leather on a brass-shod swivel. */
export function leatherChair(k: Lodge, x: number, z: number, ry: number, s: Surf = G.leatherTan): void {
  k.shade(x - 0.24, x + 0.24, z - 0.24, z + 0.24, 0.6);
  k.many(`captain${s.c[0]}`, (b) => {
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.add(rod([0, 0.11, 0], [0.26 * Math.cos(a), 0.05, 0.26 * Math.sin(a)], 0.022, 6, 0.014), G.darkS); b.add(new THREE.SphereGeometry(0.026, 8, 6), G.brass, T(0.26 * Math.cos(a), 0.026, 0.26 * Math.sin(a))); }
    b.add(turn([[0.034, 0.08], [0.03, 0.36], [0.09, 0.4]], 12), G.brass); b.add(block(-0.25, 0.4, -0.23, 0.25, 0.44, 0.25, 0.016), G.darkS); b.add(block(-0.235, 0.435, -0.21, 0.235, 0.525, 0.245, 0.045), s);
    // back and arms: one padded curve
    const n = 12, pos: number[] = [], add = (p: readonly number[][]): void => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...p[i]!); }, at = (t: number, v: number, o: number): number[] => { const a = Math.PI * (1.0 + 1.0 * t), up = Math.sin(Math.PI * t) ** 1.4, r = 0.265 + 0.035 * v + o, y = 0.5 + v * (0.19 + 0.29 * up); return [r * Math.cos(a), y, r * 0.95 * Math.sin(a) + 0.03 - 0.05 * v * up]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i / n, c = (i + 1) / n, v = j / 4, w = (j + 1) / 4, puff = (t: number, q: number): number => -0.03 - 0.02 * Math.sin(Math.PI * q) * (0.6 + 0.4 * Math.cos(t * 50)); add([at(a, v, 0.022), at(c, v, 0.022), at(c, w, 0.022), at(a, w, 0.022)]); add([at(c, v, puff(c, v)), at(a, v, puff(a, v)), at(a, w, puff(a, w)), at(c, w, puff(c, w))]); if (j === 3) add([at(a, 1, 0.022), at(c, 1, 0.022), at(c, 1, puff(c, 1)), at(a, 1, puff(a, 1))]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); b.add(g, s); for (const q of [-1, 1]) b.add(block(q * 0.29 - 0.035, 0.67, -0.02, q * 0.29 + 0.035, 0.71, 0.2, 0.016), G.darkS); for (const q of [-1, 1]) b.add(rod([q * 0.28, 0.44, 0.16], [q * 0.29, 0.68, 0.17], 0.013, 8), G.darkS);
    for (let i = 0; i < 5; i++) { const p = at(0.2 + i * 0.15, 0.62, -0.056); b.add(new THREE.SphereGeometry(0.009, 6, 5), G.brass, T(p[0]!, p[1]!, p[2]!)); }
  }, x, 0, z, ry);
}
/** Cork board in an oak frame: papers, photographs, coloured pins, red thread from pin to pin. */
export function corkboard(k: Lodge, w: number, h: number, y: number, papers: ReadonlyArray<readonly [Draw, number, number, number, number]>, thread: ReadonlyArray<readonly [number, number]> = [], frame: Surf = G.oakS): void {
  k.box(-w / 2, y - h / 2, 0, w / 2, y + h / 2, 0.022, { c: [0.36, 0.2, 0.095], r: 0.97, m: 0, p: 61 }, 0.002); const t = 0.045; for (const q of [-1, 1]) { k.box(q * (w / 2) - t / 2, y - h / 2 - t / 2, 0, q * (w / 2) + t / 2, y + h / 2 + t / 2, 0.04, frame, 0.006); k.box(-w / 2, y + q * (h / 2) - t / 2, 0, w / 2, y + q * (h / 2) + t / 2, 0.04, frame, 0.006); }
  const pins: P3[] = []; papers.forEach(([d, pw, ph, px, py], i) => { k.print(pw, ph, 340, d, px, y + py, 0.024 + 0.0007 * i, 0, 0, 0.06 * Math.sin(i * 7.7 + w)); const p: P3 = [px + 0.02 * Math.sin(i * 3), y + py + ph / 2 - 0.02, 0.034]; pins.push(p); });
  for (const p of [...pins, ...thread.map(([a, b]): P3 => [a, y + b, 0.034])]) k.many('mapPin', (b) => { b.add(new THREE.SphereGeometry(0.0095, 8, 6), { c: [1, 1, 1], r: 0.22, m: 0 }); }, p[0], p[1], p[2], 0, [[0.62, 0.05, 0.03], [0.06, 0.24, 0.12], [0.62, 0.42, 0.05]][Math.abs(Math.round(p[0] * 13)) % 3] as unknown as P3);
  for (let i = 0; i + 1 < thread.length; i++) k.rod([thread[i]![0], y + thread[i]![1], 0.036], [thread[i + 1]![0], y + thread[i + 1]![1], 0.036], 0.0018, { c: [0.5, 0.03, 0.02], r: 0.8, m: 0 }, 4);
}
/** Curtain on a brass rail, x 0..w, gathered into its first (or last) `closed` share. */
export function curtain(k: Lodge, w: number, h: number, closed: number, s: Surf, o: { seed?: number; hem?: Surf; from?: 'l' | 'r' } = {}): void {
  k.rod([0, 0.02, 0], [w, 0.02, 0], 0.009, G.brass, 8); const cw = Math.max(0.16, w * closed); k.at(o.from === 'r' ? w - cw : 0, 0, 0, 0, () => drape(k, cw, h, Math.max(3, w * 4.4 * Math.min(1, 0.35 + closed * 0.65)), Math.min(0.055, 0.02 + 0.02 / Math.max(closed, 0.2)), s, o));
}
/** Oak trough of plants, w x d, back at z = 0. */
export function planter(k: Lodge, w: number, d: number, h = 0.46, tall = 0.7, s: Surf = G.oak): void {
  k.shade(-w / 2, w / 2, 0, d, 0.7); k.box(-w / 2 + 0.02, 0.05, 0.02, w / 2 - 0.02, h, d - 0.02, s, 0.006); for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) k.box(x - 0.03, 0, 0.01, x + 0.03, h + 0.01, d - 0.005, G.oakS, 0.006); k.box(-w / 2, h - 0.005, 0, w / 2, h + 0.022, d, G.oakS, 0.006); k.box(-w / 2 + 0.05, h + 0.002, 0.04, w / 2 - 0.05, h + 0.026, d - 0.04, S.soil);
  const n = Math.max(3, Math.round(w / 0.24)); for (let i = 0; i < n; i++) k.at(-w / 2 + (w * (i + 0.5)) / n, h - 0.02, d * (0.42 + 0.16 * (i % 2)), i * 2.1, () => leafy(k, tall * (0.62 + 0.45 * Math.abs(Math.sin(i * 2.7 + w * 5))), i % 3)); blooms(k, -w / 2 + 0.08, w / 2 - 0.08, h + 0.06, d * 0.72, Math.round(w * 13), w * 7);
}
/** The plants of `props.plant` without a pot. */
function leafy(k: Lodge, s: number, kind: number): void { const y = -Math.max(0.055, s * 0.17) * 1.3; k.at(0, y, 0, 0, () => plant(k, 0, 0, 0, s, kind, S.soil)); }
/** One leaf or petal along +z from the origin, cupped by `lift` at its tip. */
function petal(l: number, w: number, lift: number): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w, lift * 0.3, l * 0.55, 0, lift, l, 0, 0, 0, 0, lift, l, -w, lift * 0.3, l * 0.55], 3)); g.computeVertexNormals(); return g; }
/** Small flowers on stalks. */
export function blooms(k: Lodge, x0: number, x1: number, y: number, z: number, n: number, seed: number): void {
  const r = rng(Math.round(seed * 100) + 7); for (let i = 0; i < n; i++) k.many('bloom', (b) => { b.add(rod([0, -0.1, 0], [0, 0.02, 0], 0.0022, 4), S.leaf); for (let q = 0; q < 6; q++) b.add(petal(0.03, 0.0105, 0.006), { c: [1, 1, 1], r: 0.8, m: 0 }, T(0, 0.021, 0, q * 1.047)); b.add(new THREE.SphereGeometry(0.0085, 5, 3), { c: [1.1, 0.7, 0.12], r: 0.8, m: 0 }, T(0, 0.026, 0)); }, x0 + (x1 - x0) * r(), y + 0.12 * r(), z + 0.09 * (r() - 0.5), r() * 6, [[0.62, 0.12, 0.05], [0.72, 0.6, 0.42], [0.62, 0.36, 0.05], [0.4, 0.2, 0.42]][Math.floor(r() * 4)] as unknown as P3, 0.3 * (r() - 0.5), 0.3 * (r() - 0.5));
}
/** Trailing plant in a hung basket; the origin is the hook. */
export function hangingPlant(k: Lodge, s = 1): void {
  const up = k.over(0, 0, 0); if (up > 0.02) k.rod([0, 0, 0], [0, up + 0.02, 0], 0.003, S.sacking, 4);
  for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod([0, 0, 0], [0.13 * s * Math.cos(a), -0.42 * s, 0.13 * s * Math.sin(a)], 0.0025, S.sacking, 4); }
  basket(k, 0, -0.56 * s, 0, 0.15 * s, 0.15 * s, tint(S.leaf, 0.9)); k.at(0, -0.44 * s, 0, 0.4, () => leafy(k, 0.36 * s, 0));
  for (let i = 0; i < 9; i++) k.many('trail', (b) => { b.add(rod([0, 0, 0], [0.05, -0.5, 0], 0.0025, 4), S.leaf); for (let q = 0; q < 12; q++) b.add(petal(0.062, 0.022, -0.014), tint(S.leaf, 0.8 + 0.5 * (q % 3) / 2), T(0.05 * (q / 12) + 0.02 * (q % 2 ? 1 : -1), -0.03 - q * 0.04, 0.012 * Math.sin(q * 3), q * 2.2, 0.7)); }, 0.13 * s * Math.cos(i * 0.7), -0.43 * s, 0.13 * s * Math.sin(i * 0.7), -i * 0.7, [1, 1, 1], 0, 0, [s, s * (0.6 + 0.5 * Math.abs(Math.sin(i * 5))), s]);
}
/** Slatted street bench with iron ends, along x, centred, sitting side +z. */
export function streetBench(k: Lodge, w: number, d = 0.46): void {
  k.shade(-w / 2, w / 2, -d / 2, d / 2); for (const x of [-w / 2 + 0.12, 0, w / 2 - 0.12]) if (x || w > 2.2) { k.pipe([[x, 0, d / 2 - 0.04], [x, 0.42, d / 2 - 0.06], [x, 0.42, -d / 2 + 0.1], [x, 0.0, -d / 2 + 0.02]], 0.016, G.iron, 0.08); k.pipe([[x, 0.3, -d / 2 + 0.07], [x, 0.5, -d / 2 + 0.08], [x, 0.86, -d / 2 + 0.01]], 0.015, G.iron, 0.1); }
  for (let i = 0; i < 4; i++) k.box(-w / 2, 0.432, d / 2 - 0.1 - i * 0.095, w / 2, 0.462, d / 2 - 0.02 - i * 0.095, G.oakS, 0.008); for (const y of [0.58, 0.68, 0.78]) k.box(-w / 2, y, -d / 2 + 0.035 - (y - 0.58) * 0.16, w / 2, y + 0.07, -d / 2 + 0.06 - (y - 0.58) * 0.16, G.oakS, 0.008);
}
/** Canvas awning, w wide, its wall edge at the origin height, falling `drop` over `out`; scalloped front. */
export function awning(k: Lodge, w: number, out: number, drop: number, c: Surf): void {
  const s: Surf = { ...c, p: MORE.awning, r: 0.92 }, x = w / 2, l = Math.hypot(out, drop), P = (pts: number[], uv: number[]): void => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep'); };
  P([-x, -drop, out, x, -drop, out, x, 0, 0.01, -x, -drop, out, x, 0, 0.01, -x, 0, 0.01], [-x, 0, x, 0, x, l, -x, 0, x, l, -x, l]); const pts: number[] = [], uv: number[] = [], n = Math.max(4, Math.round(w / 0.16)), st = w / n;
  for (let i = 0; i < n; i++) for (let q = 0; q < 6; q++) { const a = q / 6, b = (q + 1) / 6, X = (t: number): number => -x + (i + t) * st, Y = (t: number): number => -drop - 0.075 - 0.05 * Math.sin(Math.PI * t); for (const [t, y] of [[a, -drop], [a, Y(a)], [b, Y(b)], [a, -drop], [b, Y(b)], [b, -drop]] as const) { pts.push(X(t), y, out); uv.push(X(t), y); } } P(pts, uv);
  for (const q of [-1, 1]) { P([q * x, 0, 0.01, q * x, -drop, 0.01, q * x, -drop, out], [0, 0, 0, -drop, out, -drop]); k.rod([q * (x - 0.02), -drop - 0.02, 0.01], [q * (x - 0.02), -drop + 0.005, out], 0.008, G.iron, 6); } k.rod([-x, -drop, out], [x, -drop, out], 0.01, G.iron, 6);
}
export interface Shop { name: string; sub?: string; paint?: Surf; bg?: string; awn?: Surf | null; lamp?: number; hang?: Draw }
/** Shopfront round a doorway w x h on the plane z = 0: pilasters, fascia with a painted sign, cornice, awning, a lantern. Centred at the origin. */
export function shopfront(k: Lodge, w: number, h: number, o: Shop, room = 3.5): void {
  const p = o.paint ?? G.green, x = w / 2 + 0.12, fh = room > 3.2 ? 0.36 : 0.32, y = Math.min(h + 0.3, room - 0.29 - fh), W = w + 0.72;
  for (const s of [-1, 1]) { k.box(s * x, 0, 0, s * (x + 0.22), y, 0.06, p, 0.008); k.box(s * (x + 0.035), 0.3, 0.05, s * (x + 0.185), y - 0.16, 0.068, tint(p, 1.35), 0.008); k.box(s * (x - 0.012), 0, 0, s * (x + 0.232), 0.24, 0.078, p, 0.01); k.box(s * (x - 0.012), y - 0.1, 0, s * (x + 0.24), y, 0.082, p, 0.01); }
  k.box(-W / 2, y, 0, W / 2, y + fh, 0.075, p, 0.006); k.box(-W / 2 - 0.04, y + fh, 0, W / 2 + 0.04, y + fh + 0.05, 0.13, p, 0.01); k.box(-W / 2 - 0.02, y - 0.02, 0, W / 2 + 0.02, y + 0.012, 0.1, p, 0.008); k.print(W - 0.12, fh - 0.05, 300, signboard(o.name, o.sub, { ...(o.bg ? { bg: o.bg } : {}) }), 0, y + fh / 2 + 0.004, 0.077, 0, 0, 0, undefined, { r: 0.42 }); k.glow(W * 1.1, 0.8, 0, y + fh / 2, 0.08, 0.3);
  if (o.awn !== null) k.at(0, y - 0.0, 0.07, 0, () => awning(k, W - 0.02, room > 3.2 ? 0.55 : 0.42, room > 3 ? 0.22 : 0.15, o.awn ?? G.velvetGreen));
  if (o.lamp !== undefined) streetLamp(k, x + 0.52, Math.min(2.32, h - 0.02), o.lamp);
  if (o.hang) { k.at(-x - 0.42, 2.42, 0, Math.PI / 2, () => { k.rod([0, 0.24, 0], [-0.62, 0.24, 0], 0.01, G.iron, 6); k.box(-0.58, -0.2, -0.012, -0.12, 0.2, 0.012, G.oakS, 0.006); for (const s of [0, Math.PI]) k.at(-0.35, 0, 0, s, () => k.print(0.42, 0.36, 300, o.hang!, 0, 0, 0.0135, 0, 0, 0, `hang${o.name}`, { r: 0.5 })); for (const q of [-0.52, -0.18]) k.rod([q, 0.2, 0], [q, 0.24, 0], 0.004, G.iron, 4); }); }
}
/** Throw over an edge: hangs down +z from the origin. */
export const thrown = (k: Lodge, w: number, h: number, s: Surf, seed = 1): void => { k.add(block(0, -0.004, -0.3, w, 0.012, 0.004, 0.006), s); k.at(0, 0.008, 0.012, 0, () => drape(k, w, h, 1.6, 0.012, s, { seed })); };
/** Chalk on the panelling, drawn by whoever was that tall. No ground: lines only. */
export function chalk(i: number): Draw {
  return (g, w, h) => {
    const r = rng(40 + i * 31), C = ['#f3efe4', '#f2b8a0', '#a9d3e6', '#f3dc8e', '#b9deae', '#e3b4d8']; g.lineCap = g.lineJoin = 'round';
    const line = (c: string, ...p: number[]): void => { g.strokeStyle = c; for (let k = 0; k < 3; k++) { g.globalAlpha = 0.5; g.lineWidth = h * (0.024 - k * 0.006); g.beginPath(); for (let q = 0; q < p.length; q += 2) { const x = (p[q]! + (r() - 0.5) * 0.012) * w, y = (p[q + 1]! + (r() - 0.5) * 0.012) * h; if (q) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); } g.globalAlpha = 1; };
    const ring = (c: string, x: number, y: number, rr: number, ry = rr): void => { const p: number[] = []; for (let q = 0; q <= 16; q++) p.push(x + ((rr * h) / w) * Math.cos(q * 0.41), y + ry * Math.sin(q * 0.41)); line(c, ...p); };
    const fill = (c: string, x: number, y: number, rr: number): void => { const p: number[] = []; for (let q = 0; q < 16; q++) p.push(x + ((rr * h) / w) * (q % 2 ? 0.8 : -0.8), y - rr * 0.7 + (rr * 1.4 * q) / 16); line(c, ...p); };
    const k = i % 8;
    if (k === 0) { ring(C[3]!, 0.5, 0.45, 0.2); fill(C[3]!, 0.5, 0.45, 0.17); for (let q = 0; q < 10; q++) { const a = q * 0.628; line(C[3]!, 0.5 + ((0.26 * h) / w) * Math.cos(a), 0.45 + 0.26 * Math.sin(a), 0.5 + ((0.38 * h) / w) * Math.cos(a), 0.45 + 0.38 * Math.sin(a)); } line(C[0]!, 0.46, 0.5, 0.5, 0.54, 0.54, 0.5); }
    if (k === 1) { ring(C[0]!, 0.42, 0.6, 0.2); ring(C[0]!, 0.66, 0.42, 0.14); line(C[0]!, 0.6, 0.31, 0.61, 0.17, 0.66, 0.27, 0.72, 0.17, 0.73, 0.33); line(C[1]!, 0.25, 0.62, 0.12, 0.5, 0.17, 0.3); for (const x of [0.33, 0.5]) line(C[0]!, x, 0.78, x, 0.93); line(C[2]!, 0.8, 0.42, 0.93, 0.38); line(C[2]!, 0.8, 0.46, 0.93, 0.48); }
    if (k === 2) { for (let q = 0; q < 4; q++) { const x = 0.14 + q * 0.24; line(C[4]!, x, 0.95, x + 0.01, 0.5); line(C[4]!, x, 0.76, x + 0.06, 0.66); for (let a = 0; a < 5; a++) ring(C[[1, 3, 5, 2][q]!]!, x + ((0.1 * h) / w) * Math.cos(a * 1.257), 0.36 + 0.1 * Math.sin(a * 1.257), 0.055); fill(C[3]!, x, 0.36, 0.04); } }
    if (k === 3) { line(C[0]!, 0.2, 0.9, 0.2, 0.48, 0.72, 0.48, 0.72, 0.9, 0.2, 0.9); line(C[1]!, 0.13, 0.5, 0.46, 0.18, 0.8, 0.5); line(C[2]!, 0.28, 0.72, 0.28, 0.58, 0.4, 0.58, 0.4, 0.72, 0.28, 0.72); line(C[0]!, 0.52, 0.9, 0.52, 0.64, 0.63, 0.64, 0.63, 0.9); line(C[2]!, 0.62, 0.3, 0.64, 0.12, 0.7, 0.06, 0.66, 0.02); }
    if (k === 4) { for (let q = 0; q < 3; q++) { const x = 0.05 + q * 0.31; line(C[[1, 2, 3][q]!]!, x, 0.72, x, 0.42, x + 0.27, 0.42, x + 0.27, 0.72, x, 0.72); ring(C[0]!, x + 0.07, 0.8, 0.055); ring(C[0]!, x + 0.2, 0.8, 0.055); line(C[0]!, x + 0.06, 0.5, x + 0.12, 0.5, x + 0.12, 0.6, x + 0.06, 0.6, x + 0.06, 0.5); } line(C[0]!, 0.01, 0.9, 0.99, 0.9); for (let q = 0; q < 3; q++) ring(C[0]!, 0.1 - q * 0.02 + 0.03, 0.3 - q * 0.09, 0.03 + q * 0.015); }
    if (k === 5) { for (const [x, s, c] of [[0.22, 0.62, 1], [0.46, 0.55, 4], [0.68, 0.36, 3], [0.86, 0.28, 2]] as const) { ring(C[0]!, x, 0.92 - s * 0.85, s * 0.15); line(C[c]!, x, 0.92 - s * 0.68, x, 0.92 - s * 0.3); line(C[c]!, x - s * 0.13, 0.92 - s * 0.45, x + s * 0.13, 0.92 - s * 0.55); line(C[0]!, x - s * 0.09, 0.92, x, 0.92 - s * 0.3, x + s * 0.09, 0.92); } }
    if (k === 6) { const p: number[] = []; for (let q = 0; q <= 24; q++) { const t = (q / 24) * 6.283; p.push(0.5 + ((0.026 * h) / w) * 16 * Math.sin(t) ** 3 * 0.9, 0.48 - 0.022 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))); } line(C[1]!, ...p); g.font = `${h * 0.17}px "Chalkboard SE", "Noteworthy", cursive`; g.fillStyle = C[0]!; g.globalAlpha = 0.85; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ada + jo', w / 2, h * 0.5, w * 0.6); g.globalAlpha = 1; }
    if (k === 7) { for (let a = 0; a < 5; a++) { const p: number[] = []; for (let q = 0; q <= 12; q++) { const t = Math.PI * (1 + q / 12), rr = 0.72 - a * 0.09; p.push(0.5 + ((rr * h) / w) * Math.cos(t) * 0.95, 0.92 + rr * Math.sin(t)); } line([C[1]!, C[3]!, C[4]!, C[2]!, C[5]!][a]!, ...p); } }
  };
}
/** Hopscotch, 0.42 m squares, one to ten, on whatever it is drawn on. */
export const hopscotch: Draw = (g, w, h) => {
  const n = 7.4, s = h / n; g.strokeStyle = '#f3efe4'; g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; const r = rng(77), box = (x: number, y: number, c: string, t: string): void => { for (let k = 0; k < 3; k++) { g.globalAlpha = 0.42; g.strokeStyle = c; g.lineWidth = s * (0.075 - k * 0.02); g.beginPath(); for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]] as const) g.lineTo(x + a * s + (r() - 0.5) * s * 0.06, y + b * s + (r() - 0.5) * s * 0.06); g.stroke(); } g.globalAlpha = 0.8; g.fillStyle = c; g.font = `700 ${s * 0.62}px "Chalkboard SE", "Noteworthy", cursive`; g.fillText(t, x + s / 2, y + s * 0.54); g.globalAlpha = 1; };
  const c = w / 2, C = ['#f3efe4', '#f2b8a0', '#a9d3e6', '#f3dc8e', '#b9deae']; let y = h - s * 1.05, t = 1; for (const two of [0, 0, 1, 0, 1, 0, 1]) { if (two) { box(c - s, y, C[t % 5]!, String(t++)); box(c, y, C[t % 5]!, String(t++)); } else box(c - s / 2, y, C[t % 5]!, String(t++)); y -= s; }
};
