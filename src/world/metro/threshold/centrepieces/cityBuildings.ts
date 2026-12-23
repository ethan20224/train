import type * as THREE from 'three';
import { rng } from '../../../concourse/geo';
import { THRESHOLD_CENTREPIECES } from '../../../../layoutMetro';
import { HALF_DEPTH, HALF_LEN, HUB, toWorld, type Side } from './cityModel';
import { Bag, type Paint } from './kit';

/**
 * The bronze city on the street plate of one half, about 1:500: a Manhattan grid of long blocks between avenues, set back in tiers under
 * Art Deco crowns, with towers of cast glass round bronze cores among them. The west half has the old low town across the river, the
 * suspension bridge, the piers and the downtown cluster; the east half the Grand Hall, low among the midtown towers, and the park.
 * Plan coordinates (p, q) are metres along and across the half; polygons run counter-clockwise from above.
 */
type P = readonly [number, number];
type V = [number, number, number];
type Rect = readonly [number, number, number, number]; // p0, q0, p1, q1
const H0 = THRESHOLD_CENTREPIECES.city.streetH;
/** Free margin between the city and the glass. */
const EDGE = 0.1, D1 = HALF_DEPTH - EDGE;
export const RIVER = { p0: 1.42, p1: 2.72, drop: 0.02 } as const;
const HALL = { a: (HUB.u - 0.5) * 2 * HALF_LEN, half: 0.255, b0: 0.64, b1: 1.54 } as const;
/** Ground kept clear of the grid: the Hall with its square, and the park. */
const HALL_ZONE: Rect = [HALL.a - 0.42, 0, HALL.a + 0.42, 1.98], PARK: Rect = [4.72, 0.86, 6.55, 1.9];
/** Street grid: pitch and street width along the half, avenue pitch and width across it. */
const GRID = { street: 0.205, streetW: 0.032, avenue: 0.434, avenueW: 0.052 } as const;
/** The slanting avenue that cuts the grid into wedge blocks. */
const SLANT = { at: [3.6, 1.4] as P, angle: 0.3, w: 0.05 } as const;

const STONE: Paint = { c: [0.43, 0.275, 0.14], m: 0.95, r: 0.38 };
const ROOF: Paint = { c: [0.085, 0.068, 0.054], m: 0.85, r: 0.42 };
const ROOF_GREEN: Paint = { c: [0.085, 0.135, 0.11], m: 0.6, r: 0.5 };
const PAVE: Paint = { c: [0.13, 0.092, 0.058], m: 0.85, r: 0.45 };
const GOLD: Paint = { c: [0.8, 0.6, 0.32], m: 1, r: 0.2 };
const GOLD_DARK: Paint = { c: [0.46, 0.32, 0.165], m: 1, r: 0.3 };
/** The bright alloy of the arched crown. */
const NICKEL: Paint = { c: [0.56, 0.5, 0.4], m: 1, r: 0.2 };
const CURTAIN: Paint = { c: [0.07, 0.075, 0.068], m: 0.75, r: 0.12 };
const PATINA: Paint = { c: [0.12, 0.22, 0.17], m: 0.55, r: 0.55 };
const LEAF: Paint = { c: [0.075, 0.12, 0.055], m: 0.4, r: 0.6 };
const GLOW: Paint = { c: [1, 0.68, 0.36], m: 0, r: 0.5, glow: 0.62 };
const WALL = STONE;
/** Cast glass: colour and opacity. */
const CAST = [0.12, 0.23, 0.2, 0.6] as const;

