import * as THREE from 'three';

/**
 * Shader preparation at boot. A program is keyed by the material, the output it is drawn into and whether it has an environment map, so a
 * scene that is captured, reflected and shown can need three or four programs per material, each linked while the main thread waits. Here
 * every variant the station draws is handed to the driver at once, and the driver links them side by side (KHR_parallel_shader_compile).
 */

const blacks = new Map<number, THREE.WebGLRenderTarget>();
/**
 * A black environment in the exact format of a filtered capture of `face` px cubes. Reflections of nothing cost nothing and add exactly
 * zero, and a material that has one compiles the program it will keep, instead of one without an environment and another afterwards.
 */
export function blackEnv(renderer: THREE.WebGLRenderer, face: 256 | 512): THREE.Texture {
  let rt = blacks.get(face);
  if (!rt) {
    const cube = new THREE.WebGLCubeRenderTarget(face, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter });
    const pmrem = new THREE.PMREMGenerator(renderer);
    rt = pmrem.fromCubemap(cube.texture);
    rt.texture.name = `blackEnv${face}`;
    pmrem.dispose();
    cube.dispose();
    blacks.set(face, rt);
  }
  return rt.texture;
}
/** Once every capture has been taken nothing refers to the black environments any more. */
export function disposeBlackEnvs(): void {
  for (const rt of blacks.values()) rt.dispose();
  blacks.clear();
}

/** What of an object, besides its material, goes into the program three picks for it. */
const shape = (o: THREE.Object3D): string => {
  const g = (o as THREE.Mesh).geometry, i = o as THREE.InstancedMesh;
  return [o.type, !!i.isInstancedMesh, !!i.instanceColor, g?.attributes.color?.itemSize, !!g?.attributes.tangent, !!g?.morphAttributes.position, !!g?.attributes.normal, !!g?.attributes.uv].join();
};
/** The drawables below `root`, one for each different program. */
function samples(root: THREE.Object3D, pick: (m: THREE.Material) => boolean): THREE.Object3D[] {
  const seen = new Set<string>(), out: THREE.Object3D[] = [];
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat) return;
    let fresh = false;
    for (const m of Array.isArray(mat) ? mat : [mat]) { const k = `${m.uuid}|${shape(o)}`; if (!seen.has(k) && pick(m)) { seen.add(k); fresh = true; } }
    if (fresh) out.push(o);
  });
  return out;
}

/**
 * Hands the driver every program the materials below `root` need to be drawn into the current render target with the lights and environment
 * of `scene`: both passes of double-sided glass, and the single pass of the AO's glass mask. Returns at once (see `programsReady`).
 */
export function startPrograms(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, pick: (m: THREE.Material) => boolean = () => true): void {
  const list = samples(root, pick), glass = new Set<THREE.Material>();
  for (const o of list) for (const m of [(o as THREE.Mesh).material].flat()) if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) glass.add(m);
  // `compile` only walks what it is given: a stand-in root hands it the picked objects, their world stays as it is
  const compile = (objects: readonly THREE.Object3D[]): void => {
    if (!objects.length) return;
    const stand = new THREE.Object3D();
    stand.traverse = (fn) => { for (const o of objects) fn(o); };
    stand.traverseVisible = () => undefined;
    renderer.compile(stand, camera, scene);
  };
  compile(list);
  for (const m of glass) m.forceSinglePass = true;
  compile(list.filter((o) => [(o as THREE.Mesh).material].flat().some((m) => glass.has(m))));
  for (const m of glass) m.forceSinglePass = false;
}

/** Resolves when the driver has linked every program handed to it so far. The main thread stays free meanwhile. */
export async function programsReady(renderer: THREE.WebGLRenderer): Promise<void> {
  // `isReady` is a call into the driver: ask about one program until it is there, not about all of them every time
  for (const p of [...(renderer.info.programs ?? [])] as unknown as Array<{ isReady(): boolean; program?: WebGLProgram }>) {
    while (p.program !== undefined && !p.isReady()) await new Promise((r) => setTimeout(r, 4));
  }
}
