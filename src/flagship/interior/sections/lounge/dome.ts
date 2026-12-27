import { balustrade, BAL } from '../../joinery';
import { box, cbox, tube, vnorm, type V2, type V3 } from '../../kit';
import type { ShellContext } from '../../section';
import { sweepTube, turned } from '../../shapes';
import { disc, planPath, resample, steps, strips, stripsX, sweep, type PathPt } from './forms';
import { BUBBLE as Bb, LOUNGE as L, bubbleHalf, domeFrontZ, domeOutline } from './plan';
import { litNosing } from './room';
import { RECLINED, banquette, glassware, lowLamp, openBook, pillow, roundTable } from './seating';

/**
 * The Dome: a deck at roof height inside the glass bubble, reached by the stair from Deck 2. Its forward end is open over
 * the bar (a flared oculus in the ceilings below), ribs of champagne metal stand inside the glass on the exterior's own
 * lines, a walnut ledge follows the glass, and a reclined oxblood banquette wraps the aft end, facing the sky.
 */
const D = L.dome;
const ZE = Bb.zc + Bb.hs;

/** Half-width of the deck's plan at z for edge radius r (straight sides, round ends). */
const halfAt = (z: number, r: number): number => {
  const q = Math.max(0, Math.abs(z - Bb.zc) - Bb.hs);
  return q >= r ? 0 : Math.sqrt(r * r - q * q);
};

/** Ceiling edge, flared oculus, deck slab with its bowed front and the stair well. */
export function domeDeck(ctx: ShellContext): void {
  const ceil = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const floor = ctx.parts.get('floor3-dome', 'flagshipWalnut', 'lightmap');
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  const wal = ctx.parts.get('fascia', 'flagshipWalnut', 'vertex');
  const wH = D.wellHalf;
  const yB = D.under;
  const zA = Bb.zc - Bb.hs - wH; // forward edge of the shell's rectangular ceiling cut
  const zF = ZE + wH;
  // ---- the ceiling closed round the opening: corner spandrels forward, the deck's underside aft
  const xs = steps(-wH, wH, wH / 12);
  const arcZ = (x: number): number => Bb.zc - Bb.hs - Math.sqrt(Math.max(0, wH * wH - x * x));
  stripsX(ceil, xs, () => zA, arcZ, yB, false);
  const h = D.hole;
  const under = (x0: number, x1: number): void => {
    const q = xs.filter((x) => x > x0 + 1e-6 && x < x1 - 1e-6);
    stripsX(ceil, [x0, ...q, x1], domeFrontZ, () => h.z0, yB, false);
  };
  under(-wH, h.x0);
  under(h.x0, h.x1);
  under(h.x1, wH);
  for (const [a, b] of [[-wH, h.x0], [h.x1, wH]] as const) ceil.poly([[a, yB, h.z0], [b, yB, h.z0], [b, yB, h.z1], [a, yB, h.z1]], [0, -1, 0]);
  ceil.poly([[-wH, yB, h.z1], [wH, yB, h.z1], [wH, yB, zF], [-wH, yB, zF]], [0, -1, 0]);
  // ---- the oculus: a plaster flare from the ceiling out to the foot of the glass, a champagne lip and a hidden light
  const zf = domeFrontZ(wH) + 0.02;
  const open: V2[] = [];
  for (const z of steps(zf, Bb.zc - Bb.hs, 0.25)) open.push([-wH, z]);
  for (let k = 1; k <= 30; k++) { const t = Math.PI + (Math.PI * k) / 30; open.push([wH * Math.cos(t), Bb.zc - Bb.hs + wH * Math.sin(t)]); }
  for (const z of steps(Bb.zc - Bb.hs, zf, 0.25).slice(1)) open.push([wH, z]);
  const op = planPath(open, 1);
  if (op[1]!.nx < 0) op.forEach((p) => { p.nx *= -1; p.nz *= -1; });
  sweep(ceil, op, yB, { pts: [[0.002, 0.05], [0, 0.16], [-0.015, 0.27], [-0.05, 0.37], [-0.1, 0.44], [-0.128, 0.47]], inside: [-0.6, 0.0] });
  sweep(ch, op, yB, { pts: [[0, 0], [0.012, -0.004], [0.022, 0.008], [0.02, 0.03], [0.002, 0.05]], inside: [0.004, 0.025] });
  // ---- deck floor, grain fore and aft, split round the stair well
  floor.vertical = true;
  const R = D.deckHalf;
  const xw = steps(-R, R, 0.2);
  const cols = [...new Set([...xw, h.x0, h.x1].map((v) => Math.round(v * 1e6) / 1e6))].sort((p, q) => p - q);
  for (let k = 0; k + 1 < cols.length; k++) stripsX(floor, [cols[k]!, cols[k + 1]!], domeFrontZ, () => h.z0, D.y, true);
  strips(floor, steps(h.z0, h.z1, 0.6), () => -R, () => h.x0, D.y, true);
  strips(floor, steps(h.z0, h.z1, 0.6), () => h.x1, () => R, D.y, true);
  const aft = [...steps(h.z1, ZE, 0.6), ...Array.from({ length: 16 }, (_, k) => ZE + R * Math.sin(((k + 1) / 16) * (Math.PI / 2)))];
  strips(floor, aft, (z) => -halfAt(z, R), (z) => halfAt(z, R), D.y, true);
  floor.vertical = false;
  // ---- the bowed front: a walnut fascia curving down into a lit lip over the void
  const fp = planPath(steps(-wH - 0.125, wH + 0.125, 0.1).map((x): V2 => [x, domeFrontZ(x)]), 1);
  if (fp[2]!.nz > 0) fp.forEach((p) => { p.nx *= -1; p.nz *= -1; });
  sweep(wal, fp, yB, { pts: [[0, 0.02], [0.012, 0.1], [0.018, 0.25], [0.012, 0.42], [0, 0.566]], inside: [-1, 0.3] });
  sweep(ch, fp, yB, { pts: [[0, 0], [0.012, -0.002], [0.016, 0.01], [0, 0.02]], inside: [-0.01, 0.01] });
  litNosing(ctx, fp, D.y);
  // ---- the well's edges through the deck
  for (const [x, d] of [[h.x0, 1], [h.x1, -1]] as const) ceil.poly([[x, yB, h.z0], [x, yB, h.z1], [x, D.y, h.z1], [x, D.y, h.z0]], [d, 0, 0]);
  ceil.poly([[h.x0, yB, h.z0], [h.x1, yB, h.z0], [h.x1, D.y, h.z0], [h.x0, D.y, h.z0]], [0, 0, 1]);
  ceil.poly([[h.x0, yB, h.z1], [h.x1, yB, h.z1], [h.x1, D.y, h.z1], [h.x0, D.y, h.z1]], [0, 0, -1]);
}

