import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAVERN_SHELL } from '../../../layoutMetro';
import { shelterAmber } from '../../../lighting/looks';
import { dayNight } from '../../../metro/dayNight';
import { CAUSTIC_GLSL } from './shellMaterial';
import { cavernLight } from './surface';
import { WF_GLSL } from './waterGlsl';
import { skyDynamic } from '../sky';

/**
 * The rain vortex: a river let go at the sky's edge, falling 37 m through the apse into a roaring pool lit from below. Six nested skins, one
 * shader: a sheet at the lip that draws in, twists and breaks into falling fronts, ropes and spray, each skin torn differently, so you look into
 * a depth of water; the heart is close to white. The outermost is loose strands and flung drops, the lowest boils up out of the pool. Streaks
 * move at the true fall speed for a slowed gravity. Mist billows from its foot over the rocks and climbs with the draught. Its light comes from
 * the sky by day and the pool by night.
 *
 * Budget: 3 draw calls (pool, column, mist), about 35 k triangles, no lights. Real time.
 */
const V = CAVERN_SHELL.vortex;
const TOP = V.ringY - 0.3, H = TOP - V.waterY;

/** Radius of the falling water at fraction h of the drop. */
export const columnRadius = (h: number): number => V.rTop * (1 - 0.3 * Math.min(1, h / 0.6) ** 0.8 * (2 - Math.min(1, h / 0.6)) + 0.13 * h ** 4);

export interface VortexBuild { group: THREE.Group; deepMaterials: THREE.Material[]; update(): void }

