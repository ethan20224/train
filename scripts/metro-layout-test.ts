// Geometry invariants of the Meridian Deep layout (spec §2). Run: npm run metro-layout-test
import assert from 'node:assert/strict';
import {
  CAVERN, DISC, DROPLETS, ESCALATOR, ESCALATOR_VIS, FLIGHTS, FUNICULAR, FUNICULAR_DRUM, FUNICULAR_RAIL_LEN, FUNICULAR_TRACK, FUNICULAR_TRAVEL, HALCYON, LANDINGS, LIFTS, MAP_WALL, MERIDIAN, METRO_TRAIN, OCULUS, PORTAL, PORTALS, PSD, SHELL, SKY,
  BRIDGE_BELLY, BRIDGE_GUARD, ESCALATOR_BANDS, FOREST, GATE_ARC, MEGA_LIFT, THRESHOLD, TRACK_DETAIL, bellyRibDrop, bellySkinY, bridgeSlotCentres, THROAT, VESPER, escalatorUnits, fareLines, funicularPose, funicularRail, voidRadiusAt,
} from '../src/layoutMetro';
import { planForest } from '../src/metro/forestLayout';
import { LIFT_DETAIL } from '../src/world/metro/megaLift';
import { solidSpans } from '../src/world/metro/trackside';
import { TRACKS as METRO_TRACKS, trackPoint } from '../src/metro/tracks';
import { buildTeardropGeometry, computeDropletAnchors } from '../src/world/metro/droplets';
import { GATES, KIOSK } from '../src/layout';

