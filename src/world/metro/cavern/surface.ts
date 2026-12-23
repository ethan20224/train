import * as THREE from 'three';
import { CAVERN_SHELL } from '../../../layoutMetro';
import { skyDynamic } from '../sky';

/**
 * What the shell, the cliff, the banyan and the plants on them share: one small tileable noise texture (four independent fields, far cheaper
 * than hashing in the shader), triplanar lookups in world metres, and the light of the place: sun broken into moving dapples by the canopy
 * overhead, the glow of the vortex pool, leaves lit through from behind.
 */
const uTime = { value: 0 };
/** Colour of the light bands, of the light they spill, and of the pool (linear, HDR). */
export const cavernLight = { uTime, uBand: { value: new THREE.Vector3() }, uSpill: { value: new THREE.Vector3() }, uPool: { value: new THREE.Vector3() }, uCaustic: { value: 0 } };

let noise: THREE.DataTexture | null = null;
/** R broad fbm, G another broad fbm, B ridges, A fine grain. Tiles after one unit. */
export function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const S = 256, px = new Uint8Array(S * S * 4);
  const h = (x: number, y: number, s: number): number => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const n = (u: number, v: number, p: number, s: number): number => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), w = (q: number): number => ((q % p) + p) % p; return (h(w(i), w(j), s) * (1 - a) + h(w(i + 1), w(j), s) * a) * (1 - b) + (h(w(i), w(j + 1), s) * (1 - a) + h(w(i + 1), w(j + 1), s) * a) * b; };
  const fbm = (u: number, v: number, p: number, s: number): number => { let k = 0, a = 0.5, t = 0; for (let o = 0; o < 4; o++) { k += a * n(u, v, p << o, s + o); t += a; a *= 0.55; } return k / t; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4, st = (q: number): number => Math.max(0, Math.min(255, Math.round((0.5 + (q - 0.5) * 1.75) * 255)));
    px[i] = st(fbm(u, v, 5, 1)); px[i + 1] = st(fbm(u, v, 6, 9)); px[i + 2] = Math.round(255 * (1 - Math.abs(2 * fbm(u, v, 4, 21) - 1)) ** 5); px[i + 3] = st(0.6 * n(u, v, 48, 31) + 0.4 * n(u, v, 96, 33));
  }
  noise = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.generateMipmaps = true; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.magFilter = THREE.LinearFilter; noise.anisotropy = 4; noise.needsUpdate = true;
  return noise;
}

const V = CAVERN_SHELL.vortex;
export const SURFACE_GLSL = /* glsl */ `
uniform sampler2D uCvNoise;
uniform vec3 uCvSun;
uniform vec3 uCvPool;
uniform vec3 uCvSpill;
uniform float uCvClock;
varying vec3 vSfP;
varying vec3 vSfN;
vec3 cvWeights(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
// noise on walls: the two upright projections only
vec4 cvNoise(vec3 p, vec3 w, vec2 s) {
  float k = w.x / max(w.x + w.z, 1e-3); vec3 dx = dFdx(p), dy = dFdy(p);
  // most of a wall faces one way: look up the other projection only where it counts
  if (k < 0.03) return textureGrad(uCvNoise, p.xy * s, dx.xy * s, dy.xy * s);
  if (k > 0.97) return textureGrad(uCvNoise, p.zy * s + 0.37, dx.zy * s, dy.zy * s);
  return mix(textureGrad(uCvNoise, p.xy * s, dx.xy * s, dy.xy * s), textureGrad(uCvNoise, p.zy * s + 0.37, dx.zy * s, dy.zy * s), smoothstep(0.03, 0.97, k));
}
vec4 cvTri(sampler2D t, vec3 p, vec3 w, float s) {
  vec3 q = p * s, dx = dFdx(q), dy = dFdy(q); vec4 c = vec4(0.0); vec3 k = max(w - 0.04, 0.0); k /= k.x + k.y + k.z;
  if (k.x > 0.0) c += textureGrad(t, q.zy, dx.zy, dy.zy) * k.x;
  if (k.y > 0.0) c += textureGrad(t, q.xz, dx.xz, dy.xz) * k.y;
  if (k.z > 0.0) c += textureGrad(t, q.xy, dx.xy, dy.xy) * k.z;
  return c;
}
// sunlight that has come down through leaves: soft moving coins of light, projected along the sun
float cvDapple(vec3 p) {
  vec2 q = p.xz - uCvSun.xz / max(uCvSun.y, 0.25) * (p.y + 33.0);
  vec2 sway = vec2(sin(uCvClock * 0.31), cos(uCvClock * 0.23)) * 0.05;
  float n = texture2D(uCvNoise, q * 0.052 + sway * 0.12).r * 0.62 + texture2D(uCvNoise, q * 0.173 - sway * 0.3).g * 0.38;
  return 0.16 + 1.1 * smoothstep(0.4, 0.62, n);
}
vec3 cvBump(vec3 pos, vec3 nor, float h) {
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, nor), r2 = cross(nor, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * nor - g);
}`;

