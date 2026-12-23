// Mega-lift visuals against their layout and navigation: guide arms, slots, counterweights, light lines, car doors, docking ring. Run: npm run megalift-visual-test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { CROSSING, DISC, DOCK_RING, ESCALATOR, ESCALATOR_BANDS, ESCALATOR_VIS, GANGWAY, HALL_VALIDATOR, MEGA_LIFT, MERIDIAN, OCULUS, VESPER, megaLiftMastCentres } from '../src/layoutMetro';
import { PLAYER } from '../src/layout';
import { heightAt, setDynamicRegions } from '../src/player/navigation';
import { disc } from '../src/metro/disc';
import { applyWorldUVs } from '../src/materials/library';
import type { MetroMaterials } from '../src/world/metro/materials';
import {
  CARRIAGE, LIFT_DETAIL, buildMegaLift, counterweightY, cradleGeos, dockingRingGeo, followLightAt, gangwaySillGeo, guideArm, guideSlots, mastRadial, meridianKerbGeo, wellBalustrade,
} from '../src/world/metro/megaLift';
import { DISC_BARRIER, gateOpenFraction } from '../src/world/metro/disc';
import { validatorGlow } from '../src/world/metro/oculus';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const { cx, cz } = OCULUS;
setDynamicRegions(() => disc.regions());
const verts = (g: THREE.BufferGeometry): THREE.Vector3[] => {
  const p = g.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
};
const LD = LIFT_DETAIL;

test('counterweights run opposite the disc and stay on the mast', () => {
  const h = MEGA_LIFT.counterweight.height / 2;
  let prev = -Infinity;
  for (let y = DISC.topY; y >= DISC.bottomY; y -= 0.25) {
    const w = counterweightY(y);
    assert.ok(w >= prev - 1e-9, `rises as the disc sinks (disc ${y})`);
    prev = w;
    assert.ok(w + h < MEGA_LIFT.yTop && w - h > DOCK_RING.y + DOCK_RING.raise, `on the mast at disc ${y}: ${w}`);
  }
  assert.equal(counterweightY(-20), -50);
  assert.equal(counterweightY(-35), -35);
});

test('the light lines peak at the disc and idle 3 m away', () => {
  const { idle, peak, band } = MEGA_LIFT.followLight;
  assert.equal(followLightAt(-30, -30), peak);
  assert.equal(followLightAt(-30 + band, -30), idle);
  assert.equal(followLightAt(-60, -30), idle);
  assert.ok(followLightAt(-31, -30) > followLightAt(-32, -30));
});

test('car doors: eased, monotone, wide enough', () => {
  let last = 0;
  for (let p = 0; p <= 1; p += 0.01) { assert.ok(gateOpenFraction(p) >= last); last = gateOpenFraction(p); }
  assert.equal(gateOpenFraction(0), 0);
  assert.equal(gateOpenFraction(1), 1);
  assert.ok(2 * DISC_BARRIER.r * Math.sin(DISC_BARRIER.gapHalf) > 1.9, 'clear opening of the car');
});

test('roller carriages never leave the rail, from the hall to the Crossing', () => {
  assert.ok(DISC.topY + CARRIAGE.top <= LD.railTop, 'below the rail head when docked at the hall');
  assert.ok(DISC.bottomY + CARRIAGE.bottom >= LD.railBottom, 'above the rail foot when docked at the Crossing');
  assert.ok(DISC.bottomY + CARRIAGE.bottom > LD.slotBottom + LD.linerT, 'clear of the slot floor');
  for (const y of [DISC.topY, DISC.bottomY]) for (const r of CARRIAGE.rollerY) assert.ok(y + r < LD.railTop && y + r > LD.railBottom);
});

