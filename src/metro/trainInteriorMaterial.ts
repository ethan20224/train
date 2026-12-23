// The one material of everything soft, bent, laid or printed inside a metro train. Same program for all four designs: a design only changes
// uniform values. Surface patterns come from metre-scaled uv; the saloon's own light lines are evaluated analytically (no three.js lights).
import * as THREE from 'three';

export interface InteriorLight {
  /** Light lines along the car: distance either side of the axis and height (m above the rail). */
  line: readonly [number, number];
  color: readonly [number, number, number];
  /** Strength of the direct light, of the bounce, and of the reflections of the lines. */
  gain: number; bounce: number; glint: number;
}
export interface InteriorUniforms { uInLine: { value: THREE.Vector4 }; uInCol: { value: THREE.Color }; uInGlint: { value: number }; uInStyle: { value: number } }

const PARS = /* glsl */ `
uniform vec4 uInLine; uniform vec3 uInCol; uniform float uInGlint; uniform float uInStyle; uniform sampler2D uInNoise;
varying vec4 vInS; varying vec2 vInUv; varying vec3 vInP; varying vec3 vInW; varying vec3 vInLat;
float inRough = 0.8, inMetal = 0.0, inGlow = 0.0, inSheen = 0.0;
/** Metres one pixel spans. Most of an 80 m saloon is far away and drawn over: fine noise is skipped where it could not be seen. */
float inPx = 1.0;
float inHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float inNoise(vec2 p) { vec2 i = floor(p), f = fract(p); return textureLod(uInNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r; }
float inFbm(vec2 p) { float n = inNoise(p); return inPx > 0.006 ? 0.225 + 0.55 * n : 0.55 * n + 0.3 * inNoise(p * 2.7 + 7.1) + 0.15 * inNoise(p * 7.3 + 3.7); }
float inSq(float x) { return x * x; }
/** Distance to the nearest piped seam of a pad: the rolled ends, and two lines across it. */
float inSeam(vec2 p) { return min(abs(vInS.y - abs(p.x)), min(abs(p.y - vInS.z), abs(p.y - vInS.w))); }
/** Fluting: distance from the middle of a channel, 0..1. */
float inFlute(vec2 p) { float n = max(1.0, floor(vInS.y * 2.0 / 0.115 + 0.5)); return abs(fract((p.x / max(vInS.y, 0.01) * 0.5 + 0.5) * n) - 0.5) * 2.0; }
/** Relief of the stuffed surfaces and panels (m). */
float inHeight(int k, vec2 p) {
  if (k >= 1 && k <= 4) {
    float d = inSeam(p), h = 0.0034 * sqrt(max(0.0, 1.0 - inSq(d / 0.0052))) - 0.0022 * exp(-inSq((d - 0.0085) / 0.0035));
    if ((k == 2 || k == 4) && abs(p.x) < vInS.y && p.y > vInS.z && p.y < vInS.w) h += 0.0075 * (1.0 - pow(inFlute(p), 5.0)) * smoothstep(0.006, 0.03, d);
    if (k >= 3) h += 0.0008 * inNoise(p * vec2(26.0, 17.0));
    return h;
  }
  if (k == 8) { // framed panel: a fine raised moulding inside the edge
    float e = min(vInS.y - abs(p.x), vInS.z - abs(p.y));
    return vInS.y <= 0.0 ? 0.0 : 0.0045 * smoothstep(0.03, 0.034, e) * (1.0 - smoothstep(0.044, 0.05, e)) - 0.002 * smoothstep(0.05, 0.053, e);
  }
  if (k == 12) return 0.0022 * smoothstep(0.35, 0.5, abs(fract(p.y / 0.024) - 0.5));
  return 0.0;
}
vec3 inSurface(int k, vec2 p, vec3 c) {
  float px = max(length(fwidth(p)), 1e-5); inPx = px;
  if (k == 1 || k == 2) { // wool: two-tone twill, corded piping
    float near = smoothstep(0.0022, 0.0006, px), d = inSeam(p);
    float tw = 0.5 + 0.5 * sin((p.x + p.y) * 2300.0), cross2 = 0.5 + 0.5 * sin((p.x - p.y) * 1150.0);
    c *= 0.84 + 0.3 * inFbm(p * 9.0);
    if (px < 0.005) c *= 1.0 + 0.18 * (inNoise(p * 420.0) - 0.5) * smoothstep(0.005, 0.001, px);
    c *= mix(1.0, 0.74 + 0.4 * tw * (0.6 + 0.4 * cross2), near);
    if (k == 2 && abs(p.x) < vInS.y && p.y > vInS.z && p.y < vInS.w) c *= 1.0 - 0.42 * pow(inFlute(p), 9.0);
    float cord = smoothstep(0.0058 + px, 0.0046, d);
    c = mix(c * (1.0 - 0.4 * exp(-inSq((d - 0.0085) / 0.004))), c * (uInStyle < 0.5 ? 1.7 : uInStyle > 2.5 ? 3.2 : 0.55), cord);
    inRough = 0.94; inSheen = 1.0;
  } else if (k == 3 || k == 4) { // leather: grain, soft creases, saddle stitch beside the piping
    float near = smoothstep(0.0024, 0.0006, px), d = inSeam(p), g = px < 0.0024 ? inNoise(p * 620.0) * 0.6 + inNoise(p * 1250.0) * 0.4 : 0.5;
    float wear = inFbm(p * 5.0 + 3.0);
    c *= 0.76 + 0.42 * wear; c *= 1.0 + 0.24 * (g - 0.5) * near;
    if (k == 4 && abs(p.x) < vInS.y && p.y > vInS.z && p.y < vInS.w) c *= 1.0 - 0.55 * pow(inFlute(p), 9.0);
    c *= 1.0 - 0.45 * exp(-inSq((d - 0.0085) / 0.004));
    float along = abs(vInS.y - abs(p.x)) < min(abs(p.y - vInS.z), abs(p.y - vInS.w)) ? p.y : p.x;
    float st = smoothstep(0.0013, 0.0006, abs(d - 0.0165)) * step(0.32, fract(along / 0.0085)) * near;
    c = mix(c, vec3(0.36, 0.2, 0.09), 0.8 * st);
    inRough = 0.4 + 0.2 * wear + 0.12 * (g - 0.5) * near;
  } else if (k == 5) { // poured terrazzo: chips in a pale ground, a lighter lane between two inlays in the line's colour
    vec2 q = vInP.xz; float z = abs(q.y), n = inFbm(q * 2.0);
    c *= 0.92 + 0.12 * n;
    for (int i = px < 0.009 ? 0 : 2; i < 2; i++) {
      float s = i == 0 ? 0.021 : 0.009; vec2 g = q / s + float(i) * 17.3, id = floor(g), f = fract(g) - 0.5; float r = inHash(id), a = r * 6.28;
      vec2 o = (vec2(inHash(id + 3.1), inHash(id + 8.7)) - 0.5) * 0.5; f = mat2(cos(a), -sin(a), sin(a), cos(a)) * (f - o);
      float chip = 1.0 - smoothstep(0.17, 0.17 + max(0.05, px / s), max(abs(f.x) * (0.7 + r), abs(f.y) + 0.35 * f.x));
      vec3 t = r < 0.35 ? c * 0.52 : r < 0.6 ? c * 1.35 : r < 0.75 ? vec3(0.17, 0.2, 0.25) : c * vec3(0.9, 0.74, 0.6);
      c = mix(c, t, chip * 0.42 * smoothstep(s * 1.2, s * 0.3, px) * (uInStyle > 2.5 ? smoothstep(0.009, 0.004, px) : 1.0));
    }
    c *= mix(0.8, 1.08, smoothstep(0.352, 0.348, z));
    c = mix(c, uInStyle > 2.5 ? vec3(0.0, 0.13, 0.062) : vec3(0.03, 0.09, 0.3), smoothstep(0.007 + px, 0.006, abs(z - 0.36)));
    c *= 1.0 - 0.35 * smoothstep(0.0025 + px, 0.0015, abs(fract(q.x / 1.6) - 0.5) * 1.6);
    inRough = 0.24 + 0.14 * n;
  } else if (k == 6) { // runner: woven pile with a figured border and a narrow gold line
    vec2 q = vInP.xz; float z = abs(q.y), near = smoothstep(0.004, 0.0012, px), far = smoothstep(0.03, 0.006, px);
    float pile = px < 0.004 ? inNoise(q * 330.0) : 0.5, b = 0.4 - z;
    c *= 0.86 + 0.26 * inFbm(q * 6.0) + 0.3 * (pile - 0.5) * near;
    vec2 m = abs(fract(q / vec2(0.16, 0.16)) - 0.5);
    float lattice = smoothstep(0.018 + px * 4.0, 0.008, abs(m.x + m.y - 0.5)), dotm = smoothstep(0.09 + px * 4.0, 0.06, length(m));
    c *= 1.0 + (uInStyle > 1.5 ? 0.75 : 0.45) * max(lattice, dotm) * far * step(0.09, b);
    float key = step(0.5, fract(q.x / 0.05)) * step(0.045, b) * step(b, 0.065);
    vec3 gold = uInStyle > 1.5 ? vec3(0.3, 0.17, 0.055) : vec3(0.36, 0.3, 0.17);
    c = mix(c, gold, max(smoothstep(px, 0.0, abs(b - 0.03) - 0.005), max(smoothstep(px, 0.0, abs(b - 0.08) - 0.004), key * far)) * 0.85);
    c *= mix(0.45, 1.0, smoothstep(0.0, 0.012, b));
    inRough = 0.97; inSheen = 0.6;
  } else if (k == 7) { inMetal = 1.0; inRough = 0.27 + 0.07 * (px < 0.003 ? inNoise(vec2(p.x * 900.0, p.y * 9.0)) : 0.5); }
  else if (k == 8) { // figured veneer, book-matched, shellacked
    vec2 q = vec2(abs(p.x), p.y) * vec2(1.0, 0.28) + floor(vInP.x) * 3.7;
    float w = inFbm(q * vec2(9.0, 7.0)), g = inFbm(vec2(q.x * 90.0 + w * 14.0, q.y * 9.0)), e = min(vInS.y - abs(p.x), vInS.z - abs(p.y));
    c *= 0.5 + 1.15 * mix(w, g, 0.6);
    if (vInS.y > 0.0) { c *= 1.0 - 0.5 * smoothstep(0.004 + px, 0.0, e); c = mix(c, vec3(0.34, 0.18, 0.07), 0.9 * smoothstep(0.0022 + px, 0.0012, abs(e - 0.062))); }
    inRough = 0.26 + 0.12 * g;
  } else if (k == 9) { vec4 t = texture2D(map, vInUv); c = t.rgb * 0.62; inRough = 0.35; inGlow = 0.3; }
  else if (k == 10) { c *= 0.97 + 0.05 * inNoise(p * 3.0); inRough = 0.32; }
  else if (k == 11) { // timber blocks laid in a herringbone
    vec2 q = vInP.xz / 0.075; q = vec2(q.x + q.y, q.y - q.x) * 0.70710678;
    vec2 i = floor(q); float s = mod(i.x - i.y, 8.0); bool flat2 = s < 4.0;
    vec2 cell = flat2 ? vec2(i.x - s, i.y) : vec2(i.x, i.y - (7.0 - s)), f = q - cell, sz = flat2 ? vec2(4.0, 1.0) : vec2(1.0, 4.0);
    vec2 ed = min(f, sz - f) * 0.075; float r = inHash(cell + 11.0), gr = inFbm((flat2 ? f : f.yx) * vec2(0.5, 7.0) + r * 40.0), fade = smoothstep(0.03, 0.008, px);
    c *= mix(1.0, (0.62 + 0.55 * r) * (0.78 + 0.45 * gr) * (1.0 - 0.6 * smoothstep(0.0012 + px, 0.0004, min(ed.x, ed.y))), fade);
    inRough = 0.3 + 0.14 * r;
  } else if (k == 12) { inMetal = 0.9; inRough = 0.4; c *= 0.65 + 0.5 * smoothstep(0.3, 0.5, abs(fract(p.y / 0.024) - 0.5)); }
  return c;
}`;

