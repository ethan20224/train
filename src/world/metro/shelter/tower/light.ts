import * as THREE from 'three';
import { TOWER as W } from '../../../../layoutMetro';
import { dayNight } from '../../../../metro/dayNight';
import type { RigMore } from '../light';
import { LODGE, sky } from '../lodge/patterns';
import { CX, CZ, DOOR, GARDEN, HOME, STEP, WINDOW } from './plan';

/**
 * Light and surfaces of the dorm tower, on top of the shelter's shared material. The shaft has one big light, the glass sun under the dome: an
 * area light, so the ring above shades the one below it softly and by the right amount. Every home has a lamp by its door: the shader folds a
 * point into the bay and the storey it is in and lights it with that lamp and its nearest neighbour, so 280 lamps cost as much as two.
 */
export const TOW = { home: 50, sun: 51, grass: 52, pool: 53, lunette: 54, door: 55, arcade: 56, leafy: 57, sign: 58 } as const;

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const uSun = { value: new THREE.Vector4(1, 0.9, 0.74, 1) }, uAmb = { value: new THREE.Vector3(1, 1, 1) }, uDisc = { value: new THREE.Vector3(1, 1, 1) }, uLamp = { value: 1 };

const GLSL = /* glsl */ `
uniform vec4 uTwSun; uniform vec3 uTwAmb; uniform vec3 uTwDisc; uniform float uTwLamp; uniform float uTwMode;
const float TW_D = ${f(STEP)}, TW_R = ${f(W.wall)}, TW_H = ${f(W.floorH)};
/** Which bay (0..27) and storey a world point belongs to: seeds for what is behind its door. */
vec2 shTwId(vec3 w) { vec2 q = w.xz - vec2(${f(CX)}, ${f(CZ)}); return vec2(mod(floor(atan(q.x, q.y) / TW_D + 0.5), ${f(W.bays)}), floor((w.y - ${f(W.gardenY)} + 0.05) / TW_H)); }
/** Every bay is the same mesh: its boards and stains must not be. */
vec2 shTwUv(vec2 uv, float id) { if (id > 49.5 || uTwMode > 1.5) return uv; vec2 b = shTwId(vShPos); return uv + vec2(3.96 * floor(b.x * 1.0 + b.y * 5.0), 0.0); }
vec3 shKelvin(float h) { return mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.76, 0.5), h); }
/** Quilts and paint: a small palette, by seed. */
vec3 shTwDye(float h) { h = fract(h) * 6.0; return h < 1.0 ? vec3(0.4, 0.1, 0.045) : h < 2.0 ? vec3(0.06, 0.16, 0.09) : h < 3.0 ? vec3(0.5, 0.33, 0.1) : h < 4.0 ? vec3(0.1, 0.17, 0.24) : h < 5.0 ? vec3(0.55, 0.47, 0.33) : vec3(0.3, 0.07, 0.09); }
/** A family's room seen through its door or window: uv in the bay's own metres on the pane, looked into with the right parallax. */
vec3 shHome(vec2 uv, float wide) {
  vec2 id = shTwId(vShPos); float s = shHash(id + 3.7), s2 = shHash(id * 1.7 + 11.0), s3 = shHash(id * 2.3 + 29.0), px = max(length(fwidth(uv)), 1e-4);
  vec3 fx = dFdx(vShPos), fy = dFdy(vShPos), v = normalize(vShPos - cameraPosition), nn = normalize(cross(fx, fy)); if (dot(nn, v) < 0.0) nn = -nn;
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), -nn)); float in1 = max(0.06, dot(v, nn)); vec3 d = normalize(vec3(clamp(vec2(dot(v, rt), v.y) / in1, vec2(-1.15), vec2(1.15)), 1.0));
  vec3 p = vec3(uv, 0.0), lamp = vec3(0.12 * (s - 0.5), 2.12, 2.2); float hw = wide > 0.5 ? 1.62 : ${f(HOME.half)}, hh = ${f(HOME.h)}, dz = wide > 0.5 ? 6.5 : ${f(W.roomDepth)};
  float tx = ((d.x > 0.0 ? hw : -hw) - p.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), ty = ((d.y > 0.0 ? hh : 0.0) - p.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y), tz = dz / d.z, t = min(min(tx, ty), tz);
  vec3 h = p + d * t, c; float warm = shHash(id + 71.0);
  vec3 wallC = ${'${WALL}'}, floorC = ${'${FLOOR}'}, woodC = ${'${WOOD}'};
  // bunks along both walls: their open sides are planes 0.87 m off the wall
  float bt = 1e5, side = d.x > 0.0 ? 1.0 : -1.0; float bx = (side * (hw - 0.87) - p.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x); vec3 b = p + d * bx; float z0 = 0.34; bool bunk = wide < 0.5 && bx > 0.0 && bx < t && b.z > z0 && b.z < z0 + 4.08 && b.y < 2.14;
  bool foot = wide < 0.5 && p.x < -(hw - 0.87) && d.x < 0.35 && 1.05 / d.z < t; vec3 e2 = p + d * (1.05 / d.z);
  if (!bunk && foot && e2.x < -(hw - 0.9) && e2.y < 2.14) { // the foot of the first bunk stands beside the door, with the coats on it
    h = e2; c = woodC * (0.6 + 0.35 * shHash(vec2(floor(e2.x / 0.11), s * 31.0))) * (1.0 - 0.5 * smoothstep(0.42, 0.5, abs(fract(e2.x / 0.11) - 0.5))); vec2 m = vec2(e2.x + hw - 0.24 - 0.36 * step(-hw + 0.42, e2.x), e2.y - 1.2); float co = max(abs(m.x) - 0.1 - 0.05 * smoothstep(0.45, -0.5, m.y), abs(m.y) - 0.52); if (co < 0.0) c = shTwDye(s2 * 4.0 + 0.23 * step(-hw + 0.42, e2.x)) * (0.75 + 0.35 * sin(m.x * 70.0));
  } else if (bunk) {
    h = b; float q = (b.z - z0) / 2.04, n = floor(q), u = fract(q) * 2.04, tier = step(1.02, b.y), y = b.y - 0.38 - 0.92 * tier; vec3 dye = shTwDye(s * 7.0 + n * 0.37 + tier * 0.21 + side * 0.13);
    float post = min(u, 2.04 - u), open = shHash(id + vec2(n + side, tier + 40.0));
    c = woodC * 0.16; if (y < 0.0) c = woodC * (0.45 + 0.3 * step(-0.12, y)); else if (y < 0.2) c = mix(dye, vec3(0.7, 0.64, 0.52), step(u, 0.55)) * (0.75 + 0.4 * shNoise(vec2(u * 9.0, y * 20.0)));
    else if (u > 2.04 * (0.35 + 0.6 * open)) c = shTwDye(s2 * 5.0) * (0.55 + 0.45 * sin(u * 62.0)); else c = wallC * 0.4 + vec3(0.5, 0.26, 0.09) * exp(-length(vec2(u - 0.35, y - 0.42)) * 4.0) * step(0.35, shHash(id + vec2(n * 3.0 + side, tier)));
    if (post < 0.05) c = woodC * 0.8;
  } else if (t == tz) { // far wall: boards, a shelf, pictures, somebody's coat
    c = h.y < 1.2 ? woodC * (0.7 + 0.3 * shNoise(vec2(h.x * 12.0, 3.0))) : wallC; vec2 g = vec2(h.x + 0.35 * (s2 - 0.5), h.y - 1.72);
    if (max(abs(g.x) - 0.24 - 0.12 * s3, abs(g.y) - 0.2) < 0.0) c = max(abs(g.x) - 0.2 - 0.12 * s3, abs(g.y) - 0.16) < 0.0 ? shTwDye(s3 * 9.0) * 1.4 : woodC * 0.5; if (abs(h.y - 0.78) < 0.02) c = woodC * 1.3; if (h.y > 0.8 && h.y < 0.8 + 0.22 * shHash(vec2(floor(h.x * 24.0), s * 90.0)) && abs(h.x) < 0.5) c = shTwDye(floor(h.x * 24.0) * 0.137 + s) * 1.2;
    
  } else if (t == ty) c = d.y > 0.0 ? wallC * 0.8 : (abs(h.x) < 0.5 && abs(h.z - 2.6) < 1.5 ? mix(shTwDye(s3 * 3.0 + 0.4), vec3(0.6, 0.5, 0.33), step(0.42, abs(h.x)) + step(0.8, abs(fract(h.z * 1.6) - 0.5) * 2.0)) : floorC * (0.8 + 0.3 * shNoise(vec2(h.x * 7.7, h.z * 0.7))));
  else { c = h.y < 1.2 ? woodC * (0.75 + 0.35 * shHash(vec2(floor(h.z / 0.11), s * 17.0))) * (1.0 - 0.5 * smoothstep(0.42, 0.5, abs(fract(h.z / 0.11) - 0.5))) : wallC; // side walls: boards, and by the door a row of pegs with whatever the family wears
    if (wide < 0.5 && h.z < 1.02) { if (abs(h.y - 1.66) < 0.045) c = woodC * 1.2; vec2 m = vec2((fract(h.z / 0.26) - 0.5) * 0.26, h.y - 1.18); float q = shHash(vec2(floor(h.z / 0.26), s * 53.0)), low = 0.3 + 0.28 * q; if (q > 0.25 && m.y < 0.46 && m.y > -low && abs(m.x) < 0.06 + 0.05 * smoothstep(0.46, -0.2, m.y)) c = shTwDye(q * 9.0) * (0.7 + 0.35 * sin(m.x * 80.0)); } }
  if (wide > 0.5 && t != ty) { // shared rooms round the garden and on the rings: shelves to the ceiling, tables down the middle
    float a = t == tz ? h.x : h.z; vec2 k = vec2(a * 17.0, (h.y - 0.12) / 0.4); float bay2 = abs(fract(a / 1.1) - 0.5) * 1.1; bool wash = id.x == 21.0 && id.y > 0.5; float kind = id.y < 0.5 ? s3 : mod(id.y, 2.0) < 0.5 ? 0.1 : 0.5;
    if (wash || kind < 0.4) { // tiled: a wash house, or a kitchen with its pans on the wall
      vec2 q = vec2(a, h.y) / vec2(0.15, 0.075); vec2 j = abs(fract(q + vec2(0.5 * mod(floor(q.y), 2.0), 0.0)) - 0.5); c = (h.y < 1.15 ? shTwDye(wash ? 0.2 : 0.55) * 1.2 : vec3(0.62, 0.57, 0.46)) * (1.0 - 0.35 * step(0.46, max(j.x, j.y)));
      if (abs(h.y - 1.17) < 0.03) c = woodC; vec2 m = vec2((fract(a / 0.72) - 0.5) * 0.72, h.y - 1.72); float r = length(m * (wash ? vec2(1.0, 0.8) : vec2(1.0))); if (r < 0.2) c = wash ? (r < 0.175 ? vec3(0.75, 0.76, 0.7) : vec3(0.5, 0.33, 0.13)) : vec3(0.62, 0.3, 0.13) * (0.6 + 2.0 * r); if (!wash && abs(m.x) < 0.015 && m.y > 0.15 && m.y < 0.42) c = woodC * 0.4; }
    else if (kind < 0.62) { c = h.y < 1.3 ? woodC * (0.75 + 0.3 * step(0.05, abs(fract(a / 0.7) - 0.5))) : wallC; vec2 m = vec2(abs(fract(a / 1.5) - 0.5) * 1.5, abs(h.y - 1.86)); if (m.x < 0.42 && m.y < 0.27) c = m.x < 0.38 && m.y < 0.23 ? shTwDye(floor(a / 1.5) * 0.31 + s2) * (0.8 + 0.7 * shNoise(vec2(a, h.y) * 6.0)) : woodC * 0.6; }
    else c = h.y > 2.3 ? wallC : bay2 > 0.51 || fract(k.y) < 0.09 ? woodC : fract(k.y) < 0.45 + 0.45 * shHash(floor(k) + s) ? shTwDye(shHash(floor(k) + s * 9.0)) * (0.7 + 0.5 * abs(sin(k.x * 3.14))) : woodC * 0.2; }
  if (wide > 0.5) { float tt = (0.78 - p.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y); vec3 g = p + d * tt; if (tt > 0.0 && tt < t && abs(g.x) < 0.62 && g.z > 0.9 && g.z < 5.4 && fract(g.z / 1.6) < 0.8) { h = g; c = woodC * 1.15; if (length(vec2(abs(g.x) - 0.36, fract(g.z / 0.42) * 0.42 - 0.21)) < 0.1) c = vec3(0.7, 0.66, 0.56); } lamp.z = 1.7 + 1.6 * floor(clamp((h.z - 0.9) / 1.6, 0.0, 2.0)); lamp.y = 1.9; }
  float dl = length(h - lamp); vec3 e = shKelvin(warm) * (5.2 / (0.8 + dl * dl) + 0.42); c *= e;
  { vec3 q = lamp - p; float along = dot(q, d), near = length(q - d * along); if (along < t) c += shKelvin(warm) * (4.5 * smoothstep(0.17, 0.13, near) + 0.5 * exp(-near * 5.0)); } // the lamp itself, and its glow in the air
  float asleep = uShSky.y * step(0.62, s2) * (1.0 - step(0.5, wide)); return c * mix(1.0, 0.07, asleep) * uTwLamp; // some have gone to bed
}
/** Curtains of a home's window: half drawn, or nearly shut; glowing where the lamp is behind them. */
vec3 shWindow(vec2 uv) {
  vec2 id = shTwId(vShPos); float s = shHash(id + 19.0), w = ${f(WINDOW.w / 2)}, x = uv.x - ${f(WINDOW.x)}, open = mix(0.34, 0.92, pow(shHash(id + 53.0), 0.7)) * mix(1.0, 0.55, uShSky.y) * w;
  vec3 c = shHome(uv, 0.0); float a = abs(x) - open; if (a < 0.0) return c;
  vec3 dye = shTwDye(s * 4.0 + 0.6); float fold = 0.5 + 0.5 * sin((abs(x) * 92.0 + 2.0 * sin(uv.y * 3.0 + s * 9.0)) * mix(1.0, 0.8, s)), glow = exp(-length(vec2(x * 0.7, uv.y - 1.75)) * 1.1);
  float asleep = uShSky.y * step(0.62, shHash(id * 1.7 + 11.0)); return dye * (0.4 + 0.75 * fold) * shKelvin(0.4) * (0.6 + 2.5 * glow) * mix(1.0, 0.09, asleep) * uTwLamp * (1.0 - 0.4 * smoothstep(0.03, 0.0, a));
}
vec3 shTower(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5);
  if (id == 50) { shGlow = abs(uv.x - ${f(WINDOW.x)}) < ${f(WINDOW.w / 2 + 0.03)} && uv.y > ${f(WINDOW.sill - 0.05)} && uv.x > 0.0 ? shWindow(uv) : shHome(uv, 0.0); c = vec3(0.012); shRough = -0.1; }
  else if (id == 56) { shGlow = shHome(uv, 1.0) * 0.8; c = vec3(0.012); shRough = -0.1; }
  else if (id == 51) { // the sun: frosted glass in a brass frame of rings and spokes, a moon at night
    float r = length(uv), a = atan(uv.y, uv.x), n = uShSky.y, g = uShSky.x, w = max(px, 0.006); vec3 e = uTwDisc;
    float ring = min(min(abs(r - 1.15), abs(r - 2.3)), abs(r - 3.45)), sp = abs(fract(a / 6.28318 * (r > 2.3 ? 24.0 : r > 1.15 ? 12.0 : 6.0)) - 0.5) * 6.28318 / (r > 2.3 ? 24.0 : r > 1.15 ? 12.0 : 6.0) * r, bar = smoothstep(0.045 + w, 0.03, min(ring, 6.28318 / (r > 2.3 ? 24.0 : r > 1.15 ? 12.0 : 6.0) * r * 0.5 - sp));
    float pane = shHash(vec2(floor(r / 1.15), floor(a / 6.28318 * (r > 2.3 ? 24.0 : r > 1.15 ? 12.0 : 6.0) + 0.5))); e *= (0.93 + 0.1 * pane) * (0.96 + 0.05 * shNoise(uv * 9.0));
    float sea = smoothstep(0.45, 0.62, shFbm(uv * 0.42 + 3.0)); e *= 1.0 - n * (0.45 * sea + 0.2 * shFbm(uv * 1.7)); e *= mix(1.0, 0.8 + 0.35 * smoothstep(0.0, 4.6, r), g); // the evening sun is deeper in the middle
    shGlow = e * (1.0 - 0.86 * bar); c = mix(vec3(0.05), c, bar); shRough = 0.0; }
  else if (id == 52) { float n = shFbm(uv * 1.1), b = shNoise(uv * vec2(90.0, 58.0)), q = shNoise(uv * 9.0), k = smoothstep(0.03, 0.006, px); c *= (0.42 + 1.0 * n) * (0.55 + 0.9 * mix(0.5, b, k)) * (0.75 + 0.5 * q); c = mix(c, c * vec3(1.5, 1.15, 0.7), 0.5 * smoothstep(0.55, 0.75, shFbm(uv * 0.6 + 9.0)));
    vec2 fl = uv * 7.0, i = floor(fl); float fh = shHash(i + 5.0), fr = length(fract(fl) - 0.5 - 0.35 * (vec2(shHash(i), shHash(i + 9.0)) - 0.5)); c = mix(c, fh > 0.95 ? vec3(0.75, 0.6, 0.1) : vec3(0.7, 0.68, 0.6), 0.8 * step(0.93, fh) * smoothstep(0.11 + px * 2.0, 0.06, fr)); shH += 0.012 * b * k; }
  else if (id == 53) { // pool: the sun and the ring of lit doors lie in it
    float t = uShSky.z; vec2 g = vec2(shNoise(uv * 1.6 + vec2(t * 0.21, -t * 0.16)) - 0.5, shNoise(uv * 1.6 + vec2(17.0 - t * 0.18, t * 0.2)) - 0.5) + 0.5 * vec2(shNoise(uv * 4.6 + vec2(-t * 0.42, t * 0.3)) - 0.5, shNoise(uv * 4.6 + vec2(9.0 + t * 0.35, t * 0.44)) - 0.5);
    vec3 v = normalize(vShPos - cameraPosition), n = normalize(vec3(g.x * 0.045, 1.0, g.y * 0.045)), r = reflect(v, n); float fre = 0.03 + 0.97 * pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 5.0); r.y = max(r.y, 0.03);
    vec3 o = vShPos - vec3(${f(CX)}, ${f(W.gardenY)}, ${f(CZ)}); float ts = (${f(W.sun.y)} - o.y) / r.y; float hit = length((o + r * ts).xz); vec3 e = uTwDisc * smoothstep(${f(W.sun.r + 0.25)}, ${f(W.sun.r - 0.25)}, hit) + uTwAmb * 0.05;
    float A = dot(r.xz, r.xz), B = dot(o.xz, r.xz), C = dot(o.xz, o.xz) - TW_R * TW_R, tw = (-B + sqrt(max(0.0, B * B - A * C))) / max(A, 1e-4); vec3 wp = o + r * tw; // the wall of doors
    if (wp.y < ${f(W.floors * W.floorH + 3)} && wp.y > 0.0 && hit > ${f(W.sun.r)}) { float bx = abs(fract(atan(wp.x, wp.z) / TW_D + 0.5) - 0.5), fy = fract(wp.y / TW_H); e += vec3(1.0, 0.6, 0.27) * uTwLamp * (0.75 * smoothstep(0.36, 0.3, bx) * smoothstep(0.02, 0.1, fy) * smoothstep(0.78, 0.66, fy) + 0.05); }
    float caus = pow(1.0 - abs(shNoise(uv * 3.4 + g * 1.1 + t * 0.14) - 0.5) * 2.0, 9.0); vec3 deep = c * (0.55 + 0.7 * shFbm(uv * 1.2 + g * 0.3)) + c * 0.7 * caus * uTwSun.a; shGlow = deep * uTwAmb * 0.42 + e * fre; c = deep * 0.4; shRough = -0.02; }
  else if (id == 54) { vec2 q = vec2(uv.x, uv.y); float s = shHash(shTwId(vShPos) + 5.0); shGlow = shKelvin(s) * (0.5 + 1.1 * exp(-length(q - vec2(0.0, 0.35)) * 2.4)) * (0.9 + 0.2 * shNoise(uv * 14.0)) * uTwLamp; c = vec3(0.02); }
  else if (id == 55) { // a front door: each household has painted its own
    vec2 b = shTwId(vShPos); float s = shHash(b + 91.0); vec3 dye = ${'${DOORS}'}; c = dye * (0.9 + 0.2 * shFbm(uv * 3.0)) * (0.97 + 0.06 * shNoise(vec2(uv.x * 210.0, uv.y * 7.0))); shRough = 0.06 * (shFbm(uv * 4.0) - 0.5); }
  else if (id == 57) { shGlow = c * (uTwSun.rgb * 0.06 + uTwAmb * 0.12) * vec3(1.2, 1.05, 0.55); } // light through the leaf
  return c;
}
vec3 shMore(int id, vec2 uv, vec3 c) {
  if (id >= 50) return shTower(id, uv, c);
  float px = length(fwidth(uv)); if (px < 0.012) return shMoreBase(id, uv, c);
  // from across the shaft a board is a tone and a line
  vec2 q = id == 21 ? uv.yx : uv; if (id == 20 || id == 21) { float row = floor(q.y / 0.15), h = shHash(vec2(row, floor((q.x + 2.2 * shHash(vec2(row, 7.0))) / 2.2) * 3.0 + 1.0)); return c * (0.8 + 0.3 * h) * (1.0 - 0.3 * smoothstep(0.42, 0.5, abs(fract(q.y / 0.15) - 0.5)) * smoothstep(0.075, 0.02, px)) * 0.98; }
  if (id == 25) { float d = max(abs(fract(uv.x / 0.66) - 0.5) * 0.66 - 0.245, abs(uv.y - 0.655) - 0.4); return c * 0.96 * (1.0 - 0.4 * smoothstep(0.012 + px, 0.0, abs(d)) * smoothstep(0.08, 0.02, px)); }
  if (id == 26) return c * (0.95 - 0.12 * smoothstep(0.38, 0.5, abs(fract(uv.x / 0.095) - 0.5)) * smoothstep(0.05, 0.015, px)); if (id == 27) return c * (0.86 + 0.22 * shNoise(uv * 0.9 + 5.0));
  return shMoreBase(id, uv, c);
}
`;
/** What the painted rooms and doors are made of, in each version of the station. */
const look = (home: boolean): string => {
  const put = home
    ? { WALL: 'vec3(0.6, 0.5, 0.36)', FLOOR: 'vec3(0.36, 0.2, 0.09)', WOOD: 'vec3(0.42, 0.24, 0.105)', DOORS: '(s < 0.45 ? vec3(0.036, 0.1, 0.057) : s < 0.62 ? vec3(0.27, 0.066, 0.03) : s < 0.77 ? vec3(0.055, 0.105, 0.15) : s < 0.9 ? vec3(0.42, 0.24, 0.1) : vec3(0.5, 0.36, 0.12))' }
    : { WALL: 'vec3(0.34, 0.32, 0.27)', FLOOR: 'vec3(0.17, 0.15, 0.13)', WOOD: 'vec3(0.34, 0.2, 0.1)', DOORS: '(s < 0.5 ? vec3(0.085, 0.15, 0.115) : s < 0.72 ? vec3(0.3, 0.17, 0.05) : s < 0.88 ? vec3(0.1, 0.15, 0.18) : vec3(0.28, 0.27, 0.23))' };
  return Object.entries(put).reduce((g, [k, v]) => g.replaceAll(`\${${k}}`, v), GLSL);
};

