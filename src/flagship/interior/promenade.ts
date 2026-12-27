import * as THREE from 'three';
import type { MaterialLibrary } from '../../core/types';
import { FLAGSHIP, FLAGSHIP_EXTERIOR, FLAGSHIP_SECTION_IDS, PLAYER, flagshipOpenings, flagshipSectionLocal, type FlagshipSectionId } from '../../layout';
import type { Region } from '../../player/regions';
import { IX, defaultPlan, finishSection, rectDiff, sectionIndex, shellInto, type Rect2, type SectionBuild, type SectionPlan, type ShellContext } from './section';
import { Parts, UP, cbox, tube, uniqSorted, type V3 } from './kit';
import { interiorMaterials } from './materials';
import { BAL, DOOR, RAIL, SKIRT, balustrade, door, planarPanels, planarRun, planarWall, wallHandrail, type Plane, type WallHole } from './joinery';
import { STAIR, STAIR_RUN, buildStair, stairInfo, type StairInfo, type StairSpec } from './stairs';
import { BAY_LEN, bayHoles, buildBay, type Bay, type BayKind } from './bays';
import { LOUNGE, buildNightLounge, loungePlan } from './sections/nightLounge';

/**
 * The Deck-2 Promenade (Phase 3 Task 2, spec §6.4): one continuous walk on the WEST side of Deck 2 through all 15
 * sections, 2.2 m clear (outer skin at x -2.8 to the inboard wall face at x -0.45; walkable centre band x -2.4..-0.85
 * with the 0.4 m wall clearance). Honed travertine with a deep-green wool runner, a brass handrail on standoffs along
 * the window side, cove light, and in the two-deck sections the roof-glass strip pulled over it as a splayed light well.
 * The inboard wall is walnut-panelled with closed, solid walnut doors and brass numerals to the rooms of Phases 4-6.
 *
 * Over the voids it becomes a gallery behind a glass balustrade (Library, Grove, Dining I) or a bridge (the Atrium:
 * a 2.2 m bridge down the middle, the two-storey portals open beside it); at the Bow it ends at a balustraded overlook
 * above the amphitheatre void; at the Stern at a closed double door. Straight stairs Deck 1 <-> 2 every two sections,
 * Deck 2 <-> 3 in the Racquet and Stern towers (stairs.ts). Balustrades stand exactly at the nav edges (inner face =
 * nav edge + wall clearance).
 */

const C = PLAYER.wallClearance;
const E = FLAGSHIP_EXTERIOR;
const N = FLAGSHIP.sections.length;
const F = IX.floor;
const Cl = IX.ceil;

export const PROMENADE = {
  /** Outer skin at deck height and the inboard wall's face. */
  xOuter: -2.8,
  xInboard: -0.45,
  wallT: 0.12,
  /** Void / well slab edge: the balustrade sits on a 0.1 m nosing west of it. */
  xEdge: -0.35,
  /** Walkable band (feet). */
  walk: [-2.8 + C, -0.45 - C] as const,
  centreX: (-2.8 - 0.45) / 2,
  runnerHalf: 0.55,
  runnerBorder: 0.06,
  /** Two-deck light well bottom over the promenade. */
  well: [-2.0, -0.45] as [number, number],
  /** The Atrium bridge half-width (2.2 m between its balustrade faces). */
  bridgeHalf: 1.2,
} as const;

// ------------------------------------------------------------------------------------------------ layout
export interface PromLayout {
  id: FlagshipSectionId;
  z0: number;
  z1: number;
  void: { kind: 'gallery' | 'grove' | 'atrium' | 'bow' | 'lounge'; z0: number; z1: number } | null;
  stairs: StairSpec[];
  /** Doors on the inboard wall (centre z, width). */
  doors: { z: number; w: number; label: string }[];
}

const STAIR_SECTIONS: Partial<Record<FlagshipSectionId, { down?: number; up?: number }>> = {
  bow: { down: 14.5 },
  grandSuites1: { down: 8 },
  spa: { down: 8 },
  dining2: { down: 8 },
  racquet: { down: 8, up: 17 },
  suites1: { down: 8 },
  stern: { down: 8, up: 17 },
};
/** Inboard-wall doors per section: offset from the section start, width (doubles for public rooms). */
const DOORS: Partial<Record<FlagshipSectionId, [number, number][]>> = {
  bow: [[22.2, DOOR.w], [25.6, DOOR.w]],
  grandSuites1: [[3.0, DOOR.w], [21.5, DOOR.w]],
  grandSuites2: [[6.0, DOOR.w], [21.0, DOOR.w]],
  spa: [[22.5, 1.5]],
  dining2: [[22.5, 1.5]],
  cinema: [[5.0, 1.5], [21.0, 1.5]],
  racquet: [[25.2, DOOR.w]],
  nightLounge: [[24.6, DOOR.w]],
  suites1: [[3.0, DOOR.w], [21.5, DOOR.w]],
  suites2: [[6.0, DOOR.w], [21.0, DOOR.w]],
  stern: [[3.4, DOOR.w]],
};

let layoutCache: Map<FlagshipSectionId, PromLayout> | null = null;
/** Per-section Promenade layout; door numbers run nose to tail (Promenade doors, then each stair's lobby doors). */
export function promLayouts(): Map<FlagshipSectionId, PromLayout> {
  if (layoutCache) return layoutCache;
  const out = new Map<FlagshipSectionId, PromLayout>();
  let n = 1;
  const next = (): string => String(n++);
  for (const id of FLAGSHIP_SECTION_IDS) {
    const { z0, z1 } = flagshipSectionLocal(id);
    let v: PromLayout['void'] = null;
    if (id === 'library' || id === 'dining1') v = { kind: 'gallery', z0: z0 + 0.85, z1: z1 - 0.85 };
    if (id === 'grove') v = { kind: 'grove', z0: z0 + 0.85, z1: z1 + FLAGSHIP.jointLength / 2 };
    if (id === 'atrium') v = { kind: 'atrium', z0: z0 - FLAGSHIP.jointLength / 2, z1: z1 - 0.85 };
    if (id === 'nightLounge') v = { kind: 'lounge', z0: LOUNGE.void.z0, z1: LOUNGE.void.z1 };
    if (id === 'bow') v = { kind: 'bow', z0: IX.bowScreenZ, z1: E.bowRoomDepth };
    const doors = (DOORS[id] ?? []).map(([o, w]) => ({ z: z0 + o, w, label: next() }));
    const stairs: StairSpec[] = [];
    const st = STAIR_SECTIONS[id];
    if (st?.down !== undefined) stairs.push({ kind: 'down', zFoot: z0 + st.down, labels: [next(), next(), next()] });
    if (st?.up !== undefined) stairs.push({ kind: 'up', zFoot: z0 + st.up, labels: [next(), next(), next()] });
    out.set(id, { id, z0, z1, void: v, stairs, doors });
  }
  layoutCache = out;
  return out;
}

