import * as THREE from 'three';
import { farmed } from '../../core/farm';
import {
  FLAGSHIP,
  FLAGSHIP_EXTERIOR as E,
  FLAGSHIP_GLAZING as GZ,
  flagshipLength,
  flagshipOpenings,
  flagshipSectionLocal,
  type Opening,
} from '../../layout';
import type { FlagshipExteriorMaterials } from './materials';
import { BRUSH_TILE } from './materials';
import { halfProfile, type HalfProfile } from './profile';
import { prowInto } from './prow';
import { Buckets, LODS, bucketShapes, bucketsToGroup, deckGlow, paramGrid, shapesToGroup, span, type Bucket, type BucketShapes, type Buf, type LodSpec, type RGB, type V3 } from './geom';

/**
 * The Flagship's body (spec §6.1-6.3; Phase 2 Task 2): fifteen sections in train-local space (x, y above the rail top,
 * z from the nose), one continuous deep-bronze skin swept from the shared cross-section, with the opening table
 * (layout.flagshipOpenings) cut cleanly into it — Deck-1 ribbon, Deck-2 / Deck-3 windows on a 2.0 m rhythm, curtain
 * walls on the Grove and the Atrium, flush doors, the Promenade roof strip, glass roofs and the Dome — plus champagne
 * joint cover plates with 2 mm reveal lines, brass pinstripes that step with the skyline, recessed skirts, gaskets, and
 * the two prows (prow.ts). Every surface is merged per material (<= 7 draw calls per section group).
 *
 * The skin is built in its own parameter space: sigma = signed arc length around the section from the crown centre
 * (east / +x positive), z along the train. Openings are rounded rectangles in (sigma, z); each strip between two rows
 * of sigma is split exactly around the openings it crosses, so the cut-outs are crisp, the rounded corners exact and the
 * normals analytic (the profile's), which keeps the long reflections perfectly continuous.
 */

const L = flagshipLength();
const N = FLAGSHIP.sections.length;
const BT = BRUSH_TILE;
/** The stern's plain skin ends where its upper prow zone begins. */
const STERN_SKIN_END = L - E.sternTerraceInset - E.prowZone;

// ------------------------------------------------------------------------------------------------ profile in sigma
interface PN {
  x: number;
  y: number;
  nx: number;
  ny: number;
}
/** Point on the section outline at signed arc length sigma (0 = crown centre, + east, - west). */
export function atSigma(h: HalfProfile, sigma: number): PN {
  const p = h.at(h.marks.total - Math.abs(sigma));
  return sigma >= 0 ? p : { x: -p.x, y: p.y, nx: -p.nx, ny: p.ny };
}
/** |sigma| at height y on the body part of the flank. */
export const sigmaAtY = (h: HalfProfile, y: number): number => h.marks.total - h.tAtY(y);
/** |sigma| of the skin's lower edge (start of the body, above the skirt chamfer). */
const sigmaBody = (h: HalfProfile): number => h.marks.total - h.marks.body;

/** Profile rows (sigma) over [lo, hi] for a LOD, both halves, plus extra must-have values. */
export function baseRows(h: HalfProfile, lo: number, hi: number, lod: LodSpec, must: readonly number[] = []): number[] {
  const T = h.marks.total;
  const tl = h.samples(0, T, lod.maxTurn, lod.maxLen);
  const all = new Set<number>([lo, hi, ...must.filter((m) => m > lo && m < hi)]);
  for (const t of tl) {
    const s = T - t;
    if (s >= lo && s <= hi) all.add(s);
    if (-s >= lo && -s <= hi) all.add(-s);
  }
  return [...all].sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v - arr[i - 1]! > 1e-7);
}

// ------------------------------------------------------------------------------------------------ holes in (sigma, z)
export interface Hole {
  s0: number;
  s1: number;
  z0: number;
  z1: number;
  r: number;
  op: Opening;
}
/** z interval of a rounded-rectangle hole at row sigma (sigma within [s0, s1]). */
export function holeSpan(h: Hole, s: number): [number, number] {
  const d = Math.max(0, Math.min(s - h.s0, h.s1 - s));
  let inset = 0;
  if (h.r > 0 && d < h.r) {
    const k = h.r - d;
    inset = h.r - Math.sqrt(Math.max(0, h.r * h.r - k * k));
  }
  return [h.z0 + inset, h.z1 - inset];
}
/** Rows needed by a hole: its edges and the rows through its rounded corners. */
export function holeRows(h: Hole, steps: number): number[] {
  const out = [h.s0, h.s1];
  if (h.r > 0) {
    const n = Math.max(1, steps);
    for (let k = 1; k <= n; k++) {
      const th = (k / n) * (Math.PI / 2);
      const d = h.r * (1 - Math.cos(th));
      if (d < (h.s1 - h.s0) / 2 - 1e-6) out.push(h.s0 + d, h.s1 - d);
    }
  }
  return out;
}
export const uniq = (v: number[]): number[] => v.sort((a, b) => a - b).filter((x, i, arr) => i === 0 || x - arr[i - 1]! > 1e-7);

/** Opening -> hole in (sigma, z) on profile h. Flank openings: one side; roof openings: symmetric about the crown. */
export function holeOf(h: HalfProfile, o: Opening): Hole | null {
  if (o.side === 'end') return null;
  if (o.side === 'roof') {
    const a = sigmaAtY(h, o.y0);
    return { s0: -a, s1: a, z0: o.z0, z1: o.z1, r: Math.min(o.r, a, (o.z1 - o.z0) / 2), op: o };
  }
  const sTop = sigmaAtY(h, o.y1);
  const sBot = sigmaAtY(h, o.y0);
  const [s0, s1] = o.side === 'east' ? [sTop, sBot] : [-sBot, -sTop];
  return { s0, s1, z0: o.z0, z1: o.z1, r: Math.min(o.r, (s1 - s0) / 2, (o.z1 - o.z0) / 2), op: o };
}

