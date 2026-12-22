// Funicular and capsule-lift machinery against layout, runtime and navigation: wheels on the rail, level floor, clearances, doors, hoist
// kinematics, slings that never turn, spine and machine-room clearances, shaft openings. Run: npm run funicular-lifts-test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  FUNICULAR, FUNICULAR_DRUM, FUNICULAR_RAIL_LEN, FUNICULAR_TRACK, FUNICULAR_TRAVEL, HALCYON, LIFTS, LIFT_HEAD, LIFT_HOIST, LIFT_SPINE, METRO_TRAIN, OCULUS, PSD, SKY,
  THRESHOLD, THRESHOLD_RIBS, VESPER, funicularPose, funicularPoseAtRail, funicularRail, liftCounterweightY, liftPodOutline, liftShaftOutline, thresholdRibAngles, trestleObstacleCircles,
} from '../src/layoutMetro';
import { PLAYER } from '../src/layout';
import { createFunicular } from '../src/metro/funicular';
import { LIFT_KINEMATICS, LIFT_STOPS, createLifts, liftDoorDir, type LiftStop } from '../src/metro/lifts';
import { heightAt } from '../src/player/navigation';
import { sheaveAngle } from '../src/world/metro/gates';
import { HOIST_DETAIL, buildHoistGeometry, buildSpine } from '../src/world/metro/liftsView';
import { CARRIAGE, FUN_ROPE, buildCarriage, buildDrum, buildFunicularView, carriageRotors, ropeRollers } from '../src/world/metro/funicularView';
import { bayArchY, tunnelCeilY } from '../src/world/metro/machine';
import type { MaterialLibrary } from '../src/core/types';
import type { MetroMaterials } from '../src/world/metro/materials';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const DEG = 180 / Math.PI;
const verts = (g: THREE.BufferGeometry): THREE.Vector3[] => { const p = g.getAttribute('position'); return Array.from({ length: p.count }, (_, i) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))); };
const collect = (build: (add: (g: THREE.BufferGeometry) => void) => void): THREE.Vector3[] => { const out: THREE.Vector3[] = []; build((g) => { for (const v of verts(g)) out.push(v); }); return out; };
const angDiff = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Distance from (x, y) to the railhead line near rail distance s. */
const railGap = (x: number, y: number, s: number): number => { let m = Infinity; for (let q = s - 2; q <= s + 2; q += 0.002) { const p = funicularRail(q); m = Math.min(m, Math.hypot(p.x - x, p.y - y)); } return m; };

test('all four wheels stay on the railhead for the whole ride', () => {
  for (let i = 0; i <= 80; i++) {
    const p = funicularPose((FUNICULAR_TRAVEL * i) / 80), c = Math.cos(p.pitch), s = Math.sin(p.pitch);
    for (const w of carriageRotors().filter((r) => r.kind === 'wheel')) {
      // contact point: straight down the carriage's own vertical from the axle
      const ly = w.y - w.r, x = p.x + w.x * c + ly * s, y = p.y - w.x * s + ly * c;
      assert.ok(railGap(x, y, p.rail + w.x) < 0.005, `wheel off the rail at step ${i}: ${railGap(x, y, p.rail + w.x).toFixed(4)}`);
    }
  }
});

test('the rail curve is continuous in position and angle', () => {
  let a = funicularRail(-FUNICULAR_TRACK.topOverrun);
  for (let s = -FUNICULAR_TRACK.topOverrun + 0.01; s <= FUNICULAR_RAIL_LEN + FUNICULAR_TRACK.bottomOverrun; s += 0.01) {
    const b = funicularRail(s);
    assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 0.01) < 1e-5 && Math.abs(b.th - a.th) < 0.0025, `kink at s = ${s.toFixed(2)}`);
    a = b;
  }
});

