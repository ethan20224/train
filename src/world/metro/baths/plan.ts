import { PLAYER } from '../../../layout';
import { BATHS, HALCYON, SHELL, halcyonPoint } from '../../../layoutMetro';
import { boundsOf, obbShape, type Region, type Shape } from '../../../player/regions';

/**
 * Plan of the Baths (pure, no three.js: navigation, tests, the lightmap baker and the geometry all read the same numbers).
 * Everything is a box in hall-local (s, y, t) coordinates; `faces` lists the sides anybody can see, so nothing hidden is baked or drawn.
 */
export type Face = 's-' | 's+' | 'y-' | 'y+' | 't-' | 't+';
/** Surface kind: stacked wall stone, honed floor slabs, board-marked concrete ceiling. */
export type Kind = 'wall' | 'floor' | 'ceil';
export interface Solid { readonly id: string; readonly b: readonly [s0: number, s1: number, y0: number, y1: number, t0: number, t1: number]; readonly faces: readonly Face[]; readonly kind: Kind }
/** Daylight slot in a ceiling: opening rectangle at height y, `gain` = brightness relative to the main slots. */
export interface Slot { readonly s0: number; readonly s1: number; readonly t0: number; readonly t1: number; readonly y: number; readonly gain: number }

const { room, entry: E, passage: P } = BATHS;
const [S0, S1] = room.s, [T0, T1] = room.t;
const F = room.floorY, TY = room.terraceY, CE = room.ceilingY, PC = P.ceilingY;
const L_HALL = HALCYON.halfLength + HALCYON.portalExtra;
const COLS = Math.round((2 * L_HALL) / SHELL.panelW);
const wallJoint = (i: number): number => -L_HALL + (2 * L_HALL * i) / COLS;

/** The fluted glass: s range (whole stone columns of the hall wall) and its vertical joints. */
export const GLASS_S: readonly [number, number] = [wallJoint(BATHS.glass.cols[0]), wallJoint(BATHS.glass.cols[1])];
export const GLASS_JOINTS: readonly number[] = Array.from({ length: BATHS.glass.cols[1] - BATHS.glass.cols[0] + 1 }, (_, i) => wallJoint(BATHS.glass.cols[0] + i));
const HALL_T = HALCYON.hallHalfWidth;

/** Clear openings the Halcyon hall's north-west wall leaves for the Baths: [s0, s1, y0, y1]. */
export const BATHS_WALL_OPENINGS: ReadonlyArray<readonly [number, number, number, number]> = [
  [GLASS_S[0], GLASS_S[1], BATHS.glass.y0, BATHS.glass.y1],
  [E.s[0], E.s[1], E.soffitY, E.headY],
];

// ---- stairs ------------------------------------------------------------------------------------------------------------------

export const RISER = (E.deckY - HALCYON.topY) / E.risers;
export const GOING = (E.tTop - E.tFoot) / (E.risers - 1);
/** Tread k (1 .. risers - 1) of the platform stair: t range and height. The deck is the last riser. */
export const platformTreads = (): Array<{ t0: number; t1: number; y: number }> =>
  Array.from({ length: E.risers - 1 }, (_, i) => ({ t0: E.tFoot + i * GOING, t1: E.tFoot + (i + 1) * GOING, y: HALCYON.topY + (i + 1) * RISER }));
/** The inner stair comes down toward -s from the passage's turn (s = entry.s[0]) to the hall floor. */
export const STAIR_FOOT_S = E.s[0] - (E.risers - 1) * GOING;
export const innerTreads = (): Array<{ s0: number; s1: number; y: number }> =>
  Array.from({ length: E.risers - 1 }, (_, i) => ({ s0: STAIR_FOOT_S + i * GOING, s1: STAIR_FOOT_S + (i + 1) * GOING, y: F + (i + 1) * RISER }));

// ---- solids ------------------------------------------------------------------------------------------------------------------

const [A1, A2, B, C] = BATHS.pools as [typeof BATHS.pools[0], typeof BATHS.pools[0], typeof BATHS.pools[0], typeof BATHS.pools[0]];
/** Monoliths and the hot chamber (s, t). */
const K1 = { s0: 32.0, t0: 17.6 }, K2 = { s: [16.6, 18.8], t: [18.4, 22.0] } as const, K3 = { s1: A1.s[0], t1: 13.6 };
const CH = { s1: 14.6, t0: 18.9, inS: [5.6, 13.6], inT: [19.9, 25.9], doorT: [20.6, 22.2], doorY: -79.15 } as const;
const STEP_T = [18.2, 18.56, 18.92] as const;
export const BRIDGE_B = { s: [24.3, 25.9] as const, thick: 0.2 };
const FB = F - 0.5, WB = F - 0.4;

