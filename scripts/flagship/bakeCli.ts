// Bakes the Flagship's interior light, section by section, in pure TypeScript (no Blender, no browser):
//   npm run bake-flagship -- [section ids | all] [--draft] [--threads=4] [--out=<dir>]
// Builds the section (and its neighbours as occluders and bounce) with the same code the site runs, traces it
// (src/flagship/bake/bakeLight.ts) and writes src/flagship/bake/data/<id>.light. Re-run a section, and its neighbours if
// the change is near a joint, whenever its geometry, lamps or materials change (scripts/flagship-light-test.ts tells).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { FLAGSHIP_GLAZING, FLAGSHIP_SECTION_IDS, type FlagshipSectionId } from '../../src/layout';
import { buildCache, buildVis, OUT, REPS, SUB, Transport, type LampLight, type LightSet, type Portal, type Quality, type TransportScene } from '../../src/flagship/bake/bakeLight';
import { BAKE_MATERIALS } from '../../src/flagship/bake/bakeMaterials';
import { encodeLight, geometryHash, type LightHeader } from '../../src/flagship/bake/lightFile';
import { unwrap, type UvMesh } from '../../src/flagship/bake/lightmapUv';
import { buildScene, TRI } from '../../src/flagship/bake/trace';
import { IX, innerHalfWidth, type CutOpening, type SectionBuild } from '../../src/flagship/interior/section';
import { buildPromenadeSection, type PromenadeBuild } from '../../src/flagship/interior/promenade';
import { bakeHashInput, bakeMeshes, nodeLib } from './bakeScene';
import type { Job } from './bakeWorker';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n: string, d: string): string => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const draft = args.includes('--draft');
const threads = Number(opt('threads', '4'));
const outDir = path.resolve(root, opt('out', 'src/flagship/bake/data'));
const names = args.filter((a) => !a.startsWith('--'));
const ids = (names.length === 0 || names.includes('all') ? [...FLAGSHIP_SECTION_IDS] : names) as FlagshipSectionId[];
for (const id of ids) if (!FLAGSHIP_SECTION_IDS.includes(id)) throw new Error(`unknown section "${id}"`);

const Q: { map: Quality; vertex: Quality; leaf: Quality; bounces: number; probe: number } = draft
  ? { map: { sun: 8, lights: 12, gather: 16 }, vertex: { sun: 8, lights: 16, gather: 24 }, leaf: { sun: 4, lights: 8, gather: 12 }, bounces: 2, probe: 4 }
  : { map: { sun: 16, lights: 28, gather: 48 }, vertex: { sun: 16, lights: 48, gather: 96 }, leaf: { sun: 16, lights: 32, gather: 48 }, bounces: 4, probe: 24 };
/**
 * Rooms nobody can enter yet (closed Deck-1 / Deck-3 rooms, the inboard half of Deck 2) are only glimpsed through
 * windows: their charts are baked at half density. Sections with a void are open to view throughout.
 */
function nearWalk(b: PromenadeBuild, box: readonly number[]): boolean {
  if (b.layout.void) return true;
  const M = 1.3;
  return b.regions.some((r) => {
    const y0 = Math.min(r.y, r.ramp?.yFrom ?? r.y, r.ramp?.yTo ?? r.y) - 0.35, y1 = Math.max(r.y, r.ramp?.yFrom ?? r.y, r.ramp?.yTo ?? r.y) + 2.95;
    return box[3]! > r.xMin - M && box[0]! < r.xMax + M && box[5]! > r.zMin - M && box[2]! < r.zMax + M && box[4]! > y0 && box[1]! < y1;
  });
}
/** Metres per texel by mesh name; hero floors that carry sun patches finer, dim ceilings coarser. */
const TEXEL: [RegExp, number][] = [[/:(floor2|runner|runnerBorder)/, 0.032], [/:ceiling/, 0.05], [/:floor[13]/, 0.045]];
const texelOf = (name: string): number => TEXEL.find(([r]) => r.test(name))?.[1] ?? 0.04;
const PAD = 9;
const PROBE = { width: 256, height: 128 } as const;

const shared = (bytes: number): ArrayBufferLike => new SharedArrayBuffer(Math.max(4, bytes));
const f32 = (n: number): Float32Array => new Float32Array(shared(n * 4));
const built = new Map<FlagshipSectionId, PromenadeBuild>();
const section = (id: FlagshipSectionId): PromenadeBuild => {
  let b = built.get(id);
  if (!b) built.set(id, (b = buildPromenadeSection(id, nodeLib)));
  return b;
};
const log = (m: string): void => console.log(`[bake] ${m}`);

