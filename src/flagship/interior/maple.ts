import type { V3 } from './kit';
import { vadd, vcross, vdot, vlen, vnorm, vscale, vsub } from './kit';
import { Mesher, clamp01, fbm3, mix, noise3, resample, rng, skin, smoothstep } from './organic';

/**
 * The Grove's Japanese maple (Acer palmatum), grown in code from a fixed seed (Phase 3 Task 5).
 *
 *  1. A few hand-placed stems twist up out of one root crown (`stems`): the character of the tree.
 *  2. Space colonisation: attraction points fill flat, offset pads (`pads`); every step each point pulls its nearest
 *     branch node toward itself, so limbs leave the stems and fan out sideways through a pad: strong horizontal tiers.
 *  3. Opposite pairs of fine twigs with a zig-zag and a droop, opposite leaves at every joint (maples branch in pairs).
 *  4. Pipe model: each branch is as thick as the sum of what it carries (r^e = sum of child r^e); a child starts inside
 *     its parent with a flared collar, so forks blend.
 *  5. A leaf-area grid gives every leaf its share of the roof sun and of the sky, which picks its colour: deep red
 *     inside, scarlet and orange outward, amber at the sunlit tips.
 *
 * Output is plain arrays in the train's local frame (metres); foliage.ts turns them into meshes. No three.js here.
 */
export interface Pad {
  /** Centre and half-axes (m), local to the tree's base. */
  c: V3;
  rx: number;
  rz: number;
  /** Vertical scatter of its points; the pad also domes up in the middle and droops at the rim. */
  thick: number;
}
export interface Stem {
  /** Control points local to the base; the 4th value is the radius there. */
  pts: [number, number, number, number][];
}
export interface MapleSpec {
  seed: number;
  /** Root crown (train-local). */
  base: V3;
  stems: Stem[];
  pads: Pad[];
  leaves: number;
  /** May a leaf / twig be here (train-local)? Walls, glass, headroom over the bridge and the walk. */
  allowed(p: V3): boolean;
  /** Direct roof sun reaching this point, ignoring the tree itself (0..1). */
  sun(p: V3): number;
  sunDir: V3;
  /** Soil height (train-local x, z): the surface roots follow it. */
  ground(x: number, z: number): number;
}
export interface MapleLeaves {
  count: number;
  /** Column-major 4x4 per leaf (local leaf: +z tip, +y upper face, unit = centre-lobe length). */
  matrix: Float32Array;
  color: Float32Array;
  /** (roof sun, sky) per leaf, 0..1. */
  light: Float32Array;
  /** LOD chunk per leaf: its pad, split fore and aft. */
  chunk: Uint8Array;
}
export interface Maple {
  leaves: MapleLeaves;
  limbs: Mesher;
  twigs: Mesher;
  /** Box over wood and leaf tips (train-local). */
  min: V3;
  max: V3;
  /** Share of the roof sun / sky that gets through the crown to `p` (for the ferns, moss and water below). */
  light(p: V3): [number, number];
}

const STEP = 0.07;
const KILL = 0.13;
const PIPE = 2.3;
const TWIG_R = 0.0019;
/** Leaf area per unit scale squared (seven lobes). */
const LEAF_AREA = 1.35;

interface Nodes {
  p: V3[];
  parent: number[];
  r: number[];
  /** Pad the node grew for (-1: a stem). */
  pad: number[];
  fixed: number[];
}

/** Autumn ramp by exposure: wine red -> crimson -> scarlet -> orange -> amber (linear RGB). */
const RAMP: [number, V3][] = [
  [0.0, [0.17, 0.012, 0.016]],
  [0.25, [0.32, 0.018, 0.018]],
  [0.5, [0.54, 0.046, 0.018]],
  [0.72, [0.7, 0.125, 0.02]],
  [0.88, [0.78, 0.26, 0.028]],
  [1.0, [0.84, 0.42, 0.06]],
];
function ramp(t: number): V3 {
  const x = clamp01(t);
  for (let k = 1; k < RAMP.length; k++) {
    const [t1, c1] = RAMP[k]!;
    const [t0, c0] = RAMP[k - 1]!;
    if (x <= t1) {
      const f = (x - t0) / (t1 - t0);
      return [mix(c0[0], c1[0], f), mix(c0[1], c1[1], f), mix(c0[2], c1[2], f)];
    }
  }
  return RAMP[RAMP.length - 1]![1];
}

