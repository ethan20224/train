import * as THREE from 'three';
import type { WallPatch } from '../../../metro/cavernRelief';

export interface ReliefVertex { inset: number; skin: number }
export interface ReliefGrid<T extends ReliefVertex> {
  geometry: THREE.BufferGeometry; nu: number; ny: number; triangles: number;
  /** Visit every vertex that stands clear of the skin: place, normal, how far below its surroundings it lies (m). */
  each(visit: (p: THREE.Vector3, n: THREE.Vector3, v: T, u: number, y: number, cavity: number) => void): void;
}

/** A height field over a patch of the shell (src/metro/cavernRelief.ts) as one mesh; cells that lie behind the skin are left out. */
export function reliefMesh<T extends ReliefVertex>(patch: WallPatch, field: (u: number, y: number) => T, y0: number, y1: number, pu: number, py: number, colour: (v: T, n: THREE.Vector3, p: THREE.Vector3, u: number, y: number, cavity: number) => readonly [number, number, number, number]): ReliefGrid<T> {
  const nu = Math.round(patch.uMax / pu) + 1, ny = Math.round((y1 - y0) / py) + 1, du = patch.uMax / (nu - 1), dy = (y1 - y0) / (ny - 1), v: T[] = [], p: THREE.Vector3[] = [], n: THREE.Vector3[] = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < ny; j++) { const q = field(i * du, y0 + j * dy), w = patch.point(i * du, y0 + j * dy, q.inset); v.push(q); p.push(new THREE.Vector3(w.x, w.y, w.z)); }
  const id = (i: number, j: number): number => i * ny + j, a = new THREE.Vector3(), b = new THREE.Vector3(), cavity = new Float32Array(p.length);
  for (let i = 0; i < nu; i++) for (let j = 0; j < ny; j++) {
    a.subVectors(p[id(Math.min(nu - 1, i + 1), j)]!, p[id(Math.max(0, i - 1), j)]!); b.subVectors(p[id(i, Math.min(ny - 1, j + 1))]!, p[id(i, Math.max(0, j - 1))]!);
    const c = new THREE.Vector3().crossVectors(a, b); if (c.lengthSq() < 1e-12) c.set(0, 1, 0);
    n.push(c.normalize());
    let s = 0;
    for (const [x, y] of [[2, 0], [-2, 0], [0, 2], [0, -2], [4, 0], [-4, 0], [0, 4], [0, -4], [8, 0], [-8, 0], [0, 8], [0, -8]] as const) s += v[id(Math.min(nu - 1, Math.max(0, i + x)), Math.min(ny - 1, Math.max(0, j + y)))]!.inset;
    cavity[id(i, j)] = s / 12 - v[id(i, j)]!.inset;
  }
  const map = new Int32Array(p.length).fill(-1), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const vert = (k: number): number => {
    if (map[k]! < 0) {
      const u = Math.floor(k / ny) * du, y = y0 + (k % ny) * dy, c = colour(v[k]!, n[k]!, p[k]!, u, y, cavity[k]!);
      map[k] = pos.length / 3; pos.push(p[k]!.x, p[k]!.y, p[k]!.z); nor.push(n[k]!.x, n[k]!.y, n[k]!.z); uv.push(u, y); col.push(...c);
    }
    return map[k]!;
  };
  for (let i = 0; i + 1 < nu; i++) for (let j = 0; j + 1 < ny; j++) {
    const q = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
    if (q.every((k) => v[k]!.inset < v[k]!.skin - 0.1)) continue;
    const [A, B, C, D] = q.map(vert) as [number, number, number, number];
    // split along the shorter diagonal, so ridges stay ridges
    if (p[q[0]!]!.distanceToSquared(p[q[2]!]!) < p[q[1]!]!.distanceToSquared(p[q[3]!]!)) idx.push(A, B, C, A, C, D); else idx.push(A, B, D, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  return { geometry: g, nu, ny, triangles: idx.length / 3, each(visit) { for (let k = 0; k < p.length; k++) if (v[k]!.inset > v[k]!.skin + 0.05) visit(p[k]!, n[k]!, v[k]!, Math.floor(k / ny) * du, y0 + (k % ny) * dy, cavity[k]!); } };
}
