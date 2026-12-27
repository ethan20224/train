// The Long Store: its figures add up, its pallets are there, and every aisle can be walked. No browser: npx tsx scripts/citadel/store-test.ts
import assert from 'node:assert/strict';
import { PLAYER } from '../../src/layout';
import { CITADEL } from '../../src/layoutMetro';
import { metroDynamicRegions, updateMetroRuntime } from '../../src/metro/runtime';
import { heightAt, setDynamicRegions } from '../../src/player/navigation';
import { Vector3 } from 'three';
import { DAYS, DAY_T, KCAL, LINES, PALLET_T, PEOPLE, RATION_KG, STORES, TOTAL_T, YEARS } from '../../src/world/metro/shelter/store/figures';
import { AISLES, BAYS, CRANE, FACES, FEET, LEVELS, RACK, RACKS, S, SEALED, WIDE, craneAt, levelY, pallets, roofY, storePlace } from '../../src/world/metro/shelter/store/plan';
import { STORE_VIEWS } from '../../src/world/metro/shelter/store/views';
import { Citadel } from '../../src/world/metro/shelter/citadel/kit';
import { PIECES } from '../../src/world/metro/shelter/store/build';
import { FAR } from '../../src/world/metro/shelter/store/goods';
import { at, route, type Stop } from './through';

