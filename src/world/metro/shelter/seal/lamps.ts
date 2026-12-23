import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRIDGE_BELLY, CAVERN, SEAL, SKY } from '../../../../layoutMetro';
import { turn } from '../bag';

/**
 * Work lamps let down into the sealed cavern on long cables, one after another. They light it for real: every lit material of the cavern adds the
 * lamp whose square of the grid it stands in (`installWorkLight`), so there are no three.js lights and the cost while the station is open is one
 * uniform test. What is seen of the lamps (shade, cage, cable, bulb, the cone of light in the air) is four instanced draws.
 */
const L = SEAL.lamps, P = L.pitch;
/** x: how far the lamps have come on (0..1). */
export const workLight = { on: { value: 0 } };
const hash = (x: number, z: number): number => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
/** When lamp (x, z) strikes, as a share of the lamps' stage. */
const strikes = (x: number, z: number): number => 0.86 * hash(Math.round(x), Math.round(z));

const f = (n: number): string => n.toFixed(4);
const GLSL = /* glsl */ `
if (uWorkOn > 0.0) {
  vec3 wkP = ((vec4(-vViewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
  if (wkP.y < ${f(SKY.y + 0.4)} && wkP.y > ${f(CAVERN.baseFloorY - 0.7)}) { // the cavern, not the halls under its floor
    vec2 wkC = (floor(vec2(wkP.x, wkP.z - ${f(L.z0)}) / ${f(P)}) + 0.5) * ${f(P)} + vec2(0.0, ${f(L.z0)});
    float wkY = abs(wkC.x) < ${f(P)} ? (wkP.y < -47.0 ? ${f(L.yUnder)} : ${f(L.yBridge)}) : ${f(L.yFloor)};
    vec3 wkL = vec3(wkC.x, wkY, wkC.y) - wkP; float wkD2 = dot(wkL, wkL);
    vec2 wkE = wkL.xz * ${f(2 / P)}; wkE = clamp(1.0 - wkE * wkE, 0.0, 1.0);
    float wkS = 0.86 * fract(sin(dot(floor(wkC + 0.5), vec2(12.9898, 78.233))) * 43758.5453);
    float wkOn = smoothstep(wkS, wkS + 0.05, uWorkOn) * (0.4 + 0.6 * smoothstep(wkS + 0.03, wkS + 0.14, uWorkOn));
    vec3 wkN = inverseTransformDirection(normal, viewMatrix);
    float wkF = clamp(dot(wkN, wkL * inversesqrt(wkD2)) * 0.8 + 0.2, 0.0, 1.0) * wkE.x * wkE.y / (1.0 + wkD2 / 70.0);
    // over the lamp only what its shade lets out
    wkF *= mix(0.14, 1.0, smoothstep(-1.0, 1.5, wkL.y));
    reflectedLight.directDiffuse += vec3(1.0, 0.6, 0.26) * (11.0 * wkF * wkOn) * BRDF_Lambert(material.diffuseColor);
  }
}`;

