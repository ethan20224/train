import * as THREE from 'three';
import { rng } from '../../concourse/geo';
import type { Lamp } from './light';

/** What makes the light visible in the refuge: a faint cone under each shaded lamp and dust turning in it. Two small additive draws a room. */
const uniforms = { uTime: { value: 0 }, uPx: { value: 800 } };
const shared = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms } as const;
const cone = new THREE.ShaderMaterial({
  ...shared, name: 'shelterCone', side: THREE.DoubleSide,
  vertexShader: /* glsl */ `attribute vec4 aLamp; varying vec3 vC, vN, vV; varying float vT;
    void main() { vec4 w = modelMatrix * vec4(position, 1.0); vN = normal; vV = cameraPosition - w.xyz; vC = aLamp.rgb; vT = aLamp.w; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `varying vec3 vC, vN, vV; varying float vT;
    void main() { float d = length(vV), f = abs(dot(normalize(vN), vV / d)); gl_FragColor = vec4(vC, f * f * pow(1.0 - vT, 1.7) * 0.075 * smoothstep(0.4, 1.8, d)); }`,
});
const dust = new THREE.ShaderMaterial({
  ...shared, name: 'shelterDust',
  vertexShader: /* glsl */ `attribute vec4 aLamp; attribute vec4 aSeed; uniform float uTime, uPx; varying vec4 vC;
    void main() {
      vec3 p = position + vec3(sin(uTime * 0.13 + aSeed.x * 40.0) * 0.3, sin(uTime * 0.08 + aSeed.y * 40.0) * 0.28, sin(uTime * 0.11 + aSeed.z * 40.0) * 0.3);
      vec4 mv = viewMatrix * vec4(p, 1.0); float d = max(-mv.z, 0.05), raw = 0.0075 * (0.5 + aSeed.w) * uPx / d, size = clamp(raw, 1.5, 4.5);
      gl_PointSize = size; vC = vec4(aLamp.rgb, min(1.0, raw * raw / (size * size)) * aLamp.w * (0.3 + 0.7 * pow(0.5 + 0.5 * sin(uTime * (0.4 + aSeed.x) + aSeed.y * 50.0), 2.0)) * smoothstep(0.3, 1.0, d));
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `varying vec4 vC; void main() { vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0) discard; gl_FragColor = vec4(vC.rgb, vC.a * exp(-d * 3.0)); }`,
});

export function buildAir(name: string, lamps: readonly Lamp[], floorY: number): THREE.Object3D[] {
  const shaded = lamps.filter((l) => l.cut && l.power > 1 && !l.b); if (!shaded.length) return [];
  const r = rng(name.length * 977 + shaded.length), pos: number[] = [], nor: number[] = [], lam: number[] = [], dp: number[] = [], dl: number[] = [], ds: number[] = [];
  for (const l of shaded) {
    const [x, y, z] = l.a, h = Math.min(1.75, (y - floorY) * 0.85), r0 = 0.17, r1 = 0.17 + h * 0.75, n = 22, k = Math.min(1.3, l.power / 12);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, q = (t: number, v: number): void => { const R = v ? r1 : r0; pos.push(x + R * Math.cos(t), y - v * h, z + R * Math.sin(t)); const s = 1 / Math.hypot(1, 0.75); nor.push(Math.cos(t) * s, 0.75 * s, Math.sin(t) * s); lam.push(l.color[0] * k, l.color[1] * k, l.color[2] * k, v); };
      q(a, 0); q(b, 0); q(b, 1); q(a, 0); q(b, 1); q(a, 1);
    }
    for (let i = 0; i < 46; i++) { const v = 0.1 + 1.8 * r(), R = (0.2 + v * 1.1) * Math.sqrt(r()), a = r() * 6.283; dp.push(x + R * Math.cos(a), Math.max(floorY + 0.3, y - v), z + R * Math.sin(a)); dl.push(...l.color, 0.75 / (0.4 + v * v + R * R)); ds.push(r(), r(), r(), r()); }
  }
  const make = (a: number[], extra: Record<string, readonly [number[], number]>): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); for (const [n, [v, s]] of Object.entries(extra)) g.setAttribute(n, new THREE.Float32BufferAttribute(v, s)); return g; };
  const c = new THREE.Mesh(make(pos, { normal: [nor, 3], aLamp: [lam, 4] }), cone), d = new THREE.Points(make(dp, { aLamp: [dl, 4], aSeed: [ds, 4] }), dust);
  c.name = `shelterCone_${name}`; d.name = `shelterDust_${name}`; c.renderOrder = 11; d.renderOrder = 12;
  for (const o of [c, d]) { o.userData.noShadow = true; o.userData.noCapture = true; }
  return [c, d];
}
export function updateAir(dt: number, pixelsPerMetre: number): void { uniforms.uTime.value += dt; uniforms.uPx.value = pixelsPerMetre; }
