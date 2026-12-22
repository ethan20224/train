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
// asymmetric glass: x in [-0.002, 0.02] (a bowed plate sits on the leaf's +x side); one spine shared by both leaf types
mk('gate:leaf', [part('glass', 'metroGlassClear', [-0.002, 0.02, 0, 0.02, 1.35, 0.425]), part('spine', 'metroSteelSatin', [-0.013, 0, -0.013, 0.013, 1.35, 0.013])]);
mk('gate:leaf_wide', [part('glass', 'metroGlassClear', [-0.002, 0.02, 0, 0.03, 1.35, 0.575]), part('spine', 'metroSteelSatin', [-0.013, 0, -0.013, 0.013, 1.35, 0.013])]);
const assets: MetroAssets = { node(name) { const n = nodes[name]; if (!n) throw new Error(`missing asset node ${name}`); return n; } };
const lib = { get: (name: MaterialName) => new THREE.MeshStandardMaterial({ name }) } as unknown as MaterialLibrary;

const gates = buildFareGates(assets, lib, {});
const instanced = (kind: string): THREE.InstancedMesh[] => gates.group.children.filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh && o.userData.fareKind === kind);

test('instance counts: one cabinet per fareLines() cabinet, two leaves per lane (wide lanes use the wide glass), 6 draw calls', () => {
  const lanes = speedGateLanes();
  assert.equal(speedGateCabinets().length, fareLines().reduce((n, l) => n + l.cabinets.length, 0));
  for (const m of instanced('cabinet')) assert.equal(m.count, speedGateCabinets().length, `cabinet mesh ${m.name}`);
  assert.equal(instanced('cabinet').length, 3);
  const count = (kind: string): number => instanced(kind).reduce((n, m) => n + m.count, 0);
  assert.equal(count('glass') + count('glassWide'), lanes.length * 2, 'two leaves per lane');
  assert.equal(count('glassWide'), lanes.filter((l) => l.wide).length * 2, 'wide glass on wide lanes');
  assert.equal(count('spine'), lanes.length * 2, 'one spine per leaf');
  assert.ok(gates.stats.calls <= 6, `draw calls ${gates.stats.calls}`);
  assert.ok(gates.stats.triangles > 0);
});

// ---- handedness: both leaves of a lane, closed and parked, with the asymmetric glass ---------------------------------------------------
const lanesToCheck = [arcLane, speedGateLanes().find((l) => l.line === 'arc' && l.wide)!];
for (const lane of lanesToCheck) test(`leaf handedness (${lane.wide ? 'wide' : 'standard'} lane): glass crosses the lane when closed, lies on the lane side and toward unpaid when parked`, () => {
  const f = lane.frame, li = speedGateLanes().indexOf(lane);
  const line = fareLines().find((l) => l.id === lane.line)!;
  const U = new THREE.Vector3(f.ux, 0, f.uz);
  const probe = (feet: { x: number; y: number; z: number }): void => { for (let t = 0; t < 1; t += 1 / 60) gates.update(1 / 60, feet); };
  const worldOf = (m: THREE.InstancedMesh, i: number, p: THREE.Vector3): THREE.Vector3 => {
    const M = new THREE.Matrix4(); m.getMatrixAt(i, M); m.updateWorldMatrix(true, false); return p.clone().applyMatrix4(M).applyMatrix4(m.matrixWorld);
  };
  const glassMesh = instanced(lane.wide ? 'glassWide' : 'glass').find((m) => m.userData.matName === 'metroGlassClear')!;
  const spine = instanced('spine')[0]!;
  const chord = lane.wide ? 0.575 : 0.425, xmax = lane.wide ? 0.03 : 0.02;
  const corners = [-0.002, xmax].flatMap((x) => [0.02, 1.35].flatMap((y) => [0, chord].map((z) => new THREE.Vector3(x, y, z))));
  const spineCorners = [-0.013, 0.013].flatMap((x) => [0, 1.35].flatMap((y) => [-0.013, 0.013].map((z) => new THREE.Vector3(x, y, z))));
  const leaves = (glassMesh.userData.laneOf as number[]).map((l, i) => (l === li ? i : -1)).filter((i) => i >= 0);
  assert.equal(leaves.length, 2);
  const read = () => leaves.map((ti) => {
    const gi = (spine.userData.laneOf as number[]).findIndex((l, i) => l === li && ((spine.userData.laneOf as number[]).slice(0, i).filter((q) => q === li).length === leaves.indexOf(ti)));
    const hinge = worldOf(spine, gi, new THREE.Vector3(0, 0, 0));
    const cs = corners.map((c) => worldOf(glassMesh, ti, c));
    const scs = spineCorners.map((c) => worldOf(spine, gi, c));
    const centroid = cs.reduce((a, c) => a.add(c), new THREE.Vector3()).multiplyScalar(1 / cs.length);
    // owning cabinet: its lane face passes through the hinge
    let best = { err: 9, s: 1, nx: 0, nz: 0, px: 0, pz: 0 };
    for (const ci of [lane.cabSouth, lane.cabNorth]) {
      const c = line.cabinets[ci]!.frame, zx = -c.uz, zz = c.ux;
      const s = Math.sign((f.cx - c.cx) * zx + (f.cz - c.cz) * zz);
      const dist = ((hinge.x - c.cx) * zx + (hinge.z - c.cz) * zz) * s; // signed distance of the hinge from the cabinet centre plane, toward the lane
      const err = Math.abs(dist - 0.1 - 0.02); // hinge sits 0.1 m + max(|xmin|, xmax) clearance (~0.014 to 0.031 m) out from the centre plane
      if (err < best.err) best = { err, s, nx: s * zx, nz: s * zz, px: c.cx + 0.1 * s * zx, pz: c.cz + 0.1 * s * zz };
    }
    return { hinge, cs, scs, centroid, n: new THREE.Vector3(best.nx, 0, best.nz), face: new THREE.Vector3(best.px, 0, best.pz) };
  });
  probe({ x: f.cx - 30 * f.uz, y: Y, z: f.cz + 30 * f.ux });
  for (const L of read()) {
    const across = L.centroid.clone().sub(L.hinge).dot(L.n);
    assert.ok(across > 0.15, `closed glass crosses the lane (${across.toFixed(3)} m)`);
    for (const c of L.scs) assert.ok(c.clone().sub(L.face).setY(0).dot(L.n) >= 0, `closed spine clears cabinet face (${c.clone().sub(L.face).setY(0).dot(L.n).toFixed(4)})`);
  }
  probe({ x: f.cx, y: Y, z: f.cz });
  for (const L of read()) {
    const alongU = L.centroid.clone().sub(L.hinge).dot(U);
    assert.ok(alongU < -0.15, `parked glass runs toward the unpaid side (${alongU.toFixed(3)} m)`);
    for (const c of L.cs) assert.ok(c.clone().sub(L.face).setY(0).dot(L.n) >= -1e-3, `parked glass corner stays out of the cabinet (${c.clone().sub(L.face).setY(0).dot(L.n).toFixed(4)})`);
    for (const c of L.scs) assert.ok(c.clone().sub(L.face).setY(0).dot(L.n) >= 0, `parked spine clears cabinet face (${c.clone().sub(L.face).setY(0).dot(L.n).toFixed(4)})`);
    assert.ok(L.centroid.clone().sub(L.face).setY(0).dot(L.n) > 0, 'parked glass centroid on the lane side');
  }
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
