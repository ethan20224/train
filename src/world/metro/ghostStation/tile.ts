import * as THREE from 'three';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { gaslit, type Rig } from './light';
import { EAST_X } from './plan';

/**
 * Glazed tile, computed per fragment instead of from textures: every tile has its own tone, tilt, glaze and wear, nothing repeats over the
 * 60 m, and the grout stays sharp at one metre. All patterns fade to their average when a tile gets smaller than a pixel or two.
 * uv is in metres: walls (run, height above the platform), vault (z, arc length from the crown), floor (world x, z).
 */
const HASH = /* glsl */ `
float gHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 gHash2(vec2 p) { return vec2(gHash(p), gHash(p + 37.17)); }
float gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float gFbm(vec2 p) { return 0.55 * gNoise(p) + 0.3 * gNoise(p * 2.7 + 5.1) + 0.15 * gNoise(p * 6.3 + 11.7); }
/** Tangent-space slope s (per uv axis) applied to a view-space normal, from the uv's own screen derivatives. */
vec3 gBend(vec3 n, vec2 s, vec2 uv) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(uv), uy = dFdy(uv);
  float det = ux.x * uy.y - ux.y * uy.x;
  if (abs(det) < 1e-14) return n;
  vec3 T = (px * uy.y - py * ux.y) / det, B = (py * ux.x - px * uy.x) / det;
  return normalize(n - s.x * normalize(T) - s.y * normalize(B));
}
/** Rounded tile edge: x = tile coverage (0 in the joint), yz = outward slope at the arris. d = distances to the four edges' nearest pair. */
vec3 gEdge(vec2 q, vec2 half_, float joint, float round_, float px) {
  vec2 e = half_ - abs(q) - joint * 0.5;
  float d = min(e.x, e.y);
  float cover = smoothstep(-px * 0.6, px * 0.6, d);
  float r = 1.0 - smoothstep(0.0, round_, d);
  vec2 dir = e.x < e.y ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y));
  return vec3(cover, dir * r * step(0.0, d));
}
vec3 gCol; vec2 gSlope; float gRough;
`;
const GROUT = 'vec3(0.20, 0.175, 0.14)';

/** 6 x 3 in cream wall tile in running bond, with green bands (rows counted from the platform). */
const WALL = /* glsl */ `
void gTile(vec2 uv, vec3 P) {
  const vec2 S = vec2(0.1545, 0.0785);
  float px = length(fwidth(uv));
  float row = floor(uv.y / S.y), sh = mod(row, 2.0) * 0.5;
  vec2 c = vec2(floor(uv.x / S.x + sh), row);
  vec2 q = vec2((uv.x / S.x + sh - c.x - 0.5) * S.x, (uv.y / S.y - row - 0.5) * S.y);
  float fine = 1.0 - smoothstep(0.25, 0.9, px / S.y);
  vec2 h = gHash2(c), h2 = gHash2(c + 91.7);
  vec3 e = gEdge(q, S * 0.5, 0.004, 0.007, px);
  float dirt = gFbm(uv * vec2(0.55, 0.8)), low = 1.0 - smoothstep(0.0, 0.9, uv.y);
  vec3 cream = vec3(0.74, 0.69, 0.57) * (0.9 + 0.2 * mix(0.5, h.x, fine)) * mix(vec3(1.0), vec3(1.0, 0.95, 0.84), h.y * fine);
  vec3 green = vec3(0.028, 0.105, 0.062) * (0.7 + 0.7 * mix(0.5, h.x, fine));
  float band = (row == 14.0 || row == 15.0 || row == 17.0 || row == 0.0 || row == 1.0 || (row >= 30.0 && P.x < ${(EAST_X + 0.1).toFixed(2)})) ? 1.0 : 0.0;
  vec3 t = mix(cream, green, band);
  // crazed, chipped or lost glaze, gathered in patches
  float age = smoothstep(0.56, 0.86, dirt);
  float lost = step(0.985 - 0.09 * age, h2.x) * fine, dull = step(0.9 - 0.3 * smoothstep(0.56, 0.86, gFbm(c * S * vec2(0.55, 0.8))), h2.y) * fine;
  t = mix(t, vec3(0.36, 0.25, 0.16) * (0.7 + 0.5 * h.x), lost);
  t *= 1.0 - 0.22 * dull;
  vec3 grime = mix(vec3(1.0), vec3(0.62, 0.52, 0.38), clamp(age * 0.7 + low * 0.35 * dirt, 0.0, 1.0));
  gCol = mix(${GROUT}, t, mix(0.91, e.x, fine)) * grime;
  gSlope = (e.yz * 0.55 + (h - 0.5) * 0.045 + (q / S) * 0.05) * fine * (1.0 - lost * 0.6);
  gRough = mix(0.85, 0.13 + 0.1 * h2.y + 0.24 * age + 0.4 * lost + 0.12 * dull, mix(0.95, e.x, fine)) + (1.0 - fine) * 0.12;
}`;

