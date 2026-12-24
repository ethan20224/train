import * as THREE from 'three';
import { SHELTER } from '../../../../layoutMetro';
import { rng, type P2 } from '../../../concourse/geo';
import { Bag, PAT, S, T, cut, face, pipe, plate, rod, solid, tint, turn, type Surf } from '../bag';
import type { Lamp } from '../light';
import type { RoomId } from '../plan';
import { PrintSheet, SANS, quad, text, wear } from '../print';
import type { Finish, Openings } from './shell';

/**
 * Builds one room of the refuge: a merged mesh, a printed sheet (signs, drawings, rugs, contact shadows), repeated small things as instances,
 * and its lamps. No renderer and no document: it runs in a worker (worker.ts). Everything is placed in nested local frames: x along, y up, +z front.
 */
export const F = SHELTER.quarters.y;
export type P3 = readonly [number, number, number];
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
export const TUNGSTEN = [1, 0.63, 0.32] as const, DAY = [1, 0.83, 0.62] as const, GROW = [1, 0.8, 0.64] as const;
export interface Mood { ambient: P3; haze: readonly [number, number, number, number]; /** reflections of the refuge's lamplit surroundings, 0.9 unless said */ env?: number }
interface Inst { geo: Bag; mats: number[]; cols: number[] }

/** What a variant of a room (lodge/) leaves out of the shared builder, because it brings its own. */
export type Own = 'chairs' | 'trays' | 'rug' | 'plan' | 'desk lamps' | 'north wall' | 'south wall' | 'bed curtains' | 'linen';
const NOTHING: ReadonlySet<Own> = new Set();
/** Drawings that are something else than ink on paper: woven rugs, signs in gold leaf. */
export const RUGS = new WeakSet<Draw>(), GILT = new WeakSet<Draw>();
export class Kit {
  own: ReadonlySet<Own> = NOTHING;
  /** Finishes and openings a variant puts in place of the ones `shell` is given. */
  dressing?: (id: RoomId, o: Finish, extra: Openings) => readonly [Finish, Openings];
  /** Bounce light and haze of the room where they differ from the refuge's own. */
  mood?: Mood;
  readonly bag = new Bag();
  readonly sheet: PrintSheet;
  readonly lamps: Lamp[] = [];
  /** Lamps for the baked bounce only: see PackedPiece. */
  readonly glows: Lamp[] = [];
  readonly insts = new Map<string, Inst>();
  readonly rnd: () => number;
  protected m = new THREE.Matrix4();
  protected readonly areas = new Map<string, readonly [number, number, number, number]>();
  constructor(readonly name: string, sheetSize: number, seed: number) { this.sheet = new PrintSheet(sheetSize, undefined, true); this.rnd = rng(seed); }

  /** Run `fn` in the frame at (x, y, z) turned by `ry`. */
  at(x: number, y: number, z: number, ry: number, fn: () => void): void { const keep = this.m; this.m = keep.clone().multiply(T(x, y, z, ry)); fn(); this.m = keep; }
  /** World position of a local point. */
  world(x: number, y: number, z: number): P3 { const v = new THREE.Vector3(x, y, z).applyMatrix4(this.m); return [v.x, v.y, v.z]; }
  add(g: THREE.BufferGeometry, s: Surf, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, uv: 'box' | 'keep' = 'box'): void { this.bag.add(g, s, this.m.clone().multiply(T(x, y, z, ry, rx, rz)), uv); }
  /** Chamfered block, corner to corner. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Surf, r = 0.006): void { const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0); this.bag.add(cut(x0, y0, z0, x1, y1, z1, r), Math.max(Math.min(w, d), Math.min(h, Math.max(w, d))) < 0.12 ? solid(s) : s, this.m); }
  rod(a: P3, b: P3, r: number, s: Surf, seg = 8): void { this.bag.add(rod(a, b, r, seg), solid(s), this.m); }
  pipe(pts: readonly P3[], r: number, s: Surf, bend = 0.12, seg = 8): void { this.bag.add(pipe(pts, r, bend, seg), solid(s), this.m); }
  turn(pts: readonly P2[], s: Surf, x = 0, y = 0, z = 0, seg = 20, rx = 0, rz = 0, ry = 0): void { this.add(turn(pts, seg), solid(s), x, y, z, ry, rx, rz); }

  /** One of many: the part is built once per room. `k` scales its colour. */
  many(id: string, make: (b: Bag) => void, x: number, y: number, z: number, ry = 0, c: P3 = [1, 1, 1], rx = 0, rz = 0, scale: P3 = [1, 1, 1]): void {
    let e = this.insts.get(id);
    if (!e) { e = { geo: new Bag(), mats: [], cols: [] }; if (this.bag.finish) e.geo.finish = this.bag.finish; make(e.geo); this.insts.set(id, e); }
    this.m.clone().multiply(T(x, y, z, ry, rx, rz)).scale(new THREE.Vector3(...scale)).toArray(e.mats, e.mats.length);
    e.cols.push(...c);
  }

