import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, plate, rivet, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, WHITE, archway, bend, block2, mould, patch, roll, type Citadel, type V } from '../citadel/kit';
import { DAY_PANEL } from '../daylight/panel';
import { G, LAMP } from '../lodge/finish';
import { drawEmblem, text } from '../print';
import { BRONZE } from './pool';
import { clock } from '../rooms/command';
import type { Draw, P3 } from '../rooms/kit';
import { LOCK } from './patterns';
import { DOORS, F, GLASS, HALLS, VAULT } from './plan';
import { AXIS, LIGHT, LH, LX, RIBS, crossX, crossY, groin, vaultAt, vaultIn, vaultLen, vaultY } from './shape';

/** Overhead and around: the long tiled vault with its ribs and rows of day panels, the vault that crosses it over the landing, the two gables, and the steel of the glass wall between clean and dirty. */
export const TILE: Surf = { c: [0.76, 0.73, 0.66], r: 0.3, m: 0, p: LOCK.vault }, RIB: Surf = { c: [0.76, 0.72, 0.645], r: 0.7, m: 0, p: 2 }, PANELS: Surf = { ...SAGE, c: [0.2, 0.275, 0.19], r: 0.32, p: LOCK.panel };
const X0 = VAULT.x0, X1 = VAULT.x1, Q = Math.PI / 2, land = HALLS.landing;

