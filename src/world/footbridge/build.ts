import * as THREE from 'three';
import { FOOTBRIDGE, type FootbridgeFlight } from '../../layout';
import { beam, box } from '../shed/common';
import { ball, beamYZ, disc, post, rod } from '../gates/geo';
import { BRIDGE_PIERS } from './data';

export interface BridgeParts {
  iron: THREE.BufferGeometry[];
  brass: THREE.BufferGeometry[];
  wood: THREE.BufferGeometry[];
  /** Lamp globes: world centre + radius. */
  lamps: { p: THREE.Vector3; r: number }[];
  glass: THREE.BufferGeometry[];
}

const F = FOOTBRIDGE;
/** Everything is derived from FOOTBRIDGE: no literal heights. Structure stops at |x| = structureX, short of the roof. */
const X0 = F.structureXMin;
const X1 = F.structureXMax;
const ZS = F.zMin + 0.1; // south girder centre line
const ZN = F.zMax - 0.1;
const DECK = F.deckTopY;
/** Girder bottom chord = the soffit over the tracks (clears the Flagship's towers). */
const Y_BOT = F.soffitY;
/** Parapet (girder top) above the deck. */
const Y_TOP = DECK + F.parapetHeight;
const GAPS = F.stairCentersX.map((c) => [c - 1.62, c + 1.62] as const);
/** Parapet lamps: midway between neighbouring stairs, beside the deck ends, and out over the outer tracks. */
const PARAPET_LAMP_XS: readonly number[] = (() => {
  const cs = F.stairCentersX;
  const mids = cs.slice(1).map((c, i) => (c + cs[i]!) / 2);
  const ends = [F.walkXMin - 1.2, F.walkXMax + 1.2, X0 + 1.2, X1 - 1.2];
  return [...mids, ...ends];
})();
/** Pier z positions (shared with the collision list). */
const PZS = F.zMin + 0.2;
const PZN = F.zMax - 0.2;

// canopy arch (YZ): springing at the parapet top, semicircle-ish
const SPRING_Y = Y_TOP + 0.05;
const HALF = (F.zMax - F.zMin) / 2 - 0.1;
const RISE = 1.75;
const ARC_R = (HALF * HALF + RISE * RISE) / (2 * RISE);
const ARC_CY = SPRING_Y + RISE - ARC_R;
const archY = (dz: number): number => ARC_CY + Math.sqrt(Math.max(0, ARC_R * ARC_R - dz * dz));

/** Lattice girder band between x=a..b, z centre zc, y0..y1: chords, posts, X lattice, rosettes. */
function girderBand(p: BridgeParts, a: number, b: number, zc: number, y0: number, y1: number, pitch = 1.3): void {
  const n = Math.max(1, Math.round((b - a) / pitch));
  const pw = (b - a) / n;
  p.iron.push(box(a, b, y0, y0 + 0.17, zc - 0.075, zc + 0.075));
  p.iron.push(box(a, b, y1 - 0.15, y1, zc - 0.075, zc + 0.075));
  p.iron.push(box(a, b, y0 + 0.17, y0 + 0.2, zc - 0.095, zc + 0.095));
  p.iron.push(box(a, b, y1 - 0.18, y1 - 0.15, zc - 0.095, zc + 0.095));
  const yl = y0 + 0.17;
  const yh = y1 - 0.15;
  const ym = (yl + yh) / 2;
  for (let i = 0; i <= n; i++) {
    const x = a + i * pw;
    p.iron.push(box(x - 0.04, x + 0.04, y0, y1, zc - 0.06, zc + 0.06));
    if (i < n) {
      p.iron.push(beam([x, yl], [x + pw, yh], 0.06, 0.09, zc, 0.0));
      p.iron.push(beam([x, yh], [x + pw, yl], 0.06, 0.09, zc, 0.0));
      p.iron.push(disc(x + pw / 2, ym, zc, 0.12, 0.16, 14));
      for (const sz of [-1, 1]) p.brass.push(disc(x + pw / 2, ym, zc + sz * 0.088, 0.05, 0.012, 12));
    }
  }
}

