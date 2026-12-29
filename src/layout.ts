/**
 * Grand Meridian Terminal - world layout. SINGLE SOURCE OF TRUTH for every coordinate.
 *
 * Source: docs/superpowers/specs/2026-10-05-grand-meridian-design.md section 3.
 * Units: meters. +Y up. The hall axis runs along +Z (south -> north). The spec calls -X "west"
 * and +X "east" (the sun sits at -X). Note: a camera facing +Z has -X on its RIGHT.
 *
 * This file is dependency-free (no three.js) so Node scripts (navigation self-test) can import it.
 * No other module may hard-code these numbers.
 */

import { hallVersion } from './core/hallVersion';

export type Vec2 = readonly [x: number, z: number];
export type Vec3 = readonly [x: number, y: number, z: number];

/** Axis-aligned rectangle in the XZ plane. */
export interface Rect {
  readonly xMin: number;
  readonly xMax: number;
  readonly zMin: number;
  readonly zMax: number;
}

// ---------------------------------------------------------------------------
// Concourse (z 0 -> 102)
// ---------------------------------------------------------------------------
export const CONCOURSE = {
  xMin: -30,
  xMax: 30,
  zMin: 0,
  /** Inner face of the north wall (arches pierce it). */
  zMax: 100,
  floorY: 0,
  /** North wall occupies z in [zMax, zMax + northWallThickness]. */
  northWallThickness: 2,
  /** Outer face of the north wall = start of the cross platform. */
  northWallZMax: 102,
  width: 60,
  length: 100,
} as const;

/** Barrel vault along Z, coffered. */
export const VAULT = {
  springlineY: 24,
  radius: 30,
  crownY: 54,
} as const;

/** Freestanding colonnade tied to the walls by an entablature. */
export const COLONNADE = {
  /** Column row x positions (both rows). */
  xs: [-23, 23] as const,
  zs: [20, 32, 44, 56, 68, 80] as const,
  shaftDiameter: 2.0,
  height: 20,
  entablatureYMin: 20,
  entablatureYMax: 24,
} as const;

/** Bays between columns (centers), plus which carry the giant arched windows. */
export const BAYS = {
  centersZ: [26, 38, 50, 62, 74] as const,
  /** Giant arched windows on BOTH side walls (x = +-30). Other bays are blind arches with marble panels. */
  windowCentersZ: [26, 50, 74] as const,
  /** Z span of a bay (centers are 12 m apart, columns 2 m wide). */
  spacing: 12,
} as const;

export const WINDOW = {
  width: 10,
  sillY: 3,
  /** Straight jambs run from sill to here; the semicircular head (radius 5) sits on top. */
  springY: 17,
  headRadius: 5,
  topY: 22,
} as const;

/** South end wall: large semicircular lunette window above the balcony, under the vault. */
export const LUNETTE = {
  zWall: 0,
  baseY: 24,
  topY: 54,
  /** Semicircle spanning the full vault width. */
  radius: 30,
} as const;

export const BALCONY = {
  xMin: -30,
  xMax: 30,
  zMin: 0,
  zMax: 8,
  topY: 6,
  /** Balustrade runs along z = zMax except across the stair opening. */
  balustradeZ: 8,
} as const;

export const STAIR = {
  xMin: -10,
  xMax: 10,
  zMin: 8,
  zMax: 20,
  topY: 6,
  bottomY: 0,
  risers: 40,
  riserHeight: 0.15,
  treadDepth: 0.3,
} as const;

/** Information kiosk with four-faced brass clock. */
export const KIOSK = {
  center: [0, 50] as Vec2,
  footprintRadius: 3.5,
  clockY: 7.5,
  /** Hands frozen at 6:47; only the second hand ticks (then snaps back). */
  frozenTime: { hours: 6, minutes: 47 },
} as const;

/** Split-flap departures board, facing -Z (visible from the balcony). */
export const BOARD = {
  center: [0, 19, 99.9] as Vec3,
  width: 16,
  height: 5,
} as const;

/** North wall arched openings leading to the train shed. */
export const ARCHES = {
  centersX: [-20, 0, 20] as const,
  width: 10,
  /** Straight jambs + arched head reach this height. */
  height: 15,
  zMin: 100,
  zMax: 102,
} as const;

// ---------------------------------------------------------------------------
// Train shed, platforms, tracks (z 102 -> 360 roofed; tracks run on to z = 1400)
// ---------------------------------------------------------------------------
export const SHED = {
  xMin: -32,
  xMax: 32,
  zMin: 102,
  zMax: 360,
  trussSpacing: 12,
  springlineY: 10,
  crownY: 34,
  /** Side walls x = +-32: stone plinth up to here, then open iron arcade. */
  plinthHeight: 3,
} as const;

export const CROSS_PLATFORM = {
  xMin: -30,
  xMax: 30,
  zMin: 102,
  zMax: 108,
  topY: 0,
} as const;

export interface IslandPlatform {
  readonly id: 'A' | 'FW' | 'FE' | 'C';
  readonly xMin: number;
  readonly xMax: number;
  readonly centerX: number;
  readonly zMin: number;
  readonly zMax: number;
  readonly topY: number;
}

export type IslandId = IslandPlatform['id'];

export interface TrackDef {
  readonly id: 'T1' | 'T2' | 'F' | 'T5' | 'T6';
  readonly centerX: number;
  /** Rail gauge (m): standard on the sister tracks, the Flagship's own 3.0 m on F. */
  readonly gauge: number;
  /** Public platform number served by this track; null on F (its platforms carry the train's name). */
  readonly platformNumber: 1 | 2 | 3 | 4 | null;
  /** Island faces this track runs along (F has a platform on each side). */
  readonly serves: readonly { readonly island: IslandId; readonly side: 'west' | 'east' }[];
}

