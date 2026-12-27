import * as THREE from 'three';
import { CITADEL as W } from '../../../../layoutMetro';
import { S, block, tint, type Surf } from '../bag';
import { patch, steps, type Citadel } from '../citadel/kit';
import type { Flight } from '../citadel/nav';
import { G, LAMP, MOOD } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { awning, streetBench } from '../lodge/props';
import { basket, chair, crate, lantern, mug, table } from '../rooms/props';
import { kindle, spark, strung } from './glow';
import { home, nook, nookLamp, openHome, window_ } from './homes';
import { DRESSED, PAINTS, RAW, WASHES, bush, curtain, face, flowers, lamp, outline, parapet, paving, potted, rib, surround, wallLantern, washing, type Gap } from './kit';
import { CAVE } from './patterns';
import { NOOKS, NOOK, OPEN_HOME, P, ROW, T1, T2, T3, V, mirror } from './plan';
import { SKY } from './shape';

/** The terraces: four rows of fronts a side, the lanes on their roofs, the stairs between them, and the south end where the town climbs straight up the rock. */
export type Side = 'W' | 'E' | 'S' | 'N';
/** Frame of a front: `at` is its plane (x for west and east, z for south and north). In it x runs along the front, +z looks into the cave. */
export function front(k: Citadel, s: Side, plane: number, y: number, fn: (lx: (w: number) => number) => void): void {
  if (s === 'W') k.at(plane, y, 0, Math.PI / 2, () => fn((z) => -z)); else if (s === 'E') k.at(mirror(plane), y, 0, -Math.PI / 2, () => fn((z) => z)); else if (s === 'S') k.at(0, y, plane, 0, () => fn((x) => x)); else k.at(0, y, plane, Math.PI, () => fn((x) => -x));
}
/** Homes along a stretch of front between two world coordinates, about `size` wide each. */
export function row(k: Citadel, lx: (w: number) => number, a: number, b: number, h: number, seed: number, o: { upper?: boolean; size?: number } = {}): void { const x0 = Math.min(lx(a), lx(b)), x1 = Math.max(lx(a), lx(b)), n = Math.max(1, Math.round((x1 - x0) / (o.size ?? 4.3))); let x = x0; for (let i = 0; i <= n; i++) if (n > 1 || i) { const q = i === 0 ? x0 : i === n ? x1 : x0 + ((x1 - x0) * i) / n + 0.5 * Math.sin(seed * 5 + (i - 1) * 2.3); if (i > 0 && i < n && Math.sin(seed * 9 + i * 4.1) > -0.55) rib(k, q, 0.42 + 0.3 * Math.abs(Math.sin(seed + i * 2)), h + 0.1, 0.4, seed + i); } for (let i = 0; i < n; i++) { const e = i === n - 1 ? x1 : x0 + ((x1 - x0) * (i + 1)) / n + 0.5 * Math.sin(seed * 5 + i * 2.3); home(k, x, e, h, seed + i * 1.37, { upper: !!o.upper }); x = e; } }
export const plain = (k: Citadel, lx: (w: number) => number, a: number, b: number, y0: number, y1: number, s: Surf = WASHES[5]!, gaps: readonly Gap[] = [], step = 0.45): void => face(k, Math.min(lx(a), lx(b)), Math.max(lx(a), lx(b)), y0, y1, s, gaps, { step, deep: 0.12 });
export const edge = (k: Citadel, lx: (w: number) => number, a: number, b: number, y: number, rail = true): void => parapet(k, Math.min(lx(a), lx(b)), Math.max(lx(a), lx(b)), y, { rail });
/** A wash drying over a terrace's edge: two poles in the wall and a line. */
function line(k: Citadel, lx: (w: number) => number, a: number, b: number, y: number, seed: number): void { const x0 = Math.min(lx(a), lx(b)), l = Math.abs(a - b); for (const x of [x0, x0 + l]) { k.rod([x, y + 0.5, -0.12], [x, y + 2.2, -0.12], 0.018, G.oakS, 7); k.rod([x, y + 2.12, -0.12], [x, y + 2.12, 0.34], 0.012, G.oakS, 6); } k.at(x0, y + 2.12, 0.3, 0, () => washing(k, l, 0.12, seed)); }