/** Lights of one built section. */
function lightsOf(b: SectionBuild, set: LightSet, zLo: number, zHi: number): void {
  const i = FLAGSHIP_SECTION_IDS.indexOf(b.id);
  const inZ = (z: number): boolean => z > zLo && z < zHi;
  b.anchors.lamps.forEach((p, k) => {
    const info = b.anchors.lampInfo?.[k];
    if (inZ(p[2])) set.lamps.push({ p, kind: info?.kind ?? 'bulb', gain: info?.gain ?? 1 } as LampLight);
  });
  b.anchors.cove.forEach(([a, c], k) => {
    const gain = b.anchors.coveGain?.[k] ?? 1;
    const z0 = Math.min(a[2], c[2]), z1 = Math.max(a[2], c[2]);
    if (z1 < zLo || z0 > zHi) return;
    // long strips in ~5 m pieces (better sampling), clipped to the range
    const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) / 5));
    for (let q = 0; q < n; q++) {
      const at = (t: number): [number, number, number] => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
      const p0 = at(q / n), p1 = at((q + 1) / n);
      if (Math.max(p0[2], p1[2]) > zLo && Math.min(p0[2], p1[2]) < zHi) set.coves.push({ a: p0, b: p1, gain });
    }
  });
  const tower = b.id === 'grove' || b.id === 'atrium';
  for (const cut of b.group.userData.openings as CutOpening[]) {
    const kind = cut.source.kind;
    if (kind === 'door' && b.id !== 'atrium') continue; // guest doors are solid leaves
    const add = (z0: number, z1: number, make: (a: number, c: number) => Portal): void => {
      const n = Math.max(1, Math.round((z1 - z0) / 2.2));
      for (let q = 0; q < n; q++) {
        const a = z0 + ((z1 - z0) * q) / n, c = z0 + ((z1 - z0) * (q + 1)) / n;
        if (c > zLo && a < zHi) set.portals.push(make(a, c));
      }
    };
    if (cut.side === 'west' || cut.side === 'east') {
      const s = cut.side === 'east' ? 1 : -1;
      const zc = (cut.z0 + cut.z1) / 2;
      const x0 = s * innerHalfWidth(i, cut.y0, zc), x1 = s * innerHalfWidth(i, cut.y1, zc);
      const dy = cut.y1 - cut.y0, dx = x1 - x0, l = Math.hypot(dx, dy);
      add(cut.z0, cut.z1, (a, c) => ({ o: [x0, cut.y0, a], u: [0, 0, c - a], v: [dx, dy, 0], n: [(-s * dy) / l, (s * dx) / l, 0] }));
    } else if (cut.side === 'roof') {
      const half = (kind === 'dome' ? FLAGSHIP_GLAZING.domeHalf - 0.15 : (tower || cut.y0 > 9 ? FLAGSHIP_GLAZING.glassRoofHalf : FLAGSHIP_GLAZING.promenadeHalf) - 0.06);
      add(cut.z0, cut.z1, (a, c) => ({ o: [-half, cut.y0, a], u: [0, 0, c - a], v: [2 * half, 0, 0], n: [0, -1, 0] }));
      if (tower) set.roofs.push({ x0: -half, x1: half, z0: cut.z0, z1: cut.z1, y: cut.y0 });
    } else {
      const n = 3;
      for (let q = 0; q < n; q++) {
        const y0 = cut.y0 + ((cut.y1 - cut.y0) * q) / n;
        set.portals.push({ o: [-2.5, y0, cut.z0], u: [5, 0, 0], v: [0, (cut.y1 - cut.y0) / n, 0], n: [0, 0, 1] });
      }
    }
  }
}

