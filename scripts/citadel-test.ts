// The citadel of the Restored station: rock, ground, the Great Lock's doors and stages, the garden tunnel, and what every space builds. No browser.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { CITADEL, PORTALS, SHELTER, TOWER } from '../src/layoutMetro';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { walkStep } from '../src/player/walk';
import { shelter } from '../src/world/metro/shelter/control';
import { groundY, inRegion } from '../src/player/regions';
import { citadelAim } from '../src/world/metro/shelter/citadel/aim';
import { deepSec } from '../src/world/metro/shelter/deepSec/state';
import { citadelPlace, citadelRegions, citadelState, ZONE_IDS } from '../src/world/metro/shelter/citadel/plan';
import { STATION, inPool, POOL, PRIV, PRIVS, tunnelZ, CHAIN, DOORS, FEET, HALLS, T, ceilingY, tunnelPath } from '../src/world/metro/shelter/greatLock/plan';
import { greatLock, lockPosture, LOCK_TIMING, type Act } from '../src/world/metro/shelter/greatLock/state';
import { ROOMS, VILLAGE, shelterRegions } from '../src/world/metro/shelter/plan';
import { CX, CZ } from '../src/world/metro/shelter/tower/plan';
import { WR } from '../src/world/metro/shelter/wings/plan';
import { wingDoors } from '../src/world/metro/shelter/wings/state';
import { SWIM, aimed as findTargetAt, eyeOf, leave, BAL, F, FROM_ABOVE, FROM_GARDEN, G, TO_STREET, at, go, opens, press, route, throughLock, until, walk } from './citadel/through';