/** Guastavino vault: buff glazed tile laid herringbone on the diagonal, a green course beside every rib and along the springing. */
const VAULT = /* glsl */ `
void gTile(vec2 uv, vec3 P) {
  const float W = 0.105;
  float px = length(fwidth(uv));
  float fine = 1.0 - smoothstep(0.3, 1.0, px / W);
  float inBay = abs(fract((uv.x - ${G.zMin.toFixed(2)}) / ${G.bay.toFixed(1)}) - 0.5) * ${G.bay.toFixed(1)};
  float toRib = ${(G.bay / 2).toFixed(2)} - inBay - 0.2, toSpring = P.y - ${(G.springY + 0.12).toFixed(3)};
  float edge = min(toRib, toSpring);
  vec2 id, q, S; float border = 0.0;
  if (edge < 0.0 || (edge > 0.16 && edge < 0.24)) {
    // border courses along the rib or the springing
    bool rib = toRib < toSpring; float run = rib ? uv.y : uv.x;
    S = vec2(0.21, 0.08); id = vec2(floor(run / S.x), floor(edge / S.y) + (rib ? 50.0 : 90.0));
    q = vec2((fract(run / S.x) - 0.5) * S.x, (fract(edge / S.y) - 0.5) * S.y);
    if (rib) { q = q.yx; S = S.yx; }
    border = 1.0;
  } else {
    vec2 p = mat2(0.70710678, 0.70710678, -0.70710678, 0.70710678) * uv / W, c = floor(p);
    float m = mod(c.x - c.y, 4.0);
    vec2 o; if (m < 1.5) { o = vec2(c.x - m, c.y); S = vec2(2.0, 1.0); } else { o = vec2(c.x, m > 2.5 ? c.y : c.y - 1.0); S = vec2(1.0, 2.0); }
    q = (p - o - S * 0.5) * W; S *= W; id = o;
  }
  vec2 h = gHash2(id), h2 = gHash2(id + 53.3);
  vec3 e = gEdge(q, S * 0.5, 0.006, 0.01, px);
  float dirt = gFbm(uv * 0.7);
  vec3 buff = vec3(0.66, 0.53, 0.35) * (0.78 + 0.44 * mix(0.5, h.x, fine)) * mix(vec3(1.0), vec3(1.05, 0.9, 0.72), h.y * fine);
  vec3 green = vec3(0.03, 0.115, 0.066) * (0.65 + 0.8 * mix(0.5, h.x, fine));
  vec3 t = mix(buff, green, border);
  float lost = step(0.994 - 0.05 * smoothstep(0.62, 0.85, dirt), h2.x) * fine * (1.0 - border);
  t = mix(t, vec3(0.16, 0.115, 0.08), lost);
  // seventy years of gas soot, heaviest over the lamps, and old water marks
  float soot = smoothstep(2.6, 0.0, inBay) * smoothstep(-6.6, -4.4, P.y) * 0.4 + smoothstep(0.55, 0.85, dirt) * 0.3;
  gCol = mix(${GROUT} * 1.1, t, mix(0.9, e.x, fine)) * mix(vec3(1.0), vec3(0.5, 0.42, 0.33), soot);
  gSlope = (e.yz * 0.6 + (h - 0.5) * 0.085 + (q / W) * 0.03) * fine;
  if (border < 0.5) gSlope = mat2(0.70710678, -0.70710678, 0.70710678, 0.70710678) * gSlope;
  gRough = mix(0.88, 0.17 + 0.13 * h2.y + soot * 0.45 + lost * 0.6, mix(0.94, e.x, fine)) + (1.0 - fine) * 0.12;
}`;

