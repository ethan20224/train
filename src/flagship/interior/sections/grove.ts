import * as THREE from 'three';
import { FLAGSHIP_GLAZING, PLAYER, flagshipSectionLocal } from '../../../layout';
import type { Region, Shape } from '../../../player/regions';
import { LayerLod, Planting, instancedLod, mapleLeafGeometry, organicMesh, plantMaterials, type LightAt } from '../foliage';
import { box, cbox, extrude, lathe, tube, vadd, vcross, vdot, vnorm, vscale, vsub, type Acc, type V2, type V3 } from '../kit';
import { growMaple, type Maple, type MapleSpec } from '../maple';
import { FLAGSHIP_ROOF_SUN, Mesher, clamp01, fbm3, mix, noise3, rng, smoothstep } from '../organic';
import { pbox, planePoint, type Plane } from '../joinery';
import { IX, innerHalfWidth, sectionIndex, type ShellContext } from '../section';
import { kerbStone, runnelBed, runnelEdge, runnelStations, runnelWater, waterFall, waterMesh, type EdgePoint, type RunnelSpec, type RunnelStation } from '../water';

/**
 * The Grove (Phase 3 Task 5): a triple-height garden under the glass roof. A living wall of moss and ferns closes its
 * forward end; water slips from a bronze lip there into a carved stone runnel that winds aft, steps down two small
 * weirs, rounds the maple's planter and stills in a pool facing the Atrium. The garden lies between the runnel and the
 * east glass; the path runs west of it, under the Deck-2 Promenade, whose bridge passes through the maple's crown.
 * Train-local frame (x across, y above the rail, z from the nose).
 */
const F1 = IX.floor[0];
const F2 = IX.floor[1];
const C1 = IX.ceil[0];
const C2 = IX.ceil[1];
const C3 = IX.ceil[2];
const I = sectionIndex('grove');
const { z0: Z0, z1: Z1 } = flagshipSectionLocal('grove');
const C = PLAYER.wallClearance;
/** The void: the cross wall that carries the living wall, and mid-joint to the Atrium. */
const ZA = Z0 + 0.85;
const ZB = Z1 + 0.3;
/** East edge of the Deck-2 slab (promenade.ts PROMENADE.xEdge). */
const X_EDGE = -0.35;
const w = (y: number, z: number): number => innerHalfWidth(I, y, z);

export const GROVE = {
  /** Deck-1 door in the forward wall (centre x): on the path, clear of the living wall. */
  doorX: -1.45,
  /** West edge of the living wall below Deck 3. */
  wallX: -0.3,
  /** Root crown of the maple. */
  tree: [1.18, F1 + 0.79, 162.4] as V3,
  /** The maple's planter: plan half-axes at the rim, rim height. */
  planter: { a: 1.0, b: 1.42, rim: F1 + 0.88 },
  /** Crown limits the tests hold: width (x and z) and height over the soil. */
  crown: { width: 4.6, height: 8.2 },
  /** Clear height under every leaf over the bridge and over the Deck-1 path. */
  headroom: { bridge: 2.15, path: 2.1 },
  garden: { z1: 168.35, xBack: 2.6 },
  /** The low wall under the glass on both sides: how far it stands into the room and its height over the floor. */
  plinth: { depth: 0.18, h: 0.6 },
  /** Glazing grid: mullions this far apart from z 144; every fourth one is a walnut pilaster. */
  bay: 1.3,
} as const;

const RUNNEL: RunnelSpec = {
  path: [
    [1.42, 143.95, 0.4, F1 + 0.46],
    [1.42, 145.2, 0.38, F1 + 0.46],
    [1.24, 147.0, 0.21, F1 + 0.46],
    [0.92, 149.2, 0.2, F1 + 0.46],
    [0.66, 151.4, 0.2, F1 + 0.39],
    [0.66, 153.6, 0.2, F1 + 0.39],
    [0.84, 155.8, 0.2, F1 + 0.39],
    [0.62, 158.0, 0.2, F1 + 0.32],
    [0.1, 159.9, 0.2, F1 + 0.32],
    [-0.13, 161.8, 0.2, F1 + 0.32],
    [-0.06, 163.6, 0.2, F1 + 0.32],
    [0.34, 165.3, 0.22, F1 + 0.32],
    [0.86, 166.7, 0.33, F1 + 0.32],
    [1.12, 167.9, 0.52, F1 + 0.32],
  ],
  wall: 0.11,
  freeboard: 0.05,
  depth: 0.13,
};

// ------------------------------------------------------------------------------------------------ the maple's place
/** Does the roof sun reach this point past the deck, walls and piers (the crown itself aside)? */
export function groveSun(p: V3): number {
  const [dx, dy, dz] = FLAGSHIP_ROOF_SUN.direction;
  // the bridge deck
  if (p[1] < C1) {
    const t = (F2 - p[1]) / dy;
    const x = p[0] + dx * t;
    if (x < X_EDGE) return 0;
  }
  // where the ray leaves: through the roof glass, or a flank (the sun stands in the west, so one side matters)
  const leaves = (t: number): boolean => Math.abs(p[0] + dx * t) >= w(p[1] + dy * t, p[2] + dz * t);
  const tRoof = (C3 - p[1]) / dy;
  let t = 0;
  while (t < tRoof && !leaves(t)) t += 0.4;
  if (t >= tRoof && !leaves(tRoof)) {
    const e = (C3 + 0.3 - p[1]) / dy;
    const zr = p[2] + dz * e;
    return Math.abs(p[0] + dx * e) < FLAGSHIP_GLAZING.glassRoofHalf && zr > Z0 + 1.3 && zr < Z1 - 1.3 ? 1 : 0;
  }
  let lo = Math.max(0, t - 0.4);
  let hi = t;
  for (let k = 0; k < 5; k++) {
    const m = (lo + hi) / 2;
    if (leaves(m)) hi = m;
    else lo = m;
  }
  const y = p[1] + dy * hi, z = p[2] + dz * hi;
  return z > Z0 + 1 && z < Z1 - 1 && FLAGSHIP_GLAZING.curtain.some(([c, d]) => y > c && y < d) ? 0.85 : 0;
}
/** Where the maple may put a leaf: off the glass, below the ceiling, over people's heads. */
export function mapleAllowed(p: V3): boolean {
  const [x, y, z] = p;
  if (y > GROVE.tree[1] + GROVE.crown.height - 0.35 || y > C3 - 0.28 + (Math.abs(x) < 1.2 ? 0.12 : 0)) return false;
  if (Math.abs(x) > w(y, z) - 0.13) return false;
  if (x < X_EDGE + 0.12 && y < F2 + GROVE.headroom.bridge && y > C1 - 0.4) return false; // the bridge and its balustrade
  if (x < X_EDGE + 0.12 && y <= C1) return false; // nothing under the bridge
  const off = ((x - GROVE.tree[0]) / GROVE.planter.a) ** 2 + ((z - GROVE.tree[2]) / GROVE.planter.b) ** 2;
  if (off > 1 && y < F1 + GROVE.headroom.path) return false;
  const half = GROVE.crown.width / 2 - 0.01;
  return Math.abs(x - CROWN_X) < half && Math.abs(z - GROVE.tree[2]) < half;
}
/** The crown leans out over the bridge: its middle in x. */
const CROWN_X = 0.24;

/** The planter's soil: a mossy mound rising to the root crown. */
const mound = (x: number, z: number): number => {
  const q = Math.hypot((x - GROVE.tree[0]) / GROVE.planter.a, (z - GROVE.tree[2]) / GROVE.planter.b);
  return F1 + 0.8 + 0.1 * (1 - smoothstep(0, 0.95, q)) + 0.05 * (fbm3(x * 3.1, 2, z * 3.1) - 0.5) * (1 - smoothstep(0.7, 0.95, q));
};

