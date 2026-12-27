import * as THREE from 'three';
import { rng, type P2 } from '../../../concourse/geo';
import { S, T, rod, tint, type Bag, type Surf } from '../bag';
import { archway, noise3, patch, type Citadel, type V } from '../citadel/kit';
import { G, LAMP } from '../lodge/finish';
import { drape } from '../rooms/props';
import { spark } from './glow';
import { CAVE, LANTERN } from './patterns';

/** What the town is made of. Frames: x along a front, y up from its lane, +z out into the cave. */
export type Rgb = readonly [number, number, number];
export const st = (c: Rgb, p: number, r = 0.85): Surf => ({ c, r, m: 0, p });
export const RAW = st([0.37, 0.275, 0.175], CAVE.rock, 0.92), DRESSED = st([0.44, 0.345, 0.225], CAVE.ashlar, 0.78), PAVED = st([0.345, 0.27, 0.18], CAVE.paving, 0.44), VAULT = st([0.42, 0.325, 0.22], CAVE.vault, 0.95);
/** Limewashes: bone, straw, rose, sage, sky-worn blue, bare. */
export const WASHES: readonly Surf[] = ([[0.5, 0.41, 0.285], [0.47, 0.32, 0.155], [0.43, 0.245, 0.165], [0.31, 0.3, 0.19], [0.53, 0.45, 0.33], [0.4, 0.31, 0.2], [0.44, 0.29, 0.115]] as const).map((c) => st(c, CAVE.front, 0.9));
/** Woodwork paint, faded: forest, teal, rust, mustard, plum, oak. */
export const PAINTS: readonly Surf[] = [{ ...G.green, c: [0.05, 0.125, 0.072] }, { ...G.green, c: [0.045, 0.14, 0.145] }, { ...G.rust, c: [0.31, 0.085, 0.04] }, { ...G.rust, c: [0.42, 0.24, 0.06] }, { ...G.rust, c: [0.17, 0.06, 0.07] }, G.oakV, { ...G.green, c: [0.1, 0.165, 0.2] }];
/** Heavy cloth: rust velvet, bottle velvet, oatmeal, dusty rose, ochre, wine. */
export const CLOTHS: readonly Rgb[] = [[0.24, 0.052, 0.024], [0.042, 0.082, 0.044], [0.36, 0.265, 0.165], [0.31, 0.125, 0.095], [0.3, 0.15, 0.036], [0.155, 0.028, 0.03]];
export const cloth = (i: number, lit = 0.6): Surf => ({ c: CLOTHS[((i % CLOTHS.length) + CLOTHS.length) % CLOTHS.length]!, r: 0.95, m: 0, p: CAVE.cloth, e: LANTERN.full * Math.min(1, lit) });

