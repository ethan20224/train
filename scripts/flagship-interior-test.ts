// Flagship interior framework (Phase 3 Task 1) + Promenade (Task 2). Run: ./node_modules/.bin/tsx scripts/flagship-interior-test.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { FLAGSHIP, FLAGSHIP_SECTION_IDS, PLAYER, flagshipOpenings, flagshipSectionLocal, type FlagshipSectionId } from '../src/layout';
import { IX, bodyHalfWidth, buildShell, flagshipDockedOffset, innerHalfWidth, type SectionBuild, type SectionPlan } from '../src/flagship/interior/section';
import { PROMENADE, buildPromenade, type PromenadeBuild } from '../src/flagship/interior/promenade';
import { STAIR, STAIR_RUN } from '../src/flagship/interior/stairs';
import { ATRIUM, atriumStairPath } from '../src/flagship/interior/sections/atrium';
import { SWEEP } from '../src/flagship/interior/sweepStair';
import { BAL } from '../src/flagship/interior/joinery';
import { BAY } from '../src/flagship/interior/bays';
import { heightAt, resolve, setTrainRegions } from '../src/player/navigation';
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
  const cell = 0.25; // furnished rooms put thousands of small triangles in a cubic metre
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

/** Grown things (plants, moss, boulders, water): instanced or indexed, tagged but free of the joinery's flat-face rules. */
export const isOrganic = (m: THREE.Mesh): boolean => m.userData.organic === true || String(m.userData.mat).startsWith('asset:');

export function hygiene(build: SectionBuild, label: string): void {
  assert.ok(build.meshes.length > 0, `${label}: no meshes`);
  const names = build.meshes.map((m) => m.name);
  assert.equal(new Set(names).size, names.length, `${label}: duplicate mesh names`);
  for (const m of build.meshes.filter(isOrganic)) assert.ok(m.userData.bake === 'leaf' || m.userData.bake === 'vertex', `${m.name}: bake ${String(m.userData.bake)}`);
  const meshes = build.meshes.filter((m) => !isOrganic(m));
  for (const m of meshes) {
    assert.ok((INTERIOR_MATS as readonly string[]).includes(m.userData.mat as string), `${m.name}: mat ${String(m.userData.mat)}`);
    assert.ok(['lightmap', 'vertex', 'leaf'].includes(m.userData.bake as string), `${m.name}: bake ${String(m.userData.bake)}`);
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
  // petals and leaves cross each other by nature; everything built must not
  const leafy = new Set(meshes.filter((m) => m.userData.bake === 'leaf').map((m) => m.name));
  const over = coplanarOverlaps(T.filter((t) => !leafy.has(t.mesh)));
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
  for (const m of build.meshes.filter((x) => !isOrganic(x))) {
    const liner = /liner|glazing|mullions|floor1/.test(m.name);
    const need = liner ? IX.linerInset : IX.wallInset;
    const pos = m.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k);
      // door leaves sit in their reveal up to 5 cm behind an end wall (still >= 0.15 m inside the Stern / Bow skin)
      assert.ok(v.z >= za - 0.0501 && v.z <= zb + 0.0501, `${label} ${m.name}: z ${v.z.toFixed(3)} outside ${za}..${zb}`);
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

// ------------------------------------------------------------------------------------------------ Task 2: Promenade
const prom = buildPromenade(stubLib);
setTrainRegions(prom.flatMap((b) => b.regions), flagshipDockedOffset(), () => true);
const [OX, OY, OZ] = flagshipDockedOffset();
const W = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x + OX, y + OY, z + OZ);
const Y2 = IX.floor[1] + OY;

test('Promenade sections: hygiene and envelope', () => {
  assert.equal(prom.length, 15);
  for (const b of prom) {
    hygiene(b, `prom ${b.id}`);
    if (b.id !== 'bow') envelope(b, `prom ${b.id}`); // the Bow runs on into the prow and below Deck 1: flagship-bow-test.ts
  }
  const tris = prom.map((b) => b.meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0));
  console.log(`     triangles: ${(tris.reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} M total, draw calls ${prom.reduce((n, b) => n + b.meshes.length, 0)}`);
});

