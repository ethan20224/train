// Interior fittings of the metro trains: cushions, bent tube, panels and signs, all in one material (trainInteriorMaterial.ts).
// Pure geometry, no DOM. Triangles go to silhouettes (rounded cushions, bent rails); piping, stitching, weave, grain and floor patterns
// are drawn by the material from the part's own metre-scaled uv.
import { Builder, WHITE, cross, dot, norm, sub, type P2, type RGB, type V3 } from './trainBuilder';
import * as THREE from 'three';

/** Surfaces the interior material knows (aSurf.x). `h` in aSurf.yzw: half width across the piping, then the two piped or stitched lines along it. */
export const KIND = { wool: 1, woolFluted: 2, leather: 3, leatherFluted: 4, terrazzo: 5, runner: 6, metal: 7, veneer: 8, sign: 9, shell: 10, parquet: 11, tread: 12 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
export interface Finish { k: Kind; c: RGB }

/** Signs atlas (drawn by src/world/metro/trainSigns.ts): pixel rectangles x, y, w, h. */
export const SIGN_ATLAS = { w: 2048, h: 1024 } as const;
const line3 = <T>(f: (i: number) => T): { meridian: T; vesper: T; halcyon: T } => ({ meridian: f(0), vesper: f(1), halcyon: f(2) });
type Rect = readonly [number, number, number, number];
export const SIGN_RECTS = {
  /** Route strip over the doors. */
  strip: line3((i): Rect => [0, i * 160, 2048, 160]),
  /** Framed route map beside the doors. */
  map: line3((i): Rect => [i * 408, 484, 400, 536]),
  /** Hanging sign across the aisle. */
  blade: line3((i): Rect => [1228, 484 + i * 104, 816, 100]),
  notice: line3((i): Rect => [1228, 800 + i * 74, 524, 70]),
} as const;

const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export class InteriorBuilder extends Builder {
  private readonly kinds: number[] = [];
  private f: Finish = { k: KIND.shell, c: WHITE };
  private h: V3 = [0, 0, 0];
  constructor(hw: (y: number) => number) { super(hw, { color: true, uv: true }); }

  /** Surface of everything added from here on. */
  use(f: Finish): this { this.f = f; this.h = [0, 0, 0]; return this; }

  private put(p: V3, n: V3, u: number, v: number, c: RGB): number {
    const i = this.pos.length / 3;
    this.pos.push(...p); this.nor.push(...n); this.col.push(...c); this.uv.push(u, v); this.kinds.push(this.f.k, ...this.h);
    return i;
  }
  /** Every primitive of the base builder lands here: metres across the face, in the train's own frame. */
  protected override vtx(p: V3, n: V3, c: RGB, _s: number, flat: V3): number {
    const [u, v] = Math.abs(flat[1]) > 0.7 ? [p[0], p[2]] : Math.abs(flat[0]) > 0.7 ? [p[2], p[1]] : [p[0], p[1]];
    return this.put(p, n, u, v, c === WHITE ? this.f.c : c);
  }
  /** Smooth patch of shared vertices, wound to its normals. */
  private patch(rows: number, cols: number, at: (i: number, j: number) => { p: V3; n: V3; u: number; v: number }): void {
    const ids: number[][] = [];
    for (let i = 0; i < rows; i++) { ids.push([]); for (let j = 0; j < cols; j++) { const q = at(i, j); ids[i]!.push(this.put(q.p, q.n, q.u, q.v, this.f.c)); } }
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) { const a = ids[i]![j]!, b = ids[i + 1]![j]!, c = ids[i + 1]![j + 1]!, d = ids[i]![j + 1]!; this.wound(a, b, c); this.wound(a, c, d); }
  }
  private wound(a: number, b: number, c: number): void {
    const P = (i: number): V3 => [this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!], N = (i: number): V3 => [this.nor[i * 3]!, this.nor[i * 3 + 1]!, this.nor[i * 3 + 2]!];
    const g = cross(sub(P(b), P(a)), sub(P(c), P(a))), m = add(add(N(a), N(b), 1), N(c), 1);
    if (dot(g, m) < 0) this.tri(a, c, b); else this.tri(a, b, c);
  }

  /**
   * Stuffed pad: an open outline (q, y) drawn from w0 to w1 along `axis` (q is the other horizontal axis), its ends rolled over radius `r`.
   * `inside` is any point behind the outline. `lines`: outline points (fractional index) that carry piping; `caps`: close the low / high end.
   * `rolls` 0 makes a bullnose: both ends meet in one piped ridge down the middle.
   */
  pad(o: { axis: 'x' | 'z'; w0: number; w1: number; outline: readonly P2[]; inside: P2; r: number; lines?: readonly [number, number]; caps?: readonly [boolean, boolean]; rolls?: 0 | 1 | 2; /** No piping. */ plain?: boolean }): void {
    const n = o.outline.length, L = o.outline, W = Math.abs(o.w1 - o.w0), lo = Math.min(o.w0, o.w1), rolls = o.rolls ?? 1;
    const len = [0]; for (let i = 1; i < n; i++) len.push(len[i - 1]! + Math.hypot(L[i]![0] - L[i - 1]![0], L[i]![1] - L[i - 1]![1]));
    const nn = L.map((_, i): P2 => {
      const a = L[Math.max(0, i - 1)]!, b = L[Math.min(n - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let x = (b[1] - a[1]) / l, y = -(b[0] - a[0]) / l;
      if (x * (L[i]![0] - o.inside[0]) + y * (L[i]![1] - o.inside[1]) < 0) { x = -x; y = -y; }
      return [x, y];
    });
    const place = (w: number, q: number, y: number): V3 => (o.axis === 'x' ? [w, y, q] : [q, y, w]);
    const arc = rolls === 1 ? [[0, 0.55], [1, 1]] as const : [[0, 0.25], [0.45, 0.82], [1, 1]] as const; // share of the roll reached, share of the outline's own normal
    const ends = arc.map(([t, k]) => ({ w: o.r * (1 - Math.sqrt(1 - t * t)) , s: t, k, t }));
    const secs: Array<{ w: number; inset: number; k: number; sg: number }> = rolls === 0 ? [{ w: lo, inset: o.r * 0.8, k: 0.5, sg: -1 }, { w: lo + W / 2, inset: 0, k: 1, sg: 1 }, { w: lo + W, inset: o.r * 0.8, k: 0.5, sg: 1 }] : [
      ...ends.map((e) => ({ w: lo + o.r * e.t, inset: o.r * 0.8 * (1 - Math.sqrt(1 - (1 - e.t) ** 2)), k: e.k, sg: -1 })),
      ...[...ends].reverse().map((e) => ({ w: lo + W - o.r * e.t, inset: o.r * 0.8 * (1 - Math.sqrt(1 - (1 - e.t) ** 2)), k: e.k, sg: 1 })),
    ];
    const at = (t: number): number => { const i = Math.min(n - 2, Math.floor(t)); return len[i]! + (len[i + 1]! - len[i]!) * (t - i); };
    this.h = [o.plain ? 9 : rolls === 0 ? 0 : W / 2 - o.r * 0.95, o.lines ? at(o.lines[0]) : -9, o.lines ? at(o.lines[1]) : -9];
    const pt = (i: number, j: number): V3 => { const s = secs[i]!; return place(s.w, L[j]![0] - nn[j]![0] * s.inset, L[j]![1] - nn[j]![1] * s.inset); };
    this.patch(secs.length, n, (i, j) => { const s = secs[i]!, side = Math.sqrt(Math.max(0, 1 - s.k * s.k)) * s.sg; return { p: pt(i, j), n: norm(place(side, nn[j]![0] * s.k, nn[j]![1] * s.k)), u: s.w - lo - W / 2, v: len[j]! }; });
    [0, secs.length - 1].forEach((i, e) => {
      if (o.caps && !o.caps[e]) return;
      const m = place(e ? 1 : -1, 0, 0), ids = L.map((_, j) => { const p = pt(i, j); return this.put(p, m, 9, len[j]!, this.f.c); });
      for (let j = 1; j + 1 < n; j++) this.wound(ids[0]!, ids[j]!, ids[j + 1]!);
    });
    this.h = [0, 0, 0];
  }

  /** Round bar through points, corners bent to radius `bend`: grab poles, rails, handles. Open ended. */
  tube(pts: readonly V3[], r: number, bend = 0.05, sides = 6, steps = 3): void {
    const path: V3[] = [pts[0]!];
    for (let i = 1; i + 1 < pts.length; i++) {
      const p = pts[i]!, a = sub(pts[i - 1]!, p), b = sub(pts[i + 1]!, p), k = Math.min(bend, Math.hypot(...a) * 0.49, Math.hypot(...b) * 0.49), A = add(p, norm(a), k), B = add(p, norm(b), k);
      for (let s = 0; s <= steps; s++) { const t = s / steps; path.push(add(add([A[0] * (1 - t) ** 2, A[1] * (1 - t) ** 2, A[2] * (1 - t) ** 2], p, 2 * t * (1 - t)), B, t * t)); }
    }
    path.push(pts[pts.length - 1]!);
    const dir = path.map((_, i) => norm(sub(path[Math.min(path.length - 1, i + 1)]!, path[Math.max(0, i - 1)]!)));
    // carried along without twist
    let e = norm(cross(dir[0]!, Math.abs(dir[0]![1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]));
    const frames = dir.map((d) => { e = norm(add(e, d, -dot(e, d))); return [e, cross(d, e)] as const; });
    let run = 0;
    const along = path.map((p, i) => (run += i ? Math.hypot(...sub(p, path[i - 1]!)) : 0));
    this.patch(path.length, sides + 1, (i, j) => { const a = ((j % sides) / sides) * Math.PI * 2, [x, y] = frames[i]!, m = norm(add([x[0] * Math.cos(a), x[1] * Math.cos(a), x[2] * Math.cos(a)], y, Math.sin(a))); return { p: add(path[i]!, m, r), n: m, u: (j / sides) * Math.PI * 2 * r, v: along[i]! }; });
  }
  /** Turned part about a vertical axis: (radius, y) from bottom to top. */
  lathe(x: number, z: number, pts: readonly P2[], sides = 10): void {
    this.patch(pts.length, sides + 1, (i, j) => {
      const a = ((j % sides) / sides) * Math.PI * 2, p = pts[i]!, A = pts[Math.max(0, i - 1)]!, B = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const nr = (B[1] - A[1]) / l, ny = -(B[0] - A[0]) / l;
      return { p: [x + p[0] * Math.cos(a), p[1], z + p[0] * Math.sin(a)], n: [Math.cos(a) * nr, ny, Math.sin(a) * nr], u: (j / sides) * Math.PI * 2 * p[0], v: p[1] };
    });
  }
  /** Flat rectangle about `c`, spanned by unit vectors `right` and `up` as its viewer sees them, uv in metres from the middle; `h` is the panel's half size. */
  panel(c: V3, right: V3, up: V3, w: number, h: number): void {
    const n = cross(right, up);
    this.h = [w / 2, h / 2, 0];
    this.patch(2, 2, (i, j) => { const a = (i - 0.5) * w, b = (j - 0.5) * h; return { p: add(add(c, right, a), up, b), n, u: a, v: b }; });
    this.h = [0, 0, 0];
  }
  /** Printed sign from the atlas; the height follows from the picture. */
  sign(c: V3, right: V3, up: V3, w: number, rect: Rect): void {
    const h = (w * rect[3]) / rect[2], n = cross(right, up), was = this.f;
    this.f = { k: KIND.sign, c: WHITE };
    this.patch(2, 2, (i, j) => ({ p: add(add(c, right, (i - 0.5) * w), up, (j - 0.5) * h), n, u: (rect[0] + 1 + i * (rect[2] - 2)) / SIGN_ATLAS.w, v: 1 - (rect[1] + 1 + (1 - j) * (rect[3] - 2)) / SIGN_ATLAS.h }));
    this.f = was;
  }
  override build(): THREE.BufferGeometry { const g = super.build(); g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.kinds, 4)); return g; }
}
