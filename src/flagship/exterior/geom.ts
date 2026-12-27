import * as THREE from 'three';
import { BRUSH_TILE, type FlagshipExteriorMaterials } from './materials';

/**
 * Small mesh-building kit for the Flagship exterior: per-material vertex buffers ("buckets"), self-orienting quads and
 * parametric grids with analytic (finite-difference) normals, so neighbouring surfaces built from the same analytic
 * description shade seamlessly. Everything is train-local (x, y above the rail, z from the nose).
 */
export type Bucket = 'bronze' | 'champagne' | 'brass' | 'glass' | 'skirt' | 'rubber' | 'interior' | 'endRoom' | 'windows';
export const BUCKETS: readonly Bucket[] = ['bronze', 'skirt', 'champagne', 'brass', 'rubber', 'interior', 'endRoom', 'windows', 'glass'];
/** 'endRoom': a stand-in room behind an end's glass, in its own mesh so it can yield to the real interior. */
const FAKE_ROOMS: readonly Bucket[] = ['interior', 'endRoom'];

export type V3 = [number, number, number];
export type RGB = [number, number, number];

export class Buf {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  /** Interior-mapped windows only: (u, v, w, h) and (seed, depth) per vertex (see interiorMap.ts). */
  readonly room: number[] = [];
  readonly room2: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  vertex(p: V3, n: V3, u: number, v: number, c?: RGB): number {
    this.pos.push(p[0], p[1], p[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.uv.push(u, v);
    if (c) this.col.push(c[0], c[1], c[2]);
    return this.count - 1;
  }
  /** A window vertex with its room coordinates. */
  roomVertex(p: V3, n: V3, room: readonly [number, number, number, number], room2: readonly [number, number]): number {
    this.room.push(...room);
    this.room2.push(...room2);
    return this.vertex(p, n, p[2] / 0.6, 0);
  }
  /** Triangle a-b-c, flipped if its geometric normal disagrees with the vertex normals. */
  tri(a: number, b: number, c: number): void {
    const P = this.pos;
    const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!;
    const ux = P[b * 3]! - ax, uy = P[b * 3 + 1]! - ay, uz = P[b * 3 + 2]! - az;
    const vx = P[c * 3]! - ax, vy = P[c * 3 + 1]! - ay, vz = P[c * 3 + 2]! - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const area2 = nx * nx + ny * ny + nz * nz;
    if (area2 < 1e-14) return; // degenerate
    const N = this.nor;
    const sx = N[a * 3]! + N[b * 3]! + N[c * 3]!;
    const sy = N[a * 3 + 1]! + N[b * 3 + 1]! + N[c * 3 + 1]!;
    const sz = N[a * 3 + 2]! + N[b * 3 + 2]! + N[c * 3 + 2]!;
    if (nx * sx + ny * sy + nz * sz >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }
  /** Quad a-b-c-d (in order around its edge). */
  quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

export class Buckets {
  private readonly m = new Map<Bucket, Buf>();
  get(b: Bucket): Buf {
    let x = this.m.get(b);
    if (!x) {
      x = new Buf();
      this.m.set(b, x);
    }
    return x;
  }
  has(b: Bucket): boolean {
    const x = this.m.get(b);
    return !!x && x.idx.length > 0;
  }
  /** Append another set of buckets (merging), optionally folding some buckets into others (fewer draw calls far away). */
  absorb(o: Buckets, remap: Partial<Record<Bucket, Bucket>> = {}): void {
    for (const b of BUCKETS) {
      if (!o.has(b)) continue;
      const src = o.get(b);
      const dst = this.get(remap[b] ?? b);
      const base = dst.count;
      dst.pos.push(...src.pos);
      dst.nor.push(...src.nor);
      dst.uv.push(...src.uv);
      dst.col.push(...src.col);
      dst.room.push(...src.room);
      dst.room2.push(...src.room2);
      for (const i of src.idx) dst.idx.push(i + base);
    }
  }
}

/** Default brushed-metal UVs: u along the train, v around it. */
export const uvOf = (p: V3, around: number): [number, number] => [p[2] / BRUSH_TILE, around / BRUSH_TILE];

/**
 * Parametric grid S(u, v) over the given sample values. Normals by central differences of S (falls back to `hint`
 * where S degenerates), always turned to agree with `hint(p)` (the outward direction). `around(p, u, v)` gives the
 * brushing-texture v coordinate; `color` per vertex for the interior bucket.
 */
export function paramGrid(
  buf: Buf,
  us: readonly number[],
  vs: readonly number[],
  S: (u: number, v: number) => V3,
  hint: (p: V3) => V3,
  opts: { around?: (p: V3, u: number, v: number) => number; color?: (p: V3, u: number, v: number) => RGB; flat?: V3 } = {},
): void {
  const base = buf.count;
  const du = 1e-4 * (Math.abs(us[us.length - 1]! - us[0]!) || 1);
  const dv = 1e-4 * (Math.abs(vs[vs.length - 1]! - vs[0]!) || 1);
  for (let i = 0; i < us.length; i++) {
    for (let j = 0; j < vs.length; j++) {
      const u = us[i]!;
      const v = vs[j]!;
      const p = S(u, v);
      let n: V3;
      if (opts.flat) n = opts.flat;
      else {
        const a = S(u + du, v);
        const b = S(u - du, v);
        const c = S(u, v + dv);
        const d = S(u, v - dv);
        const tu: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const tv: V3 = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        n = [tu[1] * tv[2] - tu[2] * tv[1], tu[2] * tv[0] - tu[0] * tv[2], tu[0] * tv[1] - tu[1] * tv[0]];
        const h = hint(p);
        const l = Math.hypot(n[0], n[1], n[2]);
        if (l < 1e-12) n = h;
        else if (n[0] * h[0] + n[1] * h[1] + n[2] * h[2] < 0) n = [-n[0], -n[1], -n[2]];
      }
      const around = opts.around ? opts.around(p, u, v) : p[1] + Math.abs(p[0]);
      const [tu, tv] = uvOf(p, around);
      buf.vertex(p, n, tu, tv, opts.color ? opts.color(p, u, v) : undefined);
    }
  }
  const nv = vs.length;
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < nv - 1; j++) {
      const a = base + i * nv + j;
      buf.quad(a, a + nv, a + nv + 1, a + 1);
    }
  }
}

/** Evenly spaced values from a to b with at most `step` between them (both ends included). */
export function span(a: number, b: number, step: number): number[] {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step - 1e-9));
  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
}

