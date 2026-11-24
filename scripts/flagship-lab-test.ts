// Flagship lab room skeleton (Phase 0, Task 4). Run: ./node_modules/.bin/tsx scripts/flagship-lab-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { FLAGSHIP, flagshipDeckY } from '../src/layout';
import { LAB, buildLabRoomSkeleton, insideLabExclusion } from '../src/flagship/lab/labRoom';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };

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

const { meshes, anchors } = buildLabRoomSkeleton(stubLib);
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E1 = new THREE.Vector3(), E2 = new THREE.Vector3();
const tris = (g: THREE.BufferGeometry): number[][] => {
  const pos = g.getAttribute('position');
  const idx = g.index;
  const n = idx ? idx.count : pos.count;
  const out: number[][] = [];
  for (let i = 0; i < n; i += 3) out.push(idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2]);
  return out;
};
const byName = (n: string): THREE.Mesh => {
  const m = meshes.find((x) => x.name === n);
  assert.ok(m, `missing mesh ${n}`);
  return m;
};
const bbox = (m: THREE.Mesh): THREE.Box3 => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.clone(); };

test('every mesh named lab:*, unique, with a material tag', () => {
  const names = meshes.map((m) => m.name);
  assert.ok(names.length > 0);
  assert.ok(names.every((n) => n.startsWith('lab:')));
  assert.equal(new Set(names).size, names.length);
  assert.ok(meshes.every((m) => typeof m.userData.mat === 'string'));
});

test('every geometry has position, normal, uv and no degenerate triangles', () => {
  for (const m of meshes) {
    const g = m.geometry;
    for (const a of ['position', 'normal', 'uv']) assert.ok(g.getAttribute(a), `${m.name} lacks ${a}`);
    const pos = g.getAttribute('position');
    for (const t of tris(g)) {
      A.fromBufferAttribute(pos, t[0]); B.fromBufferAttribute(pos, t[1]); C.fromBufferAttribute(pos, t[2]);
      const area = E1.subVectors(B, A).cross(E2.subVectors(C, A)).length() / 2;
      assert.ok(area > 1e-8, `${m.name}: degenerate triangle (area ${area})`);
    }
  }
});

test('triangle winding agrees with vertex normals (no inside-out faces)', () => {
  const nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const nor = m.geometry.getAttribute('normal');
    for (const t of tris(m.geometry)) {
      A.fromBufferAttribute(pos, t[0]); B.fromBufferAttribute(pos, t[1]); C.fromBufferAttribute(pos, t[2]);
      const face = E1.subVectors(B, A).cross(E2.subVectors(C, A)).normalize();
      nA.fromBufferAttribute(nor, t[0]); nB.fromBufferAttribute(nor, t[1]); nC.fromBufferAttribute(nor, t[2]);
      const avg = nA.add(nB).add(nC).normalize();
      assert.ok(face.dot(avg) > 0.5, `${m.name}: face normal disagrees with vertex normals (dot ${face.dot(avg).toFixed(3)})`);
    }
  }
});

// the exterior shell overhangs both ends by 2 cm so its caps never share a plane with the interior end walls
test('fits inside the body envelope', () => {
  const box = new THREE.Box3();
  for (const m of meshes) box.union(bbox(m));
  assert.ok(box.max.x <= FLAGSHIP.bodyWidth / 2 + 1e-6 && box.min.x >= -FLAGSHIP.bodyWidth / 2 - 1e-6, `x ${box.min.x}..${box.max.x}`);
  assert.ok(box.min.z >= LAB.zMin - 0.0201 && box.max.z <= LAB.zMin + LAB.length + 0.0201, `z ${box.min.z}..${box.max.z}`);
});

test('deck floors at the right heights', () => {
  assert.ok(Math.abs(bbox(byName('lab:floor1')).max.y - (flagshipDeckY(1) + LAB.floorLift)) < 1e-6);
  assert.ok(Math.abs(bbox(byName('lab:gallery')).max.y - (flagshipDeckY(2) + LAB.floorLift)) < 1e-6);
});

test('anchors inside the room', () => {
  const pts = [anchors.sofa, anchors.tree, ...anchors.lamps, ...anchors.cove.flat()];
  for (const p of pts) {
    assert.ok(Math.abs(p[0]) <= 2.8, `x ${p[0]}`);
    assert.ok(p[2] >= LAB.zMin && p[2] <= LAB.zMin + LAB.length, `z ${p[2]}`);
  }
  assert.ok(anchors.lamps.length >= 2 && anchors.cove.length >= 2);
  const s = anchors.sunDirection;
  assert.ok(Math.abs(Math.hypot(s[0], s[1], s[2]) - 1) < 1e-9);
});

const allTris = (): { c: THREE.Vector3; n: THREE.Vector3; area: number; a: THREE.Vector3; b: THREE.Vector3; cc: THREE.Vector3; mesh: string; min: THREE.Vector3; max: THREE.Vector3 }[] => {
  const out = [];
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    for (const t of tris(m.geometry)) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, t[0]);
      const b = new THREE.Vector3().fromBufferAttribute(pos, t[1]);
      const cc = new THREE.Vector3().fromBufferAttribute(pos, t[2]);
      const cr = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(cc, a));
      const area = cr.length() / 2;
      out.push({ c: new THREE.Vector3().add(a).add(b).add(cc).multiplyScalar(1 / 3), n: cr.clone().normalize(), area, a, b, cc, mesh: m.name,
        min: new THREE.Vector3(Math.min(a.x, b.x, cc.x), Math.min(a.y, b.y, cc.y), Math.min(a.z, b.z, cc.z)),
        max: new THREE.Vector3(Math.max(a.x, b.x, cc.x), Math.max(a.y, b.y, cc.y), Math.max(a.z, b.z, cc.z)) });
    }
  }
  return out;
};

