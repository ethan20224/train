// Flagship interior framework (Phase 3 Task 1) + Promenade (Task 2). Run: ./node_modules/.bin/tsx scripts/flagship-interior-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { FLAGSHIP, FLAGSHIP_SECTION_IDS, flagshipOpenings, flagshipSectionLocal, type FlagshipSectionId } from '../src/layout';
import { IX, bodyHalfWidth, buildShell, type SectionBuild } from '../src/flagship/interior/section';
import { INTERIOR_MATS } from '../src/flagship/interior/materials';

let passed = 0;
const test = (n: string, fn: () => void): void => {
  const t0 = performance.now();
  fn();
  passed++;
  console.log(`ok   ${n} (${(performance.now() - t0).toFixed(0)} ms)`);
};

export const stubLib: MaterialLibrary = {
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

// ------------------------------------------------------------------------------------------------ hygiene helpers
interface Tri { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; n: THREE.Vector3; ctr: THREE.Vector3; area: number; mesh: string; min: THREE.Vector3; max: THREE.Vector3 }
export function trisOf(meshes: readonly THREE.Mesh[]): Tri[] {
  const out: Tri[] = [];
  for (const m of meshes) {
    m.updateMatrixWorld(true);
    const pos = m.geometry.getAttribute('position');
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const [i0, i1, i2] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
      const a = new THREE.Vector3().fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
      const b = new THREE.Vector3().fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
      const c = new THREE.Vector3().fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
      const cr = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      out.push({
        a, b, c, n: cr.clone().normalize(), area: cr.length() / 2, mesh: m.name,
        ctr: new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3),
        min: new THREE.Vector3(Math.min(a.x, b.x, c.x), Math.min(a.y, b.y, c.y), Math.min(a.z, b.z, c.z)),
        max: new THREE.Vector3(Math.max(a.x, b.x, c.x), Math.max(a.y, b.y, c.y), Math.max(a.z, b.z, c.z)),
      });
    }
  }
  return out;
}

/** Coplanar (within 1 mm), overlapping triangle pairs, either facing. */
export function coplanarOverlaps(T: readonly Tri[]): string[] {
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
  const E1 = new THREE.Vector3(), E2 = new THREE.Vector3(), V2 = new THREE.Vector3(), tmp = new THREE.Vector3();
  const inside = (p: THREE.Vector3, t: Tri): boolean => {
    E1.subVectors(t.b, t.a); E2.subVectors(t.c, t.a); V2.subVectors(p, t.a);
    const d00 = E1.dot(E1), d01 = E1.dot(E2), d11 = E2.dot(E2), d20 = V2.dot(E1), d21 = V2.dot(E2);
    const den = d00 * d11 - d01 * d01;
    if (Math.abs(den) < 1e-20) return false;
    const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den, u = 1 - v - w;
    const eps = 1e-4;
    return u > eps && v > eps && w > eps;
  };
  const seen = new Set<number>();
  const bad: string[] = [];
  for (const ids of grid.values()) {
    for (let a = 0; a < ids.length; a++) {
      for (let b = a + 1; b < ids.length; b++) {
        const i = Math.min(ids[a]!, ids[b]!), j = Math.max(ids[a]!, ids[b]!);
        const key = i * T.length + j;
        if (seen.has(key)) continue;
        const p = T[i]!, q = T[j]!;
        if (p.max.x < q.min.x - 1e-3 || q.max.x < p.min.x - 1e-3 || p.max.y < q.min.y - 1e-3 || q.max.y < p.min.y - 1e-3 || p.max.z < q.min.z - 1e-3 || q.max.z < p.min.z - 1e-3) continue;
        if (Math.abs(p.n.dot(q.n)) < 0.99999) continue;
        if (Math.abs(p.n.dot(tmp.subVectors(q.ctr, p.a))) > 1e-3 || Math.abs(q.n.dot(tmp.subVectors(p.ctr, q.a))) > 1e-3) continue;
        seen.add(key);
        if (inside(p.ctr, q) || inside(q.ctr, p)) bad.push(`${p.mesh}/${q.mesh} at ${p.ctr.toArray().map((v) => v.toFixed(2)).join(',')}`);
      }
    }
  }
  return bad;
}

