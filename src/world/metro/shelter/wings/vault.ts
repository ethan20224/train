import * as THREE from 'three';
import { rng } from '../../../concourse/geo';
import { PAT, S, T, block, circle, cut, plate, rivet, rod, tint, turn, type Surf } from '../bag';
import { G } from '../lodge/finish';
import { banker, type Lodge } from '../lodge/kit';
import { leatherChair } from '../lodge/props';
import { drawEmblem, text, wear } from '../print';
import { openBook } from '../rooms/command';
import { stencil, type Draw, type Kit, type P3 } from '../rooms/kit';
import { chair, dial } from '../rooms/props';
import { COLD, GLOWS, HOME, METAL, NEUTRAL, STEEL, WOOD, WOODS, board, glow, hall, hang, side, slab, tube, wallLamp } from './kit';
import { PLINTHS, RACKS, RECORDS, SEEDS, TABLE, VD, WR } from './plan';

/**
 * The Vault of the City: what could not be left above. A round steel door four metres across, and behind it the pictures in their crates, statuary,
 * the seed bank in cold blue light and the city's records, round one long table. Hushed, and stern in both stations.
 */
const F = WR.foyer, V = WR.vault, D = VD, T1 = F.x1, T2 = V.x0;
/** Vault steel, machined and waxed; darker for what is cast. */
const LEAF: Surf = HOME ? { c: [0.4, 0.4, 0.39], r: 0.3, m: 0.95, p: PAT.brushed } : { c: [0.3, 0.3, 0.29], r: 0.42, m: 0.85, p: PAT.brushed };
const CAST: Surf = HOME ? { c: [0.05, 0.075, 0.062], r: 0.36, m: 0.35, p: PAT.paint } : { c: [0.12, 0.125, 0.115], r: 0.5, m: 0.4, p: PAT.chipped }, BOLT: Surf = { c: [0.62, 0.6, 0.56], r: 0.2, m: 1 };
const STONE: Surf = HOME ? { c: [0.36, 0.33, 0.27], r: 0.55, m: 0, p: PAT.stone } : { ...S.concrete, c: [0.25, 0.24, 0.222] }, FLOOR: Surf = HOME ? { ...S.slab, c: [0.2, 0.19, 0.165], r: 0.3 } : { ...S.screed, c: [0.17, 0.158, 0.14], r: 0.5 };

