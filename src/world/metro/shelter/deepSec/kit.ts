import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, S, block, plate, rivet, tint, type Surf } from '../bag';
import {
  SAGE,
  SAGE_DARK,
  STEEL,
  arch as oval,
  block2,
  gauge,
  ground,
  inward,
  mould,
  rounded,
  type Citadel,
  type V,
} from '../citadel/kit';
import { G, LAMP } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { LOCK } from '../greatLock/patterns';
import { HULL } from '../greatLock/pool';
import { letters } from '../greatLock/hall';
import { text } from '../print';
import type { Draw } from '../rooms/kit';
import { chamberSignalAt, type ChamberDoorSpec, type ChamberSpec, type DoorSide, type SqueezeSpec } from './config';

/**
 * 3D geometry builders for the Deep Way 7-metre armoured squeezes, the two heavy riveted Human-Verification chambers (`vcStart`, `vcMid`),
 * and the three disguised flush armoured bypass corridors (`bpDw1`, `bpDw2`, `bpGarden`).
 *
 * Visual bar (matching the Great Lock & Garden Tunnel):
 * - Rolled sage armour hull with mill scale & worn ribs (`HULL`).
 * - Burnished architectural bronze (`BRONZE_CAST`, higher F0 and tighter roughness than dark brown so it reads unmistakably metallic).
 * - Chamfered/eased edges on every block, flange, collar, and cabinet.
 * - Real housings behind every light emission (cove troughs, bronze lamp cages, turned bezels).
 * - Real mounting brackets behind every handrail and sign.
 */

export const BRONZE_CAST: Surf = { c: [0.48, 0.335, 0.17], r: 0.28, m: 0.96, p: LOCK.bronze };
const CREAM_ENAMEL: Surf = { c: [0.7, 0.635, 0.5], r: 0.26, m: 0, p: LOCK.panel };
const CABINET_CREAM: Surf = { c: [0.72, 0.64, 0.48], r: 0.24, m: 0, p: PAT.paint };
const FLOOR_STUD: Surf = { c: [0.155, 0.175, 0.145], r: 0.56, m: 0.18, p: LOCK.studs };
const COLLAR_CONCRETE: Surf = { ...S.concrete, c: [0.36, 0.34, 0.3] };
const WARM_BULB: Surf = { c: LAMP, r: 0.35, m: 0, e: 4.2 };
const OPAL_GLASS: Surf = { c: [1, 0.82, 0.58], r: 0.28, m: 0, e: 2.3, p: PAT.lit };

/** Matches greatLock/tunnel.ts's sage-to-white tile transition along the Garden Tunnel. */
const gardenTile = (t: number): Surf => {
  const a = [0.225, 0.305, 0.205], b = [0.66, 0.64, 0.57];
  const k = Math.min(1, Math.max(0, t));
  const s = k * k * (3 - 2 * k);
  return {
    c: [a[0]! + (b[0]! - a[0]!) * s, a[1]! + (b[1]! - a[1]!) * s, a[2]! + (b[2]! - a[2]!) * s],
    r: 0.25,
    m: 0,
    p: LOCK.tunnel,
  };
};

// ---- small shared fixtures ----------------------------------------------------------------------------------------------------------------

function opal(k: Citadel, r = 0.095): void {
  k.add(new THREE.SphereGeometry(r, 18, 12).scale(1, 1, 0.55), OPAL_GLASS, 0, 0, r * 0.28);
  k.add(new THREE.TorusGeometry(r * 1.05, r * 0.16, 8, 26), G.brass, 0, 0, 0.012);
}

/** Recessed warm caged ceiling lamp facing `-y`, seated at `y = 0` in the current frame. */
function cagedCeilingLamp(k: Citadel, power: number, reach: number): void {
  k.box(-0.13, -0.022, -0.06, 0.13, 0.004, 0.06, BRONZE_CAST, 0.009);
  k.box(-0.105, -0.032, -0.04, 0.105, -0.02, 0.04, WARM_BULB, 0.004);
  for (const q of [-0.06, 0, 0.06]) {
    k.rod([q, -0.038, -0.056], [q, -0.038, 0.056], 0.0045, STEEL, 6);
  }
  k.rod([-0.11, -0.038, 0], [0.11, -0.038, 0], 0.0045, STEEL, 6);
  if (power > 0) k.lamp(0, -0.15, 0, power, { reach, color: [1, 0.76, 0.48], cut: 0.06 });
}

/** Three-light industrial signal housing (red / amber / green bezels) on local `+z`. */
function signalHousing(k: Citadel, x: number, y: number, z: number, nx: number, nz: number): void {
  k.at(x, y, z, Math.atan2(nx, nz), () => {
    k.add(block(-0.075, -0.23, 0, 0.075, 0.23, 0.045, 0.024), SAGE_DARK);
    for (const dy of [0.14, 0, -0.14]) {
      k.add(new THREE.TorusGeometry(0.043, 0.009, 7, 22), STEEL, 0, dy, 0.046);
      k.add(
        new THREE.LatheGeometry([[0.043, 0], [0.047, 0.028]].map(([r, v]) => new THREE.Vector2(r!, v!)), 14, Math.PI * 0.5, Math.PI).rotateX(Math.PI / 2),
        SAGE_DARK,
        0,
        dy,
        0.044,
      );
    }
  });
}

/** Discreet flush brass status-pin bezel on disguised tunnel walls (the matching brass emblem sits on the slab itself). */
function bypassTunnelPin(k: Citadel, x: number, y: number, z: number, nx: number, nz: number): void {
  k.at(x, y, z, Math.atan2(nx, nz), () => {
    k.turn(
      [[0.03, 0], [0.032, 0.008], [0.025, 0.015], [0.017, 0.015], [0.016, 0.006]],
      BRONZE_CAST,
      0,
      0.08,
      0,
      20,
      Math.PI / 2,
    );
  });
}

/** Handrail along local `+z` face of a wall running from `a` to `b` at height `y`, with real brass mounting standoffs. */
function wallRail(k: Citadel, wallCoord: number, a: number, b: number, y: number, axis: 'x' | 'z', inwardSign: 1 | -1): void {
  const len = Math.abs(b - a);
  if (len < 0.25) return;
  const lo = Math.min(a, b) + 0.08, hi = Math.max(a, b) - 0.08;
  const railOff = wallCoord + inwardSign * 0.07;
  const p = (s: number, c: number): V => (axis === 'x' ? [s, y, c] : [c, y, s]);
  k.rod(p(lo, railOff), p(hi, railOff), 0.018, G.brass, 10);
  const count = Math.max(2, Math.round((hi - lo) / 1.45) + 1);
  for (let i = 0; i < count; i++) {
    const s = lo + ((hi - lo) * i) / (count - 1);
    k.rod(p(s, wallCoord), p(s, railOff), 0.01, G.brass, 8);
    const ry = axis === 'x' ? (inwardSign > 0 ? 0 : Math.PI) : inwardSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    k.at(axis === 'x' ? s : wallCoord, y, axis === 'x' ? wallCoord : s, ry, () => {
      k.turn([[0.026, 0], [0.028, 0.005], [0.014, 0.012], [0, 0.012]], G.brass, 0, 0, 0, 12, Math.PI / 2);
    });
  }
}

