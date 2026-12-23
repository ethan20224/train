import * as THREE from 'three';
import { SEAL } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { Bag, S, T, block, plate, rod, turn } from '../bag';
import type { Rig } from '../light';
import { PrintSheet, drawEmblem, text, wear } from '../print';
import { F, RESTORED, bolts, smooth, tint } from './finish';
import type { WicketPose } from './plan';
import type { Wicket } from './state';

/**
 * The hand-worked door: a rounded pressure door with six bolts, worked by one big wheel that shows on both faces. Frame of the parts: the middle of
 * the way through on the floor, +z toward the public side, x across. The leaf hangs on the +x side and swings into the shelter.
 */
const { w: W, h: H, sill: Y } = SEAL.wicket, HW = W / 2;
/** Rounded outline of the way through, grown by `g`. */
export function opening(g = 0, r = 0.17): P2[] {
  const x = HW + g, y0 = Y - g, y1 = Y + H + g, q = r + Math.max(-0.1, g), out: P2[] = [];
  for (const [cx, cy, a0] of [[x - q, y0 + q, -90], [x - q, y1 - q, 0], [-x + q, y1 - q, 90], [-x + q, y0 + q, 180]] as const) for (let i = 0; i <= 7; i++) { const a = ((a0 + (i / 7) * 90) * Math.PI) / 180; out.push([cx + q * Math.cos(a), cy + q * Math.sin(a)]); }
  return out;
}
/** Matrix of a wicket's own frame. */
export const wicketFrame = (p: WicketPose): THREE.Matrix4 => T(p.x, p.y, p.z, Math.atan2(p.nx, p.nz));
/** Seat round the way through, for the wall or the leaf it is set in: `d0`..`d1` is that wall's thickness (z), public face at d1. */
export function seat(b: Bag, m: THREE.Matrix4, d0: number, d1: number): void {
  b.add(plate(opening(0.12), d1 - d0 + 0.07, 0.012, [opening()]), F.rib, m.clone().multiply(T(0, 0, d0 - 0.035)));
  b.add(plate(opening(0.045), 0.03, 0.006, [opening(0.004)]), F.lip, m.clone().multiply(T(0, 0, d1 + 0.028)));
  bolts(b, opening(0.085).filter((_, i) => i % 3 === 0), m.clone().multiply(T(0, 0, d1 + 0.034)), 0.016);
  for (const s of [-1, 1]) b.add(block(s * (HW + 0.085) - 0.02, 1.0, d0 - 0.06, s * (HW + 0.085) + 0.02, 1.36, d0 - 0.03, 0.008), S.brass, m); // keeps
  b.add(block(-HW + 0.04, Y - 0.03, d0 - 0.02, HW - 0.04, Y + 0.004, d1 + 0.02, 0.004), tint(S.brass, 0.7), m); // worn sill
}

