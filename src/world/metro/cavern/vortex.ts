import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAVERN_SHELL } from '../../../layoutMetro';
import { shelterAmber } from '../../../lighting/looks';
import { dayNight } from '../../../metro/dayNight';
import { CAUSTIC_GLSL, cavernLight } from './shellMaterial';
import { WF_GLSL } from './waterGlsl';

/**
 * The rain vortex: water let go by a white ring at the sky's edge, falling 37 m through the apse into a round pool lit from below. The
 * column is three nested skins with one shader: a glassy sheet at the lip that draws in, twists slightly and tears into strands and beads
 * as it speeds up (streaks move at the true fall speed for a slowed gravity). Its light comes from the sky by day and the pool by night.
 *
 * Budget: 3 draw calls (pool, column, mist), about 26 k triangles, no lights. Real time.
 */
const V = CAVERN_SHELL.vortex;
const TOP = V.ringY - 0.3, H = TOP - V.waterY;

/** Radius of the falling water at fraction h of the drop. */
export const columnRadius = (h: number): number => V.rTop * (1 - 0.28 * Math.min(1, h / 0.62) ** 0.8 * (2 - Math.min(1, h / 0.62)) + 0.1 * h ** 5);

export interface VortexBuild { group: THREE.Group; deepMaterials: THREE.Material[]; update(): void }

