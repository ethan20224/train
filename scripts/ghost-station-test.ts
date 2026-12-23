// Ghost Station: clearances, wall cuts, sight lines, the hidden door, navigation, visibility tiers and shader patch points. Run: npm run ghost-station-test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { findTarget } from '../src/core/interaction';
import { FLIGHTS, GHOST_STATION as G, LANDINGS, OCULUS, VOID, escalatorUnits, lightRingYs, voidRadiusAt } from '../src/layoutMetro';
import { PLAYER } from '../src/layout';
import { applyWorldUVs } from '../src/materials/library';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { buildCar } from '../src/world/metro/ghostStation/car';
import { DOOR_TIMING, EMBLEM_AT, ShelterDoor } from '../src/world/metro/ghostStation/doorState';
import { dressPlatform } from '../src/world/metro/ghostStation/dressing';
import { PropBag } from '../src/world/metro/ghostStation/bag';
import { BRACKETS, PENDANTS, ghostLightsBegin } from '../src/world/metro/ghostStation/light';
import { DOOR_AT, DOOR_DIR, EAST_X, FURNITURE, PASSAGE_LINE, WEST_X, doorPoint } from '../src/world/metro/ghostStation/plan';
import { PRINT_RECTS, PrintBag } from '../src/world/metro/ghostStation/printBag';
import { passageLining } from '../src/world/metro/ghostStation/shell';
import { ghostView } from '../src/world/metro/ghostStation/visibility';
import { DOOR_CUT, GRILLE_CUT, splitWall } from '../src/world/metro/ghostStation/wallCuts';
import type { MetroMaterials } from '../src/world/metro/materials';
import { buildVoidShell } from '../src/world/metro/void';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const { cx, cz } = OCULUS;
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const rOf = (x: number, z: number): number => Math.hypot(x - cx, z - cz);
const door = new ShelterDoor();
setDynamicRegions(() => door.regions());
const Y = G.y;
/** Walk like the player: small steps, sliding along whatever is in the way. */
const walk = (from: THREE.Vector3, to: readonly [number, number]): THREE.Vector3 => {
  let p = from.clone();
  for (let i = 0; i < 4000; i++) {
    const d = V(to[0] - p.x, 0, to[1] - p.z), len = d.length(); if (len < 0.02) break;
    const r = resolve(p, p.clone().addScaledVector(d, Math.min(0.08, len) / len));
    if (r.distanceTo(p) < 1e-6) break;
    p = r;
  }
  return p;
};
const at = (p: THREE.Vector3, x: number, z: number, tol = 0.1): boolean => Math.hypot(p.x - x, p.z - z) < tol;
const run = (d: ShelterDoor, seconds: number, feet: { x: number; y: number; z: number }, look = false): void => { for (let t = 0; t < seconds; t += 1 / 60) { if (look) d.notice(); d.update(1 / 60, feet); } };

test('the station clears the void, the landing and everything built above it', () => {
  for (const x of [WEST_X, EAST_X]) assert.ok(rOf(x, G.zMin) > VOID.rWide + 0.5, `corner ${x}`);
  assert.ok(G.springY + G.rise < -3.5, 'vault crown well under the surface track beds (-1.9)');
  const { walls } = passageLining(), p = walls.getAttribute('position');
  for (let i = 0; i < p.count; i++) assert.ok(rOf(p.getX(i), p.getZ(i)) > VOID.rWide + 0.25, 'passage outside the wall');
  const z0 = DOOR_AT[1] - 0.7, z1 = DOOR_AT[1] + 0.7;
  assert.ok(z0 > LANDINGS.L1.zMin && z1 < LANDINGS.L1.zMax, 'door inside the landing');
  const ys = lightRingYs();
  assert.ok(ys.some((y) => y > G.grille.yTop && y < G.grille.yTop + 0.2) && ys.some((y) => y < G.grille.yBottom && y > G.grille.yBottom - 0.2), 'grille sits between two light rings');
});

