// Shelter drill (spec 7.10): station-wide state machine. Pure (no three.js, no DOM).
// idle -> horn -> trainsIn -> sealing -> sealed, and back: unsealing -> resuming -> idle.
// The owner updates the timetable and this machine with the same sim dt; this only tells the timetable to hold or release.
import type { Timetable } from './timetable';

export const DRILL = {
  horn: 6,          // s, one long deep horn
  trainsInCap: 60,  // s, longest wait for the last trains before sealing starts
  seal: 20,         // s of sealing motion (heavy doors, one mouth after another)
  /** The amber shift starts with the horn and keeps easing in while the last trains arrive (time constant, level it eases to), then completes with the seal. */
  amberTau: 14, amberWait: 0.9,
  amberFade: 8,     // s back to normal light after an abort
  resume: 6,        // s, held trains close their doors (1.5 s) and pull out (3 s later)
} as const;

/** [from, to] on the 0..DRILL.seal sealing clock: blast doors, then hidden doors and lockers, then cots and the baths. */
export const DRILL_STAGES = {
  blastDoors01: [0, 10],
  hiddenDoors01: [10, 14],
  lockers01: [11, 14.5],
  bathsReserve01: [14.5, 20],
  cots01: [14.5, 18.5],
} as const;

export type DrillPhase = 'idle' | 'horn' | 'trainsIn' | 'sealing' | 'sealed' | 'unsealing' | 'resuming';
export interface DrillState {
  readonly phase: DrillPhase;
  /** Seconds in the current phase. */
  readonly t: number;
  /** Horn loudness envelope: non-zero only in the horn phase. */
  readonly horn01: number;
  /** Station light shift to amber. */
  readonly amber01: number;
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

export function createDrill(timetable: Pick<Timetable, 'setDrill' | 'drillState' | 'trains'>): Drill {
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
        // nothing closes while a train is in, or still due through, a portal mouth
        if (timetable.drillState().mouthsClear) clock = Math.min(DRILL.seal, clock + dt);
        if (clock >= DRILL.seal && amber >= 1) go('sealed');
      } else if (phase === 'unsealing') {
        amber = clamp01(amber - dt / DRILL.seal);
        clock = Math.max(0, clock - dt);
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
        blastDoors01: stage(DRILL_STAGES.blastDoors01),
        hiddenDoors01: stage(DRILL_STAGES.hiddenDoors01),
        lockers01: stage(DRILL_STAGES.lockers01),
        cots01: stage(DRILL_STAGES.cots01),
        bathsReserve01: stage(DRILL_STAGES.bathsReserve01),
      };
    },
  };
}