// ---- cloth that moves --------------------------------------------------------------------------------------------------------------------------------
/** What hangs in a piece is built apart (`<piece>.cloth`), so that index.ts can let the air move it: noted here while the piece is built, made afterwards. */
type Hung = (k: Citadel) => void;
const hung = new Map<string, Hung[]>();
export const forget = (piece: string): void => { hung.set(piece, []); };
export const hangings = (piece: string): readonly Hung[] | undefined => hung.get(piece);
/** Runs `fn` later, in this place, for the cloth of the piece. */
export function hang(k: Citadel, fn: Hung): void { const o = k.world(0, 0, 0), x = k.world(1, 0, 0), ry = Math.atan2(-(x[2] - o[2]), x[0] - o[0]); const list = hung.get(k.name) ?? []; list.push((q) => q.at(o[0], o[1], o[2], ry, () => fn(q))); hung.set(k.name, list); }
/** Curtain on a brass rail with rings, x 0..w, its rail at the origin; `closed` 0..1 of it drawn from the left (or right). `lit`: how much light stands behind it. */
export function curtain(k: Citadel, w: number, h: number, closed: number, i: number, o: { from?: 'l' | 'r'; seed?: number; lit?: number; hem?: number; tie?: boolean; rail?: boolean } = {}): void {
  const cw = Math.max(0.17, w * closed), x0 = o.from === 'r' ? w - cw : 0, n = Math.max(3, Math.round(cw / 0.12)); if (o.rail !== false) { k.rod([-0.07, 0.03, 0], [w + 0.07, 0.03, 0], 0.012, G.brass, 8); for (const e of [-0.08, w + 0.08]) k.add(new THREE.SphereGeometry(0.022, 10, 7), G.brass, e, 0.03, 0); }
  for (let q = 0; q <= n; q++) k.many('ring', (b) => b.add(new THREE.TorusGeometry(0.017, 0.0036, 3, 7).rotateY(Math.PI / 2), G.brass), x0 + (cw * q) / n, 0.026, 0);
  if (o.tie) { const y = -h * 0.58; k.box(x0 - 0.012, y - 0.03, -0.055, x0 + cw + 0.012, y + 0.015, 0.06, { ...G.velvetRust, c: CLOTHS[(o.hem ?? i + 2) % CLOTHS.length]!.map((v) => v * 0.7) as unknown as Rgb }, 0.014); }
  hang(k, (q) => q.at(x0, 0.005, 0, 0, () => drape(q, cw, h, Math.max(2, (cw * 5.2) / Math.max(0.42, closed)), Math.min(0.062, 0.03 + 0.012 / Math.max(closed, 0.2)), cloth(i, o.lit ?? 0.5), { seed: o.seed ?? 1, ...(o.hem !== undefined ? { hem: cloth(o.hem, (o.lit ?? 0.5) * 0.7) } : {}) })));
}
/** Things pegged to a line of length l along x: the line hangs `sag`. */
export function washing(k: Citadel, l: number, sag: number, seed: number): void {
  const r = rng(seed * 97 + 5), at = (t: number): number => -sag * 4 * t * (1 - t); for (let i = 0; i < 12; i++) k.rod([(l * i) / 12, at(i / 12), 0], [(l * (i + 1)) / 12, at((i + 1) / 12), 0], 0.005, S.sacking, 4);
  const C: readonly Rgb[] = [[0.7, 0.64, 0.52], [0.62, 0.5, 0.33], [0.42, 0.13, 0.07], [0.16, 0.25, 0.2], [0.55, 0.34, 0.27], [0.24, 0.3, 0.36], [0.68, 0.6, 0.44]]; let x = 0.25;
  while (x < l - 0.6) {
    const kind = Math.floor(r() * 4), w = [0.62, 0.95, 0.42, 0.36][kind]!, h = [0.68, 0.98, 0.72, 0.9][kind]!, c = C[Math.floor(r() * C.length)]!, y0 = at(x / l), y1 = at((x + w) / l), s = r() * 9; if (x + w > l - 0.2) break; const X = x; hang(k, (q) => q.add(garb(kind, w, h, s), { c, r: 0.95, m: 0, p: 7 }, X, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, w), 'keep'));
    for (const e of [0.06, w - 0.06]) k.box(x + e - 0.006, at((x + e) / l) - 0.035, -0.009, x + e + 0.006, at((x + e) / l) + 0.03, 0.009, G.oakS, 0.002); x += w + 0.08 + 0.25 * r();
  }
}
/** Shirt, sheet, towel, trousers: a grid cut to shape, v in metres under the line. */
function garb(kind: number, w: number, h: number, seed: number): THREE.BufferGeometry {
  const nx = kind === 1 ? 10 : 8, ny = 8, pos: number[] = [], uv: number[] = [], id: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; let a = 0, b = w; if (kind === 0) { const sleeve = v < 0.36 ? 1 : 0; a = sleeve ? 0.02 : w * 0.21; b = w - a; } const x = a + (b - a) * u, y = -v * h - (kind === 0 && v < 0.36 ? Math.abs(u - 0.5) * 0.22 : 0); pos.push(x, y, 0.05 * v * Math.sin(u * 7 + seed + v * 1.4) + 0.018 * Math.sin(u * 17 + seed)); uv.push(x, v * h); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (kind === 3 && j > 2 && i === nx / 2 - 1) continue; const a = j * (nx + 1) + i; id.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); return g;
}

