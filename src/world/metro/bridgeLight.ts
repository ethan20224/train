import * as THREE from 'three';
import { BRIDGE_BELLY, MERIDIAN, METRO_TRAIN, OCULUS } from '../../layoutMetro';
import { bridgeLightOf, type BridgeLight } from '../../metro/choreography';
import type { TrainState } from '../../metro/timetable';
import { hdrFromKelvin } from './materials';

/**
 * Light of the Meridian bridge that follows the trains (spec §7.5). One set of uniforms, written once per simulation step from the
 * timetable, drives three shader terms:
 *  - `bellyLineMaterial`: the lines in the belly, dim at rest, bright from the train's tail to a head that runs ahead of its nose;
 *  - `installBellyWash`: the warm wash those lines throw on the ribs and skin round them;
 *  - `installBridgeFlicker`: soft light bars and shade under the slots of a moving train, on whatever stands below the bridge.
 * With no Meridian train on the bridge the flicker term is exactly zero.
 */

const EMPTY = -1e4;
/** Per track (0, 1) an arriving or standing train and a departing one: both can be on the bridge for a few seconds. */
const uRun = { value: Array.from({ length: 4 }, () => new THREE.Vector4(EMPTY, EMPTY, EMPTY, 0)) }; // nose, tail, head (s), glow
const uFlicker = { value: new THREE.Vector4(0, 0, 0, 0) };
/** Largest flicker of the four (0 = the term is skipped). */
const uFlickerOn = { value: 0 };
/** 0 until the environment captures are done, so the belly's own glow never tints the cavern's shared environment. */
const uWash = { value: 0 };

const scratch: BridgeLight = { nose: 0, tail: 0, head: 0, glow: 0, flicker: 0 };
const FLICKER_KEYS = ['x', 'y', 'z', 'w'] as const;

/** Call after the trains have moved (simulation time). */
export function updateBridgeLight(trains: readonly TrainState[]): void {
  uWash.value = 1;
  uFlickerOn.value = 0;
  for (let i = 0; i < 4; i++) { uRun.value[i]!.set(EMPTY, EMPTY, EMPTY, 0); uFlicker.value[FLICKER_KEYS[i]!] = 0; }
  for (let k = 0; k < trains.length; k++) {
    const t = trains[k]!;
    if (t.line !== 'meridian') continue;
    const l = bridgeLightOf(t, scratch);
    if (l.glow <= 0) continue;
    const i = t.track * 2 + (t.phase === 'departing' ? 1 : 0);
    uRun.value[i]!.set(l.nose, l.tail, l.head, l.glow);
    uFlicker.value[FLICKER_KEYS[i]!] = l.flicker;
    uFlickerOn.value = Math.max(uFlickerOn.value, l.flicker);
  }
}

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : n.toFixed(4));
const CZ = f(OCULUS.cz), TX = f(MERIDIAN.trackX[1]);
const WARM = hdrFromKelvin(3200, 1);
/** Softer than the lines themselves: the steel stays white. */
const WASH = hdrFromKelvin(4300, 1);
const wash = `vec3(${f(WASH.r)}, ${f(WASH.g)}, ${f(WASH.b)})`;
const warm = `vec3(${f(WARM.r)}, ${f(WARM.g)}, ${f(WARM.b)})`;

/** `float brRun(float z, int track)`: 0..1 level of the running light on one track's lines. */
const RUN_GLSL = `
uniform vec4 uBridgeRun[4];
float brRun(float z, int track) {
  float s = (track == 0 ? 1.0 : -1.0) * (z - ${CZ});
  float m = 0.0;
  for (int i = 0; i < 2; i++) {
    vec4 a = uBridgeRun[track * 2 + i];
    if (a.w <= 0.0) continue;
    float body = (1.0 - smoothstep(a.z, a.z + 10.0, s)) * smoothstep(a.y - 18.0, a.y + 2.0, s);
    float e = (s - a.z) / 7.0;
    m = max(m, a.w * body * (0.55 + 0.45 * exp(-e * e)));
  }
  return m;
}`;

function chain(mat: THREE.Material, key: string, hook: (sh: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => { prev(sh, renderer); hook(sh); };
  const k = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${k()}|${key}`;
}
const worldVarying = (sh: THREE.WebGLProgramParametersWithUniforms): void => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBridgeP;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n  vBridgeP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
};

const LINE = { idle: 0.8, peak: 13 } as const;

/** Unlit warm lines; level per fragment from the trains. */
export function bellyLineMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ name: 'metroDeepBellyLines', color: hdrFromKelvin(3200, 1) });
  chain(m, 'bellyLines', (sh) => {
    sh.uniforms.uBridgeRun = uRun;
    worldVarying(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBridgeP;${RUN_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb *= mix(${f(LINE.idle)}, ${f(LINE.peak)}, brRun(vBridgeP.z, vBridgeP.x < 0.0 ? 0 : 1));`);
  });
  return m;
}

