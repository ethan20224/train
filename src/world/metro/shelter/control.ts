import { PLAYER } from '../../../layout';
import { PORTALS, SHELTER } from '../../../layoutMetro';
import type { Drill, DrillState } from '../../../metro/drill';
import type { LineId } from '../../../metro/tracks';
import type { Region } from '../../../player/regions';
import { citadelAim } from './citadel/aim';
import { Seal, type Movers } from './seal/state';

/**
 * Shelter runtime state (pure: no three.js, no DOM). The drill (src/metro/drill.ts) runs on simulation time; what a person can walk through
 * follows here in real time, once per displayed frame, before the player moves.
 */
const C = PLAYER.wallClearance;
const Q = SHELTER.quarters, G = SHELTER.gallery, M = SHELTER.mouth, A = SHELTER.refuge.rooms.airlock;
interface V3 { x: number; y: number; z: number }

export const SHELTER_TIMING = { doorSec: 2.4, visorSec: 1.8, leverSec: 0.8, reach: 1.75, /** the door counts as passable from here */ passable: 0.92 } as const;
const IDLE: DrillState = { phase: 'idle', t: 0, horn01: 0, amber01: 0, hallCap01: 0, skyIris01: 0, hatches01: 0, tunnelDoor01: 0, lamps01: 0, air01: 0, blastDoors01: 0, hiddenDoors01: 0, lockers01: 0, cots01: 0, bathsReserve01: 0 };
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** Closing order of the twelve mouths (index = PORTALS index): Meridian, seen from the gallery, first; then Vesper; then Halcyon. */
const ORDER = [0, 2, 3, 1, 4, 5, 6, 7, 8, 9, 10, 11].reduce<number[]>((o, bore, k) => { o[bore] = k; return o; }, []);
/** How far the doors of one mouth are shut (0..1, linear in time) for the station-wide `blast01`: one mouth after another, all open at 0, all shut at 1. */
export function mouthClosed01(bore: number, blast01: number): number {
  const s = SHELTER.blast.stagger;
  return clamp01((blast01 - (s * ORDER[bore]!) / (PORTALS.length - 1)) / (1 - s));
}

/** The lever's knob, where the player looks. */
export const LEVER_AT: V3 = { x: G.lever.x, y: G.y + 1.12, z: G.lever.z };

const inRect = (p: V3, x0: number, x1: number, z0: number, z1: number, y: number): boolean => p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1 && Math.abs(p.y - y) < 1;

export class Shelter {
  private drill: Drill | null = null;
  private s: DrillState = IDLE;
  /** 0 shut .. 1 open: hidden door between the garden and the refuge. Follows the drill, but opens for anybody inside and never shuts on them. */
  door01 = 0;
  /** The rooms behind the door exist (they are built when somebody comes near: refuge.ts). Without a view (tests) they always do. */
  built = true;
  /** The Deep Way pieces exist (built ahead of the rest of the refuge). Without a view (tests) they always do. */
  wayBuilt = true;
  /** 0 shut .. 1 open: stone visor over the gallery slot. */
  visor01 = 0;
  /** 0 normal .. 1 pulled. */
  lever01 = 0;
  /** Last train of each line standing with its doors open (0 / 1), for the status board. */
  readonly parked: Record<LineId, number> = { meridian: 0, vesper: 0, halcyon: 0 };
  /** The closures over and round the refuge and the hand-worked doors in them (seal/state.ts). */
  readonly seal = new Seal();
  private linked = false;
  /** Fixed-camera stills of the gallery keep the visor up. */
  private staged = false;
  private readonly dyn: readonly Region[];

