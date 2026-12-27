import { Vector3 } from 'three';
import {
  ARCHES,
  BALCONY,
  COLONNADE,
  CONCOURSE,
  CROSS_PLATFORM,
  FOOTBRIDGE,
  GATES,
  ISLANDS,
  KIOSK,
  LOUNGE_ROOM,
  PLAYER,
  STAIR,
  gateLaneCentersX,
  type Rect,
} from '../layout';
import { tickets } from '../core/ticket';
import {
  CONCOURSE_OBSTACLES,
  FOOTBRIDGE_OBSTACLES,
  HOTEL_OBSTACLES,
  METRO_OBSTACLES,
  PLATFORM_OBSTACLES,
  SHED_OBSTACLES,
  SHOP_OBSTACLES,
} from '../obstacles';
import { HALL_HOLES, metroStaticRegions } from '../metro/navData';
import { groundY, inRegion, shiftShape, type Region } from './regions';

/**
 * Walkable-surface queries, built ONLY from layout.ts (spec section 3 "Player" + Phase 4 "Systems").
 *
 * Model: the walkable area is a union of axis-aligned rectangles, each carrying a ground height (flat or
 * a ramp), minus circular obstacles (columns, kiosk, props). Regions overlap in plan view on different
 * LEVELS (footbridge deck over the islands). A point is resolved to the region whose ground there is
 * within LEVEL_TOLERANCE of the player's current feet y, so stairs / ramps connect levels and the deck
 * can never be entered from the ground except by its stairs. Tracks and everything else are simply
 * outside the union, so they can never be entered. Edges (platform, deck, balcony) are hard boundaries.
 *
 * Gate lanes are dynamic regions: walkable only while a ticket is held (core/ticket.ts).
 *
 * Coordinates returned are FEET positions (ground height). The controller adds eye height.
 */

const C = PLAYER.wallClearance;

/** Feet y must be within this of a region's ground there for the region to apply (stairs connect levels). */
const LEVEL_TOLERANCE = 0.6;
/** A prop obstacle with a `level` only applies when |ground - level| is under this. */
const OBSTACLE_LEVEL_TOLERANCE = 1.0;
const SURFACE_OBSTACLE_MIN_Y = -5; // unscoped (surface) props never apply to metro levels

interface Circle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly level?: number;
}

const COLUMN_REACH = COLONNADE.shaftDiameter / 2 + PLAYER.radius; // 1.0 + 0.35
const KIOSK_REACH = KIOSK.footprintRadius + PLAYER.radius; // 3.5 + 0.35

const stairHalfOpening = STAIR.xMax - C; // 9.6: inside the stair balustrades
const stairBalustradeBlock = STAIR.xMax + PLAYER.radius; // 10.35: floor beside the stair is open from here

/** Bridge stair: walkable half-width (inside the balustrades) and the ground keep-out half-width beneath it. */
const BRIDGE_STAIR_WALK = FOOTBRIDGE.stairHalfWidth - C; // 1.0
const BRIDGE_STAIR_BLOCK = FOOTBRIDGE.stairHalfWidth + PLAYER.radius; // 1.75

