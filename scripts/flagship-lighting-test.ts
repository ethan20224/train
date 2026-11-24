// Baked-light materials (Flagship phase 0, task 3). Run: ./node_modules/.bin/tsx scripts/flagship-lighting-test.ts
import assert from 'node:assert/strict';
import { ShaderChunk, MeshStandardMaterial, Texture } from 'three';
import type { WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { stripSceneLights, makeBaked } from '../src/lighting/bakedLight';
import { stripBlock, excludeDirectionalLight } from '../src/lighting/sunMask';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };

const src = ShaderChunk.lights_fragment_begin;
const out = stripSceneLights(src);
const balance = (s: string): number => (s.match(/^\s*#(if|ifdef|ifndef)\b/gm) ?? []).length - (s.match(/^\s*#endif\b/gm) ?? []).length;

test('no analytic light terms remain', () => {
  for (const s of ['NUM_POINT_LIGHTS', 'NUM_SPOT_LIGHTS', 'NUM_DIR_LIGHTS', 'NUM_SUN_LIGHTS', 'NUM_RECT_AREA_LIGHTS', 'NUM_HEMI_LIGHTS',
    'getAmbientLightIrradiance', 'getLightProbeIrradiance', 'getLightProbeGridIrradiance', 'getHemisphereLightIrradiance', 'RE_Direct'])
    assert.ok(!out.includes(s), s);
});
test('preprocessor stays balanced', () => {
  const opens = (out.match(/^\s*#(if|ifdef|ifndef)\b/gm) ?? []).length;
  assert.equal(opens, (out.match(/^\s*#endif\b/gm) ?? []).length);
  assert.equal(balance(out), balance(src));
});
test('irradiance still declared; IBL declarations and geometry setup kept', () => {
  assert.ok(out.includes('vec3 irradiance = vec3( 0.0 );'));
  assert.ok(out.includes('vec3 iblIrradiance'));
  assert.ok(out.includes('vec3 radiance = vec3( 0.0 );'));
  assert.ok(out.includes('IncidentLight directLight;'));
  assert.ok(out.includes('vec3 geometryNormal = normal;'));
});
test('stripBlock: removes a balanced block, throws on missing marker', () => {
  const s = 'a\n#if X\n#ifdef Y\nb\n#endif\nc\n#endif\nd\n';
  assert.equal(stripBlock(s, '#if X'), 'a\n\nd\n');
  assert.throws(() => stripBlock(s, '#if NOPE'), /not found/);
  assert.throws(() => stripBlock('#if X\n#if Y\n#endif\n', '#if X'), /unbalanced/);
});
test('makeBaked clones, never mutates the source', () => {
  const s = new MeshStandardMaterial(); const lm = new Texture();
  const m = makeBaked(s, { lightMap: lm, intensity: 2 });
  assert.notEqual(m, s); assert.equal(s.lightMap, null);
  assert.equal(m.lightMap, lm); assert.equal(lm.channel, 1); assert.equal(m.lightMapIntensity, 2);
  assert.notEqual(m.customProgramCacheKey(), s.customProgramCacheKey());
});
test('lightmap and vertex variants get distinct cache keys', () => {
  const s = new MeshStandardMaterial();
  const a = makeBaked(s, { lightMap: new Texture() }); const b = makeBaked(s, { vertexIrradiance: true });
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.equal(a.lightMapIntensity, 1);
});
const compile = (m: MeshStandardMaterial, vs: string, fs: string): { vertexShader: string; fragmentShader: string } => {
  const shader = { vertexShader: vs, fragmentShader: fs } as unknown as WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, {} as WebGLRenderer);
  return shader;
};
const VS = '#include <common>\nvoid main() {\n#include <begin_vertex>\n}';
const FS = '#include <common>\nvoid main() {\n#include <lights_fragment_begin>\n#include <lights_fragment_maps>\n#include <lights_fragment_end>\n}';
test('lightmap variant: lights stripped, lights_fragment_maps still included, no vertex attribute', () => {
  const sh = compile(makeBaked(new MeshStandardMaterial(), { lightMap: new Texture() }), VS, FS);
  assert.ok(!sh.fragmentShader.includes('#include <lights_fragment_begin>'));
  assert.ok(!sh.fragmentShader.includes('NUM_POINT_LIGHTS'));
  assert.ok(sh.fragmentShader.includes('#include <lights_fragment_maps>'));
  assert.ok(!sh.vertexShader.includes('bakedIrr'));
});
test('vertex variant: attribute + varying injected, added to irradiance after the stripped block', () => {
  const sh = compile(makeBaked(new MeshStandardMaterial(), { vertexIrradiance: true }), VS, FS);
  assert.ok(sh.vertexShader.includes('attribute vec3 bakedIrr;'));
  assert.ok(sh.vertexShader.includes('vBakedIrr = bakedIrr;'));
  assert.ok(sh.fragmentShader.includes('varying vec3 vBakedIrr;'));
  assert.ok(sh.fragmentShader.includes('irradiance += vBakedIrr;'));
  assert.ok(sh.fragmentShader.indexOf('irradiance += vBakedIrr;') > sh.fragmentShader.indexOf('vec3 irradiance = vec3( 0.0 );'));
  assert.ok(sh.fragmentShader.includes('#include <lights_fragment_maps>'));
});
test('existing onBeforeCompile on the source is chained, not lost', () => {
  const s = new MeshStandardMaterial(); let called = 0;
  s.onBeforeCompile = (sh) => { called++; sh.fragmentShader = '// marker\n' + sh.fragmentShader; };
  const sh = compile(makeBaked(s, { lightMap: new Texture() }), VS, FS);
  assert.equal(called, 1); assert.ok(sh.fragmentShader.startsWith('// marker'));
  assert.ok(!sh.fragmentShader.includes('NUM_POINT_LIGHTS'));
});
test('regression: makeBaked over a sun-masked source still strips every light', () => {
  const s = new MeshStandardMaterial(); excludeDirectionalLight(s);
  for (const irr of [{ lightMap: new Texture() }, { vertexIrradiance: true as const }]) {
    const sh = compile(makeBaked(s, irr), VS, FS);
    for (const t of ['NUM_POINT_LIGHTS', 'NUM_SPOT_LIGHTS', 'NUM_DIR_LIGHTS', 'NUM_HEMI_LIGHTS', 'getAmbientLightIrradiance', 'getLightProbeIrradiance'])
      assert.ok(!sh.fragmentShader.includes(t), `${t} (${Object.keys(irr)[0]})`);
    assert.ok(sh.fragmentShader.includes('#include <lights_fragment_maps>'));
  }
  assert.ok(s.customProgramCacheKey().includes('noDirLight') && makeBaked(s, { lightMap: new Texture() }).customProgramCacheKey().includes('noDirLight'));
});
test('missing injection targets throw instead of silently no-oping', () => {
  const m = makeBaked(new MeshStandardMaterial(), { vertexIrradiance: true });
  assert.throws(() => compile(m, VS, 'void main() {}'), /not found/);
  assert.throws(() => compile(m, 'void main() {}', FS), /not found/);
  assert.throws(() => compile(m, VS, FS.replace('#include <lights_fragment_maps>\n', '')), /not found/);
});
console.log(`\n${passed} flagship lighting checks passed`);
