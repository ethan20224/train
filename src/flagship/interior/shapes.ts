import { Acc, UP, vadd, vavg, vcross, vdot, vlen, vlerp, vnorm, vscale, vsub, type V2, type V3 } from './kit';

/**
 * Curved and soft forms for the furnished sections (Phase 3 Task 4): smooth parametric surfaces, swept tubes, turned
 * forms with metric UVs, rounded boxes with a crown (cushions, leather cases) and a local-frame accumulator so a piece
 * of furniture is drawn once in its own axes and placed anywhere, its grain and weave turning with it.
 */

const sliver = (a: V3, b: V3, c: V3): boolean => {
  const l = Math.max(vlen(vsub(a, b)), vlen(vsub(b, c)), vlen(vsub(c, a)));
  const area2 = vlen(vcross(vsub(b, a), vsub(c, a)));
  return l < 1e-7 || area2 < 3e-8 || area2 / (l * l) < 2e-3;
};

/** One smooth triangle: dropped when degenerate, flat-shaded where the surface folds away from its normals. */
export function smoothTri(acc: Acc, p: V3[], n: V3[], uv: V2[]): void {
  const [a, b, c] = p as [V3, V3, V3];
  if (sliver(a, b, c)) return;
  const hint = vavg(n);
  const f = vnorm(vcross(vsub(b, a), vsub(c, a)));
  const agree = Math.abs(vdot(f, vnorm(hint)));
  if (agree < 0.6) acc.uvPoly(p, uv, hint);
  else acc.uvPoly(p, uv, hint, n);
}

export interface GridOpts {
  /** Parameter stations (default: uniform in 0..1). */
  us?: number[];
  vs?: number[];
  uv?(u: number, v: number, p: V3): V2;
  /** Which way is out at a point; without it the surface is taken as closed and oriented by its signed volume. */
  out?(p: V3, u: number, v: number): V3;
  /** Analytic normal (else central differences). */
  normal?(u: number, v: number): V3;
  /** Drop a cell (asked for its four corners, then for each of its triangles). */
  skip?(pts: V3[]): boolean;
}
const range = (n: number, a = 0, b = 1): number[] => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

/** A smooth surface p(u, v) over a grid of nu x nv cells. */
export function surface(acc: Acc, fn: (u: number, v: number) => V3, nu: number, nv: number, o: GridOpts = {}): void {
  const us = o.us ?? range(nu);
  const vs = o.vs ?? range(nv);
  const P: V3[][] = us.map((u) => vs.map((v) => fn(u, v)));
  const uSpan = us[us.length - 1]! - us[0]!;
  const vSpan = vs[vs.length - 1]! - vs[0]!;
  const numeric = (u: number, v: number): V3 => {
    for (const k of [1, 6, 30]) {
      const eu = uSpan * 2e-4 * k;
      const ev = vSpan * 2e-4 * k;
      const cl = (x: number, s: number[]): number => Math.min(s[s.length - 1]!, Math.max(s[0]!, x));
      const uu = k > 1 ? cl(u, [us[0]! + eu, us[us.length - 1]! - eu]) : u;
      const vv = k > 1 ? cl(v, [vs[0]! + ev, vs[vs.length - 1]! - ev]) : v;
      const du = vsub(fn(cl(uu + eu, us), vv), fn(cl(uu - eu, us), vv));
      const dv = vsub(fn(uu, cl(vv + ev, vs)), fn(uu, cl(vv - ev, vs)));
      const c = vcross(du, dv);
      if (vlen(c) > 1e-6 * vlen(du) * vlen(dv) && vlen(c) > 1e-16) return vnorm(c);
    }
    return UP;
  };
  const Nn: V3[][] = us.map((u) => vs.map((v) => (o.normal ?? numeric)(u, v)));
  let sign = 1;
  if (!o.normal) {
    if (o.out) {
      let s = 0;
      us.forEach((u, i) => vs.forEach((v, j) => (s += vdot(Nn[i]![j]!, o.out!(P[i]![j]!, u, v)))));
      sign = s < 0 ? -1 : 1;
    } else {
      let vol = 0;
      for (let i = 0; i + 1 < us.length; i++) {
        for (let j = 0; j + 1 < vs.length; j++) {
          const a = P[i]![j]!, b = P[i + 1]![j]!, c = P[i + 1]![j + 1]!, d = P[i]![j + 1]!;
          vol += vdot(a, vcross(b, c)) + vdot(a, vcross(c, d));
        }
      }
      sign = vol < 0 ? -1 : 1;
    }
  }
  if (sign < 0) for (const r of Nn) for (let j = 0; j < r.length; j++) r[j] = vscale(r[j]!, -1);
  const uvAt = (i: number, j: number): V2 => (o.uv ? o.uv(us[i]!, vs[j]!, P[i]![j]!) : [us[i]!, vs[j]!]);
  for (let i = 0; i + 1 < us.length; i++) {
    for (let j = 0; j + 1 < vs.length; j++) {
      const id: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const p = id.map(([a, b]) => P[a]![b]!);
      if (o.skip?.(p)) continue;
      const n = id.map(([a, b]) => Nn[a]![b]!);
      const t = id.map(([a, b]) => uvAt(a, b));
      for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]] as const) {
        const q = [p[a]!, p[b]!, p[c]!];
        if (!o.skip?.(q)) smoothTri(acc, q, [n[a]!, n[b]!, n[c]!], [t[a]!, t[b]!, t[c]!]);
      }
    }
  }
}

