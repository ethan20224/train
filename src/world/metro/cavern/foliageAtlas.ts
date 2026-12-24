import * as THREE from 'three';
import { farmedLater } from '../../../core/farm';
import { fillPixels, pixelTexture } from '../../../core/farm/pixels';

/**
 * Painted foliage of the Living Cavern: two 2048 px atlases, each with a normal map painted leaf for leaf, so every leaf of a card catches the
 * light its own way. `garden` has the cell layout of the original forest's atlas (CELL in ../forest.ts) and takes its place there; `jungle`
 * holds the plants of the walls, the cliff and the banyan (JUNGLE below).
 */
type RGB = readonly [number, number, number];
type Rect = readonly [number, number, number, number];
const TAU = Math.PI * 2, S = 2048;

/** Cells of the jungle atlas in canvas pixels (x, y from the top, w, h). */
const PX = {
  ivy: [0, 0, 768, 768], fernFall: [768, 0, 640, 768], broad: [1408, 0, 640, 768],
  vineA: [0, 768, 256, 1280], vineB: [256, 768, 256, 1280], moss: [512, 768, 512, 512], shrub: [1024, 768, 512, 512], blossom: [1536, 768, 512, 512],
  nest: [512, 1280, 768, 768], paddle: [1280, 1280, 384, 768], bromeliad: [1664, 1280, 384, 384], orchid: [1664, 1664, 384, 384],
} as const satisfies Record<string, Rect>;
export type JungleCell = keyof typeof PX;
const uvRect = ([x, y, w, h]: Rect): Rect => [(x + 3) / S, 1 - (y + h - 3) / S, (x + w - 3) / S, 1 - (y + 3) / S];
/** (u0, v0, u1, v1) of every cell. */
export const JUNGLE = Object.fromEntries(Object.entries(PX).map(([k, r]) => [k, uvRect(r)])) as Record<JungleCell, Rect>;

