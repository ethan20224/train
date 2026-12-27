// Both versions: shelter-test.ts runs on the Restored station's plan, shelter-classic-test.ts runs the same checks on Classic's.
// Shelter (spec 7.10): door and navigation states, the lever, the blast-door sequence, and the way down from the Ghost Station's door.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { CAVERN, HALCYON, PORTAL, PORTALS, SHELTER } from '../src/layoutMetro';
import { findTarget } from '../src/core/interaction';
import { boardwalkPlan } from '../src/metro/walks';
import { createDrill, DRILL } from '../src/metro/drill';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { createTimetable } from '../src/metro/timetable';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { LEVER_AT, SHELTER_TIMING, mouthClosed01, shelter } from '../src/world/metro/shelter/control';
import { CHAMBERS, type ChamberId } from '../src/world/metro/shelter/deepSec/config';
import { deepSec } from '../src/world/metro/shelter/deepSec/state';
import { COTS, DOORS, FLIGHTS_OLD, LANDINGS_OLD, ROOMS, RUNS, SQUARE, VILLAGE, crownOf, feetOf, refugeRegions, roundOf, type RoomId } from '../src/world/metro/shelter/plan';
import { inRegion } from '../src/player/regions';
import { FROM_ABOVE, FROM_GARDEN, TO_STREET, opens, press, route as follow, throughLock } from './citadel/through';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const { gallery: G, quarters: Q, mouth: M, deepWay: D } = SHELTER, DT = 1 / 30;
const FAR = new Vector3(0, 0, 10);
const walk = (from: Vector3, to: readonly [number, number], step = 0.08): Vector3 => {
  let p = from.clone();
  for (let i = 0; i < 5000; i++) {
    const d = new Vector3(to[0] - p.x, 0, to[1] - p.z), len = d.length();
    if (len < 1e-3) break;
    const r = resolve(p, p.clone().addScaledVector(d, Math.min(step, len) / len));
    if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break;
    p = r;
  }
  return p;
};
const at = (x: number, z: number, y: number): Vector3 => { const h = heightAt(x, z, y); assert.ok(h !== null, `(${x}, ${z}) at ${y} is not walkable`); return new Vector3(x, h, z); };
const arrive = (p: Vector3, x: number, z: number, y: number, m: string): void => assert.ok(Math.hypot(p.x - x, p.z - z) < 0.05 && Math.abs(p.y - y) < 0.05, `${m}: ended at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`);

const tt = createTimetable({ seed: 42 });
for (let i = 0; i < 3000; i++) tt.update(DT);
const drill = createDrill(tt);
const run = (secs: number, feet: Vector3 = FAR, each?: () => void): void => { for (let i = 0; i < Math.round(secs / DT); i++) { tt.update(DT); drill.update(DT); shelter.sync(); updateMetroRuntime(DT, feet); each?.(); } };
const until = (phase: string, feet: Vector3 = FAR, each?: () => void): void => { for (let i = 0; i < 400 / DT; i++) { run(DT, feet, each); if (shelter.state.phase === phase) return; } throw new Error(`never ${phase}`); };
const deck = boardwalkPlan(1).path!.stations.reduce((b, s) => (Math.abs(s.x - Q.doorX) < Math.abs(b.x - Q.doorX) ? s : b));
const deckAt = (): Vector3 => at(Q.doorX, deck.z, deck.y);
const inside: readonly [number, number] = [Q.doorX, 50.6];
/** From the gallery's back door down the Deep Way: to the main street, or in the Restored station to the landing of the Great Lock. */
const DEEP: ReadonlyArray<readonly [number, number, number]> = [[-4.3, 134.3, G.y], [-4.3, 141, G.y], [66.4, 141, -56], ...(VILLAGE ? FROM_ABOVE : [[66.4, 42.4, Q.y], [61, 42.4, Q.y]] as const)];
/** Somebody at a point for a while (the Great Lock's doors and washes run on real time). */
const pass = (secs: number, feet: Vector3): void => run(secs, feet);
/** East along the main street of the Restored refuge: past the head of the tower's stairs, round the fountain and the tree. */
const past: ReadonlyArray<readonly [number, number]> = [[36.6, 42.3], [38.2, 43.75], [45.3, 43.75], [46.2, 43.0]];

