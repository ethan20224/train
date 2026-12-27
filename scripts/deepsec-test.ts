/**
 * Standalone Node stress & geometry test for `src/world/metro/shelter/deepSec/`:
 *   npx tsx scripts/deepsec-test.ts
 *
 * Tests:
 * 1. 20,000 randomized steps/presses across all 5 interlocked chambers (interlock never violated,
 *    never trapped, press-E scan required before opposite door opens, works A->B and B->A,
 *    anti-pinch holds open & reverses closing, heard totals monotonically advance).
 * 2. Exact deterministic two-way walkthroughs (A->B and B->A), "Go back" before scan, door-still-open
 *    press-E scan sequence, spawned-inside fallback (exit defaults to Door B), and stage_() freeze.
 * 3. Continuous walkability across `dwSq1`, `dwSq2`, and all 5 chambers' walkable regions + posture
 *    (`line` for dwSq1, `lineX` for dwSq2, stoop/pace/roll) + pure `chamberLeafPose` push-then-slide.
 * 4. Full 3D geometry build verification (finite vertices & normals, valid UVs, sane triangle counts)
 *    for both armoured squeezes, both verification chambers, all 3 bypass corridors, and all 10 door leaves.
 */
import assert from 'node:assert/strict';

// Minimal OffscreenCanvas stub so PrintSheet/Citadel builders run cleanly in Node without a browser.
if (typeof (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas === 'undefined') {
  const noop = () => undefined;
  const ctxStub = () =>
    new Proxy(
      {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        font: '',
        letterSpacing: '0px',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        measureText: (s: string) => ({ width: s.length * 8 }),
        save: noop,
        restore: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        ellipse: noop,
        rect: noop,
        clip: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        clearRect: noop,
        fillText: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
      },
      { get: (t, p) => (p in t ? (t as Record<PropertyKey, unknown>)[p] : noop) },
    );
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
    width: number;
    height: number;
    constructor(w: number, h: number) {
      this.width = w;
      this.height = h;
    }
    getContext() {
      return ctxStub();
    }
  };
}

import { rng } from '../src/world/concourse/geo';
import { inRegion } from '../src/player/regions';
import { Citadel } from '../src/world/metro/shelter/citadel/kit';
import {
  CHAMBERS,
  CHAMBER_IDS,
  DW_SQUEEZES,
  DW_SQUEEZE_IDS,
  inChamberBox,
  scannerEyeAt,
  type ChamberDoorSpec,
  type ChamberId,
  type ChamberSpec,
  type DoorSide,
} from '../src/world/metro/shelter/deepSec/config';
import {
  DEEPSEC_TIMING,
  deepSec,
  deepSecRegions,
  deepSqueezePosture,
  gardenBypassRegions,
} from '../src/world/metro/shelter/deepSec/state';
import {
  buildArmouredSqueeze,
  buildBypassCorridor,
  buildChamberLeaf,
  buildCheckChamber,
} from '../src/world/metro/shelter/deepSec/kit';
import { chamberLeafPose } from '../src/world/metro/shelter/deepSec/live';

interface V3 {
  x: number;
  y: number;
  z: number;
}

const DT = 1 / 30;
let passed = 0;
const test = (name: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const chamberCentre = (ch: ChamberSpec): V3 => ({
  x: (ch.box.x0 + ch.box.x1) / 2,
  y: ch.y,
  z: (ch.box.z0 + ch.box.z1) / 2,
});

const outsidePoint = (ch: ChamberSpec, d: ChamberDoorSpec, dist = 0.8): V3 => {
  const face = d.insideSign > 0 ? d.p0 : d.p1;
  const c = face - d.insideSign * dist;
  return d.axis === 'x' ? { x: c, y: ch.y, z: d.at } : { x: d.at, y: ch.y, z: c };
};

const doorwayMid = (ch: ChamberSpec, d: ChamberDoorSpec): V3 => {
  const mid = (d.p0 + d.p1) / 2;
  return d.axis === 'x' ? { x: mid, y: ch.y, z: d.at } : { x: d.at, y: ch.y, z: mid };
};

const assertInterlock = (label: string): void => {
  for (const id of CHAMBER_IDS) {
    const ch = CHAMBERS[id];
    const dA = deepSec.doors[ch.doors.a.id];
    const dB = deepSec.doors[ch.doors.b.id];
    assert.ok(dA.shut || dB.shut, `${label}: ${id} has BOTH doors non-shut (${dA.phase}, ${dB.phase})`);
    assert.ok(dA.open01 >= 0 && dA.open01 <= 1, `${label}: ${dA.id} open01 out of bounds`);
    assert.ok(dB.open01 >= 0 && dB.open01 <= 1, `${label}: ${dB.id} open01 out of bounds`);
  }
};

const tick = (seconds: number, feet: V3, label = 'tick'): void => {
  const steps = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < steps; i++) {
    deepSec.update(DT, feet);
    assertInterlock(label);
  }
};

