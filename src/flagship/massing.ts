import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../core/types';
import { FLAGSHIP, FLAGSHIP_DOORS, RAIL, flagshipLength, flagshipSectionZ } from '../layout';

/**
 * The Flagship as an architectural massing model (Phase 1; Phase 2 replaces it with the full exterior).
 * Fifteen section volumes at true size (spec §6.1-6.3): the 6.0 m Deck-1 waist with tumblehome above, the skyline
 * (two-deck roof y 6.3, three-deck towers y 9.3, the glass Dome on the Night Lounge), flush glazing bands per deck,
 * full-height curtain walls and glass roofs on the Grove and the Atrium, raked glass prows at both ends (the Bow fully
 * glazed, the Stern framed with its terrace step), bronze skirts and joint covers, champagne pinstripes that step with
 * the roofline, and the three passenger doors outlined where the platform openings are.
 *
 * Local frame: the Bow's top-centre nose at z = 0, the consist extends toward +z, local y = world y on level track
 * (platform top y = 0, rail top RAIL.topY). Everything is merged per material: 5 draw calls.
 */

/** One section volume, distances from the nose (m). */
export interface VehicleDef {
  start: number;
  end: number;
  centre: number;
  bogieA: number;
  bogieB: number;
}

/** A rail-top point of the track (world). */
export interface RigPoint {
  x: number;
  y: number;
  z: number;
}

type Bucket = 'brass' | 'bronze' | 'gold' | 'backing' | 'glass';

const HW = FLAGSHIP.bodyWidth / 2; // 3.0 at the Deck-1 waist
const SKIRT_Y = -0.8; // skirt hem, 0.3 m above the rail top
const SKIRT_TOP = 0.12; // bronze skirt band ends just above the platform top
const WAIST_Y = 0.9; // tumblehome starts above the Deck-1 waist
const SHOULDER = 0.6; // roof shoulder radius
const TUMBLE = 0.55; // inward curve (m) reached 8.4 m above the waist
const ROOF_TWO = RAIL.topY + FLAGSHIP.roofAboveRail.twoDeck; // 6.3
const ROOF_TOWER = RAIL.topY + FLAGSHIP.roofAboveRail.tower; // 9.3
const DOME_TOP = RAIL.topY + FLAGSHIP.roofAboveRail.dome; // 10.7
const DECK2_Y = RAIL.topY + FLAGSHIP.deckFloorAboveRail[1]; // 3.0
const DECK3_Y = RAIL.topY + FLAGSHIP.deckFloorAboveRail[2]; // 6.0
/** Prow: the face rakes forward toward the top and bulges forward at the centre line. */
const RAKE = 1.1;
const BULGE = 0.6;
const PROW = RAKE + BULGE + 0.25; // body prism starts this far behind each end
/** Stern terrace: the tower steps back this far from the tail, leaving an open deck on the two-deck roof. */
const TERRACE = 3.6;
/** Surface offsets outside the skin: interior backing, glass, champagne trim. */
const OFF_BACK = 0.012;
const OFF_GLASS = 0.03;
const OFF_TRIM = 0.045;

const tumble = (y: number): number => (y <= WAIST_Y ? HW : HW - TUMBLE * ((y - WAIST_Y) / 8.4) ** 2);

/** Half-width of the body at height y under a roof at `roof` (skirt tuck, waist, tumblehome, roof shoulder). */
export function halfWidthAt(y: number, roof: number): number {
  if (y < SKIRT_Y + 0.25) return HW - 0.12 * (1 - (y - SKIRT_Y) / 0.25) ** 2;
  const yS = roof - SHOULDER;
  if (y <= yS) return tumble(y);
  const dy = Math.min(SHOULDER, y - yS);
  return tumble(yS) - SHOULDER + Math.sqrt(SHOULDER * SHOULDER - dy * dy);
}

/** Half-width of the flat roof top. */
const roofHalf = (roof: number): number => tumble(roof - SHOULDER) - SHOULDER;

type P2 = [number, number];

