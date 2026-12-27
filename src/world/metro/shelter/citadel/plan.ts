import { CITADEL as W, SHELTER } from '../../../../layoutMetro';
import type { Region } from '../../../../player/regions';
import { deepSecRegions, gardenBypassRegions } from '../deepSec/state';
import { CHECK, POOL, SQ0, SQ1, TRAP, DOORS, F, FEET, HALLS, NOOKS, T, tunnelPath, tunnelZ, REST, type DoorId, type LockRoom } from '../greatLock/plan';
import { greatLock } from '../greatLock/state';
import { lifePlace, lifeRegions } from '../lifePlant/plan';
import { storePlace, storeRegions } from '../store/plan';
import { cavePlace, caveRegions } from '../undercroft/plan';
import { C, R, doorway, flight, floor, hole, path, round, strip } from './nav';
import { rectShape } from '../../../../player/regions';

/** The citadel as a whole (pure; Restored only): which spaces there are, where somebody is, what can be walked on, and through which openings one is seen from another. */
export type ZoneId = 'deepStart' | 'deepEnd' | 'tunnel' | 'lock' | 'life' | 'cave' | 'store';
export const ZONE_IDS: readonly ZoneId[] = ['deepStart', 'deepEnd', 'tunnel', 'lock', 'life', 'cave', 'store'];
/** Set by the runtime: a space stands. Without a view (tests) they all do. */
export const citadelState = { built: { deepStart: true, deepEnd: true, tunnel: true, lock: true, life: true, cave: true, store: true } as Record<ZoneId, boolean> };
const stands = (z: ZoneId) => ({ when: (): boolean => citadelState.built[z], strict: true });

export interface Box3 { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly z0: number; readonly z1: number }
const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Box3 => ({ x0, x1, y0, y1, z0, z1 });
const H = HALLS, D = W.deepWay, WL = W.wells;
/** Outer limits of each space: how near somebody is, and when it is worth loading. */
export const ZONE_BOX: Readonly<Record<ZoneId, Box3>> = {
  deepStart: box(-7, 15, 135, 146, -39, -34),
  deepEnd: box(64, 72, 57, 95, -66, -61),
  tunnel: box(22.6, 63.6, 45, 54, T.y, F + 3), lock: box(W.vault.x0, W.vault.x1, W.vault.z0, W.vault.z1, F, F + W.vault.crown),
  life: box(H.life.x0, H.life.x1, H.life.z0, H.life.z1, F, F + H.life.h), cave: box(H.cave.x0 - 2, H.cave.x1 + 2, H.cave.z0 - 2, H.cave.z1 + 2, H.cave.y, F + 20), store: box(H.store.x0, H.store.x1, H.store.z0, H.store.z1, H.store.y, H.store.y + H.store.h),
};
/** Distance (m) at which a space is built, and seconds it is kept once everybody has gone. */
export const NEAR: Readonly<Record<ZoneId, number>> = { deepStart: 120, deepEnd: 62, tunnel: 60, lock: 52, life: 34, cave: 40, store: 40 }, KEEP = 25;

