import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext, FrameInfo } from '../../../core/types';
import { hallKit } from '../../../materials/hallKit';
import { NO_HALL_CAPTURE } from '../../../lighting/hallEnv';
import { EAST_TIMETABLE_PIERS } from '../../safety/grandBarriers';
import { makeLeatherTexture } from '../../hotel/textures';
import { PLATFORM_PLACEMENTS, type PlatformAssetId, type PlatformPlacement } from './dressingData';
import {
  applyPlatformFoliageSway,
  buildPlatformSteam,
  createSplitFlapController,
  PLATFORM_BOARD_INITIAL,
  type SteamAnchor,
} from './motion';
import {
  createSplitFlapCanvas,
  makeBoothSignTexture,
  makeCarriageSignTexture,
  makeEastTimetableTexture,
  makeMenuBoardTexture,
  makePaperNewsTexture,
  makePlatformLedgerTexture,
  makeVitrineMapTexture,
  type PlatformBoardTier,
  type SplitFlapCanvas,
} from './textures';

/**
 * Restored Grandeur upstairs platforms hero dressing (Round 2):
 * - Loads all 4 Blender GLB packs (`belvedere_hero.glb`, `west_hero.glb`, `east_hero.glb`, `portal_arch_hero.glb`).
 * - Uses PURE scene-wide PMREM materials (ZERO `tagHallEnv` box projection!) so metals, woods, marble,
 *   and leathers reflect the real sunlit shed arches and golden-hour sky instead of the indoor Grand Hall.
 * - Keeps botanical/high-poly repeated assets as GPU `InstancedMesh`es (with outdoor breeze sway past z=360)
 *   and merges all other static non-per-item meshes into ONE `THREE.Mesh` per `(material, castShadow)` bucket,
 *   slashing ~130+ draw calls so `arches`, `platform`, `bridge`, and `platcanopy` hold >= 45 fps.
 * - Wires live Flagship-synced 2048x1024 split-flap totems, soft wispy steam plumes, carriage plaques,
 *   east timetable piers, and the Porter's Booth `STATIONMASTER` plaque.
 */

const FILES = [
  'platforms/belvedere_hero.glb',
  'platforms/west_hero.glb',
  'platforms/east_hero.glb',
  'platforms/portal_arch_hero.glb',
] as const;

/** Keep heavy repeated botanical/fixture assets instanced (compact VRAM + GPU sway origin per instance). */
const INSTANCED_ASSETS = new Set<PlatformAssetId>([
  'plat:palm_urn',
  'plat:olive_urn',
  'plat:cypress_urn',
  'plat:floral_planter',
  'plat:planter_island',
  'plat:bollard_lantern',
  'plat:east_timetable_pier',
]);

/** Exact glTF-local steam nozzle offsets [lx, ly, lz]; west_hero @assets-west (#16), east_hero @assets-east (#14). */
const STEAM_LOCALS: Partial<Record<PlatformAssetId, { offset: readonly [number, number, number]; scale: number }>> = {
  'plat:departure_terrace': { offset: [-0.016, 0.89, -0.0015], scale: 1.2 },
  'plat:coffee_cart': { offset: [-0.216, 1.143, 0.135], scale: 1.5 },
  'plat:porters_booth': { offset: [0.2082, 1.078, 0.5707], scale: 1.35 },
};

/**
 * Only major silhouette/architectural materials cast shadows into the static sun map.
 * Small brass trim, hardware, glass, opal, paper, signage, and foliage skip shadow casting to keep FPS high.
 */
const CAST_SHADOW_MATS = new Set([
  'hallWalnut',
  'platMahogany',
  'platTeak',
  'platOak',
  'hallCastIron',
  'hallBronze',
  'hallCream',
  'hallVerde',
  'hallSiena',
  'platTerracotta',
  'platSlateRoof',
  'platCanvasMail',
  'platCanopyStripe',
  'hallLeatherOxblood',
  'hallLeatherGreen',
  'hallLeatherCognac',
  'hallLeatherDark',
  'hallVelvet',
  'hallVelvetOxblood',
  'hallFabricCream',
  'hallFabricBurgundy',
]);

