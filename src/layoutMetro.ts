/**
 * Meridian Deep metro: world layout. SINGLE SOURCE OF TRUTH for every metro coordinate (spec §2).
 * Source: docs/superpowers/specs/2026-10-06-meridian-deep-metro-design.md. Units: metres, +Y up, +Z north, x < 0 west.
 * Dependency-free (no three.js) so Node tests import it.
 */
import { hallVersion } from './core/hallVersion';
import type { Rect } from './layout';
import type { ObbShape } from './player/regions';

const TAN30 = Math.tan(Math.PI / 6);
const run = (rise: number): number => rise / TAN30;

/** The oculus in the Grand Hall floor; the void, the disc and the sky hole share its vertical axis (cx, cz). */
export const OCULUS = {
  cx: 0, cz: 74,
  r: 9.0, curbOuterR: 9.6, curbHeight: 0.15,
  balustradeR: 9.3, balustradeHeight: 1.1,
  /** Underside of the hall floor slab. */
  slabUnderY: -1.5,
} as const;

/** Bell-shaped descent void about the oculus axis. */
export const VOID = {
  rTop: 9.0, yTop: -1.5, rWide: 20, yWide: -6, yBottom: -30,
  eras: [
    { id: 'stone', yTop: -1.5, yBottom: -10 },
    { id: 'strata', yTop: -10, yBottom: -22 },
    { id: 'polished', yTop: -22, yBottom: -30 },
  ] as const,
  lightRingPitch: 2.5,
} as const;

/** Void wall radius at height y: a carved dome flaring from the oculus to the drum (sine easing), then a cylinder. */
export function voidRadiusAt(y: number): number {
  if (y >= VOID.yTop) return VOID.rTop;
  if (y >= VOID.yWide) {
    const t = (VOID.yTop - y) / (VOID.yTop - VOID.yWide);
    return VOID.rTop + (VOID.rWide - VOID.rTop) * Math.sin((t * Math.PI) / 2);
  }
  return VOID.rWide;
}

type Band = readonly [number, number];
/** Across-axis (x) ranges of the escalator bands: each holds a down and an up unit (ESCALATOR.unitWidth each + 0.4 m deck). */
export const ESCALATOR_BANDS = {
  /** F2, F4, F5 and the Meridian/Vesper deck openings (MERIDIAN.f5OpeningX, navData holes). */
  inner: [[-7.8, -4.2], [4.2, 7.8]] as readonly Band[],
  /** F1, F3 and the hall-floor throats. */
  outer: [[-12, -8.4], [8.4, 12]] as readonly Band[],
} as const;
const INNER = ESCALATOR_BANDS.inner;
const OUTER = ESCALATOR_BANDS.outer;

/** Openings in the hall floor where F1 dives under the slab. */
export const THROAT = {
  bands: OUTER, zMin: 62.5, zMax: 69.3, domeSlotEndZ: 68.5,
  /** z range of the slot cut in the dome's stone over the same bands (void.ts): from where the truss has come through to full headroom under the dome. */
  domeCutZ: [64.4, 70.7],
} as const;

export const ESCALATOR = {
  angleDeg: 30,
  /** Each band holds two units of this width, with a 0.4 m deck between them. */
  unitWidth: 1.6, stepWidth: 1.0, treadDepth: 0.4, handrailHeight: 1.0,
  idleSpeed: 0.2, activeSpeed: 0.65, accel: 0.5, senseRadius: 8,
  /** Walkable corridor half-width of the player's centre on a 1.0 m step (radius 0.35). */
  walkCorridorHalf: 0.15,
  /** Corridor regions extend this far past each end so they overlap the landings. */
  endOverlap: 0.6,
} as const;

/** Visual dimensions of the escalators (src/world/metro/escalators.ts). Metres; v is height above the step line, u runs along the flight from the upper end. */
export const ESCALATOR_VIS = {
  /** Step pitch along the chain (a 0.2 m riser at 30 degrees). */
  pitch: 0.4, stepTreadDepth: 0.4, stepRiserHeight: 0.2, stepThickness: 0.04, stepHalfWidth: 0.497,
  /** Transition radius between the flat run and the incline (both ends). */
  transitionR: 1.2,
  /** Flat run beyond each end of the incline: 3 steps, hidden under the landing deck except for the combplate zone. */
  flatEnd: 1.2,
  /** Steps beyond the combplate sink this far below the landing (smoothstep over sinkStart..sinkEnd metres past the end). */
  sink: 0.14, sinkStart: 0.3, sinkEnd: 0.65,
  /**
   * Lower end: the transition arc is still 0.12 m above the landing at the comb line, so over `combDipLen` metres the steps settle a little
   * faster and run level, `combLift` above the landing, from the moment a tread's front edge meets the comb until its back edge has passed;
   * then they sink under the comb plate over lowSinkStart..lowSinkEnd. The risers are `stepRiserLap` longer than the pitch to stay closed there.
   */
  combDipLen: 1.5, combLift: 0.004, lowSinkStart: 0.2, lowSinkEnd: 0.55, stepRiserLap: 0.07,
  /** Stainless truss: perpendicular depth 1.1 m, half-width, and its top below the step line. */
  trussDepth: 1.1, trussHalfWidth: 0.78, trussTop: -0.26,
  /** Balustrade base (skirt + deck), glass, handrail; offsets from the unit centre. */
  skirtX: 0.505, baseOuterX: 0.76, baseTop: 0.07, baseBottom: -0.3,
  glassX: 0.62, glassThickness: 0.012, glassTop: 0.96,
  railProfileHalf: 0.055, railProfileBottom: 0.925, railProfileTop: 0.96, rubberHalfW: 0.04, rubberHalfH: 0.022, rubberCentreV: 0.978,
  /** Newel end: how far the balustrade base runs past the incline end, and the radius of the handrail loop. */
  newelLength: 0.4, handrailLoopR: 0.1,
  /** Warm skirt light strip height range on the skirt face (above the tread). */
  stripV0: 0.022, stripV1: 0.034,
  /** Combplate: body depth outside the end, tooth length and pitch, thickness, lip height (bottom ends) above the landing. */
  combBody: 0.4, combTeeth: 0.1, combToothPitch: 0.0355, combToothWidth: 0.018, combThickness: 0.012, combLip: 0.045,
} as const;

export type FlightId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6';
export interface FlightDef {
  readonly id: FlightId;
  readonly axis: 'x' | 'z';
  /** Across-axis ranges; each band carries a down unit and an up unit. */
  readonly bands: readonly Band[];
  /** Axis coordinate of the upper end (yFrom) and the lower end (yTo). */
  readonly from: number;
  readonly to: number;
  readonly yFrom: number;
  readonly yTo: number;
}
/** z extent of F6 (and of its openings in the Vesper floor and the Halcyon hall): one 3.6 m band. */
const VESPER_F6_OPENING_Z: Band = [66, 69.6];
/**
 * Upper end of F6 on the Crossing floor. Its band crosses the Halcyon screen doors and the near track on the diagonal, so this x sets the
 * height there: the truss clears the door header (PSD.height) and the train roof (METRO_TRAIN.height) by about 0.1 m or more.
 */
const F6_X = -44.8;
const Z0 = THROAT.zMin; // 62.5
const Z1 = Z0 + run(10); // 79.82
export const FLIGHTS: readonly FlightDef[] = [
  { id: 'F1', axis: 'z', bands: OUTER, from: Z0, to: Z1, yFrom: 0, yTo: -10 },
  { id: 'F2', axis: 'z', bands: INNER, from: Z1, to: Z0, yFrom: -10, yTo: -20 },
  { id: 'F3', axis: 'z', bands: OUTER, from: Z0, to: Z1, yFrom: -20, yTo: -30 },
  { id: 'F4', axis: 'z', bands: INNER, from: Z1, to: Z1 - run(16), yFrom: -30, yTo: -46 },
  { id: 'F5', axis: 'z', bands: INNER, from: 113.6, to: 113.6 - run(24), yFrom: -46, yTo: -70 },
  { id: 'F6', axis: 'x', bands: [VESPER_F6_OPENING_Z], from: F6_X, to: F6_X + run(12), yFrom: -70, yTo: -82 },
];

/** z where F3 (whose low end sits over the Threshold deck) is 3.3 m above that deck: the Threshold annulus is open from here to F3's low end. */
export const F3_LOW_FOOTPRINT_Z0 = Z1 - 3.3 / Math.tan((ESCALATOR.angleDeg * Math.PI) / 180);

export interface EscalatorUnit {
  readonly id: string;
  readonly flight: FlightId;
  readonly axis: 'x' | 'z';
  /** Across-axis centre of the unit's steps. */
  readonly across: number;
  readonly from: number;
  readonly to: number;
  readonly yFrom: number;
  readonly yTo: number;
  readonly dir: 'down' | 'up';
  /** Conveyor travel direction along the axis. */
  readonly sign: 1 | -1;
}
/** All 22 units. In each z band the unit nearer the axis (smaller |x|) runs down; F6's south unit runs down. */
export function escalatorUnits(): EscalatorUnit[] {
  const out: EscalatorUnit[] = [];
  for (const f of FLIGHTS) {
    const travel = (Math.sign(f.to - f.from) || 1) as 1 | -1;
    for (const [a, b] of f.bands) {
      const c0 = a + ESCALATOR.unitWidth / 2;
      const c1 = b - ESCALATOR.unitWidth / 2;
      const down = f.axis === 'z' ? (Math.abs(c0) < Math.abs(c1) ? c0 : c1) : c0;
      for (const c of [c0, c1]) {
        const dir = c === down ? 'down' : 'up';
        out.push({
          id: `${f.id}:${c.toFixed(2)}`, flight: f.id, axis: f.axis, across: c,
          from: f.from, to: f.to, yFrom: f.yFrom, yTo: f.yTo, dir,
          sign: dir === 'down' ? travel : ((-travel) as 1 | -1),
        });
      }
    }
  }
  return out;
}

/**
 * What stands at and between the escalator ends (src/world/metro/escalators.ts, src/metro/navData.ts). `d` is measured outward from the end
 * plane of a flight, `v` is height above the landing.
 */
export const ESCALATOR_END = {
  /** The handrail turnaround of the newel reaches this far past the end plane. */
  reach: 0.635,
  /** Satin deck closing the gap between two units: half width, thickness, height of its edge and of its crown above the step line, end past the end plane. */
  deck: { half: 0.225, bottom: 0, edge: 0.052, crown: 0.06, end: 0.4 },
  /** Anti-slide studs on that deck, one per panel: radius, height, clear run at each end. */
  stud: { r: 0.042, h: 0.03, clear: 0.9 },
  /** Glazed hoop between two newels: distance out, half width, height of its top, tube radius, corner radius. */
  hoop: { d: 0.3, half: 0.272, top: 1.0, tubeR: 0.017, cornerR: 0.11 },
  /** Direction marker on each newel foot: distance out, height of its centre, radius of the lit face, tilt of the face from the horizontal (rad). */
  marker: { d: 0.305, v: 0.128, r: 0.05, tilt: 0.96 },
} as const;

/** One end of an escalator band (two units side by side). `out`: direction along `axis` from the flight onto the landing. */
export interface EscalatorEnd {
  readonly flight: FlightId; readonly end: 'upper' | 'lower'; readonly axis: 'x' | 'z'; readonly band: Band;
  /** Level it stands on, and the axis coordinate of its end plane. */
  readonly y: number; readonly at: number; readonly out: 1 | -1;
}
export function escalatorEnds(): EscalatorEnd[] {
  return FLIGHTS.flatMap((f) => f.bands.flatMap((band): EscalatorEnd[] => {
    const travel = (Math.sign(f.to - f.from) || 1) as 1 | -1;
    return [
      { flight: f.id, end: 'upper', axis: f.axis, band, y: f.yFrom, at: f.from, out: -travel as 1 | -1 },
      { flight: f.id, end: 'lower', axis: f.axis, band, y: f.yTo, at: f.to, out: travel },
    ];
  }));
}
/**
 * Floor closed to walking at the escalator ends of level `y`: newels, the deck and hoop between two units, everything but a lane in front of
 * each unit, as wide as the ride's own corridor (so whoever fits the lane fits the ride). `pad` is the wall clearance added outside the newels (sides and front); the rects start 0.4 m inside the end plane
 * so they overlap the footprint holes under the flights, which begin 0.3 m in.
 */
export function escalatorEndClosed(y: number, pad: number): Rect[] {
  const w = ESCALATOR.unitWidth / 2, h = ESCALATOR.walkCorridorHalf;
  return escalatorEnds().filter((e) => Math.abs(e.y - y) < 1e-6).flatMap((e) => {
    const [a, b] = e.band, u0 = e.at - 0.4 * e.out, u1 = e.at + (ESCALATOR_END.reach + pad) * e.out;
    const lo = Math.min(u0, u1), hi = Math.max(u0, u1);
    return ([[a - pad, a + w - h], [a + w + h, b - w - h], [b - w + h, b + pad]] as const).map(([c0, c1]): Rect =>
      (e.axis === 'z' ? { xMin: c0, xMax: c1, zMin: lo, zMax: hi } : { xMin: lo, xMax: hi, zMin: c0, zMax: c1 }));
  });
}
/** The sign a walker sees at one end of a unit: 'go' where the steps run away from the landing, 'stop' where they arrive. */
export const escalatorSign = (dir: 'down' | 'up', end: 'upper' | 'lower'): 'go' | 'stop' => ((dir === 'down') === (end === 'upper') ? 'go' : 'stop');

/** Glazed guard round an escalator opening (src/world/metro/openingGuard.ts): stone kerb, clear glass, steel blades, one quality handrail. */
export const OPENING_GUARD = {
  kerbH: 0.1, kerbW: 0.11, railTop: 1.1, railW: 0.064, railH: 0.046,
  /** Longest glass panel, and the gap at each blade. */
  panelMax: 1.8, panelGap: 0.009,
  /** Centre line outside an opening's edge, and the run past the mouth beside the newels. */
  offset: 0.065, mouthRun: 0.45,
} as const;

export interface Landing { readonly y: number; readonly zMin: number; readonly zMax: number; readonly halfX: number }
export const LANDINGS = {
  L1: { y: -10, zMin: 79.8, zMax: 83.8, halfX: 17 },
  L2: { y: -20, zMin: 58.5, zMax: 62.5, halfX: 12.4 },
  /** Bridge across the sky hole at the Threshold level (the annulus covers the rest). */
  thresholdBridge: { y: -30, zMin: 79.8, zMax: 83.8, halfX: 10.6 },
} as const satisfies Record<string, Landing>;

/**
 * Landing L1 as the "time bridge" (src/world/metro/timeBridge.ts): mosaic floor, bronze lanterns, and a bowed lookout in the north rail on
 * the line of the Ghost Station's grille. Nothing here reaches the hidden door at the east end.
 */
export const TIME_BRIDGE = {
  /** Mosaic: half length, side of one square module (the landing's width between the edge strips), light balance on the stones. */
  mosaic: { halfX: 15.52, module: 3.88, tint: [1.3, 1.62, 1.75] as readonly [number, number, number] },
  /** Lookout: centre (= GHOST_STATION.axisX), half width at the landing's edge, how far it bows out, baluster pitch. */
  bay: { x: 7.65, halfW: 1.75, depth: 0.75, balusterPitch: 0.115 },
  /** Lantern x on the north and south rail lines (the lookout's two corners carry one each as well). */
  lanternsNorth: [-14.1, -10.1, -6.1, -2.1, 1.9, 13.2] as readonly number[], lanternsSouth: [-2.1, 2.1] as readonly number[],
  /** Strength of the light pools under the lanterns. */
  poolGain: 0.5,
  plaque: { w: 0.62, h: 0.17, tilt: -0.62, text: '\u221210 m \u00b7 1910' },
} as const;
/** Plan circle of the lookout's edge: centre z (its x is TIME_BRIDGE.bay.x) and radius. */
export const timeBridgeBay = (): { cz: number; r: number } => {
  const { halfW, depth } = TIME_BRIDGE.bay, r = (halfW * halfW + depth * depth) / (2 * depth);
  return { cz: LANDINGS.L1.zMax + depth - r, r };
};

export const THRESHOLD = { y: -30, rInner: 10, rOuter: 20, deckThickness: 2, gateX: 8.1, lanesPerSide: 3 } as const;

/** One ashlar block of the drum's courses below y -6.5 (void.ts): 104 to the ring. The Ghost Station's door is exactly one block wide. */
const DRUM_BLOCK_ANG = (Math.PI * 2) / 104;
/**
 * The Ghost Station (spec §7.7): a sealed 1910 platform north of the void wall, running south to north on the line of its grille, entered
 * by a hidden door at the east end of landing L1. World metres; angles are azimuths about the oculus axis, from +x toward +z.
 */
export const GHOST_STATION = {
  y: LANDINGS.L1.y,
  /** Hall: axis x, half span, z extent; `edgeX` platform edge (track to the west), `bedY` track bed; half-ellipse vault in `bay` m bays. */
  axisX: 7.65, halfSpan: 5.4, zMin: 94.6, zMax: 154.6, edgeX: 7.05, bedY: -11.15, trackX: 5.62, springY: -7.5, rise: 3.1, bay: 6,
  /** Bronze grille in the carved stone between the light rings at y -6.5 and -9. */
  grille: { azimuth: Math.acos(7.65 / VOID.rWide), halfWidth: 2.8, yBottom: -8.85, yTop: -6.65 },
  /** Plug door cut out of the ashlar: pushes straight back, then slides south into the rock. */
  door: { azimuth: 7 * DRUM_BLOCK_ANG, halfAngle: DRUM_BLOCK_ANG / 2, yTop: -7.75, push: 0.46, slide: 1.36, emblemY: -8.66, emblemR: 0.08 },
  /** Passage centre line: radially in to `rBend`, north to `bend`, then west through the arch in the platform's east wall. */
  passage: { rIn: 20.95, rBend: 21.85, bend: [15.6, 97.6] as readonly [number, number], half: 0.85, wallH: 1.55 },
  /** Wooden car: body box and the centres of its two platform-side doors. */
  car: { xMin: 4.3, xMax: 6.94, zMin: 104.5, zMax: 119.5, doorZ: [105.7, 118.3] as readonly number[], doorHalf: 0.6 },
  /** Cast-iron gas standards at the two ends of the platform; the south one is what catches the eye through the grille. */
  posts: [[7.86, 99.4], [7.86, 151.4]] as ReadonlyArray<readonly [number, number]>, postLampY: -7.72,
  /** Mouth of the old service tunnel in the north wall (sealed until step 7). */
  tunnel: { x: 10.2, half: 0.75, height: 2.2 },
} as const;

export const SKY = {
  y: -32, holeR: 10,
  /** Clearance added to LIFTS.tubeR for each circular lift-tube slot in the sky plane. */
  liftSlotPad: 0.2,
  /** Depth of the polished stainless rims hanging below the sky plane around lift and funicular slots. */
  slotRimDepth: 0.3,
  /** Offset below SKY.y for the invisible eclipse/slot shadow casters (inside deep shadow frustum, clear of sky plane). */
  casterOffsetY: -0.15,
} as const;

/** CoeLux-like "window to infinity" buried noon sky shader parameters (src/world/metro/sky.ts). Linear RGB + gains. */
export const SKY_LOOK = {
  /** Deep noon sapphire zenith kept below bloom threshold so ACES preserves rich sky saturation. */
  zenithColor: [0.05, 0.21, 0.84] as readonly [number, number, number],
  zenithGain: 1.38,
  /** Luminous pale atmospheric haze at grazing angles. */
  horizonColor: [0.68, 0.82, 1.0] as readonly [number, number, number],
  horizonGain: 1.55,
  horizonPow: 0.42,
  /** Faint luminous atmospheric band near grazing angles (sells infinite depth). */
  grazingBandColor: [0.80, 0.89, 1.0] as readonly [number, number, number],
  grazingBandGain: 0.22,
  grazingBandPow: 5.5,
  /** Subtle broad Rayleigh forward scatter toward the SSE sun side. */
  forwardScatterColor: [0.76, 0.88, 1.0] as readonly [number, number, number],
  forwardScatterGain: 0.14,
  forwardScatterPow: 3.0,
  /** Crisp solar disc angular radii (degrees) and HDR intensity. */
  sunDiscInnerDeg: 0.28,
  sunDiscOuterDeg: 0.36,
  sunDiscGain: 48.0,
  /** Tight inner solar glare + Mie aureole (never blows out the surrounding sky blue). */
  sunCoronaGain: 0.95,
  sunCoronaFalloff: 55.0,
  sunAureoleTightGain: 0.85,
  sunAureoleTightPow: 64.0,
  sunAureoleWideGain: 0.14,
  sunAureoleWidePow: 8.0,
  /** Triangular dither amplitude against 8-bit gradient banding. */
  ditherStrength: 0.5 / 255,
} as const;

export const DISC = {
  r: 3.5, topY: 0, bottomY: -70, vmax: 3, accel: 0.6, minSpeed: 0.05,
  /** Seconds the rider must stand on the docked disc before it departs. */
  departDelay: 2,
  /** Player within this horizontal distance of the other end's gate (same level) calls an empty disc. */
  callRadius: 6,
  /** Railed well in the Meridian island and the Crossing floor. */
  wellR: 4.0,
} as const;

/** Gangways from the hall rim (south) and from the Crossing-floor well rim (south) onto the disc. */
export const GANGWAY = {
  halfWidth: 1.2,
  /** Bronze bridge girder: depth below the deck top, and the clear gap kept to the disc edge. */
  girderDepth: 0.55, discClearance: 0.05,
  /** Glass parapet: total height to the top of the bronze cap; stanchion pitch. */
  parapetHeight: 1.08, stanchionPitch: 1.2,
  /** Gate pilasters either side of the gate leaves; the open leaves tuck behind them. Inner face at halfWidth, outer face of the outer pilaster here. */
  pierOuterX: 2.7, pierDepth: 0.22, pierHeight: 1.34,
  /** Slim bronze pilasters (not blocks): width across the gate line; they stand this far on the hall side of the leaf line. */
  pilasterW: 0.25, pilasterSetback: 0.17,
} as const;

