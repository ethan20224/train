import { PLAYER } from '../layout';
import {
  BRIDGE_GUARD, DISC, ESCALATOR, F3_LOW_FOOTPRINT_Z0, FLIGHTS, ESCALATOR_BANDS, FUNICULAR, GLASS_FLOOR, HALCYON, LANDINGS, LIFTS, LIFT_SPINE, MERIDIAN, OCULUS, PSD, SPEED_GATES, THRESHOLD, THRESHOLD_CENTREPIECES, THROAT, VESPER, cityFootprints, escalatorEndClosed, escalatorUnits, fareBlockers, GANGWAY, ESCALATOR_VIS, TIME_BRIDGE, timeBridgeBay,
} from '../layoutMetro';
import { boundsOf, circleShape, obbShape, rectShape, type Region, type Shape } from '../player/regions';
import { bathsPlatformHole, bathsRegions } from '../world/metro/baths/plan';
import { HALL_PIER_END_Z } from './disc';
import { escalators } from './escalators';
import { walkFloorHoles, walkRegions } from './walks';
import { shelter } from '../world/metro/shelter/control';
import { f4CutZ, sealRegions } from '../world/metro/shelter/seal/plan';
import { shelterRegions } from '../world/metro/shelter/plan';
import { ghostStationRegions } from '../world/metro/ghostStation/plan';

/** Static metro walkability (spec §2). Movers and their gangways are dynamic (src/metro/disc.ts). */
const C = PLAYER.wallClearance;
const F3 = FLIGHTS.find((f) => f.id === 'F3')!;
const F6 = FLIGHTS.find((f) => f.id === 'F6')!;
/** Under F6 the Halcyon platform is closed from here to its foot: less than 2.3 m under the truss. */
const F6_LOW_X = F6.to - (2.3 + ESCALATOR_VIS.trussDepth / Math.cos((ESCALATOR.angleDeg * Math.PI) / 180)) / Math.tan((ESCALATOR.angleDeg * Math.PI) / 180);
const { cx, cz } = OCULUS;
/** Lift tubes, each with the glazed guard of its spine and counterweight run. */
const liftHoles = (): Shape[] => LIFTS.positions.flatMap(([x, z], i): Shape[] => {
  const g = LIFT_SPINE.guard, far = z + LIFT_SPINE.side[i]! * (g.u + C);
  return [circleShape(x, z, LIFTS.tubeR + C), rectShape(x - g.halfV - C, x + g.halfV + C, Math.min(z, far), Math.max(z, far))];
});
const bandHoles = (bands: readonly (readonly [number, number])[], zMin: number, zMax: number): Shape[] =>
  bands.map(([a, b]) => rectShape(a - C, b + C, zMin, zMax));

/** Newels and the deck between two units at every escalator end of level `y`: only a lane in front of each unit stays open. */
const endHoles = (y: number): Shape[] => escalatorEndClosed(y, C).map((r) => rectShape(r.xMin, r.xMax, r.zMin, r.zMax));

/** Holes in the Grand Hall floor region: the oculus (to the curb), the two F1 throats and the newels at their mouths. */
export const HALL_HOLES: readonly Shape[] = [
  circleShape(cx, cz, OCULUS.curbOuterR + C),
  ...THROAT.bands.map(([a, b]) => rectShape(a - C, b + C, THROAT.zMin, THROAT.zMax + C)),
  ...endHoles(0),
];

/**
 * The fare line as holes in every region that spans the Threshold level (annulus, bridge, funicular top station): each cabinet and
 * glass run padded by SPEED_GATES.collidePad. A region hole (not an obstacle circle) so the seal is exact and costs nothing per query.
 * Lanes are simply the gaps between the cabinet holes.
 */
const fareHoles = (): Shape[] => fareBlockers().map((b) => obbShape(b.cx, b.cz, b.ux, b.uz, b.halfLen + SPEED_GATES.collidePad, b.halfWid + SPEED_GATES.collidePad));