test('blast doors: every mouth open at 0, shut at 1, monotone, one after another with Meridian first', () => {
  for (let b = 0; b < PORTALS.length; b++) {
    assert.equal(mouthClosed01(b, 0), 0); assert.equal(mouthClosed01(b, 1), 1);
    let prev = 0; for (let k = 0; k <= 200; k++) { const v = mouthClosed01(b, k / 200); assert.ok(v >= prev); prev = v; }
  }
  const at50 = PORTALS.map((p, i) => [mouthClosed01(i, 0.5), p.line] as const);
  assert.equal(new Set(at50.map((q) => q[0].toFixed(4))).size, 12, 'mouths move together');
  assert.ok(Math.min(...at50.filter((q) => q[1] === 'meridian').map((q) => q[0])) > Math.max(...at50.filter((q) => q[1] === 'halcyon').map((q) => q[0])));
});

test('service way: from the mouth down every flight to the gallery and back; stairs no steeper than 30 degrees', () => {
  for (const f of FLIGHTS_OLD) assert.ok((Math.atan2(Math.abs(f.yTo - f.yFrom), Math.abs(f.to - f.from)) * 180) / Math.PI < 30);
  assert.ok(Math.abs(LANDINGS_OLD.at(-1)!.y - G.y) < 1e-9);
  const route: Array<readonly [number, number, number]> = [...LANDINGS_OLD.map((l) => [l.x, l.z, l.y] as const), [G.door.x, 131.2, G.y], [G.lever.x, 130.9, G.y]];
  let p = at(M[0], M[2] + 0.8, M[1]);
  for (const [x, z, y] of route) { p = walk(p, [x, z]); arrive(p, x, z, y, 'down'); }
  for (const [x, z, y] of [...route].reverse()) { p = walk(p, [x, z]); arrive(p, x, z, y, 'up'); }
  arrive(walk(p, [M[0], M[2] + 0.8]), M[0], M[2] + 0.8, M[1], 'back at the mouth');
});

test('ghost link: the iron door stays a wall until the director joins the two, then is a way through', () => {
  updateMetroRuntime(DT, FAR);
  assert.equal(heightAt(M[0], M[2] - 1, M[1]), null);
  const shut = walk(at(M[0], 154.1, M[1]), [M[0], M[2] + 3]);
  assert.ok(shut.z < 154.3, `walked through the shut iron door from the platform to z ${shut.z.toFixed(2)}`);
  shelter.setGhostLink(true);
  let p = at(M[0], M[2] - 3.2, M[1]);
  p = walk(p, [M[0], M[2] + 3]); arrive(p, M[0], M[2] + 3, M[1], 'through the iron door');
  shelter.setGhostLink(false);
  assert.equal(heightAt(M[0], M[2] - 1, M[1]), null);
});

test('Ghost Station platform, through the iron door, down the tunnel to the command gallery', () => {
  shelter.setGhostLink(true);
  updateMetroRuntime(DT, FAR);
  let p = at(M[0], 150, M[1]);
  for (const [x, z, y] of [[M[0], M[2] + 0.8, M[1]], ...LANDINGS_OLD.map((l) => [l.x, l.z, l.y]), [G.door.x, 131.2, G.y], [G.lever.x, 130.9, G.y]] as Array<[number, number, number]>) {
    p = walk(p, [x, z]); arrive(p, x, z, y, 'from the platform');
  }
  shelter.setGhostLink(false);
});

