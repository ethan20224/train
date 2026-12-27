import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { plate, tint, type Surf } from '../bag';
import { arch, bend, block2, inward, mould, noise3, patch, roll, type V } from '../citadel/kit';
import { DAY_PANEL } from '../daylight/panel';
import { CROWNS, SQUARE } from './plan';
import { ROOMS, crownOf, type RoomId } from '../plan';
import { F, type Kit, type P3 } from '../rooms/kit';
import type { Hole, Side } from '../rooms/shell';
import { D, G, LAMP, type Dress } from './finish';
import { curveWith, type Lodge, type Roof } from './kit';

/**
 * What is overhead in the Restored refuge: no room has a flat lid. Barrel vaults on brick or timber arches over the streets, groins over the kitchens,
 * coffers over the plotting table, a white hall over the machines, coves over the sick, bare rock over the garden and an oval dome over the square.
 * Every roof also tells how high it is at a point (`at`), so whatever hangs from it hangs from it.
 */
type Axis = 'x' | 'z';
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

// ---- arches ----------------------------------------------------------------------------------------------------------------------------
/** A band swept along an arch: `w` wide, `d` deep into the room, uv running round it (`radial`: across it first, so bricks lie as voussoirs). */
function band(k: Kit, pts: readonly V[], out: (i: number) => V, side: V, w: number, d: number, s: Surf, radial: boolean, e = 0.018): void {
  const shape: P2[] = [[-w / 2, -0.03], [-w / 2, d - e], [-w / 2 + e, d], [w / 2 - e, d], [w / 2, d - e], [w / 2, -0.03]], pos: number[] = [], uv: number[] = [], nor: number[] = []; let len = 0; const L = pts.map((p, i) => (i ? (len += Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1], p[2] - pts[i - 1]![2])) : 0));
  const at = (i: number, [a, b]: P2): V => { const p = pts[i]!, o = out(i); return [p[0] + side[0] * a + o[0] * b, p[1] + side[1] * a + o[1] * b, p[2] + side[2] * a + o[2] * b]; }; let v = 0;
  for (let j = 0; j + 1 < shape.length; j++) { const a = shape[j]!, b = shape[j + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as const; for (let i = 0; i + 1 < pts.length; i++) { const N = (q: number): V => { const o = out(q); return [side[0] * n[0] + o[0] * n[1], side[1] * n[0] + o[1] * n[1], side[2] * n[0] + o[2] * n[1]]; }; pos.push(...at(i, a), ...at(i + 1, a), ...at(i + 1, b), ...at(i, a), ...at(i + 1, b), ...at(i, b)); nor.push(...N(i), ...N(i + 1), ...N(i + 1), ...N(i), ...N(i + 1), ...N(i)); for (const [u, t] of [[L[i]!, v], [L[i + 1]!, v], [L[i + 1]!, v + l], [L[i]!, v], [L[i + 1]!, v + l], [L[i]!, v + l]] as const) uv.push(...(radial ? [t, u] : [u, t])); } v += l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
export interface Ribs { /** where along the axis (world), or how far apart */ readonly at: readonly number[] | number; readonly w: number; readonly d: number; readonly s: Surf; readonly brick?: boolean; /** block it springs from; none: it dies on the moulding */ readonly foot?: Surf; /** strips along its two edges */ readonly edge?: Surf; readonly rivets?: Surf }
export interface BarrelSpec {
  readonly axis: Axis; readonly spring: number; readonly crown: number; readonly skin: Surf; /** 2 an ellipse, more squarer */ readonly n?: number; readonly ribs?: Ribs; /** end walls over height `from` */ readonly ends: Surf | null; readonly from: number;
  /** boards or slats laid along the vault */ readonly purlins?: { readonly n: number; readonly s: Surf; readonly r: number }; /** moulding along the springing */ readonly cornice?: Surf; readonly along?: readonly [number, number];
}
interface Plan { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
const rise = (t: number, n: number): number => (1 - clamp(Math.abs(t)) ** n) ** (1 / n);
/** Barrel vault over a rectangle, springing `spring` over `y`. */
export function barrel(r: Plan, o: BarrelSpec, y: number = F): Roof {
  const x = o.axis === 'x', c = x ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, half = x ? (r.z1 - r.z0) / 2 : (r.x1 - r.x0) / 2, [e0, e1] = o.along ?? (x ? [r.x0, r.x1] : [r.z0, r.z1]), n = o.n ?? 2, P = (s: number, t: number, h: number): V => (x ? [s, y + h, c + t] : [c + t, y + h, s]);
  const line = arch(half, o.spring, o.crown, 36, false, n), inn = inward(line), len = line.reduce((l, p, i) => l + (i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0), along: V = x ? [1, 0, 0] : [0, 0, 1];
  return {
    ...(o.cornice ? { spring: o.spring, across: o.axis } : {}),
    at: (px, pz) => y + o.spring + (o.crown - o.spring) * rise(((x ? pz : px) - c) / half, n),
    build: (k) => {
      patch(k, line.length - 1, Math.max(1, Math.round((e1 - e0) / 6)), (u, v) => { const q = line[Math.round(u * (line.length - 1))]!; return P(e0 + (e1 - e0) * v, q[0], q[1]); }, o.skin, (u, v) => [e0 + (e1 - e0) * v, u * len]);
      if (o.ends) for (const e of o.along ? [] : [e0, e1]) lunette(k, line, o.from, (t, h) => P(e, t, h), o.ends, x ? 5.3 : 1.7);
      const R = o.ribs; if (R) {
        const list = typeof R.at === 'number' ? Array.from({ length: Math.max(1, Math.round((e1 - e0) / R.at) - 1) }, (_, i, a = Math.max(2, Math.round((e1 - e0) / (R.at as number)))) => e0 + ((e1 - e0) * (i + 1)) / a) : R.at;
        for (const s of list) { const pts = line.map(([t, h]) => P(s, t, h)), out = (i: number): V => { const [a, b] = inn[i]!; return x ? [0, b, a] : [a, b, 0]; }; band(k, pts, out, along, R.w, R.d, R.s, !!R.brick);
          if (R.edge) for (const q of [-1, 1]) band(k, pts.map((p) => [p[0] + along[0] * q * (R.w / 2 + 0.02), p[1], p[2] + along[2] * q * (R.w / 2 + 0.02)] as const), out, along, 0.045, R.d + 0.03, R.edge, false, 0.008);
          if (R.rivets) for (let i = 1; i < line.length - 1; i++) for (const q of [-1, 1]) { const p = pts[i]!, o2 = out(i), a = x ? -Math.atan2(o2[1], o2[2]) : 0, b = x ? 0 : -Math.atan2(o2[0], o2[1]); k.many('roofRivet', (g) => g.add(new THREE.SphereGeometry(0.019, 7, 4, 0, 6.2832, 0, 1.5708), tint(R.rivets!, 1.3)), p[0] + o2[0] * R.d + along[0] * q * R.w * 0.32, p[1] + o2[1] * R.d, p[2] + o2[2] * R.d + along[2] * q * R.w * 0.32, 0, [1, 1, 1], x ? Math.PI / 2 + a : 0, b); }
          if (R.foot) for (const q of [-1, 1]) { const [px, , pz] = P(s, q * half, 0), ry = x ? (q < 0 ? 0 : Math.PI) : q < 0 ? Math.PI / 2 : -Math.PI / 2; k.at(px, y, pz, ry, () => springer(k, o.spring, R.w + 0.07, R.d + 0.045, R.foot!)); } }
      }
      if (o.purlins) for (let i = 1; i <= o.purlins.n; i++) { const q = arch(half, o.spring, o.crown, o.purlins.n + 1, false, n)[i]!; k.rod(P(e0, q[0] * 0.995, q[1] - 0.004), P(e1, q[0] * 0.995, q[1] - 0.004), o.purlins.r, o.purlins.s, 6); }
      if (o.cornice) for (const q of [-1, 1]) cornice(k, P(e0, q * half, o.spring), P(e1, q * half, o.spring), x ? [0, 0, -q] : [-q, 0, 0], o.cornice);
    },
  };
}
/** What is left of an end wall between height `from` and the arch over it. */
function lunette(k: Kit, line: readonly P2[], from: number, put: (t: number, h: number) => V, s: Surf, off: number): void {
  const top = line.filter((p) => p[1] > from + 1e-3); if (top.length < 2) return; const cross = (a: P2, b: P2): number => a[0] + ((b[0] - a[0]) * (from - a[1])) / (b[1] - a[1]), i0 = line.indexOf(top[0]!), i1 = line.indexOf(top[top.length - 1]!), a = i0 ? cross(line[i0 - 1]!, line[i0]!) : line[0]![0], b = i1 + 1 < line.length ? cross(line[i1]!, line[i1 + 1]!) : line[line.length - 1]![0];
  const pts: P2[] = [[a, from], ...top, [b, from]]; patch(k, pts.length - 1, 1, (u, v) => { const q = pts[Math.round(u * (pts.length - 1))]!; return put(q[0], from + (q[1] - from) * v); }, s, (u, v) => { const q = pts[Math.round(u * (pts.length - 1))]!; return [q[0] + off, from + (q[1] - from) * v]; });
}
/** Dressed block a rib springs from, in a wall's frame. */
function springer(k: Kit, y: number, w: number, d: number, s: Surf): void { k.add(plate([[-0.02, y - 0.2], [0.035, y - 0.2], [0.06, y - 0.15], [d * 0.7, y - 0.05], [d, y - 0.03], [d, y + 0.13], [d - 0.012, y + 0.142], [-0.02, y + 0.142]], w, 0.01).translate(0, 0, -w / 2).rotateY(-Math.PI / 2), s); }
/** Run of moulding under a vault from a to b; `out` points into the room. */
export function cornice(k: Kit, a: V, b: V, out: V, s: Surf): void { mould(k, [a, b], () => out, () => [0, 1, 0], [[-0.1, -0.02], [-0.1, 0.012], [-0.07, 0.022], [-0.045, 0.032], [-0.02, 0.058], [0, 0.07], [0.028, 0.074], [0.036, 0.066], [0.036, -0.02]], s); }

// ---- groins ----------------------------------------------------------------------------------------------------------------------------
/** One row (or grid) of cross vaults: `nx` by `nz` bays, ribs on the diagonals and between bays, a boss where they meet. */
export function groin(r: Plan, o: { nx: number; nz: number; spring: number; crown: number; skin: Surf; rib: Surf; ribW?: number; ribD?: number; brick?: boolean; wall: Surf; from: number; boss?: Surf; foot?: Surf }): Roof {
  const w = (r.x1 - r.x0) / o.nx, d = (r.z1 - r.z0) / o.nz, H = o.crown - o.spring, W = o.ribW ?? 0.22, B = o.ribD ?? 0.09, n = 2.15, h = (t: number): number => o.spring + H * rise(t, n);
  return {
    at: (x, z) => { const u = (((x - r.x0) / w) % 1) * 2 - 1, v = (((z - r.z0) / d) % 1) * 2 - 1; return F + Math.max(h(u), h(v)); },
    build: (k) => {
      for (let i = 0; i < o.nx; i++) for (let j = 0; j < o.nz; j++) {
        const cx = r.x0 + (i + 0.5) * w, cz = r.z0 + (j + 0.5) * d, N = 28;
        for (const s of [-1, 1]) { // the web's own barrel runs out from the middle: only its own coordinate bends it
          patch(k, N, 1, (a, v) => { const u = Math.sin((a - 0.5) * Math.PI), t = Math.abs(u) + (1 - Math.abs(u)) * v; return [cx + (u * w) / 2, F + h(u), cz + (s * t * d) / 2]; }, o.skin, (a, v) => { const u = Math.sin((a - 0.5) * Math.PI); return [a * (w + H) + i * 1.7, s * (Math.abs(u) + (1 - Math.abs(u)) * v) * d * 0.5]; });
          patch(k, N, 1, (a, v) => { const u = Math.sin((a - 0.5) * Math.PI), t = Math.abs(u) + (1 - Math.abs(u)) * v; return [cx + (s * t * w) / 2, F + h(u), cz + (u * d) / 2]; }, o.skin, (a, v) => { const u = Math.sin((a - 0.5) * Math.PI); return [a * (d + H) + 3.1 + j, s * (Math.abs(u) + (1 - Math.abs(u)) * v) * w * 0.5]; });
        }
        for (const s of [-1, 1]) { const L = Math.hypot(w, d), side: V = [-(s * d) / L, 0, w / L], line = Array.from({ length: 33 }, (_, q): P2 => { const u = Math.sin((q / 32 - 0.5) * Math.PI); return [(u * L) / 2, h(u)]; }), inn = inward(line); band(k, line.map(([t, y]) => [cx + (t * w) / L, F + y, cz + (s * t * d) / L] as const), (q) => { const [a, b] = inn[q]!; return [(a * w) / L, b, (s * a * d) / L]; }, side, W, B, o.rib, !!o.brick); }
        if (o.boss) k.turn([[0, -B - 0.09], [0.05, -B - 0.085], [0.1, -B - 0.05], [0.17, -B - 0.045], [0.2, -B - 0.02], [0.2, 0.02]], o.boss, cx, F + o.crown, cz, 28);
      }
      const N = arch(w / 2, o.spring, o.crown, 30, false, n), M = arch(d / 2, o.spring, o.crown, 30, false, n), run = (line: readonly P2[], put: (t: number, y: number) => V, out: V, ww: number, dd: number): void => { const inn = inward(line); band(k, line.map(([t, y]) => put(t, y)), (q) => { const [a, b] = inn[q]!, p = put(1, 0), z = put(0, 0); return [a * (p[0] - z[0]), b, a * (p[2] - z[2])]; }, out, ww, dd, o.rib, !!o.brick); };
      for (let i = 0; i < o.nx; i++) for (const z of [r.z0, r.z1]) { const cx = r.x0 + (i + 0.5) * w; lunette(k, N, o.from, (t, y) => [cx + t, F + y, z], o.wall, cx); run(N, (t, y) => [cx + t, F + y, z + (z === r.z0 ? 0.05 : -0.05)], [0, 0, 1], 0.12, 0.06); }
      for (let j = 0; j < o.nz; j++) for (const x of [r.x0, r.x1]) { const cz = r.z0 + (j + 0.5) * d; lunette(k, M, o.from, (t, y) => [x, F + y, cz + t], o.wall, cz); run(M, (t, y) => [x + (x === r.x0 ? 0.05 : -0.05), F + y, cz + t], [1, 0, 0], 0.12, 0.06); }
      for (let i = 1; i < o.nx; i++) for (let j = 0; j < o.nz; j++) run(M, (t, y) => [r.x0 + i * w, F + y, r.z0 + (j + 0.5) * d + t], [1, 0, 0], W + 0.12, B + 0.05);
      if (o.foot) for (let i = 0; i <= o.nx; i++) for (const [z, ry] of [[r.z0, 0], [r.z1, Math.PI]] as const) if (i > 0 && i < o.nx) k.at(r.x0 + i * w, F, z, ry, () => corbel(k, o.spring, W + 0.26, 0.24, o.foot!));
    },
  };
}
/** Carved bracket under a pair of vaults, in a wall's frame. */
export function corbel(k: Kit, y: number, w: number, d: number, s: Surf): void { k.add(plate([[-0.02, y - 0.44], [0.03, y - 0.44], [0.045, y - 0.4], [0.05, y - 0.32], [0.09, y - 0.22], [d * 0.72, y - 0.12], [d - 0.02, y - 0.1], [d - 0.02, y - 0.07], [d + 0.02, y - 0.055], [d + 0.02, y + 0.03], [-0.02, y + 0.03]], w, 0.012).translate(0, 0, -w / 2).rotateY(-Math.PI / 2), s); }

// ---- coffers and coves --------------------------------------------------------------------------------------------------------------------
/** Timber ceiling in deep coffers inside a curved cornice: beams on `xs` and `zs`, a turned boss on each panel. */
export function coffers(r: Plan, o: { spring: number; lid: number; deep: number; cove: number; xs: readonly number[]; zs: readonly number[]; beam: Surf; panel: Surf; cove2: Surf; stud: Surf }): Roof {
  const h = (d: number): number => (d >= o.cove ? o.lid : o.spring + (o.lid - o.spring) * Math.sqrt(1 - (1 - d / o.cove) ** 2));
  return {
    at: (x, z) => F + Math.min(h(Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z)), o.lid),
    build: (k) => {
      cove(k, r, o.spring, o.lid, o.cove, o.cove2); const a = r.x0 + o.cove, b = r.x1 - o.cove, c = r.z0 + o.cove, d = r.z1 - o.cove, y = F + o.lid, bot = y - o.deep;
      const X = [a, ...o.xs, b], Z = [c, ...o.zs, d]; k.face([a, y, c], [b, y, c], [b, y, d], [a, y, d], o.panel, a, c);
      for (const [q, x] of X.entries()) { const w = q % (X.length - 1) ? 0.13 : 0.1; k.box(x - w, bot, c - 0.06, x + w, y + 0.02, d + 0.06, o.beam, 0.014); k.box(x - w + 0.05, bot - 0.03, c - 0.05, x + w - 0.05, bot + 0.01, d + 0.05, tint(o.beam, 1.2), 0.012); }
      for (const [q, z] of Z.entries()) { const w = q % (Z.length - 1) ? 0.12 : 0.1; k.box(a - 0.06, bot + 0.012, z - w, b + 0.06, y + 0.02, z + w, o.beam, 0.014); }
      for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Z.length; j++) { const x0 = X[i]! + 0.14, x1 = X[i + 1]! - 0.14, z0 = Z[j]! + 0.13, z1 = Z[j + 1]! - 0.13; // an ovolo round each panel, a raised field, a brass star
        const ring: V[] = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]; for (let q = 0; q < 4; q++) { const p = ring[q]!, e = ring[(q + 1) % 4]!, L = Math.hypot(e[0] - p[0], e[2] - p[2]), t: V = [(e[0] - p[0]) / L, 0, (e[2] - p[2]) / L]; mould(k, [p, e], () => [0, -1, 0], () => [-t[2], 0, t[0]], [[0, 0.14], [0.035, 0.13], [0.07, 0.085], [0.09, 0.04], [0.13, 0.03], [0.14, 0]], tint(o.beam, 1.1)); }
        k.box(x0 + 0.32, y - 0.03, z0 + 0.32, x1 - 0.32, y + 0.01, z1 - 0.32, tint(o.panel, 1.35), 0.02); const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; k.many('cofferLamp', (g) => { g.add(new THREE.LatheGeometry([[0, -0.03], [0.1, -0.03], [0.15, -0.045], [0.17, -0.03], [0.17, 0.02]].map(([a, b]) => new THREE.Vector2(Math.max(1e-4, a!), b!)), 24), o.stud); g.add(new THREE.SphereGeometry(0.095, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, -0.03, 0), { c: [1, 0.74, 0.44], r: 0.3, m: 0, e: 2.1, p: 68 }); }, mx, y - 0.03, mz); k.glows.push({ a: [mx, y - 0.42, mz], color: LAMP, power: 5.5, reach: 3.6 }); }
    },
  };
}
/** Quarter-round between four walls and a lid, mitred in the corners. */
function cove(k: Kit, r: Plan, spring: number, lid: number, R: number, s: Surf): void {
  const side = (a: V, b: V, inn: V, along: V): void => patch(k, 1, 12, (u, v) => { const q = (v * Math.PI) / 2, out = R * (1 - Math.cos(q)), y = spring + (lid - spring) * Math.sin(q), p: V = [a[0] + (b[0] - a[0]) * u, 0, a[2] + (b[2] - a[2]) * u], m = (u ? -1 : 1) * out; return [p[0] + inn[0] * out + along[0] * m, F + y, p[2] + inn[2] * out + along[2] * m]; }, s, (u, v) => [u * Math.hypot(b[0] - a[0], b[2] - a[2]), v * (R + lid - spring) * 0.8]);
  side([r.x0, 0, r.z0], [r.x1, 0, r.z0], [0, 0, 1], [1, 0, 0]); side([r.x1, 0, r.z1], [r.x0, 0, r.z1], [0, 0, -1], [-1, 0, 0]); side([r.x0, 0, r.z1], [r.x0, 0, r.z0], [1, 0, 0], [0, 0, -1]); side([r.x1, 0, r.z0], [r.x1, 0, r.z1], [-1, 0, 0], [0, 0, 1]);
}
/** Plaster ceiling that comes down to the walls in one soft curve, rounded in plan too, with a round light in it that is the day. */
export function cloister(r: Plan, o: { spring: number; crown: number; skin: Surf; trim: Surf; eye?: readonly [number, number, number]; ribs?: number }): Roof {
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, a = (r.x1 - r.x0) / 2, b = (r.z1 - r.z0) / 2, m = 5, S2 = (c: number): number => Math.sign(c) * Math.abs(c) ** (2 / m), ring = (t: number): P2 => [cx + a * S2(Math.cos(t)), cz + b * S2(Math.sin(t))], n = 2.5, up = (q: number): number => o.spring + (o.crown - o.spring) * rise(q, n);
  return {
    at: (x, z) => F + up((Math.abs((x - cx) / a) ** m + Math.abs((z - cz) / b) ** m) ** (1 / m)),
    build: (k) => {
      const T = 72, L = 14; patch(k, T, L, (u, v) => { const [x, z] = ring(u * 2 * Math.PI), q = Math.cos((v * Math.PI) / 2); return [cx + (x - cx) * q, F + up(q), cz + (z - cz) * q]; }, o.skin, (u, v) => { const [x, z] = ring(u * 2 * Math.PI), q = Math.cos((v * Math.PI) / 2); return [(x - cx) * q + 9, (z - cz) * q + 4]; });
      patch(k, T, 1, (u, v) => { const t = u * 2 * Math.PI, [x, z] = ring(t), e = Math.max(Math.abs((x - cx) / a), Math.abs((z - cz) / b)); return v ? [x, F + o.spring, z] : [cx + (x - cx) / e, F + o.spring + 0.001, cz + (z - cz) / e]; }, o.skin); // the little shelves left in the corners
      const c = Array.from({ length: T + 1 }, (_, i): V => { const [x, z] = ring((i / T) * 2 * Math.PI); return [x, F + o.spring, z]; }), inn = (i: number): V => { const p = c[(i + 1) % T]!, q = c[(i - 1 + T) % T]!, l = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1; return [-(p[2] - q[2]) / l, 0, (p[0] - q[0]) / l]; }; mould(k, c, inn, () => [0, 1, 0], [[-0.09, -0.03], [-0.09, 0.01], [-0.05, 0.02], [-0.03, 0.05], [0, 0.062], [0.03, 0.062], [0.034, -0.03]], o.trim);
      if (o.eye) eyeOf(k, o.eye[0], F + up(((Math.abs((o.eye[0] - cx) / a)) ** m + Math.abs((o.eye[1] - cz) / b) ** m) ** (1 / m)) - 0.1, o.eye[1], o.eye[2], o.trim);
    },
  };
}
/** Round (or, with `sx`, oval) ceiling light that is the day: opal glass in a turned ring, bars across it. */
export function eyeOf(k: Kit, x: number, y: number, z: number, R: number, trim: Surf, gain = 2.2, sx = 1): void {
  const g = new THREE.CircleGeometry(R, 56).rotateX(Math.PI / 2), p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = 56, at = (i: number, q = 1, h = 0): V => { const a = (i / n) * 2 * Math.PI; return [x + R * sx * q * Math.cos(a), y + h, z + R * q * Math.sin(a)]; }; for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i), p.getZ(i)); p.setX(i, p.getX(i) * sx); } k.add(g, { c: [R, R, gain], r: 0.3, m: 0, p: DAY_PANEL }, x, y, z, 0, 0, 0, 'keep');
  const c = Array.from({ length: n + 1 }, (_, i) => at(i)), inn = (i: number): V => { const a = ((i % n) / n) * 2 * Math.PI, l = Math.hypot(Math.cos(a), sx * Math.sin(a)); return [-Math.cos(a) / l, 0, (-sx * Math.sin(a)) / l]; }; mould(k, c, () => [0, -1, 0], inn, [[-0.16, -0.18], [-0.16, -0.02], [-0.12, 0.012], [-0.07, 0.03], [-0.045, 0.045], [-0.01, 0.045], [0.02, 0.02], [0.02, -0.02]], trim);
  for (let i = 0; i < n; i++) k.rod(at(i, 0.42, -0.006), at(i + 1, 0.42, -0.006), 0.011, G.brass, 5); for (let i = 0; i < 8; i++) k.rod(at(i * 7, 0.42, -0.006), at(i * 7, 1, -0.006), 0.008, G.brass, 6);
}

