import * as THREE from 'three';
import { stripDirectionalBlock, stripBlock } from '../../../lighting/sunMask';
import { SURFACE_GLSL, TEX, surfaces } from './pbr';
import { VOLUME_GLSL, volumeUniforms, type LightVolume } from './volume';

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
  /** Colour and strength of the indoor day (daylight/state.ts): the baked bounce of lamps marked `sky` follows it. Without it that bounce is as baked. */
  day?: THREE.IUniform<THREE.Vector3>;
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
  /** Lets go of the light volume (the materials are the owner's). */
  dispose(): void;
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
		w *= w * uShA[i].w * shSeen(i);
		if (w <= 1e-4) continue;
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
  return `${c.replace('IncidentLight directLight;', () => `${loop(n)}\n${more?.light ?? ''}`).replace(amb, () => `vec3 irradiance = ${more?.ambient ?? 'shBounce(normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz), shNear)'};`)}\n${STUBS.map((m) => `${m}\n#endif`).join('\n')}\n`;
}

const pars = (n: number, more = '', day = false): string => /* glsl */ `
uniform vec4 uShA[${n}]; uniform vec4 uShB[${n}]; uniform vec4 uShC[${n}]; uniform vec3 uShAmb;
varying vec3 vShPos; varying vec4 vSurf; varying vec2 vShUv;
float shLit = 1.0; // how much of its glow a lit shade gives here
float shH = 0.0, shRough = 0.0, shMetal = 0.0, shEdge = 0.0;
float shHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float shNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float shFbm(vec2 p) { return 0.55 * shNoise(p) + 0.3 * shNoise(p * 2.7 + 7.1) + 0.15 * shNoise(p * 7.3 + 3.7); }
${SURFACE_GLSL}
${day ? `uniform vec3 uShDay;\n${VOLUME_GLSL.replace('b.a * b.a * uShVe.y', 'b.a * b.a * uShDay')}` : VOLUME_GLSL}
vec4 shG = vec4(0.5); // clouds, rubs, flaking, dust at this point (pbr.ts, the grunge layer)
/** Slope of an eased edge: x metres from the low edge of a piece \`w\` wide, over \`e\` metres. */
float shEase(float x, float w, float e) { return smoothstep(e, 0.0, x) - smoothstep(e, 0.0, w - x); }
/** Quarter-sawn timber: q.x along the grain, h the piece's own number, \`side\` where the grain runs along v. */
vec3 shWood(vec2 q, float h, vec3 c, bool side) {
  float t = shLay(${TEX.oak}, q + vec2(h * 23.17, fract(h * 57.3) * 5.0), 1.0, 1.7, 0.75, side), h2 = fract(h * 91.7), h3 = fract(h * 37.9);
  c *= pow(vec3(max(t, 0.05)), vec3(0.92, 1.14, 1.36)) * (0.8 + 0.42 * h2); c = mix(c, c * vec3(1.1, 0.94, 0.78), h3 * 0.75);
  float rub = shEdge * smoothstep(0.36, 0.62, shG.b + 0.12 * shG.g); c = mix(c, c * 1.5 + vec3(0.014, 0.009, 0.004), 0.55 * rub); shRough += 0.16 * rub + 0.16 * (shG.r - 0.5) + 0.12 * shG.g; return c; }
/** Paint over something: \`amount\` of it gone, most on edges; what is under shows with a step at its rim. */
float shFlake(float amount, float px) { float k = shG.b + 0.3 * (shG.r - 0.5) + (shEdge > 0.0 ? 0.13 : 0.0), chip = smoothstep(0.0, 0.018 + px * 0.6, k - (0.71 - amount)); shH -= 0.0004 * chip; shRough += 0.34 * chip; return chip; }
${more}/** Colour factor, slope, height (m) and roughness offset of the pattern at uv (metres). */
vec3 shPattern(int id, vec2 uv, vec3 c) {
  shDx = dFdx(uv); shDy = dFdy(uv); float px = max(length(abs(shDx) + abs(shDy)), 1e-5), foot = uv.y > -1.0 ? uv.y : 9.0, grime = 1.0 - smoothstep(0.12, 0.62, shAo); // foot: height over the floor, for what is mapped that way
  shEdge = step(0.2, fract(vSurf.z + 0.1)) * smoothstep(0.02, 0.004, px);
  if (id > 0 && (id < 40 || id >= 60)) shG = shTex(${TEX.grunge}, uv);
  if (id == 1) { // hand-made brick in lime mortar
    vec2 g = vec2(uv.x / 0.235, uv.y / 0.077); float row = floor(g.y); g.x += 0.5 * mod(row, 2.0) + 0.06 * shHash(vec2(row, 3.0));
    vec2 id2 = floor(g), f = fract(g) * vec2(0.235, 0.077); float h = shHash(id2), h2 = shHash(id2 + 17.0); vec2 e = min(f, vec2(0.235, 0.077) - f) - 0.0045 - 0.004 * shG.b;
    float w = max(px * 0.7, 0.0022), face = smoothstep(-w, w, min(e.x, e.y)), near = smoothstep(0.03, 0.006, px), t = shLay(${TEX.clay}, uv + id2 * vec2(0.37, 0.73), 1.0, 1.0, 0.4, false);
    vec3 b = c * (0.6 + 0.75 * h) * t; b = mix(b, b * vec3(0.5, 0.5, 0.56), step(0.86, h2)); b = mix(b, b * vec3(1.35, 1.12, 0.95), step(h2, 0.12));
    shSl += near * (vec2(0.5 * shEase(f.x, 0.235, 0.012), 0.6 * shEase(f.y, 0.077, 0.012)) + 0.05 * (vec2(h, h2) - 0.5)); shH = face * 0.003 * near; shRough += -0.14 * step(0.8, h) * face;
    c = mix(vec3(0.21, 0.175, 0.135) * (0.55 + 0.9 * shG.b), b, face) * (0.62 + 0.62 * shG.r); c = mix(c, vec3(0.31, 0.29, 0.25), 0.42 * smoothstep(0.6, 0.78, shTex(${TEX.grunge}, uv * 0.61 + 0.4).r)); c *= 1.0 - 0.4 * grime;
  } else if (id == 2) { // honed limestone
    c *= shLay(${TEX.stone}, uv, 1.0, 1.0, 0.6, false) * (0.9 + 0.2 * shG.r) * (1.0 - 0.25 * grime); c *= 1.0 + 0.12 * shEdge * shG.b; shRough += 0.1 * shG.g;
  } else if (id == 3) { // brushed metal: tarnish keeps to the hollows, hands keep the edges bright
    float t = shLay(${TEX.metal}, uv, 1.0, 0.8, 0.62, false); c *= mix(vec3(0.6, 0.55, 0.5), vec3(1.0), smoothstep(0.55, 1.02, t)) * (0.55 + 0.45 * t); c *= mix(vec3(1.0), vec3(0.62, 0.6, 0.56), 0.6 * grime); shRough += 0.2 * grime - 0.1 * shEdge + 0.1 * shG.g; c *= 1.0 + 0.16 * shEdge;
  } else if (id == 4) { // brushed enamel or varnish
    float t = shLay(${TEX.paint}, uv, 1.0, 1.2, 0.5, false); c *= t * (0.92 + 0.16 * shG.r) * (1.0 - 0.22 * grime); float rub = shEdge * smoothstep(0.5, 0.68, shG.b); c = mix(c, c * 1.5 + 0.02, 0.5 * rub); shRough += 0.14 * shG.g + 0.2 * rub;
  } else if (id == 5) { // worn stone tread: pale polished middle
    float t = shLay(${TEX.stone}, uv, 1.6, 2.2, 0.8, false); c *= t * (0.76 + 0.42 * shG.r) * (1.0 - 0.45 * grime); c = mix(c, c * 1.35 + 0.02, shEdge * 0.8); shRough += -0.22 * smoothstep(0.35, 0.6, shG.g) - 0.12 * shEdge;
  } else if (id == 6) { // waxed linoleum sheets
    vec2 f = abs(fract(uv / 1.83) - 0.5) * 1.83; float j = smoothstep(max(px, 0.002), 0.0, 0.915 - max(f.x, f.y)); vec4 m = shTex(${TEX.stone}, uv * 2.1); c *= (0.7 + 0.6 * m.r) * (0.85 + 0.3 * shG.r) * (1.0 - 0.6 * j) * (1.0 - 0.3 * grime);
    shLay(${TEX.glaze}, uv, 1.0, 0.8, 0.4, false); shRough += 0.3 * (shG.r - 0.45) + 0.3 * j + 0.3 * shG.g;
  } else if (id == 7) { // plain-woven cloth
    float t = shLay(${TEX.linen}, uv, 1.0, 0.85, 0.2, false); c *= t * (0.88 + 0.24 * shG.r) * (1.0 - 0.2 * grime);
  } else if (id == 8) { // polished limestone slabs, 1.2 m, fine joints
    vec2 g = uv / 1.2, id2 = floor(g), f = fract(g) * 1.2, e = min(f, 1.2 - f); float j = smoothstep(max(px, 0.0025), 0.0, min(e.x, e.y)), near = smoothstep(0.012, 0.003, px), h = shHash(id2);
    c *= shLay(${TEX.stone}, uv + id2 * 0.37, 1.0, 0.35, 0.5, false) * (0.9 + 0.2 * h) * (1.0 - 0.5 * j) * (1.0 - 0.3 * grime); shSl += near * vec2(0.25 * shEase(f.x, 1.2, 0.004), 0.25 * shEase(f.y, 1.2, 0.004)) + 0.006 * (vec2(h, shHash(id2 + 5.0)) - 0.5); shRough += 0.3 * j + 0.22 * (shG.r - 0.5) + 0.2 * shG.g;
  } else if (id == 9) { // board-formed concrete: boards 0.115 m with their grain left in the face, fins between, lifts of 1.5 m, plugged tie holes that weep
    float row = floor(uv.y / 0.115), fy = fract(uv.y / 0.115) * 0.115, off = 1.7 * shHash(vec2(row, 5.0)), bx = floor((uv.x + off) / 2.6), fx = fract((uv.x + off) / 2.6) * 2.6, h = shHash(vec2(row, bx)), h2 = shHash(vec2(row, bx + 40.0)), near = smoothstep(0.02, 0.004, px);
    float t = shLay(${TEX.concrete}, uv, 1.0, 0.9, 0.7, false); vec4 g = shTex(${TEX.oak}, vec2(uv.x + 17.0 * h, uv.y + 3.1 * h2)); shSl += (0.5 - g.yz) * 6.5 * near + near * vec2(0.0, 0.09 * (h - 0.5));
    float e = min(min(fy, 0.115 - fy), min(fx, 2.6 - fx)), fin = smoothstep(0.004 + px, 0.0, e), lift = smoothstep(0.01 + px, 0.0, abs(fract(uv.y / 1.5 + 0.5) - 0.5) * 1.5); shSl.y += near * (0.5 * smoothstep(0.004, 0.0, 0.115 - fy) - 0.5 * smoothstep(0.004, 0.0, fy)); shH -= 0.002 * lift * near;
    vec4 m = shTex(${TEX.grunge}, uv * 0.37 + 0.21); c *= t * (0.84 + 0.26 * h) * (0.72 + 0.3 * g.r) * (0.66 + 0.68 * m.r) * (1.0 - 0.34 * lift) * (1.0 + 0.12 * fin * (h2 - 0.4));
    vec2 cell = vec2(floor(uv.x / 1.2), floor(uv.y / 0.75)), q = vec2((fract(uv.x / 1.2) - 0.5) * 1.2, (fract(uv.y / 0.75) - 0.5) * 0.75); float r = length(q), th = shHash(cell + 3.0), hole = smoothstep(0.0165 + px, 0.0135 - px * 0.5, r);
    c *= 1.0 - 0.66 * hole; shSl += near * 0.9 * (q / max(r, 1e-3)) * smoothstep(0.022, 0.017, r) * smoothstep(0.011, 0.015, r); c *= 1.0 - 0.13 * smoothstep(0.05, 0.02, r);
    float weep = smoothstep(0.022, 0.0, abs(q.x + 0.02 * (shG.b - 0.5))) * step(0.0, -q.y) * smoothstep(0.37, 0.0, -q.y) * step(0.62, th); c = mix(c, vec3(0.16, 0.07, 0.03), 0.5 * weep);
    c = mix(c, vec3(0.42, 0.4, 0.36), 0.36 * smoothstep(0.6, 0.76, shTex(${TEX.grunge}, uv * vec2(1.1, 0.16) + 0.6).r)); // lime run down the face
    float damp = smoothstep(0.62, 0.0, foot + 0.9 * (m.r - 0.5)); c *= 1.0 - 0.36 * damp; shRough -= 0.24 * damp; c *= 1.0 - 0.34 * grime; c = mix(c, c * 1.4 + 0.015, shEdge * smoothstep(0.42, 0.6, shG.b));
  } else if (id == 10) { // gloss paint over that concrete: the boards telegraph through; gone low down and where chairs knock
    float row = floor(uv.y / 0.115), fy = fract(uv.y / 0.115) * 0.115, near = smoothstep(0.02, 0.004, px); shSl.y += near * (0.24 * smoothstep(0.007, 0.0, 0.115 - fy) - 0.24 * smoothstep(0.007, 0.0, fy) + 0.05 * (shHash(vec2(row, 2.0)) - 0.5));
    float t = shLay(${TEX.paint}, uv, 1.0, 1.5, 0.55, false); c *= t * (0.8 + 0.4 * shG.r) * (0.95 + 0.1 * shHash(vec2(row, 9.0)));
    float chip = shFlake(0.03 + 0.13 * smoothstep(0.32, 0.0, foot) + 0.05 * smoothstep(0.12, 0.0, abs(uv.y - 0.82)), px); vec4 u = shTex(${TEX.concrete}, uv); c = mix(c, vec3(0.27, 0.25, 0.215) * 2.0 * u.r, chip); shSl += (0.5 - u.yz) * 2.0 * chip;
    float run = smoothstep(0.56, 0.8, shTex(${TEX.grunge}, uv * vec2(1.7, 0.12)).r) * smoothstep(1.3, 0.2, foot); c *= (1.0 - 0.22 * run) * (1.0 - 0.36 * smoothstep(0.24, 0.0, foot + 0.24 * (shG.r - 0.5))) * (1.0 - 0.3 * grime); shRough += 0.12 * run + 0.12 * shG.g;
  } else if (id == 11) { // trowelled floor, sealed long ago: polished where people walk, dust where nobody does
    float t = shLay(${TEX.concrete}, uv, 0.83, 0.8, 0.5, false); vec4 m = shTex(${TEX.grunge}, uv * 0.31 + 0.13); vec2 j = abs(fract(uv / 3.0) - 0.5) * 3.0; float jn = smoothstep(0.007 + px, 0.0, 1.5 - max(j.x, j.y));
    c *= t * (0.66 + 0.68 * m.r) * (1.0 - 0.6 * jn); float path = smoothstep(0.55, 0.95, shAo) * smoothstep(0.3, 0.6, m.b); shRough += -0.2 * path + 0.3 * jn + 0.18 * shG.g; shH = -0.002 * jn; c *= 1.0 + 0.16 * path;
    float wet = smoothstep(0.6, 0.72, shTex(${TEX.grunge}, uv * 0.21 + 0.57).r); c *= 1.0 - 0.26 * wet; shRough -= 0.3 * wet; float dust = grime * (0.5 + 0.7 * shG.a); c = mix(c, vec3(0.2, 0.172, 0.135), 0.55 * dust); shRough += 0.3 * dust;
  } else if (id == 12 || id == 13) { // sawn planks 0.13 m wide along u (12) or v (13)
    vec2 q = id == 12 ? uv : uv.yx; float row = floor(q.y / 0.13), f = fract(q.y / 0.13) * 0.13, e = min(f, 0.13 - f), h = shHash(vec2(row, 4.0)), near = smoothstep(0.02, 0.004, px), gap = smoothstep(0.0022 + px, 0.0, e);
    c = shWood(q, h, c, id == 13); c *= (1.0 - 0.66 * gap) * (0.84 + 0.3 * shG.r) * (1.0 - 0.32 * grime); float s = near * (0.5 * shEase(f, 0.13, 0.006) + 0.03 * (h - 0.5)); shSl += id == 12 ? vec2(0.0, s) : vec2(s, 0.0); shRough += 0.1 * shG.g;
  } else if (id == 14) { // hand-set glazed tiles 0.15 x 0.075, half bond
    vec2 g = uv / vec2(0.15, 0.075); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 id2 = floor(g), f = fract(g) * vec2(0.15, 0.075), e = min(f, vec2(0.15, 0.075) - f); float h = shHash(id2), h2 = shHash(id2 + 9.0), near = smoothstep(0.012, 0.003, px), j = smoothstep(0.0024 + px, 0.0008, min(e.x, e.y));
    c *= shLay(${TEX.glaze}, uv + id2 * 0.21, 1.0, 1.4, 0.4, false) * (0.84 + 0.22 * h) * (0.88 + 0.2 * shG.r); c = mix(c, c * vec3(0.7, 0.68, 0.6), step(0.93, h)); shSl += near * (vec2(0.5 * shEase(f.x, 0.15, 0.006), 0.5 * shEase(f.y, 0.075, 0.006)) + 0.045 * (vec2(h, h2) - 0.5));
    c = mix(c, vec3(0.16, 0.145, 0.115) * (0.6 + 0.8 * shG.b), j * 0.85); shRough += 0.55 * j + 0.14 * shG.g; c *= (1.0 - 0.25 * smoothstep(0.2, 0.0, foot)) * (1.0 - 0.3 * grime);
  } else if (id == 15) { // machine paint: flaked to primer and bare steel, rust at the rims and running from them
    float t = shLay(${TEX.paint}, uv, 1.0, 1.7, 0.55, false); c *= t * (0.8 + 0.4 * shG.r); float chip = shFlake(0.055, px), rim = smoothstep(0.0, 0.05, shG.b + 0.3 * (shG.r - 0.5) + 0.13 * shEdge - 0.615), run = smoothstep(0.62, 0.8, shTex(${TEX.grunge}, uv * vec2(2.3, 0.2) + 0.3).r);
    c = mix(c, c * vec3(0.72, 0.52, 0.38), 0.6 * rim * (1.0 - chip)); vec3 bare = mix(vec3(0.13, 0.05, 0.022), vec3(0.24, 0.23, 0.215), smoothstep(0.35, 0.6, shG.a + 0.4 * shEdge)); c = mix(c, bare, chip); shMetal = 0.7 * chip * shEdge; c = mix(c, vec3(0.13, 0.062, 0.03), 0.28 * run * (1.0 - chip)); c *= 1.0 - 0.34 * grime; shRough += 0.12 * shG.g + 0.12 * run;
  } else if (id == 16) { // leaves: darker to the stalk, a few yellowing
    float n = shG.b, h = shHash(floor(uv * 3.0)); c *= 0.62 + 0.8 * n; c = mix(c, c * vec3(1.9, 1.3, 0.8), 0.5 * step(0.86, h)); shLay(${TEX.leather}, uv, 1.4, 0.7, 0.3, false); shRough += 0.15 * (n - 0.5);
  } else if (id == 17) { // timber cut to a part: the grain runs along u, which the builder lays along the piece
    c = shWood(uv, 0.37, c, false); c *= (0.92 + 0.16 * shG.r) * (1.0 - 0.25 * grime);
  } else if (id == 18) { // hide, polished where it is sat on
    c *= shLay(${TEX.leather}, uv, 1.0, 1.0, 0.8, false) * (0.84 + 0.32 * shG.r); c = mix(c, c * 1.55 + vec3(0.012, 0.006, 0.003), 0.45 * shEdge + 0.3 * smoothstep(0.5, 0.75, shG.g)); shRough += -0.1 * shEdge + 0.14 * (shG.b - 0.5);
  } else if (id == 19) { // woollen cloth
    c *= shLay(${TEX.wool}, uv, 1.0, 1.2, 0.2, false) * (0.9 + 0.2 * shG.r) * (1.0 - 0.15 * grime); c += c * 0.7 * pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.0); // the nap catches light at the rim
  } else if (id == 60) { // spangled zinc and dull steel
    float t = shLay(${TEX.metal}, uv, 0.7, 0.8, 0.5, false); c *= (0.5 + 0.5 * t) * (0.76 + 0.5 * shTex(${TEX.leather}, uv * 0.9).r) * (1.0 - 0.3 * grime); shRough += 0.14 * (shG.r - 0.4) - 0.1 * shEdge; c *= 1.0 + 0.25 * shEdge;
  } else if (id == 61) { // soil, cork, rust, rubber: grains
    c *= shLay(${TEX.grit}, uv, 1.0, 1.0, 0.3, false) * (0.8 + 0.4 * shG.r);
  } else if (id == 62) { // glaze, enamel, bakelite, moulded things
    c *= shLay(${TEX.glaze}, uv, 1.0, 1.0, 0.35, false); c *= 1.0 - 0.15 * grime;
  } else if (id == 63) { // unglazed clay
    c *= shLay(${TEX.clay}, uv, 1.0, 0.7, 0.3, false); c = mix(c, vec3(0.42, 0.37, 0.3), 0.25 * smoothstep(0.55, 0.72, shG.r));
  } else if (id == 64) { // a woven rug: the picture is printed, the pile is real. Laid out in the room's own metres
    vec2 q = vShPos.xz; shDx = dFdx(q); shDy = dFdy(q); shG = shTex(${TEX.grunge}, q); float t = shLay(${TEX.pile}, q, 1.0, 1.1, 0.0, false); c *= mix(1.0, t, 0.8) * (1.0 + 0.3 * shG.r) * (1.0 - 0.2 * grime); c = mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))) * 1.15, 0.22 * smoothstep(0.55, 0.95, shAo) * shG.b * 1.6);
  } else if (id == 65) { // painted sign: gold leaf stands proud of the ground and shines, the ground is brushed enamel
    float l = dot(c, vec3(0.3, 0.6, 0.1)), au = smoothstep(0.16, 0.34, l) * smoothstep(1.2, 1.6, c.r / max(c.b, 0.02)); vec2 q = vec2(vShPos.x + vShPos.z, vShPos.y); shDx = dFdx(q); shDy = dFdy(q); shG = shTex(${TEX.grunge}, q);
    float t = shLay(${TEX.paint}, q, 1.0, 0.8, 0.4, false); c = mix(c * t, mix(vec3(0.86, 0.6, 0.25), vec3(1.0, 0.77, 0.4), smoothstep(0.4, 0.8, l)) * (0.85 + 0.3 * shG.r), au); shMetal = 0.5 * au; shRough += -0.1 * au + 0.16 * (shG.b - 0.5); shH += 0.0011 * au * smoothstep(0.006, 0.001, length(abs(shDx) + abs(shDy)));
  } else if (id == 66) { // paper and card
    vec2 q = vec2(vShPos.x + vShPos.z, vShPos.y + vShPos.z * 0.5); shDx = dFdx(q); shDy = dFdy(q); c *= mix(1.0, shLay(${TEX.plaster}, q, 3.0, 0.5, 0.2, false), 0.35);
  } else if (id == 67) { // velvet: dark where it is looked into, bright where the pile lies over
    float t = shLay(${TEX.wool}, uv, 1.6, 0.45, 0.1, false), rim = 1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))); c *= mix(1.0, t, 0.5) * (0.62 + 0.5 * shG.r) * (1.0 - 0.15 * grime); c += (c * 1.9 + 0.012) * pow(rim, 2.2) * (0.7 + 0.6 * shG.b);
  } else if (id == 68) { // a shade or pane with a lamp behind it: brightest where it is looked through to the bulb, cloth that shows its weave
    float face = abs(dot(normalize(vViewPosition), normalize(vNormal))), t = shLay(${TEX.linen}, uv, 1.0, 0.5, 0.1, false); shLit = (0.3 + 1.0 * face * face) * (0.55 + 0.75 * exp(-uv.y * uv.y * 90.0)) * mix(1.0, t, 0.35); c *= 0.8;
  } else if (id == 69) { // broadloom: cut pile, brushed about by feet
    c *= mix(1.0, shLay(${TEX.pile}, uv, 1.2, 1.0, 0.0, false), 0.85) * (0.74 + 0.6 * shG.r) * (1.0 - 0.25 * grime); c = mix(c, c * 1.25, smoothstep(0.35, 0.7, shG.g));
  }${more ? ' else if (id >= 20) c = shMore(id, uv, c);' : ''}
  return c;
}`;