/** Triangles of the traced stretch: section i and its neighbours. */
function traceGeometry(i: number, zLo: number, zHi: number): { verts: Float32Array; mat: Uint8Array; flags: Uint8Array; mats: string[]; colours: Map<string, [number, number, number]> } {
  const verts: number[] = [];
  const mat: number[] = [];
  const flags: number[] = [];
  const mats: string[] = [];
  const colours = new Map<string, [number, number, number]>();
  const a = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  for (let k = Math.max(0, i - 1); k <= Math.min(FLAGSHIP_SECTION_IDS.length - 1, i + 1); k++) {
    for (const m of section(FLAGSHIP_SECTION_IDS[k]!).meshes) {
      const src = m.material as THREE.MeshStandardMaterial;
      if (src.transparent) continue; // glass
      const name = String(m.userData.mat);
      let id = mats.indexOf(name);
      if (id < 0) {
        id = mats.push(name) - 1;
        const own = m.userData.albedo as [number, number, number] | undefined;
        if (own) colours.set(name, own);
        else if (!BAKE_MATERIALS[name]) colours.set(name, [src.color.r, src.color.g, src.color.b]);
      }
      const f = (src.side === THREE.DoubleSide ? TRI.doubleSided : 0) | (name === 'lampShade' ? TRI.noShadow : 0) | (src.alphaTest > 0 ? TRI.cutout : 0);
      const pos = m.geometry.getAttribute('position');
      const idx = m.geometry.index;
      const n = idx ? idx.count : pos.count;
      if (m.matrixAutoUpdate) m.updateMatrix();
      const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh) : null;
      for (let q = 0; q < (inst ? inst.count : 1); q++) {
        if (inst) {
          inst.getMatrixAt(q, m4);
          m4.premultiply(m.matrix);
        } else m4.copy(m.matrix);
        for (let t = 0; t + 2 < n; t += 3) {
          const p: number[] = [];
          for (let c = 0; c < 3; c++) {
            a.fromBufferAttribute(pos, idx ? idx.getX(t + c) : t + c).applyMatrix4(m4);
            p.push(a.x, a.y, a.z);
          }
          if (Math.max(p[2]!, p[5]!, p[8]!) < zLo - 6 || Math.min(p[2]!, p[5]!, p[8]!) > zHi + 6) continue;
          for (const v of p) verts.push(v);
          mat.push(id);
          flags.push(f);
        }
      }
    }
  }
  return { verts: new Float32Array(verts), mat: new Uint8Array(mat), flags: new Uint8Array(flags), mats, colours };
}

// ------------------------------------------------------------------------------------------------ point sets
/** SUB sub-samples (position, normal) for every used texel of the atlas. */
function texelPoints(meshes: readonly THREE.Mesh[], uv: ReturnType<typeof unwrap>): { pts: Float32Array; texel: Uint32Array; chart: Int32Array } {
  const { width: W, height: H } = uv;
  const chart = new Int32Array(W * H).fill(-1);
  const at = new Int32Array(W * H).fill(-1);
  const list: number[] = [];
  uv.charts.forEach((c, k) => {
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) chart[y * W + x] = k;
  });
  // best candidate per texel sub-sample: inside a triangle (d = 0) or the nearest edge point within ~1.5 texels
  const S: [number, number][] = [[-0.25, -0.25], [0.25, 0.25], [0.25, -0.25], [-0.25, 0.25]];
  const best = new Float32Array(W * H * SUB).fill(Infinity);
  const data = new Float32Array(W * H * SUB * 6);
  uv.charts.forEach((c, k) => {
    const g = meshes[c.mesh]!.geometry;
    const pos = g.getAttribute('position').array, nor = g.getAttribute('normal').array;
    const U = uv.uv[c.mesh]!;
    for (const t of c.tris) {
      const v = t * 3;
      const ax = U[v * 2]!, ay = U[v * 2 + 1]!, bx = U[v * 2 + 2]!, by = U[v * 2 + 3]!, cx = U[v * 2 + 4]!, cy = U[v * 2 + 5]!;
      const x0 = Math.max(c.x, Math.floor(Math.min(ax, bx, cx) - 1.2)), x1 = Math.min(c.x + c.w - 1, Math.ceil(Math.max(ax, bx, cx) + 1.2));
      const y0 = Math.max(c.y, Math.floor(Math.min(ay, by, cy) - 1.2)), y1 = Math.min(c.y + c.h - 1, Math.ceil(Math.max(ay, by, cy) + 1.2));
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        for (let s = 0; s < SUB; s++) {
          const o = (y * W + x) * SUB + s;
          if (best[o] === 0) continue;
          const px = x + S[s]![0], py = y + S[s]![1];
          let u = 0, w = 0, d = Infinity;
          if (Math.abs(det) > 1e-9) {
            u = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det;
            w = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det;
            if (u >= 0 && w >= 0 && u + w <= 1) d = 0;
          }
          if (d > 0) {
            // nearest point on the three edges
            const E: [number, number, number, number, number][] = [[ax, ay, bx, by, 0], [bx, by, cx, cy, 1], [cx, cy, ax, ay, 2]];
            for (const [ex, ey, fx, fy, e] of E) {
              const l2 = (fx - ex) ** 2 + (fy - ey) ** 2;
              const q = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - ex) * (fx - ex) + (py - ey) * (fy - ey)) / l2)) : 0;
              const dd = Math.hypot(px - ex - (fx - ex) * q, py - ey - (fy - ey) * q);
              if (dd < d) {
                d = dd;
                if (e === 0) { u = 1 - q; w = q; }
                else if (e === 1) { u = 0; w = 1 - q; }
                else { u = q; w = 0; }
              }
            }
          }
          if (d > 1.6 || d >= best[o]!) continue;
          best[o] = d;
          const r = 1 - u - w;
          const q = o * 6;
          const P = (a: ArrayLike<number>, z: number): number => a[v * 3 + z]! * u + a[v * 3 + 3 + z]! * w + a[v * 3 + 6 + z]! * r;
          // pulled 6 mm toward the triangle's middle, off any wall or edge it runs into
          const G = (z: number): number => (pos[v * 3 + z]! + pos[v * 3 + 3 + z]! + pos[v * 3 + 6 + z]!) / 3;
          const p = [P(pos, 0), P(pos, 1), P(pos, 2)], gg = [G(0), G(1), G(2)];
          const l = Math.hypot(gg[0]! - p[0]!, gg[1]! - p[1]!, gg[2]! - p[2]!);
          const pull = l > 1e-6 ? Math.min(0.35, 0.006 / l) : 0;
          for (let z = 0; z < 3; z++) data[q + z] = p[z]! + (gg[z]! - p[z]!) * pull;
          const n = [P(nor, 0), P(nor, 1), P(nor, 2)];
          const nl = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
          for (let z = 0; z < 3; z++) data[q + 3 + z] = n[z]! / nl;
          if (at[y * W + x]! < 0) {
            at[y * W + x] = list.length;
            list.push(y * W + x);
          }
        }
      }
    }
    void k;
  });
  const pts = f32(list.length * SUB * 6);
  list.forEach((t, i) => pts.set(data.subarray(t * SUB * 6, (t + 1) * SUB * 6), i * SUB * 6));
  return { pts, texel: Uint32Array.from(list), chart };
}

