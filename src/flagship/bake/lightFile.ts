/**
 * The baked-light file of one train section: a JSON header and byte streams, deflated. Pure TypeScript: the baker
 * (node) encodes, a worker in the page decodes.
 *
 * Irradiance is stored as log2 luminance (12 bits) and two chroma bytes, the dominant light direction as two
 * octahedral bytes and an anisotropy byte. Every stream is delta-coded and split into byte planes, which deflates well.
 */
export interface LightHeader {
  v: 1;
  id: string;
  /** Hash of the baked meshes (names, bake tags, positions): `geometryHash`. */
  hash: string;
  width: number;
  height: number;
  /** In file order. `n`: vertices, or instances for an InstancedMesh. */
  meshes: { name: string; kind: 'lightmap' | 'vertex'; n: number }[];
  probe: { p: [number, number, number]; width: number; height: number; mean: number };
}
export interface LightData {
  header: LightHeader;
  /** Lightmap irradiance (RGB9E5) and direction (RGBA8: xyz, anisotropy). */
  map: Uint32Array;
  dir: Uint8Array;
  /** Reflection probe radiance, equirectangular, RGBA half floats. */
  probe: Uint16Array;
  /** Per mesh: lightmap UVs (2 x uint16, normalised), or irradiance (4 x uint16: sqrt(E / 64) rgb, unused) + direction (4 x int8). */
  uv: (Uint16Array | null)[];
  irr: (Uint16Array | null)[];
  vdir: (Int8Array | null)[];
}

const LOG_MIN = -8;
const LOG_STEP = 256; // steps per stop, 16 stops in 12 bits
/** Vertex irradiance range (sqrt-encoded). */
export const VERTEX_RANGE = 64;

// ------------------------------------------------------------------------------------------------ colour packing
const enc = (r: number, g: number, b: number): [number, number, number] => {
  const s = r + g + b;
  if (s < 0.004) return [0, 85, 85];
  const l = Math.max(1, Math.min(4095, Math.round((Math.log2(s) - LOG_MIN) * LOG_STEP)));
  return [l, Math.round((r / s) * 255), Math.round((b / s) * 255)];
};
let logLut: Float32Array | null = null;
const lut = (): Float32Array => {
  if (!logLut) {
    logLut = new Float32Array(4096);
    for (let i = 1; i < 4096; i++) logLut[i] = 2 ** (i / LOG_STEP + LOG_MIN);
  }
  return logLut;
};
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
/** Shared-exponent RGB9E5, as WebGL2's UNSIGNED_INT_5_9_9_9_REV. */
export function packRgb9e5(r: number, g: number, b: number): number {
  const m = Math.min(65408, Math.max(r, g, b));
  if (m < 1e-6) return 0;
  f32[0] = m;
  let e = Math.max(-16, ((u32[0]! >>> 23) & 255) - 127) + 16;
  let d = 2 ** (e - 24);
  if (Math.round(m / d) === 512) {
    d *= 2;
    e++;
  }
  const q = (v: number): number => Math.min(511, Math.round(Math.max(0, v) / d));
  return ((e << 27) | (q(b) << 18) | (q(g) << 9) | q(r)) >>> 0;
}
function halfOf(v: number): number {
  if (v <= 6e-8) return 0;
  f32[0] = Math.min(65504, v);
  const x = u32[0]!;
  const e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return Math.round(v / 2 ** -24);
  return (e << 10) | ((x >>> 13) & 1023);
}
/** Unit vector -> two octahedral bytes. */
function octEncode(x: number, y: number, z: number): [number, number] {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / s, v = z / s;
  if (y < 0) {
    const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1);
    v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
    u = a;
  }
  return [Math.round((u * 0.5 + 0.5) * 254), Math.round((v * 0.5 + 0.5) * 254)];
}
function octDecode(a: number, b: number, out: Float32Array): void {
  let u = (a / 254) * 2 - 1, v = (b / 254) * 2 - 1;
  const y = 1 - Math.abs(u) - Math.abs(v);
  if (y < 0) {
    const t = (1 - Math.abs(v)) * (u < 0 ? -1 : 1);
    v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
    u = t;
  }
  const l = Math.hypot(u, y, v) || 1;
  out[0] = u / l;
  out[1] = y / l;
  out[2] = v / l;
}

