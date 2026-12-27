import * as THREE from 'three';
import { T, turn, type Bag, type Surf } from '../bag';
import type { Citadel } from '../citadel/kit';
import { text, wear } from '../print';
import type { Draw, P3 } from '../rooms/kit';
import { lineOf, type LineId } from './figures';
import { BOARD_WOOD, FIBRE, GALV, INK, KRAFT, PAPER_SACK } from './finish';
import type { Pallet } from './plan';

/** What is on the pallets: 0.8 m wide, 1.2 m deep, front at +z, 1.27 m high with its pallet. What can be seen from an aisle is modelled piece by piece, the heart of a stack is one block. */
const BASE = 0.14, D = 1.18;
const cube = (b: Bag, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Surf, ry = 0): void => { b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), s, T((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, ry)); };
/** A full sack lying down: squarish, fat in the middle, dented where the next one leans on it. */
function pillow(w: number, h: number, d: number, seed: number, fine = true): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, fine ? 10 : 6, fine ? 6 : 4), p = g.getAttribute('position'), e = (v: number, q: number): number => Math.sign(v) * Math.abs(v) ** q;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.035 * Math.sin(x * 5 + z * 7 + seed) * (1 - y * y); p.setXYZ(i, (e(x, 0.42) * w * k) / 2, (e(y, 0.62) * h) / 2 + h / 2, (e(z, 0.42) * d * k) / 2); } g.computeVertexNormals(); return g;
}
const sacks = (s: Surf) => (b: Bag): void => {
  const n = 6, h = 1.1 / n; cube(b, -0.35, BASE + 0.01, -D / 2 + 0.04, 0.35, BASE + 1.06, D / 2 - 0.12, { ...s, c: [s.c[0] * 0.6, s.c[1] * 0.6, s.c[2] * 0.6] });
  for (let i = 0; i < n; i++) { const y = BASE + i * h, j = 0.012 * Math.sin(i * 5); if (i % 2) b.add(pillow(0.8, h * 1.12, 0.42, i), s, T(j, y, D / 2 - 0.21)); else for (const q of [-1, 1]) b.add(pillow(0.405, h * 1.12, 0.62, i + q), s, T(q * 0.2 + j, y, D / 2 - 0.31)); }
  for (const q of [-1, 1]) for (const y of [1, 3, 5]) b.add(pillow(0.24, h * 1.1, 0.72, q * y, false), s, T(q * 0.28, BASE + y * h, -0.2)); b.add(pillow(0.8, h * 1.1, 0.6, 9, false), s, T(0, BASE + 5 * h, -0.26));
};
/** Six courses as rounded bars: a sack's end is a hand high from there. */
const sacksFar = (s: Surf) => (b: Bag): void => {
  const n = 6, h = 1.1 / n, bar = (w: number, d: number): THREE.BufferGeometry => { const g = new THREE.SphereGeometry(1, 6, 4).toNonIndexed(), p = g.getAttribute('position'), e = (v: number, q: number): number => Math.sign(v) * Math.abs(v) ** q; for (let i = 0; i < p.count; i++) p.setXYZ(i, (e(p.getX(i), 0.4) * w) / 2, (e(p.getY(i), 0.6) * h * 1.12) / 2 + h / 2, (e(p.getZ(i), 0.4) * d) / 2); const nor = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3((p.getX(i) / w) ** 5 * 40, ((p.getY(i) - h / 2) / h) * 1.8, (p.getZ(i) / d) ** 3 * 9 + 0.05).normalize(); nor.set([v.x, v.y, v.z], i * 3); } g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return g; };
  cube(b, -0.37, BASE + 0.01, -D / 2 + 0.02, 0.37, BASE + 1.05, D / 2 - 0.14, { ...s, c: [s.c[0] * 0.75, s.c[1] * 0.75, s.c[2] * 0.75] }); for (let i = 0; i < n; i++) { const y = BASE + i * h; if (i % 2) b.add(bar(0.8, 0.42), s, T(0, y, D / 2 - 0.21)); else for (const q of [-1, 1]) b.add(bar(0.405, 0.42), s, T(q * 0.2, y, D / 2 - 0.21)); }
};
const block = (s: Surf, front = D / 2 - 0.012, top = 1.085) => (b: Bag): void => cube(b, -0.39, BASE, -D / 2, 0.39, BASE + top, front, s);
const cartons = (nx: number, ny: number, s: Surf) => (b: Bag): void => {
  const w = 0.79 / nx, h = 1.1 / ny, d = 0.4; cube(b, -0.375, BASE, -D / 2, 0.375, BASE + 1.085, D / 2 - d - 0.004, s);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = -0.395 + w * i, a = Math.sin(i * 12.9 + j * 7.7); cube(b, x + 0.003, BASE + h * j + 0.002, D / 2 - d + 0.012 * a, x + w - 0.003, BASE + h * (j + 1) - 0.002, D / 2 - 0.012 + 0.012 * a, { ...s, c: [s.c[0] * (0.96 + 0.07 * a), s.c[1] * (0.95 + 0.07 * a), s.c[2] * (0.94 + 0.07 * a)] }, 0.012 * a); }
};
const drums = (s: Surf, hoop: Surf) => (b: Bag): void => {
  const r = 0.193, H = 0.53, seg = 14; for (const y of [0, 1]) { cube(b, -0.38, BASE + y * 0.55 - 0.012, -D / 2, 0.38, BASE + y * 0.55, D / 2 - 0.02, BOARD_WOOD); for (const x of [-1, 1]) for (let q = 0; q < 3; q++) {
    const m = T(x * 0.198, BASE + y * 0.55, D / 2 - 0.2 - q * 0.39, x + q); if (q) { b.add(new THREE.CylinderGeometry(r, r, H, 9, 1, y === 0).translate(0, H / 2, 0), s, m); continue; }
    b.add(turn([[r, 0.02], [r, H - 0.02]], seg), s, m); b.add(turn([[r - 0.02, 0], [r + 0.007, 0.002], [r + 0.007, 0.03], [r, 0.034]], seg), hoop, m); b.add(turn([[r, H - 0.045], [r + 0.008, H - 0.04], [r + 0.008, H - 0.006], [r - 0.012, H], [r - 0.02, H - 0.012], [0, H - 0.012]], seg), hoop, m); } }
};
const drumsFar = (s: Surf, hoop: Surf) => (b: Bag): void => { cube(b, -0.36, BASE, -D / 2, 0.36, BASE + 1.0, D / 2 - 0.3, { ...s, c: [s.c[0] * 0.3, s.c[1] * 0.3, s.c[2] * 0.3] }); for (const y of [0, 1]) for (const x of [-1, 1]) { b.add(new THREE.CylinderGeometry(0.195, 0.195, 0.5, 10, 1, true).translate(0, 0.25, 0), s, T(x * 0.198, BASE + y * 0.55, D / 2 - 0.2)); b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.035, 10).translate(0, 0.515, 0), hoop, T(x * 0.198, BASE + y * 0.55, D / 2 - 0.2)); } };
const tins = (b: Bag): void => { const s: Surf = { c: [0.62, 0.6, 0.55], r: 0.32, m: 0.75, p: 3 }, w = 0.262, h = 0.36; cube(b, -0.375, BASE, -D / 2, 0.375, BASE + 1.08, D / 2 - 0.27, s); for (let j = 0; j < 3; j++) { for (let i = 0; i < 3; i++) { const x = -0.393 + w * i; cube(b, x + 0.004, BASE + h * j, D / 2 - 0.264, x + w - 0.004, BASE + h * (j + 1) - 0.014, D / 2 - 0.006, s); b.add(turn([[0.05, 0], [0.05, 0.01], [0, 0.011]], 10), GALV, T(x + w / 2, BASE + h * (j + 1) - 0.014, D / 2 - 0.13)); } cube(b, -0.39, BASE + h * (j + 1) - 0.014, -D / 2, 0.39, BASE + h * (j + 1) - 0.008, D / 2 - 0.03, KRAFT); } };
const crates = (b: Bag): void => {
  const w = BOARD_WOOD, h = 0.36; for (let j = 0; j < 3; j++) { const y = BASE + h * j; cube(b, -0.375, y + 0.02, -D / 2 + 0.02, 0.375, y + h - 0.045, D / 2 - 0.022, { ...w, c: [0.075, 0.045, 0.024] }); for (let i = 0; i < 3; i++) { const a = 0.86 + 0.24 * Math.abs(Math.sin(i * 5 + j * 3)), s: Surf = { ...w, c: [w.c[0] * a, w.c[1] * a, w.c[2] * a] }, y0 = y + 0.012 + i * 0.111; cube(b, -0.395, y0, D / 2 - 0.02, 0.395, y0 + 0.096, D / 2 - 0.004, s); for (const q of [-1, 1]) cube(b, q * 0.393 - 0.007, y0, -D / 2, q * 0.393 + 0.007, y0 + 0.096, D / 2 - 0.02, s); }
    for (const q of [-1, 1]) cube(b, q * 0.35 - 0.03, y + 0.004, D / 2 - 0.004, q * 0.35 + 0.03, y + h - 0.012, D / 2 + 0.01, w); }
  cube(b, -0.39, BASE + 1.05, -D / 2 + 0.01, 0.39, BASE + 1.066, D / 2 - 0.02, w);
};
const cratesFar = (b: Bag): void => { const w = BOARD_WOOD; cube(b, -0.375, BASE + 0.02, -D / 2 + 0.02, 0.375, BASE + 1.04, D / 2 - 0.024, { ...w, c: [0.09, 0.055, 0.03] }); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const y0 = BASE + 0.36 * j + 0.012 + i * 0.111; cube(b, -0.395, y0, D / 2 - 0.022, 0.395, y0 + 0.096, D / 2 - 0.004, w); } };
const OLIVE: Surf = { c: [0.17, 0.2, 0.07], r: 0.36, m: 0, p: 4 };
const chests = (b: Bag): void => {
  const w: Surf = { c: [0.5, 0.335, 0.18], r: 0.7, m: 0, p: 17 }, h = 0.53, e = 0.016; cube(b, -0.38, BASE, -D / 2, 0.38, BASE + 1.05, D / 2 - 0.4, w);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x0 = -0.394 + i * 0.398, x1 = x0 + 0.39, y0 = BASE + h * j + 0.002, y1 = y0 + h - 0.008, z = D / 2 - 0.012; cube(b, x0, y0, D / 2 - 0.398, x1, y1, z, w); for (const x of [x0 + e, x1 - e]) cube(b, x - e, y0, z - 0.02, x + e, y1, z + 0.003, GALV); for (const y of [y0 + e, y1 - e]) cube(b, x0, y - e, z - 0.02, x1, y + e, z + 0.003, GALV); }
};
interface Kind { readonly name: string; readonly make: (b: Bag) => void; /** the same from ten metres off */ readonly far: (b: Bag) => void; /** where words go on its front: middle x, y, z, and their size */ readonly words: ReadonlyArray<readonly [number, number, number]>; readonly w: number; readonly h: number; readonly draw: (id: LineId) => Draw }
const cloth = (c: P3): Surf => ({ c, r: 0.94, m: 0, p: 7 }), LAYER = 1.1 / 6;
/** Words straight on board, cloth or wood: the maker's stamp. */
const stamp = (big: string, small: string, colour: string, seed: number, box = false): Draw => (g, w, h) => { if (box) { g.strokeStyle = colour; g.lineWidth = h * 0.035; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9); } text(g, big, w / 2, h * 0.36, h * 0.42, colour, { weight: 700, spacing: 0.1, max: w * 0.84 }); text(g, small, w / 2, h * 0.74, h * 0.19, colour, { weight: 600, spacing: 0.06, max: w * 0.84 }); wear(g, w, h, 0.55, seed); };
const grid = (nx: number, ny: number, h: number, z: number, y = 0): Array<readonly [number, number, number]> => Array.from({ length: nx * ny }, (_, i) => [((i % nx) - (nx - 1) / 2) * (0.79 / nx), BASE + h * (Math.floor(i / nx) + 0.5) + y, z] as const), LOW = [1, 3, 5].map((i) => [0, BASE + (i + 0.56) * LAYER, D / 2 + 0.004] as const);
const jam: Surf = { ...KRAFT, c: [0.56, 0.42, 0.27] };
const paperLabel = (id: LineId, head: string, sub: string): Draw => (g, w, h) => { const l = lineOf(id); g.fillStyle = '#eadfbe'; g.fillRect(0, 0, w, h); g.fillStyle = l.ink; g.fillRect(0, 0, w, h * 0.3); g.fillRect(0, h * 0.92, w, h * 0.08); text(g, head, w / 2, h * 0.5, h * 0.24, INK, { weight: 700, max: w * 0.86, spacing: 0.06 }); text(g, sub, w / 2, h * 0.76, h * 0.13, INK, { weight: 500, max: w * 0.86 }); g.fillStyle = '#eadfbe'; g.beginPath(); g.arc(w / 2, h * 0.15, h * 0.09, 0, 7); g.fill(); };
export const KINDS: Readonly<Record<LineId, Kind>> = {
  wheat: { name: 'sackPaper', make: sacks(PAPER_SACK), far: sacksFar(PAPER_SACK), words: LOW, w: 0.5, h: 0.12, draw: () => stamp('STRONG WHITE FLOUR', '25 kg   PACKED DRY', '#6d3f12', 3) },
  rice: { name: 'sackCloth', make: sacks(cloth([0.62, 0.55, 0.42])), far: sacksFar(cloth([0.62, 0.55, 0.42])), words: LOW, w: 0.46, h: 0.12, draw: () => stamp('RICE', 'LONG GRAIN   25 kg', '#2f5272', 5) },
  pulses: { name: 'sackJute', make: sacks(cloth([0.4, 0.29, 0.155])), far: sacksFar(cloth([0.4, 0.29, 0.155])), words: LOW, w: 0.46, h: 0.12, draw: () => stamp('BEANS', 'LENTILS   PEAS   25 kg', '#27491f', 7) },
  oats: { name: 'drumFibre', make: drums(FIBRE, GALV), far: drumsFar(FIBRE, GALV), words: grid(2, 2, 0.55, D / 2 + 0.003, -0.01), w: 0.17, h: 0.2, draw: (id) => paperLabel(id, 'OATS', 'ROLLED  30 kg') },
  pasta: { name: 'carton6', make: cartons(2, 3, KRAFT), far: cartons(2, 3, KRAFT), words: grid(2, 3, 1.1 / 3, D / 2 + 0.006), w: 0.3, h: 0.17, draw: () => stamp('BISCUIT', 'SHIP\u2019S PATTERN   48 x 250 g', '#5a2a10', 11, true) },
  sugar: { name: 'carton12', make: cartons(3, 4, jam), far: cartons(3, 4, jam), words: grid(3, 4, 0.275, D / 2 + 0.006), w: 0.2, h: 0.13, draw: () => stamp('SUGAR', 'HONEY   JAM', '#8c2f2c', 13) },
  oil: { name: 'drumSteel', make: drums(OLIVE, GALV), far: drumsFar(OLIVE, GALV), words: grid(2, 2, 0.55, D / 2 + 0.003, -0.01), w: 0.17, h: 0.18, draw: (id) => paperLabel(id, 'OIL', 'SUNFLOWER  50 l') },
  milk: { name: 'tinMilk', make: tins, far: block({ c: [0.5, 0.48, 0.44], r: 0.4, m: 0.6, p: 3 }, D / 2 - 0.006, 1.06), words: grid(3, 3, 0.36, D / 2 - 0.002, -0.01), w: 0.215, h: 0.25, draw: (id) => paperLabel(id, 'DRIED MILK', 'WHOLE  9 kg') },
  fruit: { name: 'crateFruit', make: crates, far: cratesFar, words: [0, 1, 2].map((i) => [0, BASE + 0.36 * i + 0.171, D / 2 - 0.001] as const), w: 0.44, h: 0.085, draw: () => stamp('APRICOTS', 'APPLES   PEARS   CARROT', '#43203a', 17) },
  salt: { name: 'chestTea', make: chests, far: block({ c: [0.5, 0.335, 0.18], r: 0.7, m: 0, p: 17 }, D / 2 - 0.012, 1.05), words: grid(2, 2, 0.53, D / 2 - 0.007), w: 0.25, h: 0.2, draw: () => stamp('TEA', 'COFFEE   SALT', '#173f3c', 19) },
};
/** The wood under it: five boards and three runners. */
const wood = (b: Bag): void => { for (const x of [-0.355, 0, 0.355]) { cube(b, x - 0.045, 0, -0.6, x + 0.045, 0.022, 0.6, BOARD_WOOD); for (const z of [-0.52, 0, 0.52]) cube(b, x - 0.045, 0.022, z - 0.07, x + 0.045, 0.108, z + 0.07, BOARD_WOOD); } cube(b, -0.4, 0.108, -0.6, 0.4, 0.13, 0.6, BOARD_WOOD); };
const h1 = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
/** The pallet itself from ten metres off. */
const woodFar = (b: Bag): void => { for (const x of [-0.355, 0, 0.355]) cube(b, x - 0.045, 0, -0.6, x + 0.045, 0.108, 0.6, BOARD_WOOD); cube(b, -0.4, 0.108, -0.6, 0.4, 0.13, 0.6, BOARD_WOOD); };
/** Set before the name of a far version (light passes it by: volume.ts leaves out what is called lit...); lod.ts deals pallets out between the two. */
export const FAR = 'litFar_';
/** One pallet and its load, in the current frame. In a rack it is made twice, for near and for far; a loose one (`own`: whose) only once. */
export function stack(k: Citadel, p: Pallet, n: number, own = '', x = p.x, y = p.y, z = p.z): void {
  const q = KINDS[p.line], a = 0.86 + 0.24 * h1(n), warm = 0.05 * (h1(n + 0.3) - 0.5), j = p.slot ? (h1(n + 0.7) - 0.5) * 0.03 : 0, t = h1(n + 0.1), tone: P3 = [0.75 + 0.4 * t, 0.75 + 0.38 * t, 0.75 + 0.35 * t], shade: P3 = [a * (1 + warm), a, a * (1 - warm)];
  k.many(`pallet${own}`, wood, x, y, z, p.ry + j, tone); k.many(`${q.name}${own}`, q.make, x, y, z, p.ry + j, shade); if (!own) { k.many(`${FAR}pallet`, woodFar, x, y, z, p.ry + j, tone); k.many(`${FAR}${q.name}`, q.far, x, y, z, p.ry + j, shade); }
  k.at(x, y, z, p.ry + j, () => { for (const [u, v, w] of q.words) k.print(q.w, q.h, 420, q.draw(p.line), u, v, w, 0, 0, 0, `goods_${p.line}`, { r: 0.8 }); });
}
/** Card in the holder under a pallet: where, what, when packed, when it is turned over. */
const card = (id: LineId, i: number): Draw => (g, w, h) => { const l = lineOf(id), y = 2035 + (i % 3), m = 1 + ((i * 5 + l.name.length) % 12); g.fillStyle = '#e9dcb8'; g.fillRect(0, 0, w, h); g.fillStyle = l.ink; g.fillRect(0, 0, w * 0.1, h); text(g, l.short, w * 0.15, h * 0.31, h * 0.44, INK, { align: 'left', weight: 700, max: w * 0.45 }); text(g, '800 kg', w * 0.94, h * 0.31, h * 0.32, INK, { align: 'right', weight: 600, max: w * 0.3 }); text(g, `PACKED ${String(m).padStart(2, '0')}.${y}   TURN ${y + 12}`, w * 0.15, h * 0.74, h * 0.25, '#8a2413', { align: 'left', weight: 600, max: w * 0.79 }); };
export function ticket(k: Citadel, id: LineId, n: number, x: number, y: number, z: number): void { const i = n % 4; k.print(0.26, 0.085, 560, card(id, i), x, y, z, 0, 0, 0, `card_${id}${i}`, { r: 0.7 }); }
