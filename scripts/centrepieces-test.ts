// Threshold centrepieces: footprints, pendulum clearances and pegs, split-flap board content and mechanics, city model lines. Run: npm run centrepieces-test
import assert from 'node:assert/strict';
import {
  F3_LOW_FOOTPRINT_Z0, FUNICULAR, LANDINGS, LIFT_LOBBY, OCULUS, THRESHOLD, THRESHOLD_CENTREPIECES as TC, THRESHOLD_RIBS, VOID_DETAIL,
  boardObstacleCircles, cityFootprints, fareBlockers, speedGateLanes, thresholdBenchObstacleCircles, thresholdRibAngles, voidRadiusAt,
} from '../src/layoutMetro';
import { mapTrainToUV, sampleLineUV, lineStationsUV } from '../src/metro/mapLayout';
import { createTimetable } from '../src/metro/timetable';
import { TRACKS } from '../src/metro/tracks';
import { formatEtaSeconds } from '../src/metro/choreography';
import { CABLE_L, CYCLE, PERIOD, TOUCH, TURN_RATE, pegAngle, pegLean, planeAt, strikeTime, swingAt, tipHeight } from '../src/world/metro/threshold/centrepieces/pendulumModel';
import { CHARS, FLIP_SEC, MODULES, PER_ROW, ROWS, boardRow, createFlapDrums, minutesText, orderRows, rowCells } from '../src/world/metro/threshold/centrepieces/flapModel';
import { HALF_LEN, LINE_H, lineAt, splitU, stationT, toWorld, trainT, HUB } from '../src/world/metro/threshold/centrepieces/cityModel';
import { rosePieces, ROSE_R, roseCircle } from '../src/world/metro/threshold/centrepieces/rose';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const P = TC.pendulum, r = (x: number, z: number): number => Math.hypot(x - OCULUS.cx, z - OCULUS.cz);
const LINES = ['meridian', 'vesper', 'halcyon'] as const;

test('pendulum: cable and bob clear landing L2, the void wall, the strata, the ribs, the benches and the guard rail at every height', () => {
  const swing = (y: number): number => (P.amplitude * (P.pivotY - y)) / CABLE_L;
  assert.ok(P.z + swing(LANDINGS.L2.y - VOID_DETAIL.deck.depth) < LANDINGS.L2.zMin - 0.5, 'L2 edge');
  for (let y = P.pivotY - 0.1; y > THRESHOLD.y; y -= 0.25) {
    const wall = voidRadiusAt(y) - (y < -10 && y > -22 ? VOID_DETAIL.strata.maxProtrude : 0.32);
    assert.ok(r(P.x, P.z) + swing(y) + (y < P.bobY + P.bobR ? P.bobR : 0.02) < wall, `wall at y ${y.toFixed(1)}`);
  }
  for (const a of thresholdRibAngles()) { // the ribs lean in: take the whole foot depth at every height
    const x = OCULUS.cx + (THRESHOLD.rOuter - THRESHOLD_RIBS.footDepth) * Math.cos(a), z = OCULUS.cz + (THRESHOLD.rOuter - THRESHOLD_RIBS.footDepth) * Math.sin(a);
    assert.ok(Math.hypot(x - P.x, z - P.z) > P.guardR + 0.05, 'guard rail clear of the ribs');
  }
  for (const c of thresholdBenchObstacleCircles()) assert.ok(Math.hypot(c.x - P.x, c.z - P.z) > P.guardR + 0.275, 'guard rail clear of the bench stone');
  assert.ok(P.amplitude + P.bobR < P.guardR - 0.1, 'bob inside the rail');
  assert.ok(P.bobY - P.bobR > THRESHOLD.y + 0.2, 'bob over the floor');
  assert.ok(tipHeight(P.pegR) < P.pegH - 0.03 && tipHeight(0) > 0.04, 'stylus passes over the floor and through the peg heads');
  assert.ok(tipHeight(P.pegR) > 0.035, 'and over the fallen pegs');
});

test('pendulum: real period; one minute turns the plane 15 degrees', () => {
  assert.ok(Math.abs(PERIOD - 2 * Math.PI * Math.sqrt(CABLE_L / 9.81)) < 1e-9 && PERIOD > 9 && PERIOD < 10);
  assert.ok(Math.abs(planeAt(60) * 180 / Math.PI - 15) < 1e-9);
  assert.ok(Math.abs(swingAt(PERIOD / 4) - P.amplitude) < 1e-9);
});