/** Accumulator in a local frame: rotates (yaw, then an optional tilt about local x) and translates into `target`. */
export class LocalAcc extends Acc {
  private readonly c: number;
  private readonly s: number;
  private readonly ct: number;
  private readonly st: number;
  /** Local axis the grain runs along for flat faces (0 x, 1 y, 2 z). */
  grain: 0 | 1 | 2 = 0;
  /** UV offset (tiles), so equal pieces do not carry equal figure. */
  shift: V2 = [0, 0];
  constructor(readonly target: Acc, readonly at: V3, yaw = 0, tilt = 0) {
    super(target.tile);
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
    this.ct = Math.cos(tilt);
    this.st = Math.sin(tilt);
  }
  dir(p: V3): V3 {
    const y = p[1] * this.ct - p[2] * this.st;
    const z = p[1] * this.st + p[2] * this.ct;
    return [p[0] * this.c + z * this.s, y, -p[0] * this.s + z * this.c];
  }
  pos(p: V3): V3 {
    return vadd(this.at, this.dir(p));
  }
  override poly(pts: V3[], hint: V3): void {
    const n = [Math.abs(hint[0]), Math.abs(hint[1]), Math.abs(hint[2])];
    let c: V3 = [0, 0, 0];
    for (let i = 1; i + 1 < pts.length; i++) c = vadd(c, vcross(vsub(pts[i]!, pts[0]!), vsub(pts[i + 1]!, pts[0]!)));
    if (vlen(c) > 1e-12) for (let k = 0; k < 3; k++) n[k] = Math.abs(c[k]!);
    const nx = n[0]! >= n[1]! && n[0]! >= n[2]! ? 0 : n[1]! >= n[2]! ? 1 : 2;
    const g = this.grain !== nx ? this.grain : (nx + 1) % 3;
    const o = 3 - nx - g;
    const t = this.tile;
    this.target.uvPoly(pts.map((p) => this.pos(p)), pts.map((p) => [p[g]! / t + this.shift[0], p[o]! / t + this.shift[1]]), this.dir(hint));
  }
  override uvPoly(pts: V3[], uvs: V2[], hint: V3, nors?: V3[]): void {
    this.target.uvPoly(pts.map((p) => this.pos(p)), uvs.map((q) => [q[0] + this.shift[0], q[1] + this.shift[1]]), this.dir(hint), nors?.map((q) => this.dir(q)));
  }
}

/** Orthonormal frames carried along a polyline without twist. */
export function frames(pts: V3[], up0: V3 = UP): { t: V3; n: V3; b: V3 }[] {
  const T = pts.map((_, i) => vnorm(vsub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)));
  let n = vsub(up0, vscale(T[0]!, vdot(up0, T[0]!)));
  if (vlen(n) < 1e-3) n = vcross([1, 0, 0], T[0]!);
  if (vlen(n) < 1e-3) n = vcross([0, 0, 1], T[0]!);
  n = vnorm(n);
  return T.map((t) => {
    n = vnorm(vsub(n, vscale(t, vdot(n, t))));
    return { t, n, b: vcross(t, n) };
  });
}

