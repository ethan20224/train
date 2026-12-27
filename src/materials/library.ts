import * as THREE from 'three';
import type { MaterialLibrary, MaterialName, PBRMaterial } from '../core/types';
import manifest from './textureManifest.json';
import { antiTile, darkenStone } from './antiTile';
import { MARBLE_WHITE, makeWhiteMarble } from './marbleWhite';
import { vertexGlow } from '../world/metro/glow';

/**
 * Named shared PBR materials. Downloaded sets (public/textures/<name>/{diff,nor,arm}.jpg, CC0 Poly Haven,
 * see public/textures/CREDITS.md) feed `map`, `normalMap` and the packed ARM texture
 * (R = ambient occlusion, G = roughness, B = metalness -> aoMap / roughnessMap / metalnessMap).
 *
 * Colour spaces: diffuse = sRGB, normal/ARM = linear (NoColorSpace). All RepeatWrapping,
 * anisotropy = min(8, GPU max). UVs are expected in "tiles": use `applyWorldUVs(geometry, tileSize(name))`.
 */

type TexturedName = keyof typeof manifest.textures;

interface Tuning {
  /** Multiplies the diffuse map (tints toward the palette; e.g. warm cream, near-black iron). */
  color?: number;
  /** Multiplier on the roughness read from ARM.G (material.roughness scales the map). */
  roughness?: number;
  /** 0 for dielectrics (ARM.B ignored), 1 to use ARM.B as-is. */
  metalness?: number;
  /** Normal map strength. */
  normalScale?: number;
  envMapIntensity?: number;
}

const TUNING: Record<TexturedName, Tuning> = {
  // Polished honey marble: low roughness so the golden-hour environment shows in the floor.
  floorMarble: { color: 0xffffff, roughness: 0.55, metalness: 0, normalScale: 0.6 },
  // Pale ashlar: tint warm cream so it sits in the honey/cream palette.
  wallStone: { color: 0xf3dfbf, roughness: 1.0, metalness: 0, normalScale: 1.0 },
  columnMarble: { color: 0xfff1da, roughness: 0.7, metalness: 0, normalScale: 0.35 },
  // Black marble with copper/gold veins; polished.
  darkMarble: { color: 0xffffff, roughness: 0.6, metalness: 0, normalScale: 0.4 },
  // Painted green-grey worn iron darkened to near black; paint is dielectric, wear comes from ARM.
  castIron: { color: 0x2a2a2a, roughness: 1.0, metalness: 1, normalScale: 0.8 },
  wood: { color: 0xffffff, roughness: 0.9, metalness: 0, normalScale: 0.6 },
  platformStone: { color: 0xffffff, roughness: 1.0, metalness: 0, normalScale: 1.0 },
  trackBallast: { color: 0xffffff, roughness: 1.0, metalness: 0, normalScale: 1.2 },
  sleeperWood: { color: 0xb8b0a6, roughness: 1.0, metalness: 0, normalScale: 1.0 },
  // Rusted steel darkened toward polished-dark rail; rust remains in the diffuse.
  railSteel: { color: 0x9a8f86, roughness: 0.9, metalness: 1, normalScale: 0.8 },
  // Raw stratified rock for the Meridian Deep void; metro/materials.ts clones and tints it.
  strata: { color: 0xffffff, roughness: 1.0, metalness: 0, normalScale: 1.2 },
  // Flagship (warm grand-hotel interior): honed (matte-ish), never polished.
  // The veneer scan is salmon-tan: tinted down to a deep, mid-dark walnut, with a quiet satin sheen.
  flagshipWalnut: { color: 0x86705b, roughness: 0.85, metalness: 0, normalScale: 0.5, envMapIntensity: 0.45 },
  flagshipTravertine: { color: 0xf8eedd, roughness: 0.9, metalness: 0, normalScale: 0.5 },
  flagshipPlaster: { color: 0xfff6ea, roughness: 1.0, metalness: 0, normalScale: 0.3 },
  flagshipBoucle: { color: 0xfff4e6, roughness: 1.0, metalness: 0, normalScale: 1.0 },
  // Metro Threshold polished limestone: marble_01 ARM.G averages 0.506, so 0.26 x map ~ 0.13 mean roughness for crisp bay reflections.
  metroStonePale: { color: 0xffffff, roughness: 0.26, metalness: 0, normalScale: 0.55, envMapIntensity: 1.15 },
  // Japanese maple bark: smoother and greyer than the source.
  groveBark: { color: 0xffffff, roughness: 1.0, metalness: 0, normalScale: 0.7 },
  // Pebbled full-grain hide; interior/materials.ts tints it cognac, espresso, oxblood and canvas.
  flagshipLeather: { color: 0xffffff, roughness: 0.8, metalness: 0, normalScale: 0.7 },
};