test('guide arms fit the slots and clear mast, glass and deck', () => {
  const arm = guideArm();
  let maxR = 0;
  for (const v of [...arm.steel, ...arm.dark].flatMap(verts)) {
    maxR = Math.max(maxR, v.x);
    if (v.x > DISC.wellR - 0.02) assert.ok(Math.abs(v.z) < LD.slotHalf - 0.005, `half-width ${v.z.toFixed(3)} at r ${v.x.toFixed(3)}`);
    assert.ok(v.y < -0.01 && v.y > -0.86, `arm height ${v.y}`);
  }
  assert.ok(maxR < MEGA_LIFT.r - mastRadial(MEGA_LIFT.yBottom) / 2, `carriage r ${maxR} short of the mast face`);
  assert.ok(maxR > LD.railNoseR, 'rollers reach the rail');
});

test('slots lie inside blocked navigation on both levels', () => {
  for (const y of [MERIDIAN.topY, VESPER.topY]) {
    for (const s of guideSlots()) {
      for (let r = s.r0; r <= s.r1 + 1e-9; r += 0.05) {
        for (const v of [-s.half, 0, s.half]) {
          const x = cx + r * Math.cos(s.angle) - v * Math.sin(s.angle), z = cz + r * Math.sin(s.angle) + v * Math.cos(s.angle);
          assert.equal(heightAt(x, z, y), null, `slot point r ${r.toFixed(2)} at ${y}`);
        }
      }
    }
  }
});

test('nothing stands in a slot: glass, kerbs and collar leave it open', () => {
  const inSlot = (v: THREE.Vector3): boolean => guideSlots().some((s) => {
    const dx = v.x - cx, dz = v.z - cz, u = dx * Math.cos(s.angle) + dz * Math.sin(s.angle), w = -dx * Math.sin(s.angle) + dz * Math.cos(s.angle);
    return u > 3.9 && u < LD.hole.r0 - 0.01 && Math.abs(w) < LD.slotHalf - 1e-6;
  });
  for (const gate of [true, false]) { const b = wellBalustrade(0, 0.1, gate); for (const g of [...b.metal, ...b.glass]) assert.ok(!verts(g).some(inSlot), 'balustrade'); }
  assert.ok(!verts(dockingRingGeo()).some(inSlot), 'docking ring');
  assert.ok(!verts(meridianKerbGeo()).some(inSlot), 'Meridian kerb');
});

test('well glass: taller than a person, clear of the disc, its ropes and the gate leaves, closed to every mast', () => {
  const G = LD.wellGlass;
  assert.ok(G.height >= PLAYER.eyeHeight + 0.4, `${G.height} m`);
  for (const [yFloor, gate] of [[MERIDIAN.topY, false], [VESPER.topY, true]] as const) {
    const b = wellBalustrade(yFloor, 0.1, gate), vs = [...b.metal, ...b.glass].flatMap(verts), gl = b.glass.flatMap(verts);
    // the Crossing's gate leaves run at r 4.022, 28 mm thick
    assert.ok(Math.min(...vs.map((v) => Math.hypot(v.x - cx, v.z - cz))) > DISC.wellR + 0.036, 'clear of the gate leaves');
    assert.ok(Math.abs(Math.max(...vs.map((v) => v.y)) - yFloor - G.height) < 1e-3);
    for (const m of megaLiftMastCentres()) {
      const loc = gl.map((v) => [(v.x - cx) * Math.cos(m.angle) + (v.z - cz) * Math.sin(m.angle), -(v.x - cx) * Math.sin(m.angle) + (v.z - cz) * Math.cos(m.angle)] as const);
      for (const s of [-1, 1]) {
        const fin = loc.filter(([u, w]) => u > 4.12 && Math.abs(w - s * G.finHalf) < 0.02).map(([u]) => u);
        const face = MEGA_LIFT.r - mastRadial(yFloor + G.height) / 2;
        assert.ok(fin.length > 0 && Math.abs(Math.max(...fin) - face) < 0.006, `fin reaches the mast at ${yFloor}`);
      }
    }
    // no opening in the ring a head could pass: gaps between neighbouring panes, slots and gate excepted
    const step = 0.25, seen = new Set(gl.filter((v) => Math.abs(Math.hypot(v.x - cx, v.z - cz) - 4.06) < 0.02).map((v) => Math.round((Math.atan2(v.z - cz, v.x - cx) * 180) / Math.PI / step)));
    let gap = 0, worst = 0;
    for (let k = -180 / step; k <= 180 / step; k++) {
      const deg = k * step, inGate = gate && Math.abs(deg + 90) < 18.5;
      if (seen.has(k) || inGate) { gap = 0; continue; }
      worst = Math.max(worst, ++gap);
    }
    assert.ok(worst * step < 3.6, `gap of ${worst * step} deg`);
  }
});

