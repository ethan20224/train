import * as THREE from 'three';
import { OCULUS } from '../../../../layoutMetro';
import { sweep, v3, type Frame, type P2 } from '../../../concourse/geo';
import { Bag, S, T, block, pipe, plate, rect, rod, turn, type Surf } from '../bag';
import { shelter } from '../control';
import { AMBER, createRig, type Lamp, type Rig } from '../light';
import { PrintSheet, drawEmblem, text, wear } from '../print';
import { F, RESTORED, stripes, tint } from './finish';
import { FOOT_ARC, FOOT_DOOR_Z, PASSAGE, STAIR, STEP, STEPS, TOP_ARC, TOP_DOOR_R, WICKETS, passageAt, stairY } from './plan';
import { opening, seat, wicketFrame, wicketView, type WicketView } from './wicketView';

/**
 * The escape stair: forty-two metres of round concrete shaft with a steel stair winding up its wall round an open well, a string of caged lamps hung
 * down the middle. A lobby at the foot behind the stone of the cavern, a straight passage at the top to the Threshold. Each turn is its own mesh
 * under its own lamps; the treads of all of them are one instanced plate. Built when somebody first comes near.
 */
const A = STAIR, TAU = Math.PI * 2, R0 = A.rInner, R1 = A.wall, PITCH = (STEP.rise / STEP.turn) * TAU, ROOF = A.yTop + 2.9;
const at = (r: number, a: number): [number, number] => [A.cx + r * Math.cos(a), A.cz + r * Math.sin(a)];
const wrap = (a: number): number => ((a % TAU) + TAU) % TAU;

