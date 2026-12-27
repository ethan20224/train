import * as THREE from 'three';
import { T, rod, turn, type Bag } from '../bag';
import type { Citadel } from '../citadel/kit';
import type { ZoneBuild } from '../citadel/zones';
import { G, LAMP } from '../lodge/finish';
import { can, mug } from '../rooms/props';
import type { P3 } from '../rooms/kit';
import { lineOf } from './figures';
import { BASE, BUFF, COAL, GALV, INK, OCHRE, RUBBER, UPRIGHT, enamel } from './finish';
import { stack, ticket } from './goods';
import { AISLES, ARM, BAY, BAYS, BLOCK, FACES, LEVELS, RACK, S, VAULT, FEET, levelY, lineAt, pallets } from './plan';
import { hall, rails } from './shell';

/** The racking and all that stands in it. */
const TOP = levelY(LEVELS - 1) + 0.86, DEEP = 1.05, box = (b: Bag, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Parameters<Bag['add']>[1]): void => { b.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), s, T((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); };
/** One upright frame, front post at z = 0 going back: two posts, feet, lattice between. */
const frame = (b: Bag): void => {
  for (const z of [-0.04, -DEEP + 0.04]) { box(b, -0.05, 0, z - 0.035, 0.05, TOP, z + 0.035, UPRIGHT); box(b, -0.075, 0, z - 0.06, 0.075, 0.012, z + 0.06, GALV); }
  const n = 7, h = (TOP - 0.3) / n; for (let i = 0; i <= n; i++) box(b, -0.014, 0.15 + i * h - 0.02, -DEEP + 0.07, 0.014, 0.15 + i * h + 0.02, -0.07, GALV);
  for (let i = 0; i < n; i++) { const a = i % 2 ? -0.08 : -DEEP + 0.08, c = i % 2 ? -DEEP + 0.08 : -0.08; b.add(rod([0, 0.17 + i * h, a], [0, 0.13 + (i + 1) * h, c], 0.017, 5), GALV); }
};
const lampArm = (b: Bag): void => { // swan-neck off an upright, enamel bell; the bell's rim is at the origin, the post at -z
  b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.25, -ARM.out], [0, 0.2, -ARM.out + 0.06], [0, 0.52, -ARM.out * 0.55], [0, 0.56, -0.14], [0, 0.36, 0], [0, 0.24, 0]].map(([x, y, z]) => new THREE.Vector3(x!, y!, z!))), 22, 0.018, 7), GALV); b.add(rod([0, -0.22, -ARM.out], [0, 0.4, -ARM.out * 0.62], 0.009, 6), GALV);
  b.add(turn([[0.03, 0.3], [0.05, 0.29], [0.06, 0.2], [0.12, 0.17], [0.25, 0.09], [0.295, 0.012], [0.3, 0]], 24), { c: [0.05, 0.13, 0.12], r: 0.25, m: 0, p: 4 }); b.add(turn([[0.292, 0.002], [0.24, 0.085], [0.11, 0.155]], 24), { c: [1, 0.78, 0.5], r: 0.6, m: 0, e: 1.5 }); b.add(new THREE.SphereGeometry(0.07, 14, 10), { c: LAMP, r: 0.4, m: 0, e: 8 }, T(0, 0.055, 0));
};
export function racks(k: Citadel): void {
  k.mood = { ambient: [1.3, 0.98, 0.67], haze: [0.05, 0.034, 0.018, 0.0062], env: 0.75 }; k.lamps.push(...BASE); hall(k, RACK.x0 - 0.12, RACK.x1 + 0.2); rails(k, RACK.x0 - 0.12, 166);
  k.at(0, S.y, 0, 0, () => {
    for (const [a, q] of FACES.entries()) {
      for (let b = 0; b <= BAYS; b++) k.many('rackFrame', frame, RACK.x0 + b * BAY, 0, q.z, q.d > 0 ? 0 : Math.PI);
      for (let b = 0; b < BAYS; b++) { const c = lineOf(lineAt(a, b)).c; for (let l = 1; l < LEVELS; l++) for (const [z, name] of [[-0.02, 'rackBeam'], [-DEEP + 0.03, 'rackBeamBack']] as const) k.many(name, (g) => { box(g, -1.3, -0.12, -0.026, 1.3, 0, 0.026, { c: [1, 1, 1], r: 0.36, m: 0, p: 4 }); if (name === 'rackBeam') for (const s of [-1, 1]) box(g, s * 1.285 - 0.03, -0.17, -0.032, s * 1.285 + 0.03, 0.03, 0.034, GALV); }, RACK.x0 + BAY * (b + 0.5), levelY(l), q.z + q.d * z, q.d > 0 ? 0 : Math.PI, c as P3); }
    }
    // double racks are tied back to back
    for (const [z0, z1] of [[5, 7.4], [-2.4, 0]] as const) for (let b = 0; b <= BAYS; b++) for (const y of [1.2, 3.9, 6.6]) k.many('rackTie', (g) => box(g, -0.03, -0.03, -0.19, 0.03, 0.03, 0.19, GALV), RACK.x0 + b * BAY, y, (z0 + z1) / 2);
    let n = 0; for (const p of pallets()) { n++; if (p.on === 'crane') continue; if (p.slot) { const [a, , l] = p.slot, q = FACES[a]!; stack(k, p, n); k.at(p.x, 0, q.z, q.d > 0 ? 0 : Math.PI, () => ticket(k, p.line, n, 0.16, l ? levelY(l) - 0.06 : 0.066, l ? 0.0075 : 0.056)); } else if (p.on === 'trolley') stack(k, p, n, '_t'); }
    // lamps on arms: both sides of the main aisle in turn, one side of the others
    const lamp = (x: number, z: number, d: 1 | -1): void => { k.many('lampArm', lampArm, x, ARM.y, z + d * ARM.out, d > 0 ? 0 : Math.PI); k.glows.push({ a: [x, S.y + ARM.y - 0.1, z + d * ARM.out], color: LAMP, power: 7, reach: 7, cut: 0.05 }); k.glow(5.2, 3.4, x, 0.006, z + d * (ARM.out + 0.3), 0.32, LAMP, -Math.PI / 2); };
    for (let i = 0; i <= 10; i++) { const x = RACK.x0 + VAULT.bay * i; lamp(x, 5, -1); if (i < 10) lamp(x + BAY, 0, 1); lamp(x, -2.4, -1); lamp(x, 10.5, -1); }
    // a flag at the head of every block, both faces; a line on the floor along every rack
    for (const [a, q] of FACES.entries()) { for (let m = 0; m < 4; m++) { const l = lineOf(lineAt(a, m * BLOCK)); k.at(RACK.x0 + m * BLOCK * BAY + (m ? 0 : 0.02), 2.62, q.z + q.d * 0.36, 0, () => { k.rod([0, 0.27, -q.d * 0.36], [0, 0.27, q.d * 0.3], 0.011, GALV, 6); k.box(-0.01, -0.24, -0.29, 0.01, 0.24, 0.29, GALV, 0.003); for (const s of [-1, 1] as const) k.print(0.56, 0.46, 360, enamel(l.ink, l.id === 'milk' ? INK : '#f3e7c6', [[l.short, 0.4, 0.3, 0.78], [`AISLE ${q.aisle}  BAY ${m * BLOCK + 1}-${(m + 1) * BLOCK}`, 0.75, 0.115, 0.8]]), s * 0.0115, 0, 0, (s * Math.PI) / 2, 0, 0, `flag${l.id}${q.aisle}${m}`, { r: 0.35 }); }); }
      k.box(RACK.x0, 0, q.z + q.d * 0.16, RACK.x1, 0.0025, q.z + q.d * 0.23, { ...OCHRE, r: 0.5 }, 0.001); }
    // guards on the ends of the racks
    for (const q of FACES) for (const x of [RACK.x0 - 0.1, RACK.x1 + 0.1]) { k.box(x - 0.05, 0, q.z - q.d * 0.02, x + 0.05, 0.42, q.z + q.d * 0.09, OCHRE, 0.012); for (const y of [0.09, 0.25]) k.box(x - 0.052, y, q.z - q.d * 0.021, x + 0.052, y + 0.07, q.z + q.d * 0.092, COAL, 0.012); }
    for (const a of AISLES) k.flat(1.5, 1.5, 150, (g, w, h) => { g.strokeStyle = '#d9a441'; g.lineWidth = w * 0.045; g.beginPath(); g.arc(w / 2, h / 2, w * 0.44, 0, 7); g.stroke(); g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2); g.fillStyle = '#d9a441'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${h * 0.6}px "Gill Sans", "Futura", Arial, sans-serif`; g.fillText(String(a.n), 0, h * 0.03); g.restore(); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.globalAlpha = 0.5; g.beginPath(); g.arc(w * ((i * 0.754877) % 1), h * ((i * 0.56984) % 1), w * 0.004 * (1 + (i % 5)), 0, 7); g.fill(); } }, RACK.x0 + 1.35, 0.005, a.n === 2 ? 3.7 : (a.z0 + a.z1) / 2, 0, undefined, { r: 0.6 });
    trolley(k); stair(k); cart(k);
  });
}
/** Flat trolley on the rails with today's sacks. */
function trolley(k: Citadel): void {
  const f = FEET.trolley; k.shade(f.x0 + 0.1, f.x1 - 0.1, f.z0, f.z1, 0.8); k.at((f.x0 + f.x1) / 2, 0, 2.5, 0, () => {
    k.box(-1.15, 0.33, -0.6, 1.15, 0.4, 0.6, G.oakS, 0.01); for (let i = 0; i < 9; i++) k.box(-1.14 + i * 0.255, 0.4, -0.61, -1.14 + i * 0.255 + 0.245, 0.435, 0.61, G.oakS, 0.006); for (const z of [-0.5, 0.5]) { k.box(-1.18, 0.24, z - 0.04, 1.18, 0.33, z + 0.04, OCHRE, 0.008); for (const x of [-0.72, 0.72]) { k.add(turn([[0.05, -0.05], [0.16, -0.045], [0.19, -0.04], [0.19, -0.03], [0.165, -0.025], [0.165, 0.035], [0.05, 0.05]], 26).rotateX(Math.PI / 2), COAL, x, 0.18, z); k.rod([x, 0.18, z - 0.09], [x, 0.18, z + 0.09], 0.03, GALV, 10); } }
    for (const x of [-1.2, 1.2]) k.box(x - 0.04, 0.22, -0.45, x + 0.04, 0.33, 0.45, RUBBER, 0.02); k.pipe([[1.1, 0.4, -0.52], [1.16, 1.02, -0.52], [1.16, 1.02, 0.52], [1.1, 0.4, 0.52]], 0.02, GALV, 0.12, 10); k.box(1.135, 0.72, -0.24, 1.15, 0.98, 0.24, G.oakS, 0.004); k.print(0.44, 0.22, 420, enamel(BUFF, INK, [['TO THE BAKERY', 0.36, 0.24], ['08.00  EVERY DAY', 0.7, 0.18]]), 1.134, 0.85, 0, -Math.PI / 2, 0, 0, undefined, { r: 0.6 });
    // the folded cloth, a flask and the driver's gloves
    k.box(0.5, 0.435, -0.45, 1.0, 0.49, 0.1, { c: [0.36, 0.085, 0.045], r: 0.96, m: 0, p: 19 }, 0.02); can(k, 0.78, 0.435, 0.36, 0.3); mug(k, 0.62, 0.49, -0.2, [0.05, 0.13, 0.2], 1);
  });
}
/** Rolling stair, for whoever counts the third level. */
function stair(k: Citadel): void {
  const f = FEET.stair, L = 2.1, H = 2.6, n = 10; k.shade(f.x0, f.x1, f.z0, f.z1, 0.6); k.at(f.x0 + 0.1, 0, (f.z0 + f.z1) / 2, 0, () => {
    for (const z of [-0.38, 0.38]) { k.rod([0, 0.1, z], [L, H, z], 0.022, OCHRE, 8); k.rod([L + 0.2, 0.12, z], [L + 0.2, H, z], 0.022, OCHRE, 8); k.rod([0, 0.1, z], [L + 0.2, 0.12, z], 0.018, OCHRE, 8); k.rod([L * 0.5, H * 0.52, z], [L + 0.2, 0.2, z], 0.012, OCHRE, 6); k.pipe([[0.12, 0.2, z], [0.12, 1.05, z], [L, H + 0.95, z], [L + 0.2, H + 0.95, z], [L + 0.2, H, z]], 0.016, GALV, 0.1, 8); for (const x of [0.1, L + 0.1]) { k.add(turn([[0.02, -0.02], [0.075, -0.018], [0.08, 0], [0.075, 0.018], [0.02, 0.02]], 18).rotateX(Math.PI / 2), RUBBER, x, 0.08, z); } }
    for (let i = 0; i < n; i++) { const t = (i + 1) / n; k.box(L * t - 0.13, H * t - 0.03, -0.37, L * t + 0.1, H * t, 0.37, GALV, 0.004); } k.box(L - 0.1, H - 0.03, -0.38, L + 0.22, H, 0.38, GALV, 0.004); k.at(L + 0.05, H, 0.1, 0.3, () => { k.box(-0.11, 0, -0.15, 0.11, 0.012, 0.15, G.oakS, 0.003); k.flat(0.19, 0.26, 300, (g, w, h) => { g.fillStyle = '#eadfbe'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a5240'; for (let i = 0; i < 9; i++) g.fillRect(w * 0.1, h * (0.12 + i * 0.09), w * (0.5 + 0.3 * ((i * 0.61) % 1)), 2); }, 0, 0.0135, 0); });
  });
}
/** Picker's hand cart, half loaded. */
function cart(k: Citadel): void {
  const f = FEET.cart; k.shade(f.x0, f.x1, f.z0, f.z1, 0.7); k.at((f.x0 + f.x1) / 2, 0, (f.z0 + f.z1) / 2, 0, () => {
    k.box(-0.62, 0.2, -0.3, 0.62, 0.24, 0.3, G.oakS, 0.008); k.pipe([[-0.6, 0.2, -0.27], [-0.68, 0.98, -0.27], [-0.68, 0.98, 0.27], [-0.6, 0.2, 0.27]], 0.017, GALV, 0.1, 8); for (const x of [-0.45, 0.45]) for (const z of [-0.24, 0.24]) k.add(turn([[0.02, -0.018], [0.09, -0.016], [0.095, 0], [0.09, 0.016], [0.02, 0.018]], 18).rotateX(Math.PI / 2), RUBBER, x, 0.095, z);
    const s = { c: [0.44, 0.27, 0.13] as const, r: 0.86, m: 0, p: 100 }; for (const [x, y, z, r] of [[-0.3, 0.24, 0, 0.05], [0.12, 0.24, -0.02, -0.03], [-0.27, 0.52, 0.02, -0.1]] as const) k.at(x, y, z, r, () => k.add(new THREE.BoxGeometry(0.38, 0.28, 0.46), s, 0, 0.14, 0)); k.box(0.36, 0.24, -0.2, 0.6, 0.27, 0.12, { c: [0.6, 0.53, 0.4], r: 0.9, m: 0, p: 7 }, 0.01);
  });
}
export const RACK_PIECES: ZoneBuild['PIECES'] = { 'store.racks': { sheet: 2048, build: racks } };
