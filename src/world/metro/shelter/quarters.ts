import * as THREE from 'three';
import { SHELTER } from '../../../layoutMetro';
import type { P2 } from '../../concourse/geo';
import { Bag, S, T, block, circle, pipe, plate, rect, rod, tint, turn, type Surf } from './bag';
import { emblemGeometry } from './emblem';
import { shelter } from './control';
import { WARM, createRig, type Lamp, type Rig } from './light';
import { COTS, COUNTER, FAN, FILTERS, REST_BENCH, TABLES } from './plan';
import { PrintSheet, text } from './print';
import { FLAG_RATIO, NYLON, drawNato, drawUnitedStates, finishCloth } from '../ghostStation/flagArt';
import { hungCloth } from '../ghostStation/flags';

/**
 * The living quarters (spec 7.10): the 2035 shelter in the rock south of the garden. Flush limestone, satin steel, pale oak and linen under
 * warm line lights. A mess hall straight behind the hidden door, a sleeping room to the east, the air plant to the west. Ready, silent, empty.
 */
const Q = SHELTER.quarters, Y = Q.y, H = Q.ceilingY - Q.y;
type Room = { readonly xMin: number; readonly xMax: number; readonly zMin: number; readonly zMax: number };
/** Bounce light of the pale stone rooms. */
const AMBIENT = [1.25, 1.02, 0.76] as const;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface Quarters { group: THREE.Group; update(dt: number): void; settle(): void }