export interface Shop { name: string; sub: string; awn: Surf | null; what: number }
/** Workshop under the terrace: a wide arch with its room behind, a sign, an awning, goods set out. Its middle is the origin. */
function shop(k: Citadel, w: number, h: number, o: Shop, seed: number, wall: Surf): void {
  surround(k, w, h, 0.4, wall, { tw: 0.18, td: 0.05 }); const paint = PAINTS[seed % PAINTS.length]!, g = new THREE.ShapeGeometry(new THREE.Shape(outline(w, h, false).map(([a, b]) => new THREE.Vector2(a, b))), 1), uv = g.getAttribute('uv'), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) uv.setXY(i, 8 * (seed + 3) + p.getX(i), p.getY(i)); k.add(g, { c: [1.15, 1.05, 0.9], r: 0.1, m: 0, p: CAVE.room }, 0, 0, -0.39, 0, 0, 0, 'keep');
  const dw = 0.92, x0 = -w / 2, z = -0.36; k.box(x0 + dw, 0, z, w / 2, 0.78, z + 0.05, { ...paint, p: 26 }, 0.006); for (const x of [x0 + 0.03, x0 + dw, x0 + dw + (w - dw) / 2, w / 2 - 0.03]) k.box(x - 0.028, 0, z, x + 0.028, h - 0.05, z + 0.05, paint, 0.006); for (const y of [0.78, h - 0.62]) k.box(x0 + (y < 1 ? dw : 0), y - 0.03, z, w / 2, y + 0.03, z + 0.055, paint, 0.006); k.box(-w / 2 - 0.1, 0, -0.4, w / 2 + 0.1, 0.04, 0.22, DRESSED, 0.014);
  k.box(-w / 2 - 0.12, h + 0.2, 0, w / 2 + 0.12, h + 0.58, 0.06, paint, 0.008); k.print(w + 0.12, 0.32, 280, signboard(o.name, o.sub, { bg: '#3a2a1c', fg: '#ecd3a0' }), 0, h + 0.39, 0.063, 0, 0, 0, undefined, { r: 0.45 }); if (o.awn) k.at(0, h + 0.16, 0.03, 0, () => awning(k, w + 0.3, 0.95, 0.34, o.awn!)); spark(k, 0.2, 1.5, 0.4, 5.5, 5, { to: [0, -0.45, 1] }); for (const s of [-1, 1]) wallLantern(k, s * (w / 2 + 0.42), 2.2, 6.5, 1.1);
  k.at(w / 2 + 0.42, 0, 0.21, 0, () => { if (o.what === 0) { crate(k, 0, 0, 0, 0.5, 0.3, 0.32); basket(k, 0, 0.3, 0, 0.17, 0.16, S.leaf); } else if (o.what === 1) { potted(k, 0, 0, 0, 1.05, 0, seed); } else if (o.what === 2) { for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.3 - 0.02 * i, 0.018, 6, 30), S.rubber, 0.03 * i, 0.32, -0.12 + 0.05 * i, 0.1 * i); } else { k.turn([[0.17, 0], [0.2, 0.05], [0.21, 0.32], [0.17, 0.62], [0, 0.6]], G.oakS, 0, 0, 0, 18); for (const y of [0.12, 0.48]) k.turn([[0.207, y], [0.212, y + 0.02], [0.207, y + 0.04]], G.iron, 0, 0, 0, 20); potted(k, 0, 0.6, 0, 0.55, 1, seed); } });
}