/** All regions. Overlap in plan is fine: they are told apart by ground height. */
const REGIONS: readonly Region[] = (() => {
  const r: Region[] = [];

  // Balcony: whole width, balustrade (z = 8) blocks it everywhere except across the stair opening.
  r.push({
    xMin: BALCONY.xMin + C,
    xMax: BALCONY.xMax - C,
    zMin: BALCONY.zMin + C,
    zMax: BALCONY.balustradeZ - C,
    y: BALCONY.topY,
  });
  // Stair opening on the balcony level: through the balustrade line up to the first tread.
  r.push({
    xMin: -stairHalfOpening,
    xMax: stairHalfOpening,
    zMin: BALCONY.balustradeZ - C - 0.01,
    zMax: STAIR.zMin,
    y: BALCONY.topY,
  });
  // First-class lounge (Phase 4B): the doorway through the hall's south wall (z -2 -> 0) and the room's interior, both
  // at the balcony level. The room is sealed: its walls and windows are simply outside this union.
  r.push({
    xMin: LOUNGE_ROOM.door.xMin + C,
    xMax: LOUNGE_ROOM.door.xMax - C,
    zMin: LOUNGE_ROOM.zMax - C - 0.01,
    zMax: BALCONY.zMin + C + 0.01,
    y: LOUNGE_ROOM.floorY,
  });
  r.push({
    xMin: LOUNGE_ROOM.xMin + C,
    xMax: LOUNGE_ROOM.xMax - C,
    zMin: LOUNGE_ROOM.zMin + C,
    zMax: LOUNGE_ROOM.zMax - C,
    y: LOUNGE_ROOM.floorY,
  });
  // Grand staircase as a ramp 6 -> 0 over z in [8, 20].
  r.push({
    xMin: -stairHalfOpening,
    xMax: stairHalfOpening,
    zMin: STAIR.zMin,
    zMax: STAIR.zMax,
    y: STAIR.bottomY,
    ramp: { axis: 'z', from: STAIR.zMin, to: STAIR.zMax, yFrom: STAIR.topY, yTo: STAIR.bottomY },
  });

  // Concourse floor beside the stair (excludes the stair footprint and its balustrades), both sides.
  r.push({
    xMin: CONCOURSE.xMin + C,
    xMax: -stairBalustradeBlock,
    zMin: BALCONY.zMax + C,
    zMax: STAIR.zMax,
    y: CONCOURSE.floorY,
  });
  r.push({
    xMin: stairBalustradeBlock,
    xMax: CONCOURSE.xMax - C,
    zMin: BALCONY.zMax + C,
    zMax: STAIR.zMax,
    y: CONCOURSE.floorY,
  });

  // Concourse floor, split at the ticket-gate band: south of it and north of it. Nothing crosses the band
  // except the lane corridors below (the cabinets / glass screens fill the rest of the band).
  r.push({
    xMin: CONCOURSE.xMin + C,
    xMax: CONCOURSE.xMax - C,
    zMin: STAIR.zMax,
    zMax: GATES.zMin - C,
    y: CONCOURSE.floorY,
    holes: HALL_HOLES,
  });
  r.push({
    xMin: CONCOURSE.xMin + C,
    xMax: CONCOURSE.xMax - C,
    zMin: GATES.zMax + C,
    y: CONCOURSE.floorY,
    zMax: CONCOURSE.zMax - C,
  });
  // Gate lanes: corridor of the player's centre through each lane, walkable only with a ticket.
  for (const lx of gateLaneCentersX()) {
    r.push({
      xMin: lx - GATES.laneCorridorHalf,
      xMax: lx + GATES.laneCorridorHalf,
      zMin: GATES.zMin - C - 0.01,
      zMax: GATES.zMax + C + 0.01,
      y: CONCOURSE.floorY,
      gate: true,
    });
  }

  // North wall arch openings (x +-4.6 about each arch center), linking floor, wall thickness and cross platform.
  for (const cx of ARCHES.centersX) {
    r.push({
      xMin: cx - (ARCHES.width / 2 - C),
      xMax: cx + (ARCHES.width / 2 - C),
      zMin: CONCOURSE.zMax - C - 0.01,
      zMax: CROSS_PLATFORM.zMin + C + 0.01,
      y: 0,
    });
  }

  // Cross platform. Walkable edge keeps the clearance from the north wall and the platform edge toward the tracks.
  r.push({
    xMin: CROSS_PLATFORM.xMin + C,
    xMax: CROSS_PLATFORM.xMax - C,
    zMin: CROSS_PLATFORM.zMin + C,
    zMax: CROSS_PLATFORM.zMax - PLAYER.platformEdgeInset,
    y: CROSS_PLATFORM.topY,
  });

  // Island platforms (A, FW, FE, C): inset 0.6 from the long edges, joined to the cross platform, ending 0.5 short of
  // their far end (A / C at z 379.5, the Flagship platforms FW / FE at 544.5). The tracks between them (T2, F, T5) are
  // simply outside the union. One footbridge stair per island (stairCentersX is in ISLANDS order); the ground beneath
  // each stair is NOT walkable: the island is routed around the stair footprint.
  ISLANDS.forEach((isl, idx) => {
    const xl = isl.xMin + PLAYER.platformEdgeInset;
    const xr = isl.xMax - PLAYER.platformEdgeInset;
    const zs = CROSS_PLATFORM.zMax - PLAYER.platformEdgeInset - 0.01;
    const ze = isl.zMax - PLAYER.platformEndInset;
    const c = FOOTBRIDGE.stairCentersX[idx] ?? isl.centerX;
    const bot = FOOTBRIDGE.stairBottomZ;
    const top = FOOTBRIDGE.stairTopZ;
    r.push({ xMin: xl, xMax: xr, zMin: zs, zMax: bot, y: isl.topY });
    r.push({ xMin: xl, xMax: c - BRIDGE_STAIR_BLOCK, zMin: bot, zMax: top, y: isl.topY });
    r.push({ xMin: c + BRIDGE_STAIR_BLOCK, xMax: xr, zMin: bot, zMax: top, y: isl.topY });
    r.push({ xMin: xl, xMax: xr, zMin: top, zMax: ze, y: isl.topY });

    // The stair: straight flights climbing NORTH (7:12 each) with flat intermediate landings between them, exactly at
    // FOOTBRIDGE.stairFlights / stairLandings (the visuals read the same table).
    for (const f of FOOTBRIDGE.stairFlights) {
      r.push({
        xMin: c - BRIDGE_STAIR_WALK,
        xMax: c + BRIDGE_STAIR_WALK,
        zMin: f.zFrom,
        zMax: f.zTo,
        y: isl.topY + f.yFrom,
        ramp: { axis: 'z', from: f.zFrom, to: f.zTo, yFrom: isl.topY + f.yFrom, yTo: isl.topY + f.yTo },
      });
    }
    for (const l of FOOTBRIDGE.stairLandings) {
      r.push({ xMin: c - BRIDGE_STAIR_WALK, xMax: c + BRIDGE_STAIR_WALK, zMin: l.zMin, zMax: l.zMax, y: isl.topY + l.y });
    }
    // Landing where the stair meets the deck (through the deck's south rail).
    r.push({
      xMin: c - BRIDGE_STAIR_WALK,
      xMax: c + BRIDGE_STAIR_WALK,
      zMin: top - 0.01,
      zMax: FOOTBRIDGE.zMin + C + 0.01,
      y: FOOTBRIDGE.deckTopY,
    });
  });

  // Footbridge deck: hard edges (rail clearance on all four sides).
  r.push({
    xMin: FOOTBRIDGE.walkXMin + C,
    xMax: FOOTBRIDGE.walkXMax - C,
    zMin: FOOTBRIDGE.zMin + C,
    zMax: FOOTBRIDGE.zMax - C,
    y: FOOTBRIDGE.deckTopY,
  });
  r.push(...metroStaticRegions());
  return r;
})();

