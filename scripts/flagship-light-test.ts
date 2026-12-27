// Baked interior light (src/flagship/bake/*). Run: ./node_modules/.bin/tsx scripts/flagship-light-test.ts
// Every baked section still matches the geometry the site builds (else: npm run bake-flagship -- <id>), the files decode,
// the unwrap never overlaps, and the baker's transport is physically sane.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { FLAGSHIP_ROOF_SUN, FLAGSHIP_SECTION_IDS, SUN_DIRECTION, type FlagshipSectionId } from '../src/layout';
import { buildCache, buildVis, LIGHT, Transport, type LightSet, type TransportScene } from '../src/flagship/bake/bakeLight';
import { decodeLight, geometryHash, packRgb9e5, readHeader } from '../src/flagship/bake/lightFile';
import { unwrap } from '../src/flagship/bake/lightmapUv';
import { buildScene, Rng, Tracer } from '../src/flagship/bake/trace';
import { buildPromenadeSection } from '../src/flagship/interior/promenade';
import { makeSectionLit, type SectionUniforms } from '../src/lighting/bakedLight';
import { bakeHashInput, bakeMeshes, nodeLib } from './flagship/bakeScene';

let passed = 0;
const test = (n: string, fn: () => void): void => {
  const t0 = performance.now();
  fn();
  passed++;
  console.log(`ok   ${n} (${(performance.now() - t0).toFixed(0)} ms)`);
};
const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/flagship/bake/data');

/** A closed box room (inward-facing) as raw triangles. */
const boxRoom = (x: number, y: number, z: number): Float32Array => {
  const v: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => void v.push(...a, ...b, ...c, ...a, ...c, ...d);
  quad([0, 0, 0], [0, 0, z], [x, 0, z], [x, 0, 0]); // floor, up
  quad([0, y, 0], [x, y, 0], [x, y, z], [0, y, z]); // ceiling, down
  quad([0, 0, 0], [0, y, 0], [0, y, z], [0, 0, z]); // x = 0, +x
  quad([x, 0, 0], [x, 0, z], [x, y, z], [x, y, 0]); // -x
  quad([0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0]); // z = 0, +z
  quad([0, 0, z], [0, y, z], [x, y, z], [x, 0, z]); // -z
  return new Float32Array(v);
};
const alloc = (n: number): ArrayBufferLike => new ArrayBuffer(Math.max(4, n));

test('roof sun: the station sun\'s compass direction, 48 deg up', () => {
  const d = FLAGSHIP_ROOF_SUN.direction;
  assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9 && Math.abs(d[1] - Math.sin((48 * Math.PI) / 180)) < 1e-9);
  assert.ok(Math.abs(Math.atan2(d[0], d[2]) - Math.atan2(SUN_DIRECTION[0], SUN_DIRECTION[2])) < 1e-9);
});

test('BVH: closest hits equal brute force', () => {
  const r = new Rng();
  r.seed(5);
  const n = 400;
  const v = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const c = [r.next() * 4, r.next() * 4, r.next() * 4];
    for (let k = 0; k < 9; k++) v[i * 9 + k] = c[k % 3]! + (r.next() - 0.5) * 0.8;
  }
  const s = buildScene(v, new Uint8Array(n), new Uint8Array(n));
  const t = new Tracer(s);
  const one = Array.from({ length: n }, (_, i) => new Tracer(buildScene(v.slice(i * 9, i * 9 + 9), new Uint8Array(1), new Uint8Array(1))));
  for (let k = 0; k < 300; k++) {
    const o = [r.next() * 4, r.next() * 4, r.next() * 4] as const;
    const d = new THREE.Vector3(r.next() - 0.5, r.next() - 0.5, r.next() - 0.5).normalize();
    const hit = t.closest(...o, d.x, d.y, d.z, 100);
    let best = Infinity;
    for (const q of one) if (q.closest(...o, d.x, d.y, d.z, 100)) best = Math.min(best, q.t);
    assert.equal(hit, best < Infinity);
    if (hit) assert.ok(Math.abs(t.t - best) < 1e-4, `${t.t} vs ${best}`);
    assert.equal(t.occluded(...o, d.x, d.y, d.z, 100), hit);
  }
});