export function growMaple(spec: MapleSpec): Maple {
  const R = rng(spec.seed);
  const jit = (a: number): number => (R() - 0.5) * 2 * a;
  const nd: Nodes = { p: [], parent: [], r: [], pad: [], fixed: [] };
  const add = (p: V3, parent: number, pad: number, r = 0): number => {
    nd.p.push(p);
    nd.parent.push(parent);
    nd.pad.push(pad);
    nd.r.push(0);
    nd.fixed.push(r);
    return nd.p.length - 1;
  };
  const world = (p: V3): V3 => vadd(p, spec.base);

  // ---------------------------------------------------------------- stems
  // limbs may leave a stem only every ~0.35 m: let every node sprout and neighbours run side by side like ladder rungs
  const sprouts = new Set<number>();
  for (const [k, st] of spec.stems.entries()) {
    let prev = -1;
    for (const [j, q] of resample(st.pts, STEP).entries()) {
      const wob = 0.018;
      const y = q[1]!;
      const p: V3 = [q[0]! + (noise3(y * 2.1, spec.seed, st.pts.length) - 0.5) * wob * 2, y, q[2]! + (noise3(y * 2.3, st.pts.length, spec.seed) - 0.5) * wob * 2];
      prev = add(p, prev, -1, q[3]!);
      if (y > 0.9 && (j + 2 * k) % 5 === 0) sprouts.add(prev);
    }
  }

  // ---------------------------------------------------------------- attraction points in the pads
  interface Attr { p: V3; near: number; d2: number; pad: number }
  const attrs: Attr[] = [];
  spec.pads.forEach((pad, k) => {
    const f1 = R() * 6.28, f2 = R() * 6.28, f3 = R() * 6.28;
    const n = Math.round(pad.rx * pad.rz * 235);
    for (let j = 0; j < n; j++) {
      const a = R() * Math.PI * 2;
      const rho = Math.sqrt(R());
      const o = 0.84 + 0.1 * Math.sin(2 * a + f1) + 0.09 * Math.sin(3 * a + f2) + 0.07 * Math.sin(5 * a + f3);
      const p: V3 = [
        pad.c[0] + pad.rx * o * rho * Math.cos(a),
        pad.c[1] + pad.thick * (R() - 0.5) + 0.12 * (1 - rho * rho) - 0.16 * rho ** 3,
        pad.c[2] + pad.rz * o * rho * Math.sin(a),
      ];
      if (!spec.allowed(world(p))) continue;
      attrs.push({ p, near: -1, d2: Infinity, pad: k });
    }
  });
  const link = (from: number): void => {
    for (let i = from; i < nd.p.length; i++) {
      const q = nd.p[i]!;
      if (nd.pad[i] === -1 && !sprouts.has(i)) continue;
      for (const a of attrs) {
        if (nd.pad[i]! >= 0 && nd.pad[i] !== a.pad) continue; // a tier feeds only itself: the air between stays open
        const dx = a.p[0] - q[0], dy = (a.p[1] - q[1]) * 1.5, dz = a.p[2] - q[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < a.d2) {
          a.d2 = d2;
          a.near = i;
        }
      }
    }
  };
  link(0);
  const lastDir = new Map<number, V3>();
  for (let it = 0; it < 160 && attrs.length; it++) {
    const pull = new Map<string, { n: number; pad: number; d: V3; c: number }>();
    for (const a of attrs) {
      const key = `${a.near}:${a.pad}`;
      let e = pull.get(key);
      if (!e) pull.set(key, (e = { n: a.near, pad: a.pad, d: [0, 0, 0], c: 0 }));
      e.d = vadd(e.d, vnorm(vsub(a.p, nd.p[a.near]!)));
      e.c++;
    }
    const start = nd.p.length;
    for (const { n: i, pad, d, c } of pull.values()) {
      if (vlen(d) < 1e-3 * c) continue;
      const pd = lastDir.get(i) ?? [0, 0, 0];
      let dir = vnorm(vadd(vadd(vnorm(d), vscale(pd, 0.55)), [jit(0.22), jit(0.1), jit(0.22)]));
      // limbs leave rising a little and level out: they never dive to a pad below
      dir = vnorm([dir[0], dir[1] < 0 ? dir[1] * 0.45 : dir[1] * 0.9, dir[2]]);
      const p = vadd(nd.p[i]!, vscale(dir, STEP));
      lastDir.set(add(p, i, pad), dir);
    }
    link(start);
    for (let k = attrs.length - 1; k >= 0; k--) {
      const a = attrs[k]!;
      const q = nd.p[a.near]!;
      if (nd.pad[a.near] === a.pad && Math.hypot(a.p[0] - q[0], a.p[1] - q[1], a.p[2] - q[2]) < KILL) {
        attrs[k] = attrs[attrs.length - 1]!;
        attrs.pop();
      }
    }
  }

  const childrenOf = (): number[][] => {
    const c: number[][] = nd.p.map(() => []);
    nd.parent.forEach((q, i) => { if (q >= 0) c[q]!.push(i); });
    return c;
  };
  // relax the grown branches (stems keep their drawn line): the walk of the algorithm becomes a sinuous curve
  {
    const kids = childrenOf();
    for (let it = 0; it < 4; it++) {
      const next = nd.p.map((p, i): V3 => {
        const q = nd.parent[i]!;
        if (nd.pad[i] === -1 || q < 0 || kids[i]!.length === 0) return p;
        const c = kids[i]!.reduce((s, k) => vadd(s, nd.p[k]!), [0, 0, 0] as V3);
        const m = vscale(vadd(nd.p[q]!, vscale(c, 1 / kids[i]!.length)), 0.5);
        return vadd(vscale(p, 0.55), vscale(m, 0.45));
      });
      nd.p = next;
    }
  }

  // ---------------------------------------------------------------- twigs and leaf sites
  interface Site { at: V3; out: V3; pad: number; s: number }
  const sites: Site[] = [];
  const kids = childrenOf();
  const grown = nd.p.length;
  const hosts: { i: number; tip: boolean }[] = [];
  for (let i = 0; i < grown; i++) if (nd.pad[i]! >= 0) hosts.push({ i, tip: kids[i]!.length === 0 });
  const perTwig = 7.6;
  const tips = hosts.filter((h) => h.tip).length;
  const want = spec.leaves / perTwig;
  const pSide = clamp01((want * 1.12 - tips) / Math.max(1, 2 * (hosts.length - tips)));
  const twig = (i: number, dir: V3, len: number, pad: number): void => {
    let q = i;
    let d = dir;
    const joints = len > 0.15 ? 4 : 3;
    const zig = R() < 0.5 ? 1 : -1;
    for (let j = 1; j <= joints; j++) {
      const side = vnorm(vcross([0, 1, 0], d));
      d = vnorm(vadd(vadd(d, vscale(side, zig * (j % 2 ? 0.24 : -0.24) + jit(0.12))), [0, -0.1 * j + jit(0.05), 0]));
      const p = vadd(nd.p[q]!, vscale(d, len / joints));
      if (!spec.allowed(world(p))) return;
      q = add(p, q, pad);
      const s = 0.037 + 0.019 * R();
      if (j === joints) {
        const nT = R() < 0.6 ? 3 : 2;
        for (let k = 0; k < nT; k++) sites.push({ at: p, out: vnorm(vadd(vscale(d, 0.9), vscale(side, (k - (nT - 1) / 2) * 1.25))), pad, s: s * 1.08 });
      } else if (R() < 0.94) {
        for (const e of [-1, 1]) sites.push({ at: p, out: vnorm(vadd(vscale(d, 0.45), vadd(vscale(side, e), [0, jit(0.25), 0]))), pad, s });
      }
    }
  };
  for (const h of hosts) {
    const p = nd.p[h.i]!;
    const q = nd.p[nd.parent[h.i]!]!;
    const d = vnorm(vsub(p, q));
    const side = vnorm(vcross([0, 1, 0], d));
    const pad = nd.pad[h.i]!;
    const pc = spec.pads[pad]!;
    // the bare run of a limb on its way out of the stem carries no twigs
    if (((p[0] - pc.c[0]) / pc.rx) ** 2 + ((p[2] - pc.c[2]) / pc.rz) ** 2 > 1.25 || Math.abs(p[1] - pc.c[1]) > 0.45) continue;
    if (h.tip) twig(h.i, vnorm(vadd(d, [jit(0.2), 0.04, jit(0.2)])), 0.11 + 0.09 * R(), pad);
    else for (const e of [-1, 1]) if (R() < pSide) twig(h.i, vnorm(vadd(vscale(d, 0.75), vadd(vscale(side, e * (0.8 + 0.5 * R())), [0, 0.02 + jit(0.22), 0]))), 0.1 + 0.11 * R(), pad);
  }

  // ---------------------------------------------------------------- pipe model
  const all = childrenOf();
  const acc = new Float64Array(nd.p.length);
  for (let i = nd.p.length - 1; i >= 0; i--) {
    const own = all[i]!.length ? acc[i]! ** (1 / PIPE) : TWIG_R;
    nd.r[i] = Math.max(own, nd.fixed[i]!);
    if (nd.parent[i]! >= 0) acc[nd.parent[i]!] = acc[nd.parent[i]!]! + own ** PIPE;
  }

  // ---------------------------------------------------------------- wood
  const limbs = new Mesher();
  const twigs = new Mesher();
  const main = (i: number): number => all[i]!.reduce((b, c) => (b < 0 || nd.r[c]! > nd.r[b]! ? c : b), -1);
  const roots = nd.parent.flatMap((q, i) => (q < 0 ? [i] : []));
  const stack: { start: number; from: number }[] = roots.map((r) => ({ start: r, from: -1 }));
  while (stack.length) {
    const { start, from } = stack.pop()!;
    const pts: V3[] = [];
    const rad: number[] = [];
    if (from >= 0) {
      // the collar: start inside the parent, flared, easing to the branch's own radius over the first two rings
      const rp = nd.r[from]!;
      const rc = nd.r[start]!;
      pts.push(nd.p[from]!);
      rad.push(Math.min(rp * 0.92, rc * 1.9));
    }
    let i = start;
    let k = 0;
    while (i >= 0) {
      pts.push(nd.p[i]!);
      rad.push(nd.r[i]! * (from >= 0 && k === 0 ? 1.18 : 1));
      const m = main(i);
      for (const c of all[i]!) if (c !== m) stack.push({ start: c, from: i });
      i = m;
      k++;
    }
    rad[rad.length - 1] = Math.min(rad[rad.length - 1]!, TWIG_R) * 0.5;
    // runs shorter than two rings would be a bare cone
    if (pts.length < 2) continue;
    const r0 = nd.r[start]!;
    const seg = r0 > 0.045 ? 14 : r0 > 0.018 ? 9 : r0 > 0.007 ? 6 : r0 > 0.0032 ? 4 : 3;
    const isRoot = from < 0;
    const ph = R() * 6.28;
    skin(r0 > 0.0042 ? limbs : twigs, pts.map(world), rad, {
      seg,
      tile: 0.42,
      shape: r0 < 0.018 ? undefined : (a, s) => {
        const burl = 1 + 0.16 * (fbm3(Math.cos(a) * 1.4 + ph, s * 2.6, Math.sin(a) * 1.4, 2) - 0.5);
        // roots: the crown spreads into four buttresses as it meets the moss
        return burl + (isRoot ? Math.exp(-s / 0.11) * (0.55 + 0.6 * Math.max(0, Math.cos(4 * a + ph))) : 0);
      },
    });
  }

  // surface roots: out of the crown, over the mound and under the moss
  for (let k = 0; k < 9; k++) {
    let a = (k / 9) * Math.PI * 2 + jit(0.3);
    const len = 0.42 + 0.4 * R();
    const n = 14;
    const r0 = 0.05 + 0.03 * R();
    const pts: V3[] = [];
    const rad: number[] = [];
    let x = spec.base[0] + 0.05 * Math.cos(a), z = spec.base[2] + 0.05 * Math.sin(a);
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const r = r0 * (1 - 0.82 * t);
      // it rides half out of the soil, humps once, then dives
      pts.push([x, spec.ground(x, z) + 0.075 * (1 - t) ** 3 + r * (0.5 - 1.7 * t * t) + 0.012 * Math.sin(t * 7 + k), z]);
      rad.push(r);
      a += jit(0.3);
      x += (len / n) * Math.cos(a);
      z += (len / n) * Math.sin(a);
    }
    skin(limbs, pts, rad, { seg: 8, tile: 0.42 });
  }

  // ---------------------------------------------------------------- leaves: placement
  // shuffled, so any leading share of a chunk is an even sample of it (the far LOD draws the first third)
  for (let i = sites.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [sites[i], sites[j]] = [sites[j]!, sites[i]!];
  }
  const chunkOf = (t: Site): number => t.pad * 2 + (t.at[2] > spec.pads[t.pad]!.c[2] ? 1 : 0);
  sites.sort((a, b) => chunkOf(a) - chunkOf(b)); // stable: the shuffle survives inside each chunk
  const placed: { m: number[]; c: V3; s: number; pad: number; chunk: number }[] = [];
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  const grow = (p: V3, r: number): void => {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, p[k]! - r);
      max[k] = Math.max(max[k]!, p[k]! + r);
    }
  };
  for (const st of sites) {
    const droop = 0.18 + 0.55 * R() * R();
    const tip = vnorm([st.out[0], st.out[1] * 0.4 - droop, st.out[2]]);
    // the blade faces up, rolled and pitched a little: no two leaves share a plane
    let up = vnorm([jit(0.42), 1, jit(0.42)]);
    up = vnorm(vsub(up, vscale(tip, vdot(up, tip))));
    const side = vcross(up, tip);
    const s = st.s;
    const o = vadd(world(st.at), vscale(tip, s * 0.62)); // the leaf stalk spans the gap back to the twig
    const ends = [vadd(o, vscale(tip, s * 1.05)), vadd(o, vscale(side, s)), vadd(o, vscale(side, -s))];
    if (!ends.every((e) => spec.allowed(e))) continue;
    for (const e of ends) grow(e, 0);
    placed.push({ m: [side[0] * s, side[1] * s, side[2] * s, 0, up[0] * s, up[1] * s, up[2] * s, 0, tip[0] * s, tip[1] * s, tip[2] * s, 0, o[0], o[1], o[2], 1], c: o, s, pad: st.pad, chunk: chunkOf(st) });
  }
  for (const w of [limbs, twigs]) for (let k = 0; k < w.p.length; k += 3) grow([w.p[k]!, w.p[k + 1]!, w.p[k + 2]!], 0);

  // ---------------------------------------------------------------- light: a leaf-area grid, marched toward the sun and up
  const CELL = 0.14;
  const dim = [0, 1, 2].map((k) => Math.ceil((max[k]! - min[k]!) / CELL) + 2) as V3;
  const grid = new Float32Array(dim[0] * dim[1] * dim[2]);
  const idx = (x: number, y: number, z: number): number => {
    const i = Math.floor((x - min[0]) / CELL) + 1, j = Math.floor((y - min[1]) / CELL) + 1, k = Math.floor((z - min[2]) / CELL) + 1;
    return i < 0 || j < 0 || k < 0 || i >= dim[0] || j >= dim[1] || k >= dim[2] ? -1 : (k * dim[1] + j) * dim[0] + i;
  };
  for (const l of placed) {
    const q = idx(l.c[0], l.c[1], l.c[2]);
    if (q >= 0) grid[q] = grid[q]! + (LEAF_AREA * l.s * l.s) / (CELL * CELL * CELL);
  }
  const through = (p: V3, d: V3, k: number): number => {
    let tau = 0;
    for (let t = CELL * 1.1; t < 7; t += CELL * 0.8) {
      const x = p[0] + d[0] * t, y = p[1] + d[1] * t, z = p[2] + d[2] * t;
      if (y > max[1] || x < min[0] - 0.2 || x > max[0] + 0.2 || z < min[2] - 0.2 || z > max[2] + 0.2) {
        if (y > max[1]) break;
        continue;
      }
      const q = idx(x, y, z);
      if (q >= 0) tau += grid[q]! * CELL * 0.8;
    }
    return Math.exp(-tau * k);
  };
  const UPISH: V3[] = [[0, 1, 0], vnorm([0.7, 1, 0.2]), vnorm([-0.6, 1, 0.5]), vnorm([0.1, 1, -0.75])];
  const light = (p: V3): [number, number] => [spec.sun(p) * through(p, spec.sunDir, 0.5), UPISH.reduce((s, d) => s + through(p, d, 0.5), 0) / UPISH.length];

  const n = placed.length;
  const leaves: MapleLeaves = { count: n, matrix: new Float32Array(16 * n), color: new Float32Array(3 * n), light: new Float32Array(2 * n), chunk: new Uint8Array(n) };
  placed.forEach((l, i) => {
    const [sun, sky] = light(l.c);
    const pc = spec.pads[l.pad]!;
    const local = vsub(l.c, spec.base);
    const rim = Math.min(1.2, Math.hypot((local[0] - pc.c[0]) / pc.rx, (local[2] - pc.c[2]) / pc.rz));
    // colour follows the light it grew in, in drifts a hand wide, with single leaves ahead of or behind the turn
    const drift = fbm3(l.c[0] * 1.7, l.c[1] * 2.4, l.c[2] * 1.7, 2) - 0.5;
    const t = 0.08 + 0.34 * sun + 0.26 * sky + 0.2 * smoothstep(0.35, 1.05, rim) + 0.55 * drift + (R() - 0.5) * 0.26 + (R() < 0.04 ? 0.3 : 0);
    const c = ramp(t);
    const v = 0.82 + 0.36 * R();
    leaves.matrix.set(l.m, 16 * i);
    leaves.color.set([c[0] * v, c[1] * v, c[2] * v], 3 * i);
    leaves.light.set([sun, sky], 2 * i);
    leaves.chunk[i] = l.chunk;
  });
  return { leaves, limbs, twigs, min, max, light };
}
