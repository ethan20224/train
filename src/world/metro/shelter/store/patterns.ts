import { TEX } from '../pbr';
import { AISLES, ARM, RACK, VAULT } from './plan';

/** Surfaces of the Long Store, ids 100 to 109 (citadel/patterns.ts puts every space's together). `shGlow` is light the surface gives off. */
export const STORE = { carton: 100, sack: 101, upright: 102, floor: 103, deck: 104, stave: 105 } as const;
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : v.toFixed(4));
export const STORE_GLSL = /* glsl */ `
/** The rows of lamps, lying in the floor of the aisle they hang over. */
vec3 shStoreMirror(float blur) {
  float z = vShPos.z, a = z < ${f(AISLES[0].z1 + 0.6)} ? ${f((AISLES[0].z0 + AISLES[0].z1) / 2)} : z > ${f(AISLES[2].z0 - 0.6)} ? ${f((AISLES[2].z0 + AISLES[2].z1) / 2)} : 2.5, half_ = a == 2.5 ? ${f(2.5 - ARM.out)} : 0.0;
  vec3 v = normalize(vShPos - cameraPosition), r = vec3(v.x, max(abs(v.y), 0.03), v.z); r.xz += 0.05 * (vec2(shNoise(vShPos.xz * 1.7), shNoise(vShPos.xz * 1.7 + 9.0)) - 0.5); vec2 h = vShPos.xz + r.xz * ${f(ARM.y)} / r.y; float fre = 0.03 + 0.7 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 4.0);
  float side = h.y > a ? 1.0 : -1.0, off = half_ > 0.0 && side < 0.0 ? 0.5 : 0.0, dx = (fract((h.x - ${f(RACK.x0)}) / ${f(VAULT.bay)} - off + 0.5) - 0.5) * ${f(VAULT.bay)}, dz = h.y - a - side * half_, w = 0.2 + blur;
  float in_ = smoothstep(${f(RACK.x0 - 1)}, ${f(RACK.x0)}, h.x) * smoothstep(${f(RACK.x1 + 0.5)}, ${f(RACK.x1 - 0.5)}, h.x);
  return vec3(1.0, 0.7, 0.4) * fre * in_ * (0.35 + 0.65 * shAo) * 1.5 * exp(-(dx * dx * 0.55 + dz * dz) / (w * w)); }
vec3 shStore(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5), near = smoothstep(0.02, 0.004, px), grime = 1.0 - smoothstep(0.12, 0.62, shAo); shG = shTex(${TEX.grunge}, uv);
  if (id == 100) { // corrugated board: the flutes show through the liner, brown tape down the middle, corners scuffed
    float t = shLay(${TEX.plaster}, uv * 1.7, 1.0, 0.25, 0.2, false), k = smoothstep(0.004, 0.001, px); shSl.x += 0.05 * k * sin(uv.x * 900.0); c *= t * (0.86 + 0.28 * shG.r) * (1.0 + 0.03 * k * sin(uv.x * 900.0));
    float tape = smoothstep(0.027 + px, 0.025, abs(uv.x)); c = mix(c, c * vec3(1.12, 0.98, 0.74), 0.75 * tape); shRough -= 0.38 * tape; shSl.x += near * 0.25 * sign(uv.x) * smoothstep(0.003, 0.0, abs(abs(uv.x) - 0.026));
    float slit = smoothstep(0.0016 + px, 0.0004, abs(uv.x)) * smoothstep(0.02, 0.004, px); c *= 1.0 - 0.35 * slit; c = mix(c, c * 1.3, 0.35 * smoothstep(0.55, 0.72, shG.b)); c *= 1.0 - 0.34 * grime;
  } else if (id == 101) { // paper sack: creases that run where the weight pulls, a sewn mouth
    float a = shNoise(uv * vec2(9.0, 26.0) + 3.0 * shG.r), b = shNoise(uv * vec2(31.0, 58.0) + 5.0), r1 = 1.0 - abs(2.0 * a - 1.0), r2 = 1.0 - abs(2.0 * b - 1.0); shH += near * (0.0045 * r1 * r1 + 0.0012 * r2); c *= (0.8 + 0.24 * r1 * r1) * (0.88 + 0.24 * shG.r); shRough += 0.1 * (0.5 - r1);
    float t = shLay(${TEX.plaster}, uv * 2.0, 1.0, 0.3, 0.2, false); c *= mix(1.0, t, 0.6) * (1.0 - 0.36 * grime);
  } else if (id == 102) { // galvanised upright, two rows of keyholes
    float t = shLay(${TEX.metal}, uv, 0.7, 0.8, 0.5, false); c *= (0.5 + 0.5 * t) * (0.78 + 0.46 * shTex(${TEX.leather}, uv * 0.9).r) * (1.0 - 0.3 * grime); shRough += 0.14 * (shG.r - 0.4) - 0.1 * shEdge; c *= 1.0 + 0.25 * shEdge;
    vec2 q = vec2(abs(uv.x) - 0.023, (fract(uv.y / 0.05) - 0.5) * 0.05); float d = min(length(q - vec2(0.0, 0.005)) - 0.0085, max(abs(q.x) - 0.0045, abs(q.y + 0.004) - 0.013)), far = smoothstep(0.02, 0.007, px); c *= 1.0 - mix(0.2, 0.86 * smoothstep(0.001 + px * 0.6, -px * 0.4, d), far) * step(abs(uv.x), 0.046);
  } else if (id == 103) { // power-floated floor, sawn joints under every frame, waxed by wheels; lamps lie in it
    float t = shLay(${TEX.concrete}, uv, 0.7, 0.5, 0.4, false); vec4 m = shTex(${TEX.grunge}, uv * 0.23 + 0.13); vec2 j = abs(fract(vec2((uv.x - ${f(RACK.x0)}) / ${f(VAULT.bay)}, (uv.y + 2.5) / 5.0) + 0.5) - 0.5) * vec2(${f(VAULT.bay)}, 5.0); float jn = smoothstep(0.004 + px, 0.0015, min(j.x, j.y)) * smoothstep(0.06, 0.01, px);
    c *= t * (0.72 + 0.5 * m.r) * (0.9 + 0.2 * shG.r); c *= 1.0 - 0.6 * jn; shH -= 0.003 * jn * near;
    float zz = -uv.y, wob = 0.12 * (shNoise(vec2(uv.x * 0.35, 3.0)) - 0.5), track = max(exp(-pow((abs(zz - 2.5 + wob) - 1.32) / 0.13, 2.0)), exp(-pow((abs(zz + 4.45 + wob) - 0.55) / 0.12, 2.0))) * (0.35 + 0.65 * shNoise(uv * vec2(0.8, 9.0))); c *= 1.0 - 0.34 * track; shRough -= 0.12 * track;
    float walked = smoothstep(0.55, 0.95, shAo) * smoothstep(0.32, 0.6, m.b); shRough += -0.12 * walked + 0.16 * shG.g + 0.2 * jn; float dust = grime * (0.4 + 0.7 * shG.a); c = mix(c, vec3(0.2, 0.165, 0.12), 0.5 * dust); shRough += 0.3 * dust;
    shGlow += shStoreMirror(0.42 + 0.5 * shNoise(uv * 0.9) + 0.6 * dust) * (1.0 - 0.7 * jn) * (1.0 - 0.6 * dust);
  } else if (id == 104) { // corrugated steel lining: waves 0.15 m, sheets lapped, a bolt on every third crest
    float w = uv.x / 0.15, far = smoothstep(0.09, 0.02, px), s = sin(w * 6.2832); shSl.x += 0.62 * far * cos(w * 6.2832); vec2 sh = vec2(0.9, 2.4), i = floor(uv / sh), g = fract(uv / sh) * sh; float h = shHash(i), lap = smoothstep(0.012 + px, 0.0, g.y) + 0.6 * smoothstep(0.008 + px, 0.0, g.x);
    float t = shLay(${TEX.metal}, uv + h * 3.0, 0.7, 0.4, 0.5, false); c *= (0.62 + 0.4 * t) * (0.86 + 0.26 * h) * (0.8 + 0.4 * shG.r) * mix(1.0, 0.8 + 0.2 * s, far) * (1.0 - 0.5 * min(lap, 1.0)); shRough += 0.16 * (shG.b - 0.5);
    vec2 b = vec2((fract(uv.x / 0.45 + 0.417) - 0.5) * 0.45, g.y - 0.09); float bolt = smoothstep(0.016 + px, 0.012, length(b)) * smoothstep(0.02, 0.006, px); c = mix(c, c * 1.5, bolt); float run = smoothstep(0.6, 0.8, shTex(${TEX.grunge}, uv * vec2(1.9, 0.14)).r); c = mix(c, c * vec3(0.86, 0.68, 0.5), 0.5 * run);
  } else { // fibre drum: wound board, a steel hoop at top and bottom comes with the shape
    float t = shLay(${TEX.plaster}, uv * 1.4, 1.0, 0.25, 0.2, false), wind = fract((uv.y + uv.x * 0.32) / 0.11), k = smoothstep(0.02, 0.004, px); c *= t * (0.88 + 0.24 * shG.r) * (1.0 - 0.2 * k * smoothstep(0.03, 0.0, min(wind, 1.0 - wind))); c *= 1.0 - 0.34 * grime;
  }
  return c; }
`;
export const STORE_UNIFORMS = {};