const OBSTACLES: readonly Circle[] = [
  ...COLONNADE.xs.flatMap((x) => COLONNADE.zs.map((z): Circle => ({ x, z, r: COLUMN_REACH }))),
  { x: KIOSK.center[0], z: KIOSK.center[1], r: KIOSK_REACH },
  ...[...CONCOURSE_OBSTACLES, ...SHED_OBSTACLES, ...HOTEL_OBSTACLES, ...FOOTBRIDGE_OBSTACLES, ...PLATFORM_OBSTACLES, ...SHOP_OBSTACLES, ...METRO_OBSTACLES].map(
    (o): Circle => ({ x: o.x, z: o.z, r: o.r + PLAYER.radius, level: o.level }),
  ),
];

/** True when a circular obstacle blocks (x, z) for a player standing on ground height `y`. */
function inObstacle(x: number, z: number, y: number): boolean {
  for (const o of OBSTACLES) {
    if (o.level !== undefined ? Math.abs(y - o.level) >= OBSTACLE_LEVEL_TOLERANCE : y < SURFACE_OBSTACLE_MIN_Y) continue;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < o.r * o.r) return true;
  }
  return false;
}

interface Hit { readonly g: number; readonly region: Region }
const NO_KEEP: ReadonlySet<Region> = new Set();
let metroRegions: () => readonly Region[] = () => [];
/** Movers, doors and other time-varying regions (metro runtime). Called on every query: keep it cheap. */
export function setDynamicRegions(fn: () => readonly Region[]): void {
  metroRegions = fn;
}

