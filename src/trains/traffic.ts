/**
 * Traffic director + train state machine over the track network. Pure (no three.js): the scheduler (three.js glue)
 * and Node tests drive it.
 *
 * Train kinds:
 *   arrival    nose first from a far end (haze) over a reserved route into a platform track, stops at nose z = 111
 *   dwell      at the platform (doors open; extended while its departure route is blocked)
 *   departure  tail first (terminus, the loco trails) from the platform to a far end
 *   shuntIn    departure to a yard siding (empty stock), tail first, ends 2.5 m short of the buffer
 *   stabled    parked in a siding (nose out); later shuntOut
 *   shuntOut   nose first from the siding to a free platform (becomes a dwell, then a normal departure)
 * Positions: route distance u of the LEADER (nose for arrival / shuntOut, tail for departure / shuntIn).
 * The consist points are at u - d (leader nose) or u - L + d (leader tail), d = distance from the nose.
 */
import { FLAGSHIP_DOOR_MOTION, FLAGSHIP_SCHEDULE, FLAGSHIP_TRACK, PLATFORM_SAFETY, RAIL, TRACKS, flagshipLength } from '../layout';
import { type RoutePath, type Step, RoutePath as RP } from '../tracks/graph';
import { Interlocking, CLEAR_MARGIN } from '../tracks/interlocking';
import { network } from '../tracks/network';
import { type LimitInterval, type Profile, buildProfile } from '../tracks/motion';
import { platformStopS, V_CRUISE } from '../tracks/topology';

export const RESERVED_DWELL = 90;
export const POOL = 7;
const DEPART_LEAD = 14; // s before the end of the dwell the departure route is reserved
/** While a platform is held, at least this long always remains before the train could depart (doors reclose, then a margin). */
// (also long enough that the Flagship's own doors stay open while held: they shut, then the platform doors, before the
// doors-closed margin begins)
const HOLD_REMAIN =
  PLATFORM_SAFETY.closedBeforeDeparture + PLATFORM_SAFETY.slideTime + FLAGSHIP_DOOR_MOTION.beforePlatform + FLAGSHIP_DOOR_MOTION.time + 2;
/** Hold reasons that owe a minimum dwell remainder once released (s): the train leaves no sooner after the player steps off (spec 7). */
export const RELEASE_REMAIN: Readonly<Record<string, number>> = { aboard: 30 };
const SPAWN_DIST = 700;
const REQUEST_SPAWN_DIST = 600;
/** A ticket request that cannot spawn (and is not waiting on a departing train) is dropped after this long (sim s). */
const PENDING_TIMEOUT = 20;
const SIDING_PATHS = ['Y1', 'Y2', 'Y3', 'Y4', 'Y0'] as const;

export interface TrafficOptions {
  /** Length (m) of the train serving platform k (stock kept in the yard keeps the length it was created with). */
  trainLength(k: number): number;
  /** Platform (TRACKS index) allow-list: no train is ever sent to, or appears on, any other platform. */
  activePlatforms: readonly number[];
  /** Cap on simultaneously active trains the director starts. */
  maxActive: number;
  /** false: no yard shunting (trains never go to / come from sidings). */
  yard: boolean;
  /** Platform k holds a dwelling train from t = 0 (nose at the stop, full normal dwell). */
  startDocked?: number;
  /**
   * Timetable ranges (s, uniform [min, max]). dwell: normal dwell; away: gap from a departure's despawn to the next
   * scheduled arrival spawn; approach: spawn-to-stop time of a scheduled arrival (ticket summons still arrive promptly).
   * When `isolatedPlatform` is set, this timetable governs ONLY that platform (leaving the others on classic rhythm).
   * Omitted: the legacy busy-station timings (dwell 25-40 s, arrivals every 8-20 s from 700 m out).
   */
  schedule?: TrafficSchedule;
  /** Optional platform (TRACKS index) running independently on `schedule` with its own reserved slot and timer (the Flagship). */
  isolatedPlatform?: number;
  /** Dwell range [min, max] (s) for non-isolated platforms (defaults to [25, 40] when omitted). */
  classicDwell?: readonly [number, number];
}

export interface TrafficSchedule {
  dwell: readonly [number, number];
  away: readonly [number, number];
  approach: readonly [number, number];
}

/** Dwell range (s) for the outer classic streamliners (Platforms 1–4). */
export const CLASSIC_DWELL: readonly [number, number] = [28, 45];

/** Live station traffic: the Flagship runs independently on F alongside full classic streamliner traffic on T1/T2/T5/T6 + west yard. */
export const stationTrafficOptions = (): TrafficOptions => ({
  trainLength: (k) => (k === FLAGSHIP_TRACK ? flagshipLength() : 154),
  activePlatforms: TRACKS.map((_, i) => i),
  maxActive: 5,
  yard: true,
  schedule: FLAGSHIP_SCHEDULE,
  isolatedPlatform: FLAGSHIP_TRACK,
  classicDwell: CLASSIC_DWELL,
});

export type Kind = 'arrival' | 'dwell' | 'departure' | 'shuntIn' | 'stabled' | 'shuntOut';
export type TPhase = 'cruiseIn' | 'brake' | 'dwell' | 'accel' | 'cruiseOut';