/** Worn 1910 floor: small white hexagons, a dark double border, flowers at regular spacing, a path polished by feet. */
const floorCode = (platform: boolean): string => /* glsl */ `
void gTile(vec2 uv, vec3 P) {
  const float H = 0.044; const vec2 R = vec2(1.0, 1.7320508);
  float px = length(fwidth(uv)) / H;
  vec2 p = uv / H;
  vec2 a = mod(p, R) - R * 0.5, b = mod(p - R * 0.5, R) - R * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b, id = p - g;
  vec2 ag = abs(g);
  float d1 = ag.x, d2 = dot(ag, vec2(0.5, 0.8660254)), d = 0.5 - max(d1, d2) - 0.035;
  float fine = 1.0 - smoothstep(0.3, 0.95, px);
  float cover = smoothstep(-px * 0.6, px * 0.6, d);
  vec2 c = id * H; // centre of this hexagon, metres
  vec2 k = floor(id * 2.0 + 0.5);
  vec2 h = gHash2(k), h2 = gHash2(k + 17.9);
  vec3 white = vec3(0.70, 0.66, 0.56) * (0.86 + 0.24 * mix(0.5, h.x, fine));
  vec3 dark = vec3(0.030, 0.052, 0.040) * (0.8 + 0.6 * h.x);
  float ink = 0.0;
${platform ? `
  float e = min(min(c.x - ${(G.edgeX + 0.42).toFixed(3)}, ${EAST_X.toFixed(3)} - c.x), min(c.y - ${G.zMin.toFixed(2)}, ${G.zMax.toFixed(2)} - c.y));
  float s = min(c.x - ${(G.edgeX + 0.42).toFixed(3)}, ${EAST_X.toFixed(3)} - c.x) == e ? c.y : c.x;
  if ((e > 0.16 && e < 0.205) || (e > 0.52 && e < 0.565)) ink = 1.0;
  // key pattern between the two lines
  float u = mod(s, 0.62), v = (e - 0.225) / 0.275;
  if (v > 0.0 && v < 1.0) ink = (v < 0.17 || (v > 0.83 && u > 0.09)) || u < 0.055 || (u > 0.44 && v < 0.83 && u < 0.5) || (v > 0.42 && v < 0.6 && u > 0.2 && u < 0.5) || (u > 0.2 && u < 0.255 && v > 0.42) ? 1.0 : ink;
  vec2 per = vec2(22.0, 12.0 * 1.7320508), f = id - per * floor(id / per + 0.5);
  float fl = length(f);
  if (e > 0.8) ink = max(ink, fl < 0.2 ? 0.0 : fl < 1.2 ? 1.0 : 0.0);
  float path = smoothstep(2.6, 0.6, abs(P.x - 9.6 + 0.5 * sin(P.z * 0.13)));` : `
  float path = 0.6;`}
  float blot = gFbm(uv * 0.8), blot2 = gFbm(uv * 2.3 + 40.0);
  // lost tiles gather in patches; the bed shows through
  float lost = step(1.0 - 0.012 - 0.5 * smoothstep(0.70, 0.80, blot2), h2.x) * fine;
  vec3 t = mix(white, dark, ink);
  t = mix(t, vec3(0.17, 0.14, 0.105), lost);
  float grime = clamp(smoothstep(0.42, 0.8, blot) * 0.75 + (1.0 - path) * 0.25, 0.0, 1.0);
  gCol = mix(vec3(0.115, 0.095, 0.072), t, mix(mix(0.87, 0.8, grime), cover, fine)) * mix(vec3(1.0), vec3(0.55, 0.46, 0.35), grime);
  vec2 dir = d1 > d2 ? vec2(sign(g.x), 0.0) : sign(g) * vec2(0.5, 0.8660254);
  gSlope = (dir * (1.0 - smoothstep(0.0, 0.07, d)) * step(0.0, d) * 0.35 + (h - 0.5) * 0.035) * fine;
  gRough = mix(0.92, mix(0.46, 0.25, path) + 0.12 * h2.y + 0.34 * grime + 0.4 * lost, mix(0.9, cover, fine));
}`;