let passed = 0; const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
// a canvas that draws nothing: only the geometry is looked at
const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
(globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
setDynamicRegions(metroDynamicRegions); updateMetroRuntime(0.1, new Vector3(0, 0, 10));
test('stock: the lines add to the three stores and the stores to the total', () => {
  for (const i of [0, 1, 2] as const) assert.equal(LINES.reduce((a, l) => a + l.t[i], 0), [STORES.store1, STORES.store2, STORES.store3][i]); assert.equal(LINES.reduce((a, l) => a + l.t[0] + l.t[1] + l.t[2], 0), TOTAL_T); assert.equal(TOTAL_T, 10080); assert.deepEqual({ ...STORES }, { store1: 1728, store2: 4250, store3: 4102 });
});
test('it lasts more than ten years for 4,000 people at 0.68 kg a day, on enough to live on', () => { const days = TOTAL_T / ((PEOPLE * RATION_KG) / 1000); assert.equal(PEOPLE, 4000); assert.equal(RATION_KG, 0.68); assert.ok(days / 365.25 > 10); assert.equal(DAYS, Math.floor(days)); assert.equal(YEARS, 10); assert.ok(Math.abs(DAY_T - 2.72) < 1e-9); assert.ok(KCAL >= 2400 && KCAL <= 2700, `${KCAL} kcal`); console.log(`     ${TOTAL_T} t, ${DAYS} days, ${(days / 365.25).toFixed(2)} years, ${KCAL} kcal`); });
test('Store 1 is its pallets: 2,160 of them, 800 kg each, and every line has as many as the board says', () => {
  const all = pallets(); assert.equal(all.length, FACES.length * BAYS * LEVELS * WIDE); assert.equal(all.length, 2160); assert.ok(Math.abs(all.length * PALLET_T - STORES.store1) < 1e-6); for (const l of LINES) assert.ok(Math.abs(all.filter((p) => p.line === l.id).length * PALLET_T - l.t[0]) < 1e-6, l.id);
  assert.equal(all.filter((p) => p.slot).length, 2155); assert.equal(new Set(all.filter((p) => p.slot).map((p) => p.slot!.join())).size, 2155); assert.deepEqual(all.filter((p) => !p.slot).map((p) => p.on).sort(), ['crane', 'floor', 'scales', 'trolley', 'truck']);
});
test('the pallets that are drawn are the pallets that are counted, and no piece has more lamps than the light can take', () => {
  let n = 0, tris = 0; for (const [id, d] of Object.entries(PIECES)) { const k = new Citadel(id, 64, 7); k.prime(); d.build(k); assert.ok(k.lamps.length <= 12, `${id}: ${k.lamps.length} lamps`); for (const [name, e] of k.insts) { const m = e.mats.length / 16; if (name.startsWith('pallet')) n += m; if (!name.startsWith(FAR)) tris += m * (e.geo.geometry().getAttribute('position').count / 3); } tris += k.bag.geometry().getAttribute('position').count / 3; } assert.equal(n, 2160); console.log(`     ${(tris / 1e6).toFixed(2)} M triangles in all`); assert.ok(tris < 3e6);
});
test('size: at least 60 m long and 10 m clear, and everything fits under the steel', () => {
  assert.ok(S.x1 - S.x0 >= 60); for (let z = S.z0 + 1.3; z <= S.z1 - 1.3; z += 0.5) assert.ok(roofY(z) >= 10, `${z}: ${roofY(z)}`); assert.ok(levelY(LEVELS - 1) + 1.27 < CRANE.rail - 0.1, 'the crane clears the top level'); assert.ok(CRANE.rail + 1.55 + 0.3 <= roofY(CRANE.z), 'the crab clears the crown'); assert.ok(CRANE.load > PLAYER.eyeHeight + 2);
  for (const r of RACKS) assert.ok(r.z0 >= S.z0 && r.z1 <= S.z1 && r.x1 < S.x1 - 3); for (const [n, f] of Object.entries(FEET)) assert.ok(f.x0 >= S.x0 - 1e-6 && f.x1 <= S.x1 + 1e-6 && f.z0 >= S.z0 - 1e-6 && f.z1 <= S.z1 + 1e-6, n);
});
const y = S.y;
test('every aisle can be walked from end to end, there and back', () => {
  const gate: Stop[] = [[100, 2.5, y], [107.5, 2.5, y]], ends: Record<number, Stop[]> = { 1: [[108.3, 0.2, y], [108.3, -3.9, y], [111.5, -3.9, y], [114, -4.2, y], [168.4, -4.2, y]], 2: [[112, 1.0, y], [168.4, 1.0, y]], 3: [[111.4, 5.4, y], [111.4, 8.4, y], [168.4, 8.4, y]] };
  for (const a of AISLES) { const p = route(at(...([gate[0]![0], gate[0]![1], y] as const)), [...gate.slice(1), ...ends[a.n]!], `aisle ${a.n}`); route(p, [...gate, ...ends[a.n]!].reverse(), `aisle ${a.n} and back`); }
  route(at(121, 4.2, y), [[165, 4.2, y], [168.4, 4.2, y]], 'the other side of the trolley'); for (let x = RACK.x0 - 1; x <= RACK.x1 + 1; x += 0.25) for (const a of AISLES) assert.ok([a.z0 + 0.7, (a.z0 + a.z1) / 2, a.z1 - 0.7].some((z) => heightAt(x, z, y) !== null), `aisle ${a.n} is blocked at ${x}`);
});
test('to the desk, the armchair, the scales, both sealed doors', () => { route(at(107.5, 4, y), [[107.1, 6.2, y], [107.1, 8.4, y], [107.2, 10.1, y]], 'round the desk'); route(at(107.5, 2.5, y), [[108.4, 0, y], [108.4, -4.5, y], [106.6, -4.6, y]], 'to the scales'); route(at(168.4, 2.5, y), [[168.4, -0.45, y], [170.9, -0.45, y], [168.6, -0.45, y], [168.6, 5.45, y], [170.9, 5.45, y]], 'to the doors'); assert.equal(SEALED.length, 2); assert.ok(heightAt(S.x1 + 0.6, SEALED[0].z, y) === null && heightAt(S.x1 + 0.6, SEALED[1].z, y) === null, 'a sealed door is a wall'); });
test('racks are walls, people keep off the things on the floor', () => { for (const r of RACKS) assert.equal(heightAt(140, (r.z0 + r.z1) / 2, y), null); for (const [n, f] of Object.entries(FEET)) assert.equal(heightAt((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, y), null, n); });
test('the crane keeps to its stretch and never jumps; cameras stand in the store or its gate', () => { let last = craneAt(0).x; for (let t = 0; t < 400; t += 0.05) { const { x, v } = craneAt(t); assert.ok(x >= CRANE.from - 1e-6 && x <= CRANE.to + 1e-6 && v >= 0 && v <= 1.000001 && Math.abs(x - last) < 0.06, `${t}`); last = x; } for (const [n, v] of Object.entries(STORE_VIEWS)) { const [x, h, z] = v.position; assert.ok(storePlace({ x, y: h, z }) || (x > CITADEL.rooms.cave[0] && x < S.x0), n); assert.ok(heightAt(x, z, y) !== null, `${n} is not where somebody could stand`); } });
console.log(`${passed} passed`);