test('the void shell is open at the grille and the door, and the leaf fills its opening', () => {
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const get = (n: string): THREE.MeshStandardMaterial => { if (!mats.has(n)) mats.set(n, new THREE.MeshStandardMaterial({ name: n })); return mats.get(n)!; };
  const lib = { get, tileSize: () => 1, applyWorldUVs } as unknown as MaterialLibrary;
  const kit = new Proxy({}, { get: (_, k) => (k === 'metersPerTile' ? new Proxy({}, { get: () => 1 }) : get(String(k))) }) as MetroMaterials;
  const shell = buildVoidShell(lib, kit), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
  const seen = { stone: 0, leaf: 0 };
  for (const [name, list] of [['stone', [shell.group.getObjectByName('metroVoidStone')!]], ['leaf', shell.ghost.leaf.children.filter((o) => o.name === 'ghostDoorStone')]] as const) for (const o of list) {
    const p = (o as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() < 1e-10) continue;
      a.add(b).add(c).divideScalar(3);
      const th = Math.atan2(a.z - cz, a.x - cx), r = rOf(a.x, a.z);
      if (r < 19 || r > 20.5) continue;
      for (const [cut, m] of [[GRILLE_CUT, 'grille'], [DOOR_CUT, 'door']] as const) {
        const inside = th > cut.a0 + 0.001 && th < cut.a1 - 0.001 && a.y > cut.y0 + 0.02 && a.y < cut.y1 - 0.02;
        if (name === 'stone') { assert.ok(!inside, `stone left in the ${m} opening at ${th.toFixed(3)}, ${a.y.toFixed(2)}`); seen.stone++; } else if (m === 'door' && inside) seen.leaf++;
      }
    }
  }
  assert.ok(seen.stone > 1000 && seen.leaf > 40, 'both were looked at');
  assert.ok(shell.ghost.shutter.visible, 'opening is closed until the station exists');
  // every other wall span is untouched
  assert.deepEqual(splitWall(3, 3.06, -8), { wall: [[3, 3.06]], leaf: null });
  assert.deepEqual(splitWall(G.door.azimuth - 0.01, G.door.azimuth + 0.01, -5).wall.length, 1);
});

test('the grille can be seen from F1 on the way down and from F2 at the top of the way up', () => {
  const g = V(G.axisX, (G.grille.yBottom + G.grille.yTop) / 2, cz + VOID.rWide * Math.sin(G.grille.azimuth));
  const clear = (eye: THREE.Vector3): boolean => {
    for (let k = 0; k < 0.97; k += 0.002) {
      const p = eye.clone().lerp(g, k);
      if (p.z > LANDINGS.L1.zMin && p.z < LANDINGS.L1.zMax && p.y < Y && p.y > Y - 0.75) return false;
      if (p.y > OCULUS.slabUnderY ? rOf(p.x, p.z) > OCULUS.r : rOf(p.x, p.z) > voidRadiusAt(p.y) - 0.02) return false;
    }
    return true;
  };
  const eye = (flight: 'F1' | 'F2', dir: 'down' | 'up', side: 1 | -1, z: number): THREE.Vector3 => {
    const u = escalatorUnits().find((q) => q.flight === flight && q.dir === dir && Math.sign(q.across) === side)!, f = FLIGHTS.find((q) => q.id === flight)!;
    return V(u.across, f.yFrom + ((z - f.from) / (f.to - f.from)) * (f.yTo - f.yFrom) + PLAYER.eyeHeight, z);
  };
  for (const side of [1, -1] as const) {
    for (let z = 70; z <= 79.8; z += 0.7) assert.ok(clear(eye('F1', 'down', side, z)), `F1 ${side} z ${z}`);
    for (let z = 77.6; z <= 79.8; z += 0.5) assert.ok(clear(eye('F2', 'up', side, z)), `F2 ${side} z ${z}`);
  }
});

test('door: waits for the station, opens to a look or a press, holds for whoever is near, then shuts', () => {
  const d = new ShelterDoor(), [x, z] = doorPoint(18.7), near = { x, y: Y, z }, far = { x: 5, y: Y, z: 81.8 };
  assert.equal(d.press(), false, 'not before the station is there');
  run(d, 3, near, true); assert.equal(d.open01, 0);
  d.ready = true;
  run(d, 3, near, false); assert.equal(d.open01, 0, 'standing there is not enough');
  run(d, 3, far, true); assert.equal(d.open01, 0, 'nor is a look from afar');
  run(d, 0.5, near, true); assert.ok(!d.isOpening); run(d, 0.5, near, true); assert.ok(d.isOpening, 'a steady look close by');
  run(d, DOOR_TIMING.travel + 0.1, near); assert.equal(d.open01, 1);
  run(d, 20, near); assert.equal(d.open01, 1, 'stays while someone is near');
  run(d, 20, { ...near, y: -20 }); assert.equal(d.open01, 0, 'shuts behind people on another level');
  assert.equal(d.press(), true); run(d, 4, near); assert.equal(d.open01, 1);
  run(d, DOOR_TIMING.hold + DOOR_TIMING.travel + 0.5, far); assert.equal(d.open01, 0);
  const [ix, iz] = doorPoint(21.6); run(d, 4, { x: ix, y: Y, z: iz }); assert.equal(d.open01, 1, 'walking up from inside is enough');
  const open = d.pose(); assert.ok(Math.abs(open.push - G.door.push) < 1e-9 && open.slide > 2 * VOID.rWide * G.door.halfAngle, 'leaf clears the opening');
  d.stage(false); let last = { push: 0, slide: 0 };
  for (d.open01 = 0; d.open01 < 1; d.open01 += 0.01) { const p = d.pose(); assert.ok(p.push >= last.push && p.slide >= last.slide && (p.slide === 0 || p.push > G.door.push - 1e-9), 'back first, then sideways'); last = p; }
});

