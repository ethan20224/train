import * as THREE from 'three';
import type { MaterialLibrary } from '../core/types';
import { farmedLater } from '../core/farm';
import { fillPixels, pixelTexture } from '../core/farm/pixels';
import { hallVersion } from '../core/hallVersion';
import { BALCONY, KIOSK } from '../layout';
import { FLOOR_POLISH, primeHallEnv, tagHallEnv } from '../lighting/hallEnv';

/**
 * Materials of the 1910 Grand Hall: honed limestone, polished marbles, gilding, patinated bronze and the inlaid floor. All procedural and
 * tileable, one colour map each (no roughness, occlusion or normal fetches except the ashlar joints), so they cost less per pixel than
 * the photographed sets they replace. The shared library is not touched: the metro and the oculus keep their materials.
 */
export interface HallKit {
  /** Coursed limestone for flat walls (map tile ASHLAR_TILE). */
  ashlar: THREE.MeshStandardMaterial;
  /** The same limestone without joints, for mouldings and carving. Vertex colours tint it (coffer panels). */
  carved: THREE.MeshStandardMaterial;
  vault: THREE.MeshStandardMaterial;
  /** Polished cream marble with honey veins: columns, balustrades, risers. */
  cream: THREE.MeshStandardMaterial;
  /** Honey Siena panels. */
  siena: THREE.MeshStandardMaterial;
  /** Deep green-black marble with pale gold veins: plinths, borders, kiosk drum. */
  verde: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  /** Old water-gilding: soft, warm, never mirror-bright. */
  gilt: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  crystal: THREE.MeshStandardMaterial;
  opal: THREE.MeshStandardMaterial;
  bulb: THREE.MeshStandardMaterial;
}

export const ASHLAR_TILE = 6.4;
export const CARVED_TILE = 2.4;
export const MARBLE_TILE = 3.2;

// ---------------------------------------------------------------------------------------------
// Tileable noise
// ---------------------------------------------------------------------------------------------
type Noise = (u: number, v: number, period: number) => number;
/** Value noise on the unit square, `period` lattice cells across, wrapping. */
function lattice(seed: number): Noise {
  const N = 128;
  const t = new Float32Array(N * N);
  let s = seed >>> 0;
  for (let i = 0; i < t.length; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let a = Math.imul(s ^ (s >>> 15), s | 1);
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    t[i] = ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  }
  return (u, v, p) => {
    const x = u * p;
    const y = v * p;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const a = fx * fx * (3 - 2 * fx);
    const b = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % p) + p) % p;
    const x1 = (x0 + 1) % p;
    const y0 = (((yi % p) + p) % p) * N;
    const y1 = ((y0 / N + 1) % p) * N;
    const n00 = t[y0 + x0]!;
    const n10 = t[y0 + x1]!;
    const n01 = t[y1 + x0]!;
    const n11 = t[y1 + x1]!;
    return n00 + (n10 - n00) * a + (n01 - n00) * b + (n00 - n10 - n01 + n11) * a * b;
  };
}

type Rgb = readonly [number, number, number];
const hex = (h: number): Rgb => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** RGBA texels, first row on top. Clamped and rounded as a canvas stores them. */
type Pixels = Uint8ClampedArray<ArrayBuffer>;
function paint(size: number, px: (u: number, v: number, out: Float32Array) => void): Pixels {
  const data = new Uint8ClampedArray(size * size * 4);
  const o = new Float32Array(3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      px((x + 0.5) / size, 1 - (y + 0.5) / size, o);
      const i = (y * size + x) * 4;
      data[i] = o[0]!;
      data[i + 1] = o[1]!;
      data[i + 2] = o[2]!;
      data[i + 3] = 255;
    }
  }
  return data;
}

