import type { LampKind } from '../bake/bakeLight';
import { lathe, tube, type V3 } from './kit';
import type { BakeAnchors, ShellContext } from './section';

/**
 * Light fittings of the interior. Every fitting is geometry (brass and a glowing linen shade: emissive, never a real
 * light) plus a lamp anchor the light baker turns into a soft, shaped light (bake/bakeLight.ts).
 */

/** Register a lamp for the bake; `kind` gives its light shape (default: a bare bulb). */
export function addLamp(anchors: BakeAnchors, p: V3, kind: LampKind = 'bulb', gain = 1): void {
  (anchors.lampInfo ??= {})[anchors.lamps.length] = { kind, gain };
  anchors.lamps.push(p);
}

/** A wall light: a brass rose and arm carrying a slim linen drum that washes the wall up and down. `dir`: into the room. */
export function sconce(ctx: ShellContext, xWall: number, y: number, z: number, dir: 1 | -1): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const shade = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const x = xWall + dir * 0.105;
  tube(brass, [xWall, y, z], [xWall + dir * 0.012, y, z], 0.045, 20, [false, true]);
  tube(brass, [xWall + dir * 0.012, y, z], [xWall + dir * 0.02, y, z], 0.026, 16, [false, true]);
  tube(brass, [xWall + dir * 0.02, y, z], [x, y, z], 0.0075, 10, [false, false]);
  // the candle tube and finials on the lamp's axis
  lathe(brass, x, y - 0.03, z, [[0, 0], [0.012, 0.004], [0.014, 0.02], [0.01, 0.045], [0, 0.05]], 12);
  lathe(shade, x, y - 0.115, z, [[0.05, 0], [0.056, 0.23]], 24);
  for (const [dy, r] of [[-0.119, 0.0505], [0.111, 0.0565]] as const) lathe(brass, x, y + dy, z, [[r, 0], [r + 0.0035, 0.001], [r + 0.0035, 0.007], [r, 0.008]], 24);
  addLamp(ctx.anchors, [x, y, z], 'sconce');
}

/** Register a cove line for the bake. */
export function addCove(anchors: BakeAnchors, a: V3, b: V3, gain = 1): void {
  (anchors.coveGain ??= {})[anchors.cove.length] = gain;
  anchors.cove.push([a, b]);
}

/**
 * The window side's cornice: a walnut ledge with a raised lip high on the outer wall, open above, whose hidden strip
 * washes the curved wall head and the ceiling (the inboard wall's pelmet does the same across the walk). West side,
 * from z0 to z1; it follows the tumblehome.
 */
export function cornice(ctx: ShellContext, y: number, z0: number, z1: number, capA: boolean, capB: boolean): void {
  const acc = ctx.parts.get('pelmet', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const D = 0.115;
  const T = 0.016;
  const H = 0.075;
  const n = Math.max(1, Math.ceil((z1 - z0) / 2));
  for (let k = 0; k < n; k++) {
    const za = z0 + ((z1 - z0) * k) / n, zb = z0 + ((z1 - z0) * (k + 1)) / n;
    const w = (yy: number, z: number): number => -ctx.w(yy, z);
    const f = (z: number): number => w(y, z) + D;
    const q = (xa: (z: number) => number, ya: number, xb: (z: number) => number, yb: number, hint: V3): void =>
      acc.poly([[xa(za), ya, za], [xa(zb), ya, zb], [xb(zb), yb, zb], [xb(za), yb, za]], hint);
    // underside in two steps (a small cavetto), the lip's front, top and back, the tray
    q((z) => w(y - 0.03, z), y - 0.03, (z) => f(z) - 0.045, y, [0.4, -1, 0]);
    q((z) => f(z) - 0.045, y, f, y, [0, -1, 0]);
    q(f, y, f, y + H, [1, 0, 0]);
    q(f, y + H, (z) => f(z) - T, y + H, [0, 1, 0]);
    q((z) => f(z) - T, y + H, (z) => f(z) - T, y + 0.02, [-1, 0, 0]);
    q((z) => f(z) - T, y + 0.02, (z) => w(y + 0.02, z), y + 0.02, [0, 1, 0]);
    // a brass bead along the lip
    brass.poly([[f(za) + 0.004, y + 0.012, za], [f(zb) + 0.004, y + 0.012, zb], [f(zb) + 0.004, y + 0.02, zb], [f(za) + 0.004, y + 0.02, za]], [1, 0, 0]);
    brass.poly([[f(za), y + 0.02, za], [f(zb), y + 0.02, zb], [f(zb) + 0.004, y + 0.02, zb], [f(za) + 0.004, y + 0.02, za]], [0, 1, 0]);
    brass.poly([[f(za), y + 0.012, za], [f(zb), y + 0.012, zb], [f(zb) + 0.004, y + 0.012, zb], [f(za) + 0.004, y + 0.012, za]], [0, -1, 0]);
  }
  for (const [z, d, on] of [[z0, -1, capA], [z1, 1, capB]] as const) {
    if (!on) continue;
    const f = -ctx.w(y, z) + D;
    acc.poly([[-ctx.w(y, z), y, z], [f, y, z], [f, y + 0.02, z], [-ctx.w(y + 0.02, z), y + 0.02, z]], [0, 0, d]);
    acc.poly([[f - T, y + 0.02, z], [f, y + 0.02, z], [f, y + H, z], [f - T, y + H, z]], [0, 0, d]);
  }
  const x = (z: number): number => -ctx.w(y, z) + 0.05;
  addCove(ctx.anchors, [x(z0 + 0.1), y + 0.045, z0 + 0.1], [x(z1 - 0.1), y + 0.045, z1 - 0.1], 0.85);
}

/** A shallow alabaster dish hung just under a ceiling, on a brass rim. */
export function ceilingDish(ctx: ShellContext, x: number, yCeil: number, z: number): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const shade = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  lathe(shade, x, yCeil - 0.12, z, [[0, 0], [0.09, 0.008], [0.16, 0.03], [0.2, 0.065]], 28);
  lathe(brass, x, yCeil - 0.056, z, [[0.2, 0], [0.207, 0.002], [0.207, 0.014], [0.2, 0.016]], 28);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const px = x + 0.19 * Math.cos(a), pz = z + 0.19 * Math.sin(a);
    tube(brass, [px, yCeil - 0.05, pz], [px, yCeil, pz], 0.004, 6, [false, false]);
  }
  addLamp(ctx.anchors, [x, yCeil - 0.07, z], 'ceiling');
}
