import * as THREE from 'three';
import type { Acc, V2, V3 } from './kit';
import { vadd, vcross, vnorm, vscale, vsub } from './kit';
import { mix, resample, smoothstep } from './organic';
import { plantClock, tick } from './foliage';

/**
 * Moving water for the Grove (Phase 3 Task 5): a carved stone runnel swept along a plan curve with small weirs, its
 * water, a thin fall from a bronze lip; and the steam off a teapot for the Atrium's tea table. All motion lives in the
 * shaders, on the shared plant clock; nothing here needs an update call. No lights.
 */

const NOISE = /* glsl */ `
float whash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(whash(i), whash(i + vec2(1.0, 0.0)), f.x), mix(whash(i + vec2(0.0, 1.0)), whash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

let waterMat: THREE.MeshStandardMaterial | null = null;
/**
 * Clear shallow water. uv = (metres across, metres along the flow); `aFlow` = (speed, whiteness). Ripples are two
 * noise fields carried down the stream, compressed where it quickens; it whitens over a weir and mirrors at a glance.
 */
export function waterMaterial(): THREE.MeshStandardMaterial {
  if (waterMat) return waterMat;
  const m = new THREE.MeshStandardMaterial({ name: 'asset:water', color: 0x24301f, roughness: 0.07, metalness: 0, transparent: true, opacity: 1, depthWrite: false, envMapIntensity: 1.5 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = plantClock;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFlow;\nattribute vec3 aDir;\nvarying vec2 vFlow;\nvarying vec2 vWuv;\nvarying vec3 vDir;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;\nvWuv = uv;\nvDir = normalize(normalMatrix * aDir);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec2 vFlow;\nvarying vec2 vWuv;\nvarying vec3 vDir;\n${NOISE}
float ripple(vec2 q) {
  float t = uTime;
  // quick water draws its ripples out along the stream
  float a = wnoise(vec2(q.x * 21.0 + sin(q.y * 5.0) * 0.5, q.y * 9.0 - t * 1.9));
  float b = wnoise(vec2(q.x * 44.0 + 7.0, q.y * 25.0 - t * 3.1));
  float c = wnoise(vec2(q.x * 7.0 - 3.0, q.y * 5.0 - t * 0.7));
  return a * 0.5 + b * 0.22 + c * 0.6;
}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float wH = ripple(vWuv);
{
  const float E = 0.006;
  float amp = 0.0042 + 0.012 * vFlow.y * (1.0 - step(2.0, vFlow.x) * 0.8);
  float hx = (ripple(vWuv + vec2(E, 0.0)) - wH) / E * amp;
  float hy = (ripple(vWuv + vec2(0.0, E)) - wH) / E * amp;
  vec3 along = normalize(vDir - normal * dot(vDir, normal));
  vec3 across = cross(along, normal);
  normal = normalize(normal - along * hy - across * hx);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
float falling = step(2.0, vFlow.x); // a sheet in the air, not a stream in its bed
float foam = smoothstep(0.42, 0.85, wnoise(vec2(vWuv.x * 60.0, vWuv.y * 11.0 - uTime * 4.0)) * 0.6 + wnoise(vec2(vWuv.x * 24.0, vWuv.y * 30.0 - uTime * 3.0)) * 0.55);
float threads = smoothstep(0.3, 0.95, wnoise(vec2(vWuv.x * 95.0, vWuv.y * 3.2 - uTime * 3.4)) * 0.62 + wnoise(vec2(vWuv.x * 230.0, vWuv.y * 6.0 - uTime * 5.2)) * 0.42);
float white = vFlow.y * mix(foam, threads, falling);
roughnessFactor = mix(roughnessFactor, 0.7, white);
diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.34, 0.38, 0.35), falling), vec3(0.8, 0.83, 0.79), white);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  float fres = 0.02 + 0.98 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
  diffuseColor.a = clamp(mix(0.42, 0.1, falling) + 0.55 * fres + 0.55 * white, 0.0, 1.0);
}
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'flagshipWater';
  waterMat = m;
  return m;
}

export interface RunnelSpec {
  /** Plan centre line: x, z, half-width of the water, water level (train-local y). It ends in a round pool. */
  path: [number, number, number, number][];
  /** Stone wall thickness and how far it stands above the water. */
  wall: number;
  freeboard: number;
  /** Depth of the water. */
  depth: number;
}
/** One station along the runnel: centre, unit tangent and right-hand vector (plan), half-width, level, distance, drop per metre. */
export interface RunnelStation {
  x: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  half: number;
  y: number;
  s: number;
  slope: number;
}
export function runnelStations(spec: RunnelSpec, step = 0.12): RunnelStation[] {
  // levels step, they are not splined: resample the plan curve, then ease each drop over a couple of hands' width
  const pts = resample(spec.path.map(([x, z, h], k) => [x, 0, z, h, k]), step);
  const n = pts.length;
  const out: RunnelStation[] = [];
  let s = 0;
  for (let k = 0; k < n; k++) {
    const p = pts[k]!, a = pts[Math.max(0, k - 1)]!, b = pts[Math.min(n - 1, k + 1)]!;
    if (k) s += Math.hypot(p[0]! - a[0]!, p[2]! - a[2]!);
    const l = Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!) || 1;
    const tx = (b[0]! - a[0]!) / l, tz = (b[2]! - a[2]!) / l;
    const i = Math.max(0, Math.min(spec.path.length - 2, Math.floor(p[4]!)));
    out.push({ x: p[0]!, z: p[2]!, tx, tz, rx: -tz, rz: tx, half: p[3]!, y: mix(spec.path[i]![3], spec.path[i + 1]![3], smoothstep(0.42, 0.6, p[4]! - i)), s, slope: 0 });
  }
  out.forEach((o, k) => {
    const a = out[Math.max(0, k - 1)]!, b = out[Math.min(n - 1, k + 1)]!;
    o.slope = (a.y - b.y) / Math.max(1e-6, b.s - a.s);
  });
  return out;
}

/** A point of a kerb line: the water's edge, the unit vector away from the water, the water level. */
export interface EdgePoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
  y: number;
}
/** The water's edge: down the right bank, round the pool's end, back up the left bank. */
export function runnelEdge(st: readonly RunnelStation[]): { right: EdgePoint[]; end: EdgePoint[]; left: EdgePoint[] } {
  const bank = (side: number): EdgePoint[] =>
    st.map((q, k) => {
      const a = st[Math.max(0, k - 1)]!, b = st[Math.min(st.length - 1, k + 1)]!;
      const dh = (b.half - a.half) / Math.max(1e-6, b.s - a.s);
      const l = Math.hypot(1, dh);
      return { x: q.x + side * q.rx * q.half, z: q.z + side * q.rz * q.half, nx: (side * q.rx - q.tx * dh) / l, nz: (side * q.rz - q.tz * dh) / l, y: q.y };
    });
  const e = st[st.length - 1]!;
  const end: EdgePoint[] = [];
  const N = 18;
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI;
    const nx = e.rx * Math.cos(a) + e.tx * Math.sin(a), nz = e.rz * Math.cos(a) + e.tz * Math.sin(a);
    end.push({ x: e.x + nx * e.half, z: e.z + nz * e.half, nx, nz, y: e.y });
  }
  return { right: bank(1), end, left: bank(-1).reverse() };
}

/** A stone kerb swept along an edge line: inner face, rounded top, carved outer face down to `foot` (`belly` off: plain, where the garden covers it). */
export function kerbStone(acc: Acc, edge: readonly EdgePoint[], spec: Pick<RunnelSpec, 'wall' | 'freeboard' | 'depth'>, foot: number, tile: number, inner = true, belly = true): void {
  const { wall: w, freeboard: f, depth: d } = spec;
  const r = Math.min(0.036, w / 2 - 0.004);
  // (offset from the water's edge, height over the water, normal out, normal up)
  const prof: [number, number, number, number][] = [];
  if (inner) prof.push([0, -d, -1, 0]);
  for (let k = 0; k <= 5; k++) {
    const a = Math.PI - (k / 5) * (Math.PI / 2);
    prof.push([r + r * Math.cos(a), f - r + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  for (let k = 0; k <= 5; k++) {
    const a = Math.PI / 2 - (k / 5) * (Math.PI / 2);
    prof.push([w - r + r * Math.cos(a), f - r + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  // carved outer face: a cavetto under the kerb, a long soft belly, a recessed foot
  const down = (o: number, y: number, nx: number, ny: number): void => { prof.push([o, y, nx, ny]); };
  down(w - 0.004, f - 0.055, 0.85, -0.52);
  down(w - 0.022, f - 0.072, 0.75, -0.66);
  down(w - 0.026, f - 0.088, 1, 0.05);
  down(w - 0.02, f - 0.13, 0.98, 0.2);
  // below that, rows sit at shares of the height left to the floor (the kerb steps down over the weirs, the floor does not)
  const cove = f - 0.13;
  const share: number[] = prof.map(() => NaN);
  if (belly) for (const [o, t, nx, ny] of [[w - 0.004, 0.3, 0.995, 0.1], [w, 0.52, 1, 0], [w - 0.008, 0.76, 0.98, -0.2], [w - 0.03, 0.9, 0.75, -0.66]] as const) {
    prof.push([o, 0, nx, ny]);
    share.push(t);
  }
  prof.push([w - (belly ? 0.04 : 0.02), 0, 1, 0]);
  share.push(1);
  let s = 0;
  for (let k = 0; k + 1 < edge.length; k++) {
    const a = edge[k]!, b = edge[k + 1]!;
    const ds = Math.hypot(b.x - a.x, b.z - a.z);
    const at = (e: EdgePoint, i: number): V3 => {
      const [o, h] = prof[i]!;
      const t = share[i]!;
      return [e.x + e.nx * o, Number.isNaN(t) ? e.y + h : mix(e.y + cove, foot, t), e.z + e.nz * o];
    };
    const nor = (e: EdgePoint, q: [number, number, number, number]): V3 => vnorm([e.nx * q[2], q[3], e.nz * q[2]]);
    let v = 0;
    for (let j = 0; j + 1 < prof.length; j++) {
      const p = prof[j]!, q = prof[j + 1]!;
      const pts = [at(a, j), at(b, j), at(b, j + 1), at(a, j + 1)];
      const len = Math.hypot(pts[3]![0] - pts[0]![0], pts[3]![1] - pts[0]![1], pts[3]![2] - pts[0]![2]);
      const ns = [nor(a, p), nor(b, p), nor(b, q), nor(a, q)];
      if (len > 1e-6) acc.uvPoly(pts, [[s / tile, v / tile], [(s + ds) / tile, v / tile], [(s + ds) / tile, (v + len) / tile], [s / tile, (v + len) / tile]], vadd(vadd(ns[0]!, ns[1]!), vadd(ns[2]!, ns[3]!)), ns);
      v += len;
    }
    s += ds;
  }
}

/** The runnel's bed, `below` metres under its water. */
export function runnelBed(acc: Acc, st: readonly RunnelStation[], below: number, tile: number): void {
  const at = (q: RunnelStation, e: number): V3 => [q.x + e * q.rx * q.half, q.y - below, q.z + e * q.rz * q.half];
  for (let k = 0; k + 1 < st.length; k++) {
    const pts = [at(st[k]!, -1), at(st[k + 1]!, -1), at(st[k + 1]!, 1), at(st[k]!, 1)];
    acc.uvPoly(pts, pts.map((p): V2 => [p[0] / tile, p[2] / tile]), [0, 1, 0]);
  }
  const { end } = runnelEdge(st);
  const e = st[st.length - 1]!;
  const y = e.y - below;
  for (let k = 0; k + 1 < end.length; k++) {
    const pts: V3[] = [[e.x, y, e.z], [end[k]!.x, y, end[k]!.z], [end[k + 1]!.x, y, end[k + 1]!.z]];
    acc.uvPoly(pts, pts.map((p): V2 => [p[0] / tile, p[2] / tile]), [0, 1, 0]);
  }
}

/** The water surface over the stations, with its round end. */
export function runnelWater(st: readonly RunnelStation[]): THREE.BufferGeometry {
  const p: number[] = [], u: number[] = [], fl: number[] = [], dir: number[] = [], idx: number[] = [], nr: number[] = [];
  const M = 6;
  st.forEach((q, k) => {
    const nxt = st[Math.min(st.length - 1, k + 1)]!, prv = st[Math.max(0, k - 1)]!;
    const t = vnorm([nxt.x - prv.x, nxt.y - prv.y, nxt.z - prv.z]);
    const n = vnorm(vcross([q.rx, 0, q.rz], t));
    const up = n[1] < 0 ? vscale(n, -1) : n;
    // white over a weir and for a hand's width of tail below it
    let tail = 0;
    for (let j = 1; j <= 5; j++) tail = Math.max(tail, smoothstep(0.05, 0.4, st[Math.max(0, k - j)]!.slope) * (1 - j / 6));
    const white = Math.max(smoothstep(0.05, 0.35, q.slope), 0.75 * tail);
    for (let j = 0; j <= M; j++) {
      const o = (j / M) * 2 - 1;
      p.push(q.x + q.rx * q.half * o, q.y, q.z + q.rz * q.half * o);
      nr.push(up[0], up[1], up[2]);
      u.push(q.half * o, q.s);
      fl.push(1, white);
      dir.push(t[0], t[1], t[2]);
    }
  });
  for (let k = 0; k + 1 < st.length; k++) for (let j = 0; j < M; j++) {
    const a = k * (M + 1) + j;
    idx.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2);
  }
  const e = st[st.length - 1]!;
  const { end } = runnelEdge(st);
  const c = p.length / 3;
  const put = (x: number, z: number): void => {
    const dx = x - e.x, dz = z - e.z;
    p.push(x, e.y, z);
    nr.push(0, 1, 0);
    u.push(dx * e.rx + dz * e.rz, e.s + dx * e.tx + dz * e.tz);
    fl.push(1, 0);
    dir.push(e.tx, 0, e.tz);
  };
  put(e.x, e.z);
  for (const q of end) put(q.x, q.z);
  for (let k = 0; k + 1 < end.length; k++) idx.push(c, c + 1 + k, c + 2 + k);
  // orient every triangle upward
  for (let i = 0; i < idx.length; i += 3) {
    const v = [0, 1, 2].map((k) => idx[i + k]! * 3).map((k): V3 => [p[k]!, p[k + 1]!, p[k + 2]!]);
    if (vcross(vsub(v[1]!, v[0]!), vsub(v[2]!, v[0]!))[1] < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  }
  return waterGeometry(p, nr, u, fl, dir, idx);
}

function waterGeometry(p: number[], n: number[], u: number[], fl: number[], dir: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 2));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function waterMesh(name: string, g: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.Mesh(g, waterMaterial());
  m.name = name;
  m.userData = { mat: 'asset:water', bake: 'vertex' };
  m.renderOrder = 1;
  m.onBeforeRender = tick;
  return m;
}

/** A thin, glassy fall from a lip: from (x0..x1, y1, z) down to y0, thrown `throwOut` metres along +z. */
export function waterFall(name: string, x0: number, x1: number, y0: number, y1: number, z: number, throwOut: number): THREE.Mesh {
  const NX = 14, NY = 18;
  const p: number[] = [], u: number[] = [], fl: number[] = [], dir: number[] = [], idx: number[] = [], n: number[] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const t = j / NY, s = i / NX;
    const pinch = 1 - 0.14 * t; // surface tension draws a sheet in as it falls
    const xm = (x0 + x1) / 2;
    p.push(xm + (mix(x0, x1, s) - xm) * pinch, mix(y1, y0, t * t * 0.55 + t * 0.45), z + throwOut * Math.sqrt(t) + 0.004 * Math.sin(s * 19));
    n.push(0, 0, 1);
    u.push(s * (x1 - x0), t * (y1 - y0) * 0.6);
    fl.push(3, 0.28 + 0.6 * t * t);
    dir.push(0, -1, 0.1);
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i;
    idx.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2);
  }
  const g = waterGeometry(p, n, u, fl, dir, idx);
  g.computeVertexNormals();
  return waterMesh(name, g);
}

// ------------------------------------------------------------------------------------------------ steam
/**
 * Steam off a spout or a cup: one upright sheet that turns to face the viewer, a wisp drawn from two rising noise
 * fields that curls, thins and fades. Origin at the mouth; `height` metres tall. One draw call, no update needed.
 */
export function buildTeaSteam(height = 0.42, width = 0.2, strength = 1): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0);
  const m = new THREE.ShaderMaterial({
    name: 'asset:steam',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: plantClock, uSize: { value: new THREE.Vector2(width, height) }, uStrength: { value: strength }, uColor: { value: new THREE.Color(1.0, 0.93, 0.82) } },
    vertexShader: /* glsl */ `
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 toCam = cameraPosition - o;
  vec3 side = normalize(vec3(toCam.z, 0.0, -toCam.x));
  vec3 p = o + side * position.x * uSize.x + vec3(0.0, position.y * uSize.y, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform float uStrength;
uniform vec3 uColor;
varying vec2 vUv;
${NOISE}
void main() {
  float y = vUv.y;
  float t = uTime;
  // the column wanders more the higher it gets
  float wander = (wnoise(vec2(y * 2.6 - t * 0.55, 3.1)) - 0.5) * 0.62 * y + (wnoise(vec2(y * 6.5 - t * 0.9, 9.7)) - 0.5) * 0.2 * y;
  float x = (vUv.x - 0.5) * 2.0 - wander;
  float w = mix(0.13, 0.7, pow(y, 0.75));
  float body = exp(-x * x / (w * w) * 2.4);
  // threads within it
  float n = wnoise(vec2(x * 4.2 / (0.35 + y), y * 5.0 - t * 1.05)) * 0.6 + wnoise(vec2(x * 9.0 / (0.35 + y) + 4.0, y * 10.0 - t * 1.6)) * 0.4;
  float threads = smoothstep(0.34, 0.8, n);
  float fade = smoothstep(0.0, 0.16, y) * pow(1.0 - y, 1.2);
  float edge = smoothstep(1.0, 0.7, abs(vUv.x - 0.5) * 2.0);
  float a = body * mix(0.16, 1.0, threads) * fade * edge * 0.55 * uStrength;
  gl_FragColor = vec4(uColor, a);
}`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'teaSteam';
  mesh.userData = { mat: 'asset:steam', bake: 'vertex', noShadow: true };
  mesh.renderOrder = 3;
  // the shader places the sheet itself: cull by its real extent, not the unit quad's
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.max(height, width));
  mesh.onBeforeRender = tick;
  return mesh;
}
