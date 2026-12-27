import * as THREE from 'three';
import type { V3 } from '../kit';

/**
 * The Stern's water-vapour fire (spec §6.8): no fuel, no flue. A row of soft tongues rises from the stones, each a
 * billboard turning about the vertical with its own drift, a breath of vapour above them, embers under the stones and
 * a warm pool on the hearth and the rug that wavers with the flames. Four draw calls, one clock, no lights.
 */
const clock = { value: 0 };
const NOISE = /* glsl */ `
float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return fn(p) * 0.55 + fn(p * 2.1 + 7.3) * 0.3 + fn(p * 4.3 + 1.7) * 0.15; }`;
/** The whole fire breathing: shared by the embers and the pool of light. */
const BREATH = /* glsl */ `
float breath(float t) { return 0.86 + 0.09 * sin(t * 2.3) + 0.06 * sin(t * 5.1 + 1.3) + 0.05 * sin(t * 11.7 + 0.4); }`;

const tick = (m: THREE.Mesh): THREE.Mesh => {
  m.onBeforeRender = () => {
    clock.value = (performance.now() / 1000) % 3600;
  };
  m.castShadow = false;
  m.receiveShadow = false;
  m.userData.noShadow = true;
  m.userData.noCapture = true;
  return m;
};

const BILLBOARD = /* glsl */ `
attribute vec4 aSeat; // x, z, width, height
attribute float aPhase;
varying vec2 vP;
varying float vPhase;
varying float vSize;
void main() {
  vec4 c = modelMatrix * vec4(aSeat.x, 0.0, aSeat.y, 1.0);
  vec2 look = normalize(cameraPosition.xz - c.xz);
  vec3 right = vec3(look.y, 0.0, -look.x);
  vP = position.xy;
  vPhase = aPhase;
  vSize = aSeat.w;
  c.xyz += right * position.x * aSeat.z + vec3(0.0, position.y * aSeat.w, 0.0);
  gl_Position = projectionMatrix * viewMatrix * c;
}`;

