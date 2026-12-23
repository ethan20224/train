import { PLAYER } from '../../../../layout';
import { TOWER as W } from '../../../../layoutMetro';
import { boundsOf, circleShape, inShape, obbShape, type ObbShape, type Region } from '../../../../player/regions';
import { CX, CZ, bayDir, bridgeBay, floorY } from './plan';

/** The glass lift in the middle of the dorm tower: one cabin, a stop at every ring and at the garden. Pure logic (no three.js, no DOM), as metro/lifts.ts. */
const C = PLAYER.wallClearance, LEVEL = 0.6;
export const TOWER_STOPS = W.floors + 1;
export const TOWER_LIFT = { vmax: 3.4, accel: 1.0, minSpeed: 0.05, doorSeconds: 0.75, idleClose: 9, reach: 2.6, /** buttons: columns, pitch, height of the lowest */ panel: { r: W.lift.cabinR - 0.07, off: -0.66, pitch: 0.108, low: 0.98, dx: 0.075 }, callOff: -0.42 } as const;
const smooth = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
interface V3 { x: number; y: number; z: number }
/** Azimuth (atan2(x, z), as bays are counted) of the door at a stop. */
export const doorAngle = (stop: number): number => { const [x, z] = bayDir(bridgeBay(stop)); return Math.atan2(x, z); };
export const FLOOR_NAMES = ['The Garden', 'Rowan', 'Hazel', 'Alder', 'Birch', 'Willow', 'Linden', 'Maple', 'Cedar', 'Larch', 'Aspen'] as const;
export const stopLabel = (s: number): string => (s === 0 ? 'The Garden' : `Floor ${s}  ${FLOOR_NAMES[s]}`);
/** Button of a stop inside the cabin: two columns, garden alone at the foot. */
export function floorButton(stop: number, y: number, angle: number): V3 & { a: number } {
  const P = TOWER_LIFT.panel, side = stop === 0 ? 0 : stop % 2 ? -1 : 1, a = angle + P.off + (side * P.dx) / P.r;
  return { x: CX + Math.sin(a) * P.r, y: y + P.low + Math.ceil(stop / 2) * P.pitch, z: CZ + Math.cos(a) * P.r, a };
}
/** Call button on the landing, beside the door. */
export function callButton(stop: number): V3 & { a: number } { const a = doorAngle(stop) + TOWER_LIFT.callOff, r = W.lift.tubeR + 0.13; return { x: CX + Math.sin(a) * r, y: floorY(stop) + 1.12, z: CZ + Math.cos(a) * r, a }; }