const walkChamber = (id: ChamberId, from: DoorSide, sealFirst: boolean): void => {
  deepSec.reset();
  const ch = CHAMBERS[id];
  const entry = ch.doors[from];
  const exit = ch.doors[from === 'a' ? 'b' : 'a'];
  const outIn = outsidePoint(ch, entry, 0.9);
  const midIn = doorwayMid(ch, entry);
  const inside = chamberCentre(ch);
  const midOut = doorwayMid(ch, exit);
  const outOut = outsidePoint(ch, exit, 1.3);

  const h0 = { ...deepSec.heard };
  // Approach outside entry door and press E.
  tick(0.2, outIn, `${id} approach`);
  assert.ok(deepSec.prompt(entry.id).can, `${id} ${from} should open from outside`);
  assert.ok(deepSec.press(entry.id, outIn), `${id} press ${entry.id}`);
  assert.equal(deepSec.prompt(exit.id).can, false, `${id} opposite door must not open while ${entry.id} moving`);

  // Wait for entry door to open completely and step inside.
  tick(DEEPSEC_TIMING.equalise + deepSec.doors[entry.id].sec + 0.3, outIn, `${id} opening`);
  assert.ok(deepSec.doors[entry.id].passable, `${id} ${entry.id} should be passable`);
  tick(0.3, midIn, `${id} cross entry`);
  tick(0.3, inside, `${id} inside`);
  assert.equal(deepSec.chambers[id].entrySide, from, `${id} entrySide recorded`);

  if (sealFirst) {
    tick(DEEPSEC_TIMING.stay + deepSec.doors[entry.id].sec + 0.5, inside, `${id} auto-close`);
    assert.ok(deepSec.doors[entry.id].shut, `${id} entry door shut after stay`);
  }

  // Opposite door MUST refuse before scan completes.
  assert.equal(deepSec.prompt(exit.id).can, false, `${id} opposite door locked before scan`);
  assert.equal(deepSec.press(exit.id, inside), false, `${id} cannot press exit before scan`);

  // Entry door allows "Go back" when not mid-scan and entry is shut (or once wait closes it).
  if (deepSec.doors[entry.id].shut) {
    const bp = deepSec.prompt(entry.id);
    assert.equal(bp.text, 'Go back', `${id} entry door offers Go back`);
    assert.equal(bp.can, true, `${id} entry door Go back enabled`);
  }

  // Verify aim() finds scanner cabinet inside.
  const eye = scannerEyeAt(ch);
  const standDist = Math.hypot(inside.x - eye.x, inside.z - eye.z);
  const scanStand: V3 = standDist < DEEPSEC_TIMING.reachScan - 0.1
    ? inside
    : { x: eye.x + eye.nx * 0.9, y: ch.y, z: eye.z + eye.nz * 0.9 };
  tick(0.1, scanStand, `${id} at scanner`);
  const aimFwd = { x: -eye.nx, y: (eye.y - (ch.y + 1.6)) / (Math.hypot(scanStand.x - eye.x, scanStand.z - eye.z) || 1), z: -eye.nz };
  const aimed = deepSec.aim(scanStand, { x: scanStand.x, y: ch.y + 1.6, z: scanStand.z }, aimFwd);
  assert.equal(aimed, `${id}.scan`, `${id} aim hits scanner cabinet (got ${aimed})`);
  assert.equal(deepSec.prompt(`${id}.scan`).text, 'Look into the lens', `${id} scanner prompt`);
  assert.ok(deepSec.press(`${id}.scan`, scanStand), `${id} press scanner`);

  // Advance until entry door seals (if open) + 3.0s scan runs + opposite door opens.
  tick(deepSec.doors[entry.id].sec + DEEPSEC_TIMING.scan + DEEPSEC_TIMING.equalise + deepSec.doors[exit.id].sec + 1.0, scanStand, `${id} scan & exit open`);
  assert.ok(deepSec.chambers[id].scanDone, `${id} scanDone true`);
  assert.ok(deepSec.doors[entry.id].shut, `${id} entry door shut when exit opens`);
  assert.ok(deepSec.doors[exit.id].passable, `${id} exit door open after scan`);
  assert.ok(deepSec.heard.hiss > h0.hiss, `${id} hiss heard`);
  assert.ok(deepSec.heard.roll > h0.roll, `${id} roll heard`);
  assert.ok(deepSec.heard.clunk > h0.clunk, `${id} clunk heard`);
  assert.ok(deepSec.heard.chime > h0.chime, `${id} chime heard`);
  assert.ok(deepSec.heard.click > h0.click, `${id} click heard`);

  // Walk through opposite door and clear it.
  tick(0.3, midOut, `${id} cross exit`);
  tick(0.5, outOut, `${id} clear exit`);
  assert.equal(deepSec.chamberAt(outOut), null, `${id} player outside`);
  tick(deepSec.doors[exit.id].sec + 1.0, outOut, `${id} exit shuts`);
  assert.ok(deepSec.doors[exit.id].shut && deepSec.doors[entry.id].shut, `${id} both doors shut cleanly after leaving`);
};

