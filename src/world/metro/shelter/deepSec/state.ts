import { addPosture, type Posture } from '../../../../player/posture';
import type { Region } from '../../../../player/regions';
import {
  CHAMBERS,
  CHAMBER_DOORS,
  CHAMBER_DOOR_IDS,
  CHAMBER_IDS,
  DW_SQUEEZES,
  deepSecRegionsFor,
  dwSqueeze01,
  gardenBypassRegionsFor,
  inChamberBox,
  oppositeDoor,
  scannerEyeAt,
  type ChamberDoorId,
  type ChamberDoorSpec,
  type ChamberId,
  type DoorSide,
} from './config';

/**
 * Runtime state machine for the five two-way interlocked Human-Verification chambers and two Deep Way armoured squeezes.
 * Pure TypeScript — no three.js, no DOM.
 *
 * Guarantees:
 * - Interlock: a door may leave `'shut'` only while the opposite door of its chamber is `'shut'`.
 * - Two-way: works cleanly A->B and B->A. Pressing E on the inside Human Check eye-lens closes the entry door if open,
 *   runs a calm 3.0 s scan once both doors are shut, plays the chime, and opens the opposite door automatically.
 * - Go back: when not mid-scan, the player can always press E on the door they entered through (once the opposite door is shut).
 * - Anti-pinch: standing inside a doorway holds an open door open and reverses a closing door back to opening.
 */

interface V3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Compatible extension of `Posture` so this module compiles both before and after `lineX` lands in `src/player/posture.ts`. */
export interface DeepPosture extends Posture {
  readonly lineX?: number;
}

export const DEEPSEC_TIMING = {
  equalise: 0.7,
  /** Door slide duration (s). */
  doorSec: 1.45,
  /** Disguised vault doors push in then slide slightly slower for weight. */
  bypassDoorSec: 1.8,
  /** Auto-close hold time (s) when nobody is inside the doorway. */
  stay: 6.0,
  /** Distance (m) past the wall half-thickness on the exit side that triggers eager closing. */
  clear: 1.1,
  /** Calm Human Check scan duration (s). */
  scan: 3.0,
  reachDoor: 2.8,
  reachScan: 2.5,
  /** Door counts as walkable from here. */
  passable: 0.88,
} as const;

export type Lamp = 'red' | 'amber' | 'green';
export type DoorPhase = 'shut' | 'equalising' | 'opening' | 'open' | 'closing';
export type DeepAct = ChamberDoorId | `${ChamberId}.scan`;

const approach = (v: number, to: number, d: number): number => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));

export class ChamberDoor {
  phase: DoorPhase = 'shut';
  /** 0 shut .. 1 open. */
  open01 = 0;
  /** Pressure equalisation 0 apart .. 1 equalised. */
  even01 = 0;
  private t = 0;

  constructor(readonly id: ChamberDoorId) {}

  get spec(): ChamberDoorSpec {
    return CHAMBER_DOORS[this.id];
  }

  get sec(): number {
    return CHAMBERS[this.spec.chamber].kind === 'bypass' ? DEEPSEC_TIMING.bypassDoorSec : DEEPSEC_TIMING.doorSec;
  }

  get shut(): boolean {
    return this.phase === 'shut';
  }

  get passable(): boolean {
    return this.open01 >= DEEPSEC_TIMING.passable;
  }

  get lamp(): Lamp {
    return this.phase === 'shut' ? 'red' : this.phase === 'open' ? 'green' : 'amber';
  }

  /** Signed distance through the wall (`+` = toward high x/z) and across the opening (`u`). */
  local(p: V3): readonly [number, number] {
    const { axis, at, p0, p1 } = this.spec;
    const mid = (p0 + p1) / 2;
    return axis === 'x' ? [p.x - mid, p.z - at] : [p.z - mid, p.x - at];
  }

  /** True if `p` is inside the chamber relative to this doorway wall plane. */
  isInsideSide(p: V3): boolean {
    return this.local(p)[0] * this.spec.insideSign > 0;
  }

  /** Anti-pinch: somebody is standing in the doorway or close enough that the leaf would catch them. */
  caught(p: V3): boolean {
    const ch = CHAMBERS[this.spec.chamber];
    const [n, u] = this.local(p);
    const { w, p0, p1 } = this.spec;
    return Math.abs(p.y - ch.y) < 1.2 && Math.abs(n) < (p1 - p0) / 2 + 0.42 && Math.abs(u) < w / 2 + 0.28;
  }