  constructor() {
    this.dyn = [
      // lobby door and the steel tongue over the boardwalk kerb; strict, so nobody on the deck keeps a shut door walkable
      { xMin: Q.doorX - Q.doorHalf + C, xMax: Q.doorX + Q.doorHalf - C, zMin: Q.lobby.zMax - C - 0.05, zMax: Q.tongueTo + C, y: Q.y, strict: true, when: () => this.door01 >= SHELTER_TIMING.passable },
      // through the Ghost Station's iron door: opened by setGhostLink when the two are joined
      { xMin: M[0] - (SHELTER.mouthHalf - C), xMax: M[0] + (SHELTER.mouthHalf - C), zMin: M[2] - 3.45, zMax: M[2] + 0.5, y: M[1], when: () => this.linked, strict: true },
      ...this.seal.regions(),
    ];
  }

  attach(drill: Drill): void { this.drill = drill; this.s = drill.state(); }
  get ready(): boolean { return this.drill !== null; }
  get state(): DrillState { return this.s; }
  /** The lever is down: the station is sealed or on its way there. */
  get engaged(): boolean { const p = this.s.phase; return p === 'horn' || p === 'trainsIn' || p === 'sealing' || p === 'sealed'; }
  get skyOpen(): boolean { return this.seal.skyOpen; }
  /** The stone at the foot of the escape stair, 0 shut .. 1 open. */
  get stair01(): number { return this.seal.stair01; }
  get ghostLink(): boolean { return this.linked; }
  /** Joins the tunnel to the Ghost Station: walkable through its iron door, and the tunnel's temporary end wall goes. */
  setGhostLink(on: boolean): void { this.linked = on; }

  /** Pull or return the lever. */
  toggle(): boolean {
    if (!this.drill) return false;
    this.drill.toggle();
    this.s = this.drill.state();
    return true;
  }
  /** After each simulation step of the drill. */
  sync(): void { if (this.drill) this.s = this.drill.state(); }

  /** In the airlock, the lobby or on the tongue: the hidden door opens for whoever comes out of the refuge, and never shuts on them. */
  atDoor(p: V3): boolean { return inRect(p, A[0], A[1], A[2], Q.lobby.zMax, Q.y) || inRect(p, Q.doorX - Q.doorHalf, Q.doorX + Q.doorHalf, Q.lobby.zMax - 0.1, Q.tongueTo - 0.1, Q.y); }
  inGallery(p: V3): boolean { return inRect(p, G.xMin, G.xMax, G.zMin, G.zMax + 0.4, G.y); }

  update(dt: number, feet: V3): void {
    const step = (sec: number): number => Math.max(0, dt) / sec;
    this.door01 = approach(this.door01, !this.built ? 0 : this.atDoor(feet) ? 1 : this.s.hiddenDoors01, step(SHELTER_TIMING.doorSec));
    this.visor01 = approach(this.visor01, this.staged || this.s.phase !== 'idle' || this.inGallery(feet) ? 1 : 0, step(SHELTER_TIMING.visorSec));
    this.lever01 = approach(this.lever01, this.engaged ? 1 : 0, step(SHELTER_TIMING.leverSec));
    this.seal.update(dt, feet, this.s);
    citadelAim.update(dt, feet); // Restored: the doors and washes of the Great Lock
  }
  /** After `update`: calls the lifts, the funicular and the Sinking Floor down for a drill and keeps them there. */
  holdMovers(m: Movers, feet: V3): void { this.seal.hold(m, feet, this.s); }
  /** Jump every follower to its target (fixed-camera stills). */
  settle(gallery: boolean): void {
    this.staged = gallery;
    this.door01 = this.s.hiddenDoors01;
    this.visor01 = gallery || this.s.phase !== 'idle' ? 1 : 0;
    this.lever01 = this.engaged ? 1 : 0;
    this.seal.settle(this.s);
  }
  regions(): readonly Region[] { return this.dyn; }
  /** Close enough to the lever to work it. */
  leverDistance(p: V3): number { return Math.abs(p.y - G.y) < 0.8 ? Math.hypot(p.x - LEVER_AT.x, p.z - LEVER_AT.z) : Infinity; }
}

export const shelter = new Shelter();
