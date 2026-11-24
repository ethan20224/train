import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { BuildContext, WorldModule } from '../../core/types';
import { LAB, buildLabRoomSkeleton, insideLabExclusion, type LabAnchors } from './labRoom';
import { describeTexture, loadBakedAsset, loadBakedRoom, loadManifest, type BakedRoom } from '../bake/loadBaked';
import { buildLightSources } from '../bake/lightSources';

/**
 * Flagship lab module (phase-0 spike). Enabled by `?lab=flagship` or any `?cam=lab*` preset. Baked mode (default when
 * `public/flagship/lab/manifest.json` loads): the Blender-baked room + sofa + tree, lit only by baked light, with its own
 * environment map. `&labldr=1` selects the LDR lightmap; `&labraw=1` forces the code skeleton with live light (the bake
 * pipeline and the raw reference shots). Debug / pipeline handle: `window.__flagshipLab`.
 */

export interface FlagshipLabHandle {
  mode: 'raw' | 'baked';
  /** Binary glTF (base64) of the lab group only; every mesh keeps `userData.mat` in its node `extras`. */
  exportGLB(): Promise<string>;
  /** Binary glTF (base64) of the opaque station meshes around the lab (instances expanded), for bounce context. Triangles whose centroid lies inside the lab's interior volume + 0.3 m are dropped (`insideLabExclusion`). */
  exportContextGLB(): Promise<string>;
  anchors(): LabAnchors;
  stats(): { lightmapFormat: string; lightmapMB: number; meshes: number; lightmapSize?: string; lightmapMipLevels?: number; lightmapColorSpace?: string; variant?: 'hdr' | 'ldr' };
}

declare global {
  interface Window {
    __flagshipLab?: FlagshipLabHandle;
  }
}

/** Context box (world): the lab's footprint plus its surroundings. */
const CONTEXT = { xMin: -32, xMax: 32, zMin: LAB.zMin - 60, zMax: LAB.zMin + LAB.length + 60 };

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

/** Texture-free stand-in so exports stay small: name + colour + PBR scalars only. */
function plainMaterial(m: THREE.Material, tag: string): THREE.MeshStandardMaterial {
  const src = m as THREE.MeshStandardMaterial;
  const out = new THREE.MeshStandardMaterial({
    name: tag,
    color: src.color ? src.color.clone() : new THREE.Color(0xcccccc),
    roughness: typeof src.roughness === 'number' ? src.roughness : 1,
    metalness: typeof src.metalness === 'number' ? src.metalness : 0,
  });
  out.side = src.side;
  if (src.transparent) {
    out.transparent = true;
    out.opacity = src.opacity;
  }
  return out;
}

async function exportGroup(root: THREE.Object3D): Promise<string> {
  const buf = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false });
  if (!(buf instanceof ArrayBuffer)) throw new Error('GLTFExporter returned JSON, expected binary');
  return toBase64(buf);
}

/** Crown / height limits for the lab (the room is 5.6 m wide, the Deck-2 soffit at `cove y - 0.1`). */
const TREE_FIT = { maxCrown: 4.6, maxHeight: 5.2, maxAbsX: 2.6 } as const;

/**
 * The baked maple is ~6 m wide: it would push through the window wall. Scales it uniformly about its root (the asset's
 * origin, placed at the tree anchor) to the limits above, then slides it in x so no branch or leaf reaches |x| >= maxAbsX,
 * and checks the ceiling. Spike simplification: the vertex-baked irradiance stays valid enough at uniform scale and a
 * small shift; a production tree would be re-baked at its final size and position.
 */
function fitTreeToRoom(tree: THREE.Object3D, anchors: LabAnchors): void {
  tree.scale.setScalar(1);
  tree.position.set(...anchors.tree);
  tree.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(tree);
  const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const h = box.max.y - anchors.tree[1];
  const s = Math.min(1, TREE_FIT.maxCrown / w, TREE_FIT.maxHeight / h);
  tree.scale.setScalar(s);
  tree.updateMatrixWorld(true);
  box.setFromObject(tree);
  const lim = TREE_FIT.maxAbsX - 0.05;
  const dx = Math.min(Math.max(0, -lim - box.min.x), lim - box.max.x);
  tree.position.x += dx;
  tree.updateMatrixWorld(true);
  box.setFromObject(tree);
  const ceiling = anchors.cove[0]![0][1] - 0.1;
  if (box.min.x <= -TREE_FIT.maxAbsX || box.max.x >= TREE_FIT.maxAbsX || box.max.y >= ceiling) {
    throw new Error(`tree does not fit the lab: x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}, top ${box.max.y.toFixed(2)} (ceiling ${ceiling.toFixed(2)})`);
  }
  tree.userData.fit = { scale: s, dx, box: [box.min.toArray(), box.max.toArray()] };
}

