import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, block, plate, rivet, type Surf } from '../bag';
import { archway, block2, ground, inward, mould, patch, type Citadel, type V } from '../citadel/kit';
import { rounded } from '../citadel/geo';
import { DAY_PANEL } from '../daylight/panel';
import { LAMP } from '../lodge/finish';
import { sconce } from '../lodge/kit';
import type { Draw } from '../rooms/kit';
import { LOOP, PEOPLE } from './figures';
import { BRASS, COPPER, CREAM, FLOOR, GREEN_TILE, IRON, LIME, PLASTER, STEEL, TEAL, TEAL_DARK, TILE, mounted, plaque, ring, rivets, sign, turned } from './parts';
import { L, MID } from './plan';
import { BAY, BAYS, CROWN, F, FAN, HALF, LIGHT, RIBS, SPRING, vaultAt, vaultIn, vaultY } from './shape';

/** The hall itself: limewashed brick vault on riveted teal ribs, arcades down both long walls with a lit window in every bay, the crane on its rails, the floor. */
const Q = Math.PI / 2, PIER = 0.34, AR = 1.62, SP = 3.85; // piers stand out this far; blind arches: half width, springing
const LEN = ((): readonly number[] => { const o = [0]; for (let i = 1; i <= 120; i++) { const p = vaultAt((Math.PI * (i - 1)) / 120), q = vaultAt((Math.PI * i) / 120); o.push(o[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1])); } return o; })();
const len = (a: number): number => { const t = Math.min(119.999, Math.max(0, (a / Math.PI) * 120)), i = Math.floor(t); return LEN[i]! + (LEN[i + 1]! - LEN[i]!) * (t - i); };

export function hall(k: Citadel): void {
  k.mood = { ambient: [0.66, 0.58, 0.45], haze: [0.045, 0.039, 0.027, 0.0045], env: 0.9 };
  k.lamps.push(LIGHT.crown, LIGHT.lift, LIGHT.rowS, LIGHT.rowN, LIGHT.green); k.glows.push(LIGHT.windowS, LIGHT.windowN);
  ground(k, L.x0, L.x1, L.z0, L.z1, F, FLOOR);
  patch(k, 8, 34, (u, v) => { const [z, y] = vaultAt(Math.PI * v); return [L.x0 + (L.x1 - L.x0) * u, F + y, z]; }, LIME, (u, v) => [L.x0 + (L.x1 - L.x0) * u, len(Math.PI * v)]);
  for (const x of RIBS) rib(k, x); for (const x of [L.x0 + 0.13, L.x1 - 0.13]) { const p = Array.from({ length: 45 }, (_, i): V => { const [z, y] = vaultAt((Math.PI * i) / 44); return [x, F + y, z]; }); mould(k, p, (i) => { const [z, y] = vaultIn((Math.PI * i) / 44); return [0, y, z]; }, () => [1, 0, 0], block2(0.26, 0.2, 0.04), PLASTER); }
  // the day: a long rounded light in the crown of every bay, brass bars across it
  for (const x of BAYS) k.at(x, F + CROWN - 0.02, MID, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(Q), () => { capsule(k, 2.75, 1.5); }));
  for (const s of [-1, 1] as const) side(k, s);
  gableWest(k); gableEast(k); crane(k); duct(k); lamps(k);
}
/** Plaster arch with a riveted steel one let into it. */
function rib(k: Citadel, x: number): void {
  const n = 52, p = Array.from({ length: n + 1 }, (_, i): V => { const [z, y] = vaultAt((Math.PI * i) / n); return [x, F + y, z]; }), out = (i: number): V => { const [z, y] = vaultIn((Math.PI * i) / n); return [0, y, z]; };
  mould(k, p, out, () => [1, 0, 0], block2(0.7, 0.16, 0.04), { ...PLASTER, e: 0.045 }); mould(k, p, out, () => [1, 0, 0], [[-0.17, 0.14], [-0.17, 0.2], [-0.02, 0.2], [-0.02, 0.37], [-0.12, 0.37], [-0.12, 0.4], [0.12, 0.4], [0.12, 0.37], [0.02, 0.37], [0.02, 0.2], [0.17, 0.2], [0.17, 0.14]], { ...TEAL, e: 0.24 });
  for (let i = 1; i < 88; i++) { const a = (Math.PI * i) / 88, [z, y] = vaultAt(a), [nz, ny] = vaultIn(a); for (const s of [-1, 1]) k.many('ribRivet', (b) => b.add(rivet(0.022).rotateX(-Q), TEAL), x + s * 0.095, F + y + ny * 0.2, z + nz * 0.2, 0, [1, 1, 1], Math.atan2(nz, ny)); }
}
function capsule(k: Citadel, w: number, h: number): void {
  const pts = rounded(-w / 2, -h / 2, w / 2, h / 2, h / 2 - 0.01, 12), c = [...pts, pts[0]!], inn = inward(c); k.add(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), 4), { c: [w / 2, h / 2, 2.0], r: 0.3, m: 0, p: DAY_PANEL }, 0, 0, 0.09, 0, 0, 0, 'keep');
  mould(k, c.map(([x, y]): V => [x, y, 0]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.16, 0.16, 0.03), TEAL); mould(k, c.map(([x, y]): V => [x, y, 0.1]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.05, 0.08, 0.012), BRASS); for (const x of [-w / 4, 0, w / 4]) k.box(x - 0.011, -h / 2 + 0.05, 0.1, x + 0.011, h / 2 - 0.05, 0.125, BRASS, 0.003); k.box(-w / 2 + 0.05, -0.011, 0.1, w / 2 - 0.05, 0.011, 0.122, BRASS, 0.003);
}