export function buildQuarters(renderer: THREE.WebGLRenderer, env: THREE.Texture): Quarters {
  const group = new THREE.Group();
  group.name = 'shelterQuarters';
  const lamps: Array<{ rig: Rig; list: readonly Lamp[] }> = [];
  const make = (name: string, list: readonly Lamp[], build: (b: Bag, sheet: PrintSheet) => void, sheetSize = 1024): Rig => {
    const rig = createRig(`shelterRoom_${name}`, list, { env, ambient: AMBIENT }), b = new Bag(), sheet = new PrintSheet(sheetSize, renderer);
    lamps.push({ rig, list });
    build(b, sheet);
    const m = new THREE.Mesh(b.geometry(), rig.material);
    m.name = `shelterRoom_${name}`; m.userData.noShadow = true;
    group.add(m);
    if (sheet.bag.size > 0) { const p = new THREE.Mesh(sheet.bag.geometry(), rig.print(sheet.texture)); p.name = `shelterPrint_${name}`; p.userData.noShadow = true; group.add(p); } else sheet.texture.dispose();
    return rig;
  };
  const line = (x0: number, z0: number, x1: number, z1: number, y: number, power: number, reach = 9): Lamp => ({ a: [x0, y, z0], b: [x1, y, z1], color: WARM, power: power * 1.9, reach });
  const { mess, sleeping, plant, lobby } = Q, top = Q.ceilingY - 0.42; // the lines are modelled a little low, so they wash the ceiling instead of scorching it

  // ---- mess hall
  const messLamps = [...TABLES.map((t) => line(t.x0 + 0.5, (t.z0 + t.z1) / 2, t.x1 - 0.5, (t.z0 + t.z1) / 2, Y + 2.02, 2.5)), line(mess.xMin + 0.4, mess.zMax - 0.14, mess.xMax - 0.4, mess.zMax - 0.14, top, 1.5), line(mess.xMin + 0.4, mess.zMin + 0.14, mess.xMax - 0.4, mess.zMin + 0.14, top, 1.5), line(lobby.xMin + 0.3, 52.9, lobby.xMax - 0.3, 52.9, Y + 2.4, 0.9, 4)];
  make('mess', messLamps, (b, sheet) => {
    shell(b, mess, { s: [[lobby.xMin, lobby.xMax, 2.5]], n: [[Q.archX - Q.archHalf, Q.archX + Q.archHalf, Q.archH]], e: [[Q.archZ - Q.archHalf, Q.archZ + Q.archHalf, Q.archH]] });
    // entry lobby: a steel-lined lock behind the stone
    const L = lobby, z0 = mess.zMax, z1 = 53.7, h = 2.5;
    b.add(block(L.xMin - 0.03, Y - 0.1, z0 - 0.1, L.xMax + 0.03, Y, 53.79, 0.002), S.slab);
    for (const [x0, x1] of [[L.xMin - 0.04, L.xMin], [L.xMax, L.xMax + 0.04]] as const) b.add(block(x0, Y, z0, x1, Y + h, z1, 0.004), S.stone);
    b.add(block(L.xMin - 0.04, Y + h, z0, L.xMax + 0.04, Y + h + 0.04, z1, 0.004), S.ceiling);
    b.add(plate(rect(-0.98, -0.4, 0.98, 2.9), 0.09, 0, [rect(-(L.xMax - L.xMin) / 2 + 0.02, 0, (L.xMax - L.xMin) / 2 - 0.02, h - 0.02)]), S.satin, T(Q.doorX, Y, z1));
    for (const x of [L.xMin + 0.004, L.xMax - 0.004]) b.add(block(x - 0.012, Y + 0.9, z0 + 0.15, x + 0.012, Y + 0.93, z1 - 0.15, 0.004), S.satin);
    b.add(block(L.xMin + 0.3, Y + h - 0.012, 52.86, L.xMax - 0.3, Y + h + 0.004, 52.94, 0.002), S.led);
    TABLES.forEach((t) => table(b, t));
    counter(b);
    // emblem in steel on the far wall, and the rooms' names
    b.add(plate(circle(0, 0, 0.46, 64), 0.014, 0.003), S.satin, T(Q.doorX, Y + 1.62, mess.zMin + 0.002));
    b.add(emblemGeometry(0.4), tint(S.satin, 0.12), T(Q.doorX, Y + 1.62, mess.zMin + 0.018));
    const name = (s: string, x: number, z: number, ry: number): void => sheet.put(1.3, 0.16, 330, T(x, Y + Q.archH + 0.2, z, ry), (g, w, hh) => text(g, s, w / 2, hh / 2, hh * 0.62, '#4a4238', { spacing: 0.24, max: w * 0.95, weight: 500 }), { r: 0.6 });
    name('AIR PLANT', Q.archX, mess.zMin + 0.003, 0); name('SLEEPING', mess.xMax - 0.003, Q.archZ, -Math.PI / 2);
    // the allied flags either side of the emblem: today's fifty stars in the place of honour, NATO's compass rose
    wallFlag(b, sheet, 25.2, mess.zMin, FLAG_RATIO.us, 2.3, (g, w, h) => drawUnitedStates(g, w, h, 50, NYLON));
    wallFlag(b, sheet, 29.27, mess.zMin, FLAG_RATIO.nato, 5.2, drawNato);
  }, 1536);

  // ---- sleeping room
  const sz = (sleeping.zMin + sleeping.zMax) / 2;
  const sleepRig = make('sleeping', [line(sleeping.xMin + 0.5, sz, sleeping.xMax - 0.5, sz, top, 2.7), line(sleeping.xMin + 0.4, sleeping.zMin + 0.14, sleeping.xMax - 0.4, sleeping.zMin + 0.14, top, 0.85), line(sleeping.xMin + 0.4, sleeping.zMax - 0.14, sleeping.xMax - 0.4, sleeping.zMax - 0.14, top, 0.85)], (b, sheet) => {
    shell(b, sleeping, { w: [[Q.archZ - Q.archHalf, Q.archZ + Q.archHalf, Q.archH]] }, true);
    for (const side of [0, 1] as const) {
      const z = side ? sleeping.zMax : sleeping.zMin, s = side ? -1 : 1;
      for (const y of COTS.tiers) b.add(block(sleeping.xMin + 1.0, Y + y - 0.05, Math.min(z, z + s * 0.05), sleeping.xMax - 0.3, Y + y + 0.02, Math.max(z, z + s * 0.05), 0.006), S.satin); // hinge rail
      for (let i = 0; i < COTS.n; i++) {
        const x = COTS.x0 + i * COTS.pitch;
        // each place: number, reading light, narrow shelf with folded linen
        COTS.tiers.forEach((y, t) => {
          sheet.put(0.16, 0.12, 460, T(x + 0.84, Y + y + 0.62, z + s * 0.004, side ? Math.PI : 0), (g, w, h) => text(g, String(side * COTS.n * 2 + i * 2 + t + 1), w / 2, h / 2, h * 0.86, '#4a4238', { weight: 500, spacing: 0 }), { r: 0.6 });
          b.add(block(x - 0.72, Y + y + 0.5, Math.min(z, z + s * 0.035), x - 0.42, Y + y + 0.53, Math.max(z, z + s * 0.035), 0.006), S.satin);
          b.add(block(x - 0.7, Y + y + 0.494, z + s * 0.012 - 0.008, x - 0.44, Y + y + 0.501, z + s * 0.012 + 0.008, 0.002), { ...S.led, e: 1.1 });
        });
      }
    }
    // steel lockers across the end, louvred, and a bench down the middle
    for (let i = 0; i < 9; i++) {
      const z = sleeping.zMin + 1.35 + i * 0.455, x = sleeping.xMax;
      b.add(block(x - 0.42, Y + 0.08, z + 0.004, x, Y + 2.1, z + 0.451, 0.01), tint(S.satin, 0.85));
      for (let k = 0; k < 4; k++) b.add(block(x - 0.424, Y + 1.8 + k * 0.04, z + 0.12, x - 0.416, Y + 1.814 + k * 0.04, z + 0.335, 0.002), S.darkSteel);
      b.add(block(x - 0.435, Y + 1.0, z + 0.38, x - 0.415, Y + 1.16, z + 0.4, 0.005), S.darkSteel);
    }
    bench(b, REST_BENCH.x0, REST_BENCH.x1, sz);
  });
  // cots: one instanced mesh, one more for the steel stays that hold them level
  const cot = new Bag();
  cotParts(cot);
  const n = COTS.n * COTS.tiers.length * 2, cots = new THREE.InstancedMesh(cot.geometry(), sleepRig.material, n);
  cots.name = 'shelterCots'; cots.userData.noShadow = true; cots.frustumCulled = false;
  const stay = new Bag();
  stay.add(new THREE.CylinderGeometry(0.0045, 0.0045, 1, 6).translate(0, 0.5, 0), S.satin);
  const stays = new THREE.InstancedMesh(stay.geometry(), sleepRig.material, n * 2);
  stays.name = 'shelterCotStays'; stays.userData.noShadow = true; stays.frustumCulled = false;
  group.add(cots, stays);
  const places = Array.from({ length: n }, (_, i) => { const side = i % 2, tier = (i >> 1) % 2, k = i >> 2; return { x: COTS.x0 + k * COTS.pitch, y: Y + COTS.tiers[tier]!, z: side ? sleeping.zMax - 0.05 : sleeping.zMin + 0.05, s: side ? -1 : 1, order: (k * 2 + tier) / (COTS.n * 2) }; });

  // ---- air plant
  const plantRig = make('plant', [line(plant.xMin + 3.4, plant.zMin + 0.5, plant.xMin + 3.4, plant.zMax - 0.5, top, 2.1), line(plant.xMin + 0.14, plant.zMin + 0.4, plant.xMin + 0.14, plant.zMax - 0.4, top, 1.2)], (b, sheet) => {
    shell(b, plant, { s: [[Q.archX - Q.archHalf, Q.archX + Q.archHalf, Q.archH]] });
    airPlant(b, sheet);
  });
  const rotorBag = new Bag();
  rotorParts(rotorBag);
  const rotor = new THREE.Mesh(rotorBag.geometry(), plantRig.material);
  rotor.name = 'shelterFan'; rotor.userData.noShadow = true;
  rotor.position.set((FAN.x0 + FAN.x1) / 2, Y + 1.32, FAN.z1 - 0.32);
  rotor.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
  group.add(rotor);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), d = new THREE.Vector3();
  let lastCots = -1, lastAmber = -1, spin = 0;
  const pose = (): void => {
    const { cots01, amber01 } = shelter.state;
    if (cots01 !== lastCots) {
      lastCots = cots01;
      places.forEach((p, i) => {
        const t = Math.min(1, Math.max(0, (cots01 - p.order * 0.45) / 0.55)), k = t * t * (3 - 2 * t), up01 = 1 - k;
        // folded: flat against the wall; the last degrees settle softly
        q.setFromEuler(e.set(-(Math.PI / 2 - 0.02) * up01, p.s < 0 ? Math.PI : 0, 0, 'YXZ'));
        cots.setMatrixAt(i, m4.compose(a.set(p.x, p.y, p.z), q, one));
        for (const [j, sx] of [[0, -1], [1, 1]] as const) {
          const w = COTS.width - 0.04, ang = (Math.PI / 2 - 0.02) * up01;
          a.set(p.x + sx * (COTS.length / 2 - 0.05), p.y + 0.74, p.z);
          d.set(a.x, p.y + Math.sin(ang) * w, p.z + p.s * Math.cos(ang) * w).sub(a);
          const len = Math.max(0.02, d.length());
          stays.setMatrixAt(i * 2 + j, m4.compose(a, q.setFromUnitVectors(up, d.normalize()), one).scale(new THREE.Vector3(1, len, 1)));
        }
      });
      cots.instanceMatrix.needsUpdate = stays.instanceMatrix.needsUpdate = true;
    }
    if (amber01 !== lastAmber) {
      lastAmber = amber01;
      // the station's grade already turns everything amber: the refuge's own lamps go whiter, so it stays clean light beside the hall
      const c = [1, mix(WARM[1], 0.91, amber01), mix(WARM[2], 0.84, amber01)] as const;
      for (const { rig, list } of lamps) { list.forEach((_, i) => rig.set(i, 1, c)); rig.ambient(AMBIENT[0], mix(AMBIENT[1], 1.16, amber01), mix(AMBIENT[2], 1.08, amber01)); }
    }
    rotor.rotation.x = spin;
  };
  pose();
  return {
    group,
    update(dt) { spin = (spin + dt * 9 * Math.max(0.0, shelter.state.lockers01)) % (Math.PI * 2); pose(); },
    settle: pose,
  };
}