export const RAIL = {
  gauge: 1.435,
  /** Rail top height; platform top is y = 0. */
  topY: -1.1,
  /** Buffer stops at this z on every track. */
  bufferStopZ: 108.5,
  /** Trains stop with their nose at this z. */
  trainStopNoseZ: 111,
  /** Tracks continue to here into the haze. */
  endZ: 1400,
} as const;

// ---------------------------------------------------------------------------
// Flagship: the walkable mega-train (spec 2026-11-24-flagship-train-design §6.2-6.3)
// ---------------------------------------------------------------------------
/** Section order nose to tail (spec §6.3). Index in this tuple is the section's slot along the train. */
export const FLAGSHIP_SECTION_IDS = [
  'bow', 'library', 'grandSuites1', 'grandSuites2', 'spa', 'grove', 'atrium', 'dining1',
  'dining2', 'cinema', 'racquet', 'nightLounge', 'suites1', 'suites2', 'stern',
] as const;
export type FlagshipSectionId = (typeof FLAGSHIP_SECTION_IDS)[number];

/** Decks per section, aligned with FLAGSHIP_SECTION_IDS (spec §6.3). Seven three-deck towers, rest two-deck. */
const FLAGSHIP_DECKS: readonly (2 | 3)[] = [3, 2, 3, 3, 2, 3, 3, 2, 2, 2, 3, 2, 2, 2, 3];

/**
 * The Flagship envelope and section map (spec §6.2-6.3). All heights are relative to the rail top
 * (RAIL.topY) unless stated; deck 1 floor is flush with the platform top (y = 0).
 */
export const FLAGSHIP = {
  /** Track gauge of the Flagship's own wide rails (m). */
  gauge: 3.0,
  /** Outer body width (m). */
  bodyWidth: 6.0,
  /** Walkable interior width (m); narrower than the body by the wall build-up. */
  interiorWidth: 5.6,
  /** Deck floor-top heights above the rail top: decks 1, 2, 3. */
  deckFloorAboveRail: [1.1, 4.1, 7.1],
  /** Clear floor-to-ceiling height inside a deck (m). */
  clearCeiling: 2.7,
  /** Roof height above the rail top by section profile. */
  roofAboveRail: { twoDeck: 7.4, tower: 10.4, dome: 11.8 },
  /** Length of one section (m). */
  sectionLength: 28,
  /** Gap between consecutive sections (m). */
  jointLength: 0.6,
  /** The bow docks at the standard train stop. */
  noseZ: RAIL.trainStopNoseZ,
  sections: FLAGSHIP_SECTION_IDS.map((id, i) => ({
    id,
    decks: FLAGSHIP_DECKS[i],
    ...(id === 'nightLounge' ? { dome: true as const } : {}),
  })) as readonly { id: FlagshipSectionId; decks: 2 | 3; dome?: true }[],
} as const;

/**
 * The Flagship's timetable (spec §7), seconds of sim time as [min, max] uniform ranges: dwell at the platforms ~8 min,
 * away ~2-3 min (from the departure leaving the world to the next arrival appearing), approach 60-90 s from spawn to
 * the stop. Single source for the traffic config (trains/traffic.ts stationTrafficOptions).
 */
export const FLAGSHIP_SCHEDULE = {
  dwell: [420, 540],
  away: [120, 180],
  approach: [60, 90],
} as const satisfies Record<'dwell' | 'away' | 'approach', readonly [number, number]>;

/**
 * The Flagship's exterior envelope (Phase 2, spec §6.1-6.2): the cross-section constants shared by the model
 * (src/flagship/exterior/profile.ts), the opening table below and Phase 3 interiors. Heights above the rail top.
 */
export const FLAGSHIP_EXTERIOR = {
  /** Half the 6.0 m body width at the Deck-1 waist. */
  halfWidth: FLAGSHIP.bodyWidth / 2,
  /** Flat underside / skirt hem (0.25 m above the rail). */
  skirtBottomY: 0.25,
  /** Skirts are recessed this far inside the body line. */
  skirtRecess: 0.04,
  /** Radius rounding the skirt hem into the underside. */
  skirtHemRadius: 0.08,
  /** Top of the recessed skirt face; a 45-degree chamfer returns to the body line at bodyBottomY. */
  skirtTopY: 0.95,
  bodyBottomY: 0.99,
  /** The Deck-1 waist (= Deck-2 floor): vertical flank below, tumblehome above. */
  waistY: FLAGSHIP.deckFloorAboveRail[1],
  /** Half-width where the tumblehome hands over to the roof shoulder. */
  shoulderHalfWidth: 2.75,
  shoulderRadius: 1.45,
  crownRadius: 9,
  roofAboveRail: FLAGSHIP.roofAboveRail,
  /** Joint cover plates and their reveal lines. */
  jointRevealWidth: 0.002,
  /** Brass pinstripe width and the centre height of the waist line. */
  pinstripeWidth: 0.022,
  waistLineY: 4.07,
  /** Prow: forward rake from vertical (deg), plan curvature radius, corner radius, Stern terrace inset (m). */
  prowRakeDeg: 8,
  prowPlanRadius: 7,
  prowCornerRadius: 1.2,
  sternTerraceInset: 1.2,
  /** Length of the prow zone at each end (the plain section skin starts / stops this far from the end face). */
  prowZone: 3.2,
  /** The Bow's observation room runs this far back from the nose (a pier in the Deck-1 ribbon marks its bulkhead). */
  bowRoomDepth: 10.5,
} as const;

