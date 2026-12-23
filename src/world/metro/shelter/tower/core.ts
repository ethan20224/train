import * as THREE from 'three';
import { TOWER as W } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { S, plate, tint, turn, type Surf } from '../bag';
import { G } from '../lodge/finish';
import { text } from '../print';
import type { Kit, P3 } from '../rooms/kit';
import { FIN, GLOW, HOME_STYLE } from './finish';
import { TOWER_LIFT, TOWER_STOPS } from './lift';
import { TOW } from './light';
import { bar, patch, railing } from './modules';
import { halfAt } from './plan';

/** The middle of the shaft: landings and bridges round the glass lift, its cabin and doors, the sun, the dome. */
const L = W.lift, FH = W.floorH, DA = Math.asin(L.doorHalf / L.tubeR);
/** Angle `a` from the door (-z), radius r. */
const at = (a: number, r: number): [number, number] => [-Math.sin(a) * r, -Math.cos(a) * r];
/** Part of a cylinder's wall between two angles from the door. */
function curved(k: Kit, r: number, a0: number, a1: number, y0: number, y1: number, s: Surf, n = Math.max(2, Math.round((a1 - a0) / 0.16))): void {
  for (let i = 0; i < n; i++) { const p = at(a0 + ((a1 - a0) * i) / n, r), q = at(a0 + ((a1 - a0) * (i + 1)) / n, r), u = (a: number): number => (a0 + ((a1 - a0) * a) / n) * r; patch(k, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[u(i), y0], [u(i + 1), y0], [u(i + 1), y1], [u(i), y1]], s); }
}
/** Round bar bent about the axis. */
const hoop = (k: Kit, r: number, a0: number, a1: number, y: number, q: number, s: Surf, seg = Math.max(4, Math.round((a1 - a0) / 0.12)), sides = 6): void => {
  const sa = Math.sin(a0), ca = Math.cos(a0); k.add(new THREE.TorusGeometry(r, q, sides, seg, a1 - a0).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(-sa, 0, -ca), new THREE.Vector3(-ca, 0, sa), new THREE.Vector3(0, 1, 0))), s, 0, y, 0);
};
const upright = (k: Kit, a: number, r: number, y0: number, y1: number, w: number, d: number, s: Surf): void => { const [x, z] = at(a, r); k.at(x, 0, z, a, () => k.add(bar(-w / 2, y0, -d / 2, w / 2, y1, d / 2), s)); };

