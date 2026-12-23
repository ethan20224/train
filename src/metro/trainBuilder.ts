// Geometry builder of the metro trains (pure three.js, no DOM). Train frame: +X = travel, +Y up (rail head 0), Z lateral.
import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];
export type Side = 1 | -1;
/** (z, y) or (x, y) polyline point. */
export type P2 = readonly [number, number];

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Default colour; a builder with a current material takes that material's colour instead. */
export const WHITE: RGB = [1, 1, 1];

export interface BuilderOpts { color?: boolean; slide?: boolean; /** Metre-scaled UVs, u along the train (timber grain). */ uv?: boolean }

/** Rounded rectangle on a car side: x and y ranges, corner radius. */
export interface Pane { x0: number; x1: number; y0: number; y1: number; r: number; /** Pieces of the upright edges: 1 on a flat side, 3 (default) follow a curved one. */ v?: number }
const ARC = 4; // segments per rounded corner (even)
/** Points round a pane (counter-clockwise in (x, y)); every pane gives the same count, so two loops can be bridged. */
function paneLoop(p: Pane): P2[] {
  const vertical = p.v ?? 3;
  const out: P2[] = [];
  const arc = (cx: number, cy: number, a0: number): void => { for (let i = 0; i <= ARC; i++) { const a = a0 + (i / ARC) * (Math.PI / 2); out.push([cx + p.r * Math.cos(a), cy + p.r * Math.sin(a)]); } };
  arc(p.x1 - p.r, p.y0 + p.r, -Math.PI / 2);
  for (let i = 1; i < vertical; i++) out.push([p.x1, p.y0 + p.r + ((p.y1 - p.y0 - 2 * p.r) * i) / vertical]);
  arc(p.x1 - p.r, p.y1 - p.r, 0);
  arc(p.x0 + p.r, p.y1 - p.r, Math.PI / 2);
  for (let i = 1; i < vertical; i++) out.push([p.x0, p.y1 - p.r - ((p.y1 - p.y0 - 2 * p.r) * i) / vertical]);
  arc(p.x0 + p.r, p.y0 + p.r, Math.PI);
  return out;
}
/** The loop of `p` pushed out to the plain rectangle `o`: straight edges move square to themselves, the middle of each arc to the corner. */
function outerLoop(p: Pane, o: { x0: number; x1: number; y0: number; y1: number }): P2[] {
  const xa = p.x0 + p.r, xb = p.x1 - p.r, ya = p.y0 + p.r, yb = p.y1 - p.r;
  return paneLoop(p).map(([x, y]) => {
    const dx = x > xb ? x - xb : x < xa ? x - xa : 0, dy = y > yb ? y - yb : y < ya ? y - ya : 0;
    if (Math.abs(dx) < 1e-9) return [x, dy > 0 ? o.y1 : o.y0];
    if (Math.abs(dy) < 1e-9) return [dx > 0 ? o.x1 : o.x0, y];
    const a = Math.atan2(Math.abs(dy), Math.abs(dx)) / (Math.PI / 4), cx = dx > 0 ? xb : xa, cy = dy > 0 ? yb : ya;
    const X = dx > 0 ? o.x1 : o.x0, Y = dy > 0 ? o.y1 : o.y0;
    return a <= 1 ? [X, cy + (Y - cy) * a] : [cx + (X - cx) * (2 - a), Y];
  });
}