/** Where a Flagship opening is cut: a flank, the roof (symmetric about x = 0) or an end face. */
export type OpeningSide = 'west' | 'east' | 'roof' | 'end';
export type OpeningKind = 'ribbon' | 'window' | 'curtain' | 'door' | 'roofGlass' | 'dome';
/**
 * One opening in the Flagship's skin: train-local z from the nose (z0 < z1), y above the rail top (y0 < y1).
 * Roof openings span the crown symmetrically between the two points at height y0; y1 is their highest point.
 * Corner radius r rounds the opening in the skin's own (arc length, z) parameter space.
 */
export interface Opening {
  side: OpeningSide;
  deck: 1 | 2 | 3;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  kind: OpeningKind;
  r: number;
}

/** Glazing heights (above the rail): Deck-1 ribbon, Deck-2 and Deck-3 windows, curtain-wall bands, doors. */
export const FLAGSHIP_GLAZING = {
  ribbon: [1.8, 3.4],
  deck2: [4.35, 6.0],
  deck3: [7.35, 8.85],
  curtain: [[1.25, 3.85], [4.3, 6.85], [7.3, 8.85]],
  guestDoorTop: 3.45,
  portalTop: 6.0,
  /** Deck-2 / Deck-3 window rhythm: pitch, pane width. */
  pitch: 2.0,
  paneWidth: 1.4,
  /** Clear margin from a section end to its first opening (the joint plate lies beyond the end). */
  endMargin: 1.0,
  /** Above the waist, a tower end next to a lower neighbour keeps this clear for the stepping pinstripe. */
  stepClear: 4.2,
  /** Promenade roof strip half-width; glass-roof half-width on the Grove / Atrium; Dome footprint half-width / length. */
  promenadeHalf: 0.8,
  glassRoofHalf: 1.45,
  domeHalf: 1.5,
  domeLength: 18,
} as const;

/** Crown height (above the rail) at |x| for a roof at roofY (crown radius from FLAGSHIP_EXTERIOR). */
const crownYAt = (roofY: number, x: number): number => {
  const R = FLAGSHIP_EXTERIOR.crownRadius;
  return Math.round((roofY - (R - Math.sqrt(R * R - x * x))) * 1e6) / 1e6;
};

/** Section index -> train-local z range [start, end] (from the nose). */
export function flagshipSectionLocal(id: FlagshipSectionId): { z0: number; z1: number } {
  const z = flagshipSectionZ(id);
  return { z0: r9(z.zMin - FLAGSHIP.noseZ), z1: r9(z.zMax - FLAGSHIP.noseZ) };
}

/** Remove [g0, g1] gaps from [a, b] (sorted output, pieces shorter than `min` dropped). */
const cutGaps = (a: number, b: number, gaps: readonly (readonly [number, number])[], min = 0.8): [number, number][] => {
  const out: [number, number][] = [];
  let cur = a;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g1 <= cur || g0 >= b) continue;
    if (g0 - cur >= min) out.push([cur, g0]);
    cur = Math.max(cur, g1);
  }
  if (b - cur >= min) out.push([cur, b]);
  return out;
};

const openingCache = new Map<FlagshipSectionId, readonly Opening[]>();
/**
 * The single window / door / roof-glass table of a Flagship section (Phase 2 Task 2; Phase 3 interiors cut the same
 * openings). Deck-1 ribbon (split around doors), Deck-2 (and tower Deck-3) windows on a 2.0 m rhythm, full-height curtain
 * walls on the Grove and the Atrium, the Atrium's two-storey portal, guest doors, the Promenade roof strip on two-deck
 * sections, glass roofs on the Grove and the Atrium, the Dome on the Night Lounge and the glass ends of the prows.
 */