// ---- openings ----------------------------------------------------------------------------------------------------------------------------
/** Everything else a space can be seen from: rooms of the refuge, East Street, the Deep Way. */
export type Neighbour = 'airlock' | 'spine' | 'laneD' | 'generator' | 'east' | 'way';
export interface Opening { readonly a: ZoneId | Neighbour; readonly b: ZoneId | Neighbour; readonly box: Box3; readonly open?: () => boolean; /** a shutter stands here until this space is built: plane across the way, [axis, where] */ readonly shut?: readonly [ZoneId, 'x' | 'y' | 'z', number] }
const through = (l: (typeof W.links)[number], y: number = F): Box3 => box(l[5], l[6], l[3] - l[4] / 2, l[3] + l[4] / 2, y, y + l[7]);
const G = H.goods, A = H.arch, B = D.balcony;
export const OPENINGS: readonly Opening[] = [
  { a: 'spine', b: 'lock', box: through(W.links[0]), shut: ['lock', 'x', 63.9] }, { a: 'lock', b: 'east', box: through(W.links[1]) }, { a: 'life', b: 'generator', box: through(W.links[2]), shut: ['life', 'x', 21.3] }, { a: 'laneD', b: 'cave', box: through(W.links[3]), shut: ['cave', 'x', 63.9] },
  { a: 'way', b: 'lock', box: box(66.4 - 1.3, 66.4 + 1.3, D.levelTo - 0.1, D.levelTo + 0.1, B[4], B[4] + 2.55), shut: ['lock', 'z', D.levelTo + 0.2] },
  { a: 'airlock', b: 'tunnel', box: box(WL.airlock[0], WL.airlock[1], WL.airlock[2], WL.airlock[3], F - 0.4, F + 0.04), shut: ['tunnel', 'y', F - 0.03] }, { a: 'tunnel', b: 'lock', box: box(63.4, 64.2, 47, 49.4, T.y, F), shut: ['lock', 'x', 63.8] },
  { a: 'lock', b: 'cave', box: box(A.x0, A.x1, A.z0, A.z1, F, F + A.h), shut: ['cave', 'z', 30.3] }, { a: 'cave', b: 'store', box: box(G.x0, G.x1, G.z0, G.z1, G.y, G.y + G.h), shut: ['store', 'x', 105.3] },
  { a: 'way', b: 'deepStart', box: box(-5.45, -3.15, 136.05, 139.25, -37.7, -35.2) },
  { a: 'way', b: 'deepStart', box: box(3.5, 10.5, 139.7, 142.3, -37.7, -35.15) },
  { a: 'way', b: 'deepStart', box: box(0.9, 2.4, 142.3, 142.9, -37.7, -35.45) },
  { a: 'way', b: 'deepStart', box: box(11.6, 13.1, 142.3, 142.9, -37.7, -35.45) },
  { a: 'way', b: 'deepEnd', box: box(65.25, 67.55, 90.55, 93.75, -65.2, -62.7) },
  { a: 'way', b: 'deepEnd', box: box(65.1, 67.7, 61.0, 68.0, -65.2, -62.65) },
  { a: 'way', b: 'deepEnd', box: box(67.7, 68.3, 68.75, 70.25, -65.2, -62.95) },
  { a: 'way', b: 'deepEnd', box: box(67.7, 68.3, 58.7, 60.2, -65.2, -62.95) },
];
/** The space a point is in; null anywhere else. */
export function citadelPlace(p: { x: number; y: number; z: number }): ZoneId | null {
  const L = W.vault, y = p.y - F, up = W.stairs.gardenUp, down = W.stairs.gardenDown;
  if (p.y > -38.5 && p.y < -34.5) {
    if (p.x > -5.5 && p.x < -3.1 && p.z > 136.05 && p.z < 139.25) return 'deepStart';
    if (p.x >= 3.5 && p.x <= 10.5 && p.z > 139.6 && p.z < 142.4) return 'deepStart';
    if (p.x > 0.75 && p.x < 13.25 && p.z > 142.3 && p.z < 144.85) return 'deepStart';
  }
  if (p.y > -66.0 && p.y < -62.0) {
    if (p.x > 65.2 && p.x < 67.6 && p.z > 90.55 && p.z < 93.75) return 'deepEnd';
    if (p.x > 65.0 && p.x < 67.8 && p.z >= 61.0 && p.z <= 68.0) return 'deepEnd';
    if (p.x > 67.7 && p.x < 70.25 && p.z > 58.55 && p.z < 70.45) return 'deepEnd';
  }
  if (p.y > T.y - 0.5 && p.y < T.y + 2.8 && p.x > 52.7 && p.x < 63.5 && p.z > 44.55 && p.z < 47.05) return 'tunnel';
  if (y < -0.35 && y > -3.9 && p.z > 46 && p.z < 54.6 && p.x > down[3] - 0.2 && p.x < 64.4) return 'tunnel';
  if (y <= -0.5 && y > -1.8 && p.x > POOL.x[0] - 0.2 && p.x < POOL.x[3] + 0.2 && p.z > 45.4 && p.z < 47.8) return 'lock';
  if (y < -0.35 && y > -3.9 && p.x >= 64.4 && p.x < up[4] && p.z > 46.8 && p.z < 49.6) return 'lock';
  if (y > -0.5 && y < L.crown + 0.6 && p.x > L.x0 - 0.3 && p.x < L.x1 + 0.3 && p.z > L.z0 - NOOKS.depth - 0.2 && p.z < L.z1 + 0.05) return 'lock';
  if (y > -0.5 && y < A.h + 0.5 && p.x > A.x0 - 0.2 && p.x < A.x1 + 0.2 && p.z > 31.7 && p.z <= L.z0) return 'lock';
  return cavePlace(p) ? 'cave' : storePlace(p) ? 'store' : lifePlace(p) ? 'life' : null;
}

// ---- ground ------------------------------------------------------------------------------------------------------------------------------
const feet = (r: LockRoom) => Object.values(FEET[r]).map(hole);
const pass = (id: DoorId): Region => { const d = DOORS[id]; return doorway(d.axis, d.at, d.w, d.p0, d.p1, F, { when: () => greatLock.doors[id].passable, strict: true }); };
/** The old airlock is the head of the tunnel now: its floor, round the stairwell and what stands there. */
export const HEAD = { post: { x0: 29.3, x1: 31.0, z0: 45.0, z1: 45.7 }, rack: { x0: 22.6, x1: 23.1, z0: 50.2, z1: 51.6 } } as const;

