import * as THREE from 'three';
import { farmed } from '../../../../core/farm';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../../../core/types';
import { THRESHOLD, THRESHOLD_CENTREPIECES } from '../../../../layoutMetro';
import { excludeDirectionalLight } from '../../../../lighting/sunMask';
import { tagThresholdEnv } from '../../../../lighting/looks';
import type { TrainState } from '../../../../metro/timetable';
import type { LineId } from '../../../../metro/tracks';
import { METRO_NETWORK } from '../../../../metro/network';
import { sweep, v3, type Frame, type P2 } from '../../../concourse/geo';
import { buildCityHalf, RIVER, type GlassFace } from './cityBuildings';
import { CITY_RM, HALF_DEPTH, HALF_LEN, HUB, LINE_H, SIDES, lineAt, stationT, toWorld, trainT, type Side } from './cityModel';
import { Bag, BRASS, BRASS_SATIN, BRONZE, BRONZE_LIGHT, LAMP, Letters, RECESS, roomLit, still, surfaceMaterial, triangles, type Paint } from './kit';

/**
 * The living city model: two curved vitrines that read as one city. Bronze streets and landmarks stand on a plate of smoked glass; under it
 * the three metro lines run as lit glass rods, and every live train is a point of light on them (src/metro/timetable.ts, placed by the map
 * wall's rule). Draw calls: cases, west buildings, east buildings, street plate, rods, glass, train lights, lettering.
 */
const C = THRESHOLD_CENTREPIECES.city;
const LINES: readonly LineId[] = ['meridian', 'vesper', 'halcyon'];
/** Light in the rods, linear: the line colours (trainModel LINE_COLORS) lifted until lit glass reads as that enamel. */
const ROD: Record<LineId, readonly [number, number, number]> = { meridian: [0.05, 0.2, 0.95], vesper: [0.02, 0.6, 0.27], halcyon: [0.78, 0.045, 0.05] };
const FLOOR_H = C.plinthH - 0.004, PLATE_H = C.streetH, MAX_TRAINS = 8;
/** Clear distance from the outline to the glass. */
const GLASS_IN = 0.045;

/** Outline of a half (a, b) moved outward by `grow`, counter-clockwise from above, with its outward normals. */
function outline(grow: number): Array<{ p: [number, number]; n: [number, number] }> {
  const r = C.corner + grow, x0 = C.corner, x1 = HALF_LEN - C.corner, y0 = C.corner, y1 = HALF_DEPTH - C.corner, out: Array<{ p: [number, number]; n: [number, number] }> = [];
  const corner = (cx: number, cy: number, a0: number): void => { for (let i = 0; i <= 8; i++) { const a = a0 + (i / 8) * (Math.PI / 2), n: [number, number] = [Math.cos(a), Math.sin(a)]; out.push({ p: [cx + r * n[0], cy + r * n[1]], n }); } };
  const run = (ax: number, bx: number, y: number, ny: number): void => { for (let i = 1; i < 28; i++) out.push({ p: [ax + ((bx - ax) * i) / 28, y], n: [0, ny] }); };
  corner(x1, y0, -Math.PI / 2); corner(x1, y1, 0); run(x1, x0, y1 + r, 1); corner(x0, y1, Math.PI / 2); corner(x0, y0, Math.PI); run(x0, x1, y0 - r, -1);
  return out;
}
const at = (side: Side, a: number, b: number, h: number): THREE.Vector3 => v3(...toWorld(side, a, b, h));
/** Sweeps a profile of (outward, height) points, travelling up the outside, round a half. */
function around(side: Side, profile: readonly P2[]): THREE.BufferGeometry {
  const fr: Frame[] = outline(0).map(({ p, n }) => ({ o: at(side, p[0], p[1], 0), a: at(side, p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, 0).sub(at(side, p[0], p[1], 0)).normalize(), b: v3(0, 1, 0) }));
  return sweep(profile, [...fr, fr[0]!], {});
}

