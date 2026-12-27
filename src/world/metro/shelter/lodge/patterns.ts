import * as THREE from 'three';
import { daylight, skyLight, skyWeights } from '../daylight/state';
import { DAY_PANEL, PANEL_GLSL } from '../daylight/panel';
import type { RigMore } from '../light';
import { TEX } from '../pbr';

/**
 * Surfaces of the Restored refuge (`?hall=grand`), on top of the shelter's own patterns (light.ts): oak, panelling, plaster, quilts, awnings,
 * the alpine view in the light-box windows and the moving parts of the war room's screens. Grain, weave, pile and trowel marks come from the shared
 * layers (pbr.ts); boards, blocks, panels and checks are set out here.
 */
export const MORE = {
  floor: 20, floorV: 21, herring: 22, bead: 23, panel: 24, panelPaint: 25, beadPaint: 26, plaster: 27, quilt: 28, gingham: 29, plaid: 30, view: 31,
  composite: 32, carpet: 33, setts: 34, awning: 35, bark: 36, knit: 37, water: 38, screen: 40, trace: 41, bars: 42, flow: 43, sweep: 44,
  quarry: 45, rock: 46, enamel: 47, chequer: 49, limewash: 50, felt: 51, flags: 52, glazed: 53,
} as const;

/** x golden hour, y night, z seconds. */
export const sky = { value: new THREE.Vector4() };
export function updateSky(dt: number): void { const d = skyWeights(); sky.value.set(d.golden, d.night, (sky.value.z + dt) % 3600, 0); }
export { skyLight };

