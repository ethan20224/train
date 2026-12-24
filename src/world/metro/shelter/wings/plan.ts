import { PLAYER } from '../../../../layout';
import { WINGS } from '../../../../layoutMetro';
import { circleShape, rectShape, type Region, type Shape } from '../../../../player/regions';

/** Plan of the four wings (pure: navigation, tests and the builders read the same numbers). */
const C = PLAYER.wallClearance, R = PLAYER.radius;
export type WingRoom = keyof typeof WINGS.rooms;
export type WingId = 'vault' | 'cinema' | 'library' | 'armoury' | 'siding';
export const WING_IDS: readonly WingId[] = ['vault', 'cinema', 'library', 'armoury', 'siding'];
export interface Box { readonly id: WingRoom; readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly h: number; readonly y: number }
export const WR = Object.fromEntries(Object.entries(WINGS.rooms).map(([id, [x0, x1, z0, z1, h, y]]) => [id, { id, x0, x1, z0, z1, h, y }])) as unknown as Readonly<Record<WingRoom, Box>>;
/** Rooms of each wing; East Street is part of the refuge itself. */
export const WING_ROOMS: Readonly<Record<WingId, readonly WingRoom[]>> = { vault: ['foyer', 'vault'], cinema: ['lobby', 'cinema'], library: ['library'], armoury: ['armoury'], siding: ['passage', 'siding'] };
export const wingOf = (r: WingRoom): WingId | null => WING_IDS.find((w) => WING_ROOMS[w].includes(r)) ?? null;

export type GapKind = 'blast' | 'steel' | 'open' | 'curtain';
export type Beyond = 'way' | 'tower';
export interface Gap { readonly a: WingRoom | Beyond; readonly b: WingRoom | Beyond; readonly axis: 'x' | 'z'; readonly at: number; readonly w: number; readonly h: number; readonly kind: GapKind; /** thickness of the wall along `axis` */ readonly p0: number; readonly p1: number; readonly y: number }
export const GAPS: readonly Gap[] = WINGS.doors.map(([a, b, axis, at, w, h, kind]): Gap => {
  const B = WR[b], lo = a === 'way' ? null : WR[a]; return { a, b, axis, at, w, h, kind, p0: lo ? (axis === 'x' ? lo.x1 : lo.z1) : B.x0 - 0.6, p1: axis === 'x' ? B.x0 : B.z0, y: B.y };
});
/** Which wing has to exist before a doorway can be walked through (its shutter stands in it till then). */
export const gapWing = (g: Gap): WingId | null => [g.a, g.b].map((n) => (n === 'way' || n === 'tower' ? null : wingOf(n))).find((w) => w) ?? null;

export interface Foot { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });

// ---- vault -------------------------------------------------------------------------------------------------------------------------------
export const VD = WINGS.vaultDoor;
/** Rows across the vault: picture racks south of the middle way, drawers and shelves north of it. x of each row's near side. */
export const RACKS = { x: [109.4, 112.9, 116.4, 119.9, 123.4], w: 1.4, z0: 33.7, z1: 40.0 } as const;
export const SEEDS = { x: [109.6, 112.7, 115.8], w: 1.1, z0: 45.0, z1: 51.0 } as const;
export const RECORDS = { x: [119.6, 122.6, 125.6, 128.6], w: 0.95, z0: 45.0, z1: 51.0 } as const;
/** Statuary: x, z, radius of the plinth. */
export const PLINTHS: ReadonlyArray<readonly [number, number, number]> = [[127.4, 38.9, 0.55], [129.9, 39.7, 0.5], [127.2, 35.6, 0.6], [130.6, 36.6, 0.55], [131.0, 42.4, 0.75]];
export const TABLE: Foot = f(117.4, 122.2, 41.75, 43.05);