// ---- rock ------------------------------------------------------------------------------------------------------------------------------------
/** The rock itself, cut to a vault and left: swells, ledges and the marks of the pick. */
export function hewn(r: Plan, o: { spring: number; crown: number; deep: number; skin: Surf; wall: Surf; from: number }): Roof {
  const c = (r.z0 + r.z1) / 2, half = (r.z1 - r.z0) / 2, H = o.crown - o.spring - o.deep * 0.4, lump = (x: number, y: number, z: number): number => 0.9 * (noise3(x * 0.55, y * 0.55, z * 0.55) - 0.5) + 0.5 * (noise3(x * 1.6 + 9, y * 1.6, z * 1.6) - 0.5) + 0.2 * (noise3(x * 4.1, y * 4.1 + 5, z * 4.1) - 0.5), line = arch(half, o.spring, o.spring + H, 60, false, 2.2);
  return {
    at: (_x, z) => F + o.spring + H * rise((z - c) / half, 2.2) - 0.02,
    build: (k) => {
      const inn = inward(line), nx = Math.round((r.x1 - r.x0) / 0.34), hold = (u: number, i: number): number => Math.min(1, i / 5, (60 - i) / 5) * Math.min(1, u * 14, (1 - u) * 14);
      patch(k, nx, 60, (u, v) => { const i = Math.round(v * 60), [t, h] = line[i]!, [a, b] = inn[i]!, x = r.x0 + (r.x1 - r.x0) * u, q = o.deep * (lump(x, h, c + t) + 0.15) * hold(u, i); return [x, F + h + b * q, c + t + a * q]; }, o.skin, (u, v) => [r.x0 + (r.x1 - r.x0) * u, v * (half * 2 + H)]);
      for (const x of [r.x0, r.x1]) lunette(k, line, o.from, (t, h) => [x, F + h, c + t], o.wall, x);
    },
  };
}

