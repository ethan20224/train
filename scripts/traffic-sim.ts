// Node simulation of the traffic director over the real network (no rendering). Run: npx tsx scripts/traffic-sim.ts [minutes] [seed]
import assert from 'node:assert/strict';
import * as TrafficMod from '../src/trains/traffic';
import { Traffic, type TrafficOptions, type TrackStateOut } from '../src/trains/traffic';
import { THROAT_Z0, THROAT_Z1 } from '../src/tracks/topology';
import { CLEAR_MARGIN } from '../src/tracks/interlocking';
import * as Layout from '../src/layout';
import { PLATFORM_SAFETY, RAIL, TRACKS, flagshipLength } from '../src/layout';

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const minutes = Number(process.argv[2] ?? 30);
const seed = Number(process.argv[3] ?? 7);
const ALL = TRACKS.map((_, i) => i);
const FLAGSHIP_TRACK = (Layout as Record<string, unknown>).FLAGSHIP_TRACK as number;
const kOf = (id: string): number => TRACKS.findIndex((t) => t.id === id);
/** Stress config: 154 m stock on every platform, yard on. */
const LEGACY: TrafficOptions = { trainLength: () => 154, activePlatforms: ALL, maxActive: 6, yard: true };
const dt = 0.05;
let fails = 0;
const fail = (m: string) => {
  if (fails++ < 25) console.log('FAIL', m);
};
const newStates = (): TrackStateOut[] => TRACKS.map((_, i) => ({ track: i, phase: null, t: 0, dwell: 0, nose: 0, speed: 0, held: false, moving: null }));

/** Reservation invariants for one train (edge / node ownership, points position). */
function checkTrain(tf: Traffic, tr: Traffic['trains'][number]): void {
  if (!Number.isFinite(tr.u) || !Number.isFinite(tr.v)) fail(`NaN train ${tr.id}`);
  const rear = Math.max(0, tr.u - tr.length);
  if (tr.kind === 'stabled') return;
  for (const pc of tr.route!.pieces) {
    if (pc.u1 > rear + 0.01 && pc.u0 < tr.u - 0.01) {
      if (tf.il.edgeOwner[pc.edge] !== tr.id) fail(`t=${tf.time.toFixed(1)} train ${tr.id} (${tr.kind}) occupies edge ${pc.edge} owned by ${tf.il.edgeOwner[pc.edge]}`);
    }
    if (pc.nodeEnd >= 0 && pc.u1 > rear + 0.01 && pc.u1 <= tr.u + 0.01) {
      if (tf.il.nodeOwner[pc.nodeEnd] !== tr.id) fail(`train ${tr.id} on node ${pc.nodeEnd} owned by ${tf.il.nodeOwner[pc.nodeEnd]}`);
      if (!tr.waiting && pc.state >= 0 && tf.il.pointState(pc.nodeEnd).pos !== pc.state) fail(`t=${tf.time.toFixed(1)} train ${tr.id} ${tr.kind} ${tr.routeName} wait=${tr.waiting} u=${tr.u.toFixed(1)} u1=${pc.u1.toFixed(1)} on node ${pc.nodeEnd} points ${tf.il.pointState(pc.nodeEnd).pos} need ${pc.state}`);
    }
  }
}