// ---- picture house -----------------------------------------------------------------------------------------------------------------------
const K = WINGS.cinema, MID = (WR.cinema.x0 + WR.cinema.x1) / 2, BLOCK = K.seats * K.seatW;
/** Seat blocks: x ranges. */
export const BLOCKS: ReadonlyArray<readonly [number, number]> = [[MID - K.aisle / 2 - BLOCK, MID - K.aisle / 2], [MID + K.aisle / 2, MID + K.aisle / 2 + BLOCK]];
/** z where row `i` begins (its high side), and height of the floor there relative to the lobby. */
export const rowZ = (i: number): number => K.back - i * K.pitch;
export const rowY = (i: number): number => -i * K.rise;
export const FRONT_Y = rowY(K.rows - 1), FRONT_Z = rowZ(K.rows), STAGE_Z = 19.7;
export const KIOSK: Foot = f(85.9, 88.3, 38.0, 38.9);

// ---- library -----------------------------------------------------------------------------------------------------------------------------
export const LB = WINGS.library;
export const LIB = {
  shelf: 0.36, table: f(74.6, 78.9, 30.3, 31.7), table2: f(74.6, 78.9, 33.6, 35.0), globe: [79.9, 28.3, 0.42],
  chairs: [[73.9, 27.9, 0.62, 2.2], [76.0, 27.2, 0.62, 2.9], [78.1, 27.5, 0.62, -2.6]] as ReadonlyArray<readonly [number, number, number, number]>, side: [75.05, 26.95, 0.3],
  desk: f(78.4, 80.6, 38.75, 39.6),
  /** Rolling ladders: [side, coordinate along the wall, gallery?]. */
  ladders: [['w', 28.0, false], ['n', 80.6, false], ['e', 27.4, false], ['n', 73.6, true], ['e', 35.4, true]] as ReadonlyArray<readonly ['n' | 'w' | 'e', number, boolean]>,
} as const;

// ---- armoury -----------------------------------------------------------------------------------------------------------------------------
export const ARM = {
  desk: f(71.9, 75.9, 50.4, 51.2), bench: f(80.4, 85.8, 50.65, 51.1), cage: 88.6, stores: f(70, 70.55, 45.7, 49.6), radios: f(76.6, 78.4, 56.0, 56.6),
  /** Locker rows along x: z of the back, the way they face, x from .. to. */
  lockers: { x0: 79.2, x1: 87.2, pitch: 0.5, depth: 0.55, rows: [[45, 1], [48.75, -1], [48.75, 1], [53, -1], [53, 1], [56.6, -1]] as ReadonlyArray<readonly [number, 1 | -1]> },
} as const;

// ---- siding ------------------------------------------------------------------------------------------------------------------------------
export const SD = WINGS.siding;
export const CART: Foot = f(4.6, 5.9, WR.siding.z0 + 21.4, WR.siding.z0 + 23.6), TRUNKS: Foot = f(5.0, 6.1, WR.siding.z0 + 9.2, WR.siding.z0 + 12.0), BENCH_S: ReadonlyArray<Foot> = [f(5.75, 6.3, WR.siding.z0 + 4.2, WR.siding.z0 + 7.4), f(5.75, 6.3, WR.siding.z0 + 27.6, WR.siding.z0 + 30.8)];

/** What is there, and how far it has got: the runtime owns it (state.ts). Without a view (tests) every wing stands. */
export const wingState = { built: { vault: true, cinema: true, library: true, armoury: true, siding: true } as Record<WingId, boolean>, vaultOpen: () => false, sidingOpen: () => false };

const hole = (k: Foot): Shape => rectShape(k.x0 - R, k.x1 + R, k.z0 - R, k.z1 + R), round = ([x, z, r]: readonly [number, number, number, ...number[]]): Shape => circleShape(x, z, r + R), J = 0.3;
const inside = (r: Box, holes: readonly Shape[] = [], more: Partial<Region> = {}): Region => ({ xMin: r.x0 + C, xMax: r.x1 - C, zMin: r.z0 + C, zMax: r.z1 - C, y: r.y, holes, ...more });
const across = (x: readonly number[], w: number, z0: number, z1: number): Foot[] => x.map((a) => f(a, a + w, z0, z1));

