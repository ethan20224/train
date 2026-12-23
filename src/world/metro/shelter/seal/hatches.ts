import * as THREE from 'three';
import { FUNICULAR, FUNICULAR_TRACK, LIFTS, LIFT_SPINE, SEAL, funicularRailTopAt, funicularRailUndersideAt } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { Bag, T, block, plate } from '../bag';
import { createRig, AMBER, type Rig } from '../light';
import { F, bolts, heavy, panel, stripes } from './finish';

/**
 * Hatches over the sky's other openings: two leaves over the funicular's slot, with jaws that bite round the track, and a pair over each lift tube, with
 * half collars that close on the glass. They lie on the back of the sky and slide in under the slot's own rim.
 */
const { yBottom: Y0, yTop: Y1 } = SEAL.hatch;
interface Leaf { mesh: THREE.Mesh; axis: 'x' | 'z'; dir: number; travel: number }

/** Leaf in plan (x, z) with its armour underneath: panels between x0..x1, z0..z1. */
function leafPlate(b: Bag, pts: readonly P2[]): void { b.add(plate(pts.map(([x, z]): P2 => [x, -z]), Y1 - Y0, 0.012).rotateX(-Math.PI / 2), F.body, T(0, Y0, 0)); }
/** xy plane of a panel facing down at height y; panel x = world x, panel y = world z. */
const under = (y: number): THREE.Matrix4 => T(0, y, 0, 0, Math.PI / 2);

