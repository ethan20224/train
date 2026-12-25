// Glass enclosure of the Sinking Floor at the hall: door and clamp sequence, navigation, clearances, gearing. Run: npm run disc-glass-test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { DISC, DISC_DETAIL as DD, DISC_GLASS as DG, ESCALATOR_BANDS, LANDINGS, MEGA_LIFT, OCULUS, OCULUS_CONTROLS, PLAYER, VESPER, discBenchCenter } from '../src/layout';
import { DiscMover, HALL_PIER_END_Z } from '../src/metro/disc';
import { carryAt, heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { applyWorldUVs } from '../src/materials/library';
import type { MetroMaterials } from '../src/world/metro/materials';
import { DISC_BARRIER, armFittings, buildDisc } from '../src/world/metro/disc';
import { DISC_MACHINE as M, buildDiscGlass, chainPoint, chainWeightY, doorAngle, enclosureSill, gearOutline } from '../src/world/metro/discGlass';
import { CARRIAGE, LIFT_DETAIL, guideArm } from '../src/world/metro/megaLift';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const { cx, cz } = OCULUS;
const DT = 1 / 60, V = THREE.Vector3;
const low = (a: readonly number[]): number => a.reduce((m, v) => Math.min(m, v), Infinity), high = (a: readonly number[]): number => a.reduce((m, v) => Math.max(m, v), -Infinity);
const FAR = new V(0, 0, 20), CROSSING = new V(0, VESPER.topY, 66);

const fresh = (): DiscMover => { const d = new DiscMover(); setDynamicRegions(() => d.regions()); return d; };
/** One frame like the app: the mover, the ride, then a step toward `to`. */
function step(d: DiscMover, feet: THREE.Vector3, to: THREE.Vector3 | null, speed = 3.2): void {
  d.update(DT, feet);
  const c = carryAt(feet.x, feet.z, feet.y);
  if (c) feet.y += c.y;
  if (!to) return;
  const v = new V(to.x - feet.x, 0, to.z - feet.z), l = v.length();
  if (l > 1e-3) feet.copy(resolve(feet, feet.clone().addScaledVector(v, Math.min(1, (speed * DT) / l))));
}
/** Runs the disc down to the Crossing with nobody aboard via the manual interior/exterior button. */
const sendAway = (d: DiscMover): void => {
  if (d.docked === 'top') assert.equal(d.pressInterior('bottom'), 'departed');
  else if (d.docked !== 'bottom') d.pressExterior('bottom');
  for (let t = 0; t < 40 && d.docked !== 'bottom'; t += DT) d.update(DT, CROSSING);
  assert.equal(d.docked, 'bottom');
};

test('leaving: the doors shut, then the clamps let go, then it moves', () => {
  const d = fresh();
  assert.ok(d.doorPhase('top') === 1 && d.hallClamps === 1 && d.gateOpen('top'), 'boots docked, locked and open');
  assert.equal(d.pressInterior('bottom'), 'departed');
  let t = 0, shutAt = NaN, freeAt = NaN, moveAt = NaN;
  for (; t < 6 && Number.isNaN(moveAt); t += DT) {
    d.update(DT, CROSSING);
    if (Number.isNaN(shutAt) && d.doorPhase('top') === 0) shutAt = t;
    if (Number.isNaN(freeAt) && d.hallClamps === 0) freeAt = t;
    if (d.y < 0) moveAt = t;
    if (d.doorPhase('top') > 0) assert.equal(d.hallClamps, 1, 'clamps hold while the doors are open');
    if (d.hallClamps > 0) assert.equal(d.y, DISC.topY, 'it stands while the clamps hold');
  }
  assert.ok(shutAt < freeAt && freeAt < moveAt, `${shutAt} ${freeAt} ${moveAt}`);
  assert.ok(Math.abs(shutAt - DG.doorSeconds) < 0.05 && Math.abs(moveAt - DG.doorSeconds - DG.lockSeconds) < 0.1);
});

test('arriving: clamps first, then doors; never open unless it stands locked at the hall', () => {
  const d = fresh();
  sendAway(d);
  const feet = new V(0, 0, 66);
  let sawLock = false;
  assert.equal(d.pressExterior('top'), 'called');
  for (let t = 0; t < 45; t += DT) {
    d.update(DT, feet);
    if (d.doorPhase('top') > 0) assert.ok(d.y === DISC.topY && d.hallClamps === 1 && d.docked === 'top', `doors ${d.doorPhase('top')} at y ${d.y}`);
    if (d.y < DISC.topY) assert.equal(d.gateOpen('top'), false);
    if (d.hallClamps > 0 && d.hallClamps < 1) sawLock = true;
  }
  assert.ok(sawLock && d.doorPhase('top') === 1 && d.gateOpen('top'));
});

test('doors shut: nobody gets past them from the gangway, and the hole is not walkable anywhere', () => {
  const d = fresh();
  sendAway(d);
  for (const x of [-0.79, -0.4, 0, 0.4, 0.79]) {
    const feet = new V(x, 0, 62);
    for (let i = 0; i < 400; i++) feet.copy(resolve(feet, new V(x, 0, feet.z + 0.06)));
    assert.ok(feet.z <= HALL_PIER_END_Z + 1e-6 && feet.z > HALL_PIER_END_Z - 0.05, `stopped at the glass, x ${x}: z ${feet.z}`);
    assert.ok(cz - feet.z - DG.doorFaceR >= PLAYER.radius, 'clear of the leaves');
  }
  for (let a = 0; a < 360; a += 3) for (let r = 0; r < OCULUS.curbOuterR; r += 0.1) {
    const x = cx + r * Math.cos((a * Math.PI) / 180), z = cz + r * Math.sin((a * Math.PI) / 180);
    if (z <= HALL_PIER_END_Z && Math.abs(x) <= 0.8 + 1e-9) continue; // the gangway
    assert.equal(heightAt(x, z, 0), null, `hole at r ${r.toFixed(1)}, ${a} deg`);
  }
});

test('boarding from the gangway and leaving again; manual call brings empty disc, Helm sends it', () => {
  const d = fresh();
  sendAway(d);
  const feet = new V(0.6, 0, 60);
  for (let t = 0; t < 10; t += DT) step(d, feet, new V(0.6, 0, 69.8));
  assert.equal(d.docked, 'bottom', 'approaching gate never auto-calls');
  assert.equal(d.pressExterior('top'), 'called');
  for (let t = 0; t < 45; t += DT) step(d, feet, null);
  assert.equal(d.docked, 'top', 'called by exterior button');
  for (let t = 0; t < 2.5; t += DT) step(d, feet, new V(0, 0, cz));
  assert.ok(Math.hypot(feet.x - cx, feet.z - cz) < 0.5 && feet.y === 0, 'aboard');
  for (let t = 0; t < 6; t += DT) step(d, feet, null);
  assert.equal(d.docked, 'top', 'standing aboard never auto-departs');
  assert.equal(d.pressInterior('bottom'), 'departed');
  for (let t = 0; t < 40; t += DT) step(d, feet, null);
  assert.ok(d.docked === 'bottom' && Math.abs(feet.y - DISC.bottomY) < 1e-6, 'rode down');
  for (let t = 0; t < 2; t += DT) step(d, feet, new V(0, 0, 60));
  for (let t = 0; t < 2.5; t += DT) step(d, feet, new V(0, 0, cz));
  assert.equal(d.pressInterior('top'), 'departed');
  for (let t = 0; t < 40; t += DT) step(d, feet, null);
  assert.ok(d.docked === 'top' && Math.abs(feet.y) < 1e-6, 'rode up');
  for (let t = 0; t < 5; t += DT) step(d, feet, new V(0, 0, 60));
  assert.ok(feet.z < 60.2, 'walked out through the doors');
});

test('at the Crossing the doors wait too, and shut before the car leaves', () => {
  const d = fresh();
  sendAway(d);
  for (let t = 0; t < 2; t += DT) d.update(DT, CROSSING);
  assert.ok(d.doorPhase('bottom') === 1 && d.doorPhase('top') === 0);
  const hall = new V(0, 0, 66), feet = new V(0, VESPER.topY, cz - 3.7);
  assert.equal(d.pressExterior('top'), 'called'); // called up while someone stands in the doorway
  for (let t = 0; t < 2; t += DT) step(d, feet, null);
  assert.ok(d.docked === 'bottom' && d.doorPhase('bottom') === 1 && d.y === DISC.bottomY, 'held');
  for (let t = 0; t < 4; t += DT) step(d, feet, new V(0, VESPER.topY, 64));
  assert.ok(feet.z < 66, 'walked off');
  for (let t = 0; t < 4; t += DT) { d.update(DT, hall); if (d.y > DISC.bottomY) assert.equal(d.doorPhase('bottom'), 0, 'moves with doors shut'); }
  assert.ok(d.y > DISC.bottomY);
});

test('nobody is caught: the doors wait for someone in the doorway and reopen on exterior press or step-off', () => {
  for (const z of [70.0, 70.4, 70.8]) {
    const d = fresh(), feet = new V(0, 0, z);
    assert.equal(d.pressExterior('bottom'), 'called'); // called away while player in doorway
    assert.equal(d.docked, null);
    for (let t = 0; t < 3; t += DT) step(d, feet, null);
    assert.ok(d.doorPhase('top') === 1 && d.y === 0, `held open at z ${z}`);
    for (let t = 0; t < 4; t += DT) step(d, feet, new V(0, 0, 60));
    assert.ok(feet.z < 61, `walked off from z ${z}`);
  }
  const d = fresh(), feet = new V(0, 0, cz - 2.6);
  assert.equal(d.pressExterior('top'), 'countdown');
  for (let t = 0; t < 2.2; t += DT) step(d, feet, null);
  assert.ok(d.docked === null && d.y === 0, 'about to leave');
  assert.equal(d.pressExterior('top'), 'reopened', 'exterior button while closing aborts and reopens');
  assert.equal(d.docked, 'top');
  for (let t = 0; t < 3; t += DT) step(d, feet, new V(0, 0, 60));
  assert.ok(d.docked === 'top' && feet.z < 66, 'stepped off in time');
  // random strolls round the doorway at every moment of the cycle never end off the floor
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const e = fresh(), p = new V(0, 0, 66);
  for (let i = 0; i < 400; i++) {
    if (i % 50 === 0 && e.docked === 'top') e.pressExterior('bottom');
    const to = new V(rnd() * 3 - 1.5, 0, 66 + rnd() * 10);
    for (let k = 0; k < 40; k++) { step(e, p, to, 6); assert.notEqual(heightAt(p.x, p.z, p.y) ?? (e.doorPhase('top') > 0 ? 0 : null), null, `lost at ${p.toArray()} doors ${e.doorPhase('top')}`); }
    if (p.y < -30) { p.set(0, 0, 66); e.pressExterior('top'); for (let t = 0; t < 45; t += DT) e.update(DT, FAR.clone().setZ(66)); }
  }
});

const mats = new Map<string, THREE.MeshPhysicalMaterial>();
const lib = { get: (n: string) => { if (!mats.has(n)) mats.set(n, new THREE.MeshPhysicalMaterial({ name: n })); return mats.get(n)!; }, tileSize: () => 1, applyWorldUVs } as unknown as MaterialLibrary;
const build = buildDiscGlass(lib);
const verts = (g: THREE.BufferGeometry): THREE.Vector3[] => { const p = g.getAttribute('position'); return Array.from({ length: p.count }, (_, i) => new V().fromBufferAttribute(p, i)); };
const geo = (n: string): THREE.BufferGeometry => (build.group.getObjectByName(n) as THREE.Mesh).geometry;
/** The same points without repeats (to the millimetre): the meshes are not indexed. */
const unique = (ps: readonly THREE.Vector3[]): THREE.Vector3[] => { const m = new Map<string, THREE.Vector3>(); for (const p of ps) m.set(`${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)},${Math.round(p.z * 1e3)}`, p); return [...m.values()]; };
/** Vertices of a moving mesh as the shader places them. */
function posed(g: THREE.BufferGeometry, drive: THREE.Vector3): THREE.Vector3[] {
  const [pivot, axis, spin, lift] = ['aPivot', 'aAxis', 'aSpin', 'aLift'].map((n) => g.getAttribute(n)) as THREE.BufferAttribute[];
  const o = new V(), a = new V(), k = new V();
  return verts(g).map((p, i) => {
    o.fromBufferAttribute(pivot!, i);
    p.sub(o).applyAxisAngle(a.fromBufferAttribute(axis!, i), k.fromBufferAttribute(spin!, i).dot(drive)).add(o);
    p.y += k.fromBufferAttribute(lift!, i).dot(drive);
    return p;
  });
}
const statics = unique(['discGlassFrame', 'discGlassSteel', 'discGlassSleeveFrame', 'discGlassSleeveSteel'].flatMap((n) => verts(geo(n))));
const local = (p: THREE.Vector3, a: number): [number, number] => [(p.x - cx) * Math.cos(a) + (p.z - cz) * Math.sin(a), -(p.x - cx) * Math.sin(a) + (p.z - cz) * Math.cos(a)];
const ARMS = MEGA_LIFT.azimuthsDeg.map((d) => (d * Math.PI) / 180);
const states = [new V(0, 0, 1), new V(0, doorAngle(0.5), 1), new V(0, doorAngle(1), 1), new V(0, 0, 0.5), new V(0, 0, 0), new V(-35, 0, 0), new V(-70, 0, 0)];
/** The machine in every state it is checked in. */
const machine = states.map((s) => unique(posed(geo('discGlassMachine'), s)));
const everything = [...statics, ...machine.flat()];

test('the disc, its barrier and arms pass the enclosure at every height', () => {
  const panes = unique(verts(geo('discGlassPanes'))), all = [...panes, ...everything];
  let min = Infinity;
  for (const p of all) if (p.y < 1.25) min = Math.min(min, Math.hypot(p.x - cx, p.z - cz));
  assert.ok(min >= DISC.r + 0.045, `inside of the enclosure ${min.toFixed(3)}`);
  // the arms sweep everything below their docked position
  const arm = guideArm(), fit = armFittings();
  const armV = [...arm.steel, ...arm.dark, ...fit].flatMap(verts);
  // highest arm point and widest half-width in 2 cm steps of radius
  const cell = (r: number): number => Math.floor(r / 0.02);
  const top = new Map<number, number>(), wide = new Map<number, number>();
  for (const v of armV) for (const c of [cell(v.x) - 1, cell(v.x), cell(v.x) + 1]) { top.set(c, Math.max(top.get(c) ?? -9, v.y)); wide.set(c, Math.max(wide.get(c) ?? 0, Math.abs(v.z))); }
  for (const a of ARMS) for (const p of [...statics, ...panes]) {
    const [u, w] = local(p, a), c = cell(u);
    if (u < 3.57 || !top.has(c)) continue;
    // the lug stands above the arm: it only passes where nothing overhangs it
    if (p.y < top.get(c)! + 0.01) assert.ok(Math.abs(w) > Math.min(wide.get(c)!, 0.026) + 0.008, `arm hits r ${u.toFixed(3)} y ${p.y.toFixed(2)} w ${w.toFixed(3)}`);
  }
  for (const v of fit.flatMap(verts)) {
    assert.ok(Math.abs(v.z) < LIFT_DETAIL.slotHalf - 0.005 || v.x < DISC.wellR - 0.02, 'fittings pass the deck slots');
    assert.ok(v.x > DG.r + 0.055, `fittings stay outside the glass: ${v.x}`);
  }
  assert.ok(CARRIAGE.half < DG.slotHalf + 0.02);
});

const car = buildDisc(lib, { deep: { glass: new THREE.MeshPhysicalMaterial() } } as unknown as MetroMaterials, VESPER.topY);
const carV = unique(car.group.children.flatMap((o) => verts((o as THREE.Mesh).geometry)));
test('the car fits its tube at every height, with its ropes beside the beam and its doors in the doorway', () => {
  // the walls, crown and hoist brackets above the floor; the arms below it are checked above
  const wall = carV.filter((p) => p.y > 0.01 && Math.hypot(p.x - cx, p.z - cz) > 3.2 && !ARMS.some((a) => { const [u, w] = local(p, a); return u > 3.7 && Math.abs(w) < 0.05; }));
  const reach = high(wall.map((p) => Math.hypot(p.x - cx, p.z - cz)));
  const free = low([...statics, ...unique(verts(geo('discGlassPanes')))].filter((p) => p.y < 2.51 || p.y > 2.7).filter((p) => p.y < 2.9).map((p) => Math.hypot(p.x - cx, p.z - cz)));
  assert.ok(reach < 3.57, `car reaches r ${reach.toFixed(3)}`);
  assert.ok(free > 3.545, `tube free to r ${free.toFixed(3)}`); // the threshold and shoe
  for (const p of statics) for (const a of ARMS) {
    const [u, w] = local(p, a);
    if (u > 0 && Math.abs(w) < 0.055 && p.y > 0.1) assert.ok(u > 3.575, `bracket or rope would strike r ${u.toFixed(3)} y ${p.y.toFixed(2)}`);
  }
  const south = carV.filter((p) => cz - p.z > 2.5 && Math.abs(p.x) < 0.6 && p.y > 2);
  assert.ok(high(south.map((p) => Math.hypot(p.x - cx, p.z - cz))) < 3.47, 'crown inside the door motors');
  assert.ok(DISC_BARRIER.height > PLAYER.eyeHeight + 0.5 && DISC_BARRIER.leafTop <= DISC_BARRIER.height);
  assert.ok(DISC_BARRIER.r + 0.1 < DG.r && DISC_BARRIER.r > DISC.r - PLAYER.wallClearance + PLAYER.radius - 0.1, 'walls outside the walkable floor');
});

test('glass floor: a clear ring between medallion and band, under it the shaft', () => {
  const [g0, g1] = DD.glassR;
  assert.ok(g0 > DD.star.outer && g0 >= DD.ringR[1] && g1 <= DD.bandR[0] && g1 - g0 > 1);
  // opaque parts under the clear part of the ring are only the eight ribs
  const solid = car.group.children.filter((o) => o.name !== 'discGlass').flatMap((o) => { const g = (o as THREE.Mesh).geometry, v = verts(g); return Array.from({ length: v.length / 3 }, (_, i) => v[i * 3]!.clone().add(v[i * 3 + 1]!).add(v[i * 3 + 2]!).divideScalar(3)); });
  for (const p of solid) {
    const q = Math.hypot(p.x - cx, p.z - cz), t = Math.atan2(p.z - cz, p.x - cx) / (Math.PI / 4) - 0.5;
    if (q < g0 + DD.frit + 0.035 || q > g1 - DD.frit - 0.035 || p.y > 0.5) continue;
    assert.ok(Math.abs(t - Math.round(t)) * (Math.PI / 4) * q < 0.02, `something opaque under the glass at r ${q.toFixed(2)} y ${p.y.toFixed(2)}`);
  }
  const d = fresh();
  const bench = discBenchCenter();
  const H = OCULUS_CONTROLS.interior.helm;
  const ha = Math.PI * 1.5 + (H.angleDeg * Math.PI) / 180;
  const hx = cx + H.r * Math.cos(ha), hz = cz + H.r * Math.sin(ha);
  for (const y of [0, -35, -70]) {
    d.y = y;
    d.update(0, FAR);
    // Glass floor ring: r = 1.56..2.45 m is 100% open at every angle; r = 2.45..2.64 m is open outside bench/helm shoulder clearance
    for (let r = 1.56; r <= 2.45; r += 0.22) {
      for (let a = 0; a < Math.PI * 2; a += 0.35) {
        assert.equal(heightAt(cx + r * Math.cos(a), cz + r * Math.sin(a), y), y, `glass ring walkable at y=${y}, r=${r.toFixed(2)}`);
      }
    }
    for (const a of [0, Math.PI * 0.25, Math.PI * 0.75, Math.PI, Math.PI * 1.25]) {
      assert.equal(heightAt(cx + 2.60 * Math.cos(a), cz + 2.60 * Math.sin(a), y), y, `outer glass ring clear at y=${y}, a=${a.toFixed(2)}`);
    }
    // North crescent bench & interior helm footprints are excluded at every height
    assert.equal(heightAt(bench.x, bench.z, y), null, `bench excluded at y=${y}`);
    assert.equal(heightAt(hx, hz, y), null, `helm excluded at y=${y}`);
  }
  // Doorway x in [-0.8, 0.8] stays completely clear at y = 0
  d.y = 0;
  d.update(0, FAR);
  for (const x of [-0.79, -0.4, 0, 0.4, 0.79]) {
    assert.equal(heightAt(x, cz - 3.2, 0), 0, `doorway clear at x=${x}`);
  }
});

test('sleeve: clear of L1, the escalators, the crown and the mast rails; the arm slots are open to the foot', () => {
  const all = everything;
  const yMin = low(all.map((p) => p.y)), rLow = high(all.filter((p) => p.y < -2.6).map((p) => Math.hypot(p.x - cx, p.z - cz)));
  assert.ok(yMin > LANDINGS.L1.y + 0.8, `lowest part ${yMin.toFixed(2)}`);
  assert.ok(rLow < 4.2, `widest below the crown ${rLow.toFixed(3)}`);
  assert.ok(high(all.filter((p) => p.y < -7).map((p) => Math.abs(p.x))) < ESCALATOR_BANDS.inner[1]![0], 'inside the F2 bands');
  for (const p of all) for (const a of ARMS) {
    const [u, w] = local(p, a);
    if (u > 4.44 && u < 4.72 && p.y < -0.2) assert.ok(Math.abs(w) > 0.07, `carriage run blocked: r ${u} y ${p.y}`);
  }
  const g = Math.abs(ARMS[0]!);
  for (const p of verts(geo('discGlassPanes'))) if (p.y < -0.005) { const [u, w] = local(p, g); if (u > 0) assert.ok(Math.abs(w) > DG.slotHalf, 'glass in a slot'); }
});

test('doors: they close the opening, clear the gangway when open and never touch the fixed glass', () => {
  const g = geo('discGlassPanes'), moving = (i: number): boolean => new V().fromBufferAttribute(g.getAttribute('aSpin'), i).length() > 0;
  const span = (door: number): number[] => posed(g, new V(0, door, 1)).filter((_, i) => moving(i)).map((p) => Math.abs(Math.atan2(p.x - cx, cz - p.z)));
  const shut = span(0), open = span(doorAngle(1));
  assert.ok(low(shut) * DG.leafR < 0.05, 'the leaves meet');
  assert.ok(high(shut) > (DG.doorHalfDeg * Math.PI) / 180 - 0.012, 'and reach the jambs');
  assert.ok(Math.sin(low(open)) * DG.leafR > 1.2, `clear width ${(2 * Math.sin(low(open)) * DG.leafR).toFixed(2)}`);
  assert.ok(high(open) < Math.PI / 4 - 0.02, 'parked short of the arm station');
  // when open, nothing below head height stands in the way through
  for (const p of [...statics, ...posed(geo('discGlassMachine'), new V(0, doorAngle(1), 1))]) {
    if (p.z < cz && Math.abs(p.x) < 1.15 && p.y > 0.03) assert.ok(p.y > 2.3, `in the doorway: ${p.toArray().map((n) => n.toFixed(2))}`);
  }
  for (const v of verts(enclosureSill())) assert.ok(Math.hypot(v.x - cx, v.z - cz) > DISC.r + 0.04 && v.y < 1e-6, 'threshold clear of the disc');
});

test('gearing: door gear and racks, reduction, chain and weights agree', () => {
  assert.equal(M.door.teeth % 2, 0, 'a tooth stands at the top and the bottom at once');
  assert.ok(Math.abs(M.gears.distance - Math.hypot(M.shaft.r - M.chain.x, M.shaft.y - M.chain.yTop)) < 1e-9);
  // the loop closes, and every link is one pitch long
  const L = M.chain.links * M.chain.pitch;
  for (let s = 0; s < L; s += 0.0137) {
    const a = chainPoint(s), b = chainPoint(s + 1e-4);
    assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - 1e-4) < 1e-7, `chain breaks at ${s}`);
  }
  // both gears of a pair never overlap: walk them through a tooth and test the outlines
  const pin = gearOutline(M.gears.pinion, M.gears.m), wh = gearOutline(M.gears.wheel, M.gears.m), D = M.gears.distance;
  const inside = (p: readonly [number, number], poly: readonly (readonly [number, number])[]): number => {
    let c = false, d = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x0, y0] = poly[j]!, [x1, y1] = poly[i]!;
      if ((y1 > p[1]) !== (y0 > p[1]) && p[0] < ((x0 - x1) * (p[1] - y1)) / (y0 - y1) + x1) c = !c;
      const t = Math.max(0, Math.min(1, ((p[0] - x0) * (x1 - x0) + (p[1] - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)));
      d = Math.min(d, Math.hypot(p[0] - x0 - t * (x1 - x0), p[1] - y0 - t * (y1 - y0)));
    }
    return c ? d : 0;
  };
  let bite = 0;
  for (let k = 0; k < 12; k++) {
    const t = (k / 12) * ((2 * Math.PI) / M.gears.pinion), u = Math.PI + Math.PI / M.gears.wheel - (t * M.gears.pinion) / M.gears.wheel;
    const rot = (p: readonly [number, number], a: number, x: number): [number, number] => [x + p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
    const A = pin.map((p) => rot(p, t, 0)), B = wh.map((p) => rot(p, u, D));
    for (const p of A) bite = Math.max(bite, inside(p, B));
    for (const p of B) bite = Math.max(bite, inside(p, A));
  }
  assert.ok(bite < 0.0012, `teeth overlap by ${(bite * 1000).toFixed(2)} mm`);
  // weights: low while docked, high while away, between their sprockets
  const h = M.weight.height / 2 + 0.08;
  assert.ok(chainWeightY(DISC.topY) - h > M.chain.yBottom + 0.13 && chainWeightY(DISC.bottomY) + h < M.chain.yTop - 0.2);
  assert.ok(chainWeightY(-10) > chainWeightY(0), 'rises as the disc sinks');
});

