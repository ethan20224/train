import type { Lamp } from '../light';
import type { P3 } from '../rooms/kit';
import { ceilingY, crossY, F, GLASS, groinZ, HALLS, VAULT, vaultY } from './plan';

/** The hall's curves as points and directions, and the light every piece of it shares (builders only). */
export const AXIS = (VAULT.z0 + VAULT.z1) / 2, HALF = (VAULT.z1 - VAULT.z0) / 2, N = 2.15;
/** Point of the long vault at angle a: 0 the clean side's springing, a quarter turn the crown, half a turn the dirty side's; [z, height over the floor]. */
export const vaultAt = (a: number): readonly [number, number] => [AXIS - HALF * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** (2 / N), VAULT.spring + (VAULT.crown - VAULT.spring) * Math.abs(Math.sin(a)) ** (2 / N)];
/** Which way is into the room there (z, y). */
export const vaultIn = (a: number): readonly [number, number] => { const e = 0.004, p = vaultAt(Math.max(1e-4, a - e)), q = vaultAt(Math.min(Math.PI - 1e-4, a + e)), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; };
/** Length along the vault from its springing to angle a. */
const LEN = ((): readonly number[] => { const o = [0]; for (let i = 1; i <= 240; i++) { const p = vaultAt((Math.PI * (i - 1)) / 240), q = vaultAt((Math.PI * i) / 240); o.push(o[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1])); } return o; })();
export const vaultLen = (a: number): number => { const t = Math.min(239.999, Math.max(0, (a / Math.PI) * 240)), i = Math.floor(t); return LEN[i]! + (LEN[i + 1]! - LEN[i]!) * (t - i); };
/** Across the landing: angle to x under the crossing vault. */
const L = HALLS.landing, LX = (L.x0 + L.x1) / 2, LH = (L.x1 - L.x0) / 2;
export const crossX = (a: number): number => LX - LH * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** (2 / 2.6);
export const groin = (a: number): P3 => { const x = crossX(a); return [x, F + crossY(x), groinZ(x)]; };
export { ceilingY, crossY, vaultY, LX, LH };
/** x of the ribs. */
export const RIBS: readonly number[] = Array.from({ length: 11 }, (_, i) => VAULT.x0 + VAULT.bay * (i + 1));

/** Light that belongs to no piece alone: the day through the panels on either side, over the landing, and the warm lines at the springing. */
const sky = (a: P3, b: P3 | null, power: number, reach: number): Lamp => ({ a, ...(b ? { b } : {}), color: [1, 0.96, 0.9], power, reach, cut: 0.04, sky: true });
export const LIGHT = {
  skyS: sky([67.5, F + 8.5, 39.6], [103, F + 8.5, 39.6], 150, 17), skyN: sky([80.5, F + 8.5, 51.2], [103, F + 8.5, 51.2], 135, 17), skyL: sky([70.8, F + 9.3, 51.6], null, 120, 15),
  /** What a pale floor gives back to the vault (only the vault itself is lit by it). */
  liftS: { a: [68, F + 3.0, 39.8], b: [102.4, F + 3.0, 39.8], color: [1, 0.96, 0.9], power: 62, reach: 15, sky: true } as Lamp, liftN: { a: [68, F + 3.0, 51], b: [102.4, F + 3.0, 51], color: [1, 0.96, 0.9], power: 62, reach: 15, sky: true } as Lamp,
  coveS: { a: [66, F + 6.0, 34.9], b: [104.4, F + 6.0, 34.9], color: [1, 0.74, 0.44], power: 5, reach: 11 } as Lamp, coveN: { a: [79.5, F + 6.0, 55.9], b: [104.4, F + 6.0, 55.9], color: [1, 0.74, 0.44], power: 5, reach: 11 } as Lamp,
} as const;

// ---- what builders and moving parts both need to know ------------------------------------------------------------------------------------
const A = HALLS.air, B = HALLS.shower, T = 0.4;
/** The arch: half width, springing and crown inside; x of its five ribs; the big ring round its door. */
export const ARCH = { half: 2, spring: 2.4, crown: 4.4, x: [87.24, 87.92, 88.6, 89.28, 89.96] as const, ring: { x: 86.4, y: 2.65, r: 2.95, out: 3.65 } } as const;
/** Half of a stage's door, shut edge at z = 0, reaching to z = 0.7 (mirrored for the other half): pale enamel, a tall pane, a steel edge. */
export const LEAF = { w: 0.7, h: 2.2, pane: { z0: 0.13, z1: 0.57, y0: 0.55, y1: 1.92 } } as const;
/** Windows of the washing rooms toward the glass: world x, height; index.ts glazes them. `fluted` below that height. */
export const WINDOWS = { air: { x0: 91.55, x1: 93.25, y0: 0.62, y1: 2.32, z: A.z0 - T, fluted: 0 }, shower: { x0: 95.1, x1: 98.5, y0: 0.72, y1: 2.52, z: B.z0 - T, fluted: 1.45 }, dressA: { x0: 99.85, x1: 101.2, y0: 0.95, y1: 2.35, z: GLASS[1]!, fluted: 0 }, dressB: { x0: 104.0, x1: 105.2, y0: 0.95, y1: 2.35, z: GLASS[1]!, fluted: 0 } } as const;
/** Where the air comes out: world position and the way it blows. Four rows up each side, three to a row either side of the window. */
export const NOZZLES: ReadonlyArray<readonly [number, number, number, 1 | -1]> = ([[A.z0, 1], [A.z1, -1]] as const).flatMap(([z, d]) => [91.05, 91.32, 93.48, 93.75].flatMap((x) => [0.62, 1.22, 1.82].map((y) => [x, y, z, d] as const)));
/** Shower heads: x, z; height of the rose. */
export const HEADS: ReadonlyArray<readonly [number, number]> = [95.55, 96.8, 98.05].flatMap((x) => [48.45, 50.35].map((z) => [x, z] as const)), HEAD_Y = 2.32;
