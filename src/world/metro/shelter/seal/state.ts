import { ESCALATOR_BANDS, OCULUS, SEAL, SHELTER } from '../../../../layoutMetro';
import type { DrillState, SealClear } from '../../../../metro/drill';
import type { Region } from '../../../../player/regions';
import { F4_CUT, STAIR, WICKETS, f4CutZ, footStep, tunnelBand, wicketRegion, type WicketId, type WicketPose } from './plan';

/**
 * The seal's runtime state (pure: no three.js, no DOM): the three hand-worked doors, what the closures wait for, and the ways they open and shut.
 * The closures themselves run on the drill's clock (src/metro/drill.ts); the hand-worked doors follow the player in real time.
 */
interface V3 { x: number; y: number; z: number }

export const WICKET_TIMING = {
  /** Seconds of turning the wheel, and of swinging the door. */
  wheel: 1.15, swing: 1.25,
  /** The door counts as passable from this share of its swing. */
  passable: 0.82,
  /** It shuts once whoever opened it is this far beyond it, or after `patience` seconds with nobody in the way. */
  past: 1.15, patience: 7,
  /** Reach of the E key. */
  reach: 2.0,
} as const;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** A small pressure door in a larger one: turn the wheel, the bolts draw, it swings, it shuts itself behind you and bolts again. */
export class Wicket {
  /** 0 bolted .. 1 bolts drawn; 0 shut .. 1 open. */
  wheel01 = 0;
  swing01 = 0;
  /** Running counts for the sound: wheel turned, bolts drawn or shot home. */
  turns = 0;
  clunks = 0;
  private opening = false;
  private side = 0;
  private held = 0;
  /** Fixed-camera stills keep it as it is. */
  private staged = false;
  readonly region: Region;
  constructor(readonly pose: WicketPose, /** The door it is set in stands shut across the way (or is a wall). */ private readonly ready: () => boolean) {
    this.region = wicketRegion(pose, () => this.passable);
  }
  get passable(): boolean { return this.swing01 >= WICKET_TIMING.passable && this.ready(); }
  get shut(): boolean { return !this.opening && this.swing01 === 0 && this.wheel01 === 0; }
  get busy(): boolean { return this.opening; }
  /** E works it: it is shut or shutting, and the leaf round it is at rest. */
  get usable(): boolean { return this.ready() && !this.opening; }
  /** Position of a point in the door's frame: along its normal (public side positive), across it, height. */
  local(p: V3): { n: number; t: number; h: number } {
    const dx = p.x - this.pose.x, dz = p.z - this.pose.z;
    return { n: dx * this.pose.nx + dz * this.pose.nz, t: -dx * this.pose.nz + dz * this.pose.nx, h: p.y - this.pose.y };
  }
  distance(feet: V3): number { const q = this.local(feet); return Math.abs(q.h) > 0.8 ? Infinity : Math.hypot(q.n, q.t); }
  inDoorway(feet: V3): boolean { const q = this.local(feet); return Math.abs(q.h) < 1 && Math.abs(q.n) < 0.9 && Math.abs(q.t) < SEAL.wicket.w / 2 + 0.1; }
  /** The wheel, where the player looks. */
  wheel(): V3 { return { x: this.pose.x, y: this.pose.y + SEAL.wicket.sill + 1.0, z: this.pose.z }; }
  press(feet: V3): boolean {
    if (!this.usable) return false;
    this.opening = true;
    this.side = Math.sign(this.local(feet).n) || 1;
    this.held = 0;
    this.turns++;
    return true;
  }
  update(dt: number, feet: V3): void {
    if (this.staged) return;
    const T = WICKET_TIMING, was = this.wheel01;
    if (this.opening) {
      if (this.wheel01 < 1) this.wheel01 = clamp01(this.wheel01 + dt / T.wheel); else this.swing01 = clamp01(this.swing01 + dt / T.swing);
      if (this.swing01 === 1) {
        this.held += dt;
        const q = this.local(feet), here = Math.abs(q.h) < 1, through = here && q.n * this.side < -T.past;
        if (!this.inDoorway(feet) && (through || this.held > T.patience || !here)) { this.opening = false; this.turns++; }
      }
    } else if (this.swing01 > 0) {
      // nobody is ever caught in it
      if (this.inDoorway(feet)) { this.opening = true; this.held = 0; } else this.swing01 = clamp01(this.swing01 - dt / T.swing);
    } else this.wheel01 = clamp01(this.wheel01 - dt / T.wheel);
    if ((was < 1 && this.wheel01 === 1) || (was > 0 && this.wheel01 === 0)) this.clunks++;
  }
  /** Fixed-camera stills: stood open until told otherwise. */
  stage(open: boolean): void { this.staged = this.opening = open; this.wheel01 = this.swing01 = open ? 1 : 0; }
}

