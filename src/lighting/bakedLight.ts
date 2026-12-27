import * as THREE from 'three';
import { stripBlock } from './sunMask';

const AMBIENT_LINE = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';

/** Opening lines of every scene-light block in r186 lights_fragment_begin (each is removed with its balanced #endif). */
const LIGHT_MARKERS = [
  '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )',
  '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )',
  '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )',
  '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',
  '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )',
  '#if defined( USE_LIGHT_PROBES )',
  '#if ( NUM_HEMI_LIGHTS > 0 )',
  '#ifdef USE_LIGHT_PROBES_GRID',
  // Multi-scattering compensation for direct lighting; its only consumer is RE_Direct, which no longer runs.
  '#if ( NUM_SUN_LIGHTS > 0 || NUM_DIR_LIGHTS > 0 || NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0 )',
];

/**
 * three's lights_fragment_begin with every scene light removed: point, spot, sun, directional, rect-area, hemisphere,
 * light probe (and probe grid) and ambient. `irradiance` stays declared (zero) so lights_fragment_maps (lightmap, IBL)
 * and lights_fragment_end compile and still contribute. Throws if three's chunk no longer matches the markers.
 */
export function stripSceneLights(chunk: string): string {
  let out = chunk;
  for (const marker of LIGHT_MARKERS) out = stripBlock(out, marker);
  if (!out.includes(AMBIENT_LINE)) throw new Error('bakedLight: ambient irradiance line not found (three.js chunk changed)');
  return out.replace(AMBIENT_LINE, 'vec3 irradiance = vec3( 0.0 );');
}

/** `text.replace(target, with)` that throws when `target` is absent (a silent no-op would mean black or lit output). */
function replaceOnce(text: string, target: string, replacement: string): string {
  if (!text.includes(target)) throw new Error(`bakedLight: shader target not found: ${target}`);
  return text.replace(target, () => replacement);
}

export type BakedSource = { lightMap: THREE.Texture; intensity?: number } | { vertexIrradiance: true };

/**
 * Clone of `src` lit only by baked light: either a lightmap (uv1, `channel = 1`) or a per-vertex `bakedIrr` attribute
 * (vec3, linear irradiance). All scene lights are ignored; environment (IBL) reflections are kept. `src` (often a shared
 * library material) is never mutated; its onBeforeCompile and cache key are chained into the clone.
 */
export function makeBaked(src: THREE.MeshStandardMaterial, irr: BakedSource): THREE.MeshStandardMaterial {
  const m = src.clone();
  const vertex = 'vertexIrradiance' in irr;
  if (!vertex) {
    irr.lightMap.channel = 1;
    m.lightMap = irr.lightMap;
    m.lightMapIntensity = irr.intensity ?? 1;
  }
  const prev = src.onBeforeCompile;
  const prevKey = src.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    // Strip first: a chained hook that also inlines lights_fragment_begin (excludeDirectionalLight) then finds no
    // include and leaves our fully stripped text alone, instead of us finding nothing to strip.
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <lights_fragment_begin>', stripSceneLights(THREE.ShaderChunk.lights_fragment_begin));
    prev.call(m, shader, renderer);
    if (vertex) {
      shader.vertexShader = replaceOnce(
        replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\nattribute vec3 bakedIrr;\nvarying vec3 vBakedIrr;'),
        '#include <begin_vertex>', '#include <begin_vertex>\nvBakedIrr = bakedIrr;');
      shader.fragmentShader = replaceOnce(
        replaceOnce(shader.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vBakedIrr;'),
        '#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( RE_IndirectDiffuse )\n\tirradiance += vBakedIrr;\n#endif');
    }
  };
  m.customProgramCacheKey = () => `${prevKey}|baked:${vertex ? 'vertex' : 'lightmap'}`;
  return m;
}

// ------------------------------------------------------------------------------------------------ section light
/** Uniforms shared by every material of one baked train section (sectionLight.ts owns and fills them). */
export interface SectionUniforms {
  /** Lightmap: irradiance (RGB9E5) and dominant direction (xyz * 0.5 + 0.5, anisotropy). */
  uLitMap: { value: THREE.Texture };
  uLitDir: { value: THREE.Texture };
  /** 0 until the section's light has arrived (then `uLitFallback` lights it evenly), 1 after. */
  uLitReady: { value: number };
  uLitFallback: { value: THREE.Color };
  /** Exposure of all baked light against the scene (one knob). */
  uLitExposure: { value: number };
  /** Mean irradiance around the section's reflection probe: scales reflections by how lit a spot is. */
  uLitMean: { value: number };
}
/**
 * 'lightmap': attribute uvLit into the section atlas. 'vertex': attributes litIrr (sqrt-coded rgb) + litDir.
 * 'leaf': the same attributes hold light from all round (per vertex or per instance); both faces are lit and light
 * glows through from the far side.
 */
