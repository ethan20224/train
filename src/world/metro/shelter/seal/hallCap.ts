import * as THREE from 'three';
import { OCULUS, SEAL } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { Bag, PAT, T, circle, plate, rivet, turn, type Surf } from '../bag';
import { emblemGeometry } from '../emblem';
import { createRig } from '../light';
import { BLACK, F, OCHRE, RESTORED, bolts, heavy, smooth, tint } from './finish';

/**
 * The cap under the Grand Hall: two half moons of armour roll out of the floor slab from north and south, bite together round the glass sleeve of the
 * Sinking Floor, and eight wedges run out of their collar to shut the well inside the glass. Seen from the balustrade it is a floor of steel a step
 * below the marble; the restored hall's is inlaid like a great compass, the 1910 one is riveted plate and concrete.
 */
/** Under the marble the restored cap is bronze, like the balustrade over it; the old one is what the rest of the seal is made of. */
const ARMOUR: Surf = RESTORED ? { c: [0.4, 0.235, 0.105], r: 0.42, m: 0.9, p: PAT.brushed } : F.armour, RIB: Surf = RESTORED ? { c: [0.2, 0.115, 0.052], r: 0.38, m: 0.92, p: PAT.brushed } : F.rib;
const C = SEAL.cap, { cx: CX, cz: CZ } = OCULUS, N = 8;
const arc = (r: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [r * Math.cos(a), r * Math.sin(a)]; });
/** Lying plate from an outline in (x, z). */
const lie = (pts: readonly P2[], y0: number, y1: number, bevel = 0.012): THREE.BufferGeometry => plate(pts.map(([x, z]): P2 => [x, -z]), y1 - y0, bevel).rotateX(-Math.PI / 2).translate(0, y0, 0);
/** Ring sector r0..r1, a0..a1 (radians), edges drawn in by `g` metres. */
const sector = (r0: number, r1: number, a0: number, a1: number, g = 0): P2[] => [...arc(r1 - g, a0 + g / r1, a1 - g / r1, Math.max(3, Math.ceil(((a1 - a0) * r1) / 0.35))), ...arc(r0 + g, a0 + g / r0, a1 - g / r0, Math.max(3, Math.ceil(((a1 - a0) * r0) / 0.35))).reverse()];