/** A round tube along a polyline (smooth), radius constant or per point; ends closed with flat caps. */
export function sweepTube(acc: Acc, pts: V3[], r: number | ((k: number) => number), n = 10, caps: [boolean, boolean] = [true, true], closed = false): void {
  const F = frames(pts);
  const R = (k: number): number => (typeof r === 'number' ? r : r(k));
  const ring = (k: number): { p: V3; n: V3 }[] =>
    Array.from({ length: n }, (_, j) => {
      const a = (j / n) * Math.PI * 2;
      const d = vadd(vscale(F[k]!.n, Math.cos(a)), vscale(F[k]!.b, Math.sin(a)));
      return { p: vadd(pts[k]!, vscale(d, R(k))), n: d };
    });
  let len = 0;
  const rings = pts.map((_, k) => ring(k));
  if (closed) rings[rings.length - 1] = rings[0]!;
  for (let k = 0; k + 1 < pts.length; k++) {
    const l2 = len + vlen(vsub(pts[k + 1]!, pts[k]!));
    const A = rings[k]!;
    const B = rings[k + 1]!;
    // a closed loop may come round with a rotated ring: match by the nearest vertex
    let off = 0;
    if (closed && k + 2 === pts.length) {
      let best = Infinity;
      for (let j = 0; j < n; j++) {
        const d = vlen(vsub(vadd(pts[k + 1]!, vscale(A[0]!.n, R(k))), B[j]!.p));
        if (d < best) { best = d; off = j; }
      }
    }
    const t = acc.tile;
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      const c0 = (j / n) * 2 * Math.PI * R(k) / t;
      const c1 = ((j + 1) / n) * 2 * Math.PI * R(k) / t;
      const a = A[j]!, b = A[j1]!, c = B[(j1 + off) % n]!, d = B[(j + off) % n]!;
      smoothTri(acc, [a.p, b.p, c.p], [a.n, b.n, c.n], [[len / t, c0], [len / t, c1], [l2 / t, c1]]);
      smoothTri(acc, [a.p, c.p, d.p], [a.n, c.n, d.n], [[len / t, c0], [l2 / t, c1], [l2 / t, c0]]);
    }
    len = l2;
  }
  if (closed) return;
  if (caps[0]) acc.poly(rings[0]!.map((v) => v.p), vscale(F[0]!.t, -1));
  if (caps[1]) acc.poly(rings[rings.length - 1]!.map((v) => v.p), F[F.length - 1]!.t);
}

/** Catmull-Rom through the points, `n` steps per span. */
export function spline(pts: V3[], n = 6, closed = false): V3[] {
  const out: V3[] = [];
  const N = pts.length;
  const at = (i: number): V3 => (closed ? pts[((i % N) + N) % N]! : pts[Math.max(0, Math.min(N - 1, i))]!);
  const spans = closed ? N : N - 1;
  for (let i = 0; i < spans; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const c = (a: number): number => 0.5 * (2 * p1[a]! + (p2[a]! - p0[a]!) * t + (2 * p0[a]! - 5 * p1[a]! + 4 * p2[a]! - p3[a]!) * t * t + (3 * p1[a]! - p0[a]! - 3 * p2[a]! + p3[a]!) * t * t * t);
      out.push([c(0), c(1), c(2)]);
    }
  }
  out.push(closed ? out[0]! : at(N - 1));
  return out;
}

/**
 * A turned form about the vertical through (cx, y0, cz) with metric UVs: near-horizontal bands are mapped flat (a
 * table top keeps straight grain), the rest wraps. `prof` lists (radius, height); a corner sharper than 40 degrees
 * stays crisp.
 */
export function turned(acc: Acc, cx: number, y0: number, cz: number, prof: V2[], seg = 32): void {
  const n = prof.length;
  const segN = (k: number): V2 => {
    const dr = prof[k + 1]![0] - prof[k]![0];
    const dy = prof[k + 1]![1] - prof[k]![1];
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  };
  const join = (a: V2, b: V2 | null): V2 => {
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.77) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  let arc = 0;
  const t = acc.tile;
  for (let k = 0; k + 1 < n; k++) {
    const [ra, ya] = prof[k]!;
    const [rb, yb] = prof[k + 1]!;
    const l = Math.hypot(rb - ra, yb - ya);
    if (l < 1e-9) continue;
    const s = segN(k);
    const na = join(s, k > 0 ? segN(k - 1) : null);
    const nb = join(s, k + 2 < n ? segN(k + 1) : null);
    const flat = Math.abs(s[1]) > 0.8;
    const rm = Math.max(ra, rb);
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * 2 * Math.PI;
      const a1 = ((j + 1) / seg) * 2 * Math.PI;
      const pt = (r: number, y: number, a: number): V3 => [cx + r * Math.cos(a), y0 + y, cz + r * Math.sin(a)];
      const nv = (q: V2, a: number): V3 => vnorm([q[0] * Math.cos(a), q[1], q[0] * Math.sin(a)]);
      const uv = (r: number, a: number, v: number): V2 => (flat ? [(r * Math.cos(a)) / t, (r * Math.sin(a)) / t] : [(a * rm) / t, v / t]);
      const p: V3[] = [pt(ra, ya, a0), pt(ra, ya, a1), pt(rb, yb, a1), pt(rb, yb, a0)];
      const q: V3[] = [nv(na, a0), nv(na, a1), nv(nb, a1), nv(nb, a0)];
      const u: V2[] = [uv(ra, a0, arc), uv(ra, a1, arc), uv(rb, a1, arc + l), uv(rb, a0, arc + l)];
      smoothTri(acc, [p[0]!, p[1]!, p[2]!], [q[0]!, q[1]!, q[2]!], [u[0]!, u[1]!, u[2]!]);
      smoothTri(acc, [p[0]!, p[2]!, p[3]!], [q[0]!, q[2]!, q[3]!], [u[0]!, u[2]!, u[3]!]);
    }
    arc += l;
  }
}