/** The Atrium: a bridge down the middle with full-width landings at both ends. */
function atriumGeom(L: PromLayout, plan: SectionPlan): { solids: Rect2[]; l1: [number, number]; l2: [number, number]; stairFoot: number } {
  const B = PROMENADE.bridgeHalf;
  const za = plan.za;
  const zEnd = L.z1 - 0.85;
  // landing 1 starts 0.6 m into the Atrium: the Grove's void runs on across the joint (no slab edge on the joint plane)
  const l1: [number, number] = [za + 0.6, za + 2.6];
  const l2: [number, number] = [zEnd - 2.0, zEnd];
  const solids: Rect2[] = [
    { x0: -3, x1: PROMENADE.xEdge, z0: za, z1: l1[0] },
    { x0: -3, x1: B, z0: l1[0], z1: l1[1] },
    { x0: -B, x1: B, z0: l1[1], z1: l2[0] },
    { x0: -3, x1: 3, z0: l2[0], z1: l2[1] },
    { x0: -3, x1: 3, z0: zEnd, z1: plan.zb },
  ];
  return { solids, l1, l2, stairFoot: l2[0] - STAIR_RUN };
}
/** The Atrium's provisional stair (Task 4 replaces it with the floating stair): along the east wall up to landing 2. */
const ATRIUM_STAIR = { x0: 1.45, x1: 2.72 } as const;

/**
 * The bay rhythm of a section: a slot every ~4.2 m alternating an inboard place (banquette recess, art niche,
 * sculpture niche) with a planter on the window side; slots that collide with doors, stairs, voids or joints slide or
 * are dropped. Galleries over voids get planters only; the Atrium bridge none.
 */
export function promBays(L: PromLayout, plan: SectionPlan, stairs: StairInfo[]): Bay[] {
  const v = L.void;
  if (v?.kind === 'atrium') return [];
  const i = plan.i;
  const inBlocked: [number, number][] = [];
  const outBlocked: [number, number][] = [];
  const end0 = v?.kind === 'bow' ? v.z1 + 0.9 : plan.za + 1.5;
  const end1 = plan.zb - (i === N - 1 ? 1.2 : 1.5);
  for (const d of L.doors) inBlocked.push([d.z - d.w / 2 - DOOR.arch - 0.3, d.z + d.w / 2 + DOOR.arch + 0.3]);
  for (const s of stairs) inBlocked.push([s.gap[0] - 0.4, Math.max(s.gap[1], s.hole.z1) + 0.4]); // an up-stair tunnel runs on behind the wall
  if (v?.kind === 'gallery' || v?.kind === 'grove') inBlocked.push([v.z0 - 0.6, v.z1 + 0.6]);
  if (v?.kind === 'lounge') inBlocked.push([v.z0 - 0.6, LOUNGE.landingEnd + 0.4]);
  const free = (a: number, b: number, list: [number, number][]): boolean => a >= end0 && b <= end1 && !list.some(([p, q]) => b > p && a < q);
  const out: Bay[] = [];
  // inboard places first: the next kind in the cycle wherever it fits, then ~4 m of plain wall
  const cycle: BayKind[] = ['recess', 'art', 'sculpture'];
  let k = i % 3;
  let cursor = end0;
  while (cursor < end1) {
    const kind = cycle[k % 3]!;
    const len = BAY_LEN[kind];
    let placed = false;
    for (let z = cursor; z + len <= end1; z += 0.25) {
      if (!free(z, z + len, inBlocked)) continue;
      out.push({ kind, z0: z, z1: z + len, seed: (i * 13.7 + k * 3.1) % 1 });
      cursor = z + len + 4.0;
      placed = true;
      break;
    }
    k++;
    if (!placed) break;
  }
  // planters on the window side between them (and toward the ends), at least 3 m apart
  const anchors = [end0, ...out.map((x) => (x.z0 + x.z1) / 2), end1];
  const targets: number[] = [];
  for (let q = 0; q + 1 < anchors.length; q++) {
    const gap = anchors[q + 1]! - anchors[q]!;
    const n = gap > 9 ? 2 : gap > 3.5 ? 1 : 0;
    for (let m = 1; m <= n; m++) targets.push(anchors[q]! + (gap * m) / (n + 1));
  }
  let lastP = -Infinity;
  for (const t of targets) {
    for (const shift of [0, 0.6, -0.6, 1.2, -1.2]) {
      const a = t + shift - BAY_LEN.planter / 2;
      const b = a + BAY_LEN.planter;
      if (a - lastP < 1.5 || !free(a, b, outBlocked)) continue;
      out.push({ kind: 'planter', z0: a, z1: b, seed: (i * 7.3 + t) % 1 });
      lastP = b;
      break;
    }
  }
  out.sort((p, q) => p.z0 - q.z0);
  return out;
}

