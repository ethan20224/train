// Node self-test for src/player/navigation.ts. Run: npm run nav-test  (tsx)
import { Vector3 } from 'three';
import assert from 'node:assert/strict';
import { heightAt, resolve, setRequireTicketOverride } from '../src/player/navigation';
import { COLONNADE, FOOTBRIDGE, GATES, ISLANDS, KIOSK, LOUNGE_ROOM, PLAYER, START_POSE, TRACKS, gateLaneCentersX } from '../src/layout';
import { tickets, type Ticket } from '../src/core/ticket';
import { ATRIUM_Z, BOARDING_POINTS } from '../src/world/shed/layoutData';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}
const near = (a: number, b: number, eps: number, msg: string) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

/** Walk like a player: small steps toward a target, through resolve(). Returns final position. */
function walk(from: Vector3, to: Vector3, step = 0.08): Vector3 {
  let p = from.clone();
  for (let i = 0; i < 20000; i++) {
    const d = new Vector3(to.x - p.x, 0, to.z - p.z);
    const len = d.length();
    if (len < 1e-3) break;
    const n = p.clone().addScaledVector(d, Math.min(step, len) / len);
    const r = resolve(p, n);
    if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break; // blocked
    p = r;
  }
  return p;
}
const v = (x: number, z: number, y?: number) => new Vector3(x, heightAt(x, z, y) ?? 0, z);
const TICKET: Ticket = { destination: 'HOLLOW BAY', platform: '4', track: 3, departs: '6:52', car: 2, seat: 11, serial: 'GM-004718' };
tickets.set(null);
setRequireTicketOverride(true); // gated behaviour under test; the shipped switch GATES.requireTicket may be off

test('start pose is walkable at y = 6', () => {
  const [x, y, z] = START_POSE.position;
  assert.equal(heightAt(x, z), y);
  assert.equal(heightAt(x, z), 6);
});

test('mid-stair height is ~3 (ramp 6 -> 0 over z 8..20)', () => {
  near(heightAt(0, 14)!, 3, 0.01, 'stair mid');
  near(heightAt(5, 8)!, 6, 0.01, 'stair top');
  near(heightAt(5, 20)!, 0, 0.01, 'stair foot');
});

const FW = ISLANDS.find((i) => i.id === 'FW')!;
const FE = ISLANDS.find((i) => i.id === 'FE')!;
const FW_IN = FW.xMax - PLAYER.platformEdgeInset; // -3.7: east walkable limit of FW
const FE_IN = FE.xMin + PLAYER.platformEdgeInset; // 3.7

test('cannot step from FW or FE onto the Flagship track F (even with a huge single move)', () => {
  const f = TRACKS.find((t) => t.id === 'F')!;
  assert.equal(f.centerX, 0);
  for (const z of [120, 200, 300, 450, 540]) {
    for (const x of [-3.09, -2, 0, 2, 3.09]) assert.equal(heightAt(x, z), null, `F track (${x}, ${z}) must not be walkable`);
  }
  for (const z of [150, 300, 500]) {
    const w = walk(v(FW.centerX, z), new Vector3(0, 0, z));
    assert.ok(w.x <= FW_IN + 1e-6, `FW -> F stopped at the edge, got x=${w.x} (z ${z})`);
    const e = walk(v(FE.centerX, z), new Vector3(0, 0, z));
    assert.ok(e.x >= FE_IN - 1e-6, `FE -> F stopped at the edge, got x=${e.x} (z ${z})`);
    const jump = resolve(v(FW.centerX, z), new Vector3(FE.centerX, 0, z)); // across the Flagship in one call
    assert.ok(jump.x <= FW_IN + 1e-6, `no tunnelling FW -> FE, got x=${jump.x}`);
    const jump2 = resolve(v(FE.centerX, z), new Vector3(-20, 0, z)); // FE straight to island A
    assert.ok(jump2.x >= FE_IN - 1e-6, `no tunnelling FE -> A, got x=${jump2.x}`);
  }
  // nor from the sister tracks' side: T2 / T5 gaps are not walkable either
  assert.equal(heightAt(-12.5, 200), null, 'T2');
  assert.equal(heightAt(12.5, 200), null, 'T5');
});

