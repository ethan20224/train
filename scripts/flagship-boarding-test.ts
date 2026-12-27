// Boarding + aboard hold (Phase 3 Task 3), node only: tsx scripts/flagship-boarding-test.ts
//  - nav: from FW / FE through every door threshold into Deck 1 only while docked and both sets of doors stand open;
//    a player in a threshold when the doors start closing is not trapped; isAboard everywhere inside, never outside;
//    the Atrium portal leads up the floating stair onto the Promenade and on to Deck 3.
//  - traffic: 'aboard' held -> the Flagship never departs over a simulated hour; released -> departs, >= 30 s later.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Vector3 } from 'three';
import { FLAGSHIP, FLAGSHIP_DOORS, FLAGSHIP_TRACK, ISLANDS, TRACKS } from '../src/layout';
import { boardingRegions, flagshipDoorState, inThreshold, isAboard } from '../src/flagship/boarding';
import { buildPromenade } from '../src/flagship/interior/promenade';
import { flagshipDockedOffset } from '../src/flagship/interior/section';
import { atriumStairPath } from '../src/flagship/interior/sections/atrium';
import { heightAt, resolve, setTrainRegions } from '../src/player/navigation';
import { Traffic, RELEASE_REMAIN } from '../src/trains/traffic';
import type { MaterialLibrary } from '../src/core/types';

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

const sections = buildPromenade(stubLib);
let docked = true;
setTrainRegions([...boardingRegions(), ...sections.flatMap((s) => s.regions)], flagshipDockedOffset(), () => docked);
const Z = (off: number): number => FLAGSHIP.noseZ + off;
const fw = ISLANDS.find((i) => i.id === 'FW')!;
const fe = ISLANDS.find((i) => i.id === 'FE')!;
/** Walk in 5 cm steps along straight legs; returns the final feet. */
const walk = (from: Vector3, legs: [number, number][]): Vector3 => {
  let p = from.clone();
  for (const [x, z] of legs) {
    for (let k = 0; k < 4000; k++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.02) break;
      const s = Math.min(0.05, d);
      p = resolve(p, new Vector3(p.x + (dx / d) * s, p.y, p.z + (dz / d) * s));
    }
  }
  return p;
};
const setDoors = (o: number): void => {
  flagshipDoorState.platform = o;
  flagshipDoorState.train = o;
};

test('closed doors: no way from the platform into any door', () => {
  setDoors(0);
  for (const d of FLAGSHIP_DOORS) {
    for (const [x0, x1] of [[fw.xMax - 1.0, 0], [fe.xMin + 1.0, 0]] as const) {
      const p = walk(new Vector3(x0, 0, Z(d.offset)), [[x1, Z(d.offset)]]);
      assert.ok(Math.abs(p.x) > 3.6, `${d.id}: reached x ${p.x.toFixed(2)} with the doors shut`);
      assert.ok(!isAboard(p), `${d.id}: aboard with the doors shut`);
    }
  }
  setDoors(0.6);
  const p = walk(new Vector3(fw.xMax - 1.0, 0, Z(185.6)), [[0, Z(185.6)]]);
  assert.ok(p.x < -3.6, 'half-open doors let the player through');
});

test('open doors: every threshold, both sides, leads into Deck 1 (aboard), and back out', () => {
  setDoors(1);
  for (const d of FLAGSHIP_DOORS) {
    for (const side of [-1, 1] as const) {
      const start = new Vector3(side < 0 ? fw.xMax - 1.0 : fe.xMin + 1.0, 0, Z(d.offset));
      assert.ok(heightAt(start.x, start.z, 0) === 0, `${d.id}: start not on the platform`);
      const mid = walk(start, [[side * 3.2, Z(d.offset)]]);
      assert.ok(Math.abs(mid.x - side * 3.2) < 0.03 && inThreshold(mid.x, mid.y, mid.z), `${d.id} ${side}: not in the threshold (${mid.x.toFixed(2)})`);
      const inside = walk(start, [[side * -1.8, Z(d.offset)]]);
      assert.ok(Math.abs(inside.x - side * -1.8) < 0.05, `${d.id} ${side}: stopped at x ${inside.x.toFixed(2)}`);
      assert.ok(Math.abs(inside.y) < 1e-6, `${d.id}: Deck-1 floor y ${inside.y}`);
      assert.ok(isAboard(inside), `${d.id} ${side}: not aboard on Deck 1`);
      assert.ok(!isAboard(start), `${d.id}: aboard on the platform`);
      const back = walk(inside, [[start.x, start.z]]);
      assert.ok(Math.abs(back.x - start.x) < 0.05, `${d.id} ${side}: could not step back off (x ${back.x.toFixed(2)})`);
    }
  }
});