export interface WicketView { group: THREE.Group; update(w: Wicket): void }
/** `d0`: inner face of the wall it closes; the leaf lies against it. `label`: what is painted on the public and on the inner face. */
export function wicketView(p: WicketPose, d0: number, rig: Rig, renderer: THREE.WebGLRenderer, label: readonly [string, string]): WicketView {
  const group = new THREE.Group(); group.name = `sealWicket_${p.id}`; group.applyMatrix4(wicketFrame(p));
  const mesh = (g: THREE.BufferGeometry, n: string, m: THREE.Material = rig.material): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.name = n; return o; };
  // hinge line
  const hx = HW + 0.075, D = 0.1, swing = new THREE.Group(); swing.position.set(hx, 0, d0 - 0.03); group.add(swing);
  const L = (x: number, y = 0, z = 0, ry = 0, rx = 0, rz = 0): THREE.Matrix4 => T(x - hx, y, z, ry, rx, rz);
  const b = new Bag();
  b.add(plate(opening(0.05), D, 0.016), F.armour, L(0, 0, -D));
  b.add(plate(opening(-0.012), 0.05, 0.01), F.body, L(0, 0, -0.012)); // plug that fills the way through
  b.add(plate(opening(-0.085), 0.02, 0.006, [opening(-0.12)]), F.rib, L(0, 0, 0.034));
  for (const s of [0, 1]) { // stiffeners, both faces
    const z = s ? -D - 0.002 : 0.036, k = s ? -1 : 1;
    for (const y of [Y + 0.34, Y + H - 0.42]) b.add(block(-HW + 0.1, y - 0.035, Math.min(z, z + k * 0.03), HW - 0.1, y + 0.035, Math.max(z, z + k * 0.03), 0.01), F.rib, L(0));
    bolts(b, [Y + 0.34, Y + H - 0.42].flatMap((y) => [-0.28, -0.1, 0.1, 0.28].map((x) => [k * x, y] as const)), L(0, 0, z + k * 0.03, s ? Math.PI : 0), 0.014);
  }
  for (const y of [Y + 0.3, Y + H - 0.3]) { b.add(rod([0, y - 0.1, 0], [0, y + 0.1, 0], 0.032, 16), F.bare); b.add(block(-0.2, y - 0.045, -0.075, 0.015, y + 0.045, -0.02, 0.01), F.rib); b.add(turn([[0.018, 0], [0.03, 0.01], [0.012, 0.03], [0, 0.034]], 14), S.brass, T(0, y + 0.1, 0)); }
  const wy = Y + 1.0, boss = [[0.1, 0], [0.1, 0.03], [0.075, 0.045], [0.05, 0.05], [0.05, 0.075], [0, 0.08]] as P2[];
  b.add(turn(boss, 32).rotateX(Math.PI / 2), F.rib, L(0, wy, 0.034)); b.add(turn(boss, 32).rotateX(-Math.PI / 2), F.rib, L(0, wy, -D));
  swing.add(mesh(b.geometry(), 'sealWicketLeaf'));
  // the wheel, the same one through both faces
  const wh = new Bag(), R = 0.21;
  for (const z of [0.115, -0.115 - D - 0.0] as const) {
    const k = Math.sign(z);
    wh.add(new THREE.TorusGeometry(R, 0.017, 12, 48), RESTORED ? S.brass : S.enamelRed, T(0, 0, z + k * 0.02));
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; wh.add(rod([0.03 * Math.cos(a), 0.03 * Math.sin(a), z - k * 0.012], [R * Math.cos(a), R * Math.sin(a), z + k * 0.02], 0.0105, 10, 0.009), F.bare); wh.add(new THREE.SphereGeometry(0.021, 12, 8), F.bare, T(R * Math.cos(a), R * Math.sin(a), z + k * 0.02)); }
    wh.add(turn([[0.042, -0.03], [0.042, 0.02], [0.026, 0.035], [0, 0.038]], 24).rotateX((k * Math.PI) / 2), F.bare, T(0, 0, z - k * 0.01));
  }
  wh.add(rod([0, 0, -0.2], [0, 0, 0.1], 0.022, 16), F.bare);
  const wheel = mesh(wh.geometry(), 'sealWicketWheel'); wheel.position.set(-hx, wy, 0); swing.add(wheel);
  // bolts: three a side on two bars, behind the inner face
  const bars = ([-1, 1] as const).map((s) => {
    const q = new Bag();
    for (const y of [Y + 0.36, wy, Y + H - 0.4]) { q.add(rod([s * 0.2, y, -D - 0.03], [s * (HW + 0.075), y, -D - 0.03], 0.02, 14), F.bare); q.add(turn([[0.02, 0], [0.026, 0.004], [0.026, 0.03], [0.02, 0.034]], 14).rotateZ((-s * Math.PI) / 2), S.brass, T(s * (HW - 0.06), y, -D - 0.03)); }
    q.add(block(s * 0.2 - 0.022, Y + 0.3, -D - 0.045, s * 0.2 + 0.022, Y + H - 0.34, -D - 0.018, 0.006), F.rib);
    const m = mesh(q.geometry(), 'sealWicketBolts'); m.position.x = -hx; m.userData.side = s; swing.add(m); return m;
  });
  // painted: the emblem over the wheel outside, what to do inside
  const sheet = new PrintSheet(512, renderer), INK = RESTORED ? '#d9bd84' : '#d9ceb0';
  const paint = (s: string, z: number, ry: number): void => sheet.put(0.56, 0.3, 420, L(0, Y + H - 0.24, z, ry), (g, w, h) => { drawEmblem(g, w / 2, h * 0.31, h * 0.25, INK); text(g, s, w / 2, h * 0.8, h * 0.2, INK, { spacing: 0.12, max: w * 0.96 }); wear(g, w, h, 0.5); }, { r: 0.7 });
  paint(label[0], 0.0395, 0); paint(label[1], -D - 0.0035, Math.PI);
  sheet.put(0.62, 0.075, 420, L(0, wy - 0.37, 0.0395), (g, w, h) => { text(g, 'TURN THE WHEEL   \u21ba', w / 2, h / 2, h * 0.62, INK, { spacing: 0.14, max: w * 0.95 }); wear(g, w, h, 0.4, 5); }, { r: 0.7 });
  sheet.put(0.35, 0.045, 700, L(0, wy - 0.33, -D - 0.0035, Math.PI), (g, w, h) => { text(g, 'TURN THE WHEEL   \u21ba', w / 2, h / 2, h * 0.62, INK, { spacing: 0.14, max: w * 0.95 }); wear(g, w, h, 0.4, 5); }, { r: 0.7 });
  swing.add(mesh(sheet.bag.geometry(), 'sealWicketPrint', rig.print(sheet.texture)));
  group.traverse((o) => { o.userData.noShadow = true; });
  return {
    group,
    update(w) {
      const k = smooth(0, 1, w.wheel01);
      wheel.rotation.z = k * Math.PI * 3.2;
      for (const m of bars) m.position.x = -hx - (m.userData.side as number) * 0.07 * smooth(0.35, 1, w.wheel01);
      swing.rotation.y = 1.72 * smooth(0, 1, w.swing01);
    },
  };
}
