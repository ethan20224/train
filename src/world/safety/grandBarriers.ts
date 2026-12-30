import * as THREE from 'three';
import { FLAGSHIP, FLAGSHIP_DOORS, ISLANDS, PLATFORM_SAFETY as PS } from '../../layout';
import { box } from '../shed/common';
import type { DoorSpec } from './parts';

/**
 * Restored Grandeur upstairs platform barrier families (`hallVersion === 'grand'` only).
 * Pure geometry builders (no DOM, safe inside the farm worker) produce local-frame runs along +z
 * (x = 0 is the barrier line, y = 0 is platform floor top, `trackSide` is +1 when the track lies on +x
 * and -1 when it lies on -x). Classic (`?hall=classic`) never imports or executes this module.
 *
 * Three architectural tiers:
 *  - 'F': Ocean-liner low honed-limestone pier curb & turned bronze yacht rail (0.78 m), stopping cleanly
 *         against `@assets-west`'s Blender-sculpted `plat:atrium_portal_arch` and `plat:guest_portal_arch`.
 *  - 'A': Classical sunlit heritage glass barrier (1.25 m) — calm honed cream-marble plinth, fluted bronze
 *         posts with turned urn finials, warm walnut & gilt rail, curved gilt corner spandrels, brass studs.
 *  - 'C': Tall protective windbreak glass barrier (1.85 m) — calm antique verde-marble plinth, riveted &
 *         fluted verdigris-iron frames, ornate arched Beaux-Arts transom rings & gilt rosettes, leaving clean
 *         0.64 m bays for `@assets-east`'s Blender-sculpted `plat:east_timetable_pier` instances.
 */
export type BarrierTier = 'F' | 'A' | 'C';

export interface GrandParts {
  limestone: THREE.BufferGeometry[];   // calm honed warm cream travertine (FW + Flagship cross)
  limestoneFE: THREE.BufferGeometry[]; // cooler honed greige-limestone (FE dark slate gallery)
  cream: THREE.BufferGeometry[];       // polished calm ivory-cream stone (Island A + T1/T2 cross)
  verde: THREE.BufferGeometry[];       // calm antique verde-marble (Island C + T5/T6 cross)
  bronze: THREE.BufferGeometry[];      // warm patinated Beaux-Arts bronze
  gilt: THREE.BufferGeometry[];        // soft water-gilded brass (filigree, studs, beads, clamps, channels)
  iron: THREE.BufferGeometry[];        // lifted heritage verdigris cast iron (Island C)
  walnut: THREE.BufferGeometry[];      // warm satin walnut handrail (Island A)
  glassClear: THREE.BufferGeometry[];
  glassTint: THREE.BufferGeometry[];
}

export const GRAND_PART_KEYS = [
  'limestone', 'limestoneFE', 'cream', 'verde', 'bronze', 'gilt', 'iron', 'walnut', 'glassClear', 'glassTint',
] as const;

export const emptyGrandParts = (): GrandParts => ({
  limestone: [], limestoneFE: [], cream: [], verde: [], bronze: [], gilt: [], iron: [], walnut: [], glassClear: [], glassTint: [],
});

/** Height of each tier's horizontal rail/cornice (m). */
export const TIER_HEIGHT: Record<BarrierTier, number> = {
  F: 0.78,
  A: 1.25,
  C: 1.85,
};

/** Footprint constants matching `@assets-west`'s Round 2 sculpted Blender portals (`portal_arch_hero.glb`). */
export const FLAGSHIP_PORTAL_METRICS = {
  atriumCenterAbsX: 4.10,   // |x| in [3.58, 4.62] (>= 0.58 m clear air from Flagship hull |x| = 3.00)
  atriumHalfOpening: 2.00,  // clear doorway z in [atriumZ - 2.00, atriumZ + 2.00]
  atriumPierWidth: 0.78,    // outer pier faces at |dz| = 2.78
  guestCenterAbsX: 3.72,    // |x| in [3.46, 3.98] (>= 0.46 m clear air from hull)
  guestHalfOpening: 0.80,
  guestPierWidth: 0.38,     // outer pier faces at |dz| = 1.18
  chandelierBossY: 4.95,
} as const;

/** Exact coordinates for `@assets-east`'s sculpted `plat:east_timetable_pier` (0.64 m along Z, 0.36 m across X). */
export interface EastTimetablePier {
  readonly x: number;
  readonly z: number;
  readonly side: 'west' | 'east';
  readonly variant: number;
}

export const EAST_PIER_HALF_Z = 0.32;

/** Compute timetable pier centers along a fixed segment [s0, s1] of Island C (shared by geometry and exported data). */
function computeCPierCenters(s0: number, s1: number): number[] {
  const len = s1 - s0;
  if (len < 14) return [];
  const count = Math.max(1, Math.round(len / 15.5));
  return Array.from({ length: count }, (_, k) => s0 + (len * (k + 0.5)) / count);
}

/** Single source of truth for all 30 Island C sculpted timetable pier positions (15 per side). */
export const EAST_TIMETABLE_PIERS: readonly EastTimetablePier[] = (() => {
  const islandC = ISLANDS.find((i) => i.id === 'C')!;
  const doors = PS.sisterDoorOffsets
    .map((o) => ({ z: FLAGSHIP.noseZ + o, half: PS.openingWidth / 2 }))
    .filter((d) => d.z - d.half > PS.zMin + 0.4 && d.z + d.half < PS.zMax - 0.4);
  const out: EastTimetablePier[] = [];
  const sides: readonly { side: 'west' | 'east'; x: number; seed: number }[] = [
    { side: 'west', x: islandC.xMin + PS.barrierInset, seed: 0 },
    { side: 'east', x: islandC.xMax - PS.barrierInset, seed: 1 },
  ];
  for (const s of sides) {
    let cursor = PS.zMin;
    let v = s.seed;
    for (const d of doors) {
      for (const z of computeCPierCenters(cursor, d.z - d.half)) {
        out.push({ x: s.x, z, side: s.side, variant: (v++) % 4 });
      }
      cursor = d.z + d.half;
    }
    for (const z of computeCPierCenters(cursor, PS.zMax)) {
      out.push({ x: s.x, z, side: s.side, variant: (v++) % 4 });
    }
  }
  return out;
})();

