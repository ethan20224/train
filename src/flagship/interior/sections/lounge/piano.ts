import * as THREE from 'three';
import { Acc, cbox, type V2, type V3 } from '../../kit';
import { IX, type ShellContext } from '../../section';
import { LocalAcc, softBox, sweepTube, turned } from '../../shapes';
import { planPath, resample, steps, strips, sweep } from './forms';
import { LOUNGE as L } from './plan';

/**
 * The self-playing grand piano: a black-lacquer case drawn in its own frame (x across the keyboard, bass at +x; z from
 * the keyboard toward the tail) and turned on the stage so the open lid faces the room and the keys can be seen from the
 * pit. The keys are one mesh per colour; a uniform array of 88 pressures tilts them in the vertex shader, played from a
 * short written loop, so nothing is uploaded per frame but 88 floats.
 */
export const PIANO = { x: 0.42, z: L.void.z0 + 1.42, yaw: (142 * Math.PI) / 180, len: 1.68, half: 0.74, keyY: 0.735 } as const;
const W2 = PIANO.half;
const KEYS = 88;
/** White keys: 52 across 1.225 m. */
const KW = 1.225 / 52;
/** Key 0 is A0. */
const isBlack = (k: number): boolean => [1, 4, 6, 9, 11].includes(k % 12);