function cases(): THREE.BufferGeometry {
  const bag = new Bag(), dark: Paint = { c: [0.02, 0.018, 0.016], m: 0, r: 0.13 };
  const up = new THREE.Vector3(0, 1, 0);
  for (const side of SIDES) {
    bag.add(around(side, [[-0.07, 0], [-0.07, 0.036]]), RECESS);
    bag.add(around(side, [[-0.07, 0.034], [-0.004, 0.034], [0.008, 0.042], [0.008, 0.085], [0.002, 0.095], [-0.012, 0.1], [-0.02, 0.112], [-0.034, 0.112]]), BRONZE_LIGHT);
    bag.add(around(side, [[-0.034, 0.11], [-0.034, 0.3]]), dark);
    bag.add(around(side, [[-0.036, 0.292], [-0.022, 0.294], [-0.014, 0.308], [0.004, 0.318], [0.006, 0.342], [-0.002, 0.352], [-0.03, C.plinthH], [-0.11, C.plinthH]]), BRONZE);
    // rim of the street plate, and the bronze head of the case with its lamp facing in and down
    bag.add(around(side, [[-0.1, PLATE_H - 0.045], [-0.068, PLATE_H - 0.045], [-0.062, PLATE_H - 0.038], [-0.062, PLATE_H - 0.004], [-0.068, PLATE_H + 0.003], [-0.1, PLATE_H + 0.003]]), BRASS_SATIN);
    const h = C.caseH;
    bag.add(around(side, [[-0.056, h - 0.034], [-0.03, h - 0.034], [-0.024, h - 0.028], [-0.024, h - 0.008], [-0.032, h], [-0.08, h], [-0.086, h - 0.006], [-0.086, h - 0.02]]), BRASS_SATIN);
    bag.add(around(side, [[-0.086, h - 0.02], [-0.056, h - 0.034]]), LAMP);
    const pts = outline(-GLASS_IN), rod = (a: number, b: number, h0: number, h1: number, r: number, p: Paint): void => {
      const g = new THREE.CylinderGeometry(r, r, h1 - h0, 10, 1, true), w = at(side, a, b, (h0 + h1) / 2);
      bag.add(g, { ...p, thin: r }, new THREE.Matrix4().makeTranslation(w.x, w.y, w.z));
    };
    // slim posts at the corners and along the curve
    const posts = [...[4, 13].map((i) => pts[i]!), ...[7, 14, 21].map((i) => pts[17 + i]!), ...[4, 13].map((i) => pts[45 + i]!), ...[7, 14, 21].map((i) => pts[62 + i]!)];
    for (const q of posts) rod(q.p[0], q.p[1], C.plinthH, C.caseH - 0.02, 0.006, BRONZE_LIGHT);
    // bronze legs carry the plate over the lines
    for (const f of [0.06, 0.28, 0.5, 0.72, 0.94]) for (const b of [0.16, HALF_DEPTH - 0.16]) rod(f * HALF_LEN, b, C.plinthH, PLATE_H - 0.04, 0.0065, BRONZE);
    // fillets on the plinth
    const face = outline(-0.032);
    face.forEach((q, i) => {
      if (i % 4 !== 2) return;
      const w = at(side, q.p[0], q.p[1], 0.2), d = at(side, q.p[0] + q.n[0] * 0.01, q.p[1] + q.n[1] * 0.01, 0.2).sub(w).normalize();
      bag.add(new THREE.BoxGeometry(0.012, 0.18, 0.008), BRONZE, new THREE.Matrix4().makeBasis(up.clone().cross(d), up, d).setPosition(w));
    });
  }
  // stations are brass collars on the rods; a flanged sleeve closes each rod end at the glass
  for (const l of LINES) {
    const ring = (t: number, r: number, tube: number): void => {
      const p = lineAt(l, t), a = Math.min(HALF_LEN - 0.075, Math.max(0.075, p.a)), w = at(p.side, a, p.b, LINE_H[l]), d = at(p.side, a + p.da * 0.01, p.b + p.db * 0.01, LINE_H[l]).sub(w).normalize();
      const m = new THREE.Matrix4().makeBasis(d.clone().cross(up).normalize(), up, d.clone().cross(up).cross(up).normalize().negate()).setPosition(w);
      bag.add(new THREE.TorusGeometry(r, tube, 8, 24), { ...BRASS, thin: tube }, m);
    };
    METRO_NETWORK[l].stations.forEach((_, i) => { ring(stationT(l, i), 0.0135, 0.0042); });
    for (const t of rodEnds(l)) { ring(t, 0.014, 0.007); ring(t, 0.026, 0.0035); }
  }
  // under the Grand Hall the shaft of the station drops to the interchange: bronze rings on four wires
  const hubA = (HUB.u - 0.5) * 2 * HALF_LEN, hub = (h: number): THREE.Vector3 => at('east', hubA, HUB.b, h);
  for (let h = LINE_H.halcyon - 0.05; h < PLATE_H - 0.02; h += 0.036) { const w = hub(h); bag.add(new THREE.TorusGeometry(0.056, 0.0024, 6, 32), { ...BRASS, thin: 0.0024 }, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(w)); }
  for (let k = 0; k < 4; k++) { const w = hub((FLOOR_H + PLATE_H) / 2), t = ((k + 0.5) * Math.PI) / 2; bag.add(new THREE.CylinderGeometry(0.0022, 0.0022, PLATE_H - FLOOR_H - 0.02, 6, 1, true), { ...BRASS_SATIN, thin: 0.0022 }, new THREE.Matrix4().makeTranslation(w.x + 0.056 * Math.cos(t), w.y, w.z + 0.056 * Math.sin(t))); }
  // line colours beside their names on the plinth
  for (const side of SIDES) LINES.forEach((l, i) => { const p = plinthWord(side, i); const d = new THREE.CylinderGeometry(0.021, 0.021, 0.006, 24); d.rotateX(Math.PI / 2); const m = new THREE.Matrix4().makeBasis(p.right, p.up, p.right.clone().cross(p.up)).setPosition(p.at.clone().addScaledVector(p.right, -0.045)); bag.add(d, { c: [ROD[l][0] * 0.6, ROD[l][1] * 0.6, ROD[l][2] * 0.6], m: 0, r: 0.2 }, m); bag.add(new THREE.TorusGeometry(0.022, 0.003, 8, 28), BRASS, m); });
  return bag.build();
}

