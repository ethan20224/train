// The Baths (src/world/metro/baths/plan.ts): walkability matches the solids, nobody reaches water, track or stone, and the shared wall is cut right.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { BATHS, HALCYON, HALCYON_ART, METRO_TRAIN, PORTALS, SHELL, halcyonLocal, halcyonPoint } from '../src/layoutMetro';
import { heightAt, resolve } from '../src/player/navigation';
import { BATHS_WALL_OPENINGS, GLASS_S, SLOTS, SOLIDS, STAIR_FOOT_S, TALL } from '../src/world/metro/baths/plan';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const F = BATHS.room.floorY, T = BATHS.room.terraceY, D = BATHS.entry.deckY;
const h = (s: number, t: number, y: number): number | null => { const [x, z] = halcyonPoint(s, t); return heightAt(x, z, y); };
const walk = (p: Vector3, s: number, t: number): Vector3 => {
  const [x, z] = halcyonPoint(s, t);
  for (let i = 0; i < 5000; i++) {
    const d = new Vector3(x - p.x, 0, z - p.z), len = d.length(); if (len < 1e-3) break;
    const r = resolve(p, p.clone().addScaledVector(d, Math.min(0.06, len) / len));
    if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break;
    p = r;
  }
  return p;
};
type Way = [s: number, t: number, y: number, what: string];
const ROUTE: Way[] = [
  [41.8, 0, F, 'platform, past the last doors'], [41.8, -3.4, F, 'beside the stair'], [43.75, -3.4, F, 'foot of the stair'], [43.75, 3.2, D, 'top of the stair'],
  [43.75, 9.9, D, 'across the bridge, at the wall'], [43.75, 14.5, D, 'the turn'], [41.9, 14.5, D - 0.5, 'into the inner stair'], [36.6, 14.5, F, 'hall floor'],
  [32.2, 11.2, F, 'beside the glass'], [32.2, 16.2, F, 'arrival'], [20.1, 16.6, F, 'promenade'], [20.1, 10.9, F, 'causeway, at the glass'], [20.1, 17, F, 'back'],
  [6.5, 16.8, F, 'valve wall'], [15.3, 17.6, F, 'foot of the steps'], [15.6, 19.6, T, 'terrace'], [15.6, 25.4, T, 'terrace, back'], [25.1, 25.3, T, 'behind the terrace pool'],
  [25.1, 19.7, T, 'over the slab bridge'], [22, 17, F, 'down the steps'], [15.6, 17, F, 'along the promenade'], [15.6, 21.4, T, 'at the chamber door'], [12.4, 21.4, T, 'inside the hot chamber'], [12.4, 20.4, T, 'ledge'], [6.3, 20.4, T, 'far ledge'], [6.3, 25.45, T, 'around the hot pool'],
];
test('platform -> bridge -> passage -> hall -> causeway -> valve wall -> terrace -> slab bridge -> hot chamber, and all the way back', () => {
  const run = (route: readonly Way[]): void => {
    let p = new Vector3(...(([x, z]): [number, number, number] => [x, route[0]![2], z])(halcyonPoint(route[0]![0], route[0]![1])));
    for (const [s, t, y, what] of route.slice(1)) {
      p = walk(p, s, t);
      const [ps, pt] = halcyonLocal(p.x, p.z);
      assert.ok(Math.hypot(ps - s, pt - t) < 0.03, `${what}: stopped at s ${ps.toFixed(2)}, t ${pt.toFixed(2)}, y ${p.y.toFixed(2)}`);
      assert.ok(Math.abs(p.y - y) < 0.12, `${what}: y ${p.y.toFixed(2)}, expected ${y.toFixed(2)}`);
    }
  };
  run(ROUTE); run([...ROUTE].reverse());
});