/** Treble side of the case at z: straight at the keyboard, then the S of the bentside to the tail. */
const treble = (z: number): number => {
  const p: V2[] = [[0, -W2], [0.52, -W2], [0.66, -0.7], [0.82, -0.56], [1.0, -0.34], [1.18, -0.14], [1.36, 0.0], [1.52, 0.12], [1.63, 0.26], [1.68, 0.42]];
  return curve(p, z);
};
const bass = (z: number): number => curve([[0, W2], [1.38, W2], [1.52, 0.715], [1.61, 0.65], [1.68, 0.5]], z);
/** Monotone cubic through (z, x) points. */
function curve(p: V2[], z: number): number {
  let k = 0;
  while (k + 2 < p.length && p[k + 1]![0] < z) k++;
  const m = (i: number): number => {
    if (i <= 0 || i >= p.length - 1) return 0;
    const a = (p[i]![1] - p[i - 1]![1]) / (p[i]![0] - p[i - 1]![0]), b = (p[i + 1]![1] - p[i]![1]) / (p[i + 1]![0] - p[i]![0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [z0, x0] = p[k]!, [z1, x1] = p[k + 1]!;
  const h = z1 - z0, t = Math.min(1, Math.max(0, (z - z0) / h));
  const end = k + 2 === p.length ? (x1 - x0) / h : m(k + 1);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * x0 + (t3 - 2 * t2 + t) * h * m(k) + (-2 * t3 + 3 * t2) * x1 + (t3 - t2) * h * end;
}

export function piano(ctx: ShellContext): void {
  const at: V3 = [PIANO.x, IX.floor[0], PIANO.z];
  const c = Math.cos(PIANO.yaw), s = Math.sin(PIANO.yaw);
  const w = (x: number, y: number, z: number): V3 => [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c];
  const lac = new LocalAcc(ctx.parts.get('pianoCase', 'lacquer', 'vertex'), at, PIANO.yaw);
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const plate = new LocalAcc(ctx.parts.get('champagne', 'champagne', 'vertex'), at, PIANO.yaw);
  const wood = new LocalAcc(ctx.parts.get('tambour', 'flagshipWalnut', 'vertex'), at, PIANO.yaw);
  const D = PIANO.len;
  const y0 = 0.64, y1 = 0.97;
  const zs = [...steps(0.2, 1.38, 0.09), ...steps(1.38, D, 0.03).slice(1)];
  const T = 0.034;
  // ---- the rim, one continuous bent band from the treble cheek round the tail to the bass cheek
  const line: V2[] = [];
  for (const z of steps(0, D, 0.02)) line.push([treble(z), z]);
  for (const z of steps(0, D, 0.02).reverse()) line.push([bass(z), z]);
  const path = planPath(resample(line, 0.035), 1);
  if (path[2]!.nx > 0) path.forEach((p) => { p.nx *= -1; p.nz *= -1; });
  sweep(lac, path, 0, { pts: [[-0.004, y0], [0, y0 + 0.006], [0, y1 - 0.006], [-0.004, y1]], inside: [-0.1, 0.8] });
  sweep(lac, path, 0, { pts: [[-0.004, y1], [-T + 0.004, y1]], inside: [-0.02, 0.5] });
  sweep(wood, path, 0, { pts: [[-T + 0.004, y1], [-T, y1 - 0.006], [-T, y1 - 0.13]], inside: [0, 0.9] });
  strips(lac, zs, treble, bass, y0, false);
  // ---- the iron frame, bronzed, with its struts and the strings over it
  strips(plate, steps(0.36, D - 0.05, 0.06), (z) => treble(z) + T - 0.002, (z) => bass(z) - T + 0.002, y1 - 0.125, true);
  for (const [xa, za, xb, zb] of [[0.52, 0.38, 0.56, 1.5], [0.16, 0.38, 0.4, 1.56], [-0.22, 0.38, 0.0, 1.22], [-0.5, 0.38, -0.42, 0.82]] as const) {
    sweepTube(plate, [[xa, y1 - 0.075, za], [(xa + xb) / 2, y1 - 0.06, (za + zb) / 2], [xb, y1 - 0.095, zb]], 0.014, 8);
  }
  for (let k = 0; k < 44; k++) {
    const x = W2 - 0.09 - (k * (2 * W2 - 0.2)) / 43;
    // straight strings run back until the case closes over them
    let ze = 0.4;
    while (ze < D - 0.12 && treble(ze + 0.04) + 0.06 < x && bass(ze + 0.04) - 0.05 > x) ze += 0.02;
    if (ze < 0.5) continue;
    plate.poly([[x - 0.0014, y1 - 0.1, 0.4], [x + 0.0014, y1 - 0.1, 0.4], [x + 0.0014, y1 - 0.1, ze], [x - 0.0014, y1 - 0.1, ze]], [0, 1, 0]);
  }
  // pin block across the front of the frame
  cbox(lac, -W2 + T, W2 - T, y1 - 0.125, y1 - 0.03, 0.275, 0.355, 0.006, ['y-']);
  // ---- the keyboard: bed, cheeks, fallboard, slip
  cbox(lac, -W2 + 0.002, W2 - 0.002, y0, y0 + 0.06, -0.035, 0.2, 0.006, ['z+']);
  const kx = 1.225 / 2 + 0.006;
  for (const q of [-1, 1] as const) {
    const [a, b] = [q * kx, q * (W2 - 0.002)];
    cbox(lac, Math.min(a, b), Math.max(a, b), y0 + 0.06, 0.79, -0.03, 0.2, 0.012, ['y-', 'z+']);
  }
  cbox(lac, -kx, kx, y0 + 0.06, 0.716, -0.03, -0.012, 0.004, ['y-', 'x-', 'x+']);
  const fall: V2[] = [[0.152, 0.728], [0.158, 0.77], [0.176, 0.83], [0.2, 0.872], [0.222, 0.882], [0.275, 0.884]];
  for (let k = 0; k + 1 < fall.length; k++) {
    const [za, ya] = fall[k]!, [zb, yb] = fall[k + 1]!;
    lac.poly([[-kx, ya, za], [kx, ya, za], [kx, yb, zb], [-kx, yb, zb]], [0, 0.6, -1]);
  }
  for (const q of [-1, 1] as const) cbox(lac, q > 0 ? kx : -W2 + 0.002, q > 0 ? W2 - 0.002 : -kx, 0.79, 0.884, 0.17, 0.275, 0.012, ['y-', 'z+']);
  // the maker's line, inlaid in brass
  plate.poly([[-0.16, 0.824, 0.1735], [0.16, 0.824, 0.1735], [0.16, 0.836, 0.1788], [-0.16, 0.836, 0.1788]], [0, 0.5, -1]);
  // a red felt line where the keys meet the fallboard
  const felt = new LocalAcc(ctx.parts.get('pianoFelt', 'velvet', 'vertex'), at, PIANO.yaw);
  felt.poly([[-kx, 0.7285, 0.144], [kx, 0.7285, 0.144], [kx, 0.7285, 0.152], [-kx, 0.7285, 0.152]], [0, 1, 0]);
  // ---- music desk with two loose sheets
  const paper = new LocalAcc(ctx.parts.get('paper', 'porcelain', 'vertex'), at, PIANO.yaw);
  const dy = (t: number): [number, number] => [y1 + 0.012 + 0.21 * t * 0.96, 0.33 + 0.21 * t * 0.3];
  const [ya, za] = dy(0), [yb, zb] = dy(1);
  lac.poly([[-0.36, ya, za], [0.36, ya, za], [0.33, yb, zb], [-0.33, yb, zb]], [0, 0.3, -1]);
  lac.poly([[-0.36, ya, za + 0.014], [0.36, ya, za + 0.014], [0.33, yb, zb + 0.014], [-0.33, yb, zb + 0.014]], [0, -0.3, 1]);
  lac.poly([[-0.33, yb, zb], [0.33, yb, zb], [0.33, yb, zb + 0.014], [-0.33, yb, zb + 0.014]], [0, 1, 0]);
  cbox(lac, -0.36, 0.36, y1 - 0.03, y1 + 0.02, za - 0.022, za, 0.004, ['y-']);
  for (const [xa, xb, lift] of [[-0.215, -0.004, 0.0], [0.004, 0.215, 0.002]] as const) {
    const q = (t: number): [number, number] => { const [a, b] = dy(t); return [a, b - 0.004 - lift]; };
    const [pa, pz] = q(0.05), [pb, pw] = q(1.18);
    paper.poly([[xa, pa, pz], [xb, pa, pz], [xb, pb, pw], [xa, pb, pw]], [0, 0.3, -1]);
    paper.poly([[xa, pa, pz + 0.0025], [xb, pa, pz + 0.0025], [xb, pb, pw + 0.0025], [xa, pb, pw + 0.0025]], [0, -0.3, 1]);
  }
  // ---- the lid: hinged on the bass side, its front leaf folded back on the main one
  const th = (39 * Math.PI) / 180;
  const lid = (x: number, z: number, h: number): V3 => { const d = W2 + 0.012 - x; return [W2 + 0.012 - d * Math.cos(th) + h * Math.sin(th) * 1, y1 + 0.008 + d * Math.sin(th) + h * Math.cos(th), z]; };
  const nUp: V3 = [Math.sin(th), Math.cos(th), 0];
  const nDn: V3 = [-Math.sin(th), -Math.cos(th), 0];
  const lz = [...steps(0.36, 1.38, 0.09), ...steps(1.38, D, 0.03).slice(1)];
  const lx0 = (z: number): number => treble(z) - 0.014, lx1 = (z: number): number => bass(z) + 0.012;
  for (let k = 0; k + 1 < lz.length; k++) {
    const a = lz[k]!, b = lz[k + 1]!;
    for (const [h, n] of [[0.022, nUp], [0, nDn]] as const) lac.poly([lid(lx0(a), a, h), lid(lx1(a), a, h), lid(lx1(b), b, h), lid(lx0(b), b, h)], n);
    for (const f of [lx0, lx1]) lac.poly([lid(f(a), a, 0), lid(f(b), b, 0), lid(f(b), b, 0.022), lid(f(a), a, 0.022)], f === lx0 ? [-Math.cos(th), Math.sin(th), 0] : [Math.cos(th), -Math.sin(th), 0.2]);
  }
  for (const [z, n] of [[lz[0]!, -1], [D, 1]] as const) lac.poly([lid(lx0(z), z, 0), lid(lx1(z), z, 0), lid(lx1(z), z, 0.022), lid(lx0(z), z, 0.022)], [0, 0, n]);
  // folded leaf
  lac.poly([lid(-W2, 0.37, 0.047), lid(W2, 0.37, 0.047), lid(W2, 0.7, 0.047), lid(-0.7, 0.7, 0.047)], nUp);
  for (const [a, b, n] of [[[-W2, 0.37], [W2, 0.37], [0, 0, -1]], [[-0.7, 0.7], [W2, 0.7], [0, 0, 1]], [[-W2, 0.37], [-0.7, 0.7], [-1, 0.6, 0]]] as [V2, V2, V3][]) lac.poly([lid(a[0], a[1], 0.025), lid(b[0], b[1], 0.025), lid(b[0], b[1], 0.047), lid(a[0], a[1], 0.047)], n);
  // the prop
  { const a: V3 = [treble(0.72) + 0.05, y1 - 0.1, 0.72], b = lid(treble(0.72) + 0.17, 0.72, 0); sweepTube(lac, [a, b], 0.0085, 8, [false, false]); }
  // ---- legs with brass casters, the pedal lyre
  for (const [x, z] of [[-0.6, 0.14], [0.6, 0.14], [0.42, 1.36]] as const) {
    turned(lac, x, 0.075, z, [[0.022, 0], [0.026, 0.03], [0.034, 0.3], [0.05, 0.46], [0.062, 0.5], [0.062, y0 - 0.075]], 20);
    turned(brass, ...w(x, 0.0, z), [[0.012, 0], [0.026, 0.01], [0.03, 0.03], [0.024, 0.052], [0.028, 0.06], [0.028, 0.075]], 16);
  }
  for (const x of [-0.07, 0.07]) sweepTube(lac, [[x * 0.8, y0, 0.3], [x * 1.25, 0.42, 0.29], [x, 0.17, 0.28]], 0.012, 8, [false, false]);
  cbox(lac, -0.11, 0.11, 0.1, 0.17, 0.24, 0.32, 0.01);
  for (const x of [-0.06, 0, 0.06]) sweepTube(brass, [w(x, 0.125, 0.25), w(x, 0.118, 0.19), w(x, 0.1, 0.14)], (k) => [0.007, 0.009, 0.012][k]!, 8);
  // ---- the bench, waiting
  const seat = new LocalAcc(ctx.parts.get('upholstery-leatherOxblood', 'leatherOxblood', 'vertex'), at, PIANO.yaw);
  softBox(seat, [0, 0.455, -0.46], [0.74, 0.07, 0.34], 0.026, { crown: [0, 0.016, 0], seg: 8, round: 3 });
  cbox(lac, -0.36, 0.36, 0.385, 0.424, -0.62, -0.3, 0.005, ['y+']);
  for (const x of [-0.31, 0.31]) for (const z of [-0.58, -0.34]) turned(lac, x, 0, z, [[0.011, 0], [0.017, 0.2], [0.021, 0.385]], 12);
}

// ------------------------------------------------------------------------------------------------ the keys
/** A written loop: [beat, midi note, length in beats]. Slow, late, in B-flat minor. */
const BPM = 63;
const BEATS = 32;
const SCORE: [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  // left hand: rolled tenths and shell voicings, one harmony per bar
  const bars = [[34, 41, 49, 53], [39, 46, 54, 58], [44, 48, 54, 58], [37, 44, 53, 56], [42, 49, 58, 61], [36, 46, 54, 58], [41, 45, 51, 57], [34, 41, 53, 58]];
  bars.forEach((ch, b) => {
    ch.forEach((n, k) => out.push([b * 4 + k * 0.09, n, 1.7], [b * 4 + 2 + k * 0.07, k < 1 ? n + 7 : n, 1.6]));
  });
  // right hand: a line that leaves space
  const mel: [number, number, number][] = [
    [0.75, 77, 0.6], [1.5, 80, 0.4], [2, 82, 1.2], [3.5, 80, 0.4], [4, 78, 1.4], [5.75, 77, 0.3], [6, 75, 1.5], [8.5, 72, 0.4], [9, 75, 0.4], [9.5, 78, 0.4], [10, 82, 1.4], [11.75, 80, 0.3],
    [12, 77, 2.2], [15, 73, 0.4], [15.5, 75, 0.4], [16, 77, 0.9], [17, 78, 0.9], [18, 82, 1.6], [20.5, 84, 0.4], [21, 82, 0.4], [21.5, 78, 0.4], [22, 75, 1.4], [24, 81, 0.6], [24.75, 78, 0.5], [25.5, 75, 0.4], [26, 72, 1.5], [28, 73, 0.9], [29, 70, 2.4],
  ];
  for (const [b, n, l] of mel) { out.push([b, n, l]); if (l > 1.1) out.push([b, n - 9, l]); }
  return out;
})();
/** Key pressures (0 up, 1 down) at time t seconds. */
export function pressures(t: number, out: Float32Array): void {
  out.fill(0);
  const beat = ((t * BPM) / 60) % BEATS;
  for (const [b, n, l] of SCORE) {
    const d = beat - b;
    if (d < 0 || d > l + 0.12) continue;
    const p = Math.min(1, d / 0.07) * Math.min(1, Math.max(0, (l + 0.12 - d) / 0.12));
    const k = n - 21;
    if (k >= 0 && k < KEYS && p > out[k]!) out[k] = p;
  }
}

/** The 88 keys: two meshes (ivory, ebony) tilting in the vertex shader. Their matrix is baked in; positions never change. */
export function pianoKeys(ctx: ShellContext): THREE.Mesh[] {
  const at: V3 = [PIANO.x, IX.floor[0], PIANO.z];
  const u = { uKeys: { value: new Float32Array(KEYS) } };
  let last = -1;
  const play = (): void => {
    const t = performance.now() / 1000;
    if (t === last) return;
    last = t;
    pressures(t, u.uKeys.value);
  };
  const out: THREE.Mesh[] = [];
  for (const black of [false, true]) {
    const mat = black ? 'lacquer' : 'porcelain';
    const acc = new Acc(1);
    acc.maxEdge = 0.25;
    const loc = new LocalAcc(acc, at, PIANO.yaw);
    const key: number[] = [];
    let white = 0;
    for (let k = 0; k < KEYS; k++) {
      const b = isBlack(k);
      const x0 = 1.225 / 2 - white * KW; // bass at +x
      if (!b) white++;
      if (b !== black) continue;
      const n0 = acc.ep.length / 3;
      const yT = PIANO.keyY;
      if (b) {
        const xc = x0;
        cbox(loc, xc - 0.0055, xc + 0.0055, yT - 0.004, yT + 0.011, 0.052, 0.146, 0.0018, ['y-', 'z+']);
      } else cbox(loc, x0 - KW + 0.0005, x0 - 0.0005, yT - 0.019, yT, -0.006, 0.146, 0.0012, ['y-', 'z+']);
      for (let i = n0; i < acc.ep.length / 3; i++) key.push(k);
    }
    const g = acc.build((q) => q)!;
    const n = g.getAttribute('position').count;
    // (key index, lever: 1 at the front edge, 0 at the balance rail behind the fallboard)
    const a = new Float32Array(n * 2);
    const p = g.getAttribute('position');
    const c = Math.cos(PIANO.yaw), s = Math.sin(PIANO.yaw);
    for (let i = 0; i < n; i++) {
      const z = (p.getX(i) - at[0]) * s + (p.getZ(i) - at[2]) * c;
      a[i * 2] = key[i]!;
      a[i * 2 + 1] = Math.max(0, (0.2 - z) / 0.206);
    }
    g.setAttribute('aKey', new THREE.BufferAttribute(a, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const src = ctx.mats.get(mat);
    const m = src.clone();
    m.name = `flagshipKeys-${mat}`;
    const prev = src.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec2 aKey;\nuniform float uKeys[${KEYS}];`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= 0.0095 * aKey.y * uKeys[int(aKey.x + 0.5)];');
    };
    m.customProgramCacheKey = () => 'flagshipPianoKeys';
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `fi-nightLounge:keys${black ? 'Black' : 'White'}`;
    mesh.userData.mat = mat;
    mesh.userData.bake = 'vertex';
    mesh.matrixAutoUpdate = false;
    mesh.onBeforeRender = play;
    out.push(mesh);
  }
  return out;
}