// ---- the square ------------------------------------------------------------------------------------------------------------------------------
/** Oval dome on pendentives between two brick arches, an eye of daylight at its top. `spring`, `crown`: the street's own vault. */
export function dome(k: Kit, z0: number, z1: number, spring: number, crown: number, from: number): void {
  const { x0, x1, top } = SQUARE, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, a = (x1 - x0) / 2, b = (z1 - z0) / 2, ringY = crown + 0.16, T = 96, th = (u: number): number => (u - 0.125) * 2 * Math.PI, E = (t: number, q = 1): P2 => [cx + a * 0.985 * q * Math.cos(t), cz + b * 0.985 * q * Math.sin(t)];
  /** Point of the rectangle on the way out through the oval at angle t, and how high the wall's (or the street's) arch is there. */
  const rim = (t: number): V => { const c = Math.cos(t), s = Math.sin(t), q = 1 / Math.max(Math.abs(c), Math.abs(s)), u = c * q, v = s * q; return [cx + a * u, Math.abs(u) > 0.9999 ? spring + (crown - spring) * rise(v, 2) : spring + (ringY - 0.03 - spring) * rise(u, 2.4), cz + b * v]; };
  const sail = Array.from({ length: T + 1 }, (_, i) => rim(th(i / T))); patch(k, T, 8, (u, v) => { const i = Math.round(u * T), p = sail[i]!, e = E(th(u)), q = v * v * (3 - 2 * v) * 0.35 + v * 0.65, l = Math.sin((v * Math.PI) / 2); return [p[0] + (e[0] - p[0]) * q, F + p[1] + (ringY - p[1]) * (0.45 * v + 0.55 * l), p[2] + (e[1] - p[2]) * q]; }, D.ochrePale, (u, v) => [u * 22, v * 1.6]);
  for (const z of [z0, z1]) { const line = Array.from({ length: 49 }, (_, i): P2 => { const u = Math.sin((i / 48 - 0.5) * Math.PI); return [a * u, spring + (ringY - 0.03 - spring) * rise(u, 2.4)]; }); lunette(k, line, from, (t, h) => [cx + t, F + h, z], D.ochre, 0.7); const inn = inward(line), s = z === z0 ? 1 : -1; band(k, line.map(([t, h]) => [cx + t, F + h, z + s * 0.045] as const), (i) => [inn[i]![0], inn[i]![1], 0], [0, 0, 1], 0.11, 0.07, G.oakS, false); }
  // the dome: eight oak ribs on a painted evening that is lightest round the eye
  const H = top - ringY, R = 1.02, q1 = R / (b * 0.985), up = (q: number): number => ringY + 0.1 + (H - 0.1) * rise(q, 2.1); patch(k, T, 16, (u, v) => { const q = q1 * 0.9 + (1 - q1 * 0.9) * Math.cos((v * Math.PI) / 2), e = E(th(u), q); return [e[0], F + up(q), e[1]]; }, D.ochrePale, (u, v) => [u * 22 + 5, v * 3]);
  const oval = Array.from({ length: T + 1 }, (_, i): V => { const e = E(th(i / T), 0.995); return [e[0], F + ringY + 0.03, e[1]]; }), inn = (i: number): V => { const p = oval[(i + 1) % T]!, q = oval[(i - 1 + T) % T]!, l = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1; return [-(p[2] - q[2]) / l, 0, (p[0] - q[0]) / l]; }; mould(k, oval, inn, () => [0, 1, 0], [[-0.13, -0.05], [-0.13, 0.03], [-0.1, 0.045], [-0.06, 0.05], [-0.03, 0.1], [0.0, 0.125], [0.045, 0.13], [0.055, 0.11], [0.06, 0.05], [0.12, 0.04], [0.12, -0.05]], G.oakS); mould(k, oval.map(([x, y, z]) => [x, y + 0.17, z] as const), inn, () => [0, 1, 0], roll(0.018, 5), G.brass);
  for (let i = 0; i < 12; i++) { const t = (i * Math.PI) / 6 + Math.PI / 12, line = Array.from({ length: 15 }, (_, j): V => { const q = q1 * 1.02 + (1 - q1 * 1.02) * Math.cos((j / 14) * (Math.PI / 2)), e = E(t, q); return [e[0], F + up(q), e[1]]; }), L = Math.hypot(a * Math.cos(t), b * Math.sin(t)), dir: V = [(a * Math.cos(t)) / L, 0, (b * Math.sin(t)) / L]; mould(k, line, () => [-dir[0] * 0.5, -0.86, -dir[2] * 0.5], () => [-dir[2], 0, dir[0]], block2(0.075, 0.05, 0.014), G.oakS); }
  eyeOf(k, cx, F + up(q1 * 0.9) - 0.04, cz, b * 0.985 * q1 * 0.92, G.oakS, 1.35, a / b);
}
export const domeAt = (x: number, z: number, z0: number, z1: number, crown: number): number => { const { x0, x1, top } = SQUARE, q = Math.hypot((x - (x0 + x1) / 2) / ((x1 - x0) / 2), (z - (z0 + z1) / 2) / ((z1 - z0) / 2)); return F + (q < 1 ? crown + 0.26 + (top - crown - 0.26) * rise(q, 2.1) : crown); };

