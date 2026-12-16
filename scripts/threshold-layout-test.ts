// Threshold v2 layout invariants: arc gate line, dividers, ribs, benches. Run: npm run threshold-layout-test
import assert from 'node:assert/strict';
import {
  GATE_ARC, OCULUS, SPEED_GATES, THRESHOLD, THRESHOLD_BENCHES, THRESHOLD_NAME_BAY, THRESHOLD_RIBS, fareLines, nameBayFrameAngles, funPortalHalfAng, speedGateCabinets, speedGateLanes,
  thresholdBenchObstacleCircles, thresholdRibAngles,
} from '../src/layoutMetro';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const DEG = 180 / Math.PI;
const arc = () => fareLines().find((l) => l.id === 'arc')!;
const bearing = (x: number, z: number): number => Math.atan2(x - OCULUS.cx, z - OCULUS.cz);

test('arc lanes: 14 lanes (wide, 12 standard, wide), 15 cabinets, radial frames spanning +-36.87 degrees', () => {
  assert.equal(GATE_ARC.r, 13.5);
  assert.ok(Math.abs(GATE_ARC.halfAngle * DEG - 36.8699) < 1e-3, `half angle ${GATE_ARC.halfAngle * DEG}`);
  const a = arc();
  assert.equal(a.lanes.length, 14);
  assert.equal(a.cabinets.length, 15);
  const want = [1.2, ...Array(12).fill(0.9), 1.2] as number[];
  a.lanes.forEach((l, i) => assert.ok(Math.abs(l.width - want[i]!) < 1e-6, `lane ${i} width ${l.width}`));
  // widths are arc length at r = 13.5: the angle between the two cabinets' centres minus one cabinet thickness
  a.lanes.forEach((l, i) => {
    const b0 = bearing(a.cabinets[i]!.frame.cx, a.cabinets[i]!.frame.cz), b1 = bearing(a.cabinets[i + 1]!.frame.cx, a.cabinets[i + 1]!.frame.cz);
    const arcLen = (b1 - b0) * GATE_ARC.r - SPEED_GATES.cabinetThickness;
    assert.ok(Math.abs(arcLen - want[i]!) < 1e-6, `lane ${i} arc length ${arcLen}`);
  });
  for (const f of [...a.lanes.map((l) => l.frame), ...a.cabinets.map((c) => c.frame)]) {
    assert.ok(Math.abs(Math.hypot(f.ux, f.uz) - 1) < 1e-9, 'unit frame');
    const dx = OCULUS.cx - f.cx, dz = OCULUS.cz - f.cz, d = Math.hypot(dx, dz);
    assert.ok(Math.abs(d - GATE_ARC.r) < 1e-9, `frame on r = 13.5 (${d})`);
    assert.ok((f.ux * dx + f.uz * dz) / d > 0.999, 'frame points at the axis');
  }
  const first = a.cabinets[0]!.frame, last = a.cabinets[14]!.frame;
  assert.ok(bearing(first.cx, first.cz) > -GATE_ARC.halfAngle && bearing(last.cx, last.cz) < GATE_ARC.halfAngle, 'cabinets inside the arc ends');
  const lo = bearing(a.lanes[0]!.frame.cx, a.lanes[0]!.frame.cz), hi = bearing(a.lanes[13]!.frame.cx, a.lanes[13]!.frame.cz);
  assert.ok(lo < 0 && hi > 0 && Math.abs(lo + hi) < 1e-9, 'symmetric about north');
  assert.ok(a.lanes.every((l) => l.clear > 0.8 && l.clear <= l.width + 1e-9), 'lane clear width');
  assert.equal(speedGateLanes().filter((l) => l.line === 'arc').length, 14);
  assert.equal(speedGateCabinets().filter((c) => c.line === 'arc').length, 15);
  assert.equal(fareLines().map((l) => l.id).sort().join(), 'arc,funicular,lobby', 'east and west lines are gone');
});

