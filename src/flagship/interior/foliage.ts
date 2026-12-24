import * as THREE from 'three';
import type { MaterialLibrary } from '../../core/types';
import type { V2, V3 } from './kit';
import { vadd, vcross, vdot, vnorm, vscale, vsub } from './kit';
import { FLAGSHIP_ROOF_SUN, Mesher, clamp01, mix, noise3, resample, rng, skin, smoothstep } from './organic';

/**
 * Living things for the interior (Phase 3 Task 5): maple leaves, ferns, trailing ivy, moss and the Atrium's flowers.
 * Every leaf is a small folded mesh, never a card, drawn instanced in cells with up to three levels of detail.
 *
 * Bake contract: leaves carry `userData.bake = 'leaf'` and `userData.mat = 'asset:*'`; instance matrices are in the
 * section's own frame (every mesh's world transform is the identity until the train places it). All levels of one cell
 * share the same instance attributes in the same order (the far level draws a leading share of them, larger), so light
 * baked for one level fits the others. A light tracer should let only `userData.occluder` levels block light (the far
 * one: same coverage, ~1/20 of the triangles); counting every level would shade the crown three times over.
 *
 * Until a bake drives them, leaves light themselves: each knows its share of the roof sun and of the sky (`aLight`,
 * found when the plant is built), and its sunlit side shines, or its far side glows, from FLAGSHIP_ROOF_SUN.
 * `leafLive.value` fades that out (1 raw .. 0 baked light only).
 */
export const leafLive = { value: 1 };
const leafSunDir = { value: new THREE.Vector3(...FLAGSHIP_ROOF_SUN.direction) };
/** Irradiance of the golden sun at full visibility (the scene's sun: 8.5 x its warm colour). */
const leafSunColor = { value: new THREE.Color(8.5, 6.12, 3.57) };
const clock = { value: 0 };
/** Shared by every plant and water surface: advances on real time as soon as something using it is drawn. */
export function tick(): void {
  clock.value = performance.now() / 1000;
}
export const plantClock = clock;

export interface LeafLook {
  name: string;
  roughness: number;
  /** Multiplies the leaf colour for light coming through (thin, saturated). */
  through: V3;
  /** Colour multiplier along the midrib. */
  vein: V3;
  /** Metres of idle sway per unit of leaf at its tip. */
  sway: number;
}

/** Leaf material: per-instance colour, midrib, light from behind and a barely-there sway. */
export function leafMaterial(o: LeafLook): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: o.name, color: 0xffffff, roughness: o.roughness, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  const through = { value: new THREE.Vector3(...o.through) };
  const vein = { value: new THREE.Vector3(...o.vein) };
  const sway = { value: o.sway };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uLeafSunDir: leafSunDir, uLeafSunColor: leafSunColor, uLeafLive: leafLive, uLeafTime: clock, uThrough: through, uVein: vein, uSway: sway });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aLeaf;\nattribute vec2 aLight;\nuniform float uLeafTime;\nuniform float uSway;\nvarying vec2 vLeaf;\nvarying vec2 vLight;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLeaf = aLeaf;