export const MAPLE_SPEC: MapleSpec = {
  seed: 20261,
  base: GROVE.tree,
  leaves: 29000,
  allowed: mapleAllowed,
  sun: groveSun,
  sunDir: [...FLAGSHIP_ROOF_SUN.direction],
  ground: (x, z) => mound(x, z),
  stems: [
    // the leader: low sweep toward the path, a knee, then out over the bridge
    { pts: [[-0.02, -0.12, 0.0, 0.125], [-0.2, 0.32, 0.06, 0.078], [-0.5, 0.86, 0.02, 0.066], [-0.6, 1.5, -0.2, 0.058], [-0.42, 2.2, -0.3, 0.052], [-0.36, 2.95, -0.02, 0.046], [-0.58, 3.65, 0.24, 0.04], [-0.98, 4.32, 0.24, 0.032], [-1.5, 4.86, 0.42, 0.02], [-1.86, 5.0, 0.62, 0.012]] },
    // the tall one: leans aft, then winds back over the middle to the top tier
    { pts: [[0.03, -0.12, 0.05, 0.115], [0.14, 0.3, 0.34, 0.067], [0.12, 0.8, 0.78, 0.058], [0.34, 1.45, 1.02, 0.051], [0.52, 2.2, 0.86, 0.045], [0.34, 3.05, 0.66, 0.04], [0.02, 3.9, 0.82, 0.035], [-0.06, 4.75, 0.66, 0.03], [-0.34, 5.6, 0.22, 0.024], [-0.52, 6.35, 0.18, 0.018], [-0.56, 6.86, 0.3, 0.01]] },
    // forward and east, the most open curve
    { pts: [[0.06, -0.12, -0.03, 0.11], [0.32, 0.26, -0.24, 0.062], [0.5, 0.72, -0.66, 0.054], [0.38, 1.35, -1.08, 0.047], [0.5, 2.1, -1.12, 0.042], [0.66, 2.95, -0.8, 0.037], [0.46, 3.85, -0.72, 0.032], [0.1, 4.7, -1.0, 0.027], [-0.5, 5.4, -1.0, 0.021], [-1.1, 5.98, -0.78, 0.013]] },
    // a young low stem reaching for the water
    { pts: [[-0.01, -0.1, -0.06, 0.075], [-0.12, 0.3, -0.42, 0.038], [-0.1, 0.78, -0.86, 0.031], [0.12, 1.3, -1.16, 0.025], [0.2, 1.74, -1.42, 0.014]] },
  ],
  pads: [
    { c: [0.3, 1.78, -1.28], rx: 1.16, rz: 1.02, thick: 0.13 },
    { c: [0.46, 2.36, 1.22], rx: 1.08, rz: 1.12, thick: 0.13 },
    { c: [0.52, 3.12, -0.9], rx: 1.14, rz: 1.36, thick: 0.14 },
    { c: [0.44, 4.02, 1.02], rx: 1.1, rz: 1.26, thick: 0.13 },
    { c: [-1.6, 5.0, 0.72], rx: 1.46, rz: 1.5, thick: 0.13 },
    { c: [0.26, 4.86, -1.0], rx: 1.34, rz: 1.26, thick: 0.13 },
    { c: [-1.4, 6.0, -0.86], rx: 1.34, rz: 1.32, thick: 0.13 },
    { c: [-0.56, 6.92, 0.36], rx: 1.5, rz: 1.66, thick: 0.15 },
    // small sprays on the bare runs of the stems, between the tiers
    { c: [-0.42, 2.72, 0.5], rx: 0.42, rz: 0.55, thick: 0.1 },
    { c: [1.05, 2.5, -0.62], rx: 0.4, rz: 0.52, thick: 0.1 },
    { c: [0.62, 4.42, 0.12], rx: 0.62, rz: 0.5, thick: 0.1 },
    { c: [-0.55, 5.62, 0.98], rx: 0.66, rz: 0.6, thick: 0.1 },
    { c: [0.52, 5.86, -0.32], rx: 0.68, rz: 0.72, thick: 0.1 },
  ],
};

let mapleCache: Maple | null = null;
export const groveMaple = (): Maple => (mapleCache ??= growMaple(MAPLE_SPEC));

// ------------------------------------------------------------------------------------------------ surfaces
/** A smooth parametric surface into an accumulator: normals from finite differences, flipped to face `toward`. */
function sheet(acc: Acc, f: (u: number, v: number) => V3, us: readonly number[], vs: readonly number[], uv: (p: V3, u: number, v: number) => V2, toward: (p: V3) => V3): void {
  const e = 1e-3;
  const P = us.map((u) => vs.map((v) => {
    const p = f(u, v);
    let n = vcross(vsub(f(u + e, v), f(u - e, v)), vsub(f(u, v + e), f(u, v - e)));
    n = vdot(n, n) < 1e-24 ? vnorm(toward(p)) : vnorm(n);
    return { p, n: vdot(n, toward(p)) < 0 ? vscale(n, -1) : n, t: uv(p, u, v) };
  }));
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
    const q = [P[i]![j]!, P[i + 1]![j]!, P[i + 1]![j + 1]!, P[i]![j + 1]!];
    const hint = q.reduce((s, k) => vadd(s, k.n), [0, 0, 0] as V3);
    acc.uvPoly(q.map((k) => k.p), q.map((k) => k.t), hint, q.map((k) => k.n));
  }
}
const range = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

/** The moss mesh shared by the living wall, the garden bed and the ledges (indexed, smooth). */
class MossField extends Mesher {
  constructor(private readonly tile: number) {
    super();
  }
  /** Drifts of different mosses: deep green, a yellower cushion, a grey-green one; dark in the hollows. */
  private tone(p: V3, hollow: number): V3 {
    const a = smoothstep(0.42, 0.66, fbm3(p[0] * 0.9, p[1] * 0.9 + 3, p[2] * 0.9));
    const b = smoothstep(0.52, 0.7, fbm3(p[0] * 1.7 + 9, p[1] * 1.7, p[2] * 1.7));
    const v = (0.5 + 0.5 * hollow) * (0.86 + 0.28 * noise3(p[0] * 7, p[1] * 7, p[2] * 7));
    return [(0.86 + 0.5 * a - 0.08 * b) * v, (0.78 + 0.26 * a) * v, (0.66 - 0.1 * a + 0.45 * b) * v];
  }
  /** Grid of points f(i, j); a null point leaves a hole. */
  grid(ni: number, nj: number, f: (i: number, j: number) => V3 | null, uv: (p: V3) => V2, toward: V3, hollow: (p: V3) => number = () => 1): { p: V3; n: V3 }[] {
    const P: (V3 | null)[] = [];
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) P.push(f(i, j));
    const at = (i: number, j: number): V3 | null => (i < 0 || j < 0 || i > ni || j > nj ? null : P[i * (nj + 1) + j]!);
    const id: number[] = [];
    const pts: { p: V3; n: V3 }[] = [];
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) {
      const p = at(i, j);
      if (!p) {
        id.push(-1);
        continue;
      }
      const du = vsub(at(i + 1, j) ?? p, at(i - 1, j) ?? p);
      const dv = vsub(at(i, j + 1) ?? p, at(i, j - 1) ?? p);
      let n = vcross(du, dv);
      n = vdot(n, n) < 1e-16 ? toward : vnorm(n);
      if (vdot(n, toward) < 0) n = vscale(n, -1);
      const t = uv(p);
      id.push(this.vert(p, n, [t[0] / this.tile, t[1] / this.tile], this.tone(p, hollow(p))));
      pts.push({ p, n });
    }
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const q = [i * (nj + 1) + j, (i + 1) * (nj + 1) + j, (i + 1) * (nj + 1) + j + 1, i * (nj + 1) + j + 1].map((k) => id[k]!);
      if (q.some((k) => k < 0)) continue;
      const a = P[i * (nj + 1) + j]!, b = P[(i + 1) * (nj + 1) + j]!, c = P[i * (nj + 1) + j + 1]!;
      if (vdot(vcross(vsub(b, a), vsub(c, a)), toward) >= 0) this.quad(q[0]!, q[1]!, q[2]!, q[3]!);
      else this.quad(q[0]!, q[3]!, q[2]!, q[1]!);
    }
    return pts;
  }
}

// ------------------------------------------------------------------------------------------------ build
export interface GroveBuild {
  objects: THREE.Object3D[];
  meshes: THREE.Mesh[];
  regions: Region[];
}

