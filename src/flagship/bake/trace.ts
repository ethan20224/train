/**
 * Ray tracing core of the pure-TypeScript interior light baker (no DOM, no three.js): a binned-SAH BVH over a triangle
 * soup and closest-hit / any-hit queries. Everything lives in flat typed arrays (over SharedArrayBuffers when the caller
 * allocates them so), so worker threads share one scene.
 */

/** Triangle flags. */
export const TRI = {
  /** Lit and hit from both sides (foliage, fabric cards). */
  doubleSided: 1,
  /** Never blocks light (a lamp's own shade); still seen by reflection rays. */
  noShadow: 2,
  /** A cut-out card: about half of it is holes. */
  cutout: 4,
} as const;

export interface TraceScene {
  /** Per triangle: v0, e1 = v1 - v0, e2 = v2 - v0. */
  tri: Float32Array;
  /** Unit geometric normal per triangle (front side). */
  nor: Float32Array;
  /** Material index and TRI flags per triangle. */
  mat: Uint8Array;
  flags: Uint8Array;
  /** BVH: per inner node both children's boxes (min xyz, max xyz) x 2. */
  box: Float32Array;
  /** BVH: per inner node both children: >= 0 inner node, < 0 leaf ~(first << 3 | count). */
  ref: Int32Array;
  count: number;
}

export type Alloc = (bytes: number) => ArrayBufferLike;
const plain: Alloc = (n) => new ArrayBuffer(n);

const LEAF = 4;
const BINS = 14;

