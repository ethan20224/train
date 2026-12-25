import { PLAYER } from '../layout';
import { DISC, DISC_GLASS, GANGWAY, OCULUS, OCULUS_CONTROLS, VESPER } from '../layoutMetro';
import { boundsOf, circleShape, type Region, type Shape } from '../player/regions';

export type DiscEnd = 'top' | 'bottom';
export type DiscState = 'idle' | 'countdown' | 'closing' | 'unlocking' | 'moving' | 'paused' | 'locking' | 'opening';
export type DiscButtonKey = 'top' | 'bottom' | 'helmTop' | 'helmBottom' | 'helmHold';
export type DiscPressResult =
  | 'countdown'
  | 'cancelled'
  | 'reopened'
  | 'called'
  | 'departed'
  | 'arriving'
  | 'queued'
  | 'already'
  | 'sealed';

const C = PLAYER.wallClearance;
const LEVEL = 0.6;
const SOUTH = Math.PI * 1.5;
const NORTH = SOUTH + Math.PI;
const BUTTON_PRESS_SECONDS = 0.25;
const endY = (e: DiscEnd): number => (e === 'top' ? DISC.topY : DISC.bottomY);
/** Gate points on the gangway rims (south of the axis): hall curb and Crossing-floor well. */
const GATE_Z: Record<DiscEnd, number> = { top: OCULUS.cz - OCULUS.curbOuterR - C, bottom: OCULUS.cz - DISC.wellR - C };
/** Where the hall gangway ends for a walker (z): the wall clearance in front of the glass doors. */
export const HALL_PIER_END_Z = OCULUS.cz - DISC_GLASS.doorFaceR - C;

/** Region-scoped holes carved out of the moving disc floor for the north crescent bench and interior Helm. */
const DISC_FLOOR_HOLES: readonly Shape[] = (() => {
  const holes: Shape[] = [];
  // North crescent observatory bench: smooth overlapping circles following the bench centerline (padded by PLAYER.radius).
  const B = OCULUS_CONTROLS.interior.bench;
  const rMid = (B.rInner + B.rOuter) / 2;
  const halfThick = (B.rOuter - B.rInner) / 2;
  const halfAngle = (B.halfAngleDeg * Math.PI) / 180;
  const inset = halfThick / rMid;
  const span = Math.max(0, halfAngle - inset);
  const segs = 7;
  for (let i = 0; i < segs; i++) {
    const t = (i / (segs - 1)) * 2 - 1;
    const a = NORTH + t * span;
    holes.push(circleShape(OCULUS.cx + rMid * Math.cos(a), OCULUS.cz + rMid * Math.sin(a), halfThick + PLAYER.radius));
  }
  // Interior Helm console at SOUTH + 27° (padded by PLAYER.radius so doorway edge x = 0.8 stays completely clear).
  const H = OCULUS_CONTROLS.interior.helm;
  const ha = SOUTH + (H.angleDeg * Math.PI) / 180;
  holes.push(circleShape(OCULUS.cx + H.r * Math.cos(ha), OCULUS.cz + H.r * Math.sin(ha), H.obstacleR + PLAYER.radius));
  return holes;
})();

/**
 * The Sinking Floor / Oculus Mega Lift (spec §2.4). Docked at the top at boot.
 * FULL MANUAL control: walking onto the docked disc never auto-departs, and walking near the opposite gate never calls it
 * (except during a shelter drill when `hold !== null`). Exterior pedestals and the interior Helm drive all motion.
 *
 * It is a glass car, and at each end its doors work together with the landing's (the hall enclosure, the well gate at the Crossing): one phase
 * per end drives both. At the hall clamps lock the car before the doors open. To leave, the doors shut, the clamps let go, and only then does
 * it move. `docked` is null from the moment it is leaving. Anyone in the doorway holds countdowns and stops departure so the doors reopen.
 */