export function foyer(k: Kit): void {
  k.mood = HOME ? { ambient: [1.5, 1.2, 0.86], haze: [0.018, 0.014, 0.009, 0.006], env: 1.25 } : { ambient: [1.0, 0.76, 0.5], haze: [0.016, 0.012, 0.007, 0.01], env: 1.1 };
  hall(k, 'foyer', { wall: STONE, floor: FLOOR, beams: 'z', pitch: 2.5, beamDepth: 0.34 }, {}, ['e', D.z, D.y, D.r + 0.02]);
  const c = D.z;
  // the frame: a stepped ring of cast steel let into the rock, bolted all round, and the lining of the opening behind it
  k.at(T1, F.y + D.y, c, -Math.PI / 2, () => {
    const ring = (r0: number, r1: number, z0: number, d: number, s: Surf): void => k.add(plate(circle(0, 0, r1, 72), d, 0.012, [circle(0, 0, r0, 72)]), s, 0, 0, z0);
    ring(2.13, 2.62, -0.05, 0.17, CAST); ring(2.05, 2.16, -0.05, 0.24, LEAF); for (let i = 0; i < 36; i++) { const a = (i * Math.PI) / 18 + 0.087; k.many('frameBolt', (b) => { b.add(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 6).rotateX(Math.PI / 2), BOLT); b.add(new THREE.CylinderGeometry(0.072, 0.072, 0.012, 16).rotateX(Math.PI / 2).translate(0, 0, -0.022), LEAF); }, 2.38 * Math.cos(a), 2.38 * Math.sin(a), 0.145); }
    // seats the leaf's steps close on, then the lining through the wall
    const lining = (r: number, z0: number, z1: number, s: Surf): void => k.add(new THREE.CylinderGeometry(r, r, Math.abs(z1 - z0), 72, 1, true).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), s);
    lining(2.05, 0.16, -0.12, LEAF); ring(1.9, 2.06, -0.13, 0.03, LEAF); lining(1.9, -0.12, -0.36, LEAF); ring(D.r, 1.91, -0.37, 0.03, LEAF); lining(D.r, -0.36, T1 - T2 - 0.01, CAST);
    for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; k.add(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 14).rotateX(Math.PI / 2), { c: [0.02, 0.02, 0.02], r: 0.6, m: 0.5 }, 1.985 * Math.cos(a), 1.985 * Math.sin(a), -0.098); } // sockets of the bolts
    for (const z of [-0.75, -1.35]) k.add(new THREE.TorusGeometry(D.r - 0.02, 0.03, 8, 64), LEAF, 0, 0, z); k.add(new THREE.TorusGeometry(D.r - 0.03, 0.012, 6, 64), { c: NEUTRAL, r: 0.5, m: 0, e: 3 }, 0, 0, -1.05);
  });
  // deck through the opening, at the vault's floor
  const w = Math.sqrt(D.r ** 2 - (D.y - 0.5) ** 2) - 0.02; k.box(D.sillX, F.y + 0.38, c - w, T2 + 0.02, V.y, c + w, { ...STEEL, p: 0 }, 0.006); for (let i = 0; i < 9; i++) k.box(D.sillX + 0.06 + i * 0.135, V.y, c - w + 0.1, D.sillX + 0.085 + i * 0.135, V.y + 0.005, c + w - 0.1, tint(LEAF, 0.6), 0.001);
  // hinge post on the wall
  k.at(D.hinge[0], F.y + D.y, D.hinge[1], 0, () => { for (const y of [-0.95, 0.95]) { k.add(turn([[0, -0.26], [0.2, -0.26], [0.2, 0.26], [0, 0.26]], 24), CAST, 0, y, 0); k.box(0, y - 0.22, -0.16, 0.42, y + 0.22, 0.16, CAST, 0.02); for (const q of [-0.285, 0.285]) k.turn([[0.14, 0], [0.13, 0.03], [0, 0.035]], BOLT, 0, y + (q > 0 ? 0.26 : -0.295), 0, 16); } k.rod([0, -1.3, 0], [0, 1.3, 0], 0.09, LEAF, 20); });
  // the leaf's path is painted on the floor: nobody stands there
  const R = 4.3; k.flat(2 * R + 0.3, 2 * R + 0.3, 76, (g, W, H) => { const s = W / (2 * R + 0.3); g.translate(W / 2, H / 2); g.strokeStyle = '#b98a1f'; g.lineWidth = 0.1 * s; g.beginPath(); g.arc(0, 0, R * s, Math.PI, Math.PI * 1.5); g.stroke(); g.beginPath(); g.arc(0, 0, R * s, Math.PI * 0.86, Math.PI); g.stroke(); g.save(); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, (R - 0.08) * s, Math.PI * 0.86, Math.PI * 1.5); g.clip(); g.strokeStyle = 'rgba(185,138,31,0.32)'; g.lineWidth = 0.08 * s; for (let i = -30; i < 30; i++) { g.beginPath(); g.moveTo(-W, i * 0.42 * s); g.lineTo(0, i * 0.42 * s - W * 0.8); g.stroke(); } g.restore(); g.setTransform(1, 0, 0, 1, 0, 0); wear(g, W, H, 0.6, 5); }, D.hinge[0], F.y + 0.006, D.hinge[1], 0, undefined, { r: 0.8 });
  // the post it is worked from
  k.at(D.post[0], F.y, D.post[1], -Math.PI / 2 - 0.35, () => {
    k.shade(-0.16, 0.16, -0.16, 0.16); k.turn([[0.17, 0], [0.17, 0.03], [0.09, 0.05], [0.075, 0.9], [0.1, 0.94]], CAST, 0, 0, 0, 24); k.at(0, 1.0, 0, 0, () => { k.add(block(-0.19, -0.09, -0.12, 0.19, 0.13, 0.12, 0.03).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.5)), CAST); });
    k.at(0, 1.04, 0.1, 0, () => { k.print(0.3, 0.05, 420, (g, a, b) => { g.fillStyle = HOME ? '#c9a552' : '#ddd2b2'; g.fillRect(0, 0, a, b); text(g, 'CITY VAULT', a / 2, b * 0.55, b * 0.7, '#1c1712', { max: a * 0.9 }); }, 0, 0.05, 0.02, 0, -0.5, 0, undefined, { r: 0.4, m: HOME ? 0.5 : 0 }); k.add(new THREE.SphereGeometry(0.036, 16, 10), { c: [0.85, 0.3, 0.05], r: 0.25, m: 0, e: 1.4 }, 0, -0.02, 0.06); k.add(new THREE.TorusGeometry(0.047, 0.01, 8, 22), METAL, 0, -0.02, 0.055, 0, -0.5); });
  });
  // over the door: what is behind it
  side(k, F, 'e', (sg) => k.at(sg * c, 0, 0, 0, () => {
    k.print(6.2, 0.62, 240, (g, W, H) => { g.font = `600 ${H * 0.62}px "Copperplate", "Baskerville", Georgia, serif`; g.letterSpacing = `${H * 0.13}px`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [dx, col] of [[2, 'rgba(0,0,0,0.6)'], [0, HOME ? '#d9ad5e' : '#cfc3a0']] as const) { g.fillStyle = col; g.fillText('THE VAULT OF THE CITY', W / 2 + dx, H / 2 + dx, W * 0.97); } if (!HOME) wear(g, W, H, 0.5, 21); }, 0, 4.98, 0.008, 0, 0, 0, undefined, { r: 0.45, m: HOME ? 0.6 : 0 });
  }));
  side(k, F, 'n', (sg) => { k.at(sg * 100.4, 0, 0, 0, () => { slab(k, -1.05, 1.15, 0, 1.05, 2.45, 0.05, WOODS); k.print(1.94, 1.14, 330, charter, 0, 1.8, 0.052, 0, 0, 0, undefined, { r: 0.6 }); glow(k, 2.6, 1.8, 0, 2.0, 0.06, 0.3); wallLamp(k, 1.6, 2.35, 5, 5); }); k.at(sg * 103.2, 0, 0, 0, () => { dial(k, 0, 1.75, 0.01, 0.16, '\u00b0C', 0.42); dial(k, 0, 1.34, 0.01, 0.16, '% RH', 0.5); }); });
  side(k, F, 's', (sg) => { k.at(sg * 98.6, 0, 0, 0, () => wallLamp(k, 0, 2.35, 4, 5)); });
  // light: two lamps rake the leaf from above, so its rings and bolts are read
  for (const z of [40.3, 44.5]) hang(k, 101.2, F.y + 4.35, z, F.y + F.h, 34, { r: 0.34, reach: 7, cut: 0.05 }); k.lamp(98.4, F.y + 3.2, c, 8, { reach: 8, color: GLOWS });
  k.lamp(105.4, F.y + 3.2, c, 3.2, { reach: 3.2, color: NEUTRAL }); // the ring of light in the lining
}
const charter: Draw = (g, w, h) => {
  g.fillStyle = '#e4d8b4'; g.fillRect(0, 0, w, h); drawEmblem(g, w / 2, h * 0.13, h * 0.075, '#7a2c18'); text(g, 'KEPT HERE FOR THE CITY', w / 2, h * 0.28, h * 0.075, '#7a2c18', { weight: 700, spacing: 0.12, max: w * 0.9 });
  ['412 pictures, 96 bronzes and marbles', '31,000 kinds of seed, at four degrees', 'Every deed, birth and map since 1804', 'The tower clock of the old market, still going'].forEach((s, i) => text(g, s, w / 2, h * (0.42 + i * 0.105), h * 0.062, '#2a251c', { weight: 500, spacing: 0.02, max: w * 0.88 })); text(g, 'Speak softly. Clean hands. It goes back up when we do.', w / 2, h * 0.9, h * 0.056, '#7a2c18', { weight: 500, spacing: 0.02, max: w * 0.9 });
};