/** Stair on its own mass of stone, in the frame at its foot (climbs along +x). `down`: how far its side goes down below the foot; `walls`: on which sides (z = +-w/2) there is one. */
export function stair(k: Citadel, f: Flight, down: number, walls: ReadonlyArray<1 | -1>): void {
  const [ax, c, half, a, b, y0, y1] = f, up = y1 > y0, foot = up ? a : b, dir = Math.sign(up ? b - a : a - b), lo = Math.min(y0, y1), len = Math.abs(b - a), rise = Math.abs(y1 - y0), w = 2 * half;
  k.at(ax === 'x' ? foot : c, lo, ax === 'x' ? c : foot, ax === 'x' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
    steps(k, len, rise, w, 21, tint(DRESSED, 0.85), DRESSED, null); const an = Math.atan2(rise, len), l = Math.hypot(rise, len), h = 0.52, top = (x: number): number => h + (rise * Math.max(0, Math.min(len, x))) / len;
    for (const s of walls) { const z = s * half; for (const [q, y] of [[s, -down], [-s, 0]] as const) k.at(0, 0, z - (q === s ? 0 : s * 0.2), q > 0 ? 0 : Math.PI, () => { const t = q > 0 ? top : (x: number): number => top(-x), e = q > 0 ? [-0.1, len + 0.1] : [-len - 0.1, 0.1]; face(k, e[0]!, e[1]!, y, h + rise, WASHES[5]!, [], { top: t, deep: 0.05, step: 0.42 }); });
      const n = Math.round(l / 0.72); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; k.add(block(-l / n / 2 + 0.003, -0.045, -0.13, l / n / 2 - 0.003, 0.05, 0.13, 0.016), DRESSED, len * u, h + rise * u, z - s * 0.1, 0, 0, an); } for (const [x, y] of [[-0.12, 0], [len + 0.12, rise]] as const) { k.box(x - 0.17, -down + (y ? 0 : 0), z - s * 0.1 - 0.17, x + 0.17, y + 0.72, z - s * 0.1 + 0.17, DRESSED, 0.02); k.add(new THREE.SphereGeometry(0.13, 16, 12), DRESSED, x, y + 0.84, z - s * 0.1); }
      for (let i = 0; i <= 4; i++) { const u = i / 4; k.rod([len * u, h + rise * u, z - s * 0.1], [len * u, 1.0 + rise * u, z - s * 0.1], 0.012, G.iron, 6); } k.rod([-0.1, 1.0, z - s * 0.1], [len + 0.1, 1.0 + rise, z - s * 0.1], 0.018, G.iron, 7); }
    if (walls.length === 1) { const z = -walls[0]! * half; void z; }
  });
}
const AWN = [G.checkRust, G.velvetGreen, { ...G.velvetRust, c: [0.5, 0.28, 0.06] as const }, { ...G.velvetRust, c: [0.09, 0.17, 0.24] as const }] as const;
const SHOPS: Readonly<Record<'W' | 'E' | 'S', readonly Shop[]>> = {
  W: [{ name: 'Oven No. 3', sub: 'BREAD AT SIX AND AT FOUR', awn: AWN[0], what: 3 }, { name: 'Cobbler', sub: 'SOLES, STRAPS, ADVICE', awn: null, what: 0 }, { name: 'The Bath House', sub: 'SPRING WATER, 41 DEGREES', awn: AWN[3], what: 1 }, { name: 'Seeds & Tools', sub: 'BORROW, BRING BACK', awn: AWN[1], what: 0 }],
  E: [{ name: 'Bicycles', sub: 'MENDED WHILE YOU WAIT', awn: null, what: 2 }, { name: 'Tailor', sub: 'LETTING OUT, TAKING IN', awn: AWN[2], what: 1 }, { name: 'Post Office', sub: 'LETTERS GO UP ON THURSDAYS', awn: AWN[1], what: 3 }, { name: 'Music Room', sub: 'KNOCK, THEN SING', awn: null, what: 1 }],
  S: [{ name: 'Soup Kitchen', sub: 'NOBODY PAYS', awn: AWN[2], what: 3 }, { name: 'Paper & Ink', sub: 'THE CAVE GAZETTE, WEEKLY', awn: AWN[3], what: 0 }, { name: 'Clockmaker', sub: 'KEEPS THE TOWER RIGHT', awn: null, what: 1 }],
};
function shops(k: Citadel, s: 'W' | 'E' | 'S', lx: (w: number) => number, at: readonly number[], spans: ReadonlyArray<readonly [number, number]>): void { SHOPS[s].slice(0, at.length).forEach((o, i) => { const [a, b] = spans[i]!, x0 = Math.min(lx(a), lx(b)), x1 = Math.max(lx(a), lx(b)), c = lx(at[i]!), w = 1.9 + 0.25 * (i % 2), h = 2.42, wall = WASHES[(i * 2 + (s === 'W' ? 0 : s === 'E' ? 3 : 1)) % WASHES.length]!; face(k, x0, x1, 0, 3.4, wall, [{ x0: c - w / 2, x1: c + w / 2, y0: 0, y1: h }], { deep: 0.1 }); k.at(c, 0, 0, 0, () => shop(k, w, h, o, i * 3 + (s === 'W' ? 1 : s === 'E' ? 11 : 21), wall)); }); }
/** Hole and room of a nook in a front whose foot is the origin's height; its neighbours are left to the caller. */
export function nookIn(k: Citadel, id: string, lx: (w: number) => number, a: number, b: number, h: number, wall: Surf): void { const i = NOOKS.findIndex((n) => n.id === id), n = NOOKS[i]!, c = lx(id.startsWith('back') ? n.x : n.z); face(k, Math.min(lx(a), lx(b)), Math.max(lx(a), lx(b)), 0, h, wall, [{ x0: c - n.w / 2, x1: c + n.w / 2, y0: 0, y1: NOOK.h }], { deep: 0.09 }); k.at(c, 0, 0, 0, () => { nook(k, n.w, i, wall); nookLamp(k); for (const s of [-1, 1]) wallLantern(k, s * (n.w / 2 + 0.52), 2.1, 4.5); for (let q = 0; q < 3; q++) bush(k, (q - 1) * 0.9, NOOK.h + 0.62, 0.02, 0.8, 2, 0.2 * q); }); }

