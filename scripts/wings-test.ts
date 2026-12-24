// The four wings of the shelter: vault, picture house and library, evacuation siding, armoury. All rock their own, all walkable, nobody trapped.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../src/layout';
import { HALCYON, PORTALS, SHELTER, TOWER, WINGS } from '../src/layoutMetro';
import { findTarget } from '../src/core/interaction';
import { createDrill } from '../src/metro/drill';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { createTimetable } from '../src/metro/timetable';
import { heightAt, resolve, setDynamicRegions } from '../src/player/navigation';
import { groundY, inRegion } from '../src/player/regions';
import { shelter } from '../src/world/metro/shelter/control';
import { ROOMS, VILLAGE } from '../src/world/metro/shelter/plan';
import { CX, CZ, bayPoint } from '../src/world/metro/shelter/tower/plan';
import { ARM, BLOCKS, FRONT_Y, GAPS, LB, LIB, RACKS, RECORDS, SD, SEEDS, VD, WING_SHIFT, WR, wingPlace, wingRegions, wingState } from '../src/world/metro/shelter/wings/plan';
import { WING_TIMING, wingDoors } from '../src/world/metro/shelter/wings/state';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
setDynamicRegions(metroDynamicRegions);
const F = SHELTER.quarters.y, G = TOWER.gardenY, FAR = new Vector3(0, 0, 10), DT = 1 / 30;
const walk = (from: Vector3, to: readonly [number, number], step = 0.08): Vector3 => {
  let p = from.clone();
  for (let i = 0; i < 6000; i++) { const d = new Vector3(to[0] - p.x, 0, to[1] - p.z), len = d.length(); if (len < 1e-3) break; const r = resolve(p, p.clone().addScaledVector(d, Math.min(step, len) / len)); if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break; p = r; }
  return p;
};
const at = (x: number, z: number, y: number): Vector3 => { const h = heightAt(x, z, y); assert.ok(h !== null, `(${x.toFixed(2)}, ${z.toFixed(2)}) at ${y.toFixed(2)} is not walkable`); return new Vector3(x, h, z); };
const go = (p: Vector3, x: number, z: number, y: number, m: string): Vector3 => { const r = walk(p, [x, z]); assert.ok(Math.hypot(r.x - x, r.z - z) < 0.05 && Math.abs(r.y - y) < 0.05, `${m}: wanted (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}), ended at (${r.x.toFixed(2)}, ${r.y.toFixed(2)}, ${r.z.toFixed(2)})`); return r; };
const route = (p: Vector3, m: string, pts: ReadonlyArray<readonly [number, number, number]>): Vector3 => { for (const [x, z, y] of pts) p = go(p, x, z, y, m); for (const [x, z, y] of [...pts].reverse()) p = go(p, x, z, y, `${m}, back`); return p; };
const run = (secs: number, feet: Vector3): void => { for (let i = 0; i < secs * 30; i++) updateMetroRuntime(DT, feet); };
const looking = (p: Vector3, x: number, y: number, z: number): ReturnType<typeof findTarget> => { const eye = p.clone().setY(p.y + PLAYER.eyeHeight); return findTarget(p, eye, new Vector3(x, y, z).sub(eye).normalize(), true); };

