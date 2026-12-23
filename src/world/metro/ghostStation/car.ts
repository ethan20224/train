import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { sweep, v3, type Frame, type P2 } from '../../concourse/geo';
import { PropBag, SURF, T, block, pipe, rod, slab, soft, tint, turn, type Surf } from './bag';
import { carLamps } from './lamps';
import { CAR_IN } from './plan';
import type { PrintBag } from './printBag';

/**
 * The wooden car of 1910, parked for good and fitted out as the shelter's first-aid post. Built in its own frame: x across from the
 * centre line, y above the floor, z from the south end. Matchboard sides, clerestory roof, longitudinal rattan seat; the east side
 * faces the platform. Outer skin and lining are separate meshes: the lining is lit by the car's own three lamps.
 */
const L = G.car.zMax - G.car.zMin, HX = (G.car.xMax - G.car.xMin) / 2, IN = HX - 0.13;
const CAR = T((G.car.xMin + G.car.xMax) / 2, G.y, G.car.zMin);
const RAIL_Y = G.bedY + 0.21 - G.y;
const DOORS = G.car.doorZ.map((z) => z - G.car.zMin), DH = G.car.doorHalf;
const WIN = { z0: 2.2, n: 10, pitch: 1.06, w: 0.8, y0: 0.94, y1: 1.88 } as const;
const winZ = (i: number): number => WIN.z0 + (i + 0.5) * WIN.pitch;
const EAVES = 2.36;

/** Vertical matchboarding on a plane: boards of ~75 mm with a V-joint, `out` the visible side. */
function boards(b: PropBag, a: THREE.Vector3, c: THREE.Vector3, y0: number, y1: number, out: THREE.Vector3, surf: Surf): void {
  const len = a.distanceTo(c), n = Math.max(1, Math.round(len / 0.076)), w = len / n, dir = c.clone().sub(a).normalize();
  const P: P2[] = [[0, -0.007], [0.006, 0], [w - 0.006, 0], [w, -0.007]];
  const q0 = a.clone().addScaledVector(out, -0.012), q1 = c.clone().addScaledVector(out, -0.02);
  b.add(slab(Math.min(q0.x, q1.x), y0, Math.min(q0.z, q1.z), Math.max(q0.x, q1.x), y1, Math.max(q0.z, q1.z)), tint(surf, 0.4)); // backing
  for (let i = 0; i < n; i++) {
    const o = a.clone().addScaledVector(dir, i * w), fr: Frame[] = [y0, y1].map((y) => ({ o: o.clone().setY(y), a: dir, b: out }));
    const g = sweep([...P].reverse(), fr, { smooth: 0 });
    b.add(g, tint(surf, 0.86 + 0.28 * Math.abs(Math.sin(i * 7.3 + y0 * 3 + a.x))));
  }
}
/** Openings along a side, for one level. */
const spans = (cuts: ReadonlyArray<readonly [number, number]>): Array<[number, number]> => {
  let at = 0; const out: Array<[number, number]> = [];
  for (const [a, b] of cuts) { if (a > at) out.push([at, a]); at = b; }
  if (at < L) out.push([at, L]);
  return out;
};
const DOOR_CUTS = DOORS.map((z) => [z - DH, z + DH] as const);

/** Roof outline from eave to eave (x, y). */
const ROOF: P2[] = [[-HX - 0.04, EAVES - 0.02], [-HX - 0.05, EAVES + 0.03], [-1.18, EAVES + 0.16], [-0.95, EAVES + 0.27], [-0.76, EAVES + 0.33], [-0.74, EAVES + 0.35], [-0.74, EAVES + 0.58], [-0.8, EAVES + 0.6], [-0.79, EAVES + 0.64], [-0.55, EAVES + 0.72], [-0.28, EAVES + 0.765], [0, EAVES + 0.78]];
const ROOF_FULL: P2[] = [...ROOF, ...ROOF.slice(0, -1).reverse().map(([x, y]): P2 => [-x, y])];

export interface CarParts { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry; glass: THREE.BufferGeometry }