/** Sorted, de-duplicated union. */
export function merged(...lists: readonly (readonly number[])[]): number[] {
  const all = lists.flat().sort((a, b) => a - b);
  return all.filter((v, i) => i === 0 || v - all[i - 1]! > 1e-7);
}

/**
 * Fake interior seen through the glass (until Task 3's window shader): per deck, a dim floor rising to a warm lit
 * ceiling with a bright cove line just under it, and a dark slab band between decks, so the glass reads as lit rooms
 * on three storeys rather than a flat panel. Heights above the rail.
 */
export function deckGlow(strength = 1): (p: V3) => RGB {
  const floors = [1.1, 4.1, 7.1, 10.1];
  return (p) => {
    const y = p[1];
    let k = 0;
    while (k < 2 && y >= floors[k + 1]!) k++;
    const f = floors[k]!;
    const ceil = f + 2.72;
    let e: number;
    if (y < f) e = 0.04;
    else if (y > ceil) e = 0.035; // slab edge
    else {
      const t = (y - f) / (ceil - f);
      e = 0.1 + 0.42 * Math.pow(t, 2.2);
      if (t > 0.86 && t < 0.95) e += 0.45 * Math.sin(((t - 0.86) / 0.09) * Math.PI); // cove light
    }
    // a gentle lamp-pool rhythm along the train so long ribbons are not uniform
    const pool = 0.82 + 0.18 * Math.cos(p[2] * 1.15 + Math.sin(p[2] * 0.37) * 1.7);
    e *= strength * (y >= f && y <= ceil ? pool : 1);
    return [1.0 * e, 0.52 * e, 0.2 * e];
  };
}