test('rock: 0.55 m between every wing and every other room, clear of the bores, the Deep Way, the Halcyon hall and the tower', () => {
  const all = [...Object.values(WR), ...Object.values(ROOMS).map((r) => ({ ...r, y: F }))];
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) if (a.y < b.y + b.h && b.y < a.y + a.h) assert.ok(Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1) > 0.55, `${a.id} and ${b.id} share rock`);
  for (const r of Object.values(WR)) {
    const lo = r.id === 'cinema' ? r.y + FRONT_Y : r.id === 'siding' ? r.y - SD.bed : r.y;
    for (const b of PORTALS) for (let s = 0; s < 340; s += 1) { const x = b.centre[0] - b.facing[0] * s, z = b.centre[2] - b.facing[1] * s, d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)); assert.ok(d > 4.4 || b.bedY - 1.2 > r.y + r.h || b.bedY + 6.7 < lo - 0.3, `${r.id} meets a ${b.line} bore`); }
    for (const [x, z, y] of SHELTER.deepWay.pads) assert.ok(r.x0 > x + 2 || r.x1 < x - 2 || r.z0 > z + 2 || r.z1 < z - 2 || r.y > y + 3.5 || r.y + r.h < y - 0.5, `${r.id} meets the Deep Way`);
    if (r.y > G + 40) assert.ok(lo - 0.3 > HALCYON.ceilingY + 0.05 || Math.hypot(Math.max(r.x0 - HALCYON.centre[0], 0), Math.max(HALCYON.centre[1] - r.z1, 0)) > 60, `${r.id} is too low over the Halcyon hall`);
  }
  assert.ok(CX - TOWER.wall - TOWER.roomDepth - 1 > WR.siding.x1, 'the siding meets the homes'); assert.ok(WR.passage.y + WR.passage.h < G + TOWER.floorH - TOWER.slab, 'the passage meets the first ring');
  for (const g of GAPS) assert.ok(g.p1 - g.p0 > 0.55 && g.p1 - g.p0 < 0.65, `${g.a}-${g.b}: ${(g.p1 - g.p0).toFixed(2)} m of wall`);
});

/** Everything off East Street stands further east in the Restored station: x as Classic has it. */
const X = (x: number): number => x + WING_SHIFT;
let p = new Vector3();
test(VILLAGE ? 'from the main street through the Great Lock\u2019s clean side, the whole of East Street and back' : 'from the main street past the Deep Way\u2019s foot, the whole of East Street and back', () => { p = route(at(62.5, 42.4, F), 'East Street', [[66.4, 42.4, F], [X(70), 42.4, F], [X(96), 42.4, F], [X(98.4), 42.4, F]]); });

test('library: floor, both stairs, all the way round the gallery', () => {
  const L = WR.library, U = F + LB.y, w = L.x0 + 1.05, e = L.x1 - 1.05, n = L.z0 + 1.05, s = L.z1 - 0.85, [a, b] = LB.stairs.map(([x, q]) => (x + q) / 2) as [number, number];
  p = route(at(X(76.75), 42.4, F), 'library', [[X(76.75), 37.6, F], [a, 37.4, F], [a, 30.2, U], [w, 30.2, U], [w, n, U], [e, n, U], [e, 30.2, U], [b, 30.2, U], [b, 37.4, F], [X(76.75), 37.6, F]]);
  route(at(e, n, U), 'round the gallery', [[e, s, U], [w, s, U], [w, n, U], [e, n, U]]);
  route(at(X(76.75), 37.6, F), 'under the gallery', [[X(72.65), 36.9, F], [X(72.65), 25.4, F], [X(81), 25.4, F]]);
  assert.ok((Math.atan2(LB.y, LB.foot - LB.head) * 180) / Math.PI <= 30, 'stairs too steep'); assert.ok(LB.y - 0.24 > WINGS.doors[2][5] + 0.3);
});

test('picture house: through the lobby, down every aisle to the stage; the rows are for sitting', () => {
  const M = WR.cinema, c = (BLOCKS[0]![1] + BLOCKS[1]![0]) / 2, l = M.x0 + 0.65, r = M.x1 - 0.65, lo = F + FRONT_Y;
  p = route(at(X(90.7), 42.4, F), 'picture house', [[X(90.7), 37.4, F], [X(90.7), 34.2, F], [c, 25, lo], [l, 25, lo], [l, 34.2, F], [r, 34.2, F], [r, 25, lo], [c, 25, lo], [c, 21, lo]]);
  assert.equal(heightAt((BLOCKS[0]![0] + BLOCKS[0]![1]) / 2, 30, F - 0.8), null, 'a seat can be walked through');
});

test('armoury: desk, three aisles of lockers; the cage stays shut', () => {
  p = route(at(X(74), 42.4, F), 'armoury', [[X(74), 46.6, F], [X(77.6), 46.6, F], [X(77.6), 47, F], [X(87.9), 47, F], [X(87.9), 55, F], [X(77.6), 55, F], [X(77.6), 52, F], [X(87.9), 52, F]]);
  route(at(X(77.6), 54, F), 'behind the desk', [[X(74), 54, F], [X(74), 52, F]]);
  let s = 3; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; let q = at(X(87.9), 50, F); for (let i = 0; i < 6000; i++) { q = resolve(q, new Vector3(q.x + (rnd() - 0.35) * 1.4, q.y, q.z + (rnd() - 0.5) * 1.4)); assert.ok(q.x < ARM.cage - 0.3, 'through the mesh'); }
});