/** Lights a point: with its highlight close by, without from across the shaft, where nobody could tell. */
const DIRECT = 'if (shTwFar) reflectedLight.directDiffuse += max(0.0, dot(geometryNormal, directLight.direction)) * directLight.color * RECIPROCAL_PI * material.diffuseContribution; else RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);';
const LIGHT = /* glsl */ `vec3 shTwBounce = vec3(0.0); bool shTwFar = dot(vViewPosition, vViewPosition) > 100.0;
{
	vec3 q = vShPos - vec3(${f(CX)}, ${f(W.gardenY)}, ${f(CZ)}), nW = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
	float r = length(q.xz), a = atan(q.x, q.z), bay = floor(a / TW_D + 0.5), da = a - bay * TW_D, z = TW_R - r * cos(da), fl = floor((q.y + 0.02) / TW_H), h = q.y - fl * TW_H;
	bool inHome = z < -0.03 && uTwMode < 0.5, stairs = uTwMode > 0.5 && uTwMode < 1.5;
	if (!inHome && !stairs) { // the sun: how much of its glass is not behind the ring overhead
		vec2 to = -q.xz * min(1.0, ${f(W.sun.r * 0.55)} / max(r, 0.01)) ; vec3 toS = vec3(-q.x - to.x, ${f(W.sun.y)} - q.y, -q.z - to.y); float d2 = dot(toS, toS), vis = 1.0;
		if (z < ${f(W.wall - W.edge)} && fl < ${f(W.floors)} - 0.5) { float room = ${f(W.floorH - W.slab)} - h, dmin = toS.y * (${f(W.wall - W.edge)} - z) / max(room, 0.02); vis = clamp((r + ${f(W.sun.r)} - dmin) / ${f(2 * W.sun.r)}, 0.0, 1.0); }
		vis *= smoothstep(0.0, 1.2, toS.y); directLight.direction = mat3(viewMatrix) * (toS * inversesqrt(d2));
		if (vis > 0.0 && dot(geometryNormal, directLight.direction) > 0.0) { directLight.color = uTwSun.rgb * (vis * smoothstep(0.0, 0.5, toS.y * inversesqrt(d2)) / (1.0 + d2 / 2600.0)); directLight.visible = true; ${DIRECT} }
	}
	float lit = 0.0;
	for (int i = 0; i < 2; i++) { // the lamp by the door, and the one next door; indoors the lamp over the table; on the stairs the two nearest landings
		float b = bay + (i == 0 ? 0.0 : inHome || stairs ? 0.0 : da > 0.0 ? 1.0 : -1.0), y = fl * TW_H + 2.26, rl = TW_R - 0.24, reach = 4.4, p = 2.1;
		if (inHome) { if (i == 1) break; rl = TW_R + 2.35; reach = 6.5; p = 7.5; }
		if (stairs) { b = ${f(W.stairBay)}; rl = TW_R + 2.7; float n = (q.y - 2.35) / TW_H * 2.0; y = 2.35 + 0.5 * TW_H * (floor(n) + (i == 0 ? 0.0 : 1.0)); reach = 5.0; p = 3.0; }
		vec3 at = vec3(sin(b * TW_D) * rl, y, cos(b * TW_D) * rl);
		if (uTwMode > 1.5 && i == 1) { // in the middle: the posts of the garden, the lamps along each bridge
			if (q.y < 5.0) { float s = ${f((2 * Math.PI) / GARDEN.lamps.n)}, g = (floor(a / s - ${f(GARDEN.lamps.off)} + 0.5) + ${f(GARDEN.lamps.off)}) * s; at = vec3(sin(g) * ${f(GARDEN.lamps.r)}, 2.5, cos(g) * ${f(GARDEN.lamps.r)}); reach = 10.5; p = 15.0; }
			else { float k = floor((q.y + 0.35) / TW_H), g = (${f(W.bridgeFrom)} + ${f(W.bridgeStep)} * (${f(W.floors)} - k)) * TW_D; vec2 u = vec2(sin(g), cos(g)); at = vec3(u * clamp(dot(q.xz, u), 3.0, 11.6), 0.0).xzy; at.y = k * TW_H + 1.55; reach = 4.2; p = 1.7; }
		}
		vec3 toL = at - q; float d2 = dot(toL, toL), w = max(0.0, 1.0 - d2 / (reach * reach)); w *= w * p * uTwLamp;
		if (w <= 0.0) continue; lit += w / (d2 + 1.6); directLight.direction = mat3(viewMatrix) * (toL * inversesqrt(d2)); if (dot(geometryNormal, directLight.direction) <= 0.0) continue;
		directLight.color = vec3(1.0, 0.69, 0.39) * (w / (d2 + 0.16)); directLight.visible = true; ${DIRECT}
	}
	float under = z < 2.5 && !inHome && !stairs && fl < ${f(W.floors)} - 0.5 ? mix(0.3, 1.0, smoothstep(0.0, 2.7, z)) : 1.0, corner = 1.0 - 0.45 * exp(-max(z, 0.0) * 5.0) * exp(-h * 4.0) - 0.35 * exp(-max(z, 0.0) * 4.0) * exp(-(TW_H - h) * 1.6);
	shTwBounce = (inHome || stairs ? vec3(0.62, 0.42, 0.23) * uTwLamp * 0.9 : uTwAmb * under * (0.76 + 0.24 * clamp(q.y / ${f(W.sun.y)}, 0.0, 1.0)) * (1.0 + 0.12 * nW.y) * corner) + vec3(1.0, 0.66, 0.36) * lit * 0.42 + uShAmb * shNear;
	shNear = clamp(shNear + 0.35 * dot(shTwBounce, vec3(0.3333)), 0.0, 1.0);
}`;