/** Southern half (z < 0); the northern one is the same turned round. */
function half(): THREE.BufferGeometry {
  const b = new Bag(), top = C.top, mouth = Math.asin(C.halfX / C.r), A0 = -Math.PI / 2 - mouth, A1 = -Math.PI / 2 + mouth;
  // body: D shape cut off beside the F1 throats, hollowed round the sleeve
  const y = 0.004, zc = -Math.sqrt(C.r ** 2 - C.halfX ** 2);
  const body: P2[] = [[C.halfX, -y], [C.halfX, zc], ...arc(C.r, A1, A0, 40), [-C.halfX, zc], [-C.halfX, -y], ...arc(C.inner, -Math.PI, 0, 36).map(([px, pz]): P2 => [px, Math.min(-y, pz)])];
  b.add(lie(body, C.bottom, top - 0.1, 0.014), F.body);
  // armour deck: two rings of plates with open joints
  for (const [r0, r1, n] of [[4.36, 6.2, 6], [6.28, 8.62, 9]] as const) for (let i = 0; i < n; i++) {
    const a0 = -Math.PI + (i * Math.PI) / n, a1 = a0 + Math.PI / n, m = (a0 + a1) / 2;
    if (Math.abs(r1 * Math.cos(a0)) > C.halfX + 0.05 && Math.abs(r1 * Math.cos(a1)) > C.halfX + 0.05 && r1 > C.halfX) { // trimmed at the throats
      const p = sector(r0, r1, a0, a1, 0.05).map(([x, z]): P2 => [Math.max(-C.halfX + 0.06, Math.min(C.halfX - 0.06, x)), Math.min(-0.05, z)]);
      b.add(lie(p, top - 0.12, top - 0.02, 0.016), ARMOUR);
    } else b.add(lie(sector(r0, r1, a0, a1, 0.05).map(([x, z]): P2 => [Math.max(-C.halfX + 0.06, Math.min(C.halfX - 0.06, x)), Math.min(-0.05, z)]), top - 0.12, top - 0.02, 0.016), n === 9 && i % 2 && RESTORED ? tint(ARMOUR, 0.72) : ARMOUR);
    // girder on every joint
    if (i > 0) b.add(lie([[r0, -0.075], [r1, -0.075], [r1, 0.075], [r0, 0.075]], top - 0.12, top + 0.03, 0.014), RIB, T(0, 0, 0, -a0));
    for (const q of [r0 + 0.17, r1 - 0.17]) for (const e of [-1, 1]) { const a = m + e * (Math.PI / n / 2 - 0.19 / q), x = q * Math.cos(a), z = q * Math.sin(a); if (Math.abs(x) < C.halfX - 0.2 && z < -0.2) b.add(rivet(0.042).rotateX(-Math.PI / 2), F.bolt, T(x, top - 0.02, z)); }
  }
  // brass (or grey iron) rings between them, a heavy collar round the glass
  for (const r of [6.24, 8.68]) b.add(lie(sector(r - 0.028, r + 0.028, r > C.halfX ? A0 : -Math.PI, r > C.halfX ? A1 : 0), top - 0.1, top + 0.012, 0.005), F.lip);
  b.add(lie(sector(C.inner, 4.3, -Math.PI + 0.002, -0.002), C.bottom - 0.05, top + 0.1, 0.03), RIB);
  b.add(lie(sector(3.93, 4.02, -Math.PI + 0.002, -0.002), top + 0.08, top + 0.125, 0.008), F.lip);
  for (let i = 0; i < 18; i++) { const a = -Math.PI + ((i + 0.5) * Math.PI) / 18; b.add(rivet(0.034).rotateX(-Math.PI / 2), F.bolt, T(4.16 * Math.cos(a), top + 0.1, 4.16 * Math.sin(a))); }
  // warning paint along the edge that meets the other half
  for (const s of [-1, 1]) for (let i = 0, x = 4.42; x < C.halfX - 0.3; x += 0.32, i++) b.add(lie([[s * x, -0.02], [s * (x + 0.32), -0.02], [s * (x + 0.2), -0.2], [s * (x - 0.12), -0.2]], top - 0.025, top - 0.013, 0), i % 2 ? BLACK : OCHRE);
  return b.geometry();
}
/** Small piece that fills the floor beside the cut-off sides of the halves. */
function cheek(): THREE.BufferGeometry {
  const b = new Bag(), z = Math.sqrt(C.r ** 2 - C.halfX ** 2), a = Math.atan2(z, C.halfX);
  b.add(lie([[C.halfX + 0.006, -z], ...arc(C.r, -a, a, 14), [C.halfX + 0.006, z]], C.bottom, C.top - 0.02), RIB);
  bolts(b, [-2.4, -1.2, 0, 1.2, 2.4].map((q) => [8.62, -q] as const), T(0, C.top - 0.02, 0, 0, -Math.PI / 2), 0.03);
  return b.geometry();
}
/** One of the eight wedges inside the glass, its point on the axis. */
function wedge(): THREE.BufferGeometry {
  const b = new Bag(), h = Math.PI / N, R = 3.86, y = C.top - 0.16;
  b.add(lie([[0.012, 0], ...arc(R, -h + 0.0015, h - 0.0015, 8)], y - 0.2, y, 0.01), F.body);
  b.add(lie(sector(0.95, 2.1, -h, h, 0.04), y - 0.02, y + 0.05, 0.012), ARMOUR);
  b.add(lie(sector(2.18, 3.62, -h, h, 0.04), y - 0.02, y + 0.05, 0.012), RESTORED ? tint(ARMOUR, 0.8) : ARMOUR);
  b.add(lie(sector(2.11, 2.17, -h + 0.01, h - 0.01), y - 0.01, y + 0.035, 0.004), F.lip);
  for (const [r, a] of [[1.12, 0.6], [1.95, 0.78], [2.34, 0.78], [3.46, 0.86]] as const) for (const s of [-1, 1]) b.add(rivet(0.03).rotateX(-Math.PI / 2), F.bolt, T(r * Math.cos(s * a * h), y + 0.05, r * Math.sin(s * a * h)));
  // one long edge carries the paint
  for (let i = 0, r = 0.6; r < 3.6; r += 0.28, i++) b.add(lie([[r, 0], [r + 0.28, 0], [r + 0.28, 0.07], [r, 0.07]], y + 0.001, y + 0.007, 0), i % 2 ? BLACK : OCHRE, T(0, 0, 0, h));
  return b.geometry();
}

