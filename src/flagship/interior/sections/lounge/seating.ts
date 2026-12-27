import type { InteriorMatName } from '../../materials';
import { cbox, tube, type Acc, type V2, type V3 } from '../../kit';
import { IX, type ShellContext } from '../../section';
import { LocalAcc, softBox, sweepTube, turned } from '../../shapes';
import { BOTTLE_COLOURS } from '../../materials';
import { disc, onPath, planPath, resample, rng, steps, strips, sweep, sweepCap, type PathPt, type Run } from './forms';
import { LOUNGE as L } from './plan';

/** Soft seating, small tables, lamps, glasses and drapes of the Night Lounge and the Dome. */
const F = IX.floor;

// ------------------------------------------------------------------------------------------------ upholstery
export interface Banquette {
  /** Outline from the front toe, over the seat and up the back, in (d toward the room, v up). */
  toe: V2[];
  front: V2[];
  back: V2[];
  /** Closing outline for the ends (whole solid). */
  end: V2[];
}
/** Upright lounge back (pit, snug). */
export const UPRIGHT: Banquette = {
  toe: [[0.53, 0], [0.53, 0.09]],
  front: [[0.5, 0.09], [0.6, 0.1], [0.632, 0.14], [0.64, 0.24], [0.632, 0.34], [0.6, 0.395], [0.54, 0.418], [0.4, 0.42], [0.24, 0.408], [0.14, 0.396]],
  back: [[0.15, 0.385], [0.128, 0.46], [0.1, 0.6], [0.066, 0.75], [0.028, 0.87], [0.0, 0.915], [-0.035, 0.932], [-0.066, 0.918], [-0.084, 0.885], [-0.088, 0.84]],
  end: [[0.53, 0], [0.53, 0.09], [0.6, 0.1], [0.632, 0.14], [0.64, 0.24], [0.632, 0.34], [0.6, 0.395], [0.54, 0.418], [0.4, 0.42], [0.152, 0.4], [0.128, 0.46], [0.1, 0.6], [0.066, 0.75], [0.028, 0.87], [0.0, 0.915], [-0.035, 0.932], [-0.066, 0.918], [-0.084, 0.885], [-0.088, 0]],
};
/** Reclined back leaning out with the glass (the Dome). */
export const RECLINED: Banquette = {
  toe: [[0.4, 0], [0.4, 0.08]],
  front: [[0.37, 0.08], [0.47, 0.09], [0.505, 0.13], [0.512, 0.22], [0.503, 0.31], [0.47, 0.36], [0.41, 0.378], [0.28, 0.374], [0.12, 0.35], [0.0, 0.33]],
  back: [[0.02, 0.32], [-0.03, 0.385], [-0.12, 0.5], [-0.22, 0.63], [-0.3, 0.73], [-0.345, 0.77], [-0.385, 0.775], [-0.412, 0.75], [-0.415, 0.71]],
  end: [[0.4, 0], [0.4, 0.08], [0.47, 0.09], [0.505, 0.13], [0.512, 0.22], [0.503, 0.31], [0.47, 0.36], [0.41, 0.378], [0.28, 0.374], [0.02, 0.335], [-0.03, 0.385], [-0.12, 0.5], [-0.22, 0.63], [-0.3, 0.73], [-0.345, 0.77], [-0.385, 0.775], [-0.412, 0.75], [-0.415, 0.71], [-0.02, 0.0]],
};

