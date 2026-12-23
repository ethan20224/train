import * as THREE from 'three';
import { SEAL, SHELTER } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { Bag, S, T, block, plate, rect, turn } from '../bag';
import { shelter } from '../control';
import { AMBER, OIL, createRig } from '../light';
import { PrintSheet, drawEmblem, text, wear } from '../print';
import { F, bolts, heavy, panel, stripes } from './finish';
import { WICKETS } from './plan';
import { opening, seat, wicketView } from './wicketView';

/**
 * Blast door of the old service way: one slab of 1940 plate on overhead rollers. Open it stands in a pocket cut in the rock on the west side of the
 * tunnel; its frame is always there. Shut, the small door in it is the way through.
 */
const M = SHELTER.mouth, W = SHELTER.way, D = SEAL.tunnel, TH = D.thick, HW = W.half + 0.12, TOP = W.crown + 0.1, TRAVEL = 2 * HW + 0.16;
const vaultPts = (half: number, spring: number, crown: number, seg = 18): P2[] => { const p: P2[] = [[-half, 0], [-half, spring]]; for (let i = 1; i < seg; i++) { const a = Math.PI - (Math.PI * i) / seg; p.push([half * Math.cos(a), spring + (crown - spring) * Math.sin(a)]); } return [...p, [half, spring], [half, 0]]; };