assert.ok(VILLAGE, 'the citadel is the Restored station\u2019s');
let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const DT = 1 / 30, FAR = new Vector3(0, 0, 10), L = CITADEL.line;
const calm = (): void => { const D = greatLock.doors; assert.ok(D.trap.shut || D.out.shut, 'both doors of the steel room are open'); assert.ok(D.dry.shut || (D.d1.shut && D.d2.shut), 'the dry door is open with another'); for (const id of CHAIN) assert.ok(id === 'd6' || greatLock.doors[id].shut || greatLock.doors[CHAIN[CHAIN.indexOf(id) + 1]!].shut, `${id} and the next door are both off their seats`); };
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
  for (const d of Object.values(greatLock.doors)) d.set(true); for (const d of Object.values(deepSec.doors)) d.set(true); wingDoors.vault01 = 1; const S = 0.1, regs = shelterRegions().filter((r) => r.y < F + 7 && r.y > F - 8 && r.xMax > -14 && r.zMax < 58.5 && !(r.xMin > 25 && r.xMax < 42 && r.y < F - 0.5 && r.xMax < 30)), key = (i: number, j: number, y: number): string => `${i},${j},${Math.round(y / 0.35)}`;
  const all = new Map<string, readonly [number, number, number]>(), grid = new Map<string, typeof regs>(); for (const r of regs) { if (r.when && !r.when()) continue; for (let a = Math.floor(r.xMin / 4); a <= r.xMax / 4; a++) for (let b = Math.floor(r.zMin / 4); b <= r.zMax / 4; b++) { const k = `${a},${b}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(r); } for (let i = Math.ceil(r.xMin / S); i <= r.xMax / S; i++) for (let j = Math.ceil(r.zMin / S); j <= r.zMax / S; j++) if (inRegion(r, i * S, j * S)) { const y = groundY(r, i * S, j * S); all.set(key(i, j, y), [i, j, y]); } }
  const near = (i: number, j: number, y: number): Array<readonly [number, number, number]> => (grid.get(`${Math.floor((i * S) / 4)},${Math.floor((j * S) / 4)}`) ?? []).filter((r) => inRegion(r, i * S, j * S)).map((r) => groundY(r, i * S, j * S)).filter((h) => Math.abs(h - y) < 0.35).map((h) => [i, j, h] as const);
  const seen = new Set<string>(), first = near(600, 424, F)[0]!, stack = [first]; seen.add(key(...first)); while (stack.length) { const [i, j, h] = stack.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const n of near(i + a, j + b, h)) { const k = key(...n); if (!seen.has(k)) { seen.add(k); stack.push(n); } } }
  const lost = [...all].filter(([k, [, , y]]) => !seen.has(k) && y > F - 7.5).map(([, [i, j, y]]) => `(${(i * S).toFixed(1)}, ${(y - F).toFixed(1)}, ${(j * S).toFixed(1)})`); wingDoors.reset(); deepSec.reset(); fresh(); console.log(`     ${all.size} spots, ${lost.length} cut off`); assert.deepEqual(lost.slice(0, 10), []);
});

test('water: slower the deeper, under for two to six seconds and only beneath the dip, never kept there; the eye comes up again', () => {
  fresh(); const P = POOL; let p = at(79.0, 46.6, F), under = 0, secs = 0; const seen: number[] = [];
  for (let i = 0; i < 4000 && p.x < 85.8; i++) { const q = lockPosture(p), v = PLAYER.walkSpeed * (q?.pace ?? 1); seen.push(v); p = resolve(p, new Vector3(p.x + v * DT, p.y, p.z)); secs += DT; const eye = Math.min(p.y + PLAYER.eyeHeight, q?.head ?? 99); if (eye < P.face) { under += DT; assert.ok(p.x > P.hood[0] - 0.6 && p.x < P.hood[1] + 0.6); } else assert.ok(p.x < P.hood[0] || p.x > P.hood[1], 'the eye is in the tiles'); }
  assert.ok(p.x > 85.75, `stuck at ${p.x.toFixed(2)}`); assert.ok(under > 1.8 && under < 6, `${under.toFixed(1)} s under`); assert.ok(Math.min(...seen) < 0.5 * PLAYER.walkSpeed); console.log(`     ${secs.toFixed(1)} s in the channel, ${under.toFixed(1)} s of them under`);
  assert.equal(lockPosture(at(70, 40, F)), null); assert.equal(lockPosture(at(40, tunnelZ(40), G)), null);
});
test('the squeeze: seven metres, one person wide, head down; from anywhere in the tunnel a walk ahead goes in and comes out, both ways', () => {
  const [a, b, h, top] = CITADEL.tunnel.squeeze; assert.ok(b - a === 7 && h * 2 <= 0.7 && top <= 1.62); for (const z of [-0.3, 0.3]) assert.equal(heightAt((a + b) / 2, tunnelZ((a + b) / 2) + z, G), null, 'too wide');
  for (const dir of [1, -1]) for (const off of [-0.75, -0.4, 0, 0.4, 0.75]) { let p = at(dir > 0 ? 53.6 : 63.2, 48.2 + off, G), t = 0; const v = new Vector3(), vel = { x: 0, z: 0 }; for (; t < 40 && dir * (dir > 0 ? 62.8 - p.x : p.x - 53.8) * dir > 0; t += DT) { const q = lockPosture(p), s = PLAYER.walkSpeed * (q?.pace ?? 1); if (q?.roll && p.x > a && p.x < b) assert.ok(q.head! <= G + top - 0.1 && q.pace <= 0.51); walkStep(p, vel, { x: dir * s, z: q?.line === undefined ? 0 : Math.max(-0.8, Math.min(0.8, (q.line - p.z) * 4)) * s }, DT, v); } assert.ok(t < 25, `stuck at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) from ${off}`); }
  for (let x = a - 1; x <= b + 1; x += 0.05) for (const z of [-0.09, 0, 0.09]) { const p = new Vector3(x, G, tunnelZ(x) + z); for (const d of [-0.05, 0.05]) assert.ok(Math.abs(resolve(p, new Vector3(x + d, G, tunnelZ(x + d) + z)).x - x) > 0.02, `stuck at ${x.toFixed(2)}`); }
});
test('the dry door opens only after the check, from the check\u2019s side; from the dirty side never', () => {
  fresh(); let p = at(82.5, 51.4, F); tick(0.2, p); assert.equal(press(p, 'dry'), false); assert.match(citadelAim.prompt('lock:dry').text, /other side/); p = at(84.5, 51.4, F); tick(0.2, p); assert.equal(press(p, 'dry'), false); assert.match(citadelAim.prompt('lock:dry').text, /After the check/); assert.ok(walk(p, [82, 51.4]).x > 83.7);
  p = at(85.05, 51.4, F); tick(0.1, p); assert.ok(press(p, 'check')); until(tick, p, () => greatLock.run.check.done, 'checked'); until(tick, p, () => greatLock.doors.d2.phase === 'open', 'the way on opens'); p = at(84.5, 51.4, F); assert.equal(press(p, 'dry'), false, 'with the arch\u2019s door open'); until(tick, p, () => greatLock.doors.d2.shut, 'shut again', 12); assert.ok(press(p, 'dry')); opens(tick, p, 'dry'); p = go(p, [82.6, 51.4, F], 'out to fetch the stretcher'); p = go(p, [84.6, 51.4, F], 'and in with it');
});
test('the steel room: one door at a time, it looks before it lets out, and whoever changes their mind can go back', () => {
  fresh(); let p = at(73.6, 46.6, F); tick(0.2, p); assert.equal(press(p, 'out'), false, 'out opened from the landing'); assert.match(citadelAim.prompt('lock:out').text, /wash/); p = at(73.6, 40, F); tick(0.1, p); p = leave(p, tick); until(tick, p, () => greatLock.doors.out.shut, 'shuts behind them'); assert.ok(greatLock.run.trap.t01 === 0);
  fresh(); p = go(at(73.6, 40, F), [73.6, 41.8, F], 'again'); tick(0.1, p); assert.ok(press(p, 'trap')); opens(tick, p, 'trap'); p = go(p, [73.6, 44.2, F], 'in'); until(tick, p, () => greatLock.doors.trap.shut, 'shut'); p = at(73.6, 44.1, F); assert.ok(press(p, 'trap')); opens(tick, p, 'trap'); go(p, [73.6, 41.6, F], 'out the way they came');
  fresh(); p = at(73.6, 41.9, F); tick(0.1, p); assert.ok(press(p, 'trap')); opens(tick, p, 'trap'); p = go(p, [73.6, 44.2, F], 'in'); tick(60, p); assert.ok(greatLock.run.trap.done); if (greatLock.doors.out.shut) assert.ok(press(p, 'out'), 'after a minute the way out will not open'); opens(tick, p, 'out');
});
test('milky glass: its button and nothing else, both ways, room by room; leaving, washing and a drill leave it as it is', () => {
  fresh(); for (const id of PRIVS) { const { at: [x, , z], ry } = PRIV[id]; let p = at(id === 'check' ? x + 1.1 : x - 0.25, id === 'check' ? z : z + 1.2, F); void ry; tick(0.1, p); assert.ok(!greatLock.priv[id]); const E = (): boolean => { const eye = eyeOf(p), t = findTargetAt(p, x, F + PRIV[id].at[1], z); assert.deepEqual(t, { kind: 'citadel', id: `lock:priv.${id}` }, `${id}: ${JSON.stringify(t)}`); void eye; return citadelAim.press(`lock:priv.${id}`, p); };
    assert.match(citadelAim.prompt(`lock:priv.${id}`).text, /Frost/); assert.ok(E()); assert.equal(greatLock.frost01[id], 0); tick(0.5, p); assert.ok(greatLock.frost01[id] > 0.3 && greatLock.frost01[id] < 0.7); tick(1.2, p); assert.equal(greatLock.frost01[id], 1); assert.ok(PRIVS.every((q) => greatLock.priv[q] === (q === id))); tick(30, FAR); shelter.toggle(); tick(20, FAR); assert.ok(greatLock.priv[id], `${id} cleared by itself`); shelter.toggle(); tick(20, FAR); tick(0.1, p); assert.ok(greatLock.priv[id]); assert.ok(E()); tick(1.3, p); assert.equal(greatLock.frost01[id], 0); }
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
  p = go(p, [79.0, L, F], 'in'); t2(1, p); p = route(p, SWIM, 'through the water'); opens(t2, p, 'd2'); p = go(p, [85.7, L, F], 'to the arch'); for (const [x, d] of [[88.6, 'd3'], [92.4, 'd4'], [96.8, 'd5']] as const) { p = go(p, [x, L, F], `stage at ${x}`); opens(t2, p, d); } p = go(p, [101, L, F], 'dressing'); p = go(p, [102.6, 47.2, F], 'to the door'); opens(t2, p, 'd6'); p = go(p, [102.6, 43, F], 'out'); t2(0.1, p); assert.equal(greatLock.cycles, 2); console.log(`     ${clock.toFixed(0)} s of doors and washing`); assert.ok(clock < 50);
  fresh(); greatLock.cycles = 1; greatLock.stage_({ done: ['boots', 'suit', 'bag'] }); greatLock.held = false; p = at(88.6, L, F); tick(DT, p); assert.ok(greatLock.run.scan.on || greatLock.run.scan.asked);
});
test('the arch is red without boots, coat or bag, says which, lets them go back, and is green when they have done it', () => {
  for (const skip of ['boots', 'suit', 'bag'] as const) {
    fresh(); greatLock.stage_({ done: (['boots', 'suit', 'bag'] as const).filter((j) => j !== skip), }); greatLock.run.check.done = true; greatLock.held = false; let p = at(85.6, L, F); tick(0.2, p); assert.ok(greatLock.doors.d2.shut, 'the arch\u2019s door opened by itself'); assert.ok(press(p, 'd2')); opens(tick, p, 'd2'); p = go(p, [88.6, L, F], 'under it'); tick(0.1, p); assert.ok(press(p, 'scan')); until(tick, p, () => greatLock.verdict !== 'none', 'verdict'); assert.equal(greatLock.verdict, 'red'); assert.equal(greatLock.words(), { boots: 'boots', suit: 'coat', bag: 'bag' }[skip]);
    assert.equal(citadelAim.prompt('lock:d3').can, false); assert.match(citadelAim.prompt('lock:d3').text, /Not yet/); opens(tick, p, 'd2'); p = route(p, [[85.6, L, F], [85.0, 51.4, F]], 'back out'); until(tick, p, () => greatLock.doors.d2.shut, 'shut behind them'); assert.ok(press(p, 'dry')); opens(tick, p, 'dry'); p = go(p, [82.6, 51.2, F], 'back dry'); until(tick, p, () => greatLock.doors.dry.shut, 'and locked behind them'); assert.equal(press(p, 'dry'), false); p = go(p, [skip === 'suit' ? 80.2 : skip === 'bag' ? 82.05 : 81.4, skip === 'boots' ? 50.2 : 51.2, F], 'back'); tick(0.1, p); assert.ok(press(p, skip)); tick(3.2, p); p = route(p, SWIM, 'through the water again'); p = go(p, [85.7, L, F], 'to the arch again'); tick(0.1, p); assert.ok(press(p, 'd2')); opens(tick, p, 'd2'); p = go(p, [88.6, L, F], 'under it again'); tick(0.1, p); assert.ok(press(p, 'scan')); until(tick, p, () => greatLock.verdict !== 'none', 'verdict'); assert.equal(greatLock.verdict, 'green'); opens(tick, p, 'd3');
  }
});
test('from every stage there is a way on and a way back', () => {
  const X = [0, 85.4, 88.6, 92.4, 96.8, 101.8] as const, wash = { 2: 'scan', 3: 'air', 4: 'water', 5: 'clothes' } as const;
  for (const s of [1, 2, 3, 4, 5] as const) {
    fresh(); const z = s === 5 ? 47.6 : L, p = s === 1 ? at(79.1, L, F) : at(X[s], z, F); tick(0.1, p); const back = at(s === 5 ? 100.4 : s === 1 ? 79.1 : X[s] - 0.6, L, F); tick(0.1, back); assert.ok(press(back, CHAIN[s - 1]!), `stage ${s}: no way back`); opens(tick, back, CHAIN[s - 1]!); const [ax] = [walk(back, [DOORS[CHAIN[s - 1]!].p0 - 0.9, L]).x]; assert.ok(ax < DOORS[CHAIN[s - 1]!].p0, `stage ${s}: could not go back`);
    fresh(); greatLock.stage_({ done: ['boots', 'suit', 'bag', 'check', ...([2, 3, 4, 5] as const).filter((q) => q <= s).map((q) => wash[q])], verdict: s >= 2 ? 'green' : 'none' }); greatLock.held = false; const on = CHAIN[s]!, q = s === 5 ? at(101.9, 47.2, F) : at(X[s] + (s === 1 ? 0.3 : 0.7), L, F); tick(DT, q); if (greatLock.doors[on].shut) assert.ok(press(q, on), `stage ${s}: no way on`); opens(tick, q, on);
  }
});
test('nobody is shut in a door, and nobody is stuck in one that has shut', () => {
  for (const id of Object.keys(DOORS) as Array<keyof typeof DOORS>) { fresh(); const d = DOORS[id], m = (d.p0 + d.p1) / 2, door = greatLock.doors[id]; door.set(true); const mid = d.axis === 'x' ? new Vector3(m, F, d.at) : new Vector3(d.at, F, m); tick(25, mid); assert.ok(door.passable, `${id} shut on somebody`); door.set(false); for (const s of [-1, 1]) { const to: readonly [number, number] = d.axis === 'x' ? [m + s, d.at] : [d.at, m + s], q = walk(mid, to); assert.ok(Math.hypot(q.x - to[0], q.z - to[1]) < 0.1, `${id}: stuck in the doorway`); } }
});
test('one-way doors: from the dirty side they ask for the wash, from the clean side they open and shut behind you', () => {
  for (const [id, dirty, clean] of [['exit', [27.37, 46.3], [27.37, 43.2]]] as const) {
    fresh(); let p = at(dirty[0], dirty[1], F); tick(0.2, p); assert.equal(press(p, id), false, `${id} opened from the dirty side`); assert.match(citadelAim.prompt(`lock:${id}`).text, id === 'exit' ? /tunnel/ : /wash/); tick(6, p); assert.ok(Math.abs(walk(p, [clean[0], clean[1]]).z - dirty[1]) < 1.5, `through ${id} from the dirty side`);
    p = at(clean[0], clean[1], F); tick(0.2, p); assert.ok(press(p, id)); opens(tick, p, id); p = go(p, [dirty[0], dirty[1] + 0.15, F], `out by ${id}`); until(tick, p, () => greatLock.doors[id].shut, `${id} shuts behind them`, 4);
  }
});
test('30,000 steps and presses at random: never two neighbouring doors off their seats, never out of the hall but by a door', () => {
  fresh(); let s = 7; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }, acts: readonly Act[] = [...CHAIN, 'check', 'dry', 'trap', 'priv.check', 'priv.dress', 'boots', 'suit', 'bag', 'scan', 'air', 'water', 'clothes', 'out', 'exit'], been = new Set<number>(), where = (a: Act): readonly [number, number, number] => { const d = DOORS[a as keyof typeof DOORS]; return a.startsWith('priv.') ? PRIV[a.slice(5) as keyof typeof PRIV].at : d ? (d.axis === 'x' ? [(d.p0 + d.p1) / 2, 1.3, d.at] : [d.at, 1.3, (d.p0 + d.p1) / 2]) : STATION[a as keyof typeof STATION]; }; let p = at(79.1, L, F), heading = 0, odd = 0;
  const lean = (q: Vector3): readonly [number, number] => { const s = greatLock.stage; if (greatLock.trapped || (s === 6 && Math.abs(q.x - 73.6) < 1)) return [73.6, i % 900 < 600 ? 47 : 41]; if (s === 2 && greatLock.verdict === 'red') return [85, L]; if (s === 5) return greatLock.run.clothes.done ? (Math.abs(q.x - 102.6) > 0.3 ? [102.6, 47.4] : [102.6, 42]) : [101.6, 51]; if (s !== 1) return [q.x + 1, L]; const lack = greatLock.missing.length > 0; if (greatLock.checking) return lack && q.z > 48.3 && greatLock.run.check.done ? (Math.abs(q.z - 51.4) > 0.25 ? [84.6, 51.4] : [82.5, 51.4]) : q.z < 48.3 ? [85.8, 48.8] : i % 2400 < 1500 ? [84.6, 51.4] : [87, L]; if (lack && !inPool(q) && q.z > 47.2) return ([[80.2, 51.2], [82.0, 51.2], [81.4, 50.2]] as const)[Math.floor(i / 120) % 3]!; return inPool(q) || q.z < 47 ? [86, 46.6] : q.x > 79.3 ? [79, 50.3] : [78.85, 46.6]; }; let i = 0;
  for (; i < 30000; i++) { if (rnd() < 0.04) heading = rnd() * 6.283; const [tx, tz] = lean(p), l = Math.hypot(tx - p.x, tz - p.z) || 1; p = resolve(p, new Vector3(p.x + 0.09 * (tx - p.x) / l + Math.cos(heading) * 0.06, p.y, p.z + 0.09 * (tz - p.z) / l + Math.sin(heading) * 0.06)); if (rnd() < 0.2) { const [x, h, z] = where(greatLock.checking && rnd() < 0.4 ? 'dry' : acts[Math.floor(rnd() * acts.length)]!), t = findTargetAt(p, x, F + h, z); if (t?.kind === 'citadel') citadelAim.press(t.id, p); } tick(DT, p); if (greatLock.trapped) odd |= 1; if (greatLock.doors.dry.open01 > 0) odd |= 2; if (greatLock.stage !== null) been.add(greatLock.stage); if (greatLock.stage === 6 && !greatLock.trapped && greatLock.doors.trap.shut && rnd() < (Math.abs(p.x - 73.6) < 1.5 ? 0.002 : 0.02)) p = rnd() < 0.6 ? at(73.6, 41.8, F) : at(79.1, L, F); else if (greatLock.stage === 0 && rnd() < 0.02) p = at(79.1, L, F); }
  assert.equal(odd, 3, 'never saw the steel room or the dry door open');
  assert.ok([1, 2, 3, 4, 5].every((q) => been.has(q)), `only saw stages ${[...been]}`); console.log(`     ${greatLock.cycles} whole washes on the way`);
});
test('until a space stands, its shutter is a wall; the camera knows which space it is in', () => {
  fresh(); for (const id of ZONE_IDS) citadelState.built[id] = false;
  try { assert.ok(walk(at(62, 42.4, F), [70, 42.4]).x < 63.8); assert.ok(walk(at(66.4, 60, BAL), [66.4, 55]).z > 57.5); assert.ok(walk(at(23.6, 48.2, F), [34, 48.2]).x < 25); assert.ok(walk(at(85, 40, F), [85, 26]).z > 30.8); } finally { for (const id of ZONE_IDS) citadelState.built[id] = true; }
  for (const [x, y, z, want] of [[70, 1.7, 40, 'lock'], [66.4, 8.2, 56, 'lock'], [92.4, 1.7, 49.4, 'lock'], [47, -1.8, 51.4, 'tunnel'], [28, -1.2, 48.2, 'tunnel'], [82.4, -0.7, 46.6, 'lock'], [85, 1.7, 32.6, 'lock'], [85, 1.7, 26, 'cave'], [85, -5.5, 3, 'cave'], [140, -5.5, 2.5, 'store'], [0, 1.7, 0, 'life'], [40, 1.7, 42, null], [120, 1.7, 42.4, null]] as const) assert.equal(citadelPlace({ x, y: F + y, z }), want, `(${x}, ${y}, ${z})`);
});
test('furniture stands in its room and leaves every doorway a metre free', () => {
  for (const [r, set] of Object.entries(FEET)) { const h = HALLS[r as keyof typeof FEET]; for (const [n, k] of Object.entries(set as Record<string, { x0: number; x1: number; z0: number; z1: number }>)) { assert.ok(k.x0 >= h.x0 - 1e-6 && k.x1 <= h.x1 + 1e-6 && k.z0 >= h.z0 - 1e-6 && k.z1 <= h.z1 + 1e-6, `${r}.${n} leaves its room`); for (const d of Object.values(DOORS)) { const [a0, a1, b0, b1] = d.axis === 'x' ? [d.p0 - 1, d.p1 + 1, d.at - d.w / 2, d.at + d.w / 2] : [d.at - d.w / 2, d.at + d.w / 2, d.p0 - 1, d.p1 + 1]; assert.ok(k.x1 <= a0 || k.x0 >= a1 || k.z1 <= b0 || k.z0 >= b1, `${r}.${n} stands before ${d.id}`); } } }
});
{ const n = 4000, p = at(79.1, L, F), t0 = performance.now(); for (let i = 0; i < n; i++) resolve(p, new Vector3(p.x + 0.07, p.y, p.z + 0.03)); console.log(`     resolve(): ${(((performance.now() - t0) / n) * 1000).toFixed(1)} microseconds a step, ${citadelRegions().length} regions of the citadel`); }
void SHELTER; void PLAYER; void LOCK_TIMING; void G;
if (process.argv.includes('--nav')) { console.log(`\n${passed} citadel checks passed (ground only)`); process.exit(0); }

// ---- what is built -----------------------------------------------------------------------------------------------------------------------------
{
  const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
  const { BUILDERS } = await import('../src/world/metro/shelter/citadel/zones'), { buildZonePiece } = await import('../src/world/metro/shelter/citadel/make'), { ZONE_BOX } = await import('../src/world/metro/shelter/citadel/plan');
  const MOST = { deepStart: 0.2e6, deepEnd: 0.2e6, tunnel: 0.25e6, lock: 0.9e6, life: 0.8e6, cave: 1.35e6, store: 3.2e6 } as const, sizes: string[] = [];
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
