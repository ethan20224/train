import * as THREE from 'three';
import { SHELL, SHELTER, CAVERN } from '../../../layoutMetro';
import { dayNight } from '../../../metro/dayNight';
import { sweep, v3, type P2 } from '../../concourse/geo';
import { Bag, S, T, block, pipe, plate, rect, rivet, rod, tint, turn } from './bag';
import { buildBoard, type Board } from './board';
import { shelter } from './control';
import { AMBER, OIL, createRig } from './light';
import { CABINETS, CHART_DESK, STOOLS } from './plan';
import { PrintSheet, drawEmblem, text, wear } from './print';

/**
 * The command gallery (spec 7.10): a 1940s control room behind the north end wall of the Crossing, looking down the whole nave through one long
 * slot. Riveted steel ribs carry a painted vault; two-tone enamel walls, waxed linoleum, bakelite and brass. The lever stands at the slot, the
 * status board fills the east end.
 */
const G = SHELTER.gallery, Y = G.y, X0 = G.xMin, X1 = G.xMax, Z0 = G.zMin, Z1 = G.zMax, ZC = (Z0 + Z1) / 2;
const course = (n: number): number => CAVERN.baseFloorY + SHELL.plinthH + n * SHELL.courseH;
const SLOT = { x0: G.slot.xMin, x1: G.slot.xMax, y0: course(G.slot.course), y1: course(G.slot.course + 1) };
const DADO = Y + 1.18;

export interface Gallery {
  group: THREE.Group;
  board: Board;
  update(dt: number, clack: () => void): void;
  settle(): void;
}

