import { FLAGSHIP_EXTERIOR } from '../../layout';

/**
 * The Flagship's cross-section (spec §6.1-6.2; Phase 2 Task 2). Train-local (x, y), y relative to the rail top.
 *
 *   flat underside at the skirt hem (y 0.25) -> skirt recessed 40 mm up to y 0.95 -> 40 mm chamfer back out to the
 *   6.0 m body -> vertical flank up to the Deck-1 waist (y 4.1 = Deck-2 floor) -> tumblehome arc inward to the roof
 *   shoulder (half-width 2.75) -> shoulder arc -> roof crown of radius 9 m.
 *
 * Every arc is tangent-continuous with the next (one outward normal angle sweeps monotonically from 0 at the flank to
 * 90 deg at the crown), so the skin reads as one calm, continuous surface. Two- and three-deck variants share the lower
 * body exactly (everything up to the waist); they differ only above it.
 */
export type P2 = [number, number];

const E = FLAGSHIP_EXTERIOR;
const HW = E.halfWidth; // 3.0

/** One analytic piece of the right half (bottom to crown), parametrised by arc length. */
interface Piece {
  len: number;
  /** Point and outward normal at arc length t in [0, len]. */
  at(t: number): { x: number; y: number; nx: number; ny: number };
}

const line = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number): Piece => {
  const len = Math.hypot(x1 - x0, y1 - y0);
  return { len, at: (t) => ({ x: x0 + ((x1 - x0) * t) / len, y: y0 + ((y1 - y0) * t) / len, nx, ny }) };
};

/** Arc around centre (cx, cy), radius r, outward normal angle from a0 to a1 (counter-clockwise, radians). */
const arc = (cx: number, cy: number, r: number, a0: number, a1: number): Piece => ({
  len: r * (a1 - a0),
  at: (t) => {
    const a = a0 + t / r;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: cx + r * c, y: cy + r * s, nx: c, ny: s };
  },
});

export interface UpperGeometry {
  roofY: number;
  /** Tumblehome arc radius and its end (shoulder start) normal angle. */
  tumbleR: number;
  phi1: number;
  /** Shoulder start (tumblehome end) point: x = shoulderHalfWidth. */
  shoulderY: number;
  /** Crown junction (shoulder end) normal angle and point. */
  phi2: number;
  crownJx: number;
  crownJy: number;
}

/**
 * Solve the tumblehome / shoulder / crown chain for a roof height: the tumblehome arc leaves the waist vertically at
 * x = 3.0 and ends (normal angle phi1) at x = shoulderHalfWidth; the shoulder arc (radius shoulderRadius) continues
 * tangent and meets the crown circle (radius crownRadius, centred on x = 0, top at roofY) internally tangent.
 */
function solveUpper(roofY: number): UpperGeometry {
  const rs = E.shoulderRadius;
  const Rc = E.crownRadius;
  const ccy = roofY - Rc;
  const f = (phi: number): { d: number; R: number; y1: number; cx: number; cy: number } => {
    const R = (HW - E.shoulderHalfWidth) / (1 - Math.cos(phi));
    const y1 = E.waistY + R * Math.sin(phi);
    const cx = E.shoulderHalfWidth - rs * Math.cos(phi);
    const cy = y1 - rs * Math.sin(phi);
    return { d: Math.hypot(cx, cy - ccy) - (Rc - rs), R, y1, cx, cy };
  };
  // d(phi) decreases as phi grows (the shoulder drops toward the waist); bisect for d = 0.
  let lo = 0.005;
  let hi = 1.2;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid).d > 0) lo = mid;
    else hi = mid;
  }
  const phi1 = (lo + hi) / 2;
  const s = f(phi1);
  const phi2 = Math.atan2(s.cy - ccy, s.cx);
  return {
    roofY,
    tumbleR: s.R,
    phi1,
    shoulderY: s.y1,
    phi2,
    crownJx: Rc * Math.cos(phi2),
    crownJy: ccy + Rc * Math.sin(phi2),
  };
}

export const roofYOf = (decks: 2 | 3): number => (decks === 3 ? E.roofAboveRail.tower : E.roofAboveRail.twoDeck);

const upperCache = new Map<number, UpperGeometry>();
export function upperGeometry(decks: 2 | 3): UpperGeometry {
  const r = roofYOf(decks);
  let g = upperCache.get(r);
  if (!g) {
    g = solveUpper(r);
    upperCache.set(r, g);
  }
  return g;
}

/** Arc-length marks along the right half (from the underside centre). */
export interface HalfMarks {
  /** Start of the vertical skirt face (bottom corner). */
  skirtBottom: number;
  /** Top of the skirt face (start of the chamfer). */
  skirtTop: number;
  /** Start of the body skin (end of the chamfer, x = 3.0). */
  body: number;
  /** The waist (y = waistY). */
  waist: number;
  /** Shoulder start (tumblehome end). */
  shoulder: number;
  /** Crown junction. */
  crown: number;
  /** Total: the crown top (x = 0). */
  total: number;
}

/** The right half of the section as analytic pieces (bottom centre -> crown top). */
export class HalfProfile {
  readonly decks: 2 | 3;
  readonly roofY: number;
  readonly upper: UpperGeometry;
  readonly marks: HalfMarks;
  private readonly pieces: Piece[];
  private readonly starts: number[];