test('cannot pass through a column; slides around it', () => {
  const reach = COLONNADE.shaftDiameter / 2 + PLAYER.radius;
  const colZ = COLONNADE.zs[0]; // z = 20
  const colX = COLONNADE.xs[1]; // x = 23
  const p = walk(v(colX, colZ + 4), new Vector3(colX, 0, colZ - 4));
  const d = Math.hypot(p.x - colX, p.z - colZ);
  assert.ok(d >= reach - 1e-3, `column penetration: distance ${d} < ${reach}`);
  const big = resolve(v(colX, colZ + 4), new Vector3(colX, 0, colZ - 4)); // 8 m in one call
  assert.ok(Math.hypot(big.x - colX, big.z - colZ) >= reach - 1e-3, 'no tunnelling through column in one call');
  assert.ok(heightAt(KIOSK.center[0], KIOSK.center[1]) === null, 'kiosk centre blocked');
});

test('cannot step off the balcony edge outside the stair opening; can through it', () => {
  const blocked = walk(v(-20, 4), new Vector3(-20, 0, 12));
  assert.ok(blocked.z <= 8 - PLAYER.wallClearance + 1e-6 && blocked.y === 6, `balcony edge, got z=${blocked.z} y=${blocked.y}`);
  const blockedBig = resolve(v(-20, 7), new Vector3(-20, 0, 15));
  assert.ok(blockedBig.z <= 7.6 + 1e-6, 'no tunnelling off balcony in one call');
  const through = walk(v(0, 4), new Vector3(0, 0, 12));
  near(through.z, 12, 0.01, 'walked through stair opening');
  near(through.y, 4, 0.01, 'height at z=12 is 4');
});

/** Along FW / FE on the Flagship-side promenade, stepping round the boarding point at the Atrium portal (its rope rows
 * claim the door side there; the walkway passes west / east of the platform centre line). sx = -1 on FW, +1 on FE. */
const promenade = (sx: number, z0: number, z1: number): Array<[number, number]> => {
  const s = Math.sign(z1 - z0);
  const out: Array<[number, number]> = [[sx * 4.2, ATRIUM_Z - s * 12], [sx * 8.0, ATRIUM_Z - s * 6], [sx * 8.0, ATRIUM_Z + s * 6], [sx * 4.2, ATRIUM_Z + s * 12], [sx * 4.2, z1]];
  return out;
};

test('full route: balcony -> stair -> concourse -> centre arch -> cross platform -> FW z = 540 and back', () => {
  const waypoints: Array<[number, number]> = [
    [0, 3], [0, 22], [10, 40], [14, 70], [14, 86], [0, 90], [0, 96], [0, 101], [0, 104], [-5, 104], [-5, 112], [-4.2, 130], ...promenade(-1, 130, 540),
  ];
  tickets.set(TICKET); // the gate lanes are open only with a ticket (override forces the gated path)
  let p = v(...(waypoints[0] as [number, number]));
  for (const [x, z] of waypoints.slice(1)) {
    p = walk(p, new Vector3(x, 0, z));
    near(p.x, x, 0.15, `reached x of waypoint ${x},${z}`);
    near(p.z, z, 0.15, `reached z of waypoint ${x},${z}`);
  }
  near(p.y, 0, 1e-6, 'ends at platform level');
  const end = walk(p, new Vector3(-4.2, 0, 700));
  near(end.z, FW.zMax - PLAYER.platformEndInset, 1e-3, 'FW ends at z = 544.5');
  assert.ok(end.z < 545, 'cannot pass z 545');
  assert.equal(heightAt(-4.2, 545.2), null, 'beyond the FW end is not walkable');
  assert.equal(heightAt(4.2, 545.2), null, 'beyond the FE end is not walkable');
  let back = end;
  for (const [x, z] of promenade(-1, 540, 130)) back = walk(back, new Vector3(x, 0, z));
  near(back.z, 130, 0.02, 'walked back along FW');
  const cross = walk(walk(back, new Vector3(-5, 0, 104)), new Vector3(5, 0, 104));
  near(cross.x, 5, 0.02, 'cross platform joins FW to FE');
  let fe = walk(walk(cross, new Vector3(5, 0, 112)), new Vector3(4.2, 0, 130));
  for (const [x, z] of promenade(1, 130, 540)) fe = walk(fe, new Vector3(x, 0, z));
  near(fe.z, 540, 0.02, 'walked FE to z 540');
  near(walk(fe, new Vector3(4.2, 0, 700)).z, FE.zMax - PLAYER.platformEndInset, 1e-3, 'FE ends at z = 544.5');
  tickets.set(null);
});