export function buildGallery(renderer: THREE.WebGLRenderer, env: THREE.Texture): Gallery {
  const group = new THREE.Group();
  group.name = 'shelterGallery';
  const lampX = [-6.2, -1.6, 3.0], lampY = G.crownY - 0.34;
  const rig = createRig('shelterGalleryRig', [
    ...lampX.map((x) => ({ a: [x, lampY, ZC] as const, color: OIL, power: 9.5, reach: 10 })),
    { a: [SLOT.x0 + 1.3, SLOT.y1 - 0.45, Z0 - 0.5], b: [SLOT.x1 - 1.3, SLOT.y1 - 0.45, Z0 - 0.5], color: [0.8, 0.9, 1], power: 7, reach: 8 }, // daylight of the nave
    { a: [G.boardX - 1.15, Y + 2.3, ZC - 1.2], b: [G.boardX - 1.15, Y + 2.3, ZC + 1.2], color: [1, 0.76, 0.48], power: 5, reach: 5.5 },
    { a: [(CHART_DESK.x0 + CHART_DESK.x1) / 2, Y + 1.22, Z1 - 0.4], color: [1, 0.66, 0.34], power: 1.6, reach: 3 },
  ], { env, envGain: 0.9, ambient: [0.95, 0.68, 0.43], haze: [0.03, 0.02, 0.011, 0.012] });
  const mesh = (b: Bag, name: string): THREE.Mesh => { const m = new THREE.Mesh(b.geometry(), rig.material); m.name = name; m.userData.noShadow = true; group.add(m); return m; };
  const b = new Bag(), sheet = new PrintSheet(2048, renderer);

  // ---- shell
  b.add(block(X0, Y - 0.12, Z0, X1, Y, Z1, 0.002), S.lino);
  const vaultPts: P2[] = [];
  for (let i = 0; i <= 20; i++) { const a = Math.PI * (1 - i / 20); vaultPts.push([ZC + ((Z1 - Z0) / 2) * Math.cos(a), G.springY + (G.crownY - G.springY) * Math.sin(a)]); }
  const alongX = (x: number) => ({ o: v3(x, 0, 0), a: v3(0, 0, 1), b: v3(0, 1, 0) });
  b.add(sweep(vaultPts, [alongX(X0), alongX(X1)], { smooth: 60 }), tint(S.enamelCream, 1.05), undefined, 'keep');
  // walls in two tones; the slot wall and the wall with the back door are cut
  const wall = (w0: number, w1: number, m: THREE.Matrix4, holes: ReadonlyArray<readonly [number, number, number, number]>, top = G.springY): void => {
    for (const [y0, y1, s] of [[Y, DADO, S.enamelGreen], [DADO, top, S.enamelCream]] as const) {
      const cut = holes.map(([a, c, d, e]) => [a, Math.max(c, y0), d, Math.min(e, y1)] as const).filter((h) => h[3] - h[1] > 0.01);
      const xs = [w0, ...cut.flatMap((h) => [h[0], h[2]]), w1].sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i]!, d = xs[i + 1]!, h = cut.find((q) => (a + d) / 2 > q[0] && (a + d) / 2 < q[2]);
        for (const [p, q] of h ? [[y0, h[1]], [h[3], y1]] as const : [[y0, y1]] as const) if (q - p > 0.005 && d - a > 0.005) b.add(new THREE.PlaneGeometry(d - a, q - p).translate((a + d) / 2, (p + q) / 2, 0), s, m);
      }
    }
  };
  const inner = { x0: SLOT.x0 - 0.06, x1: SLOT.x1 + 0.06, y0: SLOT.y0 - 0.16, y1: SLOT.y1 + 0.03 };
  wall(X0, X1, T(0, 0, Z0), [[inner.x0, inner.y0, inner.x1, inner.y1]]);
  wall(-X1, -X0, T(0, 0, Z1, Math.PI), [[-G.door.x - G.door.half, Y, -G.door.x + G.door.half, Y + G.door.height]]);
  // end walls run up into the vault
  for (const [x, ry] of [[X0, Math.PI / 2], [X1, -Math.PI / 2]] as const) {
    const s = ry > 0 ? -1 : 1, end = new THREE.Shape(([[Z0, Y], [Z1, Y], [Z1, G.springY], ...[...vaultPts].reverse(), [Z0, G.springY]] as P2[]).map(([z, y]) => new THREE.Vector2(s * (z - ZC), y)));
    b.add(new THREE.ShapeGeometry(end), S.enamelCream, T(x, 0, ZC, ry));
    b.add(new THREE.PlaneGeometry(Z1 - Z0, DADO - Y).translate(0, (DADO + Y) / 2, 0.004), S.enamelGreen, T(x, 0, ZC, ry));
  }
  // dado line, skirting, conduit
  const run = (y0: number, y1: number, d: number, s: (typeof S)[keyof typeof S]): void => {
    for (const [a, c] of [[X0, G.door.x - G.door.half - 0.1], [G.door.x + G.door.half + 0.1, X1]] as const) b.add(block(a, y0, Z1 - d, c, y1, Z1 + 0.01, 0.004), s);
    b.add(block(X0, y0, Z0 - 0.01, X1, y1, Z0 + d, 0.004), s);
    for (const x of [X0, X1]) b.add(block(x === X0 ? x - 0.01 : x - d, y0, Z0, x === X0 ? x + d : x + 0.01, y1, Z1, 0.004), s);
  };
  run(Y, Y + 0.13, 0.022, S.bakeliteBlack);
  for (const z of [Z1 - 0.045, Z1 - 0.1]) b.add(rod([X0, G.springY - 0.11, z], [X1, G.springY - 0.11, z], 0.015, 10), tint(S.enamelCream, 0.9));

  // ---- slot: splayed steel embrasure, five fins on the wall's joints, ledge and leaning rail
  const zo = 128.215;
  const splay = (a: P2, c: P2, a2: P2, c2: P2): void => { // outer edge a-c, inner edge a2-c2
    const g = new THREE.BufferGeometry(), p = [v3(a[0], a[1], zo), v3(c[0], c[1], zo), v3(c2[0], c2[1], Z0), v3(a2[0], a2[1], Z0)];
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => p[k]!.toArray()), 3)); g.computeVertexNormals();
    b.add(g, S.greySteel);
  };
  const [o0, o1, i0, i1] = [[SLOT.x0 + 0.03, SLOT.y0 + 0.03], [SLOT.x1 - 0.03, SLOT.y1 - 0.02], [inner.x0, inner.y0], [inner.x1, inner.y1]] as const;
  splay([o0[0], o0[1]], [o1[0], o0[1]], [i0[0], i0[1]], [i1[0], i0[1]]); splay([o0[0], o1[1]], [o1[0], o1[1]], [i0[0], i1[1]], [i1[0], i1[1]]);
  splay([o0[0], o0[1]], [o0[0], o1[1]], [i0[0], i0[1]], [i0[0], i1[1]]); splay([o1[0], o0[1]], [o1[0], o1[1]], [i1[0], i0[1]], [i1[0], i1[1]]);
  b.add(plate(rect(SLOT.x0 - 0.8, SLOT.y0 - 0.8, SLOT.x1 + 0.8, SLOT.y1 + 1.2), 0.02, 0, [rect(o0[0], o0[1], o1[0], o1[1])]), tint(S.greySteel, 0.4), T(0, 0, zo - 0.012));
  const rv = rivet(0.014);
  for (let k = 1; k < 6; k++) {
    const x = SLOT.x0 + k * SHELL.panelW;
    b.add(block(x - 0.012, inner.y0, zo, x + 0.012, inner.y1, zo + 0.26, 0.004), S.greySteel);
    b.add(block(x - 0.045, inner.y0 - 0.02, zo + 0.25, x + 0.045, inner.y1 + 0.04, zo + 0.275, 0.005), S.greySteel);
    for (let q = 0; q < 8; q++) b.add(rv, tint(S.greySteel, 1.4), T(x, inner.y0 + 0.2 + q * 0.18, zo + 0.275));
  }
  for (const y of [inner.y0 - 0.035, inner.y1 + 0.035]) {
    b.add(block(X0 + 0.02, y - 0.04, Z0 - 0.02, X1 - 0.02, y + 0.04, Z0 + 0.014, 0.005), S.greySteel);
    for (let q = 0; q < 104; q++) b.add(rv, tint(S.greySteel, 1.4), T(X0 + 0.14 + q * 0.178, y, Z0 + 0.014));
  }
  b.add(block(SLOT.x0, inner.y0 - 0.004, Z0 - 0.1, SLOT.x1, inner.y0 + 0.026, Z0 + 0.17, 0.012), S.bakelite); // ledge
  b.add(rod([SLOT.x0 + 0.1, Y + 0.84, Z0 + 0.15], [SLOT.x1 - 0.1, Y + 0.84, Z0 + 0.15], 0.0215, 16), S.brass);
  for (let k = 0; k <= 12; k++) { const x = SLOT.x0 + 0.25 + k * 1.4583; b.add(turn([[0.03, 0], [0.03, 0.01], [0.012, 0.024], [0.011, 0.25], [0.02, 0.262]], 14), S.brass, T(x, inner.y0 + 0.026, Z0 + 0.15)); }

  // ---- riveted ribs on the same 3 m rhythm
  for (let k = 0; k <= 6; k++) {
    const x = SLOT.x0 + k * 3, hw = 0.11;
    const inside = vaultPts.map(([z, y]): P2 => [ZC + (z - ZC) * 0.978, y - 0.045]);
    b.add(plate([...inside, ...[...vaultPts].reverse()], hw * 2, 0), S.greySteel, T(x - hw, 0, 0, Math.PI / 2).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)));
    b.add(block(x - hw, Y + 0.13, Z1 - 0.045, x + hw, G.springY + 0.01, Z1 + 0.01, 0.005), S.greySteel);
    for (let q = 1; q < 20; q++) { const [z, y] = inside[q]!, [zp, yp] = inside[q - 1]!, [zn, yn] = inside[q + 1]!, d = v3(0, -(zn - zp), yn - yp).normalize(), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), d)); for (const e of [-0.075, 0.075]) b.add(rv, tint(S.greySteel, 1.4), m.clone().setPosition(x + e, y, z)); }
    for (let q = 0; q < 14; q++) for (const e of [-0.075, 0.075]) b.add(rv, tint(S.greySteel, 1.4), T(x + e, Y + 0.24 + q * 0.158, Z1 - 0.045, Math.PI));
  }

  // ---- ceiling lamps: opal bowls in brass galleries
  for (const x of lampX) {
    b.add(turn([[0.075, 0], [0.08, 0.012], [0.02, 0.03], [0.014, 0.3]], 20), S.brass, T(x, G.crownY - 0.3, ZC));
    b.add(turn([[0.0, -0.075], [0.09, -0.066], [0.15, -0.03], [0.17, 0.02], [0.165, 0.045]], 32), { c: [1, 0.6, 0.27], r: 0.25, m: 0, e: 2.1 }, T(x, lampY + 0.02, ZC));
    b.add(turn([[0.163, 0.04], [0.178, 0.044], [0.178, 0.062], [0.07, 0.078]], 32), S.brass, T(x, lampY + 0.02, ZC));
  }

  cabinets(b, sheet);
  desk(b, sheet);
  backDoor(b);
  // stools at the slot
  for (const [x, z] of STOOLS) stool(b, x, z);
  // west end: section of the works, clock
  sheet.put(2.3, 1.15, 330, T(X0 + 0.02, Y + 1.72, ZC, Math.PI / 2), section, { r: 0.55 });
  const W2 = T(X0, Y + 1.72, ZC, Math.PI / 2);
  b.add(plate(rect(-1.2, -0.625, 1.2, 0.625), 0.03, 0.006, [rect(-1.15, -0.575, 1.15, 0.575)]), S.oak, W2);
  // enamel plate over the back door
  sheet.put(0.9, 0.15, 420, T(G.door.x, Y + G.door.height + 0.2, Z1 - 0.012, Math.PI), (g, w, h) => { g.fillStyle = '#1b2a22'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8dcb8'; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); text(g, 'OLD SERVICE WAY', w / 2, h / 2, h * 0.46, '#e8dcb8', { spacing: 0.14, max: w * 0.88 }); }, { r: 0.25 });

  lever(b, sheet);
  mesh(b, 'shelterGalleryRoom');
  const handle = new Bag();
  leverArm(handle);
  const arm = mesh(handle, 'shelterLever');
  arm.position.set(G.lever.x, Y + 0.42, G.lever.z);

  const board = buildBoard(rig, renderer);
  board.group.position.set(G.boardX + 0.16, Y + 1.36, ZC);
  board.group.rotation.y = -Math.PI / 2;
  group.add(board.group);
  const pm = new THREE.Mesh(sheet.bag.geometry(), rig.print(sheet.texture));
  pm.name = 'shelterGalleryPrints'; pm.userData.noShadow = true;
  group.add(pm);

  const pose = (): void => {
    const e = shelter.lever01, k = e * e * (3 - 2 * e);
    arm.rotation.x = -0.52 + 1.12 * k;
    const a = shelter.state.amber01, dn = dayNight.state, day = (1 - 0.86 * dn.night) * shelter.visor01, mix = (p: number, q: number): number => p + (q - p) * a;
    rig.set(3, day * mix(1, 0.6), [mix(0.8 + 0.2 * dn.golden, AMBER[0]), mix(0.9 - 0.2 * dn.golden, AMBER[1]), mix(1 - 0.5 * dn.golden, AMBER[2])]);
    for (let i = 0; i < 3; i++) rig.set(i, mix(1, 0.92));
    rig.ambient(0.95 - 0.12 * a, 0.68 - 0.18 * a, 0.43 - 0.2 * a);
  };
  pose();
  return { group, board, update(dt, clack) { board.update(dt, clack); pose(); }, settle() { board.settle(); pose(); } };
}

// --- lever ------------------------------------------------------------------------------------------------------------------
/** Pedestal and quadrant, like one lever lifted out of a signal box. */
function lever(b: Bag, sheet: PrintSheet): void {
  const m = T(G.lever.x, Y, G.lever.z), put = (g: THREE.BufferGeometry, s: (typeof S)[keyof typeof S] | ReturnType<typeof tint>, m2 = new THREE.Matrix4()): void => { b.add(g, s, m.clone().multiply(m2)); };
  put(block(-0.24, 0, -0.27, 0.24, 0.05, 0.27, 0.012), S.greySteel);
  put(block(-0.18, 0.045, -0.21, 0.18, 0.4, 0.21, 0.014), S.enamelGreen);
  for (const x of [-0.2, 0.2]) for (const z of [-0.23, 0.23]) put(turn([[0.022, 0], [0.022, 0.014], [0.013, 0.02], [0, 0.022]], 6), S.brass, T(x, 0.05, z));
  // twin cast cheeks with an arc of teeth, brass-faced
  const R0 = 0.1, R1 = 0.38, arc = (r: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [r * Math.sin(a), r * Math.cos(a)]; });
  const cheek: P2[] = [[-0.2, -0.05], ...arc(R1, -0.86, 0.94, 36), [0.2, -0.05]];
  const window = [...arc(R1 - 0.075, -0.66, 0.74, 18), ...arc(R0 + 0.05, -0.66, 0.74, 10).reverse()];
  for (const x of [-0.062, 0.042]) put(plate(cheek, 0.02, 0.003, [window]), S.oldIron, T(x, 0.42, 0, Math.PI / 2).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)));
  put(plate([...arc(R1 + 0.004, -0.86, 0.94, 40), ...arc(R1 - 0.02, -0.86, 0.94, 40).reverse()], 0.03, 0.002), S.brass, T(-0.092, 0.42, 0, Math.PI / 2).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)));
  for (const a of [-0.52, 0.6]) put(block(-0.075, -0.018, -0.012, 0.075, 0.03, 0.012, 0.004), S.brass, T(0, 0.42 + (R1 - 0.01) * Math.cos(a), (R1 - 0.01) * Math.sin(a), 0, a));
  put(new THREE.CylinderGeometry(0.032, 0.032, 0.17, 20).rotateZ(Math.PI / 2), S.brass, T(0, 0.42, 0));
  // enamel plate toward the operator
  sheet.put(0.3, 0.24, 700, m.clone().multiply(T(0, 0.235, 0.2135)), (g, w, h) => {
    g.fillStyle = '#e9dfc2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7c1a10'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16);
    drawEmblem(g, w / 2, h * 0.3, h * 0.17, '#7c1a10');
    text(g, 'SHELTER', w / 2, h * 0.62, h * 0.17, '#7c1a10', { spacing: 0.18 });
    text(g, 'PULL TO SEAL', w / 2, h * 0.81, h * 0.095, '#17120d', { spacing: 0.16, weight: 500 });
  }, { r: 0.22 });
}
/** Origin on the pivot, up when vertical. */
function leverArm(b: Bag): void {
  b.add(plate([[-0.019, -0.03], [0.019, -0.03], [0.026, 0.12], [0.017, 0.62], [-0.017, 0.62], [-0.026, 0.12]], 0.026, 0.005), S.enamelRed, T(-0.013, 0, 0, Math.PI / 2));
  b.add(turn([[0.013, 0.6], [0.017, 0.62], [0.0165, 0.66], [0.021, 0.7], [0.0235, 0.76], [0.021, 0.82], [0.0175, 0.845], [0, 0.852]], 20), S.brass);
  // catch handle and its rod
  b.add(pipe([[0, 0.655, -0.03], [0, 0.69, -0.058], [0, 0.8, -0.062]], 0.0075, 0.03, 8), S.brass);
  b.add(rod([0, 0.34, -0.034], [0, 0.66, -0.03], 0.0055, 8), S.brass);
  b.add(block(-0.016, 0.32, -0.046, 0.016, 0.4, -0.02, 0.005), S.brass);
}

