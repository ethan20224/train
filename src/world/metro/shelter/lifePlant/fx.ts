import * as THREE from 'three';
import { daylight } from '../daylight/state';
import { sky } from '../lodge/patterns';
import { L, MID } from './plan';
import { ALGAE, BAY, F, type Tube } from './shape';

/** Four small materials for what the shared one cannot do: glass tubes with something alive in them, panes, the split-flap board, and steam. */
const clock = { value: 0 };
export const tick = (): void => { clock.value = sky.value.z; };
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : v.toFixed(4));
const COMMON = /* glsl */ `uniform vec3 uDay; uniform float uTime;
float gH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gN(vec2 p) { vec2 i = floor(p), g = fract(p); g = g * g * (3.0 - 2.0 * g); return mix(mix(gH(i), gH(i + vec2(1.0, 0.0)), g.x), mix(gH(i + vec2(0.0, 1.0)), gH(i + vec2(1.0, 1.0)), g.x), g.y); }
/** What glass at p shows of the hall in the direction r: the lights in the crown, the arched windows, the green end. */
vec3 hall(vec3 p, vec3 r) {
  vec3 c = uDay * 0.12 + vec3(0.05, 0.036, 0.02); c *= 0.55 + 0.45 * smoothstep(-0.4, 0.5, r.y);
  if (r.y > 0.03) { vec2 h = p.xz + r.xz * ((${f(F + 11.4)} - p.y) / r.y); float dx = abs(fract((h.x - ${f(L.x0)}) / ${f(BAY)}) - 0.5) * ${f(BAY)} - 1.3; c += uDay * 2.6 * smoothstep(0.35, -0.25, dx) * smoothstep(0.35, -0.25, abs(h.y - ${f(MID)}) - 0.7) * step(${f(L.x0)}, h.x) * step(h.x, ${f(L.x1)}); }
  float w = r.z < 0.0 ? ${f(L.z0)} : ${f(L.z1)}, t = (w - p.z) / (abs(r.z) < 1e-3 ? 1e-3 : r.z); vec2 q = vec2(p.x + r.x * t, p.y + r.y * t - ${f(F)}); float bx = abs(fract((q.x - ${f(L.x0)}) / ${f(BAY)}) - 0.5) * ${f(BAY)}; c += uDay * 1.1 * smoothstep(1.1, 0.9, bx) * smoothstep(2.3, 2.5, q.y) * smoothstep(4.95, 4.6, q.y + 0.25 * bx * bx) * step(${f(L.x0)}, q.x) * step(q.x, ${f(L.x1)});
  if (r.x < -0.02) { float s = (${f(ALGAE.x)} - p.x) / r.x; vec2 a = vec2(p.z + r.z * s - ${f(MID)}, p.y + r.y * s - ${f(F)}); if (s > 0.6) c += vec3(0.14, 0.8, 0.08) * smoothstep(0.55, 0.4, abs(fract(a.x / ${f(ALGAE.pitch)}) - 0.5) * ${f(ALGAE.pitch)}) * step(abs(a.x), 7.2) * smoothstep(0.8, 1.2, a.y) * smoothstep(8.6, 7.6, a.y); }
  return c; }`;

