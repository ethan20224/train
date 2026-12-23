import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GHOST_STATION as G, OCULUS, VOID } from '../../../layoutMetro';
import { archPath, sweep, v3, type Frame, type P2 } from '../../concourse/geo';
import { PropBag, SURF, T, block, rod, slab, tint, turn } from './bag';
import { DOOR_DIR, EAST_X, PASSAGE_LINE, WEST_X, doorPoint } from './plan';
import { GRILLE_CUT, ccw } from './wallCuts';

/** The fabric of the station: vault, walls, floors, track bed, the splayed window behind the grille, the passage and the tunnel mouth. */
const { cx: CX, cz: CZ } = OCULUS;
const { axisX: AX, halfSpan: A, rise: B, springY: SY, zMin: Z0, zMax: Z1, y: Y } = G;
const vaultPt = (t: number, grow = 0): [number, number] => [AX + (A + grow) * Math.cos(t), SY + (B + grow) * Math.sin(t)];
/** Opening in the south wall that the grille's splay runs into. */
const WINDOW = { x0: 4.45, x1: 10.85, y0: -8.98, y1: -6.42 } as const;
const ARCH = { z: G.passage.bend[1], w: G.passage.half * 2, spring: Y + G.passage.wallH } as const;
const TUBE = { x: 4.65, r: 1.95, spring: -8.75 } as const;

class Quads {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = [];
  /** Quad in loop order facing `n`. */
  quad(p: readonly THREE.Vector3[], n: readonly THREE.Vector3[], t: ReadonlyArray<readonly [number, number]>): void {
    const c = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!));
    const idx = c.dot(n[0]!) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of idx) { this.pos.push(...p[i]!.toArray()); this.nor.push(...n[i]!.toArray()); this.uv.push(...t[i]!); }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
/** A shape in (run, y) placed on a vertical plane; uv = (run, height above the platform). `put` maps to world, `n` is the visible side. */
function wallFromShape(shape: THREE.Shape, put: (run: number, y: number) => THREE.Vector3, n: THREE.Vector3): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(shape, 24).toNonIndexed(), p = g.getAttribute('position'), uv = new Float32Array(p.count * 2), v = [v3(), v3(), v3()];
  for (let i = 0; i < p.count; i += 3) {
    const src = [0, 1, 2].map((k): [number, number] => [p.getX(i + k), p.getY(i + k)]);
    src.forEach(([r, y], k) => v[k]!.copy(put(r, y)));
    const flip = v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!)).dot(n) < 0;
    (flip ? [0, 2, 1] : [0, 1, 2]).forEach((k, j) => { p.setXYZ(i + j, v[k]!.x, v[k]!.y, v[k]!.z); uv.set([src[k]![0], src[k]![1] - Y], (i + j) * 2); });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const nor = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) nor.set([n.x, n.y, n.z], i * 3);
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