// ------------------------------------------------------------------------------------------------ strip surfaces
interface StripOpts {
  off?: number;
  color?: (p: V3) => RGB;
}
function vtx(buf: Buf, h: HalfProfile, s: number, z: number, o: StripOpts): number {
  const p = atSigma(h, s);
  const off = o.off ?? 0;
  const q: V3 = [p.x + off * p.nx, p.y + off * p.ny, z];
  return buf.vertex(q, [p.nx, p.ny, 0], z / BT, s / BT, o.color ? o.color(q) : undefined);
}

/** Solid skin between rows over z in [za, zb], split around the holes. */
function stripSolid(buf: Buf, h: HalfProfile, rows: readonly number[], za: number, zb: number, holes: readonly Hole[], o: StripOpts = {}): void {
  for (let k = 0; k < rows.length - 1; k++) {
    const sa = rows[k]!;
    const sb = rows[k + 1]!;
    if (sb - sa < 1e-7) continue;
    const act = holes.filter((hl) => hl.s0 <= sa + 1e-7 && sb <= hl.s1 + 1e-7 && hl.z1 > za && hl.z0 < zb).sort((p, q) => p.z0 - q.z0);
    const ia = act.map((hl) => holeSpan(hl, sa));
    const ib = act.map((hl) => holeSpan(hl, sb));
    const edgesA = [za, ...ia.flat(), zb];
    const edgesB = [za, ...ib.flat(), zb];
    for (let m = 0; m < edgesA.length; m += 2) {
      const a0 = edgesA[m]!, a1 = edgesA[m + 1]!, b0 = edgesB[m]!, b1 = edgesB[m + 1]!;
      if (a1 - a0 < 1e-7 && b1 - b0 < 1e-7) continue;
      const v0 = vtx(buf, h, sa, a0, o);
      const v1 = vtx(buf, h, sa, a1, o);
      const v2 = vtx(buf, h, sb, b1, o);
      const v3 = vtx(buf, h, sb, b0, o);
      buf.quad(v0, v1, v2, v3);
    }
  }
}

/** Fill a hole (rows inside it) at an offset: glass, interior, door leaves. `inset` shrinks it (reveal gaps). */
function stripHole(buf: Buf, h: HalfProfile, rows: readonly number[], hl: Hole, o: StripOpts = {}, inset = 0): void {
  const s0 = hl.s0 + inset;
  const s1 = hl.s1 - inset;
  const rs = uniq([s0, s1, ...rows.filter((s) => s > s0 && s < s1)]);
  for (let k = 0; k < rs.length - 1; k++) {
    const sa = rs[k]!;
    const sb = rs[k + 1]!;
    const [a0, a1] = holeSpan(hl, sa);
    const [b0, b1] = holeSpan(hl, sb);
    const v0 = vtx(buf, h, sa, a0 + inset, o);
    const v1 = vtx(buf, h, sa, a1 - inset, o);
    const v2 = vtx(buf, h, sb, b1 - inset, o);
    const v3 = vtx(buf, h, sb, b0 + inset, o);
    buf.quad(v0, v1, v2, v3);
  }
}

/**
 * Interior-mapped window glass over a hole: each vertex carries its position in the opening (metres: along the train,
 * up the flank or across the roof) and the opening's size, plus the room's seed and depth.
 */
function stripWindow(buf: Buf, h: HalfProfile, rows: readonly number[], g: Hole, full: Hole, depth: number, seed: number, off: number): void {
  const o = full.op;
  const roof = o.side === 'roof';
  const W = full.z1 - full.z0;
  const H = roof ? full.s1 - full.s0 : o.y1 - o.y0;
  const put = (s: number, z: number): number => {
    const p = atSigma(h, s);
    const q: V3 = [p.x + off * p.nx, p.y + off * p.ny, z];
    const v = roof ? s - full.s0 : p.y - o.y0;
    return buf.roomVertex(q, [p.nx, p.ny, 0], [z - full.z0, v, W, H], [seed, depth]);
  };
  const rs = uniq([g.s0, g.s1, ...rows.filter((s) => s > g.s0 && s < g.s1)]);
  for (let k = 0; k < rs.length - 1; k++) {
    const sa = rs[k]!;
    const sb = rs[k + 1]!;
    const [a0, a1] = holeSpan(g, sa);
    const [b0, b1] = holeSpan(g, sb);
    buf.quad(put(sa, a0), put(sa, a1), put(sb, b1), put(sb, b0));
  }
}

/** The hole shrunk by d (rounded corners shrink with it). */
export const insetHole = (hl: Hole, d: number): Hole => ({ ...hl, s0: hl.s0 + d, s1: hl.s1 - d, z0: hl.z0 + d, z1: hl.z1 - d, r: Math.max(0, hl.r - d) });

