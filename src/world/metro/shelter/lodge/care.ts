import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, block, plate, rod, tint, type Surf } from '../bag';
import { patch } from '../citadel/kit';
import { FURN, ROOMS } from '../plan';
import { stand } from '../rooms/entrance';
import { F, rug, type P3 } from '../rooms/kit';
import { bottle, candle, drape, folded, plant, wheel, wool } from '../rooms/props';
import { onWall } from '../rooms/shell';
import * as services from '../rooms/services';
import { D, G, LAMP, MOOD } from './finish';
import { dress, sconce, type Lodge } from './kit';
import { MORE } from './patterns';
import { curtain, hangingPlant } from './props';

export const SEA = rug('#8fa9b0', '#e9e4d2', '#8a4a2c', '#3f5a63');
const WATER: Surf = { c: [0.16, 0.36, 0.36], r: 0.05, m: 0, p: MORE.water };
/** Oval tub of cedar staves in copper hoops, `a` by `b` half axes, full of hot spring water. Stands on the origin. */
function tub(k: Lodge, a: number, b: number, h: number): void {
  k.shade(-a, a, -b, b, 0.8); const n = 44, at = (i: number, q: number, y: number): P3 => { const t = (i / n) * Math.PI * 2; return [a * q * Math.cos(t), y, b * q * Math.sin(t)]; }, lean = (y: number): number => 0.93 + 0.07 * (y / h);
  for (let i = 0; i < n; i++) { const c = tint(D.cedarS, 0.8 + 0.42 * Math.abs(Math.sin(i * 2.7))), g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], e = 0.04, rows = [[1, 0], [1, h - 0.014], [0.985, h], [0.955, h], [0.94, h - 0.014], [0.94, 0.1]] as const; // outside, eased top, inside
    for (let j = 0; j + 1 < rows.length; j++) { const [q0, y0] = rows[j]!, [q1, y1] = rows[j + 1]!, A = at(i + e, q0 * lean(y0), y0), B = at(i + 1 - e, q0 * lean(y0), y0), C = at(i + 1 - e, q1 * lean(y1), y1), E = at(i + e, q1 * lean(y1), y1); pos.push(...A, ...B, ...C, ...A, ...C, ...E); uv.push(y0, 0, y0, 0.13, y1 + j * 0.05, 0.13, y0, 0, y1 + j * 0.05, 0.13, y1 + j * 0.05, 0); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map((v, q) => (q % 2 ? v + i * 0.37 : v + i * 1.3)), 2)); g.computeVertexNormals(); k.add(g, c, 0, 0, 0, 0, 0, 0, 'keep'); }
  patch(k, 44, 1, (u, v) => { const t = u * Math.PI * 2, q = lean(v * h) * 0.99; return [a * q * Math.cos(t), v * (h - 0.02), b * q * Math.sin(t)]; }, tint(D.cedarS, 0.25)); // the dark between the staves
  for (const y of [0.1, h * 0.52, h - 0.12]) for (let i = 0; i < n; i++) { const q = lean(y) * 1.008; k.add(rod(at(i, q, y), at(i + 1, q, y), 0.014, 8), S.copper); }
  const g = new THREE.CircleGeometry(1, 44).rotateX(-Math.PI / 2), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) { p.setXYZ(i, p.getX(i) * a * 0.935, 0, p.getZ(i) * b * 0.935); uv.setXY(i, p.getX(i) * 0.8, p.getZ(i) * 0.8); } k.add(g, WATER, 0, h - 0.13, 0, 0, 0, 0, 'keep');
}
/** Showers, basins, and the tub: the reason people volunteer for the night shift. */
export function wash(k: Lodge): void {
  const P = FURN.wash, B = P.showers; k.mood = MOOD.care; const r = ROOMS.wash; k.skip = (x, z) => Math.abs(z - B.z0) < 0.01 && (Math.abs(x - (B.x0 + B.x1) / 2) < 0.01 || x === r.x0); services.wash(k); delete k.skip; dress(k, 'wash');
  stand(k, B, 'n', (w, d) => {
    // two showers behind a curved wall of tile
    const L = -w / 2, m = L + 2.28, p = 1.14; k.box(L, 0, 0, m, 0.07, d - 0.05, tint(D.paleTile, 0.7), 0.012); k.pipe([[L, 2.32, 0.08], [m, 2.32, 0.08]], 0.026, S.copper);
    for (const x of [L + p, m]) { const o: P2[] = [[0, 0], [d - 0.16, 0]]; for (let i = 0; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2); o.push([d - 0.16 - 0.5 + 0.5 * Math.cos(t), 1.5 + 0.5 * Math.sin(t)]); } o.push([0, 2.0]); k.add(plate(o, 0.1, 0.016).rotateY(-Math.PI / 2), D.paleTile, x + 0.05, 0, 0); }
    for (let i = 0; i < 2; i++) { const x = L + (i + 0.5) * p; k.pipe([[x, 2.32, 0.08], [x, 2.32, 0.46], [x, 2.22, 0.52]], 0.014, S.copper, 0.08); k.turn([[0.016, 0.06], [0.03, 0.045], [0.11, 0.015], [0.115, 0], [0, 0.003]], G.brass, x, 2.14, 0.52, 22, 0.25); k.pipe([[x + 0.22, 2.32, 0.08], [x + 0.22, 1.2, 0.05]], 0.012, S.copper); wheel(k, x + 0.22, 1.15, 0.09, 0.05, i ? S.enamelRed : S.glossBlue); k.box(x - 0.38, 1.2, 0, x - 0.1, 1.22, 0.12, D.cedarS); bottle(k, x - 0.3, 1.22, 0.06, [0.16, 0.3, 0.34], 0.7); k.box(x - 0.43, 0.075, 0.25, x + 0.43, 0.105, 1.25, D.cedar); k.at(x - p / 2 + 0.07, 1.98, d - 0.1, 0, () => curtain(k, p - 0.14, 1.84, i ? 0.24 : 0.8, i ? { ...D.oatWool, p: G.linenCloth.p } : { ...G.linenCloth, c: [0.42, 0.52, 0.55] }, { seed: i + 3, hem: D.cedarS, from: i ? 'r' : 'l' })); }
    // the tub in its corner: spout from the wall, a step, a board across it, candles
    const c = m + (w / 2 - m) / 2 + 0.02; k.box(m + 0.08, 0, 0, w / 2, 0.05, d, D.cedar, 0.01); k.at(c, 0.05, d / 2 + 0.02, 0, () => { tub(k, 1.34, 0.7, 0.76); k.add(block(-0.44, 0.765, -0.72, -0.16, 0.795, 0.72, 0.01), D.cedar); folded(k, -0.3, 0.795, 0.3, 0.24, 0.2, 2, S.linen); bottle(k, -0.36, 0.795, -0.1, [0.2, 0.3, 0.12], 0.8); candle(k, -0.24, 0.795, -0.3, 0.09); k.add(new THREE.SphereGeometry(0.034, 12, 8).scale(1.4, 0.55, 1), { c: [0.72, 0.62, 0.42], r: 0.5, m: 0 }, -0.28, 0.815, 0.06); });
    k.pipe([[c + 0.72, 1.32, 0], [c + 0.72, 1.32, 0.24], [c + 0.72, 1.14, 0.36]], 0.03, S.copper, 0.1, 12); k.rod([c + 0.72, 1.15, 0.36], [c + 0.72, 0.72, 0.365], 0.012, { c: [0.55, 0.66, 0.66], r: 0.1, m: 0, e: 0.12 }, 8); for (const [q, s] of [[-0.18, S.enamelRed], [0.18, S.glossBlue]] as const) wheel(k, c + 0.72 + q, 1.36, 0.1, 0.055, s);
    k.box(m + 0.14, 1.5, 0, w / 2 - 0.1, 1.53, 0.17, D.cedar); for (let i = 0; i < 5; i++) { const x = m + 0.35 + i * 0.5; if (i % 2) candle(k, x, 1.53, 0.08, 0.1 + 0.03 * i); else plant(k, x, 1.53, 0.08, 0.26 + 0.04 * i, i % 3, G.cream); }
    k.print(1.3, 0.2, 330, (g, W, H) => { g.fillStyle = '#6d3a22'; g.fillRect(0, 0, W, H); g.strokeStyle = '#e8d6b0'; g.lineWidth = H * 0.03; g.strokeRect(H * 0.1, H * 0.1, W - H * 0.2, H * 0.8); g.font = `italic 700 ${H * 0.42}px "Baskerville", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f3e6c4'; g.fillText('Twenty minutes. Nobody will knock.', W / 2, H * 0.54, W * 0.88); }, c, 2.06, 0.012); k.glow(3.2, 2.2, c, 1.6, 0.014, 0.42);
    k.lamp(c, 1.75, 0.55, 3.4, { reach: 3.2, color: LAMP }); k.glows.push({ a: k.world(c, 0.95, d / 2), color: [1, 0.66, 0.36], power: 2.4, reach: 2.6 });
  });
  onWall(k, 'wash', 'w', (sg) => { for (const z of [12.6, 17.35]) k.at(sg * z, 0, 0, 0, () => sconce(k, 0, 1.78)); }); k.flat(1.5, 0.9, 110, SEA, 54.4, F + 0.008, 14.3, Math.PI / 2); k.at(57.25, F + 2.06, 13.2, 0, () => plant(k, 0, 0, 0, 0.4, 0, G.cream)); k.at(55.0, F + 3.1, 17.1, 0, () => hangingPlant(k, 0.9)); k.at(55.75, F, 12.35, 0, () => { k.turn([[0.17, 0], [0.19, 0.02], [0.2, 0.4], [0.21, 0.42], [0.19, 0.42]], D.cedarV, 0, 0, 0, 20); k.at(-0.06, 0.4, 0.1, 0, () => drape(k, 0.24, 0.34, 1.5, 0.02, S.linen, { seed: 5, hem: wool(1) })); });
}