test('arc ends: end glass meets x = +-8.1 at z = 84.8; dividers run from the sky-hole edge to z = 84.8', () => {
  const a = arc();
  const gx = THRESHOLD.gateX;
  const dividers = a.glass.filter((g) => Math.abs(g.x0 - g.x1) < 1e-9 && Math.abs(Math.abs(g.x0) - gx) < 1e-9);
  assert.equal(dividers.length, 2, 'two dividers');
  for (const d of dividers) {
    const zs = [d.z0, d.z1].sort((p, q) => p - q);
    assert.ok(zs[0]! <= 79.9, `divider south end ${zs[0]}`);
    assert.ok(Math.abs(zs[1]! - 84.8) < 0.02, `divider north end ${zs[1]}`);
  }
  const ends = a.glass.filter((g) => !dividers.includes(g));
  assert.equal(ends.length, 2, 'two end runs');
  for (const side of [-1, 1]) {
    const e = ends.find((g) => [[g.x0, g.z0], [g.x1, g.z1]].some(([x, z]) => Math.abs(x! - side * gx) < 1e-6 && Math.abs(z! - 84.8) < 0.02));
    assert.ok(e, `end run meets x=${side * gx}, z=84.8`);
  }
});

test('ribs: count after the portal skip, clear of the funicular portal, feet inside the wall clearance', () => {
  assert.equal(THRESHOLD_RIBS.count, 60);
  const keep = funPortalHalfAng + 1.5 / DEG;
  const angles = thresholdRibAngles();
  let skipped = 0;
  for (let k = 0; k < 60; k++) { const a = (k * 2 * Math.PI) / 60, d = Math.min(a, 2 * Math.PI - a); if (d <= keep) skipped++; }
  assert.equal(skipped, 5, 'ribs at 0, +-6, +-12 degrees are skipped');
  const inBay = Array.from({ length: 60 }, (_, k) => (k * 2 * Math.PI) / 60).filter((a) => Math.min(a, 2 * Math.PI - a) > keep && Math.abs(a - THRESHOLD_NAME_BAY.centre) < THRESHOLD_NAME_BAY.halfAngle).length;
  assert.equal(inBay, 5, 'the name bay (about 13.4 deg either side of north) omits the ribs at 78 to 102 degrees');
  assert.equal(angles.length, 60 - skipped - inBay);
  const [lo, hi] = nameBayFrameAngles();
  assert.ok(Math.abs(lo * DEG - 72) < 1e-6 && Math.abs(hi * DEG - 108) < 1e-6, 'the bay is framed by the ribs at 72 and 108 degrees');
  for (const a of angles) { const d = Math.min(a, 2 * Math.PI - a); assert.ok(d > keep, `rib at ${a * DEG} deg is inside the portal`); }
  const foot = THRESHOLD.rOuter - THRESHOLD_RIBS.footDepth;
  assert.ok(foot >= 19.6 - 1e-9, `foot radius ${foot}`);
  assert.ok(Math.abs(funPortalHalfAng * DEG - 10.95) < 0.01, `portal half angle ${funPortalHalfAng * DEG}`);
});

test('benches: 3 benches, every seat edge point is covered by the obstacle circles, all between r = 10.5 and 19.6', () => {
  assert.equal(THRESHOLD_BENCHES.length, 3);
  const circles = thresholdBenchObstacleCircles();
  for (const c of circles) {
    const r = Math.hypot(c.x - OCULUS.cx, c.z - OCULUS.cz);
    assert.ok(r - c.r >= 10.5 && r + c.r <= 19.6, `circle at r ${r.toFixed(2)} +- ${c.r}`);
  }
  let probes = 0;
  for (const b of THRESHOLD_BENCHES) {
    for (const rr of [b.r - b.depth / 2, b.r + b.depth / 2]) {
      for (let s = -b.arcLength / 2; s <= b.arcLength / 2 + 1e-9; s += 0.1) {
        const ang = b.bearing + s / b.r; // bearing from south, toward +x
        const x = OCULUS.cx + rr * Math.sin(ang), z = OCULUS.cz - rr * Math.cos(ang);
        assert.ok(circles.some((c) => Math.hypot(c.x - x, c.z - z) <= c.r), `bench point (${x.toFixed(2)}, ${z.toFixed(2)}) uncovered`);
        probes++;
      }
    }
  }
  assert.ok(probes > 100, `probes ${probes}`);
});

console.log(`\n${passed} threshold layout tests passed`);