/** Right half of the cross-section, bottom (skirt hem) to the roof centre, split into the bronze skirt and the body. */
function runs(roof: number, inset = 0): { skirt: P2[]; body: P2[] } {
  const skirt: P2[] = [-0.8, -0.72, -0.64, -0.55, -0.3, SKIRT_TOP].map((y) => [halfWidthAt(y, roof) - inset, y]);
  const body: P2[] = [];
  const yS = roof - SHOULDER;
  for (const y of [SKIRT_TOP, 0.5, WAIST_Y]) body.push([halfWidthAt(y, roof) - inset, y]);
  const n = Math.max(2, Math.ceil((yS - WAIST_Y) / 0.6));
  for (let k = 1; k <= n; k++) {
    const y = WAIST_Y + ((yS - WAIST_Y) * k) / n;
    body.push([tumble(y) - inset, y]);
  }
  for (let k = 1; k <= 6; k++) {
    const a = (k / 6) * (Math.PI / 2);
    body.push([tumble(yS) - SHOULDER + SHOULDER * Math.cos(a) - inset, yS + SHOULDER * Math.sin(a)]);
  }
  const rh = roofHalf(roof) - inset;
  for (const f of [0.66, 0.33, 0]) body.push([rh * f, roof + 0.04 * (1 - f)]); // a whisper of crown
  return { skirt, body };
}

// ------------------------------------------------------------------------------------------------ geometry helpers
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * Indexed quad grid. `at(i, j)` gives vertex (i < rows, j < cols). Winding is chosen so the summed face normals agree
 * with `outward(centre)`. UVs in metres / 2 (the brass grunge only needs a stable mapping).
 */
function grid(
  rows: number,
  cols: number,
  at: (i: number, j: number) => [number, number, number],
  outward: (x: number, y: number, z: number) => [number, number, number],
  color?: (x: number, y: number, z: number) => [number, number, number],
): THREE.BufferGeometry {
  const pos = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const col = color ? new Float32Array(rows * cols * 3) : null;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const [x, y, z] = at(i, j);
      const v = i * cols + j;
      pos.set([x, y, z], v * 3);
      uv.set([(z + x) * 0.5, y * 0.5], v * 2);
      if (col && color) col.set(color(x, y, z), v * 3);
    }
  }
  const idx: number[] = [];
  let score = 0;
  const P = (v: number): THREE.Vector3 => new THREE.Vector3(pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!);
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      const c = b + 1;
      const d = a + 1;
      idx.push(a, b, c, a, c, d);
      const pa = P(a);
      const pc = P(c);
      _a.subVectors(P(b), pa);
      _b.subVectors(pc, pa);
      _n.crossVectors(_a, _b);
      _a.subVectors(pc, pa);
      _b.subVectors(P(d), pa);
      _n.add(_a.cross(_b));
      const m = pa.add(pc).multiplyScalar(0.5);
      const o = outward(m.x, m.y, m.z);
      score += _n.x * o[0] + _n.y * o[1] + _n.z * o[2];
    }
  }
  if (score < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2]!, idx[t + 1]!];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Radial outward hint about the body axis (x = 0, y ~ mid-height). */
const radial = (x: number, y: number): [number, number, number] => [x, (y - 2.5) * 0.6, 0];

/** Sweep a right-half run along z (mirrored for the left side when `s` = -1); `zAt(x, y, end)` gives the z of each end. */
function sweep(run: P2[], s: 1 | -1, zAt: (x: number, y: number, end: 0 | 1) => number): THREE.BufferGeometry {
  return grid(run.length, 2, (i, j) => {
    const [x, y] = run[i]!;
    return [s * x, y, zAt(x, y, j as 0 | 1)];
  }, radial);
}

/** Flat cap (the full cross-section) at z, facing `dir` (+1 / -1 in z). */
function cap(roof: number, z: number, dir: 1 | -1, inset = 0): THREE.BufferGeometry {
  const { skirt, body } = runs(roof, inset);
  const right = [...skirt, ...body.slice(1)];
  const ring: THREE.Vector2[] = [...right.map(([x, y]) => new THREE.Vector2(x, y)), ...right.slice(0, -1).reverse().map(([x, y]) => new THREE.Vector2(-x, y))];
  const tris = THREE.ShapeUtils.triangulateShape(ring, []);
  const pos = new Float32Array(ring.length * 3);
  const uv = new Float32Array(ring.length * 2);
  ring.forEach((p, k) => {
    pos.set([p.x, p.y, z], k * 3);
    uv.set([p.x * 0.5, p.y * 0.5], k * 2);
  });
  const idx: number[] = [];
  for (const [a, b, c] of tris) {
    // ShapeUtils winding is counter-clockwise in (x, y): faces +z
    if (dir > 0) idx.push(a!, b!, c!);
    else idx.push(a!, c!, b!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Interior "lit room" gradient for the backing behind glass: warm ceiling glow fading toward the floor. */
const roomGlow = (y0: number, y1: number) => (_x: number, y: number): [number, number, number] => {
  const t = Math.min(1, Math.max(0, (y - y0) / Math.max(0.01, y1 - y0)));
  const e = Math.pow(t, 1.6);
  return [0.05 + 0.6 * e, 0.025 + 0.32 * e, 0.01 + 0.12 * e];
};

const linspace = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step));
  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
};

