import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { CITADEL as W, SHELTER } from '../../../../layoutMetro';
import { S, block, rivet, tint, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, WHITE, arch as oval, archway, block2, ground, inward, mould, patch, railing, steps, type Citadel, type V } from '../citadel/kit';
import type { ZoneBuild } from '../citadel/zones';
import { G, LAMP } from '../lodge/finish';
import { banker, signboard } from '../lodge/kit';
import { blooms, thrown } from '../lodge/props';
import { text } from '../print';
import { framed } from '../rooms/entrance';
import { openBook } from '../rooms/command';
import { crayon, rug, sheetOfPaper, type Draw } from '../rooms/kit';
import { cushion } from '../rooms/cloth';
import { basket, boots, bucket, coat, lantern, mug, plant, telephone, wool } from '../rooms/props';
import { signal } from './doors';
import { RIB, emblem, letters } from './hall';
import { buildBypassCorridor, buildChamberLeaf } from '../deepSec/kit';
import { CHAMBERS } from '../deepSec/config';
import { LOCK } from './patterns';
import { DOORS, F, REST, SQ0, SQ1, SQ_H, SQ_HALF, T, tunnelPath, tunnelZ } from './plan';
import { BRONZE, HULL } from './pool';

/** From the hidden garden door to the Great Lock: the old airlock, a stair down out of it, and thirty metres of tiled tunnel that never shows its end. Sage and ferns to begin with, white by the time one gets there. */
const A = SHELTER.refuge.rooms.airlock, [AX0, AX1, AZ0, AZ1] = A, Q = SHELTER.quarters, WELL = W.wells.airlock, G0 = T.y, D = DOORS.exit;
const tile = (t: number): Surf => { const a = [0.225, 0.305, 0.205], b = [0.66, 0.64, 0.57], k = t * t * (3 - 2 * t); return { c: [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k, a[2]! + (b[2]! - a[2]!) * k], r: 0.25, m: 0, p: LOCK.tunnel }; };
const wood: Surf = { c: [0.66, 0.64, 0.57], r: 0.26, m: 0, p: LOCK.tunnel };

