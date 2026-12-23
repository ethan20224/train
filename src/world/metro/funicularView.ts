import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import {
  FUNICULAR as F, FUNICULAR_DRUM as D, FUNICULAR_RAIL_LEN, FUNICULAR_TRACK as T, FUNICULAR_TRESTLES, SKY, THRESHOLD, VESPER,
  funicularCrownAt, funicularRail,
} from '../../layoutMetro';
import { funicular } from '../../metro/funicular';
import { sweep, v3, type Frame, type P2 } from '../concourse/geo';
import {
  BRIGHT, DARK_STONE, DECK, IRON, LAMP, LAMP_SOFT, PAINT, RUBBER, STEEL, bar, bothZoneGlass, circleSec, glassPart, lit, machineMaterial, member,
  part, rod, roundRect, spokedWheel, tube, tunnelCeilY, turned, type AddPart, type Finish,
} from './machine';
import type { MetroMaterials } from './materials';
import { InstanceCuller } from './instanceCull';
import { bare, filleted, plate, rbox } from './megaLift';

/**
 * The funicular (spec 7.3, Stoosbahn principle). A glazed barrel cabin keeps its floor level while the carriage under it follows the curved
 * track, so the barrel visibly rolls in its cradle at both ends of the ride.
 *  - Void group (5 calls): drum and carriage metal in one mesh (the carriage's vertices are turned by the track angle in the shader, the
 *    drum's never are), drum glass, turning wheels and rollers, the track above the sky plane with the top station's screens and tunnel,
 *    its glass. The station's vault, glowing walls and floor belong to threshold/architecture.ts.
 *  - Deep group (2 calls): track, trestles, pit and bottom station; its glass.
 * Moving door leaves are vertex ranges of the station and drum meshes, slid along x on the CPU while the doors move.
 */

const FZ = F.z;
const rad = (d: number): number => (d * Math.PI) / 180;
const Z = v3(0, 0, 1);
const OAK: Finish = { rgb: [0.36, 0.23, 0.12], metal: 0, rough: 0.5 };
const CONCRETE: Finish = { rgb: [0.27, 0.25, 0.22], metal: 0, rough: 0.7 };

// ---------------------------------------------------------------------------------------------
// track
// ---------------------------------------------------------------------------------------------
const S0 = -T.topOverrun, S1 = FUNICULAR_RAIL_LEN + T.bottomOverrun;
/** Ropes: half spacing across z, height of their centre against the railhead, radius. The -z strand is clamped to the carriage. */
export const FUN_ROPE = { half: 0.45, b: -0.05, r: 0.017, rollerR: 0.11, bullTop: -0.95, bullBottom: FUNICULAR_RAIL_LEN + 1.0 } as const;
/** Carriage details in its own frame (origin on the drum axis, X downhill along the track, Y square to it). */
export const CARRIAGE = { wheelR: 0.2, cradleAngle: rad(38), cradleR: 0.115, armAngle: rad(52), armR0: 1.98, armR1: 2.42, armZ: [1.25, 1.3] as const, bellyY: -2.47 } as const;

/** Track-local (along, square to the track, across) to world at rail distance s. */
const trackM = (s: number): THREE.Matrix4 => {
  const p = funicularRail(s), c = Math.cos(p.th), n = Math.sin(p.th);
  return new THREE.Matrix4().makeBasis(v3(c, -n, 0), v3(n, c, 0), Z).setPosition(p.x, p.y, FZ);
};
const trackPt = (s: number, b: number, z: number): THREE.Vector3 => v3(0, b, z).applyMatrix4(trackM(s));
/** Sweep frames along the track: a = across, b = square to the track; straight runs need only their ends. */
function trackFrames(s0: number, s1: number, z = 0, b = 0): Frame[] {
  const n = Math.max(1, Math.ceil((s1 - s0) / 0.3)), out: Frame[] = [];
  const th = (i: number): number => funicularRail(s0 + ((s1 - s0) * i) / n).th;
  for (let i = 0; i <= n; i++) {
    if (i > 0 && i < n && Math.abs(th(i - 1) - th(i)) < 1e-9 && Math.abs(th(i + 1) - th(i)) < 1e-9) continue;
    const s = s0 + ((s1 - s0) * i) / n, p = funicularRail(s);
    out.push({ o: trackPt(s, b, z), a: Z.clone(), b: v3(Math.sin(p.th), Math.cos(p.th), 0) });
  }
  return out;
}
const along = (sec: readonly P2[], s0: number, s1: number, z: number, b: number, caps = false): THREE.BufferGeometry => bare(sweep(sec, trackFrames(s0, s1, z, b), { closed: true, caps }));
/** Rail distance where the railhead crosses the sky plane: the track is split there between the void and the cavern. */
export const FUN_SKY_SPLIT = (() => { let lo = 0, hi = 20; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (funicularRail(m).y > SKY.y) lo = m; else hi = m; } return lo; })();
const inSag = (s: number): boolean => s > FUNICULAR_RAIL_LEN - T.stub - T.rBottom * (F.slopeRad - T.thetaStop) - 1.5;

const RAIL_SEC = filleted([[-0.065, -0.165, 0.003], [0.065, -0.165, 0.003], [0.065, -0.152, 0.003], [0.009, -0.138, 0.012], [0.009, -0.05, 0.012], [0.036, -0.038, 0.004], [0.036, 0, 0.012], [-0.036, 0, 0.012], [-0.036, -0.038, 0.004], [-0.009, -0.05, 0.012], [-0.009, -0.138, 0.012], [-0.065, -0.152, 0.003]], 2);
const G0 = -0.172, G1 = -T.depth;
const GIRDER_SEC = filleted([[-0.12, G1, 0.004], [0.12, G1, 0.004], [0.12, G1 + 0.024, 0.004], [0.009, G1 + 0.026, 0.02], [0.009, G0 - 0.026, 0.02], [0.13, G0 - 0.024, 0.004], [0.13, G0, 0.004], [-0.13, G0, 0.004], [-0.13, G0 - 0.024, 0.004], [-0.009, G0 - 0.026, 0.02], [-0.009, G1 + 0.026, 0.02], [-0.12, G1 + 0.024, 0.004]], 2);

interface Rotor { s: number; b: number; z: number; r: number; w: number; dir: 1 | -1 }
/** Rope rollers: under the ropes, except in the sag where they hold them down. */
export const ropeRollers = (): Rotor[] => {
  const out: Rotor[] = [];
  for (let s = 1.9; s < FUN_ROPE.bullBottom - 1.2; s += 2.9) {
    const above = inSag(s), b = FUN_ROPE.b + (above ? 1 : -1) * (FUN_ROPE.r + FUN_ROPE.rollerR * 0.955);
    for (const side of [-1, 1] as const) out.push({ s, b, z: side * FUN_ROPE.half, r: FUN_ROPE.rollerR, w: 0.075, dir: ((above ? 1 : -1) * (side < 0 ? 1 : -1)) as 1 | -1 });
  }
  return out;
};