/** Box along z with end caps removed (buried inside adjacent posts). */
function railZ(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  const g = box(lo, hi, y0, y1, z0, z1);
  g.setIndex(Array.from(g.getIndex()!.array).slice(0, 24));
  g.clearGroups();
  return g;
}

/** Signed x-axis / z-axis box helper (min/max sorted automatically). */
function sbox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  return box(Math.min(x0, x1), Math.max(x0, x1), y0, y1, Math.min(z0, z1), Math.max(z0, z1));
}

function lathe(pts: readonly (readonly [number, number])[], x: number, y0: number, z: number, seg = 10): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.translate(x, y0, z);
  return g;
}

function glassPane(x: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0);
  g.rotateY(Math.PI / 2);
  g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** Lean quad-strip circular arc ribbon extruded along x in [x0, x1] in the YZ plane (angles: 0 = +z, PI/2 = +y). */
function arcRibbonYZ(
  x0: number,
  x1: number,
  cy: number,
  cz: number,
  rIn: number,
  rOut: number,
  a0: number,
  a1: number,
  seg = 6,
): THREE.BufferGeometry {
  const xLo = Math.min(x0, x1);
  const xHi = Math.max(x0, x1);
  const closed = Math.abs(a1 - a0 - Math.PI * 2) < 1e-4;
  const pos: number[] = [];
  const pushQ = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy2: number, cz2: number,
    dx: number, dy: number, dz: number,
  ): void => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy2, cz2, ax, ay, az, cx, cy2, cz2, dx, dy, dz);
  };
  for (let i = 0; i < seg; i++) {
    const t0 = a0 + ((a1 - a0) * i) / seg;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / seg;
    const s0 = Math.sin(t0), c0 = -Math.cos(t0);
    const s1 = Math.sin(t1), c1 = -Math.cos(t1);
    const yi0 = cy + s0 * rIn, zi0 = cz + c0 * rIn;
    const yo0 = cy + s0 * rOut, zo0 = cz + c0 * rOut;
    const yi1 = cy + s1 * rIn, zi1 = cz + c1 * rIn;
    const yo1 = cy + s1 * rOut, zo1 = cz + c1 * rOut;
    // +x face, -x face, outer rim, inner soffit (outward normals)
    pushQ(xHi, yi0, zi0, xHi, yo0, zo0, xHi, yo1, zo1, xHi, yi1, zi1);
    pushQ(xLo, yo0, zo0, xLo, yi0, zi0, xLo, yi1, zi1, xLo, yo1, zo1);
    pushQ(xLo, yo0, zo0, xLo, yo1, zo1, xHi, yo1, zo1, xHi, yo0, zo0);
    pushQ(xLo, yi1, zi1, xLo, yi0, zi0, xHi, yi0, zi0, xHi, yi1, zi1);
  }
  if (!closed) {
    for (const [ang, flip] of [[a0, false], [a1, true]] as const) {
      const s = Math.sin(ang), c = -Math.cos(ang);
      const yi = cy + s * rIn, zi = cz + c * rIn;
      const yo = cy + s * rOut, zo = cz + c * rOut;
      if (!flip) pushQ(xLo, yi, zi, xLo, yo, zo, xHi, yo, zo, xHi, yi, zi);
      else pushQ(xHi, yi, zi, xHi, yo, zo, xLo, yo, zo, xLo, yi, zi);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

// =================================================================================================
// TIER F: Ocean-liner low honed-limestone pier curb, turned bronze yacht rail & recessed brass slot
// =================================================================================================
const F_H = TIER_HEIGHT.F; // 0.78
const F_CURB = 0.32;
const F_RAIL_Y = 0.725;
const F_STANCHION_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0], [0.044, 0], [0.036, 0.028], [0.024, 0.06], [0.021, 0.21],
  [0.017, 0.36], [0.024, 0.382], [0.016, 0.405], [0.03, 0.445], [0.001, 0.49],
];

function fStanchion(p: GrandParts, t: 1 | -1, z: number, endPost: boolean): void {
  const cx = -0.03 * t;
  p.bronze.push(sbox(cx - 0.046, cx + 0.046, F_CURB, F_CURB + 0.028, z - 0.046, z + 0.046));
  p.bronze.push(lathe(F_STANCHION_PROFILE, cx, F_CURB + 0.022, z, endPost ? 10 : 7));
  p.gilt.push(sbox(cx - 0.028, cx + 0.028, F_CURB + 0.38, F_CURB + 0.40, z - 0.028, z + 0.028));
  if (endPost) p.gilt.push(lathe([[0.028, 0], [0.036, 0.022], [0.026, 0.05], [0.001, 0.065]], cx, F_H + 0.002, z, 8));
}

