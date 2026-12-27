import * as THREE from 'three';
import type { MaterialLibrary, MaterialName, PBRMaterial } from '../../core/types';
import { mossMaterial, plantMaterials } from './foliage';
import { waterMaterial } from './water';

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
  | 'gardenStone'
  | 'rock'
  | 'bark'
  | 'champagne'
  | 'leatherDark'
  | 'leatherOxblood'
  | 'trunkCanvas'
  | 'stoneDark'
  | 'alabaster'
  | 'porcelain'
  | 'silver'
  | 'petal'
  | 'petalWarm'
  | 'leafGreen'
  | 'woolNight'
  | 'barMarble'
  | 'lacquer'
  | 'velvet'
  | 'amberGlow'
  | 'bottles'
  | 'crystal'
  | 'coveWash'
  | 'sternRug'
  | 'books'
  | 'riverStone'
  | 'teak';

export const INTERIOR_MATS: readonly InteriorMatName[] = [
  'flagshipWalnut', 'flagshipTravertine', 'flagshipPlaster', 'flagshipBoucle', 'brass', 'wool', 'woolBorder', 'bronze', 'glassInterior', 'shadowGap',
  'leather', 'lampShade', 'painting', 'fern', 'moss', 'gardenStone', 'rock', 'bark', 'champagne',
  'leatherDark', 'leatherOxblood', 'trunkCanvas', 'stoneDark', 'alabaster', 'porcelain', 'silver', 'petal', 'petalWarm', 'leafGreen',
  'woolNight', 'barMarble', 'lacquer', 'velvet', 'amberGlow', 'bottles', 'crystal',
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
  leather: 'flagshipLeather',
  lampShade: 'flagshipBoucle',
  painting: 'flagshipPlaster',
  fern: 'flagshipBoucle',
  moss: 'flagshipBoucle',
  gardenStone: 'columnMarble',
  rock: 'columnMarble',
  bark: 'groveBark',
  champagne: 'brass',
  leatherDark: 'flagshipLeather',
  leatherOxblood: 'flagshipLeather',
  trunkCanvas: 'flagshipLeather',
  stoneDark: 'columnMarble',
  alabaster: 'columnMarble',
  porcelain: 'flagshipPlaster',
  silver: 'brass',
  petal: 'flagshipPlaster',
  petalWarm: 'flagshipPlaster',
  leafGreen: 'flagshipPlaster',
  woolNight: 'flagshipBoucle',
  barMarble: 'darkMarble',
  lacquer: 'flagshipPlaster',
  velvet: 'flagshipBoucle',
  amberGlow: 'flagshipPlaster',
  bottles: 'glass',
  crystal: 'glass',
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

/** Honeyed alabaster: slow milky clouds and a few soft, blurred veins. */
function alabasterCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  let seed = 41;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.fillStyle = '#f3dfbd';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * w, y = rnd() * h, r = w * (0.1 + rnd() * 0.24);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const tone = i % 3 ? '255,243,220' : '222,182,128';
    g.addColorStop(0, `rgba(${tone},${0.1 + rnd() * 0.12})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.lineCap = 'round';
  for (let v = 0; v < 7; v++) {
    const pts: [number, number][] = [[rnd() * w, -20]];
    while (pts[pts.length - 1]![1] < h + 20) {
      const [x, y] = pts[pts.length - 1]!;
      pts.push([x + (rnd() - 0.42) * 90, y + 24 + rnd() * 40]);
    }
    // wide and faint to narrow and a little deeper: a blurred line
    for (const [lw, a] of [[22, 0.05], [12, 0.06], [5, 0.09], [1.6, 0.16]] as const) {
      c.strokeStyle = `rgba(168,108,58,${a})`;
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(...pts[0]!);
      for (let k = 1; k + 1 < pts.length; k++) c.quadraticCurveTo(...pts[k]!, (pts[k]![0] + pts[k + 1]![0]) / 2, (pts[k]![1] + pts[k + 1]![1]) / 2);
      c.stroke();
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

/** Honed stone: the texture's figure kept as a faint drift round its mean (`figure` 0..1), its relief nearly polished out. */
function honed(m: PBRMaterial, figure: number): PBRMaterial {
  m.normalScale = m.normalScale.clone().multiplyScalar(0.12);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
  diffuseColor.rgb *= mix(textureLod(map, vMapUv, 9.0).rgb, texture2D(map, vMapUv).rgb, ${figure.toFixed(3)});
#endif`,
    );
  };
  m.customProgramCacheKey = () => 'flagshipHoned';
  return m;
}

