import * as THREE from 'three';
import type { Lamp } from './light';
import type { PackedGeo, PackedPiece } from './rooms';

/**
 * Light and shade of a room, worked out where the room is built (a worker): a coarse grid over it holds, for every cell of air, how open it is
 * (occlusion), what light the walls and things around it give back and from which side (one bounce), and how much of each lamp it can see. The
 * shader reads the grid at the pixel, so corners, the floor under a bench and the shadow a table throws cost a few look-ups and no light of its own.
 */
export interface LightVolume {
  /** Cells along x, y, z; `slabs` grids stacked along z: bounce + openness, direction + daylight bounce, then four lamps in each. */
  size: readonly [number, number, number]; slabs: number; origin: readonly [number, number, number]; cell: number;
  /** Bounce light that 255 stands for (stored as a square root). */
  gain: number;
  data: Uint8Array;
}
const CELLS = 90000, MIN = 0.1, MAX = 0.16, MOST = 260000;

interface Scene { solid: Float32Array; red: Float32Array; green: Float32Array; blue: Float32Array }
/** Adds a mesh to the grid by its area: a wall fills a cell, a cord does not. */
function voxelise(g: PackedGeo, m: Float32Array | null, tint: ArrayLike<number> | null, n: readonly [number, number, number], o: readonly [number, number, number], h: number, s: Scene): void {
  const P = g.position, I = g.index, C = g.color, A = g.aSurf, [nx, ny, nz] = n, v = new Float64Array(9);
  for (let t = 0; t + 2 < I.length; t += 3) {
    if (A[I[t]! * 4 + 3]! > 0.25) continue; // lamps and their shades let light through
    for (let k = 0; k < 3; k++) { const i = I[t + k]! * 3, x = P[i]!, y = P[i + 1]!, z = P[i + 2]!; if (m) { v[k * 3] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!; v[k * 3 + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!; v[k * 3 + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!; } else { v[k * 3] = x; v[k * 3 + 1] = y; v[k * 3 + 2] = z; } }
    const ux = v[3]! - v[0]!, uy = v[4]! - v[1]!, uz = v[5]! - v[2]!, wx = v[6]! - v[0]!, wy = v[7]! - v[1]!, wz = v[8]! - v[2]!, cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx, area = 0.5 * Math.hypot(cx, cy, cz); if (area < 1e-7) continue;
    const longest = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (ux - wx) ** 2 + (uy - wy) ** 2 + (uz - wz) ** 2)), k = Math.max(1, Math.ceil(longest / (h * 0.6))), part = area / (k * k) / (h * h);
    const i0 = I[t]! * 3, r = C[i0]! * (tint ? tint[0]! : 1), gr = C[i0 + 1]! * (tint ? tint[1]! : 1), b = C[i0 + 2]! * (tint ? tint[2]! : 1);
    for (let a = 0; a < k; a++) for (let c = 0; c < k - a; c++) for (let q = 0; q < (c < k - a - 1 ? 2 : 1); q++) { // the middles of k x k equal triangles
      const e = (a + (q ? 2 / 3 : 1 / 3)) / k, f = (c + (q ? 2 / 3 : 1 / 3)) / k, x = Math.floor((v[0]! + e * ux + f * wx - o[0]) / h), y = Math.floor((v[1]! + e * uy + f * wy - o[1]) / h), z = Math.floor((v[2]! + e * uz + f * wz - o[2]) / h);
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue; const j = x + nx * (y + ny * z); s.solid[j]! += part; s.red[j]! += r * part; s.green[j]! += gr * part; s.blue[j]! += b * part;
    }
  }
}
/** Directions of the gather: the 26 neighbours of a cell. */
const DIRS: ReadonlyArray<readonly [number, number, number]> = Array.from({ length: 27 }, (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1] as const).filter((d) => d.some((v) => v !== 0)).map((d) => { const l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l] as const; });