const inside = (a: number): boolean => a > 0.07 && a < HALF_LEN - 0.07;
/** `t` where each rod meets the glass of its case: both termini and both sides of the gap. */
function rodEnds(l: LineId): number[] {
  const out: number[] = [];
  let was = false;
  for (let i = 0; i <= 2000; i++) { const now = inside(lineAt(l, i / 2000).a); if (now !== was) out.push((now ? i : i - 1) / 2000); was = now; }
  if (was) out.push(1);
  return out;
}

/** Where line `i` is named on the inner face of the plinth (read from the sky-hole side). */
function plinthWord(side: Side, i: number): { at: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 } {
  const a = HALF_LEN / 2 + (i - 1) * 1.087 - 0.17, w = at(side, a, 0.029, 0.2), out = v3(w.x, 0, w.z - 74).normalize(), up = v3(0, 1, 0);
  return { at: w, right: out.clone().cross(up), up };
}
function lettering(): THREE.Mesh {
  const L = new Letters(1024);
  for (const side of SIDES) LINES.forEach((l, i) => { const p = plinthWord(side, i); L.word(METRO_NETWORK[l].label, { ...p, capH: 0.042, px: 60, track: 0.3, align: 'left' }); });
  return L.mesh('cityLettering', { color: 0xe2b566, metalness: 0.4, roughness: 0.38 });
}

