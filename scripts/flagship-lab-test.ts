// Flagship lab room skeleton (Phase 0, Task 4). Run: ./node_modules/.bin/tsx scripts/flagship-lab-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { FLAGSHIP, flagshipDeckY } from '../src/layout';
import { LAB, buildLabRoomSkeleton } from '../src/flagship/lab/labRoom';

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

test('fits inside the body envelope', () => {
  const box = new THREE.Box3();
  for (const m of meshes) box.union(bbox(m));
  assert.ok(box.max.x <= FLAGSHIP.bodyWidth / 2 + 1e-6 && box.min.x >= -FLAGSHIP.bodyWidth / 2 - 1e-6, `x ${box.min.x}..${box.max.x}`);
  assert.ok(box.min.z >= LAB.zMin - 1e-3 && box.max.z <= LAB.zMin + LAB.length + 1e-3, `z ${box.min.z}..${box.max.z}`);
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

console.log(`\n${passed} flagship lab checks passed`);