test('transport: a lamp in a closed room falls off with distance, bounces add light, nothing leaks out of the dark', () => {
  const v = boxRoom(4, 3, 5);
  const n = v.length / 9;
  const scene = buildScene(v, new Uint8Array(n), new Uint8Array(n));
  const cache = buildCache(scene, { x: [-0.2, 4.2], y: [-0.2, 3.2], z: [-0.2, 5.2] }, alloc);
  const lit: LightSet = { lamps: [{ p: [2, 1.5, 2.5], kind: 'bulb' }], coves: [], portals: [], roofs: [] };
  const make = (lights: LightSet, rho: number): { ts: TransportScene; t: Transport } => {
    const vis = buildVis(cache, lights, alloc);
    const ts: TransportScene = { scene, albedo: new Float32Array([rho, rho, rho]), emit: new Float32Array(3), lights, cache, vis, zEnd: [-1e4, 1e4] };
    const t = new Transport(ts);
    t.learn(0, vis.d[0] * vis.d[1] * vis.d[2] * 6);
    return { ts, t };
  };
  const at = (t: Transport, x: number, z: number): number => {
    t.reset();
    t.lightsAt(x, 0.002, z, 0, 1, 0, 512, 1, false);
    return t.acc.r;
  };
  const a = make(lit, 0.5);
  const near = at(a.t, 2, 2.5);
  assert.ok(Math.abs(near / (3.2 / 2.25) - 1) < 0.08, `under the lamp: ${near} vs inverse square ${3.2 / 2.25}`);
  assert.ok(at(a.t, 0.3, 0.3) < near * 0.35, 'a far corner is darker');
  a.t.cacheDirect(0, cache.nodes);
  const mean = (): number => cache.total.reduce((s, x) => s + x, 0) / cache.total.length;
  const direct = mean();
  for (let p = 0; p < 8; p++) {
    a.t.cacheBounce(0, cache.nodes, p);
    cache.total.set(cache.next);
  }
  // a closed diffuse room: total = direct / (1 - albedo)
  assert.ok(Math.abs(mean() / direct - 2) < 0.12, `bounced / direct ${(mean() / direct).toFixed(3)}, expected 2`);
  const dark = make({ lamps: [{ p: [2, 1.5, 9], kind: 'bulb' }], coves: [], portals: [], roofs: [] }, 0.5);
  dark.t.cacheDirect(0, cache.nodes);
  assert.equal(Math.max(...cache.direct), 0, 'light came through a wall');
  dark.t.reset();
  dark.t.sunAt(2, 0.002, 2.5, 0, 1, 0, 64, 1, false);
  assert.equal(dark.t.acc.r, 0, 'sun through the roof');
  assert.ok(LIGHT.sun[0] > LIGHT.sun[2]);
});

test('RGB9E5 packing round-trips within 1 %', () => {
  for (const c of [[0.01, 0.02, 0.005], [1, 0.7, 0.4], [55, 30, 12], [0.9999, 0.5, 0.25]] as const) {
    const p = packRgb9e5(...c);
    const e = 2 ** ((p >>> 27) - 24);
    const back = [(p & 511) * e, ((p >>> 9) & 511) * e, ((p >>> 18) & 511) * e];
    c.forEach((v, k) => assert.ok(Math.abs(back[k]! - v) <= Math.max(...c) * 0.0021, `${c} -> ${back}`));
  }
});

const sections = new Map<FlagshipSectionId, ReturnType<typeof buildPromenadeSection>>();
const section = (id: FlagshipSectionId): ReturnType<typeof buildPromenadeSection> => {
  if (!sections.has(id)) sections.set(id, buildPromenadeSection(id, nodeLib));
  return sections.get(id)!;
};