let passed = 0;
const test = (name: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${name}`); };
const TAN30 = Math.tan(Math.PI / 6);
const flight = (id: string) => { const f = FLIGHTS.find((x) => x.id === id); assert.ok(f, id); return f!; };
/** Step height of flight f at axis coordinate c. */
const yAt = (id: string, c: number): number => { const f = flight(id); const t = (c - f.from) / (f.to - f.from); return f.yFrom + (f.yTo - f.yFrom) * t; };
const perpToHalcyon = (x: number, z: number): number => {
  const [cx, cz] = HALCYON.centre; const [ux, uz] = HALCYON.dir;
  return Math.abs(-(x - cx) * uz + (z - cz) * ux);
};
const MEDALLION_EDGE_Z = KIOSK.center[1] + 9.46; // MEDALLION_R in src/world/concourse/floor.ts

test('Threshold fare lines: arc ends sit on the dividers at x = +-gateX and every arc and lobby cabinet lies inside the drum', () => {
  assert.ok(Math.abs(OCULUS.cx + GATE_ARC.r * Math.sin(GATE_ARC.halfAngle) - THRESHOLD.gateX) < 1e-9, 'arc end at x = gateX');
  for (const l of fareLines().filter((f) => f.id !== 'funicular')) for (const c of l.cabinets) assert.ok(Math.hypot(c.x - OCULUS.cx, c.z - OCULUS.cz) < THRESHOLD.rOuter - 0.8, `${l.id}/${c.index} inside the drum`);
});

test('every flight is a 30° incline', () => {
  for (const f of FLIGHTS) assert.ok(Math.abs(Math.abs(f.yTo - f.yFrom) / Math.abs(f.to - f.from) - TAN30) < 1e-6, f.id);
});

test('flights chain through their landings (spec §2.3)', () => {
  const inZ = (z: number, r: { zMin: number; zMax: number }) => z >= r.zMin - 0.05 && z <= r.zMax + 0.05;
  assert.ok(inZ(flight('F1').to, LANDINGS.L1) && inZ(flight('F2').from, LANDINGS.L1), 'L1');
  assert.ok(inZ(flight('F2').to, LANDINGS.L2) && inZ(flight('F3').from, LANDINGS.L2), 'L2');
  assert.ok(inZ(flight('F3').to, LANDINGS.thresholdBridge) && inZ(flight('F4').from, LANDINGS.thresholdBridge), 'threshold');
  const isl = MERIDIAN.island;
  assert.ok(flight('F4').to > isl.zMin + 2 && flight('F5').from < isl.zMax - 2, 'F4 lands / F5 departs on the Meridian island');
  assert.ok(inZ(flight('F5').to, VESPER.floor), 'F5 lands on the Crossing floor');
  assert.ok(flight('F6').from >= VESPER.floor.xMin + 2, 'F6 starts on the Crossing floor');
  assert.ok(perpToHalcyon(flight('F6').to, 67.8) <= HALCYON.halfWidth - 1, 'F6 lands on the Halcyon island');
  assert.equal(flight('F1').yFrom, 0); assert.equal(flight('F5').yTo, VESPER.topY); assert.equal(flight('F6').yTo, HALCYON.topY);
});

test('22 escalator units with unique ids; inner unit of each z band runs down', () => {
  const u = escalatorUnits();
  assert.equal(u.length, 22);
  assert.equal(new Set(u.map((x) => x.id)).size, 22);
  for (const x of u.filter((q) => q.axis === 'z')) {
    const twin = u.find((q) => q.flight === x.flight && q !== x && Math.sign(q.across) === Math.sign(x.across))!;
    assert.equal(x.dir === 'down', Math.abs(x.across) < Math.abs(twin.across), `${x.id} direction`);
  }
  for (const x of u) {
    const travel = Math.sign(x.to - x.from);
    assert.equal(x.sign, x.dir === 'down' ? travel : -travel, `${x.id} sign`);
  }
});

test('disc column clears every z-axis flight band by >= 0.7 m', () => {
  for (const f of FLIGHTS.filter((q) => q.axis === 'z')) for (const [a, b] of f.bands) {
    assert.ok(Math.min(Math.abs(a), Math.abs(b)) - DISC.r >= 0.7 - 1e-9, `${f.id} band ${a}..${b}`);
  }
});

test('F4 and F5 bands sit >= 0.85 m inside the Meridian screen-door line', () => {
  const doorLine = MERIDIAN.island.xMax - PSD.inset;
  for (const id of ['F4', 'F5']) for (const [a, b] of flight(id).bands) {
    assert.ok(doorLine - Math.max(Math.abs(a), Math.abs(b)) >= 0.85 - 1e-9, `${id}`);
  }
});

test('F5 clears the Vesper north train roof by >= 3.5 m', () => {
  const roof = VESPER.railY + METRO_TRAIN.height;
  assert.ok(yAt('F5', VESPER.trackZ[1]) - roof >= 3.5, `F5 at the north track: ${yAt('F5', VESPER.trackZ[1])}`);
});

test('F6 passes clear over the Halcyon screen doors and the near-track trains', () => {
  const f = flight('F6'), [z0, z1] = f.bands[0]!, w = ESCALATOR.unitWidth / 2, half = ESCALATOR_VIS.trussHalfWidth;
  const under = (x: number): number => yAt('F6', Math.min(f.to, Math.max(f.from, x))) - ESCALATOR_VIS.trussDepth / Math.cos((ESCALATOR.angleDeg * Math.PI) / 180);
  const lowest = (t0: number, t1: number): number => {
    let y = Infinity;
    for (let t = t0; t <= t1 + 1e-9; t += 0.05) for (const z of [z0 + w - half, z1 - w + half]) y = Math.min(y, under(z - HALCYON.centre[1] + HALCYON.centre[0] - t * Math.SQRT2));
    return y;
  };
  const line = HALCYON.halfWidth - PSD.inset, tr = HALCYON.trackOffset;
  assert.ok(lowest(line - 0.07, line + 0.07) >= HALCYON.topY + PSD.height + 0.08, `door header: ${(lowest(line - 0.07, line + 0.07) - HALCYON.topY - PSD.height).toFixed(2)} m clear`);
  assert.ok(lowest(tr - METRO_TRAIN.width / 2, tr + METRO_TRAIN.width / 2) >= HALCYON.railY + METRO_TRAIN.height + 0.15, `train roof: ${(lowest(tr - METRO_TRAIN.width / 2, tr + METRO_TRAIN.width / 2) - HALCYON.railY - METRO_TRAIN.height).toFixed(2)} m clear`);
});

test('F4 passes through the sky inside the hole', () => {
  const f = flight('F4');
  const z = f.from + ((SKY.y - f.yFrom) / (f.yTo - f.yFrom)) * (f.to - f.from);
  for (const [a, b] of f.bands) {
    const x = Math.max(Math.abs(a), Math.abs(b));
    assert.ok(Math.hypot(x, z - OCULUS.cz) <= SKY.holeR - 1, `F4 band edge at sky: r=${Math.hypot(x, z - OCULUS.cz)}`);
  }
});

test('hall: oculus fits between the kiosk medallion and the gate approach; throats clear the curb', () => {
  assert.ok(OCULUS.cz - OCULUS.curbOuterR >= MEDALLION_EDGE_Z + 4, 'south of oculus');
  assert.ok(OCULUS.cz + OCULUS.curbOuterR <= GATES.approachZMin - 4, 'north of oculus');
  assert.ok(THROAT.zMin >= MEDALLION_EDGE_Z + 2, 'throat south of medallion');
  for (const [a, b] of THROAT.bands) {
    const x = Math.min(Math.abs(a), Math.abs(b));
    assert.ok(Math.hypot(x, THROAT.zMax - OCULUS.cz) >= OCULUS.curbOuterR, 'throat corner outside the curb');
  }
});

test('F1 rider head clears the slab edge by >= 0.5 m; F1 is inside the bell beyond the dome slot', () => {
  assert.ok(OCULUS.slabUnderY - (yAt('F1', THROAT.zMax) + 1.8) >= 0.5, 'head clearance at the throat end');
  for (let z = THROAT.domeSlotEndZ; z <= flight('F1').to; z += 0.25) {
    const y = yAt('F1', z);
    for (const [a, b] of flight('F1').bands) {
      const x = Math.max(Math.abs(a), Math.abs(b));
      assert.ok(Math.hypot(x, z - OCULUS.cz) <= voidRadiusAt(y) - 0.3, `F1 outside bell at z=${z}`);
    }
  }
});

test('landing bridges never cross the disc column', () => {
  for (const L of [LANDINGS.L1, LANDINGS.L2, LANDINGS.thresholdBridge]) {
    assert.ok(L.zMin >= OCULUS.cz + DISC.r + 0.5 || L.zMax <= OCULUS.cz - DISC.r - 0.5, `${L.zMin}..${L.zMax}`);
  }
});

test('capsule lifts: on the Threshold annulus, outside the sky hole, on the Crossing floor and the Halcyon island', () => {
  for (const [x, z] of LIFTS.positions) {
    const r = Math.hypot(x, z - OCULUS.cz);
    assert.ok(r - LIFTS.tubeR >= THRESHOLD.rInner && r + LIFTS.tubeR <= THRESHOLD.rOuter, `annulus r=${r}`);
    assert.ok(r - LIFTS.tubeR >= SKY.holeR, 'outside hole');
    assert.ok(z - LIFTS.tubeR >= VESPER.floor.zMin && z + LIFTS.tubeR <= VESPER.floor.zMax, 'on the floor');
    assert.ok(perpToHalcyon(x, z) + LIFTS.tubeR <= HALCYON.halfWidth, 'on the Halcyon island');
  }
});

test('funicular: curved track, flush stops, drum and girders clear deck, portal, sky slot, pit and guard', () => {
  const [tx, ty] = FUNICULAR.top, [bx, by] = FUNICULAR.bottom;
  const R = FUNICULAR_DRUM.tyreR, half = FUNICULAR.cabinLength / 2;
  assert.equal(ty, THRESHOLD.y, 'top stop flush at -30');
  assert.equal(by, VESPER.topY, 'bottom stop flush at -70');
  assert.ok(Math.hypot(half, FUNICULAR.floorBelow) <= FUNICULAR_DRUM.skinR, 'the floor fits inside the barrel');
  assert.ok(Math.hypot(2 * FUNICULAR_DRUM.doorHalf, FUNICULAR.floorBelow) <= FUNICULAR_DRUM.skinR, 'an open door leaf stays inside the round end face');
  const slopeDeg = (FUNICULAR.slopeRad * 180) / Math.PI;
  assert.ok(slopeDeg > 54 && slopeDeg < 58, `main incline ~56 deg (got ${slopeDeg.toFixed(2)})`);
  assert.ok(FUNICULAR.pit.xMax < VESPER.floor.xMax - 0.5, 'bottom pit strictly inside continuous east balustrade');
  assert.ok(tx - FUNICULAR.cabinWidth / 2 >= MERIDIAN.trackX[1] + METRO_TRAIN.width / 2 + 1, 'clear of Meridian east train');
  assert.ok(FUNICULAR.trackHalfWidth <= FUNICULAR.pit.zMax - FUNICULAR.z - 0.1, 'carriage passes between the platform edges');
  assert.ok(FUNICULAR.trackHalfWidth <= FUNICULAR.skySlot.halfZ - 0.2, 'carriage passes the sky slot');

  const top = funicularPose(0), bot = funicularPose(FUNICULAR_TRAVEL);
  assert.ok(Math.abs(top.x - half - tx) < 1e-9 && Math.abs(top.y - FUNICULAR.floorBelow - ty) < 1e-9, 'docks exactly at the top');
  assert.ok(Math.abs(bot.x - half - bx) < 1e-9 && Math.abs(bot.y - FUNICULAR.floorBelow - by) < 1e-9, 'docks exactly at the bottom');
  assert.ok(top.x - R >= FUNICULAR.topStation.bayXMin + 0.15 && FUNICULAR.topStation.bayXMin > THRESHOLD.rOuter, 'docked drum stands clear of the portal screen');
  assert.ok(top.x + R <= FUNICULAR.topStation.xMax, 'docked drum inside the bay');
  assert.ok(top.y + R <= THRESHOLD.y + FUNICULAR.topStation.portalHeight - 0.5, 'drum crown below the portal soffit');
  assert.ok(bot.x + R <= FUNICULAR.bottomEndScreenX - 0.15 && FUNICULAR.bottomEndScreenX <= VESPER.floor.xMax - 0.4, 'docked drum clears the end screen, screen inside the balustrade');

  const slot = FUNICULAR.skySlot, pit = FUNICULAR.pit;
  let prev = top, pitchMin = Infinity, pitchMax = -Infinity;
  for (let i = 0; i <= 600; i++) {
    const p = funicularPose((FUNICULAR_TRAVEL * i) / 600);
    if (i > 0) assert.ok(p.x > prev.x && p.y < prev.y, `always east and down at ${i}`);
    prev = p; pitchMin = Math.min(pitchMin, p.pitch); pitchMax = Math.max(pitchMax, p.pitch);
    assert.ok(p.x - R > THRESHOLD.rOuter + 0.05, 'drum never enters the drum wall');
    const chord = (y0: number, y1: number): number => { const h = p.y > y1 ? p.y - y1 : p.y < y0 ? y0 - p.y : 0; return h >= R ? -1 : Math.sqrt(R * R - h * h); };
    const cs = chord(SKY.y - SKY.slotRimDepth, SKY.y);
    if (cs > 0) assert.ok(p.x - cs >= slot.xMin + 0.4 && p.x + cs <= slot.xMax - 0.1, `drum in the sky slot at ${p.x.toFixed(2)} +- ${cs.toFixed(2)}`);
    const cf = chord(-80, VESPER.topY);
    if (cf > 0) assert.ok(p.x - cf >= pit.xMin + 0.4 && p.x + cf <= pit.xMax - 0.1, `drum in the pit at ${p.x.toFixed(2)}`);
  }
  assert.ok(pitchMax - pitchMin > (35 * Math.PI) / 180, `the carriage visibly turns round the drum (${(((pitchMax - pitchMin) * 180) / Math.PI).toFixed(1)} deg)`);
  // Track structure through the sky plane, the Crossing floor and over the fenced headroom zone
  const T = FUNICULAR_TRACK;
  assert.ok(funicularRail(-T.topOverrun).x > THRESHOLD.rOuter + 0.05, 'track starts outside the Threshold deck');
  for (let s = -T.topOverrun; s <= FUNICULAR_RAIL_LEN + T.bottomOverrun; s += 0.02) {
    const p = funicularRail(s), ux = p.x - T.depth * Math.sin(p.th), uy = p.y - T.depth * Math.cos(p.th);
    if (uy <= SKY.y && p.y >= SKY.y - SKY.slotRimDepth) assert.ok(ux >= slot.xMin + 0.2 && p.x <= slot.xMax - 0.2, `girder in the sky slot at ${ux.toFixed(2)}`);
    if (uy <= VESPER.topY && uy > pit.floorY) assert.ok(ux >= pit.xMin + 0.15 && p.x <= pit.xMax - 0.3, `girder in the pit at ${ux.toFixed(2)}`);
    if (uy < VESPER.topY + 2.3) assert.ok(ux >= FUNICULAR.underTrackGuardXMin, `low headroom fenced at ${ux.toFixed(2)}`);
    assert.ok(uy >= pit.floorY + 0.3, 'girders clear the pit floor');
  }
});

test('levels stack without collisions', () => {
  assert.ok(MERIDIAN.topY - 1.5 >= VESPER.railY + METRO_TRAIN.height + 10, 'bridge deck over Vesper trains');
  assert.ok(HALCYON.railY + METRO_TRAIN.height + 1.5 <= VESPER.railY - 1.4, 'Halcyon trains under the Vesper trench');
  assert.ok(MERIDIAN.island.xMax - PSD.inset + METRO_TRAIN.width / 2 <= MERIDIAN.trackX[1] + 0.1, 'Meridian track offset');
  assert.ok(CAVERN.nave.xMax >= MERIDIAN.trackX[1] + METRO_TRAIN.width / 2 + 2, 'nave wide enough');
});

test('monolith shell courses and portal bores fit cleanly', () => {
  const plinthTop = CAVERN.baseFloorY + SHELL.plinthH;
  const revealBot = SKY.y - SHELL.reveal;
  assert.equal(SHELL.courses, 26);
  assert.ok(Math.abs(SHELL.courses * SHELL.courseH - (revealBot - plinthTop)) < 1e-9, 'courses span plinth to reveal');
  assert.equal(SHELL.stripH, 0, 'base-floor stainless strips are flush');
  const meridianTop = MERIDIAN.railY - PORTAL.bedBelowRail + PORTAL.h;
  assert.ok(MAP_WALL.yMin - meridianTop >= 1.0, 'Meridian south bores clear map wall');
  const vesperBot = VESPER.railY - PORTAL.bedBelowRail;
  assert.ok(vesperBot >= plinthTop + 0.2, 'Vesper bores sit above plinth top');
  assert.ok(VESPER.trackZ[0] - PORTAL.w / 2 >= CAVERN.transept.zMin + 4, 'Vesper south bore inside transept');
  assert.ok(VESPER.trackZ[1] + PORTAL.w / 2 <= CAVERN.transept.zMax - 4, 'Vesper north bore inside transept');
});

test('twelve PORTALS entries align with all 6 metro tracks (portalIn and portalOut)', () => {
  assert.equal(PORTALS.length, 12);
  for (const tr of METRO_TRACKS) {
    for (const role of ['in', 'out'] as const) {
      const p = PORTALS.find((b) => b.line === tr.line && b.track === tr.track && b.role === role);
      assert.ok(p, `missing portal ${tr.line} T${tr.track} ${role}`);
      const s = role === 'in' ? -tr.portalIn : tr.portalOut;
      const [tx, ty, tz] = trackPoint(tr, s);
      assert.ok(Math.hypot(p!.centre[0] - tx, p!.centre[2] - tz) < 1e-6, `${tr.line} T${tr.track} ${role} xz`);
      assert.ok(Math.abs(p!.bedY - (ty - PORTAL.bedBelowRail)) < 1e-6, `${tr.line} T${tr.track} ${role} bedY`);
      const sgn = role === 'in' ? 1 : -1;
      assert.ok(Math.hypot(p!.facing[0] - tr.dir[0] * sgn, p!.facing[1] - tr.dir[1] * sgn) < 1e-6, `${tr.line} T${tr.track} ${role} facing`);
    }
  }
});

test('kinetic droplets (Ruling 35): r in [21, 38], >= 2 m clear of walls/lifts, excludes bridge & funicular, <= 2400 & <= 200 tris', () => {
  assert.equal(DROPLETS.rInner, 21);
  assert.equal(DROPLETS.rOuter, 38);
  const pts = computeDropletAnchors();
  assert.ok(pts.length >= 1200 && pts.length <= DROPLETS.count, `droplet count ${pts.length}`);
  for (const [x, z] of pts) {
    const r = Math.hypot(x - OCULUS.cx, z - OCULUS.cz);
    assert.ok(r >= DROPLETS.rInner - 1e-9 && r <= DROPLETS.rOuter + 1e-9, `r=${r}`);
    assert.ok(Math.abs(x) >= DROPLETS.bridgeExclusionHalfX - 1e-9, `bridge excl x=${x}`);
    const inTr = x >= CAVERN.transept.xMin + 2 && x <= CAVERN.transept.xMax - 2 && z >= CAVERN.transept.zMin + 2 && z <= CAVERN.transept.zMax - 2;
    const inNv = x >= CAVERN.nave.xMin + 2 && x <= CAVERN.nave.xMax - 2 && z >= CAVERN.nave.zMin + 2 && z <= CAVERN.nave.zMax - 2;
    assert.ok(inTr || inNv, `wall clear (${x},${z})`);
    for (const [lx, lz] of LIFTS.positions) assert.ok(Math.hypot(x - lx, z - lz) >= LIFTS.tubeR + 2 - 1e-9, `lift clear (${x},${z})`);
    if (x > 16) assert.ok(Math.abs(z - FUNICULAR.z) >= 3 - 1e-9, `funicular excl (${x},${z})`);
  }
  const geo = buildTeardropGeometry();
  const tris = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  assert.ok(tris <= 200 && tris >= 60, `teardrop tris=${tris}`);
  geo.dispose();
  console.log(`     droplets: ${pts.length} instances, ${tris} tris/droplet`);
});

test('Meridian belly: clears every crown, keeps the F5 headroom, wraps masts and guide slots, and hides under the deck', () => {
  const B = BRIDGE_BELLY, crowns = planForest().trees.filter((t) => Math.abs(t.crownX) - t.crownRH < FOREST.bridgeHalfX && t.crownZ > CAVERN.nave.zMin && t.crownZ < CAVERN.nave.zMax);
  const crownTop = Math.max(...crowns.map((t) => t.crownY + t.crownRV));
  for (let x = -B.edgeX; x <= B.edgeX; x += 0.1) {
    const low = bellySkinY(x) - bellyRibDrop(x, true) - 0.02;
    assert.ok(low >= B.yLowest && low >= crownTop + 0.5, `rib at x ${x.toFixed(1)}: ${low.toFixed(2)} over crowns at ${crownTop.toFixed(2)}`);
    assert.ok(bellySkinY(x) <= -47.75, 'the skin stays under the track bed');
  }
  assert.ok(B.ring.yBottom >= B.yLowest && B.ring.yBottom < bellySkinY(0), 'ring beam stands proud of the skin');
  assert.ok(B.ring.rOuter > LIFT_DETAIL.hole.r1 + 0.3 && B.ring.rOuter > MEGA_LIFT.r, 'ring beam carries the mast openings');
  const [a, b] = ESCALATOR_BANDS.inner[1]!, [rx, rz] = [B.f5Recess.x, B.f5Recess.z];
  assert.ok(rx[0] <= a - 0.25 && rx[1] >= b + 0.25 && rz[1] >= MERIDIAN.f5OpeningZ[1], 'recess is wider than the F5 band');
  const lowest = Math.min(...[rx[0], rx[1]].map((x) => bellySkinY(x) - bellyRibDrop(x, true)));
  assert.ok(lowest - yAt('F5', rz[0]) >= 2.3, `headroom on F5 where the vault begins: ${(lowest - yAt('F5', rz[0])).toFixed(2)}`);
});

test('Meridian slots: one per bay, clear of plinths, ribs, balises and each other; guards stay about 1.1 m', () => {
  const S = BRIDGE_BELLY.slot, c = bridgeSlotCentres();
  assert.ok(c.length >= 34, `${c.length} slots per track`);
  assert.ok(c.every((s, i) => Math.abs(s + c[c.length - 1 - i]!) < 1e-9), 'symmetric: both tracks share one list');
  assert.ok(S.halfWidth < TRACK_DETAIL.halfGauge - 0.27 - 0.05, 'between the plinths');
  for (const s of c) {
    const toRib = Math.abs(((s / BRIDGE_BELLY.ribPitch) % 1 + 1) % 1 - 0.5) * BRIDGE_BELLY.ribPitch;
    assert.ok(toRib < 1e-6 && BRIDGE_BELLY.ribPitch / 2 - S.halfLength >= 0.3, 'mid-bay');
    for (const m of [38.5, 51, 52.2]) assert.ok(Math.abs(Math.abs(s) - m) >= S.halfLength + 0.3, `slot at ${s} meets the balise at ${m}`);
  }
  assert.deepEqual(solidSpans(0, 10, [[2, 3], [5, 6]]), [[0, 2], [3, 5], [6, 10]]);
  assert.deepEqual(solidSpans(2.5, 5.5, [[2, 3], [5, 6]]), [[3, 5]]);
  assert.deepEqual(solidSpans(0, 1), [[0, 1]]);
  assert.ok(BRIDGE_GUARD.railTop >= 1.05 && BRIDGE_GUARD.railTop <= 1.15);
});

console.log(`\n${passed} metro layout checks passed`);