/** A swept banquette: channel-tufted back, seat in long cushions, a recessed lit plinth. */
export function banquette(ctx: ShellContext, pts: readonly V2[], side: 1 | -1, y: number, b: Banquette, o: { hide?: InteriorMatName; channel?: number } = {}): PathPt[] {
  const hide = o.hide ?? 'leatherOxblood';
  const lea = ctx.parts.get(`upholstery-${hide}`, hide, 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glow = ctx.parts.get('glowLines', 'lampShade', 'vertex');
  const base = ctx.parts.get('plinths', 'flagshipWalnut', 'vertex');
  const raw = planPath(resample(pts, 0.02), side);
  const len = raw[raw.length - 1]!.s;
  const nCh = Math.round(len / (o.channel ?? 0.135));
  const ch = len / nCh;
  const fine = planPath(resample(pts, ch / 6), side);
  const coarse = planPath(resample(pts, 0.05), side);
  const nCu = Math.max(1, Math.round(len / 0.78));
  const cu = len / nCu;
  // tufted channels: round lobes meeting in tight valleys, fading into the rolled top edge
  const lobe = (s: number): number => Math.abs(Math.sin((Math.PI * s) / ch));
  sweep(lea, fine, y, { pts: b.back, inside: [b.back[b.back.length - 1]![0] + 0.02, b.back[0]![1]] }, { puff: (s, t) => 0.026 * (lobe(s) ** 0.7 - 0.75) * Math.min(1, t * 5) * (t > 0.86 ? Math.max(0, (1 - t) / 0.14) : 1) });
  // the seat: cushions with a soft crown and a seam between them
  const seam = (s: number): number => { const q = Math.abs(((s / cu) % 1) - 0.5) * 2; return 1 - Math.max(0, (q - 0.9) / 0.1) ** 2; };
  sweep(lea, planPath(resample(pts, cu / Math.max(8, Math.round(cu / 0.035))), side), y, { pts: b.front, inside: [0.3, 0.2] }, { puff: (s, t) => 0.012 * seam(s) - 0.008 + 0.012 * Math.sin(Math.PI * Math.min(1, t)) * seam(s) });
  // plinth, light line and a brass kick strip
  sweep(base, coarse, y, { pts: b.toe, inside: [0, 0.04] }, { across: true });
  const td = b.toe[0]![0];
  sweep(glow, coarse, y, { pts: [[td + 0.004, b.toe[1]![1] - 0.012], [td + 0.02, b.toe[1]![1] - 0.012]], inside: [td, b.toe[1]![1] + 0.2] });
  sweep(brass, coarse, y, { pts: [[td + 0.003, 0.0], [td + 0.003, 0.014]], inside: [0, 0.007] });
  for (let k = 0; k + 1 < coarse.length; k += 10) {
    const p = coarse[k]!, q = coarse[Math.min(coarse.length - 1, k + 10)]!;
    ctx.anchors.cove.push([onPath(p, td + 0.04, y + 0.07), onPath(q, td + 0.04, y + 0.07)]);
  }
  sweepCap(lea, coarse[0]!, y, b.end, -1);
  sweepCap(lea, coarse[coarse.length - 1]!, y, b.end, 1);
  return coarse;
}

// ------------------------------------------------------------------------------------------------ the serpentine
/** The pit's banquette line (its back): two deep bays facing the bar, joined by soft noses. */
export const SERPENT = (() => {
  const R = 1.2, r = 0.34, th = (67 * Math.PI) / 180;
  const pitch = 2 * (R + r) * Math.sin(th);
  const cx = -1.5; // bay centres
  const zMid = 321.42;
  const centres = [zMid - pitch / 2, zMid + pitch / 2] as const;
  const xn = cx - (R + r) * Math.cos(th); // nose circle centres
  const pts: V2[] = [];
  const arc = (x: number, z: number, rad: number, a0: number, a1: number, n: number, skip: boolean): void => {
    for (let k = skip ? 1 : 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      pts.push([x + rad * Math.cos(a), z + rad * Math.sin(a)]);
    }
  };
  const P = Math.PI;
  // travel +z: half nose, bay, nose, bay, half nose
  const z0 = centres[0] - pitch / 2;
  arc(xn, z0, r, 0, th, 14, false);
  centres.forEach((zc, k) => {
    arc(cx, zc, R, P + th, P - th, 40, true);
    const zn = zc + pitch / 2;
    if (k === 0) arc(xn, zn, r, -th, th, 26, true);
    else arc(xn, zn, r, -th, 0, 14, true);
  });
  return { pts, centres, cx, R, r, xNose: xn + r, z0, z1: centres[1] + pitch / 2 };
})();

/** The window ledge filling the space between a banquette's back and the flank wall. */
export function ledge(ctx: ShellContext, path: readonly PathPt[], y: number, xWall: number, zA: number, zB: number): void {
  const top = ctx.parts.get('ledges', 'flagshipWalnut', 'lightmap');
  const edge = path.map((p) => ({ x: p.x - p.nx * 0.078, z: p.z - p.nz * 0.078 })).sort((a, b) => a.z - b.z);
  const at = (z: number): number => {
    let k = 0;
    while (k + 2 < edge.length && edge[k + 1]!.z < z) k++;
    const a = edge[k]!, b = edge[k + 1]!;
    return a.x + (b.x - a.x) * Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z || 1)));
  };
  const zs = [zA, ...steps(edge[0]!.z, edge[edge.length - 1]!.z, 0.06), zB].filter((z, k, l) => k === 0 || z - l[k - 1]! > 1e-4);
  top.vertical = true;
  strips(top, zs, () => xWall, at, y, true);
  top.vertical = false;
}