/**
 * The glass enclosure the Sinking Floor rises into at the hall (src/world/metro/discGlass.ts): a cylinder of safety glass round the disc,
 * open at the top, its sliding doors at the end of the gangway, and a sleeve of the same glass hanging below the floor.
 */
export const DISC_GLASS = {
  /** Glass mid-surface: outside the disc (3.5) and its arm castings (3.56), inside the mast rails (4.64). */
  r: 3.68, glassT: 0.018,
  /** Underside of the ring beam, top of the beam, foot of the sleeve (above landing L1 at -10, below the crown at -2.5). */
  glassTop: 2.5, beamTop: 2.7, sleeveBottom: -9,
  /** Doors: half-angle of the opening (the gangway's 2.4 m), radius the leaves run on (outside the fixed glass), angle each leaf slides. */
  doorHalfDeg: 19.5, leafR: 3.755, slideDeg: 19.6,
  /** Outermost face of anything at the doors below head height: the gangway is walkable up to the wall clearance from here. */
  doorFaceR: 3.78,
  /** Slots for the guide arms: clear half-width. */
  slotHalf: 0.042,
  ringPitch: 1.5,
  /** Real seconds of a full door travel and of the docking clamps; the way through counts as open from this door phase on. */
  doorSeconds: 1.3, lockSeconds: 0.7, passPhase: 0.85,
} as const;
/** The Sinking Floor dressing (src/world/metro/disc.ts). Heights are relative to the disc top (the walking surface). */
export const DISC_DETAIL = {
  segments: 96,
  /** Marble slab edge band, and the bronze bowl under it (depth below the slab underside at the centre). */
  slabT: 0.14, bowlDepth: 0.36,
  /** Top inlay (echo of the kiosk floor medallion): brass ring, 16-point dark star, dark band with brass lines. */
  ringR: [1.44, 1.5] as readonly [number, number],
  star: { points: 16, outer: 1.3, inner: 0.56 },
  bandR: [2.7, 3.0] as readonly [number, number], bandLine: 0.035,
  /** Glass floor between the medallion and the outer inlay band: the clear ring, and the width of the fired (frit) edge on each side. */
  glassR: [1.56, 2.64] as readonly [number, number], frit: 0.07,
  /** Wall of the glass car: radius, height of the glass; inside handrail. */
  rimR: 3.38, wallHeight: 2.38, railR: 3.29, railHeight: 1.0,
  /** Warm downlight ring on the underside, just outside the glass floor (emissive): radii. */
  downlightR: [2.72, 2.8] as readonly [number, number],
} as const;

/**
 * The Threshold fare line (spec §2.7; Threshold v2: arc). Three gate lines make the Threshold annulus a sealed ticket hall:
 * `arc` (14 radial lanes on r = GATE_ARC.r round the sky hole, glass dividers down the bridge on x = +-THRESHOLD.gateX), `lobby` (a glass-walled
 * lobby round the two lift doors, entered through 2 lanes) and `funicular` (one lane in each side landing of the top-station alcove). Between lanes stand
 * slim stainless cabinets; the rest of every line is fixed glass. Everything is derived here: the renderer, navigation and tests read
 * the same numbers. Lanes are always walkable (2035: validation is ticketless); cabinets and glass block.
 */
export const SPEED_GATES = {
  /** Clear walking width of a standard lane and of the wide (accessible) lane, measured between cabinet faces. */
  laneClear: 0.9, wideLaneClear: 1.2,
  /** Cabinet: length along the walking direction (x), thickness across it (z), height; the 20 mm shadow-gap plinth. */
  cabinetLength: 1.6, cabinetThickness: 0.2, cabinetHeight: 1.0, plinthGap: 0.02, plinthH: 0.06,
  /** Fixed glass barrier: height, ultra-clear thickness, longest post pitch. */
  glassHeight: 1.1, glassThickness: 0.012, postPitchMax: 1.5,
  /** Moving glass leaves (wings): height, thickness. They swing flat against the cabinet face when a lane opens. */
  leafHeight: 1.35, leafThickness: 0.01,
  /** Lanes in the lift lobby; the arc has 14 (wide, 12 standard, wide); the funicular has one lane per side landing. */
  lanesLobby: 2,
  /** Leaves open over this many REAL seconds. A lane opens when the player is within `approachR` (hysteresis `closeExtra`), or will be
   *  within it `lookAheadSec` from now at the current velocity, so the leaves are fully open before a runner arrives. The LED line
   *  brightens inside `glowR`. */
  panelSeconds: 0.35, approachR: 3.0, closeExtra: 0.5, lookAheadSec: 0.6, glowR: 5.5,
  /** Navigation pad round every cabinet and glass run (less than PLAYER.radius: the 1.0 / 1.1 m barriers are below elbow height, so the
   *  body overlaps them by a hand width and a 0.9 m straight lane keeps a 0.46 m wide corridor for the player's centre; the radial arc lanes narrow
   *  toward the paid end, to about 0.395 m at their inner end (0.835 m clear)). */
  collidePad: 0.22,
} as const;

export type FareLineId = 'arc' | 'lobby' | 'funicular';
/** Centre of a lane or cabinet and its unit pass direction (u), from the unpaid side to the paid side. A cabinet's long axis lies along u. */
export interface FareFrame { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number }
export interface SpeedGateLane {
  readonly line: FareLineId; readonly index: number;
  /** Lane centre (= frame centre), nominal clear width (arc length at the line for the arc) and whether it is the wide lane. */
  readonly x: number; readonly z: number; readonly width: number; readonly wide: boolean;
  /** Narrowest clear gap between the two cabinet faces over the cabinet length (the arc lanes taper toward the paid side). */
  readonly clear: number;
  readonly frame: FareFrame;
  /** Indices (within the line's cabinets) of the cabinets either side of this lane (south/west first). */
  readonly cabSouth: number; readonly cabNorth: number;
}
export interface FareCabinet { readonly line: FareLineId; readonly index: number; readonly x: number; readonly z: number; readonly frame: FareFrame }
export type GlassEnd = 'wall' | 'post' | 'cabinet';
/** Fixed glass run on a line: a straight segment in plan. Ends: 'wall' (drum, post at the wall), 'post', 'cabinet' (glass tucked into the cabinet face). */
export interface FareGlassRun {
  readonly line: FareLineId; readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  readonly end0: GlassEnd; readonly end1: GlassEnd;
}
export interface FareLine {
  readonly id: FareLineId;
  readonly lanes: readonly SpeedGateLane[]; readonly cabinets: readonly FareCabinet[]; readonly glass: readonly FareGlassRun[];
}

/**
 * The arc gate line round the sky hole (Threshold v2): radius `r` about the oculus axis, centred on north (+z), ending on the dividers at
 * x = +-THRESHOLD.gateX (z = cz + r cos(halfAngle) = 84.8). The paid side is inside.
 */
export const GATE_ARC = { r: 13.5, halfAngle: Math.asin(THRESHOLD.gateX / 13.5) } as const;

/** The lift lobby: its glass line sits on x = `x` from `zMin` to `zMax`; the two cross screens run from it west to the drum wall. */
export const LIFT_LOBBY = { x: -13.4, zMin: 71.0, zMax: 85.0, gateCentreZ: 82.0 } as const;
/** Funicular gate line: its cabinets end this far short of the cabin's west edge (FUNICULAR.top[0]), which keeps the line at x = 19.3. */
const FUNICULAR_LINE_CLEAR = 0.6;

/** Drum wall (r = THRESHOLD.rOuter about the oculus axis), nudged 0.05 m into the wall so glass seals against it. */
const DRUM_EMBED = 0.05;
function drumZ(x: number, sign: 1 | -1): number {
  const R = THRESHOLD.rOuter + DRUM_EMBED;
  return OCULUS.cz + sign * Math.sqrt(R * R - (x - OCULUS.cx) * (x - OCULUS.cx));
}
function drumX(z: number, sign: 1 | -1): number {
  const R = THRESHOLD.rOuter + DRUM_EMBED;
  return OCULUS.cx + sign * Math.sqrt(R * R - (z - OCULUS.cz) * (z - OCULUS.cz));
}

/** One cabinet-and-lane group on a straight line along z at `x`, from `zStart` (south face of the first cabinet); indices continue from `base`. `inward` = sign of x pointing to the paid side. */
function gateGroup(id: FareLineId, x: number, inward: 1 | -1, zStart: number, widths: readonly number[], base = { cab: 0, lane: 0 }): { lanes: SpeedGateLane[]; cabinets: FareCabinet[]; zEnd: number } {
  const t = SPEED_GATES.cabinetThickness;
  const fr = (z: number): FareFrame => ({ cx: x, cz: z, ux: inward, uz: 0 });
  const cabinets: FareCabinet[] = [{ line: id, index: base.cab, x, z: zStart + t / 2, frame: fr(zStart + t / 2) }];
  const lanes: SpeedGateLane[] = [];
  let z = zStart + t;
  widths.forEach((w, i) => {
    lanes.push({ line: id, index: base.lane + i, x, z: z + w / 2, width: w, wide: w > SPEED_GATES.laneClear + 1e-9, clear: w, frame: fr(z + w / 2), cabSouth: base.cab + i, cabNorth: base.cab + i + 1 });
    z += w;
    cabinets.push({ line: id, index: base.cab + i + 1, x, z: z + t / 2, frame: fr(z + t / 2) });
    z += t;
  });
  return { lanes, cabinets, zEnd: z };
}

/** The arc line: 14 radial lanes (wide, 12 standard, wide), 15 cabinets, two end glass runs and the two dividers down to the sky-hole edge. */
function arcLine(): FareLine {
  const S = SPEED_GATES, R = GATE_ARC.r, t = S.cabinetThickness, L = S.cabinetLength;
  const widths = [S.wideLaneClear, ...(Array(12).fill(S.laneClear) as number[]), S.wideLaneClear];
  const total = widths.reduce((a, b) => a + b, 0) + (widths.length + 1) * t;
  const endRun = (2 * GATE_ARC.halfAngle * R - total) / 2; // arc length of each end glass run
  const frameAt = (s: number): FareFrame => { // s = arc length from the west end
    const th = -GATE_ARC.halfAngle + s / R;
    return { cx: OCULUS.cx + R * Math.sin(th), cz: OCULUS.cz + R * Math.cos(th), ux: -Math.sin(th), uz: -Math.cos(th) };
  };
  const cabinets: FareCabinet[] = [], lanes: SpeedGateLane[] = [];
  let s = endRun;
  const addCab = (i: number): void => { const f = frameAt(s + t / 2); cabinets.push({ line: 'arc', index: i, x: f.cx, z: f.cz, frame: f }); s += t; };
  addCab(0);
  widths.forEach((w, i) => {
    const f = frameAt(s + w / 2);
    lanes.push({ line: 'arc', index: i, x: f.cx, z: f.cz, width: w, wide: w > S.laneClear + 1e-9, clear: ((w + t) * (R - L / 2)) / R - t, frame: f, cabSouth: i, cabNorth: i + 1 });
    s += w;
    addCab(i + 1);
  });
  const zEnd = OCULUS.cz + R * Math.cos(GATE_ARC.halfAngle), gx = THRESHOLD.gateX;
  const w0 = frameAt(0), w1 = frameAt(endRun), e0 = frameAt(2 * GATE_ARC.halfAngle * R - endRun), e1 = frameAt(2 * GATE_ARC.halfAngle * R);
  const glass: FareGlassRun[] = [
    { line: 'arc', x0: w0.cx, z0: w0.cz, x1: w1.cx, z1: w1.cz, end0: 'post', end1: 'cabinet' },
    { line: 'arc', x0: e1.cx, z0: e1.cz, x1: e0.cx, z1: e0.cz, end0: 'post', end1: 'cabinet' },
    { line: 'arc', x0: -gx, z0: LANDINGS.thresholdBridge.zMin, x1: -gx, z1: zEnd, end0: 'post', end1: 'post' },
    { line: 'arc', x0: gx, z0: LANDINGS.thresholdBridge.zMin, x1: gx, z1: zEnd, end0: 'post', end1: 'post' },
  ];
  return { id: 'arc', lanes, cabinets, glass };
}

let fareCache: readonly FareLine[] | null = null;
/** All three fare lines. Computed once, lazily (LIFTS and FUNICULAR are declared further down this module). */
export function fareLines(): readonly FareLine[] {
  if (fareCache) return fareCache;
  const S = SPEED_GATES;
  const out: FareLine[] = [arcLine()];
  // Lift lobby: the lifts' Threshold doors face east (toward the sky hole), so the lobby is the strip between the drum wall and x = LIFT_LOBBY.x;
  // its 2 lanes sit beside the F3 landing, nearest the arrivals.
  {
    const L = LIFT_LOBBY;
    const widths = Array(S.lanesLobby).fill(S.laneClear) as number[];
    const span = widths.reduce((a, b) => a + b, 0) + (widths.length + 1) * S.cabinetThickness;
    const g = gateGroup('lobby', L.x, -1, L.gateCentreZ - span / 2, widths);
    out.push({
      id: 'lobby', lanes: g.lanes, cabinets: g.cabinets,
      glass: [
        { line: 'lobby', x0: L.x, z0: L.zMin, x1: L.x, z1: g.cabinets[0]!.z - S.cabinetThickness / 2, end0: 'post', end1: 'cabinet' },
        { line: 'lobby', x0: L.x, z0: g.zEnd, x1: L.x, z1: L.zMax, end0: 'cabinet', end1: 'post' },
        { line: 'lobby', x0: drumX(L.zMin, -1), z0: L.zMin, x1: L.x, z1: L.zMin, end0: 'wall', end1: 'post' },
        { line: 'lobby', x0: drumX(L.zMax, -1), z0: L.zMax, x1: L.x, z1: L.zMax, end0: 'wall', end1: 'post' },
      ],
    });
  }
  // Funicular top station. The cabin bay (FUNICULAR.pit z range) is a pit and the cabin is boarded from its two long sides, so riders reach
  // the platform only along the two side landings between the portal jambs and the bay: one lane in each, glass across the bay front and
  // out to the drum wall. (Lanes down the cabin axis would lead into the pit.)
  {
    const x = FUNICULAR.top[0] - S.cabinetLength / 2 - FUNICULAR_LINE_CLEAR;
    const TS = FUNICULAR.topStation, pit = FUNICULAR.pit;
    const t = S.cabinetThickness;
    const south = gateGroup('funicular', x, 1, (TS.zMin + pit.zMin) / 2 - S.laneClear / 2 - t, [S.laneClear]);
    const north = gateGroup('funicular', x, 1, (pit.zMax + TS.zMax) / 2 - S.laneClear / 2 - t, [S.laneClear], { cab: 2, lane: 1 });
    out.push({
      id: 'funicular', lanes: [...south.lanes, ...north.lanes], cabinets: [...south.cabinets, ...north.cabinets],
      glass: [
        { line: 'funicular', x0: x, z0: drumZ(x, -1), x1: x, z1: south.cabinets[0]!.z - t / 2, end0: 'wall', end1: 'cabinet' },
        { line: 'funicular', x0: x, z0: south.zEnd, x1: x, z1: north.cabinets[0]!.z - t / 2, end0: 'cabinet', end1: 'cabinet' },
        { line: 'funicular', x0: x, z0: north.zEnd, x1: x, z1: drumZ(x, 1), end0: 'cabinet', end1: 'wall' },
      ],
    });
  }
  fareCache = out;
  return out;
}
export const speedGateLanes = (): SpeedGateLane[] => fareLines().flatMap((l) => l.lanes);
export const speedGateCabinets = (): FareCabinet[] => fareLines().flatMap((l) => l.cabinets);
/** Half-thickness used for the plan footprint of a glass run (posts and rail are wider than the 12 mm pane). */
const GLASS_FOOT = 0.03;
/** Physical plan footprints (oriented boxes) of every cabinet and glass run: navigation pads them by `collidePad` and cuts them out of the Threshold level. */
export function fareBlockers(): ObbShape[] {
  const S = SPEED_GATES;
  const out: ObbShape[] = [];
  for (const l of fareLines()) {
    for (const c of l.cabinets) out.push({ kind: 'obb', cx: c.frame.cx, cz: c.frame.cz, ux: c.frame.ux, uz: c.frame.uz, halfLen: S.cabinetLength / 2, halfWid: S.cabinetThickness / 2 });
    for (const g of l.glass) {
      const dx = g.x1 - g.x0, dz = g.z1 - g.z0, len = Math.hypot(dx, dz);
      out.push({ kind: 'obb', cx: (g.x0 + g.x1) / 2, cz: (g.z0 + g.z1) / 2, ux: dx / len, uz: dz / len, halfLen: len / 2, halfWid: GLASS_FOOT });
    }
  }
  return out;
}

/** Drum ribs (Threshold v2): `count` evenly spaced on the wall (r = THRESHOLD.rOuter), foot standing `footDepth` proud of it (foot radius rOuter - footDepth >= 19.6). */
export const THRESHOLD_RIBS = { count: 60, yFoot: -30, yTop: -22, footDepth: 0.35, footWidth: 0.22, topWidth: 0.12 } as const;
/** Rib angles in radians, point = centre + r (cos a, sin a); ribs within `funPortalHalfAng + 1.5 deg` of east (the funicular portal) and
 *  ribs inside the north name bay (THRESHOLD_NAME_BAY) are skipped. */
export function thresholdRibAngles(): number[] {
  const out: number[] = [];
  const keep = funPortalHalfAng + (1.5 * Math.PI) / 180;
  for (let k = 0; k < THRESHOLD_RIBS.count; k++) {
    const a = (k * 2 * Math.PI) / THRESHOLD_RIBS.count;
    if (Math.min(a, 2 * Math.PI - a) <= keep) continue;
    if (Math.abs(a - THRESHOLD_NAME_BAY.centre) < THRESHOLD_NAME_BAY.halfAngle) continue;
    out.push(a);
  }
  return out;
}
/** The nearest kept ribs either side of the name bay: they are its frame (portal ribs). */
export function nameBayFrameAngles(): [number, number] {
  const a = thresholdRibAngles();
  const lo = a.filter((x) => x < THRESHOLD_NAME_BAY.centre).pop()!, hi = a.find((x) => x > THRESHOLD_NAME_BAY.centre)!;
  return [lo, hi];
}

/** Three monolithic pale-stone benches on the south arc, facing the sky hole. `bearing` is measured from south toward +x. */
export const THRESHOLD_BENCHES = [-1, 0, 1].map((k) => ({ bearing: (k * 22 * Math.PI) / 180, r: 15.8, arcLength: 4.0, seatH: 0.45, depth: 0.55 })) as ReadonlyArray<{ bearing: number; r: number; arcLength: number; seatH: number; depth: number }>;
/** Navigation circles of the benches at the Threshold level (src/obstacles.ts): a row along the arc, close enough to cover the full seat depth. */
export function thresholdBenchObstacleCircles(): Array<{ x: number; z: number; r: number }> {
  const out: Array<{ x: number; z: number; r: number }> = [];
  for (const b of THRESHOLD_BENCHES) {
    const n = Math.ceil(b.arcLength / 0.4);
    for (let k = 0; k <= n; k++) {
      const ang = b.bearing + ((k / n - 0.5) * b.arcLength) / b.r;
      out.push({ x: OCULUS.cx + b.r * Math.sin(ang), z: OCULUS.cz - b.r * Math.cos(ang), r: 0.36 });
    }
  }
  return out;
}

/**
 * Threshold centrepieces (src/world/metro/threshold/centrepieces/): a Foucault pendulum behind the centre bench, a split-flap board over the
 * station name, and the city model in two halves on the south-east and south-west arcs. `bearing` is measured from south toward +x.
 */
export const THRESHOLD_CENTREPIECES = {
  /**
   * The cable hangs in the only strip of the south arc that is open from the floor to the stone dome: between the drum wall and landing L2
   * (LANDINGS.L2.zMin). The rose runs from the skirting band to the back of the centre bench.
   */
  pendulum: {
    x: 0, z: 56.16, pivotY: -7.05, bobY: -29.44, bobR: 0.33,
    /** Swing amplitude at the bob, stylus tip above the floor at rest, peg circle and peg height. */
    amplitude: 1.13, tipClear: 0.05, pegR: 1.02, pegs: 60, pegH: 0.14,
    /** Guard rail circle and the radius of the inlaid rose. */
    guardR: 1.62, guardH: 0.86, roseR: 1.735,
    /** Turn of the swing plane, degrees a minute: one minute here is one hour of the Earth. */
    precessionDegPerMin: 15,
  },
  /** Free-standing departure board: two columns either side of the station name, the case above it, facing south. */
  board: { z: 92.55, columnX: 4.86, footR: 0.21, yBottom: -26.72, yTop: -23.62, halfW: 4.62, depth: 0.42 },
  /** City model halves: ring sectors in plan (west half mirrored), glass-topped case. Heights above the floor. */
  city: { rIn: 13.9, rOut: 16.7, bearing0: (36 * Math.PI) / 180, bearing1: (66 * Math.PI) / 180, plinthH: 0.32, streetH: 0.92, caseH: 1.96, corner: 0.2 },
} as const;
/** Navigation circles of the board's two column feet at the Threshold level (src/obstacles.ts). */
export const boardObstacleCircles = (): Array<{ x: number; z: number; r: number }> => {
  const B = THRESHOLD_CENTREPIECES.board;
  return [-1, 1].map((s) => ({ x: OCULUS.cx + s * B.columnX, z: B.z, r: B.footR }));
};
/** Plan footprints of the city model for navigation: each half as `n` boxes along its arc (their corners cover the outer curve). */
export function cityFootprints(n = 6): ObbShape[] {
  const C = THRESHOLD_CENTREPIECES.city, out: ObbShape[] = [], da = (C.bearing1 - C.bearing0) / n;
  const rIn = C.rIn * Math.cos(da / 2), rm = (rIn + C.rOut) / 2;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = s * (C.bearing0 + (i + 0.5) * da), sn = Math.sin(a), cs = Math.cos(a);
    out.push({ kind: 'obb', cx: OCULUS.cx + rm * sn, cz: OCULUS.cz - rm * cs, ux: sn, uz: -cs, halfLen: (C.rOut - rIn) / 2, halfWid: C.rOut * Math.tan(da / 2) });
  }
  return out;
}