/**
 * The Flagship's interior regions (Phase 3): authored train-local (x across, y above the rail top, z from the nose) and
 * mapped here to the world through the docked pose (a translation: track F is straight). Each is gated with `when` on
 * `docked()` (a connector: nobody standing aboard is ever trapped by the gate itself). The list is skipped outright for
 * points outside its bounding box, so the station's queries pay nothing for it. Called again whenever the list grows
 * (sections are built lazily by the SectionManager; the boarding thresholds come first).
 */
let trainRegions: readonly Region[] = [];
const trainBox = { xMin: 0, xMax: 0, zMin: 0, zMax: 0 };
export function setTrainRegions(local: readonly Region[], offset: readonly [number, number, number], docked: () => boolean): void {
  const [ox, oy, oz] = offset;
  trainRegions = local.map((r): Region => ({
    ...r,
    xMin: r.xMin + ox,
    xMax: r.xMax + ox,
    zMin: r.zMin + oz,
    zMax: r.zMax + oz,
    y: r.y + oy,
    ...(r.circle ? { circle: { ...r.circle, cx: r.circle.cx + ox, cz: r.circle.cz + oz } } : {}),
    ...(r.ramp
      ? { ramp: { ...r.ramp, from: r.ramp.from + (r.ramp.axis === 'x' ? ox : oz), to: r.ramp.to + (r.ramp.axis === 'x' ? ox : oz), yFrom: r.ramp.yFrom + oy, yTo: r.ramp.yTo + oy } }
      : {}),
    ...(r.path ? { path: { ...r.path, pts: r.path.pts.map(([x, z]) => [x + ox, z + oz] as const), y: r.path.y.map((y) => y + oy) } } : {}),
    ...(r.poly ? { poly: shiftShape(r.poly, ox, oz) } : {}),
    ...(r.holes ? { holes: r.holes.map((h) => shiftShape(h, ox, oz)) } : {}),
    when: r.when ? () => docked() && r.when!() : docked,
  }));
  trainBox.xMin = Math.min(...trainRegions.map((r) => r.xMin), 0);
  trainBox.xMax = Math.max(...trainRegions.map((r) => r.xMax), 0);
  trainBox.zMin = Math.min(...trainRegions.map((r) => r.zMin), 0);
  trainBox.zMax = Math.max(...trainRegions.map((r) => r.zMax), 0);
}
/**
 * True when feet at world (x, y, z) stand in any of the train's regions (gates ignored: someone standing aboard is aboard
 * whether or not the train could be boarded right now). Door thresholds (strict) do not count: they overlap the platform
 * edge, and platform safety holds the doors and the train for anyone in them ('doorway').
 */
export function inTrainRegion(x: number, y: number, z: number): boolean {
  if (trainRegions.length === 0 || x < trainBox.xMin || x > trainBox.xMax || z < trainBox.zMin || z > trainBox.zMax) return false;
  for (const r of trainRegions) if (!r.strict && inRegion(r, x, z) && Math.abs(groundY(r, x, z) - y) <= LEVEL_TOLERANCE) return true;
  return false;
}
/** Dynamic regions for a query at (x, z): the metro's, plus the train's when the point is near it. */
function dynamicAt(x: number, z: number): readonly Region[] {
  const m = metroRegions();
  if (trainRegions.length === 0 || x < trainBox.xMin || x > trainBox.xMax || z < trainBox.zMin || z > trainBox.zMax) return m;
  return m.length === 0 ? trainRegions : [...m, ...trainRegions];
}
/** Every dynamic region (for carry / conveyor lookups, which only the metro uses). */
const dynamicRegions = (): readonly Region[] => metroRegions();

/**
 * Best region at (x, z) for a player whose feet are at `nearY` (undefined = the level closest to y = 0).
 * `lanes`: ticket-gate lanes count as walkable. `keep`: connectors the player is standing in (stay open for them).
 */
