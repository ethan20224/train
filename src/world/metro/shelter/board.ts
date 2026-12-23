import * as THREE from 'three';
import { PORTALS } from '../../../layoutMetro';
import { LINE_COLORS } from '../../../metro/trainModel';
import { Bag, S, T, block, circle, plate, rect, rivet, tint, turn } from './bag';
import { mouthClosed01, shelter } from './control';
import type { Rig } from './light';
import { PrintSheet, drawEmblem, quad, text, wear } from './print';

/**
 * The status board (spec 7.10): a 1940s mechanical annunciator in a riveted steel case. One split flap per zone turns over the moment that part
 * of the station has finished; on the right each line shows its last train (a flap) and its four tunnel mouths (red discs that turn face-on as
 * the doors meet). Nothing on it is a screen.
 */
export const BOARD = { w: 3.3, h: 1.94, flapSec: 0.42 } as const;
const ZONES = [
  { name: 'HALL', off: 'OPEN', on: 'SEALED' }, { name: 'SKY', off: 'DAYLIGHT', on: 'SEALED' }, { name: 'TUNNELS', off: 'OPEN', on: 'SEALED' }, { name: 'DOORS', off: 'HIDDEN', on: 'OPEN' }, { name: 'LOCKERS', off: 'SHUT', on: 'OPEN' },
  { name: 'QUARTERS', off: 'AT REST', on: 'READY' }, { name: 'BATHS', off: 'BATHING', on: 'RESERVE' },
] as const;
const INK = '#17120d', CREAM = '#eadfc0', AMBER = '#e3a03c', FLAP = '#14110f';

export interface Board {
  group: THREE.Group;
  /** Moves the flaps toward the drill's state; calls `clack` once per flap as it lands. */
  update(dt: number, clack: () => void): void;
  settle(): void;
  /** Flap positions, zones then lines (0 = off, 1 = on). */
  flaps(): number[];
}

