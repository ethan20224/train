// The dorm tower: every ring, bridge, stair, open home and the garden can be walked, nothing traps anybody, the lift serves all eleven stops.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { HALCYON, PORTALS, SHELTER, TOWER as W } from '../src/layoutMetro';
import { findTarget } from '../src/core/interaction';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { carryAt, heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { groundY, inRegion } from '../src/player/regions';
import { CAPACITY, CX, CZ, DOOR, FLOORS, GALLERY, GARDEN, HOME, STAIRS, bayDir, bayKind, bayPoint, bridgeBay, floorY, homeNo, openBays, towerPlace, towerRegions, towerState } from '../src/world/metro/shelter/tower/plan';
import { TOWER_STOPS, callButton, doorAngle, floorButton, towerLift } from '../src/world/metro/shelter/tower/lift';
import { VILLAGE } from '../src/world/metro/shelter/plan';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const F = SHELTER.quarters.y, X = CX + W.wall, S = STAIRS, FAR = new Vector3(0, 0, 10);
const walk = (from: Vector3, to: readonly [number, number], step = 0.08): Vector3 => {
  let p = from.clone();
  for (let i = 0; i < 6000; i++) { const d = new Vector3(to[0] - p.x, 0, to[1] - p.z), len = d.length(); if (len < 1e-3) break; const r = resolve(p, p.clone().addScaledVector(d, Math.min(step, len) / len)); if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break; p = r; }
  return p;
};
const at = (x: number, z: number, y: number): Vector3 => { const h = heightAt(x, z, y); assert.ok(h !== null, `(${x.toFixed(2)}, ${z.toFixed(2)}) at ${y.toFixed(2)} is not walkable`); return new Vector3(x, h, z); };
const go = (p: Vector3, q: readonly [number, number], y: number, m: string): Vector3 => { const r = walk(p, q); assert.ok(Math.hypot(r.x - q[0], r.z - q[1]) < 0.05 && Math.abs(r.y - y) < 0.05, `${m}: wanted (${q[0].toFixed(2)}, ${y.toFixed(2)}, ${q[1].toFixed(2)}), ended at (${r.x.toFixed(2)}, ${r.y.toFixed(2)}, ${r.z.toFixed(2)})`); return r; };
const R0 = (GALLERY.r0 + GALLERY.r1) / 2, on = (b: number, r: number): [number, number] => { const [x, z] = bayDir(b); return [CX + x * r, CZ + z * r]; };
/** Along a ring, bay by bay, the short way or the long one. */
const round = (p: Vector3, from: number, to: number, y: number, r = R0): Vector3 => { const n = to - from, k = Math.sign(n) || 1; for (let i = 0; i !== n + k; i += k) p = go(p, on(from + i, r), y, `ring at bay ${from + i}`); return p; };
const run = (secs: number, feet: Vector3): void => { for (let i = 0; i < secs * 30; i++) { updateMetroRuntime(1 / 30, feet); const c = carryAt(feet.x, feet.z, feet.y); if (c) feet.y += c.y; } };

test('about 2,000 beds in ten rings of homes, all rock its own: clear of the refuge, the bores and the Halcyon hall', () => {
  assert.equal(CAPACITY, 2000);
  for (const k of FLOORS) assert.equal(Array.from({ length: W.bays }, (_, b) => homeNo(b)).filter(Boolean).length, W.homes, `floor ${k}`);
  assert.ok(W.topY + W.domeH + 0.6 < F - 0.6, 'the dome reaches the refuge floor');
  assert.ok(W.tunnel.pads[0]![4] + W.tunnel.crown < F - 0.25, 'the landing reaches the canteen floor');
  const rOut = W.wall + W.roomDepth + 1.2; for (const b of PORTALS) for (let s = 0; s < 200; s += 2) { const x = b.centre[0] - b.facing[0] * s, z = b.centre[2] - b.facing[1] * s; if (Math.hypot(x - CX, z - CZ) < rOut + 4) assert.ok(b.bedY - 1 > W.topY + W.domeH || b.bedY + 6 < W.gardenY, `${b.line} bore`); }
  const [hx, hz] = HALCYON.centre, [ux, uz] = HALCYON.dir; assert.ok(Math.abs(-(CX - hx) * uz + (CZ - hz) * ux) - rOut > 25);
});

let p = new Vector3();
test('from the little square through the portal, down the stairs to the top ring and back; 15 to 25 m, 30 degrees', () => {
  const T = W.tunnel, len = (W.well.x1 - T.first.x0) + 2 * T.pads[0]![2] + T.flights.reduce((a, f) => a + f[0] - f[1], 0) + 2 * T.pads[1]![3] + (T.end - CZ - W.wall);
  assert.ok(len > 15 && len < 25.2, `${len.toFixed(1)} m`); console.log(`     ${len.toFixed(1)} m, ${((F - W.topY)).toFixed(1)} m down`);
  assert.ok(Math.atan2(W.riser, W.going) <= Math.PI / 6 + 1e-9);
  const zs = (T.first.z0 + T.first.z1) / 2, route: Array<[number, number, number]> = [[W.well.x1 + 0.6, 43.3, F], [W.well.x1 - 0.2, zs, F], [CX, zs, T.pads[0]![4]], [CX, T.pads[1]![1], T.pads[1]![4]], [CX, T.end - 0.5, W.topY], [CX, CZ + R0, W.topY]];
  p = at(37.6, 43.0, F); for (const [x, z, y] of route) p = go(p, [x, z], y + (x === W.well.x1 - 0.2 ? -0.2 * Math.tan(Math.PI / 6) : 0), 'down');
  const top = p.clone(); for (const [x, z, y] of [...route].reverse().slice(1)) p = go(p, [x, z], y + (x === W.well.x1 - 0.2 ? -0.2 * Math.tan(Math.PI / 6) : 0), 'up'); go(p, [37.6, 43.0], F, 'back on the square'); p = top;
});
test('the stairwell is a hole for whoever is on the street: no step in from the side, no floor over it', () => {
  for (let x = W.well.x0; x < W.well.x1 - 0.7; x += 0.1) { const q = walk(at(x, 42.4, F), [x, 43.8]); assert.ok(q.z < W.well.z0 && Math.abs(q.y - F) < 0.01, `stepped into the stairwell at x ${x.toFixed(1)}: z ${q.z.toFixed(2)}`); }
  assert.equal(heightAt(34, 43.7, F), null);
});
test('every ring all the way round, its bridge to the lift core, round the core, and back', () => {
  for (const k of FLOORS) {
    const y = floorY(k), b = bridgeBay(k); let q = at(...on(b, R0), y); q = round(q, b, b + W.bays, y);
    q = go(q, on(b, 2.4), y, `bridge of floor ${k}`); for (let i = 0; i <= 28; i++) q = go(q, on(b + i, 2.4), y, `core of floor ${k}`); go(q, on(b, R0), y, `back over the bridge of floor ${k}`);
  }
});
test('the stairs: from the top ring to the garden and up again without the lift', () => {
  let q = at(...on(W.stairBay, R0), W.topY); const half = W.floorH / 2;
  const leg = (k: number): Array<[number, number, number]> => { const y = floorY(k), zl = CZ - (S.gap + S.half) / 2, zr = CZ + (S.gap + S.half) / 2, x0 = X + (S.wall + S.landing) / 2 + 0.2, x1 = X + (S.turn + S.back) / 2 - 0.1; return [[X - R0 * 0 - (W.wall - R0), CZ, y], [x0, CZ, y], [x0, zl, y], [x1, zl, y - half], [x1, zr, y - half], [x0, zr, y - 2 * half], [x0, CZ, y - 2 * half], [X - (W.wall - R0), CZ, y - 2 * half]]; };
  for (let k = W.floors; k >= 1; k--) for (const [x, z, y] of leg(k)) q = go(q, [x, z], y, `down from floor ${k}`);
  for (let k = 1; k <= W.floors; k++) for (const [x, z, y] of leg(k).reverse()) q = go(q, [x, z], y, `up to floor ${k}`);
});
test('two open homes on every floor can be walked into and out of; shut doors are walls', () => {
  for (const k of FLOORS) {
    const y = floorY(k), o = openBays(k); assert.ok(o[0] !== o[1] && o.every((b) => bayKind(k, b) === 'open'), `floor ${k}: ${o}`);
    for (const b of o) { let q = at(...on(b, R0), y); for (const [x, z] of [[DOOR.x, 0.9], [DOOR.x, HOME.z0 - 0.62], [0, HOME.z0 - 0.66], [0, HOME.z1 + 0.95], [0, HOME.z0 - 0.66], [DOOR.x, HOME.z0 - 0.62], [DOOR.x, 0.9]] as const) q = go(q, bayPoint(b, x, z), y, `home at bay ${b}, floor ${k}`); }
    for (let b = 0; b < W.bays; b++) if (['shut', 'ajar', 'wash', 'commons'].includes(bayKind(k, b))) { const q = walk(at(...on(b, R0), y), bayPoint(b, DOOR.x, -2)); assert.ok(Math.hypot(q.x - CX, q.z - CZ) < W.wall - 0.3, `through a shut door on floor ${k}, bay ${b}`); }
  }
});
test('railings and walls hold: random walks on every level never leave the floors', () => {
  let s = 11; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const k of [0, ...FLOORS]) { let q = at(...on(4, 13.6), floorY(k)); for (let i = 0; i < 3500; i++) { q = resolve(q, new Vector3(q.x + (rnd() - 0.5) * 1.6, q.y, q.z + (rnd() - 0.5) * 1.6)); assert.ok(towerPlace({ x: q.x, y: q.y + 1.6, z: q.z }) !== null, 'left the tower'); const r = Math.hypot(q.x - CX, q.z - CZ); if (k && Math.abs(q.y - floorY(k)) < 0.01 && r < GALLERY.r0 - 0.01 && r > W.lift.ringR) { const [bx, bz] = bayDir(bridgeBay(k)); assert.ok(Math.abs((q.x - CX) * bz - (q.z - CZ) * bx) < W.bridgeHalf - PLAYER.radius + 0.01, 'off the bridge'); } } }
});
test('garden: all of it hangs together, round the pool, the beds and the benches', () => {
  const reg = towerRegions().filter((r) => Math.abs(r.y - W.gardenY) < 0.01 && !r.ramp), N = 320, D = 0.1, open = new Uint8Array(N * N); let first = -1;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = CX + (i - N / 2) * D, z = CZ + (j - N / 2) * D; if (reg.some((r) => inRegion(r, x, z) && Math.abs(groundY(r, x, z) - W.gardenY) < 0.01)) { open[i * N + j] = 1; if (first < 0) first = i * N + j; } }
  const st = [first]; open[first] = 2; let n = 0; while (st.length) { const c = st.pop()!; n++; for (const d of [1, -1, N, -N]) if (open[c + d] === 1) { open[c + d] = 2; st.push(c + d); } }
  assert.equal(open.filter((v) => v === 1).length, 0, 'cut-off garden'); assert.ok(n * D * D > 250, `${(n * D * D).toFixed(0)} m2`); console.log(`     ${(n * D * D).toFixed(0)} m2 of garden to walk in`);
  for (const a of GARDEN.paths) go(at(CX + Math.sin(a) * 3.4, CZ + Math.cos(a) * 3.4, W.gardenY), [CX + Math.sin(a) * 13.6, CZ + Math.cos(a) * 13.6], W.gardenY, 'along a paved path'); // nothing stands on them
  for (const [x, z] of GARDEN.pool) assert.equal(heightAt(CX + x, CZ + z, W.gardenY), null, 'on the water');
});
test('lift: called with E at every landing, doors open only when it stands there, every button found by looking at it, and it carries you', () => {
  const eye = (f: Vector3): Vector3 => f.clone().setY(f.y + PLAYER.eyeHeight), aim = (f: Vector3, t: { x: number; y: number; z: number }): Vector3 => new Vector3(t.x, t.y, t.z).sub(eye(f)).normalize();
  for (const s of [10, 0, 7, 3, 9, 1, 5, 2, 8, 4, 6]) {
    const a = doorAngle(s), out = new Vector3(CX + Math.sin(a) * 2.5, floorY(s), CZ + Math.cos(a) * 2.5);
    if (towerLift.docked !== s) { assert.equal(heightAt(CX + Math.sin(a) * 1.4, CZ + Math.cos(a) * 1.4, floorY(s)), null, 'an open shaft'); assert.deepEqual(findTarget(out, eye(out), aim(out, callButton(s)), true), { kind: 'towerCall', stop: s }); }
    towerLift.call(s); run(30, out); assert.equal(towerLift.docked, s); assert.equal(towerLift.state, 'open');
    let q = go(out, [CX, CZ], floorY(s), 'into the cabin');
    for (let t = 0; t < TOWER_STOPS; t++) assert.deepEqual(findTarget(q, eye(q), aim(q, floorButton(t, towerLift.y, towerLift.angle)), true), { kind: 'towerFloor', stop: t, current: t === s }, `button ${t}`);
    const to = (s + 4) % TOWER_STOPS; assert.ok(towerLift.sendTo(to)); run(1.2, q); assert.equal(findTarget(q, eye(q), aim(q, floorButton(1, towerLift.y, towerLift.angle)), true), null, 'no buttons on the way');
    run(30, q); assert.ok(Math.abs(q.y - floorY(to)) < 0.01, `carried to ${q.y.toFixed(2)}`); const e = doorAngle(to); go(q, [CX + Math.sin(e) * 2.4, CZ + Math.cos(e) * 2.4], floorY(to), 'out of the cabin');
  }
  run(25, FAR); assert.equal(towerLift.state, 'idle');
});
test('the tower shutter: the way in stays a wall while the tower is being built, then opens', () => {
  towerState.built = false;
  try {
    const p = walk(at(CX, 29.6, W.topY), [CX, CZ + 13]);
    assert.ok(p.z > CZ + W.wall + 0.17, `walked through the tower shutter to z ${p.z.toFixed(2)}`);
  } finally { towerState.built = true; }
  const q = go(at(CX, 29.6, W.topY), [CX, CZ + R0], W.topY, 'onto the top ring');
  assert.ok(Math.hypot(q.x - CX, q.z - CZ) > W.rail, 'on the ring');
});