  /** Printed quad (w x h metres, facing +z). A `name` draws it once and reuses the ink. */
  print(w: number, h: number, ppm: number, draw: Draw, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, name?: string, s: Partial<Surf> = {}): void {
    let a = name ? this.areas.get(name) : undefined;
    if (!a) { a = this.sheet.area(w * ppm, h * ppm, draw); if (name) this.areas.set(name, a); }
    this.sheet.bag.add(quad(w, h, a), { c: [1, 1, 1], r: RUGS.has(draw) ? 0.97 : GILT.has(draw) ? 0.42 : 0.75, m: 0, p: RUGS.has(draw) ? PAT.rug : GILT.has(draw) ? PAT.gilt : s.r === undefined && s.e === undefined ? PAT.paper : 0, ...s }, this.m.clone().multiply(T(x, y, z, ry, rx, rz)), 'keep');
  }
  /** Same on the floor or a table top: its top edge points to -z. */
  flat(w: number, h: number, ppm: number, draw: Draw, x: number, y: number, z: number, ry = 0, name?: string, s: Partial<Surf> = {}): void { this.print(w, h, ppm, draw, x, y, z, ry, -Math.PI / 2, 0, name, s); }
  /** Soft contact shadow under something standing on the floor (or on `y`). */
  shade(x0: number, x1: number, z0: number, z1: number, k = 0.75, y = 0.004, spread = 0.22): void {
    const m = this.m; this.later.push(() => { const now = this.m; this.m = m; this.blob(x0, x1, z0, z1, k, y, spread); this.m = now; });
  }
  private readonly later: Array<() => void> = [];
  /** Shadows go into the sheet last: they lie over rugs and paint, and prints do not write depth. */
  finish(): void { for (const f of this.later) f(); this.later.length = 0; this.sheet.resolve(); }
  private blob(x0: number, x1: number, z0: number, z1: number, k: number, y: number, spread: number): void {
    this.flat(x1 - x0 + 2 * spread, z1 - z0 + 2 * spread, 1, () => undefined, (x0 + x1) / 2, y, (z0 + z1) / 2, 0, `shade${k > 0.6 ? 1 : 0}`, { c: [0, 0, 0], r: 1 });
  }
  /** Draw the shadow blobs first, so they exist at a sensible size. */
  prime(): void {
    for (const [n, k] of [['shade1', 0.8], ['shade0', 0.45]] as const) this.areas.set(n, this.sheet.area(48, 48, (g) => {
      for (let i = 0; i < 48; i++) for (let j = 0; j < 48; j++) {
        const e = (v: number): number => { const t = Math.min(1, Math.min(v + 0.5, 47.5 - v) / 13); return t * t * (3 - 2 * t); };
        g.fillStyle = `rgba(0,0,0,${(k * e(i) * e(j)).toFixed(3)})`; g.fillRect(i, j, 1, 1);
      }
    }, true));
  }
  /** Stencilled paint on a wall. */
  stencil(s: string, w: number, h: number, x: number, y: number, z: number, ry = 0, color = '#d8c9a4', age = 0.7): void {
    this.print(w, h, 260, (g, W, H) => { stencil(g, s, W, H, color); wear(g, W, H, age, 11 + s.length * 7); }, x, y, z, ry, 0, 0, undefined, { r: 0.85 });
  }

