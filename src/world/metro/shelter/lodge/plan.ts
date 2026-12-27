import type { Foot, RoomId } from '../plan';

/**
 * Footprints and crowns of the Restored refuge where they differ from Classic's (pure; plan.ts reads them, so nothing here may import it for more than
 * its types). Classic never uses them.
 */
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
type Round = readonly [number, number, number];
/** The square where the main street meets the cross passage: no rock is free beside it, so it opens upward (`top`) between x0 and x1. */
export const SQUARE = { x0: 36.05, x1: 45.75, top: 6.5, fountain: [39.9, 42.4, 0.74], tree: [43.75, 42.4, 0.8] } as const;
/** The window seat on the main street: a nook let into the wall across from the children's mural, open to the street from `z`. */
export const SEAT = { x0: 51.35, x1: 54.75, z: 43.72, deep: 0.32, h: 2.3 } as const;
/** Furniture of the village street: main street (with the welcome hall at its west end) and cross passage; and what had to move elsewhere. */
export const STREET = {
  spine: { cots: f(21.6, 28.3, 40.4, 41.35), desk: f(21.6, 23.75, 41.35, 43.3), chair: f(21.6, 22.6, 43.3, 44.4), coats: f(28.6, 31.6, 43.9, 44.4), planter: f(33.0, 34.6, 40.4, 40.86), cart: f(48.6, 50.7, 43.45, 44.4), seat: f(SEAT.x0, SEAT.x1, SEAT.z, 44.4), bench2: f(50.6, 54.6, 40.4, 40.9), planter2: f(55.1, 56.5, 43.94, 44.4), tubs: f(60.7, 62.4, 40.4, 41.1) },
  cross: { benchA: f(40.8, 41.2, 33.6, 35.4), benchB: f(40.8, 41.2, 23.2, 25.0), planterA: f(38.6, 38.94, 24.8, 26.0), planterB: f(38.6, 38.94, 17.2, 18.6), planterC: f(40.86, 41.2, 10.2, 11.6) },
  /** The linen press stood where the lane now goes on into the Undercroft. */
  laneD: { bench: f(42.9, 45.0, 20.35, 20.8), linen: f(56.4, 58.0, 20.3, 20.8) },
} as const satisfies Partial<Record<RoomId, Readonly<Record<string, Foot>>>>;
export const STREET_ROUND = { spine: { fountain: SQUARE.fountain, tree: SQUARE.tree, clock: [38.05, 40.55, 0.1], lamp1: [46.1, 44.18, 0.1] } } as const satisfies Partial<Record<RoomId, Readonly<Record<string, Round>>>>;
/** Clear height (m) of a room that rises above Classic's ceiling. The rock over the refuge is free. */
export const CROWNS: Partial<Record<RoomId, number>> = {
  spine: 4.6, cross: 3.75, canteen: 4.5, kitchen: 4.1, pantry: 3.95, command: 5.7, radio: 3.9, dormA: 4.2, dormB: 4.2, family: 4.2, laneC: 3.4, laneD: 3.4, gym: 3.95,
  infirmary: 3.95, wash: 3.5, laundry: 3.45, plant: 4.1, tanks: 6.0, workshop: 4.4, farm: 5.0,
};