/** Walk feet from `p` through waypoints (train-local x, z) with nav resolve; returns the trail of feet positions. */
function walk(p: THREE.Vector3, wps: [number, number][], label: string): THREE.Vector3[] {
  const trail: THREE.Vector3[] = [p.clone()];
  let cur = p.clone();
  for (const [lx, lz] of wps) {
    const tx = lx + OX;
    const tz = lz + OZ;
    let stuck = 0;
    for (let k = 0; k < 20000; k++) {
      const dx = tx - cur.x;
      const dz = tz - cur.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.02) break;
      const st = Math.min(0.2, d);
      const next = new THREE.Vector3(cur.x + (dx / d) * st, cur.y, cur.z + (dz / d) * st);
      const res = resolve(cur, next);
      const moved = Math.hypot(res.x - cur.x, res.z - cur.z);
      cur = res;
      trail.push(cur.clone());
      if (moved < 1e-4) {
        if (++stuck > 3) throw new Error(`${label}: stuck at local (${(cur.x - OX).toFixed(2)}, ${(cur.y - OY).toFixed(2)}, ${(cur.z - OZ).toFixed(2)}) heading for (${lx}, ${lz})`);
      } else stuck = 0;
    }
  }
  return trail;
}
const push = (p: THREE.Vector3, lx: number, lz: number): THREE.Vector3 => {
  // try to walk straight at a target; return where nav stops us
  let cur = p.clone();
  for (let k = 0; k < 400; k++) {
    const tx = lx + OX, tz = lz + OZ;
    const dx = tx - cur.x, dz = tz - cur.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.02) break;
    const st = Math.min(0.2, d);
    const res = resolve(cur, new THREE.Vector3(cur.x + (dx / d) * st, cur.y, cur.z + (dz / d) * st));
    if (Math.hypot(res.x - cur.x, res.z - cur.z) < 1e-5) break;
    cur = res;
  }
  return cur;
};
const L = (id: string): PromenadeBuild => prom.find((b) => b.id === id)!;
const cx = PROMENADE.centreX;
const promRoute: [number, number][] = [[cx, IX.sternEndZ - 0.45]];
/** The Atrium's floating stair: points on its centre line (train-local x, z) from s = a to b. */
const sweep = atriumStairPath();
const along = (a: number, b: number): [number, number][] => {
  const n = Math.ceil(Math.abs(b - a) / 0.25);
  return Array.from({ length: n + 1 }, (_, k) => sweep.at(a + ((b - a) * k) / n).p);
};
const sGate = (sweep.sLand0 + sweep.sLand1) / 2;
const zGate = sweep.at(sGate).p[1];

test('walk the whole Promenade nose -> tail and back on Deck 2', () => {
  const start = W(cx, IX.floor[1], 11.2);
  assert.ok(heightAt(start.x, start.z, Y2) !== null, 'start on the Bow overlook is walkable');
  const there = walk(start, promRoute, 'nose->tail');
  const end = there[there.length - 1]!;
  assert.ok(end.z - OZ > IX.sternEndZ - 0.5, `reached the Stern (${(end.z - OZ).toFixed(2)})`);
  for (const q of there) assert.ok(Math.abs(q.y - Y2) < 1e-6, `left Deck 2 at local z ${(q.z - OZ).toFixed(2)} (y ${q.y})`);
  const back = walk(end, [[cx, 11.2]], 'tail->nose');
  const b = back[back.length - 1]!;
  assert.ok(b.z - OZ < 11.3, `back at the Bow (${(b.z - OZ).toFixed(2)})`);
  for (const q of back) assert.ok(Math.abs(q.y - Y2) < 1e-6, 'stayed on Deck 2 on the way back');
  const len = there.reduce((s, q, k) => (k ? s + q.distanceTo(there[k - 1]!) : 0), 0);
  console.log(`     walked ${len.toFixed(0)} m nose->tail`);
});