class Brush {
  constructor(readonly c: CanvasRenderingContext2D, readonly n: CanvasRenderingContext2D, readonly rnd: () => number) {}
  clip(r: Rect, draw: () => void): void {
    for (const g of [this.c, this.n]) { g.save(); g.beginPath(); g.rect(r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4); g.clip(); }
    draw();
    for (const g of [this.c, this.n]) g.restore();
  }
  static normal(x: number, y: number): string { const z = Math.sqrt(Math.max(0.15, 1 - x * x - y * y)), l = Math.hypot(x, y, z); return `rgb(${Math.round((x / l) * 127 + 128)},${Math.round((y / l) * 127 + 128)},${Math.round((z / l) * 127 + 128)})`; }
  stroke(pts: readonly (readonly [number, number])[], w: number, col: RGB, light = 1): void {
    this.c.strokeStyle = rgb(col, light); this.n.strokeStyle = Brush.normal(0, 0.1);
    for (const g of [this.c, this.n]) { g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  }
  /** One leaf from its stalk at (x, y) along `ang` (canvas angle), folded a little along the midrib. */
  leaf(x: number, y: number, ang: number, L: number, W: number, col: RGB, light: number, kind: 'lance' | 'heart' | 'oval' | 'split' = 'lance', tilt = 0.45): void {
    const { c, n, rnd } = this, tx = (rnd() - 0.5) * 2 * tilt, ty = (rnd() - 0.35) * 2 * tilt, px = -Math.sin(ang), py = -Math.cos(ang);
    const half = (g: CanvasRenderingContext2D, s: number): void => {
      g.beginPath(); g.moveTo(0, 0);
      if (kind === 'lance') { g.bezierCurveTo(L * 0.2, s * W * 0.75, L * 0.62, s * W * 0.72, L, 0); }
      else if (kind === 'oval') { g.bezierCurveTo(L * 0.05, s * W * 0.8, L * 0.8, s * W * 0.95, L, 0); }
      else if (kind === 'heart') { g.bezierCurveTo(-L * 0.24, s * W * 0.5, L * 0.12, s * W * 1.05, L * 0.45, s * W * 0.62); g.quadraticCurveTo(L * 0.8, s * W * 0.32, L, 0); }
      else { // deeply cut, as a monstera
        g.lineTo(-L * 0.1, s * W * 0.45);
        const T = 5;
        for (let k = 0; k < T; k++) { const a = k / T, b = (k + 0.72) / T, w = (q: number): number => W * Math.sin(Math.PI * (0.2 + 0.78 * q)) ** 0.7; g.quadraticCurveTo(L * (a + 0.04), s * w(a) * 1.05, L * (b + 0.1), s * w(b)); g.lineTo(L * (b + 0.02), s * W * 0.2); }
        g.lineTo(L, 0);
      }
      g.lineTo(0, 0); g.closePath();
    };
    for (const g of [c, n]) { g.save(); g.translate(x, y); g.rotate(ang); }
    for (const s of [-1, 1]) {
      const l = light * (s < 0 ? 1.06 : 0.86), gr = c.createLinearGradient(0, 0, L, 0);
      gr.addColorStop(0, rgb(col, l * 0.66)); gr.addColorStop(0.45, rgb(col, l)); gr.addColorStop(1, rgb([col[0] * 1.12, col[1] * 1.04, col[2] * 0.9], l * 1.06));
      c.fillStyle = gr; half(c, s); c.fill();
      n.fillStyle = Brush.normal(tx + px * s * 0.32, ty + py * s * 0.32); half(n, s); n.fill();
    }
    if (L > 22) {
      c.strokeStyle = rgb([col[0] * 1.35 + 14, col[1] * 1.18 + 12, col[2] * 1.1 + 6], light, 0.75); c.lineWidth = Math.max(1, L * 0.022);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(L * 0.94, 0); c.stroke();
      if (L > 60) { c.lineWidth = Math.max(0.8, L * 0.009); c.globalAlpha = 0.5; for (let k = 1; k < 7; k++) for (const s of [-1, 1]) { const t = k / 7.5; c.beginPath(); c.moveTo(L * t, 0); c.quadraticCurveTo(L * (t + 0.1), s * W * 0.25, L * (t + 0.17), s * W * 0.46 * Math.sin(Math.PI * (0.25 + 0.7 * t))); c.stroke(); } c.globalAlpha = 1; }
    }
    for (const g of [c, n]) g.restore();
  }
  /** A fern frond along a quadratic curve. */
  frond(p0: readonly [number, number], p1: readonly [number, number], p2: readonly [number, number], W: number, col: RGB, light: number, pinnae = 30, blunt = 0.1): void {
    const at = (t: number): [number, number, number] => { const u = 1 - t, x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]; return [x, y, Math.atan2(2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]))]; };
    this.stroke(Array.from({ length: 13 }, (_, i) => { const q = at(i / 12); return [q[0], q[1]] as const; }), Math.max(2, W * 0.05), [92, 84, 40], light * 0.9);
    for (let k = 1; k <= pinnae; k++) for (const s of [-1, 1]) {
      const t = k / pinnae, [x, y, a] = at(t), len = W * Math.min(1, t / blunt * 0.6 + 0.4) * (1 - t) ** 0.62 * (0.92 + this.rnd() * 0.16) + 3;
      this.leaf(x, y, a + s * (1.12 - 0.35 * t), len, Math.max(2.5, W * 0.115), [col[0] * (1 + 0.25 * t), col[1] * (1 + 0.1 * t), col[2]], light * (0.8 + 0.28 * this.rnd()), 'lance', 0.35);
    }
  }
}
const rgb = (c: RGB, l = 1, a = 1): string => `rgba(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * l)))).join(',')},${a})`;
/** Warm greens of shade, sun and new growth (sRGB). */
const GREEN: readonly RGB[] = [[58, 88, 34], [74, 104, 38], [92, 120, 44], [50, 80, 40], [108, 130, 48], [66, 92, 30]];
const LIME: RGB = [142, 156, 62], OCHRE: RGB = [150, 124, 60], WOOD: RGB = [88, 68, 44];

