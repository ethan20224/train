import type { Rect } from '../layout';

/**
 * Walkable-region primitives shared by navigation.ts and the metro nav data (pure, no three.js).
 * A region is always a bounding rectangle, optionally refined to a circle, an oriented box or a polygon; its ground is flat,
 * a ramp along x or z, or a ramp along a curved path; region-scoped holes exclude points from THIS region only (others may still cover them).
 */
export interface RectShape extends Rect { readonly kind: 'rect' }
export interface CircleShape { readonly kind: 'circle'; readonly cx: number; readonly cz: number; readonly r: number }
/** Oriented box: centre, unit long axis (ux, uz), half length along it, half width across it. */
export interface ObbShape {
  readonly kind: 'obb'; readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number;
  readonly halfLen: number; readonly halfWid: number;
}
/** Simple polygon (x, z vertices in order): curved balcony edges. */
export interface PolyShape { readonly kind: 'poly'; readonly pts: readonly (readonly [number, number])[] }
/** Band of half-width `half` along a polyline, square-ended: curved stairs and what stands under them. */
export interface PathShape { readonly kind: 'path'; readonly pts: readonly (readonly [number, number])[]; readonly half: number }
export type Shape = RectShape | CircleShape | ObbShape | PolyShape | PathShape;

export interface Ramp { readonly axis: 'x' | 'z'; readonly from: number; readonly to: number; readonly yFrom: number; readonly yTo: number }

/** A stair winding about (cx, cz): azimuths `from` < `to` (radians from +x toward +z, any number of turns up), ground rising evenly between them. */
export interface Helix { readonly cx: number; readonly cz: number; readonly from: number; readonly to: number; readonly yFrom: number; readonly yTo: number }
/**
 * Ground along a curved path in plan (sweeping stairs): the band of half-width `half` round the polyline, its height
 * interpolated between the vertices' `y` at the nearest point of the path. The path must not pass over itself in plan
 * within 2 x half (split a spiral into several regions). Square ends, flat across.
 */
export interface PathRamp { readonly pts: readonly (readonly [x: number, z: number])[]; readonly y: readonly number[]; readonly half: number }

export interface Region extends Rect {
  /** Ground height (ramps: see `ramp`, `path`). */
  readonly y: number;
  readonly ramp?: Ramp;
  /** Sector of a winding stair: limits the region to its azimuths (less than one turn) and gives the ground. */
  readonly helix?: Helix;
  readonly path?: PathRamp;
  readonly poly?: PolyShape;
  /** Ticket-gate lane corridor: walkable only while the lanes are open. */
  readonly gate?: boolean;
  readonly circle?: CircleShape;
  readonly obb?: ObbShape;
  readonly holes?: readonly Shape[];
  /** Connector: walkable only while this returns true (a player already standing in it is never trapped). */
  readonly when?: () => boolean;
  /**
   * With `when`: keep it open for someone already standing in it only if they are not ALSO standing on ground
   * that is open there (a door threshold overlapping the platform edge: whoever is on the platform strip is not trapped, so a shut
   * door stays shut for them).
   */
  readonly strict?: boolean;
  /** Moving walkway: signed velocity (m/s) along `axis` applied to whoever stands here. */
  readonly conveyor?: { readonly axis: 'x' | 'z'; readonly speed: () => number };
  /** Dynamic movers only: this floor's displacement since the previous frame; riders are carried by it. */
  readonly carry?: { readonly x: number; readonly y: number; readonly z: number };
}

export const rectShape = (xMin: number, xMax: number, zMin: number, zMax: number): RectShape => ({ kind: 'rect', xMin, xMax, zMin, zMax });
export const circleShape = (cx: number, cz: number, r: number): CircleShape => ({ kind: 'circle', cx, cz, r });
export const obbShape = (cx: number, cz: number, ux: number, uz: number, halfLen: number, halfWid: number): ObbShape =>
  ({ kind: 'obb', cx, cz, ux, uz, halfLen, halfWid });

export const polyShape = (pts: readonly (readonly [number, number])[]): PolyShape => ({ kind: 'poly', pts });
export const pathShape = (pts: readonly (readonly [number, number])[], half: number): PathShape => ({ kind: 'path', pts, half });

