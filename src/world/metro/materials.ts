import * as THREE from 'three';
import { farmedLater } from '../../core/farm';
import { fillPixels, pixelTexture } from '../../core/farm/pixels';
import type { MaterialLibrary } from '../../core/types';
import { VOID_DETAIL } from '../../layoutMetro';
import { hallVersion } from '../../core/hallVersion';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { antiTile } from '../../materials/antiTile';
import { installSensingHalo } from './halo';

/**
 * Meridian Deep material kit (spec §4, Monolith & Machine). Upstairs = Beaux-Arts carved stone, bronze, brass;
 * from the polished band down = honed limestone, white onyx, limestone floors, brushed stainless, champagne aluminium,
 * ultra-clear glass. One shared instance per material.
 *
 * Two sets: the void-side set (returned fields) ignores every DirectionalLight (`excludeDirectionalLight`: the void
 * never receives either sun), and `deep` is a separate set of instances for Phase 3 that DOES receive the deep sun.
 * Both sets share textures; each set has its own emissive instances.
 * Each call creates new canvas textures: call it once and share the result.
 * Consumers register `deepList` in `metro.userData.deepMaterials`.
 *
 * UVs: none of these assume a mesh UV layout. Use `lib.applyWorldUVs(geometry, kit.metersPerTile.<name>)` on flat
 * geometry so one texture repeat covers `metersPerTile` metres.
 */

export interface MetroMaterialSet {
  /** Beaux-Arts foundations: wallStone, warmer and darker than the hall. */
  carvedStone: THREE.MeshStandardMaterial;
  /** Raw stratified rock (Poly Haven dark_rock_02), tinted cool grey-brown. */
  strata: THREE.MeshStandardMaterial;
  /** Pale, almost white, matte (roughness 0.55). Joint grid comes from geometry. */
  honedLimestone: THREE.MeshStandardMaterial;
  /** White onyx, backlit: emissive vein texture scaled by `emissiveIntensity`. */
  onyx: THREE.MeshStandardMaterial;
  /** Brushed stainless: stretched-noise roughness map. */
  stainless: THREE.MeshStandardMaterial;
  /** Anodised aluminium, warm champagne. */
  champagne: THREE.MeshStandardMaterial;
  /** Ultra-clear balustrade glass with a faint green edge. Render after opaque (renderOrder in userData). */
  glass: THREE.MeshPhysicalMaterial;
  /** Dark Beaux-Arts bronze (hall side). */
  bronze: THREE.MeshStandardMaterial;
  /** Library brass. */
  brass: THREE.MeshStandardMaterial;
  /** Architectural white-painted structural steel (Meridian bridge box girder, deep structure). */
  whiteSteel: THREE.MeshStandardMaterial;
  /** HDR light strips: 3500 K warm strip (skirts/interiors), 3200 K cove strip (deck soffits, Ruling 28), 4000 K cool ring. */
  emissive: { warmStrip: THREE.MeshBasicMaterial; coveStrip: THREE.MeshBasicMaterial; coolRing: THREE.MeshBasicMaterial };
}

export type MetroMaterialName = Exclude<keyof MetroMaterialSet, 'emissive'>;

export interface MetroMaterials extends MetroMaterialSet {
  /** Separate instances for the deep world (receive the deep sun); shared textures. */
  deep: MetroMaterialSet;
  /** Deep-world floor stone: the library's pale limestone and warm charcoal (anti-tiling and tint hooks kept), lit by the deep sun, with the sensing halo. */
  deepStone: {
    pale: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial;
    /** Crossing garden: the same warm limestone in 1.8 m slabs (UVs at GARDEN_TILE), rougher honed. */
    garden: THREE.MeshStandardMaterial;
    /** Meridian deck: pale fine-grain terrazzo (UVs at TERRAZZO.cell) with thin brass strips on a 1.2 m grid. */
    terrazzo: THREE.MeshStandardMaterial;
  };
  /** Every deep-side material (flat), ready for `metro.userData.deepMaterials`. */
  deepList: THREE.Material[];
  /** Real-world size of one texture repeat, per material (pass to `applyWorldUVs`). */
  metersPerTile: Record<MetroMaterialName, number>;
  /** Estimated GPU memory of the procedural canvas textures created here (MB, with mipmaps). */
  proceduralTextureMB: number;
}

