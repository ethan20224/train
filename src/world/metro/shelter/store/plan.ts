import type { Region } from '../../../../player/regions';
import { floor, hole, type Foot } from '../citadel/nav';
import { HALLS } from '../greatLock/plan';

/** The Long Store (pure). Shell only for now: the floor, the racks' footprints (they run away from the goods gate) and the quartermaster's desk. */
export const S = HALLS.store;
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
export const RACK = { x0: 113, x1: 167 } as const;
export const RACKS: readonly Foot[] = [[10.8, 12], [5, 7.4], [-2.4, 0], [-8, -5.8]].map(([a, b]) => f(RACK.x0, RACK.x1, a!, b!));
export const DESK: Foot = f(107, 109.4, 7.6, 9);
export const storeRegions = (): Region[] => [floor(S.x0, S.x1, S.z0, S.z1, S.y, [...RACKS, DESK].map(hole))];
const G = HALLS.goods;
export const storePlace = (p: { x: number; y: number; z: number }): boolean => p.y > S.y - 0.5 && ((p.x > S.x0 - 0.3 && p.x < S.x1 + 0.3 && p.z > S.z0 - 0.3 && p.z < S.z1 + 0.3 && p.y < S.y + S.h + 0.3) || (p.x > 104 && p.x < G.x1 && p.z > G.z0 - 0.2 && p.z < G.z1 + 0.2 && p.y < G.y + G.h + 0.3));