export const SKYLAMP = (side: number): Citadel['lamps'][number] => ({ a: [SKY.x + side, SKY.y + 5.5, SKY.z - 9.5], b: [SKY.x + side, SKY.y + 5.5, SKY.z + 9.5], color: [1, 0.96, 0.9], power: 640, reach: 62, sky: true });
const AIR = { ambient: [0.34, 0.26, 0.18], haze: [0.045, 0.032, 0.02, 0.0055], env: 0.75 } as const;
export const mood = (k: Citadel): void => { k.mood = AIR; };
/** One side of the town. */
export function terraces(k: Citadel, s: 'W' | 'E'): void {
  mood(k); const e = s === 'E', q = e ? 50 : 0, X = (x: number): number => (e ? mirror(x) : x), lanes = (a: number, b: number): readonly [number, number] => (e ? [mirror(b), mirror(a)] : [a, b]), A = W.stairs; k.lamps.push(SKYLAMP(0));
  // a low lamp along each lane: what stands there is lit by it, the stone by its own lanterns
  for (const [x, y, z0, z1] of [[ROW.low + 1.1, T1 + 2.5, -13, 18], [ROW.mid + 1.1, T2 + 2.5, -3, 19], [ROW.high + 1.1, T3 + 2.5, -11, 18], [ROW.shops + 1.2, P + 2.5, -12, 6]] as const) k.lamp(X(x), y, z0, 2.6, { reach: 4.6, color: LAMP, to: [X(x), y, z1] });
  // the foot: workshops on the piazza
  front(k, s, ROW.shops, P, (lx) => {
    if (e) { shops(k, s, lx, [-11.6, -7.0, -2.4], [[-14, -9.3], [-9.3, -4.7], [-4.7, 0.02]]); gate(k, lx); plain(k, lx, 4.98, 7.7, 0, 3.4, WASHES[4]); } else { shops(k, s, lx, [-11.6, -7.1, -2.0, 3.6], [[-14, -9.4], [-9.4, -4.6], [-4.6, 1.0], [1.0, 7.7]]); }
    plain(k, lx, 7.7, 16, 0, 3.4, WASHES[5], [], 0.7); plain(k, lx, 16, 20, 0, 3.4, RAW); edge(k, lx, -14, 13.95, 3.6); edge(k, lx, 16.05, 19.85, 3.6); line(k, lx, -12.6, -8.8, 3.6, q + 1); line(k, lx, -2.9, 0.4, 3.6, q + 2);
  });
  front(k, s, ROW.low, T1, (lx) => { row(k, lx, -16.8, -7.95, 3.4, q + 3); nookOr(k, s, 'lowW', lx, -7.95, -4.05, q + 21); row(k, lx, -4.05, 22.05, 3.4, q + 5); edge(k, lx, -5.3, 22.05, 3.6); line(k, lx, 2.4, 6.6, 3.6, q + 3); line(k, lx, 11.6, 14.6, 3.6, q + 4); });
  front(k, s, ROW.mid, T2, (lx) => {
    plain(k, lx, -11.75, -5.2, 0, 3.4); if (e) { row(k, lx, -5.2, 18.6, 3.4, q + 8); row(k, lx, 18.6, 20.4, 3.4, q + 11, { upper: true }); } else { row(k, lx, -5.2, 0.9, 3.4, q + 8); { const c = lx(OPEN_HOME.z), x0 = lx(5.3), x1 = lx(0.9), wx = c - 1.42; const g: Gap[] = [{ x0: c - OPEN_HOME.w / 2, x1: c + OPEN_HOME.w / 2, y0: 0, y1: OPEN_HOME.h }, { x0: wx - 0.46, x1: wx + 0.46, y0: 0.92, y1: 2.06 }]; face(k, x0, x1, 0, 3.4, WASHES[1]!, g, { deep: 0.07 }); window_(k, { x: wx, y: 0.92, w: 0.92, h: 1.14, flat: false, warm: [1.1, 1, 0.86], seed: 77, cloth: 0, drawn: 0.42, paint: PAINTS[1]!, box: true, from: 0.92 }, WASHES[1]!); k.at(c, 0, 0, 0, () => { openHome(k, 1.95); wallLantern(k, 0.98, 2.05, 7, 1.1); }); potted(k, c + 0.98, 0, 0.22, 1.15, 0, 5); potted(k, c + 1.5, 0, 0.2, 0.8, 1, 8); potted(k, wx - 0.1, 0, 0.22, 0.8, 0, 3); for (let i = 0; i < 4; i++) bush(k, c - 0.75 + i * 0.45, 2.75, 0.03, 0.8, 2, 0.1 * i); } row(k, lx, 5.3, 18.72, 3.4, q + 9); lane(k, lx); }
    edge(k, lx, -11.6, 20.0, 3.6); line(k, lx, -9.6, -5.8, 3.6, q + 5); line(k, lx, 5.4, 9.4, 3.6, q + 6);
  });
  front(k, s, ROW.high, T3, (lx) => { if (e) { nookOr(k, s, 'highS', lx, -11.2, -6.9, q); row(k, lx, -14, -11.2, 3.5, q + 12, { size: 2.8 }); row(k, lx, -6.9, 5.9, 3.5, q + 13); nookOr(k, s, 'highE', lx, 5.9, 10.1, q); row(k, lx, 10.1, 20, 3.5, q + 16); } else { row(k, lx, -14, 11.9, 3.5, q + 12); nookOr(k, s, 'highW', lx, 11.9, 16.1, q); row(k, lx, 16.1, 20, 3.5, q + 17); } course2(k, Math.min(lx(-14), lx(20)), Math.max(lx(-14), lx(20)), 3.5, q); });
  // where the terraces end: tall houses at the corners
  front(k, s, ROW.mid, T2, (lx) => { row(k, lx, 20.4, 28.2, 3.5, q + 18); }); front(k, s, ROW.mid, T3, (lx) => { row(k, lx, 20.0, 28.2, 3.5, q + 19, { upper: true, size: 3.6 }); course2(k, Math.min(lx(20), lx(28.2)), Math.max(lx(20), lx(28.2)), 3.5, q + 1); }); front(k, 'N', 20, T3, (lx) => { const x0 = Math.min(lx(X(68)), lx(X(70.4))), x1 = Math.max(lx(X(68)), lx(X(70.4))); home(k, x0, x1, 3.5, q + 31, { upper: true }); });
  front(k, s, ROW.low, T2, (lx) => { row(k, lx, -17.2, -11.7, 3.4, q + 23, { upper: true, size: 2.9 }); edge(k, lx, -14, -11.75, 3.6); }); front(k, s, ROW.low, T3, (lx) => { row(k, lx, -17.6, -14, 3.5, q + 25, { upper: true }); course2(k, Math.min(lx(-17.6), lx(-14)), Math.max(lx(-17.6), lx(-14)), 3.5, q + 2); }); front(k, 'S', -14, T3, (lx) => { const x0 = Math.min(lx(X(68)), lx(X(73.2))), x1 = Math.max(lx(X(68)), lx(X(73.2))); row(k, (v) => v, x0, x1, 3.5, q + 27); course2(k, x0, x1, 3.5, q + 3); });
  // floors and stairs
  paving(k, ...lanes(73.2, 76), -16.8, 22.05, T1); paving(k, ...lanes(76, 78.4), 14, 16, T1); paving(k, ...lanes(70.4, 73.2), -5.4, 28.2, T2); paving(k, ...lanes(68, 70.4), -14, 20, T3); paving(k, ...lanes(70.4, 73.2), -14, -11.7, T3); patchUnder(k, lanes);
  stair(k, e ? A.piazzaE : A.piazzaW, 0, [e ? 1 : -1]); stair(k, e ? A.upE : A.upW, 0, [e ? -1 : 1]);
  front(k, s, 78.4, P, (lx) => { plain(k, lx, 14, 16, 0, 3.4, WASHES[5]); edge(k, lx, 14.1, 15.95, 3.6); }); front(k, 'S', 16, P, (lx) => { const a = X(76), b = X(78.4); plain(k, lx, a, b, 0, 3.4, WASHES[5]); edge(k, lx, a, b, 3.6); });
  // things on the lanes, by the wall of the drop: out of the way of feet
  for (const [x, y, z, r] of [[70.02, T3, 4.5, 1], [72.86, T2, 9.5, 2], [75.66, T1, 4.6, 3], [75.66, T1, 11.2, 4], [70.02, T3, -4, 5]] as const) for (let i = 0; i < 3; i++) bush(k, X(x + 0.1), y + 0.62, z + i * 0.62, 0.55, i % 2 ? 2 : 0, (e ? -1 : 1) * Math.PI * 0.5 + 0.1 * r);
  kindle(k, strung()); void chair; void table; void mug; void lantern; void streetBench; void tint; void MOOD; void flowers;
}
/** Coping of the highest fronts, with weeds and a few pots along it, and light from below. */
export function course2(k: Citadel, x0: number, x1: number, y: number, seed: number): void { const n = Math.round((x1 - x0) / 0.8); for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n; k.box(a, y - 0.02, -0.5, b, y + 0.16 + 0.05 * Math.sin(i * 3.7 + seed), 0.14, DRESSED, 0.02); if (Math.sin(i * 5.1 + seed * 2) > 0.1) bush(k, (a + b) / 2, y + 0.2, 0.02, 0.8 + 0.5 * Math.abs(Math.sin(i * 1.7)), i % 3 ? 2 : 0, 0.3 * Math.sin(i)); } }
const nookOr = (k: Citadel, s: Side, id: string, lx: (w: number) => number, a: number, b: number, seed: number): void => { if (NOOKS.some((n) => n.id === id) && (id !== 'lowW' || s === 'W')) nookIn(k, id, lx, a, b, id === 'lowW' ? 3.4 : 3.5, WASHES[id === 'lowW' ? 0 : 1]!); else row(k, lx, a, b, 3.4, seed); };
/** Dark undersides nobody should see through: the lanes' own thickness at the lane mouth and over the open rooms. */
function patchUnder(k: Citadel, lanes: (a: number, b: number) => readonly [number, number]): void { const [a, b] = lanes(68.1, 73.05); k.box(a, T3 - 0.3, -13.9, b, T3 - 0.012, -11.75, RAW, 0.02); }
/** Goods gate of the Long Store, in the foot of the east side. */
function gate(k: Citadel, lx: (w: number) => number): void {
  const c = lx(2.5), w = 3.1, h = 3.1; face(k, c - 2.48, c + 2.48, 0, 3.4, WASHES[0]!, [{ x0: c - w / 2, x1: c + w / 2, y0: 0, y1: h }], { deep: 0.06 }); k.at(c, 0, 0, 0, () => { surround(k, w, h, 0.5, WASHES[0]!, { flat: true, tw: 0.24, td: 0.09 }); k.face([-w / 2, 0.002, 0], [w / 2, 0.002, 0], [w / 2, 0.002, -8], [-w / 2, 0.002, -8], { ...S.screed, c: [0.3, 0.26, 0.2] }); for (const s of [-1, 1]) k.at(s * w / 2, 0, -0.5, -s * Math.PI / 2, () => face(k, s > 0 ? -7.6 : 0, s > 0 ? 0 : 7.6, 0, h, WASHES[4]!, [], { deep: 0.03, step: 0.8 })); k.face([-w / 2, h, -8], [w / 2, h, -8], [w / 2, h, 0], [-w / 2, h, 0], WASHES[4]!); for (const z of [-1.8, -4.6]) { k.at(0, h - 0.34, z, 0, () => lamp(k, 1.3)); spark(k, 0, h - 0.7, z, 7, 6); } for (const s of [-1, 1]) { k.box(s * 0.36 - 0.03, 0.0, -8, s * 0.36 + 0.03, 0.022, 0.5, G.iron, 0.004); wallLantern(k, s * 1.98, 2.35, 7, 1.2); }
    k.print(2.7, 0.26, 280, signboard('The Long Store', 'GOODS GATE   MIND THE TROLLEY', { bg: '#2b3a34', fg: '#ecd3a0' }), 0, h + 0.105, 0.108, 0, 0, 0, undefined, { r: 0.45 }); }); }