const UNLIT_MATS = new Set([
  'hallOpal',
  'hallBulb',
  'platSplitFlap',
  'platEastTimetable',
]);

export interface GrandPlatformDressing {
  object: THREE.Group;
  update(f: FrameInfo): void;
}

interface AudioWithPlatformFlap {
  platformBoardFlap?(x: number, y: number, z: number): void;
}

function localToWorld(p: PlatformPlacement, local: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const baseY = p.y ?? 0;
  return [
    p.x + local[0] * c + local[2] * s,
    baseY + local[1],
    p.z - local[0] * s + local[2] * c,
  ];
}

function collectMeshes(root: THREE.Object3D): Array<{ mesh: THREE.Mesh; relMatrix: THREE.Matrix4 }> {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out: Array<{ mesh: THREE.Mesh; relMatrix: THREE.Matrix4 }> = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    out.push({ mesh: m, relMatrix: new THREE.Matrix4().multiplyMatrices(rootInv, m.matrixWorld) });
  });
  return out;
}

/** Strips a geometry to position/normal/uv, non-indexed, safe for `mergeGeometries`. */
function prepForMerge(src: THREE.BufferGeometry, worldMat: THREE.Matrix4): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.applyMatrix4(worldMat);
  return g;
}

function makeCanvasStripeTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  const stripeW = 32;
  for (let x = 0; x < 256; x += stripeW) {
    g.fillStyle = (x / stripeW) % 2 === 0 ? '#efe3c6' : '#1d4436';
    g.fillRect(x, 0, stripeW, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  return t;
}

/**
 * Pure shed/sky PBR material palette (ZERO `tagHallEnv` hooks or cloned `hallKit` shader state!).
 * Every material inherits the global outdoor/shed `scene.environment` PMREM directly.
 */
function makePlatformMaterialMap(ctx: BuildContext): {
  mats: Record<string, THREE.MeshStandardMaterial>;
  swayMats: THREE.MeshStandardMaterial[];
} {
  const { renderer, materials: lib } = ctx;
  const kit = hallKit(renderer, lib.get('brass'));
  const woodBase = lib.get('wood');
  const brassBase = lib.get('brass');
  const leatherTex = makeLeatherTexture(renderer);
  const menuTex = makeMenuBoardTexture(renderer);
  const vitrineTex = makeVitrineMapTexture(renderer);
  const ledgerTex = makePlatformLedgerTexture(renderer);
  const newsTex = makePaperNewsTexture(renderer);
  const boothSignTex = makeBoothSignTexture(renderer);
  const stripeTex = makeCanvasStripeTexture(renderer);

  const std = (name: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ name, ...p });

  const wood = (name: string, color: number, roughness: number, envMapIntensity: number): THREE.MeshStandardMaterial =>
    std(name, {
      color,
      map: woodBase.map,
      normalMap: woodBase.normalMap,
      roughnessMap: woodBase.roughnessMap,
      roughness,
      metalness: 0,
      envMapIntensity,
    });

  // Metals calibrated to catch golden-hour shed glass arches & dark ground horizon (never flat mustard paint!).
  const hallBrass = std('platBrass', {
    color: 0xd4b26a,
    metalness: 0.90,
    roughness: 0.24,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.35,
  });

  const hallBronze = std('platBronze', {
    color: 0x9e8254,
    metalness: 0.88,
    roughness: 0.34,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.25,
  });

  const hallGilt = std('platGilt', {
    color: 0xe3c37a,
    metalness: 0.92,
    roughness: 0.28,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.30,
    side: THREE.DoubleSide,
  });

  const platCopper = std('platCopper', {
    color: 0xd88754,
    metalness: 0.92,
    roughness: 0.22,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.35,
  });

  // Lifted ironwork sheen so fluted pilasters, brackets, and kiosks catch sunset highlights instead of collapsing black.
  const hallCastIron = std('platCastIron', {
    color: 0x2e3934,
    metalness: 0.74,
    roughness: 0.36,
    envMapIntensity: 1.05,
  });

  const leather = (name: string, color: number, roughness = 0.40): THREE.MeshStandardMaterial =>
    std(name, {
      color,
      map: leatherTex,
      roughnessMap: leatherTex,
      roughness,
      metalness: 0,
      envMapIntensity: 0.72,
    });

  const foliage = (name: string, color: number, roughness = 0.58): THREE.MeshStandardMaterial =>
    std(name, {
      color,
      roughness,
      metalness: 0,
      envMapIntensity: 0.48,
      side: THREE.DoubleSide,
    });

  const hallPalmFrond = foliage('platPalmFrond', 0x3f7436, 0.55);
  const platOliveLeaf = foliage('platOliveLeaf', 0x6f8161, 0.64);
  const platCypressLeaf = foliage('platCypressLeaf', 0x31522c, 0.66);
  const platFernFrond = foliage('platFernFrond', 0x45793a, 0.56);

  const mats: Record<string, THREE.MeshStandardMaterial> = {
    hallWalnut: wood('platWalnut', 0xc89a6e, 0.44, 0.75),
    platMahogany: wood('platMahogany', 0xb26846, 0.40, 0.85),
    platTeak: wood('platTeak', 0xc89b60, 0.50, 0.70),
    platOak: wood('platOak', 0xc49c66, 0.50, 0.70),
    hallGilt,
    hallBrass,
    hallBronze,
    platCopper,
    hallCastIron,
    // Fresh plain stone materials reusing ONLY texture maps (no `tagHallEnv` shader attached!).
    hallCream: std('platCreamMarble', { map: kit.cream.map, color: 0xf4ecdc, roughness: 0.36, metalness: 0, envMapIntensity: 0.62 }),
    hallSiena: std('platSienaMarble', { map: kit.siena.map, color: 0xe6d2b2, roughness: 0.34, metalness: 0, envMapIntensity: 0.65 }),
    hallVerde: std('platVerdeMarble', { map: kit.verde.map, color: 0x74897e, roughness: 0.30, metalness: 0, envMapIntensity: 0.70 }),
    hallOpal: std('platOpal', { color: 0xf8eed8, roughness: 0.35, emissive: new THREE.Color(0xffc882), emissiveIntensity: 2.0 }),
    hallBulb: std('platBulb', { color: 0xfff2d6, roughness: 0.3, emissive: new THREE.Color(0xffbe68), emissiveIntensity: 4.2 }),
    hallGlass: std('platGlass', {
      color: 0xeaf4f6,
      transparent: true,
      opacity: 0.14,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    hallGreenGlass: std('platGreenGlass', {
      color: 0x0f7543,
      emissive: new THREE.Color(0x169e5a),
      emissiveIntensity: 1.25,
      roughness: 0.16,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    hallCrystal: std('platCrystal', {
      color: 0xf6fbff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    hallLeatherOxblood: leather('platLeatherOxblood', 0x802a2e, 0.38),
    hallLeatherGreen: leather('platLeatherGreen', 0x2e6d4d, 0.40),
    hallLeatherCognac: leather('platLeatherCognac', 0xb8703d, 0.40),
    hallLeatherDark: leather('platLeatherDark', 0x48362a, 0.44),
    hallFabricCream: std('platFabricCream', { color: 0xe9dec4, roughness: 0.86, metalness: 0, envMapIntensity: 0.4 }),
    hallFabricBurgundy: std('platFabricBurgundy', { color: 0x6f1a24, roughness: 0.86, metalness: 0, envMapIntensity: 0.4 }),
    hallVelvet: std('platVelvet', { color: 0x7e1c26, roughness: 0.88, metalness: 0, envMapIntensity: 0.35 }),
    hallVelvetOxblood: std('platVelvetOxblood', { color: 0x721923, roughness: 0.88, metalness: 0, envMapIntensity: 0.35 }),
    hallPorcelain: std('platPorcelain', { color: 0xf4eee0, roughness: 0.18, metalness: 0, envMapIntensity: 1.0 }),
    hallSilver: std('platSilver', { color: 0xe6e8ec, metalness: 0.94, roughness: 0.22, envMapIntensity: 1.2 }),
    hallSoil: std('platSoil', { color: 0x2c2016, roughness: 0.96, metalness: 0, envMapIntensity: 0.22 }),
    hallPalmStem: std('platPalmStem', { color: 0x4f6130, roughness: 0.72, metalness: 0, envMapIntensity: 0.35 }),
    hallPalmFrond,
    platOliveLeaf,
    platCypressLeaf,
    platFernFrond,
    hallFlowerWarm: std('platFlowerWarm', { color: 0xf2dfc0, roughness: 0.62, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }),
    hallFlowerCrimson: std('platFlowerCrimson', { color: 0x92202c, roughness: 0.60, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }),
    platFlowerTerracotta: std('platFlowerTerracotta', { color: 0xd96e4b, roughness: 0.64, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    platTerracotta: std('platTerracotta', { color: 0xa45032, roughness: 0.82, metalness: 0, envMapIntensity: 0.32 }),
    platBark: std('platBark', { color: 0x625040, roughness: 0.92, metalness: 0, envMapIntensity: 0.28 }),
    platSlate: std('platSlate', { color: 0x3b444a, roughness: 0.68, metalness: 0.08, envMapIntensity: 0.45 }),
    platSlateRoof: std('platSlateRoof', { color: 0x354144, roughness: 0.60, metalness: 0.16, envMapIntensity: 0.60 }),
    platCanopyStripe: std('platCanopyStripe', { map: stripeTex, roughness: 0.86, metalness: 0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    platCanvasSack: std('platCanvasSack', { color: 0xc7b48e, roughness: 0.92, metalness: 0, envMapIntensity: 0.25 }),
    platCanvasMail: std('platCanvasMail', { color: 0xbda780, roughness: 0.92, metalness: 0, envMapIntensity: 0.24 }),
    platKraft: std('platKraft', { color: 0xb48e62, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 }),
    platKraftPaper: std('platKraftPaper', { color: 0xb08758, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 }),
    platRubber: std('platRubber', { color: 0x202120, roughness: 0.80, metalness: 0, envMapIntensity: 0.3 }),
    platWaxSeal: std('platWaxSeal', { color: 0x8e1e22, roughness: 0.38, metalness: 0, envMapIntensity: 0.65 }),
    platWaxRed: std('platWaxRed', { color: 0x901d20, roughness: 0.34, metalness: 0, envMapIntensity: 0.68 }),
    platPastry: std('platPastry', { color: 0xc98842, roughness: 0.72, metalness: 0, envMapIntensity: 0.3 }),
    hallLedgerPage: std('platLedgerPage', { map: ledgerTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 }),
    hallPaperNews: std('platPaperNews', { map: newsTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.28 }),
    platBoothSign: std('platBoothSign', {
      map: boothSignTex,
      emissiveMap: boothSignTex,
      emissive: new THREE.Color(0xffe2aa),
      emissiveIntensity: 0.22,
      roughness: 0.38,
      metalness: 0.14,
    }),
    platMenuBoard: std('platMenuBoard', {
      map: menuTex,
      emissiveMap: menuTex,
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.12,
      roughness: 0.65,
      metalness: 0,
    }),
    platVitrineMap: std('platVitrineMap', {
      map: vitrineTex,
      emissiveMap: vitrineTex,
      emissive: new THREE.Color(0xffe6b2),
      emissiveIntensity: 0.42,
      roughness: 0.4,
      metalness: 0.1,
    }),
  };

  return { mats, swayMats: [hallPalmFrond, platOliveLeaf, platCypressLeaf, platFernFrond] };
}

export async function buildGrandPlatformDressing(ctx: BuildContext): Promise<GrandPlatformDressing> {
  const root = new THREE.Group();
  root.name = 'grandPlatformDressing';
  root.userData[NO_HALL_CAPTURE] = true;

  const updaters: Array<(f: FrameInfo) => void> = [];

  // 1. Materials + botanical draft sway (intensifies outdoors past z = 360)
  const { mats, swayMats } = makePlatformMaterialMap(ctx);
  const sways = swayMats.map((m) => applyPlatformFoliageSway(m));
  updaters.push((f) => {
    for (const s of sways) s.update(f.time);
  });

  // 2. Load all 4 platform hero GLB packs in parallel (graceful skip if any pack isn't built yet)
  const base = import.meta.env.BASE_URL;
  const loader = new GLTFLoader();
  const nodes = new Map<string, THREE.Object3D>();
  await Promise.all(
    FILES.map(async (file) => {
      try {
        const gltf = await loader.loadAsync(`${base}${file}`);
        for (const child of gltf.scene.children) {
          const id = String(child.userData.name ?? child.name);
          nodes.set(id, child);
        }
      } catch (e) {
        console.warn(`[grandPlatforms] failed to load ${file}`, e);
      }
    }),
  );

  // 3. Group placements by asset ID (inject exact 30 Island C timetable piers from grandBarriers.ts)
  const byAsset = new Map<PlatformAssetId, PlatformPlacement[]>();
  for (const p of PLATFORM_PLACEMENTS) {
    const list = byAsset.get(p.asset) ?? [];
    list.push(p);
    byAsset.set(p.asset, list);
  }
  if (EAST_TIMETABLE_PIERS.length > 0) {
    byAsset.set(
      'plat:east_timetable_pier',
      EAST_TIMETABLE_PIERS.map((ep) => ({
        asset: 'plat:east_timetable_pier' as const,
        x: ep.x,
        y: 0,
        z: ep.z,
        yaw: ep.side === 'west' ? 0 : Math.PI,
        timetableVariant: ep.variant,
      })),
    );
  }

  const dummy = new THREE.Matrix4();
  const instMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  // Per-item textured caches (split-flap dual-sided screens, carriage plaques, timetable piers)
  const totemRigs: Array<{ canvas: SplitFlapCanvas; worldPos: readonly [number, number, number] }> = [];
  const totemMatCache = new Map<PlatformPlacement, { canvas: SplitFlapCanvas; mat: THREE.MeshStandardMaterial }>();
  const getTotemScreen = (p: PlatformPlacement): THREE.MeshStandardMaterial => {
    const existing = totemMatCache.get(p);
    if (existing) return existing.mat;
    const tier: PlatformBoardTier = p.boardTier ?? 'A';
    const sfCanvas = createSplitFlapCanvas(ctx.renderer, tier, PLATFORM_BOARD_INITIAL[tier]);
    const mat = new THREE.MeshStandardMaterial({
      name: `platSplitFlap:${tier}`,
      map: sfCanvas.texture,
      emissiveMap: sfCanvas.texture,
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.72,
      roughness: 0.60,
      metalness: 0,
    });
    totemMatCache.set(p, { canvas: sfCanvas, mat });
    totemRigs.push({ canvas: sfCanvas, worldPos: [p.x, (p.y ?? 0) + 1.8, p.z] });
    return mat;
  };

  const carriageTexCache = new Map<string, THREE.MeshStandardMaterial>();
  const getCarriageMat = (label: string): THREE.MeshStandardMaterial => {
    const cached = carriageTexCache.get(label);
    if (cached) return cached;
    const tex = makeCarriageSignTexture(ctx.renderer, label);
    const mat = new THREE.MeshStandardMaterial({
      name: `platCarriageSign:${label}`,
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffe2aa),
      emissiveIntensity: 0.28,
      roughness: 0.36,
      metalness: 0.12,
    });
    carriageTexCache.set(label, mat);
    return mat;
  };

  const timetableTexCache = new Map<number, THREE.MeshStandardMaterial>();
  const getTimetableMat = (variant: number): THREE.MeshStandardMaterial => {
    const key = Math.abs(variant) % 3;
    const cached = timetableTexCache.get(key);
    if (cached) return cached;
    const tex = makeEastTimetableTexture(ctx.renderer, key);
    const mat = new THREE.MeshStandardMaterial({
      name: `platEastTimetable:${key}`,
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffe4ae),
      emissiveIntensity: 0.56,
      roughness: 0.38,
      metalness: 0.05,
    });
    timetableTexCache.set(key, mat);
    return mat;
  };

  // Static merged geometry buckets keyed by `${matKey}|${cast ? 1 : 0}` (massive draw-call reduction!)
  const mergedBuckets = new Map<string, { matKey: string; cast: boolean; geos: THREE.BufferGeometry[] }>();
  const pushMerged = (matKey: string, cast: boolean, geo: THREE.BufferGeometry, worldMat: THREE.Matrix4): void => {
    const key = `${matKey}|${cast ? 1 : 0}`;
    let b = mergedBuckets.get(key);
    if (!b) {
      b = { matKey, cast, geos: [] };
      mergedBuckets.set(key, b);
    }
    b.geos.push(prepForMerge(geo, worldMat));
  };

  // Per-label/variant screen merge buckets (30 timetable screens -> 3 draw calls, 24 carriage quads -> 6, 8 totem faces -> 4!)
  const timetableBuckets = new Map<number, THREE.BufferGeometry[]>();
  const carriageBuckets = new Map<string, THREE.BufferGeometry[]>();
  const totemBuckets = new Map<PlatformPlacement, THREE.BufferGeometry[]>();

  for (const [assetId, list] of byAsset.entries()) {
    const src = nodes.get(assetId);
    if (!src) {
      console.warn(`[grandPlatforms] missing GLB node "${assetId}"`);
      continue;
    }
    const parts = collectMeshes(src);

    // High-poly repeated botanical / island / fixture assets stay instanced
    if (INSTANCED_ASSETS.has(assetId)) {
      const assetGroup = new THREE.Group();
      assetGroup.name = assetId;
      assetGroup.userData[NO_HALL_CAPTURE] = true;

      for (const { mesh, relMatrix } of parts) {
        const matName = String(mesh.userData.mat ?? (mesh.material as THREE.Material)?.name ?? '');

        if (assetId === 'plat:east_timetable_pier' && matName === 'platEastTimetable') {
          for (const p of list) {
            const key = Math.abs(p.timetableVariant ?? 0) % 3;
            pos.set(p.x, p.y ?? 0, p.z);
            quat.setFromAxisAngle(yAxis, p.yaw);
            dummy.compose(pos, quat, scale);
            instMat.multiplyMatrices(dummy, relMatrix);
            const arr = timetableBuckets.get(key) ?? [];
            arr.push(prepForMerge(mesh.geometry, instMat));
            timetableBuckets.set(key, arr);
          }
          continue;
        }

        const resolvedMat = mats[matName] ?? mats.hallWalnut!;
        if (!mats[matName]) {
          console.warn(`[grandPlatforms] unknown mat "${matName}" on ${assetId}/${mesh.userData.name ?? mesh.name}; using hallWalnut`);
        }

        const inst = new THREE.InstancedMesh(mesh.geometry, resolvedMat, list.length);
        inst.name = `${assetId}:${mesh.userData.name ?? mesh.name}`;
        inst.userData[NO_HALL_CAPTURE] = true;
        inst.castShadow = CAST_SHADOW_MATS.has(matName);
        inst.receiveShadow = !UNLIT_MATS.has(matName);
        inst.frustumCulled = true;

        for (let i = 0; i < list.length; i++) {
          const p = list[i]!;
          pos.set(p.x, p.y ?? 0, p.z);
          quat.setFromAxisAngle(yAxis, p.yaw);
          dummy.compose(pos, quat, scale);
          instMat.multiplyMatrices(dummy, relMatrix);
          inst.setMatrixAt(i, instMat);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        assetGroup.add(inst);
      }

      root.add(assetGroup);
      continue;
    }

    // All other static assets: per-item screens merge by variant/label/totem, structural geometry merges by material!
    for (const { mesh, relMatrix } of parts) {
      const rawMatName = String(mesh.userData.mat ?? (mesh.material as THREE.Material)?.name ?? '');

      if (assetId === 'plat:splitflap_totem' && rawMatName === 'platSplitFlap') {
        for (const p of list) {
          pos.set(p.x, p.y ?? 0, p.z);
          quat.setFromAxisAngle(yAxis, p.yaw);
          dummy.compose(pos, quat, scale);
          instMat.multiplyMatrices(dummy, relMatrix);
          const arr = totemBuckets.get(p) ?? [];
          arr.push(prepForMerge(mesh.geometry, instMat));
          totemBuckets.set(p, arr);
        }
        continue;
      }

      if (assetId === 'plat:carriage_marker' && rawMatName === 'platCarriageSign') {
        for (const p of list) {
          const label = p.carriageLabel ?? 'CAR I';
          pos.set(p.x, p.y ?? 0, p.z);
          quat.setFromAxisAngle(yAxis, p.yaw);
          dummy.compose(pos, quat, scale);
          instMat.multiplyMatrices(dummy, relMatrix);
          const arr = carriageBuckets.get(label) ?? [];
          arr.push(prepForMerge(mesh.geometry, instMat));
          carriageBuckets.set(label, arr);
        }
        continue;
      }

      for (const p of list) {
        let matKey = rawMatName;
        // Sleeper C pavilion banquettes swap cognac leather for deep oxblood velvet
        if (assetId === 'plat:pavilion_banquette' && p.banquetteTheme === 'oxblood' && matKey === 'hallLeatherCognac') {
          matKey = 'hallVelvetOxblood';
        }
        if (!mats[matKey]) {
          console.warn(`[grandPlatforms] unknown mat "${matKey}" on ${assetId}/${mesh.userData.name ?? mesh.name}; using hallWalnut`);
          matKey = 'hallWalnut';
        }
        pos.set(p.x, p.y ?? 0, p.z);
        quat.setFromAxisAngle(yAxis, p.yaw);
        dummy.compose(pos, quat, scale);
        instMat.multiplyMatrices(dummy, relMatrix);
        pushMerged(matKey, CAST_SHADOW_MATS.has(matKey), mesh.geometry, instMat);
      }
    }
  }

  // Emit merged per-item screen meshes (4 totem + 6 carriage + 3 timetable = 13 draw calls total!)
  for (const [p, geos] of totemBuckets.entries()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const scr = new THREE.Mesh(merged, getTotemScreen(p));
    scr.name = `plat:splitflap_screen:${p.boardTier ?? 'A'}`;
    scr.userData[NO_HALL_CAPTURE] = true;
    scr.castShadow = false;
    scr.receiveShadow = false;
    scr.matrixAutoUpdate = false;
    root.add(scr);
  }
  for (const [label, geos] of carriageBuckets.entries()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, getCarriageMat(label));
    m.name = `plat:carriage_sign:${label}`;
    m.userData[NO_HALL_CAPTURE] = true;
    m.castShadow = false;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    root.add(m);
  }
  for (const [variant, geos] of timetableBuckets.entries()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, getTimetableMat(variant));
    m.name = `plat:east_timetable:${variant}`;
    m.userData[NO_HALL_CAPTURE] = true;
    m.castShadow = false;
    m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    root.add(m);
  }

  // Emit merged static meshes (1 draw call per material/shadow bucket!)
  for (const b of mergedBuckets.values()) {
    if (b.geos.length === 0) continue;
    const merged = mergeGeometries(b.geos, false);
    if (!merged) {
      console.warn(`[grandPlatforms] mergeGeometries failed for bucket ${b.matKey}`);
      continue;
    }
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, mats[b.matKey]!);
    m.name = `platMerged:${b.matKey}${b.cast ? ':shadow' : ''}`;
    m.userData[NO_HALL_CAPTURE] = true;
    m.castShadow = b.cast;
    m.receiveShadow = !UNLIT_MATS.has(b.matKey);
    m.matrixAutoUpdate = false;
    root.add(m);
  }

  // 4. Live Flagship-synced split-flap controller + optional positional audio click
  if (totemRigs.length > 0) {
    const audioExt = ctx.audio as AudioWithPlatformFlap;
    const flapCtrl = createSplitFlapController(totemRigs, (x, y, z) => {
      audioExt.platformBoardFlap?.(x, y, z);
    });
    updaters.push((f) => flapCtrl.update(f));
  }

  // 5. Delicate rising sunlit vapor plumes (teapot, espresso urn, kettle)
  const steamAnchors: SteamAnchor[] = [];
  for (const p of PLATFORM_PLACEMENTS) {
    const spec = STEAM_LOCALS[p.asset];
    if (!spec) continue;
    steamAnchors.push({ pos: localToWorld(p, spec.offset), scale: spec.scale });
  }
  if (steamAnchors.length > 0) {
    const steam = buildPlatformSteam(steamAnchors);
    root.add(steam.object);
    updaters.push((f) => steam.update(f));
  }

  return {
    object: root,
    update(f: FrameInfo): void {
      for (const u of updaters) u(f);
    },
  };
}
