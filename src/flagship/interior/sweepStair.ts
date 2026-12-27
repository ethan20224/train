import { pathRegion, type Region } from '../../player/regions';
import { IX, type ShellContext } from './section';
import { UP, tube, vadd, type Acc, type V2, type V3 } from './kit';
import { surface, sweepTube } from './shapes';

/**
 * The Atrium's floating stair (Phase 3 Task 4): one walnut ribbon with a bronze edge that leaves the floor beside the
 * compass, climbs the east wall toward the Grove, sweeps round over the lounge onto Deck 2 (a landing level with the
 * Promenade) and returns up to Deck 3, all built by sweeping one section along one path.
 *
 * Path parameter `s` is metres along the centre line from the first riser; `a` is metres across it, + to the walker's
 * right going up (so + is the wall on the first flight, the outside of the turn, the Promenade side of the second).
 * The section is a shallow tray: a rounded belly and two upstands that hide the saw-tooth of the steps, a bronze cap on
 * each, a sheet of bent glass and a brass rail. Its height follows the nosing line, smoothed where flights meet floors,
 * so the edge never kinks. Between the upstands: walnut treads and risers, bronze nosings, a wool runner held by brass
 * rods. The first steps flare toward the compass and the upstands sink into the floor as a rounded prow.
 *
 * Walking: one curved ramp (`Region.path`) from floor to floor to floor, through the first risers like every other stair.
 */
export const SWEEP = {
  risers: 20,
  going: 0.36,
  /** Overall width and the upstands' thickness. */
  width: 1.2,
  wall: 0.055,
  /** Turn radius of the centre line. */
  turnR: 0.85,
  /** Length of the Deck-2 landing. */
  landing: 1.5,
  /** Clearance from the glass to the walker's centre (narrower than a room's 0.4: a hand's width off the rail). */
  clear: 0.25,
  /** Upstand above / belly below the nosing line. */
  up: 0.12,
  down: 0.3,
  belly: 0.07,
  railH: 1.0,
  /** The prow: how far the upstands run on past the first riser. */
  prow: 0.42,
  carpetHalf: 0.34,
} as const;

export interface SweepStairSpec {
  /** Centre-line x of the flight to Deck 2 (heading -z) and of the flight to Deck 3 (heading +z). */
  xUp: number;
  xBack: number;
  /** z of the end of the turn = start of the Deck-2 landing. */
  zTurn: number;
  /** Floor heights (rail-relative). */
  y: readonly [number, number, number];
}
export interface SweepStair {
  spec: SweepStairSpec;
  /** Riser stations: first flight 0..sLand0, landing sLand0..sLand1, second flight sLand1..sTop. */
  sLand0: number;
  sLand1: number;
  sTop: number;
  zFoot: number;
  zTop: number;
  /** Centre line (x, z), unit heading and right-hand vector at s. */
  at(s: number): { p: V2; f: V2; r: V2 };
  point(s: number, a: number, y: number): V3;
  /** Smoothed nosing line: the ribbon's height reference. */
  line(s: number): number;
  /** Walking height. */
  walkY(s: number): number;
  /** Inner-face half width to the left / right at s (the first steps flare left). */
  halfL(s: number): number;
  halfR(s: number): number;
}

const RISE = (sp: SweepStairSpec): number => (sp.y[1] - sp.y[0]) / SWEEP.risers;