function rand(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** An airy spray of leaves on forking twigs: dark in the heart, bright and ragged at the rim. */
function spray(b: Brush, [ox, oy, w, h]: Rect, clusters: number, per: number, size: number, kind: 'lance' | 'oval' | 'heart', hue: number): void {
  const { rnd } = b, cx = ox + w / 2, cy = oy + h / 2, R = Math.min(w, h) * 0.455, hubs: Array<[number, number, number]> = [];
  for (let k = 0; k < clusters; k++) { const a = (k / clusters) * TAU * 2.4 + rnd() * 0.9, r = R * (0.14 + 0.6 * Math.sqrt((k + 0.5) / clusters)) * (0.85 + rnd() * 0.25); hubs.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.94, r / R]); }
  for (const [x, y] of hubs) b.stroke([[cx, cy], [(cx + x) / 2 + (rnd() - 0.5) * R * 0.2, (cy + y) / 2 + (rnd() - 0.5) * R * 0.2], [x, y]], R * 0.012 + 1.5, WOOD, 0.7);
  for (let pass = 0; pass < 3; pass++) for (const [x, y, q] of hubs) for (let k = 0; k < per; k++) {
    const a = rnd() * TAU, r = R * 0.22 * Math.sqrt(rnd()) * (1.15 - pass * 0.2), up = -Math.sin(a) * 0.12, base = GREEN[(Math.floor(rnd() * 3) + hue) % GREEN.length]!;
    const lit = [0.42, 0.7, 0.98][pass]! * (0.86 + q * 0.2 + up + rnd() * 0.16), L = R * size * (0.75 + rnd() * 0.55), col = pass === 2 && rnd() < 0.14 ? LIME : rnd() < 0.015 ? OCHRE : base;
    b.leaf(x + Math.cos(a) * r, y + Math.sin(a) * r, a + (rnd() - 0.5) * 1.3, L, L * (kind === 'lance' ? 0.42 : 0.62), col, lit, kind);
  }
}
/** A curtain of leaves hanging in overlapping rows: closed in the middle, ragged at its edges. */
function curtain(b: Brush, [ox, oy, w, h]: Rect, rows: number, cols: number, size: number, kind: 'heart' | 'lance' | 'split', hue: number): void {
  const { rnd } = b;
  for (let pass = 0; pass < 2; pass++) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const fx = 0.09 + (0.82 * (i + 0.5 + (rnd() - 0.5) * 0.9 + (j % 2) * 0.5 - 0.25)) / cols, fy = (j + (rnd() - 0.5) * 0.9 + 0.35) / rows, e = (Math.min(fx, 1 - fx) - 0.07) * 2.3, drop = 0.6 + 0.4 * Math.min(1, e * 2.2) * (0.7 + 0.45 * Math.abs(Math.sin(fx * 9.4 + hue)));
    if (e < 0.02 + rnd() * 0.17 + 0.1 * Math.abs(Math.sin(fy * 11 + hue)) || fy > drop || fy < 0.03 + rnd() * 0.05) continue;
    const L = w * size * (0.72 + rnd() * 0.55) * (pass ? 1 : 1.1), lit = pass ? 0.72 + 0.4 * rnd() : 0.36 + 0.14 * rnd();
    b.leaf(ox + fx * w, oy + 8 + fy * h * 0.88, Math.PI / 2 + (fx - 0.5) * 0.7 + (rnd() - 0.5) * 1.15, L, L * (kind === 'heart' ? 0.72 : kind === 'split' ? 0.62 : 0.34), pass && rnd() < 0.1 ? LIME : GREEN[(Math.floor(rnd() * 3) + hue) % GREEN.length]!, lit, kind, 0.5);
  }
}
function vines(b: Brush, [ox, oy, w, h]: Rect, n: number, leafy: number): void {
  const { rnd } = b;
  for (let s = 0; s < n; s++) {
    const len = h * (0.5 + 0.48 * rnd()), pts: Array<[number, number]> = [];
    let x = ox + w * (0.14 + (0.72 * (s + rnd() * 0.8)) / n);
    for (let y = oy + 4; y < oy + len; y += 26) { pts.push([x, y]); x += (rnd() - 0.5) * 8; }
    if (pts.length < 3) continue;
    b.stroke(pts, 2.6, leafy > 0.5 ? [86, 88, 44] : [104, 82, 56], 0.62 + rnd() * 0.3);
    pts.forEach(([px, py], i) => { for (const sd of [-1, 1]) if (rnd() < leafy) { const L = 21 + rnd() * 24 * (1 - i / pts.length * 0.4); b.leaf(px, py + rnd() * 20, Math.PI / 2 - sd * (0.5 + rnd() * 0.8), L, L * 0.62, rnd() < 0.15 ? LIME : GREEN[Math.floor(rnd() * 5)]!, 0.5 + rnd() * 0.55, 'heart'); } });
  }
}

