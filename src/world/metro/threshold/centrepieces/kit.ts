import * as THREE from 'three';
import { OCULUS, THRESHOLD } from '../../../../layoutMetro';
import { tagThresholdEnv } from '../../../../lighting/looks';
import { excludeDirectionalLight } from '../../../../lighting/sunMask';
import { installCapturedBandAmbient, installSharedVoidLight } from '../../voidLight';
import { THRESHOLD_LOOK } from '../thresholdLight';

/** Shared kit of the Threshold centrepieces: one surface material whose colour, metalness, roughness and glow come from the vertices. */

export type RGB = readonly [number, number, number];
/** Linear albedo (or metal tint), metalness, roughness; `thin`: radius in metres of a wire that must stay visible at a distance; `glow`: lamp. */
export interface Paint { c: RGB; m: number; r: number; thin?: number; glow?: number }

export const BRASS: Paint = { c: [0.74, 0.55, 0.28], m: 1, r: 0.15 };
export const BRASS_SATIN: Paint = { c: [0.61, 0.44, 0.215], m: 1, r: 0.32 };
export const BRONZE: Paint = { c: [0.27, 0.193, 0.112], m: 1, r: 0.36 };
export const BRONZE_LIGHT: Paint = { c: [0.45, 0.325, 0.18], m: 1, r: 0.3 };
export const ENAMEL: Paint = { c: [0.011, 0.01, 0.0095], m: 0, r: 0.14 };
export const RECESS: Paint = { c: [0.006, 0.0055, 0.005], m: 0, r: 0.7 };
export const STEEL: Paint = { c: [0.6, 0.59, 0.57], m: 1, r: 0.24 };
export const LAMP: Paint = { c: [1, 0.76, 0.5], m: 0, r: 0.6, glow: 1 };
/** Wire radii are stored in units of this many metres. */
const THIN_UNIT = 0.03;

const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** Collects painted geometry in one frame and builds one non-indexed mesh geometry (byte colours and surface values). */
export class Bag {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private surf: number[] = [];
  private uv: number[] = [];

