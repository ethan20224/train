// Shelter drill engine (spec §7.10): timetable last-train hold + station drill state machine. Pure logic.
import assert from 'node:assert/strict';
import { METRO_TRAIN } from '../src/layoutMetro';
import { TRACKS, type LineId } from '../src/metro/tracks';
import { createTimetable, TIMING, type MetroEvent, type Timetable, type TrainState } from '../src/metro/timetable';
import { createDrill, DRILL, DRILL_STAGES, type Drill, type DrillState } from '../src/metro/drill';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const L = METRO_TRAIN.length, DT = 1 / 30;
const LINES: readonly LineId[] = ['meridian', 'vesper', 'halcyon'];
const SEEDS = [1, 3, 7, 42, 999, 12345];
/** Drill switch-on times (s): covers empty station, trains approaching, standing (doors opening/open/closing), departing. */
const STARTS = Array.from({ length: 40 }, (_, i) => 0.5 + i * 7.3);

const run = (tt: Timetable, secs: number, each?: () => void): void => { for (let i = 0; i < Math.round(secs / DT); i++) { tt.update(DT); each?.(); } };
const at = (seed: number, t: number): Timetable => { const tt = createTimetable({ seed }); run(tt, t); return tt; };
const straddles = (t: TrainState): boolean => {
  const tr = TRACKS.find((x) => x.line === t.line && x.track === t.track)!;
  return [-tr.portalIn, tr.portalOut].some((m) => t.s - L / 2 < m && t.s + L / 2 > m);
};
const record = (tt: Timetable): MetroEvent[] => { const ev: MetroEvent[] = []; tt.subscribe((e) => ev.push(e)); return ev; };

test('default timetable is unchanged by the drill API (control, 600 s, same seed)', () => {
  for (const seed of SEEDS) {
    const a = createTimetable({ seed }), b = createTimetable({ seed });
    const ea = record(a), eb = record(b);
    for (let i = 0; i < 600 / DT; i++) {
      a.update(DT);
      b.setDrill(false); b.drillState(); b.update(DT);
      assert.deepEqual(b.trains(), a.trains());
    }
    assert.deepEqual(eb, ea);
    const s = b.drillState();
    assert.equal(s.on, false);
    assert.deepEqual(s.parked, { meridian: null, vesper: null, halcyon: null });
  }
});

test('outside the drill mouthsClear means no body straddles a portal mouth', () => {
  const tt = createTimetable({ seed: 42 });
  let clear = 0, blocked = 0;
  run(tt, 600, () => {
    const c = tt.drillState().mouthsClear;
    assert.equal(c, !tt.trains().some(straddles));
    if (c) clear++; else blocked++;
  });
  assert.ok(clear > 0 && blocked > 0);
});

test('drill on: within the cap each line ends with exactly one stopped train, doors open, never departing', () => {
  for (const seed of SEEDS) for (const start of STARTS) {
    const tt = at(seed, start);
    const ev = record(tt);
    const before = new Set(tt.trains().map((t) => t.id));
    tt.setDrill(true);
    let maxPresent = 0;
    run(tt, 600, () => { maxPresent = Math.max(maxPresent, tt.trains().length); });
    assert.ok(maxPresent <= TIMING.maxTrains, `cap ${maxPresent}`);
    const { parked, mouthsClear, on } = tt.drillState();
    assert.ok(on && mouthsClear, `seed ${seed} start ${start}: not clear`);
    const ts = tt.trains();
    assert.equal(ts.length, 3, `seed ${seed} start ${start}: ${ts.length} trains`);
    for (const line of LINES) {
      const t = ts.filter((x) => x.line === line);
      assert.equal(t.length, 1);
      assert.equal(t[0]!.id, parked[line]);
      assert.equal(t[0]!.phase, 'stopped');
      assert.equal(t[0]!.doors01, 1);
      assert.ok(!straddles(t[0]!));
      assert.ok(!ev.some((e) => e.type === 'departing' && e.train.id === parked[line]));
    }
    // no new spawns besides last trains
    const spawned = ev.filter((e) => e.type === 'approaching' && !before.has(e.train.id)).map((e) => e.train.id);
    const held = new Set(Object.values(parked));
    assert.ok(spawned.every((id) => held.has(id)), `seed ${seed} start ${start}: extra spawn`);
  }
});