const area = (g: readonly P[]): number => { let s = 0; for (let i = 0; i < g.length; i++) { const a = g[i]!, b = g[(i + 1) % g.length]!; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const centre = (g: readonly P[]): P => [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length];
/** Part of a convex polygon with n . p <= c. */
function clip(g: readonly P[], nx: number, ny: number, c: number): P[] {
  const out: P[] = [], d = (p: P): number => nx * p[0] + ny * p[1] - c;
  for (let i = 0; i < g.length; i++) {
    const a = g[i]!, b = g[(i + 1) % g.length]!, da = d(a), db = d(b);
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
/** Two parts of a polygon either side of a gap of width `w` through `at`, square to `n`. */
const cut = (g: readonly P[], at: P, n: P, w: number, min = 0.0012): P[][] => { const c = at[0] * n[0] + at[1] * n[1]; return [clip(g, n[0], n[1], c - w / 2), clip(g, -n[0], -n[1], -c - w / 2)].map(tidy).filter((k) => k.length >= 3 && area(k) > min); };
/** Drops corners closer than 12 mm to the next, which would make slivers. */
const tidy = (g: readonly P[]): P[] => g.filter((p, i) => { const q = g[(i + 1) % g.length]!; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.012; });
/** Polygon moved inward by `d`, corner by corner; null when an edge would vanish. */
function inset(g: readonly P[], d: number): P[] | null {
  const n = g.length, out: P[] = [];
  const E = g.map((a, i) => { const b = g[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as P, a, l }; });
  for (let i = 0; i < n; i++) {
    const e0 = E[(i + n - 1) % n]!, e1 = E[i]!, x = e0.d[0] * e1.d[1] - e0.d[1] * e1.d[0];
    const p1: P = [e1.a[0] - e1.d[1] * d, e1.a[1] + e1.d[0] * d];
    if (Math.abs(x) < 0.05) { out.push(p1); continue; }
    const p0: P = [e0.a[0] - e0.d[1] * d, e0.a[1] + e0.d[0] * d], t = ((p1[0] - p0[0]) * e1.d[1] - (p1[1] - p0[1]) * e1.d[0]) / x;
    out.push([p0[0] + e0.d[0] * t, p0[1] + e0.d[1] * t]);
  }
  for (let i = 0; i < n; i++) { const a = out[i]!, b = out[(i + 1) % n]!; if ((b[0] - a[0]) * E[i]!.d[0] + (b[1] - a[1]) * E[i]!.d[1] < 0.008) return null; }
  return out;
}
const box = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const about = (c: P, hx: number, hy: number): P[] => box(c[0] - hx, c[1] - hy, c[0] + hx, c[1] + hy);
/** What is left of a block beside a zone kept clear: its largest side piece. */
function beside(g: readonly P[], z: Rect): P[] | null {
  const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]);
  if (Math.max(...xs) <= z[0] || Math.min(...xs) >= z[2] || Math.max(...ys) <= z[1] || Math.min(...ys) >= z[3]) return [...g];
  const best = [clip(g, 1, 0, z[0]), clip(g, -1, 0, -z[2]), clip(g, 0, 1, z[1]), clip(g, 0, -1, -z[3])].map(tidy).filter((k) => k.length >= 3).sort((a, b) => area(b) - area(a))[0];
  return best && area(best) > 0.006 ? best : null;
}

export interface GlassFace { readonly pts: V[]; readonly c: readonly [number, number, number, number] }
export function buildCityHalf(side: Side): { geometry: THREE.BufferGeometry; triangles: number; cast: GlassFace[] } {
  const bag = new Bag(), rnd = rng(side === 'west' ? 1811 : 1930), cast: GlassFace[] = [];
  const W = (p: P, h: number): V => toWorld(side, p[0], p[1], H0 + h);
  const tone = (p: Paint, k: number): Paint => ({ ...p, c: [p.c[0] * k, p.c[1] * k, p.c[2] * k] });
  const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // ---- masses ------------------------------------------------------------------------------------------------------------------
  /** Upright prism on a polygon, darker toward the street; `lit` gives its walls windows. */
  const prism = (g: readonly P[], h0: number, h1: number, wall: Paint, top: Paint | null, lit = false): void => {
    let u = Math.floor(rnd() * 900) * 0.008;
    const foot = 0.45 + 0.55 * Math.min(1, h0 / 0.12);
    for (let i = 0; i < g.length; i++) {
      const a = g[i]!, b = g[(i + 1) % g.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.min(1, foot + (h1 - h0) * 5);
      bag.face([W(a, h0), W(b, h0), W(b, h1), W(a, h1)], wall, [foot, foot, k, k], lit ? [[u, h0], [u + l, h0], [u + l, h1], [u, h1]] : undefined);
      u += Math.ceil(l / 0.008 + 1) * 0.008;
    }
    if (top) bag.face(g.map((p) => W(p, h1)), top);
  };
  /** Turned solid (domes, drums, spires) at a plan point: rings of (radius, height). */
  const turned = (c: P, rings: ReadonlyArray<readonly [number, number]>, paint: Paint, n = 16, turn = 0): void => {
    const at = (r: number, h: number, i: number): V => { const t = turn + (i / n) * 2 * Math.PI; return W([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)], h); };
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
      const [r0, h0] = rings[k]!, [r1, h1] = rings[k + 1]!;
      const f = [at(r0, h0, i), at(r0, h0, i + 1), ...(r1 > 1e-4 ? [at(r1, h1, i + 1)] : []), at(r1, h1, i)];
      bag.face(r0 > 1e-4 ? f : [f[0]!, f[f.length - 2]!, f[f.length - 1]!], paint);
    }
  };
  /** Slim upright fins along every wall of a polygon: the piers that carry the eye up a Deco tower. */
  const fins = (g: readonly P[], h0: number, h1: number, pitch: number, paint: Paint, d = 0.004, w = 0.005): void => {
    for (let i = 0; i < g.length; i++) {
      const a = g[i]!, b = g[(i + 1) % g.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), e: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: P = [e[1], -e[0]], m = Math.max(1, Math.round(l / pitch));
      for (let k = 0; k <= m; k++) {
        const s = Math.min(l - w / 2, Math.max(w / 2, (l * k) / m)), q = (x: number, y: number): P => [a[0] + e[0] * (s + x) + n[0] * y, a[1] + e[1] * (s + x) + n[1] * y];
        const A = q(-w / 2, 0), B = q(-w / 2, d), C = q(w / 2, d), D = q(w / 2, 0);
        bag.face([W(A, h0), W(B, h0), W(B, h1), W(A, h1)], paint); bag.face([W(B, h0), W(C, h0), W(C, h1), W(B, h1)], paint, [0.7, 0.7, 1, 1]); bag.face([W(C, h0), W(D, h0), W(D, h1), W(C, h1)], paint);
        bag.face([W(A, h1), W(B, h1), W(C, h1), W(D, h1)], paint);
      }
    }
  };
  /** Pyramid roof on a polygon. */
  const hip = (g: readonly P[], h0: number, h1: number, paint: Paint): void => { const c = centre(g); g.forEach((a, i) => bag.face([W(a, h0), W(g[(i + 1) % g.length]!, h0), W(c, h1)], paint)); };
  const wire = (pts: readonly V[], r: number, paint: Paint): void => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V, l = Math.hypot(...d) || 1;
      const u: V = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0], s: V = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], sl = Math.hypot(...s), sn = s.map((x) => x / sl) as V;
      const t: V = [(sn[1] * d[2] - sn[2] * d[1]) / l, (sn[2] * d[0] - sn[0] * d[2]) / l, (sn[0] * d[1] - sn[1] * d[0]) / l];
      const at = (p: V, k: number): V => { const c = Math.cos((k * Math.PI) / 2) * r, e = Math.sin((k * Math.PI) / 2) * r; return [p[0] + sn[0] * c + t[0] * e, p[1] + sn[1] * c + t[1] * e, p[2] + sn[2] * c + t[2] * e]; };
      for (let k = 0; k < 4; k++) bag.face([at(a, k), at(b, k), at(b, k + 1), at(a, k + 1)], { ...paint, thin: r });
    }
  };
  /** Barrel roof along q over [x0, x1], springing at h, crown `rise` higher; ribs every `pitch`; its two ends closed. */
  const barrel = (x0: number, x1: number, q0: number, q1: number, h: number, rise: number, roof: Paint, rib: Paint, ribs: number, end: Paint | null): void => {
    const n = 14, xm = (x0 + x1) / 2, r = (x1 - x0) / 2, m = Math.max(1, ribs * 2 - 1);
    const at = (i: number, q: number, g = 0): V => { const t = Math.PI * (1 - i / n); return W([xm + (r + g) * Math.cos(t), q], h + (rise + g) * Math.sin(t)); };
    for (let k = 0; k < m; k++) {
      const a = q0 + ((q1 - q0) * k) / m, b = q0 + ((q1 - q0) * (k + 1)) / m, raised = k % 2 === 0 && ribs > 1, g = raised ? 0.006 : 0;
      for (let i = 0; i < n; i++) bag.face([at(i, a, g), at(i + 1, a, g), at(i + 1, b, g), at(i, b, g)], raised ? rib : roof);
      if (raised) for (const [q, s] of [[a, 0], [b, 1]] as const) for (let i = 0; i < n; i++) bag.face(s ? [at(i, q), at(i, q, g), at(i + 1, q, g), at(i + 1, q)] : [at(i, q), at(i + 1, q), at(i + 1, q, g), at(i, q, g)], rib);
    }
    if (end) { bag.face([...Array.from({ length: n + 1 }, (_, i) => at(n - i, q0))], end); bag.face([...Array.from({ length: n + 1 }, (_, i) => at(i, q1))], end); }
  };
  const tree = (c: P, r: number): void => { const h = 0.004; turned(c, [[r * 0.5, h], [r, h + r * 0.9], [r * 0.7, h + r * 1.7], [0, h + r * 2.1]], tone(LEAF, 0.8 + 0.5 * rnd()), 6); };
  /** The timber water tank on its frame that stands on every other New York roof. */
  const tank = (c: P, h: number): void => { const r = 0.0065 + 0.002 * rnd(); turned(c, [[r * 0.6, h], [r * 0.6, h + 0.006], [r, h + 0.0065], [r, h + 0.019], [r * 1.12, h + 0.0195], [0, h + 0.027]], tone(ROOF, 1.7), 8); };

  // ---- terraces ------------------------------------------------------------------------------------------------------------------
  const terrace = (block: readonly P[], base: number): void => {
    const pave = inset(block, 0.004) ?? [...block];
    prism(pave, 0, 0.005, PAVE, tone(PAVE, 1.25));
    const outer = inset(pave, 0.012);
    if (!outer) return;
    const inner = inset(outer, 0.062);
    const roofTone = 0.75 + 0.6 * rnd(), cover = rnd() < 0.24 ? ROOF_GREEN : ROOF;
    if (!inner || area(inner) < 0.0016) { // too small for a court: one hipped building
      const h = base * (0.85 + 0.3 * rnd()), up = inset(outer, 0.016);
      prism(outer, 0.005, h, tone(WALL, 0.85 + 0.3 * rnd()), up ? null : cover, true);
      if (up) { for (let i = 0; i < outer.length; i++) { const j = (i + 1) % outer.length; bag.face([W(outer[i]!, h), W(outer[j]!, h), W(up[j]!, h + 0.017), W(up[i]!, h + 0.017)], tone(cover, roofTone)); } bag.face(up.map((p) => W(p, h + 0.017)), tone(cover, roofTone * 1.2)); }
      return;
    }
    const lots: Array<{ a: P; b: P; ai: P; bi: P; h: number; k: number }> = [];
    outer.forEach((a, i) => {
      const j = (i + 1) % outer.length, b = outer[j]!, ai = inner[i]!, bi = inner[j]!, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.082));
      for (let k = 0; k < n; k++) lots.push({ a: lerp(a, b, k / n), b: lerp(a, b, (k + 1) / n), ai: lerp(ai, bi, k / n), bi: lerp(ai, bi, (k + 1) / n), h: base + (rnd() - 0.5) * 0.016 + (rnd() < 0.05 ? 0.022 : 0), k: 0.8 + 0.42 * rnd() });
    });
    const MAN = 0.021, RIDGE = 0.03;
    lots.forEach((L, i) => {
      const { a, b, ai, bi, h } = L, wall = tone(WALL, L.k), roof = tone(cover, roofTone * (0.85 + 0.3 * L.k)), u = rnd() * 7, w = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const uv = (l: number): P[] => [[u, 0.005], [u + l, 0.005], [u + l, h], [u, h]];
      bag.face([W(a, 0.005), W(b, 0.005), W(b, h), W(a, h)], wall, [0.5, 0.5, 1, 1], uv(w));
      bag.face([W(bi, 0.005), W(ai, 0.005), W(ai, h), W(bi, h)], wall, [0.22, 0.22, 0.75, 0.75], uv(w * 0.7));
      // cornice, then the mansard: a steep skirt either side and a low pitch to the ridge
      const out = (p: P, q: P, d: number): P => lerp(p, q, -d / 0.062);
      const ao = out(a, ai, 0.004), bo = out(b, bi, 0.004);
      bag.face([W(ao, h - 0.004), W(bo, h - 0.004), W(bo, h), W(ao, h)], tone(WALL, L.k * 1.25));
      bag.face([W(ao, h), W(bo, h), W(b, h + 0.0005), W(a, h + 0.0005)], tone(WALL, L.k * 1.1));
      const s = [0.17, 0.5, 0.83] as const, A = s.map((t) => lerp(a, ai, t)), B = s.map((t) => lerp(b, bi, t));
      bag.face([W(a, h), W(b, h), W(B[0]!, h + MAN), W(A[0]!, h + MAN)], roof, [0.8, 0.8, 1, 1]);
      bag.face([W(A[0]!, h + MAN), W(B[0]!, h + MAN), W(B[1]!, h + RIDGE), W(A[1]!, h + RIDGE)], tone(roof, 1.3));
      bag.face([W(A[1]!, h + RIDGE), W(B[1]!, h + RIDGE), W(B[2]!, h + MAN), W(A[2]!, h + MAN)], tone(roof, 1.3));
      bag.face([W(A[2]!, h + MAN), W(B[2]!, h + MAN), W(bi, h), W(ai, h)], roof);
      // party walls show only where the neighbour is lower
      const next = lots[(i + 1) % lots.length]!, prev = lots[(i + lots.length - 1) % lots.length]!;
      if (next.h < h - 0.002) bag.face([W(b, next.h), W(bi, next.h), W(bi, h), W(B[2]!, h + MAN), W(B[1]!, h + RIDGE), W(B[0]!, h + MAN), W(b, h)], tone(WALL, L.k * 0.7));
      if (prev.h < h - 0.002) bag.face([W(ai, prev.h), W(a, prev.h), W(a, h), W(A[0]!, h + MAN), W(A[1]!, h + RIDGE), W(A[2]!, h + MAN), W(ai, h)], tone(WALL, L.k * 0.7));
      if (rnd() < 0.55) { // chimney stack on the party wall
        const c = lerp(B[0]!, B[2]!, 0.2 + 0.5 * rnd()), e: P = [(b[0] - a[0]) / w, (b[1] - a[1]) / w], q = (x: number, y: number): P => [c[0] - e[0] * (0.006 + x) - e[1] * y, c[1] - e[1] * (0.006 + x) + e[0] * y];
        prism([q(0.003, -0.009), q(-0.003, -0.009), q(-0.003, 0.009), q(0.003, 0.009)], h + 0.01, h + RIDGE + 0.011, tone(WALL, 1.1), PAVE);
      }
    });
  };

  // ---- towers --------------------------------------------------------------------------------------------------------------------
  /** Roof clutter: a lift house, sometimes a tank. */
  const roofTop = (g: readonly P[], h: number, wall: Paint): void => {
    const c = centre(g), s = Math.sqrt(area(g)), o = (): number => (rnd() - 0.5) * s * 0.4;
    if (s > 0.045) prism(about([c[0] + o() * 0.5, c[1] + o() * 0.5], s * 0.16, s * 0.12), h, h + 0.013, tone(wall, 0.8), ROOF);
    if (rnd() < 0.45 && s > 0.04) tank([c[0] + o(), c[1] + o()], h);
  };
  /** One building on a lot, `h` tall: a walk-up, a loft with a setback, a tiered Deco tower or a smooth curtain-wall slab. */
  const building = (lot: readonly P[], h: number): void => {
    const wall: Paint = { ...tone(STONE, 0.42 + 1.05 * rnd() ** 1.3), r: 0.24 + 0.2 * rnd() }, cap = tone(wall, 1.4);
    if (h < 0.1) {
      prism(lot, 0.005, h, wall, null, true);
      const lip = inset(lot, -0.002) ?? [...lot];
      prism(lip, h - 0.003, h + 0.002, cap, tone(rnd() < 0.15 ? ROOF_GREEN : ROOF, 0.9 + 0.8 * rnd()));
      roofTop(lot, h + 0.002, wall);
      return;
    }
    if (h > 0.2 && rnd() < 0.24) { // curtain wall: one clean slab, a dark recess under its crown
      const g = inset(lot, 0.006) ?? [...lot], c = tone(CURTAIN, 0.7 + 1.1 * rnd());
      prism(lot, 0.005, 0.03, wall, PAVE, true); prism(g, 0.03, h, c, ROOF, true); fins(g, 0.03, h + 0.003, 0.024, tone(GOLD_DARK, 0.9), 0.0016, 0.0016);
      const m = inset(g, 0.012); if (m) prism(m, h, h + 0.012, ROOF, tone(ROOF, 1.5));
      return;
    }
    let g: P[] = [...lot], y = 0.005;
    const tiers = h < 0.2 ? 2 : 3 + Math.floor(rnd() * 3);
    let left = h * (h < 0.2 ? 0.62 : 0.34 + 0.16 * rnd());
    for (let i = 0; i < tiers; i++) {
      const y1 = i === tiers - 1 ? h : Math.min(h, y + left);
      prism(g, y, y1, wall, tone(ROOF, 1.2 + 0.6 * rnd()), true);
      prism(g, y1 - 0.002, y1 + 0.0025, cap, tone(ROOF, 1.4));
      y = y1; left = (h - y) * (i === 0 ? 0.62 : 0.55);
      if (y >= h - 1e-6) break;
      const n = inset(g, i === 0 ? 0.013 : 0.008);
      if (!n || area(n) < 0.0009) break;
      g = n;
    }
    const s = Math.sqrt(area(g)), kind = rnd();
    if (y < 0.2) { roofTop(g, y + 0.002, wall); return; }
    if (kind < 0.24) { hip(g, y, y + s * 1.05, tone(PATINA, 0.8 + 0.4 * rnd())); turned(centre(g), [[0.002, y + s], [0.0012, y + s * 1.05 + 0.03], [0, y + s * 1.05 + 0.032]], GOLD, 5); return; }
    for (let k = 0; k < 3; k++) { // stepped crown
      const n = inset(g, 0.0065); if (!n) break;
      g = n; prism(g, y, y + 0.013, k === 2 ? GOLD_DARK : cap, tone(ROOF, 1.5)); y += 0.013;
    }
    if (kind > 0.8) turned(centre(g), [[s * 0.16, y], [s * 0.1, y + 0.025], [0.0022, y + 0.03], [0, y + 0.085]], GOLD, 8);
    else if (kind > 0.55) roofTop(g, y, wall);
  };

  /** The tallest: broad base, long ribbed shaft with shoulders, and a glazed mast. */
  const empire = (c: P): void => {
    const wall = tone(STONE, 1.25), T = (hx: number, hy: number, h0: number, h1: number, f = true): void => { const g = about(c, hx, hy); prism(g, h0, h1, wall, GOLD_DARK, true); if (f) fins(g, h0, h1 + 0.003, 0.016, GOLD, 0.003, 0.0035); };
    T(0.082, 0.19, 0.005, 0.045, false); T(0.074, 0.16, 0.045, 0.135); T(0.068, 0.125, 0.135, 0.2); T(0.05, 0.095, 0.2, 0.56); T(0.061, 0.068, 0.2, 0.52);
    T(0.043, 0.08, 0.56, 0.6); T(0.036, 0.062, 0.6, 0.632); T(0.028, 0.044, 0.632, 0.652, false);
    turned(c, [[0.021, 0.652], [0.02, 0.665], [0.0155, 0.668], [0.0145, 0.725], [0.0165, 0.727], [0.0165, 0.732], [0.0125, 0.738], [0.0085, 0.752], [0.003, 0.757], [0.002, 0.81], [0, 0.848]], NICKEL, 16);
    for (let k = 0; k < 4; k++) { const t = (k * Math.PI) / 2, d: P = [Math.cos(t), Math.sin(t)]; prism([[c[0] + d[0] * 0.013 - d[1] * -0.002, c[1] + d[1] * 0.013 + d[0] * -0.002], [c[0] + d[0] * 0.024 - d[1] * -0.002, c[1] + d[1] * 0.024 + d[0] * -0.002], [c[0] + d[0] * 0.024 - d[1] * 0.002, c[1] + d[1] * 0.024 + d[0] * 0.002], [c[0] + d[0] * 0.013 - d[1] * 0.002, c[1] + d[1] * 0.013 + d[0] * 0.002]], 0.652, 0.71, NICKEL, NICKEL); }
  };
  /** Sunburst crown: seven arched tiers on all four sides, lit triangles in the arches, and a needle. */
  const chrysler = (c: P): void => {
    const wall = tone(STONE, 1.35), T = (r: number, h0: number, h1: number, f = false): void => { const g = about(c, r, r); prism(g, h0, h1, wall, GOLD_DARK, true); if (f) fins(g, h0, h1 + 0.002, r / 2.5, NICKEL, 0.0025, 0.004); };
    T(0.092, 0.005, 0.1); T(0.08, 0.1, 0.17); T(0.069, 0.17, 0.225); T(0.055, 0.225, 0.485, true); T(0.0505, 0.485, 0.512);
    for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) wire([W([c[0] + x * 0.053, c[1] + y * 0.053], 0.483), W([c[0] + x * 0.07, c[1] + y * 0.07], 0.488)], 0.003, NICKEL); // the eagles
    const n = 12, tier = ([r, y, rise]: readonly [number, number, number], step: number): void => {
      const metal = tone(NICKEL, step % 2 ? 0.72 : 1.12);
      const pt = (i: number, d: number, s: number, axis: 0 | 1): V => { const t = Math.PI * (1 - i / n), x = r * Math.cos(t), h = y + rise * Math.sin(t) ** 0.8; return W(axis ? [c[0] + s * d, c[1] + s * x] : [c[0] - s * x, c[1] + s * d], h); };
      for (const axis of [0, 1] as const) for (const s of [-1, 1] as const) {
        const face: V[] = [W(axis ? [c[0] + s * r, c[1] - s * r] : [c[0] + s * r, c[1] + s * r], y - 0.012), W(axis ? [c[0] + s * r, c[1] + s * r] : [c[0] - s * r, c[1] + s * r], y - 0.012), ...Array.from({ length: n + 1 }, (_, i) => pt(n - i, r, s, axis))];
        bag.face(face, metal);
        for (let i = 0; i < n; i++) bag.face([pt(i, 0, s, axis), pt(i, r, s, axis), pt(i + 1, r, s, axis), pt(i + 1, 0, s, axis)].reverse(), metal);
        for (let k = -2; k <= 2; k++) { // rays: triangular windows following the arch
          const t = Math.PI / 2 + k * 0.52, m = r + 0.0007, q = (f: number, o: number): V => { const x = f * r * Math.cos(t + o), h = y + f * rise * Math.sin(t + o); return W(axis ? [c[0] + s * m, c[1] + s * x] : [c[0] - s * x, c[1] + s * m], h); };
          bag.face([q(0.58, 0.19), q(0.58, -0.19), q(0.92, 0)], GLOW);
        }
      }
    };
    ([[0.05, 0.524, 0.05], [0.0435, 0.546, 0.052], [0.037, 0.568, 0.054], [0.0305, 0.592, 0.054], [0.024, 0.617, 0.052], [0.0175, 0.641, 0.048], [0.011, 0.664, 0.04]] as const).forEach(tier);
    turned(c, [[0.0085, 0.69], [0.0055, 0.715], [0.0026, 0.745], [0.0012, 0.8], [0, 0.83]], NICKEL, 8);
  };
  /** Gothic shaft under a green pyramid. */
  const woolworth = (c: P, k = 1): void => {
    const wall = tone(STONE, 1.45), T = (hx: number, hy: number, h0: number, h1: number): void => { const g = about(c, hx * k, hy * k); prism(g, h0 * k, h1 * k, wall, tone(PATINA, 0.8), true); fins(g, h0 * k, h1 * k + 0.004, 0.018, tone(STONE, 1.7), 0.003, 0.004); };
    T(0.085, 0.13, 0.005, 0.2); T(0.052, 0.06, 0.2, 0.42); T(0.043, 0.05, 0.42, 0.475);
    hip(about(c, 0.043 * k, 0.05 * k), 0.475 * k, 0.6 * k, PATINA);
    for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const) turned([c[0] + x * 0.045 * k, c[1] + y * 0.052 * k], [[0.0065, 0.42 * k], [0.0065, 0.49 * k], [0, 0.525 * k]], PATINA, 6);
    turned(c, [[0.012 * k, 0.56 * k], [0.011 * k, 0.585 * k], [0.0015, 0.625 * k], [0, 0.655 * k]], GOLD, 8);
  };
  /** Thin slab stepping down at both ends. */
  const slab = (c: P): void => { const wall = tone(STONE, 1.1); for (const [hx, hy, h] of [[0.036, 0.17, 0.17], [0.034, 0.14, 0.34], [0.031, 0.105, 0.49], [0.028, 0.075, 0.57]] as const) { const g = about(c, hx, hy); prism(g, 0.005, h, wall, GOLD_DARK, true); fins(g, 0.05, h + 0.003, 0.015, GOLD_DARK, 0.0025, 0.003); } };
  /** Pair of apartment towers over the park, each with a small temple on top. */
  const twins = (c: P): void => {
    prism(about(c, 0.05, 0.13), 0.005, 0.15, STONE, ROOF, true);
    for (const s of [-1, 1]) { const t: P = [c[0], c[1] + s * 0.085]; prism(about(t, 0.034, 0.034), 0.15, 0.265, STONE, GOLD_DARK, true); prism(about(t, 0.024, 0.024), 0.265, 0.282, GOLD_DARK, GOLD); turned(t, [[0.016, 0.282], [0.016, 0.306], [0.018, 0.308], [0.007, 0.322], [0, 0.338]], PATINA, 10); }
  };
  /** Solid cast glass round a bronze core; `top` may turn and shrink it toward the roof. */
  const glassTower = (c: P, r0: number, r1: number, h: number, turn = 0): void => {
    const sq = (r: number, t: number): P[] => [0, 1, 2, 3].map((k): P => { const a = -0.75 * Math.PI + (k * Math.PI) / 2 + t; return [c[0] + r * Math.SQRT2 * Math.cos(a), c[1] + r * Math.SQRT2 * Math.sin(a)]; });
    const lo = sq(r0, 0), hi = sq(r1, turn), y0 = 0.03, core = Math.min(r0, r1) * 0.42;
    prism(about(c, r0 * 1.12, r0 * 1.12), 0.005, y0, GOLD_DARK, tone(GOLD, 0.8));
    prism(about(c, core, core), y0, h - 0.012, tone(GOLD, 0.85), GOLD);
    for (let y = y0 + 0.022; y < h - 0.01; y += 0.034) { // floor plates: the bronze seen in the glass
      const k = (y - y0) / (h - y0), r = (r0 + (r1 - r0) * k) * (turn ? 0.74 : 0.93);
      prism(about(c, r, r), y, y + 0.0022, GOLD_DARK, tone(GOLD_DARK, 0.8));
    }
    for (let k = 0; k < 4; k++) {
      const a = lo[k]!, b = lo[(k + 1) % 4]!, A = hi[k]!, B = hi[(k + 1) % 4]!;
      if (turn) { const C = hi[(k + 1) % 4]!; cast.push({ pts: [W(a, y0), W(b, y0), W(C, h)], c: CAST }, { pts: [W(b, y0), W(hi[(k + 2) % 4]!, h), W(C, h)], c: CAST }); }
      else cast.push({ pts: [W(a, y0), W(b, y0), W(B, h), W(A, h)], c: CAST });
      if (!turn) wire([W(a, y0), W(A, h)], 0.0013, GOLD); else { wire([W(b, y0), W(hi[(k + 1) % 4]!, h)], 0.0012, GOLD); wire([W(b, y0), W(hi[(k + 2) % 4]!, h)], 0.0012, GOLD); }
    }
    cast.push({ pts: hi.map((p) => W(p, h)), c: CAST });
    if (turn) turned(c, [[0.012, h], [0.012, h + 0.006], [0.0022, h + 0.008], [0, h + 0.085]], NICKEL, 8);
    else hi.forEach((p, k) => wire([W(p, h), W(hi[(k + 1) % 4]!, h)], 0.0014, GOLD));
  };

  // ---- the grid --------------------------------------------------------------------------------------------------------------------
  const marks: Array<{ zone: Rect; put: () => void }> = [], heroes: P[] = [];
  const mark = (c: P, hx: number, hy: number, put: (c: P) => void): void => { marks.push({ zone: [c[0] - hx - 0.02, c[1] - hy - 0.02, c[0] + hx + 0.02, c[1] + hy + 0.02], put: () => { prism(about(c, hx + 0.012, hy + 0.012), 0, 0.005, PAVE, tone(PAVE, 1.5)); put(c); } }); };
  /** Height of the skyline over the plan: two peaks, downtown by the river and midtown round the Hall, lower toward the viewer. */
  const skyline = (p: P): number => {
    const peak = (at: number, w: number, h: number): number => h * Math.exp(-(((p[0] - at) / w) ** 2));
    const along = side === 'west' ? 0.11 + peak(3.75, 1.0, 0.5) + peak(HALF_LEN + 0.7, 1.6, 0.42) : 0.11 + peak(1.7, 1.7, 0.5) + peak(4.3, 0.6, 0.16);
    return along * (0.42 + 0.58 * Math.min(1, Math.max(0, (p[1] - 0.15) / 0.95)));
  };
  let grid: Rect;
  if (side === 'west') {
    grid = [RIVER.p1 + 0.05, EDGE, HALF_LEN - EDGE, D1];
    mark([4.12, 1.62], 0.085, 0.13, (c) => woolworth(c));
    mark([3.5, 1.86], 0.075, 0.1, (c) => woolworth(c, 0.82));
    mark([3.62, 1.12], 0.082, 0.082, (c) => glassTower(c, 0.066, 0.05, 0.7, Math.PI / 4));
    mark([4.75, 0.98], 0.05, 0.05, (c) => glassTower(c, 0.036, 0.036, 0.42));
    mark([7.3, 1.75], 0.05, 0.05, (c) => glassTower(c, 0.038, 0.038, 0.55));
    mark([6.55, 1.1], 0.05, 0.13, twins);
  } else {
    grid = [EDGE, EDGE, HALF_LEN - EDGE, D1];
    mark([2.62, 1.6], 0.085, 0.19, empire);
    mark([0.74, 1.5], 0.092, 0.092, chrysler);
    mark([3.42, 1.32], 0.036, 0.17, slab);
    mark([4.42, 1.62], 0.05, 0.05, (c) => glassTower(c, 0.034, 0.034, 0.74));
    mark([4.3, 0.98], 0.05, 0.05, (c) => glassTower(c, 0.03, 0.03, 0.6));
    mark([2.32, 2.32], 0.06, 0.06, (c) => glassTower(c, 0.048, 0.04, 0.62, Math.PI / 4));
    mark([5.2, 2.08], 0.05, 0.13, twins); mark([6.0, 2.08], 0.05, 0.13, twins);
  }
  heroes.push(...(side === 'west' ? [[4.12, 1.62], [3.62, 1.12]] as P[] : [[2.62, 1.6], [0.74, 1.5]] as P[]));
  const zones: Rect[] = [...marks.map((m) => m.zone), ...(side === 'east' ? [HALL_ZONE, PARK] : [])];
  const slantN: P = [-Math.sin(SLANT.angle), Math.cos(SLANT.angle)];
  const np = Math.round((grid[2] - grid[0] + GRID.streetW) / GRID.street), sp = (grid[2] - grid[0] + GRID.streetW) / np, nq = Math.round((grid[3] - grid[1] + GRID.avenueW) / GRID.avenue), sq = (grid[3] - grid[1] + GRID.avenueW) / nq;
  for (let i = 0; i < np; i++) for (let j = 0; j < nq; j++) {
    const x = grid[0] + i * sp, y = grid[1] + j * sq;
    let parts: P[][] = cut(box(x, y, x + sp - GRID.streetW, y + sq - GRID.avenueW), side === 'east' ? SLANT.at : [5.6, 1.4], slantN, SLANT.w, 0.002);
    for (const z of zones) parts = parts.map((g) => beside(g, z)).filter((g): g is P[] => g !== null);
    for (const block of parts) {
      prism(block, 0, 0.005, PAVE, tone(PAVE, 1.3));
      const g = inset(block, 0.007);
      if (!g) continue;
      const c = centre(block), top = skyline(c), long = Math.max(...g.map((p) => p[1])) - Math.min(...g.map((p) => p[1]));
      if (rnd() < 0.03 && area(g) > 0.03) { for (let k = 0; k < 12; k++) tree(lerp(g[k % g.length]!, c, 0.15 + 0.7 * rnd()), 0.009 + 0.005 * rnd()); continue; } // a square
      // lots along the block: wide ones take the towers
      let lots: P[][] = [g];
      const y0 = Math.min(...g.map((p) => p[1]));
      for (let s = 0.09 + 0.09 * rnd(); s < long - 0.06; s += 0.08 + 0.1 * rnd()) lots = lots.flatMap((l) => cut(l, [c[0], y0 + s], [0, 1], 0.0015, 0.0008));
      for (const lot of lots) {
        const lc = centre(lot), cap = heroes.some((m) => Math.hypot(m[0] - lc[0], m[1] - lc[1]) < 0.4) ? 0.34 : 0.74; // the great towers stand free of their neighbours
        const h = Math.min(cap, Math.max(0.045, top * (0.3 + 1.25 * rnd() ** 1.7)));
        if (h < 0.11 && area(lot) > 0.008) for (const half of cut(lot, centre(lot), [1, 0], 0.012, 0.0006)) building(half, h * (0.75 + 0.5 * rnd())); // back-to-back walk-ups
        else building(lot, h);
      }
    }
  }
  for (const m of marks) m.put();

  if (side === 'west') {
    // ---- the old town over the river: low terraces round courts, two steeples ------------------------------------------------------
    for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) {
      const x0 = EDGE, dx = (RIVER.p0 - 0.06 - x0 + 0.04) / 4, dy = (D1 - EDGE + 0.04) / 7, g = box(x0 + i * dx, EDGE + j * dy, x0 + (i + 1) * dx - 0.04, EDGE + (j + 1) * dy - 0.04);
      if (i === 3 && j === 3) { prism(g, 0, 0.005, PAVE, tone(LEAF, 0.7)); for (let k = 0; k < 14; k++) tree(lerp(g[k % 4]!, centre(g), 0.15 + 0.7 * rnd()), 0.011); continue; }
      if ((i === 1 && j === 1) || (i === 2 && j === 5)) {
        prism(g, 0, 0.005, PAVE, tone(PAVE, 1.4));
        const c = centre(g), t: P = [c[0], c[1] - 0.09]; prism(about([c[0], c[1] + 0.03], 0.04, 0.085), 0.005, 0.06, STONE, null, true);
        for (const s of [-1, 1]) bag.face(s > 0 ? [W([c[0] + 0.04, c[1] - 0.055], 0.06), W([c[0] + 0.04, c[1] + 0.115], 0.06), W([c[0], c[1] + 0.115], 0.105), W([c[0], c[1] - 0.055], 0.105)] : [W([c[0] - 0.04, c[1] + 0.115], 0.06), W([c[0] - 0.04, c[1] - 0.055], 0.06), W([c[0], c[1] - 0.055], 0.105), W([c[0], c[1] + 0.115], 0.105)], ROOF_GREEN);
        bag.face([W([c[0] + 0.04, c[1] + 0.115], 0.06), W([c[0] - 0.04, c[1] + 0.115], 0.06), W([c[0], c[1] + 0.115], 0.105)], STONE);
        prism(about(t, 0.025, 0.025), 0.005, 0.15, STONE, GOLD_DARK, true); turned(t, [[0.028, 0.15], [0.018, 0.17], [0.004, 0.25], [0, 0.27]], PATINA, 8, Math.PI / 8);
        continue;
      }
      terrace(g, 0.046 + 0.014 * rnd());
    }
    // ---- river edges: walls, promenade trees, the piers of the harbour -------------------------------------------------------------
    for (const [p, s] of [[RIVER.p0, 1], [RIVER.p1, -1]] as const) {
      const g0 = EDGE * 0.7, g1 = HALF_DEPTH - EDGE * 0.7;
      prism(s > 0 ? box(p - 0.014, g0, p, g1) : box(p, g0, p + 0.014, g1), -RIVER.drop, 0.009, tone(STONE, 0.8), GOLD_DARK);
      for (let k = 0; k < 26; k++) tree([p - s * 0.032, g0 + 0.05 + (k * (g1 - g0 - 0.1)) / 25], 0.0095);
    }
    for (let k = 0; k < 9; k++) {
      const q = 0.24 + k * 0.29, l = 0.16 + 0.05 * rnd();
      if (Math.abs(q - 1.36) < 0.12) continue; // the bridge lands here
      prism(box(RIVER.p1 - l, q - 0.026, RIVER.p1, q + 0.026), -RIVER.drop, 0.004, tone(STONE, 0.7), PAVE);
      prism(box(RIVER.p1 - l + 0.012, q - 0.018, RIVER.p1 - 0.02, q + 0.018), 0.004, 0.022, tone(STONE, 0.9), ROOF_GREEN, true);
    }
    // ---- the suspension bridge: two stone gates, four cables, hangers -----------------------------------------------------------------
    const q0 = 1.36, half = 0.03, xA = RIVER.p0 - 0.3, xB = RIVER.p1 + 0.3, t0 = RIVER.p0 + 0.27, t1 = RIVER.p1 - 0.27, top = 0.215;
    const deck = (x: number): number => 0.05 + 0.02 * Math.sin((Math.PI * (x - xA)) / (xB - xA)) - 0.046 * Math.max(0, 1 - Math.min(x - xA, xB - x) / 0.3);
    const cable = (x: number): number => (x < t0 ? top - (top - deck(xA) - 0.004) * ((t0 - x) / (t0 - xA)) ** 0.9 : x > t1 ? top - (top - deck(xB) - 0.004) * ((x - t1) / (xB - t1)) ** 0.9 : deck((t0 + t1) / 2) + 0.012 + (top - deck((t0 + t1) / 2) - 0.012) * ((2 * x - t0 - t1) / (t1 - t0)) ** 2);
    const N = 60;
    for (let i = 0; i < N; i++) {
      const a = xA + ((xB - xA) * i) / N, b = xA + ((xB - xA) * (i + 1)) / N, ha = deck(a), hb = deck(b);
      bag.face([W([a, q0 - half], ha), W([b, q0 - half], hb), W([b, q0 + half], hb), W([a, q0 + half], ha)], tone(PAVE, 1.4));
      bag.face([W([a, q0 - half], ha - 0.008), W([b, q0 - half], hb - 0.008), W([b, q0 - half], hb + 0.004), W([a, q0 - half], ha + 0.004)], GOLD_DARK);
      bag.face([W([b, q0 + half], hb - 0.008), W([a, q0 + half], ha - 0.008), W([a, q0 + half], ha + 0.004), W([b, q0 + half], hb + 0.004)], GOLD_DARK);
      for (const s of [-1, 1]) {
        wire([W([a, q0 + s * half], cable(a)), W([b, q0 + s * half], cable(b))], 0.0022, GOLD);
        if (cable(b) - hb > 0.008) wire([W([b, q0 + s * half], hb), W([b, q0 + s * half], cable(b))], 0.0007, GOLD_DARK);
      }
    }
    for (const x of [t0, t1]) { // each gate: three piers, two pointed arches, a heavy cornice
      for (const y of [-0.047, 0, 0.047]) prism(about([x, q0 + y], 0.015, y === 0 ? 0.008 : 0.01), -RIVER.drop, 0.2, tone(STONE, 1.2), null);
      prism(about([x, q0], 0.021, 0.064), -RIVER.drop, 0.02, tone(STONE, 0.9), STONE);
      for (const s of [-1, 1] as const) for (let k = 0; k < 8; k++) { // spandrels over the pointed openings
        const m = s * 0.0225, w = 0.0145, y = (i: number): number => m - w + (2 * w * i) / 8, h = (i: number): number => 0.185 - 0.045 * Math.abs(i / 4 - 1) ** 1.6;
        for (const f of [-1, 1] as const) { const a: P = [x + f * 0.013, q0 + y(k)], b: P = [x + f * 0.013, q0 + y(k + 1)]; bag.face(f > 0 ? [W(a, h(k)), W(b, h(k + 1)), W(b, 0.2), W(a, 0.2)] : [W(b, h(k + 1)), W(a, h(k)), W(a, 0.2), W(b, 0.2)], tone(STONE, 1.2)); }
        bag.face([W([x - 0.013, q0 + y(k)], h(k)), W([x - 0.013, q0 + y(k + 1)], h(k + 1)), W([x + 0.013, q0 + y(k + 1)], h(k + 1)), W([x + 0.013, q0 + y(k)], h(k))], tone(STONE, 0.6));
      }
      prism(about([x, q0], 0.019, 0.061), 0.2, 0.209, tone(STONE, 1.35), GOLD_DARK); prism(about([x, q0], 0.022, 0.065), 0.209, 0.216, tone(STONE, 1.5), GOLD_DARK);
    }
  } else {
    // ---- the Grand Hall: aisles, nave walls, coffered barrel roof, three great arches to the south, corner pavilions ------------------
    const { a, half: r, b0, b1 } = HALL, eave = 0.15, x0 = a - r, x1 = a + r;
    prism(box(a - 0.4, 0.58, a + 0.4, HALL_ZONE[3]), 0, 0.005, PAVE, tone(PAVE, 1.5));
    prism(box(x0 - 0.06, b0 + 0.02, x1 + 0.06, b1 - 0.02), 0.005, 0.09, GOLD_DARK, GOLD, true);
    prism(box(x0, b0, x1, b1), 0.005, eave, GOLD, null, true);
    barrel(x0, x1, b0, b1, eave, 0.165, GOLD_DARK, GOLD, 11, GOLD);
    prism(box(a - 0.016, b0 + 0.03, a + 0.016, b1 - 0.03), eave + 0.16, eave + 0.182, GOLD, GOLD);
    for (const [q, s] of [[b1, 1], [b0, -1]] as const) for (const [cx, w, spring, h0] of [[0, 0.074, 0.168, 0.025], [-0.163, 0.056, 0.108, 0.025], [0.163, 0.056, 0.108, 0.025]] as const) {
      // glowing glass, its archivolt and mullions
      const arc = (k: number, y: number): P[] => [[-k, h0], [k, h0], ...Array.from({ length: 13 }, (_, i): P => { const t = (i / 12) * Math.PI; return [k * Math.cos(t), spring + y * Math.sin(t)]; })];
      const put = (p: P, d: number): V => W([a + cx + s * -p[0], q + s * d], p[1]);
      bag.face(arc(w, w).map((p) => put(p, 0.002)), GLOW);
      const o = arc(w + 0.009, w + 0.009), i0 = arc(w, w);
      for (let k = 1; k < o.length; k++) { const j = (k + 1) % o.length; bag.face([put(i0[k]!, 0.008), put(o[k]!, 0.008), put(o[j]!, 0.008), put(i0[j]!, 0.008)], GOLD); }
      for (const m of [-0.5, 0, 0.5]) { const x = m * w; bag.face([put([x - 0.0016, h0], 0.005), put([x + 0.0016, h0], 0.005), put([x + 0.0016, spring + w * 0.85], 0.005), put([x - 0.0016, spring + w * 0.85], 0.005)], GOLD_DARK); }
    }
    for (const sx of [-1, 1]) for (const y of [b0 + 0.03, b1 - 0.03]) {
      const c: P = [a + sx * (r + 0.045), y];
      prism(box(c[0] - 0.042, c[1] - 0.042, c[0] + 0.042, c[1] + 0.042), 0.005, 0.19, GOLD, GOLD_DARK, true);
      turned(c, [[0.035, 0.19], [0.035, 0.206], [0.03, 0.225], [0.018, 0.242], [0.005, 0.252], [0.004, 0.27], [0, 0.28]], PATINA, 14);
    }
    // the train shed and its tracks running out to the north edge
    for (const k of [-1, 0, 1]) barrel(a + k * 0.165 - 0.0815, a + k * 0.165 + 0.0815, 0.17, 0.6, 0.062, 0.076, tone(PATINA, 0.8), GOLD_DARK, 9, null);
    for (const k of [-1.5, -0.5, 0.5, 1.5]) prism(box(a + k * 0.165 - 0.004, 0.17, a + k * 0.165 + 0.004, 0.6), 0.004, 0.064, GOLD_DARK, null);
    for (let k = -5; k <= 5; k++) prism(box(a + k * 0.044 - 0.0022, 0.08, a + k * 0.044 + 0.0022, 0.6), 0, 0.0035, GOLD, GOLD);
    // the square: a column in the middle and a row of trees either side
    turned([a, 1.79], [[0.034, 0.005], [0.034, 0.01], [0.022, 0.012], [0.02, 0.022], [0.0075, 0.026], [0.0062, 0.115], [0.012, 0.12], [0.012, 0.126], [0.005, 0.128], [0.006, 0.142], [0, 0.156]], GOLD, 14);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) tree([a + s * 0.36, 1.62 + k * 0.08], 0.0115);
    // ---- the park: lawns, two ponds, winding paths and its trees --------------------------------------------------------------------
    const [x0p, y0p, x1p, y1p] = [PARK[0] + 0.03, PARK[1] + 0.03, PARK[2] - 0.03, PARK[3] - 0.03], lawn = tone(LEAF, 0.55);
    prism(box(x0p, y0p, x1p, y1p), 0, 0.006, GOLD_DARK, lawn);
    const ponds = [[5.05, 1.2, 0.12, 0.07], [5.95, 1.42, 0.2, 0.13]] as const, water: Paint = { c: [0.012, 0.045, 0.045], m: 0.2, r: 0.05 };
    for (const [px, py, rx, ry] of ponds) {
      const e = (k: number): P[] => Array.from({ length: 24 }, (_, i): P => { const t = (i / 24) * 2 * Math.PI, w = k * (1 + 0.12 * Math.sin(3 * t + px)); return [px + rx * w * Math.cos(t), py + ry * w * Math.sin(t)]; });
      bag.face(e(1.08).map((p) => W(p, 0.0066)), GOLD_DARK); bag.face(e(1).map((p) => W(p, 0.0072)), water);
    }
    const path = (t: number, s: number): P => [x0p + (x1p - x0p) * t, (y0p + y1p) / 2 + s * 0.3 * Math.sin(t * Math.PI * 2.2 + s) + s * 0.1];
    for (const s of [-1, 1]) for (let k = 0; k < 40; k++) { const p = path(k / 40, s), n = path((k + 1) / 40, s); bag.face([W([p[0], p[1] - 0.006], 0.0069), W([n[0], n[1] - 0.006], 0.0069), W([n[0], n[1] + 0.006], 0.0069), W([p[0], p[1] + 0.006], 0.0069)], tone(GOLD_DARK, 1.2)); }
    for (let k = 0; k < 230; k++) {
      const p: P = [x0p + 0.02 + (x1p - x0p - 0.04) * rnd(), y0p + 0.02 + (y1p - y0p - 0.04) * rnd()];
      if (ponds.some(([px, py, rx, ry]) => ((p[0] - px) / (rx * 1.25)) ** 2 + ((p[1] - py) / (ry * 1.25)) ** 2 < 1) || [-1, 1].some((s) => Math.abs(path((p[0] - x0p) / (x1p - x0p), s)[1] - p[1]) < 0.02)) continue;
      tree(p, 0.009 + 0.009 * rnd());
    }
  }
  const tris = bag.triangles;
  return { geometry: bag.build(true), triangles: tris, cast };
}
