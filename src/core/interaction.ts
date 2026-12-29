import * as THREE from 'three';
import { BOOKING_OFFICE, CONCIERGE, FLAGSHIP_TRACK, GATES, LOUNGE_ROOM, PLAYER, TRACKS } from '../layout';
import { hallVersion } from './hallVersion';
import { DISC, LIFTS, OCULUS, OCULUS_CONTROLS, discExteriorButtonPos, discHelmButtonPos, discHelmCenter } from '../layoutMetro';
import { disc, type DiscEnd, type DiscState } from '../metro/disc';
import {
  LIFT_STOPS, LIFT_STOP_LABELS, liftCallButtonPos, liftDoorDir, liftFloorButtonPos, lifts,
  type LiftSnapshot, type LiftStop,
} from '../metro/lifts';
import { LEVER_AT, SHELTER_TIMING, shelter } from '../world/metro/shelter/control';
import { stopLabel, towerLift } from '../world/metro/shelter/tower/lift';
import { WICKET_TIMING, type Wicket } from '../world/metro/shelter/seal/state';
import type { WicketId } from '../world/metro/shelter/seal/plan';
import { wingDoors } from '../world/metro/shelter/wings/state';
import { citadelAim } from '../world/metro/shelter/citadel/aim';
import { DOOR_TIMING, EMBLEM_AT, shelterDoor } from '../world/metro/ghostStation/doorState';
import type { AudioEngine } from './types';
import { ticketRequired } from '../player/navigation';
import { FLAGSHIP_DESTINATION, buildFlagshipTicket, buildTicket, tickets } from './ticket';
import { DESTS, boardControl, flagshipEntry } from '../world/props/board';
import { trainControl } from '../trains/scheduler';
import type { TicketUI } from '../ui/ticketUi';

/**
 * Interaction system (Phase 4 + Meridian Deep lifts): proximity + facing checks for the three booking-office
 * windows, concierge bell, ticket-gate hint, and metro capsule lift call/floor buttons. E performs the action
 * (only while pointer-locked, never in ?cam mode). Targeting is a pure function so it can be tested without a browser.
 */

export type Target =
  | { kind: 'window'; index: number }
  | { kind: 'bell' }
  | { kind: 'loungeCheckIn' }
  | { kind: 'loungeValet'; spot: 'exterior' | 'interior' }
  | { kind: 'gate' }
  | { kind: 'switch' }
  | { kind: 'liftCall'; lift: number; stop: LiftStop }
  | { kind: 'liftFloor'; lift: number; stop: LiftStop; current: boolean }
  | { kind: 'shelterDoor' }
  | { kind: 'towerCall'; stop: number }
  | { kind: 'towerFloor'; stop: number; current: boolean }
  | { kind: 'wicket'; id: WicketId }
  | { kind: 'vaultDoor' }
  | { kind: 'sidingDoor' }
  | { kind: 'citadel'; id: string }
  | { kind: 'discCall'; end: DiscEnd }
  | { kind: 'discFloor'; to: DiscEnd; current: boolean };

export type SecretPedestal = 'top' | 'bottom' | 'helm';

export interface DiscTargetSnapshot {
  readonly y: number;
  readonly docked: DiscEnd | null;
  readonly leaving: DiscEnd | null;
  readonly target: DiscEnd;
  readonly state: DiscState;
  readonly hold: DiscEnd | null;
  readonly paused: boolean;
  readonly countdown: number;
  readonly countdownEnd: DiscEnd | null;
  readonly queuedCall: DiscEnd | null;
  canHold(): boolean;
}

interface V3 {
  x: number;
  y: number;
  z: number;
}

/** cos of the half-angle of the "looking at it" cone. */
const FACING_DOT = 0.5;
/** Window opening centre height (counter top + half the opening above it, reachable from eye height). */
const WINDOW_TARGET_Y = BOOKING_OFFICE.counterHeight + 0.45;
const GATE_HINT_DEPTH = 2.9; // metres south of the band (the player stops 0.4 m short of it)