/** Point on the bubble at angle `al` (from the horizontal through its centre), `off` metres outside the glass. */
const meridian = (al: number, off: number): V2 => [(Bb.rho + off) * Math.cos(al), Bb.yc + (Bb.rho + off) * Math.sin(al)];

/** Champagne ribs inside the glass on the exterior's stations, a base ring, the spine, and an uplight at every foot. */
export function ribs(ctx: ShellContext): void {
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const als = steps(Bb.ab + 0.02, Math.PI / 2, (Math.PI / 2 - Bb.ab) / 22);
  /** One rib: an arc in the vertical plane through (x0, z0) with horizontal direction (dx, dz). */
  const rib = (z0: number, dx: number, dz: number, w: number, depth: number): void => {
    const side: V3 = [-dz, 0, dx];
    const P = (al: number, off: number, q: number): V3 => { const [r, y] = meridian(al, off); return [r * dx + side[0] * q, y, z0 + r * dz + side[2] * q]; };
    const n = (al: number, q: number, s: number): V3 => vnorm([-Math.cos(al) * dx * q + side[0] * s, -Math.sin(al) * q, -Math.cos(al) * dz * q + side[2] * s]);
    const o0 = -0.022, o1 = -0.022 - depth;
    // section: two flanks and a softly rounded inner face
    const sec: [number, number, number, number][] = [[-w, o0, 0, -1], [-w, o1 + 0.012, 0.25, -1], [-w * 0.55, o1, 1, -0.4], [w * 0.55, o1, 1, 0.4], [w, o1 + 0.012, 0.25, 1], [w, o0, 0, 1]];
    for (let k = 0; k + 1 < als.length; k++) {
      const a = als[k]!, b = als[k + 1]!;
      for (let j = 0; j + 1 < sec.length; j++) {
        const [qa, oa, na, sa] = sec[j]!, [qb, ob, nb, sb] = sec[j + 1]!;
        const pts = [P(a, oa, qa), P(b, oa, qa), P(b, ob, qb), P(a, ob, qb)];
        const ns = [n(a, na, sa), n(b, na, sa), n(b, nb, sb), n(a, nb, sb)];
        const hint: V3 = [0, 1, 2].map((q) => ns[0]![q]! + ns[1]![q]! + ns[2]![q]! + ns[3]![q]!) as V3;
        ch.uvPoly(pts, [[a * 2.5, qa], [b * 2.5, qa], [b * 2.5, qb], [a * 2.5, qb]], hint, ns);
      }
    }
  };
  const nz = Math.round((2 * Bb.hs) / 1.5);
  const zs = Array.from({ length: nz + 1 }, (_, k) => Bb.zc - Bb.hs + 1.5 * k);
  for (const z of zs) for (const s of [-1, 1] as const) rib(z, s, 0, 0.024, 0.055);
  for (const e of [-1, 1] as const) for (const ps of [30, 60, 90, 120, 150]) { const t = (ps * Math.PI) / 180; rib(Bb.zc + e * Bb.hs, Math.cos(t), e * Math.sin(t), 0.02, 0.05); }
  // spine
  cbox(ch, -0.03, 0.03, Bb.topY - 0.085, Bb.topY - 0.024, Bb.zc - Bb.hs, Bb.zc + Bb.hs, 0.01, ['y+']);
  // base ring just inside the glass, all round
  const base = planPath([...domeOutline(1.5, Bb.zc, Bb.zc), ...domeOutline(1.5, Bb.zc, Bb.zc).map(([x, z]): V2 => [-x, 2 * Bb.zc - z]).slice(1)], 1);
  if (base[1]!.nx < 0) base.forEach((p) => { p.nx *= -1; p.nz *= -1; });
  sweep(ch, base, Bb.baseY, { pts: [[0.03, -0.004], [0.026, 0.02], [0.0, 0.045], [-0.03, 0.062]], inside: [-0.05, -0.02] }, { closed: true });
  // uplights where the ribs meet the ledge
  for (const z of zs) {
    if (z < domeFrontZ(0)) continue;
    for (const s of [-1, 1] as const) {
      if (z > D.seatStart - 0.2) continue;
      const x = s * (bubbleHalf(LEDGE_Y) - 0.15);
      turned(ch, x, LEDGE_Y, z, [[0.034, 0], [0.036, 0.004], [0.034, 0.016], [0.026, 0.018]], 18);
      disc(glow, x, LEDGE_Y + 0.017, z, 0, 0.026, true, 16);
      ctx.anchors.lamps.push([x, LEDGE_Y + 0.05, z]);
    }
  }
}