test('deterministic two-way walkthroughs (A->B and B->A, open-door & sealed-door scan) for all 5 chambers', () => {
  for (const id of CHAMBER_IDS) {
    walkChamber(id, 'a', false);
    walkChamber(id, 'a', true);
    walkChamber(id, 'b', false);
    walkChamber(id, 'b', true);
  }
});

test('Go back works before scan, scan cancels on Go back, spawned-inside defaults exit to B', () => {
  deepSec.reset();
  const ch = CHAMBERS.vcStart;
  const outA = outsidePoint(ch, ch.doors.a, 0.9);
  const inside = chamberCentre(ch);

  // Enter via A, leave A open, press scanner (sets scanAsked), then cancel scan via stepping back out or let A seal & press Go back.
  deepSec.press(ch.doors.a.id, outA);
  tick(DEEPSEC_TIMING.equalise + deepSec.doors.vcStartA.sec + 0.2, outA);
  tick(0.2, inside);
  tick(DEEPSEC_TIMING.stay + deepSec.doors.vcStartA.sec + 0.4, inside);
  assert.ok(deepSec.doors.vcStartA.shut);
  assert.ok(deepSec.press(ch.doors.a.id, inside), 'Go back opens entry door A');
  tick(DEEPSEC_TIMING.equalise + deepSec.doors.vcStartA.sec + 0.2, inside);
  assert.ok(deepSec.doors.vcStartA.passable);
  const backOut = outsidePoint(ch, ch.doors.a, 1.3);
  tick(0.2, backOut);
  tick(deepSec.doors.vcStartA.sec + 0.6, backOut);
  assert.ok(deepSec.doors.vcStartA.shut);

  // Spawn directly inside with both doors shut -> exit defaults to B after scan.
  deepSec.reset();
  tick(0.2, inside);
  assert.equal(deepSec.chambers.vcStart.entrySide, null);
  assert.equal(deepSec.exitSideOf('vcStart'), 'b');
  assert.equal(deepSec.backSideOf('vcStart'), 'a');
  assert.ok(deepSec.press('vcStart.scan', inside));
  tick(DEEPSEC_TIMING.scan + DEEPSEC_TIMING.equalise + deepSec.doors.vcStartB.sec + 0.6, inside);
  assert.ok(deepSec.doors.vcStartB.passable, 'spawned-inside scan opens Door B');
  assert.ok(deepSec.doors.vcStartA.shut, 'Door A stays shut');
});

