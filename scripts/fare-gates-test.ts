// Runtime fare gates (Threshold v2, Task 8): open rule in the lane frame, instance counts, hinge and leaf placement. Run: npm run fare-gates-test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary, MaterialName } from '../src/core/types';
import { SPEED_GATES, THRESHOLD, fareLines, speedGateCabinets, speedGateLanes } from '../src/layoutMetro';
import type { MetroAssets } from '../src/world/metro/assets';
import { buildFareGates, laneOpenTarget } from '../src/world/metro/threshold/fareGates';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const Y = THRESHOLD.y;
const arcLane = speedGateLanes().find((l) => l.line === 'arc' && !l.wide)!;
const still = { x: 0, z: 0 };

test('laneOpenTarget: open 2.5 m before the lane along -frame, inside it, closed 4 m sideways and on another level', () => {
  const f = arcLane.frame, side = { x: -f.uz, z: f.ux };
  assert.equal(laneOpenTarget(arcLane, { x: f.cx - 2.5 * f.ux, z: f.cz - 2.5 * f.uz }, still, false, Y), true, 'before');
  assert.equal(laneOpenTarget(arcLane, { x: f.cx, z: f.cz }, still, false, Y), true, 'inside');
  assert.equal(laneOpenTarget(arcLane, { x: f.cx + 4 * side.x, z: f.cz + 4 * side.z }, still, false, Y), false, 'sideways');
  assert.equal(laneOpenTarget(arcLane, { x: f.cx, z: f.cz }, still, false, Y - 10), false, 'y -40');
  assert.equal(laneOpenTarget(arcLane, { x: f.cx, z: f.cz }, still, false, -20), false, 'y -20');
});

test('laneOpenTarget: hysteresis at approachR + 0.25; look-ahead opens early; closes beyond approachR + closeExtra', () => {
  const f = arcLane.frame, R = SPEED_GATES.approachR;
  const at = (r: number) => ({ x: f.cx - r * f.ux, z: f.cz - r * f.uz });
  assert.equal(laneOpenTarget(arcLane, at(R + 0.25), still, true, Y), true, 'stays open');
  assert.equal(laneOpenTarget(arcLane, at(R + 0.25), still, false, Y), false, 'stays closed');
  assert.equal(laneOpenTarget(arcLane, at(R + SPEED_GATES.closeExtra + 0.05), still, true, Y), false, 'closes behind you');
  // running toward the lane at 5 m/s from 4 m: 0.6 s ahead = 3 m of travel, so the path comes within approachR
  assert.equal(laneOpenTarget(arcLane, at(4), { x: 5 * f.ux, z: 5 * f.uz }, false, Y), true, 'look-ahead');
  assert.equal(laneOpenTarget(arcLane, at(4), { x: -5 * f.ux, z: -5 * f.uz }, false, Y), false, 'running away');
});

// ---- fake assets: box nodes carrying the same extras the GLB has --------------------------------------------------------------
const part = (name: string, mat: string, box: [number, number, number, number, number, number]): THREE.Mesh => {
  const [x0, y0, z0, x1, y1, z1] = box;
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  m.name = name; m.userData.mat = mat;
  return m;
};
const nodes: Record<string, THREE.Object3D> = {};
const mk = (name: string, parts: THREE.Mesh[]): void => { const g = new THREE.Group(); g.name = name; g.add(...parts); nodes[name] = g; };
mk('gate:cabinet', [
  part('body', 'metroSteelBrushed', [-0.8, 0.06, -0.1, 0.8, 1, 0.1]), part('plinth', 'metroGlassBlack', [-0.77, 0, -0.07, 0.77, 0.06, 0.07]),
  part('led', 'metroEmit', [-0.6, 0.92, -0.097, 0.6, 0.94, 0.097]), part('ring', 'metroEmit', [-0.57, 0.98, -0.05, -0.47, 0.99, 0.05]),
]);
mk('gate:leaf', [part('glass', 'metroGlassClear', [-0.005, 0.02, 0, 0.018, 1.35, 0.425]), part('spine', 'metroSteelSatin', [-0.013, 0, -0.013, 0.013, 1.35, 0.013])]);
mk('gate:leaf_wide', [part('glass', 'metroGlassClear', [-0.005, 0.02, 0, 0.018, 1.35, 0.575]), part('spine', 'metroSteelSatin', [-0.013, 0, -0.013, 0.013, 1.35, 0.013])]);
const assets: MetroAssets = { node(name) { const n = nodes[name]; if (!n) throw new Error(`missing asset node ${name}`); return n; } };
const lib = { get: (name: MaterialName) => new THREE.MeshStandardMaterial({ name }) } as unknown as MaterialLibrary;

const gates = buildFareGates(assets, lib, {});
const instanced = (kind: string): THREE.InstancedMesh[] => gates.group.children.filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh && o.userData.fareKind === kind);

