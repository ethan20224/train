import * as THREE from 'three';
import { BATHS, HALCYON } from '../../../layoutMetro';
import type { BathsLightmap } from './bake';
import {
  BATHS_WALL_OPENINGS, BENCHES, GLASS_JOINTS, GLASS_S, LEVEL_STAFFS, SLOT_DEPTH, SLOTS, SOLIDS, STAIR_FOOT_S, VALVES, innerTreads, platformTreads,
} from './plan';
import { KIND, STEAM_BOX } from './shaders';

/** Geometry of the Baths in hall-local (s, y, t) coordinates. One merged mesh for all stone and bronze, one for the hall-side stair. */
type V = readonly [number, number, number];
type LmOf = (p: V) => readonly [number, number];
const NO_LM: LmOf = () => [0, 0];
const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

class Soup {
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly lm: number[] = []; private readonly kind: number[] = []; private readonly spin: number[] = [];

  private vert(p: V, n: V, lm: readonly [number, number], kind: number, param: number, spin: V): void {
    this.pos.push(...p); this.nor.push(...n); this.lm.push(...lm); this.kind.push(kind, param); this.spin.push(...spin);
  }

  /** Convex planar polygon facing n. */
  poly(pts: readonly V[], n: V, kind: number, lm: LmOf = NO_LM, param = 0): void {
    const a = v(...pts[0]!), b = v(...pts[1]!), c = v(...pts[2]!);
    const flip = b.sub(a).cross(c.sub(a)).dot(v(...n)) < 0;
    for (let i = 1; i + 1 < pts.length; i++) {
      const tri = flip ? [pts[0]!, pts[i + 1]!, pts[i]!] : [pts[0]!, pts[i]!, pts[i + 1]!];
      for (const p of tri) this.vert(p, n, lm(p), kind, param, [0, 0, 0]);
    }
  }

  box(s0: number, s1: number, y0: number, y1: number, t0: number, t1: number, kind: number, lm: LmOf = NO_LM, param = 0, skip = ''): void {
    const f = (id: string, pts: readonly V[], n: V): void => { if (!skip.includes(id)) this.poly(pts, n, kind, lm, param); };
    f('s-', [[s0, y0, t0], [s0, y0, t1], [s0, y1, t1], [s0, y1, t0]], [-1, 0, 0]);
    f('s+', [[s1, y0, t0], [s1, y0, t1], [s1, y1, t1], [s1, y1, t0]], [1, 0, 0]);
    f('y-', [[s0, y0, t0], [s1, y0, t0], [s1, y0, t1], [s0, y0, t1]], [0, -1, 0]);
    f('y+', [[s0, y1, t0], [s1, y1, t0], [s1, y1, t1], [s0, y1, t1]], [0, 1, 0]);
    f('t-', [[s0, y0, t0], [s1, y0, t0], [s1, y1, t0], [s0, y1, t0]], [0, 0, -1]);
    f('t+', [[s0, y0, t1], [s1, y0, t1], [s1, y1, t1], [s0, y1, t1]], [0, 0, 1]);
  }

  /** A three.js geometry already in local coordinates; every vertex takes one lightmap point. */
  geo(g: THREE.BufferGeometry, kind: number, lm: readonly [number, number], param = 0, spin: V = [0, 0, 0]): void {
    const q = g.index ? g.toNonIndexed() : g, p = q.getAttribute('position'), n = q.getAttribute('normal');
    for (let i = 0; i < p.count; i++) this.vert([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], lm, kind, param, spin);
  }

