// The districts of the Restored refuge: every room in its own dress and under a roof of its own, no board-marked lid left, headroom, the nook, the plates by the doors. No browser: npx tsx scripts/citadel/districts-test.ts
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
(globalThis as { location?: unknown }).location ??= { search: '?hall=grand' };
const ink = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (t: string) => ({ width: t.length * 5 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => undefined }) : ['fillStyle', 'strokeStyle', 'font'].includes(String(k)) ? '' : () => undefined), set: () => true });
(globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class { width = 1; height = 1; getContext(): unknown { return ink; } };
const { ROOMS, VILLAGE, crownOf, feetOf, DOORS, SQUARE } = await import('../../src/world/metro/shelter/plan'), { DISTRICT, DRESS } = await import('../../src/world/metro/shelter/lodge/finish'), { ROOFS } = await import('../../src/world/metro/shelter/lodge/roof'), { SEAT } = await import('../../src/world/metro/shelter/lodge/plan');
const { buildPiece, packPiece, PIECE_IDS } = await import('../../src/world/metro/shelter/lodge'), { LODGE } = await import('../../src/world/metro/shelter/lodge/patterns'), { PAT } = await import('../../src/world/metro/shelter/bag'), { heightAt, resolve } = await import('../../src/player/navigation');
type RoomId = keyof typeof ROOMS; const F = (await import('../../src/layoutMetro')).SHELTER.quarters.y;
assert.ok(VILLAGE); let passed = 0; const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const lived = (Object.keys(ROOMS) as RoomId[]).filter((id) => id !== 'airlock');

test('every room belongs to a district, has a dress and a roof; no two districts share a wall colour', () => {
  for (const id of lived) { assert.ok(DISTRICT[id], `${id}: no district`); assert.ok(DRESS[id]?.wall && DRESS[id]?.trim, `${id}: no dress`); assert.ok(ROOFS[id], `${id}: no roof`); }
  const walls = new Map<string, string>(); for (const id of lived) { if (id === 'radio' || id === 'command') continue; const c = DRESS[id]!.wall!.c.join(), d = DISTRICT[id]!, was = walls.get(c); assert.ok(!was || was === d, `${id} wears the colour of ${was}`); walls.set(c, d); }
});
test('no roof is flat, and nobody can touch one: 2.3 m or more wherever a person can stand', () => {
  for (const id of lived) { const r = ROOMS[id], at = ROOFS[id]!.at, span = (m: number): number[] => { const h: number[] = []; for (let x = r.x0 + m; x <= r.x1 - m; x += 0.1) for (let z = r.z0 + m; z <= r.z1 - m; z += 0.1) h.push(at(x, z) - F); return h; }, all = span(0.02), hi = Math.max(...all), rise = hi - Math.min(...all), lo = Math.min(...span(0.4));
    assert.ok(rise > 0.7, `${id}: rises only ${rise.toFixed(2)} m`); assert.ok(lo > 2.3, `${id}: ${lo.toFixed(2)} m at its lowest`); assert.ok(hi <= (id === 'spine' ? SQUARE.top : crownOf(id)) + 0.02, `${id}: ${hi.toFixed(2)} is over its crown`); }
});
{ // what is built: nothing of the old concrete, everything under its roof, within its lamps
  const bad: string[] = []; let tris = 0;
  for (const id of PIECE_IDS) { if (!(id in ROOMS) && id !== 'east') continue; const p = packPiece(buildPiece(id)), A = p.room.aSurf, P = p.room.position, I = p.room.index, roof = ROOFS[id as RoomId], r = ROOMS[id as RoomId]; let grey = 0, over = 0;
    for (let t = 0; t < I.length; t += 3) { const i = I[t]!, a = I[t + 1]!, b = I[t + 2]!; if (Math.floor(A[i * 4 + 2]! + 0.1) === PAT.board || Math.floor(A[i * 4 + 2]! + 0.1) === PAT.screed) { const u = [0, 1, 2].map((q) => P[a * 3 + q]! - P[i * 3 + q]!), v = [0, 1, 2].map((q) => P[b * 3 + q]! - P[i * 3 + q]!); grey += 0.5 * Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!); } }
    if (roof && r) for (const l of p.lamps) if (l.a[1] > roof.at(l.a[0], l.a[2])) over++;
    if (grey > 3) bad.push(`${id}: ${grey.toFixed(1)} m2 of bare concrete`); if (over) bad.push(`${id}: ${over} lamps above the roof`); if (p.lamps.length > LODGE.lamps) bad.push(`${id}: ${p.lamps.length} lamps`); tris += I.length / 3; }
  test('built: no board-marked concrete or screed left in any room or on East Street, every lamp under its roof', () => assert.deepEqual(bad, []));
}
test('the window seat: its bench is a wall to the feet, the street goes by it, and the square is in view from it', () => {
  assert.ok(SEAT.h <= 2.4 && SEAT.x1 - SEAT.x0 > 2.4); const s = (feetOf('spine') as Record<string, { x0: number; x1: number; z0: number; z1: number }>).seat!; assert.ok(s.z1 - s.z0 > 0.5); assert.equal(heightAt((s.x0 + s.x1) / 2, s.z0 + 0.2, F), null);
  let p = new Vector3(48, F, 42.6); for (const x of [51, 53, 55, 57]) { for (let i = 0; i < 80; i++) { const d = new Vector3(x - p.x, 0, 42.4 - p.z), l = d.length(); if (l < 1e-3) break; p = resolve(p, p.clone().addScaledVector(d, Math.min(0.08, l) / l)); } assert.ok(Math.abs(p.x - x) < 0.05, `stopped at ${p.x.toFixed(2)} by the seat`); }
  const eye = [SEAT.x1 - 0.45, 1.25, 43.98] as const, tree = [SQUARE.tree[0], 1.9, SQUARE.tree[1]] as const, t = (SEAT.x0 - eye[0]) / (tree[0] - eye[0]); assert.ok(eye[2] + (tree[2] - eye[2]) * t < SEAT.z, 'the cheek of the nook is in the way of the tree');
});
test('arched doorways still let a tall person through: 1.9 m a hand in from the jamb', () => { for (const d of DOORS) if (d.kind === 'open' || d.kind === 'curtain') { const w = d.w - 0.016, y = d.h - 0.006, up = Math.min(w / 2, w > 2 ? 0.8 : 0.46), u = (w / 2 - 0.3) / (w / 2); assert.ok(y - up + up * (1 - u ** 2.1) ** (1 / 2.1) > 1.9, `${d.a} to ${d.b}`); } });
console.log(`\n${passed} district checks passed`);
