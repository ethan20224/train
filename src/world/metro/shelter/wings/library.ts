import * as THREE from 'three';
import { rng, type P2 } from '../../../concourse/geo';
import { S, cut, plate, rod, tint, turn, type Bag, type Surf } from '../bag';
import { G } from '../lodge/finish';
import { banker, sconce, type Lodge } from '../lodge/kit';
import { leatherChair, thrown } from '../lodge/props';
import { clock, openBook } from '../rooms/command';
import { framed } from '../rooms/entrance';
import { RUG_GREEN, poster, rug, type Draw, type Kit, type P3 } from '../rooms/kit';
import { lakeside } from '../rooms/living';
import { chair, lantern, mug, plant, sofa, wool } from '../rooms/props';
import type { Side } from '../rooms/shell';
import { GLOWS, HOME, METAL, STEEL, WOOD, WOODS, WOODV, board, glow, hall, side, slab } from './kit';
import { LB, LIB, WR } from './plan';

/** The library: two storeys of shelves round one tall room, a gallery on every side, ladders on brass rails, green lamps, a fire to sit by. */
const R = WR.library, Y = R.y, U = LB.y, D = LB.depth, SH = LIB.shelf, CASE: Surf = HOME ? { ...G.oakV, c: [0.4, 0.225, 0.095] } : STEEL, EDGE: Surf = HOME ? G.oakS : tint(STEEL, 1.15), BACK: Surf = HOME ? { ...G.dark, c: [0.11, 0.052, 0.024] } : tint(STEEL, 0.45);
const IN = { x0: R.x0 + D, x1: R.x1 - D, z0: R.z0 + D, z1: R.z1 - D }, HEARTH: readonly [number, number] = [75.55, 77.95], RUN = 0.9;