function fBay(p: GrandParts, t: 1 | -1, z0: number, z1: number, skipStartPost = false, skipEndPost = false): void {
  const a = skipStartPost ? z0 : z0 + 0.028;
  const b = skipEndPost ? z1 : z1 - 0.028;
  if (b - a < 0.08) return;
  const cx = -0.03 * t;
  // Calm honed travertine pier curb with chamfered step cap (track side max +0.076 clears sliding leaf at +0.115)
  p.limestone.push(railZ(-0.135 * t, 0.07 * t, -0.02, F_CURB - 0.055, z0, z1));
  p.limestone.push(railZ(-0.156 * t, 0.076 * t, F_CURB - 0.055, F_CURB - 0.012, z0, z1));
  p.limestone.push(railZ(-0.144 * t, 0.068 * t, F_CURB - 0.012, F_CURB, z0, z1));
  // Subtle gilt flashing and shadow-reveal inlay
  p.gilt.push(railZ(-0.141 * t, 0.073 * t, 0.0, 0.024, z0, z1));
  p.gilt.push(railZ(-0.146 * t, 0.074 * t, F_CURB - 0.066, F_CURB - 0.054, z0, z1));
  // Slim bronze yacht handrail + gilt top crown bead
  p.bronze.push(railZ(cx - 0.032, cx + 0.032, F_RAIL_Y, F_H - 0.008, z0, z1));
  p.gilt.push(railZ(cx - 0.026, cx + 0.026, F_H - 0.008, F_H + 0.004, z0, z1));
  // Bottom glass channel & clear bevelled safety pane
  p.gilt.push(railZ(cx - 0.015, cx + 0.015, F_CURB, F_CURB + 0.022, a, b));
  p.glassClear.push(glassPane(cx, F_CURB + 0.024, F_RAIL_Y - 0.016, a + (skipStartPost ? 0 : 0.006), b - (skipEndPost ? 0 : 0.006)));
  // Yacht-style gilt glass clamps near corners
  const clampZ = b - a > 0.6 ? [a + 0.14, b - 0.14] : [(a + b) / 2];
  for (const cz of clampZ) {
    p.gilt.push(sbox(cx - 0.019, cx + 0.019, F_CURB + 0.04, F_CURB + 0.085, cz - 0.022, cz + 0.022));
    p.gilt.push(sbox(cx - 0.019, cx + 0.019, F_RAIL_Y - 0.062, F_RAIL_Y - 0.018, cz - 0.022, cz + 0.022));
  }
}

function fFixedSegment(p: GrandParts, t: 1 | -1, s0: number, s1: number, endCaps: [boolean, boolean]): void {
  const len = s1 - s0;
  if (len < 0.25) return;
  const n = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= n; i++) fStanchion(p, t, s0 + (len * i) / n, (i === 0 && endCaps[0]) || (i === n && endCaps[1]));
  for (let i = 0; i < n; i++) fBay(p, t, s0 + (len * i) / n, s0 + (len * (i + 1)) / n);
}

/** Low honed limestone threshold sill + bronze sliding guide track across a Flagship door opening. */
function fOpeningSill(p: GrandParts, t: 1 | -1, zc: number, half: number): void {
  const a = zc - half;
  const b = zc + half;
  p.limestone.push(sbox(-0.14 * t, 0.15 * t, -0.02, 0.042, a, b));
  p.gilt.push(sbox(-0.146 * t, 0.156 * t, 0.036, 0.045, a, b));
  // Slim sliding track guide centred under the leaf plane at t * 0.115
  p.bronze.push(sbox(t * 0.095, t * 0.135, 0.045, 0.056, a, b));
}

/**
 * Neat low transition curb linking the barrier line (|x|=3.45) to the freestanding Blender Atrium pier
 * (|x|=3.58..4.62), leaving the track-side sliding leaf pocket at t*0.115 completely open.
 */
function fPortalReturnCheeks(p: GrandParts, t: 1 | -1, zc: number, half: number, pierW: number): void {
  for (const s of [-1, 1] as const) {
    const zOuter = zc + s * (half + pierW);
    const zInner = zc + s * half;
    // Low honed limestone bridge apron tucked flush beneath the pier's inner side edge (no vertical clash with sculpted columns)
    p.limestone.push(sbox(-0.18 * t, 0.072 * t, -0.02, F_CURB, zOuter, zInner));
    p.gilt.push(sbox(-0.184 * t, 0.074 * t, 0.0, 0.024, zOuter, zInner));
    p.gilt.push(sbox(-0.186 * t, 0.074 * t, F_CURB - 0.058, F_CURB - 0.046, zOuter, zInner));
    // Slim bronze continuation rail from barrier end stanchion to the inner jamb (keeps leaf plane t*0.115 open!)
    const cx = -0.03 * t;
    p.bronze.push(sbox(cx - 0.028, cx + 0.028, F_RAIL_Y, F_H - 0.008, zOuter, zInner));
    p.gilt.push(sbox(cx - 0.022, cx + 0.022, F_H - 0.008, F_H + 0.004, zOuter, zInner));
  }
}

/** Flush chamfered gilt-brass channel bezels flanking the Flagship edge light strip at local x = -0.35 * t,
 * broken cleanly across all 6 Blender portal pier plinths (guest/atrium) and the Atrium carpet runner. */
function addFlagshipEdgeChannel(p: GrandParts, t: 1 | -1, zStart: number, zEnd: number, doors: readonly DoorSpec[]): void {
  const cx = -0.35 * t;
  const cuts: [number, number][] = [];
  for (const d of doors) {
    if (d.half >= 1.5) {
      const pw = FLAGSHIP_PORTAL_METRICS.atriumPierWidth;
      cuts.push([d.z - d.half - pw - 0.02, d.z - d.half + 0.02]);
      cuts.push([d.z - 1.24, d.z + 1.24]); // Atrium oxblood carpet runner
      cuts.push([d.z + d.half - 0.02, d.z + d.half + pw + 0.02]);
    } else {
      const pw = FLAGSHIP_PORTAL_METRICS.guestPierWidth;
      cuts.push([d.z - d.half - pw - 0.02, d.z - d.half + 0.02]);
      cuts.push([d.z + d.half - 0.02, d.z + d.half + pw + 0.02]);
    }
  }
  cuts.sort((a, b) => a[0] - b[0]);
  const segs: [number, number][] = [];
  let cur = zStart;
  for (const [c0, c1] of cuts) {
    if (c1 <= cur || c0 >= zEnd) continue;
    if (c0 - cur > 0.08) segs.push([cur, c0]);
    cur = Math.max(cur, c1);
  }
  if (zEnd - cur > 0.08) segs.push([cur, zEnd]);
  for (const [z0, z1] of segs) {
    p.bronze.push(sbox(cx - 0.08, cx + 0.08, -0.002, 0.005, z0, z1));
    p.gilt.push(sbox(cx - 0.104, cx - 0.078, 0.0, 0.013, z0, z1));
    p.gilt.push(sbox(cx + 0.078, cx + 0.104, 0.0, 0.013, z0, z1));
  }
}