// ------------------------------------------------------------------------------------------------ chairs and stools
/** A swivel tub chair on a brass tulip foot: a round seat in a wrapping channelled shell. `yaw` turns its open side from +z. */
export function tubChair(ctx: ShellContext, x: number, y: number, z: number, yaw: number, hide: InteriorMatName = 'leatherOxblood', k = 1): void {
  const lea = new LocalAcc(ctx.parts.get(`upholstery-${hide}`, hide, 'vertex'), [x, y, z], yaw);
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  turned(brass, x, y, z, [[0.24 * k, 0], [0.242 * k, 0.008], [0.2 * k, 0.018], [0.07, 0.034], [0.034, 0.075], [0.03, 0.15], [0.05, 0.19], [0.12, 0.205]], 28);
  // seat cushion
  turned(lea, 0, 0.2, 0, [[0.05, 0], [0.24 * k, 0.004], [0.3 * k, 0.03], [0.312 * k, 0.09], [0.302 * k, 0.15], [0.26 * k, 0.188], [0.16 * k, 0.204], [0, 0.208]], 32);
  // the shell: 236 degrees round the back, taller behind
  const half = (118 * Math.PI) / 180;
  const R = 0.36 * k;
  const pts: V2[] = Array.from({ length: 61 }, (_, i) => { const a = -Math.PI / 2 - half + (2 * half * i) / 60; return [R * Math.cos(a), R * Math.sin(a)]; });
  const path = planPath(pts, -1);
  if (path[30]!.nz < 0) path.forEach((p) => { p.nx *= -1; p.nz *= -1; });
  const Lp = path[60]!.s;
  const chn = Lp / 15;
  const h = (s: number): number => 0.36 + 0.13 * Math.sin((Math.PI * s) / Lp) ** 1.6;
  const shell = (acc: Acc, prof: (H: number) => V2[], inside: V2, puff: boolean): void => {
    // the profile's height varies along the arc: sweep in thin slices sharing their edges through a height-scaled puff
    const m = prof(1).length;
    const P: V3[][] = path.map((p) => prof(h(p.s)).map(([d, v]) => onPath(p, d + (puff ? 0.012 * Math.abs(Math.sin((Math.PI * p.s) / chn)) ** 0.7 : 0), 0.2 + v)));
    const t = acc.tile;
    const N = (i: number, j: number): V3 => {
      const a = P[Math.min(60, i + 1)]![j]!, b = P[Math.max(0, i - 1)]![j]!, c = P[i]![Math.min(m - 1, j + 1)]!, d = P[i]![Math.max(0, j - 1)]!;
      const u: V3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v: V3 = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1;
      const q = onPath(path[i]!, inside[0], 0.2 + inside[1] * h(path[i]!.s));
      const o = P[i]![j]!;
      const s = (o[0] - q[0]) * n[0] + (o[1] - q[1]) * n[1] + (o[2] - q[2]) * n[2] < 0 ? -1 : 1;
      return [(s * n[0]) / l, (s * n[1]) / l, (s * n[2]) / l];
    };
    for (let i = 0; i < 60; i++) for (let j = 0; j + 1 < m; j++) {
      const ns = [N(i, j), N(i + 1, j), N(i + 1, j + 1), N(i, j + 1)];
      const hint: V3 = [0, 1, 2].map((q) => ns[0]![q]! + ns[1]![q]! + ns[2]![q]! + ns[3]![q]!) as V3;
      const pv = (jj: number): number => jj / 12;
      acc.uvPoly([P[i]![j]!, P[i + 1]![j]!, P[i + 1]![j + 1]!, P[i]![j + 1]!], [[path[i]!.s / t, pv(j)], [path[i + 1]!.s / t, pv(j)], [path[i + 1]!.s / t, pv(j + 1)], [path[i]!.s / t, pv(j + 1)]], hint, ns);
    }
  };
  shell(lea, (H) => [[0.0, 0.05], [0.004, H * 0.5], [0.0, H * 0.82], [-0.012, H * 0.95], [-0.032, H]], [-0.04, 0.5], true);
  shell(lea, (H) => [[-0.032, H], [-0.058, H * 0.965], [-0.072, H * 0.86], [-0.07, H * 0.5], [-0.05, 0.03], [-0.02, 0.0]], [-0.03, 0.5], false);
  // rolled ends
  for (const i of [0, 60]) {
    const p = path[i]!;
    const H = h(p.s);
    const c = onPath(p, -0.034, 0.2);
    turned(lea, c[0], c[1] - 0.0, c[2], [[0.012, 0.0], [0.034, 0.025], [0.04, 0.1], [0.04, H * 0.9], [0.028, H + 0.002], [0, H + 0.012]], 14);
  }
}