/** Materials that are another textured set with different tuning (share its textures and tile size). */
const ALIAS_TILE: Partial<Record<MaterialName, TexturedName>> = { metroStoneDark: 'metroStonePale', metroOakPale: 'wood' };

/** Tile size (meters) for the procedural materials (no manifest entry). */
const PROCEDURAL_TILE: Record<string, number> = {
  brass: 1.0,
  trainPaint: 1.0,
  trainGold: 1.0,
  glass: 1.0,
  metroSteelBrushed: 1.0,
  metroSteelSatin: 1.0,
  metroGlassBlack: 1.0,
  metroGlassClear: 1.0,
  metroWhitePaint: 1.0,
  metroEmit: 1.0,
  metroOpal: 1.0,
  metroMarbleWhite: MARBLE_WHITE.slabs * MARBLE_WHITE.slab,
};

/** Deterministic fbm value-noise canvas used as a subtle grunge roughness map for aged brass. */
function makeGrungeTexture(size: number, seed: number): THREE.CanvasTexture {
  const hash = (x: number, y: number): number => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, period: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = smooth(x - xi);
    const fy = smooth(y - yi);
    const w = (v: number) => ((v % period) + period) % period; // tileable
    const a = hash(w(xi), w(yi));
    const b = hash(w(xi + 1), w(yi));
    const c = hash(w(xi), w(yi + 1));
    const d = hash(w(xi + 1), w(yi + 1));
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for grunge texture');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      let amp = 0.5;
      let period = 4;
      for (let o = 0; o < 5; o++) {
        v += amp * noise((x / size) * period, (y / size) * period, period);
        amp *= 0.5;
        period *= 2;
      }
      // Map to a narrow roughness band (0.55..1.0 of the material scalar): worn but still clearly polished brass.
      const g = Math.round(255 * (0.55 + 0.45 * Math.min(1, Math.max(0, v * 1.15))));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Horizontal brushing for flat stainless faces: fine world-space lines (0.7 and 2 mm, drawn out along the face) that tilt the reflection
 * and vary the gloss. Each octave fades out once it is finer than a pixel, so it never shimmers at a distance.
 */
function brushSteel(mat: THREE.MeshStandardMaterial): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `float brHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) * 2.0 - 1.0; }
float brLine(float y, float x, float n, float len) {
  float v = y * n, w = fwidth(v), i = floor(v), k = fract(v);
  float a = brHash(vec2(i, floor(x / len + brHash(vec2(i, 3.0)))));
  float b = brHash(vec2(i + 1.0, floor(x / len + brHash(vec2(i + 1.0, 3.0)))));
  return mix(a, b, k * k * (3.0 - 2.0 * k)) * (1.0 - smoothstep(0.35, 1.1, w));
}
void main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 brW = ((vec4(-vViewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
    float brX = brW.x + brW.z;
    float br = 0.45 * brLine(brW.y, brX, 520.0, 0.35) + 0.55 * brLine(brW.y, brX, 1400.0, 0.15);
    float brV = 1.0 - abs(dot(normal, viewMatrix[1].xyz));
    normal = normalize(normal + viewMatrix[1].xyz * (br * 0.05 * brV));
    roughnessFactor = clamp(roughnessFactor + br * 0.08, 0.05, 1.0);
    diffuseColor.rgb *= 1.0 + br * 0.08 * brV;
  }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|brushSteel`;
}