const METERS_PER_TILE: Record<MetroMaterialName, number> = {
  carvedStone: 6.0, strata: 2.0, honedLimestone: 6.0, onyx: 2.0,
  stainless: 1.0, champagne: 1.0, glass: 1.0, bronze: 1.0, brass: 1.0, whiteSteel: 2.0,
};

// --- procedural canvases ------------------------------------------------------------------------------------------

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  return [c, g];
}

function finish(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** RGBA texels, first row on top, of the three square maps below. */
type Pixels = Uint8ClampedArray<ArrayBuffer>;
const STONE_PX = 512;

/** Tileable value noise on an integer lattice with period (px, py) cells. */
function periodicNoise(seed: number) {
  const hash = (x: number, y: number): number => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const sm = (t: number): number => t * t * (3 - 2 * t);
  return (x: number, y: number, px: number, py: number): number => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = sm(x - xi), fy = sm(y - yi);
    const w = (v: number, p: number): number => ((v % p) + p) % p;
    const a = hash(w(xi, px), w(yi, py)), b = hash(w(xi + 1, px), w(yi, py));
    const c = hash(w(xi, px), w(yi + 1, py)), d = hash(w(xi + 1, px), w(yi + 1, py));
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/** Warm-white vein network on a dim warm base; used as both `emissiveMap` and `map` of the onyx. */
function onyxPixels(): Pixels {
  const S = STONE_PX, img = { data: new Uint8ClampedArray(S * S * 4) };
  const n = periodicNoise(11), warp = periodicNoise(23);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      // domain-warped ridged noise: thin bright veins where the warped field crosses 0.5
      const wx = (warp(u * 4, v * 4, 4, 4) - 0.5) * 1.6, wy = (warp(u * 4 + 7, v * 4 + 3, 4, 4) - 0.5) * 1.6;
      let ridge = 0, amp = 0.55, p = 3;
      for (let o = 0; o < 4; o++) {
        const r = 1 - Math.abs(2 * n((u + wx * 0.25) * p, (v + wy * 0.25) * p, p, p) - 1);
        ridge += amp * Math.pow(r, 6);
        amp *= 0.55;
        p *= 2;
      }
      const cloud = n(u * 3, v * 3, 3, 3);
      const k = Math.min(1, 0.32 + 0.3 * cloud + 1.1 * ridge);
      const i = (y * S + x) * 4;
      img.data[i] = Math.round(255 * k);
      img.data[i + 1] = Math.round(255 * k * 0.93);
      img.data[i + 2] = Math.round(255 * k * 0.8);
      img.data[i + 3] = 255;
    }
  }
  return img.data;
}

/** Brushed-metal roughness map (G channel): fine streaks stretched along U. */
function brushedPixels(): Pixels {
  const S = STONE_PX, img = { data: new Uint8ClampedArray(S * S * 4) };
  const n = periodicNoise(41);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      // very low frequency along u (long streaks), very high along v (fine lines), plus a faint broad mottle
      const streak = 0.6 * n(u * 3, v * 256, 3, 256) + 0.4 * n(u * 8, v * 96, 8, 96);
      const mottle = n(u * 4, v * 4, 4, 4);
      const rough = 0.28 + 0.26 * streak + 0.08 * mottle; // 0.28..0.62
      const i = (y * S + x) * 4;
      const b = Math.round(255 * rough);
      img.data[i] = b; img.data[i + 1] = b; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  return img.data;
}

/**
 * Honed pale architectural limestone for the 2035 cavern (zero painted ashlar/brick lines — all joints come from
 * geometry). Subtle warm-neutral mineral clouding, faint sedimentary strata, and fine calcareous pore grain so it
 * reads as cut stone up close and monumental calm planes at range.
 */