test('boarding point: a >= 2.5 m walkway stays clear beside it; rope rows and lectern are solid; the runner leads to the portal', () => {
  for (const b of BOARDING_POINTS) {
    const isl = ISLANDS.find((i) => i.id === b.island)!;
    const d = b.dir; // toward the door
    // the walkway between the sister-side walkable limit and the stanchion heads
    const outer = d > 0 ? isl.xMin + PLAYER.platformEdgeInset : isl.xMax - PLAYER.platformEdgeInset;
    const head = Math.min(...b.postXs.map((x) => Math.abs(x - outer)));
    assert.ok(head - 0.17 >= 2.5, `${b.island}: walkway beside the boarding point is ${head - 0.17} m`);
    // walk straight past it along three lines across that walkway
    for (const f of [0.05, 0.5, 0.95]) {
      const x = outer + d * (PLAYER.radius + f * (head - 0.17 - 2 * PLAYER.radius));
      const p = walk(v(x, b.doorZ - 14), new Vector3(x, 0, b.doorZ + 14));
      near(p.z, b.doorZ + 14, 0.02, `${b.island}: walkway line x=${x.toFixed(2)} passes the boarding point`);
    }
    // the rope rows block the door-side promenade
    const prom = (d > 0 ? isl.xMax : isl.xMin) - d * 1.0;
    const blocked = walk(v(prom, b.doorZ - 8), new Vector3(prom, 0, b.doorZ + 8));
    assert.ok(blocked.z < b.doorZ - b.rowDz, `${b.island}: rope row holds at the promenade, reached z=${blocked.z}`);
    assert.equal(heightAt(b.lectern.x, b.lectern.z), null, `${b.island}: lectern is solid`);
    // walking the runner from the centre line reaches the portal barrier line
    const start = v(b.runnerX0 - d * 1.2, b.doorZ);
    const inRunner = walk(walk(start, new Vector3(b.runnerX0, 0, b.doorZ)), new Vector3(b.runnerX1 + d * 2, 0, b.doorZ));
    assert.ok(Math.abs(inRunner.x - b.runnerX1) < 0.7, `${b.island}: walked the runner to the portal, x=${inRunner.x}`);
  }
});

test('islands A / C still end at z = 379.5', () => {
  for (const x of [-20, 20]) near(walk(v(x + 2.4, 370), new Vector3(x + 2.4, 0, 500)).z, 379.5, 1e-3, `island at x ${x}`);
});

function fuzz(label: string, start: Vector3, n: number, seed0: number, holdTicket: boolean): Set<number> {
  tickets.set(holdTicket ? TICKET : null);
  let seed = seed0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let p = start.clone();
  const levels = new Set<number>();
  for (let i = 0; i < n; i++) {
    const ang = rnd() * Math.PI * 2;
    const len = rnd() < 0.05 ? rnd() * 20 : rnd() * 0.4;
    const nx = new Vector3(p.x + Math.cos(ang) * len, 0, p.z + Math.sin(ang) * len);
    p = resolve(p, nx);
    assert.notEqual(heightAt(p.x, p.z, p.y), null, `${label}: left walkable set at (${p.x}, ${p.y}, ${p.z}) on iteration ${i}`);
    levels.add(Math.round(p.y));
  }
  return levels;
}