test('unwrap: every triangle inside its own chart, no two charts share a texel', () => {
  const maps = bakeMeshes(section('dining2')).filter((m) => m.userData.bake === 'lightmap');
  const uv = unwrap(maps.map((m) => ({ pos: m.geometry.getAttribute('position').array as Float32Array, nor: m.geometry.getAttribute('normal').array as Float32Array, texel: 0.05 })), 1024);
  const own = new Int32Array(uv.width * uv.height).fill(-1);
  let tris = 0;
  uv.charts.forEach((c, k) => {
    assert.ok(c.x >= 0 && c.x + c.w <= uv.width && c.y + c.h <= uv.height);
    for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) {
      assert.equal(own[y * uv.width + x], -1, 'charts overlap');
      own[y * uv.width + x] = k;
    }
    for (const t of c.tris) {
      tris++;
      for (let q = 0; q < 3; q++) {
        const u = uv.uv[c.mesh]![(t * 3 + q) * 2]!, v = uv.uv[c.mesh]![(t * 3 + q) * 2 + 1]!;
        assert.ok(u >= c.x - 1e-3 && u <= c.x + c.w - 1 + 1e-3 && v >= c.y - 1e-3 && v <= c.y + c.h - 1 + 1e-3, 'uv leaves its chart');
      }
    }
  });
  assert.equal(tris, maps.reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0));
});

test('baked files match the geometry the site builds, decode, and are lit', () => {
  let bytes = 0;
  const have: string[] = [];
  const stale: string[] = [];
  for (const id of FLAGSHIP_SECTION_IDS) {
    const f = path.join(DATA, `${id}.light`);
    if (!fs.existsSync(f)) continue;
    have.push(id);
    const z = fs.readFileSync(f);
    bytes += z.length;
    const raw = new Uint8Array(inflateSync(z));
    const h = readHeader(raw);
    const ms = bakeMeshes(section(id));
    if (h.hash !== geometryHash(ms.map(bakeHashInput))) {
      stale.push(id);
      continue;
    }
    assert.deepEqual(h.meshes.map((m) => m.name), ms.map((m) => m.name));
    const d = decodeLight(raw);
    assert.equal(d.map.length, h.width * h.height);
    let lit = 0;
    for (const t of d.map) if (t) lit++;
    assert.ok(lit / d.map.length > 0.5, `${id}: only ${((100 * lit) / d.map.length).toFixed(0)} % of the lightmap is lit`);
    h.meshes.forEach((m, k) => assert.equal((m.kind === 'lightmap' ? d.uv[k]!.length / 2 : d.irr[k]!.length / 4), m.n));
  }
  console.log(`     ${have.length} of ${FLAGSHIP_SECTION_IDS.length} sections baked, ${(bytes / 1048576).toFixed(1)} MB; not baked: ${FLAGSHIP_SECTION_IDS.filter((id) => !have.includes(id)).join(', ') || 'none'}`);
  assert.equal(stale.length, 0, `stale light, re-bake: npm run bake-flagship -- ${stale.join(' ')}`);
  assert.ok(have.length > 0);
});

test('section-lit materials: scene lights stripped, light attributes wired, source untouched', () => {
  const lib = THREE.ShaderLib.physical;
  const u = { uLitMap: { value: new THREE.Texture() } } as unknown as SectionUniforms;
  for (const mode of ['lightmap', 'vertex', 'leaf'] as const) {
    const src = new THREE.MeshStandardMaterial();
    const m = makeSectionLit(src, mode, u);
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(sh as never, null as never);
    assert.ok(sh.vertexShader.includes(mode === 'lightmap' ? 'attribute vec2 uvLit' : 'attribute vec4 litIrr'));
    assert.ok(!sh.fragmentShader.includes('directionalLights') && sh.fragmentShader.includes('iblIrradiance = vec3( 0.0 )'));
    assert.equal(sh.fragmentShader.includes('litThrough'), mode === 'leaf');
    assert.ok(m.customProgramCacheKey() !== src.customProgramCacheKey() && m !== src);
  }
  assert.throws(() => makeSectionLit(new THREE.MeshStandardMaterial(), 'vertex', u).onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: lib.fragmentShader } as never, null as never), /not found/);
});
console.log(`\n${passed} flagship baked-light checks passed`);