export function citadelRegions(): Region[] {
  const out: Region[] = [], Q = SHELTER.quarters, a = SHELTER.refuge.rooms.airlock, w = WL.airlock, S = W.stairs, rail = 0.12 + R;
  // head of the tunnel, down, along, and up again
  out.push(floor(a[0], a[1], a[2], a[3], F, [rectShape(w[0], w[1] + rail - 0.07, w[2] - rail, w[3] + rail), hole(HEAD.post), hole(HEAD.rack)]), strip(Q.lobby.xMin + C, Q.lobby.xMax - C, Q.lobby.zMin - C - 0.05, Q.lobby.zMax, F), pass('exit'));
  out.push(flight(S.gardenDown, stands('tunnel')), ...path(tunnelPath().filter(([x]) => x < SQ0 + 0.1), T.half - C, T.y), ...path(tunnelPath().filter(([x]) => x > SQ0 - 0.5 && x < SQ1 + 0.5), 0.1, T.y), ...path(tunnelPath().filter(([x]) => x > SQ1 - 0.1), T.half - C, T.y), flight(S.gardenUp, stands('lock')));
  // the landing: from below, from above
  const L = H.landing, l = WL.landing, m = D.mid, y1 = m[4], y2 = B[4];
  out.push(floor(L.x0, L.x1, L.z0, L.z1, F, [rectShape(L.x0 - 1, l[1], l[2] - rail, l[3] + rail), rectShape(70.9 - R, L.x1, m[2] - R, L.z1), rectShape(S.deep2[4], L.x1, S.deep2[1] - S.deep2[2] - 0.05 - R, S.deep2[1] + S.deep2[2] + 0.05 + R), ...feet('landing'), ...([[65.1, 54.7], [69.2, 54.7]] as const).map(([x, z]) => round(x, z, 0.16))]));
  out.push(strip(66.4 - 0.9, 66.4 + 0.9, D.levelTo - C - 0.05, D.levelTo + C + 0.05, y2, stands('lock')), strip(B[0] + C, B[1] + 0.45, B[2] + C, B[3] - C, y2), strip(66.4 - 0.9, 66.4 + 0.9, B[3] - C - 0.05, D.levelTo, y2));
  out.push(flight(S.deep1), strip(m[0] - C, m[1] - C, m[2] + C, m[3] - C, y1), flight(S.deep2));
  // the washing stages, and the doors between them
  { const D0 = H.dirty, P = POOL, z0 = P.z[0] + C, z1 = P.z[1] - C, half = (P.z[1] - P.z[0]) / 2, y = P.floor, K0 = CHECK;
    out.push(floor(D0.x0, DOORS.dry.p0, K0.z0, D0.z1, F, feet('dirty')), strip(D0.x0 + C, P.x[0] + 0.05, z0, K0.z0 + C + 0.05, F), flight(['x', P.zc, half, P.x[0], P.x[1], F, y]), strip(P.x[1] - 0.1, P.x[2] + 0.1, z0, z1, y), flight(['x', P.zc, half, P.x[3], P.x[2], F, y]), strip(P.x[3] - 0.05, D0.x1 - C, z0, K0.z0 + C + 0.05, F), floor(K0.x0, K0.x1, K0.z0, K0.z1, F, [hole({ x0: 84.3, x1: 85.8, z0: 52.75, z1: 53.2 })]), pass('dry')); }
  for (const r of ['scan', 'air', 'shower', 'dress'] as const) out.push(floor(H[r].x0, H[r].x1, H[r].z0, H[r].z1, F, feet(r)));
  for (const id of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'out'] as const) out.push(pass(id));
  // the clean side: concourse, its alcoves, and the ways on
  const K = H.concourse; out.push(floor(K.x0, K.x1, K.z0, K.z1, F, [...feet('concourse'), hole({ x0: TRAP.x0 - TRAP.wall, x1: TRAP.x1 + TRAP.wall, z0: DOORS.trap.p0, z1: K.z1 + 1 })]), strip(TRAP.x0 + C, TRAP.x1 - C, TRAP.z0 + C, TRAP.z1 - C, F), pass('trap'), ...NOOKS.x.map((x) => strip(x - 1.0, x + 1.0, K.z0 - 0.62, K.z0 + C + 0.05, F)));
  const [spine, east, life, lane] = W.links; out.push(doorway('x', spine[3], spine[4], spine[5], spine[6], F, stands('lock')), doorway('x', east[3], east[4], east[5], east[6], F), doorway('x', life[3], life[4], life[5], life[6], F, stands('life')), doorway('x', lane[3], lane[4], lane[5], lane[6], F, stands('cave')));
  out.push(strip(A.x0 + C, A.x1 - C, A.z0 - C - 0.05, A.z1 + C + 0.05, F, stands('cave')), strip(A.x0 + C, A.x1 - C, 31.4, A.z1 + C + 0.05, F));
  out.push(strip(G.x0 - C - 0.05, G.x1 + C + 0.05, G.z0 + J2, G.z1 - J2, G.y, stands('store')));
  out.push(...deepSecRegions(), ...gardenBypassRegions(), ...lifeRegions(), ...caveRegions(), ...storeRegions());
  return out;
}
const J2 = 0.5;
export { REST, tunnelZ };