/** The section plan with the Promenade's slab holes, floor zones and light well. */
export function promenadePlan(id: FlagshipSectionId): { plan: SectionPlan; layout: PromLayout; stairs: StairInfo[] } {
  const L = promLayouts().get(id)!;
  const plan = defaultPlan(id);
  const pub = 'flagshipTravertine' as const;
  for (const d of [2, 3] as const) {
    const east = plan.floors[d][0]!.mat;
    plan.floors[d] = east === pub ? [{ x0: -3, x1: 3, mat: pub }] : [{ x0: -3, x1: PROMENADE.xInboard, mat: pub }, { x0: PROMENADE.xInboard, x1: 3, mat: east }];
  }
  plan.holes = { 2: [], 3: [] };
  const v = L.void;
  if (v?.kind === 'gallery') plan.holes[2].push({ x0: PROMENADE.xEdge, x1: 3, z0: v.z0, z1: v.z1 });
  if (v?.kind === 'grove') {
    plan.holes[2].push({ x0: PROMENADE.xEdge, x1: 3, z0: v.z0, z1: v.z1 });
    plan.holes[3].push({ x0: -3, x1: 3, z0: v.z0, z1: v.z1 });
  }
  if (v?.kind === 'atrium') {
    const g = atriumGeom(L, plan);
    plan.holes[2].push(...rectDiff({ x0: -3, x1: 3, z0: plan.za, z1: plan.zb }, g.solids));
    // the provisional stair's well through landing 2 is not needed: it arrives at the landing's front edge
    plan.holes[3].push({ x0: -3, x1: 3, z0: plan.za, z1: v.z1 });
  }
  if (v?.kind === 'bow') {
    plan.holes[2].push({ x0: -3, x1: 3, z0: v.z0, z1: v.z1 });
    plan.holes[3].push({ x0: -3, x1: 3, z0: v.z0, z1: v.z1 });
  }
  if (v?.kind === 'lounge') loungePlan(plan, PROMENADE.xEdge);
  const stairs = L.stairs.map(stairInfo);
  for (const s of stairs) plan.holes[s.spec.kind === 'down' ? 2 : 3].push(s.hole);
  if (flagshipOpenings(id).some((o) => o.kind === 'roofGlass') && plan.decks === 2) plan.wellBottom = PROMENADE.well;
  if (id === 'stern') plan.endWallSkip = [2];
  // cross walls close each void end that is not a joint (the shell's wall runs stop against them)
  if (v?.kind === 'gallery') plan.crossWallZ = [v.z0, v.z1];
  if (v?.kind === 'grove') plan.crossWallZ = [v.z0];
  if (v?.kind === 'bow' || v?.kind === 'atrium') plan.crossWallZ = [v.z1];
  return { plan, layout: L, stairs };
}

// ------------------------------------------------------------------------------------------------ build
export interface BalustradeRun {
  /** Centre line endpoints (x, z) and floor height (rail-relative). */
  a: [number, number];
  b: [number, number];
  y: number;
  /** Unit normal (x, z) pointing to the walkway side. */
  toWalk: [number, number];
}
export interface PromenadeBuild extends SectionBuild {
  balustrades: BalustradeRun[];
  bays: Bay[];
  layout: PromLayout;
  stairs: StairInfo[];
}