// --- furniture --------------------------------------------------------------------------------------------------------------
/** Relay cabinets along the back wall: louvred doors, dials, knife switches, a run of jewels, two telephones on top. */
function cabinets(b: Bag, sheet: PrintSheet): void {
  const n = 5, w = (CABINETS.x1 - CABINETS.x0) / n, D = CABINETS.z1 - CABINETS.z0;
  for (let i = 0; i < n; i++) {
    const m = T(CABINETS.x1 - w * (i + 0.5), Y, Z1, Math.PI), h = 1.98, put = (g: THREE.BufferGeometry, s: Parameters<Bag['add']>[1], x = 0, y = 0, z = 0): void => { b.add(g, s, m.clone().multiply(T(x, y, z))); };
    put(block(-w / 2 + 0.004, 0.09, 0, w / 2 - 0.004, h, D - 0.03, 0.014), S.greySteel);
    put(block(-w / 2 + 0.03, 0, 0.02, w / 2 - 0.03, 0.1, D - 0.07, 0.004), S.bakeliteBlack);
    put(block(-w / 2 + 0.05, 0.15, D - 0.04, w / 2 - 0.05, 0.95, D - 0.012, 0.01), tint(S.greySteel, 1.12)); // door
    for (let k = 0; k < 9; k++) put(plate([[-0.42, 0], [0.42, 0], [0.42, 0.008], [-0.42, 0.008]], 0.024, 0.002).rotateX(0.7), tint(S.greySteel, 0.75), 0, 0.26 + k * 0.035, D - 0.018);
    put(turn([[0.026, 0], [0.026, 0.008], [0.011, 0.014], [0.011, 0.03], [0.021, 0.036], [0.022, 0.052], [0, 0.056]], 20).rotateX(Math.PI / 2), S.brass, w / 2 - 0.14, 0.8, D - 0.012);
    // instrument panel in black bakelite
    put(block(-w / 2 + 0.05, 1.0, D - 0.04, w / 2 - 0.05, 1.86, D - 0.01, 0.01), S.bakeliteBlack);
    const dial = (x: number, y: number, r: number, label: string, value: number): void => {
      put(turn([[r, 0], [r * 1.14, 0.004], [r * 1.12, 0.026], [r, 0.03]], 36).rotateX(Math.PI / 2), S.brass, x, y, D - 0.012);
      sheet.put(2 * r, 2 * r, 620, m.clone().multiply(T(x, y, D - 0.0065)), (g, ww) => {
        const c = ww / 2; g.fillStyle = '#efe5c9'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#17120d';
        for (let q = 0; q <= 30; q++) { const a = Math.PI * (0.8 + (1.4 * q) / 30), l = q % 5 ? 0.09 : 0.17; g.lineWidth = q % 5 ? 1.2 : 2.4; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.84, c + Math.sin(a) * c * 0.84); g.lineTo(c + Math.cos(a) * c * (0.84 - l), c + Math.sin(a) * c * (0.84 - l)); g.stroke(); }
        text(g, label, c, c * 1.42, c * 0.2, '#17120d', { max: c * 1.2 });
        const a = Math.PI * (0.8 + 1.4 * value); g.lineWidth = 3.2; g.beginPath(); g.moveTo(c - Math.cos(a) * c * 0.16, c - Math.sin(a) * c * 0.16); g.lineTo(c + Math.cos(a) * c * 0.7, c + Math.sin(a) * c * 0.7); g.stroke(); g.beginPath(); g.arc(c, c, c * 0.07, 0, 7); g.fill();
      }, { r: 0.2 });
    };
    if (i % 2 === 0) { dial(-0.33, 1.62, 0.155, ['AIR IN', 'WATER', 'LIGHT MAINS'][i / 2]!, 0.52 + 0.07 * i); dial(0.05, 1.62, 0.155, ['AIR OUT', 'SPRING °C', 'BATTERY'][i / 2]!, 0.4 + 0.1 * i); dial(0.4, 1.7, 0.085, 'AMP', 0.35); }
    else for (let k = 0; k < 5; k++) { // knife switches
      const x = -0.4 + k * 0.2;
      for (const y of [1.5, 1.7]) put(block(x - 0.024, y - 0.02, D - 0.012, x + 0.024, y + 0.02, D + 0.014, 0.004), S.brass);
      put(block(x - 0.008, 1.48, D + 0.004, x + 0.008, 1.74, D + 0.014, 0.003), S.brass);
      put(turn([[0.009, 0], [0.014, 0.012], [0.016, 0.06], [0.011, 0.085], [0, 0.09]], 14).rotateX(1.2), S.bakelite, x, 1.735, D + 0.01);
    }
    for (let k = 0; k < 8; k++) { // jewels and toggles
      const x = -0.42 + k * 0.12, lit = (i * 3 + k * 5) % 7 < 2;
      put(turn([[0.015, 0], [0.019, 0.002], [0.018, 0.01], [0.013, 0.012]], 16).rotateX(Math.PI / 2), S.brass, x, 1.27, D - 0.012);
      put(new THREE.SphereGeometry(0.0125, 12, 6), lit ? { c: [1, 0.42, 0.08], r: 0.2, m: 0, e: 2.2 } : { c: [0.12, 0.02, 0.012], r: 0.12, m: 0 }, x, 1.27, D - 0.004);
      put(turn([[0.013, 0], [0.013, 0.008], [0.005, 0.01], [0.0065, 0.035], [0, 0.038]], 12).rotateX(Math.PI / 2 - (lit ? 0.45 : -0.45)), S.brass, x, 1.13, D - 0.012);
    }
  }
}

