// Living Cavern shell invariants (src/metro/cavernShell.ts). Run: node_modules/.bin/tsx scripts/cavern-shell-test.ts
import assert from 'node:assert/strict';
import {
  CANOPY_WALK, CAVERN, CAVERN_SHELL, DROPLETS, FUNICULAR, MAP_WALL, MERIDIAN, METRO_TRAIN, PORTAL, PORTALS, PSD, SHELTER, SKY, VESPER, funicularCrownAt,
} from '../src/layoutMetro';
import {
  ARMS, LEAVES, LEDGES, OPENINGS, ROWS, STATIONS, W, WALLS, beds, cutOutline, insetAt, ledgeBeds, rockColumn, ROCK_STEPS, rowsOf, sectionAt, shellClearance, shellPoint, skinInset, greenAt, greenOnWall,
} from '../src/metro/cavernShell';
import { EAST_PATCH, WEST_PATCH, eastRelief, rootCurves, westRelief, type WallPatch } from '../src/metro/cavernRelief';
import { walkSamples } from '../src/metro/walks';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
/** Least clearance to the skin and the crescent ledges over a set of points. */
const least = (pts: Iterable<readonly [number, number, number]>): number => { let m = Infinity; for (const p of pts) m = Math.min(m, shellClearance(...p)); return m; };
const ledgePoints = LEDGES.flatMap((l) => ledgeBeds(l).flatMap((b) => [-1.4, -0.7, 0].map((dy) => { const s = STATIONS[b.station]!.at(b.F + dy); return [s.x + s.nx * b.T, b.F + dy, s.z + s.nz * b.T] as const; })));