/** A bar stool: brass trumpet foot, footrest ring, round cushioned seat with a low curved back. */
export function stool(ctx: ShellContext, x: number, y: number, z: number, yaw: number): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const lea = new LocalAcc(ctx.parts.get('upholstery-leatherOxblood', 'leatherOxblood', 'vertex'), [x, y, z], yaw);
  turned(brass, x, y, z, [[0.205, 0], [0.207, 0.008], [0.15, 0.022], [0.05, 0.05], [0.026, 0.12], [0.022, 0.4], [0.026, 0.62], [0.09, 0.665]], 26);
  const ring: V3[] = Array.from({ length: 33 }, (_, k) => [x + 0.165 * Math.cos((k / 32) * 2 * Math.PI), y + 0.27, z + 0.165 * Math.sin((k / 32) * 2 * Math.PI)]);
  sweepTube(brass, ring, 0.0095, 8, [false, false], true);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * 2 * Math.PI + yaw; tube(brass, [x + 0.022 * Math.cos(a), y + 0.27, z + 0.022 * Math.sin(a)], [x + 0.158 * Math.cos(a), y + 0.27, z + 0.158 * Math.sin(a)], 0.006, 6, [false, false]); }
  turned(lea, 0, 0.66, 0, [[0.06, 0], [0.18, 0.004], [0.2, 0.025], [0.204, 0.06], [0.192, 0.092], [0.15, 0.108], [0, 0.112]], 28);
  // the low back: a short leather roll on two brass posts
  const half = 1.0;
  const pts: V3[] = Array.from({ length: 15 }, (_, k) => { const a = -Math.PI / 2 - half + (2 * half * k) / 14; return [0.205 * Math.cos(a), 0.905 + 0.02 * Math.sin((Math.PI * k) / 14), 0.205 * Math.sin(a)]; });
  sweepTube(lea, pts, (k) => 0.036 * Math.sqrt(Math.max(0.08, 1 - ((k - 7) / 7.6) ** 4)), 12, [true, true]);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const a of [-Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62]) {
    const [lx, lz] = [0.196 * Math.cos(a), 0.196 * Math.sin(a)];
    const w = (q: number): V3 => [x + lx * c + lz * s, y + q, z - lx * s + lz * c];
    tube(brass, w(0.72), w(0.89), 0.008, 8, [false, false]);
  }
}

