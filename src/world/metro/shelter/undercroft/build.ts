import type { ZoneBuild } from '../citadel/zones';
import { ROCK, SAGE_DARK, STEEL, ground, railing, steps, type Citadel } from '../citadel/kit';
import { shellRoom } from '../citadel/shellroom';
import { CITADEL as W } from '../../../../layoutMetro';
import { S } from '../bag';
import { G } from '../lodge/finish';
import { K, P, STALLS, T1, T2, T3, V, mirror } from './plan';

/** The Undercroft: a plain cave of the right size for now. Belvedere, terraces, stairs and piazza stand where they will, so all of it can be walked. */
function cave(k: Citadel): void {
  const st = { ...S.slab, c: [0.46, 0.39, 0.29] as const, r: 0.55 }, wall = { ...ROCK, p: 2 }, A = W.stairs, goods = W.rooms.goods; shellRoom(k, K, { wall, floor: st, feet: STALLS.map(([x, z]) => ({ x0: x - 1.3, x1: x + 1.3, z0: z - 0.9, z1: z + 0.9 })), gaps: [['z1', 82.5, 87.5, T2, T2 + 4.4], ['x1', goods[2] + 0.45, goods[3] - 0.45, P, P + 3.1], ['x0', 18.8, 20.4, T2, T2 + 2.4]], power: 1500 });
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number, down = P): void => k.box(x0, down, z0, x1, y, z1, wall, 0.04); const [bx0, bx1, bz0, bz1] = V.belvedere, [hx0, hx1, hz0] = V.head; slab(bx0 - 2.4, bx1 + 2.4, bz0, bz1, T2); slab(hx0, hx1, hz0, bz0, T2, T2 - 0.5);
  slab(V.south[0], V.south[1], K.z0, V.south[3], T1); for (const e of [0, 1]) { const X = (a: number, b: number): readonly [number, number] => (e ? [mirror(b), mirror(a)] : [a, b]); slab(...X(68, 73.2), -5.4, 22, T2); slab(...X(68, 73.2), K.z0, -5.4, T2); slab(...X(73.2, 76), -16.8, 22, T1); slab(...X(76, 78.4), 14, 16, T1); slab(...X(68, 73.2), -14, -11.7, T3, T3 - 0.4); slab(...X(68, 70.4), -11.7, 20, T3, T3 - 0.35); }
  const fl = (f: readonly ['x' | 'z', number, number, number, number, number, number]): void => { const [ax, c, h, a, b, y0, y1] = f, up = y1 > y0, foot = up ? a : b, dir = Math.sign(up ? b - a : a - b), lo = Math.min(y0, y1); k.at(ax === 'x' ? foot : c, lo, ax === 'x' ? c : foot, ax === 'x' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? -Math.PI / 2 : Math.PI / 2, () => steps(k, Math.abs(b - a), Math.abs(y1 - y0), 2 * h, 21, st, STEEL, SAGE_DARK)); }; for (const f of [A.shoeW, A.shoeE, A.piazzaW, A.piazzaE, A.upW, A.upE]) fl(f);
  k.turn([[V.fountain[2], 0], [V.fountain[2], 0.5], [V.fountain[2] - 0.3, 0.5], [V.fountain[2] - 0.35, 0.3], [0, 0.3]], G.stone, V.fountain[0], P, V.fountain[1], 40); const [tx, tz, tw, th] = V.tower; k.box(tx - tw / 2, P, tz - tw / 2, tx + tw / 2, P + th, tz + tw / 2, wall, 0.06); railing(k, [[bx0 + 0.1, T2, bz0 + 0.05], [hx0, T2, bz0 + 0.05]]); railing(k, [[hx1, T2, bz0 + 0.05], [bx1 - 0.1, T2, bz0 + 0.05]]);
  ground(k, 63.9, 68, 18.8, 20.4, T2 + 0.002, G.floor); for (const z of [18.8, 20.4]) k.face([64.2, T2, z], [68, T2, z], [68, T2 + 2.4, z], [64.2, T2 + 2.4, z], G.plaster); k.face([64.2, T2 + 2.4, 18.8], [68, T2 + 2.4, 18.8], [68, T2 + 2.4, 20.4], [64.2, T2 + 2.4, 20.4], G.plaster);
}
export const PIECES: ZoneBuild['PIECES'] = { 'cave.all': { sheet: 64, build: cave } };
