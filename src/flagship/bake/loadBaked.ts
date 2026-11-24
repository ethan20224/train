import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { BuildContext, MaterialName } from '../../core/types';
import { makeBaked } from '../../lighting/bakedLight';

/**
 * Runtime side of the Blender bake (flagship phase-0 spike): loads the baked lab room (lightmap + vertex irradiance) and
 * the soft assets, and wraps their materials so they are lit by baked light only.
 */

export interface BakedManifest {
  lightmap: string;
  lightmapLdr: string;
  /** The LDR atlas stores `irradiance / ldrScale`; the runtime multiplies it back. */
  ldrScale: number;
  atlasSize: number;
  /** Multiplier for the per-vertex irradiance (COLOR_0). */
  vertexScale: number;
}

/**
 * The one place the baked light is exposed against the scene. Cycles' Diffuse pass (no Color) returns the radiance of a
 * white Lambertian surface, i.e. irradiance / PI, while three's lightmap / `irradiance` terms are irradiance (the
 * Lambert BRDF divides by PI again), so the physical conversion is PI (3.14). Compared by eye under the scene's
 * post-processing exposure (0.78, ACES), PI reads slightly blown (plaster near the lamps clips yellow) and 1.6 too
 * dim, so 2.4 is used: ~PI x 0.76. Scales the lightmap (`lightMapIntensity`) and the vertex irradiance (applied to
 * the attribute data at load); this is the only exposure knob (debug override `?labexp=`).
 */
export const BAKE_EXPOSURE_DEFAULT = 2.4;

/** `BAKE_EXPOSURE_DEFAULT`, overridable for tuning shots with `?labexp=<number>`. */
export function bakeExposure(): number {
  const v = Number(new URLSearchParams(window.location.search).get('labexp'));
  return Number.isFinite(v) && v > 0 ? v : BAKE_EXPOSURE_DEFAULT;
}

/** Validates the manifest (a missing file on the Vite dev server answers 200 with index.html, so parse defensively). */
export function parseManifest(json: unknown): BakedManifest {
  const m = json as Partial<BakedManifest> | null;
  if (!m || typeof m.lightmap !== 'string' || typeof m.lightmapLdr !== 'string' || typeof m.ldrScale !== 'number' || typeof m.atlasSize !== 'number') {
    throw new Error('baked manifest is missing required fields');
  }
  return { lightmap: m.lightmap, lightmapLdr: m.lightmapLdr, ldrScale: m.ldrScale, atlasSize: m.atlasSize, vertexScale: typeof m.vertexScale === 'number' ? m.vertexScale : 1 };
}

