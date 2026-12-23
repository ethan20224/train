import * as THREE from 'three';
import { VAULT } from '../../layout';
import { GeoBag, latheMeters, v3, type P2 } from './geo';
import { SIDE_WALLS, PILASTER_Z, uOfZ } from './frames';
import { TORCHERES } from '../props/layout';
import { acanthus, onDrum, volute } from './ornament';

export interface LampBags {
  gilt: GeoBag;
  /** patinated bronze */
  brass: GeoBag;
  /** large opal-glass globes and bowls */
  opal: GeoBag;
  /** small hot bulbs */
  bulb: GeoBag;
  crystal: GeoBag;
}

const TAU = Math.PI * 2;

function lathe(pts: P2[], seg = 24): THREE.BufferGeometry {
  return latheMeters(pts, seg, 1, 1);
}

// ---------------------------------------------------------------------------------------------
// Chandeliers: seven gilt Empire crowns, 6.4 m across. Origin = ceiling attachment; everything hangs along -y.
// ---------------------------------------------------------------------------------------------
/** Hub height below the crown of the vault. Low enough to hang into the view from the stair head. */
const DROP = 20.5;
const R_MAIN = 3.2;
const R_TOP = 1.05;
const R_LOW = 1.85;

/** One crystal strand: long cut drops touching end to end, so it stays a clean line from the floor instead of a row of sparks. */
function strand(out: THREE.BufferGeometry[], ang: number, r0: number, y0: number, r1: number, y1: number, sag: number, n: number, fat: number): void {
  const d = v3(Math.cos(ang), 0, Math.sin(ang));
  const p = (t: number): THREE.Vector3 => d.clone().multiplyScalar(r0 + (r1 - r0) * Math.pow(t, 1.25)).setY(y0 + (y1 - y0) * t - sag * Math.sin(Math.PI * t));
  const up = v3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const a = p(i / n);
    const b = p((i + 1) / n);
    const dir = b.clone().sub(a);
    const g = new THREE.OctahedronGeometry(1, 0);
    g.scale(fat, dir.length() * 0.54, fat);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    out.push(g);
  }
}

interface ChandelierParts { gilt: THREE.BufferGeometry[]; opal: THREE.BufferGeometry[]; bulb: THREE.BufferGeometry[]; crystal: THREE.BufferGeometry[] }