test('fuzz: 200k random moves from the balcony never leave the walkable set (no ticket, then ticket)', () => {
  fuzz('balcony/no-ticket', v(0, 3), 100000, 12345, false);
  fuzz('balcony/ticket', v(0, 3), 100000, 777, true);
  tickets.set(null);
});

// --------------------------------------------------------------------------------------------------------------------
// Phase 4: levels, footbridge, gates (footbridge relocated over the Grove, Phase 1 flagship station)
// --------------------------------------------------------------------------------------------------------------------
const deckY = FOOTBRIDGE.deckTopY;
const DECK_Z = FOOTBRIDGE.centerZ - 0.5; // a walking line on the deck
const BOT = FOOTBRIDGE.stairBottomZ;
const TOP = FOOTBRIDGE.stairTopZ;
const BLOCK = FOOTBRIDGE.stairHalfWidth + PLAYER.radius;
/** Walking lanes beside stair k, on its island: [west lane x, east lane x]. */
const lanes = (k: number): [number, number] => {
  const isl = ISLANDS[k]!;
  const c = FOOTBRIDGE.stairCentersX[k]!;
  return [(isl.xMin + PLAYER.platformEdgeInset + c - BLOCK) / 2, (c + BLOCK + isl.xMax - PLAYER.platformEdgeInset) / 2];
};

test('old deck at z 228 is gone; new deck over the Grove (z 268, y 11.3)', () => {
  for (const x of [-20, -6.55, 0, 6.55, 20]) {
    assert.equal(heightAt(x, 228, 7), null, `old deck (${x}, 228) at y 7`);
    assert.equal(heightAt(x, 228, 11.3), null, `nothing at y 11.3 over z 228 (${x})`);
  }
  assert.equal(FOOTBRIDGE.centerZ, 268);
  near(heightAt(0, DECK_Z, deckY)!, deckY, 1e-9, 'deck over the Flagship track');
  near(heightAt(-4.2, DECK_Z, deckY)!, deckY, 1e-9, 'deck over FW');
});

test('deck over FW resolves to the right level from above and from below', () => {
  near(heightAt(-4.2, DECK_Z, deckY)!, deckY, 1e-9, 'deck from above');
  near(heightAt(-4.2, DECK_Z, 0)!, 0, 1e-9, 'FW under the deck from below');
  assert.equal(heightAt(-4.2, DECK_Z, 5.5), null, 'mid-air between deck and ground is not walkable');
  assert.equal(heightAt(0, DECK_Z, 0), null, 'under the deck over F is track, not floor');
  const above = walk(v(-4.2, DECK_Z, deckY), new Vector3(-3.9, 0, DECK_Z + 1.1));
  near(above.y, deckY, 1e-9, 'stays on the deck');
  const below = walk(v(-4.2, DECK_Z, 0), new Vector3(-3.9, 0, DECK_Z + 1.1));
  near(below.y, 0, 1e-9, 'stays on the ground');
  assert.equal(heightAt(-4.2, DECK_Z), 0, 'no nearY = lowest level');
});

