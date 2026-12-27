import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, block, plate, tint, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, WHITE, bend, dayPanel, gauge, ground, rounded, wall, type Citadel, type Window2 } from '../citadel/kit';
import { G, LAMP } from '../lodge/finish';
import { pendant, sconce, signboard } from '../lodge/kit';
import { thrown } from '../lodge/props';
import { text } from '../print';
import { rug, sheetOfPaper } from '../rooms/kit';
import { cushion } from '../rooms/cloth';
import { basket, boots, bottle, coat, folded, mug, plant as potted, stool, wool } from '../rooms/props';
import { RIB, emblem, letters } from './hall';
import { digit } from './line';
import { button } from './pool';
import { LOCK } from './patterns';
import { DOORS, F, FEET, GLASS, HALLS, LINE, STATION, type DoorId } from './plan';
import { HEAD_Y, LIGHT, NOZZLES, WINDOWS } from './shape';

/** The three white rooms the line ends in: steel and wind, tile and warm water, cedar and clean clothes. Rounded bodies standing free under the vault; each is seen into through its window. */
const A = HALLS.air, B = HALLS.shower, C = HALLS.dress, T = 0.4, R = 0.34, OUT: Surf = { c: [0.72, 0.7, 0.63], r: 0.24, m: 0, p: LOCK.panel };
export const CEDAR: Surf = { c: [0.6, 0.335, 0.165], r: 0.55, m: 0, p: 21 }, CEDARH: Surf = { ...CEDAR, p: 20 };
const ROOMS = [{ r: A, h: 2.7, z0: A.z0 - T, z1: A.z1 + T }, { r: B, h: 3.0, z0: B.z0 - T, z1: B.z1 + T }, { r: C, h: 3.2, z0: GLASS[1]!, z1: C.z1 + T }] as const;
const INNER: readonly Surf[] = [{ c: [0.6, 0.6, 0.57], r: 0.36, m: 0.9, p: LOCK.perforated }, { c: [0.8, 0.77, 0.69], r: 0.22, m: 0, p: LOCK.shower }, CEDAR];