export function buildVortex(): VortexBuild {
  const group = new THREE.Group();
  group.name = 'metroVortex';
  const uSky = { value: new THREE.Vector3(1, 1, 1) };

  // ---- pool ----
  const poolGeo = new THREE.RingGeometry(0.01, V.poolR + 0.02, 72, 22).rotateX(-Math.PI / 2).translate(V.x, V.waterY, V.z);
  const poolMat = new THREE.MeshStandardMaterial({ name: 'metroDeepVortexPool', color: 0x1f3a36, roughness: 0.06, metalness: 0, envMapIntensity: 1.1 });
  poolMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCvTime: cavernLight.uTime, uPool: cavernLight.uPool });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <begin_vertex>', `#include <begin_vertex>
  { // the surface heaves where the water strikes and runs out in swells
    vec2 pq0 = position.xz - vec2(${V.x.toFixed(2)}, ${V.z.toFixed(2)}); float r0 = length(pq0), a0 = atan(pq0.y, pq0.x);
    transformed.y += (sin(r0 * 2.6 - uCvTime * 4.4 + sin(a0 * 3.0 + uCvTime * 0.7) * 0.9) * 0.075 + sin(r0 * 4.3 - uCvTime * 6.1 + a0 * 2.0) * 0.035) * smoothstep(${V.poolR.toFixed(1)}, 3.4, r0) + 0.16 * smoothstep(3.6, 2.2, r0);
  }
  vPW = (modelMatrix * vec4(transformed, 1.0)).xyz;`).replace('#include <common>', '#include <common>\nuniform float uCvTime;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uCvTime;\nuniform vec3 uPool;\nvarying vec3 vPW;\n${WF_GLSL}\n${CAUSTIC_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 pq = vPW.xz - vec2(${V.x.toFixed(2)}, ${V.z.toFixed(2)});
        float pr = length(pq), pt = uCvTime;
        float fallIn = smoothstep(4.7, 2.9, pr + 1.3 * (wfNoise(pq * 1.7 + pt * 0.9) - 0.5));
        // rings running out from the falling water, broken by drops
        float pH = (sin(pr * 7.5 - pt * 5.2) * 0.6 + sin(pr * 12.0 - pt * 7.3 + 1.7) * 0.3) * exp(-max(pr - 3.4, 0.0) * 0.45) * 0.07
          + (wfNoise(pq * 3.1 + vec2(pt * 0.5, -pt * 0.4)) - 0.5) * 0.05 + (wfNoise(pq * 9.0 - vec2(pt * 1.4, pt)) - 0.5) * 0.06 * smoothstep(6.0, 2.6, pr);
        float foam = clamp(fallIn * (0.55 + 0.75 * wfNoise(pq * 5.0 + vec2(-pt * 1.6, pt * 1.2))) + smoothstep(6.6, 3.4, pr) * smoothstep(0.5, 0.82, wfNoise(pq * 2.6 - pq / max(pr, 0.2) * pt * 1.3) * 0.65 + wfNoise(pq * 7.0 - pq / max(pr, 0.2) * pt * 2.1) * 0.35) * 0.75, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.9), foam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.05, 0.6, foam);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = wfPerturb(-vViewPosition, normal, vec2(dFdx(pH), dFdy(pH)) * 1.6, faceDirection);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float web = cvCaustic(mod(pq * 1.35 + 40.0, 6.28318) - 250.0, pt * 0.55);
        vec3 tint = mix(vec3(0.62, 0.95, 0.84), vec3(1.0, 0.96, 0.84), smoothstep(1.5, ${V.poolR.toFixed(1)}, pr));
        totalEmissiveRadiance += uPool * tint * ((0.3 + 0.75 * web) * (1.0 - 0.6 * foam) + foam * 0.75 + smoothstep(${(V.poolR - 0.9).toFixed(2)}, ${V.poolR.toFixed(2)}, pr) * 0.25);`);
  };
  poolMat.customProgramCacheKey = () => 'vortexPool';
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.name = 'vortexPool';
  pool.userData.noShadow = true;

  // ---- column ---- skins from the heart outwards: number, scale of the radius, how solid, how torn; the last one is the boil at the foot
  const SKINS = [[0, 0.58, 0.85, 0.4], [2, 0.84, 0.64, 0.7], [3, 1, 0.54, 0.9], [4, 1.09, 0.4, 0.95], [5, 1.24, 0.2, 1.25]] as const;
  const skins = [...SKINS.map(([layer, k, solid, torn]) => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 72, 40, true), p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = g.getAttribute('normal'), aL = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const h = 1 - uv.getY(i), th = uv.getX(i) * Math.PI * 2, r = columnRadius(h) * (layer < 5 ? k : 1 + (k - 1) * Math.min(1, h * 2.5));
      p.setXYZ(i, V.x + r * Math.cos(th), TOP - h * H, V.z + r * Math.sin(th));
      n.setXYZ(i, Math.cos(th), 0, Math.sin(th));
      aL.set([layer, solid, torn], i * 3);
    }
    g.setAttribute('aLayer', new THREE.BufferAttribute(aL, 3));
    return g;
  }), (() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 72, 12, true), p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = g.getAttribute('normal'), aL = new Float32Array(p.count * 3), r0 = columnRadius(1);
    for (let i = 0; i < p.count; i++) { // thrown up and out of the pool, falling back
      const v = uv.getY(i), th = uv.getX(i) * Math.PI * 2, r = r0 * 0.92 + 2.3 * v ** 1.2;
      p.setXYZ(i, V.x + r * Math.cos(th), V.waterY - 0.05 + 3.0 * Math.sin(Math.PI * 0.62 * v), V.z + r * Math.sin(th)); n.setXYZ(i, Math.cos(th), 0, Math.sin(th)); aL.set([6, 0.6, 1], i * 3);
    }
    g.setAttribute('aLayer', new THREE.BufferAttribute(aL, 3));
    return g;
  })()];
  const colGeo = mergeGeometries(skins, false)!;
  colGeo.computeBoundingSphere();
  const colMat = new THREE.ShaderMaterial({
    name: 'metroVortexWater', transparent: true, depthWrite: false, side: THREE.BackSide, // the near half of every skin (the rings run the other way round)
    fog: false,
    uniforms: { uCvTime: cavernLight.uTime, uPool: cavernLight.uPool, uSky, uSun: skyDynamic.uSunDir },
    vertexShader: /* glsl */ `
      uniform float uCvTime; attribute vec3 aLayer; varying vec2 vUv; varying vec3 vLayer; varying vec3 vN; varying vec3 vW;
      void main() {
        vUv = uv; vLayer = aLayer; vN = normal;
        float h = 1.0 - uv.y, th = uv.x * 6.28318, run = sqrt(h + 0.004) * 9.0 - uCvTime * 3.4;
        // the skins heave: bulges and hollows that fall with the water, and a slow sway of the whole rope
        float heave = aLayer.x > 5.5 ? sin(th * 5.0 + uCvTime * 3.1) * 0.25 + sin(th * 9.0 - uCvTime * 4.7) * 0.18
          : (sin(th * 3.0 + run + aLayer.x * 1.7) * 0.16 + sin(th * 7.0 - run * 1.6 + aLayer.x) * 0.1) * smoothstep(0.03, 0.4, h) * (0.5 + 0.7 * aLayer.z);
        vec3 p = position + normal * heave; float sway = smoothstep(0.1, 0.8, h) * step(aLayer.x, 5.5);
        p.x += sin(uCvTime * 0.37 + h * 2.4) * 0.22 * sway; p.z += cos(uCvTime * 0.29 + h * 2.0) * 0.22 * sway;
        if (aLayer.x > 5.5) p.y += heave * 0.8 * uv.y;
        vW = (modelMatrix * vec4(p, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uCvTime; uniform vec3 uPool; uniform vec3 uSky; uniform vec3 uSun;
      varying vec2 vUv; varying vec3 vLayer; varying vec3 vN; varying vec3 vW;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // value noise that closes on itself after 'per' cells round the column
      float ring(vec2 p, float per, float seed) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = mod(i.x, per) + seed, b = mod(i.x + 1.0, per) + seed;
        return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
      }
      void main() {
        float h = 1.0 - vUv.y, t = uCvTime, seed = vLayer.x * 37.0, solid = vLayer.y, torn = vLayer.z;
        vec3 toEye = normalize(cameraPosition - vW), N = normalize(vec3(vN.x, 0.0, vN.z));
        float edge = abs(dot(N, normalize(vec3(toEye.x, 0.0, toEye.z) + 1e-5))), up = vW.y - (${V.waterY.toFixed(2)});
        float side = 0.5 + 0.5 * dot(N, normalize(vec3(uSun.x, 0.0, uSun.z) + 1e-4)); // round: a lit flank and a shaded one
        vec3 sky; float a, white;
        if (vLayer.x > 5.5) { // the boil
          float v = vUv.y, b = ring(vec2(vUv.x * 22.0 + v, v * 2.2 - t * 1.7), 22.0, 3.0) * 0.6 + ring(vec2(vUv.x * 60.0, v * 5.0 - t * 2.9), 60.0, 8.0) * 0.4;
          a = smoothstep(0.3 + 0.42 * v, 0.95, b + 0.35 * (1.0 - v)) * (1.0 - smoothstep(0.35, 0.95, v)) * smoothstep(0.02, 0.6, edge) * 0.62; white = 0.35 + 0.5 * b;
        } else {
          float fall = sqrt(h + 0.004) * 5.2, th = vUv.x + h * (0.13 + 0.035 * vLayer.x) + t * 0.006 * (1.0 + vLayer.x), along = fall * 2.4 - t * 2.4;
          float warp = ring(vec2(th * 12.0, along * 0.3), 12.0, seed + 2.0);
          float ropes = ring(vec2(th * 64.0 + warp * 2.0, along * 0.42), 64.0, seed), threads = ring(vec2(th * 230.0, along * 1.0), 230.0, seed + 11.0);
          float fronts = ring(vec2(th * 18.0, along * 0.9 + warp * 1.6), 18.0, seed + 5.0); // the river lets go in pulses
          float beads = ring(vec2(th * 170.0, along * 5.0), 170.0, seed + 23.0), tear = smoothstep(0.02, 0.45, h) * torn;
          float dens = 0.75 * ropes + 0.55 * threads * (0.6 + 0.6 * beads) + 0.6 * fronts;
          float body = mix(0.62 + 0.35 * threads, smoothstep(0.42 + 0.34 * tear, 1.28, dens) * 1.25, min(1.0, 0.25 + tear));
          float thick = mix(1.0, min(1.0 / max(edge, 0.25), 2.4), 0.55);
          float ends = vLayer.x > 3.5 ? smoothstep(0.0, 0.3, edge) : 1.0; // the outer skins feather out instead of drawing a line
          a = clamp(body * solid * thick * ends + smoothstep(0.9, 1.0, h) * 0.2 * solid, 0.0, 0.96) * smoothstep(0.0, 0.008, h);
          white = clamp(0.02 + 0.55 * pow(threads, 3.0) + 0.62 * smoothstep(0.7, 1.45, dens) + 0.22 * fronts - 0.06 * (3.0 - vLayer.x) + smoothstep(0.86, 1.0, h) * 0.22, 0.0, 1.0);
        }
        sky = mix(vec3(0.17, 0.235, 0.24), vec3(1.02, 1.06, 1.03), white * white * 0.55 + white * 0.45) * mix(0.62, 1.12, side) * mix(0.78, 1.0, smoothstep(0.0, 14.0, up)) * uSky;
        vec3 lit = uPool * (exp(-up * 0.13) * 0.8 + exp(-up * 0.035) * 0.3) * (0.4 + white);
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
  const M = 38, pos: number[] = [], ctr: number[] = [], siz: number[] = [], sd: number[] = [], idx: number[] = [];
  for (let i = 0; i < M; i++) {
    const low = i < 27, a = rnd() * Math.PI * 2, r = low ? 2.4 + rnd() * 5.2 : 1.5 + rnd() * 2.8, y = low ? V.waterY + 0.7 + rnd() * 2.9 * (1.2 - r / 9) : V.waterY + 5 + rnd() * 17, w = low ? 2.8 + rnd() * 2.6 : 3.4 + rnd() * 2.0, h = low ? 1.9 + rnd() * 2.4 : 4.5 + rnd() * 3.5, q = rnd();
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
        float keep = smoothstep(-0.02, 0.5, y) * (1.0 - smoothstep(6.4, 10.5, r)) * smoothstep(1.5, 6.0, distance(cameraPosition, vW));
        float a = soft * smoothstep(0.15, 0.9, n) * keep * (vS > 1.5 ? 0.24 : 0.4);
        gl_FragColor = vec4(uSky * mix(vec3(0.5, 0.56, 0.55), vec3(0.86, 0.9, 0.88), n) + uPool * 0.5 * exp(-y * 0.22), a);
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
