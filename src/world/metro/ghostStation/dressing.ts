import * as THREE from 'three';
import { GHOST_STATION as G } from '../../../layoutMetro';
import type { P2 } from '../../concourse/geo';
import { PropBag, SURF, T, block, pipe, rod, slab, soft, tint, turn, type Surf } from './bag';
import { flagPoles } from './flags';
import { BUNK, EAST_X, FURNITURE, PASSAGE_LINE, WEST_X } from './plan';
import { BOARDS } from './historyBoards';
import type { PrintBag } from './printBag';

/** The shelter as it was left one morning in January 1941: beds made, cups out, coats still on their hooks. */
const Y = G.y, WALL = EAST_X;
const spot = (id: string): { x0: number; x1: number; z0: number; z1: number } => FURNITURE.find((f) => f.id === id)!;
/** Facing the platform from the east wall. */
const onEast = (y: number, z: number, off = 0.012): THREE.Matrix4 => T(WALL - off, Y + y, z, -Math.PI / 2);

/** Three-tier bunk, length along z from 0, back at x = 0 (wall) toward -x. */
function bunk(b: PropBag, k: number): void {
  const { length: L, depth: D, height: H } = BUNK, P = 0.05;
  for (const x of [-P, -D]) for (const z of [0.01, L - P - 0.01]) b.add(block(x, 0, z, x + P, H, z + P, 0.005), SURF.woodRaw);
  [0.36, 0.95, 1.54].forEach((y, t) => {
    for (const x of [-P + 0.006, -D + 0.006]) b.add(block(x, y - 0.07, 0.03, x + 0.032, y + 0.035, L - 0.03, 0.004), SURF.woodRaw);
    for (const z of [0.03, L - 0.055]) b.add(block(-D + 0.02, y - 0.05, z, -0.02, y + 0.035, z + 0.025, 0.004), SURF.woodRaw);
    b.add(slab(-D + 0.04, y - 0.035, 0.06, -0.04, y - 0.015, L - 0.06), SURF.woodGrey);
    const s = k * 3 + t, w = D - 0.09, cx = -D / 2, wool = [SURF.wool, SURF.woolBrown, SURF.woolNavy, SURF.wool, SURF.woolRed][(s * 7) % 5]!;
    b.add(soft(w, 0.085, L - 0.13, 0.004, s, [6, 2, 16], 0.42), SURF.ticking, T(cx, y + 0.03, L / 2));
    b.add(soft(w - 0.12, 0.115, 0.34, 0.007, s + 3, [8, 3, 7], 0.5), SURF.linen, T(cx, y + 0.12, 0.27, 0.05 * Math.sin(s * 3)));
    if (s % 6 === 4) { // folded at the foot
      b.add(soft(w - 0.08, 0.07, 0.34, 0.004, s, [8, 2, 8], 0.5), wool, T(cx, y + 0.11, L - 0.3)); b.add(soft(w - 0.1, 0.06, 0.32, 0.004, s + 1, [8, 2, 8], 0.5), SURF.linen, T(cx, y + 0.17, L - 0.3));
      return;
    }
    const turnZ = 0.56 + 0.05 * Math.sin(s * 5);
    b.add(soft(w + 0.035, 0.115, L - turnZ - 0.08, 0.008, s + 7, [14, 3, 20], 0.42), wool, T(cx - 0.006, y + 0.045, (L + turnZ) / 2 - 0.02));
    b.add(soft(w + 0.045, 0.1, 0.2, 0.005, s + 9, [14, 2, 5], 0.45), SURF.linen, T(cx - 0.006, y + 0.062, turnZ + 0.08));
  });
  for (let r = 1; r < 6; r++) if (k % 2 === 0) b.add(rod(0.014, 0.4, 8).rotateX(Math.PI / 2), SURF.woodRaw, T(-D - 0.03, r * 0.31, L - 0.24));
  if (k % 2 === 0) for (const z of [L - 0.44, L - 0.04]) b.add(block(-D - 0.045, 0, z - 0.018, -D - 0.012, 1.72, z + 0.018, 0.004), SURF.woodRaw);
}