test('climb and descend every bridge stair: A, FW, FE, C (real stepping through resolve)', () => {
  assert.equal(FOOTBRIDGE.stairCentersX.length, 4);
  for (const [k, c] of FOOTBRIDGE.stairCentersX.entries()) {
    const id = ISLANDS[k]!.id;
    let p = v(c, BOT - 25, 0);
    p = walk(p, new Vector3(c, 0, BOT - 0.5));
    near(p.y, 0, 1e-6, `stair ${id}: at the foot`);
    p = walk(p, new Vector3(c, 0, DECK_Z));
    near(p.z, DECK_Z, 0.02, `stair ${id}: reached the deck z`);
    near(p.y, deckY, 1e-6, `stair ${id}: arrived on the deck`);
    let q = v(c, BOT - 0.5, 0);
    let prevY = q.y;
    for (let z = BOT - 0.5; z < TOP + 0.5; z += 0.08) {
      q = resolve(q, new Vector3(c, 0, z + 0.08));
      assert.ok(q.y >= prevY - 1e-9, `stair ${id}: y dropped while climbing at z=${z}`);
      assert.ok(q.y - prevY < 0.06, `stair ${id}: y jumped ${q.y - prevY}`);
      prevY = q.y;
    }
    near(q.y, deckY, 1e-6, `stair ${id}: top`);
    const d = walk(p, new Vector3(c, 0, BOT - 25));
    near(d.y, 0, 1e-6, `stair ${id}: descended to ground`);
    near(d.z, BOT - 25, 0.02, `stair ${id}: descended all the way`);
  }
});

test('bridge stair landings: flat at their exact heights on every stair, flights 7:12 between them', () => {
  assert.ok(FOOTBRIDGE.stairLandings.length >= 3, 'intermediate landings');
  for (const [k, c] of FOOTBRIDGE.stairCentersX.entries()) {
    const id = ISLANDS[k]!.id;
    for (const l of FOOTBRIDGE.stairLandings) {
      for (const z of [l.zMin + 0.02, (l.zMin + l.zMax) / 2, l.zMax - 0.02]) {
        for (const dx of [-0.9, 0, 0.9]) near(heightAt(c + dx, z, l.y)!, l.y, 1e-9, `stair ${id} landing y ${l.y.toFixed(3)} at z ${z.toFixed(2)}`);
      }
      // walk across the landing at its height (it is a real floor, not a ramp)
      const p = walk(v(c, l.zMin + 0.05, l.y), new Vector3(c, 0, l.zMax - 0.05));
      near(p.y, l.y, 1e-6, `stair ${id}: still on the landing`);
    }
    for (const f of FOOTBRIDGE.stairFlights) {
      const zm = (f.zFrom + f.zTo) / 2;
      near(heightAt(c, zm, (f.yFrom + f.yTo) / 2)!, (f.yFrom + f.yTo) / 2, 1e-9, `stair ${id} flight midpoint`);
    }
  }
});

test('footbridge: climb the FW stair to y 11.3, cross the deck to the FE stair, descend onto FE', () => {
  const fw = FOOTBRIDGE.stairCentersX[1]!;
  const fe = FOOTBRIDGE.stairCentersX[2]!;
  let p = walk(v(fw, BOT - 5, 0), new Vector3(fw, 0, DECK_Z));
  near(p.y, 11.3, 1e-6, 'on the deck at y 11.3');
  p = walk(p, new Vector3(fe, 0, DECK_Z));
  near(p.x, fe, 0.02, 'crossed over the Flagship track');
  near(p.y, 11.3, 1e-9, 'still on the deck');
  p = walk(p, new Vector3(fe, 0, BOT - 5));
  near(p.y, 0, 1e-6, 'descended to platform level');
  near(p.z, BOT - 5, 0.02, 'standing on FE south of the stair');
  assert.ok(p.x > FE.xMin && p.x < FE.xMax, 'on FE');
  // and island A -> deck -> island C end to end
  let q = walk(v(-20, BOT - 5, 0), new Vector3(-20, 0, DECK_Z));
  q = walk(q, new Vector3(20, 0, DECK_Z));
  near(q.x, 20, 0.02, 'crossed the deck A -> C');
  q = walk(q, new Vector3(20, 0, BOT - 5));
  near(q.y, 0, 1e-6, 'descended the C stair');
});

