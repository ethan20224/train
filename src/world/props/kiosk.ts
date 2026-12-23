import * as THREE from 'three';
import { KIOSK } from '../../layout';
import { GeoBag, boxMM, latheMeters, v3, type P2 } from '../concourse/geo';
import { acanthus, onDrum, rosette, volute, flat } from '../concourse/ornament';

export interface KioskBags {
  dark: GeoBag;
  col: GeoBag;
  wood: GeoBag;
  brass: GeoBag;
  bronze: GeoBag;
  opal: GeoBag;
}

/** Clock case shared with clock.ts: half width of the cube and radius of its four dials. */
export const CLOCK_CASE_HALF = 1.1;
export const CLOCK_FACE_R = 0.93;

const TAU = Math.PI * 2;

/** Lettered fascia band texture: gold capitals on black enamel. */
export function makeFasciaTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  // one quarter of the band (4.7 m x 0.4 m), repeated 4x around the drum
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 174;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#0e0c0a';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#c9a24e';
  g.lineWidth = 3;
  g.strokeRect(0, 8, c.width, c.height - 16);
  g.fillStyle = '#d9b25f';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '600 100px "Didot", "Bodoni 72", "Georgia", serif';
  g.fillText('I N F O R M A T I O N', c.width / 2, c.height / 2 + 5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function fasciaGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(3.0, 3.0, 0.4, 96, 1, true);
  return g;
}

/** Lit interior seen through the grilles: amber glass, brightest at counter height, with the shadow of shelves and a clerk's lamp. */
export function makeLanternTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, '#7a4a1c');
  v.addColorStop(0.35, '#d9923f');
  v.addColorStop(0.7, '#ffcf83');
  v.addColorStop(1, '#a8682a');
  g.fillStyle = v;
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4; i++) {
    const r = g.createRadialGradient(64 + i * 128, 150, 4, 64 + i * 128, 150, 80);
    r.addColorStop(0, 'rgba(255,244,214,0.95)');
    r.addColorStop(1, 'rgba(255,214,140,0)');
    g.fillStyle = r;
    g.fillRect(i * 128, 40, 128, 216);
  }
  // timetable racks along the back wall
  g.fillStyle = 'rgba(62,30,10,0.55)';
  for (let i = 0; i < 32; i++) if (i % 4 !== 1 && i % 4 !== 2) g.fillRect(i * 16 + 2, 78 + ((i * 7) % 3) * 5, 12, 42);
  g.fillRect(0, 122, 512, 4);
  g.fillRect(0, 70, 512, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}
export function lanternGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(2.52, 2.52, 1.86, 60, 1, true);
}

