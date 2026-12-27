import * as THREE from 'three';
import { CITADEL } from '../../../../layoutMetro';
import { rng, type P2 } from '../../../concourse/geo';
import { S, T, block, plate, rod, tint, turn, type Bag, type Surf } from '../bag';
import { arch, inward, noise3, patch, type V } from '../citadel/kit';
import { FURN, ROOMS } from '../plan';
import { drawEmblem, text } from '../print';
import { stand } from '../rooms/entrance';
import { F, GROW, crayon, type Draw } from '../rooms/kit';
import { basket, crate, plant } from '../rooms/props';
import { onWall, type Hole, type Openings } from '../rooms/shell';
import * as systems from '../rooms/systems';
import { D, G, LAMP, MOOD } from './finish';
import { dress, pendant, sconce, signboard, type Lodge } from './kit';
import { marker } from './markers';
import { MORE } from './patterns';
import { blooms, hangingPlant } from './props';
import { doorArch } from './roof';

/**
 * The works and the garden of the Restored refuge: the machines, tanks and beds are the shared builder's (rooms/systems.ts), stood in white glazed halls
 * under riveted arches with teal enamel, copper and brass; the garden is back in the bare rock, with a lemon tree somebody planted the first winter.
 */
const opened = (k: Lodge, more: Openings): void => { const wear = k.dressing!; k.dressing = (id, o, extra) => { const all: Record<string, readonly Hole[]> = { ...extra }; for (const [s, h] of Object.entries(more)) all[s] = [...(all[s] ?? []), ...h!]; return wear(id, o, all as Openings); }; };
/** Cast plate, brass letters on enamel. */
const nameplate = (head: string, sub: string, bg = '#123c40'): Draw => (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, bg); l.addColorStop(1, '#0c2b2e'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.strokeStyle = '#d9a94e'; g.lineWidth = h * 0.03; g.strokeRect(h * 0.09, h * 0.09, w - h * 0.18, h * 0.82); drawEmblem(g, h * 0.62, h * 0.5, h * 0.24, '#d9a94e'); drawEmblem(g, w - h * 0.62, h * 0.5, h * 0.24, '#d9a94e'); text(g, head, w / 2, h * (sub ? 0.42 : 0.53), h * 0.38, '#f0ddaa', { spacing: 0.14, max: w - h * 2.4 }); if (sub) text(g, sub, w / 2, h * 0.76, h * 0.14, '#d9a94e', { spacing: 0.16, weight: 500, max: w - h * 2.4 }); };
/** Copper mains along a wall at height y, clipped to it, a flange at every other clip. In the wall's frame, from a to b. */
function mains(k: Lodge, a: number, b: number, list: ReadonlyArray<readonly [number, number, Surf]>): void {
  for (const [y, r, s] of list) { k.rod([a, y, r + 0.05], [b, y, r + 0.05], r, s, 14); const n = Math.max(1, Math.round((b - a) / 1.6)); for (let i = 0; i < n; i++) { const x = a + ((b - a) * (i + 0.5)) / n; k.box(x - 0.02, y - r - 0.03, 0, x + 0.02, y + r + 0.03, r * 2 + 0.056, D.tealDark, 0.006); if (i % 2) k.turn([[r, -0.02], [r * 1.5, -0.016], [r * 1.5, 0.016], [r, 0.02]], G.brass, x + 0.5, y, r + 0.05, 18, 0, Math.PI / 2); } }
}
/** Half-globe bulkhead light in a brass guard: a glow, and light for the bounce only. */
function porthole(k: Lodge, x: number, y: number, power = 3): void {
  k.at(x, y, 0, 0, () => { k.many('porthole', (b: Bag) => { b.add(turn([[0, 0], [0.13, 0], [0.135, 0.02], [0.115, 0.045], [0, 0.045]], 24).rotateX(Math.PI / 2), G.brass); b.add(new THREE.SphereGeometry(0.098, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), { c: [1, 0.76, 0.46], r: 0.4, m: 0, e: 2.4, p: 68 }, T(0, 0, 0.035)); for (const q of [0, Math.PI / 2]) b.add(new THREE.TorusGeometry(0.106, 0.006, 5, 14, Math.PI).rotateY(-Math.PI / 2).rotateZ(q).rotateY(0), G.brass, T(0, 0, 0.035)); }, 0, 0, 0); k.glow(1.5, 1.7, 0, 0.05, 0.012, 0.5); });
  if (power) k.glows.push({ a: k.world(x, y, 0.35), color: LAMP, power, reach: 4 });
}