const solid = (id: string, s0: number, s1: number, y0: number, y1: number, t0: number, t1: number, faces: string, kind: Kind = 'wall'): Solid =>
  ({ id, b: [s0, s1, y0, y1, t0, t1], faces: faces.split(' ').filter(Boolean) as Face[], kind });

const benches: Solid[] = [
  solid('benchView', 9.4, 13.6, F, F + 0.45, 18.3, CH.t0, 's- s+ y+ t-', 'floor'),
  solid('benchBack1', 19.9, 23.4, TY, TY + 0.44, T1 - 0.55, T1, 's- s+ y+ t-', 'floor'),
  solid('benchBack2', 26.8, 30.3, TY, TY + 0.44, T1 - 0.55, T1, 's- s+ y+ t-', 'floor'),
  solid('benchHot', 12.95, CH.inS[1], TY, TY + 0.44, 22.6, 25.6, 's- t- t+ y+', 'floor'),
];
export const BENCHES: readonly Solid[] = benches;

const solids: Solid[] = [
  // enclosure
  solid('backWall', S0 - 1, S1, FB, CE + 1, T1, T1 + 1, 't-'),
  solid('endWall', S0 - 1, S0, FB, CE + 1, T0 - 0.35, T1 + 1, 's+'),
  solid('lintel', GLASS_S[0], GLASS_S[1], BATHS.glass.y1, CE + 1, HALL_T + 0.08, T0, 'y- t+'),
  solid('pierNear', GLASS_S[1], S1, FB, CE + 1, HALL_T + 0.08, T0, 's- t+'),
  solid('pierFar', S0, GLASS_S[0], FB, CE + 1, HALL_T + 0.08, T0, 's+'),
  solid('sill', GLASS_S[0], GLASS_S[1], FB, F - 0.02, HALL_T + 0.08, T0, 'y+', 'floor'),
  solid('ceiling', S0, S1, CE, CE + 1, T0, T1, 'y-', 'ceil'),
  // entry passage and inner stair
  solid('entryWall', S1, E.s[0], FB, CE + 1, HALL_T + 0.1, P.tTurn[0], 's- s+ t+'),
  solid('stairWall', S1, E.s[1] + 1, FB, CE + 1, P.tTurn[1], T1 + 1, 's- t-'),
  solid('passageEnd', E.s[1], E.s[1] + 1, E.soffitY, CE + 1, HALL_T + 0.1, P.tTurn[1], 's-'),
  solid('passageFloor', E.s[0], E.s[1], E.soffitY, E.deckY, HALL_T, P.tTurn[1], 'y+', 'floor'),
  solid('passageCeil', S1, E.s[1], PC, CE + 1, HALL_T + 0.1, P.tTurn[1], 'y- s-', 'ceil'),
  // floor at the pools
  solid('floorNiche', S0, K3.s1, FB, F, K3.t1, CH.t0, 'y+ s+', 'floor'),
  solid('promenade', K3.s1, A2.s[1], FB, F, A1.t[1], STEP_T[0], 'y+ t-', 'floor'),
  solid('promenadeBench', K3.s1, CH.s1, FB, F, STEP_T[0], CH.t0, 'y+', 'floor'),
  solid('causeway', A1.s[1], A2.s[0], FB, F, T0, A1.t[1], 'y+ s- s+', 'floor'),
  solid('arrival', A2.s[1], STAIR_FOOT_S + 0.4, FB, F, T0, STEP_T[0], 'y+ s-', 'floor'),
  // three steps and the terrace around the second pool
  solid('step1', CH.s1, K1.s0, FB, F + (TY - F) / 3, STEP_T[0], STEP_T[1], 'y+ t-', 'floor'),
  solid('step2', CH.s1, K1.s0, FB, F + (2 * (TY - F)) / 3, STEP_T[1], STEP_T[2], 'y+ t-', 'floor'),
  solid('terraceFront', CH.s1, K1.s0, FB, TY, STEP_T[2], B.t[0], 'y+ t- t+', 'floor'),
  solid('terraceWest', CH.s1, B.s[0], FB, TY, B.t[0], B.t[1], 'y+ s+', 'floor'),
  solid('terraceEast', B.s[1], K1.s0, FB, TY, B.t[0], B.t[1], 'y+ s-', 'floor'),
  solid('terraceBack', CH.s1, K1.s0, FB, TY, B.t[1], T1, 'y+ t-', 'floor'),
  solid('slabBridge', BRIDGE_B.s[0], BRIDGE_B.s[1], TY - BRIDGE_B.thick, TY, B.t[0], B.t[1], 'y+ s- s+', 'floor'),
  // monoliths
  solid('blockArrival', K1.s0, S1, WB, CE, K1.t0, T1, 's- t-'),
  solid('blockTerrace', K2.s[0], K2.s[1], WB, CE, K2.t[0], K2.t[1], 's- s+ t- t+'),
  solid('blockFar', S0, K3.s1, WB, CE, T0, K3.t1, 's+ t+'),
  // hot chamber
  solid('chamberFront', S0, CH.s1, WB, CE, CH.t0, CH.inT[0], 't- t+ s+'),
  solid('chamberSideA', CH.inS[1], CH.s1, WB, CE, CH.inT[0], CH.doorT[0], 's- s+ t+'),
  solid('chamberSideB', CH.inS[1], CH.s1, WB, CE, CH.doorT[1], T1, 's- s+ t-'),
  solid('chamberLintel', CH.inS[1], CH.s1, CH.doorY, CE, CH.doorT[0], CH.doorT[1], 'y- s- s+'),
  solid('chamberEnd', S0, CH.inS[0], WB, CE, CH.inT[0], T1, 's+'),
  solid('chamberBack', CH.inS[0], CH.inS[1], WB, CE, CH.inT[1], T1, 't-'),
  solid('hotFront', CH.inS[0], CH.s1, FB, TY, CH.inT[0], C.t[0], 'y+ t+', 'floor'),
  solid('hotEntry', C.s[1], CH.s1, FB, TY, C.t[0], C.t[1], 'y+ s-', 'floor'),
  solid('hotFar', CH.inS[0], C.s[0], FB, TY, C.t[0], C.t[1], 'y+ s+', 'floor'),
  solid('hotBack', CH.inS[0], CH.inS[1], FB, TY, C.t[1], CH.inT[1], 'y+ t-', 'floor'),
  ...benches,
];
/** Tall boxes first (`TALL` of them): rays going up from a floor only need those. */
const isTall = (s: Solid): boolean => s.b[3] > TY + 0.1;
export const SOLIDS: readonly Solid[] = [...solids.filter(isTall), ...solids.filter((s) => !isTall(s))];
export const TALL = solids.filter(isTall).length;