const viewDot = (eye: V3, fwd: V3, tx: number, ty: number, tz: number): number => {
  const dx = tx - eye.x;
  const dy = ty - eye.y;
  const dz = tz - eye.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  return (fwd.x * dx + fwd.y * dy + fwd.z * dz) / len;
};

const facing = (eye: V3, fwd: V3, tx: number, ty: number, tz: number): boolean =>
  viewDot(eye, fwd, tx, ty, tz) > FACING_DOT;

/** What is the player at / looking at? `fwd` is the unit camera forward. Pure. */
export function findTarget(
  feet: V3,
  eye: V3,
  fwd: V3,
  hasTicket: boolean,
  ticketRequired = true,
  liftState: readonly LiftSnapshot[] = lifts.snapshots(),
  door: { ready: boolean; shut: boolean; distance(feet: V3): number } = shelterDoor,
  shelterLever: { ready: boolean; leverDistance(feet: V3): number } = shelter,
  wickets: Readonly<Record<WicketId, Wicket>> = shelter.seal.wickets,
  discState: DiscTargetSnapshot = disc,
): Target | null {
  // Metro targets (capsule lift floor buttons inside a docked cabin, and call buttons outside closed landing doors)
  for (let i = 0; i < liftState.length; i++) {
    const c = liftState[i]!;
    if (Math.hypot(feet.x - c.x, feet.z - c.z) <= LIFTS.cabinR - PLAYER.wallClearance + 0.12 && Math.abs(feet.y - c.y) <= 0.6) {
      if (c.docked === null) return null; // mid-ride: no button clutter
      let bestStop: LiftStop | null = null;
      let bestDot = 0.80;
      for (const s of [0, 1, 2] as const) {
        const b = liftFloorButtonPos(i, s, c.y, c.doorAngle);
        const d = viewDot(eye, fwd, b.x, b.y, b.z);
        if (d > bestDot) {
          bestDot = d;
          bestStop = s;
        }
      }
      if (bestStop !== null) return { kind: 'liftFloor', lift: i, stop: bestStop, current: c.docked === bestStop };
      return null;
    }
  }
  let bestCall: { lift: number; stop: LiftStop; score: number } | null = null;
  for (let i = 0; i < liftState.length; i++) {
    const c = liftState[i]!;
    for (const s of [0, 1, 2] as const) {
      const sy = LIFT_STOPS[s]!;
      if (Math.abs(feet.y - sy) > 0.6) continue;
      if (c.docked === s && (c.state === 'open' || c.state === 'opening')) continue;
      const btn = liftCallButtonPos(i, s);
      const dir = liftDoorDir(i, s);
      const doorX = c.x + dir.x * LIFTS.tubeR;
      const doorZ = c.z + dir.z * LIFTS.tubeR;
      const dBtn = Math.hypot(feet.x - btn.x, feet.z - btn.z);
      const dDoor = Math.hypot(feet.x - doorX, feet.z - doorZ);
      if (dBtn > 2.4 && dDoor > 2.2) continue;
      const dotBtn = viewDot(eye, fwd, btn.x, btn.y, btn.z);
      const dotDoor = viewDot(eye, fwd, doorX, sy + 1.3, doorZ);
      const score = Math.max(dotBtn, dotDoor - 0.1);
      if ((dotBtn > 0.55 || dotDoor > 0.65) && (!bestCall || score > bestCall.score)) {
        bestCall = { lift: i, stop: s, score };
      }
    }
  }
  if (bestCall) return { kind: 'liftCall', lift: bestCall.lift, stop: bestCall.stop };

  // Oculus Mega Lift interior Helm buttons (top, bottom, hold) when standing inside the car.
  const onOculus = Math.hypot(feet.x - OCULUS.cx, feet.z - OCULUS.cz) <= DISC.r - PLAYER.wallClearance + 0.15
    && Math.abs(feet.y - discState.y) <= 0.6;
  if (onOculus) {
    let bestHelm: Target | null = null;
    let bestDot = 0.86;
    const helmReach = OCULUS_CONTROLS.interior.helm.reach;
    for (const kind of ['top', 'bottom'] as const) {
      const b = discHelmButtonPos(kind, discState.y);
      if (Math.hypot(feet.x - b.x, feet.z - b.z) > helmReach) continue;
      const d = viewDot(eye, fwd, b.x, b.y, b.z);
      if (d > bestDot) {
        bestDot = d;
        bestHelm = { kind: 'discFloor', to: kind, current: discState.docked === kind && discState.countdown === 0 };
      }
    }
    if (bestHelm) return bestHelm;
  } else {
    // Oculus Mega Lift exterior call pedestals at Grand Hall (top) and The Crossing (bottom).
    let bestDiscCall: { end: DiscEnd; dot: number } | null = null;
    for (const end of ['top', 'bottom'] as const) {
      const ped = end === 'top' ? OCULUS_CONTROLS.topPedestal : OCULUS_CONTROLS.bottomPedestal;
      if (Math.abs(feet.y - ped.y) > 0.8) continue;
      const b = discExteriorButtonPos(end);
      if (Math.hypot(feet.x - b.x, feet.z - b.z) > ped.reach) continue;
      const d = viewDot(eye, fwd, b.x, b.y, b.z);
      if (d > 0.72 && (!bestDiscCall || d > bestDiscCall.dot)) {
        bestDiscCall = { end, dot: d };
      }
    }
    if (bestDiscCall) return { kind: 'discCall', end: bestDiscCall.end };
  }

  // the dorm tower's lift: buttons inside the cabin, call buttons on the landings
  const tower = towerLift.aim(feet, eye, fwd);
  if (tower === 'riding') return null;
  if (tower) return tower.kind === 'call' ? { kind: 'towerCall', stop: tower.stop } : { kind: 'towerFloor', stop: tower.stop, current: tower.current };

  // the round door of the city vault, the blast doors of the evacuation siding
  const wing = wingDoors.aim(feet, eye, fwd);
  if (wing) return { kind: wing === 'vault' ? 'vaultDoor' : 'sidingDoor' };

  // whatever is worked by hand in the citadel (Restored)
  const thing = citadelAim.aim(feet, eye, fwd);
  if (thing) return { kind: 'citadel', id: thing };

  // the shelter lever in the command gallery
  if (shelterLever.ready && shelterLever.leverDistance(feet) < SHELTER_TIMING.reach && viewDot(eye, fwd, LEVER_AT.x, LEVER_AT.y, LEVER_AT.z) > 0.82) return { kind: 'switch' };
  // the hand-wheels of the small doors in the seal
  for (const id of Object.keys(wickets) as WicketId[]) {
    const w = wickets[id], at = w.wheel();
    if (w.usable && w.distance(feet) < WICKET_TIMING.reach && viewDot(eye, fwd, at.x, at.y, at.z) > 0.8) return { kind: 'wicket', id };
  }
  // the hidden shelter door on landing L1: only for someone close who is looking straight at its emblem
  if (door.ready && door.shut && door.distance(feet) < DOOR_TIMING.reach && viewDot(eye, fwd, EMBLEM_AT.x, EMBLEM_AT.y, EMBLEM_AT.z) > 0.93) return { kind: 'shelterDoor' };

  // First-Class Lounge Grand Entrance & Reception Foyer (Restored Grandeur only, balcony level y ≈ 6)
  if (hallVersion === 'grand' && Math.abs(feet.y - LOUNGE_ROOM.floorY) < 1.2) {
    if (feet.z < -2.0 && Math.hypot(feet.x - 5.35, feet.z - -5.25) <= 2.8 && facing(eye, fwd, 5.35, 7.06, -5.25)) {
      return { kind: 'loungeCheckIn' };
    }
    if (feet.z >= -1.8 && Math.hypot(feet.x - 2.9, feet.z - 1.25) <= 2.6 && facing(eye, fwd, 2.9, 7.12, 1.25)) {
      return { kind: 'loungeValet', spot: 'exterior' };
    }
    if (feet.z < -1.8 && Math.hypot(feet.x - -5.8, feet.z - -2.95) <= 2.6 && facing(eye, fwd, -5.8, 7.15, -2.95)) {
      return { kind: 'loungeValet', spot: 'interior' };
    }
  }

  if (feet.y > 1.0 || feet.y < -1.0) return null; // balcony, bridge deck, metro: no surface targets there
  const bo = BOOKING_OFFICE;
  for (let i = 0; i < bo.windowCentersX.length; i++) {
    const wx = bo.windowCentersX[i] as number;
    if (Math.abs(feet.x - wx) < bo.interact.halfWidth && feet.z >= bo.interact.zMin && feet.z <= bo.interact.zMax) {
      if (facing(eye, fwd, wx, WINDOW_TARGET_Y, bo.faceZ)) return { kind: 'window', index: i };
    }
  }
  const c = CONCIERGE;
  if (Math.abs(feet.x - c.interact.centerX) < c.interact.halfWidth && feet.z >= c.interact.zMin && feet.z <= c.interact.zMax) {
    if (facing(eye, fwd, c.bell[0], c.bell[1], c.bell[2])) return { kind: 'bell' };
  }
  if (ticketRequired && !hasTicket && feet.z >= GATES.zMin - GATE_HINT_DEPTH && feet.z <= GATES.zMin && fwd.z > 0.25) {
    for (const bx of GATES.bankCentersX) {
      if (Math.abs(feet.x - bx) < GATES.bankWidth / 2 + 1.0) return { kind: 'gate' };
    }
  }
  return null;
}