/** Build the scene from raw triangle vertices (9 floats each); triangles are reordered into BVH leaf order. */
export function buildScene(verts: Float32Array, mat: Uint8Array, flags: Uint8Array, alloc: Alloc = plain): TraceScene {
  const n = verts.length / 9;
  const order = new Uint32Array(n);
  const cen = new Float32Array(n * 3);
  const lo = new Float32Array(n * 3);
  const hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    order[i] = i;
    for (let a = 0; a < 3; a++) {
      const p = verts[i * 9 + a]!;
      const q = verts[i * 9 + 3 + a]!;
      const r = verts[i * 9 + 6 + a]!;
      lo[i * 3 + a] = Math.min(p, q, r);
      hi[i * 3 + a] = Math.max(p, q, r);
      cen[i * 3 + a] = (p + q + r) / 3;
    }
  }
  const box = new Float32Array(alloc(Math.max(1, n) * 12 * 4));
  const ref = new Int32Array(alloc(Math.max(1, n) * 2 * 4));
  let nodes = 0;
  const bLo = new Float64Array(BINS * 3);
  const bHi = new Float64Array(BINS * 3);
  const bN = new Uint32Array(BINS);
  const rA = new Float64Array(BINS);
  const area = (x: number, y: number, z: number): number => x * y + y * z + z * x;
  const bounds = (a: number, b: number, out: Float64Array): void => {
    out.fill(Infinity, 0, 3);
    out.fill(-Infinity, 3, 6);
    for (let i = a; i < b; i++) {
      const t = order[i]! * 3;
      for (let k = 0; k < 3; k++) {
        if (lo[t + k]! < out[k]!) out[k] = lo[t + k]!;
        if (hi[t + k]! > out[k + 3]!) out[k + 3] = hi[t + k]!;
      }
    }
  };
  /** Partition [a, b); returns the split index. */
  const split = (a: number, b: number): number => {
    let c0 = Infinity, c1 = Infinity, c2 = Infinity, d0 = -Infinity, d1 = -Infinity, d2 = -Infinity;
    for (let i = a; i < b; i++) {
      const t = order[i]! * 3;
      c0 = Math.min(c0, cen[t]!); d0 = Math.max(d0, cen[t]!);
      c1 = Math.min(c1, cen[t + 1]!); d1 = Math.max(d1, cen[t + 1]!);
      c2 = Math.min(c2, cen[t + 2]!); d2 = Math.max(d2, cen[t + 2]!);
    }
    const cl = [c0, c1, c2];
    const ch = [d0, d1, d2];
    let best = Infinity;
    let axis = -1;
    let at = 0;
    for (let x = 0; x < 3; x++) {
      const w = ch[x]! - cl[x]!;
      if (w < 1e-7) continue;
      bLo.fill(Infinity);
      bHi.fill(-Infinity);
      bN.fill(0);
      const k = BINS / w;
      for (let i = a; i < b; i++) {
        const t = order[i]! * 3;
        const q = Math.min(BINS - 1, Math.floor((cen[t + x]! - cl[x]!) * k));
        bN[q]!++;
        for (let y = 0; y < 3; y++) {
          if (lo[t + y]! < bLo[q * 3 + y]!) bLo[q * 3 + y] = lo[t + y]!;
          if (hi[t + y]! > bHi[q * 3 + y]!) bHi[q * 3 + y] = hi[t + y]!;
        }
      }
      let l0 = Infinity, l1 = Infinity, l2 = Infinity, h0 = -Infinity, h1 = -Infinity, h2 = -Infinity, m = 0;
      for (let q = BINS - 1; q > 0; q--) {
        l0 = Math.min(l0, bLo[q * 3]!); h0 = Math.max(h0, bHi[q * 3]!);
        l1 = Math.min(l1, bLo[q * 3 + 1]!); h1 = Math.max(h1, bHi[q * 3 + 1]!);
        l2 = Math.min(l2, bLo[q * 3 + 2]!); h2 = Math.max(h2, bHi[q * 3 + 2]!);
        m += bN[q]!;
        rA[q] = m ? m * area(h0 - l0, h1 - l1, h2 - l2) : Infinity;
      }
      l0 = l1 = l2 = Infinity;
      h0 = h1 = h2 = -Infinity;
      m = 0;
      for (let q = 0; q < BINS - 1; q++) {
        l0 = Math.min(l0, bLo[q * 3]!); h0 = Math.max(h0, bHi[q * 3]!);
        l1 = Math.min(l1, bLo[q * 3 + 1]!); h1 = Math.max(h1, bHi[q * 3 + 1]!);
        l2 = Math.min(l2, bLo[q * 3 + 2]!); h2 = Math.max(h2, bHi[q * 3 + 2]!);
        m += bN[q]!;
        if (!m || m === b - a) continue;
        const cost = m * area(h0 - l0, h1 - l1, h2 - l2) + rA[q + 1]!;
        if (cost < best) {
          best = cost;
          axis = x;
          at = q + 1;
        }
      }
    }
    if (axis < 0) return (a + b) >> 1;
    const k = BINS / (ch[axis]! - cl[axis]!);
    let m = a;
    for (let i = a; i < b; i++) {
      const t = order[i]!;
      if (Math.min(BINS - 1, Math.floor((cen[t * 3 + axis]! - cl[axis]!) * k)) < at) {
        order[i] = order[m]!;
        order[m++] = t;
      }
    }
    return m === a || m === b ? (a + b) >> 1 : m;
  };
  const tmp = new Float64Array(6);
  const child = (node: number, side: number, a: number, b: number): void => {
    bounds(a, b, tmp);
    for (let k = 0; k < 6; k++) box[node * 12 + side * 6 + k] = tmp[k]! + (k < 3 ? -1e-5 : 1e-5);
    if (b - a <= LEAF) {
      ref[node * 2 + side] = ~((a << 3) | (b - a));
      return;
    }
    const id = nodes++;
    ref[node * 2 + side] = id;
    const m = split(a, b);
    child(id, 0, a, m);
    child(id, 1, m, b);
  };
  nodes = 1;
  if (n > 1) {
    const m = split(0, n);
    child(0, 0, 0, m);
    child(0, 1, m, n);
  } else {
    child(0, 0, 0, n);
    box.fill(Infinity, 6, 9);
    box.fill(-Infinity, 9, 12);
    ref[1] = ~0;
  }
  const tri = new Float32Array(alloc(Math.max(1, n) * 36));
  const nor = new Float32Array(alloc(Math.max(1, n) * 12));
  const m2 = new Uint8Array(alloc(Math.max(1, n)));
  const f2 = new Uint8Array(alloc(Math.max(1, n)));
  for (let i = 0; i < n; i++) {
    const s = order[i]! * 9;
    const o = i * 9;
    for (let a = 0; a < 3; a++) {
      tri[o + a] = verts[s + a]!;
      tri[o + 3 + a] = verts[s + 3 + a]! - verts[s + a]!;
      tri[o + 6 + a] = verts[s + 6 + a]! - verts[s + a]!;
    }
    const nx = tri[o + 4]! * tri[o + 8]! - tri[o + 5]! * tri[o + 7]!;
    const ny = tri[o + 5]! * tri[o + 6]! - tri[o + 3]! * tri[o + 8]!;
    const nz = tri[o + 3]! * tri[o + 7]! - tri[o + 4]! * tri[o + 6]!;
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l;
    nor[i * 3 + 1] = ny / l;
    nor[i * 3 + 2] = nz / l;
    m2[i] = mat[order[i]!]!;
    f2[i] = flags[order[i]!]!;
  }
  return { tri, nor, mat: m2, flags: f2, box, ref, count: n };
}

/** xorshift32: small, fast, deterministic per seed. */
export class Rng {
  private s = 1;
  seed(n: number): void {
    let x = Math.imul(n + 0x9e3779b9, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 15), 0xc2b2ae35);
    this.s = (x ^ (x >>> 13)) | 1;
  }
  next(): number {
    let x = this.s;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x;
    return (x >>> 0) / 4294967296;
  }
}