test('gallery is sealed: slot, lever, cabinets and walls hold against random walks', () => {
  let s = 1; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  let p = at(0, 131, G.y);
  for (let i = 0; i < 6000; i++) {
    p = resolve(p, new Vector3(p.x + (rnd() - 0.5) * 1.4, p.y, p.z + (rnd() - 0.5) * 1.4));
    assert.ok(p.z > G.zMin + PLAYER.radius - 0.05, `through the slot at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    if (p.y > G.y - 0.01 && p.z < G.zMax) assert.ok(Math.hypot(p.x - G.lever.x, p.z - G.lever.z) > 0.35, 'inside the lever');
  }
});

test('lever: a target only when attached, close, and looked at', () => {
  const feet = new Vector3(G.lever.x, G.y, G.lever.z + 1.0), eye = feet.clone().setY(G.y + PLAYER.eyeHeight), to = new Vector3(LEVER_AT.x, LEVER_AT.y, LEVER_AT.z).sub(eye).normalize();
  assert.equal(shelter.toggle(), false, 'no drill attached');
  assert.equal(findTarget(feet, eye, to, true), null);
  shelter.attach(drill);
  assert.deepEqual(findTarget(feet, eye, to, true), { kind: 'switch' });
  assert.equal(findTarget(feet, eye, to.clone().negate(), true), null, 'looking away');
  const far = feet.clone().setZ(G.lever.z + SHELTER_TIMING.reach + 0.3);
  assert.equal(findTarget(far, far.clone().setY(G.y + 1.7), new Vector3(0, -0.2, -1).normalize(), true), null, 'too far');
  assert.equal(findTarget(new Vector3(G.lever.x, -46, G.lever.z), eye, to, true), null, 'another level');
});

test('visor: down unless somebody is in the gallery', () => {
  run(3); assert.equal(shelter.visor01, 0);
  run(3, new Vector3(0, G.y, 131)); assert.equal(shelter.visor01, 1);
  run(3, new Vector3(0, -46, 100)); assert.equal(shelter.visor01, 0);
});

test('normal service: the quarters door is a wall from the boardwalk, also for someone standing against it', () => {
  updateMetroRuntime(DT, FAR);
  const p = walk(deckAt(), inside);
  assert.ok(p.z > CAVERN.transept.zMin + 1, `walked through the wall to z ${p.z.toFixed(2)}`);
  const q = walk(p, inside); assert.ok(q.z > CAVERN.transept.zMin + 1);
});

test('drill: the door opens the way in only when it has opened; the light starts at once; it stays sealed', () => {
  assert.equal(shelter.toggle(), true);
  assert.equal(shelter.engaged, true);
  run(3); assert.ok(shelter.state.amber01 > 0 && shelter.state.horn01 === 1);
  assert.equal(shelter.lever01, 1); assert.equal(shelter.visor01, 1, 'the slot is up for the whole drill');
  let sawBlocked = false;
  until('sealed', FAR, () => {
    const open = heightAt(Q.doorX, 54.2, Q.y) !== null;
    assert.equal(open, shelter.door01 >= SHELTER_TIMING.passable);
    if (!open && shelter.state.blastDoors01 === 1) sawBlocked = true;
  });
  assert.ok(sawBlocked);
  run(120); assert.equal(shelter.state.phase, 'sealed');
  let p = walk(deckAt(), inside); arrive(p, inside[0], inside[1], Q.y, 'into the airlock');
  if (VILLAGE) { p = follow(p, FROM_GARDEN, 'down the garden tunnel'); p = throughLock(p, pass); p = follow(p, TO_STREET, 'to Main Street'); assert.equal(shelter.state.phase, 'sealed', 'the Lock lets people in while the station is sealed'); }
  for (const [x, z] of [...(VILLAGE ? [] : [[Q.doorX, 42.4]] as const), [47, 42.4], [47, 36.1], [48.4, 34.2], [48.4, 25], [52, 22.6], [52, 19.6], [39.9, 19.6], ...(VILLAGE ? [[39.9, 40.95], [38.7, 41.0], [36.0, 42.4]] : [[39.9, 42.4]]), [Q.doorX, 42.4]] as ReadonlyArray<readonly [number, number]>) { p = walk(p, [x, z]); arrive(p, x, z, Q.y, `room (${x}, ${z})`); }
  // nobody can stand where a cot comes down
  for (let i = 0; i < COTS.n; i++) assert.equal(heightAt(COTS.x0 + i * COTS.pitch, COTS.z + 0.5, Q.y), null);
});

test('nobody is trapped: the door shuts behind the drill, opens for whoever comes out, and shuts again', () => {
  let p = at(39.9, 25, Q.y);
  shelter.toggle();
  until('idle', p);
  assert.equal(shelter.state.hiddenDoors01, 0); assert.equal(shelter.door01, 0, 'nobody near: it goes back to being a wall');
  for (const [x, z] of [...(VILLAGE ? [[39.9, 40.95], [38.7, 41.0], [36.0, 42.4]] : [[39.9, 42.4]]), [Q.doorX, 42.4], ...(VILLAGE ? [] : [[Q.doorX, 48]] as const)] as ReadonlyArray<readonly [number, number]>) p = walk(p, [x, z]);
  if (VILLAGE) { p = walk(p, [Q.doorX, 43.2]); run(0.1, p); assert.ok(press(p, 'exit'), 'from the street the garden\u2019s door opens'); opens(pass, p, 'exit'); p = follow(p, [[Q.doorX, 46.4, Q.y], [23.6, 46.4, Q.y], [23.6, 50, Q.y], [Q.doorX, 50.6, Q.y]], 'round the stairwell'); }
  run(3, p); assert.equal(shelter.door01, 1, 'opens from inside without a drill');
  for (const [x, z] of [[Q.doorX, 51], [Q.doorX, deck.z]] as const) { p = walk(p, [x, z]); updateMetroRuntime(DT, p); }
  arrive(p, Q.doorX, deck.z, deck.y, 'out on the boardwalk');
  run(4, p); assert.equal(shelter.door01, 0);
  assert.ok(walk(p, inside).z > CAVERN.transept.zMin + 1, 'shut again');
});

const walkThroughChamber = (p: Vector3, id: ChamberId, fromSide: 'a' | 'b'): Vector3 => {
  const ch = CHAMBERS[id], dIn = ch.doors[fromSide], dOut = ch.doors[fromSide === 'a' ? 'b' : 'a'];
  const stopFor = (d: typeof dIn, out: boolean): readonly [number, number] => {
    const face = (out ? -d.insideSign : d.insideSign) > 0 ? d.p1 : d.p0;
    const coord = face + (out ? -d.insideSign : d.insideSign) * 0.45;
    return d.axis === 'x' ? [coord, d.at] : [d.at, coord];
  };
  const mid: readonly [number, number] = [(ch.box.x0 + ch.box.x1) / 2, (ch.box.z0 + ch.box.z1) / 2];
  for (let i = 0; i < 400 && !deepSec.doors[dOut.id].shut; i++) run(DT, p);
  p = walk(p, stopFor(dIn, true)); run(0.1, p);
  assert.ok(deepSec.press(dIn.id, p), `${dIn.id} should open`);
  for (let i = 0; i < 200 && !deepSec.doors[dIn.id].passable; i++) run(DT, p);
  assert.ok(deepSec.doors[dIn.id].passable, `${dIn.id} never became passable`);
  p = walk(p, mid); run(0.1, p);
  assert.ok(deepSec.press(`${id}.scan`, p), `${id}.scan should start`);
  for (let i = 0; i < 400 && !deepSec.doors[dOut.id].passable; i++) run(DT, p);
  assert.ok(deepSec.doors[dOut.id].passable, `${dOut.id} never opened after scan`);
  const out = stopFor(dOut, true);
  p = walk(p, out); arrive(p, out[0], out[1], ch.y, `exited ${id}`);
  for (let i = 0; i < 400 && !deepSec.doors[dOut.id].shut; i++) run(DT, p);
  return p;
};

test('Deep Way: from the gallery down to the main street and back up, no steeper than 30 degrees, clear of every bore', () => {
  if (VILLAGE) assert.ok(Math.abs(RUNS.at(-1)!.yTo - FROM_ABOVE[0]![2]) < 1e-9 && RUNS.length === 10);
  for (const r of RUNS) assert.ok((Math.atan2(Math.abs(r.yTo - r.yFrom), Math.abs(r.to - r.from)) * 180) / Math.PI < 30);
  let p = at(G.door.x, 131.2, G.y);
  if (VILLAGE) {
    deepSec.reset();
    p = walk(p, [-4.3, 134.3]); arrive(p, -4.3, 134.3, G.y, 'gallery landing');
    p = walkThroughChamber(p, 'vcStart', 'a');
    for (const [x, z, y] of [[-4.3, 141, G.y], [66.4, 141, -56], [66.4, 94.2, -65.2]] as const) { p = walk(p, [x, z]); arrive(p, x, z, y, 'down'); }
    p = walkThroughChamber(p, 'vcMid', 'a');
    for (const [x, z, y] of FROM_ABOVE) { p = walk(p, [x, z]); arrive(p, x, z, y, 'down'); }
    for (const [x, z, y] of [...FROM_ABOVE].reverse()) { p = walk(p, [x, z]); arrive(p, x, z, y, 'up'); }
    p = walkThroughChamber(p, 'vcMid', 'b');
    for (const [x, z, y] of [[66.4, 141, -56], [-4.3, 141, G.y]] as const) { p = walk(p, [x, z]); arrive(p, x, z, y, 'up'); }
    p = walkThroughChamber(p, 'vcStart', 'b');
    p = walk(p, [-4.3, 134.3]); arrive(p, -4.3, 134.3, G.y, 'back to landing');
    deepSec.reset();
  } else {
    for (const [x, z, y] of DEEP) { p = walk(p, [x, z]); arrive(p, x, z, y, 'down'); }
    for (const [x, z, y] of [...DEEP].reverse()) { p = walk(p, [x, z]); arrive(p, x, z, y, 'up'); }
  }
  for (const r of RUNS) for (let k = 0; k <= 40; k++) {
    const t = k / 40, s = r.from + (r.to - r.from) * t, [x, z] = r.axis === 'x' ? [s, r.across] : [r.across, s], y = r.yFrom + (r.yTo - r.yFrom) * t;
    for (const b of PORTALS) {
      const along = (x - b.centre[0]) * -b.facing[0] + (z - b.centre[2]) * -b.facing[1], across = Math.abs((x - b.centre[0]) * b.facing[1] - (z - b.centre[2]) * b.facing[0]);
      if (along < -2 || across > PORTAL.w / 2 + D.half + 0.8) continue;
      assert.ok(y - 0.45 > b.bedY + PORTAL.h || y + D.crown + 0.3 < b.bedY, `Deep Way meets a ${b.line} bore at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
    }
  }
});