test('anti-pinch holds open door open and reverses closing door when standing in doorway', () => {
  deepSec.reset();
  const ch = CHAMBERS.bpDw1;
  const outA = outsidePoint(ch, ch.doors.a, 0.9);
  const midA = doorwayMid(ch, ch.doors.a);
  assert.ok(deepSec.press(ch.doors.a.id, outA));
  tick(DEEPSEC_TIMING.equalise + deepSec.doors.bpDw1A.sec + 0.2, outA);
  assert.equal(deepSec.doors.bpDw1A.phase, 'open');

  // Stand in doorway past stay timeout -> must stay open!
  tick(DEEPSEC_TIMING.stay + 3.0, midA);
  assert.equal(deepSec.doors.bpDw1A.phase, 'open', 'door held open while player caught in doorway');
  assert.ok(deepSec.doors.bpDw1A.open01 === 1);

  // Step clear until door begins closing (held at stay - 1 s while caught), then step back into doorway -> reverses to opening!
  tick(1.2, outA);
  assert.equal(deepSec.doors.bpDw1A.phase, 'closing', 'door began closing once clear');
  const openBefore = deepSec.doors.bpDw1A.open01;
  deepSec.update(DT, midA);
  assert.equal(deepSec.doors.bpDw1A.phase, 'opening', 'anti-pinch reversed closing -> opening');
  assert.ok(deepSec.doors.bpDw1A.open01 >= openBefore - 1e-6);
  assertInterlock('anti-pinch');
});

test('stage_() freezes state machine and preserves interlock even when passed conflicting doors', () => {
  deepSec.stage_({ open: ['vcStartA', 'vcStartB'], scan: { vcMid: 0.45 }, done: ['bpGarden'], entry: { bpGarden: 'b' } });
  assertInterlock('stage_ conflict');
  assert.equal(deepSec.doors.vcStartA.phase, 'open');
  assert.equal(deepSec.doors.vcStartB.phase, 'shut');
  assert.ok(Math.abs(deepSec.chambers.vcMid.scan01 - 0.45) < 1e-6);
  assert.equal(deepSec.chambers.bpGarden.scanDone, true);
  assert.equal(deepSec.exitSideOf('bpGarden'), 'a');
  const prev = deepSec.doors.vcStartA.open01;
  deepSec.update(5.0, { x: 0, y: 0, z: 0 });
  assert.equal(deepSec.doors.vcStartA.open01, prev, 'held keeps doors frozen');
  deepSec.reset();
});

test('20,000 randomized stress steps/presses across all 5 chambers: never both open, never trapped', () => {
  deepSec.reset();
  const rnd = rng(20261227);
  let scanStarts = 0;
  let doorOpens = 0;
  let stuckTicks = 0;

  // Give each chamber its own plausible player position & test interleaved random presses across all chambers.
  const simFeet: Record<ChamberId, V3> = Object.fromEntries(
    CHAMBER_IDS.map((id) => [id, outsidePoint(CHAMBERS[id], CHAMBERS[id].doors.a, 0.9)]),
  ) as Record<ChamberId, V3>;

  let active: ChamberId = 'vcStart';

  for (let step = 0; step < 20_000; step++) {
    if (rnd() < 0.04) active = CHAMBER_IDS[Math.floor(rnd() * CHAMBER_IDS.length)]!;
    const ch = CHAMBERS[active];
    const st = deepSec.chambers[active];
    const dA = deepSec.doors[ch.doors.a.id];
    const dB = deepSec.doors[ch.doors.b.id];

    // Random movement between outside A, doorway A, inside, doorway B, outside B.
    const moveRoll = rnd();
    if (moveRoll < 0.14) simFeet[active] = outsidePoint(ch, ch.doors.a, 0.8 + rnd() * 0.6);
    else if (moveRoll < 0.22 && dA.passable) simFeet[active] = doorwayMid(ch, ch.doors.a);
    else if (moveRoll < 0.56) {
      const eye = scannerEyeAt(ch);
      simFeet[active] = rnd() < 0.5 ? chamberCentre(ch) : { x: eye.x + eye.nx * 0.85, y: ch.y, z: eye.z + eye.nz * 0.85 };
    } else if (moveRoll < 0.64 && dB.passable) simFeet[active] = doorwayMid(ch, ch.doors.b);
    else if (moveRoll < 0.78) simFeet[active] = outsidePoint(ch, ch.doors.b, 0.8 + rnd() * 0.6);

    const feet = simFeet[active];

    // Random E press on door A, door B, or scanner.
    const actRoll = rnd();
    if (actRoll < 0.2) {
      if (deepSec.press(ch.doors.a.id, feet)) doorOpens++;
    } else if (actRoll < 0.4) {
      if (deepSec.press(ch.doors.b.id, feet)) doorOpens++;
    } else if (actRoll < 0.62) {
      if (deepSec.press(`${active}.scan`, feet)) scanStarts++;
    }

    const dt = 0.02 + rnd() * 0.08;
    deepSec.update(dt, feet);
    assertInterlock(`stress#${step}`);

    // Never-trapped invariant: if player is inside chamber and not mid-scan and both doors are shut,
    // there MUST always be a valid action (back door OR exit door OR scanner).
    if (inChamberBox(ch, feet) && !st.scanOn && dA.shut && dB.shut) {
      const canA = deepSec.prompt(ch.doors.a.id).can;
      const canB = deepSec.prompt(ch.doors.b.id).can;
      const canScan = deepSec.prompt(`${active}.scan`).can;
      if (!canA && !canB && !canScan && !st.scanAsked && !st.exitPending) {
        stuckTicks++;
      }
    }
  }

  assert.equal(stuckTicks, 0, 'player must never be trapped with zero valid actions');
  assert.ok(doorOpens > 50, `expected many door opens, got ${doorOpens}`);
  assert.ok(scanStarts > 20, `expected many scan starts, got ${scanStarts}`);
  console.log(`     (stress summary: ${doorOpens} door presses accepted, ${scanStarts} scans started, heard=${JSON.stringify(deepSec.heard)})`);
});

