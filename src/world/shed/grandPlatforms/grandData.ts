import { FLAGSHIP, FLAGSHIP_DOORS, ISLANDS, flagshipSectionZ, type FlagshipSectionId, type IslandId } from '../../../layout';

const ATRIUM_Z = FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!.offset;

/**
 * Pure-data single source of truth for Restored Grandeur upstairs platform architecture,
 * hero prop pad coordinates, clearances, and obstacle circles (zero Three.js imports so
 * Node tests like `scripts/nav-test.ts` import it cleanly via `src/obstacles.ts`).
 *
 * Conventions: metres, +Y up, +Z north. For glTF props, yaw=0 faces +Z.
 */

export interface GrandPad {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface GrandCircle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

export interface GrandPavilionDef {
  readonly id: 'conservatoryA' | 'sleeperC';
  readonly island: 'A' | 'C';
  readonly theme: 'sunlit' | 'sleeper';
  readonly centerX: number;
  readonly width: number;
  readonly xMin: number;
  readonly xMax: number;
  readonly zMin: number;
  readonly zMax: number;
  /** Clear arched walk-through centre aisle half-width between inner pilaster faces. */
  readonly aisleHalfWidth: number;
  readonly wallThickness: number;
  readonly banquetteDepth: number;
  readonly eavesY: number;
  readonly crownY: number;
  /** Number of arched side bays along Z. */
  readonly bays: number;
  readonly title: string;
}

export interface GrandMarkerDef {
  readonly label: string;
  readonly sections: readonly FlagshipSectionId[];
  readonly z: number;
  /** Optional small shift so mounting posts clear footbridge stairs and Atrium keep-out. */
  readonly postZ: number;
}

export interface GrandBelvedereDef {
  readonly island: 'FW' | 'FE';
  /** +1 on FW (Flagship lies toward +x), -1 on FE. */
  readonly towardF: 1 | -1;
  readonly xMin: number;
  readonly xMax: number;
  readonly zMin: number;
  readonly zMax: number;
  readonly balustradeNorthZ: number;
  readonly balustradeSideX: number;
  readonly cornerRadius: number;
  readonly telescopePad: GrandPad & { readonly radius: number };
  readonly urnPads: readonly (GrandPad & { readonly size: number })[];
  readonly lamps: readonly { readonly x: number; readonly z: number }[];
  readonly bench: { readonly x: number; readonly zMin: number; readonly zMax: number; readonly facing: 1 | -1 };
}

const isl = (id: IslandId) => ISLANDS.find((i) => i.id === id)!;
const fw = isl('FW');
const fe = isl('FE');
const islA = isl('A');
const islC = isl('C');

/** Cross-platform threshold band bridging the Restored Grand Hall arches into the train shed. */
export const GRAND_THRESHOLD = {
  zMin: 102,
  zMax: 108,
  archCentersX: [-20, 0, 20] as const,
} as const;

/** Atrium ceremonial boarding portal chandelier anchor coordinates (matched with R2 @assets-west #37). */
export const GRAND_ATRIUM_PORTAL = {
  z: ATRIUM_Z,
  fwChandelierAnchor: [-4.10, 4.95, ATRIUM_Z] as const,
  feChandelierAnchor: [4.10, 4.95, ATRIUM_Z] as const,
  guestFwdZ: FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'guestFwd')!.offset,
  guestAftZ: FLAGSHIP.noseZ + FLAGSHIP_DOORS.find((d) => d.id === 'guestAft')!.offset,
} as const;

/**
 * Two asymmetrical walk-through glass-and-iron waiting pavilions on Islands A and C.
 * Island A sits in the sunlit south-mid zone; Island C sits north of the footbridge near the Lamp Hut.
 * Both have >= 3.1 m clear arched walk-through centre aisles (keeping `nav-test` (-20, 150) walkable!).
 */