/** Landing round the tube and the bridge to the ring, -z toward the ring. */
export function stage(k: Kit): void {
  const R = L.ringR, n = 40, w = W.bridgeHalf, zEnd = -W.rail, z0 = -Math.sqrt(R * R - w * w), open = Math.asin((w + 0.02) / (R - 0.08));
  const g = new THREE.RingGeometry(L.tubeR + 0.03, R, n, 1); for (const up of [1, -1]) { const q = g.clone().rotateX((-up * Math.PI) / 2), p = q.getAttribute('position'), uv = q.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i)); k.add(q, up > 0 ? FIN.deck : FIN.ceil, 0, up > 0 ? 0 : -0.2, 0, 0, 0, 0, 'keep'); }
  k.add(new THREE.CylinderGeometry(R + 0.012, R + 0.012, 0.24, n, 1, true), HOME_STYLE ? G.oakS : FIN.line, 0, -0.1, 0);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * 2 * Math.PI; k.at(0, 0, 0, a, () => { k.rod([0, -0.72, -L.tubeR - 0.05], [0, -0.22, -R + 0.16], 0.022, FIN.bar, 6); k.add(bar(-0.02, -0.24, -R + 0.08, 0.02, -0.2, -L.tubeR - 0.03), FIN.bar); }); } hoop(k, L.tubeR + 0.05, 0, 2 * Math.PI, -0.72, 0.026, FIN.bar, 32, 5);
  // deck, its edges, and two ribs that deepen toward both ends
  patch(k, [[-w, 0.001, z0 + 0.2], [w, 0.001, z0 + 0.2], [w, 0.001, zEnd], [-w, 0.001, zEnd]], [[-w, 0], [w, 0], [w, 10], [-w, 10]], FIN.deck); patch(k, [[-w, -0.14, zEnd], [w, -0.14, zEnd], [w, -0.14, z0 + 0.2], [-w, -0.14, z0 + 0.2]], [[-w, 10], [w, 10], [w, 0], [-w, 0]], FIN.ceil);
  const len = -zEnd + z0 + 0.05, c: P2[] = []; for (let i = 0; i <= 20; i++) { const t = i / 20; c.push([t * len, -0.24 - 0.62 * (2 * t - 1) ** 4 - 0.05 * (2 * t - 1) ** 2]); }
  for (const s of [-1, 1]) { k.add(bar(s * w, -0.16, zEnd, s * (w + 0.045), 0.05, z0 + 0.1), HOME_STYLE ? G.oakS : FIN.line); k.at(s * (w - 0.09), 0, z0 + 0.05, Math.PI / 2, () => k.add(plate([[0, -0.13], ...c, [len, -0.13]], 0.05, 0).translate(0, 0, -0.025), HOME_STYLE ? G.green : tint(FIN.rail, 0.8))); }
  for (let i = 1; i < 12; i++) { const z = z0 + ((zEnd - z0) * i) / 12; k.add(bar(-w + 0.07, -0.26, z - 0.02, w - 0.07, -0.14, z + 0.02), FIN.bar); }
  // railings: both sides of the bridge, the stubs where the ring's own rail stops, round the landing
  for (const s of [-1, 1]) { k.at(s * w, 0, 0, Math.PI / 2, () => railing(k, -z0 + 0.05, -zEnd, 0, [-z0 + 0.02, 5.4, 7.8, 10.2, -zEnd])); k.at(0, 0, 0, 0, () => { const h = halfAt(W.wall - W.rail); railing(k, s > 0 ? w : -h, s > 0 ? h : -w, zEnd, []); }); }
  const a0 = open, a1 = 2 * Math.PI - open, rr = R - 0.08; hoop(k, rr, a0, a1, 1.08, HOME_STYLE ? 0.034 : 0.028, FIN.rail, 34);
  if (HOME_STYLE) { for (const y of [0.92, 0.13]) hoop(k, rr, a0, a1, y, 0.015, FIN.bar, 34, 4); const m = 96; for (let i = 0; i < m; i++) upright(k, a0 + ((a1 - a0) * (i + 0.5)) / m, rr, 0.13, 0.92, 0.018, 0.022, FIN.bar); } else { for (const y of [0.76, 0.46]) hoop(k, rr, a0, a1, y, 0.017, FIN.rail, 34); hoop(k, rr, a0, a1, 0.07, 0.012, tint(FIN.rail, 0.5), 34, 4); }
  for (let i = 0; i <= 8; i++) upright(k, a0 + ((a1 - a0) * i) / 8, rr, 0, i === 0 || i === 8 ? 1.2 : 1.08, 0.05, 0.05, FIN.post);
  // two lamps on the bridge
  for (const z of [-5.6, -9.9]) for (const s of [-1, 1]) lampOn(k, s * w, 1.1, z);
  door(k);
}
/** Small globe on a post top. */
export function lampOn(k: Kit, x: number, y: number, z: number): void { k.add(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6), FIN.bar, x, y + 0.17, z); if (HOME_STYLE) { k.add(new THREE.SphereGeometry(0.085, 12, 8), GLOW, x, y + 0.42, z); k.add(turn([[0.05, 0], [0.055, 0.012], [0.02, 0.04]], 10), G.brass, x, y + 0.33, z); } else { k.add(new THREE.CylinderGeometry(0.052, 0.052, 0.16, 9), GLOW, x, y + 0.42, z); for (const q of [0.34, 0.42, 0.5]) k.add(new THREE.TorusGeometry(0.066, 0.006, 4, 12).rotateX(Math.PI / 2), S.galv, x, y + q, z); k.add(turn([[0.07, 0], [0.06, 0.03], [0, 0.035]], 10), S.greyPaint, x, y + 0.5, z); } }
/** Frame of the landing's lift door, a call plate beside it, the lantern over it. */
export function door(k: Kit): void {
  const m = FIN.mullion, a = DA + 0.045; for (const s of [-1, 1]) upright(k, s * a, L.tubeR + 0.02, 0, 2.36, 0.09, 0.12, m); curved(k, L.tubeR + 0.07, -a - 0.03, a + 0.03, 2.16, 2.36, m, 4); curved(k, L.tubeR - 0.04, a, -a, 2.16, 2.36, m, 4); hoop(k, L.tubeR + 0.075, -a, a, 2.25, 0.012, GLOW, 6, 4);
  const [x, z] = at(TOWER_LIFT.callOff, L.tubeR + 0.1); k.at(x, 1.12, z, TOWER_LIFT.callOff + Math.PI, () => { k.box(-0.05, -0.11, -0.05, 0.05, 0.11, 0.012, FIN.metal, 0.006); k.turn([[0.026, 0], [0.026, 0.01], [0.02, 0.014], [0, 0.014]], { ...GLOW, e: 1.4 }, 0, 0.0, 0.012, 14, Math.PI / 2); });
}
/** One storey of the tube: steel only. Uprights stand clear of the door. */
export function tubeFrame(k: Kit): void { const m = FIN.mullion; for (let i = 0; i < 7; i++) upright(k, DA + 0.14 + ((2 * Math.PI - 2 * DA - 0.28) * i) / 6, L.tubeR + 0.015, 0, FH, 0.045, 0.06, m); for (const y of [0.0, 1.1, 2.26]) hoop(k, L.tubeR + 0.01, DA + 0.14, 2 * Math.PI - DA - 0.14, y, 0.018, m, 24, 5); hoop(k, L.tubeR + 0.01, 0, 2 * Math.PI, FH - 0.2, 0.024, m, 30, 5); }
const GLASS: Surf = { c: HOME_STYLE ? [0.55, 0.68, 0.6] : [0.5, 0.6, 0.6], r: 0.06, m: 0 };
/** Glass of one storey of the tube; the door's own leaves are apart. */
export function tubeGlass(k: Kit): void { curved(k, L.tubeR, DA + 0.045, 2 * Math.PI - DA - 0.045, 0, FH, GLASS, 28); curved(k, L.tubeR, -DA - 0.045, DA + 0.045, 2.36, FH, GLASS, 4); }
/** One sliding leaf, closed: from the middle of the door to its edge (a mirrored one makes the pair). */
export function leafFrame(k: Kit): void { const r = L.tubeR - 0.045, m = FIN.metal; for (const a of [0.012, DA]) upright(k, a, r, 0.02, 2.14, 0.03, 0.022, m); for (const y of [0.05, 1.02, 2.12]) hoop(k, r, 0.01, DA, y, 0.014, m, 5, 5); }
export function leafGlass(k: Kit): void { curved(k, L.tubeR - 0.045, 0.01, DA, 0.04, 2.12, GLASS, 4); }