// ---- which roof is where ------------------------------------------------------------------------------------------------------------------------
const H = (id: RoomId): number => ROOMS[id].h, C = (id: RoomId): number => CROWNS[id] ?? ROOMS[id].h;
const brickRibs = (at: readonly number[] | number, w = 0.4, d = 0.15): Ribs => ({ at, w, d, s: D.brick, brick: true, foot: D.limestone });
const steel: Ribs = { at: 3.28, w: 0.26, d: 0.14, s: D.tealPlain, edge: D.tealDark, rivets: D.tealPlain, foot: D.tealDark };
const S0 = ROOMS.spine, street = barrel(S0, { axis: 'x', spring: 3.1, crown: C('spine'), skin: D.ochrePale, ends: D.ochre, from: H('spine'), ribs: brickRibs([26.4, 31.2]), cornice: G.oakS });
/** Main Street: a barrel on brick arches either side of the square, and the dome between. */
const mainStreet: Roof = {
  spring: 3.1, across: 'x',
  at: (x, z) => (x > SQUARE.x0 && x < SQUARE.x1 ? domeAt(x, z, S0.z0, S0.z1, C('spine')) : street.at(x, z)),
  build: (k) => {
    for (const [a, b, ribs] of [[S0.x0, SQUARE.x0, [26.4, 31.2, SQUARE.x0 - 0.2]], [SQUARE.x1, S0.x1, [SQUARE.x1 + 0.2, 50.2, 54.95, 59.7]]] as const) barrel(S0, { axis: 'x', along: [a, b], spring: 3.1, crown: C('spine'), skin: D.ochrePale, ends: null, from: H('spine'), ribs: brickRibs(ribs), cornice: G.oakS }).build(k);
    const line = arch((S0.z1 - S0.z0) / 2, 3.1, C('spine'), 36, false); for (const x of [S0.x0, S0.x1]) lunette(k, line, H('spine'), (t, h) => [x, F + h, (S0.z0 + S0.z1) / 2 + t], D.ochre, 2);
    dome(k, S0.z0, S0.z1, 3.1, C('spine'), H('spine'));
  },
};
const lane = (id: 'laneC' | 'laneD', skin: Surf, wall: Surf): Roof => barrel(ROOMS[id], { axis: 'x', spring: 2.52, crown: C(id), skin, ends: wall, from: H(id), ribs: { at: 2.42, w: 0.16, d: 0.085, s: D.honeyS, foot: D.honeyS }, cornice: D.honeyS });
const hall = (id: RoomId, axis: Axis, spring: number, o: Partial<BarrelSpec> = {}): Roof => barrel(ROOMS[id], { axis, spring, crown: C(id), skin: D.hall, ends: D.hall, from: H(id), ribs: steel, cornice: D.tealDark, ...o });
const bunks = (id: 'dormA' | 'dormB' | 'family' | 'gym', pitch: number, spring = 2.78): Roof => barrel(ROOMS[id], { axis: 'x', spring, crown: C(id), skin: D.oatPale, ends: D.oat, from: H(id), n: 2.1, ribs: { at: pitch, w: 0.2, d: 0.13, s: D.honeyS, foot: D.honeyS }, purlins: { n: 7, s: D.honeyS, r: 0.026 }, cornice: D.honeyS });
export const ROOFS: Partial<Record<RoomId, Roof>> = {
  spine: mainStreet,
  cross: barrel(ROOMS.cross, { axis: 'z', spring: 2.8, crown: C('cross'), skin: D.ochrePale, ends: D.ochre, from: H('cross'), ribs: brickRibs([2.3, 7.0, 11.4, 16.9, 22.0, 26.0, 32.4, 36.9], 0.32, 0.11), cornice: G.oakS }),
  laneC: lane('laneC', D.oatPale, D.oat), laneD: lane('laneD', D.oatPale, D.roseLime),
  canteen: groin(ROOMS.canteen, { nx: 3, nz: 1, spring: 2.92, crown: C('canteen'), skin: D.butterPale, rib: D.brick, brick: true, wall: D.butter, from: H('canteen'), boss: D.copperDull, foot: D.limestone }),
  kitchen: groin(ROOMS.kitchen, { nx: 1, nz: 1, spring: 2.72, crown: C('kitchen'), skin: D.butterPale, rib: D.brick, brick: true, wall: D.butter, from: H('kitchen'), boss: D.copperDull }),
  pantry: groin(ROOMS.pantry, { nx: 1, nz: 1, spring: 2.72, crown: C('pantry'), skin: D.butterPale, rib: D.brick, brick: true, wall: D.butter, from: H('pantry'), boss: D.copperDull }),
  command: coffers(ROOMS.command, { spring: 4.35, lid: C('command'), deep: 0.46, cove: 1.05, xs: [25.6, 28.4, 31.2, 34.0], zs: [30.4, 33.2, 36.0], beam: D.walnutS, panel: D.walnut, cove2: D.bottle, stud: G.brass }),
  radio: barrel(ROOMS.radio, { axis: 'x', spring: 2.88, crown: C('radio'), skin: { ...D.walnut, c: [0.11, 0.055, 0.028] }, ends: G.composite, from: H('radio'), n: 2.2, ribs: { at: 1.4, w: 0.12, d: 0.12, s: D.walnutS } }),
  dormA: bunks('dormA', 3.3), dormB: bunks('dormB', 3.3), family: bunks('family', 2.7), gym: bunks('gym', 2.5, 2.7),
  quiet: barrel(ROOMS.quiet, { axis: 'z', spring: 2.35, crown: H('quiet'), skin: D.oatPale, ends: null, from: H('quiet'), ribs: { at: 2.46, w: 0.22, d: 0.15, s: D.honeyS, foot: D.honeyS }, cornice: D.honeyS }),
  infirmary: cloister(ROOMS.infirmary, { spring: 2.72, crown: C('infirmary'), skin: D.paleLid, trim: D.cedarS, eye: [46.7, 14.1, 1.05] }),
  wash: cloister(ROOMS.wash, { spring: 2.55, crown: C('wash'), skin: D.paleLid, trim: D.cedarS, eye: [54.9, 14.1, 0.7] }),
  laundry: cloister(ROOMS.laundry, { spring: 2.55, crown: C('laundry'), skin: D.paleLid, trim: D.cedarS, eye: [60.9, 14.1, 0.75] }),
  generator: hall('generator', 'x', 3.0), plant: hall('plant', 'z', 2.75, { ribs: { ...steel, at: 2.35, w: 0.2, d: 0.11 } }), tanks: hall('tanks', 'x', 3.85, { ribs: { ...steel, at: 2.6 } }),
  workshop: hall('workshop', 'x', 2.78, { skin: D.hallLime, ends: D.hallLime, ribs: { ...steel, at: 2.75, w: 0.2, d: 0.12 } }),
  farm: hewn(ROOMS.farm, { spring: 2.3, crown: C('farm'), deep: 0.62, skin: D.rock, wall: D.rock, from: H('farm') }),
};