/**
 * Ticket-hall dressing (src/world/metro/ticketHall.ts): the station identity on the north drum wall and one wayfinding totem per F3 landing.
 * Identity: charcoal lettering silhouetted on the glowing panels of the north name bay (THRESHOLD_NAME_BAY: no ribs across the lettering),
 * 0.12 m off the wall, in front of the panel glass. Totems stand beside the arrival path, in line with a main-line cabinet (not a lane), facing the F3 exits (south).
 */
export const TICKET_HALL = {
  identity: { text: 'MERIDIAN DEEP', yTop: -27.4, yBottom: -28.55, yCentre: -27.9, ruleY: -28.43, width: 11.0, wallInset: 0.12 },
  totem: { height: 2.4, width: 0.56, depth: 0.12, z: 84.16, x: 10.7, faceWidth: 0.46, faceY0: 1.1, faceY1: 2.3, collideR: 0.15, collideStep: 0.14 },
} as const;
/**
 * North name bay: no ribs across the identity lettering. The lettering fills `textFrac` of the identity strip; the bay is that width plus
 * `margin` metres either side, as an angular half-width about north (angle pi/2). The two ribs just outside it are the bay's frame.
 */
export const THRESHOLD_NAME_BAY = (() => {
  const halfText = (TICKET_HALL.identity.width * 0.78) / 2, margin = 0.4;
  return { centre: Math.PI / 2, textFrac: 0.78, margin, halfAngle: (halfText + margin) / THRESHOLD.rOuter } as const;
})();
/** Totem footprint circles at the Threshold level (src/obstacles.ts): a row along x of the totem's width, both landings. */
export function totemObstacleCircles(): Array<{ x: number; z: number; r: number }> {
  const T = TICKET_HALL.totem;
  const out: Array<{ x: number; z: number; r: number }> = [];
  const span = T.width - 2 * T.collideR;
  const n = Math.ceil(span / T.collideStep);
  for (const side of [1, -1] as const) {
    for (let k = 0; k <= n; k++) out.push({ x: side * T.x + (k / n - 0.5) * span, z: T.z, r: T.collideR });
  }
  return out;
}

/** Lift tube heads above the Threshold (src/world/metro/gates.ts): glass tube to `tubeTopY`, then the glass machine room up to LIFTS.headY. */
export const LIFT_HEAD = {
  tubeTopY: -26.0, collarH: 0.14, collarW: 0.12,
  /** Bands that bind the tube, tied back to the spine. */
  bandEvery: 2.2,
  /** Machine room plan: the hull of a circle on the lift axis and a smaller one toward the spine (offset from the lift axis). */
  podR: 1.24, podEndR: 0.6, podEndOffset: 1.35, podEave: 0.06,
  deckT: 0.12, roofT: 0.16,
} as const;

/** Beaux-Arts dressing of the hall-side oculus and throats (src/world/metro/oculus.ts). Heights are above the hall floor (y = 0). */
export const OCULUS_DETAIL = {
  /** The curb ring uses the hall floor hole's 96-vertex polygon exactly (src/world/concourse/floor.ts). */
  ringSegments: 96,
  /** The curb is interrupted this many 96-grid steps either side of due south for the gangway. */
  curbGapSteps: 2,
  /** The ring balustrade stops this many degrees either side of due south (the gate piers fill the gap). */
  balustradeGapDeg: 17,
  /** Top of the brass handrail above the floor: the curb top plus the guard height. */
  handrailTopY: OCULUS.curbHeight + OCULUS.balustradeHeight,
  /** Hanging soffit collar depth below the slab underside; moulding foot and bead sizes of the curbs. */
  collarDepth: 0.28,
  balusterPitch: 0.18, postSpacing: 3.0,
  /** Brass inlay band in the hall floor just outside the curb, as radii. */
  inlayR: [9.65, 9.72] as readonly [number, number],
  /** Throat stone curb width (outside the floor hole edge). */
  throatCurbWidth: 0.32,
  /** Clear glass inside the throat balustrades: offset of its plane toward the opening, height of its top. */
  throatGlass: { offset: 0.138, top: 1.02 },
  /** The oculus-side throat curbs stop short of the oculus curb ring: z limit of the inner long side, x start of the north end. */
  throatInnerCurbZMax: 68.7, throatNorthInnerX: 8.55,
  /** Carved dome: radial rib count and the y range it covers (spec §2.1). */
  ribCount: 48, ribYTop: -1.55, ribYBottom: -6.0,
  ribRingYs: [-2.4, -3.5, -4.7, -6.0] as readonly number[],
} as const;

/** y of the first light ring (one pitch under the hall slab). Rings run every VOID.lightRingPitch down to the Threshold. */
export const VOID_RING_FIRST_Y = OCULUS.slabUnderY - VOID.lightRingPitch;
/** y of every recessed light channel on the void wall (the void shell builds only those above the Threshold's polished era, y > -22). */
export function lightRingYs(): number[] {
  const out: number[] = [];
  for (let y = VOID_RING_FIRST_Y; y > VOID.yBottom + 0.5; y -= VOID.lightRingPitch) out.push(y);
  return out;
}

/** Dressing of the void shell (src/world/metro/void.ts): the three eras, the rings, the landings and the Threshold rim. */
export const VOID_DETAIL = {
  /** Stone era: rusticated ashlar with V-joints; every `bandEvery`-th course projects as a band. Pilasters stop at pilasterTopY. */
  ashlar: { blockW: 1.2, courseH: 0.6, chamfer: 0.04, jointDepth: 0.035, bandEvery: 4, bandProject: 0.1 },
  pilasters: { count: 8, width: 1.5, project: 0.22, topY: -6.0 },
  /** Moulded string course between the stone and strata eras. */
  stringCourseY: -10,
  /** Strata era: height-field grid. Machined (flat) bands, `cutHalf` either side of every ring, landing and era joint. */
  strata: { thetaSegs: 448, ySegs: 208, seed: 19, cutHalf: 0.2, cutBlend: 0.34, maxProtrude: 0.62 },
  /** Polished era: honed limestone panels with shadow gaps, stainless trims. */
  polished: { panelW: 1.5, panelH: 3.0, gap: 0.012, panelThickness: 0.04 },
  /** Light-channel section (stainless bezel, emissive slot). */
  ring: { halfWidth: 0.075, proud: 0.045, slotHalf: 0.032, stripHalf: 0.026, segments: 192 },
  /** Era light colours (kelvin) and the emissive peak of the strips. */
  lightK: { stone: 2700, strata: 4300, polished: 5800, cove: 3200 },
  stripPeak: 2.8,
  /** Landings: slender deck with a pale steel soffit; the warm cove strip sits `coveInset` in from each long edge. */
  deck: { topT: 0.06, depth: 0.5, girderT: 0.1, ribPitch: 2.0, ribDepth: 0.2, coveInset: 0.26, coveWidth: 0.12, wallOverlap: 0.15 },
  /** Threshold rim: stainless lip hangs this far below the deck top; the fascia reaches the underside of the deck. */
  rim: { lipDepth: 0.3, coveY: -31.58, fasciaBottom: THRESHOLD.y - (THRESHOLD.deckThickness - 0.1) },
} as const;

export const LIFTS = {
  cabinR: 1.2, tubeR: 1.4,
  positions: [[-17, 74], [-17, 80]] as ReadonlyArray<readonly [number, number]>,
  stops: [-30, -70, -82] as const,
  /** Roof of the machine room above the Threshold. */
  headY: -23.5,
} as const;

/**
 * White steel spine of each lift: a twin-column ladder mast on the tube's outer side (`side` = sign of z: the only side clear of every
 * doorway, the drum ribs and the Halcyon walkway). Offsets `u` are measured from the lift axis along that side, `v` along x.
 */
export const LIFT_SPINE = {
  side: [-1, 1] as const,
  /** Columns: depth range (u), centre and width across (v). */
  u0: 1.52, u1: 1.84, colV: 0.47, colW: 0.13,
  yTop: LIFT_HEAD.tubeTopY,
  /** Tie arms and rungs every `tiePitch`, from the lowest one up. */
  tiePitch: 3.0,
  /** Glass guard round the spine and counterweight on every floor: half-width (v), outer face (u), height. */
  guard: { halfV: 0.6, u: 1.95, height: 2.2 },
} as const;

/** Hoist: ropes on the lift axis over one big sheave to a counterweight sliding between the spine columns. */
export const LIFT_HOIST = {
  /** The sheave spans from the car ropes (u = 0) to the counterweight ropes (u = 2 r). */
  sheaveR: 0.83, sheaveY: -24.9,
  counterweight: { height: 2.4, width: 0.66, depth: 0.19 },
  /** Car floor height + counterweight centre height (constant rope length). */
  sumY: -110.5,
  /** Car sling: uprights and guide rails at these azimuths (atan2(z, x)), clear of every doorway of both lifts; they never turn. */
  slingAngles: [(67.5 * Math.PI) / 180, (247.5 * Math.PI) / 180] as const,
  /** Crosshead height above the car floor; the ropes end on it. */
  crossheadY: 3.12,
} as const;
/** Counterweight centre height for a car floor height. */
export const liftCounterweightY = (carY: number): number => LIFT_HOIST.sumY - carY;

/**
 * Plan outline (x, z), counter-clockwise, of a lift shaft: the tube circle joined to the spine's rectangle, grown by `grow`. Floors, sky slot
 * and collars are cut to it.
 */
export function liftShaftOutline(lift: number, grow = 0, segs = 44): Array<[number, number]> {
  const [lx, lz] = LIFTS.positions[lift]!, s = LIFT_SPINE.side[lift]!;
  const r = LIFTS.tubeR + grow, hv = LIFT_SPINE.guard.halfV + grow, uo = LIFT_SPINE.guard.u + grow, f = 0.06;
  const local: Array<[number, number]> = []; // (u, v)
  const a0 = Math.asin(hv / r);
  for (let i = 0; i <= segs; i++) { const a = a0 + ((2 * Math.PI - 2 * a0) * i) / segs; local.push([r * Math.cos(a), r * Math.sin(a)]); }
  for (const sv of [-1, 1] as const) for (let i = 0; i <= 3; i++) {
    const a = (sv < 0 ? -Math.PI / 2 : 0) + (i / 3) * (Math.PI / 2);
    local.push([uo - f + f * Math.cos(a), sv * (hv - f) + f * Math.sin(a)]);
  }
  const out = local.map(([u, v]): [number, number] => [lx + v, lz + s * u]);
  return s > 0 ? out.reverse() : out;
}

/** Plan outline (x, z), counter-clockwise, of a lift's machine room, grown by `grow`: the hull of LIFT_HEAD's two circles. */
export function liftPodOutline(lift: number, grow = 0, segs = 40): Array<[number, number]> {
  const [lx, lz] = LIFTS.positions[lift]!, s = LIFT_SPINE.side[lift]!;
  const r0 = LIFT_HEAD.podR + grow, r1 = LIFT_HEAD.podEndR + grow, d = LIFT_HEAD.podEndOffset;
  const t = Math.acos((r0 - r1) / d); // tangent points of the hull, from the +u axis
  const local: Array<[number, number]> = [];
  const n1 = Math.round(segs * 0.35), n0 = segs - n1;
  for (let i = 0; i <= n1; i++) { const a = -t + (2 * t * i) / n1; local.push([d + r1 * Math.cos(a), r1 * Math.sin(a)]); }
  for (let i = 0; i <= n0; i++) { const a = t + ((2 * Math.PI - 2 * t) * i) / n0; local.push([r0 * Math.cos(a), r0 * Math.sin(a)]); }
  const out = local.map(([u, v]): [number, number] => [lx + v, lz + s * u]);
  return s > 0 ? out.reverse() : out;
}

/**
 * Funicular (Stoosbahn principle): a barrel cabin whose floor stays level rides in a carriage that follows the rail. The track is
 * shallow at both stops and steep between them (supersedes Ruling 37's constant slope), so the carriage visibly turns round the drum.
 * Everything derives from the rail curve: a straight stub under each station, an arc, the main incline, an arc, a stub.
 */
const FUN_Z = 74;
const FUN_FLOOR = { below: 1.15, len: 3.6 } as const;
/** Drum centres at the two stops. */
const FUN_TOP_C = [22.5, -30 + FUN_FLOOR.below] as const, FUN_BOT_C = [55.0, -70 + FUN_FLOOR.below] as const;

export const FUNICULAR_TRACK = {
  /** Track angle under both stations (radians); rail radius of the top (crest) and bottom (sag) curves; straight stub beyond each docked carriage centre. */
  thetaStop: (18 * Math.PI) / 180, rTop: 5.5, rBottom: 9.0, stub: 1.3,
  /** Drum centre above the line through both wheel contacts; half wheelbase. */
  railDrop: 2.7, wheelHalf: 1.25,
  /** Rail gauge (half), total structure depth below the railhead. */
  gaugeHalf: 0.92, depth: 0.7,
  /** The built track runs this far past the docked carriage centre at each end. */
  topOverrun: 1.6, bottomOverrun: 1.7,
} as const;

/** Barrel cabin (metres, about the drum axis, which runs along z). */
export const FUNICULAR_DRUM = {
  skinR: 2.15, tyreR: 2.22, halfWidth: 1.2,
  /** Doorway half-width: the open leaves still fit inside the round end face. */
  doorHalf: 0.86, doorH: 2.3,
} as const;

interface RailCurve { main: number; line: number; arcTop: number; arcBottom: number; length: number; p0: readonly [number, number]; a: readonly [number, number]; b: readonly [number, number] }
const railCurve: RailCurve = (() => {
  const T = FUNICULAR_TRACK, t = T.thetaStop, D = T.railDrop, sn = Math.sin(t), cs = Math.cos(t);
  const p0 = [FUN_TOP_C[0] - D * sn, FUN_TOP_C[1] - D * cs] as const, p1 = [FUN_BOT_C[0] - D * sn, FUN_BOT_C[1] - D * cs] as const;
  const a = [p0[0] + T.stub * cs, p0[1] - T.stub * sn] as const, b = [p1[0] - T.stub * cs, p1[1] + T.stub * sn] as const;
  let lo = (40 * Math.PI) / 180, hi = (75 * Math.PI) / 180, m = lo, line = 0;
  for (let i = 0; i < 60; i++) { // main angle whose straight joins the two arcs
    m = (lo + hi) / 2;
    line = (a[1] - b[1] - (T.rTop + T.rBottom) * (cs - Math.cos(m))) / Math.sin(m);
    if ((T.rTop + T.rBottom) * (Math.sin(m) - sn) + line * Math.cos(m) > b[0] - a[0]) lo = m; else hi = m;
  }
  const arcTop = T.rTop * (m - t), arcBottom = T.rBottom * (m - t);
  return { main: m, line, arcTop, arcBottom, length: 2 * T.stub + arcTop + line + arcBottom, p0, a, b };
})();
/** Length of rail between the two docked carriage centres. */
export const FUNICULAR_RAIL_LEN = railCurve.length;

export interface RailPoint { x: number; y: number; /** Angle below the horizontal, radians (the track falls toward +x). */ th: number }
/** Railhead centre line at rail distance `s` from the point under the top stop (negative and beyond FUNICULAR_RAIL_LEN: the stubs run on). */
export function funicularRail(s: number): RailPoint {
  const T = FUNICULAR_TRACK, C = railCurve, t0 = T.thetaStop, m = C.main;
  if (s <= T.stub) return { x: C.p0[0] + s * Math.cos(t0), y: C.p0[1] - s * Math.sin(t0), th: t0 };
  let q = s - T.stub;
  if (q <= C.arcTop) {
    const t = t0 + q / T.rTop;
    return { x: C.a[0] + T.rTop * (Math.sin(t) - Math.sin(t0)), y: C.a[1] - T.rTop * (Math.cos(t0) - Math.cos(t)), th: t };
  }
  q -= C.arcTop;
  let x = C.a[0] + T.rTop * (Math.sin(m) - Math.sin(t0)), y = C.a[1] - T.rTop * (Math.cos(t0) - Math.cos(m));
  if (q <= C.line) return { x: x + q * Math.cos(m), y: y - q * Math.sin(m), th: m };
  x += C.line * Math.cos(m); y -= C.line * Math.sin(m);
  q -= C.line;
  if (q <= C.arcBottom) {
    const t = m - q / T.rBottom;
    return { x: x + T.rBottom * (Math.sin(m) - Math.sin(t)), y: y - T.rBottom * (Math.cos(t) - Math.cos(m)), th: t };
  }
  q -= C.arcBottom;
  return { x: C.b[0] + q * Math.cos(t0), y: C.b[1] - q * Math.sin(t0), th: t0 };
}

export interface FunicularPose {
  /** Drum centre. */
  x: number; y: number;
  /** Carriage angle below the horizontal, radians: the chord through both wheel contacts. The drum itself never turns. */
  pitch: number;
  /** Rail distance of the carriage centre. */
  rail: number;
}
/** Carriage and drum for a carriage centred at rail distance `s`: both wheels exactly on the railhead. */
export function funicularPoseAtRail(s: number): FunicularPose {
  const { wheelHalf: w, railDrop: D } = FUNICULAR_TRACK;
  let h = w, a = funicularRail(s - h), b = funicularRail(s + h);
  for (let i = 0; i < 6; i++) { h += (2 * w - Math.hypot(b.x - a.x, b.y - a.y)) / 2; a = funicularRail(s - h); b = funicularRail(s + h); }
  const pitch = Math.atan2(a.y - b.y, b.x - a.x);
  return { x: (a.x + b.x) / 2 + D * Math.sin(pitch), y: (a.y + b.y) / 2 + D * Math.cos(pitch), pitch, rail: s };
}
const POSE_STEPS = 1024;
/** Drum-centre travel at each of POSE_STEPS + 1 even rail distances. */
const poseTravel = (() => {
  const out = new Float64Array(POSE_STEPS + 1);
  let p = funicularPoseAtRail(0);
  for (let i = 1; i <= POSE_STEPS; i++) { const q = funicularPoseAtRail((FUNICULAR_RAIL_LEN * i) / POSE_STEPS); out[i] = out[i - 1]! + Math.hypot(q.x - p.x, q.y - p.y); p = q; }
  return out;
})();
/** Distance the cabin floor travels between the two stops. */
export const FUNICULAR_TRAVEL = poseTravel[POSE_STEPS]!;
/** Pose after the cabin has travelled `d` metres from the top stop (0 .. FUNICULAR_TRAVEL). */
export function funicularPose(d: number): FunicularPose {
  if (d <= 0) return funicularPoseAtRail(0);
  if (d >= FUNICULAR_TRAVEL) return funicularPoseAtRail(FUNICULAR_RAIL_LEN);
  let lo = 0, hi = POSE_STEPS;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (poseTravel[mid]! <= d) lo = mid; else hi = mid; }
  const f = (d - poseTravel[lo]!) / (poseTravel[hi]! - poseTravel[lo]!);
  return funicularPoseAtRail((FUNICULAR_RAIL_LEN * (lo + f)) / POSE_STEPS);
}

export const FUNICULAR = {
  /** [x, y] of the cabin floor's west edge at the top (-30) and bottom (-70) stops. */
  top: [FUN_TOP_C[0] - FUN_FLOOR.len / 2, -30] as readonly [number, number],
  bottom: [FUN_BOT_C[0] - FUN_FLOOR.len / 2, -70] as readonly [number, number],
  /** Angle of the main incline (radians). */
  slopeRad: railCurve.main,
  /** Level floor: this far below the drum axis. */
  floorBelow: FUN_FLOOR.below,
  z: FUN_Z, cabinLength: FUN_FLOOR.len, cabinWidth: 2 * FUNICULAR_DRUM.halfWidth,
  /** Floor to the top of the drum's tyres. */
  cabinHeight: FUN_FLOOR.below + FUNICULAR_DRUM.tyreR,
  /** Half-width (across z) of everything that moves or carries the track. */
  trackHalfWidth: 1.36,
  /** Slot in the sky plane (y = -32) clearing the drum by >= 0.4 m and the girders by >= 0.25 m. */
  skySlot: { xMin: 20.9, xMax: 30.8, halfZ: 1.6 },
  /** Pit in the Crossing floor under the bottom stop (xMin clears the descending girders at -70). */
  pit: { xMin: 49.4, xMax: 57.4, zMin: FUN_Z - 1.5, zMax: FUN_Z + 1.5, floorY: -73.1 },
  /** Glass end screen east of the docked drum. */
  bottomEndScreenX: 57.45,
  /** The Crossing floor under the track is fenced from here east: everywhere the girders are < 2.3 m above it. */
  underTrackGuardXMin: 47.4,
  /** Top station bay outside the east Threshold drum wall (flush at -30). `bayXMin`: glass screen at the drop in front of the drum. */
  topStation: { xMin: 19.0, xMax: 24.8, zMin: 70.2, zMax: 77.8, portalHeight: 4.2, bayXMin: 20.06 },
  /** Kinematics along the cabin's path (metres/sec). */
  vmax: 3.0, accel: 0.7, minSpeed: 0.05, departDelay: 2.0, callRadius: 6.0, doorSeconds: 0.6,
} as const;

/** White Y-shaped trestles carrying the track over the Crossing floor: x of the feet, half spread of the feet across z, plinth radius. */
export const FUNICULAR_TRESTLES = { x: [35.0, 44.5] as readonly number[], footHalfZ: 2.4, plinthR: 0.42 } as const;
/** Navigation circles of the trestle plinths on the Crossing floor (src/obstacles.ts). */
export const trestleObstacleCircles = (): Array<{ x: number; z: number; r: number }> =>
  FUNICULAR_TRESTLES.x.flatMap((x) => [-1, 1].map((s) => ({ x, z: FUN_Z + s * FUNICULAR_TRESTLES.footHalfZ, r: FUNICULAR_TRESTLES.plinthR })));