export function vaultGeometry(): THREE.BufferGeometry {
  const q = new Quads(), N = 56, bays = Math.round((Z1 - Z0) / G.bay);
  const arc: number[] = [0];
  for (let i = 1; i <= N; i++) { const a = vaultPt(((i - 1) / N) * Math.PI), b = vaultPt((i / N) * Math.PI); arc.push(arc[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const mid = arc[N]! / 2;
  const nrm = (t: number): THREE.Vector3 => v3(-Math.cos(t) / A, -Math.sin(t) / B, 0).normalize();
  for (let k = 0; k < bays; k++) for (let i = 0; i < N; i++) {
    const t0 = (i / N) * Math.PI, t1 = ((i + 1) / N) * Math.PI, [xa, ya] = vaultPt(t0), [xb, yb] = vaultPt(t1), z0 = Z0 + k * G.bay, z1 = z0 + G.bay;
    q.quad([v3(xa, ya, z0), v3(xb, yb, z0), v3(xb, yb, z1), v3(xa, ya, z1)], [nrm(t0), nrm(t1), nrm(t1), nrm(t0)], [[z0, arc[i]! - mid], [z0, arc[i + 1]! - mid], [z1, arc[i + 1]! - mid], [z1, arc[i]! - mid]]);
  }
  return q.build();
}

export function hallWalls(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rect = (a0: number, y0: number, a1: number, y1: number): THREE.Shape => new THREE.Shape([[a0, y0], [a1, y0], [a1, y1], [a0, y1]].map(([x, y]) => new THREE.Vector2(x, y)));
  const east = rect(Z0, Y, Z1, SY);
  east.holes.push(archPath(ARCH.z, Y, ARCH.spring, ARCH.w));
  parts.push(wallFromShape(east, (z, y) => v3(EAST_X, y, z), v3(-1, 0, 0)));
  parts.push(wallFromShape(rect(Z0, G.bedY, Z1, SY), (z, y) => v3(WEST_X, y, z), v3(1, 0, 0)));
  const end = (): THREE.Shape => {
    const s = new THREE.Shape();
    s.moveTo(WEST_X, G.bedY); s.lineTo(G.edgeX, G.bedY); s.lineTo(G.edgeX, Y); s.lineTo(EAST_X, Y);
    for (let i = 0; i <= 40; i++) { const [x, y] = vaultPt((i / 40) * Math.PI); s.lineTo(x, y); }
    s.closePath();
    return s;
  };
  const south = end();
  south.holes.push(new THREE.Path([[WINDOW.x0, WINDOW.y0], [WINDOW.x1, WINDOW.y0], [WINDOW.x1, WINDOW.y1], [WINDOW.x0, WINDOW.y1]].map(([x, y]) => new THREE.Vector2(x, y))));
  parts.push(wallFromShape(south, (x, y) => v3(x, y, Z0), v3(0, 0, 1)));
  const north = end(), t = G.tunnel;
  north.holes.push(archPath(TUBE.x, G.bedY + 0.001, TUBE.spring, TUBE.r * 2));
  north.holes.push(new THREE.Path([[t.x - t.half, Y + 0.001], [t.x + t.half, Y + 0.001], [t.x + t.half, Y + t.height], [t.x - t.half, Y + t.height]].map(([x, y]) => new THREE.Vector2(x, y))));
  parts.push(wallFromShape(north, (x, y) => v3(x, y, Z1), v3(0, 0, -1)));
  return mergeGeometries(parts, false)!;
}

/** Horizontal quad with uv = world (x, z). */
const flat = (x0: number, x1: number, z0: number, z1: number, y: number): THREE.BufferGeometry => {
  const q = new Quads(), up = v3(0, 1, 0);
  q.quad([v3(x0, y, z0), v3(x1, y, z0), v3(x1, y, z1), v3(x0, y, z1)], [up, up, up, up], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  return q.build();
};
/** Black behind every hairline between the station's parts (never the bright sky colour behind the world); open to the south, where the window is. */
export function backdrop(): THREE.BufferGeometry {
  const q = new Quads(), x0 = WEST_X - 0.3, x1 = EAST_X + 0.45, y0 = G.bedY - 0.2, y1 = SY + B + 0.3, z0 = Z0 + 0.01, z1 = Z1 + 3.7;
  const c = (x: number, y: number, z: number): THREE.Vector3 => v3(x, y, z), uv = [[0, 0], [0, 0], [0, 0], [0, 0]] as const;
  const face = (p: THREE.Vector3[], n: THREE.Vector3): void => q.quad(p, [n, n, n, n], uv);
  face([c(x0, y0, z0), c(x0, y1, z0), c(x0, y1, z1), c(x0, y0, z1)], v3(1, 0, 0)); face([c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1)], v3(0, 1, 0));
  face([c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1)], v3(0, -1, 0));
  // north face, open where the service tunnel runs through it
  const tx0 = G.tunnel.x - G.tunnel.half, tx1 = G.tunnel.x + G.tunnel.half, ty0 = Y - 0.05, ty1 = Y + G.tunnel.height + 0.05;
  for (const [a, b, lo, hi] of [[x0, tx0, y0, y1], [tx1, x1, y0, y1], [tx0, tx1, y0, ty0], [tx0, tx1, ty1, y1]] as const) face([c(a, lo, z1), c(b, lo, z1), c(b, hi, z1), c(a, hi, z1)], v3(0, 0, -1));
  face([c(x1, y0, 99.5), c(x1, y1, 99.5), c(x1, y1, z1), c(x1, y0, z1)], v3(-1, 0, 0));
  return q.build();
}
export const platformFloor = (): THREE.BufferGeometry => flat(G.edgeX + 0.42, EAST_X, Z0, Z1, Y);

/** Mitred frames along the passage line: `side` points to the walker's right (east), `at` is the centre line on the floor. */
function passageFrames(): Array<{ at: THREE.Vector3; side: THREE.Vector3; run: number }> {
  const L = PASSAGE_LINE, out: Array<{ at: THREE.Vector3; side: THREE.Vector3; run: number }> = [];
  let run = 0;
  L.forEach((p, i) => {
    const a = L[Math.max(0, i - 1)]!, b = L[Math.min(L.length - 1, i + 1)]!;
    const u = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize(), w = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
    const d0 = i === 0 ? w : u, d1 = i === L.length - 1 ? u : w, t = d0.clone().add(d1).normalize();
    const scale = 1 / Math.max(0.3, t.dot(d0));
    if (i) run += Math.hypot(p[0] - a[0], p[1] - a[1]);
    out.push({ at: v3(p[0], Y, p[1]), side: v3(t.y, 0, -t.x).multiplyScalar(scale), run });
  });
  return out;
}
export function passageLining(): { walls: THREE.BufferGeometry; floor: THREE.BufferGeometry } {
  const { half: H, wallH: W } = G.passage, N = 18;
  // cross-section from the left foot over the crown to the right foot: (side, height, tile height, inward normal)
  const prof: Array<{ s: number; y: number; v: number; ns: number; ny: number }> = [{ s: -H, y: 0, v: 0, ns: 1, ny: 0 }, { s: -H, y: W, v: W, ns: 1, ny: 0 }];
  for (let i = 0; i <= N; i++) { const t = Math.PI - (i / N) * Math.PI; prof.push({ s: H * Math.cos(t), y: W + H * Math.sin(t), v: W + H * Math.min(Math.PI - t, t), ns: -Math.cos(t), ny: -Math.sin(t) }); }
  prof.push({ s: H, y: W, v: W, ns: -1, ny: 0 }, { s: H, y: 0, v: 0, ns: -1, ny: 0 });
  const F = passageFrames(), q = new Quads(), fl = new Quads(), up = v3(0, 1, 0);
  const at = (f: (typeof F)[number], s: number, y: number): THREE.Vector3 => f.at.clone().addScaledVector(f.side, s).add(v3(0, y, 0));
  for (let k = 0; k + 1 < F.length; k++) {
    const a = F[k]!, b = F[k + 1]!, side = b.at.clone().sub(a.at).normalize(); side.set(side.z, 0, -side.x);
    for (let i = 0; i + 1 < prof.length; i++) {
      const p = prof[i]!, r = prof[i + 1]!;
      if (Math.hypot(p.s - r.s, p.y - r.y) < 1e-6) continue;
      const n = (c: typeof p): THREE.Vector3 => side.clone().multiplyScalar(c.ns).add(v3(0, c.ny, 0));
      const ends = [[a, p], [a, r], [b, r], [b, p]] as const;
      q.quad(ends.map(([f, c]) => at(f, c.s, c.y)), ends.map(([, c]) => n(c)), ends.map(([f, c]) => [a.run + (f.at.clone().addScaledVector(f.side, c.s).sub(a.at).dot(b.at.clone().sub(a.at).normalize())), c.v] as const));
    }
    const ps = [at(a, -H, 0), at(a, H, 0), at(b, H, 0), at(b, -H, 0)];
    fl.quad(ps, [up, up, up, up], ps.map((c) => [c.x, c.z] as const));
  }
  return { walls: q.build(), floor: fl.build() };
}

const boxFrames = (p0: THREE.Vector3, p1: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): Frame[] => [{ o: p0, a, b }, { o: p1, a, b }];

/** Ribs, mouldings, coping, track and the sealed ends. */
export function hallFabric(b: PropBag): void {
  // glazed terracotta ribs, block by block, at every bay line
  const RIB: P2[] = [[-0.17, -0.02], [-0.17, 0.05], [-0.13, 0.075], [-0.09, 0.12], [0.09, 0.12], [0.13, 0.075], [0.17, 0.05], [0.17, -0.02]];
  const N = 34, bays = Math.round((Z1 - Z0) / G.bay);
  b.stamp(Array.from({ length: bays + 1 }, (_, k) => T(0, 0, Z0 + k * G.bay)), (o) => {
    for (let i = 0; i < N; i++) {
      const g = 0.0004, fr = [i / N + g, (i + 1) / N - g].map((u): Frame => {
        const t = u * Math.PI, [x, y] = vaultPt(t);
        return { o: v3(x, y, 0), a: v3(0, 0, 1), b: v3(-Math.cos(t) / A, -Math.sin(t) / B, 0).normalize() };
      });
      o.add(sweep(ccw(RIB), fr, { closed: true, caps: true, smooth: 50 }), i % 2 ? SURF.glazeCream : tint(SURF.glazeCream, 0.86));
    }
    // corbel under each foot
    for (const s of [-1, 1]) {
      const m = T(AX + s * A, SY, 0, s > 0 ? Math.PI : 0);
      o.add(block(0, -0.06, -0.24, 0.17, 0.02, 0.24, 0.012), SURF.glazeGreen, m);
      o.add(block(0, -0.16, -0.2, 0.13, -0.06, 0.2, 0.02), SURF.glazeCream, m);
      o.add(block(0, -0.24, -0.15, 0.08, -0.16, 0.15, 0.02), SURF.glazeCream, m);
    }
  });
  // moulding along both springings and a skirting along the platform
  const CORN: P2[] = [[-0.09, 0], [-0.09, 0.03], [-0.05, 0.045], [-0.02, 0.085], [0.03, 0.1], [0.05, 0.1], [0.05, 0]];
  for (const s of [-1, 1]) {
    const x = AX + s * A, inn = v3(-s, 0, 0);
    b.add(sweep(ccw(CORN), boxFrames(v3(x, SY, Z0), v3(x, SY, Z1), v3(0, 1, 0), inn), { closed: true, smooth: 50 }), SURF.glazeGreen);
  }
  const skirt = (z0: number, z1: number): void => { b.add(block(EAST_X - 0.03, Y, z0, EAST_X + 0.05, Y + 0.13, z1, 0.012), SURF.stone); };
  skirt(Z0, ARCH.z - 1.02); skirt(ARCH.z + 1.02, Z1);
  // arch of the passage: stone voussoirs proud of the tile
  for (let i = 0; i < 13; i++) {
    const t0 = (i / 13) * Math.PI + 0.004, t1 = ((i + 1) / 13) * Math.PI - 0.004, r0 = G.passage.half - 0.005, r1 = r0 + 0.2;
    const s = new THREE.Shape([[r0, t0], [r1, t0], [r1, (t0 + t1) / 2], [r1, t1], [r0, t1], [r0, (t0 + t1) / 2]].map(([r, t]) => new THREE.Vector2(r! * Math.cos(t!), r! * Math.sin(t!))));
    b.add(new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false }), i === 6 ? tint(SURF.stone, 1.12) : SURF.stone, T(EAST_X + 0.045, ARCH.spring, ARCH.z, -Math.PI / 2));
  }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const z = ARCH.z + s * (G.passage.half + 0.095), h = (ARCH.spring - Y) / 4;
    b.add(block(EAST_X - 0.045, Y + k * h + 0.003, z - 0.1, EAST_X + 0.1, Y + (k + 1) * h - 0.003, z + 0.1, 0.01), SURF.stone);
  }
  // platform coping: worn slabs with the wartime blackout stripe, and the face below
  const n = 40, step = (Z1 - Z0) / n;
  for (let i = 0; i < n; i++) {
    const z = Z0 + i * step;
    b.add(block(G.edgeX - 0.07, Y - 0.09, z + 0.004, G.edgeX + 0.42, Y + 0.002, z + step - 0.004, 0.012), tint(SURF.stone, 0.92 + 0.14 * ((i * 7) % 5) / 5));
    if (i % 2 === 0) b.add(slab(G.edgeX - 0.072, Y - 0.07, z + 0.05, G.edgeX + 0.1, Y + 0.0035, z + step - 0.05), SURF.paint);
  }
  b.add(slab(G.edgeX, G.bedY, Z0, G.edgeX + 0.1, Y - 0.08, Z1), SURF.plaster);
  // track: bed, sleepers, rusted rails in chairs
  b.add(slab(WEST_X, G.bedY - 0.1, Z0, G.edgeX + 0.05, G.bedY, Z1 + 0.4), SURF.ballast);
  const sl = Math.floor((Z1 - Z0) / 0.68);
  for (let i = 0; i < sl; i++) b.add(slab(G.trackX - 1.2, G.bedY - 0.02, Z0 + 0.25 + i * 0.68, G.trackX + 1.2, G.bedY + 0.07, Z0 + 0.47 + i * 0.68), SURF.woodGrey);
  const RAIL: P2[] = [[-0.06, 0], [-0.06, 0.012], [-0.01, 0.025], [-0.01, 0.095], [-0.033, 0.105], [-0.033, 0.14], [0.033, 0.14], [0.033, 0.105], [0.01, 0.095], [0.01, 0.025], [0.06, 0.012], [0.06, 0]];
  for (const s of [-1, 1]) b.add(sweep(ccw(RAIL), boxFrames(v3(G.trackX + s * 0.7425, G.bedY + 0.07, Z0), v3(G.trackX + s * 0.7425, G.bedY + 0.07, Z1), v3(1, 0, 0), v3(0, 1, 0)), { closed: true }), SURF.rail);
  // running tunnel, bricked up when the line was sealed
  const course = 0.078, len = 0.232;
  for (let r = 0; G.bedY + r * course < TUBE.spring + TUBE.r; r++) {
    const y = G.bedY + r * course, h = y + course / 2 - TUBE.spring, half = h <= 0 ? TUBE.r : Math.sqrt(Math.max(0, TUBE.r ** 2 - h * h));
    for (let x = -Math.ceil(half / len) - 1; x <= half / len + 1; x++) {
      const x0 = Math.max(-half, (x + (r % 2) * 0.5) * len + 0.004), x1 = Math.min(half, (x + 1 + (r % 2) * 0.5) * len - 0.004);
      if (x1 - x0 < 0.03) continue;
      const k = 0.7 + 0.6 * Math.abs(Math.sin(x * 12.9 + r * 78.2)), out = 0.006 * Math.sin(x * 5.1 + r * 3.7);
      b.add(slab(TUBE.x + x0, y + 0.004, Z1 + 0.22 + out, TUBE.x + x1, y + course - 0.004, Z1 + 0.32), tint(SURF.brick, k));
    }
  }
  b.add(slab(TUBE.x - TUBE.r - 0.1, G.bedY, Z1 + 0.235, TUBE.x + TUBE.r + 0.1, TUBE.spring + TUBE.r + 0.1, Z1 + 0.3), SURF.plaster);
  const ring: Frame[] = Array.from({ length: 41 }, (_, i) => { const t = (i / 40) * Math.PI; return { o: v3(TUBE.x + TUBE.r * Math.cos(t), TUBE.spring + TUBE.r * Math.sin(t), Z1), a: v3(Math.cos(t), Math.sin(t), 0), b: v3(0, 0, -1) }; });
  const legs = (s: number, a: THREE.Vector3): Frame[] => boxFrames(v3(TUBE.x + s * TUBE.r, G.bedY, Z1), v3(TUBE.x + s * TUBE.r, TUBE.spring, Z1), a, v3(0, 0, -1));
  const PORTAL: P2[] = [[0, -0.32], [0, 0.05], [0.03, 0.08], [0.24, 0.08], [0.27, 0.05], [0.27, -0.02]];
  for (const fr of [ring, legs(1, v3(1, 0, 0)), legs(-1, v3(-1, 0, 0))]) b.add(sweep(ccw(PORTAL), fr, { closed: true }), SURF.stone);
  // skylights over the bays without a pendant: bronze frames, leaded panes painted black for the blackout
  b.stamp([1, 3, 5, 7, 9].map((k) => T(AX, SY + B - 0.035, Z0 + (k + 0.5) * G.bay)), (o) => {
    const el = (rx: number, rz: number, N2 = 48): Frame[] => Array.from({ length: N2 + 1 }, (_, i) => { const t = (i / N2) * Math.PI * 2; return { o: v3(rx * Math.cos(t), 0, rz * Math.sin(t)), a: v3(Math.cos(t) * rz, 0, Math.sin(t) * rx).normalize(), b: v3(0, -1, 0) }; });
    o.add(sweep(ccw([[-0.02, -0.03], [-0.02, 0.05], [0.03, 0.08], [0.09, 0.08], [0.14, 0.04], [0.16, -0.03]]), el(0.72, 1.42), { closed: true, smooth: 50 }), SURF.bronze);
    o.add(new THREE.CircleGeometry(1, 40).rotateX(Math.PI / 2).scale(0.73, 1, 1.43), SURF.glassDark, T(0, -0.012, 0));
    o.add(sweep(ccw([[-0.008, 0], [-0.008, 0.012], [0.008, 0.012], [0.008, 0]]), el(0.34, 0.68), { closed: true }), SURF.iron, T(0, -0.012, 0));
    for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2, p0 = v3(0.34 * Math.cos(t), -0.018, 0.68 * Math.sin(t)), p1 = v3(0.72 * Math.cos(t), -0.018, 1.42 * Math.sin(t)); o.add(new THREE.TubeGeometry(new THREE.LineCurve3(p0, p1), 1, 0.007, 4), SURF.iron); }
    for (const x of [-0.17, 0, 0.17]) o.add(rod(0.006, 2 * 0.68 * Math.sqrt(1 - (x / 0.34) ** 2), 4), SURF.iron, T(x, -0.018, 0, 0, Math.PI / 2));
  });
}