function buildRunF(p: GrandParts, a: number, b: number, doors: readonly DoorSpec[], t: 1 | -1): void {
  let cursor = a;
  let prevPortal = false;
  for (const d of doors) {
    const isAtrium = d.half >= 1.5;
    const pierW = isAtrium ? FLAGSHIP_PORTAL_METRICS.atriumPierWidth : FLAGSHIP_PORTAL_METRICS.guestPierWidth;
    const segEnd = d.z - d.half - pierW;
    fFixedSegment(p, t, cursor, segEnd, [prevPortal, true]);
    fOpeningSill(p, t, d.z, d.half);
    if (isAtrium) fPortalReturnCheeks(p, t, d.z, d.half, pierW);
    cursor = d.z + d.half + pierW;
    prevPortal = true;
  }
  fFixedSegment(p, t, cursor, b, [prevPortal, false]);
  if (doors.length > 0) addFlagshipEdgeChannel(p, t, Math.max(a, 108), Math.min(b, PS.flagshipZMax - 0.25), doors);
}

// =================================================================================================
// TIER A: Classical Sunlit Heritage Beaux-Arts Glass Barrier (1.25 m, calm cream stone, urns, walnut)
// =================================================================================================
const A_H = TIER_HEIGHT.A; // 1.25
const A_PLINTH = 0.36;
const A_RAIL_Y = 1.15;
const A_URN_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0], [0.046, 0], [0.026, 0.03], [0.06, 0.082],
  [0.042, 0.128], [0.048, 0.14], [0.018, 0.155], [0.001, 0.168],
];

function aPost(p: GrandParts, z: number, jamb: boolean): void {
  const w = jamb ? 0.064 : 0.05;
  p.cream.push(box(-w - 0.028, w + 0.028, -0.02, 0.08, z - w - 0.028, z + w + 0.028));
  p.gilt.push(box(-w - 0.032, w + 0.032, 0.08, 0.102, z - w - 0.032, z + w + 0.032));
  p.cream.push(box(-w - 0.018, w + 0.018, 0.102, A_PLINTH + 0.02, z - w - 0.018, z + w + 0.018));
  p.bronze.push(box(-w * 0.85, w * 0.85, A_PLINTH + 0.02, A_RAIL_Y, z - w * 0.85, z + w * 0.85));
  for (const s of [-1, 1]) {
    p.gilt.push(box(-w * 0.92, w * 0.92, A_PLINTH + 0.08, A_RAIL_Y - 0.08, z + s * (w * 0.45) - 0.008, z + s * (w * 0.45) + 0.008));
  }
  p.gilt.push(box(-w - 0.012, w + 0.012, A_PLINTH + 0.01, A_PLINTH + 0.04, z - w - 0.012, z + w + 0.012));
  p.gilt.push(box(-w - 0.016, w + 0.016, A_RAIL_Y - 0.02, A_H, z - w - 0.016, z + w + 0.016));
  p.gilt.push(lathe(A_URN_PROFILE, 0, A_H, z, 8));
}

/** Graceful curved quarter-circle gilt brass corner spandrel + small rosette boss. */
function aCornerSpandrel(p: GrandParts, y: number, z: number, dy: 1 | -1, dz: 1 | -1): void {
  const r = 0.115;
  const cy = y + dy * r;
  const cz = z + dz * r;
  // In YZ plane, ExtrudeGeometry rotated +PI/2 around Y maps shape angle `a` to (dy, dz) = (+sin a, -cos a).
  const sStart = dy > 0 ? (dz > 0 ? Math.PI * 1.5 : Math.PI) : (dz > 0 ? 0 : Math.PI * 0.5);
  p.gilt.push(arcRibbonYZ(-0.011, 0.011, cy, cz, r - 0.014, r, sStart, sStart + Math.PI * 0.5, 8));
  p.gilt.push(box(-0.013, 0.013, y + dy * 0.028 - 0.011, y + dy * 0.028 + 0.011, z + dz * 0.028 - 0.011, z + dz * 0.028 + 0.011));
}

function aBay(p: GrandParts, z0: number, z1: number): void {
  const a = z0 + 0.038;
  const b = z1 - 0.038;
  if (b - a < 0.08) return;
  const gy0 = A_PLINTH + 0.022;
  const gy1 = A_RAIL_Y - 0.022;
  // Calm honed cream-marble plinth + stepped bevelled foot + gilt trim + moulded cap
  p.cream.push(railZ(-0.084, 0.084, -0.02, 0.08, a, b));
  p.gilt.push(railZ(-0.09, 0.09, 0.08, 0.10, a, b));
  p.cream.push(railZ(-0.068, 0.068, 0.10, A_PLINTH - 0.045, a, b));
  p.cream.push(railZ(-0.084, 0.084, A_PLINTH - 0.045, A_PLINTH - 0.01, a, b));
  p.cream.push(railZ(-0.072, 0.072, A_PLINTH - 0.01, A_PLINTH, a, b));
  p.gilt.push(railZ(-0.086, 0.086, A_PLINTH, A_PLINTH + 0.018, a, b));
  // Warm walnut & gilt moulded top rail
  p.gilt.push(railZ(-0.048, 0.048, A_RAIL_Y - 0.02, A_RAIL_Y + 0.012, a, b));
  p.walnut.push(railZ(-0.056, 0.056, A_RAIL_Y + 0.012, A_H - 0.014, a, b));
  p.gilt.push(railZ(-0.044, 0.044, A_H - 0.014, A_H, a, b));
  // Clear bevelled glass + centre slim gilt glazing bar + hairline frame + curved gilt corner spandrels
  p.glassClear.push(glassPane(0, gy0, gy1, a, b));
  const zm = (a + b) / 2;
  p.gilt.push(box(-0.012, 0.012, gy0, gy1, zm - 0.01, zm + 0.01));
  const ins = 0.052;
  const th = 0.009;
  p.gilt.push(railZ(-0.011, 0.011, gy0 + ins, gy0 + ins + th, a + ins, b - ins));
  p.gilt.push(railZ(-0.011, 0.011, gy1 - ins - th, gy1 - ins, a + ins, b - ins));
  p.gilt.push(box(-0.011, 0.011, gy0 + ins, gy1 - ins, a + ins, a + ins + th));
  p.gilt.push(box(-0.011, 0.011, gy0 + ins, gy1 - ins, b - ins - th, b - ins));
  if (b - a > 0.55) {
    aCornerSpandrel(p, gy0, a, 1, 1);
    aCornerSpandrel(p, gy0, b, 1, -1);
    aCornerSpandrel(p, gy1, a, -1, 1);
    aCornerSpandrel(p, gy1, b, -1, -1);
  }
}