export interface Hatches { group: THREE.Group; update(hatch01: number, lamps01: number, day: number): void }
export function buildHatches(env: THREE.Texture): Hatches {
  const group = new THREE.Group(); group.name = 'sealHatches';
  const S = FUNICULAR.skySlot, fz = FUNICULAR.z, leaves: Leaf[] = [], rigs: Rig[] = [];
  const rigFor = (n: string, x: number, z: number): Rig => { const r = createRig(`sealHatch_${n}`, [{ a: [x - 5, -40, z + 4], color: AMBER, power: 90, reach: 24 }, { a: [x + 6, -38, z - 7], b: [x - 6, -38, z - 7], color: [0.85, 0.92, 1], power: 60, reach: 40 }, { a: [x, -28, z], color: [1, 0.88, 0.72], power: 12, reach: 9 }], { env, ambient: [0.8, 0.85, 0.9], haze: [0.31, 0.34, 0.38, 0.0018] }); rigs.push(r); return r; };
  const add = (b: Bag, rig: Rig, axis: 'x' | 'z', dir: number, travel: number): void => { const m = new THREE.Mesh(b.geometry(), rig.material); m.name = 'sealHatchLeaf'; group.add(m); leaves.push({ mesh: m, axis, dir, travel }); };

  // ---- funicular
  {
    const rig = rigFor('funicular', (S.xMin + S.xMax) / 2, fz), x0 = S.xMin - 0.25, x1 = S.xMax + 0.25, y = (Y0 + Y1) / 2;
    // where the track passes through the plane of the leaves
    const cross = (f: (x: number) => number): number => { let lo = 18, hi = 34; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) > y) lo = m; else hi = m; } return lo; };
    const [xa, xb] = [cross(funicularRailUndersideAt), cross(funicularRailTopAt)].sort((p, q) => p - q) as [number, number], hw = FUNICULAR_TRACK.gaugeHalf + 0.16;
    for (const s of [-1, 1] as const) {
      const b = new Bag(), e = fz + s * (S.halfZ + 0.35), c = fz + s * 0.006;
      leafPlate(b, [[x0, c], [x1, c], [x1, e], [x0, e]]);
      const [z0, z1] = [Math.min(c, e), Math.max(c, e)], M = under(Y0);
      const spans = [[x0 + 0.3, xa - 0.42], [xb + 0.42, (xb + 0.42 + x1 - 0.3) / 2 - 0.05], [(xb + 0.42 + x1 - 0.3) / 2 + 0.05, x1 - 0.3]] as const;
      for (const [p, q] of spans) if (q - p > 0.5) panel(b, p, z0 + (s > 0 ? 0.24 : 0.4), q, z1 - (s > 0 ? 0.4 : 0.24), M, 0.05, 0.1), bolts(b, [p + 0.05, q - 0.05].flatMap((x): Array<readonly [number, number]> => [0.35, 0.8, 1.25].map((d) => [x, z0 + d + (s > 0 ? 0 : 0.2)] as const)), M.clone().multiply(T(0, 0, 0.08)), 0.022);
      stripes(b, x0 + 0.27, s > 0 ? z0 + 0.03 : z1 - 0.18, x1 - x0 - 0.54, 0.15, M, 0.006, 0.36);
      // jaw round the track
      const j0 = xa - 0.34, j1 = xb + 0.34, k = fz + s * (hw + 0.2);
      for (const [p, q, r, t] of [[j0, Math.min(c, k), j0 + 0.22, Math.max(c, k)], [j1 - 0.22, Math.min(c, k), j1, Math.max(c, k)], [j0, Math.min(k, k - s * 0.22), j1, Math.max(k, k - s * 0.22)]] as const) b.add(block(p, Y0 - 0.34, q, r, Y1 + 0.2, t, 0.03), F.rib);
      b.add(block(j0 + 0.02, Y0 - 0.37, k - s * 0.1 - 0.05, j1 - 0.02, Y0 - 0.32, k - s * 0.1 + 0.05, 0.01), F.lip);
      add(b, rig, 'z', s, S.halfZ + 0.45);
    }
  }
  // ---- lift tubes
  LIFTS.positions.forEach(([lx, lz], i) => {
    const rig = rigFor(`lift${i}`, lx, lz), u = LIFT_SPINE.side[i]!, za = lz - 1.95, zb = lz + 1.95, zo = lz + u * (LIFT_SPINE.guard.u + 0.45), z0 = Math.min(za, zo), z1 = Math.max(zb, zo);
    for (const s of [-1, 1] as const) {
      const b = new Bag(), c = lx + s * 0.005, e = lx + s * 1.95;
      leafPlate(b, [[c, z0], [e, z0], [e, z1], [c, z1]]);
      // half collar on the tube, half of the round hatch inside it
      const arc = (r0: number, r1: number, y0: number, y1: number, f: typeof F.rib): void => {
        const pts: P2[] = [], n = 24; for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + (Math.PI * k) / n; pts.push([s * r1 * Math.cos(a), r1 * Math.sin(a)]); } for (let k = n; k >= 0; k--) { const a = -Math.PI / 2 + (Math.PI * k) / n; pts.push([s * r0 * Math.cos(a), r0 * Math.sin(a)]); }
        b.add(plate(pts, y1 - y0, 0.014).rotateX(-Math.PI / 2), f, T(lx + s * 0.006, y0, lz));
      };
      arc(LIFTS.tubeR + 0.015, LIFTS.tubeR + 0.2, Y0 - 0.3, Y1 + 0.16, F.rib); arc(LIFTS.tubeR + 0.05, LIFTS.tubeR + 0.13, Y0 - 0.335, Y0 - 0.29, F.lip);
      arc(0.12, LIFTS.tubeR - 0.03, Y0 - 0.12, Y0 + 0.03, F.armour); arc(0.05, 0.3, Y0 - 0.17, Y0 + 0.03, F.lip); arc(LIFTS.tubeR - 0.2, LIFTS.tubeR - 0.05, Y0 - 0.15, Y0, F.rib);
      bolts(b, Array.from({ length: 7 }, (_, k): readonly [number, number] => { const a = -Math.PI / 2 + (Math.PI * (k + 0.5)) / 7, r = LIFTS.tubeR - 0.125; return [lx + s * r * Math.cos(a), lz + r * Math.sin(a)]; }), under(Y0 - 0.15), 0.022);
      stripes(b, Math.min(c, c + s * 0.12), z0 + 0.1, 0.12, z1 - z0 - 0.2, under(Y0), 0.005, 0.3);
      add(b, rig, 'x', s, 2.05);
    }
  });
  let last = -1;
  return {
    group,
    update(h, lamps, day) {
      group.visible = h > 0;
      if (!group.visible) return;
      if (h !== last) { last = h; leaves.forEach((l, i) => { const k = heavy((i >> 1) * 0.12, 0.72 + (i >> 1) * 0.12, h); l.mesh.position[l.axis] = l.dir * l.travel * (1 - k); }); }
      for (const r of rigs) { r.set(0, lamps); r.set(1, 0.06 * lamps + day); r.set(2, 1); r.ambient(0.12 + 0.7 * day + 0.45 * lamps, 0.1 + 0.75 * day + 0.24 * lamps, 0.08 + 0.8 * day + 0.09 * lamps); }
    },
  };
}