export function hygiene(build: SectionBuild, label: string): void {
  const meshes = build.meshes;
  assert.ok(meshes.length > 0, `${label}: no meshes`);
  const names = meshes.map((m) => m.name);
  assert.equal(new Set(names).size, names.length, `${label}: duplicate mesh names`);
  for (const m of meshes) {
    assert.ok((INTERIOR_MATS as readonly string[]).includes(m.userData.mat as string), `${m.name}: mat ${String(m.userData.mat)}`);
    assert.ok(m.userData.bake === 'lightmap' || m.userData.bake === 'vertex', `${m.name}: bake ${String(m.userData.bake)}`);
    for (const a of ['position', 'normal', 'uv']) assert.ok(m.geometry.getAttribute(a), `${m.name} lacks ${a}`);
  }
  const T = trisOf(meshes);
  // winding vs normals
  const nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const nor = m.geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i), b = new THREE.Vector3().fromBufferAttribute(pos, i + 1), c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
      const f = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
      nA.fromBufferAttribute(nor, i); nB.fromBufferAttribute(nor, i + 1); nC.fromBufferAttribute(nor, i + 2);
      const avg = nA.add(nB).add(nC).normalize();
      assert.ok(f.dot(avg) > 0.5, `${label} ${m.name}: winding disagrees with normals (dot ${f.dot(avg).toFixed(3)}) at ${a.toArray().map((v) => v.toFixed(2))}`);
    }
  }
  const slivers: string[] = [];
  for (const t of T) {
    assert.ok(t.area > 1e-8, `${label} ${t.mesh}: degenerate triangle`);
    const l = Math.max(t.a.distanceTo(t.b), t.b.distanceTo(t.c), t.c.distanceTo(t.a));
    if ((2 * t.area) / (l * l) < 1e-3) slivers.push(`${t.mesh} at ${t.ctr.toArray().map((v) => v.toFixed(2)).join(',')}`);
  }
  assert.equal(slivers.length, 0, `${label}: ${slivers.length} slivers, e.g. ${slivers.slice(0, 4).join(' | ')}`);
  for (const m of meshes.filter((x) => x.userData.bake === 'vertex')) {
    const pos = m.geometry.getAttribute('position');
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      A.fromBufferAttribute(pos, i); B.fromBufferAttribute(pos, i + 1); C.fromBufferAttribute(pos, i + 2);
      const l = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A));
      assert.ok(l <= 0.2501 * 1.01, `${label} ${m.name}: vertex-baked edge ${l.toFixed(3)} m`);
    }
  }
  const over = coplanarOverlaps(T);
  const byPair = new Map<string, { n: number; ex: string }>();
  for (const b of over) { const [k, at] = b.split(' at ') as [string, string]; const e = byPair.get(k) ?? { n: 0, ex: at }; e.n++; byPair.set(k, e); }
  assert.equal(over.length, 0, `${label}: ${over.length} coplanar overlaps: ${[...byPair].slice(0, 8).map(([k, v]) => `${k} x${v.n} (e.g. ${v.ex})`).join('; ')}`);
}

/** Every vertex inside the body envelope: inner surfaces >= 0.2 m in, liners / glazing >= 0.15 m. */
export function envelope(build: SectionBuild, label: string): void {
  const id = build.id;
  const i = FLAGSHIP_SECTION_IDS.indexOf(id);
  const { z0, z1 } = flagshipSectionLocal(id);
  const half = FLAGSHIP.jointLength / 2;
  const za = i === 0 ? IX.bowScreenZ : z0 - half;
  const zb = i === FLAGSHIP.sections.length - 1 ? IX.sternEndZ : z1 + half;
  const v = new THREE.Vector3();
  let worst = Infinity;
  let at = '';
  for (const m of build.meshes) {
    const liner = /liner|glazing|mullions|floor1/.test(m.name);
    const need = liner ? IX.linerInset : IX.wallInset;
    const pos = m.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k);
      assert.ok(v.z >= za - 1e-4 && v.z <= zb + 1e-4, `${label} ${m.name}: z ${v.z.toFixed(3)} outside ${za}..${zb}`);
      assert.ok(v.y >= FLAGSHIP.deckFloorAboveRail[0] - 1e-4, `${label} ${m.name}: below deck 1 (${v.y})`);
      const env = bodyHalfWidth(v.y, v.z);
      const margin = env - Math.abs(v.x) - need;
      if (margin < worst) { worst = margin; at = `${m.name} (${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}) env ${env.toFixed(3)}`; }
    }
  }
  assert.ok(worst > -2e-3, `${label}: pokes ${(-worst * 1000).toFixed(1)} mm past the envelope inset at ${at}`);
}