/** Chart desk: sloping linoleum top, an open log, telephone, shaded lamp. */
function desk(b: Bag, sheet: PrintSheet): void {
  const w = CHART_DESK.x1 - CHART_DESK.x0, D = CHART_DESK.z1 - CHART_DESK.z0, m = T((CHART_DESK.x0 + CHART_DESK.x1) / 2, Y, Z1, Math.PI), put = (g: THREE.BufferGeometry, s: Parameters<Bag['add']>[1], m2: THREE.Matrix4): void => { b.add(g, s, m.clone().multiply(m2)); };
  const top = T(0, 0.86, D / 2, 0, 0.14);
  put(block(-w / 2, -0.02, -D / 2, w / 2, 0.022, D / 2, 0.012), S.oak, top);
  put(block(-w / 2 + 0.05, 0.02, -D / 2 + 0.16, w / 2 - 0.05, 0.027, D / 2 - 0.04, 0.002), tint(S.enamelGreen, 0.7), top);
  put(block(-w / 2, 0.02, D / 2 - 0.02, w / 2, 0.045, D / 2, 0.006), S.oak, top);
  for (const x of [-w / 2 + 0.09, w / 2 - 0.09]) { put(pipe([[x, 0.02, 0.1], [x, 0.84, 0.1]], 0.02), S.oldIron, T(0, 0, 0)); put(pipe([[x, 0.02, D - 0.09], [x, 0.78, D - 0.09]], 0.02), S.oldIron, T(0, 0, 0)); put(rod([x, 0.16, 0.1], [x, 0.16, D - 0.09], 0.012), S.oldIron, T(0, 0, 0)); }
  put(rod([-w / 2 + 0.09, 0.16, 0.36], [w / 2 - 0.09, 0.16, 0.36], 0.014), S.brass, T(0, 0, 0));
  put(block(-0.32, 0.027, -0.2, 0.32, 0.045, 0.24, 0.006), S.leather, top); put(block(-0.305, 0.04, -0.19, 0.305, 0.052, 0.23, 0.004), S.paper, top);
  sheet.put(0.6, 0.4, 420, m.clone().multiply(top).multiply(T(0, 0.0535, 0.02, 0, -Math.PI / 2)), (g, ww, h) => {
    g.fillStyle = '#e4d9ba'; g.fillRect(0, 0, ww, h); g.strokeStyle = 'rgba(60,70,110,0.4)'; g.lineWidth = 1;
    for (let i = 0; i < 17; i++) { g.beginPath(); g.moveTo(ww * 0.03, h * (0.1 + i * 0.05)); g.lineTo(ww * 0.97, h * (0.1 + i * 0.05)); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(ww / 2 - 2, 0, 4, h);
    ['3 Sept  Doors tried. All sound.', '4 Sept  Spring steady, 41 deg.', '5 Sept  Lamps trimmed. Quiet.', '6 Sept  Fans run one hour.', '7 Sept  Quiet.'].forEach((s, i) => { g.font = `italic ${h * 0.05}px "Snell Roundhand", "Apple Chancery", Georgia, serif`; g.fillStyle = '#22264a'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, ww * 0.05, h * (0.145 + i * 0.1)); });
  }, { r: 0.85 });
  // telephone
  const ph = m.clone().multiply(top).multiply(T(0.58, 0.027, -0.08, -0.25));
  b.add(turn([[0.1, 0], [0.105, 0.012], [0.075, 0.05], [0.05, 0.085], [0, 0.088]], 4).rotateY(Math.PI / 4), S.bakeliteBlack, ph);
  b.add(turn([[0.043, 0], [0.043, 0.008], [0.015, 0.012], [0, 0.012]], 28), S.brass, ph.clone().multiply(T(0, 0.045, 0.062, 0, 0.95)));
  b.add(pipe([[-0.105, 0.112, 0], [-0.07, 0.142, 0], [0.07, 0.142, 0], [0.105, 0.112, 0]], 0.0145, 0.05, 12), S.bakeliteBlack, ph);
  for (const s of [-1, 1]) b.add(turn([[0.031, 0], [0.034, 0.01], [0.022, 0.034], [0, 0.036]], 20), S.bakeliteBlack, ph.clone().multiply(T(s * 0.108, 0.088, 0)));
  // lamp with a green enamel shade
  const lp = m.clone().multiply(T(-0.55, 0.92, 0.2));
  b.add(turn([[0.085, 0], [0.088, 0.012], [0.03, 0.028], [0.011, 0.05]], 28), S.brass, lp);
  b.add(pipe([[0, 0.03, 0], [0, 0.4, 0], [0.12, 0.47, 0.14]], 0.008, 0.12), S.brass, lp);
  b.add(turn([[0.125, 0], [0.118, 0.035], [0.07, 0.1], [0.026, 0.128], [0.022, 0.15]], 32), S.enamelGreen, lp.clone().multiply(T(0.13, 0.365, 0.15)));
  b.add(new THREE.SphereGeometry(0.036, 14, 10), S.bulb, lp.clone().multiply(T(0.13, 0.4, 0.15)));
}

