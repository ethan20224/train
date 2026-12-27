import { PLAYER } from '../../layout';
import type { Region } from '../../player/regions';
import { IX, type Rect2, type ShellContext } from './section';
import { DOWN, UP, cbox, tube, type V3 } from './kit';
import { ceilingDish } from './lamps';
import { DOOR, RAIL, SKIRT, door, planarPanels, planarRun, planarWall, type Plane, type WallHole } from './joinery';

/**
 * Straight public stairs between decks (Phase 3 Task 2, spec §6.4: stairs at least every two sections). A stair is a
 * walnut-lined flight in a 1.3 m tunnel just inboard of the Promenade: 17 travertine risers of 3.0 / 17 m, 0.28 m
 * goings (4.48 m run), brass nosings, a brass handrail on the inboard side.
 *
 *   'down' (Deck 1 <-> 2): the Promenade looks over a glass balustrade into the stair well; the flight lands at its
 *     upper end on a landing that opens onto the Promenade; at its foot a small panelled Deck-1 lobby with closed doors.
 *   'up' (Deck 2 <-> 3, towers): an opening in the Promenade's inboard wall at the foot; the flight rises through the
 *     Deck-3 slab into a small Deck-3 lobby with closed doors.
 *
 * Coordinates are train-local; regions are train-local (y above the rail) and become world regions in navigation.
 */
export const STAIR = {
  risers: 17,
  going: 0.28,
  /** Tunnel between x0 and x1 (the Promenade's balustrade sits on the slab nosing west of x0). */
  x0: -0.35,
  x1: 0.95,
  landing: 1.2,
  lobby: 2.6,
} as const;
export const STAIR_RUN = (STAIR.risers - 1) * STAIR.going;

export interface StairSpec {
  kind: 'down' | 'up';
  /** 'down': z of the foot (Deck 1); the flight rises toward +z. 'up': z of the foot on Deck 2, rising toward +z. */
  zFoot: number;
  /** Door numbers for the lobby's closed doors. */
  labels: string[];
  /** 'up': the Deck-3 lobby runs on as a hall to a wall at this z, built by the section's own module. */
  hallTo?: number;
}

export interface StairInfo {
  spec: StairSpec;
  /** Slab hole (slab 1 for 'down', slab 2 for 'up'). */
  hole: Rect2;
  /** The inboard-wall gap on the Promenade (z range) and the part of it covered by a balustrade. */
  gap: [number, number];
  balustrade: [number, number] | null;
  /** Lower and upper floor heights (rail-relative). */
  yLow: number;
  yHigh: number;
}

/** Geometry-free description (used by the plan before the shell is built). */
export function stairInfo(spec: StairSpec): StairInfo {
  const F = IX.floor;
  if (spec.kind === 'down') {
    const zA = spec.zFoot;
    const zB = zA + STAIR_RUN;
    return { spec, hole: { x0: STAIR.x0, x1: STAIR.x1, z0: zA, z1: zB }, gap: [zA, zB + STAIR.landing], balustrade: [zA, zB], yLow: F[0], yHigh: F[1] };
  }
  const zA = spec.zFoot;
  const zB = zA + STAIR_RUN;
  return { spec, hole: { x0: STAIR.x0 + 0.02, x1: STAIR.x1, z0: zA, z1: zB }, gap: [zA - STAIR.landing, zA], balustrade: null, yLow: F[1], yHigh: F[2] };
}

const C = PLAYER.wallClearance;