function shells(k: Citadel): void {
  const cap = 0.34;
  ROOMS.forEach(({ r, h, z0, z1 }, i) => {
    const x0 = r.x0 - 0.6, x1 = i === 2 ? r.x1 + T : r.x1 + 0.6, inn = INNER[i]!, H = h + cap, win = Object.values(WINDOWS).filter((w) => w.x0 > r.x0 - 0.1 && w.x1 < r.x1 + 0.1).map((w): Window2 => ({ x0: -w.x1, x1: -w.x0, y0: w.y0, y1: w.y1, r: 0.22 }));
    const west = i === 0 ? 0 : R, east = i === 2 ? R : 0, xe = i === 2 ? x1 : x1 - (i === 1 ? 0 : 0.6) - (i === 1 ? 0.0 : 0), d6: Window2[] = i === 2 ? [{ x0: -(DOORS.d6.at + DOORS.d6.w / 2), x1: -(DOORS.d6.at - DOORS.d6.w / 2), y0: 0, y1: DOORS.d6.h, r: 0.24 }] : [], xw = i === 0 ? r.x0 - 0.55 : x0 + west;
    k.at(0, F, z0, Math.PI, () => wall(k, -(xe - east), -xw, H, i === 2 ? C.z0 - z0 : T, OUT, inn, [...win, ...d6])); k.at(0, F, z1, 0, () => wall(k, xw, xe - east, H, T, OUT, inn));
    // corners that stand free
    if (i > 0) { bend(k, x0 + R, z0 + R, R, Math.PI, Math.PI * 1.5, F, F + H, OUT); bend(k, x0 + R, z1 - R, R, Math.PI, Math.PI / 2, F, F + H, OUT); } if (i === 1) { for (const z of [z0, z1]) k.face([xe, F, z], [xe, F, z], [xe, F + H, z], [xe, F + H, z], OUT); }
    if (i === 2) { bend(k, x1 - R, z0 + R, R, -Math.PI / 2, 0, F, F + H, OUT); bend(k, x1 - R, z1 - R, R, Math.PI / 2, 0, F, F + H, OUT); k.at(x1, F, 0, Math.PI / 2, () => k.face([-(z1 - R), 0, 0], [-(z0 + R), 0, 0], [-(z0 + R), H, 0], [-(z1 - R), H, 0], OUT)); k.at(C.x1, F, 0, -Math.PI / 2, () => k.face([C.z0, 0, 0], [C.z1, 0, 0], [C.z1, h, 0], [C.z0, h, 0], inn, C.z0)); }
    // roof: a slab with an eased edge; sage band at the foot, a steel line under the eaves
    const plan = rounded(xw - (i === 0 ? 0 : west), z0, i === 1 ? xe : i === 2 ? x1 : xe + 0.02, z1, i === 0 ? 0.02 : R, 7); k.add(plate(plan.map(([x, z]): P2 => [x, -z]), 0.12, 0.03).rotateX(-Math.PI / 2), RIB, 0, F + H - 0.02, 0);
    k.at(0, F, z0, Math.PI, () => { for (const [a, b] of cuts(-(xe - east), -xw, d6)) { k.box(a, 0, 0, b, 0.2, 0.025, SAGE_DARK, 0.006); } k.box(-(xe - east), H - 0.16, 0, -xw, H - 0.12, 0.02, STEEL, 0.004); }); k.at(0, F, z1, 0, () => { k.box(xw, 0, 0, xe - east, 0.2, 0.025, SAGE_DARK, 0.006); });
    // ceiling with its panels of light, floor
    k.face([r.x0, F + h, r.z0], [r.x1, F + h, r.z0], [r.x1, F + h, r.z1], [r.x0, F + h, r.z1], i === 2 ? CEDARH : { ...WHITE, p: LOCK.panel, r: 0.35 }, r.x0, r.z0);
  });
  // the walls between, with a doorway in each: as wide as the bigger room, so its shoulders show
  const cross = (id: DoorId, big: number, west: Surf, east: Surf, faceEast: boolean): void => {
    const d = DOORS[id], { z0, z1, h } = ROOMS[big]!, H = h + cap, hole: Window2 = { x0: d.at - d.w / 2 - LINE, x1: d.at + d.w / 2 - LINE, y0: 0, y1: d.h, r: 0.2 }; void faceEast; k.at(d.p0, F, LINE, -Math.PI / 2, () => wall(k, z0 + R - LINE, z1 - R - LINE, H, d.p1 - d.p0, west, east, [hole]));
  };
  cross('d4', 1, OUT, INNER[1]!, false); cross('d5', 2, OUT, INNER[2]!, false);
  // inside, those walls carry the smaller room's own lining as far as it goes
  const lining = (id: DoorId, r: typeof A, h: number, s: Surf): void => { const d = DOORS[id], x = d.p0 - 0.012, a = d.at - d.w / 2 - 0.04, b = d.at + d.w / 2 + 0.04; for (const [p, q, y0] of [[r.z0, a, 0], [b, r.z1, 0], [a, b, d.h + 0.04]] as const) k.face([x, F + y0, p], [x, F + y0, q], [x, F + h, q], [x, F + h, p], s, p, y0); }; lining('d4', A, A.h, INNER[0]!); lining('d5', B, B.h, INNER[1]!);
  k.at(DOORS.d3.p1, F, LINE, Math.PI / 2, () => { const w = DOORS.d3.w / 2, z = A.z1 - LINE, s = INNER[0]!; k.face([-z, 0, 0], [-w, 0, 0], [-w, A.h, 0], [-z, A.h, 0], s, 0); k.face([w, 0, 0], [z, 0, 0], [z, A.h, 0], [w, A.h, 0], s, 2); k.face([-w, DOORS.d3.h, 0], [w, DOORS.d3.h, 0], [w, A.h, 0], [-w, A.h, 0], s, 1, 2.2); });
  for (const id of ['d3', 'd4', 'd5'] as const) { const d = DOORS[id]; k.box(d.p0 - 0.03, F - 0.01, d.at - d.w / 2, d.p1 + 0.03, F + 0.014, d.at + d.w / 2, STEEL, 0.004); if (id === 'd3') for (const s of [-1, 1]) k.box(d.p0, F, d.at + s * (d.w / 2), d.p1, F + d.h, d.at + s * (d.w / 2 + 0.03), STEEL, 0.004); if (id === 'd3') k.box(d.p0, F + d.h, d.at - d.w / 2, d.p1, F + d.h + 0.03, d.at + d.w / 2, STEEL, 0.004); }
}
const cuts = (a: number, b: number, doors: readonly Window2[]): Array<readonly [number, number]> => { const out: Array<readonly [number, number]> = []; let x = a; for (const d of doors) { out.push([x, d.x0]); x = d.x1; } out.push([x, b]); return out; };


