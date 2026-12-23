import * as THREE from 'three';
import { LatheGeometry, TorusGeometry } from 'three';
import { OCULUS, THRESHOLD, THRESHOLD_CENTREPIECES, VOID, VOID_DETAIL } from '../../../../layoutMetro';
import { sweep, v3, type Frame } from '../../../concourse/geo';
import { roundRect } from '../../machine';
import { Bag, BRASS, BRASS_SATIN, BRONZE, BRONZE_LIGHT, STEEL, Letters, still, surfaceMaterial, triangles, type Paint } from './kit';
import { CABLE_L, CYCLE, pegAngle, pegLean, planeAt, swingAt } from './pendulumModel';
import { rosePieces, ROSE_R } from './rose';

/**
 * The Foucault pendulum behind the centre bench: a cast-bronze bracket on the south pilaster under the dome, 22 m of steel cable past landing
 * L2, and a polished brass bob swinging over the compass rose, whose pegs it knocks over one by one. Draw calls: bracket + guard + brass inlay,
 * bob + cable, pegs, lettering.
 */
const P = THRESHOLD_CENTREPIECES.pendulum, Y0 = THRESHOLD.y, TAU = Math.PI * 2;
const PEG_LIE = (83 * Math.PI) / 180;

const lathe = (pts: ReadonlyArray<readonly [number, number]>, segs: number): THREE.BufferGeometry => new LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);
const move = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);

/** Bracket: wall plate in the pilaster's recessed field, a pierced web between two curved flanges, and the housing the cable hangs from. */
function bracket(bag: Bag): void {
  const wall = P.z - (OCULUS.cz - VOID.rWide + VOID_DETAIL.pilasters.project - 0.05); // reach from the pilaster's field to the cable
  const base = P.pivotY + 0.3;
  // drawn in the (reach, height) plane, reach from the wall
  const at = (q: number, y: number, x = 0): THREE.Vector3 => v3(P.x + x, base + y, P.z - wall + q);
  const top = new THREE.QuadraticBezierCurve(new THREE.Vector2(0.03, 0.34), new THREE.Vector2(0.9, 0.34), new THREE.Vector2(wall - 0.08, 0.1));
  const low = new THREE.CubicBezierCurve(new THREE.Vector2(0.03, -1.52), new THREE.Vector2(0.16, -0.62), new THREE.Vector2(0.7, -0.14), new THREE.Vector2(wall - 0.08, -0.1));
  const web = new THREE.Shape([...top.getPoints(20), ...low.getPoints(24).reverse()]);
  for (const [q, y, r] of [[0.33, -0.16, 0.24], [0.8, 0.045, 0.135], [1.16, 0.075, 0.085], [1.43, 0.06, 0.05]] as const) web.holes.push(new THREE.Path().absellipse(q, y, r, r, 0, TAU, true));
  const T = 0.055, plate = new THREE.ExtrudeGeometry(web, { depth: T, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 28 });
  // shape x -> +z, shape y -> +y, extrusion -> -x
  bag.add(plate, BRONZE, new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(0, 1, 0), v3(-1, 0, 0)).setPosition(P.x + T / 2, base, P.z - wall));
  const flange = (c: THREE.Curve<THREE.Vector2>, w: number, t: number): void => {
    const fr: Frame[] = c.getPoints(28).map((p, i) => {
      const d = c.getTangent(i / 28);
      return { o: at(p.x, p.y), a: v3(1, 0, 0), b: v3(0, d.x, -d.y) };
    });
    bag.add(sweep(roundRect(-w / 2, w / 2, -t / 2, t / 2, t * 0.4, 3), fr, { closed: true, caps: true }), BRONZE_LIGHT);
  };
  flange(top, 0.24, 0.045); flange(low, 0.2, 0.045);
  // rims round the piercings
  for (const [q, y, r] of [[0.33, -0.16, 0.24], [0.8, 0.045, 0.135], [1.16, 0.075, 0.085]] as const) bag.add(new TorusGeometry(r, 0.018, 8, 40), BRONZE_LIGHT, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(at(q, y)));
  // wall plate and its bolts
  const pl = new THREE.Shape(), hw = 0.3, y0 = -1.74, y1 = 0.4, r = 0.08;
  pl.moveTo(-hw + r, y0); pl.lineTo(hw - r, y0); pl.absarc(hw - r, y0 + r, r, -Math.PI / 2, 0, false); pl.lineTo(hw, y1 - r); pl.absarc(hw - r, y1 - r, r, 0, Math.PI / 2, false);
  pl.lineTo(-hw + r, y1); pl.absarc(-hw + r, y1 - r, r, Math.PI / 2, Math.PI, false); pl.lineTo(-hw, y0 + r); pl.absarc(-hw + r, y0 + r, r, Math.PI, 1.5 * Math.PI, false);
  bag.add(new THREE.ExtrudeGeometry(pl, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }), BRONZE, move(P.x, base, P.z - wall));
  const bolt = lathe([[0, 0.034], [0.012, 0.032], [0.022, 0.024], [0.026, 0.012], [0.034, 0.008], [0.036, 0]], 14); bolt.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) for (const y of [-1.6, -1.05, -0.5, 0.26]) bag.add(bolt, BRASS_SATIN, move(P.x + sx * 0.23, base + y, P.z - wall + 0.045));
  // housing: finial, gimbal collar, and the bronze ring that keeps the swing true
  bag.add(lathe([[0, -0.3], [0.03, -0.3], [0.038, -0.292], [0.085, -0.27], [0.1, -0.25], [0.1, -0.225], [0.12, -0.215], [0.125, -0.19], [0.125, -0.12], [0.112, -0.108], [0.106, -0.09], [0.106, 0.11], [0.118, 0.12], [0.128, 0.14], [0.128, 0.165], [0.112, 0.182], [0.07, 0.2], [0.045, 0.235], [0.04, 0.26], [0.058, 0.29], [0.055, 0.33], [0.03, 0.365], [0, 0.375]], 40), BRONZE_LIGHT, move(P.x, base, P.z));
  for (const y of [-0.155, 0.15]) bag.add(new TorusGeometry(0.128, 0.008, 8, 48), BRASS, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(P.x, base + y, P.z));
}

