import * as THREE from 'three';
import type { MaterialLibrary } from '../../core/types';
import {
  FLAGSHIP,
  FLAGSHIP_EXTERIOR,
  FLAGSHIP_GLAZING,
  FLAGSHIP_SECTION_IDS,
  RAIL,
  SUN_DIRECTION,
  flagshipLength,
  flagshipOpenings,
  flagshipSectionLocal,
  type FlagshipSectionId,
  type Opening,
  type Vec3,
} from '../../layout';
import type { Region } from '../../player/regions';
import type { LampKind } from '../bake/bakeLight';
import { halfProfile } from '../exterior/profile';
import { DOWN, Parts, UP, extrude, roundedRect, frameFace, uniqSorted, vadd, vavg, vnorm, vscale, type Acc, type V2, type V3 } from './kit';
import { interiorMaterials, type InteriorMatName, type InteriorMaterials } from './materials';

/**
 * Flagship interior section framework (Phase 3 Task 1, spec §6.3-6.5). Every section's interior is built in the train's
 * local frame (the exterior model's frame: x across, y above the rail top, z from the nose), so it rides with the train;
 * navigation regions are train-local too and are mapped to the world through the docked pose (`flagshipDockedOffset`).
 *
 * The shell: an inner skin 0.2 m inside the body (vertical to the Deck-1 waist, then the tumblehome), deck slabs
 * (0.3 m) per `FLAGSHIP.sections[i].decks` with holes for voids and stair wells (`SectionPlan`), plaster ceilings with
 * cove recesses, walnut wainscot (raised vertical-grain panels on horizontal-grain rails) and a plaster frieze, brass
 * picture rail and walnut skirting, every `flagshipOpenings()` flank opening framed and lined, roof glass as splayed
 * light wells, the Dome as a lined opening, a glazed screen behind the Bow's glass nose and a closed Stern end.
 *
 * Section joints are invisible from inside: each section's shell runs to the middle of the 0.6 m joint; the walls,
 * floors, ceilings, coves, skirting and rails meet the neighbour's exactly there (no caps), and the panel rhythm is
 * symmetric about the joint. Deck-2 walls use the two-deck profile at every joint: a tower's walls taper to it over
 * its last 2.8 m next to a lower section (the exterior lofts its flank across the same joint).
 */

// ------------------------------------------------------------------------------------------------ constants
const N = FLAGSHIP.sections.length;
const E = FLAGSHIP_EXTERIOR;
export const IX = {
  /** Inner skin inset from the body (m). */
  wallInset: (FLAGSHIP.bodyWidth - FLAGSHIP.interiorWidth) / 2,
  /** Interior parts never come closer to the skin than this (window / door liners, glazing). */
  linerInset: 0.15,
  slab: 0.3,
  /** Floor tops and ceilings per deck (above the rail). */
  floor: [FLAGSHIP.deckFloorAboveRail[0], FLAGSHIP.deckFloorAboveRail[1], FLAGSHIP.deckFloorAboveRail[2]] as const,
  ceil: [
    FLAGSHIP.deckFloorAboveRail[0] + FLAGSHIP.clearCeiling,
    FLAGSHIP.deckFloorAboveRail[1] + FLAGSHIP.clearCeiling,
    FLAGSHIP.deckFloorAboveRail[2] + FLAGSHIP.clearCeiling,
  ] as const,
  /** Walnut dado height above a wall band's floor (chair rail); warm plaster above. */
  datum: 1.1,
  /** Tower walls taper to the two-deck profile over this distance from an end next to a lower section. */
  taper: 2.8,
  /** Window / door architrave width and projection. */
  frameW: 0.045,
  frameD: 0.014,
  /** Ceiling cove recess: width, depth (up) and gap to the wall. */
  coveW: 0.3,
  coveUp: 0.12,
  coveGap: 0.12,
  /** Bow: the interior ends at a glazed screen this far behind the prow hand-over. */
  bowScreenZ: E.prowZone + 0.2,
  sternEndZ: flagshipLength() - E.sternTerraceInset - E.prowZone - 0.2,
} as const;

/** Index of a section along the train. */
export const sectionIndex = (id: FlagshipSectionId): number => FLAGSHIP_SECTION_IDS.indexOf(id);

/** Docked pose: the train's local frame -> world (track F is straight: a pure translation, rail top at RAIL.topY). */
export const flagshipDockedOffset = (): Vec3 => [0, RAIL.topY, FLAGSHIP.noseZ];

// ------------------------------------------------------------------------------------------------ profile
/** Body half-width at y for a deck profile, from a fine lookup table (the analytic profile bisects; this is hot). */
const envTable = new Map<2 | 3, Float64Array>();
const ENV_Y0 = E.waistY;
const ENV_STEP = 0.0025;
function envHalf(decks: 2 | 3, y: number): number {
  if (y <= ENV_Y0) return E.halfWidth;
  let t = envTable.get(decks);
  if (!t) {
    const h = halfProfile(decks);
    const n = Math.ceil((h.roofY - ENV_Y0) / ENV_STEP) + 1;
    t = new Float64Array(n + 1);
    for (let k = 0; k <= n; k++) t[k] = h.halfWidthAt(Math.min(h.roofY - 1e-9, ENV_Y0 + k * ENV_STEP));
    envTable.set(decks, t);
  }
  const f = (y - ENV_Y0) / ENV_STEP;
  const k = Math.min(t.length - 2, Math.floor(f));
  const a = f - k;
  return t[k]! + (t[k + 1]! - t[k]!) * a;
}

/** The exterior body's half-width at (y, z) (train-local), joints included (the narrower neighbour governs). */
export function bodyHalfWidth(y: number, z: number): number {
  for (let i = 0; i < N; i++) {
    const { z0, z1 } = flagshipSectionLocal(FLAGSHIP.sections[i]!.id);
    if (z >= z0 - 1e-9 && z <= z1 + 1e-9) return envHalf(FLAGSHIP.sections[i]!.decks, y);
    if (i < N - 1 && z > z1 && z < z1 + FLAGSHIP.jointLength) {
      return Math.min(envHalf(FLAGSHIP.sections[i]!.decks, y), envHalf(FLAGSHIP.sections[i + 1]!.decks, y));
    }
  }
  return envHalf(2, y);
}

const SEC_Z: readonly [number, number][] = FLAGSHIP.sections.map((sec) => {
  const { z0, z1 } = flagshipSectionLocal(sec.id);
  return [z0, z1];
});

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * Inner-skin half-width of section i at (y, z): body - 0.2. Two-deck sections and every Deck-1/2 wall at a joint use
 * the two-deck profile; tower walls taper to it over IX.taper next to a lower neighbour; Deck 3 is pure tower.
 */
/** Taper weight (0 = pure tower profile) of tower section i at z. */
function taperAt(i: number, z: number): number {
  const [z0, z1] = SEC_Z[i]!;
  let s = 0;
  if (i > 0 && FLAGSHIP.sections[i - 1]!.decks === 2) s = Math.max(s, smooth(1 - (z - z0) / IX.taper));
  if (i < N - 1 && FLAGSHIP.sections[i + 1]!.decks === 2) s = Math.max(s, smooth(1 - (z1 - z) / IX.taper));
  return s;
}

export function innerHalfWidth(i: number, y: number, z: number): number {
  const decks = FLAGSHIP.sections[i]!.decks;
  const w2 = envHalf(2, y) - IX.wallInset;
  if (decks === 2 || y <= E.waistY) return w2;
  const wT = envHalf(3, y) - IX.wallInset;
  const s = taperAt(i, z);
  if (s === 0) return wT;
  // the target: the two-deck profile up to the Deck-2 ceiling, the tower profile shifted in by the same step above
  // it (continuous through every height, so a void's wall never kinks sideways at a deck line)
  const yc = IX.ceil[1];
  const target = y <= yc ? w2 : wT - (envHalf(3, yc) - envHalf(2, yc));
  return wT + (target - wT) * s;
}

