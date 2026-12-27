// The Stern (Phase 4): drawing room, gallery library, terrace. Run: ./node_modules/.bin/tsx scripts/flagship-stern-test.ts
// (Mesh hygiene for the whole section runs in flagship-interior-test.ts with every other section.)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PLAYER, flagshipLength } from '../src/layout';
import { STERN_END, sternParts, sternRail } from '../src/flagship/exterior/prow';
import { IX, flagshipDockedOffset } from '../src/flagship/interior/section';
import { buildPromenadeSection } from '../src/flagship/interior/promenade';
import { STAIR_RUN } from '../src/flagship/interior/stairs';
import { STERN } from '../src/flagship/interior/sections/stern';
import { HEARTH } from '../src/flagship/interior/sections/sternFurniture';
import { heightAt, resolve, setTrainRegions } from '../src/player/navigation';
import type { MaterialLibrary } from '../src/core/types';

let passed = 0;
const test = (n: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`ok   ${n}`);
};
const lib: MaterialLibrary = {
  get: () => new THREE.MeshStandardMaterial(),
  tileSize: () => 1,
  applyWorldUVs: (g) => {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    return geo;
  },
  ready: Promise.resolve(),
  estimatedTextureMB: () => 0,
};
const b = buildPromenadeSection('stern', lib);
setTrainRegions(b.regions, flagshipDockedOffset(), () => true);
const [OX, OY, OZ] = flagshipDockedOffset();
const [, F2, F3] = IX.floor;
const C = PLAYER.wallClearance;
const W = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x + OX, y + OY, z + OZ);
const at = (x: number, z: number, y: number): boolean => {
  const h = heightAt(x + OX, z + OZ, y + OY);
  return h !== null && Math.abs(h - (y + OY)) < 0.01;
};
/** Step toward a target; `must`: fail when stuck, else return where nav stops. */
function go(p: THREE.Vector3, [lx, lz]: readonly [number, number], must: string | null): THREE.Vector3 {
  let cur = p.clone();
  let stuck = 0;
  for (let k = 0; k < 6000; k++) {
    const dx = lx + OX - cur.x;
    const dz = lz + OZ - cur.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.02) return cur;
    const st = Math.min(0.1, d);
    const r = resolve(cur, new THREE.Vector3(cur.x + (dx / d) * st, cur.y, cur.z + (dz / d) * st));
    stuck = Math.hypot(r.x - cur.x, r.z - cur.z) < 1e-4 ? stuck + 1 : 0;
    cur = r;
    if (stuck > 3) break;
  }
  if (must) throw new Error(`${must}: stuck at (${(cur.x - OX).toFixed(2)}, ${(cur.y - OY).toFixed(2)}, ${(cur.z - OZ).toFixed(2)}) heading for (${lx}, ${lz})`);
  return cur;
}
const route = (p: THREE.Vector3, pts: readonly (readonly [number, number])[], label: string): THREE.Vector3 => pts.reduce((q, t) => go(q, t, label), p);

const { up, low } = sternParts();
const L = flagshipLength();
const zi = up.zf(0, F2);
const zo = low.zf(0, F2);
const toTerrace: [number, number][] = [[-1.62, 413.3], [-1.62, 424.2], [0, 425.3], [0, zi + C + 0.45]];

test('walk: Promenade -> portal -> drawing room -> terrace and back', () => {
  const start = W(-1.62, F2, 410);
  const end = route(start, toTerrace, 'out');
  assert.ok(Math.abs(end.y - (F2 + OY)) < 1e-6 && end.z - OZ > zi + C, `on the terrace (${(end.z - OZ).toFixed(2)})`);
  const back = route(end, [...toTerrace].reverse().slice(1).concat([[-1.62, 410]]), 'back');
  assert.ok(back.z - OZ < 410.1);
});