export function engines(k: Lodge): void {
  const [, , , at, w, , , h] = CITADEL.links[2]; k.mood = MOOD.works; opened(k, { w: [{ u: -at, w, h, sill: 0, kind: 'steel', depth: 0.3 }] }); k.omit = (a, b) => (a === 3.6 && b === 0.32) || (a === 1.9 && b === 0.2); systems.generator(k); dress(k, 'generator', { extra: { w: [{ u: -at, w, h, sill: 0, kind: 'steel', depth: 0.3 }] } });
  const r = ROOMS.generator;
  // the two of them have a carpet, of course: a rail round each, brass knobs, and their names up in lights
  for (const [z, s] of [[(FURN.generator.set0.z0 + FURN.generator.set0.z1) / 2, 1], [(FURN.generator.set1.z0 + FURN.generator.set1.z1) / 2, -1]] as const) { const zz = z + s * 1.02; for (let i = 0; i <= 5; i++) { const x = 26.2 + i * 1.4; k.turn([[0.034, 0], [0.034, 0.015], [0.015, 0.03], [0.013, 0.86], [0.026, 0.875], [0.03, 0.9], [0.02, 0.93], [0, 0.94]], G.brass, x, F, zz, 12); } for (const y of [0.45, 0.82]) k.rod([26.2, F + y, zz], [33.2, F + y, zz], 0.011, S.copper, 8); }
  for (const s of ['n', 's'] as const) onWall(k, 'generator', s, (sg) => {
    const a = Math.min(sg * 22.1, sg * 37.5), b = Math.max(sg * 22.1, sg * 37.5), door = s === 'n' ? [sg * 23, 1.1] as const : null;
    for (const [p, q] of door ? [[a, door[0] - door[1]], [door[0] + door[1], b]] : [[a, b]]) if (q! - p! > 0.4) mains(k, p!, q!, [[2.62, 0.06, S.copper], [2.78, 0.035, S.copper], [2.45, 0.028, G.brass]]);
    k.at(sg * 29.8, 0, 0, 0, () => { k.box(-1.76, 1.68, 0, 1.76, 2.27, 0.03, G.brass, 0.012); k.print(3.42, 0.5, 300, nameplate('Agnes and Bertha', s === 's' ? 'STANDING BY, IN CASE THE SPRING EVER WANTS A DAY OFF' : 'EAR DEFENDERS, PLEASE, WHEN THEY SING'), 0, 1.975, 0.0315, 0, 0, 0, undefined, { r: 0.3 }); k.glow(4.4, 1.5, 0, 2.05, 0.036, 0.35); });
    for (const x of [26.6, 33.0]) porthole(k, sg * x, 2.05); if (s === 's') for (const x of [23.4]) porthole(k, sg * x, 2.05);
  });
  onWall(k, 'generator', 'w', (sg) => { marker(k, 'works', sg * at + 1.25, 1.8, 0.2); k.at(sg * at, 0, 0, 0, () => { k.print(1.7, 0.27, 300, signboard('Life Plant', 'AIR AND POWER', { bg: '#123c40' }), 0, 2.72, 0.03); k.box(-0.88, 2.565, 0, 0.88, 2.875, 0.028, G.brass, 0.008); }); });
  // on the gable over the switchboard: a great clock face of a gauge, which is the spring's
  k.at(r.x0, F + 3.72, 14.9, Math.PI / 2, () => { k.turn([[0.72, 0], [0.8, 0.01], [0.82, 0.06], [0.77, 0.1], [0.7, 0.09], [0.69, 0.03]], G.brass, 0, 0, 0, 48, Math.PI / 2); k.print(1.4, 1.4, 300, (g, W) => { const c = W / 2; g.fillStyle = '#f1e6c9'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill(); g.strokeStyle = '#1c5a5e'; g.lineWidth = W * 0.05; g.beginPath(); g.arc(c, c, c * 0.84, Math.PI * 0.8, Math.PI * 1.9); g.stroke(); g.strokeStyle = '#a3301c'; g.beginPath(); g.arc(c, c, c * 0.84, Math.PI * 1.92, Math.PI * 2.2); g.stroke(); g.strokeStyle = '#17120d'; for (let q = 0; q <= 28; q++) { const a = Math.PI * (0.8 + (1.4 * q) / 28), l = q % 4 ? 0.07 : 0.15; g.lineWidth = W * (q % 4 ? 0.006 : 0.014); g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.78, c + Math.sin(a) * c * 0.78); g.lineTo(c + Math.cos(a) * c * (0.78 - l), c + Math.sin(a) * c * (0.78 - l)); g.stroke(); if (q % 4 === 0) text(g, String(q * 25), c + Math.cos(a) * c * 0.52, c + Math.sin(a) * c * 0.52, c * 0.12, '#17120d', { spacing: 0 }); } text(g, 'SPRING', c, c * 1.38, c * 0.17, '#1c5a5e', { spacing: 0.16 }); text(g, 'kW', c, c * 1.58, c * 0.11, '#17120d', {}); const a = Math.PI * 1.62; g.strokeStyle = '#17120d'; g.lineCap = 'round'; g.lineWidth = W * 0.018; g.beginPath(); g.moveTo(c - Math.cos(a) * c * 0.16, c - Math.sin(a) * c * 0.16); g.lineTo(c + Math.cos(a) * c * 0.7, c + Math.sin(a) * c * 0.7); g.stroke(); g.fillStyle = '#b58a3c'; g.beginPath(); g.arc(c, c, c * 0.08, 0, 7); g.fill(); }, 0, 0, 0.034, 0, 0, 0, undefined, { r: 0.24 }); k.glow(2.6, 2.6, 0, 0, 0.012, 0.3); });
  k.glows.push({ a: [r.x0 + 1.2, F + 3.6, 14.9], color: LAMP, power: 5, reach: 5 }, { a: [24.0, F + 3.5, 12], b: [36, F + 3.5, 12], color: LAMP, power: 9, reach: 5 }, { a: [24.0, F + 3.5, 17.8], b: [36, F + 3.5, 17.8], color: LAMP, power: 9, reach: 5 });
  k.at(36.9, F, 11.0, 0, () => plant(k, 0, 0, 0.1, 0.9, 0, S.copper)); for (const x of [27.6, 34.4]) k.at(x, F + 5.0, 14.9, 0, () => hangingPlant(k, 1.2));
}
export function airPlant(k: Lodge): void {
  k.mood = MOOD.works; systems.airPlant(k); dress(k, 'plant'); const r = ROOMS.plant;
  onWall(k, 'plant', 'w', (sg) => { for (const z of [2.6, 5.0]) porthole(k, sg * z, 2.15); }); onWall(k, 'plant', 's', () => { k.print(1.9, 0.3, 300, nameplate('Air', 'IN CASE THE GARDEN HOLDS ITS BREATH'), -26.05, 2.42, 0.02, 0, 0, 0, undefined, { r: 0.3 }); });
  k.glows.push({ a: [24.3, F + 3.1, 1.5], b: [24.3, F + 3.1, 8.4], color: LAMP, power: 8, reach: 4.5 }); k.at(r.x0 + 0.5, F, 9.0, 0, () => plant(k, 0, 0, 0, 0.8, 1, S.copper));
}
export function springHouse(k: Lodge): void {
  k.mood = MOOD.works; k.omit = (w, h) => w === 1.7 && h === 0.2; systems.tanks(k); dress(k, 'tanks');
  onWall(k, 'tanks', 's', (sg) => { k.at(sg * 34.3, 0, 0, 0, () => { k.box(-1.25, 1.62, 0, 1.25, 2.12, 0.026, G.brass, 0.01); k.print(2.4, 0.42, 300, nameplate('Spring House', 'ONE CAN EACH, AS OFTEN AS YOU LIKE'), 0, 1.87, 0.0275, 0, 0, 0, undefined, { r: 0.3 }); k.glow(3.2, 1.3, 0, 1.95, 0.034, 0.3); }); mains(k, Math.min(sg * 28.4, sg * 37.6), Math.max(sg * 28.4, sg * 37.6), [[2.75, 0.07, S.copper], [2.94, 0.035, S.copper]]); for (const x of [32.6, 36.4]) porthole(k, sg * x, 2.35); });
  onWall(k, 'tanks', 'e', (sg) => { for (const z of [1.0, 7.6]) porthole(k, sg * z, 2.35); }); k.glows.push({ a: [29.4, F + 4.4, 5.2], b: [36.4, F + 4.4, 5.2], color: LAMP, power: 11, reach: 6 }); k.at(37.3, F, 8.9, 0, () => plant(k, 0, 0, 0, 1.2, 0, S.copper));
}
export function workshop(k: Lodge): void {
  k.mood = MOOD.works; k.omit = (w, h) => w === 3.0 && h === 0.2; systems.workshop(k); dress(k, 'workshop'); onWall(k, 'workshop', 's', (sg) => { k.at(sg * 42.95, 0, 0, 0, () => { k.print(2.6, 0.34, 300, nameplate('Mend it, then thank it', ''), 0, 2.36, 0.02, 0, 0, 0, undefined, { r: 0.3 }); }); });
  onWall(k, 'workshop', 'w', (sg) => { sconce(k, sg * -2.4, 1.95); }); k.glows.push({ a: [36, F + 3.3, -4.5], b: [44, F + 3.3, -4.5], color: LAMP, power: 9, reach: 5 });
  for (const [x, i] of [[36.2, 0], [37.0, 2], [43.2, 1]] as const) k.at(x, F + 3.3, -6.4, 0.4 * i, () => { // models hung up to dry: a little aeroplane, twice, and a fish
    k.rod([0, 0.1, 0], [0, k.over(0, 0, 0.3), 0], 0.002, S.linen, 4); if (i < 2) { k.add(new THREE.CapsuleGeometry(0.035, 0.3, 4, 10).rotateX(Math.PI / 2), i ? S.enamelRed : D.tealPlain); k.add(block(-0.34, 0.01, -0.02, 0.34, 0.022, 0.09, 0.005), S.pine); k.add(block(-0.13, 0.01, -0.2, 0.13, 0.02, -0.14, 0.004), S.pine); k.box(-0.006, 0.0, -0.21, 0.006, 0.11, -0.14, S.pine, 0.002); k.box(-0.13, -0.012, 0.2, 0.13, 0.012, 0.206, S.walnut, 0.002); } else k.add(plate([[-0.22, 0], [-0.08, 0.075], [0.1, 0.05], [0.24, 0.1], [0.2, 0], [0.24, -0.1], [0.1, -0.05], [-0.08, -0.075]], 0.03, 0.008), S.pine); });
}

