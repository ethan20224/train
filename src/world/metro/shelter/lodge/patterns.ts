import * as THREE from 'three';
import { dayNight } from '../../../../metro/dayNight';
import type { RigMore } from '../light';

/**
 * Surfaces of the Restored refuge (`?hall=grand`), on top of the shelter's own patterns (light.ts): oak, panelling, plaster, quilts, awnings,
 * the alpine view in the light-box windows and the moving parts of the war room's screens. All procedural: no textures, one program.
 */
export const MORE = {
  floor: 20, floorV: 21, herring: 22, bead: 23, panel: 24, panelPaint: 25, beadPaint: 26, plaster: 27, quilt: 28, gingham: 29, plaid: 30, view: 31,
  composite: 32, carpet: 33, setts: 34, awning: 35, bark: 36, knit: 37, water: 38, screen: 40, trace: 41, bars: 42, flow: 43, sweep: 44,
} as const;

/** x golden hour, y night, z seconds. */
export const sky = { value: new THREE.Vector4() };
export function updateSky(dt: number): void { const d = dayNight.state; sky.value.set(d.golden, d.night, (sky.value.z + dt) % 3600, 0); }
/** Colour and strength of the light a window gives now. */
export function skyLight(out: [number, number, number]): number {
  const { golden: g, night: n } = dayNight.state, d = Math.max(0, 1 - g - n), w = d + g + n, k = [d / w, g / w, n / w] as const;
  for (let i = 0; i < 3; i++) out[i] = k[0] * [0.8, 0.92, 1][i]! + k[1] * [1, 0.54, 0.25][i]! + k[2] * [0.36, 0.52, 1][i]!;
  return k[0] * 1 + k[1] * 0.85 + k[2] * 0.16;
}

