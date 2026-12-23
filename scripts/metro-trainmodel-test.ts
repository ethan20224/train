// Metro train model invariants (P4-2). Run: node_modules/.bin/tsx scripts/metro-trainmodel-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { doorOffsets } from '../src/metro/tracks';
import { createSharedMaterials, createTrainRig, getTrainGeometry, LINE_COLORS } from '../src/metro/trainModel';
import { createTrainsView, POOL_SIZE, TUNNEL_DARK_DIST, tunnelVisibilityFactor } from '../src/world/metro/trainsView';
import { METRO_TRAIN, PSD } from '../src/layoutMetro';
import type { TrainState } from '../src/metro/timetable';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const LINES = ['meridian', 'vesper', 'halcyon'] as const;
const parts = (line: (typeof LINES)[number]): Array<[string, THREE.BufferGeometry]> => Object.entries(getTrainGeometry(line)).filter((e): e is [string, THREE.BufferGeometry] => e[1] instanceof THREE.BufferGeometry);
const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

for (const line of LINES) test(`${line}: door centres of the geometry match doorOffsets() within 1 cm`, () => {
  const geo = getTrainGeometry(line), want = doorOffsets();
  assert.deepEqual(geo.doorOffsets, want);                       // built from the shared function
  assert.equal(geo.doorCentres.length, want.length);               // measured from the leaf geometry
  want.forEach((w, i) => assert.ok(Math.abs(geo.doorCentres[i]! - w) < 0.01, `door ${i}: ${geo.doorCentres[i]} vs ${w}`));
});

for (const line of LINES) test(`${line}: doors open symmetrically (leaf slide attribute is balanced) and outward faces agree with normals`, () => {
  const geo = getTrainGeometry(line);
  const a = geo.doorGlass.getAttribute('aSlide');
  let neg = 0, pos = 0;
  for (let i = 0; i < a.count; i++) { if (a.getX(i) < 0) neg++; else if (a.getX(i) > 0) pos++; }
  assert.equal(neg, pos);
  for (const [name, g] of parts(line)) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.index!;
    let bad = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    for (let t = 0; t < ix.count; t += 3) {
      const i0 = ix.getX(t), i1 = ix.getX(t + 1), i2 = ix.getX(t + 2);
      A.fromBufferAttribute(p, i0); B.fromBufferAttribute(p, i1); C.fromBufferAttribute(p, i2);
      N.crossVectors(B.sub(A), C.sub(A));
      if (N.lengthSq() < 1e-14) continue;
      if (N.dot(new THREE.Vector3(n.getX(i0), n.getY(i0), n.getZ(i0))) < 0) bad++;
    }
    assert.equal(bad, 0, `${name}: ${bad} triangles wound against their normals`);
  }
});

for (const line of LINES) test(`${line}: <= 10 draw calls and <= 60k triangles per train (near and far LOD)`, () => {
  const rig = createTrainRig(createSharedMaterials(), line);
  for (const near of [true, false]) {
    rig.setInteriorDetail(near);
    const used = new Set<THREE.Material>(); let calls = 0, t = 0;
    rig.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) { calls++; used.add(m.material as THREE.Material); t += tris(m.geometry); } });
    console.log(`     ${near ? 'near' : 'far '}: ${calls} calls, ${used.size} materials, ${t} tris`);
    assert.ok(calls <= 10 && used.size <= 10);
    assert.ok(t <= 60000);
  }
});

