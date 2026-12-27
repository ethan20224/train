// The Life Plant without a browser: its sums, its ground, its towers taking turns, and every piece it builds. npx tsx scripts/citadel/lifeplant-figures.ts
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../../src/layout';
import { SHELTER } from '../../src/layoutMetro';
import { metroDynamicRegions } from '../../src/metro/runtime';
import { heightAt, resolve, setDynamicRegions } from '../../src/player/navigation';
import { groundY, inRegion } from '../../src/player/regions';
import { CELLS_KW, COOLING, ENDLESS, HEAT_MW, LOOP, PEOPLE, POWER, STORE, TOWERS, TURBINE_MW, TURN, USES, USE_KW, WELL, airNow, beds } from '../../src/world/metro/shelter/lifePlant/figures';
import { lines } from '../../src/world/metro/shelter/lifePlant/index';
import { INSIDE, L, MACHINES, NOOK, ROOM, STAIR, UP, lifePlace, lifeRegions } from '../../src/world/metro/shelter/lifePlant/plan';
import { ALGAE, BOARD, COLUMNS, HANDS, vaultY } from '../../src/world/metro/shelter/lifePlant/shape';

let passed = 0; const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); }, near = (a: number, b: number, e: number, m: string): void => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} against ${b}`);
const F = L.y, kg = { o2: 31.998, h2: 2.016, h2o: 18.015, co2: 44.009, c: 12.011 };

test('power: heat of the spring by hand, 9 % of it in the wires, more than is used, and the uses add up', () => {
  near(HEAT_MW, 27.132, 1e-9, 'heat (95 kg/s x 4.2 x 68 K)'); near(TURBINE_MW, 2.442, 0.001, 'turbine'); assert.equal(POWER.springMW, 2.44); near(USE_KW, USES.reduce((s, [, v]) => s + v, 0), 0, 'uses'); near(POWER.useMW, USE_KW / 1000, 0.005, 'the board and the switchboard agree'); assert.ok(POWER.useMW < POWER.springMW * 0.85, 'something in hand'); assert.ok(ENDLESS);
  const carnot = 1 - (COOLING.warmC + 273) / (WELL.hotC + 273); assert.ok(0.09 < carnot * 0.5, `9 % is modest beside Carnot's ${(carnot * 100).toFixed(0)} %`); near(COOLING.flowKgS * 4.2 * (COOLING.warmC - COOLING.coldC), (HEAT_MW - TURBINE_MW) * 1000, 1e-6, 'what is not current leaves in the cooling water'); assert.ok(COOLING.warmC < 35);
  assert.ok((WELL.hotC - 12) / (WELL.depthM / 1000) < 90, 'no more degrees per kilometre than hot-spring country has'); assert.ok(WELL.barHead > 3.7 - 1, 'pressure keeps 140 degree water liquid');
});
test('air: as much oxygen is made as is breathed; every atom that goes in comes out', () => {
  near(LOOP.oxygen, PEOPLE * 0.84, 1e-9, 'breathed'); near(LOOP.byCells + LOOP.byGreen, LOOP.oxygen, 1e-6, 'made'); near(LOOP.byGreen / LOOP.oxygen, 1 / 25, 1e-9, 'one breath in twenty-five is green');
  near(LOOP.byCells + LOOP.hydrogen, LOOP.waterSplit, LOOP.waterSplit * 1e-3, 'the cells: water = oxygen + hydrogen'); near(LOOP.toReactor + LOOP.hydrogenUsed, LOOP.waterBack + LOOP.carbon, LOOP.toReactor * 1e-3, 'the reactor: carbon dioxide + hydrogen = water + carbon');
  near(LOOP.hydrogen, LOOP.hydrogenUsed + LOOP.hydrogenLeft, 1e-6, 'hydrogen'); near(LOOP.waterSplit, LOOP.waterBack + LOOP.waterFromSpring, 1e-6, 'water'); near(LOOP.toReactor / kg.co2, LOOP.carbon / kg.c, 1e-9, 'carbon atoms'); near((LOOP.byCells / kg.o2) * 2, LOOP.waterSplit / kg.h2o, 1e-9, 'oxygen atoms'); near(LOOP.hydrogenUsed / kg.h2, LOOP.waterBack / kg.h2o, 1e-9, 'hydrogen atoms');
  assert.ok(LOOP.hydrogenLeft > 0 && LOOP.toReactor < LOOP.co2, 'nothing runs short'); near(CELLS_KW, USES[0]![1], 0.5, 'the cells\u2019 share of the current is what 50 kWh a kilogram costs'); near(STORE.kg / ((PEOPLE * 0.84) / 24), STORE.hours, 1e-9, 'store'); assert.equal(Math.round(STORE.hours), 17);
});
test('the instruments: never out of what is good to breathe, no jumps, and they fit the board', () => {
  let was = airNow(0); for (let t = 0; t < 4000; t += 0.5) { const n = airNow(t, { ...was }); assert.ok(n.o2 > 20.8 && n.o2 < 21.1 && n.co2 > 550 && n.co2 < 700 && n.springMW > n.useMW + 0.4); assert.ok(Math.abs(n.o2 - was.o2) < 0.01 && Math.abs(n.co2 - was.co2) < 3); was = n; for (const s of lines(n)) assert.equal(s.length, BOARD.cols, s); }
  assert.equal(lines(was).length, BOARD.rows);
});
test('the towers: one is always being cleaned, three take in, each comes round, no bed jumps', () => {
  const seen = new Set<number>(); let was = beds(0).load.slice(); for (let t = 0; t < TURN * TOWERS * 2; t += 0.25) { const b = beds(t); seen.add(b.cleaning); assert.ok(b.load.every((v) => v >= 0 && v <= 1)); for (let i = 0; i < 4; i++) assert.ok(Math.abs(b.load[i]! - was[i]!) < 0.02, `tower ${i + 1} at ${t} s`); was = b.load.slice(); } assert.equal(seen.size, TOWERS);
});

