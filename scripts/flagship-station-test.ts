// Flagship station layout contract (Phase 1, Task 2). Run: ./node_modules/.bin/tsx scripts/flagship-station-test.ts
import assert from 'node:assert/strict';
import * as L from '../src/layout';

const { FLAGSHIP, FOOTBRIDGE, ISLANDS, RAIL, SHED, TRACKS, flagshipSectionZ } = L;
// New contract members are read through the namespace so this file still runs (and fails loudly) before they exist.
const FLAGSHIP_PLATFORM = (L as Record<string, unknown>).FLAGSHIP_PLATFORM as { zMax: number; edgeGapFlagship: number; edgeGapSister: number };
const FLAGSHIP_DOORS = (L as Record<string, unknown>).FLAGSHIP_DOORS as readonly { id: string; offset: number; width: number; opening: number }[];
const FLAGSHIP_TRACK = (L as Record<string, unknown>).FLAGSHIP_TRACK as number;
const PS = L.PLATFORM_SAFETY as unknown as Record<string, unknown>;

let passed = 0;
let failed = 0;
const test = (n: string, fn: () => void): void => {
  try {
    fn();
    passed++;
    console.log(`ok   ${n}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${n} - ${(e as Error).message.split('\n')[0]}`);
  }
};
const near = (a: number, b: number, eps = 1e-9, m = ''): void => assert.ok(Math.abs(a - b) <= eps, `${m} ${a} != ${b}`);
const isl = (id: string) => {
  const i = ISLANDS.find((x) => x.id === id);
  assert.ok(i, `island ${id} missing`);
  return i;
};
const trk = (id: string) => {
  const t = TRACKS.find((x) => x.id === id);
  assert.ok(t, `track ${id} missing`);
  return t;
};

