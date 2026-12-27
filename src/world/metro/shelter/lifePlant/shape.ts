import type { Lamp } from '../light';
import type { P3 } from '../rooms/kit';
import { L, MID, ROOM, UP } from './plan';

/** Curves, places and light that builders (in the worker) and what moves (index.ts) both need. Heights are over the floor unless they say world. */
export const F = L.y, BAY = 4.25, SPRING = 6.2, CROWN = 11.72, HALF = (L.z1 - L.z0) / 2, N = 2.2;
/** Clear height at z; point of the vault at angle a (0 south springing .. pi north) as [z, height]; the way into the room there. */
export const vaultY = (z: number): number => SPRING + (CROWN - SPRING) * (1 - Math.min(1, Math.abs((z - MID) / HALF)) ** N) ** (1 / N);
export const vaultAt = (a: number): readonly [number, number] => [MID - HALF * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** (2 / N), SPRING + (CROWN - SPRING) * Math.abs(Math.sin(a)) ** (2 / N)];
export const vaultIn = (a: number): readonly [number, number] => { const e = 0.004, p = vaultAt(Math.max(1e-4, a - e)), q = vaultAt(Math.min(Math.PI - 1e-4, a + e)), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; };
/** x of the ribs between the bays, and of the bays' middles. */
export const RIBS: readonly number[] = Array.from({ length: 7 }, (_, i) => L.x0 + BAY * (i + 1)), BAYS: readonly number[] = Array.from({ length: 8 }, (_, i) => L.x0 + BAY * (i + 0.5));

/** A glass tube of something that moves: world x, height of its foot, z, radius, height, what is in it (fx.ts), and a number of its own. */
export type TubeKind = 0 | 1 | 2 | 3;
export interface Tube { readonly x: number; readonly y: number; readonly z: number; readonly r: number; readonly h: number; readonly kind: TubeKind; readonly seed: number }
/** Eight columns of algae, tallest in the middle, like the pipes of an organ. */
export const ALGAE = { x: -11.05, r: 0.47, foot: 0.95, pitch: 1.8 } as const;
export const COLUMNS: readonly Tube[] = Array.from({ length: 8 }, (_, i) => { const d = i - 3.5; return { x: ALGAE.x, y: ALGAE.foot, z: MID + d * ALGAE.pitch, r: ALGAE.r, h: 7.7 - 0.215 * d * d, kind: 0, seed: i }; });
/** Over the cells: a pair of separators to each stack, twice as much hydrogen as oxygen in them. */
export const CELL = { z: -6.45, x: [-1.75, 1.35] as const, len: 2.5, y: 0.98, r: 0.52 } as const;
export const SEPARATORS: readonly Tube[] = CELL.x.flatMap((x, i) => ([[-0.55, 1], [0.55, 2]] as const).map(([dx, kind], j): Tube => ({ x: x + dx, y: 2.02, z: CELL.z, r: 0.17, h: 1.25, kind, seed: 11 + i * 2 + j })));
export const WELLHEAD = { x: -6.2, z: 10.95 } as const;
/** The spring behind glass, on its way from the wellhead to the exchangers. */
export const SIGHT: Tube = { x: -4.55, y: 1.15, z: 10.95, r: 0.15, h: 1.2, kind: 3, seed: 21 };
export const TUBES: readonly Tube[] = [...COLUMNS, ...SEPARATORS, SIGHT];
export const SCRUB = { x: [7.35, 9.45, 11.55, 13.65] as const, z: -6.35, r: 0.82, h: 4.7 } as const;
export const BOSCH = { x: 4.55, z: -6.45 } as const;

/** The set: height of the shaft over the hall's floor, x of what sits on it. */
export const SET = { y: 1.92, z: MID, deck: 0.5, x0: -1.55, x1: 9.55, hood: [2.35, 4.35] as const, wheel: 2.78, gen: [4.55, 7.55] as const, exciter: 8.55, governor: [-0.85, 3.02] as const } as const;
export const FAN = { y: 8.35, z: MID, r: 1.25 } as const;
export const BOARD = { x: 18.87, y: 3.42, z: L.z0 + 0.52, cols: 18, rows: 6, w: 0.186, h: 0.33 } as const;