const GLSL = /* glsl */ `
uniform vec4 uShSky;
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
  float near = smoothstep(0.02, 0.004, px), grime = 1.0 - smoothstep(0.12, 0.62, shAo), walked = smoothstep(0.5, 0.95, shAo) * smoothstep(0.34, 0.6, shG.r);
  if (id == 20 || id == 21) { // waxed oak boards 0.15 m wide, butted at random, along u (20) or v (21)
    vec2 q = id == 20 ? uv : uv.yx; float row = floor(q.y / 0.15), off = 2.2 * shHash(vec2(row, 7.0)), col = floor((q.x + off) / 2.2), h = shHash(vec2(row, col * 3.0 + 1.0)), h2 = shHash(vec2(row + 9.0, col));
    float fy = fract(q.y / 0.15) * 0.15, fx = fract((q.x + off) / 2.2) * 2.2, e = min(min(fy, 0.15 - fy), min(fx, 2.2 - fx)), gap = smoothstep(0.0011 + px * 0.7, 0.0, e) * smoothstep(0.075, 0.02, px);
    c = shWood(q, h, c, id == 21); vec2 s = near * vec2(0.34 * shEase(fx, 2.2, 0.004), 0.42 * shEase(fy, 0.15, 0.005) + 0.016 * (h - 0.5) + 0.02 * (0.5 - fy / 0.15) * h2); shSl += id == 20 ? s : s.yx;
    c *= (1.0 - 0.6 * gap) * (0.92 + 0.16 * shG.r) * (1.0 - 0.34 * grime); c *= 1.0 + 0.1 * walked; shRough += 0.35 * gap - 0.06 * walked + 0.2 * shG.g * walked + 0.2 * grime;
  } else if (id == 22) { // herringbone parquet, blocks 0.09 x 0.54: every one its own cut of oak, eased on four sides, set a hair out of true
    vec2 p = uv / 0.09; float i = floor(p.x), j = floor(p.y), k = mod(i - j, 12.0), lx, ly; vec2 b, g; bool side = k >= 6.0;
    if (!side) { lx = p.x - (i - k); ly = fract(p.y); b = vec2(i - k, j); g = uv; } else { float m = 11.0 - k; lx = p.y - (j - m); ly = fract(p.x); b = vec2(i, j - m + 0.5); g = uv.yx; }
    float fx = lx * 0.09, fy = ly * 0.09, e = min(min(fy, 0.09 - fy), min(fx, 0.54 - fx)), h = shHash(b), h2 = shHash(b + 31.0), gap = smoothstep(0.001 + px * 0.7, 0.0, e) * smoothstep(0.045, 0.012, px);
    c = shWood(g, h, c * (0.86 + 0.3 * h2), side); c = mix(c, c * vec3(0.62, 0.55, 0.5), 0.7 * step(0.9, h2)); vec2 s = near * vec2(0.4 * shEase(fx, 0.54, 0.0045) + 0.022 * (h - 0.5), 0.45 * shEase(fy, 0.09, 0.0045) + 0.03 * (h2 - 0.5)); shSl += side ? s.yx : s;
    c *= (1.0 - 0.6 * gap) * (0.92 + 0.16 * shG.r) * (1.0 - 0.36 * grime); c *= 1.0 + 0.1 * walked; shRough += 0.3 * gap + 0.1 * (h - 0.5) - 0.05 * walked + 0.22 * shG.g * walked + 0.2 * grime;
  } else if (id == 23 || id == 26) { // matchboard: upright boards 0.095 m with a bead between; oak (23) or painted (26)
    float b = floor(uv.x / 0.095), x = fract(uv.x / 0.095) * 0.095, e = min(x, 0.095 - x), h = shHash(vec2(b, 5.0)), k = smoothstep(0.03, 0.008, px);
    if (id == 23) c = shWood(uv.yx, h, c, true); else { float t = shLay(${TEX.paint}, uv.yx + vec2(h * 3.0, 0.0), 1.0, 1.3, 0.5, true); c *= t * (0.92 + 0.14 * h) * (0.9 + 0.2 * shG.r); }
    float bead = x - 0.0105; shSl.x += k * (0.9 * shEase(x, 0.095, 0.0028) + (bead > -0.0075 && bead < 0.0075 ? -0.85 * bead / 0.0075 : 0.0) + 0.02 * (h - 0.5)); float line = max(smoothstep(0.0022 + px * 0.6, 0.0, e), 0.8 * smoothstep(0.002 + px * 0.6, 0.0, abs(x - 0.0185)));
    c *= (1.0 - 0.62 * line * k) * (1.0 - 0.3 * smoothstep(0.35, 0.0, uv.y) * (0.6 + 0.8 * shG.b)) * (1.0 - 0.28 * grime); shRough += 0.12 * shG.g + 0.1 * grime;
  } else if (id == 24 || id == 25) { // framed panelling 1.2 m high, 0.66 m to the panel, raised and fielded; oak (24) or painted (25)
    float i = floor(uv.x / 0.66), fx = (fract(uv.x / 0.66) - 0.5) * 0.66, x = abs(fx), yy = uv.y - 0.655, d = max(x - 0.245, abs(yy) - 0.4), k = smoothstep(0.03, 0.008, px), panel = step(d, 0.0), stile = step(0.245, x); vec2 to = x - 0.245 > abs(yy) - 0.4 ? vec2(sign(fx), 0.0) : vec2(0.0, sign(yy));
    float h = shHash(vec2(i * 2.0 + (panel > 0.5 ? floor(fract(uv.x / 0.66) * 4.0) * 0.37 : stile > 0.5 ? 0.6 + step(0.0, fx) : 0.2 + step(0.655, uv.y)), 9.0)); bool up = panel + stile > 0.5;
    if (id == 24) c = shWood(up ? uv.yx : uv, h, c, up); else { float t = up ? shLay(${TEX.paint}, uv.yx, 1.0, 1.3, 0.5, true) : shLay(${TEX.paint}, uv, 1.0, 1.3, 0.5, false); c *= t * (0.92 + 0.12 * shG.r); }
    float ovolo = smoothstep(-0.026, -0.018, d) * smoothstep(0.002, -0.004, d), field = smoothstep(-0.1, -0.094, d) * smoothstep(-0.052, -0.058, d); shSl += to * k * (0.95 * ovolo * (0.4 + 0.6 * sin((d + 0.026) * 180.0)) - 0.3 * field); // falls to the moulding, rises again to the field
    float edge = max(smoothstep(0.0025 + px, 0.0, abs(d + 0.001)), 0.7 * smoothstep(0.002 + px, 0.0, abs(d + 0.027))), joint = (1.0 - panel) * step(abs(yy), 0.6) * smoothstep(0.0011 + px * 0.7, 0.0, abs(x - 0.245)) * step(0.4, abs(yy));
    c *= (1.0 - 0.6 * edge * k) * (1.0 - 0.45 * joint * k) * (1.0 - 0.34 * panel * smoothstep(-0.075, 0.0, d) * smoothstep(0.5, 1.05, uv.y)) * (1.0 - 0.26 * smoothstep(0.3, 0.0, uv.y) * (0.6 + 0.8 * shG.b)) * (1.0 - 0.28 * grime);
    float rub = smoothstep(0.012, 0.0, abs(d - 0.004)) * smoothstep(0.42, 0.64, shG.b); c = mix(c, c * 1.4 + 0.008, 0.35 * rub * k); shRough += 0.12 * shG.g + 0.1 * grime;
  } else if (id == 27) { // lime plaster laid on by hand
    float t = shLay(${TEX.plaster}, uv, 1.0, 1.0, 0.35, false); vec4 m = shTex(${TEX.grunge}, uv * 0.33 + 0.17); c *= t * (0.84 + 0.32 * m.r); c = mix(c, c * vec3(1.02, 0.94, 0.82), smoothstep(0.42, 0.62, m.b)); c *= 1.0 - 0.26 * grime * vec3(0.8, 0.95, 1.1);
  } else if (id == 28) { // patchwork: pinwheels and plain squares, quilted in a diamond; c turns the bag of scraps
    vec2 g = uv / 0.155, i = floor(g), f = fract(g); float seed = c.r * 37.0 + c.b * 91.0, k = smoothstep(0.02, 0.004, px);
    bool wheel = mod(i.x + i.y, 2.0) < 0.5; float tri = wheel ? step(f.x, mod(i.x, 2.0) < 0.5 ? f.y : 1.0 - f.y) : 0.0, pick = fract(shHash(i + seed) + 0.37 * tri) * 6.0;
    vec3 a = pick < 1.0 ? vec3(0.42, 0.105, 0.04) : pick < 2.0 ? vec3(0.055, 0.15, 0.085) : pick < 3.0 ? vec3(0.62, 0.52, 0.36) : pick < 4.0 ? vec3(0.5, 0.27, 0.07) : pick < 5.0 ? vec3(0.12, 0.2, 0.25) : vec3(0.7, 0.62, 0.47);
    vec2 dg = fract(uv * 62.0) - 0.5; float print_ = shHash(i + seed + 9.0); a *= 1.0 + (pick < 3.5 ? 0.7 : -0.28) * smoothstep(0.004, 0.0015, px) * (print_ > 0.62 ? smoothstep(0.26, 0.16, length(dg)) : print_ > 0.34 ? smoothstep(0.3, 0.2, abs(dg.x)) * 0.7 : 0.0);
    vec2 to = min(f, 1.0 - f) * 0.155, sg = vec2(f.x < 0.5 ? 1.0 : -1.0, f.y < 0.5 ? 1.0 : -1.0); float e = min(to.x, to.y); vec2 fall = to.x < to.y ? vec2(sg.x, 0.0) : vec2(0.0, sg.y); // seams, and the wadding puffing up beside them
    float dd = mod(i.x, 2.0) < 0.5 ? f.x - f.y : f.x + f.y - 1.0; if (wheel && abs(dd) * 0.11 < e) { e = abs(dd) * 0.11; fall = 0.707 * sign(dd) * vec2(1.0, mod(i.x, 2.0) < 0.5 ? -1.0 : 1.0); }
    vec2 st = vec2(uv.x + uv.y, uv.x - uv.y) / 0.11, sf = abs(fract(st) - 0.5); float quilt = min(0.5 - sf.x, 0.5 - sf.y) * 0.078, run = 0.5 - sf.x < 0.5 - sf.y ? st.y : st.x, stitch = smoothstep(0.0011 + px * 0.6, 0.0003, quilt) * step(0.4, fract(run * 22.0));
    shSl += k * (fall * 0.55 * smoothstep(0.022, 0.0, e) + 0.3 * smoothstep(0.02, 0.0, quilt) * (0.5 - sf.x < 0.5 - sf.y ? vec2(1.0, 1.0) * sign(0.5 - fract(st.x)) : vec2(1.0, -1.0) * sign(0.5 - fract(st.y)))); float t = shLay(${TEX.linen}, uv, 1.0, 0.7, 0.1, false);
    c = a * t * (0.6 + 0.42 * smoothstep(0.0, 0.016, e)) * (0.82 + 0.2 * smoothstep(0.0, 0.012, quilt)) * (0.9 + 0.2 * shG.r) * (1.0 - 0.2 * grime); c = mix(c, vec3(0.62, 0.56, 0.44), 0.7 * stitch * k);
  } else if (id == 29) { // gingham, 25 mm checks on cream
    vec2 q = uv / 0.05; float w = clamp(px / 0.05, 0.02, 1.0); vec2 b = smoothstep(vec2(0.5 - w), vec2(0.5 + w), abs(fract(q) - 0.5) * 2.0); float k = 0.5 * (mix(b.x, 0.5, smoothstep(0.4, 1.0, w)) + mix(b.y, 0.5, smoothstep(0.4, 1.0, w)));
    c = mix(vec3(0.6, 0.53, 0.41), c, 0.04 + 0.92 * k) * shLay(${TEX.linen}, uv, 1.0, 0.8, 0.15, false) * (0.9 + 0.2 * shG.r) * (1.0 - 0.18 * grime);
  } else if (id == 30) { // woven plaid throw: the stripes cross thread over thread
    vec2 q = abs(fract(uv / 0.21) - 0.5); float far = smoothstep(0.06, 0.02, px), tw = mix(0.5, step(0.5, fract((uv.x + uv.y) * 190.0)), smoothstep(0.0024, 0.0008, px)); vec2 dark = smoothstep(0.17, 0.165 - px, q), thin = smoothstep(0.012 + px * 2.0, 0.008, abs(q - 0.32)), th2 = smoothstep(0.01 + px * 2.0, 0.006, abs(q - 0.05));
    c *= 1.0 - 0.8 * far * (dark.x * tw + dark.y * (1.0 - tw)) * 0.75; c = mix(c, vec3(0.62, 0.52, 0.34), 0.8 * far * max(thin.x * tw, thin.y * (1.0 - tw))); c = mix(c, vec3(0.36, 0.08, 0.03), 0.8 * far * max(th2.x * tw, th2.y * (1.0 - tw)));
    c *= shLay(${TEX.wool}, uv, 0.9, 1.3, 0.1, false) * (0.9 + 0.2 * shG.r) * (1.0 - 0.2 * grime); c += c * 0.6 * pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.0);
  } else if (id == 31) { // light-box window
    vec3 fx = dFdx(vShPos), fy = dFdy(vShPos), v = normalize(vShPos - cameraPosition), nn = normalize(cross(fx, fy)); if (dot(nn, v) < 0.0) nn = -nn; // nn: into the wall
    float into = max(0.22, dot(v, nn)); vec2 side = vec2(dot(v, normalize(cross(nn, vec3(0.0, 1.0, 0.0)))), v.y) / into;
    shGlow = shMeadow(uv, clamp(side, -2.6, 2.6) * 0.42); shGlow *= 0.74 + 0.36 * uShSky.y; c = vec3(0.01); shRough = 0.4;
  } else if (id == 32) { // matte composite panels, 1.2 m, shadow gap
    vec2 g = fract(uv / vec2(1.2, 0.9)) * vec2(1.2, 0.9), f = min(g, vec2(1.2, 0.9) - g); float e = min(f.x, f.y), gap = smoothstep(0.004 + px, 0.001, e); shSl += near * 0.5 * vec2(shEase(g.x, 1.2, 0.006), shEase(g.y, 0.9, 0.006)); c *= shLay(${TEX.glaze}, uv, 1.0, 1.4, 0.3, false) * (0.9 + 0.2 * shG.r) * (1.0 - 0.78 * gap) * (1.0 - 0.3 * grime); shRough += 0.16 * shG.g + 0.1 * (shG.b - 0.5);
  } else if (id == 33) { // carpet tiles 0.5 m, pile turned a quarter each time
    vec2 g = uv / 0.5, i = floor(g), f = abs(fract(g) - 0.5) * 0.5; float t = mod(i.x + i.y, 2.0); c *= mix(1.0, shLay(${TEX.pile}, t > 0.5 ? uv.yx : uv, 1.5, 0.9, 0.0, t > 0.5), 0.85) * (0.9 + 0.16 * t) * (0.86 + 0.28 * shG.r) * (1.0 - 0.4 * smoothstep(0.003 + px, 0.0, 0.25 - max(f.x, f.y))) * (1.0 - 0.3 * grime);
  } else if (id == 34) { // brick setts laid herringbone, sand between, crowns worn round
    vec2 p = uv / 0.105; float i = floor(p.x), j = floor(p.y), k = mod(i - j, 4.0), lx, ly; vec2 b; bool side = k >= 2.0; if (!side) { lx = p.x - (i - k); ly = fract(p.y); b = vec2(i - k, j); } else { float m = 3.0 - k; lx = p.y - (j - m); ly = fract(p.x); b = vec2(i, j - m + 0.5); }
    float fx = lx * 0.105, fy = ly * 0.105, e = min(min(fy, 0.105 - fy), min(fx, 0.21 - fx)) + 0.003 * (shG.b - 0.5), h = shHash(b), h2 = shHash(b + 13.0), gap = smoothstep(0.0055 + px * 0.8, 0.0025, e) * smoothstep(0.09, 0.03, px), t = shLay(${TEX.clay}, uv + b * vec2(0.13, 0.29), 1.0, 1.1, 0.3, false);
    c *= (0.7 + 0.55 * h) * t * (0.84 + 0.32 * shG.r); c = mix(c, c * vec3(0.8, 0.98, 1.02), h2 * 0.6); c = mix(c, c * vec3(0.5, 0.47, 0.5), step(0.92, h2)); c = mix(c, vec3(0.2, 0.155, 0.1) * (0.6 + 0.8 * shG.a), 0.85 * gap);
    vec2 s = smoothstep(0.03, 0.006, px) * vec2(0.62 * shEase(fx, 0.21, 0.013) + 0.05 * (h - 0.5), 0.62 * shEase(fy, 0.105, 0.013) + 0.06 * (h2 - 0.5)); shSl += side ? s.yx : s; shH -= 0.0015 * gap * near; c *= (1.0 - 0.36 * grime) * (1.0 + 0.1 * walked); shRough += 0.2 * gap - 0.12 * h2 - 0.16 * walked * (1.0 - gap);
  } else if (id == 35) { // striped awning canvas, stripes 0.16 m
    float w = clamp(px / 0.16, 0.01, 0.5), s = smoothstep(0.25 - w, 0.25 + w, abs(fract(uv.x / 0.32) - 0.5)); c = mix(vec3(0.72, 0.64, 0.49), c, s) * shLay(${TEX.linen}, uv, 0.7, 0.9, 0.1, false) * (0.8 + 0.3 * shG.r) * (1.0 - 0.2 * grime);
  } else if (id == 36) { // bark
    float t = shLay(${TEX.bark}, uv.yx, 1.0, 1.0, 0.2, true); c *= t * (0.75 + 0.5 * shG.r); c = mix(c, vec3(0.1, 0.14, 0.04), 0.3 * smoothstep(0.5, 0.7, shG.b));
  } else if (id == 37) { // chunky knit
    c *= shLay(${TEX.knit}, uv, 1.0, 0.8, 0.1, false) * (0.9 + 0.2 * shG.r) * (1.0 - 0.2 * grime);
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

/** What the districts are made of (lodge/finish.ts): quarry tile, worked rock, riveted enamel, power-station chequer, limewash, felt, flagstones, glazed brick. 48 is the ceiling panel. */
const DISTRICT = /* glsl */ `
vec3 shDistrict(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5), near = smoothstep(0.02, 0.004, px), grime = 1.0 - smoothstep(0.12, 0.62, shAo); shG = shTex(${TEX.grunge}, uv); float walked = smoothstep(0.5, 0.95, shAo) * smoothstep(0.34, 0.6, shG.r);
  if (id == 45) { // red quarry tile 0.2 m, waxed: every one fired a little differently, dark ones from the back of the kiln
    vec2 g = uv / 0.2, i = floor(g), f = fract(g) * 0.2, e = min(f, 0.2 - f); float h = shHash(i), h2 = shHash(i + 11.0), j = smoothstep(0.0042 + px, 0.0018, min(e.x, e.y)) * smoothstep(0.09, 0.03, px);
    c *= shLay(${TEX.clay}, uv + i * vec2(0.31, 0.17), 1.0, 0.7, 0.3, false) * (0.76 + 0.46 * h) * (0.84 + 0.3 * shG.r); c = mix(c, c * vec3(0.66, 0.6, 0.62), step(0.87, h2)); c = mix(c, c * vec3(1.18, 1.12, 0.95), step(h2, 0.14)); c = mix(c, vec3(0.3, 0.24, 0.17) * (0.55 + 0.8 * shG.b), 0.82 * j);
    shSl += near * (0.42 * vec2(shEase(f.x, 0.2, 0.008), shEase(f.y, 0.2, 0.008)) + 0.035 * (vec2(h, h2) - 0.5)); c *= (1.0 - 0.36 * grime) * (1.0 + 0.12 * walked); shRough += 0.36 * j - 0.16 * walked * (1.0 - j) + 0.18 * shG.g + 0.2 * grime;
  } else if (id == 46) { // limestone left as the pick left it, damp in the hollows, moss where the water comes
    vec2 q = mat2(0.86, 0.51, -0.51, 0.86) * uv; float s = 0.0; for (int k = 0; k < 2; k++) { float m = k == 0 ? 1.0 : 1.9; vec2 g = q * vec2(8.0, 30.0) * m + 0.6 * shNoise(q * 5.0 + float(k) * 7.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 i = floor(g), t = fract(g) - vec2(0.5, 0.5 + 0.3 * (shHash(i) - 0.5)); float w = smoothstep(0.5, 0.1, abs(t.x)) * smoothstep(0.34, 0.0, abs(t.y)) * step(0.28, shHash(i + 4.0)); s = max(s, w * (k == 0 ? 1.0 : 0.6)); }
    float n = shFbm(uv * 1.3), n2 = shFbm(uv * 0.42 + 11.0), t = shLay(${TEX.stone}, uv, 0.7, 2.6, 0.6, false), bed = shNoise(vec2(uv.x * 0.35, uv.y * 3.2 + 1.6 * n2)); shH -= 0.006 * s * smoothstep(0.012, 0.003, px); c *= t * (0.62 + 0.66 * n) * (0.88 + 0.24 * shG.r) * (0.86 + 0.28 * bed); c = mix(c, c * vec3(1.18, 0.98, 0.74), smoothstep(0.42, 0.68, n2)); c *= 1.0 + 0.24 * (s - 0.35) * smoothstep(0.03, 0.006, px);
    float moss = smoothstep(0.5, 0.86, shFbm(uv * vec2(1.7, 0.9) + 3.0) + 0.5 * (shG.b - 0.5) + 0.2 * grime + 0.1 * (0.5 - bed)); c = mix(c, vec3(0.13, 0.155, 0.05) * (0.5 + 1.0 * shG.a) * (0.7 + 0.6 * n), 0.6 * moss); c *= 1.0 - 0.36 * grime; shRough += 0.1 * (shG.b - 0.5) - 0.22 * smoothstep(0.56, 0.7, bed) * (1.0 - moss);
  } else if (id == 47) { // enamelled steel sheets 0.8 x 0.7 m under riveted straps; the enamel has gone at some of the rivets
    vec2 z = vec2(0.8, 0.7), g = uv / z, i = floor(g), f = fract(g) * z, e = min(f, z - f); bool up = e.x < e.y; float d = min(e.x, e.y), a = up ? f.y : f.x, side = up ? sign(f.x - 0.4) : sign(f.y - 0.35), h = shHash(i);
    vec2 q = vec2(d - 0.019, (fract(a / 0.1) - 0.5) * 0.1); float r = length(q), stud = smoothstep(0.0095 + px, 0.0085, r), strap = smoothstep(0.038 + px * 0.5, 0.036, d); vec2 dome = -q / max(r, 1e-4) * smoothstep(0.003, 0.008, r) * step(r, 0.0098); dome.x *= -side; vec2 lip = vec2(side * -0.7 * smoothstep(0.004, 0.0, abs(d - 0.037)), 0.0);
    float t = shLay(${TEX.paint}, up ? uv.yx : uv, 1.0, 1.1, 0.4, up); c *= t * (0.86 + 0.26 * shG.r) * (0.94 + 0.12 * h) * (1.0 - 0.14 * strap); vec2 s = near * (1.1 * dome + lip); shSl += up ? s : s.yx; c *= 1.0 - 0.5 * near * smoothstep(0.004 + px, 0.0, abs(d - 0.04)) - 0.3 * near * smoothstep(0.003, 0.0, abs(r - 0.0105));
    float chip = smoothstep(0.03, 0.006, r) * step(0.8, shHash(i * 7.0 + floor(a / 0.1) + (up ? 0.0 : 50.0))) * smoothstep(0.45, 0.6, shG.b); c = mix(c, vec3(0.1, 0.045, 0.022), 0.8 * chip); shRough += 0.4 * chip + 0.12 * shG.g + 0.1 * grime; c = mix(c, c * 1.35 + 0.01, 0.4 * stud * near); c *= (1.0 - 0.3 * grime) * (1.0 - 0.2 * smoothstep(0.3, 0.0, uv.y) * (0.5 + shG.b));
  } else if (id == 49) { // power-station floor: chequered tile 0.3 m, cream and the surface's own colour, a dull path walked through the wax
    vec2 g = uv / 0.3, i = floor(g), f = fract(g) * 0.3, e = min(f, 0.3 - f); float h = shHash(i), h2 = shHash(i + 17.0), k = mod(i.x + i.y, 2.0), far = smoothstep(0.3, 0.12, px), j = smoothstep(0.0022 + px, 0.0006, min(e.x, e.y)) * smoothstep(0.05, 0.016, px);
    vec3 pale = vec3(0.52, 0.47, 0.37); c = mix(mix(c, pale, 0.5), k > 0.5 ? c : pale, far); c *= shLay(${TEX.stone}, uv + i * 0.41, 1.0, 0.45, 0.4, false) * (0.86 + 0.22 * h) * (0.8 + 0.36 * shG.r); c *= 1.0 - 0.6 * j; float corner = step(0.93, h2) * smoothstep(0.09, 0.07, length(f - 0.3 * step(0.5, h)) + 0.03 * shG.b); c = mix(c, vec3(0.2, 0.17, 0.13), 0.6 * corner);
    shSl += near * (0.25 * vec2(shEase(f.x, 0.3, 0.004), shEase(f.y, 0.3, 0.004)) + 0.014 * (vec2(h, h2) - 0.5)); shRough += 0.3 * j + 0.24 * (shG.r - 0.5) + 0.25 * shG.g + 0.14 * grime + 0.3 * corner; c *= 1.0 - 0.36 * grime;
  } else if (id == 50) { // limewash over lime plaster: thin coats crossed with a wide brush, chalky where they dried last, deeper where they pooled
    vec4 m = shTex(${TEX.grunge}, uv * 0.21 + 0.3), m2 = shTex(${TEX.grunge}, uv * 0.8 + 0.6); float t = shLay(${TEX.plaster}, uv, 1.0, 1.15, 0.35, false); vec2 b = mat2(0.82, 0.57, -0.57, 0.82) * uv; float k = smoothstep(0.03, 0.008, px), st = mix(0.5, 0.5 * shNoise(b * vec2(2.2, 30.0)) + 0.5 * shNoise(b.yx * vec2(2.6, 36.0) + 9.0), k);
    c *= t * (0.86 + 0.24 * m.r) * (0.955 + 0.09 * st); c = mix(c, c * vec3(1.1, 0.95, 0.72), 0.55 * smoothstep(0.4, 0.66, m.b) * smoothstep(1.0, 1.5, c.r / max(c.b, 0.01))); c = mix(c, vec3(dot(c, vec3(0.35, 0.45, 0.2))) * vec3(1.42, 1.24, 0.98), 0.26 * smoothstep(0.56, 0.74, m2.r) * (0.7 + 0.6 * st)); c *= 1.0 - 0.3 * grime * vec3(0.75, 0.95, 1.15); shRough += 0.05 * (m2.r - 0.5);
  } else if (id == 51) { // boiled wool over wadding, sewn into upright channels 0.15 m wide
    float f = fract(uv.x / 0.15), s = min(f, 1.0 - f) * 0.15, k = smoothstep(0.03, 0.006, px), h = shHash(vec2(floor(uv.x / 0.15), 3.0)); shSl.x += k * 0.85 * (f < 0.5 ? 1.0 : -1.0) * smoothstep(0.075, 0.0, s) * (0.35 + 0.65 * smoothstep(0.05, 0.0, s)); float t = shLay(${TEX.wool}, uv, 1.0, 1.3, 0.2, false);
    c *= t * (0.94 + 0.1 * h) * (0.88 + 0.24 * shG.r) * (0.5 + 0.5 * smoothstep(0.0, 0.022, s)) * (1.0 - 0.2 * grime); c += c * 0.7 * pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.0); shSl.y += 0.05 * k * (shNoise(uv * vec2(30.0, 9.0)) - 0.5) * smoothstep(0.03, 0.0, s);
  } else if (id == 52) { // flagstones 0.62 x 0.42 in running bond, worn hollow, thyme and moss in the joints
    vec2 z = vec2(0.62, 0.42), g = uv / z; float row = floor(g.y); g.x += 0.5 * mod(row, 2.0) + 0.22 * (shHash(vec2(row, 2.0)) - 0.5); vec2 i = floor(g), f = fract(g) * z, e = min(f, z - f) - 0.006 * shNoise(uv * 14.0); float h = shHash(i), h2 = shHash(i + 5.0), j = smoothstep(0.014 + px, 0.006, min(e.x, e.y));
    c *= shLay(${TEX.stone}, uv + i * 0.37, 1.0, 1.3, 0.5, false) * (0.7 + 0.52 * h) * (0.8 + 0.4 * shG.r); c = mix(c, c * vec3(1.12, 0.94, 0.78), h2); float moss = clamp(j + 0.55 * smoothstep(0.05, 0.0, min(e.x, e.y)) * smoothstep(0.5, 0.66, shG.b) + 0.35 * grime * smoothstep(0.45, 0.6, shG.r), 0.0, 1.0); c = mix(c, vec3(0.07, 0.115, 0.026) * (0.4 + 1.2 * shG.a), 0.85 * moss);
    shSl += near * (0.6 * vec2(shEase(f.x, z.x, 0.014), shEase(f.y, z.y, 0.014)) + 0.03 * (vec2(h, h2) - 0.5)); shRough += 0.25 * moss - 0.18 * walked * (1.0 - moss) + 0.1 * (h - 0.5); c *= 1.0 - 0.3 * grime;
  } else { // 53: pale glazed brick, half bond, laid with thin joints; the glaze pools and crazes
    vec2 z = vec2(0.225, 0.075), g = uv / z; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 i = floor(g), f = fract(g) * z, e = min(f, z - f); float h = shHash(i), h2 = shHash(i + 9.0), far = smoothstep(0.05, 0.02, px), j = smoothstep(0.0032 + px, 0.0012, min(e.x, e.y)) * far;
    c *= shLay(${TEX.glaze}, uv + i * 0.21, 1.0, 1.2, 0.4, false) * (0.86 + 0.2 * h) * (0.9 + 0.18 * shG.r); c = mix(c, c * vec3(0.86, 0.8, 0.66), step(0.9, h2)); c = mix(c, vec3(0.24, 0.21, 0.16) * (0.6 + 0.8 * shG.b), 0.7 * j); shSl += near * (0.5 * vec2(shEase(f.x, z.x, 0.006), shEase(f.y, z.y, 0.006)) + 0.04 * (vec2(h, h2) - 0.5)); shRough += 0.5 * j + 0.12 * shG.g; c *= 1.0 - 0.32 * grime;
  }
  return c;
}`;

/** The patterns without the ceiling panels of the indoor day: the dorm tower builds on these. */
export const LODGE_BASE = GLSL;
export const LODGE: RigMore = {
  key: '|lodge', lamps: 12, uniforms: { uShSky: sky }, day: daylight.uniform,
  glsl: `${GLSL.replace('vec3 shMore(', 'vec3 shMoreHome(')}\n${PANEL_GLSL}${DISTRICT}
vec3 shMore(int id, vec2 uv, vec3 c) { return id == ${DAY_PANEL} ? shDayPanel(uv, c) : id >= 45 && id < 60 ? shDistrict(id, uv, c) : shMoreHome(id, uv, c); }`,
};