/** Pendulum guard rail and the two halves of the city model, cut out of the annulus with the usual wall clearance. */
const centrepieceHoles = (): Shape[] => {
  const P = THRESHOLD_CENTREPIECES.pendulum;
  return [circleShape(P.x, P.z, P.guardR + 0.03 + C), ...cityFootprints().map((b) => obbShape(b.cx, b.cz, b.ux, b.uz, b.halfLen + C, b.halfWid + C))];
};

function landing(l: { y: number; zMin: number; zMax: number; halfX: number }, holes?: readonly Shape[]): Region {
  return { xMin: -l.halfX + C, xMax: l.halfX - C, zMin: l.zMin + C, zMax: l.zMax - C, y: l.y, ...(holes ? { holes } : {}) };
}

/** The bowed lookout in the north rail of L1: the part of its circle beyond the landing's own edge line. */
function lookout(): Region {
  const { cz: z0, r } = timeBridgeBay(), circle = circleShape(TIME_BRIDGE.bay.x, z0, r - 0.07 - C);
  return { ...boundsOf(circle), zMin: LANDINGS.L1.zMax - C - 0.1, y: LANDINGS.L1.y, circle };
}

function escalatorRegions(): Region[] {
  const h = ESCALATOR.walkCorridorHalf;
  const ext = ESCALATOR.endOverlap;
  return escalatorUnits().flatMap((u): Region[] => {
    const lo = Math.min(u.from, u.to) - ext;
    const hi = Math.max(u.from, u.to) + ext;
    const rect = u.axis === 'z'
      ? { xMin: u.across - h, xMax: u.across + h, zMin: lo, zMax: hi }
      : { xMin: lo, xMax: hi, zMin: u.across - h, zMax: u.across + h };
    const all: Region = {
      ...rect,
      y: u.yTo,
      ramp: { axis: u.axis, from: u.from, to: u.to, yFrom: u.yFrom, yTo: u.yTo },
      conveyor: { axis: u.axis, speed: () => escalators.velocity(u.id) },
    };
    if (u.flight !== 'F4') return [all];
    // where the iris of the sky cuts this flight, it is a way through only while the sky is open (the drill waits for whoever stands there)
    const [z0, z1] = f4CutZ(u.from, u.yFrom);
    return [{ ...all, zMax: z0 }, { ...all, zMin: z0 - 0.02, zMax: z1 + 0.02, strict: true, when: () => shelter.skyOpen }, { ...all, zMin: z1 }];
  });
}