  start(): void {
    if (this.phase === 'closing') this.phase = 'opening';
    else if (this.phase === 'shut') {
      this.phase = 'equalising';
      this.t = 0;
    }
  }

  letGo(): void {
    if (this.phase === 'open') this.t = DEEPSEC_TIMING.stay;
  }

  update(dt: number, p: V3, eager: boolean): void {
    const here = this.caught(p);
    if (this.phase === 'equalising') {
      this.even01 = approach(this.even01, 1, dt / DEEPSEC_TIMING.equalise);
      if (this.even01 >= 1) this.phase = 'opening';
    } else if (this.phase === 'opening') {
      this.open01 = approach(this.open01, 1, dt / this.sec);
      if (this.open01 >= 1) {
        this.phase = 'open';
        this.t = 0;
      }
    } else if (this.phase === 'open') {
      this.t += dt;
      if (here) this.t = Math.min(this.t, DEEPSEC_TIMING.stay - 1);
      else if (eager || this.t >= DEEPSEC_TIMING.stay) this.phase = 'closing';
    } else if (this.phase === 'closing') {
      if (here) this.phase = 'opening';
      else {
        this.open01 = approach(this.open01, 0, dt / this.sec);
        if (this.open01 <= 0) {
          this.phase = 'shut';
          this.even01 = 0;
        }
      }
    }
    if (this.phase === 'shut') this.even01 = approach(this.even01, 0, dt / DEEPSEC_TIMING.equalise);
  }

  set(open: boolean): void {
    this.phase = open ? 'open' : 'shut';
    this.open01 = this.even01 = open ? 1 : 0;
    this.t = 0;
  }
}

export interface ChamberState {
  entrySide: DoorSide | null;
  inside: boolean;
  scanAsked: boolean;
  scanOn: boolean;
  scan01: number;
  scanDone: boolean;
  /** Which door the exit chime should open once safe. */
  exitPending: boolean;
}

const makeChamberState = (): ChamberState => ({
  entrySide: null,
  inside: false,
  scanAsked: false,
  scanOn: false,
  scan01: 0,
  scanDone: false,
  exitPending: false,
});

function parseAct(id: string): { kind: 'door'; doorId: ChamberDoorId } | { kind: 'scan'; chamberId: ChamberId } | null {
  if (id.endsWith('.scan')) {
    const ch = id.slice(0, -5) as ChamberId;
    return ch in CHAMBERS ? { kind: 'scan', chamberId: ch } : null;
  }
  return id in CHAMBER_DOORS ? { kind: 'door', doorId: id as ChamberDoorId } : null;
}

export class DeepSecurity {
  readonly doors: Readonly<Record<ChamberDoorId, ChamberDoor>> = Object.fromEntries(
    CHAMBER_DOOR_IDS.map((id) => [id, new ChamberDoor(id)]),
  ) as Record<ChamberDoorId, ChamberDoor>;

  readonly chambers: Readonly<Record<ChamberId, ChamberState>> = Object.fromEntries(
    CHAMBER_IDS.map((id) => [id, makeChamberState()]),
  ) as Record<ChamberId, ChamberState>;

  /** Running totals for audio cues: an increase means one more cue triggered. */
  readonly heard = { hiss: 0, roll: 0, clunk: 0, chime: 0, click: 0 };

  /** Held mode freezes motion for deterministic stills. */
  held = false;

  private readonly from: Record<ChamberDoorId, -1 | 0 | 1> = Object.fromEntries(
    CHAMBER_DOOR_IDS.map((id) => [id, 0]),
  ) as Record<ChamberDoorId, -1 | 0 | 1>;

  private lastFeet: V3 = { x: 0, y: 0, z: 0 };

  /** True iff the opposite door of the same chamber is fully shut. */
  free(id: ChamberDoorId): boolean {
    const opp = oppositeDoor(CHAMBER_DOORS[id]);
    return this.doors[opp.id].shut;
  }

  /** True iff both doors of a chamber are fully shut. */
  sealed(id: ChamberId): boolean {
    const ch = CHAMBERS[id];
    return this.doors[ch.doors.a.id].shut && this.doors[ch.doors.b.id].shut;
  }