export const GRAND_PAVILIONS: readonly GrandPavilionDef[] = [
  {
    id: 'conservatoryA',
    island: 'A',
    theme: 'sunlit',
    centerX: islA.centerX,
    width: 5.2,
    xMin: islA.centerX - 2.6,
    xMax: islA.centerX + 2.6,
    zMin: 146.0,
    zMax: 168.0,
    aisleHalfWidth: 1.9, // 3.8 m wall-to-wall; ~3.0 m clear between banquette seat edges
    wallThickness: 0.36,
    banquetteDepth: 0.48,
    eavesY: 3.65,
    crownY: 5.35,
    bays: 4,
    title: 'CONTINENTAL EXPRESS',
  },
  {
    id: 'sleeperC',
    island: 'C',
    theme: 'sleeper',
    centerX: islC.centerX,
    width: 5.2,
    xMin: islC.centerX - 2.6,
    xMax: islC.centerX + 2.6,
    zMin: 292.0,
    zMax: 314.0,
    aisleHalfWidth: 1.9,
    wallThickness: 0.36,
    banquetteDepth: 0.48,
    eavesY: 3.75,
    crownY: 5.45,
    bays: 4,
    title: 'OVERNIGHT SLEEPER',
  },
];

export interface GrandPavilionBanquetteDef {
  readonly pavilionId: 'conservatoryA' | 'sleeperC';
  readonly theme: 'cognac' | 'oxblood';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** glTF front is +Z: +PI/2 faces +X (east/inward from west wall), -PI/2 faces -X (west/inward from east wall). */
  readonly yaw: number;
}

/**
 * Exact pads for `@assets-west`'s sculpted 3.4 m x 0.72 m `plat:pavilion_banquette` (4 per pavilion).
 * Seated flush against each pavilion's inner wall liner (|dx| = 2.20 -> centre |dx| = 1.84, front |dx| = 1.48),
 * keeping east bay 1 (Route Map / Sleeper Diagram) completely clear and leaving a 2.96 m central aisle.
 */
export const GRAND_PAVILION_BANQUETTES: readonly GrandPavilionBanquetteDef[] = GRAND_PAVILIONS.flatMap((p) => {
  const theme = p.theme === 'sunlit' ? 'cognac' : 'oxblood';
  const bayLen = (p.zMax - p.zMin) / p.bays;
  const zs = [p.zMin + bayLen * 0.5, p.zMin + bayLen * 3.5]; // bays 0 & 3 (clear of bay 1 map & generous framing)
  return zs.flatMap((z) => [
    { pavilionId: p.id, theme, x: p.centerX - 1.84, y: 0, z, yaw: Math.PI / 2 },
    { pavilionId: p.id, theme, x: p.centerX + 1.84, y: 0, z, yaw: -Math.PI / 2 },
  ]);
});

/**
 * Shed-roof-to-open-sky transitional bronze-and-glass canopy / pergola along FW & FE (z 360..436).
 * Columns sit along the outer curb (|x| = 9.55, outside player +-9.4 walkable limit).
 * Overhead ribs stay strictly outside |x| <= 3.25 so Flagship envelope (|x| <= 3.0) is completely clear.
 */
export const GRAND_CANOPY = {
  zMin: 360.0,
  glassEndZ: 396.0,
  zMax: 436.0,
  colAbsX: 9.55,
  tipAbsX: 3.25,
  /** Pergola outer end tapers inward from tipAbsX back to taperEndAbsX between glassEndZ and zMax. */
  taperEndAbsX: 5.2,
  colBaseY: 0,
  springY: 5.15,
  tipY: 7.15,
  colZs: [360, 369, 378, 387, 396, 405, 414, 423, 432] as const,
  louvreSpacing: 1.0,
} as const;

/**
 * Carriage-zone overhead Beaux-Arts markers derived directly from flagshipSectionZ().
 * Mounted on scrolled posts at |x| = 9.48 (outside walkable +-9.4) cantilevered inward at y = 2.95..3.45.
 */
const midZ = (ids: readonly FlagshipSectionId[]): number => {
  const ranges = ids.map((id) => flagshipSectionZ(id));
  const zMin = Math.min(...ranges.map((r) => r.zMin));
  const zMax = Math.max(...ranges.map((r) => r.zMax));
  return Math.round(((zMin + zMax) / 2) * 100) / 100;
};