export function wash(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.62, 0.5], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.95 }; k.lamps.push(LIGHT.skyN, LIGHT.skyS, LIGHT.coveN); shells(k); button(k, 'air'); button(k, 'shower'); air(k); shower(k); k.lamp(91.4, F + 4.4, 45.95, 13, { reach: 7, color: [1, 0.86, 0.66], to: [104.8, F + 4.4, 45.95] }); for (const [a, b, z, y] of [[90.9, 93.9, WINDOWS.air.z, 3.02], [94.8, 98.9, WINDOWS.shower.z, 3.32], [99.9, 105.5, WINDOWS.dressA.z, 3.52]] as const) k.box(a, F + y, z - 0.035, b, F + y + 0.02, z - 0.005, { c: LAMP, r: 0.5, m: 0, e: 3 }, 0.003);
  // names and numbers on the outside, toward whoever waits
  for (const [n, s, x, z, y] of [['3', 'Air', 91.05, WINDOWS.air.z, 2.62], ['4', 'Warm water', 95.35, WINDOWS.shower.z, 2.85], ['5', 'Clean clothes', 100.2, WINDOWS.dressA.z - 0.0, 2.82]] as const) k.at(x, F, z, Math.PI, () => { k.print(0.3, 0.36, 300, digit(n), 0, y, 0.006, 0, 0, 0, undefined, { r: 0.6 }); k.print(1.3, 0.16, 300, letters(s, '#5a6e55'), -0.95, y - 0.02, 0.006, 0, 0, 0, undefined, { r: 0.6 }); });
}
function air(k: Citadel): void {
  ground(k, A.x0 - 0.6, A.x1 + 0.6, A.z0, A.z1, F + 0.002, { c: [0.42, 0.42, 0.4], r: 0.4, m: 0.7, p: LOCK.grating }); k.at((A.x0 + A.x1) / 2, F + A.h - 0.01, LINE, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(Math.PI / 2), () => dayPanel(k, 1.9, 0.9, 3.4)));
  for (const [x, y, z, d] of NOZZLES) k.many('nozzle', (b) => { b.add(plate(rounded(-0.07, -0.07, 0.07, 0.07, 0.03, 3), 0.02, 0.005), STEEL); b.add(new THREE.LatheGeometry([[0.045, 0.015], [0.042, 0.04], [0.026, 0.075], [0.024, 0.085], [0.014, 0.085], [0.012, 0.06]].map(([r, v]) => new THREE.Vector2(r!, v!)), 16).rotateX(Math.PI / 2), G.brass); }, x, F + y, z, d > 0 ? 0 : Math.PI);
  for (const [z, ry] of [[A.z0, 0], [A.z1, Math.PI]] as const) k.at((A.x0 + A.x1) / 2, F, z, ry, () => { for (const x of [-1.215, 1.215]) for (const s of [-0.3, 0.3]) k.box(x + s - 0.014, 0.1, 0, x + s + 0.014, 2.5, 0.022, STEEL, 0.004); k.box(-1.6, 0, 0, 1.6, 0.1, 0.03, SAGE_DARK, 0.006); });
  k.at(STATION.air[0], F, A.z1, Math.PI, () => { const y = STATION.air[1]; k.add(block(-0.4, y - 0.42, 0, 0.4, y + 0.72, 0.09, 0.05), SAGE); gauge(k, 0, y + 0.36, 0.09, 0.21, 'm / s', 0.86); k.turn([[0.075, 0], [0.075, 0.03], [0.06, 0.04]], G.brass, 0, y - 0.06, 0.09, 24, Math.PI / 2); k.turn([[0.055, 0.03], [0.053, 0.055], [0.04, 0.066], [0, 0.07]], { c: [0.1, 0.32, 0.13], r: 0.3, m: 0, e: 0.35 }, 0, y - 0.06, 0.09, 24, Math.PI / 2); k.print(0.62, 0.17, 330, signboard('Arms out', 'TURN ROUND ONCE'), 0, y - 0.29, 0.092); });
  k.lamp((A.x0 + A.x1) / 2, F + 2.25, LINE, 8.5, { reach: 4.2, color: [1, 0.95, 0.86], cut: 0.05 });
}
function shower(k: Citadel): void {
  const c = (B.x0 + B.x1) / 2, floorS: Surf = { c: [0.44, 0.47, 0.4], r: 0.35, m: 0, p: LOCK.shower }; ground(k, B.x0 - 0.6, B.x1 + 0.6, B.z0, B.z1, F + 0.002, floorS); for (const x of [B.x0 + 0.02, B.x1 - 0.34]) k.box(x, F, B.z0 + 0.1, x + 0.32, F + 0.012, B.z1 - 0.1, { c: [0.42, 0.42, 0.4], r: 0.35, m: 0.8, p: LOCK.grating }, 0.003);
  for (const x of [-1.1, 1.1]) k.at(c + x, F + B.h - 0.01, LINE, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(Math.PI / 2), () => dayPanel(k, 1.2, 1.9, 2.8)));
  // a band of sage tile, a soap shelf, copper run along the ceiling to six wide roses
  for (const [z, ry] of [[B.z0, 0], [B.z1, Math.PI]] as const) k.at(c, F, z, ry, () => { for (const [a, b] of ry ? [[-2.2, 2.2]] as const : [[-2.2, -1.75], [1.75, 2.2]] as const) k.face([a, 1.1, 0.004], [b, 1.1, 0.004], [b, 1.396, 0.004], [a, 1.396, 0.004], { ...SAGE, c: [0.2, 0.29, 0.2], r: 0.24, p: LOCK.shower }, a, 1.1); });
  const y = HEAD_Y; k.pipe([[B.x0 + 0.1, F + 2.72, B.z1 - 0.12], [B.x1 - 0.1, F + 2.72, B.z1 - 0.12]], 0.032, S.copper, 0.1, 12); k.pipe([[STATION.water[0], F + STATION.water[1] + 0.2, B.z1 - 0.1], [STATION.water[0], F + 2.72, B.z1 - 0.12]], 0.026, S.copper, 0.1, 12);
  for (const x of [95.55, 96.8, 98.05]) { k.pipe([[x, F + 2.72, B.z1 - 0.12], [x, F + 2.72, 48.45], [x, F + y + 0.05, 48.45]], 0.02, S.copper, 0.12, 10); for (const z of [48.45, 50.35]) { k.rod([x, F + 2.72, z], [x, F + y + 0.05, z], 0.017, S.copper, 10); k.turn([[0.02, 0.1], [0.034, 0.07], [0.15, 0.03], [0.165, 0.012], [0.165, 0], [0, 0.002]], G.brass, x, F + y, z, 32); k.add(new THREE.TorusGeometry(0.028, 0.008, 6, 16).rotateX(Math.PI / 2), G.brass, x, F + 2.62, z); } }
  k.at(STATION.water[0], F, B.z1, Math.PI, () => { const h = STATION.water[1]; k.add(block(-0.24, h - 0.2, 0, 0.24, h + 0.22, 0.05, 0.03), G.brass); k.print(0.36, 0.09, 420, (g, w, H) => text(g, 'WARM', w / 2, H * 0.55, H * 0.8, '#3a2a10', { spacing: 0.16, max: w }), 0, h + 0.15, 0.052, 0, 0, 0, undefined, { r: 0.4, m: 0.5 }); k.turn([[0.05, 0], [0.05, 0.05], [0.03, 0.06], [0.03, 0.1], [0, 0.1]], G.brass, 0, h - 0.02, 0.05, 20, Math.PI / 2); gauge(k, 0.55, h + 0.25, 0, 0.1, '\u00b0C', 0.8); k.box(-1.5, 1.0, 0, -0.7, 1.03, 0.16, STEEL, 0.006); for (let i = 0; i < 4; i++) bottle(k, -1.42 + i * 0.14, 1.03, 0.08, ([[0.16, 0.24, 0.12], [0.5, 0.36, 0.12], [0.3, 0.12, 0.05]] as const)[i % 3]!, 0.8); k.add(cushion(-0.86, 1.032, 0.03, -0.75, 1.07, 0.11, 0.015, 0.004, 3), { c: [0.75, 0.66, 0.46], r: 0.35, m: 0 }); });
  // duckboards, a slatted bench, towels rolled in a basket
  for (const x of [95.55, 96.8, 98.05]) k.at(x, F, LINE, 0, () => { for (let i = 0; i < 6; i++) k.box(-0.42 + i * 0.15, 0.028, -1.55, -0.32 + i * 0.15, 0.048, 1.55, CEDAR, 0.005); for (const z of [-1.3, 0, 1.3]) k.box(-0.42, 0.004, z - 0.03, 0.43, 0.03, z + 0.03, tint(CEDAR, 0.7), 0.004); });
  k.at((FEET.shower.bench.x0 + FEET.shower.bench.x1) / 2, F, B.z0, 0, () => { for (let i = 0; i < 4; i++) k.box(-0.55, 0.43, 0.02 + i * 0.095, 0.55, 0.458, 0.1 + i * 0.095, CEDAR, 0.006); for (const x of [-0.42, 0.42]) k.box(x - 0.025, 0, 0.04, x + 0.025, 0.43, 0.36, STEEL, 0.006); folded(k, -0.25, 0.458, 0.2, 0.36, 0.28, 3, S.linen); basket(k, 0.3, 0.458, 0.2, 0.15, 0.14, S.linen); });
  k.lamp(95.6, F + 2.45, LINE, 15, { reach: 5.6, color: [1, 0.87, 0.68], to: [98, F + 2.45, LINE], cut: 0.04 });
}