/** The band of a hole between insets d0 and d1 (d0 < d1): gasket and reveal rings round the glass. */
function stripRing(buf: Buf, h: HalfProfile, base: readonly number[], hl: Hole, d0: number, d1: number, steps: number, o: StripOpts): void {
  const outer = insetHole(hl, d0);
  const inner = insetHole(hl, d1);
  const rows = uniq([...holeRows(outer, steps), ...holeRows(inner, steps), ...base.filter((s) => s > outer.s0 && s < outer.s1)]);
  for (let k = 0; k < rows.length - 1; k++) {
    const sa = rows[k]!;
    const sb = rows[k + 1]!;
    const [oa0, oa1] = holeSpan(outer, sa);
    const [ob0, ob1] = holeSpan(outer, sb);
    const quad = (a0: number, a1: number, b0: number, b1: number): void => {
      buf.quad(vtx(buf, h, sa, a0, o), vtx(buf, h, sa, a1, o), vtx(buf, h, sb, b1, o), vtx(buf, h, sb, b0, o));
    };
    if (inner.s0 <= sa + 1e-7 && sb <= inner.s1 + 1e-7) {
      const [ia0, ia1] = holeSpan(inner, sa);
      const [ib0, ib1] = holeSpan(inner, sb);
      quad(oa0, ia0, ob0, ib0);
      quad(ia1, oa1, ib1, ob1);
    } else quad(oa0, oa1, ob0, ob1);
  }
}

/** Returns round a hole's edge, from `d0` to `depth` inside the skin (rubber gaskets, or the walls of a lit box). */
function holeReturns(buf: Buf, h: HalfProfile, rows: readonly number[], hl: Hole, depth: number, d0 = 0, color?: (p: V3) => RGB): void {
  const rs = rows.filter((s) => s >= hl.s0 - 1e-7 && s <= hl.s1 + 1e-7);
  const put = (s: number, z: number, d: number, n: V3): number => {
    const p = atSigma(h, s);
    const dd = d === 0 ? d0 : d;
    const q: V3 = [p.x - dd * p.nx, p.y - dd * p.ny, z];
    return buf.vertex(q, n, z / BT, dd / BT, color ? color(q) : undefined);
  };
  // the two long sides (low z and high z), row by row
  for (let k = 0; k < rs.length - 1; k++) {
    const sa = rs[k]!;
    const sb = rs[k + 1]!;
    const [a0, a1] = holeSpan(hl, sa);
    const [b0, b1] = holeSpan(hl, sb);
    for (const [za, zb, sgn] of [[a0, b0, 1], [a1, b1, -1]] as const) {
      const n: V3 = [0, 0, sgn];
      buf.quad(put(sa, za, 0, n), put(sa, za, depth, n), put(sb, zb, depth, n), put(sb, zb, 0, n));
    }
  }
  // the two ends (sigma = s0 and s1)
  for (const [s, sgn] of [[hl.s0, 1], [hl.s1, -1]] as const) {
    const [z0, z1] = holeSpan(hl, s);
    if (z1 - z0 < 1e-6) continue;
    const p = atSigma(h, s);
    // tangent of the profile (direction of increasing sigma) points into the hole at s0
    const tx = sgn * (s >= 0 ? -p.ny : p.ny);
    const ty = sgn * (s >= 0 ? p.nx : -p.nx);
    const n: V3 = [tx, ty, 0];
    buf.quad(put(s, z0, 0, n), put(s, z1, 0, n), put(s, z1, depth, n), put(s, z0, depth, n));
  }
}

// ------------------------------------------------------------------------------------------------ doorways
/** Shared by the body (fixed doorway) and doors.ts (the moving leaves). Metres. */
export const DOORWAY = {
  /** Reveal between the skin edge and the leaves (a black seal shows in it). */
  gap: 0.006,
  /** Leaf face offset behind the skin (flush: 2 mm) and leaf thickness. */
  leafOff: 0.002,
  leafThickness: 0.03,
  /** The z-side jambs start this deep, behind the sliding leaves (the pocket mouth). */
  pocketMouth: 0.07,
  /** Jamb depth to the plane of the lit room. */
  depth: 0.16,
} as const;
/** The Atrium's two-storey portal (vs. a one-storey guest door). */
export const isPortal = (o: Opening): boolean => o.kind === 'door' && o.y1 > GZ.guestDoorTop + 1e-6;

/**
 * A doorway in the skin: the fixed part of a door. Jambs return into the body (their z sides start behind the sliding
 * leaves, so the leaves can run into their pockets), a champagne sill, a dark backing in each pocket, and the lit room
 * behind (interior-mapped). The leaves (portal included) close straight to the skin edge: the seal line is the only
 * outline. (A fixed metal frame ring in the skin plane was tried: its long, thin brushed triangles glint at grazing.)
 */
