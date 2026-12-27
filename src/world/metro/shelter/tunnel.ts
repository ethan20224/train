import * as THREE from 'three';
import { SEAL, SHELTER } from '../../../layoutMetro';
import { sweep, v3, type Frame, type P2 } from '../../concourse/geo';
import { Bag, PAT, S, T, block, pipe, plate, rect, rod, tint, turn, type Surf } from './bag';
import { shelter } from './control';
import { AMBER, OIL, createRig, type Lamp, type Rig } from './light';
import { FLIGHTS_OLD, LANDINGS_OLD, type Flight, type Landing } from './plan';
import { PrintSheet, drawEmblem, text, wear } from './print';

/**
 * The old service way (spec 7.7, 7.10): a 1910 brick tunnel from the Ghost Station's iron door down through the rock to the command gallery.
 * Five straight stair flights round square, domed landings; worn stone steps, a wrought handrail, conduit and a few old bulkhead lamps.
 * Each piece is its own mesh with its own nearby lamps, so light never leaks between flights stacked in the rock.
 */
const W = SHELTER.way, M = SHELTER.mouth, L = W.landing;
type P3 = readonly [number, number, number];

/** Vault outline (lateral, height), left foot over the crown to the right foot: normals face in. */
function vault(half: number, spring: number, crown: number, seg = 18): P2[] {
  const p: P2[] = [[-half, -0.35], [-half, spring]];
  for (let i = 1; i < seg; i++) { const a = Math.PI - (Math.PI * i) / seg; p.push([half * Math.cos(a), spring + (crown - spring) * Math.sin(a)]); }
  return [...p, [half, spring], [half, -0.35]];
}
const PROFILE = vault(W.half, W.spring, W.crown);
const frames = (axis: 'x' | 'z', across: number, pts: ReadonlyArray<readonly [number, number]>): Frame[] => pts.map(([s, y]) => (axis === 'x'
  ? { o: v3(s, y, across), a: v3(0, 0, 1), b: v3(0, 1, 0) } : { o: v3(across, y, s), a: v3(1, 0, 0), b: v3(0, 1, 0) }));

const LAMP = { power: 15, reach: 12 };
/** Lamp level per position: a few have aged. */
const LEVEL = [1, 0.85, 1, 0.7, 0.95, 1, 0.6, 1, 0.9, 1, 1] as const;

export interface TunnelBuild { group: THREE.Group; rigs: Rig[]; update(): void }

