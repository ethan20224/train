import * as THREE from 'three';

/**
 * The shelter's material library: one 1K texture array drawn on the graphics card, once, and shared by every surface of every room. A layer holds
 * tone (relative to the surface's own colour, cavities already darkened), the slope of the surface in both directions and roughness, so a material
 * costs one look-up. What repeats at a regular pitch (planks, parquet blocks, bricks, board marks) is not in the layers: the shader sets it out
 * exactly (light.ts, lodge/patterns.ts) and gives every piece its own part of a layer, so no floor shows a tile.
 */
export const TEX = { oak: 0, plaster: 1, concrete: 2, paint: 3, metal: 4, linen: 5, wool: 6, pile: 7, leather: 8, stone: 9, clay: 10, knit: 11, grit: 12, grunge: 13, bark: 14, glaze: 15 } as const;
type Layer = keyof typeof TEX;
/** Metres one repeat of a layer covers, along u and v. Wood, metal and paint run along u. */
export const SPAN: Readonly<Record<Layer, readonly [number, number]>> = {
  oak: [1.6, 0.4], plaster: [1.7, 1.7], concrete: [1.5, 1.5], paint: [1.1, 1.1], metal: [0.6, 0.6], linen: [0.07, 0.07], wool: [0.11, 0.11], pile: [0.24, 0.24],
  leather: [0.26, 0.26], stone: [1.3, 1.3], clay: [0.45, 0.45], knit: [0.16, 0.16], grit: [0.3, 0.3], grunge: [2.9, 2.9], bark: [0.7, 0.7], glaze: [0.5, 0.5],
};
const SIZE = 1024, COUNT = Object.keys(TEX).length;

const NOISE = /* glsl */ `
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ph(vec2 i, vec2 per, float s) { return h1(mod(i, per) + s * 17.31); }
float pn(vec2 p, vec2 per, float s) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(ph(i, per, s), ph(i + vec2(1.0, 0.0), per, s), f.x), mix(ph(i + vec2(0.0, 1.0), per, s), ph(i + vec2(1.0, 1.0), per, s), f.x), f.y); }
float pf(vec2 uv, vec2 f, float s) { float a = 0.5, v = 0.0; for (int k = 0; k < 5; k++) { v += a * pn(uv * f, f, s + float(k)); f *= 2.0; a *= 0.5; } return v / 0.96875; }
/** Nearest and second nearest feature point, and the cell's number. */
vec3 pw(vec2 p, vec2 per, float s) { vec2 i = floor(p), f = fract(p); vec3 o = vec3(9.0, 9.0, 0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), c = i + g; vec2 q = g + 0.1 + 0.8 * vec2(ph(c, per, s), ph(c, per, s + 3.0)) - f; float d = length(q); if (d < o.x) { o.y = o.x; o.x = d; o.z = ph(c, per, s + 5.0); } else if (d < o.y) o.y = d; }
  return o; }
float ridge(float n) { return 1.0 - abs(2.0 * n - 1.0); }`;