/** The cabin, floor at y = 0, door toward -z. */
export function cabin(k: Kit): void {
  const r = L.cabinR, m = FIN.metal, wood = HOME_STYLE ? G.oak : S.greyPaint;
  k.turn([[r, 0], [r, -0.05], [r * 0.9, -0.16], [0.2, -0.24], [0, -0.24]], FIN.mullion, 0, 0, 0, 40); { const g = new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i)); k.add(g, HOME_STYLE ? G.herring : S.lino, 0, 0.002, 0, 0, 0, 0, 'keep'); } k.add(new THREE.TorusGeometry(r - 0.03, 0.012, 5, 40).rotateX(Math.PI / 2), m, 0, 0.006, 0);
  k.turn([[0, 2.5], [0.5, 2.5], [r - 0.16, 2.42], [r, 2.34], [r, 2.46], [r * 0.8, 2.62], [0.24, 2.72], [0, 2.72]], wood, 0, 0, 0, 40); k.add(new THREE.TorusGeometry(0.86, 0.035, 8, 44).rotateX(Math.PI / 2), { ...GLOW, e: 5 }, 0, 2.43, 0); k.add(new THREE.TorusGeometry(0.86, 0.05, 6, 44).rotateX(Math.PI / 2), m, 0, 2.47, 0);
  k.turn([[0.14, 2.7], [0.1, 2.9], [0.03, 2.95], [0.03, 3.2]], FIN.mullion, 0, 0, 0, 14);
  for (const a of [DA + 0.09, 1.62, 2.55, -2.55, -1.62, -DA - 0.09]) upright(k, a, r - 0.02, 0, 2.38, 0.035, 0.04, m); hoop(k, r - 0.09, 1.0, 2 * Math.PI - 0.95, 0.96, 0.022, HOME_STYLE ? G.oakS : S.timber, 36, 8); hoop(k, r - 0.03, DA + 0.09, 2 * Math.PI - DA - 0.09, 0.1, 0.03, m, 32, 5);
  for (const a of [1.3, 2.2, -2.2, -1.3]) { const [x, z] = at(a, r - 0.055); k.at(x, 0.96, z, a, () => k.add(bar(-0.01, -0.01, -0.04, 0.01, 0.01, 0.04), m)); }
  // the panel: a brass plate with eleven buttons, the garden's alone at the foot
  const P = TOWER_LIFT.panel, [px, pz] = at(P.off, P.r + 0.02), top = P.low + Math.ceil((TOWER_STOPS - 1) / 2) * P.pitch;
  k.at(px, 0, pz, P.off, () => { // +z of this frame looks back at the middle of the cabin
    k.box(-0.17, P.low - 0.16, -0.03, 0.17, top + 0.2, 0.0, m, 0.012); k.print(0.3, 0.09, 420, (g, w, h) => { g.fillStyle = HOME_STYLE ? '#23392b' : '#1d1b17'; g.fillRect(0, 0, w, h); text(g, 'THE TOWER', w / 2, h * 0.54, h * 0.52, '#ecd9a6', { max: w * 0.9 }); }, 0, top + 0.125, 0.002);
    for (let s = 0; s < TOWER_STOPS; s++) { const side = s === 0 ? 0 : s % 2 ? -1 : 1, x = -side * P.dx, y = P.low + Math.ceil(s / 2) * P.pitch; k.turn([[0.04, 0], [0.04, 0.008], [0.034, 0.012], [0, 0.012]], { c: [1, 0.8, 0.52], r: 0.4, m: 0, e: 0.5 }, x, y, 0, 18, Math.PI / 2); k.print(0.055, 0.055, 620, (g, w, h) => { text(g, s ? String(s) : 'G', w / 2, h * 0.54, h * 0.74, '#2a1c0a', { spacing: 0, weight: 700 }); }, x, y, 0.0135); }
  });
}
export function cabinGlass(k: Kit): void { curved(k, L.cabinR, DA + 0.09, 2 * Math.PI - DA - 0.09, 0.02, 2.36, GLASS, 26); }