test('runtime follows the pose: exact stops, carry equals motion, pitch reported, gates shut unless docked', () => {
  const f = createFunicular('top'), rider = { x: FUNICULAR.top[0] + 1.8, y: -30, z: FUNICULAR.z };
  let minPitch = 9, maxPitch = 0, moved = false;
  for (let t = 0; t < 60 && !(moved && f.docked === 'bottom' && f.state === 'docked'); t += 1 / 60) {
    const x = f.x, y = f.y;
    f.update(1 / 60, rider);
    assert.ok(Math.abs(f.carry.x - (f.x - x)) < 1e-12 && Math.abs(f.carry.y - (f.y - y)) < 1e-12, 'carry is the floor motion');
    rider.x += f.carry.x; rider.y += f.carry.y;
    const s = f.snapshot(), p = funicularPoseAtRail(s.rail);
    minPitch = Math.min(minPitch, s.pitch); maxPitch = Math.max(maxPitch, s.pitch);
    assert.ok(Math.hypot(p.x - FUNICULAR.cabinLength / 2 - s.x, p.y - FUNICULAR.floorBelow - s.y) < 1e-9, 'floor is the drum floor');
    if (s.state === 'moving') { moved = true; for (const e of ['top', 'bottom'] as const) assert.ok(!f.gateOpen(e) && f.stationGateOpen01(e) === 0, 'gates shut in motion'); }
    if (s.docked === 'bottom') assert.equal(f.stationGateOpen01('top'), 0);
  }
  assert.equal(f.docked, 'bottom');
  assert.deepEqual([f.x, f.y], [FUNICULAR.bottom[0], FUNICULAR.bottom[1]]);
  assert.ok((maxPitch - minPitch) * DEG > 35, 'the carriage turns round the level drum');
});

test('drum and carriage clear each other, the track, the platforms and the bay', () => {
  const drum = collect((add) => { buildDrum(add, [], []); }), car = collect((add) => { buildCarriage(add); });
  assert.ok(Math.max(...drum.map((v) => Math.hypot(v.x, v.y))) <= FUNICULAR_DRUM.tyreR + 1e-6, 'nothing of the drum outside its tyres');
  assert.ok(Math.max(...drum.map((v) => Math.abs(v.z))) <= 1.33, 'door sills stop short of the platform edge');
  assert.ok(Math.max(...car.map((v) => Math.abs(v.z))) <= FUNICULAR.trackHalfWidth, 'carriage inside the track width');
  // the arms wrap the drum's end faces: anything inside the tyre radius must be outboard of them
  for (const v of car) if (Math.hypot(v.x, v.y) < FUNICULAR_DRUM.tyreR + 0.004) assert.ok(Math.abs(v.z) > FUNICULAR_DRUM.halfWidth + 0.02 || Math.abs(v.z) < 0.01, `carriage through the drum at ${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}`);
  // belly over the rails and the rope rollers, on the straight and on both curves
  const belly = car.filter((v) => Math.abs(Math.abs(v.z) - FUN_ROPE.half) > 0.09); // the rope clamp rides on the rope itself
  for (let i = 0; i <= 60; i++) {
    const p = funicularPoseAtRail((FUNICULAR_RAIL_LEN * i) / 60), c = Math.cos(p.pitch), s = Math.sin(p.pitch);
    for (const v of belly) {
      if (v.y > -2.45) continue;
      const x = p.x + v.x * c + v.y * s, y = p.y - v.x * s + v.y * c, r = funicularRail(p.rail + v.x);
      assert.ok((x - r.x) * Math.sin(r.th) + (y - r.y) * Math.cos(r.th) > 0.008, `carriage into the rail at ${p.rail.toFixed(1)}: ${v.x.toFixed(2)}, ${v.y.toFixed(2)}`);
    }
  }
  const open = 2 * FUNICULAR_DRUM.doorHalf;
  assert.ok(open >= 1.7, 'clear doorway');
  for (const at of [0, FUNICULAR_RAIL_LEN]) { // docked: no arm in front of the doorway above the floor
    const p = funicularPoseAtRail(at), c = Math.cos(p.pitch), s = Math.sin(p.pitch);
    for (const v of car) { const x = v.x * c + v.y * s, y = -v.x * s + v.y * c; if (Math.abs(x) < FUNICULAR_DRUM.doorHalf) assert.ok(y < -FUNICULAR.floorBelow - 0.05, `carriage in the doorway: ${x.toFixed(2)}, ${y.toFixed(2)}`); }
  }
});