/** Real-world size of one texture repeat (see MaterialLibrary.tileSize). */
export function tileSize(name: MaterialName): number {
  const e = (manifest.textures as Record<string, { metersPerTile: number }>)[ALIAS_TILE[name] ?? name];
  return e ? e.metersPerTile : PROCEDURAL_TILE[name] ?? 1;
}

/**
 * THREE.TextureLoader, but the JPEG is decoded beside the main thread (createImageBitmap) instead of in the middle of the first draw that needs
 * it. The bitmap is already the right way up: WebGL ignores `flipY` for bitmaps.
 */
function loadPicture(url: string, done: (t: THREE.Texture) => void, failed: (e: unknown) => void): THREE.Texture {
  const tex = new THREE.Texture(), manager = THREE.DefaultLoadingManager;
  manager.itemStart(url);
  fetch(url)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
    .then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((image) => { tex.image = image; tex.needsUpdate = true; done(tex); })
    .catch((e: unknown) => { manager.itemError(url); failed(e); })
    .finally(() => manager.itemEnd(url));
  return tex;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const materials = new Map<MaterialName, PBRMaterial>();
  const pending: Promise<unknown>[] = [];
  const loaded: THREE.Texture[] = [];

  const loadTexture = (url: string, srgb: boolean): THREE.Texture => {
    let resolveLoaded!: () => void;
    let rejectLoaded!: (e: unknown) => void;
    pending.push(
      new Promise<void>((res, rej) => {
        resolveLoaded = res;
        rejectLoaded = rej;
      }),
    );
    const tex = loadPicture(
      url,
      (t) => {
        loaded.push(t);
        resolveLoaded();
      },
      (e) => rejectLoaded(new Error(`Failed to load texture ${url}: ${String(e)}`)),
    );
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    return tex;
  };

  const makeTextured = (name: TexturedName): THREE.MeshStandardMaterial => {
    const t = TUNING[name];
    const base = `${import.meta.env.BASE_URL}textures/${name}`;
    const arm = loadTexture(`${base}/arm.jpg`, false);
    const m = new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(t.color ?? 0xffffff),
      map: loadTexture(`${base}/diff.jpg`, true),
      normalMap: loadTexture(`${base}/nor.jpg`, false),
      normalScale: new THREE.Vector2(t.normalScale ?? 1, t.normalScale ?? 1),
      aoMap: arm,
      roughnessMap: arm,
      roughness: t.roughness ?? 1,
      metalness: t.metalness ?? 0,
      envMapIntensity: t.envMapIntensity ?? 1,
    });
    if ((t.metalness ?? 0) > 0) m.metalnessMap = arm;
    return m;
  };

  for (const name of Object.keys(manifest.textures) as TexturedName[]) materials.set(name, makeTextured(name));

  // --- procedural materials -------------------------------------------------
  const grunge = makeGrungeTexture(256, 7);
  materials.set(
    'brass',
    new THREE.MeshStandardMaterial({
      name: 'brass',
      color: 0xc4953f, // aged brass: warm, slightly desaturated gold
      metalness: 1,
      roughness: 0.42,
      roughnessMap: grunge,
    }),
  );
  materials.set(
    'trainPaint',
    new THREE.MeshPhysicalMaterial({
      name: 'trainPaint',
      color: 0x0a0a0c,
      metalness: 0.15,
      roughness: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
  );
  materials.set(
    'trainGold',
    new THREE.MeshStandardMaterial({
      name: 'trainGold',
      color: 0xd9a93a,
      metalness: 1,
      roughness: 0.24,
    }),
  );
  // Glass: transmission is too expensive; a faint tinted transparent surface that reads mostly through
  // environment reflections. Does not write depth (so AO / beams behind it stay correct).
  materials.set(
    'glass',
    new THREE.MeshPhysicalMaterial({
      name: 'glass',
      color: 0xdfeaea,
      metalness: 0,
      roughness: 0.04,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      envMapIntensity: 1.6,
      ior: 1.5,
      specularIntensity: 1,
    }),
  );

  // --- metro kit (Threshold v2; preview shaders in scripts/blender/metro_kit.py) -------------------
  // metroStoneDark: the pale limestone maps, desaturated and tinted to warm charcoal (~#2a2826 mid-grain, polished Belgian blue
  // stone / dark honed limestone). ARM.G mean 0.506 x 0.435 = ~0.22 roughness. Clone first so it shares textures but not the pale tint.
  const stonePale = materials.get('metroStonePale') as THREE.MeshStandardMaterial;
  const stoneDark = stonePale.clone();
  stoneDark.name = 'metroStoneDark';
  stoneDark.roughness = 0.435;
  stoneDark.envMapIntensity = 0.85;
  darkenStone(stoneDark, new THREE.Color(0x2a2826));
  antiTile(stoneDark);
  materials.set('metroStoneDark', stoneDark);
  // metroOakPale: the `wood` maps desaturated and tinted to pale European oak (~#c9a77c mid-grain, fine straight grain), matte-satin.
  // wood diffuse mean linear luminance 0.203; ARM.G mean 0.628 x 0.64 = ~0.40 roughness. Clone first so `wood` keeps its mahogany.
  const woodBase = materials.get('wood') as THREE.MeshStandardMaterial;
  const oakPale = woodBase.clone();
  oakPale.name = 'metroOakPale';
  oakPale.roughness = 0.64;
  darkenStone(oakPale, new THREE.Color(0xc9a77c), 0.203, 0.05);
  materials.set('metroOakPale', oakPale);
  // metroStonePale: neutralise toward warm cream with ACES headroom so the rib-wall wash reads brightly near the wall and falls off cleanly.
  darkenStone(stonePale, new THREE.Color(0.54, 0.515, 0.47), 0.46, 0.28);
  antiTile(stonePale);
  // metroMarbleWhite: polished white marble with soft grey veins. Held under full white, so the veins survive next to the glowing rib wall.
  const marble = makeWhiteMarble();
  marble.anisotropy = anisotropy;
  const marbleWhite = new THREE.MeshStandardMaterial({ name: 'metroMarbleWhite', map: marble, color: new THREE.Color(0.7, 0.692, 0.672), metalness: 0, roughness: 0.15, envMapIntensity: 1.1 });
  antiTile(marbleWhite, 0.1, 0.3);
  materials.set('metroMarbleWhite', marbleWhite);
  materials.set(
    'metroSteelBrushed',
    new THREE.MeshStandardMaterial({ name: 'metroSteelBrushed', color: 0xadb5be, metalness: 1, roughness: 0.16, envMapIntensity: 1.12 }),
  );
  materials.get('metroSteelBrushed')!.userData.brushStretch = 1; // read by tagThresholdEnv (lighting/looks.ts)
  brushSteel(materials.get('metroSteelBrushed') as THREE.MeshStandardMaterial);
  materials.set(
    'metroSteelSatin',
    new THREE.MeshStandardMaterial({ name: 'metroSteelSatin', color: 0xb8c0c9, metalness: 1, roughness: 0.12, envMapIntensity: 1.35 }),
  );
  materials.get('metroSteelSatin')!.userData.brushStretch = 0.6;
  // Black glass is opaque: it reads purely through reflections.
  materials.set(
    'metroGlassBlack',
    new THREE.MeshPhysicalMaterial({ name: 'metroGlassBlack', color: 0x050506, metalness: 0, roughness: 0.04, ior: 1.5, envMapIntensity: 1.6 }),
  );
  materials.set(
    'metroGlassClear',
    new THREE.MeshPhysicalMaterial({
      name: 'metroGlassClear',
      color: 0xe8edea,
      metalness: 0,
      roughness: 0.03,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      envMapIntensity: 1.9,
      ior: 1.45,
    }),
  );
  materials.set(
    'metroWhitePaint',
    new THREE.MeshStandardMaterial({ name: 'metroWhitePaint', color: 0xd0cbc2, metalness: 0, roughness: 0.48, envMapIntensity: 0.85 }),
  );
  // Emitter: vertex/instance colour above 1.2 is an unlit HDR emitter (vertexGlow); below that it is plain white-ish paint.
  const emit = new THREE.MeshStandardMaterial({ name: 'metroEmit', color: 0xffffff, metalness: 0, roughness: 0.6 });
  vertexGlow(emit);
  materials.set('metroEmit', emit);
  // Opal panel: warm-white (~3900 K linear, reads ~3400 K on screen after ACES); low diffuse keeps the vertical glow gradient crisp.
  materials.set(
    'metroOpal',
    new THREE.MeshStandardMaterial({
      name: 'metroOpal',
      color: 0x2f261e,
      emissive: new THREE.Color(1.0, 0.72, 0.47),
      emissiveIntensity: 1.6,
      metalness: 0,
      roughness: 0.55,
    }),
  );

  const get = (name: MaterialName): PBRMaterial => {
    const m = materials.get(name);
    if (!m) throw new Error(`Unknown material "${name}"`);
    return m;
  };

  return {
    get,
    tileSize,
    applyWorldUVs: applyWorldUVs,
    ready: Promise.all(pending).then(() => undefined),
    estimatedTextureMB: () => {
      let bytes = 0;
      for (const t of loaded) {
        const img = t.image as { width?: number; height?: number } | null;
        if (img?.width && img.height) bytes += img.width * img.height * 4 * (4 / 3);
      }
      return bytes / (1024 * 1024);
    },
  };
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _d = new THREE.Vector3();

/**
 * World-scale box projection by face normal. See MaterialLibrary.applyWorldUVs.
 * Projection per triangle: |n.y| dominant -> (x, z); |n.x| dominant -> (z, y); else (x, y).
 */
export function applyWorldUVs(
  geometry: THREE.BufferGeometry,
  metersPerTile: number,
  matrix?: THREE.Matrix4,
): THREE.BufferGeometry {
  if (!(metersPerTile > 0)) throw new Error('applyWorldUVs: metersPerTile must be > 0');
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geo.getAttribute('position');
  if (!pos) throw new Error('applyWorldUVs: geometry has no position attribute');
  const uvAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  const inv = 1 / metersPerTile;

  for (let i = 0; i + 2 < pos.count; i += 3) {
    _a.fromBufferAttribute(pos, i);
    _b.fromBufferAttribute(pos, i + 1);
    _c.fromBufferAttribute(pos, i + 2);
    if (matrix) {
      _a.applyMatrix4(matrix);
      _b.applyMatrix4(matrix);
      _c.applyMatrix4(matrix);
    }
    _n.subVectors(_c, _b).cross(_d.subVectors(_b, _a)); // face normal (unnormalised; only the dominant axis matters)
    const ax = Math.abs(_n.x);
    const ay = Math.abs(_n.y);
    const az = Math.abs(_n.z);
    const set = (idx: number, p: THREE.Vector3): void => {
      if (ay >= ax && ay >= az) uvAttr.setXY(idx, p.x * inv, p.z * inv);
      else if (ax >= az) uvAttr.setXY(idx, p.z * inv, p.y * inv);
      else uvAttr.setXY(idx, p.x * inv, p.y * inv);
    };
    set(i, _a);
    set(i + 1, _b);
    set(i + 2, _c);
  }
  geo.setAttribute('uv', uvAttr);
  return geo;
}