export function flagshipOpenings(id: FlagshipSectionId): readonly Opening[] {
  const hit = openingCache.get(id);
  if (hit) return hit;
  const G = FLAGSHIP_GLAZING;
  const E = FLAGSHIP_EXTERIOR;
  const i = FLAGSHIP_SECTION_IDS.indexOf(id);
  const sec = FLAGSHIP.sections[i]!;
  const tower = sec.decks === 3;
  const roofY = tower ? E.roofAboveRail.tower : E.roofAboveRail.twoDeck;
  const L = flagshipLength();
  const { z0, z1 } = flagshipSectionLocal(id);
  const bow = i === 0;
  const stern = i === FLAGSHIP.sections.length - 1;
  // usable flank between the prow zones / joint plates
  const a = bow ? E.prowZone + 0.8 : z0 + G.endMargin;
  const b = stern ? L - E.sternTerraceInset - E.prowZone - 0.8 : z1 - G.endMargin;
  // above the waist, a tower keeps clear of the stepping pinstripe next to a lower neighbour
  const lowerBefore = tower && !bow && FLAGSHIP.sections[i - 1]!.decks === 2;
  const lowerAfter = tower && !stern && FLAGSHIP.sections[i + 1]!.decks === 2;
  const aUp = lowerBefore ? z0 + G.stepClear : a;
  const bUp = lowerAfter ? z1 - G.stepClear : b;
  const out: Opening[] = [];
  const both = (o: Omit<Opening, 'side'>): void => {
    out.push({ side: 'west', ...o }, { side: 'east', ...o });
  };
  const doors = FLAGSHIP_DOORS.filter((d) => d.offset > z0 && d.offset < z1);
  // glass stays clear of each door's leaf pockets (leaves slide width / 2 behind the skin; dark backing 0.12 m beyond)
  const doorGaps = doors.map((d) => [d.offset - Math.max(d.width / 2 + 0.6, d.width + 0.32), d.offset + Math.max(d.width / 2 + 0.6, d.width + 0.32)] as const);
  for (const d of doors) {
    const portal = d.id === 'atrium';
    both({ deck: 1, z0: r9(d.offset - d.width / 2), z1: r9(d.offset + d.width / 2), y0: FLAGSHIP.deckFloorAboveRail[0], y1: portal ? G.portalTop : G.guestDoorTop, kind: 'door', r: 0.06 });
  }
  /** Windows on the 2.0 m rhythm, centred in [za, zb]. */
  const rhythm = (za: number, zb: number, y: readonly [number, number], deck: 2 | 3): void => {
    const n = Math.floor((zb - za + (G.pitch - G.paneWidth)) / G.pitch);
    if (n < 1) return;
    const used = n * G.pitch - (G.pitch - G.paneWidth);
    const s0 = za + (zb - za - used) / 2;
    for (let k = 0; k < n; k++) {
      const w0 = r9(s0 + k * G.pitch);
      both({ deck, z0: w0, z1: r9(w0 + G.paneWidth), y0: y[0], y1: y[1], kind: 'window', r: 0.35 });
    }
  };
  if (id === 'grove' || id === 'atrium') {
    G.curtain.forEach((band, k) => {
      const deck = (k + 1) as 1 | 2 | 3;
      const za = deck === 1 ? a : deck === 2 ? (lowerBefore ? z0 + 1.6 : a) : aUp;
      const zb = deck === 1 ? b : deck === 2 ? (lowerAfter ? z1 - 1.6 : b) : bUp;
      // keep the glass clear of the portal's leaf pockets (each leaf slides width / 2 behind the skin, its dark pocket
      // backing 0.12 m beyond): seen through clear glass once the real interior shows, they read as black slabs
      const gaps = deck === 3 ? [] : doors.map((d) => [d.offset - d.width - 0.32, d.offset + d.width + 0.32] as const);
      for (const [p, q] of cutGaps(za, zb, gaps)) both({ deck, z0: r9(p), z1: r9(q), y0: band[0], y1: band[1], kind: 'curtain', r: 0.12 });
    });
    out.push({ side: 'roof', deck: 3, z0: r9(z0 + 1.2), z1: r9(z1 - 1.2), y0: crownYAt(roofY, G.glassRoofHalf), y1: roofY, kind: 'roofGlass', r: 0.3 });
  } else {
    const roomGap = bow ? [[E.bowRoomDepth - 0.3, E.bowRoomDepth + 0.3] as const] : [];
    for (const [p, q] of cutGaps(a, b, [...doorGaps, ...roomGap])) both({ deck: 1, z0: r9(p), z1: r9(q), y0: G.ribbon[0], y1: G.ribbon[1], kind: 'ribbon', r: 0.3 });
    rhythm(a, b, G.deck2, 2);
    if (tower) rhythm(aUp, bUp, G.deck3, 3);
    if (sec.dome) {
      const zc = (z0 + z1) / 2;
      out.push({ side: 'roof', deck: 2, z0: r9(zc - G.domeLength / 2), z1: r9(zc + G.domeLength / 2), y0: crownYAt(roofY, G.domeHalf), y1: E.roofAboveRail.dome, kind: 'dome', r: G.domeHalf });
    } else if (!tower) {
      out.push({ side: 'roof', deck: 2, z0: r9(z0 + 1.2), z1: r9(z1 - 1.2), y0: crownYAt(roofY, G.promenadeHalf), y1: roofY, kind: 'roofGlass', r: 0.4 });
    }
  }
  const prowFace = E.prowCornerRadius + 0.16; // the glass sits inside the corner radius plus a 0.16 m frame
  if (bow) out.push({ side: 'end', deck: 1, z0: 0, z1: 2.6, y0: FLAGSHIP.deckFloorAboveRail[0], y1: r9(roofY - prowFace), kind: 'window', r: 0 });
  if (stern) {
    out.push({ side: 'end', deck: 1, z0: r9(L - 2.6), z1: L, y0: G.ribbon[0], y1: G.ribbon[1], kind: 'window', r: 0 });
    out.push({ side: 'end', deck: 2, z0: r9(L - E.sternTerraceInset - 2.6), z1: r9(L - E.sternTerraceInset), y0: r9(E.waistY + 0.12), y1: r9(roofY - E.prowCornerRadius - 0.34), kind: 'curtain', r: 0 });
  }
  openingCache.set(id, out);
  return out;
}

/** Total train length: sections plus joints (m). Integer arithmetic in decimetres avoids float drift. */
export function flagshipLength(): number {
  const n = FLAGSHIP.sections.length;
  return (n * FLAGSHIP.sectionLength * 10 + (n - 1) * FLAGSHIP.jointLength * 10) / 10;
}

/** World y of the given deck's floor top (deck 1 is flush with the platform at y = 0). */
export function flagshipDeckY(deck: 1 | 2 | 3): number {
  // Round to mm so -1.1 + 4.1 style sums are exact decimals.
  return Math.round((RAIL.topY + FLAGSHIP.deckFloorAboveRail[(deck - 1) as 0 | 1 | 2]) * 1000) / 1000;
}