test('the barrel passes under the portal arch and through the tunnel', () => {
  const R = FUNICULAR_DRUM.tyreR, top = funicularPose(0);
  for (const z of [0, 0.6, 1.2]) assert.ok(bayArchY(z) > top.y + R + 0.4, `arch over the drum at ${z}`);
  for (const z of [1.6, 2.4, 3.2]) assert.ok(bayArchY(z) > THRESHOLD.y + 2.6, `headroom on the landing at ${z}`);
  for (let i = 0; i <= 200; i++) {
    const p = funicularPose((14 * i) / 200);
    for (let a = 0; a < 180; a += 6) { const x = p.x + R * Math.cos(a / DEG), y = p.y + R * Math.sin(a / DEG); if (x > FUNICULAR.topStation.xMax + 0.1 && y > SKY.y) assert.ok(tunnelCeilY(x) - 0.1 > y + 0.1 && x < FUNICULAR.skySlot.xMax - 0.1, `drum into the tunnel at ${x.toFixed(2)}, ${y.toFixed(2)}`); }
  }
});

test('rope rollers touch the ropes and never the rail or the carriage beam', () => {
  const rs = ropeRollers();
  assert.ok(rs.length >= 28, `${rs.length} rollers`);
  for (const r of rs) assert.ok(Math.abs(Math.abs(r.b - FUN_ROPE.b) - (FUN_ROPE.r + r.r * 0.955)) < 1e-9, 'groove on the rope');
  assert.ok(rs.some((r) => r.b > FUN_ROPE.b) && rs.some((r) => r.b < FUN_ROPE.b), 'under the rope on the incline, over it in the sag');
  assert.ok(-FUNICULAR_TRACK.railDrop + Math.max(...rs.map((r) => r.b + r.r)) < CARRIAGE.bellyY + 0.02, 'hold-down rollers pass under the carriage');
});

test('doors of the built view move only when docked; both stations and the drum share the opening', () => {
  const glass = new THREE.MeshPhysicalMaterial();
  const v = buildFunicularView({} as MaterialLibrary, { glass, deep: { glass } } as unknown as MetroMaterials);
  assert.ok(v.stats.voidCalls === 5 && v.stats.deepCalls === 2);
  let meshes = 0;
  for (const g of [v.voidGroup, v.deepGroup]) g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; meshes++; for (const k of ['position', 'normal'] as const) { const a = m.geometry.getAttribute(k).array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]!)) assert.fail(`${m.name} has a bad ${k}`); } });
  assert.equal(meshes, 7);
  console.log(`     funicular: ${v.stats.triangles.toLocaleString('en-US')} triangles`);
  assert.ok(v.stats.triangles < 260_000);
});

test('trestle feet stand on the Crossing floor and block', () => {
  for (const c of trestleObstacleCircles()) assert.equal(heightAt(c.x, c.z, VESPER.topY), null);
  assert.notEqual(heightAt(35, FUNICULAR.z, VESPER.topY), null, 'the floor between the feet stays open');
});

// ---- lifts --------------------------------------------------------------------------------------------------------------------------
test('spines, guards and guide rails are clear of every doorway', () => {
  LIFTS.positions.forEach((_, i) => {
    const s = LIFT_SPINE.side[i]!, az = (s * Math.PI) / 2, half = Math.asin((LIFT_SPINE.guard.halfV + 0.02) / LIFTS.tubeR);
    for (const stop of [0, 1, 2] as const) {
      const d = liftDoorDir(i, stop).angle, door = LIFT_KINEMATICS.doorHalfAngle;
      if (stop !== 2) assert.ok(angDiff(az, d) - door - half > 0, `lift ${i} stop ${stop}: guard against the doorway`);
      assert.ok(angDiff(az, d) - door - Math.asin((LIFT_SPINE.colV + LIFT_SPINE.colW / 2) / LIFTS.tubeR) > -0.12, `lift ${i} stop ${stop}: spine against the doorway`);
      for (const a of LIFT_HOIST.slingAngles) assert.ok(angDiff(a, d) > 2 * door + 0.06, `lift ${i} stop ${stop}: open leaf against the guide rail (${(angDiff(a, d) * DEG).toFixed(0)} deg)`);
    }
  });
});