/** Top of the walnut ledge along the glass. */
const LEDGE_Y = D.y + 0.36;

/** The ledge that follows the glass down both sides of the deck. */
function sideLedge(ctx: ShellContext): void {
  const wal = ctx.parts.get('fascia', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glow = ctx.parts.get('glowLines', 'lampShade', 'vertex');
  const out = bubbleHalf(LEDGE_Y) - D.deckHalf - 0.1;
  for (const s of [-1, 1] as const) {
    const path = planPath(steps(D.front - 0.02, D.seatStart, 0.25).map((z): V2 => [s * D.deckHalf, z]), s > 0 ? -1 : 1);
    if (path[0]!.nx * s > 0) path.forEach((p) => { p.nx *= -1; });
    const h = LEDGE_Y - D.y;
    sweep(wal, path, D.y, { pts: [[-0.03, 0], [-0.03, 0.06]], inside: [-0.4, 0.03] });
    sweep(glow, path, D.y, { pts: [[-0.004, 0.062], [-0.028, 0.062]], inside: [0, 0.3] });
    sweep(wal, path, D.y, { pts: [[0, 0.062], [0.004, 0.12], [0.004, h - 0.06], [0.0, h - 0.024]], inside: [-0.4, 0.2] });
    sweep(brass, path, D.y, { pts: [[0, h - 0.024], [0.012, h - 0.022], [0.016, h - 0.012], [0.012, h - 0.002], [0, h]], inside: [0, h - 0.012] });
    sweep(wal, path, D.y, { pts: [[0, h], [-out, h]], inside: [-0.2, 0] });
    sweep(brass, path, D.y, { pts: [[-out, h], [-out, h + 0.012], [-out - 0.008, h + 0.014]], inside: [-out - 0.02, h] });
    ctx.anchors.cove.push([[s * (D.deckHalf + 0.01), D.y + 0.05, D.front + 0.1], [s * (D.deckHalf + 0.01), D.y + 0.05, D.seatStart - 0.1]]);
    // cap at the open end
    box(wal, Math.min(s * (D.deckHalf + 0.031), s * (D.deckHalf + out)), Math.max(s * (D.deckHalf + 0.031), s * (D.deckHalf + out)), D.y + 0.02, LEDGE_Y - 0.001, D.front - 0.03, D.front - 0.021, ['z+']);
  }
}

/** Curved glass balustrade: bronze shoe and posts, glass, a round brass cap. */
export function curvedBalustrade(ctx: ShellContext, pts: readonly V2[], y: number): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const path = planPath(resample(pts, 0.08), 1);
  const H = BAL.h;
  for (const s of [-1, 1] as const) {
    const q: PathPt[] = path.map((p) => ({ ...p, nx: p.nx * s, nz: p.nz * s }));
    sweep(bronze, q, y, { pts: [[0.03, 0], [0.03, 0.062], [0.022, 0.07], [0, 0.07]], inside: [0, 0.03] });
  }
  sweepTube(brass, path.map((p): V3 => [p.x, y + H - 0.03, p.z]), 0.03, 14);
  const len = path[path.length - 1]!.s;
  const n = Math.max(1, Math.round(len / 1.0));
  for (let k = 0; k <= n; k++) {
    const p = path[Math.round((k / n) * (path.length - 1))]!;
    tube(bronze, [p.x, y + 0.07, p.z], [p.x, y + H - 0.05, p.z], 0.014, 10, [false, false]);
  }
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k]!, b = path[k + 1]!;
    const na: V3 = [a.nx, 0, a.nz], nb: V3 = [b.nx, 0, b.nz];
    glass.uvPoly([[a.x, y + 0.07, a.z], [b.x, y + 0.07, b.z], [b.x, y + H - 0.055, b.z], [a.x, y + H - 0.055, a.z]], [[a.s, 0], [b.s, 0], [b.s, 1], [a.s, 1]], na, [na, nb, nb, na]);
  }
}

