import * as THREE from 'three';
import { TOWER as W } from '../../../../layoutMetro';
import { rng } from '../../../concourse/geo';
import { PAT, S, rod, turn, type Surf } from '../bag';
import { G } from '../lodge/finish';
import { signboard, type Lodge } from '../lodge/kit';
import { oakBunk } from '../lodge/props';
import { text, wear } from '../print';
import { packPiece, type PackedPiece } from '../rooms';
import { RUG_RED, crayon, type Draw, type Kit } from '../rooms/kit';
import { bunk, folded, mug, plant, wool } from '../rooms/props';
import * as core from './core';
import { FIN, HOME_STYLE, makeKit } from './finish';
import { garden } from './garden';
import { FLOOR_NAMES } from './lift';
import { WASHING, bar, bayWall, nearDoor, nearThings, planterBox, rail, railFar, slab, type Shell } from './modules';
import { CAPACITY, CX, CZ, DOOR, FLOORS, HOME, bayDir, bayKind, bayTurn, bridgeBay, floorY, homeNo } from './plan';
import { stairs } from './ways';

/**
 * Everything of the tower as plain arrays, for the worker. Pieces named `m.*` are modules in their own frame, repeated by the runtime (index.ts);
 * the rest stand where they are.
 */
const SURNAMES = 'Lindqvist Osei Marsh Hale Berg Fan Otto Alder Reed Lind Novak Petrov Amari Costa Dahl Eriksen Farouk Grieg Haas Ito Jansen Kaya Laurent Moreau Nakata Okafor Pires Quist Rossi Sato Tanaka Ueda Varga Weiss Yilmaz Zeman Abebe Bauer Cohen Duarte Ekman Flynn Garcia Holm Ivers Joshi Khan Lopez Mensah Nagy Oduya Park Rahal Silva Tahan Usman Vidal Walsh Xu Young Ziegler Arden Boyd Chau Dorsey Engel Falk Ghali Hurst Iqbal Juhl Kerr Leduc Mbeki Noor Olsen Pinto Ridley Szabo Tran Ulrich Vega Winter'.split(' ');
export const familyOf = (k: number, n: number): string => SURNAMES[(k * 29 + n * 7) % SURNAMES.length]!;
const inBay = (k: Kit, floor: number, b: number, fn: () => void): void => { const [x, z] = bayDir(b); k.at(CX + x * W.wall, floorY(floor), CZ + z * W.wall, bayTurn(b), fn); };