/** Splayed stone window between the grille and the south wall. */
export function windowSplay(b: PropBag): void {
  const at = (t: number, y: number): THREE.Vector3 => v3(CX + (VOID.rWide + 0.02) * Math.cos(t), y, CZ + (VOID.rWide + 0.02) * Math.sin(t));
  const N = 10, y0 = -8.93, y1 = -6.57, { a0, a1 } = GRILLE_CUT;
  const w = (u: number, y: number): THREE.Vector3 => v3(WINDOW.x1 + (WINDOW.x0 - WINDOW.x1) * u, y, Z0 + 0.002);
  const q = new Quads(), zero: Array<readonly [number, number]> = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const face = (p: THREE.Vector3[], n: THREE.Vector3): void => { const c = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize(); if (c.dot(n) < 0) c.negate(); q.quad(p, [c, c, c, c], zero); };
  for (let i = 0; i < N; i++) {
    const t0 = a0 + ((a1 - a0) * i) / N, t1 = a0 + ((a1 - a0) * (i + 1)) / N;
    face([at(t0, y0), at(t1, y0), w((i + 1) / N, WINDOW.y0), w(i / N, WINDOW.y0)], v3(0, 1, 0));
    face([at(t0, y1), at(t1, y1), w((i + 1) / N, WINDOW.y1), w(i / N, WINDOW.y1)], v3(0, -1, 0));
  }
  face([at(a0, y0), at(a0, y1), w(0, WINDOW.y1), w(0, WINDOW.y0)], v3(-1, 0, 0));
  face([at(a1, y0), at(a1, y1), w(1, WINDOW.y1), w(1, WINDOW.y0)], v3(1, 0, 0));
  b.add(q.build(), SURF.glazeCream);
  // architrave round the opening on the platform side
  const { x0, x1, y0: ya, y1: yb } = WINDOW, F = 0.14, z = Z0;
  b.add(block(x0 - F, ya - F, z - 0.02, x1 + F, ya, z + 0.075, 0.015), SURF.glazeGreen); b.add(block(x0 - F, yb, z - 0.02, x1 + F, yb + F, z + 0.06, 0.015), SURF.glazeGreen);
  b.add(block(x0 - F, ya, z - 0.02, x0, yb, z + 0.06, 0.015), SURF.glazeGreen); b.add(block(x1, ya, z - 0.02, x1 + F, yb, z + 0.06, 0.015), SURF.glazeGreen);
}

