import * as THREE from 'three';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { stripBlock, stripDirectionalBlock } from '../../../lighting/sunMask';
import { DOOR_DIR, EAST_X, PASSAGE_LINE, WEST_X, doorPoint } from './plan';

/**
 * Gaslight for the Ghost Station. No three.js lights: they would join every material's light loop and recompile the world. Its materials
 * drop all scene lights and ambient (the hall's sun, sky and probe do not reach a sealed vault) and evaluate its own lamps instead, with
 * the full standard BRDF, so glaze, varnish and bronze show real highlights. The hall's lamps repeat along z, so a fragment evaluates
 * only the seven around it, faded so the hand-over is seamless. The wooden car and the platform edge cast soft analytic shadows.
 */

/** Lamp mantles: wall brackets at every rib but the ends, pendants down the axis. */
export const BRACKETS = { x: [WEST_X + 0.42, EAST_X - 0.42] as readonly number[], y: -7.86, ribs: [1, 2, 3, 4, 5, 6, 7, 8, 9] as readonly number[] } as const;
export const PENDANTS = { y: -6.42, z0: G.zMin + 3, pitch: 12, count: 5 } as const;
/** Flame height per rib (index 0..10), west and east: old burners never matched, and two are out. */
export const BRACKET_LEVEL: readonly [readonly number[], readonly number[]] = [
  [0, 1, 0.8, 0.95, 1, 0, 0.9, 1, 0.75, 0.9, 0],
  [0, 0.95, 1, 0.85, 1, 0.9, 1, 0.8, 1, 0.95, 0],
];
const along = (k: number, t: number): readonly [number, number] => { const a = PASSAGE_LINE[k]!, b = PASSAGE_LINE[k + 1]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
/** Side of the passage its lamps hang on: east, a hand's breadth off the wall. */
const passLamp = (t: number): readonly [number, number, number] => {
  const a = PASSAGE_LINE[1]!, b = PASSAGE_LINE[2]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, z] = along(1, t);
  const o = G.passage.half - 0.26;
  return [x + ((b[1] - a[1]) / L) * o, G.y + 1.72, z - ((b[0] - a[0]) / L) * o];
};
export const PASSAGE_LAMPS: ReadonlyArray<readonly [number, number, number]> = [passLamp(0.24), passLamp(0.58), passLamp(0.92), ...[doorPoint(G.passage.rBend + G.passage.half - 0.27)].map(([x, z]) => [x, G.y + 1.98, z] as const)];
/** Rotation of each passage bracket: the last hangs opposite the door. */
export const PASSAGE_LAMP_WALL = { dir: DOOR_DIR, index: 3 } as const;
export const CAR_LAMPS: ReadonlyArray<readonly [number, number, number]> = [2.6, 7.5, 12.4].map((d) => [(G.car.xMin + G.car.xMax) / 2, G.y + 2.3, G.car.zMin + d] as const);

export type Rig = 'hall' | 'passage' | 'car';
/** Linear colour of a gas mantle, and its strength per lamp kind (radiant intensity in scene units). */
export const GAS = { color: [1, 0.53, 0.2] as const, bracket: 8.5, pendant: 21, post: 15, passage: 3.4, car: 5.2 } as const;

const f = (n: number): string => { const s = n.toFixed(4); return s; };
const v3s = (p: readonly number[]): string => `vec3(${p.map(f).join(', ')})`;

