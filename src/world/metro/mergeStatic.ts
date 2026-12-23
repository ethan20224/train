import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges the named static opaque meshes of `root` per shared material (and per shadow / draw-order setting) into one mesh each, in world
 * space. For structure that several modules build with the same kit material: one draw call instead of one per module. Throws on a name
 * that is missing or that does not end up merged with another, so the list cannot go stale silently.
 */
export function mergeStaticMeshes(root: THREE.Object3D, names: readonly string[]): void {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert(), m4 = new THREE.Matrix4();
  const groups = new Map<string, THREE.Mesh[]>();
  for (const name of names) {
    const found: THREE.Mesh[] = [];
    root.traverse((o) => { if (o.name === name) found.push(o as THREE.Mesh); });
    if (found.length !== 1) throw new Error(`mergeStaticMeshes: ${found.length} meshes named "${name}"`);
    const m = found[0]!, mat = m.material as THREE.Material;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || mat.transparent || m.children.length > 0) throw new Error(`mergeStaticMeshes: "${name}" is not a plain opaque mesh`);
    const key = [mat.uuid, m.castShadow, m.receiveShadow, m.renderOrder, m.frustumCulled, m.visible, JSON.stringify(m.userData)].join('|');
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) throw new Error(`mergeStaticMeshes: nothing to merge "${list[0]!.name}" with`);
    const indexed = list.every((m) => m.geometry.index);
    const shared = Object.keys(list[0]!.geometry.attributes).filter((a) => list.every((m) => m.geometry.getAttribute(a)));
    const flat = list[0]!.material as THREE.MeshBasicMaterial, unlit = flat.isMeshBasicMaterial === true && !flat.map;
    const geos = list.map((m) => {
      const g = indexed || !m.geometry.index ? m.geometry.clone() : m.geometry.toNonIndexed();
      for (const a of Object.keys(g.attributes)) {
        if (shared.includes(a)) continue;
        if (!unlit || a === 'color') throw new Error(`mergeStaticMeshes: "${m.name}" has an extra attribute "${a}"`);
        g.deleteAttribute(a); // plain emitters read positions only
      }
      return g.applyMatrix4(m4.multiplyMatrices(toRoot, m.matrixWorld));
    });
    const geo = mergeGeometries(geos, false);
    if (!geo) throw new Error(`mergeStaticMeshes: cannot merge ${list.map((m) => m.name).join(', ')}`);
    const first = list[0]!, out = new THREE.Mesh(geo, first.material);
    out.name = list.map((m) => m.name).join('+');
    out.userData = first.userData;
    out.castShadow = first.castShadow; out.receiveShadow = first.receiveShadow;
    out.renderOrder = first.renderOrder; out.frustumCulled = first.frustumCulled;
    for (const m of list) { m.removeFromParent(); m.geometry.dispose(); }
    root.add(out);
  }
}