// ---- stone -------------------------------------------------------------------------------------------------------------------------------------------
export interface Gap { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** Cuts of [a, b]: at the given places, and never further apart than `step`. */
const cuts = (a: number, b: number, at: readonly number[], step: number): number[] => { const m = [...new Set([a, b, ...at.filter((v) => v > a + 0.01 && v < b - 0.01)])].sort((p, q) => p - q), out: number[] = []; for (let i = 0; i + 1 < m.length; i++) { const n = Math.max(1, Math.ceil((m[i + 1]! - m[i]!) / step)); for (let q = 0; q < n; q++) out.push(m[i]! + ((m[i + 1]! - m[i]!) * q) / n); } out.push(b); return out; };
/** Front of stone from (x0, y0) to (x1, y1) on z = 0, hacked by hand: it wanders by up to `deep`, but runs true round its openings. `top(x)` cuts it off lower. Cells are small, because the lanterns are baked into their corners. */
export function face(k: Citadel, x0: number, x1: number, y0: number, y1: number, s: Surf, gaps: readonly Gap[] = [], o: { deep?: number; step?: number; top?: (x: number) => number; hold?: number } = {}): void {
  const step = o.step ?? 0.36, X = cuts(x0, x1, gaps.flatMap((g) => [g.x0, g.x1, g.x0 - 0.14, g.x1 + 0.14]), step), Y = cuts(y0, y1, gaps.flatMap((g) => [g.y0, g.y1, g.y1 + 0.14]), step), deep = o.deep ?? 0.07, pos: number[] = [], uv: number[] = [], id: number[] = [], nx = X.length, o0 = k.world(0, 0, 0), off = (o0[0] * 1.7 + o0[1] * 2.3 + o0[2] * 1.1) % 50;
  for (const y of Y) for (const x of X) { const top = o.top ? o.top(x) : y1, yy = y0 + ((y - y0) * (top - y0)) / (y1 - y0), w = k.world(x, yy, 0), a = noise3(w[0] * 0.5 + 3, w[1] * 0.5, w[2] * 0.5), b = noise3(w[0] * 1.5, w[1] * 1.5 + 7, w[2] * 1.5), c = noise3(w[0] * 3.7, w[1] * 3.7, w[2] * 3.7 + 5); let free = 1; for (const g of gaps) free = Math.min(free, Math.max(0, Math.min(1, (Math.hypot(Math.max(g.x0 - x, 0, x - g.x1), Math.max(g.y0 - yy, 0, yy - g.y1)) - 0.02) / 0.3))); pos.push(x, yy, deep * free * (1.1 * (a - 0.5) + 0.7 * (b - 0.5) + 0.3 * (c - 0.5))); uv.push(x + off, yy); }
  for (let j = 0; j + 1 < Y.length; j++) for (let i = 0; i + 1 < nx; i++) { const mx = (X[i]! + X[i + 1]!) / 2, my = (Y[j]! + Y[j + 1]!) / 2; if (gaps.some((g) => mx > g.x0 && mx < g.x1 && my > g.y0 && my < g.y1)) continue; const a = j * nx + i; id.push(a, a + 1, a + nx + 1, a, a + nx + 1, a + nx); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
/** Rib of living rock left standing between two homes: from the lane to the top, bulging out by up to `out`. */
export function rib(k: Citadel, x: number, w: number, h: number, out: number, seed: number): void {
  const nx = 7, ny = Math.max(5, Math.round(h / 0.42)), pos: number[] = [], uv: number[] = [], id: number[] = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, y = h * v, a = noise3(seed * 3.1 + u * 2.2, y * 0.8, seed), b = noise3(seed + u * 5, y * 2.1, 4), c = noise3(seed * 7 + u * 9, y * 4.4, 9), ww = w * (0.75 + 0.6 * noise3(seed, y * 0.7, 2)); pos.push(x + (u - 0.5) * ww + 0.22 * (noise3(seed * 2, y * 0.6, 8) - 0.5), y, Math.sin(Math.PI * u) ** 0.65 * out * (0.35 + 0.75 * a + 0.4 * (b - 0.5) + 0.25 * (c - 0.5)) - 0.03); uv.push(u * w * 1.6 + seed, y); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; id.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); k.add(g, RAW, 0, 0, 0, 0, 0, 0, 'keep');
}
/** Paved ground in world metres, in small cells; `keep(x, z)` false leaves a cell out. */
export function paving(k: Citadel, x0: number, x1: number, z0: number, z1: number, y: number, o: { s?: Surf; step?: number; keep?: (x: number, z: number) => boolean; at?: readonly number[]; atZ?: readonly number[] } = {}): void {
  const X = cuts(x0, x1, o.at ?? [], o.step ?? 0.5), Z = cuts(z0, z1, o.atZ ?? [], o.step ?? 0.5), pos: number[] = [], uv: number[] = [], nor: number[] = [], id: number[] = [], n = X.length; for (const z of Z) for (const x of X) { pos.push(x, y, z); uv.push(x, z); nor.push(0, 1, 0); }
  for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < n; i++) { if (o.keep && !o.keep((X[i]! + X[i + 1]!) / 2, (Z[j]! + Z[j + 1]!) / 2)) continue; const a = j * n + i; id.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); k.add(g, o.s ?? PAVED, 0, 0, 0, 0, 0, 0, 'keep');
}
/** Bar of dressed stone in short lengths (so that lanterns can light it unevenly), eased edges. */
export function course(k: Citadel, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, s: Surf = DRESSED, len = 0.62): void { const n = Math.max(1, Math.round((x1 - x0) / len)); for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n, j = 0.006 * Math.sin(i * 7.3 + x0); k.box(a + 0.002, y0, z0, b - 0.002, y1 + j, z1 + j, s, 0.016); } }
/** Lump of rock under a terrace's edge, where nobody could be bothered to cut it straight: w wide, hanging `down` below y, standing out by `out`. Green falls from it. */
export function brow(k: Citadel, x: number, y: number, w: number, down: number, out: number, seed: number): void {
  const nx = Math.max(6, Math.round(w / 0.3)), ny = 7, pos: number[] = [], uv: number[] = [], id: number[] = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, a = noise3(seed * 3.3 + u * w * 0.8, v * 1.6, seed), b = noise3(seed + u * w * 2.1, v * 3.4, 5), c = noise3(seed + u * w * 4.6, v * 7, 2), e = Math.sin(Math.PI * u) ** 0.55; pos.push(x + (u - 0.5) * w, y + 0.12 - (down * (0.7 + 0.6 * noise3(seed + u * w * 0.9, 3, 1)) + 0.12) * v, e * out * Math.sin(Math.PI * (0.32 + 0.68 * v)) * (0.45 + 0.7 * a + 0.35 * (b - 0.5) + 0.22 * (c - 0.5)) - 0.05); uv.push(u * w * 1.2 + seed, v * down * 1.3); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; id.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); k.add(g, RAW, 0, 0, 0, 0, 0, 0, 'keep');
  for (let i = 0; i < Math.round(w * 1.1); i++) if (Math.sin(seed * 3 + i * 2.7) > -0.2) bush(k, x + (((i + 0.5) / Math.round(w * 1.1)) - 0.5) * w * 0.86, y + 0.02, out * 0.62, 0.85 + 0.5 * Math.abs(Math.sin(i * 1.9 + seed)), 2, 0.3 * Math.sin(i + seed)); }
