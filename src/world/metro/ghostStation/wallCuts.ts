import * as THREE from 'three';
import { GHOST_STATION as G, OCULUS, VOID } from '../../../layoutMetro';
import { boxMM, sweep, v3, type Frame, type P2 } from '../../concourse/geo';
import { DOOR_DIR } from './plan';

/** The two openings the void shell leaves for the Ghost Station, and the bronze grille that fills one of them (built by void.ts). */
const { cx: CX, cz: CZ } = OCULUS;
const R = VOID.rWide;
export interface WallCut { readonly a0: number; readonly a1: number; readonly y0: number; readonly y1: number }
const gHalf = G.grille.halfWidth / R;
/** The grille takes whole courses between the light rings; the door one block's width from the landing up. */
export const GRILLE_CUT: WallCut = { a0: G.grille.azimuth - gHalf, a1: G.grille.azimuth + gHalf, y0: -9, y1: -6.5 };
export const DOOR_CUT: WallCut = { a0: G.door.azimuth - G.door.halfAngle, a1: G.door.azimuth + G.door.halfAngle, y0: G.y, y1: G.door.yTop };
const CUTS = [GRILLE_CUT, DOOR_CUT];
/** Half-width (rad) of the hairline round the door leaf. */
const SEAM = 0.0022 / R;

/** The parts of the wall span [t0, t1] at height y left standing, and the part that belongs to the door leaf. */
export function splitWall(t0: number, t1: number, y: number): { wall: Array<readonly [number, number]>; leaf: readonly [number, number] | null } {
  let wall: Array<readonly [number, number]> = [[t0, t1]];
  for (const c of CUTS) {
    if (y <= c.y0 || y >= c.y1) continue;
    wall = wall.flatMap(([a, b]): Array<readonly [number, number]> => (c.a1 <= a || c.a0 >= b ? [[a, b]] : [...(c.a0 - a > 1e-6 ? [[a, c.a0] as const] : []), ...(b - c.a1 > 1e-6 ? [[c.a1, b] as const] : [])]));
  }
  const d0 = DOOR_CUT.a0 + SEAM, d1 = DOOR_CUT.a1 - SEAM;
  return { wall, leaf: y > DOOR_CUT.y0 && y < DOOR_CUT.y1 && t1 > d0 && t0 < d1 ? [Math.max(t0, d0), Math.min(t1, d1)] : null };
}
export const LEAF_SPAN: readonly [number, number] = [DOOR_CUT.a0 + SEAM, DOOR_CUT.a1 - SEAM];

/** Counter-clockwise copy of a profile, so `sweep` faces point out of the solid. */
export function ccw(p: readonly P2[]): P2[] {
  let area = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; area += a[0] * b[1] - b[0] * a[1]; });
  return area < 0 ? [...p].reverse() : [...p];
}
const arc = (r: number, y: number, a0: number, a1: number, n: number): Frame[] => Array.from({ length: n + 1 }, (_, i) => {
  const t = a0 + ((a1 - a0) * i) / n, rad = v3(Math.cos(t), 0, Math.sin(t));
  return { o: v3(CX + r * rad.x, y, CZ + r * rad.z), a: v3(0, 1, 0), b: rad.negate() };
});
/** Body of the leaf behind its ashlar face: a little wider than the opening, so no light shows through the hairline when it is shut. */
export function leafBody(): THREE.BufferGeometry {
  return sweep(ccw([[0, 0], [0, 0.23], [G.door.yTop - G.y + 0.03, 0.23], [G.door.yTop - G.y + 0.03, 0]]), arc(R + 0.3, G.y + 0.002, LEAF_SPAN[0] - 0.0015, LEAF_SPAN[1] + 0.0015, 4), { closed: true, caps: true });
}
/** Placement of something flat (xy, facing +z) on the leaf's face at height y, `lift` m proud of radius R. */
export function onLeaf(y: number, lift: number): THREE.Matrix4 {
  const n = v3(-DOOR_DIR.x, 0, -DOOR_DIR.z), up = v3(0, 1, 0), right = up.clone().cross(n);
  return new THREE.Matrix4().makeBasis(right, up, n).setPosition(CX + (R - lift) * DOOR_DIR.x, y, CZ + (R - lift) * DOOR_DIR.z);
}

/**
 * Bronze grille: a moulded frame and a transom, uprights with a ring of scrollwork in each upper light, and a sunburst in the middle.
 * Bars are 34 mm and widely spaced, so from the escalators it reads as metalwork without shimmering and the station shows through.
 */