/** Stepped brass warning-stud strip laid flush along the platform side of Island A barriers. */
function addWarningStudStrip(p: GrandParts, t: 1 | -1, z0: number, z1: number): void {
  const sx = -0.22 * t;
  p.gilt.push(sbox(sx - 0.032, sx + 0.032, 0.0, 0.007, z0, z1));
  for (let z = z0 + 0.2; z < z1 - 0.1; z += 0.42) {
    p.gilt.push(sbox(sx - 0.018, sx + 0.018, 0.007, 0.016, z - 0.018, z + 0.018));
  }
}

function buildRunA(p: GrandParts, a: number, b: number, doors: readonly DoorSpec[], t: 1 | -1): void {
  let cursor = a;
  let prevJamb = false;
  for (const d of doors) {
    const segLen = d.z - d.half - cursor;
    if (segLen >= 0.3) {
      const n = Math.max(1, Math.round(segLen / 2.35));
      for (let i = 0; i <= n; i++) aPost(p, cursor + (segLen * i) / n, (i === 0 && prevJamb) || i === n);
      for (let i = 0; i < n; i++) aBay(p, cursor + (segLen * i) / n, cursor + (segLen * (i + 1)) / n);
    }
    p.cream.push(box(-0.075, 0.075, -0.02, 0.095, d.z - d.half, d.z + d.half));
    p.gilt.push(box(-0.08, 0.08, 0.095, 0.11, d.z - d.half, d.z + d.half));
    cursor = d.z + d.half;
    prevJamb = true;
  }
  const rem = b - cursor;
  if (rem >= 0.3) {
    const n = Math.max(1, Math.round(rem / 2.35));
    for (let i = 0; i <= n; i++) aPost(p, cursor + (rem * i) / n, i === 0 && prevJamb);
    for (let i = 0; i < n; i++) aBay(p, cursor + (rem * i) / n, cursor + (rem * (i + 1)) / n);
  }
  if (doors.length > 0) addWarningStudStrip(p, t, Math.max(a, 108), b);
}

// =================================================================================================
// TIER C: Tall Overnight Sleeper Windbreak (1.85 m) — Fluted Cast Iron, Arched Transom Scrollwork
//         and clean 0.64 m bays for `@assets-east`'s sculpted `plat:east_timetable_pier` instances
// =================================================================================================
const C_H = TIER_HEIGHT.C; // 1.85
const C_PLINTH = 0.42;
const C_TRANSOM_Y = 1.38;

/** Fluted, stepped Beaux-Arts verdigris cast-iron pilaster post. */
function cPost(p: GrandParts, z: number, jamb: boolean): void {
  const w = jamb ? 0.072 : 0.058;
  // Stepped bevelled iron foot + calm antique verde-marble die
  p.iron.push(box(-w - 0.032, w + 0.032, -0.02, 0.08, z - w - 0.032, z + w + 0.032));
  p.iron.push(box(-w - 0.024, w + 0.024, 0.08, 0.13, z - w - 0.024, z + w + 0.024));
  p.verde.push(box(-w - 0.015, w + 0.015, 0.13, C_PLINTH - 0.04, z - w - 0.015, z + w + 0.015));
  p.gilt.push(box(-w - 0.02, w + 0.02, C_PLINTH - 0.04, C_PLINTH - 0.022, z - w - 0.02, z + w + 0.02));
  p.iron.push(box(-w - 0.026, w + 0.026, C_PLINTH - 0.022, C_PLINTH + 0.035, z - w - 0.026, z + w + 0.026));
  // Fluted pilaster shaft (core + proud chamfered flute ribs on both faces)
  p.iron.push(box(-w * 0.88, w * 0.88, C_PLINTH + 0.035, C_H - 0.08, z - w * 0.88, z + w * 0.88));
  for (const s of [-1, 1]) {
    p.iron.push(box(-w - 0.008, w + 0.008, C_PLINTH + 0.09, C_TRANSOM_Y - 0.07, z + s * (w * 0.44) - 0.012, z + s * (w * 0.44) + 0.012));
    p.iron.push(box(-w - 0.008, w + 0.008, C_TRANSOM_Y + 0.07, C_H - 0.13, z + s * (w * 0.44) - 0.012, z + s * (w * 0.44) + 0.012));
  }
  // Transom collar + carved gilt necking + stepped capital under cornice
  p.iron.push(box(-w - 0.024, w + 0.024, C_TRANSOM_Y - 0.035, C_TRANSOM_Y + 0.035, z - w - 0.024, z + w + 0.024));
  p.gilt.push(box(-w - 0.016, w + 0.016, C_H - 0.105, C_H - 0.08, z - w - 0.016, z + w + 0.016));
  p.iron.push(box(-w - 0.036, w + 0.036, C_H - 0.08, C_H + 0.028, z - w - 0.036, z + w + 0.036));
  p.gilt.push(box(-w - 0.022, w + 0.022, C_H + 0.028, C_H + 0.052, z - w - 0.022, z + w + 0.022));
  if (jamb) p.gilt.push(lathe([[0.001, 0], [0.044, 0], [0.052, 0.034], [0.038, 0.072], [0.012, 0.095], [0.001, 0.108]], 0, C_H + 0.052, z, 8));
}