export function buildTunnel(renderer: THREE.WebGLRenderer, env: THREE.Texture): TunnelBuild {
  const group = new THREE.Group();
  group.name = 'shelterTunnel';
  const rigs: Rig[] = [];
  let entry: Rig | null = null;
  const prints = new PrintSheet(1024, renderer);

  // lamps in walking order: landing 0, flight 0, landing 1, ... ; flights hang theirs on the wall opposite the handrail
  const lampAt: P3[] = [], lampWall: P3[] = [];
  LANDINGS_OLD.forEach((l, i) => {
    // on a wall without an opening
    const side = (['e', 'n', 'w', 's'] as const).find((q) => !l.open.includes(q))!, d: P3 = side === 'e' ? [1, 0, 0] : side === 'w' ? [-1, 0, 0] : side === 'n' ? [0, 0, 1] : [0, 0, -1];
    lampWall.push(d); lampAt.push([l.x + d[0] * (L - 0.2), l.y + 2.12, l.z + d[2] * (L - 0.2)]);
    const f = FLIGHTS_OLD[i];
    if (!f) return;
    const s = (f.from + f.to) / 2, y = (f.yFrom + f.yTo) / 2 + 1.95, w: P3 = f.axis === 'x' ? [0, 0, 1] : [1, 0, 0];
    lampWall.push(w); lampAt.push(f.axis === 'x' ? [s, y, f.across + W.half - 0.2] : [f.across + W.half - 0.2, y, s]);
  });
  const lampsFor = (k: number): Lamp[] => [k - 1, k, k + 1].filter((i) => i >= 0 && i < lampAt.length).map((i) => ({ a: lampAt[i]!.map((v, n) => v - lampWall[i]![n]! * 0.1) as unknown as P3, color: OIL, power: LAMP.power * LEVEL[i % LEVEL.length]!, reach: LAMP.reach }));
  const piece = (name: string, k: number, bag: Bag, extra: readonly Lamp[] = []): Rig => {
    const rig = createRig(`shelter_${name}`, [...lampsFor(k), ...extra], { env, ambient: [0.8, 0.46, 0.21], haze: [0.03, 0.017, 0.008, 0.02] });
    const m = new THREE.Mesh(bag.geometry(), rig.material);
    m.name = `shelter_${name}`;
    m.userData.noShadow = true;
    group.add(m); rigs.push(rig);
    return rig;
  };

  // ---- entry: a low concrete throat behind the iron door, then the brick vault
  {
    const b = new Bag(), z0 = M[2], z1 = z0 + 1.0, n = LANDINGS_OLD[0]!, h = SHELTER.mouthHalf, Y = M[1];
    const conc: Surf = { c: [0.2, 0.18, 0.15], r: 0.92, m: 0, p: PAT.tread };
    b.add(sweep([[-h, 0], [-h, SHELTER.mouthH], [h, SHELTER.mouthH], [h, 0]], frames('z', M[0], [[z0, Y], [z1, Y]])), conc, undefined, 'keep');
    b.add(plate([...PROFILE.map(([x, y]): P2 => [x, Math.max(y, -0.02)])], 0.12, 0, [rect(-h, 0, h, SHELTER.mouthH)]), S.brick, T(M[0], Y, z1));
    b.add(block(M[0] - 1.3, Y - 0.12, z0, M[0] + 1.3, Y, n.z - L + 0.02, 0.004), S.tread);
    b.add(sweep(PROFILE, frames('z', M[0], [[z1 + 0.1, Y], [n.z - L, Y]])), S.brick, undefined, 'keep');
    furniture(b, { axis: 'z', across: M[0], from: z1 + 0.2, to: n.z - L, yFrom: Y, yTo: Y }, false);
    // the amber lamps over the blast door (seal/tunnelDoor.ts) light the brick on either side of it
    entry = piece('entry', 0, b, [-1, 1].map((s): Lamp => ({ a: [M[0], M[1] + W.crown - 0.2, SEAL.tunnel.z + s * (SEAL.tunnel.thick / 2 + 0.32)], color: AMBER, power: 7, reach: 6 })));
  }
  // ---- flights
  FLIGHTS_OLD.forEach((f, i) => {
    const b = new Bag(), sg = Math.sign(f.to - f.from), len = Math.abs(f.to - f.from), rise = (f.yFrom - f.yTo) / W.steps, tread = len / W.steps;
    b.add(sweep(PROFILE, frames(f.axis, f.across, [[f.from, f.yFrom], [f.to, f.yTo]])), S.brick, undefined, 'keep');
    // stair: one nosed, slightly worn step after another, in the (run, height) plane, pushed across the tunnel
    const pts: P2[] = [[0, -0.6]];
    for (let k = 0; k < W.steps; k++) {
      const y = -rise * (k + 0.5), s = k * tread;
      pts.push([s, y], [s + tread - 0.012 + 0.022, y], [s + tread + 0.022, y - 0.014], [s + tread + 0.018, y - 0.04], [s + tread, y - 0.05]);
    }
    pts.push([len, -rise * W.steps - 0.5]);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 2 * W.half + 0.1, bevelEnabled: false }).translate(0, 0, -W.half - 0.05);
    const m = f.axis === 'x' ? new THREE.Matrix4().makeRotationY(sg > 0 ? 0 : Math.PI).setPosition(f.from, f.yFrom, f.across) : new THREE.Matrix4().makeRotationY(sg > 0 ? -Math.PI / 2 : Math.PI / 2).setPosition(f.across, f.yFrom, f.from);
    b.add(g, S.tread, m);
    furniture(b, f, true);
    piece(`flight${i}`, i * 2 + 1, b);
  });
  // ---- landings
  LANDINGS_OLD.forEach((l, i) => { const b = new Bag(); landing(b, l); piece(`landing${i}`, i * 2, b); });
  // ---- lamps
  lampAt.forEach((p, i) => {
    const b = new Bag(), d = lampWall[i]!, m = T(p[0] + d[0] * 0.2, p[1], p[2] + d[2] * 0.2, Math.atan2(-d[0], -d[2])), k = LEVEL[i % LEVEL.length]!;
    b.add(turn([[0, 0], [0.105, 0], [0.112, 0.012], [0.112, 0.03], [0.098, 0.042], [0.08, 0.05], [0, 0.05]], 28).rotateX(Math.PI / 2), S.oldIron, m);
    b.add(turn([[0.078, 0.045], [0.08, 0.09], [0.068, 0.145], [0.04, 0.176], [0, 0.186]], 24).rotateX(Math.PI / 2), { c: [1, 0.55, 0.22], r: 0.3, m: 0, e: 1.5 * k }, m);
    for (let q = 0; q < 4; q++) b.add(new THREE.TorusGeometry(0.115, 0.0055, 6, 20, Math.PI).scale(0.8, 1.65, 1).rotateX(Math.PI / 2).rotateZ((q * Math.PI) / 4).translate(0, 0, 0.02), S.brass, m);
    b.add(new THREE.TorusGeometry(0.086, 0.006, 6, 28).translate(0, 0, 0.115), S.brass, m);
    b.add(rod([0, 0.1, 0.02], [0, 0.5, 0.012], 0.011, 8), S.oldIron, m);
    piece(`lamp${i}`, i, b);
  });
  // ---- lettering
  const paint = (l: Landing, dx: number, dz: number, ry: number, w: number, h: number, draw: (g: CanvasRenderingContext2D, W2: number, H2: number) => void): void => prints.put(w, h, 300, T(l.x + dx, l.y + 1.62, l.z + dz, ry), draw, { r: 0.8 });
  const sign = (line: string, sub: string, arrow: string) => (g: CanvasRenderingContext2D, w: number, h: number): void => {
    drawEmblem(g, h * 0.5, h * 0.5, h * 0.4, '#d9ceb0');
    text(g, line, h * 1.05, h * 0.36, h * 0.3, '#d9ceb0', { align: 'left', max: w - h * 1.1 });
    text(g, `${sub}  ${arrow}`, h * 1.05, h * 0.72, h * 0.19, '#d9ceb0', { align: 'left', weight: 500, max: w - h * 1.1 });
    wear(g, w, h, 1.1);
  };
  paint(LANDINGS_OLD[1]!, -L + 0.006, 0, Math.PI / 2, 1.9, 0.52, sign('SHELTER', 'COMMAND GALLERY', '\u2193'));
  paint(LANDINGS_OLD[3]!, L - 0.006, 0, -Math.PI / 2, 1.9, 0.52, sign('KEEP RIGHT', 'NO LAMPS TO BE MOVED', ''));
  paint(LANDINGS_OLD[5]!, -L + 0.006, 0.1, Math.PI / 2, 1.9, 0.52, sign('COMMAND GALLERY', 'AUTHORISED HANDS ONLY', '\u2192'));
  // letters take the light of the landing lamp nearest to each: three lamps, one per lettered wall
  const prRig = createRig('shelter_tunnelPrint', [2, 6, 10].map((k): Lamp => ({ a: lampAt[k]!, color: OIL, power: LAMP.power, reach: 6 })), { env, ambient: [0.8, 0.46, 0.21] });
  const pm = new THREE.Mesh(prints.bag.geometry(), prRig.print(prints.texture));
  pm.name = 'shelter_tunnelPrint'; pm.userData.noShadow = true;
  group.add(pm); rigs.push(prRig);

  // ---- temporary end wall, gone once the Ghost Station is joined
  const cap = new Bag();
  cap.add(plate(rect(-SHELTER.mouthHalf - 0.05, -0.05, SHELTER.mouthHalf + 0.05, SHELTER.mouthH + 0.05), 0.05, 0), S.brickDark, T(M[0], M[1], M[2] - 0.05));
  piece('mouthCap', 0, cap);
  const capMesh = group.children[group.children.length - 1]!;
  // bulkhead in the mouth of the Deep Way, there only until the rooms beyond it are built (refuge.ts)
  const shut = new Bag(), last = LANDINGS_OLD[LANDINGS_OLD.length - 1]!, at = T(last.x, last.y, last.z + L + 0.03, Math.PI);
  shut.add(plate(PROFILE.map(([x, y]): P2 => [x, Math.max(y, 0)]), 0.05, 0.004), S.greySteel, at);
  for (const y of [0.3, 1.05, 1.8]) { shut.add(block(-W.half + 0.05, y - 0.06, 0.05, W.half - 0.05, y + 0.06, 0.075, 0.006), S.greySteel, at); for (let i = 0; i < 12; i++) shut.add(rod([-1 + i * 0.182, y, 0.075], [-1 + i * 0.182, y, 0.085], 0.013, 8), tint(S.greySteel, 1.4), at); }
  piece('deepWayShut', 10, shut);
  const shutMesh = group.children[group.children.length - 1]!;

  return { group, rigs, update: () => { capMesh.visible = !shelter.ghostLink; shutMesh.visible = !shelter.wayBuilt; const a = Math.max(shelter.state.lamps01, shelter.state.tunnelDoor01 > 0 ? 0.55 : 0); entry?.set(2, a); entry?.set(3, a); } };
}