/** `env`: prefiltered stand-in for the room (reflections only). `haze`: linear colour and density of the air. */
export function createRig(name: string, lamps: readonly Lamp[], o: { env: THREE.Texture; envGain?: number; /** Program cache key of a material warmed at boot: rooms built later then compile nothing. */ program?: string; ambient: readonly [number, number, number]; haze?: readonly [number, number, number, number]; more?: RigMore; /** light and shade worked out beforehand (volume.ts) */ volume?: LightVolume | null; /** what the lamps marked `sky` follow here if not the indoor day (a film, a train waking up) */ day?: THREE.IUniform<THREE.Vector3> }): Rig {
  const max = o.more?.lamps ?? MAX;
  if (lamps.length > max) throw new Error(`shelter/light: ${name} has ${lamps.length} lamps (max ${max})`);
  const A = Array.from({ length: max }, () => new THREE.Vector4()), B = Array.from({ length: max }, () => new THREE.Vector4(0, 0, 0, 1)), C = Array.from({ length: max }, () => new THREE.Vector4());
  lamps.forEach((l, i) => { A[i]!.set(...l.a, l.power); B[i]!.set(...(l.b ?? l.a), l.reach); C[i]!.set(...l.color, l.cut ?? 0); });
  const uniforms = { uShA: { value: A }, uShB: { value: B }, uShC: { value: C }, uShAmb: { value: new THREE.Vector3(...o.ambient) }, uShHaze: { value: new THREE.Vector4(...(o.haze ?? [0, 0, 0, 0])) }, uShTex: surfaces, ...volumeUniforms(o.volume), ...o.more?.uniforms, ...(o.more?.day ? { uShDay: o.day ?? o.more.day } : {}) };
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
    let f = put(s.fragmentShader, '#include <clipping_planes_pars_fragment>', `${pars(max, o.more && `vec3 shGlow = vec3(0.0);\n${o.more.glsl}\n`, !!o.more?.day)}\nuniform vec4 uShHaze;`);
    f = put(f, '#include <color_fragment>', `{ vec3 nw = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz); shVolume(vShPos, gl_FrontFacing ? nw : -nw); }
diffuseColor.rgb = shPattern(int(vSurf.z + 0.1), ${o.more?.uv ?? 'vShUv'}, diffuseColor.rgb);`);
    f = put(f, '#include <roughnessmap_fragment>', 'roughnessFactor = clamp(vSurf.x + shRough, 0.06, 1.0);');
    f = put(f, '#include <metalnessmap_fragment>', 'metalnessFactor = max(vSurf.y, shMetal);');
    f = put(f, '#include <normal_fragment_maps>', `if (vSurf.z > 0.5) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
  float det = dot(px, r1) * faceDirection;
  vec3 b = abs(det) * normal - sign(det) * ((dFdx(shH) + dot(shSl, shDx)) * r1 + (dFdy(shH) + dot(shSl, shDy)) * r2);
  if (dot(b, b) > 1e-20) normal = normalize(b);
}`);
    f = put(f, '#include <emissivemap_fragment>', o.more ? 'totalEmissiveRadiance += vColor.rgb * vSurf.w * shLit + shGlow;' : 'totalEmissiveRadiance += vColor.rgb * vSurf.w * shLit;');
    f = put(f, '#include <lights_fragment_begin>', lightsBegin(max, o.more), true);
    f = put(f, '#include <lights_fragment_maps>', o.more?.maps ?? '#include <lights_fragment_maps>\n#if defined( USE_ENVMAP )\n  iblIrradiance = vec3(0.0); radiance *= (0.34 + 1.15 * shNear) * shShine();\n#endif', true);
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
    dispose: () => { uniforms.uShVol.value?.dispose(); },
  };
}