  rod(a: V, b: V, r: number, kind: number, lm: readonly [number, number], spin: V = [0, 0, 0], seg = 14): void {
    const A = v(...a), B = v(...b), d = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), d.clone().normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    this.geo(g, kind, lm, 0, spin);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aLm', new THREE.Float32BufferAttribute(this.lm, 2));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 2));
    g.setAttribute('aSpin', new THREE.Float32BufferAttribute(this.spin, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** `a` minus the holes, as rectangles [x0, x1, z0, z1]. */
function rectMinus(a: readonly [number, number, number, number], holes: ReadonlyArray<readonly [number, number, number, number]>): Array<[number, number, number, number]> {
  let out: Array<[number, number, number, number]> = [[...a]];
  for (const [hx0, hx1, hz0, hz1] of holes) {
    out = out.flatMap(([x0, x1, z0, z1]): Array<[number, number, number, number]> => {
      if (hx1 <= x0 || hx0 >= x1 || hz1 <= z0 || hz0 >= z1) return [[x0, x1, z0, z1]];
      const cx0 = Math.max(x0, hx0), cx1 = Math.min(x1, hx1), cz0 = Math.max(z0, hz0), cz1 = Math.min(z1, hz1);
      const parts: Array<[number, number, number, number]> = [[x0, cx0, z0, z1], [cx1, x1, z0, z1], [cx0, cx1, z0, cz0], [cx0, cx1, cz1, z1]];
      return parts.filter(([p, q, r, s]) => q - p > 1e-5 && s - r > 1e-5);
    });
  }
  return out;
}

/** Stair treads as slabs with a shadow gap under each nosing. axis: the climb goes toward +s or +t; [w0, w1] is the clear width. */
function treads(b: Soup, axis: 's' | 't', list: ReadonlyArray<{ a0: number; a1: number; y: number }>, w0: number, w1: number, yFoot: number, topA: number, topY: number, lm: LmOf): void {
  const P = (a: number, y: number, w: number): V => (axis === 's' ? [a, y, w] : [w, y, a]);
  const n: V = axis === 's' ? [-1, 0, 0] : [0, 0, -1];
  const lip = 0.05, under = 0.028;
  const step = (a: number, aEnd: number, yLo: number, y: number): void => {
    b.poly([P(a, y, w0), P(aEnd + under, y, w0), P(aEnd + under, y, w1), P(a, y, w1)], [0, 1, 0], KIND.floor, lm);
    b.poly([P(a, y - lip, w0), P(a, y, w0), P(a, y, w1), P(a, y - lip, w1)], n, KIND.plain, lm);
    b.poly([P(a, y - lip, w0), P(a + under, y - lip, w0), P(a + under, y - lip, w1), P(a, y - lip, w1)], [0, -1, 0], KIND.plain, lm);
    b.poly([P(a + under, yLo, w0), P(a + under, y - lip, w0), P(a + under, y - lip, w1), P(a + under, yLo, w1)], n, KIND.wall, lm);
  };
  let y = yFoot;
  for (const q of list) { step(q.a0, q.a1, y, q.y); y = q.y; }
  step(topA, topA + 0.001, y, topY);
}

export function buildStone(lm: BathsLightmap): THREE.BufferGeometry {
  const b = new Soup();
  const of = (key: string): LmOf => (p) => lm.uv(key, v(...p));
  const slotHoles = (y: number): Array<[number, number, number, number]> => SLOTS.filter((s) => s.y === y).map((s) => [s.s0, s.s1, s.t0, s.t1]);
  const waterAt = (s: number, t: number): number | null => {
    for (const p of BATHS.pools) if (s > p.s[0] - 0.05 && s < p.s[1] + 0.05 && t > p.t[0] - 0.05 && t < p.t[1] + 0.05) return p.waterY;
    return null;
  };
  const isBench = new Set(BENCHES);

  for (const so of SOLIDS) {
    const [s0, s1, , y1, t0, t1] = so.b;
    let y0 = so.b[2];
    for (const f of so.faces) {
      const L = of(`${so.id}:${f}`);
      if (f === 'y-') {
        for (const [a, c, e, g] of rectMinus([s0, s1, t0, t1], so.kind === 'ceil' ? slotHoles(y0) : [])) b.poly([[a, y0, e], [c, y0, e], [c, y0, g], [a, y0, g]], [0, -1, 0], so.kind === 'ceil' ? KIND.ceil : KIND.plain, L);
        continue;
      }
      if (f === 'y+') { b.poly([[s0, y1, t0], [s1, y1, t0], [s1, y1, t1], [s0, y1, t1]], [0, 1, 0], KIND.floor, L); continue; }
      const n: V = f === 's-' ? [-1, 0, 0] : f === 's+' ? [1, 0, 0] : f === 't-' ? [0, 0, -1] : [0, 0, 1];
      const kind = so.kind === 'wall' ? KIND.wall : so.kind === 'ceil' ? KIND.ceil : KIND.plain;
      const quad = (a: V, c: V, yA: number, yB: number, k: number, param = 0): void => b.poly([[a[0], yA, a[2]], [c[0], yA, c[2]], [c[0], yB, c[2]], [a[0], yB, a[2]]], n, k, L, param);
      const [A, C]: [V, V] = f[0] === 's' ? [[n[0] < 0 ? s0 : s1, 0, t0], [n[0] < 0 ? s0 : s1, 0, t1]] : [[s0, 0, n[2] < 0 ? t0 : t1], [s1, 0, n[2] < 0 ? t0 : t1]];
      if (isBench.has(so)) { // slab seat over a recessed base
        const seat = 0.13, rec = 0.09;
        quad(A, C, y1 - seat, y1, KIND.plain);
        const off = (p: V): V => [p[0] - n[0] * rec, 0, p[2] - n[2] * rec];
        quad(off(A), off(C), y0, y1 - seat, KIND.wall);
        b.poly([[A[0], y1 - seat, A[2]], [C[0], y1 - seat, C[2]], [off(C)[0], y1 - seat, off(C)[2]], [off(A)[0], y1 - seat, off(A)[2]]], [0, -1, 0], KIND.plain, L);
        continue;
      }
      if (so.kind === 'floor' && so.id !== 'slabBridge') { // pool rims stop just under the water, step fronts at the floor
        const mid = [(A[0] + C[0]) / 2 + n[0] * 0.03, (A[2] + C[2]) / 2 + n[2] * 0.03] as const;
        const w = waterAt(mid[0], mid[1]);
        y0 = w !== null && w < y1 ? w - 0.02 : BATHS.room.floorY - 0.02;
      }
      quad(A, C, y0, y1, kind);
    }
  }
  // light slots: the gap's sides and the sky at its top
  for (const s of SLOTS) {
    const yT = s.y + SLOT_DEPTH, c = NO_LM;
    b.poly([[s.s0, s.y, s.t0], [s.s0, s.y, s.t1], [s.s0, yT, s.t1], [s.s0, yT, s.t0]], [1, 0, 0], KIND.slotSide, c, s.y);
    b.poly([[s.s1, s.y, s.t0], [s.s1, s.y, s.t1], [s.s1, yT, s.t1], [s.s1, yT, s.t0]], [-1, 0, 0], KIND.slotSide, c, s.y);
    b.poly([[s.s0, s.y, s.t0], [s.s1, s.y, s.t0], [s.s1, yT, s.t0], [s.s0, yT, s.t0]], [0, 0, 1], KIND.slotSide, c, s.y);
    b.poly([[s.s0, s.y, s.t1], [s.s1, s.y, s.t1], [s.s1, yT, s.t1], [s.s0, yT, s.t1]], [0, 0, -1], KIND.slotSide, c, s.y);
    b.poly([[s.s0, yT, s.t0], [s.s1, yT, s.t0], [s.s1, yT, s.t1], [s.s0, yT, s.t1]], [0, -1, 0], KIND.sky, c, s.gain);
  }
  // inner stair
  const E = BATHS.entry, tt = BATHS.passage.tTurn, F = BATHS.room.floorY;
  treads(b, 's', innerTreads().map((q) => ({ a0: q.s0, a1: q.s1, y: q.y })), tt[0], tt[1], F, E.s[0], E.deckY, of('stair'));
  // bronze rail along the stair wall
  {
    const t = tt[0] + 0.09, a: V = [STAIR_FOOT_S - 0.25, F + 0.92, t], c: V = [E.s[0] + 0.05, E.deckY + 0.92, t];
    const L = of('entryWall:t+');
    const n = 9;
    for (let i = 0; i < n; i++) {
      const p = (k: number): V => [a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n, t];
      b.rod(p(i), p(i + 1), 0.019, KIND.bronze, L(p(i + 0.5)));
      if (i % 3 === 1) b.rod(p(i), [p(i)[0], p(i)[1] - 0.05, tt[0]], 0.008, KIND.bronze, L(p(i)), undefined, 8);
    }
  }
  // level staffs: bronze blades with twelve marks
  for (const [s, y, t] of LEVEL_STAFFS) {
    const key = SOLIDS.filter((q) => q.faces.includes('y+') && Math.abs(q.b[3] - y) < 1e-6).find((q) => s >= q.b[0] && s <= q.b[1] && t >= q.b[4] && t <= q.b[5]);
    const L = key ? of(`${key.id}:y+`)([s, y, t]) : ([0, 0] as const);
    b.box(s - 0.032, s + 0.032, y, y + 0.86, t - 0.011, t + 0.011, KIND.bronze, () => L);
    b.box(s - 0.08, s + 0.08, y, y + 0.018, t - 0.08, t + 0.08, KIND.bronze, () => L);
    for (let k = 1; k <= 12; k++) {
      const yy = y + 0.1 + k * 0.058, w = k % 3 === 0 ? 0.025 : 0.016;
      b.box(s - w, s + w, yy, yy + 0.011, t - 0.0135, t + 0.0135, KIND.tick, () => L, k, 'y-y+');
    }
  }
  // valve wall: a header, three risers, three spoked wheels, a long mark gauge
  {
    const s = BATHS.room.s[0], L = of('endWall:s+'), at = (y: number, t: number): readonly [number, number] => L([s, y, t]);
    const yH = F + 2.05, tA = VALVES[0]![0] - 0.75, tB = VALVES[VALVES.length - 1]![0] + 0.75;
    b.rod([s + 0.2, yH, tA], [s + 0.2, yH, tB], 0.062, KIND.bronze, at(yH, (tA + tB) / 2), undefined, 20);
    for (const t of [tA, tB]) b.rod([s + 0.2, yH, t], [s, yH, t], 0.05, KIND.bronze, at(yH, t), undefined, 18);
    for (const [t, y] of VALVES) {
      const lit = at(y, t);
      b.rod([s + 0.2, F, t], [s + 0.2, yH, t], 0.042, KIND.bronze, lit, undefined, 18);
      for (const q of [F + 0.03, y - 0.22, y + 0.22, yH - 0.1]) b.rod([s + 0.2, q - 0.014, t], [s + 0.2, q + 0.014, t], 0.072, KIND.bronze, lit, undefined, 20);
      const body = new THREE.SphereGeometry(0.095, 20, 14); body.translate(s + 0.2, y, t); b.geo(body, KIND.bronze, lit);
      b.rod([s + 0.2, y, t], [s + 0.4, y, t], 0.018, KIND.bronze, lit);
      const spin: V = [y, t, 1];
      const ring = new THREE.TorusGeometry(0.17, 0.015, 10, 40); ring.rotateY(Math.PI / 2); ring.translate(s + 0.4, y, t); b.geo(ring, KIND.bronze, lit, 0, spin);
      b.rod([s + 0.385, y, t], [s + 0.418, y, t], 0.032, KIND.bronze, lit, spin, 16);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.3; b.rod([s + 0.4, y, t], [s + 0.4, y + 0.165 * Math.sin(a), t + 0.165 * Math.cos(a)], 0.0085, KIND.bronze, lit, spin, 8); }
    }
    const tg = tA - 0.35;
    b.box(s, s + 0.02, F + 0.3, F + 3.3, tg - 0.05, tg + 0.05, KIND.bronze, () => at(F + 1.5, tg), 0, 's-');
    for (let k = 1; k <= 12; k++) { const y = F + 0.42 + k * 0.22; b.box(s + 0.02, s + 0.024, y, y + 0.02, tg - (k % 3 === 0 ? 0.04 : 0.026), tg + (k % 3 === 0 ? 0.04 : 0.026), KIND.tick, () => at(y, tg), k, 's-'); }
  }
  return b.build();
}

/** Smallest geometry with the stone mesh's attributes (warm-up draw). */
export function buildStoneStub(): THREE.BufferGeometry {
  const b = new Soup();
  b.poly([[0, 0, 0], [0.01, 0, 0], [0, 0.01, 0]], [0, 0, 1], KIND.floor);
  return b.build();
}

/** Stair and bridge from the Halcyon island, plus the bronze frame of the fluted glass (lit by the hall). */
export function buildArm(): THREE.BufferGeometry {
  const b = new Soup(), E = BATHS.entry, F = HALCYON.topY, w = E.parapetW, tE = HALCYON.hallHalfWidth + 0.1;
  const top = E.deckY + E.parapetH, tA = E.tFoot - 0.16, tB = E.tTop + 0.06;
  // side profile: a solid stone mass that lets go of the floor at the last riser and reaches over the track
  const mass: Array<readonly [number, number]> = [[tA, F], [tB, F], [tB, E.soffitY], [tB, top], [tA, F + 0.9]];
  const arm: Array<readonly [number, number]> = [[tB, E.soffitY], [tE, E.soffitY], [tE, top], [tB, top]];
  for (const [s0, s1] of [[E.s[0], E.s[0] + w], [E.s[1] - w, E.s[1]]] as const) {
    for (const part of [mass, arm]) {
      b.poly(part.map(([t, y]): V => [s0, y, t]), [-1, 0, 0], KIND.wall);
      b.poly(part.map(([t, y]): V => [s1, y, t]), [1, 0, 0], KIND.wall);
    }
    b.poly([[s0, F, tA], [s1, F, tA], [s1, F + 0.9, tA], [s0, F + 0.9, tA]], [0, 0, -1], KIND.wall);
    const l = Math.hypot(tB - tA, top - F - 0.9), ny = (tB - tA) / l, nt = -(top - F - 0.9) / l;
    b.poly([[s0, F + 0.9, tA], [s1, F + 0.9, tA], [s1, top, tB], [s0, top, tB]], [0, ny, nt], KIND.plain);
    b.poly([[s0, top, tB], [s1, top, tB], [s1, top, tE], [s0, top, tE]], [0, 1, 0], KIND.plain);
  }
  const i0 = E.s[0] + w, i1 = E.s[1] - w;
  b.poly([[E.s[0], F, tB], [E.s[1], F, tB], [E.s[1], E.soffitY, tB], [E.s[0], E.soffitY, tB]], [0, 0, 1], KIND.wall);
  b.poly([[E.s[0], E.soffitY, tB], [E.s[1], E.soffitY, tB], [E.s[1], E.soffitY, tE], [E.s[0], E.soffitY, tE]], [0, -1, 0], KIND.plain);
  treads(b, 't', platformTreads().map((q) => ({ a0: q.t0, a1: q.t1, y: q.y })), i0, i1, F, E.tTop, E.deckY, NO_LM);
  b.poly([[i0, E.deckY, E.tTop], [i1, E.deckY, E.tTop], [i1, E.deckY, tE], [i0, E.deckY, tE]], [0, 1, 0], KIND.floor);
  // bronze rail on both parapets
  for (const s of [i0 + 0.05, i1 - 0.05]) {
    b.rod([s, F + 0.9, E.tFoot], [s, E.deckY + 0.92, E.tTop], 0.019, KIND.bronze, [0, 0]);
    b.rod([s, E.deckY + 0.92, E.tTop], [s, E.deckY + 0.92, tE], 0.019, KIND.bronze, [0, 0]);
  }
  // reveal of the wall opening
  const [o0, o1, oy0, oy1] = BATHS_WALL_OPENINGS[1]!, tH = HALCYON.hallHalfWidth;
  b.poly([[o0, oy0, tH], [o0, oy0, tE], [o0, oy1, tE], [o0, oy1, tH]], [1, 0, 0], KIND.wall);
  b.poly([[o1, oy0, tH], [o1, oy0, tE], [o1, oy1, tE], [o1, oy1, tH]], [-1, 0, 0], KIND.wall);
  b.box(o0, o1, BATHS.passage.ceilingY, oy1 + 0.02, tH, tE, KIND.plain, NO_LM, 0, 's-s+y+t+');
  // frame of the fluted glass
  const g = BATHS.glass, [g0, g1] = GLASS_S, f0 = tH - 0.004, f1 = tH + 0.16;
  for (const [i, s] of GLASS_JOINTS.entries()) { const end = i === 0 || i === GLASS_JOINTS.length - 1, h = end ? 0.05 : 0.017; b.box(s - h, s + h, g.y0, g.y1, f0, f1, KIND.bronze, NO_LM, 0.5); }
  b.box(g0, g1, g.y0, g.y0 + 0.06, f0, f1, KIND.bronze, NO_LM, 0.5, 's-s+');
  b.box(g0, g1, g.y1 - 0.06, g.y1, f0, f1, KIND.bronze, NO_LM, 0.5, 's-s+');
  return b.build();
}

export function buildGlass(): THREE.BufferGeometry {
  const g = BATHS.glass, t = g.t;
  const geo = new THREE.BufferGeometry();
  const p: number[] = [];
  for (let i = 0; i + 1 < GLASS_JOINTS.length; i++) {
    const a = GLASS_JOINTS[i]!, c = GLASS_JOINTS[i + 1]!;
    p.push(a, g.y0, t, c, g.y0, t, c, g.y1, t, a, g.y0, t, c, g.y1, t, a, g.y1, t);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.computeBoundingSphere();
  return geo;
}

export function buildWater(): THREE.BufferGeometry {
  const p: number[] = [], id: number[] = [];
  BATHS.pools.forEach((q, i) => {
    const [a, c] = q.s, [e, f] = q.t, y = q.waterY;
    p.push(a, y, e, c, y, f, c, y, e, a, y, e, a, y, f, c, y, f);
    for (let k = 0; k < 6; k++) id.push(i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aPool', new THREE.Float32BufferAttribute(id, 1));
  g.computeBoundingSphere();
  return g;
}

/** The steam volume's box; `inward` = faces seen from inside. */
export function buildSteamBox(inward: boolean): THREE.BufferGeometry {
  const [a, b] = [STEAM_BOX.min, STEAM_BOX.max];
  const g = new THREE.BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  if (inward) { const i = g.getIndex()!; for (let k = 0; k < i.count; k += 3) { const x = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, x); } }
  return g;
}

// ---- tileable noise ----------------------------------------------------------------------------------------------------------

function lattice(n: number, dims: 2 | 3, seed: number): Float32Array {
  const a = new Float32Array(n ** dims);
  let s = seed >>> 0;
  for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = ((s ^ (s >>> 15)) >>> 0) / 4294967296; }
  return a;
}
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** 256² RGBA: four independent tileable fractal noises, each stretched to use the full range. */
export function noiseTexture(): THREE.DataTexture {
  const N = 256, out = new Uint8Array(N * N * 4), f = new Float32Array(N * N);
  for (let ch = 0; ch < 4; ch++) {
    f.fill(0);
    for (let o = 0, n = 8, amp = 1; o < 5; o++, n *= 2, amp *= 0.55) {
      const L = lattice(n, 2, 7919 * (ch + 1) + o * 104729), k = n / N;
      for (let y = 0; y < N; y++) {
        const fy = y * k, y0 = fy | 0, ty = fade(fy - y0), r0 = y0 * n, r1 = ((y0 + 1) % n) * n;
        for (let x = 0; x < N; x++) {
          const fx = x * k, x0 = fx | 0, tx = fade(fx - x0), x1 = (x0 + 1) % n;
          const a = L[r0 + x0]! + (L[r0 + x1]! - L[r0 + x0]!) * tx, b = L[r1 + x0]! + (L[r1 + x1]! - L[r1 + x0]!) * tx;
          f[y * N + x]! += amp * (a + (b - a) * ty);
        }
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const q of f) { if (q < lo) lo = q; if (q > hi) hi = q; }
    for (let i = 0; i < f.length; i++) out[i * 4 + ch] = Math.round(((f[i]! - lo) / (hi - lo)) * 255);
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function noiseVolume(): THREE.Data3DTexture {
  const N = 32, f = new Float32Array(N ** 3);
  for (let o = 0, n = 4, amp = 1; o < 3; o++, n *= 2, amp *= 0.5) {
    const L = lattice(n, 3, 4051 + o * 7907), k = n / N, at = (x: number, y: number, z: number): number => L[((z % n) * n + (y % n)) * n + (x % n)]!;
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const X = x * k, Y = y * k, Z = z * k, x0 = X | 0, y0 = Y | 0, z0 = Z | 0, tx = fade(X - x0), ty = fade(Y - y0), tz = fade(Z - z0);
      const l = (a: number, b: number, t: number): number => a + (b - a) * t;
      f[i]! += amp * l(l(l(at(x0, y0, z0), at(x0 + 1, y0, z0), tx), l(at(x0, y0 + 1, z0), at(x0 + 1, y0 + 1, z0), tx), ty), l(l(at(x0, y0, z0 + 1), at(x0 + 1, y0, z0 + 1), tx), l(at(x0, y0 + 1, z0 + 1), at(x0 + 1, y0 + 1, z0 + 1), tx), ty), tz);
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const q of f) { if (q < lo) lo = q; if (q > hi) hi = q; }
  const t = new THREE.Data3DTexture(Uint8Array.from(f, (q) => Math.round(((q - lo) / (hi - lo)) * 255)), N, N, N);
  t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