function buildTrack(s0: number, s1: number, add: AddPart): void {
  const gz = T.gaugeHalf;
  for (const k of [-1, 1] as const) {
    add(along(RAIL_SEC, s0, s1, k * gz, 0), BRIGHT);
    add(along(GIRDER_SEC, s0, s1, k * gz, 0), lit(PAINT, 0.05));
    // a warm line under the outer edge of each girder, all the way down
    add(along(roundRect(-0.009, 0.009, -0.007, 0.007, 0.003), s0, s1, k * (gz + 0.112), G0 - 0.032), LAMP);
    // the rope loop
    add(along(circleSec(FUN_ROPE.r, 7), Math.max(s0, FUN_ROPE.bullTop), Math.min(s1, FUN_ROPE.bullBottom), k * FUN_ROPE.half, FUN_ROPE.b), IRON);
  }
  const chair = bar(v3(0, -0.166, -0.1), v3(0, -0.166, 0.1), roundRect(-0.085, 0.085, -0.01, 0.01, 0.004, 1)), clip = turned([[0.026, -0.158], [0.024, -0.14], [0, -0.13]], v3(), v3(0, 1, 0), 6);
  const step = (pitch: number, fn: (s: number, i: number) => void): void => { for (let i = Math.ceil((S0 + 0.2) / pitch); i * pitch < S1 - 0.1; i++) { const s = i * pitch; if (s >= s0 && s < s1) fn(s, i); } };
  step(0.65, (s) => {
    const M = trackM(s);
    for (const k of [-1, 1]) {
      add(chair.clone().translate(0, 0, k * gz).applyMatrix4(M), STEEL);
      for (const c of [-1, 1]) add(clip.clone().translate(0, 0, k * gz + c * 0.062).applyMatrix4(M), IRON);
    }
  });
  const h = G0 - G1 - 0.05, stiff = bar(v3(0, G0 - 0.025, 0), v3(0, G0 - 0.025 - h, 0), roundRect(-0.053, 0.053, -0.006, 0.006, 0.003, 1), v3(1, 0, 0));
  step(1.3, (s) => { const M = trackM(s); for (const k of [-1, 1]) for (const c of [-1, 1]) add(stiff.clone().translate(0, 0, k * gz + c * 0.062).applyMatrix4(M), PAINT); });
  // cross frames between the girders, and plan bracing along their lower flanges
  step(2.6, (s, i) => {
    const e = gz - 0.012, yT = -0.27, yB = G1 + 0.07;
    for (const y of [yT, yB]) add(rod(trackPt(s, y, -e), trackPt(s, y, e), 0.032, 10), PAINT);
    add(rod(trackPt(s, yT, -e), trackPt(s, yB, e), 0.02, 8), PAINT);
    add(rod(trackPt(s, yB, -e), trackPt(s, yT, e), 0.02, 8), PAINT);
    if (s + 2.6 < s1 && s + 2.6 < S1 - 0.1) add(rod(trackPt(s, yB, i % 2 ? -e : e), trackPt(s + 2.6, yB, i % 2 ? e : -e), 0.02, 8), PAINT);
  });
  // roller stands on a cross tube
  const cheekPlate = (yFoot: number, yAxle: number, foot: number): THREE.BufferGeometry => bar(v3(0, 0, -0.005), v3(0, 0, 0.005), filleted([[-foot, yFoot, 0.01], [foot, yFoot, 0.01], [0.032, yAxle + 0.034, 0.03], [-0.032, yAxle + 0.034, 0.03]], 4));
  for (const r of ropeRollers()) {
    if (r.s < s0 || r.s >= s1) continue;
    const M = trackM(r.s), up = r.b > 0;
    if (r.z > 0) add(rod(trackPt(r.s, -0.3, -gz + 0.012), trackPt(r.s, -0.3, gz - 0.012), 0.036, 10), PAINT);
    for (const c of [-1, 1]) {
      add(cheekPlate(-0.3, r.b, up ? 0.05 : 0.075).translate(0, 0, r.z + c * 0.055).applyMatrix4(M), STEEL);
    }
    add(rod(trackPt(r.s, r.b, r.z - 0.075), trackPt(r.s, r.b, r.z + 0.075), 0.014, 8), BRIGHT);
  }
  // rope loop ends: half turn round each bull wheel, its bearing on a cross beam
  for (const [s, dir] of [[FUN_ROPE.bullTop, -1], [FUN_ROPE.bullBottom, 1]] as const) {
    if (s < s0 || s > s1) continue;
    const M = trackM(s), pts = Array.from({ length: 17 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 16; return v3(dir * FUN_ROPE.half * Math.cos(a), FUN_ROPE.b, FUN_ROPE.half * Math.sin(a)); });
    add(tube(pts, FUN_ROPE.r, 28, 7).applyMatrix4(M), IRON);
    add(rbox(0.22, 0.12, 2 * gz - 0.02, 0, -0.3, 0, 0.02).applyMatrix4(M), PAINT);
    add(turned([[0, -0.26], [0.13, -0.26], [0.13, -0.16], [0.07, -0.13], [0.07, 0.0], [0.045, 0.012], [0, 0.012]], v3(), v3(0, 1, 0), 24).applyMatrix4(M), STEEL);
  }
  for (const [s, dir] of [[S0, -1], [S1, 1]] as const) {
    if (s < s0 || s > s1) continue;
    const M = trackM(s);
    add(rbox(0.024, T.depth - 0.14, 2 * gz + 0.3, dir * 0.012, (G0 + G1) / 2, 0, 0.006).applyMatrix4(M), PAINT);
    if (dir > 0) for (const k of [-1, 1]) {
      add(rbox(0.05, 0.42, 0.16, 0.05, 0.03, k * gz, 0.01).applyMatrix4(M), PAINT);
      add(turned([[0, 0], [0.05, 0], [0.05, -0.05], [0.03, -0.06], [0.03, -0.1], [0.085, -0.11], [0.09, -0.125], [0.08, -0.14], [0, -0.14]], v3(0.03, 0.2, k * gz), v3(1, 0, 0), 20).applyMatrix4(M), STEEL);
    }
  }
}