export function buildCar(prints: PrintBag, innerPrints: PrintBag): CarParts {
  const o = new PropBag(), i = new PropBag();
  const side = v3();
  // ---- sides -----------------------------------------------------------------------------------
  for (const s of [-1, 1] as const) {
    const X = s * HX, N = s * IN;
    const cuts = DOOR_CUTS;
    for (const [z0, z1] of spans(cuts)) {
      boards(o, v3(X, 0, z0), v3(X, 0, z1), -0.24, 0.84, side.clone().set(s, 0, 0), SURF.carRed);
      o.add(block(s > 0 ? X - 0.05 : X - 0.025, 0.84, z0, s > 0 ? X + 0.025 : X + 0.05, 0.9, z1, 0.008), SURF.varnish);
      o.add(slab(Math.min(X, X - s * 0.03), 1.93, z0, Math.max(X, X - s * 0.03), EAVES, z1), SURF.carCream);
      o.add(block(s > 0 ? X - 0.02 : X - 0.03, 1.9, z0, s > 0 ? X + 0.03 : X + 0.02, 1.945, z1, 0.006), SURF.varnish);
      boards(i, v3(N, 0, z0), v3(N, 0, z1), 0.1, 0.84, side.clone().set(-s, 0, 0), SURF.varnish);
      i.add(block(s > 0 ? N - 0.03 : N - 0.04, 0.84, z0, s > 0 ? N + 0.04 : N + 0.03, 0.89, z1, 0.008), SURF.varnish);
      i.add(slab(Math.min(N, N + s * 0.02), 1.9, z0, Math.max(N, N + s * 0.02), EAVES, z1), SURF.ceiling);
      i.add(block(s > 0 ? N - 0.022 : N - 0.02, 1.88, z0, s > 0 ? N + 0.02 : N + 0.022, 1.92, z1, 0.005), SURF.varnish);
    }
    // gold line and the sill below the boards
    o.add(slab(X + (s > 0 ? 0 : -0.012), -0.28, 0, X + (s > 0 ? 0.012 : 0), -0.23, L), SURF.iron);
    // posts between windows, and the blind wall between the last window and the door
    const mids = [0, ...DOOR_CUTS[0]!, WIN.z0, ...Array.from({ length: WIN.n - 1 }, (_, k) => WIN.z0 + (k + 1) * WIN.pitch), WIN.z0 + WIN.n * WIN.pitch, ...DOOR_CUTS[1]!, L];
    void mids;
    const jamb = (z0: number, z1: number): void => {
      o.add(block(Math.min(X, X - s * 0.065), 0.88, z0, Math.max(X, X - s * 0.065), 1.94, z1, 0.008), SURF.carRed);
      i.add(block(Math.min(N, N + s * 0.065), 0.86, z0, Math.max(N, N + s * 0.065), 1.92, z1, 0.008), SURF.varnish);
    };
    jamb(0, DOORS[0]! - DH); jamb(DOORS[0]! + DH, WIN.z0 + 0.13); jamb(WIN.z0 + WIN.n * WIN.pitch - 0.13, DOORS[1]! - DH); jamb(DOORS[1]! + DH, L);
    for (let k = 1; k < WIN.n; k++) jamb(WIN.z0 + k * WIN.pitch - 0.13, WIN.z0 + k * WIN.pitch + 0.13);
    // sashes: moulded frames with a meeting rail; a few blinds were left half down
    for (let k = 0; k < WIN.n; k++) {
      const z = winZ(k), h = WIN.w / 2, ym = 1.42;
      const bar = (y0: number, y1: number, z0: number, z1: number): void => { o.add(slab(Math.min(X - s * 0.05, X - s * 0.085), y0, z0, Math.max(X - s * 0.05, X - s * 0.085), y1, z1), SURF.varnish); };
      bar(0.9, 0.95, z - h, z + h); bar(1.86, 1.93, z - h, z + h); bar(ym - 0.018, ym + 0.018, z - h, z + h); bar(0.9, 1.93, z - h, z - h + 0.035); bar(0.9, 1.93, z + h - 0.035, z + h);
      if ((k * 5 + (s > 0 ? 1 : 3)) % 4 === 0) { i.add(slab(N + s * 0.02, 1.36 + 0.07 * (k % 3), z - h + 0.01, N + s * 0.028, 1.9, z + h - 0.01), SURF.canvas); i.add(rod(0.009, WIN.w - 0.02, 6), SURF.woodRaw, T(N + s * 0.024, 1.36 + 0.07 * (k % 3), z, 0, Math.PI / 2)); }
    }
    // doorways: jambs, step plate; the platform doors stand slid back, the far side is shut
    DOORS.forEach((z, d) => {
      for (const e of [-1, 1]) o.add(block(Math.min(X + s * 0.01, X - s * 0.13), -0.02, z + e * DH - 0.03, Math.max(X + s * 0.01, X - s * 0.13), 1.95, z + e * DH + 0.03, 0.006), SURF.varnish);
      o.add(slab(Math.min(X, X - s * 0.13), 1.93, z - DH, Math.max(X, X - s * 0.13), EAVES, z + DH), SURF.carCream);
      i.add(slab(Math.min(N, N + s * 0.02), 1.9, z - DH, Math.max(N, N + s * 0.02), EAVES, z + DH), SURF.ceiling);
      o.add(slab(X - s * 0.14, -0.05, z - DH, X + s * 0.05, -0.004, z + DH), SURF.woodGrey);
      if (s > 0) {
        // boarding plank over the gap, worn pale
        o.add(block(X - 0.05, 0.002, z - 0.5, X + 0.3, 0.03, z + 0.5, 0.008), SURF.woodRaw);
        const dz = d === 0 ? 1 : -1, y1 = 1.9;
        const leaf = (x0: number, x1: number): void => { i.add(block(x0, 0.02, z + dz * 1.02 - DH, x1, 0.88, z + dz * 1.02 + DH, 0.008), SURF.varnish); i.add(block(x0, 1.7, z + dz * 1.02 - DH, x1, y1, z + dz * 1.02 + DH, 0.008), SURF.varnish); for (const e of [-1, 1]) i.add(block(x0, 0.86, z + dz * 1.02 + e * (DH - 0.06) - 0.06, x1, 1.72, z + dz * 1.02 + e * (DH - 0.06) + 0.06, 0.006), SURF.varnish); };
        leaf(N - 0.05, N - 0.015);
      } else {
        boards(o, v3(X, 0, z - DH), v3(X, 0, z + DH), 0, 0.9, v3(s, 0, 0), SURF.varnish);
        boards(i, v3(N, 0, z - DH), v3(N, 0, z + DH), 0, 0.9, v3(-s, 0, 0), SURF.varnish);
        for (const e of [-1, 1]) { o.add(block(X, 0.88, z + e * 0.5 - 0.1, X + 0.05, 1.93, z + e * 0.5 + 0.1, 0.006), SURF.varnish); i.add(block(N - 0.05, 0.88, z + e * 0.5 - 0.1, N, 1.9, z + e * 0.5 + 0.1, 0.006), SURF.varnish); }
      }
    });
  }
  // ---- ends ------------------------------------------------------------------------------------
  for (const e of [0, 1] as const) {
    const n = e === 0 ? -1 : 1, z = e === 0 ? 0 : L, zi = e === 0 ? 0.14 : L - 0.14, out = v3(0, 0, n), inn = v3(0, 0, -n);
    const at = (x: number, d: number): [number, number] => [x, z + n * d];
    void at;
    const zz = (a: number, c: number): [number, number] => [Math.min(z + n * a, z + n * c), Math.max(z + n * a, z + n * c)];
    const box = (x0: number, y0: number, x1: number, y1: number, a: number, c: number, sf: Surf, r = 0.006): void => { const [z0, z1] = zz(a, c); o.add(block(x0, y0, z0, x1, y1, z1, r), sf); };
    boards(o, v3(-HX, 0, z), v3(-0.36, 0, z), -0.24, 0.9, out, SURF.carRed); boards(o, v3(0.36, 0, z), v3(HX, 0, z), -0.24, 0.9, out, SURF.carRed);
    boards(o, v3(-0.33, 0, z + n * 0.012), v3(0.33, 0, z + n * 0.012), 0, 0.9, out, SURF.varnish);
    boards(i, v3(-IN, 0, zi), v3(IN, 0, zi), 0, 0.9, inn, SURF.varnish);
    for (const [x0, x1] of [[-HX, -1.12], [-0.46, -0.28], [0.28, 0.46], [1.12, HX]] as const) { box(x0, 0.88, x1, 1.94, -0.06, 0.012, SURF.carRed); i.add(block(Math.max(x0, -IN), 0.88, Math.min(zi, zi + n * 0.07), Math.min(x1, IN), 1.94, Math.max(zi, zi + n * 0.07)), SURF.varnish); }
    for (const x of [-0.33, 0.33]) box(x - 0.03, -0.02, x + 0.03, 2.0, -0.02, 0.03, SURF.varnish);
    box(-HX, 0.86, HX, 0.92, -0.04, 0.03, SURF.varnish); box(-HX, 1.92, HX, 1.98, -0.04, 0.03, SURF.varnish);
    // end panel up to the roof line, in cream
    const fan = new THREE.Shape(ROOF_FULL.map(([x, y]) => new THREE.Vector2(x * 0.985, y - 0.015)));
    fan.lineTo(HX, 1.95); fan.lineTo(-HX, 1.95); fan.closePath();
    o.add(new THREE.ExtrudeGeometry(fan, { depth: 0.03, bevelEnabled: false }), SURF.carCream, T(0, 0, e === 0 ? 0 : L - 0.03));
    i.add(new THREE.ExtrudeGeometry(fan, { depth: 0.02, bevelEnabled: false }).scale(0.94, 0.985, 1), SURF.ceiling, T(0, 0, e === 0 ? 0.12 : L - 0.14));
    // headlamp, marker lanterns, buffer beam, coupler
    o.add(turn([[0, 0], [0.1, 0], [0.125, 0.02], [0.13, 0.1], [0.145, 0.12], [0.135, 0.135], [0.118, 0.125]], 28).rotateX((n * Math.PI) / 2), SURF.brass, T(0, 2.62, z + n * 0.02));
    o.add(new THREE.CircleGeometry(0.12, 28).rotateY(e === 0 ? Math.PI : 0), SURF.glassDark, T(0, 2.62, z + n * 0.135));
    for (const s of [-1, 1]) {
      o.add(turn([[0, -0.1], [0.055, -0.1], [0.055, 0.06], [0.07, 0.065], [0.03, 0.11], [0.02, 0.14], [0, 0.145]], 14), SURF.black, T(s * 1.14, 2.12, z + n * 0.09));
      o.add(turn([[0, 0], [0.036, 0], [0.03, 0.018], [0, 0.026]], 14).rotateX((n * Math.PI) / 2), s < 0 ? SURF.lampRed : SURF.crossGreen, T(s * 1.14, 2.1, z + n * 0.143));
      o.add(rod(0.014, 0.9, 8), SURF.brass, T(s * 1.24, 1.3, z + n * 0.06)); // grab rails
    }
    box(-HX - 0.02, -0.34, HX + 0.02, -0.2, -0.02, 0.07, SURF.iron, 0.02);
    box(-0.11, -0.5, 0.11, -0.34, -0.1, 0.34, SURF.iron, 0.03);
    o.add(pipe([[0.42, -0.34, z + n * 0.05], [0.44, -0.6, z + n * 0.16], [0.36, -0.68, z + n * 0.26], [0.3, -0.58, z + n * 0.32]], 0.022, 8), SURF.black);
    for (const s of [-1, 1]) o.add(pipe([[s * 0.55, -0.3, z + n * 0.06], [s * 0.5, -0.52, z + n * 0.14], [s * 0.34, -0.5, z + n * 0.22]], 0.012, 6), SURF.ironRust);
  }
  // ---- roof ------------------------------------------------------------------------------------
  const roofFrames: Frame[] = ([[-0.26, 0.3], [-0.2, 0.68], [-0.1, 0.92], [-0.02, 1], [L + 0.02, 1], [L + 0.1, 0.92], [L + 0.2, 0.68], [L + 0.26, 0.3]] as const).map(([z, k]) => ({ o: v3(0, EAVES * (1 - k), z), a: v3(1, 0, 0).multiplyScalar(0.985 + 0.015 * k), b: v3(0, k, 0) }));
  o.add(sweep(ROOF_FULL.map(([x, y]): P2 => [x, y]).reverse(), roofFrames, { smooth: 40 }), SURF.carRoof);
  i.add(sweep(ROOF_FULL.map(([x, y]): P2 => [x * 0.955, y - 0.035]), [{ o: v3(0, 0, 0.1), a: v3(1, 0, 0), b: v3(0, 1, 0) }, { o: v3(0, 0, L - 0.1), a: v3(1, 0, 0), b: v3(0, 1, 0) }], { smooth: 40 }), SURF.ceiling);
  for (let k = 0; k < 13; k++) for (const s of [-1, 1]) {
    const z = 0.95 + k * 1.09;
    o.add(slab(s * 0.752 - 0.004, EAVES + 0.39, z - 0.38, s * 0.752 + 0.004, EAVES + 0.55, z + 0.38), k % 4 === 2 ? SURF.glassDark : ({ c: [1.35, 0.62, 0.17], rough: 0.3 } as Surf));
    o.add(slab(s * 0.758 - 0.008, EAVES + 0.35, z + 0.4, s * 0.758 + 0.008, EAVES + 0.58, z + 0.69), SURF.carCream);
    i.add(slab(s * 0.698 - 0.004, EAVES + 0.36, z - 0.38, s * 0.698 + 0.004, EAVES + 0.52, z + 0.38), k % 2 ? SURF.lampRed : SURF.crossGreen);
  }
  for (const z of [2.6, 5.1, 9.9, 12.4]) o.add(turn([[0.05, 0], [0.05, 0.08], [0.11, 0.1], [0.1, 0.13], [0, 0.16]], 14), SURF.iron, T(0, EAVES + 0.77, z));
  // ---- underframe ------------------------------------------------------------------------------
  o.add(slab(-HX + 0.06, -0.3, 0.05, HX - 0.06, -0.06, L - 0.05), SURF.iron);
  for (const s of [-1, 1]) {
    o.add(pipe([[s * 1.08, -0.28, 4.4], [s * 1.08, -0.62, 6.1], [s * 1.08, -0.62, 8.9], [s * 1.08, -0.28, 10.6]], 0.016, 6, 24), SURF.iron);
    for (const z of [6.1, 8.9]) o.add(block(s * 1.08 - 0.04, -0.6, z - 0.05, s * 1.08 + 0.04, -0.28, z + 0.05), SURF.iron);
  }
  o.add(block(0.5, -0.72, 6.6, 1.05, -0.32, 8.3, 0.02), SURF.woodDark);
  o.add(rod(0.17, 1.5, 16).rotateX(Math.PI / 2), SURF.iron, T(-0.75, -0.52, 7.4));
  for (const z of [2.7, L - 2.7]) {
    for (const dz of [-0.95, 0.95]) {
      for (const s of [-1, 1]) {
        o.add(turn([[0, -0.05], [0.11, -0.055], [0.13, -0.02], [0.32, -0.015], [0.35, -0.055], [0.41, -0.055], [0.41, 0.05], [0.445, 0.055], [0.445, 0.08], [0, 0.08]], 32).rotateZ(s > 0 ? -Math.PI / 2 : Math.PI / 2), SURF.ironRust, T(s * 0.7425, RAIL_Y + 0.41, z + dz));
        o.add(block(s * 0.98 - 0.09, RAIL_Y + 0.3, z + dz - 0.1, s * 0.98 + 0.09, RAIL_Y + 0.53, z + dz + 0.1, 0.02), SURF.iron);
      }
      o.add(rod(0.06, 1.6, 10).rotateZ(Math.PI / 2), SURF.iron, T(0, RAIL_Y + 0.41, z + dz));
    }
    for (const s of [-1, 1]) {
      o.add(block(s * 0.98 - 0.035, RAIL_Y + 0.5, z - 1.3, s * 0.98 + 0.035, RAIL_Y + 0.62, z + 1.3, 0.015), SURF.iron);
      o.add(pipe([[s * 0.98, RAIL_Y + 0.32, z - 0.85], [s * 0.98, RAIL_Y + 0.2, z - 0.35], [s * 0.98, RAIL_Y + 0.2, z + 0.35], [s * 0.98, RAIL_Y + 0.32, z + 0.85]], 0.03, 6), SURF.iron);
      for (const dz of [-0.16, 0, 0.16]) o.add(rod(0.06, 0.26, 12), SURF.iron, T(s * 0.98, RAIL_Y + 0.36, z + dz));
    }
  }
  // ---- inside ----------------------------------------------------------------------------------
  const FL = 26;
  for (let k = 0; k < FL; k++) { const x = -IN + (k * 2 * IN) / FL; i.add(slab(x + 0.004, -0.03, 0.14, x + (2 * IN) / FL - 0.004, 0.004 + 0.003 * (k % 2), L - 0.14), tint(SURF.woodGrey, k > 9 && k < 17 ? 1.35 : 0.95)); }
  i.add(slab(-IN, -0.05, 0.14, IN, -0.025, L - 0.14), SURF.black);
  // rattan bench along the west side
  const S0 = 2.2, S1 = WIN.z0 + WIN.n * WIN.pitch, seat = CAR_IN.bench;
  for (let k = 0; k < WIN.n; k++) {
    const z0 = S0 + k * WIN.pitch;
    i.add(soft(seat - 0.03, 0.09, WIN.pitch - 0.012, 0.0025, k, [6, 2, 10], 0.45), tint(SURF.rattan, 0.85 + 0.1 * (k % 3)), T(-IN + seat / 2 + 0.01, 0.42, z0 + WIN.pitch / 2));
    i.add(soft(0.07, 0.42, WIN.pitch - 0.012, 0.0025, k + 3, [2, 4, 10], 0.45), tint(SURF.rattan, 0.9), T(-IN + 0.07, 0.68, z0 + WIN.pitch / 2, 0, 0, 0.12));
    if (k % 2 === 0) { i.add(pipe([[-IN + 0.05, 0.72, z0], [-IN + 0.24, 0.72, z0], [-IN + seat, 0.62, z0], [-IN + seat, 0.4, z0]], 0.014, 8), SURF.brass); }
  }
  i.add(slab(-IN, 0.02, S0, -IN + seat - 0.06, 0.38, S1), SURF.woodDark);
  for (const z of [S0, S1]) i.add(block(-IN, 0, z - 0.02, -IN + seat, 0.86, z + 0.02, 0.012), SURF.varnish);
  // hand rails and straps
  for (const s of [-1, 1]) {
    const x = s * 0.62;
    i.add(rod(0.012, L - 3, 8).rotateX(Math.PI / 2), SURF.brass, T(x, 2.02, L / 2));
    const loop = new THREE.TorusGeometry(0.055, 0.009, 6, 16).scale(1, 0.85, 1);
    for (let k = 0; k < 19; k++) {
      const z = 1.9 + k * 0.622, sway = 0.05 * Math.sin(k * 2.4 + s);
      i.stamp([T(x, 2.02, z, 0, sway)], (q) => { q.add(slab(-0.013, -0.24, -0.003, 0.013, 0.014, 0.003), SURF.leather); q.add(loop, SURF.enamel, T(0, -0.29, 0)); });
    }
  }
  // first-aid post along the platform side: two cots, a folding screen, the dressing cabinet, a wash stand
  const cotX = IN - CAR_IN.cot / 2 - 0.01;
  [3.3, 5.6].forEach((z0, k) => {
    const len = 1.9, w = CAR_IN.cot - 0.02;
    for (const e of [0.18, len - 0.18]) for (const s of [-1, 1]) i.add(block(cotX + s * (w / 2 - 0.03) - 0.018, 0.0, z0 + e - 0.018, cotX + s * (w / 2 - 0.03) + 0.018, 0.42, z0 + e + 0.018), SURF.woodRaw);
    for (const s of [-1, 1]) i.add(rod(0.019, len + 0.24, 10).rotateX(Math.PI / 2), SURF.woodRaw, T(cotX + s * (w / 2 - 0.02), 0.44, z0 + len / 2));
    i.add(soft(w - 0.05, 0.035, len, 0.004, k, [6, 1, 14], 0.4), SURF.canvas, T(cotX, 0.44, z0 + len / 2));
    i.add(soft(w - 0.12, 0.1, 0.36, 0.006, k + 8, [8, 3, 6], 0.5), SURF.linen, T(cotX, 0.51, z0 + 0.24));
    i.add(soft(w + 0.01, 0.055, 1.24, 0.007, k + 4, [10, 2, 16], 0.5), k ? SURF.woolRed : SURF.wool, T(cotX, 0.488, z0 + 1.24));
    i.add(soft(w + 0.015, 0.06, 0.2, 0.004, k + 5, [10, 2, 5], 0.5), SURF.linen, T(cotX, 0.492, z0 + 0.7));
  });
  for (let k = 0; k < 3; k++) { // screen
    const z = 7.86 + k * 0.05, a = k % 2 ? -0.42 : 0.42, m = T(IN - 0.12 - k * 0.27, 0, z, Math.PI / 2 * 0 + a);
    i.add(block(-0.15, 0.1, -0.006, 0.15, 1.56, 0.006, 0.003), SURF.linen, m);
    for (const x of [-0.15, 0.15]) i.add(rod(0.011, 1.62, 8), SURF.woodRaw, m.clone().multiply(T(x, 0.81, 0)));
    for (const y of [0.1, 1.56]) i.add(rod(0.009, 0.3, 6).rotateZ(Math.PI / 2), SURF.woodRaw, m.clone().multiply(T(0, y, 0)));
  }
  {
    const x0 = IN - 0.36, x1 = IN - 0.005, z0 = 8.7, z1 = 9.7; // cabinet, open shelves above two doors
    i.add(block(x0, 0.06, z0, x1, 0.8, z1, 0.008), SURF.enamel);
    for (const z of [z0 + 0.25, z1 - 0.25]) { i.add(block(x0 - 0.012, 0.12, z - 0.22, x0 + 0.004, 0.74, z + 0.22, 0.005), SURF.enamel); i.add(rod(0.008, 0.08, 8), SURF.brass, T(x0 - 0.025, 0.5, z + (z < 9.2 ? 0.17 : -0.17))); }
    for (const z of [z0 + 0.012, z1 - 0.012]) i.add(block(x0 + 0.04, 0.8, z - 0.012, x1, 1.62, z + 0.012, 0.003), SURF.enamel);
    for (const y of [0.81, 1.08, 1.35, 1.62]) i.add(block(x0 + 0.04, y - 0.009, z0, x1, y + 0.009, z1, 0.003), SURF.enamel);
    const jar: P2[] = [[0, 0], [0.036, 0], [0.04, 0.01], [0.04, 0.1], [0.03, 0.12], [0.018, 0.125], [0.018, 0.15], [0.024, 0.152], [0.024, 0.172], [0, 0.174]];
    const kinds: Surf[] = [SURF.bottleBrown, SURF.bottleGreen, SURF.china, SURF.enamelBlue, SURF.bottleBrown, SURF.linen];
    for (const [r, y] of [0.819, 1.089, 1.359].entries()) for (let k = 0; k < 9; k++) {
      if ((k * 3 + r) % 7 === 5) continue;
      const h = 0.75 + 0.5 * Math.abs(Math.sin(k * 3.1 + r * 5)), w = 0.75 + 0.35 * Math.abs(Math.cos(k * 1.7 + r));
      i.add(turn(jar, 12).scale(w, h, w), kinds[(k + r * 2) % kinds.length]!, T(x0 + 0.16 + 0.05 * (k % 2), y, z0 + 0.09 + k * 0.103));
    }
  }
  { // wash stand
    const x = IN - 0.24, z = 10.55;
    for (const a of [0.5, 2.6, 4.7]) i.add(pipe([[x + 0.19 * Math.cos(a), 0, z + 0.19 * Math.sin(a)], [x + 0.12 * Math.cos(a), 0.36, z + 0.12 * Math.sin(a)], [x + 0.18 * Math.cos(a), 0.74, z + 0.18 * Math.sin(a)]], 0.009, 6), SURF.black);
    i.add(turn([[0, 0.7], [0.08, 0.7], [0.15, 0.75], [0.2, 0.82], [0.215, 0.825], [0.2, 0.805], [0.14, 0.735], [0, 0.712]], 28), SURF.enamel, T(x, 0, z));
    i.add(turn([[0, 0.2], [0.08, 0.2], [0.1, 0.28], [0.075, 0.4], [0.05, 0.45], [0.065, 0.5], [0.055, 0.5]], 20), SURF.enamel, T(x, 0, z));
    i.add(block(x - 0.15, 0.62, z + 0.23, x + 0.15, 1.02, z + 0.245, 0.004), SURF.linen);
  }
  i.add(turn([[0, 0.42], [0.15, 0.42], [0.155, 0.45], [0.14, 0.47], [0, 0.472]], 20), SURF.woodRaw, T(0.62, 0, 11.35));
  for (const a of [0.8, 2.4, 3.9, 5.5]) i.add(pipe([[0.62 + 0.11 * Math.cos(a), 0.43, 11.35 + 0.11 * Math.sin(a)], [0.62 + 0.15 * Math.cos(a), 0, 11.35 + 0.15 * Math.sin(a)]], 0.013, 6), SURF.woodRaw);
  // a doctor's bag and a folded coat left on the bench
  i.add(soft(0.24, 0.2, 0.4, 0.004, 2, [6, 4, 8], 0.35), SURF.leather, T(-IN + 0.27, 0.57, 6.3)); i.add(pipe([[-IN + 0.27, 0.66, 6.2], [-IN + 0.27, 0.74, 6.25], [-IN + 0.27, 0.74, 6.35], [-IN + 0.27, 0.66, 6.4]], 0.009, 6), SURF.leather);
  i.add(soft(0.36, 0.08, 0.44, 0.008, 6, [10, 2, 10], 0.5), SURF.tweed, T(-IN + 0.26, 0.5, 9.1, 0.2));
  const lampBag = new PropBag();
  carLamps(lampBag);
  // ---- lettering -------------------------------------------------------------------------------
  const E = Math.PI / 2;
  prints.quad('carName', CAR.clone().multiply(T(HX + 0.004, 2.14, L / 2, E)), 3.2);
  prints.quad('carNumber', CAR.clone().multiply(T(HX + 0.004, 2.14, 2.75, E)), 0.34); prints.quad('carNumber', CAR.clone().multiply(T(HX + 0.004, 2.14, L - 2.75, E)), 0.34);
  prints.quad('firstAid', CAR.clone().multiply(T(HX + 0.03, 1.42, DOORS[0]! + DH + 0.24, E)), 0.4);
  prints.quad('carEnd', CAR.clone().multiply(T(0, 2.2, -0.012, Math.PI)), 1.3);
  for (let k = 0; k < WIN.n; k++) innerPrints.quad((['adTea', 'adMask', 'adSoap', 'adQuiet'] as const)[k % 4]!, CAR.clone().multiply(T(-IN + 0.024, 2.12, winZ(k), E, -0.1)), 0.62);
  innerPrints.quad('firstAidRules', CAR.clone().multiply(T(0.75, 1.42, L - 0.215, Math.PI)), 0.42);
  // ---- glass -----------------------------------------------------------------------------------
  const panes: THREE.BufferGeometry[] = [];
  const pane = (w: number, h: number, m: THREE.Matrix4): void => { panes.push(new THREE.PlaneGeometry(w, h).applyMatrix4(m)); };
  for (const s of [-1, 1]) for (let k = 0; k < WIN.n; k++) pane(WIN.w, 1, T(s * (HX - 0.068), 1.41, winZ(k), s * E));
  for (const [z, ry] of [[-0.03, Math.PI], [L + 0.03, 0]] as const) for (const [x, w] of [[-0.79, 0.68], [0, 0.56], [0.79, 0.68]] as const) pane(w, 1, T(x, 1.42, z > 1 ? L - 0.03 : 0.03, ry));
  for (const z of DOORS) pane(0.84, 1, T(-HX + 0.03, 1.41, z, -E));
  const inner = mergeGeometries([i.merge().applyMatrix4(CAR), lampBag.merge()], false)!;
  return { outer: o.merge().applyMatrix4(CAR), inner, glass: mergeGeometries(panes, false)!.applyMatrix4(CAR) };
}