const RAW_MARKERS: readonly { label: string; sections: readonly FlagshipSectionId[]; postZOverride?: number }[] = [
  { label: 'THE BOW', sections: ['bow'] },
  { label: 'LIBRARY & GALLERY', sections: ['library'] },
  { label: 'GRAND SUITES', sections: ['grandSuites1', 'grandSuites2'] },
  { label: 'THE SPA', sections: ['spa'], postZOverride: 235.5 },
  { label: 'THE GROVE', sections: ['grove'], postZOverride: 274.5 },
  { label: 'GRAND ATRIUM', sections: ['atrium'] },
  { label: 'GRAND DINING', sections: ['dining1', 'dining2'] },
  { label: 'CINEMA', sections: ['cinema'] },
  { label: 'RACQUET & GYM', sections: ['racquet'] },
  { label: 'NIGHT LOUNGE', sections: ['nightLounge'] },
  { label: 'SUITES', sections: ['suites1', 'suites2'] },
  { label: 'THE STERN', sections: ['stern'] },
];

export const GRAND_CARRIAGE_MARKERS: readonly GrandMarkerDef[] = RAW_MARKERS.map((m) => {
  const z = midZ(m.sections);
  return { label: m.label, sections: m.sections, z, postZ: m.postZOverride ?? z };
});

export const GRAND_MARKER_GEOM = {
  postAbsX: 9.48,
  /** Sign plaque centre offset inward from postAbsX. */
  signAbsX: 7.72,
  signBottomY: 2.92,
  signHeight: 0.44,
  signWidth: 1.92,
  /** Posts are clear of FW/FE nav limit (|x| <= 9.4), kept tidy at the outer curb. */
  topBracketY: 3.62,
} as const;

/**
 * The Belvedere Observation Terrace at the northern end of FW & FE (z 526..545).
 * Strictly preserves the clear Flagship-side promenade at |x| = 4.2 up to z = 544.5 for `nav-test`.
 */
export const GRAND_BELVEDERES: readonly GrandBelvedereDef[] = [fw, fe].map((p) => {
  const towardF: 1 | -1 = p.id === 'FW' ? 1 : -1;
  const side = -towardF; // sister-track side sign (-1 on FW, +1 on FE)
  return {
    island: p.id as 'FW' | 'FE',
    towardF,
    xMin: p.xMin,
    xMax: p.xMax,
    zMin: 526.0,
    zMax: p.zMax, // 545
    balustradeNorthZ: p.zMax - 0.18, // outer face flush at 544.96, inner face 544.66
    balustradeSideX: p.centerX + side * 3.27, // +-9.82: outside walkable +-9.4
    cornerRadius: 1.15,
    telescopePad: { x: p.centerX + side * 0.2, y: 0.012, z: 542.6, yaw: 0, radius: 0.56 },
    urnPads: [
      { x: p.centerX + side * 2.1, y: 0.24, z: 541.4, yaw: 0, size: 0.84 },
      { x: p.centerX + side * 2.1, y: 0.24, z: 532.4, yaw: 0, size: 0.84 },
    ],
    lamps: [
      { x: p.centerX + side * 2.1, z: 526.8 },
      { x: p.centerX - side * 0.9, z: 544.1 }, // +-5.65: 1.49 m clear of (+-4.2, 544.5)
    ],
    bench: { x: p.centerX + side * 2.38, zMin: 534.8, zMax: 539.2, facing: towardF },
  };
});

/**
 * Hero prop pad coordinates for @assets-west, @assets-east, and @wiring-life.
 * Every coordinate respects >= 2.5 m corridors, footbridge (z 239..274), Atrium (z 282..312),
 * guest doors (153.6, 496.8), and `nav-test` walking lines (FW/FE +-4.2, A -17.6, C +22.4).
 */