export function sweepStair(spec: SweepStairSpec): SweepStair {
  const { going: g, risers: N, turnR: R, landing } = SWEEP;
  const run = (N - 1) * g;
  const arc = Math.PI * R;
  const straight = run - arc;
  const zFoot = spec.zTurn + straight;
  const sLand0 = run;
  const sLand1 = run + landing;
  const sTop = sLand1 + run;
  const xc = (spec.xUp + spec.xBack) / 2;
  const at = (s: number): { p: V2; f: V2; r: V2 } => {
    if (s <= straight) return { p: [spec.xUp, zFoot - s], f: [0, -1], r: [1, 0] };
    if (s <= sLand0) {
      const t = (s - straight) / R; // 0 at the east side, pi at the west
      const c = Math.cos(t);
      const n = Math.sin(t);
      return { p: [xc + R * c, spec.zTurn - R * n], f: [-n, -c], r: [c, -n] };
    }
    return { p: [spec.xBack, spec.zTurn + (s - sLand0)], f: [0, 1], r: [-1, 0] };
  };
  const rise = RISE(spec);
  const [y0, y1, y2] = spec.y;
  // nosing line: straight through the nosings of each flight, flat along the landing and the upper floor
  const knots: V2[] = [[-9, y0 + rise - (9 * rise) / g], [sLand0, y1], [sLand1 - g, y1], [sTop, y2], [sTop + 9, y2]];
  const raw = (s: number): number => {
    for (let k = 0; k + 1 < knots.length; k++) {
      const [a, ya] = knots[k]!;
      const [b, yb] = knots[k + 1]!;
      if (s <= b) return ya + ((yb - ya) * (s - a)) / (b - a);
    }
    return y2;
  };
  const line = (s: number): number => {
    // triangular smoothing, 0.45 m either side
    const W = 0.45;
    let sum = 0;
    let w = 0;
    for (let k = -8; k <= 8; k++) {
      const q = 1 - Math.abs(k) / 9;
      sum += q * raw(s + (k / 9) * W);
      w += q;
    }
    return sum / w;
  };
  const walkY = (s: number): number => {
    if (s <= 0) return y0;
    if (s <= sLand0) return y0 + ((y1 - y0) * s) / sLand0;
    if (s <= sLand1) return y1;
    if (s <= sTop) return y1 + ((y2 - y1) * (s - sLand1)) / run;
    return y2;
  };
  const inner = SWEEP.width / 2 - SWEEP.wall;
  const flare = (s: number): number => (s < 1.7 ? 0.42 * ((1.7 - s) / 1.7) ** 2 : 0);
  return {
    spec, sLand0, sLand1, sTop, zFoot, zTop: spec.zTurn + landing + run,
    at,
    point: (s, a, y) => {
      const q = at(s);
      return [q.p[0] + q.r[0] * a, y, q.p[1] + q.r[1] * a];
    },
    line, walkY,
    halfL: (s) => inner + flare(s),
    halfR: () => inner,
  };
}

/** Stations along the path between a and b, no farther apart than `step`, always including `must`. */
export function stations(a: number, b: number, step: number, must: number[] = []): number[] {
  const cuts = [a, ...must.filter((m) => m > a + 1e-6 && m < b - 1e-6).sort((p, q) => p - q), b];
  const out: number[] = [a];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const n = Math.max(1, Math.ceil((cuts[k + 1]! - cuts[k]!) / step));
    for (let i = 1; i <= n; i++) out.push(cuts[k]! + ((cuts[k + 1]! - cuts[k]!) * i) / n);
  }
  return out;
}

/**
 * An edge of the ribbon as an open run in space: points on the upstand's centre line at the height reference, with the
 * unit (x, z) vector pointing away from the walkway. Shared by the stair and the Deck-3 gallery it flows into.
 */
export interface EdgePt {
  p: V3;
  out: V2;
  /** Height of the upstand's top above p.y (default SWEEP.up). */
  top?: number;
}

