import * as THREE from 'three';
import { daylight } from '../daylight/state';
import { sky } from '../lodge/patterns';
import { F, POOL, PRIV, PRIVS, VAULT } from './plan';

/** Three small materials for what the shared one cannot do: panes, lines of light that run, and everything in the air (jets, dust, water, steam). */
const clock = { value: 0 };
export const tick = (): void => { clock.value = sky.value.z; };
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : v.toFixed(4)), MID = (VAULT.z0 + VAULT.z1) / 2;
const NOISE = /* glsl */ `float gH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gN(vec2 p) { vec2 i = floor(p), g = fract(p); g = g * g * (3.0 - 2.0 * g); return mix(mix(gH(i), gH(i + vec2(1.0, 0.0)), g.x), mix(gH(i + vec2(0.0, 1.0)), gH(i + vec2(1.0, 1.0)), g.x), g.y); }`;
const INST = 'vec4 w = vec4(position, 1.0); vec3 n = normal;\n#ifdef USE_INSTANCING\n w = instanceMatrix * w; n = mat3(instanceMatrix) * n;\n#endif\n w = modelMatrix * w; n = mat3(modelMatrix) * n;';

// ---- glass -----------------------------------------------------------------------------------------------------------------------------------
/** uv.x: 0 clear with rows of small dots at eye height (so nobody walks into it), 1 clear; above 2: fluted below that height minus 2 (world, over the floor). */
const glassMaterial = new THREE.ShaderMaterial({
  name: 'lockGlass', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms: { uDay: daylight.uniform, uAmber: { value: 0 }, /** how far each room's glass has gone milky: check, air, showers, dressing */ uFrost: { value: new THREE.Vector4() }, uTime: clock },
  vertexShader: /* glsl */ `varying vec3 vP, vN; varying float vK, vG; void main() { ${INST} vP = w.xyz; vN = n; vK = uv.x; vG = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */ `uniform vec3 uDay; uniform vec4 uFrost; uniform float uTime; varying vec3 vP, vN; varying float vK, vG; ${NOISE}
const vec4 X0 = vec4(${PRIVS.map((p) => f(PRIV[p].x[0])).join(', ')}), X1 = vec4(${PRIVS.map((p) => f(PRIV[p].x[1])).join(', ')});
/** The wave: it starts at one side and rolls across, a little ragged at its front. */
float roll(float k, float t) { return k <= 0.0 ? 0.0 : smoothstep(0.0, 0.2, k * 1.32 - clamp(t, 0.0, 1.0) - 0.1 * gN(vP.xy * 5.0 + vP.z * 5.0)); }
float milk(float h) {
  if (vG < 0.5) return 0.0; vec4 t = (vec4(vP.x) - X0) / (X1 - X0) * 0.85 + 0.15 * h / 3.3;
  if (vG < 5.0) { int i = int(vG + 0.5) - 1; float q = i == 0 ? (vP.z - 45.4) / 7.8 : t[i]; return roll(uFrost[i], q); }
  if (vG < 8.5) { if (vP.x < 88.0) return roll(uFrost.x, 0.5); if (vP.x < 92.0) return roll(uFrost.y, 0.5); return roll(vP.x < 97.0 ? max(uFrost.y, uFrost.z) : max(uFrost.z, uFrost.w), 0.5); }
  float a = 0.0; if (h < 2.6) for (int i = 0; i < 4; i++) if (vP.x > X0[i] && vP.x < X1[i]) a = roll(uFrost[i], t[i]); return a; }
/** What a pane shows of the hall in the direction r. */
vec3 hall(vec3 p, vec3 r) {
  vec3 base = uDay * 0.16 + vec3(0.05, 0.036, 0.022); if (r.y < 0.02) { float t = (p.y - ${f(F)}) / max(-r.y, 0.02); return base * (0.75 + 0.3 * smoothstep(8.0, 0.0, t)); }
  float t = 9.4 / r.y; vec2 h = p.xz + r.xz * t; float z = abs(h.y - ${f(MID)}), inside = step(z, 11.6) * step(${f(VAULT.x0)}, h.x) * step(h.x, ${f(VAULT.x1)}); float px = (abs(fract((h.x - ${f(VAULT.x0)}) / ${f(VAULT.bay)}) - 0.5) - 0.27) * ${f(VAULT.bay)}, pz = abs(z - 5.9) - 0.85, on = smoothstep(0.3, -0.2, px) * smoothstep(0.3, -0.2, pz);
  return base * mix(0.5, 1.25, inside) + uDay * on * inside * 2.4; }
void main() {
  vec3 v = normalize(vP - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.0) n = -n; n = normalize(n + 0.004 * (vec3(gN(vP.xy * 0.9 + vP.z), gN(vP.zy * 0.9 + vP.x), 0.5) - 0.5)); float c = clamp(dot(-v, n), 0.0, 1.0), fre = 0.045 + 0.8 * pow(1.0 - c, 5.0); vec3 col = hall(vP, reflect(v, n)) * fre; float a = 0.035 + 0.55 * fre;
  float h = vP.y - ${f(F)}, u = dot(vP.xz, vec2(abs(n.z), abs(n.x)));
  if (vK < 0.5) { vec2 q = vec2(fract(u / 0.105) - 0.5, 0.0) * 0.105; float d = min(length(vec2(q.x, h - 1.02)), min(length(vec2(fract(u / 0.105 + 0.5) * 0.105 - 0.0525, h - 1.09)), length(vec2(q.x, h - 1.62)))), e = fwidth(u) + 0.001, m = smoothstep(0.018 + e, 0.018 - e, d) * smoothstep(0.09, 0.02, e); a = mix(a, 0.62, m); col = mix(col, uDay * vec3(0.4, 0.45, 0.36) * 0.62, m); float s = smoothstep(0.62, 0.9, gN(vP.xy * vec2(1.3, 2.1) + 3.0)) * 0.012; a += s; col += s * uDay * 0.4; }
  else if (vK > 2.0) { float fl = smoothstep(0.012, -0.012, h - (vK - 2.0)); float s = 0.5 + 0.5 * sin(u * 157.0); s = mix(s, 0.5, smoothstep(0.004, 0.012, fwidth(u))); a = mix(a, 0.6 + 0.16 * s, fl); col = mix(col, (uDay * 0.42 + vec3(0.2, 0.15, 0.1)) * (0.5 + 0.5 * s) * 0.62, fl); }
  { float m = milk(h); if (m > 0.0) { float cl = 0.93 + 0.07 * gN(vP.xy * 1.3 + vP.z) + 0.03 * gN(vP.xy * 60.0); float ux = vP.x * abs(n.z) + vP.z * abs(n.x), mist = gN(vec2(ux * 0.9, h * 0.7) + 3.0) * 0.6 + 0.4 * gN(vec2(ux * 2.3, h * 1.9)); vec3 warm = vec3(1.0, 0.7, 0.4) * exp(-pow((h - 1.9) / 1.15, 2.0)); vec3 lit = (uDay * vec3(0.3, 0.29, 0.25) + warm * (0.3 + 0.32 * mist)) * cl * (0.72 + 0.4 * mist) + 0.12 * fre * vec3(1.0); float rim = m * (1.0 - m) * 4.0; col = mix(col, lit * (1.0 + 0.6 * rim), m); a = mix(a, 0.965, m); } }
  gl_FragColor = vec4(col / max(a, 1e-3), a); }`,
});
export const frost = glassMaterial.uniforms.uFrost as THREE.IUniform<THREE.Vector4>;
export const glass = (): THREE.ShaderMaterial => glassMaterial;

// ---- lines of light ---------------------------------------------------------------------------------------------------------------------------
/** aT: how far along its line a point is (0..1 on the arch, metres on a floor); aI: which line. */
export interface GlowUniforms { uBase: THREE.IUniform<THREE.Color>; uHot: THREE.IUniform<THREE.Color>; uSweep: THREE.IUniform<number>; uWide: THREE.IUniform<number>; uPulse: THREE.IUniform<number>; uFrom: THREE.IUniform<number>; uTo: THREE.IUniform<number>; [k: string]: THREE.IUniform }
export function glow(mode: 'arch' | 'floor'): THREE.ShaderMaterial & { uniforms: GlowUniforms } {
  const m = new THREE.ShaderMaterial({ name: `lockGlow`, side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms: { uTime: clock, uFloor: { value: mode === 'floor' ? 1 : 0 }, uBase: { value: new THREE.Color(1, 1, 1) }, uHot: { value: new THREE.Color(1, 1, 1) }, uSweep: { value: -9 }, uWide: { value: 0.1 }, uPulse: { value: 0 }, uFrom: { value: -99 }, uTo: { value: 1e4 } },
    vertexShader: /* glsl */ `attribute float aT, aI; varying float vT, vI; varying vec3 vN, vV; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vN = normal; vV = cameraPosition - w.xyz; vT = aT; vI = aI; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform float uTime, uFloor, uSweep, uWide, uPulse, uFrom, uTo; uniform vec3 uBase, uHot; varying float vT, vI; varying vec3 vN, vV;
void main() { float edge = 0.62 + 0.38 * abs(dot(normalize(vN), normalize(vV))); vec3 c;
  if (uFloor > 0.5) { float d = vT - uSweep, on = smoothstep(-3.0, 0.5, d) * smoothstep(9.0, 2.0, d), run = pow(max(0.0, 1.0 - abs(fract((vT - uTime * 3.2) / 6.0) - 0.5) * 5.0), 2.0) * smoothstep(-0.5, 1.5, d) * smoothstep(12.0, 5.0, d), back = smoothstep(0.0, -1.0, vT - uFrom), fwd = smoothstep(0.0, 1.0, vT - uTo); c = uBase * (0.5 + 1.1 * on) + uHot * run * uPulse; c = mix(c, vec3(0.16, 0.42, 0.17) * 0.8, back); c *= 1.0 - 0.75 * fwd; }
  else { float s = uSweep - 0.13 * vI, k = exp(-pow((vT - s) / uWide, 2.0)); c = mix(uBase * (0.86 + 0.1 * sin(uTime * 1.3 + vI * 0.8 + vT * 3.0)), uHot, clamp(k, 0.0, 1.0)); }
  gl_FragColor = vec4(c * edge, 1.0); }`,
  }); return m as THREE.ShaderMaterial & { uniforms: GlowUniforms };
}
/** Writes aT and aI for a geometry. */
export const tagged = (g: THREE.BufferGeometry, t: (x: number, y: number, z: number, i: number) => number, line: number): THREE.BufferGeometry => { const p = g.getAttribute('position'), T = new Float32Array(p.count), I = new Float32Array(p.count).fill(line); for (let i = 0; i < p.count; i++) T[i] = t(p.getX(i), p.getY(i), p.getZ(i), i); g.setAttribute('aT', new THREE.BufferAttribute(T, 1)); g.setAttribute('aI', new THREE.BufferAttribute(I, 1)); for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'aT', 'aI'].includes(n)) g.deleteAttribute(n); return g; };

// ---- air ----------------------------------------------------------------------------------------------------------------------------------------
/** One card in the air: where it starts, which way and how far it goes, how wide it is, and what it is: 0 jet, 1 dust carried off, 2 drop, 3 steam, 4 splash. */
export interface Mote { p: readonly [number, number, number]; d: readonly [number, number, number]; w: number; kind: 0 | 1 | 2 | 3 | 4; speed: number }
export function motes(list: readonly Mote[]): THREE.BufferGeometry {
  const n = list.length, P = new Float32Array(n * 12), D = new Float32Array(n * 12), S = new Float32Array(n * 16), C = new Float32Array(n * 8), id = new Uint32Array(n * 6); let s = 11; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  list.forEach((m, i) => { const seed = rnd(); for (let q = 0; q < 4; q++) { P.set(m.p, (i * 4 + q) * 3); D.set(m.d, (i * 4 + q) * 3); S.set([m.w, m.kind, m.speed, seed], (i * 4 + q) * 4); C.set([q === 0 || q === 3 ? -1 : 1, q < 2 ? 0 : 1], (i * 4 + q) * 2); } id.set([0, 1, 2, 0, 2, 3].map((q) => i * 4 + q), i * 6); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aD', new THREE.BufferAttribute(D, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 4)); g.setAttribute('aC', new THREE.BufferAttribute(C, 2)); g.setIndex(new THREE.BufferAttribute(id, 1)); return g;
}
export function airborne(): THREE.ShaderMaterial & { uniforms: { uOn: THREE.IUniform<number>; uLight: THREE.IUniform<THREE.Color>; uBox: THREE.IUniform<THREE.Vector4>; [k: string]: THREE.IUniform } } {
  return new THREE.ShaderMaterial({ name: 'lockAir', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms: { uTime: clock, uOn: { value: 0 }, uLight: { value: new THREE.Color(1, 0.96, 0.9) }, uBox: { value: new THREE.Vector4(-1e4, 1e4, -1e4, 1e4) } },
    vertexShader: /* glsl */ `attribute vec3 aD; attribute vec4 aS; attribute vec2 aC; uniform float uTime, uOn; varying vec3 vP; varying vec2 vC; varying float vA, vKind, vSeed, vLife;
void main() { vec3 p = position, d = aD; float k = aS.y, seed = aS.w, life = fract(uTime * aS.z + seed * 7.31), L = length(d); vec3 dir = d / max(L, 1e-4), base = p, to; float w = aS.x, a = uOn;
  if (k < 0.5) { to = p + d; vec3 mid = mix(p, to, aC.y); vec3 side = normalize(cross(dir, cameraPosition - mid)); base = mid + side * aC.x * w * (0.16 + 0.84 * aC.y); }
  else { vec3 at; float len;
    if (k < 1.5) { float sw = 0.16 * sin(life * 9.0 + seed * 40.0); at = p + d * life + vec3(sw, 0.1 * sin(life * 7.0 + seed * 20.0) - 0.5 * life * life, 0.12 * cos(life * 8.0 + seed * 31.0)); len = 0.05; a *= smoothstep(0.0, 0.1, life) * smoothstep(1.0, 0.7, life); }
    else if (k < 2.5) { at = p + d * life * (0.55 + 0.45 * life); len = 0.17; a *= smoothstep(1.0, 0.96, life); }
    else if (k < 3.5) { at = p + d * life + vec3(0.12 * sin(uTime * 0.4 + seed * 20.0), 0.0, 0.1 * cos(uTime * 0.33 + seed * 30.0)) * life; len = 0.0; w *= 0.45 + 1.1 * life; a *= smoothstep(0.0, 0.25, life) * smoothstep(1.0, 0.35, life); }
    else { at = p + d * life + vec3(0.0, 0.16 * life * (1.0 - life) * 4.0, 0.0); len = 0.012; a *= 1.0 - life; }
    vec3 toEye = normalize(cameraPosition - at); if (k > 2.5 && k < 3.5) { vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), toEye)), u = cross(toEye, r); base = at + (r * aC.x + u * (aC.y * 2.0 - 1.0)) * w; a *= smoothstep(0.5, 1.6, distance(cameraPosition, at)); } else { vec3 side = normalize(cross(dir, toEye)); base = at + side * aC.x * w - dir * (aC.y - 0.5) * len; } }
  vC = aC; vP = base; vA = a * (k > 0.5 && k < 1.5 ? smoothstep(0.25, 0.9, distance(cameraPosition, base)) : 1.0); vKind = k; vSeed = seed; vLife = life; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(base, 1.0); if (a <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 uLight; uniform float uTime; uniform vec4 uBox; varying vec3 vP; varying vec2 vC; varying float vA, vKind, vSeed, vLife; ${NOISE}
void main() { float x = abs(vC.x), y = vC.y, a;
  if (vKind < 0.5) { float st = gN(vec2(vC.x * 5.0 + vSeed * 40.0, y * 7.0 - uTime * 17.0)), fine = gN(vec2(vC.x * 16.0 + vSeed * 17.0, y * 15.0 - uTime * 31.0)); a = pow(1.0 - x, 1.4) * pow(1.0 - y, 1.25) * (0.25 + 0.9 * st * st + 0.5 * fine * fine) * smoothstep(0.0, 0.03, y) * 0.34; }
  else if (vKind < 1.5) a = (1.0 - x) * smoothstep(0.0, 0.5, y) * smoothstep(1.0, 0.5, y) * 0.85;
  else if (vKind < 2.5) a = (1.0 - x * x) * smoothstep(0.0, 0.25, y) * smoothstep(1.0, 0.55, y) * 0.4;
  else if (vKind < 3.5) { vec2 q = vec2(vC.x, y * 2.0 - 1.0); float r = length(q), n = gN(q * 1.7 + vec2(vSeed * 30.0, vSeed * 9.0 - uTime * 0.16)) * 0.65 + 0.35 * gN(q * 4.1 + vec2(vSeed * 11.0, -uTime * 0.27)); a = smoothstep(1.0, 0.1, r) * smoothstep(0.25, 0.85, n + 0.25 * (1.0 - r)) * 0.075; }
  else a = (1.0 - x) * 0.5;
  if (vKind > 2.5 && vKind < 3.5) a *= smoothstep(0.0, 0.5, min(min(vP.x - uBox.x, uBox.y - vP.x), min(vP.z - uBox.z, uBox.w - vP.z))) * smoothstep(0.0, 0.4, vP.y - ${f(F)});
  a *= vA; if (a < 0.001) discard; gl_FragColor = vec4(uLight, a); }`,
  }) as never;
}

// ---- the water trap ---------------------------------------------------------------------------------------------------------------------------------
/** The face of the water, from above and from under it; uMe: where somebody stands in it and how much they stir. */
export function poolFace(): THREE.ShaderMaterial & { uniforms: { uMe: THREE.IUniform<THREE.Vector3>; [k: string]: THREE.IUniform } } {
  return new THREE.ShaderMaterial({ name: 'lockPool', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms: { uTime: clock, uDay: daylight.uniform, uMe: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform float uTime; uniform vec3 uDay, uMe; varying vec3 vP; ${NOISE}
float H(vec2 p) { float d = distance(p, uMe.xy); return 0.5 * gN(p * 3.1 + vec2(uTime * 0.35, -uTime * 0.22)) + 0.26 * gN(p * 7.3 - vec2(uTime * 0.5, uTime * 0.41)) + 0.1 * gN(p * 17.0 + uTime * 0.7) + uMe.z * 0.5 * sin(d * 17.0 - uTime * 8.5) * exp(-d * 1.7); }
void main() { vec2 p = vP.xz; float e = 0.03, h = H(p); vec3 n = normalize(vec3((h - H(p + vec2(e, 0.0))) * 1.15, 1.0, (h - H(p + vec2(0.0, e))) * 1.15)), v = normalize(vP - cameraPosition), c; float a;
  float kx = min(vP.x - ${f(POOL.x[0])}, ${f(POOL.x[3])} - vP.x), kz = min(vP.z - ${f(POOL.z[0])}, ${f(POOL.z[1])} - vP.z), edge = smoothstep(0.07, 0.0, min(kx, kz) + 0.03 * h);
  if (v.y < 0.0) { float ci = clamp(-dot(v, n), 0.0, 1.0), fre = 0.03 + 0.85 * pow(1.0 - ci, 4.5); vec3 r = reflect(v, n); r.y = abs(r.y); float t = 9.0 / max(r.y, 0.06); vec2 q = p + r.xz * t; float dx = abs(fract((q.x - ${f(VAULT.x0)}) / ${f(VAULT.bay)}) - 0.5) * ${f(VAULT.bay)}, on = smoothstep(0.75, 0.15, dx) * smoothstep(3.2, 1.6, abs(abs(q.y - ${f(MID)}) - 5.9));
    vec3 sky = uDay * (0.34 + 2.6 * on) + vec3(0.12, 0.085, 0.05), body = uDay * vec3(0.1, 0.36, 0.31); a = clamp(fre + 0.2 * (1.0 - ci) + 0.16, 0.0, 0.9); c = mix(body, sky, clamp(fre / a, 0.0, 1.0)) + uDay * 0.35 * edge; a = max(a, 0.5 * edge); }
  else { float ci = dot(v, n), win = smoothstep(0.6, 0.74, ci); float run = pow(gN(p * 5.0 + n.xz * 5.0 + uTime * 0.4), 3.0); c = uDay * mix(vec3(0.04, 0.24, 0.22) + vec3(0.2, 0.5, 0.44) * run, vec3(0.72, 1.12, 0.98) * (0.75 + 1.3 * run), win); a = 0.94; }
  gl_FragColor = vec4(c, a); }`,
  }) as never;
}
/** Over everything while the eye is under: blue-green, darker at the rim, light swimming in it; and for a while after, water running off. */
export function underVeil(): THREE.ShaderMaterial & { uniforms: { uIn: THREE.IUniform<number>; uDrip: THREE.IUniform<number>; [k: string]: THREE.IUniform } } {
  return new THREE.ShaderMaterial({ name: 'lockVeil', transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false, uniforms: { uTime: clock, uDay: daylight.uniform, uIn: { value: 0 }, uDrip: { value: 0 } },
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `uniform float uTime, uIn, uDrip; uniform vec3 uDay; varying vec2 vQ; ${NOISE}
void main() { float r = length(vQ * vec2(0.9, 1.0)), t = uTime; vec3 c = vec3(0.0); float a = 0.0;
  if (uIn > 0.0) { vec2 q = vQ + 0.05 * vec2(sin(vQ.y * 5.0 + t * 1.3), cos(vQ.x * 4.0 + t)); float ray = pow(gN(vec2(q.x * 3.5 / (1.5 - 0.55 * q.y) + t * 0.12, t * 0.25)), 2.2) * smoothstep(-0.9, 1.0, vQ.y), sp = pow(gN(q * 7.0 + vec2(t * 0.3, t * 0.55)), 7.0); c = uDay * (mix(vec3(0.03, 0.19, 0.18), vec3(0.01, 0.075, 0.085), smoothstep(0.3, 1.5, r)) + vec3(0.32, 0.72, 0.6) * (0.55 * ray + 0.5 * sp)); a = uIn * (0.3 + 0.5 * smoothstep(0.3, 1.4, r) + 0.2 * ray); }
  if (uDrip > 0.0) { float x = vQ.x * 13.0, i = floor(x), s = gH(vec2(i, 3.0)), y = fract(vQ.y * 0.5 + 0.5 + t * (0.25 + 0.55 * s) + s * 9.0), w = 0.5 + 0.22 * sin(vQ.y * 7.0 + s * 20.0), d = smoothstep(0.17, 0.02, abs(fract(x) - w)) * smoothstep(0.0, 0.08, y) * smoothstep(0.55, 0.1, y) * step(0.45, s), k = d * uDrip; c = mix(c, uDay * vec3(0.62, 0.82, 0.78), k); a = max(a, 0.3 * k); }
  if (a < 0.002) discard; gl_FragColor = vec4(c, a); }`,
  }) as never;
}