/** Half-angle (radians) of the funicular portal cut in the drum wall, round +x: asin((topStation.zMax - cz) / VOID.rWide) ~ 10.95 deg (z 70.2..77.8). */
export const funPortalHalfAng = Math.asin((FUNICULAR.topStation.zMax - OCULUS.cz) / VOID.rWide);

/** Height at world x of the line `off` metres (square to the track) above the railhead; negative = below it. */
function trackLineAt(x: number, off: number): number {
  let lo = -4, hi = FUNICULAR_RAIL_LEN + 4;
  for (let i = 0; i < 48; i++) { const s = (lo + hi) / 2, p = funicularRail(s); if (p.x + off * Math.sin(p.th) < x) lo = s; else hi = s; }
  const p = funicularRail((lo + hi) / 2);
  return p.y + off * Math.cos(p.th);
}
/** Elevation of the funicular railhead at world x. */
export const funicularRailTopAt = (x: number): number => trackLineAt(x, 0);
/** Elevation of the underside of the funicular track structure at world x. */
export const funicularRailUndersideAt = (x: number): number => trackLineAt(x, -FUNICULAR_TRACK.depth);
/** Upper envelope of the passing drum at world x. */
export const funicularCrownAt = (x: number): number => trackLineAt(x, FUNICULAR_TRACK.railDrop + FUNICULAR_DRUM.tyreR);

/** Half-width (across z) of each rail trench cut into the Crossing base floor, about VESPER.trackZ. */
export const TRENCH = { halfWidth: 1.6 } as const;

export const CAVERN = {
  transept: { xMin: -60, xMax: 60, zMin: 54, zMax: 94 },
  nave: { xMin: -20, xMax: 20, zMin: 20, zMax: 128 },
  /** Lowest structure (Halcyon trench) for shadow fitting. */
  yBottom: -84,
  /** Non-walkable base floor field across the cross, outside the Crossing floor. */
  baseFloorY: -72.5,
} as const;

const SHELL_PLINTH_H = 0.45;
const SHELL_REVEAL = 0.4;
const SHELL_PANEL_H_NOMINAL = 1.5;
const SHELL_WALL_H = (SKY.y - SHELL_REVEAL) - (CAVERN.baseFloorY + SHELL_PLINTH_H); // 39.65 m
const SHELL_COURSES = Math.round(SHELL_WALL_H / SHELL_PANEL_H_NOMINAL); // 26

/** Monolith shell (src/world/metro/shell.ts): honed limestone panels on a STACK-BOND grid (aligned joints), hewn from one block. Metres. */
export const SHELL = {
  panelW: 3.0, panelH: SHELL_PANEL_H_NOMINAL, courses: SHELL_COURSES, courseH: SHELL_WALL_H / SHELL_COURSES,
  gap: 0.012, proud: 0.05,
  /** Recessed plinth at the foot of every cavern wall (top at baseFloorY + plinthH = -72.05). */
  plinthH: SHELL_PLINTH_H, plinthRecess: 0.3,
  /** Open band between the wall top (-32.4) and the sky plane (-32.0), lit by a cool emissive strip so the sky floats. */
  reveal: SHELL_REVEAL, revealSetback: 0.3,
  /** 30 mm shadow-gap reveal around wall openings; no vertical joint may fall within minOpeningJointClear of an opening edge. */
  openingRevealGap: 0.03, minOpeningJointClear: 0.3,
  /** Vertical emissive slots on walls >= slotMinWallLen: width, every 4th joint (12 m pitch), min clearance from openings/corners. */
  slotW: 0.12, slotPitch: 12, slotJointStride: 4, slotMinWallLen: 30, minSlotOpeningClear: 1.5,
  /** Re-entrant corners are cut at 45 degrees; each leg is this long. */
  chamfer: 0.6,
  /** Tunnel mouth depth shown behind each portal opening (dark liner until P3-6). */
  portalLiner: 4.0,
  /** Base floor field: flush brushed-stainless division strip pitch, width and height (0 = flush inlay; no brass in cavern). */
  floorGrid: 3.0, stripW: 0.06, stripH: 0,
} as const;

/** Portal openings in the end walls (clear size). Bottom at track bed (railY - bedBelowRail). */
export const PORTAL = { w: 5.0, h: 5.5, bedBelowRail: 0.6, frameDepth: 0.3, ringPitch: 6.0 } as const;

export interface PortalBoreSpec {
  readonly index: number;
  readonly line: 'meridian' | 'vesper' | 'halcyon';
  readonly track: 0 | 1;
  /** 'in' = track's portalIn end (arrivals); 'out' = track's portalOut end (departures). */
  readonly role: 'in' | 'out';
  /** World [x, y, z] of the bore opening centre at the wall mouth plane (y = bedY + PORTAL.h / 2). */
  readonly centre: readonly [number, number, number];
  /** World y of the tunnel track bed (railY - PORTAL.bedBelowRail). */
  readonly bedY: number;
  /** Unit horizontal [fx, fz] pointing OUT of the tunnel into the station (tunnel extends along -facing). */
  readonly facing: readonly [number, number];
}

/** Cross plan outline (x, z), counter-clockwise seen from above. */
export const CROSS_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [-20, 20], [20, 20], [20, 54], [60, 54], [60, 94], [20, 94], [20, 128], [-20, 128], [-20, 94], [-60, 94], [-60, 54], [-20, 54],
];

export const METRO_TRAIN = {
  cars: 4, carLength: 20, gap: 0.5, length: 81.5, width: 2.9, height: 4.0, doorsPerSidePerCar: 3,
  /** Half-aperture (single leaf width) of each car doorway; shared by trainModel.ts and psd.ts (Ruling 31). */
  doorHalf: 0.72,
} as const;
/** Full-height platform screen doors (src/world/metro/psd.ts). */
export const PSD = {
  inset: 0.35, height: 2.6, transomH: 0.25, mullionW: 0.05,
  /** Extra clearance each side beyond METRO_TRAIN.doorHalf so clear aperture >= train opening + 0.1 m (1.56 m). */
  doorHalfPad: 0.06,
  /** Perpendicular distance from track centre to the screen-door line (platform edge 1.55 + inset 0.35). */
  trackToDoorLine: 1.9,
} as const;

/**
 * Detailed slab track + trackside equipment (src/world/metro/track.ts, trackside.ts): cross-module dimensions.
 * Lateral values are metres from the track centre line; y values are metres relative to the rail-head height (railY).
 * Contract with the train: rail head top = railY, gauge 1435 mm (wheel treads 0.62..0.76 in trainModel.ts), and nothing but rails,
 * fastenings and balises above y = -0.05 inside |lateral| < envelopeHalfWidth.
 */
export const TRACK_DETAIL = {
  halfGauge: 1.435 / 2,
  /** Train dynamic envelope half-width (the PSD edge): equipment above y = -0.05 stays outside it. */
  envelopeHalfWidth: PSD.trackToDoorLine - PSD.inset,
  /** Bore inspection benches (mirrors portals.ts: 0.42 m wide, 0.55 m above the bore bed = 0.05 m below rail-head height). */
  boreBench: { width: 0.42, height: 0.55 },
  /** Lateral of the platform-end signal masts (outboard side); the 0.15 m head's inner edge sits at 1.595 m. */
  mastLat: 1.67,
  /**
   * Per line: which side the platform is on (same sign as the PSD row `side`: +1 = the track's right-hand normal (-dz, dx)),
   * platform length, the lateral of the platform-edge wall face (Vesper's retaining wall is 0.16 m thick about the 1.55 m edge),
   * and the y (rel. rail head) of the surfaces outboard equipment stands on: the trench/bed floor, and the mast foot
   * (Meridian: bridge wing kerb ledge at railY - 0.32; Vesper: trench coping at -0.44; Halcyon: the hall invert).
   */
  sites: {
    meridian: { platformSide: -1, platformHalfLen: 45, platformWallLat: 1.55, outboardFloorY: -0.32, mastBaseY: -0.32 },
    vesper: { platformSide: 1, platformHalfLen: 45, platformWallLat: 1.47, outboardFloorY: -0.58, mastBaseY: -0.44 },
    halcyon: { platformSide: -1, platformHalfLen: 45, platformWallLat: 1.55, outboardFloorY: -0.6, mastBaseY: -0.6 },
  },
} as const;

export const MERIDIAN = {
  island: { xMin: -9, xMax: 9, zMin: 29, zMax: 119 } as Rect,
  topY: -46, railY: -47.1, deckThickness: 1.5,
  trackX: [-10.55, 10.55] as const,
  /** Deck opening where F5 drops below the bridge (rider headroom under the deck edge). */
  f5OpeningZ: [107.0, 113.6] as const,
  /** The same two inner bands, as x ranges of the deck openings. */
  f5OpeningX: ESCALATOR_BANDS.inner,
  /** Half-width (x) of the rail deck under the island (tracks on both sides). */
  railDeckHalfWidth: 12.3,
  /** F4 body is too low over the deck here: not walkable beneath it. */
  f4FootprintZ: [52.11, 58.0] as const,
  /** Bridge engineering details (P3-3): expansion gap at nave end walls, hanger rhythm/dimensions, inlay offset. */
  expansionGap: 0.05,
  hangerPitch: 9.0,
  hangerX: 12.22,
  hangerRodR: 0.015,
  rosetteR: 0.125,
  inlayOffset: 0.5,
  inlayWidth: 0.08,
} as const;

/**
 * Low protective edge of the Meridian deck (src/world/metro/meridian.ts): dark stone kerb, clear glass, oak handrail with a warm line under it.
 * The well ring keeps its own glass and takes the oak rail only.
 */
export const BRIDGE_GUARD = {
  kerbH: 0.1, kerbW: 0.09, railTop: 1.1, railW: 0.07, railH: 0.045,
  /** Glass line outside an escalator opening's edge. */
  offset: 0.05,
  /** The side runs carry on this far past the F5 mouth, beside the newels. */
  mouthRun: 0.45,
  /** The low guard round the foot of F4 starts here (the truss itself closes the lower part). */
  f4From: 55.2,
  /** Handrail along the screen-door line: offset from the line to the rail centre, clear of a door edge, kerb offsets. */
  psd: { railD: 0.075, doorClear: 0.12, kerbD: [0.038, 0.084] as const, gateHalf: 0.56 },
} as const;

/**
 * Underside of the Meridian bridge: a shallow vault of ribs (every `ribPitch`, a deep one every second) under the box girder, with one glazed
 * slot per bay under each track. The rib grid is centred on the platform centre and matches the 4.8 m track slabs, so slab joints fall on ribs.
 */
export const BRIDGE_BELLY = {
  /** Skin height at x = 0 and at |x| = edgeX (parabola between them). */
  yMid: -48.6, yEdge: -47.76, edgeX: 11.72,
  ribPitch: 2.4,
  /** Rib depth below the skin at x = 0 (deep / slim) and at the edge. */
  ribDrop: [0.35, 0.2] as const, ribDropEdge: 0.1,
  /** Lowest permitted point: clear of the tallest crown under the bridge (FOREST.underBridgeCapY). */
  yLowest: -49.1,
  /** Ring beam round the disc well. */
  ring: { rOuter: 5.9, yBottom: -48.78 },
  /** Recess round the F5 openings where the soffit stays flat for the riders' headroom. */
  f5Recess: { x: [3.9, 8.1] as const, z: [104.2, 114.2] as const },
  slot: { halfWidth: 0.36, halfLength: 0.85, sMax: 50 },
  /** Light lines either side of each slot row: offset from the track centre, width. */
  line: { offset: 0.62, width: 0.1 },
} as const;
/** Skin height at x. */
export const bellySkinY = (x: number): number => {
  const t = Math.min(1, Math.abs(x) / BRIDGE_BELLY.edgeX);
  return BRIDGE_BELLY.yEdge + (BRIDGE_BELLY.yMid - BRIDGE_BELLY.yEdge) * (1 - t * t);
};
/** Rib depth below the skin at x. */
export const bellyRibDrop = (x: number, deep: boolean): number => {
  const t = Math.min(1, Math.abs(x) / BRIDGE_BELLY.edgeX);
  return BRIDGE_BELLY.ribDropEdge + (BRIDGE_BELLY.ribDrop[deep ? 0 : 1] - BRIDGE_BELLY.ribDropEdge) * (1 - t * t);
};
/** Slot centres along a Meridian track (m from the platform centre): one per rib bay, none where a track balise sits. */
export function bridgeSlotCentres(): number[] {
  const { ribPitch: p, slot } = BRIDGE_BELLY, H = TRACK_DETAIL.sites.meridian.platformHalfLen;
  const balises = [38.5, H + 6, H + 7.2].flatMap((b) => [-b, b]); // src/world/metro/trackside.ts
  const out: number[] = [];
  for (let k = Math.floor(-slot.sMax / p); (k + 0.5) * p <= slot.sMax; k++) {
    const c = (k + 0.5) * p;
    if (Math.abs(c) <= slot.sMax && !balises.some((b) => Math.abs(b - c) < slot.halfLength + 0.4)) out.push(c);
  }
  return out;
}

export const VESPER = {
  floor: { xMin: -58, xMax: 58, zMin: 64, zMax: 84 } as Rect,
  platformXMin: -45, platformXMax: 45,
  topY: -70, railY: -71.1, slabThickness: 1.5,
  trackZ: [62.45, 85.55] as const,
  /** F5 lands here; its low body above the floor is not walkable beneath. */
  f5FootprintZ: [72.03, 78.0] as const,
  /** F6 drops below the floor here (rider headroom under the slab edge). */
  f6OpeningX: [F6_X + 0.3, F6_X + 6.0] as const,
  /** F6 opening z range (same band as FLIGHTS F6). */
  f6OpeningZ: VESPER_F6_OPENING_Z,
} as const;

/** Crossing floor detailing (P3-4): 1.5 m stainless terrazzo grid, enamel wayfinding inlays, glass panel T-grid, well gate (benches moved to PLATFORM_KIT). */
export const CROSSING = {
  floorGrid: 1.5,
  stripW: 0.028,
  inlayWidth: 0.08,
  inlayOffset: 0.5,
  /** Glass floor T-grid: 13 × 12 panes (~1.54 × 1.50 m) with 0.10 m ceramic frit border on each pane. */
  glassPanesX: 13,
  glassPanesZ: 12,
  glassFritWidth: 0.10,
  /** Half-angle (rad) of the south gangway opening in the r = 4.06 Crossing well balustrade ring (clear >= 2.4 m). */
  wellGateHalfAngle: 0.3054, // 17.5 deg -> 2 * 4.06 * sin(17.5°) = 2.44 m
  /** Gap left in the east (x = +58) glass balustrade for the funicular bottom station (P3-8b). */
  funicularEdgeGapZ: [71.8, 76.2] as readonly [number, number],
} as const;

const SQRT1_2 = Math.SQRT1_2;
export const HALCYON = {
  centre: [-20, 74] as readonly [number, number],
  /** Unit long axis (x, z): north-east diagonal. */
  dir: [SQRT1_2, SQRT1_2] as readonly [number, number],
  halfLength: 45, halfWidth: 5,
  /** Deep-hall end sits this far beyond the 90 m island (hall length = ±55 m along axis). */
  portalExtra: 10,
  topY: -82, railY: -83.1,
  /** Hall ceiling soffit height (1 m under base floor -72.5, 2 m under Crossing slab underside -71.5). */
  ceilingY: -73.5,
  /** Coffer grid pitch along the hall axis & across width, and coffer recess depth. */
  cofferPitch: 3.0,
  cofferDepth: 0.24,
  /** Heights above platform (HALCYON.topY) of the two continuous horizontal cool light slots on the long walls. */
  lightSlotHeights: [2.4, 6.0] as readonly [number, number],
  /** Track centres either side of the island, perpendicular to the diagonal. */
  trackOffset: 6.55,
  /** Deep-hall half-width (walls) perpendicular to the diagonal. */
  hallHalfWidth: 10,
} as const;

export const GLASS_FLOOR = { xMin: -30, xMax: -10, zMin: 65, zMax: 83 } as const;

// ---- Oculus mega-lift around the Sinking Floor (plan 2026-12-23 step 2) --------------------------------------------------------

/** Four white masts on the diagonals about the oculus axis, from the Crossing floor to a ring-beam crown under the hall slab. */
export const MEGA_LIFT = {
  /** Mast azimuths about (OCULUS.cx, OCULUS.cz), degrees, measured from +x toward +z. */
  azimuthsDeg: [45, 135, 225, 315] as readonly number[],
  /** Radius of the mast centres. */
  r: 4.9,
  yBottom: DISC.bottomY, yTop: -2.5,
  /** Tapered rounded-box section: across (radial) x along the circle (tangential), linear from base to top. */
  base: { radial: 0.42, tangential: 0.3 }, top: { radial: 0.3, tangential: 0.22 }, edgeR: 0.04,
  /** White steel ring beam at radius `r` on the mast heads, with one sheave housing over each mast. */
  crown: { yBottom: -2.5, yTop: -2.0 },
  /** Dark satin-steel block in the mast's outer slot; y = (DISC.topY + DISC.bottomY) - discY, clamped to the mast. */
  counterweight: { width: 0.26, depth: 0.18, height: 1.6 },
  /** Warm slot down the inner face, brightening within `band` m of the disc height. */
  followLight: { width: 0.012, band: 3, idle: 1.25, peak: 3 },
  /** Navigation circle of a mast where it passes a deck. */
  collar: { obstacleR: 0.32 },
  /** Levels whose decks the masts pass through. */
  penetrations: [MERIDIAN.topY, VESPER.topY] as readonly number[],
} as const;

/** Mast axes in plan; `angle` is radians from +x toward +z. */
export function megaLiftMastCentres(): Array<{ x: number; z: number; angle: number }> {
  return MEGA_LIFT.azimuthsDeg.map((deg) => {
    const angle = (deg * Math.PI) / 180;
    return { x: OCULUS.cx + MEGA_LIFT.r * Math.cos(angle), z: OCULUS.cz + MEGA_LIFT.r * Math.sin(angle), angle };
  });
}

/** Mast navigation circles on the deck at height y (empty for any level the masts do not pass through). */
export function megaLiftObstacleCircles(y: number): Array<{ x: number; z: number; r: number }> {
  if (!MEGA_LIFT.penetrations.includes(y)) return [];
  return megaLiftMastCentres().map(({ x, z }) => ({ x, z, r: MEGA_LIFT.collar.obstacleR }));
}

/** Two bronze scan steles on the hall side (south) of the gangway's rim gate. */
export const HALL_VALIDATOR = {
  x: 1.55,
  z: OCULUS.cz - OCULUS.balustradeR - 0.75,
  y: 0,
  bodyHeight: 0.95,
  obstacleR: 0.16,
  /** Warm ring: HDR at rest, and when the player is within `nearDist` m. */
  idle: 1.3, peak: 3, nearDist: 1.2,
} as const;

export function hallValidatorObstacleCircles(): Array<{ x: number; z: number; r: number }> {
  return ([-1, 1] as const).map((s) => ({ x: s * HALL_VALIDATOR.x, z: HALL_VALIDATOR.z, r: HALL_VALIDATOR.obstacleR }));
}

const OCULUS_SOUTH = Math.PI * 1.5;

/**
 * Manual controls and interior fittings for the Oculus Mega Lift (single source of truth).
 * Top gangway deliberately carries no static obstacle circle so x in [-0.8, 0.8] stays unobstructed.
 */
export const OCULUS_CONTROLS = {
  countdownSeconds: 2.0,
  queuedDwellSeconds: 2.0,
  holdMinClearance: 1.0,
  topPedestal: {
    x: -0.98,
    y: 0,
    z: 69.55,
    yaw: 0.42,
    buttonPos: [-0.957, 0.9244, 69.500] as const,
    reach: 2.5,
  },
  bottomPedestal: {
    x: -1.78,
    y: -70,
    z: 70.00,
    yaw: 0.42,
    buttonPos: [-1.780, -68.9645, 70.000] as const,
    obstacleR: 0.16,
    reach: 2.5,
  },
  interior: {
    helm: {
      angleDeg: 27,
      r: 3.04,
      buttonY: { top: 0.99, bottom: 0.99, hold: 0.93 },
      reach: 2.1,
      obstacleR: 0.22,
    },
    screens: {
      anglesDeg: [-56.25, 56.25] as const,
      r: 3.22,
      centerY: 1.46,
    },
    bench: {
      halfAngleDeg: 26,
      rInner: 2.86,
      rOuter: 3.26,
      seatH: 0.45,
    },
    railRests: {
      anglesDeg: [-101.25, 101.25] as const,
      r: 3.29,
      y: 1.0,
    },
    domeRing: {
      y: 2.74,
      rInner: 1.02,
      rOuter: 1.16,
    },
  },
} as const;

/** Static obstacle circle for the Crossing-level Oculus lift pedestal (none on the top gangway). */
export function oculusControlObstacleCircles(): Array<{ x: number; z: number; r: number; level: number }> {
  const b = OCULUS_CONTROLS.bottomPedestal;
  return [{ x: b.x, z: b.z, r: b.obstacleR, level: VESPER.topY }];
}

/** World position of the exterior call button for either end of the Oculus Mega Lift. */
export function discExteriorButtonPos(end: 'top' | 'bottom'): { x: number; y: number; z: number } {
  const [x, y, z] = (end === 'top' ? OCULUS_CONTROLS.topPedestal : OCULUS_CONTROLS.bottomPedestal).buttonPos;
  return { x, y, z };
}