const pedestalBodyDot = (eye: V3, fwd: V3, px: number, pyBase: number, pz: number): number =>
  Math.max(
    viewDot(eye, fwd, px, pyBase + 0.25, pz),
    viewDot(eye, fwd, px, pyBase + 0.62, pz),
    viewDot(eye, fwd, px, pyBase + 0.96, pz),
  );

/**
 * Broad body-aim check for the secret K Hold & Stop across all 3 Oculus lift pedestals
 * (interior Helm while aboard; top Grand Hall or bottom Crossing exterior pedestal while outside). Pure.
 */
export function findSecretPedestal(
  feet: V3,
  eye: V3,
  fwd: V3,
  discState: DiscTargetSnapshot = disc,
): SecretPedestal | null {
  const onOculus = Math.hypot(feet.x - OCULUS.cx, feet.z - OCULUS.cz) <= DISC.r - PLAYER.wallClearance + 0.15
    && Math.abs(feet.y - discState.y) <= 0.6;
  if (onOculus) {
    const h = discHelmCenter();
    if (Math.hypot(feet.x - h.x, feet.z - h.z) <= 2.6 && pedestalBodyDot(eye, fwd, h.x, discState.y, h.z) > 0.65) {
      return 'helm';
    }
    return null;
  }
  let best: { end: DiscEnd; dot: number } | null = null;
  for (const end of ['top', 'bottom'] as const) {
    const ped = end === 'top' ? OCULUS_CONTROLS.topPedestal : OCULUS_CONTROLS.bottomPedestal;
    if (Math.abs(feet.y - ped.y) > 0.8) continue;
    if (Math.hypot(feet.x - ped.x, feet.z - ped.z) > 2.8) continue;
    const d = pedestalBodyDot(eye, fwd, ped.x, ped.y, ped.z);
    if (d > 0.65 && (!best || d > best.dot)) best = { end, dot: d };
  }
  return best ? best.end : null;
}