export interface Train {
  id: number;
  /** Length (m) of this train. */
  length: number;
  active: boolean;
  kind: Kind;
  platform: number | null;
  /** Original platform this train serves (retained after platform clears past z > 400 on departure). */
  homePlatform: number | null;
  route: RoutePath | null;
  routeName: string;
  profile: Profile | null;
  /** Seconds into the profile. */
  t: number;
  /** Leader route distance and speed. */
  u: number;
  v: number;
  /** +1: leader is the nose (arrival-type), -1: leader is the tail. */
  orient: 1 | -1;
  dwell: number;
  dwellT: number;
  held: boolean;
  reserved: boolean;
  /** Prepared (reserved) departure route + profile. */
  nextRoute: RoutePath | null;
  nextName: string;
  nextKind: Kind;
  stableT: number;
  stableFor: number;
  /** Sim seconds spent in the current kind. */
  age: number;
  cruise: number;
  /** True until the points on the route are thrown (the train does not move). */
  waiting: boolean;
  /** First reserved piece (pieces behind the rear are not reserved). */
  piece0: number;
  voiceBraked: boolean;
}

export interface TrafficHooks {
  onSpawn?(t: Train): void;
  onDespawn?(t: Train): void;
  onBrake?(t: Train): void;
  onDepart?(t: Train): void;
}

export interface TrackStateOut {
  track: number;
  phase: TPhase | null;
  t: number;
  dwell: number;
  nose: number;
  speed: number;
  held: boolean;
  /** 'arriving' | 'dwelling' | 'departing' | null */
  moving: 'arriving' | 'dwelling' | 'departing' | null;
}

const rand = (rnd: () => number, a: number, b: number): number => a + rnd() * (b - a);

export class Traffic {
  readonly g = network.graph;
  readonly il: Interlocking;
  readonly trains: Train[] = [];
  readonly stats = { spawns: 0, despawns: 0, arrivals: 0, departures: 0, shuntsIn: 0, shuntsOut: 0, blockedArrivals: 0, heldDepartures: 0 };
  time = 0;
  private nextArrival = 6;
  private isolatedNextArrival = 6;
  private lastPlatform = -1;
  private pendingSister: { k: number; age: number } | null = null;
  private pendingIsolated: { k: number; age: number } | null = null;
  private platformPath: number[];
  private firstEdge: number[];
  private lastEdge = new Map<string, number>();
  private farIdx: string[];
  private readonly yardReachable: boolean[];
  /** Sim time already spent for the very first arrival logic. */
  firstArrival = true;

  readonly opts: TrafficOptions;
  private readonly allowed: Set<number>;
  /** Hold reasons per platform (e.g. 'doorway', 'aboard'): the dwelling train never departs while any is set. */
  private readonly holds: Set<string>[];
  /** Trains whose `held` flag was raised by a platform hold (cleared on the first non-held dwell step). */
  private readonly heldByHold = new Set<number>();
  /** Per platform: minimum dwell remainder owed by a just-released hold reason (see RELEASE_REMAIN). */
  private readonly releaseRemain: number[] = [];

  constructor(
    private readonly rnd: () => number = Math.random,
    private readonly hooks: TrafficHooks = {},
    il?: Interlocking,
    opts: TrafficOptions = { trainLength: () => 154, activePlatforms: TRACKS.map((_, i) => i), maxActive: 6, yard: true },
  ) {
    this.opts = opts;
    this.allowed = new Set(opts.activePlatforms);
    this.holds = TRACKS.map(() => new Set<string>());
    this.il = il ?? new Interlocking(network.graph);
    for (let i = 0; i < POOL; i++) this.trains.push(this.blank(i));
    this.platformPath = TRACKS.map((t) => this.g.indexOfPath(t.id));
    this.firstEdge = this.platformPath.map((pi) => this.g.pathEdges[pi]![0]!);
    for (const d of this.g.paths) {
      const pi = this.g.indexOfPath(d.id);
      const es = this.g.pathEdges[pi]!;
      this.lastEdge.set(d.id, es[es.length - 1]!);
    }
    this.farIdx = network.farPaths.slice();
    this.yardReachable = TRACKS.map((_, k) =>
      k !== opts.isolatedPlatform && SIDING_PATHS.some((sid) => this.shuntInRoute(k, sid, 0) !== null),
    );
    if (opts.startDocked !== undefined) this.startDock(opts.startDocked);
  }

  private hasIsolated(): boolean {
    return this.opts.isolatedPlatform !== undefined && this.allowed.has(this.opts.isolatedPlatform);
  }

  private isIsolatedPlatform(k: number | null): boolean {
    return k !== null && k === this.opts.isolatedPlatform;
  }

  private isIsolatedTrain(tr: Train): boolean {
    return this.opts.isolatedPlatform !== undefined && tr.homePlatform === this.opts.isolatedPlatform;
  }

  private usesSchedule(k: number): boolean {
    if (!this.opts.schedule) return false;
    return this.opts.isolatedPlatform === undefined || k === this.opts.isolatedPlatform;
  }

  /** A fresh normal dwell (s). */
  private newDwell(k: number): number {
    if (this.usesSchedule(k)) {
      const d = this.opts.schedule!.dwell;
      return rand(this.rnd, d[0], d[1]);
    }
    const cd = this.opts.classicDwell;
    return cd ? rand(this.rnd, cd[0], cd[1]) : rand(this.rnd, 25, 40);
  }