/** World z extent of a section: section i starts at noseZ + i * (sectionLength + jointLength). */
export function flagshipSectionZ(id: FlagshipSectionId): { zMin: number; zMax: number } {
  const i = FLAGSHIP_SECTION_IDS.indexOf(id);
  const pitch10 = FLAGSHIP.sectionLength * 10 + FLAGSHIP.jointLength * 10;
  const zMin = FLAGSHIP.noseZ + (i * pitch10) / 10;
  return { zMin, zMax: zMin + FLAGSHIP.sectionLength };
}

// ---------------------------------------------------------------------------
// Flagship station (spec §8): islands, tracks, doors. Island B and T3 / T4 are gone; the Flagship's 3.0 m-gauge
// track F runs at x = 0 between two purpose-built platforms FW / FE. Sister platforms are renumbered 1..4.
// ---------------------------------------------------------------------------
/** Flagship platforms: length and edge gaps (spec §8 [director's call]). */
export const FLAGSHIP_PLATFORM = {
  /** FW / FE run from the cross platform to here (beyond the shed roof and the old platform-end zone). */
  zMax: 545,
  /** Near-flush gap to the Flagship body (level boarding, no bridge plate). */
  edgeGapFlagship: 0.1,
  /** Gap to the sister-train envelope on T2 / T5, as on the existing islands. */
  edgeGapSister: 0.9,
} as const;

/** Half-width of the sister (standard-gauge) train envelope used for platform clearances (m). */
const SISTER_HALF_WIDTH = 1.6;
const T2_X = -12.5;
const T5_X = 12.5;
/** Inner (F-side) and outer (sister-side) |x| of the Flagship platform faces. */
const r9 = (v: number): number => Math.round(v * 1e9) / 1e9;
const FP_INNER = r9(FLAGSHIP.bodyWidth / 2 + FLAGSHIP_PLATFORM.edgeGapFlagship); // 3.1
const FP_OUTER = r9(Math.abs(T2_X) - SISTER_HALF_WIDTH - FLAGSHIP_PLATFORM.edgeGapSister); // 10.0
const mid = (a: number, b: number): number => r9((a + b) / 2);

/** A / C end at z = 380 past the shed roof; FW / FE run on to FLAGSHIP_PLATFORM.zMax. West to east. */
export const ISLANDS: readonly IslandPlatform[] = [
  { id: 'A', xMin: -25, xMax: -15, centerX: -20, zMin: 108, zMax: 380, topY: 0 },
  { id: 'FW', xMin: -FP_OUTER, xMax: -FP_INNER, centerX: mid(-FP_OUTER, -FP_INNER), zMin: 108, zMax: FLAGSHIP_PLATFORM.zMax, topY: 0 },
  { id: 'FE', xMin: FP_INNER, xMax: FP_OUTER, centerX: mid(FP_INNER, FP_OUTER), zMin: 108, zMax: FLAGSHIP_PLATFORM.zMax, topY: 0 },
  { id: 'C', xMin: 15, xMax: 25, centerX: 20, zMin: 108, zMax: 380, topY: 0 },
];

/** West to east. Platform numbers 1..4 on the sister tracks; F carries the train's name. */
export const TRACKS: readonly TrackDef[] = [
  { id: 'T1', centerX: -27.5, gauge: RAIL.gauge, platformNumber: 1, serves: [{ island: 'A', side: 'west' }] },
  { id: 'T2', centerX: T2_X, gauge: RAIL.gauge, platformNumber: 2, serves: [{ island: 'A', side: 'east' }] },
  { id: 'F', centerX: 0, gauge: FLAGSHIP.gauge, platformNumber: null, serves: [{ island: 'FW', side: 'east' }, { island: 'FE', side: 'west' }] },
  { id: 'T5', centerX: T5_X, gauge: RAIL.gauge, platformNumber: 3, serves: [{ island: 'C', side: 'west' }] },
  { id: 'T6', centerX: 27.5, gauge: RAIL.gauge, platformNumber: 4, serves: [{ island: 'C', side: 'east' }] },
];

/** TRACKS index of the Flagship's track. */
export const FLAGSHIP_TRACK = TRACKS.findIndex((t) => t.id === 'F');

/** Every platform face a track serves, in TRACKS order (F contributes two: FW east, FE west). */
export interface PlatformEdge {
  /** TRACKS index. */
  readonly track: number;
  readonly island: IslandPlatform;
  readonly side: 'west' | 'east';
}
export const platformEdges = (): PlatformEdge[] =>
  TRACKS.flatMap((t, track) => t.serves.map((s) => ({ track, island: ISLANDS.find((i) => i.id === s.island)!, side: s.side })));

/**
 * Flagship passenger doors (spec §6.3 door table, §8 platform doors), offsets from the nose (world z = noseZ + offset):
 * each sits at its section's centre. `width` = car door leaf opening, `opening` = platform edge-door clear opening.
 */
const doorAt = (id: FlagshipSectionId): number => {
  const z = flagshipSectionZ(id);
  return r9((z.zMin + z.zMax) / 2 - FLAGSHIP.noseZ);
};
export const FLAGSHIP_DOORS: readonly { id: 'guestFwd' | 'atrium' | 'guestAft'; offset: number; width: number; opening: number }[] = [
  { id: 'guestFwd', offset: doorAt('library'), width: 1.4, opening: 1.6 },
  { id: 'atrium', offset: doorAt('atrium'), width: 3.6, opening: 4.0 },
  { id: 'guestAft', offset: doorAt('suites2'), width: 1.4, opening: 1.6 },
];

