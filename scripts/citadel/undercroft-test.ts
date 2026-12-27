// The Undercroft without a browser: its size, its ground, its clock, and what its builders make. tsx scripts/citadel/undercroft-test.ts
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CITADEL } from '../../src/layoutMetro';
import { metroDynamicRegions } from '../../src/metro/runtime';
import { heightAt, setDynamicRegions } from '../../src/player/navigation';
import { BLOW, TowerClock, blows, handsAt } from '../../src/world/metro/shelter/undercroft/clock';
import { CAVE } from '../../src/world/metro/shelter/undercroft/patterns';
import { K, NOOK, NOOKS, P, STALLS, T1, T2, T3, V, cavePlace } from '../../src/world/metro/shelter/undercroft/plan';
import { SKY, SPRINGING, vault } from '../../src/world/metro/shelter/undercroft/shape';
import { CAVE_VIEWS } from '../../src/world/metro/shelter/undercroft/views';
import { ALL, HOME_BY_LANE_D, WHOLE_WAY } from './undercroft-route';
import { at, route } from './through';

let passed = 0; const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); }; setDynamicRegions(metroDynamicRegions);
test('a cave over 20 m high with 45 m of view, three terraces a side', () => { assert.ok(SKY.y - P > 20, `${(SKY.y - P).toFixed(1)} m to the rim`); assert.ok(K.z1 - K.z0 >= 45); assert.deepEqual([T1, T2, T3].map((y) => Math.round((y - P) * 10) / 10), [3.6, 7.2, 10.8]); let low = 1e9; for (let i = 0; i < 200; i++) for (let j = 40; j <= 100; j += 5) { const { p } = vault(i / 200, j / 100); low = Math.min(low, p[1]); } assert.ok(low > T3 + 3, 'the rock starts over the highest homes'); assert.ok(SPRINGING.foot < T3 + 3.4); });
test('nooks 3 to 8: low, and looking out over something big', () => { assert.equal(NOOKS.length, 6); assert.ok(NOOK.h <= 2.4 && NOOK.h >= 2.1); for (const n of NOOKS) { const dx = Math.sin(n.ry), dz = Math.cos(n.ry); assert.ok(heightAt(n.x - dx * 0.8, n.z - dz * 0.8, n.y) !== null, `${n.id} can be stepped into`); assert.ok(cavePlace({ x: n.x - dx, y: n.y + 1.2, z: n.z - dz }), n.id); assert.ok(n.y > P + 3, `${n.id} looks down on the piazza`); } });
test('market: bread, produce, cloth, repairs (and tea)', () => { for (const t of ['bread', 'garden', 'cloth', 'mend', 'tea']) assert.ok(STALLS.some((s) => s[3] === t), t); });
test('on foot: down both stairs, round every terrace on both sides, every nook, the spring, out by lane D', () => { let p = at(85, 27, T2); for (const [n, stops] of ALL) p = route(p, stops, n); p = route(p, HOME_BY_LANE_D, 'out by lane D'); assert.ok(p.x < 64, 'in the homes\u2019 own lane'); let far = 0, q = new Vector3(85, T2, 27); for (const s of WHOLE_WAY) { far += Math.hypot(s[0] - q.x, s[1] - q.z); q = new Vector3(s[0], s[2], s[1]); } console.log(`     ${WHOLE_WAY.length} stops, ${far.toFixed(0)} m`); });
test('every fixed camera stands in the cave or in its arch, where somebody could stand (or sit)', () => { for (const [n, v] of Object.entries(CAVE_VIEWS)) { const [x, y, z] = v.position; assert.ok(cavePlace({ x, y, z }), n); assert.ok([1.0, 1.25, 1.36, 1.6, 1.7, 1.75].some((h) => { const g = heightAt(x, z, y - h); return g !== null && Math.abs(g + h - y) < 0.2; }) || n === 'croftnook', `${n} floats`); } });
test('clock tower: 12 to 15 m, hands and blows by the indoor day', () => {
  assert.ok(V.tower[3] >= 12 && V.tower[3] <= 15); assert.deepEqual([6, 9, 12, 15, 18, 21].map(blows), [6, 9, 12, 3, 6, 9]); assert.ok(Math.abs(handsAt(15).hour - Math.PI / 2) < 1e-9 && handsAt(15).minute === 0); assert.ok(Math.abs(handsAt(6.5).minute - Math.PI) < 1e-9);
  const c = new TowerClock(), DAY = 24 / 1200; let h = 5; const heard: number[] = []; for (let t = 0; t < 1200; t += 1 / 30) { const n = c.struck; h = (h + DAY / 30) % 24; c.update(1 / 30, h); if (c.struck > n) heard.push(c.count); } assert.deepEqual(heard, [6, 9, 12, 3, 6, 9], 'one indoor day'); assert.ok(blows(12) * BLOW < 30, 'noon is over before anybody minds');
  const q = new TowerClock(); let g = 9; q.update(1 / 60, g); for (let i = 0; i < 240; i++) { g += 9 / 240; q.update(1 / 60, g); } assert.equal(q.struck, 0, 'sent round by the J key it holds its tongue'); for (let i = 0; i < 60; i++) q.update(1 / 60, 18); assert.equal(q.struck, 1); assert.equal(q.count, 6);
  const s = new TowerClock(); for (let i = 0; i < 600; i++) s.update(1 / 60, 12); assert.equal(s.struck, 0, 'standing still at noon it does not strike for ever');
});
const ink: unknown = new Proxy(() => undefined, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'canvas' ? { width: 1, height: 1 } : () => ink), set: () => true, apply: () => ink }); (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
const { PIECES } = await import('../../src/world/metro/shelter/undercroft/build'), { buildZonePiece } = await import('../../src/world/metro/shelter/citadel/make');
test('what is built: within budget, no light leaks in the stone, curtains at homes and nooks', () => {
  let tris = 0, cloth = 0; for (const [id, d] of Object.entries(PIECES)) { const p = buildZonePiece(id, d, false), own = p.room.index.length / 3 + p.many.reduce((a, m) => a + (m.geo.index.length / 3) * (m.matrices.length / 16), 0); tris += own; assert.ok(p.room.position.every(Number.isFinite), `${id}: a corner is nowhere`); assert.ok(p.lamps.length <= 12, id); if (id.endsWith('.cloth')) { cloth += own; assert.ok(p.many.length === 0); }
    const S = p.room.aSurf, stone = new Set<number>([CAVE.rock, CAVE.front, CAVE.paving, CAVE.ashlar, CAVE.vault, CAVE.cloth]); for (let i = 0; i < S.length; i += 4) if (stone.has(Math.floor(S[i + 2]! + 0.1))) assert.ok(S[i + 3]! <= 0.2401, `${id}: stone the bake would take for a lamp`); }
  console.log(`     ${(tris / 1e6).toFixed(2)} M triangles, ${(cloth / 1e3).toFixed(0)} k of them cloth`); assert.ok(tris < 1.6e6); assert.ok(cloth > 5e4);
});
void CITADEL; console.log(`undercroft: ${passed} passed`);