const board = (line: string, sub = ''): Draw => (HOME_STYLE ? signboard(line, sub) : (g, w, h) => { g.fillStyle = '#ddd2b2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1b2a38'; g.lineWidth = h * 0.05; g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88); text(g, line.toUpperCase(), w / 2, h * (sub ? 0.42 : 0.53), h * (sub ? 0.42 : 0.54), '#1b2a38', { spacing: 0.12, max: w * 0.88 }); if (sub) text(g, sub, w / 2, h * 0.78, h * 0.17, '#8f2a1c', { max: w * 0.88 }); wear(g, w, h, 0.4, 5 + line.length); });
/** Number and name by every door, floor numbers that can be read from across the shaft, boards over the shared rooms. */
function signs(k: Kit): void {
  for (const f of FLOORS) {
    for (let b = 0; b < W.bays; b++) {
      const n = homeNo(b), kind = bayKind(f, b);
      if (n) inBay(k, f, b, () => { const no = `${f}${String(n).padStart(2, '0')}`;
        k.print(0.24, 0.1, 230, (g, w, h) => { g.fillStyle = HOME_STYLE ? '#b98f45' : '#1b2a38'; g.fillRect(0, 0, w, h); text(g, no, w / 2, h * 0.55, h * 0.8, HOME_STYLE ? '#23180a' : '#ddd2b2', { spacing: 0.06, max: w * 0.86 }); }, DOOR.x + DOOR.w / 2 + 0.31, 1.78, 0.012, 0, 0, 0, undefined, { r: 0.35 });
        k.print(0.32, 0.06, 230, (g, w, h) => { g.fillStyle = '#e8dcb9'; g.fillRect(0, 0, w, h); text(g, familyOf(f, n), w / 2, h * 0.54, h * 0.76, '#2a251c', { spacing: 0.03, max: w * 0.9, weight: 600 }); }, DOOR.x + DOOR.w / 2 + 0.31, 1.66, 0.012, 0, 0, 0, undefined, { r: 0.7 }); });
      if (kind === 'commons') inBay(k, f, b, () => k.print(2.5, 0.3, 200, board(['Kitchen', 'Library', 'Kitchen', 'Music Room', 'Kitchen', 'Sewing Room', 'Kitchen', 'Playroom', 'Kitchen'][f - 1] ?? 'Kitchen', `FLOOR ${f}`), 0, 2.725, 0.047, 0, 0, 0, undefined, { r: 0.45 }));
      if (kind === 'wash') inBay(k, f, b, () => k.print(2.5, 0.3, 200, board('Wash House', 'HOT WATER FROM THE SPRING'), 0, 2.725, 0.047, 0, 0, 0, 'wash', { r: 0.45 }));
      if (kind === 'stairs') inBay(k, f, b, () => k.print(1.6, 0.3, 200, board('Stairs', 'ALL FLOORS'), 0, 2.65, 0.047, 0, 0, 0, 'stairs', { r: 0.45 }));
    }
    // enamel floor plates hung on the railings, readable from anywhere in the shaft, and a street name on the wall behind each
    for (const q of [3, 10, 17, 24]) { const b = q === bridgeBay(f) ? q + 1 : q; inBay(k, f, b, () => { const z = W.wall - W.rail; k.at(0, 0.58, z + 0.045, 0, () => { k.turn([[0.43, 0], [0.44, 0.012], [0.41, 0.022], [0, 0.026]], HOME_STYLE ? G.brass : S.greyPaint, 0, 0, 0, 30, Math.PI / 2); k.print(0.8, 0.8, 190, (g, w, h) => { g.fillStyle = HOME_STYLE ? '#23392b' : '#1b2a38'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.49, 0, 7); g.fill(); g.strokeStyle = HOME_STYLE ? '#ecd9a6' : '#ddd2b2'; g.lineWidth = w * 0.025; g.beginPath(); g.arc(w / 2, h / 2, w * 0.43, 0, 7); g.stroke(); text(g, String(f), w / 2, h * 0.53, h * (f > 9 ? 0.54 : 0.66), HOME_STYLE ? '#f0ddaa' : '#ddd2b2', { spacing: 0, max: w * 0.72 }); if (!HOME_STYLE) wear(g, w, h, 0.25, f * 7); }, 0, 0, 0.029, 0, 0, 0, `floor${f}`, { r: 0.3 }); k.at(0, 0, -0.09, Math.PI, () => k.print(0.8, 0.8, 190, () => undefined, 0, 0, 0, 0, 0, 0, `floor${f}`, { r: 0.3 })); }); }); }
    inBay(k, f, W.stairBay - 1, () => k.print(1.25, 0.2, 220, board(HOME_STYLE ? `${FLOOR_NAMES[f]} Row` : `Deck ${f}`, ''), DOOR.x + 1.55, 2.62, 0.014, 0, 0, 0, `row${f}`, { r: 0.6 })); inBay(k, f, (bridgeBay(f) + 1) % W.bays, () => { if (homeNo((bridgeBay(f) + 1) % W.bays)) k.print(1.25, 0.2, 220, () => undefined, 0.72, 2.7, 0.014, 0, 0, 0, `row${f}`, { r: 0.6 }); });
  }
  inBay(k, 0, W.stairBay, () => k.print(1.6, 0.3, 200, () => undefined, 0, 2.65, 0.047, 0, 0, 0, 'stairs', { r: 0.45 }));
  for (const [b, s, sub] of [[0, 'School', 'MORNINGS'], [4, 'The Garden Library', 'BRING IT BACK'], [11, 'Canteen Below', 'SEVEN   ONE   SIX'], [14, 'Assembly', 'SUNDAYS'], [18, 'Clinic', 'RING ONCE'], [22, 'Workshop', 'BRING THE BROKEN PART'], [25, 'Music', 'ALL VOICES. SOME NOTES.']] as const) inBay(k, 0, b, () => { k.add(bar(-0.9, 2.62, 0, 0.9, 2.93, 0.04), HOME_STYLE ? G.green : S.greyPaint); k.print(1.74, 0.27, 200, board(s, sub), 0, 2.775, 0.042, 0, 0, 0, undefined, { r: 0.45 }); });
  // on the top ring, beside the way in: what this place is
  inBay(k, W.floors, 0, () => { k.print(1.9, 0.32, 260, board(HOME_STYLE ? 'Aspen Row' : 'Deck 10', 'TOP RING   TAKE THE BRIDGE TO THE LIFT'), 0, 2.98, 0.012, 0, 0, 0, undefined, { r: 0.6 }); });
  inBay(k, W.floors, 1, () => k.print(0.62, 0.3, 300, board(`${CAPACITY.toLocaleString('en-US')} beds`, '250 HOMES   10 FLOORS'), DOOR.x + 0.0, 2.68, 0.014, 0, 0, 0, undefined, { r: 0.6 }));
}