/**
 * The Flagship's own door leaves (Phase 2 Task 4): plug-sliding, bi-parting. Opening runs over `time` seconds: the leaves
 * pull in `pull` metres along the skin normal during the first `pullFrac` of it, then slide along the skin into pockets.
 * They start opening `afterPlatform` s after the platform edge doors are fully open and are shut `beforePlatform` s
 * before the platform doors start closing.
 */
export const FLAGSHIP_DOOR_MOTION = {
  time: 1.6,
  pull: 0.03,
  pullFrac: 0.22,
  afterPlatform: 0.3,
  beforePlatform: 0.5,
} as const;

// ---------------------------------------------------------------------------
// Sun & atmosphere
// ---------------------------------------------------------------------------
const SUN_RAW: Vec3 = [-0.912, 0.242, -0.332];
const sunLen = Math.hypot(SUN_RAW[0], SUN_RAW[1], SUN_RAW[2]);
/** Unit vector pointing TOWARD the sun (elevation ~14 deg, west-south-west). */
export const SUN_DIRECTION: Vec3 = [SUN_RAW[0] / sunLen, SUN_RAW[1] / sunLen, SUN_RAW[2] / sunLen];

/**
 * Art-directed roof sun for the Flagship's glass-roofed towers (Grove, Atrium) only: the station sun is so low that
 * through the roof glass it never reaches a floor. Same compass direction as SUN_DIRECTION, 48 deg up; it lights the
 * interior bake, never the live scene.
 */
export const FLAGSHIP_ROOF_SUN = ((): { azimuth: number; elevation: number; direction: Vec3 } => {
  const azimuth = Math.atan2(SUN_DIRECTION[0], SUN_DIRECTION[2]);
  const elevation = (48 * Math.PI) / 180;
  const c = Math.cos(elevation);
  return { azimuth, elevation, direction: [c * Math.sin(azimuth), Math.sin(elevation), c * Math.cos(azimuth)] };
})();

export const FOG = {
  /** Warm gold; tuned visually in Phase 2. */
  color: 0xc9955e,
  density: 0.004,
} as const;

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------
export const PLAYER = {
  eyeHeight: 1.7,
  radius: 0.35,
  walkSpeed: 3.2,
  runSpeed: 6,
  /** Wall clearance used by the walkable regions (radius + 0.05 safety). */
  wallClearance: 0.4,
  /** Inset from platform edges (keeps the player off the track side). */
  platformEdgeInset: 0.6,
  /** Inset from the far end of the island platforms. */
  platformEndInset: 0.5,
} as const;

/** Start: on the balcony facing +Z, pitched down 8 degrees into the concourse. */
export const START_POSE = {
  /** Feet position; eye = y + PLAYER.eyeHeight. */
  position: [0, BALCONY.topY, 3] as Vec3,
  /** Camera Euler-Y in radians. A three.js camera looks along -Z at yaw 0, so facing +Z (north) is PI. */
  yaw: Math.PI,
  /** The restored hall is met looking level, so the vault and chandeliers are in the first view. */
  pitchDeg: hallVersion === 'classic' ? -8 : -1,
} as const;

// ---------------------------------------------------------------------------
// Phase 4 (docs/superpowers/specs/2026-10-05-grand-meridian-phase4-hotel-ritual.md)
// ---------------------------------------------------------------------------

/** Ticket barrier gates across the concourse in front of the three north arches. */
export const GATES = {
  /**
   * true = the ticket ritual: gate lanes open only for a player holding a ticket (either a Booking Office ticket for
   * Platforms 1–4 or a Concierge ticket for the Flagship opens any concourse gate bank).
   * Tests may force the gated path on/off with setRequireTicketOverride.
   */
  requireTicket: true,
  lineZ: 95,
  /** Cabinets occupy this z band; navigation blocks it except open lanes. */
  zMin: 94.4,
  zMax: 95.6,
  bankCentersX: [-20, 0, 20] as const,
  lanesPerBank: 7,
  laneWidth: 1.1,
  cabinetWidth: 0.3,
  /** Lane i (0..6) center x = bankX + (i - 3) * lanePitch. */
  lanePitch: 1.4,
  /** Bank width = 7 * 1.1 + 8 * 0.3. */
  bankWidth: 10.1,
  /** Player-center corridor half-width inside an open lane. */
  laneCorridorHalf: 0.2,
  /** Brass-framed glass screens fill the band between banks and out to the walls. */
  screenHeight: 1.3,
  screenXMin: -29.6,
  screenXMax: 29.6,
  /** Keep-clear approach zone in front of each bank (both sides). */
  approachZMin: 88,
} as const;

export const gateLaneCentersX = (): number[] =>
  GATES.bankCentersX.flatMap((bx) => Array.from({ length: GATES.lanesPerBank }, (_, i) => bx + (i - 3) * GATES.lanePitch));

/** Booking office: west under-balcony frontage, facing +Z at the balcony face plane z = 8. */
export const BOOKING_OFFICE = {
  faceZ: 8,
  xMin: -29.6,
  xMax: -10.6,
  windowCentersX: [-25.5, -20.5, -15.5] as const,
  counterHeight: 1.05,
  windowWidth: 1.6,
  windowHeight: 1.4,
  /** Interaction zone per window: |x - windowX| < halfWidth and z in [zMin, zMax] at floor level. */
  interact: { halfWidth: 1.0, zMin: 8.4, zMax: 10.2 },
} as const;