function doorway(bk: Buckets, h: HalfProfile, rows: readonly number[], hl: Hole, lod: LodSpec, seed: number): void {
  const o = hl.op;
  const portal = isPortal(o);
  const D = DOORWAY.depth;
  // a black seal in the reveal round the leaves, with a lip behind their edges (no slits); shallower than the leaves
  // once they have pulled in to slide
  stripRing(bk.get('rubber'), h, rows, hl, -0.03, DOORWAY.gap + 0.012, lod.cornerSteps, { off: -0.006 });
  // a short return round the skin edge closes the step down to the seal (no see-through slit at grazing)
  holeReturns(bk.get('rubber'), h, rows, hl, 0.008);
  // pocket backings either side (dark, behind the leaves' travel)
  const lw = (hl.z1 - hl.z0) / 2 + 0.12;
  for (const [za, zb] of [[hl.z0 - lw, hl.z0 + 0.005], [hl.z1 - 0.005, hl.z1 + lw]] as const) {
    stripHole(bk.get('rubber'), h, rows, { ...hl, z0: za, z1: zb, r: 0 }, { off: -(DOORWAY.pocketMouth + 0.004) });
  }
  // jambs: z sides from the pocket mouth to the room plane, head from the skin, sill (champagne) from the skin
  const jamb = bk.get('rubber'); // dark reveals (a lit metal soffit sparkles at grazing)
  const rs = rows.filter((s) => s >= hl.s0 - 1e-7 && s <= hl.s1 + 1e-7);
  const put = (b: Buf, s: number, z: number, d: number, n: V3): number => {
    const p = atSigma(h, s);
    return b.vertex([p.x - d * p.nx, p.y - d * p.ny, z], n, z / BT, d / BT);
  };
  for (let k = 0; k < rs.length - 1; k++) {
    const sa = rs[k]!;
    const sb = rs[k + 1]!;
    const [a0, a1] = holeSpan(hl, sa);
    const [b0, b1] = holeSpan(hl, sb);
    for (const [za, zb, sgn] of [[a0, b0, 1], [a1, b1, -1]] as const) {
      const n: V3 = [0, 0, sgn];
      const d0 = DOORWAY.pocketMouth;
      jamb.quad(put(jamb, sa, za, d0, n), put(jamb, sa, za, D, n), put(jamb, sb, zb, D, n), put(jamb, sb, zb, d0, n));
    }
  }
  const bottomS = Math.abs(hl.s0) > Math.abs(hl.s1) ? hl.s0 : hl.s1;
  for (const [s, sgn] of [[hl.s0, 1], [hl.s1, -1]] as const) {
    const [z0, z1] = holeSpan(hl, s);
    if (z1 - z0 < 1e-6) continue;
    const p = atSigma(h, s);
    const n: V3 = [sgn * (s >= 0 ? -p.ny : p.ny), sgn * (s >= 0 ? p.nx : -p.nx), 0];
    const b = s === bottomS ? bk.get('champagne') : jamb;
    const d0 = portal ? 0.004 : 0; // behind the portal frame (no edge-on sliver in front of it)
    b.quad(put(b, s, z0, d0, n), put(b, s, z1, d0, n), put(b, s, z1, D, n), put(b, s, z0, D, n));
  }
  // the lit room behind the doorway
  stripWindow(bk.get('windows'), h, rows, hl, hl, portal ? 6 : 3, -(seed + 1), -D); // negative seed: no glass, no reflection
}

// ------------------------------------------------------------------------------------------------ pinstripes
/** Ribbon along a (z, y) path on profile h's flank (side sx), width w, slightly proud. */
function flankRibbon(buf: Buf, h: HalfProfile, sx: 1 | -1, path: readonly [number, number][], w = E.pinstripeWidth): void {
  const base = buf.count;
  for (let k = 0; k < path.length; k++) {
    const a = path[Math.max(0, k - 1)]!;
    const c = path[Math.min(path.length - 1, k + 1)]!;
    let dz = c[0] - a[0];
    let dy = c[1] - a[1];
    const l = Math.hypot(dz, dy) || 1;
    dz /= l;
    dy /= l;
    const [z, y] = path[k]!;
    for (const s of [-1, 1]) {
      const zz = z - s * (w / 2) * dy;
      const yy = y + s * (w / 2) * dz;
      const p = h.at(h.tAtY(yy));
      const off = 0.0015;
      buf.vertex([sx * (p.x + off * p.nx), p.y + off * p.ny, zz], [sx * p.nx, p.ny, 0], zz / BT, yy / BT);
    }
  }
  for (let k = 0; k < path.length - 1; k++) buf.quad(base + 2 * k, base + 2 * k + 1, base + 2 * k + 3, base + 2 * k + 2);
}

/** A 45-degree step with radiused bends from (z, yA) to yB, running toward +z (`sgn` +1) or -z (-1). */
function stepPath(z: number, yA: number, yB: number, sgn: 1 | -1, rb = 0.6): [number, number][] {
  const up = yB > yA ? 1 : -1;
  const len = stepLength(yB - yA, rb);
  const zm = z + (sgn * len) / 2;
  const ym = (yA + yB) / 2;
  const arc: [number, number][] = [];
  const n = 6;
  for (let k = 0; k <= n; k++) {
    const ph = (k / n) * (Math.PI / 4);
    arc.push([z + sgn * rb * Math.sin(ph), yA + up * rb * (1 - Math.cos(ph))]);
  }
  // the step is point-symmetric about its midpoint: the second bend mirrors the first
  const arc2 = arc.map(([az, ay]) => [2 * zm - az, 2 * ym - ay] as [number, number]).reverse();
  return [...arc, ...arc2];
}
/** z extent of a step. */
const stepLength = (dy: number, rb = 0.6): number => rb * Math.SQRT1_2 * 2 + Math.max(0, Math.abs(dy) - 2 * rb * (1 - Math.SQRT1_2));