/** Interior quad helper with guaranteed CCW inward normal. */
function innerWallsAndBox(
  k: Citadel,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  h: number,
  openings: readonly ChamberDoorSpec[],
  wallSurf: Surf,
): void {
  // Floor & ceiling
  ground(k, x0, x1, z0, z1, y + 0.004, FLOOR_STUD);
  k.face([x0, y + h - 0.003, z0], [x1, y + h - 0.003, z0], [x1, y + h - 0.003, z1], [x0, y + h - 0.003, z1], wallSurf, x0, z0);

  const wallWithHoles = (
    fixed: number,
    lo: number,
    hi: number,
    axis: 'x' | 'z',
    inwardSign: 1 | -1,
    holes: readonly ChamberDoorSpec[],
  ): void => {
    const cuts = [...new Set([lo, hi, ...holes.flatMap((d) => [d.at - d.w / 2, d.at + d.w / 2])])].filter((v) => v >= lo - 1e-4 && v <= hi + 1e-4).sort((a, b) => a - b);
    const quad = (a: number, b: number, y0: number, y1: number, surf: Surf): void => {
      if (b - a < 0.002 || y1 - y0 < 0.002) return;
      if (axis === 'x') {
        // Wall lies along x at z = fixed.
        if (inwardSign > 0) k.face([b, y + y0, fixed], [a, y + y0, fixed], [a, y + y1, fixed], [b, y + y1, fixed], surf, -b, y0);
        else k.face([a, y + y0, fixed], [b, y + y0, fixed], [b, y + y1, fixed], [a, y + y1, fixed], surf, a, y0);
      } else {
        // Wall lies along z at x = fixed.
        if (inwardSign > 0) k.face([fixed, y + y0, a], [fixed, y + y0, b], [fixed, y + y1, b], [fixed, y + y1, a], surf, a, y0);
        else k.face([fixed, y + y0, b], [fixed, y + y0, a], [fixed, y + y1, a], [fixed, y + y1, b], surf, -b, y0);
      }
    };
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i]!, b = cuts[i + 1]!, mid = (a + b) / 2;
      const hole = holes.find((d) => mid > d.at - d.w / 2 && mid < d.at + d.w / 2);
      if (hole) {
        quad(a, b, hole.h, h, wallSurf);
      } else {
        quad(a, b, 0, h, wallSurf);
        // Baseboard plinth
        const off0 = Math.min(fixed, fixed + inwardSign * 0.025);
        const off1 = Math.max(fixed, fixed + inwardSign * 0.025);
        if (axis === 'x') k.box(a, y, off0, b, y + 0.14, off1, SAGE_DARK, 0.004);
        else k.box(off0, y, a, off1, y + 0.14, b, SAGE_DARK, 0.004);
      }
    }
  };

  wallWithHoles(z0, x0, x1, 'x', 1, openings.filter((d) => d.axis === 'z' && Math.abs(d.p1 - z0) < 0.08));
  wallWithHoles(z1, x0, x1, 'x', -1, openings.filter((d) => d.axis === 'z' && Math.abs(d.p0 - z1) < 0.08));
  wallWithHoles(x0, z0, z1, 'z', 1, openings.filter((d) => d.axis === 'x' && Math.abs(d.p1 - x0) < 0.08));
  wallWithHoles(x1, z0, z1, 'z', -1, openings.filter((d) => d.axis === 'x' && Math.abs(d.p0 - x1) < 0.08));
}

// ---- print drawings -----------------------------------------------------------------------------------------------------------------------

const squeezePlateText: Draw = (g, w, h) => {
  g.fillStyle = '#b8944f';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#3d2b0e';
  g.lineWidth = h * 0.03;
  g.strokeRect(h * 0.05, h * 0.06, w - h * 0.1, h * 0.88);
  text(g, 'ARMOURED SQUEEZE', w / 2, h * 0.25, h * 0.23, '#2d1f0a', { spacing: 0.12, max: w * 0.9 });
  text(g, 'CANNOT BE CRUSHED', w / 2, h * 0.53, h * 0.19, '#2d1f0a', { spacing: 0.16, max: w * 0.86 });
  text(g, '120 mm RING STEEL   2 m CONCRETE   RATED 40 MN', w / 2, h * 0.79, h * 0.125, '#2d1f0a', { spacing: 0.07, max: w * 0.9 });
};

const sidewaysSign: Draw = (g, w, h) => {
  g.fillStyle = '#22362b';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = '#efe3c2';
  g.lineCap = 'round';
  g.lineWidth = h * 0.03;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(w * (0.2 + 0.095 * s), h * 0.12);
    g.lineTo(w * (0.2 + 0.095 * s), h * 0.88);
    g.stroke();
  }
  g.beginPath();
  g.arc(w * 0.215, h * 0.28, h * 0.055, 0, 7);
  g.fill();
  g.lineWidth = h * 0.07;
  g.beginPath();
  g.moveTo(w * 0.2, h * 0.42);
  g.lineTo(w * 0.19, h * 0.62);
  g.stroke();
  g.lineWidth = h * 0.045;
  g.beginPath();
  g.moveTo(w * 0.19, h * 0.62);
  g.lineTo(w * 0.225, h * 0.73);
  g.lineTo(w * 0.195, h * 0.85);
  g.stroke();
  for (const [i, s] of ['Turn sideways.', 'Mind your head.', '7 metres.'].entries()) {
    text(g, s, w * 0.38, h * (0.28 + 0.22 * i), h * 0.125, '#efe3c2', { align: 'left', weight: 500, spacing: 0, max: w * 0.58 });
  }
};