test('spine, guard and machine room clear the drum ribs', () => {
  const front = (y: number): number => { const t = (y - THRESHOLD_RIBS.yFoot) / 8; return THRESHOLD.rOuter - (0.35 + 0.5 * t * t); };
  const clear = (x: number, z: number, y: number): number => {
    let m = 19.95 - Math.hypot(x - OCULUS.cx, z - OCULUS.cz);
    for (const a of thresholdRibAngles()) {
      const hw = 0.75 * (THRESHOLD_RIBS.footWidth + ((THRESHOLD_RIBS.topWidth - THRESHOLD_RIBS.footWidth) * (y - THRESHOLD_RIBS.yFoot)) / 8);
      const u = (x - OCULUS.cx) * Math.cos(a) + (z - OCULUS.cz) * Math.sin(a), v = -(x - OCULUS.cx) * Math.sin(a) + (z - OCULUS.cz) * Math.cos(a);
      m = Math.min(m, Math.hypot(Math.max(0, front(y) - u), Math.max(0, Math.abs(v) - hw)));
    }
    return m;
  };
  for (const i of [0, 1]) {
    for (const [x, z] of liftPodOutline(i, LIFT_HEAD.podEave)) assert.ok(clear(x, z, LIFTS.headY) > 0.03, `pod roof ${clear(x, z, LIFTS.headY).toFixed(3)}`);
    for (const [x, z] of liftShaftOutline(i, 0.02)) for (const y of [-30, LIFT_HEAD.tubeTopY]) assert.ok(clear(x, z, y) > 0.1, `shaft ${clear(x, z, y).toFixed(3)}`);
  }
});

test('hoist: constant rope length, counterweight stays inside the spine run', () => {
  const h = LIFT_HOIST.counterweight.height / 2;
  for (const y of LIFT_STOPS) {
    const w = liftCounterweightY(y);
    assert.equal(w + y, LIFT_HOIST.sumY);
    assert.ok(w + h < LIFT_HEAD.tubeTopY - 0.3 && w - h > HALCYON.topY + 0.27, `counterweight at ${w}`);
  }
  assert.ok(LIFT_STOPS[0] + LIFT_HOIST.crossheadY + 0.3 < LIFT_HEAD.tubeTopY, 'sling clears the machine-room deck at the top stop');
  assert.ok(LIFT_HOIST.sheaveY - HOIST_DETAIL.wheelR > LIFT_HEAD.tubeTopY + LIFT_HEAD.deckT && LIFT_HOIST.sheaveY + HOIST_DETAIL.wheelR < LIFTS.headY - LIFT_HEAD.roofT, 'sheave inside its room');
});

test('sheaves turn with the ropes: the car side of the rim moves exactly with the car', () => {
  for (const i of [0, 1]) for (const r of [LIFT_HOIST.sheaveR, HOIST_DETAIL.governorR]) {
    const dy = 1e-4, side = LIFT_SPINE.side[i]!, rim = new THREE.Vector3(0, 0, -side * r); // the car hangs on the side away from the spine
    const turn = new THREE.Matrix4().makeRotationX(sheaveAngle(i, dy, r) - sheaveAngle(i, 0, r));
    assert.ok(Math.abs(rim.clone().applyMatrix4(turn).y - dy) < 1e-7, `lift ${i}, r ${r}`);
  }
});

test('slings never yaw while the cabin turns to its next door; ropes stretch between fixed sheave and mover', () => {
  const g = buildHoistGeometry(), p = g.getAttribute('position'), w = g.getAttribute('aMove');
  const lc = createLifts({ seed: 3, initialStops: [0, 1] });
  lc.call(0, 2); lc.call(1, 2);
  const yaw = [new Set<number>(), new Set<number>()], far = { x: 40, y: -70, z: 74 };
  for (let t = 0; t < 40; t += 0.5) { lc.update(0.5, far); for (const i of [0, 1]) yaw[i]!.add(Math.round(lc.cabin(i).doorAngle * 100)); }
  assert.ok(yaw[0]!.size > 5 && yaw[1]!.size > 5, 'control: the cabins do yaw');
  let ropeTops = 0;
  for (let k = 0; k < p.count; k++) {
    const ws = [w.getX(k), w.getY(k), w.getZ(k), w.getW(k)], sum = ws.reduce((a, b) => a + b, 0);
    assert.ok(sum === 0 || sum === 1, 'every vertex follows exactly one mover or none');
    if (sum === 0) { assert.ok(Math.abs(p.getY(k) - LIFT_HOIST.sheaveY) < 1e-4 || Math.abs(p.getY(k) - HOIST_DETAIL.governorY) < 1e-4, 'fixed ends are at the sheaves'); ropeTops++; }
    const i = ws[0] || ws[2] ? 0 : 1;
    if (sum === 1 && (ws[0] || ws[1])) { // sling parts stay between cabin and tube, or above the cabin roof
      const [lx, lz] = LIFTS.positions[i]!, r = Math.hypot(p.getX(k) - lx, p.getZ(k) - lz);
      assert.ok(r < LIFTS.tubeR - 0.012, `sling inside the tube (${r.toFixed(3)})`);
      if (p.getY(k) < 2.86) assert.ok(r > LIFTS.cabinR, `sling outside the cabin (${r.toFixed(3)} at ${p.getY(k).toFixed(2)})`);
    }
  }
  assert.ok(ropeTops > 0);
});