/** Build one section: shell + Promenade + stairs, with its walkable regions (train-local). */
export function buildPromenadeSection(id: FlagshipSectionId, lib: MaterialLibrary): PromenadeBuild {
  const mats = interiorMaterials(lib);
  const { plan, layout: L, stairs } = promenadePlan(id);
  const parts = new Parts(mats, `fi-${id}`);
  const ctx = shellInto(parts, plan, mats);
  const regions: Region[] = [];
  const runs: BalustradeRun[] = [];
  const i = sectionIndex(id);
  const xIn = PROMENADE.xInboard;
  const inb: Plane = { axis: 'x', at: xIn, dir: -1 };
  const trim = parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = parts.get('brass', 'brass', 'vertex');
  const v = L.void;
  const isJointA = i > 0;
  const isJointB = i < N - 1;
  const bays = promBays(L, plan, stairs);
  const navHoles: NonNullable<Region['holes']>[number][] = [];
  for (const b of bays) navHoles.push(...(buildBay(ctx, b) ?? []));

  /** Balustrade along a centre polyline; records the straight runs with their walkway side. */
  const bal = (pts: [number, number][], y: number, toWalk: [number, number][], opts: { openA?: boolean; openB?: boolean } = {}): void => {
    balustradeOpen(ctx, pts, y, opts);
    for (let k = 0; k + 1 < pts.length; k++) runs.push({ a: pts[k]!, b: pts[k + 1]!, y, toWalk: toWalk[k]! });
  };

  // ---------------------------------------------------------------- inboard wall: spans, gaps, doors
  const gaps: { z0: number; z1: number; kind: 'void' | 'stair' }[] = [];
  if (v?.kind === 'gallery' || v?.kind === 'grove') gaps.push({ z0: v.z0, z1: v.z1, kind: 'void' });
  if (v?.kind === 'atrium') gaps.push({ z0: plan.za, z1: v.z1, kind: 'void' });
  if (v?.kind === 'lounge') gaps.push({ z0: v.z0, z1: v.z1, kind: 'void' }, { z0: v.z1, z1: LOUNGE.landingEnd, kind: 'stair' });
  for (const s of stairs) gaps.push({ z0: s.gap[0], z1: s.gap[1], kind: 'stair' });
  for (const b of bays) if (b.kind === 'recess') gaps.push({ z0: b.z0, z1: b.z1, kind: 'void' });
  const wallStart = v?.kind === 'bow' ? v.z1 : plan.za;
  const wallEnd = plan.zb;
  gaps.sort((a, b) => a.z0 - b.z0);
  const spans: [number, number][] = [];
  {
    let cur = wallStart;
    for (const g of gaps) {
      if (g.z0 > cur + 1e-6) spans.push([cur, g.z0]);
      cur = Math.max(cur, g.z1);
    }
    if (wallEnd > cur + 1e-6) spans.push([cur, wallEnd]);
  }
  const doorsIn = L.doors;
  const niches = bayHoles(bays);
  for (const [sa, sb] of spans) {
    const doorHoles: WallHole[] = [];
    for (const d of doorsIn.filter((d) => d.z > sa && d.z < sb)) doorHoles.push(door(ctx, inb, d.z, F[1], d.label, d.w));
    const nicheHoles = niches.filter((h) => h.u0 > sa && h.u1 < sb);
    const holes = [...doorHoles, ...nicheHoles];
    planarWall(ctx, inb, sa, sb, F[1], Cl[1], F[1] + IX.datum, holes, DOOR.reveal);
    // a cove pelmet along the top of the inboard wall (light washes the ceiling from both edges)
    pelmet(ctx, sa, sb, !(Math.abs(sa - plan.za) < 1e-9 && isJointA), !(Math.abs(sb - plan.zb) < 1e-9 && (isJointB || i === N - 1)));
    // returns where the wall stops at a gap (never at a joint / the Bow cross wall, which carry on in the same plane)
    const capA = !(Math.abs(sa - plan.za) < 1e-9 && isJointA) && !(v?.kind === 'bow' && Math.abs(sa - v.z1) < 1e-9);
    const capB = !(Math.abs(sb - plan.zb) < 1e-9 && isJointB) && !(i === N - 1 && Math.abs(sb - plan.zb) < 1e-9);
    const wallsW = parts.get('walls', 'flagshipWalnut', 'lightmap');
    const ret = (z: number, dir: number): void => {
      wallsW.poly([[xIn, F[1], z], [xIn + PROMENADE.wallT, F[1], z], [xIn + PROMENADE.wallT, Cl[1], z], [xIn, Cl[1], z]], [0, 0, dir]);
    };
    const gapAtA = gaps.find((g) => Math.abs(g.z1 - sa) < 1e-9);
    const gapAtB = gaps.find((g) => Math.abs(g.z0 - sb) < 1e-9);
    // a void gap's end is closed by the cross wall in the same plane; a stair gap's by the well walls (from x0 + 0.02)
    if (capA && gapAtA?.kind === 'stair') ret(sa, -1);
    if (capB && gapAtB?.kind === 'stair') ret(sb, 1);
    // joinery: skirting, picture rail, panels between doors
    const mOf = (h: WallHole): number => (h.reveal ? 0 : DOOR.arch);
    const edges = uniqSorted([sa, sb, ...holes.flatMap((h) => [h.u0 - mOf(h), h.u1 + mOf(h)])]);
    for (let k = 0; k + 1 < edges.length; k++) {
      const a = edges[k]!;
      const b = edges[k + 1]!;
      const mid = (a + b) / 2;
      if (holes.some((h) => mid > h.u0 - mOf(h) && mid < h.u1 + mOf(h))) continue;
      const atJointA = Math.abs(a - plan.za) < 1e-9 && isJointA;
      const atJointB = Math.abs(b - plan.zb) < 1e-9 && isJointB;
      const atDoorA = doorHoles.some((h) => Math.abs(h.u1 + DOOR.arch - a) < 1e-9);
      const atDoorB = doorHoles.some((h) => Math.abs(h.u0 - DOOR.arch - b) < 1e-9);
      const atBowA = v?.kind === 'bow' && Math.abs(a - v.z1) < 1e-9;
      const atSternB = i === N - 1 && Math.abs(b - plan.zb) < 1e-9;
      const crossA = gapAtA?.kind === 'void' && Math.abs(a - sa) < 1e-9;
      const crossB = gapAtB?.kind === 'void' && Math.abs(b - sb) < 1e-9;
      const cA = !(atJointA || atDoorA || atBowA || crossA);
      const cB = !(atJointB || atDoorB || atSternB || crossB);
      planarRun(trim, inb, SKIRT, F[1], a, b, cA, cB, true);
      planarRun(brass, inb, RAIL, F[1] + IX.datum, a, b, cA, cB, false);
      planarPanels(ctx, inb, a, b, F[1] + 0.2, F[1] + IX.datum - 0.1, atJointA, atJointB);
    }
    // sconce anchors on the inboard wall every ~4.2 m
    for (let z = sa + 2; z < sb - 1; z += 4.2) if (!holes.some((h) => z > h.u0 - 0.5 && z < h.u1 + 0.5)) ctx.anchors.lamps.push([xIn - 0.12, F[1] + 1.95, z]);
    void nicheHoles;
  }

  // ---------------------------------------------------------------- void ends: cross walls (deck 2 east, deck 3), deck-1 partitions
  const crossWall = (z: number, dir: 1 | -1, deck: 2 | 3, x0: number): void => {
    const y0 = F[deck - 1]!;
    const y1 = Cl[deck - 1]!;
    planarWall(ctx, { axis: 'z', at: z, dir }, x0, 3, y0, y1, y0 + IX.datum);
  };
  const partition = (z: number, dir: 1 | -1, label: string): void => {
    const p: Plane = { axis: 'z', at: z, dir };
    const h = door(ctx, p, 0, F[0], label, 1.5);
    planarWall(ctx, p, -3, 3, F[0], Cl[0], F[0] + IX.datum, [h], DOOR.reveal);
    lobbyLike(ctx, p, -2.8, 2.8, [h], F[0]);
  };
  const lab = (): string => '';
  if (v?.kind === 'gallery') {
    crossWall(v.z0, 1, 2, xIn);
    crossWall(v.z1, -1, 2, xIn);
    partition(v.z0, 1, lab());
    partition(v.z1, -1, lab());
    bal([[PROMENADE.xEdge - 0.065, v.z0], [PROMENADE.xEdge - 0.065, v.z1]], F[1], [[-1, 0]], { openA: true, openB: true });
  }
  if (v?.kind === 'grove') {
    crossWall(v.z0, 1, 2, xIn);
    crossWall(v.z0, 1, 3, -3);
    partition(v.z0, 1, lab());
    bal([[PROMENADE.xEdge - 0.065, v.z0], [PROMENADE.xEdge - 0.065, v.z1]], F[1], [[-1, 0]], { openA: true, openB: true });
  }
  let extra: THREE.Mesh[] = [];
  if (v?.kind === 'lounge') {
    crossWall(v.z0, 1, 2, xIn);
    const e = 0.065;
    bal([[PROMENADE.xEdge - e, v.z0], [PROMENADE.xEdge - e, v.z1 + e], [2.75, v.z1 + e]], F[1], [[-1, 0], [0, 1]], { openA: true, openB: true });
    const room = buildNightLounge(ctx, PROMENADE.xEdge);
    regions.push(...room.regions);
    extra = room.extra;
  }
  if (v?.kind === 'bow') {
    crossWall(v.z1, -1, 2, xIn);
    crossWall(v.z1, -1, 3, -3);
    partition(v.z1, -1, lab());
    const zc = v.z1 + 0.065;
    bal([[-ctx.w(F[1] + 0.5, zc) + 0.03, zc], [xIn, zc]], F[1], [[0, 1]], { openB: true });
  }
  let atriumG: ReturnType<typeof atriumGeom> | null = null;
  if (v?.kind === 'atrium') {
    const g = (atriumG = atriumGeom(L, plan));
    const B = PROMENADE.bridgeHalf;
    const e = 0.065;
    const zEnd = v.z1;
    crossWall(zEnd, -1, 2, xIn);
    crossWall(zEnd, -1, 3, -3);
    partition(zEnd, -1, lab());
    // east: L1's front (facing the Grove void), the bridge's east edge, landing 2's front up to the stair
    const xw = (z: number): number => -ctx.w(F[1] + 0.5, z) + 0.03;
    bal(
      [[PROMENADE.xEdge - e, plan.za], [PROMENADE.xEdge - e, g.l1[0] + e], [B - e, g.l1[0] + e], [B - e, g.l2[0] + e], [ATRIUM_STAIR.x0 - BAL.capHW, g.l2[0] + e]],
      F[1],
      [[-1, 0], [0, 1], [-1, 0], [0, 1]],
      { openA: true },
    );
    // west: L1's back over the portal void, the bridge's west edge, landing 2's front
    bal([[xw(g.l1[1] - e), g.l1[1] - e], [-B + e, g.l1[1] - e], [-B + e, g.l2[0] + e], [xw(g.l2[0] + e), g.l2[0] + e]], F[1], [[0, -1], [1, 0], [0, 1]]);
    regions.push(...atriumStair(ctx, g, bal));
  }

  // ---------------------------------------------------------------- stairs
  for (const s of stairs) {
    regions.push(...buildStair(ctx, s));
    if (s.balustrade) bal([[PROMENADE.xEdge - 0.065, s.balustrade[0]], [PROMENADE.xEdge - 0.065, s.balustrade[1]]], F[1], [[-1, 0]], { openA: true });
  }

  // ---------------------------------------------------------------- Stern: the Promenade ends at a closed double door
  if (i === N - 1) {
    const p: Plane = { axis: 'z', at: plan.zb, dir: -1 };
    const h = door(ctx, p, PROMENADE.centreX, F[1], String(promDoorCount() + 1), 1.5);
    planarWall(ctx, p, -3, 3, F[1], Cl[1], F[1] + IX.datum, [h], DOOR.reveal);
    lobbyLike(ctx, p, -2.8, xIn, [h], F[1]);
  }

  // ---------------------------------------------------------------- outboard handrail (brackets on the piers)
  {
    const yR = F[1] + 0.9;
    const zA = v?.kind === 'bow' ? v.z1 + 0.15 : plan.za;
    const zB = plan.zb - (i === N - 1 ? 0.06 : 0);
    const off = 0.075;
    const xr = (z: number): number => -(ctx.w(yR, z) - off);
    const xb = (z: number): number => -ctx.w(yR - 0.06 + 0.03, z); // the rose sits on the wall at its top edge (the wall leans in)
    // brackets on the piers between the west Deck-2 windows, ~1.6 m apart
    const frames = flagshipOpenings(id).filter((o) => o.side === 'west' && o.y0 < yR + 0.1 && o.y1 > yR - 0.1).map((o) => [o.z0 - IX.frameW - 0.04, o.z1 + IX.frameW + 0.04] as const).sort((p, q) => p[0] - q[0]);
    const free: [number, number][] = [];
    let cur = zA + 0.25;
    for (const [f0, f1] of frames) {
      if (f0 > cur + 0.02) free.push([cur, Math.min(f0, zB - 0.25)]);
      cur = Math.max(cur, f1);
    }
    if (zB - 0.25 > cur + 0.02) free.push([cur, zB - 0.25]);
    const bz: number[] = [];
    for (const [f0, f1] of free) {
      const len = f1 - f0;
      if (len <= 0) continue;
      const nB = Math.max(1, Math.round(len / 1.6));
      for (let k = 0; k < nB; k++) {
        const z = f0 + (len * (k + 0.5)) / nB;
        if (bz.length === 0 || z - bz[bz.length - 1]! > 1.1) bz.push(z);
      }
    }
    wallHandrail(ctx, xr, xb, yR, zA, zB, !(isJointA && v?.kind !== 'bow'), !isJointB, bz);
  }

  // ---------------------------------------------------------------- the wool runner
  {
    const R = PROMENADE.runnerHalf;
    const cx = PROMENADE.centreX;
    const zA = v?.kind === 'bow' ? v.z1 + 0.6 : plan.za;
    const zB = i === N - 1 ? plan.zb - 0.6 : plan.zb;
    let rects: Rect2[] = [{ x0: cx - R, x1: cx + R, z0: zA, z1: zB }];
    if (atriumG) {
      const g = atriumG;
      const zl1 = (g.l1[0] + g.l1[1]) / 2 + 0.25;
      const zl2 = (g.l2[0] + g.l2[1]) / 2;
      rects = [
        { x0: cx - R, x1: cx + R, z0: zA, z1: zl1 + R },
        { x0: cx - R, x1: R, z0: zl1 - R, z1: zl1 + R },
        { x0: -R, x1: R, z0: zl1 - R, z1: zl2 + R },
        { x0: cx - R, x1: R, z0: zl2 - R, z1: zl2 + R },
        { x0: cx - R, x1: cx + R, z0: zl2 - R, z1: zB },
      ];
    }
    runner(ctx, rects, zA, zB, F[1]);
    // brass stair-rod edges along a straight runner
    if (!atriumG) {
      for (const x of [cx - R - 0.006, cx + R + 0.006]) {
        const nR = Math.max(1, Math.ceil((zB - zA) / 0.25));
        for (let k = 0; k < nR; k++) {
          const a = zA + ((zB - zA) * k) / nR;
          const b2 = zA + ((zB - zA) * (k + 1)) / nR;
          tube(brass, [x, F[1] + 0.007, a], [x, F[1] + 0.007, b2], 0.0065, 8, [k === 0 && !(Math.abs(zA - plan.za) < 1e-9 && isJointA), k === nR - 1 && !(Math.abs(zB - plan.zb) < 1e-9 && isJointB)]);
        }
      }
    }
  }

  // ---------------------------------------------------------------- joint thresholds: a brass inlay and a walnut beam
  for (const [zm, dir] of [[plan.za, 1], [plan.zb, -1]] as const) {
    if ((dir > 0 && !isJointA) || (dir < 0 && !isJointB)) continue;
    threshold(ctx, zm, dir);
  }

  // ---------------------------------------------------------------- regions (train-local)
  const [wx0, wx1] = PROMENADE.walk;
  if (atriumG) {
    const g = atriumG;
    const B = PROMENADE.bridgeHalf;
    const face = 0.1;
    regions.push({ xMin: wx0, xMax: wx1, zMin: plan.za, zMax: g.l1[1] - face - C, y: F[1] });
    regions.push({ xMin: wx0, xMax: B - face - C, zMin: g.l1[0] + face + C, zMax: g.l1[1] - face - C, y: F[1] });
    regions.push({ xMin: -B + face + C, xMax: B - face - C, zMin: g.l1[0] + face + C, zMax: g.l2[1] - C, y: F[1] });
    regions.push({ xMin: wx0, xMax: 2.8 - C, zMin: g.l2[0] + face + C, zMax: g.l2[1] - C, y: F[1] });
    regions.push({ xMin: wx0, xMax: wx1, zMin: g.l2[0] + face + C, zMax: plan.zb, y: F[1] });
  } else {
    const zA = v?.kind === 'bow' ? v.z1 + 0.1 + C : plan.za;
    const zB = i === N - 1 ? plan.zb - C : plan.zb;
    regions.push({ xMin: wx0, xMax: wx1, zMin: zA, zMax: zB, y: F[1], ...(navHoles.length ? { holes: navHoles } : {}) });
  }
  // Deck-1 hall under the Grove and the Atrium (the portals open onto it in Task 3)
  if (v?.kind === 'grove') regions.push({ xMin: -2.8 + C, xMax: 2.8 - C, zMin: v.z0 + C, zMax: plan.zb, y: F[0] });
  if (atriumG) {
    const sf = atriumG.stairFoot;
    regions.push({
      xMin: -2.8 + C, xMax: 2.8 - C, zMin: plan.za, zMax: atriumG.l2[1] - C, y: F[0],
      holes: [{ kind: 'rect', xMin: ATRIUM_STAIR.x0 - C - 0.02, xMax: 3, zMin: sf, zMax: atriumG.l2[1] }],
    });
  }

  const build = finishSection(ctx, regions);
  for (const m of extra) {
    build.group.add(m);
    build.meshes.push(m);
  }
  return { ...build, balustrades: runs, layout: L, stairs, bays };
}

