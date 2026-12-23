import * as THREE from 'three';
import { COLONNADE } from '../../layout';
import type { MaterialLibrary } from '../../core/types';
import { GeoBag, at, boxMM, gridLathe, latheMeters, smoothstep, sweep, v3, type Frame, type P2 } from './geo';
import { PILASTER_Z, SIDE_WALLS, uOfZ } from './frames';
import { CORNICE_PROFILE, type Bags } from './shell';
import { acanthus, festoon, flat, onDrum, rosette, volute } from './ornament';
import { CARVED_TILE } from '../../materials/hallKit';
import { NO_HALL_CAPTURE } from '../../lighting/hallEnv';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const TILE = 6.4; // marble tile up the shaft (m): one turn of the shaft is one tile, so the veins never repeat side by side
const R_BOTTOM = 1.0;
const SHAFT_Y0 = 1.2;
const SHAFT_Y1 = 17.0;
const CAP_Y0 = 17.0;

const TAU = Math.PI * 2;

function shaftRadius(y: number): number {
  const t = (y - SHAFT_Y0) / (SHAFT_Y1 - SHAFT_Y0);
  return R_BOTTOM * (1 - 0.145 * t) + 0.018 * Math.sin(Math.PI * t);
}

function fluteShaft(): THREE.BufferGeometry {
  const flutes = 24;
  const ts = [0, 0.1, 0.24, 0.5, 0.76, 0.9];
  const nPhi = flutes * ts.length;
  const ys: number[] = [SHAFT_Y0, 1.45, 1.8, 2.2, 7, 12, 16.2, 16.5, 16.8, SHAFT_Y1];
  const phis: number[] = [];
  for (let i = 0; i < nPhi; i++) phis.push(((Math.floor(i / ts.length) + at(ts, i % ts.length)) / flutes) * TAU);
  const shape = (t: number): number => {
    const a = 0.1;
    if (t < a || t > 1 - a) return 0;
    const x = (t - 0.5) / (0.5 - a);
    return Math.sqrt(Math.max(0, 1 - x * x)) * 0.88 + 0.12 * (1 - x * x);
  };
  return gridLathe(nPhi, ys, (phi, y) => {
    const t = (phi / (TAU / flutes)) % 1;
    const depthMax = 0.1 * (shaftRadius(y) / R_BOTTOM);
    const env = smoothstep(SHAFT_Y0 + 0.05, SHAFT_Y0 + 0.9, y) * (1 - smoothstep(SHAFT_Y1 - 0.75, SHAFT_Y1 - 0.05, y));
    return shaftRadius(y) - depthMax * env * shape(t);
  }, 1, TILE, phis);
}

function baseLathe(): THREE.BufferGeometry {
  const pts: P2[] = [];
  const arc = (cr: number, cy: number, r: number, t0: number, t1: number, n: number): void => {
    for (let i = 0; i <= n; i++) {
      const t = THREE.MathUtils.degToRad(t0 + ((t1 - t0) * i) / n);
      pts.push([cr + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  };
  pts.push([1.15, 0.35]);
  arc(1.15, 0.5, 0.15, -90, 90, 6); // lower torus
  pts.push([1.1, 0.67], [1.04, 0.69], [1.0, 0.74], [1.0, 0.78], [1.04, 0.83], [1.1, 0.85]); // scotia
  arc(1.08, 0.95, 0.1, -90, 90, 5); // upper torus
  pts.push([1.0, 1.06], [1.0, 1.2]);
  return latheMeters(pts, 44, TILE, 1);
}

const BELL_H = 2.25;
const BELL_Y0 = CAP_Y0 + 0.2;
const ABACUS_Y = BELL_Y0 + BELL_H;
const R_NECK = shaftRadius(SHAFT_Y1);
/** Bell of the capital: straight, then flaring under the abacus. */
const bellR = (h: number): number => R_NECK + 0.03 + 0.42 * Math.pow(Math.min(1, Math.max(0, h) / BELL_H), 2.4);

/** Everything gilded on one column: neck bead, two rows of acanthus, corner volutes, fleurons and the base fillet. */
function capitalGilt(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const bead: P2[] = [[R_NECK, CAP_Y0], [R_NECK + 0.07, CAP_Y0 + 0.03], [R_NECK + 0.1, CAP_Y0 + 0.1], [R_NECK + 0.07, CAP_Y0 + 0.17], [R_NECK, CAP_Y0 + 0.2]];
  g.push(latheMeters(bead, 32, TILE, 3));
  g.push(latheMeters([[1.01, 1.07], [1.045, 1.1], [1.045, 1.15], [1.01, 1.18]], 40, TILE, 3));
  const N = 8;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    g.push(acanthus(0.9, 1.12, onDrum(a, BELL_Y0, bellR), 0.2, 8, 14));
    g.push(acanthus(0.86, 1.72, onDrum(a + TAU / N / 2, BELL_Y0, bellR), 0.15, 8, 14));
  }
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const d = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-d.z, 0, d.x);
    // paired scrolls under each abacus corner, rising from between the leaves
    for (const sg of [-1, 1]) {
      const c = d.clone().multiplyScalar(1.44).addScaledVector(side, sg * 0.07).setY(ABACUS_Y - 0.36);
      g.push(volute(c, d.clone().addScaledVector(side, sg * 0.12).normalize(), 0.31, 0.07, 1.5, 0.75, 26, 5));
    }
    const stalk = new THREE.CatmullRomCurve3([d.clone().multiplyScalar(1.0).setY(BELL_Y0 + 1.15), d.clone().multiplyScalar(1.08).setY(BELL_Y0 + 1.6), d.clone().multiplyScalar(1.22).setY(ABACUS_Y - 0.14)]);
    g.push(new THREE.TubeGeometry(stalk, 6, 0.085, 6, false));
    // fleuron on each concave face of the abacus
    const f = (k * Math.PI) / 2;
    g.push(rosette(0.25, 0.2, 16).rotateY(Math.PI / 2 - f).translate(Math.cos(f) * 1.17, ABACUS_Y + 0.02, Math.sin(f) * 1.17));
  }
  return mergeParts(g);
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map((g) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const n of Object.keys(x.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') x.deleteAttribute(n);
    return x;
  });
  const m = mergeGeometries(norm, false);
  if (!m) throw new Error('colonnade gilding merge failed');
  return m;
}