/** Chains the shared lookups and light onto a material. `leaf`: thin, sun shines through, kept closed when small. `dapple`: how much of the sun the canopy takes. `wet`: keep sharp reflections. */
export function installSurface(mat: THREE.MeshStandardMaterial, key: string, o: { leaf?: boolean; wet?: boolean; dapple: number; pool?: number; spill?: number }): void {
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, { uCvNoise: { value: noiseTexture() }, uCvSun: skyDynamic.uSunDir, uCvPool: cavernLight.uPool, uCvSpill: cavernLight.uSpill, uCvClock: uTime });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSfP;\nvarying vec3 vSfN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vSfP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vSfN = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${SURFACE_GLSL}`);
    if (o.leaf) sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `{
    // small in the picture, a card keeps its cover instead of melting away
    vec2 mu = vMapUv * 2048.0; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(mu), dFdx(mu)), dot(dFdy(mu), dFdy(mu)))));
    diffuseColor.a *= 1.0 + lod * 0.24;
  }
  #include <alphatest_fragment>`);
    // nothing matte needs the blurred reflection as well as the blurred light: they are nearly the same, at twice the lookups
    if (!o.wet) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', `#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  iblIrradiance += getIBLIrradiance( geometryNormal ); radiance += iblIrradiance * RECIPROCAL_PI;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  {
    float dp = mix(1.0, cvDapple(vSfP), ${o.dapple.toFixed(3)});
    reflectedLight.directDiffuse *= dp; reflectedLight.directSpecular *= dp;${o.leaf ? `
    reflectedLight.directSpecular *= 0.3;
    float thr = max(0.0, dot(normalize(vSfN), -uCvSun)) * 0.5 + 0.12;
    reflectedLight.directDiffuse += reflectedLight.indirectDiffuse * vec3(0.5, 0.62, 0.12) * thr;` : ''}
  }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 pq = vSfP - vec3(${V.x.toFixed(2)}, ${V.waterY.toFixed(2)}, ${V.z.toFixed(2)});
    float pl = exp(-max(pq.y, 0.0) * 0.085) * (1.0 - smoothstep(6.0, 24.0, length(pq.xz)));
    totalEmissiveRadiance += diffuseColor.rgb * (uCvPool * pl * ${(o.pool ?? 0.3).toFixed(3)} + uCvSpill * ${(o.spill ?? 0.16).toFixed(3)} * (0.25 + 1.6 * smoothstep(0.3, 0.75, texture2D(uCvNoise, vec2(vSfP.x + vSfP.z, vSfP.y * 1.3) * 0.017).g)));
  }`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|surface-${key}-${o.dapple}-${o.pool ?? 0.3}-${o.spill ?? 0.16}`;
}