export class DiscMover {
  y: number = DISC.topY;
  docked: DiscEnd | null = 'top';
  target: DiscEnd = 'top';
  /** Signed vertical velocity (m/s): positive moving up toward Grand Hall, negative moving down toward Crossing. */
  velocity = 0;
  private occupiedFor = 0;
  /** A rider who arrived must step off and on again during shelter drill departure timing. */
  private armed = true;
  readonly carry = { x: 0, y: 0, z: 0 };
  /** Shelter drill: the end it is called to and kept at (null = normal service). Whoever is aboard may step off first. */
  hold: DiscEnd | null = null;
  /** Active exterior boarding countdown (seconds remaining), and the floor it was started from. */
  countdown = 0;
  countdownEnd: DiscEnd | null = null;
  /** Pending opposite-floor call queued while moving away. */
  queuedCall: DiscEnd | null = null;
  private queuedDwell = 0;
  /** Observatory Hold mid-shaft pause state. */
  paused = false;
  /** Secret hold-K Exhibition / Observatory slow-ride mode (stays on until toggled off). */
  exhibition = false;
  /** The end it still stands at while the doors close or clamps unlock. */
  leaving: DiscEnd | null = null;
  private byRider = false;
  private cache: Region[] = [];
  /** Doors of car and landing at each end (0 shut, 1 open, linear in time), and the hall's clamps (0 released, 1 locked). */
  private readonly doors: Record<DiscEnd, number> = { top: 1, bottom: 0 };
  private clamps = 1;
  private readonly pressAnim: Record<DiscButtonKey, number> = {
    top: 0,
    bottom: 0,
    helmTop: 0,
    helmBottom: 0,
    helmHold: 0,
  };

  constructor() {
    this.rebuild();
  }

  get state(): DiscState {
    if (this.leaving !== null) {
      return this.doors[this.leaving] > 0 ? 'closing' : 'unlocking';
    }
    if (this.docked !== null) {
      if (this.docked === 'top' && this.clamps < 1) return 'locking';
      if (this.doors[this.docked] < 1) return 'opening';
      if (this.countdown > 0 && this.countdownEnd === this.docked) return 'countdown';
      return 'idle';
    }
    return this.paused ? 'paused' : 'moving';
  }

  gateOpen(end: DiscEnd): boolean {
    return this.docked === end && (end === 'bottom' || this.clamps >= 1);
  }

  /** Phase of the doors of car and landing at one end: 0 shut, 1 open. */
  doorPhase(end: DiscEnd): number { return this.doors[end]; }
  /** Docking clamps at the hall: 0 released, 1 locked. */
  get hallClamps(): number { return this.clamps; }
  /** The doors at that end stand open far enough to walk through. */
  wayOpen(end: DiscEnd): boolean { return this.doors[end] >= DISC_GLASS.passPhase; }

  /** True when Observatory Hold may be engaged (or resumed) mid-shaft, >= holdMinClearance m from either endpoint. */
  canHold(): boolean {
    if (this.docked !== null || this.leaving !== null || this.hold !== null) return false;
    const clear = OCULUS_CONTROLS.holdMinClearance;
    return Math.abs(this.y - DISC.topY) >= clear && Math.abs(this.y - DISC.bottomY) >= clear;
  }

  /** Damped physical button plunge progress (0..1, decaying smoothly to 0 over ~0.25 s after a press). */
  buttonPress(key: DiscButtonKey): number {
    const p = this.pressAnim[key];
    return p * p;
  }

  private triggerButton(key: DiscButtonKey): void {
    this.pressAnim[key] = 1;
  }

  /** Between the landing's floor (its nav edge: the end of the hall gangway, the rim of the Crossing's well) and the car's floor. */
  private inDoorway(end: DiscEnd, p: { x: number; y: number; z: number }): boolean {
    if (Math.abs(p.y - endY(end)) > LEVEL || Math.abs(p.x) > GANGWAY.halfWidth || p.z >= OCULUS.cz || this.onDisc(p)) return false;
    return end === 'top' ? p.z > HALL_PIER_END_Z : Math.hypot(p.x - OCULUS.cx, p.z - OCULUS.cz) < DISC.wellR + C - 1e-6;
  }

