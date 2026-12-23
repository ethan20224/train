// Shelter drill (spec 7.10): station-wide state machine. Pure (no three.js, no DOM).
// idle -> horn -> trainsIn -> sealing -> sealed, and back: unsealing -> resuming -> idle.
// The owner updates the timetable and this machine with the same sim dt; this only tells the timetable to hold or release.
import type { Timetable } from './timetable';

export const DRILL = {
  horn: 6,          // s, one long deep horn
  trainsInCap: 60,  // s, longest wait for the last trains before sealing starts
  seal: 38,         // s of sealing motion (hall, sky, tunnels, then light, air and rooms)
  /** The amber shift starts with the horn and keeps easing in while the last trains arrive (time constant, level it eases to), then completes with the seal. */
  amberTau: 14, amberWait: 0.5,
  amberFade: 8,     // s back to normal light after an abort
  resume: 6,        // s, held trains close their doors (1.5 s) and pull out (3 s later)
} as const;

/**
 * [from, to] on the 0..DRILL.seal sealing clock, from the top down: the cap under the hall, the iris across the sky and the hatches beside it, the
 * tunnels; then the emergency lamps and the filtered air; then the hidden doors and lockers, the cots and the baths.
 */
export const DRILL_STAGES = {
  hallCap01: [0, 7],
  skyIris01: [7, 21],
  hatches01: [9, 18],
  tunnelDoor01: [21, 27],
  blastDoors01: [21, 29.5],
  lamps01: [29.5, 34],
  air01: [29.5, 34],
  hiddenDoors01: [29.5, 33],
  lockers01: [30, 34],
  bathsReserve01: [34, 38],
  cots01: [34, 37.5],
} as const;
type Stage = keyof typeof DRILL_STAGES;

/** What has to be out of the way before a closure moves (the machine waits, nothing ever closes on a rider or a train). */
export interface SealClear {
  /** The Sinking Floor is below the hall cap. */
  readonly hall: boolean;
  /** The Sinking Floor, both lift cabins and the funicular are under the sky, and nobody stands on F4 where the iris shuts. */
  readonly sky: boolean;
  /** Nobody stands in the line of the service way's blast door, and its wicket is shut (both ways: the leaf carries the wicket). */
  readonly tunnel: boolean;
}
const ALL_CLEAR: SealClear = { hall: true, sky: true, tunnel: true };

