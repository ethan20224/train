import { PLAYER } from '../../../layout';
import { CITADEL, CITADEL_ON, SHELTER } from '../../../layoutMetro';
import { circleShape, rectShape, type Region, type Shape } from '../../../player/regions';
import { citadelRegions } from './citadel/plan';
import { shelter } from './control';
import { CHAMBERS, DW_SQUEEZES } from './deepSec/config';
import { CROWNS, SQUARE, STREET, STREET_ROUND } from './lodge/plan';
import { towerRegions, wellHole } from './tower/plan';
import { wingRegions } from './wings/plan';

/** Walkable plan and furniture footprints of the shelter (pure: navigation, tests and the builders read the same numbers). */
const C = PLAYER.wallClearance, R = PLAYER.radius;
const { way: W, gallery: G, quarters: Q, mouth: M, refuge: RF, deepWay: D } = SHELTER;

export interface Flight { readonly axis: 'x' | 'z'; /** fixed coordinate of the centre line */ readonly across: number; readonly from: number; readonly to: number; readonly yFrom: number; readonly yTo: number }
export interface Landing { readonly x: number; readonly z: number; readonly y: number; /** sides with an opening */ readonly open: ReadonlyArray<'n' | 's' | 'e' | 'w'> }
type Side = Landing['open'][number];
const toward = (a: readonly [number, number], b: readonly [number, number]): Side => (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? (b[0] > a[0] ? 'e' : 'w') : b[1] > a[1] ? 'n' : 's');

/** The last landing also opens north, into the Deep Way. */
export const LANDINGS_OLD: readonly Landing[] = W.nodes.map((n, i): Landing => ({
  x: n[0], z: n[1], y: M[1] - W.drop * i,
  open: i === W.nodes.length - 1 ? [toward(n, W.nodes[i - 1]!), 's', 'n'] : [i === 0 ? 's' : toward(n, W.nodes[i - 1]!), toward(n, W.nodes[i + 1]!)],
}));
export const FLIGHTS_OLD: readonly Flight[] = W.nodes.slice(0, -1).map((a, i): Flight => {
  const b = W.nodes[i + 1]!, axis = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 'x' : 'z', k = axis === 'x' ? 0 : 1, sg = Math.sign(b[k]! - a[k]!);
  return { axis, across: a[1 - k]!, from: a[k]! + sg * W.landing, to: b[k]! - sg * W.landing, yFrom: M[1] - W.drop * i, yTo: M[1] - W.drop * (i + 1) };
});
/** The Deep Way's runs. In the Restored station the level one ends on the balcony of the Great Lock, and the last stair down to Main Street is not there. */
export const RUNS: readonly Flight[] = D.runs.slice(0, CITADEL_ON ? 10 : 11).map(([axis, across, from, to, yFrom, yTo], i) => ({ axis, across, from, to: CITADEL_ON && i === 9 ? CITADEL.deepWay.levelTo : to, yFrom, yTo }));
/** Its square landings, likewise. */
export const PADS = D.pads.slice(0, CITADEL_ON ? 2 : 3);

