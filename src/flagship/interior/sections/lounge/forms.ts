import * as THREE from 'three';
import { vcross, vdot, vlen, vnorm, vscale, vsub, type Acc, type V2, type V3 } from '../../kit';
import { smoothTri } from '../../shapes';

/**
 * Swept and stacked forms for the Night Lounge: everything in the room follows a curve in plan (the serpentine
 * banquette, the horseshoe bar, the stage and stair edges, the Dome's rim), so one primitive carries most of it: a
 * profile (d off the curve, v up) swept along a plan path with smooth normals and metric UVs.
 */

/** A point of a plan path: position (x, z), unit normal toward the room, distance along the path. */
export interface PathPt {
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
  s: number;
}

/** Path through plan points, normals to the left (+1) or right (-1) of travel. */
export function planPath(pts: readonly V2[], side: 1 | -1): PathPt[] {
  const out: PathPt[] = [];
  let s = 0;
  pts.forEach((p, k) => {
    const a = pts[Math.max(0, k - 1)]!;
    const b = pts[Math.min(pts.length - 1, k + 1)]!;
    if (k > 0) s += Math.hypot(p[0] - pts[k - 1]![0], p[1] - pts[k - 1]![1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.push({ x: p[0], z: p[1], nx: (side * (b[1] - a[1])) / l, nz: (-side * (b[0] - a[0])) / l, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, s });
  });
  return out;
}
/** Points of a dense polyline at equal steps of about `step` metres. */
export function resample(pts: readonly V2[], step: number): V2[] {
  const acc = [0];
  for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
  const L = acc[acc.length - 1]!;
  const n = Math.max(1, Math.round(L / step));
  const out: V2[] = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const t = (L * k) / n;
    while (j + 2 < acc.length && acc[j + 1]! < t) j++;
    const f = (t - acc[j]!) / (acc[j + 1]! - acc[j]! || 1);
    out.push([pts[j]![0] + (pts[j + 1]![0] - pts[j]![0]) * f, pts[j]![1] + (pts[j + 1]![1] - pts[j]![1]) * f]);
  }
  return out;
}
/** Path point at distance s (linear between samples). */
export function pathAt(path: readonly PathPt[], s: number): PathPt {
  const c = Math.max(0, Math.min(path[path.length - 1]!.s, s));
  let k = 0;
  while (k + 2 < path.length && path[k + 1]!.s < c) k++;
  const a = path[k]!, b = path[k + 1]!;
  const f = (c - a.s) / (b.s - a.s || 1);
  const nx = a.nx + (b.nx - a.nx) * f, nz = a.nz + (b.nz - a.nz) * f;
  const l = Math.hypot(nx, nz) || 1;
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, nx: nx / l, nz: nz / l, tx: a.tx + (b.tx - a.tx) * f, tz: a.tz + (b.tz - a.tz) * f, s: c };
}
export const onPath = (p: PathPt, d: number, y: number): V3 => [p.x + p.nx * d, y, p.z + p.nz * d];

/** One smooth stretch of a profile, bottom to top or front to back; `inside`: a point of the solid behind it. */
export interface Run {
  pts: V2[];
  inside: V2;
}
export interface SweepOpts {
  /** Displacement along the surface normal at path distance s and profile parameter t (0..1). */
  puff?(s: number, t: number): number;
  /** Grain up the profile instead of along the path. */
  across?: boolean;
  /** Closed path: the ends share their normals. */
  closed?: boolean;
}

