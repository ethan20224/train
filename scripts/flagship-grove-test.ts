// The Grove (Phase 3 Task 5): the maple's limits, foliage, tags and the garden walk. Run: ./node_modules/.bin/tsx scripts/flagship-grove-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { PLAYER, flagshipSectionLocal } from '../src/layout';
import { heightAt, resolve, setTrainRegions } from '../src/player/navigation';
import { buildFloralArrangement, mapleLeafGeometry } from '../src/flagship/interior/foliage';
import { growMaple } from '../src/flagship/interior/maple';
import { FLAGSHIP_ROOF_SUN } from '../src/flagship/interior/organic';
import { PROMENADE, buildPromenadeSection } from '../src/flagship/interior/promenade';
import { GROVE, MAPLE_SPEC, groveMaple } from '../src/flagship/interior/sections/grove';
import { IX, flagshipDockedOffset, innerHalfWidth, sectionIndex } from '../src/flagship/interior/section';
import { buildTeaSteam } from '../src/flagship/interior/water';

let passed = 0;
const test = (n: string, fn: () => void): void => {
  const t0 = performance.now();
  fn();
  passed++;
  console.log(`ok   ${n} (${(performance.now() - t0).toFixed(0)} ms)`);
};
const stubLib: MaterialLibrary = {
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

const F1 = IX.floor[0];
const F2 = IX.floor[1];
const I = sectionIndex('grove');
const { z0, z1 } = flagshipSectionLocal('grove');
const maple = groveMaple();
const L = maple.leaves;

/** Every corner of every leaf as drawn (near level), train-local. */
const leafPoints: [number, number, number][] = [];
{
  const p = mapleLeafGeometry(1).getAttribute('position');
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  for (let i = 0; i < L.count; i++) {
    m.fromArray(L.matrix, 16 * i);
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(m);
      leafPoints.push([v.x, v.y, v.z]);
    }
  }
}
const woodPoints: [number, number, number][] = [];
for (const w of [maple.limbs, maple.twigs]) for (let k = 0; k < w.p.length; k += 3) woodPoints.push([w.p[k]!, w.p[k + 1]!, w.p[k + 2]!]);
const span = (pts: [number, number, number][], a: number): [number, number] => pts.reduce(([lo, hi], p) => [Math.min(lo, p[a]!), Math.max(hi, p[a]!)], [Infinity, -Infinity]);

test('maple limits: crown <= 4.6 m wide, <= 8.2 m tall', () => {
  const all = [...leafPoints, ...woodPoints];
  const [x0, x1] = span(all, 0);
  const [zz0, zz1] = span(all, 2);
  const [, y1] = span(all, 1);
  const h = y1 - GROVE.tree[1];
  console.log(`     crown ${(x1 - x0).toFixed(2)} x ${(zz1 - zz0).toFixed(2)} m, ${h.toFixed(2)} m over its soil, ${L.count} leaves, ${maple.limbs.triangles + maple.twigs.triangles} wood triangles`);
  assert.ok(x1 - x0 <= GROVE.crown.width && zz1 - zz0 <= GROVE.crown.width, `crown ${x1 - x0} x ${zz1 - zz0}`);
  assert.ok(h <= GROVE.crown.height && h > 6, `height ${h}`);
  assert.ok(L.count > 15000 && L.count < 32000, `${L.count} leaves`);
});

test('maple stays inside the walls and under the roof', () => {
  for (const [x, y, z] of [...leafPoints, ...woodPoints]) {
    assert.ok(Math.abs(x) < innerHalfWidth(I, y, z) - 0.03, `at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}: through the wall`);
    assert.ok(y < IX.ceil[2] && z > z0 + 1 && z < z1, `at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}: out of the void`);
  }
});

test('headroom: >= 2.1 m under the crown over the Deck-2 bridge, >= 2.05 m over the Deck-1 path', () => {
  let bridge = Infinity;
  let path = Infinity;
  for (const [x, y, z] of [...leafPoints, ...woodPoints]) {
    if (x < PROMENADE.xEdge && y > F2 - 0.3) bridge = Math.min(bridge, y - F2);
    const off = ((x - GROVE.tree[0]) / GROVE.planter.a) ** 2 + ((z - GROVE.tree[2]) / GROVE.planter.b) ** 2;
    if (off > 1.25 && y < F2) path = Math.min(path, y - F1);
    assert.ok(!(x < PROMENADE.xEdge && y > IX.ceil[0] - 0.05 && y < F2 + 1), 'a branch through the bridge');
  }
  console.log(`     clear ${bridge.toFixed(2)} m over the bridge, ${path.toFixed(2)} m over the path`);
  assert.ok(bridge >= 2.1, `bridge ${bridge}`);
  assert.ok(path >= 2.05, `path ${path}`);
});

