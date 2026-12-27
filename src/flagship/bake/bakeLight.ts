import { SUN_DIRECTION, FLAGSHIP_ROOF_SUN } from '../../layout';
import { Rng, TRI, Tracer, type TraceScene } from './trace';

/**
 * Light transport of the pure-TypeScript interior baker (train-local frame, metres). Runs in worker threads over shared
 * arrays; no DOM, no three.js.
 *
 *  - Direct light: next-event estimation towards every lamp, cove line, window / roof-glass portal (the golden station
 *    haze and sky outside) and the sun, with visibility rays.
 *  - Bounced light: a world-space irradiance cache (0.15 m cells x 6 facings) filled with direct light and iterated for
 *    several bounces; final points gather it over the cosine hemisphere.
 *
 * Units: irradiance E as the runtime uses it (a white Lambertian surface leaves E / PI). Colours are linear sRGB and
 * deliberately near neutral: the station's golden grade warms highlights by about (1.27, 1, 0.64) after tone mapping, so
 * light that is "golden" here would turn orange on screen.
 */
export type RGB = readonly [number, number, number];

// ------------------------------------------------------------------------------------------------ light levels
export const LIGHT = {
  /** Low golden sun through the windows (irradiance facing it) and the steeper one through tower roof glass. */
  sun: [9.6, 7.7, 5.5] as RGB,
  roofSun: [19, 15.4, 10.8] as RGB,
  /** Angular radius of the sun's disc (a little wider than real: softer patch edges). */
  sunRadius: 0.011,
  /** Station haze outside: towards the sun, away from it, overhead (roof glass), and the platforms below. */
  skyWest: [3.6, 3.05, 2.35] as RGB,
  skyEast: [2.2, 2.08, 1.88] as RGB,
  skyUp: [3.0, 3.0, 2.95] as RGB,
  ground: [0.85, 0.72, 0.56] as RGB,
  /** Lamp intensity (E at 1 m), 2700 K taken a little toward neutral. */
  lamp: [1.0, 0.66, 0.36] as RGB,
  /** Cove line (E at 1 m per metre of strip), 3000 K. */
  cove: [1.0, 0.74, 0.47] as RGB,
  coveLevel: 2.1,
  /** Seen where a ray leaves the baked stretch of the train along its axis: the next rooms. */
  beyond: [1.1, 0.88, 0.62] as RGB,
} as const;

/** Lamp shapes: intensity by direction (y up). */
export type LampKind = 'bulb' | 'shade' | 'sconce' | 'picture' | 'ceiling';
const LAMP_LEVEL: Record<LampKind, number> = { bulb: 3.2, shade: 4.6, sconce: 3.1, picture: 2.6, ceiling: 6.5 };
const KINDS: readonly LampKind[] = ['bulb', 'shade', 'sconce', 'picture', 'ceiling'];
/** Relative intensity toward a direction whose vertical component (from the lamp) is y. */
function lobe(kind: number, y: number): number {
  switch (kind) {
    case 1: // open drum shade: pools down and up, a soft glow through the linen
      return 0.34 + (y < 0 ? 1.0 * smooth((-y - 0.42) / 0.4) : 0.85 * smooth((y - 0.42) / 0.4));
    case 2: // up-and-down wall light
      return 0.22 + (y < 0 ? 1.0 : 1.15) * smooth((Math.abs(y) - 0.35) / 0.5);
    case 3: // picture strip, downwards
      return y < 0 ? 0.35 + 0.65 * -y : 0.1;
    case 4: // ceiling dish: mostly down
      return y < 0 ? 0.45 + 0.55 * -y : 0.5;
    default:
      return 1;
  }
}
const smooth = (t: number): number => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

export interface LampLight {
  p: readonly [number, number, number];
  kind: LampKind;
  /** Relative level (1 = the kind's own). */
  gain?: number;
}
/** A window: a parallelogram (corner, edges) and its unit normal pointing INTO the room. */
export interface Portal {
  o: readonly [number, number, number];
  u: readonly [number, number, number];
  v: readonly [number, number, number];
  n: readonly [number, number, number];
}
export interface RoofGlass {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
}
export interface LightSet {
  lamps: LampLight[];
  coves: { a: readonly [number, number, number]; b: readonly [number, number, number]; gain?: number }[];
  portals: Portal[];
  /** Tower roof glass that lets the steeper roof sun in. */
  roofs: RoofGlass[];
}

const NS = Math.hypot(SUN_DIRECTION[0], SUN_DIRECTION[2]);
const SUN_X = SUN_DIRECTION[0] / NS;
const SUN_Z = SUN_DIRECTION[2] / NS;
/** Radiance arriving from outside along direction d (from the train outwards). */
export function envRadiance(dx: number, dy: number, dz: number, out: Float64Array): void {
  const h = Math.hypot(dx, dz) || 1;
  const w = 0.5 + (0.5 * (dx * SUN_X + dz * SUN_Z)) / h;
  const up = smooth((dy - 0.12) / 0.75);
  const down = smooth((-dy + 0.02) / 0.3);
  // a bright band of haze at the horizon on the sun's side
  const band = 1 + 0.55 * w * w * Math.exp(-(dy - 0.12) * (dy - 0.12) * 14);
  for (let k = 0; k < 3; k++) {
    const side = (LIGHT.skyEast[k]! + (LIGHT.skyWest[k]! - LIGHT.skyEast[k]!) * w) * band;
    const sky = side + (LIGHT.skyUp[k]! - side) * up;
    out[k] = sky + (LIGHT.ground[k]! - sky) * down;
  }
}