/** Colour and normals of an atlas as RGBA texels, first row on top. */
interface AtlasPixels { color: Uint8ClampedArray<ArrayBuffer>; normal: Uint8ClampedArray<ArrayBuffer> }
function build(seed: number, paint: (b: Brush) => void): AtlasPixels {
  const mk = (): CanvasRenderingContext2D => { const c = typeof document === 'undefined' ? new OffscreenCanvas(S, S) : document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true })! as CanvasRenderingContext2D; };
  const c = mk(), n = mk();
  n.fillStyle = 'rgb(128,128,255)'; n.fillRect(0, 0, S, S);
  paint(new Brush(c, n, rand(seed)));
  // clear texels take a leaf's colour, so nothing dark creeps in from the gaps when the card is small
  const px = c.getImageData(0, 0, S, S).data;
  for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]!; if (a < 250) { const k = a / 255; px[i] = Math.trunc(px[i]! * k + 56 * (1 - k)); px[i + 1] = Math.trunc(px[i + 1]! * k + 78 * (1 - k)); px[i + 2] = Math.trunc(px[i + 2]! * k + 32 * (1 - k)); } }
  return { color: px, normal: n.getImageData(0, 0, S, S).data };
}
/** The textures at once, their texels when the farm has painted them. */
function atlasMaps(renderer: THREE.WebGLRenderer, name: 'atlas/garden' | 'atlas/jungle'): AtlasMaps {
  const map = pixelTexture(S, true), normalMap = pixelTexture(S, false);
  for (const t of [map, normalMap]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }
  farmedLater(name, ATLAS[name], (px) => { fillPixels(map, px.color); fillPixels(normalMap, px.normal); });
  return { map, normalMap };
}

function flowers(b: Brush, cx: number, cy: number, R: number, n: number, petals: number, cols: readonly RGB[], eye: RGB): void {
  const { rnd } = b;
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU, r = n > 1 ? R * Math.sqrt(rnd()) : 0, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r, q = R * (0.13 + rnd() * 0.07), a0 = rnd() * TAU, col = cols[Math.floor(rnd() * cols.length)]!, l = 0.75 + rnd() * 0.3;
    for (let p = 0; p < petals; p++) b.leaf(x, y, a0 + (p / petals) * TAU, q, q * 0.62, col, l * (0.9 + 0.15 * rnd()), 'oval', 0.4);
    b.c.fillStyle = rgb(eye); b.c.beginPath(); b.c.arc(x, y, q * 0.17, 0, TAU); b.c.fill();
  }
}
/** Stiff arching leaves from one heart: bird's nest fern or bromeliad, seen from the side. */
function rosette(b: Brush, [ox, oy, w, h]: Rect, n: number, spread: number, width: number, cols: readonly RGB[]): void {
  const { rnd } = b, x0 = ox + w / 2, y0 = oy + h * 0.93;
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1), a = -Math.PI / 2 + (rnd() < 0.5 ? -1 : 1) * spread * (1 - f * 0.75) * (0.55 + 0.45 * rnd()), L = h * (0.58 + rnd() * 0.22) * (1 - 0.32 * Math.abs(a + Math.PI / 2) / 1.5), col = cols[Math.floor(rnd() * cols.length)]!, l = 0.55 + 0.5 * f, W = w * width * (0.8 + rnd() * 0.4), N = 9;
    // a strap that bends over at the tip
    const P: Array<[number, number]> = []; let x = x0 + (rnd() - 0.5) * w * 0.06, y = y0, q = a;
    for (let i = 0; i <= N; i++) { P.push([x, y]); q += ((Math.cos(a) >= 0 ? 1 : -1) * 0.5 * (i / N)) * (0.4 + Math.abs(Math.cos(a))); x += (Math.cos(q) * L) / N; y += (Math.sin(q) * L) / N; }
    for (const s of [-1, 1]) for (const g of [b.c, b.n]) {
      const edge = P.map(([px, py], i): [number, number] => { const [ax, ay] = P[Math.max(0, i - 1)]!, [bx, by] = P[Math.min(N, i + 1)]!, l2 = Math.hypot(bx - ax, by - ay) || 1, wd = W * Math.sin(Math.PI * (0.14 + 0.86 * (i / N))) ** 0.75; return [px - ((by - ay) / l2) * wd * s, py + ((bx - ax) / l2) * wd * s]; });
      g.fillStyle = g === b.c ? rgb(col, l * (s < 0 ? 1.08 : 0.84)) : Brush.normal(0.4 * s * Math.sin(a) * -1 + Math.cos(a) * 0.2, 0.25);
      g.beginPath(); P.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); [...edge].reverse().forEach(([px, py]) => g.lineTo(px, py)); g.closePath(); g.fill();
    }
    b.stroke(P.slice(0, N), Math.max(1.5, W * 0.1), [col[0] * 1.3 + 10, col[1] * 1.2 + 10, col[2] * 1.1], l);
  }
}