function stool(b: Bag, x: number, z: number): void {
  b.add(turn([[0, 0.6], [0.155, 0.6], [0.17, 0.612], [0.17, 0.632], [0.14, 0.652], [0, 0.656]], 36), S.leather, T(x, Y, z));
  b.add(turn([[0.02, 0.05], [0.02, 0.6]], 16), S.brass, T(x, Y, z));
  b.add(new THREE.TorusGeometry(0.13, 0.009, 8, 32).rotateX(Math.PI / 2), S.brass, T(x, Y + 0.24, z));
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.4; b.add(pipe([[0.015, 0.12, 0], [0.1, 0.09, 0], [0.2, 0.012, 0]], 0.012, 0.06), S.oldIron, T(x, Y, z, a)); b.add(rod([0.012, 0.24, 0], [0.13, 0.24, 0], 0.006), S.brass, T(x, Y, z, a)); }
}

/** Riveted steel door of the service way, standing open against the wall. */
function backDoor(b: Bag): void {
  const { x, half, height: h } = G.door, w = half * 2;
  for (const s of [-1, 1]) b.add(block(x + s * (half + 0.045) - 0.055, Y, Z1 - 0.03, x + s * (half + 0.045) + 0.055, Y + h + 0.1, Z1 + 0.14, 0.006), S.greySteel);
  b.add(block(x - half - 0.1, Y + h - 0.004, Z1 - 0.03, x + half + 0.1, Y + h + 0.1, Z1 + 0.14, 0.006), S.greySteel);
  b.add(block(x - half, Y - 0.02, Z1 - 0.02, x + half, Y + 0.006, Z1 + 0.14, 0.003), S.brass);
  const m = T(x + half + 0.02, Y + 0.02, Z1 - 0.06, Math.PI - 0.09 + Math.PI), put = (g: THREE.BufferGeometry, s: Parameters<Bag['add']>[1], xx = 0, y = 0, z = 0): void => { b.add(g, s, m.clone().multiply(T(xx, y, z))); };
  put(block(0, 0, -0.02, w, h - 0.03, 0.02, 0.005), S.greySteel);
  for (const y of [0.07, (h - 0.03) / 2, h - 0.1]) put(block(0.01, y - 0.055, -0.034, w - 0.01, y + 0.055, -0.016, 0.004), S.greySteel);
  const rv = rivet(0.012).rotateY(Math.PI);
  for (const y of [0.045, 0.095, (h - 0.03) / 2 - 0.028, (h - 0.03) / 2 + 0.028, h - 0.125, h - 0.075]) for (let i = 0; i <= 10; i++) put(rv, tint(S.greySteel, 1.4), 0.05 + (i / 10) * (w - 0.1), y, -0.034);
  put(new THREE.TorusGeometry(0.15, 0.012, 8, 32), S.brass, w * 0.62, 1.05, -0.11);
  for (let i = 0; i < 3; i++) put(rod([-0.15, 0, 0], [0.15, 0, 0], 0.008).rotateZ((i * Math.PI) / 3), S.brass, w * 0.62, 1.05, -0.11);
  put(rod([0, 0, 0], [0, 0, -0.1], 0.02), S.oldIron, w * 0.62, 1.05, -0.02);
}