test('docking ring: height, clear of the F5 trusses, open at the gangway, stone under every mast', () => {
  const truss = ESCALATOR_BANDS.inner[1]![0] + ESCALATOR.unitWidth / 2 - ESCALATOR_VIS.trussHalfWidth;
  const g = dockingRingGeo(), vs = verts(g);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox!.max.y - (DOCK_RING.y + DOCK_RING.raise)) < 1e-4);
  assert.ok(Math.max(...vs.map((v) => Math.abs(v.x - cx))) < truss, 'short of the truss faces');
  const half = Math.sin(CROSSING.wellGateHalfAngle) * DOCK_RING.rInner - 0.01;
  assert.ok(!vs.some((v) => v.z < cz - 3.8 && Math.abs(v.x) < half), 'gangway is open');
  for (const m of megaLiftMastCentres()) {
    const out = vs.map((v) => (v.x - cx) * Math.cos(m.angle) + (v.z - cz) * Math.sin(m.angle));
    assert.ok(Math.max(...out) > MEGA_LIFT.r + MEGA_LIFT.base.radial / 2 + 0.05, `pad at ${m.angle}`);
  }
});

test('the docked disc clears the cradle and the sill', () => {
  for (const v of cradleGeos().flatMap(verts)) {
    const r = Math.hypot(v.x - cx, v.z - cz), y = v.y - DOCK_RING.y;
    if (r < DISC.r + 0.02) assert.ok(y < -0.21, `cradle part under the lip: r ${r.toFixed(3)} y ${y.toFixed(3)}`);
  }
  for (const v of verts(gangwaySillGeo(GANGWAY.halfWidth))) assert.ok(Math.hypot(v.x - cx, v.z - cz) > DISC.r + 0.045);
});

test('the lift stays under the hall floor and costs six draw calls', () => {
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const lib = { get: (n: string) => { if (!mats.has(n)) mats.set(n, new THREE.MeshStandardMaterial({ name: n })); return mats.get(n)!; }, tileSize: () => 1, applyWorldUVs } as unknown as MaterialLibrary;
  const lift = buildMegaLift(lib, {} as MetroMaterials);
  assert.equal(lift.stats.calls, 6);
  const top = (o: THREE.Object3D): number => new THREE.Box3().setFromObject(o).max.y;
  assert.ok(top(lift.voidGroup.getObjectByName('megaLiftMastsVoid')!) < -0.1, 'white work');
  assert.ok(top(lift.voidGroup.getObjectByName('megaLiftSteelVoid')!) < -0.1, 'steel');
  lift.update(-20);
  const w = lift.voidGroup.getObjectByName('megaLiftCounterweights') as THREE.InstancedMesh, m = new THREE.Matrix4();
  for (let i = 0; i < 4; i++) { w.getMatrixAt(i, m); assert.ok(Math.abs(m.elements[13]! + 50) < 1e-5); }
  console.log(`     ${Math.round(lift.stats.triangles)} triangles`);
});

test('validator rings: idle far away, full within reach', () => {
  assert.equal(validatorGlow(10), HALL_VALIDATOR.idle);
  assert.equal(validatorGlow(HALL_VALIDATOR.nearDist), HALL_VALIDATOR.peak);
});

console.log(`\n${passed} tests passed`);