test('strong horizontal tiers: leaves gather in flat layers with open air between', () => {
  // each main pad on its own: the spread in height is a small part of the spread in plan
  const main = MAPLE_SPEC.pads.slice(0, 8);
  main.forEach((p, k) => {
    const ys: number[] = [];
    const xs: number[] = [];
    for (let i = 0; i < L.count; i++) {
      if (L.chunk[i]! >> 1 !== k) continue;
      ys.push(L.matrix[16 * i + 13]!);
      xs.push(L.matrix[16 * i + 12]!);
    }
    const sd = (v: number[]): number => {
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
    };
    assert.ok(ys.length > 500, `pad ${k}: ${ys.length} leaves`);
    assert.ok(sd(ys) < 0.16 && sd(xs) / sd(ys) > 2.6, `pad ${k} (${p.rx} m): sd y ${sd(ys).toFixed(3)}, x ${sd(xs).toFixed(3)}`);
  });
});

test('colour runs from deep red to amber, brighter with light', () => {
  const lit: number[] = [];
  const dark: number[] = [];
  for (let i = 0; i < L.count; i++) {
    const hue = L.color[3 * i + 1]! / L.color[3 * i]!; // green over red: 0.05 wine .. 0.5 amber
    (L.light[2 * i]! > 0.5 ? lit : L.light[2 * i]! < 0.05 ? dark : []).push(hue);
  }
  const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  assert.ok(lit.length > 1500 && dark.length > 1500, `${lit.length} lit, ${dark.length} shaded`);
  assert.ok(mean(lit) > 1.8 * mean(dark), `lit ${mean(lit).toFixed(3)} vs shaded ${mean(dark).toFixed(3)}`);
});

test('same seed, same tree', () => {
  const b = growMaple(MAPLE_SPEC);
  assert.equal(b.leaves.count, L.count);
  for (let i = 0; i < L.matrix.length; i += 97) assert.equal(b.leaves.matrix[i], L.matrix[i]);
});

test('leaves are folded meshes, not cards', () => {
  for (const d of [1, 2] as const) {
    const g = mapleLeafGeometry(d);
    const n = g.getAttribute('normal');
    const dirs = new Set<string>();
    for (let k = 0; k < n.count; k += 3) dirs.add([n.getX(k), n.getY(k), n.getZ(k)].map((v) => v.toFixed(1)).join());
    assert.ok(dirs.size >= 8, `detail ${d}: ${dirs.size} facets`);
    g.computeBoundingBox();
    assert.ok(g.boundingBox!.max.y - g.boundingBox!.min.y > 0.1, `detail ${d} is flat`);
  }
});

const build = buildPromenadeSection('grove', stubLib);

const [OX0, OY0, OZ0] = flagshipDockedOffset();
test('the curtain walls close the room: bars, panes, a low wall on both sides', () => {
  const box = (n: string): THREE.Box3 => {
    const m = build.meshes.find((x) => x.name.endsWith(n))!;
    assert.ok(m, `no ${n}`);
    m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!;
  };
  const glass = box('curtainGlass');
  assert.ok(glass.min.x < -2.7 && glass.max.x > 2.7 && glass.min.y < F1 + 0.3 && glass.max.y > IX.floor[2] + 1.5 && glass.max.z - glass.min.z > 25, 'panes in all three bands, both sides');
  assert.ok(box(':mullions').max.z - box(':mullions').min.z > 25);
  for (const side of [-1, 1]) {
    const x = side * (2.8 - GROVE.plinth.depth - 0.1);
    assert.equal(heightAt(x + OX0, 170 + OZ0, F1 + OY0), null, 'the low wall is not walkable');
  }
});