// ------------------------------------------------------------------------------------------------ plan
export interface Rect2 {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export interface FloorZone {
  x0: number;
  x1: number;
  mat: InteriorMatName;
}

/** What a section's shell encloses: its z extent, deck-3 zone, slab holes (voids, stair wells) and floor finishes. */
export interface SectionPlan {
  id: FlagshipSectionId;
  i: number;
  decks: 2 | 3;
  /** Interior z extent (train-local): to mid-joint, or the Bow screen / Stern end wall. */
  za: number;
  zb: number;
  /** Deck-3 extent (towers): 0.2 m inside an exterior tower end wall next to a lower section. */
  za3: number;
  zb3: number;
  /** Holes in the slab carrying deck 2 / deck 3 (the ceiling below is open there). */
  holes: { 2: Rect2[]; 3: Rect2[] };
  /** Floor finishes per deck, across x (default: one zone). */
  floors: { 1: FloorZone[]; 2: FloorZone[]; 3: FloorZone[] };
  /** Roof-glass light well: bottom x range in the top ceiling (default: centred under the glass). */
  wellBottom?: [number, number];
  /** Stern end-wall bands (decks) built by a section module instead (e.g. with a door). */
  endWallSkip?: (1 | 2 | 3)[];
  /** Strips where a section module joins its own slab to a hole's edge (no edge face there). */
  edgeGaps?: { 2?: Rect2[]; 3?: Rect2[] };
  /** Parts of the Deck-1 ceiling a section module builds itself (the slab above stays). */
  soffitGaps?: Rect2[];
  /** Deck-1 floor cut-outs (sunken pits); a section module builds what goes down into them. */
  pits?: Rect2[];
  /** The Dome's lining and ceiling edge are built by a section module (sections/lounge/dome.ts). */
  domeByModule?: boolean;
  /** Parts of the top ceiling a section module builds itself. */
  topCeilingGaps?: Rect2[];
  /** z of cross walls a section module builds at void ends: wall runs stop there without caps. */
  crossWallZ?: number[];
  /**
   * The Bow's amphitheatre, from the interior's start to z1: the module builds the floors, the nose lining and the
   * joinery itself; the shell gives plain flank walls (walnut to `walnutTo`), window frames and a flat ceiling.
   */
  amphi?: { z1: number; walnutTo: number };
}

const PRIVATE: ReadonlySet<FlagshipSectionId> = new Set(['grandSuites1', 'grandSuites2', 'suites1', 'suites2']);

/** Default plan: the section's own voids (spec §6.3) and floors (travertine public, wool in suite decks 2-3). */
export function defaultPlan(id: FlagshipSectionId): SectionPlan {
  const i = sectionIndex(id);
  const sec = FLAGSHIP.sections[i]!;
  const { z0, z1 } = flagshipSectionLocal(id);
  const half = FLAGSHIP.jointLength / 2;
  const za = i === 0 ? IX.bowScreenZ : z0 - half;
  const zb = i === N - 1 ? IX.sternEndZ : z1 + half;
  const tower = sec.decks === 3;
  const lowerBefore = tower && i > 0 && FLAGSHIP.sections[i - 1]!.decks === 2;
  const lowerAfter = tower && i < N - 1 && FLAGSHIP.sections[i + 1]!.decks === 2;
  const za3 = !tower ? 0 : lowerBefore ? z0 + IX.wallInset : za;
  const zb3 = !tower ? 0 : lowerAfter ? z1 - IX.wallInset : zb;
  const full = (zz0: number, zz1: number): Rect2 => ({ x0: -3, x1: 3, z0: zz0, z1: zz1 });
  const holes: SectionPlan['holes'] = { 2: [], 3: [] };
  // voids open just before the first opening frame, so every window / curtain lies in one wall band
  const vz0 = z0 + 0.85;
  const vz1 = z1 - 0.85;
  if (id === 'grove' || id === 'atrium') {
    holes[2].push(full(vz0, vz1));
    holes[3].push(full(vz0, vz1));
  } else if (id === 'library' || id === 'dining1') {
    holes[2].push(full(vz0, vz1));
  } else if (id === 'bow') {
    const zBulk = E.bowRoomDepth;
    holes[2].push(full(za, zBulk));
    holes[3].push(full(za, zBulk));
  }
  const pub: InteriorMatName = 'flagshipTravertine';
  const upper: InteriorMatName = PRIVATE.has(id) ? 'wool' : pub;
  return {
    id,
    i,
    decks: sec.decks,
    za,
    zb,
    za3,
    zb3,
    holes,
    floors: { 1: [{ x0: -3, x1: 3, mat: pub }], 2: [{ x0: -3, x1: 3, mat: upper }], 3: [{ x0: -3, x1: 3, mat: upper }] },
  };
}

/** Rect minus rects, as disjoint rects (grid decomposition, merged along x then z). */
export function rectDiff(base: Rect2, holes: readonly Rect2[]): Rect2[] {
  const hs = holes
    .map((h) => ({ x0: Math.max(base.x0, h.x0), x1: Math.min(base.x1, h.x1), z0: Math.max(base.z0, h.z0), z1: Math.min(base.z1, h.z1) }))
    .filter((h) => h.x1 - h.x0 > 1e-6 && h.z1 - h.z0 > 1e-6);
  if (hs.length === 0) return [base];
  const xs = uniqSorted([base.x0, base.x1, ...hs.flatMap((h) => [h.x0, h.x1])]);
  const zs = uniqSorted([base.z0, base.z1, ...hs.flatMap((h) => [h.z0, h.z1])]);
  const rows: { z0: number; z1: number; spans: [number, number][] }[] = [];
  for (let j = 0; j + 1 < zs.length; j++) {
    const zc = (zs[j]! + zs[j + 1]!) / 2;
    const spans: [number, number][] = [];
    for (let k = 0; k + 1 < xs.length; k++) {
      const xc = (xs[k]! + xs[k + 1]!) / 2;
      if (hs.some((h) => xc > h.x0 && xc < h.x1 && zc > h.z0 && zc < h.z1)) continue;
      const last = spans[spans.length - 1];
      if (last && Math.abs(last[1] - xs[k]!) < 1e-9) last[1] = xs[k + 1]!;
      else spans.push([xs[k]!, xs[k + 1]!]);
    }
    const prev = rows[rows.length - 1];
    const same = prev && prev.spans.length === spans.length && prev.spans.every((s, q) => Math.abs(s[0] - spans[q]![0]) < 1e-9 && Math.abs(s[1] - spans[q]![1]) < 1e-9);
    if (same) prev.z1 = zs[j + 1]!;
    else rows.push({ z0: zs[j]!, z1: zs[j + 1]!, spans });
  }
  return rows.flatMap((r) => r.spans.map(([x0, x1]) => ({ x0, x1, z0: r.z0, z1: r.z1 })));
}

// ------------------------------------------------------------------------------------------------ results
export interface BakeAnchors {
  /** Lamp / sconce positions (train-local). */
  lamps: V3[];
  /** Light shape and relative level per lamp index (lamps.ts addLamp); absent = a bare bulb. */
  lampInfo?: Record<number, { kind: LampKind; gain: number }>;
  /** Cove-light segments inside ceiling recesses and light wells. */
  cove: [V3, V3][];
  /** Relative level per cove index (default 1). */
  coveGain?: Record<number, number>;
  /** Scripted assets placed in the section, with their final transforms. */
  assets: { name: string; position: V3; yaw: number; scale: number }[];
  /** Sun-share multiplier for the bake (glass-roofed sections > 1 so golden patches read). */
  sunBoost: number;
  sunDirection: Vec3;
}

export interface SectionBuild {
  id: FlagshipSectionId;
  group: THREE.Group;
  /** Train-local walkable regions (y above the rail); navigation maps them through the docked pose. */
  regions: Region[];
  anchors: BakeAnchors;
  meshes: THREE.Mesh[];
}

/** An interior opening as cut (train-local; y clipped to its wall band). */
export interface CutOpening {
  source: Opening;
  side: 'west' | 'east' | 'roof' | 'end';
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

/** Shell builder state shared with the section modules (promenade, rooms) that add to the same parts. */
export interface ShellContext {
  plan: SectionPlan;
  parts: Parts;
  mats: InteriorMaterials;
  anchors: BakeAnchors;
  cuts: CutOpening[];
  /** Inner-skin half-width of this section at (y, z). */
  w(y: number, z: number): number;
  /** Top ceiling height at z. */
  top(z: number): number;
  /** Is slab k (1: under deck 2, 2: under deck 3) present at (x, z)? */
  slabAt(k: 1 | 2, x: number, z: number): boolean;
}

// ------------------------------------------------------------------------------------------------ the shell
const TILE_V = (mats: InteriorMaterials, m: InteriorMatName): number => mats.tile(m);

/** Rows that follow the tumblehome (every 0.2 m above the waist) between ya and yb, plus `must`. */
function curveRows(ya: number, yb: number, must: readonly number[] = []): number[] {
  const out = [ya, yb, ...must.filter((y) => y > ya && y < yb)];
  if (yb > E.waistY) for (let y = Math.max(ya, E.waistY); y < yb; y += 0.2) if (y > ya) out.push(y);
  return uniqSorted(out, 1e-4);
}

/**
 * Build the shell of one section into `parts` (Partial: no regions yet). `plan` defaults to the section's own voids.
 * Returns the context for further building.
 */
export function shellInto(parts: Parts, plan: SectionPlan, mats: InteriorMaterials): ShellContext {
  const i = plan.i;
  const id = plan.id;
  const tower = plan.decks === 3;
  const F = IX.floor;
  const Cl = IX.ceil;
  const w = (y: number, z: number): number => innerHalfWidth(i, y, z);
  const inDeck3 = (z: number): boolean => tower && z > plan.za3 - 1e-9 && z < plan.zb3 + 1e-9;
  const top = (z: number): number => (inDeck3(z) ? Cl[2] : Cl[1]);
  const inHole = (rs: readonly Rect2[], x: number, z: number): boolean => rs.some((h) => x > h.x0 - 1e-9 && x < h.x1 + 1e-9 && z > h.z0 - 1e-9 && z < h.z1 + 1e-9);
  const inAmphi = (z: number): boolean => !!plan.amphi && z < plan.amphi.z1;
  const slabAt = (k: 1 | 2, x: number, z: number): boolean => {
    if (k === 1) return !(plan.decks >= 2 && inHole(plan.holes[2], x, z)) && z >= plan.za - 1e-9 && z <= plan.zb + 1e-9;
    return inDeck3(z) && !inHole(plan.holes[3], x, z);
  };
  const anchors: BakeAnchors = { lamps: [], cove: [], assets: [], sunBoost: 1, sunDirection: SUN_DIRECTION };
  const cuts: CutOpening[] = [];
  const ctx: ShellContext = { plan, parts, mats, anchors, cuts, w, top, slabAt };

  const wallWal = parts.get('walls', 'flagshipWalnut', 'lightmap');
  const wallPla = parts.get('wallsPlaster', 'flagshipPlaster', 'lightmap');
  const ceiling = parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const slabEdge = parts.get('slabEdge', 'flagshipPlaster', 'lightmap');
  const panels = parts.get('panels', 'flagshipWalnut', 'lightmap');
  const trim = parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = parts.get('brass', 'brass', 'vertex');
  const bronze = parts.get('bronze', 'bronze', 'vertex');
  const liner = parts.get('liner', 'flagshipPlaster', 'lightmap'); // light reveals: only the 45 mm architrave reads as walnut
  const glass = parts.get('glazing', 'glassInterior', 'vertex');
  const tWal = TILE_V(mats, 'flagshipWalnut');
  const tPla = TILE_V(mats, 'flagshipPlaster');

  // ---------------------------------------------------------------- wall mapping
  /** Point on the inner skin of side s (+1 east, -1 west), `off` metres toward the room (along x). */
  const W = (s: number, z: number, y: number, off = 0): V3 => [s * (w(y, z) - off), y, z];
  /** Inward normal of the skin at (y, z). */
  const Nw = (s: number, z: number, y: number): V3 => {
    const e = 0.002;
    // one-sided at the Deck-2 ceiling line (a tower's taper stops there; Deck 3 above is pure tower)
    const cut = Math.abs(y - Cl[1]) < e + 1e-9;
    const dy = cut ? (y <= Cl[1] ? (w(y, z) - w(y - e, z)) / e : (w(y + e, z) - w(y, z)) / e) : (w(y + e, z) - w(y - e, z)) / (2 * e);
    const dz = (w(y, z + e) - w(y, z - e)) / (2 * e);
    return vnorm([-s, dy, dz]);
  };
  // Arc length up the untapered skin, tabulated (arcY is called per UV vertex; integrating from the waist each time
  // dominated the build). Tapered tower ends integrate as before.
  const ARC_H = 0.05;
  const arcTable: number[] = [E.waistY];
  const zMid = (SEC_Z[i]![0] + SEC_Z[i]![1]) / 2;
  const arcPlain = (y: number): number => {
    const f = (y - E.waistY) / ARC_H;
    const k = Math.floor(f);
    while (arcTable.length <= k + 1) {
      const j = arcTable.length - 1;
      const m = E.waistY + (j + 0.5) * ARC_H;
      const d = (w(m + 1e-3, zMid) - w(m - 1e-3, zMid)) / 2e-3;
      arcTable.push(arcTable[j]! + Math.sqrt(1 + d * d) * ARC_H);
    }
    return arcTable[k]! + (arcTable[k + 1]! - arcTable[k]!) * (f - k);
  };
  const arcY = (y: number, z: number, s: number): number => {
    // arc length along the wall from y 0 (analytic enough for UVs)
    if (y <= E.waistY) return y;
    if (!tower || taperAt(i, z) === 0) return arcPlain(y);
    let acc = E.waistY;
    const n = Math.max(1, Math.ceil((y - E.waistY) / 0.05));
    const h = (y - E.waistY) / n;
    for (let k = 0; k < n; k++) {
      const m = E.waistY + (k + 0.5) * h;
      const d = (w(m + 1e-3, z) - w(m - 1e-3, z)) / 2e-3;
      acc += Math.sqrt(1 + d * d) * h;
    }
    void s;
    return acc;
  };
  /** One wall quad (z0..z1 x y0..y1) on side s at offset `off`; `grain`: 'h' along z, 'v' up the wall. */
  const wallQuad = (acc: Acc, tile: number, grain: 'h' | 'v', s: number, z0: number, z1: number, y0: number, y1: number, off = 0, outward = false): void => {
    const pts: V3[] = [W(s, z0, y0, off), W(s, z1, y0, off), W(s, z1, y1, off), W(s, z0, y1, off)];
    const ns = [Nw(s, z0, y0), Nw(s, z1, y0), Nw(s, z1, y1), Nw(s, z0, y1)].map((n) => (outward ? vscale(n, -1) : n));
    const uv = (z: number, y: number): V2 => (grain === 'v' ? [arcY(y, z, s) / tile, z / tile] : [z / tile, arcY(y, z, s) / tile]);
    acc.uvPoly(pts, [uv(z0, y0), uv(z1, y0), uv(z1, y1), uv(z0, y1)], vavg(ns), ns);
  };

  /** Wall bands (visible y ranges) on side s at z. */
  const bandsAt = (s: number, z: number): [number, number][] => {
    const xw = s * 2.79;
    const out: [number, number][] = [];
    let yb: number = F[0];
    if (slabAt(1, xw, z)) {
      out.push([yb, Cl[0]]);
      yb = F[1];
    }
    if (inDeck3(z) && slabAt(2, xw, z)) {
      out.push([yb, Cl[1]]);
      yb = F[2];
    }
    out.push([yb, top(z)]);
    return out;
  };
  // ---------------------------------------------------------------- openings (flank) per side
  interface Op {
    o: Opening;
    s: 1 | -1;
    z0: number;
    z1: number;
    y0: number;
    y1: number;
    door: boolean;
    r: number;
    /** Frame outer rect (wall hole). */
    fz0: number;
    fz1: number;
    fy0: number;
    fy1: number;
  }
  const fw = IX.frameW;
  const ops: Op[] = [];
  for (const o of flagshipOpenings(id)) {
    if (o.side !== 'west' && o.side !== 'east') continue;
    const s = o.side === 'east' ? 1 : -1;
    const door = o.kind === 'door';
    // clip to the wall band it sits in: a frame width + 3 cm clear of the slab / ceiling above
    const yMid = door ? o.y0 + 0.5 : (o.y0 + o.y1) / 2;
    let bandTop = Infinity;
    for (let t = 0; t <= 8; t++) {
      const band = bandsAt(s, o.z0 - fw + ((o.z1 - o.z0 + 2 * fw) * t) / 8).find(([a, b]) => yMid > a && yMid < b);
      bandTop = Math.min(bandTop, band ? band[1] : -Infinity);
    }
    if (!Number.isFinite(bandTop)) continue;
    let y1 = Math.min(o.y1, bandTop - fw - 0.03);
    const inset = door ? 0.01 : 0;
    const z0 = o.z0 + inset;
    const z1 = o.z1 - inset;
    const y0 = o.y0;
    y1 -= inset;
    ops.push({ o, s, z0, z1, y0, y1, door, r: o.r, fz0: z0 - fw, fz1: z1 + fw, fy0: door ? y0 : y0 - fw, fy1: y1 + fw });
    cuts.push({ source: o, side: o.side, z0, z1, y0, y1 });
    // a two-storey portal crossed by a deck: its upper panes light the deck above through their own opening
    if (door && o.y1 - y1 > 1.5) {
      const u0 = F[1] + 0.2;
      const u1 = o.y1 - inset;
      ops.push({ o, s, z0, z1, y0: u0, y1: u1, door: false, r: 0.12, fz0: z0 - fw, fz1: z1 + fw, fy0: u0 - fw, fy1: u1 + fw });
      cuts.push({ source: o, side: o.side, z0, z1, y0: u0, y1: u1 });
    }
  }

  // ---------------------------------------------------------------- walls
  /** z breakpoints shared by walls, rails and skirting on side s. */
  const taperCols = (): number[] => {
    if (!tower) return [];
    const { z0, z1 } = flagshipSectionLocal(id);
    const out: number[] = [];
    const lowerBefore = i > 0 && FLAGSHIP.sections[i - 1]!.decks === 2;
    const lowerAfter = i < N - 1 && FLAGSHIP.sections[i + 1]!.decks === 2;
    for (let k = 0; k <= 14; k++) {
      if (lowerBefore) out.push(z0 - 0.3 + ((IX.taper + 0.3) * k) / 14);
      if (lowerAfter) out.push(z1 + 0.3 - ((IX.taper + 0.3) * k) / 14);
    }
    return out;
  };
  const tcols = taperCols().filter((z) => z > plan.za && z < plan.zb);
  const holeZ = (s: number): number[] =>
    [...plan.holes[2], ...plan.holes[3]].filter((h) => (s > 0 ? h.x1 > 2.5 : h.x0 < -2.5)).flatMap((h) => [h.z0, h.z1]);
  for (const s of [-1, 1] as const) {
    const sideOps = ops.filter((p) => p.s === s);
    const cols = uniqSorted([plan.za, plan.zb, ...(tower ? [plan.za3, plan.zb3] : []), ...tcols, ...holeZ(s), ...sideOps.flatMap((p) => [p.fz0, p.fz1])].filter((z) => z >= plan.za - 1e-9 && z <= plan.zb + 1e-9));
    for (let c = 0; c + 1 < cols.length; c++) {
      const z0 = cols[c]!;
      const z1 = cols[c + 1]!;
      if (z1 - z0 < 1e-5) continue;
      const zc = (z0 + z1) / 2;
      for (const [yb, yt] of bandsAt(s, zc)) {
        const datum = inAmphi(zc) ? plan.amphi!.walnutTo : yb + IX.datum;
        const rows = curveRows(yb, yt, [datum, ...sideOps.flatMap((p) => [p.fy0, p.fy1])]);
        for (let r = 0; r + 1 < rows.length; r++) {
          const y0 = rows[r]!;
          const y1 = rows[r + 1]!;
          const yc = (y0 + y1) / 2;
          if (sideOps.some((p) => zc > p.fz0 && zc < p.fz1 && yc > p.fy0 && yc < p.fy1)) continue;
          const wal = yc < datum;
          wallQuad(wal ? wallWal : wallPla, wal ? tWal : tPla, 'h', s, z0, z1, y0, y1);
        }
      }
    }

    // ---- raised panels in the walnut zone: each wall stretch between openings divided into ~0.95 m columns
    const PANEL_D = 0.018;
    const PANEL_C = 0.007;
    const panel = (z0: number, z1: number, y0: number, y1: number): void => {
      if (z1 - z0 < 0.22 || y1 - y0 < 0.18) return;
      // a chamfered frustum on the wall: base rect (off 0) -> front rect (off PANEL_D, inset PANEL_C); rows follow the
      // curve with the same parameter on the base and front outlines (no overlaps)
      const nr = Math.max(1, curveRows(y0, y1).length - 1);
      const yAt = (t: number, front: boolean): number => (front ? y0 + PANEL_C + (y1 - y0 - 2 * PANEL_C) * t : y0 + (y1 - y0) * t);
      const fz0 = z0 + PANEL_C;
      const fz1 = z1 - PANEL_C;
      const n0 = Nw(s, (z0 + z1) / 2, (y0 + y1) / 2);
      for (let r = 0; r < nr; r++) {
        const ta = r / nr;
        const tb = (r + 1) / nr;
        wallQuad(panels, tWal, 'v', s, fz0, fz1, yAt(ta, true), yAt(tb, true), PANEL_D);
        for (const [zb0, zf, dz] of [[z0, fz0, -1], [z1, fz1, 1]] as const) {
          panels.poly([W(s, zb0, yAt(ta, false), 0), W(s, zb0, yAt(tb, false), 0), W(s, zf, yAt(tb, true), PANEL_D), W(s, zf, yAt(ta, true), PANEL_D)], vadd(n0, [0, 0, dz]));
        }
      }
      panels.poly([W(s, z0, y0, 0), W(s, z1, y0, 0), W(s, fz1, y0 + PANEL_C, PANEL_D), W(s, fz0, y0 + PANEL_C, PANEL_D)], vadd(n0, DOWN));
      panels.poly([W(s, z0, y1, 0), W(s, z1, y1, 0), W(s, fz1, y1 - PANEL_C, PANEL_D), W(s, fz0, y1 - PANEL_C, PANEL_D)], vadd(n0, UP));
    };
    // stretches: per wall band (by z), between opening frames and the section ends
    const stretchCols = uniqSorted([plan.za, plan.zb, ...(tower ? [plan.za3, plan.zb3] : []), ...holeZ(s), ...sideOps.flatMap((p) => [p.fz0, p.fz1])].filter((z) => z >= plan.za - 1e-9 && z <= plan.zb + 1e-9));
    for (let c = 0; c + 1 < stretchCols.length; c++) {
      const sa = stretchCols[c]!;
      const sb = stretchCols[c + 1]!;
      if (sb - sa < 0.3) continue;
      const zc = (sa + sb) / 2;
      if (inAmphi(zc)) continue;
      const inOp = sideOps.filter((p) => zc > p.fz0 && zc < p.fz1);
      const jointA = Math.abs(sa - plan.za) < 1e-9 && i > 0;
      const jointB = Math.abs(sb - plan.zb) < 1e-9 && i < N - 1;
      const n = Math.max(1, Math.round((sb - sa) / 0.95));
      const pitch = (sb - sa) / n;
      for (const [yb, yt] of bandsAt(s, zc)) {
        const bandOps = inOp.filter((p) => p.fy1 > yb && p.fy0 < yt);
        const lo = yb + 0.2;
        const hi = Math.min(yb + IX.datum, yt) - 0.1;
        for (let k = 0; k < n; k++) {
          // a joint end gets half a gap so the rhythm is symmetric about the joint
          const g = 0.05;
          const pz0 = sa + k * pitch + (k === 0 && jointA ? g / 2 : g);
          const pz1 = sa + (k + 1) * pitch - (k === n - 1 && jointB ? g / 2 : g);
          // free vertical intervals of [lo, hi] outside every opening frame (+6 cm)
          let free: [number, number][] = [[lo, hi]];
          for (const p of bandOps) {
            const c0 = p.fy0 - 0.06;
            const c1 = p.fy1 + 0.06;
            free = free.flatMap(([f0, f1]): [number, number][] => (c1 <= f0 || c0 >= f1 ? [[f0, f1]] : [...(c0 > f0 ? [[f0, c0] as [number, number]] : []), ...(c1 < f1 ? [[c1, f1] as [number, number]] : [])]));
          }
          for (const [f0, f1] of free) panel(pz0, pz1, f0, f1);
        }
      }
    }
  }

  // ---------------------------------------------------------------- opening frames, liners, glazing
  /** Segments per rounded window corner. */
  const ARC = 10;
  for (const p of ops) {
    const s = p.s;
    const out = IX.wallInset - IX.linerInset; // liner reaches this far outboard of the inner skin
    const fd = p.door ? 0.032 : IX.frameD; // door architraves stand proud of the skirting
    const rr = Math.min(p.r, (p.z1 - p.z0) / 2 - 0.01, (p.y1 - p.y0) / 2 - 0.01);
    // frame face (proud by frameD) between the outer rect and the inner rounded rect
    const mapF = (z: number, y: number): V3 => W(s, z, y, fd);
    const nIn = (q: V3): V3 => Nw(s, q[2], q[1]);
    if (!p.door) frameFace(trim, mapF, [p.fz0, p.fz1, p.fy0, p.fy1], [p.z0, p.z1, p.y0, p.y1], rr, nIn, ARC);
    else {
      // architrave: top band + two jambs to the floor, top corners rounded
      const top2 = p.y1;
      const yS = top2 - rr;
      trim.poly([mapF(p.z0 + rr, top2), mapF(p.z1 - rr, top2), mapF(p.z1 - rr, p.fy1), mapF(p.z0 + rr, p.fy1)], nIn(mapF((p.z0 + p.z1) / 2, top2)));
      for (const [zo, zi] of [[p.fz0, p.z0], [p.z1, p.fz1]] as const) {
        const ys = curveRows(p.y0, yS);
        for (let r = 0; r + 1 < ys.length; r++) trim.poly([mapF(zo, ys[r]!), mapF(zi, ys[r]!), mapF(zi, ys[r + 1]!), mapF(zo, ys[r + 1]!)], nIn(mapF(zo, ys[r]!)));
      }
      // top corners: fans from the outer corners
      for (const [cz, ou, a0] of [[p.z0 + rr, p.fz0, Math.PI / 2], [p.z1 - rr, p.fz1, 0]] as const) {
        const arc: V2[] = [];
        for (let k = 0; k <= 4; k++) {
          const a = a0 + (k / 4) * (Math.PI / 2);
          arc.push([cz + rr * Math.cos(a), yS + rr * Math.sin(a)]);
        }
        for (let k = 0; k < 4; k++) trim.poly([mapF(ou, p.fy1), mapF(arc[k]![0], arc[k]![1]), mapF(arc[k + 1]![0], arc[k + 1]![1])], nIn(mapF(ou, p.fy1)));
        for (const e of [arc[0]!, arc[4]!]) {
          if (Math.abs(e[1] - yS) < 1e-9) trim.poly([mapF(ou, p.fy1), mapF(ou, yS), mapF(e[0], e[1])], nIn(mapF(ou, yS)));
          else trim.poly([mapF(ou, p.fy1), mapF(e[0], e[1]), mapF(e[0], p.fy1)], nIn(mapF(ou, p.fy1)));
        }
      }
    }
    // frame outer returns (wall -> frame face), on the outer rect
    const ret = (za: number, ya: number, zb: number, yb: number, hint: V3): void => {
      const rows = Math.abs(ya - yb) > 1e-9 ? curveRows(Math.min(ya, yb), Math.max(ya, yb)) : [ya];
      if (rows.length === 1) trim.poly([W(s, za, ya, 0), W(s, zb, yb, 0), W(s, zb, yb, fd), W(s, za, ya, fd)], hint);
      else for (let r = 0; r + 1 < rows.length; r++) trim.poly([W(s, za, rows[r]!, 0), W(s, za, rows[r + 1]!, 0), W(s, za, rows[r + 1]!, fd), W(s, za, rows[r]!, fd)], hint);
    };
    const nc = Nw(s, (p.z0 + p.z1) / 2, (p.y0 + p.y1) / 2);
    ret(p.fz0, p.fy0, p.fz0, p.fy1, vavg([nc, [0, 0, -1], [0, 0, -1]]));
    ret(p.fz1, p.fy0, p.fz1, p.fy1, vavg([nc, [0, 0, 1], [0, 0, 1]]));
    ret(p.fz0, p.fy1, p.fz1, p.fy1, vavg([nc, UP, UP]));
    if (!p.door) ret(p.fz0, p.fy0, p.fz1, p.fy0, vavg([nc, DOWN, DOWN]));
    // liner: from the frame face's inner edge out to 0.15 m inside the skin (doors: 0.16, behind the exterior jambs)
    const outOff = p.door ? -(IX.wallInset - 0.16) : -out;
    const path: V2[] = p.door
      ? (() => {
          const rrp = roundedRect(p.z0, p.z1, p.y0 - 1, p.y1, rr, 4).filter(([, y]) => y > p.y0 - 0.5);
          return [[p.z1, p.y0], ...rrp.filter(([z]) => z > (p.z0 + p.z1) / 2).sort((a, b) => a[1] - b[1]), ...rrp.filter(([z]) => z <= (p.z0 + p.z1) / 2).sort((a, b) => b[1] - a[1]), [p.z0, p.y0]] as V2[];
        })()
      : roundedRect(p.z0, p.z1, p.y0, p.y1, rr, ARC);
    const closed = !p.door;
    const segs = closed ? path.length : path.length - 1;
    const cz = (p.z0 + p.z1) / 2;
    const cy = (p.y0 + p.y1) / 2;
    // facing of each segment into the opening, and per-corner normals: smooth round the arcs, crisp at real corners
    const segN = (k: number): V2 => {
      const a = path[k]!;
      const b = path[(k + 1) % path.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n: V2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      return n[0] * (cz - (a[0] + b[0]) / 2) + n[1] * (cy - (a[1] + b[1]) / 2) < 0 ? [-n[0], -n[1]] : n;
    };
    const cornerN = (k: number, j: number): V3 => {
      const n = segN(k);
      if (!closed && (j < 0 || j >= segs)) return [0, n[1], n[0]];
      const m = segN((j + path.length) % path.length);
      return n[0] * m[0] + n[1] * m[1] > 0.94 ? vnorm([0, n[1] + m[1], n[0] + m[0]]) : [0, n[1], n[0]];
    };
    let run = 0;
    for (let k = 0; k < segs; k++) {
      const a = path[k]!;
      const b = path[(k + 1) % path.length]!;
      const na = cornerN(k, k - 1), nb = cornerN(k, k + 1);
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // split long straight runs so the liner follows the curved wall
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
      for (let t = 0; t < steps; t++) {
        const pa: V2 = [a[0] + ((b[0] - a[0]) * t) / steps, a[1] + ((b[1] - a[1]) * t) / steps];
        const pb: V2 = [a[0] + ((b[0] - a[0]) * (t + 1)) / steps, a[1] + ((b[1] - a[1]) * (t + 1)) / steps];
        const mid: V2 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
        const hint: V3 = [0, cy - mid[1], cz - mid[0]];
        const n0 = vnorm(vadd(vscale(na, 1 - t / steps), vscale(nb, t / steps))), n1 = vnorm(vadd(vscale(na, 1 - (t + 1) / steps), vscale(nb, (t + 1) / steps)));
        const u0 = (run + (segLen * t) / steps) / tPla, u1 = (run + (segLen * (t + 1)) / steps) / tPla;
        const v1 = (fd - outOff) / tPla;
        liner.uvPoly([W(s, pa[0], pa[1], fd), W(s, pb[0], pb[1], fd), W(s, pb[0], pb[1], outOff), W(s, pa[0], pa[1], outOff)], [[u0, 0], [u1, 0], [u1, v1], [u0, v1]], hint, [n0, n1, n1, n0]);
      }
      run += segLen;
    }
    if (p.door) {
      // threshold: the floor runs out to the exterior sill
      const fl = parts.get('floor1', 'flagshipTravertine', 'lightmap');
      const yF = p.y0;
      fl.poly([W(s, p.z0, yF, 0), W(s, p.z1, yF, 0), W(s, p.z1, yF, outOff), W(s, p.z0, yF, outOff)], UP);
      continue;
    }
    // no inner pane: the exterior glazing is the one pane (seen from inside, its frame is this liner)
  }

  // ---------------------------------------------------------------- floors, slabs, ceilings
  const zoneRect = (k: 1 | 2): Rect2 => (k === 1 ? { x0: -3, x1: 3, z0: plan.za, z1: plan.zb } : { x0: -3, x1: 3, z0: plan.za3, z1: plan.zb3 });
  const holesOf = (k: 1 | 2): Rect2[] => (k === 1 ? plan.holes[2] : plan.holes[3]);
  const clipW = (r: Rect2, y: number): Rect2 => {
    // clip x to the wall at height y (walls are z-invariant except in tapers; use the narrowest over the rect)
    let ww = Infinity;
    for (let t = 0; t <= 8; t++) ww = Math.min(ww, w(y, r.z0 + ((r.z1 - r.z0) * t) / 8));
    return { ...r, x0: Math.max(r.x0, -ww), x1: Math.min(r.x1, ww) };
  };
  /** Horizontal rect at y with the wall clip following the taper (split along z where the wall moves). */
  const hRect = (acc: Acc, r: Rect2, y: number, up: boolean): void => {
    const zs = uniqSorted([r.z0, r.z1, ...tcols.filter((z) => z > r.z0 && z < r.z1)]);
    for (let k = 0; k + 1 < zs.length; k++) {
      const za = zs[k]!;
      const zb = zs[k + 1]!;
      const xa0 = Math.max(r.x0, -w(y, za));
      const xa1 = Math.min(r.x1, w(y, za));
      const xb0 = Math.max(r.x0, -w(y, zb));
      const xb1 = Math.min(r.x1, w(y, zb));
      if (xa1 - xa0 < 1e-6 && xb1 - xb0 < 1e-6) continue;
      acc.poly([[xa0, y, za], [xa1, y, za], [xb1, y, zb], [xb0, y, zb]], up ? UP : DOWN);
    }
  };
  const floorPart = (d: 1 | 2 | 3, mat: InteriorMatName): Acc => parts.get(`floor${d}${mat === 'flagshipTravertine' ? '' : `-${mat}`}`, mat, 'lightmap');
  // deck 1
  for (const fz of plan.floors[1]) for (const r of rectDiff({ x0: fz.x0, x1: fz.x1, z0: plan.amphi?.z1 ?? plan.za, z1: plan.zb }, plan.pits ?? [])) hRect(floorPart(1, fz.mat), r, F[0], true);
  // slabs
  for (const k of [1, 2] as const) {
    if (k === 2 && !tower) continue;
    const zr = zoneRect(k);
    if (zr.z1 - zr.z0 < 1e-6) continue;
    const solid = rectDiff(zr, holesOf(k));
    const yTop = F[k];
    // floor top, split by finish zones
    for (const r of solid) {
      for (const fz of plan.floors[(k + 1) as 2 | 3]) {
        const x0 = Math.max(r.x0, fz.x0);
        const x1 = Math.min(r.x1, fz.x1);
        if (x1 - x0 > 1e-6) hRect(floorPart((k + 1) as 2 | 3, fz.mat), { ...r, x0, x1 }, yTop, true);
      }
    }
    // slab edges round each hole (where the neighbour is slab, not a wall)
    for (const h of holesOf(k)) {
      const hc = clipW({ x0: Math.max(h.x0, zr.x0), x1: Math.min(h.x1, zr.x1), z0: Math.max(h.z0, zr.z0), z1: Math.min(h.z1, zr.z1) }, Cl[k - 1]!);
      const yb: number = Cl[k - 1]!;
      // only where the other side is slab: subtract neighbouring holes from each edge
      const others = [...holesOf(k).filter((o) => o !== h), ...(plan.edgeGaps?.[(k + 1) as 2 | 3] ?? [])];
      const freeIv = (lo: number, hi: number, covered: (o: Rect2) => [number, number] | null): [number, number][] => {
        let iv: [number, number][] = [[lo, hi]];
        for (const o of others) {
          const c = covered(o);
          if (!c) continue;
          iv = iv.flatMap(([p, q]): [number, number][] => (c[1] <= p || c[0] >= q ? [[p, q]] : [...(c[0] > p ? [[p, c[0]] as [number, number]] : []), ...(c[1] < q ? [[c[1], q] as [number, number]] : [])]));
        }
        return iv.filter(([p, q]) => q - p > 1e-6);
      };
      for (const [x, dir] of [[hc.x0, 1], [hc.x1, -1]] as const) {
        if (dir > 0 ? !(hc.x0 > -w(yb, hc.z0) + 1e-3) : !(hc.x1 < w(yb, hc.z0) - 1e-3)) continue;
        const beyond = x - dir * 1e-4;
        for (const [z0, z1] of freeIv(hc.z0, hc.z1, (o) => (beyond > o.x0 && beyond < o.x1 ? [o.z0, o.z1] : null)))
          slabEdge.poly([[x, yb, z0], [x, yb, z1], [x, yTop, z1], [x, yTop, z0]], [dir, 0, 0]);
      }
      const xr = (y: number, z: number): [number, number] => [Math.max(h.x0, -w(y, z)), Math.min(h.x1, w(y, z))];
      for (const [z, dir, ok] of [[hc.z0, 1, hc.z0 > zr.z0 + 1e-6], [hc.z1, -1, hc.z1 < zr.z1 - 1e-6]] as const) {
        if (!ok) continue;
        const beyond = z - dir * 1e-4;
        const [b0, b1] = xr(yb, z);
        const [t0, t1] = xr(yTop, z);
        for (const [p0, p1] of freeIv(Math.min(b0, t0), Math.max(b1, t1), (o) => (beyond > o.z0 && beyond < o.z1 ? [o.x0, o.x1] : null))) {
          const cl = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
          slabEdge.poly([[cl(p0, b0, b1), yb, z], [cl(p1, b0, b1), yb, z], [cl(p1, t0, t1), yTop, z], [cl(p0, t0, t1), yTop, z]], [0, 0, dir]);
        }
      }
    }
  }

  // ceilings: under each slab (C_k) where present; the top ceiling everywhere else
  interface CeilPiece {
    y: number;
    region: Rect2;
    holes: Rect2[];
    /** Ceiling-plane openings (light wells, dome) - lined separately. */
    wells: Rect2[];
  }
  const pieces: CeilPiece[] = [];
  const roofOps = flagshipOpenings(id).filter((o) => o.side === 'roof');
  const wellsTop: { o: Opening; bottom: Rect2; topHalf: number; yTop: number }[] = [];
  for (const o of roofOps) {
    if (o.kind === 'dome') continue;
    const glassHalf = o.y0 > 0 ? (plan.decks === 3 ? FLAGSHIP_GLAZING.glassRoofHalf : FLAGSHIP_GLAZING.promenadeHalf) : 0;
    const th = glassHalf - 0.06;
    const roofY = plan.decks === 3 ? E.roofAboveRail.tower : E.roofAboveRail.twoDeck;
    const Rc = E.crownRadius;
    const yTop = roofY - (Rc - Math.sqrt(Rc * Rc - th * th)) - IX.linerInset - 0.01;
    const [bx0, bx1] = plan.wellBottom ?? [-(th + 0.25), th + 0.25];
    wellsTop.push({ o, bottom: { x0: bx0, x1: bx1, z0: o.z0 + 0.06, z1: o.z1 - 0.06 }, topHalf: th, yTop });
  }
  const dome = roofOps.find((o) => o.kind === 'dome');
  const domeRect: Rect2 | null = dome ? { x0: -FLAGSHIP_GLAZING.domeHalf + 0.15, x1: FLAGSHIP_GLAZING.domeHalf - 0.15, z0: dome.z0 + 0.15, z1: dome.z1 - 0.15 } : null;
  const topWells = [...wellsTop.map((wt) => wt.bottom), ...(domeRect ? [domeRect] : [])];
  // C1 under slab 1
  pieces.push({ y: Cl[0], region: zoneRect(1), holes: [...holesOf(1), ...(plan.soffitGaps ?? [])], wells: [] });
  if (tower) {
    // C2: under slab 2 inside the deck-3 zone, and the top ceiling outside it
    pieces.push({ y: Cl[1], region: { x0: -3, x1: 3, z0: plan.za, z1: plan.zb }, holes: [...holesOf(2).map((h) => ({ ...h, z0: Math.max(h.z0, plan.za3), z1: Math.min(h.z1, plan.zb3) }))], wells: [] });
    pieces.push({ y: Cl[2], region: zoneRect(2), holes: plan.topCeilingGaps ?? [], wells: topWells });
  } else {
    pieces.push({ y: Cl[1], region: zoneRect(1), holes: [], wells: topWells });
  }
  for (const pc of pieces) {
    if (pc.region.z1 - pc.region.z0 < 1e-6) continue;
    const y = pc.y;
    const yR = y + IX.coveUp;
    const blocked = [...pc.holes, ...pc.wells].map((h) => ({ x0: h.x0, x1: h.x1, z0: Math.max(h.z0, pc.region.z0), z1: Math.min(h.z1, pc.region.z1) })).filter((h) => h.z1 - h.z0 > 1e-6);
    // coves stop 0.3 m short of a hole or well (their end face stays inside solid ceiling)
    const near = blocked.map((h) => ({ ...h, z0: h.z0 - 0.3, z1: h.z1 + 0.3 }));
    // ... and short of a piece end that is a wall (Bow screen, Stern, deck-3 end walls); joints run straight through
    const jointZ = (z: number): boolean => (Math.abs(z - plan.za) < 1e-9 && i > 0) || (Math.abs(z - plan.zb) < 1e-9 && i < N - 1);
    if (plan.amphi) near.push({ x0: -3, x1: 3, z0: plan.za - 1, z1: plan.amphi.z1 + 0.3 });
    if (!jointZ(pc.region.z0)) near.push({ x0: -3, x1: 3, z0: pc.region.z0 - 1, z1: pc.region.z0 + 0.3 });
    if (!jointZ(pc.region.z1)) near.push({ x0: -3, x1: 3, z0: pc.region.z1 - 0.3, z1: pc.region.z1 + 1 });
    const zs = uniqSorted([pc.region.z0, pc.region.z1, ...tcols, ...blocked.flatMap((h) => [h.z0, h.z1]), ...near.flatMap((h) => [h.z0, h.z1])].filter((z) => z >= pc.region.z0 - 1e-9 && z <= pc.region.z1 + 1e-9));
    /** Cove outer / inner |x| at z (follows the wall; stays under the skin line at the recess top). */
    const coveX = (z: number): [number, number] => {
      const xo = Math.min(w(y, z) - IX.coveGap, w(yR + 0.01, z) - 0.03);
      return [xo, xo - IX.coveW];
    };
    const coveOn: boolean[][] = [[], []]; // per side (0 west, 1 east), per interval
    for (let k = 0; k + 1 < zs.length; k++) {
      const za = zs[k]!;
      const zb = zs[k + 1]!;
      const zc = (za + zb) / 2;
      const act = blocked.filter((h) => zc > h.z0 && zc < h.z1);
      const [xoA, xiA] = coveX(za);
      const [xoB, xiB] = coveX(zb);
      const wA = w(y, za);
      const wB = w(y, zb);
      // per side: is the cove strip free of blocked rects here?
      const actNear = near.filter((h) => zc > h.z0 && zc < h.z1);
      const on = [-1, 1].map((s) => !actNear.some((h) => (s > 0 ? h.x1 > Math.min(xiA, xiB) - 0.02 : h.x0 < -Math.min(xiA, xiB) + 0.02)) && zb - za > 1e-6);
      coveOn[0]!.push(on[0]!);
      coveOn[1]!.push(on[1]!);
      // x stations at both ends (west wall .. east wall), skipping the strips that are recessed
      type St = [number, number];
      const stations: St[] = [];
      stations.push([-wA, -wB]);
      if (on[0]) stations.push([-xoA, -xoB], [-xiA, -xiB]);
      const mids = uniqSorted(act.flatMap((h) => [h.x0, h.x1]));
      for (const m of mids) stations.push([m, m]);
      if (on[1]) stations.push([xiA, xiB], [xoA, xoB]);
      stations.push([wA, wB]);
      const st = stations.filter(([a2, b2]) => a2 >= -wA - 1e-9 && a2 <= wA + 1e-9 && b2 >= -wB - 1e-9 && b2 <= wB + 1e-9).sort((p, q) => p[0] + p[1] - (q[0] + q[1]));
      for (let q = 0; q + 1 < st.length; q++) {
        const [a0, b0] = st[q]!;
        const [a1, b1] = st[q + 1]!;
        if (a1 - a0 < 1e-6 && b1 - b0 < 1e-6) continue;
        const xm = (a0 + a1 + b0 + b1) / 4;
        if (act.some((h) => xm > h.x0 && xm < h.x1)) continue; // hole / well
        if (on[0] && xm < -Math.min(xiA, xiB) && xm > -Math.max(xoA, xoB)) continue; // west recess
        if (on[1] && xm > Math.min(xiA, xiB) && xm < Math.max(xoA, xoB)) continue; // east recess
        ceiling.poly([[a0, y, za], [a1, y, za], [b1, y, zb], [b0, y, zb]], DOWN);
      }
      // recesses: top and two sides, a brass lip on the room-side edge
      for (const s of [-1, 1] as const) {
        if (!on[s > 0 ? 1 : 0]) continue;
        const oA = s * xoA, oB = s * xoB, iA = s * xiA, iB = s * xiB;
        ceiling.poly([[iA, yR, za], [oA, yR, za], [oB, yR, zb], [iB, yR, zb]], DOWN);
        ceiling.poly([[oA, y, za], [oB, y, zb], [oB, yR, zb], [oA, yR, za]], [-s, 0, 0]);
        ceiling.poly([[iA, y, za], [iB, y, zb], [iB, yR, zb], [iA, yR, za]], [s, 0, 0]);
        const lA = iA - s * 0.012, lB = iB - s * 0.012;
        brass.poly([[lA, y - 0.012, za], [iA, y - 0.012, za], [iB, y - 0.012, zb], [lB, y - 0.012, zb]], DOWN);
        brass.poly([[lA, y - 0.012, za], [lB, y - 0.012, zb], [lB, y, zb], [lA, y, za]], [-s, 0, 0]);
        brass.poly([[iA, y - 0.012, za], [iB, y - 0.012, zb], [iB, y, zb], [iA, y, za]], [s, 0, 0]);
      }
    }
    // recess end faces where a cove run starts / stops (never at a joint)
    const nI = zs.length - 1;
    for (const s of [-1, 1] as const) {
      const ons = coveOn[s > 0 ? 1 : 0]!;
      for (let k = 0; k <= nI; k++) {
        const prev = k > 0 ? ons[k - 1]! : false;
        const next = k < nI ? ons[k]! : false;
        if (prev === next) continue;
        const z = zs[k]!;
        const atJoint = (Math.abs(z - plan.za) < 1e-9 && i > 0) || (Math.abs(z - plan.zb) < 1e-9 && i < N - 1);
        if (atJoint) continue;
        const [xo, xi] = coveX(z);
        const dir = next ? 1 : -1;
        ceiling.poly([[s * xi, y, z], [s * xo, y, z], [s * xo, yR, z], [s * xi, yR, z]], [0, 0, dir]);
        // brass lip end
        brass.poly([[s * xi - s * 0.012, y - 0.012, z], [s * xi, y - 0.012, z], [s * xi, y, z], [s * xi - s * 0.012, y, z]], [0, 0, -dir]);
      }
      // cove light anchors per continuous run
      let runStart: number | null = null;
      for (let k = 0; k <= nI; k++) {
        const on = k < nI ? ons[k]! : false;
        if (on && runStart === null) runStart = zs[k]!;
        if (!on && runStart !== null) {
          const zE = zs[k]!;
          const [xo, xi] = coveX((runStart + zE) / 2);
          anchors.cove.push([[(s * (xo + xi)) / 2, y + IX.coveUp / 2, runStart + 0.1], [(s * (xo + xi)) / 2, y + IX.coveUp / 2, zE - 0.1]]);
          runStart = null;
        }
      }
    }
  }

  // light wells under the roof glass: splayed plaster sides from the ceiling to the inner glazing, brass glazing bars
  for (const wt of wellsTop) {
    const yB = tower ? Cl[2] : Cl[1];
    const b = wt.bottom;
    const t: Rect2 = { x0: -wt.topHalf, x1: wt.topHalf, z0: wt.o.z0 + 0.12, z1: wt.o.z1 - 0.12 };
    const center: V3 = [(b.x0 + b.x1 + t.x0 + t.x1) / 4, (yB + wt.yTop) / 2, (b.z0 + b.z1) / 2];
    const splay = (pts: V3[]): void => ceiling.poly(pts, vscale(vavg(pts).map((v, k) => center[k]! - v) as V3, 1));
    splay([[b.x0, yB, b.z0], [b.x0, yB, b.z1], [t.x0, wt.yTop, t.z1], [t.x0, wt.yTop, t.z0]]);
    splay([[b.x1, yB, b.z0], [b.x1, yB, b.z1], [t.x1, wt.yTop, t.z1], [t.x1, wt.yTop, t.z0]]);
    splay([[b.x0, yB, b.z0], [b.x1, yB, b.z0], [t.x1, wt.yTop, t.z0], [t.x0, wt.yTop, t.z0]]);
    splay([[b.x0, yB, b.z1], [b.x1, yB, b.z1], [t.x1, wt.yTop, t.z1], [t.x0, wt.yTop, t.z1]]);
    glass.poly([[t.x0, wt.yTop, t.z0], [t.x1, wt.yTop, t.z0], [t.x1, wt.yTop, t.z1], [t.x0, wt.yTop, t.z1]], DOWN);
    const nb = Math.max(1, Math.round((t.z1 - t.z0) / 1.4));
    for (let k = 1; k < nb; k++) {
      const zb = t.z0 + ((t.z1 - t.z0) * k) / nb;
      // glazing bar under the glass (top face rests on it)
      const y0 = wt.yTop - 0.035;
      brass.poly([[t.x0, y0, zb - 0.02], [t.x1, y0, zb - 0.02], [t.x1, y0, zb + 0.02], [t.x0, y0, zb + 0.02]], DOWN);
      brass.poly([[t.x0, y0, zb - 0.02], [t.x1, y0, zb - 0.02], [t.x1, wt.yTop - 0.001, zb - 0.02], [t.x0, wt.yTop - 0.001, zb - 0.02]], [0, 0, -1]);
      brass.poly([[t.x0, y0, zb + 0.02], [t.x1, y0, zb + 0.02], [t.x1, wt.yTop - 0.001, zb + 0.02], [t.x0, wt.yTop - 0.001, zb + 0.02]], [0, 0, 1]);
    }
    // cove light along both long edges of the well (hidden in the splay)
    for (const x of [b.x0, b.x1]) {
      (anchors.coveGain ??= {})[anchors.cove.length] = 0.45;
      anchors.cove.push([[x * 0.92, yB + 0.08, b.z0 + 0.2], [x * 0.92, yB + 0.08, b.z1 - 0.2]]);
    }
    anchors.sunBoost = 1.6;
    cuts.push({ source: wt.o, side: 'roof', z0: t.z0, z1: t.z1, y0: wt.yTop, y1: wt.yTop });
  }
  // the Dome: a stadium-shaped lining from the ceiling up toward the bubble's base
  if (dome && domeRect) {
    const yB = Cl[1];
    const half = (domeRect.x1 - domeRect.x0) / 2;
    const Rc = E.crownRadius;
    const yT = E.roofAboveRail.twoDeck - (Rc - Math.sqrt(Rc * Rc - half * half)) - IX.linerInset - 0.02;
    const pts = roundedRect(domeRect.z0, domeRect.z1, domeRect.x0, domeRect.x1, half, 10);
    if (!plan.domeByModule) for (let k = 0; k < pts.length; k++) {
      const a = pts[k]!;
      const b = pts[(k + 1) % pts.length]!;
      const mid: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ceiling.poly([[a[1], yB, a[0]], [b[1], yB, b[0]], [b[1], yT, b[0]], [a[1], yT, a[0]]], [-mid[1], 0, (domeRect.z0 + domeRect.z1) / 2 - mid[0]]);
    }
    anchors.sunBoost = 1.6;
    cuts.push({ source: dome, side: 'roof', z0: domeRect.z0, z1: domeRect.z1, y0: yT, y1: yT });
  }

  // ---------------------------------------------------------------- skirting and picture rail
  const SK: V2[] = [[0, 0], [0.024, 0], [0.024, 0.1], [0.017, 0.114], [0.017, 0.13], [0.009, 0.14], [0, 0.14]];
  /** A profile run along z on side s at base height y0 (profile u = off the wall, v = up), split at the taper columns. */
  const run = (acc: Acc, prof: V2[], s: number, y0: number, z0: number, z1: number, capA: boolean, capB: boolean, dropBottom = true): void => {
    const zs = uniqSorted([z0, z1, ...tcols.filter((z) => z > z0 && z < z1)]);
    for (let k = 0; k + 1 < zs.length; k++) {
      const za = zs[k]!;
      const zb = zs[k + 1]!;
      const firstCap = k === 0 && capA;
      const lastCap = k + 2 === zs.length && capB;
      extrude(
        acc,
        prof,
        (u, v, t) => {
          const f = (t - za) / (zb - za || 1);
          const ww = w(y0 + v, za) + (w(y0 + v, zb) - w(y0 + v, za)) * f;
          return [s * (ww - u), y0 + v, t];
        },
        za,
        zb,
        (c, n) => {
          if (n[0] * s > 0.5 && Math.abs(Math.abs(c[0]) - w(c[1], c[2])) < 0.004) return false; // against the wall
          if (dropBottom && n[1] < -0.5) return false; // on the floor
          if (n[2] < -0.5 && Math.abs(c[2] - za) < 1e-6) return firstCap;
          if (n[2] > 0.5 && Math.abs(c[2] - zb) < 1e-6) return lastCap;
          return true;
        },
      );
    }
  };
  const RAIL_P: V2[] = [[0, 0], [0.012, 0], [0.016, 0.006], [0.016, 0.02], [0.012, 0.026], [0, 0.026]];
  /** Merge sorted contiguous intervals. */
  const mergeIv = (ivs: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const [a2, b2] of ivs) {
      const last = out[out.length - 1];
      if (last && Math.abs(last[1] - a2) < 1e-9) last[1] = b2;
      else out.push([a2, b2]);
    }
    return out;
  };
  /** Caps are dropped where a run butts a wall (section end, Bow screen, Stern, a deck-3 end wall) or a joint. */
  const frameEdges = ops.flatMap((p) => [p.fz0, p.fz1]);
  const capAt = (z: number, deck3: boolean): boolean => {
    if (Math.abs(z - plan.za) < 1e-9 || Math.abs(z - plan.zb) < 1e-9) return false;
    if (frameEdges.some((f) => Math.abs(f - z) < 1e-9)) return false; // butts an architrave (deeper than the run)
    if (plan.crossWallZ?.some((c) => Math.abs(c - z) < 1e-9)) return false; // butts a cross wall
    if (deck3 && (Math.abs(z - plan.za3) < 1e-9 || Math.abs(z - plan.zb3) < 1e-9)) return false;
    return true;
  };
  for (const s of [-1, 1] as const) {
    const sideOps = ops.filter((p) => p.s === s);
    // skirting: per deck floor touching this wall, minus door openings
    for (const d of [1, 2, 3] as const) {
      if (d > plan.decks) continue;
      const y0: number = F[d - 1]!;
      const zr = d === 3 ? { z0: plan.za3, z1: plan.zb3 } : { z0: plan.za, z1: plan.zb };
      const xw = s * 2.79;
      const present = (z: number): boolean => (d === 1 ? !inAmphi(z) : slabAt((d - 1) as 1 | 2, xw, z));
      const breaks = uniqSorted([zr.z0, zr.z1, ...holeZ(s), ...(tower ? [plan.za3, plan.zb3] : []), ...sideOps.filter((p) => p.door).flatMap((p) => [p.fz0, p.fz1])].filter((z) => z >= zr.z0 - 1e-9 && z <= zr.z1 + 1e-9));
      const ivs: [number, number][] = [];
      for (let k = 0; k + 1 < breaks.length; k++) {
        const zc = (breaks[k]! + breaks[k + 1]!) / 2;
        if (!present(zc)) continue;
        if (sideOps.some((p) => p.door && zc > p.fz0 && zc < p.fz1 && p.y0 < y0 + 0.5)) continue;
        ivs.push([breaks[k]!, breaks[k + 1]!]);
      }
      for (const [a2, b2] of mergeIv(ivs)) run(trim, SK, s, y0, a2, b2, capAt(a2, d === 3), capAt(b2, d === 3));
    }
    // picture rail at each band's datum, broken where an opening's frame crosses it
    const railBreaks = uniqSorted([plan.za, plan.zb, ...(tower ? [plan.za3, plan.zb3] : []), ...tcols, ...holeZ(s), ...sideOps.flatMap((p) => [p.fz0, p.fz1])].filter((z) => z >= plan.za - 1e-9 && z <= plan.zb + 1e-9));
    const byDatum = new Map<number, [number, number][]>();
    for (let k = 0; k + 1 < railBreaks.length; k++) {
      const a2 = railBreaks[k]!;
      const b2 = railBreaks[k + 1]!;
      if (b2 - a2 < 1e-6) continue;
      const zc = (a2 + b2) / 2;
      if (inAmphi(zc)) continue;
      for (const [yb, yt] of bandsAt(s, zc)) {
        const yd = Math.round((yb + IX.datum) * 1e6) / 1e6;
        if (yd > yt - 0.05) continue;
        if (sideOps.some((p) => zc > p.fz0 && zc < p.fz1 && p.fy1 > yd - 0.01 && p.fy0 < yd + 0.04)) continue;
        (byDatum.get(yd) ?? byDatum.set(yd, []).get(yd)!).push([a2, b2]);
      }
    }
    for (const [yd, ivs] of byDatum) for (const [a2, b2] of mergeIv(ivs)) run(brass, RAIL_P, s, yd, a2, b2, capAt(a2, yd > F[2]), capAt(b2, yd > F[2]), false);
  }

  // ---------------------------------------------------------------- end walls
  /** A planar wall across the section at z (facing dir), from y0 to y1, inside the skin; walnut below `datum`. */
  const endWall = (z: number, dir: 1 | -1, y0: number, y1: number, datum: number): void => {
    const rows = curveRows(y0, y1, [datum]);
    for (let r = 0; r + 1 < rows.length; r++) {
      const ya = rows[r]!;
      const yb = rows[r + 1]!;
      const wal = (ya + yb) / 2 < datum;
      const acc = wal ? wallWal : wallPla;
      const tile = wal ? tWal : tPla;
      const pts: V3[] = [[-w(ya, z), ya, z], [w(ya, z), ya, z], [w(yb, z), yb, z], [-w(yb, z), yb, z]];
      acc.uvPoly(pts, pts.map((p) => (wal ? [p[1] / tile, p[0] / tile] : [p[0] / tile, p[1] / tile]) as V2), [0, 0, dir]);
    }
  };
  if (tower) {
    // deck-3 end walls 0.2 m inside an exterior tower end next to a lower section
    for (const [z, dir, isEnd] of [[plan.za3, 1, Math.abs(plan.za3 - plan.za) > 1e-6], [plan.zb3, -1, Math.abs(plan.zb3 - plan.zb) > 1e-6]] as const) {
      if (!isEnd) continue;
      // where slab 2 just inside the end is a hole, the wall drops to the deck-2 ceiling
      const zIn = z + dir * 0.01;
      const xs = uniqSorted([-3, 3, ...holesOf(2).flatMap((h) => [h.x0, h.x1])]);
      let open = false;
      for (let k = 0; k + 1 < xs.length; k++) if (!slabAt(2, (xs[k]! + xs[k + 1]!) / 2, zIn)) open = true;
      endWall(z, dir, open ? Cl[1] : F[2], Cl[2], F[2] + IX.datum);
    }
  }
  if (i === N - 1) {
    // the Stern: closed end wall per deck band (the drawing room comes later)
    for (let d = 0; d < plan.decks; d++) if (!plan.endWallSkip?.includes((d + 1) as 1 | 2 | 3)) endWall(plan.zb, -1, F[d]!, IX.ceil[d]!, F[d]! + IX.datum);
  }
  if (i === 0 && !plan.amphi) {
    // the Bow: a glazed screen behind the glass nose (bronze frame and mullions at the deck lines)
    const z = plan.za;
    const yT = top(z + 0.01);
    const rows = curveRows(F[0], yT, [Cl[0], F[1], Cl[1], F[2]]);
    const slabRows: [number, number][] = [];
    for (let k = 1; k <= 2; k++) {
      if (k === 2 && !tower) continue;
      const present = slabAt(k as 1 | 2, 0, z + 0.01);
      if (present) slabRows.push([Cl[k - 1]!, F[k]!]);
    }
    for (let r = 0; r + 1 < rows.length; r++) {
      const ya = rows[r]!;
      const yb = rows[r + 1]!;
      const ym = (ya + yb) / 2;
      const inSlab = slabRows.some(([a, b]) => ym > a && ym < b);
      const pts: V3[] = [[-w(ya, z), ya, z], [w(ya, z), ya, z], [w(yb, z), yb, z], [-w(yb, z), yb, z]];
      if (inSlab) bronze.poly(pts, [0, 0, 1]);
      else glass.poly(pts, [0, 0, 1]);
    }
    // vertical bronze mullions every ~1.4 m, standing 3 cm in front of the glass
    for (const xm of [-1.4, 0, 1.4]) {
      const ys = curveRows(F[0], yT);
      for (let r = 0; r + 1 < ys.length; r++) {
        const ya = ys[r]!;
        const yb = ys[r + 1]!;
        if (Math.abs(xm) > w(yb, z) - 0.1) continue;
        bronze.poly([[xm - 0.02, ya, z + 0.03], [xm + 0.02, ya, z + 0.03], [xm + 0.02, yb, z + 0.03], [xm - 0.02, yb, z + 0.03]], [0, 0, 1]);
        bronze.poly([[xm - 0.02, ya, z + 0.001], [xm - 0.02, yb, z + 0.001], [xm - 0.02, yb, z + 0.03], [xm - 0.02, ya, z + 0.03]], [-1, 0, 0]);
        bronze.poly([[xm + 0.02, ya, z + 0.001], [xm + 0.02, yb, z + 0.001], [xm + 0.02, yb, z + 0.03], [xm + 0.02, ya, z + 0.03]], [1, 0, 0]);
      }
    }
    cuts.push({ source: flagshipOpenings(id).find((o) => o.side === 'end')!, side: 'end', z0: z, z1: z, y0: F[0], y1: yT });
  }
  return ctx;
}

/** Turn finished parts into a section build. */
export function finishSection(ctx: ShellContext, regions: Region[] = []): SectionBuild {
  const meshes = ctx.parts.meshes();
  const group = new THREE.Group();
  group.name = `flagship-interior-${ctx.plan.id}`;
  for (const m of meshes) group.add(m);
  group.userData.openings = ctx.cuts;
  group.userData.plan = ctx.plan;
  return { id: ctx.plan.id, group, regions, anchors: ctx.anchors, meshes };
}

/** The bare shell of one section (Task 1): inner skin, decks, ceilings, openings, joinery. */
export function buildShell(id: FlagshipSectionId, lib: MaterialLibrary, plan: SectionPlan = defaultPlan(id)): Partial<SectionBuild> & SectionBuild {
  const mats = interiorMaterials(lib);
  const parts = new Parts(mats, `fi-${id}`);
  return finishSection(shellInto(parts, plan, mats));
}