function capitalGeo(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const bell: P2[] = [];
  for (let i = 0; i <= 8; i++) bell.push([bellR((i / 8) * BELL_H), BELL_Y0 + (i / 8) * BELL_H]);
  out.push(latheMeters(bell, 32, TILE, 1));
  const absTop = ABACUS_Y;
  // abacus: truncated square with concave sides
  const A = 1.42;
  const c = 0.9;
  const sh = new THREE.Shape();
  sh.moveTo(-A + c, -A);
  sh.lineTo(A - c, -A);
  sh.quadraticCurveTo(A - 0.55, -A + 0.55, A, -A + c);
  sh.lineTo(A, A - c);
  sh.quadraticCurveTo(A - 0.55, A - 0.55, A - c, A);
  sh.lineTo(-A + c, A);
  sh.quadraticCurveTo(-A + 0.55, A - 0.55, -A, A - c);
  sh.lineTo(-A, -A + c);
  sh.quadraticCurveTo(-A + 0.55, -A + 0.55, -A + c, -A);
  const ab = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 10 });
  ab.rotateX(-Math.PI / 2);
  ab.translate(0, absTop - 0.02, 0);
  out.push(ab);
  const slab = boxMM(-1.2, absTop + 0.3, -1.2, 1.2, 20, 1.2);
  out.push(slab);
  return out;
}

