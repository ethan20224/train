import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, S, circle, plate, rivet, turn, type Surf } from '../bag';
import type { Citadel } from '../citadel/kit';
import { SANS } from '../print';
import type { Draw } from '../rooms/kit';
import { LIFE } from './patterns';

/** Finishes and small parts of the Life Plant: teal enamel over cast iron, copper, brass, limewashed brick. */
export const TEAL: Surf = { c: [0.03, 0.148, 0.19], r: 0.27, m: 0, p: LIFE.cast }, TEAL_PLATE: Surf = { c: [0.028, 0.135, 0.172], r: 0.29, m: 0, p: LIFE.plate }, TEAL_DARK: Surf = { c: [0.013, 0.06, 0.077], r: 0.32, m: 0, p: LIFE.cast }, TILE: Surf = { c: [0.036, 0.15, 0.175], r: 0.15, m: 0, p: LIFE.tile }, GREEN_TILE: Surf = { c: [0.022, 0.085, 0.045], r: 0.14, m: 0, p: LIFE.tile };
export const LIME: Surf = { c: [0.8, 0.735, 0.615], r: 0.88, m: 0, p: LIFE.brick }, PLASTER: Surf = { c: [0.76, 0.7, 0.59], r: 0.86, m: 0, p: PAT.stone }, CREAM: Surf = { c: [0.7, 0.62, 0.46], r: 0.27, m: 0, p: LIFE.cast }, FLOOR: Surf = { c: [0.17, 0.056, 0.037], r: 0.3, m: 0, p: LIFE.floor }, DECK: Surf = { c: [0.17, 0.165, 0.15], r: 0.42, m: 0.7, p: LIFE.checker };
export const COPPER: Surf = { ...S.copper, r: 0.24 }, LAG: Surf = { c: [0.75, 0.36, 0.2], r: 0.27, m: 1, p: LIFE.lagging }, BRASS: Surf = { c: [0.76, 0.5, 0.2], r: 0.25, m: 1, p: PAT.brushed }, STEEL: Surf = { c: [0.55, 0.55, 0.53], r: 0.28, m: 1, p: PAT.brushed }, IRON: Surf = { c: [0.03, 0.036, 0.034], r: 0.4, m: 0.3, p: PAT.paint };