function honedPixels(): { map: Pixels; rough: Pixels; normal: Pixels } {
  const S = STONE_PX, blank = (): { data: Pixels } => ({ data: new Uint8ClampedArray(S * S * 4) }), imgA = blank(), imgR = blank(), imgN = blank();
  const n1 = periodicNoise(61), n2 = periodicNoise(73), n3 = periodicNoise(89);
  const height = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      // Broad soft mineral clouding + very faint horizontal sedimentary bedding
      const broad = 0.55 * n1(u * 4, v * 4, 4, 4) + 0.30 * n2(u * 8, v * 12, 8, 12) + 0.15 * n1(u * 16, v * 24, 16, 24);
      const bed = n2(u * 3, v * 18, 3, 18);
      // Fine calcareous mineral grain + sparse micro-pores
      const grain = n3(u * 64, v * 64, 64, 64) * 0.65 + n1(u * 128, v * 128, 128, 128) * 0.35;
      const poreRaw = n2(u * 96, v * 96, 96, 96);
      const pore = poreRaw > 0.86 ? (poreRaw - 0.86) / 0.14 : 0;

      const h = broad * 0.45 + bed * 0.2 + grain * 0.35 - pore * 0.55;
      height[y * S + x] = h;

      // Pale honed limestone albedo (warm-neutral off-white, tight low contrast so walls read calm)
      const lum = 0.89 + (broad - 0.5) * 0.065 + (bed - 0.5) * 0.03 + (grain - 0.5) * 0.035 - pore * 0.05;
      const r = Math.min(1, Math.max(0, lum * 1.005));
      const g = Math.min(1, Math.max(0, lum * 0.992));
      const b = Math.min(1, Math.max(0, lum * 0.968));
      const idx = (y * S + x) * 4;
      imgA.data[idx] = Math.round(r * 255);
      imgA.data[idx + 1] = Math.round(g * 255);
      imgA.data[idx + 2] = Math.round(b * 255);
      imgA.data[idx + 3] = 255;

      // Matte mineral roughness (0.50 .. 0.66)
      const rough = Math.min(1, Math.max(0, 0.54 + (0.5 - broad) * 0.08 + (grain - 0.5) * 0.08 + pore * 0.12));
      const rb = Math.round(rough * 255);
      imgR.data[idx] = rb; imgR.data[idx + 1] = rb; imgR.data[idx + 2] = rb; imgR.data[idx + 3] = 255;
    }
  }
  // Subtle micro-grain normal map from finite differences on `height`
  const strength = 1.6;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S, yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S, xp = (x + 1) % S;
      const dx = (height[y * S + xp]! - height[y * S + xm]!) * strength;
      const dy = (height[yp * S + x]! - height[ym * S + x]!) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * S + x) * 4;
      imgN.data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      imgN.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      imgN.data[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      imgN.data[idx + 3] = 255;
    }
  }
  return { map: imgA.data, rough: imgR.data, normal: imgN.data };
}
/** The painted stones and metal for the farm (core/farm). */
export const KIT_PIXELS = { 'stone/onyx': onyxPixels, 'stone/brushed': brushedPixels, 'stone/honed': honedPixels };

/** Meridian deck terrazzo: one texture repeat is one grid cell; brass strips `strip` wide on the cell lines (world x = originX, z = originZ + k cells). */
export const TERRAZZO = { cell: 1.2, strip: 0.01, originX: 0.6, originZ: 74 } as const;
/** World size of one limestone repeat on the Crossing floor: its ~1.2 m slabs at 3.7 m become ~1.8 m ones. */
export const GARDEN_TILE = 5.55;