test('drill on: an approaching or standing train is kept as the last train, doors never jump', () => {
  for (const seed of SEEDS) for (const start of STARTS) {
    const tt = at(seed, start);
    const waiting = tt.trains().filter((t) => t.phase === 'approaching' || t.phase === 'stopped');
    const doors = new Map(tt.trains().map((t) => [t.id, t.doors01]));
    tt.setDrill(true);
    for (const line of LINES) {
      const w = waiting.filter((t) => t.line === line);
      if (w.length) assert.ok(w.some((t) => t.id === tt.drillState().parked[line]));
    }
    run(tt, 45, () => {
      for (const t of tt.trains()) {
        assert.ok(Math.abs(t.doors01 - (doors.get(t.id) ?? 0)) <= (1.5 * DT) / TIMING.doorAnim + 1e-9, 'door jump');
        doors.set(t.id, t.doors01);
      }
    });
  }
});

test('enteredDeep() spawns nothing extra during a drill', () => {
  const tt = createTimetable({ seed: 3 });
  tt.setDrill(true); run(tt, 120);
  const ids = tt.trains().map((t) => t.id);
  tt.enteredDeep(); run(tt, 60);
  assert.deepEqual(tt.trains().map((t) => t.id), ids);
});

test('drill off: held trains close doors and depart, spawning resumes with the usual headways', () => {
  for (const seed of SEEDS) for (const hold of [0, 5, 29.5, 31, 200]) {
    const tt = at(seed, 33);
    tt.setDrill(true); run(tt, hold);
    const held = Object.values(tt.drillState().parked).filter((x): x is number => x !== null);
    const doors = new Map(tt.trains().map((t) => [t.id, t.doors01]));
    const ev = record(tt);
    const t0 = tt.time;
    tt.setDrill(false);
    assert.deepEqual(tt.drillState().parked, { meridian: null, vesper: null, halcyon: null });
    run(tt, 600, () => {
      for (const t of tt.trains()) {
        assert.ok(Math.abs(t.doors01 - (doors.get(t.id) ?? 0)) <= (1.5 * DT) / TIMING.doorAnim + 1e-9, 'door jump');
        if (t.phase !== 'stopped') assert.equal(t.doors01, 0);
        doors.set(t.id, t.doors01);
      }
    });
    for (const id of held) assert.ok(ev.some((e) => e.type === 'gone' && e.train.id === id), `seed ${seed} hold ${hold}: held ${id} stuck`);
    const fresh = ev.filter((e) => e.type === 'approaching');
    assert.ok(fresh.length > 10);
    assert.ok(new Set(fresh.map((e) => `${e.train.line}${e.train.track}`)).size === 6);
    assert.ok(fresh[0]!.t - t0 <= TIMING.headwayMin + 40, `first spawn after ${fresh[0]!.t - t0}`);
    // no burst: the overdue tracks are staggered, not all spawned on the first tick
    assert.ok(fresh.filter((e) => e.t - t0 < 1).length <= 1, 'spawn burst');
  }
});

test('fork carries the drill flags; forecast during a drill: parked tracks 0, empty tracks null', () => {
  for (const seed of SEEDS) {
    const tt = at(seed, 100);
    tt.setDrill(true); run(tt, 8);
    const f = tt.fork();
    assert.deepEqual(f.drillState(), tt.drillState());
    for (let i = 0; i < 3000; i++) { tt.update(0.1); f.update(0.1); }
    assert.deepEqual(f.trains(), tt.trains());
    const ts = tt.trains();
    for (const tr of TRACKS) {
      const parked = ts.some((t) => t.line === tr.line && t.track === tr.track);
      assert.equal(tt.nextArrivalIn(tr.line, tr.track), parked ? 0 : null);
    }
    tt.setDrill(false);
    const g = tt.fork();
    for (let i = 0; i < 3000; i++) { tt.update(0.1); g.update(0.1); }
    assert.deepEqual(g.trains(), tt.trains());
    assert.ok(TRACKS.every((tr) => tt.nextArrivalIn(tr.line, tr.track) !== null), 'forecast returns after the drill');
  }
});

