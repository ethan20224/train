import * as THREE from 'three';
import { CONCOURSE, VAULT } from '../layout';

/**
 * The Grand Hall's own reflection capture. Hall materials tagged with `tagHallEnv` look the capture up from where each fragment stands,
 * projected onto the real room (floor, four walls, barrel vault), so polished stone mirrors the actual windows and vault. The scene-wide
 * environment is one infinitely distant cube taken near the north arches: on a floor this size it can only read as a blur or a wrong picture.
 */
export const HALL_CAPTURE = [0, 12, 31] as const;
/** Free-standing things project onto the walls behind them: objects with this userData flag stay out of the hall capture. */
export const NO_HALL_CAPTURE = 'noHallCapture';

const g = (n: number): string => n.toFixed(3);

/** `hallRoomHit(p, d)`: distance from `p` (inside the hall) along unit `d` to the floor, a wall or the vault. */
export const HALL_ROOM_GLSL = /* glsl */ `
float hallRoomHit(vec3 p, vec3 d) {
  vec3 s = vec3(d.x < 0.0 ? -1.0 : 1.0, 1.0, d.z < 0.0 ? -1.0 : 1.0);
  float tz = ((d.z < 0.0 ? ${g(CONCOURSE.zMin)} : ${g(CONCOURSE.zMax)}) - p.z) / (s.z * max(abs(d.z), 1e-4));
  float tx = (s.x * ${g(CONCOURSE.xMax)} - p.x) / (s.x * max(abs(d.x), 1e-4));
  if (d.y < 0.0) return max(min(min(tx, tz), -p.y / d.y), 0.0);
  if (p.y + d.y * tx > ${g(VAULT.springlineY)}) {
    vec2 o = p.xy - vec2(0.0, ${g(VAULT.springlineY)});
    float a = max(dot(d.xy, d.xy), 1e-5), b = dot(o, d.xy), c = dot(o, o) - ${g(VAULT.radius * VAULT.radius)};
    tx = (sqrt(max(b * b - a * c, 0.0)) - b) / a;
  }
  return max(min(tx, tz), 0.0);
}
`;

const LOOKUP = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );';

function hallEnvPars(): string {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  if (!chunk.includes(LOOKUP)) throw new Error('hallEnv: envmap chunk changed');
  return `#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
${HALL_ROOM_GLSL}
vec3 hallRoomDir(vec3 d) {
  vec3 p = ((vec4(-vViewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
  return normalize(p + d * hallRoomHit(p, d) - vec3(${HALL_CAPTURE.map(g).join(', ')}));
}
#endif
${chunk.replace(LOOKUP, 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * hallRoomDir( reflectVec ), roughness );')}`;
}

/**
 * Share of the scene-wide fill (sky hemisphere + light probe) hall materials take, as a colour. The capture above already carries the
 * room's warm bounce, so full fill on top flattens the stone and drowns the sun pools; the cool bias keeps shade from going brown next to
 * the gold. The fill lights themselves also serve the metro, so they stay as they are.
 */
export const hallFill = { value: new THREE.Color(0.66, 0.69, 0.82) };
/** Finish of the inlaid floor, shared by its material (hallKit) and the reflection pass, which must weigh the capture identically. */
export const FLOOR_POLISH = { roughness: 0.11, f0: 0.06 } as const;
const FILL_AT = '#include <lights_fragment_maps>';

const CAPTURE_SIZE = 512;
const tagged = new Set<THREE.MeshStandardMaterial>();
let placeholder: THREE.WebGLRenderTarget | null = null;

/**
 * Gives tagged materials a black environment in the capture's exact format before anything compiles, so each compiles once instead of
 * once without an environment and again after the capture. Call before the first `tagHallEnv`.
 */
export function primeHallEnv(renderer: THREE.WebGLRenderer): void {
  if (placeholder) return;
  const rt = new THREE.WebGLCubeRenderTarget(CAPTURE_SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const pmrem = new THREE.PMREMGenerator(renderer);
  placeholder = pmrem.fromCubemap(rt.texture);
  pmrem.dispose();
  rt.dispose();
}

/** Opts a hall material into the hall capture. Call at build time (before the lighting module finalizes). */
export function tagHallEnv<T extends THREE.MeshStandardMaterial>(mat: T): T {
  if (tagged.has(mat)) return mat;
  tagged.add(mat);
  mat.envMap = placeholder?.texture ?? null;
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uHallFill = hallFill;
    shader.fragmentShader = `uniform vec3 uHallFill;\n${shader.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', hallEnvPars())
      .replace(FILL_AT, `#if defined( RE_IndirectDiffuse )\n  irradiance *= uHallFill;\n#endif\n${FILL_AT}`)}`;
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|hallEnv`;
  return mat;
}

/**
 * Two captures (the second sees the first bounce) from HALL_CAPTURE. Every tagged material takes the filtered result; the raw cube is
 * returned for the floor-reflection pass (lighting/godrays.ts). Runs once, in the lighting module's finalize.
 */
export function captureHallEnv(renderer: THREE.WebGLRenderer, scene: THREE.Scene, pmrem: THREE.PMREMGenerator): THREE.CubeTexture | null {
  if (tagged.size === 0) return null;
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.userData[NO_HALL_CAPTURE] && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });
  const rt = new THREE.WebGLCubeRenderTarget(CAPTURE_SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.2, 2800, rt);
  cam.position.set(...HALL_CAPTURE);
  scene.add(cam);
  cam.updateMatrixWorld(true);
  let env: THREE.WebGLRenderTarget | null = null;
  for (let pass = 0; pass < 2; pass++) {
    cam.update(renderer, scene);
    const next = pmrem.fromCubemap(rt.texture);
    for (const m of tagged) m.envMap = next.texture;
    env?.dispose();
    env = next;
  }
  placeholder?.dispose();
  placeholder = null;
  scene.remove(cam);
  for (const o of hidden) o.visible = true;
  return rt.texture;
}