function chandelierParts(): ChandelierParts {
  const P: ChandelierParts = { gilt: [], opal: [], bulb: [], crystal: [] };
  const G = (g: THREE.BufferGeometry): void => void P.gilt.push(g);
  const hy = -DROP;
  // ceiling boss, rod and collars
  G(lathe([[0.05, 0.25], [0.7, 0.25], [0.86, 0.12], [0.74, 0], [0.4, -0.2], [0.22, -0.55], [0.13, -0.85], [0.05, -0.85]], 24));
  G(new THREE.CylinderGeometry(0.055, 0.055, DROP - 2.6, 6, 1, true).translate(0, -(DROP - 2.6) / 2, 0));
  for (const t of [0.2, 0.4, 0.6, 0.8]) G(lathe([[0.05, -0.24], [0.15, -0.12], [0.21, 0], [0.15, 0.12], [0.05, 0.24]], 12).translate(0, -DROP * t, 0));
  // baluster stem
  G(lathe([
    [0.05, -2.35], [0.12, -2.3], [0.2, -2.1], [0.14, -1.9], [0.26, -1.6], [0.5, -1.25], [0.56, -0.95], [0.42, -0.7], [0.2, -0.5], [0.17, 0.2],
    [0.3, 0.42], [0.36, 0.62], [0.22, 0.86], [0.13, 1.1], [0.13, 1.9], [0.24, 2.1], [0.34, 2.25], [0.2, 2.5], [0.07, 2.75],
  ], 20).translate(0, hy, 0));
  // crowns: bands with a crest of leaves
  const band = (R: number, y: number, h: number, seg: number): void => {
    G(lathe([
      [R - 0.05, y - h / 2], [R + 0.05, y - h / 2 - 0.02], [R + 0.09, y - h / 2 + 0.05], [R + 0.03, y - h / 2 + 0.09], [R + 0.03, y + h / 2 - 0.09], [R + 0.09, y + h / 2 - 0.05],
      [R + 0.05, y + h / 2 + 0.02], [R - 0.05, y + h / 2], [R - 0.05, y - h / 2],
    ], seg));
  };
  const crest = (R: number, y: number, n: number, w: number, h: number): void => {
    for (let i = 0; i < n; i++) G(acanthus(w, h, onDrum((i / n) * TAU, y, () => R + 0.02), 0.2, 4, 5));
  };
  const topY = hy + 2.15;
  const mainY = hy - 0.15;
  const lowY = hy - 1.5;
  band(R_TOP, topY, 0.2, 28);
  crest(R_TOP, topY + 0.08, 10, 0.44, 0.42);
  band(R_MAIN, mainY, 0.36, 56);
  crest(R_MAIN, mainY + 0.14, 24, 0.5, 0.44);
  band(R_LOW, lowY, 0.22, 40);
  // scrolled arms
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    const at0 = (r: number, y: number): THREE.Vector3 => d.clone().multiplyScalar(r).setY(hy + y);
    G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at0(0.4, -1.0), at0(1.1, -1.25), at0(1.9, -0.95), at0(2.5, -0.3), at0(R_MAIN - 0.05, -0.15)]), 14, 0.055, 5, false));
    G(volute(at0(0.95, -0.62), d, 0.34, 0.045, 1.4, -0.5, 18, 4));
    G(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 4, 1, true).rotateZ(Math.PI / 2).translate(0.5, topY, 0).rotateY(-a));
  }
  // candles: 24 on the main crown, 12 on the lower
  const candle = (r: number, y: number, a: number, s: number): void => {
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    G(lathe([[0.02, 0], [0.15, 0.06], [0.07, 0.13]], 7).scale(s, s, s).translate(x, y, z));
    P.opal.push(new THREE.CylinderGeometry(0.05 * s, 0.055 * s, 0.34 * s, 6, 1, true).translate(x, y + 0.28 * s, z));
    P.bulb.push(new THREE.SphereGeometry(0.085 * s, 6, 5).scale(1, 1.75, 1).translate(x, y + 0.58 * s, z));
  };
  for (let i = 0; i < 24; i++) candle(R_MAIN + 0.24, mainY + 0.02, ((i + 0.5) / 24) * TAU, 1);
  for (let i = 0; i < 12; i++) candle(R_LOW + 0.2, lowY + 0.02, ((i + 0.5) / 12) * TAU, 0.85);
  // alabaster bowl and finial
  const bowl = new THREE.SphereGeometry(1.0, 24, 9, 0, TAU, Math.PI * 0.5, Math.PI * 0.5).scale(1.35, 0.72, 1.35).translate(0, lowY - 0.42, 0);
  P.opal.push(bowl);
  band(1.36, lowY - 0.4, 0.14, 36);
  for (let i = 0; i < 8; i++) G(acanthus(0.5, 1.0, (x, y, o) => {
    const a = (i / 8) * TAU + x / (0.35 + 0.75 * y);
    const th = Math.PI - 0.16 - (y / 1.35) * 1.1;
    const R = 1.37 + o * 0.5;
    return v3(Math.cos(a) * Math.sin(th) * R, lowY - 0.42 + Math.cos(th) * R * 0.54, Math.sin(a) * Math.sin(th) * R);
  }, 0.08, 4, 7));
  G(lathe([[0.02, 0.1], [0.24, 0.04], [0.3, -0.08], [0.16, -0.22], [0.2, -0.34], [0.09, -0.5], [0.02, -0.72]], 14).translate(0, lowY - 1.14, 0));
  // crystal: the tent from the top crown, the basket under the main crown, and a fringe
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    strand(P.crystal, a, R_TOP, topY - 0.1, R_MAIN - 0.06, mainY + 0.22, 0.42, 9, 0.062);
    strand(P.crystal, a, R_MAIN - 0.04, mainY - 0.2, R_LOW, lowY + 0.12, 0.3, 6, 0.06);
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU;
    P.crystal.push(new THREE.OctahedronGeometry(1, 0).scale(0.075, 0.21, 0.075).translate(Math.cos(a) * R_MAIN, mainY - 0.42, Math.sin(a) * R_MAIN));
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    P.crystal.push(new THREE.OctahedronGeometry(1, 0).scale(0.065, 0.18, 0.065).translate(Math.cos(a) * R_LOW, lowY - 0.3, Math.sin(a) * R_LOW));
  }
  return P;
}

export function buildChandeliers(L: LampBags): void {
  const yTop = VAULT.crownY - 0.1;
  const P = chandelierParts();
  for (const z of [14, 26, 38, 50, 62, 74, 86]) {
    const m = new THREE.Matrix4().makeTranslation(0, yTop, z);
    for (const g of P.gilt) L.gilt.add(g, m, 'keep');
    for (const g of P.opal) L.opal.add(g, m, 'keep');
    for (const g of P.bulb) L.bulb.add(g, m, 'keep');
    for (const g of P.crystal) L.crystal.add(g, m, 'keep');
  }
}

