import { FLAGSHIP_EXTERIOR } from '../../../layout';
import type { Region } from '../../../player/regions';
import { offsetSurface } from '../../exterior/geom';
import { bowEnd } from '../../exterior/prow';
import { DOWN, UP, box, cbox, extrude, lathe, tube, uniqSorted, vadd, vavg, vcross, vdot, vlen, vnorm, vscale, vsub, type Acc, type V2, type V3 } from '../kit';
import { planarWall } from '../joinery';
import { IX, type SectionPlan, type ShellContext } from '../section';

/**
 * The Bow (spec §6.3, §6.7): a three-tier observation amphitheatre stepping down from the Deck-2 Promenade to the
 * floor-to-roof glass nose. All plan curves are arcs about the train's axis, so the tiers, the banquettes, the brass
 * rails, the ceiling coves and the walnut screen over the overlook read as one set of concentric rings, head-on from
 * the concourse arch as well as from inside.
 *
 *   overlook        Deck 2 (4.10): the Promenade opens onto a full-width landing, library wall behind, telescope;
 *   upper terrace   2.91: banquette, two bouclé tub chairs;
 *   middle terrace  1.72: banquette, walnut tables; its front edge is the ledge round the pit;
 *   the pit         0.70 (below Deck 1): a half-round cognac banquette facing the glass.
 *
 * Twin flights (0.17 m risers) run down the flanks between the tiers. Behind the last 7 m the shell's flank walls are
 * plain walnut (`SectionPlan.amphi`); ahead of the shell (z < 3.4) this file lines the prow itself, 0.2 m inside the
 * exterior's own surface (`bowEnd`), up to the edge of the glass.
 */
interface Edge {
  /** z of the arc at x = 0, and its radius (centre at Z - R: the arc's ends come forward toward the nose). */
  Z: number;
  R: number;
}
const E = FLAGSHIP_EXTERIOR;
const F = IX.floor;
const RISE = 0.17;
const GOING = 0.28;
/** Inner line of the flights (their outer line is the flank wall). */
const XA = 1.72;
const T1 = F[1] - 7 * RISE;
const T2 = T1 - 7 * RISE;
const PIT = T2 - 6 * RISE;
const E0: Edge = { Z: 10.6, R: 6 };
const E1: Edge = { Z: 7.55, R: 4.6 };
/** The pit: a half circle of this radius (the banquette's back) about (0, zc). */
const P = { zc: 2.78, R: 1.62 } as const;
const arcZ = (e: Edge, x: number, d = 0): number => e.Z - e.R + Math.sqrt((e.R - d) ** 2 - x * x);

export const BOW = {
  /** Slab hole ends: Deck 2 (the overlook's straight back line) and Deck 3 (the screen's back). */
  hole2: 10.7,
  hole3: 10.5,
  /** The overlook's back wall. */
  back: 12.8,
  /** Floor heights: overlook, upper terrace, middle terrace, pit. */
  y: [F[1], T1, T2, PIT] as const,
  xAisle: XA,
  /** Heads of the three flights (z) and their number of risers. */
  heads: [arcZ(E0, XA), arcZ(E1, XA), 4.03] as const,
  risers: [7, 7, 6] as const,
  edges: [E0, E1] as const,
  pit: P,
  /** Walnut flank walls up to the Deck-3 line; plaster above. */
  cornice: 7.04,
} as const;
const [H0, H1, H2] = BOW.heads;
const run = (k: 0 | 1 | 2): number => (BOW.risers[k] - 1) * GOING;
const foot = (k: 0 | 1 | 2): number => BOW.heads[k] - run(k);

/** Plan additions: the overlook reaches back to BOW.back, the tiers replace Deck 1. */
export function bowPlan(plan: SectionPlan): void {
  plan.holes[2].push({ x0: -3, x1: 3, z0: plan.za, z1: BOW.hole2 });
  plan.holes[3].push({ x0: -3, x1: 3, z0: plan.za, z1: BOW.hole3 });
  plan.amphi = { z1: BOW.hole2, walnutTo: BOW.cornice };
}

// ------------------------------------------------------------------------------------------------ forms
const span = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step - 1e-9));
  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
};
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** One smooth triangle; slivers are dropped, a facet that folds away from its normals is flat-shaded. */
function tri(acc: Acc, p: [V3, V3, V3], n: [V3, V3, V3], uv: [V2, V2, V2]): void {
  const c = vcross(vsub(p[1], p[0]), vsub(p[2], p[0]));
  const l = Math.max(vlen(vsub(p[0], p[1])), vlen(vsub(p[1], p[2])), vlen(vsub(p[2], p[0])));
  if (vlen(c) < 3e-8 || vlen(c) / (l * l) < 2e-3) return;
  const hint = vnorm(vavg(n));
  if (Math.abs(vdot(vnorm(c), hint)) < 0.6) acc.uvPoly(p, uv, hint);
  else acc.uvPoly(p, uv, hint, n);
}

/**
 * A smooth surface through a grid of points: normals from the grid, turned to face `out`, metric UVs (u along the
 * first index, v along the second) unless given.
 */
function patch(acc: Acc, G: V3[][], out: (p: V3, i: number, j: number) => V3, uv?: (p: V3, i: number, j: number) => V2): void {
  const ni = G.length;
  const nj = G[0]!.length;
  const at = (i: number, j: number): V3 => G[clamp(i, 0, ni - 1)]![clamp(j, 0, nj - 1)]!;
  const N = G.map((r, i) =>
    r.map((p, j) => {
      let c = vcross(vsub(at(i + 1, j), at(i - 1, j)), vsub(at(i, j + 1), at(i, j - 1)));
      const h = out(p, i, j);
      if (vlen(c) < 1e-12) c = h;
      return vnorm(vdot(c, h) < 0 ? vscale(c, -1) : c);
    }),
  );
  const mid = Math.floor(nj / 2);
  const U = [0];
  for (let i = 1; i < ni; i++) U.push(U[i - 1]! + vlen(vsub(at(i, mid), at(i - 1, mid))));
  const t = acc.tile;
  const T = G.map((r, i) => {
    let v = 0;
    return r.map((p, j): V2 => {
      if (j > 0) v += vlen(vsub(p, r[j - 1]!));
      return uv ? uv(p, i, j) : [U[i]! / t, v / t];
    });
  });
  for (let i = 0; i + 1 < ni; i++) {
    for (let j = 0; j + 1 < nj; j++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const;
      for (const [a, b, c] of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] as const)
        tri(acc, [at(...a), at(...b), at(...c)], [N[a[0]]![a[1]]!, N[b[0]]![b[1]]!, N[c[0]]![c[1]]!], [T[a[0]]![a[1]]!, T[b[0]]![b[1]]!, T[c[0]]![c[1]]!]);
    }
  }
}

/** The ruled band between two curves (crisp against its neighbours, smooth along its length). */
const band = (acc: Acc, a: V3[], b: V3[], hint: (p: V3) => V3): void => patch(acc, a.map((p, i) => [p, b[i]!]), (p) => hint(p));

/** Round bar along a polyline (frames carried without twist), flat end caps. */
function bar(acc: Acc, pts: V3[], r: number | ((k: number) => number), n = 10, caps = true): void {
  const T = pts.map((_, i) => vnorm(vsub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)));
  let u = vsub(UP, vscale(T[0]!, vdot(UP, T[0]!)));
  if (vlen(u) < 0.05) u = vcross([1, 0, 0], T[0]!);
  u = vnorm(u);
  const R = (k: number): number => (typeof r === 'number' ? r : r(k));
  const rings = pts.map((p, k) => {
    u = vnorm(vsub(u, vscale(T[k]!, vdot(u, T[k]!))));
    const b = vcross(T[k]!, u);
    return Array.from({ length: n + 1 }, (_, j) => {
      const a = ((j % n) / n) * Math.PI * 2;
      const d = vadd(vscale(u, Math.cos(a)), vscale(b, Math.sin(a)));
      return { p: vadd(p, vscale(d, R(k))), d };
    });
  });
  let l = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const l1 = l + vlen(vsub(pts[k + 1]!, pts[k]!));
    const A = rings[k]!;
    const B = rings[k + 1]!;
    for (let j = 0; j < n; j++) {
      const v0 = (j / n) * 6.28 * R(k) / acc.tile;
      const v1 = ((j + 1) / n) * 6.28 * R(k) / acc.tile;
      const [a, b, c, d] = [A[j]!, A[j + 1]!, B[j + 1]!, B[j]!];
      tri(acc, [a.p, b.p, c.p], [a.d, b.d, c.d], [[l / acc.tile, v0], [l / acc.tile, v1], [l1 / acc.tile, v1]]);
      tri(acc, [a.p, c.p, d.p], [a.d, c.d, d.d], [[l / acc.tile, v0], [l1 / acc.tile, v1], [l1 / acc.tile, v0]]);
    }
    l = l1;
  }
  if (!caps) return;
  acc.poly(rings[0]!.slice(0, n).map((q) => q.p), vscale(T[0]!, -1));
  acc.poly(rings[rings.length - 1]!.slice(0, n).map((q) => q.p), T[T.length - 1]!);
}

/** A curve in plan the tiers' furniture follows: `t` along it (0..1), `d` metres in front of it, `y` height. */
type Path = (t: number, d: number, y: number) => V3;
interface Run {
  at: Path;
  /** Length along the curve (m). */
  len: number;
}
const arcRun = (e: Edge, x0: number, x1: number): Run => ({
  at: (t, d, y) => {
    const x = x0 + (x1 - x0) * t;
    return [x, y, arcZ(e, x, d)];
  },
  len: e.R * (Math.asin(x1 / e.R) - Math.asin(x0 / e.R)),
});
const pitRun: Run = {
  at: (t, d, y) => {
    const a = (t - 0.5) * Math.PI;
    return [(P.R - d) * Math.sin(a), y, P.zc + (P.R - d) * Math.cos(a)];
  },
  len: Math.PI * P.R,
};
const along = (r: Run, step: number, t0 = 0, t1 = 1): number[] => span(t0, t1, step / r.len);