// ------------------------------------------------------------------------------------------------ tables and lamps
/** Pedestal table: a marble top in a brass band on a slim brass trumpet. Returns the top height. */
export function roundTable(ctx: ShellContext, x: number, y: number, z: number, r: number, h: number): number {
  const top = ctx.parts.get('marbleTops', 'barMarble', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  turned(brass, x, y, z, [[r * 0.62, 0], [r * 0.625, 0.008], [r * 0.5, 0.02], [r * 0.16, 0.045], [0.026, 0.11], [0.02, h * 0.55], [0.03, h - 0.075], [r * 0.45, h - 0.032], [r * 0.5, h - 0.028]], 32);
  turned(brass, x, y + h - 0.028, z, [[r - 0.02, 0], [r + 0.004, 0], [r + 0.006, 0.004], [r + 0.006, 0.02], [r + 0.002, 0.024]], 40);
  turned(top, x, y + h - 0.004, z, [[r + 0.002, 0], [r - 0.002, 0.004], [0, 0.004]], 40);
  disc(brass, x, y + h - 0.028, z, r * 0.5, r - 0.02, false, 40);
  return y + h;
}

/** The low brass lamp of the room: a domed shade floating on a slim cone, its light held under the rim. */
export function lowLamp(ctx: ShellContext, x: number, y: number, z: number, k = 1): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  turned(brass, x, y, z, [[0.062 * k, 0], [0.063 * k, 0.006], [0.052 * k, 0.012], [0.022 * k, 0.05 * k], [0.009 * k, 0.12 * k], [0.009 * k, 0.2 * k]], 22);
  // a glowing glass throat between stem and shade, visible under the rim from a seat
  turned(glow, x, y + 0.158 * k, z, [[0.02 * k, 0], [0.056 * k, 0.012 * k], [0.082 * k, 0.034 * k]], 24);
  turned(brass, x, y + 0.19 * k, z, [[0.118 * k, 0], [0.121 * k, 0.004 * k], [0.112 * k, 0.038 * k], [0.088 * k, 0.068 * k], [0.05 * k, 0.088 * k], [0.012 * k, 0.096 * k], [0.008 * k, 0.108 * k], [0, 0.112 * k]], 30);
  turned(glow, x, y + 0.178 * k, z, [[0.084 * k, 0.012 * k], [0.114 * k, 0.012 * k]], 30);
  ctx.anchors.lamps.push([x, y + 0.13 * k, z]);
}

/** A slim floor lamp with a linen drum. */
export function floorLamp(ctx: ShellContext, x: number, y: number, z: number, h = 1.5): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const shade = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  turned(brass, x, y, z, [[0.14, 0], [0.142, 0.008], [0.12, 0.016], [0.02, 0.026], [0.009, 0.06], [0.009, h - 0.06], [0.013, h - 0.05], [0.004, h + 0.03], [0, h + 0.034]], 22);
  turned(shade, x, y + h - 0.27, z, [[0.19, 0], [0.15, 0.24]], 32);
  turned(brass, x, y + h - 0.274, z, [[0.19, 0], [0.194, 0.002], [0.194, 0.01], [0.189, 0.012]], 32);
  ctx.anchors.lamps.push([x, y + h - 0.15, z]);
}