/** Edge of a terrace over the front below: a low wall with a coping, an iron rail over it. z = 0 is the plane of the front below; the wall stands back on the lane. `gaps`: where a stair comes up. */
export function parapet(k: Citadel, x0: number, x1: number, y: number, o: { rail?: boolean; h?: number; s?: Surf } = {}): void {
  // no two stretches alike: rock left standing, limewashed wall, or a kerb with rods and boxes of flowers
  const n = Math.max(1, Math.round((x1 - x0) / 4.6)), q0 = k.world(x0, y, 0), sd = Math.abs(q0[0] * 3.1 + q0[1] * 7.7 + q0[2] * 1.3); face(k, x0, x1, y - 0.32, y + 0.06, o.s ?? RAW, [], { deep: 0.13, step: 0.42 });
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n, m = (a + b) / 2, l = b - a, kind = o.rail === false ? 0 : Math.floor(Math.abs(Math.sin(sd + i * 4.7)) * 3.4), h = kind === 2 ? 0.16 : (o.h ?? 0.54) + 0.1 * Math.sin(sd + i * 2.1), s = o.s ?? (kind === 1 ? WASHES[Math.floor(sd + i * 3) % WASHES.length]! : RAW), top = y + 1.04;
    face(k, a, b, y + 0.04, y + h, s, [], { deep: 0.07, step: 0.4 }); k.at(m, 0, -0.24, Math.PI, () => face(k, -l / 2, l / 2, y, y + h, s, [], { deep: 0.03, step: 0.5 })); course(k, a - 0.02, b + 0.02, y + h - 0.01, y + h + 0.07, -0.285, 0.05, DRESSED, 0.74); if (o.rail === false) continue;
    for (const x of [a + 0.03, m, b - 0.03]) k.rod([x, y + h, -0.12], [x, top, -0.12], 0.012, G.iron, 5); k.rod([a, top, -0.12], [b, top, -0.12], 0.014, G.iron, 6);
    if (kind === 2) { const c = Math.round(l / 0.15); for (let q = 0; q < c; q++) k.rod([a + (l * (q + 0.5)) / c, y + h, -0.12], [a + (l * (q + 0.5)) / c, top, -0.12], 0.0065, G.iron, 4); k.at(m - l * 0.22, y + 0.92, 0, 0, () => flowerBox(k, 0, 0, 1.1, i + Math.floor(sd) % 9)); k.at(m + l * 0.25, y + 0.92, 0, 0, () => flowerBox(k, 0, 0, 0.9, i + 2 + Math.floor(sd) % 9)); }
    else if (Math.sin(sd * 2 + i * 3.3) > -0.35) brow(k, m + 0.6 * Math.sin(sd + i), y + 0.05, l * (0.45 + 0.3 * Math.abs(Math.sin(sd + i * 1.9))), 0.95, 0.62, Math.floor(sd * 7) % 40 + i);
  }
}

