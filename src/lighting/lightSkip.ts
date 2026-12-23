import * as THREE from 'three';
import { stripBlock } from './sunMask';

/**
 * Exact shortcuts for three's per-fragment light loops. Neither changes a pixel; both skip BRDF work whose result is zero.
 */

const POINT_MARKER = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
const SPOT_MARKER = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )';
const INCLUDE = '#include <lights_fragment_begin>';
const RE_CALL = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const DIR_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';

/**
 * three runs the full BRDF for every light on every fragment, also where the light is out of range, outside its cone or behind the
 * surface. Patches `lights_fragment_begin` so those lights are skipped (and the directional shadow lookup with them). The facing test is
 * limited to the standard BRDF without clearcoat, whose every direct term is multiplied by dot(N, L).
 * Call once, before any material compiles.
 */
export function installLightSkips(): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  const src = chunks.lights_fragment_begin!;
  if (src.includes('LIGHT_REACHES')) return;
  if (!src.includes(RE_CALL) || !src.includes(DIR_INFO)) throw new Error('lightSkip: lights_fragment_begin changed');
  chunks.lights_fragment_begin = `
#if defined( STANDARD ) && ! defined( USE_CLEARCOAT )
	#define LIGHT_REACHES ( directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0 )
#else
	#define LIGHT_REACHES directLight.visible
#endif
${src.split(RE_CALL).join(`if ( LIGHT_REACHES ) { ${RE_CALL} }`).replace(DIR_INFO, `${DIR_INFO}\n\t\tdirectLight.visible = LIGHT_REACHES;`)}`;
}

/** `mat` without the point and spot light loops. The scene's light count is unchanged, so no other program recompiles. */
function excludeLocalLights(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    // an earlier hook (excludeDirectionalLight) may have inlined the chunk already
    const text = shader.fragmentShader.replace(INCLUDE, () => THREE.ShaderChunk.lights_fragment_begin);
    shader.fragmentShader = stripBlock(stripBlock(text, POINT_MARKER), SPOT_MARKER);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|noLocalLights`;
  mat.needsUpdate = true;
}

const box = new THREE.Box3();
const corner = new THREE.Vector3();
const pos = new THREE.Vector3();
const dir = new THREE.Vector3();

/** World bounds of everything a mesh can cover. Instanced meshes use their bounding sphere, which their modules pad for moving instances. */
function worldBounds(mesh: THREE.Mesh, out: THREE.Box3): THREE.Box3 {
  const im = mesh as THREE.InstancedMesh;
  if (im.isInstancedMesh) {
    if (!im.boundingSphere) im.computeBoundingSphere();
    return im.boundingSphere!.getBoundingBox(out).applyMatrix4(mesh.matrixWorld);
  }
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  return out.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
}

/** False only when the light certainly adds nothing inside `b`: beyond its range, or entirely behind a spot's emitting half-space. */
function canReach(light: THREE.PointLight | THREE.SpotLight, b: THREE.Box3): boolean {
  light.getWorldPosition(pos);
  if (light.distance > 0 && b.distanceToPoint(pos) >= light.distance) return false;
  const spot = light as THREE.SpotLight;
  if (!spot.isSpotLight || spot.angle >= Math.PI / 2) return true;
  spot.target.getWorldPosition(dir).sub(pos);
  corner.set(dir.x > 0 ? b.max.x : b.min.x, dir.y > 0 ? b.max.y : b.min.y, dir.z > 0 ? b.max.z : b.min.z);
  return corner.sub(pos).dot(dir) > 0;
}

/**
 * Drops the point and spot light loops from every standard material whose meshes none of those lights can reach: the hall's bounce spots
 * point up from its floor and the hotel glows have an 11 m range, so nearly the whole metro qualifies. Call after the world is built
 * (matrices current) and before it compiles. Movers must not travel into a light's reach from the position they are built at.
 */
export function excludeUnreachableLocalLights(scene: THREE.Scene): { stripped: string[]; kept: string[] } {
  const lights: Array<THREE.PointLight | THREE.SpotLight> = [];
  scene.traverse((o) => { if ((o as THREE.PointLight).isPointLight || (o as THREE.SpotLight).isSpotLight) lights.push(o as THREE.PointLight); });
  const reached = new Map<THREE.Material, boolean>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || reached.get(m)) continue;
      worldBounds(mesh, box);
      reached.set(m, !box.isEmpty() && lights.some((l) => canReach(l, box)));
    }
  });
  const stripped: string[] = [], kept: string[] = [];
  for (const [m, hit] of reached) {
    (hit ? kept : stripped).push(m.name);
    if (!hit) excludeLocalLights(m);
  }
  return { stripped, kept };
}