interface MarbleSpec {
  seed: number;
  /** Two ground tones the clouds move between, then the broad and the hairline vein colours. */
  a: number; b: number; vein: number; hair: number;
  broad: number; fine: number; size: number;
}
/** Bedded marble: clouds, a few broad drifting veins, hairlines crossing them. Integer band counts keep it tileable. */
function marblePixels(s: MarbleSpec): Pixels {
  const n1 = lattice(s.seed);
  const n2 = lattice(s.seed + 17);
  const n3 = lattice(s.seed + 41);
  const A = hex(s.a);
  const B = hex(s.b);
  const V = hex(s.vein);
  const H = hex(s.hair);
  const band = (t: number, w: number): number => {
    const d = Math.abs(t - Math.floor(t) - 0.5) / w;
    return d > 6 ? 0 : 1 / (1 + d * d) - 0.027;
  };
  return paint(s.size, (u, v, o) => {
    const w1 = n1(u, v, 3) - 0.5;
    const w2 = n2(u, v, 7) - 0.5;
    const w3 = n3(u, v, 17) - 0.5;
    const w4 = n1(u, v, 41) - 0.5;
    const warp = w1 * 1.3 + w2 * 0.62 + w3 * 0.24 + w4 * 0.09 + (n2(u, v, 97) - 0.5) * 0.03;
    const cloud = clamp01(0.5 + (n2(u, v, 5) - 0.5) * 1.1 + (n3(u, v, 13) - 0.5) * 0.5 + w3 * 0.25);
    const keep = clamp01((n3(u, v, 3) - 0.3) * 2.2);
    const t1 = 2 * u + 3 * v + warp;
    const t2 = 3 * v - 2 * u + warp * 1.4 + 1.1 * (n3(u, v, 5) - 0.5);
    const t3 = 3 * u + 4 * v + warp * 1.7 + 0.9 * (n2(u + 0.37, v + 0.71, 6) - 0.5);
    const thick = 0.006 + 0.02 * n1(u, v, 7);
    const broad = clamp01(band(t1, thick) * keep + band(t1 + 0.04, 0.09) * keep * 0.35) * s.broad;
    const hair = clamp01(band(t2, 0.007) * clamp01(n1(u, v, 6) * 2 - 0.7) + band(t3, 0.008) * clamp01(n2(u, v, 4) * 2 - 0.85) * 0.8) * s.fine;
    const grain = 1 + (n1(u, v, 127) - 0.5) * 0.035;
    for (let k = 0; k < 3; k++) {
      let c = A[k]! + (B[k]! - A[k]!) * cloud;
      c += (V[k]! - c) * broad;
      c += (H[k]! - c) * hair;
      o[k] = c * grain;
    }
  });
}

/** Limestone body shared by the wall ashlar and the carving: warm cream, faint bedding, fine shell flecks. */
function limestone(seed: number): (u: number, v: number, freq: number) => number {
  const n1 = lattice(seed);
  const n2 = lattice(seed + 5);
  return (u, v, f) => 0.93 + (n1(u, v, 6 * f) - 0.5) * 0.07 + (n2(u, v, 24 * f) - 0.5) * 0.05 + (n1(u + 0.31, v + 0.17, 110) - 0.5) * 0.07;
}
const STONE: Rgb = hex(0xf0e2c6);