export function buildVortex(): VortexBuild {
  const group = new THREE.Group();
  group.name = 'metroVortex';
  const uSky = { value: new THREE.Vector3(1, 1, 1) };

  // ---- pool ----
  const poolGeo = new THREE.CircleGeometry(V.poolR + 0.02, 72).rotateX(-Math.PI / 2).translate(V.x, V.waterY, V.z);
  const poolMat = new THREE.MeshStandardMaterial({ name: 'metroDeepVortexPool', color: 0x1f3a36, roughness: 0.06, metalness: 0, envMapIntensity: 1.1 });
  poolMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCvTime: cavernLight.uTime, uPool: cavernLight.uPool });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uCvTime;\nuniform vec3 uPool;\nvarying vec3 vPW;\n${WF_GLSL}\n${CAUSTIC_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 pq = vPW.xz - vec2(${V.x.toFixed(2)}, ${V.z.toFixed(2)});
        float pr = length(pq), pt = uCvTime;
        float fallIn = smoothstep(2.9, 1.5, pr + 0.5 * (wfNoise(pq * 2.3 + pt * 0.9) - 0.5));
        // rings running out from the falling water, broken by drops
        float pH = (sin(pr * 7.5 - pt * 5.2) * 0.6 + sin(pr * 12.0 - pt * 7.3 + 1.7) * 0.3) * exp(-max(pr - 1.8, 0.0) * 0.55) * 0.05
          + (wfNoise(pq * 3.1 + vec2(pt * 0.5, -pt * 0.4)) - 0.5) * 0.035 + (wfNoise(pq * 9.0 - vec2(pt * 1.4, pt)) - 0.5) * 0.05 * smoothstep(4.4, 1.6, pr);
        float foam = clamp(fallIn * (0.55 + 0.75 * wfNoise(pq * 5.0 + vec2(-pt * 1.6, pt * 1.2))) + smoothstep(4.3, 2.2, pr) * smoothstep(0.62, 0.9, wfNoise(pq * 4.0 - pq / max(pr, 0.2) * pt * 1.1)) * 0.5, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.9), foam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.05, 0.6, foam);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = wfPerturb(-vViewPosition, normal, vec2(dFdx(pH), dFdy(pH)) * 1.6, faceDirection);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float web = cvCaustic(mod(pq * 1.35 + 40.0, 6.28318) - 250.0, pt * 0.55);
        vec3 tint = mix(vec3(0.62, 0.95, 0.84), vec3(1.0, 0.96, 0.84), smoothstep(1.5, ${V.poolR.toFixed(1)}, pr));
        totalEmissiveRadiance += uPool * tint * ((0.3 + 0.75 * web) * (1.0 - 0.6 * foam) + foam * 0.75 + smoothstep(${(V.poolR - 0.7).toFixed(2)}, ${V.poolR.toFixed(2)}, pr) * 0.7);`);
  };
  poolMat.customProgramCacheKey = () => 'vortexPool';
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.name = 'vortexPool';
  pool.userData.noShadow = true;

  // ---- column ----
  const skins = [1, 0.84, 0.62].map((k, layer) => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 80, 56, true), p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = g.getAttribute('normal');
    const aL = new Float32Array(p.count).fill(layer);
    for (let i = 0; i < p.count; i++) {
      const h = 1 - uv.getY(i), th = uv.getX(i) * Math.PI * 2, r = columnRadius(h) * k;
      p.setXYZ(i, V.x + r * Math.cos(th), TOP - h * H, V.z + r * Math.sin(th));
      n.setXYZ(i, Math.cos(th), 0, Math.sin(th));
    }
    g.setAttribute('aLayer', new THREE.BufferAttribute(aL, 1));
    return g;
  });
  const colGeo = mergeGeometries([skins[2]!, skins[1]!, skins[0]!], false)!;
  colGeo.computeBoundingSphere();
  const colMat = new THREE.ShaderMaterial({
    name: 'metroVortexWater', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uCvTime: cavernLight.uTime, uPool: cavernLight.uPool, uSky },
    vertexShader: /* glsl */ `
      attribute float aLayer; varying vec2 vUv; varying float vLayer; varying vec3 vN; varying vec3 vW;
      void main() { vUv = uv; vLayer = aLayer; vN = normal; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uCvTime; uniform vec3 uPool; uniform vec3 uSky;
      varying vec2 vUv; varying float vLayer; varying vec3 vN; varying vec3 vW;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // value noise that closes on itself after 'per' cells round the column
      float ring(vec2 p, float per, float seed) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = mod(i.x, per) + seed, b = mod(i.x + 1.0, per) + seed;
        return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
      }
      void main() {
        float h = 1.0 - vUv.y;
        float fall = sqrt(h + 0.004) * 5.2;                       // seconds since the lip, slowed gravity
        float t = uCvTime, seed = vLayer * 37.0;
        float th = vUv.x + h * (0.10 + 0.03 * vLayer) + t * 0.004 * (1.0 + vLayer);
        float along = fall * 2.4 - t * 2.4;
        float strands = ring(vec2(th * 110.0, along * 0.55), 110.0, seed);
        float threads = ring(vec2(th * 260.0, along * 1.1), 260.0, seed + 11.0);
        float veil = ring(vec2(th * 26.0, along * 0.35), 26.0, seed + 5.0);
        float beads = ring(vec2(th * 200.0, along * 5.0), 200.0, seed + 23.0);
        float torn = smoothstep(0.02, 0.5, h);                    // sheet -> strands and beads
        float sheet = 0.42 + 0.5 * threads;
        float rain = smoothstep(0.36, 0.86, strands * 0.62 + threads * 0.42) * (0.55 + 0.65 * smoothstep(0.35, 0.8, beads));
        float body = mix(sheet, rain, torn) * (0.55 + 0.75 * veil);
        vec3 toEye = normalize(cameraPosition - vW);
        float edge = abs(dot(normalize(vec3(vN.x, 0.0, vN.z)), normalize(vec3(toEye.x, 0.0, toEye.z) + 1e-5)));
        float thick = min(1.0 / max(edge, 0.24), 3.2) * 0.42;     // more water along the line of sight at the silhouette
        float spray = smoothstep(0.9, 1.0, h);
        float a = clamp(body * thick + spray * 0.4, 0.0, 0.93) * smoothstep(0.0, 0.006, h) * (vLayer < 0.5 ? 0.88 : 0.6);
        float glint = pow(threads, 5.0) * 1.1 + pow(strands, 4.0) * 0.6;
        vec3 sky = mix(vec3(0.34, 0.44, 0.45), vec3(1.25, 1.27, 1.24), clamp(0.25 + glint + spray * 0.5, 0.0, 1.0)) * uSky;
        float up = (vW.y - (${V.waterY.toFixed(2)}));
        vec3 lit = uPool * (exp(-up * 0.13) * 1.0 + exp(-up * 0.035) * 0.34) * (0.45 + glint + spray * 0.4);
        gl_FragColor = vec4(sky + lit, a);
      }`,
  });
  const column = new THREE.Mesh(colGeo, colMat);
  column.name = 'vortexWater';
  column.renderOrder = 0.1;
  column.userData.noShadow = true;

  // ---- mist: soft banks round the foot and a thin veil up the column, turned to the eye ----
  let s = 90210;
  const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const M = 26, pos: number[] = [], ctr: number[] = [], siz: number[] = [], sd: number[] = [], idx: number[] = [];
  for (let i = 0; i < M; i++) {
    const low = i < 17, a = rnd() * Math.PI * 2, r = low ? 1.2 + rnd() * 2.8 : rnd() * 1.4, y = low ? V.waterY + 0.5 + rnd() * 2.0 : V.waterY + 4 + rnd() * 17, w = low ? 1.9 + rnd() * 1.7 : 2.6 + rnd() * 1.4, h = low ? 1.5 + rnd() * 1.6 : 4 + rnd() * 3, q = rnd();
    for (const [x, yy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { pos.push(x, yy, 0); ctr.push(V.x + r * Math.cos(a), y, V.z + r * Math.sin(a)); siz.push(w, h); sd.push(low ? q : q + 2); }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const mistGeo = new THREE.BufferGeometry();
  for (const [n, d, k] of [['position', pos, 3], ['aCenter', ctr, 3], ['aSize', siz, 2], ['aSeed', sd, 1]] as const) mistGeo.setAttribute(n, new THREE.Float32BufferAttribute(d, k));
  mistGeo.setIndex(idx);
  mistGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(V.x, V.waterY + 8, V.z), 22);
  const mistMat = new THREE.ShaderMaterial({
    name: 'metroVortexMist', transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uCvTime: cavernLight.uTime, uPool: cavernLight.uPool, uSky },
    vertexShader: /* glsl */ `
      uniform float uCvTime; attribute vec3 aCenter; attribute vec2 aSize; attribute float aSeed; varying vec2 vM; varying vec3 vW; varying float vS;
      void main() {
        vec3 c = aCenter + vec3(sin(uCvTime * 0.21 + aSeed * 9.0) * 0.4, sin(uCvTime * 0.17 + aSeed * 17.0) * 0.35, cos(uCvTime * 0.19 + aSeed * 13.0) * 0.4);
        vec3 f = cameraPosition - c; f.y = 0.0; f = normalize(f + 1e-4);
        vec3 r = vec3(f.z, 0.0, -f.x);
        vW = c + r * position.x * aSize.x + vec3(0.0, position.y * aSize.y, 0.0); vM = position.xy; vS = aSeed;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uCvTime; uniform vec3 uPool; uniform vec3 uSky; varying vec2 vM; varying vec3 vW; varying float vS;
      ${WF_GLSL}
      void main() {
        float soft = pow(1.0 - smoothstep(0.0, 1.0, length(vM)), 1.6);
        vec2 p = vec2(dot(vW.xz, vec2(0.7, 0.7)) * 0.5 + vS * 9.0, vW.y * 0.42 - uCvTime * (vS > 1.5 ? -0.5 : 0.28));
        float n = wfNoise(p) * 0.7 + wfNoise(p * 2.4 + 5.0) * 0.3;
        float y = vW.y - (${V.waterY.toFixed(2)});
        float r = length(vW.xz - vec2(${V.x.toFixed(2)}, ${V.z.toFixed(2)}));
        float keep = smoothstep(-0.02, 0.5, y) * (1.0 - smoothstep(4.9, 6.0, r)) * smoothstep(1.5, 6.0, distance(cameraPosition, vW));
        float a = soft * smoothstep(0.15, 0.9, n) * keep * (vS > 1.5 ? 0.3 : 0.52);
        gl_FragColor = vec4(uSky * 0.86 + uPool * 0.75 * exp(-y * 0.22), a);
      }`,
  });
  const mist = new THREE.Mesh(mistGeo, mistMat);
  mist.name = 'vortexMist';
  mist.renderOrder = 0.2;
  mist.userData.noShadow = true;
  mist.userData.noCapture = true;

  group.add(pool, column, mist);
  const update = (): void => {
    const d = dayNight.state, a = shelterAmber.value, k = (1 - 0.93 * d.night) * (1 - 0.72 * a);
    uSky.value.set(k, k * (1 - 0.12 * d.golden - 0.3 * a), k * (1 - 0.3 * d.golden - 0.6 * a));
  };
  update();
  return { group, deepMaterials: [poolMat], update };
}