function cBay(p: GrandParts, z0: number, z1: number, skipStart = false, skipEnd = false): void {
  const a = skipStart ? z0 : z0 + 0.048;
  const b = skipEnd ? z1 : z1 - 0.048;
  if (b - a < 0.08) return;
  // Riveted cast-iron & calm antique verde-marble plinth (0.42 m)
  p.iron.push(railZ(-0.088, 0.088, -0.02, 0.078, a, b));
  p.verde.push(railZ(-0.070, 0.070, 0.078, C_PLINTH - 0.055, a, b));
  p.gilt.push(railZ(-0.076, 0.076, C_PLINTH - 0.055, C_PLINTH - 0.038, a, b));
  p.iron.push(railZ(-0.086, 0.086, C_PLINTH - 0.038, C_PLINTH + 0.004, a, b));
  p.iron.push(railZ(-0.074, 0.074, C_PLINTH + 0.004, C_PLINTH + 0.018, a, b));
  // Subtle cast-iron rivets along kickplate (less dense, catches warm rim glint)
  for (let rz = a + 0.22; rz < b - 0.16; rz += 0.44) {
    p.iron.push(box(-0.096, 0.096, 0.032, 0.052, rz - 0.012, rz + 0.012));
  }
  // Moulded horizontal transom rail + stepped warm gilt-rimmed top cornice
  p.iron.push(railZ(-0.062, 0.062, C_TRANSOM_Y - 0.03, C_TRANSOM_Y + 0.03, a, b));
  p.gilt.push(railZ(-0.065, 0.065, C_TRANSOM_Y + 0.03, C_TRANSOM_Y + 0.042, a, b));
  p.iron.push(railZ(-0.064, 0.064, C_H - 0.096, C_H - 0.046, a, b));
  p.iron.push(railZ(-0.084, 0.084, C_H - 0.046, C_H + 0.02, a, b));
  p.gilt.push(railZ(-0.070, 0.070, C_H + 0.02, C_H + 0.038, a, b));
  // Crystal-clear protective windbreak glass panes
  p.glassTint.push(glassPane(0, C_PLINTH + 0.018, C_TRANSOM_Y - 0.03, a, b));
  p.glassTint.push(glassPane(0, C_TRANSOM_Y + 0.042, C_H - 0.096, a, b));
  // Lower bay: centre bevelled iron mullion + delicate gilt inner glazing bead
  const zm = (a + b) / 2;
  p.iron.push(box(-0.022, 0.022, C_PLINTH + 0.018, C_TRANSOM_Y - 0.03, zm - 0.018, zm + 0.018));
  p.gilt.push(railZ(-0.012, 0.012, C_PLINTH + 0.056, C_PLINTH + 0.065, a + 0.04, b - 0.04));
  p.gilt.push(railZ(-0.012, 0.012, C_TRANSOM_Y - 0.068, C_TRANSOM_Y - 0.059, a + 0.04, b - 0.04));
  // Upper transom frieze: Beaux-Arts arched sub-lights + decorative gilt rosette bosses in spandrels
  const transCount = Math.max(2, Math.round((b - a) / 0.62));
  const subW = (b - a) / transCount;
  const archR = Math.min(subW * 0.48, 0.25);
  const archBaseY = C_H - 0.105 - archR;
  for (let i = 0; i < transCount; i++) {
    const mz0 = a + i * subW;
    const mzc = mz0 + subW / 2;
    if (i > 0) p.iron.push(box(-0.02, 0.02, C_TRANSOM_Y + 0.042, C_H - 0.096, mz0 - 0.016, mz0 + 0.016));
    // Semicircular iron arch ring crowning each transom sub-light
    p.iron.push(arcRibbonYZ(-0.02, 0.02, Math.max(C_TRANSOM_Y + 0.055, archBaseY), mzc, archR - 0.022, archR, 0, Math.PI, 14));
    // Smooth gilt ring accent centred inside the arched frieze light
    const ry = C_TRANSOM_Y + 0.18;
    p.gilt.push(arcRibbonYZ(-0.015, 0.015, ry, mzc, 0.045, 0.06, 0, Math.PI * 2, 16));
  }
}

function cSubSegment(p: GrandParts, s0: number, s1: number, skipStart: boolean, skipEnd: boolean, jambStart: boolean, jambEnd: boolean): void {
  const len = s1 - s0;
  if (len < 0.25) return;
  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i <= n; i++) {
    if ((i === 0 && skipStart) || (i === n && skipEnd)) continue;
    cPost(p, s0 + (len * i) / n, (i === 0 && jambStart) || (i === n && jambEnd));
  }
  for (let i = 0; i < n; i++) cBay(p, s0 + (len * i) / n, s0 + (len * (i + 1)) / n, i === 0 && skipStart, i === n - 1 && skipEnd);
}

function buildRunC(p: GrandParts, a: number, b: number, doors: readonly DoorSpec[]): void {
  let cursor = a;
  let prevJamb = false;
  const addFixedWithPierBays = (s0: number, s1: number, jStart: boolean, jEnd: boolean): void => {
    const centers = doors.length > 0 ? computeCPierCenters(s0, s1) : [];
    if (centers.length === 0) {
      cSubSegment(p, s0, s1, false, false, jStart, jEnd);
      return;
    }
    let cur = s0;
    centers.forEach((tc, idx) => {
      cSubSegment(p, cur, tc - EAST_PIER_HALF_Z, idx > 0, true, idx === 0 && jStart, false);
      // Clean 0.64 m gap left open for `@assets-east`'s sculpted `plat:east_timetable_pier`
      cur = tc + EAST_PIER_HALF_Z;
    });
    cSubSegment(p, cur, s1, true, false, false, jEnd);
  };

  for (const d of doors) {
    addFixedWithPierBays(cursor, d.z - d.half, prevJamb, true);
    p.verde.push(box(-0.078, 0.078, -0.02, 0.095, d.z - d.half, d.z + d.half));
    p.iron.push(box(-0.084, 0.084, 0.095, 0.112, d.z - d.half, d.z + d.half));
    cursor = d.z + d.half;
    prevJamb = true;
  }
  addFixedWithPierBays(cursor, b, prevJamb, false);
}