const wheelEmblem: Draw = (g, w, h) => {
  g.fillStyle = '#9c7838';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2d1e08';
  g.fillStyle = '#2d1e08';
  g.lineWidth = w * 0.055;
  g.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
  // Crisp minimalist wheelchair/stroller silhouette
  g.lineWidth = w * 0.07;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.arc(w * 0.43, h * 0.63, w * 0.2, 0.35 * Math.PI, 1.65 * Math.PI);
  g.stroke();
  g.beginPath();
  g.arc(w * 0.48, h * 0.25, w * 0.075, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(w * 0.47, h * 0.35);
  g.lineTo(w * 0.47, h * 0.55);
  g.lineTo(w * 0.67, h * 0.55);
  g.lineTo(w * 0.74, h * 0.75);
  g.stroke();
};

const whatItLooksFor: Draw = (g, w, h) => {
  g.fillStyle = '#ece4cd';
  g.fillRect(0, 0, w, h);
  text(g, 'WHAT IT LOOKS FOR', w / 2, h * 0.1, h * 0.06, '#5a4a30', { spacing: 0.08, max: w * 0.88 });
  ['Warm skin', 'Breath', 'A heart, from afar', 'A face', 'Pupils that shrink'].forEach((s, i) => {
    const y = h * (0.24 + i * 0.13);
    g.fillStyle = '#c98a34';
    g.beginPath();
    g.arc(w * 0.14, y, h * 0.018, 0, 7);
    g.fill();
    text(g, s, w * 0.22, y, h * 0.062, '#2a251c', { align: 'left', weight: 500, spacing: 0.01, max: w * 0.7 });
  });
  text(g, 'It keeps nothing.', w / 2, h * 0.9, h * 0.055, '#5a4a30', { weight: 500, spacing: 0.01 });
};

// ---- 1. Armoured 7-metre squeeze (twin of Garden Tunnel's armour()) -----------------------------------------------------------------------

/**
 * Exact 7-metre armoured pressure-hull squeeze matching `greatLock/tunnel.ts`'s `armour()`, parameterized for both X and Z axes.
 */
export function buildArmouredSqueeze(k: Citadel, spec: SqueezeSpec): void {
  const halfLen = (spec.s1 - spec.s0) / 2;
  const cx = spec.axis === 'x' ? (spec.s0 + spec.s1) / 2 : spec.across;
  const cz = spec.axis === 'x' ? spec.across : (spec.s0 + spec.s1) / 2;
  const ry = spec.axis === 'x' ? 0 : -Math.PI / 2; // local +x maps to world +z when axis === 'z'
  const h = spec.height, w = spec.half, e = 0.14;

  const bore = (g: number): P2[] => {
    const r = e + g * 0.5, W = w + g, H = h + g;
    const p: P2[] = [[-W, 0]];
    for (let i = 0; i <= 7; i++) {
      const a = Math.PI - (Math.PI / 2) * (i / 7);
      p.push([-W + r + r * Math.cos(a), H - r + r * Math.sin(a)]);
    }
    for (let i = 0; i <= 7; i++) {
      const a = Math.PI / 2 - (Math.PI / 2) * (i / 7);
      p.push([W - r + r * Math.cos(a), H - r + r * Math.sin(a)]);
    }
    p.push([W, 0]);
    return p;
  };

  k.at(cx, spec.y, cz, ry, () => {
    const inner = bore(0), nIn = inward(inner);
    const len = halfLen * 2;
    // Continuous pressure-hull bore skin (UV in metres)
    const nu = 22, nv = inner.length - 1;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) {
      const [a, b] = inner[j]!;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        pos.push(-halfLen + len * u, b, a);
        uv.push(len * u, 3.7 * (j / nv));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
      }
    }
    const boreGeo = new THREE.BufferGeometry();
    boreGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    boreGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    boreGeo.setIndex(idx);
    boreGeo.computeVertexNormals();
    k.add(boreGeo, HULL, 0, 0, 0, 0, 0, 0, 'keep');

    // Studded anti-slip floor & chamfered end thresholds
    ground(k, -halfLen - 0.02, halfLen + 0.02, -w, w, 0.004, FLOOR_STUD);
    for (const s of [-1, 1]) {
      k.box(s * halfLen - 0.04, 0, -w, s * halfLen + 0.04, 0.012, w, STEEL, 0.003);
    }

    // Thick rings every 0.5 m; heavy burnished bronze rings at ends and centre
    for (let i = 0; i <= 14; i++) {
      const x = -halfLen + 0.06 + ((len - 0.12) * i) / 14;
      const big = i % 7 === 0;
      const ringSurf = big ? BRONZE_CAST : i % 2 ? HULL : tint(HULL, 0.82);
      mould(
        k,
        inner.map(([a, b]): V => [x, b, a]),
        (q) => [0, nIn[q]![1], nIn[q]![0]],
        () => [1, 0, 0],
        block2(big ? 0.15 : 0.1, big ? 0.05 : 0.036, 0.012),
        ringSurf,
      );
      if (!big) {
        for (const [a, b, rBolt] of [
          [-w + 0.004, 0.35, 0], [-w + 0.004, 0.8, 0], [-w + 0.004, 1.25, 0],
          [w - 0.004, 0.35, Math.PI], [w - 0.004, 0.8, Math.PI], [w - 0.004, 1.25, Math.PI],
        ] as const) {
          k.many(`dwSqBolt_${spec.id}`, (g) => g.add(rivet(0.02), STEEL), x + 0.13, b, a, rBolt);
        }
      }
    }

    // Both bolted concrete collar bulkheads matching Deep Way's horseshoe vault
    for (const [x, d] of [[-halfLen, -1], [halfLen, 1]] as const) {
      k.at(x, 0, 0, d < 0 ? -Math.PI / 2 : Math.PI / 2, () => {
        const outerArch = oval(spec.shellHalf - 0.001, spec.shellSpring, spec.shellCrown, 24, false);
        const sh = new THREE.Shape(
          [
            [-spec.shellHalf, 0],
            [-spec.shellHalf, spec.shellSpring],
            ...outerArch,
            [spec.shellHalf, spec.shellSpring],
            [spec.shellHalf, 0],
            [w, 0],
            ...[...bore(0)].reverse().slice(1, -1),
            [-w, 0],
          ].map(([a, b]) => new THREE.Vector2(a!, b!)),
        );
        k.add(new THREE.ShapeGeometry(sh, 4), COLLAR_CONCRETE, 0, 0, 0, 0, 0, 0, 'keep');

        for (const [g, W, D, m] of [
          [0.13, 0.26, 0.09, HULL],
          [0.02, 0.05, 0.12, BRONZE_CAST],
          [0.27, 0.03, 0.1, BRONZE_CAST],
        ] as const) {
          const q = bore(g), nq = inward(q);
          mould(k, q.map(([a, b]): V => [a, b, 0]), () => [0, 0, 1], (i) => [nq[i]![0], nq[i]![1], 0], block2(W, D, 0.018), m);
        }

        for (const [a, b] of [
          [-w - 0.15, 0.3], [-w - 0.15, 0.62], [-w - 0.15, 0.94], [-w - 0.15, 1.26],
          [w + 0.15, 0.3], [w + 0.15, 0.62], [w + 0.15, 0.94], [w + 0.15, 1.26],
          [-0.2, h + 0.15], [0, h + 0.15], [0.2, h + 0.15],
        ] as const) {
          k.turn([[0.03, 0], [0.03, 0.022], [0.022, 0.03], [0, 0.03]], STEEL, a, b, 0.09, 6, Math.PI / 2);
        }

        // Brass pressure-rating plaque centered above mouth
        k.at(0, h + 0.55, 0, 0, () => {
          k.box(-0.62, -0.14, 0, 0.62, 0.14, 0.02, G.brass, 0.006);
          k.print(1.18, 0.23, 420, squeezePlateText, 0, 0, 0.0215, 0, 0, 0, 'dwSqueezePlate', { r: 0.36, m: 0.5 });
        });

        for (const s of [-1, 1]) k.at(s * 0.84, 1.56, 0, 0, () => opal(k, 0.095));
        const sx = d < 0 ? -0.84 : 0.84;
        k.at(sx, 1.08, 0, 0, () => {
          k.box(-0.27, -0.23, 0, 0.27, 0.23, 0.02, SAGE_DARK, 0.01);
          k.print(0.5, 0.42, 420, sidewaysSign, 0, 0, 0.0215, 0, 0, 0, 'dwSidewaysSign');
        });
        k.lamp(0, 1.85, 0.42, 4.2, { reach: 4.5, color: LAMP });
      });
    }

    // Four caged warm ceiling work lamps recessed into the crown
    for (let i = 0; i < 4; i++) {
      const x = -halfLen + 0.85 + i * 1.77;
      k.at(x, h - 0.006, 0, 0, () => cagedCeilingLamp(k, 1.55, 2.35));
    }

    // Brass grab rails running full 7 m on both inner walls with real bracket standoffs
    for (const s of [-1, 1]) {
      const rz = s * (w - 0.045);
      k.rod([-halfLen + 0.1, 0.92, rz], [halfLen - 0.1, 0.92, rz], 0.011, G.brass, 8);
      for (let x = -halfLen + 0.35; x <= halfLen - 0.3; x += 1.6) {
        k.rod([x, 0.92, rz], [x, 0.92, s * w], 0.007, G.brass, 6);
      }
    }
  });
}