/** Narrow openings between the ceiling slabs. */
export const SLOTS: readonly Slot[] = [
  { s0: CH.s1, s1: K1.s0, t0: T1 - 0.13, t1: T1 - 0.005, y: CE, gain: 1 },                   // down the back wall
  { s0: K1.s0 - 0.13, s1: K1.s0 - 0.005, t0: T0 + 0.6, t1: T1 - 0.13, y: CE, gain: 0.95 },      // down the arrival block, across the water
  { s0: S0 + 0.13, s1: K1.s0 - 0.13, t0: 17.86, t1: 17.98, y: CE, gain: 0.7 },                // along the promenade
  { s0: 20.04, s1: 20.16, t0: T0 + 0.25, t1: 17.86, y: CE, gain: 0.85 },                      // over the causeway
  { s0: S0 + 0.005, s1: S0 + 0.13, t0: K3.t1, t1: CH.t0, y: CE, gain: 1 },                    // down the valve wall
  { s0: 9.04, s1: 9.16, t0: CH.inT[0], t1: CH.inT[1], y: CE, gain: 0.55 },                    // over the hot pool
  { s0: STAIR_FOOT_S + 0.5, s1: E.s[1] - 0.2, t0: P.tTurn[1] - 0.12, t1: P.tTurn[1] - 0.005, y: PC, gain: 1.7 }, // down the stair wall
];
export const SLOT_DEPTH = 0.5;

/** Submerged steps into the near long pool (visible under water, not walkable): [s0, s1, top y below the water]. */
export const WET_STEPS: ReadonlyArray<readonly [number, number, number]> = [[A2.s[1] - 0.42, A2.s[1], 0.24], [A2.s[1] - 0.84, A2.s[1] - 0.42, 0.52], [A2.s[1] - 1.26, A2.s[1] - 0.84, 0.8]];

/** Bronze level staffs at the pool edges: (s, foot y, t). They light up in reserve mode. */
export const LEVEL_STAFFS: ReadonlyArray<readonly [number, number, number]> = [
  [A2.s[1] + 0.16, F, A2.t[1] - 0.12], [A1.s[1] + 0.14, F, A1.t[1] - 0.14], [A2.s[0] - 0.14, F, A2.t[1] - 0.14],
  [B.s[1] + 0.16, TY, B.t[1] - 0.14], [C.s[1] - 0.2, TY, C.t[0] - 0.16],
];
/** Hand wheels on the valve wall (s = room.s[0]): (t, y). */
export const VALVES: ReadonlyArray<readonly [number, number]> = [[15.1, F + 1.32], [16.25, F + 1.32], [17.4, F + 1.32]];

// ---- navigation --------------------------------------------------------------------------------------------------------------