const HALL = /* glsl */ `
const float GH_W[11] = float[11](${BRACKET_LEVEL[0].map(f).join(', ')});
const float GH_E[11] = float[11](${BRACKET_LEVEL[1].map(f).join(', ')});
/** Lamp i (0..6) near P: position and strength (0 at its reach). */
vec4 ghLamp(int i, vec3 P) {
  if (i < 4) {
    float k = floor((P.z - ${f(G.zMin)}) / ${f(G.bay)}) + float(i / 2);
    if (k < 0.5 || k > 9.5) return vec4(0.0);
    float z = ${f(G.zMin)} + k * ${f(G.bay)}, w = (P.z - z) / ${f(G.bay)};
    w = max(0.0, 1.0 - w * w);
    bool east = (i & 1) == 1;
    return vec4(east ? ${f(BRACKETS.x[1]!)} : ${f(BRACKETS.x[0]!)}, ${f(BRACKETS.y)}, z, ${f(GAS.bracket)} * w * w * (east ? GH_E[int(k)] : GH_W[int(k)]));
  }
  if (i == 6) {
    vec3 L = P.z < ${f((G.zMin + G.zMax) / 2)} ? ${v3s([G.posts[0]![0], G.postLampY, G.posts[0]![1]])} : ${v3s([G.posts[1]![0], G.postLampY, G.posts[1]![1]])};
    float w = max(0.0, 1.0 - dot(L - P, L - P) / 144.0);
    return vec4(L, ${f(GAS.post)} * w * w);
  }
  float k = floor((P.z - ${f(PENDANTS.z0)}) / ${f(PENDANTS.pitch)}) + float(i - 4);
  if (k < -0.5 || k > ${f(PENDANTS.count - 0.5)}) return vec4(0.0);
  float z = ${f(PENDANTS.z0)} + k * ${f(PENDANTS.pitch)}, w = (P.z - z) / ${f(PENDANTS.pitch)};
  w = max(0.0, 1.0 - w * w);
  return vec4(${f(G.axisX)}, ${f(PENDANTS.y)}, z, ${f(GAS.pendant)} * w * w);
}
/** Light left after a solid box between P and L; a grazing chord is penumbra. */
float ghBox(vec3 P, vec3 L, vec3 lo, vec3 hi) {
  vec3 d = L - P, inv = 1.0 / (d + step(abs(d), vec3(1e-5)) * 1e-5);
  vec3 a = (lo - P) * inv, b = (hi - P) * inv, mn = min(a, b), mx = max(a, b);
  float t0 = max(max(mn.x, mn.y), max(mn.z, 0.0)), t1 = min(min(mx.x, mx.y), min(mx.z, 1.0));
  return 1.0 - smoothstep(0.0, 0.7, max(t1 - t0, 0.0) * length(d));
}
#define GH_COUNT 7
#ifdef GH_IS_CAR
  #define GH_SHADOW(P, L) ghBox(P, L, vec3(${f(G.edgeX)}, -14.0, 90.0), vec3(20.0, ${f(G.y - 0.03)}, 160.0))
#else
  #define GH_SHADOW(P, L) (ghBox(P, L, ${v3s([G.car.xMin + 0.06, G.y - 0.35, G.car.zMin + 0.1])}, ${v3s([G.car.xMax - 0.06, G.y + 2.75, G.car.zMax - 0.1])}) * ghBox(P, L, vec3(${f(G.edgeX)}, -14.0, 90.0), vec3(20.0, ${f(G.y - 0.03)}, 160.0)))
#endif`;

const list = (lamps: ReadonlyArray<readonly [number, number, number]>, power: number, reach: number): string => /* glsl */ `
const vec3 GH_L[${lamps.length}] = vec3[${lamps.length}](${lamps.map(v3s).join(', ')});
vec4 ghLamp(int i, vec3 P) {
  vec3 L = GH_L[i];
  float w = max(0.0, 1.0 - dot(L - P, L - P) / ${f(reach * reach)});
  return vec4(L, ${f(power)} * w * w);
}
#define GH_COUNT ${lamps.length}
#define GH_SHADOW(P, L) 1.0`;

const RIGS: Record<Rig, string> = { hall: HALL, passage: list(PASSAGE_LAMPS, GAS.passage, 9), car: list(CAR_LAMPS, GAS.car, 7) };

const LOOP = /* glsl */ `IncidentLight directLight;
	for (int i = 0; i < GH_COUNT; i++) {
		vec4 lamp = ghLamp(i, vGhPos);
		if (lamp.w <= 0.0) continue;
		vec3 toL = lamp.xyz - vGhPos;
		float d2 = dot(toL, toL);
		directLight.direction = mat3(viewMatrix) * (toL * inversesqrt(d2));
		if (dot(geometryNormal, directLight.direction) <= 0.0) continue;
		directLight.color = ${v3s(GAS.color)} * (lamp.w / (d2 + 0.1) * GH_SHADOW(vGhPos, lamp.xyz));
		directLight.visible = true;
		RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
	}`;