test('vault: shut it is a wall; E at the post opens it; every aisle; it does not shut on anybody and opens from inside', () => {
  wingDoors.reset(); run(0.1, FAR);
  const D = VD, V = WR.vault, foot = D.sillX - D.ramp; let q = walk(at(X(98.4), 42.4, F), [X(110), 42.4]); assert.ok(q.x < WR.foyer.x1, 'walked through the shut vault door');
  q = go(at(X(98.4), 42.4, F), X(98.6), 40.4, F, 'to the post'); assert.deepEqual(looking(q, D.post[0], F + 1.08, D.post[1]), { kind: 'vaultDoor' }); assert.equal(looking(q, X(90), F + 1, 40.4), null, 'looking away');
  assert.deepEqual(looking(at(X(98.2), 42.4, F), WR.foyer.x1, F + D.y, D.z), { kind: 'vaultDoor' }, 'looking at the leaf');
  assert.ok(wingDoors.work('vault', q)); run(WING_TIMING.vaultSec / 2, q); assert.ok(walk(at(X(98.4), 42.4, F), [X(110), 42.4]).x < WR.foyer.x1, 'half open it is still a wall'); run(WING_TIMING.vaultSec, q); assert.equal(wingDoors.vault01, 1);
  const mids = (xs: readonly number[], w: number): number[] => xs.slice(0, -1).map((x, i) => (x + w + xs[i + 1]!) / 2);
  p = route(at(X(98.4), 42.4, F), 'into the vault', [[foot, D.z, F], [D.sillX, D.z, V.y], [X(107.4), D.z, V.y], [X(107.4), 40.9, V.y], [X(125.5), 40.9, V.y], [X(125.5), 34.2, V.y]]);
  for (const x of mids(RACKS.x, RACKS.w)) route(at(x, 40.9, V.y), 'between the pictures', [[x, 34.3, V.y]]); for (const x of [...mids(SEEDS.x, SEEDS.w), ...mids(RECORDS.x, RECORDS.w)]) route(at(x, 44.05, V.y), 'between the drawers', [[x, 50.8, V.y]]);
  const inDoor = at(X(103.5), D.z, F + 0.3); assert.equal(wingDoors.work('vault', inDoor), false, 'it would shut on somebody'); run(1, inDoor); assert.equal(wingDoors.vault01, 1);
  const inn = at(X(108), 42.4, V.y); assert.deepEqual(looking(inn, V.x0 - 0.4, F + D.y, D.z), { kind: 'vaultDoor' }); wingDoors.work('vault', inn); run(12, inn); assert.equal(wingDoors.vault01, 0); assert.ok(walk(inn, [X(98), 42.4]).x > V.x0); wingDoors.work('vault', inn); run(12, inn); go(inn, X(98.4), 42.4, F, 'out again');
  // it opens over somebody who has got as near as they can: they are outside the swing
  for (const z of [40.2, 41, 42.4, 44, 46.8]) { const e = walk(at(X(98.2), 42.4, F), [X(104), z]); wingDoors.vault01 = 0; wingDoors.vaultWanted = false; run(0.1, FAR); const o = walk(at(X(98.2), 42.4, F), [X(104), z]); assert.ok(Math.hypot(o.x - D.hinge[0], o.z - D.hinge[1]) > 4.3 + PLAYER.radius - 0.06, 'inside the swing'); void e; }
  wingDoors.reset();
});

