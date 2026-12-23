import * as THREE from 'three';
import { CAVERN, CAVERN_SHELL } from '../../../layoutMetro';
import { shelterAmber } from '../../../lighting/looks';
import { LEAVES } from '../../../metro/cavernShell';
import { dayNight } from '../../../metro/dayNight';
import { installSensingHalo } from '../halo';
import type { MaterialLibrary } from '../../../core/types';
import type { MetroMaterials } from '../materials';
import { cavernLight, installSurface } from './surface';

/**
 * The shell's one material: wind-carved sandstone, laid down in thin beds of ochre, honey and umber that run level through every curve, cracked,
 * streaked where water comes down it and furred with moss where things grow (`aGreen`). A few fine joints give it scale. Light is part of it:
 * `aGlow.x` is a surface that shines by itself (the bands in the folds, the rim of the sky), `aGlow.y` the light those spill over the skin beside
 * them. Near the rain vortex the pool throws rippling water-light on it. Everything follows the station's day, golden hour and night, and the
 * amber of a shelter drill. All of it is laid out in the skin's resting place, so a hidden leaf carries its own piece of the wall.
 */
export { cavernLight };

const V = CAVERN_SHELL.vortex;
export const CAUSTIC_GLSL = /* glsl */ `
// Bright moving web of refracted light (iterated domain warp), about 0..1
float cvCaustic(vec2 p, float t) {
  vec2 i = p; float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float k = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + k) * 200.0), p.y / (cos(i.y + k) * 200.0)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.6);
}`;

/**
 * Fine joints in the plaster: level courses every 3.05 m (two courses of the old stone) and a few uprights between them, staggered. They give the
 * 40 m walls a scale, and the shelter's door, lockers and visor lie exactly between them, so their seams are joints like any other. Drawn in the
 * skin's resting place with exact coverage: a joint thins out with distance instead of crawling.
 */
const f = (n: number): string => n.toFixed(4);
const low = LEAVES.filter((l) => l.id !== 'visor'), visor = LEAVES.find((l) => l.id === 'visor')!;
const Y0 = low[0]!.y0, COURSE = low[0]!.y1 - low[0]!.y0, TOP = visor.y0 - 1.525;
/** Uprights of the lowest course on the transept walls (|x|): the leaves' own edges, and more of the same rhythm. */
const UPRIGHTS = [...new Set([...low.flatMap((l) => [Math.abs(l.x0), Math.abs(l.x1)]), 23.3, 32.7, 35.4, 44.6, 47.5, 50.4, 52.24, 52.36])];
const JOINT_GLSL = /* glsl */ `
float cvLine(float d, float w) { return clamp((0.0035 + 0.5 * w - d) / w, 0.0, 1.0) * min(1.0, 0.007 / w); }
float cvJoints(vec3 p, float u, vec3 n) {
  if (p.y > -30.0) return 0.0;
  float wx = max(fwidth(p.x) + fwidth(p.z), 1e-5), wy = max(fwidth(p.y), 1e-5), wu = max(fwidth(u), 1e-5), ax = abs(p.x), j = 0.0;
  float steep = 1.0 - smoothstep(0.45, 0.8, abs(n.y));
  float row = (p.y - (${f(Y0)})) / ${f(COURSE)}, r = min(floor(row), 10.0);
  if (p.y < ${f(TOP + 0.3)}) j = cvLine(abs(row - floor(row + 0.5)) * ${f(COURSE)}, wy) * steep;
  bool bay = r < 0.5 && ax > 21.8 && ax < 55.0 && min(abs(p.z - ${f(CAVERN.transept.zMin)}), abs(p.z - ${f(CAVERN.transept.zMax)})) < 1.6;
  bool lid = p.z > ${f(CAVERN.nave.zMax - 0.9)} && ax < 13.4 && p.y > ${f(TOP - 0.01)} && p.y < ${f(visor.y1 + 0.02)};
  if (bay) {
    float d = 9.0;
    ${UPRIGHTS.map((x) => `d = min(d, abs(ax - ${f(x)}));`).join(' ')}
    j = max(j, cvLine(d, wx));
  } else if (lid) {
    j = max(j, max(cvLine(abs(p.y - (${f(visor.y0)})), wy), cvLine(abs(p.y - (${f(visor.y1)})), wy)));
    if (p.y > ${f(visor.y0)}) j = max(j, cvLine(min(abs(ax - ${f(visor.x1)}), abs(ax - 3.0)), wx));
  } else {
    float off = fract(sin(r * 12.9898 + 4.1) * 43758.5453) * 6.2;
    j = max(j, cvLine(abs(fract((u + off) / 6.2 + 0.5) - 0.5) * 6.2, wu));
  }
  return j;
}`;

