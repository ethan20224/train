import { CITADEL_ON, WINGS } from '../../../../layoutMetro';

/**
 * Plan of the four wings (pure: navigation, tests and the builders read the same numbers), `dx` metres east of where WINGS has them. Everything off
 * East Street moves together; the siding at the foot of the tower never does. The builders work at 0 (local.ts), everybody else in the world (plan.ts).
 */
export type WingRoom = keyof typeof WINGS.rooms;
export type WingId = 'vault' | 'cinema' | 'library' | 'armoury' | 'siding';
export const WING_IDS: readonly WingId[] = ['vault', 'cinema', 'library', 'armoury', 'siding'];
export interface Box { readonly id: WingRoom; readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly h: number; readonly y: number }
/** Rooms of each wing; East Street is part of the refuge itself. */
export const WING_ROOMS: Readonly<Record<WingId, readonly WingRoom[]>> = { vault: ['foyer', 'vault'], cinema: ['lobby', 'cinema'], library: ['library'], armoury: ['armoury'], siding: ['passage', 'siding'] };
export const wingOf = (r: WingRoom): WingId | null => WING_IDS.find((w) => WING_ROOMS[w].includes(r)) ?? null;
export const stays = (r: string): boolean => r === 'passage' || r === 'siding';

export type GapKind = 'blast' | 'steel' | 'open' | 'curtain' | 'arch';
export type Beyond = 'way' | 'tower' | 'lock';
export interface Gap { readonly a: WingRoom | Beyond; readonly b: WingRoom | Beyond; readonly axis: 'x' | 'z'; readonly at: number; readonly w: number; readonly h: number; readonly kind: GapKind; /** thickness of the wall along `axis` */ readonly p0: number; readonly p1: number; readonly y: number }
export interface Foot { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });

// ---- what does not depend on where the wings stand ------------------------------------------------------------------------------------------
const K = WINGS.cinema;
/** z where row `i` begins (its high side), and height of the floor there relative to the lobby. */
export const rowZ = (i: number): number => K.back - i * K.pitch;
export const rowY = (i: number): number => -i * K.rise;
export const FRONT_Y = rowY(K.rows - 1), FRONT_Z = rowZ(K.rows), STAGE_Z = 19.7;
export const LB0 = WINGS.library, SD = WINGS.siding, SZ0 = WINGS.rooms.siding[2];
export const CART: Foot = f(4.6, 5.9, SZ0 + 21.4, SZ0 + 23.6), TRUNKS: Foot = f(5.0, 6.1, SZ0 + 9.2, SZ0 + 12.0), BENCH_S: ReadonlyArray<Foot> = [f(5.75, 6.3, SZ0 + 4.2, SZ0 + 7.4), f(5.75, 6.3, SZ0 + 27.6, SZ0 + 30.8)];