/** White Y trestle: two tapered legs splayed across the track, each forking to two bearings under its girder. */
function buildTrestle(xf: number, add: AddPart): void {
  let lo = 0, hi = FUNICULAR_RAIL_LEN;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (trackPt(m, -T.depth, 0).x < xf) lo = m; else hi = m; }
  const s = lo, y0 = VESPER.topY, yNode = trackPt(s, -T.depth, 0).y - 2.5, zf = FUNICULAR_TRESTLES.footHalfZ, zn = 1.0, H = yNode - y0;
  const legAt = (k: number, y: number): THREE.Vector3 => v3(xf, y, FZ + k * (zf + (zn - zf) * Math.pow((y - y0) / H, 0.85)));
  for (const k of [-1, 1] as const) {
    const pts = Array.from({ length: 6 }, (_, i) => legAt(k, y0 + 0.24 + ((H - 0.24) * i) / 5));
    add(member(pts, Z, [0.3, 0.42], [0.2, 0.3], 18), lit(PAINT, 0.04));
    for (const e of [-1, 1] as const) {
      const end = trackPt(s + e * 2.2, -T.depth - 0.05, k * T.gaugeHalf), n = legAt(k, yNode);
      const mid = n.clone().lerp(end, 0.5).add(v3(-e * 0.16, 0.12, 0));
      add(member([n.clone().add(v3(0, -0.5, 0)), n.clone().add(v3(e * 0.03, 0.02, 0)), mid, end], Z, [0.2, 0.26], [0.14, 0.17], 16), lit(PAINT, 0.04));
      add(rbox(0.3, 0.05, 0.22, 0, -T.depth - 0.03, k * T.gaugeHalf, 0.008).applyMatrix4(trackM(s + e * 2.2)), STEEL);
      for (const [bx, bz] of [[-0.11, -0.08], [0.11, -0.08], [-0.11, 0.08], [0.11, 0.08]] as const) add(turned([[0, -0.03], [0.016, -0.03], [0.016, 0], [0, 0]], v3(bx, -T.depth - 0.05, k * T.gaugeHalf + bz), v3(0, 1, 0), 6).applyMatrix4(trackM(s + e * 2.2)), IRON);
    }
    const f = v3(xf, y0, FZ + k * zf), R = FUNICULAR_TRESTLES.plinthR;
    add(turned([[0, 0], [R, 0], [R, 0.17], [R - 0.02, 0.195], [0, 0.2]], f, v3(0, 1, 0), 40), DARK_STONE);
    add(turned([[0, 0.2], [0.31, 0.2], [0.31, 0.222], [0.3, 0.228], [0, 0.23]], f, v3(0, 1, 0), 32), STEEL);
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2; add(turned([[0, 0.228], [0.02, 0.228], [0.02, 0.252], [0.01, 0.256], [0.01, 0.272], [0, 0.274]], f.clone().add(v3(0.265 * Math.cos(a), 0, 0.265 * Math.sin(a))), v3(0, 1, 0), 6), IRON); }
  }
  // ties: one at the forks, more down the tall one
  const n = Math.max(1, Math.round(H / 7));
  for (let i = 0; i < n; i++) {
    const y = yNode - 0.15 - (i * H) / n, a = legAt(-1, y), b = legAt(1, y), bow = 0.1;
    add(member([a, a.clone().lerp(b, 0.5).add(v3(0, bow, 0)), b], v3(1, 0, 0), [0.14, 0.12], [0.14, 0.12], 12), PAINT);
  }
}

// ---------------------------------------------------------------------------------------------
// carriage (drum-axis frame, turned by the track angle) and drum (level, drum-axis frame)
// ---------------------------------------------------------------------------------------------
const polar = (r: number, a: number): P2 => [r * Math.sin(a), -r * Math.cos(a)]; // a from straight down, toward +X
const arcPts = (r: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => polar(r, a0 + ((a1 - a0) * i) / n));

function buildCarriage(add: AddPart): void {
  const C = CARRIAGE, W = T.wheelHalf, Dz = T.gaugeHalf, axleY = -T.railDrop + C.wheelR;
  // side frames: a cradle that follows the barrel above and drops to the axle boxes below
  const inner = arcPts(2.31, -rad(50), rad(50), 30);
  const right: Array<[number, number, number]> = [[1.93, -1.56, 0.08], [1.92, -2.0, 0.4], [1.5, -2.4, 0.2], [1.39, -2.58, 0.07], [1.11, -2.58, 0.07], [0.98, C.bellyY, 0.14]];
  const outline = filleted([...inner.map(([x, y]): [number, number] => [x, y]), ...right, ...right.slice().reverse().map(([x, y, r]): [number, number, number] => [-x, y, r])], 5);
  const holes = [-1, 1].flatMap((k) => [circleSec(0.13, 24, k * 1.28, -2.17), circleSec(0.085, 20, k * 1.6, -1.95)]);
  for (const k of [-1, 1] as const) {
    for (const z of [Dz - 0.115, Dz + 0.115]) add(plate(outline, 0.03, k * z, 0.006, holes), PAINT);
    // outer arm hugging the barrel's end, with slots
    const arm = filleted([...arcPts(C.armR1, -C.armAngle, C.armAngle, 34).map((p): [number, number] => [p[0], p[1]]), ...arcPts(C.armR0, C.armAngle, -C.armAngle, 34).map((p): [number, number] => [p[0], p[1]])].map((p, i, a) => (i === 0 || i === 34 || i === 35 || i === a.length - 1 ? [p[0], p[1], 0.14] as [number, number, number] : p)), 5);
    const slot = (a0: number, a1: number): P2[] => filleted([...arcPts(2.27, a0, a1, 10), ...arcPts(2.13, a1, a0, 10)].map((p, i): [number, number, number] => [p[0], p[1], i % 11 === 0 || i % 11 === 10 ? 0.06 : 0]), 4);
    add(plate(arm, C.armZ[1] - C.armZ[0], k * ((C.armZ[0] + C.armZ[1]) / 2), 0.012, [slot(-rad(29), -rad(9)), slot(rad(9), rad(29))]), lit(PAINT, 0.03));
    // steel wear strip along the arm's inner edge, bolted to it
    const strip = [...arcPts(C.armR0 + 0.055, -C.armAngle + rad(4), C.armAngle - rad(4), 34), ...arcPts(C.armR0 + 0.012, C.armAngle - rad(4), -C.armAngle + rad(4), 34)];
    add(plate(strip, 0.01, k * (C.armZ[1] + 0.004), 0.002), STEEL);
    for (let i = 0; i < 13; i++) { const [x, y] = polar(C.armR0 + 0.034, -C.armAngle + rad(8) + (i / 12) * (2 * C.armAngle - rad(16))); add(turned([[0, 0], [0.012, 0], [0.012, 0.008], [0.008, 0.012], [0, 0.012]], v3(x, y, k * (C.armZ[1] + 0.008)), v3(0, 0, k), 6), IRON); }
    for (const e of [-1, 1]) for (const a of [35, 47]) { const [x, y] = polar(2.33, e * rad(a)); add(turned([[0, 0], [0.028, 0], [0.028, 0.01], [0.02, 0.018], [0, 0.018]], v3(x, y, k * C.armZ[1]), v3(0, 0, k), 6), STEEL); }
    // cradle rollers: stub axles through frame and arm, caps outside
    for (const e of [-1, 1] as const) {
      const [cx, cy] = polar(D.tyreR + C.cradleR, e * C.cradleAngle);
      add(rod(v3(cx, cy, k * (Dz + 0.1)), v3(cx, cy, k * 1.31), 0.035, 14), BRIGHT);
      add(turned([[0, 0], [0.075, 0], [0.075, 0.012], [0.05, 0.028], [0, 0.03]], v3(cx, cy, k * 1.3), v3(0, 0, k), 22), STEEL);
      // axle box, spring and axle at each wheel
      add(rod(v3(e * W, axleY, k * (Dz - 0.17)), v3(e * W, axleY, k * (Dz + 0.18)), 0.04, 14), BRIGHT);
      add(turned([[0, 0], [0.095, 0], [0.095, 0.02], [0.07, 0.04], [0, 0.042]], v3(e * W, axleY, k * (Dz + 0.13)), v3(0, 0, k), 22), STEEL);
      for (let b = 0; b < 5; b++) { const a = (b / 5) * Math.PI * 2; add(turned([[0, 0], [0.011, 0], [0.011, 0.012], [0, 0.014]], v3(e * W + 0.076 * Math.cos(a), axleY + 0.076 * Math.sin(a), k * (Dz + 0.15)), v3(0, 0, k), 6), IRON); }
    }
    // rail brake shoes between the wheels
    add(rbox(0.5, 0.05, 0.05, 0.0, -2.525, k * Dz, 0.012), IRON);
    // inclination pointer at the uphill end of the arm
    const tip = polar(2.17, -C.armAngle - rad(2.2)), b0 = polar(2.11, -C.armAngle + rad(3)), b1 = polar(2.23, -C.armAngle + rad(3));
    add(plate([b0, tip, b1], 0.012, k * 1.245, 0.002), { rgb: [0.55, 0.06, 0.03], metal: 0, rough: 0.4 });
  }
  // cross members
  for (const e of [-1, 1]) { const [cx, cy] = polar(2.43, e * rad(46)); add(rod(v3(cx, cy, -1.27), v3(cx, cy, 1.27), 0.05, 16), PAINT); add(rod(v3(e * 0.78, -2.41, -Dz - 0.1), v3(e * 0.78, -2.41, Dz + 0.1), 0.045, 14), PAINT); }
  add(rbox(0.3, 0.11, 2 * Dz + 0.2, 0, -2.4, 0, 0.03), PAINT);
  // drive to the turning cradle: a slim geared motor on the cross beam
  add(turned([[0, -0.3], [0.05, -0.3], [0.055, -0.27], [0.055, 0.27], [0.05, 0.3], [0, 0.3]], v3(0.42, -2.42, 0), Z, 20), STEEL);
  // rope clamp on the hauled strand
  add(rbox(0.26, 0.2, 0.05, 0, -2.55, -FUN_ROPE.half, 0.015), STEEL);
  add(rbox(0.34, 0.09, 0.075, 0, -2.725, -FUN_ROPE.half, 0.02), IRON);
}