// ---- corners and doorways ---------------------------------------------------------------------------------------------------------------------------
const OUT: Readonly<Record<Side, 1 | -1>> = { n: 1, s: -1, w: -1, e: 1 };
/** How far the corners of a room are rounded (m). */
const SOFT: Partial<Record<RoomId, number>> = { spine: 0.42, cross: 0.3, command: 0.5, canteen: 0.36, kitchen: 0.3, pantry: 0.24, infirmary: 0.6, wash: 0.42, laundry: 0.42, generator: 0.4, plant: 0.3, tanks: 0.36, workshop: 0.3, dormA: 0.2, dormB: 0.2, family: 0.36, quiet: 0.42, gym: 0.4 };
export interface Corner { readonly r: Plan; readonly y: number; readonly R: number; /** up to here: it ends behind the vault */ readonly top: number; readonly dado?: readonly [number, Surf]; readonly wall: Surf; readonly trim: Surf; /** moulding at the springing */ readonly spring?: number; /** is the wall clear of doorways near this end of it? */ readonly free: (s: Side, at: number) => boolean }
/** Rounds the corners of a room between its walls, lower wall, skirting and rail with it. A corner with a doorway in it stays as it is. */
export function roundCorners(k: Kit, o: Corner): void {
  const { r, R } = o, dado = o.dado?.[0] ?? 0, q = Math.PI / 2;
  for (const [x, z, a, sx, sz] of [[r.x0, r.z0, 2 * q, 'w', 'n'], [r.x1, r.z0, 3 * q, 'e', 'n'], [r.x1, r.z1, 0, 'e', 's'], [r.x0, r.z1, q, 'w', 's']] as const) {
    if (!o.free(sx, z) || !o.free(sz, x)) continue; const cx = x + (sx === 'w' ? R : -R), cz = z + (sz === 'n' ? R : -R);
    k.at(0, o.y, 0, 0, () => {
      if (dado) bend(k, cx, cz, R, a, a + q, 0, dado, o.dado![1]); bend(k, cx, cz, R, a, a + q, dado, o.top, o.wall);
      const pts = Array.from({ length: 9 }, (_, i): P3 => { const t = a + (q * i) / 8; return [cx + R * Math.cos(t), 0, cz + R * Math.sin(t)]; }), strip = (y0: number, y1: number, deep: number): void => mould(k, pts, (i) => { const t = a + (q * i) / 8; return [-Math.cos(t), 0, -Math.sin(t)]; }, () => [0, 1, 0], [[y0, -0.01], [y0, deep], [y1 - 0.004, deep], [y1, deep - 0.004], [y1, -0.01]], o.trim);
      strip(0, 0.15, 0.02); if (dado) strip(dado - 0.012, dado + 0.03, 0.036); if (o.spring) strip(o.spring - 0.06, o.spring + 0.036, 0.05);
    });
  }
}
function corners(k: Lodge, id: RoomId, d: Dress, holes: (s: Side) => readonly Hole[]): void { const R = SOFT[id]; if (R) roundCorners(k, { r: ROOMS[id], y: F, R, top: crownOf(id), ...(d.dado ? { dado: d.dado } : {}), wall: d.wall ?? G.plaster, trim: d.trim, ...(k.roof?.spring ? { spring: k.roof.spring } : {}), free: (s, at) => holes(s).every((h) => Math.abs(OUT[s] * h.u - at) > h.w / 2 + R + 0.1) }); }
/** Arched head, lining and moulded surround of a doorway cast square; the wall goes on over the arch without a seam. */
export function doorArch(k: Lodge, h: Hole, t: Surf, wall: Surf, off: number, o: { up?: number; W?: number } = {}): void {
  const w = h.w - 0.016, y = h.h - 0.006, up = o.up ?? Math.min(w / 2, w > 2 ? 0.8 : 0.46), n = 2.1, sp = y - up, W = o.W ?? 0.13, pts = arch(w / 2 - 0.001, sp, y - 0.001, 24, true, n), inn = inward(pts), top = pts.slice(1, -1), e = 0.012;
  k.at(h.u, 0, 0, 0, () => {
    const g = new THREE.ShapeGeometry(new THREE.Shape([[-w / 2 - e, sp], ...top, [w / 2 + e, sp], [w / 2 + e, h.h + e], [-w / 2 - e, h.h + e]].map(([a, b]) => new THREE.Vector2(a!, b!)))), uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + h.u + off); k.add(g, wall, 0, 0, 0.0012, 0, 0, 0, 'keep');
    patch(k, pts.length - 1, 1, (u, v) => { const q = pts[Math.round(u * (pts.length - 1))]!; return [q[0], q[1], 0.002 - (h.depth + 0.002) * v]; }, t, (u, v) => [u * (2 * sp + 2.6), v * h.depth]);
    mould(k, pts.map(([a, b], i): V => [a - inn[i]![0] * W * 0.5, b - inn[i]![1] * W * 0.5, 0]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], [[-W / 2, -0.01], [-W / 2, 0.026], [-W / 2 + 0.008, 0.034], [-W / 2 + 0.03, 0.036], [-W / 2 + 0.04, 0.026], [0.01, 0.026], [0.02, 0.038], [W / 2 - 0.02, 0.044], [W / 2, 0.03], [W / 2, -0.01]], t);
    for (const s of [-1, 1]) k.box(s * (w / 2 - 0.004), 0, -0.02, s * (w / 2 + W + 0.03), 0.3, 0.06, t, 0.01); k.box(-w / 2, 0, -h.depth, w / 2, 0.007, 0, t, 0.002); k.add(plate([[-0.055, y - 0.035], [0.055, y - 0.035], [0.082, y + 0.165], [-0.082, y + 0.165]], 0.064, 0.01), t);
  });
}
curveWith({ roof: (id) => ROOFS[id], corners, door: doorArch });
