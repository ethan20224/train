import { GHOST_STATION as G, OCULUS, VOID } from '../../../layoutMetro';
import type { Region } from '../../../player/regions';
import { DOOR_AT, DOOR_DIR, doorwayRegion } from './plan';

/** The hidden shelter door on landing L1: state only (the leaf is drawn by void.ts and moved by index.ts). Pure, no three.js. */

interface V3 { x: number; y: number; z: number }
export const DOOR_TIMING = {
  /** Seconds of standing close and looking before it opens by itself, and the distance (m) that counts as close. */
  dwell: 0.8, near: 1.6,
  /** Reach of the E key and of the prompt. */
  reach: 2.2,
  /** From inside, walking up is enough. */
  inside: 2.6,
  travel: 2.6, hold: 3, keep: 3.2,
} as const;
/** Share of the travel spent pushing the leaf back before it slides. */
const PUSH_SHARE = 0.36;
const ease = (t: number): number => t * t * (3 - 2 * t);

export class ShelterDoor {
  /** 0 shut .. 1 open. */
  open01 = 0;
  /** False until the station behind it exists. */
  ready = false;
  private opening = false;
  private dwell = 0;
  private looked = false;
  private away = 0;
  private readonly region: Region = doorwayRegion(() => this.passable);

  get passable(): boolean { return this.open01 >= 0.9; }
  get isOpening(): boolean { return this.opening; }
  get shut(): boolean { return !this.opening && this.open01 === 0; }
  regions(): readonly Region[] { return [this.region]; }

  /** Horizontal distance of feet at the station's level from the opening; Infinity on other levels. */
  distance(feet: V3): number {
    return Math.abs(feet.y - G.y) > 0.6 ? Infinity : Math.hypot(feet.x - DOOR_AT[0], feet.z - DOOR_AT[1]);
  }
  /** The player is looking at the emblem this frame (core/interaction.ts). */
  notice(): void { this.looked = true; }
  /** E on the stone. */
  press(): boolean {
    if (!this.ready || this.opening) return false;
    this.opening = true;
    this.away = 0;
    return true;
  }
  /** Leaf offsets (m) for the current position: straight back, then sideways into the rock. */
  pose(): { push: number; slide: number } {
    const t = this.open01;
    return { push: G.door.push * ease(Math.min(1, t / PUSH_SHARE)), slide: G.door.slide * ease(Math.max(0, (t - PUSH_SHARE) / (1 - PUSH_SHARE))) };
  }
  /** For fixed-camera presets. */
  stage(open: boolean): void { this.opening = open; this.open01 = open ? 1 : 0; this.away = open ? -1e9 : 0; }

  update(dt: number, feet: V3): void {
    const d = this.distance(feet);
    const within = (feet.x - OCULUS.cx) * DOOR_DIR.x + (feet.z - OCULUS.cz) * DOOR_DIR.z > VOID.rWide + 0.1;
    this.dwell = this.looked && d < DOOR_TIMING.near ? this.dwell + dt : 0;
    this.looked = false;
    if (this.dwell >= DOOR_TIMING.dwell || (within && d < DOOR_TIMING.inside)) this.press();
    if (this.opening) {
      this.away = d < DOOR_TIMING.keep ? Math.min(0, this.away) : this.away + dt;
      if (this.away > DOOR_TIMING.hold) { this.opening = false; this.dwell = 0; }
    }
    const step = dt / DOOR_TIMING.travel;
    this.open01 = this.opening ? Math.min(1, this.open01 + step) : Math.max(0, this.open01 - step);
  }
}

export const shelterDoor = new ShelterDoor();
/** World position of the engraved emblem. */
export const EMBLEM_AT: V3 = { x: OCULUS.cx + (VOID.rWide - 0.01) * DOOR_DIR.x, y: G.door.emblemY, z: OCULUS.cz + (VOID.rWide - 0.01) * DOOR_DIR.z };