/** Turned body lying along +x (profile [radius, x]) or standing along +y; uv in metres: u along it, v round it. */
export function turned(k: Citadel, pts: readonly P2[], s: Surf, x: number, y: number, z: number, o: { seg?: number; axis?: 'x' | 'y' | 'z'; from?: number; sweep?: number } = {}): void {
  const seg = o.seg ?? 40, g = new THREE.LatheGeometry(pts.map(([r, v]) => new THREE.Vector2(Math.max(r, 1e-4), v)), seg, o.from ?? 0, o.sweep ?? Math.PI * 2), uv = g.getAttribute('uv'), top = Math.max(...pts.map((p) => p[0])), run = [0]; for (let i = 1; i < pts.length; i++) run.push(run[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, run[i % pts.length]!, uv.getX(i) * (o.sweep ?? Math.PI * 2) * top); if (o.axis === 'x') g.rotateZ(-Math.PI / 2); else if (o.axis === 'z') g.rotateX(Math.PI / 2); k.add(g, s, x, y, z, 0, 0, 0, 'keep');
}
/** Disc facing +z whose uv is metres from its middle. */
export function discUv(r: number, seg = 48): THREE.BufferGeometry { const g = new THREE.CircleGeometry(r, seg), p = g.getAttribute('position'), t = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i), p.getY(i)); return g; }
/** Ring of `n` bolt heads (or rivets) about an axis along x, y or z. */
export function ring(k: Citadel, n: number, r: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', s: Surf = STEEL, size = 0.022, a0 = 0): void {
  const id = `bolt${size}${s.c[0].toFixed(2)}`; for (let i = 0; i < n; i++) { const a = a0 + (i * Math.PI * 2) / n, c = Math.cos(a) * r, d = Math.sin(a) * r, [p, q, w] = axis === 'x' ? [0, c, d] : axis === 'y' ? [c, 0, d] : [c, d, 0]; k.many(id, (b) => b.add(turn([[1.15, 0], [1.15, 0.25], [0.95, 0.28], [0.95, 0.95], [0.8, 1.1], [0, 1.1]], 6).rotateX(Math.PI / 2).scale(size, size, size), s), x + p, y + q, z + w, axis === 'x' ? Math.PI / 2 : 0, [1, 1, 1], axis === 'y' ? -Math.PI / 2 : 0); }
}
/** A line of rivets from a to b on a face looking along `ry`. */
export function rivets(k: Citadel, a: readonly [number, number, number], b: readonly [number, number, number], pitch: number, ry: number, s: Surf, r = 0.016): void { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(l / pitch)); for (let i = 0; i <= n; i++) k.many(`rivet${r}${s.c[1].toFixed(3)}`, (q) => q.add(rivet(r), s), a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, a[2] + ((b[2] - a[2]) * i) / n, ry); }
/** Pair of flanges with bolts where two lengths of pipe meet. `d`: which way the pipe runs. */
export function flange(k: Citadel, x: number, y: number, z: number, r: number, d: 'x' | 'y' | 'z', s: Surf = BRASS): void { const w = r * 1.42; for (const q of [-1, 1]) turned(k, [[r * 0.98, q * 0.004], [w, q * 0.004], [w, q * 0.034], [r * 1.12, q * 0.042], [r * 1.04, q * 0.075], [r * 0.98, q * 0.08]], s, x, y, z, { axis: d, seg: 28 }); ring(k, r > 0.12 ? 10 : 6, r * 1.24, d === 'x' ? x + 0.032 : x, d === 'y' ? y + 0.032 : y, d === 'z' ? z + 0.032 : z, d, STEEL, Math.max(0.012, r * 0.09)); }
/** Cast stand with a splayed foot under something round lying along x. */
export function saddle(k: Citadel, x: number, z: number, r: number, y: number, w = 0.2, s: Surf = TEAL): void {
  const a: P2[] = [[-r * 1.02, 0], [r * 1.02, 0], [r * 1.02, 0.06], [r * 0.82, 0.14], [r * 0.74, y - r * 0.62]]; for (let i = 0; i <= 10; i++) { const t = -0.66 + (1.32 * i) / 10; a.push([-r * 1.01 * Math.sin(t), y - r * 1.01 * Math.cos(t)]); } a.push([-r * 0.74, y - r * 0.62], [-r * 0.82, 0.14], [-r * 1.02, 0.06]); k.add(plate(a, w, 0.012, r > 0.45 ? [circle(0, (y - r) * 0.5 + 0.03, Math.min(0.11, (y - r) * 0.26), 18)] : []).rotateY(Math.PI / 2), s, x - w / 2, 0, z);
}
/** Enamel sign: ground, a rule, a line of capitals and a smaller one. */
export const sign = (s: string, sub = '', o: { bg?: string; fg?: string; at?: number } = {}): Draw => (g, w, h) => {
  const fg = o.fg ?? '#f0e4c4'; g.fillStyle = o.bg ?? '#0f3f44'; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = Math.max(1.5, h * 0.02); g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86); const put = (t: string, y: number, px: number, wt: number, sp: number): void => { let p = px; const set = (): void => { g.font = `${wt} ${p}px ${SANS}`; g.letterSpacing = `${p * sp}px`; }; set(); const m = g.measureText(t).width; if (m > w * 0.84) { p *= (w * 0.84) / m; set(); } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(t, w / 2 + (p * sp) / 2, y); g.letterSpacing = '0px'; };
  if (sub) { put(s, h * (o.at ?? 0.4), h * 0.4, 600, 0.08); put(sub, h * 0.76, h * 0.17, 500, 0.08); } else put(s, h * 0.53, h * 0.52, 600, 0.1);
};
/** Brass plate with a heading and lines of small type, for whoever stops to read. */
export const plaque = (head: string, lines: readonly string[]): Draw => (g, w, h) => {
  const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#caa45a'); l.addColorStop(0.5, '#e0c07c'); l.addColorStop(1, '#b98f47'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a3310'; g.lineWidth = h * 0.012; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9); g.fillStyle = '#33220a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const put = (t: string, y: number, px: number, wt: number, sp: number): void => { g.font = `${wt} ${px}px ${SANS}`; g.letterSpacing = `${px * sp}px`; g.fillText(t, w / 2, y, w * 0.87); g.letterSpacing = '0px'; }; if (lines.length === 1) { put(head, h * 0.33, h * 0.27, 700, 0.12); put(lines[0]!, h * 0.7, h * 0.21, 500, 0.02); return; } put(head, h * 0.2, h * 0.14, 700, 0.12); g.fillRect(w * 0.35, h * 0.3, w * 0.3, 1.5); const step = Math.min(0.17, 0.58 / lines.length), y0 = 0.62 - (step * (lines.length - 1)) / 2; lines.forEach((t, i) => put(t, h * (y0 + step * i), h * Math.min(0.105, step * 0.68), 500, 0.02));
};
/** A plaque (or any small enamel) on the plane z = 0, on four screws. */
export function mounted(k: Citadel, w: number, h: number, ppm: number, draw: Draw, x: number, y: number, z = 0, frame: Surf = BRASS, gloss = 0.34): void { k.box(x - w / 2 - 0.012, y - h / 2 - 0.012, z, x + w / 2 + 0.012, y + h / 2 + 0.012, z + 0.014, frame, 0.005); k.print(w, h, ppm, draw, x, y, z + 0.0152, 0, 0, 0, undefined, { r: gloss, m: 0 }); for (const a of [-1, 1]) for (const b of [-1, 1]) k.many('plateScrew', (q) => q.add(turn([[0.006, 0], [0.006, 0.002], [0, 0.003]], 8).rotateX(Math.PI / 2), STEEL), x + a * (w / 2 - 0.02), y + b * (h / 2 - 0.02), z + 0.0155); }