// ------------------------------------------------------------------------------------------------ the Dome
function dome(bk: Buckets, roofY: number, zc: number, lod: LodSpec): void {
  const a = GZ.domeHalf;
  const R9 = E.crownRadius;
  const yb = roofY - (R9 - Math.sqrt(R9 * R9 - a * a));
  const top = E.roofAboveRail.dome - 0.03; // ribs stand 18 mm proud: their crown stays under the 11.8 m envelope
  const H = top - yb;
  const rho = (H * H + a * a) / (2 * H);
  const yc = top - rho;
  const ab = Math.asin((yb - yc) / rho);
  const hs = GZ.domeLength / 2 - a;
  // (radius, y) on the bubble at angle al, scaled about the base by k for the inner shell
  const rad = (al: number, k: number): [number, number] => [rho * Math.cos(al) * k, yb + (yc + rho * Math.sin(al) - yb) * k];
  const als = span(ab, Math.PI / 2, lod.maxTurn * 1.5);
  const zsS = span(zc - hs, zc + hs, lod.glazing === 'bands' ? hs : 1.5 / 2);
  const psis = span(0, Math.PI, lod.maxTurn * 2.5);
  const surf = (k: number, off: number) => ({
    side: (sx: 1 | -1) => (al: number, z: number): V3 => {
      const [r, y] = rad(al, k);
      const n = [Math.cos(al), Math.sin(al)];
      return [sx * (r + off * n[0]!), y + off * n[1]!, z];
    },
    cap: (end: 1 | -1) => (al: number, ps: number): V3 => {
      const [r, y] = rad(al, k);
      const rr = r + off * Math.cos(al);
      return [rr * Math.cos(ps), y + off * Math.sin(al), zc + end * (hs + rr * Math.sin(ps))];
    },
  });
  const hint = (p: V3): V3 => [p[0], p[1] - yc, p[2] > zc + hs ? p[2] - (zc + hs) : p[2] < zc - hs ? p[2] - (zc - hs) : 0];
  const glow = (p: V3): RGB => {
    const t = Math.min(1, Math.max(0, (p[1] - yb) / H));
    const e = 1 - 0.75 * t;
    return [0.6 * e, 0.3 * e, 0.11 * e];
  };
  const outer = surf(1, 0);
  const inner = surf(0.94, 0);
  const glassB = lod.glazing === 'bands' ? bk.get('interior') : bk.get('glass');
  const glassColor = lod.glazing === 'bands' ? (p: V3): RGB => { const g = glow(p); return [g[0] * 0.6, g[1] * 0.6, g[2] * 0.6]; } : undefined;
  for (const sx of [1, -1] as const) paramGrid(glassB, als, zsS, outer.side(sx), hint, { color: glassColor });
  for (const end of [1, -1] as const) paramGrid(glassB, als, psis, outer.cap(end), hint, { color: glassColor });
  if (lod.glazing === 'glass') {
    const ib = bk.get('interior');
    const ihint = (p: V3): V3 => { const q = hint(p); return [-q[0], -q[1], -q[2]]; };
    for (const sx of [1, -1] as const) paramGrid(ib, als, zsS, inner.side(sx), ihint, { color: glow });
    for (const end of [1, -1] as const) paramGrid(ib, als, psis, inner.cap(end), ihint, { color: glow });
  }
  if (!lod.lines) return;
  // champagne ribs: transverse arches every 1.5 m over the straight part, meridians on the ends, a base ring
  const ch = bk.get('champagne');
  const rib = surf(1, 0.018);
  const w = 0.035;
  const ribAls = span(ab, Math.PI / 2, lod.maxTurn);
  const nz = Math.round((2 * hs) / 1.5);
  for (let k = 0; k <= nz; k++) {
    const z = zc - hs + (2 * hs * k) / nz;
    for (const sx of [1, -1] as const) paramGrid(ch, ribAls, [z - w, z + w], rib.side(sx), hint);
  }
  for (const end of [1, -1] as const) {
    for (const ps of [Math.PI / 6, Math.PI / 3, Math.PI / 2, (2 * Math.PI) / 3, (5 * Math.PI) / 6]) {
      const dps = w / a;
      paramGrid(ch, ribAls, [ps - dps, ps + dps], rib.cap(end), hint);
    }
  }
  // base ring (a low champagne band where the bubble meets the roof)
  const ring = surf(1, 0.022);
  const band = [ab, ab + 0.1];
  for (const sx of [1, -1] as const) paramGrid(ch, band, zsS, ring.side(sx), hint);
  for (const end of [1, -1] as const) paramGrid(ch, band, psis, ring.cap(end), hint);
  // spine along the top
  paramGrid(ch, [Math.PI / 2 - 0.012, Math.PI / 2], zsS, rib.side(1), hint);
  paramGrid(ch, [Math.PI / 2 - 0.012, Math.PI / 2], zsS, rib.side(-1), hint);
}

// ------------------------------------------------------------------------------------------------ one section
/** Section ends along the train (train-local): the plain skin span and the joint plate after it. */
function sectionSpan(i: number): { z0: number; z1: number; zs: number; ze: number; jointEnd: number | null } {
  const id = FLAGSHIP.sections[i]!.id;
  const { z0, z1 } = flagshipSectionLocal(id);
  const zs = i === 0 ? E.prowZone : z0;
  const ze = i === N - 1 ? STERN_SKIN_END : z1;
  const jointEnd = i < N - 1 ? flagshipSectionLocal(FLAGSHIP.sections[i + 1]!.id).z0 : null;
  return { z0, z1, zs, ze, jointEnd };
}

const decksOf = (i: number): 2 | 3 => FLAGSHIP.sections[i]!.decks;

