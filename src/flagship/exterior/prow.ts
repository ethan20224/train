import * as THREE from 'three';
import { FLAGSHIP, FLAGSHIP_EXTERIOR as E, flagshipLength, flagshipOpenings } from '../../layout';
import type { FlagshipExteriorMaterials } from './materials';
import { halfProfile, type HalfProfile } from './profile';
import { Buckets, LODS, bucketsToGroup, deckGlow, offsetSurface, paramGrid, span, type Buf, type LodSpec, type RGB, type V3 } from './geom';

/**
 * The two ends of the Flagship (spec §6.1): no cab, no lights — each end belongs to passengers. An upright, softly
 * curved glass face in a bronze frame, raked forward 8 deg from vertical (top leading, like a superyacht's bridge
 * window), curved in plan (radius 7 m), its edges rolled into the flanks and roof by a 1.2 m corner radius that blends
 * into the tumblehome.
 *
 *   Bow   — one sweep of glass from the Deck-1 floor to the roof, thin champagne mullions at the deck lines only.
 *   Stern — more enclosed: a bronze Deck-1 end with a framed window; above the Deck-2 floor the framed glass end is set
 *           back 1.2 m, leaving an open-air terrace step with a glass balustrade.
 *
 * Construction: every point of the section's right-half profile A(t) (outward normal n) is carried forward along the
 * flank, rolled through a tangent-continuous cubic fillet onto the face at B(t) = A - r n, and the face is filled inside
 * that inset outline, so the whole end is one smooth surface built from the same analytic profile as the body.
 */

const RAKE = Math.tan((E.prowRakeDeg * Math.PI) / 180);
const RP = E.prowPlanRadius;
const R = E.prowCornerRadius;
const K = 0.5523; // cubic Bezier quarter-circle handle
const sag = (x: number): number => RP - Math.sqrt(RP * RP - x * x);
const dsag = (x: number): number => x / Math.sqrt(RP * RP - x * x);
const Y1 = FLAGSHIP.deckFloorAboveRail[0]; // Deck-1 floor (1.1)
/** Bow: the glass wraps the corner radius from this fillet fraction to the face (0 = flank, 1 = face). */
const BOW_WRAP = 0.55;

interface PartOpts {
  h: HalfProfile;
  /** Profile arc-length range of this part (right half). */
  tLo: number;
  tHi: number;
  /** Outward z direction of the face: -1 at the Bow, +1 at the Stern. */
  dir: 1 | -1;
  /** Face z at (x = 0, y = yRef). */
  zFace: number;
  yRef: number;
  /** z where the plain section skin hands over to this end. */
  zFlank: number;
  /** Bronze frame between the corner radius and the glass. */
  frame: number;
}

/** One filleted end volume (the Bow; or the Stern's lower / upper part). */
export class EndPart {
  readonly o: PartOpts;
  constructor(o: PartOpts) {
    this.o = o;
  }
  A(t: number): { x: number; y: number; nx: number; ny: number } {
    return this.o.h.at(t);
  }
  zf(x: number, y: number): number {
    const o = this.o;
    return o.zFace - o.dir * (RAKE * (o.yRef - y) + sag(x));
  }
  /** Face point at inset d (>= R) from the profile at t (right half). */
  inset(t: number, d: number): V3 {
    const a = this.A(t);
    const x = Math.max(0, a.x - d * a.nx);
    const y = a.y - d * a.ny;
    return [x, y, this.zf(x, y)];
  }
  zA(t: number): number {
    const b = this.inset(t, R);
    return b[2] - this.o.dir * R;
  }
  /** Fillet: cubic from the flank (A, heading toward the face) to B (heading inward along the face). */
  fillet(t: number, s: number): V3 {
    const o = this.o;
    const a = this.A(t);
    const B = this.inset(t, R);
    const zA = B[2] - o.dir * R;
    const dz = o.dir * (dsag(B[0]) * a.nx - RAKE * a.ny); // d zf along (-nx, -ny)
    const tl = Math.hypot(a.nx, a.ny, dz);
    const T: V3 = [-a.nx / tl, -a.ny / tl, dz / tl];
    const P0: V3 = [a.x, a.y, zA];
    const P1: V3 = [a.x, a.y, zA + o.dir * K * R];
    const P2: V3 = [B[0] - K * R * T[0], B[1] - K * R * T[1], B[2] - K * R * T[2]];
    // never let the handle reach beyond the face (keeps the end face the extreme of the train: nose z exactly 0 / L)
    P2[2] = o.dir < 0 ? Math.max(P2[2], B[2]) : Math.min(P2[2], B[2]);
    const P3 = B;
    const m = 1 - s;
    const c0 = m * m * m, c1 = 3 * m * m * s, c2 = 3 * m * s * s, c3 = s * s * s;
    return [
      c0 * P0[0] + c1 * P1[0] + c2 * P2[0] + c3 * P3[0],
      c0 * P0[1] + c1 * P1[1] + c2 * P2[1] + c3 * P3[1],
      c0 * P0[2] + c1 * P1[2] + c2 * P2[2] + c3 * P3[2],
    ];
  }
}

/** Mirror a right-half surface to the left (x -> -x). */
const mirror = (S: (u: number, v: number) => V3, sx: 1 | -1) => (u: number, v: number): V3 => {
  const p = S(u, v);
  return [sx * p[0], p[1], p[2]];
};

