import { CITADEL as W } from '../../../../layoutMetro';
import type { Region, Shape } from '../../../../player/regions';
import { flight, floor, hole, round, strip, type Foot } from '../citadel/nav';
import { HALLS } from '../greatLock/plan';

/** The Undercroft (pure). Shell only for now: belvedere, three terraces a side joined by their stairs, and the piazza. East is west reflected about `mirrorX`. */
export const K = HALLS.cave, V = W.cave, P = K.y, T1 = K.y + 7.2 + V.terraces.t1, T2 = K.y + 7.2, T3 = K.y + 7.2 + V.terraces.t3;
export const mirror = (x: number): number => 2 * V.mirrorX - x;
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
/** Market stalls: x, z of the middle; each 2.6 x 1.8 m. */
export const STALLS: ReadonlyArray<readonly [number, number]> = [[78.6, -3.5], [78.6, 1.2], [91.4, -9.0], [91.4, -4.6], [80.2, -10.6]];
export function caveRegions(): Region[] {
  const out: Region[] = [], S = W.stairs, [bx0, bx1, bz0, bz1] = V.belvedere, [hx0, hx1, hz0] = V.head;
  out.push(floor(bx0, bx1, bz0 + 0.2, bz1, T2), floor(hx0, hx1, hz0, bz0 + 1.2, T2));
  for (const e of [0, 1]) {
    const X = (a: number, b: number): readonly [number, number] => (e ? [mirror(b), mirror(a)] : [a, b]);
    out.push(floor(...X(70.4, 73.2), -5.4 - 0.85, 23.2, T2), flight(e ? S.shoeE : S.shoeW), floor(...X(73.2, 76), -16.8, 22.1, T1), strip(...X(75, 76.2), 21 - 0.7, 21 + 0.7, T1));
    out.push(floor(...X(75.2, 78.4), 14 - 0.85, 16, T1), flight(e ? S.piazzaE : S.piazzaW), flight(e ? S.upE : S.upW), floor(...X(68, 73.2), -14, -11.7 + 0.85, T3), floor(...X(68, 70.4), -14, 20, T3));
  }
  const holes: Shape[] = [f(76, 78.4, 7.7, 16), f(91.6, 94, 7.7, 16), f(83, 87, -10.6, -6.6), f(82, 88, 14.2, 16), ...STALLS.map(([x, z]) => f(x - 1.3, x + 1.3, z - 0.9, z + 0.9))].map(hole); holes.push(round(...V.fountain));
  out.push(floor(...V.south, T1), floor(...V.piazza, P, holes));
  return out;
}
export const cavePlace = (p: { x: number; y: number; z: number }): boolean => p.y > P - 0.5 && p.y < P + K.h + 0.5 && ((p.x > K.x0 - 3.2 && p.x < K.x1 + 3.2 && p.z > K.z0 - 0.3 && p.z <= 31.7) || (p.x > 64.1 && p.x < 70.5 && p.z > 18.7 && p.z < 20.5 && p.y < T2 + 2.6) || (p.x > 93 && p.x <= 104 && p.z > 0.3 && p.z < 4.7 && p.y < P + 3.4));
