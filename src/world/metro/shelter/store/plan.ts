import type { Region } from '../../../../player/regions';
import { floor, hole, type Foot } from '../citadel/nav';
import { HALLS } from '../greatLock/plan';
import type { LineId } from './figures';

/**
 * The Long Store, in numbers (pure). x runs away from the goods gate: a front hall with the quartermaster's corner, 54 m of racking in three aisles,
 * a cross way at the back with the sealed doors of Stores 2 and 3. Six rack faces, twenty bays each, six levels, three pallets to a level.
 */
export const S = HALLS.store;
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });

// ---- racking ---------------------------------------------------------------------------------------------------------------------------------
export const BAY = 2.7, BAYS = 20, LEVELS = 6, WIDE = 3, RUN = BAY * BAYS;
export const RACK = { x0: 113, x1: 113 + RUN } as const;
/** Height over the floor on which the pallets of a level stand. */
export const levelY = (i: number): number => (i === 0 ? 0 : 0.08 + 1.42 * i);
/** Racks as they stand on the floor, from the high wall to the low one. */
export const RACKS: readonly Foot[] = ([[10.5, 11.62], [5, 7.4], [-2.4, 0], [-7.62, -6.5]] as const).map(([a, b]) => f(RACK.x0 - 0.12, RACK.x1 + 0.12, a, b));
/** One side of a rack: its front plane, the way it looks (along z), the aisle it is in, and what it holds in four blocks of five bays, from the gate. */
export interface Face { readonly z: number; readonly d: 1 | -1; readonly aisle: 1 | 2 | 3; readonly lines: readonly [LineId, LineId, LineId, LineId] }
export const FACES: readonly Face[] = [
  { z: -6.5, d: 1, aisle: 1, lines: ['wheat', 'wheat', 'oats', 'wheat'] }, { z: -2.4, d: -1, aisle: 1, lines: ['wheat', 'oats', 'rice', 'wheat'] },
  { z: 0, d: 1, aisle: 2, lines: ['salt', 'milk', 'oil', 'rice'] }, { z: 5, d: -1, aisle: 2, lines: ['fruit', 'pasta', 'sugar', 'pulses'] },
  { z: 7.4, d: 1, aisle: 3, lines: ['pulses', 'oil', 'pasta', 'sugar'] }, { z: 10.5, d: -1, aisle: 3, lines: ['rice', 'pulses', 'pasta', 'pulses'] },
];
export const BLOCK = BAYS / 4;
export const AISLES = [{ n: 1, z0: -6.5, z1: -2.4, name: 'GRAIN', sub: 'WHEAT   OATS   RICE' }, { n: 2, z0: 0, z1: 5, name: 'LARDER', sub: 'FRUIT   TEA   MILK   AND SOME OF THE REST' }, { n: 3, z0: 7.4, z1: 10.5, name: 'DRY GOODS', sub: 'BEANS   BISCUIT   OIL   RICE   SUGAR' }] as const;

// ---- pallets ---------------------------------------------------------------------------------------------------------------------------------
/** `y` over the floor; `ry` turns its front from +z. `slot`: face, bay, level, place; none for the few that are out of the racks. */
export interface Pallet { readonly line: LineId; readonly x: number; readonly y: number; readonly z: number; readonly ry: number; readonly slot?: readonly [number, number, number, number]; readonly on?: 'crane' | 'truck' | 'trolley' | 'scales' | 'floor' }
/** Taken down today: face, bay, level, place -> where it is now. The one on the crane hangs under its hook (x, z of the hook at rest). */
const OUT = [
  { s: [3, 13, 4, 1], on: 'crane', x: 0, y: 0, z: 0, ry: Math.PI }, { s: [2, 1, 1, 0], on: 'truck', x: 109.62, y: 0.42, z: -1.45, ry: -Math.PI / 2 }, { s: [0, 3, 1, 2], on: 'trolley', x: 121.3, y: 0.44, z: 2.5, ry: -Math.PI / 2 },
  { s: [3, 0, 1, 2], on: 'scales', x: 107.0, y: 0.13, z: -2.4, ry: Math.PI / 2 }, { s: [2, 6, 0, 1], on: 'floor', x: 106.75, y: 0, z: -6.6, ry: Math.PI / 2 },
] as const;
export const lineAt = (face: number, bay: number): LineId => FACES[face]!.lines[Math.floor(bay / BLOCK) as 0 | 1 | 2 | 3];
export const slotX = (bay: number, i: number): number => RACK.x0 + BAY * (bay + 0.5) + (i - 1) * 0.86;
/** Every pallet of Store 1. */
export function pallets(): Pallet[] {
  const all: Pallet[] = [], out = new Map<string, (typeof OUT)[number]>(OUT.map((o) => [o.s.join(), o]));
  FACES.forEach((q, a) => { for (let b = 0; b < BAYS; b++) for (let l = 0; l < LEVELS; l++) for (let i = 0; i < WIDE; i++) { const line = lineAt(a, b), o = out.get(`${a},${b},${l},${i}`); all.push(o ? { line, x: o.x, y: o.y, z: o.z, ry: o.ry, on: o.on } : { line, x: slotX(b, i), y: levelY(l), z: q.z - q.d * 0.55, ry: q.d > 0 ? 0 : Math.PI, slot: [a, b, l, i] }); } });
  return all;
}