  /** Dwell of a train summoned by a ticket: at least RESERVED_DWELL, a full timetabled dwell when it has a timetable. */
  private summonDwell(k: number): number {
    return this.usesSchedule(k) ? Math.max(RESERVED_DWELL, this.newDwell(k)) : RESERVED_DWELL;
  }

  /** Length of the train that serves platform k. */
  private lengthFor(k: number): number {
    return this.opts.trainLength(k);
  }

  private blank(id: number): Train {
    return {
      id,
      length: 0,
      active: false,
      kind: 'arrival',
      platform: null,
      homePlatform: null,
      route: null,
      routeName: '',
      profile: null,
      t: 0,
      u: 0,
      v: 0,
      orient: 1,
      dwell: 30,
      dwellT: 0,
      held: false,
      reserved: false,
      nextRoute: null,
      nextName: '',
      nextKind: 'departure',
      stableT: 0,
      stableFor: 50,
      age: 0,
      cruise: 22,
      waiting: false,
      piece0: 0,
      voiceBraked: false,
    };
  }

  // -------------------------------------------------------------------------------------------- routes
  private makeRoute(steps: Step[], sStart: number, sEnd: number): RoutePath {
    return new RP(this.g, steps, sStart, sEnd);
  }

  /** Arrival route: far path end -> platform k (nose stop). */
  arrivalRoute(far: string, k: number, jitter = 0.35): RoutePath | null {
    const fe = this.lastEdge.get(far)!;
    const steps = this.g.findRoute({ edge: fe, dir: -1 }, { edge: this.firstEdge[k]!, dir: -1 }, this.rnd, jitter);
    if (!steps) return null;
    const farLen = this.g.paths[this.g.indexOfPath(far)]!.path.length;
    return this.makeRoute(steps, farLen, platformStopS(k));
  }
  /** Departure route: platform k -> far path end. */
  departureRoute(k: number, far: string, jitter = 0.35): RoutePath | null {
    const fe = this.lastEdge.get(far)!;
    const steps = this.g.findRoute({ edge: this.firstEdge[k]!, dir: 1 }, { edge: fe, dir: 1 }, this.rnd, jitter);
    if (!steps) return null;
    return this.makeRoute(steps, 0, this.g.paths[this.g.indexOfPath(far)]!.path.length);
  }
  shuntInRoute(k: number, siding: string, jitter = 0.35): RoutePath | null {
    const fe = this.lastEdge.get(siding)!;
    const steps = this.g.findRoute({ edge: this.firstEdge[k]!, dir: 1 }, { edge: fe, dir: 1 }, this.rnd, jitter);
    if (!steps) return null;
    return this.makeRoute(steps, 0, this.g.paths[this.g.indexOfPath(siding)]!.path.length - 2.5);
  }
  shuntOutRoute(siding: string, k: number, jitter = 0.35): RoutePath | null {
    const fe = this.lastEdge.get(siding)!;
    const steps = this.g.findRoute({ edge: fe, dir: -1 }, { edge: this.firstEdge[k]!, dir: -1 }, this.rnd, jitter);
    if (!steps) return null;
    return this.makeRoute(steps, this.g.paths[this.g.indexOfPath(siding)]!.path.length, platformStopS(k));
  }

  private limits(route: RoutePath, cruise: number, length: number): LimitInterval[] {
    const out: LimitInterval[] = [];
    let cur: LimitInterval | null = null;
    for (let u = 0; u <= route.length + 4; u += 4) {
      const lim = route.limitAt(Math.min(u, route.length));
      if (lim < cruise - 1e-6) {
        if (cur && Math.abs(cur.v - lim) < 1e-6) cur.u1 = u + 4;
        else {
          cur = { u0: u, u1: u + 4, v: lim };
          out.push(cur);
        }
      } else cur = null;
    }
    // the whole train must obey: extend by the train length
    for (const l of out) l.u1 += length;
    // zones start where the leader's own position enters (u0 is exact to 4 m: pull earlier by 4 m for safety)
    for (const l of out) l.u0 = Math.max(0, l.u0 - 4);
    return out;
  }

  /** One-edge route used to place a stabled train: u = 0 at the buffer, increasing toward the toe. */
  private stub(siding: string): RoutePath {
    const e = this.lastEdge.get(siding)!;
    const ed = this.g.edges[e]!;
    return this.makeRoute([{ edge: e, dir: -1 }], ed.s1, ed.s0);
  }

  // -------------------------------------------------------------------------------------------- spawn helpers
  private freeSlot(): Train | null {
    return this.trains.find((x) => !x.active) ?? null;
  }
  setNextArrival(t: number): void {
    this.nextArrival = t;
  }
  activeCount(): number {
    return this.trains.filter((x) => x.active).length;
  }
  private platformBusy(k: number): boolean {
    return this.trains.some((x) => x.active && x.platform === k);
  }
  freePlatforms(): number[] {
    return TRACKS.map((_, i) => i).filter((i) => this.allowed.has(i) && !this.platformBusy(i));
  }
  stabledCount(): number {
    return this.trains.filter((x) => x.active && x.kind === 'stabled').length;
  }