function pick(x: number, z: number, nearY: number | undefined, lanes: boolean, keep: ReadonlySet<Region>): Hit | null {
  let best: Hit | null = null;
  let bestD = Infinity;
  for (const list of [REGIONS, dynamicAt(x, z)]) {
    for (const r of list) {
      if (r.gate && !lanes) continue;
      if (r.when && !r.when() && !keep.has(r)) continue;
      if (!inRegion(r, x, z)) continue;
      const g = groundY(r, x, z);
      const d = nearY === undefined ? Math.abs(g) : Math.abs(g - nearY);
      if (nearY !== undefined && d > LEVEL_TOLERANCE) continue;
      if (d >= bestD) continue;
      if (inObstacle(x, z, g)) {
        // No level given: the surface level nearest y = 0 owns the spot, so a prop there blocks it (nothing below shows through).
        if (nearY === undefined && g >= SURFACE_OBSTACLE_MIN_Y) return null;
        continue;
      }
      best = { g, region: r };
      bestD = d;
    }
  }
  return best;
}

function groundAt(x: number, z: number, nearY: number | undefined, lanes: boolean, keep: ReadonlySet<Region> = NO_KEEP): number | null {
  return pick(x, z, nearY, lanes, keep)?.g ?? null;
}

/** Connectors containing the feet position: they stay walkable for this move (nobody is trapped when a door closes). */
function connectorsAt(p: Vector3): ReadonlySet<Region> {
  let keep: Set<Region> | null = null;
  let strict: Region[] | null = null;
  for (const list of [REGIONS, dynamicAt(p.x, p.z)]) {
    for (const r of list) {
      if (!r.when || !inRegion(r, p.x, p.z) || Math.abs(groundY(r, p.x, p.z) - p.y) > LEVEL_TOLERANCE) continue;
      if (r.strict) (strict ??= []).push(r);
      else (keep ??= new Set()).add(r);
    }
  }
  if (strict) {
    // strict connectors are kept only for someone not also on other ground at the same level (ungated, or a connector that is open)
    let solid = false;
    for (const list of [REGIONS, dynamicAt(p.x, p.z)]) {
      for (const r of list) {
        if ((r.when && !r.when()) || r.gate || !inRegion(r, p.x, p.z) || Math.abs(groundY(r, p.x, p.z) - p.y) > LEVEL_TOLERANCE) continue;
        solid = true;
        break;
      }
      if (solid) break;
    }
    if (!solid) for (const r of strict) (keep ??= new Set()).add(r);
  }
  return keep ?? NO_KEEP;
}

/** Mover displacement this frame for a rider whose feet are at (x, y, z) BEFORE being carried, or null. */
export function carryAt(x: number, z: number, y: number): { x: number; y: number; z: number } | null {
  for (const r of dynamicRegions()) {
    if (!r.carry || !inRegion(r, x + r.carry.x, z + r.carry.z)) continue;
    if (Math.abs(groundY(r, x + r.carry.x, z + r.carry.z) - r.carry.y - y) <= LEVEL_TOLERANCE) return r.carry;
  }
  return null;
}

/** Moving-walkway velocity (m/s) under feet at (x, y, z); zero when not on one. */
export function conveyorAt(x: number, z: number, y: number): { x: number; z: number } {
  const c = pick(x, z, y, lanesOpen(), NO_KEEP)?.region.conveyor;
  if (!c) return { x: 0, z: 0 };
  const s = c.speed();
  return c.axis === 'x' ? { x: s, z: 0 } : { x: 0, z: s };
}

let requireTicketOverride: boolean | null = null;
/** Test-only: force the ticket requirement on/off (null = follow GATES.requireTicket). */
export function setRequireTicketOverride(v: boolean | null): void {
  requireTicketOverride = v;
}
/** Whether a ticket is currently required to pass the gates. */
export const ticketRequired = (): boolean => requireTicketOverride ?? GATES.requireTicket;
const lanesOpen = (): boolean => !ticketRequired() || tickets.held !== null;

/** True when (x, z) is inside a gate lane corridor (used so nobody is ever trapped in a lane that closes). */
function inLane(x: number, z: number): boolean {
  // Strictly past the floor regions' edges (z = zMin - C and zMax + C): standing ON the edge is not "in" the lane.
  if (z <= GATES.zMin - C + 0.005 || z >= GATES.zMax + C - 0.005) return false;
  for (const r of REGIONS) if (r.gate && inRegion(r, x, z)) return true;
  return false;
}