export function grilleGeometry(): THREE.BufferGeometry[] {
  const { a0, a1 } = GRILLE_CUT, { yBottom: y0, yTop: y1 } = G.grille;
  const out: THREE.BufferGeometry[] = [];
  const at = (t: number, r: number): [number, number] => [CX + r * Math.cos(t), CZ + r * Math.sin(t)];
  const FRAME: P2[] = [[-0.075, -0.12], [-0.075, 0.03], [-0.05, 0.055], [0.03, 0.055], [0.05, 0.03], [0.05, 0.0], [0.075, -0.02], [0.075, -0.12]];
  const flip: P2[] = FRAME.map(([a, b]): P2 => [-a, b]);
  out.push(sweep(ccw(FRAME), arc(R, y0 - 0.005, a0, a1, 24), { closed: true }), sweep(ccw(flip), arc(R, y1 + 0.005, a0, a1, 24), { closed: true }));
  const upright = (t: number, w: number, d: number, ya: number, yb: number, r = R + 0.02): void => {
    const g = boxMM(-w / 2, ya, -d / 2, w / 2, yb, d / 2);
    const [x, z] = at(t, r);
    out.push(g.rotateY(Math.PI / 2 - t).translate(x, 0, z));
  };
  for (const [t, s] of [[a0, 1], [a1, -1]] as const) { upright(t + (s * 0.04) / R, 0.15, 0.16, y0 - 0.06, y1 + 0.06, R + 0.01); }
  const yT = y0 + (y1 - y0) * 0.66;
  const bar = (y: number, h: number, d: number): void => { out.push(sweep(ccw([[-h / 2, -d], [-h / 2, d], [h / 2, d], [h / 2, -d]]), arc(R + 0.02, y, a0, a1, 24), { closed: true })); };
  bar(yT, 0.045, 0.026);
  bar(y0 + 0.24, 0.026, 0.018);
  // three lights: two slim posts, then thinner uprights between
  const N = 18;
  for (let i = 1; i < N; i++) {
    const post = i % 6 === 0;
    upright(a0 + ((a1 - a0) * i) / N, post ? 0.062 : 0.03, post ? 0.06 : 0.026, y0, post ? y1 : yT);
  }
  // upper lights: overlapping half rings, springing from the transom; the middle one a sunburst
  const ring = (t: number, y: number, r: number, from: number, to: number, w = 0.026): void => {
    const [x, z] = at(t, R + 0.02);
    const g = new THREE.TorusGeometry(r, w / 2, 5, 28, to - from).rotateZ(from);
    out.push(g.rotateY(Math.PI / 2 - t + Math.PI).translate(x, y, z));
  };
  const H = y1 - yT, pitch = (a1 - a0) / 3, bay = pitch * R;
  for (let k = 0; k < 3; k++) {
    const t = a0 + pitch * (k + 0.5);
    if (k === 1) {
      ring(t, yT, 0.2, 0, Math.PI, 0.034);
      ring(t, yT, H - 0.06, 0, Math.PI);
      for (let i = 1; i < 8; i++) {
        const th = (i / 8) * Math.PI, r0 = 0.2, r1 = Math.min((H - 0.02) / Math.sin(th), (bay / 2 - 0.03) / Math.max(1e-3, Math.abs(Math.cos(th))));
        const g = boxMM(r0, -0.011, -0.011, r1, 0.011, 0.011).rotateZ(th);
        const [x, z] = at(t, R + 0.02);
        out.push(g.rotateY(Math.PI / 2 - t + Math.PI).translate(x, yT, z));
      }
    } else {
      for (const s of [-0.66, 0, 0.66]) ring(t + (s * bay * 0.3) / R, yT, bay * 0.3, 0, Math.PI, 0.026);
      for (const s of [-0.5, 0.5]) ring(t + (s * bay * 0.3) / R, yT + H * 0.66, 0.11, 0, Math.PI * 2, 0.024);
    }
  }
  return out;
}

/** Dark sheet behind the grille until the station has been built: the opening never shows the bright sky colour behind the world. */
export function shutterGeometry(): THREE.BufferGeometry {
  return sweep([[0, 0], [GRILLE_CUT.y1 - GRILLE_CUT.y0, 0]], arc(R + 0.12, GRILLE_CUT.y0, GRILLE_CUT.a0 - 0.01, GRILLE_CUT.a1 + 0.01, 12));
}