  /** The side the player should exit through after passing the scan (defaults to `'b'` if spawned inside). */
  exitSideOf(id: ChamberId): DoorSide {
    return this.chambers[id].entrySide === 'b' ? 'a' : 'b';
  }

  /** The side the player can always return through ("Go back"). Defaults to `'a'` if spawned inside. */
  backSideOf(id: ChamberId): DoorSide {
    return this.chambers[id].entrySide ?? 'a';
  }

  /** Which chamber interior `p` is standing in, or null. */
  chamberAt(p: V3): ChamberId | null {
    for (const id of CHAMBER_IDS) {
      if (inChamberBox(CHAMBERS[id], p)) return id;
    }
    return null;
  }

  /** What pressing E would target for somebody standing at `feet` looking along `fwd`. */
  aim(feet: V3, eye: V3, fwd: V3): DeepAct | null {
    const dotTo = (x: number, y: number, z: number): number => {
      const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      return (fwd.x * dx + fwd.y * dy + fwd.z * dz) / len;
    };

    let bestAct: DeepAct | null = null;
    let bestScore = 0;

    for (const id of CHAMBER_IDS) {
      const ch = CHAMBERS[id];
      if (Math.abs(feet.y - ch.y) > 0.9) continue;
      const st = this.chambers[id];
      const inside = inChamberBox(ch, feet);

      // Inside Human Check cabinet scanner target (available until scan runs/completes).
      if (inside && !st.scanOn && !st.scanDone) {
        const s = scannerEyeAt(ch);
        const dist = Math.hypot(feet.x - s.x, feet.z - s.z);
        const q = dotTo(s.x, s.y, s.z);
        if (dist < DEEPSEC_TIMING.reachScan && q > 0.72 && q + 0.1 > bestScore) {
          bestScore = q + 0.1;
          bestAct = `${id}.scan`;
        }
      }

      // Doors: skip doors already equalising, opening, or open (matching greatLock/state.ts).
      for (const side of ['a', 'b'] as const) {
        const ds = ch.doors[side];
        const door = this.doors[ds.id];
        if (door.phase === 'equalising' || door.phase === 'opening' || door.phase === 'open') continue;
        const mid = (ds.p0 + ds.p1) / 2;
        const tx = ds.axis === 'x' ? mid : Math.min(ds.at + ds.w * 0.3, Math.max(ds.at - ds.w * 0.3, feet.x));
        const tz = ds.axis === 'x' ? Math.min(ds.at + ds.w * 0.3, Math.max(ds.at - ds.w * 0.3, feet.z)) : mid;
        const dist = Math.hypot(feet.x - tx, feet.z - tz);
        const q = dotTo(tx, ch.y + 1.35, tz);
        if (dist < DEEPSEC_TIMING.reachDoor && q > 0.78 && q > bestScore) {
          bestScore = q;
          bestAct = ds.id;
        }
      }
    }

    return bestAct;
  }

  /** Prompt text and whether E currently performs an action. */
  prompt(id: string): { text: string; can: boolean } {
    const parsed = parseAct(id);
    if (!parsed) return { text: '', can: false };

    if (parsed.kind === 'scan') {
      const st = this.chambers[parsed.chamberId];
      if (st.scanDone) return { text: 'Checked: human', can: false };
      if (st.scanOn) return { text: 'Checking...', can: false };
      if (st.scanAsked) return { text: 'Waiting for the door', can: false };
      return { text: 'Look into the lens', can: true };
    }

    const ds = CHAMBER_DOORS[parsed.doorId];
    const ch = CHAMBERS[ds.chamber];
    const st = this.chambers[ch.id];
    const door = this.doors[ds.id];
    const opp = this.doors[oppositeDoor(ds).id];

    if (st.scanOn) return { text: 'Hold still: checking', can: false };
    if (door.phase === 'open' || door.phase === 'opening' || door.phase === 'equalising') {
      return { text: 'Opening', can: false };
    }
    if (!opp.shut) return { text: 'One door at a time', can: false };

    const fromInside = inChamberBox(ch, this.lastFeet) || (st.inside && door.isInsideSide(this.lastFeet));
    if (fromInside) {
      if (ds.side === this.backSideOf(ch.id)) return { text: 'Go back', can: true };
      if (!st.scanDone) return { text: 'Human Check first', can: false };
      return { text: 'Open the door', can: true };
    }

    return {
      text: ch.kind === 'bypass' ? 'Open bypass door' : 'Open the door',
      can: true,
    };
  }