  // ---- lamps
  /** Enamel dish on a cord: light only below it. (x, y, z) is the rim. */
  dish(x: number, y: number, z: number, top: number, power: number, o: { r?: number; reach?: number; color?: P3; cut?: number; paint?: Surf } = {}): void {
    const r = o.r ?? 0.2, c = o.color ?? TUNGSTEN;
    this.add(turn([[0.02, 0.16 * r * 5], [0.035, 0.13 * r * 5], [0.05, 0.1 * r * 5], [r * 0.62, 0.055 * r * 5], [r * 0.97, 0.004], [r, 0]], 26), o.paint ?? S.enamelGreen, x, y, z);
    this.add(turn([[r * 0.985, 0.002], [r * 0.6, 0.048 * r * 5], [0.05, 0.09 * r * 5]], 26), { c: [0.75 * c[0], 0.7 * c[1], 0.62 * c[2]], r: 0.5, m: 0, e: 0.85 }, x, y, z);
    this.add(new THREE.SphereGeometry(0.034, 12, 8), { c, r: 0.4, m: 0, e: 9 }, x, y + 0.022, z);
    this.rod([x, y + 0.15 * r * 5, z], [x, top, z], 0.0055, S.rubber, 5);
    this.add(turn([[0.04, 0], [0.04, -0.02], [0.012, -0.045]], 14), S.bakelite, x, top, z);
    this.lamps.push({ a: this.world(x, y - 0.03, z), color: c, power, reach: o.reach ?? 7, cut: o.cut ?? 0.3 });
  }
  /** Bulkhead cage lamp on a wall, facing +z of the frame at (x, y, z). `lit` false: no lamp of its own, just a glow. */
  cage(x: number, y: number, z: number, power: number, o: { reach?: number; color?: P3; ry?: number } = {}): void {
    const c = o.color ?? TUNGSTEN;
    this.at(x, y, z, o.ry ?? 0, () => {
      this.add(turn([[0, 0], [0.095, 0], [0.1, 0.012], [0.098, 0.034], [0.082, 0.042], [0, 0.042]], 22).rotateX(Math.PI / 2), S.greyPaint);
      this.add(turn([[0.068, 0.04], [0.07, 0.08], [0.058, 0.13], [0.03, 0.155], [0, 0.16]], 18).rotateX(Math.PI / 2), { c, r: 0.35, m: 0, e: power > 0 ? 2.6 : 0.9 });
      for (let q = 0; q < 3; q++) this.add(new THREE.TorusGeometry(0.088, 0.0045, 5, 14, Math.PI).scale(1, 1.95, 1).rotateX(Math.PI / 2).rotateZ((q * Math.PI) / 3).translate(0, 0, 0.02), S.galv);
      this.add(new THREE.TorusGeometry(0.083, 0.0045, 5, 20).translate(0, 0, 0.1), S.galv);
      if (power > 0) this.lamps.push({ a: this.world(0, 0, 0.2), color: c, power, reach: o.reach ?? 6 });
    });
  }
  /** Batten with two tubes along x, hung at height y from `top`. */
  batten(x: number, y: number, z: number, len: number, top: number, power: number, o: { ry?: number; color?: P3; reach?: number; cut?: number } = {}): void {
    const c = o.color ?? DAY;
    this.at(x, y, z, o.ry ?? 0, () => {
      this.add(plate([[-0.12, 0], [-0.045, 0.055], [0.045, 0.055], [0.12, 0], [0.105, 0], [0.04, 0.043], [-0.04, 0.043], [-0.105, 0]], len, 0), S.enamelCream, -len / 2, 0, 0, Math.PI / 2);
      for (const s of [-0.04, 0.04]) { this.add(rod([-len / 2 + 0.05, 0.012, s], [len / 2 - 0.05, 0.012, s], 0.013, 8), { c, r: 0.5, m: 0, e: 4.2 }); for (const q of [-1, 1]) this.box(q * (len / 2 - 0.03) - 0.015, -0.005, s - 0.02, q * (len / 2 - 0.03) + 0.015, 0.045, s + 0.02, S.bakelite); }
      for (const q of [-0.36, 0.36]) this.rod([q * len, 0.05, 0], [q * len, top - y, 0], 0.004, S.galv, 5);
      if (power > 0) this.lamps.push({ a: this.world(-len / 2 + 0.1, -0.02, 0), b: this.world(len / 2 - 0.1, -0.02, 0), color: c, power, reach: o.reach ?? 7, cut: o.cut ?? 0.18 });
    });
  }
  /** A lamp without a fitting (its glow is modelled by something else). */
  lamp(x: number, y: number, z: number, power: number, o: { reach?: number; color?: P3; to?: P3; cut?: number } = {}): void {
    this.lamps.push({ a: this.world(x, y, z), ...(o.to ? { b: this.world(...o.to) } : {}), color: o.color ?? TUNGSTEN, power, reach: o.reach ?? 5, ...(o.cut ? { cut: o.cut } : {}) });
  }
  /** Flat quad with uv in metres, a-b-c-d counter-clockwise seen from its front. */
  face(a: P3, b: P3, c: P3, d: P3, s: Surf, u0 = 0, v0 = 0): void { this.bag.add(face(new THREE.Vector3(...a), new THREE.Vector3(...b), new THREE.Vector3(...c), new THREE.Vector3(...d), u0, v0), s, this.m, 'keep'); }
}