/** Every static metro region. Order matters on exact ties: levels before escalators, so conveyors stop at the ends. */
export function metroStaticRegions(): Region[] {
  const inner = ESCALATOR_BANDS.inner;
  const annulus = circleShape(cx, cz, THRESHOLD.rOuter - C);
  const isl = MERIDIAN.island;
  const doorX = isl.xMax - PSD.inset - C;
  const floor = VESPER.floor;
  const [hx, hz] = HALCYON.centre;
  const [ux, uz] = HALCYON.dir;
  const deep = obbShape(hx, hz, ux, uz, HALCYON.halfLength - C, HALCYON.halfWidth - PSD.inset - C);
  const fare = fareHoles();
  return [
    // Hall gangway: a pier over the oculus that ends at the glass doors of the disc enclosure (the way through is dynamic: src/metro/disc.ts)
    { xMin: -GANGWAY.halfWidth + C, xMax: GANGWAY.halfWidth - C, zMin: cz - OCULUS.curbOuterR - C - 0.2, zMax: HALL_PIER_END_Z, y: DISC.topY },
    landing(LANDINGS.L1, endHoles(LANDINGS.L1.y)),
    lookout(),
    landing(LANDINGS.L2, endHoles(LANDINGS.L2.y)),
    { ...boundsOf(annulus), y: THRESHOLD.y, circle: annulus, holes: [circleShape(cx, cz, THRESHOLD.rInner + C), ...bandHoles(ESCALATOR_BANDS.outer, F3_LOW_FOOTPRINT_Z0, F3.to - 0.3), ...endHoles(THRESHOLD.y), ...liftHoles(), ...fare, ...centrepieceHoles()] },
    landing(LANDINGS.thresholdBridge, [...endHoles(THRESHOLD.y), ...fare]),
    // Funicular top station side landings outside the east Threshold drum wall (flush at -30; cabin bay cut out)
    {
      xMin: FUNICULAR.topStation.xMin, xMax: FUNICULAR.topStation.xMax - C,
      zMin: FUNICULAR.topStation.zMin + C, zMax: FUNICULAR.topStation.zMax - C,
      y: THRESHOLD.y,
      holes: [rectShape(
        FUNICULAR.topStation.bayXMin - C,
        FUNICULAR.topStation.xMax + C,
        FUNICULAR.pit.zMin - C,
        FUNICULAR.pit.zMax + C,
      ), ...fare],
    },
    {
      xMin: -doorX, xMax: doorX, zMin: isl.zMin + C, zMax: isl.zMax - C, y: MERIDIAN.topY,
      holes: [
        circleShape(cx, cz, DISC.wellR + C),
        // F4: under the low truss, to the guard behind it. F5: the opening to its glass.
        ...bandHoles(inner, MERIDIAN.f4FootprintZ[0] + 0.3, MERIDIAN.f4FootprintZ[1] + BRIDGE_GUARD.offset + C),
        ...bandHoles(inner, MERIDIAN.f5OpeningZ[0] - BRIDGE_GUARD.offset - C, MERIDIAN.f5OpeningZ[1] - 0.3),
        ...endHoles(MERIDIAN.topY),
      ],
    },
    {
      xMin: floor.xMin + C, xMax: floor.xMax - C, zMin: floor.zMin + PSD.inset + C, zMax: floor.zMax - PSD.inset - C, y: VESPER.topY,
      holes: [
        circleShape(cx, cz, DISC.wellR + C),
        ...bandHoles(inner, VESPER.f5FootprintZ[0] + 0.3, VESPER.f5FootprintZ[1]),
        rectShape(VESPER.f6OpeningX[0], VESPER.f6OpeningX[1] + C, VESPER.f6OpeningZ[0] - C, VESPER.f6OpeningZ[1] + C),
        ...endHoles(VESPER.topY),
        // Funicular bottom pit + under-incline headroom guard (< 2.3 m under rail/chassis)
        rectShape(FUNICULAR.underTrackGuardXMin - C, FUNICULAR.pit.xMax + C, FUNICULAR.pit.zMin - C, FUNICULAR.pit.zMax + C),
        ...liftHoles(),
        // Boardwalk footbridge: the floor under its stair, landing and bridge mouth is not walkable (src/metro/walks.ts)
        ...walkFloorHoles(),
      ],
    },
    { ...boundsOf(deep), y: HALCYON.topY, obb: deep, holes: [...liftHoles(), ...endHoles(HALCYON.topY), rectShape(F6_LOW_X, F6.to - 0.3, VESPER.f6OpeningZ[0] - C, VESPER.f6OpeningZ[1] + C), bathsPlatformHole()] },
    ...escalatorRegions(),
    // Canopy walk off the Meridian island, forest boardwalks off the Crossing floor (src/metro/walks.ts)
    ...walkRegions(),
    // Shelter: old service tunnel, command gallery, living quarters (their doors are dynamic: src/metro/runtime.ts)
    ...shelterRegions(),
    // The seal: escape stair, its passage and lobby, the service way either side of its blast door (doors are dynamic: src/metro/runtime.ts)
    ...sealRegions(),
    // Ghost Station behind the void wall at L1 (its door is dynamic: src/metro/runtime.ts)
    ...ghostStationRegions(),
    // The Baths: stair and bridge off the Halcyon island, passage, hall, terrace, hot chamber (src/world/metro/baths/plan.ts)
    ...bathsRegions(),
  ];
}
// The glass floor (GLASS_FLOOR) is part of the Crossing floor: walkable, no separate region.
void GLASS_FLOOR;