// ---- overhead --------------------------------------------------------------------------------------------------------------------------------
/** Steel vault: springs from the long walls, a rib at every second frame of the racks. */
export const VAULT = { mid: (S.z0 + S.z1) / 2, half: (S.z1 - S.z0) / 2, spring: 9, crown: S.h, bay: BAY * 2 } as const;
export const roofY = (z: number): number => VAULT.spring + (VAULT.crown - VAULT.spring) * (1 - Math.min(1, Math.abs((z - VAULT.mid) / VAULT.half)) ** 2.6) ** (1 / 2.6);
export const RIBS: readonly number[] = Array.from({ length: 12 }, (_, i) => RACK.x0 - VAULT.bay + VAULT.bay * i);
/** Lamps on arms from the racks: height, and how far they stand out into the aisle. */
export const ARM = { y: 5.55, out: 0.95 } as const;
/** The crane: top of its rails, where the crab stands across, the stretch it works along, and how high a load rides (over the floor). */
export const CRANE = { rail: 8.72, z: 2.5, from: 137, to: 151, load: 5.4, still: 34, run: 26 } as const;
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Where the crane is `t` seconds into its round, and how fast it goes (0..1): there, a wait, back, a wait. */
export function craneAt(t: number): { x: number; v: number } {
  const { run, still, from, to } = CRANE, r = run + still, q = ((t % (2 * r)) + 2 * r) % (2 * r), back = q >= r, u = Math.min(1, Math.max(0, ((q % r) - still) / run)), k = back ? 1 - smooth(u) : smooth(u);
  return { x: from + (to - from) * k, v: 4 * u * (1 - u) };
}

// ---- what people walk round ------------------------------------------------------------------------------------------------------------------
/** The quartermaster's corner: a low timber roof on posts against two walls of rock. */
export const BOTHY = { x0: S.x0, x1: 110.0, z0: 7.0, z1: S.z1, h: 2.34 } as const;
export const DESK: Foot = f(108.6, 109.5, 8.1, 10.5);
export const FEET = {
  chair: f(107.75, 108.25, 9.05, 9.55), shelves: f(S.x0, 106.1, 7.3, 8.9), stove: f(105.7, 106.7, 10.9, 11.95), arm: f(105.85, 106.7, 9.35, 10.2), chest: f(107.4, 109.5, 11.35, 11.95),
  post: f(109.82, 110.02, 6.95, 7.15), truck: f(109.0, 112.62, -2.1, -0.82), scales: f(106.3, 107.7, -3.15, -1.65), loose: f(S.x0, 107.4, -8, -6.1), barrow: f(107.9, 109.4, -8, -6.7),
  trolley: f(120.1, 122.5, 1.86, 3.14), stair: f(131.4, 133.9, 9.45, 10.4), cart: f(146.2, 147.7, -6.3, -5.6), buffer: f(166.2, 166.8, 1.8, 3.2), ladder: f(168.2, 170.6, 11.2, 12), bench: f(170.75, 171.6, 1.6, 3.4),
} as const satisfies Record<string, Foot>;
/** Sealed doors in the back wall: middle, clear width, height. */
export const SEALED = [{ n: 2, z: -0.45 }, { n: 3, z: 5.45 }] as const, SEALED_W = 3.4, SEALED_H = 3.8;
export const storeRegions = (): Region[] => [floor(S.x0, S.x1, S.z0, S.z1, S.y, [...RACKS, DESK, ...Object.values(FEET)].map(hole))];
const G = HALLS.goods;
export const storePlace = (p: { x: number; y: number; z: number }): boolean => p.y > S.y - 0.5 && ((p.x > S.x0 - 0.3 && p.x < S.x1 + 0.3 && p.z > S.z0 - 0.3 && p.z < S.z1 + 0.3 && p.y < S.y + S.h + 0.3) || (p.x > 104 && p.x < G.x1 && p.z > G.z0 - 0.2 && p.z < G.z1 + 0.2 && p.y < G.y + G.h + 0.3));
/** Middle of the clock's face, on the end of the rack between aisles 2 and 3 (height over the floor). */
export const CLOCK_AT = { x: RACK.x0 - 0.36, y: 6.7, z: 6.2, r: 0.62 } as const;