/**
 * Ground (feet) height at (x, z), or null where it is not walkable (void, tracks, walls, obstacles).
 * `nearY`: the player's current feet y, selecting the level where regions overlap (footbridge deck over
 * the islands). Omitted = the level whose ground is closest to y = 0.
 */
export function heightAt(x: number, z: number, nearY?: number): number | null {
  return groundAt(x, z, nearY, lanesOpen());
}

/** Max XZ distance moved per collision sub-step. Smaller than any obstacle, so nothing can be tunnelled. */
const MAX_STEP = 0.1;

/** Push (x, z) out of any circular obstacle (on level `y`) it is inside; returns the corrected point. */
function pushOutOfObstacles(x: number, z: number, y: number): [number, number] {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const o of OBSTACLES) {
      if (o.level !== undefined ? Math.abs(y - o.level) >= OBSTACLE_LEVEL_TOLERANCE : y < SURFACE_OBSTACLE_MIN_Y) continue;
      const dx = x - o.x;
      const dz = z - o.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < o.r * o.r) {
        const d = Math.sqrt(d2) || 1e-6;
        const nx = d2 === 0 ? 1 : dx / d;
        const nz = d2 === 0 ? 0 : dz / d;
        x = o.x + nx * (o.r + 1e-4);
        z = o.z + nz * (o.r + 1e-4);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [x, z];
}

/**
 * Resolve a desired move from `prev` to `next` (feet positions; y of `prev` selects the level) against the
 * walkable area. Moves in sub-steps <= 0.1 m (never tunnels), slides along boundaries (axis-separated for
 * rectangle edges, tangential for circles), and returns the final feet position with y = ground height.
 * `prev` should be walkable; if it is not, the nearest handling is to return `prev` unchanged.
 */
export function resolve(prev: Vector3, next: Vector3): Vector3 {
  const out = new Vector3(prev.x, prev.y, prev.z);
  // Never trap anybody in a lane: while standing in one, lanes stay walkable even if the ticket went away.
  const lanes = lanesOpen() || inLane(prev.x, prev.z);
  const keep = connectorsAt(prev);
  let y = groundAt(prev.x, prev.z, prev.y, lanes, keep) ?? groundAt(prev.x, prev.z, undefined, lanes, keep) ?? null;
  if (y === null) return out;
  out.y = y;

  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-9) return out;

  const steps = Math.max(1, Math.ceil(dist / MAX_STEP));
  const sx = dx / steps;
  const sz = dz / steps;
  let x = prev.x;
  let z = prev.z;

  for (let i = 0; i < steps; i++) {
    // Candidate moves in order of preference: full, then slide along X, then slide along Z.
    const candidates: ReadonlyArray<readonly [number, number]> = [
      [sx, sz],
      [sx, 0],
      [0, sz],
    ];
    let advanced = false;
    for (const [mx, mz] of candidates) {
      if (mx === 0 && mz === 0) continue;
      const [px, pz] = pushOutOfObstacles(x + mx, z + mz, y);
      const g = groundAt(px, pz, y, lanes, keep);
      if (g !== null) {
        x = px;
        z = pz;
        y = g;
        advanced = true;
        break;
      }
    }
    if (!advanced) {
      // Fully blocked this sub-step: close the remaining gap to the boundary (bisection) so the player
      // can touch walls / edges exactly instead of stopping up to MAX_STEP short, then stop.
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) / 2;
        const [px, pz] = pushOutOfObstacles(x + sx * mid, z + sz * mid, y);
        if (groundAt(px, pz, y, lanes, keep) !== null) lo = mid;
        else hi = mid;
      }
      if (lo > 0) {
        const [px, pz] = pushOutOfObstacles(x + sx * lo, z + sz * lo, y);
        x = px;
        z = pz;
        y = groundAt(x, z, y, lanes, keep) ?? y;
      }
      break;
    }
  }

  out.x = x;
  out.z = z;
  out.y = y;
  return out;
}

/** Exposed for tooling / debug overlays. Rectangles are the walkable union (obstacles excluded). */
export const walkableRegions: readonly Rect[] = REGIONS;
export const obstacleCircles: readonly Circle[] = OBSTACLES;
