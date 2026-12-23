// Metro train model invariants (P4-2). Run: node_modules/.bin/tsx scripts/metro-trainmodel-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { doorOffsets, TRACKS, trackOf, type MetroTrack } from '../src/metro/tracks';
import { createDrill } from '../src/metro/drill';
import { SIGN_ATLAS, SIGN_RECTS } from '../src/metro/trainInterior';
import { createSharedMaterials, createTrainRig, DOOR_SLIDE_GLSL, getTrainGeometry, LINE_COLORS, type DesignId } from '../src/metro/trainModel';
import { createTrainsView, POOL_SIZE, TUNNEL_DARK_DIST, tunnelVisibilityFactor, VESPER_ROTATION } from '../src/world/metro/trainsView';
import { HALCYON, MERIDIAN, METRO_TRAIN, PSD, TRACK_DETAIL, VESPER } from '../src/layoutMetro';
import { createTimetable, type TrainState } from '../src/metro/timetable';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const LINES = ['meridian', 'vesper', 'halcyon'] as const;
const DESIGNS = [...LINES, 'vesperClassic'] as const satisfies readonly DesignId[];
const parts = (line: DesignId): Array<[string, THREE.BufferGeometry]> => Object.entries(getTrainGeometry(line)).filter((e): e is [string, THREE.BufferGeometry] => e[1] instanceof THREE.BufferGeometry);
const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

for (const line of DESIGNS) test(`${line}: door centres of the geometry match doorOffsets() within 1 cm`, () => {
  const geo = getTrainGeometry(line), want = doorOffsets();
  assert.deepEqual(geo.doorOffsets, want);                       // built from the shared function
  assert.equal(geo.doorCentres.length, want.length);               // measured from the leaf geometry
  want.forEach((w, i) => assert.ok(Math.abs(geo.doorCentres[i]! - w) < 0.01, `door ${i}: ${geo.doorCentres[i]} vs ${w}`));
});

for (const line of DESIGNS) test(`${line}: doors open symmetrically (leaf slide attribute is balanced) and outward faces agree with normals`, () => {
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

for (const line of DESIGNS) test(`${line}: 9 draw calls near, 8 far, and <= 60k triangles per train`, () => {
  const rig = createTrainRig(createSharedMaterials(), line);
  for (const near of [true, false]) {
    rig.setInteriorDetail(near);
    const used = new Set<THREE.Material>(); let calls = 0, t = 0;
    rig.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) { calls++; used.add(m.material as THREE.Material); t += tris(m.geometry); } });
    console.log(`     ${near ? 'near' : 'far '}: ${calls} calls, ${used.size} materials, ${t} tris`);
    assert.equal(calls, near ? 9 : 8);
    assert.equal(used.size, calls);
    assert.ok(t <= 60000);
  }
});