// ---- the door's moving parts: each about the hinge's axis or the leaf's own middle -------------------------------------------------------------
/** The leaf, shut, seen from its hinge: +z through the wall toward the vault, -x to the opening's middle. Its middle is (-DX, 0, 0). */
export const DX = D.hinge[1] - D.z;
export function leaf(k: Kit): void {
  k.at(-DX, 0, 0, 0, () => {
    // stepped plug: three rings, each a little smaller, toward the vault; the face looks to the foyer (-z)
    const disc = (r: number, z0: number, z1: number, s: Surf): void => k.add(turn([[0, z0], [r - 0.02, z0], [r, z0 + 0.02], [r, z1 - 0.02], [r - 0.02, z1], [0, z1]], 72).rotateX(Math.PI / 2), s);
    disc(D.leafR, -0.2, 0.12, LEAF); disc(1.87, 0.1, 0.42, LEAF); disc(D.r - 0.03, 0.4, 0.62, CAST);
    // outer face: concentric steps, a ring of bolt heads, the arms of the bolt work under a glass-smooth boss
    k.at(0, 0, -0.2, Math.PI, () => {
      const ring = (r0: number, r1: number, d: number, s: Surf, z = 0): void => k.add(plate(circle(0, 0, r1, 72), d, 0.01, [circle(0, 0, r0, 72)]), s, 0, 0, z); ring(1.72, 1.97, 0.07, CAST); ring(1.32, 1.4, 0.05, METAL); ring(0.62, 0.78, 0.06, CAST);
      for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; k.many('leafRivet', (b) => b.add(rivet(0.052), BOLT), 1.845 * Math.cos(a), 1.845 * Math.sin(a), 0.07); }
      for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; k.at(0, 0, 0, 0, () => { k.add(cut(0.74, -0.045, 0.01, 1.74, 0.045, 0.085, 0.012).applyMatrix4(new THREE.Matrix4().makeRotationZ(a)), LEAF); k.add(cut(1.42, -0.085, 0, 1.6, 0.085, 0.13, 0.016).applyMatrix4(new THREE.Matrix4().makeRotationZ(a)), CAST); }); }
      k.print(0.9, 0.9, 260, (g, W) => { const c = W / 2; g.translate(c, c); for (const [i, ch] of [...'VAULT OF THE CITY \u00b7 1962 \u00b7 '].entries()) { g.save(); g.rotate((i / 27) * Math.PI * 2 - Math.PI / 2); g.translate(0, -c * 0.86); g.font = `700 ${c * 0.13}px "Gill Sans", "Helvetica Neue", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = HOME ? '#e2b768' : '#ddd2b2'; g.fillText(ch, 0, 0); g.restore(); } }, 0, 0, 0.004, 0, 0, 0, undefined, { r: 0.4 });
    });
    // inner face, seen once it stands open: glazed bolt work, wheel for whoever is inside
    k.at(0, 0, 0.62, 0, () => { k.add(plate(circle(0, 0, 1.45, 60), 0.05, 0.01, [circle(0, 0, 1.33, 60)]), METAL); for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; k.add(rod([0.5 * Math.cos(a), 0.5 * Math.sin(a), 0.05], [1.62 * Math.cos(a), 1.62 * Math.sin(a), 0.05], 0.034, 10), BOLT); } k.add(plate(circle(0, 0, 0.56, 48), 0.09, 0.012), CAST); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 26).rotateX(Math.PI / 2), METAL, 0.82 * Math.cos(a), 0.82 * Math.sin(a), 0.07); k.add(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 14).rotateX(Math.PI / 2), BOLT, 0.82 * Math.cos(a), 0.82 * Math.sin(a), 0.08); } });
  });
  // the arm that carries it: a crane hinge, two straps meeting on the boss
  k.at(0, 0, -0.34, 0, () => { for (const y of [-0.95, 0.95]) { k.add(plate([[0.24, y - 0.2], [0.24, y + 0.2], [-DX * 0.62, y * 0.5 + 0.12], [-DX * 0.62, y * 0.5 - 0.12]], 0.16, 0.02), CAST, 0, 0, -0.02); k.add(turn([[0, -0.2], [0.23, -0.2], [0.23, 0.2], [0, 0.2]], 26), CAST, 0, y, 0.34); k.box(-0.02, y - 0.19, 0, 0.23, y + 0.19, 0.34, CAST, 0.02); } });
}
/** The big wheel on its boss, about its own axis (z). */
export function wheel(k: Kit): void {
  k.add(new THREE.TorusGeometry(0.62, 0.036, 12, 56), METAL); for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5 + 0.3; k.add(rod([0.1 * Math.cos(a), 0.1 * Math.sin(a), 0], [0.62 * Math.cos(a), 0.62 * Math.sin(a), 0], 0.028, 10, 0.022), METAL); k.add(rod([0.62 * Math.cos(a), 0.62 * Math.sin(a), 0], [0.8 * Math.cos(a), 0.8 * Math.sin(a), 0], 0.026, 10, 0.034), METAL); k.add(new THREE.SphereGeometry(0.05, 14, 10), METAL, 0.81 * Math.cos(a), 0.81 * Math.sin(a), 0); }
  k.add(turn([[0.19, -0.24], [0.17, -0.05], [0.15, 0.06], [0.08, 0.1], [0, 0.11]], 32).rotateX(Math.PI / 2), CAST); k.add(new THREE.TorusGeometry(0.155, 0.014, 8, 32), METAL, 0, 0, 0.055);
}
/** Twenty-four bolts round the leaf, drawn as one ring that shrinks home. About the leaf's middle, axis z. */
export function bolts(k: Kit): void { for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; k.add(rod([1.6 * Math.cos(a), 1.6 * Math.sin(a), 0], [2.02 * Math.cos(a), 2.02 * Math.sin(a), 0], 0.052, 14), BOLT); } }
/** Gangway, down: hinged at the sill, x from 0 to -length. */
export function gangway(k: Kit): void {
  const L = Math.hypot(D.ramp, 0.5), w = D.half; k.box(-L, -0.055, -w, 0.0, -0.012, w, STEEL, 0.004); for (const s of [-1, 1]) k.box(-L, -0.07, s * w - 0.02, 0, 0.03, s * w + 0.02, CAST, 0.006); for (let i = 0; i < 15; i++) k.box(-L + 0.1 + (i * (L - 0.2)) / 14 - 0.012, -0.014, -w + 0.04, -L + 0.1 + (i * (L - 0.2)) / 14 + 0.012, 0.0, w - 0.04, tint(LEAF, 0.7), 0.002);
  k.rod([0, -0.03, -w], [0, -0.03, w], 0.04, LEAF, 14);
}

// ---- inside --------------------------------------------------------------------------------------------------------------------------------
const TITLES = ['HARBOUR AT DAWN', 'THE MARKET, 1884', 'PORTRAIT OF A CLOCKMAKER', 'WINTER, NORTH BANK', 'THE FIRST TRAIN', 'STILL LIFE WITH LAMP', 'GIRL ON THE BRIDGE', 'THE OLD TERMINUS', 'ORCHARD IN RAIN', 'THREE SISTERS', 'SNOW ON THE VIADUCT', 'THE SEAMSTRESS'], ROOMS = ['CITY MUSEUM', 'NATIONAL GALLERY', 'HARBOUR MUSEUM', 'TOWN HALL'];
/** Stencilled side of a crate: number, owner, title, this way up, glass. */
const crateFace = (i: number): Draw => (g, w, h) => {
  const ink = 'rgba(24,18,12,0.86)', st = (s: string, x: number, y: number, a: number, b: number, c = ink): void => { g.save(); g.translate(x, y); stencil(g, s, a, b, c); g.restore(); }, r = rng(300 + i * 7);
  st(ROOMS[i % 4]!, w * 0.06, h * 0.08, w * 0.62, h * 0.13); st(`No. ${117 + i * 23}`, w * 0.06, h * 0.24, w * 0.4, h * 0.1, 'rgba(130,34,18,0.9)'); st(TITLES[i % TITLES.length]!, w * 0.06, h * 0.72, w * 0.72, h * 0.1); st(i % 3 ? 'FRAGILE' : 'KEEP DRY', w * 0.06, h * 0.85, w * 0.36, h * 0.08, 'rgba(130,34,18,0.9)');
  g.fillStyle = ink; for (const x of [0.79, 0.88]) { g.beginPath(); g.moveTo(w * x, h * 0.32); g.lineTo(w * x, h * 0.16); g.lineTo(w * (x - 0.03), h * 0.16); g.lineTo(w * (x + 0.015), h * 0.07); g.lineTo(w * (x + 0.06), h * 0.16); g.lineTo(w * (x + 0.03), h * 0.16); g.lineTo(w * (x + 0.03), h * 0.32); g.fill(); } // this way up
  g.lineWidth = h * 0.014; g.strokeStyle = ink; g.beginPath(); g.moveTo(w * 0.8, h * 0.72); g.lineTo(w * 0.9, h * 0.72); g.quadraticCurveTo(w * 0.9, h * 0.81, w * 0.85, h * 0.82); g.quadraticCurveTo(w * 0.8, h * 0.81, w * 0.8, h * 0.72); g.moveTo(w * 0.85, h * 0.82); g.lineTo(w * 0.85, h * 0.89); g.moveTo(w * 0.81, h * 0.895); g.lineTo(w * 0.89, h * 0.895); g.stroke(); // glass
  g.save(); g.translate(w * (0.6 + 0.08 * r()), h * 0.52); g.rotate(-0.12 + 0.2 * r()); g.fillStyle = '#d9caa0'; g.fillRect(-w * 0.13, -h * 0.07, w * 0.26, h * 0.14); g.fillStyle = '#2a251c'; for (let q = 0; q < 4; q++) g.fillRect(-w * 0.11, h * (-0.045 + q * 0.028), w * (0.1 + 0.11 * r()), h * 0.008); g.restore(); wear(g, w, h, 0.35, 90 + i);
};
const PINE: Surf = HOME ? { c: [0.42, 0.27, 0.13], r: 0.7, m: 0, p: PAT.plankV } : { c: [0.32, 0.21, 0.11], r: 0.75, m: 0, p: PAT.plankV };
/** A flat crate for one picture, standing on its edge: length l along x, height h, d thick. Face on +z printed. */
function pictureCrate(k: Kit, x: number, z: number, l: number, h: number, d: number, i: number, y = 0): void {
  k.at(x, y, z, 0, () => {
    const s = tint(PINE, 0.82 + 0.3 * Math.abs(Math.sin(i * 5.3))), f = tint(s, 1.12); k.box(-l / 2, 0, -d / 2, l / 2, h, d / 2, s, 0.004);
    for (const q of [-1, 1]) for (const e of [-1, 1]) { k.box(-l / 2, q > 0 ? h - 0.09 : 0, e * d / 2 - 0.009, l / 2, q > 0 ? h : 0.09, e * d / 2 + 0.009, f, 0.003); k.box(q > 0 ? l / 2 - 0.09 : -l / 2, 0.09, e * d / 2 - 0.009, q > 0 ? l / 2 : -l / 2 + 0.09, h - 0.09, e * d / 2 + 0.009, f, 0.003); }
    k.print(l - 0.22, h - 0.22, 118, crateFace(i % 12), 0, h / 2, d / 2 + 0.002, 0, 0, 0, `crate${i % 12}_${l > 1.6 ? 1 : 0}`, { r: 0.85 });
  });
}
/** A row of picture crates in a slotted timber rack; its ends face the middle way, its long sides the aisles. Local: x across the row, z along it. */
function pictureRow(k: Kit, n: number): void {
  const w = RACKS.w, L = RACKS.z1 - RACKS.z0, r = rng(40 + n), H = 2.75; k.shade(-w / 2, w / 2, -L / 2, L / 2);
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (let i = 0; i <= 4; i++) { const z = -L / 2 + 0.06 + ((L - 0.12) * i) / 4; k.box(x - 0.045, 0, z - 0.045, x + 0.045, H, z + 0.045, HOME ? G.oakV : S.timberV, 0.006); }
  for (const y of [0.1, 1.72, H - 0.05]) for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box(x - 0.03, y - 0.05, -L / 2, x + 0.03, y + 0.04, L / 2, WOODS, 0.005); for (const y of [0.1, 1.72]) k.box(-w / 2 + 0.08, y - 0.03, -L / 2 + 0.03, w / 2 - 0.08, y, L / 2 - 0.03, tint(WOODS, 0.6), 0.004);
  // crates turned broadside to each aisle, and one across the end where people come in
  for (const s of [-1, 1]) k.at(0, 0, 0, (s * Math.PI) / 2, () => { let z = -L / 2 + 0.12, i = n * 7 + (s > 0 ? 3 : 0); while (z < L / 2 - 1.0) { const l = Math.min(1.1 + 0.8 * r(), L / 2 - 0.12 - z), h = 0.95 + 0.5 * r(); pictureCrate(k, z + l / 2, w / 2 - 0.13 - 0.05 * r(), l - 0.06, h, 0.15, i, 0.12); if (r() < 0.55) pictureCrate(k, z + l / 2 + 0.05, w / 2 - 0.34, l - 0.2, h + 0.14, 0.13, i + 5, 0.12); z += l; i++; } z = -L / 2 + 0.15; while (z < L / 2 - 0.8) { const l = Math.min(0.75 + 0.6 * r(), L / 2 - 0.1 - z), h = 0.62 + 0.3 * r(); if (r() < 0.85) pictureCrate(k, z + l / 2, w / 2 - 0.16, l - 0.07, h, 0.13, i, 1.74); z += l; i++; } });
  k.at(0, 0, L / 2, 0, () => { k.box(-0.42, 2.0, 0.0, 0.42, 2.36, 0.03, WOODS, 0.005); k.print(0.78, 0.3, 300, board(`Pictures ${'ABCDE'[n]}`, `${1 + n * 84} - ${(n + 1) * 84}`), 0, 2.18, 0.032, 0, 0, 0, undefined, { r: 0.45 }); });
}
/** One picture out of its crate, on an easel by the table: somebody is looking after it. */
const painting: Draw = (g, w, h) => {
  const r = rng(77), l = g.createLinearGradient(0, 0, 0, h * 0.6); l.addColorStop(0, '#5b7d94'); l.addColorStop(0.6, '#e2c08c'); l.addColorStop(1, '#eab678'); g.fillStyle = l; g.fillRect(0, 0, w, h * 0.62); g.fillStyle = '#e9d9a8'; g.beginPath(); g.arc(w * 0.66, h * 0.4, h * 0.05, 0, 7); g.fill();
  g.fillStyle = '#4d5a5e'; for (let i = 0; i < 26; i++) { const x = r() * w, a = w * (0.02 + 0.04 * r()), b = h * (0.05 + 0.16 * r() ** 2); g.fillRect(x, h * 0.6 - b, a, b); if (r() < 0.25) { g.beginPath(); g.moveTo(x, h * 0.6 - b); g.lineTo(x + a / 2, h * 0.6 - b - h * 0.1); g.lineTo(x + a, h * 0.6 - b); g.fill(); } }
  const s = g.createLinearGradient(0, h * 0.6, 0, h); s.addColorStop(0, '#c99d6c'); s.addColorStop(1, '#2f4a52'); g.fillStyle = s; g.fillRect(0, h * 0.6, w, h * 0.4); for (let i = 0; i < 420; i++) { g.fillStyle = ['rgba(240,210,150,0.35)', 'rgba(40,64,74,0.4)', 'rgba(140,110,80,0.3)'][i % 3]!; const y = h * (0.6 + 0.4 * r()); g.fillRect(r() * w, y, w * (0.02 + 0.05 * r()), 1 + 2 * r()); }
  for (const [x, y, q] of [[0.24, 0.72, 1], [0.5, 0.67, 0.6], [0.8, 0.77, 1.2]] as const) { g.fillStyle = '#241d18'; g.beginPath(); g.moveTo(w * x - h * 0.09 * q, h * y); g.lineTo(w * x + h * 0.09 * q, h * y); g.lineTo(w * x + h * 0.06 * q, h * y + h * 0.028 * q); g.lineTo(w * x - h * 0.06 * q, h * y + h * 0.028 * q); g.fill(); g.fillStyle = q > 0.8 ? '#b65a34' : '#cdb58c'; g.beginPath(); g.moveTo(w * x, h * y - h * 0.2 * q); g.lineTo(w * x + h * 0.075 * q, h * y - h * 0.015); g.lineTo(w * x, h * y - h * 0.015); g.fill(); }
};
function easel(k: Kit): void {
  for (const s of [-1, 1]) k.rod([s * 0.1, 1.95, -0.05], [s * 0.42, 0, 0.12], 0.02, WOODS); k.rod([0, 1.9, -0.08], [0, 0, -0.62], 0.018, WOODS); k.box(-0.5, 0.62, 0.02, 0.5, 0.66, 0.14, WOODS); k.shade(-0.45, 0.45, -0.6, 0.15, 0.4);
  k.at(0, 0.66, 0.075, 0, () => { const m = new THREE.Matrix4().makeRotationX(-0.12), gold: Surf = { c: [0.6, 0.38, 0.13], r: 0.38, m: 0.8 }; for (const [a, b, c, d] of [[-0.62, 0, 0.62, 0.1], [-0.62, 0.78, 0.62, 0.88], [-0.62, 0.1, -0.52, 0.78], [0.52, 0.1, 0.62, 0.78]] as const) k.add(cut(a, b, -0.03, c, d, 0.035, 0.016).applyMatrix4(m), gold); k.at(0, 0, 0, 0, () => k.print(1.04, 0.68, 330, painting, 0, 0.436, -0.044, 0, -0.12, 0, undefined, { r: 0.4 })); });
}

const marble: Surf = { c: [0.66, 0.63, 0.57], r: 0.34, m: 0, p: PAT.stone }, bronze: Surf = { c: [0.19, 0.115, 0.05], r: 0.36, m: 0.85 }, verd: Surf = { c: [0.1, 0.17, 0.13], r: 0.55, m: 0.4 };
/** Statuary: five things on plinths, one of them the market clock. Each stands on y = 0, its plinth below. */
function statue(k: Kit, i: number): void {
  if (i === 0) { // draped standing figure: a twisted column of cloth, shoulders, head
    const g = new THREE.CylinderGeometry(0.2, 0.33, 1.25, 48, 26), p = g.getAttribute('position'); for (let n = 0; n < p.count; n++) { const y = p.getY(n) / 1.25 + 0.5, a = Math.atan2(p.getZ(n), p.getX(n)), r = Math.hypot(p.getX(n), p.getZ(n)) * (1 - 0.32 * Math.exp(-(((y - 0.66) / 0.13) ** 2)) + 0.2 * Math.exp(-(((y - 0.86) / 0.1) ** 2))) * (1 + (0.09 - 0.05 * y) * Math.sin(a * 9 + y * 5 + 1.4 * Math.sin(y * 4))), lean = 0.05 * Math.sin(y * 3.1); if (r > 0.01) p.setXYZ(n, r * Math.cos(a) * 1.12 + lean, p.getY(n), r * Math.sin(a) * 0.8); } g.computeVertexNormals(); k.add(g, marble, 0, 0.64, 0);
    k.add(turn([[0.2, 0], [0.24, 0.05], [0.17, 0.14], [0.07, 0.19], [0.062, 0.27]], 26).scale(1.08, 1, 0.75), marble, 0.02, 1.2, 0); k.add(new THREE.SphereGeometry(0.105, 24, 18).scale(0.86, 1.18, 0.98), marble, 0.03, 1.55, 0.01); k.add(new THREE.SphereGeometry(0.115, 20, 14).scale(0.92, 0.92, 1), marble, 0.03, 1.59, -0.025); k.add(new THREE.SphereGeometry(0.05, 14, 10), marble, 0.03, 1.58, -0.14); k.pipe([[0.24, 1.3, 0], [0.33, 1.06, 0.06], [0.16, 0.9, 0.23]], 0.045, marble, 0.14, 12); k.pipe([[-0.2, 1.3, 0], [-0.36, 1.12, 0.03], [-0.42, 1.42, 0.12]], 0.043, marble, 0.12, 12); k.add(turn([[0, 0], [0.07, 0.01], [0.09, 0.05], [0.05, 0.075], [0, 0.06]], 20), bronze, -0.42, 1.44, 0.13);
  } else if (i === 1) { // amphora
    k.turn([[0, 0], [0.12, 0], [0.13, 0.03], [0.06, 0.07], [0.12, 0.2], [0.27, 0.45], [0.3, 0.62], [0.22, 0.8], [0.09, 0.9], [0.08, 1.05], [0.14, 1.12], [0.13, 1.14], [0.07, 1.08]], { c: [0.32, 0.12, 0.05], r: 0.5, m: 0 }, 0, 0, 0, 40); for (const y of [0.4, 0.66]) k.turn([[0.262 + (y > 0.5 ? 0.036 : 0), 0], [0.268 + (y > 0.5 ? 0.034 : 0), 0.02], [0.262 + (y > 0.5 ? 0.036 : 0), 0.04]], S.bakeliteBlack, 0, y, 0, 40); for (const s of [-1, 1]) k.pipe([[s * 0.09, 1.0, 0], [s * 0.25, 1.0, 0], [s * 0.24, 0.76, 0]], 0.018, { c: [0.32, 0.12, 0.05], r: 0.5, m: 0 }, 0.08, 10);
  } else if (i === 2) { // horse's head, bronze: a swept neck and a long skull
    const L: Array<readonly [number, number, number, number]> = [[-0.18, 0, 0.3, 0.17], [-0.14, 0.25, 0.25, 0.15], [-0.05, 0.5, 0.2, 0.12], [0.06, 0.7, 0.16, 0.1], [0.17, 0.78, 0.13, 0.088], [0.3, 0.7, 0.1, 0.075], [0.42, 0.57, 0.075, 0.06], [0.5, 0.48, 0.066, 0.056], [0.535, 0.44, 0.03, 0.03]]; const n = 22, pos: number[] = [], id: number[] = []; L.forEach(([x, y, a, b], q) => { const p = L[Math.min(q + 1, L.length - 1)]!, o = L[Math.max(q - 1, 0)]!, t = Math.atan2(p[1] - o[1], p[0] - o[0]); for (let j = 0; j < n; j++) { const u = (j / n) * 6.2832; pos.push(x - Math.sin(t) * a * Math.cos(u), y + Math.cos(t) * a * Math.cos(u), b * Math.sin(u)); } }); for (let q = 0; q + 1 < L.length; q++) for (let j = 0; j < n; j++) { const a = q * n + j, b = q * n + ((j + 1) % n); id.push(a, b, a + n, b, b + n, a + n); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(id); g.computeVertexNormals(); k.add(g, verd, -0.08, 0, 0);
    for (const s of [-1, 1]) { k.add(new THREE.ConeGeometry(0.035, 0.15, 10), verd, 0.02, 0.92, s * 0.055, 0, 0, 0.15); k.add(new THREE.SphereGeometry(0.016, 10, 8), S.bakeliteBlack, 0.17, 0.77, s * 0.083); } for (let q = 0; q < 11; q++) k.add(cut(-0.05, -0.06, -0.02, 0.06, 0.07, 0.02, 0.014), tint(verd, 0.8), -0.33 + 0.026 * q, 0.2 + 0.062 * q, 0, 0, 0, -0.5 - 0.05 * q);
  } else if (i === 3) { // armillary sphere
    k.turn([[0.2, 0], [0.2, 0.03], [0.05, 0.07], [0.035, 0.3], [0.06, 0.34], [0.025, 0.38]], bronze, 0, 0, 0, 28); for (const [rx, rz, r] of [[0, 0, 0.36], [Math.PI / 2, 0, 0.355], [0.9, 0.3, 0.35], [Math.PI / 2, 0.41, 0.34]] as const) k.add(new THREE.TorusGeometry(r, 0.012, 8, 56), METAL, 0, 0.76, 0, 0, rx, rz); k.add(new THREE.SphereGeometry(0.075, 20, 14), bronze, 0, 0.76, 0); k.rod([-0.16, 0.42, 0], [0.16, 1.1, 0], 0.008, METAL);
  } else { // the market clock, taken down whole
    k.at(0, 0.78, 0, -Math.PI / 2, () => { for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => { k.add(turn([[0.6, 0], [0.62, 0.12], [0.56, 0.16], [0.55, 0.13]], 56).rotateX(Math.PI / 2), verd); k.add(new THREE.CircleGeometry(0.56, 48), { c: [1, 0.86, 0.62], r: 0.3, m: 0, e: 0.55 }, 0, 0, 0.128); k.print(1.1, 1.1, 260, clockFace, 0, 0, 0.131, 0, 0, 0, 'clock', { r: 0.4 }); }); k.add(plate([[-0.5, -0.78], [0.5, -0.78], [0.42, -0.6], [0.2, -0.52], [-0.2, -0.52], [-0.42, -0.6]], 0.3, 0.02), verd, 0, 0, -0.15); k.turn([[0.1, 0], [0.12, 0.05], [0.04, 0.12], [0.05, 0.17], [0, 0.26]], bronze, 0, 0.6, 0, 20); });
  }
}
const clockFace: Draw = (g, w) => { const c = w / 2; g.strokeStyle = g.fillStyle = '#1c1712'; for (let i = 0; i < 60; i++) { const a = (i * Math.PI) / 30; g.lineWidth = i % 5 ? w * 0.004 : w * 0.012; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.96, c + Math.sin(a) * c * 0.96); g.lineTo(c + Math.cos(a) * c * (i % 5 ? 0.92 : 0.88), c + Math.sin(a) * c * (i % 5 ? 0.92 : 0.88)); g.stroke(); } ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((s, i) => { g.save(); g.translate(c, c); g.rotate((i * Math.PI) / 6); g.font = `700 ${c * 0.2}px "Baskerville", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, -c * 0.72); g.restore(); }); for (const [a, l, b] of [[0.72, 0.5, 0.05], [-1.02, 0.78, 0.032]] as const) { g.save(); g.translate(c, c); g.rotate(a); g.beginPath(); g.moveTo(-c * b, c * 0.12); g.lineTo(0, -c * l); g.lineTo(c * b, c * 0.12); g.fill(); g.restore(); } };

const SEED = ['WHEAT', 'BARLEY', 'RYE', 'MAIZE', 'RICE', 'OATS', 'BEANS', 'PEAS', 'LENTIL', 'FLAX', 'CLOVER', 'TOMATO', 'SQUASH', 'CARROT', 'KALE', 'APPLE', 'PLUM', 'OAK', 'LINDEN', 'ROWAN', 'POPPY', 'THYME', 'SAGE', 'MINT'];
/** Bank of small steel drawers, both long sides. Local: x across, z along. */
function seedBank(k: Kit, n: number): void {
  const w = SEEDS.w, L = SEEDS.z1 - SEEDS.z0, H = 2.3, s: Surf = { c: [0.46, 0.49, 0.52], r: 0.33, m: 0.85, p: PAT.brushed }; k.shade(-w / 2, w / 2, -L / 2, L / 2); k.box(-w / 2 + 0.03, 0, -L / 2 + 0.02, w / 2 - 0.03, 0.12, L / 2 - 0.02, S.rubber); k.box(-w / 2 + 0.012, 0.12, -L / 2, w / 2 - 0.012, H, L / 2, tint(s, 0.55), 0.008); slab(k, -w / 2 - 0.02, H, -L / 2 - 0.02, w / 2 + 0.02, H + 0.05, L / 2 + 0.02, s);
  const nx = 14, ny = 9, pw = (L - 0.06) / nx, ph = (H - 0.18) / ny;
  for (const e of [-1, 1]) k.at(0, 0, 0, (e * Math.PI) / 2, () => { for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -L / 2 + 0.03 + (i + 0.5) * pw, y = 0.15 + (j + 0.5) * ph, out = (i * 7 + j * 11 + n * 5) % 61 === 0 ? 0.24 : 0, q = 0.9 + 0.18 * Math.abs(Math.sin(i * 12.9 + j * 7.1 + n)); k.many('seedDrawer', (b) => { b.add(cut(-pw / 2 + 0.006, -ph / 2 + 0.006, -0.02, pw / 2 - 0.006, ph / 2 - 0.006, 0.014, 0.004), s); b.add(cut(-0.05, 0.012, 0.014, 0.05, 0.05, 0.018, 0.001), { c: [0.85, 0.83, 0.74], r: 0.7, m: 0 }); b.add(rod([-0.035, -0.045, 0.032], [0.035, -0.045, 0.032], 0.006, 5), BOLT); }, x, y, w / 2 - 0.012 + out, 0, [q, q, q]); if (out) k.box(x - pw / 2 + 0.02, y - ph / 2 + 0.02, w / 2 - 0.05, x + pw / 2 - 0.02, y + ph / 2 - 0.05, w / 2 + out - 0.03, tint(s, 0.8), 0.003); }
    for (let i = 0; i < 4; i++) k.print(1.2, 0.09, 300, (g, W, h) => { g.fillStyle = '#d6e4ea'; g.fillRect(0, 0, W, h); text(g, `${SEED[(n * 8 + i * 2) % 24]}   ${SEED[(n * 8 + i * 2 + 1) % 24]}`, W / 2, h * 0.55, h * 0.72, '#16303c', { spacing: 0.1, max: W * 0.94 }); }, -L / 2 + 0.75 + i * 1.5, H + 0.0, w / 2 + 0.022); });
  k.at(0, 0, -L / 2, Math.PI, () => { k.print(0.82, 0.62, 300, (g, W, h) => { g.fillStyle = '#16303c'; g.fillRect(0, 0, W, h); g.strokeStyle = '#d6e4ea'; g.lineWidth = h * 0.02; g.strokeRect(h * 0.05, h * 0.05, W - h * 0.1, h * 0.9); text(g, 'SEED BANK', W / 2, h * 0.22, h * 0.14, '#d6e4ea', { spacing: 0.1, max: W * 0.86 }); text(g, `${n + 1}`, W / 2, h * 0.55, h * 0.42, '#d6e4ea', { spacing: 0 }); text(g, '+4 \u00b0C   DO NOT LINGER', W / 2, h * 0.86, h * 0.09, '#8fc3dc', { spacing: 0.08, max: W * 0.86 }); }, 0, 1.6, 0.008, 0, 0, 0, undefined, { r: 0.35 }); });
}
/** Records: steel shelving with ledgers, deed boxes and rolled maps, both sides. */
function records(k: Kit, n: number): void {
  const w = RECORDS.w, L = RECORDS.z1 - RECORDS.z0, H = 2.6, r = rng(60 + n), s = STEEL; k.shade(-w / 2, w / 2, -L / 2, L / 2); for (let i = 0; i <= 5; i++) for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) k.box(x - 0.02, 0, -L / 2 + 0.02 + ((L - 0.04) * i) / 5 - 0.02, x + 0.02, H, -L / 2 + 0.02 + ((L - 0.04) * i) / 5 + 0.02, s, 0.003); k.box(-0.012, 0.1, -L / 2 + 0.03, 0.012, H - 0.04, L / 2 - 0.03, tint(s, 0.6), 0.002);
  const C: readonly P3[] = [[0.26, 0.07, 0.035], [0.07, 0.11, 0.08], [0.3, 0.2, 0.09], [0.08, 0.1, 0.15], [0.34, 0.27, 0.17]];
  for (let j = 0; j < 7; j++) { const y = 0.12 + j * 0.355; k.box(-w / 2, y - 0.016, -L / 2, w / 2, y, L / 2, s, 0.002); if (j === 6) continue;
    for (const e of [-1, 1]) k.at(0, y, 0, (e * Math.PI) / 2, () => { let x = -L / 2 + 0.06; while (x < L / 2 - 0.2) { const kind = r(); if (kind < 0.55) { const m = 3 + Math.floor(r() * 6), c = C[Math.floor(r() * 5)]!; for (let q = 0; q < m && x < L / 2 - 0.12; q++) { const t = 0.045 + 0.02 * r(); k.many('ledger', (b) => { b.add(cut(0, 0, -0.32, 1, 1, 0, 0.03), { c: [1, 1, 1], r: 0.65, m: 0, p: 7 }); b.add(cut(0.12, 0.62, -0.002, 0.88, 0.8, 0.004, 0.001), { c: [3.2, 2.8, 2.0], r: 0.7, m: 0 }); }, x, 0, w / 2 - 0.03, 0, [c[0] * (0.8 + 0.4 * r()), c[1], c[2]], 0, 0, [t, 0.26 + 0.05 * r(), 1]); x += t + 0.003; } x += 0.02; } else if (kind < 0.86) { const c = 0.8 + 0.4 * r(); k.many('deedBox', (b) => { b.add(cut(-0.17, 0, -0.38, 0.17, 0.25, 0, 0.008), { c: [0.17, 0.15, 0.115], r: 0.6, m: 0, p: 4 }); b.add(cut(-0.09, 0.1, 0, 0.09, 0.19, 0.003, 0.001), { c: [0.66, 0.58, 0.42], r: 0.8, m: 0 }); b.add(rod([-0.03, 0.055, 0.014], [0.03, 0.055, 0.014], 0.006, 5), S.brass); }, x + 0.19, 0, w / 2 - 0.03, 0, [c, c, c]); x += 0.37; } else { for (let q = 0; q < 6; q++) k.many('mapRoll', (b) => { b.add(rod([0, 0.032, -0.4], [0, 0.032, 0], 0.031, 9), { c: [0.6, 0.52, 0.36], r: 0.85, m: 0 }); b.add(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 9).rotateX(Math.PI / 2), { c: [0.12, 0.09, 0.05], r: 0.9, m: 0 }, T(0, 0.032, 0.002)); }, x + 0.04 + (q % 3) * 0.066 + (q > 2 ? 0.033 : 0), q > 2 ? 0.056 : 0, w / 2 - 0.02 - 0.05 * r()); x += 0.26; } } }); }
  k.at(0, 0, -L / 2, Math.PI, () => { k.box(-0.36, 1.3, 0, 0.36, 1.86, 0.02, WOODS); k.print(0.66, 0.5, 300, board(['Births', 'Deeds', 'Maps', 'Letters'][n]!, ['1804 - 1962', 'EVERY STREET', 'ABOVE AND BELOW', 'UNSENT AND RETURNED'][n]!), 0, 1.58, 0.022, 0, 0, 0, undefined, { r: 0.45 }); });
}