// ---- Human Check cabinet (shared by verification chambers and bypass corridors) -----------------------------------------------------------

function buildScannerCabinet(k: Citadel, spec: ChamberSpec): void {
  const s = spec.scanner;
  const compact = spec.kind === 'bypass';
  const D = s.depth;
  const hw = compact ? 0.56 : 0.62;
  const topH = compact ? 2.04 : 2.18;
  const ry = Math.atan2(s.nx, s.nz);
  const eyeY = s.eyeH;

  k.at(s.x, spec.y, s.z, ry, () => {
    k.shade(-hw - 0.04, hw + 0.04, 0, D + 0.16, 0.55);
    // Cream stove-enamel cabinet body (chamfered rounded plate)
    const body = rounded(-hw, 0, hw, topH, compact ? 0.09 : 0.14, 7).map(([a, b]): P2 => [a, Math.max(0, b)]);
    k.add(plate(body, D, compact ? 0.018 : 0.03), CABINET_CREAM);
    // Dark-sage kick plinth + brass horizontal trim bands
    k.box(-hw - 0.01, 0, 0, hw + 0.01, 0.16, D + 0.018, SAGE_DARK, 0.012);
    for (const y of [0.9, topH - 0.12]) {
      k.box(-hw + 0.01, y, 0.01, hw - 0.01, y + 0.02, D + 0.012, G.brass, 0.004);
    }

    // Breath-sensor louvre grille below the readout
    const gy0 = compact ? 0.28 : 0.3;
    const gy1 = compact ? 0.78 : 0.84;
    const gw = compact ? 0.44 : 0.5;
    k.add(plate(rounded(-gw, gy0, gw, gy1, 0.04, 4), 0.018, 0.005), SAGE, 0, 0, D);
    for (let i = 0; i < 7; i++) {
      const gx = -gw * 0.68 + (i * gw * 1.36) / 6;
      k.box(gx - 0.02, gy0 + 0.08, D + 0.014, gx + 0.02, gy1 - 0.08, D + 0.026, i % 2 ? G.brass : S.bakeliteBlack, 0.004);
    }

    // Turned multi-tier lens socket around eye-lens centre
    const rScale = compact ? 0.82 : 0.94;
    for (const [r, d, m] of [
      [0.24 * rScale, 0.026, SAGE_DARK],
      [0.21 * rScale, 0.056, G.brass],
      [0.165 * rScale, 0.044, S.bakeliteBlack],
      [0.14 * rScale, 0.068, G.brass],
    ] as const) {
      k.turn(
        [[0, 0], [r, 0], [r + 0.004, d * 0.5], [r - 0.015, d], [r - 0.042, d], [r - 0.046, d * 0.6], [0, d * 0.6]],
        m,
        0,
        eyeY,
        D,
        36,
        Math.PI / 2,
      );
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      k.add(rivet(0.008), STEEL, 0.225 * rScale * Math.cos(a), eyeY + 0.225 * rScale * Math.sin(a), D + 0.026);
    }

    // Warm & Pulse brass gauges flanking the enamel nameplate
    const gY = compact ? 1.8 : 1.92;
    const gX = compact ? 0.39 : 0.45;
    gauge(k, -gX, gY, D, compact ? 0.075 : 0.086, 'WARM', 0.86);
    gauge(k, gX, gY, D, compact ? 0.075 : 0.086, 'PULSE', 0.9);
    k.print(
      compact ? 0.5 : 0.58,
      compact ? 0.1 : 0.115,
      440,
      signboard('Human Check', 'LOOK HERE. BE YOURSELF.'),
      0,
      gY + 0.01,
      D + 0.004,
      0,
      0,
      0,
      'deepSecCabinetHeader',
    );

    // Recessed readout frame (dynamic canvas readout sits flush inside, drawn by live.ts)
    const ry0 = compact ? 0.95 : 1.0;
    const ry1 = compact ? 1.13 : 1.18;
    const rw = compact ? 0.44 : 0.48;
    k.add(plate(rounded(-rw, ry0, rw, ry1, 0.026, 4), 0.018, 0.005), S.bakeliteBlack, 0, 0, D);
    k.add(plate(rounded(-rw - 0.024, ry0 - 0.022, rw + 0.024, ry1 + 0.022, 0.032, 4), 0.012, 0.004), G.brass, 0, 0, D - 0.002);

    // Flanking rotary dials / indicator caps
    for (const side of [-1, 1]) {
      k.turn(
        [[0.036, 0], [0.038, 0.01], [0.028, 0.024], [0.024, 0.038], [0, 0.042]],
        side < 0 ? S.bakelite : G.brass,
        side * (hw - 0.14),
        eyeY - 0.09,
        D,
        18,
        Math.PI / 2,
      );
      k.turn([[0.02, 0], [0.022, 0.01], [0.009, 0.022], [0, 0.022]], G.brass, side * (hw - 0.14), eyeY + 0.12, D, 16, Math.PI / 2);
    }

    // "THIS MACHINE STANDS ALONE" plaque
    k.print(
      compact ? 0.72 : 0.84,
      compact ? 0.075 : 0.088,
      460,
      letters('THIS MACHINE STANDS ALONE. IT IS CONNECTED TO NOTHING.', '#efe3c2'),
      0,
      gy1 - 0.06,
      D + 0.02,
      0,
      0,
      0,
      'deepSecStandalone',
    );

    // Small explanatory wall card right next to the cabinet (only when room allows)
    if (!compact) {
      k.print(0.3, 0.4, 380, whatItLooksFor, hw + 0.22, 1.54, 0.008, 0, 0, 0, 'deepSecLooksFor');
    }

    // Calm floor medallion marking where the visitor stands
    k.flat(
      0.86,
      0.86,
      200,
      (g, w, H) => {
        g.strokeStyle = '#b48d48';
        g.lineWidth = w * 0.022;
        g.beginPath();
        g.arc(w / 2, H / 2, w * 0.45, 0, 7);
        g.stroke();
        g.lineWidth = w * 0.015;
        for (const side of [-1, 1]) {
          g.save();
          g.translate(w / 2 + side * w * 0.14, H * 0.5);
          g.beginPath();
          g.ellipse(0, -H * 0.06, w * 0.065, H * 0.13, 0.12 * side, 0, 7);
          g.stroke();
          g.beginPath();
          g.ellipse(-side * w * 0.01, H * 0.15, w * 0.05, H * 0.055, 0, 0, 7);
          g.stroke();
          g.restore();
        }
      },
      0,
      0.009,
      D + (compact ? 0.68 : 0.78),
      0,
      'deepSecFootMedallion',
    );
  });
}