test('cannot fall off the deck edges (south rail, north rail, ends)', () => {
  const edgeS = walk(v(-4, DECK_Z, deckY), new Vector3(-4, 0, FOOTBRIDGE.zMin - 13));
  near(edgeS.y, deckY, 1e-9, 'south: still on the deck');
  assert.ok(edgeS.z >= FOOTBRIDGE.zMin, `south edge z=${edgeS.z}`);
  const edgeN = walk(v(-4, DECK_Z, deckY), new Vector3(-4, 0, FOOTBRIDGE.zMax + 12));
  near(edgeN.y, deckY, 1e-9, 'north: still on the deck');
  assert.ok(edgeN.z <= FOOTBRIDGE.zMax, `north edge z=${edgeN.z}`);
  const overF = walk(v(0, DECK_Z, deckY), new Vector3(0, 0, FOOTBRIDGE.zMin - 13));
  near(overF.y, deckY, 1e-9, 'over F: the south rail holds');
  const endE = walk(v(5, DECK_Z, deckY), new Vector3(40, 0, DECK_Z));
  near(endE.y, deckY, 1e-9, 'east end: still on the deck');
  assert.ok(endE.x <= FOOTBRIDGE.walkXMax, `east end x=${endE.x}`);
  const endW = walk(v(-5, DECK_Z, deckY), new Vector3(-40, 0, DECK_Z));
  assert.ok(endW.x >= FOOTBRIDGE.walkXMin && endW.y === deckY, `west end x=${endW.x}`);
  const big = resolve(v(0, DECK_Z, deckY), new Vector3(0, 0, 100));
  near(big.y, deckY, 1e-9, 'one big move cannot drop off the deck');
});

test('cannot walk under a stair (either side, or from the north); lanes beside each stair pass', () => {
  const zMid = (BOT + TOP) / 2;
  for (const [k, c] of FOOTBRIDGE.stairCentersX.entries()) {
    const id = ISLANDS[k]!.id;
    const [wl, el] = lanes(k);
    const fromWest = walk(v(wl, zMid, 0), new Vector3(c, 0, zMid));
    assert.ok(fromWest.x <= c - BLOCK + 1e-6, `stair ${id}: west side x=${fromWest.x}`);
    near(fromWest.y, 0, 1e-9, 'west side stays at ground');
    const fromEast = walk(v(el, zMid, 0), new Vector3(c, 0, zMid));
    assert.ok(fromEast.x >= c + BLOCK - 1e-6, `stair ${id}: east side x=${fromEast.x}`);
    const fromNorth = walk(v(c, TOP + 2.3, 0), new Vector3(c, 0, zMid));
    assert.ok(fromNorth.z >= TOP - 1e-6 && fromNorth.y === 0, `stair ${id}: from the north z=${fromNorth.z} y=${fromNorth.y}`);
    const west = walk(v(wl, BOT - 5, 0), new Vector3(wl, 0, TOP + 8));
    near(west.z, TOP + 8, 0.02, `stair ${id}: west lane passes the stair`);
    const east = walk(v(el, BOT - 5, 0), new Vector3(el, 0, TOP + 8));
    near(east.z, TOP + 8, 0.02, `stair ${id}: east lane passes the stair`);
  }
});

test('gate band: blocked without a ticket everywhere; open only through lanes with one', () => {
  tickets.set(null);
  for (const x of [-27, -20, -13.3, -1.4, 0, 4, 14, 20, 28]) {
    const p = walk(v(x, 90), new Vector3(x, 0, 100));
    assert.ok(p.z < GATES.zMin, `no ticket: x=${x} reached z=${p.z}`);
  }
  const big = resolve(v(0, 93), new Vector3(0, 0, 99));
  assert.ok(big.z < GATES.zMin, 'one big move cannot jump the band without a ticket');
  tickets.set(TICKET);
  let passed = 0;
  for (const lx of gateLaneCentersX()) {
    const p = walk(v(lx, 90), new Vector3(lx, 0, 100));
    assert.ok(Math.abs(p.z - 100) < 0.05 + 0.5 && p.z > GATES.zMax, `ticket: lane x=${lx} stopped at z=${p.z}`);
    passed++;
  }
  assert.equal(passed, 21);
  // between lanes (the cabinet) and on the glass screens stays blocked even with a ticket
  for (const x of [-20 + 0.7, 0.7, -27, -10, 10, 28]) {
    const p = walk(v(x, 90), new Vector3(x, 0, 100));
    assert.ok(p.z < GATES.zMin, `ticket but not in a lane: x=${x} reached z=${p.z}`);
  }
  // and back out again (exit through a lane)
  const back = walk(v(0, 98), new Vector3(0, 0, 90));
  assert.ok(back.z < 91, 'exit through a lane while holding a ticket');
  tickets.set(null);
});