/** Concierge: east under-balcony frontage + freestanding reception desk. */
export const CONCIERGE = {
  faceZ: 8,
  xMin: 10.6,
  xMax: 29.6,
  desk: { xMin: 15, xMax: 25, zMin: 9.4, zMax: 10.6 },
  bell: [20, 1.1, 9.6] as Vec3,
  interact: { centerX: 20, halfWidth: 1.5, zMin: 10.6, zMax: 12.2 },
} as const;

/**
 * Ornate iron footbridge across the train shed, relocated over the Grove (spec §8) and raised to clear the Flagship's
 * towers: an overlook onto the Grove's glass roof and the tree.
 */
const FB_DECK_Y = 11.3;
const FB_STAIR_SLOPE = 7 / 12;
const FB_STAIR_TOP_Z = 266.2;
/** Riser count at the station's stair riser height (~0.175 m), so every riser is equal. */
const FB_RISERS = Math.round(FB_DECK_Y / 0.175); // 65
const FB_RISE = FB_DECK_Y / FB_RISERS;
/** Tread going: exactly 7:12 on every flight. */
const FB_TREAD = FB_RISE / FB_STAIR_SLOPE;
/** No flight climbs more than this many risers before a landing. */
const FB_MAX_FLIGHT_RISERS = 18;
const FB_LANDING_DEPTH = 1.6;
/** Risers per flight, bottom (south) first, as even as possible: 65 -> 17, 16, 16, 16. */
const FB_FLIGHT_RISERS: readonly number[] = (() => {
  const n = Math.ceil(FB_RISERS / FB_MAX_FLIGHT_RISERS);
  const base = Math.floor(FB_RISERS / n);
  return Array.from({ length: n }, (_, i) => base + (i < FB_RISERS - base * n ? 1 : 0));
})();
const FB_STAIR_BOTTOM_Z = FB_STAIR_TOP_Z - FB_RISERS * FB_TREAD - (FB_FLIGHT_RISERS.length - 1) * FB_LANDING_DEPTH;
export interface FootbridgeFlight {
  /** South (low) end of the flight: its first riser, at height yFrom. */
  readonly zFrom: number;
  /** North (high) end: the landing nosing (or the deck edge), at height yTo. */
  readonly zTo: number;
  readonly yFrom: number;
  readonly yTo: number;
  readonly risers: number;
}
export interface FootbridgeLanding {
  readonly zMin: number;
  readonly zMax: number;
  readonly y: number;
}
/** The stair, bottom to top: flight, landing, flight, ... flight (relative to the island top y = 0). */
const FB_STAIR = (() => {
  const flights: FootbridgeFlight[] = [];
  const landings: FootbridgeLanding[] = [];
  let z = FB_STAIR_BOTTOM_Z;
  let y = 0;
  FB_FLIGHT_RISERS.forEach((n, i) => {
    const zTo = z + n * FB_TREAD;
    const yTo = i === FB_FLIGHT_RISERS.length - 1 ? FB_DECK_Y : y + n * FB_RISE;
    flights.push({ zFrom: z, zTo, yFrom: y, yTo, risers: n });
    z = zTo;
    y = yTo;
    if (i < FB_FLIGHT_RISERS.length - 1) {
      landings.push({ zMin: z, zMax: z + FB_LANDING_DEPTH, y });
      z += FB_LANDING_DEPTH;
    }
  });
  return { flights, landings };
})();
export const FOOTBRIDGE = {
  centerZ: 268,
  zMin: 266.2,
  zMax: 269.8,
  deckTopY: FB_DECK_Y,
  /** Underside of the structure over the tracks (clears the tower roofs y 9.3 by 1.2 m). */
  soffitY: 10.5,
  /** Parapet (lattice girder) top above the deck. */
  parapetHeight: 1.25,
  /** Walkable deck extent. */
  walkXMin: -21.4,
  walkXMax: 21.4,
  /** Visual structure may extend to here (inside the shed walls, short of the arched roof). */
  structureXMin: -29,
  structureXMax: 29,
  /**
   * End trestle columns carrying the girder ends: outside the sister envelope of T1 / T6 (|x| <= 29.1) and inside the
   * shed wall (|x| >= 31.0). They rise only to the soffit, ~4 m below the roof at that x.
   */
  endPierX: 30.0,
  /** One stair per island (ISLANDS order: A, FW, FE, C), centred on the island, descending SOUTH. */
  stairCentersX: ISLANDS.map((i) => i.centerX) as readonly number[],
  stairHalfWidth: 1.4,
  /** Rise over run of every flight. */
  stairSlope: FB_STAIR_SLOPE,
  stairRise: FB_RISE,
  stairTread: FB_TREAD,
  stairRisers: FB_RISERS,
  maxFlightRisers: FB_MAX_FLIGHT_RISERS,
  landingDepth: FB_LANDING_DEPTH,
  /** Flights bottom to top; landings between them. Navigation and the visuals both read these. */
  stairFlights: FB_STAIR.flights as readonly FootbridgeFlight[],
  stairLandings: FB_STAIR.landings as readonly FootbridgeLanding[],
  stairTopZ: FB_STAIR_TOP_Z,
  stairBottomZ: FB_STAIR_BOTTOM_Z,
} as const;

/** First-class lounge on the balcony (y = BALCONY.topY). Central zone stays clear. */
export const LOUNGE = {
  y: BALCONY.topY,
  wings: [
    { xMin: -29.6, xMax: -11, zMin: 0.4, zMax: 7.6 },
    { xMin: 11, xMax: 29.6, zMin: 0.4, zMax: 7.6 },
  ] as const,
  clearXMin: -10,
  clearXMax: 10,
} as const;