/** Balustrades of the deck (centre lines, for navigation too). */
export const DOME_RAIL = { front: 0.09, well: 0.06 } as const;

export function domeFurniture(ctx: ShellContext): void {
  const y = D.y;
  const h = D.hole;
  sideLedge(ctx);
  // over the void: along the bowed front, from ledge to ledge
  const R = D.deckHalf;
  curvedBalustrade(ctx, steps(-R + 0.035, R - 0.035, 0.05).map((x): V2 => [x, domeFrontZ(x) + DOME_RAIL.front]), y);
  // round the stair well on its open sides
  balustrade(ctx, [[R - 0.035, h.z0 - DOME_RAIL.well], [h.x0 - DOME_RAIL.well, h.z0 - DOME_RAIL.well], [h.x0 - DOME_RAIL.well, h.z1]], y);
  // the sky lounge: a reclined banquette round the aft end
  const line = domeOutline(R, D.seatStart, D.seatStart, 40);
  banquette(ctx, line, 1, y, RECLINED, { channel: 0.15 });
  // carpet under the table, bound in camel
  const wool = ctx.parts.get('domeRug', 'woolNight', 'lightmap');
  const bind = ctx.parts.get('domeRugEdge', 'woolBorder', 'lightmap');
  const rz = ZE - 0.95;
  const [ra, rb] = [0.94, 0.88];
  const rug = (r0: number, r1: number, acc: typeof wool): void => {
    for (let k = 0; k < 48; k++) {
      const p = (r: number, t: number): V3 => [r * Math.cos(t), y + 0.008, rz + r * 1.35 * Math.sin(t)];
      const a = (k / 48) * 2 * Math.PI, b = ((k + 1) / 48) * 2 * Math.PI;
      acc.poly(r0 < 1e-6 ? [[0, y + 0.008, rz], p(r1, a), p(r1, b)] : [p(r0, a), p(r1, a), p(r1, b), p(r0, b)], [0, 1, 0]);
    }
  };
  rug(0, rb, wool);
  rug(rb, ra, bind);
  // the table: a lamp, two glasses, a star atlas lying open
  const t = roundTable(ctx, 0, y + 0.008, rz + 0.35, 0.36, 0.42);
  lowLamp(ctx, -0.05, t, rz + 0.52, 1.15);
  openBook(ctx, 0.05, t, rz + 0.2, 0.25, 0.14, 0.21);
  glassware(ctx, 0.24, t, rz + 0.44, 'coupe', 1, 4);
  glassware(ctx, -0.24, t, rz + 0.3, 'coupe', 0.8, 9);
  // cushions and a folded blanket on the banquette
  pillow(ctx, 1.12, y + 0.4, ZE - 1.7, -Math.PI / 2 - 0.1, -0.55, 0.4);
  pillow(ctx, -1.16, y + 0.4, ZE - 0.5, Math.PI / 2 + 0.25, -0.55, 0.4);
  pillow(ctx, 0.45, y + 0.4, ZE + 1.02, Math.PI + 0.35, -0.55, 0.38, 'leather');
  telescope(ctx, 0.98, y, h.z0 - 0.78, 1.0, 0.62);
  // small lamps on the ledge
  for (const [x, z] of [[-1, D.front + 0.75], [-1, D.front + 5.2], [1, D.front + 5.2]] as const) lowLamp(ctx, x * (R + 0.12), LEDGE_Y, z, 1.0);
}