/** Street plate: smoked glass, a lower strip of green glass for the river, and the towers of cast glass that stand on it. */
function plate(cast: readonly GlassFace[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const quad = (q: ReadonlyArray<readonly [number, number, number]>, c: readonly [number, number, number, number], n?: ReadonlyArray<readonly [number, number, number]>): void => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]!); nor.push(...(n?.[k] ?? [0, 1, 0])); col.push(...c); } };
  const M = 0.066, nq = 24;
  for (const side of SIDES) {
    const cuts: number[] = [];
    for (let i = 0; i <= 64; i++) cuts.push(M + ((HALF_LEN - 2 * M) * i) / 64);
    if (side === 'west') cuts.push(RIVER.p0, RIVER.p1);
    cuts.sort((x, y) => x - y);
    const f = (p: number, q: number, h: number): [number, number, number] => toWorld(side, p, q, h);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const p0 = cuts[i]!, p1 = cuts[i + 1]!, mid = (p0 + p1) / 2, water = side === 'west' && mid > RIVER.p0 && mid < RIVER.p1, m = water ? nq * 5 : nq;
      for (let j = 0; j < m; j++) {
        // the corners of the case are round: the plate keeps inside them
        const q0 = M + ((HALF_DEPTH - 2 * M) * j) / m, q1 = M + ((HALF_DEPTH - 2 * M) * (j + 1)) / m;
        const h = PLATE_H - (water ? RIVER.drop - 0.004 : 0), rip = (p: number, q: number): [number, number, number] => { const s = 0.05 * Math.sin(q * 60 + 5 * Math.sin(p * 9)), t = 0.05 * Math.sin(p * 61 + 4 * Math.sin(q * 11)), l = Math.hypot(s, 1, t); return [t / l, 1 / l, s / l]; };
        const c: [number, number, number][] = [f(p0, q0, h), f(p1, q0, h), f(p1, q1, h), f(p0, q1, h)];
        quad(c, water ? [0.01, 0.055, 0.05, 0.86] : [0.012, 0.01, 0.008, 0.72], water ? [rip(p0, q0), rip(p1, q0), rip(p1, q1), rip(p0, q1)] : undefined);
      }
    }
  }
  for (const f of cast) for (let i = 1; i + 1 < f.pts.length; i++) {
    const [a, b, d] = [f.pts[0]!, f.pts[i]!, f.pts[i + 1]!].map((q) => v3(...q)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3], n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const q of [a, b, d]) { pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); col.push(...f.c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/** Glass sides and top of both cases. */
function glass(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of SIDES) {
    parts.push(around(side, [[-GLASS_IN, C.plinthH], [-GLASS_IN, C.caseH - 0.02]]));
    const o = outline(-0.08).map((q) => q.p), s = new THREE.Shape(o.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ShapeGeometry(s, 1).toNonIndexed(), p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const w = toWorld(side, p.getX(i), p.getY(i), C.caseH - 0.006); p.setXYZ(i, w[0], w[1], w[2]); n.setXYZ(i, 0, 1, 0); }
    parts.push(g);
  }
  return mergeGeometries(parts, false)!;
}

/** The lines as lit glass rods, their stations, and their glow on the black floor of the case (worked out here once, per vertex). */
function rods(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], kind: number[] = [];
  const push = (g: THREE.BufferGeometry, m: THREE.Matrix4 | null, c: readonly [number, number, number], line: number): void => {
    const s = g.index ? g.toNonIndexed() : g; if (m) s.applyMatrix4(m);
    const p = s.getAttribute('position'), n = s.getAttribute('normal');
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(...c); kind.push(line); }
  };
  const samples: Array<{ side: Side; a: number; b: number; line: number }> = [];
  LINES.forEach((l, li) => {
    const ends = rodEnds(l);
    for (let e = 0; e + 1 < ends.length; e += 2) {
      const t0 = ends[e]!, t1 = ends[e + 1]!, n = Math.round((t1 - t0) * 360), run: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const p = lineAt(l, t0 + ((t1 - t0) * i) / n);
        run.push(at(p.side, p.a, p.b, LINE_H[l]));
        if (i % 2 === 0) samples.push({ side: p.side, a: p.a, b: p.b, line: li });
      }
      push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), n, 0.0095, 10, false), null, ROD[l], li + 1);
    }
  });
  // floor of the case: the glow of every rod falls off with distance
  const na = 120, nb = 40;
  for (const side of SIDES) {
    const near = samples.filter((s) => s.side === side), grid: Array<{ p: [number, number, number]; c: [number, number, number] }> = [];
    for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
      const a = 0.05 + ((HALF_LEN - 0.1) * i) / na, b = 0.05 + ((HALF_DEPTH - 0.1) * j) / nb, c: [number, number, number] = [0.004, 0.0035, 0.003];
      for (const s of near) {
        const line = LINES[s.line]!, h = LINE_H[line] - FLOOR_H, d2 = (s.a - a) ** 2 + (s.b - b) ** 2;
        if (d2 > 0.5) continue;
        const k = 0.00024 / (d2 + 0.006 + 0.12 * h * h); // tight pools of light: the floor is black glass
        for (let q = 0; q < 3; q++) c[q] = c[q]! + ROD[line][q]! * k;
      }
      grid.push({ p: toWorld(side, a, b, FLOOR_H + 0.002), c });
    }
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      const k = j * (na + 1) + i;
      for (const q of [k, k + 1, k + na + 2, k, k + na + 2, k + na + 1]) { const g = grid[q]!; pos.push(...g.p); nor.push(0, 1, 0); col.push(...g.c); kind.push(-1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(kind, 1));
  return g;
}