test('every stair, both ways (Deck 1 <-> 2, Deck 2 <-> 3, the Atrium\'s floating stair 1 <-> 2 <-> 3)', () => {
  let n = 0;
  for (const b of prom) {
    for (const s of b.stairs) {
      const zA = s.spec.zFoot;
      const zB = zA + STAIR_RUN;
      const xs = (STAIR.x0 + STAIR.x1) / 2;
      if (s.spec.kind === 'down') {
        const top = W(cx, IX.floor[1], zB + 0.6);
        const down = walk(top, [[xs, zB + 0.6], [xs, zA - 1.2]], `${b.id} stair down`);
        const foot = down[down.length - 1]!;
        assert.ok(Math.abs(foot.y - (IX.floor[0] + OY)) < 1e-6, `${b.id}: reached Deck 1 (y ${foot.y})`);
        const up = walk(foot, [[xs, zB + 0.6], [cx, zB + 0.6]], `${b.id} stair up`);
        assert.ok(Math.abs(up[up.length - 1]!.y - Y2) < 1e-6, `${b.id}: back on the Promenade`);
      } else {
        const foot = W(cx, IX.floor[1], zA - 0.6);
        const upT = walk(foot, [[xs, zA - 0.6], [xs, zB + 1.2]], `${b.id} stair to Deck 3`);
        const head = upT[upT.length - 1]!;
        assert.ok(Math.abs(head.y - (IX.floor[2] + OY)) < 1e-6, `${b.id}: reached Deck 3 (y ${head.y})`);
        const dn = walk(head, [[xs, zA - 0.6], [cx, zA - 0.6]], `${b.id} stair from Deck 3`);
        assert.ok(Math.abs(dn[dn.length - 1]!.y - Y2) < 1e-6, `${b.id}: back down on the Promenade`);
      }
      n++;
    }
  }
  // the Atrium's floating stair: hall -> landing -> Promenade -> landing -> Deck 3 gallery, and all the way back
  const Y1 = IX.floor[0] + OY, Y3 = IX.floor[2] + OY;
  const hall = W(sweep.at(-1.3).p[0], IX.floor[0], sweep.at(-1.3).p[1]);
  assert.ok(heightAt(hall.x, hall.z, Y1) !== null, 'the hall before the first step is walkable');
  const up1 = walk(hall, along(-1, sGate), 'floating stair, Deck 1 -> 2');
  assert.ok(Math.abs(up1[up1.length - 1]!.y - Y2) < 1e-6, `landing at y ${up1[up1.length - 1]!.y}`);
  const off2 = walk(up1[up1.length - 1]!, [[cx, zGate]], 'landing -> Promenade');
  assert.ok(Math.abs(off2[off2.length - 1]!.y - Y2) < 1e-6 && Math.abs(off2[off2.length - 1]!.x - OX - cx) < 0.05, 'off the landing onto the Promenade');
  const up2 = walk(off2[off2.length - 1]!, [[ATRIUM.xBack, zGate], ...along(sGate, sweep.sTop + 1.2)], 'floating stair, Deck 2 -> 3');
  assert.ok(Math.abs(up2[up2.length - 1]!.y - Y3) < 1e-6, `gallery at y ${up2[up2.length - 1]!.y}`);
  const dn = walk(up2[up2.length - 1]!, along(sweep.sTop + 1.2, -1.2), 'floating stair, Deck 3 -> 1');
  assert.ok(Math.abs(dn[dn.length - 1]!.y - Y1) < 1e-6, `back in the hall at y ${dn[dn.length - 1]!.y}`);
  for (const t of [up1, up2, dn]) for (let k = 1; k < t.length; k++) assert.ok(Math.abs(t[k]!.y - t[k - 1]!.y) < 0.12, `floating stair: a step of ${(t[k]!.y - t[k - 1]!.y).toFixed(3)} m between samples`);
  // held between its glass: pushing sideways anywhere on the ribbon never leaves it
  for (let q = 0.4; q < sweep.sTop; q += 0.45) {
    const [px, pz] = sweep.at(q).p;
    const { r } = sweep.at(q);
    const open = q > sweep.sLand0 - 0.4 && q < sweep.sLand1 + 0.4;
    for (const sd of [-1, 1]) {
      if (open && sd > 0) continue;
      const e = push(W(px, sweep.walkY(q), pz), px + r[0] * sd * 1.5, pz + r[1] * sd * 1.5);
      const [ex, ez] = [e.x - OX - px, e.z - OZ - pz];
      // it may slide along the glass; it must stay on the ribbon's band and at its height
      assert.ok(Math.abs(e.y - (sweep.walkY(q) + OY)) < 2.2 && heightAt(e.x, e.z, e.y) !== null, `pushed off the stair at s ${q.toFixed(2)}`);
      if (q < 3.6 || q > sweep.sLand1 + 0.5) assert.ok(Math.abs(ex * r[0] + ez * r[1]) <= SWEEP.width / 2 - SWEEP.wall - SWEEP.clear + 0.02, `through the glass at s ${q.toFixed(2)}: ${Math.abs(ex * r[0] + ez * r[1]).toFixed(2)}`);
    }
  }
  n += 2;
  assert.ok(n >= 10, `${n} stairs`);
  // spacing: a Deck 1 <-> 2 stair at least every two sections (section indices, the Atrium included)
  const idx = prom.map((b, i) => (b.stairs.some((s) => s.spec.kind === 'down') || b.id === 'atrium' ? i : -1)).filter((i) => i >= 0);
  for (let k = 1; k < idx.length; k++) assert.ok(idx[k]! - idx[k - 1]! <= 2, `stairs at sections ${idx.join(',')}`);
  assert.ok(idx[0]! <= 1 && idx[idx.length - 1]! >= 13);
  assert.ok(prom.filter((b) => b.stairs.some((s) => s.spec.kind === 'up')).every((b) => FLAGSHIP.sections[FLAGSHIP_SECTION_IDS.indexOf(b.id)]!.decks === 3), 'Deck 2 <-> 3 only in towers');
  console.log(`     ${n} stairs walked both ways; Deck 1<->2 stairs at sections ${idx.join(',')}`);
});