/** Arc length t (in [lo, hi]) where f(t) = y, f increasing. */
function solveT(f: (t: number) => number, y: number, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  for (let k = 0; k < 60; k++) {
    const m = (a + b) / 2;
    if (f(m) < y) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** Builds one end's surfaces into buckets. */
class EndBuilder {
  readonly bk: Buckets;
  readonly lod: LodSpec;
  constructor(bk: Buckets, lod: LodSpec) {
    this.bk = bk;
    this.lod = lod;
  }

  /** Profile samples for a part, including profile heights (mustY) and face-inset heights (mustInset at inset d). */
  ts(p: EndPart, mustY: readonly number[], d = 0, mustInset: readonly number[] = []): number[] {
    const { h, tLo, tHi } = p.o;
    const must = mustY.filter((y) => y > p.A(tLo).y && y < p.A(tHi).y).map((y) => h.tAtY(y));
    const f = (t: number): number => p.inset(t, d)[1];
    for (const y of mustInset) if (y > f(tLo) && y < f(tHi)) must.push(solveT(f, y, tLo, tHi));
    return h.samples(tLo, tHi, this.lod.maxTurn, this.lod.maxLen, must);
  }

  /** Fillet patch over rows ts and fillet range [s0, s1] into a bucket (offset along the normal; interior colours). */
  filletPatch(p: EndPart, ts: readonly number[], s0: number, s1: number, bucket: 'bronze' | 'glass' | 'interior' | 'champagne' | 'rubber', off = 0, color?: (q: V3) => RGB): void {
    if (ts.length < 2 || s1 - s0 < 1e-6) return;
    const o = p.o;
    const n = Math.max(1, Math.round(((s1 - s0) * this.lod.filletSteps) + 0.49));
    const fs = span(s0, s1, (s1 - s0) / n);
    const hint = (q: V3): V3 => [q[0], (q[1] - 5) * 0.3, o.dir * 1.0];
    for (const sx of [1, -1] as const) {
      const S = mirror((t, sv) => p.fillet(t, sv), sx);
      paramGrid(this.bk.get(bucket), ts, fs, off === 0 ? S : offsetSurface(S, off, hint), hint, { around: (_q, t) => t, color: color ? (q) => color(q) : undefined });
    }
  }

  /** Flank strips (zFlank -> fillet start) and the fillets, both sides. */
  shell(p: EndPart, ts: readonly number[], sEnd = 1): void {
    const o = p.o;
    const fs = span(0, sEnd, sEnd / Math.max(1, Math.round(this.lod.filletSteps * sEnd + 0.49)));
    for (const sx of [1, -1] as const) {
      const hintF = (q: V3): V3 => [q[0], (q[1] - 5) * 0.2, 0];
      paramGrid(this.bk.get('bronze'), ts, [0, 1], mirror((t, l) => {
        const a = p.A(t);
        return [a.x, a.y, o.zFlank + (p.zA(t) - o.zFlank) * l];
      }, sx), (q) => hintF(q), { around: (_q, t) => t });
      paramGrid(this.bk.get('bronze'), ts, fs, mirror((t, s) => p.fillet(t, s), sx), (q) => [q[0], (q[1] - 5) * 0.3, o.dir * 1.0], { around: (_q, t) => t });
    }
  }

  /** Frame ring between the corner radius and the glass outline (inset R .. R + frame), both sides. */
  frameRing(p: EndPart, ts: readonly number[], frame: number): void {
    const o = p.o;
    for (const sx of [1, -1] as const) {
      paramGrid(this.bk.get('bronze'), ts, [0, 1], mirror((t, w) => p.inset(t, R + w * frame), sx), () => [0, 0, o.dir], { around: (_q, t) => t });
    }
  }

  /** Face rows between profile samples `ts` inside the inset outline at d; cells assigned per (y, c) by `pick`. */
  faceFill(p: EndPart, ts: readonly number[], d: number, cols: readonly number[], bucket: 'bronze' | 'glass' | 'interior' | 'rubber', off: number, color?: (q: V3) => RGB): void {
    const o = p.o;
    const S = (t: number, c: number): V3 => {
      const g = p.inset(t, d);
      const x = c * g[0];
      return [x, g[1], p.zf(x, g[1]) - o.dir * off];
    };
    paramGrid(this.bk.get(bucket), ts, cols, S, () => [0, 0, o.dir], { color: color ? (q) => color(q) : undefined });
  }

  /** Ribbon along a parametric path on a surface: S(t, v) with t across the ribbon (two values), offset outward. */
  ribbon(buf: Buf, us: readonly number[], vs: readonly number[], S: (u: number, v: number) => V3, hint: (q: V3) => V3, off = 0.0015): void {
    paramGrid(buf, us, vs, offsetSurface(S, off, hint), hint);
  }

  /** A pinstripe at profile height y along the flank strip and the fillet (both sides), optionally across the frame ring. */
  line(p: EndPart, y: number, acrossTo: number | null, sEnd = 1): void {
    if (!this.lod.lines) return;
    const o = p.o;
    const tc = o.h.tAtY(y);
    const w = E.pinstripeWidth / 2;
    const us = [tc - w, tc + w];
    const brass = this.bk.get('brass');
    const fs = span(0, sEnd, sEnd / Math.max(1, Math.round(this.lod.filletSteps * 2 * sEnd)));
    for (const sx of [1, -1] as const) {
      this.ribbon(brass, us, [0, 1], mirror((t, l) => {
        const a = p.A(t);
        return [a.x, a.y, o.zFlank + (p.zA(t) - o.zFlank) * l];
      }, sx), (q) => [q[0], 0, 0]);
      this.ribbon(brass, us, fs, mirror((t, s) => p.fillet(t, s), sx), (q) => [q[0] * 0.5, 0, o.dir]);
      if (acrossTo !== null) {
        // across the face from B to x = acrossTo (0: all the way across)
        const b = p.inset(tc, R);
        const xs = span(b[0], acrossTo, 0.25);
        this.ribbon(brass, [y - w, y + w], xs, (yy, x) => [sx * x, yy, p.zf(x, yy)], () => [0, 0, o.dir]);
      }
    }
  }

  /** Horizontal mullion across the glass at height y (champagne, slightly proud). */
  hMullion(p: EndPart, ts: readonly number[], y: number, d: number, width = 0.05): void {
    if (!this.lod.lines) return;
    const o = p.o;
    const f = (t: number): number => p.inset(t, d)[1];
    const t0 = solveT(f, y - width / 2, ts[0]!, ts[ts.length - 1]!);
    const t1 = solveT(f, y + width / 2, ts[0]!, ts[ts.length - 1]!);
    const cols = span(-1, 1, 2 / this.lod.faceCols);
    const S = (t: number, c: number): V3 => {
      const g = p.inset(t, d);
      const x = c * g[0];
      return [x, g[1], p.zf(x, g[1]) + o.dir * 0.004];
    };
    paramGrid(this.bk.get('champagne'), [t0, t1], cols, S, () => [0, 0, o.dir]);
  }

  /** Vertical mullion at face fraction c over the glass rows. */
  vMullion(p: EndPart, ts: readonly number[], c: number, d: number, width = 0.06): void {
    if (!this.lod.lines) return;
    const o = p.o;
    const S = (t: number, k: number): V3 => {
      const g = p.inset(t, d);
      const x = c * g[0] + k * width;
      return [x, g[1], p.zf(x, g[1]) + o.dir * 0.004];
    };
    paramGrid(this.bk.get('champagne'), ts, [-0.5, 0.5], S, () => [0, 0, o.dir]);
  }

  /** Rubber return around the glass outline (inset d), from the face to `depth` behind it, over rows ts. */
  glassReturn(p: EndPart, ts: readonly number[], d: number, depth: number, bottom: boolean, bottomSpans: readonly (readonly [number, number])[] = [[-1, 1]]): void {
    if (!this.lod.gaskets) return;
    const o = p.o;
    for (const sx of [1, -1] as const) {
      paramGrid(this.bk.get('rubber'), ts, [0, 1], mirror((t, k) => {
        const g = p.inset(t, d);
        return [g[0], g[1], p.zf(g[0], g[1]) - o.dir * depth * k];
      }, sx), (q) => [-q[0], 0, 0]);
    }
    for (const [c0, c1] of bottom ? bottomSpans : []) {
      const t = ts[0]!;
      const cols = span(c0, c1, 2 / this.lod.faceCols);
      paramGrid(this.bk.get('rubber'), cols, [0, 1], (c, k) => {
        const g = p.inset(t, d);
        const x = c * g[0];
        return [x, g[1], p.zf(x, g[1]) - o.dir * depth * k];
      }, () => [0, 1, 0]);
    }
  }

  /** Glass + lit interior inside the inset outline at d over rows ts, columns cols. */
  glazing(p: EndPart, ts: readonly number[], d: number, cols: readonly number[]): void {
    if (this.lod.glazing === 'bands') {
      this.faceFill(p, ts, d, cols, 'interior', -0.002, deckGlow(0.55));
      return;
    }
    this.faceFill(p, ts, d, cols, 'glass', 0.012);
  }

  /**
   * The lit room behind an end's glass (until Phase 3 furnishes it): an inward-facing liner 0.3 m inside the end's
   * skin (flank strips and fillets), a bulkhead at zFlank, the floor at yFloor and double-sided deck slabs, so the glass
   * never shows through the hollow body and the storeys read with real parallax.
   */
  room(p: EndPart, ts: readonly number[], yFloor: number, slabs: readonly number[], yTop: number, opt: { zBack?: number; ceil?: number | null; floor?: boolean; tall?: boolean; bucket?: 'interior' | 'endRoom' } = {}): void {
    if (this.lod.glazing !== 'glass') return;
    const o = p.o;
    const LIN = 0.3;
    const ib = this.bk.get(opt.bucket ?? 'interior');
    // storey rooms: lit per deck; a tall room (the Bow): warm walnut rising to a glowing plaster ceiling
    const wall = opt.tall
      ? (q: V3): RGB => {
          const t = Math.min(1, Math.max(0, (q[1] - yFloor) / (yTop - yFloor)));
          const e = 0.2 + 0.3 * t * t; // walnut panelling, warmer toward the lit ceiling
          return [0.85 * e, 0.42 * e, 0.17 * e];
        }
      : deckGlow(2.6);
    const rows = ts.filter((t) => p.A(t).y >= yFloor - 1e-6 && p.A(t).y <= yTop + 1e-6);
    if (rows.length < 2) return;
    const inward = (q: V3): V3 => [-q[0], -(q[1] - 5) * 0.3, -o.dir];
    const fs = span(0, 1, 1 / this.lod.filletSteps);
    for (const sx of [1, -1] as const) {
      const fil = mirror((t, sv) => p.fillet(t, sv), sx);
      paramGrid(ib, rows, fs, offsetSurface(fil, -LIN, (q) => [q[0], (q[1] - 5) * 0.3, o.dir]), inward, { color: wall });
      paramGrid(ib, rows, [0, 1], mirror((t, l) => {
        const a = p.A(t);
        return [a.x - LIN * a.nx, a.y - LIN * a.ny, o.zFlank + (p.zA(t) - o.zFlank) * l];
      }, sx), (q) => [-q[0], -(q[1] - 5) * 0.3, 0], { color: wall });
      if (opt.zBack !== undefined) {
        // the room runs on into the section: the same liner back to the bulkhead
        paramGrid(ib, rows, [0, 1], mirror((t, l) => {
          const a = p.A(t);
          return [a.x - LIN * a.nx, a.y - LIN * a.ny, o.zFlank + (opt.zBack! - o.zFlank) * l];
        }, sx), (q) => [-q[0], -(q[1] - 5) * 0.3, 0], { color: wall });
      }
    }
    // bulkhead across the inner profile at the back of the room, facing the glass
    {
      const zB = opt.zBack ?? o.zFlank;
      const right = rows.map((t) => {
        const a = p.A(t);
        return [Math.max(0, a.x - LIN * a.nx), a.y - LIN * a.ny] as [number, number];
      });
      const poly = [...right, ...right.slice(0, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, y]) => new THREE.Vector2(x, y)), []);
      const base = ib.count;
      for (const [x, y] of poly) ib.vertex([x, y, zB], [0, 0, o.dir], 0, 0, wall([x, y, zB]));
      for (const [a, b, c] of tris) ib.tri(base + a!, base + b!, base + c!);
    }
    // floor and slabs: plan outline = the inside of the glass at that height, set in by the liner
    const plan = (y: number): [number, number][] => {
      const t = o.h.tAtY(Math.min(y, p.A(rows[rows.length - 1]!).y - 0.01));
      const right: [number, number][] = [];
      const a = p.A(t);
      right.push([a.x - LIN, o.zFlank]);
      for (const sv of fs) {
        const q = p.fillet(t, sv);
        right.push([q[0], q[2]]);
      }
      const b = p.inset(t, R);
      for (const x of span(b[0], 0, 0.3).slice(1)) right.push([x, p.zf(x, y)]);
      // pull the curve inward by the liner: each point moves along its plan normal, turned toward an interior point
      const ref: [number, number] = [0, (o.zFlank + p.zf(0, y)) / 2];
      const pulled = right.map((q, k) => {
        if (k === 0) return q;
        const u = right[Math.max(0, k - 1)]!;
        const w = right[Math.min(right.length - 1, k + 1)]!;
        const tx = w[0] - u[0];
        const tz = w[1] - u[1];
        const l = Math.hypot(tx, tz) || 1;
        let nx = -tz / l;
        let nz = tx / l;
        if (nx * (ref[0] - q[0]) + nz * (ref[1] - q[1]) < 0) {
          nx = -nx;
          nz = -nz;
        }
        return [Math.max(0, q[0] + nx * LIN), q[1] + nz * LIN] as [number, number];
      });
      pulled[pulled.length - 1]![0] = 0;
      return [...pulled, ...pulled.slice(0, -1).reverse().map(([x, z]) => [-x, z] as [number, number])];
    };
    const slab = (y: number, up: boolean, col: RGB): void => {
      const poly = plan(y);
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), []);
      const base = ib.count;
      for (const [x, z] of poly) ib.vertex([x, y, z], [0, up ? 1 : -1, 0], 0, 0, col);
      for (const [a, b, c] of tris) ib.tri(base + a!, base + b!, base + c!);
    };
    const floorC: RGB = [0.24, 0.14, 0.07];
    const ceilC: RGB = [0.85, 0.47, 0.18];
    if (opt.floor !== false) slab(yFloor, true, floorC);
    for (const y of slabs) {
      slab(y, true, floorC);
      slab(y - 0.3, false, ceilC);
    }
    // the top storey's lit ceiling, under the roof
    const topFloor = slabs.length ? slabs[slabs.length - 1]! : yFloor;
    const ceilY = opt.ceil === undefined ? topFloor + FLAGSHIP.clearCeiling : opt.ceil;
    if (ceilY !== null && ceilY <= yTop - 0.05) {
      slab(ceilY, false, ceilC);
      if (opt.zBack !== undefined) {
        // ceiling over the part of the room inside the section
        const hw = o.h.halfWidthAt(ceilY) - LIN;
        const zs = [o.zFlank, opt.zBack];
        const base = ib.count;
        for (const z of zs) for (const x of [-hw, hw]) ib.vertex([x, ceilY, z], [0, -1, 0], 0, 0, ceilC);
        ib.quad(base, base + 1, base + 3, base + 2);
      }
    }
    this.lastPlan = plan;
  }

  /** The plan outline of the last room (inside of the glass at height y, set in by the liner). */
  lastPlan: ((y: number) => [number, number][]) | null = null;

  /**
   * The Bow's observation amphitheatre (spec §6.3), code-built for the exterior view until Phase 4 furnishes it: a
   * sunken conversation pit at the glass with a cognac banquette, three travertine terraces stepping up away from the
   * nose with seating on each, and a warm glowing cove under every tier nosing. Vertex-coloured, unlit (it glows).
   */
  amphitheatre(p: EndPart, zBack: number): void {
    if (this.lod.glazing !== 'glass' || !this.lastPlan) return;
    const ib = this.bk.get('interior');
    const LIN = 0.3;
    const hw = E.halfWidth - LIN - 0.05;
    const trav: RGB = [0.66, 0.52, 0.36];
    const travDark: RGB = [0.36, 0.27, 0.18];
    const cognac: RGB = [0.5, 0.2, 0.075];
    const cove: RGB = [1.6, 1.0, 0.48];
    const rug: RGB = [0.42, 0.24, 0.12];
    const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
    const quad = (a: V3, b: V3, c: V3, d: V3, n: V3, col: RGB): void => {
      const base = ib.count;
      for (const q of [a, b, c, d]) ib.vertex(q, n, 0, 0, col);
      ib.quad(base, base + 1, base + 2, base + 3);
    };
    /** Box with shaded faces (top lit, front a little darker, sides darker); the face toward the glass is -z. */
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB): void => {
      quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], c);
      quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], mul(c, 0.78));
      quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], mul(c, 0.62));
      quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], mul(c, 0.62));
      quad([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [0, 0, 1], mul(c, 0.5));
    };
    // pit floor: the inside of the glass at deck-1 level, then a rectangle back to the first riser
    const pitY = 0.8;
    const zPit = 4.3;
    {
      const poly = this.lastPlan(Y1);
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), []);
      const base = ib.count;
      for (const [x, z] of poly) ib.vertex([x, pitY, z], [0, 1, 0], 0, 0, trav);
      for (const [a, b, c] of tris) ib.tri(base + a!, base + b!, base + c!);
      box(-hw, hw, pitY - 0.01, pitY, p.o.zFlank, zPit, trav);
      box(-1.5, 1.5, pitY, pitY + 0.012, 1.9, 3.6, rug); // a rug in the pit
    }
    // banquette round the pit: two sides and a long back, facing the glass
    box(-2.35, -1.75, pitY, pitY + 0.45, 2.3, zPit - 0.05, cognac);
    box(1.75, 2.35, pitY, pitY + 0.45, 2.3, zPit - 0.05, cognac);
    box(-1.75, 1.75, pitY, pitY + 0.42, zPit - 0.75, zPit - 0.05, cognac);
    box(-1.75, 1.75, pitY + 0.42, pitY + 0.85, zPit - 0.25, zPit - 0.05, mul(cognac, 0.85));
    // three terraces stepping up toward the back, each with a glowing cove under its nosing and a row of chairs
    const tiers = [
      { y: 1.6, z0: zPit, z1: 6.3 },
      { y: 2.4, z0: 6.3, z1: 8.3 },
      { y: 3.2, z0: 8.3, z1: zBack },
    ];
    let yPrev = pitY;
    for (const t of tiers) {
      box(-hw, hw, yPrev, t.y, t.z0, t.z1, trav);
      quad([-hw, yPrev, t.z0 - 0.002], [hw, yPrev, t.z0 - 0.002], [hw, t.y - 0.06, t.z0 - 0.002], [-hw, t.y - 0.06, t.z0 - 0.002], [0, 0, -1], travDark);
      quad([-hw, t.y - 0.09, t.z0 - 0.004], [hw, t.y - 0.09, t.z0 - 0.004], [hw, t.y - 0.03, t.z0 - 0.004], [-hw, t.y - 0.03, t.z0 - 0.004], [0, 0, -1], cove);
      for (let k = -2; k <= 2; k++) {
        if (t.z1 - t.z0 < 1.2) continue;
        const xc = k * 1.05;
        const zc = t.z0 + 0.45;
        box(xc - 0.38, xc + 0.38, t.y, t.y + 0.42, zc, zc + 0.75, cognac);
        box(xc - 0.38, xc + 0.38, t.y + 0.42, t.y + 0.85, zc + 0.6, zc + 0.75, mul(cognac, 0.85));
      }
      yPrev = t.y;
    }
    // a Deck-3 gallery across the back of the room, its edge lit by a cove
    const gz0 = 7.6;
    box(-hw, hw, 6.8, 7.1, gz0, zBack, [0.55, 0.36, 0.2]);
    quad([-hw, 6.82, gz0 - 0.004], [hw, 6.82, gz0 - 0.004], [hw, 6.9, gz0 - 0.004], [-hw, 6.9, gz0 - 0.004], [0, 0, -1], cove);
    quad([-hw, 6.8, gz0], [hw, 6.8, gz0], [hw, 6.8, zBack], [-hw, 6.8, zBack], [0, -1, 0], [0.8, 0.5, 0.22]);
    // glass balustrade line (champagne rail) on the gallery edge
    box(-hw, hw, 8.1, 8.14, gz0 + 0.05, gz0 + 0.1, [0.9, 0.7, 0.4]);
  }

  /**
   * The skirt under an open-bottom part: plan outline at bodyBottomY (flank, fillet, face bottom edge), a 45-degree
   * chamfer in to the 40 mm recess, the recessed skirt face down to the hem, and the flat underside.
   */
  skirt(p: EndPart): void {
    const o = p.o;
    const t = o.tLo;
    const fs = span(0, 1, 1 / this.lod.filletSteps);
    const b = p.inset(t, R);
    const xs = span(b[0], 0, 0.3);
    const right: [number, number][] = [[E.halfWidth, o.zFlank]];
    for (const s of fs) {
      const q = p.fillet(t, s);
      right.push([q[0], q[2]]);
    }
    for (const x of xs.slice(1)) right.push([x, p.zf(x, E.bodyBottomY)]);
    const left = right.slice(0, -1).reverse().map(([x, z]) => [-x, z] as [number, number]);
    const outline = [...right, ...left];
    // outward plan normals (outline runs from the east flank around the end to the west flank)
    const nrm = outline.map((_, k) => {
      const a = outline[Math.max(0, k - 1)]!;
      const c = outline[Math.min(outline.length - 1, k + 1)]!;
      const tx = c[0] - a[0];
      const tz = c[1] - a[1];
      const l = Math.hypot(tx, tz) || 1;
      // rotate the tangent so the first point's normal is +x
      return [(-tz / l) * -o.dir, (tx / l) * -o.dir] as [number, number];
    });
    const rec = E.skirtRecess;
    const ring = (inset: number, y: number): V3[] => outline.map(([x, z], k) => [x - nrm[k]![0] * inset, y, z - nrm[k]![1] * inset]);
    const top = ring(0, E.bodyBottomY);
    const mid = ring(rec, E.skirtTopY);
    const bot = ring(rec, E.skirtBottomY);
    const sk = this.bk.get('skirt');
    const band = (r0: V3[], r1: V3[], nOf: (k: number) => V3): void => {
      const base = sk.count;
      for (let k = 0; k < r0.length; k++) {
        const n = nOf(k);
        sk.vertex(r0[k]!, n, r0[k]![2] / 0.6, 0);
        sk.vertex(r1[k]!, n, r1[k]![2] / 0.6, 0.3);
      }
      for (let k = 0; k < r0.length - 1; k++) sk.quad(base + 2 * k, base + 2 * k + 1, base + 2 * k + 3, base + 2 * k + 2);
    };
    band(top, mid, (k) => [nrm[k]![0] * Math.SQRT1_2, -Math.SQRT1_2, nrm[k]![1] * Math.SQRT1_2]);
    band(mid, bot, (k) => [nrm[k]![0], 0, nrm[k]![1]]);
    // underside
    const pts = bot.map((q) => new THREE.Vector2(q[0], q[2]));
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    const base = sk.count;
    for (const q of bot) sk.vertex(q, [0, -1, 0], q[2] / 0.6, q[0] / 0.6);
    for (const [a, c, d] of tris) sk.tri(base + a!, base + c!, base + d!);
  }
}