/** Lets the work lamps light a material of the cavern. */
export function installWorkLight(mat: THREE.Material): void {
  if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || mat.userData.workLight) return;
  mat.userData.workLight = true;
  const prev = mat.onBeforeCompile.bind(mat), key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (s, r) => {
    prev(s, r);
    if (!s.fragmentShader.includes('#include <lights_fragment_end>')) return;
    s.uniforms.uWorkOn = workLight.on;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWorkOn;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${GLSL}`);
  };
  mat.customProgramCacheKey = () => `${key()}|work`;
}

interface Hung { x: number; z: number; y: number; top: number; at: number }
/** The lamps that are really hung (nowhere they would foul a flight, a walk or the funicular). */
export function hungLamps(): Hung[] {
  const out: Hung[] = [], put = (x: number, z: number, y: number, top: number): void => { out.push({ x, z, y, top, at: strikes(x, z) }); };
  for (const s of [-1, 1]) {
    for (const z of [39, 53, 95, 109, 123]) put(s * 7, z, L.yBridge, SKY.y);
    for (const z of [39, 53, 67, 81, 95]) put(s * 7, z, L.yUnder, BRIDGE_BELLY.yLowest + 0.5);
    for (const x of [21, 35, 49]) for (const z of [67, 81]) put(s * x, z, L.yFloor, SKY.y);
  }
  return out;
}

export interface WorkLamps { group: THREE.Group; update(lamps01: number): void }
export function buildWorkLamps(): WorkLamps {
  const group = new THREE.Group(); group.name = 'sealWorkLamps';
  const at = hungLamps(), m = new THREE.Matrix4();
  const strip = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const o = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(o.attributes)) if (n !== 'position' && n !== 'normal') o.deleteAttribute(n); return o; };
  const cage = Array.from({ length: 4 }, (_, i) => new THREE.TorusGeometry(0.17, 0.009, 6, 20).scale(1, 1.35, 1).rotateY((i * Math.PI) / 4).translate(0, -0.16, 0));
  const housing = mergeGeometries([turn([[0.46, 0.0], [0.42, 0.06], [0.16, 0.2], [0.1, 0.24], [0.1, 0.42], [0.05, 0.47], [0.0, 0.48]], 28), turn([[0.455, 0.0], [0.41, 0.045], [0.0, 0.19]], 28), ...cage, new THREE.TorusGeometry(0.46, 0.014, 6, 32).rotateX(Math.PI / 2)].map(strip), false)!;
  const metal = new THREE.MeshBasicMaterial({ name: 'sealLampMetal', color: new THREE.Color(0.012, 0.01, 0.008), side: THREE.DoubleSide });
  const shades = new THREE.InstancedMesh(housing, metal, at.length), cables = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 6).translate(0, 0.5, 0), metal, at.length);
  const bulbs = new THREE.InstancedMesh(strip(turn([[0, -0.3], [0.07, -0.28], [0.115, -0.2], [0.1, -0.08], [0.05, 0.02]], 18)), new THREE.MeshBasicMaterial({ name: 'sealBulb', fog: false }), at.length);
  // the cone of light in the dusty air: brightest at the lamp, gone before the floor
  const H = 9, cone = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 4.6, H, 40, 1, true).translate(0, -H / 2, 0), new THREE.ShaderMaterial({
    name: 'sealWorkCone', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */ `varying vec3 vN, vV; varying float vT; varying vec3 vC;
      void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vN = normal; vV = cameraPosition - w.xyz; vT = -position.y / ${f(H)}; vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `varying vec3 vN, vV; varying float vT; varying vec3 vC;
      void main() { float d = length(vV), e = abs(dot(normalize(vN), vV / d)); gl_FragColor = vec4(vC, e * e * pow(1.0 - vT, 2.2) * 0.05 * smoothstep(1.0, 5.0, d)); }`,
  }), at.length);
  const black = new THREE.Color(0, 0, 0);
  at.forEach((l, i) => {
    shades.setMatrixAt(i, m.makeTranslation(l.x, l.y, l.z)); bulbs.setMatrixAt(i, m); cone.setMatrixAt(i, m); bulbs.setColorAt(i, black); cone.setColorAt(i, black);
    cables.setMatrixAt(i, m.makeScale(1, l.top - l.y - 0.45, 1).setPosition(l.x, l.y + 0.45, l.z));
  });
  for (const [o, n] of [[shades, 'sealLampShades'], [cables, 'sealLampCables'], [bulbs, 'sealLampBulbs'], [cone, 'sealLampCones']] as const) { o.name = n; o.userData.noShadow = true; o.userData.noCapture = true; o.frustumCulled = false; group.add(o); }
  cone.renderOrder = 9;
  const c = new THREE.Color(); let last = -1;
  return {
    group,
    update(v) {
      group.visible = v > 0; workLight.on.value = v;
      if (!group.visible || v === last) return;
      last = v;
      // they come down out of the sky together, then strike one by one
      const down = 1 - Math.pow(1 - Math.min(1, v / 0.22), 3);
      at.forEach((l, i) => {
        const s = l.at, k = THREE.MathUtils.smoothstep(v, s, s + 0.05) * (0.4 + 0.6 * THREE.MathUtils.smoothstep(v, s + 0.03, s + 0.14)), y = l.top + (l.y - l.top) * down;
        for (const o of [shades, bulbs, cone]) o.instanceMatrix.array[i * 16 + 13] = y;
        cables.instanceMatrix.array[i * 16 + 13] = y + 0.45; cables.instanceMatrix.array[i * 16 + 5] = Math.max(0.01, l.top - y - 0.45);
        bulbs.setColorAt(i, c.setRGB(0.03 + 9 * k, 0.02 + 5.2 * k, 0.01 + 2.0 * k)); cone.setColorAt(i, c.setRGB(k, 0.6 * k, 0.28 * k));
      });
      for (const o of [shades, bulbs, cone, cables]) o.instanceMatrix.needsUpdate = true;
      bulbs.instanceColor!.needsUpdate = cone.instanceColor!.needsUpdate = true;
    },
  };
}
