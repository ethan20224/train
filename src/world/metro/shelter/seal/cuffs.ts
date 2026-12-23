import * as THREE from 'three';
import { OCULUS, SEAL } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { Bag, T, block, plate } from '../bag';
import { F, bolts, panel, stripes } from './finish';

/**
 * The armoured cuff round one band of flight F4 where the iris cuts it: a U of heavy plate that slides south out of the deck past both sides of the
 * trusses, drops along their slope and seats; its floor closes under the trusses, two flaps fold down over the steps, two doors close its open end.
 * Modelled for the east band, seated, in world x and z from the oculus axis; the west one is its mirror image.
 */
const K = SEAL.cuff, [X0, X1] = K.x, [Z0, Z1] = K.z, [Y0, Y1] = K.y, W = K.wall, { cx: CX, cz: CZ } = OCULUS;
/** Where the trusses (and the ground they cover) begin in the plane of the floor. */
const BACK = 3.12, FRONT = 0.34;
const R = 9.93;
const mid = (X0 + X1) / 2;

/** Vertical wall along z on x = x0..x1; outside the rim of the hole its foot stays above the sky. */
function side(b: Bag, x0: number, x1: number, out: 1 | -1): void {
  const zr = Math.min(Z1, Math.sqrt(Math.max(0, R * R - x1 * x1))), high = -31.94;
  const pts: P2[] = [[Z0, Y0], [zr, Y0], [zr, high], [Z1, high], [Z1, Y1], [Z0, Y1]];
  const poly = zr >= Z1 - 1e-6 ? [[Z0, Y0], [Z1, Y0], [Z1, Y1], [Z0, Y1]] as P2[] : pts;
  // outline is (z, y); extruded along x
  b.add(plate(poly.map(([z, y]): P2 => [-z, y]), x1 - x0, 0.02), F.body, T(x0, 0, 0, Math.PI / 2));
  const M = out > 0 ? T(x1, 0, 0, Math.PI / 2) : T(x0, 0, 0, -Math.PI / 2), u = (z: number): number => (out > 0 ? -z : z);
  const span = zr - Z0 - 0.2, n = 4;
  for (let i = 0; i < n; i++) { const a = Z0 + 0.1 + (span * i) / n, c = Z0 + 0.1 + (span * (i + 1)) / n - 0.06, [p, q] = [u(a), u(c)].sort((s, t) => s - t) as [number, number]; panel(b, p, Y0 + 0.1, q, Y1 - 0.24, M, 0.03, 0.1); bolts(b, [p + 0.05, q - 0.05].flatMap((x): Array<readonly [number, number]> => [0.18, 0.62, 1.06, 1.5].map((y) => [x, Y0 + y] as const)), M.clone().multiply(T(0, 0, 0.06)), 0.022); }
  const [p, q] = [u(Z0), u(zr)].sort((s, t) => s - t) as [number, number];
  stripes(b, p + 0.03, Y1 - 0.2, q - p - 0.06, 0.15, M, 0.006, 0.4);
}