/** Letters with the bridges a stencil needs. */
export function stencil(g: CanvasRenderingContext2D, s: string, w: number, h: number, color: string): void {
  let px = h * 0.8; const set = (): void => { g.font = `700 ${px}px ${SANS}`; g.letterSpacing = `${px * 0.1}px`; };
  set(); const full = g.measureText(s).width; if (full > w * 0.96) { px *= (w * 0.96) / full; set(); }
  g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'middle';
  let x = (w - g.measureText(s).width + px * 0.1) / 2;
  for (const ch of s) {
    const cw = g.measureText(ch).width; g.fillText(ch, x, h * 0.53);
    if ('ABDOPQR04689'.includes(ch)) { g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(x + (cw - px * 0.1) * 0.5 - px * 0.03, 0, px * 0.06, h); g.restore(); }
    x += cw;
  }
}
/** Paper with typed or printed lines: a heading and rows. */
export function sheetOfPaper(head: string, rows: readonly string[], o: { paper?: string; ink?: string; red?: string; hand?: boolean } = {}): Draw {
  return (g, w, h) => {
    g.fillStyle = o.paper ?? '#ddcfa9'; g.fillRect(0, 0, w, h); const ink = o.ink ?? '#2a251c';
    g.fillStyle = 'rgba(90,60,20,0.12)'; g.fillRect(0, h * 0.5, w, 1.5); g.fillRect(w * 0.5, 0, 1.5, h);
    text(g, head, w / 2, h * 0.1, h * 0.075, o.red ?? '#8a2413', { spacing: 0.12, max: w * 0.88, weight: 700 });
    g.fillStyle = ink; g.fillRect(w * 0.07, h * 0.17, w * 0.86, 1.5);
    const step = Math.min(0.09, 0.76 / rows.length);
    rows.forEach((r, i) => {
      const y = h * (0.24 + i * step), px = h * step * 0.58, [l, q] = r.split('|');
      if (o.hand) { g.font = `italic ${px * 1.15}px "Noteworthy", "Bradley Hand", "Snell Roundhand", Georgia, serif`; g.fillStyle = '#22264a'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(l!, w * 0.08, y, w * (q ? 0.55 : 0.84)); if (q) { g.textAlign = 'right'; g.fillText(q, w * 0.92, y, w * 0.34); } }
      else { text(g, l!, w * 0.08, y, px, ink, { align: 'left', weight: 500, spacing: 0.03, max: w * (q ? 0.56 : 0.84) }); if (q) text(g, q, w * 0.92, y, px, ink, { align: 'right', weight: 500, spacing: 0.03, max: w * 0.32 }); }
    });
  };
}
export const CREAM = '#ddcfa9', INK = '#2a251c', RED = '#8a2413';
/** Civil-defence poster: flat colour, one simple drawing, one line. */
export function poster(bg: string, fg: string, line: string, sub: string, art: Draw): Draw {
  return (g, w, h) => {
    g.fillStyle = '#d9cba6'; g.fillRect(0, 0, w, h); g.fillStyle = bg; g.fillRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1);
    g.save(); g.translate(w * 0.05, w * 0.05); g.beginPath(); g.rect(0, 0, w * 0.9, h * 0.64); g.clip(); art(g, w * 0.9, h * 0.64); g.restore();
    text(g, line, w / 2, h * 0.775, h * 0.085, fg, { weight: 700, spacing: 0.05, max: w * 0.8 }); text(g, sub, w / 2, h * 0.875, h * 0.04, fg, { weight: 500, spacing: 0.08, max: w * 0.8 });
    wear(g, w, h, 0.12, 31);
  };
}
/** Children's crayon drawings, on whatever paper there was. */
export function crayon(i: number): Draw {
  return (g, w, h) => {
    const r = rng(900 + i * 17), C = ['#b5331f', '#2f5f96', '#3c7a37', '#d79a1c', '#6d3a7c', '#2b2622', '#c9642a'];
    g.fillStyle = ['#e2d7b9', '#d9cca6', '#e6dfca', '#cfc3a4'][i % 4]!; g.fillRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round';
    const line = (c: string, lw: number, ...p: number[]): void => { g.strokeStyle = c; g.lineWidth = lw * h; for (let k = 0; k < 2; k++) { g.beginPath(); for (let q = 0; q < p.length; q += 2) { const x = (p[q]! + (r() - 0.5) * 0.012) * w, y = (p[q + 1]! + (r() - 0.5) * 0.012) * h; if (q) g.lineTo(x, y); else g.moveTo(x, y); } g.globalAlpha = 0.75; g.stroke(); } g.globalAlpha = 1; };
    const ring = (c: string, lw: number, x: number, y: number, rr: number): void => { const p: number[] = []; for (let q = 0; q <= 14; q++) p.push(x + (rr * h / w) * Math.cos(q * 0.45), y + rr * Math.sin(q * 0.45)); line(c, lw, ...p); };
    const scrib = (c: string, x0: number, y0: number, x1: number, y1: number, n: number): void => { const p: number[] = []; for (let q = 0; q <= n; q++) p.push(x0 + ((x1 - x0) * q) / n, q % 2 ? y0 : y1); line(c, 0.02, ...p); };
    const man = (x: number, y: number, s: number, c: string): void => { ring('#2b2622', 0.012, x, y - s * 0.75, s * 0.16); line(c, 0.02, x, y - s * 0.58, x, y - s * 0.25); line(c, 0.016, x - s * 0.2, y - s * 0.42, x + s * 0.2, y - s * 0.46); line('#2b2622', 0.016, x - s * 0.13, y, x, y - s * 0.25, x + s * 0.13, y); };
    const sun = (x: number, y: number): void => { ring(C[3]!, 0.02, x, y, 0.09); for (let q = 0; q < 8; q++) line(C[3]!, 0.014, x + 0.09 * Math.cos(q * 0.785), y + 0.13 * Math.sin(q * 0.785), x + 0.14 * Math.cos(q * 0.785), y + 0.2 * Math.sin(q * 0.785)); };
    const k = i % 8;
    if (k === 0) { scrib(C[2]!, 0.03, 0.84, 0.97, 0.95, 40); line(C[0]!, 0.02, 0.3, 0.84, 0.3, 0.5, 0.65, 0.5, 0.65, 0.84); line(C[0]!, 0.02, 0.26, 0.5, 0.475, 0.26, 0.69, 0.5); line(C[1]!, 0.015, 0.36, 0.7, 0.36, 0.58, 0.44, 0.58, 0.44, 0.7, 0.36, 0.7); sun(0.85, 0.2); man(0.82, 0.86, 0.3, C[4]!); }
    if (k === 1) { for (let q = 0; q < 3; q++) { const x = 0.06 + q * 0.31; line(C[1]!, 0.02, x, 0.7, x, 0.42, x + 0.27, 0.42, x + 0.27, 0.7, x, 0.7); ring('#2b2622', 0.018, x + 0.07, 0.77, 0.05); ring('#2b2622', 0.018, x + 0.2, 0.77, 0.05); scrib(C[3]!, x + 0.05, 0.48, x + 0.22, 0.58, 8); } line('#2b2622', 0.014, 0.02, 0.84, 0.98, 0.84); text(g, 'OUR TRAIN', w / 2, h * 0.2, h * 0.13, C[0]!); }
    if (k === 2) { [0.2, 0.4, 0.58, 0.75].forEach((x, q) => man(x, 0.86, [0.62, 0.55, 0.36, 0.26][q]!, C[q]!)); text(g, 'US', w * 0.88, h * 0.2, h * 0.16, C[1]!); }
    if (k === 3) { line('#4d3319', 0.05, 0.5, 0.92, 0.5, 0.5); for (let q = 0; q < 6; q++) ring(C[2]!, 0.025, 0.34 + 0.065 * q, 0.38 + 0.08 * Math.sin(q * 2), 0.13); for (let q = 0; q < 7; q++) ring(C[0]!, 0.02, 0.32 + 0.06 * q, 0.35 + 0.12 * Math.sin(q * 3), 0.02); sun(0.13, 0.2); }
    if (k === 4) { ring('#2b2622', 0.02, 0.45, 0.62, 0.2); ring('#2b2622', 0.02, 0.7, 0.42, 0.13); line('#2b2622', 0.02, 0.63, 0.33, 0.64, 0.2, 0.69, 0.3, 0.75, 0.2, 0.77, 0.34); line('#2b2622', 0.02, 0.32, 0.6, 0.15, 0.45, 0.17, 0.25); for (const x of [0.36, 0.52]) line('#2b2622', 0.02, x, 0.78, x, 0.92); text(g, 'BISCUIT', w * 0.3, h * 0.12, h * 0.12, C[6]!); }
    if (k === 5) { scrib(C[1]!, 0.05, 0.6, 0.95, 0.9, 34); man(0.35, 0.72, 0.4, C[0]!); man(0.6, 0.72, 0.34, C[3]!); for (let q = 0; q < 4; q++) line('#8d8a83', 0.014, 0.2 + q * 0.2, 0.5, 0.23 + q * 0.2, 0.4, 0.19 + q * 0.2, 0.3, 0.22 + q * 0.2, 0.2); }
    if (k === 6) { for (let q = 0; q < 5; q++) { const x = 0.14 + q * 0.18; line(C[2]!, 0.016, x, 0.92, x, 0.55); ring(C[[0, 3, 4, 6, 1][q]!]!, 0.026, x, 0.45, 0.08); ring(C[3]!, 0.02, x, 0.45, 0.02); } }
    if (k === 7) { for (const y of [0.3, 0.62]) { line('#4d3319', 0.024, 0.12, y + 0.14, 0.88, y + 0.14); scrib(C[y < 0.5 ? 0 : 1]!, 0.32, y, 0.86, y + 0.12, 16); ring('#2b2622', 0.012, 0.22, y + 0.05, 0.05); } line('#4d3319', 0.024, 0.12, 0.15, 0.12, 0.95); line('#4d3319', 0.024, 0.88, 0.15, 0.88, 0.95); text(g, 'MY BED IS THE TOP', w / 2, h * 0.09, h * 0.09, C[4]!, { max: w * 0.8 }); }
  };
}
/** Flat-woven rug: bands and stepped diamonds, worn along the middle. */
export function rug(a: string, b: string, c: string, d: string): Draw {
  const draw: Draw = (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h); const n = 7;
    for (const y of [0, 1]) for (const [k, col, t] of [[0.045, b, 0.04], [0.11, d, 0.016], [0.15, c, 0.05], [0.225, d, 0.016]] as const) { g.fillStyle = col; g.fillRect(0, y ? h * (1 - k - t) : h * k, w, h * t); }
    const s = w / n;
    for (let row = 0; row < 3; row++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * s, y = h * (0.34 + row * 0.16); for (let q = 0; q < 6; q++) { g.fillStyle = [b, d, c, a, d, b][q]!; const hw = s * 0.46 * (1 - q / 6), hh = h * 0.074 * (1 - q / 6); for (let st = 0; st < 5; st++) { const t = st / 5; g.fillRect(x - hw * (1 - t), y - hh * (t + 0.2), hw * 2 * (1 - t), hh * 2 * (t + 0.2)); } } }
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${0.05 + 0.07 * Math.abs(Math.sin(y * 12.9))})`; g.fillRect(0, y, w, 1); }
    for (let i = 0; i < 60; i++) { const y = h * (0.2 + 0.6 * Math.abs(Math.sin(i * 7.7))), x = w * Math.abs(Math.sin(i * 3.1)); g.fillStyle = 'rgba(205,185,150,0.055)'; g.beginPath(); g.ellipse(x, y, w * 0.12, h * 0.06, 0, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'destination-out'; for (let x = 0; x < w; x += 3) for (const y of [0, h - h * 0.03]) g.fillRect(x, y, 1.6, h * 0.03);
  };
  RUGS.add(draw); return draw;
}
export const RUG_RED = rug('#6d2a1c', '#c8b283', '#2d3a44', '#1f1712'), RUG_BLUE = rug('#2b3d4c', '#c9b58a', '#7b3322', '#171b20'), RUG_GREEN = rug('#3b4a34', '#cdbb8d', '#8a4a24', '#1b1d16');
export const dim = (s: Surf, k: number): Surf => tint(s, k);