function buildBow(bk: Buckets, lod: LodSpec): void {
  const h = halfProfile(FLAGSHIP.sections[0]!.decks);
  const eb = new EndBuilder(bk, lod);
  const p = new EndPart({ h, tLo: h.marks.body, tHi: h.marks.total, dir: -1, zFace: 0, yRef: h.roofY - R, zFlank: E.prowZone, frame: 0 });
  const shoulderY = h.upper.shoulderY;
  const mw = 0.025; // half-width of the champagne deck-line mullions
  const ts = eb.ts(p, [Y1, E.waistLineY, E.waistLineY - mw, E.waistLineY + mw, shoulderY, 7.07 - mw, 7.07 + mw]);
  eb.shell(p, ts, BOW_WRAP);
  // one sweep of glass from the Deck-1 floor: across the face, round the corners and over the top into the roof; the
  // bronze frame is the outer part of the corner radius.
  const gIdx = ts.findIndex((t) => p.A(t).y >= Y1 - 1e-6);
  const below = ts.slice(0, gIdx + 1);
  const above = ts.slice(gIdx);
  const cols = span(-1, 1, 2 / lod.faceCols);
  eb.faceFill(p, below, R, cols, 'bronze', 0);
  eb.filletPatch(p, below, BOW_WRAP, 1, 'bronze');
  // flush glazing: the glass is the skin itself here (the nose of the train is the top of the glass, z = 0)
  if (lod.glazing === 'bands') {
    eb.faceFill(p, above, R, cols, 'interior', 0, deckGlow(0.55));
    eb.filletPatch(p, above, BOW_WRAP, 1, 'interior', 0, deckGlow(0.55));
  } else {
    eb.faceFill(p, above, R, cols, 'glass', 0);
    eb.filletPatch(p, above, BOW_WRAP, 1, 'glass', 0);
    eb.room(p, ts, Y1, [], h.roofY, { zBack: E.bowRoomDepth, ceil: 9.85, floor: false, tall: true });
    eb.amphitheatre(p, E.bowRoomDepth);
  }
  // champagne mullions at the deck lines only, right round the wrap
  for (const y of [E.waistLineY, 7.07]) {
    if (!lod.lines) break;
    const t0 = h.tAtY(y - mw);
    const t1 = h.tAtY(y + mw);
    eb.hMullion(p, above, y, R, 2 * mw);
    eb.filletPatch(p, [t0, t1], BOW_WRAP, 1, 'champagne', 0.004);
  }
  // two slim verticals following the curve of the face
  const vRows = above.filter((t) => p.inset(t, R)[1] <= h.roofY - R - 0.3);
  for (const c of [-0.5, 0.5]) eb.vMullion(p, vRows, c, R, 0.045);
  eb.line(p, E.waistLineY, null, BOW_WRAP);
  eb.line(p, shoulderY, null, BOW_WRAP);
  eb.skirt(p);
}

