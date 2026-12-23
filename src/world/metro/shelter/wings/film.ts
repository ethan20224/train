import * as THREE from 'three';
import { WINGS } from '../../../../layoutMetro';
import { rng } from '../../../concourse/geo';
import { SD, WR } from './plan';

/**
 * What is on at the picture house, with no film in the can: two silent shots drawn in the shader (hills from a carriage window; a lighthouse), eighteen
 * frames a second, with weave, grain and scratches. The beam is the same picture on its way through the room, marched in the air it lights, and the
 * dust is lit where it drifts through it. Also the headlamps of the evacuation train.
 */
export interface Film {
  objects: THREE.Object3D[]; beams: THREE.Object3D[];
  warm(): THREE.Object3D[];
  /** Brightness of the picture now, about 0.6 .. 1.1: the lamp that lights the seats follows it. */
  flicker(t: number): number;
  update(t: number, pixelsPerMetre: number): void;
  /** Headlamps: 0 out .. 1 burning. */
  wake(k: number): void;
}
const K = WINGS.cinema, Y = WR.cinema.y, [PX, PY, PZ] = K.port, S = K.screen, MIDX = (WR.cinema.x0 + WR.cinema.x1) / 2;
const uniforms = { uT: { value: 0 }, uF: { value: 1 }, uPx: { value: 800 }, uWake: { value: 0 } };
const FILM = /* glsl */ `
uniform float uT, uF;
float fH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fH(i), fH(i + vec2(1.0, 0.0)), f.x), mix(fH(i + vec2(0.0, 1.0)), fH(i + vec2(1.0, 1.0)), f.x), f.y); }
/** Brightness of the picture at uv (0..1, y up). */
float film(vec2 uv) {
  float t = floor(uT * 18.0) / 18.0, shot = mod(floor(t / 17.0), 2.0), s = mod(t, 17.0), l;
  uv += 0.0022 * vec2(fN(vec2(t * 9.0, 1.0)) - 0.5, 2.0 * (fN(vec2(t * 9.0, 7.0)) - 0.5)); vec2 p = vec2(uv.x * 2.32, uv.y);
  if (shot < 0.5) { // the long way up: hills go by, a wire dips from pole to pole
    float h1 = 0.5 + 0.17 * fN(vec2(p.x * 1.3 + t * 0.06, 3.0)) + 0.05 * fN(vec2(p.x * 5.0 + t * 0.23, 9.0)), h2 = 0.33 + 0.16 * fN(vec2(p.x * 1.9 + t * 0.22, 21.0)) + 0.03 * fN(vec2(p.x * 9.0 + t, 5.0)), h3 = 0.14 + 0.09 * fN(vec2(p.x * 3.0 + t * 1.1, 40.0));
    float sun = length(p - vec2(1.62, 0.74)); l = 0.6 + 0.3 * uv.y + 0.5 * smoothstep(0.09, 0.075, sun) + 0.3 * exp(-sun * 4.0) + 0.16 * (fN(vec2(p.x * 2.0 + t * 0.03, p.y * 7.0)) - 0.5);
    l = mix(l, 0.42 + 0.06 * fN(p * 20.0), smoothstep(0.004, -0.004, p.y - h1)); l = mix(l, 0.27 + 0.12 * fN(vec2(p.x * 9.0 + t * 1.0, p.y * 34.0)), smoothstep(0.004, -0.004, p.y - h2)); l = mix(l, 0.09 + 0.12 * fN(vec2(p.x * 12.0 + t * 4.4, p.y * 40.0)), smoothstep(0.008, -0.008, p.y - h3));
    float u = fract(p.x * 0.42 + t * 0.46), pole = smoothstep(0.012, 0.006, abs(u - 0.5) / 0.42 * 0.42) * step(p.y, 0.9), arm = step(abs(u - 0.5), 0.04) * step(abs(p.y - 0.84), 0.01), wire = smoothstep(0.006, 0.002, abs(p.y - (0.84 - 0.13 * (1.0 - pow(abs(fract(u) - 0.0) * 2.0 - 1.0, 2.0)) * step(0.0, u)))); l = mix(l, 0.05, max(max(pole, arm), 0.55 * wire));
    vec2 w = abs(uv - 0.5); l *= 1.0 - 0.96 * smoothstep(0.462, 0.47, max(w.x, w.y * 0.985)); // the carriage window
  } else { // low tide: a light goes round
    float sea = 0.36, a = t * 0.9, tower = step(abs(p.x - 1.55 - 0.0), 0.036 - 0.018 * (p.y - 0.3)) * step(p.y, 0.72) * step(0.3, p.y), rock = smoothstep(0.004, -0.004, p.y - 0.36 + 0.9 * abs(p.x - 1.55) * abs(p.x - 1.55) - 0.045 * fN(vec2(p.x * 14.0, 2.0)));
    vec2 d = p - vec2(1.55, 0.735); float ang = atan(d.y, d.x), face = cos(a); l = 0.17 + 0.16 * uv.y + 0.2 * smoothstep(0.35, 0.8, fN(vec2(p.x * 1.6 + t * 0.05, p.y * 5.0)));
    float beam = exp(-abs(d.y) / (0.012 + 0.09 * abs(d.x))) * step(0.0, d.x * face) * abs(face); l += 0.75 * beam * exp(-abs(d.x) * 0.5); l += 1.2 * exp(-length(d) * 26.0) * (0.5 + 0.5 * abs(sin(a)));
    if (p.y < sea) { float q = sea - p.y, g = fN(vec2(p.x * 5.0 / (0.12 + q), q * 90.0 - t * 1.4)); l = 0.1 + 0.2 * g * smoothstep(0.0, 0.2, q) + 0.35 * step(0.78, g) * exp(-abs(p.x - 1.55) * 2.4) * abs(face); }
    l = mix(l, 0.03, max(tower * 0.8, rock));
  }
  l = mix(l, 0.0, smoothstep(0.35, 0.0, s) + smoothstep(16.6, 17.0, s)); // cut to black and in again
  float sc = step(0.9975, fH(vec2(floor(uv.x * 420.0), floor(t * 6.0)))); l = mix(l, 0.95, 0.4 * sc * step(0.3, fN(vec2(uv.y * 6.0, t * 18.0))));
  vec2 b = uv - vec2(fH(vec2(floor(t * 18.0), 3.0)), fH(vec2(floor(t * 18.0), 8.0))); l = mix(l, 0.06, step(0.55, fH(vec2(floor(t * 18.0), 5.0))) * smoothstep(0.012, 0.006, length(b * vec2(2.3, 1.0) + 0.006 * fN(uv * 60.0))));
  return clamp(l, 0.0, 1.35) * uF;
}`;
const f = (v: number): string => v.toFixed(4);