/** The bronze cap of an edge: a softly rounded bar over the upstand, lapping 2 cm down both faces. */
export function bronzeCap(ctx: ShellContext, pts: EdgePt[]): void {
  const bronze = ctx.parts.get('ribbonEdge', 'bronze', 'vertex');
  const hw = SWEEP.wall / 2 + 0.004;
  const prof: V2[] = [];
  const h = 0.014;
  const lap = 0.026;
  for (const q of [[-hw, -lap], [-hw, 0], [-hw + 0.003, h * 0.62], [-hw + 0.01, h * 0.94], [0, h * 1.06], [hw - 0.01, h * 0.94], [hw - 0.003, h * 0.62], [hw, 0], [hw, -lap]] as V2[]) prof.push(q);
  surface(bronze, (u, v) => {
    const i = Math.min(pts.length - 2, Math.floor(u));
    const f = u - i;
    const A = pts[i]!, B = pts[i + 1]!;
    const j = Math.min(prof.length - 2, Math.floor(v));
    const g = v - j;
    const a = prof[j]![0] + (prof[j + 1]![0] - prof[j]![0]) * g;
    const b = prof[j]![1] + (prof[j + 1]![1] - prof[j]![1]) * g;
    const top = (A.top ?? SWEEP.up) + ((B.top ?? SWEEP.up) - (A.top ?? SWEEP.up)) * f;
    const o: V2 = [A.out[0] + (B.out[0] - A.out[0]) * f, A.out[1] + (B.out[1] - A.out[1]) * f];
    return [A.p[0] + (B.p[0] - A.p[0]) * f + o[0] * a, Math.max(IX.floor[0], A.p[1] + (B.p[1] - A.p[1]) * f + top + b), A.p[2] + (B.p[2] - A.p[2]) * f + o[1] * a];
  }, 0, 0, {
    us: pts.map((_, k) => k),
    vs: prof.map((_, k) => k),
    out: (p, u) => {
      const q = pts[Math.min(pts.length - 1, Math.round(u))]!;
      const dx = p[0] - q.p[0], dz = p[2] - q.p[2];
      return [dx * 4, p[1] - q.p[1] - (q.top ?? SWEEP.up) + 0.02, dz * 4];
    },
    uv: (u, v) => [u * 0.1, v * 0.01],
    skip: (q) => q.every((r) => r[1] < IX.floor[0] + 2e-3),
  });
}

/** Frameless bent glass standing in the cap and a brass rail on it, along an edge. `rise` curls the rail's ends down. */
export function glassAndRail(ctx: ShellContext, pts: EdgePt[], o: { curlA?: boolean; curlB?: boolean; endA?: boolean; endB?: boolean; glass?: boolean } = {}): void {
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const H = SWEEP.railH;
  const top = (q: EdgePt): number => (q.top ?? SWEEP.up) + 0.012;
  let acc = 0;
  const L = pts.map((q, k) => (acc += k ? Math.hypot(q.p[0] - pts[k - 1]!.p[0], q.p[1] - pts[k - 1]!.p[1], q.p[2] - pts[k - 1]!.p[2]) : 0));
  // sheets of ~1.4 m with an 8 mm open joint
  const n = Math.max(1, Math.round(acc / 1.4));
  const lerp = (d: number): EdgePt => {
    let i = 0;
    while (i + 2 < pts.length && L[i + 1]! < d) i++;
    const f = Math.min(1, Math.max(0, (d - L[i]!) / (L[i + 1]! - L[i]! || 1)));
    const A = pts[i]!, B = pts[i + 1]!;
    const m = (a: number, b: number): number => a + (b - a) * f;
    return { p: [m(A.p[0], B.p[0]), m(A.p[1], B.p[1]), m(A.p[2], B.p[2])], out: [m(A.out[0], B.out[0]), m(A.out[1], B.out[1])], top: m(A.top ?? SWEEP.up, B.top ?? SWEEP.up) };
  };
  if (o.glass !== false) {
    for (let k = 0; k < n; k++) {
      const a = (acc * k) / n + (k > 0 || o.endA ? 0.004 : 0);
      const b = (acc * (k + 1)) / n - (k < n - 1 || o.endB ? 0.004 : 0);
      const m = Math.max(1, Math.ceil((b - a) / 0.16));
      surface(glass, (u, v) => {
        const q = lerp(a + (b - a) * u);
        return [q.p[0], q.p[1] + top(q) + (H - 0.02 - top(q)) * v, q.p[2]];
      }, m, 4, { out: (_p, u) => { const q = lerp(a + (b - a) * u); return [q.out[0], 0, q.out[1]]; } });
    }
  }
  // the rail, on small brass saddles at the glass joints
  const rail: V3[] = pts.map((q) => [q.p[0], q.p[1] + H, q.p[2]]);
  const curl = (e: V3, d: V3): V3[] => {
    const out: V3[] = [];
    for (let k = 1; k <= 7; k++) {
      const t = (k / 7) * Math.PI * 0.82;
      out.push([e[0] + d[0] * 0.075 * Math.sin(t), e[1] + d[1] * 0.075 * Math.sin(t) - 0.075 * (1 - Math.cos(t)), e[2] + d[2] * 0.075 * Math.sin(t)]);
    }
    return out;
  };
  const dirOf = (a: V3, b: V3): V3 => {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  };
  let line = rail;
  if (o.curlA) line = [...curl(rail[0]!, dirOf(rail[1]!, rail[0]!)).reverse(), ...line];
  if (o.curlB) line = [...line, ...curl(rail[rail.length - 1]!, dirOf(rail[rail.length - 2]!, rail[rail.length - 1]!))];
  sweepTube(brass, line, 0.021, 12, [!!(o.curlA || o.endA), !!(o.curlB || o.endB)]);
  if (o.glass !== false) {
    for (let k = 0; k < n; k++) {
      const q = lerp((acc * (k + 0.5)) / n);
      tube(brass, [q.p[0], q.p[1] + H - 0.05, q.p[2]], [q.p[0], q.p[1] + H - 0.015, q.p[2]], 0.011, 8, [true, false]);
    }
  }
}

