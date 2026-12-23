import * as THREE from 'three';
import { hallVersion } from '../../../core/hallVersion';
import { CAVERN, SEAL, SHELTER } from '../../../layoutMetro';
import type { HiddenLeaf } from '../shell';
import { Bag, S, T, block, circle, pipe, plate, rect, rod, tint, turn, type Surf } from './bag';
import { emblemGeometry } from './emblem';
import { WARM, createRig, type Rig } from './light';

/**
 * Stone wall panels that are really a door, lockers or the gallery's visor (spec 7.10). Each leaf is the wall's own panels (shell.ts), so shut
 * it cannot be told from the wall but for a small engraved emblem. Open: the leaf sinks 90 mm into the rock, then slides behind its
 * neighbours. Behind the lockers a satin steel rack rolls forward to the wall line.
 */
const SINK = 0.09, BACK = 0.11, FLANGE = 0.215;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const Q = SHELTER.quarters;

export interface HiddenWall {
  group: THREE.Group;
  deepMaterials: THREE.Material[];
  update(door01: number, stair01: number, visor01: number, lockers01: number, amber01: number, camera: THREE.Vector3): void;
}

export function buildHiddenWall(leaves: readonly HiddenLeaf[], limestone: THREE.MeshStandardMaterial, steel: THREE.MeshStandardMaterial, env: THREE.Texture): HiddenWall {
  const group = new THREE.Group();
  group.name = 'shelterHiddenWall';
  const engrave = limestone.clone();
  engrave.onBeforeCompile = limestone.onBeforeCompile;
  engrave.customProgramCacheKey = limestone.customProgramCacheKey;
  engrave.name = 'metroDeepShelterEmblem';
  engrave.polygonOffset = true; engrave.polygonOffsetFactor = -2; engrave.polygonOffsetUnits = -4;
  const deepMesh = (b: Bag, name: string): THREE.Mesh => { const g = b.geometry(); g.deleteAttribute('aSurf'); const m = new THREE.Mesh(g, steel); m.name = name; m.userData.noShadow = true; return m; };

  const parts = leaves.map((leaf) => {
    const w = leaf.x1 - leaf.x0, h = leaf.y1 - leaf.y0, xc = (leaf.x0 + leaf.x1) / 2, kind = leaf.id === 'door' || leaf.id === 'visor' || leaf.id === 'stair' ? leaf.id : 'locker', way = kind === 'door' || kind === 'stair';
    const move = new THREE.Group();
    move.name = `shelterLeaf_${leaf.id}`;
    const stone = new THREE.Mesh(leaf.geometry, limestone);
    stone.name = `shelterStone_${leaf.id}`;
    move.add(stone);
    // local frame of everything behind the wall: x along it, y up from the opening's foot, +z into the rock
    const frame = new THREE.Group();
    frame.applyMatrix4(T(xc, leaf.y0, leaf.z, leaf.out < 0 ? Math.PI : 0));
    group.add(move, frame);
    // steel tray that carries the stone
    const tray = new Bag();
    tray.add(block(-w / 2 + 0.012, 0.012, 0.052, w / 2 - 0.012, h - 0.012, BACK, 0.004), tint(S.satin, 0.5));
    const trayMesh = deepMesh(tray, `shelterTray_${leaf.id}`);
    trayMesh.matrixAutoUpdate = false;
    trayMesh.matrix.copy(frame.matrix);
    move.add(trayMesh);
    // flange round the opening, wide enough that the pocket the leaf runs in never shows a gap
    // (narrow on the side where the next leaf is a light slot away)
    const near = (x: number): boolean => leaves.some((l) => l !== leaf && l.z === leaf.z && (Math.abs(l.x0 - x) < 0.3 || Math.abs(l.x1 - x) < 0.3));
    const [mw0, mw1] = [near(leaf.x0) ? 0.055 : 0.7, near(leaf.x1) ? 0.055 : 0.7], [mL, mR] = leaf.out < 0 ? [mw1, mw0] : [mw0, mw1], o = 0.03, m = 0.7;
    const fixed = new Bag(), floorY = kind === 'stair' ? SEAL.stair.yFoot : Q.y, sill = way ? floorY - leaf.y0 : 0.1;
    if (kind !== 'visor') {
      fixed.add(plate(rect(-w / 2 - mL, 0.004, w / 2 + mR, h + m), 0.02, 0, [rect(-w / 2 + o, sill, w / 2 - o, h - o)]), tint(S.satin, 0.22), T(0, 0, FLANGE));
      const J = 0.05; // jamb trim, one clean satin line
      for (const [x0, y0, x1, y1] of [[-w / 2 + o, sill, -w / 2 + o + J, h - o], [w / 2 - o - J, sill, w / 2 - o, h - o], [-w / 2 + o, h - o - J, w / 2 - o, h - o], [-w / 2 + o, sill - 0.02, w / 2 - o, sill + 0.012]] as const) fixed.add(block(x0, y0, FLANGE - 0.006, x1, y1, FLANGE + 0.12, 0.004), S.satin);
      const fm = deepMesh(fixed, `shelterFlange_${leaf.id}`);
      frame.add(fm);
    }
    let emblem: THREE.Mesh | null = null;
    if (kind !== 'visor') {
      const e = emblemGeometry(0.085);
      const c = new Float32Array(e.getAttribute('position').count * 3).fill(hallVersion === 'grand' ? 0.2 : 0.5); // cut deeper into the rough sandstone than into honed limestone
      e.setAttribute('color', new THREE.BufferAttribute(c, 3));
      emblem = new THREE.Mesh(e.applyMatrix4(T(xc, Q.y + 1.5, leaf.z - leaf.out * 0.0012, leaf.out > 0 ? Math.PI : 0)), engrave);
      emblem.name = `shelterEmblem_${leaf.id}`;
      emblem.userData.noShadow = true;
      move.add(emblem);
    }
    let rack: THREE.Mesh | null = null, tongue: THREE.Mesh | null = null, rig: Rig | null = null;
    if (kind === 'locker') {
      const X = w / 2 - 0.12;
      const W = (x: number, y: number, z: number): readonly [number, number, number] => { const p = new THREE.Vector3(x, y, z).applyMatrix4(frame.matrix); return [p.x, p.y, p.z]; };
      rig = createRig(`shelterLocker_${leaf.id}`, [{ a: W(-X, h - 0.16, 0.2), b: W(X, h - 0.16, 0.2), color: WARM, power: 2.4, reach: 5 }, { a: W(-X + 0.03, 0.4, 0.17), b: W(-X + 0.03, h - 0.4, 0.17), color: WARM, power: 0.75, reach: 4 }, { a: W(X - 0.03, 0.4, 0.17), b: W(X - 0.03, h - 0.4, 0.17), color: WARM, power: 0.75, reach: 4 }], { env, ambient: [0.34, 0.27, 0.2] });
      const r = new Bag();
      gearRack(r, X, h - 0.12, !/[13]/.test(leaf.id));
      rack = new THREE.Mesh(r.geometry(), rig.material);
      rack.name = `shelterRack_${leaf.id}`;
      rack.userData.noShadow = true;
      // the recess behind the rack
      const c = new Bag(), z1 = 1.42;
      const box = new THREE.BoxGeometry(w - 0.06, h - 0.04, z1 - FLANGE).translate(0, h / 2, (z1 + FLANGE) / 2);
      const nonFront = box.toNonIndexed(), pos = nonFront.getAttribute('position'), keep: number[] = [];
      for (let t = 0; t < pos.count; t += 3) if ([0, 1, 2].some((k) => pos.getZ(t + k) > FLANGE + 0.01)) for (let k = 0; k < 3; k++) keep.push(pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k));
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
      c.add(cg, tint(S.darkSteel, 0.7));
      const cm = new THREE.Mesh(c.geometry(), rig.material);
      cm.name = `shelterCarcass_${leaf.id}`;
      cm.userData.noShadow = true;
      frame.add(rack, cm);
    }
    if (way) {
      const len = Q.tongueTo - (CAVERN.transept.zMin - FLANGE) + 0.25, t = new Bag(), hw = Q.doorHalf - 0.1;
      t.add(block(-hw, -0.03, 0, hw, 0, len, 0.006), S.satin);
      for (let i = 0; i < 26; i++) t.add(block(-hw + 0.09, -0.002, 0.06 + i * ((len - 0.1) / 26), hw - 0.09, 0.0025, 0.075 + i * ((len - 0.1) / 26), 0.001), tint(S.satin, 0.45)); // anti-slip ribs
      for (const s of [-1, 1]) t.add(block(s * (hw - 0.03) - 0.03, -0.1, 0.03, s * (hw - 0.03) + 0.03, -0.02, len - 0.03, 0.006), tint(S.satin, 0.55));
      tongue = deepMesh(t, 'shelterTongue');
      frame.add(tongue);
      tongue.userData.len = len;
      tongue.position.y = floorY - leaf.y0;
    }
    return { leaf, kind, way, w, h, move, frame, emblem, rack, rig, tongue };
  });
  const firstLocker = parts.findIndex((p) => p.kind === 'locker');
  // everything behind the stone is drawn only while its leaf is off the wall, but compiled with the rest at boot
  for (const p of parts) p.frame.traverse((o) => { o.userData.warmupVisible = true; });

  return {
    group, deepMaterials: [engrave],
    update(door01, stair01, visor01, lockers01, amber01, camera) {
      parts.forEach((p, i) => {
        let t = p.kind === 'door' ? door01 : p.kind === 'stair' ? stair01 : p.kind === 'visor' ? visor01 : lockers01;
        if (p.kind === 'locker') { const k = (i - firstLocker) * 0.06; t = Math.min(1, Math.max(0, (t - k) / 0.8)); } // one after another
        const sink = smooth(0, 0.18, t) * SINK * p.leaf.out, run = smooth(0.18, 0.8, t);
        p.move.position.set(p.way ? run * p.leaf.out * (p.w + 0.02) : 0, p.way ? 0 : run * (p.h + 0.02), sink);
        p.frame.visible = t > 0;
        if (p.emblem) p.emblem.visible = Math.abs(camera.y - Q.y) < 9 && Math.hypot(camera.x - (p.leaf.x0 + p.leaf.x1) / 2, camera.z - p.leaf.z) < 26;
        if (p.rack) p.rack.position.z = 0.62 - 0.4 * smooth(0.62, 1, t);
        if (p.rig) { const k = smooth(0.3, 0.75, t), c = [1, 0.79 + 0.1 * amber01, 0.55 + 0.26 * amber01] as const; for (let l = 0; l < 3; l++) p.rig.set(l, k, c); p.rig.ambient(0.34 * k, 0.27 * k, 0.2 * k); }
        if (p.tongue) p.tongue.position.z = 0.24 - (p.tongue.userData.len - 0.22) * smooth(0.72, 0.97, t);
      });
    },
  };
}