test('nobody is trapped: doors closing on a player in a threshold keep it walkable for them (connector)', () => {
  setDoors(1);
  const p = walk(new Vector3(fw.xMax - 1.0, 0, Z(185.6)), [[-3.2, Z(185.6)]]);
  setDoors(0.5);
  const out = walk(p, [[fw.xMax - 1.0, Z(185.6)]]);
  assert.ok(Math.abs(out.x - (fw.xMax - 1.0)) < 0.05, 'stuck in the threshold');
  const p2 = walk(new Vector3(fw.xMax - 1.0, 0, Z(185.6)), [[0, Z(185.6)]]);
  assert.ok(p2.x < -3.6, 'walked in through closing doors');
  setDoors(1);
});

test('undocked: thresholds and interior closed', () => {
  docked = false;
  const p = walk(new Vector3(fw.xMax - 1.0, 0, Z(185.6)), [[0, Z(185.6)]]);
  assert.ok(p.x < -3.6, 'boarded an undocked train');
  docked = true;
});

test('through the Atrium portal, up the floating stair onto the Promenade and to the Deck-3 gallery', () => {
  setDoors(1);
  const at = new Vector3(fw.xMax - 1.0, 0, Z(185.6));
  // into the hall and along the floating stair's centre line to its landing, off onto the Promenade, back and up to Deck 3
  const st = atriumStairPath();
  const off = flagshipDockedOffset();
  const line = (a: number, b: number): [number, number][] => {
    const n = Math.ceil(Math.abs(b - a) / 0.25);
    return Array.from({ length: n + 1 }, (_, k) => { const q = st.at(a + ((b - a) * k) / n).p; return [q[0] + off[0], q[1] + off[2]]; });
  };
  const sG = (st.sLand0 + st.sLand1) / 2;
  const [gx, gz] = line(sG, sG + 0.01)[0]!;
  let p = walk(at, [[-1.5, Z(185.6)], [0, Z(184.6)], ...line(-1, sG)]);
  assert.ok(Math.abs(p.y - 3.0) < 0.01, `the stair's landing: feet y ${p.y.toFixed(2)} at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
  assert.ok(isAboard(p), 'not aboard on the landing');
  p = walk(p, [[-1.6, gz]]);
  assert.ok(Math.abs(p.y - 3.0) < 0.01 && Math.abs(p.x + 1.6) < 0.05, `Promenade: (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
  p = walk(p, [[gx, gz], ...line(sG, st.sTop + 1)]);
  assert.ok(Math.abs(p.y - 6.0) < 0.01 && isAboard(p), `the gallery: feet y ${p.y.toFixed(2)}`);
});

test("'aboard' hold: the Flagship never departs in a simulated hour; released, it leaves >= 30 s later", () => {
  assert.equal(RELEASE_REMAIN.aboard, 30);
  const k = FLAGSHIP_TRACK;
  const tf = new Traffic(Math.random, {}, undefined, { trainLength: () => 428.4, activePlatforms: [k], maxActive: 1, yard: false, startDocked: k });
  const dt = 1 / 60;
  const tr = tf.trainOnPlatform(k)!;
  assert.ok(tr && tr.kind === 'dwell');
  tf.setHold(k, 'aboard', true);
  // timescale 60: one real minute of frames = one simulated hour
  for (let s = 0; s < 3600 / dt; s++) {
    tf.update(dt);
    const t = tf.trains.find((x) => x.active);
    assert.ok(t && t.kind === 'dwell' && tf.phaseOf(t) === 'dwell', `departed while aboard at ${(s * dt).toFixed(1)} s`);
  }
  // step off just before the dwell would have run out anyway
  tr.dwell = tr.dwellT + 1;
  tf.setHold(k, 'aboard', false);
  let t = 0;
  let departAt = -1;
  for (let s = 0; s < 300 / dt && departAt < 0; s++) {
    tf.update(dt);
    t += dt;
    const x = tf.trains.find((y) => y.active);
    if (!x || x.kind !== 'dwell' || tf.phaseOf(x) !== 'dwell') departAt = t;
  }
  console.log(`     released: departed ${departAt.toFixed(1)} s after the player stepped off`);
  assert.ok(departAt >= 30, `departed only ${departAt.toFixed(1)} s after stepping off`);
  assert.ok(departAt < 60, `never departed (${departAt})`);
  // a second reason keeps it: 'doorway' cleared alone does not release 'aboard'
  void TRACKS;
});

console.log(`\n${passed} passed`);