/** Way in from the homes on Main Street's side: a short lane through the rock. */
function lane(k: Citadel, lx: (w: number) => number): void {
  const c = lx(19.6), w = 1.6, h = 2.4; face(k, lx(20.4) - 0.0, lx(18.72), 0, 3.4, WASHES[3]!, [{ x0: c - w / 2, x1: c + w / 2, y0: 0, y1: h }], { deep: 0.05 }); k.at(c, 0, 0, 0, () => { surround(k, w, h, 0.5, WASHES[3]!, { tw: 0.15, td: 0.05 }); k.face([-w / 2, 0.003, 0], [w / 2, 0.003, 0], [w / 2, 0.003, -6.22], [-w / 2, 0.003, -6.22], G.floor); for (const s of [-1, 1]) k.at(s * w / 2, 0, -0.48, -s * Math.PI / 2, () => { const a = s > 0 ? -5.74 : 0; face(k, a, a + 5.74, 0, h, WASHES[0]!, [], { deep: 0.03, step: 0.6 }); }); patch(k, 8, 1, (u, v) => { const a = Math.PI * (1 - u); return [(w / 2) * Math.cos(a), h - 0.34 + 0.34 * Math.sin(a), -0.48 - 5.74 * v]; }, WASHES[0]!, (u, v) => [u * 2, v * 5.7]); k.at(-w / 2, 0, -3, Math.PI / 2, () => wallLantern(k, 0, 1.9, 4)); k.print(1.5, 0.2, 300, signboard('To the homes', 'LANE D   INFIRMARY   LAUNDRY'), 0, h + 0.27, 0.05, 0, 0, 0, undefined, { r: 0.45 }); k.box(-0.78, h + 0.16, 0, 0.78, h + 0.38, 0.045, G.oakS, 0.006); k.at(-w / 2 - 0.12, h + 0.08, 0.1, 0, () => curtain(k, w + 0.24, h + 0.02, 0.2, 2, { seed: 9, lit: 0.3, tie: true })); }); }