// ------------------------------------------------------------------------------------------------ the cache
export interface CacheGrid {
  o: [number, number, number];
  d: [number, number, number];
  /** Cell -> node (or -1), 6 facings per cell. */
  index: Int32Array;
  /** Up to REPS sample points per node: position and normal (6 floats). */
  rep: Float32Array;
  reps: Uint8Array;
  /** Direct irradiance and running total per node. */
  direct: Float32Array;
  total: Float32Array;
  next: Float32Array;
  nodes: number;
}
export const CELL = 0.15;
export const REPS = 3;
const facing = (x: number, y: number, z: number): number => {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  return ay >= ax && ay >= az ? (y > 0 ? 2 : 3) : ax >= az ? (x > 0 ? 0 : 1) : z > 0 ? 4 : 5;
};

/** Scatter sample points over every surface in [zLo, zHi] and register them in the grid. */
export function buildCache(s: TraceScene, bounds: { x: [number, number]; y: [number, number]; z: [number, number] }, alloc: (bytes: number) => ArrayBufferLike): CacheGrid {
  const o: [number, number, number] = [bounds.x[0], bounds.y[0], bounds.z[0]];
  const d: [number, number, number] = [
    Math.ceil((bounds.x[1] - bounds.x[0]) / CELL) + 1,
    Math.ceil((bounds.y[1] - bounds.y[0]) / CELL) + 1,
    Math.ceil((bounds.z[1] - bounds.z[0]) / CELL) + 1,
  ];
  const index = new Int32Array(alloc(d[0] * d[1] * d[2] * 6 * 4)).fill(-1);
  const rep: number[] = [];
  const reps: number[] = [];
  const seen: number[] = [];
  const rng = new Rng();
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number): void => {
    const i = Math.floor((x + nx * 0.03 - o[0]) / CELL);
    const j = Math.floor((y + ny * 0.03 - o[1]) / CELL);
    const k = Math.floor((z + nz * 0.03 - o[2]) / CELL);
    if (i < 0 || j < 0 || k < 0 || i >= d[0] || j >= d[1] || k >= d[2]) return;
    const c = ((k * d[1] + j) * d[0] + i) * 6 + facing(nx, ny, nz);
    let n = index[c]!;
    if (n < 0) {
      n = index[c] = reps.length;
      reps.push(0);
      seen.push(0);
      for (let q = 0; q < REPS * 6; q++) rep.push(0);
    }
    // reservoir of REPS points
    const m = seen[n]!++;
    let slot = m;
    if (m >= REPS) {
      slot = Math.floor(rng.next() * (m + 1));
      if (slot >= REPS) return;
    } else reps[n] = m + 1;
    const q = n * REPS * 6 + slot * 6;
    rep[q] = x;
    rep[q + 1] = y;
    rep[q + 2] = z;
    rep[q + 3] = nx;
    rep[q + 4] = ny;
    rep[q + 5] = nz;
  };
  rng.seed(11);
  for (let i = 0; i < s.count; i++) {
    const q = i * 9;
    const t = s.tri;
    const ux = t[q + 3]!, uy = t[q + 4]!, uz = t[q + 5]!, vx = t[q + 6]!, vy = t[q + 7]!, vz = t[q + 8]!;
    const z0 = t[q + 2]!;
    if (Math.max(z0, z0 + uz, z0 + vz) < bounds.z[0] || Math.min(z0, z0 + uz, z0 + vz) > bounds.z[1]) continue;
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const m = Math.min(200000, Math.max(1, Math.ceil((area / (CELL * CELL)) * 5)));
    const nx = s.nor[i * 3]!, ny = s.nor[i * 3 + 1]!, nz = s.nor[i * 3 + 2]!;
    for (let k = 0; k < m; k++) {
      let a = rng.next(), b = rng.next();
      if (a + b > 1) {
        a = 1 - a;
        b = 1 - b;
      }
      a = 0.01 + a * 0.97;
      b = 0.01 + b * 0.97;
      const x = t[q]! + ux * a + vx * b, y = t[q + 1]! + uy * a + vy * b, z = z0 + uz * a + vz * b;
      if (z < bounds.z[0] || z > bounds.z[1]) continue;
      put(x, y, z, nx, ny, nz);
      if (s.flags[i]! & TRI.doubleSided) put(x, y, z, -nx, -ny, -nz);
    }
  }
  const n = reps.length;
  const f = (len: number): Float32Array => new Float32Array(alloc(len * 4));
  const out: CacheGrid = { o, d, index, rep: f(n * REPS * 6), reps: new Uint8Array(alloc(n)), direct: f(n * 3), total: f(n * 3), next: f(n * 3), nodes: n };
  out.rep.set(rep);
  out.reps.set(reps);
  return out;
}