/** World position of one interior Helm button ('top' | 'bottom' | 'hold') when the disc sits at `discY`. */
export function discHelmButtonPos(kind: 'top' | 'bottom' | 'hold', discY: number): { x: number; y: number; z: number } {
  const H = OCULUS_CONTROLS.interior.helm;
  const a = OCULUS_SOUTH + (H.angleDeg * Math.PI) / 180;
  const radX = Math.cos(a);
  const radZ = Math.sin(a);
  // Looking outward from car center toward the helm: right tangent = fwd × up = (-sin a, 0, cos a).
  const rightX = -radZ;
  const rightZ = radX;
  const lateral = kind === 'top' ? -0.055 : kind === 'bottom' ? 0.055 : 0;
  const inward = -0.03;
  const r = H.r + inward;
  return {
    x: OCULUS.cx + r * radX + lateral * rightX,
    y: discY + H.buttonY[kind],
    z: OCULUS.cz + r * radZ + lateral * rightZ,
  };
}

/** Plan center (x, z) of the interior Helm pedestal inside the Oculus car. */
export function discHelmCenter(): { x: number; z: number } {
  const H = OCULUS_CONTROLS.interior.helm;
  const a = OCULUS_SOUTH + (H.angleDeg * Math.PI) / 180;
  return {
    x: OCULUS.cx + H.r * Math.cos(a),
    z: OCULUS.cz + H.r * Math.sin(a),
  };
}

/** Plan center and geometry of the north crescent observatory bench inside the Oculus car. */
export function discBenchCenter(): {
  x: number;
  z: number;
  rInner: number;
  rOuter: number;
  halfAngleDeg: number;
  angle: number;
} {
  const B = OCULUS_CONTROLS.interior.bench;
  const angle = OCULUS_SOUTH + Math.PI;
  const rMid = (B.rInner + B.rOuter) / 2;
  return {
    x: OCULUS.cx + rMid * Math.cos(angle),
    z: OCULUS.cz + rMid * Math.sin(angle),
    rInner: B.rInner,
    rOuter: B.rOuter,
    halfAngleDeg: B.halfAngleDeg,
    angle,
  };
}

/** Car-local position (y relative to disc floor) and yaw (rotating local +Z toward car axis) of interior ambient glass blade `index`. */
export function discScreenTransform(index: 0 | 1): {
  x: number;
  y: number;
  z: number;
  angle: number;
  angleDeg: number;
  yaw: number;
} {
  const S = OCULUS_CONTROLS.interior.screens;
  const angleDeg = S.anglesDeg[index];
  const angle = OCULUS_SOUTH + (angleDeg * Math.PI) / 180;
  const radX = Math.cos(angle);
  const radZ = Math.sin(angle);
  return {
    x: OCULUS.cx + S.r * radX,
    y: S.centerY,
    z: OCULUS.cz + S.r * radZ,
    angle,
    angleDeg,
    yaw: Math.atan2(-radX, -radZ),
  };
}

/**
 * Docking ring round the Crossing-floor well: a round dark stone collar, all but flush with the floor, wide enough to carry the four masts;
 * and the cradle ring with buffer blocks in the pit below it.
 */
export const DOCK_RING = {
  y: VESPER.topY,
  rInner: 4.06, rOuter: 5.32, raise: 0.02, edgeR: 0.01,
  cradleR: 3.55, buffers: 8,
} as const;

/**
 * Live platform info screens (src/world/metro/infoScreens.ts): double-sided boards showing next train, crowding per car, a line map strip
 * and the line status. Meridian: one slim stainless column (90 mm) beside the island centre line with a cantilevered arm, board hung below it.
 * Halcyon: ceiling-hung on two rods along the island centre line (s = metres along the hall axis from the hall centre; clear of the F6 landing
 * s -20..-4 and the lift tubes s 0..8, and outside the glass-floor light well). Vesper: floor pylons beside the screen doors, between two door
 * pairs (x -34.1 and 27.4, clear of the glass floor, the F6 mouth and the benches). `tracks` index src/metro/tracks.ts TRACKS.
 */
export const INFO_SCREENS = {
  /** Overhead board (Meridian, Halcyon): 2:1, hung so its underside is `bottomAbove` m over the platform. */
  hang: { w: 1.9, h: 0.95, depth: 0.07, bottomAbove: 2.45 },
  /** Floor pylon (Vesper): portrait slab on a slim stem. */
  pylon: { w: 0.8, h: 1.6, depth: 0.08, bottomAbove: 0.45 },
  /** Meridian: column offset from the board centre along the board's width (m), column radius (90 mm dia), arm centre height over the platform, base plate radius. */
  meridian: { z: [46, 66.5, 96] as readonly number[], columnOffset: 1.35, columnR: 0.045, armAbove: 3.62, basePlateR: 0.2 },
  halcyon: { s: [-36, 18, 40] as readonly number[], rodHalfSpan: 0.7 },
  vesper: { x: [-34.1, 27.4] as readonly number[], z: [66.3, 81.7] as readonly number[] },
} as const;

export interface InfoScreenSpec {
  readonly id: string;
  readonly kind: 'hang' | 'pylon';
  readonly mount: 'masts' | 'ceiling' | 'floor';
  /** Board centre on the platform plane (world x, z). */
  readonly x: number;
  readonly z: number;
  /** Platform walking surface y. */
  readonly platformY: number;
  /** Unit horizontal normal of face A (face B faces the other way). */
  readonly normal: readonly [number, number];
  /** Indices into TRACKS this board describes (one or two). */
  readonly tracks: readonly number[];
}

export function infoScreenSpecs(): InfoScreenSpec[] {
  const out: InfoScreenSpec[] = [];
  INFO_SCREENS.meridian.z.forEach((z, i) => out.push({ id: `meridian${i}`, kind: 'hang', mount: 'masts', x: 0, z, platformY: MERIDIAN.topY, normal: [0, 1], tracks: [0, 1] }));
  INFO_SCREENS.vesper.x.forEach((x, i) => INFO_SCREENS.vesper.z.forEach((z, j) =>
    out.push({ id: `vesper${i}${j}`, kind: 'pylon', mount: 'floor', x, z, platformY: VESPER.topY, normal: [1, 0], tracks: [2 + j] })));
  INFO_SCREENS.halcyon.s.forEach((s, i) => out.push({
    id: `halcyon${i}`, kind: 'hang', mount: 'ceiling', platformY: HALCYON.topY, normal: [HALCYON.dir[0], HALCYON.dir[1]], tracks: [4, 5],
    x: HALCYON.centre[0] + HALCYON.dir[0] * s, z: HALCYON.centre[1] + HALCYON.dir[1] * s,
  }));
  return out;
}

/** Collision circles for the Meridian screen columns (island level) and Vesper floor pylons, with their `level`, for src/obstacles.ts. */
export function infoScreenObstacleCircles(): Array<{ x: number; z: number; r: number; level: number }> {
  const out: Array<{ x: number; z: number; r: number; level: number }> = [];
  for (const z of INFO_SCREENS.meridian.z) out.push({ x: INFO_SCREENS.meridian.columnOffset, z, r: INFO_SCREENS.meridian.basePlateR, level: MERIDIAN.topY });
  for (const x of INFO_SCREENS.vesper.x) {
    for (const z of INFO_SCREENS.vesper.z) {
      for (const dz of [-0.3, 0, 0.3]) out.push({ x, z: z + dz, r: 0.2, level: VESPER.topY });
    }
  }
  return out;
}

// ---- Platform life + station kit (src/world/metro/platformKit.ts) -----------------------------------------------------------

export type KitPlatformId = 'meridian' | 'vesper' | 'halcyon';
/** Platform frame: origin o on the centre line, unit u along the platform, v = (-u.z, u.x) across it. PSD lines stand at v = +-psdHalf. */
export interface KitFrame {
  readonly id: KitPlatformId;
  /** Walking surface y. */
  readonly y: number;
  readonly o: readonly [number, number];
  readonly u: readonly [number, number];
  readonly halfLen: number;
  readonly psdHalf: number;
}
export const PLATFORM_KIT_FRAMES: Readonly<Record<KitPlatformId, KitFrame>> = {
  meridian: { id: 'meridian', y: MERIDIAN.topY, o: [0, 74], u: [0, 1], halfLen: 45, psdHalf: MERIDIAN.island.xMax - PSD.inset },
  vesper: { id: 'vesper', y: VESPER.topY, o: [0, 74], u: [1, 0], halfLen: 45, psdHalf: VESPER.floor.zMax - 74 - PSD.inset },
  halcyon: { id: 'halcyon', y: HALCYON.topY, o: HALCYON.centre, u: HALCYON.dir, halfLen: HALCYON.halfLength, psdHalf: HALCYON.halfWidth - PSD.inset },
};
export const KIT_PLATFORMS: readonly KitPlatformId[] = ['meridian', 'vesper', 'halcyon'];

export type KitKind = 'planter' | 'perch' | 'help' | 'fire' | 'mast' | 'charger' | 'fountain' | 'kiosk' | 'lounge' | 'monitor' | 'gate';
/** Which way an item's front looks, in platform terms: 1 = +v, -1 = -v, 2 = +u, -2 = -u. */
export type KitFace = 1 | -1 | 2 | -2;
export interface KitItem {
  readonly kind: KitKind;
  readonly platform: KitPlatformId;
  /** Position on the platform plane: along (u) and across (v) the platform. */
  readonly u: number;
  readonly v: number;
  readonly face: KitFace;
  /** planter length (m). */
  readonly len?: number;
}

/**
 * Platform kit dimensions shared by the renderer, navigation and tests. Item footprints are plan boxes in the item's own frame
 * (x across the front, z along the front normal); the renderer builds everything to the same sizes.
 */
export const PLATFORM_KIT = {
  /** Tactile warning strip inside the PSD line: from `from` to `from + width` metres off the line, `height` tall; a fine light line `lightW` wide starts at `light`. */
  strip: { from: 0.12, width: 0.30, height: 0.006, light: 0.098, lightW: 0.012 },
  /** Car-position plaques (square, side `size`) stand `d` m off the PSD line at every car centre; the stop ticks mark the train ends. */
  plaque: { d: 1.05, size: 0.42 },
  /** Clear zone in front of every PSD door: half-width along the platform and depth off the PSD line (items never enter it). */
  doorKeep: { half: 1.4, depth: 2.0 },
  /** Items on the edge zone stand this far off the PSD line (centre of the footprint). */
  edgeD: 1.15,
  planter: { width: 0.8, seat: 0.40, defaultLen: 5.4 },
  perch: { len: 2.4 },
  kiosk: { len: 3.6, depth: 2.4, height: 2.7 },
  lounge: { len: 5.0, depth: 3.0, height: 2.6, door: 1.8 },
} as const;

/** Door centres along the platform (m from the platform centre): the same rule as src/metro/tracks.ts doorOffsets() (checked in nav-metro-test). */
export function kitDoorOffsets(): number[] {
  const { cars, carLength, gap, length, doorsPerSidePerCar: n } = METRO_TRAIN;
  const out: number[] = [];
  for (let c = 0; c < cars; c++) {
    const start = -length / 2 + c * (carLength + gap);
    for (let k = 0; k < n; k++) out.push(start + ((k + 0.5) * carLength) / n);
  }
  return out;
}
/** Centres of the cars along the platform. */
export function kitCarCentres(): number[] {
  const { cars, carLength, gap, length } = METRO_TRAIN;
  return Array.from({ length: cars }, (_, c) => -length / 2 + c * (carLength + gap) + carLength / 2);
}
/** Mid-points between neighbouring doors (11): the free bays along the PSD line where edge furniture may stand. */
export function kitGapSlots(): number[] {
  const d = kitDoorOffsets();
  return d.slice(1).map((x, i) => (x + d[i]!) / 2);
}

/** World (x, z) of platform coordinates (u, v). */
export function kitWorld(f: KitFrame, u: number, v: number): [number, number] {
  return [f.o[0] + u * f.u[0] - v * f.u[1], f.o[1] + u * f.u[1] + v * f.u[0]];
}
/** Unit world direction of a face code. */
export function kitFaceDir(f: KitFrame, face: KitFace): [number, number] {
  const s = face > 0 ? 1 : -1;
  return Math.abs(face) === 1 ? [-s * f.u[1], s * f.u[0]] : [s * f.u[0], s * f.u[1]];
}
/** Yaw (about +y) that turns a local +z front onto the face direction. */
export function kitYaw(f: KitFrame, face: KitFace): number {
  const [fx, fz] = kitFaceDir(f, face);
  return Math.atan2(fx, fz);
}

type Slot = readonly [slotIndex: number, kind: KitKind];
/**
 * Edge furniture per platform edge (e = +1 is the +v PSD line), as [gap slot index 0..10, kind]. The slots are the 11 bays between
 * doors (kitGapSlots), so no item ever stands in a door zone. Slots 2 and 10 are left empty on Meridian (F4 passes over z 52..58, the
 * F5 opening sits at z 107..114), slots 1..3 and 9 on Vesper (info pylons x -34.1 / 27.4, the glass floor x -30..-10), slots 3..7 on
 * Halcyon (F6 landing, lift tubes).
 */
const KIT_EDGE: Readonly<Record<KitPlatformId, { readonly p: readonly Slot[]; readonly n: readonly Slot[] }>> = {
  meridian: {
    p: [[0, 'fire'], [1, 'mast'], [3, 'help'], [4, 'perch'], [6, 'fountain'], [7, 'mast'], [8, 'help'], [9, 'perch']],
    n: [[0, 'mast'], [1, 'help'], [3, 'fire'], [5, 'fountain'], [6, 'perch'], [7, 'mast'], [8, 'fire'], [9, 'help']],
  },
  vesper: {
    p: [[4, 'help'], [5, 'fountain'], [7, 'mast'], [8, 'perch'], [10, 'fire']],
    n: [[4, 'mast'], [6, 'fire'], [7, 'help'], [8, 'perch'], [10, 'mast']],
  },
  halcyon: {
    p: [[0, 'mast'], [1, 'help'], [2, 'perch'], [8, 'fire'], [10, 'mast']],
    n: [[0, 'fire'], [2, 'mast'], [8, 'help'], [9, 'perch'], [10, 'mast']],
  },
};
/** Centre-line bench-planters (u, length), one phone charger standing at the north end of each; plus the amenity boxes. */
const KIT_CENTRE: Readonly<Record<KitPlatformId, { readonly planters: ReadonlyArray<readonly [number, number]>; readonly kiosk?: readonly [number, KitFace]; readonly lounge?: readonly [number, KitFace] }>> = {
  // Clear of the canopy exit (z < 34), the disc-well ring, the info columns (z 46, 66.5, 96) and the F5 opening.
  meridian: { planters: [[-36, 5.4], [-22.5, 5.4], [8.3, 5.4], [15.8, 5.4], [40.2, 5.4]], kiosk: [-13, 1], lounge: [31, 1] },
  // Clear of the well and the F5 foot (x -8.2..8.2), the glass floor (x -30..-10) and the funicular pit (x > 50).
  vesper: { planters: [[-43, 5.4], [-35.2, 5.4], [13, 5.4], [21, 5.4]], kiosk: [30.5, -1], lounge: [39.5, 1] },
  halcyon: { planters: [] },
};
/** End-of-platform kit, in metres along the platform from the centre: staff gate on the PSD line, system monitor in front of the last doors. At Meridian's north end the monitors stand further back: the outer F5 units arrive in front of them. */
const KIT_END = { gateU: 43.3, gateD: 0.10, monitorU: 40.9, monitorD: 1.7, f5MonitorU: 42.6 } as const;

let kitItemsCache: readonly KitItem[] | null = null;
/** Every kit object of the three platforms (data-driven: add rows to KIT_EDGE / KIT_CENTRE to extend). */
export function kitItems(): readonly KitItem[] {
  if (kitItemsCache) return kitItemsCache;
  const out: KitItem[] = [];
  const slots = kitGapSlots();
  for (const id of KIT_PLATFORMS) {
    const f = PLATFORM_KIT_FRAMES[id];
    for (const e of [1, -1] as const) {
      for (const [si, kind] of KIT_EDGE[id][e > 0 ? 'p' : 'n']) {
        out.push({ kind, platform: id, u: slots[si]!, v: e * (f.psdHalf - PLATFORM_KIT.edgeD), face: (-e) as KitFace });
      }
      for (const s of [1, -1] as const) {
        out.push({ kind: 'gate', platform: id, u: s * KIT_END.gateU, v: e * (f.psdHalf - KIT_END.gateD), face: (-e) as KitFace });
        out.push({ kind: 'monitor', platform: id, u: s * (id === 'meridian' && s > 0 ? KIT_END.f5MonitorU : KIT_END.monitorU), v: e * (f.psdHalf - KIT_END.monitorD), face: (s > 0 ? -2 : 2) as KitFace });
      }
    }
    const c = KIT_CENTRE[id];
    for (const [u, len] of c.planters) {
      out.push({ kind: 'planter', platform: id, u, v: 0, face: 1, len });
      out.push({ kind: 'charger', platform: id, u: u + len / 2 + 0.5, v: 0, face: 1 });
    }
    if (c.kiosk) out.push({ kind: 'kiosk', platform: id, u: c.kiosk[0], v: 0, face: c.kiosk[1] });
    if (c.lounge) out.push({ kind: 'lounge', platform: id, u: c.lounge[0], v: 0, face: c.lounge[1] });
  }
  kitItemsCache = out;
  return out;
}

/** Plan footprint of a kit object in its own frame (x across the front, z along the front normal); null = no footprint (flush fittings). */
export interface KitFoot { readonly shape: 'stadium' | 'box' | 'circle'; readonly hx: number; readonly hz: number; readonly cz: number }
export function kitFootprint(it: KitItem): KitFoot | null {
  switch (it.kind) {
    case 'planter': return { shape: 'stadium', hx: (it.len ?? PLATFORM_KIT.planter.defaultLen) / 2, hz: PLATFORM_KIT.planter.width / 2 + PLATFORM_KIT.planter.seat, cz: 0 };
    case 'perch': return { shape: 'stadium', hx: PLATFORM_KIT.perch.len / 2, hz: 0.3, cz: 0.12 };
    case 'help': return { shape: 'circle', hx: 0.14, hz: 0.14, cz: 0 };
    case 'fire': return { shape: 'box', hx: 0.3, hz: 0.15, cz: 0 };
    case 'mast': return { shape: 'circle', hx: 0.1, hz: 0.1, cz: 0 };
    case 'charger': return { shape: 'circle', hx: 0.13, hz: 0.13, cz: 0 };
    case 'fountain': return { shape: 'box', hx: 0.3, hz: 0.22, cz: 0 };
    case 'kiosk': return { shape: 'box', hx: PLATFORM_KIT.kiosk.len / 2, hz: PLATFORM_KIT.kiosk.depth / 2, cz: 0 };
    case 'monitor': return { shape: 'box', hx: 0.75, hz: 0.15, cz: 0 };
    case 'lounge': case 'gate': return null;
  }
}

/** Inside the waiting lounge (local frame, x along the front, z toward the front): benches along the back and one end wall, and a planted corner. */
export const KIT_LOUNGE_INTERIOR: ReadonlyArray<KitFoot & { readonly cx: number }> = [
  { shape: 'box', cx: -0.5, cz: -1.15, hx: 1.4, hz: 0.25 },
  { shape: 'box', cx: -2.25, cz: 0.1, hx: 0.25, hz: 1.05 },
  { shape: 'circle', cx: 1.95, cz: -1.0, hx: 0.45, hz: 0.45 },
];

/** Local-frame collision circles of a footprint (x, z, r). Stadiums are a row of circles of the half-depth; boxes a ring of circles at most 0.5 m wide. */
function footCircles(f: KitFoot, cx = 0): Array<[number, number, number]> {
  if (f.shape === 'circle') return [[cx, f.cz, f.hx]];
  const out: Array<[number, number, number]> = [];
  if (f.shape === 'stadium') {
    const r = Math.min(f.hz, f.hx), span = Math.max(0, f.hx - r) * 2;
    const n = Math.max(1, Math.ceil(span / Math.min(r, 0.6)));
    for (let k = 0; k <= n; k++) out.push([cx - span / 2 + (span * k) / n, f.cz, r]);
    return out;
  }
  const r = Math.min(0.5, f.hx, f.hz), ax = f.hx - r, az = f.hz - r;
  const nx = Math.max(1, Math.ceil((2 * ax) / 0.4)), nz = Math.max(1, Math.ceil((2 * az) / 0.4));
  for (let i = 0; i <= nx; i++) for (const sz of az < 1e-6 ? [0] : [-1, 1]) out.push([cx - ax + (2 * ax * i) / nx, f.cz + sz * az, r]);
  if (az >= 1e-6) for (let j = 1; j < nz; j++) for (const sx of [-1, 1]) out.push([cx + sx * ax, f.cz - az + (2 * az * j) / nz, r]);
  return out;
}

/** Local-frame circles (x, z, r) of one kit object. The lounge is a walkable glass box: thin wall circles with a door gap, plus the furniture. */
export function kitLocalCircles(it: KitItem): Array<[number, number, number]> {
  if (it.kind === 'lounge') {
    const L = PLATFORM_KIT.lounge, hx = L.len / 2, hz = L.depth / 2;
    const out: Array<[number, number, number]> = [];
    const wall = (x0: number, z0: number, x1: number, z1: number): void => {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4));
      for (let k = 0; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n, 0.1]);
    };
    wall(-hx, -hz, hx, -hz);
    wall(-hx, hz, -L.door / 2 - 0.1, hz);
    wall(L.door / 2 + 0.1, hz, hx, hz);
    wall(-hx, -hz, -hx, hz);
    wall(hx, -hz, hx, hz);
    for (const b of KIT_LOUNGE_INTERIOR) out.push(...footCircles(b, b.cx));
    return out;
  }
  const f = kitFootprint(it);
  return f ? footCircles(f) : [];
}