test('cannot enter voids or closed rooms', () => {
  const edge = PROMENADE.walk[1];
  for (const b of prom) {
    const v = b.layout.void;
    // every closed door on the inboard wall
    for (const d of b.layout.doors) {
      const q = push(W(cx, IX.floor[1], d.z), 2.0, d.z);
      assert.ok(q.x - OX <= edge + 1e-3, `${b.id}: walked through door ${d.label} to x ${(q.x - OX).toFixed(2)}`);
      assert.ok(Math.abs(q.y - Y2) < 1e-6);
    }
    if (v && (v.kind === 'gallery' || v.kind === 'grove')) {
      const zm = (v.z0 + v.z1) / 2;
      const q = push(W(cx, IX.floor[1], zm), 2.0, zm);
      assert.ok(q.x - OX <= edge + 1e-3 && Math.abs(q.y - Y2) < 1e-6, `${b.id}: into the void (${(q.x - OX).toFixed(2)})`);
    }
    if (v?.kind === 'bow') {
      const q = push(W(cx, IX.floor[1], 12), cx, 4);
      assert.ok(q.z - OZ >= v.z1 + 0.1 + 0.4 - 1e-3, `bow: over the balustrade to z ${(q.z - OZ).toFixed(2)}`);
    }
    if (v?.kind === 'atrium') {
      const zc = (atrZ.l1 + atrZ.l2) / 2;
      const w = push(W(0, IX.floor[1], zc), -2.5, zc);
      const e = push(W(0, IX.floor[1], zc), 2.5, zc);
      assert.ok(w.x - OX >= -PROMENADE.bridgeHalf + 0.1 + 0.4 - 1e-3 && e.x - OX <= PROMENADE.bridgeHalf - 0.1 - 0.4 + 1e-3, `atrium bridge edges ${(w.x - OX).toFixed(2)} / ${(e.x - OX).toFixed(2)}`);
      assert.ok(Math.abs(w.y - Y2) < 1e-6 && Math.abs(e.y - Y2) < 1e-6);
    }
    // stair lobbies are closed: push through every partition from the lobby
    for (const s of b.stairs) {
      const zA = s.spec.zFoot;
      if (s.spec.kind === 'down') {
        const lob = W(0, IX.floor[0], zA - 1.3);
        assert.ok(heightAt(lob.x, lob.z, IX.floor[0] + OY) !== null, `${b.id}: lobby walkable`);
        for (const [tx, tz] of [[0, zA - 6], [-2.6, zA + 3], [2.6, zA + 3], [-4, zA - 1.3], [4, zA - 1.3]] as const) {
          const q = push(lob, tx, tz);
          assert.ok(Math.abs(q.y - (IX.floor[0] + OY)) < 1e-6, `${b.id}: left Deck 1`);
          const lz = q.z - OZ, lx = q.x - OX;
          const insideTunnel = lx > STAIR.x0 && lx < STAIR.x1 && lz > zA - 0.5;
          assert.ok((lz >= zA - STAIR.lobby + 0.4 - 1e-3 && lz <= zA - 0.4 + 1e-3) || insideTunnel, `${b.id}: out of the lobby to (${lx.toFixed(2)}, ${lz.toFixed(2)})`);
          assert.ok(Math.abs(lx) <= 2.4 + 1e-3);
        }
      }
    }
  }
});