/** The sun under the dome, its frame and hangers; the head of the lift under it. Frame: the axis at the garden's floor. */
export function sun(k: Kit): void {
  const y = W.sun.y, r = W.sun.r, m = HOME_STYLE ? G.brass : S.darkSteel, g = new THREE.CircleGeometry(r, 72).rotateX(Math.PI / 2), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  k.add(g, { c: m.c, r: 0.4, m: 0, p: TOW.sun }, 0, y, 0, 0, 0, 0, 'keep'); k.turn([[r + 0.02, y - 0.09], [r + 0.16, y - 0.06], [r + 0.2, y + 0.1], [r + 0.1, y + 0.3], [r * 0.6, y + 0.62], [0.5, y + 0.8], [0, y + 0.8]], m, 0, 0, 0, 72); k.add(new THREE.TorusGeometry(r + 0.05, 0.07, 8, 72).rotateX(Math.PI / 2), m, 0, y - 0.03, 0);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); if (HOME_STYLE) k.at(0, y, 0, a, () => k.add(plate([[r + 0.2, -0.09], [r + (i % 2 ? 0.75 : 1.15), 0], [r + 0.2, 0.09]], 0.03, 0).rotateX(Math.PI / 2), m, 0, 0.03, 0)); if (i % 2 === 0) k.rod([c * r * 0.8, y + 0.42, s * r * 0.8], [c * r * 1.05, W.topY + W.domeH - 1.3 - W.gardenY, s * r * 1.05], 0.03, FIN.mullion, 6); }
  const h = W.floors * W.floorH + 3.3; k.turn([[L.tubeR + 0.06, h - 0.12], [L.tubeR + 0.08, h + 0.02], [L.tubeR - 0.1, h + 0.2], [0.7, h + 0.42], [0.5, h + 0.8], [0, h + 0.8]], FIN.mullion, 0, 0, 0, 40); k.add(new THREE.TorusGeometry(L.tubeR + 0.08, 0.02, 5, 40).rotateX(Math.PI / 2), GLOW, 0, h - 0.06, 0);
}