// --- rooms --------------------------------------------------------------------------------------------------------------------
type Gap = readonly [number, number, number];
/** Flush limestone room: slab floor, panelled walls on a 1.5 m rhythm with hairline steel joints, recessed plinth and line lights at the ceiling. */
function shell(b: Bag, r: Room, gaps: { /** at zMax, zMin, xMin, xMax */ s?: readonly Gap[]; n?: readonly Gap[]; w?: readonly Gap[]; e?: readonly Gap[] }, centre = false): void {
  const y1 = Q.ceilingY;
  b.add(block(r.xMin - 0.3, Y - 0.1, r.zMin - 0.05, r.xMax + 0.3, Y, r.zMax + 0.05, 0.001), S.slab);
  b.add(new THREE.PlaneGeometry(r.xMax - r.xMin, r.zMax - r.zMin).rotateX(Math.PI / 2).translate((r.xMin + r.xMax) / 2, y1, (r.zMin + r.zMax) / 2), S.ceiling);
  const wall = (w0: number, w1: number, m: THREE.Matrix4, holes: readonly Gap[]): void => {
    // openings reach the floor: outline them as notches
    const pts: P2[] = [[w0, 0.07]];
    for (const [a, c, h] of [...holes].sort((p, q) => p[0] - q[0])) pts.push([a, 0.07], [a, h - 0.05], [a + 0.05, h], [c - 0.05, h], [c, h - 0.05], [c, 0.07]);
    pts.push([w1, 0.07], [w1, H], [w0, H]);
    b.add(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), S.stone, m);
    const solid = (x: number): boolean => !holes.some(([a, c]) => x > a - 0.1 && x < c + 0.1);
    for (let x = Math.ceil(w0 / 1.5) * 1.5; x < w1 - 0.2; x += 1.5) if (x > w0 + 0.2) b.add(block(x - 0.0055, solid(x) ? 0.07 : holes.find(([a, c]) => x > a - 0.1 && x < c + 0.1)![2] + 0.005, -0.002, x + 0.0055, H - 0.07, 0.0015, 0.0005), tint(S.stone, 0.42), m);
    // recessed plinth
    const xs = [w0, ...holes.flatMap(([a, c]) => [a, c]), w1].sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) b.add(block(xs[i]!, 0, -0.045, xs[i + 1]!, 0.074, -0.03, 0.001), S.darkSteel, m);
    // steel lining of the openings
    for (const [a, c, h] of holes) b.add(plate([[a - 0.03, 0], [a, 0], [a, h - 0.05], [a + 0.05, h], [c - 0.05, h], [c, h - 0.05], [c, 0], [c + 0.03, 0], [c + 0.03, h + 0.03], [a - 0.03, h + 0.03]], 0.212, 0.003), S.satin, m.clone().multiply(T(0, 0, -0.206)));
  };
  const flip = (g: readonly Gap[]): Gap[] => g.map(([a, c, h]) => [-c, -a, h]);
  wall(r.xMin, r.xMax, T(0, Y, r.zMin), gaps.n ?? []);
  wall(-r.xMax, -r.xMin, T(0, Y, r.zMax, Math.PI), flip(gaps.s ?? []));
  wall(-r.zMax, -r.zMin, T(r.xMin, Y, 0, Math.PI / 2), flip(gaps.w ?? []));
  wall(r.zMin, r.zMax, T(r.xMax, Y, 0, -Math.PI / 2), gaps.e ?? []);
  // light: a wash slot along both long walls, and one down the middle where there are no pendants
  const long = r.xMax - r.xMin > r.zMax - r.zMin, zs = [r.zMin + 0.12, r.zMax - 0.12, ...(centre ? [(r.zMin + r.zMax) / 2] : [])], xs = [r.xMin + 0.12, r.xMin + 3.4];
  const led = (x0: number, z0: number, x1: number, z1: number): void => {
    b.add(block(x0 - 0.02, y1 - 0.012, z0 - 0.02, x1 + 0.02, y1 + 0.02, z1 + 0.02, 0.003), S.satin);
    b.add(block(x0, y1 - 0.016, z0, x1, y1 - 0.008, z1, 0.002), S.led);
  };
  if (long) for (const z of zs) led(r.xMin + 0.3, z - 0.03, r.xMax - 0.3, z + 0.03);
  else for (const x of xs) led(x - 0.03, r.zMin + 0.3, x + 0.03, r.zMax - 0.3);
}