/** A cove pelmet along the inboard wall's top: a walnut fascia standing 0.17 m off the wall, open above. */
function pelmet(ctx: ShellContext, z0: number, z1: number, capA: boolean, capB: boolean): void {
  const acc = ctx.parts.get('pelmet', 'flagshipWalnut', 'vertex');
  const x0 = PROMENADE.xInboard;
  const xf = x0 - 0.17;
  const yb = Cl[1] - 0.24;
  const yt = Cl[1] - 0.09;
  const t = 0.02;
  // bottom tray (wall -> fascia), fascia (front, back, top edge)
  acc.poly([[x0, yb, z0], [xf - t, yb, z0], [xf - t, yb, z1], [x0, yb, z1]], [0, -1, 0]);
  acc.poly([[xf - t, yb, z0], [xf - t, yt, z0], [xf - t, yt, z1], [xf - t, yb, z1]], [-1, 0, 0]);
  acc.poly([[xf, yb + 0.03, z0], [xf, yt, z0], [xf, yt, z1], [xf, yb + 0.03, z1]], [1, 0, 0]);
  acc.poly([[xf - t, yt, z0], [xf, yt, z0], [xf, yt, z1], [xf - t, yt, z1]], [0, 1, 0]);
  acc.poly([[xf, yb + 0.03, z0], [x0, yb + 0.03, z0], [x0, yb + 0.03, z1], [xf, yb + 0.03, z1]], [0, 1, 0]);
  for (const [z, d, on] of [[z0, -1, capA], [z1, 1, capB]] as const) {
    if (!on) continue;
    acc.poly([[xf - t, yb, z], [xf, yb, z], [xf, yt, z], [xf - t, yt, z]], [0, 0, d]);
    acc.poly([[xf, yb, z], [x0, yb, z], [x0, yb + 0.03, z], [xf, yb + 0.03, z]], [0, 0, d]);
  }
  ctx.anchors.cove.push([[x0 - 0.08, yb + 0.06, z0 + 0.1], [x0 - 0.08, yb + 0.06, z1 - 0.1]]);
}

