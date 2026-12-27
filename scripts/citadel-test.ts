// The citadel of the Restored station: rock, ground, the Great Lock's doors and stages, the garden tunnel, and what every space builds. No browser.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { CITADEL, PORTALS, SHELTER, TOWER } from '../src/layoutMetro';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { groundY, inRegion } from '../src/player/regions';
import { citadelAim } from '../src/world/metro/shelter/citadel/aim';
import { citadelPlace, citadelRegions, citadelState, ZONE_IDS } from '../src/world/metro/shelter/citadel/plan';
import { CHAIN, DOORS, FEET, HALLS, T, ceilingY, tunnelPath } from '../src/world/metro/shelter/greatLock/plan';
import { greatLock, LOCK_TIMING, type Act } from '../src/world/metro/shelter/greatLock/state';
import { ROOMS, VILLAGE, shelterRegions } from '../src/world/metro/shelter/plan';
import { CX, CZ } from '../src/world/metro/shelter/tower/plan';
import { WR } from '../src/world/metro/shelter/wings/plan';
import { wingDoors } from '../src/world/metro/shelter/wings/state';
import { BAL, F, FROM_ABOVE, FROM_GARDEN, G, TO_STREET, at, go, opens, press, route, throughLock, until, walk } from './citadel/through';

assert.ok(VILLAGE, 'the citadel is the Restored station\u2019s');
let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const DT = 1 / 30, FAR = new Vector3(0, 0, 10), L = CITADEL.line;
const calm = (): void => { for (const id of CHAIN) assert.ok(id === 'd6' || greatLock.doors[id].shut || greatLock.doors[CHAIN[CHAIN.indexOf(id) + 1]!].shut, `${id} and the next door are both off their seats`); };
const tick = (s: number, p: Vector3): void => { for (let i = 0; i < Math.max(1, Math.round(s / DT)); i++) { updateMetroRuntime(DT, p); calm(); } };
const fresh = (): void => { greatLock.reset(); greatLock.cycles = 0; tick(0.1, FAR); };