/** Cylinder wall facing in, between two heights, leaving out the doorways. */
function shaftWall(y0: number, y1: number, holes: ReadonlyArray<{ a: number; half: number; y0: number; y1: number }>): THREE.BufferGeometry {
  const n = 72, pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const quad = (a0: number, a1: number, p: number, q: number): void => {
    if (q - p < 1e-4) return;
    const c = [[a0, p], [a1, p], [a1, q], [a0, p], [a1, q], [a0, q]] as const;
    for (const [a, y] of c) { const [x, z] = at(R1, a); pos.push(x, y, z); nor.push(-Math.cos(a), 0, -Math.sin(a)); uv.push(a * R1, y - A.yFoot); }
  };
  const cuts = [...Array.from({ length: n + 1 }, (_, i) => (i / n) * TAU), ...holes.flatMap((h) => [wrap(h.a - h.half), wrap(h.a + h.half)])].sort((p, q) => p - q);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a0 = cuts[i]!, a1 = cuts[i + 1]!; if (a1 - a0 < 1e-5) continue;
    const m = (a0 + a1) / 2, h = holes.find((q) => { const d = Math.abs(wrap(m - q.a + Math.PI) - Math.PI); return d < q.half && q.y1 > y0 && q.y0 < y1; });
    if (!h) quad(a0, a1, y0, y1); else { quad(a0, a1, y0, Math.min(y1, Math.max(y0, h.y0))); quad(a0, a1, Math.max(y0, Math.min(y1, h.y1)), y1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** Helical frames between two azimuths at radius r, `dy` over the going. */
const helix = (r: number, a0: number, a1: number, dy: number): Frame[] => { const n = Math.max(6, Math.ceil((a1 - a0) / 0.12)); return Array.from({ length: n + 1 }, (_, i): Frame => { const a = a0 + ((a1 - a0) * i) / n, [x, z] = at(r, a); return { o: v3(x, stairY(a) + dy, z), a: v3(Math.cos(a), 0, Math.sin(a)), b: v3(0, 1, 0) }; }); };
const bar = (r: number, n = 8): P2[] => Array.from({ length: n }, (_, i): P2 => [r * Math.cos((i / n) * TAU), r * Math.sin((i / n) * TAU)]);

/** One tread about the shaft's axis at azimuth 0, top at y = 0: folded plate with raised studs, riser grille below. */
function tread(): THREE.BufferGeometry {
  const b = new Bag(), h = STEP.turn / 2, go = 0.028 / 2;
  const edge = (r: number, a: number): P2 => [r * Math.cos(a), -r * Math.sin(a)];
  const out: P2[] = [];
  for (let i = 0; i <= 4; i++) out.push(edge(R0 + ((R1 + 0.02 - R0) * i) / 4, -h - go / 2)); for (let i = 4; i >= 0; i--) out.push(edge(R0 + ((R1 + 0.02 - R0) * i) / 4, h + go / 2));
  b.add(plate(out, 0.035, 0.006).rotateX(-Math.PI / 2).translate(0, -0.035, 0), F.rib);
  for (const q of [-0.62, 0, 0.62]) for (let r = R0 + 0.16; r < R1 - 0.06; r += 0.145) b.add(new THREE.CylinderGeometry(0.011, 0.014, 0.004, 8).translate(r * Math.cos(q * h), 0.002, r * Math.sin(q * h)), F.bare);
  // nosing: worn bright, on the edge people step up to
  const m = new THREE.Matrix4().makeRotationY(h); b.add(block(R0 + 0.02, -0.036, -0.018, R1 - 0.02, 0.0025, 0.012, 0.004), F.bare, m);
  b.add(block(R0 + 0.02, -STEP.rise + 0.004, -0.004, R1 - 0.02, -0.03, 0.002, 0.002), tint(F.body, 0.9), new THREE.Matrix4().makeRotationY(-h));
  return b.geometry();
}

export interface StairView { group: THREE.Group; update(lamps01: number, eye: THREE.Vector3): void; /** The camera is shut in by the shaft: nothing outside can be seen. */ enclosed(eye: THREE.Vector3): boolean }

/** `pause` between its parts, so building it never holds a frame up for long. */
export async function buildStair(renderer: THREE.WebGLRenderer, env: THREE.Texture, pause: () => Promise<void> = async () => undefined): Promise<StairView> {
  const group = new THREE.Group(); group.name = 'sealStair';
  const LAMP = [1, 0.7, 0.4] as const, wall: Surf = S.concrete, dado: Surf = RESTORED ? S.glossCream : S.glossGreen;
  const add = (b: Bag, rig: Rig, n: string): THREE.Mesh => { const m = new THREE.Mesh(b.geometry(), rig.material); m.name = n; group.add(m); return m; };
  // caged lamps down the middle of the well, one a turn
  const lampY: number[] = []; for (let y = A.yFoot + 3.0; y < ROOF - 0.8; y += PITCH / 2) lampY.push(y);
  const lampOf = (i: number): Lamp => ({ a: [A.cx, lampY[i]!, A.cz], color: LAMP, power: 13, reach: 9 });
  const rigs: Rig[] = [], turns = Math.ceil((ROOF - A.yFoot) / PITCH), stepGeo = tread();
  const topA = A.azimuth - Math.PI;
  const lobbyHalf = Math.asin((A.lobby.xMax - A.lobby.xMin) / 2 / R1), passHalf = Math.asin(A.passage.half / R1);
  const holes = [{ a: Math.atan2(-Math.sqrt(R1 ** 2 - 0.97 ** 2), (A.lobby.xMin + A.lobby.xMax) / 2 - A.cx), half: lobbyHalf, y0: A.yFoot - 1, y1: A.yFoot + A.lobby.height }, { a: topA, half: passHalf, y0: A.yTop - 0.02, y1: A.yTop + A.passage.height }];
  for (let t = 0; t < turns; t++) {
    const y0 = A.yFoot + t * PITCH, y1 = Math.min(ROOF, y0 + PITCH), mid = (y0 + y1) / 2;
    const near = lampY.map((y, i) => ({ i, d: Math.abs(y - mid) })).sort((p, q) => p.d - q.d).slice(0, 5).map((q) => q.i).sort((p, q) => p - q);
    const rig = createRig(`sealStair${t}`, near.map(lampOf), { env, ambient: [0.62, 0.45, 0.29], haze: [0.022, 0.015, 0.009, 0.012] }); rigs.push(rig);
    const b = new Bag();
    b.add(shaftWall(y0, y1, holes), wall, undefined, 'keep');
    // the part of the stair whose going lies in this turn
    const a0 = Math.max(FOOT_ARC[1], FOOT_ARC[1] + (y0 - A.yFoot) / (STEP.rise / STEP.turn)), a1 = Math.min(TOP_ARC[0], a0 + TAU);
    if (a1 > a0 + 0.01) {
      b.add(sweep(rect(-0.035, -0.24, 0.0, 0.05), helix(R0, a0, a1, 0), { closed: true, caps: true }), tint(F.rib, 0.9));
      b.add(sweep(bar(0.022, 10), helix(R0 + 0.01, a0, a1, 1.02), { closed: true, caps: true }), RESTORED ? S.brass : S.oldIron);
      for (const dy of [0.36, 0.69]) b.add(sweep(bar(0.0095, 6), helix(R0 + 0.01, a0, a1, dy), { closed: true, caps: true }), F.bare);
      const w0 = t === 0 ? a0 + 0.42 : a0; // the wall side starts past the lobby's opening
      b.add(sweep(bar(0.021, 10), helix(R1 - 0.09, w0, a1, 0.96), { closed: true, caps: true }), RESTORED ? S.brass : S.oldIron);
      b.add(sweep(rect(-0.012, 0, 0.004, 0.09), helix(R1, w0, a1, 1.42), { closed: true }), { ...dado, c: RESTORED ? [0.62, 0.4, 0.15] : [0.5, 0.43, 0.29] }); // painted line that shows the way up
      const n = Math.round((a1 - a0) / 0.3);
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, [x, z] = at(R0 + 0.01, a), y = stairY(a); b.add(rod([x, y - 0.05, z], [x, y + 1.01, z], i % 3 ? 0.0085 : 0.015, 8), i % 3 ? F.bare : F.rib); if (i % 4 === 0 && a >= w0) { const [p, q] = at(R1 - 0.09, a), [u, w] = at(R1, a); b.add(pipe([[u, y + 0.86, w], [p, y + 0.86, q], [p, y + 0.95, q]], 0.009, 0.04, 8), S.oldIron); } }
      const steps = new THREE.InstancedMesh(stepGeo, rig.material, Math.ceil((a1 - a0) / STEP.turn) + 1), m = new THREE.Matrix4(); let k = 0;
      for (let i = 0; i < STEPS; i++) { const a = FOOT_ARC[1] + (i + 0.5) * STEP.turn; if (a < a0 - 1e-6 || a >= a1 - 1e-6) continue; steps.setMatrixAt(k++, m.makeRotationY(-a).setPosition(A.cx, A.yFoot + (i + 1) * STEP.rise, A.cz)); }
      steps.count = k; steps.name = 'sealStairSteps'; steps.computeBoundingSphere(); group.add(steps);
    }
    // cast rings where the lifts of concrete meet, conduit and a pair of riser pipes on the wall
    const ring = (y: number): Frame[] => Array.from({ length: 61 }, (_, i) => { const a = (i / 60) * TAU, [x, z] = at(R1, a); return { o: v3(x, y, z), a: v3(-Math.cos(a), 0, -Math.sin(a)), b: v3(0, 1, 0) }; });
    if (t > 0) b.add(sweep(rect(-0.02, -0.09, 0.035, 0.09), ring(y0), { closed: true }), S.concreteDark);
    for (const [a, r, s] of [[2.35, 0.055, S.enamelRed], [2.43, 0.034, S.galv], [2.49, 0.02, S.galv]] as const) { const [x, z] = at(R1 - 0.09, a); b.add(rod([x, y0, z], [x, y1, z], r, 14), s); for (const y of [y0 + 1.2, y0 + 4.1]) b.add(turn([[r * 1.02, -0.02], [r * 1.5, -0.02], [r * 1.5, 0.02], [r * 1.02, 0.02]], 14), F.rib, T(x, y, z)); }
    add(b, rig, `sealStairTurn${t}`);
    await pause();
  }
  // ---- lamps and their cable
  {
    const b = new Bag();
    b.add(rod([A.cx, lampY[0]!, A.cz], [A.cx, ROOF, A.cz], 0.011, 8), S.rubber);
    for (const y of lampY) {
      const m = T(A.cx, y, A.cz);
      b.add(turn([[0.03, 0.12], [0.05, 0.1], [0.058, 0.03], [0.05, 0.02]], 20), F.rib, m); b.add(turn([[0.2, 0.0], [0.15, 0.07], [0.06, 0.11], [0.055, 0.105], [0.145, 0.062], [0.192, -0.004]], 32), RESTORED ? S.brass : S.enamelGreen, m);
      b.add(turn([[0, -0.17], [0.04, -0.155], [0.056, -0.1], [0.05, -0.03], [0.035, 0.03]], 18), { c: [1, 0.68, 0.36], r: 0.3, m: 0, e: 5 }, m);
      for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.085, 0.0045, 6, 22).scale(1, 1.35, 1).rotateY((i * Math.PI) / 4).translate(0, -0.085, 0), F.bare, m);
    }
    add(b, rigs[0]!, 'sealStairLamps');
  }
  // ---- foot: floor of the shaft, landing, lobby
  const foot = createRig('sealStairFoot', [lampOf(0), { a: [(A.lobby.xMin + A.lobby.xMax) / 2, A.yFoot + 2.2, FOOT_DOOR_Z + 0.75], color: AMBER, power: 5, reach: 5 }, { a: [(A.lobby.xMin + A.lobby.xMax) / 2, A.yFoot + 2.25, FOOT_DOOR_Z - 0.42], color: AMBER, power: 2.4, reach: 3 }, lampOf(1)], { env, ambient: [0.62, 0.45, 0.29] });
  const wickets: Array<[WicketView, 'stairTop' | 'stairFoot']> = [];
  {
    const L = A.lobby, b = new Bag(), y = A.yFoot, xm = (L.xMin + L.xMax) / 2, zi = A.cz - Math.sqrt(R1 ** 2 - (Math.abs(xm - A.cx) + (L.xMax - L.xMin) / 2) ** 2) + 0.35, h = L.height, z0 = L.zMin + 0.02;
    b.add(turn([[0, -0.1], [R1 + 0.05, -0.1], [R1 + 0.05, 0], [0, 0]], 60), S.screed, T(A.cx, y, A.cz));
    b.add(block(L.xMin, y - 0.12, z0, L.xMax, y, zi, 0.003), S.screed);
    b.add(turn([[0.5, 0], [0.62, 0.0], [0.62, 0.12], [0.5, 0.12]], 40), S.concreteDark, T(A.cx, y, A.cz)); // sump kerb under the well
    b.add(plate([...Array.from({ length: 24 }, (_, i): P2 => [0.5 * Math.cos((i / 24) * TAU), 0.5 * Math.sin((i / 24) * TAU)])], 0.02, 0.003, Array.from({ length: 7 }, (_, i) => rect(-0.36, -0.36 + i * 0.105, 0.36, -0.31 + i * 0.105))).rotateX(-Math.PI / 2), S.galv, T(A.cx, y + 0.08, A.cz));
    const w = (x: number, ry: number): void => { const g = new THREE.PlaneGeometry(zi - z0, h).translate(0, h / 2, 0); b.add(g, wall, T(x, y, (z0 + zi) / 2, ry)); b.add(new THREE.PlaneGeometry(zi - z0, 1.2).translate(0, 0.6, 0.003), dado, T(x, y, (z0 + zi) / 2, ry)); };
    w(L.xMin, Math.PI / 2); w(L.xMax, -Math.PI / 2);
    b.add(new THREE.PlaneGeometry(L.xMax - L.xMin, zi - z0).rotateX(Math.PI / 2), S.ceiling, T(xm, y + h, (z0 + zi) / 2));
    // wall of plate with the wicket in it
    const p = WICKETS.find((q) => q.id === 'stairFoot')!, M = wicketFrame(p), hw = (L.xMax - L.xMin) / 2, d = 0.12;
    b.add(plate(rect(-hw, 0, hw, h), 2 * d, 0.006, [opening()]), F.body, M.clone().multiply(T(0, 0, -d)));
    for (const s of [0, 1]) { const m = M.clone().multiply(T(0, 0, s ? -d : d, s ? Math.PI : 0)); for (const q of [-1, 1]) b.add(block(q * (hw - 0.06) - 0.05, 0.05, 0, q * (hw - 0.06) + 0.05, h - 0.03, 0.05, 0.01), F.rib, m); b.add(block(-hw + 0.02, h - 0.3, 0, hw - 0.02, h - 0.18, 0.05, 0.01), F.rib, m); stripes(b, -hw + 0.12, 0.02, 2 * hw - 0.24, 0.06, m, 0.004, 0.18); }
    seat(b, M, -d, d);
    for (const z of [FOOT_DOOR_Z + 0.75, FOOT_DOOR_Z - 0.42]) lamp(b, T(xm, y + h - 0.02, z, 0, Math.PI / 2));
    add(b, foot, 'sealStairLobby');
    await pause();
    const v = wicketView(p, -d, foot, renderer, ['ESCAPE STAIR', 'TO THE GARDEN']); group.add(v.group); wickets.push([v, 'stairFoot']);
  }
  await pause();
  // ---- top landing and passage
  const OUT = passageAt(TOP_DOOR_R - 1.7); // the glow of the Threshold on the door's outer face
  const topLamps = [0.12, 0.5, 0.88].map((t) => passageAt(TOP_DOOR_R + 0.5 + t * (PASSAGE.to - TOP_DOOR_R)));
  const top = createRig('sealStairTop', [...topLamps.map(([x, z]): Lamp => ({ a: [x, A.yTop + 2.12, z], color: LAMP, power: 7, reach: 8 })), lampOf(lampY.length - 1), { a: [OUT[0], A.yTop + 2.0, OUT[1]], color: [1, 0.86, 0.66], power: 15, reach: 5 }], { env, ambient: [0.62, 0.45, 0.29], haze: [0.022, 0.015, 0.009, 0.012] });
  {
    const b = new Bag(), y = A.yTop, hw = A.passage.half, h = A.passage.height, r0 = PASSAGE.from - 0.02, r1 = PASSAGE.to + 0.12, len = r1 - r0, [mx, mz] = passageAt((r0 + r1) / 2), M = T(mx, y, mz, Math.atan2(Math.cos(A.azimuth), Math.sin(A.azimuth))); // +z away from the Threshold
    b.add(block(-hw, -0.12, -len / 2, hw, 0, len / 2, 0.003), S.screed, M);
    for (const s of [-1, 1]) { b.add(new THREE.PlaneGeometry(len, h).translate(0, h / 2, 0), wall, M.clone().multiply(T(s * hw, 0, 0, (-s * Math.PI) / 2))); b.add(new THREE.PlaneGeometry(len, 1.2).translate(0, 0.6, 0.003), dado, M.clone().multiply(T(s * hw, 0, 0, (-s * Math.PI) / 2))); b.add(rod([s * (hw - 0.07), 0.95, -len / 2 + 0.5], [s * (hw - 0.07), 0.95, len / 2 - 0.1], 0.019, 12), RESTORED ? S.brass : S.oldIron, M); }
    b.add(new THREE.PlaneGeometry(2 * hw, len).rotateX(Math.PI / 2), S.ceiling, M.clone().multiply(T(0, h, 0)));
    for (let i = 1; i < 6; i++) b.add(block(-hw, h - 0.16, -len / 2 + (len * i) / 6 - 0.09, hw, h, -len / 2 + (len * i) / 6 + 0.09, 0.01), S.concreteDark, M);
    b.add(rod([-hw + 0.2, h - 0.2, -len / 2 + 0.4], [-hw + 0.2, h - 0.2, len / 2], 0.05, 14), S.enamelRed, M); b.add(rod([-hw + 0.34, h - 0.2, -len / 2 + 0.4], [-hw + 0.34, h - 0.2, len / 2], 0.02, 10), S.galv, M);
    for (const [x, z] of topLamps) lamp(b, T(x, y + h - 0.02, z, 0, Math.PI / 2));
    // landing: the plate between the last step and the passage, roof of the shaft, guard across the well
    const land: P2[] = []; const n = 16, a0 = TOP_ARC[0] - 0.02, a1 = TOP_ARC[1] + 0.12; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; land.push([(R1 + 0.05) * Math.cos(a), -(R1 + 0.05) * Math.sin(a)]); } for (let i = n; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / n; land.push([R0 * Math.cos(a), -R0 * Math.sin(a)]); }
    b.add(plate(land, 0.1, 0.008).rotateX(-Math.PI / 2).translate(0, -0.1, 0), F.rib, T(A.cx, y, A.cz));
    const rail = (dy: number, r: number, s: Surf): void => { const fr = Array.from({ length: 13 }, (_, i): Frame => { const a = a0 + ((a1 - a0) * i) / 12, [x, z] = at(R0 + 0.01, a); return { o: v3(x, y + dy, z), a: v3(Math.cos(a), 0, Math.sin(a)), b: v3(0, 1, 0) }; }); b.add(sweep(bar(r), fr, { closed: true, caps: true }), s); const p = at(R0 + 0.01, a1), q = at(R1, a1); b.add(rod([p[0], y + dy, p[1]], [q[0], y + dy, q[1]], r, 10), s); };
    rail(1.02, 0.022, RESTORED ? S.brass : S.oldIron); rail(0.36, 0.0095, F.bare); rail(0.69, 0.0095, F.bare);
    for (let i = 0; i <= 5; i++) { const [x, z] = at(R0 + 0.01, a0 + ((a1 - a0) * i) / 5); b.add(rod([x, y - 0.05, z], [x, y + 1.01, z], 0.013, 8), F.rib); } for (const t of [0.35, 0.7]) { const p = at(R0 + (R1 - R0) * t, a1); b.add(rod([p[0], y - 0.05, p[1]], [p[0], y + 1.01, p[1]], 0.013, 8), F.rib); }
    b.add(turn([[0, 0], [R1 + 0.05, 0]], 60).rotateX(Math.PI), S.ceiling, T(A.cx, ROOF, A.cz));
    // doorway: a steel wall in the thickness of the drum, its casing standing round the opening in the glowing panels
    const p = WICKETS.find((q) => q.id === 'stairTop')!, m = wicketFrame(p), d = 0.12, dh = A.door.height + 0.12;
    b.add(plate(rect(-hw - 0.02, 0, hw + 0.02, h), 2 * d, 0.006, [opening()]), F.body, m.clone().multiply(T(0, 0, -d)));
    for (const s of [-1, 1]) for (const q of [0, 1]) b.add(block(s * (hw - 0.09) - 0.05, 0.04, q ? d : -d - 0.05, s * (hw - 0.09) + 0.05, h - 0.04, q ? d + 0.05 : -d, 0.01), F.rib, m);
    stripes(b, -hw + 0.16, 0.02, 2 * hw - 0.32, 0.06, m.clone().multiply(T(0, 0, -d, Math.PI)), 0.004, 0.18);
    seat(b, m, -d, d);
    const jw = A.door.half, jam: P2[] = [[-jw - 0.09, 0], [-jw, 0], [-jw, dh - 0.12], [jw, dh - 0.12], [jw, 0], [jw + 0.09, 0], [jw + 0.09, dh], [-jw - 0.09, dh]];
    b.add(plate(jam, 0.42, 0.012), RESTORED ? { c: [0.62, 0.58, 0.5], r: 0.42, m: 0, p: 4 } : F.rib, m.clone().multiply(T(0, 0, d)));
    add(b, top, 'sealStairPassage');
    await pause();
    const v = wicketView(p, -d, top, renderer, ['ESCAPE STAIR', 'TO THE THRESHOLD']); group.add(v.group); wickets.push([v, 'stairTop']);
    // ---- lettering
    const pr = new PrintSheet(1024, renderer), INK = RESTORED ? '#d9bd84' : '#d9ceb0';
    const sign = (w: number, hh: number, mm: THREE.Matrix4, a: string, c: string): void => pr.put(w, hh, 300, mm, (g, W, H) => { drawEmblem(g, H * 0.5, H * 0.5, H * 0.4, INK); text(g, a, H * 1.05, H * 0.36, H * 0.32, INK, { align: 'left', max: W - H * 1.1 }); text(g, c, H * 1.05, H * 0.72, H * 0.2, INK, { align: 'left', weight: 500, max: W - H * 1.1 }); wear(g, W, H, 0.8); }, { r: 0.8 });
    sign(1.7, 0.42, M.clone().multiply(T(-hw + 0.006, 1.62, 0, Math.PI / 2)), 'ESCAPE STAIR', `${STEPS} steps down to the garden`);
    sign(1.7, 0.42, M.clone().multiply(T(hw - 0.006, 1.62, -3.0, -Math.PI / 2)), 'THRESHOLD', '\u221230 m   mind the sill');
    const pm = new THREE.Mesh(pr.bag.geometry(), top.print(pr.texture)); pm.name = 'sealStairPrint'; group.add(pm);
  }
  group.traverse((o) => { o.userData.noShadow = true; o.userData.noCapture = true; });
  const inShaft = (e: THREE.Vector3): boolean => (Math.hypot(e.x - A.cx, e.z - A.cz) < R1 + 0.05 && e.y > A.yFoot - 0.2 && e.y < ROOF)
    || (Math.abs(e.x - (A.lobby.xMin + A.lobby.xMax) / 2) < 0.97 && e.z > FOOT_DOOR_Z + 0.1 && e.z < A.cz && e.y < A.yFoot + A.lobby.height && e.y > A.yFoot - 0.2)
    || (e.y > A.yTop && e.y < A.yTop + A.passage.height && passageLocal(e) !== null);
  return {
    group,
    enclosed: (e) => inShaft(e) && shelter.seal.wickets.stairTop.swing01 === 0 && shelter.seal.wickets.stairFoot.swing01 === 0,
    update(lampsOn) {
      for (const [v, id] of wickets) v.update(shelter.seal.wickets[id]);
      foot.set(1, 0.35 + 0.65 * lampsOn); foot.set(2, 0.35 + 0.65 * lampsOn);
    },
  };
}
/** Distance along the passage for a point inside it (null outside). */
function passageLocal(e: { x: number; z: number }): number | null {
  const c = Math.cos(A.azimuth), s = Math.sin(A.azimuth), dx = e.x - OCULUS.cx, dz = e.z - OCULUS.cz, along = dx * c + dz * s, across = Math.abs(-dx * s + dz * c);
  return along > TOP_DOOR_R + 0.1 && along < PASSAGE.to + 0.3 && across < A.passage.half ? along : null;
}
/** Bulkhead lamp on the xy plane of `m`, facing +z. */
function lamp(b: Bag, m: THREE.Matrix4): void {
  b.add(turn([[0, 0], [0.105, 0], [0.112, 0.012], [0.112, 0.03], [0.095, 0.042], [0, 0.045]], 28).rotateX(Math.PI / 2), F.rib, m);
  b.add(turn([[0.085, 0.04], [0.083, 0.07], [0.06, 0.1], [0, 0.108]], 24).rotateX(Math.PI / 2), { c: [1, 0.66, 0.34], r: 0.3, m: 0, e: 3.6 }, m);
  for (let q = 0; q < 3; q++) b.add(new THREE.TorusGeometry(0.095, 0.0045, 6, 20, Math.PI).rotateX(Math.PI / 2).rotateZ((q * Math.PI) / 3).translate(0, 0, 0.02), F.bare, m);
}