/** `only`: names of instanced groups that move or are swapped at runtime stay out. */
export function bakeVolume(p: PackedPiece): LightVolume | null {
  if (!p.lamps.length || !p.room.index.length) return null;
  const P = p.room.position, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  const ext = lo.map((v, i) => hi[i]! - v), box = ext[0]! * ext[1]! * ext[2]!, h = Math.max(Math.cbrt(box / MOST), Math.min(MAX, Math.max(MIN, Math.cbrt(box / CELLS)))); // small rooms finely, halls no finer than they can be paid for
  const n = ext.map((v) => Math.min(480, Math.ceil(v / h) + 2)) as unknown as [number, number, number], [nx, ny, nz] = n, o = lo.map((v, i) => v - (n[i]! * h - ext[i]!) / 2) as unknown as [number, number, number], N = nx * ny * nz;
  const s: Scene = { solid: new Float32Array(N), red: new Float32Array(N), green: new Float32Array(N), blue: new Float32Array(N) };
  voxelise(p.room, null, null, n, o, h, s);
  for (const m of p.many) if (!m.name.startsWith('lit')) for (let i = 0; i < m.matrices.length / 16; i++) voxelise(m.geo, m.matrices.subarray(i * 16, i * 16 + 16), m.colors.subarray(i * 3, i * 3 + 3), n, o, h, s);
  const pass = new Float32Array(N); // how much gets through a cell
  for (let i = 0; i < N; i++) { const a = s.solid[i]!; if (a > 0) { s.red[i]! /= a; s.green[i]! /= a; s.blue[i]! /= a; } const t = Math.min(1, Math.max(0, (a - 0.3) / 0.8)); pass[i] = 1 - t * t * (3 - 2 * t); }
  /** What of a lamp's light reaches (x, y, z) from (tx, ty, tz), in cells. */
  const through = (x: number, y: number, z: number, tx: number, ty: number, tz: number): number => {
    const dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz), end = d - Math.max(1.4, 0.2 / h); let q = 1.15, t = 1;
    for (; q < end; q += 0.9) { const i = Math.floor(x + (dx / d) * q), j = Math.floor(y + (dy / d) * q), k = Math.floor(z + (dz / d) * q); if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) break; t *= pass[i + nx * (j + ny * k)]!; if (t < 0.03) return 0; }
    return t;
  };
  // only air that a lamp stands in, or that joins it, is ever looked at: the rest of the box is rock
  const inside = new Uint8Array(N), todo: number[] = []; for (const l of p.lamps) for (const e of [l.a, l.b ?? l.a]) { const c = e.map((v, i) => Math.min(n[i]! - 1, Math.max(0, Math.floor((v - o[i]!) / h)))); todo.push(c[0]! + nx * (c[1]! + ny * c[2]!)); }
  const seeds = new Set(todo);
  while (todo.length) { const i = todo.pop()!; if (inside[i]) continue; inside[i] = 1; if (pass[i]! < 0.35 && !seeds.has(i)) continue; const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny)); if (x > 0) todo.push(i - 1); if (x < nx - 1) todo.push(i + 1); if (y > 0) todo.push(i - nx); if (y < ny - 1) todo.push(i + nx); if (z > 0) todo.push(i - nx * ny); if (z < nz - 1) todo.push(i + nx * ny); }
  // the shader only looks beside surfaces: there every cell is worked out, in the open one in eight, for whatever moves through it
  let shell = new Uint8Array(N); for (let i = 0; i < N; i++) shell[i] = pass[i]! < 0.92 ? 1 : 0;
  for (const [st, len] of [[1, nx], [nx, ny], [nx * ny, nz]] as const) { const out = shell.slice(); for (let i = 0; i < N; i++) if (shell[i]) { const c = Math.floor(i / st) % len; for (const q of [-2, -1, 1, 2]) if (c + q >= 0 && c + q < len) out[i + q * st] = 1; } shell = out; }
  const work = new Uint8Array(N); for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) if (inside[i] && (shell[i] || !((x | y | z) & 1))) work[i] = 1;
  const fill = (g: Float32Array): void => { for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) if (inside[i] && !work[i]) g[i] = g[(x & ~1) + nx * ((y & ~1) + ny * (z & ~1))]!; };
  const L: ReadonlyArray<Lamp> = [...p.lamps, ...(p.glows ?? [])], K = p.lamps.length, idle = p.glows?.length ? new Float32Array(N) : null, seen = p.lamps.map(() => new Float32Array(N)), lit = [new Float32Array(N), new Float32Array(N), new Float32Array(N)], sky = new Float32Array(N);
  L.forEach((l, li) => {
    const a = l.a, b = l.b ?? l.a, line = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 0.05, out = seen[li] ?? idle!, reach = l.reach, soft = 0.07 / h, few = li >= K, from = (k: number): number => (few ? Math.max(0, Math.floor((Math.min(a[k]!, b[k]!) - reach - o[k]!) / h)) : 0), to = (k: number): number => (few ? Math.min(n[k]!, Math.ceil((Math.max(a[k]!, b[k]!) + reach - o[k]!) / h)) : n[k]!), X0 = from(0), X1 = to(0), Y0 = from(1), Y1 = to(1), Z0 = from(2), Z1 = to(2);
    for (let z = Z0; z < Z1; z++) for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
      const i = x + nx * (y + ny * z); if (!work[i]) continue; const px = o[0] + (x + 0.5) * h, py = o[1] + (y + 0.5) * h, pz = o[2] + (z + 0.5) * h;
      let u = 0; if (line) { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const; u = Math.min(1, Math.max(0, ((px - a[0]) * ab[0] + (py - a[1]) * ab[1] + (pz - a[2]) * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2))); }
      const gx = a[0] + (b[0] - a[0]) * u, gy = a[1] + (b[1] - a[1]) * u, gz = a[2] + (b[2] - a[2]) * u, d2 = (gx - px) ** 2 + (gy - py) ** 2 + (gz - pz) ** 2, w0 = Math.max(0, 1 - d2 / (reach * reach)); if (w0 <= 0) { out[i] = 1; continue; }
      const X = x + 0.5, Y = y + 0.5, Z = z + 0.5, tx = (gx - o[0]) / h, ty = (gy - o[1]) / h, tz = (gz - o[2]) / h; let v: number;
      if (line) { v = 0; for (const q of [-0.5, -0.25, 0, 0.25, 0.5]) { const g = Math.min(1, Math.max(0, u + q * Math.min(1, 1.2 / Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])))); v += through(X, Y, Z, (a[0] + (b[0] - a[0]) * g - o[0]) / h, (a[1] + (b[1] - a[1]) * g - o[1]) / h, (a[2] + (b[2] - a[2]) * g - o[2]) / h) / 5; } }
      else v = 0.5 * (through(X, Y, Z, tx + soft, ty, tz + soft) + through(X, Y, Z, tx - soft, ty, tz - soft));
      out[i] = v; if (v < 0.01 || pass[i]! > 0.9) continue;
      let w = (w0 * w0 * l.power * v) / (d2 + 0.12); if (l.cut) { const c = (gy - py) / Math.sqrt(d2), t = Math.min(1, Math.max(0, (c - l.cut + 0.24) / 0.44)); w *= 0.05 + 0.95 * t * t * (3 - 2 * t); }
      if (l.sky) sky[i]! += w * 0.5; else for (let k = 0; k < 3; k++) lit[k]![i]! += w * l.color[k]! * 0.5;
    }
  });
  // solid cells are seen from beside them: they take the light of the air next to them
  const near = [1, -1, nx, -nx, nx * ny, -nx * ny], far = Math.max(6, Math.round(2.6 / h)), rim = 1.1 / h, half: Float32Array[] = Array.from({ length: 8 }, () => new Float32Array(N)); let top = 1e-3;
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = x + nx * (y + ny * z); if (!work[i] || pass[i]! < 0.35) continue;
    let open = 0, r = 0, g = 0, b = 0, sk = 0, dx = 0, dy = 0, dz = 0, all = 0;
    for (const d of DIRS) {
      let t = 1, shut = 0;
      for (let q = 1; q <= far; q += q < 6 ? 1 : 2) {
        const X = Math.floor(x + 0.5 + d[0] * q), Y = Math.floor(y + 0.5 + d[1] * q), Z = Math.floor(z + 0.5 + d[2] * q); if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) { shut += t * Math.max(0, 1 - q / rim); break; }
        const j = X + nx * (Y + ny * Z), stop = t * (1 - pass[j]!); if (stop <= 0) continue;
        shut += stop * Math.max(0, 1 - q / rim); const lr = s.red[j]! * lit[0]![j]! * stop, lg = s.green[j]! * lit[1]![j]! * stop, lb = s.blue[j]! * lit[2]![j]! * stop, m = 0.3 * lr + 0.6 * lg + 0.1 * lb; r += lr; g += lg; b += lb; sk += (0.3 * s.red[j]! + 0.6 * s.green[j]! + 0.1 * s.blue[j]!) * sky[j]! * stop; dx += d[0] * m; dy += d[1] * m; dz += d[2] * m; all += m;
        t -= stop; if (t < 0.05) break;
      }
      open += 1 - shut;
    }
    const k = 1 / DIRS.length; half[0]![i] = r * k; half[1]![i] = g * k; half[2]![i] = b * k; half[3]![i] = Math.min(1, (open * k) * 1.55); if (all > 0) { half[4]![i] = dx / all; half[5]![i] = dy / all; half[6]![i] = dz / all; } half[7]![i] = sk * k; top = Math.max(top, r * k, g * k, b * k, sk * k);
  }
  for (const grid of [...half, ...seen]) { fill(grid); // spread from air into the solid beside it, twice
    for (let turn = 0; turn < 2; turn++) { const src = grid.slice(); for (let i = 0; i < N; i++) if (pass[i]! < 0.35 && (turn === 0 || src[i] === -1)) { let v = 0, c = 0; for (const q of near) { const j = i + q; if (j < 0 || j >= N || (turn === 0 ? pass[j]! < 0.35 : src[j] === -1)) continue; v += src[j]!; c++; } grid[i] = c ? v / c : -1; } }
    for (let i = 0; i < N; i++) if (grid[i] === -1) grid[i] = 0;
  }
  const soften = (g: Float32Array): void => { // shadows of a coarse grid have steps: one pass of 1-2-1 each way takes them out
    for (const [st, len] of [[1, nx], [nx, ny], [nx * ny, nz]] as const) { const src = g.slice(); for (let i = 0; i < N; i++) { const c = Math.floor(i / st) % len; g[i] = 0.5 * src[i]! + 0.25 * (src[c > 0 ? i - st : i]! + src[c < len - 1 ? i + st : i]!); } }
  };
  for (const g of seen) { soften(g); } for (const g of half) soften(g);
  const slabs = 2 + Math.ceil(K / 4), data = new Uint8Array(N * 4 * slabs), root = (v: number): number => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v / top))));
  for (let i = 0; i < N; i++) {
    const a = i * 4, b = (N + i) * 4; data[a] = root(half[0]![i]!); data[a + 1] = root(half[1]![i]!); data[a + 2] = root(half[2]![i]!); data[a + 3] = Math.round(255 * half[3]![i]!);
    for (let k = 0; k < 3; k++) data[b + k] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, half[4 + k]![i]!))); data[b + 3] = root(half[7]![i]!);
    seen.forEach((v, l) => { data[((2 + (l >> 2)) * N + i) * 4 + (l & 3)] = Math.round(255 * Math.min(1, v[i]!)); });
  }
  return { size: n, slabs, origin: o, cell: h, gain: top, data };
}