const GLSL = /* glsl */ `
uniform vec4 uShSky;
/** Oak: q.x runs along the grain (metres), h is the board's own number. */
vec3 shOak(vec2 q, float h, vec3 c, float px) {
  float near = smoothstep(0.012, 0.002, px), fine = smoothstep(0.0035, 0.0007, px), h2 = shHash(vec2(h * 91.7, 3.1));
  float warp = shNoise(vec2(q.x * 0.8 + h * 57.0, q.y * 6.0 + h2 * 31.0)), ring = mix(0.5, 0.5 + 0.5 * sin(q.y * 105.0 + warp * 11.0 + h * 40.0), near);
  float pore = shNoise(vec2(q.x * 11.0 + h * 20.0, q.y * 560.0)), cloud = shFbm(vec2(q.x * 0.9 + h * 13.0, q.y * 5.0));
  c *= (0.8 + 0.34 * h) * (0.88 + 0.2 * ring) * (0.86 + 0.28 * cloud); c = mix(c, c * vec3(1.1, 0.93, 0.76), h2 * 0.8);
  c *= 1.0 - 0.3 * smoothstep(0.62, 0.92, pore) * fine; shH += 0.0001 * ring * near; shRough += 0.1 * (cloud - 0.5) + 0.08 * (ring - 0.5);
  return c;
}
/** One course of ridges at panorama x. */
float shRidge(float x, float s) { float a = 1.0 - abs(2.0 * shNoise(vec2(x, s)) - 1.0), b = 1.0 - abs(2.0 * shNoise(vec2(x * 2.3 + 4.0, s + 5.0)) - 1.0); return 0.62 * a + 0.27 * b + 0.11 * shNoise(vec2(x * 7.0, s + 9.0)); }
/** The meadow behind the light-box windows: p metres on the pane, s how far the eye looks sideways and up per metre of depth. */
vec3 shMeadow(vec2 p, vec2 s) {
  float g = uShSky.x, n = uShSky.y, t = uShSky.z, d = max(0.0, 1.0 - g - n), px = max(length(fwidth(p)), 1e-4);
  vec2 q = p + s * 1.1;
  vec3 zen = d * vec3(0.16, 0.4, 0.86) + g * vec3(0.44, 0.33, 0.5) + n * vec3(0.004, 0.01, 0.034), hor = d * vec3(0.56, 0.76, 0.92) + g * vec3(1.6, 0.62, 0.2) + n * vec3(0.022, 0.045, 0.1);
  vec3 c = mix(hor, zen, smoothstep(0.42, 1.35, q.y));
  float cell = 4.6, qx = mod(q.x - 2.2, cell) - cell * 0.5; // sun and moon come round with every window's worth of panorama
  float sun = length(vec2(qx - 0.3, q.y - 1.0)), moon = length(vec2(qx - 0.4, q.y - 1.05));
  c += g * (vec3(3.2, 2.1, 1.0) * smoothstep(0.062, 0.054, sun) + vec3(1.0, 0.45, 0.14) * exp(-sun * 3.2));
  float disc = smoothstep(0.047, 0.043, moon); c += n * (vec3(0.05, 0.075, 0.13) * exp(-moon * 6.0) + disc * vec3(0.95, 0.96, 0.9) * (0.75 + 0.35 * shNoise(vec2(qx, q.y) * 60.0)));
  vec2 st = q * 42.0, si = floor(st); float sh = shHash(si), sr = length(fract(st) - 0.5 - 0.3 * (vec2(shHash(si + 3.0), shHash(si + 7.0)) - 0.5));
  c += n * (1.0 - disc) * step(0.925, sh) * smoothstep(0.1 + px * 30.0, 0.0, sr) * (0.12 + 1.5 * pow(fract(sh * 77.0), 3.0)) * (0.75 + 0.25 * sin(t * (1.0 + 2.0 * fract(sh * 31.0)) + sh * 60.0)) * vec3(0.8, 0.88, 1.0);
  float cl = smoothstep(0.5, 0.78, shFbm(vec2(q.x * 1.0 - t * 0.008, q.y * 3.1 + 2.0))) * smoothstep(0.45, 0.8, q.y);
  c = mix(c, d * vec3(1.0, 1.0, 1.0) + g * vec3(1.3, 0.62, 0.42) + n * vec3(0.03, 0.045, 0.08), cl * (0.62 - 0.3 * n));
  // far range with snow
  q = p + s * 0.8; float r1 = 0.52 + 0.56 * shRidge(q.x * 0.85, 2.0), e = 0.003 + px;
  if (q.y < r1 + e) {
    float depth = r1 - q.y, side = shRidge(q.x * 0.85 + 0.03, 2.0) - shRidge(q.x * 0.85 - 0.03, 2.0), rock = shFbm(vec2(q.x * 9.0 + depth * 5.0 * sign(side), q.y * 13.0));
    float lit = clamp(0.5 - side * 7.0 + 0.5 * (rock - 0.5), 0.0, 1.0), snow = smoothstep(0.05, -0.02, depth - 0.2 * rock - 0.02);
    vec3 stone = d * mix(vec3(0.1, 0.16, 0.28), vec3(0.3, 0.37, 0.46), lit) + g * mix(vec3(0.24, 0.16, 0.28), vec3(0.75, 0.36, 0.24), lit) + n * mix(vec3(0.007, 0.013, 0.03), vec3(0.022, 0.034, 0.066), lit);
    vec3 white = d * mix(vec3(0.38, 0.52, 0.78), vec3(1.15, 1.14, 1.08), lit) + g * mix(vec3(0.5, 0.33, 0.5), vec3(1.35, 0.72, 0.5), lit) + n * mix(vec3(0.03, 0.046, 0.09), vec3(0.095, 0.125, 0.2), lit);
    c = mix(c, mix(mix(stone, white, snow), hor * 0.7, smoothstep(0.15, 0.5, depth) * 0.4), smoothstep(-e, e, r1 - q.y));
  }
  // wooded hills: two rows of firs
  for (int k = 0; k < 2; k++) {
    float fk = float(k), w = 0.034 + 0.022 * fk; q = p + s * (0.5 - 0.2 * fk); float base = 0.43 - 0.1 * fk + 0.1 * shNoise(vec2(q.x * 0.9 + 8.0 * fk, 20.0 + fk));
    float i = floor(q.x / w), f = abs(fract(q.x / w) - 0.5) * 2.0, hh = 0.5 + 0.5 * shHash(vec2(i, 3.0 + fk)), top = base + (0.075 + 0.055 * fk) * hh * (1.0 - f) * step(0.2, shHash(vec2(floor(i / 3.0), 11.0 + fk)));
    float a = smoothstep(-e, e, top - q.y), tone = 0.7 + 0.5 * shNoise(vec2(q.x * 60.0, q.y * 90.0)) * (1.0 - f * 0.6);
    vec3 fir = (d * mix(vec3(0.1, 0.2, 0.17), vec3(0.045, 0.13, 0.05), fk) + g * mix(vec3(0.2, 0.13, 0.13), vec3(0.1, 0.08, 0.035), fk) + n * mix(vec3(0.008, 0.015, 0.027), vec3(0.004, 0.009, 0.013), fk)) * tone;
    c = mix(c, fir, a);
  }
  // meadow, a hut with a light in it, flowers to the sill
  q = p + s * 0.17; float m = 0.315 + 0.045 * sin(q.x * 1.25 + 0.6) + 0.012 * shNoise(vec2(q.x * 9.0, 2.0));
  { float hx = mod(q.x - 2.2, cell) - cell * 0.5 + 0.62, hy = q.y - m + 0.015; float wall = step(abs(hx), 0.062) * step(hy, 0.062) * step(-0.03, hy), roof = step(abs(hx), 0.092 - (hy - 0.055) * 1.15) * step(0.055, hy);
    float lamp = step(abs(hx - 0.018), 0.014) * step(abs(hy - 0.03), 0.013); vec3 hut = d * vec3(0.34, 0.19, 0.1) + g * vec3(0.4, 0.19, 0.09) + n * vec3(0.012, 0.011, 0.012);
    c = mix(c, hut, wall); c = mix(c, hut * 0.5, roof); c = mix(c, (0.12 * d + 0.9 * g + 1.5 * n) * vec3(1.6, 0.85, 0.3) + d * vec3(0.05, 0.07, 0.09), lamp * wall); }
  if (q.y < m) {
    float dp = m - q.y, sc = 1.0 / (0.05 + dp * 0.9), tuft = shFbm(vec2(q.x * 7.0 * sc * 0.4, dp * 60.0)), band = shNoise(vec2(q.x * 1.3, dp * 9.0));
    vec3 far2 = d * vec3(0.42, 0.62, 0.16) + g * vec3(0.7, 0.42, 0.1) + n * vec3(0.012, 0.024, 0.022), close = d * vec3(0.13, 0.33, 0.045) + g * vec3(0.24, 0.17, 0.035) + n * vec3(0.004, 0.011, 0.009);
    vec3 gr = mix(far2, close, smoothstep(0.0, 0.3, dp)) * (0.62 + 0.62 * tuft) * (0.85 + 0.3 * band);
    vec2 fl = vec2(q.x, dp) * mix(70.0, 26.0, smoothstep(0.02, 0.26, dp)), fi = floor(fl); float fh = shHash(fi + 40.0), fr = length((fract(fl) - 0.5) * vec2(1.0, 1.25) - 0.4 * (vec2(shHash(fi + 5.0), shHash(fi + 9.0)) - 0.5));
    vec3 petal = fh > 0.95 ? vec3(0.95, 0.24, 0.12) : fh > 0.9 ? vec3(1.0, 0.8, 0.16) : fh > 0.84 ? vec3(0.62, 0.42, 0.95) : vec3(1.0, 0.98, 0.92);
    gr = mix(gr, petal * (d + 0.95 * g + 0.05 * n), step(0.76, fh) * smoothstep(0.27, 0.2, fr) * smoothstep(0.012, 0.03, px * 0.0 + dp));
    c = gr;
  }
  return c;
}
vec3 shMore(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5);
  if (id == 20 || id == 21) { // waxed oak boards 0.15 m wide, butted at random, along u (20) or v (21)
    vec2 q = id == 20 ? uv : uv.yx; float row = floor(q.y / 0.15), off = 2.2 * shHash(vec2(row, 7.0)), col = floor((q.x + off) / 2.2), h = shHash(vec2(row, col * 3.0 + 1.0));
    float fy = fract(q.y / 0.15) * 0.15, fx = fract((q.x + off) / 2.2) * 2.2, e = min(min(fy, 0.15 - fy), min(fx, 2.2 - fx)), gap = smoothstep(0.0016 + px, 0.0, e) * smoothstep(0.075, 0.02, px);
    c = shOak(q, h, c, px); float worn = shFbm(uv * 0.7 + 3.0); c *= (1.0 - 0.6 * gap) * (0.9 + 0.2 * worn); shRough += 0.35 * gap - 0.1 * smoothstep(0.45, 0.7, worn); shH -= 0.0011 * gap;
  } else if (id == 22) { // herringbone parquet, blocks 0.09 x 0.54
    vec2 p = uv / 0.09; float i = floor(p.x), j = floor(p.y), k = mod(i - j, 12.0), lx, ly; vec2 b, g;
    if (k < 6.0) { lx = p.x - (i - k); ly = fract(p.y); b = vec2(i - k, j); g = uv; } else { float m = 11.0 - k; lx = p.y - (j - m); ly = fract(p.x); b = vec2(i, j - m + 0.5); g = uv.yx; }
    float e = min(min(ly, 1.0 - ly), min(lx, 6.0 - lx)) * 0.09, h = shHash(b), gap = smoothstep(0.0013 + px, 0.0, e) * smoothstep(0.045, 0.012, px);
    c = shOak(g, h, c, px) * (k < 6.0 ? 1.04 : 0.93); c *= (1.0 - 0.55 * gap) * (0.9 + 0.2 * shFbm(uv * 0.7)); shRough += 0.3 * gap; shH -= 0.0009 * gap;
  } else if (id == 23 || id == 26) { // matchboard: upright boards 0.095 m with a bead between; oak (23) or painted (26)
    float b = floor(uv.x / 0.095), x = fract(uv.x / 0.095) * 0.095, e = min(x, 0.095 - x), k = smoothstep(0.03, 0.008, px), h = shHash(vec2(b, 5.0)), groove = smoothstep(0.0055, 0.0, e);
    c = id == 23 ? shOak(uv.yx, h, c, px) : c * (0.93 + 0.12 * h) * (0.9 + 0.2 * shFbm(uv * 1.9)) * (0.98 + 0.05 * shNoise(vec2(uv.x * 260.0, uv.y * 7.0)));
    c *= 1.0 - 0.5 * smoothstep(0.0035 + px * 0.6, 0.0, e) * k; shH += 0.003 * (1.0 - groove) * k; if (id == 26) shRough += 0.08 * (shFbm(uv * 3.0) - 0.5);
    c *= 1.0 - 0.22 * smoothstep(0.35, 0.0, uv.y);
  } else if (id == 24 || id == 25) { // framed panelling 1.2 m high, 0.66 m to the panel; oak (24) or painted (25)
    float i = floor(uv.x / 0.66), x = abs(fract(uv.x / 0.66) - 0.5) * 0.66, d = max(x - 0.245, abs(uv.y - 0.655) - 0.4), k = smoothstep(0.03, 0.008, px), panel = step(d, 0.0), stile = step(0.245, x);
    float h = shHash(vec2(i * 2.0 + (panel > 0.5 ? floor(fract(uv.x / 0.66) * 4.0) * 0.37 : stile > 0.5 ? 0.6 : 0.2 + step(0.655, uv.y)), 9.0));
    if (id == 24) c = shOak(panel + stile > 0.5 ? uv.yx : uv, h, c, px); else c *= (0.92 + 0.12 * shFbm(uv * 1.9)) * (0.98 + 0.05 * shNoise(vec2(uv.x * 220.0, uv.y * 8.0)));
    shH += (0.014 * smoothstep(-0.022, 0.0, d) + 0.007 * smoothstep(-0.055, -0.1, d)) * k; float edge = smoothstep(0.006 + px, 0.0, abs(d));
    c *= (1.0 - 0.45 * edge * k) * (1.0 - 0.3 * panel * smoothstep(-0.09, 0.0, d) * smoothstep(0.6, 1.05, uv.y)) * (1.0 + 0.16 * smoothstep(-0.02, -0.01, d) * smoothstep(0.012, 0.002, abs(uv.y - 0.262)) * k);
    c *= 1.0 - 0.2 * smoothstep(0.3, 0.0, uv.y); if (id == 25) shRough += 0.1 * (shFbm(uv * 3.0) - 0.5);
  } else if (id == 27) { // lime plaster laid on by hand
    float n = shFbm(uv * 0.75 + 5.0), m = shFbm(uv * 3.4), t = shNoise(vec2(uv.x * 4.0 + 6.0 * n, uv.y * 27.0 + 9.0 * m)), k = smoothstep(0.02, 0.004, px);
    c *= (0.86 + 0.22 * n) * (0.95 + 0.1 * m) * (0.985 + 0.03 * t * k); c = mix(c, c * vec3(1.02, 0.95, 0.84), smoothstep(0.45, 0.7, shFbm(uv * 0.5 + 21.0))); shH += (0.0022 * m + 0.0006 * t) * k; shRough += 0.06 * (m - 0.5);
  } else if (id == 28) { // patchwork: pinwheels and plain squares, quilted; c turns the bag of scraps
    vec2 g = uv / 0.155, i = floor(g), f = fract(g); float seed = c.r * 37.0 + c.b * 91.0, k = smoothstep(0.03, 0.006, px);
    bool wheel = mod(i.x + i.y, 2.0) < 0.5; float tri = wheel ? step(f.x, mod(i.x, 2.0) < 0.5 ? f.y : 1.0 - f.y) : 0.0, pick = fract(shHash(i + seed) + 0.37 * tri) * 6.0;
    vec3 a = pick < 1.0 ? vec3(0.42, 0.105, 0.04) : pick < 2.0 ? vec3(0.055, 0.15, 0.085) : pick < 3.0 ? vec3(0.62, 0.52, 0.36) : pick < 4.0 ? vec3(0.5, 0.27, 0.07) : pick < 5.0 ? vec3(0.12, 0.2, 0.25) : vec3(0.7, 0.62, 0.47);
    vec2 dg = fract(uv * 62.0) - 0.5; a *= 1.0 + (pick < 3.5 ? 0.7 : -0.28) * smoothstep(0.26, 0.16, length(dg)) * smoothstep(0.004, 0.0015, px) * step(0.45, shHash(i + seed + 9.0));
    float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.155; if (wheel) e = min(e, abs(mod(i.x, 2.0) < 0.5 ? f.x - f.y : f.x + f.y - 1.0) * 0.11);
    c = a * (0.72 + 0.34 * smoothstep(0.0, 0.03, e)) * (0.9 + 0.2 * shFbm(uv * 8.0)); shH += 0.006 * sqrt(smoothstep(0.0, 0.045, e)) * k; shRough += 0.05;
  } else if (id == 29) { // gingham, 25 mm checks on cream
    vec2 q = uv / 0.05; float w = clamp(px / 0.05, 0.02, 1.0); vec2 b = smoothstep(vec2(0.5 - w), vec2(0.5 + w), abs(fract(q) - 0.5) * 2.0 ); float k = 0.5 * (mix(b.x, 0.5, smoothstep(0.4, 1.0, w)) + mix(b.y, 0.5, smoothstep(0.4, 1.0, w)));
    c = mix(vec3(0.6, 0.53, 0.41), c, 0.04 + 0.92 * k) * (0.9 + 0.2 * shFbm(uv * 7.0)); float s = smoothstep(0.0012, 0.0004, px); shH += 0.0001 * s * sin(uv.x * 2400.0) * sin(uv.y * 2400.0);
  } else if (id == 30) { // woven plaid throw
    vec2 q = abs(fract(uv / 0.21) - 0.5); float far = smoothstep(0.06, 0.02, px); vec2 dark = smoothstep(0.17, 0.155, q), thin = smoothstep(0.012 + px * 2.0, 0.004, abs(q - 0.32)), th2 = smoothstep(0.01 + px * 2.0, 0.003, abs(q - 0.05));
    c *= 1.0 - 0.36 * far * (dark.x + dark.y); c = mix(c, vec3(0.62, 0.52, 0.34), 0.42 * far * max(thin.x, thin.y)); c = mix(c, vec3(0.36, 0.08, 0.03), 0.4 * far * max(th2.x, th2.y)); c *= 0.9 + 0.2 * shFbm(uv * 9.0);
  } else if (id == 31) { // light-box window
    vec3 fx = dFdx(vShPos), fy = dFdy(vShPos), v = normalize(vShPos - cameraPosition), nn = normalize(cross(fx, fy)); if (dot(nn, v) < 0.0) nn = -nn; // nn: into the wall
    float into = max(0.22, dot(v, nn)); vec2 side = vec2(dot(v, normalize(cross(nn, vec3(0.0, 1.0, 0.0)))), v.y) / into;
    shGlow = shMeadow(uv, clamp(side, -2.6, 2.6) * 0.42); shGlow *= 0.74 + 0.36 * uShSky.y; c = vec3(0.01); shRough = 0.4;
  } else if (id == 32) { // matte composite panels, 1.2 m, shadow gap
    vec2 f = abs(fract(uv / vec2(1.2, 0.9)) - 0.5) * vec2(1.2, 0.9); float e = min(0.6 - f.x, 0.45 - f.y), gap = smoothstep(0.004 + px, 0.001, e); c *= (0.92 + 0.12 * shNoise(uv * 240.0) * smoothstep(0.004, 0.001, px) + 0.08 * shFbm(uv * 1.3)) * (1.0 - 0.75 * gap); shH -= 0.002 * gap * smoothstep(0.02, 0.005, px); shRough += 0.1 * (shFbm(uv * 2.0) - 0.5);
  } else if (id == 33) { // carpet tiles 0.5 m, pile turned a quarter each time
    vec2 g = uv / 0.5, i = floor(g), f = abs(fract(g) - 0.5) * 0.5; float t = mod(i.x + i.y, 2.0), line = shNoise((t > 0.5 ? uv.yx : uv) * vec2(18.0, 300.0)); c *= (0.92 + 0.12 * t) * (0.9 + 0.2 * mix(0.5, line, smoothstep(0.006, 0.0015, px))) * (1.0 - 0.3 * smoothstep(0.003 + px, 0.0, 0.25 - max(f.x, f.y))); shH += 0.0007 * line * smoothstep(0.005, 0.001, px);
  } else if (id == 34) { // brick setts laid herringbone, sand between
    vec2 p = uv / 0.105; float i = floor(p.x), j = floor(p.y), k = mod(i - j, 4.0), lx, ly; vec2 b; if (k < 2.0) { lx = p.x - (i - k); ly = fract(p.y); b = vec2(i - k, j); } else { float m = 3.0 - k; lx = p.y - (j - m); ly = fract(p.x); b = vec2(i, j - m + 0.5); }
    float e = min(min(ly, 1.0 - ly), min(lx, 2.0 - lx)) * 0.105, h = shHash(b), h2 = shHash(b + 13.0), gap = smoothstep(0.0055 + px * 0.8, 0.0025, e) * smoothstep(0.09, 0.03, px), n = shFbm(uv * 14.0);
    c *= (0.72 + 0.5 * h) * (0.78 + 0.42 * n) * (0.86 + 0.28 * shFbm(uv * 0.6)); c = mix(c, c * vec3(0.8, 0.98, 1.02), h2 * 0.6); c = mix(c, vec3(0.2, 0.155, 0.1), 0.8 * gap); shH += (0.004 * smoothstep(0.0, 0.012, e) + 0.0012 * n) * smoothstep(0.025, 0.006, px); shRough += 0.12 * (n - 0.5) + 0.2 * gap - 0.1 * h2;
  } else if (id == 35) { // striped awning canvas, stripes 0.16 m
    float w = clamp(px / 0.16, 0.01, 0.5), s = smoothstep(0.25 - w, 0.25 + w, abs(fract(uv.x / 0.32) - 0.5)); c = mix(vec3(0.72, 0.64, 0.49), c, s) * (0.88 + 0.2 * shFbm(uv * 3.0)); shH += 0.00008 * sin(uv.x * 1800.0) * smoothstep(0.0015, 0.0005, px);
  } else if (id == 36) { // bark
    float n = shFbm(vec2(uv.x * 26.0, uv.y * 5.0)), f = abs(shNoise(vec2(uv.x * 34.0 + 3.0 * n, uv.y * 6.0)) - 0.5) * 2.0; c *= (0.5 + 0.75 * f) * (0.7 + 0.6 * n); shH += 0.007 * f * smoothstep(0.02, 0.004, px);
  } else if (id == 37) { // chunky knit
    vec2 q = uv / vec2(0.018, 0.014); float k = smoothstep(0.006, 0.0015, px), v2 = abs(fract(q.x) - 0.5) * 2.0, w = 0.5 + 0.5 * sin(6.283 * (q.y + 0.8 * v2)); c *= mix(0.86, 0.66 + 0.4 * w, k) * (0.9 + 0.2 * shFbm(uv * 6.0)); shH += 0.002 * w * k;
  } else if (id == 38) { // basin water: slow rings from the middle, warm light broken up
    float r = length(uv), t = uShSky.z, a = sin(r * 62.0 - t * 5.0) * exp(-r * 3.2) + 0.6 * (shNoise(uv * 13.0 + vec2(t * 0.5, -t * 0.33)) - 0.5) + 0.35 * (shNoise(uv * 31.0 - vec2(t * 0.6, t * 0.45)) - 0.5); shH += 0.0032 * a; c *= 0.8 + 0.5 * smoothstep(0.2, 0.9, a); shGlow = c * 0.12 * smoothstep(0.35, 1.0, a);
  } else if (id == 40) { // a printed sheet that is a screen: it gives its own light
    float sc = 0.96 + 0.04 * sin(uv.y * 9000.0); shGlow = c * c * 0.4 + c * 1.1 * sc; c = vec3(0.006); shRough = 0.45;
  } else if (id >= 41 && id <= 44) { // live figures: uv 0..1 across, seed in whole numbers of u
    float t = uShSky.z, seed = floor(uv.x), x = fract(uv.x), y = uv.y; vec2 w = max(fwidth(vec2(uv.x, uv.y)), 1e-4); w.x = min(w.x, 0.03); vec3 base = c * 0.035;
    if (id == 41) { // scrolling trace on a grid
      float u = x * 3.0 + t * 0.05, v = 0.5 + 0.3 * (shNoise(vec2(u * 3.0, seed)) - 0.5) + 0.32 * (shNoise(vec2(u * 9.0, seed + 5.0)) - 0.5) + 0.1 * sin(u * 5.0 + seed);
      float g = max(smoothstep(w.x * 1.2, 0.0, abs(fract((x + t * 0.05 / 3.0) * 8.0) - 0.5) / 8.0), smoothstep(w.y * 1.2, 0.0, abs(fract(y * 4.0) - 0.5) / 4.0));
      shGlow = base + c * (0.12 * g + 1.15 * smoothstep(0.018 + w.y * 1.5, 0.006, abs(y - v)) + 0.2 * step(y, v) * (y / max(v, 0.05)) + 1.6 * smoothstep(0.05, 0.0, length(vec2((x - 0.985) * 2.0, y - v))));
    } else if (id == 42) { // bars that breathe
      float n = 18.0, i = floor(x * n), f = abs(fract(x * n) - 0.5), v = 0.25 + 0.6 * shNoise(vec2(i * 3.1 + seed * 17.0, t * 0.22 + i)); shGlow = base + c * step(f, 0.33) * (step(y, v) * (0.35 + 0.65 * y / v) + 0.9 * smoothstep(0.03, 0.0, abs(y - v)));
    } else if (id == 43) { // a line with trains on it: uv.x metres along, seed-free
      float u = uv.x * 0.9 - t * 0.055, k = fract(u), tr = smoothstep(0.1, 0.085, abs(k - 0.5)); shGlow = c * (0.55 + 2.6 * tr); 
    } else { // round sweep
      vec2 p = vec2(x, y) * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x), s = fract(a / 6.2832 + t * 0.09), ring = smoothstep(0.02 + w.y * 2.0, 0.0, abs(fract(r * 4.0) - 0.5) / 4.0) ; float in1 = step(r, 0.985);
      shGlow = base + in1 * c * (0.16 * ring + 0.5 * pow(s, 6.0) + 0.7 * smoothstep(0.012, 0.0, abs(r - 0.97))); for (int q = 0; q < 5; q++) { float fq = float(q) + seed * 7.0; vec2 b = (vec2(shHash(vec2(fq, 1.0)), shHash(vec2(fq, 2.0))) - 0.5) * 1.3; float ba = fract(atan(b.y, b.x) / 6.2832 + t * 0.09); shGlow += c * 2.0 * pow(ba, 3.0) * smoothstep(0.045, 0.02, length(p - b)); }
    }
    c = vec3(0.006); shRough = 0.4;
  }
  return c;
}`;

export const LODGE: RigMore = { key: '|lodge', lamps: 12, glsl: GLSL, uniforms: { uShSky: sky } };