function guard(bag: Bag): void {
  const flat = (r: number, t: number, y: number, p: Paint): void => { bag.add(new TorusGeometry(r, t, 12, 128), { ...p, thin: t }, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(P.x, Y0 + y, P.z)); };
  flat(P.guardR, 0.02, P.guardH, BRASS); flat(P.guardR, 0.009, 0.5, BRASS_SATIN); flat(P.guardR, 0.009, 0.2, BRASS_SATIN);
  const post = lathe([[0.062, 0], [0.062, 0.012], [0.056, 0.018], [0.03, 0.026], [0.02, 0.045], [0.016, 0.06], [0.0115, 0.075], [0.0115, 0.485], [0.0155, 0.49], [0.0155, 0.51], [0.0115, 0.515], [0.0115, 0.81], [0.016, 0.82], [0.016, 0.835], [0.0115, 0.845], [0.0115, 0.86]], 18);
  for (let k = 0; k < 16; k++) { const a = ((k + 0.5) * TAU) / 16; bag.add(post, BRONZE_LIGHT, move(P.x + P.guardR * Math.cos(a), Y0, P.z + P.guardR * Math.sin(a))); }
}

function inlay(bag: Bag): void {
  for (const p of rosePieces().brass) {
    const s = new THREE.Shape(p.outer.map(([x, z]) => new THREE.Vector2(x, -z)));
    s.holes = p.holes.map((h) => new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = new THREE.ShapeGeometry(s, 1); g.rotateX(-Math.PI / 2);
    bag.add(g, { ...BRASS_SATIN, r: 0.26 }, move(0, Y0, 0));
  }
  // a brass socket under every peg
  const cup = lathe([[0.017, 0], [0.017, 0.007], [0.012, 0.011], [0.004, 0.012]], 12);
  for (let k = 0; k < P.pegs; k++) { const a = pegAngle(k); bag.add(cup, BRASS_SATIN, move(P.x + P.pegR * Math.cos(a), Y0, P.z + P.pegR * Math.sin(a))); }
}

/** Degrees and the four winds in the marble ring, clockwise from north (+z) as seen from above; read from outside the rail. */
function lettering(): THREE.Mesh {
  const L = new Letters(1024), up = (a: number): THREE.Vector3 => v3(-Math.cos(a), 0, -Math.sin(a));
  const y = Y0 + 0.0015, rm = (ROSE_R.r3 + ROSE_R.r4) / 2;
  for (let d = 0; d < 360; d += 3) {
    const a = Math.PI / 2 + (d * Math.PI) / 180, u = up(a), r = v3(-u.z, 0, u.x), at = (q: number): THREE.Vector3 => v3(P.x + q * Math.cos(a), y, P.z + q * Math.sin(a));
    const major = d % 15 === 0, len = major ? 0.05 : 0.028;
    L.bar(at(ROSE_R.r4 - len / 2), r, u, major ? 0.007 : 0.004, len);
    if (d % 90 === 0) L.word('NESW'[d / 90]!, { at: at(rm - 0.02), right: r, up: u, capH: 0.115, px: 110 });
    else if (major) L.word(String(d), { at: at(rm - 0.02), right: r, up: u, capH: 0.046, px: 52, track: 0.08 });
  }
  return L.mesh('pendulumLettering', { color: 0x6b4a1c, metalness: 0.55, roughness: 0.35 });
}

/** Bob, clamp, stylus and cable about the pivot at the origin, hanging straight down. */
function bobGeometry(): THREE.BufferGeometry {
  const bag = new Bag(), R = P.bobR, y = -CABLE_L, tip = Y0 + P.tipClear - P.pivotY;
  const cap = 0.2; // the sphere stops here: collar above, stylus seat below
  const arc = (a0: number, a1: number, n: number): Array<[number, number]> => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [R * Math.cos(a), R * Math.sin(a)]; });
  const g = 0.03; // engraved band round the equator
  bag.add(lathe([...arc(-Math.PI / 2 + cap, -g, 40), [R - 0.004, R * Math.sin(-g) + 0.002], [R - 0.004, R * Math.sin(g) - 0.002], ...arc(g, Math.PI / 2 - cap, 40)], 112), { ...BRASS, r: 0.075 }, move(0, y, 0));
  bag.add(lathe([[0.07, R - 0.012], [0.07, R + 0.006], [0.062, R + 0.014], [0.04, R + 0.02], [0.034, R + 0.04], [0.034, R + 0.085], [0.04, R + 0.09], [0.04, R + 0.104], [0.026, R + 0.115], [0.014, R + 0.15], [0.0105, R + 0.2], [0.0065, R + 0.205]], 32), BRASS_SATIN, move(0, y, 0));
  bag.add(lathe([[0.0005, tip - y], [0.004, tip - y + 0.02], [0.013, tip - y + 0.09], [0.016, tip - y + 0.115], [0.024, tip - y + 0.12], [0.026, -R - 0.012], [0.05, -R - 0.004], [0.062, -R + 0.012]], 24), STEEL, move(0, y, 0));
  const c = new THREE.CylinderGeometry(0.0055, 0.0055, CABLE_L - R - 0.2, 8, 1, true);
  bag.add(c, { ...STEEL, thin: 0.0055, r: 0.38 }, move(0, -(CABLE_L - R - 0.2) / 2, 0));
  return bag.build();
}