// ------------------------------------------------------------------------------------------------ the Night Lounge
/** Backlit honey onyx for the bottle wall: hot behind each bay's middle, cooler at the ribs, drifting veins. */
function amberCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  let seed = 19;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.fillStyle = '#b4600f';
  c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(w / 2, h * 0.52, 0, w / 2, h * 0.52, w * 0.72);
  g.addColorStop(0, '#ffcf7e');
  g.addColorStop(0.4, '#f0a043');
  g.addColorStop(1, 'rgba(150,72,12,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    const x = rnd() * w, y = rnd() * h, r = w * (0.05 + rnd() * 0.16);
    const q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(${i % 2 ? '255,214,140' : '120,50,6'},${0.08 + rnd() * 0.12})`);
    q.addColorStop(1, 'rgba(120,50,6,0)');
    c.fillStyle = q;
    c.fillRect(0, 0, w, h);
  }
  c.lineCap = 'round';
  for (let v = 0; v < 9; v++) {
    let x = rnd() * w, y = -10;
    c.beginPath();
    c.moveTo(x, y);
    while (y < h + 10) {
      x += (rnd() - 0.45) * 70;
      y += 20 + rnd() * 40;
      c.lineTo(x, y);
    }
    c.strokeStyle = `rgba(96,36,4,${0.12 + rnd() * 0.16})`;
    c.lineWidth = 1 + rnd() * 5;
    c.stroke();
  }
}

/** Number of glass / label colourways in the bottle atlas (one column each). */
export const BOTTLE_COLOURS = 16;
/**
 * The bottle atlas: one column per colourway, v = height up the bottle. Liquid glowing up to its level, clearer glass
 * above, a paper label with a printed band, a foil or cork cap.
 */
function bottleCanvas(c: CanvasRenderingContext2D, w: number, h: number): void {
  const glass = ['#c46a14', '#8a3a08', '#d98a24', '#5d6a1c', '#7a120c', '#e0b050', '#3f4a16', '#b04a10', '#f0d8a0', '#96300c', '#c88018', '#6a1a10', '#e6a83c', '#4c5a20', '#a85810', '#d8c090'];
  const label = ['#efe2c4', '#1c120c', '#e6d2a6', '#c9a45a', '#efe2c4', '#7a1a14', '#e8dcc0', '#d8b46a'];
  const cap = ['#c79a4a', '#1a100c', '#7a1a14', '#8a6a3a'];
  const cw = w / BOTTLE_COLOURS;
  for (let k = 0; k < BOTTLE_COLOURS; k++) {
    const x = k * cw;
    const Y = (v: number): number => h * (1 - v);
    c.fillStyle = glass[k]!;
    c.fillRect(x, 0, cw + 1, h);
    // liquid: deeper toward the base; above the level the glass is thin and pale
    const lvl = 0.45 + ((k * 37) % 23) / 100;
    const g = c.createLinearGradient(0, Y(0), 0, Y(lvl));
    g.addColorStop(0, 'rgba(20,6,0,0.45)');
    g.addColorStop(1, 'rgba(20,6,0,0.05)');
    c.fillStyle = g;
    c.fillRect(x, Y(lvl), cw + 1, Y(0) - Y(lvl));
    c.fillStyle = 'rgba(255,226,170,0.22)';
    c.fillRect(x, Y(0.84), cw + 1, Y(lvl) - Y(0.84));
    // label with a rule and a dark band
    const l0 = 0.13 + (k % 3) * 0.03, l1 = l0 + 0.2 + (k % 4) * 0.025;
    c.fillStyle = label[k % label.length]!;
    c.fillRect(x, Y(l1), cw + 1, Y(l0) - Y(l1));
    c.fillStyle = k % 2 ? 'rgba(160,120,50,0.9)' : 'rgba(70,16,12,0.85)';
    c.fillRect(x, Y(l1 - 0.02), cw + 1, h * 0.012);
    c.fillRect(x, Y((l0 + l1) / 2 + 0.03), cw + 1, h * 0.045);
    c.fillStyle = cap[k % cap.length]!;
    c.fillRect(x, 0, cw + 1, h * 0.12);
  }
}

/** The Night Lounge's own surfaces (the only room with red accents, spec 6.5): dark, warm and low-lit. */
function nightMaterials(lib: MaterialLibrary, derived: Map<InteriorMatName, PBRMaterial>, tint: (base: MaterialName, name: string, color: number, roughness?: number) => PBRMaterial): void {
  derived.set('woolNight', tint('flagshipBoucle', 'flagshipWoolNight', 0x4a1c17, 1.0));
  derived.set('velvet', tint('flagshipBoucle', 'flagshipVelvet', 0x6d1713, 0.8));
  derived.get('velvet')!.side = THREE.DoubleSide;
  derived.set('barMarble', tint('darkMarble', 'flagshipBarMarble', 0xb09a88, 0.32));
  derived.set('champagne', tint('brass', 'flagshipChampagneTrim', 0xd9bd8c, 0.36));
  {
    const m = tint('flagshipPlaster', 'flagshipLacquer', 0x120806, 0.12);
    m.map = null; // a poured, polished finish: no grain, no texture
    m.normalMap = null;
    m.roughnessMap = null;
    m.aoMap = null;
    derived.set('lacquer', m);
  }
  {
    const m = canvasMat('flagshipAmberGlow', amberCanvas, false);
    if (m.map) m.map.wrapS = m.map.wrapT = THREE.MirroredRepeatWrapping;
    m.emissive = new THREE.Color(0xffffff);
    m.emissiveMap = m.map;
    m.emissiveIntensity = 0.85;
    m.side = THREE.DoubleSide;
    derived.set('amberGlow', m);
  }
  {
    const m = canvasMat('flagshipBottles', bottleCanvas, false);
    m.emissive = new THREE.Color(0xffffff);
    m.emissiveMap = m.map;
    m.emissiveIntensity = 0.3; // the wall glows through them
    m.roughness = 0.14;
    derived.set('bottles', m);
  }
  {
    const g = lib.get('glass').clone();
    g.name = 'flagshipCrystal';
    g.side = THREE.DoubleSide;
    g.color = new THREE.Color(0xfff0d8);
    g.opacity = 0.34;
    g.envMapIntensity = 1.2;
    derived.set('crystal', g);
  }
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

let curtainGlass: THREE.MeshStandardMaterial | null = null;
/** Curtain-wall glass seen from inside: a faint warm tint square on, more and more mirror toward a glancing look. */
export function curtainGlassMaterial(): THREE.MeshStandardMaterial {
  if (curtainGlass) return curtainGlass;
  const m = new THREE.MeshStandardMaterial({ name: 'asset:curtainGlass', color: 0x8f8069, roughness: 0.05, metalness: 0, envMapIntensity: 1.5, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      'diffuseColor.a = mix(0.2, 0.82, pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.6));\n#include <opaque_fragment>',
    );
  };
  m.customProgramCacheKey = () => 'flagshipCurtainGlass';
  curtainGlass = m;
  return m;
}

/** Custom shader/organic materials emitted with `asset:*` tags instead of derived from the base MaterialLibrary. */
const ASSET_MATERIALS: Record<string, () => PBRMaterial> = {
  'asset:mapleLeaf': plantMaterials.maple,
  'asset:fern': plantMaterials.fern,
  'asset:ivy': plantMaterials.ivy,
  'asset:mossTuft': plantMaterials.mossTuft,
  'asset:petal': plantMaterials.petal,
  'asset:stem': plantMaterials.stem,
  'asset:water': waterMaterial,
  'asset:curtainGlass': curtainGlassMaterial,
};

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
  /** A library surface re-toned for interior light (linear RGB tint, may exceed 1: it lifts a dark scan). */
  const tone = (base: MaterialName, r: number, g: number, b: number): PBRMaterial => {
    const m = lib.get(base).clone();
    m.color = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    return m;
  };
  // the plaster scan is a mid beige and the stone scan a strong honey: both lifted and cooled to cream (the station's
  // grade warms every highlight again)
  derived.set('flagshipPlaster', tone('flagshipPlaster', 1.5, 1.63, 1.91));
  derived.set('flagshipTravertine', tone('flagshipTravertine', 1.0, 1.24, 1.85));
  // warm oxblood wool (bouclé loop texture) with a camel border
  derived.set('wool', tint('flagshipBoucle', 'flagshipWool', 0x7a2a22, 1.0));
  derived.set('woolBorder', tint('flagshipBoucle', 'flagshipWoolBorder', 0xc49a63, 1.0));
  // full-grain leather (one pebbled hide): cognac, espresso, oxblood and a pale waxed canvas for the trunks. The hide's
  // own albedo is dark, so the tints lift it (factors above 1 are linear multipliers).
  const hide = (name: string, r: number, g: number, b: number, roughness: number): PBRMaterial => {
    const m = tint('flagshipLeather', name, 0xffffff, roughness);
    m.color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    return m;
  };
  derived.set('leather', hide('flagshipLeatherCognac', 4.0, 3.4, 3.4, 0.78));
  derived.set('leatherDark', hide('flagshipLeatherEspresso', 0.5, 0.6, 1.3, 0.7));
  derived.set('leatherOxblood', hide('flagshipLeatherOxblood', 1.3, 0.45, 1.85, 0.7));
  derived.set('trunkCanvas', hide('flagshipTrunkCanvas', 4.8, 10.5, 24, 0.95));
  // backlit alabaster (ceiling laylights): the veins show in the glow
  {
    const m = canvasMat('flagshipAlabaster', alabasterCanvas, false);
    if (m.map) m.map.wrapS = m.map.wrapT = THREE.MirroredRepeatWrapping;
    m.emissive = new THREE.Color(0xffce92);
    m.emissiveMap = m.map;
    m.emissiveIntensity = 0.62;
    derived.set('alabaster', m);
  }
  // espresso marble for floor inlays: the veined cream slab stained dark, honed
  derived.set('stoneDark', tint('columnMarble', 'flagshipStoneDark', 0x4a382d, 0.55));
  derived.set('porcelain', tint('flagshipPlaster', 'flagshipPorcelain', 0xfff8ec, 0.22));
  derived.set('silver', tint('brass', 'flagshipSilver', 0xd9d2c4, 0.3));
  for (const [n, c] of [['petal', 0xfff0dc], ['petalWarm', 0xe08a5c], ['leafGreen', 0x55682f]] as const) {
    const m = tint('flagshipPlaster', `flagship-${n}`, c, 0.75);
    m.side = THREE.DoubleSide;
    derived.set(n, m);
  }
  nightMaterials(lib, derived, tint);
  // reading-lamp shades: warm linen that glows (emissive; no real lights)
  {
    const m = tint('flagshipBoucle', 'flagshipLampShade', 0xf4e2c0, 1.0);
    if ('emissive' in m) {
      m.emissive = new THREE.Color().setRGB(1.0, 0.7, 0.4, THREE.LinearSRGBColorSpace);
      m.emissiveIntensity = 3.0;
    }
    m.side = THREE.DoubleSide;
    derived.set('lampShade', m);
  }
  // cushion moss (script-drawn texture set at the bouclé tile size)
  derived.set('moss', mossMaterial());
  // the Grove's carved stone: jointless, honed, warm; and its boulders
  derived.set('gardenStone', honed(tint('columnMarble', 'flagshipGardenStone', 0xf2dfbd, 1.0), 0.16));
  {
    // maple bark: the source is a dark, wet brown; lifted to a dry grey-tan
    const m = tint('groveBark', 'flagshipBark', 0xffffff, 0.95);
    m.color.setRGB(2.5, 2.35, 2.25);
    derived.set('bark', m);
  }
  derived.set('rock', tint('columnMarble', 'flagshipRock', 0x8d857a, 1.0));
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
  // champagne: pale satin metal for slim glazing bars
  derived.set('champagne', tint('brass', 'flagshipChampagne', 0xe2c9a0, 0.5));
  // shadow gap: matte near-black plaster (reveals between panels and frames)
  derived.set('shadowGap', tint('flagshipPlaster', 'flagshipShadowGap', 0x17110c, 1.0));
  {
    const g = lib.get('glass').clone();
    g.name = 'flagshipGlassInterior';
    g.side = THREE.DoubleSide;
    // indoors the station's bright sky would fog every pane: clearer, with fainter reflections
    g.opacity = 0.11;
    g.envMapIntensity = 0.55;
    derived.set('glassInterior', g);
  }
  const out: InteriorMaterials = {
    lib,
    get: (name) => derived.get(name) ?? ASSET_MATERIALS[name]?.() ?? lib.get(INTERIOR_BASE[name]),
    tile: (name) => lib.tileSize(INTERIOR_BASE[name]),
  };
  cache.set(lib, out);
  return out;
}