/** Barrel slice between two radii, two z values and two angles from straight down. */
function hoop(r0: number, r1: number, z0: number, z1: number, a0: number, a1: number, segs: number, round = 0.006): THREE.BufferGeometry {
  const full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6;
  const fr: Frame[] = Array.from({ length: segs + 1 }, (_, i) => { const [x, y] = polar(1, a0 + ((a1 - a0) * i) / segs); return { o: v3(), a: v3(x, y, 0), b: Z.clone() }; });
  // the frames share one origin: move it onto the arc so sweep() sees a path
  const rm = (r0 + r1) / 2;
  for (const f of fr) f.o.copy(f.a).multiplyScalar(rm);
  return bare(sweep(roundRect(r0 - rm, r1 - rm, z0, z1, Math.min(round, (r1 - r0) * 0.45), 2), fr, { closed: true, caps: !full }));
}
const flatPoly = (pts: readonly P2[], z: number): THREE.BufferGeometry => { const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))); g.translate(0, 0, z); return glassPart(g); };

interface Leaf { metal: THREE.BufferGeometry[]; glass: THREE.BufferGeometry[]; sign: 1 | -1 }
/** Framed glass door leaf from x = 0 to `sign` * w, y0..y1, in the plane z. */
function doorLeaf(sign: 1 | -1, w: number, y0: number, y1: number, x: number, z: number): Leaf {
  const t = 0.034, c = x + (sign * w) / 2, m: THREE.BufferGeometry[] = [];
  const g = 0.003;
  m.push(part(rbox(w - 2 * g, 0.075, t, c, y0 + 0.0375, z, 0.008), STEEL), part(rbox(w - 2 * g, 0.05, t, c, y1 - 0.025, z, 0.008), STEEL));
  for (const e of [x + sign * (g + 0.017), x + sign * (w - g - 0.017)]) m.push(part(rbox(0.034, y1 - y0, t, e, (y0 + y1) / 2, z, 0.008), STEEL));
  m.push(part(rod(v3(x + sign * 0.075, y0 + 0.75, z), v3(x + sign * 0.075, y0 + 1.35, z), 0.012, 8), BRIGHT));
  return { metal: m, glass: [glassPart(rbox(w - 0.07, y1 - y0 - 0.12, 0.012, c, (y0 + y1) / 2 + 0.0125, z, 0.002))], sign };
}