/** Points for a vertex mesh: one per distinct (position, normal), sampled just inside its incident triangles. */
function vertexPoints(m: THREE.Mesh, leaf: boolean): { pts: Float32Array; of: Uint32Array; n: number } {
  const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh) : null;
  const pos = m.geometry.getAttribute('position'), nor = m.geometry.getAttribute('normal');
  if (m.matrixAutoUpdate) m.updateMatrix();
  if (inst) {
    // one sample per instance, at the middle of its geometry
    m.geometry.computeBoundingBox();
    const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
    const pts = f32(inst.count * SUB * 6);
    const m4 = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let i = 0; i < inst.count; i++) {
      inst.getMatrixAt(i, m4);
      p.copy(c).applyMatrix4(m4.premultiply(m.matrix));
      pts.set([p.x, p.y, p.z, 0, 1, 0], i * SUB * 6);
    }
    return { pts, of: Uint32Array.from({ length: inst.count }, (_, i) => i), n: inst.count };
  }
  const key = new Map<string, number>();
  const of = new Uint32Array(pos.count);
  const subs: number[][] = [];
  const idx = m.geometry.index;
  const at = (k: number): number => (idx ? idx.getX(k) : k);
  const n = idx ? idx.count : pos.count;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3(), g = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(m.matrix);
  for (let t = 0; t + 2 < n; t += 3) {
    g.set(0, 0, 0);
    for (let c = 0; c < 3; c++) g.add(v.fromBufferAttribute(pos, at(t + c)));
    g.multiplyScalar(1 / 3);
    for (let c = 0; c < 3; c++) {
      const i = at(t + c);
      v.fromBufferAttribute(pos, i);
      w.fromBufferAttribute(nor, i);
      const k = `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}|${Math.round(w.x * 20)},${Math.round(w.y * 20)},${Math.round(w.z * 20)}`;
      let id = key.get(k);
      if (id === undefined) {
        key.set(k, (id = subs.length));
        subs.push([]);
      }
      of[i] = id;
      const s = subs[id]!;
      if (s.length >= SUB * 6) continue;
      const l = v.distanceTo(g);
      q.copy(v).lerp(g, l > 1e-6 ? Math.min(0.4, Math.max(0.12, 0.008 / l)) : 0).applyMatrix4(m.matrix);
      w.applyMatrix3(nm).normalize();
      s.push(q.x, q.y, q.z, w.x, w.y, w.z);
    }
  }
  const pts = f32(subs.length * SUB * 6);
  subs.forEach((s, i) => pts.set(leaf ? s.slice(0, 6) : s, i * SUB * 6));
  return { pts, of, n: pos.count };
}