/** Upstand edge points of the stair on one side over [a, b]; the prow bends down into the floor before s = 0. */
export function stairEdge(st: SweepStair, side: 'L' | 'R', a: number, b: number, step = 0.12): EdgePt[] {
  const mid = SWEEP.wall / 2;
  const must = [0, ...(a < 0 ? [-0.4, -0.375, -0.34, -0.29, -0.22, -0.12].map((v) => (v / 0.42) * SWEEP.prow) : [])];
  return stations(a, b, step, must).map((s) => {
    const q = st.at(s);
    const w = side === 'L' ? -(st.halfL(s) + mid) : st.halfR(s) + mid;
    const sg = side === 'L' ? -1 : 1;
    const y = st.line(s);
    return { p: [q.p[0] + q.r[0] * w, y, q.p[1] + q.r[1] * w], out: [q.r[0] * sg, q.r[1] * sg], top: prowTop(st, s) - y };
  });
}
/** Height of the upstand's top at s: the nosing line + `up`, rounding into the floor over the prow. */
function prowTop(st: SweepStair, s: number): number {
  const y0 = st.spec.y[0];
  if (s >= 0) return st.line(s) + SWEEP.up;
  const full = st.line(0) + SWEEP.up - y0;
  const t = Math.min(1, -s / SWEEP.prow);
  return y0 + full * Math.sqrt(Math.max(0, 1 - t * t));
}

export interface SweepBuild {
  regions: Region[];
  /** Opening in the right-hand upstand on the landing (stations). */
  gate: [number, number];
}