test('lift: the doors never shut on somebody in them, and a call from another floor is kept', () => {
  const s = towerLift.docked!, a = doorAngle(s), d = new Vector3(CX + Math.sin(a) * 1.85, floorY(s), CZ + Math.cos(a) * 1.85); towerLift.call(s); run(2, d); run(20, d); assert.equal(towerLift.state, 'open');
  const t = (s + 5) % TOWER_STOPS; towerLift.sendTo(t); run(3, d); assert.equal(towerLift.docked, s); run(1, FAR); run(0.5, FAR); towerLift.call(2); run(60, FAR); assert.equal(towerLift.docked, 2, 'the last call was forgotten');
});

test('every piece of it builds: finite, inside its rock, within the triangle budget', () => undefined);
{
  const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
  const { TOWER_PIECES, buildTowerPiece } = await import('../src/world/metro/shelter/tower/pieces'); let world = 0;
  for (const id of TOWER_PIECES) {
    const q = buildTowerPiece(id), pos = q.room.position, tris = q.room.index.length / 3 + (q.print?.index.length ?? 0) / 3 + q.many.reduce((n, m) => n + (m.geo.index.length / 3) * (m.matrices.length / 16), 0);
    assert.ok(pos.length > 0 && pos.every(Number.isFinite) && q.many.every((m) => m.matrices.every(Number.isFinite)), `${id}: broken numbers`);
    if (!id.startsWith('m.')) { world += tris; for (let i = 0; i < pos.length; i += 3) assert.ok(Math.hypot(pos[i]! - CX, pos[i + 2]! - CZ) < W.wall + 6.8 && pos[i + 1]! > W.gardenY - 1.2 && pos[i + 1]! < W.topY + W.domeH + 0.7, `${id}: something at (${pos[i]!.toFixed(1)}, ${pos[i + 1]!.toFixed(1)}, ${pos[i + 2]!.toFixed(1)})`); }
    console.log(`     ${id.padEnd(12)} ${tris.toLocaleString('en-US').padStart(9)} triangles`);
  }
  assert.ok(world < 6e5, `${world} triangles stand in the shaft`);
}
console.log(`\n${passed} tower checks passed (${VILLAGE ? 'Restored' : 'Classic'})`);