export interface AtlasMaps { map: THREE.Texture; normalMap: THREE.Texture }
let garden: AtlasMaps | null = null, jungle: AtlasMaps | null = null;
/** Same cells as the original forest atlas: two sprays of leaves, two fronds, hanging moss, bromeliad, orchid. */
const gardenPixels = (): AtlasPixels => build(911, (b) => {
    const { rnd } = b;
    b.clip([0, 0, 1024, 1024], () => spray(b, [0, 0, 1024, 1024], 15, 15, 0.115, 'oval', 0));
    b.clip([1024, 0, 1024, 1024], () => spray(b, [1024, 0, 1024, 1024], 13, 15, 0.15, 'lance', 1));
    for (const [x, col, k] of [[0, GREEN[1]!, 1], [512, GREEN[2]!, 0.86]] as const) b.clip([x, 1024, 512, 1024], () => b.frond([x + 256, 2040], [x + 262, 1500], [x + 256, 1036], 238 * k, col, 1, 44, 0.2));
    b.clip([1024, 1024, 512, 1024], () => { for (let k = 0; k < 190; k++) { let x = 1024 + 512 * (0.08 + 0.84 * rnd()), y = 1024 + rnd() * 70; const len = 1024 * (0.3 + rnd() * 0.64) * (1 - Math.abs(x - 1280) / 520), p: Array<[number, number]> = [[x, y]]; for (let i = 0; i < 18; i++) { x += (rnd() - 0.5) * 8; y += len / 18; p.push([x, y]); } b.stroke(p, 1.6 + rnd() * 2.6, [128, 138, 84], 0.55 + rnd() * 0.5); } });
    b.clip([1536, 1024, 512, 512], () => { rosette(b, [1536, 1024, 512, 512], 22, 1.35, 0.05, [GREEN[1]!, GREEN[2]!, [84, 110, 50]]); for (let k = 0; k < 9; k++) b.leaf(1792 + (rnd() - 0.5) * 16, 1024 + 440 - k * 30, -Math.PI / 2 + (k % 2 ? 0.7 : -0.7), 74 - k * 4, 26, k % 2 ? [186, 48, 52] : [210, 84, 60], 0.95, 'lance'); });
    b.clip([1536, 1536, 512, 512], () => { b.stroke([[1613, 1997], [1690, 1760], [1800, 1650], [1997, 1690]], 6, [90, 100, 50]); for (let k = 0; k < 9; k++) { const t = 0.2 + k * 0.09; flowers(b, 1613 + 384 * t, 1990 - 520 * t + 330 * t * t, 190, 1, 5, [[214, 132, 178], [236, 196, 216], [196, 84, 150]], [214, 160, 50]); } });
});
const junglePixels = (): AtlasPixels => build(4711, (b) => {
    const { rnd } = b, P = PX;
    b.clip(P.ivy, () => curtain(b, P.ivy, 13, 13, 0.125, 'heart', 0));
    b.clip(P.fernFall, () => {
      const [x, y, w, h] = P.fernFall;
      for (let k = 0; k < 17; k++) { const f = ((k * 0.618) % 1) * 2 - 1, s = 0.62 + rnd() * 0.36, x0 = x + w * (0.5 + f * 0.24); b.frond([x0, y + 14 + rnd() * 60], [x0 + f * w * 0.2, y + h * 0.16], [x + w * (0.5 + f * 0.42), y + h * s], w * 0.17, GREEN[(k * 2) % 5]!, 0.45 + (k / 17) * 0.6, 40, 0.12); }
    });
    b.clip(P.broad, () => { curtain(b, P.broad, 7, 6, 0.22, 'heart', 3); curtain(b, P.broad, 5, 4, 0.31, 'split', 1); });
    b.clip(P.vineA, () => vines(b, P.vineA, 7, 0.8));
    b.clip(P.vineB, () => vines(b, P.vineB, 9, 0.2));
    b.clip(P.moss, () => { const [x, y, w, h] = P.moss; for (let k = 0; k < 2600; k++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * (0.8 + 0.2 * Math.sin(a * 5 + 1)), L = 11 + rnd() * 17, t = k / 2600; b.leaf(x + w / 2 + Math.cos(a) * r * w * 0.44, y + h / 2 + Math.sin(a) * r * h * 0.42, a + (rnd() - 0.5) * 1.6, L, L * 0.34, rnd() < 0.3 ? [122, 134, 46] : [84, 104, 36], 0.35 + 0.65 * t + rnd() * 0.12, 'lance'); } });
    b.clip(P.shrub, () => spray(b, P.shrub, 10, 12, 0.21, 'oval', 2));
    b.clip(P.blossom, () => { spray(b, P.blossom, 9, 9, 0.2, 'lance', 0); flowers(b, P.blossom[0] + 256, P.blossom[1] + 250, 205, 26, 5, [[232, 206, 190], [226, 160, 150], [240, 224, 196]], [206, 150, 48]); });
    b.clip(P.nest, () => rosette(b, P.nest, 24, 1.45, 0.055, [GREEN[2]!, GREEN[4]!, GREEN[1]!]));
    b.clip(P.paddle, () => { const [x, y, w, h] = P.paddle; b.leaf(x + w / 2, y + h - 8, -Math.PI / 2, h * 0.97, w * 0.6, [96, 122, 44], 1, 'oval', 0.05); b.c.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 14; k++) { const s = rnd() < 0.5 ? -1 : 1, yy = y + h * (0.12 + 0.72 * rnd()); b.c.beginPath(); b.c.moveTo(x + w / 2 + s * w * (0.1 + rnd() * 0.1), yy); b.c.lineTo(x + w / 2 + s * w * 0.6, yy - h * 0.12); b.c.lineTo(x + w / 2 + s * w * 0.6, yy - h * (0.12 + 0.012 + rnd() * 0.02)); b.c.fill(); } b.c.globalCompositeOperation = 'source-over'; });
    b.clip(P.bromeliad, () => { rosette(b, P.bromeliad, 20, 1.4, 0.06, [GREEN[2]!, [112, 118, 56]]); rosette(b, [P.bromeliad[0] + 90, P.bromeliad[1] + 130, 204, 214], 12, 1.0, 0.09, [[196, 58, 44], [214, 96, 52], [172, 40, 50]]); });
    b.clip(P.orchid, () => { const [x, y] = P.orchid; for (const s of [-1, 1]) { b.stroke([[x + 192, y + 376], [x + 192 + s * 50, y + 170], [x + 192 + s * 150, y + 90]], 4, [96, 104, 52]); for (let k = 0; k < 7; k++) { const t = 0.3 + k * 0.11; flowers(b, x + 192 + s * 150 * t ** 1.5, y + 376 - 290 * t, 170, 1, 5, [[232, 196, 212], [214, 130, 176], [240, 226, 220]], [208, 156, 52]); } } });
});
export const ATLAS = { 'atlas/garden': gardenPixels, 'atlas/jungle': junglePixels };
export const gardenAtlas = (renderer: THREE.WebGLRenderer): AtlasMaps => (garden ??= atlasMaps(renderer, 'atlas/garden'));
export const jungleAtlas = (renderer: THREE.WebGLRenderer): AtlasMaps => (jungle ??= atlasMaps(renderer, 'atlas/jungle'));
