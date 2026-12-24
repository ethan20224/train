import * as THREE from 'three';
import { BOOKING_OFFICE, CONCIERGE, FLAGSHIP_TRACK, GATES, PLAYER } from '../layout';
import { LIFTS } from '../layoutMetro';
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
import { FLAGSHIP_DESTINATION, buildFlagshipTicket, tickets } from './ticket';
import { boardControl, flagshipEntry } from '../world/props/board';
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
  | { kind: 'citadel'; id: string };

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
  private readonly fwd = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor(deps: InteractionDeps) {
    this.d = deps;
    if (deps.disabled) return;
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat) return;
      if (this.d.ui.cardVisible) {
        this.d.ui.dismiss();
        return;
      }
      if (this.d.isLocked()) this.perform();
    });
    window.addEventListener('mousedown', () => {
      if (this.d.ui.cardVisible) this.d.ui.dismiss();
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
        // Until the sister trains run (Phase 8) the windows issue nothing: shutters down, "NO DEPARTURES".
        ui.setPrompt('No departures', false);
        break;
      case 'bell':
        ui.setPrompt('Ring for the concierge', true);
        break;
      case 'gate':
        ui.setPrompt('Ticket required — Booking Office', false);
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
    if (t.kind === 'window') return null; // closed: no departures to book
    if (t.kind === 'bell') {
      const now = performance.now() / 1000;
      if (now - this.lastBell < 1.0) return null; // one ring at a time
      this.lastBell = now;
      this.d.audio.bell();
      this.bookFlagship();
      return 'bell';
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
    return null; // the gate hint is information only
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