export interface Cuffs { group: THREE.Group; pose(t: number): void }
export function cuffs(mat: THREE.Material): Cuffs {
  const group = new THREE.Group(); group.name = 'sealCuffs';
  const fixed = new Bag(), skirt = new Bag(), low = Y0 - K.skirt;
  side(fixed, X0, X0 + W, -1); side(fixed, X1 - W, X1, 1);
  // skirt: a second box inside the first, let down once it stands over the petals; its floor lies under the trusses, with a tongue between the two units
  const zf = (x: number): number => Math.min(Z1, Math.sqrt(R * R - x * x)) - 0.02, IX0 = X0 + W, IX1 = X1 - W;
  for (const x of [IX0, IX1 - 0.06]) skirt.add(block(x, low, Z0 + 0.04, x + 0.06, Y0 + 0.14, zf(X1) - 0.05, 0.01), F.rib);
  for (const x of [IX0 - 0.012, IX1 - 0.018]) skirt.add(block(x, low - 0.02, Z0 + 0.03, x + 0.03, low + 0.09, zf(X1) - 0.04, 0.01), F.lip);
  const arc = Array.from({ length: 9 }, (_, i): P2 => { const x = IX1 - ((IX1 - IX0) * i) / 8; return [x, -zf(x)]; });
  const floor: P2[] = [[IX0, -FRONT], [4.2, -FRONT], [4.2, -BACK], [mid - 0.2, -BACK], [mid - 0.2, -FRONT], [mid + 0.2, -FRONT], [mid + 0.2, -BACK], [7.8, -BACK], [7.8, -FRONT], [IX1, -FRONT], ...arc];
  skirt.add(plate(floor, 0.12, 0.012).rotateX(-Math.PI / 2), F.armour, T(0, low + 0.02, 0));
  for (let i = 0; i < 5; i++) skirt.add(block(IX0 + 0.2 + i * 0.86, low - 0.06, BACK + 0.14, IX0 + 0.34 + i * 0.86, low + 0.04, zf(IX0 + 0.34 + i * 0.86) - 0.06, 0.012), F.rib);
  skirt.add(block(IX0 + 0.02, low - 0.09, BACK - 0.02, IX1 - 0.02, low + 0.03, BACK + 0.15, 0.02), F.lip);
  // two flaps over the steps, hinged on the skirt: fingers stand between the balustrades
  const flap = new Bag(), hw = mid - IX0 - 0.01, z0 = Z0 + 0.12, slotAt = [5 - 0.62, 5 + 0.62].map((x) => x - IX0);
  const teeth: P2[] = [[0.06, z0], [hw, z0], [hw, FRONT + 0.08]];
  for (const s of [...slotAt].reverse()) teeth.push([s + 0.085, FRONT + 0.08], [s + 0.085, z0 + 0.16], [s - 0.085, z0 + 0.16], [s - 0.085, FRONT + 0.08]);
  teeth.push([0.06, FRONT + 0.08]);
  flap.add(plate(teeth.map(([x, z]): P2 => [x, -z]), 0.09, 0.01).rotateX(-Math.PI / 2), F.armour);
  flap.add(block(0.08, -0.06, z0 + 0.03, hw - 0.05, 0.02, z0 + 0.14, 0.014), F.lip);
  // two doors across the open end
  const door = new Bag(), h = Y1 - Y0 - 0.1;
  door.add(block(0, 0, 0, hw, h, 0.12, 0.016), F.body);
  panel(door, 0.07, 0.08, hw - 0.07, h - 0.3, T(0, 0, 0, Math.PI).multiply(T(-hw, 0, 0)), 0.03, 0.1);
  stripes(door, -hw + 0.04, h - 0.25, hw - 0.08, 0.17, T(0, 0, 0, Math.PI), 0.006, 0.4);
  bolts(door, [0.14, hw - 0.14].flatMap((x): Array<readonly [number, number]> => [0.16, 0.6, 1.04].map((y) => [-x, y] as const)), T(0, 0, -0.06, Math.PI), 0.022);
  const geo = { fixed: fixed.geometry(), skirt: skirt.geometry(), flap: flap.geometry(), door: door.geometry() };
  const sides = ([1, -1] as const).map((s) => {
    const g = new THREE.Group(); g.scale.x = s; g.position.set(CX, 0, CZ);
    const mk = (o: THREE.BufferGeometry, name: string): THREE.Mesh => { const m = new THREE.Mesh(o, mat); m.name = name; return m; };
    const body = mk(geo.fixed, 'sealCuff'), under = new THREE.Group(), box = mk(geo.skirt, 'sealCuffSkirt'), flaps = [mk(geo.flap, 'sealCuffFlap'), mk(geo.flap, 'sealCuffFlap')], doors = [mk(geo.door, 'sealCuffDoor'), mk(geo.door, 'sealCuffDoor')];
    flaps[0]!.position.set(IX0, low + 0.04, 0); flaps[1]!.position.set(IX1, low + 0.04, 0); flaps[1]!.scale.x = -1;
    doors[0]!.position.set(X0 + W, Y0 + 0.04, Z0 + 0.03); doors[1]!.position.set(X1 - W, Y0 + 0.04, Z0 + 0.03); doors[1]!.scale.x = -1;
    under.add(box, ...flaps); g.add(body, under, ...doors); group.add(g);
    return { g, under, flaps, doors };
  });
  return {
    group,
    pose(t) {
      const e = (a: number, b: number): number => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
      // out of the deck on the level, then the last stretch down along the slope of the flight
      const left = K.slide * (1 - e(0, 0.62)), lift = Math.min(K.drop, left * Math.tan(Math.PI / 6));
      for (const { g, under, flaps, doors } of sides) {
        under.position.y = K.skirt * (1 - e(0.6, 0.84));
        g.position.set(CX, lift, CZ + left);
        const f = (1 - e(0.72, 0.97)) * (Math.PI / 2 - 0.05), d = (1 - e(0.66, 1)) * (Math.PI / 2 - 0.03);
        flaps[0]!.rotation.z = f; flaps[1]!.rotation.z = -f;
        doors[0]!.rotation.y = -d; doors[1]!.rotation.y = d;
      }
    },
  };
}