type State = 'idle' | 'opening' | 'open' | 'closing' | 'moving';
export class TowerLift {
  y: number; docked: number | null; target: number; state: State = 'idle';
  /** 0 shut .. 1 open, eased. */
  door01 = 0;
  /** Azimuth the cabin's door faces: it turns on the way, to meet the next bridge. */
  angle: number; speed = 0;
  private phase = 0; private idle = 0; private next: number | null = null; private queued: number | null = null; private from = { y: 0, a: 0 }; private frozen = false;
  private readonly carry = { x: 0, y: 0, z: 0 };
  private readonly doors: readonly ObbShape[];
  private readonly floor: { y: number }; private readonly list: Region[];
  constructor(start = W.floors) {
    this.docked = this.target = start; this.y = floorY(start); this.angle = doorAngle(start);
    const shape = circleShape(CX, CZ, W.lift.cabinR - C), cabin = { ...boundsOf(shape), y: this.y, circle: shape, carry: this.carry }; this.floor = cabin; this.list = [cabin];
    this.doors = Array.from({ length: TOWER_STOPS }, (_, s) => { const [x, z] = bayDir(bridgeBay(s)), a = 0.5, b = W.lift.tubeR + C + 0.3; return obbShape(CX + (x * (a + b)) / 2, CZ + (z * (a + b)) / 2, x, z, (b - a) / 2, 0.27); });
    this.doors.forEach((d, s) => this.list.push({ ...boundsOf(d), y: floorY(s), obb: d, when: () => this.docked === s && this.state === 'open' }));
  }
  inside(p: V3): boolean { return Math.hypot(p.x - CX, p.z - CZ) <= W.lift.cabinR - C + 0.08 && Math.abs(p.y - this.y) <= LEVEL; }
  private inDoor(p: V3): boolean { return this.docked !== null && Math.abs(p.y - floorY(this.docked)) <= LEVEL && inShape(this.doors[this.docked]!, p.x, p.z); }
  /** From a landing: come here and open. */
  call(stop: number): boolean {
    if (this.frozen) return false;
    if (this.docked === stop) { if (this.state === 'open' || this.state === 'opening') return false; if (this.next !== null) this.queued = stop; else { this.state = 'opening'; this.idle = 0; } return true; }
    if (this.docked === null) { if (this.target !== stop) this.queued = stop; return true; }
    return this.sendTo(stop);
  }
  /** From inside: go there. */
  sendTo(stop: number): boolean {
    if (this.frozen || this.docked === null || this.docked === stop || stop < 0 || stop >= TOWER_STOPS) return false;
    this.next = stop; if (this.state === 'idle') this.start(stop); else this.state = 'closing';
    return true;
  }
  private start(stop: number): void { this.from = { y: this.y, a: this.angle }; this.docked = null; this.state = 'moving'; this.phase = this.door01 = 0; this.target = stop; this.next = null; this.speed = 0; }
  update(dt: number, p: V3): void {
    const y0 = this.y, t = this.frozen ? 0 : Math.max(0, dt);
    if (this.state === 'opening') { this.phase = Math.min(1, this.phase + t / TOWER_LIFT.doorSeconds); if (this.phase >= 1) { this.state = 'open'; this.idle = 0; } }
    else if (this.state === 'open') { this.idle = this.inside(p) || this.inDoor(p) || (Math.abs(p.y - this.y) < LEVEL && Math.hypot(p.x - CX, p.z - CZ) < W.lift.tubeR + 1.6) ? 0 : this.idle + t; if (this.idle > TOWER_LIFT.idleClose) this.state = 'closing'; }
    else if (this.state === 'closing') {
      if (this.inDoor(p) && !this.inside(p)) this.state = 'opening'; // somebody is in the doorway
      else { this.phase = Math.max(0, this.phase - t / TOWER_LIFT.doorSeconds); if (this.phase <= 0) { if (this.next !== null) this.start(this.next); else this.state = 'idle'; } }
    } else if (this.state === 'moving') {
      const ty = floorY(this.target), rem = Math.abs(ty - this.y), want = Math.max(TOWER_LIFT.minSpeed, Math.min(TOWER_LIFT.vmax, Math.sqrt(2 * TOWER_LIFT.accel * rem)));
      this.speed = this.speed < want ? Math.min(want, this.speed + TOWER_LIFT.accel * t) : want;
      const move = Math.min(rem, this.speed * t); this.y += Math.sign(ty - this.y) * move;
      const span = Math.abs(ty - this.from.y); this.angle = this.from.a + wrap(doorAngle(this.target) - this.from.a) * smooth(span > 1e-4 ? Math.abs(this.y - this.from.y) / span : 1);
      if (rem - move < 1e-4) { this.y = ty; this.speed = 0; this.angle = doorAngle(this.target); this.docked = this.target; this.state = 'opening'; if (this.queued === this.docked) this.queued = null; }
    } else if (this.queued !== null) { const q = this.queued; this.queued = null; if (q === this.docked) this.state = 'opening'; else this.start(q); }
    if (this.state === 'open' && this.queued !== null && this.idle > 2.5) { this.next = this.queued; this.queued = null; this.state = 'closing'; }
    this.door01 = smooth(this.phase); this.carry.y = this.y - y0; this.floor.y = this.y;
  }
  regions(): readonly Region[] { return this.list; }
  /** Fixed-camera stills. */
  stage(y: number, stop: number | null): void { this.frozen = true; this.docked = stop; this.y = stop === null ? y : floorY(stop); this.state = stop === null ? 'moving' : 'open'; this.angle = doorAngle(stop ?? Math.round((y - W.gardenY) / W.floorH)); this.phase = this.door01 = stop === null ? 0 : 1; this.floor.y = this.y; }
  /** What somebody standing at `feet` and looking along `fwd` would press. */
  aim(feet: V3, eye: V3, fwd: V3): { kind: 'call' | 'floor'; stop: number; current: boolean } | 'riding' | null {
    const dot = (t: V3): number => { const x = t.x - eye.x, y = t.y - eye.y, z = t.z - eye.z, l = Math.hypot(x, y, z) || 1; return (fwd.x * x + fwd.y * y + fwd.z * z) / l; };
    if (this.inside(feet)) {
      if (this.docked === null) return 'riding';
      let best = 0.93, stop = -1; for (let s = 0; s < TOWER_STOPS; s++) { const d = dot(floorButton(s, this.y, this.angle)); if (d > best) { best = d; stop = s; } }
      return stop < 0 ? null : { kind: 'floor', stop, current: stop === this.docked };
    }
    if (Math.hypot(feet.x - CX, feet.z - CZ) > W.lift.ringR + TOWER_LIFT.reach || feet.y > W.topY + 1) return null;
    const s = Math.round((feet.y - W.gardenY) / W.floorH); if (s < 0 || s >= TOWER_STOPS || Math.abs(feet.y - floorY(s)) > LEVEL || (this.docked === s && (this.state === 'open' || this.state === 'opening'))) return null;
    const b = callButton(s), a = doorAngle(s), door = { x: CX + Math.sin(a) * W.lift.tubeR, y: floorY(s) + 1.3, z: CZ + Math.cos(a) * W.lift.tubeR };
    return Math.hypot(feet.x - door.x, feet.z - door.z) < TOWER_LIFT.reach && Math.max(dot(b), dot(door) - 0.05) > 0.8 ? { kind: 'call', stop: s, current: false } : null;
  }
}
export const towerLift = new TowerLift();