/**
 * The section joint as a threshold between districts (half built by each section, nothing on the joint plane): a
 * brass inlay line across the floor and a walnut beam dropped 0.14 m across the Promenade ceiling.
 */
function threshold(ctx: ShellContext, zm: number, dir: 1 | -1): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const beam = ctx.parts.get('beams', 'flagshipWalnut', 'lightmap');
  const xo = -2.8 + 0.01;
  const xi = PROMENADE.xInboard - 0.01;
  const R = PROMENADE.runnerHalf;
  const cx = PROMENADE.centreX;
  const zA = dir > 0 ? zm : zm - 0.014;
  const zB = dir > 0 ? zm + 0.014 : zm;
  const omit: ('z-' | 'z+' | 'y-')[] = ['y-', dir > 0 ? 'z-' : 'z+'];
  cbox(brass, xo, cx - R - 0.02, F[1], F[1] + 0.0025, zA, zB, 0.0008, omit);
  cbox(brass, cx + R + 0.02, xi, F[1], F[1] + 0.0025, zA, zB, 0.0008, omit);
  cbox(brass, cx - R - 0.012, cx + R + 0.012, F[1] + 0.008, F[1] + 0.0105, zA, zB, 0.0008, omit);
  // the beam: only under a Deck-2 ceiling (not where the Grove / Atrium void runs across the joint)
  if (!ctx.slabAt(2, cx, zm + dir * 0.1) && ctx.top(zm + dir * 0.1) !== Cl[1]) return;
  if (ctx.plan.holes[2].some((h) => cx > h.x0 && cx < h.x1 && zm + dir * 0.1 > h.z0 && zm + dir * 0.1 < h.z1)) return;
  const yb = Cl[1] - 0.14;
  const z2 = zm + dir * 0.32;
  const za = Math.min(zm, z2);
  const zb = Math.max(zm, z2);
  const wo = (y: number): number => -ctx.w(y, zm) + 0.002;
  const xIn = PROMENADE.xInboard;
  beam.poly([[wo(yb), yb, za], [xIn, yb, za], [xIn, yb, zb], [wo(yb), yb, zb]], [0, -1, 0]);
  // the free face (toward the section's own interior)
  const zf = z2;
  const ys = [yb, yb + 0.05, yb + 0.1, Cl[1]];
  for (let k = 0; k + 1 < ys.length; k++) beam.poly([[wo(ys[k]!), ys[k]!, zf], [xIn, ys[k]!, zf], [xIn, ys[k + 1]!, zf], [wo(ys[k + 1]!), ys[k + 1]!, zf]], [0, 0, dir]);
  // brass edge line under the free edge
  cbox(brass, wo(yb) + 0.01, xIn - 0.01, yb - 0.004, yb, z2 - (dir > 0 ? 0.012 : 0), z2 + (dir > 0 ? 0 : 0.012), 0.001, ['y+']);
}