/** The south end: soup and paper at the foot, then the town goes straight up the rock behind the clock. */
export function southEnd(k: Citadel): void {
  mood(k); k.lamps.push(SKYLAMP(0)); k.lamp(74, T1 + 2.5, -15.6, 2.8, { reach: 5, color: LAMP, to: [96, T1 + 2.5, -15.6] }); k.lamp(77, P + 2.5, -12.8, 2.8, { reach: 5, color: LAMP, to: [93, P + 2.5, -12.8] });
  front(k, 'S', -14, P, (lx) => { shops(k, 'S', lx, [79.1, 85, 90.9], [[76, 82.1], [82.1, 88], [88, 94]]); edge(k, lx, 76.05, 93.95, 3.6); line(k, lx, 86.4, 90.4, 3.6, 71); });
  front(k, 'S', -16.8, T1, (lx) => { row(k, lx, 73.2, 96.8, 3.4, 61, { size: 4.6 }); course2(k, 73.2, 96.8, 3.42, 5); }); front(k, 'S', -17.2, T2, (lx) => { row(k, lx, 73.2, 96.8, 3.4, 67, { upper: true, size: 3.9 }); course2(k, 73.2, 96.8, 3.42, 9); }); front(k, 'S', -17.6, T3, (lx) => { row(k, lx, 73.2, 96.8, 3.5, 74, { upper: true, size: 4.7 }); course2(k, 73.2, 96.8, 3.5, 13); });
  paving(k, 76, 94, -16.8, -14, T1); kindle(k, strung());
}
export { V };