/** Everything belonging to section i (its skin, openings, prow, trailing joint plate, tower end walls, lines). */
export function sectionBuckets(i: number, lodIdx: 0 | 1 | 2): Buckets {
  const lod = LODS[lodIdx];
  const bk = new Buckets();
  const sec = FLAGSHIP.sections[i]!;
  const h = halfProfile(sec.decks);
  const { z0, z1, zs, ze, jointEnd } = sectionSpan(i);
  const sb = sigmaBody(h);
  const T = h.marks.total;
  const openings = flagshipOpenings(sec.id);
  const holes = openings.map((o) => holeOf(h, o)).filter((x): x is Hole => !!x);
  const cut = lod.glazing === 'glass';
  const must = [sigmaAtY(h, E.waistY), -sigmaAtY(h, E.waistY), sigmaAtY(h, h.upper.shoulderY), -sigmaAtY(h, h.upper.shoulderY)];
  let rows = baseRows(h, -sb, sb, lod, must);
  if (cut) rows = uniq([...rows, ...holes.flatMap((hl) => holeRows(hl, hl.op.kind === 'dome' ? lod.cornerSteps * 4 : lod.cornerSteps))]);

  // ---- skin
  stripSolid(bk.get('bronze'), h, rows, zs, ze, cut ? holes : []);

  // ---- skirt (both sides, from the body line down round the hem to the underside centre), through the joint after
  {
    const skRows = h.samples(0, h.marks.body, lod.maxTurn, lod.maxLen).map((t) => T - t);
    const zEnd = jointEnd ?? ze;
    for (const sgn of [1, -1]) {
      const rs = uniq(skRows.map((s) => sgn * s));
      stripSolid(bk.get('skirt'), h, rs, zs, zEnd, []);
    }
  }

  // ---- openings
  for (const hl of holes) {
    const o = hl.op;
    const deckY = o.side === 'roof' ? null : ([o.y0, o.y1] as const);
    if (!cut) {
      // LOD 2: lit glazing bands painted on the solid skin
      if (o.kind === 'door') continue;
      const g = deckY ? deckGlow(0.55) : (): RGB => [0.1, 0.055, 0.022];
      stripHole(bk.get('interior'), h, rows, hl, { off: 0.004, color: g });
      continue;
    }
    if (o.kind === 'dome') continue; // the bubble covers it (below)
    if (o.kind === 'door') {
      // the doorway: the moving leaves live in doors.ts; the body carries the jambs, sill, pockets and the lit room
      doorway(bk, h, rows, hl, lod, (i * 131.7 + holes.indexOf(hl) * 7.31) % 997);
      continue;
    }
    // Windows are opaque and interior-mapped (interiorMap.ts): a lit room with parallax inside each pane. In the Bow,
    // openings in front of the observation room's bulkhead are clear glass that looks into the room itself.
    const inBowRoom = i === 0 && o.side !== 'roof' && o.z1 <= E.bowRoomDepth + 0.35;
    const roomDepth = o.kind === 'curtain' ? 6 : o.side === 'roof' ? 3 : 2.8;
    const seed = (i * 131.7 + holes.indexOf(hl) * 7.31) % 997;
    // flush glazing (4 mm behind the skin) inside a fine champagne reveal and a 25 mm black gasket
    const REVEAL = 0.008;
    const GASKET = 0.025;
    let g = hl;
    if (lod.gaskets) {
      stripRing(bk.get('champagne'), h, rows, hl, 0, REVEAL, lod.cornerSteps, { off: -0.002 });
      stripRing(bk.get('rubber'), h, rows, hl, REVEAL, REVEAL + GASKET, lod.cornerSteps, { off: -0.003 });
      g = insetHole(hl, REVEAL + GASKET);
    }
    const gRows = uniq([...rows, ...holeRows(g, lod.cornerSteps)]);
    if (inBowRoom) stripHole(bk.get('glass'), h, gRows, g, { off: -0.004 });
    else stripWindow(bk.get('windows'), h, gRows, g, hl, roomDepth, seed, -0.004);
    if (lod.gaskets) holeReturns(bk.get('rubber'), h, rows, hl, 0.006);
    if (!lod.lines) continue;
    const ch = bk.get('champagne');
    if (o.kind === 'curtain' || o.kind === 'roofGlass') {
      // slim champagne mullions / glazing bars dividing the glass into ~2 m bays
      const n = Math.max(1, Math.round((o.z1 - o.z0) / 2.0));
      const w = o.kind === 'curtain' ? 0.035 : 0.03;
      for (let k = 1; k < n; k++) {
        const zm = o.z0 + ((o.z1 - o.z0) * k) / n;
        stripHole(ch, h, rows, { ...hl, z0: zm - w, z1: zm + w, r: 0 }, { off: -0.0015 });
      }
    }
  }
  if (sec.dome) dome(bk, h.roofY, (z0 + z1) / 2, lod);

  // ---- joint cover plate to the next section (champagne, flush, 2 mm reveals). Between a tower and a two-deck
  // section the flank below the two-deck shoulder is lofted from one width to the other, so the skin (and the shoulder
  // pinstripe) runs on without a sideways jump; the tower end wall only carries the step above the two-deck shoulder.
  if (jointEnd !== null) {
    const step = sec.decks !== decksOf(i + 1);
    const hn = halfProfile(Math.min(sec.decks, decksOf(i + 1)) as 2 | 3);
    const rev = E.jointRevealWidth;
    const plateB = lod.glazing === 'bands' ? bk.get('bronze') : bk.get('champagne');
    const za = lod.gaskets ? z1 + rev : z1;
    const zb = lod.gaskets ? jointEnd - rev : jointEnd;
    const sbn = sigmaBody(hn);
    const sTop = step ? sigmaAtY(hn, hn.upper.shoulderY) : sbn;
    const jr = baseRows(hn, -sTop, sTop, lod, [sigmaAtY(hn, E.waistY), -sigmaAtY(hn, E.waistY)].filter((v) => Math.abs(v) <= sTop));
    stripSolid(plateB, hn, jr, za, zb, []);
    if (lod.gaskets) stripSolid(bk.get('rubber'), hn, jr, z1 - 0.008, jointEnd + 0.008, [], { off: -0.008 });
    if (step) {
      const hT = halfProfile(3);
      const towerFirst = sec.decks === 3;
      const yS = hn.upper.shoulderY;
      const ys = [E.bodyBottomY, ...span(E.waistY, yS, lod.maxLen / 2)];
      const xAt = (y: number, u: number): number => {
        const xT = hT.halfWidthAt(y);
        const x2 = hn.halfWidthAt(y);
        const w = towerFirst ? u : 1 - u;
        return xT + (x2 - xT) * w;
      };
      for (const sx of [1, -1] as const) {
        const S = (y: number, u: number): V3 => [sx * xAt(y, u), y, za + (zb - za) * u];
        paramGrid(plateB, ys, [0, 1], S, () => [sx, 0, 0], { around: (_q, y) => y });
        if (lod.gaskets) paramGrid(bk.get('rubber'), ys, [0, 1], (y, u) => [sx * (xAt(y, u) - 0.008), y, z1 - 0.008 + (jointEnd + 0.016 - z1) * u], () => [sx, 0, 0]);
        // little horizontal cap where the lofted flank meets the two-deck shoulder
        const pl = plateB;
        const x2 = hn.halfWidthAt(yS);
        const c0 = pl.vertex([sx * x2, yS, za], [0, 1, 0], 0, 0);
        const c1 = pl.vertex([sx * xAt(yS, 0), yS, za], [0, 1, 0], 0, 0);
        const c2 = pl.vertex([sx * xAt(yS, 1), yS, zb], [0, 1, 0], 0, 0);
        const c3 = pl.vertex([sx * x2, yS, zb], [0, 1, 0], 0, 0);
        pl.quad(c0, c1, c2, c3);
        if (lod.lines) {
          // the shoulder pinstripe follows the loft
          const brass = bk.get('brass');
          const w = E.pinstripeWidth / 2;
          paramGrid(brass, [yS - 2.2 * w, yS - 0.2 * w], [0, 1], (y, u) => [sx * (xAt(y, u) + 0.0015), y, za + (zb - za) * u], () => [sx, 0, 0]);
        }
      }
    }
  }

  // ---- tower end walls where the next / previous section is lower
  if (sec.decks === 3) {
    for (const [nb, zW, dirZ] of [[i + 1, z1, 1], [i - 1, z0, -1]] as const) {
      if (nb < 0 || nb >= N || decksOf(nb) === 3) continue;
      const lo = halfProfile(2);
      const yS = lo.upper.shoulderY;
      const sTop = sigmaAtY(h, yS);
      // tower edge from the east shoulder line over the crown to the west, then back along the two-deck roof
      const sT = uniq([...rows.filter((r) => r >= 0 && r <= sTop), sTop]);
      const outer: [number, number][] = [];
      for (const r of [...sT].reverse()) {
        const p = atSigma(h, r);
        outer.push([p.x, p.y]);
      }
      for (const r of sT.filter((v) => v > 0)) {
        const p = atSigma(h, -r);
        outer.push([p.x, p.y]);
      }
      const loRows = baseRows(lo, 0, sigmaAtY(lo, yS), lod);
      const innerPts: [number, number][] = [];
      for (const r of [...loRows].reverse()) {
        if (r <= 1e-9) continue;
        const p = atSigma(lo, -r);
        innerPts.push([p.x, p.y]);
      }
      for (const r of loRows) {
        const p = atSigma(lo, r);
        innerPts.push([p.x, p.y]);
      }
      const poly = [...outer, ...innerPts];
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, y]) => new THREE.Vector2(x, y)), []);
      const b = bk.get('bronze');
      const base = b.count;
      for (const [x, y] of poly) b.vertex([x, y, zW], [0, 0, dirZ], x / BT, y / BT);
      for (const [p, q, r] of tris) b.tri(base + p!, base + q!, base + r!);
    }
  }

  // ---- brass pinstripes: the waist line, and a line on each roof shoulder that steps with the skyline
  if (lod.lines) {
    const brass = bk.get('brass');
    const zEnd = jointEnd ?? ze;
    // the waist line breaks across the Atrium portal (its leaves carry their own inlay)
    const portalZ = openings.filter((o) => isPortal(o) && o.side === 'east').map((o) => [o.z0, o.z1] as const);
    let za = zs;
    for (const [p0, p1] of [...portalZ, [zEnd, zEnd] as const]) {
      if (p0 > za) for (const sx of [1, -1] as const) flankRibbon(brass, h, sx, [[za, E.waistLineY], [p0, E.waistLineY]]);
      za = p1;
    }
    const yOwn = h.upper.shoulderY;
    const lowerBefore = sec.decks === 3 && i > 0 && decksOf(i - 1) === 2;
    const lowerAfter = sec.decks === 3 && i < N - 1 && decksOf(i + 1) === 2;
    const yLow = halfProfile(2).upper.shoulderY;
    const path: [number, number][] = [];
    const startPad = 0.25;
    if (lowerBefore) {
      path.push([z0, yLow]);
      path.push(...stepPath(z0 + startPad, yLow, yOwn, 1));
    } else path.push([zs, yOwn]);
    if (lowerAfter) {
      const zStep = z1 - startPad - stepLength(yOwn - yLow);
      path.push([zStep, yOwn]);
      path.push(...stepPath(zStep, yOwn, yLow, 1));
      path.push([z1, yLow]);
    } else path.push([ze, yOwn]);
    for (const sx of [1, -1] as const) flankRibbon(brass, h, sx, path);
    if (jointEnd !== null) {
      const hn = halfProfile(Math.min(sec.decks, decksOf(i + 1)) as 2 | 3);
      if (sec.decks === decksOf(i + 1)) for (const sx of [1, -1] as const) flankRibbon(brass, hn, sx, [[z1, hn.upper.shoulderY], [jointEnd, hn.upper.shoulderY]]);
    }
  }

  // ---- the prows
  if (i === 0) prowInto(bk, 'bow', lodIdx);
  if (i === N - 1) prowInto(bk, 'stern', lodIdx);
  return bk;
}

