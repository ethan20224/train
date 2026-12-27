// The Bow amphitheatre: geometry hygiene, prow clearance, walking the tiers. Run: ./node_modules/.bin/tsx scripts/flagship-bow-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { PLAYER } from '../src/layout';
import { bowEnd } from '../src/flagship/exterior/prow';
import { INTERIOR_MATS } from '../src/flagship/interior/materials';
import { PROMENADE, buildPromenadeSection } from '../src/flagship/interior/promenade';
import { IX, bodyHalfWidth, flagshipDockedOffset } from '../src/flagship/interior/section';
import { BOW } from '../src/flagship/interior/sections/bow';
import { heightAt, resolve, setTrainRegions } from '../src/player/navigation';

let passed = 0;
const test = (n: string, fn: () => void): void => {
  fn();
  passed++;
  console.log(`ok   ${n}`);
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
const t0 = performance.now();
const bow = buildPromenadeSection('bow', stubLib);
console.log(`     built in ${(performance.now() - t0).toFixed(0)} ms: ${bow.meshes.length} meshes, ${(bow.meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0) / 1000).toFixed(0)}k triangles`);
const verts = (f: (v: THREE.Vector3, m: THREE.Mesh) => void): void => {
  const v = new THREE.Vector3();
  for (const m of bow.meshes) {
    const pos = m.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) f(v.fromBufferAttribute(pos, k), m);
  }
};

test('tags, finite geometry and budget', () => {
  for (const m of bow.meshes) {
    assert.ok((INTERIOR_MATS as readonly string[]).includes(m.userData.mat as string), `${m.name}: ${String(m.userData.mat)}`);
    assert.ok(['lightmap', 'vertex', 'leaf'].includes(m.userData.bake as string), m.name);
  }
  verts((v, m) => assert.ok(Number.isFinite(v.x + v.y + v.z), `${m.name}: NaN`));
});

test('the room stays inside the train: flanks 0.15 m in, the prow behind its glass, the pit above the underframe', () => {
  const p = bowEnd();
  verts((v, m) => {
    assert.ok(v.y >= BOW.y[3] - 0.21, `${m.name}: ${v.y.toFixed(3)} below the pit`);
    if (v.z >= 3.3) {
      const env = v.y < 1 ? 2.96 : bodyHalfWidth(v.y, v.z);
      assert.ok(Math.abs(v.x) <= env - IX.linerInset + 2e-3, `${m.name}: x ${v.x.toFixed(3)} at y ${v.y.toFixed(2)} z ${v.z.toFixed(2)} (body ${env.toFixed(3)})`);
      return;
    }
    // ahead of the shell: behind the raked face, inside the flank
    const y = Math.max(v.y, 0.995);
    assert.ok(v.z > p.zf(Math.min(Math.abs(v.x), 2.9), y) + 0.01, `${m.name}: through the glass at (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`);
    assert.ok(Math.abs(v.x) < bodyHalfWidth(y, 4) - 0.015, `${m.name}: through the corner at (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`);
  });
});

test('three tiers step down to a pit below Deck 1', () => {
  const [y0, y1, y2, y3] = BOW.y;
  assert.equal(y0, IX.floor[1]);
  assert.ok(y0 > y1 && y1 > y2 && y2 > IX.floor[0] && y3 < IX.floor[0], `${y0} ${y1} ${y2} ${y3}`);
});

// ------------------------------------------------------------------------------------------------ walking
setTrainRegions(bow.regions, flagshipDockedOffset(), () => true);
const [OX, OY, OZ] = flagshipDockedOffset();
const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x + OX, y + OY, z + OZ);
const loc = (p: THREE.Vector3): string => `(${(p.x - OX).toFixed(2)}, ${(p.y - OY).toFixed(2)}, ${(p.z - OZ).toFixed(2)})`;
function go(p: THREE.Vector3, wps: [number, number][], strict = true): THREE.Vector3 {
  let cur = p.clone();
  for (const [lx, lz] of wps) {
    let stuck = 0;
    for (let k = 0; k < 4000; k++) {
      const dx = lx + OX - cur.x;
      const dz = lz + OZ - cur.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.02) break;
      const st = Math.min(0.06, d);
      const r = resolve(cur, new THREE.Vector3(cur.x + (dx / d) * st, cur.y, cur.z + (dz / d) * st));
      assert.ok(Math.abs(r.y - cur.y) < 0.2, `a drop of ${(cur.y - r.y).toFixed(2)} m at ${loc(r)}`);
      if (Math.hypot(r.x - cur.x, r.z - cur.z) < 1e-4) {
        if (++stuck > 3) {
          if (strict) throw new Error(`stuck at ${loc(cur)} heading for (${lx}, ${lz})`);
          break;
        }
      } else stuck = 0;
      cur = r;
    }
  }
  return cur;
}
const onY = (p: THREE.Vector3, y: number, what: string): void => assert.ok(Math.abs(p.y - OY - y) < 1e-6, `${what}: at ${loc(p)}`);

