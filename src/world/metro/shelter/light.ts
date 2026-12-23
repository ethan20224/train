import * as THREE from 'three';
import { stripDirectionalBlock, stripBlock } from '../../../lighting/sunMask';

/**
 * Light for the sealed rooms of the shelter. No three.js lights (they would join every material's light loop and recompile the world), as in
 * the Ghost Station: the material drops the scene's sun, sky and probe, which cannot reach rooms in the rock, and evaluates its own lamps
 * with the full standard BRDF. A lamp is a segment (a point when both ends agree), so line lights are one lamp. One program for all rooms.
 */
/** `cut`: a shaded lamp only shines down, inside this cosine from the vertical (0 or absent = bare bulb). */
export interface Lamp { a: readonly [number, number, number]; b?: readonly [number, number, number]; color: readonly [number, number, number]; power: number; reach: number; cut?: number; /** daylight of a light-box window: colour and strength follow the station's day and night (refuge.ts) */ sky?: boolean }
/** Patterns and lamps on top of the shared material, for one version of the refuge (lodge/patterns.ts). `glsl` defines `vec3 shMore(int id, vec2 uv, vec3 c)`; `shGlow` is light the surface gives off. */
export interface RigMore {
  key: string; lamps: number; glsl: string; uniforms: Readonly<Record<string, THREE.IUniform>>;
  /** For places lit by more than a list of lamps (tower/light.ts): GLSL run after the lamps with `RE_Direct` at hand, the bounce light that goes with it, and the pattern's uv. */
  light?: string; ambient?: string; uv?: string;
  /** Reflections of the surroundings, in place of the usual look-up. */
  maps?: string;
}
export interface Rig {
  material: THREE.MeshStandardMaterial;
  /** Another material under the same lamps (for one with a hook of its own). */
  clone(extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial;
  /** The same light on printed or painted lettering (`map` in the part's own uv, transparent where unpainted). */
  print(map: THREE.Texture): THREE.MeshStandardMaterial;
  /** Scale lamp `i` (0 = out), optionally retint it. */
  set(i: number, k: number, color?: readonly [number, number, number]): void;
  /** Move lamp `i` (a cabin's). */
  place(i: number, x: number, y: number, z: number): void;
  /** Bounce light of the room. */
  ambient(r: number, g: number, b: number): void;
  /** Air of the room. */
  haze(r: number, g: number, b: number, density: number): void;
}
const MAX = 8;
export const OIL = [1, 0.6, 0.27] as const, WARM = [1, 0.79, 0.55] as const, AMBER = [1, 0.5, 0.16] as const;

const loop = (n: number): string => /* glsl */ `IncidentLight directLight;
	float shNear = 0.0;
	for (int i = 0; i < ${n}; i++) {
		if (uShA[i].w <= 0.0) continue;
		vec3 ab = uShB[i].xyz - uShA[i].xyz;
		float t = dot(ab, ab) > 0.0 ? clamp(dot(vShPos - uShA[i].xyz, ab) / dot(ab, ab), 0.0, 1.0) : 0.0;
		vec3 toL = uShA[i].xyz + ab * t - vShPos;
		float d2 = dot(toL, toL), w = max(0.0, 1.0 - d2 / (uShB[i].w * uShB[i].w));
		if (w <= 0.0) continue;
		w *= w * uShA[i].w;
		shNear += w / (d2 + 3.0);
		if (uShC[i].w > 0.0) w *= 0.05 + 0.95 * smoothstep(uShC[i].w - 0.24, uShC[i].w + 0.2, toL.y * inversesqrt(d2)); // the rim's penumbra is soft, and the room gives some back
		directLight.direction = mat3(viewMatrix) * (toL * inversesqrt(d2));
		if (dot(geometryNormal, directLight.direction) <= 0.0) continue;
		directLight.color = uShC[i].rgb * (w / (d2 + 0.12));
		directLight.visible = true;
		RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
	}
	shNear = shNear / (shNear + 0.55);`;

/** Marker lines other passes look for (lighting/lightSkip.ts strips the local light blocks of materials no hall lamp can reach). */
const STUBS = ['#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )'] as const;
function lightsBegin(n: number, more?: RigMore): string {
  let c = stripDirectionalBlock(THREE.ShaderChunk.lights_fragment_begin);
  for (const m of [...STUBS, '#if ( NUM_HEMI_LIGHTS > 0 )', '#if defined( USE_LIGHT_PROBES )']) c = stripBlock(c, m);
  const amb = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
  if (!c.includes('IncidentLight directLight;') || !c.includes(amb)) throw new Error('shelter/light: lights_fragment_begin changed');
  return `${c.replace('IncidentLight directLight;', () => `${loop(n)}\n${more?.light ?? ''}`).replace(amb, () => `vec3 irradiance = ${more?.ambient ?? 'uShAmb * (0.12 + shNear) * (0.8 + 0.2 * (vec4(geometryNormal, 0.0) * viewMatrix).y)'};`)}\n${STUBS.map((m) => `${m}\n#endif`).join('\n')}\n`;
}

const pars = (n: number, more = ''): string => /* glsl */ `
uniform vec4 uShA[${n}]; uniform vec4 uShB[${n}]; uniform vec4 uShC[${n}]; uniform vec3 uShAmb;
varying vec3 vShPos; varying vec4 vSurf; varying vec2 vShUv;
float shH = 0.0, shRough = 0.0;
float shHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float shNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float shFbm(vec2 p) { return 0.55 * shNoise(p) + 0.3 * shNoise(p * 2.7 + 7.1) + 0.15 * shNoise(p * 7.3 + 3.7); }
${more}/** Colour factor, height (m) and roughness offset of the pattern at uv (metres). */
vec3 shPattern(int id, vec2 uv, vec3 c) {
  float px = max(length(fwidth(uv)), 1e-5), foot = uv.y > -1.0 ? uv.y : 9.0; // height over the floor, for what is mapped that way
  if (id == 1) { // hand-made brick in lime mortar
    vec2 g = vec2(uv.x / 0.235, uv.y / 0.077); float row = floor(g.y); g.x += 0.5 * mod(row, 2.0) + 0.06 * shHash(vec2(row, 3.0));
    vec2 id2 = floor(g), f = fract(g); float h = shHash(id2), h2 = shHash(id2 + 17.0);
    vec2 e = min(f, 1.0 - f) * vec2(0.235, 0.077) - 0.0055 - 0.0025 * shNoise(uv * 60.0);
    float w = max(px * 0.7, 0.0022), face = smoothstep(-w, w, min(e.x, e.y)), n = shFbm(uv * 23.0);
    vec3 b = c * (0.6 + 0.75 * h) * (0.78 + 0.45 * n); b = mix(b, b * vec3(0.5, 0.5, 0.56), step(0.86, h2)); b = mix(b, b * vec3(1.35, 1.12, 0.95), step(h2, 0.12));
    float soot = shFbm(uv * 0.55 + 4.0); vec3 m = vec3(0.21, 0.175, 0.135) * (0.7 + 0.5 * n);
    shH = (face * (0.0045 + 0.0015 * h) + 0.0016 * n * face) * smoothstep(0.03, 0.008, px); shRough = -0.14 * step(0.8, h) * face;
    c = mix(m, b, face) * (0.62 + 0.62 * soot);
    c = mix(c, vec3(0.62, 0.58, 0.5) * 0.5, 0.42 * smoothstep(0.66, 0.86, shFbm(uv * vec2(1.3, 0.8) + 21.0)));   // lime bloom
  } else if (id == 2) { // honed limestone
    float n = shFbm(uv * 3.1), g = shNoise(uv * 140.0); c *= 0.93 + 0.1 * n + 0.035 * (g - 0.5); shRough = 0.05 * (g - 0.5);
  } else if (id == 3) { // brushed metal
    float s = shNoise(vec2(uv.x * 4.0, uv.y * 900.0)); float k = smoothstep(0.004, 0.0008, px); shRough = 0.12 * (s - 0.5) * k; c *= 1.0 + 0.08 * (s - 0.5) * k;
  } else if (id == 4) { // hand-laid enamel or varnish: slight tone, brush pull, grime in the lows
    float n = shFbm(uv * 1.7 + 2.0), s = shNoise(vec2(uv.x * 9.0, uv.y * 130.0)); c *= 0.9 + 0.16 * n + 0.03 * (s - 0.5); shRough = 0.12 * (n - 0.4); shH = 0.00012 * s * smoothstep(0.006, 0.001, px);
  } else if (id == 5) { // worn stone tread: pale polished middle
    float n = shFbm(uv * 9.0), g = shNoise(uv * 85.0); c *= 0.74 + 0.36 * n + 0.1 * (g - 0.5); shRough = 0.1 * (n - 0.5); shH = 0.0012 * n * smoothstep(0.02, 0.004, px);
  } else if (id == 6) { // waxed linoleum sheets
    vec2 f = abs(fract(uv / vec2(1.83, 1.83)) - 0.5) * 1.83; float j = smoothstep(max(px, 0.002), 0.0, 0.915 - max(f.x, f.y));
    float n = shFbm(uv * 14.0); c *= (0.85 + 0.3 * n) * (1.0 - 0.6 * j); shRough = 0.1 * (shFbm(uv * 0.9) - 0.4) + 0.3 * j;
  } else if (id == 7) { // woven cloth
    vec2 q = uv * 1300.0; float k = smoothstep(0.0009, 0.0003, px), w = 0.5 + 0.5 * sin(q.x) * sin(q.y); c *= (0.86 + 0.2 * shFbm(uv * 6.0)) * mix(1.0, 0.82 + 0.3 * w, k);
  } else if (id == 8) { // polished limestone slabs, 1.2 m, fine joints
    vec2 g = uv / 1.2, id2 = floor(g), f = abs(fract(g) - 0.5) * 1.2; float j = smoothstep(max(px, 0.0025), 0.0, 0.6 - max(f.x, f.y));
    float n = shFbm(uv * 2.3 + id2 * 5.3); c *= (0.88 + 0.12 * n + 0.07 * (shHash(id2) - 0.5)) * (1.0 - 0.32 * j); shRough = 0.08 * (n - 0.5) + 0.3 * j;
  } else if (id == 9) { // board-formed concrete: horizontal boards 0.115 m, lifts of 1.5 m, plugged form-tie holes with rust weeping from some
    float row = floor(uv.y / 0.115), fy = fract(uv.y / 0.115), h = shHash(vec2(row, floor((uv.x + 1.7 * shHash(vec2(row, 5.0))) / 2.6)));
    float fx = fract((uv.x + 1.7 * shHash(vec2(row, 5.0))) / 2.6) * 2.6, e = min(min(fy, 1.0 - fy) * 0.115, min(fx, 2.6 - fx)), k = smoothstep(0.014, 0.003, px);
    float grain = shNoise(vec2(uv.x * 5.0 + 31.0 * h, uv.y * 150.0)) * k + 0.5 * (1.0 - k), n = shFbm(uv * 1.35 + 9.0), m = shFbm(uv * 7.0);
    float fin = smoothstep(0.0045 + px, 0.0, e), lift = smoothstep(0.012 + px, 0.0, abs(fract(uv.y / 1.5 + 0.5) - 0.5) * 1.5);
    c *= (0.86 + 0.17 * h * k + 0.085 * (1.0 - k)) * (0.6 + 0.76 * n) * (0.94 + 0.12 * grain) * (0.82 + 0.34 * m) * (1.0 - 0.32 * lift);
    shH = (0.0016 * h + 0.0009 * grain + 0.0022 * fin - 0.0014 * lift + 0.0006 * m) * smoothstep(0.03, 0.008, px); shRough = 0.08 * (m - 0.5);
    vec2 cell = vec2(floor(uv.x / 1.2), floor(uv.y / 0.75)), t = vec2((fract(uv.x / 1.2) - 0.5) * 1.2, (fract(uv.y / 0.75) - 0.5) * 0.75); float r = length(t), th = shHash(cell + 3.0);
    c *= 1.0 - 0.72 * smoothstep(0.0165 + px, 0.0135 - px * 0.5, r); shH -= 0.006 * smoothstep(0.02, 0.013, r) * k; c *= 1.0 - 0.13 * smoothstep(0.05, 0.02, r);
    float weep = smoothstep(0.022, 0.0, abs(t.x + 0.012 * (shNoise(vec2(uv.y * 6.0, th * 40.0)) - 0.5))) * step(0.0, -t.y) * smoothstep(0.37, 0.0, -t.y) * step(0.62, th);
    c = mix(c, vec3(0.16, 0.07, 0.03), 0.5 * weep);
    c = mix(c, vec3(0.42, 0.4, 0.36), 0.38 * smoothstep(0.68, 0.84, shFbm(uv * vec2(2.4, 0.55) + 40.0)));    // lime run down the face
    float damp = smoothstep(0.62, 0.0, foot + 0.55 * (shFbm(uv * vec2(1.6, 0.4) + 3.0) - 0.5)); c *= 1.0 - 0.36 * damp; shRough -= 0.2 * damp;
  } else if (id == 10) { // gloss paint over that concrete: boards still telegraph through, chipped low down and where chairs knock
    float row = floor(uv.y / 0.115), fy = fract(uv.y / 0.115), e = min(fy, 1.0 - fy) * 0.115, n = shFbm(uv * 1.9 + 5.0), f = shFbm(uv * 16.0 + 3.0);
    shH = (0.0013 * smoothstep(0.006, 0.0, e) + 0.0008 * shHash(vec2(row, 2.0))) * smoothstep(0.02, 0.006, px); c *= (0.8 + 0.36 * n) * (0.95 + 0.1 * shHash(vec2(row, 9.0)));
    float chip = smoothstep(0.0, 0.03, f * (0.72 + 0.5 * n) + 0.13 * smoothstep(0.32, 0.0, foot) + 0.05 * smoothstep(0.12, 0.0, abs(uv.y - 0.82)) - 0.69);
    c = mix(c, vec3(0.27, 0.25, 0.215) * (0.7 + 0.5 * f), chip); shRough = 0.1 * (n - 0.4) + 0.45 * chip; shH -= 0.0009 * chip; c *= 1.0 - 0.34 * smoothstep(0.24, 0.0, foot + 0.12 * (n - 0.5));
  } else if (id == 11) { // trowelled floor, sealed long ago: worn paths, joints every 3 m, old damp
    float n = shFbm(uv * 0.8 + 2.0), m = shFbm(uv * 5.0), g = shNoise(uv * 160.0) * smoothstep(0.006, 0.001, px) + 0.5 * (1.0 - smoothstep(0.006, 0.001, px));
    vec2 j = abs(fract(uv / 3.0) - 0.5) * 3.0; float jn = smoothstep(0.007 + px, 0.0, 1.5 - max(j.x, j.y));
    c *= (0.72 + 0.5 * n) * (0.82 + 0.34 * m) * (0.94 + 0.12 * g) * (1.0 - 0.6 * jn);
    float wet = smoothstep(0.6, 0.75, shFbm(uv * 0.6 + 17.0)); c *= 1.0 - 0.24 * wet; shRough = 0.26 * (m - 0.45) - 0.3 * wet + 0.3 * jn; shH = 0.0006 * m - 0.002 * jn;
  } else if (id == 12 || id == 13) { // planks 0.13 m wide along u (12) or v (13)
    vec2 q = id == 12 ? uv : uv.yx; float row = floor(q.y / 0.13), f = fract(q.y / 0.13), e = min(f, 1.0 - f) * 0.13, h = shHash(vec2(row, 4.0));
    float ring = shNoise(vec2(q.x * 1.6 + 20.0 * h, q.y * 46.0)), fine = shNoise(vec2(q.x * 7.0, q.y * 330.0)) * smoothstep(0.003, 0.0006, px);
    c *= (0.74 + 0.42 * h) * (0.72 + 0.45 * ring) * (0.95 + 0.14 * fine) * (0.86 + 0.24 * shFbm(uv * 2.6)); float gap = smoothstep(0.0022 + px, 0.0, e); c *= 1.0 - 0.62 * gap;
    shH = (0.0003 * ring - 0.0016 * gap) * smoothstep(0.012, 0.003, px); shRough = 0.16 * (ring - 0.5);
  } else if (id == 14) { // hand-set glazed tiles 0.15 x 0.075, half bond
    vec2 g = uv / vec2(0.15, 0.075); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 id2 = floor(g), f = abs(fract(g) - 0.5) * vec2(0.15, 0.075); float h = shHash(id2), e = min(0.075 - f.x, 0.0375 - f.y);
    float j = smoothstep(0.0022 + px, 0.0008, e), n = shFbm(uv * 1.5 + 7.0); c *= (0.86 + 0.18 * h) * (0.84 + 0.26 * n); c = mix(c, c * vec3(0.7, 0.68, 0.6), step(0.93, h));
    c = mix(c, vec3(0.16, 0.145, 0.115), j * 0.85); shRough = 0.55 * j + 0.12 * (n - 0.5); shH = (-0.0012 * j + 0.0005 * h) * smoothstep(0.012, 0.004, px); c *= 1.0 - 0.25 * smoothstep(0.2, 0.0, foot);
  } else if (id == 15) { // brushed-on machine paint, chipped to primer and rust
    float n = shFbm(uv * 3.1 + 2.0), f = shFbm(uv * 19.0), s = shNoise(vec2(uv.x * 60.0, uv.y * 9.0)); c *= 0.8 + 0.34 * n + 0.04 * (s - 0.5);
    float chip = smoothstep(0.0, 0.03, f * (0.7 + 0.55 * n) - 0.68); c = mix(c, mix(vec3(0.13, 0.05, 0.022), vec3(0.2, 0.19, 0.18), step(0.55, shNoise(uv * 31.0))), chip); shRough = 0.14 * (n - 0.4) + 0.3 * chip; shH = (0.00015 * s - 0.0005 * chip) * smoothstep(0.008, 0.002, px);
  } else if (id == 16) { // leaves: darker to the stalk, a few yellowing
    float n = shFbm(uv * 11.0), h = shHash(floor(uv * 3.0)); c *= 0.62 + 0.8 * n; c = mix(c, c * vec3(1.9, 1.3, 0.8), 0.5 * step(0.86, h)); shRough = 0.15 * (n - 0.5);
  }${more ? ' else if (id >= 20) c = shMore(id, uv, c);' : ''}
  return c;
}`;

/** `env`: prefiltered stand-in for the room (reflections only). `haze`: linear colour and density of the air. */
export function createRig(name: string, lamps: readonly Lamp[], o: { env: THREE.Texture; envGain?: number; /** Program cache key of a material warmed at boot: rooms built later then compile nothing. */ program?: string; ambient: readonly [number, number, number]; haze?: readonly [number, number, number, number]; more?: RigMore }): Rig {
  const max = o.more?.lamps ?? MAX;
  if (lamps.length > max) throw new Error(`shelter/light: ${name} has ${lamps.length} lamps (max ${max})`);
  const A = Array.from({ length: max }, () => new THREE.Vector4()), B = Array.from({ length: max }, () => new THREE.Vector4(0, 0, 0, 1)), C = Array.from({ length: max }, () => new THREE.Vector4());
  lamps.forEach((l, i) => { A[i]!.set(...l.a, l.power); B[i]!.set(...(l.b ?? l.a), l.reach); C[i]!.set(...l.color, l.cut ?? 0); });
  const uniforms = { uShA: { value: A }, uShB: { value: B }, uShC: { value: C }, uShAmb: { value: new THREE.Vector3(...o.ambient) }, uShHaze: { value: new THREE.Vector4(...(o.haze ?? [0, 0, 0, 0])) }, ...o.more?.uniforms };
  const make = (extra: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, roughness: 1, metalness: 1, envMap: o.env, envMapIntensity: o.envGain ?? 1, side: THREE.DoubleSide, fog: false, ...extra });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const put = (src: string, at: string, code: string, replace = false): string => {
      if (!src.includes(at)) throw new Error(`shelter/light: ${at} missing`);
      return src.replace(at, () => (replace ? code : `${at}\n${code}`));
    };
    s.vertexShader = put(s.vertexShader, '#include <common>', 'attribute vec4 aSurf;\nvarying vec3 vShPos; varying vec4 vSurf; varying vec2 vShUv;');
    s.vertexShader = put(s.vertexShader, '#include <project_vertex>', `vec4 shW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  shW = instanceMatrix * shW;
#endif
vShPos = (modelMatrix * shW).xyz; vSurf = aSurf; vShUv = uv;`);
    let f = put(s.fragmentShader, '#include <common>', `${pars(max, o.more && `vec3 shGlow = vec3(0.0);\n${o.more.glsl}\n`)}\nuniform vec4 uShHaze;`);
    f = put(f, '#include <color_fragment>', `diffuseColor.rgb = shPattern(int(vSurf.z + 0.5), ${o.more?.uv ?? 'vShUv'}, diffuseColor.rgb);`);
    f = put(f, '#include <roughnessmap_fragment>', 'roughnessFactor = clamp(vSurf.x + shRough, 0.06, 1.0);');
    f = put(f, '#include <metalnessmap_fragment>', 'metalnessFactor = vSurf.y;');
    f = put(f, '#include <normal_fragment_maps>', `if (vSurf.z > 0.5) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
  float det = dot(px, r1) * faceDirection;
  vec3 b = abs(det) * normal - sign(det) * (dFdx(shH) * r1 + dFdy(shH) * r2);
  if (dot(b, b) > 1e-20) normal = normalize(b);
}`);
    f = put(f, '#include <emissivemap_fragment>', o.more ? 'totalEmissiveRadiance += vColor.rgb * vSurf.w + shGlow;' : 'totalEmissiveRadiance += vColor.rgb * vSurf.w;');
    f = put(f, '#include <lights_fragment_begin>', lightsBegin(max, o.more), true);
    f = put(f, '#include <lights_fragment_maps>', o.more?.maps ?? '#include <lights_fragment_maps>\n#if defined( USE_ENVMAP )\n  iblIrradiance = vec3(0.0); radiance *= 0.1 + shNear;\n#endif', true);
    f = put(f, '#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uShHaze.rgb, 1.0 - exp(-length(vViewPosition) * uShHaze.w));\n#include <opaque_fragment>', true);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => o.program ?? `shelterRig${o.more?.key ?? ''}`;
  return m;
  };
  return {
    material: make({}),
    clone: (extra = {}) => make(extra),
    print: (map) => make({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    set: (i, k, color) => { A[i]!.w = lamps[i]!.power * k; if (color) C[i]!.set(...color, lamps[i]!.cut ?? 0); },
    place: (i, x, y, z) => { A[i]!.set(x, y, z, A[i]!.w); B[i]!.set(x, y, z, B[i]!.w); },
    ambient: (r, g, b) => { uniforms.uShAmb.value.set(r, g, b); },
    haze: (r, g, b, d) => { uniforms.uShHaze.value.set(r, g, b, d); },
  };
}

/** Reflection environment of a lit room seen from its middle: warm walls, darker floor, bright line lamps overhead. */
export function roomEnvironment(renderer: THREE.WebGLRenderer, kind: 'old' | 'new' | 'refuge'): THREE.Texture {
  const scene = new THREE.Scene(), made: Array<THREE.BufferGeometry | THREE.Material> = [];
  const add = (g: THREE.BufferGeometry, r: number, gr: number, b: number, side: THREE.Side = THREE.DoubleSide): void => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gr, b), side });
    scene.add(new THREE.Mesh(g, m)); made.push(g, m);
  };
  const k = kind === 'old' ? [0.2, 0.12, 0.055] as const : kind === 'refuge' ? [0.13, 0.095, 0.062] as const : [0.5, 0.42, 0.33] as const;
  add(new THREE.BoxGeometry(12, 3, 6), k[0], k[1], k[2], THREE.BackSide);
  add(new THREE.PlaneGeometry(12, 6).rotateX(-Math.PI / 2).translate(0, -1.45, 0), k[0] * 0.4, k[1] * 0.36, k[2] * 0.33);
  add(new THREE.PlaneGeometry(12, 6).rotateX(Math.PI / 2).translate(0, 1.45, 0), k[0] * 1.1, k[1] * 1.1, k[2] * 1.1);
  if (kind !== 'new') for (const x of [-4, 0, 4]) add(new THREE.SphereGeometry(0.16, 12, 8).translate(x, 1.1, 1.2), 20, 11, 4.5);
  else for (const z of [-1.4, 1.4]) add(new THREE.BoxGeometry(11, 0.03, 0.12).translate(0, 1.42, z), 9, 7, 4.8);
  // the wall opposite the viewer is never uniform: a few dark uprights give brushed metal something to stretch
  for (const x of [-5, -3.1, -1.2, 1.4, 3.3, 5.2]) add(new THREE.BoxGeometry(0.3, 2.9, 0.05).translate(x, 0, x % 2 > 0 ? 2.9 : -2.9), k[0] * 0.25, k[1] * 0.25, k[2] * 0.25);
  const gen = new THREE.PMREMGenerator(renderer), tex = gen.fromScene(scene, 0.01, 0.1, 50).texture;
  gen.dispose();
  for (const m of made) m.dispose();
  return tex;
}