// --- gear -------------------------------------------------------------------------------------------------------------------
/** One rolling rack, front at z = 0, contents behind. Two stocks: water, filters and lamps; medical kits, cots and blankets. */
function gearRack(b: Bag, X: number, H: number, water: boolean): void {
  const D = 0.62, put = (g: THREE.BufferGeometry, s: Surf, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): void => { b.add(g, s, T(x, y, z, ry, rx, rz)); };
  // frame: four posts, five shelves with a folded front lip, LED line under each
  const fit = (margin: number, pitch: number): number => Math.max(2, Math.floor((2 * X - 2 * margin) / pitch) + 1), along = (i: number, n: number, margin: number): number => -X + margin + (i * (2 * X - 2 * margin)) / (n - 1);
  for (const x of [-X, X]) for (const z of [0.03, D - 0.03]) put(block(x - 0.022, 0.05, z - 0.022, x + 0.022, H - 0.05, z + 0.022, 0.006), S.satin);
  const ys = water ? [0.14, 0.78, 1.42, 1.98, 2.48] : [0.14, 0.72, 1.3, 1.86, 2.4];
  for (const y of ys) {
    put(block(-X, y - 0.022, 0, X, y, D, 0.005), tint(S.satin, 0.8));
    put(block(-X, y - 0.02, -0.012, X, y + 0.035, 0.004, 0.005), S.satin);
    if (y > 0.5) put(block(-X + 0.08, y - 0.032, 0.05, X - 0.08, y - 0.021, 0.068, 0.002), { ...S.led, e: 1.5 });
  }
  put(block(-X, H - 0.07, 0, X, H - 0.05, D, 0.004), tint(S.satin, 0.8));
  const label = (x: number, y: number, w = 0.2): void => { put(block(x - w / 2, y - 0.012, -0.017, x + w / 2, y + 0.024, -0.011, 0.002), S.paper); };
  for (const y of ys) for (const x of [-X * 0.5, X * 0.5]) label(x, y);
  if (water) {
    // 20 litre water canisters, two shelves
    for (const y of [ys[0]!, ys[1]!]) for (let i = 0, n = fit(0.2, 0.3); i < n; i++) {
      const x = along(i, n, 0.2);
      put(turn([[0, 0], [0.118, 0], [0.133, 0.02], [0.133, 0.14], [0.126, 0.155], [0.133, 0.17], [0.133, 0.31], [0.126, 0.325], [0.133, 0.34], [0.133, 0.4], [0.11, 0.45], [0.045, 0.478], [0.042, 0.5]], 28), S.water, x, y, 0.19);
      put(turn([[0, 0], [0.05, 0], [0.05, 0.036], [0.044, 0.044], [0, 0.044]], 20), S.satin, x, y + 0.495, 0.19);
      put(turn([[0.1345, 0.19], [0.1352, 0.192], [0.1352, 0.288], [0.1345, 0.29]], 28), S.paper, x, y, 0.19);
      put(turn([[0, 0], [0.118, 0], [0.133, 0.02], [0.133, 0.4], [0.11, 0.45], [0.045, 0.478]], 18), tint(S.water, 0.7), x, y, 0.47);
    }
    // air filter cartridges on their side, pleats showing
    for (let i = 0, n = fit(0.19, 0.285); i < n; i++) {
      const x = along(i, n, 0.19), y = ys[2]! + 0.15;
      const star = Array.from({ length: 56 }, (_, k): readonly [number, number] => { const a = (k / 56) * Math.PI * 2, r = k % 2 ? 0.112 : 0.094; return [r * Math.cos(a), r * Math.sin(a)]; });
      put(plate(star, 0.4, 0, [circle(0, 0, 0.05, 20)]), S.linen, x, y, 0.09);
      for (const z of [0.066, 0.49]) put(plate(circle(0, 0, 0.13, 32), 0.03, 0.004, [circle(0, 0, 0.05, 20)]), S.darkSteel, x, y, z);
    }
    // hand lamps
    for (let i = 0, n = fit(0.18, 0.27); i < n; i++) {
      const x = along(i, n, 0.18), y = ys[3]!;
      put(turn([[0, 0], [0.066, 0], [0.07, 0.012], [0.07, 0.055], [0.05, 0.075]], 24), S.satin, x, y, 0.2);
      put(turn([[0.046, 0.075], [0.055, 0.11], [0.055, 0.18], [0.046, 0.215]], 24), { ...S.paper, e: 0.35 }, x, y, 0.2);
      put(turn([[0.05, 0.215], [0.066, 0.225], [0.05, 0.255], [0, 0.262]], 24), S.satin, x, y, 0.2);
      for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; put(rod([0.062 * Math.cos(a), 0.05, 0.062 * Math.sin(a)], [0.062 * Math.cos(a), 0.232, 0.062 * Math.sin(a)], 0.0035, 6), S.satin, x, y, 0.2); }
      put(new THREE.TorusGeometry(0.058, 0.0045, 6, 24, Math.PI), S.satin, x, y + 0.245, 0.2);
    }
    blankets(put, X, ys[4]!, fit(0.24, 0.41));
  } else {
    // rolled cots, strapped, ends to the front
    for (const [r, y] of [[0, ys[0]!], [1, ys[0]!]] as const) for (let i = 0, n = fit(0.18, 0.28); i < n - r; i++) {
      const step = (2 * X - 0.36) / (n - 1), x = -X + 0.18 + (r * step) / 2 + i * step, yy = y + 0.142 + r * 0.24;
      const spiral = Array.from({ length: 90 }, (_, k): readonly [number, number, number] => { const a = (k / 89) * Math.PI * 7, q = 0.02 + (0.108 * k) / 89; return [q * Math.cos(a), q * Math.sin(a), 0.045]; });
      put(new THREE.CylinderGeometry(0.132, 0.132, 0.52, 26).rotateX(Math.PI / 2), S.canvas, x, yy, 0.31);
      put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral.map((q) => new THREE.Vector3(...q))), 120, 0.0052, 5), tint(S.canvas, 1.5), x, yy, 0);
      for (const z of [0.14, 0.44]) put(new THREE.TorusGeometry(0.133, 0.008, 6, 28).scale(1, 1, 2.6), S.leather, x, yy, z);
    }
    // medical cases
    for (const y of [ys[1]!, ys[2]!]) for (let i = 0, n = fit(0.26, 0.5); i < n; i++) {
      const x = along(i, n, 0.26), h = y === ys[1] ? 0.36 : 0.3;
      put(block(-0.22, 0, 0.04, 0.22, h, 0.42, 0.03), S.enamelCream, x, y);
      put(block(-0.222, h * 0.62, 0.036, 0.222, h * 0.62 + 0.012, 0.424, 0.003), tint(S.satin, 0.6), x, y);
      for (const s of [-1, 1]) put(block(s * 0.14 - 0.022, h * 0.62 - 0.03, 0.028, s * 0.14 + 0.022, h * 0.62 + 0.04, 0.044, 0.004), S.satin, x, y);
      put(plate([[-0.022, -0.066], [0.022, -0.066], [0.022, -0.022], [0.066, -0.022], [0.066, 0.022], [0.022, 0.022], [0.022, 0.066], [-0.022, 0.066], [-0.022, 0.022], [-0.066, 0.022], [-0.066, -0.022], [-0.022, -0.022]], 0.006, 0.001), S.medRed, x, y + h * 0.31, 0.035);
      put(pipe([[-0.07, h - 0.005, 0.2], [-0.07, h + 0.045, 0.2], [0.07, h + 0.045, 0.2], [0.07, h - 0.005, 0.2]], 0.008, 0.03, 8), S.leather, x, y);
    }
    blankets(put, X, ys[3]!, fit(0.24, 0.41));
    // stacked mess tins and torches
    for (let i = 0, n = fit(0.15, 0.235); i < n; i++) { const x = along(i, n, 0.15); for (let k = 0; k < 3; k++) put(turn([[0, 0], [0.078, 0], [0.088, 0.012], [0.09, 0.062], [0.096, 0.066], [0.096, 0.07], [0, 0.07]], 24), S.satin, x, ys[4]! + k * 0.072, 0.17); }
  }
}

function blankets(put: (g: THREE.BufferGeometry, s: Surf, x?: number, y?: number, z?: number) => void, X: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = -X + 0.24 + i * ((2 * X - 0.48) / (n - 1));
    for (let k = 0; k < 3; k++) {
      // a folded blanket: three soft layers, the fold to the front
      const c = i % 3 === 1 ? S.linen : k === 1 ? tint(S.blanket, 1.25) : S.blanket, j = 0.006 * ((i * 5 + k * 3) % 3);
      for (let l = 0; l < 2; l++) put(new THREE.CapsuleGeometry(0.026, 0.34, 4, 10).rotateZ(Math.PI / 2).scale(0.88, 1, 1), c, x, y + 0.026 + k * 0.106 + l * 0.052, 0.07 + j);
      put(block(-0.178, 0.002, 0.07, 0.178, 0.1, 0.44, 0.024), c, x, y + k * 0.106, j);
    }
  }
}