const CODE = { wall: WALL, vault: VAULT, platform: floorCode(true), floor: floorCode(false) } as const;
export type TilePattern = keyof typeof CODE;

export function tileMaterial(pattern: TilePattern, rig: Rig, env: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: `ghostTile_${pattern}_${rig}`, roughness: 0.3, metalness: 0, envMap: env, envMapIntensity: rig === 'hall' ? 1 : 0.55 });
  return gaslit(m, {
    rig, key: `tile:${pattern}`, pars: HASH + CODE[pattern],
    color: 'gTile(vGhUv, vGhPos);\ndiffuseColor.rgb = gCol;',
    normal: 'normal = gBend(normal, gSlope, vGhUv);',
    roughness: 'roughnessFactor = clamp(gRough, 0.08, 1.0);',
  });
}

/**
 * Everything that is not tile, in one material: vertex colour, and `aSurf` = (roughness, metalness, grain, seed). Grain 1 is sawn or
 * varnished wood with its boards running along uv.y, 2 is woven cloth, 3 is mottled stone or plaster; a colour above 1.2 is a flame.
 */
const PROP = HASH + /* glsl */ `
void gProp(vec2 uv, inout vec3 c, inout float rough, inout vec2 slope) {
  float px = length(fwidth(uv)), k = vSurf.z;
  slope = vec2(0.0);
  if (k > 0.5 && k < 1.5) {
    float s = vSurf.w * 91.0, near = 1.0 - smoothstep(0.004, 0.02, px);
    float g = gFbm(vec2(uv.x * 46.0 + s + 1.6 * gNoise(uv * vec2(2.0, 0.8) + s), uv.y * 1.7 + s));
    c *= 0.72 + 0.56 * mix(0.5, g, 0.35 + 0.65 * near);
    rough += (g - 0.5) * 0.18; slope = vec2(g - 0.5, 0.0) * 0.07 * near;
  } else if (k > 1.5 && k < 2.5) {
    float near = 1.0 - smoothstep(0.0012, 0.004, px);
    vec2 w = sin(uv * 1400.0); float fold = gFbm(uv * 5.0 + vSurf.w * 40.0);
    c *= 0.82 + 0.3 * fold + 0.12 * w.x * w.y * near; slope = (vec2(gNoise(uv * 9.0 + 3.0), gNoise(uv * 9.0 + 71.0)) - 0.5) * 0.3;
  } else if (k > 2.5) {
    float g = gFbm(uv * 3.1 + vSurf.w * 17.0); c *= 0.72 + 0.5 * g; rough += (g - 0.5) * 0.25;
  } else {
    float g = gFbm(uv * 7.0 + vSurf.w * 23.0); c *= 0.88 + 0.22 * g; rough += (g - 0.45) * 0.22;
  }
}
vec2 gPropSlope; float gPropRough; float gFlame;`;

export function propMaterial(rig: Rig, env: THREE.Texture, car = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: `ghostProps_${rig}${car ? '_car' : ''}`, vertexColors: true, roughness: 1, metalness: 0, envMap: env, envMapIntensity: rig === 'hall' ? 1 : 0.6 });
  return gaslit(m, {
    rig, car, key: 'props', pars: PROP,
    color: `gFlame = step(1.2, max(vColor.r, max(vColor.g, vColor.b))); gPropRough = vSurf.x;
vec3 ghC = vColor.rgb; gProp(vGhUv, ghC, gPropRough, gPropSlope); diffuseColor.rgb = ghC * (1.0 - gFlame);`,
    normal: 'normal = gBend(normal, gPropSlope, vGhUv); totalEmissiveRadiance += vColor.rgb * gFlame;',
    roughness: 'roughnessFactor = clamp(gPropRough, 0.06, 1.0); metalnessFactor = vSurf.y;',
  });
}