export function createShellMaterial(lib: MaterialLibrary, kit: MetroMaterials): { material: THREE.MeshStandardMaterial; update(realTimeSec: number): void } {
  const mat = new THREE.MeshStandardMaterial({
    name: 'metroDeepShell', color: new THREE.Color(1, 1, 1), vertexColors: true, roughness: 0.86, metalness: 0,
    normalMap: kit.deep.honedLimestone.normalMap, normalScale: new THREE.Vector2(0.12, 0.12), envMapIntensity: 1.35,
  });
  const cracks = { value: (lib.get('columnMarble') as THREE.MeshStandardMaterial).map }, rough = { value: kit.deep.strata.map };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCvTime: cavernLight.uTime, uBand: cavernLight.uBand, uSpill: cavernLight.uSpill, uPool: cavernLight.uPool, uCaustic: cavernLight.uCaustic, uCracks: cracks, uRough: rough });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGlow;\nattribute float aGreen;\nvarying vec3 vGlow;\nvarying vec3 vCvPos;\nvarying vec3 vCvRest;\nvarying float vCvU;\nvarying vec3 vCvNor;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vGlow = vec3(aGlow, aGreen);\n  vCvRest = position;\n  vCvU = uv.x * 6.0;\n  vCvPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vCvNor = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uCvTime;\nuniform vec3 uBand;\nuniform vec3 uSpill;\nuniform vec3 uPool;\nuniform float uCaustic;\nuniform sampler2D uCracks;\nuniform sampler2D uRough;\nvarying vec3 vGlow;\nvarying vec3 vCvPos;\nvarying vec3 vCvRest;\nvarying float vCvU;\nvarying vec3 vCvNor;\n${CAUSTIC_GLSL}\n${JOINT_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  vec3 shW = cvWeights(normalize(vCvNor)), shP = vCvRest;
  vec4 shA = cvNoise(shP, shW, vec2(0.021, 0.027)), shB = cvNoise(shP, shW, vec2(0.11, 0.13));
  float shMoss, shH;
  {
    vec3 crack = cvTri(uCracks, shP, shW, 0.29).rgb, chip = cvTri(uRough, shP, shW, 0.43).rgb;
    float grain = dot(crack, vec3(0.33)), lum = dot(chip, vec3(0.33)) * 12.0;
    // beds: level layers bent a little, each its own tone
    float bed = shP.y + 2.6 * (shA.r - 0.5) + 0.5 * (shB.g - 0.5);
    float b1 = texture2D(uCvNoise, vec2(bed * 0.031, 0.13)).r, b2 = texture2D(uCvNoise, vec2(bed * 0.117, 0.61)).g, b3 = texture2D(uCvNoise, vec2(bed * 0.43, 0.87)).r;
    vec3 stone = mix(vec3(0.35, 0.28, 0.19), vec3(0.5, 0.415, 0.295), smoothstep(0.25, 0.75, b1));
    stone = mix(stone, vec3(0.25, 0.185, 0.12), smoothstep(0.58, 0.8, b2) * 0.75);
    stone = mix(stone, vec3(0.56, 0.475, 0.345), smoothstep(0.6, 0.82, b3) * 0.5);
    stone *= 0.78 + 0.5 * shA.g;
    stone *= mix(vec3(1.0), mix(vec3(grain), crack, 0.45) * 1.8, 0.85) * (0.7 + 0.3 * min(lum, 1.6));
    // water comes down the wall in dark tails
    vec3 run = shP + (cvNoise(shP, shW, vec2(0.23, 0.31)).rgb - 0.5) * vec3(1.5, 0.0, 1.5); // it wanders on its way
    float tail = cvNoise(run, shW, vec2(0.13, 0.0085)).r * 0.6 + cvNoise(run, shW, vec2(0.31, 0.021)).g * 0.4;
    float wet = smoothstep(0.42, 0.84, tail + 0.1 * vGlow.z);
    stone *= mix(vec3(1.0), vec3(0.5, 0.49, 0.46), wet * 0.75);
    // moss: thick where the garden grows, creeping out along the damp and the cracks
    float edge = vGlow.z * 1.15 + (shB.r - 0.5) * 0.9 + (shA.g - 0.5) * 0.5 + wet * 0.22 - (grain - 0.55) * 0.5 - 0.2 * vGlow.y;
    shMoss = smoothstep(0.4, 0.72, edge);
    float tuft = 0.0;
    if (shMoss > 0.01) tuft = cvNoise(shP, shW, vec2(0.31, 0.34)).r * 0.36 + cvNoise(shP, shW, vec2(0.83, 0.77)).g * 0.34 + cvNoise(shP, shW, vec2(2.3, 2.1)).a * 0.3;
    vec3 moss = mix(vec3(0.016, 0.03, 0.008), vec3(0.115, 0.15, 0.03), smoothstep(0.3, 0.75, tuft)) * (0.75 + 0.5 * shA.r);
    diffuseColor.rgb *= mix(stone, moss, shMoss);
    shH = mix(grain * 0.035 + lum * 0.012, tuft * 0.09, shMoss);
    diffuseColor.rgb *= 1.0 - 0.55 * cvJoints(vCvRest, vCvU, vCvNor) * (1.0 - shMoss);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.97, shMoss);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = mix(normal, cvBump(-vViewPosition, normal, shH), 1.0 - smoothstep(14.0, 60.0, length(vViewPosition)) * 0.7);\n  normal = normalize(normal);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
  {
    float own = vGlow.x * vGlow.x * (3.0 - 2.0 * vGlow.x) * (1.0 - 0.35 * shB.g);
    totalEmissiveRadiance += uBand * own + diffuseColor.rgb * uSpill * vGlow.y * vGlow.y * (1.0 - own) * 1.7;
    diffuseColor.rgb *= 1.0 - 0.75 * own;
    vec3 q = vCvPos - vec3(${V.x.toFixed(2)}, ${V.waterY.toFixed(2)}, ${V.z.toFixed(2)});
    float r = length(q.xz);
    float reach = (1.0 - smoothstep(7.0, 25.0, r)) * step(-0.2, q.y);
    if (reach > 0.0) {
      vec3 l = normalize(vec3(-q.x, -max(q.y, 0.6), -q.z) + 1e-4);
      float face = clamp(dot(normalize(vCvNor), l) * 0.75 + 0.35, 0.0, 1.0);
      float fall = exp(-max(q.y, 0.0) * 0.075) * reach * face;
      // the web climbs the wall: along it by bearing, up it by height, stretching as it leaves the water
      vec2 uv = vec2(atan(q.z, q.x + 0.001) * 7.0, log(1.0 + q.y * 0.16) * 8.0 - uCvTime * 0.05);
      if (r > 9.5) uv.x = (abs(vCvNor.x) > abs(vCvNor.z) ? q.z : q.x) * 0.95;
      float web = cvCaustic(mod(uv * 1.15, 6.28318) - 250.0, uCvTime * 0.42);
      totalEmissiveRadiance += diffuseColor.rgb * uPool * fall * (0.22 + web * uCaustic);
    }
  }`);
  };
  mat.customProgramCacheKey = () => 'cavernShell';
  installSurface(mat, 'shell', { dapple: 0.72, pool: 0, spill: 0 });
  installSensingHalo(mat);

  const mix3 = (out: THREE.Vector3, day: readonly number[], golden: readonly number[], night: readonly number[], amber: readonly number[]): void => {
    const d = dayNight.state, a = shelterAmber.value;
    const f = (k: number): number => { const v = day[k]! + (golden[k]! - day[k]!) * d.golden, n = v + (night[k]! - v) * d.night; return n + (amber[k]! - n) * a; };
    out.set(f(0), f(1), f(2));
  };
  const update = (t: number): void => {
    cavernLight.uTime.value = t;
    mix3(cavernLight.uBand.value, [1.15, 0.78, 0.42], [1.55, 0.95, 0.45], [1.5, 0.7, 0.24], [1.7, 0.72, 0.17]);
    mix3(cavernLight.uSpill.value, [0.62, 0.42, 0.22], [0.75, 0.47, 0.22], [1.25, 0.62, 0.22], [0.7, 0.28, 0.06]);
    mix3(cavernLight.uPool.value, [0.8, 0.88, 0.76], [0.95, 0.74, 0.48], [1.1, 0.8, 0.46], [0.7, 0.32, 0.09]);
    cavernLight.uCaustic.value = 1.9 - 0.8 * Math.max(dayNight.state.night, shelterAmber.value); // by day it has the sky to compete with
  };
  update(0);
  return { material: mat, update };
}