let mossVC: THREE.MeshStandardMaterial | null = null;
/** The shared moss with vertex colours (drifts of tone; dark hollows). */
function tintedMoss(base: THREE.Material): THREE.MeshStandardMaterial {
  if (!mossVC) {
    mossVC = (base as THREE.MeshStandardMaterial).clone();
    mossVC.vertexColors = true;
    mossVC.onBeforeCompile = base.onBeforeCompile;
    mossVC.customProgramCacheKey = base.customProgramCacheKey;
  }
  return mossVC;
}

/** The planter's plan is a superellipse: 1 on the rim, less inside. */
const SUP = 2.35;
const bowl = (x: number, z: number): number => (Math.abs((x - GROVE.tree[0]) / GROVE.planter.a) ** SUP + Math.abs((z - GROVE.tree[2]) / GROVE.planter.b) ** SUP) ** (1 / SUP);
const superR = (c: number, s: number): number => 1 / (Math.abs(c) ** SUP + Math.abs(s) ** SUP) ** (1 / SUP);

let curtainGlass: THREE.MeshStandardMaterial | null = null;
/** Curtain-wall glass seen from inside: a faint warm tint square on, more and more mirror toward a glancing look. */
function curtainGlassMaterial(): THREE.MeshStandardMaterial {
  if (curtainGlass) return curtainGlass;
  const m = new THREE.MeshStandardMaterial({ name: 'asset:curtainGlass', color: 0x8f8069, roughness: 0.05, metalness: 0, envMapIntensity: 1.5, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      'diffuseColor.a = mix(0.2, 0.82, pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.6));\n#include <opaque_fragment>',
    );
  };
  m.customProgramCacheKey = () => 'flagshipCurtainGlass';
  curtainGlass = m;
  return m;
}

/** A bar on the inner skin of side s: z and y ranges, standing from `d0` to `d1` metres into the room, following the curve. */
function skinBar(acc: Acc, s: number, z0: number, z1: number, y0: number, y1: number, d0: number, d1: number, faces: { back?: boolean; ends?: boolean; caps?: boolean }): void {
  const n = Math.max(1, Math.ceil((y1 - y0) / 0.22));
  const X = (y: number, z: number, d: number): number => s * (w(y, z) - d);
  const quad = (a: [number, number, number][], hint: V3): void => acc.poly(a.map(([y, z, d]): V3 => [X(y, z, d), y, z]), hint);
  for (let k = 0; k < n; k++) {
    const a = mix(y0, y1, k / n), b = mix(y0, y1, (k + 1) / n);
    quad([[a, z0, d1], [a, z1, d1], [b, z1, d1], [b, z0, d1]], [-s, 0, 0]);
    if (faces.back) quad([[a, z0, d0], [a, z1, d0], [b, z1, d0], [b, z0, d0]], [s, 0, 0]);
    if (faces.ends) for (const [z, dir] of [[z0, -1], [z1, 1]] as const) quad([[a, z, d0], [a, z, d1], [b, z, d1], [b, z, d0]], [0, 0, dir]);
  }
  if (faces.caps) for (const [y, dir] of [[y0, -1], [y1, 1]] as const) quad([[y, z0, d0], [y, z1, d0], [y, z1, d1], [y, z0, d1]], [0, dir, 0]);
}

/** Benches on the path against the west glass: centre z, length. */
const BENCHES: { z: number; len: number }[] = [{ z: 150.6, len: 2.5 }, { z: 156.4, len: 2.2 }, { z: 167.2, len: 2.5 }];
const BENCH = { back: -2.6, depth: 0.5, h: 0.44, t: 0.055 } as const;