function buildDrum(add: AddPart, glass: THREE.BufferGeometry[], leaves: Leaf[]): void {
  const fy = -F.floorBelow, R = D.skinR, hw = D.halfWidth, af = Math.acos(F.floorBelow / R), TAU = Math.PI * 2;
  const IN = 0.34;
  add(hoop(R - 0.05, R, -hw + 0.02, hw - 0.02, -af, af, 40), PAINT);
  for (const k of [-1, 1] as const) {
    add(plate(filleted([...arcPts(R - 0.03, -af, af, 36)].map((p): [number, number] => [p[0], p[1]])), 0.03, k * (hw - 0.03), 0.004), PAINT);
    add(hoop(R, D.tyreR, k > 0 ? 1.06 : -1.16, k > 0 ? 1.16 : -1.06, 0, TAU, 96), STEEL);
    add(hoop(1.99, R + 0.004, k > 0 ? hw - 0.07 : -hw, k > 0 ? hw : -hw + 0.07, 0, TAU, 96, 0.012), lit(PAINT, 0.12));
    add(hoop(1.975, 1.99, k > 0 ? hw - 0.09 : -hw + 0.02, k > 0 ? hw - 0.02 : -hw + 0.09, af + 0.12, TAU - af - 0.12, 64, 0.003), LAMP_SOFT); // warm line round the inside of each end ring
    // doorway: jambs and header in the round end face
    const jx = D.doorHalf + 0.035, jy = Math.sqrt(2.02 ** 2 - jx * jx);
    for (const e of [-1, 1]) add(rbox(0.06, jy - fy, 0.07, e * jx, (jy + fy) / 2, k * (hw - 0.04), 0.014), lit(PAINT, 0.15));
    add(rbox(3.42, 0.11, 0.075, 0, fy + D.doorH + 0.055, k * (hw - 0.04), 0.016), lit(PAINT, 0.15));
    add(rbox(1.4, 0.016, 0.012, 0, fy + D.doorH + 0.055, k * (hw + 0.001), 0.004), LAMP);
    add(rbox(2 * D.doorHalf + 0.02, 0.014, 0.15, 0, fy + 0.003, k * (hw + 0.045), 0.004), BRIGHT);
    // end glass: side panes and the segment over the header
    const ri = 1.995, yb = fy + 0.01, yt = fy + D.doorH, x0 = jx + 0.03;
    for (const e of [-1, 1] as const) {
      const pts: P2[] = [[x0, yb]], a0 = Math.asin(yb / ri), a1 = Math.asin(yt / ri);
      for (let i = 0; i <= 12; i++) { const a = a0 + ((a1 - a0) * i) / 12; pts.push([ri * Math.cos(a), ri * Math.sin(a)]); }
      pts.push([x0, yt]);
      glass.push(flatPoly(pts.map(([x, y]): P2 => [e * x, y]), k * (hw - 0.03)));
    }
    const y2 = yt + 0.11, t0 = Math.asin(y2 / ri), top: P2[] = [];
    for (let i = 0; i <= 24; i++) { const a = t0 + ((Math.PI - 2 * t0) * i) / 24; top.push([ri * Math.cos(a), ri * Math.sin(a)]); }
    glass.push(flatPoly(top, k * (hw - 0.03)));
    for (const s of [-1, 1] as const) leaves.push(doorLeaf(s, D.doorHalf, fy + 0.018, fy + D.doorH - 0.012, 0, k * 1.1));
    // inclination scale engraved on the end ring; the carriage's pointer reads it
    for (let d = 10; d <= 62; d += 2) {
      const a = -CARRIAGE.armAngle - rad(d), l = d % 10 === 0 ? 0.1 : 0.05, [x, y] = polar(2.125 - l / 2, a);
      const g = rbox(l, d % 10 === 0 ? 0.012 : 0.007, 0.004, 0, 0, 0, 0.001);
      g.rotateZ(a - Math.PI / 2); g.translate(x, y, k * (hw + 0.001));
      add(g, RUBBER);
    }
  }
  // floor: stone-toned deck with a dark border between steel edges, warm lines along its low ends
  for (const k of [-1, 1]) add(rbox(3.3, 0.004, 0.13, 0, fy + 0.0008, k * 0.93, 0.001), lit(DARK_STONE, 0.3));
  for (const e of [-1, 1]) add(rbox(0.13, 0.004, 1.73, e * 1.585, fy + 0.0008, 0, 0.001), lit(DARK_STONE, 0.3));
  add(rbox(2 * Math.sqrt((R - 0.05) ** 2 - fy * fy), 0.06, 2 * hw - 0.1, 0, fy - 0.03, 0, 0.006), lit(DECK, IN));
  // belly: panel seams and a slim steel band, so the shell reads as plates from below
  for (const a of [-40, -20, 0, 20, 40]) { const [x, y] = polar(R + 0.001, rad(a)), g = rbox(0.012, 0.006, 2 * hw - 0.3, 0, 0, 0, 0.002); g.rotateZ(rad(a)); add(g.translate(x, y, 0), IRON); }
  add(hoop(R - 0.01, R + 0.012, -0.06, 0.06, -af + 0.03, af - 0.03, 36, 0.004), STEEL);
  for (const x of [-0.92, 0, 0.92]) add(rbox(0.012, 0.004, 2 * hw - 0.2, x, fy + 0.0005, 0, 0.001), lit(STEEL, 0.1));
  for (const e of [-1, 1] as const) {
    add(rbox(0.022, 0.022, 2 * hw - 0.22, e * 1.745, fy + 0.014, 0, 0.005), LAMP);
    // padded leaning rail along each glazed end
    const px = e * 1.66, py = fy + 0.86;
    add(rbox(0.07, 0.15, 2 * hw - 0.34, px, py, 0, 0.03), lit(OAK, IN));
    for (const z of [-0.72, 0, 0.72]) add(rod(v3(px + e * 0.02, py - 0.02, z), v3(e * 1.99, py - 0.1, z), 0.016, 10), STEEL);
    // barrel glass, its bars and the centre hoop
    const a0 = af + 0.03, a1 = Math.PI - rad(15), n = 22, pos: number[] = [];
    for (let i = 0; i < n; i++) {
      const [xa, ya] = polar(R - 0.03, a0 + ((a1 - a0) * i) / n), [xb, yb] = polar(R - 0.03, a0 + ((a1 - a0) * (i + 1)) / n), w = hw - 0.07;
      pos.push(e * xa, ya, -w, e * xb, yb, -w, e * xb, yb, w, e * xa, ya, -w, e * xb, yb, w, e * xa, ya, w);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    // smooth radial normals
    const p = g.getAttribute('position'), nn = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i)); nn.setXYZ(i, p.getX(i) / l, p.getY(i) / l, 0); }
    glass.push(glassPart(g));
    for (const a of [af + 0.02, rad(88), rad(116), rad(143)]) { const [x, y] = polar(R - 0.03, a); const b = rbox(0.045, 0.03, 2 * hw - 0.12, 0, 0, 0, 0.01); b.rotateZ(a); b.translate(e * x, y, 0); if (e < 0) { b.translate(-e * x, -y, 0); b.rotateZ(-2 * a); b.translate(e * x, y, 0); } add(b, lit(PAINT, 0.2)); }
    add(e > 0 ? hoop(R - 0.075, R, -0.035, 0.035, af, Math.PI, 40, 0.01) : hoop(R - 0.075, R, -0.035, 0.035, Math.PI, TAU - af, 40, 0.01), lit(PAINT, 0.2));
  }
  // crown: white spine with a luminous ceiling panel
  add(hoop(R - 0.09, R, -hw + 0.06, hw - 0.06, Math.PI - rad(15), Math.PI + rad(15), 14, 0.02), lit(PAINT, 0.3));
  add(hoop(R - 0.104, R - 0.088, -hw + 0.2, hw - 0.2, Math.PI - rad(8), Math.PI + rad(8), 10, 0.004), LAMP_SOFT);
  for (const k of [-1, 1]) add(tube([v3(-1.42, 0.98, k * 0.9), v3(-1.36, 0.93, k * 0.9), v3(1.36, 0.93, k * 0.9), v3(1.42, 0.98, k * 0.9)], 0.014, 24, 8), BRIGHT);
}