function archRib(p: BridgeParts, x: number): void {
  const seg = 14;
  const th0 = Math.asin(HALF / ARC_R);
  const pt = (th: number, r: number): [number, number] => [ARC_CY + r * Math.cos(th), r * Math.sin(th)];
  const prev: Record<number, [number, number]> = {};
  const prevIn: Record<number, [number, number]> = {};
  for (let i = 0; i <= seg; i++) {
    const th = -th0 + (2 * th0 * i) / seg;
    const o = pt(th, ARC_R + 0.1);
    const inn = pt(th, ARC_R - 0.0);
    if (i > 0) {
      p.iron.push(beamYZ(ZC + prev[i - 1]![1], prev[i - 1]![0], ZC + o[1], o[0], 0.07, 0.1, x));
      p.iron.push(beamYZ(ZC + prevIn[i - 1]![1], prevIn[i - 1]![0], ZC + inn[1], inn[0], 0.05, 0.07, x));
    }
    if (i % 2 === 1 && i > 0 && i < seg) p.iron.push(beamYZ(ZC + inn[1], inn[0], ZC + o[1], o[0], 0.04, 0.05, x));
    prev[i] = o;
    prevIn[i] = inn;
  }
  // zig-zag between inner and outer boom
  for (let i = 0; i < seg; i++) {
    const th = -th0 + (2 * th0 * i) / seg;
    const th2 = -th0 + (2 * th0 * (i + 1)) / seg;
    const a = i % 2 === 0 ? pt(th, ARC_R) : pt(th, ARC_R + 0.1);
    const b = i % 2 === 0 ? pt(th2, ARC_R + 0.1) : pt(th2, ARC_R);
    p.iron.push(beamYZ(ZC + a[1], a[0], ZC + b[1], b[0], 0.025, 0.04, x));
  }
  // springing roundels + crown finial
  for (const s of [-1, 1]) {
    p.iron.push(disc(x, SPRING_Y + 0.22, ZC + s * (HALF - 0.02), 0.09, 0.06, 12).rotateY(0));
  }
  p.iron.push(post(x, archY(0) + 0.1, archY(0) + 0.26, ZC, 0.03, 8));
  p.brass.push(ball(x, archY(0) + 0.3, ZC, 0.045, 10));
}

const ZC = F.centerZ;

/** Concave spandrel bracket in the XY plane, tip at the column face (x=0,y=0), reaching +x * side and rising to y = drop. */
export function bracketGeometry(side: 1 | -1, reach = 1.0, drop = 0.9): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(side * reach, drop);
  s.lineTo(0, drop);
  s.closePath();
  // concave hypotenuse: replace the straight edge with a curve
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.quadraticCurveTo(side * reach * 0.12, drop * 0.55, side * reach, drop);
  sh.lineTo(0, drop);
  sh.closePath();
  const hole = (u: number, v: number, r: number): void => {
    const h = new THREE.Path();
    h.absarc(side * u, v, r, 0, Math.PI * 2, true);
    sh.holes.push(h);
  };
  hole(reach * 0.22, drop * 0.7, drop * 0.14);
  hole(reach * 0.5, drop * 0.9 - 0.02, drop * 0.05);
  hole(reach * 0.1, drop * 0.38, drop * 0.045);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, -drop, -0.05);
  return g;
}

/** Cast-iron column of height h: moulded base, plain shaft with two banding rings, bell capital (all sizes fixed). */
function columnGeometry(h: number, k = 1): THREE.BufferGeometry[] {
  const pts = [
    [0.001, 0], [0.34, 0], [0.34, 0.12], [0.26, 0.2], [0.22, 0.3], [0.2, 0.5], [0.2, h - 0.8], [0.23, h - 0.68], [0.23, h - 0.6],
    [0.2, h - 0.52], [0.2, h - 0.35], [0.3, h - 0.2], [0.32, h], [0.001, h],
  ].map(([x, y]) => new THREE.Vector2(x! * k, y!));
  const out: THREE.BufferGeometry[] = [new THREE.LatheGeometry(pts, 16)];
  for (const f of [1 / 3, 2 / 3]) out.push(post(0, h * f - 0.05, h * f + 0.05, 0, 0.245 * k, 16));
  return out;
}

