import { CITADEL as W } from '../../../../layoutMetro';
import type { Region, Shape } from '../../../../player/regions';
import { C, flight, floor, hole, round, strip, type Foot } from '../citadel/nav';
import { HALLS } from '../greatLock/plan';

/**
 * The Undercroft (pure): a natural cave with a town cut into its sides. You come in on the belvedere at street level; three terraces a side step down
 * to the piazza 7.2 m below, and each terrace is the roof of the homes under it. East is west reflected about `mirrorX`.
 */
export const K = HALLS.cave, V = W.cave, P = K.y, T1 = K.y + 7.2 + V.terraces.t1, T2 = K.y + 7.2, T3 = K.y + 7.2 + V.terraces.t3;
export const mirror = (x: number): number => 2 * V.mirrorX - x;
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });

/** Fronts that people walk past, west side: plane x of each row of homes, its foot, and the top of the wall over the highest. */
export const ROW = { shops: 76, low: 73.2, mid: 70.4, high: 68, top: T3 + 3.5 } as const;
/** The wall the belvedere has at its back: nooks and the way in are cut into it. */
export const BACK = 28.2;
/** Low rooms cut in the rock with their backs covered: on the plane of a front, looking out along `ry` (0 = +z, a quarter turn = +x). */
export interface Nook { readonly id: string; readonly x: number; readonly z: number; readonly y: number; readonly ry: number; readonly w: number }
const E = Math.PI / 2;
export const NOOK = { h: 2.25, depth: 2.05, seat: 0.58 } as const;
export const NOOKS: readonly Nook[] = [
  { id: 'highW', x: ROW.high, z: 14, y: T3, ry: E, w: 3 }, { id: 'highE', x: mirror(ROW.high), z: 8, y: T3, ry: -E, w: 3 }, { id: 'lowW', x: ROW.low, z: -6, y: T1, ry: E, w: 3 }, { id: 'highS', x: mirror(ROW.high), z: -9, y: T3, ry: -E, w: 3 },
  { id: 'backW', x: 79.4, z: BACK, y: T2, ry: Math.PI, w: 3.1 }, { id: 'backE', x: 90.6, z: BACK, y: T2, ry: Math.PI, w: 3.1 },
];
/** Home whose door stands open: a real room behind it (terrace 2 west). */
export const OPEN_HOME = { z: 3.1, w: 1.06, h: 2.16 } as const;

/** Market stalls: x, z of the middle, the way they face, and what they sell. Each 2.6 m wide and 1.7 m deep. */
export const STALL = { w: 2.6, d: 1.7 } as const;
export type Trade = 'bread' | 'garden' | 'cloth' | 'mend' | 'tea';
export const STALLS: ReadonlyArray<readonly [number, number, number, Trade]> = [[78.75, -3.7, E, 'garden'], [78.75, 0.9, E, 'bread'], [91.25, -9.4, -E, 'cloth'], [91.25, -4.7, -E, 'mend'], [80.3, -11.2, 0, 'tea']];
const foot = ([x, z, ry]: (typeof STALLS)[number]): Foot => { const a = Math.abs(Math.sin(ry)) > 0.5 ? [STALL.d / 2, STALL.w / 2] : [STALL.w / 2, STALL.d / 2]; return f(x - a[0]!, x + a[0]!, z - a[1]!, z + a[1]!); };
/** Trees in their stone beds, café tables with their chairs, lamp posts: x, z, radius. */
export const TREES: ReadonlyArray<readonly [number, number, number]> = [[80.9, 11.9, 0.85], [89.1, 11.9, 0.85], [89.4, -12.2, 0.75]];
export const TABLES: ReadonlyArray<readonly [number, number, number]> = [[88.9, 9.1, 0.85], [82.0, -4.9, 0.85]];
export const POSTS = [[82.6, 14.6], [87.4, 14.6], [81.5, -1.4], [88.5, -1.4]] as const;
/** Pool in front of the spring's own cave, under the head of the stairs; the runnel goes from it to the fountain. */
export const SPRING = { x: 85, z: 18.6, r: 1.7, front: 19.8 } as const;

/** What stands on the belvedere, all of it with its back to the wall or the edge: benches, two lemon trees in tubs, a telescope. */
export const BELVEDERE = { benches: [f(73.7, 76.3, 27.6, BACK), f(93.7, 96.3, 27.6, BACK)], tubs: [[77.2, 23.0, 0.42], [92.8, 23.0, 0.42]], scope: [91.2, 22.75, 0.2], tables: [[75.6, 25.45, 0.85], [94.4, 25.45, 0.85]], posts: [[80.6, 22.95, 0.13], [89.4, 22.95, 0.13]] } as const;