function boxAt(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

function tube(points: THREE.Vector3[], r: number, closed = false): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), Math.max(16, points.length * 2), r, 5, closed);
}

// ------------------------------------------------------------------------------------------------ the model
/** Distances from the nose for each section: start / end, centre, bogie centres 3.5 m in from each end. */
export function flagshipVehicles(): VehicleDef[] {
  return FLAGSHIP.sections.map((s) => {
    const z = flagshipSectionZ(s.id);
    const start = z.zMin - FLAGSHIP.noseZ;
    const end = z.zMax - FLAGSHIP.noseZ;
    return { start, end, centre: (start + end) / 2, bogieA: start + 3.5, bogieB: end - 3.5 };
  });
}

export function buildFlagshipMassing(lib: MaterialLibrary): { group: THREE.Group; vehicles: readonly VehicleDef[] } {
  const L = flagshipLength();
  const out: Record<Bucket, THREE.BufferGeometry[]> = { brass: [], bronze: [], gold: [], backing: [], glass: [] };
  const vehicles = flagshipVehicles();

  /** A closed prism of the section profile between z0 and z1 (caps optional). */
  const prism = (roof: number, z0: number, z1: number, caps: [boolean, boolean], inset = 0, skin: Bucket = 'brass'): void => {
    const { skirt, body } = runs(roof, inset);
    for (const s of [1, -1] as const) {
      out.bronze.push(sweep(skirt, s, (_x, _y, e) => (e ? z1 : z0)));
      out[skin].push(sweep(body, s, (_x, _y, e) => (e ? z1 : z0)));
    }
    if (caps[0]) out[skin].push(cap(roof, z0, -1, inset));
    if (caps[1]) out[skin].push(cap(roof, z1, 1, inset));
  };

  /** A band on the flank (both sides) following the tumblehome, `off` outside the skin. */
  const flank = (bucket: Bucket, za: number, zb: number, y0: number, y1: number, off: number, roof: number, glow = false): void => {
    if (zb - za < 0.02 || y1 - y0 < 0.005) return;
    const ys = linspace(y0, y1, 0.45);
    for (const s of [1, -1] as const) {
      out[bucket].push(grid(ys.length, 2, (i, j) => [s * (halfWidthAt(ys[i]!, roof) + off), ys[i]!, j ? zb : za], radial, glow ? roomGlow(y0, y1) : undefined));
    }
  };
  /** Flush glazing: lit backing + glass. */
  const glazing = (za: number, zb: number, y0: number, y1: number, roof: number): void => {
    flank('backing', za, zb, y0, y1, OFF_BACK, roof, true);
    flank('glass', za, zb, y0, y1, OFF_GLASS, roof);
  };
  /** A row of tall windows between za and zb (pane width pw, mullion gap gap). */
  const panes = (za: number, zb: number, y0: number, y1: number, roof: number, pw = 2.5, gap = 0.55): void => {
    const n = Math.max(1, Math.floor((zb - za + gap) / (pw + gap)));
    const used = n * pw + (n - 1) * gap;
    const z0 = za + (zb - za - used) / 2;
    for (let k = 0; k < n; k++) glazing(z0 + k * (pw + gap), z0 + k * (pw + gap) + pw, y0, y1, roof);
  };
  /** Split [za, zb] around the given gaps. */
  const around = (za: number, zb: number, gaps: [number, number][]): [number, number][] => {
    const segs: [number, number][] = [];
    let cur = za;
    for (const [g0, g1] of gaps.slice().sort((a, b) => a[0] - b[0])) {
      if (g1 <= za || g0 >= zb) continue;
      if (g0 > cur) segs.push([cur, g0]);
      cur = Math.max(cur, g1);
    }
    if (cur < zb) segs.push([cur, zb]);
    return segs;
  };

  /** Raked glass prow at one end (dir -1: Bow face looking -z at z = 0; +1: Stern face looking +z at z = L). */
  const prow = (roof: number, dir: 1 | -1, glassY0: number, mullionsX: number[]): void => {
    const faceZ = (x: number, y: number): number => {
      const d = RAKE * ((roof - y) / (roof - SKIRT_Y)) + BULGE * (x / HW) ** 2;
      return dir < 0 ? d : L - d;
    };
    const zBody = dir < 0 ? PROW : L - PROW;
    // flanks + roof from the face back to the body prism
    const { skirt, body } = runs(roof);
    for (const s of [1, -1] as const) {
      out.bronze.push(sweep(skirt, s, (x, y, e) => (e ? zBody : faceZ(x, y))));
      out.brass.push(sweep(body, s, (x, y, e) => (e ? zBody : faceZ(x, y))));
    }
    const fwd = (z: number, off: number): number => z + dir * off; // `off` toward the outside of this face
    const outward = (): [number, number, number] => [0, 0, dir];
    // the bronze-framed face (brass skin; the glazed area covers most of it)
    const rowsY = [...linspace(SKIRT_Y, roof - SHOULDER, 0.5), ...linspace(roof - SHOULDER, roof, 0.15).slice(1)];
    out.brass.push(grid(rowsY.length, 15, (i, j) => {
      const y = rowsY[i]!;
      const x = (-1 + (2 * j) / 14) * halfWidthAt(y, roof);
      return [x, y, faceZ(x, y)];
    }, outward));
    // glazed area: lit backing + glass, three storeys high on the Bow, Deck 2 only on the Stern
    const y1 = roof - 0.45;
    const gy = linspace(glassY0, y1, 0.35);
    const inner = (y: number): number => Math.max(0.2, halfWidthAt(y, roof) - 0.32);
    for (const [bucket, off] of [['backing', OFF_BACK], ['glass', OFF_GLASS]] as const) {
      out[bucket].push(grid(gy.length, 13, (i, j) => {
        const y = gy[i]!;
        const x = (-1 + (2 * j) / 12) * inner(y);
        return [x, y, fwd(faceZ(x, y), off)];
      }, outward, bucket === 'backing' ? roomGlow(glassY0, y1) : undefined));
    }
    // champagne transoms at the deck floors and a few slender mullions
    for (const yd of [DECK2_Y, DECK3_Y]) {
      if (yd <= glassY0 + 0.1 || yd >= y1 - 0.1) continue;
      out.gold.push(grid(2, 13, (i, j) => {
        const y = yd - 0.06 + i * 0.12;
        const x = (-1 + (2 * j) / 12) * inner(y);
        return [x, y, fwd(faceZ(x, y), OFF_TRIM)];
      }, outward));
    }
    for (const mx of mullionsX) {
      const ys = linspace(glassY0, y1, 0.5);
      out.gold.push(grid(ys.length, 2, (i, j) => {
        const x = mx - 0.05 + j * 0.1;
        return [x, ys[i]!, fwd(faceZ(x, ys[i]!), OFF_TRIM)];
      }, outward));
    }
    // frame line around the glazing
    for (const s of [1, -1]) {
      const ys = linspace(glassY0, y1, 0.4);
      out.gold.push(grid(ys.length, 2, (i, j) => {
        const y = ys[i]!;
        const x = s * (inner(y) + 0.02 + j * 0.08);
        return [x, y, fwd(faceZ(x, y), OFF_TRIM)];
      }, outward));
    }
    for (const yb of [glassY0 - 0.08, y1]) {
      out.gold.push(grid(2, 13, (i, j) => {
        const y = yb + i * 0.08;
        const x = (-1 + (2 * j) / 12) * (inner(y) + 0.1);
        return [x, y, fwd(faceZ(x, y), OFF_TRIM)];
      }, outward));
    }
  };

  FLAGSHIP.sections.forEach((sec, i) => {
    const v = vehicles[i]!;
    const tower = sec.decks === 3;
    const roof = tower ? ROOF_TOWER : ROOF_TWO;
    const bow = i === 0;
    const stern = i === FLAGSHIP.sections.length - 1;
    const z0 = v.start;
    const z1 = v.end;

    // ---------------------------------------------------------------- volumes
    if (bow) {
      prism(roof, PROW, z1, [false, true]);
      prow(roof, -1, -0.45, [-1.45, 1.45]);
    } else if (stern) {
      const zT = L - TERRACE;
      prism(ROOF_TOWER, z0, zT, [true, true]);
      prism(ROOF_TWO, zT - 0.01, L - PROW, [false, false]);
      prow(ROOF_TWO, 1, DECK2_Y + 0.05, [0]);
      // terrace: glazed back wall onto the open deck, and a champagne railing round it
      const wy = linspace(ROOF_TWO + 0.18, ROOF_TOWER - 0.55, 0.4);
      for (const [bucket, off] of [['backing', OFF_BACK], ['glass', OFF_GLASS]] as const) {
        out[bucket].push(grid(wy.length, 2, (a, b) => {
          const y = wy[a]!;
          const w = halfWidthAt(y, ROOF_TOWER) - 0.4;
          return [(b ? 1 : -1) * w, y, zT + off];
        }, () => [0, 0, 1], bucket === 'backing' ? roomGlow(ROOF_TWO, ROOF_TOWER - 0.55) : undefined));
      }
      const rx = roofHalf(ROOF_TWO) - 0.12;
      const zEnd = L - BULGE * (rx / HW) ** 2 - 0.25;
      for (const h of [0.55, 1.05]) {
        const y = ROOF_TWO + h;
        for (const s of [1, -1]) out.gold.push(boxAt(s * rx - 0.025, s * rx + 0.025, y - 0.025, y + 0.025, zT, zEnd));
        out.gold.push(boxAt(-rx, rx, y - 0.025, y + 0.025, zEnd - 0.05, zEnd));
      }
      for (const z of linspace(zT + 0.2, zEnd, 1.4)) for (const s of [1, -1]) out.gold.push(boxAt(s * rx - 0.03, s * rx + 0.03, ROOF_TWO, ROOF_TWO + 1.08, z - 0.03, z + 0.03));
      for (const x of linspace(-rx, rx, 1.4)) out.gold.push(boxAt(x - 0.03, x + 0.03, ROOF_TWO, ROOF_TWO + 1.08, zEnd - 0.06, zEnd));
    } else {
      prism(roof, z0, z1, [true, true]);
    }

    // roof spine: a slim bronze service strip down the centre of each roof (articulates the skyline from above)
    {
      const rz0 = (bow ? PROW : z0) + 1.2;
      const rz1 = (stern ? L - TERRACE : z1) - 1.2;
      const ry = stern ? ROOF_TOWER : roof;
      if (!('dome' in sec && sec.dome) && sec.id !== 'grove' && sec.id !== 'atrium') out.bronze.push(boxAt(-0.45, 0.45, ry, ry + 0.16, rz0, rz1));
    }

    // joint to the next section: a flush, slightly inset bronze cover plate
    if (!stern) {
      const next = FLAGSHIP.sections[i + 1]!;
      const jr = Math.min(roof, next.decks === 3 ? ROOF_TOWER : ROOF_TWO) - 0.06;
      prism(jr, z1 - 0.02, vehicles[i + 1]!.start + 0.02, [false, false], 0.05, 'bronze');
    }

    // ---------------------------------------------------------------- glazing (both flanks)
    const zA = bow ? PROW + 0.9 : z0 + 0.9;
    const zB = stern ? L - PROW - 0.9 : z1 - 0.9;
    const doors = FLAGSHIP_DOORS.filter((d) => d.offset > z0 && d.offset < z1);
    const curtain = sec.id === 'grove' || sec.id === 'atrium';
    if (curtain) {
      const gy1 = roof - 0.6;
      glazing(zA, zB, 0.95, gy1, roof);
      // the Atrium's two-storey portals reach down to the platform
      for (const d of doors) glazing(d.offset - d.width / 2 - 0.1, d.offset + d.width / 2 + 0.1, 0.03, 0.95, roof);
      const n = Math.round((zB - zA) / 3.1);
      for (let k = 0; k <= n; k++) {
        const z = zA + ((zB - zA) * k) / n;
        if (doors.some((d) => Math.abs(z - d.offset) < d.width / 2 + 0.3)) continue;
        flank('gold', z - 0.04, z + 0.04, 0.95, gy1, OFF_TRIM, roof);
      }
      for (const yd of [DECK2_Y, DECK3_Y]) flank('gold', zA, zB, yd - 0.06, yd + 0.06, OFF_TRIM, roof);
      for (const d of doors) {
        const hw = d.width / 2 + 0.1;
        for (const s of [-1, 1]) flank('gold', d.offset + s * hw - 0.09, d.offset + s * hw + 0.09, 0, 5.75, OFF_TRIM + 0.005, roof);
        flank('gold', d.offset - hw - 0.09, d.offset + hw + 0.09, 5.6, 5.75, OFF_TRIM + 0.005, roof);
      }
      // glass roof
      const rh = roofHalf(roof) - 0.3;
      for (const [bucket, off] of [['backing', 0.012], ['glass', 0.03]] as const) {
        out[bucket].push(grid(2, 2, (a, b) => [(b ? 1 : -1) * rh, roof + 0.04 + off, a ? zB - 0.6 : zA + 0.6], () => [0, 1, 0], bucket === 'backing' ? (): [number, number, number] => [0.3, 0.17, 0.065] : undefined));
      }
    } else {
      const doorGaps = doors.map((d): [number, number] => [d.offset - d.width / 2 - 0.55, d.offset + d.width / 2 + 0.55]);
      for (const [a, b] of around(zA, zB, doorGaps)) glazing(a, b, 0.95, 2.35, roof); // Deck 1 ribbon
      panes(zA, zB, DECK2_Y + 0.5, DECK2_Y + 2.6, roof); // Deck 2: taller windows
      if (tower) panes(zA, stern ? L - TERRACE - 0.9 : zB, DECK3_Y + 0.5, DECK3_Y + 2.6, roof);
      // passenger doors: flush leaves outlined in champagne, centred on the platform openings
      for (const d of doors) {
        const hw = d.width / 2 + 0.03;
        for (const s of [-1, 1]) flank('gold', d.offset + s * hw - 0.03, d.offset + s * hw + 0.03, 0.02, 2.3, OFF_TRIM, roof);
        flank('gold', d.offset - hw - 0.03, d.offset + hw + 0.03, 2.25, 2.31, OFF_TRIM, roof);
      }
    }

    // ---------------------------------------------------------------- pinstripes (step with the roofline)
    const pz0 = bow ? PROW : z0;
    const pz1 = stern ? L - PROW : z1;
    for (const y of [0.8, DECK2_Y - 0.22, ...(tower ? [DECK3_Y - 0.22] : [])]) flank('gold', pz0, pz1, y, y + 0.05, OFF_TRIM - 0.01, roof);
    flank('gold', pz0, stern ? L - TERRACE : pz1, roof - 0.47, roof - 0.42, OFF_TRIM - 0.01, stern ? ROOF_TOWER : roof);
    if (stern) flank('gold', L - TERRACE, pz1, ROOF_TWO - 0.47, ROOF_TWO - 0.42, OFF_TRIM - 0.01, ROOF_TWO);

    // ---------------------------------------------------------------- the Dome over the Night Lounge
    if ('dome' in sec && sec.dome) {
      const a = roofHalf(roof) - 0.05;
      const b = DOME_TOP - roof;
      const c = 10;
      const zc = v.centre;
      const shell = (scale: number): THREE.BufferGeometry => {
        const g = new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2);
        g.scale(a * scale, b * scale, c * scale);
        g.translate(0, roof, zc);
        return g;
      };
      const inner = shell(0.96);
      const p = inner.getAttribute('position') as THREE.BufferAttribute;
      const col = new Float32Array(p.count * 3);
      const glow = roomGlow(roof, roof + b * 0.96);
      for (let k = 0; k < p.count; k++) col.set(glow(0, p.getY(k)), k * 3);
      inner.setAttribute('color', new THREE.BufferAttribute(col, 3));
      out.backing.push(inner);
      out.glass.push(shell(1));
      const ribs: THREE.Vector3[][] = [];
      for (const fx of [-0.55, 0, 0.55]) {
        const k = Math.sqrt(1 - fx * fx);
        ribs.push(linspace(0, Math.PI, Math.PI / 24).map((ph) => new THREE.Vector3(fx * a, roof + b * k * Math.sin(ph), zc + c * k * Math.cos(ph)).multiply(new THREE.Vector3(1.01, 1, 1)).add(new THREE.Vector3(0, 0.02, 0))));
      }
      for (const m of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) {
        const k = Math.sqrt(1 - m * m);
        ribs.push(linspace(0, Math.PI, Math.PI / 16).map((ph) => new THREE.Vector3(a * 1.01 * k * Math.cos(ph), roof + 0.02 + b * 1.01 * k * Math.sin(ph), zc + c * m)));
      }
      for (const r of ribs) out.gold.push(tube(r, 0.035));
      out.gold.push(tube(linspace(0, Math.PI * 2, Math.PI / 32).slice(0, -1).map((ph) => new THREE.Vector3(a * 1.02 * Math.cos(ph), roof + 0.06, zc + c * 1.02 * Math.sin(ph))), 0.08, true));
    }
  });

  // ---------------------------------------------------------------- materials + meshes (5 draw calls)
  const brass = lib.get('brass');
  const bronze = brass.clone();
  bronze.name = 'flagshipBronze';
  bronze.color.set(0x6a4a2a);
  bronze.roughness = 0.5;
  const gold = lib.get('trainGold');
  const backing = new THREE.MeshBasicMaterial({ name: 'flagshipInteriorGlow', vertexColors: true, fog: true });
  const glass = lib.get('glass').clone();
  glass.name = 'flagshipGlass';
  // A reflector, not a lit surface: a dark warm tint (no diffuse glow) so the lit interior reads through it and the
  // reflections carry the "glass" (the library glass's pale tint turned the bands cream in the low sun).
  glass.color.set(0x1a120a);
  glass.opacity = 0.32;
  glass.envMapIntensity = 0.9;

  const group = new THREE.Group();
  group.name = 'flagshipMassing';
  const mats: Record<Bucket, THREE.Material> = { brass, bronze, gold, backing, glass };
  for (const key of ['brass', 'bronze', 'gold', 'backing', 'glass'] as const) {
    const parts = out[key];
    if (key !== 'backing') for (const g of parts) if (g.getAttribute('color')) g.deleteAttribute('color');
    const geo = mergeGeometries(parts, false);
    if (!geo) throw new Error(`flagship massing: could not merge ${key}`);
    for (const g of parts) g.dispose();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const m = new THREE.Mesh(geo, mats[key]);
    m.name = `flagship-${key}`;
    m.castShadow = false; // trains never bake into the static sun map
    m.receiveShadow = key !== 'backing' && key !== 'glass';
    m.userData.noShadow = true; // lighting.finalize's catch-all would otherwise flip castShadow on
    if (key === 'glass') m.renderOrder = 2;
    group.add(m);
  }
  return { group, vehicles };
}