/** Build one stair (flight, tunnel walls, lobby) into the section; returns its walkable regions. */
export function buildStair(ctx: ShellContext, info: StairInfo): Region[] {
  const { spec, yLow, yHigh } = info;
  const tread = ctx.parts.get('stairs', 'flagshipTravertine', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const x0 = spec.kind === 'down' ? STAIR.x0 : STAIR.x0 + 0.02;
  const x1 = STAIR.x1;
  const zA = spec.zFoot;
  const zB = zA + STAIR_RUN;
  const rise = (yHigh - yLow) / STAIR.risers;
  const regions: Region[] = [];
  // ---- the flight: risers and treads (sides rest on the tunnel walls, underside hidden)
  for (let k = 1; k <= STAIR.risers; k++) {
    const zr = zA + (k - 1) * STAIR.going;
    const yb = yLow + (k - 1) * rise;
    const yt = yLow + k * rise;
    // the 17th riser is the upper slab's edge (built by the shell)
    if (k < STAIR.risers) tread.poly([[x0, yb, zr], [x1, yb, zr], [x1, yt, zr], [x0, yt, zr]], [0, 0, -1]);
    if (k < STAIR.risers) {
      tread.poly([[x0, yt, zr], [x1, yt, zr], [x1, yt, zr + STAIR.going], [x0, yt, zr + STAIR.going]], UP);
      // brass nosing strip set into the tread edge
      cbox(brass, x0 + 0.04, x1 - 0.04, yt, yt + 0.004, zr + 0.015, zr + 0.045, 0.0015, ['y-']);
    }
  }
  const F = IX.floor;
  const Cl = IX.ceil;
  // ---- tunnel walls (single-faced: the far side belongs to rooms built later)
  const west: Plane = { axis: 'x', at: x0, dir: 1 };
  const east: Plane = { axis: 'x', at: x1, dir: -1 };
  const handY = (z: number): number => yLow + 0.9 + ((Math.min(zB, Math.max(zA, z)) - zA) / STAIR_RUN) * (yHigh - yLow);
  if (spec.kind === 'down') {
    // Deck 1: both sides from the foot to under the landing; Deck 2: the well's east wall and the landing's end wall
    planarWall(ctx, west, zA, zB + STAIR.landing, F[0], Cl[0], F[0] + IX.datum);
    planarWall(ctx, east, zA, zB + STAIR.landing, F[0], Cl[0], F[0] + IX.datum);
    planarWall(ctx, east, zA, zB + STAIR.landing, F[1], Cl[1], F[1] + IX.datum);
    planarWall(ctx, { axis: 'z', at: zB + STAIR.landing, dir: -1 }, x0 + 0.02, x1, F[1], Cl[1], F[1] + IX.datum);
    // the well's start wall on Deck 2 (rooms beyond it)
    planarWall(ctx, { axis: 'z', at: zA, dir: 1 }, x0 + 0.02, x1, F[1], Cl[1], F[1] + IX.datum);
    // handrail on the east wall, following the pitch
    rail(ctx, x1 - 0.07, x1, zA - 0.3, zB + 0.3, handY);
    // skirting on the landing
    planarRun(trim, east, SKIRT, F[1], zB, zB + STAIR.landing, true, false, true);
    // ---- Deck-1 lobby: a panelled hall at the foot, closed doors
    const zL0 = zA - STAIR.lobby;
    const front: Plane = { axis: 'z', at: zL0, dir: 1 };
    const backW: Plane = { axis: 'z', at: zA, dir: -1 };
    const yD = F[0];
    const w1 = 2.8;
    const hFront = door(ctx, front, 0, yD, spec.labels[0] ?? '', 1.5);
    planarWall(ctx, front, -w1, w1, F[0], Cl[0], F[0] + IX.datum, [{ ...hFront, u0: hFront.u0, u1: hFront.u1 }], DOOR.reveal);
    const hW = door(ctx, backW, -1.6, yD, spec.labels[1] ?? '');
    planarWall(ctx, backW, -w1, x0, F[0], Cl[0], F[0] + IX.datum, [hW], DOOR.reveal);
    const hE = door(ctx, backW, 1.9, yD, spec.labels[2] ?? '');
    planarWall(ctx, backW, x1, w1, F[0], Cl[0], F[0] + IX.datum, [hE], DOOR.reveal);
    lobbyJoinery(ctx, front, -w1, w1, [hFront], F[0]);
    lobbyJoinery(ctx, backW, -w1, x0, [hW], F[0]);
    lobbyJoinery(ctx, backW, x1, w1, [hE], F[0]);
    // regions: lobby, flight (ramp, clamped beyond its ends), landing onto the Promenade
    regions.push({ xMin: -w1 + C, xMax: w1 - C, zMin: zL0 + C, zMax: zA - C, y: F[0] });
    regions.push({
      xMin: x0 + C, xMax: x1 - C, zMin: zA - C - 0.05, zMax: zB + STAIR.landing - C, y: yLow,
      ramp: { axis: 'z', from: zA, to: zB, yFrom: yLow, yTo: yHigh },
    });
    regions.push({ xMin: -0.45 - C - 0.01, xMax: x1 - C, zMin: zB + C, zMax: zB + STAIR.landing - C, y: F[1] });
    ceilingDish(ctx, 0, Cl[0], (zL0 + zA) / 2);
  } else {
    // 'up': Deck 2 tunnel walls (west wall = the back of the Promenade wall), Deck 3 well walls, foot end wall
    planarWall(ctx, west, zA, zB, F[1], Cl[1], F[1] + IX.datum);
    planarWall(ctx, east, zA - STAIR.landing, zB, F[1], Cl[1], F[1] + IX.datum);
    planarWall(ctx, west, zA, zB, F[2], Cl[2], F[2] + IX.datum);
    planarWall(ctx, east, zA, zB, F[2], Cl[2], F[2] + IX.datum);
    planarWall(ctx, { axis: 'z', at: zA - STAIR.landing, dir: 1 }, x0, x1, F[1], Cl[1], F[1] + IX.datum);
    planarWall(ctx, { axis: 'z', at: zA, dir: 1 }, x0, x1, F[2], Cl[2], F[2] + IX.datum);
    rail(ctx, x1 - 0.07, x1, zA - 0.3, zB + 0.3, handY);
    planarRun(trim, east, SKIRT, F[1], zA - STAIR.landing, zA, false, false, true);
    // ---- Deck-3 lobby at the head of the flight
    const zL1 = spec.hallTo ?? Math.min(zB + STAIR.lobby, ctx.plan.zb3);
    const yD = F[2];
    const w3 = (y: number): number => ctx.w(y, (zB + zL1) / 2);
    const head: Plane = { axis: 'z', at: zB, dir: 1 };
    const hW = door(ctx, head, -1.55, yD, spec.labels[0] ?? '', DOOR.w, 2.15);
    planarWall(ctx, head, -3, x0, F[2], Cl[2], F[2] + IX.datum, [hW], DOOR.reveal);
    const hE = door(ctx, head, 1.75, yD, spec.labels[1] ?? '', DOOR.w, 2.15);
    planarWall(ctx, head, x1, 3, F[2], Cl[2], F[2] + IX.datum, [hE], DOOR.reveal);
    lobbyJoinery(ctx, head, -w3(F[2]), x0, [hW], F[2]);
    lobbyJoinery(ctx, head, x1, w3(F[2]), [hE], F[2]);
    if (spec.hallTo === undefined && zL1 < ctx.plan.zb3 - 1e-6) {
      const far: Plane = { axis: 'z', at: zL1, dir: -1 };
      const hF = door(ctx, far, 0, yD, spec.labels[2] ?? '', 1.5, 2.15);
      planarWall(ctx, far, -3, 3, F[2], Cl[2], F[2] + IX.datum, [hF], DOOR.reveal);
      lobbyJoinery(ctx, far, -w3(F[2]), w3(F[2]), [hF], F[2]);
    }
    const wl = w3(F[2] + 0.2) - C;
    regions.push({ xMin: -0.45 - C - 0.01, xMax: x1 - C, zMin: zA - STAIR.landing + C, zMax: zA + 0.3, y: F[1] });
    regions.push({
      xMin: x0 + C, xMax: x1 - C, zMin: zA - STAIR.landing + C, zMax: zB + C + 0.05, y: yLow,
      ramp: { axis: 'z', from: zA, to: zB, yFrom: yLow, yTo: yHigh },
    });
    regions.push({ xMin: -wl, xMax: wl, zMin: zB + C, zMax: zL1 - C, y: F[2] });
    ceilingDish(ctx, 0, Cl[2], (zB + zL1) / 2);
  }
  void DOWN;
  return regions;
}

/** Skirting, picture rail and panels on a lobby wall, around its door openings. */
function lobbyJoinery(ctx: ShellContext, p: Plane, u0: number, u1: number, holes: WallHole[], yF: number): void {
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  // u extents shrink to the skin at the floor (z-planes): keep 3 cm clear of the side walls
  const lim = (y: number): number => (p.axis === 'z' ? ctx.w(y, p.at) - 0.03 : Infinity);
  const top = yF + IX.datum;
  const lo = Math.max(u0 + 0.03, -lim(yF));
  const hi = Math.min(u1 - 0.03, lim(yF));
  const segs: [number, number][] = [];
  let cur = lo;
  for (const h of [...holes].sort((a, b) => a.u0 - b.u0)) {
    const a = h.u0 - DOOR.arch;
    const b = h.u1 + DOOR.arch;
    if (a > cur + 0.05) segs.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (hi > cur + 0.05) segs.push([cur, hi]);
  const atDoor = (u: number): boolean => holes.some((h) => Math.abs(h.u0 - DOOR.arch - u) < 1e-9 || Math.abs(h.u1 + DOOR.arch - u) < 1e-9);
  for (const [a, b] of segs) {
    planarRun(trim, p, SKIRT, yF, a, b, !atDoor(a), !atDoor(b), true);
    planarRun(brass, p, RAIL, top, Math.max(a, -lim(top + 0.03)), Math.min(b, lim(top + 0.03)), !atDoor(a), !atDoor(b), false);
    planarPanels(ctx, p, Math.max(a + 0.02, -lim(top)), Math.min(b - 0.02, lim(top)), yF + 0.2, top - 0.1);
  }
}

/** Brass handrail on the tunnel wall following the stair pitch, on short brackets. */
function rail(ctx: ShellContext, x: number, xWall: number, z0: number, z1: number, yAt: (z: number) => number): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const n = Math.max(1, Math.ceil((z1 - z0) / 0.4));
  for (let k = 0; k < n; k++) {
    const za = z0 + ((z1 - z0) * k) / n;
    const zb = z0 + ((z1 - z0) * (k + 1)) / n;
    const pa: V3 = [x, yAt(za), za];
    const pb: V3 = [x, yAt(zb), zb];
    tube(brass, pa, pb, 0.021, 10, [k === 0, k === n - 1]);
  }
  for (const z of [z0 + 0.4, (z0 + z1) / 2, z1 - 0.4]) {
    const y = yAt(z) - 0.06;
    tube(brass, [xWall, y, z], [x, y, z], 0.007, 6, [false, true]);
    tube(brass, [x, y, z], [x, y + 0.04, z], 0.007, 6, [false, false]);
  }
}