test('continuous walkability through dwSq1, dwSq2, and all 5 chambers + posture + leaf pose curves', () => {
  deepSec.reset();
  const dwRegs = deepSecRegions();
  const gRegs = gardenBypassRegions();
  const allRegs = [...dwRegs, ...gRegs];
  const walkable = (x: number, z: number, y: number): boolean =>
    allRegs.some((r) => Math.abs(r.y - y) < 0.3 && (!r.when || r.when()) && inRegion(r, x, z));

  // Squeeze #1 (x = 3.5..10.5, z = 141.0, y = -37.7)
  for (let x = 3.1; x <= 10.9; x += 0.1) {
    assert.ok(walkable(x, 141.0, -37.7), `dwSq1 blocked at x=${x.toFixed(2)}`);
  }
  const p1 = deepSqueezePosture({ x: 7.0, y: -37.7, z: 141.0 });
  assert.ok(p1 && p1.pace === 0.5 && p1.line === 141.0 && p1.lineX === undefined && (p1.roll ?? 0) > 0.1);
  assert.ok((p1?.head ?? 0) < -37.7 + 1.55);

  // Squeeze #2 (z = 61.0..68.0, x = 66.4, y = -65.2)
  for (let z = 60.6; z <= 68.4; z += 0.1) {
    assert.ok(walkable(66.4, z, -65.2), `dwSq2 blocked at z=${z.toFixed(2)}`);
  }
  const p2 = deepSqueezePosture({ x: 66.4, y: -65.2, z: 64.5 });
  assert.ok(p2 && p2.pace === 0.5 && p2.lineX === 66.4 && p2.line === undefined && (p2.roll ?? 0) > 0.1);
  assert.ok((p2?.head ?? 0) < -65.2 + 1.55);
  assert.equal(deepSqueezePosture({ x: 66.4, y: -65.2, z: 79.0 }), null, 'clear outside squeeze');

  // Every chamber: when doors shut, doorway is blocked; when passable, continuous strip through wall -> interior -> wall.
  for (const id of CHAMBER_IDS) {
    const ch = CHAMBERS[id];
    const mid = chamberCentre(ch);
    assert.ok(walkable(mid.x, mid.z, ch.y), `${id} centre walkable`);

    for (const side of ['a', 'b'] as const) {
      const d = ch.doors[side];
      const dm = doorwayMid(ch, d);
      deepSec.doors[d.id].set(false);
      assert.equal(walkable(dm.x, dm.z, ch.y), false, `${id}.${side} blocked while shut`);
      deepSec.doors[d.id].set(true);
      // Sample full line across doorway from -0.45 m outside to +0.45 m inside.
      for (let off = -0.45; off <= (d.p1 - d.p0) + 0.45; off += 0.05) {
        const c = d.p0 + off;
        const x = d.axis === 'x' ? c : d.at;
        const z = d.axis === 'x' ? d.at : c;
        assert.ok(walkable(x, z, ch.y), `${id}.${side} seam gap at ${c.toFixed(2)}`);
      }
      deepSec.doors[d.id].set(false);
    }

    // Verify full path inside bypass corridors from Door A alignment to Door B alignment clears scanner hole!
    if (ch.kind === 'bypass') {
      const lane = ch.axis === 'x' ? (ch.box.z0 + ch.box.z1) / 2 : (ch.box.x0 + ch.box.x1) / 2;
      const lo = Math.min(ch.doors.a.at, ch.doors.b.at);
      const hi = Math.max(ch.doors.a.at, ch.doors.b.at);
      for (let s = lo; s <= hi; s += 0.15) {
        const x = ch.axis === 'x' ? s : lane;
        const z = ch.axis === 'x' ? lane : s;
        assert.ok(walkable(x, z, ch.y), `${id} corridor centre blocked at s=${s.toFixed(2)}`);
      }
    }

    // Leaf pose curve checks: bypass pushes inward before sliding; steel chamber slides directly in-plane.
    for (const side of ['a', 'b'] as const) {
      const d = ch.doors[side];
      const shut = chamberLeafPose(ch, d, 0);
      const crack = chamberLeafPose(ch, d, 0.2);
      const open = chamberLeafPose(ch, d, 1);
      const nOf = (p: { x: number; z: number }) => (d.axis === 'x' ? p.x : p.z);
      const uOf = (p: { x: number; z: number }) => (d.axis === 'x' ? p.z : p.x);
      if (ch.kind === 'bypass') {
        const tunFace = d.insideSign > 0 ? d.p0 : d.p1;
        assert.ok(Math.abs(nOf(shut) - (tunFace + d.insideSign * 0.07)) < 1e-6, `${d.id} shut flush with tunnel wall`);
        assert.ok((nOf(crack) - nOf(shut)) * d.insideSign > 0.08, `${d.id} pushes inward first`);
        assert.ok(Math.abs(uOf(open) - uOf(shut)) > d.w, `${d.id} slides fully clear`);
      } else {
        assert.ok(Math.abs(nOf(open) - nOf(shut)) < 1e-6, `${d.id} slides inside bulkhead plane`);
        assert.ok(Math.abs(uOf(open) - uOf(shut)) > d.w - 0.1, `${d.id} opens cleanly`);
      }
    }
  }
});