/** Rock-cut chamber the plug door backs into, with its pocket, between the void wall and the passage's tile. */
export function doorChamber(b: PropBag): void {
  // local frame: x = outward along the door axis from r = 20, y up, z = toward the passage's north side
  const o = doorPoint(VOID.rWide), m = new THREE.Matrix4().makeBasis(v3(DOOR_DIR.x, 0, DOOR_DIR.z), v3(0, 1, 0), v3(-DOOR_DIR.z, 0, DOOR_DIR.x)).setPosition(o[0], Y, o[1]);
  const top = 2.62, d0 = 0.11, d1 = 0.97, h = 0.86, pocket = -2.15;
  const put = (g: THREE.BufferGeometry, s = SURF.stone): void => { b.add(g, s, m); };
  put(slab(d0, -0.12, pocket, d1, 0, h + 0.2));
  put(slab(d0, top, pocket, d1 + 0.1, top + 0.15, h + 0.2), SURF.stoneDark);
  put(slab(d0, 0, h, d1, top, h + 0.2));
  put(slab(d0, 0, pocket - 0.1, d1, top, pocket), SURF.stoneDark);
  // back of the pocket, and the wall over and beside the tiled mouth
  const W = G.passage.wallH;
  const s = new THREE.Shape([[pocket, 0], [h + 0.25, 0], [h + 0.25, top], [pocket, top]].map(([z, y]) => new THREE.Vector2(z, y)));
  const hole = new THREE.Path(); hole.moveTo(-0.8, 0.001); hole.lineTo(-0.8, W); hole.absarc(0, W, 0.8, Math.PI, 0, true); hole.lineTo(0.8, 0.001); hole.closePath();
  s.holes.push(hole);
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }), SURF.stone, m.clone().multiply(new THREE.Matrix4().makeBasis(v3(0, 0, 1), v3(0, 1, 0), v3(-1, 0, 0)).setPosition(d1 + 0.02, 0, 0)));
  // iron runners in the floor and the head
  for (const x of [0.5, 0.72]) { put(slab(x - 0.02, -0.01, pocket, x + 0.02, 0.006, h), SURF.iron); put(slab(x - 0.03, top - 0.05, pocket, x + 0.03, top, h), SURF.iron); }
}