test('never trapped: a lane that closes while the player is inside still lets them out', () => {
  tickets.set(TICKET);
  let p = walk(v(0, 90), new Vector3(0, 0, 95));
  near(p.z, 95, 0.1, 'standing in the lane');
  tickets.set(null);
  const out = walk(p, new Vector3(0, 0, 99));
  assert.ok(out.z > 96, `could leave forward, z=${out.z}`);
  tickets.set(TICKET);
  p = walk(v(0, 90), new Vector3(0, 0, 95));
  tickets.set(null);
  const outBack = walk(p, new Vector3(0, 0, 90));
  assert.ok(outBack.z < 92, `could leave backward, z=${outBack.z}`);
  const after = walk(outBack, new Vector3(0, 0, 99));
  assert.ok(after.z < GATES.zMin, 'once out and ticketless, the lane is closed again');
});

test('fuzz on the deck, on island A and FW under the bridge, and through the gates (both ticket states)', () => {
  const deckLevel = Math.round(deckY);
  const lv1 = fuzz('deck/no-ticket', v(0, DECK_Z, deckY), 100000, 4242, false);
  assert.ok(lv1.has(deckLevel), 'fuzz stayed on the deck level at least');
  const lv2 = fuzz('islandA/ticket', v(-20, 150, 0), 150000, 99, true);
  assert.ok(lv2.has(0) && lv2.has(deckLevel), `ticket fuzz visited ground and deck levels: ${[...lv2]}`);
  const lv3 = fuzz('FW/no-ticket', v(-6.55, 240, 0), 150000, 5150, false);
  assert.ok(lv3.has(0), `FW fuzz: ${[...lv3]}`);
  fuzz('gates/ticket', v(0, 85), 100000, 31337, true);
  fuzz('gates/no-ticket', v(0, 85), 100000, 4, false);
  tickets.set(null);
});

test('switch off: lanes open without a ticket; band still blocked between lanes', () => {
  setRequireTicketOverride(false);
  tickets.set(null);
  const lane = walk(v(0, 90), new Vector3(0, 0, 100));
  assert.ok(lane.z > GATES.zMax, `free passage, z=${lane.z}`);
  const cab = walk(v(0.7, 90), new Vector3(0.7, 0, 100));
  assert.ok(cab.z < GATES.zMin, 'cabinets still solid');
  setRequireTicketOverride(true);
});

// --------------------------------------------------------------------------------------------------------------------
// Phase 4B: the first-class lounge (balcony level, behind the hall's south wall)
// --------------------------------------------------------------------------------------------------------------------
const LR = LOUNGE_ROOM;
const C4 = PLAYER.wallClearance;

test('lounge: start pose -> doorway -> into the room and back, all at y = 6', () => {
  let p = v(0, 3);
  p = walk(p, new Vector3(0, 0, -1));
  near(p.z, -1, 0.05, 'in the doorway');
  assert.equal(p.y, 6);
  p = walk(p, new Vector3(2.6, 0, -4)); // around the entrance table (0, -6.6)
  p = walk(p, new Vector3(2.6, 0, -8.5));
  p = walk(p, new Vector3(0, 0, -8.5));
  near(p.z, -8.5, 0.05, 'inside the room');
  assert.equal(p.y, 6);
  p = walk(p, new Vector3(2.6, 0, -8.5));
  p = walk(p, new Vector3(2.6, 0, -4));
  p = walk(p, new Vector3(0, 0, -1));
  p = walk(p, new Vector3(0, 0, 3));
  near(p.z, 3, 0.05, 'back on the balcony');
  assert.equal(p.y, 6);
});