// ---- tubes ----------------------------------------------------------------------------------------------------------------------------------
/** Kinds: 0 algae round a rod of light, 1 oxygen and 2 hydrogen coming off in water, 3 the spring going by. The eye is followed into the tube and out at the back: no layer is a picture on the glass. */
const tubeMaterial = new THREE.ShaderMaterial({
  name: 'lifeTubes', fog: false, toneMapped: false, uniforms: { uDay: daylight.uniform, uTime: clock },
  vertexShader: /* glsl */ `attribute vec4 aC, aY; varying vec3 vP, vN; varying vec4 vC, vY; void main() { vP = position; vN = normal; vC = aC; vY = aY; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `varying vec3 vP, vN; varying vec4 vC, vY; ${COMMON}
/** Bubbles on a sheet through the tube across the line of sight: x how much of one is here, y its bright rim. */
vec2 bubbles(float u, float y, float s, float seed, float many, float R) {
  vec2 g = vec2(u / s, y / (s * 1.7)); vec2 i = floor(g), q = fract(g) - 0.5; float h = gH(i + seed * 7.3), h2 = gH(i * 1.7 + seed + 9.0), rad = 0.07 + 0.3 * h2 * h2 * h2 + 0.05 * h2; q.x += (0.5 - rad) * 0.75 * sin(uTime * (1.6 + 1.7 * h2) + h * 40.0); q.y = (q.y + 0.5 * (h - 0.5)) * 1.7; q.y *= 1.12;
  float d = length(q) / rad, e = fwidth(u) / (s * rad) + 0.06, on = step(1.0 - many * (1.0 - 0.75 * abs(u) / R), h) * smoothstep(R * 0.96, R * 0.86, abs(u)); float rim = smoothstep(0.45, 0.95, d) * smoothstep(1.0 + e, 1.0 - e, d), hot = smoothstep(0.34, 0.12, length(q / rad - vec2(-0.32, 0.4))); return vec2(smoothstep(1.0 + e, 1.0 - e, d), 0.6 * rim + 1.9 * hot) * on / (1.0 + 0.25 * e * e); }
void main() {
  vec3 v = normalize(vP - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.0) discard; float c = clamp(dot(-v, n), 0.0, 1.0), fre = 0.045 + 0.85 * pow(1.0 - c, 5.0), R = vC.z, y = vP.y - vY.x, top = vY.y, seed = vY.z; vec3 d = refract(v, n, 0.78), col;
  vec2 o = vP.xz - vC.xy; float A = max(dot(d.xz, d.xz), 1e-4), B = max(-dot(o, d.xz) / A, 0.0), T = 2.0 * B; vec2 dir = d.xz / sqrt(A), across = vec2(-dir.y, dir.x); float b = dot(o, across); // nearest the axis, and how far to one side of it
  if (vC.w < 0.5) {
    float level = top - 0.2 + 0.012 * sin(uTime * 2.1 + seed) , yIn = vP.y + d.y * B - vY.x, S = T / 7.0, tr = 1.0; vec3 sum = vec3(0.0);
    for (int i = 0; i < 7; i++) { float t = S * (float(i) + 0.5); vec3 p = vP + d * t; vec2 q = p.xz - vC.xy; float r = length(q) / 0.45, m = gN(vec2(q.x * 5.0 + q.y * 3.0 + seed * 9.0, p.y * 1.15 - uTime * 0.13)) * 0.65 + 0.35 * gN(vec2(q.y * 11.0 - q.x * 7.0 + seed, p.y * 3.1 - uTime * 0.31)), dens = 0.45 + 1.15 * m, l = exp(-3.0 * r * (0.55 + 0.7 * dens)) * 1.5 + 0.06; sum += tr * l * dens * S * mix(vec3(0.012, 0.36, 0.055), vec3(0.42, 1.0, 0.13), clamp(l * 1.1, 0.0, 1.0)); tr *= exp(-dens * S * 2.7); }
    col = sum * 4.0; float rod = smoothstep(0.075, 0.02, abs(b)); col += rod * vec3(0.62, 1.15, 0.24) * exp(-B * 2.4) * (0.75 + 0.35 * gN(vec2(yIn * 2.0 - uTime * 0.2, seed))); 
    for (int k = 0; k < 3; k++) { float fk = float(k), t = T * (0.1 + 0.36 * fk); vec3 p = vP + d * t; vec2 w = bubbles(dot(p.xz - vC.xy, across), p.y - uTime * (0.3 - 0.045 * fk), 0.105 - 0.018 * fk, seed * 3.0 + fk * 5.0, 0.62, R); col = mix(col, col * 0.72, w.x * 0.5 * exp(-t * 1.6)); col += w.y * vec3(0.42, 0.9, 0.3) * 0.6 * exp(-t * 2.4); }
    float foam = smoothstep(level - 0.16, level - 0.03, y) * smoothstep(level + 0.012, level - 0.002, y), cells = gN(vec2(b * 60.0, y * 55.0 + seed * 9.0)) * 0.6 + 0.4 * gN(vec2(b * 130.0, y * 120.0)); col = mix(col, vec3(0.34, 0.72, 0.2) * (0.45 + 0.8 * cells), foam * 0.85); col = mix(col, vec3(0.02, 0.075, 0.022) + vec3(0.05, 0.16, 0.05) * exp(-(y - level) * 9.0), smoothstep(level - 0.004, level + 0.008, y)); col *= 0.55 + 0.45 * smoothstep(0.0, 0.7, y);
  } else if (vC.w < 2.5) {
    float gas = vC.w > 1.5 ? 0.92 : 0.6, level = top * 0.84; col = mix(vec3(0.018, 0.05, 0.05), vec3(0.11, 0.23, 0.21), exp(-b * b * 60.0)) * (0.5 + 0.55 * length(uDay)); for (int k = 0; k < 4; k++) { float fk = float(k), t = T * (0.08 + 0.27 * fk); vec3 p = vP + d * t; vec2 w = bubbles(dot(p.xz - vC.xy, across), p.y - uTime * (0.24 + 0.05 * fk), 0.026 + 0.006 * fk, seed + fk * 3.0, gas, R); col += w.y * vec3(0.8, 0.95, 0.9) * 0.55 * exp(-t * 1.4); }
    col = mix(col, vec3(0.06, 0.075, 0.07) * (0.5 + length(uDay) * 0.4), smoothstep(level, level + 0.006, y)); col += vec3(0.6, 0.72, 0.68) * 0.5 * smoothstep(0.012, 0.0, abs(y - level));
  } else {
    float w = 0.0, g = 1.0; for (int k = 0; k < 3; k++) { float fk = float(k), t = T * (0.1 + 0.38 * fk); vec3 p = vP + d * t; float u = dot(p.xz - vC.xy, across); w += g * gN(vec2(u * (26.0 + 9.0 * fk) + fk * 7.0 + 0.7 * sin(p.y * 6.0 - uTime * 5.0), p.y * (4.5 + fk) - uTime * (7.0 + 1.5 * fk))); g *= 0.6; } w /= 1.96; col = mix(vec3(0.12, 0.2, 0.17), vec3(0.95, 0.72, 0.44), smoothstep(0.3, 0.78, w)) * (0.65 + 0.6 * exp(-b * b * 70.0));
  }
  col *= 0.93 - 0.4 * pow(1.0 - c, 3.0); col = mix(col, hall(vP, reflect(v, n)), fre); col += uDay * 0.05 * smoothstep(0.86, 0.9, c) * smoothstep(0.95, 0.91, c); gl_FragColor = vec4(mix(col, vec3(0.045, 0.039, 0.027), 1.0 - exp(-distance(vP, cameraPosition) * 0.0045)), 1.0); }`,
});
export const tubeGlass = (): THREE.ShaderMaterial => tubeMaterial;
export function tubes(list: readonly Tube[]): THREE.BufferGeometry {
  const seg = 40, pos: number[] = [], nor: number[] = [], C: number[] = [], Y: number[] = [], id: number[] = [];
  for (const t of list) { const o = pos.length / 3; for (let j = 0; j <= 1; j++) for (let i = 0; i <= seg; i++) { const a = (i * Math.PI * 2) / seg, c = Math.cos(a), s = Math.sin(a); pos.push(t.x + t.r * c, F + t.y + t.h * j, t.z + t.r * s); nor.push(c, 0, s); C.push(t.x, t.z, t.r, t.kind); Y.push(F + t.y, t.h, t.seed, 0); } for (let i = 0; i < seg; i++) { const a = o + i, b = a + seg + 1; id.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('aY', new THREE.Float32BufferAttribute(Y, 4)); g.setIndex(id); return g;
}

// ---- panes ----------------------------------------------------------------------------------------------------------------------------------
const paneMaterial = new THREE.ShaderMaterial({
  name: 'lifePanes', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms: { uDay: daylight.uniform, uTime: clock },
  vertexShader: /* glsl */ `varying vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `varying vec3 vP, vN; ${COMMON}
void main() { vec3 v = normalize(vP - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.0) n = -n; n = normalize(n + 0.006 * (vec3(gN(vP.xy * 1.3 + vP.z), gN(vP.zy * 1.3 + vP.x), 0.5) - 0.5)); float c = clamp(dot(-v, n), 0.0, 1.0), fre = 0.05 + 0.8 * pow(1.0 - c, 5.0), a = 0.03 + 0.6 * fre; vec3 col = hall(vP, reflect(v, n)) * fre + vec3(0.02, 0.05, 0.045) * 0.03; gl_FragColor = vec4(col / a, a); }`,
});
export const pane = (): THREE.ShaderMaterial => paneMaterial;

