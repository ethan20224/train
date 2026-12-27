import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { handAt, rounded } from '../citadel/geo';
import type { ZoneContext, ZoneLive, ZoneModule } from '../citadel/zones';
import { shelter } from '../control';
import { sky } from '../lodge/patterns';
import { rng } from '../../../concourse/geo';
import { CHAMBERS } from '../deepSec/config';
import { createChamberLive } from '../deepSec/live';
import { extras, extrasWarm } from './extras';
import { airborne, glass, glow, motes, tagged, tick, type Mote } from './fx';
import { lockUniforms } from './patterns';
import { CHAIN, CHECK, SQ0, SQ1, SQ_HALF, STATION, DOORS, F, HANDS, LINE, T, VAULT, signalAt, tunnelPath, tunnelZ, type DoorId, type Side } from './plan';
import { greatLock as L, type Lamp } from './state';
import { ARCH, HEADS, HEAD_Y, LEAF, NOZZLES, WINDOWS } from './shape';

/** What moves in the Great Lock: its doors, lights and gauges, the arch looking somebody over, wind, water, and the line in the floor that goes ahead of them. Everything follows state.ts. */
const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const lit = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ name: 'wingsLit', vertexColors: true, side: THREE.DoubleSide, fog: false });
const white = (g: THREE.BufferGeometry): THREE.BufferGeometry => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3)); return g; };
type C3 = [number, number, number];
const COLOURS: Record<Lamp, C3> = { red: [2.6, 0.16, 0.08], amber: [2.4, 1.0, 0.12], green: [0.3, 2.0, 0.42] }, DARK: Record<Lamp, C3> = { red: [0.09, 0.012, 0.008], amber: [0.085, 0.04, 0.008], green: [0.012, 0.06, 0.016] };

