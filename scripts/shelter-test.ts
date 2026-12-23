// Shelter (spec 7.10): door and navigation states, the lever, the blast-door sequence, and the way down from the Ghost Station's door.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { CAVERN, PORTALS, SHELTER } from '../src/layoutMetro';
import { findTarget } from '../src/core/interaction';
import { boardwalkPlan } from '../src/metro/walks';
import { createDrill, DRILL } from '../src/metro/drill';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { createTimetable } from '../src/metro/timetable';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { LEVER_AT, SHELTER_TIMING, mouthClosed01, shelter } from '../src/world/metro/shelter/control';
import { COTS, FLIGHTS_OLD, LANDINGS_OLD } from '../src/world/metro/shelter/plan';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const { gallery: G, quarters: Q, mouth: M, way: W } = SHELTER, DT = 1 / 30;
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
  let p = walk(deckAt(), inside); arrive(p, inside[0], inside[1], Q.y, 'into the mess');
  for (const [x, z] of [[Q.mess.xMax - 0.8, Q.archZ], [Q.sleeping.xMin + 1, Q.archZ], [Q.sleeping.xMax - 1.2, 47.4], [Q.sleeping.xMin + 1, 47.5], [Q.sleeping.xMin + 0.8, Q.archZ], [Q.mess.xMin + 1.3, 49.6], [Q.archX, 45], [Q.archX, Q.plant.zMax - 0.7], [24, 37]] as const) { p = walk(p, [x, z]); arrive(p, x, z, Q.y, `room (${x}, ${z})`); }
  // nobody can stand where a cot comes down
  for (let i = 0; i < COTS.n; i++) for (const z of [Q.sleeping.zMin + 0.5, Q.sleeping.zMax - 0.5]) assert.equal(heightAt(COTS.x0 + i * COTS.pitch, z, Q.y), null);
});

test('nobody is trapped: the door waits for whoever is inside, lets them out, then shuts', () => {
  let p = at(24, 37, Q.y);
  shelter.toggle();
  until('idle', p);
  assert.equal(shelter.state.hiddenDoors01, 0); assert.equal(shelter.door01, 1, 'shut on somebody inside');
  for (const [x, z] of [[Q.archX, 41.8], [Q.archX, 45], [22, 49.6], [Q.doorX, 51], [Q.doorX, deck.z]] as const) { p = walk(p, [x, z]); updateMetroRuntime(DT, p); }
  arrive(p, Q.doorX, deck.z, deck.y, 'out on the boardwalk');
  run(4, p); assert.equal(shelter.door01, 0);
  assert.ok(walk(p, inside).z > CAVERN.transept.zMin + 1, 'shut again');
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

test('abort: a second pull before anything sealed gives everything back', () => {
  shelter.toggle(); run(2); shelter.toggle();
  assert.equal(shelter.engaged, false);
  until('idle'); run(3);
  assert.equal(shelter.state.amber01, 0); assert.equal(shelter.lever01, 0); assert.equal(shelter.visor01, 0);
  assert.ok(DRILL.horn > 2);
});

console.log(`\n${passed} shelter checks passed`);