/** World collision circles of every kit object with their level, for src/obstacles.ts. */
export function kitObstacleCircles(): Array<{ x: number; z: number; r: number; level: number }> {
  const out: Array<{ x: number; z: number; r: number; level: number }> = [];
  for (const it of kitItems()) {
    const f = PLATFORM_KIT_FRAMES[it.platform];
    const [px, pz] = kitWorld(f, it.u, it.v);
    const yaw = kitYaw(f, it.face), c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [lx, lz, r] of kitLocalCircles(it)) out.push({ x: px + lx * c + lz * s, z: pz - lx * s + lz * c, r, level: f.y });
  }
  return out;
}

/** All 12 single-track tunnel bores (in pairs on Meridian, Vesper, and Halcyon end walls), aligned to src/metro/tracks.ts. */
export const PORTALS: readonly PortalBoreSpec[] = (() => {
  const mk = (
    index: number,
    line: PortalBoreSpec['line'],
    track: 0 | 1,
    role: 'in' | 'out',
    x: number,
    railY: number,
    z: number,
    fx: number,
    fz: number,
  ): PortalBoreSpec => {
    const bedY = railY - PORTAL.bedBelowRail;
    return { index, line, track, role, centre: [x, bedY + PORTAL.h / 2, z], bedY, facing: [fx, fz] };
  };
  const hp = HALCYON.halfLength + HALCYON.portalExtra; // 55
  const [hx, hz] = HALCYON.centre;
  const [ux, uz] = HALCYON.dir;
  const px = -uz, pz = ux;
  const hPos = (s: number, t: number): [number, number] => [hx + s * ux + t * px, hz + s * uz + t * pz];
  const [h0InX, h0InZ] = hPos(-hp, +HALCYON.trackOffset);
  const [h0OutX, h0OutZ] = hPos(+hp, +HALCYON.trackOffset);
  const [h1InX, h1InZ] = hPos(+hp, -HALCYON.trackOffset);
  const [h1OutX, h1OutZ] = hPos(-hp, -HALCYON.trackOffset);

  return [
    // Meridian (z = 20 south, z = 128 north): track 0 (x -10.55) runs +z, track 1 (x +10.55) runs -z
    mk(0, 'meridian', 0, 'in', MERIDIAN.trackX[0], MERIDIAN.railY, CAVERN.nave.zMin, 0, +1),
    mk(1, 'meridian', 0, 'out', MERIDIAN.trackX[0], MERIDIAN.railY, CAVERN.nave.zMax, 0, -1),
    mk(2, 'meridian', 1, 'in', MERIDIAN.trackX[1], MERIDIAN.railY, CAVERN.nave.zMax, 0, -1),
    mk(3, 'meridian', 1, 'out', MERIDIAN.trackX[1], MERIDIAN.railY, CAVERN.nave.zMin, 0, +1),
    // Vesper (x = -60 west, x = +60 east): track 0 (z 62.45) runs +x, track 1 (z 85.55) runs -x
    mk(4, 'vesper', 0, 'in', CAVERN.transept.xMin, VESPER.railY, VESPER.trackZ[0], +1, 0),
    mk(5, 'vesper', 0, 'out', CAVERN.transept.xMax, VESPER.railY, VESPER.trackZ[0], -1, 0),
    mk(6, 'vesper', 1, 'in', CAVERN.transept.xMax, VESPER.railY, VESPER.trackZ[1], -1, 0),
    mk(7, 'vesper', 1, 'out', CAVERN.transept.xMin, VESPER.railY, VESPER.trackZ[1], +1, 0),
    // Halcyon (s = ±55 diagonal): track 0 (t +6.55) runs +u, track 1 (t -6.55) runs -u
    mk(8, 'halcyon', 0, 'in', h0InX, HALCYON.railY, h0InZ, +ux, +uz),
    mk(9, 'halcyon', 0, 'out', h0OutX, HALCYON.railY, h0OutZ, -ux, -uz),
    mk(10, 'halcyon', 1, 'in', h1InX, HALCYON.railY, h1InZ, -ux, -uz),
    mk(11, 'halcyon', 1, 'out', h1OutX, HALCYON.railY, h1OutZ, +ux, +uz),
  ];
})();

const DEEP_ELEV = (70 * Math.PI) / 180;
const DEEP_AZ: readonly [number, number] = [Math.sin(Math.PI / 8), -Math.cos(Math.PI / 8)]; // toward SSE in (x, z)
export const DEEP_SUN = {
  /** Unit vector toward the artificial sun. */
  direction: [Math.cos(DEEP_ELEV) * DEEP_AZ[0], Math.sin(DEEP_ELEV), Math.cos(DEEP_ELEV) * DEEP_AZ[1]] as readonly [number, number, number],
  color: [1.0, 0.97, 0.92] as readonly [number, number, number],
  intensity: 7.0,
} as const;

/** Initial deep look (Phase 5 look-dev tunes these by screenshot). Colours are linear RGB. */
export const DEEP_LOOK = {
  fog: [0.62, 0.68, 0.76] as readonly [number, number, number], fogDensity: 0.0012,
  background: [0.02, 0.022, 0.026] as readonly [number, number, number],
  exposure: 0.9, bloom: 0.55, bloomThreshold: 1.0,
  split: 0.35, contrast: 0.35, saturation: 1.0,
  shadowTint: [0.95, 0.98, 1.05] as readonly [number, number, number],
  highlightTint: [1.0, 1.0, 0.98] as readonly [number, number, number],
  hemiSky: [0.75, 0.85, 1.0] as readonly [number, number, number],
  hemiGround: [0.55, 0.53, 0.5] as readonly [number, number, number],
  hemi: 0.6, probe: 0.8,
  /** Cube-capture point for the deep environment (over the Crossing floor). */
  capture: [0, -60, 74] as readonly [number, number, number],
} as const;

/** Void environment capture point (inside the shaft, below the surface hall; captured in the surface state). */
export const VOID_LOOK = {
  capture: [0, -15, 74] as readonly [number, number, number],
} as const;

export const MAP_WALL = { z: 20, xMin: -20, xMax: 20, yMin: -41, yMax: -34 } as const;
/** The falling water: the original cavern's west wall, or (Living Cavern, `?hall=grand`) where the rain vortex is heard, see CAVERN_SHELL. */
export const WATER_WALL = hallVersion === 'classic'
  ? { x: -60, zMin: 54, zMax: 94, yMin: -70, yMax: -34 }
  : { x: -62.5, zMin: 71, zMax: 77, yMin: -70, yMax: -34 };

/**
 * Original cavern: cloud-forest waterfall over the west wall (src/world/metro/classicCavern/waterWall.ts + waterfall*.ts). Rock depth is measured from x = WATER_WALL.x
 * toward +x and never exceeds maxDepth (face stays at x <= -58.35, clear of the Crossing floor edge at x = -58).
 * Cascades (z centre, ribbon width at the lip) keep clear of both Vesper bores (z 62.45, 85.55, 5 m wide + cut margin).
 */
export const WATERFALL = {
  yTop: WATER_WALL.yMax, yBase: -72.5, poolY: -72.26,
  maxDepth: 1.55,
  /** Clear margin around each bore opening where the rock is cut away (m, before snapping to the 0.2 x 0.14 m grid). */
  boreCutMargin: 0.4,
  cascades: [
    { z: 56.6, w: 1.5 },
    { z: 68.2, w: 2.2 },
    { z: 74.0, w: 5.0 },
    { z: 80.2, w: 2.6 },
    { z: 91.2, w: 1.6 },
  ] as ReadonlyArray<{ readonly z: number; readonly w: number }>,
} as const;

/**
 * The Living Cavern (user-approved 2026-12-23, overgrown 2026-12-24): one flowing sandstone shell round the whole Crossing cavern, swallowed by
 * jungle. The section curves live in src/metro/cavernShell.ts, the banyan roots and the vortex cliff in src/metro/cavernRelief.ts; here are the numbers other modules share. The hidden shelter panels keep the course grid of SHELL.
 */
export const CAVERN_SHELL = {
  /** Rain vortex: axis, still water level (a hand below the Crossing floor), pool radius, rim width, water radius at the halo ring. */
  vortex: { x: -65.2, z: 74, waterY: -70.32, poolR: 6.4, rimW: 0.5, rTop: 4.4, ringY: -33.25 },
  /** Apse in the west end wall, behind the wall line and between the two tunnels: plan radius at the foot and higher up. */
  apse: { rFoot: 7.4, rTop: 9.6, y: [-65.5, -50] as readonly [number, number] },
  /** Opening in the shell round the live map (half width, bottom, top, corner radius) and the width of its lip. */
  map: { halfW: 18.75, y0: -40.7, y1: -34.25, r: 1.5, lip: 0.45 },
  /** Width of the soft lip round the tunnel mouths. */
  mouthLip: { meridian: 0.6, vesper: 1.1 },
  /** Spring where the forest stream comes out from under the shell (south-west corner). */
  spring: { xMin: -60, xMax: -57.85, zMin: 54.2, zMax: 60.75, y: -72.26 },
} as const;
export const DROPLETS = { count: 2400, rInner: 21, rOuter: 38, yTop: -33, yBottomMin: -42, bridgeExclusionHalfX: 12.5 } as const;

/**
 * Cloud forest (user ruling 2026-11-23, docs/meridian-deep-handoff/CLOUD-FOREST-PLAN.md): planted in the non-walkable base
 * floor field (y = CAVERN.baseFloorY) of the two nave arms under the Meridian bridge and the two transept strips beyond the
 * Vesper tracks. Pure data; placement lives in src/metro/forestLayout.ts, geometry in src/world/metro/forest.ts.
 */
export const FOREST = {
  /** Planting beds (x, z), inset 0.6 m from the cavern walls. The transept beds stop short of the Vesper bores and the end walls. */
  beds: [
    { id: 'naveS', xMin: -19.4, xMax: 19.4, zMin: 20.6, zMax: VESPER.trackZ[0] - TRENCH.halfWidth - 0.3 },
    { id: 'naveN', xMin: -19.4, xMax: 19.4, zMin: VESPER.trackZ[1] + TRENCH.halfWidth + 0.3, zMax: 127.4 },
    { id: 'transS', xMin: -57.0, xMax: 57.0, zMin: 54.6, zMax: VESPER.trackZ[0] - TRENCH.halfWidth - 0.3 },
    { id: 'transN', xMin: -57.0, xMax: 57.0, zMin: VESPER.trackZ[1] + TRENCH.halfWidth + 0.3, zMax: 93.4 },
  ] as ReadonlyArray<{ readonly id: string } & Rect>,
  /** Absolute ceiling for any foliage: below the kinetic droplets (DROPLETS.yBottomMin) and the map wall. */
  capY: DROPLETS.yBottomMin - 1.5,
  /** Under the Meridian rail deck, wings and trains (|x| < bridgeHalfX) foliage stays below this. */
  bridgeHalfX: 12.7, underBridgeCapY: -49.6,
  /** Vesper train envelope beside the beds: nothing below envelopeTopY within envelopeHalfZ of a track centre. */
  vesperEnvelopeHalfZ: 1.95, vesperEnvelopeTopY: -66.4,
  /** F5 (north nave): nothing above the truss underside (step line - trussClear) inside the inner bands widened by bandPad. */
  f5TrussClear: 1.7, f5BandPad: 0.35,
  /** Ground terrain: mound height above the base floor and the grid pitch of the terrain mesh. */
  groundRise: 1.1, groundPitch: 0.7,
  /** Ground mist: height band (world y) and strength; drifts in REAL time. */
  mist: { yBottom: CAVERN.baseFloorY, yTop: -66.8, strength: 0.34, color: [0.80, 0.86, 0.86] as readonly [number, number, number] },
  /** Placement seed (deterministic forest). */
  seed: 2035,
} as const;

/**
 * Original cavern: the Root Wall (user ruling 2026-11-23): a colossal strangler fig grows out of the east end wall (x = +60), its trunks braided
 * against the wall under the sky and its roots pouring ~35 m down to the base floor, arching over both Vesper east bores.
 * Pure data; plan and relief field live in src/metro/rootWallLayout.ts, geometry in src/world/metro/classicCavern/rootWall.ts.
 */
export const ROOT_WALL = {
  /** Wall face the relief stands on (the shell's stone panels face at x = 60 - SHELL.proud). */
  faceX: 59.95,
  /** Relief extent on the wall (the 0.6 m corner chamfers excluded) and trunk top / floor. */
  zMin: 54.7, zMax: 93.3, yTop: -33.3, yFloor: CAVERN.baseFloorY,
  /** Nothing of the fig may come nearer than boreMargin to a portal opening (z +-PORTAL.w/2, bed to bed + PORTAL.h); the relief fades out over boreSoft. */
  boreMargin: 0.15, boreSoft: 0.45,
  /** Relief depth caps (m in front of the face): roots below capRampY[0] stay within 58.6 <= x; the trunk mass may reach 57.0 above capRampY[1]. */
  depthCapLow: 1.28, depthCapHigh: 2.7, capRampY: [-58, -48] as readonly [number, number],
  /** Hard floor on x for any part of the fig below y = lowY (the Crossing floor edge is x = 58). */
  minXBelow: 57.0, lowY: -60, rootMinX: 58.6,
  /** Crown: foliage x range, clump top cap (below the sky plane), mirrors the droplet ring clearance. */
  crown: { xMin: 49.0, yMin: -45.5, yMax: -34.0, topCapY: -32.8, dropletClear: 0.5 },
  /** Aerial root strand length range (m) and the lowest point they may reach. */
  aerial: { lenMin: 10, lenMax: 20, yMin: -60 },
  /** Relief grid pitch (m) and placement seed. */
  gridPitch: 0.18, seed: 7731,
} as const;

/** A straight walkable run of a timber walk: axis-aligned, flat or sloped, `across` is the centre line's fixed coordinate. */
export interface WalkSeg {
  readonly id: string;
  /** stair = ramp <= 30 deg built as steps; bridge/deck/ramp = timber deck (ramp <= 1:12). */
  readonly kind: 'stair' | 'bridge' | 'deck' | 'ramp';
  readonly axis: 'x' | 'z';
  readonly across: number;
  readonly from: number;
  readonly to: number;
  readonly yFrom: number;
  readonly yTo: number;
}
/** Flat landing / corner pad of a walk. `open` lists the sides where a run joins (mouth centred on `c`, half `half`). */
export interface WalkPad {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly hx: number;
  readonly hz: number;
  readonly y: number;
  readonly open: ReadonlyArray<{ readonly side: 'n' | 's' | 'e' | 'w'; readonly c: number; readonly half: number }>;
}

/** The canopy walk's west arm belongs to the Living Cavern; the original cavern keeps its own walk. */
const WEST_WALK = hallVersion === 'grand';
/**
 * Canopy walk (user-approved 2026-11-23). Leaves the floating Meridian island through a gap in its SOUTH end balustrade
 * (x +-gapHalf, z = island.zMin), so no platform screen door is touched. South of the island (z 20..29, between the two
 * train lines, x within +-9) it is flat at the island deck level, climbs a 28 deg stair EAST to yCross, crosses OVER the east
 * train envelope (x 9.0..12.1, top y -43; deck underside >= 0.6 m above it) at z = 25.8 (south of the island, so clear of
 * every screen door, the hangers at z = 29 and the droplets), then turns NORTH and descends at 1:12 along x = 14.6 beside the
 * bridge (hangers at x = 12.22) through the east treetops to a viewing platform over the south nave arm at z 55.6..59.8.
 * Droplets (bottom >= -42, ring r 21..38 about (0, 74)) never come within 0.6 m of a walker's head (deck <= -44.4 there).
 * Hung from the buried sky on hairline stainless rods every ~4.6 m (like the bridge hangers). Width 2.0 m, rail line +-1.0.
 *
 * Living Cavern only (`?hall=grand`, user-approved 2026-12-24): from the same first pad a second arm mirrors the stair and the crossing to the WEST
 * train, then leaves the straight and winds (`west.curve`, a spline, falling 1:12) through the treetops of the west transept, 22 m over the
 * tracks and the Crossing floor, to a round lookout in the spray of the rain vortex. Its deck is glass between steel ribs.
 */
export const CANOPY_WALK = {
  halfWidth: 1.0,
  /** Gap half-width cut into the island south end balustrade (x = +-gapHalf). */
  gapHalf: 1.0,
  /** Deck level over the train envelope (envelope top is -43.0). */
  yCross: -42.0,
  /** Hairline rod pitch (m) and offset outside the rail line. */
  rodPitch: 4.6, rodOffset: 0.07,
  segs: [
    { id: 'exit', kind: 'deck', axis: 'z', across: 0, from: 29.0, to: 26.8, yFrom: -46, yTo: -46 },
    { id: 'stair', kind: 'stair', axis: 'x', across: 25.8, from: 1.0, to: 8.4, yFrom: -46, yTo: -42.0 },
    { id: 'cross', kind: 'bridge', axis: 'x', across: 25.8, from: 8.4, to: 13.6, yFrom: -42.0, yTo: -42.0 },
    { id: 'walk', kind: 'ramp', axis: 'z', across: 14.6, from: 26.8, to: 55.6, yFrom: -42.0, yTo: -44.4 },
    ...(WEST_WALK ? [
      { id: 'stairW', kind: 'stair', axis: 'x', across: 25.8, from: -1.0, to: -8.4, yFrom: -46, yTo: -42.0 },
      { id: 'crossW', kind: 'bridge', axis: 'x', across: 25.8, from: -8.4, to: -13.6, yFrom: -42.0, yTo: -42.0 },
    ] as const : []),
  ] as readonly WalkSeg[],
  pads: [
    { id: 'turnS', x: 0, z: 25.8, hx: 1, hz: 1, y: -46, open: [{ side: 'n', c: 0, half: 1 }, { side: 'e', c: 25.8, half: 1 }, ...(WEST_WALK ? [{ side: 'w', c: 25.8, half: 1 }] as const : [])] },
    { id: 'turnE', x: 14.6, z: 25.8, hx: 1, hz: 1, y: -42.0, open: [{ side: 'w', c: 25.8, half: 1 }, { side: 'n', c: 14.6, half: 1 }] },
    { id: 'view', x: 15.2, z: 57.7, hx: 2.1, hz: 2.1, y: -44.4, open: [{ side: 's', c: 14.6, half: 1 }] },
    ...(WEST_WALK ? [{ id: 'turnW', x: -14.6, z: 25.8, hx: 1, hz: 1, y: -42.0, open: [{ side: 'e', c: 25.8, half: 1 }, { side: 'n', c: -14.6, half: 1 }] }] as const : []),
  ] as readonly WalkPad[],
  /** The west arm's spline from the pad's edge, its fall, and the round lookout at its end. */
  west: WEST_WALK ? {
    curve: [[-14.6, 26.8], [-14.6, 32], [-14.6, 38], [-14.5, 44], [-15.0, 50], [-16.8, 56.2], [-21.4, 61.2], [-28, 62.3], [-35, 59.9], [-42, 59.2], [-48, 61.9], [-51.6, 66.8], [-52.8, 71.6]] as ReadonlyArray<readonly [number, number]>,
    slope: 1 / 12.2, stationPitch: 0.6, lookoutR: 2.5,
  } : null,
} as const;

/**
 * Forest boardwalk (user-approved 2026-11-23), one route per side: EAST as written (south transept strip + south nave arm),
 * WEST is its point reflection about the cavern centre (x -> -x, z -> 148 - z: north strip + north nave arm), so no stair
 * ever sits near the F6 escalator mouth (west end of the Crossing floor, z 66..69.6). From the Crossing floor (y -70)
 * beyond the boarding zone: a 29 deg stair climbs along x just inside the Vesper screens to a landing at bridgeY, a
 * footbridge crosses OVER the Vesper track (screen doors top out at -67.4, trains at -67.1; deck top -66.0, underside -66.35,
 * 4.75 m above the rails) to a second landing in the strip, and a ~26 deg stair descends along the strip to ground level.
 * The boardwalk then flows along a Catmull-Rom spline (radius >= 4 m) through the strip, bends into the nave arm and runs
 * under the Meridian bridge to a round belvedere pad. Deck 0.4-0.7 m above the (mounded) forest floor, 1.8 m wide, timber
 * kerbs. Every rail line within nearTrack of a train centre line (same level +-6 m) is a full-height (2.65 m, 28 mm laminated) glass screen;
 * elsewhere a 1.1 m balustrade (plank level: only where the floor drops away more than dropRail). Trees, ferns and boulders are
 * kept off the route by forestLayout.planForest (see src/metro/walks.ts walkSamples).
 */
export const BOARDWALK = {
  halfWidth: 0.9, stairHalfWidth: 1.0,
  /** Deck above the forest floor, kerb height above the deck, steepest slope along the spline, station pitch, drop that needs a balustrade. */
  clearance: 0.38, kerbH: 0.1, slopeMax: 0.16, stationPitch: 0.6, dropRail: 0.8,
  bridgeY: -66.0,
  /** Rail lines nearer than this (m, horizontal) to a train centre line on the same level get the full-height screen. */
  nearTrack: 4.5, highScreen: 2.65,
  /** East-side coordinates (west reflects). */
  floorStair: { z: 66.2, xFoot: 48.0, xTop: 55.2 },
  bridge: { x: 56.2, zFloor: 65.2, zForest: 59.0 },
  descent: { z: 58.0, xTop: 55.2, xFoot: 43.6 },
  /** Spline control points (east) starting at the descent foot; the first leg is straight west so it continues the stair. */
  curve: [
    [43.6, 58.0], [40.4, 58.0], [37.0, 57.1], [31.5, 56.0], [25.5, 56.8], [20.0, 57.8], [15.5, 57.0], [12.3, 54.4],
    [10.7, 50.0], [10.9, 44.5], [10.1, 39.5], [10.5, 35.5],
  ] as ReadonlyArray<readonly [number, number]>,
  /** Round belvedere pad at the end of the curve. */
  endPadR: 1.5,
  /** Crossing-floor region hole under the stair, landing and bridge mouth (east side; west reflects). */
  floorHole: { xMin: 48.0, xMax: 58.5, zMin: 64.0, zMax: 67.6 },
  /** z of the reflection: west z = zMirror - east z. */
  zMirror: 148,
} as const;