  /** Trigger E on a door or scanner cabinet. */
  press(id: string, feet: V3): boolean {
    if (this.held) return false;
    this.lastFeet = feet;
    const parsed = parseAct(id);
    if (!parsed) return false;

    const p = this.prompt(id);
    if (!p.can) return false;

    if (parsed.kind === 'scan') {
      const ch = CHAMBERS[parsed.chamberId];
      const st = this.chambers[ch.id];
      if (!inChamberBox(ch, feet)) return false;
      if (st.scanOn || st.scanDone) return false;
      this.heard.click++;
      st.scanAsked = true;
      // Promptly seal any open door so the 3s scan starts cleanly with both doors shut.
      this.doors[ch.doors.a.id].letGo();
      this.doors[ch.doors.b.id].letGo();
      return true;
    }

    const ds = CHAMBER_DOORS[parsed.doorId];
    const ch = CHAMBERS[ds.chamber];
    const st = this.chambers[ch.id];
    const door = this.doors[ds.id];
    // Never start opening a door while the opposite door is not shut (double guard).
    if (!this.free(ds.id)) return false;

    // If the player presses E to go back before the scan starts, cancel any pending scan request.
    if (inChamberBox(ch, feet) && ds.side === this.backSideOf(ch.id) && !st.scanOn) {
      st.scanAsked = false;
      st.exitPending = false;
    }
    this.openDoor(door, feet);
    return true;
  }

  private openDoor(door: ChamberDoor, feet: V3): void {
    const wasShut = door.shut;
    const [n] = door.local(feet);
    if (wasShut) {
      this.heard.hiss++;
      this.from[door.id] = (Math.sign(n) || -door.spec.insideSign) as -1 | 0 | 1;
    }
    door.start();
  }

  update(dt: number, feet: V3): void {
    if (this.held) return;
    const t = Math.max(0, dt);
    this.lastFeet = feet;

    for (const id of CHAMBER_IDS) {
      const ch = CHAMBERS[id];
      const st = this.chambers[id];
      const dA = this.doors[ch.doors.a.id];
      const dB = this.doors[ch.doors.b.id];

      const wasInside = st.inside;
      const nowInside = inChamberBox(ch, feet);
      st.inside = nowInside;

      // Track which door the player came through on entry.
      if (nowInside && !wasInside) {
        if (!dA.shut && dB.shut) st.entrySide = 'a';
        else if (!dB.shut && dA.shut) st.entrySide = 'b';
        else st.entrySide = null; // spawned directly inside with both doors shut: exit defaults to 'b', back to 'a'
        st.scanAsked = false;
        st.exitPending = false;
        st.scanOn = false;
        st.scan01 = 0;
        st.scanDone = false;
      }

      // Reset once the player leaves the chamber completely (outside both doorways).
      if (!nowInside && !dA.caught(feet) && !dB.caught(feet)) {
        st.scanAsked = false;
        st.scanOn = false;
        st.scan01 = 0;
        st.scanDone = false;
        st.exitPending = false;
        st.entrySide = null;
      }

      // Update both doors, keeping strict interlock (a door may not enter equalising/opening if opposite isn't shut).
      for (const door of [dA, dB]) {
        const opp = door === dA ? dB : dA;
        const [n] = door.local(feet);
        const half = (door.spec.p1 - door.spec.p0) / 2;
        const through = Math.abs(n) > half + DEEPSEC_TIMING.clear && Math.sign(n) !== this.from[door.id] && this.from[door.id] !== 0;
        const eager = through || (nowInside && st.scanAsked);
        const before = door.phase;

        if (!opp.shut && (door.phase === 'equalising' || door.phase === 'opening' || door.phase === 'open')) {
          // Defensive invariant guard: should never trigger via normal transitions.
          door.set(false);
          this.from[door.id] = 0;
          continue;
        }

        door.update(t, feet, eager);

        if (door.phase !== before) {
          if (door.phase === 'opening' || door.phase === 'closing') this.heard.roll++;
          if (door.phase === 'shut') {
            this.heard.clunk++;
            this.from[door.id] = 0;
          }
          if (door.phase === 'opening' && before === 'equalising') {
            this.heard.chime++;
          }
        }
      }

      // Start the 3.0 s Human Check scan once both doors are shut and player is inside.
      if (st.scanAsked && !st.scanOn && !st.scanDone) {
        if (!nowInside) {
          st.scanAsked = false;
        } else if (dA.shut && dB.shut) {
          st.scanAsked = false;
          st.scanOn = true;
          st.scan01 = 0;
          this.heard.clunk++;
        }
      }

      if (st.scanOn) {
        st.scan01 = Math.min(1, st.scan01 + t / DEEPSEC_TIMING.scan);
        if (st.scan01 >= 1) {
          st.scanOn = false;
          st.scanDone = true;
          st.exitPending = true;
          this.heard.chime++;
        }
      }

      if (st.exitPending && dA.shut && dB.shut) {
        st.exitPending = false;
        const exitSide = this.exitSideOf(id);
        const exitDoor = exitSide === 'a' ? dA : dB;
        if (nowInside) this.openDoor(exitDoor, feet);
      }
    }
  }