// ------------------------------------------------------------------------------------------------ atlas clean-up
interface Atlas {
  soft: Float32Array;
  sun: Float32Array;
  /** Direction moment xyz and weight. */
  mom: Float32Array;
  ok: Uint8Array;
}
/** Edge-aware a-trous filter of the soft light within each chart (the sun's crisp patches are kept apart). */
function denoise(a: Atlas, chart: Int32Array, nor: Float32Array, W: number, H: number, passes: number): void {
  let src = a.soft;
  let dst = new Float32Array(src.length);
  let ms = a.mom;
  let md = new Float32Array(ms.length);
  const K = [1, 2 / 3, 1 / 6];
  for (let p = 0; p < passes; p++) {
    const step = 1 << p;
    const sl = 0.55 / (1 + p * 0.9);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!a.ok[i]) continue;
      const c = chart[i]!;
      const l0 = src[i * 3]! * 0.3 + src[i * 3 + 1]! * 0.59 + src[i * 3 + 2]! * 0.11;
      const s = [0, 0, 0, 0, 0, 0, 0];
      let ws = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx * step, yy = y + dy * step;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (chart[j] !== c || !a.ok[j]) continue;
        const nd = nor[i * 3]! * nor[j * 3]! + nor[i * 3 + 1]! * nor[j * 3 + 1]! + nor[i * 3 + 2]! * nor[j * 3 + 2]!;
        if (nd < 0.9) continue;
        const l = src[j * 3]! * 0.3 + src[j * 3 + 1]! * 0.59 + src[j * 3 + 2]! * 0.11;
        const d = (l - l0) / (sl * (l0 + 0.12));
        const w = K[Math.abs(dx)]! * K[Math.abs(dy)]! * Math.exp(-d * d * 0.5) * nd;
        ws += w;
        s[0]! += src[j * 3]! * w;
        s[1]! += src[j * 3 + 1]! * w;
        s[2]! += src[j * 3 + 2]! * w;
        for (let q = 0; q < 4; q++) s[3 + q]! += ms[j * 4 + q]! * w;
      }
      for (let q = 0; q < 3; q++) dst[i * 3 + q] = s[q]! / ws;
      for (let q = 0; q < 4; q++) md[i * 4 + q] = s[3 + q]! / ws;
    }
    [src, dst] = [dst, src];
    [ms, md] = [md, ms];
  }
  a.soft.set(src);
  a.mom.set(ms);
}
/** Grow lit texels into the buried / empty ones, inside each chart first, then anywhere (nothing samples those). */
function dilate(a: Atlas, chart: Int32Array, W: number, H: number): void {
  let open: number[] = [];
  for (let i = 0; i < W * H; i++) if (!a.ok[i] && chart[i]! >= 0) open.push(i);
  for (let round = 0; round < 400 && open.length; round++) {
    const next: number[] = [];
    const done: number[] = [];
    for (const i of open) {
      const x = i % W, y = (i / W) | 0;
      let n = 0;
      const s = new Float64Array(10);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (!a.ok[j] || chart[j] !== chart[i]) continue;
        n++;
        for (let q = 0; q < 3; q++) {
          s[q]! += a.soft[j * 3 + q]!;
          s[3 + q]! += a.sun[j * 3 + q]!;
        }
        for (let q = 0; q < 4; q++) s[6 + q]! += a.mom[j * 4 + q]!;
      }
      if (!n) {
        next.push(i);
        continue;
      }
      for (let q = 0; q < 3; q++) {
        a.soft[i * 3 + q] = s[q]! / n;
        a.sun[i * 3 + q] = s[3 + q]! / n;
      }
      for (let q = 0; q < 4; q++) a.mom[i * 4 + q] = s[6 + q]! / n;
      done.push(i);
    }
    for (const i of done) a.ok[i] = 1;
    if (!done.length) break;
    open = next;
  }
}
const unitDir = (x: number, y: number, z: number, w: number, out: Float32Array, o: number): void => {
  const l = Math.hypot(x, y, z);
  out[o] = l > 1e-9 ? x / l : 0;
  out[o + 1] = l > 1e-9 ? y / l : 1;
  out[o + 2] = l > 1e-9 ? z / l : 0;
  out[o + 3] = w > 1e-9 ? Math.min(1, l / w) : 0;
};

