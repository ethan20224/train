import * as THREE from 'three';

/** An instanced mesh without its material, as the farm hands it over. */
export interface InstancedShape { geometry: THREE.BufferGeometry; matrices: Float32Array; flags: { cast: boolean; receive: boolean; culled: boolean; data: Record<string, unknown> } }
export const instancedShape = (m: THREE.InstancedMesh): InstancedShape => ({
  geometry: m.geometry, matrices: m.instanceMatrix.array as Float32Array, flags: { cast: m.castShadow, receive: m.receiveShadow, culled: m.frustumCulled, data: m.userData },
});
export function instancedMesh(s: InstancedShape, material: THREE.Material, name: string): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(s.geometry, material, s.matrices.length / 16);
  (m.instanceMatrix.array as Float32Array).set(s.matrices);
  m.instanceMatrix.needsUpdate = true;
  m.name = name; m.castShadow = s.flags.cast; m.receiveShadow = s.flags.receive; m.frustumCulled = s.flags.culled; Object.assign(m.userData, s.flags.data);
  return m;
}
