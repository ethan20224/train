import * as THREE from 'three';
import { FLAGSHIP, FLAGSHIP_DOORS, FLAGSHIP_DOOR_MOTION as M, FLAGSHIP_EXTERIOR as E, flagshipOpenings, flagshipSectionLocal } from '../../layout';
import type { FlagshipExteriorMaterials } from './materials';
import { BRUSH_TILE } from './materials';
import { halfProfile, type HalfProfile } from './profile';
import { DOORWAY, atSigma, baseRows, holeOf, holeRows, holeSpan, insetHole, isPortal, sigmaAtY, uniq, type Hole } from './body';
import { Buf, LODS, type RGB, type V3 } from './geom';

/**
 * The Flagship's door leaves (spec §6.1 "doors disappear into the skin when closed"; Phase 2 Task 4). Every door is
 * bi-parting and plug-sliding: closed, each leaf is a piece of the skin itself (swept from the same cross-section, 2 mm
 * behind it, inside a 6 mm reveal with a black seal), so it shares the body's curvature and brushing; opening, the leaves pull in 30 mm
 * along the skin normal, then slide along the skin into pockets behind it. Guest doors are bronze leaves; the Atrium
 * portal is two storeys of bronze-framed glass (bronze stiles and rails, a transom on the waist line with a brass inlay
 * that continues the pinstripe, champagne beads round the panes).
 *
 * All leaves of the train share one mesh per material (bronze, champagne, brass, seal rubber, glass: 5 draw calls). Each vertex
 * carries its door (aDoor), its slide direction (aDir) and the skin normal it pulls in along (aPull); the vertex shader
 * moves it from a uniform per door: (pull, slide, shown). Hidden doors (their section at the far LOD, where the body has
 * no doorway) collapse to a point.
 */
export type FlagshipDoorId = (typeof FLAGSHIP_DOORS)[number]['id'];
export type FlagshipDoorSide = 'west' | 'east';
const BT = BRUSH_TILE;
const DOOR_IDS: readonly FlagshipDoorId[] = FLAGSHIP_DOORS.map((d) => d.id);
const SIDES: readonly FlagshipDoorSide[] = ['west', 'east'];
const slot = (id: FlagshipDoorId, side: FlagshipDoorSide): number => DOOR_IDS.indexOf(id) * 2 + (side === 'east' ? 1 : 0);

/** Portal leaf detail (m, in the skin's own sigma / z): stile and head-rail width, kick rail, transom, bead. */
const STILE = 0.085;
const KICK = 0.17;
const TRANSOM = 0.12;
const BEAD = 0.012;
const MEET_GAP = 0.0015;

type LeafBucket = 'bronze' | 'champagne' | 'brass' | 'rubber' | 'glass';
const LEAF_BUCKETS: readonly LeafBucket[] = ['bronze', 'champagne', 'brass', 'rubber', 'glass'];

/** A vertex buffer whose vertices also carry the door they belong to, their slide direction and their pull normal. */
class LeafBuf extends Buf {
  door = 0;
  dir = 0;
  pullX = 0;
  pullY = 0;
  readonly aDoor: number[] = [];
  readonly aDir: number[] = [];
  readonly aPull: number[] = [];
  override vertex(p: V3, n: V3, u: number, v: number, c?: RGB): number {
    this.aDoor.push(this.door);
    this.aDir.push(this.dir);
    this.aPull.push(this.pullX, this.pullY);
    return super.vertex(p, n, u, v, c);
  }
}

/** Door id -> section index (each door sits at its section's centre). */
function sectionOf(offset: number): number {
  return FLAGSHIP.sections.findIndex((s) => {
    const { z0, z1 } = flagshipSectionLocal(s.id);
    return offset > z0 && offset < z1;
  });
}

interface LeafCtx {
  h: HalfProfile;
  rows: readonly number[];
  /** The leaves' outline (the doorway inset by its reveal / frame), rounded corners included. */
  clip: Hole;
}

/** A vertex on the skin at (s, z), `off` along the normal (negative: inside), carrying its pull normal. */
function vtx(b: LeafBuf, h: HalfProfile, s: number, z: number, off: number, n?: V3): number {
  const p = atSigma(h, s);
  b.pullX = p.nx;
  b.pullY = p.ny;
  return b.vertex([p.x + off * p.nx, p.y + off * p.ny, z], n ?? [p.nx, p.ny, 0], z / BT, s / BT);
}