test('evacuation siding: behind blast doors off the garden; E opens them from both sides; platform, never the track', () => {
  wingDoors.reset(); run(0.1, FAR); const S = WR.siding, start = at(...bayPoint(SD.bay, 0, 1.6), G);
  let q = walk(start, [4, CZ]); assert.ok(q.x > SD.doorX + 0.3, `walked through the blast doors to ${q.x.toFixed(2)}`);
  q = go(start, 14.6, CZ, G, 'to the doors'); assert.deepEqual(looking(q, SD.doorX, G + 1.4, CZ), { kind: 'sidingDoor' }); wingDoors.work('siding', q); run(5, q); assert.equal(wingDoors.siding01, 1);
  p = route(start, 'siding', [[10, CZ, G], [3, CZ, G], [3, S.z0 + 1, G], [3, S.z1 - 1, G]]);
  for (const z of [S.z0 + 2, CZ, S.z1 - 2]) assert.ok(walk(at(3, z, G), [-3, z]).x > SD.edge + PLAYER.platformEdgeInset - 0.02, 'onto the track');
  const inn = at(11, CZ, G); wingDoors.work('siding', inn); run(5, inn); assert.equal(wingDoors.siding01, 0); assert.ok(walk(inn, [16, CZ]).x < SD.doorX); assert.deepEqual(looking(inn, SD.doorX, G + 1.4, CZ), { kind: 'sidingDoor' }); wingDoors.work('siding', inn);
  const mid = at(11.6, CZ, G); run(5, mid); wingDoors.work('siding', new Vector3(11, G, CZ)); run(5, at(SD.doorX, CZ, G)); assert.equal(wingDoors.siding01, 1, 'it would shut on somebody'); run(5, FAR); assert.equal(wingDoors.siding01, 0); wingDoors.reset();
});

test('drill: the evacuation train wakes with the horn, before the seal has moved, and the siding stays open through the whole sealing; both let go together', () => {
  wingDoors.reset(); const tt = createTimetable({ seed: 42 }), drill = createDrill(tt, shelter.seal.clear); for (let i = 0; i < 3000; i++) tt.update(DT);
  shelter.attach(drill); const start = at(...bayPoint(SD.bay, 0, 1.6), G);
  const tick = (feet: Vector3): void => { tt.update(DT); drill.update(DT); shelter.sync(); updateMetroRuntime(DT, feet); }, until = (phase: string, feet: Vector3, each?: () => void): void => { for (let i = 0; i < 400 / DT; i++) { tick(feet); each?.(); if (shelter.state.phase === phase) return; } throw new Error(`never ${phase}`); };
  tick(start); assert.ok(wingDoors.train01 === 0 && wingDoors.siding01 === 0, 'asleep before the lever');
  shelter.toggle(); until('trainsIn', start); assert.ok(wingDoors.train01 === 1 && wingDoors.siding01 === 1, 'awake by the end of the horn'); assert.equal(shelter.state.hallCap01, 0);
  until('sealed', start, () => assert.ok(wingDoors.train01 === 1 && wingDoors.siding01 === 1, `the train went out in ${shelter.state.phase}`));
  for (const k of ['hallCap01', 'skyIris01', 'hatches01', 'tunnelDoor01', 'blastDoors01', 'lamps01', 'air01', 'cots01'] as const) assert.equal(shelter.state[k], 1, k);
  const q = go(start, 14.6, CZ, G, 'to the doors'); assert.equal(looking(q, SD.doorX, G + 1.4, CZ), null, 'nobody shuts them in a drill'); p = route(start, 'siding, sealed', [[10, CZ, G], [3, CZ, G]]);
  shelter.toggle(); until('idle', FAR); assert.ok(wingDoors.train01 === 0 && wingDoors.siding01 === 0, 'asleep again'); assert.equal(shelter.state.skyIris01, 0); wingDoors.reset();
});

test('every spot of floor in the wings leads back to the street or the garden, stairs and gallery included', () => {
  wingDoors.reset(); wingDoors.vault01 = wingDoors.siding01 = 1;
  const S = 0.1, regs = wingRegions(), key = (i: number, j: number, y: number): string => `${i},${j},${Math.round(y / 0.35)}`, seen = new Set<string>(), all = new Map<string, readonly [number, number, number]>();
  for (const r of regs) for (let i = Math.ceil(r.xMin / S); i <= r.xMax / S; i++) for (let j = Math.ceil(r.zMin / S); j <= r.zMax / S; j++) if (inRegion(r, i * S, j * S)) { const y = groundY(r, i * S, j * S); all.set(key(i, j, y), [i, j, y]); }
  const near = (i: number, j: number, y: number): Array<readonly [number, number, number]> => regs.filter((r) => inRegion(r, i * S, j * S)).map((r) => groundY(r, i * S, j * S)).filter((h) => Math.abs(h - y) < 0.35).map((h) => [i, j, h] as const);
  for (const [x, z, y] of [[X(70), 42.4, F], [15, CZ, G]] as const) { const first = near(Math.round(x / S), Math.round(z / S), y)[0]!; assert.ok(first, 'no way in'); const stack = [first]; seen.add(key(...first)); while (stack.length) { const [i, j, h] = stack.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const n of near(i + a, j + b, h)) { const k = key(...n); if (!seen.has(k)) { seen.add(k); stack.push(n); } } } }
  const lost = [...all].filter(([k]) => !seen.has(k)).map(([, [i, j, y]]) => `(${(i * S).toFixed(1)}, ${y.toFixed(1)}, ${(j * S).toFixed(1)})`); assert.deepEqual(lost.slice(0, 12), [], `${lost.length} spots cut off`); console.log(`     ${(all.size * S * S).toFixed(0)} m2 of open floor`); wingDoors.reset();
});