setDynamicRegions(metroDynamicRegions);
const walk = (from: Vector3, to: readonly [number, number]): Vector3 => { let p = from.clone(); for (let i = 0; i < 4000; i++) { const d = new Vector3(to[0] - p.x, 0, to[1] - p.z), l = d.length(); if (l < 1e-3) break; const r = resolve(p, p.clone().addScaledVector(d, Math.min(0.08, l) / l)); if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break; p = r; } return p; };
const stop = (x: number, z: number, y = F): Vector3 => { const h = heightAt(x, z, y); assert.ok(h !== null, `(${x}, ${z}) is not floor`); return new Vector3(x, h, z); };
export const TOUR: ReadonlyArray<readonly [number, number, number, string]> = [[19.8, 11, F, 'in'], [18.8, 8.2, F, 'past the stair'], [18.8, -5.6, F, 'to the board'], [10.5, -3.6, F, 'along the towers'], [1.2, -3.6, F, 'the cells'], [-6.6, -4.6, F, 'the nook'], [-6.6, -6.3, F, 'into it'], [-6.6, -4.6, F, 'out'], [-8.4, -3, F, 'to the green wall'], [-8.4, 7.6, F, 'along it'], [-3.6, 7.6, F, 'the well'], [6, 7, F, 'past Clara'], [17.4, 8.2, F, 'back to the stair'], [17.4, 10.6, F, 'at its foot'], [13.2, 10.9, F + UP, 'up'], [12.4, 11.5, F + UP, 'inside'], [3.2, 11.5, F + UP, 'to its end'], [12.4, 11.5, F + UP, 'back'], [13.2, 10.8, F + UP, 'to the door'], [17.4, 10.6, F, 'down'], [19.8, 11, F, 'out again']];
test('on foot: in by the generators\u2019 door, round everything, up to the control room and down again', () => { let p = walk(stop(22.6, 11), [19.8, 11]); assert.ok(Math.abs(p.x - 19.8) < 0.05, `the door: ended at ${p.x.toFixed(2)}`); for (const [x, z, y, n] of TOUR) { p = walk(p, [x, z]); assert.ok(Math.hypot(p.x - x, p.z - z) < 0.05 && Math.abs(p.y - y) < 0.06, `${n}: wanted (${x}, ${(y - F).toFixed(2)}, ${z}), ended at (${p.x.toFixed(2)}, ${(p.y - F).toFixed(2)}, ${p.z.toFixed(2)})`); } p = walk(p, [22.6, 11]); assert.ok(p.x > 22.5); });
test('every spot of its floor can be reached; the stair is easy; nothing stands before the door', () => {
  const S = 0.1, R = lifeRegions(), key = (i: number, j: number, y: number): string => `${i},${j},${Math.round((y - F) / 0.3)}`, all = new Map<string, readonly [number, number, number]>(); for (const r of R) for (let i = Math.ceil(r.xMin / S); i <= r.xMax / S; i++) for (let j = Math.ceil(r.zMin / S); j <= r.zMax / S; j++) if (inRegion(r, i * S, j * S)) { const y = groundY(r, i * S, j * S); all.set(key(i, j, y), [i, j, y]); }
  const seen = new Set<string>(), go = [[190, 110, F] as const] as Array<readonly [number, number, number]>; seen.add(key(...go[0]!)); while (go.length) { const [i, j, y] = go.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const r of R) if (inRegion(r, (i + a) * S, (j + b) * S)) { const h = groundY(r, (i + a) * S, (j + b) * S), k = key(i + a, j + b, h); if (Math.abs(h - y) < 0.3 && !seen.has(k)) { seen.add(k); go.push([i + a, j + b, h]); } } }
  const lost = [...all].filter(([k]) => !seen.has(k)).map(([, [i, j, y]]) => `(${(i * S).toFixed(1)}, ${(y - F).toFixed(1)}, ${(j * S).toFixed(1)})`); console.log(`     ${all.size} spots, ${lost.length} cut off`); assert.deepEqual(lost.slice(0, 8), []);
  for (const [n, k] of Object.entries(MACHINES)) assert.ok(k.x1 <= 21 - 1.5 || k.z1 <= 10.2 - 0.3 || k.z0 >= 11.8, `${n} stands before the door`); for (const [n, k] of Object.entries(INSIDE)) assert.ok(k.x0 >= ROOM.x0 && k.x1 <= ROOM.x1 && k.z0 >= ROOM.z0 && k.z1 <= ROOM.z1, `${n} leaves the control room`);
  assert.ok((Math.atan(UP / Math.abs(STAIR[4] - STAIR[3])) * 180) / Math.PI <= 30, 'the stair is too steep'); assert.ok(NOOK.h <= 2.4 && lifePlace({ x: 0, y: F + 1.7, z: 0 }) && !lifePlace({ x: 24, y: F + 1.7, z: 11 }));
  for (const c of COLUMNS) assert.ok(c.y + c.h + 0.9 < vaultY(c.z) && c.r === ALGAE.r); for (const [n, h] of Object.entries(HANDS)) assert.ok(h[0] > L.x0 && h[0] < L.x1 && h[2] > L.z0 && h[2] < L.z1, n);
});