/**
 * Far LODs fold materials that read identically at distance: the skirt into the bronze, the brass lines into the
 * champagne (LOD 1: 4 draw calls per section; LOD 2: 2).
 */
const LOD_FOLD: readonly Partial<Record<Bucket, Bucket>>[] = [{}, { skirt: 'bronze', brass: 'champagne' }, { skirt: 'bronze', brass: 'champagne' }];

function foldedBuckets(i: number, lod: 0 | 1 | 2): Buckets {
  const out = new Buckets();
  out.absorb(sectionBuckets(i, lod), LOD_FOLD[lod]);
  return out;
}

/** Section i as a group of per-material meshes (train-local coordinates). */
export function buildFlagshipSection(i: number, mats: FlagshipExteriorMaterials, lod: 0 | 1 | 2, origin?: THREE.Vector3): THREE.Group {
  return bucketsToGroup(foldedBuckets(i, lod), mats, sectionName(i, lod), origin);
}

/** All fifteen sections (with both prows) merged per material for one LOD (train-local). */
export function buildFlagshipBody(mats: FlagshipExteriorMaterials, lod: 0 | 1 | 2): THREE.Group {
  const all = new Buckets();
  for (let i = 0; i < N; i++) all.absorb(foldedBuckets(i, lod));
  return bucketsToGroup(all, mats, `flagship-body-lod${lod}`);
}

