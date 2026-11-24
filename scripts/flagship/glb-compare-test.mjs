import assert from 'node:assert/strict';
import { compareGltfJson, parseGlbJson } from './glb-compare.mjs';

// Tiny glTF JSON builder: each mesh is one primitive with POSITION bounds and an index accessor of `tris * 3` entries.
const gltf = ({ meshes }) => {
  const accessors = [];
  const out = {
    asset: { version: '2.0' },
    accessors,
    meshes: meshes.map((m) => {
      const pos = accessors.push({ componentType: 5126, count: 8, type: 'VEC3', min: m.min, max: m.max }) - 1;
      const idx = accessors.push({ componentType: 5123, count: m.tris * 3, type: 'SCALAR' }) - 1;
      return { name: m.name, primitives: [{ attributes: { POSITION: pos }, indices: idx }] };
    }),
  };
  return out;
};
const withTris = (a, tris) => ({ meshes: a.meshes.map((m) => ({ ...m, tris })) });
const withMax = (a, max) => ({ meshes: a.meshes.map((m) => ({ ...m, max })) });
const a = { meshes: [{ name: 'lab:floor1', tris: 12, min: [0, 0, 0], max: [1, 1, 1] }] };

assert.deepEqual(compareGltfJson(gltf(a), gltf(a), 1e-4), []);
assert.match(compareGltfJson(gltf(a), gltf({ meshes: [] }), 1e-4)[0], /lab:floor1 missing/);
assert.match(compareGltfJson(gltf(a), gltf(withTris(a, 14)), 1e-4)[0], /triangle count/);
assert.match(compareGltfJson(gltf(a), gltf(withMax(a, [1, 1, 1.01])), 1e-4)[0], /bounds/);
// within tolerance passes
assert.deepEqual(compareGltfJson(gltf(a), gltf(withMax(a, [1, 1, 1.00005])), 1e-4), []);
// a renamed duplicate (Blender '.001') is reported as missing, and the extra mesh is reported
const renamed = { meshes: [{ ...a.meshes[0], name: 'lab:floor1.001' }] };
const msgs = compareGltfJson(gltf(a), gltf(renamed), 1e-4);
assert.ok(msgs.some((m) => /lab:floor1 missing/.test(m)), msgs.join('|'));
assert.ok(msgs.some((m) => /lab:floor1\.001 unexpected/.test(m)), msgs.join('|'));
// primitives sharing a mesh name are summed / unioned
const two = gltf(a);
two.accessors.push({ componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }, { componentType: 5123, count: 6, type: 'SCALAR' });
two.meshes[0].primitives.push({ attributes: { POSITION: 2 }, indices: 3 });
assert.match(compareGltfJson(gltf(a), two, 1e-4)[0], /triangle count/);
// non-indexed primitive: triangles = POSITION count / 3
const nonIdx = gltf(a);
delete nonIdx.meshes[0].primitives[0].indices;
nonIdx.accessors[0].count = 36;
assert.deepEqual(compareGltfJson(gltf(a), nonIdx, 1e-4), []);

// meshes are keyed by the NODE name when a node instances them (three.js leaves glTF mesh names empty)
const byNode = (name, mesh) => { const g = gltf({ meshes: [{ ...mesh, name: undefined }] }); g.nodes = [{ name, mesh: 0 }]; return g; };
assert.deepEqual(compareGltfJson(byNode('lab:wall', a.meshes[0]), byNode('lab:wall', a.meshes[0]), 1e-4), []);
assert.match(compareGltfJson(byNode('lab:wall', a.meshes[0]), byNode('lab:wall.001', a.meshes[0]), 1e-4)[0], /lab:wall missing/);

// GLB container parsing
const json = Buffer.from(JSON.stringify(gltf(a)));
const pad = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20);
const jchunk = Buffer.concat([json, pad]);
const head = Buffer.alloc(20);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + jchunk.length, 8);
head.writeUInt32LE(jchunk.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
assert.deepEqual(parseGlbJson(Buffer.concat([head, jchunk])).meshes[0].name, 'lab:floor1');
assert.throws(() => parseGlbJson(Buffer.from('not a glb at all, definitely not')), /not a GLB/);
console.log('glb-compare-test: ok');