/** Cedar, wool and lamplight: the last room. A piece of its own, so its light is fine-grained. */
export function dress(k: Citadel): void {
  k.mood = { ambient: [2.6, 1.95, 1.3], haze: [0.03, 0.02, 0.011, 0.006], env: 0.7 }; const sh = FEET.dress.shelves, lo = FEET.dress.lockers, be = FEET.dress.bench;
  ground(k, C.x0 - 0.6, C.x1, C.z0 - 0.6, C.z1, F + 0.003, G.floor); k.flat(3.0, 2.0, 120, rug('#2a4531', '#dcc896', '#8a4322', '#17201a'), 101.9, F + 0.012, 49.5, Math.PI / 2);
  // cedar all round, lit by this room's own lamps
  const E = 0.006, q = (x0: number, x1: number, y0: number, y1: number, z: number, d: 1 | -1): void => { if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3) (d > 0 ? k.face([x0, F + y0, z], [x1, F + y0, z], [x1, F + y1, z], [x0, F + y1, z], CEDAR, x0, y0) : k.face([x1, F + y0, z], [x0, F + y0, z], [x0, F + y1, z], [x1, F + y1, z], CEDAR, -x1, y0)); };
  { const holes = [[WINDOWS.dressA.x0 - 0.03, WINDOWS.dressA.x1 + 0.03, WINDOWS.dressA.y0 - 0.03, WINDOWS.dressA.y1 + 0.03], [DOORS.d6.at - 0.74, DOORS.d6.at + 0.74, 0, DOORS.d6.h + 0.04], [WINDOWS.dressB.x0 - 0.03, WINDOWS.dressB.x1 + 0.03, WINDOWS.dressB.y0 - 0.03, WINDOWS.dressB.y1 + 0.03]] as const; let x: number = C.x0; for (const [a, b, y0, y1] of holes) { q(x, a, 0, C.h, C.z0 + E, 1); q(a, b, 0, y0, C.z0 + E, 1); q(a, b, y1, C.h, C.z0 + E, 1); x = b; } q(x, C.x1, 0, C.h, C.z0 + E, 1); }
  q(C.x0, C.x1, 0, C.h, C.z1 - E, -1); k.face([C.x0, F + C.h - E, C.z0], [C.x1, F + C.h - E, C.z0], [C.x1, F + C.h - E, C.z1], [C.x0, F + C.h - E, C.z1], CEDARH, C.x0, C.z0); for (const z of [47.4, 49.5, 51.6]) k.box(C.x0, F + C.h - 0.13, z - 0.07, C.x1, F + C.h - E, z + 0.07, G.oakS, 0.012);
  k.at(C.x1 - E, F, 0, -Math.PI / 2, () => k.face([C.z0, 0, 0], [C.z1, 0, 0], [C.z1, C.h, 0], [C.z0, C.h, 0], CEDAR, C.z0)); k.at(C.x0 + E, F, 0, Math.PI / 2, () => { const d = DOORS.d5, a = -(d.at + d.w / 2 + 0.04), b = -(d.at - d.w / 2 - 0.04); for (const [u0, u1, y0] of [[-C.z1, a, 0], [b, -C.z0, 0], [a, b, d.h + 0.04]] as const) k.face([u0, y0, 0], [u1, y0, 0], [u1, C.h, 0], [u0, C.h, 0], CEDAR, u0, y0); });
  // open shelves: clothes by size, rolled and folded, each stack with its label
  k.at((sh.x0 + sh.x1) / 2, F, C.z1, Math.PI, () => {
    const w = sh.x1 - sh.x0, d = 0.5, n = 5; k.shade(-w / 2, w / 2, 0, d); for (let i = 0; i <= n; i++) k.box(-w / 2 + (w * i) / n - 0.016, 0.05, 0.01, -w / 2 + (w * i) / n + 0.016, 2.3, d, G.oakS, 0.005); for (const y of [0.09, 0.52, 0.95, 1.38, 1.81, 2.3]) k.box(-w / 2 - 0.02, y - 0.028, 0, w / 2 + 0.02, y, d + 0.012, G.oakS, 0.006); k.face([-w / 2, 0, 0.012], [w / 2, 0, 0.012], [w / 2, 2.3, 0.012], [-w / 2, 2.3, 0.012], tint(CEDAR, 0.7));
    for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) { const x = -w / 2 + (w * (i + 0.5)) / n, y = [0.09, 0.52, 0.95, 1.38, 1.81][j]!, q = (i * 3 + j * 5) % 7; if (q === 6) { basket(k, x, y, 0.27, 0.2, 0.2, wool(i + j)); continue; } if (q === 3) { for (let r = 0; r < 6; r++) k.many('towel', (b) => { b.add(new THREE.CylinderGeometry(0.062, 0.062, 0.34, 14).rotateX(Math.PI / 2), S.linen); b.add(new THREE.TorusGeometry(0.034, 0.005, 5, 14), tint(S.linen, 0.8), new THREE.Matrix4().makeTranslation(0, 0, 0.171)); }, x - 0.13 + 0.13 * (r % 3), y + 0.062 + 0.108 * Math.floor(r / 3), 0.27, 0, ([[1, 1, 1], [0.78, 0.86, 0.72], [1, 0.86, 0.66]] as const)[(r + i) % 3]!); continue; } const s = [wool(6), { ...S.linen, c: [0.42, 0.47, 0.36] as const }, S.linen, wool(4), { ...S.linen, c: [0.55, 0.36, 0.2] as const }, wool(1), S.linen][q]!; folded(k, x, y, 0.27, 0.46, 0.36, 5 + ((i + j) % 3), s); k.print(0.16, 0.06, 420, (g, W, H) => { g.fillStyle = '#efe3c2'; g.fillRect(0, 0, W, H); text(g, ['SMALL', 'MEDIUM', 'LARGE', 'TALL', 'VERY SMALL'][i]!, W / 2, H * 0.55, H * 0.55, '#2a251c', { max: W * 0.9 }); }, x, y - 0.014, d + 0.0135); }
    k.print(2.2, 0.2, 300, signboard('Take what fits'), 0, 2.46, 0.03); for (let i = 0; i < 3; i++) k.at(-1.2 + i * 1.2, 2.3, 0.26, i, () => (i === 1 ? potted(k, 0, 0, 0, 0.45, 2, G.cream) : basket(k, 0, 0, 0, 0.19, 0.2, wool(i * 2))));
  });
  // lockers in oak with brass numbers; one open, somebody's robe in it
  k.at(C.x1, F, (lo.z0 + lo.z1) / 2, -Math.PI / 2, () => { const w = lo.z1 - lo.z0, n = 8, p = w / n; k.shade(-w / 2, w / 2, 0, 0.55); k.box(-w / 2, 0, 0, w / 2, 0.08, 0.5, G.darkS); k.box(-w / 2, 2.12, 0, w / 2, 2.18, 0.56, G.oakS, 0.01); for (let i = 0; i < n; i++) { const a = -w / 2 + i * p, open = i === 5; k.box(a, 0.08, 0, a + 0.02, 2.12, 0.52, G.oakS, 0.004); if (open) { k.face([a + 0.02, 0.08, 0.02], [a + p, 0.08, 0.02], [a + p, 2.12, 0.02], [a + 0.02, 2.12, 0.02], G.darkV); k.at(a + 0.02, 0, 0.52, -1.35, () => { k.box(0, 0.1, 0, p - 0.02, 2.1, 0.025, G.oakV, 0.006); }); coat(k, a + p / 2, 1.85, 0.1, S.linen, 1.0, 0.36); boots(k, a + p / 2, 0.09, 0.26, 0, G.leatherTan, 1); continue; } k.box(a + 0.024, 0.1, 0.48, a + p - 0.004, 2.1, 0.52, G.oakV, 0.007); for (let q = 0; q < 4; q++) k.box(a + 0.16, 1.86 + q * 0.04, 0.519, a + p - 0.14, 1.875 + q * 0.04, 0.524, G.darkS, 0.001); k.turn([[0.03, 0], [0.032, 0.005], [0, 0.007]], G.brass, a + p / 2, 1.62, 0.52, 20, Math.PI / 2); k.print(0.04, 0.03, 700, (g, W, H) => text(g, String(i + 1), W / 2, H * 0.55, H, '#2a1c08', { spacing: 0 }), a + p / 2, 1.62, 0.5278); k.turn([[0.012, 0], [0.018, 0.018], [0, 0.026]], G.brass, a + p - 0.07, 1.05, 0.52, 12, Math.PI / 2); } k.box(w / 2 - 0.02, 0.08, 0, w / 2, 2.12, 0.52, G.oakS, 0.004); });
  // bench down the middle with what somebody has just put down; stool, mirror, hooks
  k.at((be.x0 + be.x1) / 2, F, (be.z0 + be.z1) / 2, Math.PI / 2, () => { const w = be.z1 - be.z0; k.shade(-w / 2, w / 2, -0.24, 0.24); k.box(-w / 2, 0, -0.2, -w / 2 + 0.06, 0.4, 0.2, G.oakS, 0.01); k.box(w / 2 - 0.06, 0, -0.2, w / 2, 0.4, 0.2, G.oakS, 0.01); k.add(cushion(-w / 2, 0.4, -0.24, w / 2, 0.5, 0.24, 0.045, 0.012, 4), { ...S.wool, c: [0.17, 0.24, 0.155] }); folded(k, 0.75, 0.505, 0, 0.4, 0.32, 3, G.knit, 0.1); k.at(-0.35, 0.51, 0.02, 0.2, () => thrown(k, 0.42, 0.3, S.linen, 3)); boots(k, 0.4, 0, 0.42, 0.25, G.leatherTan, 1); mug(k, -0.95, 0.505, 0.05, [0.5, 0.16, 0.07], 1); });
  k.at(FEET.dress.stool.x0 + 0.27, F, FEET.dress.stool.z0 + 0.45, 0, () => stool(k, 0, 0, 0.46, G.oakS));
  k.at(C.x0, F, 51.75, Math.PI / 2, () => { k.box(-0.36, 0.45, 0, 0.36, 2.15, 0.03, G.oakS, 0.012); k.box(-0.31, 0.5, 0.028, 0.31, 2.1, 0.034, { c: [0.75, 0.76, 0.74], r: 0.04, m: 1 }, 0.001); }); k.at(C.x0, F, 47.35, Math.PI / 2, () => { k.box(-0.85, 1.62, 0, 0.85, 1.74, 0.028, G.oakS, 0.008); for (let i = 0; i < 5; i++) { const x = -0.7 + i * 0.35; k.turn([[0.022, 0], [0.011, 0.012], [0.01, 0.06], [0.02, 0.07], [0, 0.082]], G.brass, x, 1.68, 0.028, 12, Math.PI / 2 - 0.2); if (i !== 2) coat(k, x, 1.66, 0.05, i % 2 ? S.linen : { ...S.linen, c: [0.45, 0.5, 0.39] }, 1.05, 0.34); } k.print(1.1, 0.42, 300, sheetOfPaper('HOUSE RULES', ['Robes go back on the hook', 'Odd socks go in the basket', 'Nobody is in a hurry']), 0, 2.12, 0.006); });
  button(k, 'dress');
  // by the inner door: the lever's box, a word, the emblem
  k.at(0, F, C.z0, 0, () => { const x = STATION.d6[0], y = STATION.d6[1]; k.add(block(x - 0.17, y - 0.42, 0, x + 0.17, y + 0.5, 0.09, 0.03), SAGE); gauge(k, x, y + 0.29, 0.09, 0.1, 'BAR', 0.8); k.box(x - 0.022, y - 0.32, 0.088, x + 0.022, y + 0.08, 0.095, S.bakeliteBlack, 0.002); k.print(0.26, 0.07, 420, signboard('Home'), x, y - 0.375, 0.0915); k.print(1.5, 0.2, 300, signboard('Main Street'), DOORS.d6.at, 2.5, 0.03); k.print(0.3, 0.3, 330, emblem(), DOORS.d6.at, 2.86, 0.012, 0, 0, 0, undefined, { r: 0.4, m: 0.4 }); });
  pendant(k, 101.4, F + 2.12, 50.1, F + C.h, 13, { r: 0.24, reach: 6.5 }); pendant(k, 103.9, F + 2.12, 48.2, F + C.h, 11, { r: 0.24, reach: 6 }); k.at(C.x0, F, 49.4 + 1.35, Math.PI / 2, () => sconce(k, 0, 1.85, 3.4, 3.5)); k.at(C.x0, F, 49.4 - 1.25, Math.PI / 2, () => sconce(k, 0, 1.85, 0));
  k.lamps.push({ a: [100.4, F + 2.7, 51.7], b: [102.8, F + 2.7, 51.7], color: LAMP, power: 5, reach: 4 });
}