export interface SoftOpts {
  /** Swell of the faces along x, y, z (m) at their centres. */
  crown?: V3;
  /** Cells across the flat of a face / round a corner. */
  seg?: number;
  round?: number;
  /** Faces never emitted. */
  omit?: ('x-' | 'x+' | 'y-' | 'y+' | 'z-' | 'z+')[];
  /** Metres of a slow uneven swell (hand-filled cushions). */
  wobble?: number;
  /** Axis the grain / weave runs along. */
  grain?: 0 | 1 | 2;
}
/** A box with fully rounded edges and softly crowned faces, centred on `c`; smooth normals throughout. */
export function softBox(acc: Acc, c: V3, size: V3, r: number, o: SoftOpts = {}): void {
  const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2];
  const R = Math.min(r, h[0] - 1e-4, h[1] - 1e-4, h[2] - 1e-4);
  const seg = o.seg ?? 4;
  const rn = o.round ?? 3;
  const t = acc.tile;
  const crown = o.crown ?? [0, 0, 0];
  const stations = (H: number): number[] => {
    const f = H - R;
    const edge = Array.from({ length: rn }, (_, k) => f + R * Math.tan(((k + 1) / rn) * (Math.PI / 4)));
    const mid = f > 1e-3 ? Array.from({ length: seg + 1 }, (_, k) => -f + (2 * f * k) / seg) : [0];
    return [...edge.map((v) => -v).reverse(), ...mid, ...edge];
  };
  const w = o.wobble ?? 0;
  const wob = (p: V3): number => (w ? w * (Math.sin(p[0] * 9.1 + c[2] * 7) * Math.sin(p[2] * 7.7 + c[0] * 5) + 0.5 * Math.sin(p[0] * 17 + p[2] * 13)) : 0);
  for (let a = 0 as 0 | 1 | 2; a < 3; a++) {
    const b = ((a + 1) % 3) as 0 | 1 | 2;
    const d = ((a + 2) % 3) as 0 | 1 | 2;
    for (const s of [-1, 1] as const) {
      const name = `${'xyz'[a]}${s > 0 ? '+' : '-'}` as 'x-';
      if (o.omit?.includes(name)) continue;
      const base = (u: number, v: number): { p: V3; n: V3 } => {
        const p: V3 = [0, 0, 0];
        p[a] = s * h[a];
        p[b] = u;
        p[d] = v;
        const q: V3 = [0, 1, 2].map((k) => Math.max(-(h[k]! - R), Math.min(h[k]! - R, p[k]!))) as V3;
        const n = vnorm(vsub(p, q));
        return { p: vadd(q, vscale(n, R)), n };
      };
      const puff = (u: number, v: number): number => {
        const g = (x: number, H: number): number => Math.max(0, 1 - (x / H) * (x / H)) ** 2;
        const k = g(u, h[b]) * g(v, h[d]);
        const q = base(u, v).p;
        return k * (crown[a]! + wob(q));
      };
      const fn = (u: number, v: number): V3 => {
        const q = base(u, v).p;
        const e: V3 = [0, 0, 0];
        e[a] = s * puff(u, v);
        return vadd(c, vadd(q, e));
      };
      const g = o.grain ?? 0;
      const normal = (u: number, v: number): V3 => {
        const e = 1e-3;
        const n = [...base(u, v).n] as V3;
        n[b] -= (puff(u + e, v) - puff(u - e, v)) / (2 * e);
        n[d] -= (puff(u, v + e) - puff(u, v - e)) / (2 * e);
        return vnorm(n);
      };
      const ga = g === a ? b : g;
      surface(acc, fn, 0, 0, {
        us: stations(h[b]),
        vs: stations(h[d]),
        normal,
        uv: (u, v) => (ga === b ? [u / t + c[0] * 3.1, v / t + c[1] * 2.3] : [v / t + c[0] * 3.1, u / t + c[1] * 2.3]),
      });
    }
  }
}

export { vlerp };