test('rock: at least 0.55 m between every new space and everything else, clear of the bores and the dorm tower; stairs of 30 degrees or less', () => {
  type B = readonly [string, number, number, number, number, number, number]; const H = HALLS, W = CITADEL, old: B[] = [];
  for (const r of Object.values(ROOMS)) old.push([r.id, r.x0, r.x1, r.z0, r.z1, F - 0.3, F + (r.id === 'spine' ? 5.3 : r.h)]); for (const r of Object.values(WR)) old.push([`wing.${r.id}`, r.x0, r.x1, r.z0, r.z1, r.y - (r.id === 'cinema' ? 1.7 : 0.3), r.y + r.h]);
  const V = W.vault, box = (n: string, id: keyof typeof H): B => [n, H[id].x0, H[id].x1, H[id].z0, H[id].z1, H[id].y - 0.4, H[id].y + H[id].h];
  const news: B[] = [['lock', V.x0, V.x1, V.z0, V.z1, F - 0.4, F + 12], ['nooks', 70, 98.6, 31.85, 33.4, F - 0.3, F + 2.6], ['well', 63, 69.6, 47, 49.4, G - 0.3, F], ['head', 24.6, 31, 47, 49.4, G - 0.3, F - 0.35], ['tunnel', 30.6, 63.6, 46.8, 52.8, G - 0.3, G + 2.55], box('life', 'life'), box('cave', 'cave'), ['homes W', 65, 68, -14, 20, F + 3.4, F + 6.5], ['homes E', 102, 105, -14, 20, F + 3.4, F + 6.5], ['lane', 64.2, 70.4, 18.8, 20.4, F - 0.3, F + 2.6], box('goods', 'goods'), box('store', 'store'), box('arch', 'arch')];
  const joined = new Set(['head|airlock', 'well|lock', 'life|generator', 'cave|goods', 'cave|arch', 'cave|lane', 'homes W|cave', 'homes E|cave', 'goods|store', 'lock|arch', 'well|tunnel', 'head|tunnel', 'homes W|lane', 'homes E|goods', 'lock|nooks', 'nooks|arch']);
  const gap = (a: B, b: B): number => Math.max(a[1] - b[2], b[1] - a[2], a[3] - b[4], b[3] - a[4], a[5] - b[6], b[5] - a[6]);
  for (const [i, a] of news.entries()) for (const b of [...old, ...news.slice(i + 1)]) if (!joined.has(`${a[0]}|${b[0]}`) && !joined.has(`${b[0]}|${a[0]}`)) assert.ok(gap(a, b) > 0.545, `${a[0]} and ${b[0]}: ${gap(a, b).toFixed(2)} m`);
  for (const n of news) { for (const b of PORTALS) for (let s = 0; s < 340; s += 1) { const x = b.centre[0] - b.facing[0] * s, z = b.centre[2] - b.facing[1] * s, h = Math.hypot(Math.max(n[1] - x, 0, x - n[2]), Math.max(n[3] - z, 0, z - n[4])) - 2.5, v = Math.max(b.bedY - n[6], n[5] - b.bedY - 5.5); assert.ok(Math.max(h, v) > 2, `${n[0]} meets a ${b.line} bore`); }
    assert.ok(Math.max(Math.hypot(Math.max(n[1] - CX, 0, CX - n[2]), Math.max(n[3] - CZ, 0, CZ - n[4])) - 21.2, n[5] - TOWER.topY - TOWER.domeH) > 1.2, `${n[0]} meets the dorm tower`); }
  for (const [n, [, , , a, b, y0, y1]] of Object.entries(W.stairs)) assert.ok((Math.atan(Math.abs(y1 - y0) / Math.abs(b - a)) * 180) / Math.PI <= 30, `${n} is too steep`);
  assert.ok((V.x1 - V.x0) * (V.z1 - V.z0) >= 600 && ceilingY(85, 45.4) >= 9);
});
test('headroom: nobody on the balcony, the landings or the stairs has the vault nearer than 2 m over their feet', () => {
  const S = CITADEL.stairs; for (const [x, z, y] of [[65.3, 57, BAL], [69, 57, BAL], [65.3, 54.9, BAL], [66.4 - 0.9, 57.3, BAL], [76.9, 56.8, F + 3.36]] as const) assert.ok(F + ceilingY(x, z) - y > 2, `(${x}, ${z}): ${(F + ceilingY(x, z) - y).toFixed(2)}`);
  for (let t = 0; t <= 1; t += 0.05) { const [, a, h, x0, x1, y0, y1] = S.deep1; for (const z of [a - h + 0.4, a + h - 0.4]) assert.ok(F + ceilingY(x0 + (x1 - x0) * t, z) - (y0 + (y1 - y0) * t) > 2); }
});
test('every spot of floor in the citadel, the refuge and East Street leads to every other with the doors open', () => {
  for (const d of Object.values(greatLock.doors)) d.set(true); wingDoors.vault01 = 1; const S = 0.1, regs = shelterRegions().filter((r) => r.y < F + 7 && r.y > F - 8 && r.xMax > -14 && r.zMax < 58.5 && !(r.xMin > 25 && r.xMax < 42 && r.y < F - 0.5 && r.xMax < 30)), key = (i: number, j: number, y: number): string => `${i},${j},${Math.round(y / 0.35)}`;
  const all = new Map<string, readonly [number, number, number]>(), grid = new Map<string, typeof regs>(); for (const r of regs) { if (r.when && !r.when()) continue; for (let a = Math.floor(r.xMin / 4); a <= r.xMax / 4; a++) for (let b = Math.floor(r.zMin / 4); b <= r.zMax / 4; b++) { const k = `${a},${b}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(r); } for (let i = Math.ceil(r.xMin / S); i <= r.xMax / S; i++) for (let j = Math.ceil(r.zMin / S); j <= r.zMax / S; j++) if (inRegion(r, i * S, j * S)) { const y = groundY(r, i * S, j * S); all.set(key(i, j, y), [i, j, y]); } }
  const near = (i: number, j: number, y: number): Array<readonly [number, number, number]> => (grid.get(`${Math.floor((i * S) / 4)},${Math.floor((j * S) / 4)}`) ?? []).filter((r) => inRegion(r, i * S, j * S)).map((r) => groundY(r, i * S, j * S)).filter((h) => Math.abs(h - y) < 0.35).map((h) => [i, j, h] as const);
  const seen = new Set<string>(), first = near(600, 424, F)[0]!, stack = [first]; seen.add(key(...first)); while (stack.length) { const [i, j, h] = stack.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const n of near(i + a, j + b, h)) { const k = key(...n); if (!seen.has(k)) { seen.add(k); stack.push(n); } } }
  const lost = [...all].filter(([k, [, , y]]) => !seen.has(k) && y > F - 7.5).map(([, [i, j, y]]) => `(${(i * S).toFixed(1)}, ${(y - F).toFixed(1)}, ${(j * S).toFixed(1)})`); wingDoors.reset(); fresh(); console.log(`     ${all.size} spots, ${lost.length} cut off`); assert.deepEqual(lost.slice(0, 10), []);
});

test('the garden tunnel: from the hidden door down, round both bends and up to the landing, and back', () => { fresh(); const p = route(at(27.37, 52.6, F), FROM_GARDEN, 'garden to landing'); route(p, [...FROM_GARDEN].reverse(), 'and back'); for (const [x, z] of tunnelPath()) assert.ok(heightAt(x, z, T.y) !== null, `hole in the tunnel floor at ${x.toFixed(1)}`); });
test('the Deep Way comes down over the balcony to the same landing, and goes up again', () => { const p = route(at(66.4, 60, BAL), FROM_ABOVE, 'down'); route(p, [...FROM_ABOVE].reverse(), 'up'); go(at(66.4, 56, BAL), [66.4, 70, BAL], 'on into the Deep Way'); });
test('shut, every door of the Lock is a wall from both sides', () => {
  fresh(); for (const d of Object.values(DOORS)) { const m = (d.p0 + d.p1) / 2; for (const s of [-1, 1]) { const a: readonly [number, number] = d.axis === 'x' ? [m + s * 1.1, d.at] : [d.at, m + s * 1.1], b: readonly [number, number] = d.axis === 'x' ? [m - s * 1.1, d.at] : [d.at, m - s * 1.1], q = walk(at(a[0], a[1], F), b), n = d.axis === 'x' ? q.x - m : q.z - m; assert.ok(n * s > 0.25, `through ${d.id} from ${s > 0 ? 'high' : 'low'} side`); } }
});
test('all of it by hand, once: garden, tunnel, nine presses of E, Main Street; the first door is home again behind them', () => { fresh(); let p = route(at(27.37, 52.6, F), FROM_GARDEN, 'in'); p = throughLock(p, tick); assert.equal(greatLock.cycles, 1); p = route(p, TO_STREET, 'to Main Street'); tick(8, p); for (const id of CHAIN) assert.ok(greatLock.doors[id].shut, `${id} stands open`); });
test('from above too', () => { fresh(); route(throughLock(route(at(66.4, 60, BAL), FROM_ABOVE, 'down'), tick), TO_STREET, 'to Main Street'); });
test('the second time every stage starts by itself, and E still starts it sooner', () => {
  fresh(); greatLock.cycles = 1; let p = at(75.6, L, F); tick(0.1, p); assert.ok(press(p, 'd1')); opens(tick, p, 'd1'); let clock = 0; const t2 = (s: number, q: Vector3): void => { clock += s; tick(s, q); };
  p = go(p, [84.6, L, F], 'in'); opens(t2, p, 'd2'); for (const [x, d] of [[88.6, 'd3'], [92.4, 'd4'], [96.8, 'd5']] as const) { p = go(p, [x, L, F], `stage at ${x}`); opens(t2, p, d); } p = go(p, [101, L, F], 'dressing'); p = go(p, [102.6, 47.2, F], 'to the door'); opens(t2, p, 'd6'); p = go(p, [102.6, 43, F], 'out'); t2(0.1, p); assert.equal(greatLock.cycles, 2); console.log(`     ${clock.toFixed(0)} s of doors and washing`); assert.ok(clock < 40);
  fresh(); greatLock.cycles = 1; greatLock.stage_({ done: ['boots', 'suit', 'bag'] }); greatLock.held = false; p = at(88.6, L, F); tick(DT, p); assert.ok(greatLock.run.scan.on || greatLock.run.scan.asked);
});
test('the arch is red without boots, coat or bag, says which, lets them go back, and is green when they have done it', () => {
  for (const skip of ['boots', 'suit', 'bag'] as const) {
    fresh(); greatLock.stage_({ done: (['boots', 'suit', 'bag'] as const).filter((j) => j !== skip) }); greatLock.held = false; let p = at(84.9, L, F); tick(0.2, p); assert.ok(greatLock.doors.d2.shut, 'the arch\u2019s door opened by itself'); assert.ok(press(p, 'd2')); opens(tick, p, 'd2'); p = go(p, [88.6, L, F], 'under it'); tick(0.1, p); assert.ok(press(p, 'scan')); until(tick, p, () => greatLock.verdict !== 'none', 'verdict'); assert.equal(greatLock.verdict, 'red'); assert.equal(greatLock.words(), { boots: 'boots', suit: 'coat', bag: 'bag' }[skip]);
    assert.equal(citadelAim.prompt('lock:d3').can, false); assert.match(citadelAim.prompt('lock:d3').text, /Not yet/); opens(tick, p, 'd2'); p = go(p, [84.9, L, F], 'back out'); p = go(p, [skip === 'bag' ? 84.9 : 81.6, skip === 'boots' ? 49.2 : 51.2, F], 'back'); tick(0.1, p); assert.ok(press(p, skip)); p = go(p, [84.9, L, F], 'to the arch again'); until(tick, p, () => greatLock.doors.d2.shut || greatLock.doors.d2.phase === 'open', 'settled'); opens(tick, p, 'd2'); p = go(p, [88.6, L, F], 'under it again'); tick(0.1, p); assert.ok(press(p, 'scan')); until(tick, p, () => greatLock.verdict !== 'none', 'verdict'); assert.equal(greatLock.verdict, 'green'); opens(tick, p, 'd3');
  }
});
test('from every stage there is a way on and a way back', () => {
  const X = [0, 82.4, 88.6, 92.4, 96.8, 101.8] as const, wash = { 2: 'scan', 3: 'air', 4: 'water', 5: 'clothes' } as const;
  for (const s of [1, 2, 3, 4, 5] as const) {
    fresh(); const z = s === 5 ? 47.6 : L, p = at(X[s], z, F); tick(0.1, p); const back = at(s === 5 ? 100.4 : X[s] - (s === 1 ? 3 : 0.6), L, F); tick(0.1, back); assert.ok(press(back, CHAIN[s - 1]!), `stage ${s}: no way back`); opens(tick, back, CHAIN[s - 1]!); const [ax] = [walk(back, [DOORS[CHAIN[s - 1]!].p0 - 0.9, L]).x]; assert.ok(ax < DOORS[CHAIN[s - 1]!].p0, `stage ${s}: could not go back`);
    fresh(); greatLock.stage_({ done: ['boots', 'suit', 'bag', ...([2, 3, 4, 5] as const).filter((q) => q <= s).map((q) => wash[q])], verdict: s >= 2 ? 'green' : 'none' }); greatLock.held = false; const on = CHAIN[s]!, q = s === 5 ? at(101.9, 47.2, F) : at(X[s] + (s === 1 ? 2.4 : 0.7), L, F); tick(DT, q); if (greatLock.doors[on].shut) assert.ok(press(q, on), `stage ${s}: no way on`); opens(tick, q, on);
  }
});
test('nobody is shut in a door, and nobody is stuck in one that has shut', () => {
  for (const id of Object.keys(DOORS) as Array<keyof typeof DOORS>) { fresh(); const d = DOORS[id], m = (d.p0 + d.p1) / 2, door = greatLock.doors[id]; door.set(true); const mid = d.axis === 'x' ? new Vector3(m, F, d.at) : new Vector3(d.at, F, m); tick(25, mid); assert.ok(door.passable, `${id} shut on somebody`); door.set(false); for (const s of [-1, 1]) { const to: readonly [number, number] = d.axis === 'x' ? [m + s, d.at] : [d.at, m + s], q = walk(mid, to); assert.ok(Math.hypot(q.x - to[0], q.z - to[1]) < 0.1, `${id}: stuck in the doorway`); } }
});
test('one-way doors: from the dirty side they ask for the wash, from the clean side they open and shut behind you', () => {
  for (const [id, dirty, clean] of [['exit', [27.37, 46.3], [27.37, 43.2]], ['out', [73.6, 46.6], [73.6, 43.8]]] as const) {
    fresh(); let p = at(dirty[0], dirty[1], F); tick(0.2, p); assert.equal(press(p, id), false, `${id} opened from the dirty side`); assert.match(citadelAim.prompt(`lock:${id}`).text, id === 'exit' ? /tunnel/ : /wash/); tick(6, p); assert.ok(Math.abs(walk(p, [clean[0], clean[1]]).z - dirty[1]) < 1.5, `through ${id} from the dirty side`);
    p = at(clean[0], clean[1], F); tick(0.2, p); assert.ok(press(p, id)); opens(tick, p, id); p = go(p, [dirty[0], dirty[1] + 0.15, F], `out by ${id}`); until(tick, p, () => greatLock.doors[id].shut, `${id} shuts behind them`, 4);
  }
});
test('20,000 steps and presses at random: never two neighbouring doors off their seats, never out of the hall but by a door', () => {
  fresh(); let s = 7; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }, acts: readonly Act[] = [...CHAIN, 'boots', 'suit', 'bag', 'scan', 'air', 'water', 'clothes', 'out', 'exit'], been = new Set<number>(); let p = at(82, L, F), heading = 0;
  for (let i = 0; i < 20000; i++) { if (rnd() < 0.04) heading = (rnd() - 0.35) * 3; p = resolve(p, new Vector3(p.x + Math.cos(heading) * 0.12, p.y, p.z + (L - p.z) * 0.05 + Math.sin(heading) * 0.12)); if (rnd() < 0.2) citadelAim.press(`lock:${acts[Math.floor(rnd() * acts.length)]!}`, p); tick(DT, p); if (greatLock.stage !== null) been.add(greatLock.stage); if (greatLock.stage === 6 && rnd() < 0.02) p = at(82, L, F); }
  assert.ok([1, 2, 3, 4, 5].every((q) => been.has(q)), `only saw stages ${[...been]}`); console.log(`     ${greatLock.cycles} whole washes on the way`);
});
test('until a space stands, its shutter is a wall; the camera knows which space it is in', () => {
  fresh(); for (const id of ZONE_IDS) citadelState.built[id] = false;
  try { assert.ok(walk(at(62, 42.4, F), [70, 42.4]).x < 63.8); assert.ok(walk(at(66.4, 60, BAL), [66.4, 55]).z > 57.5); assert.ok(walk(at(23.6, 48.2, F), [34, 48.2]).x < 25); assert.ok(walk(at(85, 40, F), [85, 26]).z > 30.8); } finally { for (const id of ZONE_IDS) citadelState.built[id] = true; }
  for (const [x, y, z, want] of [[70, 1.7, 40, 'lock'], [66.4, 8.2, 56, 'lock'], [92.4, 1.7, 49.4, 'lock'], [47, -1.8, 51.4, 'tunnel'], [28, -1.2, 48.2, 'tunnel'], [85, 1.7, 32.6, 'lock'], [85, 1.7, 26, 'cave'], [85, -5.5, 3, 'cave'], [140, -5.5, 2.5, 'store'], [0, 1.7, 0, 'life'], [40, 1.7, 42, null], [120, 1.7, 42.4, null]] as const) assert.equal(citadelPlace({ x, y: F + y, z }), want, `(${x}, ${y}, ${z})`);
});
test('furniture stands in its room and leaves every doorway a metre free', () => {
  for (const [r, set] of Object.entries(FEET)) { const h = HALLS[r as keyof typeof FEET]; for (const [n, k] of Object.entries(set as Record<string, { x0: number; x1: number; z0: number; z1: number }>)) { assert.ok(k.x0 >= h.x0 - 1e-6 && k.x1 <= h.x1 + 1e-6 && k.z0 >= h.z0 - 1e-6 && k.z1 <= h.z1 + 1e-6, `${r}.${n} leaves its room`); for (const d of Object.values(DOORS)) { const [a0, a1, b0, b1] = d.axis === 'x' ? [d.p0 - 1, d.p1 + 1, d.at - d.w / 2, d.at + d.w / 2] : [d.at - d.w / 2, d.at + d.w / 2, d.p0 - 1, d.p1 + 1]; assert.ok(k.x1 <= a0 || k.x0 >= a1 || k.z1 <= b0 || k.z0 >= b1, `${r}.${n} stands before ${d.id}`); } } }
});
{ const n = 4000, p = at(82, L, F), t0 = performance.now(); for (let i = 0; i < n; i++) resolve(p, new Vector3(p.x + 0.07, p.y, p.z + 0.03)); console.log(`     resolve(): ${(((performance.now() - t0) / n) * 1000).toFixed(1)} microseconds a step, ${citadelRegions().length} regions of the citadel`); }
void SHELTER; void PLAYER; void LOCK_TIMING; void G;
if (process.argv.includes('--nav')) { console.log(`\n${passed} citadel checks passed (ground only)`); process.exit(0); }

// ---- what is built -----------------------------------------------------------------------------------------------------------------------------
{
  const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
  const { BUILDERS } = await import('../src/world/metro/shelter/citadel/zones'), { buildZonePiece } = await import('../src/world/metro/shelter/citadel/make'), { ZONE_BOX } = await import('../src/world/metro/shelter/citadel/plan');
  const MOST = { tunnel: 0.25e6, lock: 0.9e6, life: 0.8e6, cave: 1.3e6, store: 0.7e6 } as const, sizes: string[] = [];
  for (const z of ZONE_IDS) {
    const { PIECES } = await BUILDERS[z](), b = ZONE_BOX[z]; let tris = 0, draws = 0;
    for (const [id, d] of Object.entries(PIECES)) {
      const p = buildZonePiece(id, d, false), pos = p.room.position; assert.ok(pos.every(Number.isFinite) && p.many.every((m) => m.matrices.every(Number.isFinite) && m.geo.position.every(Number.isFinite)), `${id}: broken numbers`); assert.ok(!d.host || PIECES[d.host], `${id}: no such host`);
      if (!d.host) for (let i = 0; i < pos.length; i += 3) assert.ok(pos[i]! > b.x0 - 4.5 && pos[i]! < b.x1 + 1 && pos[i + 1]! > b.y0 - 4 && pos[i + 1]! < b.y1 + 1 && pos[i + 2]! > b.z0 - 3.6 && pos[i + 2]! < b.z1 + 1, `${id}: something at (${pos[i]!.toFixed(1)}, ${(pos[i + 1]! - F).toFixed(1)}, ${pos[i + 2]!.toFixed(1)}) is outside its space`);
      tris += p.room.index.length / 3 + (p.print?.index.length ?? 0) / 3 + p.many.reduce((n, m) => n + (m.geo.index.length / 3) * (m.matrices.length / 16), 0); draws += 1 + (p.print ? 1 : 0) + p.many.length;
    }
    assert.ok(tris < MOST[z], `${z}: ${tris} triangles`); sizes.push(`${z} ${(tris / 1e3).toFixed(0)} thousand in ${draws} draws`);
  }
  test('every piece of every space builds: finite, inside its space, lit by a host that exists, within its triangle budget', () => undefined); console.log(`     ${sizes.join('; ')}`);
  const { buildLocalPiece, buildWingPiece } = await import('../src/world/metro/shelter/wings/build'), { WING_PIECES, inHinge } = await import('../src/world/metro/shelter/wings/pieceList');
  test('the wings are the same pieces, 38.3 m further east; the siding and the parts that hang on the vault\u2019s hinge are not moved', () => { for (const id of Object.values(WING_PIECES).flat()) { const a = buildLocalPiece(id).room.position, w = buildWingPiece(id).room.position, dx = id.startsWith('siding') || inHinge(id) ? 0 : CITADEL.shift; assert.equal(a.length, w.length); for (let i = 0; i < a.length; i += 299 * 3) assert.ok(Math.abs(w[i]! - a[i]! - dx) < 1e-3 && w[i + 1] === a[i + 1] && w[i + 2] === a[i + 2], id); } });
  const { dayAt, daylight } = await import('../src/world/metro/shelter/daylight/state');
  test('the indoor day: smooth all the way round, noon neutral and brightest, evening amber; a drill puts it out', () => { let was = { ...dayAt(0) }; for (let h = 0; h <= 24.0001; h += 0.02) { const d = dayAt(h); assert.ok(Math.abs(d.level - was.level) < 0.02, `a jump at ${h.toFixed(2)}`); was = { ...d }; } assert.ok(Math.abs(dayAt(24).level - dayAt(0).level) < 1e-9 && dayAt(12).level === 1); const e = dayAt(18).colour; assert.ok(e[0] > 1.5 * e[1] && e[1] > 1.5 * e[2]); const n = dayAt(12).colour; assert.ok(n[2] / n[0] > 0.88 && n[2] <= n[0]); daylight.stage('noon'); daylight.update(0, 1); assert.ok(daylight.uniform.value.x < 0.09); daylight.update(0, 0); assert.equal(daylight.uniform.value.x, 1); });
}
console.log(`\n${passed} citadel checks passed`);