/** The volume as uniforms of a rig; without one the shader falls back to even bounce light. */
export function volumeUniforms(v: LightVolume | null | undefined): { uShVol: THREE.IUniform<THREE.Data3DTexture | null>; uShVo: THREE.IUniform<THREE.Vector4>; uShVd: THREE.IUniform<THREE.Vector4>; uShVe: THREE.IUniform<THREE.Vector2> } {
  if (!v) return { uShVol: { value: null }, uShVo: { value: new THREE.Vector4(0, 0, 0, 1) }, uShVd: { value: new THREE.Vector4(1, 1, 1, 0) }, uShVe: { value: new THREE.Vector2() } };
  const t = new THREE.Data3DTexture(v.data as Uint8Array<ArrayBuffer>, v.size[0], v.size[1], v.size[2] * v.slabs); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 4; t.name = 'shelterVolume'; t.needsUpdate = true;
  t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; t.onUpdate = null; }; // the card has it
  return { uShVol: { value: t }, uShVo: { value: new THREE.Vector4(...v.origin, v.cell) }, uShVd: { value: new THREE.Vector4(...v.size, v.slabs) }, uShVe: { value: new THREE.Vector2(v.gain, 1) } };
}
export const VOLUME_GLSL = /* glsl */ `
uniform highp sampler3D uShVol; uniform vec4 uShVo, uShVd; uniform vec2 uShVe;
float shAo = 1.0; vec3 shBack = vec3(0.0), shFrom = vec3(0.0); vec4 shLamps[3] = vec4[3](vec4(1.0), vec4(1.0), vec4(1.0));
vec4 shVs(vec3 g, float k) { return texture(uShVol, vec3(g.xy / uShVd.xy, (clamp(g.z, 0.5, uShVd.z - 0.5) + k * uShVd.z) / (uShVd.z * uShVd.w))); }
/** Reads the room's grid beside the surface at p, a cell out along its normal. */
void shVolume(vec3 p, vec3 n) {
  if (uShVd.w < 0.5) return; vec3 g = (p - uShVo.xyz) / uShVo.w + n * 0.95; vec4 a = shVs(g, 0.0), b = shVs(g, 1.0);
  shAo = a.a; shFrom = b.xyz * 2.0 - 1.0; shBack = (a.rgb * a.rgb + b.a * b.a * uShVe.y) * uShVe.x;
  for (int k = 0; k < 3; k++) if (float(k) + 2.0 < uShVd.w - 0.5) shLamps[k] = shVs(g, float(k) + 2.0);
}
float shSeen(int i) { return i < 12 ? shLamps[i / 4][i - 4 * (i / 4)] : 1.0; }
/** Bounce light on a surface facing n. */
vec3 shBounce(vec3 n, float near) {
  if (uShVd.w < 0.5) return uShAmb * (0.12 + near) * (0.8 + 0.2 * n.y);
  return uShAmb * (0.32 + 0.6 * near) * mix(shAo, 1.0, 0.12) * mix(shAo, 1.0, 0.5) * (0.85 + 0.15 * n.y) + shBack * max(0.25, 1.0 + 1.5 * dot(n, shFrom)) * 5.5; }
float shShine() { return uShVd.w < 0.5 ? 1.0 : clamp(0.15 + 0.95 * shAo, 0.0, 1.0); }`;