/** One of the dome's 28 gores in the bay's frame, y = 0 on the top ring: cornice, a glowing lunette, then five coffers up to the crown. */
export function gore(k: Kit): void {
  const y0 = W.floorH, y1 = y0 + 1.25, top = W.domeH, R = W.wall, h = halfAt(0), t = HOME_STYLE ? G.oakS : tint(S.concrete, 1.15), field = HOME_STYLE ? G.cream : tint(S.concrete, 0.95), deep = HOME_STYLE ? { ...G.green, r: 0.6 } : tint(S.concrete, 0.6);
  k.add(bar(-h, y0 - 0.02, 0, h, y0 + 0.16, 0.2), t); k.add(bar(-h, y0 - 0.16, 0, h, y0 - 0.02, 0.12), t); k.add(bar(-h, y0 + 0.13, 0.16, h, y0 + 0.17, 0.24), HOME_STYLE ? G.brass : FIN.line);
  patch(k, [[-h, y0 - 0.36, 0.001], [h, y0 - 0.36, 0.001], [h, y0, 0.001], [-h, y0, 0.001]], [[-h, y0 - 0.36], [h, y0 - 0.36], [h, y0], [-h, y0]], FIN.wall); // the top ring has no slab over it: its wall goes on up
  // drum with a half-round light
  const w = 0.92, sill = y0 + 0.3, n = 12, arc: P2[] = Array.from({ length: n + 1 }, (_, i): P2 => { const a = (Math.PI * i) / n; return [w * Math.cos(a), sill + 0.8 * Math.sin(a)]; });
  for (let i = 0; i < n; i++) { const [ax, ay] = arc[i]!, [bx, by] = arc[i + 1]!, ex = (x: number): number => (x / w) * h; patch(k, [[ax, ay, 0], [ex(ax), y1, 0], [ex(bx), y1, 0], [bx, by, 0]], [[ax, ay], [ex(ax), y1], [ex(bx), y1], [bx, by]], field); patch(k, [[bx, by, -0.25], [bx, by, 0], [ax, ay, 0], [ax, ay, -0.25]], [[0, 0], [0.25, 0], [0.25, 0.2], [0, 0.2]], t); }
  for (const s of [-1, 1]) patch(k, s > 0 ? [[w, sill, 0], [h, sill, 0], [h, y1, 0], [w, sill + 0.001, 0]] : [[-h, sill, 0], [-w, sill, 0], [-w, sill + 0.001, 0], [-h, y1, 0]], [[0, 0], [1, 0], [1, 1], [0, 0.01]], field); patch(k, [[-h, y0, 0], [h, y0, 0], [h, sill, 0], [-h, sill, 0]], [[-h, 0], [h, 0], [h, 0.3], [-h, 0.3]], field);
  { const sh = new THREE.Shape([...arc.map(([x, y]) => new THREE.Vector2(x, y))]), g = new THREE.ShapeGeometry(sh), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i) - sill); k.add(g, { c: [0, 0, 0], r: 0.3, m: 0, p: TOW.lunette }, 0, 0, -0.2, 0, 0, 0, 'keep'); } for (const a of [0.45, 1, 1.57, 2.14, 2.69]) k.add(bar(-0.02, 0.0, 0, 0.02, 0.86, 0.04).rotateZ(a - Math.PI / 2), t, 0, sill, -0.17); k.add(plate([[w + 0.09, sill - 0.04], ...arc.map(([x, y]): P2 => [x * 1.1, sill + (y - sill) * 1.12]), [-w - 0.09, sill - 0.04], [-w, sill - 0.04], ...[...arc].reverse(), [w, sill - 0.04]], 0.05, 0), t);
  // coffered shell
  const prof = (u: number): [number, number] => { const a = u * 1.45; return [R * Math.cos(a), y1 + ((top - y1) * Math.sin(a)) / Math.sin(1.45)]; }, pt = (x: number, u: number, d: number): P3 => { const [r, y] = prof(u), a = u * 1.45, nr = Math.cos(a) * 0.35, ny = Math.sin(a) + 0.2, l = Math.hypot(nr, ny); return [x * r * (h / R), y + (d * ny) / l, R - r - (d * nr) / l]; };
  const strip = (x0: number, x1: number, u0: number, u1: number, d00: number, d11: number, s: Surf): void => patch(k, [pt(x0, u0, d00), pt(x1, u0, d00), pt(x1, u1, d11), pt(x0, u1, d11)], [[x0 * h, u0 * R], [x1 * h, u0 * R], [x1 * h, u1 * R], [x0 * h, u1 * R]], s);
  const us = [0, 0.25, 0.46, 0.64, 0.79, 0.91]; for (let i = 0; i < 5; i++) { const a = us[i]!, b = us[i + 1]!, m = 0.022, e = 0.78, q = 0.026, D = 0.22; strip(-1, 1, a, a + m, 0, 0, t); strip(-1, 1, b - m, b, 0, 0, t); strip(-1, -e, a + m, b - m, 0, 0, t); strip(e, 1, a + m, b - m, 0, 0, t);
    const side = (P: [P3, P3, P3, P3]): void => patch(k, P, [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], field), f = 0.6; side([pt(-e, a + m, 0), pt(e, a + m, 0), pt(f, a + m + q, D), pt(-f, a + m + q, D)]); side([pt(e, b - m, 0), pt(-e, b - m, 0), pt(-f, b - m - q, D), pt(f, b - m - q, D)]); side([pt(-e, b - m, 0), pt(-e, a + m, 0), pt(-f, a + m + q, D), pt(-f, b - m - q, D)]); side([pt(e, a + m, 0), pt(e, b - m, 0), pt(f, b - m - q, D), pt(f, a + m + q, D)]);
    strip(-f, f, a + m + q, b - m - q, D, D, deep); if (i < 4) { const [x, y, z] = pt(0, (a + b) / 2, D - 0.03); k.add(new THREE.SphereGeometry(0.085 - i * 0.012, 8, 5).scale(1, 0.5, 1), HOME_STYLE ? G.brass : S.galv, x, y, z); } }
  strip(-1, 1, us[5]!, 1, 0, 0, t);
}
