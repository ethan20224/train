// Both versions: seal-test.ts runs on the Restored station's plan, seal-classic-test.ts runs the same checks on Classic's.
// The seal (spec 7.10): the iris really closes and really opens, every closure waits for what is in its way, every hand-worked door is a wall when
// shut and a way through when open, and every walking route works while the station is sealed. Nobody is trapped anywhere.
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { CAVERN, DISC, FLIGHTS, HALCYON, LANDINGS, OCULUS, PORTAL, PORTALS, SEAL, SHELTER, SKY, THRESHOLD, escalatorUnits, megaLiftMastCentres } from '../src/layoutMetro';
import { findTarget } from '../src/core/interaction';
import { disc } from '../src/metro/disc';
import { createDrill, DRILL, DRILL_STAGES, type SealClear } from '../src/metro/drill';
import { escalators } from '../src/metro/escalators';
import { funicular } from '../src/metro/funicular';
import { lifts } from '../src/metro/lifts';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { createTimetable } from '../src/metro/timetable';
import { boardwalkPlan } from '../src/metro/walks';
import { conveyorAt, heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { shelter } from '../src/world/metro/shelter/control';
import { AXIS_AT, petalLocal, petalMatrix, petalPoint, taper } from '../src/world/metro/shelter/seal/irisPlan';
import { FOOT_ARC, FOOT_DOOR_Z, STAIR, STEP, STEPS, TOP_ARC, TOP_DOOR_R, WICKETS, F4_CUT, passageAt, stairY, type WicketId } from '../src/world/metro/shelter/seal/plan';
import { WICKET_TIMING } from '../src/world/metro/shelter/seal/state';
import { LANDINGS_OLD, VILLAGE } from '../src/world/metro/shelter/plan';

import { FROM_ABOVE, FROM_GARDEN, TO_STREET, opens, press, throughLock } from './citadel/through';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const { gallery: G, quarters: Q, mouth: M } = SHELTER, DT = 1 / 30, FAR = new Vector3(0, 0, 10);
const seal = shelter.seal;

const walk = (from: Vector3, to: readonly [number, number], step = 0.08): Vector3 => {
  let p = from.clone();
  for (let i = 0; i < 6000; i++) {
    const d = new Vector3(to[0] - p.x, 0, to[1] - p.z), len = d.length();
    if (len < 1e-3) break;
    const r = resolve(p, p.clone().addScaledVector(d, Math.min(step, len) / len));
    if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break;
    p = r;
  }
  return p;
};
const at = (x: number, z: number, y: number): Vector3 => { const h = heightAt(x, z, y); assert.ok(h !== null, `(${x.toFixed(2)}, ${z.toFixed(2)}) at ${y} is not walkable`); return new Vector3(x, h, z); };
const arrive = (p: Vector3, x: number, z: number, y: number, m: string): void => assert.ok(Math.hypot(p.x - x, p.z - z) < 0.06 && Math.abs(p.y - y) < 0.08, `${m}: ended at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}), wanted (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`);
type Stop = readonly [number, number, number];
const route = (p: Vector3, stops: readonly Stop[], m: string): Vector3 => { for (const [x, z, y] of stops) { p = walk(p, [x, z]); arrive(p, x, z, y, m); } return p; };

const tt = createTimetable({ seed: 42 });
for (let i = 0; i < 3000; i++) tt.update(DT);
const drill = createDrill(tt, seal.clear);
const run = (secs: number, feet: Vector3 = FAR, each?: () => void): void => { for (let i = 0; i < Math.round(secs / DT); i++) { tt.update(DT); drill.update(DT); shelter.sync(); updateMetroRuntime(DT, feet); each?.(); } };
const until = (phase: string, feet: Vector3 = FAR, each?: () => void): void => { for (let i = 0; i < 400 / DT; i++) { run(DT, feet, each); if (shelter.state.phase === phase) return; } throw new Error(`never ${phase}`); };
shelter.attach(drill);
shelter.setGhostLink(true);
updateMetroRuntime(DT, FAR);

// ---- the iris -----------------------------------------------------------------------------------------------------------------------
const N = SEAL.iris.petals;
/** Heights (and thickness factors) of the petals over a point of the plan. */
const petalsOver = (mats: readonly Matrix4[], x: number, z: number): Array<{ k: number; y: number; r: number }> => mats.flatMap((m, k) => {
  const n = new Vector3(0, 1, 0).transformDirection(m), o = new Vector3().setFromMatrixPosition(m), y = o.y - (n.x * (x - o.x) + n.z * (z - o.z)) / n.y;
  const q = new Vector3(x, y, z).applyMatrix4(m.clone().invert()), X = q.x - AXIS_AT.x, Z = q.z - AXIS_AT.z, r = Math.hypot(X, Z), a = Math.atan2(Z, X);
  if (r > SEAL.iris.rim) return [];
  const [t, l] = [petalPoint(r, 0), petalPoint(r, 1)].map(([px, pz]) => Math.atan2(pz, px)) as [number, number];
  return a >= t - 1e-9 && a <= l + 1e-9 ? [{ k, y, r }] : [];
});
const pose = (shut: number): Matrix4[] => Array.from({ length: N }, (_, k) => petalMatrix(k, shut));

test('iris: shut, no part of the sky hole is left open; open, not a petal shows in it', () => {
  const shut = pose(1), open = pose(0);
  for (let r = 0.03; r < SKY.holeR; r += 0.12) for (let a = 0; a < Math.PI * 2; a += 0.03) assert.ok(petalsOver(shut, OCULUS.cx + r * Math.cos(a), OCULUS.cz + r * Math.sin(a)).length > 0, `gap at r ${r.toFixed(2)}, ${a.toFixed(2)} rad`);
  for (const m of open) for (let r = 0.02; r <= SEAL.iris.rim; r += 0.1) for (let u = 0; u <= 1; u += 0.05) {
    const p = petalLocal(r, u).applyMatrix4(m), R = Math.hypot(p.x - OCULUS.cx, p.z - OCULUS.cz);
    assert.ok(R > SKY.holeR + 0.02 && R < THRESHOLD.rOuter - 1, `open petal at r ${R.toFixed(2)}`);
    assert.ok(p.y > SKY.y - 0.05 && p.y < THRESHOLD.y - 0.25, `open petal leaves the deck at ${p.y.toFixed(2)}`);
  }
});
test('iris: the opening only ever shrinks, and no petal cuts through another on the way', () => {
  let last = 2;
  for (let s = 0; s <= 1.0001; s += 0.1) {
    const m = pose(Math.min(1, s)); let open = 0, all = 0;
    for (let r = 0.25; r < SKY.holeR; r += 0.35) for (let a = 0; a < Math.PI * 2; a += 0.09) {
      all += r; const over = petalsOver(m, OCULUS.cx + r * Math.cos(a), OCULUS.cz + r * Math.sin(a));
      if (!over.length) open += r;
      for (const [i, p] of over.entries()) for (const q of over.slice(i + 1)) if (Math.max(p.r, q.r) > 1) assert.ok(Math.abs(p.y - q.y) > (SEAL.iris.thick + 0.005) * Math.max(taper(p.r), taper(q.r)), `petals ${p.k} and ${q.k} meet at ${s.toFixed(1)}, r ${r.toFixed(2)}: ${Math.abs(p.y - q.y).toFixed(3)} m apart`);
    }
    assert.ok(open / all < last, `opening grows at ${s.toFixed(1)}`); last = open / all;
  }
  assert.equal(last, 0);
  // bedded down: nowhere a slit one could see through from the side
  const shut = pose(1); for (let r = 1; r < 9.9; r += 0.3) for (let a = 0; a < Math.PI * 2; a += 0.05) { const y = petalsOver(shut, OCULUS.cx + r * Math.cos(a), OCULUS.cz + r * Math.sin(a)).map((p) => p.y).sort((p, q) => p - q); for (let i = 1; i < y.length; i++) assert.ok(y[i]! - y[i - 1]! < 0.36, `petals stand ${(y[i]! - y[i - 1]!).toFixed(2)} m apart at r ${r.toFixed(1)}`); }
});
test('iris: the cuffs stand round F4, the sleeves round the masts, and none of them touch', () => {
  const K = SEAL.cuff;
  for (const u of escalatorUnits().filter((q) => q.flight === 'F4')) assert.ok(Math.abs(u.across) - 0.78 > K.x[0] + K.wall && Math.abs(u.across) + 0.78 < K.x[1] - K.wall);
  for (const m of megaLiftMastCentres()) assert.ok(K.x[0] - Math.abs(m.x) > SEAL.collar.r, 'a sleeve runs into a cuff');
  // the petals over the footprint of a cuff lie between its top and its foot
  const shut = pose(1);
  for (let x = K.x[0]; x <= K.x[1]; x += 0.2) for (let z = K.z[0]; z <= K.z[1]; z += 0.2) for (const p of petalsOver(shut, x, OCULUS.cz + z)) assert.ok(p.y < K.y[1] + 0.02 || Math.hypot(x, z) > 9.4, `petal stands out of the cuff at (${x.toFixed(1)}, ${z.toFixed(1)}): ${p.y.toFixed(2)}`), assert.ok(p.y - 0.32 * taper(p.r) > K.y[0] - K.skirt + 0.03, 'petal hangs out of the cuff');
});

// ---- the drill's order ----------------------------------------------------------------------------------------------------------------
test('drill: hall, sky and hatches, tunnels, lamps and air, rooms: in that order, and back', () => {
  const S = DRILL_STAGES;
  assert.ok(S.hallCap01[1] <= S.skyIris01[0] && S.hatches01[1] <= S.skyIris01[1] && S.tunnelDoor01[0] >= S.skyIris01[1] && S.blastDoors01[0] >= S.skyIris01[1]);
  assert.ok(S.blastDoors01[1] <= S.lamps01[0] && S.lamps01[0] === S.air01[0] && S.lockers01[1] <= S.cots01[0] && S.cots01[1] <= DRILL.seal && S.bathsReserve01[1] === DRILL.seal);
});
test('drill: each closure waits for its own way to be clear, without moving a hair', () => {
  const clear: { -readonly [K in keyof SealClear]: boolean } = { hall: false, sky: false, tunnel: false }; let mouths = false;
  const d = createDrill({ setDrill: () => {}, trains: () => [], drillState: () => ({ on: true, parked: { meridian: null, vesper: null, halcyon: null }, mouthsClear: mouths }) }, () => clear);
  const go = (s: number): void => { for (let i = 0; i < Math.round(s / DT); i++) d.update(DT); };
  d.toggle(); go(DRILL.horn + DRILL.trainsInCap + 20);
  assert.equal(d.state().phase, 'sealing'); assert.equal(d.state().hallCap01, 0, 'the cap closes on the Sinking Floor');
  clear.hall = true; go(40); assert.equal(d.state().skyIris01, 0, 'the iris closes on a cabin'); assert.equal(d.state().hallCap01, 1);
  clear.sky = true; go(40); assert.equal(d.state().skyIris01, 1); assert.equal(d.state().hatches01, 1); assert.equal(d.state().tunnelDoor01, 0); assert.equal(d.state().blastDoors01, 0);
  mouths = true; go(20); assert.equal(d.state().tunnelDoor01, 0, 'the tunnel door closes on somebody');
  mouths = false; clear.tunnel = true; go(20); assert.equal(d.state().blastDoors01, 0, 'a portal closes on a train');
  mouths = true; go(40); assert.equal(d.state().phase, 'sealed');
  clear.tunnel = false; d.toggle(); go(60); assert.equal(d.state().tunnelDoor01, 1, 'the tunnel door drags its open wicket away');
  clear.tunnel = true; go(60); assert.equal(d.state().phase, 'idle'); assert.equal(d.state().hallCap01, 0);
});

// ---- the stair --------------------------------------------------------------------------------------------------------------------------
test('escape stair: walkable steps, headroom, clear of the cavern, the bores and the Halcyon hall', () => {
  assert.ok(STEP.rise < 0.19 && STEP.rise > 0.15); assert.ok(STEP.turn * (STAIR.rInner + PLAYER.wallClearance) > 0.24, 'tread too narrow');
  assert.ok((STEP.rise / STEP.turn) * Math.PI * 2 > 5, 'headroom');
  assert.ok(Math.abs(stairY(TOP_ARC[0]) - THRESHOLD.y) < 1e-9 && Math.abs(stairY(FOOT_ARC[1]) - STAIR.yFoot) < 1e-9 && STEPS > 200);
  assert.ok(STAIR.cx + STAIR.wall < CAVERN.nave.xMin - 2 && STAIR.cz - STAIR.wall > CAVERN.transept.zMax + 2);
  for (const b of PORTALS) {
    const along = (STAIR.cx - b.centre[0]) * -b.facing[0] + (STAIR.cz - b.centre[2]) * -b.facing[1], across = Math.abs((STAIR.cx - b.centre[0]) * b.facing[1] - (STAIR.cz - b.centre[2]) * b.facing[0]);
    assert.ok(along < -5 || across > PORTAL.w / 2 + STAIR.wall + 1, `${b.line} bore`);
  }
  assert.ok(STAIR.yFoot - 0.6 > HALCYON.ceilingY);
});

// ---- hand-worked doors ------------------------------------------------------------------------------------------------------------------
/** Points before and behind a wicket, on ground that is always there. */
const sides = (id: WicketId): { out: Stop; in: Stop } => {
  const w = WICKETS.find((q) => q.id === id)!, k = id === 'stairFoot' ? 0.62 : 1.0, q = 1.05;
  return { out: [w.x + w.nx * k, w.z + w.nz * k, w.y], in: [w.x - w.nx * q, w.z - w.nz * q, w.y] };
};
const cross = (id: WicketId, dir: 'in' | 'out', from?: Vector3): Vector3 => {
  const s = sides(id), a = dir === 'in' ? s.out : s.in, b = dir === 'in' ? s.in : s.out, w = seal.wickets[id];
  let p = from ? walk(from, [a[0], a[1]]) : at(...a); arrive(p, a[0], a[1], a[2], `${id}: up to the door`);
  assert.ok(Math.hypot(walk(p, [b[0], b[1]]).x - b[0], walk(p, [b[0], b[1]]).z - b[1]) > 0.5, `${id}: the shut wicket is not a wall going ${dir}`);
  // looked at, it is what E works
  const eye = p.clone().setY(p.y + PLAYER.eyeHeight), at0 = w.wheel(), look = new Vector3(at0.x, at0.y, at0.z).sub(eye).normalize();
  assert.deepEqual(findTarget(p, eye, look, true), { kind: 'wicket', id });
  assert.equal(findTarget(p, eye, look.clone().negate(), true)?.kind === 'wicket', false, 'behind your back');
  const [c0, t0] = [w.clunks, w.turns];
  assert.ok(w.press(p)); assert.equal(w.press(p), false, 'pressed twice');
  run(WICKET_TIMING.wheel * 0.5, p); assert.equal(w.passable, false); assert.equal(w.swing01, 0, 'it swings before it is unbolted');
  run(WICKET_TIMING.wheel + WICKET_TIMING.swing, p);
  assert.ok(w.passable && w.clunks === c0 + 1 && w.turns === t0 + 1);
  p = walk(p, [b[0], b[1]]); arrive(p, b[0], b[1], b[2], `${id}: through, going ${dir}`);
  return p;
};
test('wickets at rest: each opens from both sides, lets you through, and shuts and bolts itself behind you', () => {
  for (const id of ['stairTop', 'stairFoot'] as const) for (const dir of id === 'stairTop' ? ['in', 'out'] as const : ['out'] as const) {
    const p = cross(id, dir), w = seal.wickets[id], q = w.local(p);
    // one more step on, and it closes
    const on = p.clone().add(new Vector3(w.pose.nx, 0, w.pose.nz).multiplyScalar(0.6 * Math.sign(q.n)));
    run(4, on); assert.ok(w.shut, `${id} stands open`); assert.equal(w.passable, false);
  }
  assert.equal(seal.wickets.tunnel.usable, false, 'the tunnel wicket is in the rock with its door');
});
test('wickets never shut on anybody: standing in the doorway keeps one open for good, and both ways out work', () => {
  for (const id of ['stairTop', 'stairFoot'] as const) {
    const w = seal.wickets[id], s = sides(id), mid = new Vector3(w.pose.x, w.pose.y, w.pose.z);
    w.press(new Vector3(s.in[0], s.in[2], s.in[1])); run(4, mid); run(30, mid); assert.ok(w.passable, `${id} closed on somebody`);
    for (const e of [s.in, s.out]) arrive(walk(at(mid.x, mid.z, mid.y), [e[0], e[1]]), e[0], e[1], e[2], `${id}: out of the doorway`);
    run(12); assert.ok(w.shut);
    // even a door that is shut lets go of whoever is in its lane
    for (const e of [s.in, s.out]) arrive(walk(mid, [e[0], e[1]]), e[0], e[1], e[2], `${id}: out of a shut doorway`);
  }
});
test('normal service: the stone at the foot of the stair is a wall from the garden', () => {
  run(6);
  const deck = boardwalkPlan(-1).path!.stations.reduce((b, s) => (Math.abs(s.x + Q.doorX) < Math.abs(b.x + Q.doorX) ? s : b));
  const p = walk(at(-Q.doorX, deck.z, deck.y), [-Q.doorX, 95]); assert.ok(p.z < CAVERN.transept.zMax - 1, `through the stone to ${p.z.toFixed(2)}`);
  assert.equal(shelter.stair01, 0);
});

// ---- the station sealed ------------------------------------------------------------------------------------------------------------------
const F = (id: string): (typeof FLIGHTS)[number] => FLIGHTS.find((f) => f.id === id)!;
const deckW = boardwalkPlan(-1).path!.stations.reduce((b, s) => (Math.abs(s.x + Q.doorX) < Math.abs(b.x + Q.doorX) ? s : b));
const deckE = boardwalkPlan(1).path!.stations.reduce((b, s) => (Math.abs(s.x - Q.doorX) < Math.abs(b.x - Q.doorX) ? s : b));
const TUNNEL_DOWN: readonly Stop[] = [...LANDINGS_OLD.map((l): Stop => [l.x, l.z, l.y]), [G.door.x, 131.2, G.y], [G.lever.x, 130.9, G.y]];

test('drill: the Sinking Floor, the lifts and the funicular come down and stay down; nothing closes before they have', () => {
  assert.equal(disc.docked, 'top');
  lifts.call(0, 0); for (let i = 0; i < 90 && lifts.cabin(0).y < -30.01; i++) run(1);
  assert.equal(lifts.cabin(0).y, -30);
  shelter.toggle();
  until('sealed', FAR, () => {
    const s = shelter.state;
    if (s.hallCap01 > 0) assert.ok(disc.y < -5, `cap on the Sinking Floor at ${disc.y}`);
    if (s.skyIris01 > 0 || s.hatches01 > 0) { assert.ok(disc.y < -36 && funicular.y < -40); for (const i of [0, 1]) assert.ok(lifts.cabin(i).y < -36, `hatch on lift ${i}`); }
  });
  assert.equal(disc.docked, 'bottom'); assert.equal(DISC.bottomY, disc.y);
  assert.equal(lifts.call(0, 0), false); assert.equal(lifts.call(1, 0), false);
  run(130, new Vector3(0, THRESHOLD.y, 60)); for (const i of [0, 1]) assert.ok(lifts.cabin(i).y < -60, 'a lift wandered up');
  run(20, new Vector3(0, 0, 62)); assert.equal(disc.docked, 'bottom', 'the Sinking Floor answers the hall');
});
test('sealed: F4 ends under the iris from below and at the cuff from above, and stands still', () => {
  run(3);
  for (const u of escalatorUnits().filter((q) => q.flight === 'F4')) {
    const up = walk(at(u.across, u.to + 1, -46 + 0.5), [u.across, u.from]); assert.ok(up.y < F4_CUT.yLow + 0.02 && up.y > F4_CUT.yLow - 0.2, `head in the iris at ${up.y.toFixed(2)}`);
    const down = walk(at(u.across, u.from + 0.2, -30), [u.across, u.to]); assert.ok(down.y > F4_CUT.yHigh - 0.02, `through the cuff at ${down.y.toFixed(2)}`);
    assert.ok(escalators.velocity(u.id) === 0 && conveyorAt(up.x, up.z, up.y).z === 0, "the steps still run");
    arrive(walk(up, [u.across, u.to + 0.2]), u.across, u.to + 0.2, up.y - (up.z - u.to - 0.2) * Math.tan(Math.PI / 6), 'back down');
  }
});
test('sealed: Ghost Station, through the tunnel door by its wicket, to the gallery and back', () => {
  let p = at(M[0], 150, M[1]);
  p = walk(p, [M[0], 158.8]); p = cross('tunnel', 'in', p); run(5, at(M[0], 162, M[1])); assert.ok(seal.wickets.tunnel.shut, 'it shuts behind you');
  p = route(p, TUNNEL_DOWN, 'down to the gallery'); assert.ok(shelter.leverDistance(p) < 2);
  p = route(p, [...TUNNEL_DOWN].reverse().slice(1), 'up from the gallery');
  p = walk(p, [M[0], 161.4]); p = cross('tunnel', 'out', p); p = route(p, [[M[0], 150, M[1]]], 'back on the platform');
  run(9, p); assert.ok(seal.wickets.tunnel.shut);
});
test('sealed: from the gallery down the Deep Way, through the refuge and out into the cavern, and back', () => {
  // the Restored refuge has a square on the main street: round its tree and fountain, and past the head of the tower's stairs
  const square: readonly Stop[] = VILLAGE ? [[46.2, 43.0, Q.y], [45.3, 43.75, Q.y], [38.2, 43.75, Q.y], [36.6, 42.3, Q.y]] : [];
  if (VILLAGE) { // down onto the balcony, through the Great Lock, along the street and out by the garden; back in by the garden tunnel, through the Lock again, and up by the landing
    const tick = (s: number, q: Vector3): void => run(s, q), top: readonly Stop[] = [[G.door.x, 131.2, G.y], [-4.3, 134.3, G.y], [-4.3, 141, G.y], [66.4, 141, -56]], garden: readonly Stop[] = [[Q.doorX, 50.6, Q.y], [Q.doorX, deckE.z, deckE.y]], around: readonly Stop[] = [[Q.doorX, 46.4, Q.y], [23.6, 46.4, Q.y], [23.6, 50, Q.y]];
    let p = route(at(G.lever.x, 130.9, G.y), [...top, ...FROM_ABOVE], 'gallery to landing'); p = route(throughLock(p, tick), [...TO_STREET, ...square, [Q.doorX, 42.4, Q.y], [Q.doorX, 43.2, Q.y]], 'down the street'); run(0.1, p); assert.ok(press(p, 'exit')); opens(tick, p, 'exit'); p = route(p, [...around, ...garden], 'out into the cavern');
    run(6, p); p = route(p, [...garden].reverse().slice(1), 'in again'); p = route(throughLock(route(p, FROM_GARDEN, 'down the tunnel'), tick), [[73.6, 44, Q.y]], 'along the glass'); run(0.1, p); assert.ok(press(p, 'out')); opens(tick, p, 'out'); p = route(p, [[73.6, 47.4, Q.y], [72.4, 50.4, Q.y], ...[...top, ...FROM_ABOVE].reverse()], 'up to the gallery'); return;
  }
  const way: readonly Stop[] = [[G.door.x, 131.2, G.y], [-4.3, 134.3, G.y], [-4.3, 141, G.y], [66.4, 141, -56], [66.4, 42.4, Q.y], [61, 42.4, Q.y], ...square, [Q.doorX, 42.4, Q.y], [Q.doorX, 50.6, Q.y], [Q.doorX, deckE.z, deckE.y]];
  let p = route(at(G.lever.x, 130.9, G.y), way, 'gallery to cavern');
  p = route(p, [...way].reverse().slice(1), 'cavern to gallery');
});
/** Up or down the stair along its middle. */
const stair = (dir: 1 | -1): Stop[] => {
  const n = 60, r = (STAIR.rInner + STAIR.wall) / 2, a0 = FOOT_ARC[0] + 0.45, a1 = TOP_ARC[1] - 0.35, out = Array.from({ length: n * 3 + 1 }, (_, i): Stop => { const a = a0 + ((a1 - a0) * i) / (n * 3); return [STAIR.cx + r * Math.cos(a), STAIR.cz + r * Math.sin(a), stairY(a)]; });
  return dir > 0 ? out : out.reverse();
};
test('sealed: from the cavern up the escape stair to the Threshold and on to the Grand Hall, and all the way back', () => {
  run(4);
  assert.equal(shelter.stair01, 1, 'the stone stands open in a drill');
  let p = at(-Q.doorX, deckW.z, deckW.y);
  const step = sides('stairFoot').out;
  p = route(p, [step], 'over the tongue'); p = cross('stairFoot', 'in', p);
  p = route(p, stair(1), 'up the stair');
  const inn = sides('stairTop').in; p = route(p, [[...passageAt(26), STAIR.yTop] as unknown as Stop, inn], 'along the passage'); p = cross('stairTop', 'out', p);
  // Threshold, F3, L2, F2, L1, F1, hall: the flights are walked, whichever way they run
  const u = (f: string, dir: 'up' | 'down', w = -1): number => escalatorUnits().find((q) => q.flight === f && q.dir === dir && Math.sign(q.across) === w)!.across;
  p = route(p, [[u('F3', 'up'), F('F3').to + 1.3, -30]], 'to F3');
  for (const [f, a, b] of [['F3', -30, -20], ['F2', -20, -10], ['F1', -10, 0]] as const) {
    const x = u(f, 'up'), z = F(f), end = z.from + Math.sign(z.from - z.to) * 1.3; void a;
    p = walk(p, [x, p.z]); p = walk(p, [x, z.to + Math.sign(z.to - z.from) * 1.3]); p = walk(p, [x, end]); arrive(p, x, end, b, `up ${f}`);
  }
  assert.ok(Math.abs(p.y) < 0.01, 'in the Grand Hall'); run(6, p); assert.ok(seal.wickets.stairTop.shut && seal.wickets.stairFoot.shut);
  for (const [f, b] of [['F1', -10], ['F2', -20], ['F3', -30]] as const) {
    const x = u(f, 'down'), z = F(f), s = Math.sign(z.from - z.to);
    p = walk(p, [p.x, z.from + s * 1.3]); p = walk(p, [x, z.from + s * 1.3]); p = walk(p, [x, z.to - s * 1.3]); arrive(p, x, z.to - s * 1.3, b, `down ${f}`);
  }
  p = route(p, [sides('stairTop').out], 'to the stair door'); p = cross('stairTop', 'in', p);
  p = route(p, [[...passageAt(26), STAIR.yTop] as unknown as Stop, ...stair(-1), sides('stairFoot').in], 'down the stair'); p = cross('stairFoot', 'out', p);
  p = route(p, [[-Q.doorX, deckW.z, deckW.y]], 'out into the cavern');
  assert.ok(TOP_DOOR_R > THRESHOLD.rOuter && FOOT_DOOR_Z > CAVERN.transept.zMax && LANDINGS.L1.y === -10);
});
test('release: the tunnel door waits for an open wicket and for anybody in its line, then everything opens again', () => {
  const w = seal.wickets.tunnel, mid = new Vector3(w.pose.x, w.pose.y, w.pose.z);
  run(9); assert.ok(w.press(new Vector3(M[0], M[1], 161.2))); run(4, mid);
  shelter.toggle(); run(60, mid);
  assert.equal(shelter.state.phase, 'unsealing'); assert.equal(shelter.state.tunnelDoor01, 1, 'the leaf left with somebody in its wicket');
  until('idle'); for (const k of ['hallCap01', 'skyIris01', 'hatches01', 'tunnelDoor01', 'lamps01', 'air01'] as const) assert.equal(shelter.state[k], 0, k);
  run(6); assert.equal(shelter.stair01, 0); assert.equal(disc.hold, null); assert.equal(lifts.topShut, false);
  let p = at(M[0], 159.2, M[1]); p = route(p, [[M[0] + 0.5, 161.5, M[1]], [M[0] - 0.5, 159.2, M[1]]], 'the service way is open its whole width');
  const f4 = escalatorUnits().find((q) => q.flight === 'F4' && q.dir === 'down')!; p = walk(at(f4.across, f4.from + 0.2, -30), [f4.across, f4.to - 0.8]); arrive(p, f4.across, f4.to - 0.8, -46, 'down F4 again');
  assert.equal(lifts.call(0, 0), true);
});
test('nobody is trapped inside: with the drill over, the stair and its two doors still let you out both ways', () => {
  run(5); let p = at(...sides('stairTop').in);
  p = cross('stairTop', 'out', p);
  p = at(...sides('stairFoot').in); p = cross('stairFoot', 'out', p);
  run(3, p); assert.equal(shelter.stair01, 1, 'the stone opens for whoever comes out');
  p = route(p, [[-Q.doorX, deckW.z, deckW.y]], 'out through the stone'); run(6, p); assert.equal(shelter.stair01, 0);
});
test('a rider on F4 or on the Sinking Floor holds the closures back', () => {
  const f4 = escalatorUnits().find((q) => q.flight === 'F4')!, z = f4.from - 4.2, on = at(f4.across, z, -30 - 4.2 * Math.tan(Math.PI / 6));
  shelter.toggle(); run(150, on); assert.equal(shelter.state.skyIris01, 0, 'the iris closed on a rider'); assert.equal(shelter.state.hallCap01, 1);
  until('sealed'); shelter.toggle(); until('idle');
});
console.log(`\n${passed} seal checks passed (${VILLAGE ? 'Restored' : 'Classic'})`);