test('walk: up to the gallery library, to its balustrade, and down again', () => {
  const up3 = b.stairs.find((s) => s.spec.kind === 'up')!;
  const zA = up3.spec.zFoot;
  const xs = 0.3;
  const foot = W(-1.62, F2, zA - 0.6);
  const top = route(foot, [[xs, zA - 0.6], [xs, zA + STAIR_RUN + 1], [0, 411.5], [0, 414.2], [0, 416.5]], 'up');
  assert.ok(Math.abs(top.y - (F3 + OY)) < 1e-6, `on Deck 3 (${top.y - OY})`);
  const rail = go(top, [0, 430], null);
  assert.ok(rail.z - OZ < STERN.gallery + STERN.bow - C && Math.abs(rail.y - (F3 + OY)) < 1e-6, `stops at the rail (${(rail.z - OZ).toFixed(2)})`);
  route(rail, [[0, 416.5], [0, 414.2], [0, 411.5], [xs, zA + STAIR_RUN + 1], [xs, zA - 0.6], [-1.62, zA - 0.6]], 'down');
});

test('terrace: nobody gets past the balustrade, every edge is railed, the floor is wide enough to stand on', () => {
  const run = sternRail(10);
  const start = route(W(-1.62, F2, 412), toTerrace, 'out');
  // plan distance from a point to the rail's centre line, and whether it is inside
  const toRail = (x: number, z: number): number => {
    let best = Infinity;
    for (let k = 0; k + 1 < run.length; k++) {
      const [a, c] = [run[k]!.q, run[k + 1]!.q];
      const dx = c[0] - a[0];
      const dz = c[2] - a[2];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t));
    }
    return best;
  };
  let n = 0;
  let deepest = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const q = go(start, [start.x - OX + 12 * Math.sin(a), start.z - OZ + 12 * Math.cos(a)], null);
    const [x, z] = [q.x - OX, q.z - OZ];
    assert.ok(Math.abs(q.y - (F2 + OY)) < 1e-6, `left Deck 2 at angle ${k * 5}`);
    assert.ok(z < zo && Math.abs(x) < 3, `off the train at (${x.toFixed(2)}, ${z.toFixed(2)})`);
    if (z > zi + C) {
      assert.ok(toRail(x, z) >= C, `${toRail(x, z).toFixed(3)} m from the rail at (${x.toFixed(2)}, ${z.toFixed(2)})`);
      n++;
    }
  }
  assert.ok(n > 20);
  // grid: every walkable terrace point keeps the clearance from the rail and from the end's face
  for (let x = -3; x <= 3; x += 0.05) {
    for (let z = 424.6; z <= L + 0.5; z += 0.05) {
      if (!at(x, z, F2)) continue;
      const face = up.zf(Math.min(Math.abs(x), 1.8), F2);
      if (z > face) {
        assert.ok(toRail(x, z) >= C, `walkable ${toRail(x, z).toFixed(3)} m from the rail at (${x.toFixed(2)}, ${z.toFixed(2)})`);
        if (Math.abs(x) > 0.75) assert.ok(z - face >= C - 0.02 || Math.abs(x) > 1.8, `walkable against the glass at (${x.toFixed(2)}, ${z.toFixed(2)})`);
        if (Math.abs(x) < 0.05) deepest = Math.max(deepest, z);
      } else if (z > face - 0.35) assert.ok(Math.abs(x) <= 0.4, `through the glass at (${x.toFixed(2)}, ${z.toFixed(2)})`);
    }
  }
  assert.ok(deepest - (zi + C) > 0.7, `terrace depth ${(deepest - zi - C).toFixed(2)}`);
  // the rail closes against the upper body on both sides
  for (const e of [run[0]!, run[run.length - 1]!]) {
    let d = Infinity;
    for (let s = 0; s <= 1; s += 0.01) {
      const q = up.fillet(up.o.h.marks.waist, s);
      d = Math.min(d, Math.hypot(Math.abs(e.q[0]) - q[0], e.q[2] - q[2]));
    }
    assert.ok(d < 0.03, `rail ends ${d.toFixed(3)} m from the body`);
  }
  for (let k = 1; k < run.length; k++) assert.ok(Math.hypot(run[k]!.q[0] - run[k - 1]!.q[0], run[k]!.q[2] - run[k - 1]!.q[2]) < 0.6, 'no gap in the rail');
});