/** Pale terrazzo: 1 to 5 mm marble chips in ivory, honey and soft grey, close in tone to the cream binder. No dark speckle. Tileable. */
function makeTerrazzo(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const S = 1024, [c, g] = makeCanvas(S, S);
  g.fillStyle = 'rgb(222,214,199)';
  g.fillRect(0, 0, S, S);
  let s = 90210;
  const rnd = (): number => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const tones = [[246, 241, 230], [238, 231, 216], [208, 194, 170], [193, 172, 141], [200, 196, 188], [182, 175, 164], [228, 209, 178]] as const;
  for (let k = 0; k < 17000; k++) {
    const [r0, g0, b0] = tones[Math.floor(rnd() * tones.length)]!, j = (rnd() - 0.5) * 8;
    const x = rnd() * S, y = rnd() * S, r = 0.7 + 2.6 * rnd() ** 2.4, n = 5 + Math.floor(rnd() * 3), a0 = rnd() * Math.PI * 2, q = 0.6 + rnd() * 0.4;
    g.fillStyle = `rgb(${r0 + j},${g0 + j},${b0 + j})`;
    for (const dx of x < 4 ? [0, S] : x > S - 4 ? [0, -S] : [0]) for (const dy of y < 4 ? [0, S] : y > S - 4 ? [0, -S] : [0]) {
      g.beginPath();
      for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2, rr = r * (0.75 + 0.35 * ((i * 7 + k) % 3) / 2); g.lineTo(x + dx + Math.cos(a) * rr, y + dy + Math.sin(a) * rr * q); }
      g.fill();
    }
  }
  return finish(c, renderer, true);
}