const COURSES = 8;
const BLOCKS = 4;
/** Ashlar colour and joint normals: courses 0.8 m, blocks 1.6 m, running bond, each block its own shade. */
function ashlarPixels(size: number): { map: Pixels; normal: Pixels } {
  const body = limestone(11);
  const tone = lattice(71);
  const mm = 1 / (ASHLAR_TILE * 1000);
  const edge = (u: number, v: number): { du: number; dv: number; cx: number; cy: number } => {
    const cy = Math.floor(v * COURSES);
    const off = cy % 2 === 0 ? 0 : 0.5 / BLOCKS;
    const uu = (((u + off) % 1) + 1) % 1;
    const cx = Math.floor(uu * BLOCKS);
    const fu = uu * BLOCKS - cx;
    const fv = v * COURSES - cy;
    return { du: Math.min(fu, 1 - fu) / BLOCKS / mm, dv: Math.min(fv, 1 - fv) / COURSES / mm, cx, cy };
  };
  const map = paint(size, (u, v, o) => {
    const e = edge(u, v);
    const d = Math.min(e.du, e.dv);
    const shade = 0.94 + 0.1 * tone((e.cx + 0.5) / 16, (e.cy + 0.5) / 16, 16) - (d < 7 ? 0.3 : d < 16 ? 0.07 : 0);
    const warm = (tone((e.cx + 5.5) / 16, (e.cy + 3.5) / 16, 16) - 0.5) * 0.05;
    const k = body(u, v, 1) * shade;
    o[0] = STONE[0] * k * (1 + warm * 0.4);
    o[1] = STONE[1] * k;
    o[2] = STONE[2] * k * (1 - warm);
  });
  const height = (u: number, v: number): number => {
    const e = edge(u, v);
    const d = Math.min(e.du, e.dv);
    return Math.min(1, d / 22);
  };
  const h = 1 / size;
  const normal = paint(size, (u, v, o) => {
    const dx = (height(u - h, v) - height(u + h, v)) * 0.75;
    const dy = (height(u, v - h) - height(u, v + h)) * 0.75;
    const l = 1 / Math.hypot(dx, dy, 1);
    o[0] = (dx * l * 0.5 + 0.5) * 255;
    o[1] = (dy * l * 0.5 + 0.5) * 255;
    o[2] = (l * 0.5 + 0.5) * 255;
  });
  return { map, normal };
}

function limestonePixels(size: number): Pixels {
  const body = limestone(23);
  return paint(size, (u, v, o) => {
    const k = body(u, v, 1) * 1.02;
    for (let i = 0; i < 3; i++) o[i] = STONE[i as 0 | 1 | 2] * k;
  });
}

// ---------------------------------------------------------------------------------------------
// Shader hooks
// ---------------------------------------------------------------------------------------------
function hook(mat: THREE.MeshStandardMaterial, key: string, edit: (s: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    edit(shader);
  };
  const k = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${k()}|${key}`;
}
const swap = (src: string, find: string, put: string): string => {
  if (!src.includes(find)) throw new Error(`hallKit: shader target not found: ${find}`);
  return src.replace(find, () => put);
};
const WORLD_P = '((vec4(-vViewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz';

/** Wax-polished stone reflects a little more than the 4 % of a raw dielectric. */
function polish(mat: THREE.MeshStandardMaterial, gain: number): void {
  hook(mat, `polish${gain}`, (s) => {
    s.fragmentShader = swap(s.fragmentShader, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  material.specularColor *= ${gain.toFixed(2)};
  material.specularColorBlended *= ${gain.toFixed(2)};`);
  });
}