vLight = aLight;
#ifdef USE_INSTANCING
{
  float ph = dot(instanceMatrix[3].xyz, vec3(2.1, 1.3, 1.7));
  float idle = sin(uLeafTime * 0.9 + ph) * 0.6 + sin(uLeafTime * 2.3 + ph * 7.0) * 0.4;
  transformed.y += idle * uSway * aLeaf.y * aLeaf.y;
}
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLeafSunDir;\nuniform vec3 uLeafSunColor;\nuniform float uLeafLive;\nuniform vec3 uThrough;\nuniform vec3 uVein;\nvarying vec2 vLeaf;\nvarying vec2 vLight;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float rib = smoothstep(0.88, 1.0, vLeaf.x);
  diffuseColor.rgb *= mix(0.86, 1.06, vLeaf.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uVein, rib * 0.7);
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
  // deep in the plant the sky is hidden by its neighbours
  reflectedLight.indirectDiffuse *= mix(1.0, mix(0.42, 1.0, vLight.y), uLeafLive);
  reflectedLight.indirectSpecular *= mix(1.0, mix(0.15, 1.0, vLight.y), uLeafLive);
  float ndl = dot(normal, normalize((viewMatrix * vec4(uLeafSunDir, 0.0)).xyz));
  vec3 sunE = uLeafSunColor * (uLeafLive * vLight.x);
  // the side facing the sun reflects; the far side glows with what comes through the blade
  reflectedLight.directDiffuse += RECIPROCAL_PI * sunE * (diffuseColor.rgb * max(ndl, 0.0) + diffuseColor.rgb * uThrough * max(-ndl, 0.0));
}`,
      );
  };
  m.customProgramCacheKey = () => 'flagshipLeaf';
  return m;
}

// ------------------------------------------------------------------------------------------------ leaf geometry
/** Flat-shaded triangles with the leaf attributes: rib (1 on the midrib) and t (0 at the stalk, 1 at the tip). */
class LeafGeo {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly a: number[] = [];
  /** Each vertex: position, rib, t. Oriented so the upper face looks along `up`. */
  tri(q: [V3, number, number][], up: V3 = [0, 1, 0]): void {
    let nn = vcross(vsub(q[1]![0], q[0]![0]), vsub(q[2]![0], q[0]![0]));
    let v = q;
    if (vdot(nn, up) < 0) {
      v = [q[0]!, q[2]!, q[1]!];
      nn = vscale(nn, -1);
    }
    nn = vnorm(nn);
    for (const [p, rib, t] of v) {
      this.p.push(p[0], p[1], p[2]);
      this.n.push(nn[0], nn[1], nn[2]);
      this.a.push(rib, t);
    }
  }
  /** `smooth`: average the normals where facets meet (petals). */
  build(smooth = false): THREE.BufferGeometry {
    if (smooth) {
      const key = (k: number): string => `${Math.round(this.p[k]! * 1e4)},${Math.round(this.p[k + 1]! * 1e4)},${Math.round(this.p[k + 2]! * 1e4)}`;
      const sum = new Map<string, V3>();
      for (let k = 0; k < this.p.length; k += 3) sum.set(key(k), vadd(sum.get(key(k)) ?? [0, 0, 0], [this.n[k]!, this.n[k + 1]!, this.n[k + 2]!]));
      for (let k = 0; k < this.p.length; k += 3) {
        const v = vnorm(sum.get(key(k))!);
        for (let j = 0; j < 3; j++) this.n[k + j] = v[j]!;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((this.p.length / 3) * 2), 2));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.a, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/** Seven lobes of Acer palmatum: angle off the middle lobe (deg), length, half-width. */
const LOBES: [number, number, number][] = [[-126, 0.4, 0.062], [-84, 0.7, 0.098], [-42, 0.93, 0.125], [0, 1, 0.135], [41, 0.95, 0.125], [83, 0.71, 0.098], [127, 0.41, 0.062]];
/**
 * A palmate leaf, unit = its middle lobe: +z the tip, +y the upper face. Every lobe folds up from its midrib and bends
 * down toward a drawn-out tip. detail 2: 44 triangles with the stalk; 1: 14; 0: a 6-triangle star (drawn larger, for
 * distance). `scale` enlarges a leaf that stands in for its neighbours; `lobes` 5 drops the two small back lobes.
 */
export function mapleLeafGeometry(detail: 0 | 1 | 2, scale = 1, lobes: 5 | 7 = 7): THREE.BufferGeometry {
  const g = new LeafGeo();
  const at = (deg: number, r: number, off = 0, lift = 0): V3 => {
    const a = (deg * Math.PI) / 180;
    return [scale * (Math.sin(a) * r + Math.cos(a) * off), scale * (lift - 0.17 * r * r), scale * (Math.cos(a) * r - Math.sin(a) * off)];
  };
  if (detail === 0) {
    const k = 1.72;
    for (const [d, l] of [[-72, 0.8], [0, 1], [72, 0.8]] as const) {
      const w = 0.2;
      for (const e of [-1, 1]) g.tri([[at(d, 0, 0), 1, 0], [vscale(at(d, l * 0.42, e * w, 0.05), k), 0, 0.4], [vscale(at(d, l), k), 1, 1]]);
    }
    return g.build();
  }
  const c: V3 = [0, 0, 0];
  const sinus = (i: number): V3 => {
    if (i < 0) return at(-160, 0.09, 0, 0.02);
    if (i >= LOBES.length - 1) return at(160, 0.09, 0, 0.02);
    const [a, la] = LOBES[i]!;
    const [b, lb] = LOBES[i + 1]!;
    return at((a + b) / 2, 0.27 * Math.min(la, lb) + 0.04, 0, 0.035);
  };
  LOBES.forEach(([d, l, w], i) => {
    if (lobes === 5 && (i === 0 || i === LOBES.length - 1)) return;
    const tip = at(d, l, 0, -0.03);
    for (const e of [-1, 1] as const) {
      const s = sinus(e < 0 ? i - 1 : i);
      if (detail === 1) {
        g.tri([[c, 1, 0], [vadd(s, vscale(vsub(at(d, l * 0.5, e * w), s), 0.6)), 0, 0.35], [tip, 1, l]]);
        continue;
      }
      const mid = at(d, l * 0.52, 0, 0);
      const edge = at(d, l * 0.5, e * w, 0.05);
      g.tri([[c, 1, 0], [s, 0, 0.27], [mid, 1, l * 0.52]]);
      g.tri([[s, 0, 0.27], [edge, 0, l * 0.5], [mid, 1, l * 0.52]]);
      g.tri([[edge, 0, l * 0.5], [tip, 1, l], [mid, 1, l * 0.52]]);
    }
  });
  if (detail === 2) {
    const e: V3 = [0, 0.09, -0.62];
    g.tri([[[-0.018, 0, 0.02], 1, 0], [[0.018, 0, 0.02], 1, 0], [e, 1, 0]]);
    g.tri([[[0, -0.018, 0.02], 1, 0], [[0, 0.018, 0.02], 1, 0], [e, 1, 0]], [1, 0, 0]);
  }
  return g.build();
}

/** The bending midline of a frond: starts `a0` above the horizontal (+z), curls to `a1`; unit length. */
function frondLine(a0: number, a1: number, n: number): { p: V3; t: V3; u: V3 }[] {
  const out: { p: V3; t: V3; u: V3 }[] = [];
  let p: V3 = [0, 0, 0];
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    const a = a0 + (a1 - a0) * f ** 1.25;
    const t: V3 = [0, Math.sin(a), Math.cos(a)];
    out.push({ p, t, u: [0, Math.cos(a), -Math.sin(a)] });
    p = vadd(p, vscale(t, 1 / n));
  }
  return out;
}

/**
 * A sword-fern frond, unit length: paired, folded pinnae tapering to the tip, set forward and drooping off a bending
 * stalk. detail 2: 4 triangles a pinna; 1: 2; 0: the outline as a folded strip.
 */
export function fernFrondGeometry(detail: 0 | 1 | 2, o: { pairs: number; width: number; a0: number; a1: number; blunt?: number }): THREE.BufferGeometry {
  const g = new LeafGeo();
  const n = detail === 0 ? 6 : o.pairs;
  const line = frondLine(o.a0, o.a1, n);
  const width = (t: number): number => o.width * (0.32 + 0.68 * smoothstep(0, 0.22, t)) * (1 - clamp01((t - 0.3) / 0.7) ** (o.blunt ?? 1.7)) + 0.006;
  for (let k = 0; k < n; k++) {
    const a = line[k]!;
    const b = line[k + 1]!;
    const t0 = k / n;
    const t1 = (k + 1) / n;
    if (detail === 0) {
      if (k === 0) continue;
      for (const e of [-1, 1]) {
        const at = (l: typeof a, t: number): V3 => vadd(vadd(l.p, [e * width(t) * 0.86, 0, 0]), vscale(l.u, -0.22 * width(t)));
        g.tri([[a.p, 1, t0], [at(a, t0), 0, t0], [b.p, 1, t1]], a.u);
        g.tri([[at(a, t0), 0, t0], [at(b, t1), 0, t1], [b.p, 1, t1]], a.u);
      }
      continue;
    }
    // the stalk: a slim ridge
    const r = 0.007 * (1 - t0 * 0.75);
    g.tri([[vadd(a.p, [-r, 0, 0]), 1, t0], [vadd(a.p, [r, 0, 0]), 1, t0], [b.p, 1, t1]], a.u);
    if (t0 < 0.09) continue;
    const pitch = 1 / n;
    for (const e of [-1, 1]) {
      const l = width(t0 + (e > 0 ? 0.35 : 0) * pitch) * (0.93 + 0.14 * noise3(k * 3.7, e * 2, o.pairs));
      const root = vadd(a.p, vscale(a.t, e > 0 ? pitch * 0.35 : 0));
      const fwd = 0.2 + 0.55 * t0;
      const dir = vnorm(vadd(vadd([e, 0, 0], vscale(a.t, fwd)), vscale(a.u, -0.12 - 0.1 * noise3(k, e, 7))));
      const w = pitch * 0.6;
      const tip = vadd(vadd(root, vscale(dir, l)), vscale(a.u, -0.16 * l));
      const mid = vadd(root, vscale(dir, l * 0.45));
      const back = vadd(vadd(root, vscale(a.t, -w * 0.7)), vscale(dir, l * 0.1));
      const front = vadd(vadd(root, vscale(a.t, w * 0.95)), vscale(dir, l * 0.12));
      const lift = vscale(a.u, 0.012);
      if (detail === 1) {
        g.tri([[root, 1, t0], [vadd(front, lift), 0, t0], [tip, 1, t0]], a.u);
        g.tri([[root, 1, t0], [vadd(back, lift), 0, t0], [tip, 1, t0]], a.u);
      } else {
        const mf = vadd(vadd(mid, vscale(a.t, w * 0.72)), lift);
        const mb = vadd(vadd(mid, vscale(a.t, -w * 0.62)), lift);
        g.tri([[root, 1, t0], [vadd(front, lift), 0, t0], [mf, 0, t0]], a.u);
        g.tri([[root, 1, t0], [mf, 0, t0], [tip, 1, t0]], a.u);
        g.tri([[root, 1, t0], [vadd(back, lift), 0, t0], [mb, 0, t0]], a.u);
        g.tri([[root, 1, t0], [mb, 0, t0], [tip, 1, t0]], a.u);
      }
    }
  }
  return g.build();
}

/** A hart's-tongue frond, unit length: one long glossy strap, folded, with a rippled edge. */
export function strapGeometry(detail: 0 | 1 | 2): THREE.BufferGeometry {
  const g = new LeafGeo();
  const n = detail === 2 ? 16 : detail === 1 ? 7 : 4;
  const line = frondLine(1.1, -0.7, n);
  const w = (t: number): number => 0.085 * Math.sin(Math.PI * clamp01(0.08 + 0.92 * t ** 0.8)) ** 0.55 + (t < 0.06 ? -0.03 : 0);
  const edge = (k: number, e: number): V3 => {
    const l = line[k]!;
    const t = k / n;
    const ripple = detail === 2 ? 0.02 * Math.sin(k * 2.1 + e) * smoothstep(0, 0.2, t) : 0;
    return vadd(vadd(l.p, [e * Math.max(0.004, w(t)), 0, 0]), vscale(l.u, 0.022 + ripple));
  };
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n;
    const a = line[k]!, b = line[k + 1]!;
    for (const e of [-1, 1]) {
      g.tri([[a.p, 1, t0], [edge(k, e), 0, t0], [b.p, 1, t1]], a.u);
      if (k + 1 < n) g.tri([[edge(k, e), 0, t0], [edge(k + 1, e), 0, t1], [b.p, 1, t1]], a.u);
    }
  }
  return g.build();
}

/** A small ivy leaf, unit = its length: five shallow points, folded. */
export function ivyLeafGeometry(detail: 0 | 1 | 2): THREE.BufferGeometry {
  const g = new LeafGeo();
  const half: V2[] = detail === 0 ? [[0.42, 0.2]] : [[0.24, -0.2], [0.42, -0.06], [0.3, 0.14], [0.5, 0.3], [0.2, 0.46]];
  const y = (x: number, z: number): number => 0.16 * Math.abs(x) - 0.14 * z * z;
  const rib: V3 = [0, 0, 0];
  const tip: V3 = [0, y(0, 1), 1];
  for (const e of [-1, 1]) {
    const pts: V3[] = [[0, 0, -0.02], ...half.map(([x, z]): V3 => [e * x, y(x, z), z]), tip];
    for (let k = 1; k + 1 < pts.length; k++) {
      g.tri([[rib, 1, 0], [pts[k]!, 0, 0.4], [pts[k + 1]!, k + 2 === pts.length ? 1 : 0, k + 2 === pts.length ? 1 : 0.4]]);
    }
  }
  return g.build();
}

/** A tuft of cushion moss, unit height: a star of short blades. */
export function mossTuftGeometry(): THREE.BufferGeometry {
  const g = new LeafGeo();
  const R = rng(5);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + R();
    const lean = 0.25 + 0.75 * R();
    const h = 0.6 + 0.4 * R();
    const d: V3 = [Math.cos(a), 0, Math.sin(a)];
    const s: V3 = [-d[2] * 0.13, 0, d[0] * 0.13];
    const b = vscale(d, 0.1);
    g.tri([[vsub(b, s), 0.4, 0], [vadd(b, s), 0.4, 0], [vadd(vscale(d, lean), [0, h, 0]), 0.8, 1]], [d[0] * 0.2, 1, d[2] * 0.2]);
  }
  return g.build();
}

// ------------------------------------------------------------------------------------------------ instancing
export interface LeafLevel {
  geometry: THREE.BufferGeometry;
  /** Shown from this distance (m). */
  from: number;
  /** Leading share of the instances drawn. */
  share?: number;
}

/**
 * A THREE.LOD that switches levels by layer instead of `visible`. N8AO hides every opaque mesh and renders the scene
 * twice more for its transparency pass; a plain LOD would switch its level back on in each of those renders and draw
 * the whole crown three times a frame. `visible` stays with its owners (the section tiers, N8AO).
 */
export class LayerLod extends THREE.LOD {
  override update(camera: THREE.Camera): void {
    _eye.setFromMatrixPosition(camera.matrixWorld);
    const d = _eye.distanceTo(_here.setFromMatrixPosition(this.matrixWorld)) / ((camera as THREE.PerspectiveCamera).zoom || 1);
    let on = 0;
    for (let k = 1; k < this.levels.length; k++) if (d >= this.levels[k]!.distance) on = k;
    this.levels.forEach((l, k) => { l.object.layers.mask = k === on ? 1 : 0; });
  }
}
const _eye = new THREE.Vector3();
const _here = new THREE.Vector3();

/** Instance lists gathered in slices along the train (`cell` metres of z), built as one LOD per slice. */
export class Scatter {
  private readonly cells = new Map<string, { m: number[]; c: number[]; l: number[]; r: number }>();
  constructor(readonly cell = 3) {}

  push(m: THREE.Matrix4, color: V3, light: [number, number], key?: string): void {
    const e = m.elements;
    const k = key ?? String(Math.floor(e[14] / this.cell));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { m: [], c: [], l: [], r: 0 }));
    for (let i = 0; i < 16; i++) c.m.push(e[i]!);
    c.c.push(color[0], color[1], color[2]);
    c.l.push(light[0], light[1]);
    c.r = Math.max(c.r, Math.hypot(e[8], e[9], e[10]));
  }

  /** `hideAt`: nothing is drawn beyond this distance. */
  build(name: string, mat: THREE.Material, tag: string, levels: LeafLevel[], hideAt?: number): { objects: THREE.Object3D[]; meshes: THREE.InstancedMesh[] } {
    const objects: THREE.Object3D[] = [];
    const meshes: THREE.InstancedMesh[] = [];
    let i = 0;
    for (const c of this.cells.values()) {
      const built = instancedLod(`${name}${i++}`, mat, tag, levels, new Float32Array(c.m), new Float32Array(c.c), new Float32Array(c.l), c.r * 1.2, hideAt);
      objects.push(built.lod);
      meshes.push(...built.meshes);
    }
    return { objects, meshes };
  }
}

/** One cell: an InstancedMesh per level sharing the same instance attributes, under a THREE.LOD at the cell's centre. */
export function instancedLod(
  name: string, mat: THREE.Material, tag: string, levels: LeafLevel[], matrix: Float32Array, color: Float32Array, light: Float32Array, reach: number, hideAt?: number,
): { lod: THREE.LOD; meshes: THREE.InstancedMesh[] } {
  const n = light.length / 2;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let k = 0; k < n; k++) box.expandByPoint(v.set(matrix[16 * k + 12]!, matrix[16 * k + 13]!, matrix[16 * k + 14]!));
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(v).length() / 2 + reach;
  const im = new THREE.InstancedBufferAttribute(matrix, 16);
  const ic = new THREE.InstancedBufferAttribute(color, 3);
  const il = new THREE.InstancedBufferAttribute(light, 2);
  const lod = new LayerLod();
  lod.name = name;
  lod.position.copy(centre);
  const meshes: THREE.InstancedMesh[] = [];
  levels.forEach((lv, k) => {
    const g = new THREE.BufferGeometry();
    for (const [a, attr] of Object.entries(lv.geometry.attributes)) g.setAttribute(a, attr);
    g.setAttribute('aLight', il);
    g.boundingSphere = lv.geometry.boundingSphere;
    const mesh = new THREE.InstancedMesh(g, mat, 0);
    mesh.instanceMatrix = im;
    mesh.instanceColor = ic;
    mesh.count = Math.max(1, Math.round(n * (lv.share ?? 1)));
    mesh.boundingSphere = new THREE.Sphere(centre.clone(), radius);
    mesh.position.copy(centre).negate(); // the LOD stands at the centre (it measures distance from there), the leaves do not move
    mesh.name = `${name}:${k}`;
    mesh.userData = { mat: tag, bake: 'leaf', occluder: k === levels.length - 1 };
    mesh.onBeforeRender = tick;
    meshes.push(mesh);
    lod.addLevel(mesh, lv.from);
  });
  if (hideAt !== undefined) lod.addLevel(new THREE.Object3D(), hideAt);
  return { lod, meshes };
}

/** Static organic mesh with bake tags. */
export function organicMesh(name: string, g: THREE.BufferGeometry, mat: THREE.Material, tag: string): THREE.Mesh {
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.userData = { mat: tag, bake: 'vertex' };
  return m;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
const once = (k: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  let m = mats.get(k);
  if (!m) mats.set(k, (m = make()));
  return m;
};
export const plantMaterials = {
  maple: () => once('maple', () => leafMaterial({ name: 'asset:mapleLeaf', roughness: 0.52, through: [2.1, 1.75, 0.9], vein: [1.35, 1.5, 1.3], sway: 0.05 })),
  fern: () => once('fern', () => leafMaterial({ name: 'asset:fern', roughness: 0.6, through: [1.5, 1.35, 0.6], vein: [1.25, 1.2, 1.0], sway: 0.03 })),
  ivy: () => once('ivy', () => leafMaterial({ name: 'asset:ivy', roughness: 0.42, through: [1.7, 1.6, 0.6], vein: [1.9, 1.7, 1.6], sway: 0.03 })),
  mossTuft: () => once('mossTuft', () => leafMaterial({ name: 'asset:mossTuft', roughness: 0.95, through: [1.5, 1.5, 0.8], vein: [1, 1, 1], sway: 0 })),
  petal: () => once('petal', () => leafMaterial({ name: 'asset:petal', roughness: 0.62, through: [1.35, 1.15, 1.0], vein: [1.0, 1.0, 1.0], sway: 0 })),
  stem: () => once('stem', () => new THREE.MeshStandardMaterial({ name: 'asset:stem', color: 0x4a5a2c, roughness: 0.8 })),
};

// ------------------------------------------------------------------------------------------------ orienting helpers
const M = new THREE.Matrix4();
/** Leaf matrix: +z along `dir`, upper face as near `up` as that allows, uniform scale. */
export function leafMatrix(at: V3, dir: V3, up: V3, s: number): THREE.Matrix4 {
  const z = vnorm(dir);
  let y = vsub(up, vscale(z, vdot(up, z)));
  y = vdot(y, y) < 1e-8 ? vnorm(vcross(z, [1, 0, 0.01])) : vnorm(y);
  const x = vcross(y, z);
  return M.set(x[0] * s, y[0] * s, z[0] * s, at[0], x[1] * s, y[1] * s, z[1] * s, at[1], x[2] * s, y[2] * s, z[2] * s, at[2], 0, 0, 0, 1);
}

export type LightAt = (p: V3) => [number, number];

/** Fern greens, linear: from a dark evergreen to fresh yellow-green new growth. */
const FERN_DARK: V3 = [0.042, 0.105, 0.026];
const FERN_FRESH: V3 = [0.145, 0.215, 0.044];
/** New fronds of the autumn fern: copper, an echo of the maple. */
const FERN_COPPER: V3 = [0.36, 0.115, 0.03];

/** The planting palette of a bed or wall: ferns by species, moss tufts, trailing ivy, each its own scatter. */
export class Planting {
  readonly sword: Scatter;
  readonly lady: Scatter;
  readonly strap: Scatter;
  readonly ivy: Scatter;
  readonly tufts: Scatter;
  readonly fallen: Scatter;
  readonly stems = new Mesher();
  private readonly R: () => number;
  /** `cell`: slice length of its LODs (Infinity: one object). */
  constructor(seed: number, private readonly light: LightAt, cell = 3.6) {
    this.R = rng(seed);
    [this.sword, this.lady, this.strap, this.ivy, this.tufts, this.fallen] = [0, 0, 0, 0, 0, 0].map(() => new Scatter(cell)) as [Scatter, Scatter, Scatter, Scatter, Scatter, Scatter];
  }

  /**
   * A fern crown: fronds fanning out of one point. `out` is the way it leans (a wall's normal; straight up for a bed),
   * `lean` how far from upright its fronds start.
   */
  fern(at: V3, out: V3, size: number, kind: 'sword' | 'lady' | 'strap', allowed: (p: V3) => boolean = () => true): void {
    const R = this.R;
    const wall = Math.abs(out[1]) < 0.7;
    const n = kind === 'strap' ? 7 + Math.floor(R() * 4) : 9 + Math.floor(R() * 5);
    const fresh = R();
    const copper = kind === 'sword' && R() < 0.2 ? 0.75 : 0;
    const ph = R() * 6.28;
    const u = vnorm(vcross(Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], out));
    const w = vcross(out, u);
    for (let k = 0; k < n; k++) {
      const a = ph + (k / n) * Math.PI * 2 + (R() - 0.5) * 0.5;
      // round the crown; on a wall the lower half hangs, the upper half reaches out and up
      const ring = vadd(vscale(u, Math.cos(a)), vscale(w, Math.sin(a)));
      const spread = wall ? 0.75 + 0.5 * R() : 0.55 + 0.75 * R();
      let dir = vnorm(vadd(out, vscale(ring, spread)));
      if (wall) dir = vnorm(vadd(dir, [0, 0.22, 0]));
      const s = size * (0.72 + 0.45 * R());
      const horiz = vnorm([dir[0], 0, dir[2]]);
      // the frond bends itself (geometry); its matrix only aims it, upper face to the sky
      const tip = vadd(at, vadd(vscale(horiz, s * 0.72), [0, s * (wall ? -0.1 : 0.32), 0]));
      if (!allowed(tip) || !allowed(vadd(at, vscale(dir, s * 0.45)))) continue;
      const pitch = Math.asin(Math.max(-0.3, Math.min(0.98, dir[1])));
      const aim = vnorm([horiz[0], Math.tan(Math.max(-0.5, pitch - 0.75)), horiz[2]]);
      const g = clamp01(0.12 + 0.5 * fresh + 0.3 * (R() - 0.4));
      const v = 0.8 + 0.4 * R();
      const cu = copper * R();
      const kv = kind === 'strap' ? 1.7 * v : v;
      const col = [0, 1, 2].map((i) => mix(mix(FERN_DARK[i]!, FERN_FRESH[i]!, g), FERN_COPPER[i]!, cu) * kv) as V3;
      this[kind].push(leafMatrix(at, aim, [0, 1, 0], s), col, this.light(vadd(at, vscale(dir, s * 0.5))));
    }
  }

  /** Moss tufts standing on a surface. */
  tuft(at: V3, n: V3, s: number): void {
    const R = this.R;
    const g = R();
    const v = 0.75 + 0.5 * R();
    this.tufts.push(leafMatrix(at, vcross(n, vnorm([R() - 0.5, R() - 0.5, R() - 0.5])), n, s), [mix(0.07, 0.17, g) * v, mix(0.13, 0.22, g) * v, mix(0.02, 0.03, g) * v], this.light(vadd(at, vscale(n, 0.03))));
  }

  /** An ivy strand hanging from `at`, drifting along `along`, leaves alternating down it, smaller toward the tip. */
  strand(at: V3, out: V3, along: V3, length: number, allowed: (p: V3) => boolean = () => true): void {
    const R = this.R;
    const n = Math.max(3, Math.round(length / 0.055));
    const pts: V3[] = [at];
    let d = vnorm(vadd(out, [0, 0.15, 0]));
    const drift = (R() - 0.5) * 0.5;
    for (let k = 1; k <= n; k++) {
      d = vnorm(vadd(vadd(vscale(d, k < 3 ? 0.75 : 0.4), [0, -0.62, 0]), vscale(along, drift * 0.16 + (R() - 0.5) * 0.3)));
      const p = vadd(pts[k - 1]!, vscale(d, length / n));
      if (!allowed(p)) break;
      pts.push(p);
    }
    if (pts.length < 3) return;
    skin(this.stems, pts, pts.map((_, k) => 0.0022 * (1 - (0.6 * k) / pts.length)), { seg: 3, tile: 1 });
    const tone = R();
    for (let k = 1; k < pts.length; k++) {
      const t = k / pts.length;
      const pd = vnorm(vsub(pts[k]!, pts[k - 1]!));
      for (let j = 0; j < (R() < 0.45 ? 2 : 1); j++) {
        const e = (k + j) % 2 ? 1 : -1;
        const side = vnorm(vadd(vscale(along, e * (0.35 + 0.8 * R())), vadd(vscale(out, 0.35 + 0.7 * R()), vscale(pd, 0.3 + 0.8 * R()))));
        const s = (0.062 - 0.03 * t) * (0.65 + 0.7 * R());
        const g = clamp01(0.55 * tone + 0.5 * t * R());
        const v = 0.85 + 0.3 * R();
        const p = vadd(vadd(pts[k]!, vscale(side, 0.012)), vscale(pd, -0.045 * R()));
        this.ivy.push(leafMatrix(p, side, vadd(out, [(R() - 0.5) * 0.7, 0.8, (R() - 0.5) * 0.7]), s), [mix(0.034, 0.15, g) * v, mix(0.09, 0.25, g) * v, mix(0.028, 0.045, g) * v], this.light(p));
      }
    }
  }

  /** A shed maple leaf lying on a surface. */
  fallenLeaf(at: V3, n: V3, s: number): void {
    const R = this.R;
    const a = R() * 6.28;
    const g = R();
    this.fallen.push(leafMatrix(at, [Math.cos(a), 0.12 * (R() - 0.5), Math.sin(a)], vadd(n, [(R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.3]), s), [mix(0.3, 0.72, g), mix(0.02, 0.2, g * g), 0.016], this.light(vadd(at, vscale(n, 0.04))));
  }

  build(prefix: string): { objects: THREE.Object3D[]; meshes: THREE.Mesh[] } {
    const objects: THREE.Object3D[] = [];
    const meshes: THREE.Mesh[] = [];
    const add = (b: { objects: THREE.Object3D[]; meshes: THREE.Mesh[] }): void => {
      objects.push(...b.objects);
      meshes.push(...b.meshes);
    };
    const three = (make: (d: 0 | 1 | 2) => THREE.BufferGeometry, near: number, far: number): LeafLevel[] => [{ geometry: make(2), from: 0 }, { geometry: make(1), from: near }, { geometry: make(0), from: far }];
    const sword = { pairs: 30, width: 0.125, a0: 1.2, a1: -0.75 };
    const lady = { pairs: 22, width: 0.2, a0: 1.05, a1: -0.55, blunt: 1.25 };
    add(this.sword.build(`${prefix}:sword`, plantMaterials.fern(), 'asset:fern', three((d) => fernFrondGeometry(d, sword), 5, 13), 46));
    add(this.lady.build(`${prefix}:lady`, plantMaterials.fern(), 'asset:fern', three((d) => fernFrondGeometry(d, lady), 5, 13), 46));
    add(this.strap.build(`${prefix}:strap`, plantMaterials.ivy(), 'asset:ivy', three(strapGeometry, 5, 13), 46));
    add(this.ivy.build(`${prefix}:ivy`, plantMaterials.ivy(), 'asset:ivy', [{ geometry: ivyLeafGeometry(1), from: 0 }, { geometry: ivyLeafGeometry(0), from: 9 }], 40));
    add(this.tufts.build(`${prefix}:tufts`, plantMaterials.mossTuft(), 'asset:mossTuft', [{ geometry: mossTuftGeometry(), from: 0 }], 8));
    add(this.fallen.build(`${prefix}:fallen`, plantMaterials.maple(), 'asset:mapleLeaf', [{ geometry: mapleLeafGeometry(2), from: 0 }, { geometry: mapleLeafGeometry(1), from: 5 }], 24));
    if (this.stems.triangles) {
      const m = organicMesh(`${prefix}:stems`, this.stems.geometry(), plantMaterials.stem(), 'asset:stem');
      objects.push(m);
      meshes.push(m);
    }
    return { objects, meshes };
  }
}

// ------------------------------------------------------------------------------------------------ moss
/** Cushion-moss texture set (albedo, normal), one repeat = `size` tufts across: overlapping stars, bright tips, dark gaps. */
function mossMaps(): { map: THREE.Texture; normalMap: THREE.Texture } | null {
  if (typeof document === 'undefined') return null;
  const N = 512;
  const h = new Float32Array(N * N);
  const tone = new Float32Array(N * N);
  const R = rng(77);
  for (let k = 0; k < 5200; k++) {
    const cx = R() * N, cy = R() * N;
    const r = 5 + 7 * R();
    const rays = 5 + Math.floor(R() * 4);
    const ph = R() * 6.28;
    const lift = R() * 0.55;
    const tn = R();
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x - cx, dy = y - cy;
      const d = Math.hypot(dx, dy) / r;
      if (d >= 1) continue;
      const ray = 0.45 + 0.55 * Math.abs(Math.cos((Math.atan2(dy, dx) * rays) / 2 + ph + d * 0.8));
      const v = lift + (1 - d) ** 0.7 * ray * 0.6;
      const q = (((y % N) + N) % N) * N + (((x % N) + N) % N);
      if (v > h[q]!) {
        h[q] = v;
        tone[q] = tn;
      }
    }
  }
  const tex = (fill: (d: Uint8ClampedArray, q: number, x: number, y: number) => void, srgb: boolean): THREE.Texture => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const c = cv.getContext('2d')!;
    const img = c.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const q = y * N + x;
      fill(img.data, q, x, y);
      img.data[4 * q + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const map = tex((d, q) => {
    const v = clamp01(h[q]!);
    const g = tone[q]!;
    d[4 * q] = 20 + v * (84 + 36 * g);
    d[4 * q + 1] = 30 + v * (104 + 16 * g);
    d[4 * q + 2] = 12 + v * (34 + 10 * g);
  }, true);
  const normalMap = tex((d, q, x, y) => {
    const at = (i: number, j: number): number => h[(((j % N) + N) % N) * N + (((i % N) + N) % N)]!;
    const n = vnorm([(at(x - 1, y) - at(x + 1, y)) * 2.2, (at(x, y + 1) - at(x, y - 1)) * 2.2, 1]);
    d[4 * q] = 127.5 + 127.5 * n[0];
    d[4 * q + 1] = 127.5 + 127.5 * n[1];
    d[4 * q + 2] = 127.5 + 127.5 * n[2];
  }, false);
  return { map, normalMap };
}

/** Deep cushion moss with a soft, light-catching pile at grazing angles. */
export function mossMaterial(): THREE.MeshStandardMaterial {
  const t = mossMaps();
  const m = new THREE.MeshStandardMaterial({ name: 'flagshipMoss', color: t ? 0xffffff : 0x4f6a2a, roughness: 1, metalness: 0, envMapIntensity: 0.7 });
  if (t) {
    m.map = t.map;
    m.normalMap = t.normalMap;
    m.normalScale.set(1.1, 1.1);
  }
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 1.0 + 1.3 * pow(1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition))), 2.5);',
    );
  };
  m.customProgramCacheKey = () => 'flagshipMoss';
  return m;
}

// ------------------------------------------------------------------------------------------------ flowers (Atrium)
/** One cupped petal, unit length: +z out, +y the inner face; `cup` curls it up, `ruffle` waves the rim. */
function petalGeometry(cup: number, ruffle: number, seg = 5): THREE.BufferGeometry {
  const g = new LeafGeo();
  const P = (i: number, j: number): [V3, number, number] => {
    const t = i / seg;
    const u = j / 2 - 1;
    const w = 0.52 * Math.sin(Math.PI * (0.1 + 0.72 * t)) ** 0.8;
    const y = cup * t * t + 0.26 * u * u * (0.35 + t) + ruffle * t * t * Math.sin(j * 2.4 + i * 1.7);
    return [[u * w, y, t * (1 - 0.1 * u * u)], 0.7, t];
  };
  for (let i = 0; i < seg; i++) for (let j = 0; j < 4; j++) {
    g.tri([P(i, j), P(i, j + 1), P(i + 1, j + 1)]);
    g.tri([P(i, j), P(i + 1, j + 1), P(i + 1, j)]);
  }
  return g.build(true);
}

export interface Arrangement {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  /** Overall height above the surface it stands on and radius (m). */
  height: number;
  radius: number;
}

/**
 * The Atrium's floral arrangement: maple boughs, cream and blush peonies, garden roses in apricot, small burgundy
 * ranunculus, fern and trailing ivy, in a bronze-lipped stone urn. Stands on y = 0 at the origin; `scale` 1 is 1.25 m tall.
 */
export function buildFloralArrangement(lib: MaterialLibrary, urn: THREE.Material = lib.get('flagshipTravertine'), seed = 41, scale = 1): Arrangement {
  const R = rng(seed);
  const group = new THREE.Group();
  group.name = 'floralArrangement';
  const day: LightAt = (p) => [0, clamp01(0.45 + 0.55 * smoothstep(0.35, 0.95, Math.hypot(p[0], p[1] - 0.62, p[2]) / 0.5))];
  const meshes: THREE.Mesh[] = [];
  // ---- the urn: a lathe with a waist, a swelling belly and a rolled lip
  const prof: V2[] = [[0.0, 0], [0.13, 0], [0.135, 0.012], [0.12, 0.03], [0.085, 0.06], [0.09, 0.085], [0.17, 0.17], [0.205, 0.25], [0.2, 0.32], [0.165, 0.385], [0.155, 0.41], [0.18, 0.435], [0.186, 0.446], [0.18, 0.455], [0.16, 0.452], [0.14, 0.42], [0.0, 0.415]];
  const lathe = new THREE.LatheGeometry(resample(prof.map(([x, y]) => [x, y, 0]), 0.012).map((q) => new THREE.Vector2(Math.max(0, q[0]!), q[1]!)), 72);
  const uv = lathe.getAttribute('uv');
  const tile = lib.tileSize('flagshipTravertine');
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (1.2 / tile), uv.getY(k) * (0.9 / tile));
  const vase = organicMesh('floral:urn', lathe, urn, 'flagshipTravertine');
  const ring = organicMesh('floral:ring', new THREE.TorusGeometry(0.089, 0.007, 10, 48).rotateX(Math.PI / 2).translate(0, 0.072, 0), lib.get('brass'), 'brass');
  group.add(vase, ring);
  meshes.push(vase, ring);
  // ---- stems out of the neck to a dome of blooms
  const petals = { open: new Scatter(99), cup: new Scatter(99) };
  const plants = new Planting(seed + 1, day, Infinity);
  const neck = (a: number): V3 => [0.09 * Math.cos(a) * R(), 0.43, 0.09 * Math.sin(a) * R()];
  const bloom = (at: V3, axis: V3, r: number, layers: number, inner: V3, outer: V3, open: number): void => {
    const u = vnorm(vcross(Math.abs(axis[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], axis));
    const w = vcross(axis, u);
    let turn = R() * 6.28;
    for (let l = 0; l < layers; l++) {
      const f = l / Math.max(1, layers - 1); // 0 heart, 1 guard petals
      const n = Math.round(4 + 4 * f);
      for (let k = 0; k < n; k++) {
        const a = turn + (k / n) * Math.PI * 2 + (R() - 0.5) * 0.3;
        const ringDir = vadd(vscale(u, Math.cos(a)), vscale(w, Math.sin(a)));
        const tilt = mix(0.18, open, f ** 1.2) + (R() - 0.5) * 0.14; // from the axis
        const dir = vnorm(vadd(vscale(axis, Math.cos(tilt)), vscale(ringDir, Math.sin(tilt))));
        const face = vnorm(vsub(axis, vscale(ringDir, 0.9)));
        const s = r * mix(0.52, 1.05, f) * (0.9 + 0.2 * R());
        const c = [0, 1, 2].map((i) => mix(inner[i]!, outer[i]!, clamp01(f + (R() - 0.5) * 0.25)) * (0.92 + 0.14 * R())) as V3;
        const base = vadd(at, vscale(ringDir, r * 0.05 * f));
        (f > 0.55 ? petals.open : petals.cup).push(leafMatrix(base, dir, face, s), c, [0, clamp01(0.3 + 0.7 * f) * day(at)[1]], 'all');
      }
      turn += 0.9;
    }
  };
  const stem = (to: V3, r = 0.004): void => {
    const a = Math.atan2(to[2], to[0]);
    const n = neck(a);
    skin(plants.stems, resample([n, vadd(vscale(vadd(n, to), 0.5), [to[0] * 0.12, 0.05, to[2] * 0.12]), to], 0.05).map((q) => [q[0]!, q[1]!, q[2]!] as V3), Array.from({ length: 40 }, () => r), { seg: 5, tile: 1 });
  };
  // the dome: heads on a golden spiral, big peonies low and forward, roses between, ranunculus on longer stems
  const heads = 38;
  for (let k = 0; k < heads; k++) {
    const f = (k + 0.5) / heads;
    const a = k * 2.39996 + (R() - 0.5) * 0.3;
    const el = Math.PI * 0.5 - f * 1.95;
    const long = k % 6 === 4 ? 1.2 : 1;
    const rr = (0.265 + 0.045 * R()) * long;
    const dir = vnorm([Math.cos(a) * Math.cos(el), Math.sin(el) + 0.06, Math.sin(a) * Math.cos(el)]);
    const at: V3 = [dir[0] * rr * 1.12, 0.63 + dir[1] * rr, dir[2] * rr * 1.12];
    stem(at, 0.0032);
    const kind = k % 6;
    if (kind === 0 || kind === 2) bloom(at, dir, 0.088 + 0.016 * R(), 8, [0.78, 0.42, 0.34], [0.86, 0.72, 0.6], 1.4);
    else if (kind === 4) bloom(at, dir, 0.042, 6, [0.09, 0.006, 0.012], [0.3, 0.014, 0.024], 1.05);
    else bloom(at, dir, 0.064 + 0.012 * R(), 7, [0.72, 0.2, 0.05], [0.84, 0.5, 0.24], 1.2);
    // a collar of leaves behind each head closes the gaps between them
    for (let j = 0; j < 4; j++) {
      const t = (j / 4) * 6.28 + R();
      const u = vnorm(vcross(Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], dir));
      const out = vnorm(vadd(vscale(dir, 0.15 + 0.4 * R()), vadd(vscale(u, Math.cos(t)), vscale(vcross(dir, u), Math.sin(t)))));
      const g = R();
      plants.ivy.push(leafMatrix(vadd(vscale(dir, -0.045), at), out, dir, 0.085 + 0.045 * R()), [mix(0.04, 0.12, g), mix(0.1, 0.2, g), mix(0.03, 0.05, g)], [0, 0.6 * day(at)[1]]);
    }
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + R() * 0.4;
    const d: V3 = [Math.cos(a), 0, Math.sin(a)];
    plants[k % 2 ? 'lady' : 'sword'].push(leafMatrix([d[0] * 0.1, 0.47, d[2] * 0.1], vnorm([d[0], -0.05 + 0.35 * R(), d[2]]), [0, 1, 0], 0.4 + 0.1 * R()), [0.07, 0.16, 0.035], [0, 0.7]);
  }
  // maple boughs reaching past the dome
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + 0.4 + (R() - 0.5) * 0.4;
    const reach = 0.5 + 0.16 * R();
    const h = 0.78 + 0.42 * R();
    const tip: V3 = [Math.cos(a) * reach, h, Math.sin(a) * reach];
    const line = resample([neck(a), [tip[0] * 0.42, 0.62 + 0.3 * (h - 0.6), tip[2] * 0.42], tip], 0.045).map((q) => [q[0]!, q[1]!, q[2]!] as V3);
    skin(plants.stems, line, line.map((_, i) => 0.0045 * (1 - 0.7 * (i / line.length))), { seg: 5, tile: 1 });
    for (let i = Math.floor(line.length * 0.45); i < line.length; i++) {
      const d = vnorm(vsub(line[i]!, line[i - 1]!));
      const s = vnorm(vcross([0, 1, 0], d));
      for (const e of i === line.length - 1 ? [-1, 0, 1] : [-1, 1]) {
        const out = vnorm(vadd(vscale(d, 0.5), vadd(vscale(s, e), [0, -0.1 - 0.3 * R(), 0])));
        const g = R();
        const sc = 0.04 + 0.014 * R();
        plants.fallen.push(leafMatrix(vadd(line[i]!, vscale(out, sc * 0.6)), out, [(R() - 0.5) * 0.6, 1, (R() - 0.5) * 0.6], sc), [mix(0.3, 0.74, g), mix(0.02, 0.2, g * g), 0.016], day(line[i]!));
      }
    }
  }
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + R() * 0.3;
    const d: V3 = [Math.cos(a), 0, Math.sin(a)];
    plants.strap.push(leafMatrix([d[0] * 0.12, 0.45, d[2] * 0.12], vnorm([d[0], 0.1 + 0.25 * R(), d[2]]), [0, 1, 0], 0.34 + 0.1 * R()), [0.045, 0.1, 0.03], [0, 0.6]);
    if (k % 3 !== 2) plants.strand([d[0] * 0.15, 0.455, d[2] * 0.15], d, [-d[2], 0, d[0]], 0.24 + 0.22 * R());
  }
  const p = plants.build('floral');
  const open = petals.open.build('floral:guard', plantMaterials.petal(), 'asset:petal', [{ geometry: petalGeometry(0.16, 0.025), from: 0 }]);
  const cup = petals.cup.build('floral:heart', plantMaterials.petal(), 'asset:petal', [{ geometry: petalGeometry(0.42, 0.012, 4), from: 0 }]);
  for (const b of [p, open, cup]) {
    group.add(...b.objects);
    meshes.push(...b.meshes);
  }
  group.scale.setScalar(scale);
  return { group, meshes, height: 1.25 * scale, radius: 0.66 * scale };
}