// ---------------------------------------------------------------------------------------------
// stations
// ---------------------------------------------------------------------------------------------
const SCREEN_H = 2.62;
interface StationSpec { y: number; x0: number; x1: number; xc: number }
/** Glass screens with sliding doors along both platform edges. */
function buildScreens(st: StationSpec, add: AddPart, glass: THREE.BufferGeometry[], leaves: Leaf[]): void {
  const half = D.doorHalf + 0.02, y = st.y, L = st.x1 - st.x0, cx = (st.x0 + st.x1) / 2;
  for (const k of [-1, 1] as const) {
    const z = FZ + k * (F.pit.zMax - FZ);
    add(rbox(L + 0.09, 0.27, 0.13, cx, y + SCREEN_H - 0.135, z, 0.03), PAINT);
    add(rbox(L - 0.2, 0.018, 0.014, cx, y + SCREEN_H - 0.235, z + k * 0.066, 0.004), LAMP);
    add(rbox(2 * half + 0.4, 0.07, 0.012, st.xc, y + SCREEN_H - 0.12, z + k * 0.065, 0.004), { rgb: [0.008, 0.008, 0.009], metal: 0, rough: 0.08 });
    for (const x of [st.x0, st.xc - half - 0.035, st.xc + half + 0.035, st.x1]) add(rbox(0.06, SCREEN_H - 0.2, 0.09, x, y + (SCREEN_H - 0.2) / 2, z, 0.02), STEEL);
    for (const [a, b] of [[st.x0 + 0.03, st.xc - half - 0.065], [st.xc + half + 0.065, st.x1 - 0.03]] as const) {
      add(rbox(b - a, 0.085, 0.07, (a + b) / 2, y + 0.0425, z, 0.012), STEEL);
      glass.push(glassPart(rbox(b - a - 0.004, SCREEN_H - 0.36, 0.014, (a + b) / 2, y + 0.08 + (SCREEN_H - 0.36) / 2, z, 0.002)));
    }
    for (const s of [-1, 1] as const) leaves.push(doorLeaf(s, half, y + 0.02, y + D.doorH + 0.03, st.xc, z - k * 0.075));
  }
}
/** Low glass balustrade in plan. */
function balustrade(pts: ReadonlyArray<readonly [number, number]>, y: number, add: AddPart, glass: THREE.BufferGeometry[]): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = v3(pts[i]![0], 0, pts[i]![1]), b = v3(pts[i + 1]![0], 0, pts[i + 1]![1]), len = a.distanceTo(b), n = Math.max(1, Math.round(len / 1.7));
    const at = (t: number, h: number): THREE.Vector3 => a.clone().lerp(b, t).setY(y + h);
    add(bar(at(0, 1.08), at(1, 1.08), roundRect(-0.028, 0.028, -0.02, 0.02, 0.012)), STEEL);
    add(bar(at(0, 0.045), at(1, 0.045), roundRect(-0.03, 0.03, -0.045, 0.045, 0.008)), STEEL);
    for (let k = i === 0 ? 0 : 1; k <= n; k++) add(rod(at(k / n, 0), at(k / n, 1.07), 0.017, 12), STEEL);
    for (let k = 0; k < n; k++) glass.push(glassPart(bar(at((k + 0.03 / 1.7) / n, 0.57), at((k + 1 - 0.03 / 1.7) / n, 0.57), roundRect(-0.006, 0.006, -0.49, 0.49, 0.002))));
  }
}
/** Slender white portal over the track in the plane x: legs outside the screens, elliptical head; warm line inside. */
function portalFrame(x: number, y0: number, crownY: number, halfZ: number, add: AddPart): void {
  const rise = 1.25, spring = crownY - rise;
  const path = (inset: number): Frame[] => {
    const pts: Array<[number, number]> = [[-halfZ + inset, y0]];
    for (let i = 0; i <= 22; i++) { const t = Math.PI - (Math.PI * i) / 22; pts.push([(halfZ - inset) * Math.cos(t), spring + (rise - inset) * Math.sin(t)]); }
    pts.push([halfZ - inset, y0]);
    return pts.map(([z, y], i) => {
      const p = pts[Math.max(0, i - 1)]!, q = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return { o: v3(x, y, FZ + z), a: v3(0, -(q[0] - p[0]) / l, (q[1] - p[1]) / l).negate(), b: v3(1, 0, 0) };
    });
  };
  add(bare(sweep(roundRect(-0.08, 0.1, -0.17, 0.17, 0.04, 3), path(0), { closed: true, caps: true })), lit(PAINT, 0.1));
  add(bare(sweep(roundRect(-0.006, 0.006, -0.012, 0.012, 0.004), path(0.083), { closed: true, caps: true })), LAMP);
  for (const k of [-1, 1]) add(rbox(0.42, 0.03, 0.24, x, y0 + 0.015, FZ + k * halfZ, 0.008), STEEL);
}

function buildTopStation(add: AddPart, glass: THREE.BufferGeometry[], leaves: Leaf[]): void {
  const TS = F.topStation, y = THRESHOLD.y, zE = F.pit.zMax - FZ, x0 = TS.bayXMin, x1 = TS.xMax + 0.06;
  buildScreens({ y, x0, x1, xc: F.top[0] + F.cabinLength / 2 }, add, glass, leaves);
  // glass screen across the drop in front of the drum
  add(rbox(0.13, 0.27, 2 * zE, x0, y + SCREEN_H - 0.135, FZ, 0.03), PAINT);
  add(rbox(0.07, 0.085, 2 * zE - 0.06, x0, y + 0.0425, FZ, 0.012), STEEL);
  for (const z of [-0.5, 0.5]) add(rbox(0.03, SCREEN_H - 0.3, 0.05, x0, y + (SCREEN_H - 0.3) / 2, FZ + z, 0.012), STEEL);
  for (const z of [-1, 0, 1]) glass.push(glassPart(rbox(0.014, SCREEN_H - 0.36, 0.94, x0, y + 0.08 + (SCREEN_H - 0.36) / 2, FZ + z, 0.002)));
  // platform edges: sill, white fascia, warm line; linings of the drop below them
  for (const k of [-1, 1] as const) {
    add(rbox(x1 - x0, 0.03, 0.12, (x0 + x1) / 2, y - 0.016, FZ + k * 1.45, 0.006), STEEL);
    add(rbox(x1 - x0, 0.42, 0.05, (x0 + x1) / 2, y - 0.24, FZ + k * 1.475, 0.012), PAINT);
    add(rbox(x1 - x0 - 0.2, 0.02, 0.014, (x0 + x1) / 2, y - 0.4, FZ + k * 1.446, 0.004), LAMP);
    add(rbox(F.skySlot.xMax - x0, 1.62, 0.04, (F.skySlot.xMax + x0) / 2, SKY.y + 0.79, FZ + k * 1.62, 0.006), lit(CONCRETE, 0.12));
  }
  add(rbox(0.05, 2, 3.2, x0 + 0.01, y - 1.02, FZ, 0.006), lit(CONCRETE, 0.12));
  add(rbox(F.skySlot.xMin - x0 + 0.04, 0.05, 3.24, (F.skySlot.xMin + x0) / 2, SKY.y + 0.03, FZ, 0.006), lit(CONCRETE, 0.1));

  // tunnel: from the bay's end wall down to the sky slot, its ceiling following the barrel's crown
  const xa = TS.xMax + 0.1, xb = F.skySlot.xMax, N = 16, ceil = tunnelCeilY;
  const top: P2[] = Array.from({ length: N + 1 }, (_, i) => { const x = xa + ((xb - xa) * i) / N; return [x, ceil(x)]; });
  for (const k of [-1, 1] as const) {
    add(plate([[xa, SKY.y + 0.02], [xb, SKY.y + 0.02], ...top.slice().reverse()], 0.05, FZ + k * 1.625, 0.006), lit(PAINT, 0.2));
    for (let i = 0; i < N; i++) add(bar(v3(top[i]![0], top[i]![1] - 0.05, FZ + k * 1.585), v3(top[i + 1]![0], top[i + 1]![1] - 0.05, FZ + k * 1.585), roundRect(-0.012, 0.012, -0.009, 0.009, 0.004)), LAMP);
  }
  const cf: Frame[] = top.map(([x, yy], i) => { const p = top[Math.max(0, i - 1)]!, q = top[Math.min(N, i + 1)]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]); return { o: v3(x, yy, FZ), a: Z.clone(), b: v3(-(q[1] - p[1]) / l, (q[0] - p[0]) / l, 0) }; });
  add(bare(sweep(roundRect(-1.65, 1.65, 0, 0.05, 0.01), cf, { closed: true, caps: true })), lit(PAINT, 0.24));
  add(rbox(0.05, ceil(xb) - SKY.y, 3.3, xb + 0.02, (ceil(xb) + SKY.y) / 2, FZ, 0.006), lit(PAINT, 0.2));
  for (let i = 0; i < 5; i++) {
    const x = xa + ((xb - xa) * i) / 5, yy = ceil(x);
    for (const k of [-1, 1]) add(rbox(0.12, yy - SKY.y - 0.02, 0.1, x, (yy + SKY.y) / 2, FZ + k * 1.55, 0.02), lit(PAINT, 0.24));
    add(rbox(0.12, 0.1, 3.2, x, yy - 0.05, FZ, 0.02), lit(PAINT, 0.28));
  }
}

