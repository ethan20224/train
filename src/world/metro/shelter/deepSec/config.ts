import { PLAYER } from '../../../../layout';
import { CITADEL } from '../../../../layoutMetro';
import { rectShape, type Region, type Shape } from '../../../../player/regions';
import { C, R, floor, strip } from '../citadel/nav';

/**
 * Coordinates, dimensions, and walkable regions for the Deep Way armoured squeezes, the two Deep Way Human-Verification chambers, and the three
 * disguised flush armoured bypass corridors (two in the Deep Way, one in the Garden Tunnel). Pure data — no three.js, no DOM.
 */

export type SqueezeId = 'dwSq1' | 'dwSq2';
export type ChamberId = 'vcStart' | 'vcMid' | 'bpDw1' | 'bpDw2' | 'bpGarden';
export type ChamberDoorId =
  | 'vcStartA' | 'vcStartB'
  | 'vcMidA' | 'vcMidB'
  | 'bpDw1A' | 'bpDw1B'
  | 'bpDw2A' | 'bpDw2B'
  | 'bpGardenA' | 'bpGardenB';
export type DoorSide = 'a' | 'b';

export interface SqueezeSpec {
  readonly id: SqueezeId;
  /** Axis the squeeze runs along. */
  readonly axis: 'x' | 'z';
  /** Fixed world centre coordinate on the perpendicular axis (`z` for x-running, `x` for z-running). */
  readonly across: number;
  readonly y: number;
  /** World start and end coordinates along `axis` (7.0 m length). */
  readonly s0: number;
  readonly s1: number;
  /** Clear interior half-width (m) and clear ceiling height (m). */
  readonly half: number;
  readonly height: number;
  /** Surrounding concrete tunnel profile for the end collars. */
  readonly shellHalf: number;
  readonly shellSpring: number;
  readonly shellCrown: number;
  readonly label: string;
}

export interface ChamberDoorSpec {
  readonly id: ChamberDoorId;
  readonly chamber: ChamberId;
  readonly side: DoorSide;
  /** Normal/travel axis through the doorway (matches greatLock/plan.ts LockDoor.axis). */
  readonly axis: 'x' | 'z';
  /** World centre coordinate on the perpendicular axis. */
  readonly at: number;
  /** Clear doorway width and height (m). */
  readonly w: number;
  readonly h: number;
  /** Wall thickness range along `axis` (p0 < p1). */
  readonly p0: number;
  readonly p1: number;
  /** Direction along `axis` from doorway into the chamber interior (+1 or -1). */
  readonly insideSign: 1 | -1;
  /** Direction along the perpendicular axis that the sliding door leaf retracts. */
  readonly slideSign: 1 | -1;
  /** Disguised tunnel-face cladding, when the chamber is a bypass corridor. */
  readonly facade: 'steel' | 'concrete' | 'tile';
  /** Normalized Garden Tunnel colour blend (0 = sage, 1 = warm white), used when `facade === 'tile'`. */
  readonly tileT?: number;
}

export interface ScannerSpec {
  /** World x, floor-relative mounting wall coordinate, world z of the cabinet back on the wall. */
  readonly x: number;
  readonly z: number;
  /** Unit normal pointing from the wall into the chamber/corridor. */
  readonly nx: 1 | -1 | 0;
  readonly nz: 1 | -1 | 0;
  /** How far the cabinet body stands proud into the room (m). */
  readonly depth: number;
  /** Eye-lens height above the chamber floor (m). */
  readonly eyeH: number;
}