// ------------------------------------------------------------------------------------------------ glass
/** A turned form textured from the bottle atlas: colourway `col`, v = height / h (or a fixed `v`). */
export function atlasLathe(acc: Acc, x: number, y: number, z: number, prof: V2[], seg: number, col: number, h: number, v?: number): void {
  const u = (col + 0.5) / BOTTLE_COLOURS;
  const n = prof.length;
  const nrm = (k: number): V2 => {
    const a = prof[Math.max(0, k - 1)]!, b = prof[Math.min(n - 1, k + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  for (let k = 0; k + 1 < n; k++) {
    const [ra, ya] = prof[k]!, [rb, yb] = prof[k + 1]!;
    const na = nrm(k), nb = nrm(k + 1);
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * 2 * Math.PI, a1 = ((j + 1) / seg) * 2 * Math.PI;
      const p = (r: number, yy: number, a: number): V3 => [x + r * Math.cos(a), y + yy, z + r * Math.sin(a)];
      const q = (m: V2, a: number): V3 => [m[0] * Math.cos(a), m[1], m[0] * Math.sin(a)];
      const va = v ?? ya / h, vb = v ?? yb / h;
      const am = (a0 + a1) / 2;
      const hint = q([na[0] + nb[0], na[1] + nb[1]], am);
      if (ra < 1e-6) acc.uvPoly([p(0, ya, 0), p(rb, yb, a1), p(rb, yb, a0)], [[u, va], [u, vb], [u, vb]], hint);
      else if (rb < 1e-6) acc.uvPoly([p(ra, ya, a0), p(ra, ya, a1), p(0, yb, 0)], [[u, va], [u, va], [u, vb]], hint);
      else acc.uvPoly([p(ra, ya, a0), p(ra, ya, a1), p(rb, yb, a1), p(rb, yb, a0)], [[u, va], [u, va], [u, vb], [u, vb]], hint, [q(na, a0), q(na, a1), q(nb, a1), q(nb, a0)]);
    }
  }
}
/** Bottle silhouettes (r, y), all about a third of a metre tall. */
const BOTTLES: { h: number; r: number; prof: V2[] }[] = [
  { h: 0.3, r: 0.037, prof: [[0.03, 0], [0.037, 0.008], [0.037, 0.19], [0.028, 0.215], [0.0135, 0.235], [0.0135, 0.285], [0.016, 0.288], [0.016, 0.3], [0, 0.3]] },
  { h: 0.27, r: 0.045, prof: [[0.04, 0], [0.045, 0.01], [0.045, 0.165], [0.036, 0.185], [0.015, 0.195], [0.015, 0.235], [0.02, 0.238], [0.02, 0.27], [0, 0.27]] },
  { h: 0.24, r: 0.06, prof: [[0.05, 0], [0.06, 0.02], [0.056, 0.075], [0.03, 0.12], [0.014, 0.135], [0.014, 0.185], [0.024, 0.195], [0.024, 0.22], [0.008, 0.24], [0, 0.24]] },
  { h: 0.34, r: 0.031, prof: [[0.026, 0], [0.031, 0.008], [0.031, 0.21], [0.013, 0.255], [0.012, 0.32], [0.015, 0.323], [0.015, 0.34], [0, 0.34]] },
  { h: 0.31, r: 0.043, prof: [[0.035, 0], [0.043, 0.012], [0.042, 0.13], [0.03, 0.19], [0.015, 0.23], [0.015, 0.28], [0.018, 0.284], [0.018, 0.31], [0, 0.31]] },
  { h: 0.2, r: 0.05, prof: [[0.044, 0], [0.05, 0.012], [0.05, 0.1], [0.04, 0.128], [0.016, 0.138], [0.016, 0.165], [0.021, 0.168], [0.021, 0.2], [0, 0.2]] },
];
export function bottle(ctx: ShellContext, x: number, y: number, z: number, kind: number, col: number, k = 1, seg = 8): void {
  const b = BOTTLES[kind % BOTTLES.length]!;
  atlasLathe(ctx.parts.get('bottles', 'bottles', 'vertex'), x, y, z, b.prof.map(([r, v]): V2 => [r * k, v * k]), seg, col % BOTTLE_COLOURS, b.h * k);
}
export const bottleRadius = (kind: number): number => BOTTLES[kind % BOTTLES.length]!.r;

/** Crystal on a surface: 'rocks' tumbler, 'coupe' or tall 'flute', with something in it when `fill` > 0. */
export function glassware(ctx: ShellContext, x: number, y: number, z: number, kind: 'rocks' | 'coupe' | 'flute', fill = 0, col = 0): void {
  const cr = ctx.parts.get('crystal', 'crystal', 'vertex');
  const li = ctx.parts.get('bottles', 'bottles', 'vertex');
  const prof: Record<typeof kind, V2[]> = {
    rocks: [[0.034, 0], [0.037, 0.004], [0.041, 0.088]],
    coupe: [[0.032, 0], [0.006, 0.006], [0.0035, 0.02], [0.0035, 0.095], [0.02, 0.108], [0.043, 0.128], [0.05, 0.152]],
    flute: [[0.031, 0], [0.006, 0.006], [0.0035, 0.02], [0.0035, 0.085], [0.016, 0.105], [0.024, 0.15], [0.022, 0.225]],
  };
  turned(cr, x, y, z, prof[kind], 16);
  if (fill <= 0) return;
  if (kind === 'rocks') atlasLathe(li, x, y + 0.007, z, [[0.0345, 0], [0.0345 + 0.004 * fill, 0.07 * fill], [0, 0.07 * fill]], 14, col, 1, 0.42);
  else if (kind === 'coupe') atlasLathe(li, x, y + 0.112, z, [[0.012, 0], [0.036, 0.018], [0.041, 0.03], [0, 0.03]], 14, col, 1, 0.42);
  else atlasLathe(li, x, y + 0.095, z, [[0.004, 0], [0.0135, 0.014], [0.0215, 0.056], [0.021, 0.1], [0, 0.1]], 14, col, 1, 0.42);
}

/** An open book lying on a table: two softly curved page blocks in a leather cover. */
export function openBook(ctx: ShellContext, x: number, y: number, z: number, yaw: number, w = 0.17, h = 0.25): void {
  const cover = new LocalAcc(ctx.parts.get('upholstery-leather', 'leather', 'vertex'), [x, y, z], yaw);
  const page = new LocalAcc(ctx.parts.get('paper', 'porcelain', 'vertex'), [x, y, z], yaw);
  cbox(cover, -w - 0.006, w + 0.006, 0, 0.005, -h / 2 - 0.006, h / 2 + 0.006, 0.0015, ['y-']);
  const n = 8;
  for (const s of [-1, 1] as const) {
    const yp = (t: number): number => 0.006 + 0.02 * Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.12)) * (1 - 0.45 * t);
    for (let k = 0; k < n; k++) {
      const a = k / n, b = (k + 1) / n;
      page.poly([[s * a * w, yp(a), -h / 2], [s * b * w, yp(b), -h / 2], [s * b * w, yp(b), h / 2], [s * a * w, yp(a), h / 2]], [0, 1, 0]);
      for (const e of [-1, 1]) page.poly([[s * a * w, 0.005, (e * h) / 2], [s * b * w, 0.005, (e * h) / 2], [s * b * w, yp(b), (e * h) / 2], [s * a * w, yp(a), (e * h) / 2]], [0, 0, e]);
    }
    page.poly([[s * w, 0.005, -h / 2], [s * w, 0.005, h / 2], [s * w, yp(1), h / 2], [s * w, yp(1), -h / 2]], [s, 0, 0]);
  }
}