function head(k: Citadel): void {
  k.mood = { ambient: [2.0, 1.62, 1.15], haze: [0.034, 0.026, 0.017, 0.007], env: 0.8 }; const sp = 2.35, cr = 3.55, zc = (AZ0 + AZ1) / 2, hz = (AZ1 - AZ0) / 2, L = Q.lobby, floorS: Surf = { ...S.slab, c: [0.46, 0.42, 0.34], r: 0.42 };
  ground(k, AX0, AX1, AZ0, AZ1, F, floorS, [WELL]); const p = oval(hz, sp, cr, 22, false, 2.2); patch(k, 6, 22, (u, v) => { const q = p[Math.round(v * 22)]!; return [AX0 + (AX1 - AX0) * u, F + q[1], zc + q[0]]; }, { ...WHITE, c: [0.7, 0.66, 0.57] }, (u, v) => [(AX1 - AX0) * u, v * 9]);
  for (const x of [AX0 + 0.13, 25.4, 28.2, AX1 - 0.13]) { const n = inward(p); mould(k, p.map(([z, y]): V => [x, F + y, zc + z]), (i) => [0, n[i]![1], n[i]![0]], () => [1, 0, 0], block2(0.26, 0.13, 0.03), RIB); }
  // walls: sage tiles to a steel rail, plaster above; the two long ones with a doorway each
  const side = (z: number, d: 1 | -1, holes: ReadonlyArray<readonly [number, number, number]>): void => { const xs = [AX0, ...holes.flatMap((h) => [h[0], h[1]]), AX1]; for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i]!, b = xs[i + 1]!, h = holes.find((e) => (a + b) / 2 > e[0] && (a + b) / 2 < e[1]), q = (y0: number, y1: number, s: Surf): void => { if (y1 > y0) (d > 0 ? k.face([a, F + y0, z], [b, F + y0, z], [b, F + y1, z], [a, F + y1, z], s, a, y0) : k.face([b, F + y0, z], [a, F + y0, z], [a, F + y1, z], [b, F + y1, z], s, -b, y0)); }; if (h) { q(h[2], sp, WHITE); continue; } q(0, 1.3, tile(0)); q(1.3, sp, WHITE); k.box(a, F + 1.29, Math.min(z, z + d * 0.04), b, F + 1.335, Math.max(z, z + d * 0.04), STEEL, 0.005); k.box(a, F, Math.min(z, z + d * 0.03), b, F + 0.14, Math.max(z, z + d * 0.03), SAGE_DARK, 0.005); } k.box(AX0, F + sp - 0.05, Math.min(z, z + d * 0.07), AX1, F + sp + 0.03, Math.max(z, z + d * 0.07), RIB, 0.02); };
  side(AZ0, 1, [[D.at - D.w / 2, D.at + D.w / 2, D.h]]); side(AZ1, -1, [[L.xMin, L.xMax, 2.3]]);
  for (const [x, ry] of [[AX0, Math.PI / 2], [AX1, -Math.PI / 2]] as const) k.at(x, F, zc, ry, () => { const s = new THREE.Shape([[-hz, 1.3], ...p, [hz, 1.3]].map(([a, b]) => new THREE.Vector2(a!, b!))); k.add(new THREE.ShapeGeometry(s), WHITE, 0, 0, 0, 0, 0, 0, 'keep'); k.face([-hz, 0, 0], [hz, 0, 0], [hz, 1.3, 0], [-hz, 1.3, 0], tile(0)); k.box(-hz, 1.29, 0, hz, 1.335, 0.04, STEEL, 0.005); k.box(-hz, 0, 0, hz, 0.14, 0.03, SAGE_DARK, 0.005); });
  // the lobby in the thickness of the cavern's wall: raw rock lined with brass-edged steel, a mat, light at the foot
  k.at(D.at, F, AZ1, Math.PI, () => { const w = L.xMax - L.xMin; archway(k, w, 2.3, 1.72, { spring: 1.75, n: 2.4, wall: WHITE, lining: tint(SAGE, 0.9), trim: RIB, trimW: 0.2, trimD: 0.07, foot: SAGE_DARK, floor: { c: [0.32, 0.3, 0.26], r: 0.5, m: 0.4, p: LOCK.grating } }); for (const s of [-1, 1]) k.box(s * (w / 2 - 0.05), 0.1, -1.6, s * (w / 2 - 0.02), 0.13, -0.1, { c: LAMP, r: 0.5, m: 0, e: 2.6 }, 0.003); k.print(1.5, 0.2, 300, signboard('The Garden'), 0, 2.55, 0.08); });
  k.add(new THREE.ShapeGeometry(((): THREE.Shape => { const s = new THREE.Shape([[-1.05, -0.35], [1.05, -0.35], [1.05, 2.85], [-1.05, 2.85]].map(([a, b]) => new THREE.Vector2(a!, b!))); s.holes.push(new THREE.Path([[-0.9, 0], [0.9, 0], [0.9, 2.28], [-0.9, 2.28]].map(([a, b]) => new THREE.Vector2(a!, b!)))); return s; })()), STEEL, D.at, F, 53.72);
  // the way straight into Main Street, shut from here, and what it says
  k.at(D.at, F, AZ0, 0, () => { const w = D.w / 2; for (const s of [-1, 1]) { k.box(s * w, 0, -0.62, s * (w + 0.14), D.h + 0.12, 0.05, SAGE, 0.012); } k.box(-w - 0.14, D.h, -0.62, w + 0.14, D.h + 0.14, 0.05, SAGE, 0.012); k.box(-w, 0, -0.62, w, 0.012, 0.02, STEEL, 0.003); });
  k.at(25.0, F, AZ0, 0, () => { framed(k, 1.0, 0.72, 330, wheels, 0, 1.86); k.glow(1.7, 1.3, 0, 1.95, 0.03, 0.3); });
  k.at(D.at + 1.95, F, AZ0, 0, () => { framed(k, 1.02, 0.74, 330, turnBack, 0, 1.86); k.glow(1.7, 1.3, 0, 1.95, 0.03, 0.3); }); signal(k, 'exit', 'hi'); signal(k, 'exit', 'lo');
  // the stair's cutting, with a rail round it and a brass post at its head
  { const [x0, x1, z0, z1] = WELL, [, zs, , a, b] = W.stairs.gardenDown; k.at(b, G0, zs, Math.PI, () => steps(k, b - a, F - G0, z1 - z0 - 0.02, 20, { ...S.slab, c: [0.46, 0.44, 0.36], r: 0.45 }, STEEL, null));
    for (const [z, n] of [[z0, 1], [z1, -1]] as const) { patch(k, 6, 2, (u, v) => { const x = a - 0.02 + (b + 0.02 - a) * u, y = F - ((F - G0) * Math.max(0, x - a)) / (b - a) - 0.1; return [x, y + (F - (x > x1 ? 0.35 : 0) - y) * v, z]; }, tile(0), (u, v) => [(b - a) * u, 3.4 * v]); k.box(x0, F, z - n * 0.12, x1 + 0.12, F + 0.14, z, RIB, 0.02); railing(k, [[x0 + 0.02, F + 0.12, z - n * 0.06], [x1 + 0.06, F + 0.12, z - n * 0.06]], { h: 0.92 }); k.rod([a + 0.1, F + 0.9, z + n * 0.07], [b, G0 + 0.92, z + n * 0.07], 0.021, G.brass, 10); k.turn([[0.05, 0], [0.05, 0.02], [0.032, 0.04], [0.034, 0.9], [0.052, 0.94], [0.05, 1.0], [0.07, 1.06], [0.075, 1.13], [0.055, 1.2], [0, 1.225]], G.brass, x0 - 0.02, F + 0.1, z - n * 0.06, 18); }
    k.box(x1, F, z0 - 0.12, x1 + 0.12, F + 0.14, z1 + 0.12, RIB, 0.02); railing(k, [[x1 + 0.06, F + 0.12, z0 - 0.06], [x1 + 0.06, F + 0.12, z1 + 0.06]], { h: 0.92 }); k.box(x1, F - 0.35, z0, x1 + 0.1, F + 0.01, z1, RIB, 0.015); k.face([x1, F - 0.35, z0], [x1, F - 0.35, z1], [b + 0.02, F - 0.35, z1], [b + 0.02, F - 0.35, z0], WHITE); k.box(x0 - 0.07, F - 0.02, z0, x0 + 0.04, F + 0.007, z1, STEEL, 0.003);
    k.at(x1 + 0.13, F + 0.62, zs, -Math.PI / 2, () => { k.add(block(-0.75, -0.24, 0, 0.75, 0.24, 0.03, 0.015), SAGE_DARK); k.print(1.4, 0.4, 300, signboard('Down here', 'TO THE GREAT LOCK, TWO MINUTES'), 0, 0, 0.032); }); k.at(x0 + 0.9, F - 1.2, z1 - 0.01, Math.PI, () => opal(k)); k.at(x0 + 3.4, F - 2.3, z1 - 0.01, Math.PI, () => opal(k)); }
  // warden's desk, garden boots, and everything that lives by a garden door
  k.at((29.3 + 31) / 2, F, AZ0, 0, () => { const w = 1.7, d = 0.66; k.shade(-w / 2, w / 2, 0, d); k.box(-w / 2, 0, 0.02, w / 2, 0.92, d - 0.05, G.oakV, 0.01); k.add(block(-w / 2 - 0.02, 0.92, 0, w / 2 + 0.02, 0.965, d + 0.02, 0.014), G.oak); openBook(k, 0.28, 0.966, 0.36, 0.05, ['In by the garden today:', 'Ada, muddy', 'Fox, muddier', 'A hedgehog (put back)', 'Mr. Osei, one glove', 'Rosa']); telephone(k, -0.55, 0.966, 0.32, 0.3); banker(k, -0.12, 0.966, 0.2, 0.1, 3); mug(k, 0.68, 0.966, 0.42, [0.2, 0.28, 0.18], 1); });
  k.at(AX0, F, (50.2 + 51.6) / 2, Math.PI / 2, () => { const w = 1.4; k.shade(-w / 2, w / 2, 0, 0.5); for (const y of [0.1, 0.42]) { k.box(-w / 2, y, 0.02, w / 2, y + 0.025, 0.5, G.oakS, 0.005); } for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) k.box(x - 0.02, 0, 0.02, x + 0.02, 0.62, 0.5, G.oakS, 0.006); for (let i = 0; i < 4; i++) boots(k, -0.5 + i * 0.34, 0.125, 0.24, 0.05 * i, [S.rubber, { ...S.rubber, c: [0.08, 0.13, 0.05] as const }, S.leather, S.rubber][i]!, [1, 0.8, 1, 0.65][i]!); for (let i = 0; i < 3; i++) boots(k, -0.42 + i * 0.4, 0.445, 0.24, 0, [{ ...S.rubber, c: [0.3, 0.05, 0.03] as const }, S.rubber, S.leather][i]!, [0.6, 1, 0.9][i]!); k.box(-w / 2, 1.52, 0, w / 2, 1.62, 0.028, G.oakS, 0.006); for (let i = 0; i < 4; i++) { const x = -0.5 + i * 0.33; k.turn([[0.02, 0], [0.01, 0.01], [0.01, 0.055], [0.018, 0.065], [0, 0.075]], G.brass, x, 1.57, 0.028, 10, Math.PI / 2 - 0.2); if (i !== 1) coat(k, x, 1.55, 0.04, i === 2 ? wool(1) : { c: [0.2, 0.25, 0.13], r: 0.8, m: 0 }, 0.9, 0.4); } });
  k.at(AX0, F, 46.0, Math.PI / 2, () => { framed(k, 0.5, 0.38, 300, crayon(6), 0.25, 1.85); framed(k, 0.4, 0.52, 330, sheetOfPaper('IN BLOOM', ['Foxglove|yes', 'Fern|always', 'Lemon|two', 'Tomato|soon']), -0.45, 1.8); });
  for (const [x, z, s, i] of [[24.2, 51.72, 0.75, 0], [29.2, 51.7, 0.95, 1], [30.6, 51.55, 0.7, 2], [22.95, 45.35, 0.8, 1]] as const) k.at(x, F, z, i, () => plant(k, 0, 0, 0, s, i, G.rust)); k.at(28.7, F, 51.7, 0.4, () => { bucket(k, 0, 0, 0, S.galv, false); basket(k, 1.35, 0, -0.35, 0.17, 0.16, S.leaf); }); k.at(24.75, F, 51.75, 0, () => lantern(k, 0, 0, 0)); k.flat(1.7, 1.0, 110, rug('#2a4531', '#d6c193', '#8a5a22', '#17201a'), D.at, F + 0.006, 50.9, 0);
  k.flat(5.6, 0.5, 120, (g, w, h) => { g.fillStyle = 'rgba(120,92,46,0.9)'; g.font = `600 ${h * 0.5}px "Gill Sans", "Helvetica Neue", sans-serif`; g.letterSpacing = `${h * 0.12}px`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MIND THE STAIR   \u2190', w / 2, h * 0.55, w); }, 26.4, F + 0.005, 50.1, 0);
  for (const [x, z] of [[25.4, 50.3], [28.4, 50.3], [28.4, 46.0]] as const) k.at(x, F + 2.55, z, 0, () => { k.rod([0, 0.18, 0], [0, 0.95, 0], 0.007, G.brass, 6); k.add(new THREE.SphereGeometry(0.125, 20, 14), { c: [1, 0.8, 0.55], r: 0.3, m: 0, e: 2.3, p: 68 }, 0, 0, 0); k.turn([[0.055, 0.115], [0.065, 0.1], [0.05, 0.15], [0.01, 0.18]], G.brass, 0, 0, 0, 16); });
  k.lamp(25.4, F + 2.45, 50.3, 9, { reach: 6, color: LAMP }); k.lamp(28.4, F + 2.45, 50.3, 9, { reach: 6, color: LAMP }); k.lamp(28.4, F + 2.45, 46.0, 9, { reach: 6, color: LAMP }); k.lamp(25.5, F - 1.2, 48.9, 5, { reach: 4, color: LAMP }); k.lamp(28.0, F - 2.2, 48.9, 5, { reach: 4, color: LAMP }); k.lamp(D.at, F + 1.9, 52.9, 3.5, { reach: 2.8, color: LAMP }); k.lamp(D.at - 0.4, F + 2.5, 42.9, 9, { reach: 5, color: LAMP });
  void emblem; void letters; void blooms;
}
const turnBack: Draw = (g, w, h) => { g.fillStyle = '#ece4cd'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a2c18'; g.fillRect(0, 0, w, h * 0.26); text(g, 'NOT THIS WAY', w / 2, h * 0.14, h * 0.14, '#ece4cd', { spacing: 0.12, max: w * 0.9 }); text(g, 'This door opens from Main Street only.', w / 2, h * 0.4, h * 0.085, '#2a251c', { weight: 500, spacing: 0.02, max: w * 0.92 }); text(g, 'Take the tunnel. It comes up in the Great Lock,', w / 2, h * 0.55, h * 0.078, '#2a251c', { weight: 500, spacing: 0.02, max: w * 0.92 }); text(g, 'and there is warm water.', w / 2, h * 0.66, h * 0.078, '#2a251c', { weight: 500, spacing: 0.02, max: w * 0.92 }); g.strokeStyle = '#3f5a40'; g.lineWidth = h * 0.045; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.72, h * 0.85); g.lineTo(w * 0.3, h * 0.85); g.moveTo(w * 0.37, h * 0.78); g.lineTo(w * 0.29, h * 0.85); g.lineTo(w * 0.37, h * 0.92); g.stroke(); };
const wheels: Draw = (g, w, h) => { g.fillStyle = '#ece4cd'; g.fillRect(0, 0, w, h); g.fillStyle = '#2c3d2e'; g.fillRect(0, 0, w, h * 0.26); text(g, 'STRETCHER OR WHEELS?', w / 2, h * 0.14, h * 0.115, '#efe3c2', { spacing: 0.08, max: w * 0.92 }); ['The tunnel has one narrow place.', 'Look for the brass emblem beside', 'the concrete collar: the side door', 'scans and opens wide for wheels.'].forEach((s, i) => text(g, s, w / 2, h * (0.39 + i * 0.115), h * 0.075, '#2a251c', { weight: 500, spacing: 0.01, max: w * 0.92 })); text(g, 'Ring, and somebody comes to help.', w / 2, h * 0.88, h * 0.07, '#7a5a22', { weight: 600, spacing: 0.01, max: w * 0.9 }); };
/** Small opal light on the plane z = 0. */
function opal(k: Citadel): void { k.add(new THREE.SphereGeometry(0.1, 18, 12).scale(1, 1, 0.55), { c: [1, 0.8, 0.55], r: 0.3, m: 0, e: 2.3, p: 68 }, 0, 0, 0.03); k.add(new THREE.TorusGeometry(0.105, 0.016, 8, 26), G.brass, 0, 0, 0.012); }

/** Niches: x along the tunnel, which wall (+1 = high z), what is in them. Green to begin with, then lamps. */
const NICHES: ReadonlyArray<readonly [number, 1 | -1, 'fern' | 'pot' | 'lamp']> = [[33.4, 1, 'fern'], [35.6, -1, 'pot'], [38.6, 1, 'fern'], [41.6, -1, 'fern'], [44.3, -1, 'pot'], [48.6, -1, 'lamp'], [51.6, 1, 'lamp']];
function way(k: Citadel): void {
  k.mood = { ambient: [1.9, 1.6, 1.2], haze: [0.03, 0.026, 0.018, 0.012], env: 0.9 }; const path = tunnelPath(0.42), n = path.length - 1, dir = (i: number): readonly [number, number] => { if (path[i]![0] >= T.bends[3]) return [1, 0]; const a = path[Math.max(0, i - 1)]!, b = path[Math.min(n, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const at = (i: number, a: number, y: number): V => { const [x, z] = path[i]!, [dx, dz] = dir(i); return [x - dz * a, G0 + y, z + dx * a]; }; // a: to the high-z side
  const L = [0]; for (let i = 1; i <= n; i++) L.push(L[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1])); const all = L[n]!;
  const y0 = 0.5, y1 = T.spring, near = (x: number): number => path.reduce((b, p, i) => (Math.abs(p[0] - x) < Math.abs(path[b]![0] - x) ? i : b), 0), gaps = [...NICHES.map(([x, s]) => ({ i: near(x) - 1, m: 2, s, y0 })), { i: near(REST.x - REST.len / 2), m: near(REST.x + REST.len / 2) - near(REST.x - REST.len / 2), s: 1 as const, y0: 0.42 }];
  const skin = (i0: number, i1: number, a: (v: number) => P2, m: number, s: Surf, len: number, v0: number): void => patch(k, i1 - i0, m, (u, v) => { const [q, y] = a(v); return at(i0 + Math.round(u * (i1 - i0)), q, y); }, s, (u, v) => [L[i0 + Math.round(u * (i1 - i0))]!, v0 + len * v]);
  const s0 = near(SQ0), s1 = near(SQ1), cell = 4, iStraight = path.findIndex(([x]) => x >= T.bends[3]), h = T.half, zMid = T.z[0], z0 = zMid - h;
  const BYPASS_DOORS: ReadonlyArray<readonly [number, number]> = [[52.85, 54.25], [62.05, 63.35]], doorH = 2.2, rVault = T.crown - T.spring, tTop = Math.asin((doorH - T.spring) / rVault), vTop = tTop / Math.PI, aTop = -h * Math.cos(tTop), zTop = zMid + aTop;
  const floorS: Surf = { ...S.slab, c: [0.44, 0.42, 0.35], r: 0.4 }, con: Surf = { ...S.concrete, c: [0.38, 0.36, 0.32] };
  for (let i = 0; i < iStraight; ) { const e = Math.min(iStraight, i + cell), s = tile((L[i]! + L[e]!) / 2 / all); skin(i, e, (v) => { const t = Math.PI * (1 - v); return [h * Math.cos(t), T.spring + rVault * Math.sin(t)]; }, 16, s, 3.77, 1.35);
    for (const d of [1, -1] as const) for (let j = i; j < e; j++) { const g = gaps.find((q) => q.s === d && j >= q.i && j < q.i + q.m); skin(j, j + 1, (v) => [d * h, (g ? g.y0 : y1) * v], 1, s, g ? g.y0 : y1, 0); } skin(i, e, (v) => [-h + 2 * h * v, 0.002], 1, floorS, 2.4, 0); i = e; }
  const straightSkin = (xA: number, xB: number, uA: number, a: (v: number) => P2, m: number, s: Surf, len: number, v0: number, vMap = (v: number): number => v): void => { const nu = Math.max(1, Math.round((xB - xA) / 0.42)); patch(k, nu, m, (u, v) => { const [q, y] = a(vMap(v)); return [xA + (xB - xA) * u, G0 + y, zMid + q]; }, s, (u, v) => [uA + (xB - xA) * u, v0 + len * vMap(v)]); };
  for (const [xa, xb, u0] of [[path[iStraight]![0], SQ0, L[iStraight]!], [SQ1, path[n]![0], L[s1]! + (SQ1 - path[s1]![0])]] as const) {
    const xs = [...new Set([xa, xb, ...BYPASS_DOORS.flat()])].filter((x) => x >= xa - 1e-6 && x <= xb + 1e-6).sort((p, q) => p - q);
    for (let j = 0; j + 1 < xs.length; j++) {
      const a = xs[j]!, b = xs[j + 1]!, mid = (a + b) / 2, isDoor = BYPASS_DOORS.some(([d0, d1]) => mid > d0 && mid < d1), ua = u0 + (a - xa), s = tile((ua + u0 + (b - xa)) / 2 / all);
      if (isDoor) straightSkin(a, b, ua, (v) => { const t = Math.PI * (1 - v); return [h * Math.cos(t), T.spring + rVault * Math.sin(t)]; }, 12, s, 3.77, 1.35, (v) => vTop + (1 - vTop) * v);
      else { straightSkin(a, b, ua, (v) => { const t = Math.PI * (1 - v); return [h * Math.cos(t), T.spring + rVault * Math.sin(t)]; }, 16, s, 3.77, 1.35); straightSkin(a, b, ua, (v) => [-h, y1 * v], 1, s, y1, 0); }
      straightSkin(a, b, ua, (v) => [h, y1 * v], 1, s, y1, 0); straightSkin(a, b, ua, (v) => [-h + 2 * h * v, 0.002], 1, floorS, 2.4, 0);
    }
  }
  // dormer recesses & concrete collars for the two disguised bypass doorways on the straight south wall (z = 47.0)
  for (const [d0, d1] of BYPASS_DOORS) {
    k.face([d0, G0 + doorH, z0], [d1, G0 + doorH, z0], [d1, G0 + doorH, zTop], [d0, G0 + doorH, zTop], con, d0, z0); // horizontal soffit facing down
    const arc: Array<readonly [number, number]> = Array.from({ length: 11 }, (_, q) => { const t = (tTop * q) / 10; return [zMid - h * Math.cos(t), G0 + T.spring + rVault * Math.sin(t)] as const; });
    for (const [xFace, flip] of [[d0, false], [d1, true]] as const) {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], C: V = [xFace, G0 + doorH, z0], nx = flip ? -1 : 1;
      for (let q = 0; q + 1 < arc.length; q++) {
        const p0: V = [xFace, arc[q]![1], arc[q]![0]], p1: V = [xFace, arc[q + 1]![1], arc[q + 1]![0]], tri = flip ? [C, p0, p1] : [C, p1, p0];
        for (const p of tri) { pos.push(...p); nor.push(nx, 0, 0); uv.push(p[2], p[1]); }
      }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); k.add(cg, con, 0, 0, 0, 0, 0, 0, 'keep');
    }
    const cW = 0.09, cD = 0.048, zLintelF = zTop + cD * Math.cos(tTop);
    const frontPt = (q: number): readonly [number, number] => { if (q === 11) return [zLintelF, G0 + doorH] as const; const t = (tTop * q) / 10, [z, y] = arc[q]!; return [z + cD * Math.cos(t), y - cD * Math.sin(t)] as const; };
    const backArc: Array<readonly [number, number]> = [...arc, [zTop, G0 + doorH] as const];
    for (const [xIn, sOut] of [[d0, -1], [d1, 1]] as const) {
      const xOut = xIn + sOut * cW, xA = Math.min(xIn, xOut), xB = Math.max(xIn, xOut);
      k.box(xA, G0, z0, xB, G0 + T.spring, z0 + cD, con, 0.008);
      for (let q = 0; q < 11; q++) {
        const [zb0, yb0] = backArc[q]!, [zb1, yb1] = backArc[q + 1]!, [zf0, yf0] = frontPt(q), [zf1, yf1] = frontPt(q + 1);
        const fIn0: V = [xIn, yf0, zf0], fIn1: V = [xIn, yf1, zf1], fOut0: V = [xOut, yf0, zf0], fOut1: V = [xOut, yf1, zf1];
        const bIn0: V = [xIn, yb0, zb0], bIn1: V = [xIn, yb1, zb1], bOut0: V = [xOut, yb0, zb0], bOut1: V = [xOut, yb1, zb1];
        if (sOut < 0) {
          k.face(fOut0, fIn0, fIn1, fOut1, con);
          k.face(fIn0, bIn0, bIn1, fIn1, con);
          k.face(bOut0, fOut0, fOut1, bOut1, con);
        } else {
          k.face(fIn0, fOut0, fOut1, fIn1, con);
          k.face(bIn0, fIn0, fIn1, bIn1, con);
          k.face(fOut0, bOut0, bOut1, fOut1, con);
        }
      }
    }
    k.box(d0 - cW, G0 + doorH, z0, d1 + cW, G0 + doorH + 0.075, zLintelF, con, 0.008);
  }
  armour(k, at, s0, s1);
  for (const g of gaps) { const d = g.s, h = T.half, dp = 0.36, s: Surf = { ...G.plaster, c: [0.52, 0.5, 0.4] }, P = (i: number, o: number, y: number): V => at(i, d * (h + o), y), a = g.i, b = g.i + g.m; const f = (p: V, q: V, r: V, t: V, m: Surf): void => k.face(p, q, r, t, m); f(P(a, dp, g.y0), P(b, dp, g.y0), P(b, dp, y1), P(a, dp, y1), s); f(P(a, 0, g.y0), P(b, 0, g.y0), P(b, dp, g.y0), P(a, dp, g.y0), G.stone); f(P(a, 0, y1), P(b, 0, y1), P(b, dp, y1), P(a, dp, y1), s); f(P(a, 0, g.y0), P(a, dp, g.y0), P(a, dp, y1), P(a, 0, y1), s); f(P(b, 0, g.y0), P(b, dp, g.y0), P(b, dp, y1), P(b, 0, y1), s);
    const o = [P(a, 0, g.y0), P(b, 0, g.y0), P(b, 0, y1), P(a, 0, y1), P(a, 0, g.y0)], [dx, dz] = dir(a + 1), out: V = [d * dz, 0, -d * dx]; for (let q = 0; q < 4; q++) { const A1 = o[q]!, B1 = o[q + 1]!; k.rod([A1[0] + out[0] * 0.006, A1[1], A1[2] + out[2] * 0.006], [B1[0] + out[0] * 0.006, B1[1], B1[2] + out[2] * 0.006], 0.014, G.brass, 8); } }
  NICHES.forEach(([x, d, what], q) => { const i = near(x), [px, py, pz] = at(i, d * (T.half + 0.17), 0.5), [dx, dz] = dir(i); k.at(px, py, pz, Math.atan2(d * dz, -d * dx), () => { if (what === 'lamp') { k.at(0, 0.0, 0, 0, () => lantern(k, 0, 0, 0)); k.at(0.24, 0, 0, 0, () => mug(k, 0, 0, 0, [0.62, 0.55, 0.42], q)); } else if (what === 'fern') { k.box(-0.38, 0, -0.13, 0.38, 0.12, 0.13, G.rust, 0.02); for (let j = 0; j < 4; j++) k.at(-0.27 + j * 0.18, 0.02, 0, j * 2 + q, () => plant(k, 0, 0, 0, 0.42 + 0.12 * (j % 2), j % 2, S.soil)); blooms(k, -0.33, 0.33, 0.2, 0.08, 9, q); } else { plant(k, -0.2, 0, 0, 0.55, 2, G.cream); plant(k, 0.14, 0, 0.02, 0.4, 0, G.rust); } }); });
  // ribs of steel where two lengths of tile meet, a brass handrail on the inner side of each bend
  const hoop = oval(T.half, T.spring, T.crown, 20, true); const inn = inward(hoop); for (let i = 5; i < n - 2; i += 8) { if ((i > s0 - 3 && i < s1 + 3) || gaps.some((g) => i >= g.i - 1 && i <= g.i + g.m) || BYPASS_DOORS.some(([d0, d1]) => path[i]![0] >= d0 - 0.14 && path[i]![0] <= d1 + 0.14)) continue; const [dx, dz] = dir(i); mould(k, hoop.map(([a, y]) => at(i, a, y)), (q) => [-dz * inn[q]![0], inn[q]![1], dx * inn[q]![0]], () => [dx, 0, dz], block2(0.075, 0.03, 0.01), G.brass); }
  for (const [d, a, b] of [[-1, 2, near(44)], [1, near(47.4), s0 - 3]] as const) { const pts: V[] = []; for (let i = a; i <= b; i += 2) pts.push(at(i, d * (T.half - 0.075), 0.94)); k.pipe(pts, 0.019, G.brass, 0.1, 8); for (let i = 1; i < pts.length; i += 3) { const p = pts[i]!, q = at(a + i * 2, d * T.half, 0.9); k.rod(p, q, 0.008, STEEL, 6); } }
  // half way: a seat let into the wall where nobody can see either end
  { const i = near(REST.x), [px, , pz] = at(i, T.half + 0.36, 0), [dx, dz] = dir(i); k.at(px, G0, pz, Math.atan2(dz, -dx), () => { const w = REST.len; k.box(-w / 2, 0, 0.36, w / 2, 0.38, 0.62, G.oakV, 0.01); k.add(block(-w / 2 - 0.02, 0.38, 0.04, w / 2 + 0.02, 0.425, 0.66, 0.012), G.oak); k.add(cushion(-w / 2 + 0.03, 0.425, 0.05, w / 2 - 0.03, 0.52, 0.64, 0.04, 0.015, 3), { ...S.wool, c: [0.17, 0.24, 0.155] }); k.add(cushion(-0.2, 0, -0.06, 0.2, 0.34, 0.06, 0.05, 0.03, 5), G.plaidRust, -0.7, 0.52, 0.16, 0.3, -0.2); k.at(0.55, 0.525, 0.6, 0, () => thrown(k, 0.4, 0.24, G.knit, 4)); k.print(1.3, 0.14, 300, letters('HALF WAY. SIT DOWN.', '#6b5a36'), 0, 1.18, 0.006, 0, 0, 0, undefined, { r: 0.7 }); lantern(k, 0.86, 0.525, 0.2); }); }
  // where the round tunnel meets the two square stairwells
  for (const [i, d, zc] of [[0, -1, 48.2], [n, 1, 48.2]] as const) { const x = path[i]![0]; k.at(x + d * 0.004, G0, zc, d > 0 ? Math.PI / 2 : -Math.PI / 2, () => { const top = F - G0 - (d > 0 ? 0.3 : 0.35), pts = oval(T.half - 0.001, T.spring, T.crown, 24, false), s = new THREE.Shape([[-T.half, T.spring], ...pts, [T.half, T.spring], [T.half, top], [-T.half, top]].map(([a, b]) => new THREE.Vector2(a!, b!))); k.add(new THREE.ShapeGeometry(s), i ? wood : tile(0), 0, 0, 0, 0, 0, 0, 'keep'); const c = oval(T.half, T.spring, T.crown, 24, true), m = inward(c); mould(k, c.map(([a, b]): V => [a - m[c.findIndex((q) => q[0] === a && q[1] === b)]![0] * -0.05, b, 0]), () => [0, 0, 1], (q) => [m[q]![0], m[q]![1], 0], block2(0.12, 0.03, 0.01), STEEL); if (!i) k.print(1.5, 0.17, 300, letters('TO THE GREAT LOCK', '#e6dcba'), 0, 2.78, 0.006, 0, 0, 0, undefined, { r: 0.6 }); else k.print(1.5, 0.17, 300, letters('TO THE GARDEN', '#5a6e55'), 0, 2.8, 0.006, 0, 0, 0, undefined, { r: 0.6 }); }); }
  // light: opal globes let into the crown, closer together where the tunnel turns
  for (const x of [32.6, 37.0, 41.0, 45.0, 49.0, 53.0, 62.8]) { const i = near(x), p = at(i, 0, T.crown - 0.03); k.at(p[0], p[1], p[2], 0, () => { k.add(new THREE.SphereGeometry(0.11, 18, 10).scale(1, 0.6, 1), { c: [1, 0.8, 0.55], r: 0.3, m: 0, e: 2.6, p: 68 }, 0, -0.02, 0); k.add(new THREE.TorusGeometry(0.12, 0.018, 8, 26).rotateX(Math.PI / 2), G.brass); }); k.lamp(p[0], p[1] - 0.16, p[2], 7.2 - 2.8 * (L[i]! / all), { reach: 5, color: [1, 0.78 + 0.1 * (L[i]! / all), 0.5 + 0.24 * (L[i]! / all)] }); }
}
/** Seven metres no machine gets through: a pressure hull of thick rings set in concrete, as wide as a pair of shoulders turned sideways. */
function armour(k: Citadel, at: (i: number, a: number, y: number) => V, s0: number, s1: number): void {
  const x0 = SQ0, x1 = SQ1, zc = 48.2, y = T.y, h = SQ_H, w = SQ_HALF, e = 0.14; void at; void s0; void s1;
  // outline of the bore from one foot over to the other
  const bore = (g: number): P2[] => { const r = e + g * 0.5, W = w + g, H = h + g, p: P2[] = [[-W, 0]]; for (let i = 0; i <= 7; i++) { const a = Math.PI - (Math.PI / 2) * (i / 7); p.push([-W + r + r * Math.cos(a), H - r + r * Math.sin(a)]); } for (let i = 0; i <= 7; i++) { const a = Math.PI / 2 - (Math.PI / 2) * (i / 7); p.push([W - r + r * Math.cos(a), H - r + r * Math.sin(a)]); } p.push([W, 0]); return p; };
  const inner = bore(0), nIn = inward(inner), con: Surf = { ...S.concrete, c: [0.36, 0.34, 0.3] }; patch(k, 22, inner.length - 1, (u, v) => { const [a, b] = inner[Math.round(v * (inner.length - 1))]!; return [x0 + (x1 - x0) * u, y + b, zc + a]; }, HULL, (u, v) => [(x1 - x0) * u, 3.7 * v]); ground(k, x0 - 0.02, x1 + 0.02, zc - w, zc + w, y + 0.004, { c: [0.155, 0.17, 0.14], r: 0.55, m: 0.2, p: LOCK.studs });
  // rings: every half metre a rib as thick as a wrist, bolted to the next; bronze at every fourth
  for (let i = 0; i <= 14; i++) { const x = x0 + 0.06 + ((x1 - x0 - 0.12) * i) / 14, big = i % 7 === 0, s = i % 2 ? HULL : tint(HULL, 0.82); mould(k, inner.map(([a, b]): V => [x, y + b, zc + a]), (q) => [0, nIn[q]![1], nIn[q]![0]], () => [1, 0, 0], block2(big ? 0.15 : 0.1, big ? 0.05 : 0.036, 0.012), big ? BRONZE : s); if (!big) for (const [a, b, ry] of [[-w + 0.004, 0.35, 0], [-w + 0.004, 0.8, 0], [-w + 0.004, 1.25, 0], [w - 0.004, 0.35, Math.PI], [w - 0.004, 0.8, Math.PI], [w - 0.004, 1.25, Math.PI]] as const) k.many('hullBolt', (g) => g.add(rivet(0.02), STEEL), x + 0.13, y + b, zc + a, ry); }
  // the two faces: concrete as thick as the hill, a flange bolted on, hazard-free: a warm word
  for (const [x, d] of [[x0, -1], [x1, 1]] as const) k.at(x, y, zc, d < 0 ? -Math.PI / 2 : Math.PI / 2, () => {
    const p = oval(T.half - 0.001, T.spring, T.crown, 24, false), sh = new THREE.Shape([[-T.half, 0], [-T.half, T.spring], ...p, [T.half, T.spring], [T.half, 0], [w, 0], ...[...bore(0)].reverse().slice(1, -1), [-w, 0]].map(([a, b]) => new THREE.Vector2(a!, b!))); k.add(new THREE.ShapeGeometry(sh, 4), con, 0, 0, 0, 0, 0, 0, 'keep');
    for (const [g, W, D, m] of [[0.13, 0.26, 0.09, HULL], [0.02, 0.05, 0.12, BRONZE], [0.27, 0.03, 0.1, BRONZE]] as const) { const q = bore(g), nq = inward(q); mould(k, q.map(([a, b]): V => [a, b, 0]), () => [0, 0, 1], (i) => [nq[i]![0], nq[i]![1], 0], block2(W, D, 0.018), m); } const q = bore(0.15); for (const [a, b] of [[-w - 0.15, 0.3], [-w - 0.15, 0.62], [-w - 0.15, 0.94], [-w - 0.15, 1.26], [w + 0.15, 0.3], [w + 0.15, 0.62], [w + 0.15, 0.94], [w + 0.15, 1.26], [-0.2, h + 0.15], [0, h + 0.15], [0.2, h + 0.15]] as const) { k.turn([[0.03, 0], [0.03, 0.022], [0.022, 0.03], [0, 0.03]], STEEL, a, b, 0.09, 6, Math.PI / 2); } void q;
    k.at(0, h + 0.55, 0.0, 0, () => { k.box(-0.62, -0.14, 0, 0.62, 0.14, 0.02, G.brass, 0.006); k.print(1.18, 0.23, 420, plateText, 0, 0, 0.0215, 0, 0, 0, 'squeeze', { r: 0.36, m: 0.5 }); }); for (const s of [-1, 1]) k.at(s * 0.82, 1.55, 0, 0, () => opal(k));
    if (d < 0) k.at(-0.91, 1.08, 0, 0, () => { k.box(-0.25, -0.22, 0, 0.25, 0.22, 0.02, SAGE_DARK, 0.01); k.print(0.46, 0.39, 420, sideways, 0, 0, 0.0215); }); else k.at(0.91, 1.08, 0, 0, () => { k.box(-0.25, -0.22, 0, 0.25, 0.22, 0.02, SAGE_DARK, 0.01); k.print(0.46, 0.39, 420, sideways, 0, 0, 0.0215); });
  });
  // work lamps let into the crown: caged, warm, one every two metres
  for (let i = 0; i < 4; i++) { const x = x0 + 0.85 + i * 1.77; k.at(x, y + h - 0.006, zc, 0, () => { k.box(-0.13, -0.022, -0.06, 0.13, 0.002, 0.06, BRONZE, 0.01); k.box(-0.105, -0.03, -0.04, 0.105, -0.02, 0.04, { c: LAMP, r: 0.4, m: 0, e: 5 }, 0.004); for (const q of [-0.06, 0, 0.06]) k.rod([q, -0.036, -0.055], [q, -0.036, 0.055], 0.0045, STEEL, 6); }); k.lamp(x, y + h - 0.16, zc, 1.5, { reach: 2.3, color: [1, 0.76, 0.48], cut: 0.05 }); }
  for (const s of [-1, 1]) k.rod([x0 + 0.1, y + 0.92, zc + s * (w - 0.045)], [x1 - 0.1, y + 0.92, zc + s * (w - 0.045)], 0.011, G.brass, 8);
}
const plateText: Draw = (g, w, h) => { g.fillStyle = '#b08d4a'; g.fillRect(0, 0, w, h); text(g, 'ARMOURED SQUEEZE', w / 2, h * 0.24, h * 0.24, '#33240c', { spacing: 0.12, max: w * 0.92 }); text(g, 'CANNOT BE CRUSHED', w / 2, h * 0.52, h * 0.2, '#33240c', { spacing: 0.16, max: w * 0.88 }); text(g, '120 mm RING STEEL   2 m CONCRETE   RATED 40 MN', w / 2, h * 0.79, h * 0.13, '#33240c', { spacing: 0.08, max: w * 0.92 }); };
const sideways: Draw = (g, w, h) => { g.fillStyle = '#22362b'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#efe3c2'; g.lineCap = 'round'; g.lineWidth = h * 0.03; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w * (0.2 + 0.095 * s), h * 0.12); g.lineTo(w * (0.2 + 0.095 * s), h * 0.88); g.stroke(); } g.beginPath(); g.arc(w * 0.215, h * 0.28, h * 0.055, 0, 7); g.fill(); g.lineWidth = h * 0.07; g.beginPath(); g.moveTo(w * 0.2, h * 0.42); g.lineTo(w * 0.19, h * 0.62); g.stroke(); g.lineWidth = h * 0.045; g.beginPath(); g.moveTo(w * 0.19, h * 0.62); g.lineTo(w * 0.225, h * 0.73); g.lineTo(w * 0.195, h * 0.85); g.stroke(); for (const [i, s] of ['Turn sideways.', 'Mind your head.', '7 metres.'].entries()) text(g, s, w * 0.38, h * (0.28 + 0.22 * i), h * 0.125, '#efe3c2', { align: 'left', weight: 500, spacing: 0, max: w * 0.58 }); };
/** The door to Main Street, on its rail against the street's face of the wall: middle at floor level, clean side -z. */
function exitLeaf(k: Citadel): void {
  const w = 0.86, h = 2.32, B: Surf = { ...SAGE, c: [0.185, 0.26, 0.18], m: 0.15 }; k.add(block(-w, 0.02, -0.045, w, h, 0.045, 0.02), B);
  for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => { for (const y of [0.3, 1.2, h - 0.16]) k.box(-w + 0.04, y - 0.07, 0.045, w - 0.04, y + 0.07, 0.075, B, 0.012); for (const x of [-w + 0.11, w - 0.11]) k.box(x - 0.07, 0.06, 0.045, x + 0.07, h - 0.04, 0.07, B, 0.012); for (let i = 0; i < 9; i++) for (const y of [0.3, 1.2, h - 0.16]) k.many('exitRivet', (b) => b.add(rivet(0.014), STEEL), -w + 0.18 + i * 0.17, y, 0.075); k.box(-w, 0.02, 0.045, w, 0.16, 0.055, S.brass, 0.004); });
  k.print(1.24, 0.3, 330, signboard('Main Street', 'OPENS FROM THE OTHER SIDE'), 0, 1.72, 0.047); k.at(0, 0, 0, Math.PI, () => { k.print(1.24, 0.3, 330, signboard('The Garden', 'OUT ONLY'), 0, 1.72, 0.047); k.rod([0.5, 0.95, 0.12], [0.5, 1.45, 0.12], 0.016, G.brass, 10); for (const y of [1.0, 1.4]) k.rod([0.5, y, 0.05], [0.5, y, 0.12], 0.011, G.brass, 8); }); for (const x of [-0.55, 0.55]) k.box(x - 0.03, 2.2, -0.09, x + 0.03, 2.44, -0.05, STEEL, 0.006);
}

export const PIECES: ZoneBuild['PIECES'] = {
  'tunnel.head': { sheet: 1536, build: head, from: ['airlock'] },
  'tunnel.way': { sheet: 768, build: way },
  'tunnel.exit': { sheet: 512, build: exitLeaf, host: 'tunnel.head', from: ['airlock', 'spine'] },
  'tunnel.bypass': { sheet: 1024, build: (k) => buildBypassCorridor(k, CHAMBERS.bpGarden) },
  'tunnel.bpGardenA': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpGarden, 'a'), host: 'tunnel.way' },
  'tunnel.bpGardenB': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpGarden, 'b'), host: 'tunnel.way' },
};
void tunnelZ;