/** Height of the stair's pitch line (tread centres) at z on flight f. */
const pitchY = (f: FootbridgeFlight, z: number): number => f.yFrom + (z - f.zFrom) * F.stairSlope;

/** Balustrade run in the YZ plane at x from (za, ya) to (zb, yb): posts, X lattice, rails, brass handrail. */
function balustrade(p: BridgeParts, x: number, za: number, ya: number, zb: number, yb: number, pitch = 0.9): void {
  const H = 0.95;
  const n = Math.max(1, Math.round(Math.hypot(zb - za, yb - ya) / pitch));
  const at = (i: number): [number, number] => [za + ((zb - za) * i) / n, ya + ((yb - ya) * i) / n];
  for (let i = 0; i <= n; i++) {
    const [z, y] = at(i);
    p.iron.push(box(x - 0.025, x + 0.025, y + 0.1, y + H, z - 0.025, z + 0.025));
    if (i < n) {
      const [z1, y1] = at(i + 1);
      p.iron.push(beamYZ(z, y + 0.2, z1, y1 + H - 0.06, 0.018, 0.03, x));
      p.iron.push(beamYZ(z, y + H - 0.06, z1, y1 + 0.2, 0.018, 0.03, x));
    }
  }
  p.iron.push(beamYZ(za, ya + 0.1, zb, yb + 0.1, 0.03, 0.04, x));
  p.iron.push(beamYZ(za, ya + H - 0.03, zb, yb + H - 0.03, 0.03, 0.04, x));
  p.brass.push(rod([x, ya + H + 0.05, za], [x, yb + H + 0.05, zb], 0.032, 10));
}

/** Newel post with a brass cap and lamp globe, standing on (x, y, z). */
function newel(p: BridgeParts, x: number, y: number, z: number): void {
  p.iron.push(box(x - 0.08, x + 0.08, y, y + 0.2, z - 0.08, z + 0.08));
  p.iron.push(box(x - 0.055, x + 0.055, y + 0.2, y + 1.22, z - 0.055, z + 0.055));
  p.brass.push(box(x - 0.075, x + 0.075, y + 1.22, y + 1.26, z - 0.075, z + 0.075));
  p.brass.push(post(x, y + 1.26, y + 1.33, z, 0.045, 10));
  p.lamps.push({ p: new THREE.Vector3(x, y + 1.45, z), r: 0.115 });
  p.brass.push(post(x, y + 1.57, y + 1.6, z, 0.06, 10));
  p.brass.push(ball(x, y + 1.64, z, 0.03, 8));
}

/**
 * One island stair, straight flights climbing north with intermediate landings, exactly at FOOTBRIDGE.stairFlights /
 * stairLandings (navigation reads the same table). Treads sit centred on the 7:12 pitch line like every station stair;
 * each landing is carried on a pair of cast-iron columns under its stringers.
 */