test('islands are A, FW, FE, C in west-to-east order', () => {
  assert.deepEqual(ISLANDS.map((i) => i.id), ['A', 'FW', 'FE', 'C']);
});
test('FW / FE edges at -10.0..-3.1 and 3.1..10.0', () => {
  near(isl('FW').xMin, -10.0, 1e-9, 'FW xMin');
  near(isl('FW').xMax, -3.1, 1e-9, 'FW xMax');
  near(isl('FE').xMin, 3.1, 1e-9, 'FE xMin');
  near(isl('FE').xMax, 10.0, 1e-9, 'FE xMax');
  near(isl('FW').centerX, -6.55, 1e-9, 'FW centre');
  near(isl('FE').centerX, 6.55, 1e-9, 'FE centre');
});
test('Flagship body (+-bodyWidth/2) clears FW / FE by the 0.1 m flush gap', () => {
  const half = FLAGSHIP.bodyWidth / 2;
  const f = trk('F');
  near(isl('FW').xMax - (f.centerX - half), -0.1, 1e-9, 'FW gap');
  near(isl('FE').xMin - (f.centerX + half), 0.1, 1e-9, 'FE gap');
  near(FLAGSHIP_PLATFORM.edgeGapFlagship, 0.1);
});
test('sister envelope (+-1.6) on T2 / T5 clears FW / FE by >= 0.9 m', () => {
  const t2 = trk('T2');
  const t5 = trk('T5');
  assert.ok(isl('FW').xMin - (t2.centerX + 1.6) >= 0.9 - 1e-9, 'T2 / FW');
  assert.ok(t5.centerX - 1.6 - isl('FE').xMax >= 0.9 - 1e-9, 'T5 / FE');
  // and the existing islands keep their gap
  assert.ok(t2.centerX - 1.6 - isl('A').xMax >= 0.9 - 1e-9, 'T2 / A');
  assert.ok(isl('C').xMin - (t5.centerX + 1.6) >= 0.9 - 1e-9, 'T5 / C');
});
test('tracks: T1, T2, F, T5, T6; F at x 0 on 3.0 m gauge serving FW east and FE west; sisters numbered 1..4', () => {
  assert.deepEqual(TRACKS.map((t) => t.id), ['T1', 'T2', 'F', 'T5', 'T6']);
  const f = trk('F') as unknown as { centerX: number; gauge: number; platformNumber: number | null; serves: { island: string; side: string }[] };
  assert.equal(f.centerX, 0);
  assert.equal(f.gauge, 3.0);
  assert.equal(f.gauge, FLAGSHIP.gauge);
  assert.equal(f.platformNumber, null);
  assert.deepEqual(f.serves, [{ island: 'FW', side: 'east' }, { island: 'FE', side: 'west' }]);
  assert.deepEqual(TRACKS.filter((t) => t.id !== 'F').map((t) => (t as unknown as { platformNumber: number }).platformNumber), [1, 2, 3, 4]);
  for (const t of TRACKS) if (t.id !== 'F') assert.equal((t as unknown as { gauge: number }).gauge, RAIL.gauge);
  assert.equal(FLAGSHIP_TRACK, 2);
  assert.equal(TRACKS[FLAGSHIP_TRACK]!.id, 'F');
});
test('every served face is the island edge nearest its track', () => {
  for (const t of TRACKS) {
    for (const s of (t as unknown as { serves: { island: string; side: 'west' | 'east' }[] }).serves) {
      const i = isl(s.island);
      if (s.side === 'west') assert.ok(t.centerX < i.xMin, `${t.id} west of ${s.island}`);
      else assert.ok(t.centerX > i.xMax, `${t.id} east of ${s.island}`);
    }
  }
});
test('Flagship doors at 42.6 / 185.6 / 385.8 from the nose, each inside its section', () => {
  assert.deepEqual(FLAGSHIP_DOORS.map((d) => d.id), ['guestFwd', 'atrium', 'guestAft']);
  const sec = { guestFwd: 'library', atrium: 'atrium', guestAft: 'suites2' } as const;
  const want = { guestFwd: [42.6, 1.4, 1.6], atrium: [185.6, 3.6, 4.0], guestAft: [385.8, 1.4, 1.6] } as const;
  for (const d of FLAGSHIP_DOORS) {
    const [off, w, op] = want[d.id as keyof typeof want];
    near(d.offset, off, 1e-9, `${d.id} offset`);
    near(d.width, w, 1e-9, `${d.id} width`);
    near(d.opening, op, 1e-9, `${d.id} opening`);
    assert.ok(d.opening > d.width, `${d.id}: platform opening wider than the car door`);
    const z = flagshipSectionZ(sec[d.id as keyof typeof sec]);
    const zc = FLAGSHIP.noseZ + d.offset;
    assert.ok(zc - d.opening / 2 > z.zMin && zc + d.opening / 2 < z.zMax, `${d.id} at ${zc} outside its section ${z.zMin}..${z.zMax}`);
  }
});
test('PLATFORM_SAFETY: consist fields gone; sisterDoorOffsets frozen to the legacy list; flagshipZMax', () => {
  for (const k of ['consist', 'carDoorLocalZ', 'carDoorWidth', 'doorOffsets']) assert.ok(!(k in PS), `PLATFORM_SAFETY.${k} still present`);
  // what the old doorOffsets() produced (5 cars of 25 m behind a 24 m loco, 1 m gaps, doors at car-local 1.1 / 23.9)
  const legacy: number[] = [];
  for (let i = 0; i < 5; i++) {
    const s = 24 + 1 + i * 26;
    legacy.push(s + 1.1);
    if (i < 4) legacy.push(s + 23.9);
  }
  assert.deepEqual(PS.sisterDoorOffsets, legacy);
  near(PS.flagshipZMax as number, FLAGSHIP_PLATFORM.zMax - 0.35);
});
test('footbridge soffit clears the Flagship towers by >= 1.2 m', () => {
  assert.ok(FOOTBRIDGE.soffitY - (RAIL.topY + FLAGSHIP.roofAboveRail.tower) >= 1.2 - 1e-9);
  near(FOOTBRIDGE.centerZ, 268);
  near(FOOTBRIDGE.deckTopY, 11.3);
  assert.ok(FOOTBRIDGE.deckTopY > FOOTBRIDGE.soffitY);
});
test('footbridge deck clears the shed roof by >= 3 m at the walk extremes', () => {
  // roof arc: circle through (+-32, 10) and (0, 34)
  const cy = (34 * 34 - 10 * 10 - 32 * 32) / (2 * (34 - 10));
  const r = 34 - cy;
  near(Math.hypot(SHED.xMax, SHED.springlineY - cy), r, 1e-9, 'circle fit');
  for (const x of [FOOTBRIDGE.walkXMin, FOOTBRIDGE.walkXMax]) {
    const roof = cy + Math.sqrt(r * r - x * x);
    assert.ok(roof - FOOTBRIDGE.deckTopY >= 3, `roof ${roof.toFixed(2)} at x ${x}`);
  }
});
test('footbridge stairs: one per island in ISLANDS order, FW / FE centred on their platforms, 7:12 slope', () => {
  assert.equal(FOOTBRIDGE.stairCentersX.length, ISLANDS.length);
  ISLANDS.forEach((i, k) => near(FOOTBRIDGE.stairCentersX[k]!, i.centerX, 1e-9, `stair ${i.id}`));
  near(FOOTBRIDGE.stairTopZ, FOOTBRIDGE.zMin);
  // flights of <= 18 equal risers at exactly 7:12, with 1.6 m landings between them; the run lengthens accordingly
  const fl = FOOTBRIDGE.stairFlights;
  const risers = fl.reduce((a, f) => a + f.risers, 0);
  assert.equal(risers, Math.round(FOOTBRIDGE.deckTopY / 0.175), 'riser count at the station riser height');
  for (const f of fl) {
    assert.ok(f.risers <= 18, `flight of ${f.risers} risers`);
    near((f.yTo - f.yFrom) / (f.zTo - f.zFrom), 7 / 12, 1e-9, 'flight slope');
    near(f.yTo - f.yFrom, f.risers * FOOTBRIDGE.stairRise, 1e-9, 'flight rise');
  }
  assert.equal(FOOTBRIDGE.stairLandings.length, fl.length - 1);
  near(fl[0]!.zFrom, FOOTBRIDGE.stairBottomZ, 1e-9, 'first flight at the stair foot');
  near(fl[0]!.yFrom, 0, 1e-12, 'first flight from the platform');
  near(fl.at(-1)!.zTo, FOOTBRIDGE.stairTopZ, 1e-9, 'last flight at the deck edge');
  near(fl.at(-1)!.yTo, FOOTBRIDGE.deckTopY, 1e-12, 'last flight to the deck');
  FOOTBRIDGE.stairLandings.forEach((l, i) => {
    near(l.zMin, fl[i]!.zTo, 1e-9, `landing ${i} meets flight ${i}`);
    near(l.zMax, fl[i + 1]!.zFrom, 1e-9, `landing ${i} meets flight ${i + 1}`);
    near(l.zMax - l.zMin, 1.6, 1e-9, `landing ${i} depth`);
    near(l.y, fl[i]!.yTo, 1e-12, `landing ${i} height`);
    near(l.y, fl[i + 1]!.yFrom, 1e-12, `landing ${i} height (next)`);
  });
  near(
    FOOTBRIDGE.stairBottomZ,
    FOOTBRIDGE.stairTopZ - FOOTBRIDGE.deckTopY / (7 / 12) - (fl.length - 1) * 1.6,
    1e-9,
    'stair bottom = straight run + landings',
  );
  for (const [k, i] of ISLANDS.entries()) {
    const c = FOOTBRIDGE.stairCentersX[k]!;
    assert.ok(c - FOOTBRIDGE.stairHalfWidth > i.xMin && c + FOOTBRIDGE.stairHalfWidth < i.xMax, `stair ${i.id} on its island`);
  }
});
test('FW / FE run from the cross platform to beyond the docked stern (+5 m)', () => {
  for (const id of ['FW', 'FE']) {
    near(isl(id).zMin, 108);
    near(isl(id).zMax, FLAGSHIP_PLATFORM.zMax);
    assert.ok(isl(id).zMax >= flagshipSectionZ('stern').zMax + 5, `${id} zMax ${isl(id).zMax}`);
  }
  near(isl('A').zMax, 380);
  near(isl('C').zMax, 380);
});
test('quiet station: ticket gates open (GATES.requireTicket = false); TRAIN_ROUTE removed', () => {
  assert.equal(L.GATES.requireTicket, false);
  assert.ok(!('TRAIN_ROUTE' in L), 'TRAIN_ROUTE still exported');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) {
  console.log('FLAGSHIP STATION TEST FAIL');
  process.exit(1);
}
console.log('FLAGSHIP STATION TEST PASS');
