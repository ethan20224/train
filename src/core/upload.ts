import * as THREE from 'three';

let target: THREE.WebGLRenderTarget | null = null, plain: THREE.MeshBasicMaterial | null = null;
/**
 * Sends the buffers of everything below `root` to the GPU without showing it: drawn once into a single pixel with one plain material, so
 * nothing is compiled for it either. Visibility, culling and materials are as they were afterwards.
 */
export function uploadBuffers(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera): void {
  target ??= new THREE.WebGLRenderTarget(1, 1);
  plain ??= new THREE.MeshBasicMaterial({ name: 'uploadOnly' });
  const held: Array<{ o: THREE.Mesh; material: THREE.Material | THREE.Material[]; culled: boolean }> = [];
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    held.push({ o: m, material: m.material, culled: m.frustumCulled });
    m.frustumCulled = false;
    m.material = Array.isArray(m.material) ? m.material.map(() => plain!) : plain!;
  });
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(root, camera);
  renderer.setRenderTarget(prev);
  for (const { o, material, culled } of held) { o.material = material; o.frustumCulled = culled; }
}