export function wingRegions(): Region[] {
  const out: Region[] = [], Y = WR.east.y, V = WR.vault, L = WR.library, A = WR.armoury, S = WR.siding, P = WR.passage, D = VD;
  out.push(inside(WR.east));
  for (const g of GAPS) {
    const u0 = g.at - g.w / 2 + J, u1 = g.at + g.w / 2 - J, v0 = g.p0 - C - 0.05, v1 = g.p1 + C + 0.05, w = gapWing(g), when = w && !(g.a === 'cinema' || g.a === 'siding') ? { when: () => wingState.built[w], strict: true } : {};
    out.push(g.axis === 'x' ? { xMin: v0, xMax: v1, zMin: u0, zMax: u1, y: g.y, ...when } : { xMin: u0, xMax: u1, zMin: v0, zMax: v1, y: g.y, ...when });
  }
  // the vault: nobody stands where its door swings; the way in over the gangway exists while it is down
  out.push(inside(WR.foyer, [circleShape(D.hinge[0], D.hinge[1], 4.3 + R), round([D.post[0], D.post[1], 0.2])]));
  const deck = D.half - C, dz = { zMin: D.z - deck, zMax: D.z + deck }, open = { when: (): boolean => wingState.vaultOpen(), strict: true }, foot = D.sillX - D.ramp;
  out.push({ xMin: 98.6, xMax: foot + 0.05, ...dz, y: Y, ...open }, { xMin: foot - 0.05, xMax: D.sillX + 0.05, ...dz, y: V.y, ramp: { axis: 'x', from: foot, to: D.sillX, yFrom: Y, yTo: V.y }, ...open }, { xMin: D.sillX - 0.05, xMax: V.x0 + C + 0.05, ...dz, y: V.y, ...open });
  out.push(inside(V, [...across(RACKS.x, RACKS.w, RACKS.z0 - 1, RACKS.z1), ...across(SEEDS.x, SEEDS.w, SEEDS.z0, SEEDS.z1 + 1), ...across(RECORDS.x, RECORDS.w, RECORDS.z0, RECORDS.z1 + 1), TABLE].map(hole).concat(PLINTHS.map(round))));
  // the picture house: lobby, back of the hall, three aisles down, the floor before the stage
  const M = WR.cinema, z1 = rowZ(0.5), z0 = rowZ(K.rows - 0.5), rake = { axis: 'z' as const, from: z1, to: z0, yFrom: Y, yTo: Y + FRONT_Y };
  out.push(inside(WR.lobby, [hole(KIOSK)]), { xMin: M.x0 + C, xMax: M.x1 - C, zMin: z1 + 0.1, zMax: M.z1 - C, y: Y }, { xMin: M.x0 + C, xMax: M.x1 - C, zMin: STAGE_Z + R, zMax: FRONT_Z - 0.05, y: Y + FRONT_Y });
  for (const [a, b] of [[M.x0 + C, BLOCKS[0]![0] - R], [BLOCKS[0]![1] + R, BLOCKS[1]![0] - R], [BLOCKS[1]![1] + R, M.x1 - C]] as const) out.push({ xMin: a, xMax: b, zMin: FRONT_Z - 0.2, zMax: z1 + 0.2, y: Y + FRONT_Y, ramp: rake });
  // the library: the floor under the gallery, the two stairs, the gallery all the way round
  const s = LIB.shelf, flights = LB.stairs.map(([a, b]) => f(a, b, LB.land, LB.foot)), rail = LB.depth - C;
  out.push({ xMin: L.x0 + s + R, xMax: L.x1 - s - R, zMin: L.z0 + s + R, zMax: L.z1 - C, y: Y, holes: [...flights.map(hole), hole(LIB.table), hole(LIB.table2), hole(LIB.desk), round(LIB.globe), round(LIB.side), ...LIB.chairs.map((c) => round(c))] });
  const G = Y + LB.y, gx0 = L.x0 + s + R, gx1 = L.x1 - s - R, gz0 = L.z0 + s + R, gz1 = L.z1 - C;
  out.push({ xMin: gx0, xMax: gx1, zMin: gz0, zMax: L.z0 + rail, y: G }, { xMin: gx0, xMax: gx1, zMin: L.z1 - rail, zMax: gz1, y: G }, { xMin: gx0, xMax: L.x0 + rail, zMin: gz0, zMax: gz1, y: G }, { xMin: L.x1 - rail, xMax: gx1, zMin: gz0, zMax: gz1, y: G });
  LB.stairs.forEach(([a, b], i) => out.push(
    { xMin: a + J, xMax: b - J, zMin: LB.head - 0.1, zMax: LB.foot + R + 0.1, y: Y, ramp: { axis: 'z', from: LB.foot, to: LB.head, yFrom: Y, yTo: G } },
    { xMin: i ? a + J : gx0, xMax: i ? gx1 : b - J, zMin: LB.land + J, zMax: LB.head + 0.05, y: G },
  ));
  // the armoury: desk, rows of lockers, and the cage nobody goes into
  const Q = ARM.lockers, rows = [f(Q.x0, Q.x1, A.z0, A.z0 + Q.depth), f(Q.x0, Q.x1, 48.75 - Q.depth, 48.75 + Q.depth), f(Q.x0, Q.x1, 53 - Q.depth, 53 + Q.depth), f(Q.x0, Q.x1, A.z1 - Q.depth, A.z1)];
  out.push(inside({ ...A, x1: ARM.cage }, [...rows, ARM.desk, ARM.bench, ARM.stores, ARM.radios].map(hole)));
  // the siding: blast doors, passage, platform
  out.push({ xMin: P.x1 - 0.1, xMax: P.x1 + 0.4 + 1.3, zMin: P.z0 + C, zMax: P.z1 - C, y: P.y, when: () => wingState.built.siding, strict: true }, { xMin: SD.doorX + 0.6, xMax: P.x1 + 0.4, zMin: P.z0 + C, zMax: P.z1 - C, y: P.y });
  out.push({ xMin: SD.doorX - 0.75, xMax: SD.doorX + 0.75, zMin: P.z0 + C, zMax: P.z1 - C, y: P.y, when: (): boolean => wingState.sidingOpen(), strict: true }, { xMin: P.x0 - C - 0.05, xMax: SD.doorX - 0.6, zMin: P.z0 + C, zMax: P.z1 - C, y: P.y });
  out.push({ xMin: SD.edge + PLAYER.platformEdgeInset, xMax: S.x1 - C, zMin: S.z0 + C, zMax: S.z1 - C, y: S.y, holes: [CART, TRUNKS, ...BENCH_S].map(hole) });
  return out;
}

/** The room of a wing (or East Street) a point is in; null anywhere else. */
export function wingPlace(p: { x: number; y: number; z: number }): WingRoom | null {
  const m = 0.31; if (p.x < -7 || (p.x > 15 && p.x < 67)) return null;
  if (p.x > WR.foyer.x1 && p.x < WR.vault.x0 && Math.abs(p.z - VD.z) < VD.r && p.y > WR.foyer.y && p.y < WR.foyer.y + 4) return p.x < 105.3 ? 'foyer' : 'vault';
  for (const r of Object.values(WR)) { const low = r.id === 'cinema' ? -1.6 : r.id === 'siding' ? -1.4 : -0.5, pad = r.id === 'passage' ? 0.45 : m; if (p.y > r.y + low && p.y < r.y + r.h + 0.3 && p.x > r.x0 - m && p.x < r.x1 + pad && p.z > r.z0 - m && p.z < r.z1 + m) return r.id; }
  return null;
}
