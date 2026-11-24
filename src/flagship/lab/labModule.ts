import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { BuildContext, WorldModule } from '../../core/types';
import { LAB, buildLabRoomSkeleton, insideLabExclusion, type LabAnchors } from './labRoom';

/**
 * Flagship lab module (phase-0 spike). Enabled by `?lab=flagship` or any `?cam=lab*` preset; `&labraw=1` forces the
 * code skeleton with live light (the only mode so far). Debug / pipeline handle: `window.__flagshipLab`.
 */

export interface FlagshipLabHandle {
  mode: 'raw' | 'baked';
  /** Binary glTF (base64) of the lab group only; every mesh keeps `userData.mat` in its node `extras`. */
  exportGLB(): Promise<string>;
  /** Binary glTF (base64) of the opaque station meshes around the lab (instances expanded), for bounce context. Triangles whose centroid lies inside the lab's interior volume + 0.3 m are dropped (`insideLabExclusion`). */
  exportContextGLB(): Promise<string>;
  anchors(): LabAnchors;
  stats(): { lightmapFormat: string; lightmapMB: number; meshes: number };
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

export async function buildFlagshipLab(ctx: BuildContext): Promise<WorldModule> {
  const { group, meshes, anchors } = buildLabRoomSkeleton(ctx.materials);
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
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === group) return;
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
    stats: () => ({ lightmapFormat: 'none', lightmapMB: 0, meshes: meshes.length }),
  };
  window.__flagshipLab = handle;

  return { name: 'flagshipLab', object: group };
}
