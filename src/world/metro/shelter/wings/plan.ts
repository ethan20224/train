import { PLAYER } from '../../../../layout';
import { CITADEL, CITADEL_ON, WINGS } from '../../../../layoutMetro';
import { circleShape, rectShape, type Region, type Shape } from '../../../../player/regions';
import { FRONT_Y, FRONT_Z, SD, STAGE_Z, BENCH_S, CART, TRUNKS, rowZ, wingOf, wingPlan, type Box, type Foot, type Gap, type WingId, type WingRoom } from './planOf';

/** The wings where they stand in this station: what navigation, doors, sound, cameras and tests read. Builders read local.ts. */
export * from './planOf';
/** How far east of WINGS everything off East Street stands: the Restored station's Great Lock is in between. */
export const WING_SHIFT = CITADEL_ON ? CITADEL.shift : 0;
export const { WR, GAPS, VD, RACKS, SEEDS, RECORDS, PLINTHS, TABLE, BLOCKS, KIOSK, CINEMA, LB, LIB, ARM } = wingPlan(WING_SHIFT);
/** Which wing has to exist before a doorway can be walked through (its shutter stands in it till then). */
export const gapWing = (g: Gap): WingId | null => [g.a, g.b].map((n) => (n === 'way' || n === 'tower' || n === 'lock' ? null : wingOf(n))).find((w) => w) ?? null;

const C = PLAYER.wallClearance, R = PLAYER.radius, K = WINGS.cinema, f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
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
  out.push({ xMin: 98.6 + WING_SHIFT, xMax: foot + 0.05, ...dz, y: Y, ...open }, { xMin: foot - 0.05, xMax: D.sillX + 0.05, ...dz, y: V.y, ramp: { axis: 'x', from: foot, to: D.sillX, yFrom: Y, yTo: V.y }, ...open }, { xMin: D.sillX - 0.05, xMax: V.x0 + C + 0.05, ...dz, y: V.y, ...open });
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
  const m = 0.31; if (p.x < -7 || (p.x > 15 && p.x < 67 + WING_SHIFT)) return null;
  if (p.x > WR.foyer.x1 && p.x < WR.vault.x0 && Math.abs(p.z - VD.z) < VD.r && p.y > WR.foyer.y && p.y < WR.foyer.y + 4) return p.x < 105.3 + WING_SHIFT ? 'foyer' : 'vault';
  for (const r of Object.values(WR)) { const low = r.id === 'cinema' ? -1.6 : r.id === 'siding' ? -1.4 : -0.5, pad = r.id === 'passage' ? 0.45 : m; if (p.y > r.y + low && p.y < r.y + r.h + 0.3 && p.x > r.x0 - m && p.x < r.x1 + pad && p.z > r.z0 - m && p.z < r.z1 + m) return r.id; }
  return null;
}
