import * as THREE from 'three';
import { envsKept, keptEnv, noteEnv } from '../../lighting/envStore';
import type { MaterialLibrary } from '../../core/types';

/**
 * The Flagship's exterior palette (spec §6.1): "superyacht meets luxury watch". Deep bronze lacquered skin with a fine
 * brushed grain running nose-to-tail, champagne frames and joint plates, polished brass reveal lines, warm walnut glass,
 * a darker bronze skirt and black gaskets. All metals reflect one environment captured on the platform beside the docked
 * train (captureFlagshipEnv), so the skin shows the shed's ironwork and the golden sky rather than the hall.
 *
 * UV convention for every Flagship exterior surface: u runs along the train (+z, metres / BRUSH_TILE), v around the
 * section. The brushing normal and the anisotropy direction both follow u.
 */
export interface FlagshipExteriorMaterials {
  /** Main skin: deep bronze, lacquered (clearcoat), brushed along +z. */
  bronze: THREE.MeshPhysicalMaterial;
  /** Lighter warm metal: joint cover plates, frames, mullions, Dome ribs. */
  champagne: THREE.MeshPhysicalMaterial;
  /** Polished brass pinstripes. */
  brass: THREE.MeshPhysicalMaterial;
  /** Warm walnut-tinted flush glazing (Task 3 replaces it with the window shader). */
  glass: THREE.MeshPhysicalMaterial;
  /** Darker, satin bronze for the skirts and the underside. */
  skirt: THREE.MeshPhysicalMaterial;
  /** Gasket / reveal black. */
  rubber: THREE.MeshStandardMaterial;
  /** Opaque interior-mapped window glass (Task 3: applyInteriorMapping); a plain opaque clone until the cube exists. */
  windows: THREE.MeshPhysicalMaterial;
  /** Lit interior seen through the glass (vertex-coloured warm gradient; Task 3's window shader supersedes it). */
  interior: THREE.MeshBasicMaterial;
}

/** Metres of skin covered by one repeat of the brushing texture. */
export const BRUSH_TILE = 0.6;
/** Environment intensity on the exterior metals (the platform capture is already exposure-matched to the scene). */
const ENV_INTENSITY = 1.15;

/** Deterministic 32-bit hash -> [0, 1). */
function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Brushed-metal normal map: fine streaks running along u (the train axis). Height varies across v only (with a slow
 * drift along u so the grain never looks ruled); the normal is its v-derivative. Tiles seamlessly.
 */
function brushNormalMap(size = 256): THREE.DataTexture {
  const h = new Float32Array(size * size);
  const lines = new Float32Array(size);
  for (let j = 0; j < size; j++) lines[j] = hash(j * 7919) * 2 - 1;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      // a few octaves of streak noise across v, each drifting gently along u (period = texture width: seamless)
      const ph = (i / size) * Math.PI * 2;
      let v = 0;
      let amp = 1;
      for (let o = 0; o < 3; o++) {
        const shift = Math.round(Math.sin(ph + o * 1.7) * (2 + o));
        const jj = (j + shift + size) % size;
        v += amp * lines[(jj * (1 << o)) % size]!;
        amp *= 0.5;
      }
      // occasional longer scratches (sparse, slightly stronger)
      if (hash(j * 31 + 7) > 0.985) v += 0.8 * Math.sin(ph * 2 + j);
      h[j * size + i] = v;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const strength = 0.06;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const up = h[((j + 1) % size) * size + i]!;
      const dn = h[((j - 1 + size) % size) * size + i]!;
      const dv = (up - dn) * 0.5 * strength;
      const len = Math.hypot(dv, 1);
      const k = (j * size + i) * 4;
      data[k] = 128; // no slope along u: the grain runs with it
      data[k + 1] = Math.round(128 + (-dv / len) * 127);
      data[k + 2] = Math.round(128 + (1 / len) * 127);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.name = 'flagshipBrushNormal';
  tex.needsUpdate = true;
  return tex;
}

const linear = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