// ================================================================================== main: all-platforms stress sim
{
  const tf = new Traffic(mulberry(seed), {}, undefined, LEGACY);
  tf.stable('Y2', 30);
  tf.stable('Y4', 55);
  const platformsSeen = new Set<number>();
  let maxThroatV = 0;
  let maxActive = 0;
  let stopErr = 0;
  let stops = 0;
  let maxAcc = 0;
  const lastV = new Map<number, number>();
  const states = newStates();
  for (let step = 0; step < (minutes * 60) / dt; step++) {
    tf.update(dt);
    maxActive = Math.max(maxActive, tf.activeCount());
    for (const tr of tf.trains) {
      if (!tr.active || !tr.route) {
        lastV.delete(tr.id);
        continue;
      }
      checkTrain(tf, tr);
      const nz = tf.noseZ(tr);
      if (tr.v > 0.01 && nz > THROAT_Z0 && nz < THROAT_Z1 - 5 && tr.kind !== 'stabled') maxThroatV = Math.max(maxThroatV, tr.v);
      if (tr.kind === 'dwell') {
        stops++;
        stopErr = Math.max(stopErr, Math.abs(nz - 111));
        if (tr.platform !== null) platformsSeen.add(tr.platform);
      }
      const pv = lastV.get(tr.id);
      if (pv !== undefined) maxAcc = Math.max(maxAcc, Math.abs((tr.v - pv) / dt));
      lastV.set(tr.id, tr.v);
    }
    tf.trackStates(states);
  }
  console.log(JSON.stringify({ ...tf.stats, maxActive, maxThroatV: +maxThroatV.toFixed(2), stopErr: stopErr.toExponential(2), stops, platforms: [...platformsSeen].sort(), maxAcc: +maxAcc.toFixed(2) }));
  assert.ok(maxThroatV <= 11.5, `throat speed ${maxThroatV}`);
  assert.ok(stopErr <= 0.05, `stop error ${stopErr}`);
}

// ================================================================================== new options
const tests: [string, () => void][] = [];
const test = (name: string, fn: () => void): void => {
  tests.push([name, fn]);
};

test('per-train length: a 428.4 m train stops nose at RAIL.trainStopNoseZ and departs fully', () => {
  const tf = new Traffic(mulberry(11), {}, undefined, { trainLength: () => 428.4, activePlatforms: [2], maxActive: 1, yard: false });
  let stopErr = 0;
  let stops = 0;
  let sawDeparture = false;
  const before = fails;
  for (let step = 0; step < 900 / dt; step++) {
    tf.update(dt);
    for (const tr of tf.trains) {
      if (!tr.active || !tr.route) continue;
      assert.equal(tr.length, 428.4);
      checkTrain(tf, tr);
      if (tr.kind === 'dwell') {
        stops++;
        stopErr = Math.max(stopErr, Math.abs(tf.noseZ(tr) - RAIL.trainStopNoseZ));
      }
      if (tr.kind === 'departure') sawDeparture = true;
    }
  }
  assert.ok(stops > 0, 'never docked');
  assert.ok(stopErr < 0.05, `nose error ${stopErr}`);
  assert.ok(sawDeparture && tf.stats.departures >= 1, 'never departed');
  assert.ok(tf.stats.despawns >= 1, 'departed train never deactivated');
  assert.equal(fails, before, 'reservation invariants violated');
});

test('allow-list: no train ever appears on a platform outside activePlatforms over 3600 s sim', () => {
  const allow = [1, 4];
  const tf = new Traffic(mulberry(5), {}, undefined, { trainLength: () => 154, activePlatforms: allow, maxActive: 6, yard: true });
  tf.stable('Y2', 30);
  tf.stable('Y4', 55);
  const seen = new Set<number>();
  const before = fails;
  for (let step = 0; step < 3600 / dt; step++) {
    tf.update(dt);
    for (const tr of tf.trains) {
      if (!tr.active) continue;
      if (tr.platform !== null) {
        seen.add(tr.platform);
        assert.ok(allow.includes(tr.platform), `train ${tr.id} (${tr.kind}) on platform ${tr.platform}`);
      }
      if (tr.route) checkTrain(tf, tr);
    }
  }
  assert.ok(tf.stats.arrivals > 10, `only ${tf.stats.arrivals} arrivals`);
  assert.deepEqual([...seen].sort(), allow, 'both allowed platforms should be used');
  assert.equal(fails, before, 'reservation invariants violated');
});

