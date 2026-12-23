import { CANOPY_WALK, SKY } from '../../layoutMetro';
import * as THREE from 'three';
import { canopyPlan, type PathStation, type WalkPath, type WalkRun } from '../../metro/walks';
import { WalkBags, addRail, deckRun, metalBeam, metalBox, metalDisc, metalRod, padRails, padSlab, pathPrism, pointAt, runRails, stairRun, type V3 } from './walkKit';

/**
 * The canopy walk (plan: src/metro/walks.ts canopyPlan, coordinates: layoutMetro CANOPY_WALK): a 2.0 m oiled-oak deck on slim
 * stainless edge beams with a 1.1 m glass balustrade, timber handrail and a warm LED line under it, hung from the buried sky on
 * hairline 24 mm stainless rods (same language as the Meridian hangers) every ~4.6 m, with cast brackets at the deck edge and
 * flush rosettes in the sky plane. Nothing touches the ground or a train. The Living Cavern's west arm winds along a spline on a glass deck
 * between steel ribs, with an oak edge to walk to, and ends in a round lookout beside the rain vortex.
 */

const SKY_Y = SKY.y - 0.03;

/** One hairline hanger at (x, z): clevis bracket reaching from the deck fascia (fx, fz) out to the rod, rod up to the sky rosette. */
function hanger(bags: WalkBags, fx: number, fz: number, x: number, z: number, yDeck: number): void {
  const yB = yDeck - 0.1;
  if (Math.hypot(x - fx, z - fz) > 0.01) metalBeam(bags, [fx, yB, fz], [x, yB, z], 0.03, 0.03);
  metalBox(bags, x - 0.03, yB - 0.07, z - 0.03, x + 0.03, yB + 0.07, z + 0.03);
  metalRod(bags, [x, yB + 0.07, z], [x, SKY_Y - 0.1, z], 0.012, 6);
  metalRod(bags, [x, SKY_Y - 0.5, z], [x, SKY_Y - 0.1, z], 0.02, 8);
  metalDisc(bags, [x, SKY_Y - 0.01, z], 0.11, 0.02);
}

function runHangers(bags: WalkBags, r: WalkRun): void {
  const len = Math.abs(r.to - r.from), dir = Math.sign(r.to - r.from) || 1;
  const n = Math.max(1, Math.round(len / CANOPY_WALK.rodPitch));
  for (let k = 0; k < n; k++) {
    const c = r.from + (dir * len * (k + 0.5)) / n;
    for (const s of [-1, 1]) {
      const f: V3 = pointAt(r, c, s * (r.halfWidth - 0.01));
      const o: V3 = pointAt(r, c, s * (r.halfWidth + CANOPY_WALK.rodOffset));
      hanger(bags, f[0], f[2], o[0], o[2], f[1]);
    }
  }
}