export async function buildFlagshipLab(ctx: BuildContext): Promise<WorldModule> {
  const { group, meshes, anchors } = buildLabRoomSkeleton(ctx.materials);
  const query = new URLSearchParams(window.location.search);
  const ldr = query.get('labldr') === '1';
  const baseUrl = `${import.meta.env.BASE_URL}flagship/lab/`;
  // Baked mode needs a valid manifest (a missing file on the dev server answers 200 with index.html, hence the parse check);
  // once the manifest is valid, any load failure is a real error and propagates.
  let baked: (BakedRoom & { root: THREE.Group }) | null = null;
  if (query.get('labraw') !== '1') {
    let manifest = null;
    try {
      manifest = await loadManifest(baseUrl);
    } catch (e) {
      console.warn('flagship lab: no baked manifest, using the raw skeleton:', e);
    }
    if (manifest) {
      const room = await loadBakedRoom(ctx, baseUrl, { ldr, manifest });
      const [sofa, tree] = await Promise.all([
        loadBakedAsset(ctx, `${baseUrl}sofa.glb`, { vertexScale: manifest.vertexScale }),
        loadBakedAsset(ctx, `${baseUrl}tree.glb`, { vertexScale: manifest.vertexScale }),
      ]);
      // The bake exports the assets at the origin (irradiance baked in the placed pose): place them at the anchors again.
      // Blender rotates about +Z (up) by yaw, which is a rotation about three's +Y by the same angle.
      sofa.position.set(...anchors.sofa);
      sofa.rotation.y = anchors.sofaYaw;
      fitTreeToRoom(tree, anchors);
      const lights = buildLightSources(ctx, anchors);
      const root = new THREE.Group();
      root.name = 'flagshipLabBakedRoot';
      root.add(room.group, sofa, tree, lights.group);
      const envMaterials = [...room.envMaterials, ...lights.materials];
      sofa.traverse((o) => { if ((o as THREE.Mesh).isMesh) envMaterials.push((o as THREE.Mesh).material as THREE.MeshStandardMaterial); });
      tree.traverse((o) => { if ((o as THREE.Mesh).isMesh) envMaterials.push((o as THREE.Mesh).material as THREE.MeshStandardMaterial); });
      baked = { ...room, root, envMaterials };
    }
  }
  for (const m of meshes) {
    const glassy = m.userData.mat === 'glass';
    m.castShadow = !glassy;
    m.receiveShadow = !glassy;
  }

  const labExportGroup = (): THREE.Group => {
    const g = new THREE.Group();
    g.name = 'flagshipLab';
    for (const m of meshes) {
      const e = new THREE.Mesh(m.geometry, plainMaterial(m.material as THREE.Material, String(m.userData.mat)));
      e.name = m.name;
      e.userData = { ...m.userData };
      g.add(e);
    }
    return g;
  };

  const contextGroup = (): THREE.Group => {
    const g = new THREE.Group();
    g.name = 'flagshipContext';
    const bounds = new THREE.Box3(new THREE.Vector3(CONTEXT.xMin, -1e4, CONTEXT.zMin), new THREE.Vector3(CONTEXT.xMax, 1e4, CONTEXT.zMax));
    const tmp = new THREE.Box3();
    const world = new THREE.Matrix4();
    ctx.scene.updateMatrixWorld(true);
    const visibleChain = (o: THREE.Object3D): boolean => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    const backSided = (mat: THREE.Material | THREE.Material[]): boolean => (Array.isArray(mat) ? mat : [mat]).some((m) => m.side === THREE.BackSide);
    const opaque = (mat: THREE.Material | THREE.Material[]): boolean => {
      const list = Array.isArray(mat) ? mat : [mat];
      return list.every((m) => !m.transparent && m.blending !== THREE.AdditiveBlending && m.opacity >= 1);
    };
    const plainCache = new Map<string, THREE.MeshStandardMaterial>();
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const triBox = new THREE.Box3();
    /** Emits `geo` (transformed to world space), keeping only triangles whose bounds touch the context box. */
    const emit = (geo: THREE.BufferGeometry, matrix: THREE.Matrix4, mat: THREE.Material | THREE.Material[], name: string, whole: boolean): void => {
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      const uv = geo.getAttribute('uv');
      const idx = geo.index;
      const count = idx ? idx.count : pos.count;
      const op: number[] = [];
      const on: number[] = [];
      const ou: number[] = [];
      const nm = new THREE.Matrix3().getNormalMatrix(matrix);
      const n = new THREE.Vector3();
      for (let i = 0; i + 2 < count; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        va.fromBufferAttribute(pos, ia).applyMatrix4(matrix);
        vb.fromBufferAttribute(pos, ib).applyMatrix4(matrix);
        vc.fromBufferAttribute(pos, ic).applyMatrix4(matrix);
        if (!whole) {
          triBox.makeEmpty().expandByPoint(va).expandByPoint(vb).expandByPoint(vc);
          if (!triBox.intersectsBox(bounds)) continue;
        }
        // Exclusion volume: station geometry that intrudes into the lab (lamp arms through the walls...) must not
        // occlude the bake. Nothing is hidden at runtime; huge ground/roof triangles are kept (their centroid says
        // nothing about where their area is).
        if (insideLabExclusion((va.x + vb.x + vc.x) / 3, (va.y + vb.y + vc.y) / 3, (va.z + vb.z + vc.z) / 3) && Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va)) < 20) continue;
        for (const [v, k] of [[va, ia], [vb, ib], [vc, ic]] as const) {
          op.push(v.x, v.y, v.z);
          if (nor) {
            n.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize();
            on.push(n.x, n.y, n.z);
          }
          if (uv) ou.push(uv.getX(k), uv.getY(k));
        }
      }
      if (op.length === 0) return;
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(op, 3));
      if (on.length) gg.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3));
      if (ou.length) gg.setAttribute('uv', new THREE.Float32BufferAttribute(ou, 2));
      const m0 = Array.isArray(mat) ? mat[0]! : mat;
      let pm = plainCache.get(m0.uuid);
      if (!pm) {
        pm = plainMaterial(m0, m0.name || 'station');
        plainCache.set(m0.uuid, pm);
      }
      const out = new THREE.Mesh(gg, pm);
      out.name = name;
      g.add(out);
    };
    ctx.scene.traverse((o) => {
      if (o === group) return;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === group || p === baked?.root) return;
      const mesh = o as THREE.Mesh;
      if (!(mesh as { isMesh?: boolean }).isMesh || (mesh as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
      if (!visibleChain(o) || !opaque(mesh.material) || backSided(mesh.material)) return;
      const geo = mesh.geometry;
      if (!geo.getAttribute('position')) return;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const inst = mesh as unknown as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        const m = new THREE.Matrix4();
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, m);
          world.multiplyMatrices(inst.matrixWorld, m);
          tmp.copy(geo.boundingBox!).applyMatrix4(world);
          if (tmp.intersectsBox(bounds)) emit(geo, world, mesh.material, `${mesh.name || 'instanced'}#${i}`, true);
        }
        return;
      }
      tmp.copy(geo.boundingBox!).applyMatrix4(mesh.matrixWorld);
      if (tmp.intersectsBox(bounds)) emit(geo, mesh.matrixWorld, mesh.material, mesh.name || 'station', false);
    });
    return g;
  };

  const handle: FlagshipLabHandle = {
    mode: 'raw',
    exportGLB: () => exportGroup(labExportGroup()),
    exportContextGLB: () => exportGroup(contextGroup()),
    anchors: () => anchors,
    stats: () => {
      if (!baked) return { lightmapFormat: 'none', lightmapMB: 0, meshes: meshes.length };
      let bakedMeshes = 0;
      baked.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) bakedMeshes++; });
      const d = describeTexture(baked.lightmap);
      return {
        lightmapFormat: d.format,
        lightmapMB: Math.round(d.mb * 100) / 100,
        meshes: bakedMeshes,
        lightmapSize: `${d.width}x${d.height}`,
        lightmapMipLevels: d.levels,
        lightmapColorSpace: baked.lightmap.colorSpace || 'none',
        variant: ldr ? 'ldr' : 'hdr',
      };
    },
  };
  if (baked) handle.mode = 'baked';
  window.__flagshipLab = handle;

  /** One CubeCamera capture at the void centre -> PMREM -> `envMap` on the lab's baked materials only (never scene.environment). */
  const finalize = (c: BuildContext): void => {
    if (!baked) return;
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter });
    const cam = new THREE.CubeCamera(0.1, 400, rt);
    cam.position.set(0, anchors.sofa[1] + 2.0, LAB.zMin + 4.5);
    c.scene.add(cam);
    cam.updateMatrixWorld(true);
    const pmrem = new THREE.PMREMGenerator(c.renderer);
    let env: THREE.WebGLRenderTarget | null = null;
    // two passes = one bounce: the second capture already reflects the first environment on the room's own surfaces
    for (let pass = 0; pass < 2; pass++) {
      cam.update(c.renderer, c.scene);
      env?.dispose();
      env = pmrem.fromCubemap(rt.texture);
      for (const m of baked.envMaterials) {
        m.envMap = env.texture;
        m.needsUpdate = true;
      }
    }
    c.scene.remove(cam);
    rt.dispose();
    pmrem.dispose();
  };

  return { name: 'flagshipLab', object: baked ? baked.root : group, finalize: baked ? finalize : undefined };
}