test('startDocked: train k begins in dwell at the stop at t=0', () => {
  for (const len of [154, 428.4]) {
    const tf = new Traffic(mulberry(3), {}, undefined, { trainLength: () => len, activePlatforms: [3], maxActive: 1, yard: false, startDocked: 3 });
    const tr = tf.trainOnPlatform(3);
    assert.ok(tr, 'no train on platform 3 at t=0');
    assert.equal(tr.kind, 'dwell');
    assert.equal(tr.length, len);
    assert.ok(Math.abs(tf.noseZ(tr) - RAIL.trainStopNoseZ) < 0.05, `nose ${tf.noseZ(tr)}`);
    assert.ok(tr.dwell >= 25 && tr.dwellT === 0, `dwell ${tr.dwell} dwellT ${tr.dwellT}`);
    assert.equal(tf.activeCount(), 1);
    const id = tr.id;
    for (let i = 0; i < 20 / dt; i++) tf.update(dt); // still the same docked train 20 s in
    assert.equal(tf.trainOnPlatform(3)?.id, id);
    assert.equal(tf.trainOnPlatform(3)?.kind, 'dwell');
  }
});

const holdOpts: TrafficOptions = { trainLength: () => 428.4, activePlatforms: [2], maxActive: 1, yard: false, startDocked: 2 };
// doors-closed margin + 2 s, plus the Flagship's own doors shutting before the platform doors (traffic.ts HOLD_REMAIN)
const MIN_REMAIN =
  PLATFORM_SAFETY.closedBeforeDeparture + PLATFORM_SAFETY.slideTime + Layout.FLAGSHIP_DOOR_MOTION.beforePlatform + Layout.FLAGSHIP_DOOR_MOTION.time + 2;

test('hold: setHold(k,true) during dwell keeps it docked for 1800 s; release -> departs within dwell remainder', () => {
  const tf = new Traffic(mulberry(9), {}, undefined, holdOpts);
  const tr = tf.trainOnPlatform(2)!;
  assert.ok(tr);
  const before = fails;
  let t = 0;
  const run = (secs: number, each?: () => void): void => {
    for (let i = 0; i < secs / dt; i++) {
      tf.update(dt);
      t += dt;
      each?.();
    }
  };
  run(5);
  tf.setHold(2, 'test', true);
  run(1800, () => {
    assert.equal(tr.kind, 'dwell', `left the platform at t=${t.toFixed(1)} while held`);
    assert.equal(tr.nextRoute, null, 'departure route scheduled while held');
    assert.ok(!tf.il.reservations.has(tr.id), 'interlocking holds a departure reservation while held');
    assert.ok(tr.dwell - tr.dwellT >= MIN_REMAIN - 1e-6, `dwell remainder ${tr.dwell - tr.dwellT}`);
    checkTrain(tf, tr);
  });
  assert.ok(Math.abs(tf.noseZ(tr) - RAIL.trainStopNoseZ) < 0.05);
  const remain = tr.dwell - tr.dwellT;
  assert.ok(remain >= MIN_REMAIN - 1e-6, `remainder at release ${remain}`);
  tf.setHold(2, 'test', false);
  let departedAfter = -1;
  const t0 = t;
  run(remain + 20, () => {
    if (departedAfter < 0 && tr.kind === 'departure') departedAfter = t - t0;
  });
  assert.ok(departedAfter >= 0, 'never departed after release');
  assert.ok(departedAfter <= remain + 3, `departed ${departedAfter.toFixed(1)} s after release, remainder was ${remain.toFixed(1)}`);
  assert.ok(departedAfter >= MIN_REMAIN - 0.2, `departed after only ${departedAfter.toFixed(1)} s`);
  assert.equal(fails, before, 'reservation invariants violated');
});

test('hold: placed after the departure route was reserved, the reservation is cancelled', () => {
  const tf = new Traffic(mulberry(9), {}, undefined, holdOpts);
  const tr = tf.trainOnPlatform(2)!;
  let guard = 0;
  while (!tr.nextRoute && guard++ < 100 / dt) tf.update(dt);
  assert.ok(tr.nextRoute, 'route never reserved');
  assert.equal(tr.kind, 'dwell');
  tf.setHold(2, 'test', true);
  for (let i = 0; i < 120 / dt; i++) {
    tf.update(dt);
    assert.equal(tr.kind, 'dwell');
    assert.equal(tr.nextRoute, null);
    assert.ok(!tf.il.reservations.has(tr.id));
  }
  tf.setHold(2, 'test', false);
  let departed = false;
  for (let i = 0; i < 40 / dt && !departed; i++) {
    tf.update(dt);
    departed = tr.kind === 'departure';
  }
  assert.ok(departed, 'never departed after release');
});