// ---- the split-flap board --------------------------------------------------------------------------------------------------------------------
const GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.%-:/', COLS = 8, ROWS = 6;
export const glyph = (c: string): number => Math.max(0, GLYPHS.indexOf(c));
let atlas: THREE.CanvasTexture | null = null;
function letters(): THREE.CanvasTexture {
  if (atlas) return atlas; const w = 96, h = 160, c = document.createElement('canvas'); c.width = w * COLS; c.height = h * ROWS; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `600 ${h * 0.74}px "DIN Condensed", "Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif`;
  [...GLYPHS].forEach((s, i) => g.fillText(s, (i % COLS) * w + w / 2, Math.floor(i / COLS) * h + h * 0.79, w * 0.86)); atlas = new THREE.CanvasTexture(c); atlas.anisotropy = 8; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; return atlas;
}
/** One card per letter: aP its middle (world), aF what it showed, what it shows, when it began to fall, its colour. A falling flap squashes toward the hinge. */
export function flapMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ name: 'lifeFlaps', fog: false, toneMapped: false, uniforms: { uMap: { value: letters() }, uTime: clock, uLight: { value: 1 } },
    vertexShader: /* glsl */ `attribute vec3 aP; attribute vec4 aF; varying vec2 vU; varying vec4 vF; void main() { vU = uv; vF = aF; gl_Position = projectionMatrix * viewMatrix * vec4(position + aP, 1.0); }`,
    fragmentShader: /* glsl */ `uniform sampler2D uMap; uniform float uTime, uLight; varying vec2 vU; varying vec4 vF;
float lod = 0.0;
float ink(float g, vec2 u) { vec2 c = vec2(mod(g, ${f(COLS)}), floor(g / ${f(COLS)})); vec2 q = (c + vec2(u.x, 1.0 - u.y)) / vec2(${f(COLS)}, ${f(ROWS)}); return textureLod(uMap, vec2(q.x, 1.0 - q.y), lod).r; }
void main() { float p = clamp((uTime - vF.z) / 0.22, 0.0, 1.0), y = vU.y - 0.5, k; float shade = 1.0; vec2 u = vU; lod = clamp(log2(max(fwidth(vU.x) * 96.0, fwidth(vU.y) * 160.0)) - 0.4, 0.0, 4.0);
  if (y > 0.0) { float s = cos(min(p, 0.5) * 3.14159); if (p < 0.5 && y < 0.5 * s) { u.y = 0.5 + y / max(s, 0.02); k = ink(vF.x, u); shade = 0.55 + 0.45 * s; } else { k = ink(vF.y, u); shade = p < 1.0 ? 0.75 : 1.0; } }
  else { float s = -cos(max(p, 0.5) * 3.14159); if (p > 0.5 && -y < 0.5 * s) { u.y = 0.5 + y / max(s, 0.02); k = ink(vF.y, u); shade = 0.7 + 0.3 * s; } else { k = ink(vF.x, u); shade = p < 1.0 ? 0.8 : 1.0; } }
  vec3 card = vec3(0.016, 0.018, 0.017) * (1.15 + 0.7 * vU.y), tone = vF.w < 0.5 ? vec3(0.9, 0.78, 0.54) : vF.w < 1.5 ? vec3(0.62, 1.05, 0.42) : vec3(1.05, 0.62, 0.2); vec3 c = mix(card, tone * 0.86, k) * shade; float hinge = smoothstep(0.011, 0.005, abs(y)); c *= 1.0 - 0.7 * hinge; vec2 e = min(vU, 1.0 - vU); c *= smoothstep(0.0, 0.03, min(e.x, e.y * 1.7)); gl_FragColor = vec4(c * uLight, 1.0); }`,
  });
}