/** Reflection environment of a lit room seen from its middle: warm walls, darker floor, bright line lamps overhead. */
export function roomEnvironment(renderer: THREE.WebGLRenderer, kind: 'old' | 'new' | 'refuge' | 'lock'): THREE.Texture {
  const scene = new THREE.Scene(), made: Array<THREE.BufferGeometry | THREE.Material> = [];
  const add = (g: THREE.BufferGeometry, r: number, gr: number, b: number, side: THREE.Side = THREE.DoubleSide): void => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gr, b), side });
    scene.add(new THREE.Mesh(g, m)); made.push(g, m);
  };
  if (kind === 'lock') { // a pale vaulted hall: rows of panels overhead, warm lines at the springing, a sage band low down, a pale floor
    add(new THREE.CylinderGeometry(6, 6, 24, 28, 1, true).rotateZ(Math.PI / 2), 0.42, 0.39, 0.34, THREE.BackSide); add(new THREE.PlaneGeometry(24, 12).rotateX(-Math.PI / 2).translate(0, -1.5, 0), 0.3, 0.28, 0.24); for (const z of [-5.9, 5.9]) { add(new THREE.BoxGeometry(24, 1.4, 0.1).translate(0, -0.9, z), 0.1, 0.14, 0.095); add(new THREE.BoxGeometry(24, 0.09, 0.12).translate(0, 0.9, z), 5, 3.6, 2.2); }
    for (let x = -10.5; x < 11; x += 3) { for (const z of [-3.4, 3.4]) add(new THREE.BoxGeometry(1.7, 0.05, 1.5).rotateX(z > 0 ? 0.6 : -0.6).translate(x, 4.6, z), 5.2, 5, 4.6); add(new THREE.BoxGeometry(0.3, 0.1, 11).translate(x + 1.5, 5.4, 0), 0.2, 0.19, 0.17); } for (const x of [-6, -2, 2.5, 7]) add(new THREE.BoxGeometry(0.22, 4, 0.2).translate(x, 0.5, x % 2 ? 4.4 : -4.4), 0.05, 0.06, 0.05);
    const gen = new THREE.PMREMGenerator(renderer), tex = gen.fromScene(scene, 0.015, 0.1, 50).texture; gen.dispose(); for (const m of made) m.dispose(); return tex;
  }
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