test('station config: Flagship on F (428.4 m) runs independently alongside classic streamliners on T1/T2/T5/T6 + yard', () => {
  const opts = (TrafficMod as Record<string, unknown>).stationTrafficOptions as (() => TrafficOptions) | undefined;
  assert.ok(opts, 'traffic.ts must export stationTrafficOptions()');
  const o = opts();
  assert.deepEqual(o.activePlatforms, [0, 1, 2, 3, 4]);
  assert.equal(o.maxActive, 5);
  assert.equal(o.yard, true);
  assert.equal(o.isolatedPlatform, FLAGSHIP_TRACK);
  assert.deepEqual(o.classicDwell, [28, 45]);
  assert.equal(o.trainLength(FLAGSHIP_TRACK), flagshipLength());
  assert.equal(o.trainLength(kOf('T2')), 154);
  const tf = new Traffic(mulberry(21), {}, undefined, { ...o, startDocked: FLAGSHIP_TRACK });
  tf.startDockPlatform(kOf('T2'));
  tf.startDockPlatform(kOf('T5'));
  tf.stable('Y2', 35);
  const before = fails;
  let fStops = 0;
  let stopErr = 0;
  const seen = new Set<number>();
  for (let step = 0; step < 1800 / dt; step++) {
    tf.update(dt);
    assert.ok(tf.activeCount() <= 5, `more than 5 trains active (${tf.activeCount()})`);
    for (const tr of tf.trains) {
      if (!tr.active || !tr.route) continue;
      if (tr.platform !== null) seen.add(tr.platform);
      if (tr.homePlatform === FLAGSHIP_TRACK) {
        assert.ok(tr.kind !== 'shuntIn' && tr.kind !== 'stabled' && tr.kind !== 'shuntOut', `Flagship yard move ${tr.kind}`);
        assert.ok(tr.routeName === 'F>F' || tr.routeName === 'F', `Flagship route ${tr.routeName}`);
      }
      checkTrain(tf, tr);
      if (tr.kind === 'dwell') {
        if (tr.platform === FLAGSHIP_TRACK) fStops++;
        stopErr = Math.max(stopErr, Math.abs(tf.noseZ(tr) - RAIL.trainStopNoseZ));
      }
    }
  }
  assert.ok(fStops > 0 && tf.stats.departures >= 1, `fStops ${fStops} departures ${tf.stats.departures}`);
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4], `not all platforms served: ${[...seen].sort()}`);
  assert.ok(stopErr < 0.05, `nose error ${stopErr}`);
  assert.equal(fails, before, 'reservation invariants violated');
});

/** Every interlocking resource free and no reservation left. */
function assertAllFree(tf: Traffic, label: string): void {
  const e = tf.il.edgeOwner.findIndex((o) => o !== -1);
  const n = tf.il.nodeOwner.findIndex((o) => o !== -1);
  assert.equal(e, -1, `${label}: edge ${e} still owned by ${tf.il.edgeOwner[e]}`);
  assert.equal(n, -1, `${label}: node ${n} still owned by ${tf.il.nodeOwner[n]}`);
  assert.equal(tf.il.reservations.size, 0, `${label}: reservations left`);
  assert.ok(tf.il.points.every((p) => !p.locked), `${label}: a point is still locked`);
}

test('long train despawn: every edge / node owner is -1 afterwards (F and the throat-spanning T2)', () => {
  for (const k of [FLAGSHIP_TRACK, kOf('T2')]) {
    let tf!: Traffic;
    let checked = 0;
    tf = new Traffic(mulberry(13), {
      onDespawn() {
        if (tf.activeCount() === 0) {
          assertAllFree(tf, `after despawn on ${TRACKS[k]!.id}`);
          checked++;
        }
      },
    }, undefined, { trainLength: () => 428.4, activePlatforms: [k], maxActive: 1, yard: false, startDocked: k });
    for (let step = 0; step < 1500 / dt && checked < 2; step++) tf.update(dt);
    assert.ok(checked >= 1, `${TRACKS[k]!.id}: no despawn observed`);
  }
});