/**
 * Phase 4D: half-height platform edge doors + glowing edge line. Door z offsets are measured from the train NOSE
 * (world z = nose + offset; the train extends toward +z). Flagship doors: FLAGSHIP_DOORS.
 */
export const PLATFORM_SAFETY = {
  /**
   * Door centres on the sister platforms (islands A / C), relative to the nose. Frozen from the retired 154 m consist
   * so islands A / C look unchanged until the Phase 8 sister trains.
   */
  sisterDoorOffsets: [26.1, 48.9, 52.1, 74.9, 78.1, 100.9, 104.1, 126.9, 130.1] as readonly number[],
  /** Platform door clear opening (two leaves of half this width). */
  openingWidth: 1.5,
  /** Barrier line this far inside the island edge. */
  barrierInset: 0.35,
  /** Glowing edge strip centre this far inside the island edge. */
  edgeLightInset: 0.7,
  barrierHeight: 1.3,
  /** Barrier z extent (starts at the cross-platform barrier line so the corners close). */
  zMin: 107.65,
  zMax: 379.65,
  /** Barrier z end on the Flagship platforms FW / FE. */
  flagshipZMax: FLAGSHIP_PLATFORM.zMax - 0.35,
  edgeLightZMin: 108,
  edgeLightZMax: 379.4,
  /** Behaviour timings (s). */
  openDelay: 1.5,
  slideTime: 1.2,
  closedBeforeDeparture: 6,
} as const;

/**
 * First-class lounge: a SEPARATE hushed hotel-lobby room behind the hall's south wall at balcony level,
 * entered through tall double doors centered in the south wall (wall occupies z in [-2, 0]).
 */
export const LOUNGE_ROOM = {
  floorY: BALCONY.topY,
  /** Interior (inner wall faces). */
  xMin: -15,
  xMax: 15,
  zMin: -24,
  zMax: -2,
  /** Lower, intimate coffered ceiling (vs the 54 m vault). */
  ceilingY: BALCONY.topY + 6.5,
  /** Own exterior walls are this thick, outside the interior box. */
  wallThickness: 0.6,
  /** Doorway through the hall's south wall (z -2 -> 0). */
  door: { xMin: -1.8, xMax: 1.8, height: 4.6, zMin: -2, zMax: 0 },
  /** Windows that admit the low south-west sun: south wall (z = zMin) and west wall (x = xMin). */
  southWindowCentersX: [-9, 0, 9] as const,
  westWindowCentersZ: [-18, -9] as const,
  windowWidth: 2.4,
  windowSillY: BALCONY.topY + 0.9,
  windowHeadY: BALCONY.topY + 5.4,
} as const;

// ---------------------------------------------------------------------------
// Phase 5 (docs/superpowers/specs/2026-10-06-grand-meridian-phase5-platform-ends-shops.md)
// ---------------------------------------------------------------------------

/** Realistic platform ends: staff ramp + locked gate, signals, mirrors, STOP boards, signal box, lamp hut. */
export const PLATFORM_END = {
  /** Island ends of the sister islands A / C (FW / FE run on to FLAGSHIP_PLATFORM.zMax). */
  endZ: 380,
  /** Staff ramp off the island end, centred on the island, down to track-bed level. */
  ramp: { width: 1.6, zMin: 380, zMax: 388, topY: 0, bottomY: -1.1 },
  /** Locked iron gate across the ramp head ("AUTHORISED PERSONNEL ONLY"); end railing closes the rest. */
  gateZ: 380,
  /** Starter signals beyond the platform end, one per track, on the cess side of the track. */
  signalZ: 386,
  /** Driver's convex dispatch mirrors on posts on the platform, near each served edge. */
  mirrorZ: 372,
  mirrorEdgeInset: 1.1,
  /** STOP car-marker boards at the stopping point (nose stops at RAIL.trainStopNoseZ = 111). */
  stopBoardZ: 110.6,
  /** Two-storey brick-and-timber signal box west of T1, beyond the platform ends. */
  signalBox: { xMin: -40, xMax: -33, zMin: 388, zMax: 397 },
  /** Small lamp hut east of T6. */
  lampHut: { xMin: 33, xMax: 36.5, zMin: 386, zMax: 390.5 },
} as const;

/** Concourse arcade shops in the windowless side bays (z 38 and 62) + one kiosk past the gates. */
export const SHOPS = {
  /** Shopfront depth measured from the side wall inner face (x = +-30) inward. */
  depth: 2.8,
  height: 3.6,
  /** Half-length along z of each shop unit, centred on its bay. */
  halfLength: 4.6,
  units: [
    { id: 'newsstand', label: 'NEWSAGENT & TOBACCONIST', side: 'west', bayZ: 38 },
    { id: 'florist', label: 'FLORIST & CONFECTIONER', side: 'west', bayZ: 62 },
    { id: 'coffee', label: 'COFFEE & PASTRIES', side: 'east', bayZ: 38 },
    { id: 'conveniences', label: 'TRAVELLERS’ CONVENIENCES', side: 'east', bayZ: 62 },
  ] as const,
  /** Combined newsstand + coffee kiosk on the cross platform, past the gates. */
  kiosk: { xMin: 7.5, xMax: 12.5, zMin: 102.6, zMax: 105.4 },
} as const;

// ---------------------------------------------------------------------------
// Meridian Deep metro (docs/superpowers/specs/2026-10-06-meridian-deep-metro-design.md)
// ---------------------------------------------------------------------------
export * from './layoutMetro';