export async function loadManifest(baseUrl: string): Promise<BakedManifest> {
  const r = await fetch(`${baseUrl}manifest.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`manifest.json: HTTP ${r.status}`);
  return parseManifest(JSON.parse(await r.text()));
}

/** Renames glTF COLOR_0 (`color`) to the shader's `bakedIrr` (vec3), scaled; the glTF loader's own `color` attribute is dropped. */
function colorToBakedIrr(geo: THREE.BufferGeometry, scale: number): boolean {
  const c = geo.getAttribute('color');
  if (!c) return false;
  const out = new Float32Array(c.count * 3);
  for (let i = 0; i < c.count; i++) {
    out[i * 3] = c.getX(i) * scale;
    out[i * 3 + 1] = c.getY(i) * scale;
    out[i * 3 + 2] = c.getZ(i) * scale;
  }
  geo.setAttribute('bakedIrr', new THREE.BufferAttribute(out, 3));
  geo.deleteAttribute('color');
  return true;
}

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
}

export interface BakedRoom {
  group: THREE.Group;
  lightmap: THREE.Texture;
  /** Every baked room material. */
  materials: THREE.MeshStandardMaterial[];
  /** The subset that receives the lab environment map (everything but the exterior shell and the glass). */
  envMaterials: THREE.MeshStandardMaterial[];
  manifest: BakedManifest;
}

export async function loadBakedRoom(ctx: BuildContext, baseUrl: string, opts: { ldr: boolean; manifest?: BakedManifest }): Promise<BakedRoom> {
  const manifest = opts.manifest ?? (await loadManifest(baseUrl));
  const ktx2 = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(ctx.renderer);
  const gltf = new GLTFLoader();
  try {
    const [room, lightmap] = await Promise.all([
      gltf.loadAsync(`${baseUrl}room.glb`),
      ktx2.loadAsync(`${baseUrl}${opts.ldr ? manifest.lightmapLdr : manifest.lightmap}`),
    ]);
    lightmap.flipY = false;
    lightmap.colorSpace = THREE.LinearSRGBColorSpace;
    lightmap.channel = 1;
    lightmap.generateMipmaps = false;
    lightmap.minFilter = THREE.LinearFilter;
    lightmap.magFilter = THREE.LinearFilter;
    lightmap.needsUpdate = true;

    const group = new THREE.Group();
    group.name = 'flagshipLabBaked';
    const materials: THREE.MeshStandardMaterial[] = [];
    const envMaterials: THREE.MeshStandardMaterial[] = [];
    const intensity = bakeExposure() * (opts.ldr ? manifest.ldrScale : 1);
    for (const mesh of meshesOf(room.scene)) {
      const name = String(mesh.userData.mat ?? '') as MaterialName;
      const bake = String(mesh.userData.bake ?? '');
      let src = ctx.materials.get(name) as THREE.MeshStandardMaterial;
      if (!src) throw new Error(`baked room mesh ${mesh.name}: unknown material "${name}"`);
      if (name === 'glass') {
        // keep the lab glass as transparent as the library glass: one polygon per pane, so double-sided
        src = src.clone();
        src.side = THREE.DoubleSide;
      }
      let material: THREE.MeshStandardMaterial;
      if (bake === 'lightmap') {
        if (!mesh.geometry.getAttribute('uv1')) throw new Error(`baked room mesh ${mesh.name}: lightmap mesh without uv1`);
        material = makeBaked(src, { lightMap: lightmap, intensity });
      } else {
        // Glass: irradiance is irrelevant (it would only add a milky diffuse haze), so its `bakedIrr` is zeroed; the glass keeps
        // the library look (transparent, double-sided, specular from the environment) and loses only the scene lights.
        if (!colorToBakedIrr(mesh.geometry, name === 'glass' ? 0 : manifest.vertexScale * bakeExposure())) throw new Error(`baked room mesh ${mesh.name}: vertex mesh without COLOR_0`);
        material = makeBaked(src, { vertexIrradiance: true });
      }
      material.name = `baked:${name}`;
      mesh.material = material;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      materials.push(material);
      // The exterior shell (seen from the station) and the glass keep reflecting the station environment (scene.environment);
      // a capture from inside the room would show the room's own interior on the outside of the train.
      if (name !== 'trainPaint' && name !== 'glass') envMaterials.push(material);
    }
    // geometry is in world space (the bake round trip kept world coordinates); flatten to plain children, keeping any node transform
    room.scene.updateMatrixWorld(true);
    for (const mesh of meshesOf(room.scene)) group.attach(mesh);
    return { group, lightmap, materials, envMaterials, manifest };
  } finally {
    ktx2.dispose();
  }
}

/** A baked soft asset (sofa, tree): per-vertex irradiance only. Already in world space (the bake placed it at its anchor). */
export async function loadBakedAsset(ctx: BuildContext, url: string, opts: { vertexScale?: number } = {}): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const scale = (opts.vertexScale ?? 1) * bakeExposure();
  const root = new THREE.Group();
  root.name = gltf.scene.name || 'asset';
  for (const child of [...gltf.scene.children]) root.add(child);
  for (const mesh of meshesOf(root)) {
    const name = String(mesh.userData.mat ?? '');
    // `asset:*` names are the GLB's own materials (the library throws on unknown names)
    const lib = name && !name.startsWith('asset:') ? (ctx.materials.get(name as MaterialName) as THREE.MeshStandardMaterial) : undefined;
    // library material when `mat` names one, else the GLB's own (asset:bark / asset:leaf, embedded textures)
    const src = lib ?? (mesh.material as THREE.MeshStandardMaterial);
    if (!colorToBakedIrr(mesh.geometry, scale)) throw new Error(`asset mesh ${mesh.name}: no COLOR_0`);
    const m = makeBaked(src, { vertexIrradiance: true });
    m.vertexColors = false; // COLOR_0 is irradiance, not albedo: the glTF loader's vertexColors would multiply it into the base colour
    if (name === 'asset:leaf') {
      m.alphaTest = 0.5;
      m.side = THREE.DoubleSide;
      m.transparent = false;
    }
    m.name = `baked:${name || mesh.name}`;
    mesh.material = m;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }
  return root;
}

/** Readable name + byte estimate of a transcoded KTX2 texture's actual GPU format. */
export function describeTexture(tex: THREE.Texture): { format: string; mb: number; width: number; height: number } {
  const img = tex.mipmaps && tex.mipmaps.length > 0 ? tex.mipmaps[0]! : (tex.image as { width: number; height: number });
  const width = img.width;
  const height = img.height;
  const T = THREE;
  const F = tex.format as number;
  const half = tex.type === T.HalfFloatType;
  const flt = tex.type === T.FloatType;
  let name: string;
  let bpt: number; // bytes per texel
  const compressed: Record<number, [string, number]> = {
    [T.RGBA_ASTC_4x4_Format]: [`RGBA_ASTC_4x4 (${half ? 'HDR, half' : 'LDR'})`, 1],
    [T.RGBA_BPTC_Format]: ['RGBA_BPTC (BC7, LDR)', 1],
    [T.RGB_BPTC_UNSIGNED_Format]: ['RGB_BPTC_UNSIGNED (BC6H, HDR)', 1],
    [T.RGB_BPTC_SIGNED_Format]: ['RGB_BPTC_SIGNED (BC6H, HDR)', 1],
    [T.RGBA_ETC2_EAC_Format]: ['RGBA_ETC2_EAC', 1],
    [T.RGB_ETC2_Format]: ['RGB_ETC2', 0.5],
    [T.RGBA_S3TC_DXT5_Format]: ['RGBA_S3TC_DXT5', 1],
    [T.RGBA_S3TC_DXT1_Format]: ['RGBA_S3TC_DXT1', 0.5],
  };
  const c = compressed[F];
  if (c) {
    [name, bpt] = c;
  } else if (F === T.RGBAFormat) {
    if (half) [name, bpt] = ['RGBA16F fallback', 8];
    else if (flt) [name, bpt] = ['RGBA32F fallback', 16];
    else [name, bpt] = ['RGBA8', 4];
  } else {
    [name, bpt] = [`format ${F} type ${tex.type}`, 4];
  }
  return { format: name, mb: (width * height * bpt) / (1024 * 1024), width, height };
}