test('Atrium: the mezzanine and the gallery end at their curved edges; the Trunk Room, the lounge and its furniture', () => {
  const Y1 = IX.floor[0] + OY, Y3 = IX.floor[2] + OY;
  const walkable = (x: number, z: number, y: number): boolean => { const h = heightAt(x + OX, z + OZ, y); return h !== null && Math.abs(h - y) < 0.3; };
  // Deck 2: from the Promenade round onto the mezzanine; the void in front of it and beside the bridge is not walkable
  const mz = walk(W(cx, IX.floor[1], 188), [[cx, 190.4], [0.9, 190.4], [0.9, 197.5]], 'onto the mezzanine');
  assert.ok(Math.abs(mz[mz.length - 1]!.y - Y2) < 1e-6);
  for (const [x, z] of [[0.6, 187.9], [1.5, 188.9], [2.3, 189.3], [0.3, 188.6], [-0.35, 186], [1.3, 175]] as const) assert.ok(!walkable(x, z, Y2), `Deck 2 walkable over the void at (${x}, ${z})`);
  // Deck 3: a sweep across the edge finds the floor only behind the upstand (0.055 m) and the wall clearance
  const w3 = innerHalfWidth(6, IX.floor[2], ATRIUM.galEdge);
  let nE = 0;
  for (const s of [-1, 1] as const) {
    const xs = ATRIUM.xBack + (s * SWEEP.width) / 2;
    const rx = Math.abs(s * w3 - xs), rz = ATRIUM.galEdge - sweep.zTop;
    for (let t = 0.3; t < 1.35; t += 0.05) {
      const ex = s * w3 - s * rx * Math.sin(t), ez = sweep.zTop + rz * Math.cos(t);
      let nx = -s * Math.sin(t) / rx, nz = Math.cos(t) / rz;
      const l = Math.hypot(nx, nz); nx /= l; nz /= l;
      const inX = Math.abs(ex + nx * 0.5) < 2.706 - 0.42;
      const off = SWEEP.wall + PLAYER.wallClearance;
      assert.ok(!walkable(ex + nx * (off - 0.04), ez + nz * (off - 0.04), Y3) || Math.abs(ex + nx * off - ATRIUM.xBack) < 0.32, `Deck 3 edge too generous at (${ex.toFixed(2)}, ${ez.toFixed(2)})`);
      if (inX) { assert.ok(walkable(ex + nx * (off + 0.04), ez + nz * (off + 0.04), Y3), `Deck 3 edge short at (${ex.toFixed(2)}, ${ez.toFixed(2)})`); nE++; }
    }
  }
  assert.ok(nE > 20, `${nE} gallery edge samples`);
  assert.ok(!walkable(-1.5, 186, Y3) && !walkable(2, 186, Y3) && !walkable(0, 180, Y3), 'Deck 3 walkable over the void');
  const g3 = walk(W(0.45, IX.floor[2], 188.4), [[0.45, 190], [0.45, 197.8]], 'along the gallery');
  assert.ok(Math.abs(g3[g3.length - 1]!.y - Y3) < 1e-6);
  // Deck 1: portal -> Trunk Room and back; portal -> under the ribbon -> the Grove's hall
  const tr = walk(W(0, IX.floor[0], ATRIUM.portalZ), [[0, 188.6], [0, 191], [-1.1, 193], [-1.1, 197.6], [0.2, 197.6]], 'into the Trunk Room');
  assert.ok(Math.abs(tr[tr.length - 1]!.z - OZ - 197.6) < 0.05);
  walk(tr[tr.length - 1]!, [[-1.1, 197.6], [-1.1, 193], [0, 191], [0, ATRIUM.portalZ], [-1.6, 180], [-1.6, 170]], 'back through the hall to the Grove');
  // the glass front stops you beside the doorway, the furniture everywhere
  const glassZ = push(W(1.6, IX.floor[0], 187.8), 1.6, 191).z - OZ;
  assert.ok(glassZ < ATRIUM.screenZ - 0.3, `through the Trunk Room's glass to z ${glassZ.toFixed(2)}`);
  for (const [what, x, z] of [['settee', 0.45, 172.75], ['tea table', 0.45, 174.32], ['tub chair', -0.72, 174.75], ['tub chair', 1.62, 174.7], ['flowers', -0.6, 181.2], ['trolley', 0.42, 194.6], ['west rack', -2.3, 194], ['east rack', 2.3, 194], ['stair foot', 2.15, 181.5]] as const) {
    const h = heightAt(x + OX, z + OZ, Y1);
    assert.ok(h === null || Math.abs(h - Y1) > 0.25, `${what} at (${x}, ${z}) is walkable`);
  }
});