/** Washing on lines strung across the curve of a few rings. */
function laundry(k: Kit): void {
  const r = rng(63), C: readonly Surf[] = [S.linen, wool(0), S.linen, wool(1), wool(2), S.linen, wool(6), wool(5), wool(7)];
  for (const [f, b, n] of [[9, 9, 5], [8, 17, 5], [7, 1, 4], [6, 21, 5], [5, 4, 5], [4, 10, 5], [3, 5, 4], [2, 13, 5], [9, 23, 4], [6, 5, 4]] as const) {
    const rr = W.edge - 0.02, y = floorY(f) + 1.02, [ax, az] = bayDir(b - 0.5), [bx, bz] = bayDir(b + n - 0.5), A = new THREE.Vector3(CX + ax * rr, y, CZ + az * rr), B = new THREE.Vector3(CX + bx * rr, y, CZ + bz * rr), L = A.distanceTo(B), sag = 0.045 * L, p = (t: number): THREE.Vector3 => A.clone().lerp(B, t).setY(y - 4 * sag * t * (1 - t)), ry = Math.atan2(-(B.z - A.z), B.x - A.x);
    for (let i = 0; i < 12; i++) { const u = p(i / 12), v = p((i + 1) / 12); k.bag.add(rod([u.x, u.y, u.z], [v.x, v.y, v.z], 0.006, 4), S.sacking); }
    for (let s = 0.7 + 0.5 * r(); s < L - 0.6;) { const i = Math.floor(r() * WASHING.length), w = [0.75, 1.4, 0.62, 0.55, 0.35][i]!, q = p((s + w / 2) / L), c = C[Math.floor(r() * C.length)]!; k.at(q.x, q.y - 0.01, q.z, ry + 0.05 * (r() - 0.5), () => k.add(garment(k, i, c), c, 0, 0, 0, 0, 0.08 * (r() - 0.5))); s += w + 0.12 + 0.35 * r() ** 3; }
  }
}
function garment(k: Kit, i: number, s: Surf): THREE.BufferGeometry { let out: THREE.BufferGeometry | null = null; const parts: THREE.BufferGeometry[] = []; WASHING[i]!({ add: (g: THREE.BufferGeometry) => { parts.push(g.index ? g.toNonIndexed() : g); } } as never, s); out = parts[0]!; for (const g of parts.slice(1)) k.add(g, s); return out; }

/** A family's room, seen from its open door: four bunks, a rug, a table under the lamp. */
function room(k: Kit): void {
  const h = HOME.half, z0 = HOME.z0, z1 = HOME.z1, H = HOME.h, wall = HOME_STYLE ? G.plaster : S.glossCream, low = HOME_STYLE ? G.oakPanel : S.glossGreen, d = HOME_STYLE ? 1.2 : 1.1;
  const face = (a: readonly [number, number], b: readonly [number, number]): void => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (const [y0, y1, s] of [[0, d, low], [d, H, wall]] as const) { const g = new THREE.PlaneGeometry(l, y1 - y0).translate(l / 2, (y0 + y1) / 2, 0), uv = g.getAttribute('uv'), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i)); k.add(g, s, a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), 0, 0, 'keep'); } };
  face([-h, z0], [-h, z1]); face([-h, z1], [h, z1]); face([h, z1], [h, z0]);
  k.face([-h, 0.003, z0 + 0.24], [h, 0.003, z0 + 0.24], [h, 0.003, z1], [-h, 0.003, z1], HOME_STYLE ? G.floorV : S.lino); k.face([-h, H, z1], [h, H, z1], [h, H, z0], [-h, H, z0], HOME_STYLE ? G.ceiling : S.concrete);
  // back of the front wall, round door and window
  for (const [a, b, c, e] of [[-h, DOOR.x - DOOR.w / 2, 0, H], [DOOR.x + DOOR.w / 2, 0.08, 0, H], [1.36, h, 0, H], [0.08, 1.36, 0, 0.9], [0.08, 1.36, 2.32, H], [DOOR.x - DOOR.w / 2, DOOR.x + DOOR.w / 2, DOOR.transom, H]] as const) k.face([b, c, z0], [a, c, z0], [a, e, z0], [b, e, z0], wall);
  const names = ['ADA', 'JO', 'PIM', 'FOX', 'NAN', 'TOMAS', 'ILSE', 'GRANDPA'], bed = (x: number, z: number, ry: number, i: number): void => k.at(x, 0, z, ry, () => (HOME_STYLE ? oakBunk(k as Lodge, 2.02, 0.87, 3 + i * 5, names[i]!, [0.18, i % 2 ? 0.5 : 0.22]) : bunk(k, 2.02, 0.87, { seed: 3 + i * 5, closed: [0.2, i % 2 ? 0.55 : 0.2], cloth: wool(i * 2 + 1) }, names[i]!)));
  bed(-h, z0 - 1.05, Math.PI / 2, 0); bed(-h, z0 - 1.05 - 2.03, Math.PI / 2, 1); bed(h, z0 - 0.5 - 2.03, -Math.PI / 2, 2); bed(h, z0 - 0.5 - 4.06, -Math.PI / 2, 3);
  k.flat(1.05, 2.6, 130, RUG_RED, 0, 0.008, z0 - 2.5, 0, 'rug');
  // far end: a chest with the family's things, their pictures over it
  k.at(0, 0, z1 + 0.02, 0, () => { k.box(-0.6, 0.02, 0, 0.6, 0.74, 0.42, HOME_STYLE ? G.oak : S.timber, 0.012); for (const y of [0.18, 0.42, 0.64]) { k.box(-0.56, y - 0.09, 0.42, 0.56, y + 0.09, 0.432, HOME_STYLE ? G.oakS : S.timber, 0.006); for (const x of [-0.3, 0.3]) k.turn([[0.014, 0], [0.018, 0.018], [0, 0.024]], FIN.metal, x, y, 0.432, 10, Math.PI / 2); } plant(k, -0.42, 0.74, 0.2, 0.42, 0); mug(k, 0.1, 0.74, 0.28, [0.45, 0.1, 0.06], 1); folded(k, 0.38, 0.74, 0.22, 0.34, 0.26, 3, wool(3)); for (let i = 0; i < 4; i++) k.print(0.36, 0.27, 260, crayon(i * 2), -0.62 + i * 0.41, 1.62 + 0.1 * Math.sin(i * 4), 0.008, 0, 0, 0.05 * Math.sin(i * 5)); });
  // the lamp the shader shines from (plan: 2.35 behind the wall)
  const y = 2.22, z = -2.35; k.rod([0, y + 0.16, z], [0, H, z], 0.005, S.rubber, 5); if (HOME_STYLE) { k.add(turn([[0.21, -0.08], [0.18, 0.11]], 36), { c: [0.96, 0.7, 0.42], r: 0.85, m: 0, e: 1.5, p: PAT.lit }, 0, y + 0.08, z); for (const [r, v] of [[0.21, 0], [0.18, 0.19]] as const) k.add(new THREE.TorusGeometry(r, 0.004, 5, 36).rotateX(Math.PI / 2), G.brass, 0, y + v, z); } else k.turn([[0.2, 0], [0.19, 0.012], [0.06, 0.09], [0.03, 0.16]], S.enamelGreen, 0, y, z, 26); k.add(new THREE.SphereGeometry(0.04, 12, 8), { c: [1, 0.72, 0.42], r: 0.4, m: 0, e: 9 }, 0, y + 0.05, z);
}

