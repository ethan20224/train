import { CITADEL } from '../../../../layoutMetro';
import { TEX } from '../pbr';
import { F, LINE, POOL, VAULT } from './plan';

/** Surfaces of the Great Lock and the garden tunnel, ids 70 to 79 (citadel/patterns.ts puts every space's together). */
export const LOCK = { vault: 70, terrazzo: 71, rock: 72, shower: 73, perforated: 74, panel: 75, grating: 76, water: 77, studs: 78, tunnel: 79, pool: 110, court: 111, bronze: 112, hull: 113 } as const;
/** How wet the showers are, 0 dry .. 1 running; the air shower's blow. */
export const lockUniforms = { uLkWet: { value: 0 }, uLkTrough: { value: 0 }, /** eye under the water, 0..1; where somebody is in it (x, z) and how much they stir it */ uLkUnder: { value: 0 }, uLkMe: { value: [0, 0, 0] as [number, number, number] } };
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : v.toFixed(4)), MID = (VAULT.z0 + VAULT.z1) / 2;
export const LOCK_GLSL = /* glsl */ `
uniform float uLkWet, uLkTrough, uLkUnder; uniform vec3 uLkMe;
/** Chips of one size in the terrazzo: x how much of a chip is here, y its number. */
vec2 shChips(vec2 q, float s) { vec2 i = floor(q), g = fract(q) - 0.5; float h = shHash(i + s), h2 = shHash(i * 1.7 + s + 5.0), a = h * 6.28; vec2 o = 0.62 * (vec2(h2, shHash(i + s + 11.0)) - 0.5); g -= o; g = vec2(g.x * cos(a) - g.y * sin(a), g.x * sin(a) + g.y * cos(a)); float d = max(abs(g.x) * (0.9 + 0.7 * h2), abs(g.y) * 1.25 + abs(g.x) * 0.45) - 0.05 - 0.2 * h2; return vec2((1.0 - smoothstep(-0.02, 0.03, d)) * step(0.22, h), fract(h2 * 7.3)); }
/** The hall's own light lying in its polished floor: rows of day panels overhead, and the warm line at the springing. */
vec3 shHallMirror(float blur) {
  vec3 v = normalize(vShPos - cameraPosition), r = vec3(v.x, abs(v.y), v.z); r.xz += 0.02 * (vec2(shG.r, shG.b) - 0.5); float t = ${f(9.6)} / max(r.y, 0.05); vec2 h = vShPos.xz + r.xz * t; float fre = 0.035 + 0.75 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 4.0);
  float w = 0.25 + blur * (1.0 + 0.06 * t), dz = abs(abs(h.y - ${f(MID)}) - 5.9) - 2.0, dx = abs(fract((h.x - ${f(VAULT.x0)}) / ${f(VAULT.bay)}) - 0.5) * ${f(VAULT.bay)} - 0.24, on = smoothstep(w, -w, dz) * smoothstep(w, -w, dx) * step(${f(VAULT.x0)}, h.x) * step(h.x, ${f(VAULT.x1)});
  float tc = 5.5 / max(r.y, 0.05); vec2 hc = vShPos.xz + r.xz * tc; float cove = exp(-abs(abs(hc.y - ${f(MID)}) - 11.8) * 1.6) * step(${f(VAULT.x0)}, hc.x) * step(hc.x, ${f(VAULT.x1)});
  return fre * shAo * (uShDay * on * 1.9 + vec3(1.0, 0.72, 0.42) * cove * 0.5); }
vec3 shLock(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5), near = smoothstep(0.02, 0.004, px), grime = 1.0 - smoothstep(0.12, 0.62, shAo); shG = shTex(${TEX.grunge}, uv);
  if (id == 70 || id == 79) { // glazed tiles of the vaults, half bond, each a little out of true; the tunnel's are longer and lie along it
    vec2 z = id == 70 ? vec2(0.3, 0.15) : vec2(0.24, 0.08), g = uv / z; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 i = floor(g), q = fract(g) * z, e = min(q, z - q); float h = shHash(i), h2 = shHash(i + 9.0), far = smoothstep(0.03, 0.008, px), j = smoothstep(0.0028 + px, 0.0009, min(e.x, e.y)) * far;
    c *= shLay(${TEX.glaze}, uv + i * 0.21, 1.0, 1.0, 0.35, false) * (1.0 + (0.17 * (h - 0.5) + 0.06 * (h2 - 0.5)) * mix(0.45, 1.0, far)) * (0.93 + 0.12 * shG.r); shSl += smoothstep(0.012, 0.003, px) * vec2(0.5 * shEase(q.x, z.x, 0.007), 0.5 * shEase(q.y, z.y, 0.007)) + far * 0.05 * (vec2(h, h2) - 0.5);
    c = mix(c, vec3(0.36, 0.34, 0.29), 0.62 * j); shRough += 0.45 * j + 0.1 * shG.g; c *= 1.0 - 0.18 * grime;
  } else if (id == 71) { // terrazzo in bays with brass between, ground and polished
    vec2 b = vec2(${f(VAULT.bay / 2)}, 1.75), o = vec2(uv.x - ${f(VAULT.x0)}, uv.y + ${f(LINE)} + 0.875), g = fract(o / b) * b, e = min(g, b - g), n = floor(o / b); float bay = shHash(n), d = min(e.x, e.y), strip = smoothstep(0.0055 + px * 0.5, 0.0045 - px * 0.3, d) * smoothstep(0.05, 0.012, px);
    vec2 A = shChips(uv * 26.0, 1.0), B = shChips(uv * 61.0 + 3.0, 7.0), C = shChips(uv * 11.0 + 7.0, 13.0); float k = smoothstep(0.03, 0.006, px); vec3 s1 = A.y < 0.3 ? vec3(0.33, 0.42, 0.31) : A.y < 0.52 ? vec3(0.42, 0.4, 0.36) : A.y < 0.7 ? vec3(0.62, 0.5, 0.33) : vec3(0.93, 0.9, 0.82), s2 = B.y < 0.4 ? vec3(0.4, 0.47, 0.36) : B.y < 0.7 ? vec3(0.36, 0.34, 0.31) : vec3(0.95, 0.92, 0.85), s3 = C.y < 0.5 ? vec3(0.2, 0.29, 0.2) : vec3(0.82, 0.78, 0.69);
    vec3 m = c * (0.95 + 0.1 * shTex(${TEX.stone}, uv).r); m = mix(m, c * s2 * 1.12, 0.85 * B.x * k); m = mix(m, c * s1 * 1.12, 0.9 * A.x * k); m = mix(m, c * s3 * 1.1, 0.9 * C.x * k * step(0.62, shHash(floor(uv * 11.0 + 7.0) + 30.0))); m = mix(m, c * 0.93, 1.0 - k); c = m * (0.95 + 0.1 * bay) * (0.86 + 0.24 * shTex(${TEX.grunge}, uv * 0.37 + 0.2).r) * (1.0 - 0.3 * grime);
    c = mix(c, vec3(0.62, 0.42, 0.17), strip); shMetal = 0.9 * strip; float walked = smoothstep(0.55, 0.95, shAo) * smoothstep(0.35, 0.6, shG.r); shRough += 0.12 * strip + 0.16 * shG.g - 0.05 * walked + 0.22 * grime; shSl += 0.0035 * (vec2(shHash(n + 3.0), shHash(n + 8.0)) - 0.5); shGlow += shHallMirror(0.35 + 1.2 * shG.g) * (1.0 - 0.5 * strip);
  } else if (id == 72) { // limestone worked with a pick: strokes 5 to 10 cm long, all one way, on broad facets
    vec2 q = mat2(0.86, 0.51, -0.51, 0.86) * uv; float s = 0.0, w; for (int k = 0; k < 2; k++) { float m = k == 0 ? 1.0 : 1.9; vec2 g = q * vec2(9.0, 34.0) * m + 0.6 * shNoise(q * 5.0 + float(k) * 7.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 i = floor(g), t = fract(g) - vec2(0.5, 0.5 + 0.3 * (shHash(i) - 0.5)); w = smoothstep(0.5, 0.1, abs(t.x)) * smoothstep(0.34, 0.0, abs(t.y)) * step(0.28, shHash(i + 4.0)); s = max(s, w * (k == 0 ? 1.0 : 0.6)); }
    float n = shFbm(uv * 1.3), t = shLay(${TEX.stone}, uv, 0.7, 2.6, 0.6, false), k = smoothstep(0.012, 0.003, px); shH -= 0.006 * s * k; c *= t * (0.66 + 0.6 * n) * (0.88 + 0.24 * shG.r); c = mix(c, c * vec3(1.14, 0.98, 0.78), smoothstep(0.45, 0.7, shFbm(uv * 0.5 + 11.0))); c *= 1.0 + 0.24 * (s - 0.35) * smoothstep(0.03, 0.006, px); c *= 1.0 - 0.42 * grime; shRough += 0.1 * (shG.b - 0.5);
  } else if (id == 73) { // square white tile; water runs down it, and lies in rings on the floor
    vec2 g = uv / 0.148, i = floor(g), q = fract(g) * 0.148, e = min(q, 0.148 - q); float h = shHash(i), j = smoothstep(0.0024 + px, 0.0008, min(e.x, e.y)) * smoothstep(0.03, 0.008, px); vec3 nn = normalize(cross(dFdx(vShPos), dFdy(vShPos))); bool flat_ = abs(nn.y) > 0.7; float t = uShSky.z, wet = uLkWet;
    c *= shLay(${TEX.glaze}, uv + i * 0.3, 1.0, 1.1, 0.35, false) * (0.92 + 0.12 * h) * (0.94 + 0.1 * shG.r); shSl += near * vec2(0.5 * shEase(q.x, 0.148, 0.006), 0.5 * shEase(q.y, 0.148, 0.006)) + 0.03 * (vec2(h, shHash(i + 9.0)) - 0.5); c = mix(c, vec3(0.3, 0.3, 0.27), 0.7 * j); shRough += 0.4 * j;
    if (flat_) { float a = 0.0, l = 0.0; for (int k = 0; k < 3; k++) { float fk = float(k); vec2 m = uv * (4.6 + 1.7 * fk) + fk * 3.7, n = floor(m), p = fract(m) - 0.5; float ph = fract(t * (1.3 + 0.4 * shHash(n + fk)) + shHash(n + 7.0 * fk)), r = length(p - 0.3 * (vec2(shHash(n + 2.0), shHash(n + 5.0)) - 0.5)), ring = sin((r - ph * 0.5) * 38.0) * smoothstep(0.1, 0.0, abs(r - ph * 0.5)) * (1.0 - ph); a += ring; l += max(ring, 0.0); } shH += 0.0011 * a * wet; c *= 1.0 - 0.28 * wet; shRough = mix(shRough, -0.24, 0.85 * wet); shGlow += vec3(0.32, 0.36, 0.35) * wet * 0.05 * l; }
    else { float s = shNoise(vec2(uv.x * 26.0, uv.y * 1.3 + t * 1.5)), d = shNoise(vec2(uv.x * 70.0, uv.y * 5.0 + t * 4.2)); shH += 0.0016 * wet * (s + 0.4 * d); shRough = mix(shRough, -0.12, wet * smoothstep(0.3, 0.6, s)); c *= 1.0 - 0.12 * wet * s; }
  } else if (id == 74) { // perforated steel sheet
    vec2 g = uv / vec2(0.016, 0.0139); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 p = (fract(g) - 0.5) * vec2(0.016, 0.0139); float k = smoothstep(0.006, 0.0018, px), hole = smoothstep(0.0048 + px * 0.5, 0.0042 - px * 0.5, length(p)) * k; float t = shLay(${TEX.metal}, uv, 1.0, 0.7, 0.4, false); c *= (0.6 + 0.42 * t) * mix(0.78, 1.0 - 0.92 * hole, k); shRough += 0.25 * hole; vec2 s = abs(fract(uv / vec2(0.8, 1.35)) - 0.5) * vec2(0.8, 1.35); c *= 1.0 - 0.6 * smoothstep(0.004 + px, 0.0, min(0.4 - s.x, 0.675 - s.y));
  } else if (id == 75) { // enamelled wall panels, 1.75 x 1.2 m, a shadow gap and a screw in every corner
    vec2 b = vec2(0.875, 1.18), g = fract(uv / b) * b, e = min(g, b - g); float d = min(e.x, e.y), gap = smoothstep(0.0045 + px, 0.0012, d), h = shHash(floor(uv / b)); vec2 q = e - 0.035; float screw = smoothstep(0.0085 + px, 0.0065, length(q)) * smoothstep(0.012, 0.003, px); c *= shLay(${TEX.paint}, uv + h * 3.0, 1.0, 0.7, 0.35, false) * (0.965 + 0.05 * h) * (0.94 + 0.1 * shG.r);
    shSl += near * 0.55 * vec2(shEase(g.x, b.x, 0.011), shEase(g.y, b.y, 0.011)); c *= 1.0 - 0.74 * gap; c = mix(c, vec3(0.45, 0.45, 0.43), 0.8 * screw); shMetal = 0.8 * screw; shRough += 0.12 * shG.g + 0.2 * grime; c *= 1.0 - 0.24 * grime; float rub = smoothstep(0.012, 0.004, d) * smoothstep(0.46, 0.66, shG.b); c = mix(c, c * 1.35 + 0.02, 0.4 * rub);
  } else if (id == 76) { // steel grating over a dark drain
    vec2 g = vec2(fract(uv.x / 0.034) * 0.034, fract(uv.y / 0.1) * 0.1); float k = smoothstep(0.02, 0.004, px), bar = max(smoothstep(0.0055 + px, 0.0035, abs(g.x - 0.017)), smoothstep(0.004 + px, 0.0025, abs(g.y - 0.05))); c *= mix(0.42, mix(0.05, 1.0, bar), k) * (0.7 + 0.5 * shTex(${TEX.metal}, uv).r); shRough += 0.1; shMetal = max(shMetal, 0.0); shSl.x += k * bar * 0.25 * sign(g.x - 0.017);
  } else if (id == 77) { // water in the boot trough, stirred while it runs
    float t = uShSky.z, w = 0.25 + uLkTrough, a = shNoise(uv * 9.0 + vec2(t * 0.8, -t * 0.6)) + 0.6 * shNoise(uv * 21.0 - vec2(t * 1.3, t * 0.9)); shH += 0.0035 * a * w; c *= 0.75 + 0.5 * a * w; shGlow += c * 0.25 * smoothstep(0.9, 1.4, a) * w; shRough = -0.05;
  } else if (id == 78) { // rubber with round studs
    vec2 q = (fract(uv / 0.052) - 0.5) * 0.052; float r = length(q), k = smoothstep(0.02, 0.005, px); shSl += k * 0.7 * (q / max(r, 1e-4)) * smoothstep(0.0195, 0.017, r) * smoothstep(0.0135, 0.0165, r); c *= (0.9 + 0.2 * shG.r) * (1.0 + 0.14 * k * smoothstep(0.017, 0.014, r)) * (1.0 - 0.3 * grime); c = mix(c, c * 1.25 + 0.01, 0.6 * shG.g); shRough += 0.2 * shG.g; shLay(${TEX.leather}, uv, 1.0, 0.5, 0.2, false);
    vec2 s = abs(fract(uv / 1.0) - 0.5); c *= 1.0 - 0.45 * smoothstep(0.003 + px, 0.0, 0.5 - max(s.x, s.y));
  }
  return c;
}
/** Light the moving face of the water throws on what is under it. */
float shCaustic(vec2 p, float t) { vec2 q = p * 2.3; float a = 0.0; for (int k = 0; k < 3; k++) { float fk = float(k); q += 0.55 * vec2(sin(q.y * 1.35 + t * 0.8 + fk * 1.7), cos(q.x * 1.25 - t * 0.65 + fk * 2.3)); a += pow(1.0 - abs(sin(q.x * 1.5 + q.y * 1.1 + fk)), 6.0); } return a * 0.42; }
vec3 shTrap(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5); shG = shTex(${TEX.grunge}, uv);
  if (id == 110) { // small glazed tile of the water trap: pale over the water, sea-green under it, with the light the water throws
    vec2 z = vec2(0.074), g = uv / z, i = floor(g), q = fract(g) * z, e = min(q, z - q); float h = shHash(i), h2 = shHash(i + 9.0), far = smoothstep(0.02, 0.006, px), j = smoothstep(0.0022 + px, 0.0007, min(e.x, e.y)) * far, d = ${f(POOL.face)} - vShPos.y, wet = smoothstep(-0.02, 0.03, d), t = uShSky.z;
    vec3 sea = mix(vec3(0.42, 0.62, 0.55), vec3(0.2, 0.44, 0.4), h * h) * mix(1.0, 1.5, step(0.93, h2)); c = mix(c, sea, step(0.0, d + 0.074 * 1.5) * 0.92);
    c *= shLay(${TEX.glaze}, uv + i * 0.31, 1.0, 1.0, 0.35, false) * (1.0 + 0.22 * (h - 0.5) * far); shSl += smoothstep(0.009, 0.002, px) * vec2(0.5 * shEase(q.x, z.x, 0.004), 0.5 * shEase(q.y, z.y, 0.004)) + far * 0.05 * (vec2(h, h2) - 0.5); c = mix(c, vec3(0.3, 0.33, 0.29), 0.55 * j); shRough += 0.4 * j;
    vec3 nn = normalize(cross(dFdx(vShPos), dFdy(vShPos))); vec2 p = abs(nn.y) > 0.6 ? vShPos.xz : vec2(vShPos.x + 0.6 * vShPos.z, vShPos.y * 1.6 + vShPos.z); float k = shCaustic(p, t); shGlow += wet * vec3(0.34, 0.62, 0.52) * uShDay * (0.05 + 0.5 * k * exp(-0.7 * max(d, 0.0)));
    float line = smoothstep(0.05, 0.0, abs(d + 0.01)); shRough = mix(shRough, -0.1, max(wet, line)); c *= mix(vec3(1.0), exp(-vec3(0.75, 0.16, 0.24) * max(d, 0.0)), wet); c *= 1.0 - 0.25 * line;
    if (uLkUnder > 0.0) { float r = length(vShPos - cameraPosition), a = uLkUnder * (1.0 - exp(-0.3 * r)); c *= mix(1.0, 0.42, uLkUnder) * (1.0 - a); shGlow = mix(shGlow * mix(1.0, 1.35, uLkUnder), vec3(0.02, 0.17, 0.18) * uShDay, a); }
  } else if (id == 111) { // the court: honed limestone octagons, terracotta between them, a brass line at every bay and a band of green down either side
    vec2 b = vec2(0.875), o = vec2(uv.x - ${f(VAULT.x0)}, uv.y + ${f(VAULT.z0)}), g = o / b, i = floor(g), q = (fract(g) - 0.5) * b; vec2 n2 = floor(g + 0.5), q2 = (fract(g + 0.5) - 0.5) * b; float dia = abs(q2.x) + abs(q2.y) - 0.185, w = 0.0025 + px, jo = smoothstep(w, w * 0.3, abs(dia) * 0.7), js = smoothstep(w, w * 0.3, 0.4375 - max(abs(q.x), abs(q.y))) * step(0.0, dia), h = shHash(i), h2 = shHash(n2 + 5.0), far = smoothstep(0.06, 0.012, px);
    float band = abs(o.y + 6.0) - 5.05, edge = smoothstep(-0.01, 0.01, band) * smoothstep(0.45, 0.43, band), tex = shTex(${TEX.stone}, uv + i * 0.37).r, tx2 = shTex(${TEX.stone}, uv * 1.7 + n2 * 0.21).r; vec3 lime = vec3(0.68, 0.575, 0.42) * (0.9 + 0.2 * tex) * (0.92 + 0.16 * h), terra = mix(vec3(0.47, 0.215, 0.12), vec3(0.36, 0.17, 0.105), h2) * (0.82 + 0.36 * tx2);
    c = mix(terra, lime, smoothstep(-px, px, dia)); c = mix(c, vec3(0.19, 0.27, 0.175) * (0.85 + 0.3 * tex), edge * smoothstep(-px, px, dia) * 0.92); c = mix(c, c * 0.42, max(jo, js) * far * 0.75); vec2 m = abs(fract(o / 3.5 + 0.5) - 0.5) * 3.5; float br = smoothstep(0.009 + px * 0.5, 0.008 - px * 0.3, m.x) * step(abs(o.y + 6.0), 5.05) * smoothstep(0.05, 0.012, px); c = mix(c, vec3(0.62, 0.42, 0.17), br); shMetal = 0.9 * br;
    float walk = smoothstep(0.34, 0.62, shG.r); c *= (0.88 + 0.2 * shTex(${TEX.grunge}, uv * 0.31 + 0.4).r) * (0.75 + 0.25 * shAo); shRough += 0.16 * shG.g - 0.07 * walk + 0.12 * max(jo, js); shSl += 0.004 * (vec2(h, h2) - 0.5); shGlow += shHallMirror(0.5 + 1.4 * shG.g) * 0.72 * (1.0 - 0.4 * br);
  } else if (id == 112) { // bronze that hands have kept bright: brown in the corners, gold on the edges
    float t = shTex(${TEX.grunge}, uv * 0.6 + 0.3).r; c *= 0.86 + 0.24 * t; c = mix(c, c * vec3(0.7, 0.8, 0.7), 0.4 * smoothstep(0.55, 0.8, shG.b)); c *= 1.0 - 0.4 * (1.0 - smoothstep(0.15, 0.6, shAo)); shRough += 0.14 * shG.g - 0.02;
  } else { // rolled armour plate: mill scale, a coat of sage worn at the ribs, streaks under the bolts
    float t = shLay(${TEX.metal}, uv, 1.0, 1.3, 0.8, false), n = shFbm(uv * 1.6), s = shNoise(vec2(uv.x * 9.0, uv.y * 0.7)); c *= (0.7 + 0.45 * t) * (0.86 + 0.28 * n); float worn = smoothstep(0.6, 0.78, shG.b); c = mix(c, vec3(0.34, 0.335, 0.31) * (0.7 + 0.5 * t), 0.75 * worn); shMetal = 0.75 * worn; shRough += 0.18 * shG.g - 0.08 * worn; c = mix(c, c * vec3(1.05, 0.78, 0.55), 0.35 * smoothstep(0.55, 0.8, s)); c *= 1.0 - 0.35 * (1.0 - smoothstep(0.12, 0.62, shAo));
  }
  return c;
}
`;
void CITADEL; void F;