test('furniture blocks the way: hearth, chairs, desk, bookcase, telescope; the walk past them stays clear', () => {
  const [hx, hz] = STERN.hearth;
  for (const [x, z, n] of [[hx, hz, 'hearth'], [hx + HEARTH.half + 0.3, hz, 'hearth end'], [-0.52, 419.7, 'chair'], [1.02, 419.7, 'chair'], [2.0, 421.35, 'chair'], [1.6, 415.75, 'desk'], [1.0, 414.0, 'bookcase'], [STERN.telescope[0], STERN.telescope[1], 'telescope']] as const)
    assert.ok(!at(x, z, F2), `${n} is walkable at (${x}, ${z})`);
  for (let z = 413; z < 424.5; z += 0.1) for (const x of [-1.95, -1.62, -1.4]) assert.ok(at(x, z, F2), `west lane blocked at (${x}, ${z.toFixed(1)})`);
  assert.ok(!at(0, 419.2, F3), 'the drawing room is open above');
});

test('the inner skin, glass frame and leaves stay inside the exterior end; terrace parts stay on the terrace', () => {
  // the exterior end sampled as points with outward normals
  const P: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  const m = up.o.h.marks;
  const e = 1e-3;
  for (let i = 0; i <= 60; i++) {
    const t = m.waist + ((m.total - m.waist) * i) / 60;
    for (let j = 0; j <= 24; j++) {
      const s = j / 24;
      const v = (a: number, c: number): THREE.Vector3 => new THREE.Vector3(...up.fillet(Math.min(m.total, Math.max(m.waist, a)), Math.min(1, Math.max(0, c))));
      const n = new THREE.Vector3().subVectors(v(t + e, s), v(t - e, s)).cross(new THREE.Vector3().subVectors(v(t, s + e), v(t, s - e)));
      const p = v(t, s);
      if (n.lengthSq() < 1e-14) continue;
      n.normalize();
      if (n.dot(new THREE.Vector3(p.x, (p.y - 5) * 0.3, 1)) < 0) n.negate();
      P.push({ p, n });
    }
  }
  const v = new THREE.Vector3();
  const d = new THREE.Vector3();
  let worst = Infinity;
  let where = '';
  let checked = 0;
  for (const mesh of b.meshes) {
    const pos = mesh.geometry.getAttribute('position');
    const seen = new Set<string>();
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k);
      if (v.z <= IX.sternEndZ + 0.06) continue;
      const key = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const face = up.zf(Math.min(Math.abs(v.x), 1.8), Math.min(v.y, 9.2));
      const ax = Math.abs(v.x);
      if (v.z > face - 1e-6 || (ax > 1.8 && v.z > 425.05 && Math.hypot(ax - 1.8, v.z - 425.05) > 1.2)) {
        // outside the upper body: the terrace (and nothing hangs over the edge)
        assert.ok(v.y >= F2 - 1e-6 && v.y < F2 + 1.6, `${mesh.name}: (${key}) floats outside`);
        if (!/brass|teakRail|furnLeather/.test(mesh.name) || v.y < F2 + 0.9) assert.ok(ax <= 2.96 && v.z <= low.zf(Math.min(ax, 1.8), F2), `${mesh.name}: (${key}) past the terrace edge`);
        continue;
      }
      const q = new THREE.Vector3(ax, v.y, v.z);
      let best = Infinity;
      let sd = 0;
      for (const s of P) {
        const dd = s.p.distanceToSquared(q);
        if (dd < best) {
          best = dd;
          sd = -d.subVectors(q, s.p).dot(s.n);
        }
      }
      checked++;
      const inGlass = v.y > F2 && ax < 1.52; // the frame and reveal reach the glass line
      if (!inGlass && sd < worst) {
        worst = sd;
        where = `${mesh.name} (${key})`;
      }
    }
  }
  assert.ok(checked > 1000, `${checked} points`);
  assert.ok(worst > 0.12, `inner skin ${worst.toFixed(3)} m from the exterior at ${where}`);
  console.log(`     ${checked} points, closest ${worst.toFixed(3)} m at ${where}`);
});

test('budget and tags', () => {
  const tris = b.meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0);
  const extras = b.group.children.filter((c) => !b.meshes.includes(c as THREE.Mesh));
  assert.ok(extras.length >= 4 && extras.length <= 6, `${extras.length} fire meshes`);
  assert.ok(tris < 260_000, `${tris} triangles`);
  console.log(`     ${(tris / 1000).toFixed(0)}k triangles in ${b.meshes.length} meshes: ${b.meshes.map((m) => `${m.name.split(':')[1]} ${(m.geometry.getAttribute('position').count / 3000).toFixed(1)}k`).join(', ')}`);
});

console.log(`\n${passed} stern checks passed`);
void STERN_END;