function stair(p: BridgeParts, c: number): void {
  const hw = F.stairHalfWidth;
  const sx = hw + 0.06; // stringer / balustrade line
  const rise = F.stairRise;
  const t = F.stairTread;
  for (const f of F.stairFlights) {
    for (let k = 0; k < f.risers; k++) {
      const z0 = f.zFrom + t * k;
      const top = f.yFrom + rise * (k + 0.5);
      p.wood.push(box(c - hw - 0.02, c + hw + 0.02, top - 0.05, top, z0 - 0.035, z0 + t));
      p.wood.push(box(c - hw - 0.02, c + hw + 0.02, top - rise, top - 0.05, z0, z0 + 0.025));
      p.brass.push(box(c - hw + 0.04, c + hw - 0.04, top - 0.004, top + 0.004, z0 - 0.034, z0 + 0.01));
    }
    // sloping iron soffit plate under the treads
    const sy = (z: number): number => pitchY(f, z) - rise / 2 - 0.08;
    p.iron.push(beamYZ(f.zFrom, sy(f.zFrom), f.zTo, sy(f.zTo), 0.08, 2 * hw, c));
    for (const s of [-1, 1]) {
      const x = c + s * sx;
      // stringer plate with a moulded top edge, and a shallow lattice web beneath it
      p.iron.push(beamYZ(f.zFrom - 0.1, pitchY(f, f.zFrom - 0.1) - 0.12, f.zTo + 0.1, pitchY(f, f.zTo + 0.1) - 0.12, 0.42, 0.09, x));
      p.iron.push(beamYZ(f.zFrom - 0.1, pitchY(f, f.zFrom - 0.1) + 0.1, f.zTo + 0.1, pitchY(f, f.zTo + 0.1) + 0.1, 0.05, 0.13, x));
      const webTop = (z: number): number => pitchY(f, z) - 0.33;
      const webBot = (z: number): number => pitchY(f, z) - 0.95;
      if (f.yFrom > 0.5) {
        p.iron.push(beamYZ(f.zFrom, webBot(f.zFrom), f.zTo, webBot(f.zTo), 0.07, 0.08, x));
        const n = Math.max(1, Math.round((f.zTo - f.zFrom) / 0.9));
        const w = (f.zTo - f.zFrom) / n;
        for (let i = 0; i < n; i++) {
          const za = f.zFrom + i * w;
          const zb = za + w;
          p.iron.push(beamYZ(za, webBot(za), zb, webTop(zb), 0.04, 0.06, x));
          p.iron.push(beamYZ(za, webTop(za), zb, webBot(zb), 0.04, 0.06, x));
          p.iron.push(beamYZ(za, webBot(za), za, webTop(za), 0.035, 0.06, x));
          p.brass.push(disc(x + s * 0.035, (webTop(za + w / 2) + webBot(za + w / 2)) / 2, za + w / 2, 0.05, 0.012, 10).rotateY(Math.PI / 2));
        }
      }
      balustrade(p, x, f.zFrom, f.yFrom, f.zTo, f.yTo);
    }
  }
  // landings: timber floor on an iron frame, flat balustrades, a column pair under the stringers
  for (const l of F.stairLandings) {
    p.wood.push(box(c - hw - 0.02, c + hw + 0.02, l.y - 0.12, l.y, l.zMin, l.zMax));
    p.brass.push(box(c - hw + 0.04, c + hw - 0.04, l.y, l.y + 0.004, l.zMin - 0.004, l.zMin + 0.03));
    p.iron.push(box(c - sx - 0.05, c + sx + 0.05, l.y - 0.42, l.y - 0.12, l.zMin - 0.05, l.zMin + 0.07));
    p.iron.push(box(c - sx - 0.05, c + sx + 0.05, l.y - 0.42, l.y - 0.12, l.zMax - 0.07, l.zMax + 0.05));
    p.iron.push(box(c - hw, c + hw, l.y - 0.2, l.y - 0.12, l.zMin, l.zMax));
    const zc = (l.zMin + l.zMax) / 2;
    for (const s of [-1, 1]) {
      const x = c + s * sx;
      p.iron.push(box(x - 0.045, x + 0.045, l.y - 0.42, l.y + 0.1, l.zMin - 0.1, l.zMax + 0.1));
      balustrade(p, x, l.zMin, l.y, l.zMax, l.y, 0.8);
      p.iron.push(box(x - 0.06, x + 0.06, l.y + 0.1, l.y + 1.02, l.zMin - 0.06, l.zMin + 0.06));
      p.iron.push(box(x - 0.06, x + 0.06, l.y + 0.1, l.y + 1.02, l.zMax - 0.06, l.zMax + 0.06));
      p.brass.push(ball(x, l.y + 1.07, l.zMin, 0.045, 8), ball(x, l.y + 1.07, l.zMax, 0.045, 8));
      const ch = l.y - 0.42;
      for (const g of columnGeometry(ch, 0.62)) p.iron.push(g.translate(x, 0, zc));
      for (const d of [-1, 1] as const) p.iron.push(bracketGeometry(d, 0.7, 0.55).rotateY(Math.PI / 2).translate(x, ch, zc));
    }
  }
  // newels: lamp posts at the stair foot and at the deck head
  for (const s of [-1, 1]) {
    newel(p, c + s * sx, 0, F.stairBottomZ - 0.1);
    newel(p, c + s * sx, DECK, F.stairTopZ - 0.05);
  }
  // back portal under the stair head between the piers (closes the volume under the deck)
  const bz = F.stairTopZ + 0.1;
  const px0 = c - sx;
  const px1 = c + sx;
  p.iron.push(box(px0 - 0.04, px1 + 0.04, 0, 0.18, bz - 0.06, bz + 0.06));
  const top = F.stairLandings.at(-1)!.y - 0.42; // portal stops under the top landing level, the rest is open
  const tiers = [1, 2, 3].map((i) => (i * top) / 4);
  for (const yy of tiers) p.iron.push(box(px0 - 0.04, px1 + 0.04, yy, yy + 0.1, bz - 0.06, bz + 0.06));
  for (let yi = 0; yi < 4; yi++) {
    const ya = yi === 0 ? 0.18 : tiers[yi - 1]! + 0.1;
    const yb = [...tiers, top][yi]!;
    p.iron.push(beam([px0, ya], [px1, yb], 0.07, 0.1, bz, 0));
    p.iron.push(beam([px0, yb], [px1, ya], 0.07, 0.1, bz, 0));
    p.iron.push(box(c - 0.04, c + 0.04, ya, yb, bz - 0.05, bz + 0.05));
    p.brass.push(disc(c, (ya + yb) / 2, bz - 0.07, 0.11, 0.02, 16));
  }
  p.iron.push(box(px0 - 0.04, px1 + 0.04, top, top + 0.12, bz - 0.06, bz + 0.06));
  // brass threshold at the deck
  p.brass.push(box(c - hw - 0.02, c + hw + 0.02, DECK, DECK + 0.007, F.stairTopZ, F.stairTopZ + 0.2));
}

