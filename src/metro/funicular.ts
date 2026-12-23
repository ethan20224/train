import { PLAYER } from '../layout';
import { FUNICULAR, FUNICULAR_DRUM, FUNICULAR_TRAVEL, funicularPose, type FunicularPose } from '../layoutMetro';
import type { Region } from '../player/regions';

/**
 * Inclined funicular: a barrel cabin with a level 3.6 x 2.4 m floor between the east Threshold top station (-30) and the Crossing floor
 * east station (-70). The path follows the curved rail (layoutMetro `funicularPose`); the carriage angle is reported as `pitch`.
 * - Approach either end when the cabin is away -> cabin closes doors and comes to fetch you.
 * - Board from either long side (±z), wait 2 s occupied -> doors & station gates close -> travels along the incline.
 * - Disarms on arrival so the rider steps off and back on to return.
 * Pure logic (no three.js, no DOM) so Node tests import it directly.
 */

export type FunicularEnd = 'top' | 'bottom';
export type FunicularState = 'docked' | 'closing' | 'moving' | 'opening';

const C = PLAYER.wallClearance;
const LEVEL = 0.6;
const [TOP_X, TOP_Y] = FUNICULAR.top;
const [BOT_X, BOT_Y] = FUNICULAR.bottom;
const HALF_LEN = FUNICULAR.cabinLength / 2;
const HALF_W = FUNICULAR.cabinWidth / 2;

const smooth = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

const endX = (e: FunicularEnd): number => (e === 'top' ? TOP_X : BOT_X);
const endY = (e: FunicularEnd): number => (e === 'top' ? TOP_Y : BOT_Y);
const endS = (e: FunicularEnd): number => (e === 'top' ? 0 : FUNICULAR_TRAVEL);

export interface FunicularSnapshot {
  readonly x: number; // cabin west edge
  readonly y: number; // cabin floor elevation
  readonly z: number; // cabin centre z
  readonly progress: number; // 0 = top, 1 = bottom
  readonly docked: FunicularEnd | null;
  readonly state: FunicularState;
  readonly doorOpen01: number;
  readonly speed: number; // signed speed along incline (+ toward bottom, - toward top)
  readonly pitch: number; // carriage angle below the horizontal (radians); the cabin floor is always level
  readonly rail: number; // rail distance of the carriage centre from the top stop (metres)
}

/** Fixed-camera staging: where the cabin stands (0 = top, 1 = bottom), docked with open doors or passing at full speed. */
const STAGED: Readonly<Record<string, { readonly progress: number; readonly docked?: FunicularEnd }>> = {
  funicular: { progress: 0.66 },
  funtop: { progress: 0, docked: 'top' },
  funmid: { progress: 0.6 },
  funbottom: { progress: 1, docked: 'bottom' },
  funrail: { progress: 0.535 },
  funcabin: { progress: 0.4 },
};

interface MutableRectRegion {
  xMin: number; xMax: number; zMin: number; zMax: number;
  y: number;
  when?: () => boolean;
  carry?: { x: number; y: number; z: number };
}

export class FunicularMover {
  /** Distance travelled from the top stop (0 .. FUNICULAR_TRAVEL). */
  private s: number;
  private pose: FunicularPose;
  /** Cabin west-edge x and floor height y. */
  x: number;
  y: number;
  docked: FunicularEnd | null;
  state: FunicularState;
  private target: FunicularEnd;
  private speed = 0;
  private signedSpeed = 0;
  private doorPhase = 1;
  doorOpen01 = 1;
  private occupiedFor = 0;
  private armed = true;
  private frozen = false;
  readonly carry = { x: 0, y: 0, z: 0 };
  /** Shelter drill: the end it is called to and kept at (null = normal service). */
  hold: FunicularEnd | null = null;
  private readonly floorRegion: MutableRectRegion;
  private readonly allRegions: Region[];