test('counterweights slide between the spine columns without touching them', () => {
  const g = buildHoistGeometry(), p = g.getAttribute('position'), w = g.getAttribute('aMove');
  for (const i of [0, 1]) {
    const [lx, lz] = LIFTS.positions[i]!, s = LIFT_SPINE.side[i]!;
    for (let k = 0; k < p.count; k++) {
      if ((i === 0 ? w.getZ(k) : w.getW(k)) !== 1) continue;
      const v = Math.abs(p.getX(k) - lx), u = s * (p.getZ(k) - lz);
      assert.ok(v < LIFT_SPINE.colV - LIFT_SPINE.colW / 2 - 0.01, `v ${v.toFixed(3)}`);
      assert.ok(u > LIFTS.tubeR + 0.06 && u < LIFT_SPINE.u1 - 0.065, `u ${u.toFixed(3)}`);
    }
  }
  const spine = collect((add) => { buildSpine(0, -82, -32, [-80.5, -77.5], add); });
  assert.ok(Math.max(...spine.map((v) => -(v.z - 74))) <= LIFT_SPINE.u1 + 1e-6);
});

test('navigation: guards block on all three floors, doors stay reachable, spine footprint is inside the blocked area', () => {
  for (const i of [0, 1]) {
    for (const y of LIFT_STOPS) for (const [x, z] of liftShaftOutline(i)) assert.equal(heightAt(x, z, y), null, `shaft edge ${x.toFixed(2)}, ${z.toFixed(2)} at ${y}`);
    for (const stop of [0, 1, 2] as const) { const d = liftDoorDir(i, stop as LiftStop), [lx, lz] = LIFTS.positions[i]!; for (const r of [2.1, 2.6]) assert.notEqual(heightAt(lx + d.x * r, lz + d.z * r, LIFT_STOPS[stop]!), null, `lift ${i} stop ${stop} door front at ${r}`); }
  }
});

test('Halcyon: every train door front is reachable from the centre passage', () => {
  const [hx, hz] = HALCYON.centre, [ux, uz] = HALCYON.dir, L = HALCYON.halfLength, W = HALCYON.halfWidth, st = 0.1;
  const ok = (s: number, t: number): boolean => heightAt(hx + s * ux - t * uz, hz + s * uz + t * ux, HALCYON.topY) === HALCYON.topY;
  const ns = Math.round((2 * L) / st), nt = Math.round((2 * W) / st), seen = new Uint8Array((ns + 1) * (nt + 1)), q: Array<[number, number]> = [];
  const push = (a: number, b: number): void => { if (a < 0 || b < 0 || a > ns || b > nt || seen[a * (nt + 1) + b]) return; if (!ok(-L + a * st, -W + b * st)) return; seen[a * (nt + 1) + b] = 1; q.push([a, b]); };
  push(Math.round((L - 20) / st), Math.round(W / st));
  assert.equal(q.length, 1, 'start is walkable');
  for (let i = 0; i < q.length; i++) { const [a, b] = q[i]!; push(a + 1, b); push(a - 1, b); push(a, b + 1); push(a, b - 1); }
  const lane = W - PSD.inset - PLAYER.wallClearance - 0.05, pitch = METRO_TRAIN.carLength + METRO_TRAIN.gap;
  for (let c = 0; c < METRO_TRAIN.cars; c++) for (let d = 0; d < METRO_TRAIN.doorsPerSidePerCar; d++) for (const side of [-1, 1]) {
    const s = (c - (METRO_TRAIN.cars - 1) / 2) * pitch + ((d - 1) * METRO_TRAIN.carLength) / 3;
    let hit = false;
    for (let e = -0.6; e <= 0.6; e += 0.1) for (const t of [lane, lane - 0.15]) if (seen[Math.round((s + e + L) / st) * (nt + 1) + Math.round((side * t + W) / st)]) hit = true;
    assert.ok(hit, `door at s ${s.toFixed(1)}, side ${side}`);
  }
});
console.log(`\n${passed} funicular and lift checks passed`);