// ---- 2. Deep Way Human-Verification Chambers (vcStart, vcMid) -----------------------------------------------------------------------------

/**
 * Heavy riveted steel exterior + pale cream-enamel interior verification chamber with warm cove lights,
 * brass handrails, signal bezels on both faces of both doors, and the retro Human Check cabinet.
 */
export function buildCheckChamber(k: Citadel, spec: ChamberSpec): void {
  const { x0, x1, z0, z1 } = spec.box;
  const y = spec.y, h = spec.h;
  const tSide = 0.15;
  const doors = [spec.doors.a, spec.doors.b];

  // Exterior riveted hull side plates & overhanging roof cap (fits flush inside Deep Way's ±1.3 m concrete arch)
  for (const [a, b, s] of [[x0 - tSide, x0, -1], [x1, x1 + tSide, 1]] as const) {
    k.box(a, y, z0 - 0.3, b, y + h, z1 + 0.3, HULL, 0.018);
    const faceX = s < 0 ? a : b;
    for (let i = 0; i < 4; i++) {
      const rz = z0 - 0.1 + (i * (z1 - z0 + 0.2)) / 3;
      k.add(block(faceX, y, rz - 0.05, faceX + s * 0.03, y + h + 0.05, rz + 0.05, 0.012), BRONZE_CAST);
    }
  }
  k.add(block(x0 - tSide - 0.02, y + h, z0 - 0.32, x1 + tSide + 0.02, y + h + 0.12, z1 + 0.32, 0.03), HULL);

  // Cream-enamel interior + studded floor (inset 4 mm inside the HULL bulkhead faces so zero coplanar z-fighting)
  innerWallsAndBox(k, x0 + 0.004, x1 - 0.004, z0 + 0.004, z1 - 0.004, y, h, doors, CREAM_ENAMEL);

  // Brass dado band on the interior long walls
  const cabIsEast = spec.scanner.nx < 0;
  for (const [x, s] of [[x0, 1], [x1, -1]] as const) {
    k.box(
      Math.min(x, x + s * 0.024),
      y + 0.96,
      z0 + 0.04,
      Math.max(x, x + s * 0.024),
      y + 0.99,
      z1 - 0.04,
      G.brass,
      0.004,
    );
    // Warm recessed cove light trough along top of both long walls
    k.box(
      Math.min(x, x + s * 0.055),
      y + h - 0.22,
      z0 + 0.12,
      Math.max(x, x + s * 0.055),
      y + h - 0.165,
      z1 - 0.12,
      BRONZE_CAST,
      0.006,
    );
    k.box(
      Math.min(x + s * 0.018, x + s * 0.048),
      y + h - 0.165,
      z0 + 0.15,
      Math.max(x + s * 0.018, x + s * 0.048),
      y + h - 0.135,
      z1 - 0.15,
      { c: LAMP, r: 0.45, m: 0, e: 3.1 },
      0.004,
    );
  }

  // Brass handrail on the long wall opposite the scanner cabinet
  if (cabIsEast) wallRail(k, x0, z0 + 0.15, z1 - 0.15, y + 0.92, 'z', 1);
  else wallRail(k, x1, z0 + 0.15, z1 - 0.15, y + 0.92, 'z', -1);

  // Build both steel bulkhead doorways (outer faces, vault collar filler, bronze jambs, pocket lintel, signals)
  for (const d of doors) {
    const outFace = d.insideSign > 0 ? d.p0 : d.p1;
    const inFace = d.insideSign > 0 ? d.p1 : d.p0;
    const mid = (d.p0 + d.p1) / 2;
    const hw = d.w / 2;

    // Thick steel wall bulkheads on left/right and header around the 1.5 m doorway opening
    k.box(x0 - tSide, y, d.p0, d.at - hw, y + h, d.p1, HULL, 0.012);
    k.box(d.at + hw, y, d.p0, x1 + tSide, y + h, d.p1, HULL, 0.012);
    k.box(d.at - hw - 0.01, y + d.h, d.p0, d.at + hw + 0.01, y + h, d.p1, HULL, 0.012);
    // Steel threshold plate
    k.box(d.at - hw, y - 0.004, d.p0, d.at + hw, y + 0.014, d.p1, STEEL, 0.003);

    // Outer face: bronze collar, hood rail, Deep Way concrete vault collar filler, rivets, opal sconce, signboard
    const outN = -d.insideSign;
    k.at(d.at, y, outFace, Math.atan2(0, outN), () => {
      const collarPts: V[] = [[-hw - 0.05, 0, 0], [-hw - 0.05, d.h + 0.05, 0], [hw + 0.05, d.h + 0.05, 0], [hw + 0.05, 0, 0]];
      mould(
        k,
        collarPts,
        () => [0, 0, 1],
        (i) => (i === 0 ? [-1, 0, 0] : i === 3 ? [1, 0, 0] : i === 1 ? [-0.707, 0.707, 0] : [0.707, 0.707, 0]),
        block2(0.1, 0.05, 0.012),
        BRONZE_CAST,
      );
      // Pocket door lintel bar + rivet line
      k.box(-hw - 0.16, d.h + 0.06, 0.01, hw + 0.16, d.h + 0.125, 0.07, STEEL, 0.008);
      for (let i = 0; i < 9; i++) {
        k.many(`vcRivet_${spec.id}`, (r) => r.add(rivet(0.018), STEEL), -1.05 + i * 0.262, d.h + 0.092, 0.072);
      }

      // Enamel signboard seated cleanly inside the horseshoe arch crown + flanking warm opal sconces
      k.print(0.92, 0.12, 380, signboard('Human Check', 'ONE DOOR AT A TIME'), 0, d.h + 0.16, 0.078, 0, 0, 0, 'deepSecChamberSign');
      for (const s of [-1, 1]) {
        k.at(s * 0.96, 1.9, 0.012, 0, () => opal(k, 0.068));
      }
      k.lamp(0, 1.95, 0.65, 4.4, { reach: 4.5, color: LAMP });
    });

    // Inner face bronze collar frame (clean trim around doorway from inside the cream chamber)
    k.at(d.at, y, inFace, Math.atan2(0, d.insideSign), () => {
      const collarPts: V[] = [[-hw - 0.04, 0, 0], [-hw - 0.04, d.h + 0.04, 0], [hw + 0.04, d.h + 0.04, 0], [hw + 0.04, 0, 0]];
      mould(
        k,
        collarPts,
        () => [0, 0, 1],
        (i) => (i === 0 ? [-1, 0, 0] : i === 3 ? [1, 0, 0] : i === 1 ? [-0.707, 0.707, 0] : [0.707, 0.707, 0]),
        block2(0.08, 0.036, 0.01),
        BRONZE_CAST,
      );
      k.print(1.05, 0.14, 380, signboard(d.side === 'a' ? 'One door at a time' : 'Through after check'), 0, d.h + 0.13, 0.012);
    });

    // 3-light signals on both faces of both doors
    const sOut = chamberSignalAt(d, 'out');
    const sIn = chamberSignalAt(d, 'in');
    signalHousing(k, sOut.x, sOut.y, sOut.z, sOut.nx, sOut.nz);
    signalHousing(k, sIn.x, sIn.y, sIn.z, sIn.nx, sIn.nz);

    // Keep doorway pocket interior cleanly darkened with bronze edge strips
    k.box(d.at - hw, y, Math.min(mid - 0.06, d.p0), d.at - hw + 0.02, y + d.h, d.p1, SAGE_DARK, 0.002);
    k.box(d.at + hw - 0.02, y, Math.min(mid - 0.06, d.p0), d.at + hw, y + d.h, d.p1, SAGE_DARK, 0.002);
  }

  // Retro Human Check eye-lens cabinet
  buildScannerCabinet(k, spec);

  // Warm interior ceiling lamps
  k.lamp((x0 + x1) / 2, y + h - 0.3, (z0 + z1) / 2, 6.2, { reach: 3.4, color: LAMP, cut: 0.05 });
  k.at((x0 + x1) / 2, y + h - 0.006, (z0 + z1) / 2, 0, () => cagedCeilingLamp(k, 0, 2));
}