/** `mode` 0: the shaft and its homes; 1: the stairs behind the wall; 2: the garden and what stands in the middle (no bay offsets). */
export const towerMore = (mode: 0 | 1 | 2, home: boolean): RigMore => ({
  key: `|tower${home ? 'Home' : ''}`, lamps: 2, glsl: `${LODGE.glsl.replace('vec3 shMore(', 'vec3 shMoreBase(')}\n${look(home)}`, light: LIGHT, ambient: 'shTwBounce', maps: '#if defined( USE_ENVMAP )\n  if (!shTwFar) radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * (0.1 + shNear);\n#endif', uv: 'shTwUv(vShUv, vSurf.z)',
  uniforms: { uShSky: sky, uTwSun: uSun, uTwAmb: uAmb, uTwDisc: uDisc, uTwLamp: uLamp, uTwMode: { value: mode } },
});
/** Door and window of a home, for whoever builds the panes. */
export const PANE = { door: DOOR, window: WINDOW } as const;

/** The sun keeps the station's hours; the lamps by the doors come up as it goes. Returns the air's colour. */
export function updateTowerSun(home: boolean, amber: number): readonly [number, number, number, number] {
  const { golden: g, night: n } = dayNight.state, d = Math.max(0, 1 - g - n), w = d + g + n, k = [d / w, g / w, n / w] as const;
  const mix = (a: readonly number[], b: readonly number[], c: readonly number[], i: number): number => k[0] * a[i]! + k[1] * b[i]! + k[2] * c[i]!;
  const E = home ? 1 : 0.78, S = [[6.0, 5.1, 3.7], [5.8, 3.0, 1.15], [0.42, 0.58, 1.0]] as const, A = [[1.12, 0.93, 0.65], [0.92, 0.52, 0.25], [0.15, 0.2, 0.33]] as const, L = [[3.3, 2.9, 2.25], [3.6, 1.45, 0.36], [0.34, 0.45, 0.7]] as const;
  const q = (i: number): number => 1 - amber * [0, 0.25, 0.6][i]!;
  uSun.value.set(mix(...S, 0) * E * q(0), mix(...S, 1) * E * q(1), mix(...S, 2) * E * q(2), k[0] + 0.6 * k[1] + 0.06 * k[2]);
  uAmb.value.set(mix(...A, 0) * E * q(0), mix(...A, 1) * E * q(1), mix(...A, 2) * E * q(2)); uDisc.value.set(mix(...L, 0) * q(0), mix(...L, 1) * q(1), mix(...L, 2) * q(2));
  uLamp.value = 0.82 * k[0] + 1.0 * k[1] + 0.78 * k[2];
  return [uAmb.value.x * 0.13 + 0.012, uAmb.value.y * 0.125 + 0.009, uAmb.value.z * 0.12 + 0.008, home ? 0.0105 : 0.014];
}