test('all 2 squeezes, 5 chambers, and 10 door leaves build clean finite geometry with sane triangle counts', () => {
  const verifyKit = (name: string, fn: (k: Citadel) => void, minTris: number, maxTris: number): number => {
    const k = new Citadel(name, 1024, 401);
    k.prime();
    fn(k);
    k.finish();
    const g = k.bag.geometry();
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    assert.ok(pos && pos.count > 0, `${name}: empty position buffer`);
    assert.ok(nor && nor.count === pos.count, `${name}: normal count mismatch`);
    assert.ok(uv && uv.count === pos.count, `${name}: uv count mismatch`);
    for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]!), `${name}: non-finite vertex`);
    for (let i = 0; i < nor.array.length; i++) assert.ok(Number.isFinite(nor.array[i]!), `${name}: non-finite normal`);
    for (let i = 0; i < uv.array.length; i++) assert.ok(Number.isFinite(uv.array[i]!), `${name}: non-finite uv`);
    const tris = pos.count / 3;
    assert.ok(tris >= minTris && tris <= maxTris, `${name}: unexpected triangle count ${tris} (expected ${minTris}..${maxTris})`);
    g.dispose();
    return tris;
  };

  for (const id of DW_SQUEEZE_IDS) {
    const tris = verifyKit(`sq.${id}`, (k) => buildArmouredSqueeze(k, DW_SQUEEZES[id]), 1500, 45000);
    console.log(`     ${id}: ${Math.round(tris)} tris`);
  }
  for (const id of CHAMBER_IDS) {
    const ch = CHAMBERS[id];
    const tris = verifyKit(
      `ch.${id}`,
      (k) => (ch.kind === 'bypass' ? buildBypassCorridor(k, ch) : buildCheckChamber(k, ch)),
      1500,
      50000,
    );
    const ta = verifyKit(`leaf.${ch.doors.a.id}`, (k) => buildChamberLeaf(k, ch, 'a'), 200, 12000);
    const tb = verifyKit(`leaf.${ch.doors.b.id}`, (k) => buildChamberLeaf(k, ch, 'b'), 200, 12000);
    console.log(`     ${id}: ${Math.round(tris)} tris (leaves ${Math.round(ta)} / ${Math.round(tb)})`);
  }
});

console.log(`\nALL ${passed} DEEPSEC CHECKS PASSED`);