// ---- openings ---------------------------------------------------------------------------------------------------------------------------------------
/** Lit pane w x h on z = 0, its foot at y over the home's floor: a room behind it. `seed` picks the room, `x` where in it one looks. */
export function pane(k: Citadel, w: number, h: number, x: number, y: number, z: number, seed: number, warm: Rgb, from = y): void { const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv'), p = g.getAttribute('position'), off = 0.5 * Math.sin(seed * 2.3); for (let i = 0; i < 4; i++) uv.setXY(i, 8 * seed + off + p.getX(i), from + h / 2 + p.getY(i)); k.add(g, { c: warm, r: 0.1, m: 0, p: CAVE.room }, x, y + h / 2, z, 0, 0, 0, 'keep'); }
/** Reveal and stone surround of an opening; the hole in the front must be w x h over `y`. `flat`: a lintel in place of the arch. */
export function surround(k: Citadel, w: number, h: number, depth: number, wall: Surf, o: { flat?: boolean; trim?: Surf; tw?: number; td?: number; lining?: Surf } = {}): void {
  const trim = o.trim ?? DRESSED, lin = o.lining ?? tint(wall, 0.8); if (!o.flat) { archway(k, w, h, depth, { spring: h - Math.min(w / 2, 0.34), wall, lining: lin, trim, trimW: o.tw ?? 0.13, trimD: o.td ?? 0.04, seg: 12 }); return; }
  patch(k, 3, 1, (u, v) => { const i = Math.round(u * 3), q = ([[-w / 2, 0], [-w / 2, h], [w / 2, h], [w / 2, 0]] as const)[i]!; return [q[0], q[1], -depth * v]; }, lin, (u, v) => [u * 3, v * depth]); const t = o.tw ?? 0.13, d = o.td ?? 0.04; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box(s * (w / 2 - 0.003), (h * i) / 4 + 0.003, -0.02, s * (w / 2 + t + (i % 2 ? 0.05 : 0)), (h * (i + 1)) / 4, d, trim, 0.012); course(k, -w / 2 - t - 0.09, w / 2 + t + 0.09, h, h + 0.2, -0.02, d + 0.015, trim, 0.45);
}
/** Outline of an opening w x h with the arch `surround` gives it, inset by `e`. */
export const outline = (w: number, h: number, flat: boolean, e = 0): P2[] => { const a = w / 2 - e, r = Math.min(w / 2, 0.34); if (flat) return [[-a, 0], [a, 0], [a, h - e], [-a, h - e]]; const p: P2[] = [[-a, 0], [a, 0]]; for (let i = 0; i <= 12; i++) { const t = (Math.PI * i) / 12; p.push([a * Math.cos(t), h - r + (r - e) * Math.sin(t)]); } return p; };
/** Four-sided lantern with old amber glass, hanging from the origin: the town's own. */
export function lamp(k: Citadel, s = 1): void {
  k.many(`lamp${s}`, (b) => { const four = (p: readonly P2[]): THREE.BufferGeometry => { const g = new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x * s, y * s)), 4).rotateY(Math.PI / 4).toNonIndexed(); g.computeVertexNormals(); return g; };
    b.add(four([[0.012, 0], [0.012, -0.05], [0.05, -0.075], [0.135, -0.12], [0.128, -0.132], [0.1, -0.132]]), G.iron); b.add(four([[0.066, -0.332], [0.1, -0.134]]), { c: [1, 0.44, 0.13], r: 0.2, m: 0, e: 1.5, p: 68 }); b.add(four([[0.02, -0.375], [0.07, -0.35], [0.08, -0.338], [0.07, -0.33]]), G.iron);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), n = Math.sin(a); b.add(rod([0.104 * n * s, -0.13 * s, 0.104 * c * s], [0.07 * n * s, -0.335 * s, 0.07 * c * s], 0.007 * s, 4), G.iron); } }, 0, 0, 0);
}
/** Iron lantern on a bracket out of the wall, its light noted. */
export function wallLantern(k: Citadel, x: number, y: number, power = 6, s = 1): void {
  k.at(x, y, 0, 0, () => { k.box(-0.022, -0.2, -0.01, 0.022, 0.1, 0.014, G.iron, 0.004); k.pipe([[0, -0.14, 0.01], [0, 0.0, 0.1], [0, 0.07, 0.27]], 0.009, G.iron, 0.09, 5); k.at(0, 0.06, 0.27, 0.78, () => lamp(k, s)); spark(k, 0, -0.18 * s, 0.34, power, 5.5); });
}
export const lampGlow: Rgb = LAMP;