{
  // a canvas that draws nothing: only the geometry is looked at
  const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true }); (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
  const { PIECES } = await import('../../src/world/metro/shelter/lifePlant/build'), { buildZonePiece } = await import('../../src/world/metro/shelter/citadel/make'); let tris = 0, draws = 0, bytes = 0;
  for (const [id, d] of Object.entries(PIECES)) {
    const t0 = performance.now(), p = buildZonePiece(id, d, !process.argv.includes('--quick')), pos = p.room.position, ms = performance.now() - t0; assert.ok(pos.every(Number.isFinite) && p.room.uv.every(Number.isFinite) && p.many.every((m) => m.matrices.every(Number.isFinite) && m.geo.position.every(Number.isFinite)), `${id}: broken numbers`);
    if (!d.host) for (let i = 0; i < pos.length; i += 3) { const [x, y, z] = [pos[i]!, pos[i + 1]!, pos[i + 2]!]; assert.ok(x > L.x0 - 0.05 && x < L.x1 + 0.65 && z > L.z0 - 0.05 && z < L.z1 + 0.05 && y > F - 0.4 && y < F + L.h + 0.05, `${id}: something at (${x.toFixed(2)}, ${(y - F).toFixed(2)}, ${z.toFixed(2)}) is outside the hall`); }
    const t = p.room.index.length / 3 + (p.print ? p.print.index.length / 3 : 0) + p.many.reduce((s, m) => s + ((m.geo.index.length / 3) * m.matrices.length) / 16, 0), n = 1 + (p.print ? 1 : 0) + p.many.length, v = p.volume?.data.length ?? 0; tris += t; draws += n; bytes += v; console.log(`     ${id.padEnd(16)} ${Math.round(t).toLocaleString('en-GB').padStart(9)} triangles  ${String(n).padStart(3)} draws  ${p.lamps.length} lamps  light ${(v / 1048576).toFixed(1)} MB (cells ${p.volume?.cell.toFixed(2) ?? '-'} m)  ${ms.toFixed(0)} ms`);
  }
  console.log(`     in all ${Math.round(tris).toLocaleString('en-GB')} triangles, ${draws} draws, ${(bytes / 1048576).toFixed(1)} MB of light`); test('what is built: whole numbers, inside the hall, within its budget', () => { assert.ok(tris < 800000, `${tris} triangles`); assert.ok(draws < 105, `${draws} draws`); });
}
assert.ok(PLAYER.radius && SHELTER.quarters); console.log(`\n${passed} Life Plant checks passed`);
