// Node side of the interior geometry: a texture-less material library and the list of meshes a bake covers.
import * as THREE from 'three';
import type { MaterialLibrary } from '../../src/core/types';
import type { SectionBuild } from '../../src/flagship/interior/section';

export const nodeLib: MaterialLibrary = {
  get: (name) => new THREE.MeshStandardMaterial(name === 'glass' ? { name, transparent: true, opacity: 0.2 } : { name }),
  tileSize: () => 1,
  applyWorldUVs: (g) => {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    return geo;
  },
  ready: Promise.resolve(),
  estimatedTextureMB: () => 0,
};

/** Baked meshes in build order: everything tagged, except glass. Must match SectionLights.fill (sectionLight.ts). */
export const bakeMeshes = (b: SectionBuild): THREE.Mesh[] =>
  b.meshes.filter((m) => ['lightmap', 'vertex', 'leaf'].includes(String(m.userData.bake)) && !(m.material as THREE.Material).transparent && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial);

const IDENTITY = new THREE.Matrix4();
/** Same as sectionLight.ts hashInput (which cannot load in node: it pulls in Vite's asset glob). */
export const bakeHashInput = (m: THREE.Mesh): { name: string; bake: string; position: ArrayLike<number>; matrix?: ArrayLike<number> } => {
  const inst = m as THREE.InstancedMesh;
  if (m.matrixAutoUpdate) m.updateMatrix();
  const own = m.matrix.equals(IDENTITY) ? [] : m.matrix.elements;
  const each = inst.isInstancedMesh ? inst.instanceMatrix.array.subarray(0, inst.count * 16) : [];
  return { name: m.name, bake: String(m.userData.bake), position: m.geometry.getAttribute('position').array, ...(own.length || each.length ? { matrix: [...own, ...each] } : {}) };
};