export interface HallCap { group: THREE.Group; update(cap01: number, amber01: number): void }
export function buildHallCap(env: THREE.Texture): HallCap {
  const group = new THREE.Group(); group.name = 'sealHallCap';
  // the hall's own light: windows on the west, lamps, and the shaft's rings from below
  const rig = createRig('sealHallCapRig', [
    { a: [-11, 6.5, CZ - 9], b: [-11, 6.5, CZ + 9], color: [1, 0.66, 0.3], power: 130, reach: 34 }, { a: [9, 5, CZ + 11], b: [9, 5, CZ - 11], color: [1, 0.72, 0.4], power: 60, reach: 28 },
    { a: [0, 2.6, CZ - 0.5], color: [1, 0.8, 0.52], power: 9, reach: 10 }, { a: [CX, -6, CZ], color: [1, 0.72, 0.42], power: 14, reach: 14 },
  ], { env, envGain: 1.1, ambient: [1.1, 0.62, 0.27] });
  const mesh = (g: THREE.BufferGeometry, n: string): THREE.Mesh => { const m = new THREE.Mesh(g, rig.material); m.name = n; group.add(m); return m; };
  const hg = half(), cg = cheek(), halves = [mesh(hg, 'sealCapHalf'), mesh(hg, 'sealCapHalf')], cheeks = [mesh(cg, 'sealCapCheek'), mesh(cg, 'sealCapCheek')];
  halves[1]!.rotation.y = cheeks[1]!.rotation.y = Math.PI;
  const wedges = new THREE.InstancedMesh(wedge(), rig.material, N); wedges.name = 'sealCapWedges'; wedges.frustumCulled = false; group.add(wedges);
  // medallion where the wedges meet: on the first of them
  const md = new Bag(), y = C.top - 0.11;
  md.add(turn([[0, 0.07], [0.62, 0.07], [0.72, 0.05], [0.8, 0.0], [0, 0]], 64), RIB, T(0, y, 0)); md.add(plate(circle(0, 0, 0.6, 56), 0.02, 0.004).rotateX(-Math.PI / 2), F.body, T(0, y + 0.062, 0));
  md.add(emblemGeometry(0.5).rotateX(-Math.PI / 2), F.lip, T(0, y + 0.0845, 0)); md.add(new THREE.TorusGeometry(0.68, 0.018, 8, 64).rotateX(Math.PI / 2), F.lip, T(0, y + 0.064, 0));
  const medal = mesh(md.geometry(), 'sealCapMedal');
  let last = -1; const m4 = new THREE.Matrix4();
  return {
    group,
    update(cap, amber) {
      group.visible = cap > 0;
      if (!group.visible) return;
      rig.set(3, 1 - 0.35 * amber);
      if (cap === last) return;
      last = cap;
      const k = heavy(0, 0.72, cap), out = (1 - k) * C.slide, w = heavy(0.7, 0.97, cap), drop = 0.03 * (1 - smooth(0.95, 1, cap));
      halves[0]!.position.set(CX, drop, CZ - out); halves[1]!.position.set(CX, drop, CZ + out);
      const c = 0.85 * (1 - heavy(0.45, 0.75, cap)); cheeks[0]!.position.set(CX + c, drop, CZ); cheeks[1]!.position.set(CX - c, drop, CZ);
      wedges.visible = medal.visible = cap > 0.7;
      const d = 3.72 * (1 - w);
      for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * Math.PI * 2; wedges.setMatrixAt(i, m4.makeRotationY(-a).setPosition(CX + d * Math.cos(a), drop, CZ + d * Math.sin(a))); }
      wedges.instanceMatrix.needsUpdate = true;
      medal.position.set(CX + d * Math.cos(Math.PI / N), drop, CZ + d * Math.sin(Math.PI / N));
    },
  };
}