// ------------------------------------------------------------------------------------------------ runtime model
/** One section, distances from the nose (m). */
export interface VehicleDef {
  start: number;
  end: number;
  centre: number;
  bogieA: number;
  bogieB: number;
}
/** A rail-top point of the track (world). */
export interface RigPoint {
  x: number;
  y: number;
  z: number;
}

/** Distances from the nose for each section: start / end, centre, bogie centres 3.5 m in from each end. */
export function flagshipVehicles(): VehicleDef[] {
  return FLAGSHIP.sections.map((s) => {
    const { z0, z1 } = flagshipSectionLocal(s.id);
    return { start: z0, end: z1, centre: (z0 + z1) / 2, bogieA: z0 + 3.5, bogieB: z1 - 3.5 };
  });
}

/** LOD switch distances (m from a section's centre) and the hysteresis fraction that stops flicker at the boundary. */
export const FLAGSHIP_LOD_DISTANCES = [120, 400] as const;
const LOD_HYSTERESIS = 0.1;

const sectionName = (i: number, lod: 0 | 1 | 2): string => `flagship-${FLAGSHIP.sections[i]!.id}-lod${lod}`;
const pivotOf = (v: VehicleDef, i: number): THREE.Vector3 => new THREE.Vector3(0, 4, i === 0 ? v.centre - 2 : i === N - 1 ? v.centre + 2 : v.centre + 0.3);
/** Every section at its three levels of detail, relative to its pivot. */
export const bodyShapes = (): BucketShapes[][] => flagshipVehicles().map((v, i) => ([0, 1, 2] as const).map((lod) => bucketShapes(foldedBuckets(i, lod), sectionName(i, lod), pivotOf(v, i))));

/**
 * The runtime Flagship: one THREE.LOD per section (pivot at the section centre; the renderer picks the level per
 * camera with hysteresis), all in train-local space under `group` (rail-top frame: the rail is at local y 0).
 */
export function buildFlagshipModel(mats: FlagshipExteriorMaterials): { group: THREE.Group; vehicles: readonly VehicleDef[] } {
  const group = new THREE.Group();
  group.name = 'flagship';
  const vehicles = flagshipVehicles(), shapes = farmed('flagship/body', bodyShapes);
  for (let i = 0; i < N; i++) {
    const id = FLAGSHIP.sections[i]!.id;
    const v = vehicles[i]!;
    const pivot = pivotOf(v, i), level = (lod: 0 | 1 | 2): THREE.Group => shapesToGroup(shapes[i]![lod]!, mats, sectionName(i, lod));
    const lodNode = new THREE.LOD();
    lodNode.name = `flagship-${id}`;
    lodNode.position.copy(pivot);
    lodNode.addLevel(level(0), 0);
    lodNode.addLevel(level(1), FLAGSHIP_LOD_DISTANCES[0], LOD_HYSTERESIS);
    lodNode.addLevel(level(2), FLAGSHIP_LOD_DISTANCES[1], LOD_HYSTERESIS);
    group.add(lodNode);
  }
  return { group, vehicles };
}

const _pa = new THREE.Vector3();
const _pb = new THREE.Vector3();
const _off = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _ra: RigPoint = { x: 0, y: 0, z: 0 };
const _rb: RigPoint = { x: 0, y: 0, z: 0 };

/**
 * Pose the consist as one rigid body (track F is straight): the chord from the first section's front bogie to the last
 * section's rear bogie gives the heading and pitch; the front bogie's rail-top point lands on the track.
 * `sample(d, out)` writes the world rail-top point at distance d from the nose. The model's local frame has the rail
 * top at y = 0.
 */
export function poseFlagship(group: THREE.Object3D, vehicles: readonly VehicleDef[], sample: (d: number, out: RigPoint) => void): void {
  const first = vehicles[0]!;
  const last = vehicles[vehicles.length - 1]!;
  sample(first.bogieA, _ra);
  sample(last.bogieB, _rb);
  _pa.set(_ra.x, _ra.y, _ra.z);
  _pb.set(_rb.x, _rb.y, _rb.z).sub(_pa);
  const len = _pb.length();
  if (len < 1e-6) return;
  _pb.divideScalar(len);
  _e.set(-Math.asin(Math.max(-1, Math.min(1, _pb.y))), Math.atan2(_pb.x, _pb.z), 0);
  _q.setFromEuler(_e);
  _off.set(0, 0, first.bogieA).applyQuaternion(_q);
  group.position.set(_pa.x - _off.x, _pa.y - _off.y, _pa.z - _off.z);
  group.quaternion.copy(_q);
}