  constructor(initialEnd: FunicularEnd = 'bottom') {
    this.docked = initialEnd;
    this.target = initialEnd;
    this.state = 'docked';
    this.s = endS(initialEnd);
    this.pose = funicularPose(this.s);
    this.x = endX(initialEnd);
    this.y = endY(initialEnd);
    this.doorPhase = 1;
    this.doorOpen01 = 1;

    this.floorRegion = {
      xMin: this.x + C,
      xMax: this.x + FUNICULAR.cabinLength - C,
      zMin: FUNICULAR.z - HALF_W + C,
      zMax: FUNICULAR.z + HALF_W - C,
      y: this.y,
      carry: this.carry,
    };

    // Doorway connectors on both long sides (±z) at both stops, open ONLY when docked with doors open.
    const connectors: Region[] = [];
    const doorCorridorHalf = FUNICULAR_DRUM.doorHalf - C;
    const zSouthLanding = FUNICULAR.pit.zMin - C - 0.15;
    const zSouthCabin = FUNICULAR.z - HALF_W + C + 0.35;
    const zNorthCabin = FUNICULAR.z + HALF_W - C - 0.35;
    const zNorthLanding = FUNICULAR.pit.zMax + C + 0.15;

    for (const end of ['top', 'bottom'] as const) {
      const cx = endX(end) + FUNICULAR.cabinLength / 2;
      const ey = endY(end);
      connectors.push(
        { xMin: cx - doorCorridorHalf, xMax: cx + doorCorridorHalf, zMin: zSouthLanding, zMax: zSouthCabin, y: ey, when: () => this.gateOpen(end) },
        { xMin: cx - doorCorridorHalf, xMax: cx + doorCorridorHalf, zMin: zNorthCabin, zMax: zNorthLanding, y: ey, when: () => this.gateOpen(end) },
      );
    }
    this.allRegions = [this.floorRegion as Region, ...connectors];
  }

  /** True when the station gates and cabin doors at `end` are fully open for walking through. */
  gateOpen(end: FunicularEnd): boolean {
    return this.docked === end && this.state === 'docked' && this.doorOpen01 >= 0.85;
  }

  /** Smooth 0..1 opening of station sliding gates at `end` (strictly 0 unless docked at `end`). */
  stationGateOpen01(end: FunicularEnd): number {
    return this.docked === end ? this.doorOpen01 : 0;
  }

  private onCabin(p: { x: number; y: number; z: number }): boolean {
    return (
      p.x >= this.x + C - 1e-6 &&
      p.x <= this.x + FUNICULAR.cabinLength - C + 1e-6 &&
      p.z >= FUNICULAR.z - HALF_W + C - 1e-6 &&
      p.z <= FUNICULAR.z + HALF_W - C + 1e-6 &&
      Math.abs(p.y - this.y) <= LEVEL
    );
  }

  private nearStation(end: FunicularEnd, p: { x: number; y: number; z: number }): boolean {
    const cx = endX(end) + FUNICULAR.cabinLength / 2;
    return Math.abs(p.y - endY(end)) <= 1.0 && Math.hypot(p.x - cx, p.z - FUNICULAR.z) <= FUNICULAR.callRadius;
  }

  private startClosingTo(to: FunicularEnd): void {
    this.target = to;
    this.occupiedFor = 0;
    this.state = 'closing';
  }

  snapshot(): FunicularSnapshot {
    return {
      x: this.x,
      y: this.y,
      z: FUNICULAR.z,
      progress: this.s / FUNICULAR_TRAVEL,
      docked: this.docked,
      state: this.state,
      doorOpen01: this.doorOpen01,
      speed: this.signedSpeed,
      pitch: this.pose.pitch,
      rail: this.pose.rail,
    };
  }

  /** Moves the cabin to travel distance `s`; the stops themselves are exact. */
  private place(s: number): void {
    this.s = s;
    this.pose = funicularPose(s);
    this.x = s <= 0 ? TOP_X : s >= FUNICULAR_TRAVEL ? BOT_X : this.pose.x - HALF_LEN;
    this.y = s <= 0 ? TOP_Y : s >= FUNICULAR_TRAVEL ? BOT_Y : this.pose.y - FUNICULAR.floorBelow;
  }