export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; slide: number[] = []; uv: number[] = []; idx: number[] = [];
  /** `hw(y)`: outer half-width of the body this geometry belongs to. */
  constructor(protected readonly hw: (y: number) => number, protected readonly opts: BuilderOpts = {}) {}

  get triangles(): number { return this.idx.length / 3; }

  protected vtx(p: V3, n: V3, c: RGB, s: number, flat: V3): number {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    if (this.opts.color) this.col.push(c[0], c[1], c[2]);
    if (this.opts.slide) this.slide.push(s);
    if (this.opts.uv) {
      const across = Math.abs(flat[1]) > 0.7 ? p[2] : p[1];
      if (Math.abs(flat[0]) > 0.7) this.uv.push(p[2] / 2.4, p[1] / 1.12); else this.uv.push(p[0] / 2.4, across / 1.12);
    }
    return i;
  }
  /** Quad a,b,c,d. Winding is corrected so the face normal points along `hint` (default: the mean of the smooth normals `n`). */
  quad(p: readonly [V3, V3, V3, V3], hint: V3 | null, c: RGB | readonly [RGB, RGB, RGB, RGB] = WHITE, s = 0, n?: readonly [V3, V3, V3, V3]): void {
    let g = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    if (Math.hypot(...g) < 1e-12) g = cross(sub(p[2], p[0]), sub(p[3], p[0]));
    if (Math.hypot(...g) < 1e-12) return;
    const h: V3 = hint ?? [n![0][0] + n![1][0] + n![2][0] + n![3][0], n![0][1] + n![1][1] + n![2][1] + n![3][1], n![0][2] + n![1][2] + n![2][2] + n![3][2]];
    const flip = dot(g, h) < 0;
    const order = flip ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const fn = norm(flip ? [-g[0], -g[1], -g[2]] : g);
    const each = typeof c[0] === 'number' ? null : (c as readonly RGB[]);
    const ids = order.map((k) => this.vtx(p[k]!, n ? n[k]! : fn, each ? each[k]! : (c as RGB), s, fn));
    this.tri(ids[0]!, ids[1]!, ids[2]!); this.tri(ids[0]!, ids[2]!, ids[3]!);
  }
  /** A triangle of three stored vertices; slivers with no area (fan centres, pinched ends) are not worth drawing. */
  protected tri(a: number, b: number, c: number): void {
    const at = (i: number): V3 => [this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!], A = at(a);
    if (Math.hypot(...cross(sub(at(b), A), sub(at(c), A))) > 1e-9) this.idx.push(a, b, c);
  }
  /** Axis-aligned box, all faces outward. Bounds in any order. */
  box(xa: number, xb: number, ya: number, yb: number, za: number, zb: number, c: RGB = WHITE, s = 0): void {
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), y0 = Math.min(ya, yb), y1 = Math.max(ya, yb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
    this.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], c, s);
    this.quad([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0], c, s);
    this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], c, s);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], c, s);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], c, s);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], c, s);
  }
  /** Outward normal of the body side at height y. */
  sideNormal(y: number, side: Side): V3 { const e = 0.004; return norm([0, -(this.hw(y + e) - this.hw(y - e)) / (2 * e), side]); }
  protected sideP(x: number, y: number, side: Side, off: number): V3 { return [x, y, side * (this.hw(y) + off)]; }

  /** Panel following the body side: outer face at |z| = hw(y) + zOff, `thick` inboard; `ny` steps up a curved side. */
  slab(x0: number, x1: number, y0: number, y1: number, side: Side, zOff: number, thick: number, c: RGB = WHITE, s = 0, ny = 1): void {
    const y = (i: number): number => y0 + ((y1 - y0) * i) / ny, o = (x: number, yy: number, d: number): V3 => this.sideP(x, yy, side, zOff - d);
    for (let i = 0; i < ny; i++) {
      const a = y(i), b = y(i + 1), na = this.sideNormal(a, side), nb = this.sideNormal(b, side);
      this.quad([o(x0, a, 0), o(x1, a, 0), o(x1, b, 0), o(x0, b, 0)], null, c, s, ny > 1 ? [na, na, nb, nb] : [this.sideNormal((a + b) / 2, side), this.sideNormal((a + b) / 2, side), this.sideNormal((a + b) / 2, side), this.sideNormal((a + b) / 2, side)]);
      const m = this.sideNormal((a + b) / 2, side), inn: V3 = [-m[0], -m[1], -m[2]];
      this.quad([o(x0, a, thick), o(x1, a, thick), o(x1, b, thick), o(x0, b, thick)], inn, c, s);
      this.quad([o(x0, a, 0), o(x0, b, 0), o(x0, b, thick), o(x0, a, thick)], [-1, 0, 0], c, s);
      this.quad([o(x1, a, 0), o(x1, b, 0), o(x1, b, thick), o(x1, a, thick)], [1, 0, 0], c, s);
    }
    this.quad([o(x0, y0, 0), o(x1, y0, 0), o(x1, y0, thick), o(x0, y0, thick)], [0, -1, 0], c, s);
    this.quad([o(x0, y1, 0), o(x1, y1, 0), o(x1, y1, thick), o(x0, y1, thick)], [0, 1, 0], c, s);
  }
  /** One face of the car side seen from inside, `off` from the skin (negative = inboard). */
  face(x0: number, x1: number, y0: number, y1: number, side: Side, off: number, c: RGB = WHITE, s = 0): void {
    const m = this.sideNormal((y0 + y1) / 2, side);
    this.quad([this.sideP(x0, y0, side, off), this.sideP(x1, y0, side, off), this.sideP(x1, y1, side, off), this.sideP(x0, y1, side, off)], [-m[0], -m[1], -m[2]], c, s);
  }
  /** Slim moulding along the outside of the body, `proud` of the skin: face, top and underside. */
  bead(x0: number, x1: number, y0: number, y1: number, side: Side, proud: number, c: RGB): void {
    const m = this.sideNormal((y0 + y1) / 2, side), P = (x: number, y: number, o: number): V3 => this.sideP(x, y, side, o);
    this.quad([P(x0, y0, proud), P(x1, y0, proud), P(x1, y1, proud), P(x0, y1, proud)], m, c);
    for (const [y, up] of [[y0, -1], [y1, 1]] as const) this.quad([P(x0, y, 0), P(x1, y, 0), P(x1, y, proud), P(x0, y, proud)], [0, up, 0], c);
  }
  /** Board on the inside of the wall at `off`: its face and its two long edges. */
  plank(x0: number, x1: number, y0: number, y1: number, side: Side, off: number, thick: number, c: RGB = WHITE): void {
    this.face(x0, x1, y0, y1, side, off - thick, c);
    for (const [y, up] of [[y0, -1], [y1, 1]] as const) { const n = norm([0, up * 0.35, -side]); this.quad([this.sideP(x0, y, side, off), this.sideP(x1, y, side, off), this.sideP(x1, y, side, off - thick), this.sideP(x0, y, side, off - thick)], [0, up, 0], c, 0, [n, n, n, n]); } // eased edge
  }
  /** Outer skin of a side panel [x0..x1] x [y0..y1] with a rounded window cut out, its reveal `depth` deep, and the panel's inner face (built into `lining`).
   *  `lips`: how far the reveal runs on past the skin and past the lining, to meet the trim ring outside and the casing inside. */
  windowPanel(o: { x0: number; x1: number; y0: number; y1: number }, w: Pane, side: Side, depth: number, c: RGB, lining: Builder, lips: readonly [number, number] = [0, 0]): void {
    const L = paneLoop(w), O = outerLoop(w, o), n = L.length, cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = L[i]!, b = L[j]!, A = O[i]!, B = O[j]!;
      for (const [off, to, sg] of [[0, this, 1], [-depth, lining, -1]] as const) {
        const nn = (y: number): V3 => { const q = this.sideNormal(y, side); return [q[0] * sg, q[1] * sg, q[2] * sg]; };
        to.quad([this.sideP(A[0], A[1], side, off), this.sideP(B[0], B[1], side, off), this.sideP(b[0], b[1], side, off), this.sideP(a[0], a[1], side, off)], null, to === this ? c : WHITE, 0, [nn(A[1]), nn(B[1]), nn(b[1]), nn(a[1])]);
      }
      const f = lips[0], g = -depth - lips[1];
      this.quad([this.sideP(a[0], a[1], side, f), this.sideP(b[0], b[1], side, f), this.sideP(b[0], b[1], side, g), this.sideP(a[0], a[1], side, g)], [cx - (a[0] + b[0]) / 2, cy - (a[1] + b[1]) / 2, 0], c);
    }
  }
  /** Raised trim ring round a pane: `w` wide outward, `proud` of the skin; the panel's reveal closes its inner edge. */
  windowRing(p: Pane, side: Side, w: number, proud: number, c: RGB): void {
    const I = paneLoop(p), O = paneLoop({ x0: p.x0 - w, x1: p.x1 + w, y0: p.y0 - w, y1: p.y1 + w, r: p.r + w, v: p.v }), n = I.length;
    const cx = (p.x0 + p.x1) / 2, cy = (p.y0 + p.y1) / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = I[i]!, b = I[j]!, A = O[i]!, B = O[j]!, m = this.sideNormal((a[1] + b[1]) / 2, side), out: V3 = [(A[0] + B[0]) / 2 - cx, (A[1] + B[1]) / 2 - cy, 0];
      this.quad([this.sideP(A[0], A[1], side, proud), this.sideP(B[0], B[1], side, proud), this.sideP(b[0], b[1], side, proud), this.sideP(a[0], a[1], side, proud)], m, c);
      this.quad([this.sideP(A[0], A[1], side, proud), this.sideP(B[0], B[1], side, proud), this.sideP(B[0], B[1], side, -0.002), this.sideP(A[0], A[1], side, -0.002)], out, c);
    }
  }
  /** Moulding round a window on the inside of the wall: `w` wide, its inner edge `proud` of the lining at `depth`, where the panel's reveal closes it. */
  windowCasing(p: Pane, side: Side, depth: number, w: number, proud: number): void {
    const I = paneLoop(p), O = paneLoop({ x0: p.x0 - w, x1: p.x1 + w, y0: p.y0 - w, y1: p.y1 + w, r: p.r + w, v: p.v }), n = I.length, f = -depth - proud;
    const cx = (p.x0 + p.x1) / 2, cy = (p.y0 + p.y1) / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = I[i]!, b = I[j]!, A = O[i]!, B = O[j]!, m = this.sideNormal((a[1] + b[1]) / 2, side);
      // eased face: the outer edge leans back to the wall
      const lean = (q: P2): V3 => { const l = Math.hypot(q[0] - cx, q[1] - cy) || 1; return norm([(0.55 * (q[0] - cx)) / l - m[0], (0.55 * (q[1] - cy)) / l - m[1], -m[2]]); }, inn: V3 = [-m[0], -m[1], -m[2]];
      this.quad([this.sideP(A[0], A[1], side, -depth), this.sideP(B[0], B[1], side, -depth), this.sideP(b[0], b[1], side, f), this.sideP(a[0], a[1], side, f)], null, WHITE, 0, [lean(A), lean(B), inn, inn]);
    }
  }
  /** Vertical round post (no caps). */
  pole(x: number, z: number, y0: number, y1: number, r: number, sides = 8, c: RGB = WHITE): void {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const n0: V3 = [Math.cos(a0), 0, Math.sin(a0)], n1: V3 = [Math.cos(a1), 0, Math.sin(a1)];
      const P = (n: V3, y: number): V3 => [x + n[0] * r, y, z + n[2] * r];
      this.quad([P(n0, y0), P(n1, y0), P(n1, y1), P(n0, y1)], null, c, 0, [n0, n1, n1, n0]);
    }
  }
  /** Cylinder along X (rails, conduits) with no caps. */
  bar(x0: number, x1: number, y: number, z: number, r: number, sides = 8, c: RGB = WHITE): void {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const n0: V3 = [0, Math.cos(a0), Math.sin(a0)], n1: V3 = [0, Math.cos(a1), Math.sin(a1)];
      const P = (x: number, n: V3): V3 => [x, y + n[1] * r, z + n[2] * r];
      this.quad([P(x0, n0), P(x1, n0), P(x1, n1), P(x0, n1)], null, c, 0, [n0, n0, n1, n1]);
    }
  }
  /** Wheel / axle: cylinder along Z at (x, y), radius r, from z0 to z1 (with end caps). */
  wheel(x: number, y: number, z0: number, z1: number, r: number, sides = 14, c: RGB = WHITE): void {
    const a = Math.min(z0, z1), b = Math.max(z0, z1);
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (t: number, z: number): V3 => [x + Math.cos(t) * r, y + Math.sin(t) * r, z];
      this.quad([p(a0, a), p(a1, a), p(a1, b), p(a0, b)], [Math.cos(am), Math.sin(am), 0], c);
      this.quad([[x, y, b], p(a0, b), p(a1, b), p(a1, b)], [0, 0, 1], c);
      this.quad([[x, y, a], p(a1, a), p(a0, a), p(a0, a)], [0, 0, -1], c);
    }
  }
  /** Extrude an open (z, y) polyline along X with smooth normals on the left of travel (`flip`: on the right). */
  extrude(profile: readonly P2[], x0: number, x1: number, flip = false, c: RGB = WHITE): void {
    const nrm = profile.map((_p, i) => {
      const a = profile[Math.max(0, i - 1)]!, b = profile[Math.min(profile.length - 1, i + 1)]!;
      const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1, s = flip ? -1 : 1;
      return [0, (s * -dz) / l, (s * dy) / l] as V3;
    });
    for (let i = 0; i < profile.length - 1; i++) {
      const a = profile[i]!, b = profile[i + 1]!;
      this.quad([[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], null, c, 0, [nrm[i]!, nrm[i]!, nrm[i + 1]!, nrm[i + 1]!]);
    }
  }
  /** Closed convex outline extruded with smooth normals and end caps: along X from (z, y) points, or along Z from (x, y) points. */
  solid(pts: readonly P2[], a0: number, a1: number, c: RGB = WHITE, axis: 'x' | 'z' = 'x'): void {
    const n = pts.length, cu = pts.reduce((s, p) => s + p[0], 0) / n, cv = pts.reduce((s, p) => s + p[1], 0) / n;
    const at = (p: P2, w: number): V3 => (axis === 'x' ? [w, p[1], p[0]] : [p[0], p[1], w]);
    const dir = (u: number, v: number): V3 => (axis === 'x' ? [0, v, u] : [u, v, 0]);
    const en = pts.map((p, i) => { const q = pts[(i + 1) % n]!; let u = q[1] - p[1], v = -(q[0] - p[0]); const l = Math.hypot(u, v) || 1; if (u * ((p[0] + q[0]) / 2 - cu) + v * ((p[1] + q[1]) / 2 - cv) < 0) { u = -u; v = -v; } return [u / l, v / l] as const; });
    const vn = (e: number, i: number): V3 => { const a = en[e]!, b = en[i === e ? (e + n - 1) % n : (e + 1) % n]!; return a[0] * b[0] + a[1] * b[1] > 0.6 ? norm(dir(a[0] + b[0], a[1] + b[1])) : dir(a[0], a[1]); };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = pts[i]!, q = pts[j]!, np = vn(i, i), nq = vn(i, j);
      this.quad([at(p, a0), at(p, a1), at(q, a1), at(q, a0)], null, c, 0, [np, np, nq, nq]);
      for (const [w, s] of [[Math.min(a0, a1), -1], [Math.max(a0, a1), 1]] as const) this.quad([at([cu, cv], w), at(p, w), at(q, w), at(q, w)], axis === 'x' ? [s, 0, 0] : [0, 0, s], c);
    }
  }
  /**
   * Parametric surface over [u0, u1] x [v0, v1]; `off` moves it along its normals. They come by differences, turned to the side of `out(p)`,
   * or from `normal` where (u, v) is a skewed cut of a smooth surface.
   */
  surf(fn: (u: number, v: number) => V3, u0: number, u1: number, v0: number, v1: number, nu: number, nv: number, out: (p: V3) => V3, c: RGB = WHITE, off = 0, back = false, normal?: (u: number, v: number) => V3): void {
    const e = 2e-3, P: V3[][] = [], N: V3[][] = [];
    for (let i = 0; i <= nu; i++) {
      P.push([]); N.push([]);
      for (let j = 0; j <= nv; j++) {
        const u = u0 + ((u1 - u0) * i) / nu, v = v0 + ((v1 - v0) * j) / nv, p = fn(u, v), o = out(p);
        let m = normal ? normal(u, v) : cross(sub(fn(u + e, v), fn(u - e, v)), sub(fn(u, v + e), fn(u, v - e)));
        m = Math.hypot(...m) < 1e-14 ? norm(o) : norm(m);
        if (!normal && dot(m, o) < 0) m = [-m[0], -m[1], -m[2]];
        P[i]!.push([p[0] + m[0] * off, p[1] + m[1] * off, p[2] + m[2] * off]);
        N[i]!.push(back ? [-m[0], -m[1], -m[2]] : m);
      }
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.quad([P[i]![j]!, P[i + 1]![j]!, P[i + 1]![j + 1]!, P[i]![j + 1]!], null, c, 0, [N[i]![j]!, N[i + 1]![j]!, N[i + 1]![j + 1]!, N[i]![j + 1]!]);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.opts.color) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.opts.slide) g.setAttribute('aSlide', new THREE.Float32BufferAttribute(this.slide, 1));
    if (this.opts.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