export function createFlagshipExteriorMaterials(_lib: MaterialLibrary, env: THREE.Texture | null): FlagshipExteriorMaterials {
  const brush = brushNormalMap();

  const bronze = new THREE.MeshPhysicalMaterial({
    name: 'flagshipBronze',
    color: linear(0.37, 0.215, 0.108),
    metalness: 1,
    roughness: 0.27, // satin metal base under a polished lacquer
    normalMap: brush,
    normalScale: new THREE.Vector2(0.8, 0.8),
    anisotropy: 0.5,
    anisotropyRotation: 0, // along u = the train axis
    clearcoat: 0.75,
    clearcoatRoughness: 0.06,
    clearcoatNormalScale: new THREE.Vector2(0, 0), // the lacquer itself is mirror-smooth over the brushed metal
    envMapIntensity: ENV_INTENSITY,
  });

  const champagne = new THREE.MeshPhysicalMaterial({
    name: 'flagshipChampagne',
    color: linear(0.72, 0.56, 0.36),
    metalness: 1,
    roughness: 0.18,
    normalMap: brush,
    normalScale: new THREE.Vector2(0.5, 0.5),
    anisotropy: 0.4,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: ENV_INTENSITY,
  });

  const brass = new THREE.MeshPhysicalMaterial({
    name: 'flagshipBrass',
    color: linear(0.9, 0.64, 0.3),
    metalness: 1,
    roughness: 0.12,
    envMapIntensity: ENV_INTENSITY * 1.1,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    name: 'flagshipGlass',
    color: linear(0.03, 0.02, 0.012), // low-iron, warm: almost no diffuse of its own
    metalness: 0,
    roughness: 0.015,
    transparent: true,
    opacity: GLASS_BASE_ALPHA,
    depthWrite: false,
    specularIntensity: 1,
    envMapIntensity: ENV_INTENSITY * 1.5,
  });
  fresnelGlass(glass);

  const skirt = new THREE.MeshPhysicalMaterial({
    name: 'flagshipSkirt',
    color: linear(0.2, 0.115, 0.06),
    metalness: 1,
    roughness: 0.45,
    normalMap: brush,
    normalScale: new THREE.Vector2(0.6, 0.6),
    envMapIntensity: ENV_INTENSITY * 0.8,
  });

  const rubber = new THREE.MeshStandardMaterial({
    name: 'flagshipRubber',
    color: linear(0.018, 0.015, 0.013),
    metalness: 0,
    roughness: 0.55,
    envMapIntensity: ENV_INTENSITY * 0.5,
  });

  const interior = new THREE.MeshBasicMaterial({ name: 'flagshipInterior', vertexColors: true, fog: true });

  const windows = glass.clone();
  windows.name = 'flagshipWindows';
  windows.transparent = false;
  windows.depthWrite = true;
  windows.opacity = 1;

  const mats: FlagshipExteriorMaterials = { bronze, champagne, brass, glass, skirt, rubber, interior, windows };
  applyFlagshipEnv(mats, env);
  return mats;
}

/** Point every reflective exterior material at `env` (null: fall back to scene.environment). */
export function applyFlagshipEnv(mats: FlagshipExteriorMaterials, env: THREE.Texture | null): void {
  for (const m of [mats.bronze, mats.champagne, mats.brass, mats.glass, mats.skirt, mats.rubber, mats.windows]) {
    m.envMap = env;
    m.needsUpdate = true;
  }
}

const CAPTURE_SIZE = 512;

/** Glass coverage looking straight in (the rest of the Fresnel curve rises to GLASS_GRAZING_ALPHA at grazing). */
export const GLASS_BASE_ALPHA = 0.14;
const GLASS_GRAZING_ALPHA = 0.92;

/**
 * Fresnel-weighted coverage for transparent glass: three.js multiplies the reflection by the material alpha, so a
 * constant alpha either hides the room or kills the reflections. Here alpha follows Schlick's curve: the glass is
 * nearly clear looking straight in (the lit interior reads) and turns into a mirror of the shed and sky at grazing.
 */
export function fresnelGlass(m: THREE.MeshPhysicalMaterial): void {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      {
        float nv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
        float fr = pow(1.0 - nv, 5.0);
        gl_FragColor.a = mix(${GLASS_BASE_ALPHA.toFixed(3)}, ${GLASS_GRAZING_ALPHA.toFixed(3)}, fr);
      }`,
    );
  };
  m.customProgramCacheKey = () => 'flagshipFresnelGlass';
}

/**
 * One CubeCamera capture at `at` (the platform beside the docked train: FE, mid-length, y 3) once the world is built
 * and lit, PMREM-filtered for the Flagship's exterior metals only. Objects flagged `userData.noCapture`, and the
 * Flagship itself (the caller hides it), stay out of the capture. Returns the PMREM texture (owned by the caller).
 */
export function captureFlagshipEnv(renderer: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3): THREE.Texture {
  if (envsKept()) return keptEnv('flagship')!;
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.userData.noCapture && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });
  const rt = new THREE.WebGLCubeRenderTarget(CAPTURE_SIZE, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
  });
  const cam = new THREE.CubeCamera(0.2, 2800, rt);
  cam.position.copy(at);
  scene.add(cam);
  cam.updateMatrixWorld(true);
  cam.update(renderer, scene);
  scene.remove(cam);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromCubemap(rt.texture);
  pmrem.dispose();
  rt.dispose();
  for (const o of hidden) o.visible = true;
  envRT.texture.name = 'flagshipEnv';
  noteEnv('flagship', envRT);
  return envRT.texture;
}