function buildBottomStation(add: AddPart, glass: THREE.BufferGeometry[], leaves: Leaf[]): void {
  const y = VESPER.topY, P = F.pit, xc = F.bottom[0] + F.cabinLength / 2, xE = F.bottomEndScreenX, xS = 53.0, zE = P.zMax - FZ;
  buildScreens({ y, x0: xS, x1: xE, xc }, add, glass, leaves);
  add(rbox(0.13, 0.27, 2 * zE, xE, y + SCREEN_H - 0.135, FZ, 0.03), PAINT);
  add(rbox(0.07, 0.085, 2 * zE - 0.06, xE, y + 0.0425, FZ, 0.012), STEEL);
  for (const z of [-0.5, 0.5]) add(rbox(0.03, SCREEN_H - 0.3, 0.05, xE, y + (SCREEN_H - 0.3) / 2, FZ + z, 0.012), STEEL);
  for (const z of [-1, 0, 1]) glass.push(glassPart(rbox(0.014, SCREEN_H - 0.36, 0.94, xE, y + 0.08 + (SCREEN_H - 0.36) / 2, FZ + z, 0.002)));
  const gx = F.underTrackGuardXMin;
  balustrade([[xS - 0.05, P.zMin], [gx, P.zMin], [gx, P.zMax], [xS - 0.05, P.zMax]], y, add, glass);
  // portal ribs stepping down with the barrel
  for (const x of [xS + 0.12, 53.88, 56.12, xE - 0.14]) {
    let crown = -Infinity;
    for (let q = x - 0.2; q <= x + 0.2; q += 0.1) crown = Math.max(crown, q < xc ? funicularCrownAt(q) : -Infinity);
    portalFrame(x, y, Math.max(crown, y + F.cabinHeight) + 0.36, 1.68, add);
  }
  // pit: lining, stone coping, warm lines
  const cx = (P.xMin + P.xMax) / 2, lx = P.xMax - P.xMin, H = y - P.floorY;
  add(rbox(lx, 0.1, 2 * zE, cx, P.floorY - 0.05, FZ, 0.006), CONCRETE);
  for (const k of [-1, 1] as const) {
    add(rbox(lx, H - 0.03, 0.06, cx, y - 0.03 - (H - 0.03) / 2, FZ + k * (zE - 0.01), 0.006), lit(CONCRETE, 0.14));
    add(rbox(lx + 0.18, 0.05, 0.12, cx, y - 0.018, FZ + k * (zE + 0.03), 0.01), STEEL);
    add(rbox(lx - 0.3, 0.022, 0.016, cx, y - 0.24, FZ + k * (zE - 0.045), 0.004), LAMP);
  }
  for (const [x, d] of [[P.xMin, 1], [P.xMax, -1]] as const) {
    add(rbox(0.06, H - 0.03, 2 * zE, x + d * 0.01, y - 0.03 - (H - 0.03) / 2, FZ, 0.006), lit(CONCRETE, 0.14));
    add(rbox(0.12, 0.05, 2 * zE + 0.18, x - d * 0.03, y - 0.018, FZ, 0.01), STEEL);
  }
}

// ---------------------------------------------------------------------------------------------
// view
// ---------------------------------------------------------------------------------------------
export interface FunicularView {
  /** Drum, carriage, turning parts, upper track and top station (goes in `metroVoid`, 5 calls). */
  voidGroup: THREE.Group;
  /** Lower track, trestles, pit and bottom station (goes in `metroDeep`, 2 calls). */
  deepGroup: THREE.Group;
  /** Sun-masked materials whose envMap swaps at the -16 airlock (register in `metro.userData.bothZoneMaterials`). */
  bothZoneMaterials: THREE.Material[];
  /** Deep materials owned by deepGroup (register in `metro.userData.deepMaterials`). */
  deepMaterials: THREE.Material[];
  /** Per displayed frame (real time, zero allocations). */
  update(): void;
  /** Per frame, once the camera has moved: draws only the turning wheels in view. */
  cull(camera: THREE.PerspectiveCamera): void;
  stats: { voidCalls: number; deepCalls: number; triangles: number };
}

/** Wheel geometry and the turning parts of the carriage, for the tests. */
export const carriageRotors = (): Array<{ x: number; y: number; z: number; r: number; w: number; kind: 'wheel' | 'cradle' }> => {
  const out: Array<{ x: number; y: number; z: number; r: number; w: number; kind: 'wheel' | 'cradle' }> = [];
  for (const k of [-1, 1]) for (const e of [-1, 1]) {
    out.push({ x: e * T.wheelHalf, y: -T.railDrop + CARRIAGE.wheelR, z: k * T.gaugeHalf, r: CARRIAGE.wheelR, w: 0.1, kind: 'wheel' });
    const [x, y] = polar(D.tyreR + CARRIAGE.cradleR, e * CARRIAGE.cradleAngle);
    out.push({ x, y, z: k * 1.11, r: CARRIAGE.cradleR, w: 0.09, kind: 'cradle' });
  }
  return out;
};
export { buildCarriage, buildDrum };

/** cos, sin of the carriage's turn about the drum axis. */
const uTilt = { value: new THREE.Vector2(1, 0) };
/** Cabin material: vertices with `aTilt` = 1 (the carriage) turn with the track about the drum axis; the rest stay level. */
function tiltMaterial(): THREE.MeshStandardMaterial {
  const m = machineMaterial('funicularCabinMachine', { zone: 'both', bay: true });
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uTilt = uTilt;
    const turn = (v: string): string => `if (aTilt > 0.5) ${v}.xy = vec2(uTilt.x * ${v}.x - uTilt.y * ${v}.y, uTilt.y * ${v}.x + uTilt.x * ${v}.y);`;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float aTilt;\nuniform vec2 uTilt;\nvoid main() {')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n  ${turn('objectNormal')}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  ${turn('transformed')}`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|tilt`;
  return m;
}

interface Slide { apply(open01: number): void }
/** Merges static parts with door leaves; returns the mesh geometry and a slider that moves only the leaves' vertex ranges. */
function withLeaves(fixed: THREE.BufferGeometry[], leaves: ReadonlyArray<{ geos: THREE.BufferGeometry[]; sign: 1 | -1 }>, travel: number): { geo: THREE.BufferGeometry; slide: Slide } {
  const spans: Array<{ start: number; count: number; sign: number }> = [];
  let v = fixed.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const first = v;
  for (const l of leaves) { const count = l.geos.reduce((n, g) => n + g.getAttribute('position').count, 0); spans.push({ start: v, count, sign: l.sign }); v += count; }
  const geo = mergeGeometries([...fixed, ...leaves.flatMap((l) => l.geos)], false);
  if (!geo) throw new Error('funicular: mergeGeometries failed');
  geo.computeBoundingSphere();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  pos.setUsage(THREE.DynamicDrawUsage);
  const base = Float32Array.from(pos.array as Float32Array), total = v - first;
  let last = 0;
  return { geo, slide: { apply(open01) {
    if (open01 === last) return;
    last = open01;
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i]!, dx = s.sign * open01 * travel;
      for (let k = s.start; k < s.start + s.count; k++) pos.setX(k, base[k * 3]! + dx);
    }
    pos.clearUpdateRanges();
    pos.addUpdateRange(first * 3, total * 3);
    pos.needsUpdate = true;
  } } };
}