for (const line of DESIGNS) test(`${line}: stays inside the shared envelope (length + 0.3 m of nose at each end, width, height, screen-door clearance)`, () => {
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

for (const line of DESIGNS) test(`${line}: every doorway is clear of fixed body and glass (leaves only)`, () => {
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

test('a rig changes design by swapping geometry and values: same meshes, same materials, same shader keys, and the four designs differ', () => {
  const rig = createTrainRig(createSharedMaterials(), 'meridian');
  const meshes = rig.group.children.slice() as THREE.Mesh[], mats = meshes.map((m) => m.material as THREE.MeshStandardMaterial);
  const look = (): string[] => meshes.map((m) => `${m.geometry.uuid}`);
  const program = (): string[] => mats.map((m) => [m.customProgramCacheKey(), m.vertexColors, m.transparent, !!m.map].join('|'));
  const g0 = look(), p0 = program(), seen = new Set([g0.join()]);
  for (const l of ['vesper', 'vesperClassic', 'halcyon'] as const) {
    rig.setDesign(l);
    assert.deepEqual(rig.group.children, meshes); assert.deepEqual(meshes.map((m) => m.material), mats);
    assert.deepEqual(program(), p0, `${l}: no material may need another program`);
    look().forEach((g, i) => assert.notEqual(g, g0[i], `${l}: ${meshes[i]!.name || i} has its own geometry`));
    seen.add(look().join());
  }
  assert.equal(seen.size, 4);
  rig.setDesign('meridian');
  assert.deepEqual(look(), g0, 'geometry is cached per design');
});

test('vesperClassic: satin aluminium, domed ends whose glass follows the dome, the jade stripe of the line', () => {
  const rig = createTrainRig(createSharedMaterials(), 'vesperClassic'), mat = (part: string): THREE.MeshStandardMaterial => rig.materials.find((m) => m.name === part) as THREE.MeshStandardMaterial;
  assert.equal(mat('metroTrainBody').metalness, 1); assert.ok(mat('metroTrainBody').roughness > 0.25, 'satin, not a mirror');
  const [r, g, b] = LINE_COLORS.vesper, stripe = mat('metroTrainStripe').color;
  assert.ok(Math.abs(stripe.g / g - 0.75) < 1e-6 && Math.abs(stripe.b / b - 0.75) < 1e-6 && stripe.r === r);
  // the pane bulges: its middle stands well ahead of its sides, at both ends, and it is as tall as the original
  const p = getTrainGeometry('vesperClassic').glass.getAttribute('position');
  for (const end of [1, -1]) {
    let mid = 0, side = 99, lo = 9, hi = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * end, y = p.getY(i), z = Math.abs(p.getZ(i));
      if (x < 40) continue;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      if (z < 0.1) mid = Math.max(mid, x); if (z > 1.2) side = Math.min(side, x);
    }
    assert.ok(mid - side > 0.3, `domed by ${mid - side}`);
    assert.ok(lo < 1.05 && hi > 3.6, `glass from ${lo} to ${hi}`);
  }
});

test('Vesper alternates the original train and the garden train on each track; the other lines keep theirs', () => {
  assert.deepEqual(VESPER_ROTATION, ['vesperClassic', 'vesper']);
  const day = (seed: number): Map<string, string[]> => {
    const view = createTrainsView(), tt = createTimetable({ seed }), cam = new THREE.Vector3(0, -65, 74), seen = new Map<number, DesignId>(), runs = new Map<string, string[]>();
    for (let i = 0; i < 24000; i++) {
      tt.update(0.1);
      const ts = tt.trains();
      view.update(ts, cam);
      for (const t of ts) {
        const tr = trackOf(t.line, t.track), slot = view.object.children.findIndex((c) => c.visible && Math.hypot(c.position.x - tr.origin[0] - tr.dir[0] * t.s, c.position.z - tr.origin[1] - tr.dir[1] * t.s) < 1e-6 && Math.abs(c.position.y - tr.railY) < 1e-6);
        const design = view.designs[slot]!, body = (view.object.children[slot]!.children[0] as THREE.Mesh).geometry;
        assert.equal(body, getTrainGeometry(design).body, 'the slot shows the design it reports');
        if (seen.has(t.id)) { assert.equal(design, seen.get(t.id), 'a train keeps its design from tunnel to tunnel'); continue; }
        seen.set(t.id, design);
        const key = `${t.line}${t.track}`; runs.set(key, [...(runs.get(key) ?? []), design]);
      }
    }
    return runs;
  };
  for (const seed of [7, 42]) {
    const runs = day(seed);
    for (const track of [0, 1]) {
      const v = runs.get(`vesper${track}`)!;
      assert.ok(v.length > 12, `${v.length} trains`);
      v.forEach((d, i) => assert.equal(d, i % 2 ? 'vesper' : 'vesperClassic', `track ${track}, train ${i}`));
      for (const l of ['meridian', 'halcyon']) assert.ok(runs.get(`${l}${track}`)!.every((d) => d === l));
    }
    assert.deepEqual(day(seed), runs, 'the same timetable gives the same trains');
  }
});

test('warm-up: the pool starts with every design on show, so none is built or uploaded during service', () => {
  const view = createTrainsView();
  assert.deepEqual([...view.designs].sort(), [...DESIGNS].sort());
  for (const g of view.object.children) assert.equal(g.userData.warmupVisible, true);
});

// ---- doors open on the platform side only ----
/** A point on the platform each track serves, straight across from the middle of the train (from the platform layouts, not from platformSide). */
const PLATFORM: Record<(typeof LINES)[number], readonly [number, number]> = {
  meridian: [(MERIDIAN.island.xMin + MERIDIAN.island.xMax) / 2, trackOf('meridian', 0).origin[1]],
  vesper: [trackOf('vesper', 0).origin[0], (VESPER.trackZ[0] + VESPER.trackZ[1]) / 2],
  halcyon: HALCYON.centre as readonly [number, number],
};
type Rig = ReturnType<typeof createTrainRig>;
/** World displacement of every door-leaf vertex of a placed train, by the vertex shader's own rule. */
function leafShift(group: THREE.Object3D, track: MetroTrack, design: DesignId, open: THREE.Vector2): { platform: number; off: number; doors: Set<number> } {
  const centre = PLATFORM[track.line], toward = new THREE.Vector3(centre[0] - track.origin[0], 0, centre[1] - track.origin[1]).normalize(), geo = getTrainGeometry(design), out = { platform: 0, off: 0, doors: new Set<number>() };
  group.updateMatrixWorld(true);
  for (const g of [geo.doorFrame, geo.doorGlass]) {
    const p = g.getAttribute('position'), a = g.getAttribute('aSlide'), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), dx = Math.abs(a.getX(i) * (z > 0 ? open.x : open.y));
      assert.ok(Math.abs(z) > 1.2 && a.getX(i) !== 0, 'every leaf vertex belongs to one side and slides');
      const platformSide = v.set(p.getX(i), p.getY(i), z).applyMatrix4(group.matrixWorld).sub(group.position).dot(toward) > 0;
      if (platformSide) { out.platform = Math.max(out.platform, dx); if (dx > 0) out.doors.add(geo.doorOffsets.findIndex((d) => Math.abs(d - p.getX(i)) < METRO_TRAIN.doorHalf + 0.01)); } else out.off = Math.max(out.off, dx);
    }
  }
  return out;
}

test('door shader: both door materials slide a leaf by the open amount of its own side', () => {
  assert.equal(DOOR_SLIDE_GLSL, 'transformed.x += aSlide * (position.z > 0.0 ? uOpen.x : uOpen.y);');
  const rig = createTrainRig(createSharedMaterials(), 'vesper');
  const doors = rig.materials.filter((m) => m.customProgramCacheKey().includes('metroDoorSlide'));
  assert.equal(doors.length, 2);
  for (const m of doors) {
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(sh as never, null as never);
    assert.ok(sh.vertexShader.includes('uniform vec2 uOpen;') && sh.vertexShader.includes(DOOR_SLIDE_GLSL));
    assert.equal(sh.uniforms.uOpen!.value, rig.doorUniform.value, 'driven by the rig');
  }
});

for (const track of TRACKS) for (const design of track.line === 'vesper' ? VESPER_ROTATION : [track.line]) test(`${design} on ${track.line} track ${track.track}: only the platform-side doors move, all twelve of them`, () => {
  const rigs: Rig[] = [], view = createTrainsView({ onRig: (r) => rigs.push(r) }), id = design === 'vesper' ? 2 : 1;
  const at = (doors01: number, id: number): TrainState => ({ id, line: track.line, track: track.track, s: 0, v: 0, phase: 'stopped', doors01, eta: 0 });
  const cam = new THREE.Vector3(track.origin[0], track.railY + 3, track.origin[1]);
  for (let i = 1; i < id; i++) view.update([at(0, i)], cam); // the trains before it
  for (const k of [0, 0.4, 1]) {
    view.update([at(k, id)], cam);
    assert.equal(view.designs[rigs.findIndex((r) => r.group.visible)], design);
    const rig = rigs.find((r) => r.group.visible)!, m = leafShift(rig.group, track, design, rig.doorUniform.value);
    assert.equal(m.off, 0, 'the far side stays shut');
    assert.ok(Math.abs(m.platform - 0.7 * k) < 1e-6, `platform side slides ${m.platform}`);
    assert.equal(m.doors.size, k > 0 ? doorOffsets().length : 0);
  }
  // the screen doors stand on that same side
  const s = TRACK_DETAIL.sites[track.line].platformSide, c = PLATFORM[track.line];
  assert.ok((-track.dir[1] * (c[0] - track.origin[0]) + track.dir[0] * (c[1] - track.origin[1])) * s > 0, 'platformSide agrees with the platform');
});

test('a day of service, then the drill with its last trains parked: no far-side door ever moves, on any pooled rig', () => {
  const rigs: Rig[] = [], view = createTrainsView({ onRig: (r) => rigs.push(r) }), tt = createTimetable({ seed: 7 }), drill = createDrill(tt), cam = new THREE.Vector3(0, -45, 74);
  const opened = new Set<string>(), parked = new Set<string>();
  const step = (): void => {
    tt.update(0.1); drill.update(0.1);
    const ts = tt.trains().filter((t) => t.phase !== 'gone');
    view.update(ts, cam);
    for (const t of ts) {
      const tr = trackOf(t.line, t.track), rig = rigs.find((r) => r.group.visible && Math.hypot(r.group.position.x - tr.origin[0] - tr.dir[0] * t.s, r.group.position.z - tr.origin[1] - tr.dir[1] * t.s) < 1e-6 && Math.abs(r.group.position.y - tr.railY) < 1e-6)!;
      const right = TRACK_DETAIL.sites[t.line].platformSide > 0, u = rig.doorUniform.value;
      assert.equal(right ? u.y : u.x, 0, `${t.line} ${t.track}: far side at ${t.doors01}`);
      assert.equal(right ? u.x : u.y, t.doors01);
      if (t.doors01 === 1) { opened.add(`${t.line}${t.track}`); if (drill.state().phase === 'sealed') parked.add(t.line); }
    }
  };
  for (let i = 0; i < 9000; i++) step();
  assert.equal(opened.size, 6, `every track was served: ${[...opened].join()}`);
  drill.toggle();
  for (let i = 0; i < 6000 && drill.state().phase !== 'sealed'; i++) step();
  for (let i = 0; i < 50; i++) step();
  assert.equal(parked.size, 3, 'a last train stands with its doors open on each line');
});

test('sign atlas: pictures stay inside it and do not overlap', () => {
  const r = Object.values(SIGN_RECTS).flatMap((k) => Object.values(k));
  r.forEach((a, i) => { assert.ok(a[0] + a[2] <= SIGN_ATLAS.w && a[1] + a[3] <= SIGN_ATLAS.h, `${a}`); for (const b of r.slice(i + 1)) assert.ok(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1], `${a} overlaps ${b}`); });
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