/** Coat on a hook (hook at the origin, wall behind at +x), `len` long. */
function coat(b: PropBag, surf: Surf, len: number, seed: number): void {
  const NR = 22, NH = 14, pos: number[] = [], pt = (i: number, j: number): [number, number, number] => {
    const v = j / NH, a = (i / NR) * Math.PI * 2, wide = 0.035 + 0.17 * Math.min(1, v * 5.2) + 0.05 * v, deep = 0.028 + 0.055 * Math.min(1, v * 6) + 0.05 * v;
    const fold = 1 + (0.05 + 0.2 * v) * Math.sin(a * 5 + seed + v * 1.4) * Math.min(1, v * 3) + 0.05 * Math.sin(a * 9 + seed * 2);
    return [-0.075 + deep * Math.cos(a) * fold - 0.015 * v, 0.02 - v * len + 0.012 * Math.sin(a * 2 + seed) * v, wide * Math.sin(a) * (0.94 + 0.06 * fold)];
  };
  for (let j = 0; j < NH; j++) for (let i = 0; i < NR; i++) { const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)] as const; for (const k of [0, 1, 2, 0, 2, 3] as const) pos.push(...q[k]!); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  smooth(g);
  b.add(g, surf);
  for (const s of [-1, 1]) b.add(smooth(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.07, -0.07, s * 0.12), new THREE.Vector3(-0.082, -0.24, s * 0.195), new THREE.Vector3(-0.1, -0.48, s * 0.208), new THREE.Vector3(-0.125, -0.68, s * 0.19)]), 10, 0.05, 9).toNonIndexed()), surf);
  b.add(soft(0.07, 0.05, 0.2, 0.004, seed, [3, 2, 6], 0.5), tint(surf, 0.75), T(-0.085, -0.045, 0));
  for (let k = 0; k < 4; k++) b.add(turn([[0, 0], [0.012, 0], [0.01, 0.005], [0, 0.006]], 8).rotateZ(Math.PI / 2), SURF.black, T(-0.165 - 0.012 * k, -0.24 - k * 0.13, 0.02));
}
/** Smooth normals across coincident vertices. */
function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeVertexNormals();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), sum = new Map<string, THREE.Vector3>(), key = (i: number): string => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), v = sum.get(k) ?? new THREE.Vector3(); sum.set(k, v.add(new THREE.Vector3().fromBufferAttribute(n, i))); }
  for (let i = 0; i < p.count; i++) { const v = sum.get(key(i))!.clone().normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const hook = (b: PropBag, m: THREE.Matrix4): void => { b.add(pipe([[0, 0.05, 0], [-0.03, 0.01, 0], [-0.055, 0.012, 0], [-0.062, 0.045, 0]], 0.0055, 6), SURF.brass, m); b.add(turn([[0, 0], [0.02, 0], [0.014, 0.008], [0, 0.01]], 10).rotateZ(Math.PI / 2), SURF.brass, m.clone().multiply(T(0, 0.045, 0))); };
const cap = (b: PropBag, surf: Surf, m: THREE.Matrix4): void => { b.add(turn([[0, 0.085], [0.07, 0.085], [0.125, 0.062], [0.135, 0.035], [0.108, 0.01], [0.1, 0]], 22).scale(1.05, 1, 0.92), surf, m); b.add(soft(0.12, 0.018, 0.16, 0.001, 1, [4, 1, 6], 0.5), tint(surf, 0.8), m.clone().multiply(T(-0.13, 0.008, 0, 0, 0, 0.18))); };
const trilby = (b: PropBag, surf: Surf, m: THREE.Matrix4): void => { b.add(turn([[0, 0.1], [0.045, 0.112], [0.085, 0.1], [0.1, 0.045], [0.1, 0.01], [0.16, 0.0], [0.168, 0.012], [0.165, 0.004], [0.095, -0.004]], 24).scale(1.12, 1, 0.95), surf, m); b.add(turn([[0.1025, 0.008], [0.1025, 0.036]], 24).scale(1.12, 1, 0.95), SURF.black, m); };
/** Civilian gas mask: a cardboard box on a loop of string. */
const maskBox = (b: PropBag, m: THREE.Matrix4, k: number): void => {
  b.add(block(-0.13, -0.44, -0.085, -0.012, -0.27, 0.085, 0.004), tint(SURF.card, 0.85 + 0.25 * (k % 3) / 2), m);
  b.add(block(-0.134, -0.315, -0.089, -0.008, -0.266, 0.089, 0.003), tint(SURF.card, 0.95), m);
  for (const s of [-1, 1]) b.add(pipe([[-0.055, 0.015, 0], [-0.06, -0.1, s * 0.05], [-0.07, -0.27, s * 0.087], [-0.07, -0.36, s * 0.09]], 0.0024, 4), SURF.string, m);
};
const CUP: P2[] = [[0, 0.004], [0.02, 0.0], [0.024, 0.006], [0.021, 0.01], [0.033, 0.028], [0.041, 0.052], [0.043, 0.066], [0.0405, 0.066], [0.038, 0.05], [0.029, 0.026], [0, 0.014]];
function teacup(b: PropBag, m: THREE.Matrix4, full: boolean, enamel = false): void {
  const s = enamel ? SURF.enamel : SURF.china;
  if (!enamel) b.add(turn([[0, 0.0], [0.034, 0.001], [0.04, 0.005], [0.066, 0.013], [0.074, 0.017], [0.0735, 0.0195], [0.05, 0.012], [0, 0.007]], 26), s, m);
  const c = m.clone().multiply(T(0, enamel ? 0 : 0.008, 0));
  b.add(enamel ? turn([[0, 0], [0.038, 0], [0.041, 0.004], [0.041, 0.08], [0.043, 0.083], [0.039, 0.08], [0.039, 0.006], [0, 0.005]], 22) : turn(CUP, 26), s, c);
  b.add(new THREE.TorusGeometry(0.017, 0.0032, 6, 14, Math.PI * 1.25).rotateZ(-Math.PI * 0.62), s, c.clone().multiply(T(enamel ? 0.041 : 0.036, 0.038, 0)));
  if (full) b.add(new THREE.CircleGeometry(0.036, 22).rotateX(-Math.PI / 2), SURF.tea, c.clone().multiply(T(0, 0.046, 0)));
}
function suitcase(b: PropBag, m: THREE.Matrix4, surf: Surf, w = 0.56): void {
  b.add(block(-0.09, 0, -w / 2, 0.09, 0.36, w / 2, 0.016), surf, m);
  for (const s of [-1, 1]) { b.add(block(-0.096, 0, s * w * 0.28 - 0.016, 0.096, 0.366, s * w * 0.28 + 0.016, 0.004), SURF.leather, m); b.add(block(-0.1, 0.23, s * w * 0.28 - 0.018, -0.094, 0.275, s * w * 0.28 + 0.018, 0.002), SURF.brass, m); }
  b.add(pipe([[0, 0.36, -0.07], [0, 0.395, -0.055], [0, 0.4, 0], [0, 0.395, 0.055], [0, 0.36, 0.07]], 0.009, 6), SURF.leather, m);
}
/** Slatted platform bench against the wall. */
function bench(b: PropBag, z0: number, z1: number): void {
  const back = WALL - 0.05;
  for (let k = 0; k < 5; k++) b.add(block(back - 0.46 + k * 0.088, Y + 0.43, z0, back - 0.46 + k * 0.088 + 0.072, Y + 0.455, z1, 0.006), SURF.varnish);
  for (let k = 0; k < 3; k++) b.add(block(back - 0.035 + k * 0.012, Y + 0.56 + k * 0.12, z0, back - 0.012 + k * 0.012, Y + 0.65 + k * 0.12, z1, 0.006), SURF.varnish);
  for (const z of [z0 + 0.14, (z0 + z1) / 2, z1 - 0.14]) {
    b.add(pipe([[back - 0.44, Y, z], [back - 0.42, Y + 0.2, z], [back - 0.45, Y + 0.42, z]], 0.02, 6), SURF.iron); b.add(pipe([[back - 0.03, Y, z], [back - 0.06, Y + 0.25, z], [back - 0.02, Y + 0.45, z], [back - 0.0, Y + 0.9, z]], 0.02, 6), SURF.iron);
    b.add(pipe([[back - 0.42, Y + 0.12, z], [back - 0.24, Y + 0.3, z], [back - 0.05, Y + 0.14, z]], 0.012, 6), SURF.iron);
  }
}

export function dressPlatform(b: PropBag, p: PrintBag): void {
  // ---- warden's desk by the way in ------------------------------------------------------------
  {
    const d = spot('desk'), top = Y + 0.77, zc = (d.z0 + d.z1) / 2;
    b.add(block(d.x0, top - 0.035, d.z0, d.x1, top, d.z1, 0.008), SURF.woodDark);
    for (const z of [d.z0 + 0.03, d.z1 - 0.47]) {
      b.add(block(d.x0 + 0.05, Y + 0.06, z, d.x1 - 0.02, top - 0.035, z + 0.44, 0.006), SURF.woodDark);
      for (let k = 0; k < 3; k++) { b.add(block(d.x0 + 0.036, Y + 0.1 + k * 0.21, z + 0.025, d.x0 + 0.056, Y + 0.29 + k * 0.21, z + 0.415, 0.005), tint(SURF.woodDark, 1.25)); b.add(turn([[0, 0], [0.009, 0], [0.014, 0.012], [0.008, 0.02], [0, 0.021]], 10).rotateZ(Math.PI / 2), SURF.brass, T(d.x0 + 0.037, Y + 0.195 + k * 0.21, z + 0.22)); }
    }
    p.sheet('logbook', T(d.x0 + 0.3, top + 0.012, zc + 0.02, Math.PI / 2 * -1, -Math.PI / 2), 0.44, (u) => 0.022 * Math.sin(Math.min(1, Math.abs(u - 0.5) * 2) * Math.PI) ** 0.8 * (u < 0.5 ? 1.1 : 0.8));
    b.add(block(d.x0 + 0.13, top, zc - 0.22, d.x0 + 0.47, top + 0.012, zc + 0.26, 0.003), SURF.leather);
    b.add(rod(0.004, 0.16, 6).rotateX(Math.PI / 2), SURF.black, T(d.x0 + 0.13, top + 0.012, zc + 0.31, 0.5));
    // candlestick telephone, ink bottle, desk lamp (unlit), warden's rattle
    const tx = d.x1 - 0.2, tz = d.z0 + 0.22;
    b.add(turn([[0, 0], [0.066, 0], [0.068, 0.012], [0.05, 0.03], [0.018, 0.045], [0.013, 0.08], [0.012, 0.22], [0.02, 0.235], [0.012, 0.26], [0, 0.262]], 22), SURF.black, T(tx, top, tz));
    b.add(turn([[0, 0], [0.012, 0], [0.018, 0.03], [0.042, 0.055], [0.044, 0.06], [0.03, 0.05], [0, 0.035]], 18), SURF.black, T(tx - 0.01, top + 0.25, tz, 0, 0, 1.15));
    b.add(turn([[0, 0], [0.021, 0], [0.024, 0.01], [0.012, 0.03], [0.011, 0.085], [0.018, 0.105], [0, 0.107]], 14), SURF.black, T(tx + 0.045, top + 0.1, tz, 0, 0, -0.06));
    b.add(turn([[0, 0], [0.028, 0], [0.028, 0.03], [0.012, 0.038], [0.012, 0.048], [0, 0.05]], 14), SURF.bottleGreen, T(tx, top, zc + 0.36));
    b.add(turn([[0, 0], [0.085, 0], [0.09, 0.012], [0.03, 0.03], [0.012, 0.05], [0.01, 0.3], [0, 0.3]], 22), SURF.brass, T(tx, top, d.z1 - 0.2)); b.add(turn([[0.13, 0.0], [0.115, 0.045], [0.07, 0.085], [0.025, 0.1], [0.0, 0.102]], 24), SURF.glazeGreen, T(tx - 0.02, top + 0.28, d.z1 - 0.2));
    // bentwood chair pushed back, facing the desk
    const c = T(d.x0 - 0.28, Y, zc + 0.05, 0.25);
    b.add(turn([[0, 0.445], [0.19, 0.445], [0.2, 0.455], [0.195, 0.468], [0.16, 0.462], [0, 0.46]], 28), SURF.varnish, c);
    b.add(new THREE.TorusGeometry(0.155, 0.009, 6, 28).rotateX(Math.PI / 2), SURF.varnish, c.clone().multiply(T(0, 0.22, 0)));
    for (const [x, z] of [[0.13, 0.13], [0.13, -0.13]] as const) b.add(pipe([[x, 0.45, z], [x * 1.25, 0, z * 1.25]], 0.013, 7), SURF.varnish, c);
    b.add(pipe([[-0.18, 0, -0.17], [-0.15, 0.45, -0.16], [-0.2, 0.75, -0.17], [-0.23, 0.9, -0.1], [-0.235, 0.93, 0], [-0.23, 0.9, 0.1], [-0.2, 0.75, 0.17], [-0.15, 0.45, 0.16], [-0.18, 0, 0.17]], 0.014, 7), SURF.varnish, c);
    b.add(pipe([[-0.17, 0.47, -0.08], [-0.21, 0.7, -0.09], [-0.225, 0.8, 0], [-0.21, 0.7, 0.09], [-0.17, 0.47, 0.08]], 0.01, 7), SURF.varnish, c);
    p.quad('rules', onEast(1.66, zc - 0.18), 0.52); board(b, 1.66, zc - 0.18, 0.52, 0.717);
    for (const [k, z] of [zc + 0.36, zc + 0.6].entries()) { const m = T(WALL, Y + 1.78, z); hook(b, m); if (k === 0) helmet(b, T(WALL - 0.075, Y + 1.7, z)); else maskBox(b, m, 1); }
  }
  // ---- the map --------------------------------------------------------------------------------
  p.quad('map', onEast(1.58, 102.3, 0.03), 1.36);
  board(b, 1.58, 102.3, 1.36, 0.956, 0.026, SURF.varnish);
  p.quad('shelterSign', T(WEST_X + 0.012, Y + 1.9, 98.4, Math.PI / 2), 1.7);
  p.quad('shelterSign', onEast(2.02, 96.05, 0.014), 1.1);
  // ---- bunks ----------------------------------------------------------------------------------
  BUNK.groups.forEach((z0, g) => {
    for (let k = 0; k < BUNK.perGroup; k++) {
      const i = g * 4 + k, m = T(WALL - 0.04, Y, z0 + k * BUNK.length);
      b.stamp([m], (o) => bunk(o, i));
      for (let t = 0; t < 3; t++) p.cell('numbers', i * 3 + t, 24, T(WALL - 0.04 - BUNK.depth - 0.002, Y + [0.36, 0.95, 1.54][t]! - 0.02, z0 + k * BUNK.length + 0.18, -Math.PI / 2), 0.062);
      if (i % 3 === 1) suitcase(b, T(WALL - 0.36, Y, z0 + k * BUNK.length + 1.2, 0.1, 0, 0), i % 2 ? SURF.leather : SURF.woolBrown, 0.52);
      if (i % 3 === 2) boots(b, T(WALL - 0.92, Y, z0 + k * BUNK.length + 0.75, 0.25));
    }
    p.quad('bunks', onEast(2.2, z0 + 3.9, 0.014), 0.86);
  });
  { // someone's letter and a tin train on two of the beds
    p.sheet('letter', T(WALL - 0.42, Y + 1.054, 106.9, -1.9, -Math.PI / 2), 0.15, (u) => 0.012 * Math.sin(u * Math.PI));
    const m = T(WALL - 0.5, Y + 1.06, 116.4, 0.35);
    b.add(block(-0.02, 0.012, -0.055, 0.02, 0.045, 0.055, 0.004), SURF.woolRed, m); b.add(rod(0.016, 0.06, 12).rotateX(Math.PI / 2), SURF.carRed, m.clone().multiply(T(0, 0.052, -0.02))); b.add(block(-0.02, 0.04, 0.02, 0.02, 0.082, 0.055, 0.003), SURF.black, m); b.add(rod(0.006, 0.026, 8), SURF.brass, m.clone().multiply(T(0, 0.078, -0.036)));
    for (const s of [-1, 1]) for (const z of [-0.036, 0, 0.036]) b.add(rod(0.011, 0.005, 12).rotateZ(Math.PI / 2), SURF.iron, m.clone().multiply(T(s * 0.022, 0.011, z)));
  }
  // ---- coats between the bunk rows --------------------------------------------------------------
  const railOf = (z0: number, z1: number, y: number): void => { b.add(block(WALL - 0.024, Y + y - 0.06, z0, WALL + 0.01, Y + y + 0.075, z1, 0.006), SURF.varnish); };
  railOf(112.35, 114.45, 1.72);
  const coats: ReadonlyArray<readonly [number, Surf, number]> = [[112.62, SURF.tweed, 1.08], [113.06, SURF.woolNavy, 1.2], [113.9, SURF.woolBrown, 0.98], [114.24, SURF.woolRed, 0.72]];
  for (const [z, s, len] of coats) { const m = T(WALL - 0.024, Y + 1.72, z); hook(b, m); b.stamp([m], (o) => coat(o, s, len, z)); }
  for (const z of [113.46]) { const m = T(WALL - 0.024, Y + 1.72, z); hook(b, m); trilby(b, SURF.woolBrown, m.clone().multiply(T(-0.075, -0.02, 0, 0, 0, 1.15))); }
  cap(b, SURF.tweed, T(WALL - 0.12, Y + 1.81, 112.62, 0.4)); trilby(b, SURF.black, T(WALL - 0.13, Y + 1.815, 113.06, 0.2));
  // ---- canteen --------------------------------------------------------------------------------
  {
    const t = spot('table'), top = Y + 0.76;
    for (let k = 0; k < 4; k++) b.add(block(t.x0 + k * 0.176, top - 0.034, t.z0 - 0.01 * (k % 2), t.x0 + k * 0.176 + 0.172, top, t.z1 + 0.012 * ((k * 3) % 2), 0.005), tint(SURF.woodRaw, 0.85 + 0.12 * k));
    for (const z of [t.z0 + 0.4, t.z1 - 0.4]) { for (const s of [-1, 1]) for (const e of [-1, 1]) b.add(pipe([[(t.x0 + t.x1) / 2 + s * 0.06, top - 0.05, z + e * 0.03], [(t.x0 + t.x1) / 2 + s * 0.3, Y, z + e * 0.13]], 0.02, 4, 1), SURF.woodRaw); b.add(block(t.x0 + 0.05, top - 0.09, z - 0.035, t.x1 - 0.05, top - 0.034, z + 0.035), SURF.woodRaw); }
    for (const id of ['form0', 'form1']) { const f = spot(id); b.add(block(f.x0, Y + 0.41, f.z0, f.x1, Y + 0.445, f.z1, 0.006), SURF.woodRaw); for (const z of [f.z0 + 0.35, f.z1 - 0.35]) b.add(block(f.x0 + 0.03, Y, z - 0.018, f.x1 - 0.03, Y + 0.41, z + 0.018, 0.005), SURF.woodRaw); }
    const cx = (t.x0 + t.x1) / 2;
    p.sheet('paper', T(cx + 0.03, top + 0.004, t.z0 + 0.72, -1.42, -Math.PI / 2), 0.4, (u, v) => 0.006 + 0.016 * Math.exp(-(((v - 0.5) / 0.09) ** 2)) + 0.01 * u * u);
    const cups: ReadonlyArray<readonly [number, number, boolean, boolean]> = [[-0.22, 0.34, true, false], [0.23, 0.42, false, false], [-0.2, 1.2, true, false], [0.2, 1.36, true, true], [-0.24, 1.86, false, false], [0.21, 2.12, true, false], [-0.18, 2.66, false, true], [0.24, 2.76, true, false]];
    for (const [x, z, full, en] of cups) teacup(b, T(cx + x, top + 0.001, t.z0 + z, z * 3.1), full, en);
    // brown betty in the middle, sugar tin, spectacles on the paper, a hand of cards
    b.add(turn([[0, 0.0], [0.055, 0.002], [0.088, 0.03], [0.098, 0.07], [0.086, 0.112], [0.05, 0.136], [0.045, 0.14], [0.04, 0.148], [0.014, 0.158], [0.012, 0.166], [0.018, 0.176], [0, 0.182]], 30), tint(SURF.leather, 0.7), T(cx + 0.02, top, t.z0 + 1.62));
    b.add(pipe([[0.085, 0.045, 0], [0.13, 0.07, 0], [0.15, 0.115, 0], [0.172, 0.13, 0]], 0.014, 8), tint(SURF.leather, 0.7), T(cx + 0.02, top, t.z0 + 1.62, 0.9)); b.add(new THREE.TorusGeometry(0.042, 0.008, 8, 18, Math.PI * 1.2).rotateZ(Math.PI * 0.42), tint(SURF.leather, 0.7), T(cx + 0.02, top + 0.075, t.z0 + 1.62, 0.9).multiply(T(-0.09, 0, 0)));
    for (let k = 0; k < 6; k++) b.add(slab(-0.031, 0, -0.044, 0.031, 0.0008, 0.044), k % 2 ? SURF.linen : SURF.paper, T(cx - 0.05 + 0.05 * Math.sin(k * 2.2), top + 0.001 + k * 0.0011, t.z0 + 2.4 + 0.045 * Math.cos(k * 1.7), k * 0.7));
    for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.02, 0.0016, 5, 20).rotateX(-Math.PI / 2 + 0.2), SURF.brass, T(cx + 0.1, top + 0.026, t.z0 + 0.6 + s * 0.026)); b.add(rod(0.0014, 0.02, 4).rotateX(Math.PI / 2), SURF.brass, T(cx + 0.1, top + 0.03, t.z0 + 0.6));
  }
  {
    const c = spot('counter'), top = Y + 0.92;
    b.add(block(c.x0 - 0.03, top - 0.04, c.z0 - 0.04, c.x1, top, c.z1 + 0.04, 0.01), SURF.varnish);
    b.add(slab(c.x0 + 0.02, Y + 0.05, c.z0, c.x1, top - 0.04, c.z1), SURF.ironGreen);
    for (let k = 0; k < 4; k++) b.add(block(c.x0, Y + 0.14, c.z0 + 0.06 + k * 0.64, c.x0 + 0.03, top - 0.12, c.z0 + 0.62 + k * 0.64, 0.01), tint(SURF.ironGreen, 1.25));
    // urns: enamel body, brass tap, lid
    for (const [z, s] of [[131.45, 1], [131.98, 0.86]] as const) { const m = T(c.x0 + 0.38, top, z).multiply(new THREE.Matrix4().makeScale(s, s, s)); b.add(turn([[0, 0.05], [0.15, 0.05], [0.165, 0.07], [0.165, 0.42], [0.172, 0.43], [0.172, 0.445], [0.15, 0.46], [0.09, 0.5], [0.02, 0.515], [0.014, 0.53], [0.022, 0.545], [0, 0.555]], 30), s === 1 ? SURF.enamel : SURF.enamelBlue, m); for (const a of [0.6, 2.7, 4.8]) b.add(rod(0.011, 0.06, 8), SURF.brass, m.clone().multiply(T(0.13 * Math.cos(a), 0.028, 0.13 * Math.sin(a)))); b.add(rod(0.009, 0.08, 8).rotateZ(Math.PI / 2), SURF.brass, m.clone().multiply(T(-0.2, 0.11, 0))); b.add(rod(0.007, 0.05, 8), SURF.brass, m.clone().multiply(T(-0.235, 0.09, 0))); b.add(block(-0.24, 0.12, -0.022, -0.225, 0.13, 0.022, 0.003), SURF.brass, m); }
    // stacked cups and saucers, biscuit tin, a cloth
    for (let k = 0; k < 5; k++) b.add(turn([[0, 0.0], [0.034, 0.001], [0.066, 0.013], [0.074, 0.017], [0.05, 0.012], [0, 0.007]], 24), SURF.china, T(c.x0 + 0.18, top + k * 0.009, 132.5));
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) b.add(turn(CUP, 20), SURF.china, T(c.x0 + 0.16 + r * 0.095, top + 0.07, 132.78 + q * 0.1, 0, Math.PI));
    b.add(block(-0.08, 0, -0.13, 0.08, 0.16, 0.13, 0.012), tint(SURF.carRed, 1.6), T(c.x0 + 0.48, top, 132.5)); p.quad('tin', T(c.x0 + 0.399, top + 0.08, 132.5, -Math.PI / 2), 0.25);
    b.add(soft(0.26, 0.022, 0.34, 0.006, 4, [10, 1, 10], 0.5), SURF.linen, T(c.x0 + 0.17, top + 0.012, 133.3, 0.3));
    p.quad('canteen', onEast(1.78, (c.z0 + c.z1) / 2, 0.02), 1.5); board(b, 1.78, (c.z0 + c.z1) / 2, 1.5, 0.352, 0.018, SURF.woodRaw);
  }
  flagPoles(b);
  // ---- benches under the mask hooks ------------------------------------------------------------
  for (const id of ['bench0', 'bench1']) { const f = spot(id); bench(b, f.z0, f.z1); }
  const slots = [[135.3, 139.2], [140.6, 144.4]] as const;
  slots.forEach(([z0, z1], g) => {
    railOf(z0, z1, 1.66);
    for (let k = 0; k < 12; k++) {
      const z = z0 + 0.17 + (k * (z1 - z0 - 0.34)) / 11, m = T(WALL - 0.024, Y + 1.66, z), i = g * 12 + k;
      hook(b, m);
      p.cell('numbers', i, 24, onEast(1.695, z + 0.075, 0.026), 0.05);
      if ((i * 5) % 8 > 1) maskBox(b, m, i);
    }
  });
  p.quad('maskNotice', onEast(1.72, 139.9, 0.02), 0.5);
  b.stamp([T(WALL - 0.3, Y + 0.455, 137.9)], (o) => { o.add(soft(0.3, 0.06, 0.36, 0.008, 3, [8, 2, 8], 0.5), SURF.woolNavy); o.add(soft(0.24, 0.05, 0.28, 0.006, 5, [8, 2, 8], 0.5), SURF.tweed, T(0.01, 0.05, 0.01)); });
  suitcase(b, T(WALL - 0.3, Y, 143.3, 0.08), SURF.leather, 0.44); suitcase(b, T(WALL - 0.34, Y, 136.75, 0.05), SURF.woolBrown, 0.5);
  b.add(turn([[0, 0], [0.018, 0], [0.02, 0.01], [0.012, 0.02], [0.01, 0.7]], 10), SURF.woodDark, T(WALL - 0.12, Y, 141.0, 0, 0, -0.1)); // umbrella
  b.add(turn([[0.004, 0], [0.03, 0.08], [0.038, 0.4], [0.02, 0.62], [0.012, 0.64]], 14), SURF.black, T(WALL - 0.13, Y + 0.03, 141.0, 0, 0, -0.1));
  // ---- stretchers, crates, sandbags --------------------------------------------------------------
  {
    const s = spot('stretchers');
    for (let k = 0; k < 4; k++) { const m = T(s.x1 - 0.1 - k * 0.105, Y, s.z0 + 0.12, 0, 0, 0.1); for (const y of [0.09, 0.62]) b.add(rod(0.02, 2.05, 10).rotateX(Math.PI / 2), SURF.woodRaw, m.clone().multiply(T(0, y, 1.02))); b.add(soft(0.014, 0.52, 1.7, 0.004, k, [1, 6, 14], 0.4), SURF.canvas, m.clone().multiply(T(0.004, 0.355, 1.02))); }
    for (const z of [s.z0 + 0.3, s.z1 - 0.3]) b.add(block(s.x0, Y, z - 0.03, s.x1, Y + 0.05, z + 0.03), SURF.woodRaw);
    const c = spot('crates');
    const crate = (m: THREE.Matrix4, w: number, h: number, d: number): void => { for (let k = 0; k < 4; k++) { const y = (k * h) / 4; for (const e of [-1, 1]) { b.add(block(e * (w / 2) - 0.009, y + 0.004, -d / 2, e * (w / 2) + 0.009, y + h / 4 - 0.004, d / 2, 0.003), SURF.woodRaw, m); b.add(block(-w / 2, y + 0.004, e * (d / 2) - 0.009, w / 2, y + h / 4 - 0.004, e * (d / 2) + 0.009, 0.003), SURF.woodRaw, m); } b.add(block(-w / 2 + (k * w) / 4 + 0.003, h - 0.01, -d / 2, -w / 2 + ((k + 1) * w) / 4 - 0.003, h + 0.008, d / 2, 0.003), SURF.woodRaw, m); } for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(block(x * (w / 2 + 0.01) - 0.012, 0, z * (d / 2 + 0.01) - 0.03, x * (w / 2 + 0.01) + 0.012, h, z * (d / 2 + 0.01) + 0.03, 0.003), SURF.woodRaw, m); };
    crate(T(c.x1 - 0.42, Y, c.z0 + 0.45, 0.04), 0.74, 0.5, 0.78); crate(T(c.x1 - 0.4, Y, c.z0 + 1.32, -0.06), 0.7, 0.46, 0.74); crate(T(c.x1 - 0.38, Y + 0.51, c.z0 + 0.6, 0.2), 0.6, 0.42, 0.66);
    p.quad('emblem', T(c.x1 - 0.42 - 0.385, Y + 0.26, c.z0 + 0.45, -Math.PI / 2 + 0.04), 0.24);
    b.add(turn([[0, 0], [0.1, 0], [0.105, 0.02], [0.12, 0.26], [0.125, 0.27], [0.115, 0.26], [0.1, 0.03], [0, 0.02]], 24), tint(SURF.carRed, 2), T(c.x0 + 0.13, Y, c.z1 - 0.2)); b.add(pipe([[-0.12, 0.26, 0], [-0.09, 0.36, 0], [0, 0.4, 0], [0.09, 0.36, 0], [0.12, 0.26, 0]], 0.004, 5), SURF.iron, T(c.x0 + 0.13, Y, c.z1 - 0.2, 0.5));
    const w = spot('sandbags');
    for (let r = 0; r < 6; r++) for (let q = 0; q < 4 - (r > 3 ? 1 : 0); q++) for (let e = 0; e < 2; e++) { const x = w.x0 + 0.26 + q * 0.42 + (r % 2) * 0.18; if (x > w.x1 - 0.1) continue; b.add(soft(0.47, 0.17, 0.34, 0.011, r * 7 + q * 3 + e, [9, 3, 7], 0.5), tint(SURF.hessian, 0.8 + 0.35 * Math.abs(Math.sin(r * 3 + q * 5 + e))), T(x, Y + 0.08 + r * 0.145, w.z0 + 0.22 + e * 0.36, 0.06 * Math.sin(r * 5 + q * 9), 0, 0.03 * Math.sin(q + r))); }
  }
  // ---- how the shelter came to be: three boards on the way to the tunnel --------------------------
  for (const z of BOARDS.z) board(b, BOARDS.y, z, BOARDS.w, BOARDS.h, 0.075, SURF.varnish);
  // ---- names on the walls, and the sealed way -----------------------------------------------------
  for (const [z, w] of [[121.6, 3.2], [139.6, 3.2]] as const) tablet(b, p, T(WEST_X + 0.02, Y + 1.72, z, Math.PI / 2), w);
  tablet(b, p, onEast(2.02, 124.55, 0.02), 2.3);
  p.quad('tunnel', T(G.tunnel.x, Y + G.tunnel.height + 0.42, G.zMax - 0.014, Math.PI), 0.86);
  // passage: a painted sign for people coming in
  const [a, q] = [PASSAGE_LINE[1]!, PASSAGE_LINE[2]!], L = Math.hypot(q[0] - a[0], q[1] - a[1]), ux = (q[0] - a[0]) / L, uz = (q[1] - a[1]) / L, t = L * 0.3, h = G.passage.half - 0.012;
  passageSign = T(a[0] + ux * t - uz * h, Y + 1.42, a[1] + uz * t + ux * h, Math.atan2(uz, -ux));
}
/** Where the passage's sign hangs (its own light rig, so its own mesh). */
export let passageSign = new THREE.Matrix4();

