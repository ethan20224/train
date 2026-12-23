// Mega-lift masts, hall validators, docking ring and Meridian board placement (step 2 plan, S2-1). Run: npm run megalift-layout-test
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import {
  DISC, DOCK_RING, ESCALATOR_BANDS, ESCALATOR_VIS, ESCALATOR, FLIGHTS, HALL_VALIDATOR, INFO_SCREENS, MEGA_LIFT, MERIDIAN, OCULUS, VESPER,
  hallValidatorObstacleCircles, infoScreenSpecs, kitObstacleCircles, megaLiftMastCentres, megaLiftObstacleCircles,
} from '../src/layoutMetro';
import { PLAYER } from '../src/layout';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { disc } from '../src/metro/disc';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const { cx, cz } = OCULUS;
const LEVELS = [MERIDIAN.topY, VESPER.topY] as const;
setDynamicRegions(() => disc.regions()); // the docked disc and its hall gangway
/** Inner edge of the unit trusses nearest the axis: the inner band's first unit centre less the truss half-width. */
const TRUSS_X = ESCALATOR_BANDS.inner[1]![0] + ESCALATOR.unitWidth / 2 - ESCALATOR_VIS.trussHalfWidth;

test('four masts on the diagonals at r 4.9', () => {
  const m = megaLiftMastCentres();
  assert.equal(m.length, 4);
  assert.deepEqual(m.map((p) => Math.round((p.angle * 180) / Math.PI)).sort((a, b) => a - b), [45, 135, 225, 315]);
  for (const p of m) {
    assert.ok(Math.abs(Math.hypot(p.x - cx, p.z - cz) - 4.9) < 1e-9, 'radius');
    assert.ok(Math.abs(Math.atan2(p.z - cz, p.x - cx) - Math.atan2(Math.sin(p.angle), Math.cos(p.angle))) < 1e-9, 'angle = atan2(dz, dx)');
  }
});

test('every mast clears the disc and the escalator trusses at every height', () => {
  assert.ok(Math.abs(TRUSS_X - 4.22) < 1e-9, `truss edge ${TRUSS_X}`);
  assert.equal(MEGA_LIFT.yBottom, DISC.bottomY);
  assert.equal(MEGA_LIFT.yTop, -2.5);
  for (const p of megaLiftMastCentres()) {
    for (let i = 0; i <= 20; i++) {
      const t = i / 20; // taper is linear from base to top
      const radial = MEGA_LIFT.base.radial + (MEGA_LIFT.top.radial - MEGA_LIFT.base.radial) * t;
      const tang = MEGA_LIFT.base.tangential + (MEGA_LIFT.top.tangential - MEGA_LIFT.base.tangential) * t;
      assert.ok(Math.hypot(p.x - cx, p.z - cz) - radial / 2 >= DISC.r + 0.6, 'inner edge clears the disc');
      const halfX = (radial * Math.abs(Math.cos(p.angle)) + tang * Math.abs(Math.sin(p.angle))) / 2;
      assert.ok(Math.abs(p.x) + halfX <= TRUSS_X, `mast x ${p.x} + ${halfX} reaches the truss`);
    }
  }
});

test('masts block navigation on the Meridian deck and the Crossing floor', () => {
  for (const y of LEVELS) {
    const circles = megaLiftObstacleCircles(y);
    assert.equal(circles.length, 4);
    for (const c of circles) {
      assert.equal(c.r, 0.32);
      assert.equal(heightAt(c.x, c.z, y), null, `mast centre ${c.x.toFixed(2)},${c.z.toFixed(2)} at ${y}`);
      // 0.6 m beyond the collider, away from the disc along z (radially outward runs into the F5 foot on the Crossing floor).
      const z = c.z + Math.sign(c.z - cz) * (c.r + 0.6);
      assert.equal(heightAt(c.x, z, y), y, `walkable beside the mast ${c.x.toFixed(2)},${z.toFixed(2)} at ${y}`);
    }
  }
  assert.equal(megaLiftObstacleCircles(0).length, 0);
});

test('hall validators are blocked and the gangway stays walkable', () => {
  const v = hallValidatorObstacleCircles();
  assert.equal(v.length, 2);
  assert.deepEqual(v.map((c) => c.x).sort((a, b) => a - b), [-1.55, 1.55]);
  for (const c of v) {
    assert.equal(c.r, 0.16);
    assert.ok(Math.abs(c.z - 63.95) < 1e-9, `z ${c.z}`);
    assert.equal(heightAt(c.x, c.z, 0), null, 'validator centre');
  }
  for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) assert.equal(heightAt(x, 64, 0), 0, `gangway x ${x}`);
  for (const x of [-0.7, 0, 0.7]) {
    const end = resolve(new Vector3(x, 0, 61), new Vector3(x, 0, 66));
    assert.ok(end.z > 65.5, `walks through the validators at x ${x}: stopped at z ${end.z}`);
  }
  assert.equal(HALL_VALIDATOR.bodyHeight, 0.95);
});

test('Meridian board is out of the disc sweep, clear of the F4 landing and the walking line', () => {
  const board = infoScreenSpecs().find((s) => s.id === 'meridian1')!;
  assert.equal(board.x, 0);
  assert.equal(board.z, 66.5);
  assert.ok(Math.hypot(board.x - cx, board.z - cz) >= 5.5);
  const { columnOffset, basePlateR } = INFO_SCREENS.meridian;
  const col = { x: board.x + columnOffset, z: board.z }; // face normal +z, so the board's width runs along x
  assert.ok(Math.hypot(col.x - cx, col.z - cz) - basePlateR >= 5.5, 'column too');
  const f4 = FLIGHTS.find((f) => f.id === 'F4')!;
  assert.ok(Math.abs(board.z - f4.to) > 5, 'clear of the F4 landing');
  assert.ok(Math.max(Math.abs(col.x) + basePlateR, INFO_SCREENS.hang.w / 2) < TRUSS_X - 1, 'clear of the escalator units');
  for (const k of kitObstacleCircles()) {
    if (k.level === MERIDIAN.topY) assert.ok(Math.hypot(k.x - col.x, k.z - col.z) > k.r + basePlateR, 'no platform kit at the column');
  }
  assert.equal(heightAt(col.x, col.z, MERIDIAN.topY), null, 'column blocks');
  assert.equal(heightAt(1.35, 71, MERIDIAN.topY), null, 'old spot is over the well');
  for (const x of [-6.5, -2.6, 0, 2.6, 6.5]) assert.equal(heightAt(x, board.z, MERIDIAN.topY), MERIDIAN.topY, `walking line beside the column, x ${x}`);
});

test('docking ring sits round the well on the Crossing floor', () => {
  assert.equal(DOCK_RING.y, VESPER.topY);
  assert.equal(DOCK_RING.rInner, 4.06);
  assert.ok(DOCK_RING.rOuter > MEGA_LIFT.r + MEGA_LIFT.base.radial / 2 + 0.15 && DOCK_RING.raise <= 0.025, 'one round collar under the masts, all but flush');
  assert.ok(DOCK_RING.cradleR > DISC.r && DOCK_RING.cradleR < DOCK_RING.rInner);
  assert.ok(DOCK_RING.rInner > DISC.wellR && DOCK_RING.rOuter > DISC.wellR + PLAYER.wallClearance);
});

console.log(`\n${passed} tests passed`);