test('loft is complete and finite: same rows everywhere, foot under the floor, head above the sky plane, never behind the wall line', () => {
  assert.ok(STATIONS.length > 400 && STATIONS.length < 700);
  STATIONS.forEach((_, i) => {
    const r = rowsOf(i);
    assert.equal(r.length, ROWS);
    assert.ok(r[0]!.y < CAVERN.baseFloorY && r[ROWS - 1]!.y >= SKY.y);
    for (const q of r) assert.ok(Number.isFinite(q.i) && Number.isFinite(q.y) && q.i >= -1e-9 && q.i < 7, `station ${i}: inset ${q.i}`);
  });
});
test('seamless: neighbouring stations flow into each other (no step over 1.1 m along any row), the ring closes', () => {
  const n = STATIONS.length;
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const a = sectionAt(STATIONS[i]!.s), b = sectionAt(STATIONS[(i + 1) % n]!.s);
    for (let k = 0; k < 4; k++) { worst = Math.max(worst, Math.abs(a.F[k]! - b.F[k]!)); assert.ok(Math.abs(a.F[k]! - b.F[k]!) < 1.1, `fold ${k} at station ${i}`); }
    for (const j of [4, 40, ROWS - 9]) { const p = shellPoint(i, j), q = shellPoint((i + 1) % n, j); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 1.9, `gap at station ${i} row ${j}`); }
  }
  console.log(`     steepest fold ${worst.toFixed(2)} m per station`);
});
test('hidden leaves lie exactly in the wall plane, with a flat margin round them', () => {
  assert.equal(LEAVES.length, 9);
  for (const l of LEAVES) {
    for (let a = l.a0 - 1.2; a <= l.a1 + 1.2; a += 0.2) for (let y = l.y0 - 0.2; y <= l.y1 + 0.2; y += 0.1) assert.ok(insetAt(l.wall, a, y) < 1e-3, `${l.id}: skin is ${insetAt(l.wall, a, y)} m proud at ${a}, ${y}`);
    STATIONS.forEach((st, i) => { if (st.wall !== l.wall) return; for (let j = 0; j < ROWS; j++) { const p = shellPoint(i, j); if (p.a > l.a0 - 0.9 && p.a < l.a1 + 0.9 && p.y > l.y0 && p.y < l.y1) assert.ok(Math.abs(p.z - l.z) < 1e-6, l.id); } });
  }
  const door = LEAVES.find((l) => l.id === 'door')!;
  assert.equal(door.x0, SHELTER.hidden.door.xMin); assert.equal(door.x1, SHELTER.hidden.door.xMax);
});
test('command gallery: from an eye at the slot every sight line down the nave clears the shell', () => {
  const eye = SHELTER.gallery.y + 1.7, visor = LEAVES.find((l) => l.id === 'visor')!;
  for (let x = -8.5; x <= 8.5; x += 1) for (const [ty, tz] of [[-50, 74], [-46, 100], [-46, 118], [-37.5, 20]] as const) {
    const z0 = SHELTER.gallery.zMin + 0.6;
    for (let t = 0; t < 1; t += 0.004) {
      const z = z0 + (tz - z0) * t, y = eye + (ty - eye) * t;
      if (z > CAVERN.nave.zMax - 0.01 || z < 21) continue;
      if (z > CAVERN.nave.zMax - 6) { const y0 = eye + (ty - eye) * ((CAVERN.nave.zMax - z0) / (tz - z0)); if (y0 < visor.y0 + 0.03) break; assert.ok(CAVERN.nave.zMax - z >= insetAt(W.north, 20 - x, y) - 1e-6, `blocked at z ${z.toFixed(1)}, y ${y.toFixed(1)}`); }
    }
  }
});
test('tunnel mouths: eight soft lips, holes clear of the 5.0 x 5.5 m train opening, no fold crosses a lip', () => {
  const mouths = OPENINGS.filter((o) => o.kind === 'mouth');
  assert.equal(mouths.length, 8);
  for (const o of mouths) {
    const p = PORTALS[o.bore]!, w = WALLS[o.wall]!, at = (p.centre[0] - w.a[0]) * w.t[0] + (p.centre[2] - w.a[1]) * w.t[1];
    const xs = o.rim.map((q) => q[0]);
    assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - at) < 1e-6 && Math.abs(Math.max(...xs) - Math.min(...xs) - PORTAL.w) < 1e-6, o.id);
    assert.ok(Math.abs(Math.max(...o.rim.map((q) => q[1])) - (p.bedY + PORTAL.h)) < 1e-6);
    // train envelope inside the arch
    for (const [dx, dy] of [[METRO_TRAIN.width / 2, PORTAL.bedBelowRail + METRO_TRAIN.height], [METRO_TRAIN.width / 2, 0.7]] as const) {
      const spring = PORTAL.h / 2, r = dy <= spring ? dx / (PORTAL.w / 2) : Math.hypot(dx / (PORTAL.w / 2), (dy - spring) / (PORTAL.h - spring));
      assert.ok(r < 0.95, `${o.id}: the arch cuts the train at ${dx}, ${dy}`);
    }
    for (const [a, y] of cutOutline(o)) {
      if (y < CAVERN.baseFloorY) continue;
      const i = insetAt(o.wall, a, y);
      assert.ok(i > 0.15 && i < 1.6, `${o.id}: lip meets the skin at ${i.toFixed(2)} m`);
      const st = STATIONS.reduce((b, q, k) => (q.wall === o.wall && Math.abs(q.at(y).a - a) < Math.abs((STATIONS[b]!.wall === o.wall ? STATIONS[b]!.at(y).a : 1e9) - a) ? k : b), 0);
      const F = sectionAt(STATIONS[st]!.s);
      F.F.forEach((f, k) => { if (Math.abs(F.m[k]!) > 0.3) assert.ok(y < f - 0.25 || y > f + F.g[k]! + 0.3, `${o.id}: fold ${k} (${f.toFixed(1)}) runs into the lip at ${y.toFixed(1)}`); });
    }
  }
});
test('live map: the opening shows every station and covers the steel frame', () => {
  const o = OPENINGS.find((q) => q.kind === 'map')!, m = CAVERN_SHELL.map;
  assert.ok(m.halfW > 17.4 + 1.2 && m.y0 > MAP_WALL.yMin + 0.2 && m.y1 < MAP_WALL.yMax - 0.2);
  for (const [a, y] of cutOutline(o)) assert.ok(insetAt(o.wall, a, y) > 0.1, 'the skin stands in front of the frame');
});
test('trains, tracks and screens: the shell stays off every train path and the Vesper screens', () => {
  const vesper = VESPER.trackZ.flatMap((z) => { const out: Array<[number, number, number]> = []; for (let x = -57; x <= 57; x += 1) for (const s of [-1, 1]) for (const y of [-71.6, -69, -66.9]) out.push([x, y, z + s * PSD.trackToDoorLine]); return out; });
  assert.ok(least(vesper) > 0.5, `Vesper ${least(vesper).toFixed(2)}`);
  const meridian = MERIDIAN.trackX.flatMap((x) => { const out: Array<[number, number, number]> = []; for (let z = 22; z <= 126; z += 1) for (const s of [-1, 1]) for (const y of [-47.5, -45, -43]) out.push([x + s * PSD.trackToDoorLine, y, z]); return out; });
  assert.ok(least(meridian) > 0.4, `Meridian ${least(meridian).toFixed(2)}`);
});
test('walks: the boardwalks, the canopy walk and its rods keep clear of the skin and the ledges', () => {
  const ws = walkSamples();
  const ground = ws.ground.flatMap((q) => [-71.9, -70.8, -69.6].map((y) => [q.x, y, q.z] as const));
  const g = least(ground);
  assert.ok(g > 1.25, `boardwalk centre line to the shell ${g.toFixed(2)} m`);
  const air = ws.air.flatMap((q) => [q.y, q.y + 1.2, q.y + 2.2].map((y) => [q.x, y, q.z] as const)), c = least(air);
  assert.ok(c > CANOPY_WALK.halfWidth + 0.5, `canopy walk centre line to the shell ${c.toFixed(2)} m`);
  const rods = [[13.1, 25.8], [16.1, 25.8], [15.7, 40], [13.5, 55], [17.4, 55.6], [17.4, 59.8]].flatMap(([x, z]) => [-42, -38, -34, -33.2].map((y) => [x!, y, z!] as const));
  assert.ok(least(rods) > 0.15, `rods ${least(rods).toFixed(2)}`);
  for (const [x, y, z] of ledgePoints) {
    for (const q of ws.ground) if (y < -67.5) assert.ok(Math.hypot(q.x - x, q.z - z) > 1.3, `ledge over the boardwalk at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    for (const q of ws.air) if (y > q.y - 1 && y < q.y + 3) assert.ok(Math.hypot(q.x - x, q.z - z) > 1.4, `ledge at the canopy walk ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});
test('Crossing floor, funicular, sky slot and droplet ring stay clear', () => {
  const f = VESPER.floor, edge: Array<[number, number, number]> = [];
  for (let z = f.zMin; z <= f.zMax; z += 0.5) for (const y of [-70, -68.5, -67]) { edge.push([f.xMax, y, z]); if (Math.abs(z - CAVERN_SHELL.vortex.z) > 7) edge.push([f.xMin, y, z]); }
  assert.ok(least(edge) > 0.05, `floor edge ${least(edge).toFixed(2)}`);
  const cabin: Array<[number, number, number]> = [];
  for (let x = 30; x <= 57.4; x += 0.5) for (const dz of [-2, 0, 2]) cabin.push([x, funicularCrownAt(Math.min(x, 55)), FUNICULAR.z + dz]);
  assert.ok(least(cabin) > 0.4, `funicular ${least(cabin).toFixed(2)}`);
  assert.ok(CAVERN_SHELL.vortex.x + CAVERN_SHELL.vortex.poolR + CAVERN_SHELL.vortex.rimW < f.xMin, 'the pool never takes walkable floor');
  assert.ok(CAVERN_SHELL.vortex.waterY < VESPER.topY && DROPLETS.yTop < SKY.y);
});
test('apse stands in the rock between the two west tunnels', () => {
  const r = CAVERN_SHELL.apse.rFoot, clear = VESPER.trackZ[1] - PORTAL.w / 2 - (CAVERN_SHELL.vortex.z + r);
  assert.ok(clear > 1.5, `rock between apse and tunnel ${clear.toFixed(2)} m`);
  assert.ok(CAVERN_SHELL.apse.y[0] > PORTALS[4]!.bedY + PORTAL.h, 'the apse widens only above the tunnels');
});
test('garden: four terraces on every long nave wall, crescent ledges between them, all with room to plant', () => {
  for (const w of ARMS) for (const k of [0, 1, 2, 3]) {
    const b = beds(k).filter((q) => q.wall === w);
    assert.ok(b.length >= 18, `wall ${w} terrace ${k}: ${b.length} stations`);
    assert.ok(b.filter((q) => q.T - q.B > 1).length >= 12, `wall ${w} terrace ${k} is too shallow`);
  }
  for (const l of LEDGES) { const b = ledgeBeds(l); assert.ok(Math.max(...b.map((q) => q.T - q.B)) > 0.85); for (const q of b) assert.ok(skinInset(q.station, q.F + 0.6) < q.T + 0.2, 'a terrace belly closes the ledge'); }
});
test('natural rock: a few metres high round the walls, off the walks, the tracks and the floor edge, and below every hidden leaf', () => {
  const ws = walkSamples().ground, tops: number[] = [];
  let walk = Infinity;
  for (let k = 0; k < STATIONS.length * ROCK_STEPS; k++) {
    const col = rockColumn(k);
    tops.push(col[col.length - 1]!.y - CAVERN.baseFloorY);
    for (const p of col) {
      for (const q of ws) if (Math.abs(q.x - p.x) < 4 && Math.abs(q.z - p.z) < 4 && p.y < q.y + 2.2) walk = Math.min(walk, Math.hypot(q.x - p.x, q.z - p.z));
      if (Math.abs(p.x) > 55 && p.z > VESPER.floor.zMin && p.z < VESPER.floor.zMax && p.x < 0) assert.ok(p.x < VESPER.floor.xMin, `rock on the floor at ${p.x}`);
      if (p.x > 55 && p.z > VESPER.floor.zMin && p.z < VESPER.floor.zMax) assert.ok(p.x > VESPER.floor.xMax, `rock on the floor at ${p.x}`);
      for (const l of LEAVES) if (l.id !== 'visor' && p.wall === l.wall && p.a > l.a0 - 0.1 && p.a < l.a1 + 0.1) assert.ok(p.y < l.y0 + 0.02, `rock in front of ${l.id}`);
    }
  }
  assert.ok(walk > 1.05, `rock ${walk.toFixed(2)} m from a boardwalk's centre line`);
  tops.sort((a, b) => a - b);
  assert.ok(tops[tops.length >> 1]! > 3 && tops[tops.length - 1]! < 8.5, `heights ${tops[0]!.toFixed(1)}..${tops[tops.length - 1]!.toFixed(1)}`);
});
// ---- what breaks through the shell (src/metro/cavernRelief.ts)
const grid = (P: WallPatch, f: (u: number, y: number) => { inset: number; skin: number }): Array<{ x: number; y: number; z: number; u: number }> => {
  const out: Array<{ x: number; y: number; z: number; u: number }> = [];
  for (let u = 0; u <= P.uMax; u += 0.35) for (let y = CAVERN.baseFloorY; y < -34; y += 0.35) { const r = f(u, y); assert.ok(Number.isFinite(r.inset)); if (r.inset > r.skin + 0.02) out.push({ ...P.point(u, y, r.inset), u }); }
  return out;
};
const east = grid(EAST_PATCH, eastRelief), west = grid(WEST_PATCH, westRelief);
test('banyan and cliff: roots over most of the east wall, rock right round the apse, both off the hidden leaves', () => {
  const span = (list: typeof east, P: WallPatch): number => list.length / ((P.uMax / 0.35) * ((-34 - CAVERN.baseFloorY) / 0.35));
  assert.ok(rootCurves().length > 25 && Math.max(...rootCurves().flatMap((c) => c.r)) > 2.2, 'no giant roots');
  assert.ok(span(east, EAST_PATCH) > 0.4 && span(west, WEST_PATCH) > 0.7, `cover ${span(east, EAST_PATCH).toFixed(2)} ${span(west, WEST_PATCH).toFixed(2)}`);
  for (const l of LEAVES) if (l.id !== 'visor') for (const p of [...east, ...west]) if (Math.abs(p.z - l.z) < 4) assert.ok(p.x < l.x0 - 1 || p.x > l.x1 + 1, `${l.id} is grown over at x ${p.x.toFixed(1)}`);
});
test('banyan and cliff: clear of trains in the tunnel mouths, the floor edge, the funicular, the pool and every walk', () => {
  const ws = walkSamples(), V = CAVERN_SHELL.vortex, hw = METRO_TRAIN.width / 2;
  let walk = Infinity;
  for (const p of [...east, ...west]) {
    if (Math.abs(p.x) > 57 && p.y < VESPER.railY + METRO_TRAIN.height) for (const tz of VESPER.trackZ) assert.ok(Math.abs(p.z - tz) > hw + 0.3, `train at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
    if (p.z > VESPER.floor.zMin && p.z < VESPER.floor.zMax && p.y > VESPER.topY && p.y < VESPER.topY + 2.4) assert.ok(p.x > VESPER.floor.xMax || p.x < VESPER.floor.xMin, `over the floor at ${p.x.toFixed(2)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
    if (p.x > 30 && Math.abs(p.z - FUNICULAR.z) < FUNICULAR.trackHalfWidth + 1 && p.x < 57.4) assert.ok(p.y > funicularCrownAt(p.x) + 0.6, `funicular at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}`);
    if (p.x < CAVERN.transept.xMin && p.y > V.waterY + 1) assert.ok(Math.hypot(p.x - V.x, p.z - V.z) > 4.9, `in the fall at y ${p.y.toFixed(1)}`);
    for (const q of [...ws.ground, ...ws.air]) if (p.y > q.y && p.y < q.y + 2.2 && Math.abs(q.x - p.x) < 3 && Math.abs(q.z - p.z) < 3) walk = Math.min(walk, Math.hypot(q.x - p.x, q.z - p.z));
  }
  assert.ok(walk > 1.25, `a walk's centre line passes ${walk.toFixed(2)} m from rock or root`);
});
test('about three quarters of the shell is overgrown, never a light, a door or a tunnel mouth', () => {
  let n = 0, g = 0;
  for (let i = 0; i < STATIONS.length; i++) for (let y = -69; y < -35; y += 0.5) { n++; if (greenAt(i, y) > 0.5) g++; }
  assert.ok(g / n > 0.68 && g / n < 0.88, `green ${(g / n).toFixed(2)}`);
  for (const l of LEAVES) assert.ok(greenOnWall(l.wall, (l.a0 + l.a1) / 2, (l.y0 + l.y1) / 2) < 0.5, l.id);
});
console.log(`${passed} cavern shell checks passed | ${STATIONS.length} stations x ${ROWS} rows, ${LEDGES.length} ledges`);