/** Warm wash of the lines and coves on the belly's white steel (faces below the track bed only). */
export function installBellyWash(mat: THREE.MeshStandardMaterial): void {
  chain(mat, 'bellyWash', (sh) => {
    sh.uniforms.uBridgeRun = uRun;
    sh.uniforms.uBellyWash = uWash;
    worldVarying(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBridgeP;\nuniform float uBellyWash;${RUN_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vBridgeP.y < -47.72) {
    vec3 bwN = inverseTransformDirection(normal, viewMatrix);
    vec2 bwD = vBridgeP.x + vec2(${TX}, -${TX}); // from track 0 (west) and track 1
    bwD *= bwD;
    vec2 bwLane = 1.0 / (1.0 + bwD * 0.5);
    vec2 bwFar = 1.0 / (1.0 + bwD * 0.03);
    vec2 bwRun = vec2(brRun(vBridgeP.z, 0), brRun(vBridgeP.z, 1));
    // the vault: the skin darkens into the corners by the ribs, their lower edges stand out light
    float bwX = vBridgeP.x / ${f(BRIDGE_BELLY.edgeX)};
    float bwBelow = ${f(BRIDGE_BELLY.yEdge)} + ${f(BRIDGE_BELLY.yMid - BRIDGE_BELLY.yEdge)} * (1.0 - min(bwX * bwX, 1.0)) - vBridgeP.y;
    float bwBay = abs(fract((vBridgeP.z - ${CZ}) / ${f(BRIDGE_BELLY.ribPitch)} + 0.5) - 0.5) * ${f(BRIDGE_BELLY.ribPitch)};
    float bwRib = smoothstep(0.03, 0.14, bwBelow);
    float bwShade = mix(0.3 + 0.7 * smoothstep(0.1, 1.0, bwBay), 0.25 + 0.95 * clamp(-bwN.y, 0.0, 1.0), bwRib);
    diffuseColor.rgb *= 0.42 + 0.48 * bwShade;
    totalEmissiveRadiance += diffuseColor.rgb * (uBellyWash * bwShade) * (${wash} * (0.1 + 0.1 * (bwLane.x + bwLane.y)) + ${warm} * dot(bwRun, bwLane * 3.4 + bwFar * 0.75));
  }`);
  });
}

// The bars lean a little inboard on the way down: under the slots they would fall in the full sun beside the bridge, at the sun's own slope
// under the foot of F5.
const LEAN = 0.11;
/** Underside features (lamps, bogies, car joints) repeat this often: at the 13 m/s a train enters with, under 3 a second pass a point. */
const FEATURE = (METRO_TRAIN.carLength + METRO_TRAIN.gap) / 4;
/** `vec2 brFlicker(vec3 P)`: x = light added, y = shade (0..1) at a point below the bridge. */
const FLICKER_GLSL = `
uniform vec4 uBridgeRun[4];
uniform vec4 uBridgeFlicker;
uniform float uBridgeFlickerOn;
vec2 brFlicker(vec3 P) {
  float h = -47.9 - P.y;
  if (h < 0.4 || h > 26.0) return vec2(0.0);
  vec2 q = vec2(P.x + sign(P.x) * ${f(LEAN)} * h, P.z);
  float ax = abs(abs(q.x) - ${TX});
  float w = 0.4 + 0.05 * h;
  if (ax > 3.2 * w + 1.6) return vec2(0.0);
  float core = exp(-ax * ax / (w * w));
  float wide = 1.0 - smoothstep(1.2, 1.6 + 3.0 * w, ax);
  int o = q.x < 0.0 ? 0 : 2;
  float s = (q.x < 0.0 ? 1.0 : -1.0) * (q.y - ${CZ});
  float cell = abs(fract(s / ${f(BRIDGE_BELLY.ribPitch)}) - 0.5) * ${f(BRIDGE_BELLY.ribPitch)};
  float soft = 0.12 + 0.018 * h;
  float bar = 1.0 - smoothstep(${f(BRIDGE_BELLY.slot.halfLength)} - soft, ${f(BRIDGE_BELLY.slot.halfLength)} + soft, cell);
  vec2 r = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float amp = uBridgeFlicker[o + i];
    if (amp <= 0.0) continue;
    vec4 a = uBridgeRun[o + i];
    float on = smoothstep(a.y - 2.5, a.y + 2.5, s) * (1.0 - smoothstep(a.x - 2.5, a.x + 2.5, s));
    float g = 0.5 + 0.5 * cos(6.2831853 * (s - a.y) / ${f(FEATURE)});
    r = max(r, amp * on * vec2(core * bar * (0.25 + 0.75 * g), wide * (1.0 - 0.8 * g)));
  }
  return r;
}`;
const GAIN = { light: 2.8, shade: 0.5 } as const;
const APPLY = `totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.95, 0.88) * (${f(GAIN.light)} * brF.x);
    diffuseColor.rgb *= 1.0 - ${f(GAIN.shade)} * brF.y;`;

/**
 * Adds the flicker to a lit material that stands below the bridge. `perVertex` evaluates it at the vertices (dense, small-leaved foliage),
 * which keeps the fragment cost at one varying.
 */
export function installBridgeFlicker(mat: THREE.MeshStandardMaterial, perVertex = false): void {
  chain(mat, `bridgeFlicker${perVertex ? 'V' : 'F'}`, (sh) => {
    sh.uniforms.uBridgeRun = uRun;
    sh.uniforms.uBridgeFlicker = uFlicker;
    sh.uniforms.uBridgeFlickerOn = uFlickerOn;
    if (perVertex) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vBridgeF;${FLICKER_GLSL}`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vBridgeF = uBridgeFlickerOn > 0.0 ? brFlicker((modelMatrix * vec4(transformed, 1.0)).xyz) : vec2(0.0);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vBridgeF;\nuniform float uBridgeFlickerOn;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  if (uBridgeFlickerOn > 0.0) { vec2 brF = vBridgeF;\n    ${APPLY} }`);
      return;
    }
    worldVarying(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBridgeP;${FLICKER_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  if (uBridgeFlickerOn > 0.0) { vec2 brF = brFlicker(vBridgeP);\n    ${APPLY} }`);
  });
}