test('a shut door is a wall; an open one leads through the passage to the platform, into the car and back', () => {
  const L1 = V(9.2, Y, 81);
  door.ready = true; door.stage(false);
  let p = walk(L1, [18.2, 81.4]);
  assert.ok(p.x > 17.6, 'the landing now reaches the wall');
  p = walk(p, doorPoint(21.5)); assert.ok(rOf(p.x, p.z) < 19.3, `shut: stopped at r ${rOf(p.x, p.z).toFixed(2)}`);
  door.stage(true);
  p = walk(p, doorPoint(19)); p = walk(p, doorPoint(G.passage.rBend)); assert.ok(rOf(p.x, p.z) > 21.7, 'through the doorway');
  door.stage(false); // it shuts behind
  p = walk(p, G.passage.bend); assert.ok(at(p, ...(G.passage.bend as [number, number])), 'along the passage');
  p = walk(p, [11.5, 97.6]); p = walk(p, [9.4, 101]); assert.ok(at(p, 9.4, 101), 'on the platform');
  const car = G.car, aisle = 5.45;
  p = walk(p, [9.4, car.doorZ[0]!]); p = walk(p, [6, car.doorZ[0]!]); p = walk(p, [aisle, car.doorZ[0]!]); assert.ok(p.x < car.xMax - 0.9, `aboard at x ${p.x.toFixed(2)}`);
  p = walk(p, [aisle, car.doorZ[1]!]); assert.ok(Math.abs(p.z - car.doorZ[1]!) < 0.1, 'down the car');
  p = walk(p, [9.4, car.doorZ[1]!]); assert.ok(at(p, 9.4, car.doorZ[1]!), 'out of the far door');
  p = walk(p, [9.4, 152.5]); assert.ok(at(p, 9.4, 152.5), 'to the north end');
  p = walk(p, [G.tunnel.x, 157]); assert.ok(p.z < G.zMax - 0.3, 'the old service way is not open yet');
  p = walk(V(9.4, Y, 150), [4, 150]); assert.ok(p.x >= G.edgeX + PLAYER.platformEdgeInset - 1e-6, 'no stepping off the platform');
  p = walk(V(9.4, Y, 98), [7.65, 90]); assert.ok(p.z > G.zMin, 'nor out of the window');
  p = walk(V(9.4, Y, 97.6), G.passage.bend); p = walk(p, doorPoint(G.passage.rBend));
  p = walk(p, doorPoint(18.5)); assert.ok(rOf(p.x, p.z) > 20.5, 'shut from inside too');
  door.stage(true); p = walk(p, doorPoint(18.7)); p = walk(p, [10, 81.5]); assert.ok(at(p, 10, 81.5), 'and out to the landing');
  door.stage(false);
});

test('only the door joins the station to the rest of the world', () => {
  for (const f of [0, LANDINGS.L2.y, -30]) for (const [x, z] of [[9.4, 110], [16, 95]] as const) { const h = heightAt(x, z, f); assert.ok(h === null || Math.abs(h - f) <= 0.6, `level ${f}`); }
  for (let z = 80.3; z < 83.4; z += 0.2) { const p = walk(V(17, Y, 81.6), [24, z]); assert.ok(rOf(p.x, p.z) <= 19.26, 'apron ends at the wall'); }
});