/** Build the stair into the section's parts. */
export function buildSweepStair(ctx: ShellContext, st: SweepStair): SweepBuild {
  const S = SWEEP;
  const P = ctx.parts;
  const shell = P.get('ribbon', 'flagshipWalnut', 'vertex');
  const steps = P.get('ribbonSteps', 'flagshipWalnut', 'vertex');
  const bronze = P.get('ribbonEdge', 'bronze', 'vertex');
  const brass = P.get('brass', 'brass', 'vertex');
  const wool = P.get('ribbonRunner', 'wool', 'vertex');
  const woolB = P.get('ribbonRunnerBorder', 'woolBorder', 'vertex');
  const tW = shell.tile;
  const [y0, y1] = st.spec.y;
  const rise = RISE(st.spec);
  const gate: [number, number] = [st.sLand0 + 0.12, st.sLand1 - 0.1];
  const gateMust = [...gate];

  // ---- the outside of the ribbon: right upstand, belly, left upstand in one smooth skin
  // cross-section parameter v: 0 top of the left face .. 1 top of the right face
  const rr = 0.09;
  const skin = (s: number, v: number, y: number): V2 => {
    const hl = st.halfL(s) + S.wall;
    const hr = st.halfR(s) + S.wall;
    const top = prowTop(st, s) - y;
    const pts: V2[] = [[-hl, top], [-hl, -S.down + rr]];
    for (let k = 1; k <= 5; k++) { const t = (k / 5) * (Math.PI / 2); pts.push([-hl + rr * (1 - Math.cos(t)), -S.down + rr * (1 - Math.sin(t))]); }
    const w = hl + hr - 2 * rr;
    for (let k = 1; k < 8; k++) { const t = k / 8; pts.push([-hl + rr + w * t, -S.down - S.belly * Math.sin(Math.PI * t) ** 1.0 * (1 - 0.25 * Math.cos(2 * Math.PI * t) ** 2)]); }
    for (let k = 0; k <= 5; k++) { const t = (k / 5) * (Math.PI / 2); pts.push([hr - rr * (1 - Math.sin(t)), -S.down + rr * (1 - Math.cos(t))]); }
    pts.push([hr, top]);
    const f = v * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f + 1e-9));
    const g = f - i;
    return [pts[i]![0] + (pts[i + 1]![0] - pts[i]![0]) * g, pts[i]![1] + (pts[i + 1]![1] - pts[i]![1]) * g];
  };
  const NV = 20;
  const ss = stations(-S.prow, st.sTop, 0.12, [0, -0.4, -0.36, -0.3, -0.2, ...gateMust]);
  // analytic-enough normals: across from the section, tilted by the climb
  surface(shell, (s, v) => {
    const y = st.line(s);
    const [a, b] = skin(s, v, y);
    return st.point(s, a, Math.max(y0, y + b));
  }, 0, 0, {
    us: ss,
    vs: Array.from({ length: NV + 1 }, (_, k) => k / NV),
    out: (p, s) => { const c = st.point(s, 0, st.line(s)); return [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; },
    uv: (s, v) => { const [a, b] = skin(s, v, st.line(s)); return [s / tW, (a + (v < 0.5 ? -b : b)) / tW]; },
    skip: (q) => q.every((r) => r[1] < y0 + 8e-3) || (gateCell(q)),
  });
  /** Cells of the right-hand face above the landing floor inside the gate (the opening onto Deck 2). */
  function gateCell(q: V3[]): boolean {
    const z = (q[0]![2] + q[2]![2]) / 2;
    const xR = st.spec.xBack - (st.halfR(0) + S.wall);
    const zA = st.spec.zTurn + gate[0] - st.sLand0;
    const zB = st.spec.zTurn + gate[1] - st.sLand0;
    return z > zA && z < zB && q.every((r) => Math.abs(r[0] - xR) < 0.004) && q.every((r) => r[1] > y1 - S.down + rr - 0.01) && q.some((r) => r[1] > y1);
  }

  // ---- inner faces of the upstands (from the bronze down past the steps) and the bronze caps
  const inner = (side: 'L' | 'R', a: number, b: number): void => {
    const sg = side === 'L' ? -1 : 1;
    const h = (s: number): number => (side === 'L' ? st.halfL(s) : st.halfR(s));
    const us = stations(a, b, 0.12, a < 0 ? [0, -0.4, -0.36, -0.3, -0.2] : []);
    surface(shell, (s, v) => st.point(s, sg * h(s), Math.max(y0, (prowTop(st, s) * (1 - v)) + (st.line(s) - 0.2) * v)), 0, 0, {
      us, vs: [0, 0.5, 1],
      out: (_p, s) => { const r = st.at(s).r; return [-sg * r[0], 0, -sg * r[1]]; },
      uv: (s, v) => [s / tW + 0.37, (v * 0.32) / tW],
      skip: (q) => q.every((r) => r[1] < y0 + 8e-3),
    });
  };
  inner('L', -S.prow, st.sTop);
  inner('R', -S.prow, gate[0]);
  inner('R', gate[1], st.sTop);
  // upstand ends at the gate
  for (const [s, d] of [[gate[0], 1], [gate[1], -1]] as const) {
    const yT = st.line(s) + S.up;
    const f = st.at(s).f;
    const a0 = st.halfR(s);
    shell.uvPoly([st.point(s, a0, y1), st.point(s, a0 + S.wall, y1), st.point(s, a0 + S.wall, yT), st.point(s, a0, yT)], [[0, 0], [0.05, 0], [0.05, 0.12], [0, 0.12]], [f[0] * d, 0, f[1] * d]);
  }

  // ---- steps: walnut treads (grain across) and risers, bronze nosings, runner and rods
  const cH = S.carpetHalf;
  const bd = 0.045;
  const flightStep = (base: number, k: number, yFloor: number): void => {
    const s0 = base + (k - 1) * S.going;
    const yb = yFloor + (k - 1) * rise;
    const yt = yFloor + k * rise;
    const u = (k * 0.37) % 1;
    const last = k === S.risers;
    // riser
    const hl0 = st.halfL(s0);
    const hr0 = st.halfR(s0);
    const back: V3 = [-st.at(s0).f[0], 0, -st.at(s0).f[1]];
    for (const [a, b] of [[-hl0, -cH], [cH, hr0]] as const) {
      steps.uvPoly([st.point(s0, a, yb), st.point(s0, b, yb), st.point(s0, b, yt), st.point(s0, a, yt)], [[a / tW + u, 0], [b / tW + u, 0], [b / tW + u, rise / tW], [a / tW + u, rise / tW]], back);
    }
    const e = 0.008;
    const eN = 0.024;
    // carpet riser (lapped over the nosing) with its border bands
    const band = (acc: Acc, a: number, b: number): void => {
      acc.uvPoly([st.point(s0 - e, a, yb + (k > 1 ? e : 0)), st.point(s0 - e, b, yb + (k > 1 ? e : 0)), st.point(s0 - eN, b, yt - 0.02), st.point(s0 - eN, a, yt - 0.02)], [[a / acc.tile, 0], [b / acc.tile, 0], [b / acc.tile, rise / acc.tile], [a / acc.tile, rise / acc.tile]], back);
      acc.uvPoly([st.point(s0 - eN, a, yt - 0.02), st.point(s0 - eN, b, yt - 0.02), st.point(s0 - eN + 0.01, b, yt + e), st.point(s0 - eN + 0.01, a, yt + e)], [[a / acc.tile, rise / acc.tile], [b / acc.tile, rise / acc.tile], [b / acc.tile, (rise + 0.03) / acc.tile], [a / acc.tile, (rise + 0.03) / acc.tile]], vadd(back, UP));
    };
    band(woolB, -cH, -cH + bd);
    band(wool, -cH + bd, cH - bd);
    band(woolB, cH - bd, cH);
    // bronze nosing bars either side of the runner
    for (const [a, b] of [[-hl0 + 0.001, -cH], [cH, hr0 - 0.001]] as const) nosing(bronze, st, s0, a, b, yt);
    if (last) return;
    const s1 = s0 + S.going;
    const cells = 4;
    for (let c = 0; c < cells; c++) {
      const sa = s0 + (S.going * c) / cells;
      const sb = s0 + (S.going * (c + 1)) / cells;
      const quad = (acc: Acc, a0: number, b0: number, a1: number, b1: number, y: number, grainAcross: boolean): void => {
        const t = acc.tile;
        const uv = (a: number, s: number): V2 => (grainAcross ? [a / t + u, (s - s0) / t + u * 3] : [a / t, s / t]);
        acc.uvPoly([st.point(sa, a0, y), st.point(sa, b0, y), st.point(sb, b1, y), st.point(sb, a1, y)], [uv(a0, sa), uv(b0, sa), uv(b1, sb), uv(a1, sb)], UP);
      };
      quad(steps, -st.halfL(sa), -cH, -st.halfL(sb), -cH, yt, true);
      quad(steps, cH, st.halfR(sa), cH, st.halfR(sb), yt, true);
      quad(woolB, -cH, -cH + bd, -cH, -cH + bd, yt + e, false);
      quad(wool, -cH + bd, cH - bd, -cH + bd, cH - bd, yt + e, false);
      quad(woolB, cH - bd, cH, cH - bd, cH, yt + e, false);
      for (const sg of [-1, 1]) {
        const r = st.at((sa + sb) / 2).r;
        woolB.uvPoly([st.point(sa, sg * cH, yt), st.point(sb, sg * cH, yt), st.point(sb, sg * cH, yt + e), st.point(sa, sg * cH, yt + e)], [[0, 0], [0.2, 0], [0.2, 0.02], [0, 0.02]], [sg * r[0], 0, sg * r[1]]);
      }
    }
    // the rod in the crook of the step behind this tread
    const rs = s1 - 0.02;
    tube(brass, st.point(rs, -cH - 0.045, yt + e + 0.008), st.point(rs, cH + 0.045, yt + e + 0.008), 0.0065, 8);
    for (const sg of [-1, 1]) tube(brass, st.point(rs, sg * (cH + 0.02), yt), st.point(rs, sg * (cH + 0.02), yt + 0.024), 0.009, 8, [false, true]);
  };
  for (let k = 1; k <= S.risers; k++) {
    flightStep(0, k, y0);
    flightStep(st.sLand1, k, y1);
  }
  // the landing: walnut boards along the walk, the runner carried across
  {
    const a = st.sLand0;
    const b = st.sLand1;
    const n = 10;
    for (let k = 0; k < n; k++) {
      const sa = a + ((b - a) * k) / n;
      const sb = a + ((b - a) * (k + 1)) / n;
      const strip = (acc: Acc, x0: number, x1: number, y: number): void => {
        const t = acc.tile;
        acc.uvPoly([st.point(sa, x0, y), st.point(sa, x1, y), st.point(sb, x1, y), st.point(sb, x0, y)], [[sa / t, x0 / t], [sa / t, x1 / t], [sb / t, x1 / t], [sb / t, x0 / t]], UP);
      };
      strip(steps, -st.halfL(sa), -cH, y1);
      strip(steps, cH, st.halfR(sa), y1);
      strip(woolB, -cH, -cH + bd, y1 + 0.008);
      strip(wool, -cH + bd, cH - bd, y1 + 0.008);
      strip(woolB, cH - bd, cH, y1 + 0.008);
      for (const sg of [-1, 1]) woolB.uvPoly([st.point(sa, sg * cH, y1), st.point(sb, sg * cH, y1), st.point(sb, sg * cH, y1 + 0.008), st.point(sa, sg * cH, y1 + 0.008)], [[0, 0], [0.2, 0], [0.2, 0.02], [0, 0.02]], [sg * st.at(sa).r[0], 0, sg * st.at(sa).r[1]]);
    }
  }

  // ---- the walk: one curved ramp from 0.75 m before the first riser to 0.6 m onto Deck 3
  const half = S.width / 2 - S.wall - S.clear;
  const ws = stations(-0.75, st.sTop + 0.6, 0.14, [0, st.sLand0, st.sLand1, st.sTop]);
  const at = (s: number): V2 => { const q = st.at(s); return q.p; };
  const path = pathRegion({ pts: ws.map(at), y: ws.map(st.walkY), half });
  return { regions: [path], gate };
}

/** A bronze nosing bar along a riser's top edge from a to b across the stair. */
function nosing(acc: Acc, st: SweepStair, s: number, a: number, b: number, yt: number): void {
  const prof: V2[] = [[0, -0.022], [-0.009, -0.022], [-0.012, -0.012], [-0.012, 0], [-0.008, 0.0035], [0.03, 0.0035], [0.032, 0]];
  const f = st.at(s).f;
  for (let k = 0; k + 1 < prof.length; k++) {
    const [d0, h0] = prof[k]!;
    const [d1, h1] = prof[k + 1]!;
    const p = (d: number, h: number, x: number): V3 => { const q = st.point(s, x, yt + h); return [q[0] + f[0] * d, q[1], q[2] + f[1] * d]; };
    const nd = h1 - h0;
    const nh = -(d1 - d0);
    // the profile runs clockwise seen from the right: outward is (-nd, -nh)
    acc.poly([p(d0, h0, a), p(d0, h0, b), p(d1, h1, b), p(d1, h1, a)], [-f[0] * nd, -nh, -f[1] * nd]);
  }
}