test('lounge: sealed - cannot leave through the walls, the windows or the hall wall', () => {
  // every wall, from several heights along it (window positions included)
  for (const z of [-4, -9, -13.5, -18, -23]) {
    const w = walk(v(-8, z), new Vector3(-30, 0, z));
    assert.ok(w.x >= LR.xMin + C4 - 1e-6, `west wall (z=${z}): x=${w.x}`);
    const e = walk(v(8, z), new Vector3(30, 0, z));
    assert.ok(e.x <= LR.xMax - C4 + 1e-6, `east wall (z=${z}): x=${e.x}`);
  }
  for (const x of [-9, -4.5, 0, 9, 13]) {
    const s = walk(v(x, -12), new Vector3(x, 0, -40));
    assert.ok(s.z >= LR.zMin + C4 - 1e-6, `south wall/window (x=${x}): z=${s.z}`);
  }
  for (const x of [-12, -6, -3, 3, 6, 12]) {
    const n = walk(v(x, -5), new Vector3(x, 0, 6));
    assert.ok(n.z <= LR.zMax - C4 + 1e-6 || n.z >= 0, `north wall (x=${x}): z=${n.z}`);
    assert.ok(n.z <= LR.zMax - C4 + 1e-6, `north wall stays shut beside the doors (x=${x}): z=${n.z}`);
  }
  const big = resolve(v(0, -10), new Vector3(0, 0, -60));
  assert.ok(big.z >= LR.zMin + C4 - 1e-6, 'one big move cannot leave through the south wall');
  const bigW = resolve(v(-5, -9), new Vector3(-60, 0, -9));
  assert.ok(bigW.x >= LR.xMin + C4 - 1e-6, 'one big move cannot leave through the west wall');
  for (const [x, z] of [[-16, -9], [-9, -25], [0, -25], [16, -10], [5, -2.2], [-3, -1.2], [0, -50]] as const) {
    assert.equal(heightAt(x, z, 6), null, `outside the room is not walkable: (${x}, ${z})`);
  }
  // the hall's south wall (z -2 .. 0) is only passable through the doorway
  assert.equal(heightAt(5, -1, 6), null, 'hall wall beside the doors is solid');
  assert.notEqual(heightAt(0, -1, 6), null, 'doorway is open');
  // from the hall floor the lounge is not reachable (different level, wall in between)
  assert.equal(heightAt(0, -5, 0), null, 'no ground-level access to the lounge');
});

test('lounge: furniture blocks (sofa, desk, fireplace, bookcase) and the room can be crossed', () => {
  for (const [x, z] of [[0, -11.5], [0, -23.5], [14.5, -13.5], [14.8, -9.9]] as const) assert.equal(heightAt(x, z, 6), null, `blocked: (${x}, ${z})`);
  const p = walk(v(2.6, -4), new Vector3(2.6, 0, -9));
  near(p.z, -9, 0.1, 'doors to the middle of the room is free');
  assert.equal(heightAt(0, -6.6, 6), null, 'entrance table blocks');
  const q = walk(v(-13, -4), new Vector3(13, 0, -4));
  assert.ok(q.x > 3, `could walk across the north end, reached x=${q.x}`);
});

test('fuzz: 150k random moves from the balcony through the lounge stay inside the walkable set', () => {
  const lv = fuzz('lounge', v(0, -8), 150000, 2468, false);
  assert.ok(lv.has(6), 'stayed at the lounge level');
});

console.log(`\n${passed} tests passed`);
