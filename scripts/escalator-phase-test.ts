import assert from 'node:assert/strict';
import { ESCALATOR, ESCALATOR_END, ESCALATOR_VIS, escalatorEnds, escalatorSign, escalatorUnits } from '../src/layoutMetro';
import { Escalators } from '../src/metro/escalators';
import { pathAt, pathLength } from '../src/world/metro/escalators';

let n = 0;
const ok = (name: string, fn: () => void): void => { fn(); n++; console.log(`ok   ${name}`); };
const pitch = ESCALATOR_VIS.pitch;
const far = { x: 1e4, y: 0, z: 1e4 };

ok('phase: down units advance +, up units -, magnitude = integral of speed dt (mod pitch)', () => {
  const e = new Escalators();
  const sum = new Float64Array(e.units.length);
  const prev = Float64Array.from(e.units, (u) => e.speed(u.id));
  // sensing: stand at the first unit so it accelerates; the rest idle
  const p = { x: e.units[0]!.across, y: e.units[0]!.yFrom, z: e.units[0]!.from };
  for (let k = 0; k < 120; k++) {
    e.update(0.05, p);
    e.units.forEach((u, i) => {
      const s = e.speed(u.id);
      sum[i]! += ((prev[i]! + s) / 2) * 0.05; prev[i] = s;
    });
  }
  e.units.forEach((u, i) => {
    const dirA = Math.sign(u.to - u.from) || 1;
    const expect = (u.dir === 'down' ? 1 : -1) * sum[i]!;
    assert.ok(Math.sign(u.sign * dirA) === (u.dir === 'down' ? 1 : -1), `${u.id} sign`);
    const wrapped = ((expect % pitch) + pitch) % pitch;
    const d = Math.abs(e.phase[i]! - wrapped);
    assert.ok(Math.min(d, pitch - d) < 1e-4, `${u.id}: phase ${e.phase[i]} vs ${wrapped}`);
    assert.ok(e.phase[i]! >= 0 && e.phase[i]! <= pitch + 1e-6, `${u.id} range`);
  });
});

ok('phase: wrap is continuous (per-frame step equals speed*dt modulo pitch, never a jump)', () => {
  const e = new Escalators();
  const i = e.units.findIndex((u) => u.dir === 'up');
  let last = e.phase[i]!;
  for (let k = 0; k < 600; k++) {
    e.update(1 / 60, far);
    const cur = e.phase[i]!;
    let d = cur - last; // up unit: phase decreases by speed*dt, wrapping 0 -> pitch
    if (d > pitch / 2) d -= pitch;
    assert.ok(Math.abs(d + ESCALATOR.idleSpeed / 60) < 1e-4, `step ${k}: ${d}`);
    last = cur;
  }
});

ok('pathAt: C0 and C1 continuous at the arc/incline joints, flat ends, ends reach the unit extents', () => {
  for (const drop of [10, 16, 24]) {
    const linc = drop / Math.sin((ESCALATOR.angleDeg * Math.PI) / 180);
    const L = pathLength(linc);
    const h = 1e-5;
    let prevP = pathAt(0, linc, false);
    let prevT: [number, number] | null = null;
    for (let s = h; s <= L - h; s += 0.01) {
      const a = pathAt(s - h, linc, false), b = pathAt(s + h, linc, false), p = pathAt(s, linc, false);
      assert.ok(Math.hypot(p.u - prevP.u, p.v - prevP.v) < 0.0101, `C0 at s=${s}`);
      const l = Math.hypot(b.u - a.u, b.v - a.v);
      const t: [number, number] = [(b.u - a.u) / l, (b.v - a.v) / l];
      assert.ok(Math.abs(l / (2 * h) - 1) < 1e-3, `unit speed at s=${s}`);
      if (prevT) assert.ok(Math.hypot(t[0] - prevT[0], t[1] - prevT[1]) < 0.02, `C1 at s=${s}`);
      prevT = t; prevP = p;
    }
    const top = pathAt(0, linc, false), bot = pathAt(L, linc, false);
    assert.ok(Math.abs(top.v) < 1e-9 && Math.abs(bot.v + drop) < 1e-9, 'flat ends at the end levels');
    assert.ok(pathAt(0, linc).v < -ESCALATOR_VIS.sink + 1e-9, 'sunk at the far end');
  }
});

ok('lower end: a tread runs level just above the landing while it passes the comb, then under the plate, and risers never open', () => {
  const V = ESCALATOR_VIS;
  for (const drop of [10, 12, 16, 24]) {
    const linc = drop / Math.sin((ESCALATOR.angleDeg * Math.PI) / 180), run = linc * Math.cos((ESCALATOR.angleDeg * Math.PI) / 180), L = pathLength(linc);
    let prev = pathAt(0, linc).v;
    for (let s = 0; s <= L; s += 0.01) {
      const p = pathAt(s, linc);
      const d = p.u - run, h = p.v + drop, half = V.stepTreadDepth / 2;
      if (d >= -half) assert.ok(h <= 0.006, `tread ${h.toFixed(3)} m above the landing at ${d.toFixed(2)}: it would ride over the comb plate`);
      if (d <= half) assert.ok(h >= V.combLift - 1e-9, `tread under the floor at ${d.toFixed(2)}, still in front of the comb`);
      if (d >= V.combBody - half + 0.05) assert.ok(h < 0, `tread sticks out past the comb plate at ${d.toFixed(2)}`);
      if (p.u > 1) { assert.ok(p.v <= prev + 1e-9, 'steps only go down'); if (s + pitch <= L) assert.ok(p.v - pathAt(s + pitch, linc).v <= V.stepRiserHeight + V.stepRiserLap, `riser open at u ${p.u.toFixed(2)}`); }
      prev = p.v;
    }
  }
});

ok('direction markers: green exactly where the steps run away from the landing, one of each colour at every end of a band', () => {
  const units = escalatorUnits();
  for (const u of units) for (const end of ['upper', 'lower'] as const) {
    const at = end === 'upper' ? u.from : u.to, other = end === 'upper' ? u.to : u.from;
    const away = Math.sign(other - at) === u.sign; // belt velocity points into the flight
    assert.equal(escalatorSign(u.dir, end), away ? 'go' : 'stop', `${u.id} ${end}`);
  }
  assert.equal(escalatorEnds().length, 22);
  for (const e of escalatorEnds()) {
    const pair = units.filter((u) => u.flight === e.flight && u.across > e.band[0] && u.across < e.band[1]);
    assert.deepEqual(pair.map((u) => escalatorSign(u.dir, e.end)).sort(), ['go', 'stop'], `${e.flight} ${e.end}`);
  }
});

ok('between two units: the deck covers the gap to a finger, the hoop keeps hand clearance to both handrails', () => {
  const V = ESCALATOR_VIS, E = ESCALATOR_END;
  for (const e of escalatorEnds()) {
    const centres = escalatorUnits().filter((u) => u.flight === e.flight && u.across > e.band[0] && u.across < e.band[1]).map((u) => u.across);
    const half = Math.abs(centres[1]! - centres[0]!) / 2;
    const slot = half - V.baseOuterX - E.deck.half, hand = half - V.glassX - V.rubberHalfW - E.hoop.half;
    assert.ok(slot > 0 && slot <= 0.02, `slot beside the deck ${slot.toFixed(3)}`);
    assert.ok(hand >= 0.06, `hand clearance ${hand.toFixed(3)}`);
  }
});

console.log(`${n} escalator phase checks passed`);
