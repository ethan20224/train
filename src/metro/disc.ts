import { PLAYER } from '../layout';
import { DISC, DISC_GLASS, GANGWAY, OCULUS, VESPER } from '../layoutMetro';
import { boundsOf, circleShape, type Region } from '../player/regions';

export type DiscEnd = 'top' | 'bottom';
const C = PLAYER.wallClearance;
const LEVEL = 0.6;
const endY = (e: DiscEnd): number => (e === 'top' ? DISC.topY : DISC.bottomY);
/** Gate points on the gangway rims (south of the axis): hall curb and Crossing-floor well. */
const GATE_Z: Record<DiscEnd, number> = { top: OCULUS.cz - OCULUS.curbOuterR - C, bottom: OCULUS.cz - DISC.wellR - C };
/** Where the hall gangway ends for a walker (z): the wall clearance in front of the glass doors. */
export const HALL_PIER_END_Z = OCULUS.cz - DISC_GLASS.doorFaceR - C;

/**
 * The Sinking Floor (spec §2.4). Docked at the top at boot. Occupied for DISC.departDelay s => travels to the other end.
 * Unoccupied and the player waits near the other end's gate => travels there empty. Trapezoid speed profile.
 * Real time (not train timescale). The ways through the doors are connectors, open only while docked at their end.
 *
 * It is a glass car, and at each end its doors work together with the landing's (the hall enclosure, the well gate at the Crossing): one phase
 * per end drives both. At the hall clamps lock the car before the doors open. To leave, the doors shut, the clamps let go, and only then does
 * it move. `docked` is null from the moment it is leaving. Anyone in the doorway, or a rider who steps off again, stops the departure and the
 * doors reopen.
 */
export class DiscMover {
  y: number = DISC.topY;
  docked: DiscEnd | null = 'top';
  private target: DiscEnd = 'top';
  private speed = 0;
  private occupiedFor = 0;
  /** A rider who arrived must step off and on again to ride back: departure by occupancy needs `armed`. */
  private armed = true;
  readonly carry = { x: 0, y: 0, z: 0 };
  /** Shelter drill: the end it is called to and kept at (null = normal service). Whoever is aboard may step off first. */
  hold: DiscEnd | null = null;
  private cache: Region[] = [];
  /** Doors of car and landing at each end (0 shut, 1 open, linear in time), and the hall's clamps (0 released, 1 locked). */
  private readonly doors: Record<DiscEnd, number> = { top: 1, bottom: 0 };
  private clamps = 1;
  /** The end it still stands at while the doors close; `byRider`: it leaves because someone stepped on. */
  private leaving: DiscEnd | null = null;
  private byRider = false;

  constructor() {
    this.rebuild();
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

  private nearGate(end: DiscEnd, p: { x: number; y: number; z: number }): boolean {
    return Math.abs(p.y - endY(end)) <= 1 && Math.hypot(p.x - OCULUS.cx, p.z - GATE_Z[end]) <= DISC.callRadius;
  }

  private depart(to: DiscEnd, byRider: boolean): void {
    this.leaving = this.docked;
    this.byRider = byRider;
    this.docked = null;
    this.target = to;
    this.occupiedFor = 0;
  }

  update(dt: number, p: { x: number; y: number; z: number }): void {
    const prevY = this.y;
    if (this.docked) {
      const other: DiscEnd = this.docked === 'top' ? 'bottom' : 'top';
      const on = this.onDisc(p), held = this.hold;
      if (!on) this.armed = true;
      this.occupiedFor = on && (this.armed || held) ? this.occupiedFor + dt : 0;
      if (held) {
        if (this.docked !== held && (!on || this.occupiedFor >= (this.armed ? DISC.departDelay : 6))) this.depart(held, on);
      } else if (this.occupiedFor >= DISC.departDelay) this.depart(other, true);
      else if (!on && this.nearGate(other, p)) this.depart(other, false);
    } else if (this.leaving && (this.inDoorway(this.leaving, p) || (this.byRider && !this.onDisc(p)))) {
      this.docked = this.leaving;
      this.leaving = null;
    } else if (!this.leaving) {
      const ty = endY(this.target);
      const rem = Math.abs(ty - this.y);
      const want = Math.max(DISC.minSpeed, Math.min(DISC.vmax, Math.sqrt(2 * DISC.accel * rem)));
      this.speed = this.speed < want ? Math.min(want, this.speed + DISC.accel * dt) : want;
      const move = Math.min(rem, this.speed * dt);
      this.y += Math.sign(ty - this.y) * move;
      if (rem - move < 1e-4) {
        this.y = ty;
        this.speed = 0;
        this.docked = this.target;
        this.armed = !this.onDisc(p);
        this.occupiedFor = 0;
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
      { ...boundsOf(floor), y: this.y, circle: floor, carry: this.carry },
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