test('long train + another active platform: no other train is ever routed through its body', () => {
  // 428.4 m on T2 stands across the X2W scissors (z 498..) while 154 m trains use T1 through the same half of the throat.
  const kL = kOf('T2');
  const kS = kOf('T1');
  const tf = new Traffic(mulberry(17), {}, undefined, { trainLength: (k) => (k === kL ? 428.4 : 154), activePlatforms: [kL, kS], maxActive: 2, yard: false, startDocked: kL });
  const before = fails;
  let overlap = 0;
  let bodyNodesSeen = 0;
  for (let step = 0; step < 3600 / dt; step++) {
    tf.update(dt);
    const long = tf.trains.find((x) => x.active && x.length === 428.4 && x.route);
    for (const tr of tf.trains) if (tr.active && tr.route) checkTrain(tf, tr);
    if (!long) continue;
    // resources under (or within CLEAR_MARGIN of) the long body
    const rear = Math.max(0, long.u - long.length);
    const body = new Set<string>();
    for (const pc of long.route!.pieces) {
      if (pc.u1 > rear - CLEAR_MARGIN && pc.u0 < long.u - 0.01) body.add(`e${pc.edge}`);
      if (pc.nodeEnd >= 0 && pc.u1 > rear - CLEAR_MARGIN && pc.u1 <= long.u + 0.01) body.add(`n${pc.nodeEnd}`);
    }
    bodyNodesSeen = Math.max(bodyNodesSeen, [...body].filter((b) => b[0] === 'n').length);
    for (const other of tf.trains) {
      if (!other.active || other === long || !other.route) continue;
      if (long.kind === 'dwell' && other.v > 0.01) overlap++;
      const res = tf.il.reservations.get(other.id);
      const routes = [other.route, other.nextRoute, res?.route].filter((r): r is NonNullable<typeof r> => !!r);
      for (const r of routes) {
        for (const pc of r.pieces) {
          if (tf.il.edgeOwner[pc.edge] === other.id) assert.ok(!body.has(`e${pc.edge}`), `train ${other.id} holds edge ${pc.edge} under the long body`);
          if (pc.nodeEnd >= 0 && tf.il.nodeOwner[pc.nodeEnd] === other.id) assert.ok(!body.has(`n${pc.nodeEnd}`), `train ${other.id} holds node ${pc.nodeEnd} under the long body`);
        }
      }
    }
  }
  assert.ok(bodyNodesSeen >= 1, 'the long body never covered a throat node (test does not exercise the case)');
  assert.ok(overlap > 100, `the short trains never moved while the long one dwelt (${overlap})`);
  assert.ok(tf.stats.arrivals > 6, `only ${tf.stats.arrivals} arrivals`);
  assert.equal(fails, before, 'reservation invariants violated');
});

test('hold release: tr.held clears on the first non-held step', () => {
  const tf = new Traffic(mulberry(9), {}, undefined, holdOpts);
  const tr = tf.trainOnPlatform(holdOpts.startDocked!)!;
  for (let i = 0; i < 5 / dt; i++) tf.update(dt);
  tf.setHold(holdOpts.startDocked!, 'test', true);
  for (let i = 0; i < 60 / dt; i++) tf.update(dt);
  assert.equal(tr.held, true, 'held while the hold is on');
  tf.setHold(holdOpts.startDocked!, 'test', false);
  tf.update(dt);
  assert.equal(tr.held, false, 'still flagged held one step after release');
});

test('startDock: points under the standing body are already in position at t = 0', () => {
  const k = kOf('T2');
  let diverging = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const tf = new Traffic(mulberry(seed), {}, undefined, { trainLength: () => 428.4, activePlatforms: [k], maxActive: 1, yard: false, startDocked: k });
    const tr = tf.trainOnPlatform(k)!;
    assert.ok(tr, 'not docked');
    let owned = 0;
    tf.il.nodeOwner.forEach((o, n) => {
      if (o !== tr.id) return;
      owned++;
      const p = tf.il.points[n]!;
      if (p.target === 1) diverging++;
      assert.equal(p.pos, p.target, `seed ${seed} node ${n}: blades at ${p.pos}, target ${p.target} under a standing train`);
    });
    assert.ok(owned >= 1, 'the 428.4 m body on T2 should cover throat nodes');
    tf.update(dt);
    checkTrain(tf, tr);
  }
  assert.ok(diverging >= 1, 'no seed docked across a diverging point (test does not exercise the snap)');
});