/** Light of the saloon on a point: two long lines overhead, bounce off the floor and walls, shade low down between the seats. */
const LIGHT = /* glsl */ `{
  vec3 N = normalize((vec4(normal, 0.0) * viewMatrix).xyz), V = normalize(cameraPosition - vInW), R = reflect(-V, N), lat = normalize(vInLat);
  float nz = dot(N, lat), rz = dot(R, lat), E = 0.0, S = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 d = vec2((i == 0 ? uInLine.x : -uInLine.x) - vInP.z, uInLine.y - vInP.y); float l = max(length(d), 0.12);
    E += max(0.0, (nz * d.x + N.y * d.y) / l) / l;
    if (R.y > 0.02) { float dist = max(d.y, 0.0) / R.y, w = 0.035 + inRough * inRough * dist * 1.3, q = (rz / R.y * d.y - d.x) / w; S += exp(-q * q * R.y * R.y) * 0.035 / w * smoothstep(0.02, 0.12, R.y) * step(0.0, d.y); }
  }
  float shade = mix(0.42, 1.0, smoothstep(0.0, 0.75, vInP.y - 1.1 + 0.55 * step(0.9, N.y))), nv = clamp(dot(N, V), 0.0, 1.0), fr = pow(1.0 - nv, 5.0);
  vec3 lit = uInCol * (uInLine.z * E + uInLine.w * (0.62 + 0.38 * N.y)) * shade, base = diffuseColor.rgb;
  totalEmissiveRadiance += base * (1.0 - 0.82 * inMetal) * lit * (1.0 + inSheen * 0.9 * pow(1.0 - nv, 3.0)) + base * inGlow;
  totalEmissiveRadiance += mix(vec3(0.045 + 0.6 * fr * (1.0 - inRough)), base, inMetal) * uInCol * S * uInGlint * shade * (1.0 - 0.85 * inSheen);
}`;

