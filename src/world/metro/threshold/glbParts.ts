import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary, MaterialName } from '../../../core/types';
import { excludeDirectionalLight } from '../../../lighting/sunMask';
import { installSharedVoidLight } from '../voidLight';
import { tagThresholdEnv } from '../../../lighting/looks';

/**
 * Helpers for turning the Blender GLB nodes of public/metro/** into scene meshes. Materials are keyed off the node's `userData.mat`
 * (glTF extras `mat`) and come from the runtime material library.
 */

export interface MatPart { mat: string; geo: THREE.BufferGeometry }

const triCountOf = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
export { triCountOf };

/**
 * The node's meshes grouped by `userData.mat`, each group merged into ONE indexed geometry in the node's local frame. Attributes:
 * position, normal, uv (zeros where the GLB has none, so groups stay mergeable) and, with `keepColor`, a 3-component `color`.
 */
export function partsByMat(node: THREE.Object3D, keepColor = false): MatPart[] {
  node.updateWorldMatrix(true, true);
  const inv = node.matrixWorld.clone().invert();
  const byMat = new Map<string, THREE.BufferGeometry[]>();
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = String(m.userData.mat ?? '');
    if (!mat) throw new Error(`threshold assets: mesh "${m.name}" of "${node.name}" has no material name (extras.mat)`);
    const src = m.geometry;
    const g = new THREE.BufferGeometry();
    const pos = src.getAttribute('position');
    g.setAttribute('position', pos.clone());
    if (src.getAttribute('normal')) g.setAttribute('normal', src.getAttribute('normal').clone());
    g.setAttribute('uv', src.getAttribute('uv') ? src.getAttribute('uv').clone() : new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    if (keepColor) {
      const c = src.getAttribute('color');
      const arr = new Float32Array(pos.count * 3).fill(1);
      if (c) for (let i = 0; i < pos.count; i++) { arr[i * 3] = c.getX(i); arr[i * 3 + 1] = c.getY(i); arr[i * 3 + 2] = c.getZ(i); }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    g.setIndex(src.index ? src.index.clone() : [...Array(pos.count).keys()]);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
    const list = byMat.get(mat) ?? [];
    list.push(g);
    byMat.set(mat, list);
  });
  return [...byMat].map(([mat, geos]) => ({ mat, geo: geos.length === 1 ? geos[0]! : mergeGeometries(geos, false)! }));
}

/** A copy of `geo` moved by `m` (all attributes kept). */
export function placed(geo: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  return geo.clone().applyMatrix4(m);
}

/**
 * A library material cloned for the void: no sun (the void has no sun), the library's shader hooks (anti-tiling, stone darkening) kept,
 * and optionally the shared analytic void light. Metals and glass read the environment only (`voidLight: false`).
 */
export function voidMaterial(lib: MaterialLibrary, name: string, opts: { voidLight?: boolean; tag?: string; thrEnv?: boolean } = {}): THREE.MeshStandardMaterial {
  const src = lib.get(name as MaterialName) as THREE.MeshStandardMaterial;
  const c = src.clone();
  c.name = `${opts.tag ?? 'thr'}:${name}`;
  // Material.clone does not carry the shader hooks (antiTile, darkenStone, vertexGlow)
  c.onBeforeCompile = src.onBeforeCompile;
  c.customProgramCacheKey = src.customProgramCacheKey;
  if (opts.voidLight) installSharedVoidLight(c, `thr:${name}`);
  excludeDirectionalLight(c);
  if (opts.thrEnv) tagThresholdEnv(c);
  return c;
}