// ------------------------------------------------------------------------------------------------ light visibility
/** Coarse blocks (VIS m) x 6 facings x lights: how much of the cheap guess each light really delivers there. */
export interface VisGrid {
  d: [number, number, number];
  o: [number, number, number];
  /** Surface nodes per block and facing (compressed lists into `nodes`). */
  start: Int32Array;
  nodes: Int32Array;
  v: Float32Array;
  lights: number;
}
const VIS = 0.9;
export function buildVis(c: CacheGrid, lights: LightSet, alloc: (bytes: number) => ArrayBufferLike): VisGrid {
  const d = c.d.map((n) => Math.ceil((n * CELL) / VIS) + 1) as [number, number, number];
  const n = d[0] * d[1] * d[2] * 6;
  const of = new Int32Array(c.nodes);
  const count = new Int32Array(n + 1);
  for (let k = 0; k < c.nodes; k++) {
    const q = k * REPS * 6;
    const at = (a: number): number => Math.min(d[a]! - 1, Math.max(0, Math.floor((c.rep[q + a]! + c.rep[q + 3 + a]! * 0.03 - c.o[a]!) / VIS)));
    of[k] = ((at(2) * d[1] + at(1)) * d[0] + at(0)) * 6 + facing(c.rep[q + 3]!, c.rep[q + 4]!, c.rep[q + 5]!);
    count[of[k]! + 1]!++;
  }
  for (let k = 0; k < n; k++) count[k + 1]! += count[k]!;
  const start = new Int32Array(alloc((n + 1) * 4));
  start.set(count);
  const nodes = new Int32Array(alloc(Math.max(1, c.nodes) * 4));
  for (let k = 0; k < c.nodes; k++) nodes[count[of[k]!]!++] = k;
  const nl = lights.lamps.length + lights.coves.length + lights.portals.length;
  return { d, o: [...c.o], start, nodes, v: new Float32Array(alloc(n * nl * 4)), lights: nl };
}

// ------------------------------------------------------------------------------------------------ transport
export interface TransportScene {
  scene: TraceScene;
  /** Linear diffuse albedo per material index (3 floats each) and emitted radiance (reflection probes only). */
  albedo: Float32Array;
  emit: Float32Array;
  lights: LightSet;
  cache: CacheGrid;
  /** Which lights reach which part of the space (steers the light sampler; see `learn`). */
  vis: VisGrid;
  /** z range of the traced geometry: rays leaving past it along the train see the next rooms, not daylight. */
  zEnd: [number, number];
}

/** Accumulated light at a point: rgb irradiance, and the luminance-weighted first moment of its direction. */
export interface Accum {
  r: number;
  g: number;
  b: number;
  x: number;
  y: number;
  z: number;
  w: number;
}
const LR = 0.3, LG = 0.59, LB = 0.11;
const MAX_E = 90;

/** One per thread. Methods add into `acc`; `sphere` = no cosine (foliage: light from all round, quarter-weighted). */
export class Transport {
  readonly tr: Tracer;
  readonly rng = new Rng();
  readonly acc: Accum = { r: 0, g: 0, b: 0, x: 0, y: 0, z: 0, w: 0 };
  private readonly env = new Float64Array(3);
  private readonly cdf: Float64Array;
  private readonly nl: number;
  /** The next light sample's position on its light (low-discrepancy over a point's samples). */
  private ua = 0;
  private ub = 0;
  private readonly sun = SUN_DIRECTION;
  private readonly roofSun = FLAGSHIP_ROOF_SUN.direction;
  constructor(private readonly s: TransportScene) {
    this.tr = new Tracer(s.scene);
    this.nl = s.lights.lamps.length + s.lights.coves.length + s.lights.portals.length;
    this.cdf = new Float64Array(this.nl + 1);
  }
  reset(): void {
    const a = this.acc;
    a.r = a.g = a.b = a.x = a.y = a.z = a.w = 0;
  }
  /** Add one light sample; `n` samples share the estimate, so a single one is held to a sane size (no fireflies). */
  private sample(c: RGB | Float64Array, e: number, n: number, dx: number, dy: number, dz: number): void {
    const cap = 25 / n;
    const m = e > cap ? cap + (e - cap) * 0.05 : e;
    this.add(c[0]! * m, c[1]! * m, c[2]! * m, dx, dy, dz);
  }
  private add(r: number, g: number, b: number, dx: number, dy: number, dz: number): void {
    const a = this.acc;
    const l = r * LR + g * LG + b * LB;
    a.r += r;
    a.g += g;
    a.b += b;
    a.x += dx * l;
    a.y += dy * l;
    a.z += dz * l;
    a.w += l;
  }

