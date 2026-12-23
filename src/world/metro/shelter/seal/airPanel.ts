import * as THREE from 'three';
import { SHELTER } from '../../../../layoutMetro';
import { ROOMS } from '../plan';
import { Bag, S, T, block, circle, pipe, plate, rod, turn } from '../bag';
import { AMBER, createRig } from '../light';
import { PrintSheet, drawEmblem, text, wear } from '../print';
import { F, smooth } from './finish';

/**
 * The air plant's changeover, on the pier between the way in and the log desk: a big two-way damper with its lever, a gauge that climbs as the filters
 * take the load, and a shutter that says which air the refuge breathes. OUTSIDE AIR turns over to FILTERED in the sixth step of a drill.
 */
export interface AirPanel { group: THREE.Group; update(air01: number, lamps01: number): void }
export function buildAirPanel(renderer: THREE.WebGLRenderer, env: THREE.Texture): AirPanel {
  const group = new THREE.Group(); group.name = 'sealAirPanel';
  const r = ROOMS.plant, X = r.x0 + 0.02, Y = SHELTER.quarters.y, Z = r.z0 + 5.66, base = T(X, Y, Z, Math.PI / 2);
  const rig = createRig('sealAirRig', [{ a: [X + 1.3, Y + 2.7, Z + 0.4], color: [1, 0.79, 0.55], power: 8, reach: 6 }, { a: [X + 0.35, Y + 2.3, Z], color: AMBER, power: 2.2, reach: 3 }], { env, ambient: [1.4, 1.0, 0.62] });
  const mesh = (g: THREE.BufferGeometry, n: string, m: THREE.Material = rig.material): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.name = n; o.userData.noShadow = o.userData.noCapture = true; return o; };
  const b = new Bag();
  b.add(block(-0.5, 0.92, 0, 0.5, 2.12, 0.05, 0.014), S.greyPaint, base);
  for (const x of [-0.45, 0.45]) for (const y of [0.97, 1.52, 2.07]) b.add(turn([[0.018, 0], [0.016, 0.008], [0, 0.012]], 8).rotateX(Math.PI / 2), S.brass, base.clone().multiply(T(x, y, 0.05)));
  // damper housing; the duct drops out of it to the floor
  b.add(turn([[0.0, 0], [0.24, 0], [0.26, 0.02], [0.26, 0.12], [0.23, 0.15], [0.05, 0.16], [0, 0.16]], 40).rotateX(Math.PI / 2), S.machine, base.clone().multiply(T(-0.2, 1.32, 0.05)));
  b.add(pipe([[-0.2, 1.32, 0.09], [-0.2, 0.3, 0.09], [-0.2, 0.3, -0.1]], 0.085, 0.16, 18), S.galv, base);
  b.add(plate(circle(0, 0, 0.17, 36), 0.03, 0.004, [circle(0, 0, 0.135, 36)]), S.brass, base.clone().multiply(T(0.27, 1.32, 0.05)));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.add(rod([-0.2 + 0.2 * Math.cos(a), 1.32 + 0.2 * Math.sin(a), 0.2], [-0.2 + 0.2 * Math.cos(a), 1.32 + 0.2 * Math.sin(a), 0.215], 0.013, 8), F.bolt, base); }
  group.add(mesh(b.geometry(), 'sealAirBoard'));
  const l = new Bag(); l.add(rod([0, 0, 0], [0, 0.36, 0], 0.015, 12), F.bare); l.add(turn([[0.022, 0.33], [0.03, 0.36], [0.03, 0.43], [0.02, 0.46], [0, 0.465]], 18), S.enamelRed); l.add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 20).rotateX(Math.PI / 2), S.brass);
  const lever = new THREE.Group(); lever.applyMatrix4(base.clone().multiply(T(-0.2, 1.32, 0.235))); const arm = mesh(l.geometry(), 'sealAirLever'); lever.add(arm); group.add(lever);
  const h = new Bag(); h.add(plate([[-0.006, -0.03], [0.006, -0.03], [0.0015, 0.115], [-0.0015, 0.115]], 0.004, 0), S.enamelRed); const gauge = new THREE.Group(); gauge.applyMatrix4(base.clone().multiply(T(0.27, 1.32, 0.064))); const hand = mesh(h.geometry(), 'sealAirHand'); gauge.add(hand); group.add(gauge);
  const sheet = new PrintSheet(1024, renderer), INK = '#17120d', CREAM = '#eadfc0';
  sheet.put(0.27, 0.27, 900, base.clone().multiply(T(0.27, 1.32, 0.056)), (g, w) => { const c = w / 2; g.fillStyle = '#efe5c9'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill(); g.strokeStyle = INK; for (let i = 0; i <= 20; i++) { const a = Math.PI * (0.8 + (1.4 * i) / 20); g.lineWidth = i % 5 ? 2 : 4; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.86, c + Math.sin(a) * c * 0.86); g.lineTo(c + Math.cos(a) * c * (i % 5 ? 0.76 : 0.68), c + Math.sin(a) * c * (i % 5 ? 0.76 : 0.68)); g.stroke(); } text(g, 'FILTER LOAD', c, c * 1.4, c * 0.17, INK); text(g, 'mm', c, c * 1.62, c * 0.14, INK); }, { r: 0.2 });
  sheet.put(0.86, 0.13, 420, base.clone().multiply(T(0, 1.99, 0.0515)), (g, w, H) => { drawEmblem(g, H * 0.6, H / 2, H * 0.42, '#d8c9a4'); text(g, 'AIR SUPPLY', w * 0.54, H / 2, H * 0.62, '#d8c9a4', { spacing: 0.2 }); wear(g, w, H, 0.3); }, { r: 0.8 });
  for (const [s, x, y] of [['OUTSIDE', -0.36, 1.65], ['FILTERS', 0.0, 1.65]] as const) sheet.put(0.24, 0.06, 420, base.clone().multiply(T(x, y, 0.0515)), (g, w, H) => text(g, s, w / 2, H / 2, H * 0.7, '#d8c9a4', { max: w }), { r: 0.8 });
  const faces = ['OUTSIDE AIR', 'FILTERED'].map((s, i) => { const p = new PrintSheet(512, renderer); p.put(0.76, 0.15, 560, new THREE.Matrix4(), (g, w, H) => { g.fillStyle = i ? '#e3a03c' : '#14110f'; g.fillRect(0, 0, w, H); text(g, s, w / 2, H * 0.53, H * 0.66, i ? INK : CREAM, { spacing: 0.16, max: w * 0.92 }); }, { r: 0.45 }); return mesh(p.bag.geometry(), 'sealAirWord', rig.print(p.texture)); });
  const flip = new THREE.Group(); flip.applyMatrix4(base.clone().multiply(T(0, 1.82, 0.075))); const turner = new THREE.Group(); flip.add(turner); faces[0]!.position.z = 0.004; faces[1]!.position.z = -0.004; faces[1]!.rotation.x = Math.PI; turner.add(...faces); group.add(flip);
  group.add(mesh(sheet.bag.geometry(), 'sealAirPrints', rig.print(sheet.texture)));
  const glow = new THREE.MeshBasicMaterial({ name: 'sealAirJewel', fog: false }), jewel = mesh(new THREE.SphereGeometry(0.024, 16, 10), 'sealAirJewel', glow); jewel.position.set(X + 0.06, Y + 1.82, Z - 0.43); group.add(jewel);
  return {
    group,
    update(air, lamps) {
      const k = smooth(0.05, 0.4, air);
      arm.rotation.z = 0.72 - 1.44 * k; turner.rotation.x = Math.PI * smooth(0.4, 0.55, air);
      hand.rotation.z = 2.2 - 3.1 * smooth(0.45, 1, air) - 0.03 * Math.sin(performance.now() / 260) * air;
      glow.color.setRGB(0.09 + 3.6 * air, 0.03 + 1.5 * air, 0.012 + 0.28 * air); rig.set(1, lamps);
    },
  };
}