export function vault(k: Citadel): void {
  k.mood = { ambient: [0.62, 0.56, 0.46], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.8 }; k.lamps.push(LIGHT.skyS, LIGHT.skyN, LIGHT.skyL, LIGHT.coveS, LIGHT.coveN, LIGHT.liftS, LIGHT.liftN);
  const skin = (x0: number, x1: number, a0: number, a1: number): void => patch(k, Math.max(1, Math.round((x1 - x0) / 7)), 22, (u, v) => { const [z, y] = vaultAt(a0 + (a1 - a0) * v); return [x0 + (x1 - x0) * u, F + y, z]; }, TILE, (u, v) => [x0 + (x1 - x0) * u, vaultLen(a0 + (a1 - a0) * v)]);
  skin(X0, X1, 0, Q); skin(land.x1, X1, Q, Math.PI);
  // over the landing: the long vault as far as the groin, the crossing one from there to the north wall
  const nx = 40, top = vaultLen(Q); patch(k, nx, 16, (u, v) => { const g = groin(Math.PI * u), z = AXIS + (g[2] - AXIS) * v; return [g[0], F + vaultY(z), z]; }, TILE, (u, v) => { const g = groin(Math.PI * u); return [g[0], top + (g[2] - AXIS) * v * 1.12]; });
  const cl = [0]; for (let i = 1; i <= nx; i++) { const a = groin((Math.PI * (i - 1)) / nx), b = groin((Math.PI * i) / nx); cl.push(cl[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  patch(k, nx, 8, (u, v) => { const g = groin(Math.PI * u); return [g[0], g[1], g[2] + (VAULT.z1 - g[2]) * v]; }, TILE, (u, v) => { const g = groin(Math.PI * u); return [g[2] + (VAULT.z1 - g[2]) * v, cl[Math.round(u * nx)]!]; });
  const gp = Array.from({ length: 57 }, (_, i) => groin(0.02 + ((Math.PI - 0.04) * i) / 56)), down = (i: number): V => { const [x, , z] = gp[i]!, e = 0.02, c = (crossY(Math.min(land.x1 - 0.01, x + e)) - crossY(Math.max(land.x0 + 0.01, x - e))) / (2 * e), m = (vaultY(z + e) - vaultY(z - e)) / (2 * e), l1 = Math.hypot(c, 1), l2 = Math.hypot(m, 1), v = [c / l1, -1 / l1 - 1 / l2, m / l2], l = Math.hypot(v[0]!, v[1]!, v[2]!); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
  const side = (i: number): V => { const a = gp[Math.max(0, i - 1)]!, b = gp[Math.min(56, i + 1)]!, t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new THREE.Vector3(...down(i)).cross(t); return [s.x, s.y, s.z]; }; mould(k, gp, down, side, roll(0.13, 10), RIB);

  // ribs: a flat band of plaster with a steel line let into it, each standing on a corbel
  const rib = (x: number, a0: number, a1: number): void => {
    const n = Math.round((a1 - a0) / (Math.PI / 44)), p = Array.from({ length: n + 1 }, (_, i): V => { const [z, y] = vaultAt(a0 + ((a1 - a0) * i) / n); return [x, F + y, z]; }), out = (i: number): V => { const [z, y] = vaultIn(a0 + ((a1 - a0) * i) / n); return [0, y, z]; };
    mould(k, p, out, () => [1, 0, 0], block2(0.46, 0.27, 0.05), RIB); mould(k, p, out, () => [1, 0, 0], [[-0.055, 0.2], [-0.055, 0.31], [-0.045, 0.32], [0.045, 0.32], [0.055, 0.31], [0.055, 0.2]], SAGE); for (const s of [-1, 1]) mould(k, p, out, () => [1, 0, 0], [[s * 0.33 - 0.07, -0.01], [s * 0.33 - 0.05, 0.075], [s * 0.33 + 0.05, 0.075], [s * 0.33 + 0.07, -0.01]], RIB);
  };
  const corbel = (x: number, z: number, d: 1 | -1): void => k.at(x, F + VAULT.spring, z, d > 0 ? 0 : Math.PI, () => { k.add(new THREE.LatheGeometry([[0, -0.95], [0.05, -0.93], [0.07, -0.86], [0.05, -0.8], [0.11, -0.66], [0.2, -0.42], [0.3, -0.2], [0.33, -0.12], [0.33, 0], [0, 0]].map(([r, y]) => new THREE.Vector2(Math.max(r!, 1e-4), y!)), 18, -Q, Math.PI), RIB); k.box(-0.38, -0.02, 0, 0.38, 0.1, 0.36, RIB, 0.02); k.add(new THREE.SphereGeometry(0.055, 14, 10), G.brass, 0, -0.98, 0.03); });
  for (const x of RIBS) { rib(x, 0, Q); corbel(x, VAULT.z0, 1); if (x > land.x1) { rib(x, Q, Math.PI); corbel(x, VAULT.z1, -1); } else { let g = Q; while (g < Math.PI && vaultAt(g)[0] < groinOf(x)) g += 0.01; rib(x, Q, g); } }
  for (const [a, b] of [[X0, X0 + 0.24], [X1 - 0.24, X1]] as const) { const p = Array.from({ length: 45 }, (_, i): V => { const [z, y] = vaultAt((Math.PI * i) / 44); return [(a + b) / 2, F + y, z]; }); mould(k, p, (i) => { const [z, y] = vaultIn((Math.PI * i) / 44); return [0, y, z]; }, () => [1, 0, 0], block2(0.26, 0.2, 0.04), RIB); }
  mould(k, Array.from({ length: 45 }, (_, i): V => { const x = crossX((Math.PI * i) / 44); return [x, F + crossY(x), VAULT.z1 - 0.1]; }), (i) => { const a = (Math.PI * i) / 44, p = crossX(Math.max(0, a - 0.02)), q = crossX(Math.min(Math.PI, a + 0.02)), dx = q - p, dy = crossY(q) - crossY(p), l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l, 0]; }, () => [0, 0, 1], block2(0.24, 0.18, 0.04), RIB);

  // the day: a panel in every bay on both sides, a big round one over the landing
  const lantern = (x: number, a0: number, a1: number): void => {
    const n = 12, half = 0.24, L = vaultLen(a1) - vaultLen(a0), at = (v: number, w: number, d: number): V => { const a = a0 + (a1 - a0) * v, [z, y] = vaultAt(a), [nz, ny] = vaultIn(a); return [x + w, F + y + ny * d, z + nz * d]; }, line = Array.from({ length: n + 1 }, (_, i) => i / n), out = (i: number): V => { const [nz, ny] = vaultIn(a0 + (a1 - a0) * (i / n)); return [0, ny, nz]; };
    const m = 6; patch(k, m, n, (u, v) => { const q = -1 + 2 * u; return at(v, half * q, 0.16 + 0.1 * Math.sqrt(Math.max(0, 1 - q * q))); }, { c: [half, L / 2, 3.5], r: 0.3, m: 0, p: DAY_PANEL }, (u, v) => [half * (-1 + 2 * u), L * (v - 0.5)]); // opal, bowed like the vault
    for (const s of [-1, 1]) { mould(k, line.map((v) => at(v, s * (half + 0.045), 0.02)), out, () => [1, 0, 0], block2(0.09, 0.2, 0.03), RIB); mould(k, line.map((v) => at(v, s * (half + 0.012), 0.06)), out, () => [1, 0, 0], block2(0.022, 0.13, 0.006), G.brass); }
    for (const v of [0, 0.25, 0.5, 0.75, 1]) k.rod(at(v, -half - 0.08, 0.19), at(v, half + 0.08, 0.19), v % 1 ? 0.012 : 0.03, G.brass, 8);
  };
  for (let i = 0; i < 12; i++) { const x = X0 + VAULT.bay * (i + 0.5); lantern(x, 0.7, 1.3); if (x > land.x1 + 0.6) lantern(x, Math.PI - 1.3, Math.PI - 0.7); }
  k.at(LX, F + VAULT.cross - 0.03, 52.6, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(Q), () => { oculus(k, 1.9); }));
  for (const [x, ry] of [[X0 + 0.02, Q], [X1 - 0.02, -Q]] as const) k.at(x, F + 9.15, AXIS, ry, () => oculus(k, 1.25));

  // cornice with a warm line on it, along both long walls
  for (const [z, d, a, b] of [[VAULT.z0, 1, X0, X1], [VAULT.z1, -1, land.x1, X1]] as const) {
    mould(k, [[a, F + VAULT.spring - 0.1, z], [b, F + VAULT.spring - 0.1, z]], () => [0, 0, d], () => [0, 1, 0], [[-0.22, 0], [-0.2, 0.06], [-0.1, 0.1], [-0.02, 0.24], [0.06, 0.28], [0.1, 0.28], [0.1, 0.22], [0.03, 0.2], [0.02, 0]], RIB); k.box(a, F + VAULT.spring - 0.045, z + d * 0.06, b, F + VAULT.spring - 0.02, z + d * 0.2, { c: LAMP, r: 0.5, m: 0, e: 3.2 }, 0.004);
  }
  // north wall over the landing, round the mouth of the Deep Way
  { const p: P2[] = [[-LH, 0]]; for (let i = 0; i <= 40; i++) { const x = crossX((Math.PI * i) / 40); p.push([x - LX, crossY(x)]); } p.push([LH, 0]); const y = 6.56, h = 1.3, m: P2[] = [[-h, y]]; for (let i = 0; i <= 18; i++) { const a = Math.PI * (1 - i / 18); m.push([h * Math.cos(a), y + 1.45 + 1.1 * Math.sin(a)]); } m.push([h, y]); const sh = new THREE.Shape(p.map(([x, v]) => new THREE.Vector2(-x, v))); sh.holes.push(new THREE.Path(m.map(([x, v]) => new THREE.Vector2(-(x + 66.4 - LX), v)))); k.at(LX, F, VAULT.z1, Math.PI, () => { k.add(new THREE.ShapeGeometry(sh, 4), WHITE, 0, 0, 0, 0, 0, 0, 'keep'); const c = m.map(([x, v]): V => [-(x + 66.4 - LX), v, 0]); mould(k, c, () => [0, 0, 1], (i) => { const a = c[Math.max(0, i - 1)]!, b = c[Math.min(c.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0]; }, block2(0.3, 0.09, 0.02), RIB); }); }
  // on that wall, for whoever comes down the stair: where they are
  k.at(73.2, F, VAULT.z1, Math.PI, () => { k.print(1.5, 1.5, 200, emblem('#5a6e55'), 0, 8.15, 0.012, 0, 0, 0, undefined, { r: 0.6 }); k.print(5.0, 0.5, 200, letters('MERIDIAN DEEP'), 0, 6.95, 0.012, 0, 0, 0, undefined, { r: 0.6 }); k.print(4.6, 0.24, 240, letters('SHELTER No. 7   SEVENTY-TWO METRES DOWN', '#7b6b48'), 0, 6.5, 0.012, 0, 0, 0, undefined, { r: 0.6 }); });
  gable(k, 'w'); gable(k, 'e'); screen(k);
}
const groinOf = (x: number): number => { let a = AXIS, b: number = VAULT.z1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (vaultY(m) > crossY(x)) a = m; else b = m; } return a; };
/** Round light with a steel frame, facing +z. */
function oculus(k: Citadel, r: number): void {
  k.add(new THREE.CircleGeometry(r, 48), { c: [r, r, 3.0], r: 0.3, m: 0, p: DAY_PANEL }, 0, 0, 0.05, 0, 0, 0, 'keep'); k.add(new THREE.TorusGeometry(r + 0.06, 0.1, 10, 56), RIB, 0, 0, 0.02); k.add(new THREE.TorusGeometry(r, 0.03, 8, 56), STEEL, 0, 0, 0.07); k.add(new THREE.TorusGeometry(r * 0.42, 0.018, 6, 40), STEEL, 0, 0, 0.07); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; k.rod([r * 0.42 * Math.cos(a), r * 0.42 * Math.sin(a), 0.07], [r * Math.cos(a), r * Math.sin(a), 0.07], 0.012, STEEL, 6); }
}
/** End wall of the hall: plaster over a band of sage panels, the street's arch in it, a clock and the round light above. */
function gable(k: Citadel, s: 'w' | 'e'): void {
  const x = s === 'w' ? X0 : X1, ry = s === 'w' ? Q : -Q, sg = s === 'w' ? -1 : 1, at = 42.4, u = sg * (at - AXIS), w = 3, h = 3.1, d = 1.35, H = HALLS.concourse; void H;
  k.at(x, F, AXIS, ry, () => {
    const p: P2[] = [[-12, d]]; for (let i = 0; i <= 48; i++) { const [z, y] = vaultAt((Math.PI * i) / 48); p.push([(z - AXIS), y]); } p.push([12, d]); const sh = new THREE.Shape([...p, [u + w / 2, d], [u + w / 2, h], [u - w / 2, h], [u - w / 2, d]].map(([a, b]) => new THREE.Vector2(a!, b!))); k.add(new THREE.ShapeGeometry(sh, 4), WHITE, 0, 0, 0, 0, 0, 0, 'keep');
    for (const [a, b] of [[-12, u - w / 2], [u + w / 2, 12]] as const) { k.face([a, 0, 0], [b, 0, 0], [b, d, 0], [a, d, 0], PANELS, a); k.box(a, 0, 0, b, 0.16, 0.03, SAGE_DARK, 0.006); k.box(a, d - 0.02, 0, b, d + 0.035, 0.045, STEEL, 0.006); }
    k.at(u, 0, 0, 0, () => { archway(k, w, h, 0.32, { wall: WHITE, lining: PANELS, trim: RIB, trimW: 0.26, trimD: 0.09, foot: SAGE_DARK, floor: { c: [0.6, 0.56, 0.48], r: 0.3, m: 0, p: LOCK.terrazzo } });
      k.print(3.4, 0.42, 260, name(s === 'w' ? 'Main Street' : 'East Street', s === 'w' ? 'THE SQUARE   CANTEEN   BUNKS   THE TOWER' : 'LIBRARY   PICTURE HOUSE   VAULT OF THE CITY'), 0, 3.72, 0.03, 0, 0, 0, undefined, { r: 0.4 }); for (const q of [-1, 1]) k.box(-1.76, 3.72 + q * 0.235 - 0.02, 0, 1.76, 3.72 + q * 0.235 + 0.02, 0.05, G.brass, 0.005); k.glow(4.4, 1.5, 0, 3.8, 0.02, 0.35); });
    if (s === 'w') k.at(u, 5.55, 0.02, 0, () => { k.add(new THREE.CylinderGeometry(1.02, 1.06, 0.12, 56).rotateX(Q), SAGE_DARK, 0, 0, 0.05); k.add(new THREE.CircleGeometry(0.94, 48), { c: [1, 0.9, 0.74], r: 0.4, m: 0, e: 0.62 }, 0, 0, 0.112); k.add(new THREE.TorusGeometry(0.98, 0.05, 10, 56), G.brass, 0, 0, 0.1); k.at(0, 0, 0.085, 0, () => clock(k, 0, 0, 0.9, 6, 52, 'MERIDIAN DEEP')); });
    else k.print(7.2, 1.0, 170, letters('THE GREAT LOCK'), 39.4 - AXIS, 6.0, 0.012, 0, 0, 0, undefined, { r: 0.5 });
  });
}
export const name = (s: string, sub: string): Draw => (g, w, h) => { g.fillStyle = '#2c3d2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#efe3c2'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${h * 0.5}px "Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif`; g.letterSpacing = `${h * 0.05}px`; g.fillText(s, w / 2, h * (sub ? 0.38 : 0.53), w * 0.9); if (sub) { g.font = `500 ${h * 0.19}px "Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif`; g.letterSpacing = `${h * 0.035}px`; g.fillStyle = '#c9d3b4'; g.fillText(sub, w / 2, h * 0.78, w * 0.92); } g.letterSpacing = '0px'; };
export const letters = (s: string, color = '#5a6e55'): Draw => (g, w, h) => { g.font = `600 ${h * 0.62}px "Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif`; g.letterSpacing = `${h * 0.12}px`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, w / 2, h * 0.52, w * 0.96); g.letterSpacing = '0px'; };
export const emblem = (color = '#d9b36a'): Draw => (g, w, h) => drawEmblem(g, w / 2, h / 2, h * 0.44, color);

/** The glass wall's steel: tall sage posts on the ribs' lines, slimmer ones between, three rails and a row of round heads under the crown. */
function screen(k: Citadel): void {
  const z = (GLASS[0]! + GLASS[1]!) / 2, top = 11.5, half = VAULT.bay / 2, n = 24, y = (v: number): number => F + v, out = DOORS.out, d6 = DOORS.d6;
  const inDoor = (x: number): boolean => Math.abs(x - out.at) < out.w / 2 + 0.05 || Math.abs(x - d6.at) < d6.w / 2 + 0.05;
  for (let i = 0; i <= n; i++) { const x = X0 + half * i, main = i % 2 === 0, w = main ? 0.075 : 0.04, y0 = inDoor(x) ? 2.62 : 0; if (i === 0 || i === n) { k.box(x + (i ? -0.1 : 0), y(0), z - 0.14, x + (i ? 0 : 0.1), y(top), z + 0.14, SAGE_DARK, 0.012); continue; }
    // a spine of steel through both leaves, a pressure plate of bronze over each, bolts down the plates
    k.box(x - w * 0.55, y(y0), z - 0.13, x + w * 0.55, y(top), z + 0.13, SAGE_DARK, 0.006); for (const s of [-1, 1]) { k.box(x - w, y(y0), z + s * 0.118 - 0.013, x + w, y(top), z + s * 0.118 + 0.013, BRONZE, 0.008); k.box(x - w * 0.42, y(y0), z + s * 0.14 - 0.014, x + w * 0.42, y(top), z + s * 0.14 + 0.014, main ? BRONZE : SAGE, 0.007); for (let v = y0 + 0.5; v < (main ? 8.2 : 5.4); v += 0.62) k.many('plateBolt', (b) => b.add(rivet(0.019), G.brass), x + (main ? w * 0.72 : 0), y(v), z + s * (main ? 0.131 : 0.154), s > 0 ? 0 : Math.PI); if (main) { for (let v = y0 + 0.5; v < 8.2; v += 0.62) k.many('plateBolt', (b) => b.add(rivet(0.019), G.brass), x - w * 0.72, y(v), z + s * 0.131, s > 0 ? 0 : Math.PI); k.box(x - 0.12, y(y0), z + s * 0.165 - 0.028, x + 0.12, y(y0 + 0.34), z + s * 0.165 + 0.028, BRONZE, 0.01); } } }
  for (const [v, t] of [[2.62, 0.05], [5.6, 0.07], [8.4, 0.045]] as const) { k.box(X0, y(v) - t * 0.6, z - 0.12, X1, y(v) + t * 0.6, z + 0.12, SAGE_DARK, 0.006); for (const s of [-1, 1]) k.box(X0, y(v) - t, z + s * 0.12 - 0.013, X1, y(v) + t, z + s * 0.12 + 0.013, BRONZE, 0.008); } k.box(X0, y(top) - 0.05, z - 0.16, X1, y(11.85), z + 0.16, RIB, 0.02);
  // the thick edges of the glass, green the way thick glass is, and a slim warm line in the gap at the foot and at the head
  for (const s of [-1, 1]) for (const v of [0.262, 2.55, 2.69]) k.box(X0, y(v) - 0.008, z + s * 0.095 - 0.016, X1, y(v) + 0.008, z + s * 0.095 + 0.016, { c: [0.09, 0.3, 0.2], r: 0.12, m: 0, e: 0.14 }, 0.002); for (const v of [0.246, 2.545]) k.box(X0, y(v), z - 0.02, X1, y(v) + 0.016, z + 0.02, { c: LAMP, r: 0.5, m: 0, e: 2.7 }, 0.003);
  for (const [x, s] of [[70.3, -1], [91.3, -1], [71.95, 1]] as const) k.at(x, F + 1.32, z + s * 0.118, s > 0 ? 0 : Math.PI, () => { k.box(-0.3, -0.085, 0, 0.3, 0.085, 0.012, G.brass, 0.005); k.print(0.56, 0.14, 500, (g, W, H) => { g.fillStyle = '#b08d4a'; g.fillRect(0, 0, W, H); text(g, 'ARMOURED GLASS', W / 2, H * 0.34, H * 0.34, '#3a2a10', { spacing: 0.14, max: W * 0.92 }); text(g, 'TWO LEAVES', W / 2, H * 0.72, H * 0.24, '#3a2a10', { spacing: 0.24, max: W * 0.8 }); }, 0, 0, 0.0135, 0, 0, 0, 'armoured', { r: 0.34, m: 0.6 }); });
  for (let i = 0; i < n; i++) { const c = X0 + half * (i + 0.5), r = half / 2 - 0.05; k.add(new THREE.TorusGeometry(r, 0.032, 6, 20, Math.PI), SAGE, c, y(top - 0.12 - r), z); k.add(plate([[-r - 0.05, 0], ...Array.from({ length: 13 }, (_, q): P2 => [-r * Math.cos((Math.PI * q) / 12), r * Math.sin((Math.PI * q) / 12)]), [r + 0.05, 0], [r + 0.05, r + 0.13], [-r - 0.05, r + 0.13]], 0.02, 0), SAGE, c, y(top - 0.12 - r), z - 0.01); }
  // kerb, open at the two doors; the doors' own frames
  let a: number = X0; for (const [p, q] of [[out.at - out.w / 2 - 0.06, out.at + out.w / 2 + 0.06], [d6.at - d6.w / 2 - 0.1, d6.at + d6.w / 2 + 0.1], [X1, X1]] as const) { if (p > a) { k.box(a, F, GLASS[0]! - 0.04, p, F + 0.2, GLASS[1]! + 0.04, { c: [0.5, 0.47, 0.4], r: 0.35, m: 0, p: LOCK.terrazzo }, 0.02); k.box(a, F + 0.2, z - 0.06, p, F + 0.235, z + 0.06, STEEL, 0.006); } a = q; }
  for (const d of [out]) for (const s of [-1, 1]) k.box(d.at + s * (d.w / 2) - (s > 0 ? 0 : 0.07), F, z - 0.1, d.at + s * (d.w / 2) + (s > 0 ? 0.07 : 0), F + 2.62, z + 0.1, SAGE_DARK, 0.01);
}
export const FLOOR: Surf = { c: [0.71, 0.665, 0.58], r: 0.24, m: 0, p: LOCK.terrazzo };
/** Wall of the long sides under the cornice: sage panels, a steel rail, plaster; `gaps` along x where something else stands. */
export function sideWall(k: Citadel, z: number, d: 1 | -1, x0: number, x1: number, gaps: ReadonlyArray<readonly [number, number, number]> = []): void {
  const h = VAULT.spring - 0.2, m = 1.35, q = (a: number, b: number, p: number, t: number, s: Surf): void => { if (b - a > 1e-3 && t > p) (d > 0 ? k.face([a, F + p, z], [b, F + p, z], [b, F + t, z], [a, F + t, z], s, a, p) : k.face([b, F + p, z], [a, F + p, z], [a, F + t, z], [b, F + t, z], s, -b, p)); };
  const xs = [...new Set([x0, x1, ...gaps.flatMap((g) => [g[0], g[1]])])].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i]!, b = xs[i + 1]!, g = gaps.find((e) => (a + b) / 2 > e[0] && (a + b) / 2 < e[1]); if (g) { q(a, b, Math.max(g[2], 0), h, WHITE); continue; } q(a, b, 0, m, PANELS); q(a, b, m, h, WHITE); k.box(a, F, Math.min(z, z + d * 0.03), b, F + 0.16, Math.max(z, z + d * 0.03), SAGE_DARK, 0.006); k.box(a, F + m - 0.02, Math.min(z, z + d * 0.045), b, F + m + 0.035, Math.max(z, z + d * 0.045), STEEL, 0.006); }
}
export type { P3 }; void bend; void PAT;