/**
 * The shelter (spec 7.10): "Meridian Deep was always a refuge". World metres, rail / door state in src/world/metro/shelter/control.ts.
 *  - `mouth`: where the old service tunnel starts, behind the iron door in the Ghost Station's north wall: [x, floor y, z], heading +z. The one
 *    constant to move if that station moves; the flights below it are derived from it.
 *  - `way`: square landings joined by straight stair flights (each drops `drop`), ending at the gallery's back door.
 *  - `gallery`: command room behind the north end wall of the nave; its slot is exactly six wall panels wide and one course high.
 *  - `hidden`: stone of the cavern wall that is really a door or a locker, cut into the wall's panels with a hairline: x range on the south
 *    transept wall (z = 54); `north` repeats a locker on the north one (x -> -x, z -> 148 - z).
 *  - `quarters`: the way in behind that wall, reached from the east forest boardwalk over a steel tongue; `refuge`: the rooms; `deepWay`: the
 *    tunnel that joins them to the gallery.
 */
const SHELTER_MOUTH = [10.2, -10, 157.6] as const;
const SHELTER_GALLERY_Y = -37.7;
export const SHELTER = {
  mouth: SHELTER_MOUTH, mouthHalf: 0.75, mouthH: 2.2,
  way: {
    /** Clear half width, spring and crown height of the brick vault; half size of the landings; steps per flight. */
    half: 1.15, spring: 1.5, crown: 2.6, landing: 1.5, steps: 32,
    drop: (SHELTER_MOUTH[1] - SHELTER_GALLERY_Y) / 5,
    /** Landing centres (x, z) in walking order, first to last. */
    nodes: [
      [SHELTER_MOUTH[0], SHELTER_MOUTH[2] + 5.7], [-4.3, SHELTER_MOUTH[2] + 5.7], [-4.3, 148.8], [SHELTER_MOUTH[0], 148.8], [SHELTER_MOUTH[0], 134.3], [-4.3, 134.3],
    ] as ReadonlyArray<readonly [number, number]>,
  },
  gallery: {
    y: SHELTER_GALLERY_Y, xMin: -9.3, xMax: 9.3, zMin: 128.85, zMax: 132.7, springY: -35.3, crownY: -34.75,
    slot: { xMin: -9, xMax: 9, course: 23 },
    door: { x: -4.3, half: 0.55, height: 2.1 },
    lever: { x: 5.1, z: 129.62, r: 0.3 }, boardX: 9.1,
  },
  /** Courses spanned (from the plinth up), and the x ranges on the south transept wall. All lie in the bare bays between the planted bands. */
  hidden: {
    courses: [0, 2] as readonly [number, number],
    door: { xMin: 26.5, xMax: 28.24 },
    /** Foot of the escape stair, on the north transept wall: the mirror image of `door` (x -> -x, z -> 148 - z). */
    stair: { xMin: 26.5, xMax: 28.24 },
    lockers: [
      { xMin: 28.36, xMax: 29.8, south: true, north: true }, { xMin: 38.3, xMax: 40.24, south: true, north: true },
      { xMin: 40.36, xMax: 41.8, south: true, north: true },
    ] as ReadonlyArray<{ readonly xMin: number; readonly xMax: number; readonly south: boolean; readonly north: boolean }>,
  },
  /** The way in from the garden: finished floor one low step above the boardwalk deck, hidden door, lobby in the thickness of the wall; and the air plant. */
  quarters: {
    y: -71.76, doorX: 27.37, doorHalf: 0.84, tongueTo: 55.85,
    lobby: { xMin: 26.42, xMax: 28.32, zMin: 52.0, zMax: 53.8 },
    plant: { xMin: 21.6, xMax: 27.1, zMin: 0, zMax: 9.4 },
  },
  /**
   * The refuge: rooms cast in the free rock south of the garden and east of the nave, all on one floor (quarters.y), 0.6 m of concrete between
   * neighbours: [x0, x1, z0, z1, clear height]. It passes above the Halcyon hall and stays clear of every bore.
   */
  refuge: {
    rooms: {
      airlock: [22.6, 31.0, 45.0, 52.0, 3.0], spine: [21.6, 63.6, 40.4, 44.4, 3.5],
      canteen: [31.6, 46.8, 45.0, 52.2, 3.4], kitchen: [47.4, 54.0, 45.0, 52.2, 3.2], pantry: [54.6, 61.6, 45.0, 52.2, 3.2],
      command: [21.6, 38.0, 26.6, 39.8, 5.2], radio: [21.6, 30.0, 20.4, 26.0, 3.0], gym: [30.6, 38.0, 20.4, 26.0, 3.2],
      cross: [38.6, 41.2, -0.4, 39.8, 3.1], generator: [21.6, 38.0, 10.0, 19.8, 5.2], plant: [21.6, 27.1, 0, 9.4, 3.2], tanks: [27.7, 38.0, 0, 9.4, 5.0],
      workshop: [34.4, 45.4, -8.0, -1.0, 3.4],
      dormA: [41.8, 55.0, 32.4, 39.8, 3.3], family: [55.6, 63.6, 32.4, 39.8, 3.3], laneC: [41.8, 63.6, 29.4, 31.8, 2.9],
      dormB: [41.8, 55.0, 21.4, 28.8, 3.3], quiet: [55.6, 63.6, 21.4, 28.8, 3.9], laneD: [41.8, 63.6, 18.4, 20.8, 2.9],
      infirmary: [41.8, 51.6, 10.4, 17.8, 3.2], wash: [52.2, 57.6, 10.4, 17.8, 2.9], laundry: [58.2, 63.6, 10.4, 17.8, 2.9],
      farm: [41.8, 63.6, 0.4, 9.8, 4.2],
    },
    /** [from, to, axis people walk along, centre across it, clear width, height, kind]; `glass` ones have a sill (last number) and are only looked through. */
    doors: [
      ['airlock', 'spine', 'z', 27.37, 1.7, 2.3, 'blast'], ['spine', 'canteen', 'z', 39.2, 2.4, 2.4, 'open'], ['canteen', 'kitchen', 'x', 50.6, 1.2, 2.2, 'open'],
      ['kitchen', 'pantry', 'x', 48.6, 1.3, 2.2, 'open'], ['spine', 'pantry', 'z', 58.1, 1.4, 2.2, 'steel'], ['command', 'spine', 'z', 29.8, 2.2, 2.5, 'blast'],
      ['cross', 'spine', 'z', 39.9, 2.2, 2.5, 'open'], ['dormA', 'spine', 'z', 47.0, 1.5, 2.2, 'curtain'], ['family', 'spine', 'z', 59.6, 1.5, 2.2, 'open'],
      ['radio', 'command', 'z', 23.4, 1.3, 2.2, 'open'], ['command', 'cross', 'x', 33.2, 1.5, 2.2, 'steel'], ['gym', 'cross', 'x', 23.2, 1.5, 2.2, 'open'],
      ['cross', 'laneC', 'x', 30.6, 2.0, 2.3, 'open'], ['cross', 'laneD', 'x', 19.6, 2.0, 2.3, 'open'], ['generator', 'cross', 'x', 15.0, 1.8, 2.4, 'blast'],
      ['tanks', 'cross', 'x', 4.6, 1.5, 2.2, 'steel'], ['cross', 'farm', 'x', 5.1, 1.7, 2.2, 'open'], ['plant', 'generator', 'z', 23.0, 1.5, 2.2, 'open'],
      ['workshop', 'cross', 'z', 39.9, 1.7, 2.2, 'open'], ['laneC', 'dormA', 'z', 48.4, 1.5, 2.2, 'curtain'], ['dormB', 'laneC', 'z', 48.4, 1.5, 2.2, 'curtain'],
      ['laneC', 'family', 'z', 59.6, 1.4, 2.2, 'open'], ['quiet', 'laneC', 'z', 59.6, 1.4, 2.3, 'open'], ['laneD', 'dormB', 'z', 52.0, 1.3, 2.2, 'curtain'],
      ['infirmary', 'laneD', 'z', 46.0, 1.6, 2.2, 'open'], ['wash', 'laneD', 'z', 54.9, 1.3, 2.2, 'curtain'], ['laundry', 'laneD', 'z', 60.9, 1.3, 2.2, 'open'],
      ['canteen', 'kitchen', 'x', 47.6, 3.0, 2.15, 'glass', 1.02], ['radio', 'command', 'z', 27.0, 3.6, 2.1, 'glass', 0.98],
    ],
  },
  /**
   * The Deep Way: from the last landing above the gallery's back door over the Meridian bores, down round the north-east of the cavern, over the
   * Vesper bores and into the east end of the refuge. Runs [axis, across, from, to, y from, y to]; square pads [x, z, y] at the corners.
   */
  deepWay: {
    half: 1.3, spring: 1.45, crown: 2.55, pad: 1.5,
    runs: [
      ['z', -4.3, 135.8, 139.5, -37.7, -37.7], ['x', 141, -2.8, 16.5, -37.7, -37.7], ['x', 141, 16.5, 29.5, -37.7, -43.8], ['x', 141, 29.5, 32.5, -43.8, -43.8],
      ['x', 141, 32.5, 45.5, -43.8, -49.9], ['x', 141, 45.5, 48.5, -49.9, -49.9], ['x', 141, 48.5, 61.5, -49.9, -56], ['x', 141, 61.5, 64.9, -56, -56],
      ['z', 66.4, 139.5, 94, -56, -65.2], ['z', 66.4, 94, 57.9, -65.2, -65.2], ['z', 66.4, 57.9, 43.9, -65.2, -71.76],
    ],
    pads: [[-4.3, 141, -37.7], [66.4, 141, -56], [66.4, 42.4, -71.76]],
    /** Door from the last pad into the refuge's main street. */
    door: { z: 42.4, w: 1.9, h: 2.3 },
  },
  /** Blast doors: two leaves in the portal reveal, depth range from the wall plane; `lap` = how far each leaf stays in its pocket when shut. */
  blast: { d0: 0.07, d1: 0.25, lap: 0.12, stagger: 0.42 },
} as const;

/**
 * The dorm tower (src/world/metro/shelter/tower/): an inverted skyscraper of homes under the refuge. All rock beside the little square is taken
 * (0.6 m to the rooms on either side), so its stairs start in the street's own floor at the west edge of the square, behind a portal, and pass
 * under the canteen: `stair` runs [axis, across, from, to, steps]; every riser is `riser`, every flight 30 degrees. The passage opens on the top
 * ring of a round shaft with `bays` sides: wall apothem `wall`, slab edge `edge`, railing `rail`. `floors` rings hang `floorH` apart over the
 * garden; bay 0 is north (+z), counted toward +x. Bridges to the lift core turn `bridgeStep` bays per floor on the way down.
 */
const TOWER_RISER = 0.17, TOWER_GOING = 0.17 / Math.tan(Math.PI / 6), TOWER_X = 29.5;
const TOWER_Z = { a: 43.7, p1: 42.7, b: 42.7 - 20 * TOWER_GOING, c: 42.7 - 20 * TOWER_GOING - 1.6, end: 42.7 - 41 * TOWER_GOING - 1.6 };
const TOWER_TOP = SHELTER.quarters.y - 60 * TOWER_RISER;
export const TOWER = {
  axis: [TOWER_X, TOWER_Z.end - 18.4] as readonly [number, number],
  floors: 10, floorH: 3.3, slab: 0.32, topY: TOWER_TOP, gardenY: TOWER_TOP - 33,
  bays: 28, wall: 15, rail: 12.62, edge: 12.5, roomDepth: 5.2,
  /** Beds: 25 homes a floor (the other three bays are the stairs, the wash house and the commons), eight berths each. */
  homes: 25, berths: 8, stairBay: 7, washBay: 21, commonsBay: 0, /** the top bridge stands a little to one side of the way in: straight ahead is the drop */ bridgeFrom: 4, bridgeStep: 3,
  /** Glass tube, cabin and landing ring of the lift; bridges. */
  lift: { tubeR: 1.75, cabinR: 1.58, ringR: 3.1, doorHalf: 0.5 }, bridgeHalf: 0.85,
  /** The sun: height of its glass over the garden, radius; crown of the dome over the top ring. */
  sun: { y: 33 + 5.5, r: 4.6 }, domeH: 8.3,
  riser: TOWER_RISER, going: TOWER_GOING,
  /** Portal and stairwell in the street's floor: where the first riser stands, the end of the opening, and its street side. */
  well: { x0: 31.95, x1: TOWER_X + 1 + 19 * TOWER_GOING, z0: 42.93, z1: 44.4 },
  tunnel: {
    first: { x0: TOWER_X + 1, z0: 43.0, z1: 44.4, steps: 19 },
    /** Square landings: x, z, half x, half z, y. */
    pads: [[TOWER_X, TOWER_Z.a, 1, 1, SHELTER.quarters.y - 19 * TOWER_RISER], [TOWER_X, (TOWER_Z.b + TOWER_Z.c) / 2, 1.1, 0.8, SHELTER.quarters.y - 39 * TOWER_RISER]] as ReadonlyArray<readonly [number, number, number, number, number]>,
    /** Flights heading south: z from, z to, steps; then the level passage to the shaft wall. */
    flights: [[TOWER_Z.p1, TOWER_Z.b, 20], [TOWER_Z.c, TOWER_Z.end, 21]] as ReadonlyArray<readonly [number, number, number]>,
    end: TOWER_Z.end, half: 1.1, spring: 1.55, crown: 2.42,
  },
} as const;

/**
 * The four wings (src/world/metro/shelter/wings/). East Street carries the main street on past the foot of the Deep Way, in the free rock east of
 * the refuge and south of the Vesper bores: the city vault closes its far end, the library and the picture house stand on its south side, the
 * garrison's armoury on its north side. The evacuation train waits at the foot of the dorm tower, behind the arcade bay facing west.
 * Rooms: [x0, x1, z0, z1, clear height, floor y].
 */
const WINGS_Y = SHELTER.quarters.y, WINGS_G = TOWER.gardenY, WINGS_Z = TOWER.axis[1];
export const WINGS = {
  rooms: {
    east: [68.5, 96.4, 40.4, 44.4, 3.5, WINGS_Y], foyer: [97, 104.4, 37, 47.8, 5.6, WINGS_Y], vault: [106.2, 132.2, 33.4, 51.4, 6.6, WINGS_Y + 0.5],
    library: [69.1, 84.4, 24.4, 39.8, 6.8, WINGS_Y], lobby: [85, 96.4, 35.6, 39.8, 2.75, WINGS_Y], cinema: [85, 96.4, 17.6, 35, 5.7, WINGS_Y],
    armoury: [70, 93, 45, 56.6, 3.6, WINGS_Y], passage: [6.9, 14.1, WINGS_Z - 1.4, WINGS_Z + 1.4, 2.7, WINGS_G], siding: [-6.6, 6.3, WINGS_Z - 18, WINGS_Z + 18, 5.6, WINGS_G],
  },
  /** [from, to, axis people walk along, centre across it, clear width, height, kind]: `way` is the last pad of the Deep Way, `tower` the garden. */
  doors: [
    ['way', 'east', 'x', 42.4, 2.0, 2.3, 'blast'], ['east', 'foyer', 'x', 42.4, 3.0, 3.1, 'open'], ['library', 'east', 'z', 76.75, 2.0, 2.4, 'open'], ['lobby', 'east', 'z', 90.7, 2.2, 2.4, 'open'],
    ['cinema', 'lobby', 'z', 90.7, 1.6, 2.2, 'curtain'], ['east', 'armoury', 'z', 74, 1.5, 2.2, 'steel'], ['siding', 'passage', 'x', WINGS_Z, 2.8, 2.7, 'open'],
  ],
  /**
   * The vault door: centre of the round opening (z, height over the foyer's floor), radius of the opening and of the leaf, hinge (x, z), how far it
   * swings (rad); the gangway that comes down over the sill (`sillX`, length); the post it is worked from.
   */
  vaultDoor: { z: 42.4, y: 2.02, r: 1.75, leafR: 2.0, thick: 0.62, hinge: [104.02, 44.68], swing: 1.86, sillX: 104.9, ramp: 2.5, half: 0.85, post: [99.35, 39.35] },
  /** Raked floor of the picture house: `rows` steps of `pitch` from `back` toward the screen, each `rise` lower; seats either side of the middle aisle. */
  cinema: { back: 34, rows: 8, pitch: 1.05, rise: 0.2, seats: 6, seatW: 0.56, aisle: 1.6, /** width, height, plane, and middle over the lobby's floor */ screen: { w: 8.6, h: 3.7, z: 18.05, y: 1.5 }, port: [90.7, 4.15, 35] },
  /** Library: height of the gallery's floor, its width, and the two stairs (x of their inner and outer sides, foot, head, end of the landing). */
  library: { y: 3.2, depth: 1.7, stairs: [[70.8, 72.05], [81.45, 82.7]], foot: 36.4, head: 30.8, land: 29.4, steps: 19 },
  /** Siding: arcade bay it hides behind; blast doors (x); platform edge, track centre, rail and bed below the platform; end of the tunnel that can be seen. */
  siding: { bay: 21, doorX: 13.1, edge: -0.72, track: -2.2, rail: 1.0, bed: 1.28, car: 10.2, gap: 0.55, cars: 3, noseZ: WINGS_Z - 15.4, tunnelTo: WINGS_Z - 95 },
} as const;

/**
 * The citadel (Restored only): one hall where both ways in arrive and everybody is washed (the Great Lock), the tunnel that leads to it from the hidden
 * garden door, and the three big rooms beyond (life plant, undercroft, long store). A worker has no page address: Classic's goes by its name
 * (shelter/plan.ts). To make room between Main Street and East Street everything off East Street stands `shift` metres further east here than in
 * WINGS, which stays the frame its builders work in (wings/plan.ts, wings/local.ts).
 */
export const CITADEL_ON = hallVersion === 'grand' && (globalThis as { name?: string }).name !== 'shelterClassic';
const CIT_F = SHELTER.quarters.y, CIT_P = CIT_F - 7.2, CIT_G = CIT_F - 3.4;
export const CITADEL = {
  shift: 38.3,
  /** [x0, x1, z0, z1, clear height, floor y] */
  rooms: {
    landing: [64.2, 77.4, 45.4, 57.4, 11.8, CIT_F], dirty: [78, 86.4, 45.4, 53.2, 11, CIT_F], scan: [87, 90.2, 47.4, 51.4, 4.4, CIT_F],
    air: [90.8, 94, 48.2, 50.6, 2.7, CIT_F], shower: [94.6, 99, 47.2, 51.6, 3, CIT_F], dress: [99.6, 105.6, 45.8, 53.2, 3.2, CIT_F],
    concourse: [64.2, 106.2, 33.4, 45.2, 11.8, CIT_F], arch: [82.5, 87.5, 30, 33.4, 4.4, CIT_F],
    life: [-13, 21, -8, 13, 12, CIT_F], cave: [68, 102, -18, 30, 22, CIT_P], goods: [94, 105.6, 0.5, 4.5, 3.1, CIT_P], store: [105.6, 171.6, -8, 12, 11, CIT_P],
  },
  /** The Lock's great vault runs along x over all of it: springing and crown over the floor, plane of the glass that parts clean from dirty, middle line of the washing stages. */
  vault: { x0: 64.2, x1: 106.2, z0: 33.4, z1: 57.4, spring: 5.6, crown: 11.8, bay: 3.5, cross: 11.2 }, glass: [45.2, 45.4], line: 49.4,
  /** Deep Way: its level run ends at `levelTo` on the balcony; the last stair and pad of SHELTER.deepWay do not exist here. [x0, x1, z0, z1, y] */
  deepWay: { levelTo: 57.4, balcony: [64.9, 69.4, 54.5, 57.4, CIT_F + 6.56], mid: [75, 77.4, 51.9, 57.2, CIT_F + 3.36] },
  /** [axis, across, half width, from, to, y from, y to] */
  stairs: {
    deep1: ['x', 56, 1.2, 69.4, 75, CIT_F + 6.56, CIT_F + 3.36], deep2: ['x', 53.1, 1.2, 75, 69.1, CIT_F + 3.36, CIT_F],
    gardenDown: ['x', 48.2, 1.2, 24.6, 30.6, CIT_F, CIT_G], gardenUp: ['x', 48.2, 1.2, 63.6, 69.6, CIT_G, CIT_F],
    shoeW: ['x', 21, 1.1, 82, 75.7, CIT_F, CIT_F - 3.6], shoeE: ['x', 21, 1.1, 88, 94.3, CIT_F, CIT_F - 3.6],
    piazzaW: ['z', 77.2, 1.2, 14, 7.7, CIT_F - 3.6, CIT_P], piazzaE: ['z', 92.8, 1.2, 14, 7.7, CIT_F - 3.6, CIT_P],
    upW: ['z', 71.8, 1.4, -5.4, -11.7, CIT_F, CIT_F + 3.6], upE: ['z', 98.2, 1.4, -5.4, -11.7, CIT_F, CIT_F + 3.6],
  },
  /** Stairwell openings in the airlock's floor and the landing's: [x0, x1, z0, z1]. */
  wells: { airlock: [24.6, 29.3, 47, 49.4], landing: [64.2, 69.6, 47, 49.4] },
  /** Tunnel: floor, half width, spring and crown over the floor; its middle runs along z[0], swings out to z[1] and back, smoothly between the bends. */
  tunnel: { y: CIT_G, half: 1.2, spring: 1.35, crown: 2.55, x0: 30.6, x1: 63.6, z: [48.2, 51.4], bends: [34.5, 43, 45.5, 53.5], /** a length only a person fits through: x from, to, half width, clear height */ squeeze: [54.8, 61.8, 0.34, 1.62] },
  /** [name, axis walked, at, clear width, wall from, to] */
  lockDoors: [
    ['d1', 'x', 49.4, 2.6, 77.4, 78], ['d2', 'x', 49.4, 1.6, 86.4, 87], ['d3', 'x', 49.4, 1.4, 90.2, 90.8], ['d4', 'x', 49.4, 1.4, 94, 94.6], ['d5', 'x', 49.4, 1.4, 99, 99.6],
    ['d6', 'z', 102.6, 1.4, 45.2, 45.8], ['out', 'z', 73.6, 1.4, 45.2, 45.4],
    ['dry', 'x', 51.4, 1.4, 83.3, 83.7], ['trap', 'z', 73.6, 1.3, 42.95, 43.1],
  ],
  /** Water trap in the dirty zone: a flooded channel along x between tiled walls [x where it goes down, level from, to, up again, z0, z1], its floor and the water's face under the hall's floor, and where the ceiling dips into the water (x0, x1, how far under the floor). */
  pool: { x: [79.3, 81.55, 83.35, 85.6], z: [45.7, 47.5], deep: 1.3, water: 0.12, hood: [81.55, 83.35, 0.3] },
  /** [from, to, axis walked, at, clear width, wall from, to, height] */
  links: [
    ['spine', 'lock', 'x', 42.4, 3, 63.6, 64.2, 3.1], ['lock', 'east', 'x', 42.4, 3, 106.2, 106.8, 3.1], ['life', 'generator', 'x', 11, 1.6, 21, 21.6, 2.3], ['laneD', 'cave', 'x', 19.6, 1.6, 63.6, 70.4, 2.4],
  ],
  cave: {
    terraces: { t1: -3.6, t2: 0, t3: 3.6 }, lanes: { t1: [73.2, 76, -16.8, 22], t2: [70.4, 73.2, -5.4, 30], t3: [68, 70.4, -14, 20] }, mirrorX: 85,
    south: [73.2, 96.8, -16.8, -14], belvedere: [70.4, 99.6, 22, 30], head: [82, 88, 19.8, 22], piazza: [76, 94, -14, 16], fountain: [85, 3.5, 2.6], tower: [85, -8.6, 3.6, 14],
  },
} as const;