// ---- station drill state machine ----
const RAMPS = ['amber01', 'hallCap01', 'skyIris01', 'hatches01', 'tunnelDoor01', 'lamps01', 'air01', 'blastDoors01', 'hiddenDoors01', 'lockers01', 'cots01', 'bathsReserve01'] as const;
const setup = (seed = 42, start = 100): { tt: Timetable; d: Drill } => { const tt = at(seed, start); return { tt, d: createDrill(tt) }; };
/** Step both until the drill reaches `phase`, checking invariants every tick. */
const until = (tt: Timetable, d: Drill, phase: DrillState['phase'], max = 400, each?: (s: DrillState) => void): DrillState => {
  for (let i = 0; i < max / DT; i++) {
    tt.update(DT); d.update(DT);
    const s = d.state();
    for (const k of ['horn01', ...RAMPS] as const) assert.ok(s[k] >= 0 && s[k] <= 1, `${k} ${s[k]}`);
    if (s.blastDoors01 > 0) assert.ok(!tt.trains().some(straddles), `blast doors ${s.blastDoors01} on a train`);
    each?.(s);
    if (s.phase === phase) return s;
  }
  throw new Error(`never reached ${phase}, stuck in ${d.state().phase}`);
};
const zero = (s: DrillState): void => { for (const k of ['horn01', ...RAMPS] as const) assert.equal(s[k], 0, k); };

test('machine: idle is all zero and stays idle', () => {
  const { tt, d } = setup();
  run(tt, 5, () => d.update(DT));
  assert.equal(d.state().phase, 'idle'); zero(d.state());
});

test('machine: forward then reverse phase order with monotone values; blast doors never hit a train', () => {
  for (const seed of SEEDS) for (const start of STARTS) {
    const { tt, d } = setup(seed, start);
    const seq: string[] = ['idle'];
    let prev = d.state();
    const watch = (dir: 1 | -1) => (s: DrillState): void => {
      if (s.phase !== seq[seq.length - 1]) seq.push(s.phase);
      for (const k of RAMPS) assert.ok((s[k] - prev[k]) * dir >= -1e-9, `${k} not monotone in ${s.phase}`);
      // staging: from the top down, hall, sky, tunnels; then light and air
      if (s.skyIris01 > 0) assert.equal(s.hallCap01, 1);
      if (s.tunnelDoor01 > 0 || s.blastDoors01 > 0) assert.ok(s.skyIris01 === 1 && s.hatches01 === 1);
      if (s.lamps01 > 0 || s.air01 > 0) assert.equal(s.blastDoors01, 1);
      // blast doors lead, then hidden doors / lockers, then cots
      if (s.hiddenDoors01 > 0 || s.lockers01 > 0) assert.equal(s.blastDoors01, 1);
      if (s.cots01 > 0) assert.ok(s.hiddenDoors01 === 1 && s.lockers01 === 1);
      prev = s;
    };
    d.toggle();
    assert.equal(d.state().phase, 'horn');
    assert.ok(tt.drillState().on);
    const sealed = until(tt, d, 'sealed', 300, watch(1));
    for (const k of RAMPS) assert.equal(sealed[k], 1, k);
    run(tt, 120, () => d.update(DT));
    assert.equal(d.state().phase, 'sealed', 'stays sealed until toggled');
    d.toggle();
    until(tt, d, 'idle', 60, (s) => { watch(-1)(s); if (s.blastDoors01 > 0) assert.ok(tt.drillState().on, 'trains released behind closed doors'); });
    zero(d.state());
    assert.ok(!tt.drillState().on);
    assert.deepEqual(seq, ['idle', 'horn', 'trainsIn', 'sealing', 'sealed', 'unsealing', 'resuming', 'idle']);
  }
});

