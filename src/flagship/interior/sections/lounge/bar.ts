import { cbox, tube, type V2, type V3 } from '../../kit';
import { IX, type ShellContext } from '../../section';
import { sweepTube, turned } from '../../shapes';
import { bottle, bottleRadius, glassware, lowLamp, stool } from './seating';
import { onPath, pathAt, planPath, resample, rng, steps, sweep, type PathPt } from './forms';
import { LOUNGE as L } from './plan';
import { tambour } from './room';

/**
 * The bar: a horseshoe counter of ribbed walnut under black-and-gold marble, bowed out into the pit, round a two-storey
 * wall of bottles on glass shelves lit from behind, with a brass library ladder and pendants falling the height of the void.
 */
const B = L.bar;
const Wl = L.wall;

/** Centre line of the counter: half a superellipse from the wall round to the wall. */
export const barLine = (): V2[] => {
  const raw: V2[] = [];
  const e = 2 / 2.7;
  for (let k = 0; k <= 160; k++) {
    const t = -Math.PI / 2 + (Math.PI * k) / 160;
    const c = Math.cos(t), s = Math.sin(t);
    raw.push([B.xWall - B.depth * Math.max(0, c) ** e, B.zc + B.halfZ * Math.sign(s) * Math.abs(s) ** e]);
  }
  return raw;
};
/** Stool positions (x, z) along the guests' side, and the direction each faces. */
export function stoolSpots(): { x: number; z: number; yaw: number }[] {
  const path = planPath(resample(barLine(), 0.03), -1);
  const len = path[path.length - 1]!.s;
  return [-2.05, -1.23, -0.41, 0.41, 1.23, 2.05].map((o) => {
    const p = pathAt(path, len / 2 + o);
    const [x, , z] = onPath(p, B.halfW + 0.37, 0);
    return { x, z, yaw: Math.atan2(-p.nx, -p.nz) + o * 0.05 };
  });
}