/**
 * The seal (spec 7.10): the closures that make the shelter a bunker, and the hand-worked ways through them. In line of defence: a cap under the hall
 * floor, an iris of armoured petals across the sky hole with its cuffs round flight F4 and the four masts, hatches in the sky's other openings,
 * a blast door in the old service way, and an escape stair in the rock beside the shaft. Shut they are seen, open they lie in the slabs and the rock.
 */
const STAIR_OFF = 26.4;
export const SEAL = {
  /**
   * Camera-shutter petals. `edgeR`: radius of every petal's inner edge (open, it lies on the rim of the hole); they turn on pins at `pinR` by `turn`,
   * which carries that edge through the axis. The pins lean by `lean` (toward the axis, along the circle), so petals ride over one another; as they close the pins lean on to `seat`: the shut iris hangs in a cone, each petal bedded down on the next.
   */
  iris: { petals: 12, edgeR: 10.07, pinR: 10.9, y: -30.68, lean: [(8 * Math.PI) / 180, (3 * Math.PI) / 180] as const, seat: [(13.5 * Math.PI) / 180, (-1 * Math.PI) / 180] as const, rim: 10.62, lap: 0.55, thick: 0.17 },
  /** Armoured cuff round one band of F4 where it goes through the iris: outer x range (mirrored), z from the axis, y range of its walls when seated, and the skirt that telescopes out below them. */
  cuff: { x: [3.86, 8.14] as const, z: [-1.35, 7.3] as const, y: [-32.86, -30.91] as const, wall: 0.18, slide: 10.4, drop: 0.88, skirt: 0.42 },
  /** Sleeve that runs down each mast from its crown. */
  collar: { r: 0.39, y: -31.88, half: 0.78 },
  /** Cap in the thickness of the hall floor: top and underside, radius, clear radius round the glass sleeve of the Sinking Floor; `halfX` is where the two halves are cut off beside the F1 throats. */
  cap: { top: -0.68, bottom: -1.2, r: 9.02, inner: 3.8, halfX: 8.3, slide: 9.35 },
  /** Hatch leaves lie on the sky's own thickness. */
  hatch: { yBottom: -31.96, yTop: -31.72 },
  /** Blast door across the old service way: z of its middle, thickness, half of the walkway closed on either side of it. */
  tunnel: { z: 160.25, thick: 0.34, band: 0.62 },
  /**
   * Escape stair: a round shaft in the rock at the north-west corner of the crossing. At the top a passage runs straight to a door in the Threshold's wall
   * (azimuth 135 degrees, between two ribs); at the foot a lobby behind the stone of the north transept wall.
   */
  stair: {
    cx: OCULUS.cx - STAIR_OFF, cz: OCULUS.cz + STAIR_OFF, rInner: 1.35, rOuter: 3.1, wall: 3.2,
    /** The foot is one low step above the west boardwalk's deck there. */
    yFoot: -71.09, yTop: THRESHOLD.y, turns: 7,
    azimuth: (135 * Math.PI) / 180, passage: { half: 0.95, height: 2.35 }, lobby: { xMin: -28.32, xMax: -26.42, zMin: 94.2, height: 2.5 },
    /** Doorway in the Threshold wall. */
    door: { half: 0.56, height: 2.12 },
  },
  /** Every wicket: clear width and height of the way through, sill over the floor. */
  wicket: { w: 0.86, h: 1.86, sill: 0.1 },
  /** Work lamps hang on a grid of `pitch` metres (lamps at x = 7 + 14 k, z = z0 + 7 + 14 k): heights over the Meridian bridge, under it, and over the Crossing beside it. */
  lamps: { pitch: 14, z0: 60, yBridge: -40, yUnder: -55, yFloor: -57 },
} as const;

/** Depth zones (camera eye y). */
export const ZONES = {
  switchY: -16, hysteresis: 1,
  lookTopY: -4, lookBottomY: -30,
  surfaceSunFade: [-4, -14] as const,
  deepSunFade: [-18, -28] as const,
} as const;

/**
 * Halcyon makeover (user-approved 2026-11-24, src/world/metro/halcyon.ts + halcyonArt.ts). All coordinates are hall-local:
 * s = metres along the hall axis from the hall centre (HALCYON.centre, +s = HALCYON.dir), t = metres across (+t = toward the NW wall,
 * the F6 cutting side), y = world height. The island walking surface is HALCYON.topY and the PSD door line sits at t = +-4.65.
 *
 *  - ceiling: warm oak slat bays along the hall axis at HALCYON.ceilingY, recessed warm light lines between the bays.
 *  - planter: kerbed oak beds down the island centre line, benches along both sides facing outward. Beds stay out of the F6 landing
 *    (s -23..-3) and the lift landings (s -1.5..9.5) and keep a 2.5 m walking lane each side of the benches; the gaps between beds
 *    are the cross-overs between the two track sides.
 *  - artWall: the SE long wall (t = -10) between the two light slots' courses becomes the light-art ribbon.
 */
export const HALCYON_ART = {
  ceiling: {
    /** Slat width / pitch across the hall, depth above the soffit (soffit = HALCYON.ceilingY), module length along the hall. */
    slatW: 0.10, slatPitch: 0.175, slatDepth: 0.19, moduleLen: 3.0, jointGap: 0.008,
    /** Light-line centres across the hall (t) and their width; bays run between them and the walls. */
    lineT: [-8, -4, 0, 4, 8] as readonly number[], lineW: 0.16,
    /** Inset of the outermost slats from the long walls, and how far slats stop short of a ceiling opening (along s). */
    wallInset: 0.04, holePad: 0.34,
    /** Oak trim band around the light-well and F6 openings (width outside the opening). */
    trimW: 0.14,
  },
  planter: {
    /** Outer half-width of a bed, kerb height above the platform, kerb wall thickness, recessed plinth height and inset. */
    halfWidth: 1.0, kerbH: 0.56, wallT: 0.09, plinthH: 0.07, plinthInset: 0.05,
    /** Beds (s ranges). W1 is west of the F6 landing, E1/E2 east of the lifts; the 2.4 m gap between E1 and E2 is a cross-over. */
    beds: [
      { id: 'W1', s0: -39.0, s1: -26.0 },
      { id: 'E1', s0: 11.5, s1: 24.0 },
      { id: 'E2', s0: 26.4, s1: 38.5 },
    ] as ReadonlyArray<{ readonly id: string; readonly s0: number; readonly s1: number }>,
    /** Bench: clearance between kerb and backrest, seat depth/length/height, spacing between benches, backrest top. */
    bench: { gap: 0.35, depth: 0.45, length: 2.2, seatY: 0.45, spacing: 1.6, backTop: 0.8 },
    /** Hand-placed plant specimens (bed centre line offsets t). Tree ferns and small trees keep clear of the ceiling-hung info boards. */
    specimens: [
      { kind: 'tree', s: -29.6, t: 0.12, h: 3.9, seed: 11 },
      { kind: 'treeFern', s: -33.4, t: -0.30, h: 1.8, seed: 12 },
      { kind: 'treeFern', s: -37.9, t: 0.25, h: 1.0, seed: 13 },
      { kind: 'treeFern', s: -27.2, t: -0.35, h: 1.3, seed: 14 },
      { kind: 'treeFern', s: 12.9, t: 0.30, h: 1.2, seed: 21 },
      { kind: 'tree', s: 14.8, t: -0.15, h: 4.2, seed: 22 },
      { kind: 'treeFern', s: 21.4, t: 0.25, h: 1.8, seed: 23 },
      { kind: 'tree', s: 22.6, t: -0.30, h: 3.4, seed: 24 },
      { kind: 'treeFern', s: 27.9, t: -0.25, h: 1.6, seed: 31 },
      { kind: 'tree', s: 32.6, t: 0.10, h: 4.4, seed: 32 },
      { kind: 'treeFern', s: 36.2, t: 0.30, h: 1.9, seed: 33 },
      { kind: 'treeFern', s: 38.0, t: -0.20, h: 1.0, seed: 34 },
    ] as ReadonlyArray<{ readonly kind: 'tree' | 'treeFern'; readonly s: number; readonly t: number; readonly h: number; readonly seed: number }>,
    /** Specimens at least this tall stay this far (along s) from every ceiling-hung info board (trees: treeClear). */
    boardClear: 1.9, treeClear: 3.0,
  },
  artWall: {
    /** Wall side (-1 = SE, t = -10) and half length of the ribbon; the ends snap to the stack-bond joints of the wall. */
    side: -1 as const, halfLength: 36,
    /** Day/night: night weight multiplies the ribbon down to this fraction of its day light. */
    nightGain: 0.16,
  },
  /**
   * Recessed museum-grade backlit editorial vitrines at the SW end of the Halcyon hall (user-approved 2026-11-24,
   * src/world/metro/halcyonAds.ts). Snapped cleanly to the limestone stack-bond grid:
   *  - NW long wall (t = +10, eye-level behind Track 0 screen doors): 3 landscape frames on alternating stone bays [4, 6, 8]
   *    (Leica past the train nose; Omega and Apple along the clear fixed glass beside planter W1, hidden when a train docks).
   *  - SW end wall (s = -55, center pier between the two tunnel portals): 1 tall vertical hero frame ("Hollow Bay").
   */
  ads: {
    /** Stack-bond column indices on the NW long wall (side = +1, 37 cols of ~2.973 m across ±55 m). */
    nwBays: [4, 6, 8] as readonly number[],
    /** Vertical recess opening (world y) on the NW long wall: cleanly below the 2.4 m cool light slot, eye-level behind PSD glass. */
    nwY: [-81.55, -79.6475] as readonly [number, number],
    /** Center pier bay (t range) and vertical recess opening (world y, aligned to tunnel portal lintels -78.2) on the SW end wall. */
    endT: [-1.35, 1.35] as readonly [number, number],
    endY: [-81.65, -78.20] as readonly [number, number],
    /** Frame geometry (metres): shadow gap outside stainless frame, bezel face width, proud projection, recess depth, glass/print offsets. */
    shadowGap: 0.012,
    bezelW: 0.042,
    proud: 0.008,
    recessDepth: 0.044,
    glassInset: 0.002,
    printInset: 0.036,
    /** Day/night dimming of the backlit diffuser at full night (stays serene and luminous, never blasts the dark hall). */
    nightGain: 0.42,
  },
} as const;

/** World (x, z) of hall-local (s, t). */
export function halcyonPoint(s: number, t: number): [number, number] {
  const [ux, uz] = HALCYON.dir;
  return [HALCYON.centre[0] + s * ux - t * uz, HALCYON.centre[1] + s * uz + t * ux];
}

/** Hall-local (s, t) of world (x, z). */
export function halcyonLocal(x: number, z: number): [number, number] {
  const [ux, uz] = HALCYON.dir;
  const dx = x - HALCYON.centre[0], dz = z - HALCYON.centre[1];
  return [dx * ux + dz * uz, -dx * uz + dz * ux];
}

/** Benches along the beds (facing outward): centre s and side (+1 = NW, -1 = SE). Centred in each bed, both sides mirrored. */
export function halcyonBenches(): Array<{ s: number; side: 1 | -1; bed: string }> {
  const { beds, bench } = HALCYON_ART.planter;
  const out: Array<{ s: number; side: 1 | -1; bed: string }> = [];
  for (const b of beds) {
    const len = b.s1 - b.s0;
    const n = Math.max(1, Math.floor((len - 1.0 + bench.spacing) / (bench.length + bench.spacing)));
    const span = n * bench.length + (n - 1) * bench.spacing;
    const first = (b.s0 + b.s1) / 2 - span / 2 + bench.length / 2;
    for (let i = 0; i < n; i++) for (const side of [1, -1] as const) out.push({ s: first + i * (bench.length + bench.spacing), side, bed: b.id });
  }
  return out;
}

/** Collision circles (level HALCYON.topY) for every bed and bench (benches include the gap behind the backrest, so it is not a squeeze). */
export function halcyonPlanterObstacleCircles(): Array<{ x: number; z: number; r: number }> {
  const { beds, bench, halfWidth } = HALCYON_ART.planter;
  const out: Array<{ x: number; z: number; r: number }> = [];
  const row = (s0: number, s1: number, t: number, r: number): void => {
    const n = Math.max(1, Math.ceil((s1 - s0) / 0.4));
    for (let i = 0; i <= n; i++) {
      const [x, z] = halcyonPoint(s0 + ((s1 - s0) * i) / n, t);
      out.push({ x, z, r });
    }
  };
  for (const b of beds) for (const sg of [-1, 1]) row(b.s0 + 0.4, b.s1 - 0.4, sg * (halfWidth - 0.5), 0.5);
  for (const bn of halcyonBenches()) row(bn.s - bench.length / 2 + 0.25, bn.s + bench.length / 2 - 0.25, bn.side * (halfWidth + bench.gap + bench.depth - 0.5), 0.5);
  return out;
}

/**
 * Stream and koi pond (user-approved 2026-11-24). The stream leaves the west waterfall pool (x = -58.2, south segment, z 54..60.8) at
 * the pool surface (WATERFALL.poolY), winds east through the south transept strip (west half: no boardwalk there), crosses into the
 * south nave arm and ends in a dark koi pond 5 m west of the east boardwalk, in view of it. No culvert is needed.
 * The height field (src/metro/forestGround.ts) carves the channel and basin from this data; the base floor slab is at CAVERN.baseFloorY,
 * so every bed stays >= bedMinY above it and the water is shallow (<= maxDepth; the pond reads deep through its shading).
 * Pure data; plan and carve live in src/metro/streamPlan.ts, geometry in src/world/metro/stream*.ts.
 */
export const STREAM = {
  /** Water surface at the pool outlet, in the pond, and the extra drop of each riffle (the rest falls evenly along the channel). */
  level: { start: CAVERN_SHELL.spring.y, pond: -72.36, riffleDrop: 0.016 },
  /** Lowest bed height (clear of the base floor slab) and deepest cut below the water surface. */
  bedMinY: CAVERN.baseFloorY + 0.03, maxDepth: 0.17,
  /** Bank crest above the water, its (lower) value at the pool outlet and the arc length over which it rises; bank ramp width; fade of the lifted mound. */
  rimH: 0.26, inletRimH: 0.07, inletRimLen: 5.0, bankRamp: 1.15, liftFade: 3.2,
  /** Centre line control points (x, z, half width of the water), Catmull-Rom. Weaves between the strip trees (z 55.9..59.0 in the strip). */
  path: [
    [-58.5, 57.6, 1.55], [-56.0, 56.9, 1.25], [-53.2, 56.0, 1.0], [-50.2, 55.9, 1.0], [-46.8, 56.1, 1.15], [-43.5, 57.5, 1.35],
    [-41.0, 58.7, 1.15], [-38.2, 58.9, 1.0], [-35.0, 58.2, 1.2], [-32.3, 57.0, 1.3], [-29.3, 56.2, 1.0], [-26.5, 56.4, 1.0],
    [-23.0, 57.4, 1.15], [-20.0, 58.3, 1.3], [-17.5, 58.8, 1.0], [-14.5, 58.9, 1.1], [-11.5, 58.4, 1.0], [-9.0, 56.8, 1.1],
    [-7.4, 54.0, 1.05], [-6.2, 51.0, 1.15], [-4.5, 48.3, 1.3], [-2.2, 47.0, 1.6],
  ] as ReadonlyArray<readonly [number, number, number]>,
  /** Riffles (water steps over stone clusters, foam): approximate points on the centre line. */
  riffles: [[-52.0, 55.95], [-40.0, 58.8], [-28.5, 56.25], [-15.0, 58.9], [-6.6, 52.4]] as ReadonlyArray<readonly [number, number]>,
  /** Koi pond: ellipse (semi-axes a along the local u axis, b along v, rotated by rot about +y) with soft lobes [amplitude, lobes, phase]. */
  pond: { cx: 0.0, cz: 46.0, a: 5.0, b: 3.4, rot: -0.28, lobes: [[0.045, 3, 0.7], [0.03, 5, 2.1]] as ReadonlyArray<readonly [number, number, number]> },
  /** Stepping stones: a line across the pond at local u = u, spanning v in [-span, span]. */
  steps: { count: 7, u: 2.9, span: 2.9 },
  /** Koi: Lissajous paths in the pond's local frame [cu, cv, ru, rv, w1, w2, phase1, phase2, length (m), kind 0 kohaku 1 sanke 2 ogon 3 shiro utsuri]. */
  koi: [
    [-0.9, 0.1, 2.1, 1.5, 0.050, 0.083, 0.3, 1.1, 0.62, 0],
    [-1.1, -0.2, 1.9, 1.7, 0.067, 0.041, 2.4, 0.2, 0.55, 1],
    [-0.6, 0.3, 2.1, 1.1, 0.037, 0.071, 4.1, 3.3, 0.7, 2],
    [-1.3, 0.0, 1.6, 1.8, 0.058, 0.047, 5.0, 4.4, 0.5, 0],
    [-0.4, -0.4, 1.9, 1.2, 0.044, 0.061, 1.2, 5.2, 0.58, 3],
    [-1.0, 0.4, 1.9, 1.45, 0.071, 0.053, 3.3, 2.0, 0.46, 1],
    [-0.7, -0.1, 2.2, 1.2, 0.033, 0.049, 0.9, 3.9, 0.66, 0],
    [-1.2, 0.2, 1.8, 1.35, 0.061, 0.077, 4.7, 0.7, 0.42, 2],
  ] as ReadonlyArray<readonly [number, number, number, number, number, number, number, number, number, number]>,
  /** Lily pads / lotus blooms on the pond (radius range in m). */
  lilies: { pads: 36, flowers: 4, radius: [0.1, 0.22] as readonly [number, number] },
  seed: 3141,
} as const;

/**
 * The Baths (user-approved 2026-12-23, src/world/metro/baths/*): a hot-spring hall in dark stacked quartzite behind the Halcyon hall's
 * north-west long wall. Hall-local coordinates as in HALCYON_ART: s along the hall, t across (+t = north-west), y = world height.
 * Solids, pools, light slots and walkable regions are derived in src/world/metro/baths/plan.ts.
 */
export const BATHS = {
  /** Fluted glass in the shared wall: whole stack-bond columns (from, to) of the 37-column long wall, and its clear height. */
  glass: { cols: [21, 30] as readonly [number, number], y0: -82.35, y1: -77.8, t: 10.1 },
  /**
   * Entry over track 0 at the quiet NE end of the island: a stone stair up to a bridge through a dark slot in the shared wall.
   * `s`: outer width of stair, bridge and slot; the first riser stands at tFoot, the top riser at tTop; parapets are parapetW thick.
   */
  entry: { s: [42.7, 44.8] as readonly [number, number], deckY: -78.55, soffitY: -78.85, headY: -76.06, tFoot: -2.75, tTop: 2.57, risers: 20, parapetW: 0.15, parapetH: 1.05 },
  /** Stone passage behind the slot: turns at tTurn and comes down to the hall floor with the same riser and going. */
  passage: { tTurn: [13.5, 15.6] as readonly [number, number], ceilingY: -76.1 },
  room: { s: [4.5, 37.2] as readonly [number, number], t: [10.35, 26.6] as readonly [number, number], floorY: -82, terraceY: -81.5, ceilingY: -75.6 },
  /** Pools: footprint, still water level, depth below it and heat (0 tepid .. 1 hottest: warmer light, more steam). */
  pools: [
    { id: 'long1', s: [8.6, 19.0], t: [10.35, 15.4], waterY: -82.13, depth: 1.45, heat: 0.25 },
    { id: 'long2', s: [21.2, 31.0], t: [10.35, 15.4], waterY: -82.13, depth: 1.45, heat: 0.25 },
    { id: 'terrace', s: [19.6, 30.4], t: [20.6, 24.8], waterY: -81.86, depth: 1.15, heat: 0.6 },
    { id: 'hot', s: [7.0, 11.2], t: [21.0, 25.0], waterY: -81.62, depth: 0.95, heat: 1 },
  ] as ReadonlyArray<{ readonly id: string; readonly s: readonly [number, number]; readonly t: readonly [number, number]; readonly waterY: number; readonly depth: number; readonly heat: number }>,
  /** Reserve mode raises the water by this much (m). */
  reserveRise: 0.07,
} as const;
