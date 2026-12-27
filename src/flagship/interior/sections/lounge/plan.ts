import { FLAGSHIP, FLAGSHIP_EXTERIOR, FLAGSHIP_GLAZING, flagshipSectionLocal } from '../../../../layout';
import type { V2 } from '../../kit';
import type { SectionPlan } from '../../section';
import { STAIR } from '../../stairs';

/**
 * The Night Lounge + Dome in plan (spec §6.3 / §6.7), train-local (x across, y above the rail, z from the nose).
 *
 *   Deck 1  forward to aft: a stage with the self-playing grand piano, the sunken pit (0.45 m down) with the serpentine
 *           oxblood banquette on the window side and the horseshoe bar under its two-storey bottle wall, three curved
 *           steps up to a terrace at the stair foot, and a snug beside the stair.
 *   Deck 2  the Promenade runs on along the west side as a gallery over the pit; aft of the void a landing holds the foot
 *           of the Dome stair, and behind that flight the head of the stair down to the bar (stacked, so both arrivals
 *           face their view: down into the room, up into the sky).
 *   Dome    a deck at roof height inside the glass bubble, open at its forward end over the void: a low walnut ledge, the
 *           stair well, and a reclined banquette round the aft end.
 */
const { z0: Z0 } = flagshipSectionLocal('nightLounge');
const E = FLAGSHIP_EXTERIOR;
const F = FLAGSHIP.deckFloorAboveRail;

export const LOUNGE = {
  /** Double-height void (Deck 2 slab hole), from the forward feature wall to the landing. */
  void: { z0: Z0 + 0.85, z1: Z0 + 11.95 },
  /** Pit floor (above the rail) and the Deck-1 floor cut-out it sits in. */
  pitY: F[0] - 0.45,
  pit: { z0: Z0 + 2.7, z1: Z0 + 11.5 },
  /** Stage and stair-step edges bow into the pit by this much at the centre line. */
  bow: 0.3,
  stageEdge: Z0 + 3.25,
  steps: { z0: Z0 + 10.4, going: 0.36, n: 3 },
  /** Both flights: x range, foot, runs. */
  stair: { x0: 0, x1: 1.3, foot: Z0 + 13.6, going: STAIR.going, downRisers: STAIR.risers, upRisers: 18 },
  parapet: 0.1,
  /** End of the Deck-2 landing at the head of the stair down; the inboard wall resumes there. */
  landingEnd: Z0 + 19.8,
  /** Aft end of the Deck-1 rooms. */
  snugEnd: Z0 + 19.6,
  bar: { zc: Z0 + 6.9, halfZ: 3.02, xWall: 2.75, depth: 1.8, halfW: 0.26, top: 1.08 },
  wall: { x: 2.42, shelf: 0.21, z0: Z0 + 4.02, z1: Z0 + 9.78, y0: F[0] + 0.45, y1: 6.2, r: 1.05 },
  dome: {
    y: 7.4,
    /** Underside of the deck: flush with the Deck-2 ceiling. */
    under: F[1] + FLAGSHIP.clearCeiling,
    front: Z0 + 11.95,
    frontBow: 0.5,
    /** Half-width of the opening in the Deck-2 ceiling and of the deck itself. */
    wellHalf: FLAGSHIP_GLAZING.domeHalf - 0.15,
    deckHalf: 1.5,
    /** The stair well through the deck. */
    hole: { x0: 0, x1: 1.3, z0: Z0 + 14.0, z1: Z0 + 13.6 + 17 * STAIR.going },
    seatStart: Z0 + 19.0,
  },
} as const;

export const S = LOUNGE.stair;
export const DOWN_RUN = (S.downRisers - 1) * S.going;
export const UP_RUN = (S.upRisers - 1) * S.going;

/** Edge of the stage at x (z), bowed toward the pit. */
export const stageZ = (x: number): number => LOUNGE.stageEdge + LOUNGE.bow * (1 - (x / 2.8) ** 2);
/** Riser k (0..n-1) of the terrace steps at x: bowed the same way (toward the pit = forward). */
export const stepZ = (k: number, x: number): number => LOUNGE.steps.z0 + k * LOUNGE.steps.going + LOUNGE.bow * ((x / 2.8) ** 2 - 1) + LOUNGE.bow;
/** Front edge of the Dome deck at x. */
export const domeFrontZ = (x: number): number => LOUNGE.dome.front - LOUNGE.dome.frontBow * Math.max(0, 1 - (x / LOUNGE.dome.deckHalf) ** 2);

// ------------------------------------------------------------------------------------------------ the bubble
const a = FLAGSHIP_GLAZING.domeHalf;
const baseY = E.roofAboveRail.twoDeck - (E.crownRadius - Math.sqrt(E.crownRadius ** 2 - a * a));
const topY = E.roofAboveRail.dome - 0.03;
const H = topY - baseY;
const rho = (H * H + a * a) / (2 * H);
/** The exterior Dome (body.ts dome()): a circular arc section of radius `rho` about y = yc, ends revolved. */
export const BUBBLE = {
  rho,
  yc: topY - rho,
  baseY,
  topY,
  zc: Z0 + FLAGSHIP.sectionLength / 2,
  hs: FLAGSHIP_GLAZING.domeLength / 2 - a,
  ab: Math.asin((baseY - (topY - rho)) / rho),
} as const;
/** Glass half-width at height y. */
export const bubbleHalf = (y: number): number => Math.sqrt(Math.max(0, BUBBLE.rho ** 2 - (y - BUBBLE.yc) ** 2));
/** Is (x, y, z) inside the bubble by at least `m`? */
export function inBubble(x: number, y: number, z: number, m: number): boolean {
  const dz = Math.max(0, Math.abs(z - BUBBLE.zc) - BUBBLE.hs);
  const r = Math.hypot(x, dz);
  return y > BUBBLE.baseY - 0.4 && Math.hypot(r, y - BUBBLE.yc) <= BUBBLE.rho - m;
}
/** The Dome's plan outline at half-width r: up the west side from `zFrom`, round the aft end, back down the east side. */
export function domeOutline(r: number, zWest: number, zEast: number, arc = 24): V2[] {
  const ze = BUBBLE.zc + BUBBLE.hs;
  const out: V2[] = [];
  const n = Math.max(1, Math.round((ze - zWest) / 0.25));
  for (let k = 0; k < n; k++) out.push([-r, zWest + ((ze - zWest) * k) / n]);
  for (let k = 0; k <= arc; k++) {
    const t = Math.PI - (Math.PI * k) / arc;
    out.push([r * Math.cos(t), ze + r * Math.sin(t)]);
  }
  const m = Math.max(1, Math.round((ze - zEast) / 0.25));
  for (let k = 1; k <= m; k++) out.push([r, ze - ((ze - zEast) * k) / m]);
  return out;
}

/** Slab holes, the pit cut and the cross walls of the Night Lounge's shell. */
export function loungePlan(plan: SectionPlan, xEdge: number): void {
  const v = LOUNGE.void;
  plan.holes[2].push({ x0: xEdge, x1: 3, z0: v.z0, z1: v.z1 });
  plan.holes[2].push({ x0: S.x0, x1: S.x1, z0: S.foot, z1: S.foot + DOWN_RUN });
  plan.pits = [{ x0: -3, x1: 3, z0: LOUNGE.pit.z0, z1: LOUNGE.pit.z1 }];
  plan.domeByModule = true;
  plan.crossWallZ = [v.z0];
}