export type DrillPhase = 'idle' | 'horn' | 'trainsIn' | 'sealing' | 'sealed' | 'unsealing' | 'resuming';
export interface DrillState {
  readonly phase: DrillPhase;
  /** Seconds in the current phase. */
  readonly t: number;
  /** Horn loudness envelope: non-zero only in the horn phase. */
  readonly horn01: number;
  /** Station light shift to amber. */
  readonly amber01: number;
  /** Cap under the Grand Hall's floor. */
  readonly hallCap01: number;
  /** Petals across the sky hole, with the cuffs and sleeves they close on. */
  readonly skyIris01: number;
  /** Funicular slot and lift tubes. */
  readonly hatches01: number;
  /** Blast door of the old service way. */
  readonly tunnelDoor01: number;
  /** Emergency lights and hanging work lamps. */
  readonly lamps01: number;
  /** Air plant: outside air (0) to filtered (1). */
  readonly air01: number;
  /** 0 open .. 1 closed; moves towards closed only while the portal mouths are clear. */
  readonly blastDoors01: number;
  readonly hiddenDoors01: number;
  readonly lockers01: number;
  readonly cots01: number;
  readonly bathsReserve01: number;
}
export interface Drill {
  update(dt: number): void;
  /** Flip the gallery switch. Mid-transition it reverses from the current position. */
  toggle(): void;
  state(): DrillState;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function createDrill(timetable: Pick<Timetable, 'setDrill' | 'drillState' | 'trains'>, clear: () => SealClear = () => ALL_CLEAR): Drill {
  let phase: DrillPhase = 'idle';
  let t = 0;
  let clock = 0; // sealing clock 0..DRILL.seal, run forwards to seal and backwards to unseal
  let amber = 0;
  let easing = 0; // seconds of continuous amber ease-in, for a soft start
  const go = (next: DrillPhase): void => { phase = next; t = 0; };
  const release = (): void => { timetable.setDrill(false); go('resuming'); };

  const allParked = (): boolean => {
    const ids = Object.values(timetable.drillState().parked);
    const trains = timetable.trains();
    return ids.every((id) => trains.some((x) => x.id === id && x.phase === 'stopped' && x.doors01 >= 1));
  };

  /** Runs the sealing clock on (1) or back (-1), up to the first closure that cannot move yet. */
  const run = (dir: 1 | -1, dt: number): void => {
    const c = clear();
    let to = clock + dir * dt;
    const wait = (k: Stage, isClear: boolean): void => {
      const [from, end] = DRILL_STAGES[k];
      if (isClear) return;
      if (dir > 0 && clock < end) to = Math.min(to, Math.max(clock, from));
      if (dir < 0 && clock > from) to = Math.max(to, Math.min(clock, end));
    };
    wait('tunnelDoor01', c.tunnel);
    if (dir > 0) {
      wait('hallCap01', c.hall);
      wait('skyIris01', c.sky);
      wait('hatches01', c.sky);
      wait('blastDoors01', timetable.drillState().mouthsClear); // nothing closes while a train is in, or still due through, a portal mouth
    }
    clock = Math.min(DRILL.seal, Math.max(0, to));
  };

  return {
    update(dt) {
      if (dt <= 0 || phase === 'idle' || phase === 'sealed') { if (dt > 0) t += dt; return; }
      t += dt;
      if (phase === 'horn' || phase === 'trainsIn') {
        easing += dt;
        amber += Math.max(0, DRILL.amberWait - amber) * (1 - Math.exp((-dt / DRILL.amberTau) * Math.min(1, easing / 2)));
      } else easing = 0;
      if (phase === 'horn') {
        if (t >= DRILL.horn) go('trainsIn');
      } else if (phase === 'trainsIn') {
        if (t >= DRILL.trainsInCap || allParked()) go('sealing');
      } else if (phase === 'sealing') {
        amber = clamp01(amber + dt / DRILL.seal);
        run(1, dt);
        if (clock >= DRILL.seal && amber >= 1) go('sealed');
      } else if (phase === 'unsealing') {
        amber = clamp01(amber - dt / DRILL.seal);
        run(-1, dt);
        if (clock === 0 && amber === 0) release();
      } else {
        amber = clamp01(amber - dt / DRILL.amberFade);
        if (t >= DRILL.resume && amber === 0) go('idle');
      }
    },
    toggle() {
      if (phase === 'idle' || phase === 'resuming') { timetable.setDrill(true); go('horn'); }
      else if (phase === 'horn' || phase === 'trainsIn') release(); // nothing has moved yet
      else if (phase === 'sealing' || phase === 'sealed') go('unsealing');
      else go('sealing');
    },
    state() {
      const stage = ([from, to]: readonly [number, number]) => clamp01((clock - from) / (to - from));
      return {
        phase, t,
        horn01: phase === 'horn' ? clamp01(Math.min(t / 0.3, (DRILL.horn - t) / 0.8, 1)) : 0,
        amber01: amber,
        hallCap01: stage(DRILL_STAGES.hallCap01),
        skyIris01: stage(DRILL_STAGES.skyIris01),
        hatches01: stage(DRILL_STAGES.hatches01),
        tunnelDoor01: stage(DRILL_STAGES.tunnelDoor01),
        lamps01: stage(DRILL_STAGES.lamps01),
        air01: stage(DRILL_STAGES.air01),
        blastDoors01: stage(DRILL_STAGES.blastDoors01),
        hiddenDoors01: stage(DRILL_STAGES.hiddenDoors01),
        lockers01: stage(DRILL_STAGES.lockers01),
        cots01: stage(DRILL_STAGES.cots01),
        bathsReserve01: stage(DRILL_STAGES.bathsReserve01),
      };
    },
  };
}