const _pa = new THREE.Vector3();
const _pb = new THREE.Vector3();
const _off = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _ra: RigPoint = { x: 0, y: 0, z: 0 };
const _rb: RigPoint = { x: 0, y: 0, z: 0 };

/**
 * Pose the consist as one rigid body (track F is straight): the chord from the first section's front bogie to the last
 * section's rear bogie gives the heading and pitch; the front bogie's rail-top point lands on the track.
 * `sample(d, out)` writes the world rail-top point at distance d from the nose.
 */
export function poseVehicles(group: THREE.Object3D, vehicles: readonly VehicleDef[], sample: (d: number, out: RigPoint) => void): void {
  const first = vehicles[0]!;
  const last = vehicles[vehicles.length - 1]!;
  sample(first.bogieA, _ra);
  sample(last.bogieB, _rb);
  _pa.set(_ra.x, _ra.y, _ra.z);
  _pb.set(_rb.x, _rb.y, _rb.z).sub(_pa);
  const len = _pb.length();
  if (len < 1e-6) return;
  _pb.divideScalar(len);
  _e.set(-Math.asin(Math.max(-1, Math.min(1, _pb.y))), Math.atan2(_pb.x, _pb.z), 0);
  _q.setFromEuler(_e);
  _off.set(0, RAIL.topY, first.bogieA).applyQuaternion(_q);
  group.position.set(_pa.x - _off.x, _pa.y - _off.y, _pa.z - _off.z);
  group.quaternion.copy(_q);
}