test('no sliver triangles (aspect = height / longest edge >= 1e-3)', () => {
  const bad: string[] = [];
  for (const t of allTris()) {
    const l = Math.max(t.a.distanceTo(t.b), t.b.distanceTo(t.cc), t.cc.distanceTo(t.a));
    const aspect = (2 * t.area) / (l * l);
    if (aspect < 1e-3) bad.push(`${t.mesh} aspect ${aspect.toExponential(2)} at ${t.c.toArray().map((v) => v.toFixed(2)).join(',')}`);
  }
  assert.equal(bad.length, 0, `${bad.length} slivers, e.g. ${bad.slice(0, 5).join(' | ')}`);
});

test('no two triangles are coplanar, overlapping and within 1 mm (either facing)', () => {
  const T = allTris();
  const cell = 1;
  const grid = new Map<string, number[]>();
  T.forEach((t, i) => {
    for (let x = Math.floor(t.min.x / cell); x <= Math.floor(t.max.x / cell); x++)
      for (let y = Math.floor(t.min.y / cell); y <= Math.floor(t.max.y / cell); y++)
        for (let z = Math.floor(t.min.z / cell); z <= Math.floor(t.max.z / cell); z++) {
          const k = `${x},${y},${z}`;
          (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
        }
  });
  const inside = (p: THREE.Vector3, t: (typeof T)[number]): boolean => {
    const v0 = E1.subVectors(t.b, t.a), v1 = E2.subVectors(t.cc, t.a), v2 = new THREE.Vector3().subVectors(p, t.a);
    const d00 = v0.dot(v0), d01 = v0.dot(v1), d11 = v1.dot(v1), d20 = v2.dot(v0), d21 = v2.dot(v1);
    const den = d00 * d11 - d01 * d01;
    if (Math.abs(den) < 1e-20) return false;
    const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den, u = 1 - v - w;
    const eps = 1e-4;
    return u > eps && v > eps && w > eps;
  };
  const seen = new Set<number>();
  const bad: string[] = [];
  const tmp = new THREE.Vector3();
  for (const ids of grid.values()) {
    for (let a = 0; a < ids.length; a++) {
      for (let b = a + 1; b < ids.length; b++) {
        const i = Math.min(ids[a]!, ids[b]!), j = Math.max(ids[a]!, ids[b]!);
        const key = i * T.length + j;
        if (seen.has(key)) continue;
        const p = T[i]!, q = T[j]!;
        if (Math.abs(p.n.dot(q.n)) < 0.99999) continue;
        if (Math.abs(p.n.dot(tmp.subVectors(q.c, p.a))) > 1e-3 || Math.abs(q.n.dot(tmp.subVectors(p.c, q.a))) > 1e-3) continue;
        seen.add(key);
        if (inside(p.c, q) || inside(q.c, p)) bad.push(`${p.mesh}/${q.mesh} ${p.n.dot(q.n) > 0 ? 'same' : 'opposite'} facing at ${p.c.toArray().map((v) => v.toFixed(2)).join(',')}`);
      }
    }
  }
  const byPair = new Map<string, { n: number; ex: string }>();
  for (const b of bad) { const [k, at] = b.split(' at ') as [string, string]; const e = byPair.get(k) ?? { n: 0, ex: at }; e.n++; byPair.set(k, e); }
  assert.equal(bad.length, 0, `${bad.length} overlapping coplanar pairs: ${[...byPair].map(([k, v]) => `${k} x${v.n} (e.g. ${v.ex})`).join('; ')}`);
});

test('vertex-baked meshes keep every edge <= ~0.25 m', () => {
  for (const m of meshes.filter((x) => x.userData.bake === 'vertex')) {
    const pos = m.geometry.getAttribute('position');
    for (const t of tris(m.geometry)) {
      A.fromBufferAttribute(pos, t[0]); B.fromBufferAttribute(pos, t[1]); C.fromBufferAttribute(pos, t[2]);
      const l = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A));
      assert.ok(l <= 0.2501 * 1.01, `${m.name}: edge ${l.toFixed(3)} m`);
    }
  }
});

test('report: triangles per mesh', () => {
  const rows = meshes.map((m) => `${m.name}(${String(m.userData.bake)}) ${tris(m.geometry).length}`);
  console.log(`     ${rows.join(', ')}`);
  console.log(`     total ${meshes.reduce((n, m) => n + tris(m.geometry).length, 0)} triangles`);
});

test('every mesh is tagged userData.bake lightmap or vertex', () => {
  for (const m of meshes) assert.ok(m.userData.bake === 'lightmap' || m.userData.bake === 'vertex', `${m.name}: bake=${String(m.userData.bake)}`);
});

test('context-export exclusion volume covers the lamp arms that intrude, not the post outside', () => {
  const zl = LAB.zMin + 5.4;
  assert.ok(insideLabExclusion(2.58, 3.7, zl) && insideLabExclusion(-2.58, 3.9, zl), 'arm globes inside');
  assert.ok(!insideLabExclusion(3.7, 3.7, zl), 'post at x 3.7 is outside');
  assert.ok(!insideLabExclusion(0, 3, LAB.zMin - 0.5) && !insideLabExclusion(0, 3, LAB.zMin + LAB.length + 0.5));
  assert.ok(insideLabExclusion(0, 0.5, LAB.zMin + 7) && !insideLabExclusion(0, -0.5, LAB.zMin + 7));
});

test('glass is a single polygon per pane: no coincident opposite-facing glass triangles', () => {
  const g = meshes.find((m) => m.name === 'lab:glass')!;
  assert.equal((g.material as THREE.Material).side, THREE.DoubleSide);
});

console.log(`\n${passed} flagship lab checks passed`);