/** First pass: r tone, g height in millimetres, b roughness (0.5 = the surface's own), a unused. The grunge layer keeps four plain masks. */
const DRAW = /* glsl */ `precision highp float; uniform int uLayer; varying vec2 vUv; ${NOISE}
/** Interlaced threads: returns height of the upper thread, and which one it is in y. */
vec2 weave(vec2 p, float over, float shift, vec2 per, float s) {
  vec2 i = floor(p), f = fract(p) - 0.5; float k = mod(i.x + i.y * shift, over + 1.0); bool warp = k < over; float a = warp ? f.x : f.y, b = warp ? (k + f.y + 0.5) / over - 0.5 : f.x;
  float round_ = sqrt(max(0.0, 1.0 - a * a * 4.4)), arch = 0.62 + 0.38 * cos(b * 3.1416); return vec2(round_ * arch * (0.88 + 0.24 * ph(warp ? vec2(i.x, 1.0) : vec2(3.0, i.y), per, s)), warp ? 1.0 : 0.0); }
void main() {
  vec2 uv = vUv; float t = 1.0, h = 0.0, r = 0.5, a = 1.0;
  if (uLayer == 0) { // quarter-sawn oak: straight close rings, open pores in the early wood, silver ray fleck across them
    float wander = pf(uv, vec2(2.0, 3.0), 1.0) - 0.5, y = uv.y + 0.05 * wander, slow = pf(uv, vec2(3.0, 9.0), 7.0);
    float ring = pn(vec2(uv.x * 3.0, y * 64.0), vec2(3.0, 64.0), 2.0), fine = pn(vec2(uv.x * 5.0, y * 190.0), vec2(5.0, 190.0), 3.0), line = 0.6 * ring + 0.4 * fine;
    float pore = smoothstep(0.66, 0.9, pn(vec2(uv.x * 74.0 + 9.0 * ring, y * 380.0), vec2(74.0, 380.0), 4.0)) * smoothstep(0.62, 0.3, line);
    vec3 ray = pw(vec2(uv.x * 34.0 + 3.0 * pn(uv * vec2(6.0, 30.0), vec2(6.0, 30.0), 9.0), uv.y * 22.0 + 1.3 * pn(uv * vec2(40.0, 5.0), vec2(40.0, 5.0), 10.0)), vec2(34.0, 22.0), 5.0); float fleck = smoothstep(0.34, 0.12, ray.x) * step(0.45, ray.z) * smoothstep(0.44, 0.6, pf(uv, vec2(5.0, 6.0), 6.0)) * (0.5 + 0.5 * pn(uv * vec2(260.0, 60.0), vec2(260.0, 60.0), 11.0));
    t = 0.74 + 0.36 * line + 0.24 * (slow - 0.5) + 0.05 * pn(uv * vec2(24.0, 420.0), vec2(24.0, 420.0), 8.0); t *= 1.0 - 0.5 * pore; t += 0.17 * fleck; h = -0.09 * pore + 0.028 * line + 0.012 * fleck; r = 0.5 + 0.22 * pore - 0.12 * fleck + 0.14 * (slow - 0.5);
  } else if (uLayer == 1) { // lime plaster: overlapping sweeps of the trowel, ridges where its edge lifted, sand
    float n = pf(uv, vec2(3.0), 1.0), m = pf(uv, vec2(11.0), 2.0); float sweep = 0.0, lift = 0.0;
    for (int k = 0; k < 3; k++) { float fk = float(k); vec3 c = pw(uv * 5.0 + 0.6 * vec2(m, n), vec2(5.0), 20.0 + fk); float arc = c.x * (26.0 + 5.0 * fk) + 5.0 * n; sweep += 0.33 * pn(vec2(arc, c.z * 40.0), vec2(4096.0), 3.0 + fk); lift = max(lift, smoothstep(0.05, 0.0, c.y - c.x) * smoothstep(0.35, 0.7, c.z)); }
    float sand = pn(uv * 330.0, vec2(330.0), 6.0), pit = smoothstep(0.1, 0.03, pw(uv * 46.0, vec2(46.0), 8.0).x) * step(0.8, pw(uv * 46.0, vec2(46.0), 8.0).z);
    t = 0.9 + 0.13 * n + 0.08 * (sweep - 0.5) + 0.04 * (sand - 0.5) - 0.2 * pit; h = 1.5 * n + 0.75 * m + 0.42 * sweep + 0.22 * lift + 0.05 * sand - 0.5 * pit; r = 0.5 + 0.2 * (sweep - 0.5) + 0.1 * (sand - 0.5);
  } else if (uLayer == 2) { // concrete skin: laitance clouds, sand, air holes of all sizes, a hair crack
    float n = pf(uv, vec2(3.0), 1.0), m = pf(uv, vec2(9.0), 2.0), sand = pn(uv * 300.0, vec2(300.0), 3.0), s2 = pn(uv * 130.0, vec2(130.0), 4.0);
    vec3 a1 = pw(uv * 24.0, vec2(24.0), 5.0), a2 = pw(uv * 70.0, vec2(70.0), 6.0); float hole = max(smoothstep(0.16 * a1.z, 0.16 * a1.z - 0.08, a1.x + 0.1 * (m - 0.5)) * step(0.74, a1.z), smoothstep(0.26, 0.14, a2.x) * step(0.8, a2.z) * smoothstep(0.4, 0.6, m));
    vec3 cr = pw(uv * 3.0 + 0.35 * (vec2(m, pf(uv, vec2(9.0), 12.0)) - 0.5), vec2(3.0), 7.0); float crack = smoothstep(0.012, 0.002, cr.y - cr.x) * smoothstep(0.5, 0.62, n);
    t = 0.6 + 0.52 * n + 0.28 * (m - 0.5) + 0.12 * (sand - 0.5) + 0.08 * (s2 - 0.5); t *= 1.0 - 0.55 * hole - 0.45 * crack; h = 0.5 * n + 0.45 * m + 0.16 * sand + 0.14 * s2 - 1.7 * hole - 0.6 * crack; r = 0.5 + 0.25 * (sand - 0.5) - 0.3 * (n - 0.5) + 0.2 * hole;
  } else if (uLayer == 3) { // paint laid on with a brush along u: bristle lines, laps, a few runs and nibs
    float n = pf(uv, vec2(3.0, 4.0), 1.0), b = pn(vec2(uv.x * 4.0, uv.y * 300.0 + 6.0 * n), vec2(4.0, 300.0), 2.0), b2 = pn(vec2(uv.x * 9.0, uv.y * 130.0 + 5.0 * n), vec2(9.0, 130.0), 3.0), peel = pf(uv, vec2(60.0), 4.0);
    vec3 nb = pw(uv * 40.0, vec2(40.0), 5.0); float nib = smoothstep(0.09, 0.0, nb.x) * step(0.93, nb.z); t = 0.93 + 0.12 * n + 0.05 * (b2 - 0.5) + 0.03 * (b - 0.5); h = 0.045 * b + 0.06 * b2 + 0.07 * peel + 0.14 * nib + 0.3 * n; r = 0.5 + 0.35 * (n - 0.5) + 0.18 * (b2 - 0.5);
  } else if (uLayer == 4) { // worked metal: grinding lines along u, stray scratches, tarnish that gathers, finger marks
    float n = pf(uv, vec2(3.0), 1.0), m = pf(uv, vec2(10.0), 2.0), g = pn(vec2(uv.x * 3.0, uv.y * 420.0), vec2(3.0, 420.0), 3.0), g2 = pn(vec2(uv.x * 7.0, uv.y * 170.0), vec2(7.0, 170.0), 4.0);
    float sc = 0.0; for (int k = 0; k < 4; k++) { float fk = float(k); vec2 d = k == 0 ? vec2(1.0, 3.0) : k == 1 ? vec2(2.0, -1.0) : k == 2 ? vec2(3.0, 1.0) : vec2(1.0, -4.0); float l = dot(uv, d) * 9.0 + 0.25 * m; sc = max(sc, smoothstep(0.012, 0.0, abs(fract(l) - 0.5)) * smoothstep(0.62, 0.75, pn(uv * 6.0, vec2(6.0), 30.0 + fk + mod(floor(l), 9.0)))); }
    vec3 f = pw(uv * 9.0, vec2(9.0), 6.0); float whorl = 0.5 + 0.5 * sin(f.x * 330.0 + 5.0 * m), print = smoothstep(0.2, 0.12, f.x) * step(0.72, f.z);
    float tarnish = smoothstep(0.42, 0.75, 0.6 * n + 0.4 * m); t = 1.05 - 0.3 * tarnish + 0.06 * (g - 0.5) + 0.05 * (g2 - 0.5) + 0.1 * sc; h = 0.012 * g + 0.012 * g2 - 0.02 * sc + 0.05 * n; r = 0.36 + 0.42 * tarnish + 0.2 * (g - 0.5) + 0.12 * (g2 - 0.5) + print * (0.1 + 0.12 * whorl) - 0.1 * sc;
  } else if (uLayer == 5) { // plain weave, 1.25 mm threads with slubs
    vec2 per = vec2(56.0), p = uv * per + 0.22 * vec2(pn(uv * 14.0, vec2(14.0), 1.0), pn(uv * 14.0, vec2(14.0), 2.0)); vec2 w = weave(p, 1.0, 1.0, per, 3.0); float fib = pn(uv * vec2(260.0, 260.0), vec2(260.0), 4.0), n = pf(uv, vec2(4.0), 5.0);
    float slub = pn(vec2(uv.x * 5.0, floor(p.y)), vec2(5.0, 56.0), 6.0); t = 0.62 + 0.4 * w.x + 0.12 * (fib - 0.5) + 0.1 * (n - 0.5) + 0.12 * (slub - 0.5); h = 0.42 * w.x + 0.05 * fib; r = 0.5 + 0.1 * (0.6 - w.x);
  } else if (uLayer == 6) { // woollen twill, brushed: diagonal ribs half hidden under nap
    vec2 per = vec2(60.0), p = uv * per + 0.35 * vec2(pf(uv, vec2(12.0), 1.0), pf(uv, vec2(12.0), 2.0)); vec2 w = weave(p, 2.0, 1.0, per, 3.0); float nap = pf(uv, vec2(48.0), 4.0), fib = ridge(pn(vec2(uv.x * 170.0 + 14.0 * nap, uv.y * 60.0), vec2(170.0, 60.0), 5.0)), n = pf(uv, vec2(3.0), 6.0), fleck = step(0.93, ph(floor(p), per, 9.0));
    t = 0.66 + 0.25 * w.x + 0.24 * (nap - 0.5) + 0.12 * (fib - 0.5) + 0.12 * (n - 0.5) + 0.2 * fleck; h = 0.3 * w.x + 0.5 * nap + 0.1 * fib; r = 0.5;
  } else if (uLayer == 7) { // cut pile: tufts leaning together, tracks where somebody walked
    vec2 per = vec2(64.0), lean = vec2(pn(uv * 7.0, vec2(7.0), 1.0), pn(uv * 7.0, vec2(7.0), 2.0)) - 0.5; vec3 c = pw(uv * per + 1.3 * lean, per, 3.0); float tip = 1.0 - smoothstep(0.05, 0.75, c.x), fib = pn(uv * 330.0 + 6.0 * lean, vec2(330.0), 4.0);
    t = 0.5 + 0.5 * tip + 0.22 * (c.z - 0.5) + 0.22 * (fib - 0.5) + 0.35 * lean.x; h = 1.5 * tip + 0.5 * c.z + 0.35 * fib; r = 0.5;
  } else if (uLayer == 8) { // hide: pebbled grain that opens along creases
    float n = pf(uv, vec2(3.0), 1.0); vec2 q = uv + 0.012 * vec2(pn(uv * 20.0, vec2(20.0), 2.0), pn(uv * 20.0, vec2(20.0), 3.0)); vec3 c = pw(q * 96.0, vec2(96.0), 4.0), d = pw(q * 9.0 + 0.5 * n, vec2(9.0), 5.0); float cell = smoothstep(0.0, 0.32, c.y - c.x), crease = smoothstep(0.05, 0.0, d.y - d.x) * smoothstep(0.52, 0.72, pf(uv, vec2(5.0), 6.0));
    t = 0.82 + 0.2 * cell + 0.3 * (n - 0.5) - 0.07 * crease; h = 0.13 * cell + 0.5 * n - 0.1 * crease; r = 0.46 + 0.22 * (1.0 - cell) + 0.3 * (n - 0.5) + 0.1 * crease;
  } else if (uLayer == 9) { // honed limestone: shell fragments, clouding, pits
    float n = pf(uv, vec2(3.0), 1.0), m = pf(uv, vec2(12.0), 2.0), g = pn(uv * 280.0, vec2(280.0), 3.0); vec3 s = pw(uv * vec2(44.0, 30.0) + m, vec2(44.0, 30.0), 4.0); float shell = smoothstep(0.05, 0.0, abs(s.x - 0.2)) * step(0.68, s.z), pit = smoothstep(0.13, 0.05, s.x) * step(s.z, 0.22);
    t = 0.86 + 0.18 * n + 0.14 * (m - 0.5) + 0.07 * (g - 0.5) + 0.09 * shell - 0.3 * pit; h = 0.25 * n + 0.12 * m + 0.05 * g + 0.06 * shell - 0.7 * pit; r = 0.5 + 0.16 * (m - 0.5) + 0.1 * (g - 0.5) + 0.25 * pit;
  } else if (uLayer == 10) { // fired clay: sand creases, drag marks, burnt specks
    float n = pf(uv, vec2(4.0), 1.0), m = pf(uv, vec2(16.0), 2.0), g = pn(uv * 210.0, vec2(210.0), 3.0), drag = pn(vec2(uv.x * 14.0, uv.y * 80.0), vec2(14.0, 80.0), 4.0); vec3 s = pw(uv * 60.0, vec2(60.0), 5.0); float speck = smoothstep(0.24, 0.12, s.x) * step(0.86, s.z), pit = smoothstep(0.26, 0.1, s.x) * step(s.z, 0.13);
    t = 0.72 + 0.34 * n + 0.24 * (m - 0.5) + 0.14 * (g - 0.5) + 0.07 * (drag - 0.5) - 0.4 * speck; h = 0.9 * n + 0.75 * m + 0.26 * g + 0.18 * drag - 1.1 * pit; r = 0.5 + 0.12 * (g - 0.5);
  } else if (uLayer == 11) { // stocking stitch in thick wool: columns of little Vs
    vec2 per = vec2(14.0, 18.0), p = uv * per; float col = floor(p.x), x = fract(p.x) - 0.5, s = x < 0.0 ? -1.0 : 1.0, y = p.y - abs(x) * 1.35 + 0.1 * ph(vec2(col, floor(p.y)), per, 2.0); vec2 q = vec2(abs(x) - 0.25, fract(y) - 0.5); float yarn = sqrt(max(0.0, 1.0 - q.x * q.x * 15.0 - q.y * q.y * 3.6)), ply = pn(vec2((q.x * 3.0 + q.y * 2.0 * s) * 9.0 + 40.0, col * 7.0 + s), vec2(4096.0), 3.0), fuzz = pf(uv, vec2(60.0), 4.0);
    t = 0.42 + 0.62 * yarn + 0.16 * (ply - 0.5) + 0.2 * (fuzz - 0.5); h = 3.0 * yarn + 0.35 * ply * yarn + 0.5 * fuzz; r = 0.5;
  } else if (uLayer == 12) { // grains: soil, cork, sacking dust, rubber
    float n = pf(uv, vec2(6.0), 1.0); vec3 c = pw(uv * 52.0, vec2(52.0), 2.0), d = pw(uv * 130.0, vec2(130.0), 3.0); float g = smoothstep(0.0, 0.3, c.y - c.x), k = smoothstep(0.7, 0.1, d.x); t = 0.55 + 0.32 * g * (0.6 + 0.8 * c.z) + 0.2 * k * d.z + 0.3 * (n - 0.5); h = 1.0 * g * (0.4 + c.z) + 0.4 * k + 1.3 * n; r = 0.5 + 0.1 * (c.z - 0.5);
  } else if (uLayer == 13) { // masks: r clouds, g rubs and smears, b flaking (thresholded by whoever uses it), a dust and specks
    float n = pf(uv, vec2(3.0), 1.0), m = pf(uv, vec2(8.0), 2.0), f = pf(uv, vec2(22.0), 3.0); float rub = 0.0; for (int k = 0; k < 3; k++) { float fk = float(k); vec2 w = uv + 0.04 * vec2(pn(uv * 5.0, vec2(5.0), 50.0 + fk), pn(uv * 5.0, vec2(5.0), 60.0 + fk)), q = k == 0 ? vec2(w.x + w.y, w.y - w.x) : k == 1 ? vec2(w.x, w.y) : vec2(w.x - w.y, w.x + 2.0 * w.y); rub = max(rub, smoothstep(0.7, 0.95, pn(q * vec2(7.0, 170.0), vec2(4096.0), 12.0 + fk)) * smoothstep(0.5, 0.75, pn(uv * 7.0, vec2(7.0), 40.0 + fk))); } rub = max(rub, 0.6 * smoothstep(0.56, 0.75, pf(uv, vec2(6.0), 70.0)));
    vec3 s = pw(uv * 90.0, vec2(90.0), 5.0); t = n; h = rub; r = 0.5 * f + 0.3 * m + 0.2 * pf(uv, vec2(70.0), 6.0); a = 0.55 * pf(uv, vec2(40.0), 7.0) + 0.45 * smoothstep(0.24, 0.1, s.x) * step(0.7, s.z);
  } else if (uLayer == 14) { // bark, running along u
    float n = pf(uv, vec2(3.0, 9.0), 1.0); vec3 c = pw(vec2(uv.x * 7.0 + 0.7 * n, uv.y * 26.0 + 1.2 * n), vec2(7.0, 26.0), 2.0); float plate_ = smoothstep(0.0, 0.42, c.y - c.x), fine = pf(uv, vec2(12.0, 60.0), 4.0); t = 0.36 + 0.55 * plate_ + 0.4 * (fine - 0.5) + 0.2 * (c.z - 0.5); h = 5.0 * plate_ + 2.0 * fine; r = 0.5 + 0.1 * (1.0 - plate_);
  } else { // glaze and enamel: a slow ripple, pin holes, crazing
    float n = pf(uv, vec2(5.0), 1.0), p2 = pf(uv, vec2(30.0), 2.0); vec3 c = pw(uv * 26.0 + 0.4 * p2, vec2(26.0), 3.0), d = pw(uv * 60.0, vec2(60.0), 4.0); float craze = smoothstep(0.035, 0.0, c.y - c.x) * smoothstep(0.45, 0.6, n), pin = smoothstep(0.1, 0.04, d.x) * step(0.93, d.z); t = 0.97 + 0.07 * (n - 0.5) - 0.1 * craze - 0.3 * pin; h = 0.24 * n + 0.09 * p2 - 0.02 * craze - 0.1 * pin; r = 0.5 + 0.2 * (n - 0.5) + 0.15 * pin;
  }
  gl_FragColor = vec4(t, h, r, a);
}`;
/** Second pass: height to slope, hollows darkened, tone and roughness centred so that a layer never changes a finish's colour on the whole. */
const PACK = /* glsl */ `precision highp float; uniform sampler2D uSrc; uniform vec2 uSpan; uniform bool uPlain; varying vec2 vUv;
void main() {
  vec4 c = texture2D(uSrc, vUv); if (uPlain) { gl_FragColor = c; return; }
  vec2 e = vec2(1.0 / ${SIZE}.0, 0.0), k = vec2(${SIZE}.0) / (2.0 * uSpan * 1000.0); // millimetres per pixel step to a slope
  vec2 s = vec2(texture2D(uSrc, vUv + e.xy).g - texture2D(uSrc, vUv - e.xy).g, texture2D(uSrc, vUv + e.yx).g - texture2D(uSrc, vUv - e.yx).g) * k;
  float low = 0.5 * textureLod(uSrc, vUv, 2.0).g + 0.5 * textureLod(uSrc, vUv, 4.0).g, reach = 6.0 * max(uSpan.x, uSpan.y) * 1000.0 / ${SIZE}.0, ao = clamp(1.0 - 1.1 * (low - c.g) / reach, 0.45, 1.12);
  vec4 mean = textureLod(uSrc, vec2(0.5), 12.0); gl_FragColor = vec4(0.5 * c.r / mean.r * ao, 0.5 - 0.5 * clamp(s, -1.0, 1.0), clamp(0.5 + c.b - mean.b, 0.0, 1.0));
}`;