/** Printed long section of the station, as drawn in 1941 (west end wall). */
function section(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#d9cda9'; g.fillRect(0, 0, w, h);
  const ink = '#2a2f45'; g.strokeStyle = ink; g.lineWidth = 2; g.strokeRect(10, 10, w - 20, h - 20); g.lineWidth = 1; g.strokeRect(16, 16, w - 32, h - 32);
  text(g, 'THE DEEP REFUGE   LONGITUDINAL SECTION', w / 2, h * 0.09, h * 0.045, ink, { spacing: 0.2 });
  drawEmblem(g, w * 0.93, h * 0.12, h * 0.05, ink);
  g.lineWidth = 2.4; const L = (...p: number[]): void => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]! * w, p[i + 1]! * h); g.stroke(); };
  L(0.04, 0.2, 0.96, 0.2); L(0.12, 0.2, 0.12, 0.17, 0.4, 0.17, 0.4, 0.2);          // ground and hall
  L(0.22, 0.2, 0.22, 0.46); L(0.31, 0.2, 0.31, 0.46);                               // the shaft
  L(0.31, 0.3, 0.62, 0.3, 0.62, 0.345, 0.31, 0.345);                                // the 1910 platform
  L(0.64, 0.345, 0.7, 0.4, 0.64, 0.45, 0.7, 0.5, 0.6, 0.545);                       // service way
  L(0.08, 0.5, 0.08, 0.86, 0.56, 0.86, 0.56, 0.5, 0.08, 0.5);                       // cavern
  g.fillStyle = 'rgba(160,60,30,0.25)'; g.fillRect(w * 0.56, h * 0.53, w * 0.07, h * 0.05); g.strokeRect(w * 0.56, h * 0.53, w * 0.07, h * 0.05);
  L(0.08, 0.63, 0.56, 0.63); L(0.05, 0.9, 0.6, 0.9);
  g.save(); g.setLineDash([5, 5]); g.lineWidth = 1.2; L(0.05, 0.93, 0.95, 0.93); g.restore();
  g.lineWidth = 0.7; g.globalAlpha = 0.5;
  for (let i = 0; i < 90; i++) { const x = 0.66 + 0.3 * ((i * 37) % 90) / 90, y = 0.55 + 0.33 * ((i * 53) % 90) / 90; L(x, y, x + 0.008, y - 0.012); }
  g.globalAlpha = 1;
  for (const [s, x, y] of [['GRAND HALL', 0.26, 0.145], ['OLD PLATFORM', 0.47, 0.28], ['SERVICE WAY', 0.78, 0.43], ['COMMAND GALLERY', 0.73, 0.565], ['THE CROSSING', 0.3, 0.76], ['HOT SPRING', 0.86, 0.905]] as const) text(g, s, x * w, y * h, h * 0.034, ink, { spacing: 0.14, weight: 500 });
  wear(g, w, h, 0.1, 99); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#b9a981'; g.fillRect(0, 0, w, h);
}
