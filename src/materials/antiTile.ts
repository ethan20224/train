import * as THREE from 'three';

/**
 * Cheap anti-tiling for big polished floors: two incommensurate low-frequency value-noise fields (in texture-tile units, periods
 * of ~2.7 and ~1.1 tiles) tint the albedo (slightly warm/cool) and wobble roughness, so repeats of one tile never look identical
 * at 10+ m. It does not change slab layout, joints or normals. Works on any MeshStandardMaterial with a `map`.
 */
export function antiTile(mat: THREE.MeshStandardMaterial, tint = 0.5, rough = 0.35): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `float atHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float atNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(atHash(i), atHash(i + vec2(1.0, 0.0)), f.x), mix(atHash(i + vec2(0.0, 1.0)), atHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    float atN = atNoise(vMapUv * 0.37 + vec2(3.1, 7.7)) * 0.65 + atNoise(vMapUv * 0.91 + vec2(11.3, 2.9)) * 0.35;
    float atK = (atN - 0.5) * ${tint.toFixed(3)};
    diffuseColor.rgb *= vec3(1.0 + atK, 1.0 + atK * 0.9, 1.0 + atK * 0.75);
  }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  roughnessFactor *= 1.0 + (atNoise(vMapUv * 1.7 + vec2(5.0, 9.0)) - 0.5) * ${rough.toFixed(3)};`,
      );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|antiTile${tint}|${rough}`;
}
