import * as THREE from 'three';
import { OPENING_GUARD as G } from '../../layoutMetro';
import { sweep, v3, type P2 } from '../concourse/geo';
import { filleted, planSlab } from './megaLift';

/**
 * Guard round an escalator opening, in parts per material so every zone dresses it in its own stone and rail: a stone kerb with eased
 * edges, clear glass standing in a slim steel shoe, steel blades at the panel joints and one rounded handrail on a steel carrier.
 */
export interface GuardParts { kerb: THREE.BufferGeometry[]; steel: THREE.BufferGeometry[]; glass: THREE.BufferGeometry[]; rail: THREE.BufferGeometry[] }

/** Straight prism of a (lateral, up) profile between two plan points, its ends sheared by `m0` / `m1` (m along per m of lateral) for mitred corners. */
export function mitredRun(prof: readonly P2[], p0: readonly [number, number], p1: readonly [number, number], y: number, m0: number, m1: number, closed = true): THREE.BufferGeometry {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), tx = (p1[0] - p0[0]) / len, tz = (p1[1] - p0[1]) / len;
  const a = v3(-tz, 0, tx), b = v3(0, 1, 0);
  const g = sweep(prof, [{ o: v3(p0[0], y, p0[1]), a, b }, { o: v3(p1[0], y, p1[1]), a, b }], { closed, caps: closed, smooth: 50 });
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - p0[0], dz = pos.getZ(i) - p0[1];
    const u = dx * -tz + dz * tx, d = u * (dx * tx + dz * tz < len / 2 ? m0 : m1);
    pos.setX(i, pos.getX(i) + tx * d); pos.setZ(i, pos.getZ(i) + tz * d);
  }
  return g;
}

/** Symmetric section `w` wide between heights y0 and y1, corners rounded by `r0` below and `r1` above. */
const section = (w: number, y0: number, y1: number, r0: number, r1: number, seg = 3): P2[] =>
  filleted([[-w / 2, y0, r0], [w / 2, y0, r0], [w / 2, y1, r1], [-w / 2, y1, r1]], seg);

const RAIL_Y = G.railTop - G.railH;
const KERB = section(G.kerbW, 0, G.kerbH, 0, 0.014);
const SHOE = section(0.034, G.kerbH - 0.004, G.kerbH + 0.014, 0, 0.004, 1);
const CARRIER = section(0.036, RAIL_Y - 0.01, RAIL_Y + 0.004, 0.003, 0, 1);
const RAIL = section(G.railW, RAIL_Y, G.railTop, 0.016, 0.021, 5);
const GLASS = section(0.012, G.kerbH, RAIL_Y - 0.006, 0, 0.002, 1);

/** Guard along the plan points `pts` ([x, z]) on the floor at height `y`; corners are mitred, blades stand at the ends, the corners and every panel joint. */
export function guardRun(pts: ReadonlyArray<readonly [number, number]>, y: number): GuardParts {
  const out: GuardParts = { kerb: [], steel: [], glass: [], rail: [] };
  const mitre = (i: number): number => {
    if (i <= 0 || i >= pts.length - 1) return 0;
    const [a, b, c] = [pts[i - 1]!, pts[i]!, pts[i + 1]!];
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    return Math.tan(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / 2);
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[i]!, p1 = pts[i + 1]!, m0 = mitre(i), m1 = -mitre(i + 1);
    out.kerb.push(mitredRun(KERB, p0, p1, y, m0, m1));
    out.steel.push(mitredRun(SHOE, p0, p1, y, m0, m1), mitredRun(CARRIER, p0, p1, y, m0, m1));
    out.rail.push(mitredRun(RAIL, p0, p1, y, m0, m1));
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), tx = (p1[0] - p0[0]) / len, tz = (p1[1] - p0[1]) / len;
    const n = Math.max(1, Math.ceil(len / G.panelMax));
    const at = (s: number): [number, number] => [p0[0] + tx * s, p0[1] + tz * s];
    for (let k = 0; k <= n; k++) {
      if (k === 0 && i > 0) continue;
      // the end blades stand just inside the run so nothing pokes out of the kerb's end
      const s = k === 0 ? 0.012 : k === n && i === pts.length - 2 ? len - 0.012 : (len * k) / n;
      const [x, z] = at(s);
      const blade = filleted([[-0.007, -0.024, 0.004], [0.007, -0.024, 0.004], [0.007, 0.024, 0.004], [-0.007, 0.024, 0.004]], 2)
        .map(([a, b]): P2 => [x + a * tx - b * tz, z + a * tz + b * tx]);
      out.steel.push(planSlab(blade, y + G.kerbH - 0.002, y + RAIL_Y, 0.001));
    }
    for (let k = 0; k < n; k++) out.glass.push(mitredRun(GLASS, at((len * k) / n + G.panelGap + 0.012), at((len * (k + 1)) / n - G.panelGap - 0.012), y, 0, 0));
  }
  return out;
}