/** Public builder for any Restored Grandeur barrier run along +z (cross-platform buffer barriers pass `doors = []`). */
export function buildGrandRun(tier: BarrierTier, a: number, b: number, doors: readonly DoorSpec[], trackSide: 1 | -1, coolCurb = false): GrandParts {
  const p = emptyGrandParts();
  if (tier === 'F') {
    buildRunF(p, a, b, doors, trackSide);
    if (coolCurb && p.limestone.length) {
      p.limestoneFE.push(...p.limestone);
      p.limestone.length = 0;
    }
  } else if (tier === 'A') buildRunA(p, a, b, doors, trackSide);
  else buildRunC(p, a, b, doors);
  return p;
}

/** Sliding door leaf geometry matched to its platform tier (`F` 0.78 m, `A` 1.25 m, `C` 1.85 m). */
export interface GrandLeafParts {
  primary: THREE.BufferGeometry[];
  frame: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
  glass: THREE.BufferGeometry[];
}

export function buildGrandLeaf(tier: BarrierTier, halfOpen: number): GrandLeafParts {
  const hw = halfOpen / 2 - 0.004;
  const frame: THREE.BufferGeometry[] = [];
  const primary: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const th = 0.018;

  if (tier === 'F') {
    const y0 = 0.068;
    const h = F_H;
    const railY = F_RAIL_Y;
    frame.push(box(-th, th, y0, h, -hw, -hw + 0.036));
    frame.push(box(-th, th, y0, h, hw - 0.036, hw));
    frame.push(box(-th - 0.003, th + 0.003, railY, h - 0.006, -hw, hw));
    accent.push(box(-th - 0.002, th + 0.002, h - 0.006, h + 0.004, -hw, hw));
    frame.push(box(-th, th, y0, F_CURB - 0.02, -hw, hw));
    accent.push(box(-th - 0.002, th + 0.002, 0.17, 0.184, -hw + 0.036, hw - 0.036));
    accent.push(box(-th - 0.002, th + 0.002, F_CURB - 0.02, F_CURB, -hw, hw));
    const gy0 = F_CURB + 0.004;
    const gy1 = railY;
    const i0 = -hw + 0.036;
    const i1 = hw - 0.036;
    const lights = Math.max(1, Math.round((i1 - i0) / 0.95));
    const lw = (i1 - i0) / lights;
    for (let i = 0; i < lights; i++) {
      const a = i0 + i * lw;
      const b = a + lw;
      glass.push(glassPane(0, gy0, gy1, a, b));
      if (i > 0) frame.push(box(-th, th, y0, railY, a - 0.016, a + 0.016));
      accent.push(box(-0.012, 0.012, gy0 + 0.04, gy0 + 0.048, a + 0.04, b - 0.04));
      accent.push(box(-0.012, 0.012, gy1 - 0.048, gy1 - 0.04, a + 0.04, b - 0.04));
    }
    return { primary, frame, accent, glass };
  }

  if (tier === 'A') {
    const y0 = 0.12;
    const h = A_H;
    frame.push(box(-th, th, y0, A_RAIL_Y, -hw, -hw + 0.04));
    frame.push(box(-th, th, y0, A_RAIL_Y, hw - 0.04, hw));
    frame.push(box(-th, th, A_PLINTH - 0.02, A_PLINTH + 0.02, -hw, hw));
    frame.push(box(-th, th, y0, y0 + 0.024, -hw, hw));
    primary.push(box(-0.013, 0.013, y0 + 0.024, A_PLINTH - 0.02, -hw + 0.04, hw - 0.04));
    accent.push(box(-th - 0.004, th + 0.004, A_RAIL_Y, h - 0.012, -hw, hw));
    frame.push(box(-th - 0.002, th + 0.002, h - 0.012, h, -hw, hw));
    glass.push(glassPane(0, A_PLINTH + 0.02, A_RAIL_Y, -hw + 0.04, hw - 0.04));
    return { primary, frame, accent, glass };
  }

  // Tier C: tall 1.85 m verde-marble + fluted verdigris iron windbreak door leaf
  const y0 = 0.12;
  const h = C_H;
  frame.push(box(-th, th, y0, h, -hw, -hw + 0.044));
  frame.push(box(-th, th, y0, h, hw - 0.044, hw));
  frame.push(box(-th - 0.004, th + 0.004, h - 0.06, h + 0.02, -hw, hw));
  accent.push(box(-th - 0.003, th + 0.003, h + 0.02, h + 0.036, -hw, hw));
  frame.push(box(-th, th, C_TRANSOM_Y - 0.024, C_TRANSOM_Y + 0.024, -hw, hw));
  frame.push(box(-th, th, C_PLINTH - 0.025, C_PLINTH + 0.015, -hw, hw));
  frame.push(box(-th, th, y0, y0 + 0.032, -hw, hw));
  primary.push(box(-0.014, 0.014, y0 + 0.032, C_PLINTH - 0.025, -hw + 0.044, hw - 0.044));
  glass.push(glassPane(0, C_PLINTH + 0.015, C_TRANSOM_Y - 0.024, -hw + 0.044, hw - 0.044));
  glass.push(glassPane(0, C_TRANSOM_Y + 0.024, h - 0.06, -hw + 0.044, hw - 0.044));
  return { primary, frame, accent, glass };
}

/** World anchor coordinates matching `@assets-west`'s freestanding `plat:atrium_portal_arch` & chandelier boss. */
export function atriumChandelierAnchors(): { island: 'FW' | 'FE'; x: number; y: number; z: number }[] {
  const atrium = FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!;
  const z = FLAGSHIP.noseZ + atrium.offset;
  return [
    { island: 'FW', x: -FLAGSHIP_PORTAL_METRICS.atriumCenterAbsX, y: FLAGSHIP_PORTAL_METRICS.chandelierBossY, z },
    { island: 'FE', x: +FLAGSHIP_PORTAL_METRICS.atriumCenterAbsX, y: FLAGSHIP_PORTAL_METRICS.chandelierBossY, z },
  ];
}