  constructor(decks: 2 | 3) {
    this.decks = decks;
    this.roofY = roofYOf(decks);
    const u = (this.upper = upperGeometry(decks));
    const xs = HW - E.skirtRecess;
    const y0 = E.skirtBottomY;
    const hem = E.skirtHemRadius;
    const ccy = this.roofY - E.crownRadius;
    // shoulder centre from the crown junction
    const scx = (E.crownRadius - E.shoulderRadius) * Math.cos(u.phi2);
    const scy = ccy + (E.crownRadius - E.shoulderRadius) * Math.sin(u.phi2);
    this.pieces = [
      line(0, y0, xs - hem, y0, 0, -1), // underside
      arc(xs - hem, y0 + hem, hem, -Math.PI / 2, 0), // hem radius
      line(xs, y0 + hem, xs, E.skirtTopY, 1, 0), // skirt face (recessed)
      line(xs, E.skirtTopY, HW, E.bodyBottomY, Math.SQRT1_2, -Math.SQRT1_2), // chamfer out to the body
      line(HW, E.bodyBottomY, HW, E.waistY, 1, 0), // vertical flank
      arc(HW - u.tumbleR, E.waistY, u.tumbleR, 0, u.phi1), // tumblehome
      arc(scx, scy, E.shoulderRadius, u.phi1, u.phi2), // shoulder
      arc(0, ccy, E.crownRadius, u.phi2, Math.PI / 2), // crown
    ];
    this.starts = [];
    let acc = 0;
    for (const p of this.pieces) {
      this.starts.push(acc);
      acc += p.len;
    }
    const st = this.starts;
    this.marks = {
      skirtBottom: st[2]!,
      skirtTop: st[3]!,
      body: st[4]!,
      waist: st[5]!,
      shoulder: st[6]!,
      crown: st[7]!,
      total: acc,
    };
  }

  /** Point + outward normal at arc length t (clamped to [0, total]). */
  at(t: number): { x: number; y: number; nx: number; ny: number } {
    const tt = Math.min(this.marks.total, Math.max(0, t));
    let k = this.pieces.length - 1;
    while (k > 0 && this.starts[k]! > tt) k--;
    return this.pieces[k]!.at(Math.min(this.pieces[k]!.len, tt - this.starts[k]!));
  }

  /** Arc length of the (unique) point at height y on the body part (y >= bodyBottomY), right half. */
  tAtY(y: number): number {
    const m = this.marks;
    if (y <= E.bodyBottomY) return m.body;
    if (y <= E.waistY) return m.body + (y - E.bodyBottomY);
    // bisect on the monotone upper part
    let lo = m.waist;
    let hi = m.total;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (this.at(mid).y < y) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /** Half-width of the body at height y (y in [bodyBottomY, roofY]). */
  halfWidthAt(y: number): number {
    if (y >= this.roofY) return 0;
    return this.at(this.tAtY(y)).x;
  }

  /**
   * Sample arc lengths on [t0, t1] for a level of detail: every piece boundary, plus enough points that each arc step
   * turns at most `maxTurn` radians and no straight step exceeds `maxLen` metres, plus any extra `must` values.
   */
  samples(t0: number, t1: number, maxTurn: number, maxLen: number, must: readonly number[] = []): number[] {
    const out = new Set<number>([t0, t1]);
    for (const m of must) if (m > t0 && m < t1) out.add(m);
    this.pieces.forEach((p, k) => {
      const a = this.starts[k]!;
      const b = a + p.len;
      const lo = Math.max(a, t0);
      const hi = Math.min(b, t1);
      if (hi <= lo) return;
      out.add(lo);
      out.add(hi);
      // radius of curvature from two nearby normals
      const n0 = p.at(0);
      const n1 = p.at(Math.min(p.len, 1e-3));
      const dAng = Math.abs(Math.atan2(n0.nx * n1.ny - n0.ny * n1.nx, n0.nx * n1.nx + n0.ny * n1.ny));
      const radius = dAng > 1e-9 ? 1e-3 / dAng : Infinity;
      const step = Math.min(maxLen, radius * maxTurn);
      const n = Math.max(1, Math.ceil((hi - lo) / step));
      for (let i = 1; i < n; i++) out.add(lo + ((hi - lo) * i) / n);
    });
    return [...out].sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v - arr[i - 1]! > 1e-6);
  }
}

const halfCache = new Map<number, HalfProfile>();
export function halfProfile(decks: 2 | 3): HalfProfile {
  let h = halfCache.get(decks);
  if (!h) {
    h = new HalfProfile(decks);
    halfCache.set(decks, h);
  }
  return h;
}

/**
 * Closed train-local (x, y) outline of a section, counter-clockwise seen from +z (from the tail looking forward):
 * starts at the underside centre, runs up the east (+x) flank, over the crown and down the west flank.
 */
export function crossSection(decks: 2 | 3): P2[] {
  const h = halfProfile(decks);
  const ts = h.samples(0, h.marks.total, Math.PI / 36, 0.25);
  const right: P2[] = ts.map((t) => {
    const p = h.at(t);
    return [p.x, p.y];
  });
  right[right.length - 1] = [0, h.roofY];
  const left: P2[] = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  return [...right, ...left];
}