/** Everything static for the kiosk (translated to the kiosk centre). Footprint radius 3.5, unchanged. */
export function buildKioskStatic(b: KioskBags): void {
  const [kx, kz] = KIOSK.center;
  const T = new THREE.Matrix4().makeTranslation(kx, 0, kz);
  const lathe = (bag: GeoBag, pts: P2[], seg: number, tile: number, rep: number): void => {
    bag.add(latheMeters(pts, seg, tile, rep), T, 'keep');
  };
  const addAt = (bag: GeoBag, g: THREE.BufferGeometry): void => void bag.add(g, T);
  const keepAt = (bag: GeoBag, g: THREE.BufferGeometry): void => void bag.add(g, T, 'keep');
  const ring = (bag: GeoBag, R: number, r: number, y: number): void => keepAt(bag, new THREE.TorusGeometry(R, r, 6, 80).rotateX(Math.PI / 2).translate(0, y, 0));
  /** Transform placing a +z-facing ornament on a drum of radius R at angle a. */
  const onSide = (a: number, R: number, y: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, y, R));

  // --- plinth drum: verde marble, twelve gilt-framed panels with a rosette each -------------------------
  lathe(b.dark, [[0, 0], [3.5, 0], [3.5, 0.1], [3.42, 0.16], [3.3, 0.2], [3.3, 0.92], [3.38, 0.95], [3.44, 1.0], [3.44, 1.08], [3.36, 1.12], [0, 1.12]], 96, 3.2, 7);
  ring(b.brass, 3.43, 0.028, 0.17);
  ring(b.brass, 3.38, 0.024, 0.945);
  const bays = 12;
  for (let i = 0; i < bays; i++) {
    const a = ((i + 0.5) / bays) * TAU;
    const m = onSide(a, 3.29, 0.56).premultiply(T);
    for (const [x0, y0, x1, y1] of [[-0.68, -0.27, 0.68, -0.245], [-0.68, 0.245, 0.68, 0.27], [-0.68, -0.27, -0.655, 0.27], [0.655, -0.27, 0.68, 0.27]] as const) {
      // bars bowed to the drum: split in four so they hug the curve
      const n = x1 - x0 > 0.1 ? 4 : 1;
      for (let k = 0; k < n; k++) {
        const u0 = x0 + ((x1 - x0) * k) / n;
        const u1 = x0 + ((x1 - x0) * (k + 1)) / n;
        const mid = (u0 + u1) / 2;
        const g = boxMM(-(u1 - u0) / 2 - 0.004, y0, 3.285, (u1 - u0) / 2 + 0.004, y1, 3.325).rotateY(mid / 3.3).translate(0, 0, -3.29);
        b.brass.add(g, m, 'keep');
      }
    }
    b.brass.add(rosette(0.13, 0.07, 16).translate(0, 0, 0.012), m, 'keep');
  }
  // --- counter ring (cream marble) ------------------------------------------------------------------------
  lathe(b.col, [[2.5, 1.12], [3.42, 1.12], [3.5, 1.15], [3.52, 1.2], [3.46, 1.25], [3.3, 1.26], [2.5, 1.26]], 96, 3.2, 7);

  // --- booth: twelve walnut piers with gilt capitals; arched brass grilles in front of the lit interior ------
  lathe(b.wood, [[2.54, 1.26], [2.54, 1.44]], 60, 2.0, 5);
  for (let i = 0; i < bays; i++) {
    const a = (i / bays) * TAU;
    const aMid = ((i + 0.5) / bays) * TAU;
    addAt(b.wood, boxMM(-0.15, 1.26, 2.55, 0.15, 3.28, 2.95).rotateY(a));
    addAt(b.wood, boxMM(-0.09, 1.62, 2.95, 0.09, 2.86, 2.975).rotateY(a));
    keepAt(b.brass, boxMM(-0.19, 1.26, 2.55, 0.19, 1.44, 3.01).rotateY(a));
    keepAt(b.brass, boxMM(-0.17, 1.44, 2.55, 0.17, 1.49, 2.985).rotateY(a));
    keepAt(b.brass, boxMM(-0.17, 2.9, 2.55, 0.17, 2.94, 2.98).rotateY(a));
    keepAt(b.brass, boxMM(-0.2, 3.22, 2.55, 0.2, 3.3, 3.02).rotateY(a));
    const cap = onSide(a, 2.94, 2.93).premultiply(T);
    for (const x of [-0.1, 0, 0.1]) b.brass.add(acanthus(0.13, x === 0 ? 0.3 : 0.24, flat(x, 0, 0), 0.2, 4, 6), cap, 'keep');
    // grille: bars, rails and a fan in the head
    const half = Math.sin(Math.PI / bays) * 2.78 - 0.16;
    for (let k = 0; k < 7; k++) {
      const x = -half + (2 * half * (k + 0.5)) / 7;
      keepAt(b.brass, new THREE.CylinderGeometry(0.012, 0.012, 1.18, 5, 1, true).translate(x, 2.06, 2.68).rotateY(aMid));
    }
    for (const y of [1.48, 2.0, 2.65]) keepAt(b.brass, boxMM(-half, y - 0.018, 2.665, half, y + 0.018, 2.7).rotateY(aMid));
    for (let k = 1; k < 8; k++) {
      const t = (k / 8) * Math.PI;
      const L = 0.52;
      keepAt(b.brass, new THREE.CylinderGeometry(0.009, 0.009, L, 4, 1, true).translate(0, L / 2 + 0.07, 0).rotateZ(t - Math.PI / 2).translate(0, 2.67, 2.685).rotateY(aMid));
    }
    keepAt(b.brass, new THREE.TorusGeometry(0.56, 0.018, 5, 18, Math.PI).translate(0, 2.67, 2.685).rotateY(aMid));
    keepAt(b.brass, new THREE.TorusGeometry(0.09, 0.016, 5, 10, Math.PI).translate(0, 2.67, 2.685).rotateY(aMid));
  }

  // --- cornice, cresting and dome ----------------------------------------------------------------------------
  lathe(b.brass, [[2.96, 3.27], [3.04, 3.27], [3.06, 3.31], [3.0, 3.33]], 80, 1, 3);
  lathe(b.dark, [[2.96, 3.69], [3.04, 3.7], [3.1, 3.74], [3.22, 3.8], [3.3, 3.86]], 80, 3.2, 6);
  lathe(b.brass, [[3.3, 3.86], [3.36, 3.88], [3.36, 3.95], [3.28, 3.99], [2.96, 4.02]], 80, 1, 3);
  for (let i = 0; i < 60; i++) keepAt(b.brass, boxMM(-0.055, 3.74, 3.08, 0.055, 3.83, 3.26).rotateY((i / 60) * TAU));
  for (let i = 0; i < 48; i++) keepAt(b.brass, acanthus(i % 2 ? 0.26 : 0.34, i % 2 ? 0.24 : 0.4, onDrum((i / 48) * TAU, 3.96, () => 3.17), 0.16, 4, 6));
  const dome: P2[] = [[2.98, 4.0], [2.9, 4.2], [2.68, 4.45], [2.3, 4.72], [1.82, 4.94], [1.32, 5.1], [0.95, 5.2], [0.86, 5.24]];
  lathe(b.bronze, dome, 72, 1.0, 3);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const c = new THREE.CatmullRomCurve3(dome.map(([r, y]) => v3(Math.cos(a) * (r + 0.005), y + 0.012, Math.sin(a) * (r + 0.005))));
    keepAt(b.brass, new THREE.TubeGeometry(c, 9, i % 2 ? 0.018 : 0.034, 5, false));
  }
  // eight opal globes on gilt stems around the foot of the dome
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    const x = Math.cos(a) * 2.72;
    const z = Math.sin(a) * 2.72;
    keepAt(b.brass, latheMeters([[0.03, 4.3], [0.12, 4.42], [0.05, 4.5], [0.045, 4.72], [0.12, 4.78], [0.1, 4.83]], 10, 1, 1).translate(x, 0, z));
    keepAt(b.opal, new THREE.SphereGeometry(0.2, 16, 12).translate(x, 4.99, z));
    keepAt(b.brass, new THREE.SphereGeometry(0.035, 6, 5).translate(x, 5.21, z));
  }

  // --- clock pedestal: verde drum in gilt mouldings, four scrolled consoles ---------------------------------------
  lathe(b.brass, [[1.0, 5.14], [1.0, 5.24], [0.9, 5.3], [0.8, 5.34]], 40, 1, 3);
  lathe(b.dark, [[0.66, 5.3], [0.6, 5.5], [0.52, 5.75], [0.52, 6.0], [0.62, 6.14]], 40, 3.2, 1);
  lathe(b.brass, [[0.6, 6.08], [0.74, 6.14], [0.82, 6.22], [0.82, 6.3], [1.02, 6.34], [1.1, 6.4]], 40, 1, 3);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    const p = (r: number, y: number): THREE.Vector3 => d.clone().multiplyScalar(r).setY(y);
    keepAt(b.brass, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p(0.86, 5.36), p(1.02, 5.62), p(0.74, 5.9), p(0.98, 6.2), p(1.22, 6.34)]), 16, 0.075, 6, false));
    keepAt(b.brass, volute(p(1.05, 5.52), d, 0.2, 0.045, 1.4, -0.4, 18, 5));
    keepAt(b.brass, volute(p(1.12, 6.12), d, 0.16, 0.04, 1.4, 0.5, 18, 5));
    keepAt(b.brass, acanthus(0.5, 0.72, onDrum(a + Math.PI / 4, 5.36, () => 0.62), 0.16, 6, 8));
  }

  // --- clock case --------------------------------------------------------------------------------------------------
  const h = CLOCK_CASE_HALF;
  const y0 = KIOSK.clockY - 1.1;
  const y1 = KIOSK.clockY + 1.1;
  keepAt(b.brass, boxMM(-h, y0, -h, h, y1, h));
  for (const [ya, yb, e] of [[y0, y0 + 0.09, 0.17], [y0 + 0.09, y0 + 0.15, 0.09], [y1 - 0.12, y1 - 0.05, 0.08], [y1 - 0.05, y1 + 0.05, 0.2], [y1 + 0.05, y1 + 0.11, 0.12]] as const) {
    keepAt(b.brass, boxMM(-h - e, ya, -h - e, h + e, yb, h + e));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (h + 0.03);
    const z = sz * (h + 0.03);
    keepAt(b.brass, latheMeters([[0.11, y0 + 0.15], [0.12, y0 + 0.25], [0.08, y0 + 0.31], [0.075, y1 - 0.4], [0.1, y1 - 0.34], [0.13, y1 - 0.18], [0.14, y1 - 0.11]], 12, 1, 1).translate(x, 0, z));
    // flaming urn on each corner
    keepAt(b.brass, latheMeters([[0.1, y1 + 0.1], [0.05, y1 + 0.18], [0.15, y1 + 0.34], [0.16, y1 + 0.42], [0.07, y1 + 0.5], [0.09, y1 + 0.56], [0.01, y1 + 0.78]], 12, 1, 1).translate(x, 0, z));
  }
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Matrix4().makeRotationY((i * Math.PI) / 2).premultiply(T);
    // spandrel rosettes and a segmental pediment with a shell over every dial
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.brass.add(rosette(0.14, 0.08, 16).translate(sx * 0.87, KIOSK.clockY + sy * 0.8, h), m, 'keep');
    const ped = new THREE.Shape();
    ped.absarc(0, 0, 0.92, 0, Math.PI, false);
    ped.closePath();
    b.brass.add(new THREE.ExtrudeGeometry(ped, { depth: 0.12, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 1, curveSegments: 20 }).scale(1, 0.62, 1).translate(0, y1 + 0.1, h - 0.02), m, 'keep');
    for (let k = 0; k < 7; k++) {
      const t = ((k + 0.5) / 7) * Math.PI;
      b.brass.add(acanthus(0.2, 0.46, flat(0, 0.05, 0), 0.12, 4, 5).rotateZ(t - Math.PI / 2).scale(1.35, 1, 0.8).translate(0, y1 + 0.12, h + 0.13), m, 'keep');
    }
  }
  // roof: ribbed bell dome, then an armillary sphere (the terminal's meridian) as the finial
  const top = y1 + 0.1;
  const bell: P2[] = [[1.12, top], [1.08, top + 0.14], [0.94, top + 0.42], [0.68, top + 0.68], [0.42, top + 0.84], [0.3, top + 0.96], [0.22, top + 1.02]];
  lathe(b.bronze, bell, 40, 1, 3);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    keepAt(b.brass, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bell.map(([r, y]) => v3(Math.cos(a) * r, y + 0.008, Math.sin(a) * r))), 8, 0.022, 5, false));
  }
  lathe(b.brass, [[0.24, top + 0.98], [0.3, top + 1.04], [0.16, top + 1.12], [0.08, top + 1.2], [0.08, top + 1.32], [0.14, top + 1.36], [0.05, top + 1.42]], 16, 1, 1);
  const sy = top + 1.98;
  const hoop = (r: number, t: number, rx: number, rz: number): void => keepAt(b.brass, new THREE.TorusGeometry(r, t, 6, 40).rotateX(rx).rotateZ(rz).translate(0, sy, 0));
  hoop(0.56, 0.03, 0, 0);
  hoop(0.56, 0.026, Math.PI / 2, 0);
  hoop(0.55, 0.045, Math.PI / 2, 0.41);
  hoop(0.52, 0.02, 0, 0.6);
  keepAt(b.brass, new THREE.TorusGeometry(0.53, 0.022, 6, 40).rotateY(Math.PI / 2).translate(0, sy, 0));
  keepAt(b.brass, new THREE.SphereGeometry(0.15, 16, 12).translate(0, sy, 0));
  keepAt(b.brass, new THREE.CylinderGeometry(0.016, 0.016, 1.6, 6).rotateZ(-0.41).translate(0, sy, 0));
  keepAt(b.brass, new THREE.ConeGeometry(0.06, 0.18, 8).translate(0, 0.86, 0).rotateZ(-0.41).translate(0, sy, 0));
}