  /** Deterministic setup for fixed-camera stills and unit tests. Freezes the state machine (`held = true`). */
  stage_(o: {
    open?: readonly ChamberDoorId[];
    scan?: Partial<Record<ChamberId, number>>;
    done?: readonly ChamberId[];
    entry?: Partial<Record<ChamberId, DoorSide | null>>;
  }): void {
    this.reset();
    for (const id of o.open ?? []) {
      const ds = CHAMBER_DOORS[id];
      const opp = oppositeDoor(ds);
      if (!this.doors[opp.id].shut) continue; // preserve interlock even in staged stills
      this.doors[id].set(true);
    }
    for (const id of o.done ?? []) {
      const st = this.chambers[id];
      st.scanDone = true;
      st.scan01 = 1;
      st.inside = true;
    }
    for (const [id, v] of Object.entries(o.scan ?? {})) {
      const st = this.chambers[id as ChamberId];
      st.scanOn = true;
      st.scan01 = Math.min(1, Math.max(0, v ?? 0));
      st.inside = true;
    }
    for (const [id, side] of Object.entries(o.entry ?? {})) {
      this.chambers[id as ChamberId].entrySide = side ?? null;
    }
    this.held = true;
  }

  reset(): void {
    for (const id of CHAMBER_DOOR_IDS) {
      this.doors[id].set(false);
      this.from[id] = 0;
    }
    for (const id of CHAMBER_IDS) {
      Object.assign(this.chambers[id], makeChamberState());
    }
    this.held = false;
    this.lastFeet = { x: 0, y: 0, z: 0 };
  }
}

export const deepSec = new DeepSecurity();

/** Walkable regions for Deep Way squeezes + vcStart, vcMid, bpDw1, bpDw2. */
export const deepSecRegions = (): Region[] => deepSecRegionsFor((id) => deepSec.doors[id].passable);

/** Walkable regions for the Garden Tunnel disguised flush bypass (bpGarden). */
export const gardenBypassRegions = (): Region[] => gardenBypassRegionsFor((id) => deepSec.doors[id].passable);

/** Posture rule for the two Deep Way 7 m armoured squeezes: slow, stooped, shoulder-first, gently centred. */
export function deepSqueezePosture(p: V3): DeepPosture | null {
  const s1 = DW_SQUEEZES.dwSq1;
  if (Math.abs(p.y - s1.y) < 1.2 && Math.abs(p.z - s1.across) < 1.4) {
    const k = dwSqueeze01(s1, p.x, 0.9);
    if (k > 0) {
      return {
        pace: 1 - 0.5 * k,
        head: s1.y + 1.7 - (1.7 - (s1.height - 0.14)) * Math.min(1, 1.6 * k),
        roll: 0.115 * k,
        line: s1.across,
      };
    }
  }
  const s2 = DW_SQUEEZES.dwSq2;
  if (Math.abs(p.y - s2.y) < 1.2 && Math.abs(p.x - s2.across) < 1.4) {
    const k = dwSqueeze01(s2, p.z, 0.9);
    if (k > 0) {
      return {
        pace: 1 - 0.5 * k,
        head: s2.y + 1.7 - (1.7 - (s2.height - 0.14)) * Math.min(1, 1.6 * k),
        roll: 0.115 * k,
        lineX: s2.across,
      };
    }
  }
  return null;
}

addPosture(deepSqueezePosture);