test('bake tags and shared instances', () => {
  const leaf = build.meshes.filter((m) => (m as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh[];
  assert.ok(leaf.length > 40);
  const names = new Set<string>();
  for (const m of build.meshes) {
    assert.ok(typeof m.userData.mat === 'string' && ['lightmap', 'vertex', 'leaf'].includes(m.userData.bake as string), `${m.name}: untagged`);
    assert.ok(!names.has(m.name), `duplicate ${m.name}`);
    names.add(m.name);
  }
  for (const m of leaf) assert.equal(m.userData.bake, 'leaf', m.name);
  // every level of a cell reads the same instance buffers, and exactly one is the occluder
  const cells = new Map<string, THREE.InstancedMesh[]>();
  for (const m of leaf) {
    const k = m.name.replace(/:\d$/, '');
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(m);
  }
  for (const [k, ms] of cells) {
    for (const m of ms) assert.equal(m.instanceMatrix, ms[0]!.instanceMatrix, `${k}: levels do not share instances`);
    assert.equal(ms.filter((m) => m.userData.occluder).length, 1, `${k}: occluders`);
  }
  assert.deepEqual([...build.anchors.sunDirection], [...FLAGSHIP_ROOF_SUN.direction]);
  assert.ok(Math.abs((Math.asin(FLAGSHIP_ROOF_SUN.direction[1]) * 180) / Math.PI - 48) < 1e-6);
});

test('undergrowth keeps clear of the bridge, the path and the glass', () => {
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  build.group.updateMatrixWorld(true);
  for (const o of build.meshes as THREE.InstancedMesh[]) {
    if (!o.isInstancedMesh || !/:(0)$/.test(o.name) || /maple\d|fallen|tufts/.test(o.name)) continue;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      m.premultiply(o.matrixWorld);
      for (let k = 0; k < p.count; k += 5) {
        v.fromBufferAttribute(p, k).applyMatrix4(m);
        const at = `${o.name} at ${v.toArray().map((q) => q.toFixed(2)).join(', ')}`;
        assert.ok(Math.abs(v.x) < innerHalfWidth(I, v.y, v.z) + 0.02, `${at}: through the glass`);
        // the walk on the bridge up to 2.05 m, from its handrail to its balustrade
        assert.ok(!(v.x > -2.5 && v.x < PROMENADE.xInboard && v.y > F2 && v.y < F2 + 2.05), `${at}: across the bridge`);
        assert.ok(!(v.x > -2.6 && v.x < -0.75 && v.y < F1 + 2.05), `${at}: across the path`);
      }
    }
  }
});

// ------------------------------------------------------------------------------------------------ the walk
setTrainRegions(build.regions, flagshipDockedOffset(), () => true);
const [OX, OY, OZ] = flagshipDockedOffset();
const Y1 = F1 + OY;
const walkTo = (from: [number, number], to: [number, number]): [number, number] => {
  let cur = new THREE.Vector3(from[0] + OX, Y1, from[1] + OZ);
  for (let k = 0; k < 2000; k++) {
    const dx = to[0] + OX - cur.x, dz = to[1] + OZ - cur.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.02) break;
    const s = Math.min(0.15, d);
    const q = resolve(cur, new THREE.Vector3(cur.x + (dx / d) * s, cur.y, cur.z + (dz / d) * s));
    if (Math.hypot(q.x - cur.x, q.z - cur.z) < 1e-5) break;
    cur = q;
  }
  assert.ok(Math.abs(cur.y - Y1) < 1e-6, 'left Deck 1');
  return [cur.x - OX, cur.z - OZ];
};
const PATH: [number, number][] = [[-1.3, 170.8], [-1.35, 166], [-1.25, 160], [-1.0, 154], [-1.35, 146]];

test('the garden walk: from the Atrium to the living wall and back, under the bridge', () => {
  let p: [number, number] = PATH[0]!;
  for (const w of [...PATH.slice(1), ...[...PATH].reverse()]) {
    const q = walkTo(p, w);
    assert.ok(Math.hypot(q[0] - w[0], q[1] - w[1]) < 0.05, `stuck at ${q.map((v) => v.toFixed(2))} heading for ${w}`);
    p = q;
  }
  // across the open end by the pool
  const e = walkTo([-1.3, 170.8], [2.15, 170.6]);
  assert.ok(e[0] > 2.1, `the aft end is open to x ${e[0]}`);
});

test('water, garden and benches block walking; the path keeps >= 1.0 m between nav edges (1.8 m between things)', () => {
  for (const z of [145, 148, 151, 155, 158, 160.5, 162.4, 165, 167.5]) {
    const q = walkTo([-1.1, z], [2.4, z]);
    const x = q[0];
    // stops short of the kerb by the wall clearance
    for (let t = x + 0.05; t < 2.2; t += 0.1) assert.equal(heightAt(t + OX, z + OZ, Y1), null, `walkable at ${t.toFixed(2)}, ${z}`);
    const w = walkTo([-1.1, z], [-2.6, z])[0];
    assert.ok(x - w >= 1.0, `only ${(x - w).toFixed(2)} m to walk at z ${z}`);
  }
  const seat = walkTo([-1.1, 156.4], [-2.6, 156.4]);
  assert.ok(seat[0] > -2.1 + PLAYER.wallClearance * 0.7, `walked into the bench (${seat[0].toFixed(2)})`);
});

test('for the Atrium: the floral arrangement and the teapot steam build on their own', () => {
  const f = buildFloralArrangement(stubLib);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  f.group.updateMatrixWorld(true);
  let tris = 0;
  for (const o of f.meshes) {
    assert.ok(typeof o.userData.mat === 'string' && typeof o.userData.bake === 'string', `${o.name}: untagged`);
    const p = o.geometry.getAttribute('position');
    const im = o as THREE.InstancedMesh;
    if (/:0$/.test(o.name) || !im.isInstancedMesh) tris += ((o.geometry.index?.count ?? p.count) / 3) * (im.isInstancedMesh ? im.count : 1);
    for (let i = 0; i < (im.isInstancedMesh ? im.count : 1); i++) {
      if (im.isInstancedMesh) {
        im.getMatrixAt(i, m);
        m.premultiply(im.matrixWorld);
      } else m.copy(o.matrixWorld);
      box.expandByPoint(v.setFromMatrixPosition(m));
    }
  }
  console.log(`     ${f.meshes.length} meshes, ${(tris / 1000).toFixed(1)}k triangles near, origins within ${box.max.toArray().map((q) => q.toFixed(2)).join(', ')}`);
  assert.ok(box.max.y <= f.height && Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) <= f.radius, 'outside its declared size');
  const s = buildTeaSteam();
  assert.ok((s.material as THREE.Material).transparent && s.userData.noShadow === true);
});

setTrainRegions([], flagshipDockedOffset(), () => false);
console.log(`\n${passed} flagship grove checks passed`);