/** One long wall: piers, a blind arch and a window to each bay, tiles to the shoulder, the crane's girder along the top. */
function side(k: Citadel, s: -1 | 1): void {
  const z = s < 0 ? L.z0 : L.z1, ry = s < 0 ? 0 : Math.PI, X = (x: number): number => -s * x, dark = (x: number): boolean => s > 0 && x > 2.4 && x < 14; // behind the control room nobody sees a wall
  k.at(0, F, z, ry, () => {
    for (const [i, bx] of BAYS.entries()) k.at(X(bx), 0, 0, 0, () => {
      for (const q of [-1, 1]) { k.box(q * AR - (q > 0 ? 0.02 : 0.2), SP - 0.13, PIER - 0.02, q * AR + (q > 0 ? 0.2 : 0.02), SP + 0.02, PIER + 0.075, PLASTER, 0.012); k.box(q * AR - (q > 0 ? 0.0 : 0.17), SP - 0.18, PIER - 0.02, q * AR + (q > 0 ? 0.17 : 0.0), SP - 0.13, PIER + 0.045, PLASTER, 0.01); }
      const b = BAY / 2, arc: P2[] = [[-AR, 0]]; for (let j = 0; j <= 24; j++) { const a = Math.PI * (1 - j / 24); arc.push([AR * Math.cos(a), SP + AR * 0.98 * Math.sin(a)]); } arc.push([AR, 0]);
      const front = new THREE.Shape([[-b, 0], [-AR, 0], ...arc.slice(1, -1), [AR, 0], [b, 0], [b, SPRING + 0.05], [-b, SPRING + 0.05]].map(([x, y]) => new THREE.Vector2(x!, y!))); k.add(new THREE.ShapeGeometry(front, 4), PLASTER, 0, 0, PIER, 0, 0, 0, 'keep'); patch(k, arc.length - 1, 1, (u, v) => { const q = arc[Math.round(u * (arc.length - 1))]!; return [q[0], q[1], PIER * (1 - v)]; }, PLASTER, (u, v) => [u * 12.6, v * PIER]);
      const inn = inward(arc); mould(k, arc.slice(1, -1).map(([x, y]): V => [x, y, PIER]), () => [0, 0, 1], (j) => [inn[j + 1]![0], inn[j + 1]![1], 0], block2(0.14, 0.05, 0.015), PLASTER);
      // the window: opal glass in iron bars, lit by the day; the last bay on the south side has the board instead
      const w = 1.02, sill = 2.35, top = SP - 0.05, win: P2[] = [[-w, sill], ...Array.from({ length: 17 }, (_, j): P2 => { const a = Math.PI * (1 - j / 16); return [w * Math.cos(a), top + w * Math.sin(a)]; }), [w, sill]], has = !(s < 0 && i === 7) && !dark(bx) && !(s > 0 && i === 7), back = new THREE.Shape([[-AR - 0.01, 0], [AR + 0.01, 0], [AR + 0.01, SP + AR], [-AR - 0.01, SP + AR]].map(([x, y]) => new THREE.Vector2(x!, y!)));
      if (has) back.holes.push(new THREE.Path(win.map(([x, y]) => new THREE.Vector2(x, y)))); k.add(new THREE.ShapeGeometry(back, 4), LIME, 0, 0, 0.012, 0, 0, 0, 'keep'); k.face([-AR, 0, 0.02], [AR, 0, 0.02], [AR, 1.5, 0.02], [-AR, 1.5, 0.02], TILE, X(bx)); k.box(-AR, 1.5, 0.01, AR, 1.55, 0.06, COPPER, 0.01);
      if (has) { const h = top + w - sill, g = new THREE.ShapeGeometry(new THREE.Shape(win.map(([x, y]) => new THREE.Vector2(x, y - sill - h / 2))), 4); k.add(g, { c: [w, h / 2, 0.95], r: 0.3, m: 0, p: DAY_PANEL }, 0, sill + h / 2, 0.018, 0, 0, 0, 'keep'); const c = [...win, win[0]!], n = inward(c); mould(k, c.map(([x, y]): V => [x, y, 0.012]), () => [0, 0, 1], (j) => [n[j]![0], n[j]![1], 0], block2(0.1, 0.09, 0.02), IRON); k.box(-w - 0.12, sill - 0.09, 0.0, w + 0.12, sill - 0.01, 0.2, S.slab, 0.014);
        for (const x of [-w / 2, 0, w / 2]) k.box(x - 0.014, sill, 0.022, x + 0.014, top + Math.sqrt(w * w - x * x), 0.055, IRON, 0.004); for (let y = sill + 0.46; y < top + 0.5; y += 0.46) { const q = y > top ? Math.sqrt(w * w - (y - top) ** 2) : w; k.box(-q, y - 0.012, 0.022, q, y + 0.012, 0.05, IRON, 0.004); } }
    });
    for (let i = 0; i <= 8; i++) { const x = X(L.x0 + BAY * i), w = i === 0 || i === 8 ? 0.36 : BAY / 2 - AR; const a = i === 0 ? (s < 0 ? 0 : -w) : i === 8 ? (s < 0 ? -w : 0) : -w, b = i === 0 ? (s < 0 ? w : 0) : i === 8 ? (s < 0 ? 0 : w) : w; // piers: tile, a copper line, a plain capital under the girder
      k.box(x + a, 0, PIER - 0.02, x + b, 1.5, PIER + 0.03, TILE, 0.012); k.box(x + a - 0.01, 1.5, PIER - 0.02, x + b + 0.01, 1.55, PIER + 0.05, COPPER, 0.01); k.box(x + a - 0.01, 0, PIER - 0.02, x + b + 0.01, 0.17, PIER + 0.055, TEAL_DARK, 0.012);
      if (i > 0 && i < 8) { k.add(plate([[0, 0], [0.26, 0.28], [0.26, 0.42], [0, 0.42]], 0.3, 0.012).rotateY(-Q), PLASTER, x + 0.15, SPRING - 0.62, PIER - 0.004); if (!dark(X(x)) && X(x) < 19) k.at(x, 3.1, PIER, 0, () => sconce(k, 0, 0)); } }
    // girder and rail the crane runs on
    const g0 = -17 + (s < 0 ? 4 : -4), g1 = g0 + 34, y = SPRING; for (const [p, q, d0, d1] of [[y - 0.2, y - 0.17, 0, 0.27], [y - 0.17, y + 0.24, 0.11, 0.16], [y + 0.24, y + 0.27, 0, 0.27]] as const) k.box(g0, p, PIER + d0, g1, q, PIER + d1, TEAL, 0.004); k.box(g0, y + 0.27, PIER + 0.1, g1, y + 0.32, PIER + 0.17, STEEL, 0.01); rivets(k, [g0 + 0.1, y - 0.12, PIER + 0.161], [g1 - 0.1, y - 0.12, PIER + 0.161], 0.28, 0, TEAL, 0.018); rivets(k, [g0 + 0.1, y + 0.18, PIER + 0.161], [g1 - 0.1, y + 0.18, PIER + 0.161], 0.28, 0, TEAL, 0.018);
    for (let x = g0 + BAY / 2; x < g1; x += BAY / 2) k.box(x - 0.012, y - 0.17, PIER + 0.16, x + 0.012, y + 0.24, PIER + 0.25, TEAL, 0.003);
    k.face([g0, SPRING, 0], [g1, SPRING, 0], [g1, SPRING, PIER + 0.02], [g0, SPRING, PIER + 0.02], PLASTER);
  });
}
/** Profile of the hall's cross section, about its middle line. */
const profile = (n = 48): P2[] => { const p: P2[] = [[-HALF, 0]]; for (let i = 0; i <= n; i++) { const [z, y] = vaultAt((Math.PI * i) / n); p.push([z - MID, y]); } p.push([HALF, 0]); return p; };
/** West: the apse the algae stand in, green tile under a copper arch. */
function gableWest(k: Citadel): void {
  k.at(L.x0, F, MID, Q, () => {
    const R = 7.75, top = 10.15, arc: P2[] = [[-R, 0]]; for (let i = 0; i <= 40; i++) { const a = Math.PI * (1 - i / 40); arc.push([R * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.9, 5.2 + (top - 5.2) * Math.sin(a) ** 0.9]); } arc.push([R, 0]); const inn = inward(arc);
    k.add(new THREE.ShapeGeometry(new THREE.Shape(profile().map(([x, y]) => new THREE.Vector2(x, y))), 4), LIME, 0, 0, 0, 0, 0, 0, 'keep'); k.add(new THREE.ShapeGeometry(new THREE.Shape(arc.map(([x, y]) => new THREE.Vector2(x, y))), 4), GREEN_TILE, 0, 0, 0.012, 0, 0, 0, 'keep');
    const path = arc.map(([x, y]): V => [x, y, 0.01]), n = (i: number): V => [inn[i]![0], inn[i]![1], 0]; mould(k, path, () => [0, 0, 1], n, block2(0.5, 0.2, 0.04), PLASTER); mould(k, path.map((_, i): V => [arc[i]![0] + inn[i]![0] * 0.3, arc[i]![1] + inn[i]![1] * 0.3, 0.01]), () => [0, 0, 1], n, block2(0.1, 0.13, 0.03), COPPER);
    for (const s of [-1, 1]) { k.face([s < 0 ? -HALF : R + 0.25, 0, 0.02], [s < 0 ? -R - 0.25 : HALF, 0, 0.02], [s < 0 ? -R - 0.25 : HALF, 1.5, 0.02], [s < 0 ? -HALF : R + 0.25, 1.5, 0.02], TILE); k.box(s * (R + 0.25), 1.5, 0, s * HALF, 1.55, 0.06, COPPER, 0.01); }
  });
}
/** East: the way in, the big slow fan that sends the air to the streets, and how the whole thing works, painted on enamel. */
function gableEast(k: Citadel): void {
  const door = -(11 - MID);
  k.at(L.x1, F, MID, -Q, () => {
    const w = 1.5, h = 2.27, p = profile(), fy = FAN.y, sh = new THREE.Shape([[-HALF, 0], ...p.slice(1, -1), [HALF, 0], [-door + w / 2, 0], [-door + w / 2, h], [-door - w / 2, h], [-door - w / 2, 0]].map(([x, y]) => new THREE.Vector2(x!, y!)));
    sh.holes.push(new THREE.Path(Array.from({ length: 40 }, (_, i) => new THREE.Vector2(FAN.r * 1.08 * Math.cos((i * Math.PI) / 20), fy + FAN.r * 1.08 * Math.sin((i * Math.PI) / 20))))); k.add(new THREE.ShapeGeometry(sh, 4), LIME, 0, 0, 0, 0, 0, 0, 'keep');
    const u = -door; for (const [a, b] of [[-HALF, u - w / 2 - 0.2], [u + w / 2 + 0.2, HALF]] as const) { if (b - a < 0.05) continue; k.face([a, 0, 0.012], [b, 0, 0.012], [b, 1.5, 0.012], [a, 1.5, 0.012], TILE, a); k.box(a, 1.5, 0, b, 1.55, 0.06, COPPER, 0.01); k.box(a, 0, 0, b, 0.17, 0.05, TEAL_DARK, 0.01); }
    k.at(u, 0, 0, 0, () => { archway(k, w, h, 0.59, { spring: 1.75, n: 2.6, wall: LIME, lining: TEAL, trim: COPPER, trimW: 0.2, trimD: 0.09, foot: TEAL_DARK, floor: { ...S.tread, r: 0.6 } }); k.print(2.2, 0.34, 300, sign('Agnes and Bertha', 'MAIN STREET   THE SQUARE   THE GREAT LOCK'), 0, 2.78, 0.02, 0, 0, 0, undefined, { r: 0.35 }); });
    // the fan's housing: a throat behind the wall, a cast ring round it, a guard of brass hoops
    turned(k, [[FAN.r * 1.08, -0.02], [FAN.r * 1.06, -0.16], [FAN.r * 1.03, -0.42]], TEAL_DARK, 0, fy, 0, { axis: 'z', seg: 48 }); k.add(new THREE.CircleGeometry(FAN.r * 1.03, 40), { c: [0.006, 0.012, 0.013], r: 0.9, m: 0 }, 0, fy, -0.4); turned(k, [[FAN.r * 1.05, -0.02], [FAN.r * 1.05, 0.13], [FAN.r * 1.1, 0.16], [FAN.r * 1.2, 0.13], [FAN.r * 1.25, 0.06], [FAN.r * 1.25, 0]], TEAL, 0, fy, 0, { axis: 'z', seg: 56 }); ring(k, 24, FAN.r * 1.19, 0, fy, 0.125, 'z', BRASS, 0.024); for (const r of [0.3, 0.55, 0.8, 1.02]) k.add(new THREE.TorusGeometry(FAN.r * r, 0.009, 6, 44), BRASS, 0, fy, 0.13 + 0.05 * (1 - r)); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; k.rod([0.12 * Math.cos(a), fy + 0.12 * Math.sin(a), 0.19], [FAN.r * 1.08 * Math.cos(a), fy + FAN.r * 1.08 * Math.sin(a), 0.13], 0.011, BRASS, 7); }
    // how we breathe
    k.at(-1.1, 3.55, 0, 0, () => { k.add(block(-3.0, -1.55, 0, 3.0, 1.55, 0.05, 0.02), COPPER); k.print(5.86, 2.96, 230, breathe, 0, 0, 0.0515, 0, 0, 0, undefined, { r: 0.3 }); }); k.print(8.6, 0.72, 190, name('THE LIFE PLANT'), 0, 6.0, 0.02, 0, 0, 0, undefined, { r: 0.5 });
  });
  k.box(L.x1 - 0.06, F - 0.01, 10.2, L.x1 + 0.6, F + 0.004, 11.8, { ...S.tread, r: 0.6 }, 0.003);
}
const name = (s: string): Draw => (g, w, h) => { let p = h * 0.8; const set = (): void => { g.font = `600 ${p}px "Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif`; g.letterSpacing = `${p * 0.16}px`; }; set(); const m = g.measureText(s).width; if (m > w * 0.97) { p *= (w * 0.97) / m; set(); } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1d5a60'; g.fillText(s, w / 2 + p * 0.08, h * 0.54); g.letterSpacing = '0px'; };
const kg = (v: number): string => `${(Math.round(v / 10) * 10).toLocaleString('en-GB').replace(',', ' ')} kg`;
/** The loop as a picture anybody can follow round with a finger. */
const breathe: Draw = (g, w, h) => {
  const T = (s: string, x: number, y: number, p: number, c: string, wt = 600, max = w): void => { g.font = `${wt} ${p}px "Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max); }, ink = '#143c40', red = '#a8401f', green = '#3f7a2f', blue = '#2b6f8c';
  g.fillStyle = '#efe4c6'; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = h * 0.008; g.strokeRect(h * 0.03, h * 0.03, w - h * 0.06, h * 0.94); T('HOW WE BREATHE', w * 0.5, h * 0.115, h * 0.1, ink); T(`${PEOPLE.toLocaleString('en-GB')} people, one day`, w * 0.5, h * 0.2, h * 0.05, ink, 500);
  const N = [[0.5, 0.375, 'PEOPLE'], [0.84, 0.52, 'TOWERS'], [0.72, 0.8, 'REACTOR'], [0.28, 0.8, 'CELLS'], [0.16, 0.52, 'OXYGEN']] as const, r = h * 0.1, arrow = (a: number, b: number, c: string, bend: number, s: string, ly: number, lx = 0): void => { const [x0, y0] = [N[a]![0] * w, N[a]![1] * h], [x1, y1] = [N[b]![0] * w, N[b]![1] * h], d = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / d, uy = (y1 - y0) / d, mx = (x0 + x1) / 2 - uy * bend * h, my = (y0 + y1) / 2 + ux * bend * h; g.strokeStyle = c; g.fillStyle = c; g.lineWidth = h * 0.022; g.lineCap = 'round'; const sx = x0 + ux * r * 1.35, sy = y0 + uy * r * 1.35, ex = x1 - ux * r * 1.55, ey = y1 - uy * r * 1.55; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(mx, my, ex, ey); g.stroke(); const t = Math.atan2(ey - my, ex - mx); g.beginPath(); g.moveTo(ex + Math.cos(t) * h * 0.05, ey + Math.sin(t) * h * 0.05); g.lineTo(ex + Math.cos(t + 2.3) * h * 0.04, ey + Math.sin(t + 2.3) * h * 0.04); g.lineTo(ex + Math.cos(t - 2.3) * h * 0.04, ey + Math.sin(t - 2.3) * h * 0.04); g.fill(); T(s, mx + lx * w, my + ly * h, h * 0.045, c, 600); };
  arrow(0, 1, red, -0.04, `breathed out  ${kg(LOOP.co2)}`, -0.065, 0.03); arrow(1, 2, red, -0.05, 'carbon dioxide', 0.02, 0.075); arrow(2, 3, blue, 0, `water  ${kg(LOOP.waterBack)}`, 0.055); arrow(3, 4, green, -0.05, 'split', 0.02, -0.035); arrow(4, 0, green, -0.04, `breathed in  ${kg(LOOP.oxygen)}`, -0.065, -0.03); { g.strokeStyle = blue; g.lineWidth = h * 0.01; g.setLineDash([h * 0.02, h * 0.02]); g.beginPath(); g.moveTo(w * 0.34, h * 0.755); g.quadraticCurveTo(w * 0.5, h * 0.64, w * 0.66, h * 0.755); g.stroke(); g.setLineDash([]); T(`hydrogen  ${kg(LOOP.hydrogenUsed)}`, w * 0.5, h * 0.655, h * 0.042, blue, 500); }
  for (const [i, [x, y, s]] of N.entries()) { const c = [ink, red, '#8a5a1c', blue, green][i]!; g.fillStyle = c; g.beginPath(); g.arc(x * w, y * h, r, 0, 7); g.fill(); g.strokeStyle = '#efe4c6'; g.lineWidth = h * 0.007; g.beginPath(); g.arc(x * w, y * h, r * 0.88, 0, 7); g.stroke(); T(s, x * w, y * h, h * 0.043, '#f6ecd2', 700, r * 1.6); }
  T(`Out comes carbon, ${kg(LOOP.carbon)} of black powder. The school draws with it, the garden digs it in.`, w * 0.5, h * 0.935, h * 0.037, ink, 500, w * 0.9);
};
/** Ten-ton crane, resting over the generator with its hook half way down. */
function crane(k: Citadel): void {
  const x = 9.4, y = F + SPRING + 0.4, z0 = L.z0 + 0.44, z1 = L.z1 - 0.44, tz = 4.6;
  for (const s of [-1, 1]) { const g = x + s * 0.62; k.box(g - 0.02, y + 0.06, z0 + 0.1, g + 0.02, y + 0.72, z1 - 0.1, TEAL, 0.004); for (const v of [0.03, 0.72]) k.box(g - 0.14, y + v, z0 + 0.1, g + 0.14, y + v + 0.035, z1 - 0.1, TEAL, 0.005); for (const v of [0.12, 0.66]) rivets(k, [g + s * 0.021, y + v, z0 + 0.3], [g + s * 0.021, y + v, z1 - 0.3], 0.26, s * Q, TEAL, 0.018); for (let z = z0 + 1.3; z < z1 - 0.6; z += 1.3) if (Math.abs(z - MID) > 2.2) k.box(g + s * 0.02, y + 0.07, z - 0.012, g + s * 0.12, y + 0.72, z + 0.012, TEAL, 0.003); k.print(4.2, 0.3, 200, (c, w, h) => { c.fillStyle = '#e9ddba'; c.font = `600 ${h * 0.8}px "Gill Sans", "Avenir Next", sans-serif`; c.letterSpacing = `${h * 0.16}px`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('MERIDIAN WORKS    10 TONS', w / 2, h * 0.54, w * 0.98); c.letterSpacing = '0px'; }, g + s * 0.0245, y + 0.4, MID, s * Q, 0, 0, `crane${s}`, { r: 0.4 }); k.box(g - 0.03, y + 0.755, z0 + 0.1, g + 0.03, y + 0.79, z1 - 0.1, STEEL, 0.006); }
  for (const z of [z0, z1]) { k.box(x - 1.15, y - 0.02, z - 0.14, x + 1.15, y + 0.26, z + 0.14, TEAL_DARK, 0.03); for (const s of [-0.85, 0.85]) turned(k, [[0.05, -0.08], [0.17, -0.07], [0.2, -0.05], [0.17, -0.04], [0.17, 0.05], [0.05, 0.07]], STEEL, x + s, y + 0.09, z, { axis: 'z', seg: 24 }); }
  k.box(x - 0.8, y + 0.79, tz - 0.55, x + 0.8, y + 0.9, tz + 0.55, TEAL_DARK, 0.02); turned(k, [[0.05, -0.5], [0.24, -0.46], [0.24, 0.46], [0.05, 0.5]], STEEL, x, y + 1.16, tz, { axis: 'x', seg: 26 }); k.add(block(x + 0.34, y + 0.9, tz - 0.3, x + 0.78, y + 1.42, tz + 0.3, 0.06), TEAL); const hy = F + 5.05; for (const [a, b] of [[-0.1, -0.09], [0.1, -0.09], [-0.1, 0.09], [0.1, 0.09]] as const) k.rod([x + a, hy + 0.34, tz + b], [x + a, y + 1.1, tz + b], 0.011, STEEL, 5);
  k.add(block(x - 0.2, hy, tz - 0.12, x + 0.2, hy + 0.42, tz + 0.12, 0.08), CREAM); k.rod([x, hy - 0.12, tz], [x, hy + 0.04, tz], 0.035, STEEL, 12); k.add(new THREE.TorusGeometry(0.12, 0.035, 10, 24, Math.PI * 1.55).rotateZ(-Math.PI * 0.62), STEEL, x, hy - 0.24, tz);
}
/** The clean air's main: white, spiral wound, from the towers to the fan, with louvred outlets. */
function duct(k: Citadel): void {
  const y = F + 7.5, z = L.z0 + 1.35, r = 0.36, x0 = 6.6, white: Surf = { ...CREAM, c: [0.72, 0.68, 0.57], r: 0.36 }; turned(k, [[0.02, 0], [r * 0.8, 0.02], [r, 0.1], ...Array.from({ length: 15 }, (_, i): P2[] => [[r, 0.55 + i * 0.86], [r + 0.028, 0.58 + i * 0.86], [r + 0.028, 0.62 + i * 0.86], [r, 0.65 + i * 0.86]]).flat(), [r, 13.7]], white, x0, y, z, { axis: 'x', seg: 28 });
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x0 + 13.6, y, z), new THREE.Vector3(x0 + 14.05, y + 0.02, z + 0.12), new THREE.Vector3(x0 + 14.2, y + 0.1, z + 0.7), new THREE.Vector3(x0 + 14.2, y + 0.6, z + 5.2), new THREE.Vector3(x0 + 14.2, FAN.y + F, FAN.z - FAN.r * 1.35)]), 24, r * 0.94, 20), white); // round the corner, up to the fan's ring
  for (let x = x0 + 0.9; x < x0 + 13; x += BAY) { k.add(new THREE.TorusGeometry(r + 0.03, 0.022, 6, 30).rotateY(Q), TEAL, x, y, z); k.rod([x, y + r, z], [x, F + vaultY(L.z0 + 1.35) - 0.02, z], 0.012, IRON, 6); }
}
/** Big enamel reflectors on rods, two rows. */
function lamps(k: Citadel): void {
  for (const z of [-2.5, 7.5]) for (const i of [1, 2, 3, 4, 5, 6]) { const x = RIBS[i]!, y = 5.5;  k.many('domeLamp', (b) => { const L2 = (p: P2[]): THREE.BufferGeometry => new THREE.LatheGeometry(p.map(([a, c]) => new THREE.Vector2(a, c)), 36); b.add(L2([[0.05, 0.42], [0.09, 0.4], [0.1, 0.28], [0.17, 0.24], [0.34, 0.15], [0.44, 0.04], [0.46, 0], [0.47, 0.004]]), TEAL); b.add(L2([[0.455, 0.004], [0.42, 0.045], [0.32, 0.135], [0.1, 0.22]]), { c: [1, 0.86, 0.64], r: 0.4, m: 0, e: 0.75 }); b.add(new THREE.TorusGeometry(0.46, 0.011, 6, 40).rotateX(Q), COPPER); }, x, F + y, z, 0); k.add(new THREE.SphereGeometry(0.085, 18, 12), { c: LAMP, r: 0.4, m: 0, e: 8 }, x, F + y + 0.05, z); k.rod([x, F + y + 0.4, z], [x, F + vaultY(z) - 0.36, z], 0.013, IRON, 7); }
  // by the door: what this place is for, in brass, and somebody's bicycle clip of a coat hook
  k.at(L.x1 - 0.0, F, 8.9, -Q, () => { mounted(k, 0.86, 0.54, 520, plaque('ONE SHELTER, ONE BREATH', ['Nothing here is burned and nothing comes in from above.', `The spring turns Clara, Clara runs the cells,`, 'and the cells give back the air you came in with.', 'Mind the floor, it is waxed on Fridays.']), 0, 1.98, 0.0); });
 
}