test('pendulum: every peg is struck once a half turn, at the moment the stylus is on it; all are down before the reset and up again after', () => {
  for (const cycle of [0, 1, 2]) for (let k = 0; k < P.pegs; k++) {
    const t = strikeTime(k, cycle), x = swingAt(t), a = planeAt(t) + (x < 0 ? Math.PI : 0);
    assert.ok(Math.abs(Math.abs(x) - P.pegR) < 1e-6, `peg ${k}: stylus at r ${x}`);
    const off = Math.abs(((a - pegAngle(k) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    assert.ok(off <= TOUCH + 1e-6, `peg ${k}: ${off} rad off`);
    assert.equal(pegLean(k, t - 0.01), 0); assert.ok(pegLean(k, t + 0.3) > 0.4);
  }
  const down = (t: number): number => Array.from({ length: P.pegs }, (_, k) => pegLean(k, t)).filter((l) => l > 0.99).length;
  assert.equal(down(CYCLE - 7.45), P.pegs, 'all down');
  assert.equal(Array.from({ length: P.pegs }, (_, k) => pegLean(k, CYCLE + 0.01)).filter((l) => l > 0).length, 0, 'all up');
  // no standing peg is ever passed through
  for (let t = 0; t < CYCLE; t += 0.02) {
    const x = swingAt(t); if (Math.abs(Math.abs(x) - P.pegR) > 0.012) continue;
    const a = planeAt(t) + (x < 0 ? Math.PI : 0);
    for (let k = 0; k < P.pegs; k++) { const off = Math.abs(((a - pegAngle(k) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI); if (off < TOUCH * 0.6) assert.ok(pegLean(k, t + 0.4) > 0.5, `peg ${k} standing in the stylus at ${t.toFixed(2)}`); }
  }
  assert.ok(TURN_RATE * PERIOD < 2 * TOUCH, 'the plane never skips a peg');
});

test('rose: its pieces tile the disc exactly (areas add up, nothing overlaps the skirting or the bench)', () => {
  const area = (g: ReadonlyArray<readonly [number, number]>): number => Math.abs(g.reduce((s, a, i) => { const b = g[(i + 1) % g.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
  const { pale, dark, brass } = rosePieces();
  const sum = [...pale, ...dark, ...brass].reduce((s, p) => s + area(p.outer) - p.holes.reduce((q, h) => q + area(h), 0), 0);
  assert.ok(Math.abs(sum - area(roseCircle(ROSE_R.out))) < 1e-6, `${sum}`);
  assert.ok(r(P.x, P.z) + P.roseR < 19.6, 'inside the skirting band');
  assert.ok(P.z + P.roseR < OCULUS.cz - (15.8 + 0.275), 'behind the centre bench');
});

test('footprints: clear of gates, lobby, funicular, F3 landings, benches and the sky hole, with room to walk round', () => {
  const corners = (b: ReturnType<typeof cityFootprints>[number]): Array<[number, number]> => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([l, w]) => [b.cx + b.ux * b.halfLen * l! - b.uz * b.halfWid * w!, b.cz + b.uz * b.halfLen * l! + b.ux * b.halfWid * w!]);
  const city = cityFootprints();
  assert.equal(city.length, 12);
  for (const [x, z] of city.flatMap(corners)) {
    assert.ok(r(x, z) > THRESHOLD.rInner + 2.4 && r(x, z) < 19.65 - 1.6, `radial walkways at (${x.toFixed(2)}, ${z.toFixed(2)})`);
    assert.ok(z < F3_LOW_FOOTPRINT_Z0 - 4, 'clear of F3');
    assert.ok(z < LIFT_LOBBY.zMin - 2 && z < FUNICULAR.topStation.zMin - 1.5, 'clear of the lobby screen and the funicular bay');
    for (const c of thresholdBenchObstacleCircles()) assert.ok(Math.hypot(c.x - x, c.z - z) > 1.3, 'gap beside the end benches');
    for (const l of speedGateLanes()) assert.ok(Math.hypot(l.x - x, l.z - z) > 2.5, 'lanes');
  }
  for (const c of boardObstacleCircles()) {
    assert.ok(r(c.x, c.z) + c.r < 19.6 && Math.abs(c.x) > 4.5, 'column feet stand clear of the wall and of the station name');
    for (const b of fareBlockers()) assert.ok(Math.hypot(b.cx - c.x, b.cz - c.z) - b.halfLen > 1.5, 'and of the gate line');
  }
});

test('board: rows are the six platforms in order of arrival, with the timetable\'s own minutes', () => {
  const tt = createTimetable({ seed: 42 });
  let order: number[] = [];
  for (let i = 0; i < 12000; i++) {
    tt.update(0.05);
    if (i % 10) continue;
    const etas = TRACKS.map((t) => tt.nextArrivalIn(t.line, t.track));
    order = orderRows(order, etas);
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5]);
    for (let k = 0; k + 1 < 6; k++) assert.ok((etas[order[k]!] ?? 1e6) <= (etas[order[k + 1]!] ?? 1e6) + 4 + 1e-9, 'sorted within the margin');
    for (const t of order) {
      const e = etas[t] ?? null, row = boardRow(t, e), info = e === null ? '-- min' : e === 0 ? 'Now' : formatEtaSeconds(e);
      const want = info === 'Now' ? 'NOW' : info === 'Arriving' ? 'DUE' : info.replace(' min', '').padStart(3);
      assert.equal(row.min, want, 'the same minutes as the info screens');
      assert.equal(rowCells(row).length, PER_ROW);
    }
  }
  assert.equal(minutesText(null), ' --');
  assert.deepEqual(orderRows([0, 1], [10, 9]), [0, 1], 'a near tie does not swap');
});

test('board: every drum turns forward one flap at a time, reaches its target, rattles and stops', () => {
  const d = createFlapDrums();
  const text = [0, 1, 2, 3, 4, 5].flatMap((t) => rowCells(boardRow(t, 30 + 60 * t)));
  d.setTargets(text);
  const seen = new Set<number>();
  let steps = 0, last = d.shown();
  while (d.step(1 / 120)) {
    steps++;
    const now = d.shown();
    now.forEach((c, i) => { if (c !== last[i]) { const ring = i % PER_ROW === 0 ? 4 : CHARS.length, base = i % PER_ROW === 0 ? CHARS.length : 0; assert.equal((c - base + ring) % ring, (last[i]! - base + 1) % ring, 'one flap at a time'); } });
    last = now; seen.add(d.moving());
    for (let i = 0; i < MODULES; i++) assert.ok(d.state[i * 3 + 2]! >= 0 && d.state[i * 3 + 2]! <= 1);
    assert.ok(steps < 2000, 'settles');
  }
  assert.deepEqual(d.shown(), text);
  assert.ok(steps / 120 > 1 && steps / 120 < CHARS.length * FLIP_SEC * 1.1 + 1.6, `${steps / 120} s`);
  assert.ok(seen.size > 20, 'they stop one after another');
  assert.equal(ROWS * PER_ROW, MODULES);
});

test('city: trains sit where the live map wall puts them, and stand under the Grand Hall when stopped', () => {
  for (const tr of TRACKS) for (let s = -400; s <= 400; s += 5) {
    const t = trainT(tr.line, tr.track, s), uv = mapTrainToUV(tr.line, tr.track, s), base = sampleLineUV(tr.line, t);
    const dx = (uv.u - base.u) * 39.6, dy = (uv.v - base.v) * 6.6;
    if (Math.hypot((base.u - 0.5) * 39.6, (base.v - 0.5) * 6.6) > 2) assert.ok(Math.hypot(dx, dy) < 0.12, `${tr.line} ${s}: same point of the line`);
  }
  for (const l of LINES) {
    const h = lineAt(l, 0.5);
    assert.ok(Math.abs(h.u - HUB.u) < 1e-6 && Math.abs(h.b - HUB.b) < 1e-6);
    for (const st of lineStationsUV(l)) { const p = sampleLineUV(l, stationT(l, st.index)); assert.ok(Math.hypot(p.u - st.u, p.v - st.v) < 1e-9, 'stations spaced as on the map wall'); }
    let prev = lineAt(l, 0);
    for (let i = 1; i <= 400; i++) {
      const p = lineAt(l, i / 400);
      assert.ok(Math.hypot((p.u - prev.u) * 2 * HALF_LEN, p.b - prev.b) < 0.06, 'no jumps along the line');
      assert.ok(p.b > 0.15 && p.b < TC.city.rOut - TC.city.rIn - 0.15, 'inside the case');
      prev = p;
    }
  }
  assert.ok(LINE_H.meridian > LINE_H.vesper && LINE_H.vesper > LINE_H.halcyon && LINE_H.meridian < TC.city.streetH - 0.05 && LINE_H.halcyon > TC.city.plinthH + 0.1, 'depths in order');
  assert.equal(splitU(0.49).side, 'west'); assert.equal(splitU(0.51).side, 'east');
  const [x, , z] = toWorld('east', HALF_LEN, 0, 0);
  assert.ok(Math.abs(r(x, z) - TC.city.rIn) < 1e-9 && x > 0);
});

console.log(`\n${passed} centrepiece tests passed`);