for (const line of LINES) test(`${line}: stays inside the shared envelope (length + 0.3 m of nose at each end, width, height, screen-door clearance)`, () => {
  const box = new THREE.Box3(), b = new THREE.Box3();
  for (const [, g] of parts(line)) { g.computeBoundingBox(); box.union(b.copy(g.boundingBox!)); }
  assert.ok(box.max.x <= METRO_TRAIN.length / 2 + 0.32 && box.min.x >= -METRO_TRAIN.length / 2 - 0.32, `length ${box.min.x}..${box.max.x}`);
  assert.ok(box.max.x > METRO_TRAIN.length / 2 && Math.abs(box.max.x + box.min.x) < 0.02, 'both noses reach the ends');
  assert.ok(Math.max(box.max.z, -box.min.z) <= METRO_TRAIN.width / 2 + 0.03, `half-width ${box.max.z}`);
  assert.ok(box.max.z < PSD.trackToDoorLine - PSD.inset, 'clear of the platform edge');
  assert.ok(box.max.y <= METRO_TRAIN.height + 0.02 && box.max.y > METRO_TRAIN.height - 0.05, `height ${box.max.y}`);
  assert.ok(box.min.y > -0.05 && box.min.y <= 0.02, `wheels on the rail (${box.min.y})`);
  for (const [name, g] of parts(line)) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i) + n.getX(i) + n.getY(i) + n.getZ(i)), `${name}: vertex ${i} is finite`);
  }
});

for (const line of LINES) test(`${line}: every doorway is clear of fixed body and glass (leaves only)`, () => {
  const geo = getTrainGeometry(line), half = METRO_TRAIN.doorHalf - 0.02;
  for (const g of [geo.body, geo.glass, geo.stripe]) {
    const p = g.getAttribute('position'), ix = g.index!;
    for (let t = 0; t < ix.count; t += 3) {
      const v = [0, 1, 2].map((k) => ix.getX(t + k)), x = v.map((i) => p.getX(i)), y = v.map((i) => p.getY(i)), z = v.map((i) => p.getZ(i));
      if (Math.min(...z.map(Math.abs)) < 1.3 || Math.max(...y) < 1.14 || Math.min(...y) > 3.02) continue;
      for (const d of doorOffsets()) assert.ok(Math.max(...x) <= d - half || Math.min(...x) >= d + half, `something fixed crosses the door at ${d}: x ${Math.min(...x)}..${Math.max(...x)}, y ${Math.min(...y)}`);
    }
  }
});

test('a rig changes line by swapping geometry and values: same meshes, same materials, same shader keys, and the three designs differ', () => {
  const rig = createTrainRig(createSharedMaterials(), 'meridian');
  const meshes = rig.group.children.slice() as THREE.Mesh[], mats = meshes.map((m) => m.material as THREE.MeshStandardMaterial);
  const look = (): string[] => meshes.map((m) => `${m.geometry.uuid}`);
  const program = (): string[] => mats.map((m) => [m.customProgramCacheKey(), m.vertexColors, m.transparent, !!m.map].join('|'));
  const g0 = look(), p0 = program(), seen = new Set([g0.join()]);
  for (const l of ['vesper', 'halcyon'] as const) {
    rig.setLine(l);
    assert.deepEqual(rig.group.children, meshes); assert.deepEqual(meshes.map((m) => m.material), mats);
    assert.deepEqual(program(), p0, `${l}: no material may need another program`);
    look().forEach((g, i) => assert.notEqual(g, g0[i], `${l}: ${meshes[i]!.name || i} has its own geometry`));
    seen.add(look().join());
  }
  assert.equal(seen.size, 3);
  rig.setLine('meridian');
  assert.deepEqual(look(), g0, 'geometry is cached per line');
});

test('line colours are defined for all three lines', () => {
  for (const l of ['meridian', 'vesper', 'halcyon'] as const) assert.equal(LINE_COLORS[l].length, 3);
});