/** The z interval of the leaf region [za, zb] at row s, clipped to the rounded outline. */
function spanAt(c: LeafCtx, s: number, za: number, zb: number): [number, number] {
  const [c0, c1] = holeSpan(c.clip, s);
  return [Math.max(za, c0), Math.min(zb, c1)];
}

/** A patch of leaf face over sigma [s0, s1] x z [za, zb] (clipped to the outline), `off` along the normal. */
function patch(b: LeafBuf, c: LeafCtx, s0: number, s1: number, za: number, zb: number, off: number): void {
  if (s1 - s0 < 1e-6 || zb - za < 1e-6) return;
  const rs = uniq([s0, s1, ...c.rows.filter((s) => s > s0 && s < s1)]);
  for (let k = 0; k < rs.length - 1; k++) {
    const sa = rs[k]!;
    const sb = rs[k + 1]!;
    const [a0, a1] = spanAt(c, sa, za, zb);
    const [b0, b1] = spanAt(c, sb, za, zb);
    if (a1 - a0 < 1e-7 && b1 - b0 < 1e-7) continue;
    b.quad(vtx(b, c.h, sa, a0, off), vtx(b, c.h, sa, a1, off), vtx(b, c.h, sb, b1, off), vtx(b, c.h, sb, b0, off));
  }
}

/** The leaf's edges (its thickness), from the face at `off` back by `t`, all round the region. */
function edges(b: LeafBuf, c: LeafCtx, s0: number, s1: number, za: number, zb: number, off: number, t: number): void {
  const rs = uniq([s0, s1, ...c.rows.filter((s) => s > s0 && s < s1)]);
  for (let k = 0; k < rs.length - 1; k++) {
    const sa = rs[k]!;
    const sb = rs[k + 1]!;
    const [a0, a1] = spanAt(c, sa, za, zb);
    const [b0, b1] = spanAt(c, sb, za, zb);
    for (const [zA, zB, sg] of [[a0, b0, -1], [a1, b1, 1]] as const) {
      const n: V3 = [0, 0, sg];
      b.quad(vtx(b, c.h, sa, zA, off, n), vtx(b, c.h, sa, zA, off - t, n), vtx(b, c.h, sb, zB, off - t, n), vtx(b, c.h, sb, zB, off, n));
    }
  }
  for (const [s, sg] of [[s0, -1], [s1, 1]] as const) {
    const [z0, z1] = spanAt(c, s, za, zb);
    if (z1 - z0 < 1e-6) continue;
    const p = atSigma(c.h, s);
    // profile tangent in the direction of increasing sigma
    const tx = s >= 0 ? -p.ny : p.ny;
    const ty = s >= 0 ? p.nx : -p.nx;
    // outward: toward increasing sigma at s1, decreasing at s0
    const n: V3 = [sg * tx, sg * ty, 0];
    b.quad(vtx(b, c.h, s, z0, off, n), vtx(b, c.h, s, z1, off, n), vtx(b, c.h, s, z1, off - t, n), vtx(b, c.h, s, z0, off - t, n));
  }
}

/** One guest-door leaf: a flush bronze panel with its 30 mm edges. */
function guestLeaf(bk: Record<LeafBucket, LeafBuf>, c: LeafCtx, za: number, zb: number): void {
  const off = -DOORWAY.leafOff;
  patch(bk.bronze, c, c.clip.s0, c.clip.s1, za, zb, off);
  edges(bk.rubber, c, c.clip.s0, c.clip.s1, za, zb, off, DOORWAY.leafThickness);
}

/**
 * One portal leaf: bronze stiles, head rail, kick rail and a transom on the waist line (brass inlay continuing the
 * pinstripe), champagne beads round two tall glass panes.
 */