export interface InteractionDeps {
  camera: THREE.PerspectiveCamera;
  feet: THREE.Vector3;
  audio: AudioEngine;
  ui: TicketUI;
  isLocked: () => boolean;
  /** ?cam fixed-camera mode: interaction fully off. */
  disabled: boolean;
}

export class Interaction {
  private readonly d: InteractionDeps;
  private target: Target | null = null;
  private lastBell = -10;
  private lastValet = -10;
  private valetChecked = false;
  private readonly fwd = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor(deps: InteractionDeps) {
    this.d = deps;
    if (deps.disabled) return;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyK') {
        if (this.d.ui.cardVisible || !this.d.isLocked()) return;
        this.performSecretHold();
        return;
      }
      if (e.code !== 'KeyE') return;
      if (this.d.ui.cardVisible) {
        this.d.ui.dismiss();
        return;
      }
      if (this.d.isLocked()) this.perform();
    });
    window.addEventListener('mousedown', (e) => {
      if (this.d.ui.cardVisible) {
        this.d.ui.dismiss();
        return;
      }
      if (e.button !== 0 || !this.d.isLocked()) return;
      const t = this.currentTarget();
      if (t && (t.kind === 'discCall' || t.kind === 'discFloor')) {
        this.perform();
      }
    });
    tickets.subscribe((t) => this.d.ui.setBadge(t));
  }

  /** Per frame, after the controller moved the player. */
  update(): void {
    if (this.d.disabled) return;
    this.target = this.currentTarget();
    if (this.target?.kind === 'shelterDoor') shelterDoor.notice();
    const ui = this.d.ui;
    if (!this.d.isLocked() || ui.cardVisible || !this.target) {
      ui.setPrompt(null, false);
      return;
    }
    switch (this.target.kind) {
      case 'window':
        ui.setPrompt('Book a ticket (Platforms 1–4)', true);
        break;
      case 'bell':
        ui.setPrompt('Ring for the concierge', true);
        break;
      case 'loungeCheckIn':
        ui.setPrompt(tickets.held?.suite ? 'Present Flagship pass' : 'Check in · First-Class Lounge', true);
        break;
      case 'loungeValet':
        ui.setPrompt(this.valetChecked ? 'Reclaim coat & luggage' : 'Check coat & luggage', true);
        break;
      case 'gate':
        ui.setPrompt('Ticket required — Booking Office (1–4) or Concierge (Flagship)', false);
        break;
      case 'switch':
        ui.setPrompt(shelter.engaged ? 'Return the lever: open the station' : 'Pull the lever: seal the station', true);
        break;
      case 'wicket':
        ui.setPrompt('Turn the wheel', true);
        break;
      case 'liftCall':
        ui.setPrompt(this.target.stop === 0 && lifts.topShut ? 'Lift held: the station is sealed' : 'Call lift', !(this.target.stop === 0 && lifts.topShut));
        break;
      case 'liftFloor':
        ui.setPrompt(LIFT_STOP_LABELS[this.target.stop]!, !this.target.current);
        break;
      case 'shelterDoor':
        ui.setPrompt('Press the stone', true);
        break;
      case 'towerCall':
        ui.setPrompt('Call lift', true);
        break;
      case 'towerFloor':
        ui.setPrompt(stopLabel(this.target.stop), !this.target.current);
        break;
      case 'vaultDoor':
        ui.setPrompt(wingDoors.vaultWanted ? 'Close the vault' : 'Open the vault', true);
        break;
      case 'sidingDoor':
        ui.setPrompt(wingDoors.sidingOpen ? 'Close the blast doors' : 'Open the blast doors', true);
        break;
      case 'citadel': {
        const p = citadelAim.prompt(this.target.id);
        ui.setPrompt(p.text, p.can);
        break;
      }
      case 'discCall': {
        const end = this.target.end;
        if (disc.hold !== null && disc.hold !== end) ui.setPrompt('Lift held · station sealed', false);
        else if (disc.leaving === end) ui.setPrompt('Reopen doors', true);
        else if (disc.docked === end) {
          if (disc.countdown > 0 && disc.countdownEnd === end) ui.setPrompt('Cancel departure', true);
          else ui.setPrompt('Send lift', true);
        } else if (disc.docked === null && !disc.paused && disc.target === end) ui.setPrompt('Lift arriving', false);
        else if (disc.queuedCall === end) ui.setPrompt('Call queued', false);
        else ui.setPrompt('Call lift', true);
        break;
      }
      case 'discFloor': {
        const to = this.target.to;
        if (disc.hold !== null && disc.hold !== to) ui.setPrompt('Lift held · station sealed', false);
        else ui.setPrompt(to === 'top' ? 'Grand Hall · 0 m' : 'The Crossing · \u221270 m', !this.target.current);
        break;
      }
    }
  }

  private currentTarget(): Target | null {
    const cam = this.d.camera;
    cam.getWorldDirection(this.fwd);
    cam.getWorldPosition(this.eye);
    return findTarget(this.d.feet, this.eye, this.fwd, tickets.held !== null, ticketRequired());
  }

  /** Do what E does at the current target. Returns the kind acted on (debug hook ignores pointer lock). */
  perform(): Target['kind'] | null {
    if (this.d.disabled) return null;
    const t = this.currentTarget();
    if (!t) return null;
    if (t.kind === 'window') {
      this.bookClassicTicket();
      return 'window';
    }
    if (t.kind === 'bell') {
      const now = performance.now() / 1000;
      if (now - this.lastBell < 1.0) return null; // one ring at a time
      this.lastBell = now;
      this.d.audio.bell();
      this.bookFlagship();
      return 'bell';
    }
    if (t.kind === 'loungeCheckIn') {
      const now = performance.now() / 1000;
      if (now - this.lastBell < 1.0) return null;
      this.lastBell = now;
      if (this.d.audio.loungeBell) this.d.audio.loungeBell();
      else this.d.audio.bell();
      const held = tickets.held;
      const msg = held?.suite
        ? `Welcome to the First-Class Lounge. Your ${held.suite} awaits aboard the Flagship — platform ${held.platform}, departing ${held.departs}.`
        : held
          ? `Welcome inside. Your passage for ${held.destination} leaves from platform ${held.platform} at ${held.departs}.`
          : 'The reception desk is briefly unattended, though the lamps burn for you. Should you seek the Flagship, a pass waits with the Concierge downstairs.';
      this.d.ui.showNote(msg);
      return 'loungeCheckIn';
    }
    if (t.kind === 'loungeValet') {
      const now = performance.now() / 1000;
      if (now - this.lastValet < 0.6) return null;
      this.lastValet = now;
      this.valetChecked = !this.valetChecked;
      this.d.audio.valetTag?.();
      this.d.ui.showNote(
        this.valetChecked
          ? 'Your coat and luggage are taken with care. Brass claim check № 14 rests on the ledger.'
          : 'Claim check № 14 returned — your coat and luggage await you, brushed and ready.',
      );
      return 'loungeValet';
    }
    if (t.kind === 'liftCall') {
      return lifts.call(t.lift, t.stop) ? 'liftCall' : null;
    }
    if (t.kind === 'liftFloor') {
      if (t.current) return null;
      return lifts.sendTo(t.lift, t.stop) ? 'liftFloor' : null;
    }
    if (t.kind === 'towerCall') return towerLift.call(t.stop) ? 'towerCall' : null;
    if (t.kind === 'towerFloor') return !t.current && towerLift.sendTo(t.stop) ? 'towerFloor' : null;
    if (t.kind === 'vaultDoor') return wingDoors.work('vault', this.d.feet) ? 'vaultDoor' : null;
    if (t.kind === 'sidingDoor') return wingDoors.work('siding', this.d.feet) ? 'sidingDoor' : null;
    if (t.kind === 'citadel') return citadelAim.press(t.id, this.d.feet) ? 'citadel' : null;
    if (t.kind === 'switch') return shelter.toggle() ? 'switch' : null;
    if (t.kind === 'wicket') return shelter.seal.wickets[t.id].press(this.d.feet) ? 'wicket' : null;
    if (t.kind === 'shelterDoor') return shelterDoor.press() ? 'shelterDoor' : null;
    if (t.kind === 'discCall') {
      const res = disc.pressExterior(t.end);
      if (res === 'sealed' || res === 'arriving') return null;
      const b = discExteriorButtonPos(t.end);
      this.d.audio.click?.(b.x, b.y, b.z);
      return 'discCall';
    }
    if (t.kind === 'discFloor') {
      if (t.current) return null;
      const wasCountdown = disc.docked === t.to && disc.countdown > 0;
      const res = disc.pressInterior(t.to);
      if (res === 'sealed' || res === 'arriving' || (res === 'already' && !wasCountdown)) return null;
      const b = discHelmButtonPos(t.to, disc.y);
      this.d.audio.click?.(b.x, b.y, b.z);
      return 'discFloor';
    }
    return null; // the gate hint is information only
  }

  /** Secret K Hold & Stop / Resume when broadly facing any Oculus lift pedestal. */
  performSecretHold(): SecretPedestal | null {
    if (this.d.disabled) return null;
    const cam = this.d.camera;
    cam.getWorldDirection(this.fwd);
    cam.getWorldPosition(this.eye);
    const ped = findSecretPedestal(this.d.feet, this.eye, this.fwd);
    if (!ped) return null;
    if (!disc.secretHold(ped)) return null;
    const b = ped === 'helm' ? discHelmButtonPos('hold', disc.y) : discExteriorButtonPos(ped);
    this.d.audio.click?.(b.x, b.y, b.z);
    return ped;
  }

  /**
   * The Booking Office issues a classic ticket strictly for one of the four sister tracks (T1/T2/T5/T6 -> Platforms 1–4,
   * never the Flagship). Summons or extends a streamliner on that track and flips its live row on the departures board.
   */
  private bookClassicTicket(): void {
    const sisterTracks = TRACKS.flatMap((_, k) => (k === FLAGSHIP_TRACK ? [] : [k]));
    const free = trainControl.freeTracks().filter((k) => k !== FLAGSHIP_TRACK);
    const occupied = trainControl.occupiedTracks().filter((k) => k !== FLAGSHIP_TRACK);
    const pool = trainControl.hasFreeSlot() && free.length > 0 ? free : occupied.length > 0 ? occupied : free;
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
    const track = pool.length > 0 ? pick(pool) : pick(sisterTracks);
    const onBoard = new Set(boardControl?.destinations() ?? []);
    const eligible = DESTS.filter((d) => d !== FLAGSHIP_DESTINATION);
    const unused = eligible.filter((d) => !onBoard.has(d));
    const ticket = buildTicket(pick(unused.length > 0 ? unused : eligible), track);
    tickets.set(ticket);
    this.d.audio.ticket();
    trainControl.requestTrain(track);
    const moving = trainControl.trackStates()[track]?.moving;
    const rem = moving === 'dwelling' ? 'BOARDING' : moving === 'arriving' ? 'ARRIVING' : 'DUE';
    const [h, m] = ticket.departs.split(':');
    boardControl?.forceRow({
      time: `${String(Number(h)).padStart(2, '0')}:${String(Number(m)).padStart(2, '0')}`,
      dest: ticket.destination,
      plat: ticket.platform,
      rem,
    });
    this.d.ui.showTicket(ticket, 'The booking window is unattended. A ticket for Platforms 1–4 awaits you.');
  }

  /**
   * The Concierge books the Flagship: a suite ticket for track F. Summons the train if it is away, extends its dwell
   * if it is docked (requestTrain never cuts a dwell short), and flaps the board's Flagship row. Ringing again while
   * holding a Flagship ticket re-presents the same ticket rather than printing a second one.
   */
  private bookFlagship(): void {
    const held = tickets.held;
    const ticket = held && held.track === FLAGSHIP_TRACK ? held : buildFlagshipTicket(FLAGSHIP_DESTINATION);
    if (ticket !== held) tickets.set(ticket);
    this.d.audio.ticket();
    trainControl.requestTrain(FLAGSHIP_TRACK);
    const docked = trainControl.trackStates()[FLAGSHIP_TRACK]?.moving === 'dwelling';
    boardControl?.forceRow(flagshipEntry(docked ? 'BOARDING' : 'DUE'));
    this.d.ui.showTicket(ticket, 'The concierge is away from the desk. An envelope bearing your name waits beside the bell.');
  }
}