test('view pool: churn over several updates (leave + arrive in the same update), never > 4, newcomer visible at once', () => {
  const view = createTrainsView();
  const mk = (id: number, track: 0 | 1, line: 'meridian' | 'vesper' | 'halcyon', s: number): TrainState => ({ id, line, track, s, v: 10, phase: 'approaching', doors01: 0, eta: 5 });
  const cam = new THREE.Vector3(0, -60, 70);
  const rigs = view.object.children;
  const visibleIds = (): THREE.Object3D[] => rigs.filter((c) => c.visible);
  const a = mk(1, 0, 'vesper', -200), b = mk(2, 1, 'vesper', -200), c = mk(3, 0, 'meridian', -200), d = mk(4, 1, 'meridian', -200);
  view.update([a, b, c, d], cam);
  assert.equal(rigs.length, 4); assert.equal(visibleIds().length, 4);
  const before = rigs.slice();
  // train 2 leaves while train 5 arrives in the SAME update: 5 must be visible immediately, still 4 visible
  const e = mk(5, 0, 'halcyon', -300);
  view.update([a, c, d, e], cam);
  assert.equal(visibleIds().length, 4, 'newcomer must be visible in the same update as the departure');
  assert.equal(rigs.length, 4);
  // several rounds of churn: pool size constant, rigs reused, visible <= 4 always, counts follow input
  let nextId = 10;
  let live = [a, c, d, e];
  for (let round = 0; round < 20; round++) {
    live = live.slice(1).concat([mk(nextId++, (round % 2) as 0 | 1, 'vesper', -250 + round)]);
    if (round % 5 === 4) live = live.slice(0, 2);             // sometimes fewer trains
    view.update(live, cam);
    assert.equal(visibleIds().length, live.length);
    assert.ok(visibleIds().length <= 4);
    assert.equal(rigs.length, 4);
  }
  assert.deepEqual(rigs, before);                               // same meshes throughout: nothing allocated
  // over-supply: 6 trains offered, still at most 4 shown
  view.update([mk(20, 0, 'vesper', 0), mk(21, 1, 'vesper', 0), mk(22, 0, 'meridian', 0), mk(23, 1, 'meridian', 0), mk(24, 0, 'halcyon', 0), mk(25, 1, 'halcyon', 0)], cam);
  assert.equal(visibleIds().length, 4);
  view.update([], cam);
  assert.equal(visibleIds().length, 0);
});

test('pbrMaterials are all MeshStandardMaterial, cloned per slot (32 PBR), and exclude unlit materials', () => {
  const view = createTrainsView();
  assert.equal(view.pbrMaterials.length, POOL_SIZE * 8);
  assert.equal(view.allMaterials.length, POOL_SIZE * 10);
  for (const m of view.pbrMaterials) assert.ok(m.isMeshStandardMaterial);
  for (const m of view.allMaterials) assert.ok(m.customProgramCacheKey().includes('metroTunnelDark'));
  // Every door material keeps BOTH metroDoorSlide and metroTunnelDark in its program cache key
  const doorKeys = view.allMaterials.filter((m) => m.customProgramCacheKey().includes('metroDoorSlide'));
  assert.equal(doorKeys.length, POOL_SIZE * 2);
});

test('tunnelVisibilityFactor: 1 in cavern/at mouth, smooth falloff inside bore, 0 at >= 120 m', () => {
  const half = METRO_TRAIN.length / 2;
  const pIn = 60, pOut = 60;
  // Stopped at platform and straddling either portal mouth -> 1
  assert.equal(tunnelVisibilityFactor(0, pIn, pOut), 1);
  assert.equal(tunnelVisibilityFactor(-pIn - half, pIn, pOut), 1);
  assert.equal(tunnelVisibilityFactor(pOut + half, pIn, pOut), 1);
  // 40 m inside entry bore: smooth intermediate value
  const v40 = tunnelVisibilityFactor(-pIn - half - 40, pIn, pOut);
  assert.ok(v40 > 0.5 && v40 < 0.9, `v40=${v40}`);
  // 120 m and 150 m inside entry or exit bore -> exact 0
  assert.equal(tunnelVisibilityFactor(-pIn - half - TUNNEL_DARK_DIST, pIn, pOut), 0);
  assert.equal(tunnelVisibilityFactor(-pIn - half - 150, pIn, pOut), 0);
  assert.equal(tunnelVisibilityFactor(pOut + half + TUNNEL_DARK_DIST, pIn, pOut), 0);
  assert.equal(tunnelVisibilityFactor(pOut + half + 150, pIn, pOut), 0);
});

console.log(`\n${passed} passed`);