export function buildBoard(rig: Rig, renderer: THREE.WebGLRenderer): Board {
  const group = new THREE.Group();
  group.name = 'shelterBoard';
  const b = new Bag(), sheet = new PrintSheet(2048, renderer), { w: W, h: H } = BOARD;
  // case: deep steel box, riveted angle-iron border, cream enamel face
  b.add(plate(rect(-W / 2, -H / 2, W / 2, H / 2), 0.16, 0.012), S.greySteel, T(0, 0, -0.16));
  const F = 0.085;
  for (const [x0, y0, x1, y1] of [[-W / 2, H / 2 - F, W / 2, H / 2], [-W / 2, -H / 2, W / 2, -H / 2 + F], [-W / 2, -H / 2 + F, -W / 2 + F, H / 2 - F], [W / 2 - F, -H / 2 + F, W / 2, H / 2 - F]] as const) b.add(block(x0, y0, -0.004, x1, y1, 0.022, 0.005), S.greySteel);
  const rv = rivet(0.0115);
  for (let i = 0; i <= 32; i++) for (const s of [-1, 1]) b.add(rv, tint(S.greySteel, 1.3), T(-W / 2 + 0.045 + (i / 32) * (W - 0.09), s * (H / 2 - 0.042), 0.022));
  for (let i = 1; i < 18; i++) for (const s of [-1, 1]) b.add(rv, tint(S.greySteel, 1.3), T(s * (W / 2 - 0.042), -H / 2 + 0.045 + (i / 18) * (H - 0.09), 0.022));
  // brass bead inside the border, divider between the two halves
  const X = 0.42;
  for (const [x0, y0, x1, y1] of [[-W / 2 + F, H / 2 - F - 0.012, W / 2 - F, H / 2 - F], [-W / 2 + F, -H / 2 + F, W / 2 - F, -H / 2 + F + 0.012], [-W / 2 + F, -H / 2 + F, -W / 2 + F + 0.012, H / 2 - F], [W / 2 - F - 0.012, -H / 2 + F, W / 2 - F, H / 2 - F], [X - 0.006, -H / 2 + F, X + 0.006, H / 2 - 0.34]] as const) b.add(block(x0, y0, -0.002, x1, y1, 0.012, 0.004), S.brass);

  const PITCH = 0.2085, rows = ZONES.map((_, i) => 0.519 - i * PITCH), lineY = [0.42, -0.06, -0.54];
  // printed enamel face
  sheet.put(W - 2 * F, H - 2 * F, 410, T(0, 0, 0.0012), (g, w, h) => {
    const k = w / (W - 2 * F), px = (x: number): number => w / 2 + x * k, py = (y: number): number => h / 2 - y * k;
    g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
    g.strokeStyle = INK; g.lineWidth = 3;
    drawEmblem(g, px(-W / 2 + F + 0.17), py(H / 2 - F - 0.135), 0.095 * k, INK);
    text(g, 'MERIDIAN DEEP', px(-0.33), py(H / 2 - F - 0.1), 0.1 * k, INK, { spacing: 0.22 });
    text(g, 'STATE OF THE SHELTER', px(-0.33), py(H / 2 - F - 0.205), 0.052 * k, INK, { spacing: 0.3, weight: 500 });
    text(g, 'LAST TRAINS', px((X + W / 2 - F) / 2), py(H / 2 - F - 0.1), 0.072 * k, INK, { spacing: 0.2 });
    text(g, 'AND TUNNEL MOUTHS', px((X + W / 2 - F) / 2), py(H / 2 - F - 0.19), 0.04 * k, INK, { spacing: 0.26, weight: 500 });
    g.beginPath(); g.moveTo(px(-W / 2 + F + 0.06), py(H / 2 - 0.345)); g.lineTo(px(W / 2 - F - 0.06), py(H / 2 - 0.345)); g.stroke();
    ZONES.forEach((z, i) => {
      text(g, z.name, px(-W / 2 + F + 0.2), py(rows[i]!), 0.08 * k, INK, { align: 'left', spacing: 0.1 });
      if (i) { g.lineWidth = 1.5; g.beginPath(); g.moveTo(px(-W / 2 + F + 0.06), py(rows[i]! + PITCH / 2)); g.lineTo(px(X - 0.05), py(rows[i]! + PITCH / 2)); g.stroke(); }
    });
    (['meridian', 'vesper', 'halcyon'] as const).forEach((l, i) => {
      const c = new THREE.Color().setRGB(...(LINE_COLORS[l] as unknown as [number, number, number])).getStyle(), y = lineY[i]!, x0 = X + 0.13, x1 = W / 2 - F - 0.13;
      text(g, l.toUpperCase(), px((x0 + x1) / 2), py(y + 0.155), 0.05 * k, INK, { spacing: 0.24 });
      g.strokeStyle = c; g.lineWidth = 0.017 * k;
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(px(x0), py(y + s * 0.062)); g.lineTo(px(x1), py(y + s * 0.062)); g.stroke(); }
    });
    wear(g, w, h, 0.12, 31);
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#6d5f49'; g.fillRect(0, 0, w, h);
  }, { r: 0.55 });

  // flaps: [centre x, y, width, half height, off, on]
  const P = 420, spec = [
    ...ZONES.map((z, i) => ({ x: -0.18, y: rows[i]!, w: 0.9, h: 0.066, off: z.off, on: z.on })),
    ...lineY.map((y) => ({ x: (X + W / 2 - F) / 2, y, w: 0.56, h: 0.082, off: 'RUNNING', on: 'PARKED' })),
  ];
  const flapMat = rig.print(sheet.texture);
  flapMat.transparent = false; flapMat.polygonOffset = false;
  const movers = spec.map((f) => {
    const face = (label: string, bg: string, fg: string) => sheet.area(f.w * P, 2 * f.h * P, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); text(g, label, w / 2, h * 0.53, h * 0.72, fg, { spacing: 0.1, max: w * 0.9 });
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, h / 2 - 1, w, 2);
    });
    const off = face(f.off, FLAP, CREAM), on = face(f.on, AMBER, INK), mid = (r: readonly number[]): number => (r[1]! + r[3]!) / 2;
    const half = (r: readonly [number, number, number, number], top: boolean): [number, number, number, number] => (top ? [r[0], mid(r), r[2], r[3]] : [r[0], r[1], r[2], mid(r)]);
    const enamel = { c: [1, 1, 1] as const, r: 0.5, m: 0 };
    sheet.bag.add(quad(f.w, f.h, half(on, true), 0.0008), enamel, T(f.x, f.y, 0.013), 'keep');   // behind the flap: the new word's top
    sheet.bag.add(quad(f.w, f.h, half(off, false), -f.h - 0.0008), enamel, T(f.x, f.y, 0.013), 'keep'); // the old word's foot
    const flap = new Bag(), nb = half(on, false);
    flap.add(quad(f.w, f.h, half(off, true), 0.0008), enamel, T(0, 0, 0.0012), 'keep');
    flap.add(quad(f.w, f.h, [nb[0], nb[3], nb[2], nb[1]], 0.0008), enamel, T(0, 0, -0.0012), 'keep'); // the new word's foot, upside down until it lands
    const m = new THREE.Mesh(flap.geometry(), flapMat);
    m.position.set(f.x, f.y, 0.0165);
    m.name = 'shelterFlap'; m.userData.noShadow = true;
    group.add(m);
    // black well and brass bezel, hinge pins at the ends
    b.add(plate([...rect(f.x - f.w / 2 - 0.034, f.y - f.h - 0.034, f.x + f.w / 2 + 0.034, f.y + f.h + 0.034)], 0.03, 0.007, [rect(f.x - f.w / 2 - 0.006, f.y - f.h - 0.008, f.x + f.w / 2 + 0.006, f.y + f.h + 0.008)]), S.brass);
    b.add(plate(rect(f.x - f.w / 2 - 0.01, f.y - f.h - 0.012, f.x + f.w / 2 + 0.01, f.y + f.h + 0.012), 0.004, 0), S.bakeliteBlack, T(0, 0, 0.006));
    for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 12).rotateZ(Math.PI / 2), S.brass, T(f.x + s * (f.w / 2 + 0.004), f.y, 0.02));
    return { mesh: m, p: 0 };
  });

  // jewel lamps, one per zone, and their bezels
  const jewels = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ name: 'shelterJewel', fog: false }), ZONES.length);
  jewels.name = 'shelterJewels'; jewels.userData.noShadow = true;
  const jx = -W / 2 + F + 0.11;
  rows.forEach((y, i) => { jewels.setMatrixAt(i, T(jx, y, 0.012)); jewels.setColorAt(i, new THREE.Color(0, 0, 0)); b.add(turn([[0.021, 0], [0.031, 0.002], [0.029, 0.013], [0.021, 0.015]], 24).rotateX(Math.PI / 2), S.brass, T(jx, y, 0.002)); });
  group.add(jewels);

  // mouth discs: edge-on while open, red face when shut
  const discBag = new Bag();
  discBag.add(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 28).rotateX(Math.PI / 2), S.enamelRed);
  discBag.add(plate(rect(-0.021, -0.0055, 0.021, 0.0055), 0.0052, 0), S.enamelCream, T(0, 0, 0));
  const discs = new THREE.InstancedMesh(discBag.geometry(), rig.material, PORTALS.length);
  discs.name = 'shelterMouthDiscs'; discs.userData.noShadow = true; discs.frustumCulled = false;
  const li = { meridian: 0, vesper: 1, halcyon: 2 } as const;
  const discAt = PORTALS.map((p) => {
    // trains run left to right on track 0, right to left on track 1
    const left = (p.role === 'in') === (p.track === 0);
    return [left ? X + 0.13 : W / 2 - F - 0.13, lineY[li[p.line]]! + (p.track === 0 ? 0.062 : -0.062)] as const;
  });
  for (const [x, y] of discAt) b.add(plate(circle(x, y, 0.045), 0.012, 0.003, [circle(x, y, 0.036)]), S.brass), b.add(plate(circle(x, y, 0.037), 0.003, 0), S.bakeliteBlack, T(0, 0, 0.002));
  group.add(discs);

  const body = new THREE.Mesh(b.geometry(), rig.material);
  body.name = 'shelterBoardCase'; body.userData.noShadow = true;
  const faceMesh = new THREE.Mesh(sheet.bag.geometry(), flapMat);
  faceMesh.name = 'shelterBoardFace'; faceMesh.userData.noShadow = true;
  group.add(body, faceMesh);
  // picture light: a brass hood over the whole width
  const hood = new Bag();
  hood.add(new THREE.CylinderGeometry(0.055, 0.055, W * 0.86, 20, 1, true, Math.PI * 0.75, Math.PI * 1.25).rotateZ(Math.PI / 2), S.brass, T(0, H / 2 + 0.13, 0.3));
  hood.add(new THREE.CylinderGeometry(0.017, 0.017, W * 0.84, 12).rotateZ(Math.PI / 2), { ...S.bulb, e: 2.4 }, T(0, H / 2 + 0.125, 0.3));
  for (const x of [-1.1, 0, 1.1]) hood.add(new THREE.TorusGeometry(0.15, 0.009, 8, 14, Math.PI / 2).rotateY(-Math.PI / 2), S.brass, T(x, H / 2 - 0.02, 0.3).multiply(T(0, 0, -0.0)));
  const hm = new THREE.Mesh(hood.geometry(), rig.material);
  hm.name = 'shelterBoardHood'; hm.userData.noShadow = true;
  group.add(hm);

  const targets = (): number[] => {
    const s = shelter.state, on = (v: number): number => (v >= 0.999 ? 1 : 0);
    return [on(s.hallCap01), on(Math.min(s.skyIris01, s.hatches01)), on(Math.min(s.blastDoors01, s.tunnelDoor01)), on(s.hiddenDoors01), on(s.lockers01), on(s.cots01), on(s.bathsReserve01), shelter.parked.meridian, shelter.parked.vesper, shelter.parked.halcyon];
  };
  const c = new THREE.Color(), m4 = new THREE.Matrix4();
  let lastBlast = -1;
  const pose = (): void => {
    const s = shelter.state;
    movers.forEach((m) => { const p = m.p; m.mesh.rotation.x = Math.PI * (p * p); }); // falls, does not glide
    const run = [s.hallCap01, (s.skyIris01 + s.hatches01) / 2, (s.blastDoors01 + s.tunnelDoor01) / 2, s.hiddenDoors01, s.lockers01, s.cots01, s.bathsReserve01];
    run.forEach((v, i) => { const k = v >= 0.999 ? 1 : v > 0.001 ? 0.35 : 0; jewels.setColorAt(i, c.setRGB(0.09 + 3.6 * k, 0.03 + 1.5 * k, 0.012 + 0.28 * k)); });
    jewels.instanceColor!.needsUpdate = true;
    if (s.blastDoors01 !== lastBlast) {
      lastBlast = s.blastDoors01;
      for (let i = 0; i < PORTALS.length; i++) { const q = Math.max(0, (mouthClosed01(i, lastBlast) - 0.8) / 0.2), a = discAt[i]!; discs.setMatrixAt(i, m4.makeRotationY((1 - q) * Math.PI * 0.5).setPosition(a[0], a[1], 0.02)); }
      discs.instanceMatrix.needsUpdate = true;
    }
  };
  pose();
  return {
    group,
    update(dt, clack) {
      const t = targets();
      movers.forEach((m, i) => {
        if (m.p === t[i]) return;
        m.p = t[i]! > m.p ? Math.min(1, m.p + dt / BOARD.flapSec) : Math.max(0, m.p - dt / BOARD.flapSec);
        if (m.p === t[i]) clack();
      });
      pose();
    },
    settle() { const t = targets(); movers.forEach((m, i) => { m.p = t[i]!; }); pose(); },
    flaps: () => movers.map((m) => m.p),
  };
}