  private activate(tr: Train, kind: Kind, length: number): void {
    tr.length = length;
    tr.active = true;
    tr.kind = kind;
    tr.age = 0;
    tr.held = false;
    tr.reserved = false;
    tr.nextRoute = null;
    tr.voiceBraked = false;
    tr.cruise = rand(this.rnd, 21, 23.5);
    this.stats.spawns++;
    this.hooks.onSpawn?.(tr);
  }

  private deactivate(tr: Train): void {
    // timetable: the next scheduled arrival appears `away` seconds after a departure leaves the world
    const away = this.opts.schedule?.away;
    if (away && tr.kind === 'departure') {
      if (this.opts.isolatedPlatform !== undefined) {
        if (this.isIsolatedTrain(tr)) this.isolatedNextArrival = Math.max(this.isolatedNextArrival, rand(this.rnd, away[0], away[1]));
      } else {
        this.nextArrival = Math.max(this.nextArrival, rand(this.rnd, away[0], away[1]));
      }
    }
    this.il.releaseAll(tr.id);
    this.heldByHold.delete(tr.id);
    tr.active = false;
    tr.platform = null;
    tr.route = null;
    tr.profile = null;
    this.stats.despawns++;
    this.hooks.onDespawn?.(tr);
    tr.homePlatform = null;
    tr.routeName = '';
  }

  /** Try to set up a new arrival to platform k. Returns the train or null. */
  spawnArrival(k: number, opts: { far?: string; spawnDist?: number; noseZ?: number; dwell?: number; reserved?: boolean; force?: boolean } = {}): Train | null {
    const tr = this.freeSlot();
    if (!tr) return null;
    const isolated = this.isIsolatedPlatform(k);
    if (!opts.force && !isolated) {
      const cap = this.hasIsolated() ? Math.max(0, this.opts.maxActive - 1) : this.opts.maxActive;
      const count = this.hasIsolated() ? this.trains.filter((x) => x.active && !this.isIsolatedTrain(x)).length : this.activeCount();
      if (count >= cap) return null;
    }
    if (!this.allowed.has(k) || this.platformBusy(k)) return null;
    const length = this.lengthFor(k);
    const fars = opts.far ? [opts.far] : this.shuffled(this.farIdx);
    for (const far of fars.slice(0, 6)) {
      const route = this.arrivalRoute(far, k);
      if (!route) continue;
      const uEnd = route.length;
      const cruise = rand(this.rnd, 21, 23.5);
      const lim = this.limits(route, cruise, length);
      const prof = buildProfile(length + 2, cruise, uEnd, 0, cruise, lim);
      let u0 = Math.max(length + 2, uEnd - (opts.spawnDist ?? SPAWN_DIST));
      const approach = this.usesSchedule(k) ? this.opts.schedule?.approach : undefined;
      if (approach && opts.spawnDist === undefined && opts.noseZ === undefined) {
        // scheduled arrival: start where the remaining profile takes the timetabled approach time
        const want = rand(this.rnd, approach[0], approach[1]);
        u0 = prof.at(Math.max(0, prof.duration - want))[0];
      }
      if (opts.noseZ !== undefined) {
        // find the leader distance whose nose z matches
        let best = u0;
        let bd = 1e9;
        for (let u = length + 2; u <= uEnd; u += 1) {
          const dz = Math.abs(route.outwardPose(u).z - opts.noseZ);
          if (dz < bd) {
            bd = dz;
            best = u;
          }
        }
        u0 = best;
      }
      const startPiece = route.pieceIndex(Math.max(0, u0 - length));
      if (!this.il.reserve(tr.id, route, startPiece)) continue;
      tr.platform = k;
      tr.homePlatform = k;
      tr.routeName = `${far}>${TRACKS[k]!.id}`;
      this.activate(tr, 'arrival', length);
      tr.dwell = opts.dwell ?? this.newDwell(k);
      tr.dwellT = 0;
      tr.reserved = !!opts.reserved;
      tr.cruise = cruise;
      tr.route = route;
      tr.orient = 1;
      tr.profile = prof;
      tr.t = prof.timeAtU(u0);
      const [u, v] = prof.at(tr.t);
      tr.u = u;
      tr.v = v;
      tr.waiting = true;
      tr.piece0 = startPiece;
      tr.age = 0;
      if (!isolated) this.lastPlatform = k;
      this.stats.arrivals++;
      return tr;
    }
    return null;
  }

