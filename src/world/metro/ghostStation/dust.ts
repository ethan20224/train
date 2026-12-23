import * as THREE from 'three';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { rng } from '../../concourse/geo';
import { BRACKETS, BRACKET_LEVEL, CAR_LAMPS, GAS, PASSAGE_LAMPS, PENDANTS } from './light';
import { EAST_X } from './plan';

/** Dust hanging in the gaslight, and the soft halo round each flame: one additive point cloud. */
const MOTES = 460;
export interface Dust { points: THREE.Points; update(time: number, pixelsPerMetre: number): void }
export function buildDust(): Dust {
  const r = rng(77), pos: number[] = [], kind: number[] = [];
  const lamps: Array<readonly [number, number, number, number]> = [
    ...BRACKETS.ribs.flatMap((k) => ([0, 1] as const).filter((e) => BRACKET_LEVEL[e][k]! > 0).map((e) => [BRACKETS.x[e]!, BRACKETS.y, G.zMin + k * G.bay, 1] as const)),
    ...Array.from({ length: PENDANTS.count }, (_, i) => [G.axisX, PENDANTS.y, PENDANTS.z0 + i * PENDANTS.pitch, 1.9] as const),
    ...G.posts.map(([x, z]) => [x, G.postLampY, z, 1.5] as const),
    ...PASSAGE_LAMPS.map(([x, y, z]) => [x, y, z, 0.7] as const), ...CAR_LAMPS.map(([x, y, z]) => [x, y, z, 0.6] as const),
  ];
  for (const [x, y, z, s] of lamps) { pos.push(x, y, z); kind.push(-s, 0, 0, 0); }
  for (let i = 0; i < MOTES; i++) { // most of them near a lamp, where they can be seen
    const l = lamps[Math.floor(r() * (lamps.length - 6))]!, near = i % 4 > 0;
    pos.push(near ? THREE.MathUtils.clamp(l[0] + (r() - 0.5) * 3.4, G.edgeX - 4, EAST_X - 0.2) : G.edgeX + r() * 5.6, near ? l[1] + (r() - 0.62) * 2.4 : G.y + 0.3 + r() * 3.6, near ? l[2] + (r() - 0.5) * 3.4 : G.zMin + 1 + r() * 58);
    kind.push(0.5 + 0.5 * r(), r(), r(), r());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 4));
  const u = { uTime: { value: 0 }, uPx: { value: 800 } };
  const m = new THREE.ShaderMaterial({
    name: 'ghostDust', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, fog: false, toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 aKind; uniform float uTime, uPx; varying float vA; varying float vHalo;
      void main() {
        vec3 p = position; vHalo = step(aKind.x, 0.0);
        float t = uTime;
        if (vHalo < 0.5) p += vec3(sin(t * 0.11 + aKind.y * 40.0) * 0.45, sin(t * 0.07 + aKind.z * 40.0) * 0.35 + 0.1 * sin(t * 0.31 + aKind.w * 9.0), sin(t * 0.09 + aKind.w * 40.0) * 0.5);
        vec4 mv = viewMatrix * vec4(p, 1.0); float d = max(-mv.z, 0.05);
        if (vHalo > 0.5) { gl_PointSize = min(1.15 * -aKind.x * uPx / d, 420.0); vA = 0.05; mv.xyz *= 1.0 - 0.18 / d; }
        else {
          vec3 q = p - vec3(${G.axisX.toFixed(2)}, ${PENDANTS.y.toFixed(2)}, ${PENDANTS.z0.toFixed(2)} + ${PENDANTS.pitch.toFixed(1)} * floor((p.z - ${PENDANTS.z0.toFixed(2)}) / ${PENDANTS.pitch.toFixed(1)} + 0.5));
          vec3 b = p - vec3(p.x > ${G.axisX.toFixed(2)} ? ${BRACKETS.x[1]!.toFixed(3)} : ${BRACKETS.x[0]!.toFixed(3)}, ${BRACKETS.y.toFixed(2)}, ${G.zMin.toFixed(2)} + ${G.bay.toFixed(1)} * floor((p.z - ${G.zMin.toFixed(2)}) / ${G.bay.toFixed(1)} + 0.5));
          float lit = 1.6 / (dot(q, q) + 0.5) + 0.8 / (dot(b, b) + 0.3);
          float raw = 0.011 * aKind.x * uPx / d, size = clamp(raw, 1.6, 5.0);
          gl_PointSize = size;
          vA = min(1.0, raw * raw / (size * size)) * lit * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (0.3 + aKind.y) + aKind.z * 50.0), 2.0)) * smoothstep(0.35, 1.2, d);
        }
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vHalo;
      void main() {
        vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0) discard;
        float a = vHalo > 0.5 ? (exp(-d * 7.0) - 0.0009) : exp(-d * 3.0);
        gl_FragColor = vec4(vec3(${GAS.color.map((c) => c.toFixed(3)).join(', ')}) * (vHalo > 0.5 ? 2.4 : 0.9), a * vA);
      }`,
  });
  const points = new THREE.Points(g, m);
  points.name = 'ghostDust'; points.renderOrder = 12;
  points.userData.noShadow = true; points.userData.noCapture = true;
  return { points, update(time, px) { u.uTime.value = time; u.uPx.value = px; } };
}