/** Single merged column geometry, origin at the centre of the base on the floor. */
function columnGeometry(lib: MaterialLibrary): THREE.BufferGeometry {
  const norm: THREE.BufferGeometry[] = [];
  const push = (g: THREE.BufferGeometry, analytic: boolean): void => {
    let x = g.index ? g.toNonIndexed() : g.clone();
    for (const n of Object.keys(x.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') x.deleteAttribute(n);
    if (!x.getAttribute('normal')) x.computeVertexNormals();
    if (!analytic) x = lib.applyWorldUVs(x, TILE);
    norm.push(x);
  };
  push(boxMM(-1.4, 0, -1.4, 1.4, 0.35, 1.4), false);
  push(baseLathe(), true);
  push(fluteShaft(), true);
  const caps = capitalGeo();
  caps.forEach((g, i) => push(g, i < 1)); // the bell is analytic
  const merged = mergeGeometries(norm, false);
  if (!merged) throw new Error('column merge failed');
  return merged;
}

// ---------------------------------------------------------------------------------------------
// Pilaster (authored in the wall-local frame: u along wall, v up, w into the hall)
// ---------------------------------------------------------------------------------------------
function pilasterGeometry(lib: MaterialLibrary): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const W = 1.5;
  const D = 0.42;
  // shaft with three shallow flutes: cross-section in (u, w), extruded along v
  // shape y = -w so that rotateX(-90deg) maps (extrude z -> +y, shape y -> +z(w))
  const sh = new THREE.Shape();
  sh.moveTo(-W / 2, 0);
  sh.lineTo(W / 2, 0);
  sh.lineTo(W / 2, -D);
  const flutes = 3;
  const fw = (W - 0.3) / flutes;
  let x = W / 2 - 0.15;
  sh.lineTo(x, -D);
  for (let i = 0; i < flutes; i++) {
    sh.quadraticCurveTo(x - fw / 2, -(D - 0.14), x - fw, -D);
    x -= fw;
  }
  sh.lineTo(-W / 2, -D);
  sh.closePath();
  const shaft = new THREE.ExtrudeGeometry(sh, { depth: 15.8, bevelEnabled: false, curveSegments: 6 });
  shaft.rotateX(-Math.PI / 2);
  shaft.translate(0, 1.2, 0);
  parts.push(shaft);
  // base
  parts.push(boxMM(-W / 2 - 0.25, 0.0, 0, W / 2 + 0.25, 0.4, D + 0.3));
  parts.push(boxMM(-W / 2 - 0.12, 0.4, 0, W / 2 + 0.12, 0.62, D + 0.18));
  parts.push(boxMM(-W / 2 - 0.05, 0.62, 0, W / 2 + 0.05, 0.9, D + 0.08));
  parts.push(boxMM(-W / 2 - 0.02, 0.9, 0, W / 2 + 0.02, 1.2, D + 0.03));
  // capital: plain bell (the gilt leaves are pilasterGilt) + abacus
  parts.push(boxMM(-W / 2, 17.2, 0, W / 2, 19.38, D + 0.02));
  parts.push(boxMM(-1.02, 19.38, 0, 1.02, 19.7, D + 0.42));
  parts.push(boxMM(-0.98, 19.7, 0, 0.98, 20.0, D + 0.3));
  // neck ring
  parts.push(boxMM(-W / 2 - 0.02, 17.0, 0, W / 2 + 0.02, 17.2, D + 0.04));
  const norm = parts.map((g) => {
    const x = g.index ? g.toNonIndexed() : g.clone();
    for (const n of Object.keys(x.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') x.deleteAttribute(n);
    if (!x.getAttribute('normal')) x.computeVertexNormals();
    return lib.applyWorldUVs(x, CARVED_TILE);
  });
  const merged = mergeGeometries(norm, false);
  if (!merged) throw new Error('pilaster merge failed');
  return merged;
}

/** Gilt leaves and scrolls of one pilaster capital (wall-local frame). */
function pilasterGilt(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const w = 0.44;
  for (let i = 0; i < 4; i++) g.push(acanthus(0.42, 0.98, flat(-0.57 + i * 0.38, 17.22, w), 0.16, 4, 8));
  for (let i = 0; i < 3; i++) g.push(acanthus(0.46, 1.5, flat(-0.38 + i * 0.38, 17.22, w - 0.01), 0.13, 4, 8));
  for (const sg of [-1, 1]) g.push(volute(v3(sg * 0.74, 19.02, w + 0.12), v3(sg, 0, 0), 0.27, 0.06, 1.5, 0.75, 24, 5));
  g.push(rosette(0.2, 0.16, 16).translate(0, 19.52, w + 0.4));
  return mergeParts(g);
}

/** Swags along the nave face of the colonnade frieze: four per bay between gilt rosettes. */
function friezeSwags(gilt: GeoBag): void {
  const span = 3;
  for (const x of COLONNADE.xs) {
    const face = x - Math.sign(x) * 0.9;
    // local +z -> toward the nave, local x -> along z
    const base = new THREE.Matrix4().makeRotationY((-Math.sign(x) * Math.PI) / 2);
    for (let z = 18.5 + 1.5; z <= 80.01; z += span) {
      const at0 = new THREE.Matrix4().makeTranslation(face, 22.42, z).multiply(base);
      gilt.add(rosette(0.24, 0.16, 16), at0, 'keep');
      if (z + span > 80.01) continue;
      const m = new THREE.Matrix4().makeTranslation(face, 22.36, z + span / 2).multiply(base);
      for (const b of festoon(span - 0.24, 0.44, 0.17, 13)) gilt.add(b, m, 'keep');
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Entablature
// ---------------------------------------------------------------------------------------------
function entablatureProfile(): P2[] {
  const S: P2[] = [
    [0, 20], [0.82, 20], [0.82, 20.55], [0.88, 20.55], [0.88, 21.05], [0.94, 21.05], [0.94, 21.45], [1.0, 21.5], [1.0, 21.58],
    [0.9, 21.62], [0.9, 22.6],
  ];
  const A0 = 0.9;
  const corn = CORNICE_PROFILE.slice(1).map(([a, b]): P2 => [A0 + a, b]);
  const right: P2[] = [...S, ...corn, [0, 24]];
  // mirror: left side reversed, skipping the two centre points
  const left: P2[] = right.slice(1, -1).map(([a, b]): P2 => [-a, b]).reverse();
  return [...right, ...left];
}

export interface ColonnadeResult {
  columns: THREE.InstancedMesh;
  capitals: THREE.InstancedMesh;
}

export function buildColonnade(bags: Bags, lib: MaterialLibrary, colMat: THREE.Material, giltMat: THREE.Material): ColonnadeResult {
  // --- columns -------------------------------------------------------------------------------
  const cg = columnGeometry(lib);
  const n = COLONNADE.xs.length * COLONNADE.zs.length;
  const columns = new THREE.InstancedMesh(cg, colMat, n);
  const capitals = new THREE.InstancedMesh(capitalGilt(), giltMat, n);
  const m = new THREE.Matrix4();
  let i = 0;
  for (const x of COLONNADE.xs) {
    for (const z of COLONNADE.zs) {
      // quarter turns: the veining differs, the square abacus stays true to the entablature
      m.makeRotationY((i * TAU) / 4).setPosition(x, 0, z);
      capitals.setMatrixAt(i, m);
      columns.setMatrixAt(i++, m);
    }
  }
  columns.instanceMatrix.needsUpdate = true;
  columns.castShadow = columns.receiveShadow = capitals.castShadow = capitals.receiveShadow = true;
  columns.userData[NO_HALL_CAPTURE] = capitals.userData[NO_HALL_CAPTURE] = true;

  // --- pilasters ------------------------------------------------------------------------------
  const pg = pilasterGeometry(lib);
  const pilGilt = pilasterGilt();
  for (const wall of SIDE_WALLS) for (const z of PILASTER_Z) {
    m.copy(wall.m).multiply(new THREE.Matrix4().makeTranslation(uOfZ(wall, z), 0, 0));
    bags.carved.add(pg, m, 'keep');
    bags.gilt.add(pilGilt, m, 'keep');
  }
  friezeSwags(bags.gilt);

  // --- entablature over the colonnades + ties back to the walls --------------------------------
  const prof = entablatureProfile();
  const zA = 18.5;
  const zB = 81.5;
  const mkLine = (p0: THREE.Vector3, p1: THREE.Vector3, a: THREE.Vector3): Frame[] => [
    { o: p0, a: a.clone(), b: v3(0, 1, 0) },
    { o: p1, a: a.clone(), b: v3(0, 1, 0) },
  ];
  for (const x of COLONNADE.xs) {
    bags.carved.add(sweep(prof, mkLine(v3(x, 0, zA), v3(x, 0, zB), v3(1, 0, 0)), { closed: true, caps: true }));
    for (const sg of [-1, 1]) {
      bags.gilt.add(boxMM(Math.min(x + sg * 1.0, x + sg * 1.03), 21.49, zA, Math.max(x + sg * 1.0, x + sg * 1.03), 21.56, zB), undefined, 'keep');
      bags.gilt.add(boxMM(Math.min(x + sg * 1.67, x + sg * 1.695), 23.47, zA, Math.max(x + sg * 1.67, x + sg * 1.695), 23.55, zB), undefined, 'keep');
    }
    // dentils on both faces
    for (const sg of [-1, 1]) {
      const a0 = 0.9 + 0.12;
      const a1 = 0.9 + 0.3;
      const cnt = Math.floor((zB - zA) / 0.3);
      for (let d = 0; d < cnt; d++) {
        const z = zA + (d + 0.5) * 0.3;
        const xa = x + sg * a0;
        const xb = x + sg * a1;
        bags.carved.add(boxMM(Math.min(xa, xb), 23.04, z - 0.075, Math.max(xa, xb), 23.28, z + 0.075));
      }
    }
    // ties
    const sgn = x < 0 ? -1 : 1;
    const wallX = sgn * 30.3;
    const tieProf = prof.map(([a, b]): P2 => [a, b === 20 ? 20.02 : b === 24 ? 23.98 : b]);
    for (const z of COLONNADE.zs) {
      bags.carved.add(sweep(tieProf, mkLine(v3(x, 0, z), v3(wallX, 0, z), v3(0, 0, 1)), { closed: true, caps: false }));
      // dentils along the tie (both flanks)
      for (const sg of [-1, 1]) {
        const a0 = 0.9 + 0.12;
        const a1 = 0.9 + 0.3;
        const x0 = Math.min(x + sgn * 1.55, wallX);
        const x1 = Math.max(x + sgn * 1.55, wallX);
        const cnt = Math.floor((x1 - x0) / 0.3);
        for (let d = 0; d < cnt; d++) {
          const xx = x0 + (d + 0.5) * 0.3;
          bags.carved.add(boxMM(xx - 0.075, 23.04, Math.min(z + sg * a0, z + sg * a1), xx + 0.075, 23.28, Math.max(z + sg * a0, z + sg * a1)));
        }
      }
    }
  }
  return { columns, capitals };
}

export type { GeoBag };