  private shuffled<T>(a: readonly T[]): T[] {
    const o = a.slice();
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [o[i], o[j]] = [o[j]!, o[i]!];
    }
    return o;
  }

  /** Put a stocked train in a siding (boot-time yard population / tests). */
  stable(siding: string, stableFor = 40): Train | null {
    const tr = this.freeSlot();
    if (!tr) return null;
    const pi = this.g.indexOfPath(siding);
    const edge = this.lastEdge.get(siding)!;
    if (this.il.edgeOwner[edge] !== -1) return null;
    void pi;
    // route from the buffer (u = 0 at the buffer end, outward-reversed) with the nose standing at u = 2.5 + L
    const route = this.stub(siding);
    this.il.edgeOwner[edge] = tr.id;
    const sisterFallback = this.opts.activePlatforms.find((p) => !this.isIsolatedPlatform(p)) ?? this.opts.activePlatforms[0] ?? 0;
    tr.platform = null;
    tr.homePlatform = null;
    tr.routeName = `${siding}`;
    this.activate(tr, 'stabled', this.lengthFor(sisterFallback));
    tr.route = route;
    tr.orient = 1;
    tr.u = 2.5 + tr.length;
    tr.v = 0;
    tr.profile = null;
    tr.stableT = 0;
    tr.stableFor = stableFor;
    return tr;
  }

  // -------------------------------------------------------------------------------------------- tickets
  trainOnPlatform(k: number): Train | null {
    return this.trains.find((x) => x.active && x.platform === k) ?? null;
  }
  requestTrain(k: number): boolean {
    if (!this.allowed.has(k)) return false;
    const iso = this.isIsolatedPlatform(k);
    // Keep Flagship and classic ticket reservations independent of each other.
    for (const s of this.trains) {
      if (s.reserved && s.platform !== k && this.isIsolatedPlatform(s.platform) === iso) s.reserved = false;
    }
    const tr = this.trainOnPlatform(k);
    if (tr) {
      if (tr.kind === 'dwell') {
        tr.reserved = true;
        const keep = tr.nextRoute && tr.dwellT >= tr.dwell - DEPART_LEAD;
        if (!keep) tr.dwell = Math.max(tr.dwell, tr.dwellT + RESERVED_DWELL);
        else return true; // already committed to leave
        return true;
      }
      if (tr.kind === 'arrival' || tr.kind === 'shuntOut') {
        tr.reserved = true;
        // a timetabled dwell is never cut short by a ticket; without a timetable the reserved dwell applies
        tr.dwell = this.usesSchedule(k) ? Math.max(tr.dwell, RESERVED_DWELL) : RESERVED_DWELL;
        // bring a distant train closer (invisible in the haze) so it arrives promptly
        if (tr.profile && tr.route) {
          const target = tr.route.length - REQUEST_SPAWN_DIST;
          if (tr.u < target) {
            tr.t = Math.max(tr.t, tr.profile.timeAtU(target));
          }
        }
        return true;
      }
      return false;
    }
    if (this.isIsolatedPlatform(k)) this.pendingIsolated = { k, age: 0 };
    else this.pendingSister = { k, age: 0 };
    this.tryPending(0);
    return true;
  }
  private tryPending(dt: number): void {
    this.tryPendingSlot(true, dt);
    this.tryPendingSlot(false, dt);
  }
  private tryPendingSlot(iso: boolean, dt: number): void {
    const req = iso ? this.pendingIsolated : this.pendingSister;
    if (!req) return;
    const clear = (): void => {
      if (iso) this.pendingIsolated = null;
      else this.pendingSister = null;
    };
    const k = req.k;
    req.age += dt;
    if (this.platformBusy(k)) {
      clear();
      return;
    }
    // make room: if the pool / active cap blocks, recycle a far departing train from the same group
    let tr = this.spawnArrival(k, { spawnDist: REQUEST_SPAWN_DIST, dwell: this.summonDwell(k), reserved: true, force: this.activeCount() < POOL });
    if (!tr) {
      const victim = this.trains.find(
        (x) => x.active && x.kind === 'departure' && this.isIsolatedTrain(x) === iso && x.u > (x.route?.length ?? 0) * 0.5 && !this.visibleNear(x),
      );
      if (victim) {
        this.deactivate(victim);
        tr = this.spawnArrival(k, { spawnDist: REQUEST_SPAWN_DIST, dwell: this.summonDwell(k), reserved: true, force: true });
      }
    }
    if (tr) clear();
    else {
      // Keep the request while a departing train on the same group still holds the line; otherwise give up after PENDING_TIMEOUT.
      const departing = this.trains.some((x) => x.active && this.isIsolatedTrain(x) === iso && (x.kind === 'departure' || x.kind === 'shuntIn'));
      if (!departing && req.age > PENDING_TIMEOUT) clear();
    }
  }
  private visibleNear(x: Train): boolean {
    if (!x.route) return false;
    const p = x.route.outwardPose(x.u);
    return p.z < 900;
  }

  // -------------------------------------------------------------------------------------------- queries
  noseZ(tr: Train): number {
    if (!tr.route) return 0;
    const un = tr.orient > 0 ? tr.u : tr.u - tr.length;
    return tr.route.outwardPose(un).z;
  }

  phaseOf(tr: Train): TPhase {
    if (tr.kind === 'dwell') return 'dwell';
    if (tr.kind === 'arrival' || tr.kind === 'shuntOut') return tr.profile && tr.t >= tr.profile.finalBrakeStart() ? 'brake' : 'cruiseIn';
    if (tr.kind === 'departure' || tr.kind === 'shuntIn') return tr.profile && tr.t < tr.profile.firstRampEnd() ? 'accel' : 'cruiseOut';
    return 'dwell';
  }

  // -------------------------------------------------------------------------------------------- update
  update(dt: number): void {
    this.time += dt;
    this.il.update(dt);
    for (const tr of this.trains) if (tr.active) this.step(tr, dt);
    this.tryPending(dt);
    this.direct(dt);
  }

  private directIsolated(dt: number): void {
    if (!this.hasIsolated()) return;
    const iso = this.opts.isolatedPlatform!;
    if (this.trains.some((x) => x.active && this.isIsolatedTrain(x))) return;
    this.isolatedNextArrival -= dt;
    if (this.isolatedNextArrival > 0) return;
    if (this.spawnArrival(iso)) {
      this.isolatedNextArrival = 6;
    } else {
      this.stats.blockedArrivals++;
      this.isolatedNextArrival = 3;
    }
  }

  private direct(dt: number): void {
    this.directIsolated(dt);
    this.nextArrival -= dt;
    if (this.nextArrival > 0) return;
    const hasIso = this.hasIsolated();
    const freeAll = this.freePlatforms().filter((k) => !hasIso || k !== this.opts.isolatedPlatform);
    const activeNonIso = hasIso ? this.trains.filter((x) => x.active && !this.isIsolatedTrain(x)).length : this.activeCount();
    const cap = hasIso ? Math.max(0, this.opts.maxActive - 1) : this.opts.maxActive;
    // yard stock leaves for a reachable platform now and then
    const stabled = this.trains.filter((x) => x.active && x.kind === 'stabled' && x.stableT >= x.stableFor);
    const free = freeAll.filter((k) => k !== this.lastPlatform);
    const pool = free.length > 0 ? free : freeAll;
    if (activeNonIso >= cap || pool.length === 0) {
      this.nextArrival = 4;
      return;
    }
    const k = pool[Math.floor(this.rnd() * pool.length)]!;
    if (this.opts.yard && stabled.length > 0 && this.rnd() < 0.7) {
      const tr = stabled[0]!;
      const sid = tr.routeName;
      for (const kk of this.shuffled(pool)) {
        const route = this.shuntOutRoute(sid, kk);
        if (!route || !this.il.reserve(tr.id, route, 0)) continue;
        this.il.edgeOwner[this.lastEdge.get(sid)!] = tr.id;
        tr.platform = kk;
        tr.homePlatform = kk;
        tr.dwell = this.newDwell(kk);
        tr.dwellT = 0;
        tr.cruise = rand(this.rnd, 21, 23.5);
        const lim = this.limits(route, tr.cruise, tr.length);
        tr.route = route;
        tr.routeName = `${sid}>${TRACKS[kk]!.id}`;
        tr.kind = 'shuntOut';
        tr.orient = 1;
        tr.profile = buildProfile(2.5 + tr.length, 0, route.length, 0, tr.cruise, lim);
        tr.t = 0;
        tr.u = 2.5 + tr.length;
        tr.v = 0;
        tr.waiting = true;
        tr.piece0 = 0;
        this.stats.shuntsOut++;
        this.hooks.onDepart?.(tr);
        this.nextArrival = rand(this.rnd, 8, 20);
        return;
      }
    }
    const t = this.spawnArrival(k);
    if (t) this.nextArrival = rand(this.rnd, 8, 20);
    else {
      this.stats.blockedArrivals++;
      this.nextArrival = 3;
    }
  }

  private step(tr: Train, dt: number): void {
    tr.age += dt;
    switch (tr.kind) {
      case 'arrival':
      case 'shuntOut': {
        this.advance(tr, dt);
        if (tr.profile && tr.t >= tr.profile.duration) {
          tr.kind = 'dwell';
          tr.dwellT = 0;
          tr.u = tr.route!.length;
          tr.v = 0;
          tr.age = 0;
          this.dockClaim(tr);
          tr.profile = null;
        } else if (tr.profile && !tr.voiceBraked && tr.t >= tr.profile.finalBrakeStart()) {
          tr.voiceBraked = true;
          this.hooks.onBrake?.(tr);
        }
        break;
      }
      case 'dwell': {
        tr.dwellT += dt;
        this.stepDwell(tr);
        break;
      }
      case 'departure':
      case 'shuntIn': {
        this.advance(tr, dt);
        if (tr.platform !== null && this.noseZ(tr) > 400) tr.platform = null;
        if (tr.kind === 'departure' && tr.u > 400 && this.hidden(tr)) {
          this.deactivate(tr);
          break;
        }
        if (tr.profile && tr.t >= tr.profile.duration) {
          if (tr.kind === 'departure') this.deactivate(tr);
          else {
            // park in the siding: hold only the siding edge
            const edge = tr.route!.pieces[tr.route!.pieces.length - 1]!.edge;
            this.il.releaseExcept(tr.id, edge);
            this.il.edgeOwner[edge] = tr.id;
            tr.kind = 'stabled';
            tr.platform = null;
            tr.homePlatform = null;
            tr.stableT = 0;
            tr.stableFor = rand(this.rnd, 35, 75);
            tr.routeName = tr.routeName.split('>')[1] ?? tr.routeName;
            // convert to the shuntOut orientation: nose stands at u = 2.5 + L on the reversed siding route
            const sid = tr.routeName;
            tr.route = this.stub(sid);
            tr.orient = 1;
            tr.u = 2.5 + tr.length;
            tr.v = 0;
            tr.profile = null;
          }
        }
        break;
      }
      case 'stabled':
        tr.stableT += dt;
        break;
    }
  }

  /** Both ends of the train are far enough away (fog) to remove it. */
  private hidden(tr: Train): boolean {
    if (!tr.route) return false;
    const a = tr.route.outwardPose(tr.u - tr.length);
    return Math.hypot(a.x, a.z - 300) > 900;
  }

  private advance(tr: Train, dt: number): void {
    if (!tr.profile || !tr.route) return;
    if (tr.waiting) {
      if (!this.il.pointsReady(tr.route, tr.piece0)) {
        tr.v = 0;
        return;
      }
      tr.waiting = false;
    }
    tr.t += dt;
    const [u, v] = tr.profile.at(tr.t);
    tr.u = Math.min(u, tr.profile.uEnd + 400);
    tr.v = v;
    this.il.releaseBehind(tr.id, tr.u - tr.length);
  }

  /**
   * Docked: the train owns the platform edge plus every edge / node its body still covers, or cleared by less than
   * CLEAR_MARGIN (the same rule as the progressive release behind a moving train: a train longer than the platform
   * edge stands across the throat points, which stay locked); everything else is released.
   */
  private dockClaim(tr: Train): { edges: number[]; nodes: number[] } {
    const first = this.firstEdge[tr.platform!]!;
    const route = tr.route!;
    const rear = Math.max(0, route.length - tr.length);
    const edges: number[] = [];
    const nodes: number[] = [];
    for (const pc of route.pieces) {
      if (pc.u1 > rear - CLEAR_MARGIN && pc.u0 < route.length - 0.01) edges.push(pc.edge);
      if (pc.nodeEnd >= 0 && pc.u1 > rear - CLEAR_MARGIN && pc.u1 <= route.length + 0.01) nodes.push(pc.nodeEnd);
    }
    this.il.releaseExcept(tr.id, first, { edges, nodes });
    this.il.edgeOwner[first] = tr.id;
    return { edges, nodes };
  }

  /** Boot-time helper: dock a train directly on platform k (nose at the stop, full normal dwell). */
  startDockPlatform(k: number): Train | null {
    return this.startDock(k);
  }

  /** Boot-time: a dwelling train stands on platform k (nose at the stop) with a full normal dwell. */
  private startDock(k: number): Train | null {
    const tr = this.freeSlot();
    if (!tr || !this.allowed.has(k)) {
      console.warn(`traffic.startDock: cannot dock on platform ${TRACKS[k]?.id ?? k} (${tr ? 'not in activePlatforms' : 'no free train'})`);
      return null;
    }
    const length = this.lengthFor(k);
    for (const far of this.shuffled(this.farIdx)) {
      const route = this.arrivalRoute(far, k);
      if (!route) continue;
      // own what the body covers plus CLEAR_MARGIN behind the rear, as a train that had just arrived would
      if (!this.il.reserve(tr.id, route, route.pieceIndex(Math.max(0, route.length - length - CLEAR_MARGIN)))) continue;
      tr.platform = k;
      tr.homePlatform = k;
      tr.routeName = `${far}>${TRACKS[k]!.id}`;
      this.activate(tr, 'dwell', length);
      tr.dwell = this.newDwell(k);
      tr.dwellT = 0;
      tr.route = route;
      tr.orient = 1;
      tr.profile = null;
      tr.u = route.length;
      tr.v = 0;
      tr.waiting = false;
      tr.age = 0;
      if (!this.isIsolatedPlatform(k)) this.lastPlatform = k;
      this.stats.arrivals++;
      const claimed = this.dockClaim(tr);
      // the train is already standing there: its points are in position at boot (no blades moving under it)
      for (const n of claimed.nodes) this.il.points[n]!.pos = this.il.points[n]!.target;
      return tr;
    }
    console.warn(`traffic.startDock: no free arrival route to platform ${TRACKS[k]!.id}; nothing docked`);
    return null;
  }

  /**
   * Hold platform k for `reason` (e.g. 'doorway', 'aboard'): while ANY reason is set, the train dwelling there never
   * starts departing (its dwell extends and no departure route is reserved). Clearing the last reason resumes the normal
   * countdown with at least doors-closed + 2 s still to run. Reasons are independent: clearing one leaves the others.
   */
  setHold(k: number, reason: string, on: boolean): void {
    const h = this.holds[k];
    if (!h) return;
    if (on) h.add(reason);
    else if (h.delete(reason)) {
      // spec 7: after the player steps off, the train leaves no sooner than RELEASE_REMAIN[reason] s later
      const r = RELEASE_REMAIN[reason];
      if (r !== undefined) this.releaseRemain[k] = Math.max(this.releaseRemain[k] ?? 0, r);
    }
  }
  isHeld(k: number): boolean {
    return (this.holds[k]?.size ?? 0) > 0;
  }
  /** Active hold reasons on platform k (copy). */
  holdReasons(k: number): string[] {
    return [...(this.holds[k] ?? [])];
  }

  /** A departure route is compatible when it does not throw points the standing body (a long train) sits on. */
  private compatibleWithBody(tr: Train, route: RoutePath): boolean {
    for (const pc of route.pieces) {
      if (pc.nodeEnd >= 0 && pc.state >= 0 && this.il.nodeOwner[pc.nodeEnd] === tr.id && this.il.points[pc.nodeEnd]!.target !== pc.state) return false;
    }
    return true;
  }

  private stepDwell(tr: Train): void {
    const k = tr.platform!;
    if (this.isHeld(k)) {
      // held: no departure route may stay reserved; the dwell keeps at least HOLD_REMAIN ahead
      if (tr.nextRoute) {
        tr.nextRoute = null;
        this.dockClaim(tr);
      }
      tr.dwell = Math.max(tr.dwell, tr.dwellT + HOLD_REMAIN);
      tr.held = true;
      this.heldByHold.add(tr.id);
      return;
    }
    // first step after a hold is released: the hold's flag goes (a blocked route below may raise it again)
    if (this.heldByHold.delete(tr.id)) tr.held = false;
    // a released reason with a minimum remainder ('aboard': 30 s): the dwell runs at least that long from now; a
    // departure route already reserved for an earlier end is given back (it is reserved again DEPART_LEAD before)
    const rem = this.releaseRemain[k] ?? 0;
    if (rem > 0) {
      this.releaseRemain[k] = 0;
      if (tr.dwell < tr.dwellT + rem) {
        tr.dwell = tr.dwellT + rem;
        if (tr.nextRoute) {
          tr.nextRoute = null;
          this.dockClaim(tr);
        }
      }
    }
    if (!tr.nextRoute && tr.dwellT >= tr.dwell - DEPART_LEAD) {
      // choose a destination and reserve the route; if blocked, extend the dwell and retry
      const toYard = this.opts.yard && this.yardReachable[k] && this.stabledCount() < 2 && this.rnd() < 0.35;
      let found = false;
      const tryRoute = (route: RoutePath | null, name: string, kind: Kind): boolean => {
        if (!route || !this.compatibleWithBody(tr, route)) return false;
        const sp = route.pieceIndex(0);
        if (!this.il.reserve(tr.id, route, sp)) return false;
        this.il.edgeOwner[this.firstEdge[k]!] = tr.id;
        tr.nextRoute = route;
        tr.nextName = name;
        tr.nextKind = kind;
        return true;
      };
      if (toYard) {
        for (const sid of this.shuffled(SIDING_PATHS)) {
          if (this.il.edgeOwner[this.lastEdge.get(sid)!] !== -1) continue;
          if (tryRoute(this.shuntInRoute(k, sid), `${TRACKS[k]!.id}>${sid}`, 'shuntIn')) {
            found = true;
            break;
          }
        }
      }
      if (!found) {
        for (const far of this.shuffled(this.farIdx)) {
          if (tryRoute(this.departureRoute(k, far), `${TRACKS[k]!.id}>${far}`, 'departure')) {
            found = true;
            break;
          }
        }
      }
      if (!found) {
        tr.dwell = Math.max(tr.dwell, tr.dwellT + 3);
        if (!tr.held) this.stats.heldDepartures++;
        tr.held = true;
        return;
      }
      tr.held = false; // route set: no longer held for a blocked route
    }
    if (tr.nextRoute && tr.dwellT >= tr.dwell && this.il.pointsReady(tr.nextRoute)) {
      const route = tr.nextRoute;
      tr.nextRoute = null;
      tr.held = false;
      const kind = tr.nextKind;
      tr.reserved = false;
      tr.cruise = rand(this.rnd, 21, 23.5);
      const uEnd = route.length;
      const lim = this.limits(route, tr.cruise, tr.length);
      const depU0 = platformStopS(k) + tr.length;
      tr.route = route;
      tr.routeName = tr.nextName;
      tr.kind = kind;
      tr.orient = -1;
      tr.profile = buildProfile(depU0, 0, uEnd, kind === 'departure' ? tr.cruise : 0, tr.cruise, lim);
      tr.t = 0;
      tr.u = depU0;
      tr.v = 0;
      tr.waiting = false;
      tr.piece0 = 0;
      tr.age = 0;
      if (kind === 'departure') this.stats.departures++;
      else this.stats.shuntsIn++;
      this.hooks.onDepart?.(tr);
    }
  }

  /** Per-platform state for the platform systems (doors, edge light, signals). */
  trackStates(out: TrackStateOut[]): TrackStateOut[] {
    for (const st of out) {
      st.phase = null;
      st.t = st.dwell = st.nose = st.speed = 0;
      st.held = false;
      st.moving = null;
    }
    for (const tr of this.trains) {
      if (!tr.active || tr.platform === null) continue;
      const st = out[tr.platform];
      if (!st) continue;
      st.phase = this.phaseOf(tr);
      st.t = tr.kind === 'dwell' ? tr.dwellT : tr.profile ? Math.max(0, tr.t - (st.phase === 'brake' ? tr.profile.finalBrakeStart() : 0)) : 0;
      st.dwell = tr.dwell;
      st.nose = this.noseZ(tr);
      st.speed = tr.v;
      st.held = tr.held;
      st.moving = tr.kind === 'dwell' ? 'dwelling' : tr.kind === 'arrival' || tr.kind === 'shuntOut' ? 'arriving' : 'departing';
    }
    return out;
  }

  /** Test helper: world z where the dwelling train's nose is (should be RAIL.trainStopNoseZ). */
  static readonly stopZ = RAIL.trainStopNoseZ;
  static readonly cruiseSpeed = V_CRUISE;
}