// ------------------------------------------------------------------------------------------------ one section
async function bake(id: FlagshipSectionId): Promise<void> {
  const t0 = performance.now();
  const i = FLAGSHIP_SECTION_IDS.indexOf(id);
  const b = section(id);
  const plan = b.group.userData.plan as { za: number; zb: number };
  const zLo = plan.za - PAD, zHi = plan.zb + PAD;
  const geo = traceGeometry(i, zLo, zHi);
  const scene = buildScene(geo.verts, geo.mat, geo.flags, shared);
  const lights: LightSet = { lamps: [], coves: [], portals: [], roofs: [] };
  for (let k = Math.max(0, i - 1); k <= Math.min(FLAGSHIP_SECTION_IDS.length - 1, i + 1); k++) lightsOf(section(FLAGSHIP_SECTION_IDS[k]!), lights, zLo, zHi);
  const cache = buildCache(scene, { x: [-3.1, 3.1], y: [0.9, 10.6], z: [zLo, zHi] }, shared);
  const vis = buildVis(cache, lights, shared);
  const albedo = f32(geo.mats.length * 3), emit = f32(geo.mats.length * 3);
  geo.mats.forEach((name, k) => {
    const m = BAKE_MATERIALS[name];
    const c = geo.colours.get(name) ?? m?.albedo;
    if (!c) throw new Error(`no bake albedo for material "${name}"`);
    if (!m) log(`note: ${name} uses its own colour ${c.map((v) => v.toFixed(2)).join(', ')}`);
    albedo.set(c, k * 3);
    if (m?.emit) emit.set(m.emit, k * 3);
  });
  let zMin = Infinity, zMax = -Infinity;
  for (let k = 2; k < geo.verts.length; k += 3) {
    zMin = Math.min(zMin, geo.verts[k]!);
    zMax = Math.max(zMax, geo.verts[k]!);
  }
  const N = FLAGSHIP_SECTION_IDS.length - 1;
  const ts: TransportScene = { scene, albedo, emit, lights, cache, vis, zEnd: [i <= 1 ? -1e4 : zMin, i >= N - 1 ? 1e4 : zMax] };
  log(`${id}: ${scene.count} triangles, ${lights.lamps.length} lamps, ${lights.coves.length} cove pieces, ${lights.portals.length} portals, ${cache.nodes} cache nodes (${((performance.now() - t0) / 1000).toFixed(1)} s)`);

  const counter = new Int32Array(shared(4));
  const pool = Array.from({ length: threads }, () => new Worker(new URL('./bakeWorker.ts', import.meta.url), { workerData: { scene: ts, counter }, execArgv: ['--import', 'tsx'] }));
  const run = async (job: Job, label: string): Promise<void> => {
    const t = performance.now();
    counter[0] = 0;
    await Promise.all(pool.map((w) => new Promise<void>((ok, bad) => {
      const done = (): void => { w.off('error', bad); ok(); };
      w.once('message', done);
      w.once('error', bad);
      w.postMessage(job);
    })));
    log(`  ${label}: ${((performance.now() - t) / 1000).toFixed(1)} s`);
  };
  try {
    await run({ kind: 'learn', n: vis.d[0] * vis.d[1] * vis.d[2] * 6 }, 'light sampler');
    await run({ kind: 'direct', n: cache.nodes }, 'direct cache');
    for (let p = 0; p < Q.bounces; p++) {
      await run({ kind: 'bounce', n: cache.nodes, pass: p }, `bounce ${p + 1}`);
      cache.total.set(cache.next);
    }
    if (args.some((a) => a.startsWith('--at='))) {
      // debug: the light at one point, by source: --at=x,y,z,nx,ny,nz
      // (several points: separate with `;`). `+-` is the spread of one final-quality estimate.
      for (const at of opt('at', '').split(';')) {
        const [x, y, z, nx, ny, nz] = at.split(',').map(Number) as [number, number, number, number, number, number];
        const t = new Transport(ts);
        const show = (l: string, f: (n: number) => void, n: number): void => {
          const v: number[] = [];
          for (let k = 0; k < 200; k++) {
            t.reset();
            f(n);
            v.push(t.acc.g);
          }
          const m = v.reduce((a, c) => a + c, 0) / v.length;
          log(`  ${at} ${l}: ${m.toFixed(3)} +- ${Math.sqrt(v.reduce((a, c) => a + (c - m) ** 2, 0) / v.length).toFixed(3)} max ${Math.max(...v).toFixed(2)}`);
        };
        // each light alone: its true share against the share of samples it gets
        t.reset();
        t.lightsAt(x, y, z, nx, ny, nz, 1, 1, false);
        const share = t.shares();
        const rows = share.map((p, l) => {
          const pick = <T,>(a: T[], o: number): T[] => (l >= o && l < o + a.length ? [a[l - o]!] : []);
          const L: LightSet = { lamps: pick(lights.lamps, 0), coves: pick(lights.coves, lights.lamps.length), portals: pick(lights.portals, lights.lamps.length + lights.coves.length), roofs: [] };
          const o = new Transport({ ...ts, lights: L, vis: { ...vis, v: new Float32Array(vis.v.length).fill(1), lights: 1 } });
          o.reset();
          o.lightsAt(x, y, z, nx, ny, nz, 600, 1, false);
          return { l, e: o.acc.g, p, what: L.lamps[0] ? `lamp ${L.lamps[0].kind}` : L.coves[0] ? `cove x ${L.coves[0].a[0].toFixed(2)} y ${L.coves[0].a[1].toFixed(2)}` : `portal x ${L.portals[0]!.o[0].toFixed(2)} y ${L.portals[0]!.o[1].toFixed(2)} z ${L.portals[0]!.o[2].toFixed(1)}` };
        }).sort((a, c) => c.e / (c.p + 1e-6) * c.e - a.e / (a.p + 1e-6) * a.e).slice(0, 7);
        for (const r of rows) log(`    ${r.what}: E ${r.e.toFixed(3)} samples ${(100 * r.p).toFixed(1)} %`);
        show('sun', (n) => t.sunAt(x, y, z, nx, ny, nz, n, 1, false), Q.map.sun);
        show('lights', (n) => t.lightsAt(x, y, z, nx, ny, nz, n, 1, false), Q.map.lights);
        show('bounced', (n) => t.gather(x, y, z, nx, ny, nz, n, 1, false), Q.map.gather);
      }
      return;
    }
    // ---- lightmap
    const meshes = bakeMeshes(b);
    const maps = meshes.filter((m) => m.userData.bake === 'lightmap');
    const uv = unwrap(maps.map((m): UvMesh => ({ pos: m.geometry.getAttribute('position').array as Float32Array, nor: m.geometry.getAttribute('normal').array as Float32Array, texel: texelOf(m.name), texelAt: (box) => (draft ? 1.5 : 1) * texelOf(m.name) * (nearWalk(b, box) ? 1 : 2) })), 1024);
    const { width: W, height: H } = uv;
    const tp = texelPoints(maps, uv);
    const nt = tp.texel.length;
    const out = f32(nt * OUT);
    await run({ kind: 'final', n: nt, pts: tp.pts, out, q: Q.map, sphere: false }, `lightmap ${W} x ${H}, ${(nt / 1e6).toFixed(2)} M texels, ${uv.charts.length} charts`);
    const atlas: Atlas = { soft: new Float32Array(W * H * 3), sun: new Float32Array(W * H * 3), mom: new Float32Array(W * H * 4), ok: new Uint8Array(W * H) };
    const nor = new Float32Array(W * H * 3);
    for (let k = 0; k < nt; k++) {
      const t = tp.texel[k]!, o = k * OUT;
      if (out[o + 10]! < 0.3) continue;
      atlas.ok[t] = 1;
      for (let q = 0; q < 3; q++) {
        atlas.soft[t * 3 + q] = out[o + q]!;
        atlas.sun[t * 3 + q] = out[o + 3 + q]!;
      }
      for (let q = 0; q < 4; q++) atlas.mom[t * 4 + q] = out[o + 6 + q]!;
      for (let s = 0; s < SUB; s++) {
        const p = k * SUB * 6 + s * 6;
        if (tp.pts[p + 3] || tp.pts[p + 4] || tp.pts[p + 5]) {
          nor.set(tp.pts.subarray(p + 3, p + 6), t * 3);
          break;
        }
      }
    }
    const td = performance.now();
    denoise(atlas, tp.chart, nor, W, H, draft ? 3 : 3);
    dilate(atlas, tp.chart, W, H);
    log(`  clean-up: ${((performance.now() - td) / 1000).toFixed(1)} s`);
    const map = new Float32Array(W * H * 3), dir = new Float32Array(W * H * 4);
    for (let t = 0; t < W * H; t++) {
      for (let q = 0; q < 3; q++) map[t * 3 + q] = atlas.soft[t * 3 + q]! + atlas.sun[t * 3 + q]!;
      unitDir(atlas.mom[t * 4]!, atlas.mom[t * 4 + 1]!, atlas.mom[t * 4 + 2]!, atlas.mom[t * 4 + 3]!, dir, t * 4);
    }
    // ---- vertices, leaves, instances
    const head: LightHeader['meshes'] = [];
    const uvs: (Float32Array | null)[] = [], irr: (Float32Array | null)[] = [], vdir: (Float32Array | null)[] = [];
    const vs = meshes.filter((m) => m.userData.bake !== 'lightmap').map((m) => {
      const sphere = m.userData.bake === 'leaf' || !!(m as THREE.InstancedMesh).isInstancedMesh;
      return { m, sphere, ...vertexPoints(m, sphere) };
    });
    const results = new Map<THREE.Mesh, { e: Float32Array; d: Float32Array; n: number }>();
    for (const sphere of [false, true]) {
      const g = vs.filter((v) => v.sphere === sphere);
      const total = g.reduce((n, v) => n + v.pts.length / (SUB * 6), 0);
      if (!total) continue;
      const pts = f32(total * SUB * 6), o2 = f32(total * OUT);
      let p = 0;
      const base = g.map((v) => { const s = p; pts.set(v.pts, s * SUB * 6); p += v.pts.length / (SUB * 6); return s; });
      await run({ kind: 'final', n: total, pts, out: o2, q: sphere ? Q.leaf : Q.vertex, sphere }, `${sphere ? 'leaves' : 'vertices'} ${total}`);
      g.forEach((v, k) => {
        const e = new Float32Array(v.n * 3), d = new Float32Array(v.n * 4);
        for (let q = 0; q < v.n; q++) {
          const o = (base[k]! + v.of[q]!) * OUT;
          for (let c = 0; c < 3; c++) e[q * 3 + c] = o2[o + c]! + o2[o + 3 + c]!;
          unitDir(o2[o + 6]!, o2[o + 7]!, o2[o + 8]!, o2[o + 9]!, d, q * 4);
        }
        results.set(v.m, { e, d, n: v.n });
      });
    }
    let k = 0;
    for (const m of meshes) {
      const r = results.get(m);
      if (r) {
        head.push({ name: m.name, kind: 'vertex', n: r.n });
        uvs.push(null);
        irr.push(r.e);
        vdir.push(r.d);
      } else {
        head.push({ name: m.name, kind: 'lightmap', n: m.geometry.getAttribute('position').count });
        uvs.push(uv.uv[k++]!);
        irr.push(null);
        vdir.push(null);
      }
    }
    // ---- reflection probe: at the Promenade's eye height mid-section, or in the middle of a void
    const zc = (plan.za + plan.zb) / 2;
    const p: [number, number, number] = b.id === 'grove' || b.id === 'atrium' ? [0.6, IX.floor[1] + 0.4, zc] : [-1.55, IX.floor[1] + 1.35, zc];
    const probe = f32(PROBE.width * PROBE.height * 3);
    await run({ kind: 'probe', n: PROBE.height, p, w: PROBE.width, h: PROBE.height, spp: Q.probe, out: probe }, 'reflection probe');
    let mean = 0;
    let wsum = 0;
    for (let y = 0; y < PROBE.height; y++) {
      const w = Math.cos(((y + 0.5) / PROBE.height - 0.5) * Math.PI);
      for (let x = 0; x < PROBE.width; x++) {
        const o = (y * PROBE.width + x) * 3;
        mean += Math.min(6, probe[o]! * 0.3 + probe[o + 1]! * 0.59 + probe[o + 2]! * 0.11) * w;
        wsum += w;
      }
    }
    const header: LightHeader = { v: 1, id, hash: geometryHash(meshes.map(bakeHashInput)), width: W, height: H, meshes: head, probe: { p, ...PROBE, mean: +((mean / wsum) * Math.PI).toFixed(4) } };
    const raw = encodeLight({ header, map, dir, probe, uv: uvs, irr, vdir });
    const file = deflateSync(raw, { level: 9 });
    fs.mkdirSync(outDir, { recursive: true });
    const dst = path.join(outDir, `${id}.light`);
    fs.writeFileSync(`${dst}.tmp`, file);
    fs.renameSync(`${dst}.tmp`, dst);
    log(`${id}: ${(file.length / 1048576).toFixed(2)} MB in ${((performance.now() - t0) / 1000).toFixed(0)} s (probe mean ${header.probe.mean})`);
  } finally {
    await Promise.all(pool.map((w) => w.terminate()));
  }
  void REPS;
}

for (const id of ids) {
  await bake(id);
  // keep only what the next section needs
  for (const k of [...built.keys()]) if (Math.abs(FLAGSHIP_SECTION_IDS.indexOf(k) - FLAGSHIP_SECTION_IDS.indexOf(id)) > 2) built.delete(k);
}
