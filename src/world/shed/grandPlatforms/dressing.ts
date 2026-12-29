import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BuildContext, FrameInfo } from '../../../core/types';
import { hallKit } from '../../../materials/hallKit';
import { NO_HALL_CAPTURE, tagHallEnv } from '../../../lighting/hallEnv';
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
  makeCarriageSignTexture,
  makeMenuBoardTexture,
  makePaperNewsTexture,
  makePlatformLedgerTexture,
  makeVitrineMapTexture,
  type PlatformBoardTier,
  type SplitFlapCanvas,
} from './textures';

/**
 * Restored Grandeur upstairs platforms hero dressing:
 * - Loads the three Blender GLB packs (`belvedere_hero.glb`, `west_hero.glb`, `east_hero.glb`).
 * - Maps every mesh's `userData.mat` onto shared `hallKit` + hall-env PBR materials and bespoke
 *   CanvasTextures (per-platform split-flap departure boards, Departure Terrace menu, Heritage
 *   Vitrine Flagship route map, carriage-number enamel plaques, dispatch/customs ledger).
 * - Instances repeated props via GPU `InstancedMesh` to keep draw calls lean.
 * - Wires foliage draft sway (stronger past z = 360), teapot/espresso/kettle steam wisps,
 *   and live Flagship-synced split-flap flutter with optional positional audio clicks.
 */

const FILES = [
  'platforms/belvedere_hero.glb',
  'platforms/west_hero.glb',
  'platforms/east_hero.glb',
] as const;

/** Exact glTF-local steam nozzle offsets [lx, ly, lz]; west_hero @assets-west (#16), east_hero @assets-east (#14). */
const STEAM_LOCALS: Partial<Record<PlatformAssetId, { offset: readonly [number, number, number]; scale: number }>> = {
  'plat:departure_terrace': { offset: [-0.016, 0.89, -0.0015], scale: 1.25 },
  'plat:coffee_cart': { offset: [-0.216, 1.143, 0.135], scale: 1.65 },
  'plat:porters_booth': { offset: [0.2082, 1.078, 0.5707], scale: 1.45 },
};

const NO_SHADOW_MATS = new Set([
  'hallOpal',
  'hallBulb',
  'hallGlass',
  'hallGreenGlass',
  'hallCrystal',
  'platSplitFlap',
  'platMenuBoard',
  'platVitrineMap',
  'platCarriageSign',
]);