// ---- 3. Disguised flush armoured bypass corridors (bpDw1, bpDw2, bpGarden) ----------------------------------------------------------------

/**
 * Wide armoured side corridor (1.8–1.9 m clear!) with ribbed pressure-hull reinforcement, cream-enamel interior panels,
 * caged overhead warm lamps, brass handrails, flush disguised doorway reveals with subtle tunnel-side brass emblems,
 * and the recessed Human Check eye-lens cabinet.
 */
export function buildBypassCorridor(k: Citadel, spec: ChamberSpec): void {
  const { x0, x1, z0, z1 } = spec.box;
  const y = spec.y, h = spec.h;
  const doors = [spec.doors.a, spec.doors.b];
  const isX = spec.axis === 'x';

  // Cream-enamel interior walls/ceiling + anti-slip studded floor
  innerWallsAndBox(k, x0, x1, z0, z1, y, h, doors, CREAM_ENAMEL);

  // Structural steel pressure-hull ribs with bronze center straps (clear of doorway jambs, framing the scanner alcove symmetrically)
  const ribPositions = isX
    ? [Math.min(spec.doors.a.at, spec.doors.b.at) + Math.max(spec.doors.a.w, spec.doors.b.w) / 2 + 0.14, spec.scanner.x - 1.9, spec.scanner.x + 1.9, Math.max(spec.doors.a.at, spec.doors.b.at) - Math.max(spec.doors.a.w, spec.doors.b.w) / 2 - 0.14]
    : [Math.min(spec.doors.a.at, spec.doors.b.at) + Math.max(spec.doors.a.w, spec.doors.b.w) / 2 + 0.14, spec.scanner.z - 1.9, spec.scanner.z + 1.9, Math.max(spec.doors.a.at, spec.doors.b.at) - Math.max(spec.doors.a.w, spec.doors.b.w) / 2 - 0.14];

  for (const pos of ribPositions) {
    if (isX) {
      for (const z of [z0, z1]) {
        const s = z === z0 ? 1 : -1;
        k.box(pos - 0.05, y, Math.min(z, z + s * 0.08), pos + 0.05, y + h, Math.max(z, z + s * 0.08), HULL, 0.012);
        k.box(pos - 0.022, y + 0.14, Math.min(z + s * 0.075, z + s * 0.092), pos + 0.022, y + h - 0.08, Math.max(z + s * 0.075, z + s * 0.092), BRONZE_CAST, 0.004);
      }
      k.box(pos - 0.055, y + h - 0.095, z0, pos + 0.055, y + h, z1, HULL, 0.012);
      k.box(pos - 0.022, y + h - 0.105, z0 + 0.08, pos + 0.022, y + h - 0.088, z1 - 0.08, BRONZE_CAST, 0.004);
    } else {
      for (const x of [x0, x1]) {
        const s = x === x0 ? 1 : -1;
        k.box(Math.min(x, x + s * 0.08), y, pos - 0.05, Math.max(x, x + s * 0.08), y + h, pos + 0.05, HULL, 0.012);
        k.box(Math.min(x + s * 0.075, x + s * 0.092), y + 0.14, pos - 0.022, Math.max(x + s * 0.075, x + s * 0.092), y + h - 0.08, pos + 0.022, BRONZE_CAST, 0.004);
      }
      k.box(x0, y + h - 0.095, pos - 0.055, x1, y + h, pos + 0.055, HULL, 0.012);
      k.box(x0 + 0.08, y + h - 0.105, pos - 0.022, x1 - 0.08, y + h - 0.088, pos + 0.022, BRONZE_CAST, 0.004);
    }
  }

  // Overhead warm caged bulkhead lamps down the centre of the corridor
  const cLo = isX ? x0 + 1.4 : z0 + 1.4;
  const cHi = isX ? x1 - 1.4 : z1 - 1.4;
  const lampCount = Math.max(3, Math.round((cHi - cLo) / 2.4) + 1);
  for (let i = 0; i < lampCount; i++) {
    const s = cLo + ((cHi - cLo) * i) / (lampCount - 1);
    const lx = isX ? s : (x0 + x1) / 2;
    const lz = isX ? (z0 + z1) / 2 : s;
    k.at(lx, y + h - 0.004, lz, isX ? 0 : Math.PI / 2, () => cagedCeilingLamp(k, 3.8, 4.4));
  }

  // Handrails along back wall (gapped around scanner cabinet) and along tunnel-side wall (gapped between doorways)
  const scAt = isX ? spec.scanner.x : spec.scanner.z;
  const backCoord = isX ? (spec.scanner.nz > 0 ? z0 : z1) : spec.scanner.nx > 0 ? x0 : x1;
  const backIn: 1 | -1 = isX ? (spec.scanner.nz > 0 ? 1 : -1) : spec.scanner.nx > 0 ? 1 : -1;
  wallRail(k, backCoord, isX ? x0 : z0, scAt - 0.72, y + 0.92, isX ? 'x' : 'z', backIn);
  wallRail(k, backCoord, scAt + 0.72, isX ? x1 : z1, y + 0.92, isX ? 'x' : 'z', backIn);

  const tunCoord = isX ? (spec.scanner.nz > 0 ? z1 : z0) : spec.scanner.nx > 0 ? x1 : x0;
  const tunIn: 1 | -1 = isX ? (spec.scanner.nz > 0 ? -1 : 1) : spec.scanner.nx > 0 ? -1 : 1;
  const sortedDoors = [...doors].sort((a, b) => a.at - b.at);
  wallRail(k, tunCoord, sortedDoors[0]!.at + sortedDoors[0]!.w / 2 + 0.22, sortedDoors[1]!.at - sortedDoors[1]!.w / 2 - 0.22, y + 0.92, isX ? 'x' : 'z', tunIn);

  // Subtle calm directional plaques on the end walls inside the corridor
  for (const end of [-1, 1] as const) {
    const ex = isX ? (end < 0 ? x0 + 0.006 : x1 - 0.006) : (x0 + x1) / 2;
    const ez = isX ? (z0 + z1) / 2 : end < 0 ? z0 + 0.006 : z1 - 0.006;
    const ery = isX ? (end < 0 ? Math.PI / 2 : -Math.PI / 2) : end < 0 ? 0 : Math.PI;
    k.at(ex, y + 1.62, ez, ery, () => {
      k.print(0.95, 0.22, 340, signboard('Level Bypass', 'LOOK INTO LENS AT CENTRE'), 0, 0, 0.006, 0, 0, 0, 'deepSecBypassSign');
    });
  }

  // Build both disguised flush armoured doorway reveals
  for (const d of doors) {
    const hw = d.w / 2;
    const tunFace = d.insideSign > 0 ? d.p0 : d.p1;
    const inFace = d.insideSign > 0 ? d.p1 : d.p0;
    const outN = -d.insideSign;
    const isTile = d.facade === 'tile';
    const revealSurf = HULL;

    // Deep passage reveals (0.60 m thick) + threshold plate + hairline dark rubber shadow gasket
    if (d.axis === 'z') {
      // Top soffit, left jamb, right jamb
      k.box(d.at - hw - 0.06, y + d.h, d.p0, d.at + hw + 0.06, y + d.h + 0.08, d.p1, revealSurf, 0.006);
      k.box(d.at - hw - 0.06, y, d.p0, d.at - hw, y + d.h + 0.04, d.p1, revealSurf, 0.006);
      k.box(d.at + hw, y, d.p0, d.at + hw + 0.06, y + d.h + 0.04, d.p1, revealSurf, 0.006);
      k.box(d.at - hw, y - 0.004, d.p0, d.at + hw, y + 0.012, d.p1, STEEL, 0.002);
      // Hairline gasket recessed 14 mm behind the tunnel wall plane
      const gz = tunFace + d.insideSign * 0.014;
      k.box(d.at - hw - 0.016, y, Math.min(gz, gz + d.insideSign * 0.04), d.at - hw, y + d.h, Math.max(gz, gz + d.insideSign * 0.04), S.rubber, 0.002);
      k.box(d.at + hw, y, Math.min(gz, gz + d.insideSign * 0.04), d.at + hw + 0.016, y + d.h, Math.max(gz, gz + d.insideSign * 0.04), S.rubber, 0.002);
      k.box(d.at - hw - 0.016, y + d.h, Math.min(gz, gz + d.insideSign * 0.04), d.at + hw + 0.016, y + d.h + 0.016, Math.max(gz, gz + d.insideSign * 0.04), S.rubber, 0.002);
      // Subtle razor-clean bronze trim lip on curved Garden Tunnel tile wall so curved cut meets straight doorway cleanly
      if (isTile) {
        k.at(d.at, y, tunFace, Math.atan2(0, outN), () => {
          const collar: V[] = [[-hw - 0.012, 0, 0], [-hw - 0.012, d.h + 0.012, 0], [hw + 0.012, d.h + 0.012, 0], [hw + 0.012, 0, 0]];
          mould(k, collar, () => [0, 0, 1], (i) => (i === 0 ? [-1, 0, 0] : i === 3 ? [1, 0, 0] : i === 1 ? [-0.707, 0.707, 0] : [0.707, 0.707, 0]), block2(0.024, 0.018, 0.004), BRONZE_CAST);
        });
      }
      // Inner bronze doorway collar + sign
      k.at(d.at, y, inFace, Math.atan2(0, d.insideSign), () => {
        const collar: V[] = [[-hw - 0.03, 0, 0], [-hw - 0.03, d.h + 0.03, 0], [hw + 0.03, d.h + 0.03, 0], [hw + 0.03, 0, 0]];
        mould(k, collar, () => [0, 0, 1], (i) => (i === 0 ? [-1, 0, 0] : i === 3 ? [1, 0, 0] : i === 1 ? [-0.707, 0.707, 0] : [0.707, 0.707, 0]), block2(0.06, 0.03, 0.008), BRONZE_CAST);
      });
    } else {
      k.box(d.p0, y + d.h, d.at - hw - 0.06, d.p1, y + d.h + 0.08, d.at + hw + 0.06, revealSurf, 0.006);
      k.box(d.p0, y, d.at - hw - 0.06, d.p1, y + d.h + 0.04, d.at - hw, revealSurf, 0.006);
      k.box(d.p0, y, d.at + hw, d.p1, y + d.h + 0.04, d.at + hw + 0.06, revealSurf, 0.006);
      k.box(d.p0, y - 0.004, d.at - hw, d.p1, y + 0.012, d.at + hw, STEEL, 0.002);
      const gx = tunFace + d.insideSign * 0.014;
      k.box(Math.min(gx, gx + d.insideSign * 0.04), y, d.at - hw - 0.016, Math.max(gx, gx + d.insideSign * 0.04), y + d.h, d.at - hw, S.rubber, 0.002);
      k.box(Math.min(gx, gx + d.insideSign * 0.04), y, d.at + hw, Math.max(gx, gx + d.insideSign * 0.04), y + d.h, d.at + hw + 0.016, S.rubber, 0.002);
      k.box(Math.min(gx, gx + d.insideSign * 0.04), y + d.h, d.at - hw - 0.016, Math.max(gx, gx + d.insideSign * 0.04), y + d.h + 0.016, d.at + hw + 0.016, S.rubber, 0.002);
      k.at(inFace, y, d.at, Math.atan2(d.insideSign, 0), () => {
        const collar: V[] = [[-hw - 0.03, 0, 0], [-hw - 0.03, d.h + 0.03, 0], [hw + 0.03, d.h + 0.03, 0], [hw + 0.03, 0, 0]];
        mould(k, collar, () => [0, 0, 1], (i) => (i === 0 ? [-1, 0, 0] : i === 3 ? [1, 0, 0] : i === 1 ? [-0.707, 0.707, 0] : [0.707, 0.707, 0]), block2(0.06, 0.03, 0.008), BRONZE_CAST);
      });
    }

    // Inner 3-light signal housing; discreet tunnel-face glowing brass status pin
    const sIn = chamberSignalAt(d, 'in');
    const sOut = chamberSignalAt(d, 'out');
    signalHousing(k, sIn.x, sIn.y, sIn.z, sIn.nx, sIn.nz);
    bypassTunnelPin(k, sOut.x, sOut.y, sOut.z, sOut.nx, sOut.nz);
  }

  // Compact recessed Human Check eye-lens cabinet
  buildScannerCabinet(k, spec);
}