/** Everything in the Grove beyond the shared shell, bridge and balustrade (promenade.ts builds those). */
export function buildGrove(ctx: ShellContext): GroveBuild {
  const R = rng(9173);
  const parts = ctx.parts;
  const stone = parts.get('gardenStone', 'gardenStone', 'lightmap');
  const bronze = parts.get('bronze', 'bronze', 'vertex');
  const glow = parts.get('lampShades', 'lampShade', 'vertex');
  const walnut = parts.get('furniture', 'flagshipWalnut', 'lightmap');
  const joinery = parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = parts.get('brass', 'brass', 'vertex');
  const tS = ctx.mats.tile('gardenStone');
  const tW = ctx.mats.tile('flagshipWalnut');
  const maple = groveMaple();
  const objects: THREE.Object3D[] = [];
  const meshes: THREE.Mesh[] = [];
  const keep = (o: THREE.Object3D, ...m: THREE.Mesh[]): void => {
    objects.push(o);
    meshes.push(...m);
  };

  /** Light for the undergrowth: what the crown lets through, less sky under the bridge. */
  const light: LightAt = (p) => {
    const [sun, sky] = maple.light(p);
    const under = p[0] < X_EDGE + 0.2 && p[1] < C1 ? 0.45 : 1;
    return [sun, sky * under * mix(0.55, 1, smoothstep(F1, C3, p[1]))];
  };
  const plants = new Planting(4471, light);
  const moss = new MossField(ctx.mats.tile('moss'));

  // ---------------------------------------------------------------- the runnel
  const st = runnelStations(RUNNEL);
  const edge = runnelEdge(st);
  const T = RUNNEL.wall;
  const west: EdgePoint[] = [...edge.right, ...edge.end.slice(1)];
  const top = (e: { y: number }): number => e.y + RUNNEL.freeboard;
  kerbStone(stone, west, RUNNEL, F1, tS);
  // the garden's side: the outer face ends in the moss
  kerbStone(stone, edge.left, RUNNEL, F1 + 0.18, tS, true, false);
  runnelBed(stone, st, RUNNEL.depth, tS);
  {
    const m = waterMesh('grove:water', runnelWater(st));
    keep(m, m);
  }
  /** Station nearest z (the runnel only ever runs aft). */
  const STEP = 0.02;
  const byZ = Array.from({ length: Math.ceil((ZB - ZA) / STEP) + 1 }, (_, k) => st.reduce((b, q) => (Math.abs(q.z - ZA - k * STEP) < Math.abs(b.z - ZA - k * STEP) ? q : b)));
  const near = (z: number): RunnelStation => byZ[Math.max(0, Math.min(byZ.length - 1, Math.round((z - ZA) / STEP)))]!;
  const bankX = (z: number): number => {
    const q = near(z);
    return q.x + q.half + T;
  };
  // the garden's aft end: a kerb from the pool to the east glass, and a low upstand along the glass
  const G = GROVE.garden;
  const yEnd = st[st.length - 1]!.y;
  {
    const x0 = bankX(G.z1) - 0.03;
    const pts: EdgePoint[] = range(x0, G.xBack + 0.05, 6).map((x) => ({ x, z: G.z1 - 0.06, nx: 0, nz: 1, y: yEnd }));
    kerbStone(stone, pts, { ...RUNNEL, wall: 0.12 }, F1, tS, false);
  }

  // ---------------------------------------------------------------- the planter: a carved bowl with a fluted belly
  const P = GROVE.planter;
  const [tx, , tz] = GROVE.tree;
  {
    const prof: [number, number][] = [
      [0.72, F1 + 0.2], [0.78, F1 + 0.29], [0.86, F1 + 0.41], [0.925, F1 + 0.54], [0.962, F1 + 0.67], [0.97, F1 + 0.74], [0.952, F1 + 0.765], [0.958, F1 + 0.785], [0.995, F1 + 0.808], [1.008, F1 + 0.838],
      [1.0, F1 + 0.866], [0.978, P.rim], [0.945, P.rim], [0.924, F1 + 0.862], [0.914, F1 + 0.82], [0.91, F1 + 0.72],
    ];
    const N = 40;
    const at = (v: number): [number, number] => {
      const k = Math.max(0, Math.min(prof.length - 2, Math.floor(v)));
      const f = v - k;
      return [mix(prof[k]![0], prof[k + 1]![0], f), mix(prof[k]![1], prof[k + 1]![1], f)];
    };
    const surf = (u: number, v: number): V3 => {
      const [r, y] = at(v);
      const a = u * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const sup = superR(c, s);
      // gadroons: a ring of round lobes with sharp valleys, closing under the neck and running down into the moss
      const cut = (1 - smoothstep(F1 + 0.64, F1 + 0.745, y)) * (v < 6 ? 1 : 0);
      const rr = r * sup - 0.036 * cut * (1 - Math.abs(Math.sin((a * N) / 2)) ** 0.8);
      return [tx + P.a * rr * c, y, tz + P.b * rr * s];
    };
    const us = range(0, 1, N * 8);
    const vs = [...range(0, 5, 10), ...range(5, prof.length - 1, prof.length - 6).slice(1)];
    const lens = vs.map((v) => at(v));
    const run: number[] = [0];
    for (let k = 1; k < vs.length; k++) run.push(run[k - 1]! + Math.hypot(lens[k]![0] - lens[k - 1]![0], lens[k]![1] - lens[k - 1]![1]));
    sheet(stone, surf, us, vs, (_p, u, v) => [(u * 7.6) / tS, run[vs.indexOf(v)]! / tS], (p) => {
      if (p[1] > P.rim - 0.004) return [0, 1, 0];
      const q = bowl(p[0], p[2]);
      const inner = (q < 0.93 && p[1] > F1 + 0.7) || (q < 0.946 && p[1] > F1 + 0.85);
      return inner ? [tx - p[0], 0.2, tz - p[2]] : [p[0] - tx, 0.1, p[2] - tz];
    });
  }
  // soil: a mossy mound rising to the root crown
  const soil = moss.grid(16, 72, (i, j) => {
    const r = (0.922 * Math.max(0.02, i / 16));
    const a = (j / 72) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const sup = superR(c, s);
    const x = tx + P.a * r * sup * c, z = tz + P.b * r * sup * s;
    return [x, mound(x, z), z];
  }, (p) => [p[0], p[2]], [0, 1, 0]);

  // ---------------------------------------------------------------- the garden bed
  const inPlanter = (x: number, z: number, m = 0): boolean => ((x - tx) / (P.a * 0.94 + m)) ** 2 + ((z - tz) / (P.b * 0.94 + m)) ** 2 < 1;
  const bedY = (x: number, z: number): number => {
    const b = bankX(z);
    const f = clamp01((x - b) / Math.max(0.05, G.xBack - b));
    const rim = top(near(z)) - 0.022;
    const swell = Math.sin(Math.PI * Math.min(1, f * 1.02)) ** 0.7;
    const roll = fbm3(x * 1.6, 4.4, z * 1.1) * 0.24 + (noise3(x * 5.2, 1, z * 5.2) - 0.35) * 0.07;
    const ends = smoothstep(G.z1, G.z1 - 0.5, z);
    return rim + swell * roll * ends + 0.02 * smoothstep(0.9, 1, f);
  };
  const NZ = 230;
  const zBed = (j: number): number => ZA + 0.04 + ((G.z1 - 0.06 - ZA - 0.04) * j) / NZ;
  const bed = moss.grid(16, NZ, (i, j) => {
    const z = zBed(j);
    const b = bankX(z) - 0.045;
    const x = b + (G.xBack + 0.004 - b) * (i / 16);
    return [x, bedY(x, z), z];
  }, (p) => [p[0], p[2]], [0, 1, 0]);

  // ---------------------------------------------------------------- the living wall
  const X0 = GROVE.wallX;
  const wallTop = C3 - 0.05;
  const upper = C2 + 0.42; // above the Promenade's mouth it turns west
  const depthAt = (x: number, y: number): number => {
    // distance to the nearest edge of the planted shape
    const xe = w(y, ZA) - 0.03;
    const west2 = y > upper ? x + xe : x - X0;
    const e = Math.min(xe - x, west2, wallTop - y, x < X0 ? y - upper : 9);
    const round = Math.sqrt(clamp01(e / 0.14));
    const big = fbm3(x * 1.35, y * 1.15, 3.7, 2);
    // cushions: round-topped, with creases between
    const cush = 1 - Math.abs(noise3(x * 3.6 + 1.2 * noise3(x * 2, y * 2, 5), y * 3.6, 8.1) - 0.5) * 2;
    const small = 1 - Math.abs(noise3(x * 9.5, y * 9.5, 2.1) - 0.5) * 2;
    return 0.012 + round * (0.05 + 0.24 * smoothstep(0.3, 0.75, big) + 0.13 * cush ** 0.6 + 0.045 * small ** 0.6);
  };
  const wallHollow = (p: V3): number => {
    const d = p[2] - ZA;
    const around = (depthAt(p[0] + 0.12, p[1]) + depthAt(p[0] - 0.12, p[1]) + depthAt(p[0], p[1] + 0.12) + depthAt(p[0], p[1] - 0.12)) / 4;
    return clamp01(0.62 + (d - around) * 9);
  };
  const GX = 98, GY = 160;
  const wallAt = (i: number, j: number): V3 | null => {
    const y = F1 + 0.015 + ((wallTop - F1 - 0.015) * j) / GY;
    const xe = w(y, ZA) - 0.03;
    const x = -2.62 + (5.4 * i) / GX;
    if (x > xe + 0.062 || x < -xe - 0.062) return null;
    const cx = Math.min(xe, Math.max(-xe, x));
    if (y < upper) {
      if (x < X0 - 0.062) return null;
      const xx = Math.max(X0, cx);
      return [xx, y, ZA + depthAt(xx, y)];
    }
    return [cx, y, ZA + depthAt(cx, y)];
  };
  const wall = moss.grid(GX, GY, wallAt, (p) => [p[0], p[1]], [0, 0, 1], wallHollow);
  // its frame: a bronze edge beside the Promenade's mouth and along the lintel
  cbox(bronze, X0 - 0.045, X0, F1, upper, ZA, ZA + 0.16, 0.006, ['z-', 'y-']);
  cbox(bronze, -w(upper, ZA) + 0.01, X0 - 0.045, upper - 0.045, upper, ZA, ZA + 0.16, 0.006, ['z-', 'x+']);
  // the lip, and the fall
  cbox(bronze, 1.1, 1.74, F1 + 1.36, F1 + 1.385, ZA + 0.02, ZA + 0.5, 0.004, ['z-']);
  for (const x of [1.1, 1.72]) cbox(bronze, x, x + 0.02, F1 + 1.385, F1 + 1.43, ZA + 0.02, ZA + 0.49, 0.004, ['z-', 'y-']);
  {
    const fall = waterFall('grove:fall', 1.125, 1.715, RUNNEL.path[0]![3] - 0.005, F1 + 1.402, ZA + 0.5, 0.17);
    keep(fall, fall);
    const lip = new THREE.PlaneGeometry(0.6, 0.3, 4, 4).rotateX(-Math.PI / 2).translate(1.42, F1 + 1.405, ZA + 0.36);
    const n = lip.getAttribute('position').count;
    lip.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(0.12), 2));
    lip.setAttribute('aDir', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [0, 0, 1]).flat(), 3));
    const m = waterMesh('grove:lip', lip);
    keep(m, m);
  }

  // ---------------------------------------------------------------- ledges of ivy between the glass bands
  const ledge = (s: 1 | -1, y0: number, za: number, zb: number, hang: [number, number], density: number): void => {
    const xw = (y: number): number => w(y, (za + zb) / 2);
    const D = 0.15, H = 0.13;
    extrude(joinery, [[0, 0], [D - 0.03, 0], [D, 0.03], [D, H - 0.006], [D - 0.012, H - 0.006], [D - 0.012, H - 0.03], [0, H - 0.03]], (u, v, t) => [s * (xw(y0 + v) - u), y0 + v, t], za, zb, (q, n) => !(n[0] * s > 0.9 && Math.abs(q[0]) > xw(q[1]) - 0.004));
    const bx = s * (xw(y0 + H) - D + 0.006);
    cbox(brass, bx - 0.0075, bx + 0.0075, y0 + H - 0.006, y0 + H + 0.004, za, zb, 0.002, ['y-']);
    const n = Math.round((zb - za) / 0.08);
    moss.grid(4, n, (i, j) => {
      const u = 0.004 + (D - 0.02) * (i / 4);
      const z = za + 0.01 + ((zb - za - 0.02) * j) / n;
      const y = y0 + H - 0.028 + 0.07 * Math.sin((Math.PI * i) / 4) * (0.4 + fbm3(z * 3, y0, u * 5));
      return [s * (xw(y) - u), y, z];
    }, (p) => [p[0], p[2]], [0, 1, 0]);
    const out: V3 = [-s, 0, 0];
    for (let z = za + 0.1; z < zb - 0.1; z += (0.07 + 0.11 * R()) / density) {
      const gap = noise3(z * 0.7, y0, 1.5); // the ivy comes in drifts
      if (gap < 0.27) continue;
      plants.strand([s * (xw(y0 + H) - D + 0.01), y0 + H + 0.01, z], out, [0, 0, 1], mix(hang[0], hang[1], R() * smoothstep(0.3, 0.75, gap)), (p) => Math.abs(p[0]) < w(p[1], p[2]) - 0.025);
      if (R() < 0.13) plants.fern([s * (xw(y0 + H) - D * 0.5), y0 + H + 0.02, z], vnorm([-s * 0.5, 1, 0]), 0.26 + 0.14 * R(), R() < 0.6 ? 'lady' : 'sword', (p) => Math.abs(p[0]) < w(p[1], p[2]) - 0.02);
    }
  };
  ledge(1, C1 + 0.13, 146.6, Z1 - 1.0, [0.25, 0.75], 1);
  ledge(1, C2 + 0.13, 147.6, Z1 - 1.0, [0.3, 1.0], 1);
  ledge(-1, C2 + 0.13, 147.6, Z1 - 1.0, [0.12, 0.34], 0.9);

  // ---------------------------------------------------------------- planting
  const clearOfWater = (p: V3): boolean => {
    if (p[0] > G.xBack - 0.03 && p[1] < F1 + 2.8) return false;
    const q = near(p[2]);
    return p[0] > q.x + 0.05 && !(inPlanter(p[0], p[2], 0.02) && p[1] < P.rim);
  };
  // the wall: ferns in loose diagonal drifts, straps in the damp foot, moss showing between
  {
    const got: V2[] = [];
    let tries = 0;
    while (got.length < 210 && tries++ < 16000) {
      const y = F1 + 0.55 + (wallTop - F1 - 0.75) * R();
      const xe = w(y, ZA) - 0.16;
      const x = -xe + 2 * xe * R();
      if (y < upper + 0.12 ? x < X0 + 0.14 : false) continue;
      if (x > 0.95 && x < 1.9 && y > F1 + 0.4 && y < F1 + 1.75) continue; // the fall stays clear
      const drift = fbm3(x * 0.9 + y * 0.55, y * 0.5 - x * 0.35, 12.5, 2);
      if (drift < 0.34 + 0.12 * R()) continue;
      const size = 0.34 + 0.46 * R() * smoothstep(0.36, 0.7, drift);
      if (got.some(([a, b]) => Math.hypot(a - x, b - y) < 0.13 + size * 0.17)) continue;
      got.push([x, y]);
      const at: V3 = [x, y, ZA + depthAt(x, y) - 0.03];
      const kind = y < F1 + 2.2 && R() < 0.45 ? 'strap' : R() < 0.55 ? 'sword' : 'lady';
      const ok = (p: V3): boolean => Math.abs(p[0]) < w(p[1], p[2]) - 0.04 && p[1] < wallTop && !(p[0] < X0 && p[1] < upper - 0.55) && !(p[0] > 1.0 && p[0] < 1.85 && p[2] > ZA + 0.42 && p[1] < F1 + 1.6);
      plants.fern(at, vnorm([0.25 * (R() - 0.5), 0.12, 1]), kind === 'strap' ? size * 0.72 : size, kind, ok);
    }
    // a curtain of ivy over the lintel and trails down the wall
    for (let x = -w(upper, ZA) + 0.12; x < X0; x += 0.075 + 0.05 * R()) plants.strand([x, upper + 0.06, ZA + depthAt(x, upper + 0.1) + 0.02], [0, 0, 1], [1, 0, 0], 0.22 + 0.5 * R() * noise3(x * 2.4, 3, 1), (p) => p[1] > F2 + 2.2);
    for (let k = 0; k < 44; k++) {
      const y = F1 + 3 + 5.4 * R();
      const x = (y > upper ? -1.9 : X0 + 0.2) + (y > upper ? 4 : 2.6) * R();
      if (x > w(y, ZA) - 0.2) continue;
      plants.strand([x, y, ZA + depthAt(x, y)], [0, 0, 1], [1, 0, 0], 0.5 + 0.9 * R(), (p) => !(p[0] < X0 && p[1] < upper - 0.4) && p[1] > F1 + 0.8);
    }
  }
  // the garden: tall clumps against the glass, small ones among the stones, open moss toward the water
  {
    const got: [number, number, number][] = [];
    let tries = 0;
    while (got.length < 104 && tries++ < 9000) {
      const z = ZA + 0.5 + (G.z1 - ZA - 0.85) * R();
      const b = bankX(z);
      const f = R() ** 0.6;
      const x = b + 0.1 + (G.xBack - b - 0.24) * f;
      if (inPlanter(x, z, 0.14)) continue;
      const drift = fbm3(x * 1.1, 6.6, z * 0.62, 2);
      if (drift < 0.36) continue;
      const size = (0.32 + 0.36 * f) * (0.75 + 0.5 * R());
      if (got.some(([a, c, s]) => Math.hypot(a - x, c - z) < 0.29 * (s + size))) continue;
      got.push([x, z, size]);
      const kind = f < 0.45 && R() < 0.5 ? 'strap' : R() < 0.5 ? 'sword' : 'lady';
      plants.fern([x, bedY(x, z) - 0.015, z], vnorm([-0.25 * f, 1, 0.12 * (R() - 0.5)]), kind === 'strap' ? size * 0.8 : size, kind, clearOfWater);
    }
  }
  // round the planter's rim: a few small ferns, ivy spilling over the carving
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + 0.5 + R() * 0.4;
    const x = tx + P.a * 0.7 * Math.cos(a), z = tz + P.b * 0.74 * Math.sin(a);
    plants.fern([x, mound(x, z) - 0.01, z], vnorm([0.5 * Math.cos(a), 1, 0.5 * Math.sin(a)]), 0.24 + 0.14 * R(), k % 3 ? 'lady' : 'strap', (p) => p[0] < G.xBack);
  }
  for (let k = 0; k < 34; k++) {
    const a = noise3(k * 0.37, 2, 2) * Math.PI * 4 + (R() - 0.5) * 0.2;
    const c = Math.cos(a), s = Math.sin(a);
    const sup = superR(c, s);
    const n = vnorm([c / P.a, 0, s / P.b]);
    const at: V3 = [tx + P.a * sup * c * 1.0, P.rim + 0.008, tz + P.b * sup * s * 1.0];
    const floor = (x: number, z: number): number => (x > bankX(z) ? bedY(x, z) + 0.02 : F1 + 0.4);
    plants.strand(at, n, [-n[2], 0, n[0]], 0.16 + 0.34 * R(), (p) => p[1] > floor(p[0], p[2]));
  }
  // moss pile and shed leaves
  const pick = (pts: { p: V3; n: V3 }[], n: number, f: (q: { p: V3; n: V3 }) => void): void => {
    for (let k = 0; k < n; k++) f(pts[Math.floor(R() * pts.length)]!);
  };
  const near2 = (q: { p: V3; n: V3 }): V3 => vadd(q.p, [(R() - 0.5) * 0.07, 0, (R() - 0.5) * 0.09]);
  pick(bed, 3600, (q) => {
    const p = near2(q);
    if (!inPlanter(p[0], p[2])) plants.tuft([p[0], bedY(p[0], p[2]) - 0.004, p[2]], q.n, 0.014 + 0.018 * R());
  });
  pick(soil, 700, (q) => plants.tuft(vadd(q.p, vscale(q.n, -0.004)), q.n, 0.013 + 0.015 * R()));
  pick(wall, 2600, (q) => plants.tuft(vadd(q.p, vscale(q.n, -0.004)), q.n, 0.016 + 0.02 * R()));
  for (let k = 0; k < 420; k++) {
    const a = R() * 6.28, r = 2.5 * Math.sqrt(R());
    const x = CROWN_X + r * Math.cos(a), z = tz + r * 1.35 * Math.sin(a);
    const s = 0.034 + 0.014 * R();
    const up: V3 = [0, 1, 0];
    const q = near(z);
    const d = Math.abs(x - q.x);
    if (Math.abs(x) > 2.65 || z < ZA + 1 || z > ZB - 0.2) continue;
    if (d < q.half - 0.03 && z < st[st.length - 1]!.z) {
      if (R() < 0.6) plants.fallenLeaf([x, q.y + 0.004, z], up, s);
    } else if (inPlanter(x, z, -0.1)) plants.fallenLeaf([x, mound(x, z) + 0.016, z], up, s);
    else if (x > bankX(z) + 0.04 && !inPlanter(x, z, 0.1) && z < G.z1 - 0.2 && x < G.xBack) plants.fallenLeaf([x, bedY(x, z) + 0.016, z], up, s);
    else if (x < q.x - q.half - T - 0.05 && x > X_EDGE - 0.6 && R() < 0.5) plants.fallenLeaf([x, F1 + 0.008, z], up, s);
  }

  // ---------------------------------------------------------------- boulders in the moss
  {
    const rock = new Mesher();
    const tile = ctx.mats.tile('rock');
    const place: [number, number, number][] = [[1.72, 147.9, 0.25], [2.3, 150.3, 0.34], [1.28, 152.4, 0.17], [1.62, 154.7, 0.3], [2.35, 156.6, 0.24], [1.35, 158.4, 0.2], [2.38, 159.6, 0.33], [1.62, 165.6, 0.23], [2.32, 166.9, 0.3], [1.75, 149.3, 0.12], [1.5, 153.0, 0.09], [1.95, 166.2, 0.1]];
    for (const [xAt, z, r] of place) {
      const x = Math.min(xAt, G.xBack - r * 1.05);
      const g = new THREE.IcosahedronGeometry(1, r > 0.15 ? 7 : 4);
      const p = g.getAttribute('position');
      const sx = 0.85 + 0.5 * R(), sz = 0.8 + 0.6 * R(), yaw = R() * 6.28, h = 0.62 + 0.2 * R();
      const o = R() * 90;
      const pos: V3[] = [];
      for (let k = 0; k < p.count; k++) {
        const d: V3 = [p.getX(k), p.getY(k), p.getZ(k)];
        // water-worn: broad facets, softened, with a fine grain
        const facet = Math.abs(noise3(d[0] * 1.5 + o, d[1] * 1.5, d[2] * 1.5) - 0.5) * 0.7;
        const q = 0.86 + facet + 0.05 * fbm3(d[0] * 6 + o, d[1] * 6, d[2] * 6);
        const lx = d[0] * q * sx, lz = d[2] * q * sz;
        pos.push([x + r * (lx * Math.cos(yaw) - lz * Math.sin(yaw)), bedY(x, z) - r * 0.16 + r * h * d[1] * q, z + r * (lx * Math.sin(yaw) + lz * Math.cos(yaw))]);
      }
      const ids = new Map<string, number>();
      const nor: V3[] = [];
      const key: number[] = [];
      pos.forEach((q) => {
        const k = q.map((v) => Math.round(v * 2e4)).join();
        let i = ids.get(k);
        if (i === undefined) {
          ids.set(k, (i = nor.length));
          nor.push([0, 0, 0]);
        }
        key.push(i);
      });
      for (let k = 0; k < pos.length; k += 3) {
        const n = vcross(vsub(pos[k + 1]!, pos[k]!), vsub(pos[k + 2]!, pos[k]!));
        for (let j = 0; j < 3; j++) nor[key[k + j]!] = vadd(nor[key[k + j]!]!, n);
      }
      for (let k = 0; k < pos.length; k += 3) {
        const v = [0, 1, 2].map((j) => {
          const n = vnorm(nor[key[k + j]!]!);
          const q = pos[k + j]!;
          const flat = Math.abs(n[1]) > 0.6;
          return rock.vert(q, n, flat ? [q[0] / tile, q[2] / tile] : [(q[0] + q[2]) / tile, q[1] / tile]);
        });
        rock.tri(v[0]!, v[1]!, v[2]!);
      }
      for (let k = 0; k < 46 * (r / 0.3); k++) {
        const j = Math.floor(R() * pos.length);
        const n = vnorm(nor[key[j]!]!);
        if (n[1] > 0.72) plants.tuft(vadd(pos[j]!, vscale(n, -0.003)), n, 0.012 + 0.012 * R());
      }
    }
    const m = organicMesh('grove:boulders', rock.geometry(), ctx.mats.get('rock'), 'rock');
    m.userData.organic = true;
    keep(m, m);
  }

  // ---------------------------------------------------------------- the maple
  {
    const bark = ctx.mats.get('bark');
    const limbs = organicMesh('grove:mapleLimbs', maple.limbs.geometry(), bark, 'bark');
    limbs.userData.organic = true;
    keep(limbs, limbs);
    const tw = organicMesh('grove:mapleTwigs', maple.twigs.geometry(), bark, 'bark');
    tw.userData.organic = true;
    const lod = new LayerLod();
    lod.name = 'grove:mapleTwigsLod';
    const mid = tw.geometry.boundingBox!.getCenter(new THREE.Vector3());
    lod.position.copy(mid);
    tw.position.copy(mid).negate();
    lod.addLevel(tw, 0);
    lod.addLevel(new THREE.Object3D(), 24);
    keep(lod, tw);
    const L = maple.leaves;
    const levels = [{ geometry: mapleLeafGeometry(2), from: 0 }, { geometry: mapleLeafGeometry(1), from: 3.4 }, { geometry: mapleLeafGeometry(1, 1.14, 5), from: 6, share: 0.78 }, { geometry: mapleLeafGeometry(0), from: 13, share: 0.36 }];
    let a = 0;
    while (a < L.count) {
      let b = a;
      while (b < L.count && L.chunk[b] === L.chunk[a]) b++;
      const built = instancedLod(`grove:maple${L.chunk[a]}`, plantMaterials.maple(), 'asset:mapleLeaf', levels, L.matrix.slice(16 * a, 16 * b), L.color.slice(3 * a, 3 * b), L.light.slice(2 * a, 2 * b), 0.07);
      keep(built.lod, ...built.meshes);
      a = b;
    }
  }

  // ---------------------------------------------------------------- benches: a thick walnut plank with soft ends on two stone pebbles
  for (const { z, len } of BENCHES) {
    const x0 = BENCH.back, D = BENCH.depth, y1 = F1 + BENCH.h, y0 = y1 - BENCH.t;
    const half = (t: number): number => (D / 2) * (1 - Math.abs(t) ** 7) ** (1 / 2.6); // plan: a long pebble
    const cx = x0 + D / 2;
    const e = BENCH.t / 2;
    // section round the plank: a flattened oval with a slight dish on top
    const ringAt = (u: number, v: number): V3 => {
      const t = Math.max(-0.9995, Math.min(0.9995, u));
      const h = Math.max(0.03, half(t));
      const a = v * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const ox = Math.sign(c) * Math.abs(c) ** 0.34, oy = Math.sign(s) * Math.abs(s) ** 0.62;
      const dish = s > 0 ? -0.007 * (1 - ox * ox) : 0;
      return [cx + 0.06 * (1 - t * t) - 0.03 + ox * h, (y0 + y1) / 2 + oy * e + dish, z + (t * len) / 2];
    };
    const us = [-0.9995, -0.996, -0.985, -0.965, -0.935, -0.89, ...range(-0.82, 0.82, 12), 0.89, 0.935, 0.965, 0.985, 0.996, 0.9995];
    const vs = range(0, 1, 28);
    sheet(walnut, ringAt, us, vs, (p, _u, v) => [p[2] / tW, (v < 0.5 ? p[0] : p[0] + 0.4) / tW], (p) => [p[0] - cx, (p[1] - (y0 + y1) / 2) * 6, (p[2] - z) * 0.02]);
    for (const s of [-1, 1]) {
      const zc = z + (s * len) / 2;
      const loop = range(0, 1, 28).slice(0, -1).map((v) => ringAt(s * 0.9995, v));
      const c: V3 = [ringAt(s * 0.9995, 0.25)[0], (y0 + y1) / 2, ringAt(s * 0.9995, 0)[2]];
      loop.forEach((p, k) => walnut.poly([c, p, loop[(k + 1) % loop.length]!], [0, 0, s]));
      lathe(stone, cx, F1, zc - s * 0.46, [[0.15, 0], [0.185, 0.05], [0.2, 0.13], [0.19, 0.23], [0.15, 0.32], [0.13, y0 - F1 + 0.004]], 28);
    }
  }
  // signs of life: an open book left on the middle bench
  {
    const b = BENCHES[1]!;
    const y = F1 + BENCH.h - 0.004;
    const paper = parts.get('book', 'flagshipPlaster', 'vertex');
    const cover = parts.get('bookCover', 'leather', 'vertex');
    const bz = b.z + 0.42, bx = BENCH.back + 0.3;
    box(cover, bx - 0.115, bx + 0.115, y, y + 0.005, bz - 0.162, bz + 0.162, ['y-']);
    for (const s of [-1, 1]) sheet(paper, (u, v) => {
      const t = u;
      return [bx - 0.108 + 0.216 * v, y + 0.007 + 0.021 * Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.36)) * (1 - 0.5 * t) + 0.002, bz + s * (0.002 + 0.153 * t)];
    }, range(0, 1, 7), range(0, 1, 3), (p) => [p[2], p[0]], () => [0, 1, 0]);
  }

  // ---------------------------------------------------------------- the curtain walls: glazing bars, panes, pilasters, the low wall
  {
    const bars = parts.get('mullions', 'champagne', 'vertex');
    const stoneTop = parts.get('stone', 'flagshipTravertine', 'lightmap');
    const grid = range(0, 20, 20).map((k) => Z0 + 1 + GROVE.bay * k);
    const isPost = (k: number): boolean => k % 4 === 0;
    const pane = new Mesher();
    for (const c of ctx.cuts.filter((q) => q.source.kind === 'curtain')) {
      const s = c.side === 'east' ? 1 : -1;
      const inner = grid.filter((z) => z > c.z0 + 0.3 && z < c.z1 - 0.3);
      const H = 0.018; // half a bar
      // a frame just inside the reveal, then the bars: 36 mm wide, 85 mm deep, half of it outboard of the wall face
      const F = 0.026;
      skinBar(bars, s, c.z0 + 0.002, c.z1 - 0.002, c.y0 + 0.002, c.y0 + F, -0.045, 0.012, { back: true, caps: true });
      skinBar(bars, s, c.z0 + 0.002, c.z1 - 0.002, c.y1 - F, c.y1 - 0.002, -0.045, 0.012, { back: true, caps: true });
      const yT = c.source.deck === 1 ? F1 + 1.08 : c.source.deck === 2 ? F2 + 1.12 : c.y0 + 0.78;
      const stops = [c.z0 + 0.002, ...inner, c.z1 - 0.002];
      stops.forEach((z, k) => {
        const [a, b] = k === 0 ? [z, z + F] : k === stops.length - 1 ? [z - F, z] : [z - H, z + H];
        skinBar(bars, s, a, b, c.y0 + F, c.y1 - F, -0.045, 0.04, { back: true, ends: true });
        if (k + 1 === stops.length) return;
        const z0 = b, z1 = k + 2 === stops.length ? stops[k + 1]! - F : stops[k + 1]! - H;
        skinBar(bars, s, z0, z1, yT - 0.016, yT + 0.016, -0.045, 0.026, { back: true, caps: true });
        // the pane, one per bay, behind the bars
        const rows = 9;
        const id: number[] = [];
        for (let j = 0; j <= rows; j++) for (const zz of [z0, z1]) {
          const y = mix(c.y0 + F, c.y1 - F, j / rows);
          const e = 0.01;
          id.push(pane.vert([s * (w(y, zz) + 0.022), y, zz], vnorm([-s, (w(y + e, zz) - w(y - e, zz)) / (2 * e), 0]), [0, 0]));
        }
        for (let j = 0; j < rows; j++) {
          const q = [id[2 * j]!, id[2 * j + 1]!, id[2 * j + 3]!, id[2 * j + 2]!];
          if (s < 0) pane.quad(q[0]!, q[3]!, q[2]!, q[1]!);
          else pane.quad(q[0]!, q[1]!, q[2]!, q[3]!);
        }
      });
    }
    const panes = organicMesh('grove:curtainGlass', pane.geometry(), curtainGlassMaterial(), 'asset:curtainGlass');
    panes.renderOrder = -1; // behind the balustrade's glass
    keep(panes, panes);

    // walnut pilasters from the low wall to the ceiling, a rib carrying each across to the roof light: the room's frames
    const roofX = FLAGSHIP_GLAZING.glassRoofHalf + 0.19; // the light well's lower edge
    for (const s of [-1, 1]) grid.forEach((z, k) => {
      if (!isPost(k)) return;
      const zc = k === 0 ? z - 0.06 : k === 20 ? z + 0.06 : z;
      const hw = 0.065;
      joinery.vertical = true; // the grain climbs the posts
      if (s > 0) skinBar(joinery, s, zc - hw, zc + hw, F1 + GROVE.plinth.h, C3 - 0.09, 0, 0.085, { ends: true });
      else {
        skinBar(joinery, s, zc - hw, zc + hw, F1 + GROVE.plinth.h, C1, 0, 0.085, { ends: true });
        skinBar(joinery, s, zc - hw, zc + hw, F2 + 0.14, C3 - 0.09, 0, 0.05, { ends: true }); // slimmer: the Promenade's handrail runs past
      }
      joinery.vertical = false;
      const n = 5;
      const y = C3 - 0.09;
      for (let j = 0; j < n; j++) {
        const [a, b] = [j / n, (j + 1) / n].map((t) => mix(roofX, w(y, zc), t)) as [number, number];
        const [aT, bT] = [j / n, (j + 1) / n].map((t) => mix(roofX, w(C3, zc), t)) as [number, number];
        joinery.poly([[s * a, y, zc - hw], [s * b, y, zc - hw], [s * b, y, zc + hw], [s * a, y, zc + hw]], [0, -1, 0]);
        for (const d of [-1, 1]) joinery.poly([[s * a, y, zc + d * hw], [s * b, y, zc + d * hw], [s * bT, C3, zc + d * hw], [s * aT, C3, zc + d * hw]], [0, 0, d]);
      }
      joinery.poly([[s * roofX, C3 - 0.09, zc - hw], [s * roofX, C3 - 0.09, zc + hw], [s * roofX, C3, zc + hw], [s * roofX, C3, zc - hw]], [-s, 0, 0]);
    });
    // the roof light's walnut architrave with a champagne bead
    for (const s of [-1, 1]) {
      extrude(joinery, [[0, 0], [0.16, 0], [0.16, -0.028], [0.13, -0.05], [0.05, -0.062], [0.02, -0.05], [0, -0.03]], (u, v, t) => [s * (roofX + 0.012 + u), C3 + v, t], Z0 + 1.0, Z1 - 1.0, (_q, n) => n[1] < 0.9);
      cbox(bars, s * (roofX + 0.004), s * (roofX + 0.012), C3 - 0.022, C3 - 0.006, Z0 + 1.0, Z1 - 1.0, 0.002, [s > 0 ? 'x+' : 'x-']);
    }

    // the low wall: a walnut face with raised panels under a rounded travertine cap, on a recessed foot
    const { depth: D, h } = GROVE.plinth;
    const zEnd = Z1 - 0.35;
    const z0 = ZA + 0.012;
    for (const s of [-1, 1] as const) {
      const face: Plane = { axis: 'x', at: s * (2.8 - D + 0.022), dir: s > 0 ? -1 : 1 };
      const yb = F1 + 0.07, yt = F1 + h - 0.05;
      const u0 = s > 0 ? G.z1 - 0.1 : z0; // on the garden's side only the cap and its shoulder show
      const lo = s > 0 ? F1 + 0.3 : yb;
      for (const [a, b, y] of s > 0 ? [[z0, u0, lo], [u0, zEnd, yb]] as const : [[z0, zEnd, yb]] as const) {
        const pts = [planePoint(face, a, y), planePoint(face, b, y), planePoint(face, b, yt), planePoint(face, a, yt)];
        walnut.uvPoly(pts, pts.map((q): V2 => [q[2] / tW, q[1] / tW]), [-s, 0, 0]);
      }
      const n = Math.round((zEnd - u0) / GROVE.bay);
      const pitch = (zEnd - u0) / n;
      for (let k = 0; k < n; k++) pbox(walnut, face, u0 + k * pitch + 0.05, u0 + (k + 1) * pitch - 0.05, yb + 0.06, yt - 0.05, 0, 0.014, ['back'], 0.006);
      const foot = s * (2.8 - D + 0.05);
      walnut.poly([[foot, F1, u0], [foot, F1, zEnd], [foot, yb, zEnd], [foot, yb, u0]], [-s, 0, 0]);
      walnut.poly([[foot, yb, u0], [foot, yb, zEnd], [face.at, yb, zEnd], [face.at, yb, u0]], [0, -1, 0]);
      const back = s * 2.752; // clear of the glazing bars
      walnut.poly([[back, F1 + 0.15, z0], [back, F1 + 0.15, zEnd], [back, yt, zEnd], [back, yt, z0]], [s, 0, 0]);
      walnut.poly([[back, F1, zEnd], [face.at, F1, zEnd], [face.at, yt, zEnd], [back, yt, zEnd]], [0, 0, 1]);
      cbox(stoneTop, Math.min(s * (2.8 - D), s * 2.75), Math.max(s * (2.8 - D), s * 2.75), yt, F1 + h, z0, zEnd + 0.02, 0.014, ['z-']);
      cbox(brass, Math.min(face.at, face.at - s * 0.006), Math.max(face.at, face.at - s * 0.006), yt - 0.022, yt - 0.014, z0, zEnd, 0.0015, [s > 0 ? 'x+' : 'x-', 'z-']);
    }
    // the walk's own handrail, on slim champagne standards off the cap
    const xr = -(2.8 - 0.1);
    const yr = F1 + 0.96;
    const m = Math.round((zEnd - z0) / 0.5);
    for (let k = 0; k < m; k++) tube(brass, [xr, yr, mix(z0, zEnd, k / m)], [xr, yr, mix(z0, zEnd, (k + 1) / m)], 0.02, 12, [false, k + 1 === m]);
    for (const z of grid.filter((_, k) => k > 0 && k < 20)) {
      tube(bars, [xr, F1 + h, z], [xr, yr - 0.012, z], 0.0095, 10, [false, false]);
      lathe(bars, xr, F1 + h, z, [[0.026, 0], [0.024, 0.008], [0.0095, 0.012]], 14);
    }
  }

  // ---------------------------------------------------------------- the bridge from below: walnut ribs tapering out to the edge, a moulded walnut fascia with a brass bead
  for (let k = 0; k < 10; k++) {
    const z = Z0 + 1 + GROVE.bay * (2 * k + 1.5); // midway between glazing bars
    const xw = -(w(C1 - 0.05, z) - 0.004);
    const under = (x: number): number => C1 - 0.035 - 0.115 * ((X_EDGE - x) / (X_EDGE - xw)) ** 1.6;
    const xs = range(xw, X_EDGE - 0.02, 8);
    for (let j = 0; j + 1 < xs.length; j++) {
      const a = xs[j]!, b = xs[j + 1]!;
      const hw = 0.028;
      joinery.poly([[a, under(a), z - hw], [b, under(b), z - hw], [b, under(b), z + hw], [a, under(a), z + hw]], [0, -1, 0]);
      for (const s of [-1, 1]) joinery.poly([[a, under(a), z + s * hw], [b, under(b), z + s * hw], [b, C1, z + s * hw], [a, C1, z + s * hw]], [0, 0, s]);
    }
    const e = X_EDGE - 0.02;
    joinery.poly([[e, under(e), z - 0.028], [e, under(e), z + 0.028], [e, C1, z + 0.028], [e, C1, z - 0.028]], [1, 0, 0]);
  }
  extrude(joinery, [[0, 0.02], [0.012, 0.012], [0.026, 0.03], [0.026, 0.06], [0.014, 0.08], [0.014, 0.22], [0.026, 0.24], [0.026, 0.27], [0.012, 0.285], [0, 0.285]], (u, v, t) => [X_EDGE + u, C1 + v, t], ZA, ctx.plan.zb, (_c, n) => n[0] > -0.9 && Math.abs(n[2]) < 0.5);
  cbox(brass, X_EDGE + 0.024, X_EDGE + 0.031, C1 + 0.041, C1 + 0.049, ZA, ctx.plan.zb, 0.0015, ['x-', 'z-', 'z+']);

  // ---------------------------------------------------------------- garden lamps, and the lights that wash the maple
  for (const [x, z] of [[1.9, 146.7], [1.34, 150.9], [1.95, 155.3], [1.2, 159.3], [1.72, 166.75]] as const) {
    const y = bedY(x, z) - 0.02;
    tube(bronze, [x, y, z], [x, y + 0.4, z], 0.0095, 10, [false, false]);
    lathe(bronze, x, y + 0.385, z, [[0.115, 0.0], [0.118, 0.006], [0.1, 0.034], [0.06, 0.056], [0.018, 0.066], [0, 0.068]], 28);
    lathe(glow, x, y + 0.355, z, [[0, 0], [0.026, 0.004], [0.034, 0.018], [0.03, 0.034]], 16);
    ctx.anchors.lamps.push([x, y + 0.36, z]);
  }
  for (const [dx, dz] of [[-0.42, -0.62], [0.36, 0.78]] as const) {
    const x = tx + dx, z = tz + dz, y = mound(x, z) - 0.01;
    lathe(bronze, x, y, z, [[0.04, 0], [0.046, 0.05], [0.046, 0.075], [0.038, 0.078]], 20);
    lathe(glow, x, y + 0.066, z, [[0.038, 0.006], [0.02, 0.009], [0, 0.01]], 20);
    ctx.anchors.lamps.push([x, y + 0.1, z]);
  }

  // ---------------------------------------------------------------- finish
  const mossMesh = organicMesh('grove:moss', moss.geometry(), tintedMoss(ctx.mats.get('moss')), 'moss');
  mossMesh.userData.organic = true;
  keep(mossMesh, mossMesh);
  const green = plants.build('grove');
  objects.push(...green.objects);
  meshes.push(...green.meshes);
  ctx.anchors.sunDirection = FLAGSHIP_ROOF_SUN.direction;
  ctx.anchors.sunBoost = 1.6;
  ctx.anchors.assets.push({ name: 'maple', position: GROVE.tree, yaw: 0, scale: 1 });

  // ---------------------------------------------------------------- navigation: the Deck-1 walk, less the garden and the benches
  const holes: Shape[] = [];
  const outline = west.map((e) => ({ x: e.x + e.nx * T, z: e.z + e.nz * T }));
  const dz = 0.2;
  for (let z = ZA; z < ZB; z += dz) {
    // the garden's west face within reach of this slice, plus the wall clearance measured straight and diagonally
    let x = Infinity;
    for (const q of outline) {
      const d = Math.max(0, z - q.z, q.z - (z + dz));
      if (d < C) x = Math.min(x, q.x - Math.sqrt(C * C - d * d));
    }
    if (z < G.z1 + C && x === Infinity) x = 1.2;
    if (z >= G.z1 + 0.06 && x === Infinity) continue;
    holes.push({ kind: 'rect', xMin: x, xMax: 3, zMin: z, zMax: Math.min(ZB, z + dz) });
  }
  // the kerb across the garden's aft end
  holes.push({ kind: 'rect', xMin: 1.2, xMax: 3, zMin: G.z1 - 0.5, zMax: G.z1 + 0.06 + C });
  for (const b of BENCHES) holes.push({ kind: 'rect', xMin: -3, xMax: BENCH.back + BENCH.depth + 0.03 + C * 0.75, zMin: b.z - b.len / 2 - C * 0.75, zMax: b.z + b.len / 2 + C * 0.75 });
  const regions: Region[] = [{ xMin: -2.8 + GROVE.plinth.depth + C, xMax: 2.8 - GROVE.plinth.depth - C, zMin: ZA + C, zMax: ctx.plan.zb, y: F1, holes }];
  return { objects, meshes, regions };
}