/** Collapsible lattice gate across the deck at |x| = 21.8 (reads as the end of the open section). */
function endGate(p: BridgeParts, x: number): void {
  const z0 = F.zMin + 0.2;
  const z1 = F.zMax - 0.2;
  const cell = 0.4;
  const n = Math.round((z1 - z0) / cell);
  const w = (z1 - z0) / n;
  for (let i = 0; i <= n; i++) p.iron.push(box(x - 0.02, x + 0.02, DECK, DECK + 2.2, z0 + i * w - 0.02, z0 + i * w + 0.02));
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    const ya = DECK + 0.1 + r * 0.42;
    const yb = ya + 0.42;
    for (let i = 0; i < n; i++) {
      const za = z0 + i * w;
      const zb = za + w;
      if (archY(((za + zb) / 2) - ZC) - 0.12 < yb) continue;
      p.iron.push(beamYZ(za, ya, zb, yb, 0.025, 0.035, x));
      p.iron.push(beamYZ(za, yb, zb, ya, 0.025, 0.035, x));
    }
  }
  p.brass.push(box(x - 0.045, x + 0.045, DECK, DECK + 0.12, z0 - 0.06, z1 + 0.06));
  p.brass.push(box(x - 0.045, x + 0.045, DECK + 2.1, DECK + 2.18, z0 - 0.04, z1 + 0.04));
  p.brass.push(disc(x, DECK + 1.0, ZC, 0.09, 0.14, 16));
}