function bench(b: Bag, x0: number, x1: number, z: number, w = 0.36): void {
  b.add(block(x0, Y + 0.41, z - w / 2, x1, Y + 0.455, z + w / 2, 0.02), S.oak);
  const n = Math.max(2, Math.round((x1 - x0) / 2.2));
  for (let i = 0; i <= n; i++) { const x = x0 + 0.3 + ((x1 - x0 - 0.6) * i) / n; b.add(pipe([[x, Y + 0.005, z - w / 2 + 0.04], [x, Y + 0.4, z - w / 2 + 0.04], [x, Y + 0.4, z + w / 2 - 0.04], [x, Y + 0.005, z + w / 2 - 0.04]], 0.013, 0.06), S.satin); }
}
/** Long oak table with its two benches, laid with steel mugs and carafes, under a satin pendant. */
function table(b: Bag, t: { x0: number; x1: number; z0: number; z1: number }): void {
  const z = (t.z0 + t.z1) / 2, w = 0.78;
  b.add(block(t.x0, Y + 0.715, z - w / 2, t.x1, Y + 0.752, z + w / 2, 0.018), S.oak);
  b.add(block(t.x0 + 0.06, Y + 0.69, z - w / 2 + 0.07, t.x1 - 0.06, Y + 0.717, z + w / 2 - 0.07, 0.006), S.satin);
  for (let i = 0; i < 4; i++) { const x = t.x0 + 0.5 + ((t.x1 - t.x0 - 1) * i) / 3; for (const s of [-1, 1]) b.add(rod([x, Y + 0.004, z + s * 0.32], [x, Y + 0.7, z + s * 0.17], 0.017, 12), S.satin); b.add(rod([x, Y + 0.3, z - 0.25], [x, Y + 0.3, z + 0.25], 0.012, 10), S.satin); }
  b.add(rod([t.x0 + 0.5, Y + 0.3, z], [t.x1 - 0.5, Y + 0.3, z], 0.012, 10), S.satin);
  for (const s of [-1, 1]) bench(b, t.x0 + 0.1, t.x1 - 0.1, z + s * 0.61, 0.3);
  const mug = (x: number, zz: number, r: number): void => {
    b.add(turn([[0, 0], [0.037, 0], [0.039, 0.004], [0.039, 0.082], [0.0365, 0.085], [0.0355, 0.08], [0.035, 0.01], [0, 0.008]], 22), S.satin, T(x, Y + 0.752, zz));
    b.add(new THREE.TorusGeometry(0.024, 0.0042, 6, 14, Math.PI).rotateZ(-Math.PI / 2), S.satin, T(x, Y + 0.794, zz, r).multiply(T(0.038, 0, 0)));
  };
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const x = t.x0 + 0.42 + i * ((t.x1 - t.x0 - 0.84) / 8);
    mug(x + 0.17, z + s * 0.17, s > 0 ? -0.9 : 2.2);
    b.add(turn([[0, 0], [0.09, 0], [0.108, 0.012], [0.112, 0.02], [0.106, 0.017], [0.085, 0.007], [0, 0.006]], 32), { c: [0.78, 0.75, 0.68], r: 0.3, m: 0 }, T(x - 0.02, Y + 0.752, z + s * 0.25));
  }
  for (let i = 0; i < 4; i++) { // carafes
    const x = t.x0 + 0.84 + i * ((t.x1 - t.x0 - 1.68) / 3);
    b.add(turn([[0, 0], [0.05, 0], [0.058, 0.01], [0.06, 0.1], [0.045, 0.17], [0.03, 0.21], [0.034, 0.24]], 26), S.water, T(x, Y + 0.752, z));
    b.add(turn([[0, 0], [0.03, 0], [0.031, 0.03], [0, 0.034]], 18), S.oak, T(x, Y + 0.985, z));
  }
  b.add(block(t.x0 + 0.35, Y + 2.04, z - 0.045, t.x1 - 0.35, Y + 2.1, z + 0.045, 0.012), S.satin);
  b.add(block(t.x0 + 0.37, Y + 2.033, z - 0.03, t.x1 - 0.37, Y + 2.043, z + 0.03, 0.002), S.led);
  for (const x of [t.x0 + 0.9, t.x1 - 0.9]) b.add(rod([x, Y + 2.1, z], [x, Q.ceilingY, z], 0.003, 6), S.satin);
}
/** Flag of hoist 1 m hung from a satin rod on two standoffs, on the wall at `z`. */
function wallFlag(b: Bag, sheet: PrintSheet, x: number, z: number, ratio: number, seed: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
  const y = Y + 2.12, w = ratio, d = 0.055, half = w / 2 + 0.07;
  b.add(rod([x - half, y, z + d], [x + half, y, z + d], 0.011, 14), S.satin);
  for (const s of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.02, 18, 12), S.satin, T(x + s * (half + 0.012), y, z + d));
    b.add(rod([x + s * half * 0.9, y, z], [x + s * half * 0.9, y, z + d], 0.008, 10), S.satin); b.add(turn([[0, 0], [0.026, 0], [0.026, 0.005], [0, 0.007]], 20).rotateX(Math.PI / 2), S.satin, T(x + s * half * 0.9, y, z + 0.001));
  }
  const cloth = hungCloth({ w, h: 1, ties: 2, depth: 0.036, sag: 0, seed }), uv = cloth.getAttribute('uv'), [u0, v0, u1, v1] = sheet.area(w * 700, 700, (g, aw, ah) => { draw(g, aw, ah); finishCloth(g, aw, ah, 0); });
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  sheet.bag.add(cloth, { c: [1, 1, 1], r: 0.62, m: 0 }, T(x, y + 0.012, z + 0.018), 'keep');
}
/** Serving counter: stone front, steel top, urns, stacked bowls and a shelf of plates. */
function counter(b: Bag): void {
  const c = COUNTER;
  b.add(block(c.x0 + 0.08, Y + 0.08, c.z0, c.x1, Y + 0.88, c.z1 - 0.08, 0.012), S.stone);
  b.add(block(c.x0 + 0.02, Y + 0.88, c.z0, c.x1, Y + 0.92, c.z1, 0.01), S.satin);
  b.add(block(c.x0 + 0.13, Y, c.z0, c.x1, Y + 0.085, c.z1 - 0.13, 0.002), S.darkSteel);
  for (const z of [44.35, 45.0]) {
    b.add(turn([[0, 0], [0.15, 0], [0.155, 0.02], [0.155, 0.44], [0.14, 0.47], [0.06, 0.5], [0.02, 0.51], [0.02, 0.535], [0.028, 0.55], [0, 0.56]], 36), S.satin, T(32.5, Y + 0.92, z));
    b.add(rod([32.35, Y + 1.0, z], [32.27, Y + 1.0, z], 0.011, 10), S.satin); b.add(rod([32.28, Y + 1.03, z], [32.28, Y + 0.965, z], 0.009, 10), S.satin);
    for (const y of [0.1, 0.38]) b.add(new THREE.TorusGeometry(0.156, 0.004, 6, 40).rotateX(Math.PI / 2), tint(S.satin, 0.7), T(32.5, Y + 0.92 + y, z));
  }
  for (let i = 0; i < 4; i++) for (let k = 0; k < 7; k++) b.add(turn([[0, 0], [0.045, 0], [0.085, 0.045], [0.09, 0.05], [0.082, 0.046], [0.04, 0.006], [0, 0.005]], 28), { c: [0.78, 0.75, 0.68], r: 0.3, m: 0 }, T(31.2 + (i % 2) * 0.24, Y + 0.921 + k * 0.017, 44.2 + i * 0.26));
  for (const y of [1.55, 1.95]) {
    b.add(block(c.x1 - 0.34, Y + y, c.z0 + 0.05, c.x1, Y + y + 0.028, c.z1 + 0.3, 0.006), S.oak);
    for (let i = 0; i < 9; i++) for (let k = 0; k < 4 + ((i * 3) % 3); k++) b.add(turn([[0, 0], [0.09, 0], [0.108, 0.01], [0.11, 0.014], [0, 0.012]], 26), { c: [0.78, 0.75, 0.68], r: 0.3, m: 0 }, T(c.x1 - 0.17, Y + y + 0.029 + k * 0.013, c.z0 + 0.2 + i * 0.27));
  }
}
/** Hinge on x at the origin, reaching +z when down. */
function cotParts(b: Bag): void {
  const L = COTS.length, W = COTS.width;
  b.add(pipe([[-L / 2 + 0.03, 0, 0.0], [-L / 2 + 0.03, 0, W - 0.02], [L / 2 - 0.03, 0, W - 0.02], [L / 2 - 0.03, 0, 0.0]], 0.016, 0.09, 10), S.satin);
  b.add(rod([-L / 2 + 0.03, 0, 0.015], [L / 2 - 0.03, 0, 0.015], 0.016), S.satin);
  b.add(block(-L / 2 + 0.045, -0.006, 0.03, L / 2 - 0.045, 0.004, W - 0.04, 0.003), S.canvas);
  b.add(block(-L / 2 + 0.06, 0.005, 0.045, L / 2 - 0.06, 0.085, W - 0.055, 0.035), S.linen);
  b.add(block(-L / 2 + 0.1, 0.075, 0.12, -L / 2 + 0.46, 0.165, W - 0.13, 0.044), tint(S.linen, 1.12));
  // blanket tucked over two thirds, turned back at the top
  b.add(block(-L / 2 + 0.66, 0.012, 0.036, L / 2 - 0.052, 0.096, W - 0.046, 0.036), S.blanket);
  b.add(block(-L / 2 + 0.6, 0.02, 0.034, -L / 2 + 0.8, 0.104, W - 0.044, 0.034), tint(S.linen, 1.05));
  for (const x of [-0.05, 0.56]) b.add(block(x - 0.018, -0.012, 0.03, x + 0.018, 0.1, W - 0.04, 0.012), S.leather);
}
/** Three filter drums, their manifold, the fan housing, valve and dials. */
function airPlant(b: Bag, sheet: PrintSheet): void {
  const P = Q.plant, X = P.xMax - 0.92, duct = Y + 2.42, xf = (FAN.x0 + FAN.x1) / 2, yf = Y + 1.32;
  FILTERS.forEach((f, i) => {
    const z = (f.z0 + f.z1) / 2;
    b.add(turn([[0.7, 0], [0.7, 0.05], [0.6, 0.09], [0.62, 0.14], [0.62, 1.62], [0.56, 1.76], [0.34, 1.88], [0.24, 1.9], [0.24, 2.02]], 48), S.satin, T(X, Y, z));
    for (const y of [0.34, 0.92, 1.5]) b.add(turn([[0.62, 0], [0.655, 0.004], [0.655, 0.05], [0.62, 0.054]], 48), S.darkSteel, T(X, Y + y, z));
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; b.add(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 8), S.satin, T(X + 0.655 * Math.cos(a), Y + 0.06, z + 0.655 * Math.sin(a))); }
    b.add(turn([[0.24, 0], [0.3, 0], [0.3, 0.03], [0.24, 0.03], [0.24, 0.2]], 40), S.satin, T(X, Y + 2.0, z));
    // sight gauge and plate, facing the room
    const g = T(X - 0.625, Y + 1.2, z, -Math.PI / 2);
    b.add(turn([[0.07, 0], [0.082, 0.004], [0.08, 0.026], [0.07, 0.03]], 32).rotateX(Math.PI / 2), S.satin, g);
    sheet.put(0.14, 0.14, 700, g.clone().multiply(T(0, 0, 0.008)), (c, w) => {
      const r = w / 2; c.fillStyle = '#f2ede0'; c.beginPath(); c.arc(r, r, r, 0, 7); c.fill(); c.strokeStyle = '#3a342c';
      for (let q = 0; q <= 20; q++) { const a = Math.PI * (0.8 + (1.4 * q) / 20); c.lineWidth = q % 5 ? 1 : 2; c.beginPath(); c.moveTo(r + Math.cos(a) * r * 0.86, r + Math.sin(a) * r * 0.86); c.lineTo(r + Math.cos(a) * r * 0.7, r + Math.sin(a) * r * 0.7); c.stroke(); }
      const a = Math.PI * (1.25 + i * 0.05); c.strokeStyle = '#a3301c'; c.lineWidth = 3; c.beginPath(); c.moveTo(r, r); c.lineTo(r + Math.cos(a) * r * 0.72, r + Math.sin(a) * r * 0.72); c.stroke();
    }, { r: 0.3 });
    sheet.put(0.4, 0.13, 460, T(X - 0.632, Y + 0.72, z, -Math.PI / 2), (c, w, h) => { text(c, `FILTER ${i + 1}`, w / 2, h / 2, h * 0.6, '#2e2a25', { spacing: 0.16, weight: 500 }); }, { r: 0.5 });
  });
  // manifold over the drums, turning across to the back of the fan
  b.add(pipe([[X, duct, P.zMax - 0.05], [X, duct, P.zMin + 0.42], [xf, duct, P.zMin + 0.42], [xf, yf, P.zMin + 0.42]], 0.235, 0.5, 36), S.satin);
  for (let z = P.zMin + 1.6; z < P.zMax - 0.3; z += 1.0) b.add(new THREE.CylinderGeometry(0.275, 0.275, 0.035, 40).rotateX(Math.PI / 2), tint(S.satin, 0.75), T(X, duct, z));
  // fan housing: a cowl on a stone plinth, facing the way in; local +y is the axis
  const m = T(xf, yf, FAN.z1 - 0.62, 0, Math.PI / 2), guard = FAN.z1 - 0.1;
  b.add(turn([[0.72, -1.2], [0.86, -0.3], [0.88, 0.36], [0.98, 0.5], [1.0, 0.53], [0.97, 0.54], [0.84, 0.4], [0.82, 0.2], [0.8, -0.3], [0.2, -0.9]], 56), S.satin, m);
  for (const y of [-0.35, 0.1]) b.add(turn([[0.86, 0], [0.92, 0.004], [0.92, 0.04], [0.86, 0.044]], 56), S.darkSteel, m.clone().multiply(T(0, y, 0)));
  b.add(block(xf - 0.6, Y, FAN.z0 + 0.1, xf + 0.6, Y + 0.44, FAN.z1 - 0.3, 0.03), S.stone);
  for (const r of [0.3, 0.5, 0.7, 0.86]) b.add(new THREE.TorusGeometry(r, 0.0055, 6, 56), S.satin, T(xf, yf, guard));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.add(rod([0.12 * Math.sin(a), 0.12 * Math.cos(a), 0], [0.97 * Math.sin(a), 0.97 * Math.cos(a), 0], 0.0065, 8), S.satin, T(xf, yf, guard)); }
  b.add(new THREE.SphereGeometry(0.13, 24, 12).scale(1, 1, 0.5), S.satin, T(xf, yf, guard));
  // green process pipes with a hand valve along the west wall
  const xw = P.xMin + 0.12;
  for (const [y, r] of [[0.5, 0.05], [0.72, 0.05], [0.94, 0.035]] as const) b.add(pipe([[xw, Y + y, FAN.z1 + 0.05], [xw, Y + y, 41.6 - y * 0.35], [xw, Q.ceilingY, 41.6 - y * 0.35]], r, 0.18, 16), { c: [0.1, 0.2, 0.15], r: 0.35, m: 0 });
  for (const z of [37.4, 38.6, 40.0]) for (const y of [0.5, 0.72]) b.add(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 20).rotateX(Math.PI / 2), S.darkSteel, T(xw, Y + y, z));
  const v = T(xw + 0.2, Y + 0.72, 38.0, Math.PI / 2);
  b.add(rod([0, 0, -0.2], [0, 0, 0], 0.014), S.satin, v);
  b.add(new THREE.TorusGeometry(0.15, 0.013, 10, 40), S.enamelRed, v);
  for (let i = 0; i < 3; i++) b.add(rod([-0.15, 0, 0], [0.15, 0, 0], 0.008).rotateZ((i * Math.PI) / 3), S.enamelRed, v);
}
function rotorParts(b: Bag): void {
  b.add(turn([[0, -0.12], [0.19, -0.12], [0.2, 0.05], [0.13, 0.14], [0, 0.17]], 32).rotateZ(-Math.PI / 2), S.satin);
  for (let i = 0; i < 9; i++) {
    const blade: P2[] = [[-0.075, 0.16], [0.075, 0.16], [0.15, 0.7], [0.09, 0.78], [-0.09, 0.78], [-0.13, 0.7]];
    const s: Surf = tint(S.satin, 0.8);
    b.add(plate(blade, 0.014, 0.004).rotateY(0.75).rotateY(Math.PI / 2), s, T(0, 0, 0, 0, (i / 9) * Math.PI * 2));
  }
}
