import { TEX } from '../pbr';
import { L, MID } from './plan';
import { ALGAE, BAY } from './shape';

/** Surfaces of this space, ids 80 to 89 (citadel/patterns.ts puts every space's together). `shGlow` is light the surface gives off. */
export const LIFE = { floor: 80, tile: 81, plate: 82, lagging: 83, checker: 84, bed: 85, slats: 86, cast: 87, fire: 88, brick: 89 } as const;
/** How full each tower's bed is (index.ts); z of the uniform below: the algae's light. */
export const LIFE_UNIFORMS = { uLfBeds: { value: [0.2, 0.5, 0.8, 0.4] }, uLfClean: { value: 0 } };
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : v.toFixed(4));
export const LIFE_GLSL = /* glsl */ `
uniform float uLfBeds[4]; uniform float uLfClean;
/** The hall lying in its waxed floor: the green columns at the west end, and the lights in the crown. */
vec3 shLifeMirror(float blur) {
  vec3 v = normalize(vShPos - cameraPosition), r = vec3(v.x, max(abs(v.y), 0.004), v.z); r.xz += 0.03 * (vec2(shG.r, shG.b) - 0.5); float fre = 0.03 + 0.8 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 4.0); vec3 o = vec3(0.0);
  if (r.x < -0.02) { float t = (${f(ALGAE.x)} - vShPos.x) / r.x, y = r.y * t, q = (vShPos.z + r.z * t - ${f(MID)}) / ${f(ALGAE.pitch)}, w = 0.05 + blur * 0.035 * t, d = abs(fract(q) - 0.5) * ${f(ALGAE.pitch)}; if (t > 0.0) o += vec3(0.09, 0.6, 0.07) * smoothstep(${f(ALGAE.r)} + w, ${f(ALGAE.r)} - w, d) * smoothstep(4.05, 3.95, abs(q)) * smoothstep(0.7 - w, 1.1 + w, y) * smoothstep(9.0, 7.2 - w, y + 0.17 * q * q) * mix(1.0, 0.55, smoothstep(0.2, 0.9, w)); }
  float t = 11.3 / r.y; vec2 h = vShPos.xz + r.xz * t; float w = 0.15 + blur * 0.05 * t, dx = abs(fract((h.x - ${f(L.x0)}) / ${f(BAY)}) - 0.5) * ${f(BAY)} - 1.35; o += uShDay * 2.0 * smoothstep(w, -w, dx) * smoothstep(w, -w, abs(h.y - ${f(MID)}) - 0.75) * step(${f(L.x0)}, h.x) * step(h.x, ${f(L.x1)});
  return o * fre * shAo; }
vec3 shLife(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5), near = smoothstep(0.02, 0.004, px), grime = 1.0 - smoothstep(0.12, 0.62, shAo); shG = shTex(${TEX.grunge}, uv);
  if (id == 80) { // ox-blood quarries with their corners cut, a cream clay dot in every corner; a teal and cream band runs round the room
    float s = 0.21; vec2 p = vec2(uv.x, -uv.y), e = min(p - vec2(${f(L.x0)}, ${f(L.z0)}), vec2(${f(L.x1)}, ${f(L.z1)}) - p); float edge = min(e.x, e.y);
    vec2 g = uv / s, i = floor(g), q = (fract(g) - 0.5) * s, a = abs(q); float h = shHash(i), h2 = shHash(i + 9.0), cut = (a.x + a.y) - s * 0.79, far = smoothstep(0.06, 0.012, px);
    vec2 di = floor(g + 0.5); float dh = shHash(di + 31.0), dot_ = smoothstep(-0.002 - px * 0.5, 0.002 + px * 0.5, cut), joint = max(smoothstep(0.0024 + px, 0.0006, s * 0.5 - max(a.x, a.y)) * (1.0 - dot_), smoothstep(0.003 + px, 0.0006, abs(cut))) * far;
    vec3 red = c * (0.72 + 0.5 * h) * mix(vec3(1.0), vec3(1.18, 0.86, 0.7), h2), cream = vec3(0.56, 0.47, 0.33) * (0.8 + 0.3 * dh); vec3 m = mix(red, cream, dot_); m = mix(mix(c * 0.97, cream, 0.09), m, far);
    float b1 = step(0.63, edge) * step(edge, 1.05), b2 = step(0.735, edge) * step(edge, 0.945); m = mix(m, cream * (0.92 + 0.14 * h), b1 * 0.94); m = mix(m, vec3(0.03, 0.115, 0.12) * (0.8 + 0.5 * h2), b2); joint = max(joint, smoothstep(0.004 + px, 0.001, min(min(abs(edge - 0.63), abs(edge - 1.05)), min(abs(edge - 0.735), abs(edge - 0.945)))));
    c = m * shLay(${TEX.clay}, uv + i * 0.31, 1.0, 0.35, 0.35, false) * (0.84 + 0.3 * shTex(${TEX.grunge}, uv * 0.31 + 0.2).r); c = mix(c, vec3(0.1, 0.085, 0.068), 0.8 * joint); shSl += near * vec2(0.3 * shEase(q.x + s * 0.5, s, 0.006), 0.3 * shEase(q.y + s * 0.5, s, 0.006)) + far * 0.012 * (vec2(h, h2) - 0.5);
    float walked = smoothstep(0.6, 0.95, shAo) * smoothstep(0.32, 0.62, shTex(${TEX.grunge}, uv * 0.17 + 0.7).b); shRough += 0.4 * joint + 0.14 * shG.g - 0.1 * walked + 0.3 * grime; c *= 1.0 - 0.36 * grime; c *= 1.0 + 0.12 * walked; shGlow += shLifeMirror(0.5 + 1.6 * shG.g) * (1.0 - 0.6 * joint) * (0.8 + 0.4 * h);
  } else if (id == 81) { // glazed tiles in half bond, the glaze pooled thin at every rim
    vec2 z = vec2(0.2, 0.1), g = uv / z; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 i = floor(g), q = fract(g) * z, e = min(q, z - q); float h = shHash(i), h2 = shHash(i + 9.0), far = smoothstep(0.03, 0.008, px), d = min(e.x, e.y), j = smoothstep(0.0026 + px, 0.0008, d) * far;
    c *= shLay(${TEX.glaze}, uv + i * 0.21, 1.0, 1.3, 0.4, false) * (1.0 + (0.5 * (h - 0.5)) * mix(0.4, 1.0, far)) * mix(vec3(1.0), vec3(0.8, 1.06, 0.94), h2); c = mix(c, c * 1.9 + 0.012, 0.55 * smoothstep(0.012, 0.004, d) * near); shSl += near * vec2(0.6 * shEase(q.x, z.x, 0.009), 0.6 * shEase(q.y, z.y, 0.009)) + far * 0.05 * (vec2(h, h2) - 0.5);
    c = mix(c, vec3(0.3, 0.28, 0.23), 0.6 * j); shRough += 0.4 * j + 0.1 * shG.g; c *= 1.0 - 0.3 * grime;
  } else if (id == 82) { // enamelled steel plates, riveted along every seam
    vec2 b = vec2(1.2, 0.8), g = fract(uv / b) * b, e = min(g, b - g); float d = min(e.x, e.y), h = shHash(floor(uv / b)), seam = smoothstep(0.003 + px, 0.0008, d); vec2 r = e.x < e.y ? vec2(e.x - 0.035, (fract(uv.y / 0.08) - 0.5) * 0.08) : vec2((fract(uv.x / 0.08) - 0.5) * 0.08, e.y - 0.035); float l = length(r), k = smoothstep(0.012, 0.003, px);
    c *= shLay(${TEX.paint}, uv + h, 1.0, 0.9, 0.4, false) * (0.95 + 0.09 * h) * (0.9 + 0.2 * shG.r); shSl += k * 1.1 * (r / max(l, 1e-4)) * smoothstep(0.0125, 0.010, l) * smoothstep(0.0015, 0.008, l); c *= 1.0 - 0.55 * seam - 0.22 * k * smoothstep(0.017, 0.012, l) * smoothstep(0.011, 0.0125, l); c = mix(c, c * 1.4 + 0.012, k * 0.45 * smoothstep(0.009, 0.004, l)); shRough += 0.1 * shG.g; c *= 1.0 - 0.3 * grime;
  } else if (id == 83) { // lagging: sheets of metal lapped every 0.9 m, dressed by hand, a screw every hand's breadth
    float x = fract(uv.x / 0.9) * 0.9, d = min(x, 0.9 - x), h = shHash(vec2(floor(uv.x / 0.9), 3.0)), k = smoothstep(0.014, 0.003, px); vec2 q = vec2(x - 0.03, (fract(uv.y / 0.14) - 0.5) * 0.14); float l = length(q), dent = shNoise(uv * vec2(3.1, 4.7) + h * 9.0);
    c *= (0.72 + 0.34 * shLay(${TEX.metal}, uv, 1.0, 0.45, 0.5, false)) * (0.88 + 0.22 * h) * mix(vec3(0.72, 0.6, 0.54), vec3(1.06, 1.0, 0.96), smoothstep(0.2, 0.72, shG.r + 0.25 * dent)); shH += 0.0045 * dent; shSl.x += k * (0.7 * smoothstep(0.012, 0.004, x) - 0.35 * smoothstep(0.012, 0.004, 0.9 - x)); c *= 1.0 - 0.5 * smoothstep(0.004 + px, 0.001, d); c = mix(c, vec3(0.62, 0.42, 0.18), 0.75 * k * smoothstep(0.0065, 0.005, l)); shRough += 0.16 * shG.g + 0.18 * grime - 0.05; c *= 1.0 - 0.32 * grime;
  } else if (id == 84) { // floor plate with raised lozenges, bright on their tops
    vec2 g = uv / 0.052, i = floor(g), q = (fract(g) - 0.5) * 0.052; float s = mod(i.x + i.y, 2.0) < 0.5 ? 1.0 : -1.0; vec2 r = vec2(q.x + s * q.y, q.y - s * q.x) * 0.7071; float l = length(r / vec2(0.0185, 0.0052)), k = smoothstep(0.02, 0.005, px), up = smoothstep(1.15, 0.75, l) * k; c *= shLay(${TEX.metal}, uv, 0.8, 0.6, 0.5, false) * (0.6 + 0.5 * shG.r); c = mix(c, c * 1.8 + 0.02, up * (0.4 + 0.6 * smoothstep(0.35, 0.7, shAo))); shH += 0.0016 * up; shRough += 0.1 * shG.g - 0.12 * up; c *= 1.0 - 0.3 * grime;
  } else if (id == 85) { // a tower's bed behind its glass: white grains that go violet as they fill, from the foot up; uv.y runs 0 to 1, red tells which tower
    int n = int(c.r * 10.0 + 0.5); float load = uLfBeds[n], clean = abs(uLfClean - float(n)) < 0.5 ? 1.0 : 0.0; vec2 m = uv * vec2(1.0, 2.3) * 95.0; vec2 i = floor(m), o = vec2(shHash(i), shHash(i + 5.0)); float d = length(fract(m) - 0.5 - 0.35 * (o - 0.5)), k = smoothstep(0.016, 0.003, px * 1.6), grain = mix(0.8, 1.12 - 0.75 * d + 0.2 * (o.x - 0.5), k);
    float edge = load * 1.12 - 0.06 + 0.035 * (shNoise(uv * vec2(26.0, 20.0)) - 0.5) + 0.05 * (o.y - 0.5) * k, full = smoothstep(edge + 0.035, edge - 0.035, uv.y); vec3 white = vec3(0.74, 0.69, 0.57), violet = vec3(0.17, 0.05, 0.3); c = mix(white, violet, full) * grain; shGlow = c * (0.42 + 0.3 * clean * (0.8 + 0.2 * sin(uShSky.z * 2.0 - uv.y * 9.0))) + vec3(0.5, 0.17, 0.03) * clean * 0.35 * smoothstep(0.5, 0.0, abs(uv.y - edge) * 3.0); shRough = -0.1;
  } else if (id == 86) { // pressed louvres, eight to a hand
    float y = fract(uv.y / 0.045) * 0.045, k = smoothstep(0.02, 0.005, px), x = abs(fract(uv.x / 0.42) - 0.5) * 0.42, in_ = smoothstep(0.185, 0.175, x); float slot = smoothstep(0.020, 0.012, y) * in_; c *= shLay(${TEX.paint}, uv, 1.0, 0.8, 0.4, false) * mix(1.0 - 0.35 * in_, 1.0 - 0.86 * slot, k); shSl.y += k * in_ * 0.6 * smoothstep(0.045, 0.03, y) * smoothstep(0.018, 0.024, y); shRough += 0.1 * shG.g; c *= 1.0 - 0.3 * grime;
  } else if (id == 87) { // cast iron under many coats of enamel: the sand still shows
    float n = shNoise(uv * 95.0), b = shNoise(uv * 23.0 + 5.0), k = smoothstep(0.008, 0.0015, px); c *= shLay(${TEX.paint}, uv, 1.0, 0.5, 0.4, false) * (0.9 + 0.18 * shG.r); shH += (0.00035 * n + 0.0011 * b) * k; float rub = shEdge * smoothstep(0.42, 0.62, shG.b); c = mix(c, c * 1.7 + vec3(0.02, 0.024, 0.022), 0.6 * rub); shRough += 0.1 * shG.g + 0.05 * n * k; c *= 1.0 - 0.34 * grime;
  } else if (id == 88) { // the reactor's eye: carbon coming out of hot gas
    float t = uShSky.z, r = length(uv), n = shFbm(uv * 14.0 + vec2(0.2 * t, -0.9 * t)), m = shNoise(uv * 38.0 + vec2(-0.5 * t, -2.1 * t)); shGlow = mix(vec3(2.4, 0.4, 0.03), vec3(6.0, 2.6, 0.6), smoothstep(0.35, 0.72, n)) * (0.55 + 0.7 * n) * (0.35 + 0.65 * smoothstep(1.1, 0.2, r / 0.165)) * (1.0 - 0.6 * smoothstep(0.72, 0.8, m)); c = vec3(0.05); shRough = -0.2;
  } else if (id == 89) { // brick under forty coats of limewash
    vec2 g = vec2(uv.x / 0.25, uv.y / 0.083); float row = floor(g.y); g.x += 0.5 * mod(row, 2.0) + 0.05 * shHash(vec2(row, 3.0)); vec2 i = floor(g), q = fract(g) * vec2(0.25, 0.083), e = min(q, vec2(0.25, 0.083) - q); float h = shHash(i), h2 = shHash(i + 17.0), k = smoothstep(0.022, 0.004, px), in_ = smoothstep(0.0, 0.011, min(e.x, e.y));
    c *= shLay(${TEX.plaster}, uv, 1.0, 1.1, 0.35, false) * (1.0 + 0.1 * (h - 0.5)) * (0.9 + 0.18 * shG.r) * mix(1.0, 0.84 + 0.16 * in_, k); shSl += k * (vec2(0.5 * shEase(q.x, 0.25, 0.012), 0.5 * shEase(q.y, 0.083, 0.012)) + 0.06 * (vec2(h, h2) - 0.5)); c = mix(c, c * vec3(0.92, 0.8, 0.62), 0.5 * smoothstep(0.6, 0.78, shTex(${TEX.grunge}, uv * 0.43 + 0.3).r)); c *= 1.0 - 0.22 * grime;
  }
  return c;
}
`;