function boots(b: PropBag, m: THREE.Matrix4): void {
  for (const s of [-1, 1]) { const q = m.clone().multiply(T(0, 0, s * 0.065, s * 0.12)); b.add(soft(0.27, 0.085, 0.095, 0.002, s, [8, 3, 4], 0.5), SURF.leather, q.clone().multiply(T(-0.03, 0.055, 0))); b.add(turn([[0.043, 0.05], [0.046, 0.1], [0.05, 0.19], [0.046, 0.19], [0.04, 0.1]], 14), SURF.leather, q.clone().multiply(T(0.06, 0, 0))); b.add(block(-0.165, 0, -0.045, 0.105, 0.018, 0.045, 0.006), SURF.black, q); }
}
/** Steel warden's helmet hung by its strap, crown out. */
function helmet(b: PropBag, m: THREE.Matrix4): void {
  b.add(turn([[0, 0.105], [0.05, 0.1], [0.095, 0.07], [0.115, 0.02], [0.12, 0.004], [0.158, -0.012], [0.16, -0.008], [0.118, 0.012], [0.09, 0.065], [0, 0.098]], 30).rotateZ(Math.PI / 2 - 0.25), tint(SURF.ironGreen, 1.1), m);
}
/** Framed board behind a print. */
function board(b: PropBag, y: number, z: number, w: number, h: number, off = 0.01, surf: Surf = SURF.woodDark): void {
  const F = 0.035;
  b.add(slab(WALL - off + 0.001, Y + y - h / 2 - 0.01, z - w / 2 - 0.01, WALL + 0.01, Y + y + h / 2 + 0.01, z + w / 2 + 0.01), surf);
  for (const [y0, y1, z0, z1] of [[-h / 2 - F, -h / 2, -w / 2 - F, w / 2 + F], [h / 2, h / 2 + F, -w / 2 - F, w / 2 + F], [-h / 2, h / 2, -w / 2 - F, -w / 2], [-h / 2, h / 2, w / 2, w / 2 + F]] as const) b.add(block(WALL - off - 0.016, Y + y + y0, z + z0, WALL + 0.005, Y + y + y1, z + z1, 0.005), surf);
}
/** Mosaic name tablet in a glazed frame. `m` faces the room along +z. */
function tablet(b: PropBag, p: PrintBag, m: THREE.Matrix4, w: number): void {
  const h = (w * 220) / 1024, F = 0.09;
  p.quad('tablet', m, w);
  for (const [x0, x1, y0, y1] of [[-w / 2 - F, w / 2 + F, h / 2, h / 2 + F], [-w / 2 - F, w / 2 + F, -h / 2 - F, -h / 2], [-w / 2 - F, -w / 2, -h / 2, h / 2], [w / 2, w / 2 + F, -h / 2, h / 2]] as const) b.add(block(x0, y0, -0.03, x1, y1, 0.035, 0.016), SURF.glazeCream, m);
}