// ------------------------------------------------------------------------------------------------ streams
/** 2D gradient predictor for images (left + up - upleft, clamped between), 1D delta for lists (width 0). */
function predict(a: ArrayLike<number>, i: number, w: number, step: number): number {
  if (w === 0) return i >= step ? a[i - step]! : 0;
  const x = i % w;
  if (i < w) return x > 0 ? a[i - 1]! : 0;
  const up = a[i - w]!;
  if (x === 0) return up;
  const l = a[i - 1]!, ul = a[i - w - 1]!;
  const mx = Math.max(l, up), mn = Math.min(l, up);
  return ul >= mx ? mn : ul <= mn ? mx : l + up - ul;
}
class Writer {
  readonly parts: Uint8Array[] = [];
  put(a: ArrayLike<number>, bits: 8 | 16, w: number, step = 1): void {
    const n = a.length;
    const lo = new Uint8Array(n);
    const hi = bits === 16 ? new Uint8Array(n) : null;
    const half = bits === 16 ? 32768 : 128;
    const mask = bits === 16 ? 65535 : 255;
    for (let i = 0; i < n; i++) {
      // zig-zag so small residuals of either sign keep the high plane at zero
      const d = ((a[i]! - predict(a, i, w, step) + half) & mask) - half;
      const z = d < 0 ? -d * 2 - 1 : d * 2;
      lo[i] = z & 255;
      if (hi) hi[i] = z >>> 8;
    }
    if (hi) this.parts.push(hi);
    this.parts.push(lo);
  }
}
class Reader {
  private p = 0;
  constructor(private readonly b: Uint8Array) {}
  get(n: number, bits: 8 | 16, w: number, step = 1): Uint16Array {
    const out = new Uint16Array(n);
    const hi = bits === 16 ? this.b.subarray(this.p, (this.p += n)) : null;
    const lo = this.b.subarray(this.p, (this.p += n));
    const mask = bits === 16 ? 65535 : 255;
    for (let i = 0; i < n; i++) {
      const z = lo[i]! | (hi ? hi[i]! << 8 : 0);
      out[i] = (predict(out, i, w, step) + (z & 1 ? -((z + 1) >> 1) : z >> 1)) & mask;
    }
    return out;
  }
}

// ------------------------------------------------------------------------------------------------ encode
export interface LightSource {
  header: LightHeader;
  /** rgb per texel; direction moment (unit xyz, anisotropy) per texel. */
  map: Float32Array;
  dir: Float32Array;
  probe: Float32Array;
  /** Lightmap meshes: uv in texels. Vertex meshes: rgb + (xyz, a) per vertex. */
  uv: (Float32Array | null)[];
  irr: (Float32Array | null)[];
  vdir: (Float32Array | null)[];
}
/** The raw (not yet deflated) file. */
export function encodeLight(s: LightSource): Uint8Array {
  const w = new Writer();
  const { width: W, height: H } = s.header;
  const colour = (rgb: Float32Array, n: number, width: number): void => {
    const l = new Uint16Array(n), r = new Uint8Array(n), b = new Uint8Array(n);
    for (let i = 0; i < n; i++) [l[i], r[i], b[i]] = enc(rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!) as [number, number, number];
    w.put(l, 16, width);
    w.put(r, 8, width);
    w.put(b, 8, width);
  };
  const direction = (d: Float32Array, n: number, width: number): void => {
    const u = new Uint8Array(n), v = new Uint8Array(n), a = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const [p, q] = octEncode(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!);
      // quantised coarsely: it only steers normal-map shading and highlights
      u[i] = Math.round(p / 4) * 4;
      v[i] = Math.round(q / 4) * 4;
      a[i] = Math.round((Math.max(0, Math.min(1, d[i * 4 + 3]!)) * 255) / 6) * 6;
    }
    w.put(u, 8, width);
    w.put(v, 8, width);
    w.put(a, 8, width);
  };
  colour(s.map, W * H, W);
  direction(s.dir, W * H, W);
  colour(s.probe, s.header.probe.width * s.header.probe.height, s.header.probe.width);
  s.header.meshes.forEach((m, i) => {
    if (m.kind === 'lightmap') {
      const uv = s.uv[i]!;
      const q = new Uint16Array(uv.length);
      // normalised atlas coordinate of the texel centre
      for (let k = 0; k < uv.length; k++) q[k] = Math.round(((uv[k]! + 0.5) / (k & 1 ? H : W)) * 65535);
      w.put(q, 16, 0, 2);
    } else {
      colour(s.irr[i]!, m.n, 0);
      direction(s.vdir[i]!, m.n, 0);
    }
  });
  const head = new TextEncoder().encode(JSON.stringify(s.header));
  const len = 4 + head.length + w.parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let p = 4 + head.length;
  for (const part of w.parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

export function readHeader(raw: Uint8Array): LightHeader {
  const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  return JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))) as LightHeader;
}