// ---- growing things ---------------------------------------------------------------------------------------------------------------------------------
const leaf = (l: number, w: number): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w, 0.3 * w, l * 0.34, 0, -0.14 * l, l, 0, 0, 0, 0, -0.14 * l, l, -w, 0.3 * w, l * 0.34], 3)); g.computeVertexNormals(); return g; };
const GREENS: readonly Rgb[] = [[0.1, 0.165, 0.032], [0.07, 0.13, 0.042], [0.145, 0.17, 0.045], [0.115, 0.15, 0.07]];
/** Clump of leaves about 1 m wide and high at scale 1. kind 0 bush, 1 grey-green herbs, 2 trailing. */
export function bush(k: Citadel, x: number, y: number, z: number, s: number, kind: 0 | 1 | 2, ry: number, tone = 1): void {
  k.many(`bush${kind}`, (b: Bag) => { const r = rng(31 + kind * 7), n = kind === 2 ? 96 : kind === 1 ? 54 : 120; for (let i = 0; i < n; i++) { const a = r() * 6.283, q = Math.sqrt(r()), v = 0.6 + 0.8 * r(), c = GREENS[(i + kind) % GREENS.length]!; const [px, py, pz, rx, l, w] = kind === 2 ? [q * 0.5 * Math.cos(a), 0.1 - 1.15 * r() ** 1.3 * (0.55 + 0.45 * Math.cos(a * 3)), 0.06 + 0.16 * r(), 0.8 + 0.9 * r(), 0.115, 0.034] : kind === 1 ? [q * 0.34 * Math.cos(a), 0.05 + 0.1 * r(), q * 0.34 * Math.sin(a), -1.1 + 0.5 * r(), 0.56, 0.02] : [q * 0.42 * Math.cos(a), 0.12 + 0.72 * r() * (1 - 0.5 * q), q * 0.42 * Math.sin(a), -0.9 + 1.4 * r(), 0.15, 0.044]; b.add(leaf(l * (0.7 + 0.6 * r()), w), { c: [c[0] * v, c[1] * v, c[2] * v], r: 0.55, m: 0, p: 16 }, T(px!, py!, pz!, kind === 2 ? (r() - 0.5) * 2.4 : a, rx!)); } }, x, y, z, ry, [tone, tone, tone], 0, 0, [s, s, s]);
}
export function flowers(k: Citadel, x0: number, x1: number, y: number, z: number, n: number, seed: number, c?: Rgb): void { const r = rng(Math.round(seed * 13) + 3), C: readonly Rgb[] = [[0.62, 0.07, 0.04], [0.7, 0.52, 0.34], [0.66, 0.3, 0.05], [0.5, 0.12, 0.2]]; for (let i = 0; i < n; i++) k.many('flower', (b) => { for (let q = 0; q < 5; q++) b.add(leaf(0.034, 0.015), { c: [1, 1, 1], r: 0.8, m: 0, p: 7 }, T(0, 0, 0, q * 1.257, -0.35)); }, x0 + (x1 - x0) * r(), y + 0.13 * r(), z + 0.14 * (r() - 0.5), r() * 6, c ?? C[Math.floor(r() * 4)]!, 0.6 * (r() - 0.3), 0, [1, 1, 1]); }
/** Clay pot with something in it. */
export function potted(k: Citadel, x: number, y: number, z: number, s: number, kind: 0 | 1 | 2, seed: number): void { k.many('pot', (b) => b.add(new THREE.LatheGeometry([[0.0, 0], [0.13, 0], [0.17, 0.26], [0.2, 0.27], [0.205, 0.33], [0.175, 0.335], [0.16, 0.28], [0, 0.27]].map(([a, c]) => new THREE.Vector2(a, c)), 14), S.clay), x, y, z, seed, [0.9 + 0.3 * Math.sin(seed), 0.95, 0.9], 0, 0, [s, s, s]); bush(k, x, y + 0.26 * s, z, s * 0.85, kind, seed * 1.7); if (kind === 0) flowers(k, x - 0.2 * s, x + 0.2 * s, y + 0.75 * s, z, 7, seed); }
/** Box of flowers on two irons, its back on z = 0. */
export function flowerBox(k: Citadel, x: number, y: number, w: number, seed: number): void { k.box(x - w / 2, y - 0.2, 0.02, x + w / 2, y, 0.22, seed % 2 < 1 ? G.oak : S.clay, 0.008); k.box(x - w / 2 + 0.02, y - 0.02, 0.04, x + w / 2 - 0.02, y + 0.004, 0.2, S.soil, 0.002); const n = Math.max(2, Math.round(w / 0.34)); for (let i = 0; i < n; i++) { const a = x - w / 2 + (w * (i + 0.5)) / n; bush(k, a, y - 0.03, 0.12, 0.42 + 0.12 * Math.sin(seed + i * 3), 0, seed + i * 2); if ((i + Math.round(seed)) % 2) bush(k, a, y + 0.0, 0.14, 0.5, 2, 0); } flowers(k, x - w / 2 + 0.05, x + w / 2 - 0.05, y + 0.2, 0.14, Math.round(w * 11), seed); }
export { rod };
export type { V };