test('dockClaim keeps a node the rear cleared by less than CLEAR_MARGIN', () => {
  const k = kOf('T2');
  const g = new Traffic(mulberry(1)).g;
  // first node on T2 north of the platform ends (the X2W scissors toe)
  const pi = g.indexOfPath('T2');
  const node = g.pathEdges[pi]!.map((e) => g.nodes[g.edges[e]!.b]!).filter((n) => n.kind !== 'end').sort((a, b) => a.z - b.z)[0]!;
  const zNode = node.z;
  const len = zNode - RAIL.trainStopNoseZ - CLEAR_MARGIN / 2; // rear stops 1.5 m short of the node
  const tf = new Traffic(mulberry(3), {}, undefined, { trainLength: () => len, activePlatforms: [k], maxActive: 1, yard: false, startDocked: k });
  const tr = tf.trainOnPlatform(k)!;
  assert.ok(tr, 'not docked');
  assert.equal(tf.il.nodeOwner[node.id], tr.id, `node at z ${zNode.toFixed(2)} (rear at ${(RAIL.trainStopNoseZ + len).toFixed(2)}) not claimed`);
});

test('startDock: a failed dock warns', () => {
  const warn = console.warn;
  const msgs: string[] = [];
  console.warn = (...a: unknown[]) => void msgs.push(a.map(String).join(' '));
  try {
    const tf = new Traffic(mulberry(3), {}, undefined, { trainLength: () => 154, activePlatforms: [kOf('T5')], maxActive: 1, yard: false, startDocked: kOf('T1') });
    assert.equal(tf.activeCount(), 0);
  } finally {
    console.warn = warn;
  }
  assert.ok(msgs.some((m) => /startDock/.test(m)), `no warning: ${JSON.stringify(msgs)}`);
});

test('holds are reason-keyed: departure blocked while any reason holds; clearing one leaves the other', () => {
  const tf = new Traffic(mulberry(9), {}, undefined, holdOpts);
  const k = holdOpts.startDocked!;
  const tr = tf.trainOnPlatform(k)!;
  const run = (secs: number): void => {
    for (let i = 0; i < secs / dt; i++) tf.update(dt);
  };
  run(2);
  tf.setHold(k, 'doorway', true);
  tf.setHold(k, 'aboard', true);
  tf.setHold(k, 'aboard', true); // idempotent
  run(200);
  assert.equal(tr.kind, 'dwell');
  assert.deepEqual(tf.holdReasons(k).sort(), ['aboard', 'doorway']);
  tf.setHold(k, 'doorway', false);
  assert.ok(tf.isHeld(k), 'clearing one reason released the hold');
  run(300);
  assert.equal(tr.kind, 'dwell', 'departed while "aboard" still held');
  tf.setHold(k, 'nobody', false); // clearing an unknown reason is a no-op
  assert.ok(tf.isHeld(k));
  tf.setHold(k, 'aboard', false);
  assert.ok(!tf.isHeld(k));
  let departed = -1;
  for (let i = 0; i < 40 / dt && departed < 0; i++) {
    tf.update(dt);
    if (tr.kind === 'departure') departed = i * dt;
  }
  // spec 7: the last reason was 'aboard' (the player stepped off): the train leaves no sooner than 30 s later
  const owed = Math.max(MIN_REMAIN, TrafficMod.RELEASE_REMAIN.aboard!);
  assert.ok(departed >= owed - 0.2 && departed <= owed + 3, `departed ${departed} s after the last reason ('aboard') cleared, expected ~${owed}`);
});

