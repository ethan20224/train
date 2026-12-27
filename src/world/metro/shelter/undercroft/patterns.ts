import { TEX } from '../pbr';
import { K, P, T2, V } from './plan';
import { SKY } from './shape';

/**
 * Surfaces of the Undercroft, ids 90 to 99 (citadel/patterns.ts puts every space's together). Most of them carry light in the emission channel that was
 * worked out where the cave is built (glow.ts): hundreds of lanterns on the stone, or on the vault the day from its opening. It costs no lamp here.
 */
export const CAVE = { rock: 90, front: 91, paving: 92, vault: 93, cloth: 94, room: 95, water: 96, ashlar: 97, dial: 98, fall: 99 } as const;
/** What 0.24 in the emission channel stands for (radiance over the surface's colour); stored as a square root. Under 0.25, or the bake takes a wall for a lamp. */
export const LANTERN = { full: 0.24, gain: 4.2 } as const, DAYLIT = { gain: 1.6 } as const;
/** Colour of an oil lantern on stone. */
export const GOLD = [1, 0.58, 0.25] as const;
/** x: how far the market's lamps are up (1 normal; a drill leaves them alone), y: a slow breath for flames. */
export const caveUniforms = { uCvLamp: { value: 1 } };
const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : v.toFixed(4)), [fx, fz, fr] = V.fountain;
export const CAVE_GLSL = /* glsl */ `
uniform float uCvLamp;
/** Lantern light that was baked into this corner of the stone. */
vec3 cvLantern(vec3 c) { float q = vSurf.w / ${f(LANTERN.full)}, e = q * q * ${f(LANTERN.gain)}, rel = clamp(1.0 - 0.85 * shSl.y - 0.25 * shSl.x, 0.3, 1.8); return c * vec3(${GOLD.map(f).join(', ')}) * e * rel * mix(0.35, 1.0, shAo) * uCvLamp; }
/** The day in the roof, lying in polished stone or water. */
vec3 cvMirror(vec3 n, float blur) {
  vec3 v = normalize(vShPos - cameraPosition), r = reflect(v, n); if (r.y < 0.04) return vec3(0.0); vec2 h = (vShPos.xz + r.xz * (${f(SKY.y)} - vShPos.y) / r.y - vec2(${f(SKY.x)}, ${f(SKY.z)})) / vec2(${f(SKY.a)}, ${f(SKY.b)});
  float on = smoothstep(1.0 + blur, 1.0 - blur, length(h)), fre = 0.045 + 0.85 * pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 5.0); return uShDay * on * fre * shAo; }
/** Strokes of a pick, 5 to 10 cm long, all one way. */
float cvPick(vec2 uv, float px) { if (px > 0.03) return 0.3;
  vec2 q = mat2(0.84, 0.54, -0.54, 0.84) * uv; float s = 0.0; for (int k = 0; k < 2; k++) { float m = k == 0 ? 1.0 : 1.8; vec2 g = q * vec2(8.0, 30.0) * m + 0.7 * shNoise(q * 4.0 + float(k) * 7.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 i = floor(g), t = fract(g) - vec2(0.5, 0.5 + 0.3 * (shHash(i) - 0.5)); s = max(s, smoothstep(0.5, 0.1, abs(t.x)) * smoothstep(0.34, 0.0, abs(t.y)) * step(0.3, shHash(i + 4.0)) * (k == 0 ? 1.0 : 0.6)); } return s * smoothstep(0.03, 0.006, px); }
/** Soft limestone with its beds and what time has done to it. */
vec3 cvStone(vec2 uv, vec3 c, float px, float beds, bool far) {
  float n = shTex(${TEX.grunge}, uv * 0.41 + 0.6).r, t = shLay(${TEX.stone}, uv, 0.6, 2.2, 0.5, false) * (far ? shLay(${TEX.leather}, uv, 0.04, 3.2 * smoothstep(0.012, 0.03, px), 0.2, false) : 1.0), y = vShPos.y + 0.35 * shNoise(vShPos.xz * 0.35) + 0.12 * n, bed = shNoise(vec2(y * 5.5, 3.0)) * 0.6 + shNoise(vec2(y * 17.0, 9.0)) * 0.4; vec4 m = shTex(${TEX.grunge}, uv * 0.21 + 0.3);
  c *= t * (0.62 + 0.7 * n) * (1.0 + beds * (bed - 0.5)); c = mix(c, c * vec3(1.18, 0.97, 0.72), smoothstep(0.42, 0.66, m.r)); c = mix(c, c * vec3(0.72, 0.74, 0.78), smoothstep(0.55, 0.75, shTex(${TEX.grunge}, uv * 0.13 + 0.9).r)); shH -= 0.02 * beds * smoothstep(0.62, 0.8, bed) * smoothstep(0.06, 0.01, px); return c; }
/** Room behind a window: p metres on the pane (x from the room's middle, y over its floor), rays go on into a box with a lamp in it. */
vec3 cvRoom(vec2 p, float seed, vec3 c) {
  vec3 fx = dFdx(vShPos), fy = dFdy(vShPos), v = normalize(vShPos - cameraPosition), nn = normalize(cross(fx, fy)); if (dot(nn, v) < 0.0) nn = -nn; vec3 d = vec3(dot(v, normalize(cross(nn, vec3(0.0, 1.0, 0.0)))), v.y, max(0.12, dot(v, nn)));
  float a = shHash(vec2(seed, 1.0)), b = shHash(vec2(seed, 5.0)), h = shHash(vec2(seed, 9.0)), W = 1.35 + 0.5 * a, D = 1.9 + 0.9 * b, H = 2.5; vec3 o = vec3(p, 0.0), inv = 1.0 / d;
  float tx = ((d.x > 0.0 ? W : -W) - o.x) * inv.x, ty = ((d.y > 0.0 ? H : 0.0) - o.y) * inv.y, tz = D * inv.z, t = min(tx, min(ty, tz)); vec3 q = o + d * t, lamp = vec3((a - 0.5) * 1.5, 1.72, D * 0.62), L = lamp - q; float d2 = dot(L, L), px = length(fwidth(p)) * (1.0 + t);
  vec3 wall = h < 0.3 ? vec3(0.62, 0.5, 0.33) : h < 0.55 ? vec3(0.55, 0.33, 0.24) : h < 0.8 ? vec3(0.4, 0.44, 0.3) : vec3(0.66, 0.56, 0.42), s;
  if (t == tz) { // back wall: a dado, a shelf of books and jars, a picture or a stove's glow
    s = q.y < 0.95 ? wall * 0.42 : wall; s *= 1.0 - 0.5 * smoothstep(0.03 + px, 0.0, abs(q.y - 0.95)); float sx = q.x - (b - 0.5) * 1.2, row = step(abs(sx), 0.62) * step(1.22, q.y) * step(q.y, 2.02), k = fract((q.y - 1.22) / 0.4) * 0.4, col = floor(sx / 0.055), bh = 0.2 + 0.13 * shHash(vec2(col, floor((q.y - 1.22) / 0.4) + seed)); vec3 sp = mix(vec3(0.42, 0.13, 0.07), vec3(0.16, 0.24, 0.2), shHash(vec2(col, seed + 3.0))); sp = mix(sp, vec3(0.62, 0.48, 0.24), step(0.66, shHash(vec2(col, seed + 8.0))));
    s = mix(s, k < 0.03 ? vec3(0.3, 0.17, 0.08) : k < bh ? sp : wall * 0.3, row * smoothstep(0.5, 0.08, px)); vec2 pc = vec2(q.x + (b - 0.5) * 1.9, q.y - 1.6); float fr2 = max(abs(pc.x) - 0.24, abs(pc.y) - 0.3); s = mix(s, fr2 > -0.035 ? vec3(0.34, 0.2, 0.08) : mix(vec3(0.24, 0.32, 0.36), vec3(0.6, 0.42, 0.2), smoothstep(-0.2, 0.2, pc.y + 0.08 * sin(pc.x * 14.0 + seed))), step(fr2, 0.0) * (1.0 - row)); }
  else if (t == tx) { s = q.y < 0.95 ? wall * 0.45 : wall * 0.95; float cl = q.z - D * 0.45; s = mix(s, vec3(0.3, 0.17, 0.08), step(abs(cl), 0.42) * step(q.y, 1.85) * 0.85); }
  else if (d.y < 0.0) { s = vec3(0.34, 0.19, 0.09) * (0.8 + 0.3 * shHash(vec2(floor(q.x / 0.14), seed))); vec2 rg = vec2(q.x, q.z - D * 0.55); s = mix(s, vec3(0.42, 0.12, 0.06), step(max(abs(rg.x) - 0.8, abs(rg.y) - 0.5), 0.0)); }
  else s = wall * 0.7;
  float e = 1.0 / (0.3 + d2) + 0.16, near = length(cross(lamp - o, normalize(d))), g = 0.75 + 0.25 * b; vec3 r = s * e * 1.9 * vec3(1.0, 0.66, 0.34); r += vec3(1.0, 0.66, 0.33) * (2.6 * smoothstep(0.125 + px, 0.1 - px, near) + 0.28 * exp(-near * 4.5)); return r * g * c * smoothstep(0.0, 0.05, 1.5); }
vec3 shCave(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5), near = smoothstep(0.02, 0.004, px), grime = 1.0 - smoothstep(0.12, 0.62, shAo); shLit = 0.0;
  if (id == 90 || id == 93) { // the cave itself: beds, facets, a pick's strokes where hands have been
    if (id == 93) { vec3 w = abs(normalize(cross(dFdx(vShPos), dFdy(vShPos)))); uv = w.y > 0.62 ? vShPos.xz : w.x > w.z ? vShPos.zy : vShPos.xy; }
    c = cvStone(uv, c, px, id == 93 ? 0.34 : 0.45, id == 93); float s = cvPick(uv, px); shH -= 0.007 * s * smoothstep(0.012, 0.003, px); c *= 1.0 + 0.22 * (s - 0.3); c *= 1.0 - 0.35 * grime; shRough += 0.1 * (shG.b - 0.5);
    if (id == 90) shGlow += cvLantern(c); else { float q = vSurf.w / ${f(LANTERN.full)}; shGlow += c * q * q * uShDay * ${f(DAYLIT.gain)}; vec3 n = normalize(cross(dFdx(vShPos), dFdy(vShPos))); shGlow += c * vec3(0.34, 0.185, 0.08) * uCvLamp * (0.65 - 0.35 * n.y * sign(dot(n, cameraPosition - vShPos))) * pow(smoothstep(${f(T2 + 14.5)}, ${f(T2 + 5)}, vShPos.y), 1.6); }
  } else if (id == 91) { // limewash over blocks of tufa, gone where rain never fell but hands and buckets did
    float foot = max(uv.y, 0.0); vec2 b = vec2(0.52, 0.26), g = uv / b; float row = floor(g.y); g.x += 0.5 * mod(row, 2.0) + 0.2 * shHash(vec2(row, 2.0)); vec2 i = floor(g), q = fract(g) * b, e = min(q, b - q); float h = shHash(i), h2 = shHash(i + 7.0), d = min(e.x, e.y) + 0.006 * (shG.b - 0.5), far = smoothstep(0.1, 0.03, px), j = smoothstep(0.011 + px, 0.003, d) * far; vec4 m = shTex(${TEX.grunge}, uv * 0.29 + 0.13), m2 = shTex(${TEX.grunge}, uv * 0.83 + 0.51);
    float gone = smoothstep(0.52, 0.6, 0.62 * m.r + 0.38 * m2.b + 0.16 * smoothstep(0.7, 0.0, foot) + 0.05 * (h - 0.5)); vec3 st = vec3(0.5, 0.41, 0.285) * (0.72 + 0.45 * h) * shLay(${TEX.stone}, uv + i * 0.31, 0.8, 1.6 * gone, 0.4, false); st = mix(st, vec3(0.36, 0.29, 0.2), 0.75 * j); vec3 lw = c * shLay(${TEX.plaster}, uv, 0.8, 1.1 * (1.0 - gone), 0.3, false) * (0.8 + 0.36 * m2.r) * (1.0 - 0.16 * j);
    c = mix(lw, st, gone); shSl += smoothstep(0.03, 0.008, px) * (0.25 + 0.75 * gone) * (vec2(0.45 * shEase(q.x, b.x, 0.014), 0.45 * shEase(q.y, b.y, 0.014)) + 0.05 * (vec2(h, h2) - 0.5)); shH -= 0.004 * gone * near; float run = smoothstep(0.55, 0.78, shTex(${TEX.grunge}, uv * vec2(1.3, 0.11) + 0.7).r);
    c *= (1.0 - 0.2 * run) * (1.0 - 0.34 * smoothstep(0.55, 0.0, foot + 0.6 * (m.r - 0.5))) * (1.0 - 0.36 * grime); shRough += 0.08 * (shG.b - 0.5); shGlow += cvLantern(c);
  } else if (id == 97) { // dressed stone: parapets, courses, the tower. Tight joints, chisel drags, corners worn round
    vec2 b = vec2(0.62, 0.3), g = uv / b; float row = floor(g.y); g.x += 0.5 * mod(row, 2.0); vec2 i = floor(g), q = fract(g) * b, e = min(q, b - q); float h = shHash(i), h2 = shHash(i + 7.0), d = min(e.x, e.y), far = smoothstep(0.08, 0.02, px), j = smoothstep(0.005 + px, 0.0012, d) * far, drag = shNoise(vec2(uv.x * 9.0 + h * 40.0, uv.y * 120.0)); c *= shLay(${TEX.stone}, uv + i * 0.31, 0.8, 1.2, 0.5, false) * (0.84 + 0.3 * h) * (0.86 + 0.3 * shG.r); c = mix(c, c * vec3(1.15, 0.97, 0.75), smoothstep(0.4, 0.62, shTex(${TEX.grunge}, uv * 0.27).r));
    shSl += smoothstep(0.02, 0.005, px) * (vec2(0.4 * shEase(q.x, b.x, 0.01), 0.4 * shEase(q.y, b.y, 0.01)) + 0.04 * (vec2(h, h2) - 0.5)); shH += 0.0007 * drag * near; c *= (1.0 - 0.45 * j) * (1.0 - 0.34 * grime); c = mix(c, c * 1.3 + 0.015, shEdge * 0.7); shGlow += cvLantern(c);
  } else if (id == 92) { // chianche: slabs of the same stone, polished by feet for longer than anybody has been here
    vec2 w = vShPos.xz - vec2(${f(fx)}, ${f(fz)}); float r = length(w), ringOn = step(r, 6.0) * step(vShPos.y, ${f(P + 0.5)}); vec2 g, b; if (ringOn > 0.5) { b = vec2(0.6, 0.4); float ri = floor(r / b.y), n = floor(6.2832 * (ri + 0.5) * b.y / b.x); g = vec2((atan(w.y, w.x) / 6.2832 + 0.5) * n + 0.5 * mod(ri, 2.0), r / b.y); b.x = 6.2832 * max(r, 0.3) / n; } else { b = vec2(0.78, 0.38); g = uv.yx / b; float row = floor(g.y); g.x += 7.3 * shHash(vec2(row, 3.0)); b.x *= 1.0; }
    vec2 i = floor(g); vec2 q = fract(g) * b; if (ringOn < 0.5) { float cutx = 0.42 + 0.3 * shHash(i + 21.0), s = step(cutx * b.x, q.x) * step(0.45, shHash(i + 33.0)); if (shHash(i + 33.0) > 0.45) { float w0 = cutx * b.x; if (s > 0.5) { q.x -= w0; b.x -= w0; i += 91.0; } else b.x = w0; } }
    vec2 e = min(q, b - q); float h = shHash(i), h2 = shHash(i + 13.0), d = min(e.x, e.y) + 0.008 * (shG.b - 0.5), far = smoothstep(0.12, 0.03, px), j = smoothstep(0.0065 + px * 0.8, 0.002, d) * far, walked = smoothstep(0.45, 0.9, shAo) * smoothstep(0.3, 0.55, shTex(${TEX.grunge}, uv * 0.17 + 0.4).r);
    c *= shLay(${TEX.stone}, uv + i * 0.37, 0.8, 0.7, 0.5, false) * (0.8 + 0.3 * h) * (0.7 + 0.6 * shG.r) * (0.78 + 0.44 * shTex(${TEX.grunge}, uv * 0.09 + 0.2).r); c = mix(c, c * vec3(1.12, 0.94, 0.76), h2 * 0.6); c = mix(c, vec3(0.1, 0.075, 0.045) * (0.7 + 0.6 * shG.a), 0.8 * j); shSl += smoothstep(0.05, 0.01, px) * (vec2(0.3 * shEase(q.x, b.x, 0.03), 0.3 * shEase(q.y, b.y, 0.03)) + 0.022 * (vec2(h, h2) - 0.5)); c *= (1.0 - 0.38 * grime) * (1.0 + 0.12 * walked);
    { float e2 = abs(r - 6.16) - 0.16, on2 = step(e2, 0.0) * step(vShPos.y, ${f(P + 0.5)}); if (on2 > 0.5) { c = vec3(0.17, 0.125, 0.078) * (0.8 + 0.5 * shG.r) * (1.0 - 0.6 * smoothstep(0.012, 0.0, abs(fract(atan(w.y, w.x) * 7.64) - 0.5) * 0.8)); j = smoothstep(0.012 + px, 0.0, -e2); c *= 1.0 - 0.7 * j; } }
    float wet = ringOn * smoothstep(${f(fr + 1.5)}, ${f(fr + 0.15)}, r + 0.8 * (shG.r - 0.5)); c *= 1.0 - 0.36 * wet; shRough += 0.3 * j - 0.2 * walked + 0.2 * shG.g * (1.0 - wet) - 0.3 * wet + 0.12 * grime; vec3 n = normalize(vec3(0.05 * (h - 0.5) + 0.04 * (shG.r - 0.5) - 0.12 * shSl.y, 1.0, 0.05 * (h2 - 0.5) + 0.04 * (shG.b - 0.5) - 0.12 * shSl.x));
    shGlow += cvLantern(c) + cvMirror(n, 0.35) * (1.0 - j) * mix(0.35 + 0.5 * walked, 1.25, wet);
  } else if (id == 94) { // heavy cloth on a rail with a lit room behind it: the light comes through where it hangs thin, and not at all in the folds
    float face = abs(dot(normalize(vViewPosition), normalize(vNormal))), back = vSurf.w / ${f(LANTERN.full)}, w = shLay(${TEX.wool}, uv, 1.0, 1.0, 0.1, false), rim = pow(1.0 - face, 2.4); c *= mix(1.0, w, 0.7) * (0.8 + 0.35 * shG.r) * (1.0 - 0.2 * grime); c += c * 1.5 * rim; shGlow += c * vec3(1.0, 0.6, 0.27) * back * back * 2.6 * (0.25 + 0.95 * face * face) * mix(1.0, w, 0.8) * (0.55 + 0.45 * smoothstep(0.0, 0.5, uv.y)) * uCvLamp;
  } else if (id == 95) { // a window, and somebody's evening behind it
    float seed = floor((uv.x + 4.0) / 8.0); vec2 p = vec2(uv.x - 8.0 * seed, uv.y); shGlow = cvRoom(p, seed, c) * uCvLamp; float rip = shTex(${TEX.glaze}, uv).r; shSl += 0.02 * (vec2(rip, shG.r) - 0.5); c = vec3(0.012); shRough = -0.04 + 0.1 * shG.g;
  } else if (id == 96) { // spring water in a basin: clear, warm, lit from under the rim, never still
    float t = uShSky.z; vec2 q = uv; float r = length(q), w = 0.5 * sin(r * 13.0 - t * 2.6) * exp(-abs(r - 1.1) * 1.1), a = 0.0; for (int k = 0; k < 3; k++) { float fk = float(k); vec2 m = q * (2.1 + 1.6 * fk) + vec2(t * (0.21 + 0.1 * fk), -t * (0.17 + 0.07 * fk)) * (k == 1 ? -1.0 : 1.0); a += (shNoise(m) - 0.5) / (1.0 + fk); } w += 1.7 * a; float cau = 0.0; vec2 k2 = q * 2.3; for (int k = 0; k < 2; k++) { float s = k == 0 ? 1.0 : -1.0; vec2 m = k2 + s * vec2(t * 0.16, t * 0.11) + 0.55 * vec2(shNoise(k2 * 1.3 + t * 0.2), shNoise(k2 * 1.3 - t * 0.17 + 5.0)); vec2 i = floor(m), g = fract(m); float d1 = 9.0, d2 = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); float dd = length(o + 0.5 + 0.38 * sin(t * 0.5 + 6.28 * vec2(shHash(i + o), shHash(i + o + 9.0))) - g); if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd; } cau += 0.55 * pow(clamp(1.0 - 1.7 * (d2 - d1), 0.0, 1.0), 3.0); }
    vec3 v = normalize(vShPos - cameraPosition), n = normalize(vec3(dFdx(w), 0.0, dFdy(w)) * 0.0 + vec3(0.07 * (shNoise(q * 5.0 + t * 0.7) - 0.5) + 0.06 * a, 1.0, 0.07 * (shNoise(q * 5.0 - t * 0.6 + 9.0) - 0.5) + 0.05 * w)); float fre = 0.02 + 0.98 * pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 5.0); shH += 0.006 * w; vec3 deep = c * (0.55 + 0.45 * cau);
    shGlow = deep * (0.34 * uShDay + vec3(0.62, 0.5, 0.3) * uCvLamp * (0.55 + 0.5 * cau)) * (1.0 - 0.6 * fre) + cvMirror(n, 0.12) * 1.5 + vec3(1.0, 0.6, 0.28) * fre * 0.12; c = deep * 0.3; shRough = -0.02;
  } else if (id == 98) { // opal glass with a lamp behind it: the tower's four faces
    float r = length(uv); shGlow = c * (0.62 - 0.25 * r) * (0.96 + 0.05 * shNoise(uv * 9.0)) * uCvLamp; c = vec3(0.3); shRough = -0.1;
  } else if (id == 99) { // water running down stone, u across and v down
    float t = uShSky.z, a = shNoise(vec2(uv.x * 34.0, uv.y * 2.2 - t * 2.4)), b = shNoise(vec2(uv.x * 90.0, uv.y * 7.0 - t * 5.0)); shH += 0.004 * a + 0.002 * b; shGlow = c * (0.16 * uShDay + vec3(0.2, 0.13, 0.07) * uCvLamp) * (0.5 + 1.6 * smoothstep(0.55, 0.9, 0.6 * a + 0.5 * b)); c *= 0.45; shRough = -0.02;
  }
  return c;
}
`;
export const CAVE_UNIFORMS = caveUniforms;
void K; void P;