let noise: THREE.DataTexture | null = null;
/** Tiling random values: one filtered fetch per octave instead of four hashes. */
function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const d = new Uint8Array(256 * 256); let s = 1941;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s >> 8; }
  noise = new THREE.DataTexture(d, 256, 256, THREE.RedFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = noise.minFilter = THREE.LinearFilter; noise.needsUpdate = true;
  return noise;
}

export function createInteriorMaterial(signs: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'metroTrainUpholstery', vertexColors: true, map: signs, roughness: 1, metalness: 0 });
  const u: InteriorUniforms = { uInLine: { value: new THREE.Vector4() }, uInCol: { value: new THREE.Color() }, uInGlint: { value: 1 }, uInStyle: { value: 0 } };
  m.userData.interior = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uInNoise: { value: noiseTexture() } });
    const put = (src: string, at: string, code: string): string => { if (!src.includes(at)) throw new Error(`trainInteriorMaterial: ${at} missing`); return src.replace(at, () => code); };
    s.vertexShader = put(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aSurf;\nvarying vec4 vInS; varying vec2 vInUv; varying vec3 vInP; varying vec3 vInW; varying vec3 vInLat;');
    s.vertexShader = put(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvInS = aSurf; vInUv = uv; vInP = position; vInW = (modelMatrix * vec4(position, 1.0)).xyz; vInLat = mat3(modelMatrix) * vec3(0.0, 0.0, 1.0);');
    let f = put(s.fragmentShader, '#include <map_pars_fragment>', `#include <map_pars_fragment>\n${PARS}`);
    f = put(f, '#include <map_fragment>', '');
    f = put(f, '#include <color_fragment>', 'int inK = int(vInS.x + 0.5);\ndiffuseColor.rgb = inSurface(inK, vInUv, vColor.rgb);');
    f = put(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(inRough, 0.08, 1.0);');
    f = put(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = inMetal;');
    f = put(f, '#include <normal_fragment_maps>', `if (inK <= 4 || inK == 8 || inK == 12) {
  vec2 dx = dFdx(vInUv), dy = dFdy(vInUv); float keep = smoothstep(0.008, 0.0015, max(length(dx), length(dy)));
  if (keep > 0.0) {
  float h0 = inHeight(inK, vInUv);
  vec2 dh = vec2(inHeight(inK, vInUv + dx) - h0, inHeight(inK, vInUv + dy) - h0) * keep;
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
  vec3 b = abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2);
  if (dot(b, b) > 1e-24) normal = normalize(b);
  }
}`);
    f = put(f, '#include <emissivemap_fragment>', LIGHT);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'metroTrainInterior';
  return m;
}

export function applyInteriorLight(m: THREE.MeshStandardMaterial, l: InteriorLight, style: 0 | 1 | 2 | 3): void {
  const u = m.userData.interior as InteriorUniforms;
  u.uInLine.value.set(l.line[0], l.line[1], l.gain, l.bounce); u.uInCol.value.setRGB(...l.color); u.uInGlint.value = l.glint; u.uInStyle.value = style;
}