/** Flood fill in (s, t) with height continuity, from the platform: everything a player can really reach. */
const STEP = 0.1;
const reach = (() => {
  const seen = new Map<string, [number, number, number]>(), key = (i: number, j: number, y: number): string => `${i},${j},${Math.round(y * 20)}`;
  const y0 = h(41.8, 0, F)!, stack: Array<[number, number, number]> = [[418, 0, y0]];
  seen.set(key(418, 0, y0), [41.8, 0, y0]);
  while (stack.length) {
    const [i, j, y] = stack.pop()!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const a = i + di, b = j + dj, s = a * STEP, t = b * STEP;
      if (s < 2 || s > 50 || t < -5 || t > 28) continue;
      const g = h(s, t, y); if (g === null || seen.has(key(a, b, g))) continue;
      seen.set(key(a, b, g), [s, t, g]); stack.push([a, b, g]);
    }
  }
  return [...seen.values()];
})();
const inBaths = reach.filter(([, t]) => t > 10);
test('nobody can step into water', () => {
  assert.ok(inBaths.length > 8000, `reachable cells in the Baths: ${inBaths.length}`);
  for (const [s, t, y] of inBaths) for (const p of BATHS.pools) {
    const over = s > p.s[0] && s < p.s[1] && t > p.t[0] && t < p.t[1];
    if (over) assert.ok(p.id === 'terrace' && s > 24.3 && s < 25.9 && y === T, `reachable over pool ${p.id} at s ${s.toFixed(1)}, t ${t.toFixed(1)}`);
  }
});
test('nobody stands inside stone, and there is stone underfoot everywhere with 2.3 m of head room', () => {
  for (const [s, t, y] of inBaths) {
    const at = SOLIDS.filter(({ b }) => s > b[0] && s < b[1] && t > b[4] && t < b[5]);
    for (const { id, b } of at) assert.ok(b[3] <= y + 0.02 || b[2] >= y + 2.3, `s ${s.toFixed(1)}, t ${t.toFixed(1)}, y ${y.toFixed(2)} is inside or under ${id}`);
    const stair = s > STAIR_FOOT_S - 0.02 && s < BATHS.entry.s[0] + 0.02 && t < BATHS.passage.tTurn[1];
    if (!stair && t > 10.05) assert.ok(SOLIDS.some(({ b }) => s > b[0] - 0.02 && s < b[1] + 0.02 && t > b[4] - 0.02 && t < b[5] + 0.02 && Math.abs(b[3] - y) < 0.02), `nothing underfoot at s ${s.toFixed(1)}, t ${t.toFixed(1)}, y ${y.toFixed(2)}`);
  }
});
test('the track stays out of reach: past the screen doors only the bridge deck is walkable', () => {
  for (const [s, t, y] of reach) if (t > 4.3 && t < 10) assert.ok(y === D && s > BATHS.entry.s[0] && s < BATHS.entry.s[1], `s ${s.toFixed(1)}, t ${t.toFixed(1)}, y ${y.toFixed(2)}`);
});
test('the bridge clears the trains; the wall openings clear the F6 cutting, the vitrines, light slot 2 and the portals', () => {
  assert.ok(BATHS.entry.soffitY >= HALCYON.railY + METRO_TRAIN.height + 0.2, 'bridge soffit over the train roof');
  const col = (i: number): number => -55 + (110 * i) / Math.round(110 / SHELL.panelW);
  for (const [s0, s1, y0, y1] of BATHS_WALL_OPENINGS) {
    assert.ok(s0 > -15.8, 'F6 cutting'); assert.ok(s1 < 55 - 0.5, 'end wall'); assert.ok(y1 < HALCYON.topY + HALCYON.lightSlotHeights[1] - 0.05 && y0 > HALCYON.railY, 'heights');
    for (const b of HALCYON_ART.ads.nwBays) assert.ok(col(b + 1) < s0 || col(b) > s1, `vitrine bay ${b}`);
  }
  assert.ok(GLASS_S[1] - GLASS_S[0] > 26 && BATHS_WALL_OPENINGS[1]![0] > GLASS_S[1] + 1, 'glass and entry are apart');
  assert.ok(PORTALS.length === 12 && BATHS.room.ceilingY + 1 < HALCYON.ceilingY, 'under the Crossing slab');
});
test('light slots lie inside the ceilings and clear of the blocks; tall boxes come first', () => {
  for (const q of SLOTS) for (const { id, b } of SOLIDS) if (b[3] > q.y + 0.2 && b[2] < q.y - 0.2) assert.ok(q.s1 <= b[0] + 1e-6 || q.s0 >= b[1] - 1e-6 || q.t1 <= b[4] + 1e-6 || q.t0 >= b[5] - 1e-6, `slot (${q.s0}, ${q.t0}) runs into ${id}`);
  SOLIDS.forEach((s, i) => assert.equal(i < TALL, s.b[3] > T + 0.1, s.id));
});
console.log(`\n${passed} passed`);