test('nothing solid stands where people walk, and what stands there is solid', () => {
  for (const f of FURNITURE) assert.equal(heightAt((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, Y), null, `${f.id} is solid`);
  const props = new PropBag(), prints = new PrintBag();
  dressPlatform(props, prints);
  const car = buildCar(new PrintBag(), new PrintBag());
  let bad = 0; const where: string[] = [];
  for (const g of [props.merge(), car.outer, car.inner]) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > Y + 0.25 && y < Y + 1.75 && heightAt(x, z, Y) !== null) { bad++; const w = `${x.toFixed(1)},${z.toFixed(0)}`; if (!where.includes(w)) where.push(w); } }
  }
  assert.ok(bad === 0, `${bad} vertices in walkable space: ${where.join(' | ')}`);
  for (const [x, z] of [[9.4, 100], [9.4, 128], [9.4, 145]] as const) assert.equal(heightAt(x, z, Y), Y);
});

test('drawn only from where it can be seen; the world above is hidden only from inside', () => {
  const v = (x: number, y: number, z: number, g = true, d = false, o = false): string => { const r = ghostView(V(x, y, z), g, d, o); return `${r.tier}${r.hideVoid ? ' -void' : ''}${r.hideSurface ? ' -surface' : ''}`; };
  assert.equal(v(0, 1.7, 60), 'hidden', 'hall'); assert.equal(v(0, -60, 74), 'hidden', 'cavern');
  assert.equal(v(9.2, -5, 74, false), 'hidden', 'riding, looking away'); assert.equal(v(9.2, -5, 74), 'glimpse');
  assert.equal(v(16, -8.3, 81, false, true, false), 'hidden', 'at the shut door'); assert.equal(v(16, -8.3, 81, false, true, true), 'glimpse', 'at the open door');
  assert.equal(v(9.4, -8.3, 130, false), 'inside -void -surface'); assert.equal(v(9.4, -8.3, 130, true), 'inside -surface', 'looking back at the grille'); assert.equal(v(8, -8.3, 95.5, true), 'inside');
  assert.equal(v(16.4, -8.3, 94, true, true, false), 'inside -void -surface', 'in the passage'); assert.equal(v(19.3, -8.3, 85, false, false, false), 'inside', 'near the door');
  assert.equal(v(9.4, 1.7, 130), 'hidden', 'on the island platform overhead');
});

test('E finds the emblem and nothing else does', () => {
  const st = { ready: true, shut: true, distance: (f: { x: number; y: number; z: number }) => door.distance(f) };
  const [x, z] = doorPoint(18.6), eye = V(x, Y + PLAYER.eyeHeight, z), feet = V(x, Y, z), to = V(EMBLEM_AT.x, EMBLEM_AT.y, EMBLEM_AT.z).sub(eye).normalize();
  const find = (f: THREE.Vector3, e: THREE.Vector3, d: THREE.Vector3, s = st) => findTarget(f, e, d, false, true, [], s);
  assert.deepEqual(find(feet, eye, to), { kind: 'shelterDoor' });
  assert.equal(find(feet, eye, to.clone().negate()), null, 'looking away'); assert.equal(find(feet, eye, to, { ...st, ready: false }), null); assert.equal(find(feet, eye, to, { ...st, shut: false }), null, 'already opening');
  const far = V(14, Y, 81.8), fe = V(14, Y + PLAYER.eyeHeight, 81.8); assert.equal(find(far, fe, V(EMBLEM_AT.x, EMBLEM_AT.y, EMBLEM_AT.z).sub(fe).normalize()), null, 'from across the landing');
  assert.ok(DOOR_DIR.x > 0);
});

test('lamps hang clear of heads, the car and the vault; prints do not overlap; three\'s light chunk still has our patch points', () => {
  assert.ok(BRACKETS.y - Y > 2 && PENDANTS.y - Y > 3.2 && PENDANTS.y < G.springY + G.rise - 1.5);
  assert.ok(PASSAGE_LINE.length === 4);
  const r = Object.entries(PRINT_RECTS);
  r.forEach(([n, a], i) => { assert.ok(a[0] + a[2] <= 2048 && a[1] + a[3] <= 2048, n); for (const [m, b] of r.slice(i + 1)) assert.ok(a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1], `${n} overlaps ${m}`); });
  const c = ghostLightsBegin();
  assert.ok(c.includes('ghLamp(i, vGhPos)') && !c.includes('directionalLights[') && !c.includes('hemisphereLights[') && !c.includes('pointLights[') && !c.includes('spotLights['));
});

console.log(`${passed} passed`);