/** Bare bulbs in gilt cups along the cornice and up every vault rib, the 1910 showpiece of an all-electric station. */
export function buildCorniceLamps(L: LampBags): void {
  const bulb = new THREE.IcosahedronGeometry(0.085, 0);
  const cup = lathe([[0.04, 0], [0.13, 0.06], [0.07, 0.1]], 6);
  const put = (m: THREE.Matrix4): void => {
    L.gilt.add(cup, m, 'keep');
    L.bulb.add(bulb, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.16, 0)), 'keep');
  };
  for (const x of [-29.42, 29.42]) for (let z = 1.5; z < 99; z += 1.5) put(new THREE.Matrix4().makeTranslation(x, 24, z));
  for (let k = 0; k < 8; k++) {
    const z = 8 + 12 * k;
    for (let i = 1; i < 40; i++) {
      const a = (i / 40) * Math.PI;
      const r = VAULT.radius - 0.72;
      put(new THREE.Matrix4().makeRotationZ(a + Math.PI / 2).setPosition(Math.cos(a) * r, VAULT.springlineY + Math.sin(a) * r, z));
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Wall sconces (between bays, y = 5.3, on the pilasters)
// ---------------------------------------------------------------------------------------------
export function buildSconces(L: LampBags): void {
  for (const wall of SIDE_WALLS) {
    for (const z of PILASTER_Z) {
      const m = wall.m.clone().multiply(new THREE.Matrix4().makeTranslation(uOfZ(wall, z), 5.4, 0.42));
      // back plate (w axis out of wall)
      const plate = new THREE.CylinderGeometry(0.2, 0.22, 0.05, 20).rotateX(Math.PI / 2).translate(0, 0, 0.03);
      L.brass.add(plate, m, 'keep');
      const boss = lathe([[0.04, 0], [0.1, 0.03], [0.07, 0.12], [0.05, 0.3]], 12).rotateX(Math.PI / 2).translate(0, 0, 0.05);
      L.brass.add(boss, m, 'keep');
      // curved arm sweeping out and up
      const curve = new THREE.CatmullRomCurve3([v3(0, 0, 0.1), v3(0, -0.05, 0.3), v3(0, 0.05, 0.5), v3(0, 0.25, 0.6)]);
      L.brass.add(new THREE.TubeGeometry(curve, 12, 0.035, 6, false), m, 'keep');
      const cup = lathe([[0.03, 0], [0.13, 0.03], [0.1, 0.12], [0.06, 0.18]], 14).translate(0, 0.25, 0.6);
      L.brass.add(cup, m, 'keep');
      const shade = new THREE.SphereGeometry(0.18, 16, 12);
      shade.scale(0.9, 1.35, 0.9);
      shade.translate(0, 0.55, 0.6);
      L.opal.add(shade, m, 'keep');
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Brass torchere lamp standards at the foot of the stair
// ---------------------------------------------------------------------------------------------

export function buildTorcheres(L: LampBags): void {
  for (const [x, z] of TORCHERES) {
    const m = new THREE.Matrix4().makeTranslation(x, 0, z);
    const B = (g: THREE.BufferGeometry): void => void L.brass.add(g, m, 'keep');
    // base: stepped plinth
    B(lathe([[0.0, 0], [0.48, 0], [0.5, 0.04], [0.5, 0.1], [0.42, 0.16], [0.34, 0.22], [0.26, 0.3], [0.18, 0.4], [0.12, 0.5], [0.1, 0.8]], 32));
    // stem: ringed
    const stem: P2[] = [[0.1, 0.8], [0.07, 0.9], [0.07, 1.4], [0.1, 1.45], [0.14, 1.5], [0.1, 1.55], [0.065, 1.6], [0.065, 2.4], [0.11, 2.46], [0.13, 2.5], [0.09, 2.58], [0.06, 2.65], [0.06, 3.0]];
    B(lathe(stem, 16));
    // crown collar
    B(lathe([[0.06, 3.0], [0.2, 3.04], [0.26, 3.12], [0.22, 3.22], [0.1, 3.3], [0.05, 3.5]], 20));
    // three curved arms with small globes + central big globe
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.PI / 6;
      const d = v3(Math.cos(a), 0, Math.sin(a));
      const curve = new THREE.CatmullRomCurve3([
        d.clone().multiplyScalar(0.12).setY(3.1),
        d.clone().multiplyScalar(0.4).setY(3.0),
        d.clone().multiplyScalar(0.62).setY(3.25),
        d.clone().multiplyScalar(0.66).setY(3.5),
      ]);
      B(new THREE.TubeGeometry(curve, 14, 0.032, 6, false));
      const cup = lathe([[0.02, 0], [0.1, 0.02], [0.08, 0.1], [0.06, 0.15]], 12);
      cup.translate(d.x * 0.66, 3.5, d.z * 0.66);
      B(cup);
      const g = new THREE.SphereGeometry(0.2, 16, 12);
      g.translate(d.x * 0.66, 3.78, d.z * 0.66);
      L.opal.add(g, m, 'keep');
    }
    B(lathe([[0.06, 3.5], [0.16, 3.54], [0.24, 3.62], [0.12, 3.7]], 16));
    const globe = new THREE.SphereGeometry(0.34, 24, 18);
    globe.translate(0, 4.04, 0);
    L.opal.add(globe, m, 'keep');
    B(lathe([[0.2, 4.35], [0.1, 4.45], [0.05, 4.6]], 14));
    const fin = new THREE.SphereGeometry(0.07, 10, 8);
    fin.translate(0, 4.68, 0);
    B(fin);
  }
}