/** Solid things on the floors: [x0, x1, z0, z1]. */
export interface Foot { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
export const CABINETS: Foot = { x0: 0.2, x1: 7.4, z0: G.zMax - 0.5, z1: G.zMax };
export const CHART_DESK: Foot = { x0: -2.6, x1: -0.9, z0: G.zMax - 0.75, z1: G.zMax };
/** Stools at the slot (x, z). */
export const STOOLS: ReadonlyArray<readonly [number, number]> = [[-2.9, G.zMin + 0.75], [1.6, G.zMin + 0.8]];

// ---- the refuge ----------------------------------------------------------------------------------------------------------------
/**
 * The Restored station (`?hall=grand`) has the refuge done up as a home (lodge/): the main street and the cross passage are a village street, with
 * a little square where they meet. Same rooms, same doors; only what stands on the floor of those two passages differs, and it is all below.
 */
export const VILLAGE = CITADEL_ON; // a worker has no page address: Classic's goes by its name (layoutMetro.ts)
export type RoomId = keyof typeof RF.rooms;
export interface Room { readonly id: RoomId; readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly h: number }
export const ROOMS = Object.fromEntries(Object.entries(RF.rooms).map(([id, [x0, x1, z0, z1, h]]) => [id, { id, x0, x1, z0, z1, h }])) as unknown as Readonly<Record<RoomId, Room>>;
/** Clear height of a room in the station that is loaded. */
export const crownOf = (id: RoomId): number => (VILLAGE ? CROWNS[id] : undefined) ?? ROOMS[id].h;
export type DoorKind = 'blast' | 'steel' | 'open' | 'curtain' | 'glass';
/** An opening between two rooms: `p0`..`p1` is the thickness of the wall along `axis`, `a` the room on the low side. */
export interface Door { readonly a: RoomId; readonly b: RoomId; readonly axis: 'x' | 'z'; readonly at: number; readonly w: number; readonly h: number; readonly sill: number; readonly kind: DoorKind; readonly p0: number; readonly p1: number }
export const DOORS: readonly Door[] = RF.doors.map((d): Door => {
  const [f, t, axis, at, w, h, kind] = d, A = ROOMS[f], B = ROOMS[t], hi = axis === 'x' ? 'x1' : 'z1', lo = axis === 'x' ? 'x0' : 'z0', [a, b] = A[hi] < B[lo] + 0.01 ? [A, B] : [B, A];
  // the square: the pier between street and passage is gone, the opening takes the passage's whole width
  if (VILLAGE && a.id === 'cross' && b.id === 'spine') return { a: a.id, b: b.id, axis, at: (ROOMS.cross.x0 + ROOMS.cross.x1) / 2, w: 2.5, h: 2.9, sill: 0, kind, p0: a[hi], p1: b[lo] };
  return { a: a.id, b: b.id, axis, at, w, h, sill: d.length > 7 ? (d as readonly unknown[])[7] as number : 0, kind, p0: a[hi], p1: b[lo] };
});

const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
const P = Q.plant;
/** Folding cots for a crowded night, on the wall of the main street: hinge line, `n` per tier, pitch along x, folded depth and width when down. */
export const COTS = { n: 3, pitch: 2.14, x0: 22.96, z: RF.rooms.spine[2], tiers: [0.46, 1.52] as readonly number[], width: 0.82, length: 1.96 } as const;
/** Two-tier bunks: footprint and which long side is open (the curtain side): n, s, e, w. */
export interface Bunk extends Foot { readonly open: Side }
const row = (xs: readonly number[], z0: number, z1: number, open: Side): Bunk[] => xs.map((x) => ({ ...f(x, x + 2.02, z0, z1), open }));
export const BUNKS_A: readonly Bunk[] = [...row([41.8, 43.92], 38.88, 39.8, 's'), ...row([48.1, 50.22, 52.34], 38.88, 39.8, 's'), ...row([41.8, 43.92], 32.4, 33.32, 'n'), ...row([49.5, 51.62], 32.4, 33.32, 'n')];
export const BUNKS_B: readonly Bunk[] = ([[41.8, 26.78, 'e'], [45.5, 26.78, 'w'], [50.0, 26.78, 'e'], [54.08, 26.78, 'w'], [41.8, 21.4, 'e'], [45.5, 21.4, 'w'], [48.6, 21.4, 'w'], [54.08, 21.4, 'w']] as const).map(([x, z, open]) => ({ ...f(x, x + 0.92, z, z + 2.02), open }));
/** Everything a person walks round, room by room. The builders put their pieces on exactly these. */
export const FURN = {
  airlock: { stalls: f(22.6, 24.9, 46.2, 51.2), suits: f(29.2, 31.0, 46.9, 51.4), post: f(29.3, 31.0, 45.0, 45.7) },
  spine: { cots: f(21.6, 28.3, 40.4, 41.35), stores: f(41.9, 45.3, 43.9, 44.4), cart: f(48.6, 50.7, 43.45, 44.4), bench2: f(50.6, 54.6, 40.4, 40.9), tubs: f(61.9, 63.6, 40.4, 41.1), chair: f(21.6, 22.6, 43.3, 44.4) },
  canteen: { t0: f(32.9, 36.7, 45.95, 47.55), t1: f(32.9, 36.7, 49.65, 51.25), t2: f(41.4, 44.6, 45.95, 47.55), t3: f(41.4, 44.6, 49.65, 51.25), radiogram: f(31.6, 32.2, 47.8, 49.4), ledge: f(46.4, 46.8, 45.9, 49.3) },
  kitchen: { range: f(48.3, 52.1, 51.3, 52.2), sink: f(49.0, 52.4, 45.0, 45.7), table: f(49.5, 51.9, 47.7, 48.8), hatch: f(47.4, 48.0, 45.9, 49.3), dresser: f(53.4, 54.0, 50.0, 52.2) },
  pantry: { east: f(61.0, 61.6, 45.2, 52.0), north: f(54.8, 60.6, 51.6, 52.2), middle: f(56.4, 59.6, 48.9, 49.9), sacks: f(54.6, 56.4, 45.0, 46.7), water: f(59.6, 60.7, 45.0, 46.2) },
  command: { plot: f(27.2, 32.4, 31.5, 34.5), gauges: f(21.6, 22.95, 28.2, 38.4), logs: f(24.0, 27.6, 39.0, 39.8), exchange: f(32.2, 37.4, 38.95, 39.8), roster: f(30.4, 33.0, 26.6, 27.1), east: f(37.45, 38.0, 35.6, 38.4) },
  radio: { sets: f(21.6, 29.2, 20.4, 21.35), files: f(29.35, 30.0, 22.4, 25.6) },
  gym: { bars: f(31.9, 34.0, 20.4, 20.65), rack: f(30.6, 31.5, 21.0, 23.4), box: f(33.4, 34.9, 25.1, 26.0), bike: f(35.4, 36.9, 20.5, 21.4) },
  cross: {},
  generator: { set0: f(26.0, 33.4, 11.3, 13.5), set1: f(26.0, 33.4, 15.7, 17.9), board: f(21.6, 22.25, 12.0, 18.4), tank: f(34.8, 37.6, 18.0, 19.8), bench: f(35.4, 38.0, 10.0, 10.8) },
  plant: { ...Object.fromEntries([3.3, 5.3, 7.3].map((z, i) => [`drum${i}`, f(P.xMax - 1.75, P.xMax, P.zMin + z - 0.75, P.zMin + z + 0.75)])), fan: f(P.xMin + 0.35, P.xMin + 2.45, P.zMin, P.zMin + 2.3) } as Readonly<Record<string, Foot>>,
  tanks: { pump: f(28.6, 31.2, 7.7, 9.0), basin: f(33.2, 35.4, 8.5, 9.4), mains: f(27.7, 37.0, 0, 1.4), riser: f(27.7, 28.2, 0, 4.0) },
  workshop: { bench: f(35.2, 44.4, -8.0, -7.2), lathe: f(34.4, 35.4, -6.2, -3.4), shelf: f(44.85, 45.4, -6.4, -2.0), table: f(38.4, 41.2, -5.2, -4.0) },
  dormA: { table: f(50.6, 51.9, 35.6, 36.6), lockers: f(54.45, 55.0, 33.8, 38.4), chest: f(41.8, 42.4, 35.3, 37.0) },
  family: { shelf: f(63.2, 63.6, 32.8, 37.4), piano: f(61.2, 62.8, 39.1, 39.8), desks: f(56.9, 58.3, 34.0, 36.4), sofa: f(55.6, 58.0, 38.9, 39.8), den: f(61.4, 63.0, 32.4, 33.9) },
  laneC: { bench: f(52.4, 55.0, 29.4, 29.85), prams: f(62.2, 63.6, 29.6, 31.4) },
  dormB: { chest: f(43.6, 44.6, 28.2, 28.8), chest2: f(52.1, 53.1, 28.2, 28.8), chest3: f(43.6, 44.6, 21.4, 22.0) },
  quiet: { ...Object.fromEntries([24.5, 25.7, 26.9].flatMap((z, i) => [[`l${i}`, f(56.4, 58.7, z, z + 0.45)], [`r${i}`, f(60.5, 62.8, z, z + 0.45)]])), table: f(58.5, 60.7, 21.4, 22.2) } as Readonly<Record<string, Foot>>,
  laneD: { bench: f(42.9, 45.0, 20.35, 20.8), linen: f(62.9, 63.6, 18.8, 20.4) },
  infirmary: { bed0: f(42.6, 43.55, 10.4, 12.5), bed1: f(44.9, 45.85, 10.4, 12.5), bed2: f(47.2, 48.15, 10.4, 12.5), cabinet: f(51.1, 51.6, 11.2, 14.8), desk: f(48.6, 50.6, 17.1, 17.8), sink: f(41.8, 42.35, 14.6, 16.4), trolley: f(49.0, 49.9, 13.0, 13.6) },
  wash: { showers: f(52.2, 57.6, 10.4, 12.0), basins: f(52.2, 52.85, 12.9, 17.0), closets: f(56.1, 57.6, 12.9, 17.2) },
  laundry: { coppers: f(58.2, 62.3, 10.4, 11.4), iron: f(59.0, 60.7, 13.7, 14.4), shelf: f(63.0, 63.6, 12.4, 17.0) },
  farm: { a: f(44.2, 62.4, 0.4, 1.3), b: f(44.6, 61.6, 3.05, 4.05), c: f(44.6, 61.6, 6.15, 7.15), d: f(44.2, 62.4, 8.9, 9.8), pot: f(41.8, 42.5, 6.6, 9.2) },
} as const satisfies Record<RoomId, Readonly<Record<string, Foot>>>;
/** Round things (x, z, radius). */
export const ROUND = {
  command: { periscope: [35.0, 29.5, 0.85] }, gym: { bag: [32.5, 24.6, 0.24] }, tanks: { t0: [30.3, 2.35, 1.95], t1: [34.7, 2.35, 1.95] }, radio: { chair0: [23.6, 21.95, 0.24], chair1: [26.9, 21.95, 0.24] },
  dormA: { chair0: [50.1, 36.1, 0.22], chair1: [52.4, 36.1, 0.22] }, infirmary: { stool: [49.6, 16.6, 0.2] },
} as const satisfies Partial<Record<RoomId, Readonly<Record<string, readonly [number, number, number]>>>>;
type Round = readonly [number, number, number];
export { SQUARE, STREET, STREET_ROUND };
/** The wall radio on the square: where its music comes from. */
export const RADIO = [45.15, Q.y + 1.62, 44.2] as const;
/** What people walk round in a room of the station that is loaded. */
export const feetOf = (id: RoomId): Readonly<Record<string, Foot>> => (VILLAGE && (id === 'spine' || id === 'cross' || id === 'laneD') ? STREET[id] : FURN[id]);
export const roundOf = (id: RoomId): Readonly<Record<string, Round>> => (VILLAGE && id === 'spine' ? STREET_ROUND.spine : (ROUND as Partial<Record<RoomId, Readonly<Record<string, Round>>>>)[id] ?? {});
/** Filter drums along the plant's east wall; the fan at its south end, facing the way in. */
export const FILTERS: readonly Foot[] = [0, 1, 2].map((i) => FURN.plant[`drum${i}`]!);
export const FAN: Foot = FURN.plant.fan!;

const hole = (k: Foot): Shape => rectShape(k.x0 - R, k.x1 + R, k.z0 - R, k.z1 + R);
/** Side clearance in the refuge's doorways: they are narrow, and their jambs are bare concrete. */
const J = 0.3;

function wayRegions(): Region[] {
  const out: Region[] = [], h = D.half - C, p = D.pad - C;
  const span = (r: Flight, lo: number, hi: number, more?: Partial<Pick<Region, 'when' | 'strict'>>): Region => {
    const flat = r.yFrom === r.yTo;
    return {
      ...more,
      ...(r.axis === 'x' ? { xMin: lo, xMax: hi, zMin: r.across - h, zMax: r.across + h } : { xMin: r.across - h, xMax: r.across + h, zMin: lo, zMax: hi }),
      y: r.yTo, ...(flat ? {} : { ramp: { axis: r.axis, from: r.from, to: r.to, yFrom: r.yFrom, yTo: r.yTo } }),
    };
  };
  for (const [i, r] of RUNS.entries()) {
    const lo = VILLAGE && i === 9 ? r.to + 0.3 : Math.min(r.from, r.to) - C - 0.05 /* the way on to the balcony waits for the hall */, hi = Math.max(r.from, r.to) + C + 0.05;
    if (VILLAGE && i === 0) {
      const vc = CHAMBERS.vcStart;
      out.push(span(r, lo, vc.doors.a.p0 - C + 0.05, { when: () => shelter.wayBuilt, strict: true })); // a bulkhead stands in the first opening until the Deep Way stands
      out.push(span(r, vc.doors.b.p1 + C - 0.05, hi));
    } else if (VILLAGE && i === 1) {
      const sq = DW_SQUEEZES.dwSq1;
      out.push(span(r, lo, sq.s0 - C + 0.05), span(r, sq.s1 + C - 0.05, hi));
    } else if (VILLAGE && i === 8) {
      out.push(span(r, CHAMBERS.vcMid.doors.a.p1 + C - 0.05, hi));
    } else if (VILLAGE && i === 9) {
      const vc = CHAMBERS.vcMid, sq = DW_SQUEEZES.dwSq2;
      out.push(span(r, vc.doors.a.p1 + C - 0.05, hi), span(r, sq.s1 + C - 0.05, vc.doors.b.p0 - C + 0.05), span(r, lo, sq.s0 - C + 0.05));
    } else {
      out.push(span(r, lo, hi, i === 0 ? { when: () => shelter.wayBuilt, strict: true } : undefined)); // a bulkhead stands in the first opening until the Deep Way stands
    }
  }
  for (const [x, z, y] of PADS) out.push({ xMin: x - p, xMax: x + p, zMin: z - p, zMax: z + p, y });
  if (VILLAGE) return out; // the last landing is the Great Lock's (citadel/plan.ts)
  const S = ROOMS.spine, x1 = D.pads[2]![0] - D.pad;
  out.push({ xMin: S.x1 - C - 0.05, xMax: x1 + C + 0.05, zMin: D.door.z - D.door.w / 2 + J, zMax: D.door.z + D.door.w / 2 - J, y: Q.y });
  return out;
}
export function refugeRegions(): Region[] {
  const out: Region[] = Object.values(ROOMS).filter((r) => !(VILLAGE && r.id === 'airlock')).map((r): Region => ({
    xMin: r.x0 + C, xMax: r.x1 - C, zMin: r.z0 + C, zMax: r.z1 - C, y: Q.y,
    holes: [...Object.values(feetOf(r.id)).map(hole), ...Object.values(roundOf(r.id)).map(([x, z, q]) => circleShape(x, z, q + R)), ...(r.id === 'spine' ? [wellHole()] : [])],
  }));
  for (const d of DOORS) {
    if (d.kind === 'glass' || (VILLAGE && d.a === 'spine' && d.b === 'airlock')) continue; // Restored: the head of the garden tunnel, and a door that only opens outward (citadel/plan.ts)
    const u0 = d.at - d.w / 2 + J, u1 = d.at + d.w / 2 - J, v0 = d.p0 - C - 0.05, v1 = d.p1 + C + 0.05;
    out.push(d.axis === 'x' ? { xMin: v0, xMax: v1, zMin: u0, zMax: u1, y: Q.y } : { xMin: u0, xMax: u1, zMin: v0, zMax: v1, y: Q.y });
  }
  if (!VILLAGE) out.push({ xMin: Q.lobby.xMin + C, xMax: Q.lobby.xMax - C, zMin: Q.lobby.zMin - C - 0.05, zMax: Q.lobby.zMax, y: Q.y });
  return out;
}

/** Always walkable once reached: the tunnels, the gallery and the refuge (the doors are dynamic regions in control.ts; the first length of the service way, where its blast door closes, is in seal/plan.ts). */
export function shelterRegions(): Region[] {
  const out: Region[] = [];
  const h = W.half - C, L = W.landing - C;
  out.push({ xMin: M[0] - (SHELTER.mouthHalf - C), xMax: M[0] + (SHELTER.mouthHalf - C), zMin: M[2] + 0.4, zMax: M[2] + 1.0 + C + 0.05, y: M[1] });
  for (const l of LANDINGS_OLD) out.push({ xMin: l.x - L, xMax: l.x + L, zMin: l.z - L, zMax: l.z + L, y: l.y });
  for (const f of FLIGHTS_OLD) {
    const lo = Math.min(f.from, f.to) - C - 0.05, hi = Math.max(f.from, f.to) + C + 0.05;
    out.push({
      ...(f.axis === 'x' ? { xMin: lo, xMax: hi, zMin: f.across - h, zMax: f.across + h } : { xMin: f.across - h, xMax: f.across + h, zMin: lo, zMax: hi }),
      y: f.yTo, ramp: { axis: f.axis, from: f.from, to: f.to, yFrom: f.yFrom, yTo: f.yTo },
    });
  }
  const d = G.door;
  out.push({ xMin: d.x - 0.25, xMax: d.x + 0.25, zMin: G.zMax - C - 0.05, zMax: W.nodes[W.nodes.length - 1]![1] - L + 0.05, y: G.y });
  out.push({
    xMin: G.xMin + C, xMax: G.boardX - 0.35 - C, zMin: G.zMin + 0.32, zMax: G.zMax - C, y: G.y,
    holes: [rectShape(G.lever.x - G.lever.r - R, G.lever.x + G.lever.r + R, G.zMin, G.lever.z + G.lever.r + 0.12), hole(CABINETS), hole(CHART_DESK), ...STOOLS.map(([x, z]) => circleShape(x, z, 0.17 + R))],
  });
  out.push(...wayRegions(), ...refugeRegions(), ...towerRegions(), ...wingRegions(), ...(VILLAGE ? citadelRegions() : []));
  return out;
}