/** Handrail, conduit and stiffening rings of a run. */
function furniture(b: Bag, f: Flight, rail: boolean): void {
  const len = Math.abs(f.to - f.from), sg = Math.sign(f.to - f.from), at = (t: number, lat: number, h: number): P3 => {
    const s = f.from + sg * len * t, y = f.yFrom + (f.yTo - f.yFrom) * t + h;
    return f.axis === 'x' ? [s, y, f.across + lat] : [f.across + lat, y, s];
  };
  // brick rings, a hand's breadth proud
  const n = Math.round(len / 2.9);
  const ring = vault(W.half - 0.07, W.spring, W.crown - 0.07);
  for (let i = 1; i < n; i++) {
    const s = f.from + sg * (len * i) / n, y = f.yFrom + ((f.yTo - f.yFrom) * i) / n, k = (f.yTo - f.yFrom) / (f.to - f.from), hw = 0.17;
    b.add(sweep(ring, frames(f.axis, f.across, [[s - hw, y - k * hw], [s + hw, y + k * hw]])), S.brickDark, undefined, 'keep');
    for (const e of [-1, 1]) { // ring edges
      const g = plate([...ring, ...[...vault(W.half + 0.02, W.spring, W.crown + 0.02)].reverse()], 0.004, 0), q = s + e * hw;
      b.add(g, tint(S.brickDark, 0.8), f.axis === 'x' ? T(q, y + k * e * hw, f.across, Math.PI / 2) : T(f.across, y + k * e * hw, q));
    }
  }
  const lat = W.half - 0.05;
  b.add(rod(at(0, lat, 2.02), at(1, lat, 2.02), 0.017, 10), S.oldIron); // conduit on the lamp side
  if (!rail) return;
  const r = -(W.half - 0.095);
  b.add(rod(at(-0.01, r, 0.96), at(1.01, r, 0.96), 0.021, 12), tint(S.brass, 0.62));
  for (let i = 0; i <= 6; i++) {
    const t = 0.03 + (0.94 * i) / 6, a = at(t, r, 0.94), w = at(t, -W.half, 0.86);
    b.add(pipe([w, [a[0], w[1], a[2]] as P3, a], 0.0095, 0.04, 8), S.oldIron);
  }
}