function portalLeaf(bk: Record<LeafBucket, LeafBuf>, c: LeafCtx, za: number, zb: number, sWaist: number): void {
  const off = -DOORWAY.leafOff;
  const { s0, s1 } = c.clip;
  // which sigma end is the bottom (farther from the crown)
  const bottomAtS1 = Math.abs(s1) > Math.abs(s0);
  const sTopEdge = bottomAtS1 ? s0 : s1;
  const sBotEdge = bottomAtS1 ? s1 : s0;
  const up = bottomAtS1 ? -1 : 1; // sigma direction pointing up the flank
  const headIn = sTopEdge - up * STILE;
  const kickIn = sBotEdge + up * KICK;
  const tA = sWaist - TRANSOM / 2;
  const tB = sWaist + TRANSOM / 2;
  const lo = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
  const fr = bk.bronze;
  // rails (full leaf width) and stiles (between the rails)
  patch(fr, c, ...lo(sTopEdge, headIn), za, zb, off);
  patch(fr, c, ...lo(kickIn, sBotEdge), za, zb, off);
  patch(fr, c, ...lo(tA, tB), za + STILE, zb - STILE, off);
  const [sr0, sr1] = lo(headIn, kickIn);
  patch(fr, c, sr0, sr1, za, za + STILE, off);
  patch(fr, c, sr0, sr1, zb - STILE, zb, off);
  edges(bk.rubber, c, s0, s1, za, zb, off, DOORWAY.leafThickness);
  // brass inlay on the transom, on the waist line like the body's pinstripe (1.5 mm proud of the leaf face)
  const pw = E.pinstripeWidth / 2;
  patch(bk.brass, c, sWaist - pw, sWaist + pw, za + STILE, zb - STILE, off + 0.0015);
  // two panes (above and below the transom), each in a champagne bead, the glass 6 mm back in the frame
  const panes: [number, number][] = [lo(headIn, up > 0 ? tB : tA), lo(up > 0 ? tA : tB, kickIn)].map(([a, b]) => lo(a, b));
  const pz0 = za + STILE;
  const pz1 = zb - STILE;
  for (const [pa, pb] of panes) {
    const ch = bk.champagne;
    const bo = off - 0.001;
    patch(ch, c, pa, pa + BEAD, pz0, pz1, bo);
    patch(ch, c, pb - BEAD, pb, pz0, pz1, bo);
    patch(ch, c, pa + BEAD, pb - BEAD, pz0, pz0 + BEAD, bo);
    patch(ch, c, pa + BEAD, pb - BEAD, pz1 - BEAD, pz1, bo);
    patch(bk.glass, c, pa + BEAD, pb - BEAD, pz0 + BEAD, pz1 - BEAD, off - 0.006);
  }
}

/** Vertex hook: move each leaf vertex by its door's (pull, slide, shown). */
function withDoorMotion<T extends THREE.Material>(base: T, state: { value: THREE.Vector3[] }, name: string): T {
  const m = base.clone() as T;
  m.name = name;
  const prev = base.onBeforeCompile;
  const prevKey = base.customProgramCacheKey.bind(base);
  m.onBeforeCompile = (sh, renderer) => {
    prev.call(base, sh, renderer);
    sh.uniforms.uDoorState = state;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aDoor;
        attribute float aDir;
        attribute vec2 aPull;
        uniform vec3 uDoorState[${DOOR_IDS.length * 2}];`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 ds = uDoorState[int(aDoor + 0.5)];
          transformed.xy -= aPull * ds.x;
          transformed.z += aDir * ds.y;
          transformed *= ds.z;
        }`,
      );
  };
  m.customProgramCacheKey = () => `${prevKey()}|flagshipDoor`;
  return m;
}

export interface FlagshipDoors {
  /** Train-local leaves (rail-top frame): add to the Flagship model group. */
  group: THREE.Group;
  /** Pose one door (both leaves): t in [0, 1] over the opening motion (pull in, then slide). */
  setOpen(id: FlagshipDoorId, side: FlagshipDoorSide, t: number): void;
  /** Show / hide a door's leaves (hidden where the body's far LOD has no doorway). */
  setShown(id: FlagshipDoorId, shown: boolean): void;
  /** Current opening per door and side (t as last set). */
  state(): Record<FlagshipDoorId, Record<FlagshipDoorSide, number>>;
  /** Copy the exterior materials' environment map onto the leaf materials (after the platform capture). */
  applyEnv(): void;
  /** Section index carrying each door. */
  readonly sections: Readonly<Record<FlagshipDoorId, number>>;
}