test('clamps: open they let the lug through, closed they hold it', () => {
  const g = geo('discGlassMachine'), idx = Array.from({ length: g.getAttribute('position').count }, (_, i) => i).filter((i) => g.getAttribute('aSpin').getZ(i) !== 0 || g.getAttribute('aLift').getZ(i) !== 0);
  assert.ok(idx.length > 0);
  const near = (s: number): Array<[number, number, number]> => { const p = posed(g, new V(0, 0, s)); return idx.map((i): [number, number, number] => { const q = p[i]!, [u, w] = local(q, ARMS[0]!); return [u, q.y, w]; }).filter(([u]) => u > 3); };
  const head = M.lug.headR;
  assert.ok(near(0).every(([u, y, w]) => Math.hypot(u - M.lug.r, w) > head + 0.01 || y > M.lug.y + 0.1), 'open: nothing over the lug');
  const shut = near(1), under = shut.filter(([, y, w]) => Math.abs(w) < head - 0.005 && y < M.lug.y - 0.025);
  assert.ok(under.some(([, , w]) => w > 0) && under.some(([, , w]) => w < 0), 'a claw under each side of the head');
  const pin = low(shut.filter(([, y, w]) => Math.abs(w) < 0.02 && y > M.lug.y - 0.02).map(([, y]) => y));
  assert.ok(Math.abs(pin - M.lug.y) < 0.002, `pin seated at ${pin}`);
});

test('ropes: from the crown, inside the tube, to the mast ropes', () => {
  assert.ok(M.ropeR + 0.0105 < DISC.wellR && M.ropeR > DISC_BARRIER.r + 0.07 && M.ropeR + 0.0105 < DG.r - 0.08 - 0.03);
  assert.ok(M.anchorY + 0.03 < M.shaft.y - 0.3, 'sockets stop short of the sheaves when docked');
  assert.ok(Math.abs(M.shaft.r - M.sheaveR - M.ropeR) < 1e-9, 'the free span hangs plumb off the inner sheave');
  assert.ok(Math.abs(M.outerSheaveR + M.sheaveR - (MEGA_LIFT.r + MEGA_LIFT.top.radial / 2 + LIFT_DETAIL.ropeOut)) < 1e-9, 'in line with the mast ropes');
});

test('budget', () => {
  build.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.geometry) console.log(`     ${m.name}: ${Math.round((m.geometry.getAttribute('position').count / 3) * (m.count ?? 1))}`); });
  console.log(`     ${build.stats.calls} draw calls, ${Math.round(build.stats.triangles)} triangles`);
  assert.ok(build.stats.calls <= 8 && build.stats.triangles < 420000);
});

console.log(`\n${passed} tests passed`);