export function vaultHall(k: Kit): void {
  k.mood = HOME ? { ambient: [1.15, 1.0, 0.8], haze: [0.012, 0.012, 0.011, 0.009], env: 1.1 } : { ambient: [0.78, 0.68, 0.54], haze: [0.012, 0.012, 0.011, 0.014], env: 0.95 };
  hall(k, 'vault', { wall: STONE, floor: FLOOR, ceil: HOME ? { ...G.ceiling, c: [0.3, 0.28, 0.245] } : tint(S.concrete, 0.8), vault: ['x', 3.4], pitch: 3.25, beamDepth: 0.26, rib: HOME ? { ...G.ceiling, c: [0.36, 0.34, 0.3] } : tint(S.concrete, 1.05) }, {}, ['w', D.z, D.y - 0.5, D.r]);
  const c = D.z, Y = V.y, cz = (RACKS.z0 + RACKS.z1) / 2, sz = (SEEDS.z0 + SEEDS.z1) / 2;
  k.at(T2, Y + D.y - 0.5, c, Math.PI / 2, () => k.add(plate(circle(0, 0, D.r + 0.3, 64), 0.09, 0.012, [circle(0, 0, D.r - 0.01, 64)]), CAST)); // the ring, from inside
  k.flat(V.x1 - V.x0 - 4.2, 1.9, 60, (g, w, h) => { g.fillStyle = HOME ? '#22362a' : '#2c2a24'; g.fillRect(0, 0, w, h); for (const y of [0.05, 0.92]) { g.fillStyle = HOME ? '#b98f45' : '#6a614c'; g.fillRect(0, h * y, w, h * 0.03); } }, (V.x0 + V.x1) / 2 - 0.8, Y + 0.005, c, 0, undefined, { r: 0.97 }); // runner, for the hush
  RACKS.x.forEach((x, i) => k.at(x + RACKS.w / 2, Y, cz, 0, () => pictureRow(k, i))); SEEDS.x.forEach((x, i) => k.at(x + SEEDS.w / 2, Y, sz, 0, () => seedBank(k, i))); RECORDS.x.forEach((x, i) => k.at(x + RECORDS.w / 2, Y, sz, 0, () => records(k, i)));
  PLINTHS.forEach(([x, z, r], i) => k.at(x, Y, z, [0.9, 0, 2.4, 0, 0][i]!, () => { const h = i === 4 ? 0.5 : i === 0 ? 0.55 : 0.85, q = r * 0.72; k.shade(-q, q, -q, q); k.at(0, 0, 0, 0, () => { slab(k, -q, 0, -q, q, 0.1, q, STONE); slab(k, -q * 0.9, 0.1, -q * 0.9, q * 0.9, h - 0.06, q * 0.9, { ...STONE, c: [STONE.c[0] * 1.25, STONE.c[1] * 1.22, STONE.c[2] * 1.16] }); slab(k, -q, h - 0.06, -q, q, h, q, STONE); k.at(0, 0, 0, i === 4 ? -Math.PI / 2 : i === 0 ? -0.9 - 0.6 : i === 2 ? -2.4 - 0.4 : 0, () => k.print(0.42, 0.13, 330, (g, W, H) => { g.fillStyle = '#c9a552'; g.fillRect(0, 0, W, H); text(g, ['EVENING, 1871', 'WINE JAR, 5TH C.', 'THE DRAY HORSE', 'ARMILLARY, 1702', 'MARKET CLOCK, 1888'][i]!, W / 2, H * 0.54, H * 0.5, '#1c1712', { max: W * 0.9, spacing: 0.06 }); }, 0, h * 0.62, q * 0.9 + 0.004, 0, 0, 0, undefined, { r: 0.35, m: 0.5 })); k.at(0, h, 0, i === 0 ? -0.9 - 1.2 : 0, () => statue(k, i)); }); }));
  // the long table: green lamps, a ledger, white gloves, somebody's magnifying glass
  const tx = (TABLE.x0 + TABLE.x1) / 2, tl = TABLE.x1 - TABLE.x0, td = TABLE.z1 - TABLE.z0;
  k.at(tx, Y, c, 0, () => {
    k.shade(-tl / 2, tl / 2, -td / 2, td / 2); slab(k, -tl / 2, 0.71, -td / 2, tl / 2, 0.77, td / 2, WOOD, 0.02); k.box(-tl / 2 + 0.16, 0.768, -td / 2 + 0.14, tl / 2 - 0.16, 0.774, td / 2 - 0.14, HOME ? { ...G.green, r: 0.85, p: 7 } : { c: [0.07, 0.1, 0.075], r: 0.9, m: 0, p: 7 }, 0.002); for (const x of [-tl / 2 + 0.35, 0, tl / 2 - 0.35]) { k.box(x - 0.09, 0.06, -td / 2 + 0.22, x + 0.09, 0.71, td / 2 - 0.22, WOODS, 0.012); k.box(x - 0.14, 0, -td / 2 + 0.12, x + 0.14, 0.07, td / 2 - 0.12, WOODS, 0.012); }
    for (const x of [-1.45, 0, 1.45]) { if (HOME) banker(k as Lodge, x, 0.774, 0, 0); else k.at(x, 0.774, 0, 0, () => { k.turn([[0.09, 0], [0.09, 0.02], [0.014, 0.035], [0.012, 0.36]], S.greyPaint, 0, 0, 0, 20); k.turn([[0.03, 0.47], [0.05, 0.44], [0.13, 0.36], [0.135, 0.35]], S.enamelGreen, 0, 0, 0, 24); k.turn([[0.128, 0.354], [0.045, 0.43]], { c: [0.75, 0.5, 0.25], r: 0.5, m: 0, e: 1.2 }, 0, 0, 0, 20); }); k.many('glove', (b) => { b.add(block(-0.05, 0, -0.09, 0.05, 0.018, 0.05, 0.009), S.linen); for (let q = 0; q < 4; q++) b.add(rod([-0.036 + q * 0.024, 0.01, 0.05], [-0.036 + q * 0.026, 0.01, 0.12 - 0.01 * Math.abs(q - 1.4)], 0.009, 6), S.linen); }, x + 0.5, 0.775, 0.3, 0.4); }
    openBook(k, -0.75, 0.775, 0.3, 0, ['Taken in this month:', 'One harbour, oil on canvas', 'Seeds of the market linden', 'A map with the river wrong', 'Letters, 212, unsent', 'Lent out: nothing', 'Asked after: everything']); openBook(k, 0.72, 0.775, -0.3, Math.PI, ['Who has been to look', 'Class 4, very quiet', 'Mr. Osei, the horse again', 'E. Marsh, the lamp picture']);
    k.at(2.0, 0.775, 0.28, 0.5, () => { k.add(new THREE.TorusGeometry(0.055, 0.007, 8, 28).rotateX(Math.PI / 2), METAL, 0, 0.014, 0); k.rod([0.06, 0.014, 0], [0.18, 0.014, 0], 0.01, S.walnut); });
    for (const s of [-1, 1]) for (const x of [-1.6, -0.1, 1.5]) if (!(s < 0 && x > 1)) chair(k, x, s * (td / 2 + 0.14), s > 0 ? Math.PI : 0, HOME ? G.oakS : S.walnut, HOME ? G.velvetGreen : undefined);
  });
  k.at(124.95, Y, 44.55, -2.6, () => { if (HOME) leatherChair(k as Lodge, 0, 0, 0, G.leatherDark); }); k.at(126.0, Y, 40.55, -1.95, () => easel(k));
  // light: warm along the middle way, dim along the pictures, cold on the seeds, one lamp on the clock at the end
  for (const [x, p] of [[109.6, 15], [115.2, 13], [119.8, 20], [126.6, 15]] as const) hang(k, x, Y + 3.5, c, Y + V.h - 0.25, p, { r: 0.3, reach: 8.5, cut: 0.12 });
  k.at(0, 0, cz, 0, () => tube(k, 108.4, 125.4, Y + 4.05, 0, NEUTRAL, 9, 7.5, { e: 2.2 })); k.at(0, 0, sz, 0, () => { tube(k, 109.0, 117.6, Y + 3.7, 0, COLD, 26, 7.0, { e: 5 }); tube(k, 119.4, 130.2, Y + 4.05, 0, NEUTRAL, 9, 7.5, { e: 2.2 }); });
  for (const s of SEEDS.x) for (const e of [-0.02, SEEDS.w + 0.02]) k.box(s + e - 0.012, Y + 0.13, SEEDS.z0 + 0.05, s + e + 0.012, Y + 0.15, SEEDS.z1 - 0.05, { c: COLD, r: 0.5, m: 0, e: 3 }, 0.002); // blue lines at their feet
  k.lamp(129.6, Y + 3.4, 40.8, 15, { reach: 6.5, color: NEUTRAL, cut: 0.2 });
  side(k, V, 'e', (sg) => k.at(sg * c, 0, 0, 0, () => k.print(4.6, 0.8, 200, (g, w, h) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = HOME ? '#d9ad5e' : '#cfc3a0'; g.font = `600 ${h * 0.4}px "Copperplate", "Baskerville", Georgia, serif`; g.letterSpacing = `${h * 0.05}px`; g.fillText('SO THAT THERE IS', w / 2, h * 0.27, w * 0.96); g.fillText('SOMETHING TO GO BACK TO', w / 2, h * 0.74, w * 0.96); if (!HOME) wear(g, w, h, 0.5, 33); }, 0, 3.55, 0.012, 0, 0, 0, undefined, { r: 0.45, m: HOME ? 0.6 : 0 })));
}