  /** Clamps and doors at the end it stands at. Returns true once it is free to leave. */
  private machinery(dt: number, end: DiscEnd): boolean {
    const door = dt / DISC_GLASS.doorSeconds, clamp = dt / DISC_GLASS.lockSeconds, d = this.doors;
    if (this.docked === end) {
      if (end === 'top' && this.clamps < 1) this.clamps = Math.min(1, this.clamps + clamp);
      else d[end] = Math.min(1, d[end] + door);
      return false;
    }
    if (d[end] > 0) d[end] = Math.max(0, d[end] - door);
    else if (end === 'top') this.clamps = Math.max(0, this.clamps - clamp);
    return d[end] === 0 && (end === 'bottom' || this.clamps === 0);
  }

  private onDisc(p: { x: number; y: number; z: number }): boolean {
    return Math.hypot(p.x - OCULUS.cx, p.z - OCULUS.cz) <= DISC.r - C + 1e-6 && Math.abs(p.y - this.y) <= LEVEL;
  }

  private depart(to: DiscEnd, byRider: boolean): void {
    this.leaving = this.docked;
    this.byRider = byRider;
    this.docked = null;
    this.target = to;
    this.occupiedFor = 0;
    this.countdown = 0;
    this.countdownEnd = null;
    this.queuedDwell = 0;
    this.paused = false;
  }

  /** Exterior call/send pedestal press at `end` ('top' or 'bottom'). */
  pressExterior(end: DiscEnd): DiscPressResult {
    if (this.hold !== null && this.hold !== end) return 'sealed';
    this.triggerButton(end);

    if (this.leaving !== null) {
      if (this.leaving === end) {
        this.docked = this.leaving;
        this.leaving = null;
        this.target = end;
        this.countdown = 0;
        this.countdownEnd = null;
        return 'reopened';
      }
      return this.target === end ? 'arriving' : 'queued';
    }

    if (this.docked === end) {
      if (this.countdown > 0 && this.countdownEnd === end) {
        this.countdown = 0;
        this.countdownEnd = null;
        return 'cancelled';
      }
      this.countdown = OCULUS_CONTROLS.countdownSeconds;
      this.countdownEnd = end;
      this.queuedDwell = 0;
      if (this.queuedCall === end) this.queuedCall = null;
      return 'countdown';
    }

    if (this.docked !== null) {
      this.queuedCall = null;
      this.depart(end, false);
      return 'called';
    }

    if (this.paused) {
      this.paused = false;
      this.target = end;
      this.queuedCall = null;
      return 'called';
    }

    if (this.target === end) return 'arriving';
    this.queuedCall = end;
    return 'queued';
  }

  /** Interior Helm destination button press ('top' or 'bottom'). */
  pressInterior(to: DiscEnd): DiscPressResult {
    if (this.hold !== null && this.hold !== to) return 'sealed';
    this.triggerButton(to === 'top' ? 'helmTop' : 'helmBottom');

    if (this.docked === to) {
      this.countdown = 0;
      this.countdownEnd = null;
      return 'already';
    }

    if (this.leaving !== null) {
      if (this.leaving === to) {
        this.docked = this.leaving;
        this.leaving = null;
        this.target = to;
        this.countdown = 0;
        this.countdownEnd = null;
        return 'reopened';
      }
      return this.target === to ? 'arriving' : 'queued';
    }

    if (this.docked !== null) {
      this.queuedCall = null;
      this.depart(to, false);
      return 'departed';
    }

    if (this.paused) {
      this.paused = false;
      this.target = to;
      this.queuedCall = null;
      return 'departed';
    }

    if (this.target === to) return 'arriving';
    this.queuedCall = to;
    return 'queued';
  }