test('Promenade -> overlook -> upper terrace -> middle terrace -> pit, down either flank and back up', () => {
  const cx = PROMENADE.centreX;
  for (const s of [-1, 1] as const) {
    const xa = s * 2.2;
    const start = at(cx, IX.floor[1], 14);
    let p = go(start, [[cx, 11.9], [xa, 11.9], [xa, 8.3]]);
    onY(p, BOW.y[1], 'upper terrace');
    p = go(p, [[xa, 7.7], [s * 1.0, 9.2], [0, 9.3], [s * 1.0, 9.2], [xa, 7.7], [xa, 5.1]]);
    onY(p, BOW.y[2], 'middle terrace');
    p = go(p, [[0, 5.3], [0, 6.3], [0, 5.3], [xa, 5.1], [xa, 2.45]]);
    onY(p, BOW.y[3], 'pit');
    p = go(p, [[s * 1.4, 2.15], [0, 2.1]]);
    onY(p, BOW.y[3], 'at the glass');
    p = go(p, [[s * 1.4, 2.15], [xa, 2.45], [xa, 5.1], [xa, 8.3], [xa, 11.9], [cx, 11.9], [cx, 14]]);
    onY(p, IX.floor[1], 'back on the Promenade');
  }
});

test('nobody walks off a tier, through the glass or through the furniture', () => {
  const starts: [number, number, number][] = [[0, 0, 11.6], [0, 1, 9.2], [0, 2, 5.3], [0, 3, 2.1], [2.2, 0, 11.9], [-2.2, 1, 7.9], [2.2, 2, 4.9], [2.2, 3, 2.4]];
  for (const [x, k, z] of starts) {
    const from = at(x, BOW.y[k]!, z);
    assert.ok(heightAt(from.x, from.z, from.y) !== null, `start ${loc(from)} not walkable`);
    for (let a = 0; a < 24; a++) {
      const th = (a / 24) * Math.PI * 2;
      const q = go(from, [[x + 9 * Math.cos(th), z + 9 * Math.sin(th)]], false); // asserts no drops on the way
      const lx = q.x - OX, lz = q.z - OZ, ly = q.y - OY;
      assert.ok(Math.abs(lx) <= 2.8 - PLAYER.wallClearance + 1e-3, `through a flank at ${loc(q)}`);
      assert.ok(lz >= 1.75, `through the glass at ${loc(q)}`);
      const rail = (e: { Z: number; R: number }): number => e.Z - e.R + Math.sqrt(e.R ** 2 - Math.min(Math.abs(lx), 1.7) ** 2);
      if (Math.abs(lx) < BOW.xAisle && Math.abs(ly - BOW.y[0]) < 1e-6) assert.ok(lz > rail(BOW.edges[0]) + 0.3, `off the overlook at ${loc(q)}`);
      if (Math.abs(lx) < BOW.xAisle && Math.abs(ly - BOW.y[1]) < 1e-6) assert.ok(lz > rail(BOW.edges[1]) + 0.3 && lz < rail(BOW.edges[0]) - 0.6, `upper terrace at ${loc(q)}`);
      if (Math.abs(lx) < BOW.xAisle && Math.abs(ly - BOW.y[2]) < 1e-6) assert.ok(lz > 4.5 && lz < rail(BOW.edges[1]) - 0.6, `middle terrace at ${loc(q)}`);
    }
  }
});

console.log(`\n${passed} flagship bow checks passed`);
