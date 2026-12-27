import * as THREE from 'three';
import type { MaterialLibrary, MaterialName, PBRMaterial } from '../../core/types';

/**
 * Flagship interior materials (spec §6.5, base vibe A): walnut, honed travertine, warm plaster, brass, glass from the
 * shared library, plus a few interior-only derivatives that are CLONES of library materials (the library is never
 * mutated): deep wool (runner and private carpet), a darker lacquered bronze for handrails / balustrade shoes, the
 * interior glazing (double-sided: each pane is one polygon) and a near-black shadow-gap reveal.
 *
 * Every interior mesh carries `userData.mat` = one of these names, so the bake pipeline (Task 6) and the runtime agree
 * on what a surface is made of.
 */
export type InteriorMatName =
  | 'flagshipWalnut'
  | 'flagshipTravertine'
  | 'flagshipPlaster'
  | 'flagshipBoucle'
  | 'brass'
  | 'wool'
  | 'woolBorder'
  | 'bronze'
  | 'glassInterior'
  | 'shadowGap'
  | 'leather'
  | 'lampShade'
  | 'painting'
  | 'fern'
  | 'moss'
  | 'coveWash'
  | 'sternRug'
  | 'books'
  | 'riverStone'
  | 'teak';

export const INTERIOR_MATS: readonly InteriorMatName[] = [
  'flagshipWalnut', 'flagshipTravertine', 'flagshipPlaster', 'flagshipBoucle', 'brass', 'wool', 'woolBorder', 'bronze', 'glassInterior', 'shadowGap',
  'leather', 'lampShade', 'painting', 'fern', 'moss',
  'coveWash', 'sternRug', 'books', 'riverStone', 'teak',
];

/** Library material each interior material derives from (shared tile size / texture set). */
export const INTERIOR_BASE: Record<InteriorMatName, MaterialName> = {
  flagshipWalnut: 'flagshipWalnut',
  flagshipTravertine: 'flagshipTravertine',
  flagshipPlaster: 'flagshipPlaster',
  flagshipBoucle: 'flagshipBoucle',
  brass: 'brass',
  wool: 'flagshipBoucle',
  woolBorder: 'flagshipBoucle',
  bronze: 'brass',
  glassInterior: 'glass',
  shadowGap: 'flagshipPlaster',
  leather: 'flagshipPlaster',
  lampShade: 'flagshipBoucle',
  painting: 'flagshipPlaster',
  fern: 'flagshipBoucle',
  moss: 'flagshipBoucle',
  coveWash: 'flagshipPlaster',
  sternRug: 'flagshipBoucle',
  books: 'flagshipPlaster',
  riverStone: 'flagshipTravertine',
  teak: 'flagshipWalnut',
};

export interface InteriorMaterials {
  get(name: InteriorMatName): PBRMaterial;
  /** Metres per texture repeat (from the base library material). */
  tile(name: InteriorMatName): number;
  readonly lib: MaterialLibrary;
}

const cache = new WeakMap<MaterialLibrary, InteriorMaterials>();

/** A plain material with a script-drawn canvas map (no canvas in node: plain colour). */
function canvasMat(name: string, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, cutout: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name, color: 0xffffff, roughness: cutout ? 0.85 : 0.7, metalness: 0 });
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    cv.width = cutout ? 256 : 512;
    cv.height = 512;
    const ctx = cv.getContext('2d');
    if (ctx) {
      draw(ctx, cv.width, cv.height);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      m.map = t;
    }
  }
  if (cutout) {
    m.alphaTest = 0.5;
    m.side = THREE.DoubleSide;
  }
  return m;
}