/** Ray queries against one scene. One instance per thread (it owns the traversal stack and the hit record). */
export class Tracer {
  t = 0;
  id = -1;
  private readonly stack = new Int32Array(96);
  private cut = 0x2f6e2b1;
  constructor(private readonly s: TraceScene) {}

  /** Closest hit within (1e-5, tMax): sets `t` / `id`, returns whether anything was hit. */
  closest(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax: number): boolean {
    return this.walk(ox, oy, oz, dx, dy, dz, tMax, false);
  }
  /** Is anything that blocks light within (1e-5, tMax)? */
  occluded(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax: number): boolean {
    return this.walk(ox, oy, oz, dx, dy, dz, tMax, true);
  }

  private walk(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tMax: number, any: boolean): boolean {
    const { tri, box, ref, flags } = this.s;
    const stack = this.stack;
    const ix = 1 / (dx === 0 ? 1e-12 : dx);
    const iy = 1 / (dy === 0 ? 1e-12 : dy);
    const iz = 1 / (dz === 0 ? 1e-12 : dz);
    // near / far slab offsets by direction sign
    const nx = ix < 0 ? 3 : 0, ny = iy < 0 ? 4 : 1, nz = iz < 0 ? 5 : 2;
    const fx = 3 - nx, fy = 5 - ny, fz = 7 - nz;
    let best = tMax;
    let hit = -1;
    let sp = 0;
    let node = 0;
    for (;;) {
      if (node >= 0) {
        const o = node * 12;
        let a0 = (box[o + nx]! - ox) * ix;
        let a1 = (box[o + fx]! - ox) * ix;
        let y0 = (box[o + ny]! - oy) * iy;
        let y1 = (box[o + fy]! - oy) * iy;
        if (y0 > a0) a0 = y0;
        if (y1 < a1) a1 = y1;
        y0 = (box[o + nz]! - oz) * iz;
        y1 = (box[o + fz]! - oz) * iz;
        if (y0 > a0) a0 = y0;
        if (y1 < a1) a1 = y1;
        const hitA = a1 >= a0 && a1 > 0 && a0 < best;
        const p = o + 6;
        let b0 = (box[p + nx]! - ox) * ix;
        let b1 = (box[p + fx]! - ox) * ix;
        y0 = (box[p + ny]! - oy) * iy;
        y1 = (box[p + fy]! - oy) * iy;
        if (y0 > b0) b0 = y0;
        if (y1 < b1) b1 = y1;
        y0 = (box[p + nz]! - oz) * iz;
        y1 = (box[p + fz]! - oz) * iz;
        if (y0 > b0) b0 = y0;
        if (y1 < b1) b1 = y1;
        const hitB = b1 >= b0 && b1 > 0 && b0 < best;
        const ra = ref[node * 2]!;
        const rb = ref[node * 2 + 1]!;
        if (hitA) {
          if (hitB) {
            if (a0 <= b0) {
              stack[sp++] = rb;
              node = ra;
            } else {
              stack[sp++] = ra;
              node = rb;
            }
          } else node = ra;
          continue;
        }
        if (hitB) {
          node = rb;
          continue;
        }
      } else {
        const leaf = ~node;
        const first = leaf >> 3;
        const end = first + (leaf & 7);
        for (let i = first; i < end; i++) {
          const q = i * 9;
          const ux = tri[q + 3]!, uy = tri[q + 4]!, uz = tri[q + 5]!;
          const vx = tri[q + 6]!, vy = tri[q + 7]!, vz = tri[q + 8]!;
          const px = dy * vz - dz * vy;
          const py = dz * vx - dx * vz;
          const pz = dx * vy - dy * vx;
          const det = ux * px + uy * py + uz * pz;
          if (det > -1e-14 && det < 1e-14) continue;
          const f = 1 / det;
          const sx = ox - tri[q]!, sy = oy - tri[q + 1]!, sz = oz - tri[q + 2]!;
          const u = f * (sx * px + sy * py + sz * pz);
          if (u < -1e-6 || u > 1.000001) continue;
          const qx = sy * uz - sz * uy;
          const qy = sz * ux - sx * uz;
          const qz = sx * uy - sy * ux;
          const v = f * (dx * qx + dy * qy + dz * qz);
          if (v < -1e-6 || u + v > 1.000001) continue;
          const t = f * (vx * qx + vy * qy + vz * qz);
          if (t <= 1e-5 || t >= best) continue;
          const fl = flags[i]!;
          if (fl) {
            if (any && fl & 2) continue;
            if (fl & 4) {
              // a card's holes: pass half the rays
              let c = this.cut;
              c ^= c << 13;
              c ^= c >>> 17;
              c ^= c << 5;
              this.cut = c;
              if (c & 64) continue;
            }
          }
          if (any) return true;
          best = t;
          hit = i;
        }
      }
      if (sp === 0) break;
      node = stack[--sp]!;
    }
    this.t = best;
    this.id = hit;
    return hit >= 0;
  }
}