function warmth(): THREE.Object3D[] {
  const g = (): THREE.BufferGeometry => { const q = new THREE.PlaneGeometry(0.001, 0.001); return q; }, one = new THREE.InstancedMesh(g(), glass(), 1), jewel = new THREE.InstancedMesh(white(g()), lit(), 1); one.setMatrixAt(0, new THREE.Matrix4()); jewel.setMatrixAt(0, new THREE.Matrix4()); jewel.setColorAt(0, new THREE.Color(1, 1, 1));
  return [new THREE.Mesh(g(), glass()), one, jewel, new THREE.Mesh(tagged(g(), () => 0, 0), glow('arch')), new THREE.Mesh(motes([{ p: [0, 0, 0], d: [0, 1, 0], w: 0.001, kind: 3, speed: 1 }]), airborne()), ...extrasWarm()];
}
/** Flat pane: corners in order, `k` its kind (fx.ts). */
const pane = (pts: ReadonlyArray<readonly [number, number]>, m: THREE.Matrix4, k: number, room: number, holes: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = []): THREE.BufferGeometry => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))); const g = new THREE.ShapeGeometry(s, 6).applyMatrix4(m), uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, k, room); return g.toNonIndexed(); };
const at = (x: number, y: number, z: number, ry = 0): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const box = (x0: number, y0: number, x1: number, y1: number): Array<readonly [number, number]> => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function panes(): THREE.BufferGeometry {
  const o = DOORS.out, d = DOORS.d6, leaf = (z: number): THREE.BufferGeometry => pane(box(VAULT.x0, 0.235, VAULT.x1, 11.45), at(0, F, z), 0, 9, [box(o.at - 0.72, 0.24, o.at + 0.72, 2.6), box(d.at - 1.4, 0.24, d.at + 1.4, 2.75)]), g = [leaf(45.205), leaf(45.395)];
  for (const [n, w] of Object.entries(WINDOWS)) g.push(pane(rounded(w.x0, w.y0, w.x1, w.y1, 0.22, 5), at(0, F, w.z + 0.2), w.fluted ? 2 + w.fluted : 1, n === 'air' ? 2 : n === 'shower' ? 3 : 4));
  // the glass room of the check: its west side round the dry door and over the hood, the strip to the north, its roof
  { const K = CHECK, xm = 83.5, D = DOORS.dry, a = D.at - D.w / 2, b = D.at + D.w / 2, side = at(xm, F, 0, -Math.PI / 2), h = K.h - 0.05; g.push(pane(box(K.z0, 1.13, a - 0.08, h), side, 1, 1), pane(box(a - 0.08, D.h + 0.14, b + 0.08, h), side, 1, 1), pane(box(b + 0.08, 1.13, K.z1 - 0.05, h), side, 1, 1), pane(box(45.4, 2.1, K.z0, h), side, 1, 1), pane(box(xm, 2.47, 86.42, h), at(0, F, K.z1 - 0.05), 1, 1), pane(box(xm, 45.4, 86.4, K.z1 - 0.05), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, F + K.h, 0), 1, 1)); }
  // the barrel of the arch
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], A = ARCH, n = 24, p = (i: number): readonly [number, number, number, number] => { if (i === 0) return [0.27, LINE - A.half - 0.06, 0, -1]; if (i === n) return [0.27, LINE + A.half + 0.06, 0, 1]; const a = Math.PI * (1 - (i - 1) / (n - 2)); return [A.spring + (A.crown + 0.06 - A.spring) * Math.sin(a), LINE + (A.half + 0.06) * Math.cos(a), Math.sin(a), Math.cos(a)]; };
  for (let i = 0; i < n; i++) { const a = p(i), b = p(i + 1); for (const [q, x] of [[a, 87], [a, 90.2], [b, 90.2], [a, 87], [b, 90.2], [b, 87]] as const) { pos.push(x, F + q[0], q[1]); nor.push(0, q[2], q[3]); uv.push(1, 0); } } const c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); c.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); c.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.push(c);
  return mergeGeometries(g, false)!;
}
/** Tubes of light: one in each rib of the arch, and the great ring round its door. aT runs over from one foot to the other. */
function ribs(): THREE.BufferGeometry {
  const tube = (pts: THREE.Vector3[], r: number, line: number): THREE.BufferGeometry => { const seg = 72, g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), seg, r, 8, false).toNonIndexed(), uv = g.getAttribute('uv').clone(); return tagged(g, (_x, _y, _z, i) => uv.getX(i), line); };
  const A = ARCH, h = (half: number, crown: number): THREE.Vector3[] => { const p = [new THREE.Vector3(0, F + 0.3, LINE - half), new THREE.Vector3(0, F + 1.4, LINE - half)]; for (let i = 0; i <= 14; i++) { const a = Math.PI * (1 - i / 14); p.push(new THREE.Vector3(0, F + A.spring + (crown - A.spring) * Math.sin(a), LINE + half * Math.cos(a))); } p.push(new THREE.Vector3(0, F + 1.4, LINE + half), new THREE.Vector3(0, F + 0.3, LINE + half)); return p; };
  const g = A.x.map((x, i) => tube(h(A.half - 0.045, A.crown - 0.045).map((v) => v.setX(x)), 0.042, i)); const R = A.ring, a0 = Math.asin(-(R.y - 0.06) / R.r) || 0, start = R.y - 0.06 < R.r ? a0 : -Math.PI / 2, ring: THREE.Vector3[] = []; for (let i = 0; i <= 48; i++) { const a = Math.PI - start - ((Math.PI - 2 * start) * i) / 48; ring.push(new THREE.Vector3(R.x - 0.075, F + R.y + R.r * Math.sin(a), LINE + R.r * Math.cos(a))); } g.push(tube(ring, 0.058, -1));
  return mergeGeometries(g, false)!;
}
/** The line in the floor, metres along it: from the head of the garden stair and the foot of the other one, through every door, to the concourse. */
const PATH_X0 = 69.7;
function floorLine(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [], strip = (x0: number, x1: number, z: number): void => { const n = Math.max(1, Math.round((x1 - x0) / 0.6)); for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n - 0.03; g.push(tagged(new THREE.BoxGeometry(b - a, 0.012, 0.035).translate((a + b) / 2, F + 0.012, z).toNonIndexed(), (x) => x - PATH_X0, 0)); } };
  for (const s of [-1, 1]) { strip(70.4, 77.3, LINE + s * 0.98); strip(78.15, 79.0 + s * 0.12, LINE + s * 1.12); strip(87.1, 90.1, LINE + s * 0.62); strip(90.95, 93.9, LINE + s * 0.58); strip(94.75, 98.95, LINE + s * 0.6); strip(99.75, 101.6 - s * 0.3, LINE + s * 0.6); }
  for (const x of [102.0, 103.2]) for (let i = 0; i < 7; i++) { const z0 = 48.3 - i * 0.36; g.push(tagged(new THREE.BoxGeometry(0.035, 0.012, 0.33).translate(x, F + 0.016, z0).toNonIndexed(), (_x, _y, z) => 102 - PATH_X0 + (48.3 - z), 0)); }
  for (const [x, a, b, m] of [[78.55, 50.3, 46.8, 9.4], [79.15, 50.3, 47.4, 9.4], [85.68, 46.3, 48.6, 15.8], [86.12, 46.9, 48.6, 15.8]] as const) { const n = Math.round(Math.abs(b - a) / 0.36); for (let i = 0; i < n; i++) { const z0 = a + ((b - a) * (i + 0.5)) / n; g.push(tagged(new THREE.BoxGeometry(0.035, 0.012, 0.33).translate(x, F + 0.018, z0).toNonIndexed(), (_x, _y, z) => m + Math.abs(z - a), 0)); } }
  return mergeGeometries(g, false)!;
}
const GARDEN_BYPASS_DOORS: ReadonlyArray<readonly [number, number]> = [[52.85, 54.25], [62.05, 63.35]];
function tunnelLine(): THREE.BufferGeometry {
  const p = tunnelPath(0.42), pos: number[] = [], nor: number[] = [], t: number[] = []; let len = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b] = [p[i]!, p[i + 1]!], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    for (const s of [-1, 1]) {
      let spans: Array<readonly [number, number]> = [[0, 1]];
      if (s === -1 && b[0] > a[0]) {
        for (const [d0, d1] of GARDEN_BYPASS_DOORS) {
          const u0 = (d0 - a[0]) / (b[0] - a[0]), u1 = (d1 - a[0]) / (b[0] - a[0]);
          spans = spans.flatMap(([lo, hi]) => (u1 <= lo || u0 >= hi ? [[lo, hi] as const] : [...(u0 > lo + 1e-5 ? [[lo, u0] as const] : []), ...(u1 < hi - 1e-5 ? [[u1, hi] as const] : [])]));
        }
      }
      for (const [u0, u1] of spans) {
        if (s === -1 && l * (u1 - u0) < 0.35 && GARDEN_BYPASS_DOORS.some(([d0, d1]) => Math.abs(a[0] + (b[0] - a[0]) * u1 - d0) < 0.05 || Math.abs(a[0] + (b[0] - a[0]) * u0 - d1) < 0.05)) continue;
        const qa: readonly [number, number] = [a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0];
        const qb: readonly [number, number] = [a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1];
        const half = (x: number): number => (x > SQ0 && x < SQ1 ? SQ_HALF : T.half) - 0.02, o = s * half((qa[0] + qb[0]) / 2);
        const P = (q: readonly [number, number], y: number, k: number): number[] => [q[0] - dz * (o - s * k), T.y + y, q[1] + dx * (o - s * k)];
        const A = P(qa, 0.075, 0), B = P(qb, 0.075, 0), C = P(qb, 0.12, 0), D = P(qa, 0.12, 0);
        const t0 = len + l * u0, t1 = len + l * u1;
        pos.push(...A, ...B, ...C, ...A, ...C, ...D);
        for (let q = 0; q < 6; q++) nor.push(dz * s, 0, -dx * s);
        t.push(t0, t1, t1, t0, t1, t0);
      }
    }
    len += l;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return tagged(g, (_x, _y, _z, i) => t[i]!, 0);
}
/** Three lights beside each door, both faces. */
function signals(ids: readonly DoorId[]): { mesh: THREE.InstancedMesh; update(): void } {
  const spots = ids.flatMap((id) => (['lo', 'hi'] as const).flatMap((s: Side) => (['red', 'amber', 'green'] as const).map((c, i) => ({ id, c, p: signalAt(id, s), y: 0.14 - 0.14 * i })))), mesh = new THREE.InstancedMesh(white(new THREE.SphereGeometry(0.038, 14, 10).scale(1, 1, 0.6)), lit(), spots.length); mesh.name = 'lockSignals';
  spots.forEach((q, i) => mesh.setMatrixAt(i, at(q.p.x + q.p.nx * 0.05, q.p.y + q.y, q.p.z + q.p.nz * 0.05, Math.atan2(q.p.nx, q.p.nz)))); const c = new THREE.Color(), was = new Map<DoorId, string>(); for (let i = 0; i < spots.length; i++) mesh.setColorAt(i, c.setRGB(...DARK[spots[i]!.c])); mesh.computeBoundingSphere();
  return { mesh, update() { let any = false; for (const id of ids) { const l = L.doors[id].lamp; if (was.get(id) === l) continue; was.set(id, l); any = true; spots.forEach((q, i) => { if (q.id === id) mesh.setColorAt(i, c.setRGB(...(q.c === l ? COLOURS : DARK)[q.c])); }); } if (any) mesh.instanceColor!.needsUpdate = true; } };
}