test('instance counts: one cabinet per fareLines() cabinet, two leaves per lane (wide lanes use the wide leaf)', () => {
  const lanes = speedGateLanes();
  assert.equal(speedGateCabinets().length, fareLines().reduce((n, l) => n + l.cabinets.length, 0));
  const total = (kind: string): number => Math.max(0, ...instanced(kind).map((m) => m.count));
  const sum = (kind: string): number => instanced(kind).filter((m) => !m.userData.mirrored).reduce((n, m) => n + m.count, 0) + instanced(kind).filter((m) => m.userData.mirrored).reduce((n, m) => n + m.count, 0);
  for (const m of instanced('cabinet')) assert.equal(m.count, speedGateCabinets().length, `cabinet mesh ${m.name}`);
  // every leaf material mesh pair carries the same instances: count one material (the glass)
  const glass = (kind: string): number => instanced(kind).filter((m) => m.userData.matName === 'metroGlassClear').reduce((n, m) => n + m.count, 0);
  assert.equal(glass('leaf') + glass('leafWide'), lanes.length * 2, 'two leaves per lane');
  assert.equal(glass('leafWide'), lanes.filter((l) => l.wide).length * 2, 'wide leaves on wide lanes');
  assert.ok(total('cabinet') > 0 && sum('leaf') > 0);
  assert.ok(gates.stats.calls <= 12, `draw calls ${gates.stats.calls}`);
  assert.ok(gates.stats.triangles > 0);
});

test('leaves: closed they span the lane from hinge to hinge with a small gap; open they park flat along the cabinet toward the unpaid side', () => {
  const lane = arcLane, f = lane.frame;
  const li = speedGateLanes().indexOf(lane);
  const probe = (feet: { x: number; y: number; z: number }, seconds: number): void => { for (let t = 0; t < seconds; t += 1 / 60) gates.update(1 / 60, feet); };
  const tip = (m: THREE.InstancedMesh, i: number, localZ: number): THREE.Vector3 => {
    const M = new THREE.Matrix4(); m.getMatrixAt(i, M); m.updateWorldMatrix(true, false); return new THREE.Vector3(0, 0.5, localZ).applyMatrix4(M).applyMatrix4(m.matrixWorld);
  };
  const spineMeshes = instanced('leaf').filter((m) => m.userData.matName === 'metroSteelSatin');
  const leafIdx = (m: THREE.InstancedMesh): number[] => (m.userData.laneOf as number[]).map((l, i) => (l === li ? i : -1)).filter((i) => i >= 0);
  probe({ x: f.cx + 30 * -f.uz, y: Y, z: f.cz + 30 * f.ux }, 1);
  const hinges: THREE.Vector3[] = [], closedTips: THREE.Vector3[] = [];
  for (const m of spineMeshes) for (const i of leafIdx(m)) { hinges.push(tip(m, i, 0)); closedTips.push(tip(m, i, 0.425)); }
  assert.equal(hinges.length, 2, 'two leaves in the lane');
  const gap = closedTips[0]!.distanceTo(closedTips[1]!);
  assert.ok(gap < 0.03 && gap > 0, `closed leaf tips ${gap.toFixed(3)} m apart`);
  assert.ok(Math.abs(hinges[0]!.distanceTo(hinges[1]!) - lane.width) < 0.06, 'hinges sit on the cabinet faces');
  probe({ x: f.cx, y: Y, z: f.cz }, 1);
  const openTips: THREE.Vector3[] = [];
  for (const m of spineMeshes) for (const i of leafIdx(m)) openTips.push(tip(m, i, 0.425));
  openTips.forEach((t, k) => {
    const d = t.clone().sub(hinges[k]!); d.y = 0;
    assert.ok(Math.abs(d.dot(new THREE.Vector3(f.ux, 0, f.uz)) + 0.425) < 0.03, `open leaf ${k} lies along -u (${d.x.toFixed(3)}, ${d.z.toFixed(3)})`);
  });
});

test('LED: per-instance colour idles above the emitter threshold and brightens when the player is near', () => {
  const f = arcLane.frame;
  const emit = instanced('cabinet').find((m) => m.userData.matName === 'metroEmit')!;
  assert.ok(emit.instanceColor, 'emitter has instance colour');
  const maxCh = (i: number): number => Math.max(emit.instanceColor!.getX(i), emit.instanceColor!.getY(i), emit.instanceColor!.getZ(i));
  for (let t = 0; t < 1; t += 1 / 60) gates.update(1 / 60, { x: f.cx, y: Y, z: f.cz - 60 });
  const ci = (fareLines().find((l) => l.id === arcLane.line)!.cabinets[arcLane.cabSouth]!).index + speedGateCabinets().findIndex((c) => c.line === arcLane.line);
  assert.ok(maxCh(ci) >= 1.3 - 1e-6 && maxCh(ci) < 1.5, `idle ${maxCh(ci)}`);
  for (let t = 0; t < 1; t += 1 / 60) gates.update(1 / 60, { x: f.cx, y: Y, z: f.cz });
  assert.ok(maxCh(ci) > 3.2, `peak ${maxCh(ci)}`);
});

console.log(`\n${passed} fare-gates tests passed`);