/** Bake buckets into meshes (one per material). Geometry may be translated by -origin (for LOD pivots). */
export type BucketShapes = Partial<Record<Bucket, THREE.BufferGeometry>>;
/** One geometry per filled bucket. */
export function bucketShapes(bk: Buckets, name: string, origin?: THREE.Vector3, only?: readonly Bucket[]): BucketShapes {
  const out: BucketShapes = {};
  for (const b of BUCKETS) {
    if (!bk.has(b) || (only && !only.includes(b))) continue;
    const src = bk.get(b);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(src.pos);
    if (origin) {
      for (let k = 0; k < pos.length; k += 3) {
        pos[k] = pos[k]! - origin.x;
        pos[k + 1] = pos[k + 1]! - origin.y;
        pos[k + 2] = pos[k + 2]! - origin.z;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(src.nor), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(src.uv), 2));
    if (FAKE_ROOMS.includes(b)) {
      if (src.col.length !== src.pos.length) throw new Error(`flagship ${name}: interior bucket without colours`);
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(src.col), 3));
    }
    if (b === 'windows') {
      if (src.room.length !== src.count * 4) throw new Error(`flagship ${name}: window bucket without room coordinates`);
      geo.setAttribute('aRoom', new THREE.BufferAttribute(new Float32Array(src.room), 4));
      geo.setAttribute('aRoom2', new THREE.BufferAttribute(new Float32Array(src.room2), 2));
    }
    const count = src.count;
    geo.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(src.idx, 1) : new THREE.Uint16BufferAttribute(src.idx, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    out[b] = geo;
  }
  return out;
}
export function bucketsToGroup(bk: Buckets, mats: FlagshipExteriorMaterials, name: string, origin?: THREE.Vector3, only?: readonly Bucket[]): THREE.Group {
  return shapesToGroup(bucketShapes(bk, name, origin, only), mats, name);
}
export function shapesToGroup(shapes: BucketShapes, mats: FlagshipExteriorMaterials, name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const b of BUCKETS) {
    const geo = shapes[b];
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mats[b === 'endRoom' ? 'interior' : b]);
    mesh.name = `${name}-${b}`;
    mesh.castShadow = false; // trains never bake into the static sun map
    mesh.receiveShadow = b !== 'glass' && !FAKE_ROOMS.includes(b) && b !== 'windows';
    mesh.userData.noShadow = true;
    if (b === 'glass') mesh.renderOrder = 2;
    g.add(mesh);
  }
  return g;
}

/** Level-of-detail recipe shared by the body and the prows. */
export interface LodSpec {
  /** Profile sampling: max turn per step on arcs (rad), max straight step (m). */
  maxTurn: number;
  maxLen: number;
  /** Rows across each rounded opening corner. */
  cornerSteps: number;
  /** Prow fillet steps and face columns. */
  filletSteps: number;
  faceCols: number;
  /** Gaskets, joint reveal lines, small returns. */
  gaskets: boolean;
  /** Brass pinstripes, champagne mullions / ribs. */
  lines: boolean;
  /** 'glass': cut openings with glass + interior; 'bands': solid skin with lit glazing bands. */
  glazing: 'glass' | 'bands';
}
export const LODS: readonly [LodSpec, LodSpec, LodSpec] = [
  { maxTurn: Math.PI / 40, maxLen: 0.6, cornerSteps: 4, filletSteps: 10, faceCols: 18, gaskets: true, lines: true, glazing: 'glass' },
  { maxTurn: Math.PI / 16, maxLen: 1.6, cornerSteps: 2, filletSteps: 5, faceCols: 8, gaskets: false, lines: true, glazing: 'glass' },
  { maxTurn: Math.PI / 7, maxLen: 4, cornerSteps: 1, filletSteps: 2, faceCols: 4, gaskets: false, lines: false, glazing: 'bands' },
];

/** Offset a parametric surface by d along its (numerical) unit normal, oriented by `hint`. */
export function offsetSurface(S: (u: number, v: number) => V3, d: number, hint: (p: V3) => V3, eps = 1e-4): (u: number, v: number) => V3 {
  return (u, v) => {
    const p = S(u, v);
    const a = S(u + eps, v);
    const b = S(u - eps, v);
    const c = S(u, v + eps);
    const e = S(u, v - eps);
    const tu: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const tv: V3 = [c[0] - e[0], c[1] - e[1], c[2] - e[2]];
    let n: V3 = [tu[1] * tv[2] - tu[2] * tv[1], tu[2] * tv[0] - tu[0] * tv[2], tu[0] * tv[1] - tu[1] * tv[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    const h = hint(p);
    if (l < 1e-12) n = h;
    else {
      n = [n[0] / l, n[1] / l, n[2] / l];
      if (n[0] * h[0] + n[1] * h[1] + n[2] * h[2] < 0) n = [-n[0], -n[1], -n[2]];
    }
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    return [p[0] + (d * n[0]) / nl, p[1] + (d * n[1]) / nl, p[2] + (d * n[2]) / nl];
  };
}