  /** Secret K Hold & Stop / Resume from any of the three pedestals ('top' | 'bottom' | 'helm'). */
  secretHold(source: 'top' | 'bottom' | 'helm' = 'helm'): boolean {
    if (this.hold !== null) return false;
    const btnKey: DiscButtonKey = source === 'helm' ? 'helmHold' : source;

    // 1. Always allow resuming when already paused (even if deceleration stopped < 1 m from a dock).
    if (this.paused) {
      this.paused = false;
      this.triggerButton(btnKey);
      return true;
    }

    // 2. Doors closing or clamps releasing before departure: halt cleanly and reopen at the departure dock.
    if (this.leaving !== null) {
      this.docked = this.leaving;
      this.leaving = null;
      this.target = this.docked;
      this.countdown = 0;
      this.countdownEnd = null;
      this.queuedCall = null;
      this.queuedDwell = 0;
      this.triggerButton(btnKey);
      return true;
    }

    // 3. Docked with an active boarding countdown or pending queued return: cancel cleanly.
    if (this.docked !== null) {
      if (this.countdown > 0 || this.queuedCall !== null) {
        this.countdown = 0;
        this.countdownEnd = null;
        this.queuedCall = null;
        this.queuedDwell = 0;
        this.triggerButton(btnKey);
        return true;
      }
      return false;
    }

    // 4. Moving mid-shaft: engage Observatory Hold once >= holdMinClearance (1.0 m) clear of both ends.
    if (!this.canHold()) return false;
    this.paused = true;
    this.triggerButton(btnKey);
    return true;
  }

  /** Alias for secretHold('helm'). */
  toggleHold(): boolean {
    return this.secretHold('helm');
  }

  /** Secret hold-K Exhibition / Observatory slow-ride mode toggle (stays on until toggled off; blocked during shelter seal). */
  toggleExhibition(source: 'top' | 'bottom' | 'helm' = 'helm'): boolean {
    if (this.hold !== null) return false;
    this.exhibition = !this.exhibition;
    this.triggerButton(source === 'helm' ? 'helmHold' : source);
    return true;
  }

