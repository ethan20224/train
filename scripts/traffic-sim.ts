// Node simulation of the traffic director over the real network (no rendering). Run: npx tsx scripts/traffic-sim.ts [minutes] [seed]
import assert from 'node:assert/strict';
import { Traffic, type TrafficOptions, type TrackStateOut } from '../src/trains/traffic';
import { THROAT_Z0, THROAT_Z1 } from '../src/tracks/topology';
import { PLATFORM_SAFETY, RAIL, TRACKS } from '../src/layout';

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
/** Today's behaviour: 154 m stock, all six platforms, yard on. */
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

// ================================================================================== main: legacy 6-platform sim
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
const MIN_REMAIN = PLATFORM_SAFETY.closedBeforeDeparture + 2;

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
  tf.setHold(2, true);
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
  tf.setHold(2, false);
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
  tf.setHold(2, true);
  for (let i = 0; i < 120 / dt; i++) {
    tf.update(dt);
    assert.equal(tr.kind, 'dwell');
    assert.equal(tr.nextRoute, null);
    assert.ok(!tf.il.reservations.has(tr.id));
  }
  tf.setHold(2, false);
  let departed = false;
  for (let i = 0; i < 40 / dt && !departed; i++) {
    tf.update(dt);
    departed = tr.kind === 'departure';
  }
  assert.ok(departed, 'never departed after release');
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