export interface Pendulum {
  group: THREE.Group;
  /** Advances with simulation time. */
  update(dt: number): void;
  /** Jumps to a moment of the half turn (0..1) for staging. */
  stage(turn: number): void;
  snapshot(): { t: number; plane: number; x: number; fallen: number };
  stats: { calls: number; triangles: number };
}

export function buildPendulum(material: THREE.Material): Pendulum {
  const group = new THREE.Group();
  group.name = 'thresholdPendulum';
  const bag = new Bag();
  bracket(bag);
  const bracketMesh = still(new THREE.Mesh(bag.build(), material), 'pendulumBracket');
  guard(bag); inlay(bag);
  const floorMesh = still(new THREE.Mesh(bag.build(), material), 'pendulumFloor');
  const bob = still(new THREE.Mesh(bobGeometry(), material), 'pendulumBob');
  bob.position.set(P.x, P.pivotY, P.z);
  const pegBag = new Bag();
  pegBag.add(lathe([[0, 0], [0.006, 0.001], [0.0115, 0.006], [0.0125, 0.014], [0.0105, 0.022], [0.0085, 0.04], [0.0055, P.pegH - 0.036], [0.0052, P.pegH - 0.024], [0.0085, P.pegH - 0.022], [0.0085, P.pegH - 0.019], [0.0055, P.pegH - 0.017], [0.0095, P.pegH - 0.011], [0.0105, P.pegH - 0.006], [0.0075, P.pegH], [0, P.pegH + 0.003]], 12), BRASS);
  const pegs = still(new THREE.InstancedMesh(pegBag.build(), surfaceMaterial('centrePegs'), P.pegs), 'pendulumPegs');
  pegs.position.set(P.x, Y0 + 0.008, P.z);
  group.add(bracketMesh, floorMesh, bob, pegs, lettering());

  let t = 0;
  const lean = new Float32Array(P.pegs).fill(-1), m = new THREE.Matrix4(), rz = new THREE.Matrix4();
  const axis = new THREE.Vector3();
  const pose = (): void => {
    const x = swingAt(t), th = planeAt(t);
    // tilt toward the displacement: turn about the horizontal axis square to the swing
    bob.quaternion.setFromAxisAngle(axis.set(-Math.sin(th), 0, Math.cos(th)), Math.asin(x / CABLE_L));
    let changed = false;
    for (let k = 0; k < P.pegs; k++) {
      const l = pegLean(k, t);
      if (l === lean[k]) continue;
      lean[k] = l; changed = true;
      const a = pegAngle(k);
      m.makeRotationY(-a).setPosition(P.pegR * Math.cos(a), 0, P.pegR * Math.sin(a)).multiply(rz.makeRotationZ(-l * PEG_LIE));
      pegs.setMatrixAt(k, m);
    }
    if (changed) pegs.instanceMatrix.needsUpdate = true;
  };
  const stage = (turn: number): void => { t = turn * CYCLE + 1.9; pose(); };
  stage(0.36);
  pegs.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), P.guardR);
  return {
    group, stage,
    update(dt) { t += dt; pose(); },
    snapshot: () => ({ t, plane: planeAt(t), x: swingAt(t), fallen: lean.filter((l) => l >= 0.99).length }),
    stats: { calls: 5, triangles: triangles(bracketMesh.geometry) + triangles(floorMesh.geometry) + triangles(bob.geometry) + P.pegs * triangles(pegs.geometry) },
  };
}