export interface CityTrain { readonly id: number; readonly line: LineId; readonly track: 0 | 1; readonly t: number; readonly side: Side; readonly world: readonly [number, number, number] }
export interface City {
  group: THREE.Group;
  update(trains: readonly TrainState[]): void;
  snapshot(): CityTrain[];
  stats: { calls: number; triangles: number };
}

interface CityShapes { cases: THREE.BufferGeometry; west: THREE.BufferGeometry; east: THREE.BufferGeometry; rods: THREE.BufferGeometry; streets: THREE.BufferGeometry }
export function cityShapes(): CityShapes {
  const [w, e] = SIDES.map(buildCityHalf) as [ReturnType<typeof buildCityHalf>, ReturnType<typeof buildCityHalf>], west = SIDES[0] === 'west' ? w : e, east = west === w ? e : w;
  return { cases: cases(), west: west.geometry, east: east.geometry, rods: rods(), streets: plate([...w.cast, ...e.cast]) };
}

export function buildCity(lib: MaterialLibrary, material: THREE.Material): City {
  const shapes = farmed('void/city', cityShapes);
  const group = new THREE.Group();
  group.name = 'thresholdCity';
  let tris = 0;
  const add = <T extends THREE.Mesh>(m: T, name: string, order = 0): T => { still(m, name, order); group.add(m); tris += triangles(m.geometry); return m; };
  add(new THREE.Mesh(shapes.cases, material), 'cityCases');

  const bronze = surfaceMaterial('cityBronze', {
    key: 'windows',
    vertex: 'attribute vec2 aWall;\nvarying vec2 vWall;',
    pars: 'varying vec2 vWall;',
    // rows of tall narrow windows between piers: dark glass, some lit from inside; the bays between the piers run dark from street to crown; far away they melt into an even tone
    surface: `
  vec2 wQ = vWall / vec2(0.008, 0.0093), wF = fract(wQ), wA = fwidth(wQ);
  vec2 wB = smoothstep(vec2(0.29, 0.16) - wA * 0.5, vec2(0.29, 0.16) + wA * 0.5, wF) * smoothstep(vec2(0.29, 0.24) - wA * 0.5, vec2(0.29, 0.24) + wA * 0.5, 1.0 - wF);
  float wFar = smoothstep(0.4, 1.1, max(wA.x, wA.y)), wOn = step(0.0, vWall.x), wWin = wOn * mix(wB.x * wB.y, 0.25, wFar), wBay = wOn * mix(wB.x, 0.42, wFar);
  diffuseColor.rgb *= (1.0 - 0.42 * wBay) * (1.0 - 0.7 * wWin); roughnessFactor = mix(roughnessFactor, 0.12, wWin * 0.8);`,
    // the lamps in the head of the case light the roofs
    emissive: `
  { vec3 cN = normalize(vVoidN);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.56) * (0.07 + 0.3 * max(cN.y, 0.0));
    float wLit = mix(step(0.83, cpHash(vec3(floor(wQ), 3.0))) * wB.x * wB.y, 0.038, wFar);
    totalEmissiveRadiance += wOn * vec3(1.0, 0.6, 0.27) * 0.75 * wLit; }`,
  });
  for (const side of SIDES) add(new THREE.Mesh(shapes[side], bronze), `cityBuildings_${side}`);

  const uTrains = { value: Array.from({ length: MAX_TRAINS }, () => new THREE.Vector4(0, 0, 0, -9)) };
  add(new THREE.Mesh(shapes.rods, new THREE.ShaderMaterial({
    name: 'cityRods', uniforms: { uTrains },
    vertexShader: /* glsl */`
      attribute vec3 aCol; attribute float aLine;
      varying vec3 vCol; varying float vLine; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        vCol = aCol; vLine = aLine; vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vV = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec4 uTrains[${MAX_TRAINS}];
      varying vec3 vCol; varying float vLine; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        vec3 c = vCol;
        if (vLine > -0.5) { // lit glass: a paler core, the full colour toward the edges
          float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          c = mix(vCol * 0.55, vCol + vec3(0.1, 0.085, 0.07), f * f);
        }
        for (int i = 0; i < ${MAX_TRAINS}; i++) { // each train lights the rod it runs in, and the floor beneath it
          if (uTrains[i].w < 0.0) continue;
          vec3 d = vW - uTrains[i].xyz; float d2 = dot(d, d);
          if (vLine < -0.5) c += vec3(0.5, 0.36, 0.2) * 0.004 / (0.02 + d2);
          else if (abs(vLine - uTrains[i].w) < 0.5) c += (vCol * 1.4 + vec3(0.4, 0.31, 0.18)) * exp(-d2 * 40.0);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  })), 'cityRods');

  // train lights: small round lamps that face the viewer
  const lamp = new THREE.InstancedBufferGeometry();
  lamp.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TRAINS * 3), 3), iCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TRAINS * 3), 3);
  lamp.setAttribute('iPos', iPos); lamp.setAttribute('iCol', iCol);
  lamp.instanceCount = 1; // one parked out of sight, so the program is warm before the first train
  iPos.setXYZ(0, 0, THRESHOLD.y - 0.4, 74 - CITY_RM);
  lamp.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, THRESHOLD.y + 0.6, 74 - 10), 17);
  const lamps = add(new THREE.Mesh(lamp, new THREE.ShaderMaterial({
    name: 'cityTrainLights', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */`
      attribute vec3 iPos; attribute vec3 iCol; varying vec2 vQ; varying vec3 vC;
      void main() {
        vQ = position.xy; vC = iCol;
        vec4 v = viewMatrix * vec4(iPos, 1.0);
        float r = max(0.08, 0.0095 * -v.z); // still a point of light from across the hall
        v.xy += position.xy * r; v.z += 0.02;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vQ; varying vec3 vC;
      void main() {
        float d = length(vQ); if (d > 1.0) discard;
        // warm lamp, a collar of the line's colour, and its glow
        float core = 1.0 - smoothstep(0.17, 0.23, d), collar = 1.0 - smoothstep(0.31, 0.37, d), halo = pow(1.0 - d, 2.2);
        vec3 c = mix(vC * 1.1, vec3(1.3, 1.1, 0.85), core);
        gl_FragColor = vec4(mix(vC * halo * 0.9, c, collar), collar);
      }`,
  })), 'cityTrainLights', 1);

  const smoked = roomLit(new THREE.MeshStandardMaterial({ name: 'cityStreets', vertexColors: true, transparent: true, depthWrite: false, metalness: 0, roughness: 0.09, envMapIntensity: 1.1 }), 'cityStreets');
  add(new THREE.Mesh(shapes.streets, smoked), 'cityStreets', 2);
  add(lettering(), 'cityLettering', 1);

  const src = lib.get('metroGlassClear') as THREE.MeshPhysicalMaterial, clear = src.clone();
  clear.onBeforeCompile = src.onBeforeCompile; clear.customProgramCacheKey = src.customProgramCacheKey;
  clear.name = 'cityGlass'; clear.opacity = 0.1; clear.envMapIntensity = 1.6;
  excludeDirectionalLight(clear); tagThresholdEnv(clear);
  add(new THREE.Mesh(glass(), clear), 'cityGlass', 3);

  let live: CityTrain[] = [];
  return {
    group,
    update(trains) {
      live = [];
      for (const tr of trains) {
        if (tr.phase === 'gone' || live.length >= MAX_TRAINS) continue;
        const t = trainT(tr.line, tr.track, tr.s), p = lineAt(tr.line, t), off = tr.track === 0 ? 0.013 : -0.013;
        live.push({ id: tr.id, line: tr.line, track: tr.track, t, side: p.side, world: toWorld(p.side, Math.min(HALF_LEN - 0.08, Math.max(0.08, p.a - p.db * off)), p.b + p.da * off, LINE_H[tr.line]) });
      }
      for (let i = 0; i < MAX_TRAINS; i++) {
        const l = live[i], u = uTrains.value[i]!;
        if (!l) { u.w = -9; continue; }
        u.set(...l.world, LINES.indexOf(l.line) + 1);
        iPos.setXYZ(i, ...l.world); iCol.setXYZ(i, ROD[l.line][0] + 0.15, ROD[l.line][1] + 0.12, ROD[l.line][2] + 0.08);
      }
      lamps.visible = live.length > 0;
      lamp.instanceCount = Math.max(1, live.length);
      iPos.needsUpdate = iCol.needsUpdate = true;
    },
    snapshot: () => live,
    stats: { calls: group.children.length, triangles: Math.round(tris) },
  };
}