/** What the drill's closures look at before they move. */
export interface Movers {
  disc: { y: number; hold: 'top' | 'bottom' | null };
  lifts: { topShut: boolean; cabin(i: number): { readonly y: number } };
  funicular: { y: number; hold: 'top' | 'bottom' | null };
  escalators: { held: string | null };
}
const F4 = f4CutZ(OCULUS.cz + 5.82, -30);

export class Seal {
  readonly wickets: Readonly<Record<WicketId, Wicket>>;
  private state: DrillState | null = null;
  private clearNow: SealClear = { hall: true, sky: true, tunnel: true };
  /** Stills: every closure is free to move. */
  private forced = false;
  /** 0 shut .. 1 open: the stone in front of the foot of the escape stair. */
  stair01 = 0;
  private readonly dyn: readonly Region[];

  constructor() {
    const mk = (id: WicketId, ready: () => boolean): Wicket => new Wicket(WICKETS.find((w) => w.id === id)!, ready);
    this.wickets = { tunnel: mk('tunnel', () => (this.state?.tunnelDoor01 ?? 0) >= 1), stairTop: mk('stairTop', () => true), stairFoot: mk('stairFoot', () => true) };
    this.dyn = [
      ...Object.values(this.wickets).map((w) => w.region),
      tunnelBand(() => (this.state?.tunnelDoor01 ?? 0) === 0),
      footStep(() => this.stair01 >= 0.92),
    ];
  }
  /** F4 is a way through only while nothing of the iris has moved. */
  get skyOpen(): boolean { return (this.state?.skyIris01 ?? 0) === 0; }
  clear = (): SealClear => (this.forced ? { hall: true, sky: true, tunnel: true } : this.clearNow);
  regions(): readonly Region[] { return this.dyn; }

  /** On the tongue or the doorstep at the foot of the stair: the stone opens for whoever comes out, and never shuts on them. */
  private atFoot(p: V3): boolean {
    const Q = SHELTER.quarters, z = 2 * OCULUS.cz - Q.tongueTo;
    return Math.abs(p.y - STAIR.yFoot) < 1 && Math.abs(p.x + Q.doorX) <= Q.doorHalf + 0.12 && p.z >= z + 0.1 && p.z <= this.wickets.stairFoot.pose.z + 0.1;
  }

  /** Once per displayed frame, before the player moves. */
  update(dt: number, feet: V3, s: DrillState): void {
    this.state = s;
    for (const w of Object.values(this.wickets)) w.update(dt, feet);
    const foot = this.wickets.stairFoot, want = this.atFoot(feet) || !foot.shut ? 1 : s.hiddenDoors01, step = Math.max(0, dt) / 2.4;
    this.stair01 = this.stair01 < want ? Math.min(want, this.stair01 + step) : Math.max(want, this.stair01 - step);
  }
  /** Holds the machines out of the way while a drill runs, and notes what is clear. */
  hold(m: Movers, feet: V3, s: DrillState): void {
    const on = s.phase !== 'idle' && s.phase !== 'resuming';
    m.disc.hold = on ? 'bottom' : null;
    m.funicular.hold = on ? 'bottom' : null;
    m.lifts.topShut = on;
    m.escalators.held = s.skyIris01 > 0 ? 'F4' : null;
    const band = ESCALATOR_BANDS.inner[1]!, ax = Math.abs(feet.x - OCULUS.cx), T = SEAL.tunnel, M = SHELTER.mouth;
    const onF4 = ax > band[0] - 0.2 && ax < band[1] + 0.2 && feet.z > F4[0] - 0.3 && feet.z < F4[1] + 0.3 && feet.y > F4_CUT.yLow - 0.6 && feet.y < F4_CUT.yHigh + 0.6;
    const inBand = Math.abs(feet.y - M[1]) < 1.2 && Math.abs(feet.x - M[0]) < 1.3 && Math.abs(feet.z - T.z) < T.band + 0.35;
    this.clearNow = {
      hall: m.disc.y < -6,
      sky: m.disc.y < -40 && m.lifts.cabin(0).y < -39 && m.lifts.cabin(1).y < -39 && m.funicular.y < -42 && !onF4,
      tunnel: !inBand && this.wickets.tunnel.shut,
    };
  }
  /** Jump to the state's own targets (fixed-camera stills). */
  settle(s: DrillState): void { this.state = s; this.stair01 = s.hiddenDoors01; }
  force(on: boolean): void { this.forced = on; }
}