export function buildBridgeParts(): BridgeParts {
  const p: BridgeParts = { iron: [], brass: [], wood: [], lamps: [], glass: [] };

  // --- girders: north continuous, south split by stair gaps (lower band continues) ---
  girderBand(p, X0, X1, ZN, Y_BOT, Y_TOP);
  const gaps = GAPS;
  const segs: [number, number][] = [];
  let cur: number = X0;
  for (const [a, b] of gaps) {
    segs.push([cur, a]);
    cur = b;
  }
  segs.push([cur, X1]);
  for (const [a, b] of segs) girderBand(p, a, b, ZS, Y_BOT, Y_TOP);
  for (const [a, b] of gaps) {
    girderBand(p, a, b, ZS, Y_BOT, DECK + 0.05, 0.8);
    // end posts of the parapet at the opening
    for (const x of [a, b]) {
      p.iron.push(box(x - 0.06, x + 0.06, DECK, Y_TOP + 0.05, ZS - 0.08, ZS + 0.08));
      p.brass.push(ball(x, Y_TOP + 0.12, ZS, 0.06, 10));
    }
  }
  // handrails (brass) along both parapets, gaps at the stairs on the south side
  const rail = (a: number, b: number, z: number): void => void p.brass.push(rod([a, Y_TOP + 0.07, z], [b, Y_TOP + 0.07, z], 0.034, 10));
  rail(X0, X1, ZN);
  for (const [a, b] of segs) rail(a, b, ZS);
  p.brass.push(box(X0, X1, Y_TOP - 0.01, Y_TOP + 0.01, ZN - 0.1, ZN + 0.1));
  // finials every ~2.6 m on the parapet posts
  for (let x = X0; x <= X1 + 0.01; x += 2.6) {
    p.brass.push(ball(x, Y_TOP + 0.1, ZN, 0.04, 8));
  }

  // --- deck: timber over iron cross beams ---
  const dz0 = F.zMin + 0.2;
  const dz1 = F.zMax - 0.2;
  p.wood.push(box(X0, X1, DECK - 0.12, DECK, dz0, dz1));
  for (let x = X0 + 0.65; x < X1; x += 1.3) p.iron.push(box(x - 0.06, x + 0.06, Y_BOT + 0.15, DECK - 0.12, dz0, dz1));
  for (const z of [ZC - 0.7, ZC + 0.7]) p.iron.push(box(X0, X1, Y_BOT + 0.2, DECK - 0.12, z - 0.07, z + 0.07));
  p.iron.push(box(X0, X1, Y_BOT + 0.1, Y_BOT + 0.2, dz0, dz1));
  // brass plank seams
  for (let x = X0 + 1.3; x < X1; x += 1.3) p.brass.push(box(x - 0.012, x + 0.012, DECK, DECK + 0.004, dz0, dz1));
  p.brass.push(box(X0, X1, DECK, DECK + 0.004, ZC - 0.015, ZC + 0.015));

  // --- canopy ribs every 2.6 m (aligned with panels), purlins ---
  for (let x = X0 + 0.65; x < X1; x += 2.6) archRib(p, x);
  for (const dz of [0, -1.0, 1.0]) {
    const y = archY(dz) + 0.1;
    p.iron.push(box(X0, X1, y - 0.04, y + 0.04, ZC + dz - 0.04, ZC + dz + 0.04));
  }
  // glass: one long arch sheet
  const glassGeo = arcSheetZ();
  p.glass.push(glassGeo);

  // --- parapet lamps on brass arms ---
  for (const x of PARAPET_LAMP_XS) {
    for (const [zc, s] of [
      [ZS, 1],
      [ZN, -1],
    ] as const) {
      if (zc === ZS && GAPS.some(([a, b]) => x > a - 0.3 && x < b + 0.3)) continue;
      p.brass.push(rod([x, Y_TOP - 0.08, zc + s * 0.09], [x, Y_TOP + 0.38, zc + s * 0.5], 0.022, 8));
      p.brass.push(rod([x, Y_TOP + 0.38, zc + s * 0.5], [x, Y_TOP + 0.5, zc + s * 0.55], 0.016, 8));
      p.lamps.push({ p: new THREE.Vector3(x, Y_TOP + 0.5, zc + s * 0.58), r: 0.085 });
      p.brass.push(post(x, Y_TOP + 0.6, Y_TOP + 0.65, zc + s * 0.58, 0.05, 10));
    }
  }

  // --- piers + brackets (stair portals on the islands) ---
  const col = columnGeometry(Y_BOT);
  for (const pr of BRIDGE_PIERS) {
    for (const g of col) p.iron.push(g.clone().translate(pr.x, 0, pr.z));
    for (const s of [-1, 1] as const) {
      p.iron.push(bracketGeometry(s).translate(pr.x, Y_BOT, pr.z < ZC ? ZS : ZN));
    }
  }
  // --- end trestles: a column pair beyond the outer tracks, a cross-head under the girder ends, X-braced ---
  for (const sx of [-1, 1]) {
    const ex = sx * F.endPierX;
    for (const z of [PZS, PZN]) {
      for (const g of col) p.iron.push(g.clone().translate(ex, 0, z));
      p.iron.push(bracketGeometry(-sx as 1 | -1, 1.2, 1.0).translate(ex, Y_BOT, z < ZC ? ZS : ZN));
    }
    // cross-head: from inside the girder ends out over the columns
    const xa = sx * (X1 - 0.6);
    const xb = sx * (F.endPierX + 0.35);
    p.iron.push(box(Math.min(xa, xb), Math.max(xa, xb), Y_BOT - 0.36, Y_BOT, F.zMin, F.zMax));
    p.brass.push(box(Math.min(xa, xb), Math.max(xa, xb), Y_BOT - 0.39, Y_BOT - 0.36, F.zMin + 0.02, F.zMax - 0.02));
    p.brass.push(disc(ex, Y_BOT - 0.18, F.zMin - 0.02, 0.12, 0.03, 16), disc(ex, Y_BOT - 0.18, F.zMax + 0.02, 0.12, 0.03, 16));
    // X bracing between the two columns, four tiers
    const tiers = 4;
    const yTop = Y_BOT - 0.9;
    for (let i = 0; i < tiers; i++) {
      const ya = 0.6 + ((yTop - 0.6) * i) / tiers;
      const yb = 0.6 + ((yTop - 0.6) * (i + 1)) / tiers;
      p.iron.push(beamYZ(PZS + 0.2, ya, PZN - 0.2, yb, 0.06, 0.08, ex));
      p.iron.push(beamYZ(PZS + 0.2, yb, PZN - 0.2, ya, 0.06, 0.08, ex));
      p.iron.push(beamYZ(PZS + 0.2, yb, PZN - 0.2, yb, 0.08, 0.1, ex));
      p.brass.push(disc(ex, (ya + yb) / 2, (PZS + PZN) / 2, 0.1, 0.12, 14).rotateY(Math.PI / 2));
    }
    // girder end posts
    for (const zc of [ZS, ZN]) {
      p.iron.push(box(sx * X1 - 0.09, sx * X1 + 0.09, Y_BOT, Y_TOP + 0.05, zc - 0.1, zc + 0.1));
      p.brass.push(ball(sx * X1, Y_TOP + 0.13, zc, 0.07, 10));
    }
  }

  // --- stairs + end gates ---
  for (const c of F.stairCentersX) stair(p, c);
  for (const s of [-1, 1]) endGate(p, s * (F.walkXMax + 0.4));
  return p;
}

function arcSheetZ(): THREE.BufferGeometry {
  const segs = 24;
  const th0 = Math.asin(HALF / ARC_R);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const th = -th0 + (2 * th0 * i) / segs;
    const dz = ARC_R * Math.sin(th);
    const y = ARC_CY + ARC_R * Math.cos(th);
    const nz = Math.sin(th);
    const ny = Math.cos(th);
    pos.push(X0, y, ZC + dz, X1, y, ZC + dz);
    nor.push(0, ny, nz, 0, ny, nz);
    uv.push(0, i / segs, 1, i / segs);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
