import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { BuildContext } from '../../core/types';

/**
 * Blender-made Meridian Deep assets (public/metro/**). Every GLB node keeps its Blender name in `userData.name` (GLTFLoader strips
 * colons from `Object3D.name`), and every mesh carries the runtime material name in `userData.mat`.
 */
export interface MetroAssets {
  /** The named top-level node (e.g. `gate:cabinet`). Throws with the name if it is missing. */
  node(name: string): THREE.Object3D;
}

const FILES = [
  'metro/threshold/gate.glb',
  'metro/threshold/rib.glb',
  'metro/threshold/bench.glb',
  'metro/threshold/newel.glb',
  'metro/threshold/oculus_controls.glb',
  'metro/threshold/oculus_interior.glb',
];

export async function loadMetroAssets(ctx: BuildContext): Promise<MetroAssets> {
  const base = import.meta.env.BASE_URL;
  const ktx2 = new KTX2Loader().setTranscoderPath(`${base}basis/`).detectSupport(ctx.renderer);
  const loader = new GLTFLoader().setKTX2Loader(ktx2);
  const nodes = new Map<string, THREE.Object3D>();
  try {
    const gltfs = await Promise.all(FILES.map((f) => loader.loadAsync(`${base}${f}`)));
    for (const gltf of gltfs) {
      for (const child of gltf.scene.children) nodes.set(String(child.userData.name ?? child.name), child);
    }
  } finally {
    ktx2.dispose();
  }
  return {
    node(name: string): THREE.Object3D {
      const n = nodes.get(name);
      if (!n) throw new Error(`metro asset node "${name}" is missing (have: ${[...nodes.keys()].join(', ')})`);
      return n;
    },
  };
}
