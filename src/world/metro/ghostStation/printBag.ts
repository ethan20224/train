import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Where each picture of prints.ts sits in the atlas, and the quads that show them (no canvas here: this also runs in the worker). */
export const ATLAS_SIZE = 2048;
const S = ATLAS_SIZE;
/** Atlas rectangles in pixels: x, y, w, h. */
export const PRINT_RECTS = {
  map: [0, 0, 1024, 720], paper: [1024, 0, 560, 760], rules: [1584, 0, 464, 640],
  tablet: [0, 720, 1024, 220], carName: [0, 940, 1024, 100], firstAid: [1024, 760, 300, 380], firstAidRules: [1324, 760, 260, 380],
  carEnd: [0, 1040, 640, 100], carNumber: [640, 1040, 200, 100],
  adTea: [0, 1140, 512, 200], adMask: [512, 1140, 512, 200], adSoap: [1024, 1140, 512, 200], adQuiet: [1536, 1140, 512, 200],
  shelterSign: [0, 1340, 800, 240], numbers: [800, 1340, 1248, 90], maskNotice: [1584, 640, 464, 480], canteen: [800, 1430, 640, 150],
  tunnel: [1440, 1430, 420, 150], logbook: [0, 1580, 520, 360], emblem: [520, 1580, 256, 256], tin: [776, 1580, 256, 160], letter: [1032, 1580, 300, 380], bunks: [1332, 1580, 400, 200],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type PrintName = keyof typeof PRINT_RECTS;

/** Quads that show atlas pictures; one mesh per bag. */
export class PrintBag {
  private readonly parts: THREE.BufferGeometry[] = [];
  private put(g: THREE.BufferGeometry, name: PrintName, m: THREE.Matrix4, sub: readonly [number, number] = [0, 1]): void {
    const [x, y, w, h] = PRINT_RECTS[name], uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 1 + (w - 2) * (sub[0] + (sub[1] - sub[0]) * uv.getX(i))) / S, 1 - (y + 1 + (h - 2) * (1 - uv.getY(i))) / S);
    this.parts.push(g.applyMatrix4(m));
  }
  /** Flat sheet of width `w` (height from the picture's shape), facing the matrix's +z. */
  quad(name: PrintName, m: THREE.Matrix4, w: number): void { const [, , a, b] = PRINT_RECTS[name]; this.put(new THREE.PlaneGeometry(w, (w * b) / a), name, m); }
  /** One of `n` equal cells across a picture. */
  cell(name: PrintName, i: number, n: number, m: THREE.Matrix4, w: number): void { const [, , a, b] = PRINT_RECTS[name]; this.put(new THREE.PlaneGeometry(w, (w * b * n) / a), name, m, [i / n, (i + 1) / n]); }
  /** A sheet that curls: `lift(u, v)` metres off the plane. */
  sheet(name: PrintName, m: THREE.Matrix4, w: number, lift: (u: number, v: number) => number): void {
    const [, , a, b] = PRINT_RECTS[name], g = new THREE.PlaneGeometry(w, (w * b) / a, 14, 10), p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) p.setZ(i, lift(uv.getX(i), uv.getY(i)));
    g.computeVertexNormals();
    this.put(g, name, m);
  }
  merge(): THREE.BufferGeometry { return mergeGeometries(this.parts, false)!; }
}