// ------------------------------------------------------------------------------------------------ the room
export interface BowBuild {
  regions: Region[];
}

export function buildBow(ctx: ShellContext): BowBuild {
  terraces(ctx);
  flights(ctx);
  rails(ctx);
  banquettes(ctx);
  nose(ctx);
  heavens(ctx);
  overlook(ctx);
  furnish(ctx);
  // Deck 1 behind the tiers is closed (never entered): a plain bulkhead for the ribbon glass beyond it
  planarWall(ctx, { axis: 'z', at: BOW.hole2 + 0.06, dir: 1 }, -3, 3, F[0], IX.ceil[0], F[0] + IX.datum);
  return { regions: bowRegions() };
}

const COPING = 0.055;
const LIP = 0.045;

/** Floors, copings, risers and the glowing line under every tier edge. */
function terraces(ctx: ShellContext): void {
  const floor = ctx.parts.get('bowFloor', 'flagshipTravertine', 'lightmap');
  const stone = ctx.parts.get('bowStone', 'flagshipTravertine', 'lightmap');
  const glow = ctx.parts.get('bowGlow', 'lampShade', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  /** Horizontal strips between two z functions. */
  const strips = (xs: number[], y: number, front: (x: number) => number, back: (x: number) => number): void => {
    for (let k = 0; k + 1 < xs.length; k++) {
      const a = xs[k]!;
      const b = xs[k + 1]!;
      const e = 1e-6;
      floor.poly([[a, y, front(a + e)], [b, y, front(b - e)], [b, y, back(b - e)], [a, y, back(a + e)]], UP);
    }
  };
  const mid = span(-XA, XA, 0.2);
  const wall = 2.8;
  // overlook lip, upper and middle terraces
  strips(mid, F[1], (x) => arcZ(E0, x, LIP), () => BOW.hole2);
  strips(mid, T1, (x) => arcZ(E1, x, LIP), (x) => arcZ(E0, x, 0.48));
  const pr = P.R - LIP;
  const ring = Array.from({ length: 33 }, (_, k) => pr * Math.sin(((k - 16) / 16) * (Math.PI / 2)));
  strips(uniqSorted([-XA, ...ring, XA]), T2, (x) => (Math.abs(x) < pr ? P.zc + Math.sqrt(Math.max(0, pr * pr - x * x)) : P.zc), (x) => arcZ(E1, x, 0.48));
  for (const s of [-1, 1] as const) {
    const xs = s > 0 ? [XA, wall] : [-wall, -XA];
    strips(xs, F[1], () => H0, () => BOW.hole2);
    strips(xs, T1, () => H1, () => foot(0));
    strips(xs, T2, () => H2, () => foot(1));
  }
  // edges: a coping standing proud of the riser, the glow line in its shadow, a brass bead under the front
  const edge = (r: Run, y: number, yLow: number): void => {
    const ts = along(r, 0.16);
    const c = (d: number, yy: number): V3[] => ts.map((t) => r.at(t, d, yy));
    const fwd = (p: V3): V3 => {
      const q = r.at(0.5, 3, 0);
      return vnorm([q[0] - p[0], 0, q[2] - p[2]]);
    };
    band(stone, c(LIP, y - COPING), c(LIP, y), fwd);
    band(stone, c(0, y - COPING), c(LIP, y - COPING), () => DOWN);
    band(stone, c(0, yLow + 0.8), c(0, y - COPING), fwd);
    band(glow, c(0.012, y - COPING - 0.03), c(0.012, y - COPING - 0.002), fwd);
    band(glow, c(0, y - COPING - 0.03), c(0.012, y - COPING - 0.03), () => DOWN);
    band(brass, c(LIP + 0.004, y - COPING + 0.004), c(LIP + 0.004, y - COPING + 0.016), fwd);
    band(brass, c(LIP, y - COPING + 0.016), c(LIP + 0.004, y - COPING + 0.016), () => UP);
    band(brass, c(LIP, y - COPING + 0.004), c(LIP + 0.004, y - COPING + 0.004), () => DOWN);
    const cv = along(r, 0.55);
    for (let k = 0; k + 1 < cv.length; k++) ctx.anchors.cove.push([r.at(cv[k]!, 0.05, y - COPING - 0.03), r.at(cv[k + 1]!, 0.05, y - COPING - 0.03)]);
  };
  edge(arcRun(E0, -XA, XA), F[1], T1);
  edge(arcRun(E1, -XA, XA), T1, T2);
  edge(pitRun, T2, PIT);
  // the pit's arms end in a stone face; their outer sides are the lower flights' walls
  for (const s of [-1, 1] as const) {
    stone.poly([[s * (P.R - LIP), PIT, P.zc], [s * XA, PIT, P.zc], [s * XA, T2, P.zc], [s * (P.R - LIP), T2, P.zc]], [0, 0, -1]);
    const zs = [P.zc, ...Array.from({ length: 5 }, (_, j) => foot(2) + (j + 1) * GOING), H2].filter((z, i, a) => i === 0 || z > a[i - 1]! + 1e-6);
    for (let k = 0; k + 1 < zs.length; k++) {
      const zc = (zs[k]! + zs[k + 1]!) / 2;
      const yb = PIT + RISE * (Math.floor((zc - foot(2)) / GOING) + 1);
      stone.poly([[s * XA, yb, zs[k]!], [s * XA, yb, zs[k + 1]!], [s * XA, T2, zs[k + 1]!], [s * XA, T2, zs[k]!]], [s, 0, 0]);
    }
  }
}

/** The floor line down a flank aisle (nosing line on the flights), aft to fore. */
const aisleLine = (z: number): number => {
  for (const k of [2, 1, 0] as const) {
    const low = BOW.y[k + 1]!;
    if (z < foot(k)) return low;
    if (z < BOW.heads[k]) return low + RISE + ((z - foot(k)) / GOING) * RISE;
  }
  return F[1];
};
/** Corners of the aisle line. */
const aisleZs = (z0: number, z1: number, step = 0.24): number[] => {
  const c = uniqSorted([z0, z1, ...([0, 1, 2] as const).flatMap((k) => [foot(k) - 1e-4, foot(k), BOW.heads[k]])].filter((z) => z >= z0 - 1e-9 && z <= z1 + 1e-9), 1e-6);
  return uniqSorted(c.flatMap((z, i) => (i + 1 < c.length ? span(z, c[i + 1]!, step) : [z])), 1e-6);
};

/** Twin flights, their closed walnut strings, and the walnut skirt that follows the floor along each flank. */
function flights(ctx: ShellContext): void {
  const tread = ctx.parts.get('stairs', 'flagshipTravertine', 'lightmap');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const wall = 2.8;
  for (const s of [-1, 1] as const) {
    for (const k of [0, 1, 2] as const) {
      const hi = BOW.y[k]!;
      const lo = BOW.y[k + 1]!;
      const zh = BOW.heads[k];
      const n = BOW.risers[k];
      for (let j = 0; j < n; j++) {
        const z = zh - j * GOING;
        const y = hi - j * RISE;
        tread.poly([[s * XA, y - RISE, z], [s * wall, y - RISE, z], [s * wall, y, z], [s * XA, y, z]], [0, 0, -1]);
        if (j + 1 < n) tread.poly([[s * XA, y - RISE, z - GOING], [s * wall, y - RISE, z - GOING], [s * wall, y - RISE, z], [s * XA, y - RISE, z]], UP);
        // a brass nosing let into the edge of every tread (and of the tier)
        const [xa, xb] = [s * (XA + 0.05), s * (wall - 0.08)];
        cbox(brass, Math.min(xa, xb), Math.max(xa, xb), y, y + 0.004, z + 0.012, z + 0.042, 0.0015, ['y-']);
      }
      if (k === 2) continue;
      // closed string on the tier side
      const zf = foot(k) - 0.12;
      const top = lo + RISE + 0.13;
      const slope = RISE / GOING;
      const prof: V2[] = [[zf, lo], [zh, lo], [zh, hi], [zh + 0.1, hi], [zh + 0.1, hi + 0.13], [zh, hi + 0.13], [zf, top - 0.12 * slope]];
      const x0 = Math.min(s * (XA - 0.06), s * XA);
      extrude(wood, prof, (z, y, x) => [x, y, z], x0, x0 + 0.06, (c, nn) => !(nn[1] < -0.5 && c[1] < hi - 1e-6 && c[1] < lo + 1e-6) && !(nn[1] < -0.5 && Math.abs(c[1] - hi) < 1e-6));
      // a brass cap along the string's top edge
      const cap: V3[] = [[s * (XA - 0.03), top - 0.12 * slope + 0.004, zf], [s * (XA - 0.03), hi + 0.134, zh], [s * (XA - 0.03), hi + 0.134, zh + 0.1]];
      bar(brass, cap.flatMap((p, i) => (i + 1 < cap.length ? span(0, 1, 0.24 / vlen(vsub(cap[i + 1]!, p))).slice(0, -1).map((t) => vadd(p, vscale(vsub(cap[i + 1]!, p), t))) : [p])), 0.009, 8);
    }
    // the skirt: 2.2 cm walnut following the floor, tall enough to close the ribbon glass below the terraces
    const z0 = foot(2) + 0.02;
    const zs = aisleZs(z0, BOW.hole2);
    const topAt = (z: number): number => aisleLine(z) + 0.15;
    const botAt = (z: number): number => (z > 3.94 ? 1.72 : aisleLine(z) - 0.2);
    const xi = 2.766;
    const xo = 2.784;
    const cut = uniqSorted([...zs, 3.94, 3.9401], 1e-6);
    for (let i = 0; i + 1 < cut.length; i++) {
      const [a, b] = [cut[i]!, cut[i + 1]!];
      const e = 1e-6;
      const ta = topAt(a + e), tb = topAt(b - e), ba = Math.max(botAt(a + e), 0), bb = Math.max(botAt(b - e), 0);
      wood.poly([[s * xi, aisleLine(a + e) - 0.2, a], [s * xi, aisleLine(b - e) - 0.2, b], [s * xi, tb, b], [s * xi, ta, a]], [-s, 0, 0]);
      if (a > 3.93) wood.poly([[s * xo, ba, a], [s * xo, bb, b], [s * xo, tb, b], [s * xo, ta, a]], [s, 0, 0]);
      wood.poly([[s * xi, ta, a], [s * 2.8, ta, a], [s * 2.8, tb, b], [s * xi, tb, b]], [0, 1, 0]);
    }
  }
}

/** A run of handrail: rail, a slim mid rail, posts. */
function rails(ctx: ShellContext): void {
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const H = 0.92;
  const post = (x: number, y: number, z: number, h: number): void => {
    bar(bronze, [[x, y, z], [x, y + h * 0.5, z], [x, y + h - 0.02, z]], 0.011, 8, false);
    lathe(bronze, x, y, z, [[0.03, 0], [0.03, 0.006], [0.013, 0.014]], 12);
  };
  const seg = (a: V3, b: V3): V3[] => span(0, 1, 0.24 / vlen(vsub(b, a))).slice(0, -1).map((t) => vadd(a, vscale(vsub(b, a), t)));
  for (const k of [0, 1] as const) {
    // one continuous bar: up one flight, round the tier's edge, down the other
    const e = BOW.edges[k];
    const yl = BOW.y[k + 1]!;
    const yh = BOW.y[k]!;
    const x = XA - 0.03;
    const off = -0.09;
    const foot3 = (s: number, h: number): V3 => [s * x, yl + RISE + h, foot(k) + 0.05];
    const head3 = (s: number, h: number): V3 => [s * x, yh + h, BOW.heads[k] + 0.02];
    const line = (h: number): V3[] => {
      const arc = span(-x, x, 0.12).map((xx): V3 => [xx, yh + h, arcZ(e, xx, off)]);
      return [...seg(foot3(-1, h), head3(-1, h)), ...seg(head3(-1, h), arc[0]!), ...arc, ...seg(arc[arc.length - 1]!, head3(1, h)).slice(1), ...seg(head3(1, h), foot3(1, h)), foot3(1, h)];
    };
    const end = (s: number): V3[] => {
      const f = foot3(s, H);
      return [vadd(f, [0, -0.06, -0.13]), vadd(f, [0, -0.02, -0.12]), vadd(f, [0, -0.004, -0.06])];
    };
    bar(brass, [...end(-1), ...line(H), ...end(1).reverse()], 0.019, 12);
    bar(brass, line(0.5), 0.007, 8);
    for (const xx of span(-x, x, 0.95)) if (Math.abs(xx) < x - 0.1) post(xx, yh, arcZ(e, xx, off), H);
    for (const s of [-1, 1] as const) {
      const [f, h] = [foot3(s, 0), head3(s, 0)];
      for (const t of [0.0, 0.5, 1]) {
        const p = vadd(f, vscale(vsub(h, f), t));
        post(p[0], p[1] + 0.12, p[2], H - 0.12);
      }
    }
  }
  // middle terrace: a rail set back from the pit's ledge
  {
    const e: Edge = { Z: 4.72, R: 3.4 };
    const x = XA - 0.02;
    const arc = (h: number): V3[] => span(-x, x, 0.12).map((xx): V3 => [xx, T2 + h, arcZ(e, xx)]);
    bar(brass, arc(H), 0.019, 12);
    bar(brass, arc(0.5), 0.007, 8);
    for (const xx of span(-x, x, 0.9)) post(xx, T2, arcZ(e, xx), H);
  }
  // wall side: a rail on short brackets, following the aisle; the lower flight has one on the pit's side too
  for (const s of [-1, 1] as const) {
    const zs = aisleZs(foot(2) - 0.05, BOW.hole2 - 0.05).filter((z) => ![0, 1, 2].some((k) => Math.abs(z - foot(k as 0 | 1 | 2) + 1e-4) < 1e-5));
    const yAt = (z: number): number => {
      // the pitch line, eased at the corners
      let a = 0;
      for (const [o, w] of [[-0.16, 1], [-0.08, 2], [0, 2], [0.08, 2], [0.16, 1]] as const) a += (aisleLine(z + o) * w) / 8;
      return a + 0.86;
    };
    const xw = (y: number, z: number): number => ctx.w(y, z);
    const p = (z: number): V3 => {
      const y = yAt(z);
      return [s * (xw(y, Math.max(3.4, z)) - 0.075), y, z];
    };
    bar(brass, zs.map(p), 0.017, 10);
    for (const z of [2.95, 4.35, 5.3, 6.4, 7.45, 8.5, 9.6, 10.52]) {
      const q = p(z);
      const wx = s * (xw(q[1] - 0.05, Math.max(3.4, z)) + 0.002);
      tube(brass, [wx, q[1] - 0.05, z], [q[0], q[1] - 0.05, z], 0.006, 6, [false, true]);
      tube(brass, [q[0], q[1] - 0.05, z], [q[0], q[1] - 0.012, z], 0.006, 6, [false, false]);
      tube(brass, [wx, q[1] - 0.05, z], [wx - s * 0.012, q[1] - 0.05, z], 0.022, 10, [false, true]);
    }
  }
}

// ------------------------------------------------------------------------------------------------ seating
const SEAT = { depth: 0.64, h: 0.45, back: 0.93 } as const;
/** The upholstered line of a banquette (d, v): seat front, over the seat, up the back and over its top. */
const SEAT_LINE: V2[] = [[0.585, 0.215], [0.618, 0.235], [0.638, 0.275], [0.642, 0.33], [0.632, 0.385], [0.6, 0.425], [0.55, 0.443], [0.46, 0.452], [0.34, 0.45], [0.24, 0.438], [0.18, 0.425]];
const BACK_LINE: V2[] = [[0.2, 0.4], [0.196, 0.47], [0.182, 0.56], [0.165, 0.66], [0.15, 0.76], [0.138, 0.84], [0.12, 0.895], [0.088, 0.923], [0.045, 0.932], [0.0, 0.925]];

/** One curved banquette on floor `y`: walnut toe-kick and rail, separate seat cushions, a channelled back. */
function bench(ctx: ShellContext, r: Run, y: number, t0: number, t1: number, ends: [boolean, boolean]): void {
  const hide = ctx.parts.get('bowLeather', 'leather', 'vertex');
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const ts = along(r, 0.12, t0, t1);
  const c = (d: number, v: number, tt = ts): V3[] => tt.map((t) => r.at(t, d, y + v));
  const fwd = (p: V3): V3 => {
    const q = r.at(0.5, 3, 0);
    return vnorm([q[0] - p[0], 0, q[2] - p[2]]);
  };
  band(wood, c(0.5, 0), c(0.5, 0.1), fwd);
  band(wood, c(0.5, 0.1), c(0.6, 0.1), () => DOWN);
  band(wood, c(0.6, 0.1), c(0.6, 0.205), fwd);
  band(wood, c(0.56, 0.205), c(0.6, 0.205), () => UP);
  band(brass, c(0.603, 0.108), c(0.603, 0.118), fwd);
  band(brass, c(0.6, 0.118), c(0.603, 0.118), () => UP);
  band(brass, c(0.6, 0.108), c(0.603, 0.108), () => DOWN);
  // seat cushions ~0.72 m: each swells between its seams
  const len = r.len * (t1 - t0);
  const n = Math.max(1, Math.round(len / 0.72));
  for (let k = 0; k < n; k++) {
    const a = t0 + ((t1 - t0) * k) / n;
    const b = t0 + ((t1 - t0) * (k + 1)) / n;
    const w = len / n;
    const st = uniqSorted([0, 0.004, 0.014, 0.035, 0.07, ...span(0.13, w - 0.13, 0.13), w - 0.07, w - 0.035, w - 0.014, w - 0.004, w]);
    const G = st.map((s) => {
      const q = Math.min(s, w - s);
      const dip = 0.02 * (1 - Math.sqrt(1 - (1 - clamp(q / 0.035, 0, 1)) ** 2)) - 0.007 * Math.sin((Math.PI * s) / w);
      return SEAT_LINE.map(([d, v]) => {
        const m: V2 = [d - 0.36, v - 0.3];
        const l = Math.hypot(...m);
        return r.at(a + ((b - a) * s) / w, d - (m[0] / l) * dip, y + v - (m[1] / l) * dip);
      });
    });
    patch(hide, G, (p, i) => vsub(p, r.at(a + ((b - a) * st[i]!) / w, 0.36, y + 0.28)));
  }
  // the back: vertical channels, stitched between
  const m = Math.max(3, Math.round(len / 0.125));
  const cols = Array.from({ length: m * 6 + 1 }, (_, k) => k / (m * 6));
  const Gb = cols.map((q, i) => {
    const f = (i % 6) / 6;
    const puff = 0.026 * Math.sqrt(Math.sin(Math.PI * f)) - 0.012;
    return BACK_LINE.map(([d, v], j) => {
      const e = smooth(j / 2) * smooth((BACK_LINE.length - 1 - j) / 3);
      return r.at(t0 + (t1 - t0) * q, d + puff * e, y + v + (j > 6 ? puff * 0.5 * e : 0));
    });
  });
  patch(hide, Gb, (p, i) => vsub(p, r.at(t0 + (t1 - t0) * cols[i]!, -0.05, y + 0.6)));
  // solid walnut end panels
  for (const [t, on, dir] of [[t0, ends[0], -1], [t1, ends[1], 1]] as const) {
    if (!on) continue;
    const eps = 1e-3;
    const tan = vnorm(vsub(r.at(t + eps, 0.3, 0), r.at(t - eps, 0.3, 0)));
    const out = vscale(tan, dir);
    const side: V2[] = [[0, 0], [0.62, 0], [0.665, 0.03], [0.665, 0.5], [0.64, 0.545], [0.59, 0.565], [0.32, 0.6], [0.245, 0.65], [0.21, 0.74], [0.19, 0.9], [0.165, 0.955], [0.12, 0.975], [0, 0.975]];
    extrude(
      wood,
      side,
      (d, v, w) => vadd(r.at(t, d, y + v), vscale(out, w)),
      0.002,
      0.045,
      (cc, nn) => !(nn[1] < -0.5 && cc[1] < y + 0.01) && !(vdot(nn, fwd(cc)) < -0.6),
    );
  }
}

function banquettes(ctx: ShellContext): void {
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const X = XA - 0.062;
  for (const [e, y] of [[E0, T1], [E1, T2]] as const) {
    const r = arcRun(e, -X, X);
    const te = 0.42 / (2 * X);
    bench(ctx, r, y, te, 1 - te, [true, true]);
    // built-in side tables at both ends, each with a lamp
    for (const s of [-1, 1] as const) {
      const [a, b] = s < 0 ? [0.0005, te - 0.018] : [1 - te + 0.018, 0.9995];
      const ts = span(a, b, 0.12 / r.len);
      const c = (d: number, v: number): V3[] => ts.map((t) => r.at(t, d, y + v));
      const side = (t: number, dir: number): void => wood.poly([r.at(t, 0, y), r.at(t, 0.52, y), r.at(t, 0.52, y + 0.5), r.at(t, 0, y + 0.5)], [dir, 0, 0]);
      band(wood, c(0.52, 0), c(0.52, 0.5), () => [0, 0, -1]);
      side(a, -1);
      side(b, 1);
      // the top: 3 cm, overhanging, brass line under it
      band(wood, c(0.55, 0.51), c(0.55, 0.54), () => [0, 0, -1]);
      patch(wood, ts.map((t) => [0, 0.25, 0.55].map((d) => r.at(t, d, y + 0.54))), () => UP);
      patch(wood, ts.map((t) => [0.3, 0.55].map((d) => r.at(t, d, y + 0.51))), () => DOWN);
      band(brass, c(0.526, 0.5), c(0.526, 0.51), () => [0, 0, -1]);
      const q = r.at((a + b) / 2, 0.24, y + 0.54);
      lamp(ctx, q[0], q[1], q[2], 1);
      if (s > 0) books(ctx, r.at((a + b) / 2, 0.45, y + 0.54), 0.3, e === E0 ? 3 : 2);
    }
  }
  // the pit
  bench(ctx, pitRun, PIT, 0.018, 0.982, [true, true]);
}

/** A brass reading lamp with a glowing linen dome (jet-age mushroom); `k` scales it. */
function lamp(ctx: ShellContext, x: number, y: number, z: number, k: number): void {
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const shade = ctx.parts.get('bowLamps', 'lampShade', 'vertex');
  lathe(brass, x, y, z, [[0.075 * k, 0], [0.075 * k, 0.008], [0.06 * k, 0.016], [0.018 * k, 0.026], [0.009, 0.05], [0.009, 0.27 * k]], 20);
  lathe(shade, x, y + 0.24 * k, z, [[0.128 * k, 0], [0.13 * k, 0.012], [0.12 * k, 0.05], [0.094 * k, 0.085], [0.052 * k, 0.108], [0, 0.116]], 28);
  lathe(brass, x, y + 0.24 * k + 0.115, z, [[0.012, 0], [0.012, 0.006], [0.006, 0.014], [0, 0.016]], 12);
  ctx.anchors.lamps.push([x, y + 0.28 * k, z]);
}

/** A small stack of books, slightly fanned. */
function books(ctx: ShellContext, at: V3, yaw: number, n: number): void {
  const mats = ['leather', 'woolBorder', 'bronze', 'leather'] as const;
  let y = at[1];
  for (let k = 0; k < n; k++) {
    const w = 0.105 - k * 0.008;
    const d = 0.075 - k * 0.006;
    const h = 0.026 + ((k * 7) % 3) * 0.006;
    book(ctx, [at[0], y, at[2]], yaw + k * 0.22 - 0.2, w, d, h, mats[k % 4]!);
    y += h;
  }
}
function book(ctx: ShellContext, at: V3, yaw: number, w: number, d: number, h: number, mat: 'leather' | 'woolBorder' | 'bronze'): void {
  const cover = mat === 'leather' ? ctx.parts.get('bowLeather', 'leather', 'vertex') : mat === 'bronze' ? ctx.parts.get('bronze', 'bronze', 'vertex') : ctx.parts.get('bowRug', 'woolBorder', 'vertex');
  const page = ctx.parts.get('bowPages', 'flagshipPlaster', 'vertex');
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const L = (x: number, y: number, z: number): V3 => [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c];
  const slab = (acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, top: boolean): void => {
    const P8 = [L(x0, y0, z0), L(x1, y0, z0), L(x1, y0, z1), L(x0, y0, z1), L(x0, y1, z0), L(x1, y1, z0), L(x1, y1, z1), L(x0, y1, z1)];
    const m = vavg(P8);
    for (const f of [...(top ? [[4, 5, 6, 7]] : []), [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) {
      const q = f.map((i) => P8[i]!);
      acc.poly(q, vsub(vavg(q), m));
    }
  };
  slab(cover, -w, w, 0.0005, 0.004, -d, d, true);
  slab(page, -w + 0.006, w - 0.006, 0.0042, h - 0.004, -d + 0.005, d - 0.005, false);
  slab(cover, -w, w, h - 0.0038, h - 0.0002, -d, d, true);
}

// ------------------------------------------------------------------------------------------------ the prow
/** Plan of the prow at Deck-1 height, set in by d: the east half from z 3.4 round to the axis. */
function nosePlan(d: (v: number) => number, y = 1.12): { p: V2; v: number }[] {
  const p = bowEnd();
  const t = p.o.h.tAtY(y);
  const a = p.A(t);
  const zA = p.zA(t);
  const raw: { p: V2; v: number }[] = [];
  for (const v of span(-1, 0, 0.34)) raw.push({ p: [a.x, zA + (IX.bowScreenZ - zA) * -v], v });
  for (const v of span(0, 1, 0.0625).slice(1)) {
    const q = p.fillet(t, v);
    raw.push({ p: [q[0], q[2]], v });
  }
  const b = p.inset(t, E.prowCornerRadius);
  for (const x of span(b[0], 0, 0.18).slice(1)) raw.push({ p: [x, p.zf(x, y)], v: 1 + (1 - x / b[0]) });
  return raw.map((q, k) => {
    const u = raw[Math.max(0, k - 1)]!.p;
    const w = k === raw.length - 1 ? ([-raw[k - 1]!.p[0], raw[k - 1]!.p[1]] as V2) : raw[k + 1]!.p;
    const l = Math.hypot(w[0] - u[0], w[1] - u[1]) || 1;
    // inward: left of the walk from the east flank round to the axis is out, so turn right
    const n: V2 = [(w[1] - u[1]) / l, -(w[0] - u[0]) / l];
    return { p: [q.p[0] + n[0] * d(q.v), q.p[1] + n[1] * d(q.v)] as V2, v: q.v };
  });
}
const whole = (h: V2[]): V2[] => [...h, ...h.slice(0, -1).reverse().map(([x, z]): V2 => [-x, z])];

/** Prow lining up to the glass, the sill round its foot, the pit floor, slim mullions behind the exterior's. */
function nose(ctx: ShellContext): void {
  const wal = ctx.parts.get('walls', 'flagshipWalnut', 'lightmap');
  const pla = ctx.parts.get('wallsPlaster', 'flagshipPlaster', 'lightmap');
  const floor = ctx.parts.get('bowFloor', 'flagshipTravertine', 'lightmap');
  const stone = ctx.parts.get('bowStone', 'flagshipTravertine', 'lightmap');
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const glow = ctx.parts.get('bowGlow', 'lampShade', 'vertex');
  const p = bowEnd();
  const h = p.o.h;
  const WRAP = 0.55;
  const IN = IX.wallInset;
  const yTop = IX.ceil[2];
  // ---- the lining: flank strip and corner radius, 0.2 m inside the skin
  const skin = (t: number, v: number): V3 => {
    if (v >= 0) return p.fillet(t, v);
    const a = p.A(t);
    return [a.x, a.y, p.zA(t) + (IX.bowScreenZ - p.zA(t)) * -v];
  };
  const hint = (q: V3): V3 => [q[0], (q[1] - 5) * 0.3, -1];
  const tRows = span(h.tAtY(E.bodyBottomY + 1e-3), h.marks.total - 1e-3, 0.06);
  /** The surface d inside the skin as (height, v) -> point: one tabulated column per v (the lining of a leaning wall
   *  sits a little lower than its skin, so columns are looked up by their own height). */
  const inner = (d: number): ((y: number, v: number) => V3) => {
    const S = offsetSurface(skin, -d, hint);
    const cols = new Map<number, V3[]>();
    return (y, v) => {
      let c = cols.get(v);
      if (!c) cols.set(v, (c = tRows.map((t) => S(t, v))));
      let k = 0;
      while (k + 2 < c.length && c[k + 1]![1] < y) k++;
      const [a, b] = [c[k]!, c[k + 1]!];
      const f = clamp((y - a[1]) / (b[1] - a[1]), 0, 1);
      return [a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f];
    };
  };
  const lining = inner(IN);
  const vs = [-1, -0.5, ...span(0, WRAP, 0.055)];
  const row = (y: number): V3[] => vs.map((v) => lining(y, v));
  const yC = BOW.cornice;
  const ysW = uniqSorted([PIT, ...span(1.1, E.waistY, 0.6), ...span(E.waistY, yC, 0.2)]);
  const ysP = span(yC, yTop, 0.16);
  for (const s of [1, -1] as const) {
    const M = (q: V3): V3 => [s * q[0], q[1], q[2]];
    for (const [acc, ys] of [[wal, ysW], [pla, ysP]] as const) {
      const R = ys.map((y) => row(y).map(M));
      let along0 = 0;
      const U = R[0]!.map((q, j) => (j ? (along0 -= vlen(vsub(q, R[0]![j - 1]!))) : 0) + IX.bowScreenZ);
      let up = 0;
      const V = R.map((r, i) => (i ? (up += vlen(vsub(r[0]!, R[i - 1]![0]!))) : 0) + ys[0]!);
      patch(acc, R, (q) => [-q[0], 0, 1], (_q, i, j) => [U[j]! / acc.tile, V[i]! / acc.tile]);
    }
    // the reveal at the glass edge: bronze, back to the glass
    const near = inner(0.035);
    const ys = uniqSorted([...ysW.filter((y) => y >= 1.06), ...ysP]);
    band(bronze, ys.map((y) => M(lining(y, WRAP))), ys.map((y) => M(near(y, WRAP))), (q) => [-q[0], 0, -0.4]);
  }
  // ---- the cornice at the Deck-3 line (level with the exterior mullion): flanks and prow, one continuous ledge
  {
    const zEnd = arcZ(SCREEN, 2.5);
    const memo = new Map<number, (y: number, v: number) => V3>();
    const deep = (d: number): ((y: number, v: number) => V3) => memo.get(d) ?? memo.set(d, inner(d)).get(d)!;
    const flank = span(zEnd, IX.bowScreenZ, 0.24);
    for (const s of [1, -1] as const) {
      const line = (d: number, y: number): V3[] => [
        ...flank.slice(0, -1).map((z): V3 => [s * (ctx.w(y, z) - d), y, z]),
        ...vs.map((v): V3 => {
          const q = deep(IN + d)(y, v);
          return [s * q[0], y, q[2]];
        }),
      ];
      const into = (q: V3): V3 => [-q[0], 0, q[2] < 2.4 ? 0.6 : 0];
      const D = 0.13;
      band(wood, line(0, yC - 0.05), line(D - 0.04, yC - 0.02), () => DOWN);
      band(wood, line(D - 0.04, yC - 0.02), line(D, yC - 0.02), () => DOWN);
      band(wood, line(D, yC - 0.02), line(D, yC + 0.06), into);
      band(wood, line(D - 0.018, yC + 0.06), line(D, yC + 0.06), () => UP);
      band(wood, line(D - 0.018, yC + 0.0), line(D - 0.018, yC + 0.06), (q) => vscale(into(q), -1));
      band(glow, line(0.004, yC + 0.0), line(D - 0.018, yC + 0.0), () => UP);
      band(glow, line(0.006, yC + 0.0), line(0.006, yC + 0.045), into);
      band(brass, line(D + 0.004, yC - 0.002), line(D + 0.004, yC + 0.01), into);
      band(brass, line(D, yC + 0.01), line(D + 0.004, yC + 0.01), () => UP);
      band(brass, line(D, yC - 0.002), line(D + 0.004, yC - 0.002), () => DOWN);
      const c = line(0.06, yC + 0.03);
      for (let k = 0; k + 4 < c.length; k += 4) ctx.anchors.cove.push([c[k]!, c[k + 4]!]);
    }
  }
  // ---- the sill round the foot of the glass
  const yS = 1.05;
  const dep = (v: number): number => IN + 0.13 * smooth((v - 0.05) / 0.3);
  const from = nosePlan(() => 0).findIndex((q) => q.v >= 0);
  const pl = (d: (v: number) => number): V2[] => whole(nosePlan(d).slice(from).map((q) => q.p));
  const face = pl(dep);
  const lift = (r: V2[], y: number): V3[] => r.map(([x, z]) => [x, y, z]);
  const inward = (q: V3): V3 => vnorm([-q[0] * 0.8, 0, 3.2 - q[2]]);
  band(stone, lift(face, PIT), lift(face, yS - 0.05), inward);
  const nose1 = pl((v) => dep(v) + 0.03);
  band(wood, lift(nose1, yS - 0.05), lift(nose1, yS), inward);
  band(wood, lift(face, yS - 0.05), lift(nose1, yS - 0.05), () => DOWN);
  patch(wood, lift(nose1, yS).map((q, i) => [q, lift(pl(() => 0.11), yS)[i]!, lift(pl(() => 0.03), yS)[i]!]), () => UP);
  band(glow, lift(pl((v) => dep(v) + 0.01), yS - 0.075), lift(pl((v) => dep(v) + 0.01), yS - 0.052), inward);
  // brass air grille let into the sill
  for (const g of [0.1, 0.118, 0.136, 0.154]) {
    const a = pl(() => g).slice(4, -4);
    const b = pl(() => g + 0.008).slice(4, -4);
    band(brass, lift(a, yS + 0.0025), lift(b, yS + 0.0025), () => UP);
  }
  // ---- the pit floor: strips from the sill back to the banquette's toe and the first risers
  {
    const half = face.slice(0, (face.length + 1) / 2);
    const front = (x: number): number => {
      const ax = Math.abs(x);
      for (let k = half.length - 1; k > 0; k--) {
        const [a, b] = [half[k]!, half[k - 1]!];
        if (ax >= a[0] - 1e-9 && ax <= b[0] + 1e-9 && b[0] - a[0] > 1e-9) return a[1] + ((b[1] - a[1]) * (ax - a[0])) / (b[0] - a[0]);
      }
      return half[0]![1];
    };
    const toe = P.R - 0.49;
    const back = (x: number): number => {
      const ax = Math.abs(x);
      return ax > XA ? foot(2) : ax > toe ? P.zc : P.zc + Math.sqrt(toe * toe - x * x);
    };
    const xMax = half[0]![0];
    const right = uniqSorted([0, xMax - 1e-4, toe, XA, ...half.map((q) => q[0]).filter((x) => x < xMax - 1e-3), ...Array.from({ length: 13 }, (_, k) => toe * Math.sin((k / 13) * (Math.PI / 2)))], 2e-3);
    for (const s of [1, -1] as const) {
      for (let k = 0; k + 1 < right.length; k++) {
        const [a, b] = [right[k]!, right[k + 1]!];
        const e = 1e-6;
        floor.poly([[s * a, PIT, front(a + e)], [s * b, PIT, front(b - e)], [s * b, PIT, back(b - e)], [s * a, PIT, back(a + e)]], UP);
      }
    }
  }
  // ---- mullions: the inside of the champagne lines on the glass (deck lines right round, two uprights)
  const [behind, proud] = [inner(0.018), inner(0.07)];
  const line3 = (y: number, d: number): V3[] => {
    const b = p.inset(h.tAtY(y), E.prowCornerRadius);
    const corner = span(WRAP, 1, 0.09).map((v) => (d < 0.05 ? behind : proud)(y, v));
    const xs = span(b[0], 0, 0.2).slice(1);
    // the glass's own normal leans down with the rake: step straight back instead
    const right = [...corner, ...xs.map((x): V3 => [x, y, p.zf(x, y) + d])];
    return [...right, ...right.slice(0, -1).reverse().map(([x, yy, z]): V3 => [-x, yy, z])];
  };
  for (const y of [E.waistLineY, 7.07]) {
    const [a0, a1, b0, b1] = [line3(y - 0.022, 0.018), line3(y + 0.022, 0.018), line3(y - 0.022, 0.07), line3(y + 0.022, 0.07)];
    band(brass, b0, b1, inward);
    band(brass, a0, b0, () => DOWN);
    band(brass, a1, b1, () => UP);
  }
  const tb = h.tAtY(1.1);
  const xm = (y: number): number => 0.5 * p.inset(clamp(h.tAtY(y), tb, h.marks.total), E.prowCornerRadius)[0];
  const ysM = span(yS + 0.001, 9.0, 0.24);
  for (const s of [1, -1] as const) {
    const col = (dx: number, d: number): V3[] => ysM.map((y) => [s * xm(y) + dx, y, p.zf(xm(y), y) + d]);
    band(brass, col(-0.017, 0.062), col(0.017, 0.062), () => [0, 0, 1]);
    band(brass, col(-0.017, 0.016), col(-0.017, 0.062), () => [-1, 0, 0]);
    band(brass, col(0.017, 0.016), col(0.017, 0.062), () => [1, 0, 0]);
  }
  noseCeiling(ctx, lining, inner(0.05));
}

/** The flat ceiling carried forward from the shell to the head of the glass, and the bronze head that closes it. */
function noseCeiling(ctx: ShellContext, lining: (y: number, v: number) => V3, near: (y: number, v: number) => V3): void {
  const pla = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const y = IX.ceil[2];
  const p = bowEnd();
  const edge: V3[] = [-1, -0.5, ...span(0, 0.55, 0.11)].map((v) => lining(y - 1e-3, v));
  const last = edge[edge.length - 1]!;
  // from the lining's end across to the axis, just behind the glass
  const zFace = p.zf(0, y) + 0.24;
  const across = span(last[0], 0, 0.3).slice(1).map((x): V3 => [x, y, zFace + (last[2] - zFace) * (x / last[0]) ** 2]);
  const half = [...edge, ...across].map((q): V3 => [q[0], y, q[2]]);
  for (const s of [1, -1] as const) {
    for (let k = 0; k + 1 < half.length; k++) {
      const [a, b] = [half[k]!, half[k + 1]!];
      if (Math.abs(a[0] - b[0]) < 1e-5) continue;
      pla.poly([[s * a[0], y, IX.bowScreenZ], [s * b[0], y, IX.bowScreenZ], [s * b[0], y, b[2]], [s * a[0], y, a[2]]], DOWN);
    }
    const low = across.map((q): V3 => [s * q[0], y, q[2]]);
    const high = across.map((q): V3 => [s * q[0], y + 0.1, Math.max(0.3, q[2] - 0.12)]);
    band(bronze, [[s * last[0], y, last[2]], ...low], [[s * near(y - 1e-3, 0.55)[0], y + 0.1, near(y - 1e-3, 0.55)[2]], ...high], () => [0, -0.6, -1]);
  }
}

// ------------------------------------------------------------------------------------------------ overhead
/** The walnut screen over the overlook (it closes Deck 3), and the ceiling's stepped rings. */
const SCREEN: Edge = { Z: 10.42, R: 7 };
const RINGS: readonly { e: Edge; y: number }[] = [
  { e: { Z: 5.7, R: 4.9 }, y: 9.58 },
  { e: { Z: 8.1, R: 5.9 }, y: 9.36 },
];

function heavens(ctx: ShellContext): void {
  const pla = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const glow = ctx.parts.get('bowGlow', 'lampShade', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const wood = ctx.parts.get('bowScreen', 'flagshipWalnut', 'vertex');
  // ---- stepped rings: each drops 0.22 m, a cove glowing over its lip
  RINGS.forEach((r, i) => {
    const yUp = i === 0 ? IX.ceil[2] : RINGS[i - 1]!.y;
    const next = RINGS[i + 1]?.e ?? SCREEN;
    const xE = (y: number): number => {
      let x = 2.4;
      for (let k = 0; k < 6; k++) x = ctx.w(y, arcZ(r.e, x));
      return x;
    };
    const cs = span(-1, 1, 0.075);
    const lipTop = yUp - 0.085;
    const at = (y: number, d: number): V3[] => {
      const X = xE(y);
      return cs.map((c): V3 => [c * X, y, arcZ(r.e, c * X, d)]);
    };
    const front = (): V3 => [0, 0, -1];
    band(pla, at(r.y, 0), at(lipTop, 0), front);
    band(pla, at(lipTop, 0), at(lipTop, -0.1), () => UP);
    band(glow, at(lipTop + 0.002, -0.1), at(yUp - 0.002, -0.1), front);
    band(brass, at(r.y - 0.006, 0.006), at(r.y + 0.008, 0.006), front);
    band(brass, at(r.y - 0.006, 0.006), at(r.y - 0.006, -0.012), () => DOWN);
    band(brass, at(r.y + 0.008, 0), at(r.y + 0.008, 0.006), () => UP);
    const X = xE(r.y);
    for (let k = 0; k + 1 < cs.length; k++) {
      const [a, b] = [cs[k]! * X, cs[k + 1]! * X];
      pla.poly([[a, r.y, arcZ(r.e, a)], [b, r.y, arcZ(r.e, b)], [b, r.y, arcZ(next, b, -0.02)], [a, r.y, arcZ(next, a, -0.02)]], DOWN);
    }
    const c = at(lipTop + 0.04, -0.05);
    for (let k = 0; k + 4 < c.length; k += 4) ctx.anchors.cove.push([c[k]!, c[k + 4]!]);
  });
  // ---- the screen: half-round walnut battens following the tumblehome, from the overlook's ceiling to the last ring
  const y0 = IX.ceil[1];
  const y1 = RINGS[RINGS.length - 1]!.y;
  const zW = arcZ(SCREEN, 2.5);
  const NB = 58;
  const q = 5;
  const ys = span(y0, y1, 0.24);
  const G = Array.from({ length: NB * q + 1 }, (_, i) => {
    const c = -1 + (2 * i) / (NB * q);
    const puff = 0.03 * Math.sqrt(Math.sin((Math.PI * (i % q)) / q));
    return ys.map((y): V3 => {
      const x = c * (ctx.w(y, zW) + 0.004);
      return [x, y, arcZ(SCREEN, x, puff)];
    });
  });
  const t = wood.tile;
  patch(wood, G, () => [0, 0, -1], (p, i) => [p[1] / t, (Math.floor(i / q) * 0.137 + p[0]) / t]);
  // its foot: a bronze shoe with a glow line, and the soffit back to the overlook's ceiling
  {
    const xs = span(-ctx.w(y0, zW), ctx.w(y0, zW), 0.2);
    const c = (d: number, y: number): V3[] => xs.map((x) => [x, y, arcZ(SCREEN, x, d)]);
    band(bronze, c(0.045, y0 - 0.02), c(0.045, y0 + 0.05), () => [0, 0, -1]);
    band(bronze, c(0, y0 + 0.05), c(0.045, y0 + 0.05), () => UP);
    band(bronze, c(-0.02, y0 - 0.02), c(0.045, y0 - 0.02), () => DOWN);
    band(glow, c(-0.05, y0 - 0.012), c(-0.02, y0 - 0.012), () => DOWN);
    for (let k = 0; k + 1 < xs.length; k++) pla.poly([[xs[k]!, y0 - 0.001, arcZ(SCREEN, xs[k]!, -0.05)], [xs[k + 1]!, y0 - 0.001, arcZ(SCREEN, xs[k + 1]!, -0.05)], [xs[k + 1]!, y0 - 0.001, BOW.hole3 + 0.012], [xs[k]!, y0 - 0.001, BOW.hole3 + 0.012]], DOWN);
    const cv = c(0.1, y0 - 0.02);
    for (let k = 0; k + 5 < cv.length; k += 5) ctx.anchors.cove.push([cv[k]!, cv[k + 5]!]);
  }
  // ---- the emblem: a brass sun on the meridian, lit from behind
  {
    const cy = 8.12;
    const zc = arcZ(SCREEN, 0, 0.03);
    const disc = (acc: Acc, prof: V2[], seg: number, off: (r: number) => number = () => 0): void => {
      const D = Array.from({ length: seg + 1 }, (_, k) => {
        const a = (k / seg) * Math.PI * 2;
        return prof.map(([r, d]): V3 => {
          const x = r * Math.cos(a);
          return [x, cy + r * Math.sin(a), zc - d - (x * x) / (2 * SCREEN.R) - off(r)];
        });
      });
      patch(acc, D, () => [0, 0, -1]);
    };
    disc(glow, [[0.52, 0.02], [0.6, 0.012], [0.68, 0.006]], 72);
    disc(brass, [[0.0, 0.085], [0.12, 0.084], [0.24, 0.079], [0.36, 0.07], [0.46, 0.058], [0.53, 0.044], [0.555, 0.03]], 72);
    disc(brass, [[0.69, 0.004], [0.692, 0.03], [0.705, 0.036], [0.718, 0.03], [0.72, 0.004]], 72);
    // horizon and meridian: slim brass bars from the sun to the edges of the screen
    const xs = (s: number): number[] => span(s * 0.72, s * (ctx.w(cy, zW) - 0.02), 0.2);
    for (const s of [1, -1]) bar(brass, xs(s).map((x): V3 => [x, cy, arcZ(SCREEN, x, 0.036)]), 0.007, 8);
    bar(brass, span(cy + 0.72, y1 - 0.01, 0.2).map((y): V3 => [0, y, zc - 0.006]), 0.007, 8);
    bar(brass, span(y0 + 0.05, cy - 0.72, 0.2).map((y): V3 => [0, y, zc - 0.006]), 0.007, 8);
    ctx.anchors.lamps.push([0, cy, zc - 0.14]);
  }
}

// ------------------------------------------------------------------------------------------------ the overlook
/** The library wall behind the overlook, east of the Promenade's mouth. */
function overlook(ctx: ShellContext): void {
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const glow = ctx.parts.get('bowGlow', 'lampShade', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const z1 = BOW.back;
  const x0 = -0.45;
  planarWall(ctx, { axis: 'z', at: z1, dir: -1 }, x0, 3, F[1], IX.ceil[1], F[1] + IX.datum);
  const D = 0.34;
  const zf = z1 - D;
  const xa = x0 + 0.06;
  const xb = 2.36;
  const yB = F[1];
  const yT = F[1] + 2.36;
  const n = 4;
  const T = 0.032;
  // carcass: base cupboards, uprights, four shelves, a cornice
  cbox(wood, xa, xb, yB + 0.08, yB + 0.72, zf - 0.05, z1, 0.004, ['z+', 'y-']);
  box(wood, xa + 0.03, xb - 0.03, yB, yB + 0.08, zf, z1, ['z+', 'y-', 'y+']);
  cbox(wood, xa - 0.015, xb + 0.015, yB + 0.72, yB + 0.755, zf - 0.075, z1, 0.006, ['z+']);
  cbox(wood, xa - 0.02, xb + 0.02, yT, yT + 0.07, zf - 0.03, z1, 0.01, ['z+']);
  const w = (xb - xa) / n;
  for (let k = 0; k <= n; k++) {
    const x = xa + k * w;
    cbox(wood, x - T / 2, x + T / 2, yB + 0.755, yT, zf, z1, 0.004, ['z+', 'y-', 'y+']);
    if (k === n) break;
    // cupboard doors: a raised panel and a brass knob each
    cbox(wood, x + 0.025, x + w - 0.025, yB + 0.11, yB + 0.69, zf - 0.064, zf - 0.05, 0.005, ['z+']);
    tube(brass, [x + (k % 2 ? 0.06 : w - 0.06), yB + 0.56, zf - 0.064], [x + (k % 2 ? 0.06 : w - 0.06), yB + 0.56, zf - 0.086], 0.011, 10, [false, true]);
    const [a, b] = [x + T / 2, x + w - T / 2];
    const bays = [yB + 0.755, yB + 1.18, yB + 1.6, yB + 2.0, yT];
    for (let j = 0; j + 1 < bays.length; j++) {
      const ya = bays[j]! + (j ? 0.026 : 0);
      if (j) cbox(wood, a, b, bays[j]!, bays[j]! + 0.026, zf + 0.012, z1, 0.003, ['z+', 'x-', 'x+']);
      box(glow, a + 0.01, b - 0.01, bays[j + 1]! - 0.008, bays[j + 1]! - 0.0005, zf + 0.024, zf + 0.036, ['y+']);
      ctx.anchors.lamps.push([(a + b) / 2, bays[j + 1]! - 0.03, zf + 0.03]);
      shelf(ctx, a + 0.012, b - 0.012, ya, zf + 0.05, (bays[j + 1]! - ya) * 0.94, k * 5 + j);
    }
  }
}

/** A run of books (and now and then an object) on a shelf, spines toward -z. */
function shelf(ctx: ShellContext, x0: number, x1: number, y: number, z: number, h: number, seed: number): void {
  let s = 1 + ((seed * 7919) % 9973);
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const accs = [
    ctx.parts.get('bowLeather', 'leather', 'vertex'),
    ctx.parts.get('bowRug', 'woolBorder', 'vertex'),
    ctx.parts.get('bronze', 'bronze', 'vertex'),
    ctx.parts.get('bowPages', 'flagshipPlaster', 'vertex'),
    ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex'),
  ];
  const gap = seed % 3 === 1 ? 0.55 : seed % 5 === 2 ? 0.7 : 1;
  let x = x0;
  const end = x0 + (x1 - x0) * gap;
  while (x < end - 0.05) {
    const w = 0.022 + rnd() * 0.026;
    const hh = h * (0.62 + rnd() * 0.24);
    const a = accs[[0, 0, 1, 2, 3, 0, 4, 2][Math.floor(rnd() * 8)]!]!;
    cbox(a, x, x + w - 0.0012, y, y + hh, z + rnd() * 0.018, z + 0.2, 0.0025, ['y-', 'z+']);
    x += w;
  }
  if (gap < 1) {
    const cx = (end + x1) / 2 + 0.01;
    const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
    if (seed % 2) lathe(bronze, cx, y, z + 0.1, [[0.035, 0], [0.036, 0.01], [0.014, 0.03], [0.012, 0.05], [0.045, 0.09], [0.056, 0.13], [0.045, 0.17], [0.014, 0.2], [0.012, 0.215], [0.022, 0.225], [0.02, 0.23], [0, 0.23]], 20);
    else lathe(ctx.parts.get('bowBrass', 'brass', 'vertex'), cx, y, z + 0.1, [[0.05, 0], [0.05, 0.01], [0.012, 0.02], [0.012, 0.06], [0.04, 0.075], [0.062, 0.11], [0.066, 0.13], [0.062, 0.15], [0.04, 0.185], [0, 0.2]], 20);
  }
}

// ------------------------------------------------------------------------------------------------ furniture
const TABLE = { x: 0, z: 2.88, r: 0.33 } as const;
const T1_CHAIRS: readonly [number, number, number][] = [[-0.72, 8.38, 0.16], [0.72, 8.38, -0.16]];
const T2_TABLES: readonly [number, number][] = [[-0.62, 6.1], [0.66, 6.08]];
const SCOPE = { x: 0.62, z: 11.35 } as const;

function pedestal(ctx: ShellContext, x: number, y: number, z: number, r: number, h: number): void {
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  lathe(brass, x, y, z, [[r * 0.62, 0], [r * 0.62, 0.006], [r * 0.5, 0.014], [0.05, 0.03], [0.022, 0.07], [0.02, h * 0.55], [0.034, h - 0.06], [0.09, h - 0.03]], 28);
  lathe(wood, x, y + h - 0.03, z, [[0.09, 0], [r - 0.035, 0.0], [r - 0.006, 0.012], [r, 0.02], [r - 0.003, 0.028]], 40);
  // the top keeps straight grain
  const pts = Array.from({ length: 40 }, (_, k): V3 => [x + (r - 0.003) * Math.cos((k / 40) * 6.28318), y + h - 0.002, z + (r - 0.003) * Math.sin((k / 40) * 6.28318)]);
  for (let k = 0; k < 40; k++) wood.poly([[x, y + h - 0.002, z], pts[k]!, pts[(k + 1) % 40]!], UP);
}

/** A swivel tub chair in cream bouclé on a brass disc, facing `yaw` (0 = the nose). */
function tub(ctx: ShellContext, x: number, y: number, z: number, yaw: number): void {
  const cloth = ctx.parts.get('bowBoucle', 'flagshipBoucle', 'vertex');
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  lathe(brass, x, y, z, [[0.24, 0], [0.24, 0.008], [0.2, 0.018], [0.045, 0.026], [0.04, 0.12]], 32);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const L = (px: number, py: number, pz: number): V3 => [x + px * c + pz * s, y + py, z - px * s + pz * c];
  // seat
  const seat: V2[] = [[0, 0.115], [0.24, 0.115], [0.3, 0.13], [0.325, 0.18], [0.33, 0.3], [0.32, 0.37], [0.285, 0.41], [0.22, 0.428], [0.1, 0.438], [0, 0.44]];
  const seg = 36;
  patch(cloth, Array.from({ length: seg + 1 }, (_, k) => seat.map(([r, v]) => L(r * Math.cos((k / seg) * 6.28318), v, -0.02 + r * Math.sin((k / seg) * 6.28318)))), (p) => vsub(p, L(0, 0.28, -0.02)));
  // the wrap: an oval section swept 250 degrees round the back, falling and thinning toward the arms
  const n = 44;
  const m = 18;
  const G = Array.from({ length: n + 1 }, (_, i) => {
    const u = (i / n) * 2 - 1;
    const a = u * 2.12;
    const e = Math.sqrt(Math.max(0, 1 - clamp((Math.abs(u) - 0.86) / 0.14, 0, 1) ** 2));
    const top = 0.76 - 0.2 * smooth(Math.abs(u) / 0.8);
    const y0 = 0.14;
    const cy = (top + y0) / 2;
    const hy = ((top - y0) / 2) * (0.75 + 0.25 * e);
    const th = 0.062 * Math.max(0.02, e);
    return Array.from({ length: m + 1 }, (_, j) => {
      const b = (j / m) * 2 * Math.PI;
      const sq = (v: number, p: number): number => Math.sign(v) * Math.abs(v) ** p;
      const r = 0.385 + th * sq(Math.cos(b), 0.75) + 0.035 * Math.max(0, Math.sin(b));
      return L(r * Math.sin(a), cy + hy * sq(Math.sin(b), 0.45), r * Math.cos(a));
    });
  });
  patch(cloth, G, (p, i) => {
    const a = ((i / n) * 2 - 1) * 2.12;
    return vsub(p, L(0.39 * Math.sin(a), 0.42, 0.39 * Math.cos(a)));
  });
}

/** A whisky tumbler (glass, with a finger of cognac). */
function tumbler(ctx: ShellContext, x: number, y: number, z: number): void {
  const glass = ctx.parts.get('bowGlassware', 'glassInterior', 'vertex');
  lathe(glass, x, y + 0.001, z, [[0, 0], [0.034, 0], [0.036, 0.004], [0.04, 0.088]], 20);
  lathe(glass, x, y + 0.012, z, [[0.0, 0], [0.032, 0], [0.0365, 0.076]], 20);
  lathe(ctx.parts.get('bowLeather', 'leather', 'vertex'), x, y + 0.013, z, [[0.0318, 0], [0.033, 0.022], [0, 0.0225]], 20);
}

function furnish(ctx: ShellContext): void {
  const brass = ctx.parts.get('bowBrass', 'brass', 'vertex');
  const wood = ctx.parts.get('bowJoinery', 'flagshipWalnut', 'vertex');
  const pages = ctx.parts.get('bowPages', 'flagshipPlaster', 'vertex');
  // ---- the pit: a round rug, the table with an open book and two glasses, lamps on the ledge behind
  {
    const cream = ctx.parts.get('bowRugField', 'flagshipBoucle', 'vertex');
    const camel = ctx.parts.get('bowRug', 'woolBorder', 'vertex');
    const [cx, cz, R] = [0, 2.6, 0.96];
    const ringAt = (r: number, y: number): V3[] => Array.from({ length: 49 }, (_, k): V3 => [cx + r * Math.cos((k / 48) * 6.283185), PIT + y, cz + r * Math.sin((k / 48) * 6.283185)]);
    band(camel, ringAt(R, 0), ringAt(R, 0.012), (p) => [p[0] - cx, 0, p[2] - cz]);
    band(camel, ringAt(R - 0.09, 0.013), ringAt(R, 0.012), () => UP);
    const rr = [0.02, 0.22, 0.44, 0.66, R - 0.09];
    for (let i = 0; i + 1 < rr.length; i++) band(cream, ringAt(rr[i]!, 0.013), ringAt(rr[i + 1]!, 0.013), () => UP);
  }
  const yt = PIT + 0.42;
  pedestal(ctx, TABLE.x, PIT + 0.012, TABLE.z, TABLE.r, 0.42);
  {
    // the open book: two swelling pages on a leather cover
    const top = yt + 0.0105;
    const [bx, bz, yaw] = [-0.09, 2.84, 0.32];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const L = (x: number, y: number, z: number): V3 => [bx + x * c + z * s, top + y, bz - x * s + z * c];
    const cover = ctx.parts.get('bowLeather', 'leather', 'vertex');
    cover.poly([L(-0.158, 0.003, -0.112), L(0.158, 0.003, -0.112), L(0.158, 0.003, 0.112), L(-0.158, 0.003, 0.112)], UP);
    for (const sd of [-1, 1]) {
      const us = span(0, 1, 0.125);
      const hgt = (u: number): number => 0.007 + 0.019 * Math.sqrt(u) * (1 - u * 0.62);
      const g = (z: number): V3[] => us.map((u) => L(sd * (0.001 + u * 0.148), hgt(u), z));
      patch(pages, us.map((u) => span(-0.105, 0.105, 0.07).map((z) => L(sd * (0.001 + u * 0.148), hgt(u), z))), () => UP);
      const base = us.map((u) => L(sd * (0.001 + u * 0.148), 0.0035, -0.105));
      band(pages, base, g(-0.105), () => vsub(L(0, 0, -1), L(0, 0, 0)));
      band(pages, us.map((u) => L(sd * (0.001 + u * 0.148), 0.0035, 0.105)), g(0.105), () => vsub(L(0, 0, 1), L(0, 0, 0)));
      pages.poly([L(sd * 0.149, 0.0035, -0.105), L(sd * 0.149, 0.0035, 0.105), L(sd * 0.149, hgt(1), 0.105), L(sd * 0.149, hgt(1), -0.105)], vsub(L(sd, 0, 0), L(0, 0, 0)));
    }
    tumbler(ctx, 0.17, top - 0.002, 2.98);
    tumbler(ctx, 0.2, top - 0.002, 2.74);
  }
  for (const s of [-1, 1] as const) lamp(ctx, s * 1.36, T2, 3.98, 1.15);
  books(ctx, [1.5, T2, 3.36], 1.2, 3);
  // a cream throw over the end of the pit's banquette
  {
    const cloth = ctx.parts.get('bowBoucle', 'flagshipBoucle', 'vertex');
    const over: V2[] = [[0.66, 0.24], [0.664, 0.33], [0.652, 0.4], [0.61, 0.445], [0.55, 0.463], [0.44, 0.47], [0.32, 0.47], [0.255, 0.475], [0.232, 0.53], [0.215, 0.62], [0.198, 0.72], [0.184, 0.82], [0.165, 0.91], [0.125, 0.952], [0.06, 0.962]];
    const cols = span(0.085, 0.18, 0.004);
    const G = cols.map((t, i) => over.map(([d, v], j) => {
      const f = 0.006 * Math.sin(i * 1.05 + j * 0.25) + 0.004 * Math.sin(i * 0.47 + j * 0.6);
      const k = clamp((j - 6) / 3, 0, 1);
      return pitRun.at(t + (j - 7) * 0.0006, d + (0.004 + Math.max(0, f)) * (0.35 + 0.65 * k), PIT + v + Math.max(0, f) * (1 - k) + 0.004);
    }));
    patch(cloth, G, (p, i) => vsub(p, pitRun.at(cols[i]!, 0.1, PIT + 0.3)));
  }
  // ---- middle terrace: two walnut tables, glasses and a book
  T2_TABLES.forEach(([x, z], i) => {
    pedestal(ctx, x, T2, z, 0.27, 0.46);
    if (i === 0) {
      tumbler(ctx, x + 0.1, T2 + 0.458, z - 0.06);
      books(ctx, [x - 0.07, T2 + 0.458, z + 0.05], 0.5, 2);
    } else lamp(ctx, x, T2 + 0.458, z, 0.85);
  });
  // ---- upper terrace: two tub chairs and a table between them
  for (const [x, z, yaw] of T1_CHAIRS) tub(ctx, x, T1, z, yaw);
  pedestal(ctx, 0, T1, 8.52, 0.2, 0.5);
  tumbler(ctx, 0.05, T1 + 0.498, 8.47);
  tumbler(ctx, -0.07, T1 + 0.498, 8.55);
  // ---- overlook: a brass telescope on a walnut tripod, trained down the axis of the hall
  {
    const [x, z] = [SCOPE.x, SCOPE.z];
    const hub: V3 = [x, F[1] + 1.22, z];
    for (let k = 0; k < 3; k++) {
      const a = Math.PI / 2 + (k / 3) * Math.PI * 2;
      const f: V3 = [x + 0.3 * Math.cos(a), F[1] + 0.012, z + 0.3 * Math.sin(a)];
      const top: V3 = [x + 0.03 * Math.cos(a), hub[1] - 0.03, z + 0.03 * Math.sin(a)];
      bar(wood, span(0, 1, 0.19).map((t) => vadd(top, vscale(vsub(f, top), t))), (i) => 0.016 - i * 0.0008, 10);
      lathe(brass, f[0], F[1], f[2], [[0.016, 0], [0.016, 0.02], [0.012, 0.03], [0, 0.03]], 10);
      const m = vadd(top, vscale(vsub(f, top), 0.58));
      tube(brass, m, [x, m[1], z], 0.005, 6, [false, false]);
    }
    lathe(brass, x, hub[1] - 0.06, z, [[0, 0], [0.045, 0.004], [0.05, 0.03], [0.028, 0.05], [0.02, 0.1], [0, 0.1]], 20);
    const dir = vnorm([-0.1, -0.12, -1]);
    const o = vadd(hub, [0, 0.09, 0]);
    const at = (d: number): V3 => vadd(o, vscale(dir, d));
    const tubeAt = (acc: Acc, a: number, b: number, r: number): void => bar(acc, span(a, b, 0.2).map(at), r, 20);
    const leather = ctx.parts.get('bowLeather', 'leather', 'vertex');
    tubeAt(leather, -0.12, 0.36, 0.037);
    tubeAt(brass, 0.36, 0.44, 0.042);
    tubeAt(brass, 0.44, 0.5, 0.047);
    tubeAt(brass, -0.16, -0.12, 0.04);
    tubeAt(brass, -0.3, -0.16, 0.027);
    tubeAt(brass, -0.4, -0.3, 0.02);
    tubeAt(brass, -0.42, -0.4, 0.026);
  }
}

// ------------------------------------------------------------------------------------------------ walking
/** Walkable regions (train-local): the overlook, two terraces, the pit and the six flights between them. */
export function bowRegions(): Region[] {
  const C = 0.4;
  const B = 0.3; // clearance to furniture and rails
  const xw = 2.8 - C;
  const xi = XA + 0.24;
  const RAIL = 0.09;
  const inside = (e: Edge, d: number): { kind: 'circle'; cx: number; cz: number; r: number } => ({ kind: 'circle', cx: 0, cz: e.Z - e.R, r: e.R - d });
  const out: Region[] = [];
  const bench = SEAT.depth + 0.03 + B;
  // overlook: from its rail back to the library wall; the Promenade's own region takes over west of it
  out.push({
    xMin: -xw, xMax: xw, zMin: H0 + 0.05, zMax: BOW.back - 0.42 - C, y: F[1],
    holes: [inside(E0, -(RAIL + B)), { kind: 'circle', cx: SCOPE.x, cz: SCOPE.z, r: 0.3 + 0.28 }],
  });
  // terraces: the full-width strip at the feet of the flights, and the bay between the rail and the banquette
  const zR = [E0, E1] as const;
  for (const k of [1, 2] as const) {
    const y = BOW.y[k]!;
    const up = zR[k - 1]!;
    const f = foot((k - 1) as 0 | 1);
    const rail = k === 1 ? inside(E1, -(RAIL + B)) : inside({ Z: 4.72, R: 3.4 }, -B);
    const props =
      k === 1
        ? [...T1_CHAIRS.map(([x, z]) => ({ kind: 'circle' as const, cx: x, cz: z, r: 0.45 + 0.22 })), { kind: 'circle' as const, cx: 0, cz: 8.52, r: 0.2 + 0.25 }]
        : T2_TABLES.map(([x, z]) => ({ kind: 'circle' as const, cx: x, cz: z, r: 0.27 + 0.25 }));
    out.push({ xMin: -xw, xMax: xw, zMin: BOW.heads[k], zMax: f + 0.02, y, holes: [rail, ...props] });
    const xb = XA - 0.06 - B;
    out.push({ xMin: -xb, xMax: xb, zMin: f - 0.1, zMax: up.Z, y, circle: inside(up, bench), holes: [rail, ...props] });
  }
  // the pit: in front of the banquette's arms, and the floor inside the ring round the table
  const zp = foot(2);
  out.push({ xMin: -xw, xMax: xw, zMin: 2.1, zMax: zp + 0.02, y: PIT });
  out.push({ xMin: -1.55, xMax: 1.55, zMin: 1.78, zMax: 2.3, y: PIT });
  out.push({ xMin: -0.68, xMax: 0.68, zMin: 2.0, zMax: 3.5, y: PIT, circle: { kind: 'circle', cx: 0, cz: P.zc, r: P.R - bench }, holes: [{ kind: 'circle', cx: TABLE.x, cz: TABLE.z, r: TABLE.r + 0.16 }] });
  for (const k of [0, 1, 2] as const) {
    for (const s of [-1, 1] as const) {
      out.push({
        xMin: s > 0 ? xi : -xw, xMax: s > 0 ? xw : -xi, zMin: foot(k) - 0.3, zMax: BOW.heads[k] + (k === 0 ? 0.75 : 0.45), y: BOW.y[k + 1]!,
        ramp: { axis: 'z', from: foot(k), to: BOW.heads[k], yFrom: BOW.y[k + 1]!, yTo: BOW.y[k]! },
      });
    }
  }
  return out;
}
