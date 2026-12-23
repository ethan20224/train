import * as THREE from 'three';
import { emblemGeometry } from './emblem';
import { Bag, type Surf } from './bag';

/** Lettering for signs, dials and flaps: one canvas per room, areas claimed in metres and drawn at `ppm` pixels per metre. */
type G2 = CanvasRenderingContext2D;
export const SANS = '"Gill Sans", "Gill Sans MT", "Futura", "Avenir Next", "Helvetica Neue", Arial, sans-serif';

export class PrintSheet {
  /** Off screen where there is no document: the refuge draws its sheets in a worker. */
  readonly canvas = typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
  private readonly g: G2;
  /** Rows filled so far: top, height and the next free x. */
  private readonly rows: Array<{ y: number; h: number; x: number }> = [];
  private y = 2;
  readonly texture: THREE.CanvasTexture;
  readonly bag = new Bag();
  constructor(private readonly size: number, renderer?: THREE.WebGLRenderer) {
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d') as G2;
    this.texture = new THREE.CanvasTexture(this.canvas as HTMLCanvasElement);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    if (renderer) this.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  /** Draws into a fresh area (canvas pixels, origin top left) and returns its uv rectangle [u0, v0, u1, v1], v up. */
  area(w: number, h: number, draw: (g: G2, w: number, h: number) => void): [number, number, number, number] {
    const W = Math.ceil(w), H = Math.ceil(h);
    let row = this.rows.filter((r) => r.h >= H && r.h <= H * 1.35 + 6 && r.x + W + 2 <= this.size).sort((a, b) => a.h - b.h)[0];
    if (!row && this.y + H + 2 <= this.size) { row = { y: this.y, h: H, x: 2 }; this.rows.push(row); this.y += H + 4; }
    row ??= this.rows.filter((r) => r.h >= H && r.x + W + 2 <= this.size).sort((a, b) => a.h - b.h)[0];
    if (!row) throw new Error('shelter/print: sheet full');
    const { x, y } = row;
    row.x += W + 4;
    const g = this.g;
    g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip(); g.translate(x, y); draw(g, W, H); g.restore();
    const S = this.size, r: [number, number, number, number] = [x / S, 1 - (y + H) / S, (x + W) / S, 1 - y / S];
    this.texture.needsUpdate = true;
    return r;
  }
  /** Quad (w x h metres, facing +z, centred) printed with `draw`, added to the sheet's own mesh. */
  put(w: number, h: number, ppm: number, m: THREE.Matrix4, draw: (g: G2, w: number, h: number) => void, s: Partial<Surf> = {}): void {
    this.bag.add(quad(w, h, this.area(w * ppm, h * ppm, draw)), { c: [1, 1, 1], r: 0.4, m: 0, ...s }, m, 'keep');
  }
}
export function quad(w: number, h: number, uv: readonly [number, number, number, number], y0 = -h / 2): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), x = w / 2, y1 = y0 + h, [u0, v0, u1, v1] = uv;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-x, y0, 0, x, y0, 0, x, y1, 0, -x, y0, 0, x, y1, 0, -x, y1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
  g.computeVertexNormals();
  return g;
}
/** Text centred on (x, y), letter-spaced, shrunk to `max` width. */
export function text(g: G2, s: string, x: number, y: number, px: number, color: string, o: { weight?: number; spacing?: number; max?: number; align?: CanvasTextAlign } = {}): void {
  g.fillStyle = color; g.textAlign = o.align ?? 'center'; g.textBaseline = 'middle';
  const set = (p: number): void => { g.font = `${o.weight ?? 600} ${p}px ${SANS}`; g.letterSpacing = `${(o.spacing ?? 0.08) * p}px`; };
  set(px);
  const w = g.measureText(s).width;
  if (o.max && w > o.max) set((px * o.max) / w);
  g.fillText(s, x + ((o.align ?? 'center') === 'center' ? ((o.spacing ?? 0.08) * px) / 2 : 0), y);
}
export function drawEmblem(g: G2, cx: number, cy: number, r: number, color: string): void {
  const p = emblemGeometry(r).getAttribute('position');
  g.fillStyle = g.strokeStyle = color; g.lineWidth = 0.6; g.beginPath();
  for (let t = 0; t < p.count; t += 3) { g.moveTo(cx + p.getX(t), cy - p.getY(t)); g.lineTo(cx + p.getX(t + 1), cy - p.getY(t + 1)); g.lineTo(cx + p.getX(t + 2), cy - p.getY(t + 2)); g.closePath(); }
  g.fill('nonzero'); g.stroke();
}
/** Paint that has lived: scratches and lost flecks cut out of whatever is drawn. */
export function wear(g: G2, w: number, h: number, amount: number, seed = 7): void {
  let s = seed; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < amount * 420; i++) { g.globalAlpha = 0.25 + 0.75 * rnd(); g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 0.4 + rnd() ** 6 * Math.min(9, h * 0.04), 0.4 + rnd() ** 6 * Math.min(6, h * 0.03), rnd() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