export const GRAND_HERO_PADS = {
  /** Double-sided mechanical split-flap departure totems at platform entrances (`plat:splitflap_totem`). */
  splitFlapTotems: [
    { island: 'A' as const, x: -20.0, y: 0, z: 113.5, yaw: 0 },
    { island: 'FW' as const, x: -7.95, y: 0, z: 118.0, yaw: 0 },
    { island: 'FE' as const, x: 7.95, y: 0, z: 118.0, yaw: 0 },
    { island: 'C' as const, x: 20.0, y: 0, z: 113.5, yaw: 0 },
  ],
  /** Oval limestone planter islands with wrap benches & central lamp (`plat:planter_island`, 2.4 x 3.6 m). */
  planterIslands: [
    { island: 'A' as const, x: -20.0, y: 0, z: 192.0, yaw: 0 },
    { island: 'A' as const, x: -20.0, y: 0, z: 318.0, yaw: 0 },
    { island: 'C' as const, x: 20.0, y: 0, z: 136.0, yaw: 0 },
    { island: 'C' as const, x: 20.0, y: 0, z: 334.0, yaw: 0 },
  ],
  /** Flagship West café vignettes (`plat:departure_terrace`, 2.8 x 2.0 m, facing Flagship +X). */
  departureTerraces: [
    { x: -8.0, y: 0, z: 176.0, yaw: Math.PI / 2 },
    { x: -8.0, y: 0, z: 344.0, yaw: Math.PI / 2 },
    { x: -8.0, y: 0, z: 414.0, yaw: Math.PI / 2 },
    { x: -8.0, y: 0, z: 472.0, yaw: Math.PI / 2 },
  ],
  /** Sunlit coffee cart on Island A (`plat:coffee_cart`, 2.1 x 1.1 m). */
  coffeeCarts: [
    { x: -20.0, y: 0, z: 132.0, yaw: Math.PI / 2 },
  ],
  /** Flagship East luggage staging bay & guest door carts (`plat:luggage_cart`, 1.35 x 0.72 m). */
  luggageCarts: [
    { x: 8.35, y: 0, z: 144.0, yaw: 0.06 },
    { x: 8.35, y: 0, z: 316.0, yaw: -0.12 },
    { x: 8.35, y: 0, z: 319.2, yaw: 0.04 },
    { x: 8.35, y: 0, z: 322.4, yaw: -0.06 },
    { x: 8.35, y: 0, z: 486.0, yaw: -0.10 },
  ],
  /** Flagship East customs & arrival concierge desks (`plat:customs_desk`, 2.1 x 0.95 m, front -X). */
  customsDesks: [
    { x: 8.45, y: 0, z: 178.0, yaw: -Math.PI / 2 },
    { x: 8.45, y: 0, z: 332.0, yaw: -Math.PI / 2 },
  ],
  /** Flagship East illuminated museum heritage vitrines (`plat:heritage_vitrine`, 1.8 x 0.78 m, front -X). */
  heritageVitrines: [
    { x: 8.45, y: 0, z: 132.0, yaw: -Math.PI / 2 },
    { x: 8.45, y: 0, z: 352.0, yaw: -Math.PI / 2 },
    { x: 8.45, y: 0, z: 414.0, yaw: -Math.PI / 2 },
    { x: 8.45, y: 0, z: 468.0, yaw: -Math.PI / 2 },
  ],
  /** Flagship East shaded arrival gallery bollard lanterns (`plat:bollard_lantern`, 0.34 m dia). */
  bollardLanterns: [124, 150, 160, 186, 202, 226, 326, 342, 366, 376, 396, 426, 442, 450, 474, 496, 514, 522].map((z) => ({
    x: 8.85,
    y: 0,
    z,
    yaw: 0,
  })),
  /** Island C stationmaster / porter booth (`plat:porters_booth`, 2.4 x 1.8 m, facing -Z toward arriving guests). */
  portersBooths: [
    { x: 20.0, y: 0, z: 162.0, yaw: Math.PI },
  ],
  /** Island C Royal-Mail-style brass & timber sorting trolleys (`plat:mail_trolley`, 1.65 x 0.85 m). */
  mailTrolleys: [
    { x: 22.8, y: 0, z: 176.0, yaw: 0.08 },
    { x: 17.3, y: 0, z: 196.0, yaw: -0.10 },
    { x: 22.6, y: 0, z: 342.0, yaw: 0.12 },
    { x: 17.4, y: 0, z: 356.0, yaw: -0.15 },
  ],
  /** Island C hanging carriage-number markers (`plat:carriage_marker`, overhead bracket at y = 3.05 m). */
  carriageMarkers: [128, 174, 206, 282, 326, 366].flatMap((z, idx) => [
    { x: 16.0, y: 3.05, z, yaw: Math.PI / 2, car: idx + 1 },
    { x: 24.0, y: 3.05, z, yaw: -Math.PI / 2, car: idx + 1 },
  ]),
  /** Sculpted Kentia palm urns (`plat:palm_urn`) along West & A furniture rows. */
  palmUrns: [
    // Island A (de-conflicted against lamps at 120, 216, 240, 264, 288, 312, 336, 360 and signs at 190, 270, 348)
    { x: -23.3, y: 0, z: 122.8, yaw: 0.4 },
    { x: -16.7, y: 0, z: 122.8, yaw: 2.1 },
    { x: -23.3, y: 0, z: 174.0, yaw: 1.2 },
    { x: -16.7, y: 0, z: 174.0, yaw: -0.7 },
    { x: -23.3, y: 0, z: 306.0, yaw: 2.6 },
    { x: -16.7, y: 0, z: 306.0, yaw: 0.8 },
    { x: -23.3, y: 0, z: 366.0, yaw: -1.4 },
    { x: -16.7, y: 0, z: 366.0, yaw: 0.2 },
    // FW Sun Promenade
    { x: -8.45, y: 0, z: 134.0, yaw: 0.5 },
    { x: -8.45, y: 0, z: 198.0, yaw: 1.8 },
    { x: -8.45, y: 0, z: 326.0, yaw: -0.9 },
    { x: -8.45, y: 0, z: 388.0, yaw: 2.4 },
    { x: -8.45, y: 0, z: 450.0, yaw: 0.1 },
    { x: -8.45, y: 0, z: 514.0, yaw: -2.0 },
  ],
  /** Sculpted olive trees (`plat:olive_urn`) along A & FW furniture rows. */
  oliveUrns: [
    { x: -23.3, y: 0, z: 138.0, yaw: 0.6 },
    { x: -16.7, y: 0, z: 138.0, yaw: 2.2 },
    { x: -23.3, y: 0, z: 210.0, yaw: -1.1 },
    { x: -16.7, y: 0, z: 210.0, yaw: 0.9 },
    { x: -23.3, y: 0, z: 330.0, yaw: 1.7 },
    { x: -16.7, y: 0, z: 330.0, yaw: -0.4 },
    // FW
    { x: -8.45, y: 0, z: 162.0, yaw: 0.3 },
    { x: -8.45, y: 0, z: 224.0, yaw: 2.5 },
    { x: -8.45, y: 0, z: 440.0, yaw: -1.2 },
    { x: -8.45, y: 0, z: 488.0, yaw: 1.4 },
  ],
  /** Low limestone & terracotta floral troughs (`plat:floral_planter`, 1.5 x 0.55 m, long axis along Z). */
  floralPlanters: [127, 181, 294, 326, 342].flatMap((z, i) => [
    { x: -23.3, y: 0, z, yaw: Math.PI / 2, variant: i },
    { x: -16.7, y: 0, z, yaw: Math.PI / 2, variant: i + 1 },
  ]),
  /** Belvedere cypress urns (`plat:cypress_urn`), elevated on limestone plinth pads y = 0.24. */
  cypressUrns: GRAND_BELVEDERES.flatMap((b) => b.urnPads.map((pad) => ({ x: pad.x, y: pad.y, z: pad.z, yaw: pad.yaw }))),
} as const;