test('Deep Way mouth: the bulkhead is a wall until the Deep Way is built, then opens; nobody caught in it is trapped', () => {
  shelter.wayBuilt = false;
  try {
    const landing = at(-4.3, 134.3, G.y);
    let p = walk(landing, [-4.3, 141]);
    assert.ok(p.z < 135.5, `walked through the shut bulkhead to z ${p.z.toFixed(2)}`);
    assert.equal(heightAt(-4.3, VILLAGE ? 135.6 : 137, G.y), null, 'beyond the shut bulkhead is not walkable');
    if (!VILLAGE) {
      // someone caught between the landing and the far pad when the bulkhead shuts can still walk back to the landing and the gallery
      p = walk(new Vector3(-4.3, G.y, 137), [-4.3, 134.3]);
      assert.ok(Math.hypot(p.x + 4.3, p.z - 134.3) < 0.1 && Math.abs(p.y - G.y) < 0.05, `trapped in the shut bulkhead: (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
      p = walk(p, [G.door.x, 131.2]); arrive(p, G.door.x, 131.2, G.y, 'back to the gallery');
    }
    shelter.wayBuilt = true;
    if (VILLAGE) {
      p = walk(landing, [-4.3, 135.65]);
      assert.ok(p.z > 135.55 && p.z < 135.8, `expected to stop outside vcStartA, got z ${p.z.toFixed(2)}`);
    } else {
      p = walk(landing, [-4.3, 141]); arrive(p, -4.3, 141, G.y, 'through the open mouth');
    }
  } finally { shelter.wayBuilt = true; }
});

test('refuge: rooms and tunnels keep rock between them, the cavern, the lockers and the Halcyon hall', () => {
  const rs = Object.values(ROOMS);
  for (const [i, a] of rs.entries()) {
    assert.ok(a.x0 >= CAVERN.nave.xMax + 1.4 || a.z1 < CAVERN.nave.zMin - 5, `${a.id} is too close to the nave`);
    assert.ok(a.z1 <= CAVERN.transept.zMin - 1.6, `${a.id} is too close to the transept`);
    for (const b of rs.slice(i + 1)) assert.ok(Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1) > 0.55, `${a.id} and ${b.id} share rock`);
  }
  assert.ok(Q.y - 0.4 > HALCYON.ceilingY + 1);
  for (const d of DOORS) assert.ok(d.p1 - d.p0 > 0.55 && d.p1 - d.p0 < 0.65, `door ${d.a}-${d.b}: ${(d.p1 - d.p0).toFixed(2)} m of wall`);
});

test('refuge: all furniture stands inside its room, clear of the doorways', () => {
  for (const r of Object.values(ROOMS)) for (const [n, k] of Object.entries(feetOf(r.id))) {
    assert.ok(k.x0 >= r.x0 - 1e-6 && k.x1 <= r.x1 + 1e-6 && k.z0 >= r.z0 - 1e-6 && k.z1 <= r.z1 + 1e-6 && k.x1 > k.x0 && k.z1 > k.z0, `${r.id}.${n} leaves the room`);
    for (const d of DOORS) if ((d.a === r.id || d.b === r.id) && d.kind !== 'glass') {
      const [x0, x1, z0, z1] = d.axis === 'x' ? [d.p0 - 1, d.p1 + 1, d.at - d.w / 2, d.at + d.w / 2] : [d.at - d.w / 2, d.at + d.w / 2, d.p0 - 1, d.p1 + 1];
      assert.ok(k.x1 <= x0 + 1e-6 || k.x0 >= x1 - 1e-6 || k.z1 <= z0 + 1e-6 || k.z0 >= z1 - 1e-6, `${r.id}.${n} blocks the door ${d.a}-${d.b}`);
    }
  }
});

test('refuge: every room can be walked into, and every spot of floor leads back to the way in', () => {
  const S = 0.1, x0 = 20, z0 = -9, nx = 480, nz = 640, reg = refugeRegions(), open = new Uint8Array(nx * nz);
  for (const r of reg) for (let i = Math.max(0, Math.floor((r.xMin - x0) / S)); i <= Math.min(nx - 1, Math.ceil((r.xMax - x0) / S)); i++) for (let j = Math.max(0, Math.floor((r.zMin - z0) / S)); j <= Math.min(nz - 1, Math.ceil((r.zMax - z0) / S)); j++) if (!open[j * nx + i] && inRegion(r, x0 + i * S, z0 + j * S)) open[j * nx + i] = 1;
  const start = Math.round(((VILLAGE ? 42.4 : 51) - z0) / S) * nx + Math.round((Q.doorX - x0) / S), stack = [start];
  assert.equal(open[start], 1);
  open[start] = 2;
  while (stack.length) { const k = stack.pop()!; for (const d of [1, -1, nx, -nx]) if (open[k + d] === 1) { open[k + d] = 2; stack.push(k + d); } }
  const lost: string[] = [], floor: Partial<Record<RoomId, number>> = {};
  for (let k = 0; k < open.length; k++) {
    if (!open[k]) continue;
    const x = x0 + (k % nx) * S, z = z0 + Math.floor(k / nx) * S, r = Object.values(ROOMS).find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
    if (open[k] === 1) lost.push(`${r?.id} (${x.toFixed(1)}, ${z.toFixed(1)})`); else if (r) floor[r.id] = (floor[r.id] ?? 0) + S * S;
  }
  assert.deepEqual(lost, [], 'cut-off floor');
  for (const r of Object.values(ROOMS)) if (!(VILLAGE && r.id === 'airlock')) assert.ok((floor[r.id] ?? 0) > 6, `${r.id}: only ${(floor[r.id] ?? 0).toFixed(1)} m2 to walk on`);
  console.log(`     ${Object.values(floor).reduce((p, q) => p + q, 0).toFixed(0)} m2 of open floor in ${Object.keys(floor).length} rooms`);
});

test('nobody is trapped: standing on the tongue while the door shuts, every direction out still works', () => {
  shelter.toggle(); until('sealed'); shelter.toggle();
  const on = at(Q.doorX, 54.8, Q.y);
  until('idle', on);
  assert.equal(shelter.door01, 1);
  arrive(walk(on, [Q.doorX, deck.z]), Q.doorX, deck.z, deck.y, 'off the tongue');
  run(4, deckAt());
  assert.equal(shelter.door01, 0);
  // on the last overlap with the deck, the door shuts and does not let them back in
  const edge = walk(deckAt(), [Q.doorX, 54]);
  assert.ok(edge.z > 55.2);
});

if (VILLAGE) test('the square: round the fountain and the tree on both sides, from the cross street and out again; nothing stands within them', () => {
  const [fx, fz, fr] = SQUARE.fountain, [tx, tz, tr] = SQUARE.tree;
  for (const z of [41.1, 43.75]) { let p = at(35.6, 42.4, Q.y); for (const [x, w] of [[37.4, z], [45.4, z], [46.2, 42.4]] as const) { p = walk(p, [x, w]); arrive(p, x, w, Q.y, `past the square at z ${z}`); } }
  let p = at(39.9, 36, Q.y); for (const [x, z] of [[39.9, 40.95], [41.6, 41.0], [41.85, 42.4], [41.6, 43.78], [39.2, 43.78], [39.2, 46.6]] as const) { p = walk(p, [x, z]); arrive(p, x, z, Q.y, 'cross street, between fountain and tree, canteen'); }
  for (const [x, z, r] of [[fx, fz, fr], [tx, tz, tr], ...Object.values(roundOf('spine'))] as const) assert.equal(heightAt(x + r * 0.7, z, Q.y), null);
  let s = 5; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; p = at(38.2, 42.4, Q.y);
  for (let i = 0; i < 8000; i++) { p = resolve(p, new Vector3(p.x + (rnd() - 0.5) * 1.2, p.y, p.z + (rnd() - 0.5) * 1.2)); assert.ok(Math.hypot(p.x - fx, p.z - fz) > fr + PLAYER.radius - 0.06 && Math.hypot(p.x - tx, p.z - tz) > tr + PLAYER.radius - 0.06, 'inside the fountain or the tree'); }
});

test('abort: a second pull before anything sealed gives everything back', () => {
  shelter.toggle(); run(2); shelter.toggle();
  assert.equal(shelter.engaged, false);
  until('idle'); run(3);
  assert.equal(shelter.state.amber01, 0); assert.equal(shelter.lever01, 0); assert.equal(shelter.visor01, 0);
  assert.ok(DRILL.horn > 2);
});

test('refuge: every room builds: finite, on its floor, within its lamps, its printed sheet and the triangle budget', async () => undefined);
{
  // a canvas that draws nothing: only the geometry is looked at
  const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
  const { PIECE_IDS, buildPiece, packPiece } = await (VILLAGE ? import('../src/world/metro/shelter/lodge') : import('../src/world/metro/shelter/rooms'));
  const overhead = (id: string, x: number): number => (id === 'spine' && VILLAGE && x > SQUARE.x0 - 0.2 && x < SQUARE.x1 + 0.2 ? SQUARE.top : crownOf(id as RoomId)); // the square opens upward
  let tris = 0;
  for (const id of PIECE_IDS) {
    const p = packPiece(buildPiece(id)), pos = p.room.position, r = ROOMS[id as RoomId];
    assert.ok(pos.every(Number.isFinite) && p.many.every((m) => m.matrices.every(Number.isFinite)), `${id}: broken numbers`);
    if (r) for (let i = 0; i < pos.length; i += 3) assert.ok(pos[i]! > r.x0 - 0.9 && pos[i]! < r.x1 + 0.9 && pos[i + 2]! > r.z0 - 0.9 && pos[i + 2]! < r.z1 + (id === 'airlock' ? 2 : 0.9) && pos[i + 1]! > Q.y - 0.8 && pos[i + 1]! < Q.y + overhead(id, pos[i]!) + 0.4, `${id}: something at (${pos[i]!.toFixed(1)}, ${pos[i + 1]!.toFixed(1)}, ${pos[i + 2]!.toFixed(1)}) is outside the room`);
    tris += p.room.index.length / 3 + (p.print?.index.length ?? 0) / 3 + p.many.reduce((n, m) => n + (m.geo.index.length / 3) * (m.matrices.length / 16), 0);
  }
  assert.ok(tris < (VILLAGE ? 3.2e6 : 2.4e6), `${tris} triangles`);
  console.log(`     ${PIECE_IDS.length} pieces, ${(tris / 1e6).toFixed(2)} million triangles in all, instances counted`);
}
console.log(`\n${passed} shelter checks passed (${VILLAGE ? 'Restored' : 'Classic'})`);