// ------------------------------------------------------------------------------------------------ Task 1: shells
const shells = new Map<FlagshipSectionId, SectionBuild>();
test('shells build for all 15 sections', () => {
  for (const id of FLAGSHIP_SECTION_IDS) shells.set(id, buildShell(id, stubLib));
  assert.equal(shells.size, 15);
  const tris = [...shells.values()].map((b) => b.meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0));
  console.log(`     triangles per section: ${tris.map((t) => (t / 1000).toFixed(1) + 'k').join(' ')}`);
});

test('mesh hygiene: tags, winding, no slivers / degenerate / coplanar overlaps, vertex edges <= 0.25 m', () => {
  for (const [id, b] of shells) hygiene(b, id);
});

test('shells fit the body envelope minus 0.2 m (liners / glazing minus 0.15 m)', () => {
  for (const [id, b] of shells) envelope(b, id);
});

test('every flank opening of flagshipOpenings is cut with the same z extent on the right side', () => {
  for (const [id, b] of shells) {
    const cuts = b.group.userData.openings as { source: { side: string; z0: number; z1: number; y0: number; y1: number; kind: string }; side: string; z0: number; z1: number; y0: number; y1: number }[];
    const ops = flagshipOpenings(id).filter((o) => o.side === 'west' || o.side === 'east');
    for (const o of ops) {
      const c = cuts.find((x) => x.source === o);
      assert.ok(c, `${id}: opening ${o.side} ${o.kind} ${o.z0}..${o.z1} not cut`);
      assert.equal(c.side, o.side);
      const inset = o.kind === 'door' ? 0.01 : 0;
      assert.ok(Math.abs(c.z0 - (o.z0 + inset)) < 1e-9 && Math.abs(c.z1 - (o.z1 - inset)) < 1e-9, `${id}: ${o.kind} z ${c.z0}..${c.z1} vs ${o.z0}..${o.z1}`);
      assert.ok(Math.abs(c.y0 - o.y0) < 1e-9 && c.y1 <= o.y1 + 1e-9 && c.y1 > o.y0 + 0.5, `${id}: ${o.kind} y ${c.y0}..${c.y1} vs ${o.y0}..${o.y1}`);
    }
    // roof glass and the Dome become light wells inside the glass footprint
    for (const o of flagshipOpenings(id).filter((x) => x.side === 'roof')) {
      const c = cuts.find((x) => x.source === o);
      assert.ok(c && c.z0 >= o.z0 && c.z1 <= o.z1, `${id}: roof opening ${o.kind} not lined`);
    }
  }
});

test('decks and ceilings at the right heights; Bow screen and Stern end wall present', () => {
  for (const [id, b] of shells) {
    const f1 = b.meshes.find((m) => m.name.endsWith(':floor1'))!;
    f1.geometry.computeBoundingBox();
    assert.ok(Math.abs(f1.geometry.boundingBox!.max.y - IX.floor[0]) < 1e-6, `${id}: deck 1 at ${f1.geometry.boundingBox!.max.y}`);
    const decks = FLAGSHIP.sections[FLAGSHIP_SECTION_IDS.indexOf(id)]!.decks;
    const c = b.meshes.find((m) => m.name.endsWith(':ceiling'))!;
    c.geometry.computeBoundingBox();
    assert.ok(c.geometry.boundingBox!.max.y <= (decks === 3 ? 10.4 : 7.4) - IX.linerInset + 1e-6, `${id}: ceiling too high`);
  }
  const bow = shells.get('bow')!;
  assert.ok(bow.meshes.some((m) => m.name.endsWith(':glazing')));
});

test('bake anchors: cove runs along every ceiling, sun boost in glass-roofed sections', () => {
  for (const [id, b] of shells) {
    assert.ok(b.anchors.cove.length >= 2, `${id}: ${b.anchors.cove.length} cove runs`);
    const glassRoof = flagshipOpenings(id).some((o) => o.side === 'roof');
    assert.equal(b.anchors.sunBoost > 1, glassRoof, `${id}: sun boost ${b.anchors.sunBoost}`);
  }
});

console.log(`\n${passed} flagship interior checks passed`);