/** A brass refractor on a walnut tripod, `yaw` round from +z toward +x, tilted `el` radians up. */
function telescope(ctx: ShellContext, x: number, y: number, z: number, yaw: number, el: number): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  const legs = ctx.parts.get('fascia', 'flagshipWalnut', 'vertex');
  const hy = y + 1.16;
  for (let k = 0; k < 3; k++) {
    const a = yaw + (k / 3) * 2 * Math.PI + 0.5;
    const f: V3 = [x + 0.29 * Math.sin(a), y, z + 0.29 * Math.cos(a)];
    const t: V3 = [x + 0.04 * Math.sin(a), hy - 0.06, z + 0.04 * Math.cos(a)];
    sweepTube(legs, [f, [(f[0] + t[0]) / 2, (f[1] + t[1]) / 2, (f[2] + t[2]) / 2], t], (q) => [0.01, 0.014, 0.017][q]!, 8);
    turned(brass, f[0], y, f[2], [[0.013, 0], [0.016, 0.01], [0.013, 0.04], [0.0, 0.05]], 10);
  }
  turned(brass, x, hy - 0.1, z, [[0.02, 0], [0.05, 0.02], [0.055, 0.05], [0.03, 0.075], [0.022, 0.12], [0.0, 0.13]], 18);
  // the tube along its own axis: draw tubes, main barrel, dew cap
  const d: V3 = [Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)];
  const c: V3 = [x, hy + 0.05, z];
  const at = (s: number): V3 => [c[0] + d[0] * s, c[1] + d[1] * s, c[2] + d[2] * s];
  const seg = (acc: typeof brass, prof: [number, number][]): void => sweepTube(acc, prof.map(([s]) => at(s)), (k) => prof[k]![1], 18);
  seg(ctx.parts.get('upholstery-leather', 'leather', 'vertex'), [[-0.2, 0.0415], [0.3, 0.0415]]);
  seg(brass, [[-0.24, 0.034], [-0.235, 0.044], [-0.2, 0.044], [-0.195, 0.042]]);
  seg(brass, [[0.295, 0.042], [0.3, 0.045], [0.34, 0.045], [0.345, 0.053], [0.52, 0.053], [0.525, 0.056], [0.545, 0.056]]);
  seg(ch, [[-0.36, 0.022], [-0.24, 0.022]]);
  seg(brass, [[-0.45, 0.016], [-0.445, 0.024], [-0.42, 0.024], [-0.415, 0.017], [-0.36, 0.017]]);
  // finder and focus wheel
  const up: V3 = [-Math.sin(yaw) * Math.sin(el), Math.cos(el), -Math.cos(yaw) * Math.sin(el)];
  const f = (s: number): V3 => { const p = at(s); return [p[0] + up[0] * 0.078, p[1] + up[1] * 0.078, p[2] + up[2] * 0.078]; };
  sweepTube(ch, [f(-0.16), f(-0.06), f(0.1)], (k) => [0.01, 0.012, 0.014][k]!, 12);
  for (const s of [-0.09, 0.06]) tube(brass, [at(s)[0] + up[0] * 0.04, at(s)[1] + up[1] * 0.04, at(s)[2] + up[2] * 0.04], f(s), 0.004, 6, [false, false]);
}