type Triple = readonly [number, number, number];
/** Everything with an x in it. (x + 0 is x to the last bit: Classic's plan is what it always was.) */
export function wingPlan(dx: number) {
  const g = (x0: number, x1: number, z0: number, z1: number): Foot => f(x0 + dx, x1 + dx, z0, z1), row = (xs: readonly number[]): readonly number[] => xs.map((x) => x + dx);
  const WR = Object.fromEntries(Object.entries(WINGS.rooms).map(([id, [x0, x1, z0, z1, h, y]]) => { const m = stays(id) ? 0 : dx; return [id, { id, x0: x0 + m, x1: x1 + m, z0, z1, h, y }]; })) as unknown as Readonly<Record<WingRoom, Box>>;
  const GAPS: readonly Gap[] = WINGS.doors.map(([a, b, axis, at0, w, h, kind]): Gap => {
    const B = WR[b], lo = a === 'way' ? null : WR[a], at = axis === 'z' ? at0 + dx : at0, p = { p0: lo ? (axis === 'x' ? lo.x1 : lo.z1) : B.x0 - 0.6, p1: axis === 'x' ? B.x0 : B.z0, y: B.y };
    if (CITADEL_ON && a === 'way') return { a: 'lock', b, axis, at, w: 3, h: 3.1, kind: 'arch', ...p }; // East Street opens on the Great Lock's concourse there
    return { a, b, axis, at, w, h, kind, ...p };
  });
  const D = WINGS.vaultDoor, VD = { ...D, hinge: [D.hinge[0] + dx, D.hinge[1]] as const, sillX: D.sillX + dx, post: [D.post[0] + dx, D.post[1]] as const };
  /** Rows across the vault: picture racks south of the middle way, drawers and shelves north of it. x of each row's near side. */
  const RACKS = { x: row([109.4, 112.9, 116.4, 119.9, 123.4]), w: 1.4, z0: 33.7, z1: 40.0 }, SEEDS = { x: row([109.6, 112.7, 115.8]), w: 1.1, z0: 45.0, z1: 51.0 }, RECORDS = { x: row([119.6, 122.6, 125.6, 128.6]), w: 0.95, z0: 45.0, z1: 51.0 };
  /** Statuary: x, z, radius of the plinth. */
  const PLINTHS = ([[127.4, 38.9, 0.55], [129.9, 39.7, 0.5], [127.2, 35.6, 0.6], [130.6, 36.6, 0.55], [131.0, 42.4, 0.75]] as const).map(([x, z, r]): Triple => [x + dx, z, r]), TABLE: Foot = g(117.4, 122.2, 41.75, 43.05);
  const MID = (WR.cinema.x0 + WR.cinema.x1) / 2, BLOCK = K.seats * K.seatW;
  /** Seat blocks of the picture house: x ranges. */
  const BLOCKS: ReadonlyArray<readonly [number, number]> = [[MID - K.aisle / 2 - BLOCK, MID - K.aisle / 2], [MID + K.aisle / 2, MID + K.aisle / 2 + BLOCK]], KIOSK: Foot = g(85.9, 88.3, 38.0, 38.9), CINEMA = { ...K, port: [K.port[0] + dx, K.port[1], K.port[2]] as Triple };
  const LB = { ...LB0, stairs: LB0.stairs.map(([a, b]) => [a + dx, b + dx]) as unknown as readonly [readonly [number, number], readonly [number, number]] };
  const LIB = {
    shelf: 0.36, table: g(74.6, 78.9, 30.3, 31.7), table2: g(74.6, 78.9, 33.6, 35.0), globe: [79.9 + dx, 28.3, 0.42] as Triple,
    chairs: ([[73.9, 27.9, 0.62, 2.2], [76.0, 27.2, 0.62, 2.9], [78.1, 27.5, 0.62, -2.6]] as const).map(([x, z, r, a]) => [x + dx, z, r, a] as const), side: [75.05 + dx, 26.95, 0.3] as Triple,
    desk: g(78.4, 80.6, 38.75, 39.6),
    /** Rolling ladders: [side, coordinate along the wall, gallery?]. */
    ladders: ([['w', 28.0, false], ['n', 80.6, false], ['e', 27.4, false], ['n', 73.6, true], ['e', 35.4, true]] as const).map(([s, u, up]) => [s, s === 'n' ? u + dx : u, up] as const),
  };
  const ARM = {
    desk: g(71.9, 75.9, 50.4, 51.2), bench: g(80.4, 85.8, 50.65, 51.1), cage: 88.6 + dx, stores: g(70, 70.55, 45.7, 49.6), radios: g(76.6, 78.4, 56.0, 56.6),
    /** Locker rows along x: z of the back, the way they face, x from .. to. */
    lockers: { x0: 79.2 + dx, x1: 87.2 + dx, pitch: 0.5, depth: 0.55, rows: [[45, 1], [48.75, -1], [48.75, 1], [53, -1], [53, 1], [56.6, -1]] as ReadonlyArray<readonly [number, 1 | -1]> },
  };
  return { WR, GAPS, VD, RACKS, SEEDS, RECORDS, PLINTHS, TABLE, BLOCKS, KIOSK, CINEMA, LB, LIB, ARM };
}