test('section joints are continuous: same wall profile, slabs and walkable Promenade across every joint', () => {
  for (let i = 0; i + 1 < FLAGSHIP.sections.length; i++) {
    const a = prom[i]!, b = prom[i + 1]!;
    const pa = a.group.userData.plan as SectionPlan, pb = b.group.userData.plan as SectionPlan;
    assert.ok(Math.abs(pa.zb - pb.za) < 1e-9, `${a.id}|${b.id}: shells meet at mid-joint`);
    const zm = pa.zb;
    for (let y = IX.floor[0]; y <= IX.ceil[1]; y += 0.1) {
      const wa = innerHalfWidth(i, y, zm), wb = innerHalfWidth(i + 1, y, zm);
      assert.ok(Math.abs(wa - wb) < 1e-6, `${a.id}|${b.id}: wall at y ${y.toFixed(1)}: ${wa} vs ${wb}`);
    }
    const inH = (p: SectionPlan, k: 2 | 3, x: number): boolean => p.holes[k].some((h) => x > h.x0 && x < h.x1 && zm > h.z0 - 1e-9 && zm < h.z1 + 1e-9);
    for (let x = -2.7; x <= 2.7; x += 0.1) assert.equal(inH(pa, 2, x), inH(pb, 2, x), `${a.id}|${b.id}: Deck-2 slab differs at x ${x.toFixed(1)}`);
    // the Promenade is walkable straight across the joint (no step, no gap)
    const q = walk(W(cx, IX.floor[1], zm - 1.0), [[cx, zm + 1.0]], `joint ${a.id}|${b.id}`);
    assert.ok(Math.abs(q[q.length - 1]!.z - OZ - (zm + 1.0)) < 0.03, `${a.id}|${b.id}: blocked at the joint`);
  }
});