/** The mouth of the old service tunnel: a riveted iron door swung open on the way down to the shelter (the recess ends at SHELTER.mouth). */
export function tunnelMouth(b: PropBag): void {
  const t = G.tunnel, z = Z1;
  // recess: rock-black, so the gap reads as depth
  const deep = tint(SURF.stoneDark, 0.16);
  b.add(slab(t.x - t.half - 0.1, Y - 0.02, z, t.x + t.half + 0.1, Y, z + 3), deep);
  b.add(slab(t.x - t.half - 0.1, Y + t.height, z + 0.02, t.x + t.half + 0.1, Y + t.height + 0.1, z + 3), deep);
  for (const s of [-1, 1]) b.add(slab(t.x + s * (t.half + 0.05) - 0.05, Y, z + 0.02, t.x + s * (t.half + 0.05) + 0.05, Y + t.height, z + 3), deep);
  // frame of riveted angle iron in a concrete surround
  const F = 0.24;
  for (const [x0, x1, y0, y1] of [[-t.half - F, -t.half, 0, t.height + F], [t.half, t.half + F, 0, t.height + F], [-t.half, t.half, t.height, t.height + F]] as const) b.add(block(t.x + x0, Y + y0, z - 0.12, t.x + x1, Y + y1, z + 0.1, 0.012), SURF.plaster);
  for (const [x0, x1, y0, y1] of [[-t.half - 0.07, -t.half + 0.03, 0, t.height + 0.05], [t.half - 0.03, t.half + 0.07, 0, t.height + 0.05], [-t.half, t.half, t.height - 0.04, t.height + 0.05]] as const) b.add(block(t.x + x0, Y + y0, z - 0.145, t.x + x1, Y + y1, z - 0.1, 0.004), SURF.ironRust);
  // leaf, hinged on the east jamb and swung back into the station, clear of the way through
  const w = t.half * 2 - 0.05, H = t.height - 0.05, m = T(t.x + t.half - 0.02, Y + 0.025, z - 0.13, -1.65);
  const put = (src: THREE.BufferGeometry, s = SURF.ironGreen): void => { // drawn from the hinge toward +x, then mirrored
    const g = src.index ? src.toNonIndexed() : src.clone(), p = g.getAttribute('position'), n = g.getAttribute('normal');
    g.scale(-1, 1, 1);
    for (let i = 0; i < p.count; i += 3) for (const a of [p, n]) { const q = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)] as const; a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, ...q); }
    b.add(g, s, m);
  };
  put(block(0, 0, -0.03, w, H, 0.02, 0.004));
  for (const y of [0.08, H / 2, H - 0.08]) put(block(0.02, y - 0.06, -0.045, w - 0.02, y + 0.06, -0.028, 0.004));
  for (const x of [0.07, w - 0.07]) put(block(x - 0.05, 0.02, -0.045, x + 0.05, H - 0.02, -0.028, 0.004));
  const rivet = turn([[0.0135, 0], [0.012, 0.006], [0.006, 0.0095], [0, 0.0105]], 8).rotateX(-Math.PI / 2);
  for (const y of [0.05, 0.11, H / 2 - 0.03, H / 2 + 0.03, H - 0.11, H - 0.05]) for (let i = 0; i <= 10; i++) put(rivet.clone().translate(0.07 + (i / 10) * (w - 0.14), y, -0.045), SURF.ironRust);
  for (const x of [0.07, w - 0.07]) for (let i = 1; i < 16; i++) put(rivet.clone().translate(x, 0.05 + (i / 16) * (H - 0.1), -0.045), SURF.ironRust);
  for (const y of [0.35, H - 0.35]) { put(block(-0.03, y - 0.035, -0.062, 0.5, y + 0.035, -0.045, 0.006), SURF.iron); put(rod(0.026, 0.16, 12).translate(-0.02, y, -0.045), SURF.iron); }
  // locking wheel
  const wheel = new THREE.TorusGeometry(0.17, 0.014, 8, 36).translate(w * 0.62, H * 0.52, -0.13);
  put(wheel, SURF.steel);
  for (let i = 0; i < 4; i++) put(rod(0.009, 0.33, 8).rotateZ((i * Math.PI) / 4).translate(w * 0.62, H * 0.52, -0.13), SURF.steel);
  put(rod(0.024, 0.12, 12).rotateX(Math.PI / 2).translate(w * 0.62, H * 0.52, -0.09), SURF.iron);
}