// ---- steam ----------------------------------------------------------------------------------------------------------------------------------
/** Soft cards that rise and are gone: where from, how high, how wide. */
export interface Puff { readonly p: readonly [number, number, number]; readonly up: number; readonly w: number; readonly speed: number }
export function puffs(list: readonly Puff[]): THREE.BufferGeometry {
  const P: number[] = [], S: number[] = [], C: number[] = [], id: number[] = []; list.forEach((m, i) => { const seed = (i * 0.6180339) % 1; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { P.push(...m.p); S.push(m.up, m.w, m.speed, seed); C.push(x, y); } id.push(...[0, 1, 2, 0, 2, 3].map((q) => i * 4 + q)); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 4)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 2)); g.setIndex(id); return g;
}
const steamMaterial = new THREE.ShaderMaterial({
  name: 'lifeSteam', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, uniforms: { uDay: daylight.uniform, uTime: clock },
  vertexShader: /* glsl */ `attribute vec4 aS; attribute vec2 aC; uniform float uTime; varying vec2 vC; varying float vA, vSeed; void main() { float life = fract(uTime * aS.z + aS.w * 7.0); vec3 at = position + vec3(0.16 * sin(uTime * 0.5 + aS.w * 30.0) * life, aS.x * life, 0.13 * cos(uTime * 0.4 + aS.w * 50.0) * life), e = normalize(cameraPosition - at), r = normalize(cross(vec3(0.0, 1.0, 0.0), e)), u = cross(e, r); float w = aS.y * (0.45 + 1.0 * life); vC = aC; vSeed = aS.w; vA = smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.3, life) * smoothstep(0.4, 1.4, distance(cameraPosition, at)); gl_Position = projectionMatrix * viewMatrix * vec4(at + (r * aC.x + u * aC.y) * w, 1.0); }`,
  fragmentShader: /* glsl */ `varying vec2 vC; varying float vA, vSeed; ${COMMON} void main() { float r = length(vC), n = gN(vC * 1.6 + vec2(vSeed * 30.0, vSeed * 9.0 - uTime * 0.2)) * 0.65 + 0.35 * gN(vC * 4.0 + vec2(vSeed * 11.0, -uTime * 0.33)); float a = smoothstep(1.0, 0.1, r) * smoothstep(0.25, 0.85, n + 0.22 * (1.0 - r)) * 0.085 * vA; if (a < 0.001) discard; gl_FragColor = vec4(uDay * 0.75 + vec3(0.32, 0.24, 0.15), a); }`,
});
export const steam = (): THREE.ShaderMaterial => steamMaterial;