// ---- 4. Moving door leaves (local origin at doorway center floor; +z faces inside, -z faces tunnel) --------------------------------------

/**
 * Moving door leaf built about its local origin `(0, 0, 0)` on the floor:
 * - Steel bulkhead leaf (`vcStart`, `vcMid`): ribbed armour plate, bronze stiles, rivets, glowing round porthole, brass grab bars.
 * - Disguised flush armoured vault slab (`bpDw1`, `bpDw2`, `bpGarden`): matching concrete/glazed tile on the tunnel face (`-z`) with
 *   razor-clean hairline chamfer & subtle brass wheelchair emblem, heavy ribbed steel & porthole on the chamber face (`+z`).
 */
export function buildChamberLeaf(k: Citadel, spec: ChamberSpec, which: DoorSide): void {
  const d = spec.doors[which];
  const hw = d.w / 2;
  const h = d.h;

  if (spec.kind === 'chamber') {
    const t = 0.045;
    k.add(block(-hw + 0.006, 0.015, -t, hw - 0.006, h + 0.02, t, 0.012), HULL);
    // Rubber floor sweep seal
    k.box(-hw + 0.008, 0, -t * 0.65, hw - 0.008, 0.02, t * 0.65, S.rubber, 0.003);
    for (const s of [0, Math.PI]) {
      k.at(0, 0, 0, s, () => {
        for (const ry of [0.24, 0.96, 1.92]) {
          k.box(-hw + 0.04, ry - 0.048, t - 0.005, hw - 0.04, ry + 0.048, t + 0.022, HULL, 0.01);
        }
        for (const rx of [-hw + 0.065, hw - 0.065]) {
          k.box(rx - 0.04, 0.05, t - 0.005, rx + 0.04, h - 0.04, t + 0.02, BRONZE_CAST, 0.008);
        }
        for (let i = 0; i < 6; i++) {
          for (const ry of [0.24, 0.96, 1.92]) {
            k.many(`vcLeafRiv_${d.id}`, (b) => b.add(rivet(0.012), STEEL), -hw + 0.16 + (i * (d.w - 0.32)) / 5, ry, t + 0.022);
          }
        }
        // Glowing round porthole + bronze bezel flange
        k.turn([[0.195, 0], [0.205, 0.016], [0.18, 0.036], [0.15, 0.036], [0.145, 0.008]], BRONZE_CAST, 0, 1.48, t - 0.004, 30, Math.PI / 2);
        k.add(new THREE.CircleGeometry(0.148, 26), { c: [1, 0.82, 0.58], r: 0.25, m: 0, e: 0.85, p: PAT.lit }, 0, 1.48, t + 0.008);
        // Vertical brass grab bar
        k.rod([hw - 0.22, 0.72, t + 0.065], [hw - 0.22, 1.24, t + 0.065], 0.015, G.brass, 10);
        for (const hy of [0.77, 1.19]) k.rod([hw - 0.22, hy, t], [hw - 0.22, hy, t + 0.065], 0.01, G.brass, 8);
      });
    }
    return;
  }

  // Disguised flush armoured vault slab (0.14 m thick: -0.07 tunnel face .. +0.07 inner face)
  const facadeSurf: Surf = d.facade === 'tile' ? gardenTile(d.tileT ?? 0.9) : { ...S.concrete };
  // Core armoured steel backing (`-0.012 .. +0.07`)
  k.add(block(-hw + 0.004, 0.01, -0.012, hw - 0.004, h - 0.004, 0.07, 0.008), HULL);
  // Disguised outer cladding slab (`-0.07 .. -0.012`) flush to tunnel plane (`z = -0.07`)
  k.add(block(-hw + 0.002, 0.006, -0.07, hw - 0.002, h - 0.002, -0.012, 0.004), facadeSurf);
  // Subtle rubber hermetic edge gasket recessed behind the hairline bevel
  k.box(-hw - 0.002, 0.004, -0.056, -hw + 0.006, h + 0.002, 0.055, S.rubber, 0.001);
  k.box(hw - 0.006, 0.004, -0.056, hw + 0.002, h + 0.002, 0.055, S.rubber, 0.001);
  k.box(-hw - 0.002, h - 0.006, -0.056, hw + 0.002, h + 0.002, 0.055, S.rubber, 0.001);

  // Subtle tunnel-face brass wheelchair/stroller emblem (no loud door handle — calm flush disguise!)
  k.at(0, 0, -0.07, Math.PI, () => {
    k.add(plate(rounded(-0.07, 1.31, 0.07, 1.45, 0.014, 4), 0.008, 0.002), d.facade === 'tile' ? BRONZE_CAST : G.brass, 0, 0, 0);
    k.print(0.118, 0.118, 480, wheelEmblem, 0, 1.38, 0.0095, 0, 0, 0, 'deepSecLeafWheelIcon', { r: 0.34, m: 0.55 });
  });

  // Heavy ribbed steel inner face (`+0.07`), visible inside the bypass corridor
  for (const ry of [0.24, 0.96, 1.88]) {
    k.box(-hw + 0.04, ry - 0.044, 0.065, hw - 0.04, ry + 0.044, 0.09, HULL, 0.009);
  }
  for (const rx of [-hw + 0.06, hw - 0.06]) {
    k.box(rx - 0.036, 0.05, 0.065, rx + 0.036, h - 0.04, 0.088, BRONZE_CAST, 0.008);
  }
  for (let i = 0; i < 6; i++) {
    for (const ry of [0.24, 0.96, 1.88]) {
      k.many(`bpLeafRiv_${d.id}`, (b) => b.add(rivet(0.011), STEEL), -hw + 0.16 + (i * (d.w - 0.32)) / 5, ry, 0.09);
    }
  }
  // Inner porthole + brass pull handle + calm instruction plaque
  k.turn([[0.175, 0], [0.185, 0.014], [0.16, 0.032], [0.135, 0.032], [0.13, 0.008]], BRONZE_CAST, 0, 1.48, 0.065, 28, Math.PI / 2);
  k.add(new THREE.CircleGeometry(0.132, 24), { c: [1, 0.82, 0.58], r: 0.25, m: 0, e: 0.8, p: PAT.lit }, 0, 1.48, 0.076);
  k.rod([hw - 0.2, 0.72, 0.125], [hw - 0.2, 1.24, 0.125], 0.015, G.brass, 10);
  for (const hy of [0.77, 1.19]) k.rod([hw - 0.2, hy, 0.068], [hw - 0.2, hy, 0.125], 0.01, G.brass, 8);
  k.print(0.56, 0.1, 420, signboard('Press E', 'ONE DOOR AT A TIME'), 0, 1.16, 0.072, 0, 0, 0, 'deepSecLeafSign');
}