/**
 * Z bands per island where classic procedural `LAMPS`, `BENCHES`, and `SIGNS` must step aside
 * in Restored Grandeur so nothing collides with pavilions, Belvederes, totems, or hero vignettes.
 */
export const GRAND_FURNITURE_KEEP_CLEAR: Readonly<Record<IslandId, readonly (readonly [number, number])[]>> = {
  A: [
    [111, 117], // split-flap totem
    [129, 136], // coffee cart
    [143, 171], // sunlit conservatory pavilion
    [188, 196], // planter island south
    [314, 322], // planter island north
  ],
  C: [
    [111, 117], // split-flap totem
    [132, 140], // planter island south
    [159, 165], // porter's booth
    [287, 317], // overnight sleeper pavilion (also clears lamp at z=288 flanking outer walkways)
    [330, 338], // planter island north
  ],
  FW: [
    [112, 121], // entrance totem
    [172, 180], // departure terrace 1
    [340, 348], // departure terrace 2
    [410, 418], // departure terrace 3
    [468, 476], // departure terrace 4
    [524, 545], // Belvedere terrace
  ],
  FE: [
    [112, 121], // entrance totem
    [129, 135], // vitrine 1
    [141, 147], // forward luggage cart
    [175, 181], // forward customs desk
    [313, 326], // luggage staging bay
    [329, 335], // main customs desk
    [349, 355], // vitrine 2
    [411, 417], // vitrine 3
    [465, 471], // vitrine 4
    [483, 489], // aft luggage cart
    [524, 545], // Belvedere terrace
  ],
};