  /** Both suns at p with n samples, scaled by `k`. */
  sunAt(px: number, py: number, pz: number, nx: number, ny: number, nz: number, n: number, k: number, sphere: boolean): void {
    this.oneSun(this.sun, LIGHT.sun, false, px, py, pz, nx, ny, nz, n, k, sphere);
    if (this.s.lights.roofs.length) this.oneSun(this.roofSun, LIGHT.roofSun, true, px, py, pz, nx, ny, nz, n, k, sphere);
  }
  private oneSun(d: readonly number[], c: RGB, roof: boolean, px: number, py: number, pz: number, nx: number, ny: number, nz: number, n: number, k: number, sphere: boolean): void {
    const ndl = sphere ? 0.25 : nx * d[0]! + ny * d[1]! + nz * d[2]!;
    if (ndl <= 0.001) return;
    const zEnd = this.s.zEnd;
    let lit = 0;
    const R = LIGHT.sunRadius;
    for (let i = 0; i < n; i++) {
      const a = this.rng.next() * 6.2831853;
      const r = Math.sqrt(this.rng.next()) * R;
      // offset across the disc (any two axes do for so small an angle)
      const dx = d[0]! + r * Math.cos(a) * d[2]!;
      const dy = d[1]! + r * Math.sin(a);
      const dz = d[2]! - r * Math.cos(a) * d[0]!;
      if (roof) {
        // only what arrives through a tower's roof glass
        let through = false;
        for (const g of this.s.lights.roofs) {
          const t = (g.y - py) / dy;
          if (t <= 0) continue;
          const x = px + dx * t, z = pz + dz * t;
          if (x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1) {
            through = true;
            break;
          }
        }
        if (!through) continue;
      } else {
        // leaves through a flank, not out of the open end of the traced stretch
        const t = 3 / Math.max(1e-3, Math.abs(dx));
        const z = pz + dz * t;
        if (z < zEnd[0] || z > zEnd[1]) continue;
      }
      if (!this.tr.occluded(px, py, pz, dx, dy, dz, 60)) lit++;
    }
    if (!lit) return;
    const e = (ndl * lit * k) / n;
    this.add(c[0] * e, c[1] * e, c[2] * e, d[0]!, d[1]!, d[2]!);
  }

  /** Cheap guess of what light l gives at p facing n: no visibility, never zero where the truth is not. */
  private guess(l: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number, sphere: boolean): number {
    const { lamps, coves, portals } = this.s.lights;
    if (l < lamps.length) {
      const q = lamps[l]!;
      const dx = q.p[0] - px, dy = q.p[1] - py, dz = q.p[2] - pz;
      const d2 = dx * dx + dy * dy + dz * dz + 0.01;
      const nd = sphere ? 0.5 : (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2);
      return nd > -0.05 && d2 < 160 ? (LAMP_LEVEL[q.kind] * (q.gain ?? 1) * (0.1 + Math.max(0, nd))) / d2 : 0;
    }
    if (l < lamps.length + coves.length) {
      const c = coves[l - lamps.length]!;
      // nearest point on the strip
      const ex = c.b[0] - c.a[0], ey = c.b[1] - c.a[1], ez = c.b[2] - c.a[2];
      const e2 = ex * ex + ey * ey + ez * ez || 1;
      let t = ((px - c.a[0]) * ex + (py - c.a[1]) * ey + (pz - c.a[2]) * ez) / e2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = c.a[0] + ex * t - px, dy = c.a[1] + ey * t - py, dz = c.a[2] + ez * t - pz;
      const d2 = dx * dx + dy * dy + dz * dz + 0.004;
      return d2 < 200 ? ((LIGHT.coveLevel * (c.gain ?? 1) * Math.min(Math.sqrt(e2), 2.5 * Math.sqrt(d2))) / d2) * 0.5 : 0;
    }
    const p = portals[l - lamps.length - coves.length]!;
    const cx = p.o[0] + (p.u[0] + p.v[0]) / 2 - px, cy = p.o[1] + (p.u[1] + p.v[1]) / 2 - py, cz = p.o[2] + (p.u[2] + p.v[2]) / 2 - pz;
    const d2 = cx * cx + cy * cy + cz * cz;
    const d = Math.sqrt(d2) || 1;
    const area = Math.hypot(p.u[0], p.u[1], p.u[2]) * Math.hypot(p.v[0], p.v[1], p.v[2]);
    const size = Math.sqrt(area);
    const nd = sphere ? 0.5 : (cx * nx + cy * ny + cz * nz) / d;
    const pd = -(cx * p.n[0] + cy * p.n[1] + cz * p.n[2]) / d;
    // could any part of it matter?
    return d2 < 400 && nd > -size / d && pd > -size / d ? (2.4 * area * (0.12 + Math.max(0, nd)) * (0.12 + Math.max(0, pd))) / Math.max(d2, area * 0.25) : 0;
  }

