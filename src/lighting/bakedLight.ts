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
    prev.call(m, shader, renderer);
    let fs = shader.fragmentShader.replace('#include <lights_fragment_begin>', stripSceneLights(THREE.ShaderChunk.lights_fragment_begin));
    if (vertex) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 bakedIrr;\nvarying vec3 vBakedIrr;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBakedIrr = bakedIrr;');
      fs = fs
        .replace('#include <common>', '#include <common>\nvarying vec3 vBakedIrr;')
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( RE_IndirectDiffuse )\n\tirradiance += vBakedIrr;\n#endif');
    }
    shader.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => `${prevKey}|baked:${vertex ? 'vertex' : 'lightmap'}`;
  return m;
}