function dustAndCone(): { dust: THREE.Points; geo: THREE.BufferGeometry } {
  const r = rng(515), pos: number[] = [], seed: number[] = []; for (let i = 0; i < 520; i++) { const t = 0.06 + 0.9 * r(); pos.push(PX + (MIDX - PX) * t + (r() - 0.5) * 1.15 * S.w * t, Y + PY + (S.y - PY) * t + (r() - 0.5) * 1.2 * S.h * t, PZ + (S.z - PZ) * t); seed.push(r(), r(), r(), r()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  const IN = /* glsl */ `
/** Where a point is in the beam: x, y -1..1 across it, z 0 at the port .. 1 at the screen. */
vec3 inBeam(vec3 p) { float t = (${f(PZ)} - p.z) / ${f(PZ - S.z)}; vec2 c = mix(vec2(${f(PX)}, ${f(Y + PY)}), vec2(${f(MIDX)}, ${f(Y + S.y)}), t), h = mix(vec2(0.05, 0.03), vec2(${f(S.w / 2)}, ${f(S.h / 2)}), t); return vec3((p.xy - c) / max(h, 1e-3), t); }`;
  const dust = new THREE.Points(g, new THREE.ShaderMaterial({ name: 'cinemaDust', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms,
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uPx; varying float vL; ${FILM} ${IN}
      void main() { vec3 p = position + 0.35 * vec3(sin(uT * 0.11 + aSeed.x * 40.0), sin(uT * 0.07 + aSeed.y * 40.0) + 0.4 * sin(uT * 0.31 + aSeed.w * 9.0), sin(uT * 0.09 + aSeed.z * 40.0)); vec3 b = inBeam(p); vec4 mv = viewMatrix * vec4(p, 1.0); float d = max(-mv.z, 0.05), raw = 0.011 * (0.45 + aSeed.w) * uPx / d, size = clamp(raw, 1.6, 5.0);
        float edge = smoothstep(1.02, 0.94, max(abs(b.x), abs(b.y))) * step(0.02, b.z) * step(b.z, 0.995); vL = edge * film(b.xy * vec2(-0.5, 0.5) + 0.5) * min(1.0, raw * raw / (size * size)) * (0.5 + 1.0 * pow(0.5 + 0.5 * sin(uT * (0.5 + aSeed.x * 1.4) + aSeed.y * 50.0), 3.0)) / (0.16 + 1.5 * b.z) * smoothstep(0.35, 1.2, d); gl_PointSize = size; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `varying float vL; void main() { vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0) discard; gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * vL * exp(-d * 2.6), 1.0); }`,
  })); dust.name = 'cinemaDust'; dust.renderOrder = 13; dust.frustumCulled = false;
  // the beam's own shape: a long pyramid from the port to the screen
  const q = (t: number, x: number, y: number): [number, number, number] => [PX + (MIDX - PX) * t + x * (0.05 + (S.w / 2 - 0.05) * t), Y + PY + (S.y - PY) * t + y * (0.03 + (S.h / 2 - 0.03) * t), PZ + (S.z - PZ) * t], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const, P: number[] = [], t0 = 0.012, t1 = 0.994;
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => void P.push(...a, ...b, ...c, ...a, ...c, ...d); C.forEach(([x, y], i) => { const [u, v] = C[(i + 1) % 4]!; quad(q(t0, x, y), q(t0, u, v), q(t1, u, v), q(t1, x, y)); }); quad(q(t0, -1, 1), q(t0, 1, 1), q(t0, 1, -1), q(t0, -1, -1)); quad(q(t1, -1, -1), q(t1, 1, -1), q(t1, 1, 1), q(t1, -1, 1));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return { dust, geo };
}

export function buildFilm(): Film {
  const { dust, geo } = dustAndCone();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h).translate(MIDX, Y + S.y, S.z), new THREE.ShaderMaterial({ name: 'cinemaScreen', fog: false, toneMapped: false, uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec2 vUv; ${FILM} void main() { float l = film(vUv), t = floor(uT * 18.0); l += (0.09 * (fH(gl_FragCoord.xy + t * 17.0) - 0.5)) * (0.35 + l); vec2 q = vUv - 0.5; l *= 1.0 - 0.75 * dot(q, q); vec2 e = smoothstep(vec2(0.0), vec2(0.006, 0.014), vUv) * smoothstep(vec2(0.0), vec2(0.006, 0.014), 1.0 - vUv); gl_FragColor = vec4(mix(vec3(0.7, 0.86, 1.0), vec3(1.0, 0.95, 0.84), smoothstep(0.0, 0.6, l)) * max(l, 0.0) * max(l, 0.0) * 2.3 * e.x * e.y + 0.012, 1.0); }`,
  })); screen.name = 'cinemaScreen';
  const beam = new THREE.Mesh(geo, new THREE.ShaderMaterial({ name: 'cinemaBeam', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms,
    vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `varying vec3 vP; ${FILM}
      const vec3 A = vec3(${f(PX)}, ${f(Y + PY)}, ${f(PZ)}); const vec2 SC = vec2(${f(MIDX)}, ${f(Y + S.y)}), H0 = vec2(0.05, 0.03), H1 = vec2(${f(S.w / 2)}, ${f(S.h / 2)}); const float D = ${f(PZ - S.z)};
      void main() {
        vec3 o = cameraPosition, d = normalize(vP - o); // every side of the beam is linear in the point: clip the ray by all six
        float to = (A.z - o.z) / D, td = -d.z / D, a = 0.0, b = 60.0; vec2 co = o.xy - mix(A.xy, SC, to), cd = d.xy - (SC - A.xy) * td, ho = mix(H0, H1, to), hd = (H1 - H0) * td;
        for (int i = 0; i < 6; i++) { float n = i == 0 ? co.x + ho.x : i == 1 ? ho.x - co.x : i == 2 ? co.y + ho.y : i == 3 ? ho.y - co.y : i == 4 ? to - 0.012 : 0.994 - to, m = i == 0 ? cd.x + hd.x : i == 1 ? hd.x - cd.x : i == 2 ? cd.y + hd.y : i == 3 ? hd.y - cd.y : i == 4 ? td : -td; if (abs(m) < 1e-6) { if (n < 0.0) discard; } else if (m > 0.0) a = max(a, -n / m); else b = min(b, -n / m); }
        if (b <= a) discard;
        if (abs(length(vP - o) - b) > 0.02 + 0.004 * b) discard; // of its two skins the far one does the work, from outside as from within
        float s = (b - a) / 14.0, j = fH(gl_FragCoord.xy + fract(uT) * 61.0), l = 0.0;
        for (int i = 0; i < 14; i++) { float u = a + (float(i) + j) * s, t = to + td * u; vec2 h = ho + hd * u, q = (co + cd * u) / h; vec3 p = o + d * u; float haze = 0.62 + 0.7 * fN(p.xy * 1.3 + vec2(uT * 0.06, p.z * 0.9 - uT * 0.04)); vec2 e = smoothstep(vec2(1.0), vec2(0.93), abs(q)); l += film(q * vec2(-0.5, 0.5) + 0.5) * haze * e.x * e.y / (0.03 + t * t * 1.5 + 0.22 * t); }
        float fwd = 0.55 + 0.75 * pow(max(0.0, dot(d, normalize(A - vec3(SC, ${f(S.z)})))), 2.0); // dust throws light forward: brightest looking back at the port
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * l * s * 0.085 * fwd, 1.0);
      }`,
  })); beam.name = 'cinemaBeam'; beam.renderOrder = 12;

  // headlamps: two cones of lit air down the tunnel
  const cones = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], v: number[] = [], z0 = SD.noseZ - 0.12, y0 = WR.siding.y - SD.rail + 1.02, L = 20; for (const s of [-1, 1]) { const x = SD.track + s * 0.82; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.28319, b = ((i + 1) / 24) * 6.28319, q = (t: number, k: number): void => { const r = 0.11 + 1.75 * k; pos.push(x + r * Math.cos(t), y0 + r * Math.sin(t) * 0.8, z0 - L * k); nor.push(Math.cos(t), Math.sin(t), 0); v.push(k); }; q(a, 0); q(b, 0); q(b, 1); q(a, 0); q(b, 1); q(a, 1); } }
  cones.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cones.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); cones.setAttribute('aV', new THREE.Float32BufferAttribute(v, 1));
  const lamps = new THREE.Mesh(cones, new THREE.ShaderMaterial({ name: 'sidingBeam', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms,
    vertexShader: 'attribute float aV; varying float vV; varying vec3 vN, vE; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vV = aV; vN = normal; vE = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float uWake; varying float vV; varying vec3 vN, vE; void main() { float d = length(vE), n = abs(dot(normalize(vN), vE / d)); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * uWake * n * n * pow(1.0 - vV, 2.2) * 0.34 * smoothstep(0.3, 2.0, d), 1.0); }',
  })); lamps.name = 'sidingBeam'; lamps.renderOrder = 12;

  return {
    objects: [screen, beam, dust], beams: [lamps],
    warm: () => [screen, beam, dust, lamps].map((o) => { const e = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['aSeed', 4], ['aV', 1]] as const) e.setAttribute(n, new THREE.Float32BufferAttribute(new Array(3 * s).fill(0), s)); return o === dust ? new THREE.Points(e, dust.material) : new THREE.Mesh(e, (o as THREE.Mesh).material as THREE.Material); }),
    flicker(t) { const q = Math.floor(t * 18), n = Math.abs(Math.sin(q * 12.9898) * 43758.5453) % 1, s = t % 17, cut = Math.min(1, Math.max(0, (s - 0.05) / 0.35)) * Math.min(1, Math.max(0, (17 - s) / 0.4)), shot = Math.floor(t / 17) % 2; uniforms.uF.value = 0.94 + 0.1 * n; return (shot ? 0.5 + 0.22 * Math.abs(Math.cos(t * 0.9)) : 1) * cut * (0.86 + 0.24 * n); },
    update(t, px) { uniforms.uT.value = t % 3400; uniforms.uPx.value = px; },
    wake(k) { uniforms.uWake.value = k; lamps.visible = k > 0.001; },
  };
}