test("a released 'doorway' hold alone owes only the doors-closed margin; 'aboard' owes 30 s", () => {
  for (const [reason, owed] of [['doorway', MIN_REMAIN], ['aboard', Math.max(MIN_REMAIN, TrafficMod.RELEASE_REMAIN.aboard!)]] as const) {
    const tf = new Traffic(mulberry(9), {}, undefined, holdOpts);
    const k = holdOpts.startDocked!;
    const tr = tf.trainOnPlatform(k)!;
    for (let i = 0; i < 2 / dt; i++) tf.update(dt);
    tf.setHold(k, reason, true);
    for (let i = 0; i < 100 / dt; i++) tf.update(dt);
    tf.setHold(k, reason, false);
    let departed = -1;
    for (let i = 0; i < 60 / dt && departed < 0; i++) {
      tf.update(dt);
      if (tr.kind === 'departure') departed = i * dt;
    }
    assert.ok(departed >= owed - 0.2 && departed <= owed + 3, `${reason}: departed ${departed} s after release, expected ~${owed}`);
  }
});

test('timetable (spec §7): station Flagship dwell 420-540 s, away 120-180 s, approach 60-90 s, over 3 cycles alongside live sisters', () => {
  const o = { ...TrafficMod.stationTrafficOptions(), startDocked: FLAGSHIP_TRACK };
  const sched = (Layout as Record<string, unknown>).FLAGSHIP_SCHEDULE as { dwell: [number, number]; away: [number, number]; approach: [number, number] };
  assert.ok(sched, 'layout.ts must export FLAGSHIP_SCHEDULE');
  assert.deepEqual(o.schedule, sched, 'station traffic uses FLAGSHIP_SCHEDULE');
  const ev: { t: number; e: string }[] = [];
  let tf!: Traffic;
  tf = new Traffic(mulberry(5), {
    onSpawn: (t) => { if (t.homePlatform === FLAGSHIP_TRACK) ev.push({ t: tf?.time ?? 0, e: 'spawn' }); },
    onDespawn: (t) => { if (t.homePlatform === FLAGSHIP_TRACK) ev.push({ t: tf.time, e: 'despawn' }); },
    onDepart: (t) => { if (t.homePlatform === FLAGSHIP_TRACK) ev.push({ t: tf.time, e: 'depart' }); },
  }, undefined, o);
  tf.startDockPlatform(kOf('T2'));
  tf.startDockPlatform(kOf('T5'));
  let prev = tf.trainOnPlatform(FLAGSHIP_TRACK)?.kind;
  for (let i = 0; i < 4000 / dt; i++) {
    tf.update(dt);
    const tr = tf.trains.find((x) => x.active && x.homePlatform === FLAGSHIP_TRACK);
    if (tr && tr.kind === 'dwell' && prev !== 'dwell') ev.push({ t: tf.time, e: 'dock' });
    prev = tr?.kind;
  }
  const at = (e: string): number[] => ev.filter((x) => x.e === e).map((x) => x.t);
  const docks = [0, ...at('dock')];
  const departs = at('depart');
  const despawns = at('despawn');
  const spawns = at('spawn').slice(1); // the first is the boot-time dock
  assert.ok(departs.length >= 3 && despawns.length >= 3 && spawns.length >= 3, `cycles: ${JSON.stringify(ev.map((x) => x.e))}`);
  const r = (v: number): number => Math.round(v);
  for (let c = 0; c < 3; c++) {
    const dwell = departs[c]! - docks[c]!;
    const away = spawns[c]! - despawns[c]!;
    const approach = docks[c + 1]! - spawns[c]!;
    console.log(`     cycle ${c}: dwell ${r(dwell)} s, away ${r(away)} s, approach ${r(approach)} s`);
    assert.ok(dwell >= sched.dwell[0] - 0.1 && dwell <= sched.dwell[1] + 0.1, `dwell ${dwell}`);
    assert.ok(away >= sched.away[0] - 0.1 && away <= sched.away[1] + 0.1, `away ${away}`);
    assert.ok(approach >= sched.approach[0] - 1 && approach <= sched.approach[1] + 1, `approach ${approach}`);
  }
});