/** Brass divider strips drawn in the shader: their coverage of each pixel is exact, so the thin lines thin out with distance instead of crawling. */
function installBrassGrid(mat: THREE.MeshStandardMaterial): void {
  const T = TERRAZZO, f = (n: number): string => n.toFixed(5);
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGridP;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n  vGridP = ((modelMatrix * vec4(transformed, 1.0)).xz - vec2(${f(T.originX)}, ${f(T.originZ)})) / ${f(T.cell)};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGridP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  vec2 tgW = max(fwidth(vGridP), vec2(1e-5));
  vec2 tgD = abs(fract(vGridP + 0.5) - 0.5);
  vec2 tgC = clamp((tgD + 0.5 * tgW), 0.0, ${f(T.strip / T.cell / 2)}) - clamp((tgD - 0.5 * tgW), -${f(T.strip / T.cell / 2)}, ${f(T.strip / T.cell / 2)});
  vec2 tgL = clamp(tgC / tgW, 0.0, 1.0);
  float tgBrass = max(tgL.x, tgL.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.31, 0.105), tgBrass);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.34, tgBrass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, 0.9, tgBrass);');
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|brassGrid`;
}

// --- light colour ------------------------------------------------------------------------------------------------

/** Linear-sRGB-ish colour of a blackbody (Tanner Helland fit), normalised so the brightest channel is `peak`. */
export function hdrFromKelvin(kelvin: number, peak: number): THREE.Color {
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const gg = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const cl = (v: number): number => Math.min(255, Math.max(0, v)) / 255;
  const c = new THREE.Color().setRGB(cl(r), cl(gg), cl(b), THREE.SRGBColorSpace);
  const m = Math.max(c.r, c.g, c.b);
  return c.multiplyScalar(peak / m);
}

// --- glass -------------------------------------------------------------------------------------------------------

/** Faint green, slightly more opaque at grazing angles (the glass edge). */
function glassEdge(m: THREE.MeshPhysicalMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float edgeF = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0);
       outgoingLight = mix(outgoingLight, vec3(0.30, 0.62, 0.50), edgeF * 0.45);
       diffuseColor.a = mix(diffuseColor.a, 0.6, edgeF);
       #include <opaque_fragment>`,
    );
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|glassEdge`;
}

// --- kit ---------------------------------------------------------------------------------------------------------

export function createMetroMaterials(renderer: THREE.WebGLRenderer, lib: MaterialLibrary): MetroMaterials {
  const tex = (srgb: boolean): THREE.DataTexture => { const t = pixelTexture(STONE_PX, srgb); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
  const veins = tex(true), brushed = tex(false), honedMaps = { map: tex(true), roughnessMap: tex(false), normalMap: tex(false) };
  farmedLater('stone/onyx', onyxPixels, (px) => fillPixels(veins, px));
  farmedLater('stone/brushed', brushedPixels, (px) => fillPixels(brushed, px));
  farmedLater('stone/honed', honedPixels, (px) => { fillPixels(honedMaps.map, px.map); fillPixels(honedMaps.roughnessMap, px.rough); fillPixels(honedMaps.normalMap, px.normal); });
  const mip = 4 / 3 / (1024 * 1024);
  const proceduralTextureMB = 512 * 512 * 4 * 5 * mip;

  const emissive = {
    warmStrip: new THREE.MeshBasicMaterial({ name: 'metroWarmStrip', color: hdrFromKelvin(3500, 3.0) }),
    coveStrip: new THREE.MeshBasicMaterial({ name: 'metroCoveStrip', color: hdrFromKelvin(VOID_DETAIL.lightK.cove, 3.0) }),
    coolRing: new THREE.MeshBasicMaterial({ name: 'metroCoolRing', color: hdrFromKelvin(4000, 3.2) }),
  };

  const build = (): MetroMaterialSet => {
    const stoneBase = lib.get('wallStone') as THREE.MeshStandardMaterial;
    const carvedStone = stoneBase.clone();
    carvedStone.name = 'metroCarvedStone';
    carvedStone.color.set(0xc9ae86); // warmer, darker than the hall's 0xf3dfbf

    const strata = (lib.get('strata') as THREE.MeshStandardMaterial).clone();
    strata.name = 'metroStrata';
    // dark_rock_02 is near-black: lift albedo above 1.0 (linear) with a cool grey-brown cast
    strata.color.setRGB(2.3, 2.2, 2.1);

    // Procedural honed mineral maps (no 1910 running-bond mortar lines, which read as bathroom tile in the void's polished era
    // and the Threshold drum), warm like the cavern stone (cloud forest ruling 2026-11-23).
    const honedLimestone = new THREE.MeshStandardMaterial({
      name: 'metroHonedLimestone', color: 0xe9dcc6, map: honedMaps.map, roughnessMap: honedMaps.roughnessMap,
      normalMap: honedMaps.normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 1.0, metalness: 0,
    });

    const onyx = new THREE.MeshStandardMaterial({
      name: 'metroOnyx', color: 0xf2ece0, map: veins, roughness: 0.22, metalness: 0,
      emissive: 0xffffff, emissiveMap: veins, emissiveIntensity: 1.2,
    });

    const stainless = new THREE.MeshStandardMaterial({
      name: 'metroStainless', color: 0xcdd2d5, metalness: 1, roughness: 1, roughnessMap: brushed,
    });

    const champagne = new THREE.MeshStandardMaterial({ name: 'metroChampagne', color: 0xcdbb98, metalness: 1, roughness: 0.3 });

    const glass = new THREE.MeshPhysicalMaterial({
      name: 'metroGlass', color: 0xe4f2ee, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.1,
      depthWrite: false, envMapIntensity: 1.6, ior: 1.5, specularIntensity: 1,
    });
    glass.userData.renderOrder = 2; // draw after opaque and after other transparents: assign to meshes using it
    glassEdge(glass);

    const bronze = new THREE.MeshStandardMaterial({ name: 'metroBronze', color: 0x4d3722, metalness: 0.9, roughness: 0.42 });

    const brass = (lib.get('brass') as THREE.MeshStandardMaterial).clone();
    brass.name = 'metroBrass';

    const whiteSteel = new THREE.MeshStandardMaterial({
      name: 'metroWhiteSteel', color: 0xf2f1ec, roughness: 0.45, metalness: 0,
    });

    return { carvedStone, strata, honedLimestone, onyx, stainless, champagne, glass, bronze, brass, whiteSteel, emissive };
  };

  const lit = (s: MetroMaterialSet): THREE.Material[] => [
    s.carvedStone, s.strata, s.honedLimestone, s.onyx, s.stainless, s.champagne, s.glass, s.bronze, s.brass, s.whiteSteel,
  ];

  const voidSet = build();
  for (const m of lit(voidSet)) excludeDirectionalLight(m);
  const deepSet = build();
  // Deep cavern honed limestone uses the clean procedural mineral maps (no 1910 running-bond ashlar mortar lines).
  deepSet.honedLimestone = new THREE.MeshStandardMaterial({
    name: 'metroDeepHonedLimestone',
    // Warm honed travertine-limestone (cloud forest ruling 2026-11-23): the near-white read as sterile bathroom tile.
    color: 0xe9dcc6,
    map: honedMaps.map,
    roughnessMap: honedMaps.roughnessMap,
    normalMap: honedMaps.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 1.0,
    metalness: 0,
  });
  for (const m of lit(deepSet)) m.name = m.name.replace('metro', 'metroDeep');
  deepSet.honedLimestone.name = 'metroDeepHonedLimestone';
  // Subtle warm 3200 K sensing halo on deep honed limestone & the deep floor stone only (P3-9).
  installSensingHalo(deepSet.honedLimestone);
  // Material.clone drops the library's shader hooks (antiTile, darkenStone): carry them over, then add the halo.
  const floorStone = (name: 'metroStonePale' | 'metroStoneDark', out: string, tone: readonly [number, number, number], env: number): THREE.MeshStandardMaterial => {
    const src = lib.get(name) as THREE.MeshStandardMaterial;
    const m = src.clone();
    m.name = out;
    m.onBeforeCompile = src.onBeforeCompile;
    m.customProgramCacheKey = src.customProgramCacheKey;
    m.color.setRGB(tone[0], tone[1], tone[2]);
    m.envMapIntensity = env;
    installSensingHalo(m);
    return m;
  };
  // Under the 7.0 deep sun the Threshold's tone would glare and lift the whole cavern's bounce light: hold the limestone down here,
  // and keep it warm: the shade is lit by blue sky.
  // In the overgrown Living Cavern the floors are honey and earth too, not white.
  const living = hallVersion === 'grand', honed = living ? [0.45, 0.365, 0.265] as const : [0.6, 0.53, 0.44] as const;
  const stone = {
    pale: floorStone('metroStonePale', 'metroDeepStonePale', honed, 1.25),
    dark: floorStone('metroStoneDark', 'metroDeepStoneDark', [3.7, 3.2, 2.6], 0.8),
  };
  const garden = floorStone('metroStonePale', 'metroDeepStoneGarden', honed, 0.95);
  garden.roughness = 0.86; // x ARM.G 0.506 = 0.44: honed, a broad soft sheen instead of the polish
  garden.normalScale.setScalar(0.85);
  const terrazzo = new THREE.MeshStandardMaterial({ name: 'metroDeepTerrazzo', map: makeTerrazzo(renderer), color: living ? new THREE.Color(0.285, 0.238, 0.178) : new THREE.Color(0.42, 0.388, 0.345), roughness: 0.24, metalness: 0, envMapIntensity: 1.05 });
  antiTile(terrazzo, 0.16, 0.3);
  installBrassGrid(terrazzo);
  installSensingHalo(terrazzo);
  const deepStone = { ...stone, garden, terrazzo };
  voidSet.emissive = emissive;
  // separate instances: deep materials are mutated per depth look, the void ones must not be touched
  deepSet.emissive = {
    warmStrip: emissive.warmStrip.clone(),
    coveStrip: emissive.coveStrip.clone(),
    coolRing: emissive.coolRing.clone(),
  };
  deepSet.emissive.warmStrip.name = 'metroDeepWarmStrip';
  deepSet.emissive.coveStrip.name = 'metroDeepCoveStrip';
  deepSet.emissive.coolRing.name = 'metroDeepCoolRing';

  return {
    ...voidSet,
    deep: deepSet,
    deepStone,
    deepList: [...lit(deepSet), deepStone.pale, deepStone.dark, deepStone.garden, deepStone.terrazzo, deepSet.emissive.warmStrip, deepSet.emissive.coveStrip, deepSet.emissive.coolRing],
    metersPerTile: METERS_PER_TILE,
    proceduralTextureMB,
  };
}