export interface TunnelDoor { group: THREE.Group; update(door01: number, lamps01: number): void }
/** `pause` between its parts, so building it never holds a frame up for long. */
export async function buildTunnelDoor(renderer: THREE.WebGLRenderer, env: THREE.Texture, pause: () => Promise<void> = async () => undefined): Promise<TunnelDoor> {
  const group = new THREE.Group(); group.name = 'sealTunnelDoor';
  const X = M[0], Y = M[1], Z = D.z;
  const rig = createRig('sealTunnelRig', [
    { a: [X + W.half - 0.3, Y + 2.05, Z - 1.35], color: OIL, power: 9, reach: 8 }, { a: [X + W.half - 0.3, Y + 2.05, Z + 1.35], color: OIL, power: 9, reach: 8 },
    { a: [X, Y + 2.45, Z - 0.55], color: AMBER, power: 3.4, reach: 4 }, { a: [X, Y + 2.45, Z + 0.55], color: AMBER, power: 3.4, reach: 4 }, { a: [X, Y + 2.1, Z + 6], color: OIL, power: 10, reach: 10 },
  ], { env, ambient: [0.8, 0.5, 0.25], haze: [0.03, 0.017, 0.008, 0.02] });
  const mesh = (g: THREE.BufferGeometry, n: string, m: THREE.Material = rig.material): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.name = n; return o; };

  // ---- frame: two cast portals either side of the slab, a head box with the rail, a threshold it runs over
  const b = new Bag(), inner = vaultPts(W.half - 0.09, W.spring - 0.02, W.crown - 0.12), outer = vaultPts(W.half + 0.2, W.spring, W.crown + 0.14);
  const hoop = [...outer, ...[...inner].reverse()];
  for (const s of [-1, 1]) {
    const z0 = Z + (s > 0 ? TH / 2 + 0.02 : -TH / 2 - 0.02 - 0.16);
    b.add(plate(hoop, 0.16, 0.014), F.rib, T(X, Y, z0));
    const face = T(X, Y, s > 0 ? z0 + 0.16 : z0, s > 0 ? 0 : Math.PI);
    bolts(b, inner.filter((_, i) => i % 2 === 0 && i > 0 && i < inner.length - 1).map(([x, y]): readonly [number, number] => [x * 1.055, y * 1.02 + 0.0]), face, 0.02);
    for (const q of [-1, 1]) stripes(b, q * (W.half - 0.045) - 0.04, 0.12, 0.08, 1.2, face, 0.004, 0.22);
  }
  b.add(block(X - W.half, Y - 0.02, Z - TH / 2 - 0.2, X + W.half, Y + 0.008, Z + TH / 2 + 0.2, 0.004), S.oldIron);
  for (const z of [Z - 0.05, Z + 0.05]) b.add(block(X - W.half, Y + 0.004, z - 0.012, X + W.half, Y + 0.014, z + 0.012, 0.002), F.bare);
  // two amber lamps over the doorway, one on either side
  for (const s of [-1, 1]) { const m = T(X, Y + W.crown - 0.2, Z + s * (TH / 2 + 0.2), s > 0 ? 0 : Math.PI); b.add(turn([[0, 0], [0.085, 0], [0.09, 0.012], [0.09, 0.03], [0.07, 0.04], [0, 0.04]], 24).rotateX(Math.PI / 2), S.oldIron, m); for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.075, 0.0045, 6, 18, Math.PI).scale(1, 1.3, 1).rotateX(Math.PI / 2).rotateZ((i * Math.PI) / 3).translate(0, 0, 0.035), S.oldIron, m); }
  group.add(mesh(b.geometry(), 'sealTunnelFrame'));
  const glow = new THREE.MeshBasicMaterial({ name: 'sealTunnelLamp', fog: false }), bulb = new THREE.SphereGeometry(0.056, 18, 10);
  for (const s of [-1, 1]) { const o = mesh(bulb, 'sealTunnelBulb', glow); o.position.set(X, Y + W.crown - 0.2, Z + s * (TH / 2 + 0.245)); group.add(o); }

  await pause();
  // ---- the slab
  const slab = new THREE.Group(); group.add(slab);
  const c = new Bag(), at = T(X, Y, Z);
  c.add(plate(rect(-HW, 0.02, HW, TOP), TH, 0.02, [opening()]), F.body, at.clone().multiply(T(0, 0, -TH / 2)));
  const p = WICKETS.find((w) => w.id === 'tunnel')!;
  for (const s of [-1, 1]) {
    const m = at.clone().multiply(T(0, 0, (s * TH) / 2, s > 0 ? 0 : Math.PI));
    for (const q of [-1, 1]) { const x0 = q > 0 ? 0.62 : -HW + 0.06, x1 = q > 0 ? HW - 0.06 : -0.62; for (const [y0, y1] of [[0.14, 0.94], [1.0, 1.84]] as const) panel(c, x0, y0, x1, y1, m, 0.024, 0.07); }
    c.add(block(-HW + 0.06, 2.18, 0, HW - 0.06, TOP - 0.05, 0.024, 0.01), F.armour, m);
    c.add(block(-HW + 0.04, 2.0, 0, HW - 0.04, 2.15, 0.05, 0.012), F.rib, m); c.add(block(-HW + 0.04, 0.02, 0, HW - 0.04, 0.09, 0.05, 0.01), F.rib, m);
    bolts(c, [-1.12, -1.0, -0.88, 0.88, 1.0, 1.12].map((x): readonly [number, number] => [x, 2.075]), m.clone().multiply(T(0, 0, 0.05)), 0.018);
  }
  seat(c, T(p.x, p.y, p.z, Math.atan2(p.nx, p.nz)), -TH / 2, TH / 2);
  stripes(c, -TH / 2 + 0.02, 0.1, TH - 0.04, TOP - 0.2, at.clone().multiply(T(HW, 0, 0, Math.PI / 2)), 0.004, 0.3);
  slab.add(mesh(c.geometry(), 'sealTunnelSlab'));
  await pause();
  const wicket = wicketView(p, -TH / 2, rig, renderer, ['SHELTER', 'OLD PLATFORM']); slab.add(wicket.group);
  await pause();
  const sheet = new PrintSheet(1024, renderer);
  for (const s of [-1, 1]) sheet.put(1.34, 0.11, 480, at.clone().multiply(T(0, 2.075, s * (TH / 2 + 0.0525), s > 0 ? 0 : Math.PI)), (g, w, h) => { drawEmblem(g, h * 0.5, h * 0.5, h * 0.4, '#d9ceb0'); text(g, s < 0 ? 'MERIDIAN DEEP  SHELTER' : 'WICKET OPENS BY HAND', w * 0.55, h * 0.52, h * 0.5, '#d9ceb0', { max: w * 0.82, spacing: 0.14 }); wear(g, w, h, 0.9); }, { r: 0.8 });
  slab.add(mesh(sheet.bag.geometry(), 'sealTunnelPrint', rig.print(sheet.texture)));
  group.traverse((o) => { o.userData.noShadow = true; o.userData.noCapture = true; });
  return {
    group,
    update(door, lamps) {
      slab.visible = door > 0;
      slab.position.x = -TRAVEL * (1 - heavy(0, 1, door));
      wicket.update(shelter.seal.wickets.tunnel);
      const a = Math.max(lamps, door > 0 ? 0.55 : 0);
      rig.set(2, a); rig.set(3, a); glow.color.setRGB(0.05 + 3.4 * a, 0.02 + 1.35 * a, 0.006 + 0.28 * a);
    },
  };
}