/** Number of door labels allotted by the layouts (the Stern's end door takes the next one). */
function promDoorCount(): number {
  let n = 0;
  for (const L of promLayouts().values()) n += L.doors.length + L.stairs.length * 3;
  return n;
}

/** Skirting, rail and panels on a partition, like the stair lobbies. */
function lobbyLike(ctx: ShellContext, p: Plane, u0: number, u1: number, holes: WallHole[], yF: number): void {
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const lim = (y: number): number => (p.axis === 'z' ? ctx.w(y, p.at) - 0.03 : Infinity);
  const top = yF + IX.datum;
  const lo = Math.max(u0 + 0.03, -lim(yF));
  const hi = Math.min(u1 - 0.03, lim(yF));
  const segs: [number, number][] = [];
  let cur = lo;
  for (const h of [...holes].sort((a, b) => a.u0 - b.u0)) {
    const a = h.u0 - DOOR.arch;
    const b = h.u1 + DOOR.arch;
    if (a > cur + 0.05) segs.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (hi > cur + 0.05) segs.push([cur, hi]);
  const atDoor = (u: number): boolean => holes.some((h) => Math.abs(h.u0 - DOOR.arch - u) < 1e-9 || Math.abs(h.u1 + DOOR.arch - u) < 1e-9);
  for (const [a, b] of segs) {
    planarRun(trim, p, SKIRT, yF, a, b, !atDoor(a), !atDoor(b), true);
    planarRun(brass, p, RAIL, top, Math.max(a, -lim(top + 0.03)), Math.min(b, lim(top + 0.03)), !atDoor(a), !atDoor(b), false);
    planarPanels(ctx, p, Math.max(a + 0.02, -lim(top)), Math.min(b - 0.02, lim(top)), yF + 0.2, top - 0.1);
  }
}

/**
 * Balustrade with optional open ends: an open end has no post and stops flush at the endpoint (it continues in the
 * next section across a joint, or dies into a cross wall / the inboard wall).
 */
function balustradeOpen(ctx: ShellContext, pts: [number, number][], y: number, o: { openA?: boolean; openB?: boolean }): void {
  balustrade(ctx, pts, y, { a: o.openA, b: o.openB });
}

/** The Atrium's provisional straight stair (Deck 1 -> landing 2), open on its west side behind a sloped balustrade. */
function atriumStair(ctx: ShellContext, g: ReturnType<typeof atriumGeom>, _bal: unknown): Region[] {
  const tread = ctx.parts.get('stairs', 'flagshipTravertine', 'lightmap');
  const stringer = ctx.parts.get('stringer', 'flagshipWalnut', 'lightmap');
  const soffit = ctx.parts.get('stairSoffit', 'flagshipPlaster', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const { x0, x1 } = ATRIUM_STAIR;
  const zA = g.stairFoot;
  const zB = g.l2[0];
  const yL = F[0];
  const yH = F[1];
  const rise = (yH - yL) / STAIR.risers;
  for (let k = 1; k <= STAIR.risers; k++) {
    const zr = zA + (k - 1) * STAIR.going;
    const yb = yL + (k - 1) * rise;
    const yt = yL + k * rise;
    if (k < STAIR.risers) tread.poly([[x0, yb, zr], [x1, yb, zr], [x1, yt, zr], [x0, yt, zr]], [0, 0, -1]);
    // (the 17th riser is the landing's slab edge)
    if (k < STAIR.risers) {
      tread.poly([[x0, yt, zr], [x1, yt, zr], [x1, yt, zr + STAIR.going], [x0, yt, zr + STAIR.going]], UP);
      cbox(brass, x0 + 0.04, x1 - 0.04, yt, yt + 0.004, zr + 0.015, zr + 0.045, 0.0015, ['y-']);
    }
  }
  // stringers (both faces) and the sloped plaster soffit under the flight: a 0.3 m deep waist below the nosing line
  const nose = (z: number): number => yL + rise + ((z - zA) * rise) / STAIR.going;
  const under = (z: number): number => Math.max(yL, nose(z) - 0.42);
  const zs: number[] = [];
  for (let k = 0; k <= STAIR.risers - 1; k++) zs.push(zA + k * STAIR.going);
  const stepTop = (z: number): number => yL + rise * Math.min(STAIR.risers, Math.floor((z - zA) / STAIR.going + 1e-9) + 1);
  for (const [x, dir] of [[x0, -1], [x1, 1]] as const) {
    for (let k = 0; k + 1 < zs.length; k++) {
      const za = zs[k]!;
      const zb = zs[k + 1]!;
      const ytop = stepTop(za);
      stringer.poly([[x, under(za), za], [x, under(zb), zb], [x, ytop, zb], [x, ytop, za]], [dir, 0, 0]);
    }
  }
  // soffit: from where the waist leaves the floor up to the landing, then a short riser to the slab's underside
  const zLift = zA + (0.42 - rise) * (STAIR.going / rise);
  soffit.poly([[x0, yL, Math.max(zA, zLift)], [x1, yL, Math.max(zA, zLift)], [x1, under(zB), zB], [x0, under(zB), zB]], [0, -1, -0.5]);
  soffit.poly([[x0, under(zB), zB], [x1, under(zB), zB], [x1, Cl[0], zB], [x0, Cl[0], zB]], [0, 0, -1]);
  // sloped balustrade on the west stringer: posts, glass bays, a brass cap following the pitch
  const xb = x0 + BAL.capHW;
  const posts = [zA + 0.12, zA + 1.5, zA + 3.0, zB - 0.06];
  for (const zp of posts) cbox(bronze, xb - BAL.postHW, xb + BAL.postHW, nose(zp) + 0.0, nose(zp) + 0.95, zp - BAL.postHW, zp + BAL.postHW, 0.006, ['y-', 'y+']);
  for (let k = 0; k + 1 < posts.length; k++) {
    const za = posts[k]! + BAL.postHW + 0.01;
    const zb = posts[k + 1]! - BAL.postHW - 0.01;
    glass.poly([[xb, nose(za) + 0.07, za], [xb, nose(zb) + 0.07, zb], [xb, nose(zb) + 0.95, zb], [xb, nose(za) + 0.95, za]], [-1, 0, 0]);
  }
  const ra = posts[0]!;
  const rb = posts[posts.length - 1]!;
  const n = 8;
  for (let k = 0; k < n; k++) {
    const za = ra + ((rb - ra) * k) / n;
    const zb = ra + ((rb - ra) * (k + 1)) / n;
    tube(brass, [xb, nose(za) + 0.975, za], [xb, nose(zb) + 0.975, zb], 0.024, 10, [k === 0, k === n - 1]);
  }
  const regions: Region[] = [
    {
      xMin: x0 + BAL.capHW * 2 + C, xMax: x1 - C, zMin: zA - C - 0.05, zMax: zB + 0.1 + C + 0.2, y: yL,
      ramp: { axis: 'z', from: zA, to: zB, yFrom: yL, yTo: yH },
    },
  ];
  return regions;
}

/** The wool runner: union of rects, a cream border round a green field, 8 mm proud; no edge faces at joints. */
function runner(ctx: ShellContext, rects: Rect2[], zA: number, zB: number, y: number): void {
  const field = ctx.parts.get('runner', 'wool', 'lightmap');
  const border = ctx.parts.get('runnerBorder', 'woolBorder', 'lightmap');
  const H = 0.008;
  const b = PROMENADE.runnerBorder;
  const plan = ctx.plan;
  const i = plan.i;
  const shrink = (r: Rect2): Rect2 => ({
    x0: r.x0 + b,
    x1: r.x1 - b,
    z0: Math.abs(r.z0 - plan.za) < 1e-9 && i > 0 ? r.z0 : r.z0 + b,
    z1: Math.abs(r.z1 - plan.zb) < 1e-9 && i < N - 1 ? r.z1 : r.z1 - b,
  });
  const core = rects.map(shrink);
  const xs = uniqSorted([...rects, ...core].flatMap((r) => [r.x0, r.x1]));
  const zs = uniqSorted([...rects, ...core].flatMap((r) => [r.z0, r.z1]));
  const inR = (x: number, z: number, set: Rect2[]): boolean => set.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const cls = (a: number, c: number): 0 | 1 | 2 => {
    const x = (xs[a]! + xs[a + 1]!) / 2;
    const z = (zs[c]! + zs[c + 1]!) / 2;
    return inR(x, z, core) ? 2 : inR(x, z, rects) ? 1 : 0;
  };
  const yt = y + H;
  for (let c = 0; c + 1 < zs.length; c++) {
    // merge along x per row by class
    let a = 0;
    while (a + 1 < xs.length) {
      const k = cls(a, c);
      let e = a + 1;
      while (e + 1 < xs.length && cls(e, c) === k) e++;
      if (k > 0) {
        const acc = k === 2 ? field : border;
        acc.poly([[xs[a]!, yt, zs[c]!], [xs[e]!, yt, zs[c]!], [xs[e]!, yt, zs[c + 1]!], [xs[a]!, yt, zs[c + 1]!]], UP);
      }
      a = e;
    }
  }
  // edge faces on the union's boundary (cells on the border class border the outside)
  for (let c = 0; c + 1 < zs.length; c++) {
    for (let a = 0; a + 1 < xs.length; a++) {
      if (cls(a, c) === 0) continue;
      const x0 = xs[a]!, x1 = xs[a + 1]!, z0 = zs[c]!, z1 = zs[c + 1]!;
      if (a === 0 || cls(a - 1, c) === 0) border.poly([[x0, y, z0], [x0, y, z1], [x0, yt, z1], [x0, yt, z0]], [-1, 0, 0]);
      if (a + 2 === xs.length || cls(a + 1, c) === 0) border.poly([[x1, y, z0], [x1, y, z1], [x1, yt, z1], [x1, yt, z0]], [1, 0, 0]);
      const jointLo = Math.abs(z0 - plan.za) < 1e-9 && i > 0;
      const jointHi = Math.abs(z1 - plan.zb) < 1e-9 && i < N - 1;
      if ((c === 0 || cls(a, c - 1) === 0) && !jointLo) border.poly([[x0, y, z0], [x1, y, z0], [x1, yt, z0], [x0, yt, z0]], [0, 0, -1]);
      if ((c + 2 === zs.length || cls(a, c + 1) === 0) && !jointHi) border.poly([[x0, y, z1], [x1, y, z1], [x1, yt, z1], [x0, yt, z1]], [0, 0, 1]);
    }
  }
  void zA;
  void zB;
}

// ------------------------------------------------------------------------------------------------ all sections
/** The Promenade through all 15 sections (each with its shell, stairs and regions). */
export function buildPromenade(lib: MaterialLibrary): PromenadeBuild[] {
  return FLAGSHIP_SECTION_IDS.map((id) => buildPromenadeSection(id, lib));
}

/** One group holding every section (train-local) and the concatenated train-local regions. */
export function buildFlagshipInterior(lib: MaterialLibrary): { group: THREE.Group; regions: Region[]; sections: PromenadeBuild[] } {
  const sections = buildPromenade(lib);
  const group = new THREE.Group();
  group.name = 'flagship-interior';
  for (const s of sections) group.add(s.group);
  return { group, regions: sections.flatMap((s) => s.regions), sections };
}

export type { V3 };