/** Lanterns on wires over the piazza: from, to, how far the wire hangs, how many. */
export type P3 = readonly [number, number, number];
const F0 = T2, [tx, tz] = V.tower;
export const WIRES: ReadonlyArray<readonly [P3, P3, number, number]> = [
  [[73.35, F0 + 2.5, 15.5], [96.65, F0 + 2.5, 12.2], 1.9, 12], [[73.35, F0 + 2.5, 9.2], [96.65, F0 + 2.5, 11.4], 2.1, 12], [[73.35, F0 + 2.5, 4.4], [96.65, F0 + 2.5, 2.0], 2.0, 12], [[73.35, F0 + 2.5, -3.2], [96.65, F0 + 2.5, -1.6], 2.1, 12],
  [[73.35, F0 + 2.4, -4.2], [tx - 1.75, F0 + 1.7, tz], 0.9, 5], [[96.65, F0 + 2.4, -4.2], [tx + 1.75, F0 + 1.7, tz], 0.9, 5], [[75.9, T1 + 2.5, -13.4], [tx - 1.75, T1 + 3.1, tz - 0.8], 0.6, 4], [[94.1, T1 + 2.5, -13.4], [tx + 1.75, T1 + 3.1, tz - 0.8], 0.6, 4],
];
/** Point at t (0..1) of a hanging wire. */
export const onWire = ([a, b, sag]: (typeof WIRES)[number], t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];

export function caveRegions(): Region[] {
  const out: Region[] = [], S = W.stairs, [bx0, bx1, bz0] = V.belvedere, [hx0, hx1, hz0] = V.head, A = HALLS.arch;
  out.push(floor(bx0, bx1, bz0 + 0.2, BACK, T2, [...BELVEDERE.benches.map(hole), ...[...BELVEDERE.tubs, ...BELVEDERE.tables, ...BELVEDERE.posts, BELVEDERE.scope].map(([x, z, r]) => round(x, z, r))]), floor(hx0, hx1, hz0, bz0 + 1.2, T2), strip(A.x0 + C, A.x1 - C, BACK - C - 0.05, K.z1 + C + 0.05, T2));
  for (const e of [0, 1]) {
    const X = (a: number, b: number): readonly [number, number] => (e ? [mirror(b), mirror(a)] : [a, b]);
    out.push(floor(...X(70.4, 73.2), -5.4 - 0.85, 23.2, T2), flight(e ? S.shoeE : S.shoeW), floor(...X(73.2, 76), -16.8, 22.1, T1), strip(...X(75, 76.2), 21 - 0.7, 21 + 0.7, T1));
    out.push(floor(...X(75.2, 78.4), 14 - 0.85, 16, T1), flight(e ? S.piazzaE : S.piazzaW), flight(e ? S.upE : S.upW), floor(...X(68, 73.2), -14, -11.7 + 0.85, T3), floor(...X(68, 70.4), -14, 20, T3));
  }
  for (const n of NOOKS) { const s = Math.round(Math.sin(n.ry)), c = Math.round(Math.cos(n.ry)), half = n.w / 2 - NOOK.seat - 0.32, a = 1.05, b = C + 0.05; out.push(s ? strip(Math.min(n.x - s * a, n.x + s * b), Math.max(n.x - s * a, n.x + s * b), n.z - half, n.z + half, n.y) : strip(n.x - half, n.x + half, Math.min(n.z - c * a, n.z + c * b), Math.max(n.z - c * a, n.z + c * b), n.y)); }
  const stairs = [f(76, 78.4, 7.7, 16), f(91.6, 94, 7.7, 16)].map(hole), yard: Shape[] = [round(SPRING.x, SPRING.z, SPRING.r)], holes: Shape[] = [...stairs, hole(f(tx - 1.95, tx + 1.95, tz - 1.95, tz + 1.95)), ...STALLS.map((s) => hole(foot(s)))];
  holes.push(round(...V.fountain)); for (const t of [...TREES, ...TABLES]) holes.push(round(...t)); for (const [x, z] of POSTS) holes.push(round(x, z, 0.13));
  out.push(floor(...V.south, T1), floor(...V.piazza, P, [...holes, ...yard]), floor(78.4, 91.6, 14.4, SPRING.front, P, [...yard, ...POSTS.map(([x, z]) => round(x, z, 0.13))]));
  return out;
}
export const cavePlace = (p: { x: number; y: number; z: number }): boolean => p.y > P - 0.5 && p.y < P + K.h + 0.5 && ((p.x > K.x0 - 3.2 && p.x < K.x1 + 3.2 && p.z > K.z0 - 0.3 && p.z <= 31.7) || (p.x > 64.1 && p.x < 70.5 && p.z > 18.7 && p.z < 20.5 && p.y < T2 + 2.6) || (p.x > 93 && p.x <= 104 && p.z > 0.3 && p.z < 4.7 && p.y < P + 3.4));