export function buildFunicularView(_lib: MaterialLibrary, kit: MetroMaterials): FunicularView {
  const voidGroup = new THREE.Group(), deepGroup = new THREE.Group(), drumGroup = new THREE.Group();
  voidGroup.name = 'metroFunicularVoid'; deepGroup.name = 'metroFunicularDeep'; drumGroup.name = 'funicularCabin';
  voidGroup.add(drumGroup);
  let triangles = 0;
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, target: THREE.Group, order = 0, noShadow = true): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.renderOrder = order;
    if (noShadow) m.userData.noShadow = true;
    target.add(m);
    triangles += geo.getAttribute('position').count / 3;
    return m;
  };
  const cabinMat = tiltMaterial(), moverMat = machineMaterial('funicularWheels', { zone: 'both', bay: true });
  const drumGlassMat = bothZoneGlass('funicularBothZoneGlass');
  const upperMat = machineMaterial('funicularUpperMachine', { zone: 'void', threshold: true, bay: true });
  const lowerMat = machineMaterial('metroDeepFunicularMachine', { zone: 'deep' });

  const group = (build: (add: AddPart, glass: THREE.BufferGeometry[], leaves: Leaf[]) => void, travel: number): { metal: ReturnType<typeof withLeaves>; glass: ReturnType<typeof withLeaves> } => {
    const m: THREE.BufferGeometry[] = [], g: THREE.BufferGeometry[] = [], l: Leaf[] = [];
    build((geo, f) => { m.push(part(geo, f)); }, g, l);
    return { metal: withLeaves(m, l.map((q) => ({ geos: q.metal, sign: q.sign })), travel), glass: withLeaves(g, l.map((q) => ({ geos: q.glass, sign: q.sign })), travel) };
  };

  let tilted = 0; // the carriage's vertices come first
  const drum = group((add, glass, leaves) => { buildCarriage((g, f) => { add(g, f); }); buildDrum(add, glass, leaves); }, D.doorHalf * 0.975);
  buildCarriage((g) => { tilted += g.index ? g.index.count : g.getAttribute('position').count; });
  {
    const n = drum.metal.geo.getAttribute('position').count, tilt = new Float32Array(n).fill(1, 0, tilted);
    drum.metal.geo.setAttribute('aTilt', new THREE.BufferAttribute(tilt, 1));
    drum.metal.geo.boundingSphere = new THREE.Sphere(v3(), 3.4);
  }
  mk(drum.metal.geo, cabinMat, 'funicularCabin', drumGroup);
  mk(drum.glass.geo, drumGlassMat, 'funicularDrumGlass', drumGroup, 2);

  const upper = group((add, glass, leaves) => { buildTrack(S0, FUN_SKY_SPLIT, add); buildTopStation(add, glass, leaves); }, D.doorHalf * 0.98);
  mk(upper.metal.geo, upperMat, 'funicularUpperMachine', voidGroup);
  mk(upper.glass.geo, kit.glass, 'funicularUpperGlass', voidGroup, 2);
  const lower = group((add, glass, leaves) => { buildTrack(FUN_SKY_SPLIT, S1, add); for (const x of FUNICULAR_TRESTLES.x) buildTrestle(x, add); buildBottomStation(add, glass, leaves); }, D.doorHalf * 0.98);
  mk(lower.metal.geo, lowerMat, 'funicularLowerMachine', deepGroup, 0, false);
  mk(lower.glass.geo, kit.deep.glass, 'funicularLowerGlass', deepGroup, 3);

  // turning parts: every wheel is the same spoked prototype, scaled
  const fixedRotors: Rotor[] = ropeRollers();
  const movers = carriageRotors();
  const bulls = [FUN_ROPE.bullTop, FUN_ROPE.bullBottom];
  const wheelGeo = spokedWheel(5, 20, 1, 0.24);
  const wheels = new THREE.InstancedMesh(wheelGeo, moverMat, fixedRotors.length + movers.length + bulls.length);
  wheels.name = 'funicularWheels';
  wheels.userData.noShadow = true;
  wheels.frustumCulled = false;
  voidGroup.add(wheels);
  triangles += (wheelGeo.getAttribute('position').count / 3) * wheels.count;
  const fixedM = fixedRotors.map((r) => trackM(r.s).multiply(new THREE.Matrix4().makeTranslation(0, r.b, r.z)));
  const bullM = bulls.map((s) => trackM(s).multiply(new THREE.Matrix4().makeTranslation(0, FUN_ROPE.b, 0)));
  const lay = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

  const m = new THREE.Matrix4(), rot = new THREE.Matrix4(), scl = new THREE.Matrix4(), car = new THREE.Matrix4(), tr = new THREE.Matrix4();
  const wheelAt = Array.from({ length: wheels.count }, () => new THREE.Matrix4());
  let wheelCull: InstanceCuller | null = null;
  let lastRail = NaN;
  const spin = (rail: number, pitch: number): void => {
    let i = 0;
    for (let k = 0; k < fixedRotors.length; k++) {
      const r = fixedRotors[k]!;
      wheelAt[i++]!.copy(m.copy(fixedM[k]!).multiply(rot.makeRotationZ((r.dir * rail) / r.r)).multiply(scl.makeScale(r.r, r.r, r.w)));
    }
    for (let k = 0; k < movers.length; k++) {
      const r = movers[k]!;
      const a = r.kind === 'wheel' ? -rail / r.r : (-pitch * D.tyreR) / r.r; // a cradle roller turns only as the barrel rolls over it
      wheelAt[i++]!.copy(m.multiplyMatrices(car, tr.makeTranslation(r.x, r.y, r.z)).multiply(rot.makeRotationZ(a)).multiply(scl.makeScale(r.r, r.r, r.w)));
    }
    for (let k = 0; k < bulls.length; k++) wheelAt[i++]!.copy(m.copy(bullM[k]!).multiply(rot.makeRotationY(-rail / FUN_ROPE.half)).multiply(lay).multiply(scl.makeScale(FUN_ROPE.half, FUN_ROPE.half, 0.07)));
    wheelCull?.moved();
  };

  const halfLen = F.cabinLength / 2;
  const update = (): void => {
    const s = funicular.snapshot();
    if (s.rail !== lastRail) {
      lastRail = s.rail;
      drumGroup.position.set(s.x + halfLen, s.y + F.floorBelow, FZ);
      uTilt.value.set(Math.cos(s.pitch), -Math.sin(s.pitch));
      car.makeRotationZ(-s.pitch).setPosition(drumGroup.position);
      spin(s.rail, s.pitch);
    }
    drum.metal.slide.apply(s.doorOpen01); drum.glass.slide.apply(s.doorOpen01);
    const t = funicular.stationGateOpen01('top'), b = funicular.stationGateOpen01('bottom');
    upper.metal.slide.apply(t); upper.glass.slide.apply(t);
    lower.metal.slide.apply(b); lower.glass.slide.apply(b);
  };
  update();
  wheelAt.forEach((w, i) => wheels.setMatrixAt(i, w));
  const wheelsInView = (wheelCull = new InstanceCuller([wheels], wheelAt));

  return { voidGroup, deepGroup, cull: (camera) => wheelsInView.update(camera), bothZoneMaterials: [cabinMat, moverMat, drumGlassMat], deepMaterials: [lowerMat], update, stats: { voidCalls: 5, deepCalls: 2, triangles: Math.round(triangles) } };
}
