import { PLAYER } from '../../../../layout';
import { ESCALATOR, OCULUS, SEAL, SHELTER, THRESHOLD } from '../../../../layoutMetro';
import { boundsOf, circleShape, obbShape, type Region } from '../../../../player/regions';

/** Where people walk through and behind the seal (pure: navigation, tests and the builders read the same numbers). */
const C = PLAYER.wallClearance, M = SHELTER.mouth, W = SHELTER.way;
export const STAIR = SEAL.stair;
const TAU = Math.PI * 2, DEG = Math.PI / 180;

// ---- the escape stair --------------------------------------------------------------------------------------------------------------
/** Azimuths about the shaft: flat floor at the foot (over the lobby) and at the top (where the passage leaves), as [from, to]; the stair climbs from one to the other. */
export const FOOT_ARC = [-138 * DEG, -92 * DEG] as const;
export const TOP_ARC = [STAIR.turns * TAU - 66 * DEG, STAIR.turns * TAU - 22 * DEG] as const;
const RISE = STAIR.yTop - STAIR.yFoot, SWEEP = TOP_ARC[0] - FOOT_ARC[1];
export const STEPS = Math.round(RISE / 0.18);
/** Turn and rise of one step. */
export const STEP = { turn: SWEEP / STEPS, rise: RISE / STEPS } as const;
export const stairY = (a: number): number => STAIR.yFoot + RISE * Math.min(1, Math.max(0, (a - FOOT_ARC[1]) / SWEEP));

/** The passage: from the shaft to the door in the Threshold's wall; `at(r, side)` is a point r metres from the oculus axis. */
const [px, pz] = [Math.cos(STAIR.azimuth), Math.sin(STAIR.azimuth)];
export const passageAt = (r: number, side = 0): [number, number] => [OCULUS.cx + r * px - side * pz, OCULUS.cz + r * pz + side * px];
export const PASSAGE = { from: THRESHOLD.rOuter, to: Math.hypot(STAIR.cx - OCULUS.cx, STAIR.cz - OCULUS.cz) - STAIR.wall } as const;

// ---- wickets -----------------------------------------------------------------------------------------------------------------------
export type WicketId = 'tunnel' | 'stairTop' | 'stairFoot';
/** A hand-worked door: middle of the way through on the floor, unit normal out of the shelter (toward the public side), side its hinges are on seen along it. */
export interface WicketPose { readonly id: WicketId; readonly x: number; readonly y: number; readonly z: number; readonly nx: number; readonly nz: number }
/** Radius of the plane of the door in the Threshold's wall. */
export const TOP_DOOR_R = THRESHOLD.rOuter + 0.32;
const FOOT_X = (STAIR.lobby.xMin + STAIR.lobby.xMax) / 2;
/** z of the wicket at the foot: behind the stone leaf. */
export const FOOT_DOOR_Z = STAIR.lobby.zMin + 0.85;
export const WICKETS: readonly WicketPose[] = [
  { id: 'tunnel', x: M[0], y: M[1], z: SEAL.tunnel.z, nx: 0, nz: -1 },
  { id: 'stairTop', x: passageAt(TOP_DOOR_R)[0], y: STAIR.yTop, z: passageAt(TOP_DOOR_R)[1], nx: -px, nz: -pz },
  { id: 'stairFoot', x: FOOT_X, y: STAIR.yFoot, z: FOOT_DOOR_Z, nx: 0, nz: -1 },
];
/** Half width of the lane for the player's centre through a wicket, and how far the lane reaches on either side of it. */
export const WICKET_LANE = { half: SEAL.wicket.w / 2 - 0.23, reach: 0.86 } as const;

/** Lane through a wicket; strict, so nobody standing before a shut one keeps it walkable. */
export function wicketRegion(w: WicketPose, when: () => boolean): Region {
  const o = obbShape(w.x, w.z, w.nx, w.nz, WICKET_LANE.reach, WICKET_LANE.half);
  return { ...boundsOf(o), obb: o, y: w.y, strict: true, when };
}
/** The service way where its blast door closes: the whole width while the leaf is in the rock. */
export const tunnelBand = (when: () => boolean): Region => ({ xMin: M[0] - (W.half - C), xMax: M[0] + (W.half - C), zMin: SEAL.tunnel.z - SEAL.tunnel.band - 0.08, zMax: SEAL.tunnel.z + SEAL.tunnel.band + 0.08, y: M[1], strict: true, when });
/** Doorstep between the stone leaf at the foot and the wicket behind it, and the steel tongue to the boardwalk (the mirror image of the garden door's). */
export function footStep(when: () => boolean): Region {
  const Q = SHELTER.quarters, z = 2 * OCULUS.cz;
  return { xMin: -Q.doorX - Q.doorHalf + C, xMax: -Q.doorX + Q.doorHalf - C, zMin: z - Q.tongueTo - C, zMax: FOOT_DOOR_Z - 0.5, y: STAIR.yFoot, strict: true, when };
}

/** Always walkable once reached: the service way either side of its door, the stair, its lobby and passage. */
export function sealRegions(): Region[] {
  const out: Region[] = [], S = STAIR, r0 = S.rInner + C, r1 = S.wall - C;
  const ring = circleShape(S.cx, S.cz, r1), core = circleShape(S.cx, S.cz, r0);
  const arc = (from: number, to: number): Region => ({ ...boundsOf(ring), circle: ring, holes: [core], y: stairY(from), helix: { cx: S.cx, cz: S.cz, from, to, yFrom: stairY(from), yTo: stairY(to) } });
  const lap = 0.04;
  out.push(arc(FOOT_ARC[0], FOOT_ARC[1] + lap), arc(TOP_ARC[0] - lap, TOP_ARC[1]));
  const n = Math.ceil(SWEEP / (TAU / 3));
  for (let i = 0; i < n; i++) out.push(arc(FOOT_ARC[1] + (SWEEP * i) / n - (i ? lap : 0), FOOT_ARC[1] + (SWEEP * (i + 1)) / n));
  const [a, b] = [TOP_DOOR_R + 0.62, PASSAGE.to + 0.85], [cx, cz] = passageAt((a + b) / 2), run = obbShape(cx, cz, px, pz, (b - a) / 2, S.passage.half - C);
  out.push({ ...boundsOf(run), obb: run, y: S.yTop });
  out.push({ xMin: S.lobby.xMin + C, xMax: S.lobby.xMax - C, zMin: FOOT_DOOR_Z + 0.62, zMax: S.cz - r0 - 0.35, y: S.yFoot });
  const h = W.half - C, L = W.landing - C, T = SEAL.tunnel;
  out.push({ xMin: M[0] - h, xMax: M[0] + h, zMin: M[2] + 1.0 + C, zMax: T.z - T.band, y: M[1] });
  out.push({ xMin: M[0] - h, xMax: M[0] + h, zMin: T.z + T.band, zMax: W.nodes[0]![1] - L, y: M[1] });
  return out;
}

// ---- flight F4 where the iris cuts it --------------------------------------------------------------------------------------------------
/** Feet between these heights on F4 have some part of them in the line of the iris. */
export const F4_CUT = { yHigh: SEAL.cuff.y[1] + 0.35, yLow: SEAL.cuff.y[0] - SEAL.cuff.skirt - 1.95 } as const;
const slope = Math.tan((ESCALATOR.angleDeg * Math.PI) / 180);
/** The same cut as z, for a flight that is at `y0` at `z0` and falls toward -z. */
export const f4CutZ = (z0: number, y0: number): [number, number] => [z0 - (y0 - F4_CUT.yLow) / slope, z0 - (y0 - F4_CUT.yHigh) / slope];