/** Lamps hidden behind the cornice (y 24) wash the vault and end walls: strongest at the springing, gone at the crown. */
export function corniceGlow(mat: THREE.MeshStandardMaterial, gain: number): void {
  hook(mat, `cove${gain}`, (s) => {
    s.fragmentShader = swap(s.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float cvY = ${WORLD_P}.y - 23.9;
    if (cvY > 0.0) totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.43) * (${gain.toFixed(3)} * (exp(-cvY * 0.16) + 0.27));
  }`);
  });
}

/**
 * The inlaid floor: cream slabs laid on the diagonal in two close tones, framed bay by bay with verde and Siena bands and brass lines,
 * all drawn from world position (no seams, no z-fighting, any cut-out). Each slab samples another part of the marble and is polished a
 * little differently, which is what makes a real floor's reflections break from slab to slab.
 */
function inlaidFloor(mat: THREE.MeshStandardMaterial, siena: THREE.Texture, verde: THREE.Texture): void {
  const f = (n: number): string => n.toFixed(3);
  hook(mat, 'inlaidFloor', (s) => {
    s.uniforms.uSiena = { value: siena };
    s.uniforms.uVerde = { value: verde };
    let t = swap(s.fragmentShader, 'void main() {', `uniform sampler2D uSiena;
uniform sampler2D uVerde;
float flHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** Coverage of |d| < h with one pixel of softness. */
float flBand(float d, float h, float w) { return clamp((h - abs(d)) / max(w, 1e-4) + 0.5, 0.0, 1.0) * min(1.0, 2.0 * h / max(w, 1e-4)); }
void main() {
  float flMetal = 0.0, flRough = 0.0;`);
    t = swap(t, '#include <map_fragment>', `{
    vec3 P = ${WORLD_P};
    vec2 p = P.xz, dpx = dFdx(p), dpy = dFdy(p);
    float w = max(length(dpx), length(dpy));
    bool deck = P.y > ${f(BALCONY.topY - 0.05)}, hall = P.y < 0.05;
    const float SLAB = 1.5;
    vec2 q = (hall ? vec2(p.x + p.y, p.y - p.x) * 0.70710678 : p) / SLAB;
    vec2 cell = floor(q), fr = fract(q);
    float h1 = flHash(cell), h2 = flHash(cell + 17.3);
    vec2 uvS = fr * SLAB / ${f(MARBLE_TILE)};
    vec2 gx = dpx / ${f(MARBLE_TILE)}, gy = dpy / ${f(MARBLE_TILE)};
    uvS = (h1 > 0.5 ? uvS : uvS.yx) + vec2(h1, h2) * 7.0;
    vec3 c = textureGrad(map, uvS, gx, gy).rgb;
    float dark = hall ? mod(cell.x + cell.y, 2.0) : 0.0;
    c *= mix(vec3(1.0), vec3(0.80, 0.725, 0.62), dark) * (0.95 + 0.1 * h2);
    flRough = (h1 - 0.5) * 0.05;
    vec2 e = min(fr, 1.0 - fr) * SLAB;
    c *= 1.0 - 0.45 * flBand(min(e.x, e.y), 0.0035, w * 1.5);
    float brass = 0.0;
    if (hall) {
      // bay frames: lines on the column rows (z = 20 + 12k) and along the colonnades and the nave
      float dz = abs(mod(p.y - 14.0, 12.0) - 6.0);
      float ax = abs(p.x), dx = min(abs(ax - 23.0), abs(ax - 11.0));
      float inMed = length(p - vec2(${f(KIOSK.center[0])}, ${f(KIOSK.center[1])}));
      float on = step(9.47, inMed);
      dx = mix(1e3, dx, on); dz = mix(1e3, dz, on);
      float bz = flBand(dz, 0.42, w), bx = flBand(dx, 0.42, w), band = max(bz, bx);
      vec2 uvW = p / ${f(MARBLE_TILE)};
      vec3 sien = textureGrad(uSiena, uvW, gx, gy).rgb, verd = textureGrad(uVerde, uvW, gx, gy).rgb;
      float core = max(flBand(dz, 0.2, w), flBand(dx, 0.2, w));
      c = mix(c, mix(sien, verd, core), band);
      brass = max(flBand(dz - 0.43, 0.014, w), flBand(dx - 0.43, 0.014, w)) * (1.0 - max(flBand(dz, 0.41, w), flBand(dx, 0.41, w)));
      brass = max(brass, max(flBand(dz - 0.2, 0.008, w) * (1.0 - flBand(dx, 0.2, w)), flBand(dx - 0.2, 0.008, w) * (1.0 - flBand(dz, 0.2, w))));
      // crossings: a verde square with a cream diamond and a brass star point
      float sq = max(dx, dz), dia = dx + dz;
      float inSq = clamp((0.72 - sq) / max(w, 1e-4) + 0.5, 0.0, 1.0);
      c = mix(c, verd, inSq);
      brass *= 1.0 - inSq;
      brass = max(brass, flBand(sq - 0.72, 0.016, w));
      float inDia = clamp((0.6 - dia) / max(w, 1e-4) + 0.5, 0.0, 1.0);
      c = mix(c, textureGrad(map, uvW, gx, gy).rgb, inDia);
      brass = max(brass, flBand(dia - 0.6, 0.012, w));
      c = mix(c, sien, clamp((0.24 - dia) / max(w, 1e-4) + 0.5, 0.0, 1.0));
    } else if (deck) {
      float dz = min(abs(p.y - 1.5), abs(p.y - 6.5)), dx = min(abs(mod(p.x, 6.0) - 3.0), 1e3);
      vec2 uvW = p / ${f(MARBLE_TILE)};
      vec3 sien = textureGrad(uSiena, uvW, gx, gy).rgb, verd = textureGrad(uVerde, uvW, gx, gy).rgb;
      float cross_ = step(1.5, p.y) * step(p.y, 6.5);
      dx = mix(1e3, dx, cross_);
      float b = max(flBand(dz, 0.24, w), flBand(dx, 0.24, w));
      c = mix(c, mix(sien, verd, max(flBand(dz, 0.11, w), flBand(dx, 0.11, w))), b);
      brass = max(flBand(dz - 0.24, 0.01, w), flBand(dx - 0.24, 0.01, w)) * (1.0 - max(flBand(dz, 0.225, w), flBand(dx, 0.225, w)));
    }
    c = mix(c, vec3(0.83, 0.55, 0.22), brass);
    flMetal = brass;
    diffuseColor.rgb *= c;
  }`);
    t = swap(t, '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + flRough + 0.2 * flMetal, 0.06, 1.0);');
    t = swap(t, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = flMetal;');
    s.fragmentShader = t;
  });
}

// ---------------------------------------------------------------------------------------------
/** The hall's painted stones, worked out by the farm (core/farm). */
export const HALL_STONE = {
  'hall/cream': () => marblePixels({ seed: 3, a: 0xf6ecd8, b: 0xe9d7b7, vein: 0xc49a66, hair: 0x9c7a55, broad: 0.5, fine: 0.5, size: 1024 }),
  'hall/siena': () => marblePixels({ seed: 8, a: 0xd9bd8e, b: 0xc19a66, vein: 0x8c6340, hair: 0xefe0c0, broad: 0.5, fine: 0.45, size: 1024 }),
  'hall/verde': () => marblePixels({ seed: 21, a: 0x10201a, b: 0x20382e, vein: 0x4f7462, hair: 0xc8b583, broad: 0.55, fine: 0.62, size: 1024 }),
  'hall/ashlar': () => ashlarPixels(1024),
  'hall/limestone': () => limestonePixels(512),
};
let kit: HallKit | null = null;

/** The one set of hall materials (built on first use). */
export function hallKit(renderer: THREE.WebGLRenderer, brass: THREE.MeshStandardMaterial): HallKit {
  if (kit) return kit;
  primeHallEnv(renderer);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const sharp = <T extends THREE.Texture>(t: T): T => {
    t.anisotropy = aniso;
    return t;
  };
  const marble = (name: 'hall/cream' | 'hall/siena' | 'hall/verde' | 'hall/limestone', size: number): THREE.DataTexture => {
    const t = sharp(pixelTexture(size, true));
    farmedLater(name, HALL_STONE[name], (px) => fillPixels(t, px));
    return t;
  };
  const creamMap = marble('hall/cream', 1024), sienaMap = marble('hall/siena', 1024), verdeMap = marble('hall/verde', 1024), stoneMap = marble('hall/limestone', 512);
  const ashlarMap = sharp(pixelTexture(1024, true)), ashlarNormal = sharp(pixelTexture(1024, false));
  farmedLater('hall/ashlar', HALL_STONE['hall/ashlar'], (px) => { fillPixels(ashlarMap, px.map); fillPixels(ashlarNormal, px.normal); });
  const std = (name: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => tagHallEnv(new THREE.MeshStandardMaterial({ name, metalness: 0, ...p }));

  const ashlar = std('hallAshlar', { map: ashlarMap, normalMap: ashlarNormal, roughness: 0.74, envMapIntensity: 0.66 });
  corniceGlow(ashlar, 0.5);
  const carved = std('hallCarved', { map: stoneMap, roughness: 0.66, envMapIntensity: 0.66 });
  corniceGlow(carved, 0.5);
  const vault = std('hallVault', { map: stoneMap, roughness: 0.62, vertexColors: true, envMapIntensity: 0.66 });
  corniceGlow(vault, 0.8);
  const cream = std('hallCream', { map: creamMap, roughness: 0.2, envMapIntensity: 0.72 });
  polish(cream, 1.3);
  const siena = std('hallSiena', { map: sienaMap, roughness: 0.2, envMapIntensity: 0.72 });
  polish(siena, 1.3);
  const verde = std('hallVerde', { map: verdeMap, roughness: 0.13 });
  polish(verde, 1.3);
  const floor = std('hallFloor', { map: creamMap, roughness: FLOOR_POLISH.roughness });
  polish(floor, FLOOR_POLISH.f0 / 0.04);
  inlaidFloor(floor, sienaMap, verdeMap);
  const gilt = std('hallGilt', { color: 0xf2cf88, metalness: 1, roughness: 0.38, roughnessMap: brass.roughnessMap, envMapIntensity: 1.25, side: THREE.DoubleSide });
  corniceGlow(gilt, 0.3);
  const bronze = std('hallBronze', { color: 0x9a8258, metalness: 1, roughness: 0.42, roughnessMap: brass.roughnessMap, envMapIntensity: 1.2 });
  const crystal = std('hallCrystal', { color: 0xfff0d8, metalness: 1, roughness: 0.06, envMapIntensity: 1.5, emissive: new THREE.Color(1.0, 0.66, 0.36), emissiveIntensity: 0.16, flatShading: true });
  const opal = new THREE.MeshStandardMaterial({ name: 'lampOpal', color: 0xf6ead2, roughness: 0.35, emissive: new THREE.Color(0xffc27a), emissiveIntensity: 1.9 });
  const bulb = new THREE.MeshStandardMaterial({ name: 'lampBulb', color: 0xfff0d0, roughness: 0.3, emissive: new THREE.Color(0xffb85c), emissiveIntensity: 5 });
  kit = { ashlar, carved, vault, cream, siena, verde, floor, gilt, bronze, crystal, opal, bulb };
  return kit;
}

export interface FrontageMarbles {
  dark: THREE.Material;
  darkTile: number;
  light: THREE.Material;
  lightTile: number;
}
/** Tile sizes of `frontageMarbles`. */
export const frontageTiles = (lib: MaterialLibrary): { darkTile: number; lightTile: number } => (hallVersion === 'grand' ? { darkTile: MARBLE_TILE, lightTile: MARBLE_TILE } : { darkTile: lib.tileSize('darkMarble'), lightTile: lib.tileSize('columnMarble') });
/** Marbles of the shopfronts and the hotel frontages, which stand in the hall: the hall's own when restored, the library's in the original. */
export function frontageMarbles(renderer: THREE.WebGLRenderer, lib: MaterialLibrary): FrontageMarbles {
  if (hallVersion === 'grand') {
    const { verde, cream } = hallKit(renderer, lib.get('brass'));
    return { dark: verde, light: cream, ...frontageTiles(lib) };
  }
  const dark = lib.get('darkMarble').clone();
  dark.roughness = 0.24;
  dark.envMapIntensity = 1.2;
  const light = lib.get('columnMarble').clone();
  if (light.normalScale) light.normalScale.set(0.1, 0.1);
  light.roughness = 0.38;
  return { dark, light, ...frontageTiles(lib) };
}