  /** One random sample of light l at p, weighted by w (added to `acc`). `n`: samples sharing the estimate. */
  private one(l: number, w: number, n: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number, sphere: boolean): void {
    const { lamps, coves, portals } = this.s.lights;
    const rng = this.rng;
    if (l < lamps.length) {
      const q = lamps[l]!;
      const R = 0.07;
      let dx = q.p[0] + (rng.next() - 0.5) * 2 * R - px, dy = q.p[1] + (rng.next() - 0.5) * 2 * R - py, dz = q.p[2] + (rng.next() - 0.5) * 2 * R - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2);
      dx /= d;
      dy /= d;
      dz /= d;
      const ndl = sphere ? 0.25 : dx * nx + dy * ny + dz * nz;
      if (ndl <= 0) return;
      const e = Math.min(MAX_E, (LAMP_LEVEL[q.kind] * (q.gain ?? 1) * lobe(KINDS.indexOf(q.kind), -dy) * ndl) / Math.max(d2, 0.02)) * w;
      if (!this.tr.occluded(px, py, pz, dx, dy, dz, d - 0.13)) this.sample(LIGHT.lamp, e, n, dx, dy, dz);
      return;
    }
    if (l < lamps.length + coves.length) {
      const c = coves[l - lamps.length]!;
      const ex = c.b[0] - c.a[0], ey = c.b[1] - c.a[1], ez = c.b[2] - c.a[2];
      const len = Math.hypot(ex, ey, ez) || 1e-6;
      // equiangular sampling along the strip
      const tp = ((px - c.a[0]) * ex + (py - c.a[1]) * ey + (pz - c.a[2]) * ez) / len;
      const hx = c.a[0] + (ex / len) * tp - px, hy = c.a[1] + (ey / len) * tp - py, hz = c.a[2] + (ez / len) * tp - pz;
      const D = Math.max(0.03, Math.hypot(hx, hy, hz));
      const ta = Math.atan(-tp / D), tb = Math.atan((len - tp) / D);
      const t = D * Math.tan(ta + (tb - ta) * this.ua);
      const pt = D / ((tb - ta) * (D * D + t * t));
      let dx = hx + (ex / len) * t, dy = hy + (ey / len) * t, dz = hz + (ez / len) * t;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2) || 1e-6;
      dx /= d;
      dy /= d;
      dz /= d;
      const ndl = sphere ? 0.25 : dx * nx + dy * ny + dz * nz;
      if (ndl <= 0) return;
      // the strip throws up into its recess and out over the lip; little falls straight down
      const lb = dy < 0 ? 0.55 - 0.45 * dy : 0.55 - 0.25 * dy;
      const e = Math.min(MAX_E, (LIGHT.coveLevel * (c.gain ?? 1) * lb * ndl) / Math.max(d2, 0.0025) / pt) * w;
      if (!this.tr.occluded(px, py, pz, dx, dy, dz, d - 0.012)) this.sample(LIGHT.cove, e, n, dx, dy, dz);
      return;
    }
    const p = portals[l - lamps.length - coves.length]!;
    const a = this.ua, b = this.ub;
    let dx = p.o[0] + p.u[0] * a + p.v[0] * b - px, dy = p.o[1] + p.u[1] * a + p.v[1] * b - py, dz = p.o[2] + p.u[2] * a + p.v[2] * b - pz;
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2) || 1e-6;
    dx /= d;
    dy /= d;
    dz /= d;
    const ndl = sphere ? 0.25 : dx * nx + dy * ny + dz * nz;
    const cp = -(dx * p.n[0] + dy * p.n[1] + dz * p.n[2]);
    if (ndl <= 0 || cp <= 0) return;
    const area = Math.hypot(p.u[1] * p.v[2] - p.u[2] * p.v[1], p.u[2] * p.v[0] - p.u[0] * p.v[2], p.u[0] * p.v[1] - p.u[1] * p.v[0]);
    const e = Math.min(6, (ndl * cp * area) / Math.max(d2, 0.01)) * w;
    if (this.tr.occluded(px, py, pz, dx, dy, dz, d + 0.12)) return;
    envRadiance(dx, dy, dz, this.env);
    this.sample(this.env, e, n, dx, dy, dz);
  }

  /** Does any of a few pilot rays from p reach light l? */
  private sees(l: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number): boolean {
    const keep = { ...this.acc };
    let seen = false;
    for (let t = 0; t < 4 && !seen; t++) {
      this.ua = (t + this.rng.next()) / 4;
      this.ub = this.rng.next();
      const w = this.acc.w;
      this.one(l, 1, 1, px, py, pz, nx, ny, nz, false);
      seen = this.acc.w > w;
    }
    Object.assign(this.acc, keep);
    return seen;
  }

  /** Lamps, coves and window light at p with n stratified light samples, scaled by `k`. */
  lightsAt(px: number, py: number, pz: number, nx: number, ny: number, nz: number, n: number, k: number, sphere: boolean): void {
    const cdf = this.cdf;
    const G = this.s.vis;
    const at = (v: number, a: number): number => Math.min(G.d[a]! - 1, Math.max(0, Math.floor((v - G.o[a]!) / VIS)));
    const vb = (((at(pz + nz * 0.03, 2) * G.d[1] + at(py + ny * 0.03, 1)) * G.d[0] + at(px + nx * 0.03, 0)) * 6 + facing(nx, ny, nz)) * G.lights;
    let sum = 0;
    cdf[0] = 0;
    for (let l = 0; l < this.nl; l++) {
      const g = this.guess(l, px, py, pz, nx, ny, nz, sphere);
      // foliage has no facing of its own: the learned yield does not apply
      if (g > 0) sum += sphere ? g : g * G.v[vb + l]!;
      cdf[l + 1] = sum;
    }
    if (sum <= 0) return;
    // a light that would take most samples may still be hidden from this very point (just under a pelmet whose strip
    // floods the wall above it): a few pilot rays decide
    if (!sphere) {
      let cut = 0;
      for (let l = 0; l < this.nl; l++) {
        const share = cdf[l + 1]! - cdf[l]!;
        if (share < 0.22 * sum) continue;
        if (this.sees(l, px, py, pz, nx, ny, nz)) continue;
        for (let q = l + 1; q <= this.nl; q++) cdf[q] = cdf[q]! - share * 0.96;
        cut += share * 0.96;
      }
      sum -= cut;
    }
    const jitter = this.rng.next();
    const j0 = this.rng.next(), j1 = this.rng.next();
    let l = 0;
    for (let i = 0; i < n; i++) {
      const u = ((i + jitter) / n) * sum;
      while (l < this.nl - 1 && cdf[l + 1]! <= u) l++;
      const pdf = (cdf[l + 1]! - cdf[l]!) / sum;
      this.ua = (j0 + i * 0.7548776662466927) % 1;
      this.ub = (j1 + i * 0.5698402909980532) % 1;
      if (pdf > 0) this.one(l, k / (n * pdf), n, px, py, pz, nx, ny, nz, sphere);
    }
  }

  /** Share of light samples each light got at the last `lightsAt` point (debug). */
  shares(): number[] {
    const s = this.cdf[this.nl]! || 1;
    return Array.from({ length: this.nl }, (_, l) => (this.cdf[l + 1]! - this.cdf[l]!) / s);
  }

  /** Cache node seen at a hit point, or -1. */
  node(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const c = this.s.cache;
    const i = Math.floor((x + nx * 0.03 - c.o[0]) / CELL);
    const j = Math.floor((y + ny * 0.03 - c.o[1]) / CELL);
    const k = Math.floor((z + nz * 0.03 - c.o[2]) / CELL);
    if (i < 0 || j < 0 || k < 0 || i >= c.d[0] || j >= c.d[1] || k >= c.d[2]) return -1;
    const f = facing(nx, ny, nz);
    const n = c.index[((k * c.d[1] + j) * c.d[0] + i) * 6 + f]!;
    if (n >= 0) return n;
    // a sliver the sampling missed: any neighbour cell with the same facing
    for (let q = 0; q < 6; q++) {
      const a = i + (q === 0 ? 1 : q === 1 ? -1 : 0), b = j + (q === 2 ? 1 : q === 3 ? -1 : 0), e = k + (q === 4 ? 1 : q === 5 ? -1 : 0);
      if (a < 0 || b < 0 || e < 0 || a >= c.d[0] || b >= c.d[1] || e >= c.d[2]) continue;
      const m = c.index[((e * c.d[1] + b) * c.d[0] + a) * 6 + f]!;
      if (m >= 0) return m;
    }
    return -1;
  }

  /** Bounced light at p over n cosine-distributed rays (whole sphere for foliage), scaled by `k`. */
  gather(px: number, py: number, pz: number, nx: number, ny: number, nz: number, n: number, k: number, sphere: boolean): void {
    const { scene, albedo, cache, zEnd } = this.s;
    const rng = this.rng;
    // tangent frame
    const sg = nz >= 0 ? 1 : -1;
    const a0 = -1 / (sg + nz);
    const b0 = nx * ny * a0;
    const tx = 1 + sg * nx * nx * a0, ty = sg * b0, tz = -sg * nx;
    const bx = b0, by = sg + ny * ny * a0, bz = -ny;
    const j0 = rng.next(), j1 = rng.next();
    for (let i = 0; i < n; i++) {
      // R2 low-discrepancy pair, randomly shifted per point
      const u = (j0 + i * 0.7548776662466927) % 1;
      const v = (j1 + i * 0.5698402909980532) % 1;
      const phi = 6.2831853 * u;
      let dx: number, dy: number, dz: number;
      if (sphere) {
        const c = 1 - 2 * v;
        const r = Math.sqrt(Math.max(0, 1 - c * c));
        dx = r * Math.cos(phi);
        dy = c;
        dz = r * Math.sin(phi);
      } else {
        const r = Math.sqrt(v);
        const c = Math.sqrt(1 - v);
        const x = r * Math.cos(phi), y = r * Math.sin(phi);
        dx = tx * x + bx * y + nx * c;
        dy = ty * x + by * y + ny * c;
        dz = tz * x + bz * y + nz * c;
      }
      if (!this.tr.closest(px, py, pz, dx, dy, dz, 90)) {
        // daylight through the glass is next-event estimated; only the open ends of the stretch count here
        const t = dz > 0 ? (zEnd[1] - pz) / dz : dz < 0 ? (zEnd[0] - pz) / dz : Infinity;
        if (t < Infinity && Math.abs(px + dx * t) < 2.9) {
          const y = py + dy * t;
          if (y > 1.1 && y < 10) this.add((LIGHT.beyond[0] * k) / n, (LIGHT.beyond[1] * k) / n, (LIGHT.beyond[2] * k) / n, dx, dy, dz);
        }
        continue;
      }
      const id = this.tr.id;
      const t = this.tr.t;
      let hx = scene.nor[id * 3]!, hy = scene.nor[id * 3 + 1]!, hz = scene.nor[id * 3 + 2]!;
      if (hx * dx + hy * dy + hz * dz > 0) {
        if (!(scene.flags[id]! & TRI.doubleSided)) continue;
        hx = -hx;
        hy = -hy;
        hz = -hz;
      }
      const m = this.node(px + dx * t, py + dy * t, pz + dz * t, hx, hy, hz);
      if (m < 0) continue;
      const q = scene.mat[id]! * 3;
      const f = k / n;
      this.add(albedo[q]! * cache.total[m * 3]! * f, albedo[q + 1]! * cache.total[m * 3 + 1]! * f, albedo[q + 2]! * cache.total[m * 3 + 2]! * f, dx, dy, dz);
    }
  }

  // ---------------------------------------------------------------------------------------------- jobs
  /**
   * Learn, per block and facing [a, b), how much of its `guess` each light really delivers (walls between, lips, lamp
   * shapes): the light sampler then spends its rays where the light is.
   */
  learn(a: number, b: number): void {
    const { vis, cache } = this.s;
    const T = 28;
    for (let k = a; k < b; k++) {
      const s0 = vis.start[k]!, m = vis.start[k + 1]! - s0;
      if (!m) {
        vis.v.fill(1, k * vis.lights, (k + 1) * vis.lights);
        continue;
      }
      this.rng.seed(k * 3 + 17);
      for (let l = 0; l < vis.lights; l++) {
        let g = 0;
        this.reset();
        for (let t = 0; t < T; t++) {
          const q = vis.nodes[s0 + Math.floor(this.rng.next() * m)]! * REPS * 6;
          const nx = cache.rep[q + 3]!, ny = cache.rep[q + 4]!, nz = cache.rep[q + 5]!;
          const x = cache.rep[q]! + nx * 0.004, y = cache.rep[q + 1]! + ny * 0.004, z = cache.rep[q + 2]! + nz * 0.004;
          g += this.guess(l, x, y, z, nx, ny, nz, false);
          this.ua = this.rng.next();
          this.ub = this.rng.next();
          this.one(l, 1, 1, x, y, z, nx, ny, nz, false);
        }
        // a light no test ray saw keeps a small chance (a corner the test missed)
        vis.v[k * vis.lights + l] = g > 0 ? Math.max(0.012, Math.min(4, this.acc.w / g)) : 0.012;
      }
    }
  }
  /** Direct light of cache nodes [a, b). */
  cacheDirect(a: number, b: number): void {
    const c = this.s.cache;
    for (let n = a; n < b; n++) {
      this.rng.seed(n * 7 + 1);
      this.reset();
      const m = c.reps[n]!;
      for (let r = 0; r < m; r++) {
        const q = n * REPS * 6 + r * 6;
        const nx = c.rep[q + 3]!, ny = c.rep[q + 4]!, nz = c.rep[q + 5]!;
        const x = c.rep[q]! + nx * 0.002, y = c.rep[q + 1]! + ny * 0.002, z = c.rep[q + 2]! + nz * 0.002;
        this.sunAt(x, y, z, nx, ny, nz, 3, 1 / m, false);
        this.lightsAt(x, y, z, nx, ny, nz, 8, 1 / m, false);
      }
      c.direct[n * 3] = c.total[n * 3] = this.acc.r;
      c.direct[n * 3 + 1] = c.total[n * 3 + 1] = this.acc.g;
      c.direct[n * 3 + 2] = c.total[n * 3 + 2] = this.acc.b;
    }
  }
  /** One bounce: gather `total`, write `next` = direct + bounced. */
  cacheBounce(a: number, b: number, pass: number): void {
    const c = this.s.cache;
    for (let n = a; n < b; n++) {
      this.rng.seed(n * 13 + pass * 977 + 5);
      this.reset();
      const m = c.reps[n]!;
      for (let r = 0; r < m; r++) {
        const q = n * REPS * 6 + r * 6;
        const nx = c.rep[q + 3]!, ny = c.rep[q + 4]!, nz = c.rep[q + 5]!;
        this.gather(c.rep[q]! + nx * 0.002, c.rep[q + 1]! + ny * 0.002, c.rep[q + 2]! + nz * 0.002, nx, ny, nz, 16, 1 / m, false);
      }
      c.next[n * 3] = c.direct[n * 3]! + this.acc.r;
      c.next[n * 3 + 1] = c.direct[n * 3 + 1]! + this.acc.g;
      c.next[n * 3 + 2] = c.direct[n * 3 + 2]! + this.acc.b;
    }
  }

  /**
   * Final points [a, b). `pts`: per point SUB sub-samples of (position, normal), 6 floats each; a sub-sample with a zero
   * normal is unused. `out`: per point 11 floats: soft rgb, sun rgb, direction moment xyz, luminance weight, valid share.
   */
  finalPoints(pts: Float32Array, out: Float32Array, a: number, b: number, q: Quality, sphere: boolean): void {
    for (let i = a; i < b; i++) {
      this.rng.seed(i * 31 + 7);
      let used = 0;
      let buried = 0;
      const o = i * OUT;
      const at: number[] = [];
      for (let s = 0; s < SUB; s++) {
        const p = i * SUB * 6 + s * 6;
        const nx = pts[p + 3]!, ny = pts[p + 4]!, nz = pts[p + 5]!;
        if (nx === 0 && ny === 0 && nz === 0) continue;
        used++;
        // under a runner, behind a raised panel, inside a leg: not a lit point (filled from its neighbours later)
        if (!sphere && this.tr.closest(pts[p]! + nx * 0.001, pts[p + 1]! + ny * 0.001, pts[p + 2]! + nz * 0.001, nx, ny, nz, 0.03)) {
          buried++;
          continue;
        }
        at.push(p);
      }
      const m = at.length;
      out[o + 10] = used ? m / used : 0;
      if (!m) continue;
      const k = 1 / m;
      const eps = sphere ? 0 : 0.0018;
      this.reset();
      for (const p of at) {
        const nx = pts[p + 3]!, ny = pts[p + 4]!, nz = pts[p + 5]!;
        this.sunAt(pts[p]! + nx * eps, pts[p + 1]! + ny * eps, pts[p + 2]! + nz * eps, nx, ny, nz, Math.ceil(q.sun / m), k, sphere);
      }
      out[o + 3] = this.acc.r;
      out[o + 4] = this.acc.g;
      out[o + 5] = this.acc.b;
      for (const p of at) {
        const nx = pts[p + 3]!, ny = pts[p + 4]!, nz = pts[p + 5]!;
        const x = pts[p]! + nx * eps, y = pts[p + 1]! + ny * eps, z = pts[p + 2]! + nz * eps;
        this.lightsAt(x, y, z, nx, ny, nz, Math.ceil(q.lights / m), k, sphere);
        this.gather(x, y, z, nx, ny, nz, Math.ceil(q.gather / m), k, sphere);
      }
      const A = this.acc;
      out[o] = A.r - out[o + 3]!;
      out[o + 1] = A.g - out[o + 4]!;
      out[o + 2] = A.b - out[o + 5]!;
      out[o + 6] = A.x;
      out[o + 7] = A.y;
      out[o + 8] = A.z;
      out[o + 9] = A.w;
    }
  }

  /** Radiance seen from a point: rows [a, b) of an equirectangular W x H probe (three.js layout, row 0 = down). */
  probeRows(px: number, py: number, pz: number, W: number, H: number, a: number, b: number, spp: number, out: Float32Array): void {
    const { scene, albedo, emit, cache, zEnd } = this.s;
    for (let j = a; j < b; j++) {
      for (let i = 0; i < W; i++) {
        this.rng.seed(j * W + i + 99);
        let r = 0, g = 0, bl = 0;
        for (let s = 0; s < spp; s++) {
          const u = (i + this.rng.next()) / W;
          const v = (j + this.rng.next()) / H;
          // inverse of three's equirectUv: u = atan2(z, x) / 2PI + 0.5, v = asin(y) / PI + 0.5
          const phi = (u - 0.5) * 6.2831853;
          const th = (v - 0.5) * Math.PI;
          const c = Math.cos(th);
          const dx = c * Math.cos(phi), dy = Math.sin(th), dz = c * Math.sin(phi);
          if (!this.tr.closest(px, py, pz, dx, dy, dz, 200)) {
            const t = dz > 0 ? (zEnd[1] - pz) / dz : (zEnd[0] - pz) / dz;
            const inside = Math.abs(px + dx * t) < 2.9 && py + dy * t > 1.1 && py + dy * t < 10;
            if (inside) {
              r += LIGHT.beyond[0];
              g += LIGHT.beyond[1];
              bl += LIGHT.beyond[2];
            } else {
              envRadiance(dx, dy, dz, this.env);
              r += this.env[0]!;
              g += this.env[1]!;
              bl += this.env[2]!;
            }
            continue;
          }
          const id = this.tr.id;
          let hx = scene.nor[id * 3]!, hy = scene.nor[id * 3 + 1]!, hz = scene.nor[id * 3 + 2]!;
          if (hx * dx + hy * dy + hz * dz > 0) {
            hx = -hx;
            hy = -hy;
            hz = -hz;
          }
          const q = scene.mat[id]! * 3;
          r += emit[q]!;
          g += emit[q + 1]!;
          bl += emit[q + 2]!;
          const m = this.node(px + dx * this.tr.t, py + dy * this.tr.t, pz + dz * this.tr.t, hx, hy, hz);
          if (m < 0) continue;
          r += (albedo[q]! * cache.total[m * 3]!) / Math.PI;
          g += (albedo[q + 1]! * cache.total[m * 3 + 1]!) / Math.PI;
          bl += (albedo[q + 2]! * cache.total[m * 3 + 2]!) / Math.PI;
        }
        const o = (j * W + i) * 3;
        out[o] = r / spp;
        out[o + 1] = g / spp;
        out[o + 2] = bl / spp;
      }
    }
  }
}

export interface Quality {
  /** Rays per point towards the sun(s), the lights, and for bounced light. */
  sun: number;
  lights: number;
  gather: number;
}
/** Sub-samples per final point, and floats per point in the result. */
export const SUB = 4;
export const OUT = 11;