// ------------------------------------------------------------------------------------------------ decode
export function decodeLight(raw: Uint8Array): LightData {
  const header = readHeader(raw);
  const r = new Reader(raw.subarray(4 + new DataView(raw.buffer, raw.byteOffset).getUint32(0, true)));
  const L = lut();
  const n = header.width * header.height;
  const v3 = new Float32Array(3);
  const colour = (count: number, width: number): [Uint16Array, Uint16Array, Uint16Array] => [r.get(count, 16, width), r.get(count, 8, width), r.get(count, 8, width)];
  const [l, cr, cb] = colour(n, header.width);
  const map = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const s = L[l[i]!]!;
    const a = (s * cr[i]!) / 255, c = (s * cb[i]!) / 255;
    map[i] = packRgb9e5(a, s - a - c, c);
  }
  const du = r.get(n, 8, header.width), dv = r.get(n, 8, header.width), da = r.get(n, 8, header.width);
  const dir = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    octDecode(du[i]!, dv[i]!, v3);
    dir[i * 4] = Math.round(v3[0]! * 127 + 128);
    dir[i * 4 + 1] = Math.round(v3[1]! * 127 + 128);
    dir[i * 4 + 2] = Math.round(v3[2]! * 127 + 128);
    dir[i * 4 + 3] = da[i]!;
  }
  const pw = header.probe.width, pn = pw * header.probe.height;
  const [pl, pr, pb] = colour(pn, pw);
  const probe = new Uint16Array(pn * 4);
  for (let i = 0; i < pn; i++) {
    const s = L[pl[i]!]!;
    const a = (s * pr[i]!) / 255, c = (s * pb[i]!) / 255;
    probe[i * 4] = halfOf(a);
    probe[i * 4 + 1] = halfOf(Math.max(0, s - a - c));
    probe[i * 4 + 2] = halfOf(c);
    probe[i * 4 + 3] = 15360;
  }
  const uv: LightData['uv'] = [], irr: LightData['irr'] = [], vdir: LightData['vdir'] = [];
  for (const m of header.meshes) {
    if (m.kind === 'lightmap') {
      uv.push(r.get(m.n * 2, 16, 0, 2));
      irr.push(null);
      vdir.push(null);
      continue;
    }
    const [vl, vr, vb] = colour(m.n, 0);
    const e = new Uint16Array(m.n * 4);
    const enc16 = (x: number): number => Math.min(65535, Math.round(Math.sqrt(Math.max(0, x) / VERTEX_RANGE) * 65535));
    for (let i = 0; i < m.n; i++) {
      const s = L[vl[i]!]!;
      const a = (s * vr[i]!) / 255, c = (s * vb[i]!) / 255;
      e[i * 4] = enc16(a);
      e[i * 4 + 1] = enc16(s - a - c);
      e[i * 4 + 2] = enc16(c);
      e[i * 4 + 3] = 65535;
    }
    const u = r.get(m.n, 8, 0), v = r.get(m.n, 8, 0), a = r.get(m.n, 8, 0);
    const d = new Int8Array(m.n * 4);
    for (let i = 0; i < m.n; i++) {
      octDecode(u[i]!, v[i]!, v3);
      d[i * 4] = Math.round(v3[0]! * 127);
      d[i * 4 + 1] = Math.round(v3[1]! * 127);
      d[i * 4 + 2] = Math.round(v3[2]! * 127);
      d[i * 4 + 3] = a[i]! >> 1;
    }
    uv.push(null);
    irr.push(e);
    vdir.push(d);
  }
  return { header, map, dir, probe, uv, irr, vdir };
}

/** Order-sensitive hash of everything the bake is keyed to (0.1 mm positions). */
export function geometryHash(meshes: readonly { name: string; bake: string; position: ArrayLike<number>; matrix?: ArrayLike<number> }[]): string {
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (v | 0), 0x01000193);
    h ^= h >>> 15;
  };
  for (const m of meshes) {
    for (const s of [m.name, m.bake]) for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
    mix(m.position.length);
    for (let i = 0; i < m.position.length; i++) mix(Math.round(m.position[i]! * 10000));
    if (m.matrix) for (let i = 0; i < m.matrix.length; i++) mix(Math.round(m.matrix[i]! * 10000));
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
