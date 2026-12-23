import * as THREE from 'three';
import { gaslit, ghostEnvironment, type Rig } from './light';
import { propMaterial, tileMaterial } from './tile';
import { packedAttribute, storedSize, vertexKind } from './unpack';

/** The station's materials. Made (and compiled, with a stand-in triangle each) while the world loads: about a dozen small programs. */
export type GhostMaterialName = 'black' | 'vault' | 'wall' | 'floor' | 'props' | 'carOuter' | 'carInner' | 'carGlass' | 'prints' | 'carPrints' | 'flags' | 'passageWall' | 'passageFloor' | 'passageProps' | 'passagePrints' | 'history';
export type GhostMaterials = Record<GhostMaterialName, THREE.Material>;

export function createGhostMaterials(renderer: THREE.WebGLRenderer): GhostMaterials {
  const env = ghostEnvironment(renderer), blank = document.createElement('canvas');
  blank.width = blank.height = 4;
  const map = new THREE.CanvasTexture(blank); // replaced by the atlas once it is drawn
  map.colorSpace = THREE.SRGBColorSpace;
  const print = (rig: Rig): THREE.MeshStandardMaterial => gaslit(new THREE.MeshStandardMaterial({ name: `ghostPrints_${rig}`, map, roughness: 0.72, envMap: env, envMapIntensity: rig === 'hall' ? 1 : 0.6 }), { rig, car: rig === 'car', key: 'print' });
  const props = propMaterial('hall', env);
  props.side = THREE.DoubleSide; // cups, hats, lampshades: open shells
  // bunting: thin wool, a little light coming through from behind, no gloss
  const flags = gaslit(new THREE.MeshStandardMaterial({ name: 'ghostFlags', map, roughness: 0.95, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.8 }), { rig: 'hall', key: 'flag' });
  return {
    black: new THREE.MeshBasicMaterial({ name: 'ghostBackdrop', color: 0x000000, fog: false }),
    vault: tileMaterial('vault', 'hall', env), wall: tileMaterial('wall', 'hall', env), floor: tileMaterial('platform', 'hall', env),
    props, carOuter: propMaterial('hall', env, true), carInner: propMaterial('car', env),
    carGlass: gaslit(new THREE.MeshStandardMaterial({ name: 'ghostCarGlass', color: 0x2a2018, roughness: 0.07, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMap: env, envMapIntensity: 2.2 }), { rig: 'hall', car: true, key: 'glass' }),
    prints: print('hall'), history: print('hall'), carPrints: print('car'), flags, passagePrints: print('passage'),
    passageWall: tileMaterial('wall', 'passage', env), passageFloor: tileMaterial('floor', 'passage', env), passageProps: propMaterial('passage', env),
  };
}

/** One speck per material with the same vertex layout as the real meshes, for the loading-time shader warm-up. */
export function warmUpSpecks(m: GhostMaterials): THREE.Mesh[] {
  return Object.values(m).map((mat) => {
    const g = new THREE.BufferGeometry();
    const prop = (mat as THREE.MeshStandardMaterial).vertexColors;
    for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ...(prop ? [['color', 3], ['aSurf', 4]] as const : [])] as const) {
      const kind = vertexKind(name, prop), size = storedSize(n, kind), T = { f32: Float32Array, f16: Uint16Array, i8n: Int8Array }[kind];
      g.setAttribute(name, packedAttribute(new T(3 * size), size, kind));
    }
    const o = new THREE.Mesh(g, mat);
    o.name = 'ghostWarmUp'; o.frustumCulled = false; o.userData.noShadow = true;
    return o;
  });
}