  update(dt: number, p: { x: number; y: number; z: number }): void {
    if (this.frozen) {
      this.carry.x = 0;
      this.carry.y = 0;
      return;
    }
    const safeDt = Math.max(0, dt);
    const prevX = this.x;
    const prevY = this.y;

    if (this.state === 'docked') {
      const cur = this.docked!;
      const other: FunicularEnd = cur === 'top' ? 'bottom' : 'top';
      const on = this.onCabin(p), held = this.hold;
      if (!on) this.armed = true;
      this.occupiedFor = on && (this.armed || held) ? this.occupiedFor + safeDt : 0;
      this.doorPhase = 1;
      this.doorOpen01 = 1;
      this.signedSpeed = 0;
      if (held) {
        if (cur !== held && (!on || this.occupiedFor >= (this.armed ? FUNICULAR.departDelay : 6))) this.startClosingTo(held);
      } else if (this.occupiedFor >= FUNICULAR.departDelay) {
        this.startClosingTo(other);
      } else if (!on && this.nearStation(other, p)) {
        this.startClosingTo(other);
      }
    } else if (this.state === 'closing') {
      this.signedSpeed = 0;
      this.doorPhase = Math.max(0, this.doorPhase - safeDt / FUNICULAR.doorSeconds);
      this.doorOpen01 = smooth(this.doorPhase);
      if (this.doorPhase <= 0) {
        this.doorOpen01 = 0;
        this.docked = null;
        this.state = 'moving';
        this.speed = 0;
      }
    } else if (this.state === 'moving') {
      const ts = endS(this.target);
      const rem = Math.abs(ts - this.s);
      const dirSign = Math.sign(ts - this.s);
      const want = Math.max(FUNICULAR.minSpeed, Math.min(FUNICULAR.vmax, Math.sqrt(2 * FUNICULAR.accel * rem)));
      this.speed = this.speed < want ? Math.min(want, this.speed + FUNICULAR.accel * safeDt) : want;
      const move = Math.min(rem, this.speed * safeDt);
      this.s += dirSign * move;
      this.signedSpeed = move > 0 ? dirSign * this.speed : 0;
      if (rem - move < 1e-4) {
        this.s = ts;
        this.speed = 0;
        this.signedSpeed = 0;
        this.docked = this.target;
        this.state = 'opening';
        this.doorPhase = 0;
        this.doorOpen01 = 0;
      }
      this.place(this.s);
      if (this.state === 'opening') {
        this.armed = !this.onCabin(p);
        this.occupiedFor = 0;
      }
    } else {
      // opening
      this.signedSpeed = 0;
      this.doorPhase = Math.min(1, this.doorPhase + safeDt / FUNICULAR.doorSeconds);
      this.doorOpen01 = smooth(this.doorPhase);
      if (this.doorPhase >= 1) {
        this.doorOpen01 = 1;
        this.state = 'docked';
      }
    }

    this.carry.x = this.x - prevX;
    this.carry.y = this.y - prevY;
    this.floorRegion.xMin = this.x + C;
    this.floorRegion.xMax = this.x + FUNICULAR.cabinLength - C;
    this.floorRegion.y = this.y;
  }

  /** Fixed-camera preset staging only (see STAGED): places the cabin and freezes it. */
  stageForPreset(preset: string | null): void {
    const st = preset === null ? undefined : STAGED[preset];
    if (!st) return;
    this.place(st.progress * FUNICULAR_TRAVEL);
    this.docked = st.docked ?? null;
    this.state = st.docked ? 'docked' : 'moving';
    this.target = 'bottom';
    this.doorPhase = this.doorOpen01 = st.docked ? 1 : 0;
    this.signedSpeed = st.docked ? 0 : FUNICULAR.vmax;
    this.floorRegion.xMin = this.x + C;
    this.floorRegion.xMax = this.x + FUNICULAR.cabinLength - C;
    this.floorRegion.y = this.y;
    this.frozen = true;
  }

  regions(): readonly Region[] {
    return this.allRegions;
  }
}

export function createFunicular(initialEnd: FunicularEnd = 'bottom'): FunicularMover {
  return new FunicularMover(initialEnd);
}

export const funicular = createFunicular('bottom');