test('balustrades stand exactly at the nav edges', () => {
  let n = 0;
  for (const b of prom) {
    for (const r of b.balustrades) {
      const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
      if (len < 1.2) continue;
      const yW = r.y + OY;
      for (let t = 0.5; t <= len - 0.5; t += 0.5) {
        const px = r.a[0] + ((r.b[0] - r.a[0]) * t) / len;
        const pz = r.a[1] + ((r.b[1] - r.a[1]) * t) / len;
        const at = (d: number): [number, number] => [px + r.toWalk[0] * d + OX, pz + r.toWalk[1] * d + OZ];
        const face = BAL.capHW; // inner face of the cap
        const [ix, iz] = at(face + PLAYER.wallClearance + 0.02);
        const [ox, oz] = at(face + PLAYER.wallClearance - 0.03);
        const [vx, vz] = at(-0.4);
        assert.ok(heightAt(ix, iz, yW) !== null, `${b.id}: not walkable just inside the nav edge at (${(ix - OX).toFixed(2)}, ${(iz - OZ).toFixed(2)})`);
        assert.ok(heightAt(ox, oz, yW) === null || Math.abs(heightAt(ox, oz, yW)! - yW) > 0.5, `${b.id}: walkable inside the clearance at (${(ox - OX).toFixed(2)}, ${(oz - OZ).toFixed(2)})`);
        const hv = heightAt(vx, vz, yW);
        // (the Atrium stair's landing lies level beside the bridge, behind its own glass)
        if (b.id === 'atrium' && pz > ATRIUM.zTurn - 1.5 && pz < ATRIUM.zTurn + SWEEP.landing + 1.5) continue;
        assert.ok(hv === null || Math.abs(hv - yW) > 0.5, `${b.id}: walkable beyond the balustrade at (${(vx - OX).toFixed(2)}, ${(vz - OZ).toFixed(2)})`);
        n++;
      }
    }
  }
  assert.ok(n > 100, `${n} balustrade samples`);
});

test('bays: a rhythm of places along the walk, planters are obstacles, the walk stays >= 2.0 m clear', () => {
  let nb = 0;
  for (const b of prom) {
    const two = FLAGSHIP.sections[FLAGSHIP_SECTION_IDS.indexOf(b.id)]!.decks === 2;
    if (b.id === 'atrium') continue;
    const inboard = b.bays.filter((x) => x.kind !== 'planter');
    const planters = b.bays.filter((x) => x.kind === 'planter');
    assert.ok(planters.length >= 1, `${b.id}: no planter`);
    if (two && !b.layout.void) assert.ok(inboard.length >= 1 && b.bays.length >= 3, `${b.id}: ${b.bays.length} bays`);
    // no stretch of more than ~9.5 m of plain walk without a place
    const zs = b.bays.map((x) => (x.z0 + x.z1) / 2).sort((p, q) => p - q);
    for (let k = 1; k < zs.length; k++) assert.ok(zs[k]! - zs[k - 1]! < 9.5, `${b.id}: ${(zs[k]! - zs[k - 1]!).toFixed(1)} m between bays`);
    for (const p of planters) {
      const zc = (p.z0 + p.z1) / 2;
      assert.ok(PROMENADE.xInboard - BAY.planterFront >= 2.0 - 1e-9, 'clear walk beside a planter');
      const onP = W(-2.6, IX.floor[1], zc);
      assert.equal(heightAt(onP.x, onP.z, Y2), null, `${b.id}: planter at ${zc.toFixed(1)} is walkable`);
      const beside = W(cx + 0.3, IX.floor[1], zc);
      assert.ok(heightAt(beside.x, beside.z, Y2) !== null, `${b.id}: walk blocked beside the planter`);
    }
    nb += b.bays.length;
  }
  console.log(`     ${nb} bays`);
});

test('regions vanish while the Flagship is away (docked gate)', () => {
  let docked = true;
  setTrainRegions(prom.flatMap((b) => b.regions), flagshipDockedOffset(), () => docked);
  const p = W(cx, IX.floor[1], 250);
  assert.ok(heightAt(p.x, p.z, Y2) !== null);
  docked = false;
  assert.equal(heightAt(p.x, p.z, Y2), null);
  setTrainRegions([], flagshipDockedOffset(), () => false);
});

console.log(`\n${passed} flagship interior checks passed`);