/**
 * The glass end's terrace doorway: the two middle bays (|c| <= doorC of the glass outline) open from the Deck-2 floor to
 * the transom; `transom` = its lower and upper edge. `glassInset`: the glass outline's inset from the body profile.
 */
export const STERN_END = { doorC: 0.5, transom: [7.035, 7.105] as const, glassInset: R + 0.34, cornerRadius: R, railInset: 0.1 } as const;

/** The Stern's two end volumes: `low` = Deck 1 (its top is the terrace floor), `up` = Decks 2-3, set back by the terrace. */
export function sternParts(): { low: EndPart; up: EndPart } {
  const L = flagshipLength();
  const h = halfProfile(FLAGSHIP.sections[FLAGSHIP.sections.length - 1]!.decks);
  const zFlank = L - E.sternTerraceInset - E.prowZone;
  // lower part: Deck 1, open at the top (the terrace floor), face top at the very end of the train
  const low = new EndPart({ h, tLo: h.marks.body, tHi: h.marks.waist, dir: 1, zFace: L, yRef: E.waistY, zFlank, frame: 0.2 });
  // upper part: Decks 2-3, open at the bottom, set back by the terrace inset
  const up = new EndPart({ h, tLo: h.marks.waist, tHi: h.marks.total, dir: 1, zFace: L - E.sternTerraceInset, yRef: h.roofY - R, zFlank, frame: STERN_END.glassInset - R });
  return { low, up };
}