  update(dt: number, p: { x: number; y: number; z: number }): void {
    const prevY = this.y;
    const pressDecay = dt / BUTTON_PRESS_SECONDS;
    for (const k of ['top', 'bottom', 'helmTop', 'helmBottom', 'helmHold'] as const) {
      if (this.pressAnim[k] > 0) this.pressAnim[k] = Math.max(0, this.pressAnim[k] - pressDecay);
    }

    if (this.docked) {
      const other: DiscEnd = this.docked === 'top' ? 'bottom' : 'top';
      const on = this.onDisc(p), held = this.hold;
      const fullyOpen = this.doors[this.docked] >= 1 && (this.docked === 'bottom' || this.clamps >= 1);
      if (!on) this.armed = true;
      if (held) {
        this.countdown = 0;
        this.countdownEnd = null;
        this.queuedCall = null;
        this.queuedDwell = 0;
        this.occupiedFor = on ? this.occupiedFor + dt : 0;
        if (this.docked !== held && (!on || this.occupiedFor >= (this.armed ? DISC.departDelay : 6))) {
          this.depart(held, on);
        }
      } else {
        this.occupiedFor = 0;
        if (this.queuedCall === this.docked) {
          this.queuedCall = null;
          this.queuedDwell = 0;
        }
        if (this.countdown > 0 && this.countdownEnd === this.docked) {
          if (fullyOpen && !this.inDoorway(this.docked, p)) {
            this.countdown = Math.max(0, this.countdown - dt);
            if (this.countdown === 0) {
              this.countdownEnd = null;
              this.depart(other, false);
            }
          }
        } else if (this.queuedCall !== null && this.queuedCall !== this.docked) {
          if (fullyOpen && !this.inDoorway(this.docked, p)) {
            this.queuedDwell += dt;
            if (this.queuedDwell >= OCULUS_CONTROLS.queuedDwellSeconds) {
              const dest = this.queuedCall;
              this.queuedCall = null;
              this.queuedDwell = 0;
              this.depart(dest, false);
            }
          }
        }
      }
    } else if (this.leaving && (this.inDoorway(this.leaving, p) || (this.byRider && !this.onDisc(p)))) {
      if (this.inDoorway(this.leaving, p) && !this.byRider && !this.hold && this.target !== this.leaving) {
        this.queuedCall = this.target;
      }
      this.docked = this.leaving;
      this.leaving = null;
    } else if (!this.leaving) {
      if (this.hold !== null) {
        this.paused = false;
        this.target = this.hold;
        this.queuedCall = null;
      }
      if (this.paused) {
        const decel = DISC.accel * 1.5 * dt;
        if (Math.abs(this.velocity) <= decel) this.velocity = 0;
        else this.velocity -= Math.sign(this.velocity) * decel;
        this.y += this.velocity * dt;
        const pad = 0.08;
        if (this.y > DISC.topY - pad) { this.y = DISC.topY - pad; this.velocity = 0; }
        if (this.y < DISC.bottomY + pad) { this.y = DISC.bottomY + pad; this.velocity = 0; }
      } else {
        const ty = endY(this.target);
        const diff = ty - this.y;
        const dir = Math.sign(diff);
        const rem = Math.abs(diff);
        if (dir !== 0 && this.velocity !== 0 && Math.sign(this.velocity) !== dir) {
          // Smoothly reverse direction if redirected mid-shaft (e.g. shelter drill or post-pause redirection).
          const decel = DISC.accel * 1.5 * dt;
          if (Math.abs(this.velocity) <= decel) this.velocity = 0;
          else this.velocity -= Math.sign(this.velocity) * decel;
          this.y += this.velocity * dt;
        } else {
          const skyDip = Math.exp(-(((this.y - -32) / 4.5) ** 2));
          const bridgeDip = Math.exp(-(((this.y - -46) / 4.0) ** 2));
          const slow = this.exhibition && this.hold === null;
          const maxSpd = slow
            ? Math.max(0.32, 0.88 - 0.50 * skyDip - 0.42 * bridgeDip)
            : DISC.vmax;
          const accel = slow ? 0.25 : DISC.accel;
          const brakeEnvelope = Math.max(DISC.minSpeed, Math.sqrt(2 * accel * rem));
          const want = Math.min(maxSpd, brakeEnvelope);
          const curSpd = Math.abs(this.velocity);
          let nextSpd: number;
          if (curSpd < want) {
            nextSpd = Math.min(want, curSpd + accel * dt);
          } else {
            const eased = Math.max(want, curSpd - DISC.accel * 1.2 * dt);
            nextSpd = Math.min(eased, brakeEnvelope);
          }
          const move = Math.min(rem, nextSpd * dt);
          this.y += dir * move;
          this.velocity = dir * nextSpd;
          if (rem - move < 1e-4) {
            this.y = ty;
            this.velocity = 0;
            this.docked = this.target;
            this.armed = !this.onDisc(p);
            this.occupiedFor = 0;
            this.queuedDwell = 0;
            if (this.queuedCall === this.docked) this.queuedCall = null;
          }
        }
      }
    }

    const at = this.docked ?? this.leaving;
    if (at && this.machinery(dt, at)) this.leaving = null;
    this.carry.y = this.y - prevY;
    this.rebuild();
  }

  private rebuild(): void {
    const floor = circleShape(OCULUS.cx, OCULUS.cz, DISC.r - C);
    const w = GANGWAY.halfWidth - C;
    const reach = OCULUS.cz - (DISC.r - C) + 0.5; // overlaps the disc floor
    this.cache = [
      { ...boundsOf(floor), y: this.y, circle: floor, holes: DISC_FLOOR_HOLES, carry: this.carry },
      // through the glass doors; the gangway up to them is static (src/metro/navData.ts)
      { xMin: -w, xMax: w, zMin: HALL_PIER_END_Z - 0.2, zMax: reach, y: DISC.topY, when: () => this.wayOpen('top'), strict: true },
      { xMin: -w, xMax: w, zMin: GATE_Z.bottom - 0.2, zMax: reach, y: VESPER.topY, when: () => this.wayOpen('bottom'), strict: true },
    ];
  }

  regions(): readonly Region[] {
    return this.cache;
  }
}
export const disc = new DiscMover();