export function grandKeepClear(island: IslandId, z: number): boolean {
  const bands = GRAND_FURNITURE_KEEP_CLEAR[island];
  return bands.some(([a, b]) => z >= a && z <= b);
}

/**
 * Architectural obstacle circles for Restored Grandeur pavilions (side walls, pilasters, banquettes)
 * and Belvedere observation terraces (telescope plinth, urn plinths, lamp standards, overlook bench).
 * Centre walk-through aisles of both pavilions and the FW/FE |x|=4.2 Belvedere promenade stay completely open.
 */
export function grandPlatformObstacles(): GrandCircle[] {
  const out: GrandCircle[] = [];

  for (const p of GRAND_PAVILIONS) {
    // Side walls + built-in banquette footprint: solid band along |dx| in [aisleHalfWidth - banquetteDepth, width/2].
    // Wait: player radius (0.35) is added by navigation, so keep circle outer face inside banquette inner lip:
    // aisle inner face of pilasters is centerX +- 1.9; banquette extends 0.48 m inward to +-1.42? Wait:
    // keeping banquette seated tightly inside the pilaster recess (x in [+-1.72, +-2.24]) leaves 3.44 m clear aisle!
    for (const s of [-1, 1]) {
      const wallCx = p.centerX + s * (p.width / 2 - p.wallThickness / 2 - 0.14); // +-2.28
      const r = 0.46; // covers outer wall (2.60) inward to banquette seat front (1.82 -> 3.64 m open aisle minus 0.7 m player = 2.94 m clear!)
      for (let z = p.zMin + 0.4; z <= p.zMax - 0.39; z += 0.7) {
        out.push({ x: wallCx, z, r });
      }
      // End jamb piers
      out.push({ x: p.centerX + s * (p.aisleHalfWidth + 0.25), z: p.zMin + 0.28, r: 0.36 });
      out.push({ x: p.centerX + s * (p.aisleHalfWidth + 0.25), z: p.zMax - 0.28, r: 0.36 });
    }
  }

  for (const b of GRAND_BELVEDERES) {
    // Telescope pedestal (compact so |x|=4.2 stays wide open)
    out.push({ x: b.telescopePad.x, z: b.telescopePad.z, r: 0.42 });
    // Flanking cypress urn plinths
    for (const u of b.urnPads) out.push({ x: u.x, z: u.z, r: u.size * 0.52 });
    // Twin-globe lamp standards
    for (const l of b.lamps) out.push({ x: l.x, z: l.z, r: 0.28 });
    // Built-in overlook bench along sister-side balustrade
    for (let z = b.bench.zMin + 0.35; z <= b.bench.zMax - 0.34; z += 0.65) {
      out.push({ x: b.bench.x, z, r: 0.42 });
    }
  }

  return out;
}