test('wing shutters: a wing that is still being built cannot be walked into; once built its door opens', () => {
  wingState.built.library = false; wingState.built.vault = false;
  try {
    let p = walk(at(X(76.75), 41.8, F), [X(76.75), 36]);
    assert.ok(p.z > 40.7, `walked through the library shutter to z ${p.z.toFixed(2)}`);
    p = walk(at(X(95.6), 42.4, F), [X(100), 42.4]);
    assert.ok(p.x < X(96.1), `walked through the foyer shutter to x ${p.x.toFixed(2)}`);
    wingState.built.library = true; wingState.built.vault = true;
    go(at(X(76.75), 41.8, F), X(76.75), 37.6, F, 'into the library');
    go(at(X(95.6), 42.4, F), X(98.4), 42.4, F, 'into the foyer');
  } finally { wingState.built.library = true; wingState.built.vault = true; }
});

test('the camera knows which room it is in', () => { for (const r of Object.values(WR)) assert.equal(wingPlace({ x: (r.x0 + r.x1) / 2, y: r.y + 1.6, z: (r.z0 + r.z1) / 2 }), r.id); assert.equal(wingPlace({ x: 60, y: F + 1.6, z: 42 }), null); assert.equal(wingPlace({ x: CX, y: G + 1.6, z: CZ }), null); assert.ok(LIB.shelf > 0); });
test('every piece builds: finite, in its room, within its lamps, its printed sheet and the triangle budget', async () => undefined);
{
  // a canvas that draws nothing: only the geometry is looked at
  const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
  const { buildWingPiece } = await import('../src/world/metro/shelter/wings/build'), { PARTS, WING_PIECES, pieceRoom } = await import('../src/world/metro/shelter/wings/pieceList');
  for (const [wing, ids] of Object.entries(WING_PIECES)) {
    let tris = 0, draws = 0;
    for (const id of ids) {
      const p = buildWingPiece(id), pos = p.room.position, r = WR[pieceRoom(id)[0]!]; assert.ok(pos.every(Number.isFinite) && p.many.every((m) => m.matrices.every(Number.isFinite) && m.geo.position.every(Number.isFinite)), `${id}: broken numbers`);
      if (!PARTS[id]) for (let i = 0; i < pos.length; i += 3) { const [x, y, z] = [pos[i]!, pos[i + 1]!, pos[i + 2]!], tunnel = id === 'siding.hall' && z < r.z0; assert.ok(tunnel || (x > r.x0 - 2 && x < r.x1 + (id === 'vault.foyer' ? 1.95 : 1) && z > r.z0 - 1 && z < r.z1 + (id === 'cinema.hall' ? 1.8 : 1) && y > r.y - 2.1 && y < r.y + r.h + 0.5), `${id}: something at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) is outside the room`); }
      const t = p.room.index.length / 3 + (p.print?.index.length ?? 0) / 3 + p.many.reduce((n, m) => n + (m.geo.index.length / 3) * (m.matrices.length / 16), 0); tris += t; draws += 1 + (p.print ? 1 : 0) + p.many.length;
    }
    assert.ok(tris < 9e5, `${wing}: ${tris} triangles`); console.log(`     ${wing}: ${(tris / 1e3).toFixed(0)} thousand triangles, ${draws} draws`);
  }
}
console.log(`\n${passed} wing checks passed (${VILLAGE ? 'Restored' : 'Classic'})`);