/** Sweep a smooth profile run along a plan path at base height y0. */
export function sweep(acc: Acc, path: readonly PathPt[], y0: number, run: Run, o: SweepOpts = {}): void {
  const m = run.pts.length;
  const n = path.length;
  const v = [0];
  for (let j = 1; j < m; j++) v.push(v[j - 1]! + Math.hypot(run.pts[j]![0] - run.pts[j - 1]![0], run.pts[j]![1] - run.pts[j - 1]![1]));
  const H = v[m - 1]! || 1;
  // profile normals in the (d, v) plane, away from `inside`
  const pn: V2[] = run.pts.map((p, j) => {
    const a = run.pts[Math.max(0, j - 1)]!, b = run.pts[Math.min(m - 1, j + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let q: V2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    if (q[0] * (p[0] - run.inside[0]) + q[1] * (p[1] - run.inside[1]) < 0) q = [-q[0], -q[1]];
    return q;
  });
  const P: V3[][] = path.map((q) =>
    run.pts.map(([d, y], j) => {
      const e = o.puff ? o.puff(q.s, v[j]! / H) : 0;
      return onPath(q, d + pn[j]![0] * e, y0 + y + pn[j]![1] * e);
    }),
  );
  const N: V3[][] = P.map((row, i) =>
    row.map((_, j) => {
      const i0 = i > 0 ? i - 1 : o.closed ? n - 2 : 0;
      const i1 = i < n - 1 ? i + 1 : o.closed ? 1 : n - 1;
      const du = vsub(P[i1]![j]!, P[i0]![j]!);
      const dv = vsub(P[i]![Math.min(m - 1, j + 1)]!, P[i]![Math.max(0, j - 1)]!);
      let c = vcross(du, dv);
      const flat: V3 = [path[i]!.nx * pn[j]![0], pn[j]![1], path[i]!.nz * pn[j]![0]];
      if (vlen(c) < 1e-14) return flat;
      c = vnorm(c);
      return vdot(c, flat) < 0 ? vscale(c, -1) : c;
    }),
  );
  const t = acc.tile;
  const uv = (i: number, j: number): V2 => (o.across ? [v[j]! / t, path[i]!.s / t] : [path[i]!.s / t, v[j]! / t]);
  for (let i = 0; i + 1 < n; i++) {
    for (let j = 0; j + 1 < m; j++) {
      const a = P[i]![j]!, b = P[i + 1]![j]!, c = P[i + 1]![j + 1]!, d = P[i]![j + 1]!;
      const na = N[i]![j]!, nb = N[i + 1]![j]!, nc = N[i + 1]![j + 1]!, nd = N[i]![j + 1]!;
      smoothTri(acc, [a, b, c], [na, nb, nc], [uv(i, j), uv(i + 1, j), uv(i + 1, j + 1)]);
      smoothTri(acc, [a, c, d], [na, nc, nd], [uv(i, j), uv(i + 1, j + 1), uv(i, j + 1)]);
    }
  }
}

/** A flat end closing a swept solid: `outline` is the whole profile (d, v), `dir` +1 at the path's end, -1 at its start. */
export function sweepCap(acc: Acc, p: PathPt, y0: number, outline: readonly V2[], dir: 1 | -1): void {
  const idx = THREE.ShapeUtils.triangulateShape(outline.map(([d, v]) => new THREE.Vector2(d, v)), []);
  const hint: V3 = [p.tx * dir, 0, p.tz * dir];
  for (const tri of idx) acc.poly(tri.map((k) => onPath(p, outline[k]![0], y0 + outline[k]![1])), hint);
}
/** Horizontal strips between two x(z) curves: a floor, ledge or soffit with curved edges. */
export function strips(acc: Acc, zs: readonly number[], x0: (z: number) => number, x1: (z: number) => number, y: number, up: boolean): void {
  for (let k = 0; k + 1 < zs.length; k++) {
    const a = zs[k]!, b = zs[k + 1]!;
    const p: V3[] = [[x0(a), y, a], [x1(a), y, a], [x1(b), y, b], [x0(b), y, b]];
    if (p[1]![0] - p[0]![0] < 1e-5 && p[2]![0] - p[3]![0] < 1e-5) continue;
    acc.poly(p, [0, up ? 1 : -1, 0]);
  }
}
/** Horizontal strips between two z(x) curves. */
export function stripsX(acc: Acc, xs: readonly number[], z0: (x: number) => number, z1: (x: number) => number, y: number, up: boolean): void {
  for (let k = 0; k + 1 < xs.length; k++) {
    const a = xs[k]!, b = xs[k + 1]!;
    acc.poly([[a, y, z0(a)], [a, y, z1(a)], [b, y, z1(b)], [b, y, z0(b)]], [0, up ? 1 : -1, 0]);
  }
}
export const steps = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step - 1e-9));
  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
};

/** A disc or ring sector facing up or down. */
export function disc(acc: Acc, cx: number, y: number, cz: number, r0: number, r1: number, up: boolean, seg = 32): void {
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * 2 * Math.PI, b = ((k + 1) / seg) * 2 * Math.PI;
    const p = (r: number, t: number): V3 => [cx + r * Math.cos(t), y, cz + r * Math.sin(t)];
    const pts = r0 < 1e-6 ? [[cx, y, cz] as V3, p(r1, a), p(r1, b)] : [p(r0, a), p(r1, a), p(r1, b), p(r0, b)];
    acc.poly(pts, [0, up ? 1 : -1, 0]);
  }
}

/** Deterministic small variations. */
export function rng(seed: number): () => number {
  let s = Math.max(1, Math.floor(seed) % 2147483647);
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