const blank = (): THREE.DataArrayTexture => { const t = new THREE.DataArrayTexture(new Uint8Array(COUNT * 4).fill(128), 1, 1, COUNT); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
/** What the shelter's shaders look at: flat grey until the layers are drawn. */
export const surfaces: { value: THREE.Texture } = { value: blank() };

let target: THREE.WebGLArrayRenderTarget | null = null, work: { src: THREE.WebGLRenderTarget; draw: THREE.RawShaderMaterial | THREE.ShaderMaterial; pack: THREE.ShaderMaterial; scene: THREE.Scene; quad: THREE.Mesh; camera: THREE.Camera } | null = null, next = 0, asked = false, compiled = false;
export const surfacesReady = (): boolean => next >= COUNT;

/** Draws the layers, `n` a call (all that are left if it is not given). Nothing to do once they are there. */
export function drawSurfaces(renderer: THREE.WebGLRenderer, n = COUNT): void {
  if (next >= COUNT) return;
  if (!work) {
    const src = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
    const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', flat = { vertexShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending } as const;
    const draw = new THREE.ShaderMaterial({ ...flat, name: 'shelterSurfaceDraw', fragmentShader: DRAW, uniforms: { uLayer: { value: 0 } } }), pack = new THREE.ShaderMaterial({ ...flat, name: 'shelterSurfacePack', fragmentShader: PACK, uniforms: { uSrc: { value: src.texture }, uSpan: { value: new THREE.Vector2() }, uPlain: { value: false } } });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), draw), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad); work = { src, draw, pack, scene, quad, camera: new THREE.Camera() };
  }
  const w = work, whole = n >= COUNT;
  if (!whole && !compiled) { // walking up: let the driver build the two programs in the background first
    if (!asked) { asked = true; void renderer.compileAsync(w.scene, w.camera).then(() => { w.quad.material = w.pack; return renderer.compileAsync(w.scene, w.camera); }).then(() => { compiled = true; }, () => { compiled = true; }); }
    return;
  }
  if (!target) {
    target = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, COUNT, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()) });
    target.texture.name = 'shelterSurfaces';
  }
  const was = renderer.getRenderTarget(), auto = renderer.autoClear, xr = renderer.info.autoReset; renderer.autoClear = false; renderer.info.autoReset = false;
  for (let i = 0; i < n && next < COUNT; i++, next++) {
    const span = SPAN[Object.keys(TEX)[next] as Layer];
    w.draw.uniforms.uLayer!.value = next; w.quad.material = w.draw; renderer.setRenderTarget(w.src); renderer.render(w.scene, w.camera);
    w.pack.uniforms.uSpan!.value.set(...span); w.pack.uniforms.uPlain!.value = next === TEX.grunge; w.quad.material = w.pack; target.texture.generateMipmaps = next === COUNT - 1; renderer.setRenderTarget(target, next); renderer.render(w.scene, w.camera);
  }
  renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.info.autoReset = xr;
  if (next >= COUNT) { surfaces.value.dispose(); surfaces.value = target.texture; w.src.dispose(); w.draw.dispose(); w.pack.dispose(); w.quad.geometry.dispose(); work = null; }
}

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);
/** The look-up, for shaders: `shTex(layer, q)` reads a layer at q metres; `shLay` also adds its slope and roughness to the pixel's. */
export const SURFACE_GLSL = /* glsl */ `
uniform sampler2DArray uShTex;
const vec2 SH_SPAN[${COUNT}] = vec2[${COUNT}](${Object.values(SPAN).map(([a, b]) => `vec2(${f(a)}, ${f(b)})`).join(', ')});
vec2 shDx = vec2(0.0), shDy = vec2(0.0), shSl = vec2(0.0); // derivatives of the pattern's uv, slope of the surface along u and v
vec4 shTexG(int l, vec2 q, vec2 dx, vec2 dy) { vec2 s = SH_SPAN[l]; return textureGrad(uShTex, vec3(q / s, float(l)), dx / s, dy / s); }
vec4 shTex(int l, vec2 q) { return shTexG(l, q, shDx, shDy); }
/** Tone of layer l at q (turned a quarter if \`side\`), at \`k\` times its size; slope and roughness go to the pixel's by kn and kr. */
float shLay(int l, vec2 q, float k, float kn, float kr, bool side) { vec4 t = side ? shTexG(l, q * k, shDx.yx * k, shDy.yx * k) : shTexG(l, q * k, shDx * k, shDy * k); vec2 n = (0.5 - t.yz) * 2.0 * kn; shSl += side ? n.yx : n; shRough += (t.a - 0.5) * kr; return t.r * 2.0; }`;