const ease = (t: number): number => t * t * (3 - 2 * t);
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export function buildFlagshipDoors(mats: FlagshipExteriorMaterials): FlagshipDoors {
  const bk = Object.fromEntries(LEAF_BUCKETS.map((b) => [b, new LeafBuf()])) as Record<LeafBucket, LeafBuf>;
  const slideLen = new Float32Array(DOOR_IDS.length * 2);
  const sections = {} as Record<FlagshipDoorId, number>;
  const lod = LODS[0];

  for (const d of FLAGSHIP_DOORS) {
    const si = sectionOf(d.offset);
    sections[d.id] = si;
    const sec = FLAGSHIP.sections[si]!;
    const h = halfProfile(sec.decks);
    for (const side of SIDES) {
      const o = flagshipOpenings(sec.id).find((x) => x.kind === 'door' && x.side === side && Math.abs((x.z0 + x.z1) / 2 - d.offset) < 1e-6);
      if (!o) throw new Error(`flagship doors: no ${side} opening for ${d.id}`);
      const hl = holeOf(h, o)!;
      const portal = isPortal(o);
      const clip = insetHole(hl, DOORWAY.gap);
      const rows = uniq([...baseRows(h, clip.s0, clip.s1, lod), ...holeRows(clip, lod.cornerSteps * 2)]).filter((s) => s >= clip.s0 - 1e-7 && s <= clip.s1 + 1e-7);
      const c: LeafCtx = { h, rows, clip };
      const k = slot(d.id, side);
      const zc = (clip.z0 + clip.z1) / 2;
      // slide far enough that the meeting edge passes behind the skin edge
      slideLen[k] = zc - clip.z0 + 0.03;
      const sWaist = sigmaAtY(h, E.waistLineY) * Math.sign(hl.s0 + hl.s1);
      for (const dir of [-1, 1] as const) {
        for (const b of LEAF_BUCKETS) {
          bk[b].door = k;
          bk[b].dir = dir;
        }
        const za = dir < 0 ? clip.z0 : zc + MEET_GAP;
        const zb = dir < 0 ? zc - MEET_GAP : clip.z1;
        if (portal) portalLeaf(bk, c, za, zb, sWaist);
        else guestLeaf(bk, c, za, zb);
      }
    }
  }

  const state = { value: Array.from({ length: DOOR_IDS.length * 2 }, () => new THREE.Vector3(0, 0, 1)) };
  const leafMats: Record<LeafBucket, THREE.Material> = {
    bronze: withDoorMotion(mats.bronze, state, 'flagshipDoorBronze'),
    champagne: withDoorMotion(mats.champagne, state, 'flagshipDoorChampagne'),
    brass: withDoorMotion(mats.brass, state, 'flagshipDoorBrass'),
    rubber: withDoorMotion(mats.rubber, state, 'flagshipDoorSeal'),
    glass: withDoorMotion(mats.glass, state, 'flagshipDoorGlass'),
  };

  const group = new THREE.Group();
  group.name = 'flagship-doors';
  for (const b of LEAF_BUCKETS) {
    const src = bk[b];
    if (src.idx.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(src.nor), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(src.uv), 2));
    geo.setAttribute('aDoor', new THREE.BufferAttribute(new Float32Array(src.aDoor), 1));
    geo.setAttribute('aDir', new THREE.BufferAttribute(new Float32Array(src.aDir), 1));
    geo.setAttribute('aPull', new THREE.BufferAttribute(new Float32Array(src.aPull), 2));
    geo.setIndex(src.count > 65535 ? new THREE.Uint32BufferAttribute(src.idx, 1) : new THREE.Uint16BufferAttribute(src.idx, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius += 3; // the leaves travel up to ~2 m along z
    const mesh = new THREE.Mesh(geo, leafMats[b]);
    mesh.name = `flagship-doors-${b}`;
    mesh.castShadow = false;
    mesh.receiveShadow = b !== 'glass';
    mesh.userData.noShadow = true;
    if (b === 'glass') mesh.renderOrder = 2;
    group.add(mesh);
  }

  const open = new Float32Array(DOOR_IDS.length * 2);
  const setOpen = (id: FlagshipDoorId, side: FlagshipDoorSide, t: number): void => {
    const k = slot(id, side);
    const tt = clamp01(t);
    open[k] = tt;
    const pull = M.pull * easeOut(clamp01(tt / M.pullFrac));
    const slide = slideLen[k]! * ease(clamp01((tt - M.pullFrac) / (1 - M.pullFrac)));
    const v = state.value[k]!;
    v.x = pull;
    v.y = slide;
  };
  const setShown = (id: FlagshipDoorId, shown: boolean): void => {
    for (const side of SIDES) state.value[slot(id, side)]!.z = shown ? 1 : 0;
  };
  const stateOut = (): Record<FlagshipDoorId, Record<FlagshipDoorSide, number>> =>
    Object.fromEntries(DOOR_IDS.map((id) => [id, { west: open[slot(id, 'west')]!, east: open[slot(id, 'east')]! }])) as Record<FlagshipDoorId, Record<FlagshipDoorSide, number>>;
  const applyEnv = (): void => {
    for (const b of LEAF_BUCKETS) {
      const m = leafMats[b] as THREE.MeshStandardMaterial;
      m.envMap = (mats[b] as THREE.MeshStandardMaterial).envMap;
      m.needsUpdate = true;
    }
  };
  return { group, setOpen, setShown, state: stateOut, applyEnv, sections };
}