// =================================================================================================
// Main-thread procedural PBR stone textures (calm mineral clouding + subtle roughness breakup)
// =================================================================================================
function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(u: number, v: number, p: number, seed: number): number {
  const x = u * p;
  const y = v * p;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const a = fx * fx * (3 - 2 * fx);
  const b = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % p) + p) % p;
  const x1 = (x0 + 1) % p;
  const y0 = ((yi % p) + p) % p;
  const y1 = (y0 + 1) % p;
  const n00 = hash2(x0, y0, seed);
  const n10 = hash2(x1, y0, seed);
  const n01 = hash2(x0, y1, seed);
  const n11 = hash2(x1, y1, seed);
  return n00 + (n10 - n00) * a + (n01 - n00) * b + (n00 - n10 - n01 + n11) * a * b;
}

export interface StoneTextureSet {
  map: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

export interface StonePixelPair {
  col: Uint8Array;
  rgh: Uint8Array;
  size: number;
}

export function stoneSetFromPixels(p: StonePixelPair): StoneTextureSet {
  const map = new THREE.DataTexture(p.col, p.size, p.size, THREE.RGBAFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(p.rgh, p.size, p.size, THREE.RGBAFormat);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.needsUpdate = true;
  return { map, roughnessMap };
}

/** Pure-math worker-safe pixel generator for calm antique deep verde-marble (512px). */
export function verdeMarblePixels(): StonePixelPair {
  const S = 512;
  const col = new Uint8Array(S * S * 4);
  const rgh = new Uint8Array(S * S * 4);
  const band = (t: number, w: number): number => {
    const d = Math.abs(t - Math.floor(t) - 0.5) / w;
    return d > 5 ? 0 : 1 / (1 + d * d) - 0.038;
  };
  const A = [19, 31, 26];
  const B = [31, 47, 40];
  const V = [52, 76, 65];
  const G = [132, 121, 96];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      const warp = (tileNoise(u, v, 3, 21) - 0.5) * 1.1 + (tileNoise(u, v, 7, 38) - 0.5) * 0.48 + (tileNoise(u, v, 17, 62) - 0.5) * 0.2;
      const cloud = Math.max(0, Math.min(1, 0.5 + (tileNoise(u, v, 5, 29) - 0.5) * 0.9 + (tileNoise(u, v, 13, 83) - 0.5) * 0.35));
      const grain = (tileNoise(u, v, 64, 91) - 0.5) * 0.08;
      const broad = Math.max(0, Math.min(1, band(2 * u + 3 * v + warp, 0.04 + 0.03 * tileNoise(u, v, 7, 11)) * 0.26));
      const hair = Math.max(0, Math.min(1, band(3 * v - 2 * u + warp * 1.2, 0.011) * Math.max(0, Math.min(1, tileNoise(u, v, 5, 44) * 1.8 - 0.72)) * 0.16));
      const idx = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) {
        let c = A[k]! + (B[k]! - A[k]!) * cloud;
        c += (V[k]! - c) * broad;
        c += (G[k]! - c) * hair;
        col[idx + k] = Math.round(Math.max(0, Math.min(255, c * (1 + grain))));
      }
      col[idx + 3] = 255;
      const rv = Math.round(Math.max(0, Math.min(255, (0.22 + (0.5 - cloud) * 0.08 - hair * 0.04 + grain * 0.5) * 255)));
      rgh[idx] = rgh[idx + 1] = rgh[idx + 2] = rv;
      rgh[idx + 3] = 255;
    }
  }
  return { col, rgh, size: S };
}

/** Calm antique deep verde-marble (512px) — subtle mineral clouds and quiet sage wisps, no neon lightning veins. */
export function makeVerdeMarbleTexture(): StoneTextureSet {
  return stoneSetFromPixels(verdeMarblePixels());
}

/** Pure-math worker-safe pixel generator for calm honed limestone / travertine (512px). */
export function honedLimestonePixels(baseHex: number, altHex: number, baseRoughness: number): StonePixelPair {
  const S = 512;
  const col = new Uint8Array(S * S * 4);
  const rgh = new Uint8Array(S * S * 4);
  const A = [(baseHex >> 16) & 255, (baseHex >> 8) & 255, baseHex & 255];
  const B = [(altHex >> 16) & 255, (altHex >> 8) & 255, altHex & 255];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      const bed = Math.max(0, Math.min(1, 0.5 + (tileNoise(u, v * 0.45, 4, 13) - 0.5) * 0.72 + (tileNoise(u, v, 9, 31) - 0.5) * 0.34));
      const fleck = (tileNoise(u, v, 64, 57) - 0.5) * 0.065 + (tileNoise(u, v, 32, 79) - 0.5) * 0.045;
      const idx = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) {
        const c = (A[k]! + (B[k]! - A[k]!) * bed) * (1 + fleck);
        col[idx + k] = Math.round(Math.max(0, Math.min(255, c)));
      }
      col[idx + 3] = 255;
      const rv = Math.round(Math.max(0, Math.min(255, (baseRoughness + (bed - 0.5) * 0.14 + fleck * 0.35) * 255)));
      rgh[idx] = rgh[idx + 1] = rgh[idx + 2] = rv;
      rgh[idx + 3] = 255;
    }
  }
  return { col, rgh, size: S };
}

/** Calm honed limestone / travertine (512px) — soft sedimentary bedding & micro-grain, zero dark cracks or zebra streaks. */
export function makeHonedLimestoneTexture(baseHex: number, altHex: number, baseRoughness: number): StoneTextureSet {
  return stoneSetFromPixels(honedLimestonePixels(baseHex, altHex, baseRoughness));
}

/** Worker farm jobs for Restored Grandeur barrier stones (cached in IndexedDB across visits). */
export const BARRIER_STONE_JOBS = {
  'hall/barrierFW': () => honedLimestonePixels(0xeae0cc, 0xdccfba, 0.56),
  'hall/barrierFE': () => honedLimestonePixels(0xc8c4bc, 0xb5b1a8, 0.50),
  'hall/barrierA': () => honedLimestonePixels(0xf2e8d4, 0xe4d7be, 0.34),
  'hall/barrierVerde': () => verdeMarblePixels(),
};