/** An atlas of four small oil landscapes (2 x 2): golden-hour skies, hills, water; each painting uses one cell. */
function paintingCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pal = [
    ['#e9b46a', '#c9774a', '#5e4a3a', '#2f3a33'],
    ['#d9c49a', '#a7b0a0', '#56685c', '#2b3530'],
    ['#f0c27a', '#d98c5f', '#7a4e3a', '#3a2a24'],
    ['#c8d2cf', '#e6cfa0', '#6f7a5c', '#38402f'],
  ];
  for (let k = 0; k < 4; k++) {
    const x0 = (k % 2) * (w / 2);
    const y0 = Math.floor(k / 2) * (h / 2);
    const cw = w / 2;
    const ch = h / 2;
    const p = pal[k]!;
    const g = c.createLinearGradient(0, y0, 0, y0 + ch);
    g.addColorStop(0, p[0]!);
    g.addColorStop(0.55, p[1]!);
    g.addColorStop(1, p[2]!);
    c.fillStyle = g;
    c.fillRect(x0, y0, cw, ch);
    // a low sun
    c.fillStyle = 'rgba(255,236,190,0.85)';
    c.beginPath();
    c.arc(x0 + cw * (0.25 + rnd() * 0.5), y0 + ch * 0.45, ch * 0.07, 0, Math.PI * 2);
    c.fill();
    // three ranges of hills, darker toward the front
    for (let r = 0; r < 3; r++) {
      c.fillStyle = r === 2 ? p[3]! : `rgba(60,50,40,${0.25 + r * 0.2})`;
      c.beginPath();
      const base = y0 + ch * (0.55 + r * 0.13);
      c.moveTo(x0, y0 + ch);
      for (let x = 0; x <= cw; x += cw / 24) c.lineTo(x0 + x, base - Math.sin(x / cw * (3 + r) + rnd()) * ch * 0.06 - rnd() * ch * 0.02);
      c.lineTo(x0 + cw, y0 + ch);
      c.fill();
    }
    // brush texture
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${rnd() > 0.5 ? '255,240,210' : '40,30,20'},${0.04 + rnd() * 0.05})`;
      c.fillRect(x0 + rnd() * cw, y0 + rnd() * ch, 2 + rnd() * 7, 1 + rnd() * 2);
    }
  }
}

/** A fern frond on transparent ground: a curved rachis with tapering pinnae. */
function fernCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.clearRect(0, 0, w, h);
  const n = 26;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const y = h * (0.97 - t * 0.92);
    const x = w * 0.5 + Math.sin(t * 2.2) * w * 0.06;
    const len = w * 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08)) * (1 - t * 0.35);
    for (const side of [-1, 1]) {
      c.fillStyle = `hsl(${92 + t * 18}, ${45 + t * 10}%, ${22 + t * 14}%)`;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + side * len * 0.5, y - h * 0.035, x + side * len, y - h * 0.05);
      c.quadraticCurveTo(x + side * len * 0.5, y + h * 0.008, x, y + h * 0.012);
      c.fill();
    }
  }
  c.strokeStyle = '#3d5222';
  c.lineWidth = 3;
  c.beginPath();
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    c.lineTo(w * 0.5 + Math.sin(t * 2.2) * w * 0.06, h * (0.99 - t * 0.94));
  }
  c.stroke();
}

/**
 * Book bindings, an 8 x 4 atlas: muted cloth and leather spines with gilt bands and a title block; the last cell is
 * page edges. Cells are sampled spine-up (v 0 = foot).
 */
export const BOOK_CELLS = 31;
function booksCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  let seed = 23;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cloth = ['#2f3b2c', '#6b3f22', '#c8b590', '#27303a', '#8a5a2c', '#3b2a1e', '#a98a55', '#4d5138', '#d8ccb0', '#54301f', '#1f2a24', '#94724a', '#74644c', '#3a3a34', '#b0763a', '#5d2f26'];
  const cw = w / 8;
  const ch = h / 4;
  for (let k = 0; k < 32; k++) {
    const x = (k % 8) * cw;
    const y = Math.floor(k / 8) * ch;
    if (k === BOOK_CELLS) {
      c.fillStyle = '#e6d9ba';
      c.fillRect(x, y, cw, ch);
      for (let q = 0; q < 60; q++) {
        c.fillStyle = `rgba(120,95,60,${0.05 + rnd() * 0.16})`;
        c.fillRect(x + rnd() * cw, y, 0.6 + rnd(), ch);
      }
      continue;
    }
    c.fillStyle = cloth[k % cloth.length]!;
    c.fillRect(x, y, cw, ch);
    for (let q = 0; q < 240; q++) {
      c.fillStyle = `rgba(${rnd() > 0.5 ? '255,235,200' : '20,12,6'},${0.03 + rnd() * 0.05})`;
      c.fillRect(x + rnd() * cw, y + rnd() * ch, 1 + rnd() * 3, 1 + rnd() * 6);
    }
    const pale = k % cloth.length === 2 || k % cloth.length === 8;
    const ink = pale ? '#5a3a1e' : '#d9b36a';
    c.fillStyle = ink;
    const bands = 1 + Math.floor(rnd() * 3);
    for (let b = 0; b < bands; b++) {
      const t = 0.07 + b * 0.035;
      c.fillRect(x, y + ch * t, cw, ch * 0.009);
      c.fillRect(x, y + ch * (1 - t), cw, ch * 0.009);
    }
    // title block: a contrasting label or bare gilt lettering, author's name lower down
    if (rnd() > 0.45) {
      c.fillStyle = pale ? '#6b4a28' : 'rgba(18,12,8,0.6)';
      c.fillRect(x, y + ch * 0.2, cw, ch * 0.17);
    }
    c.fillStyle = ink;
    const lines = 2 + Math.floor(rnd() * 2);
    for (let l = 0; l < lines; l++) {
      const len = 0.35 + rnd() * 0.4;
      for (let q = 0; q < 7; q++) if (rnd() > 0.15) c.fillRect(x + cw * (0.5 - len / 2 + (len * q) / 7), y + ch * (0.225 + l * 0.045), (cw * len) / 9, ch * 0.02);
    }
    for (let q = 0; q < 5; q++) c.fillRect(x + cw * (0.3 + q * 0.085), y + ch * 0.72, cw * 0.055, ch * 0.016);
  }
}

/** The drawing-room rug: a deep green field with carved arcs, a camel band and a cream line round the edge. */
function rugCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  // drawn in edge-distance space: u runs round the rug, v from the edge (0) to the spine (1)
  let seed = 5;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.fillStyle = '#38513a';
  c.fillRect(0, 0, w, h);
  const band = (v0: number, v1: number, col: string): void => {
    c.fillStyle = col;
    c.fillRect(0, h * (1 - v1), w, h * (v1 - v0));
  };
  band(0, 0.045, '#2a3b2b');
  band(0.045, 0.125, '#b98d55');
  band(0.125, 0.14, '#2a3b2b');
  band(0.175, 0.19, '#e4d3ae');
  for (let k = 0; k < 6; k++) band(0.3 + k * 0.12, 0.308 + k * 0.12, k % 2 ? '#2b3e2d' : '#54704f');
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = `rgba(${rnd() > 0.5 ? '230,220,180' : '10,16,8'},${0.03 + rnd() * 0.07})`;
    c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
}

/** One interior material set per library (clones are made once and shared by every section). */
export function interiorMaterials(lib: MaterialLibrary): InteriorMaterials {
  const hit = cache.get(lib);
  if (hit) return hit;
  const derived = new Map<InteriorMatName, PBRMaterial>();
  const tint = (base: MaterialName, name: string, color: number, roughness?: number): PBRMaterial => {
    const m = lib.get(base).clone();
    m.name = name;
    m.color = new THREE.Color(color);
    if (roughness !== undefined) m.roughness = roughness;
    return m;
  };
  // warm oxblood wool (bouclé loop texture) with a camel border
  derived.set('wool', tint('flagshipBoucle', 'flagshipWool', 0x7a2a22, 1.0));
  derived.set('woolBorder', tint('flagshipBoucle', 'flagshipWoolBorder', 0xc49a63, 1.0));
  // cognac leather: smooth, semi-satin
  derived.set('leather', tint('flagshipPlaster', 'flagshipLeather', 0x9a5528, 0.5));
  // reading-lamp shades: warm linen that glows (emissive; no real lights)
  {
    const m = tint('flagshipBoucle', 'flagshipLampShade', 0xf4e2c0, 1.0);
    if ('emissive' in m) {
      m.emissive = new THREE.Color(0xffb35c);
      m.emissiveIntensity = 1.6;
    }
    m.side = THREE.DoubleSide;
    derived.set('lampShade', m);
  }
  derived.set('moss', tint('flagshipBoucle', 'flagshipMoss', 0x4f6a2a, 1.0));
  derived.set('painting', canvasMat('flagshipPainting', paintingCanvas, false));
  derived.set('fern', canvasMat('flagshipFern', fernCanvas, true));
  // the Stern: a ceiling washed by its hidden cove (u 0 at the lit edge), the rug, book bindings, hearth stones, deck teak
  {
    const m = tint('flagshipPlaster', 'flagshipCoveWash', 0xffffff, 1.0);
    if ('emissive' in m) {
      const glow = canvasMat('coveWashGlow', (c, w, h) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#ffd9a0');
        g.addColorStop(0.18, '#c98d4c');
        g.addColorStop(0.5, '#6d451f');
        g.addColorStop(1, '#2e1c0e');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }, false).map;
      m.map = m.normalMap = null;
      m.color.set(0xe8d6b4);
      m.emissive = new THREE.Color(0xffffff);
      m.emissiveMap = glow;
      m.emissiveIntensity = glow ? 0.9 : 0;
    }
    derived.set('coveWash', m);
  }
  {
    const m = tint('flagshipBoucle', 'flagshipSternRug', 0xffffff, 1.0);
    m.map = canvasMat('rugMap', rugCanvas, false).map;
    derived.set('sternRug', m);
  }
  derived.set('books', canvasMat('flagshipBooks', booksCanvas, false));
  derived.set('riverStone', tint('flagshipTravertine', 'flagshipRiverStone', 0x6a5d52, 0.75));
  derived.set('teak', tint('flagshipWalnut', 'flagshipTeak', 0xf2d9b4, 0.72));
  // dark lacquered bronze: the brass with a deeper, browner colour and a satin finish
  derived.set('bronze', tint('brass', 'flagshipBronze', 0x5b3d22, 0.38));
  // shadow gap: matte near-black plaster (reveals between panels and frames)
  derived.set('shadowGap', tint('flagshipPlaster', 'flagshipShadowGap', 0x17110c, 1.0));
  {
    const g = lib.get('glass').clone();
    g.name = 'flagshipGlassInterior';
    g.side = THREE.DoubleSide;
    derived.set('glassInterior', g);
  }
  const out: InteriorMaterials = {
    lib,
    get: (name) => derived.get(name) ?? lib.get(INTERIOR_BASE[name]),
    tile: (name) => lib.tileSize(INTERIOR_BASE[name]),
  };
  cache.set(lib, out);
  return out;
}