export function bar(ctx: ShellContext): void {
  const y = L.pitY;
  const w = B.halfW;
  const path = planPath(resample(barLine(), 0.05), -1);
  const len = path[path.length - 1]!.s;
  const ribs = ctx.parts.get('tambour', 'flagshipWalnut', 'vertex');
  const wal = ctx.parts.get('furniture', 'flagshipWalnut', 'lightmap');
  const marble = ctx.parts.get('marbleTops', 'barMarble', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glow = ctx.parts.get('glowLines', 'lampShade', 'vertex');
  const P = (s: number): PathPt => pathAt(path, s);
  // front: tambour between a bronze plinth and the light under the top
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  sweep(bronze, path, y, { pts: [[w - 0.045, 0], [w - 0.045, 0.11]], inside: [0, 0.05] });
  sweep(brass, path, y, { pts: [[w - 0.045, 0.11], [w - 0.002, 0.112], [w + 0.004, 0.118], [w + 0.004, 0.13], [w - 0.03, 0.134]], inside: [w - 0.03, 0.122] });
  const nR = Math.round(len / 0.058);
  for (let k = 0; k < nR; k++) {
    // each rib is flat along its own chord: its two edges sit on the curve
    const a = P((len * k) / nR), b = P((len * (k + 1)) / nR);
    const A = onPath(a, w - 0.03, 0), C = onPath(b, w - 0.03, 0);
    const l = Math.hypot(C[0] - A[0], C[2] - A[2]);
    const along: V3 = [(C[0] - A[0]) / l, 0, (C[2] - A[2]) / l];
    const out: V3 = [(a.nx + b.nx) / 2, 0, (a.nz + b.nz) / 2];
    tambour(ribs, 0, l, l, (u, yy, d) => [A[0] + along[0] * u + out[0] * d, yy, A[2] + along[2] * u + out[2] * d], out, along, () => y + 0.13, () => y + B.top - 0.06, 0.024);
  }
  sweep(glow, path, y, { pts: [[w + 0.012, B.top - 0.062], [w + 0.034, B.top - 0.062]], inside: [w, B.top + 1] });
  for (let k = 0; k + 1 < path.length; k += 12) {
    const a = path[k]!, b = path[Math.min(path.length - 1, k + 12)]!;
    ctx.anchors.cove.push([onPath(a, w + 0.05, y + B.top - 0.09), onPath(b, w + 0.05, y + B.top - 0.09)]);
  }
  // staff side
  sweep(wal, planPath(resample(barLine(), 0.1), -1), y, { pts: [[-w, 0], [-w, B.top - 0.05]], inside: [0, 0.5] });
  // the top: a brass band, then marble with a full bullnose, all the way round
  sweep(brass, path, y, { pts: [[w - 0.03, B.top - 0.062], [w + 0.05, B.top - 0.06], [w + 0.058, B.top - 0.054], [w + 0.058, B.top - 0.044], [w + 0.05, B.top - 0.04]], inside: [w, B.top - 0.05] });
  const e = w + 0.06, h = B.top;
  sweep(marble, path, y, { pts: [[w - 0.02, h - 0.04], [e - 0.006, h - 0.04], [e + 0.008, h - 0.034], [e + 0.014, h - 0.02], [e + 0.008, h - 0.006], [e - 0.006, h], [0.1, h], [-0.1, h], [-w - 0.02, h], [-w - 0.032, h - 0.006], [-w - 0.036, h - 0.02], [-w - 0.03, h - 0.034], [-w, h - 0.04]], inside: [0, h - 0.02] });
  // brass foot rail on posts
  const rail = resample(barLine(), 0.1);
  const rp = planPath(rail, -1).filter((p) => p.s > 0.55 && p.s < len - 0.55);
  sweepTube(brass, rp.map((p) => onPath(p, w + 0.13, y + 0.19)), 0.022, 12);
  for (const s of steps(0.75, len - 0.75, 1.05)) {
    const p = P(s);
    tube(brass, onPath(p, w - 0.03, y + 0.19), onPath(p, w + 0.13, y + 0.19), 0.011, 8, [false, false]);
    tube(brass, onPath(p, w - 0.03, y + 0.19), onPath(p, w - 0.012, y + 0.19), 0.026, 14, [false, true]);
  }
  // ---- on the bar: three low lamps, glasses set out, a shaker tray, a book of matches of a glass at each stool
  const yT = y + h;
  const at = (s: number, d: number): V3 => onPath(P(len / 2 + s), d, yT);
  for (const s of [-2.6, 0.02, 2.6]) { const q = at(s, 0.02); lowLamp(ctx, q[0], q[1], q[2], 1.35); }
  const r = rng(91);
  for (const [i, o] of [-2.05, -1.23, -0.41, 0.41, 1.23, 2.05].entries()) {
    const q = at(o + 0.09, 0.16);
    glassware(ctx, q[0], q[1], q[2], (['coupe', 'rocks', 'coupe', 'flute', 'rocks', 'coupe'] as const)[i]!, i % 3 === 1 ? 0.65 : 1, [4, 0, 9, 8, 2, 11][i]!);
    // a small brass-edged coaster and a second glass, not at every place
    if (i % 2) { const g = at(o - 0.1, 0.12); glassware(ctx, g[0], g[1], g[2], 'rocks', 0.4 + 0.3 * r(), 5); }
  }
  tray(ctx, at(-1.72, -0.06), 0.17);
  { const q = at(-1.76, -0.05); shaker(ctx, q[0], q[1] + 0.012, q[2]); }
  { const q = at(-1.64, -0.1); glassware(ctx, q[0], q[1] + 0.012, q[2], 'coupe', 0); }
  { const q = at(1.72, -0.08); iceBucket(ctx, q[0], q[1], q[2]); }
  for (const s of stoolSpots()) stool(ctx, s.x, y, s.z, s.yaw);
}

function tray(ctx: ShellContext, at: V3, r: number): void {
  turned(ctx.parts.get('champagne', 'champagne', 'vertex'), at[0], at[1], at[2], [[r - 0.004, 0], [r, 0.003], [r, 0.014], [r - 0.004, 0.015], [r - 0.006, 0.0105], [0, 0.0105]], 36);
}
function shaker(ctx: ShellContext, x: number, y: number, z: number): void {
  turned(ctx.parts.get('champagne', 'champagne', 'vertex'), x, y, z, [[0.034, 0], [0.037, 0.004], [0.045, 0.14], [0.046, 0.146], [0.045, 0.15], [0.03, 0.182], [0.028, 0.205], [0.029, 0.21], [0.026, 0.235], [0.016, 0.246], [0, 0.248]], 26);
}
function iceBucket(ctx: ShellContext, x: number, y: number, z: number): void {
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  turned(ch, x, y, z, [[0.07, 0], [0.078, 0.006], [0.095, 0.17], [0.101, 0.176], [0.101, 0.184], [0.095, 0.188], [0.09, 0.18], [0.075, 0.03], [0, 0.03]], 28);
  bottle(ctx, x + 0.012, y + 0.045, z - 0.01, 0, 6, 1.05, 12);
}

/** Head of the bottle wall at z: a shelved arch with shoulders of radius `r`. */
const archY = (z: number): number => {
  const c = Math.min(z - Wl.z0, Wl.z1 - z);
  if (c >= Wl.r) return Wl.y1;
  const q = Wl.r - Math.max(0, c);
  return Wl.y1 - Wl.r + Math.sqrt(Math.max(0, Wl.r * Wl.r - q * q));
};

/** The bottle wall over its back counter. */
export function bottleWall(ctx: ShellContext): void {
  const y = L.pitY;
  const amber = ctx.parts.get('amberWall', 'amberGlow', 'vertex');
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const wal = ctx.parts.get('furniture', 'flagshipWalnut', 'lightmap');
  const marble = ctx.parts.get('marbleTops', 'barMarble', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const { x, z0, z1, y0, y1, r: R } = Wl;
  const nB = 6;
  const bw = (z1 - z0) / nB;
  // ---- the glowing onyx, one bookmatched slab per bay
  const cols = [...steps(z0, z0 + R, 0.06), ...steps(z0 + R, z1 - R, 0.24).slice(1), ...steps(z1 - R, z1, 0.06).slice(1)];
  for (let k = 0; k + 1 < cols.length; k++) {
    const a = cols[k]!, b = cols[k + 1]!;
    const uv = (z: number, yy: number): V2 => [(z - z0) / bw, (yy - y0) / 2.05];
    amber.uvPoly([[x, y0, a], [x, y0, b], [x, archY(b), b], [x, archY(a), a]], [uv(a, y0), uv(b, y0), uv(b, archY(b)), uv(a, archY(a))], [-1, 0, 0]);
  }
  // ---- frame round the arch: a deep walnut casing with a brass inner line
  const cas = ctx.parts.get('fascia', 'flagshipWalnut', 'vertex');
  const outline: V2[] = [[z0, y0]];
  for (let k = 0; k <= 14; k++) { const t = Math.PI - (Math.PI / 2) * (k / 14); outline.push([z0 + R + R * Math.cos(t), y1 - R + R * Math.sin(t)]); }
  for (let k = 0; k <= 14; k++) { const t = Math.PI / 2 - (Math.PI / 2) * (k / 14); outline.push([z1 - R + R * Math.cos(t), y1 - R + R * Math.sin(t)]); }
  outline.push([z1, y0]);
  const op = planPath(outline, 1); // (z, y) used as a plan path; normals out of the arch
  if ((op[8]!.nx) > 0) op.forEach((p) => { p.nx *= -1; p.nz *= -1; });
  const xF = x - Wl.shelf - 0.035;
  const pt = (p: PathPt, d: number, xx: number): V3 => [xx, p.z + p.nz * d, p.x + p.nx * d];
  const ringFace = (acc: typeof cas, d0: number, xa: number, d1: number, xb: number, hint: (p: PathPt) => V3): void => {
    for (let k = 0; k + 1 < op.length; k++) {
      const a = op[k]!, b = op[k + 1]!;
      const mk = (p: PathPt): V3 => hint(p);
      acc.uvPoly([pt(a, d0, xa), pt(b, d0, xa), pt(b, d1, xb), pt(a, d1, xb)], [[a.s, 0], [b.s, 0], [b.s, 0.1], [a.s, 0.1]], mk(a), [mk(a), mk(b), mk(b), mk(a)]);
    }
  };
  const inw = (p: PathPt): V3 => [0, -p.nz, -p.nx];
  const outw = (p: PathPt): V3 => [0, p.nz, p.nx];
  ringFace(cas, 0, x, 0, xF, inw);
  ringFace(cas, 0.012, xF - 0.006, 0.075, xF - 0.006, () => [-1, 0, 0]);
  ringFace(cas, 0.075, xF - 0.006, 0.075, x + 0.02, outw);
  ringFace(brass, 0, xF, 0.004, xF - 0.012, () => [-1, 0, 0]);
  ringFace(brass, 0.004, xF - 0.012, 0.012, xF - 0.012, () => [-1, 0, 0]);
  ringFace(brass, 0.012, xF - 0.012, 0.012, xF - 0.006, outw);
  // ---- uprights and glass shelves
  const xs0 = x - Wl.shelf;
  for (let k = 1; k < nB; k++) {
    const z = z0 + k * bw;
    cbox(ch, xs0 - 0.02, x - 0.002, y0, archY(z) - 0.002, z - 0.009, z + 0.009, 0.003, ['y-', 'y+']);
  }
  const shelves: number[] = [];
  for (let s = y0 + 0.44; s < y1 - 0.3; s += 0.43) shelves.push(s);
  const half = (yy: number): [number, number] => {
    // z extent of the arch at height yy
    if (yy <= y1 - R) return [z0, z1];
    const q = R - Math.sqrt(Math.max(0, R * R - (yy - (y1 - R)) ** 2));
    return [z0 + q, z1 - q];
  };
  const rnd = rng(4242);
  const row = (yy: number, za: number, zb: number, headroom: number, dens: number): void => {
    // bottles in loose families of the same shape, gaps between, a few glasses
    let z = za + 0.05;
    while (z < zb - 0.05) {
      const kind = Math.floor(rnd() * 6);
      const col = Math.floor(rnd() * 16);
      const n = 1 + Math.floor(rnd() * 4);
      const k = Math.min(1.08, (headroom - 0.03) / 0.34) * (0.94 + rnd() * 0.08);
      const br = bottleRadius(kind) * k;
      for (let i = 0; i < n && z + 2 * br < zb - 0.03; i++) {
        z += br;
        bottle(ctx, xs0 + 0.095 + (rnd() - 0.5) * 0.045, yy, z, kind, rnd() < 0.7 ? col : col + 3, k, 8);
        z += br + 0.008 + rnd() * 0.014;
      }
      z += rnd() < dens ? 0.02 : 0.05 + rnd() * 0.1;
    }
  };
  const bays = (yy: number, dens: number, head: number): void => {
    const [ha, hb] = half(yy + head * 0.9);
    for (let k = 0; k < nB; k++) row(yy, Math.max(ha, z0 + k * bw) + 0.012, Math.min(hb, z0 + (k + 1) * bw) - 0.012, head, dens);
  };
  bays(y0, 0.6, 0.4);
  for (const s of shelves) {
    const [ha, hb] = half(s);
    for (let k = 0; k < nB; k++) {
      const a = Math.max(ha, z0 + k * bw) + 0.01, b = Math.min(hb, z0 + (k + 1) * bw) - 0.01;
      if (b - a < 0.1) continue;
      glass.poly([[xs0, s, a], [x - 0.004, s, a], [x - 0.004, s, b], [xs0, s, b]], [0, 1, 0]);
      cbox(ch, xs0 - 0.012, xs0, s - 0.013, s + 0.004, a, b, 0.002, ['z-', 'z+']);
    }
    bays(s + 0.001, 0.62, s === shelves[shelves.length - 1] ? 0.32 : 0.41);
  }
  // ---- the back counter: walnut doors on brass pulls under a marble top
  const [cz0, cz1] = [z0 + 0.06, z1 - 0.06];
  const cx0 = 2.16;
  const ct = y0 - 0.005;
  marble.poly([[cx0 - 0.02, ct, cz0], [2.79, ct, cz0], [2.79, ct, cz1], [cx0 - 0.02, ct, cz1]], [0, 1, 0]);
  cbox(marble, cx0 - 0.03, cx0 - 0.02, ct - 0.035, ct, cz0, cz1, 0.004, ['x+']);
  cbox(wal, cx0, 2.79, y + 0.09, ct - 0.035, cz0, cz1, 0.006, ['y-', 'y+', 'x+']);
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  cbox(bronze, cx0 + 0.05, 2.79, y, y + 0.09, cz0, cz1, 0.004, ['y-', 'y+', 'x+']);
  const nD = 8;
  wal.vertical = true;
  for (let k = 0; k < nD; k++) {
    const a = cz0 + ((cz1 - cz0) * k) / nD + 0.012, b = cz0 + ((cz1 - cz0) * (k + 1)) / nD - 0.012;
    cbox(wal, cx0 - 0.018, cx0, y + 0.12, ct - 0.06, a, b, 0.006, ['x+']);
    const zp = k % 2 ? a + 0.05 : b - 0.05;
    tube(brass, [cx0 - 0.045, y + 0.46, zp], [cx0 - 0.045, y + 0.66, zp], 0.007, 8);
    for (const q of [0.49, 0.63]) tube(brass, [cx0 - 0.018, y + q, zp], [cx0 - 0.045, y + q, zp], 0.005, 6, [false, false]);
  }
  wal.vertical = false;
  // glasses drying on the counter's front edge
  for (let k = 0; k < 9; k++) glassware(ctx, cx0 + 0.02 + (k % 2) * 0.055, ct, B.zc - 0.42 + k * 0.105, k % 3 ? 'coupe' : 'flute', 0);
  // ---- the ladder: brass stiles and walnut treads on a rail across the wall
  const yR = 4.72;
  const xR = xs0 - 0.075;
  tube(brass, [xR, yR, z0 + 0.1], [xR, yR, z1 - 0.1], 0.013, 10);
  for (let k = 0; k <= nB; k += 1) { const z = Math.max(z0 + 0.14, Math.min(z1 - 0.14, z0 + k * bw)); tube(brass, [xR, yR, z], [xs0 - 0.02 + 0.004, yR, z], 0.007, 6, [false, false]); }
  const zl = z1 - 1.42;
  const top: V2 = [xR - 0.03, yR + 0.16], foot: V2 = [cx0 - 0.42, y];
  for (const s of [-0.2, 0.2]) {
    sweepTube(brass, [[foot[0], foot[1] + 0.05, zl + s], [top[0], top[1], zl + s], [top[0] + 0.03, top[1] + 0.035, zl + s], [top[0] + 0.05, top[1] + 0.005, zl + s]], 0.0135, 10);
    turned(ctx.parts.get('bronze', 'bronze', 'vertex'), foot[0], foot[1], zl + s, [[0.022, 0], [0.028, 0.012], [0.028, 0.035], [0.014, 0.055]], 12);
  }
  const nT = 12;
  for (let k = 1; k <= nT; k++) {
    const f = k / (nT + 0.6);
    const xx = foot[0] + (top[0] - foot[0]) * f, yy = foot[1] + (top[1] - foot[1]) * f;
    cbox(cas, xx - 0.045, xx + 0.045, yy - 0.011, yy + 0.011, zl - 0.186, zl + 0.186, 0.004, ['z-', 'z+']);
  }
  for (const yy of [2.6, 3.9, 5.2]) for (const z of [z0 + 1.4, (z0 + z1) / 2, z1 - 1.4]) ctx.anchors.lamps.push([xs0 - 0.12, yy, z]);
  for (const s of [y0 + 0.2, ...shelves]) { const [ha, hb] = half(s); ctx.anchors.cove.push([[x - 0.03, s + 0.2, ha + 0.1], [x - 0.03, s + 0.2, hb - 0.1]]); }
}

/** Pendants over the staff side of the bar: small amber globes on long brass drops, at heights that rise and fall. */
export function pendants(ctx: ShellContext): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const path = planPath(resample(barLine(), 0.03), -1);
  const len = path[path.length - 1]!.s;
  const yC = IX.ceil[1];
  const n = 13;
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1);
    const s = len * (0.2 + 0.6 * f);
    const [x, , z] = onPath(pathAt(path, s), -0.5 - 0.12 * (k % 2), 0);
    if (x < 1.42) continue;
    const y = 3.05 + 1.05 * Math.sin(f * Math.PI * 2.4 + 0.6) ** 2 + 0.75 * f * (1 - f) * 4 * (k % 2 ? 0.55 : 0.1);
    turned(brass, x, yC - 0.02, z, [[0.0, -0.012], [0.03, -0.006], [0.036, 0.006], [0.036, 0.02]], 18);
    tube(brass, [x, y + 0.13, z], [x, yC - 0.03, z], 0.0042, 6, [false, false]);
    turned(ch, x, y + 0.055, z, [[0.052, 0], [0.05, 0.01], [0.034, 0.03], [0.012, 0.045], [0.009, 0.08], [0.0042, 0.085]], 20);
    turned(glow, x, y - 0.07, z, [[0, 0], [0.03, 0.006], [0.054, 0.024], [0.067, 0.055], [0.068, 0.08], [0.06, 0.108], [0.05, 0.126]], 22);
    ctx.anchors.lamps.push([x, y, z]);
  }
}