/** A soft square cushion leaning back. */
export function pillow(ctx: ShellContext, x: number, y: number, z: number, yaw: number, tilt: number, size = 0.4, mat: InteriorMatName = 'flagshipBoucle'): void {
  const acc = new LocalAcc(ctx.parts.get(`pillows-${mat}`, mat, 'vertex'), [x, y, z], yaw, tilt);
  softBox(acc, [0, size / 2, 0], [size, size, 0.1], 0.045, { crown: [0.01, 0.01, 0.045], seg: 4, round: 3, wobble: 0.006 });
}

/** Stacked velvet drapes on the west flank: folds hung from a brass rail, drawn back over the piers. */
export function drapes(ctx: ShellContext, side: 1 | -1, spans: readonly [number, number][], y0: number, y1: number, rail: [number, number]): void {
  const vel = ctx.parts.get('drapes', 'velvet', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const xw = side * 2.8;
  spans.forEach(([a, b], q) => {
    const r = rng(77 + q * 131);
    const n = Math.max(3, Math.round((b - a) / 0.085));
    const path = planPath(steps(a, b, (b - a) / (n * 6)).map((z): V2 => [xw, z]), 1);
    path.forEach((p) => { p.nx = -side; p.nz = 0; });
    const amp = Array.from({ length: n + 1 }, () => 0.7 + r() * 0.5);
    const w = path[path.length - 1]!.s / n;
    const run: Run = { pts: Array.from({ length: 9 }, (_, k): V2 => [0.085, ((y1 - y0) * k) / 8]), inside: [0, 1] };
    sweep(vel, path, y0, run, { puff: (s, t) => { const k = Math.min(n, Math.floor(s / w + 1e-6)); return 0.036 * amp[k]! * Math.sin((2 * Math.PI * s) / w + 0.5 * Math.sin(t * 3 + q)) * (0.62 + 0.38 * (1 - t)); }, across: false });
  });
  tube(brass, [xw - side * 0.085, y1 + 0.022, rail[0]], [xw - side * 0.085, y1 + 0.022, rail[1]], 0.014, 10);
  for (const z of steps(rail[0] + 0.3, rail[1] - 0.3, 1.8)) tube(brass, [xw - side * 0.004, y1 + 0.022, z], [xw - side * 0.085, y1 + 0.022, z], 0.007, 6, [false, false]);
}

// ------------------------------------------------------------------------------------------------ placement
/** The pit's window side: the serpentine, its ledge, a table and lamp in each bay, drapes behind. */
export function pitSeating(ctx: ShellContext): void {
  const y = L.pitY;
  const path = banquette(ctx, SERPENT.pts, 1, y, UPRIGHT);
  const yL = y + 0.905;
  ledge(ctx, path, yL, -2.8, SERPENT.z0, SERPENT.z1);
  // the ledge's returns at both ends of the run
  const wal = ctx.parts.get('walls', 'flagshipWalnut', 'lightmap');
  for (const [z, d] of [[SERPENT.z0, -1], [SERPENT.z1, 1]] as const) wal.poly([[-2.8, y, z], [SERPENT.xNose - 0.08, y, z], [SERPENT.xNose - 0.08, yL, z], [-2.8, yL, z]], [0, 0, d]);
  for (const [k, zc] of SERPENT.centres.entries()) {
    const t = roundTable(ctx, SERPENT.cx + 0.05, y, zc, 0.34, 0.56);
    lowLamp(ctx, SERPENT.cx - 0.06, t, zc + (k ? 0.03 : -0.05), 1.05);
    glassware(ctx, SERPENT.cx + 0.2, t, zc + 0.12, 'coupe', 1, 4 + k * 5);
    glassware(ctx, SERPENT.cx + 0.02, t, zc - 0.2 + k * 0.38, 'rocks', 0.6, 2 + k * 6);
  }
  openBook(ctx, SERPENT.cx + 0.2, y + 0.56, SERPENT.centres[1] - 0.12, 1.15, 0.085, 0.15);
  // lamps on the ledge behind the noses
  for (const z of [SERPENT.z0 + 0.12, (SERPENT.z0 + SERPENT.z1) / 2, SERPENT.z1 - 0.12]) lowLamp(ctx, -2.42, yL, z, 1.25);
  pillow(ctx, SERPENT.cx - 0.78, y + 0.43, SERPENT.centres[0] - 0.5, 1.05, -0.3, 0.36);
  pillow(ctx, SERPENT.cx - 0.8, y + 0.43, SERPENT.centres[1] + 0.52, 2.1, -0.3, 0.36);
}

/** The terrace at the stair foot and the snug beside the stair. */
export function terrace(ctx: ShellContext): void {
  const y = F[0];
  // east corner: two tub chairs and a table under the window
  const t = roundTable(ctx, 2.12, y, 327.05, 0.27, 0.52);
  lowLamp(ctx, 2.18, t, 327.1, 1.0);
  glassware(ctx, 1.98, t, 326.95, 'flute', 1, 8);
  tubChair(ctx, 2.2, y, 326.38, -0.35, 'leatherOxblood');
  tubChair(ctx, 2.2, y, 327.74, Math.PI + 0.35, 'leatherOxblood');
  // the snug: a banquette down the window side, round the corner and along the end wall
  const r = 0.95;
  const xb = -2.7, zb = L.snugEnd - 0.1;
  const pts: V2[] = [];
  for (const z of steps(329.7, zb - r, 0.2)) pts.push([xb, z]);
  for (let k = 1; k <= 20; k++) { const a = Math.PI - ((Math.PI / 2) * k) / 20; pts.push([xb + r + r * Math.cos(a), zb - r + r * Math.sin(a)]); }
  for (const x of steps(xb + r, -0.98, 0.2).slice(1)) pts.push([x, zb]);
  banquette(ctx, pts, 1, y, UPRIGHT, { hide: 'leather' });
  const t2 = roundTable(ctx, -1.52, y, 332.55, 0.4, 0.46);
  lowLamp(ctx, -1.6, t2, 332.66, 1.15);
  openBook(ctx, -1.4, t2, 332.38, 0.5, 0.11, 0.18);
  glassware(ctx, -1.74, t2, 332.4, 'rocks', 0.7, 0);
  tubChair(ctx, -0.64, y, 331.55, -0.75, 'leatherOxblood');
  floorLamp(ctx, -2.52, y, 329.35, 1.52);
  pillow(ctx, -2.4, y + 0.43, 331.2, Math.PI / 2, -0.25, 0.4);
}