/** The winding arm and its lookout. */
function airWalk(bags: WalkBags, path: WalkPath): void {
  const st = path.stations, last = st.length - 1, hw = path.halfWidth, T = 0.045, side = (q: PathStation, o: number, dy = 0): V3 => [q.x - q.tz * o, q.y + dy, q.z + q.tx * o];
  const G = 0.34; // half width of the glass down the middle
  pathPrism(bags.deckGlass, st, 0, last, -G, G, -T, -0.004);
  for (const s of [-1, 1]) {
    pathPrism(bags.timber, st, 0, last, s > 0 ? G : -hw, s > 0 ? hw : -G, -T, 0, { ou: bags.rnd(), ov: bags.rnd() });
    pathPrism(bags.metal, st, 0, last, s * (hw - 0.01) - 0.012, s * (hw - 0.01) + 0.012, -T - 0.17, -T);
    pathPrism(bags.metal, st, 0, last, s * G - 0.012, s * G + 0.012, -T - 0.05, 0.002); // the glass lies in this bead
  }
  pathPrism(bags.metal, st, 0, last, -0.035, 0.035, -T - 0.2, -T - 0.12);
  for (let i = 0; i <= last; i += 2) { const q = st[i]!; metalBeam(bags, side(q, -hw + 0.02, -T - 0.05), side(q, hw - 0.02, -T - 0.05), 0.035, 0.07); }
  const step = Math.round(CANOPY_WALK.rodPitch / 0.6);
  for (let i = 3; i < last; i += step) for (const s of [-1, 1]) { const q = st[i]!, f = side(q, s * (hw - 0.01)), o = side(q, s * (hw + CANOPY_WALK.rodOffset)); hanger(bags, f[0], f[2], o[0], o[2], q.y); }
  for (let k = 0; k < 2; k++) { const sg = k === 0 ? 1 : -1; for (let i = 0; i < last; i += 2) { const e = Math.min(last, i + 2), m = st[i]!, kind = path.rails[i]![k]!; if (kind !== 'none') addRail(bags, { a: side(m, sg * hw), b: side(st[e]!, sg * hw), inward: [m.tz * sg, -m.tx * sg], kind }); } }

  // ---- the lookout: a glass eye in an oak ring, hung from five rods, open towards the path
  const e = path.endPad, q = st[last]!, mouth = Math.atan2(q.z - e.z, q.x - e.x), gap = Math.asin(hw / e.r), N = 48;
  const circle = (r: number): PathStation[] => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r, y: e.y, tx: -Math.sin(a), tz: Math.cos(a) }; });
  pathPrism(bags.timber, circle(e.r - 0.62), 0, N, -0.62, 0.62, -T, 0.001, { ou: bags.rnd(), ov: bags.rnd() });
  pathPrism(bags.metal, circle(e.r - 0.01), 0, N, -0.014, 0.014, -T - 0.2, -T); pathPrism(bags.metal, circle(e.r - 1.25), 0, N, -0.02, 0.02, -T - 0.12, 0.003);
  const eye = new THREE.CylinderGeometry(e.r - 1.26, e.r - 1.26, T, 40, 1, false); eye.translate(e.x, e.y - T / 2, e.z); bags.deckGlass.push(eye);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI; metalBeam(bags, [e.x - Math.cos(a) * (e.r - 0.05), e.y - T - 0.05, e.z - Math.sin(a) * (e.r - 0.05)], [e.x + Math.cos(a) * (e.r - 0.05), e.y - T - 0.05, e.z + Math.sin(a) * (e.r - 0.05)], 0.035, 0.08); }
  const arc = Math.PI * 2 - 2 * gap, M = 14;
  for (let k = 0; k < M; k++) { const p = (i: number): V3 => { const a = mouth + gap + (arc * i) / M; return [e.x + Math.cos(a) * e.r, e.y, e.z + Math.sin(a) * e.r]; }, a = mouth + gap + (arc * (k + 0.5)) / M; addRail(bags, { a: p(k), b: p(k + 1), inward: [-Math.cos(a), -Math.sin(a)], kind: 'low' }); }
  for (let k = 0; k < 5; k++) { const a = mouth + gap + 0.12 + ((arc - 0.24) * k) / 4, c = Math.cos(a), s = Math.sin(a); hanger(bags, e.x + c * (e.r - 0.01), e.z + s * (e.r - 0.01), e.x + c * (e.r + 0.07), e.z + s * (e.r + 0.07), e.y); }
}

export function buildCanopyWalk(bags: WalkBags): void {
  const plan = canopyPlan();
  for (const r of plan.runs) {
    if (r.kind === 'stair') stairRun(bags, r);
    else deckRun(bags, r, { slabT: 0.05, beamH: r.kind === 'bridge' ? 0.2 : 0.16, beamW: 0.02, ribPitch: 1.5 });
    for (const line of runRails(r)) addRail(bags, line);
    runHangers(bags, r);
  }
  if (plan.path) airWalk(bags, plan.path);
  for (const p of plan.pads) {
    padSlab(bags, p, { slabT: 0.05, beamH: 0.16 });
    for (const line of padRails(p)) addRail(bags, line);
    // rods at the pad corners that carry a balustrade on either adjacent side
    for (const sx of [-1, 1] as const) for (const sz of [-1, 1] as const) {
      const sideX = sx > 0 ? 'e' : 'w', sideZ = sz > 0 ? 'n' : 's';
      if (!p.railKinds[sideX] && !p.railKinds[sideZ]) continue;
      hanger(bags, p.x + sx * (p.hx - 0.01), p.z + sz * (p.hz - 0.01), p.x + sx * (p.hx + CANOPY_WALK.rodOffset), p.z + sz * (p.hz + CANOPY_WALK.rodOffset), p.y);
    }
  }
}