const Cl = PLAYER.wallClearance;
const [ux, uz] = HALCYON.dir;
const box = (s0: number, s1: number, t0: number, t1: number): Shape & { kind: 'obb' } => {
  const [cx, cz] = halcyonPoint((s0 + s1) / 2, (t0 + t1) / 2);
  return obbShape(cx, cz, ux, uz, (s1 - s0) / 2, (t1 - t0) / 2) as Shape & { kind: 'obb' };
};
const flat = (y: number, s0: number, s1: number, t0: number, t1: number, holes?: readonly Shape[]): Region => {
  const obb = box(s0, s1, t0, t1);
  return { ...boundsOf(obb), y, obb, ...(holes ? { holes } : {}) };
};
/** Rectangle grown by the player clearance: a solid or a pool edge as a hole. */
const keep = (s0: number, s1: number, t0: number, t1: number, c: number = Cl): Shape => box(s0 - c, s1 + c, t0 - c, t1 + c);

/** Hole in the Halcyon platform region: the solid mass of the entry stair (open at its foot). */
export const bathsPlatformHole = (): Shape => box(E.s[0] - Cl, E.s[1] + Cl, E.tFoot, E.tTop + 0.1 + Cl);

/** Every walkable surface of the Baths: platform stair, bridge, passage, inner stair, hall floor, steps, terrace, slab bridge, hot chamber. */
export function bathsRegions(): Region[] {
  const s0 = E.s[0] + Cl, s1 = E.s[1] - Cl, e = 0.012;
  const bench = (id: string): Shape => { const b = benches.find((x) => x.id === id)!.b; return keep(b[0], b[1], b[4], b[5], 0.3); };
  const block = keep(K2.s[0], K2.s[1], K2.t[0], K2.t[1]);
  const steps: Region[] = [[STEP_T[0], STEP_T[1], 1], [STEP_T[1], STEP_T[2], 2]].map(([a, b, k]) =>
    flat(F + ((TY - F) * k!) / 3, CH.s1 + Cl, K1.s0 - Cl, a! - e, b! + e, [block]));
  return [
    ...platformTreads().map((q) => flat(q.y, s0, s1, q.t0 - e, q.t1 + e)),
    flat(E.deckY, s0, s1, E.tTop - e, P.tTurn[1] - Cl),
    // the turn at the head of the inner stair
    flat(E.deckY, E.s[0] - e, s1, P.tTurn[0] + Cl, P.tTurn[1] - Cl),
    ...innerTreads().map((q) => flat(q.y, q.s0 - e, q.s1 + e, P.tTurn[0] + Cl, P.tTurn[1] - Cl)),
    // hall floor: arrival, promenade, niche with the valve wall, causeway to the glass
    flat(F, S1 - 0.5, STAIR_FOOT_S + e, P.tTurn[0] + Cl, P.tTurn[1] - Cl),
    flat(F, A2.s[1] + Cl, S1 - Cl, T0 + Cl, K1.t0 - Cl),
    flat(F, S0 + Cl, A2.s[1] + Cl + e, A1.t[1] + Cl, STEP_T[0] + e, [keep(S0, K3.s1, T0, K3.t1), bench('benchView')]),
    flat(F, A2.s[1] - 1, K1.s0 - Cl, A1.t[1] + Cl, STEP_T[0] + e),
    flat(F, S0 + Cl, K3.s1 - Cl, K3.t1 + Cl, A1.t[1] + Cl + e),
    flat(F, S0 + Cl, CH.s1, STEP_T[0] - e, CH.t0 - Cl, [bench('benchView')]),
    flat(F, A1.s[1] + Cl, A2.s[0] - Cl, T0 + 0.25, A1.t[1] + Cl + e),
    ...steps,
    // terrace around its pool, the slab bridge over it
    flat(TY, CH.s1 + Cl, K1.s0 - Cl, STEP_T[2] - e, T1 - Cl, [block, keep(B.s[0], B.s[1], B.t[0], B.t[1]), bench('benchBack1'), bench('benchBack2')]),
    flat(TY, BRIDGE_B.s[0] + 0.3, BRIDGE_B.s[1] - 0.3, B.t[0] - Cl - e, B.t[1] + Cl + e),
    // hot chamber: doorway and the ledge around the pool
    flat(TY, CH.inS[1] - Cl - e, CH.s1 + Cl + e, CH.doorT[0] + 0.35, CH.doorT[1] - 0.35),
    flat(TY, CH.inS[0] + Cl, CH.inS[1] - Cl, CH.inT[0] + Cl, CH.inT[1] - Cl, [keep(C.s[0], C.s[1], C.t[0], C.t[1]), bench('benchHot')]),
  ];
}