const COVERS: readonly P3[] = [[0.15, 0.05, 0.028], [0.05, 0.078, 0.05], [0.055, 0.068, 0.085], [0.24, 0.155, 0.07], [0.12, 0.062, 0.034], [0.34, 0.28, 0.185], [0.095, 0.05, 0.052], [0.085, 0.082, 0.07], [0.2, 0.095, 0.042], [0.27, 0.2, 0.12], [0.075, 0.045, 0.03]];
/** 0.9 m of books, spines on z = 0: only the faces anybody can see. */
function bookRun(b: Bag, v: number, tall: number): void {
  const r = rng(700 + v * 13), P: number[] = [], C: number[] = []; let x = 0.004, set = 0, h = 0, w = 0, c: P3 = COVERS[0]!;
  const quad = (a: P3, d: P3, e: P3, f: P3, col: P3): void => { P.push(...a, ...d, ...e, ...a, ...e, ...f); for (let i = 0; i < 6; i++) C.push(...col); };
  while (x < RUN - 0.025) {
    if (set-- <= 0) { set = r() < 0.4 ? 3 + Math.floor(r() * 5) : 0; h = tall * (0.62 + 0.3 * r()); w = 0.022 + 0.032 * r(); c = COVERS[Math.floor(r() * COVERS.length)]!; const k = 0.7 + 0.7 * r(); c = [c[0] * k, c[1] * k, c[2] * k]; if (r() < 0.06) { x += 0.05 + 0.07 * r(); continue; } }
    const q = Math.min(w, RUN - 0.004 - x), z = -0.012 * r(), x1 = x + q - 0.0015, bk = -0.19, lit: P3 = [c[0] * 1.0, c[1], c[2]], pg: P3 = [0.5, 0.42, 0.29];
    quad([x, 0, z], [x1, 0, z], [x1, h, z], [x, h, z], lit); quad([x, h, z], [x1, h, z], [x1, h, bk], [x, h, bk], pg); quad([x, 0, bk], [x, 0, z], [x, h, z], [x, h, bk], [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]); quad([x1, 0, z], [x1, 0, bk], [x1, h, bk], [x1, h, z], [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]);
    if (w > 0.03) { const g: P3 = r() < 0.6 ? [0.55, 0.36, 0.13] : [0.5, 0.44, 0.32]; for (const [a, e] of [[0.72, 0.84], [0.14, 0.17]] as const) quad([x + 0.004, h * a, z + 0.0012], [x1 - 0.004, h * a, z + 0.0012], [x1 - 0.004, h * e, z + 0.0012], [x + 0.004, h * e, z + 0.0012], g); }
    x += q;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); // colours: one part a cover
  for (let i = 0; i < P.length / 18; i++) { const p = new THREE.BufferGeometry(); p.setAttribute('position', new THREE.Float32BufferAttribute(P.slice(i * 18, i * 18 + 18), 3)); p.computeVertexNormals(); b.add(p, { c: [C[i * 18]!, C[i * 18 + 1]!, C[i * 18 + 2]!], r: 0.62, m: 0 }); }
}
/** Shelves along a wall from u0 to u1 (world coordinates along it), standing at `y0` over the floor, `h` high. */
function shelves(k: Kit, s: Side, u0: number, u1: number, y0: number, h: number, seed: number): void {
  side(k, R, s, (sg) => {
    const a = Math.min(sg * u0, sg * u1), b = Math.max(sg * u0, sg * u1), n = Math.max(1, Math.round((b - a) / (RUN + 0.035))), p = (b - a) / n, base = 0.14, rows = Math.max(3, Math.round((h - base - 0.12) / 0.345)), ph = (h - base - 0.12) / rows, r = rng(seed);
    k.face([a, y0, 0.015], [b, y0, 0.015], [b, y0 + h, 0.015], [a, y0 + h, 0.015], BACK, a, y0); k.box(a, y0, 0.02, b, y0 + base, SH - 0.03, tint(CASE, 0.6), 0.004); k.box(a - 0.02, y0 + h - 0.12, 0, b + 0.02, y0 + h, SH + 0.025, EDGE, 0.008); k.box(a - 0.03, y0 + h - 0.02, 0, b + 0.03, y0 + h + 0.03, SH + 0.055, EDGE, 0.01);
    for (let j = 0; j < rows; j++) k.box(a, y0 + base + j * ph - 0.024, 0.016, b, y0 + base + j * ph, SH - 0.006, CASE, 0.003);
    for (let i = 0; i <= n; i++) k.box(a + i * p - 0.018, y0, 0.016, a + i * p + 0.018, y0 + h - 0.1, SH, EDGE, 0.005);
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { const v = Math.floor(r() * 6), c = 0.86 + 0.3 * r(); k.many(`books${v}`, (q) => bookRun(q, v, 0.29), a + i * p + 0.02, y0 + base + j * ph, SH - 0.045 - 0.02 * r(), 0, [c, c, c], 0, 0, [(p - 0.04) / RUN, Math.min(1, (ph - 0.045) / 0.27), 1]); }
    // what the shelf holds, on brass
    for (let i = 0; i < n; i += 3) k.print(0.3, 0.07, 300, (g, w, H) => { g.fillStyle = HOME ? '#c49a4c' : '#ddd2b2'; g.fillRect(0, 0, w, H); g.fillStyle = '#1f1810'; g.font = `700 ${H * 0.6}px "Baskerville", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SUBJECT[(seed + i) % SUBJECT.length]!, w / 2, H * 0.54, w * 0.92); }, a + (i + 0.5) * p, y0 + h - 0.06, SH + 0.027, 0, 0, 0, `sub${(seed + i) % SUBJECT.length}`, { r: 0.4 });
    k.rod([a + 0.05, y0 + h - 0.16, SH + 0.045], [b - 0.05, y0 + h - 0.16, SH + 0.045], 0.014, METAL, 10); for (let i = 0; i <= n; i += 2) k.rod([Math.min(b - 0.06, Math.max(a + 0.06, a + i * p)), y0 + h - 0.16, SH - 0.01], [Math.min(b - 0.06, Math.max(a + 0.06, a + i * p)), y0 + h - 0.16, SH + 0.045], 0.008, METAL, 6); // the ladders' rail
  });
}
const SUBJECT = ['RIVERS', 'RAILWAYS', 'POETRY', 'BIRDS', 'BREAD', 'STARS', 'LETTERS', 'GEOLOGY', 'THE SEA', 'MUSIC', 'GARDENS', 'BRIDGES', 'SHORT STORIES', 'MEDICINE', 'MAPS', 'CLOCKS', 'LONG STORIES', 'WEATHER'];
/** Rolling ladder leaning on its rail. In the frame of its wall, at x. */
function ladder(k: Kit, x: number, h: number): void {
  const top = h - 0.14, z1 = SH + 0.05, z0 = SH + 0.62; k.at(x, 0, 0, 0, () => {
    for (const s of [-0.21, 0.21]) { k.add(rod([s, 0.09, z0], [s, top + 0.1, z1 - 0.015], 0.019, 8), WOODS); k.add(new THREE.TorusGeometry(0.05, 0.016, 8, 18).rotateY(Math.PI / 2), S.rubber, s, 0.066, z0); k.box(s - 0.022, 0.04, z0 - 0.03, s + 0.022, 0.13, z0 + 0.03, METAL, 0.004); k.pipe([[s, top - 0.06, z1 + 0.05], [s, top + 0.05, z1 + 0.05], [s, top + 0.05, z1 - 0.03]], 0.009, METAL, 0.03, 6); }
    const n = Math.floor((top - 0.2) / 0.27); for (let i = 1; i <= n; i++) { const t = (i * 0.27) / top, z = z0 + (z1 - z0) * t; k.box(-0.21, i * 0.27 - 0.012, z - 0.045, 0.21, i * 0.27 + 0.012, z + 0.045, WOODS, 0.004); }
    k.add(rod([0.24, 1.0, z0 - 0.13], [0.24, 1.75, z0 - 0.3], 0.01, 6), METAL);
  });
}
/** Balustrade from (x0, z0) to (x1, z1) on the gallery's floor. */
function rail(k: Kit, a: readonly [number, number], b: readonly [number, number], ya: number = U, yb: number = U): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dy = yb - ya, P = (t: number, h: number): P3 => [a[0] + (b[0] - a[0]) * t, Y + ya + dy * t + h, a[1] + (b[1] - a[1]) * t], n = Math.max(2, Math.round(L / 0.125));
  k.add(rod(P(0, 1.02), P(1, 1.02), 0.032, 10), WOODS); k.add(rod(P(0, 0.1), P(1, 0.1), 0.014, 6), METAL); k.add(rod(P(0, 0.9), P(1, 0.9), 0.01, 6), METAL);
  for (let i = 1; i < n; i++) { const p = P(i / n, 0.1); if (HOME) k.many('baluster', (g) => g.add(turn([[0.008, 0], [0.008, 0.25], [0.017, 0.33], [0.02, 0.4], [0.011, 0.47], [0.008, 0.55], [0.008, 0.8]], 7), G.iron), p[0], p[1], p[2]); else if (i % 2) k.many('baluster', (g) => g.add(rod([0, 0, 0], [0, 0.8, 0], 0.009, 5), STEEL), p[0], p[1], p[2]); }
  const m = Math.max(1, Math.round(L / 1.9)); for (let i = 0; i <= m; i++) { const p = P(i / m, 0); k.many('newel', (g) => { g.add(cut(-0.045, 0, -0.045, 0.045, 1.07, 0.045, 0.01), WOODS); g.add(new THREE.SphereGeometry(0.05, 14, 10), METAL, new THREE.Matrix4().setPosition(0, 1.12, 0)); }, p[0], p[1], p[2]); }
}
const atlas: Draw = (g, w, h) => { const r = rng(17); g.fillStyle = '#c9b98d'; g.fillRect(0, 0, w, h); g.fillStyle = '#7f9a8c'; g.fillRect(w * 0.04, h * 0.05, w * 0.92, h * 0.9); for (let i = 0; i < 9; i++) { const x = w * (0.12 + 0.76 * r()), y = h * (0.18 + 0.6 * r()); g.fillStyle = ['#d8c48a', '#c7a96b', '#b9b07a', '#cf9f72'][i % 4]!; g.beginPath(); for (let a = 0; a < 26; a++) { const q = h * (0.1 + 0.07 * r()); g.lineTo(x + 1.6 * q * Math.cos(a / 4.14), y + q * Math.sin(a / 4.14)); } g.fill(); } g.strokeStyle = 'rgba(40,30,18,0.35)'; for (let i = 1; i < 12; i++) { g.beginPath(); g.moveTo((w * i) / 12, h * 0.05); g.lineTo((w * i) / 12, h * 0.95); g.stroke(); if (i < 7) { g.beginPath(); g.moveTo(w * 0.04, (h * i) / 7); g.lineTo(w * 0.96, (h * i) / 7); g.stroke(); } } };

export function library(k: Kit): void {
  k.mood = HOME ? { ambient: [2.0, 1.46, 0.94], haze: [0.026, 0.018, 0.01, 0.007] } : { ambient: [1.25, 0.88, 0.56], haze: [0.022, 0.016, 0.009, 0.012] };
  const cx = (R.x0 + R.x1) / 2, H = R.h, ceil: Surf = HOME ? { ...G.creamBead, r: 0.75, c: [0.5, 0.43, 0.32] } : tint(S.concrete, 0.8);
  hall(k, 'library', { wall: HOME ? G.plasterGreen : S.concrete, floor: HOME ? G.herring : S.screed, ceil, trim: HOME ? G.oakS : WOODS });
  // ---- the shelves: below on three sides, above on all four
  const low = U - 0.32, high = H - U - 0.24; shelves(k, 'w', R.z0 + 0.02, R.z1 - 0.5, 0, low, 1); shelves(k, 'e', R.z0 + 0.02, R.z1 - 0.5, 0, low, 5); shelves(k, 'n', R.x0 + SH, HEARTH[0], 0, low, 9); shelves(k, 'n', HEARTH[1], R.x1 - SH, 0, low, 12);
  shelves(k, 'w', R.z0 + 0.02, R.z1 - 0.02, U, high, 3); shelves(k, 'e', R.z0 + 0.02, R.z1 - 0.02, U, high, 7); shelves(k, 'n', R.x0 + SH, R.x1 - SH, U, high, 10); shelves(k, 's', R.x0 + SH, R.x1 - SH, U, high, 15);
  for (const [s, u, up] of LIB.ladders) side(k, R, s, (sg) => k.at(0, up ? U : 0, 0, 0, () => ladder(k, sg * u, up ? high : low)));
  // ---- the gallery: floor on beams, a fascia, posts under its edge
  const f: Surf = HOME ? G.floor : tint(S.screed, 1.1), under: Surf = HOME ? { ...G.creamBead, r: 0.7 } : tint(S.concrete, 0.9), t = 0.22;
  for (const [x0, x1, z0, z1] of [[R.x0, R.x1, R.z0, IN.z0], [R.x0, R.x1, IN.z1, R.z1], [R.x0, IN.x0, IN.z0, IN.z1], [IN.x1, R.x1, IN.z0, IN.z1], ...LB.stairs.map(([a, b]) => [a, b, LB.land, LB.head] as const)] as const) { k.face([x0, Y + U, z1], [x1, Y + U, z1], [x1, Y + U, z0], [x0, Y + U, z0], f, x0, z0); k.face([x0, Y + U - t, z0], [x1, Y + U - t, z0], [x1, Y + U - t, z1], [x0, Y + U - t, z1], under, x0, z0); }
  const lip = (x0: number, z0: number, x1: number, z1: number): void => { k.box(Math.min(x0, x1) - (x0 === x1 ? 0.05 : 0), Y + U - t - 0.09, Math.min(z0, z1) - (z0 === z1 ? 0.05 : 0), Math.max(x0, x1) + (x0 === x1 ? 0.05 : 0), Y + U + 0.02, Math.max(z0, z1) + (z0 === z1 ? 0.05 : 0), HOME ? G.oakS : tint(S.concrete, 1.15), 0.012); k.box(Math.min(x0, x1) - (x0 === x1 ? 0.062 : 0), Y + U - 0.06, Math.min(z0, z1) - (z0 === z1 ? 0.062 : 0), Math.max(x0, x1) + (x0 === x1 ? 0.062 : 0), Y + U - 0.035, Math.max(z0, z1) + (z0 === z1 ? 0.062 : 0), METAL, 0.003); };
  lip(IN.x0, IN.z0, IN.x1, IN.z0); lip(IN.x0, IN.z1, IN.x1, IN.z1); lip(IN.x0, IN.z0, IN.x0, IN.z1); lip(IN.x1, IN.z0, IN.x1, IN.z1);
  for (const [x, z] of [[IN.x0, IN.z0], [IN.x1, IN.z0], [IN.x0, IN.z1], [IN.x1, IN.z1], [74.75, IN.z0], [78.75, IN.z0], [73.9, IN.z1], [79.6, IN.z1]] as const) k.at(x, Y, z, 0, () => { if (HOME) k.turn([[0.12, 0], [0.12, 0.14], [0.085, 0.18], [0.08, 0.6], [0.072, 2.5], [0.1, 2.58], [0.11, 2.72], [0.13, 2.8], [0.13, U - t - 0.08]], G.oakS, 0, 0, 0, 20); else k.box(-0.11, 0, -0.11, 0.11, U - t - 0.08, 0.11, tint(S.concrete, 1.1), 0.02); });
  const [wa, wb] = LB.stairs[0], [ea, eb] = LB.stairs[1];
  rail(k, [IN.x0, IN.z0], [IN.x1, IN.z0]); rail(k, [IN.x0, IN.z1], [IN.x1, IN.z1]); for (const x of [IN.x0, IN.x1]) { rail(k, [x, IN.z0], [x, LB.land]); rail(k, [x, LB.head], [x, IN.z1]); } for (const [a, b, o] of [[wa, wb, wb], [ea, eb, ea]] as const) { rail(k, [a, LB.land], [b, LB.land]); rail(k, [o, LB.land], [o, LB.head]); }
  // ---- two stairs, oak treads on a closed string
  const n = LB.steps, rise = U / n, going = (LB.foot - LB.head) / n; for (const [a, b] of LB.stairs) k.at((a + b) / 2, Y, LB.foot, Math.PI / 2, () => {
    const hw = (b - a) / 2, p: P2[] = [[0, 0]]; for (let i = 0; i < n; i++) p.push([i * going, (i + 1) * rise], [(i + 1) * going, (i + 1) * rise]); p.push([n * going, U - 0.34], [0.32, 0]); k.add(new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 2 * hw - 0.08, bevelEnabled: false }).translate(0, 0, -hw + 0.04), HOME ? { ...G.cream, c: [0.5, 0.43, 0.31] } : S.concrete);
    for (let i = 0; i < n; i++) { k.box(i * going - 0.03, (i + 1) * rise - 0.03, -hw + 0.02, (i + 1) * going, (i + 1) * rise + 0.004, hw - 0.02, HOME ? WOOD : S.screed, 0.006); k.box(i * going - 0.022, (i + 1) * rise + 0.001, -hw + 0.24, (i + 1) * going - 0.01, (i + 1) * rise + 0.012, hw - 0.24, HOME ? { ...G.velvetGreen, c: [0.04, 0.095, 0.055], r: 0.97 } : S.rubber, 0.003); k.rod([i * going + 0.012, (i + 1) * rise - rise + 0.02, -hw + 0.22], [i * going + 0.012, (i + 1) * rise - rise + 0.02, hw - 0.22], 0.006, METAL, 5); }
    for (const s of [-1, 1]) k.add(plate([[-0.06, 0], [0.32, 0], [n * going, U - 0.4], [n * going, U + 0.06], [0, 0.26], [-0.06, 0.2]], 0.045, 0.006), WOODS, 0, 0, s > 0 ? hw - 0.045 : -hw);
  });
  for (const [a, b] of LB.stairs) for (const x of [a + 0.02, b - 0.02]) rail(k, [x, LB.foot - 0.1], [x, LB.head + (Math.abs(x - (a < cx ? a : b)) < 0.1 ? 1.9 : 0)], 0.09, Math.abs(x - (a < cx ? a : b)) < 0.1 ? U - 1.9 * (U / (LB.foot - LB.head)) : U);

  // ---- the fire, and what stands round it
  side(k, R, 'n', (sg) => k.at(sg * (HEARTH[0] + HEARTH[1]) / 2, 0, 0, 0, () => {
    const w = HEARTH[1] - HEARTH[0]; k.box(-w / 2, 0, 0, w / 2, low, 0.3, HOME ? G.oakV : S.concrete, 0.01); const st: Surf = HOME ? G.stone : tint(S.concrete, 1.3);
    if (HOME) {
      slab(k, -0.95, 0, 0.28, -0.52, 1.18, 0.46, st); slab(k, 0.52, 0, 0.28, 0.95, 1.18, 0.46, st); slab(k, -0.95, 0.92, 0.28, 0.95, 1.2, 0.47, st); slab(k, -1.08, 1.2, 0.02, 1.08, 1.27, 0.56, G.oak, 0.02); slab(k, -1.05, 0, 0.28, 1.05, 0.05, 0.85, st); k.box(-0.52, 0.05, 0.302, 0.52, 0.92, 0.306, { c: [0.012, 0.01, 0.009], r: 0.95, m: 0 }, 0.001);
      for (let i = 0; i < 5; i++) k.add(rod([-0.32 + 0.02 * i, 0.12 + 0.05 * (i % 2), 0.36 + 0.03 * i], [0.3 - 0.03 * i, 0.13 + 0.06 * ((i + 1) % 2), 0.38 + 0.025 * i], 0.042, 9), { c: [0.09, 0.045, 0.025], r: 0.95, m: 0, p: 0 }); const r = rng(3); for (let i = 0; i < 60; i++) k.many('ember', (g) => g.add(new THREE.IcosahedronGeometry(0.026, 0), { c: [1, 0.26, 0.05], r: 1, m: 0, e: 2.6 }), -0.36 + 0.72 * r(), 0.06 + 0.05 * r(), 0.33 + 0.17 * r(), r() * 6, [0.5 + r(), 0.4 + r(), 0.6]); for (let i = 0; i < 7; i++) k.add(turn([[0, 0], [0.035, 0.04], [0.04, 0.09], [0.018, 0.2], [0, 0.28]], 8).scale(1, 0.75 + 0.5 * r(), 0.5), { c: [1, 0.42, 0.1], r: 1, m: 0, e: 4 }, -0.26 + i * 0.085, 0.14 + 0.03 * r(), 0.39 + 0.05 * r());
      framed(k, 1.25, 0.78, 300, lakeside, 0, 1.92, 0.31); lantern(k, -0.85, 1.27, 0.3, true); plant(k, 0.82, 1.27, 0.28, 0.32, 0, G.cream); (k as Lodge).glow(2.4, 1.8, 0, 0.06, 0.95, 0.5, [1, 0.42, 0.14], -Math.PI / 2);
    } else { // an iron stove on a stone, its door ajar
      slab(k, -0.85, 0, 0.3, 0.85, 0.06, 1.0, st); k.at(0, 0.06, 0.64, 0, () => { k.turn([[0.24, 0.1], [0.27, 0.14], [0.25, 0.5], [0.27, 0.86], [0.24, 0.92], [0.1, 0.96], [0, 0.97]], S.oldIron, 0, 0, 0, 24); for (let i = 0; i < 3; i++) k.rod([0.2 * Math.cos(i * 2.1 + 0.5), 0, 0.2 * Math.sin(i * 2.1 + 0.5)], [0.17 * Math.cos(i * 2.1 + 0.5), 0.12, 0.17 * Math.sin(i * 2.1 + 0.5)], 0.02, S.oldIron); k.box(-0.13, 0.3, 0.24, 0.13, 0.56, 0.262, { c: [1, 0.3, 0.06], r: 0.8, m: 0, e: 3 }, 0.004); for (let i = 0; i < 4; i++) k.box(-0.14, 0.33 + i * 0.065, 0.255, 0.14, 0.345 + i * 0.065, 0.28, S.oldIron, 0.002); k.pipe([[0, 0.95, 0], [0, 2.2, 0], [0, 2.4, -0.4]], 0.07, S.oldIron, 0.18, 12); }); clock(k, 0, 2.2, 0.3, 8, 20, 'QUIET, PLEASE'); }
  }));
  k.flat(5.6, 3.0, 110, HOME ? rug('#2a4531', '#dcc896', '#8a4322', '#17201a') : RUG_GREEN, 76.0, Y + 0.006, 27.3, 0);
  for (const [i, [x, z, , ry]] of LIB.chairs.entries()) if (HOME) k.at(0, Y, 0, 0, () => leatherChair(k as Lodge, x, z, ry, [G.leatherTan, G.velvetGreen, G.leatherDark][i]!)); else k.at(x, Y, z, ry, () => k.at(0, 0, -0.42, 0, () => sofa(k, 0.98, { ...S.leather, c: [0.13, 0.055, 0.028] }, i === 1 ? wool(3) : undefined)));
  if (HOME) k.at(LIB.chairs[1]![0], Y, LIB.chairs[1]![1], LIB.chairs[1]![3], () => k.at(-0.42, 0.62, 0.1, 0, () => thrown(k as Lodge, 0.36, 0.34, G.plaidRust)));
  { const [x, z, r] = LIB.side; k.at(x, Y, z, 0, () => { k.shade(-r, r, -r, r, 0.4); k.turn([[0.16, 0], [0.15, 0.02], [0.03, 0.05], [0.025, 0.5], [r, 0.52], [r, 0.55], [0, 0.555]], WOODS, 0, 0, 0, 28); mug(k, 0.1, 0.555, 0.08, [0.5, 0.42, 0.3], 1); for (let i = 0; i < 3; i++) k.box(-0.18 + 0.01 * i, 0.556 + i * 0.03, -0.12, 0.0 + 0.01 * i, 0.584 + i * 0.03, 0.12, wool(i * 2), 0.004); }); }
  { const [x, z] = LIB.globe; k.at(x, Y, z, 0.6, () => { k.shade(-0.35, 0.35, -0.35, 0.35, 0.4); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; k.rod([0.36 * Math.cos(a), 0, 0.36 * Math.sin(a)], [0.33 * Math.cos(a), 0.72, 0.33 * Math.sin(a)], 0.024, WOODS); } k.add(new THREE.TorusGeometry(0.4, 0.034, 8, 40).rotateX(Math.PI / 2), WOODS, 0, 0.74, 0); k.add(new THREE.TorusGeometry(0.36, 0.01, 6, 40), METAL, 0, 0.8, 0, 0, 0, 0.4); const g = new THREE.SphereGeometry(0.33, 36, 24), a = k.sheet.area(256, 128, atlas), uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, a[0] + (a[2] - a[0]) * uv.getX(i), a[1] + (a[3] - a[1]) * uv.getY(i)); k.add(new THREE.SphereGeometry(0.328, 30, 20), { c: [0.2, 0.26, 0.23], r: 0.4, m: 0 }, 0, 0.8, 0); const m = new THREE.Matrix4().makeRotationZ(0.4).setPosition(x, Y + 0.8, z); k.sheet.bag.add(g, { c: [1, 1, 1], r: 0.35, m: 0 }, m, 'keep'); }); }
  // ---- reading tables
  for (const [i, q] of [LIB.table, LIB.table2].entries()) k.at((q.x0 + q.x1) / 2, Y, (q.z0 + q.z1) / 2, 0, () => {
    const w = q.x1 - q.x0, d = q.z1 - q.z0; k.shade(-w / 2, w / 2, -d / 2, d / 2); slab(k, -w / 2, 0.71, -d / 2, w / 2, 0.765, d / 2, WOOD, 0.02); k.box(-w / 2 + 0.12, 0.62, -d / 2 + 0.1, w / 2 - 0.12, 0.71, d / 2 - 0.1, WOODS, 0.006); for (const x of [-1, 1]) { k.box(x * (w / 2 - 0.4) - 0.07, 0.06, -0.38, x * (w / 2 - 0.4) + 0.07, 0.64, 0.38, WOODS, 0.014); k.box(x * (w / 2 - 0.4) - 0.12, 0, -0.55, x * (w / 2 - 0.4) + 0.12, 0.07, 0.55, WOODS, 0.014); } k.box(-w / 2 + 0.4, 0.2, -0.04, w / 2 - 0.4, 0.3, 0.04, WOODS, 0.008);
    for (const x of [-1.35, 0, 1.35]) { if (HOME) banker(k as Lodge, x, 0.765, 0, 0); else k.at(x, 0.765, 0, 0, () => { k.turn([[0.09, 0], [0.09, 0.02], [0.014, 0.035], [0.012, 0.36]], S.greyPaint, 0, 0, 0, 20); k.turn([[0.03, 0.47], [0.05, 0.44], [0.13, 0.36], [0.135, 0.35]], S.enamelGreen, 0, 0, 0, 24); k.turn([[0.128, 0.354], [0.045, 0.43]], { c: [0.75, 0.5, 0.25], r: 0.5, m: 0, e: 1.2 }, 0, 0, 0, 20); }); }
    openBook(k, -0.72, 0.766, 0.34, 0.05, i ? ['The river before the bridge', 'was forty yards wider', 'and nobody lived', 'on the north bank', 'but herons.'] : ['Chapter Nine', 'It had begun to snow', 'over the marshalling yard,', 'and the last train', 'stood breathing.']); for (let j = 0; j < 6; j++) k.box(0.55 + 0.012 * (j % 3), 0.766 + j * 0.034, -0.44, 0.82 + 0.012 * (j % 3), 0.798 + j * 0.034, -0.22, wool(j * 3 + i), 0.004); mug(k, 0.95, 0.766, 0.36, [0.3, 0.42, 0.36], 2);
    for (const s of [-1, 1]) for (const x of [-1.5, -0.45, 0.6, 1.65]) if (!(s > 0 && x === 0.6)) k.at(0, 0, 0, 0, () => chair(k, x, s * (d / 2 + 0.02 + (x > 1.6 ? 0.12 : 0)), s > 0 ? Math.PI : 0, HOME ? G.oakS : S.walnut, HOME ? G.velvetGreen : undefined));
  });
  // ---- the desk by the door, a trolley of returns behind it
  { const q = LIB.desk; k.at((q.x0 + q.x1) / 2, Y, q.z1 + 0.18, Math.PI, () => { const w = q.x1 - q.x0, d = q.z1 - q.z0; k.shade(-w / 2, w / 2, 0.2, d + 0.2); k.box(-w / 2, 0, 0.25, w / 2, 0.98, d + 0.15, WOODV, 0.01); slab(k, -w / 2 - 0.05, 0.98, 0.15, w / 2 + 0.05, 1.03, d + 0.22, WOOD); for (let i = 0; i < 3; i++) k.box(-w / 2 + 0.1 + (i * (w - 0.1)) / 3, 0.16, d + 0.148, -w / 2 + ((i + 1) * (w - 0.1)) / 3, 0.86, d + 0.166, HOME ? G.green : tint(STEEL, 1.1), 0.014); k.print(1.0, 0.16, 330, board('Lending', ''), 0, 0.51, d + 0.169); openBook(k, -0.35, 1.03, 0.62, 0, ['Out today:', 'Birds of the North Bank', 'Bread, and How', 'The Long Way Up', 'Fox: six comics', 'Mrs. Hale: Chopin', 'Back when done']); if (HOME) banker(k as Lodge, 0.45, 1.03, 0.55, 0.1); k.turn([[0.045, 0], [0.047, 0.008], [0.04, 0.012], [0.034, 0.034], [0.012, 0.05], [0, 0.06]], METAL, 0.8, 1.03, 0.62, 18); }); }
  side(k, R, 's', (sg) => { k.at(sg * 73.6, 0, 0, 0, () => framed(k, 1.5, 0.95, 300, poster(HOME ? '#35472f' : '#28465a', '#ead9ae', 'TAKE ONE DOWN WITH YOU', 'BRING IT BACK WARM', (g, w, h) => { for (let i = 0; i < 9; i++) { g.fillStyle = ['#ead9ae', '#c9762f', '#8a2413', '#d6b25c'][i % 4]!; g.fillRect(w * (0.2 + i * 0.066), h * (0.25 + 0.06 * Math.sin(i * 2.2)), w * 0.055, h * 0.65); } }), 0, 1.75)); k.at(sg * 82.3, 0, 0, 0, () => framed(k, 0.9, 1.1, 300, lakeside, 0, 1.75)); });

  // ---- light
  if (HOME) { // a laylight that keeps the station's hours (index.ts sets it), in an oak frame of twenty panes
    const w = 6.4, d = 4.4, cz = (IN.z0 + IN.z1) / 2, y = Y + H - 0.05; k.at(cx, y, cz, 0, () => { k.many('litSky', (g) => g.add(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2), { c: [1, 1, 1], r: 1, m: 0 }), 0, 0.0, 0); for (let i = 0; i <= 5; i++) k.box(-w / 2 + (i * w) / 5 - 0.045, -0.11, -d / 2, -w / 2 + (i * w) / 5 + 0.045, 0.01, d / 2, G.oakS, 0.01); for (let i = 0; i <= 4; i++) k.box(-w / 2, -0.1, -d / 2 + (i * d) / 4 - 0.035, w / 2, 0.01, -d / 2 + (i * d) / 4 + 0.035, G.oakS, 0.01); for (const s of [-1, 1]) { k.box(-w / 2 - 0.22, -0.2, s * (d / 2 + 0.1) - 0.12, w / 2 + 0.22, 0.05, s * (d / 2 + 0.1) + 0.12, G.oakS, 0.02); k.box(s * (w / 2 + 0.1) - 0.12, -0.2, -d / 2, s * (w / 2 + 0.1) + 0.12, 0.05, d / 2, G.oakS, 0.02); } });
    k.lamps.push({ a: [cx - 1.8, y - 0.7, cz], b: [cx + 1.8, y - 0.7, cz], color: [1, 0.92, 0.78], power: 44, reach: 10.5, sky: true }); const r = 1.25; k.at(cx, Y + 4.55, cz, 0, () => { k.add(new THREE.TorusGeometry(r, 0.028, 8, 60).rotateX(Math.PI / 2), G.brass); k.add(new THREE.TorusGeometry(r * 0.35, 0.02, 8, 30).rotateX(Math.PI / 2), G.brass, 0, 0.1, 0); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; if (i % 3 === 0) { k.rod([r * Math.cos(a), 0, r * Math.sin(a)], [r * 0.35 * Math.cos(a), 0.1, r * 0.35 * Math.sin(a)], 0.012, G.brass); k.rod([r * Math.cos(a), 0, r * Math.sin(a)], [0.05 * Math.cos(a), 1.1, 0.05 * Math.sin(a)], 0.007, G.brass, 6); } k.at(r * Math.cos(a), 0.02, r * Math.sin(a), 0, () => k.many('candleBulb', (g) => { g.add(turn([[0.03, 0], [0.036, 0.03], [0.014, 0.04], [0.013, 0.1]], 12), G.brass); g.add(turn([[0.012, 0.1], [0.024, 0.13], [0.02, 0.17], [0, 0.215]], 10), { c: [1, 0.72, 0.42], r: 0.3, m: 0, e: 6 }); }, 0, 0, 0)); } k.rod([0, 1.1, 0], [0, H - 4.6, 0], 0.012, G.brass); }); k.lamp(cx, Y + 4.7, cz, 16, { reach: 8, color: GLOWS });
  } else for (const z of [28.8, 33.8]) k.dish(cx, Y + 4.7, z, Y + H, 30, { r: 0.42, reach: 9, cut: 0.1 });
  for (const [q, z] of [[LIB.table, 31], [LIB.table2, 34.3]] as const) { k.lamp(q.x0 + 0.7, Y + 1.12, z, 4.2, { reach: 3.6, color: GLOWS, to: [q.x1 - 0.7, Y + 1.12, z] }); if (HOME) glow(k, 4.4, 1.5, (q.x0 + q.x1) / 2, Y + 0.768, z, 0.35, -Math.PI / 2); }
  k.lamp(76.75, Y + 0.6, 25.5, HOME ? 9 : 7, { reach: 5.5, color: [1, 0.42, 0.13] });
  // strips under the gallery wash the lower shelves, brackets on it the upper ones
  for (const s of ['w', 'e'] as const) { const x = s === 'w' ? R.x0 + SH + 0.5 : R.x1 - SH - 0.5; k.box(x - 0.03, Y + U - t - 0.03, 25.4, x + 0.03, Y + U - t, 38.6, { c: GLOWS, r: 0.5, m: 0, e: 1.6 }, 0.002); k.lamp(x, Y + U - t - 0.1, 26, 3.4, { reach: 4.4, color: GLOWS, to: [x, Y + U - t - 0.1, 38.2] }); }
  if (HOME) { side(k, R, 'n', (sg) => { for (const x of [73.2, 80.3]) k.at(sg * x, 0, SH, 0, () => sconce(k as Lodge, 0, U + 2.0, 3, 5)); }); side(k, R, 's', (sg) => { for (const x of [73.2, 80.3]) k.at(sg * x, 0, SH, 0, () => sconce(k as Lodge, 0, U + 2.0, 3, 5)); }); k.lamp(76.75, Y + 2.7, 38.6, 5, { reach: 5, color: GLOWS }); k.box(75.9, Y + U - t - 0.05, 38.5, 77.6, Y + U - t, 38.7, { c: GLOWS, r: 0.5, m: 0, e: 1.6 }, 0.002); }
  else { k.at(76.75, Y + 2.85, 39.0, 0, () => k.dish(0, 0, 0, 0.12, 6, { reach: 5, r: 0.18 })); }
}