test('machine: horn, trainsIn capped at 60 s, sealing once the mouths are clear; amber starts with the horn and never idles', () => {
  assert.equal(DRILL.horn, 6); assert.equal(DRILL.trainsInCap, 60); assert.equal(DRILL.seal, 38);
  // a stub timetable that never parks anything and never clears
  let clear = false;
  const stub = { setDrill: () => {}, trains: () => [], drillState: () => ({ on: true, parked: { meridian: null, vesper: null, halcyon: null }, mouthsClear: clear }) };
  const d = createDrill(stub);
  const step = (secs: number) => { for (let i = 0; i < Math.round(secs / DT); i++) d.update(DT); };
  d.toggle(); step(DRILL.horn - 0.1); assert.equal(d.state().phase, 'horn'); assert.ok(d.state().horn01 > 0);
  assert.ok(d.state().amber01 > 0.1, 'amber comes in with the horn');
  step(0.2); assert.equal(d.state().phase, 'trainsIn');
  // while the trains run in the light keeps moving, and stays short of the sealed look
  let prev = d.state().amber01;
  for (let k = 0; k < 5; k++) { step(8); const a = d.state().amber01; assert.ok(a > prev + 0.004 && a < DRILL.amberWait, `amber stands still at ${a}`); prev = a; }
  step(19.7); assert.equal(d.state().phase, 'trainsIn');
  step(0.5); assert.equal(d.state().phase, 'sealing');
  step(30); assert.equal(d.state().phase, 'sealing', 'waits for the mouths'); assert.equal(d.state().blastDoors01, 0); assert.equal(d.state().amber01, 1);
  clear = true; step(DRILL.seal - DRILL_STAGES.blastDoors01[0] - 0.2); assert.equal(d.state().phase, 'sealing');
  step(0.4); assert.equal(d.state().phase, 'sealed');
});

test('machine: toggles mid-transition reverse from where they are', () => {
  // abort before anything sealed
  for (const wait of [1, 10]) {
    const { tt, d } = setup();
    d.toggle(); run(tt, wait, () => d.update(DT));
    const amber = d.state().amber01;
    assert.ok(amber > 0);
    d.toggle(); assert.equal(d.state().phase, 'resuming'); assert.ok(!tt.drillState().on);
    assert.equal(d.state().amber01, amber, 'amber jumped'); assert.equal(d.state().blastDoors01, 0);
    let prev = amber;
    zero(until(tt, d, 'idle', 30, (s) => { assert.ok(s.amber01 <= prev + 1e-9); prev = s.amber01; }));
  }
  // reverse during sealing and re-reverse during unsealing: no value jumps
  const { tt, d } = setup();
  d.toggle(); until(tt, d, 'sealing'); run(tt, 6, () => d.update(DT));
  for (const next of ['unsealing', 'sealing', 'unsealing'] as const) {
    const a = d.state(); d.toggle(); const b = d.state();
    assert.equal(b.phase, next);
    for (const k of RAMPS) assert.equal(b[k], a[k], `${k} jumped`);
    run(tt, 1, () => d.update(DT));
  }
  until(tt, d, 'idle', 60);
  // double toggle in one frame is a no-op in effect
  d.toggle(); until(tt, d, 'sealing'); run(tt, 3, () => d.update(DT));
  const a = d.state(); d.toggle(); d.toggle();
  assert.equal(d.state().phase, 'sealing');
  for (const k of RAMPS) assert.equal(d.state()[k], a[k]);
  // switch back on while trains are being released
  until(tt, d, 'sealed'); d.toggle(); until(tt, d, 'resuming');
  run(tt, 1, () => d.update(DT));
  d.toggle(); assert.equal(d.state().phase, 'horn'); assert.ok(tt.drillState().on);
  until(tt, d, 'sealed');
});

console.log(`\n${passed} passed`);