  add(g: THREE.BufferGeometry, p: Paint, m?: THREE.Matrix4): this {
    const s = g.index ? g.toNonIndexed() : g.clone();
    if (!s.getAttribute('normal')) s.computeVertexNormals();
    if (m) s.applyMatrix4(m);
    const a = s.getAttribute('position'), n = s.getAttribute('normal');
    for (let i = 0; i < a.count; i++) { this.pos.push(a.getX(i), a.getY(i), a.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.uv.push(-1, -1); }
    this.paint(p, a.count);
    s.dispose();
    return this;
  }
  private paint(p: Paint, n: number, k = 1): void {
    for (let i = 0; i < n; i++) {
      this.col.push(byte(p.c[0] * k), byte(p.c[1] * k), byte(p.c[2] * k), 255);
      this.surf.push(byte(p.m), byte(p.r), byte((p.thin ?? 0) / THIN_UNIT), byte(p.glow ?? 0));
    }
  }
  /** Flat polygon fan (points in order, counter-clockwise from outside); `shade` darkens each corner, `uv` marks a wall (metres along, up). */
  face(pts: ReadonlyArray<readonly [number, number, number]>, p: Paint, shade?: readonly number[], uv?: ReadonlyArray<readonly [number, number]>): void {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) { // Newell: robust for thin and slightly bent quads
      const q = pts[i]!, w = pts[(i + 1) % pts.length]!;
      nx += (q[1] - w[1]) * (q[2] + w[2]); ny += (q[2] - w[2]) * (q[0] + w[0]); nz += (q[0] - w[0]) * (q[1] + w[1]);
    }
    const l = Math.hypot(nx, ny, nz);
    if (pts.length < 3 || l < 1e-12) return;
    for (let i = 1; i + 1 < pts.length; i++) for (const k of [0, i, i + 1]) {
      const q = pts[k]!;
      this.pos.push(q[0], q[1], q[2]); this.nor.push(nx / l, ny / l, nz / l);
      this.uv.push(...(uv?.[k] ?? [-1, -1]));
      this.paint(p, 1, shade?.[k] ?? 1);
    }
  }
  get triangles(): number { return this.pos.length / 9; }
  build(withUv = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    const nb = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nb[i * 4 + k] = Math.round(this.nor[i * 3 + k]! * 127);
    g.setAttribute('normal', withUv ? new THREE.BufferAttribute(nb, 4, true) : new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aSurf', new THREE.BufferAttribute(new Uint8Array(this.surf), 4, true));
    if (withUv) g.setAttribute('aWall', new THREE.Float32BufferAttribute(this.uv, 2));
    this.pos = []; this.nor = []; this.col = []; this.surf = []; this.uv = [];
    g.computeBoundingSphere();
    return g;
  }
}

/** Adds the room's analytic light and its reflection capture, and drops the sun, as every other Threshold material does. */
export function roomLit<T extends THREE.MeshStandardMaterial>(m: T, tag: string): T {
  installSharedVoidLight(m, tag);
  excludeDirectionalLight(m);
  tagThresholdEnv(m);
  installCapturedBandAmbient(m, { cx: OCULUS.cx, cz: OCULUS.cz, radius: THRESHOLD.rOuter, holeR: THRESHOLD.rInner }, THRESHOLD_LOOK.fill);
  return m;
}
/** Chains a shader hook under a cache key. */
export function hook(m: THREE.Material, key: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const prev = m.onBeforeCompile.bind(m), k = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => { prev(s, r); fn(s); };
  m.customProgramCacheKey = () => `${k()}|${key}`;
}
export const swap = (src: string, from: string, to: string): string => {
  if (!src.includes(from)) throw new Error(`centrepieces: shader chunk changed: ${from}`);
  return src.replace(from, to);
};

/**
 * The painted-surface material. Polished metal is never even: a soft cloud in the tone and the polish keeps large brass faces from reading
 * as plastic. `extra` goes in after the surface values are known (the city's lit windows).
 */
export function surfaceMaterial(name: string, extra?: { key: string; vertex?: string; pars?: string; surface?: string; emissive?: string }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name, color: 0xffffff, vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: 1.15 });
  hook(m, `centreSurface:${extra?.key ?? ''}`, (s) => {
    s.vertexShader = swap(s.vertexShader, 'void main() {', `attribute vec4 aSurf;\nvarying vec4 vSurf;\nvarying vec3 vCp;${extra?.vertex ? `\n${extra.vertex}` : ''}\nvoid main() {${extra?.vertex ? '\n  vWall = aWall;' : ''}`);
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
  vSurf = aSurf; vCp = position;
  if (aSurf.z > 0.0) { // a wire never gets thinner than most of a pixel
    float wd = -(modelViewMatrix * vec4(position, 1.0)).z;
    transformed += normalize(objectNormal) * max(0.0, 0.0011 * wd / projectionMatrix[1][1] - aSurf.z * ${THIN_UNIT.toFixed(3)});
  }`);
    s.fragmentShader = swap(s.fragmentShader, 'void main() {', `varying vec4 vSurf;
varying vec3 vCp;
float cpHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cpNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cpHash(i), cpHash(i + vec3(1, 0, 0)), f.x), mix(cpHash(i + vec3(0, 1, 0)), cpHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(cpHash(i + vec3(0, 0, 1)), cpHash(i + vec3(1, 0, 1)), f.x), mix(cpHash(i + vec3(0, 1, 1)), cpHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
${extra?.pars ?? ''}
void main() {`);
    s.fragmentShader = swap(s.fragmentShader, '#include <roughnessmap_fragment>', `float cpCloud = 0.65 * cpNoise(vCp * 7.0) + 0.35 * cpNoise(vCp * 31.0);
  diffuseColor.rgb *= mix(1.0, 0.86 + 0.24 * cpCloud, vSurf.x);
  float roughnessFactor = clamp(vSurf.y * (0.8 + 0.42 * cpCloud), 0.03, 1.0);${extra?.surface ?? ''}`);
    s.fragmentShader = swap(s.fragmentShader, '#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.x;');
    s.fragmentShader = swap(s.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vSurf.w * 1.15;${extra?.emissive ?? ''}`);
  });
  return roomLit(m, name);
}