function liveHall(c: ZoneContext): ZoneLive {
  const add = <M extends THREE.Object3D>(o: M, name: string, order = 0): M => { o.name = name; o.renderOrder = order; c.group.add(o); return o; }, made: Array<{ dispose(): void }> = [], keep = <X extends { dispose(): void }>(x: X): X => { made.push(x); return x; };
  const wallGlass = add(new THREE.Mesh(keep(panes()), glass()), 'lockPanes', 8); void wallGlass;
  const archM = keep(glow('arch')), archLight = add(new THREE.Mesh(keep(ribs()), archM), 'lockArch'); void archLight; const floorM = keep(glow('floor')); add(new THREE.Mesh(keep(floorLine()), floorM), 'lockFloorLine');
  const sig = signals([...CHAIN, 'out', 'dry', 'trap']); add(sig.mesh, 'lockSignals');
  // the stages' doors: one half-leaf eight times over, and its panes
  const src = c.piece('lock.half')!, geo = (src.group.children[0] as THREE.Mesh).geometry; src.group.visible = false; src.group.removeFromParent(); const paneG = keep(pane(rounded(-LEAF.pane.z1, LEAF.pane.y0, -LEAF.pane.z0, LEAF.pane.y1, 0.1, 5), new THREE.Matrix4().makeRotationY(Math.PI / 2), 1, 8));
  const sets = ([['lock.line', ['d2', 'd3']], ['lock.wash', ['d4', 'd5']]] as const).map(([host, ids]) => { const o = add(new THREE.InstancedMesh(geo, c.piece(host)!.rig.material, 4), `lockHalves_${host}`), q = add(new THREE.InstancedMesh(paneG, glass(), 4), `lockHalfPanes_${host}`, 9); for (let i = 0; i < 4; i++) o.setColorAt(i, new THREE.Color(1, 1, 1)); o.frustumCulled = q.frustumCulled = false; keep(o); keep(q); return { o, q, ids, was: NaN }; });
  const outPane = add(new THREE.Mesh(keep(pane(rounded(-0.65, 0.62, 0.65, 2.3, 0.07, 4), new THREE.Matrix4(), 1, 0)), glass()), 'lockOutPane', 9);
  // hands of the gauges
  const hands = Object.entries(HANDS) as Array<[keyof typeof HANDS, (typeof HANDS)[keyof typeof HANDS]]>, needle = add(new THREE.InstancedMesh(keep(white(new THREE.BoxGeometry(0.9, 0.05, 0.03).translate(0.27, 0, 0))), keep(lit()), hands.length), 'lockHands'); hands.forEach((_, i) => needle.setColorAt(i, new THREE.Color(0.02, 0.015, 0.012))); needle.frustumCulled = false; const hold = { d1out: 0.18, d1in: 0.62, air: 0.04, water: 0.55, d6: 0.6, scan: 0.06, check: 0.1, pulse: 0.1 }, m4 = new THREE.Matrix4(), rz = new THREE.Matrix4(), sc = new THREE.Matrix4();
  // brushes, flap, coat
  const more = extras(c, add, keep); const brushG = (c.piece('lock.brush')!.group.children[0] as THREE.Mesh).geometry, brushes = [48.25, 48.85].map((z) => { const o = add(new THREE.Mesh(brushG, c.piece('lock.line')!.rig.material), 'lockBrush'); o.position.set(STATION.boots[0], F + 0.31, z); return o; }); c.piece('lock.brush')!.group.removeFromParent(); const flap = c.piece('lock.flap')!.group, coat = c.piece('lock.coat')!.group; flap.position.set(STATION.bag[0], F + 1.47, 53.2 - 0.53);
  // in the air
  const r = rng(77), jets: Mote[] = [], water: Mote[] = [], steam: Mote[] = [], wisps: Mote[] = [];
  for (const [x, y, z, d] of NOZZLES) { const tilt = (r() - 0.5) * 0.22; jets.push({ p: [x, F + y, z + d * 0.09], d: [(92.4 - x) * 0.3 + tilt, (1.25 - y) * 0.18, d * 1.35], w: 0.24, kind: 0, speed: 1 }); for (let i = 0; i < 7; i++) jets.push({ p: [x + (r() - 0.5) * 0.06, F + y + (r() - 0.5) * 0.06, z + d * 0.1], d: [(r() - 0.5) * 0.9 + (92.4 - x) * 0.35, (r() - 0.62) * 0.9, d * (1.5 + 0.8 * r())], w: 0.007 + 0.006 * r(), kind: 1, speed: 0.7 + 0.8 * r() }); }
  for (const [x, z] of HEADS) { for (let i = 0; i < 105; i++) { const a = r() * 6.283, q = 0.15 * Math.sqrt(r()), sp = 1 + 0.75 * r(); water.push({ p: [x + q * Math.cos(a), F + HEAD_Y - 0.02, z + q * Math.sin(a)], d: [q * sp * Math.cos(a), -HEAD_Y + 0.05, q * sp * Math.sin(a)], w: 0.0035, kind: 2, speed: 1.7 + 0.5 * r() }); } for (let i = 0; i < 26; i++) { const a = r() * 6.283, q = 0.4 * Math.sqrt(r()); water.push({ p: [x + q * Math.cos(a), F + 0.05, z + q * Math.sin(a)], d: [0.12 * Math.cos(a), 0.06, 0.12 * Math.sin(a)], w: 0.007, kind: 4, speed: 2.4 + r() }); } }
  for (let i = 0; i < 12; i++) steam.push({ p: [95 + 3.6 * r(), F + 0.1 + 0.5 * r(), 47.8 + 3.2 * r()], d: [0.3 * (r() - 0.5), 1.5 + 0.9 * r(), 0.3 * (r() - 0.5)], w: 0.75, kind: 3, speed: 0.11 + 0.06 * r() });
  for (const x of [79.95, 83.45, 86.95, 90.45, 93.95]) for (let i = 0; i < 3; i++) wisps.push({ p: [x + 0.2 * (r() - 0.5), F + 4.5, 54.45], d: [0.5 * (r() - 0.5), 2.0 + r(), 0.3 * (r() - 0.5)], w: 0.5, kind: 3, speed: 0.07 + 0.04 * r() });
  const cloud = (list: readonly Mote[], name: string, order: number) => { const m = keep(airborne()), o = add(new THREE.Mesh(keep(motes(list)), m), name, order); o.frustumCulled = false; return { m, o, k: 0 }; }, wind = cloud(jets, 'lockJets', 10), rain = cloud(water, 'lockWater', 10), fog = cloud(steam, 'lockSteam', 11), breath = cloud(wisps, 'lockWisps', 11);
  fog.m.uniforms.uBox.value.set(94.6, 99, 47.2, 51.6);
  // the arch's board: boots, coat, bag
  const board = add(new THREE.InstancedMesh(keep(white(new THREE.SphereGeometry(0.03, 14, 10).scale(1, 1, 0.6))), keep(lit()), 3), 'lockBoard'); for (let i = 0; i < 3; i++) { board.setMatrixAt(i, at(DOORS.d2.p0 - 0.065, F + 1.79 - 0.24 * i, LINE + 1.22, -Math.PI / 2)); board.setColorAt(i, new THREE.Color(0, 0, 0)); } let boardWas = '';
  const idle = new THREE.Color(2.1, 2.25, 1.75), hot = new THREE.Color(4.4, 4.6, 4.2), green = new THREE.Color(0.75, 2.5, 0.85), red = new THREE.Color(3.1, 0.3, 0.16), base = new THREE.Color().copy(idle), tone = new THREE.Color(); let turn = 0;
  const lamps = (['lock.landing', 'lock.concourse', 'lock.plant', 'lock.line', 'lock.pool'] as const).map((id) => ({ rig: c.piece(id)!.rig, n: c.piece(id)!.data.lamps.length, own: id === 'lock.line' ? 2 : 1 }));
  return {
    update(dt, _camera, seen) {
      const run = L.run, D = L.doors, near = (v: number, to: number, tau: number): number => v + (to - v) * (dt > 0 ? 1 - Math.exp(-dt / tau) : 1);
      wind.k = near(wind.k, run.air.on ? smooth(Math.min(run.air.t01 / 0.12, (1 - run.air.t01) / 0.1)) : 0, 0.12); rain.k = near(rain.k, run.water.on ? smooth(Math.min(run.water.t01 / 0.1, (1 - run.water.t01) / 0.08)) : 0, 0.1); fog.k = near(fog.k, run.water.on ? 1 : run.water.done && L.stage === 4 ? 0.5 : 0.1, run.water.on ? 1.2 : 3); lockUniforms.uLkWet.value = near(lockUniforms.uLkWet.value, run.water.on ? 1 : L.stage === 4 ? 0.45 : 0.12, run.water.on ? 0.5 : 4); lockUniforms.uLkTrough.value = near(lockUniforms.uLkTrough.value, run.boots.on ? 1 : 0, 0.3);
      hold.air = near(hold.air, run.air.on ? 0.74 + 0.03 * Math.sin(turn * 9) : 0.04, 0.35); hold.water = near(hold.water, run.water.on ? 0.68 : 0.52, 1); hold.scan = near(hold.scan, run.scan.on ? 0.24 + 0.05 * Math.sin(turn * 7) : L.verdict === 'red' ? 0.4 : 0.06, 0.25); hold.d1out = near(hold.d1out, 0.2 + 0.4 * D.d1.even01, 0.12); hold.d1in = 0.62; { const q = run.check; hold.check = near(hold.check, q.on ? 0.2 + 0.42 * smooth(q.t01 / 0.25) : q.done ? 0.62 : 0.12, 0.3); hold.pulse = near(hold.pulse, q.on && q.t01 > 0.36 ? 0.5 + 0.16 * Math.sin(q.t01 * 6 * 7.5) : q.done ? 0.5 : 0.08, 0.06); } hold.d6 = near(hold.d6, 0.62 - 0.3 * (1 - D.d6.even01), 0.12);
      if (!seen) return; tick(); more.update(dt, _camera); turn += dt * (run.boots.on ? 9 : 0.0); sig.update();
      // doors
      const d1 = c.piece('lock.d1')!.group; d1.position.set((DOORS.d1.p0 + DOORS.d1.p1) / 2, F, LINE + smooth(D.d1.open01) * 2.78); const d6 = c.piece('lock.d6')!.group; d6.position.set(DOORS.d6.at - smooth(D.d6.open01) * 1.66, F, 45.06 + 0.06 * (1 - smooth(D.d6.open01 / 0.12))); const out = c.piece('lock.out')!.group; out.position.set(DOORS.out.at + smooth(D.out.open01) * 1.44, F, 45.12); outPane.position.copy(out.position);
      for (const s of sets) { const key = D[s.ids[0]!].open01 * 7 + D[s.ids[1]!].open01; if (key !== s.was) { s.was = key; s.ids.forEach((id, i) => { const d = DOORS[id], k = d.w / 1.4, o = smooth(D[id].open01) * (d.w / 2 - 0.03), x = (d.p0 + d.p1) / 2; for (const [j, f] of [[0, 1], [1, -1]] as const) { m4.makeScale(1, d.h / LEAF.h, f * k).setPosition(x, F, d.at + f * o); s.o.setMatrixAt(i * 2 + j, m4); s.q.setMatrixAt(i * 2 + j, m4); } }); s.o.instanceMatrix.needsUpdate = s.q.instanceMatrix.needsUpdate = true; } }
      hands.forEach(([id, [x, y, z, rad, ry]], i) => { needle.setMatrixAt(i, at(x, F + y, z, ry).multiply(rz.makeRotationZ(handAt(hold[id]))).multiply(sc.makeScale(rad, rad, rad))); }); needle.instanceMatrix.needsUpdate = true;
      for (const [i, b] of brushes.entries()) b.rotation.x = turn * (i ? -1 : 1); const bag = run.bag.t01 * (run.bag.on ? 1 : 0); flap.rotation.x = bag > 0 ? 0.95 * Math.sin(Math.min(1, bag / 0.55) * Math.PI) : 0; const cw = run.suit.done ? 1 : run.suit.on ? smooth(run.suit.t01) : -1; coat.visible = cw >= 0; if (cw >= 0) coat.position.set(STATION.suit[0] - 1.35 * cw, F + 1.89, 53.2 - 0.32);
      // the arch: pale and calm; a white band goes over it; then its answer
      const v = L.verdict, amber = shelter.state.amber01; tone.copy(v === 'green' ? green : v === 'red' ? red : idle); if (amber > 0 && v === 'none') tone.lerp(new THREE.Color(2.4, 1.35, 0.4), 0.7 * amber); base.lerp(tone, dt > 0 ? 1 - Math.exp(-dt / 0.16) : 1); const u = archM.uniforms; u.uBase.value.copy(base).multiplyScalar(run.scan.on ? 0.55 : 1); u.uHot.value.copy(hot); u.uSweep.value = run.scan.on ? -0.2 + 1.95 * run.scan.t01 : -9; u.uWide.value = 0.11;
      const peak = Math.max(base.r, base.g, base.b), k = (peak / 2.25) * (run.scan.on ? 0.75 + 0.5 * Math.sin(run.scan.t01 * Math.PI) : 1); for (const { rig, n, own } of lamps) for (let i = n - own; i < n; i++) rig.set(i, k, [0.35 + (0.65 * base.r) / peak, 0.35 + (0.65 * base.g) / peak, 0.3 + (0.7 * base.b) / peak]);
      const jobs = (['boots', 'suit', 'bag'] as const).map((j): Lamp | 'off' => (run[j].done ? 'green' : L.verdict === 'red' ? 'red' : run[j].on ? 'amber' : 'off')), said = jobs.join(); if (said !== boardWas) { boardWas = said; jobs.forEach((j, i) => board.setColorAt(i, tone.setRGB(...(j === 'off' ? DARK.amber : COLOURS[j])))); board.instanceColor!.needsUpdate = true; }
      // the line in the floor runs a little ahead of whoever walks it
      const w = floorM.uniforms, st = L.stage, cam = _camera.position; w.uBase.value.setRGB(1.5, 1.6, 1.2).lerp(new THREE.Color(1.1, 0.62, 0.16), amber); w.uHot.value.setRGB(2.6, 2.7, 2.1); w.uPulse.value = st !== null && st <= 5 ? 1 : 0.35; w.uSweep.value = st !== null && st <= 5 ? cam.x - PATH_X0 : -30 + (sky.value.z % 9) * 9; const done = st === null || st === 6 || st === 0 ? -99 : DOORS[CHAIN[st - 1]!].p1 - PATH_X0; w.uFrom.value = done; w.uTo.value = 1e4;
      for (const q of [wind, rain, fog, breath]) { if (q === breath) q.k = 0.8; q.m.uniforms.uOn.value = q.k; q.o.visible = q.k > 0.005; } wind.m.uniforms.uLight.value.setRGB(1.0, 1.02, 0.98); rain.m.uniforms.uLight.value.setRGB(1.05, 1.0, 0.9); fog.m.uniforms.uLight.value.setRGB(1.1, 0.98, 0.84); breath.m.uniforms.uLight.value.setRGB(0.9, 0.8, 0.66);
    },
    dispose() { for (const m of made) m.dispose(); for (const o of [...c.group.children]) if (o.name.startsWith('lock')) o.removeFromParent(); geo.dispose(); brushG.dispose(); sig.mesh.geometry.dispose(); sig.mesh.dispose(); },
  };
}
function liveTunnel(c: ZoneContext): ZoneLive {
  const m = glow('floor'), g = tunnelLine(), line = new THREE.Mesh(g, m); line.name = 'lockTunnelLine'; c.group.add(line); const sig = signals(['exit']); sig.mesh.userData.from = ['airlock', 'spine']; c.group.add(sig.mesh); const total = tunnelPath(0.42).length * 0.45;
  const bypassLive = createChamberLive({ group: c.group, chambers: [CHAMBERS.bpGarden], leafOf: (id) => c.piece(`tunnel.${id}`)?.group });
  let elapsed = 0;
  return {
    update(dt, camera, seen, amber) {
      elapsed += Math.max(0, dt);
      const leaf = c.piece('tunnel.exit')!.group; leaf.position.set(DOORS.exit.at - smooth(L.doors.exit.open01) * 1.72, F, DOORS.exit.p0 - 0.09); sig.update(); bypassLive.update(dt, elapsed); if (!seen) return; tick();
      const u = m.uniforms, x = Math.min(T.x1, Math.max(T.x0, camera.position.x)), below = camera.position.y < F; u.uBase.value.setRGB(1.0, 1.0, 0.74).lerp(new THREE.Color(1.1, 0.6, 0.15), amber); u.uHot.value.setRGB(1.9, 1.9, 1.45); u.uPulse.value = 1; u.uSweep.value = ((x - T.x0) / (T.x1 - T.x0)) * total - (below ? 0 : 4); void tunnelZ;
    },
    dispose() { bypassLive.dispose(); m.dispose(); g.dispose(); line.removeFromParent(); sig.mesh.geometry.dispose(); sig.mesh.dispose(); sig.mesh.removeFromParent(); },
  };
}
export const hall: ZoneModule = { warm: warmth, live: liveHall };
export const tunnel: ZoneModule = { warm: () => [], live: liveTunnel };