/** Every gauge whose hand moves: world x, height, z, radius, turn about y; what it follows is in index.ts. */
export const HANDS = {
  rpm: [1.35, 1.62, 4.02, 0.15, 0], load: [1.8, 1.62, 4.02, 0.15, 0], oil: [2.25, 1.62, 4.02, 0.15, 0], bearing: [2.7, 1.62, 4.02, 0.15, 0],
  head: [WELLHEAD.x, 1.62, WELLHEAD.z - 0.47, 0.17, Math.PI], heat: [-0.8, 1.62, 10.2, 0.15, Math.PI],
  mainMW: [5.0, UP + 1.72, 12.48, 0.3, Math.PI], mainUse: [6.0, UP + 1.72, 12.48, 0.3, Math.PI], mainHz: [7.0, UP + 1.72, 12.48, 0.3, Math.PI], agnes: [9.35, UP + 1.72, 12.48, 0.19, Math.PI], bertha: [10.55, UP + 1.72, 12.48, 0.19, Math.PI],
  cells: [CELL.x[0] + 0.05, 1.62, CELL.z + 0.82, 0.13, 0], bosch: [BOSCH.x, 2.28, BOSCH.z + 0.71, 0.12, 0],
  t0: [SCRUB.x[0], 3.62, SCRUB.z + SCRUB.r + 0.03, 0.13, 0], t1: [SCRUB.x[1], 3.62, SCRUB.z + SCRUB.r + 0.03, 0.13, 0], t2: [SCRUB.x[2], 3.62, SCRUB.z + SCRUB.r + 0.03, 0.13, 0], t3: [SCRUB.x[3], 3.62, SCRUB.z + SCRUB.r + 0.03, 0.13, 0],
} as const satisfies Record<string, readonly [number, number, number, number, number]>;
export type HandId = keyof typeof HANDS;

// ---- light ---------------------------------------------------------------------------------------------------------------------------------
const W: P3 = [1, 0.72, 0.43], sky = (a: P3, b: P3, power: number, reach: number, cut = 0.04): Lamp => ({ a, b, color: [1, 0.96, 0.9], power, reach, ...(cut ? { cut } : {}), sky: true });
/** Shared by every piece it reaches, so that floor and machines agree: the day through the crown and the arched windows, two rows of enamel lamps, the algae. The windows only light the baked bounce (`glows`): every lamp in a list is paid for at every pixel. */
export const LIGHT = {
  crown: sky([-8.6, F + 10.6, MID], [16.4, F + 10.6, MID], 78, 15), lift: sky([-6.5, F + 4.4, MID], [14, F + 4.4, MID], 105, 15, 0),
  windowS: sky([-7, F + 3.9, L.z0 + 1.7], [15, F + 3.9, L.z0 + 1.7], 7.5, 7, 0), windowN: sky([-10, F + 3.9, L.z1 - 1.7], [1, F + 3.9, L.z1 - 1.7], 6.5, 7, 0),
  rowS: { a: [-4.5, F + 5.35, -2.5], b: [15.2, F + 5.35, -2.5], color: W, power: 46, reach: 11, cut: 0.12 } as Lamp, rowN: { a: [-4.5, F + 5.35, 7.5], b: [15.2, F + 5.35, 7.5], color: W, power: 46, reach: 11, cut: 0.12 } as Lamp,
  green: { a: [ALGAE.x + 1.1, F + 3.6, MID - 5.6], b: [ALGAE.x + 1.1, F + 3.6, MID + 5.6], color: [0.32, 1, 0.2], power: 11, reach: 11 } as Lamp,
  control: { a: [ROOM.x0 + 2.2, F + UP + 2.35, 11.4], b: [ROOM.x1 - 2.2, F + UP + 2.35, 11.4], color: W, power: 3.4, reach: 6.5 } as Lamp,
} as const;