export interface ChamberBox {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

export interface ChamberSpec {
  readonly id: ChamberId;
  readonly kind: 'chamber' | 'bypass';
  readonly label: string;
  readonly subLabel: string;
  readonly y: number;
  readonly h: number;
  readonly box: ChamberBox;
  readonly scanner: ScannerSpec;
  readonly doors: Readonly<{ a: ChamberDoorSpec; b: ChamberDoorSpec }>;
  /** Axis the corridor/chamber shell runs along. */
  readonly axis: 'x' | 'z';
  /** Where the opposite/back wall sits relative to tunnel (for bypass handrail gaps and framing). */
  readonly wallSide?: 1 | -1;
}

const ease = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

export const DW_SQUEEZES: Readonly<Record<SqueezeId, SqueezeSpec>> = {
  dwSq1: {
    id: 'dwSq1',
    axis: 'x',
    across: 141.0,
    y: -37.7,
    s0: 3.5,
    s1: 10.5,
    half: 0.34,
    height: 1.62,
    shellHalf: 1.3,
    shellSpring: 1.45,
    shellCrown: 2.55,
    label: 'DEEP WAY SQUEEZE I',
  },
  dwSq2: {
    id: 'dwSq2',
    axis: 'z',
    across: 66.4,
    y: -65.2,
    s0: 61.0,
    s1: 68.0,
    half: 0.34,
    height: 1.62,
    shellHalf: 1.3,
    shellSpring: 1.45,
    shellCrown: 2.55,
    label: 'DEEP WAY SQUEEZE II',
  },
};

export const DW_SQUEEZE_IDS: readonly SqueezeId[] = ['dwSq1', 'dwSq2'];

/** 0 in the open tunnel .. 1 inside the armoured narrow section, easing smoothly over `before` metres. */
export const dwSqueeze01 = (spec: SqueezeSpec, s: number, before = 0.7): number =>
  ease((s - spec.s0 + before) / before) * ease((spec.s1 + before - s) / before);

export const dwSq1_01 = (x: number, before = 0.7): number => dwSqueeze01(DW_SQUEEZES.dwSq1, x, before);
export const dwSq2_01 = (z: number, before = 0.7): number => dwSqueeze01(DW_SQUEEZES.dwSq2, z, before);

const GARDEN_Y = CITADEL.tunnel.y;

export const CHAMBERS: Readonly<Record<ChamberId, ChamberSpec>> = {
  vcStart: {
    id: 'vcStart',
    kind: 'chamber',
    label: 'Human Check',
    subLabel: 'DEEP WAY · ENTRY',
    y: -37.7,
    h: 2.5,
    axis: 'z',
    box: { x0: -5.45, x1: -3.15, z0: 136.35, z1: 138.95 },
    scanner: { x: -3.15, z: 137.65, nx: -1, nz: 0, depth: 0.18, eyeH: 1.5 },
    doors: {
      a: { id: 'vcStartA', chamber: 'vcStart', side: 'a', axis: 'z', at: -4.3, w: 1.5, h: 2.25, p0: 136.05, p1: 136.35, insideSign: 1, slideSign: -1, facade: 'steel' },
      b: { id: 'vcStartB', chamber: 'vcStart', side: 'b', axis: 'z', at: -4.3, w: 1.5, h: 2.25, p0: 138.95, p1: 139.25, insideSign: -1, slideSign: -1, facade: 'steel' },
    },
  },
  vcMid: {
    id: 'vcMid',
    kind: 'chamber',
    label: 'Human Check',
    subLabel: 'DEEP WAY · HALF WAY',
    y: -65.2,
    h: 2.5,
    axis: 'z',
    box: { x0: 65.25, x1: 67.55, z0: 90.85, z1: 93.45 },
    scanner: { x: 65.25, z: 92.15, nx: 1, nz: 0, depth: 0.18, eyeH: 1.5 },
    doors: {
      a: { id: 'vcMidA', chamber: 'vcMid', side: 'a', axis: 'z', at: 66.4, w: 1.5, h: 2.25, p0: 93.45, p1: 93.75, insideSign: -1, slideSign: 1, facade: 'steel' },
      b: { id: 'vcMidB', chamber: 'vcMid', side: 'b', axis: 'z', at: 66.4, w: 1.5, h: 2.25, p0: 90.55, p1: 90.85, insideSign: 1, slideSign: 1, facade: 'steel' },
    },
  },
  bpDw1: {
    id: 'bpDw1',
    kind: 'bypass',
    label: 'Level Bypass',
    subLabel: 'STROLLERS · CHAIRS · STRETCHERS',
    y: -37.7,
    h: 2.35,
    axis: 'x',
    wallSide: 1,
    box: { x0: 0.8, x1: 13.2, z0: 142.9, z1: 144.8 },
    scanner: { x: 7.0, z: 144.8, nx: 0, nz: -1, depth: 0.08, eyeH: 1.48 },
    doors: {
      a: { id: 'bpDw1A', chamber: 'bpDw1', side: 'a', axis: 'z', at: 1.65, w: 1.5, h: 2.25, p0: 142.3, p1: 142.9, insideSign: 1, slideSign: 1, facade: 'concrete' },
      b: { id: 'bpDw1B', chamber: 'bpDw1', side: 'b', axis: 'z', at: 12.35, w: 1.5, h: 2.25, p0: 142.3, p1: 142.9, insideSign: 1, slideSign: -1, facade: 'concrete' },
    },
  },
  bpDw2: {
    id: 'bpDw2',
    kind: 'bypass',
    label: 'Level Bypass',
    subLabel: 'STROLLERS · CHAIRS · STRETCHERS',
    y: -65.2,
    h: 2.35,
    axis: 'z',
    wallSide: 1,
    box: { x0: 68.3, x1: 70.2, z0: 58.6, z1: 70.4 },
    scanner: { x: 70.2, z: 64.5, nx: -1, nz: 0, depth: 0.08, eyeH: 1.48 },
    doors: {
      a: { id: 'bpDw2A', chamber: 'bpDw2', side: 'a', axis: 'x', at: 69.5, w: 1.5, h: 2.25, p0: 67.7, p1: 68.3, insideSign: 1, slideSign: -1, facade: 'concrete' },
      b: { id: 'bpDw2B', chamber: 'bpDw2', side: 'b', axis: 'x', at: 59.45, w: 1.5, h: 2.25, p0: 67.7, p1: 68.3, insideSign: 1, slideSign: 1, facade: 'concrete' },
    },
  },
  bpGarden: {
    id: 'bpGarden',
    kind: 'bypass',
    label: 'Level Bypass',
    subLabel: 'STROLLERS · CHAIRS · STRETCHERS',
    y: GARDEN_Y,
    h: 2.3,
    axis: 'x',
    wallSide: -1,
    box: { x0: 52.7, x1: 63.5, z0: 44.6, z1: 46.4 },
    scanner: { x: 58.3, z: 44.6, nx: 0, nz: 1, depth: 0.08, eyeH: 1.46 },
    doors: {
      a: { id: 'bpGardenA', chamber: 'bpGarden', side: 'a', axis: 'z', at: 53.55, w: 1.4, h: 2.2, p0: 46.4, p1: 47.0, insideSign: -1, slideSign: 1, facade: 'tile', tileT: 0.72 },
      b: { id: 'bpGardenB', chamber: 'bpGarden', side: 'b', axis: 'z', at: 62.7, w: 1.3, h: 2.2, p0: 46.4, p1: 47.0, insideSign: -1, slideSign: -1, facade: 'tile', tileT: 0.97 },
    },
  },
};

export const CHAMBER_IDS: readonly ChamberId[] = ['vcStart', 'vcMid', 'bpDw1', 'bpDw2', 'bpGarden'];
export const DEEP_WAY_CHAMBER_IDS: readonly ChamberId[] = ['vcStart', 'vcMid', 'bpDw1', 'bpDw2'];
export const CHAMBER_DOOR_IDS: readonly ChamberDoorId[] = CHAMBER_IDS.flatMap((id) => [CHAMBERS[id].doors.a.id, CHAMBERS[id].doors.b.id]);

export const CHAMBER_DOORS: Readonly<Record<ChamberDoorId, ChamberDoorSpec>> = Object.fromEntries(
  CHAMBER_IDS.flatMap((id) => [
    [CHAMBERS[id].doors.a.id, CHAMBERS[id].doors.a],
    [CHAMBERS[id].doors.b.id, CHAMBERS[id].doors.b],
  ]),
) as unknown as Readonly<Record<ChamberDoorId, ChamberDoorSpec>>;

export const oppositeDoor = (d: ChamberDoorSpec): ChamberDoorSpec =>
  d.side === 'a' ? CHAMBERS[d.chamber].doors.b : CHAMBERS[d.chamber].doors.a;

/** World position and outward normal of a door's signal light assembly. */
export function chamberSignalAt(d: ChamberDoorSpec, face: 'in' | 'out'): { x: number; y: number; z: number; nx: number; nz: number } {
  const ch = CHAMBERS[d.chamber];
  const nSign = face === 'in' ? d.insideSign : -d.insideSign;
  const plane = nSign > 0 ? d.p1 : d.p0;
  // Offset along doorway side opposite the retract pocket so the bezel clears the frame cleanly.
  const lateral = ch.kind === 'bypass' && face === 'out'
    ? -d.slideSign * (d.w / 2 + 0.12)
    : -d.slideSign * (d.w / 2 + 0.22);
  const y = ch.y + (ch.kind === 'bypass' && face === 'out' ? 1.38 : 1.56);
  return d.axis === 'x'
    ? { x: plane, y, z: d.at + lateral, nx: nSign, nz: 0 }
    : { x: d.at + lateral, y, z: plane, nx: 0, nz: nSign };
}

/** World position and outward normal of the Human Check cabinet eye-lens centre. */
export function scannerEyeAt(ch: ChamberSpec): { x: number; y: number; z: number; nx: number; nz: number; ry: number } {
  const s = ch.scanner;
  return {
    x: s.x + s.nx * s.depth,
    y: ch.y + s.eyeH,
    z: s.z + s.nz * s.depth,
    nx: s.nx,
    nz: s.nz,
    ry: Math.atan2(s.nx, s.nz),
  };
}

/** Clear walkable footprint hole carved out for the Human Check cabinet inside each chamber/corridor. */
function scannerHole(ch: ChamberSpec): Shape {
  const s = ch.scanner, hw = ch.kind === 'bypass' ? 0.56 : 0.62, pad = s.depth + R;
  if (s.nx !== 0) {
    const x0 = s.nx > 0 ? s.x : s.x - pad;
    const x1 = s.nx > 0 ? s.x + pad : s.x;
    return rectShape(x0, x1, s.z - hw, s.z + hw);
  }
  const z0 = s.nz > 0 ? s.z : s.z - pad;
  const z1 = s.nz > 0 ? s.z + pad : s.z;
  return rectShape(s.x - hw, s.x + hw, z0, z1);
}

/** Walkable rectangle test for a chamber interior (does not require wall clearance — covers the full enclosed box). */
export function inChamberBox(ch: ChamberSpec, p: { x: number; y: number; z: number }): boolean {
  const { x0, x1, z0, z1 } = ch.box;
  return Math.abs(p.y - ch.y) < 1.25 && p.x > x0 - 0.02 && p.x < x1 + 0.02 && p.z > z0 - 0.02 && p.z < z1 + 0.02;
}

/** Doorway lateral clearance matches citadel/nav.ts J = 0.30, with 0.55 m longitudinal overlap into both sides. */
const DOOR_J = 0.3;
const DOOR_OVERLAP = C + 0.15;

export function chamberDoorRegion(d: ChamberDoorSpec, isPassable: () => boolean): Region {
  const ch = CHAMBERS[d.chamber];
  const halfW = d.w / 2 - DOOR_J;
  const lo = d.p0 - DOOR_OVERLAP;
  const hi = d.p1 + DOOR_OVERLAP;
  return d.axis === 'x'
    ? strip(lo, hi, d.at - halfW, d.at + halfW, ch.y, { when: isPassable, strict: true })
    : strip(d.at - halfW, d.at + halfW, lo, hi, ch.y, { when: isPassable, strict: true });
}

export function chamberFloorRegion(ch: ChamberSpec): Region {
  return floor(ch.box.x0, ch.box.x1, ch.box.z0, ch.box.z1, ch.y, [scannerHole(ch)]);
}

/** Walkable centerline strip for an armoured squeeze (half = 0.10 m matches Garden Tunnel, 0.5 m overlap into open ends). */
export function squeezeRegion(spec: SqueezeSpec): Region {
  const pad = 0.5, h = 0.1;
  return spec.axis === 'x'
    ? strip(spec.s0 - pad, spec.s1 + pad, spec.across - h, spec.across + h, spec.y)
    : strip(spec.across - h, spec.across + h, spec.s0 - pad, spec.s1 + pad, spec.y);
}

/** Pure walkable region builders taking a passability predicate so config.ts stays acyclic from state.ts. */
export function deepSecRegionsFor(passable: (id: ChamberDoorId) => boolean): Region[] {
  const out: Region[] = DW_SQUEEZE_IDS.map((id) => squeezeRegion(DW_SQUEEZES[id]));
  for (const id of DEEP_WAY_CHAMBER_IDS) {
    const ch = CHAMBERS[id];
    out.push(chamberFloorRegion(ch));
    out.push(chamberDoorRegion(ch.doors.a, () => passable(ch.doors.a.id)));
    out.push(chamberDoorRegion(ch.doors.b, () => passable(ch.doors.b.id)));
  }
  return out;
}

export function gardenBypassRegionsFor(passable: (id: ChamberDoorId) => boolean): Region[] {
  const ch = CHAMBERS.bpGarden;
  return [
    chamberFloorRegion(ch),
    chamberDoorRegion(ch.doors.a, () => passable(ch.doors.a.id)),
    chamberDoorRegion(ch.doors.b, () => passable(ch.doors.b.id)),
  ];
}

/** Exported player metrics sanity reference (unused at runtime, ensures consistency). */
export const DEEPSEC_CLEAR = { C, R, radius: PLAYER.radius, wallClearance: PLAYER.wallClearance } as const;