/** Lettering: words drawn once into one canvas; each is placed as a flat quad. */
export class Letters {
  private readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private readonly cells = new Map<string, { x: number; y: number; w: number; h: number }>();
  private x = 4; private y = 4; private row = 0;
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly uv: number[] = [];

  constructor(private readonly size: number) {
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d')!;
    this.g.fillStyle = this.g.strokeStyle = '#ffffff';
    this.g.textBaseline = 'alphabetic';
  }
  private cell(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): { x: number; y: number; w: number; h: number } {
    const found = this.cells.get(key);
    if (found) return found;
    if (this.x + w + 4 > this.size) { this.x = 4; this.y += this.row + 14; this.row = 0; }
    if (w + 8 > this.size) throw new Error(`centrepieces: "${key}" is wider than the lettering canvas`);
    if (this.y + h + 4 > this.size) throw new Error('centrepieces: lettering canvas full');
    const c = { x: this.x, y: this.y, w, h };
    this.g.save(); this.g.translate(this.x, this.y); draw(this.g); this.g.restore();
    this.x += w + 14; this.row = Math.max(this.row, h);
    this.cells.set(key, c);
    return c;
  }
  /** A word with capitals `capH` metres high, centred (or left-aligned) at `o`; `right` and `up` are the reading directions. */
  word(text: string, o: { at: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; capH: number; track?: number; px?: number; font?: string; align?: 'left' | 'centre' }): number {
    const px = o.px ?? 64, font = `${o.font ?? '500'} ${px / 0.72}px "Futura", "Century Gothic", "Avenir Next", "Helvetica Neue", Arial, sans-serif`, track = (o.track ?? 0.12) * px;
    this.g.font = font;
    const widths = [...text].map((c) => this.g.measureText(c).width), w = Math.ceil(widths.reduce((s, v) => s + v + track, -track)) + 8, h = Math.ceil(px * 1.12) + 8;
    const c = this.cell(`${text}|${font}|${track}`, w, h, (g) => { g.font = font; let x = 4; [...text].forEach((ch, i) => { g.fillText(ch, x, 4 + px * 1.06); x += widths[i]! + track; }); });
    const k = o.capH / px, W = c.w * k, H = c.h * k, base = (4 + px * 1.06) * k;
    const left = o.align === 'left' ? -4 * k : -W / 2, top = base - o.capH / 2;
    this.quad(o.at.clone().addScaledVector(o.right, left).addScaledVector(o.up, top - H), o.right, o.up, W, H, c);
    return W;
  }
  /** Solid mark (a tick or a rule). */
  bar(at: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number): void {
    const c = this.cell('bar', 16, 16, (g) => g.fillRect(0, 0, 16, 16));
    this.quad(at.clone().addScaledVector(right, -w / 2).addScaledVector(up, -h / 2), right, up, w, h, { x: c.x + 5, y: c.y + 5, w: 6, h: 6 });
  }
  private quad(o: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number, c: { x: number; y: number; w: number; h: number }): void {
    const n = right.clone().cross(up).normalize(), S = this.size;
    const u0 = c.x / S, u1 = (c.x + c.w) / S, v1 = 1 - c.y / S, v0 = 1 - (c.y + c.h) / S;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
      const p = o.clone().addScaledVector(right, a * w).addScaledVector(up, b * h);
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(a ? u1 : u0, b ? v1 : v0);
    }
  }
  mesh(name: string, paint: { color: number; metalness: number; roughness: number }): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    // the canvas is clear outside the letters: its alpha cuts them out
    const m = roomLit(new THREE.MeshStandardMaterial({ name, map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, envMapIntensity: 1.2, ...paint }), name);
    return still(new THREE.Mesh(g, m), name, 1);
  }
}

/** Marks a mesh like the rest of the void: no shadow, and left out of the reflection captures. */
export function still<T extends THREE.Mesh>(m: T, name: string, order = 0): T {
  m.name = name; m.renderOrder = order; m.userData.noShadow = true; m.userData.noCapture = true;
  return m;
}
export const triangles = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