/** three's light setup with every scene light and ambient term removed and the station's lamps in their place. */
export function ghostLightsBegin(): string {
  let c = stripDirectionalBlock(THREE.ShaderChunk.lights_fragment_begin);
  for (const m of ['#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '#if ( NUM_HEMI_LIGHTS > 0 )', '#if defined( USE_LIGHT_PROBES )']) c = stripBlock(c, m);
  const amb = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
  if (!c.includes('IncidentLight directLight;') || !c.includes(amb)) throw new Error('ghostStation/light: lights_fragment_begin changed');
  return c.replace('IncidentLight directLight;', LOOP).replace(amb, 'vec3 irradiance = vec3( 0.0 );');
}

export interface GhostLightOptions {
  rig: Rig;
  /** Part of the car: not shadowed by its own box. */
  car?: boolean;
  /** Declarations and per-stage code of a surface pattern (tile.ts). */
  pars?: string; color?: string; normal?: string; roughness?: string;
  /** Distinguishes programs whose code differs. */
  key: string;
}
/** Soft amber dust haze by distance (the scene's fog is the hall's). */
const HAZE = /* glsl */ `outgoingLight = mix(outgoingLight, vec3(0.085, 0.047, 0.019), 1.0 - exp(-max(length(vViewPosition) - 2.0, 0.0) * 0.0062));
#include <opaque_fragment>`;

/** Hands a standard material to the station's own light. The material must not be shared with anything outside it. */
export function gaslit<T extends THREE.MeshStandardMaterial>(mat: T, o: GhostLightOptions): T {
  mat.fog = false;
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGhPos;\nattribute vec4 aSurf;\nvarying vec4 vSurf;\nvarying vec2 vGhUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 ghW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    ghW = instanceMatrix * ghW;
  #endif
  vGhPos = (modelMatrix * ghW).xyz; vSurf = aSurf; vGhUv = uv;`);
    const put = (at: string, code: string | undefined): void => {
      if (!code) return;
      if (!s.fragmentShader.includes(at)) throw new Error(`ghostStation/light: ${at} missing`);
      s.fragmentShader = s.fragmentShader.replace(at, `${at}\n${code}`);
    };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${o.car ? '#define GH_IS_CAR\n' : ''}varying vec3 vGhPos;\nvarying vec4 vSurf;\nvarying vec2 vGhUv;\n${RIGS[o.rig]}\n${o.pars ?? ''}`)
      .replace('#include <lights_fragment_begin>', ghostLightsBegin())
      .replace('#include <opaque_fragment>', HAZE);
    put('#include <color_fragment>', o.color);
    put('#include <normal_fragment_maps>', o.normal);
    put('#include <metalnessmap_fragment>', o.roughness);
  };
  mat.customProgramCacheKey = () => `ghost|${o.rig}|${o.car ? 1 : 0}|${o.key}`;
  return mat;
}

/** Reflections and bounce light: a small stand-in for the lit vault, prefiltered once. */
export function ghostEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const basic = (r: number, g: number, b: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.BackSide });
  const made: Array<THREE.BufferGeometry | THREE.Material> = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); scene.add(o); made.push(g, m); };
  // a room seen from inside: warm walls, a brighter vault low down where the brackets wash it, a darker floor
  const walls = new THREE.CylinderGeometry(5.4, 5.4, 40, 32, 24, true).rotateX(Math.PI / 2);
  const p = walls.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 5.4, k = h < -0.35 ? 0.1 : 0.17 + 0.2 * Math.exp(-(((h - 0.25) / 0.4) ** 2)) - 0.05 * h;
    const lamp = 0.75 + 0.35 * Math.cos((p.getZ(i) / 6) * Math.PI * 2);
    c.set([k * lamp * 1.0, k * lamp * 0.6, k * lamp * 0.3], i * 3);
  }
  walls.setAttribute('color', new THREE.BufferAttribute(c, 3));
  add(walls, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }), 0, 0, 0);
  for (const z of [-20, 20]) add(new THREE.SphereGeometry(5.6, 16, 8), basic(0.12, 0.068, 0.03), 0, 0, z);
  for (const z of [-12, -6, 0, 6, 12]) for (const x of [-4.9, 4.9]) add(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 14, 5.5) }), x, 0.6, z + 3);
  for (const z of [-9, 3]) add(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 14, 5.5) }), 0, 2.1, z);
  const gen = new THREE.PMREMGenerator(renderer);
  const tex = gen.fromScene(scene, 0, 0.1, 100).texture;
  gen.dispose();
  for (const m of made) m.dispose();
  return tex;
}