export type SectionLightMode = 'lightmap' | 'vertex' | 'leaf';
/** Range of the sqrt-coded vertex irradiance (bake/lightFile.ts VERTEX_RANGE). */
const VERTEX_E = '64.0';

/**
 * Clone of `src` lit only by a section's baked light. On top of plain baked irradiance the stored dominant direction
 * lets normal maps shade (grain, bouclé, leather) and adds the lamps' and windows' own highlights; reflections come from
 * the section's traced probe, dimmed where the spot itself is dark. Scene lights never reach it.
 */
export function makeSectionLit(src: THREE.MeshStandardMaterial, mode: SectionLightMode, u: SectionUniforms, opts: { translucency?: number } = {}): THREE.MeshStandardMaterial {
  const m = src.clone();
  const prev = src.onBeforeCompile;
  const prevKey = src.customProgramCacheKey();
  const trans = opts.translucency ?? 0.55;
  m.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <lights_fragment_begin>', stripSceneLights(THREE.ShaderChunk.lights_fragment_begin));
    prev.call(m, shader, renderer);
    const map = mode === 'lightmap';
    shader.vertexShader = replaceOnce(
      replaceOnce(shader.vertexShader, '#include <common>', `#include <common>\n${map ? 'attribute vec2 uvLit;\nvarying vec2 vLitUv;' : 'attribute vec4 litIrr;\nattribute vec4 litDir;\nvarying vec3 vLitE;\nvarying vec4 vLitD;'}`),
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${map ? 'vLitUv = uvLit;' : `vLitE = litIrr.rgb * litIrr.rgb * ${VERTEX_E};\nvLitD = litDir;`}`,
    );
    const common = `#include <common>
uniform float uLitReady;
uniform vec3 uLitFallback;
uniform float uLitExposure;
uniform float uLitMean;
${map ? 'uniform sampler2D uLitMap;\nuniform sampler2D uLitDir;\nvarying vec2 vLitUv;' : 'varying vec3 vLitE;\nvarying vec4 vLitD;'}`;
    const read = map
      ? 'vec3 litE = texture2D( uLitMap, vLitUv ).rgb;\n\tvec4 litD = texture2D( uLitDir, vLitUv );\n\tlitD.xyz = litD.xyz * 2.0 - 1.0;'
      : 'vec3 litE = vLitE;\n\tvec4 litD = vLitD;';
    const shade =
      mode === 'leaf'
        ? `float litA = 1.9 * litD.w * dot( normal, litL );
	vec3 litThrough = litE * max( 0.0, 1.0 - litA );
	irradiance += litE * max( 0.0, 1.0 + litA );
	float litS = litD.w;
	float litG = 0.5;`
        : `float litG = dot( nonPerturbedNormal, litL );
	float litS = clamp( ( litD.w - 0.62 ) / 0.38, 0.0, 1.0 );
	float litK = mix( 0.55, 1.0 / max( litG, 0.28 ), litS );
	irradiance += litE * clamp( 1.0 + litK * ( dot( normal, litL ) - litG ), 0.25, 2.2 );`;
    shader.fragmentShader = replaceOnce(
      replaceOnce(shader.fragmentShader, '#include <common>', common),
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
	${read}
	litE = mix( uLitFallback, litE, uLitReady ) * uLitExposure;
	litD.w *= uLitReady;
	vec3 litL = normalize( ( viewMatrix * vec4( litD.xyz + vec3( 0.0, 1e-4, 0.0 ), 0.0 ) ).xyz );
	${shade}
	iblIrradiance = vec3( 0.0 );
	{
		// reflections: the probe is one spot; scale it by the light this spot receives
		float litY = dot( litE, vec3( 0.3, 0.59, 0.11 ) );
		float litOcc = pow( clamp( litY / uLitMean, 0.02, 2.0 ), 0.75 );
		radiance *= litOcc;
		// the main light's own highlight, widened by how spread that light is
		PhysicalMaterial litM = material;
		litM.roughness = clamp( material.roughness + 0.22 * ( 1.0 - litS ), 0.12, 1.0 );
		float litNL = max( dot( normal, litL ), 0.0 );
		reflectedLight.directSpecular += min( envMapIntensity, 1.0 ) * litE * ( litS / max( litG, 0.3 ) ) * litNL * BRDF_GGX( litL, geometryViewDir, normal, litM );
	}`,
    );
    if (mode === 'leaf') {
      shader.fragmentShader = replaceOnce(
        shader.fragmentShader,
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
	{
		// light through the blade: the pigment filters it twice, so it glows more saturated
		vec3 litT = material.diffuseContribution;
		float litMax = max( max( litT.r, litT.g ), max( litT.b, 1e-4 ) );
		reflectedLight.indirectDiffuse += litThrough * RECIPROCAL_PI * ${trans.toFixed(3)} * litT * sqrt( litT / litMax ) * 1.35;
	}`,
      );
    }
  };
  m.customProgramCacheKey = () => `${prevKey}|sectionLit:${mode}:${trans}`;
  return m;
}