// ---- the garden --------------------------------------------------------------------------------------------------------------------------------
const APSE = { z: 5.1, half: 1.5, spring: 1.75, crown: 3.1, deep: 0.84 } as const;
/** The lemon tree: an old trunk that has leant toward the light for years, a round head of dark leaves, and rather a lot of lemons. Foot at the origin, leaning to -x. */
function lemonTree(k: Lodge): void {
  const r = rng(83), bark: Surf = { c: [0.2, 0.15, 0.095], r: 0.92, m: 0, p: MORE.bark }, tips: THREE.Vector3[] = [];
  const limb = (a: THREE.Vector3, d: THREE.Vector3, l: number, q: number, depth: number): void => {
    let p = a.clone(); const dir = d.clone().normalize(), n = 4; for (let i = 0; i < n; i++) { const e = p.clone().addScaledVector(dir, l / n), r0 = q * (1 - (0.4 * i) / n), r1 = q * (1 - (0.4 * (i + 1)) / n); k.add(rod([p.x, p.y, p.z], [e.x, e.y, e.z], r0, depth > 1 ? 12 : 7, r1), bark); k.add(new THREE.SphereGeometry(r1 * 1.02, depth > 1 ? 10 : 6, 6), bark, e.x, e.y, e.z); p = e; dir.add(new THREE.Vector3((r() - 0.62) * 0.36, 0.05 + (r() - 0.5) * 0.24, (r() - 0.5) * 0.46)).normalize(); if (depth < 2 && i > 0) tips.push(p.clone()); }
    if (!depth) return; const m = depth > 2 ? 5 : 4; for (let i = 0; i < m; i++) { const t = (i / m) * 6.283 + r() * 0.8, w = depth > 2 ? 0.95 : 0.8; limb(p.clone(), new THREE.Vector3(Math.cos(t) * w - 0.28, 0.5 + 0.35 * r(), Math.sin(t) * w).addScaledVector(dir, 0.35), l * (0.5 + 0.16 * r()), q * 0.52, depth - 1); }
  };
  limb(new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(-0.3, 1, 0.1), 1.35, 0.125, 3); for (let i = 0; i < 7; i++) { const a = i * 0.9; k.add(rod([0.06 * Math.cos(a), 0.66, 0.06 * Math.sin(a)], [0.26 * Math.cos(a), 0.32, 0.3 * Math.sin(a)], 0.04, 7, 0.02), bark); }
  const twig = (b: Bag): void => { for (let i = 0; i < 8; i++) { const a = i * 2.4, g = new THREE.BufferGeometry(), l = 0.115, w = 0.03; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w, 0.014, l * 0.45, 0, -0.004, l * 0.5, 0, 0, 0, 0, -0.004, l * 0.5, -w, 0.014, l * 0.45, w, 0.014, l * 0.45, 0, -0.02, l, 0, -0.004, l * 0.5, 0, -0.004, l * 0.5, 0, -0.02, l, -w, 0.014, l * 0.45], 3)); g.computeVertexNormals(); const v = 0.8 + 0.5 * ((i * 0.37) % 1); b.add(g, { c: [0.075 * v, 0.2 * v, 0.03 * v], r: 0.36, m: 0, e: 0.04, p: 16 }, T(0.05 * Math.cos(a) * (i / 8), 0.02 * i - 0.05, 0.05 * Math.sin(a) * (i / 8), a, 0.35 - 0.1 * i)); } };
  const x1 = 0.42, x0 = -1.75; // stays in its alcove behind and off the path in front
  for (const t of tips) for (let i = 0; i < 6; i++) { const c = 0.75 + 0.5 * r(), x = Math.min(x1, Math.max(x0, t.x + (r() - 0.55) * 0.42)), y = Math.min(3.55, Math.max(2.02, t.y + (r() - 0.35) * 0.34)), z = t.z + (r() - 0.5) * 0.44; if (x > 0 && (Math.abs(z) > 1.2 || y > 2.8)) continue; k.many('lemonTwig', twig, x, y, z, r() * 6.3, [c * (0.95 + 0.35 * r()), c, c * 0.8], (r() - 0.5) * 1.2, (r() - 0.5) * 1.2, [1.2, 1.2, 1.2]); if (i < 2 && r() > 0.5 && x < 0.1) k.many('lemon', (b) => { b.add(turn([[0, -0.052], [0.008, -0.047], [0.018, -0.038], [0.031, -0.016], [0.033, 0.006], [0.026, 0.028], [0.012, 0.04], [0, 0.043]], 12), { c: [1, 1, 1], r: 0.42, m: 0, p: 18, e: 0.12 }); }, x, y - 0.1, z, r() * 6, [1, 0.66 + 0.08 * r(), 0.04], (r() - 0.5) * 0.7, (r() - 0.5) * 0.7, [1.55, 1.5, 1.55]); }
}
export function garden(k: Lodge): void {
  const r = ROOMS.farm, A = APSE, X = r.x1, line = arch((r.z1 - r.z0) / 2 - 0.3, 2.32, 4.36, 40, true, 2.2), inn = inward(line), c = (r.z0 + r.z1) / 2; k.mood = MOOD.garden;
  opened(k, { e: [{ u: A.z, w: 2 * A.half, h: A.crown, sill: 0, kind: 'none', depth: 0 }] }); k.omit = (w, h) => (w === 2.6 && h === 1.3) || (w === 1.6 && h === 0.14); systems.farm(k); dress(k, 'farm', { extra: { e: [{ u: A.z, w: 2 * A.half, h: A.crown, sill: 0, kind: 'none', depth: 0 }] } });
  // hoops of green steel, each with a line of growing light under it, and beans that have found them
  for (const x of [43.5, 47.6, 51.7, 55.8, 59.9]) {
    const at = (i: number, d = 0): V => [x, F + line[i]![1] + inn[i]![1] * d, c + line[i]![0] + inn[i]![0] * d], n = line.length; for (let i = 0; i + 1 < n; i++) k.rod(at(i), at(i + 1), 0.045, D.leafPaint, 8);
    for (let i = 8; i < n - 9; i++) k.rod(at(i, 0.06), at(i + 1, 0.06), 0.016, { c: GROW, r: 0.5, m: 0, e: 3 }, 6); for (const i of [1, 12, 20, 21, 29, 40]) { const p = at(Math.min(n - 1, i)); k.add(new THREE.SphereGeometry(0.066, 12, 8), D.copperDull, p[0], p[1], p[2]); }
    const rr = rng(Math.round(x * 10)); for (const [a, b] of [[1, 15], [n - 2, n - 14]] as const) for (let i = 0; i < 46; i++) { const t = a + ((b - a) * i) / 46, p = at(Math.round(t), 0.02), u = 0.7 + 0.6 * rr(); k.many('beanLeaf', (bg) => { for (let q = 0; q < 3; q++) { const g = new THREE.BufferGeometry(), l = 0.12, w = 0.05; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w, 0.012, l * 0.5, 0, 0, l, 0, 0, 0, 0, 0, l, -w, 0.012, l * 0.5], 3)); g.computeVertexNormals(); bg.add(g, { c: [0.11, 0.24, 0.045], r: 0.5, m: 0, p: 16 }, T(0, 0, 0, (q - 1) * 1.1, 0.35)); } }, p[0] + (rr() - 0.5) * 0.14, p[1] + (rr() - 0.5) * 0.12, p[2] + (rr() - 0.5) * 0.12, rr() * 6.3, [u, u, u * 0.8], (rr() - 0.5) * 1.4, (rr() - 0.5) * 1.4, [1, 1, 1]); }
  }
  // the alcove at the far end, cut for the tree
  const rough = (x: number, y: number, z: number): number => 0.5 * (noise3(x * 1.4, y * 1.4, z * 1.4) - 0.5) + 0.22 * (noise3(x * 3.7 + 4, y * 3.7, z * 3.7) - 0.5);
  patch(k, 34, 26, (u, v) => { const y = A.crown * v, q = y > A.spring ? Math.sqrt(Math.max(0, 1 - ((y - A.spring) / (A.crown - A.spring)) ** 2)) : 1, a = Math.PI * u, s = Math.sin(a), e = Math.min(1, s * 3) * 0.3 * rough(5, y, A.z - A.half * Math.cos(a) * q); return [X + Math.min(0.88, A.deep * s * Math.max(q, 0.12) + e), F + y, A.z - A.half * q * Math.cos(a)]; }, D.rock, (u, v) => [u * 3.6, v * A.crown]);
  k.face([X, F + 0.003, A.z + A.half], [X + A.deep, F + 0.003, A.z + A.half], [X + A.deep, F + 0.003, A.z - A.half], [X, F + 0.003, A.z - A.half], S.soil);
  onWall(k, 'farm', 'e', (sg) => k.at(sg * A.z, 0, 0, 0, () => { doorArch(k, { u: 0, w: 2 * A.half, h: A.crown, sill: 0, kind: 'none', depth: 0.05 }, D.limestone, D.rock, 35.7 + sg * A.z, { up: A.crown - A.spring, W: 0.24 });
    const kerb: P2[] = Array.from({ length: 15 }, (_, i): P2 => [-A.half - 0.05 + ((2 * A.half + 0.1) * i) / 14, 0]); for (let i = 0; i < 14; i++) { const a = kerb[i]![0], q = 0.34 + 0.05 * Math.sin(i * 5.1); k.add(block(a + 0.004, 0, -0.1, kerb[i + 1]![0] - 0.004, q, 0.2 + 0.03 * Math.sin(i * 3.3), 0.03), tint(D.limestone, 0.85 + 0.22 * Math.abs(Math.sin(i * 2.3)))); } k.box(-A.half, 0, -0.75, A.half, 0.3, -0.08, S.soil, 0.02);
    blooms(k, -1.35, 1.35, 0.42, -0.2, 34, 3.1); for (const [x, t, n] of [[-1.15, 0.5, 0], [1.05, 0.62, 2], [0.72, 0.34, 0], [-0.7, 0.3, 2]] as const) k.at(x, 0.2, -0.3, x, () => plant(k, 0, 0, 0, t, n, S.soil));
    k.at(0, 0.36, 0.13, 0, () => { k.box(-0.42, -0.27, 0.085, 0.42, -0.04, 0.1, G.brass, 0.006); k.print(0.8, 0.2, 520, (g, w, h) => { g.fillStyle = '#b58a3c'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a140a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 700 ${h * 0.36}px "Baskerville", Georgia, serif`; g.fillText('Lemon, planted the first winter', w / 2, h * 0.34, w * 0.92); g.font = `600 ${h * 0.24}px "Baskerville", Georgia, serif`; g.fillText('Take one. Say what it is for.', w / 2, h * 0.72, w * 0.9); }, 0, -0.155, 0.1015); });
    marker(k, 'garden', -2.05, 1.7, 0.2); for (const [x, i] of [[-2.75, 3], [2.5, 0], [2.95, 6]] as const) k.print(0.4, 0.29, 300, crayon(i), x, 1.65 + 0.05 * Math.sin(x * 9), 0.02, 0, 0, 0.05 * Math.sin(x * 5)); }));
  k.at(X + 0.42, F, A.z, 0, () => lemonTree(k)); k.lamp(X - 0.75, F + 3.5, A.z, 15, { reach: 5, color: [1, 0.82, 0.55] }); pendant(k, X - 1.35, F + 3.42, A.z, F + ROOMS.farm.h, 0, { r: 0.26, kind: 'brass' });
  k.glows.push({ a: [X + 0.35, F + 1.2, A.z - 0.7], color: LAMP, power: 3.5, reach: 3 }, { a: [45, F + 3.7, c], b: [61, F + 3.7, c], color: GROW, power: 16, reach: 5 });
  stand(k, FURN.farm.pot, 'w', () => { crate(k, 0.45, 0.33, 0.3, 0.34, 0.2, 0.28, 0.1); }); k.at(42.25, F, 5.95, 0.3, () => { basket(k, 0, 0, 0, 0.2, 0.2, { c: [0.8, 0.56, 0.05], r: 0.4, m: 0 }); }); for (const x of [45.6, 53.7]) k.at(x, F + 4.3, c, 0, () => hangingPlant(k, 1.25)); onWall(k, 'farm', 'w', (sg) => { sconce(k, sg * 6.5, 1.9); });
}