/** Plan outline of an end volume at the waist, east flank -> round -> west flank (x, z). */
function waistOutline(p: EndPart, filletSteps: number): [number, number][] {
  const tW = p.o.h.marks.waist;
  const half: [number, number][] = [];
  for (const s of span(0, 1, 1 / filletSteps)) {
    const q = p.fillet(tW, s);
    half.push([q[0], q[2]]);
  }
  for (const x of span(p.inset(tW, R)[0], 0, 0.3).slice(1)) half.push([x, p.zf(x, E.waistY)]);
  return [...half, ...half.slice(0, -1).reverse().map(([x, z]) => [-x, z] as [number, number])];
}

/**
 * The terrace balustrade's centre line with outward plan normals: from the upper body's east corner back along the
 * flank, round the end and forward again to its west corner, so the whole open terrace stands behind glass.
 */
export function sternRail(filletSteps: number): { q: V3; n: [number, number] }[] {
  const { low, up } = sternParts();
  const inset = STERN_END.railInset;
  const edge = waistOutline(low, filletSteps);
  const run = edge.map((e, k) => {
    const a = edge[Math.max(0, k - 1)]!;
    const c = edge[Math.min(edge.length - 1, k + 1)]!;
    const tx = c[0] - a[0];
    const tz = c[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    const n: [number, number] = [tz / l, -tx / l]; // outward for a +z end running east -> round -> west
    return { q: [e[0] - n[0] * inset, E.waistY, e[1] - n[1] * inset] as V3, n };
  });
  // where the rail line meets the upper body's rounded corner
  const xR = E.halfWidth - inset;
  const tW = up.o.h.marks.waist;
  let s = 0;
  while (s < 1 && up.fillet(tW, s)[0] > xR) s += 0.005;
  const z0 = up.fillet(tW, s)[2];
  const z1 = run[0]!.q[2];
  const n = 3;
  for (let k = n - 1; k >= 0; k--) {
    const z = z0 + ((z1 - z0) * k) / n;
    run.unshift({ q: [xR, E.waistY, z], n: [1, 0] });
    run.push({ q: [-xR, E.waistY, z], n: [-1, 0] });
  }
  return run;
}

function buildStern(bk: Buckets, lod: LodSpec): void {
  const eb = new EndBuilder(bk, lod);
  const W = E.waistY;
  const { low, up } = sternParts();
  const h = up.o.h;
  const ends = flagshipOpenings('stern').filter((x) => x.side === 'end');
  const win = ends.find((x) => x.deck === 1)!;
  const cur = ends.find((x) => x.deck === 2)!;
  const cols = span(-1, 1, 2 / lod.faceCols);

  // ---- lower part: a glazed band that wraps round the corner radius (the same family as the Bow), so the Deck-1 end
  // reads as a soft rounded storey rather than a box; bronze above and below the band
  {
    const p = low;
    const ts = eb.ts(p, [win.y0, win.y1, E.waistLineY]);
    const i0 = ts.findIndex((t) => p.A(t).y >= win.y0 - 1e-6);
    const i1 = ts.findIndex((t) => p.A(t).y >= win.y1 - 1e-6);
    const below = ts.slice(0, i0 + 1);
    const band = ts.slice(i0, i1 + 1);
    const above = ts.slice(i1);
    eb.shell(p, ts, BOW_WRAP);
    eb.filletPatch(p, below, BOW_WRAP, 1, 'bronze');
    eb.filletPatch(p, above, BOW_WRAP, 1, 'bronze');
    eb.faceFill(p, below, R, cols, 'bronze', 0);
    eb.faceFill(p, above, R, cols, 'bronze', 0);
    if (lod.glazing === 'bands') {
      eb.faceFill(p, band, R, cols, 'interior', 0, deckGlow(0.55));
      eb.filletPatch(p, band, BOW_WRAP, 1, 'interior', 0, deckGlow(0.55));
    } else {
      eb.faceFill(p, band, R, cols, 'glass', 0);
      eb.filletPatch(p, band, BOW_WRAP, 1, 'glass', 0);
    }
    if (lod.lines) {
      // fine champagne frame lines along the top and bottom of the band, right round the end
      for (const [y0, y1] of [[win.y0 - 0.03, win.y0], [win.y1, win.y1 + 0.03]] as const) {
        const t0 = h.tAtY(y0);
        const t1 = h.tAtY(y1);
        const S = (t: number, c: number): V3 => {
          const g = p.inset(t, R);
          const x = c * g[0];
          return [x, g[1], p.zf(x, g[1]) + 0.003];
        };
        paramGrid(bk.get('champagne'), [t0, t1], cols, S, () => [0, 0, 1]);
        eb.filletPatch(p, [t0, t1], BOW_WRAP, 1, 'champagne', 0.003);
      }
    }
    eb.room(p, ts, Y1, [], W);
    // the waist line runs right round the Stern just below the terrace edge
    eb.line(p, E.waistLineY, 0);
    eb.skirt(p);
  }

  // ---- upper part: framed glass end, vertical mullions and a transom at the Deck-3 floor
  {
    const p = up;
    const shoulderY = h.upper.shoulderY;
    const d = R + p.o.frame;
    const [head0, head1] = STERN_END.transom;
    const ts = eb.ts(p, [shoulderY], d, [cur.y0, head0, head1]);
    eb.shell(p, ts);
    eb.frameRing(p, ts, p.o.frame);
    const i0 = ts.findIndex((t) => p.inset(t, d)[1] >= cur.y0 - 1e-6);
    const band = ts.slice(i0);
    if (lod.glazing === 'bands') {
      eb.faceFill(p, ts.slice(0, i0 + 1), d, cols, 'bronze', 0);
      eb.glazing(p, band, d, cols);
    } else {
      // the terrace doorway: no glass (nor sill) in the two middle bays below the transom
      const iH = ts.findIndex((t) => p.inset(t, d)[1] >= head0 - 1e-6);
      const c = STERN_END.doorC;
      eb.glazing(p, ts.slice(iH), d, cols);
      for (const side of [span(-1, -c, 2 / lod.faceCols), span(c, 1, 2 / lod.faceCols)]) {
        eb.faceFill(p, ts.slice(0, i0 + 1), d, side, 'bronze', 0);
        eb.glazing(p, ts.slice(i0, iH + 1), d, side);
      }
      eb.vMullion(p, ts.slice(iH), 0, d);
    }
    eb.room(p, ts, W, [7.1], h.roofY, { bucket: 'endRoom' });
    eb.glassReturn(p, band, d, 0.022, true, [[-1, -STERN_END.doorC], [STERN_END.doorC, 1]]);
    eb.hMullion(p, band, (head0 + head1) / 2, d, head1 - head0);
    for (const c of [-0.5, 0.5]) eb.vMullion(p, band, c, d);
    eb.line(p, shoulderY, null);

    // ---- terrace floor between the two parts (y = waist), and the glass balustrade round its edge
    const upFull = waistOutline(up, lod.filletSteps);
    const loFull = waistOutline(low, lod.filletSteps);
    const poly = [...upFull, ...loFull.slice().reverse()];
    const pts = poly.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    const fl = bk.get('skirt');
    const base = fl.count;
    for (const [x, z] of poly) fl.vertex([x, W, z], [0, 1, 0], z / 0.6, x / 0.6);
    for (const [a, b, c] of tris) fl.tri(base + a!, base + b!, base + c!);

    if (lod.glazing === 'glass') {
      // glass balustrade 1.05 m high, 0.1 m in from the terrace edge, with a champagne top rail
      const run = sternRail(lod.filletSteps);
      const gl = bk.get('glass');
      const gb = gl.count;
      for (const { q, n } of run) {
        gl.vertex(q, [n[0], 0, n[1]], 0, 0);
        gl.vertex([q[0], W + 1.03, q[2]], [n[0], 0, n[1]], 0, 1);
      }
      for (let k = 0; k < run.length - 1; k++) gl.quad(gb + 2 * k, gb + 2 * k + 1, gb + 2 * k + 3, gb + 2 * k + 2);
      if (lod.lines) {
        const ch = bk.get('champagne');
        const hw = 0.03;
        const rows: [number, number, number][] = [[hw, 1.02, 0], [hw, 1.08, 1], [-hw, 1.08, 2]]; // outer bottom, outer top, inner top
        const cb = ch.count;
        for (const { q, n } of run) {
          for (const [o, dy, kind] of rows) {
            const nn: V3 = kind === 0 ? [n[0], 0, n[1]] : [n[0] * 0.3, 1, n[1] * 0.3];
            ch.vertex([q[0] + n[0] * o, W + dy, q[2] + n[1] * o], nn, q[2] / 0.6, dy);
          }
        }
        for (let k = 0; k < run.length - 1; k++) {
          const a = cb + 3 * k;
          const b = a + 3;
          ch.quad(a, a + 1, b + 1, b);
          ch.quad(a + 1, a + 2, b + 2, b + 1);
        }
      }
    }
  }
}

/** Append one end's surfaces (train-local) to `bk`. */
export function prowInto(bk: Buckets, end: 'bow' | 'stern', lod: 0 | 1 | 2): void {
  if (end === 'bow') buildBow(bk, LODS[lod]);
  else buildStern(bk, LODS[lod]);
}

/** One end of the Flagship as its own group (train-local), merged per material. */
export function buildProw(end: 'bow' | 'stern', mats: FlagshipExteriorMaterials, lod: 0 | 1 | 2): THREE.Group {
  const bk = new Buckets();
  prowInto(bk, end, lod);
  return bucketsToGroup(bk, mats, `flagship-${end}`);
}