/** Billboards on seats (x, z, width, height, phase); position.x in -1..1, y in 0..1. */
function billboards(name: string, seats: readonly (readonly [number, number, number, number, number])[], frag: string, order: number, bounds: THREE.Sphere): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(new Float32Array(seats.flatMap((s) => s.slice(0, 4))), 4));
  g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(seats.map((s) => s[4])), 1));
  g.instanceCount = seats.length;
  g.boundingSphere = bounds;
  const m = new THREE.ShaderMaterial({
    name: `flagship-${name}`, vertexShader: BILLBOARD, fragmentShader: frag, uniforms: { uTime: clock },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = tick(new THREE.Mesh(g, m));
  mesh.name = name;
  mesh.renderOrder = order;
  return mesh;
}

const FLAME = /* glsl */ `
uniform float uTime;
varying vec2 vP;
varying float vPhase;
varying float vSize;
${NOISE}
void main() {
  float t = uTime + vPhase * 19.0;
  float y = vP.y;
  // the tongue sways more toward its tip and tears into licks as it rises
  float sway = (fbm(vec2(vPhase * 7.0, y * 1.3 - t * 0.9)) - 0.5) * 1.5 * y;
  float x = vP.x + sway;
  float n = fbm(vec2(x * 1.9 + vPhase * 31.0, y * 2.4 - t * 1.75));
  float w = mix(0.60, 0.04, pow(y, 0.85)) * (0.72 + 0.56 * n);
  float body = 1.0 - smoothstep(w * 0.25, w, abs(x));
  body *= 1.0 - smoothstep(0.45, 0.95, y + (n - 0.5) * 0.9);
  body *= smoothstep(0.0, 0.10, y) * (1.0 - smoothstep(0.8, 1.0, abs(vP.x)));
  float heat = clamp(body * (1.25 - y * 0.9), 0.0, 1.0);
  vec3 col = mix(vec3(0.95, 0.16, 0.015), vec3(1.0, 0.42, 0.07), smoothstep(0.05, 0.45, heat));
  col = mix(col, vec3(1.0, 0.78, 0.36), smoothstep(0.45, 0.95, heat));
  float a = smoothstep(0.02, 0.55, body);
  gl_FragColor = vec4(col * a * 1.5, a * 0.62);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const VAPOUR = /* glsl */ `
uniform float uTime;
varying vec2 vP;
varying float vPhase;
varying float vSize;
${NOISE}
void main() {
  float t = uTime * 0.55 + vPhase * 13.0;
  float x = vP.x + (fbm(vec2(vPhase * 5.0, vP.y * 1.5 - t * 0.5)) - 0.5) * 1.1 * vP.y;
  float n = fbm(vec2(x * 1.6 + vPhase * 9.0, vP.y * 2.6 - t));
  float a = smoothstep(0.35, 0.8, n) * (1.0 - smoothstep(0.25, 0.85, abs(x))) * smoothstep(0.12, 0.35, vP.y) * (1.0 - smoothstep(0.45, 1.0, vP.y));
  a *= 0.11;
  gl_FragColor = vec4(vec3(1.0, 0.80, 0.58) * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** A flat glow: `half` + `r` = the racetrack it hugs, `reach` how far it spreads past it. */
function glowCard(name: string, at: V3, half: number, r: number, reach: number, gain: number, order: number, embers: boolean): THREE.Mesh {
  const g = new THREE.PlaneGeometry(2 * (half + r + reach), 2 * (r + reach)).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    name: `flagship-${name}`,
    uniforms: { uTime: clock, uDim: { value: new THREE.Vector4(half, r, reach, gain) } },
    vertexShader: /* glsl */ `varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec4 uDim;
varying vec2 vQ;
${NOISE}${BREATH}
void main() {
  float d = length(vec2(max(abs(vQ.x) - uDim.x, 0.0), vQ.y)) - uDim.y;
  ${embers
    ? `float n = fbm(vQ * 9.0 + vec2(0.0, uTime * 0.25));
  float v = (0.35 + 1.1 * n * n) * (1.0 - smoothstep(-0.10, 0.0, d));
  vec3 col = mix(vec3(0.9, 0.14, 0.01), vec3(1.0, 0.55, 0.14), n);`
    : `float k = clamp(1.0 - max(d, 0.0) / uDim.z, 0.0, 1.0);
  float v = k * k * k;
  // tongues throw a slow, uneven shimmer
  v *= 0.85 + 0.3 * fbm(vQ * 1.6 + vec2(uTime * 0.7, -uTime * 0.5));
  vec3 col = vec3(1.0, 0.42, 0.12);`}
  gl_FragColor = vec4(col * v * uDim.w * breath(uTime), ${embers ? '1.0' : '0.0'});
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: !embers, depthWrite: embers,
    ...(embers ? {} : { blending: THREE.AdditiveBlending }),
  });
  const mesh = tick(new THREE.Mesh(g, m));
  mesh.name = name;
  mesh.position.set(...at);
  mesh.renderOrder = order;
  return mesh;
}

/** The fire over a racetrack trough along x: `at` = centre of the bed's surface, floor at `yFloor`. */
export function vapourFire(at: V3, half: number, r: number, outer: { half: number; r: number; yTop: number; yFloor: number }): THREE.Object3D[] {
  let s = 17;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const seats: [number, number, number, number, number][] = [];
  const n = 15;
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n * 2 - 1;
    const tall = 0.72 + 0.28 * Math.cos(u * 1.35) + (rnd() - 0.5) * 0.24;
    seats.push([u * (half + r * 0.55), (rnd() - 0.5) * r * 0.95, 0.13 + rnd() * 0.05, 0.62 * tall, rnd()]);
  }
  const mist: [number, number, number, number, number][] = Array.from({ length: 6 }, (_, k) => [((k + 0.5) / 3 - 1) * half, (rnd() - 0.5) * r, 0.34, 1.25 + rnd() * 0.3, rnd()]);
  const sphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), half + r + 0.9);
  const flames = billboards('sternFlames', seats, FLAME, 6, sphere);
  const vapour = billboards('sternVapour', mist, VAPOUR, 7, sphere);
  for (const m of [flames, vapour]) m.position.set(at[0], at[1] - 0.02, at[2]);
  return [
    glowCard('sternEmbers', [at[0], at[1] - 0.045, at[2]], half, r, 0.02, 1.5, 0, true),
    glowCard('sternRimGlow', [at[0], outer.yTop + 0.003, at[2]], half, r, 0.2, 0.55, 4, false),
    glowCard('sternPool', [at[0], outer.yFloor + 0.024, at[2]], outer.half, outer.r, 1.5, 0.3, 3, false),
    flames,
    vapour,
  ];
}