/** Nearest point of a polyline: segment, position along it (0..1), squared distance; null beyond its square ends. */
function onPath(pts: readonly (readonly [number, number])[], x: number, z: number): { k: number; t: number; d2: number } | null {
  let bk = -1;
  let bt = 0;
  let bd = Infinity;
  let beyond = false;
  const last = pts.length - 2;
  for (let k = 0; k <= last; k++) {
    const [ax, az] = pts[k]!;
    const [bx, bz] = pts[k + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const raw = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
    const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    const ex = x - ax - dx * t;
    const ez = z - az - dz * t;
    const d2 = ex * ex + ez * ez;
    if (d2 < bd) {
      bd = d2;
      bk = k;
      bt = t;
      beyond = (k === 0 && raw < -1e-9) || (k === last && raw > 1 + 1e-9);
    }
  }
  return bk < 0 || beyond ? null : { k: bk, t: bt, d2: bd };
}

/** Region of a curved ramp (its bounding rectangle is derived). */
export function pathRegion(path: PathRamp): Region {
  const xs = path.pts.map((p) => p[0]);
  const zs = path.pts.map((p) => p[1]);
  return {
    xMin: Math.min(...xs) - path.half, xMax: Math.max(...xs) + path.half,
    zMin: Math.min(...zs) - path.half, zMax: Math.max(...zs) + path.half,
    y: path.y[0]!, path,
  };
}

export function inShape(s: Shape, x: number, z: number): boolean {
  switch (s.kind) {
    case 'poly': {
      let inside = false;
      for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) {
        const [xi, zi] = s.pts[i]!;
        const [xj, zj] = s.pts[j]!;
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    }
    case 'path': {
      const q = onPath(s.pts, x, z);
      return !!q && q.d2 <= s.half * s.half;
    }
    case 'rect':
      return x >= s.xMin && x <= s.xMax && z >= s.zMin && z <= s.zMax;
    case 'circle': {
      const dx = x - s.cx;
      const dz = z - s.cz;
      return dx * dx + dz * dz <= s.r * s.r;
    }
    case 'obb': {
      const dx = x - s.cx;
      const dz = z - s.cz;
      return Math.abs(dx * s.ux + dz * s.uz) <= s.halfLen && Math.abs(-dx * s.uz + dz * s.ux) <= s.halfWid;
    }
  }
}

/** The shape moved by (ox, oz). */
export function shiftShape<S extends Shape>(s: S, ox: number, oz: number): S {
  if (s.kind === 'rect') return { ...s, xMin: s.xMin + ox, xMax: s.xMax + ox, zMin: s.zMin + oz, zMax: s.zMax + oz };
  if (s.kind === 'poly' || s.kind === 'path') return { ...s, pts: s.pts.map(([x, z]) => [x + ox, z + oz] as const) };
  return { ...s, cx: s.cx + ox, cz: s.cz + oz };
}

/** Bounding rectangle of any shape. */
export function boundsOf(s: Shape): Rect {
  if (s.kind === 'rect') return { xMin: s.xMin, xMax: s.xMax, zMin: s.zMin, zMax: s.zMax };
  if (s.kind === 'poly' || s.kind === 'path') {
    const h = s.kind === 'path' ? s.half : 0;
    const xs = s.pts.map((p) => p[0]);
    const zs = s.pts.map((p) => p[1]);
    return { xMin: Math.min(...xs) - h, xMax: Math.max(...xs) + h, zMin: Math.min(...zs) - h, zMax: Math.max(...zs) + h };
  }
  if (s.kind === 'circle') return { xMin: s.cx - s.r, xMax: s.cx + s.r, zMin: s.cz - s.r, zMax: s.cz + s.r };
  const ex = Math.abs(s.ux) * s.halfLen + Math.abs(s.uz) * s.halfWid;
  const ez = Math.abs(s.uz) * s.halfLen + Math.abs(s.ux) * s.halfWid;
  return { xMin: s.cx - ex, xMax: s.cx + ex, zMin: s.cz - ez, zMax: s.cz + ez };
}

/** Azimuth of (x, z) past the start of a helix, 0 .. 2 pi. */
const turned = (h: Helix, x: number, z: number): number => { const t = (Math.atan2(z - h.cz, x - h.cx) - h.from) % (Math.PI * 2); return t < 0 ? t + Math.PI * 2 : t; };

export function inRegion(r: Region, x: number, z: number): boolean {
  if (x < r.xMin || x > r.xMax || z < r.zMin || z > r.zMax) return false;
  if (r.circle && !inShape(r.circle, x, z)) return false;
  if (r.obb && !inShape(r.obb, x, z)) return false;
  if (r.helix && turned(r.helix, x, z) > r.helix.to - r.helix.from) return false;
  if (r.poly && !inShape(r.poly, x, z)) return false;
  if (r.path) {
    const q = onPath(r.path.pts, x, z);
    if (!q || q.d2 > r.path.half * r.path.half) return false;
  }
  if (r.holes) for (const h of r.holes) if (inShape(h, x, z)) return false;
  return true;
}

export function groundY(r: Region, x: number, z: number): number {
  const h = r.helix;
  if (h) return h.yFrom + (h.yTo - h.yFrom) * Math.min(1, turned(h, x, z) / (h.to - h.from));
  if (r.path) {
    const q = onPath(r.path.pts, x, z);
    if (!q) return r.y;
    const a = r.path.y[q.k]!;
    return a + (r.path.y[q.k + 1]! - a) * q.t;
  }
  const ramp = r.ramp;
  if (!ramp) return r.y;
  const c = ramp.axis === 'x' ? x : z;
  const t = Math.min(1, Math.max(0, (c - ramp.from) / (ramp.to - ramp.from)));
  return ramp.yFrom + (ramp.yTo - ramp.yFrom) * t;
}