test('summon during approach keeps the timetabled dwell (a ticket never cuts it to RESERVED_DWELL)', () => {
  const o = { ...TrafficMod.stationTrafficOptions(), startDocked: FLAGSHIP_TRACK };
  const sched = o.schedule!;
  const tf = new Traffic(mulberry(11), {}, undefined, o);
  const activeF = () => tf.trains.find((x) => x.active && x.homePlatform === FLAGSHIP_TRACK);
  let guard = 0;
  // run through the boot dwell, departure and away until the next Flagship arrival is on its way in
  while (!(activeF()?.kind === 'arrival' && tf.time > 60) && guard++ < 2000 / dt) tf.update(dt);
  const tr = activeF()!;
  assert.equal(tr.kind, 'arrival', 'no timetabled arrival appeared');
  const timetabled = tr.dwell;
  assert.ok(tf.requestTrain(FLAGSHIP_TRACK), 'request refused');
  assert.ok(tr.reserved, 'approaching train not reserved by the ticket');
  guard = 0;
  while (tr.kind === 'arrival' && guard++ < 200 / dt) tf.update(dt);
  assert.equal(tr.kind, 'dwell', 'never docked');
  console.log(`     timetabled dwell ${timetabled.toFixed(0)} s, after the ticket ${tr.dwell.toFixed(0)} s`);
  assert.ok(tr.dwell >= sched.dwell[0] && tr.dwell >= timetabled - 1e-9, `dwell cut to ${tr.dwell}`);
});

test('ticket while the departing Flagship is past z 400 but still in the world: summoned, reserved, right after it leaves', () => {
  const o = { ...TrafficMod.stationTrafficOptions(), startDocked: FLAGSHIP_TRACK };
  let tDespawn = -1;
  const tf = new Traffic(mulberry(13), {
    onDespawn: (t) => { if (t.homePlatform === FLAGSHIP_TRACK && tDespawn < 0) tDespawn = tf.time; },
  }, undefined, o);
  // a high frame rate (50 updates / s): the old 400-update drop would fire after only 8 s of the window
  const dt = 0.02;
  const dep = tf.trainOnPlatform(FLAGSHIP_TRACK)!;
  let guard = 0;
  // the window: departing, platform already released (nose beyond z 400), not yet despawned
  while (!(dep.active && dep.kind === 'departure' && dep.platform === null) && guard++ < 2000 / dt) tf.update(dt);
  assert.ok(dep.active && dep.kind === 'departure' && dep.platform === null, 'never reached the window');
  assert.equal(tf.trainOnPlatform(FLAGSHIP_TRACK), null);
  assert.ok(tf.requestTrain(FLAGSHIP_TRACK), 'request refused');
  const tReq = tf.time;
  tDespawn = -1;
  let spawned: Traffic['trains'][number] | null = null;
  let tSpawn = -1;
  guard = 0;
  while (!spawned && guard++ < 400 / dt) {
    tf.update(dt);
    const s = tf.trains.find((x) => x.active && x.homePlatform === FLAGSHIP_TRACK && x.kind === 'arrival');
    if (s) {
      spawned = s;
      tSpawn = tf.time;
    }
  }
  assert.ok(spawned, 'the ticket request was dropped: no arrival within 400 s');
  console.log(`     request at ${tReq.toFixed(1)}, departing train left at ${tDespawn.toFixed(1)} (+${(tDespawn - tReq).toFixed(1)} s), summoned arrival at ${tSpawn.toFixed(1)}`);
  assert.ok(tDespawn > tReq + 8.5, `window too short to exercise the old 400-update drop (${(tDespawn - tReq).toFixed(1)} s)`);
  assert.ok(tSpawn - tDespawn <= 1, `summon came ${(tSpawn - tDespawn).toFixed(1)} s after the line cleared (not prompt)`);
  assert.ok(spawned!.reserved, 'summoned arrival not reserved');
  assert.ok(spawned!.dwell >= o.schedule!.dwell[0], `summoned dwell ${spawned!.dwell}`);
});

for (const [name, fn] of tests) {
  try {
    fn();
    console.log('ok  ', name);
  } catch (e) {
    fails++;
    console.log('FAIL', name, '-', (e as Error).message.split('\n')[0]);
  }
}

console.log(fails === 0 ? 'TRAFFIC SIM PASS' : `TRAFFIC SIM FAIL ${fails}`);
process.exit(fails ? 1 : 0);