const SHELLS: readonly Shell[] = ['shut', 'ajar', 'openFar', 'openNear', 'commons', 'arrival', 'stairs', 'arcade', 'siding'];
type Build = readonly [number, (k: Kit) => void];
const BUILD: Readonly<Record<string, Build>> = {
  ...Object.fromEntries(SHELLS.map((s): [string, Build] => [`m.${s}`, [128, (k) => bayWall(k, s)]])),
  'm.slab': [128, slab], 'm.rail': [128, rail], 'm.railFar': [128, railFar], 'm.box0': [128, (k) => planterBox(k, 0)], 'm.box1': [128, (k) => planterBox(k, 1)], 'm.boxNear0': [128, (k) => planterBox(k, 0, true)], 'm.boxNear1': [128, (k) => planterBox(k, 1, true)], 'm.gore': [128, core.gore],
  'm.stage': [128, core.stage], 'm.frame': [128, core.tubeFrame], 'm.glass': [128, core.tubeGlass], 'm.gate': [128, core.door], 'm.leaf': [128, core.leafFrame], 'm.leafGlass': [128, core.leafGlass], 'm.cabin': [512, core.cabin], 'm.cabinGlass': [128, core.cabinGlass],
  'm.nearDoor': [256, nearDoor], ...Object.fromEntries([0, 1, 2, 3].map((i): [string, Build] => [`m.near${i}`, [128, (k) => nearThings(k, i)]])), 'm.room': [1024, room],
  sun: [128, (k) => k.at(CX, W.gardenY, CZ, 0, () => core.sun(k))], garden: [128, (k) => k.at(CX, W.gardenY, CZ, 0, () => garden(k))], stairs: [512, stairs], signs: [2048, signs], laundry: [128, laundry],
};
/** In the order they go up: what is seen first from the balcony first. */
export const TOWER_PIECES: readonly string[] = Object.keys(BUILD);
export function buildTowerPiece(id: string): PackedPiece {
  const [size, fn] = BUILD[id]!, k = makeKit(id, size, 700 + TOWER_PIECES.indexOf(id)); k.prime(); fn(k); k.finish(); k.lamps.length = 0;
  return packPiece(k, id.startsWith('m.') ? 1e9 : 4000);
}
