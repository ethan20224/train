import { FLAGSHIP_TRACK, TRACKS } from '../layout';

/**
 * Ticket state store (Phase 4 spec "Systems"). Dependency-free so Node tests can import it.
 * Writers: the interaction system (issues tickets). Readers: gates (open lanes), navigation
 * (gate lanes walkable), board (forced row), scheduler (reserved train), UI (ticket card/badge).
 */
export interface Ticket {
  destination: string;
  /** As printed: public platform number '1'..'4' (sister tracks), or 'FLAGSHIP' (its platforms carry the train's name). */
  platform: string;
  /** Index into TRACKS. */
  track: number;
  /** Departure time as printed, e.g. "6:52". */
  departs: string;
  /** Sister trains: car and seat. */
  car?: number;
  seat?: number;
  /** The Flagship: the guest's suite (shown instead of car / seat). */
  suite?: string;
  serial: string;
}

/** The Flagship's platforms carry the train's name, on the board and the ticket. */
export const FLAGSHIP_PLATFORM_LABEL = 'FLAGSHIP';
/** Where the Flagship goes (board row 1, the Concierge's ticket). */
export const FLAGSHIP_DESTINATION = 'THE LONG WAY';
/** The Flagship's printed departure (the terminal clock is frozen at 6:47). */
export const FLAGSHIP_DEPARTS = '6:55';
/** Suites a guest can be given: four Grand Suites and twelve Suites. */
export const FLAGSHIP_SUITES: readonly string[] = [
  ...Array.from({ length: 4 }, (_, i) => `Grand Suite ${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `Suite ${i + 1}`),
];

/** Printed platform for a TRACKS index. */
export const platformLabel = (track: number): string => {
  const n = TRACKS[track]?.platformNumber;
  return n === null || n === undefined ? FLAGSHIP_PLATFORM_LABEL : String(n);
};

/** Frozen terminal clock is 6:47; tickets depart a few minutes later. */
const DEPARTURE_MINUTES = [51, 52, 52, 53, 54, 55] as const;

/**
 * Compose a ticket for a chosen destination and track index. Pure (no globals) apart from `rnd`
 * (defaults to Math.random) so tests stay deterministic when they pass a seeded generator.
 */
export function buildTicket(destination: string, track: number, rnd: () => number = Math.random): Ticket {
  const t = TRACKS[track];
  if (!t) throw new Error(`buildTicket: bad track index ${track}`);
  const minute = DEPARTURE_MINUTES[Math.floor(rnd() * DEPARTURE_MINUTES.length)] ?? 52;
  return {
    destination,
    platform: platformLabel(track),
    track,
    departs: `6:${String(minute).padStart(2, '0')}`,
    car: 1 + Math.floor(rnd() * 5),
    seat: 1 + Math.floor(rnd() * 40),
    serial: `GM-${String(1000 + Math.floor(rnd() * 9000)).padStart(6, '0')}`,
  };
}

/** The Concierge's Flagship ticket: track F, platform FLAGSHIP, a suite, serial GM-F + 6 digits. */
export function buildFlagshipTicket(destination: string, rnd: () => number = Math.random): Ticket {
  return {
    destination,
    platform: FLAGSHIP_PLATFORM_LABEL,
    track: FLAGSHIP_TRACK,
    departs: FLAGSHIP_DEPARTS,
    suite: FLAGSHIP_SUITES[Math.floor(rnd() * FLAGSHIP_SUITES.length)] ?? FLAGSHIP_SUITES[0]!,
    serial: `GM-F${String(Math.floor(rnd() * 1e6)).padStart(6, '0')}`,
  };
}

type Listener = (t: Ticket | null) => void;

let held: Ticket | null = null;
const listeners = new Set<Listener>();

export const tickets = {
  get held(): Ticket | null {
    return held;
  },
  /** Replace the held ticket (null clears it) and notify subscribers synchronously. */
  set(t: Ticket | null): void {
    held = t;
    for (const fn of listeners) fn(held);
  },
  /** Subscribe; returns an unsubscribe function. */
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
