// Pure helpers to compare two glTF JSON documents mesh by mesh (used to prove the Blender round trip kept the
// skeleton intact: same names, same triangle counts, same bounds).

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

/** Returns the parsed JSON chunk of a binary glTF. */
export function parseGlbJson(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== GLB_MAGIC) throw new Error('not a GLB (bad magic)');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== JSON_CHUNK || 20 + len > buf.length) throw new Error('not a GLB (first chunk is not JSON)');
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

/**
 * Per named mesh (the node name when a node instances the mesh, else the mesh name): triangle count summed over its
 * primitives and the union of the POSITION accessor bounds. Primitives that are not triangle lists are ignored.
 */
export function summarizeMeshes(gltf) {
  const out = new Map();
  const meshes = gltf.meshes ?? [];
  const accessors = gltf.accessors ?? [];
  const add = (name, mesh) => {
    const entry = out.get(name) ?? { tris: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const p of mesh.primitives ?? []) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const pos = accessors[p.attributes?.POSITION];
      if (!pos) continue;
      entry.tris += (p.indices !== undefined ? accessors[p.indices].count : pos.count) / 3;
      for (let i = 0; i < 3; i++) {
        entry.min[i] = Math.min(entry.min[i], pos.min?.[i] ?? NaN);
        entry.max[i] = Math.max(entry.max[i], pos.max?.[i] ?? NaN);
      }
    }
    out.set(name, entry);
  };
  const named = new Set();
  for (const node of gltf.nodes ?? []) {
    if (node.mesh === undefined || !meshes[node.mesh]) continue;
    named.add(node.mesh);
    add(node.name ?? meshes[node.mesh].name ?? `mesh${node.mesh}`, meshes[node.mesh]);
  }
  meshes.forEach((m, i) => {
    if (!named.has(i) && m.name) add(m.name, m);
  });
  return out;
}

/** @returns {string[]} mismatch messages; empty means the two documents agree. */
export function compareGltfJson(a, b, tol) {
  const A = summarizeMeshes(a);
  const B = summarizeMeshes(b);
  const msgs = [];
  for (const [name, ma] of A) {
    const mb = B.get(name);
    if (!mb) {
      msgs.push(`mesh ${name} missing in the second document`);
      continue;
    }
    if (ma.tris !== mb.tris) msgs.push(`mesh ${name}: triangle count ${ma.tris} vs ${mb.tris}`);
    for (const [label, va, vb] of [['min', ma.min, mb.min], ['max', ma.max, mb.max]]) {
      for (let i = 0; i < 3; i++) {
        // NaN (missing bounds) compares false against tol, so it is reported rather than silently accepted.
        if (!(Math.abs(va[i] - vb[i]) <= tol)) {
          msgs.push(`mesh ${name}: bounds ${label}[${'xyz'[i]}] ${va[i]} vs ${vb[i]} (tol ${tol})`);
          break;
        }
      }
    }
  }
  for (const name of B.keys()) if (!A.has(name)) msgs.push(`mesh ${name} unexpected in the second document (renamed or added)`);
  return msgs;
}
