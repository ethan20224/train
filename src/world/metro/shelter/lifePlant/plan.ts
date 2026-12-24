import type { Region } from '../../../../player/regions';
import { floor, hole, type Foot } from '../citadel/nav';
import { HALLS } from '../greatLock/plan';

/** The Life Plant (pure). Shell only for now: the hall's floor and the footprints its machines will stand on. */
export const L = HALLS.life;
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
/** The rock under x > 8 is the dorm tower's dome: no pits there. The wellhead stands clear of it. */
export const MACHINES = { turbine: f(-1.5, 9.5, 0.4, 5.2), algae: f(-12, -9.6, -7, 7), well: f(-7.5, -3.5, 8.6, 12.6), cells: f(-1, 5, -8, -5.4), towers: f(6.5, 15, -8, -4.6), control: f(1, 14, 10.6, 13) } as const satisfies Record<string, Foot>;
export const lifeRegions = (): Region[] => [floor(L.x0, L.x1, L.z0, L.z1, L.y, Object.values(MACHINES).map(hole))];
export const lifePlace = (p: { x: number; y: number; z: number }): boolean => p.x > L.x0 - 0.3 && p.x < L.x1 + 0.3 && p.z > L.z0 - 0.3 && p.z < L.z1 + 0.3 && p.y > L.y - 0.5 && p.y < L.y + L.h + 0.3;