/** Square brick chamber with a shallow pillow dome and stone-dressed openings. */
function landing(b: Bag, l: Landing): void {
  const H = 2.72, R = 0.5, door = l.open.includes('n') && l.y < -30 ? SHELTER.gallery.door : null; // the last landing: gallery door to the south, Deep Way to the north
  const arch = (g: number): P2[] => [...vault(W.half + g, W.spring, W.crown + g, 18)].map(([x, y]): P2 => [x, Math.max(0, y)]);
  for (const side of ['n', 's', 'e', 'w'] as const) {
    const ry = side === 'n' ? Math.PI : side === 's' ? 0 : side === 'e' ? -Math.PI / 2 : Math.PI / 2; // local +z faces the room
    const m = T(l.x + (side === 'e' ? L : side === 'w' ? -L : 0), l.y, l.z + (side === 'n' ? L : side === 's' ? -L : 0), ry), open = l.open.includes(side);
    const isDoor = open && side === 's' && door;
    const shape = new THREE.Shape(rect(-L, -0.05, L, H).map(([x, y]) => new THREE.Vector2(x, y)));
    if (open) shape.holes.push(new THREE.Path((isDoor ? rect(door.x - l.x - door.half, 0, door.x - l.x + door.half, door.height) : arch(0)).map(([x, y]) => new THREE.Vector2(x, y))));
    b.add(new THREE.ShapeGeometry(shape), S.brick, m, 'keep');
    if (open && !isDoor) b.add(plate([...arch(0.19), ...[...arch(0)].reverse()], 0.055, 0.008), tint(S.tread, 0.92), m);
    if (!open) b.add(block(-L, 0, 0, L, 0.16, 0.035, 0.008), S.tread, m); // plinth
  }
  // dome
  const N = 12, dome = new THREE.PlaneGeometry(2 * L, 2 * L, N, N).rotateX(Math.PI / 2), p = dome.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, H + R * (1 - (p.getX(i) / L) ** 2) * (1 - (p.getZ(i) / L) ** 2));
  dome.computeVertexNormals();
  b.add(dome, S.brick, T(l.x, l.y, l.z));
  b.add(block(-L, -0.14, -L, L, 0, L, 0.004), S.tread, T(l.x, l.y, l.z));
  // iron grate over the drain
  b.add(plate(rect(-0.2, -0.2, 0.2, 0.2), 0.012, 0.002, [0, 1, 2, 3, 4].map((k) => rect(-0.16, -0.17 + k * 0.07, 0.16, -0.13 + k * 0.07))).rotateX(-Math.PI / 2), S.oldIron, T(l.x, l.y + 0.002, l.z));
}