const UNLIT_MATS = new Set(['hallOpal', 'hallBulb', 'platSplitFlap']);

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
  const stripeTex = makeCanvasStripeTexture(renderer);

  const env = (name: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    tagHallEnv(new THREE.MeshStandardMaterial({ name, ...p }));

  const hallWalnut = tagHallEnv(woodBase.clone());
  hallWalnut.name = 'hallWalnut';
  hallWalnut.color.setHex(0xc8a47c);
  hallWalnut.roughness = 0.38;
  hallWalnut.metalness = 0;
  hallWalnut.envMapIntensity = 0.9;

  const platMahogany = tagHallEnv(woodBase.clone());
  platMahogany.name = 'platMahogany';
  platMahogany.color.setHex(0x8e4c36);
  platMahogany.roughness = 0.36;
  platMahogany.metalness = 0;
  platMahogany.envMapIntensity = 0.85;

  const platTeak = tagHallEnv(woodBase.clone());
  platTeak.name = 'platTeak';
  platTeak.color.setHex(0xb88952);
  platTeak.roughness = 0.56;
  platTeak.metalness = 0;
  platTeak.envMapIntensity = 0.65;

  const platOak = tagHallEnv(woodBase.clone());
  platOak.name = 'platOak';
  platOak.color.setHex(0xb48c58);
  platOak.roughness = 0.54;
  platOak.metalness = 0;
  platOak.envMapIntensity = 0.65;

  const hallBrass = env('hallBrass', {
    color: 0xdcb45c,
    metalness: 1,
    roughness: 0.24,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.35,
  });

  const platCopper = env('platCopper', {
    color: 0xd17e4f,
    metalness: 1,
    roughness: 0.22,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.3,
  });

  const hallCastIron = env('hallCastIron', {
    color: 0x222a26,
    metalness: 0.82,
    roughness: 0.48,
    envMapIntensity: 0.92,
  });

  const leather = (name: string, color: number, roughness = 0.38): THREE.MeshStandardMaterial =>
    env(name, {
      color,
      map: leatherTex,
      roughnessMap: leatherTex,
      roughness,
      metalness: 0,
      envMapIntensity: 1.0,
    });

  // Dedicated cloned foliage materials so vertex sway never leaks onto Grand Hall meshes
  const foliage = (name: string, color: number, roughness = 0.58): THREE.MeshStandardMaterial =>
    env(name, {
      color,
      roughness,
      metalness: 0,
      envMapIntensity: 0.55,
      side: THREE.DoubleSide,
    });

  const hallPalmFrond = foliage('platPalmFrond', 0x3b6e32, 0.55);
  const platOliveLeaf = foliage('platOliveLeaf', 0x6b7c5e, 0.64);
  const platCypressLeaf = foliage('platCypressLeaf', 0x2f4e2a, 0.66);
  const platFernFrond = foliage('platFernFrond', 0x427538, 0.56);

  const mats: Record<string, THREE.MeshStandardMaterial> = {
    hallWalnut,
    platMahogany,
    platTeak,
    platOak,
    hallGilt: kit.gilt,
    hallBrass,
    hallBronze: kit.bronze,
    platCopper,
    hallCastIron,
    hallVerde: kit.verde,
    hallCream: kit.cream,
    hallSiena: kit.siena,
    hallOpal: kit.opal,
    hallBulb: kit.bulb,
    hallGlass: new THREE.MeshStandardMaterial({
      name: 'platGlass',
      color: 0xeaf4f6,
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    hallGreenGlass: new THREE.MeshStandardMaterial({
      name: 'platGreenGlass',
      color: 0x0f7543,
      emissive: new THREE.Color(0x138f52),
      emissiveIntensity: 1.05,
      roughness: 0.16,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    hallCrystal: new THREE.MeshStandardMaterial({
      name: 'platCrystal',
      color: 0xf6fbff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    hallLeatherOxblood: leather('hallLeatherOxblood', 0x5c1a1e, 0.36),
    hallLeatherGreen: leather('hallLeatherGreen', 0x22563c, 0.38),
    hallLeatherCognac: leather('hallLeatherCognac', 0x9c5a2c, 0.40),
    hallLeatherDark: leather('hallLeatherDark', 0x2c2018, 0.44),
    hallFabricCream: env('hallFabricCream', { color: 0xe9dec4, roughness: 0.86, metalness: 0, envMapIntensity: 0.4 }),
    hallFabricBurgundy: env('hallFabricBurgundy', { color: 0x5d141c, roughness: 0.88, metalness: 0, envMapIntensity: 0.4 }),
    hallVelvet: env('hallVelvet', { color: 0x6c141d, roughness: 0.90, metalness: 0, envMapIntensity: 0.35 }),
    hallPorcelain: env('hallPorcelain', { color: 0xf4eee0, roughness: 0.18, metalness: 0, envMapIntensity: 1.15 }),
    hallSilver: env('hallSilver', { color: 0xe6e8ec, metalness: 1.0, roughness: 0.24, envMapIntensity: 1.15 }),
    hallSoil: env('hallSoil', { color: 0x2a1e14, roughness: 0.96, metalness: 0, envMapIntensity: 0.22 }),
    hallPalmStem: env('hallPalmStem', { color: 0x4b5c2c, roughness: 0.72, metalness: 0, envMapIntensity: 0.35 }),
    hallPalmFrond,
    platOliveLeaf,
    platCypressLeaf,
    platFernFrond,
    hallFlowerWarm: env('hallFlowerWarm', { color: 0xf2dfc0, roughness: 0.62, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }),
    hallFlowerCrimson: env('hallFlowerCrimson', { color: 0x8a1c28, roughness: 0.60, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }),
    platFlowerTerracotta: env('platFlowerTerracotta', { color: 0xd96e4b, roughness: 0.64, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    platTerracotta: env('platTerracotta', { color: 0x9e4b2e, roughness: 0.84, metalness: 0, envMapIntensity: 0.32 }),
    platBark: env('platBark', { color: 0x5c4b3b, roughness: 0.92, metalness: 0, envMapIntensity: 0.28 }),
    platSlate: env('platSlate', { color: 0x353c42, roughness: 0.72, metalness: 0.08, envMapIntensity: 0.45 }),
    platSlateRoof: env('platSlateRoof', { color: 0x2c3638, roughness: 0.68, metalness: 0.14, envMapIntensity: 0.52 }),
    platCanopyStripe: env('platCanopyStripe', { map: stripeTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.32, side: THREE.DoubleSide }),
    platCanvasSack: env('platCanvasSack', { color: 0xc7b48e, roughness: 0.92, metalness: 0, envMapIntensity: 0.25 }),
    platCanvasMail: env('platCanvasMail', { color: 0xb9a27b, roughness: 0.92, metalness: 0, envMapIntensity: 0.24 }),
    platKraft: env('platKraft', { color: 0xb08a5d, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 }),
    platKraftPaper: env('platKraftPaper', { color: 0xab8252, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 }),
    platRubber: env('platRubber', { color: 0x1d1d1c, roughness: 0.82, metalness: 0, envMapIntensity: 0.3 }),
    platWaxSeal: env('platWaxSeal', { color: 0x8a1b1f, roughness: 0.38, metalness: 0, envMapIntensity: 0.65 }),
    platWaxRed: env('platWaxRed', { color: 0x8c1b1d, roughness: 0.34, metalness: 0, envMapIntensity: 0.68 }),
    platPastry: env('platPastry', { color: 0xc98842, roughness: 0.72, metalness: 0, envMapIntensity: 0.3 }),
    hallLedgerPage: env('hallLedgerPage', { map: ledgerTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 }),
    hallPaperNews: env('hallPaperNews', { map: newsTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.28 }),
    platMenuBoard: new THREE.MeshStandardMaterial({
      name: 'platMenuBoard',
      map: menuTex,
      emissiveMap: menuTex,
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.14,
      roughness: 0.65,
      metalness: 0,
    }),
    platVitrineMap: new THREE.MeshStandardMaterial({
      name: 'platVitrineMap',
      map: vitrineTex,
      emissiveMap: vitrineTex,
      emissive: new THREE.Color(0xffe6b2),
      emissiveIntensity: 0.45,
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

  // 2. Load the three platform hero GLB packs in parallel (graceful skip when absent during isolated tests)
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

  // 3. Group placements by asset ID and emit InstancedMeshes (per-item screens/plaques handled individually)
  const byAsset = new Map<PlatformAssetId, PlatformPlacement[]>();
  for (const p of PLATFORM_PLACEMENTS) {
    const list = byAsset.get(p.asset) ?? [];
    list.push(p);
    byAsset.set(p.asset, list);
  }

  const dummy = new THREE.Matrix4();
  const instMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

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
      roughness: 0.62,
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

  for (const [assetId, list] of byAsset.entries()) {
    const src = nodes.get(assetId);
    if (!src) {
      console.warn(`[grandPlatforms] missing GLB node "${assetId}"`);
      continue;
    }
    const parts = collectMeshes(src);
    const assetGroup = new THREE.Group();
    assetGroup.name = assetId;
    assetGroup.userData[NO_HALL_CAPTURE] = true;

    for (const { mesh, relMatrix } of parts) {
      const matName = String(mesh.userData.mat ?? (mesh.material as THREE.Material)?.name ?? '');

      // Per-platform live split-flap departure screen (front & back share one live CanvasTexture per totem)
      if (assetId === 'plat:splitflap_totem' && matName === 'platSplitFlap') {
        for (const p of list) {
          const scr = new THREE.Mesh(mesh.geometry, getTotemScreen(p));
          scr.name = `plat:splitflap_screen:${p.boardTier ?? 'A'}:${mesh.userData.name ?? mesh.name}`;
          scr.userData[NO_HALL_CAPTURE] = true;
          pos.set(p.x, p.y ?? 0, p.z);
          quat.setFromAxisAngle(yAxis, p.yaw);
          dummy.compose(pos, quat, scale);
          scr.matrixAutoUpdate = false;
          scr.matrix.multiplyMatrices(dummy, relMatrix);
          scr.castShadow = false;
          scr.receiveShadow = false;
          assetGroup.add(scr);
        }
        continue;
      }

      // Per-marker carriage-number enamel plaque (`CAR I`..`CAR VI`)
      if (assetId === 'plat:carriage_marker' && matName === 'platCarriageSign') {
        for (const p of list) {
          const label = p.carriageLabel ?? 'CAR I';
          const signMesh = new THREE.Mesh(mesh.geometry, getCarriageMat(label));
          signMesh.name = `plat:carriage_sign:${label}`;
          signMesh.userData[NO_HALL_CAPTURE] = true;
          pos.set(p.x, p.y ?? 0, p.z);
          quat.setFromAxisAngle(yAxis, p.yaw);
          dummy.compose(pos, quat, scale);
          signMesh.matrixAutoUpdate = false;
          signMesh.matrix.multiplyMatrices(dummy, relMatrix);
          signMesh.castShadow = false;
          signMesh.receiveShadow = true;
          assetGroup.add(signMesh);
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
      inst.castShadow = !NO_SHADOW_MATS.has(matName);
      inst.receiveShadow = !UNLIT_MATS.has(matName);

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
  }

  // 4. Live Flagship-synced split-flap controller + optional positional audio click
  if (totemRigs.length > 0) {
    const audioExt = ctx.audio as AudioWithPlatformFlap;
    const flapCtrl = createSplitFlapController(totemRigs, (x, y, z) => {
      audioExt.platformBoardFlap?.(x, y, z);
    });
    updaters.push((f) => flapCtrl.update(f));
  }

  // 5. Subtle rising sunlit steam plumes (teapot, espresso urn, kettle)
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
