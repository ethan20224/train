// Mechanics and content of the split-flap board (no three.js). Every module is a drum of flaps that only turns forward, one flap at a time.
import { destinationOf, lineLabelOf } from '../../../../metro/network';
import { TRACKS } from '../../../../metro/tracks';

export const CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
/** Cells after the characters: a blank enamel flap, then one flap in each line's colour. */
export const CELL_BLANK = CHARS.length;
export const CELL_COUNT = CELL_BLANK + 4;
export const ROWS = TRACKS.length;
/** Columns of a row, left to right for the reader: `n` modules each. */
export const COLUMNS = [
  { id: 'colour', n: 1 }, { id: 'line', n: 8 }, { id: 'dest', n: 16 }, { id: 'platform', n: 1 }, { id: 'min', n: 3 },
] as const;
export const PER_ROW = COLUMNS.reduce((s, c) => s + c.n, 0);
export const MODULES = ROWS * PER_ROW;

const LINE_ORDER = ['meridian', 'vesper', 'halcyon'] as const;
/** Seconds one flap takes to fall, and how long the last one rattles on its stop. */
export const FLIP_SEC = 0.062, SETTLE_SEC = 0.26;

/** Minutes column: NOW while a train stands in, DUE in the last 20 s (the info screens say `Arriving`), else whole minutes rounded up. */
export function minutesText(eta: number | null): string {
  if (eta === null) return ' --';
  if (eta <= 0) return 'NOW';
  if (eta <= 20) return 'DUE';
  return String(Math.min(99, Math.max(1, Math.ceil(eta / 60)))).padStart(3);
}

/** Rows in order of arrival. A row only moves past its neighbour when it is clearly sooner, so equal forecasts never swap back and forth. */
export function orderRows(prev: readonly number[], etas: ReadonlyArray<number | null>, margin = 4): number[] {
  const order = prev.length === etas.length ? [...prev] : etas.map((_, i) => i);
  const key = (i: number): number => etas[i] ?? 1e6;
  const m = prev.length === etas.length ? margin : 0;
  for (let pass = 0; pass < order.length; pass++) for (let k = 0; k + 1 < order.length; k++) {
    if (key(order[k]!) > key(order[k + 1]!) + m) { const a = order[k]!; order[k] = order[k + 1]!; order[k + 1] = a; }
  }
  return order;
}

export interface BoardRow { readonly track: number; readonly line: string; readonly dest: string; readonly platform: string; readonly min: string }
export function boardRow(track: number, eta: number | null): BoardRow {
  const tr = TRACKS[track]!;
  return { track, line: lineLabelOf(tr.line), dest: destinationOf(tr.line, tr.track).toUpperCase(), platform: String(track + 1), min: minutesText(eta) };
}
/** Atlas cells of one row, left to right. */
export function rowCells(r: BoardRow): number[] {
  const text = (s: string, n: number): number[] => Array.from({ length: n }, (_, i) => { const k = CHARS.indexOf(s[i] ?? ' '); if (k < 0) throw new Error(`flap board: no flap for "${s[i]}"`); return k; });
  return [CELL_BLANK + 1 + LINE_ORDER.indexOf(TRACKS[r.track]!.line), ...text(r.line, 8), ...text(r.dest, 16), ...text(r.platform, 1), ...text(r.min, 3)];
}

/** Next flap on the same drum: characters and colours are separate drums. */
const nextCell = (c: number): number => (c >= CELL_BLANK ? CELL_BLANK + ((c - CELL_BLANK + 1) % 4) : (c + 1) % CHARS.length);

export interface FlapDrums {
  /** Per module: [flap behind the moving leaf, flap it brings, leaf travel 0..1]. */
  readonly state: Float32Array;
  setTargets(cells: readonly number[]): void;
  /** Jump straight to the targets (scene staging). */
  snap(): void;
  /** Advances every drum; returns true while anything moves. */
  step(dt: number): boolean;
  /** Modules still turning. */
  moving(): number;
  shown(): number[];
}

export function createFlapDrums(seed = 7): FlapDrums {
  const n = MODULES, state = new Float32Array(n * 3), target = new Int16Array(n), cell = new Int16Array(n), next = new Int16Array(n);
  const p = new Float32Array(n), wait = new Float32Array(n), settle = new Float32Array(n), rate = new Float32Array(n);
  let s = seed >>> 0, active = true;
  const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) { rate[i] = 0.93 + 0.14 * rnd(); const c = i % PER_ROW === 0 ? CELL_BLANK : 0; cell[i] = next[i] = target[i] = c; p[i] = 1; }
  const write = (i: number): void => {
    let q = p[i]!;
    if (q >= 1 && settle[i]! > 0) { const k = settle[i]! / SETTLE_SEC; q = 1 - 0.09 * k * k * Math.abs(Math.sin((1 - k) * Math.PI * 2.5)); }
    state[i * 3] = cell[i]!; state[i * 3 + 1] = next[i]!; state[i * 3 + 2] = Math.min(1, q);
  };
  const moving = (): number => { let k = 0; for (let i = 0; i < n; i++) if (p[i]! < 1 || next[i] !== target[i]) k++; return k; };
  for (let i = 0; i < n; i++) write(i);
  return {
    state, moving,
    setTargets(cells) {
      for (let i = 0; i < n; i++) {
        if (target[i] === cells[i]) continue;
        if (p[i]! >= 1 && next[i] === target[i]) wait[i] = 0.012 * (i % PER_ROW) + 0.09 * Math.floor(i / PER_ROW) + 0.08 * rnd();
        target[i] = cells[i]!; active = true;
      }
    },
    snap() { for (let i = 0; i < n; i++) { cell[i] = next[i] = target[i]!; p[i] = 1; wait[i] = settle[i] = 0; write(i); } active = true; },
    step(dt) {
      if (!active) return false;
      active = false;
      for (let i = 0; i < n; i++) {
        let left = dt;
        if (p[i]! >= 1 && next[i] === target[i] && settle[i]! <= 0) continue;
        active = true;
        if (wait[i]! > 0) { const w = Math.min(wait[i]!, left); wait[i] = wait[i]! - w; left -= w; }
        while (left > 0) {
          if (p[i]! >= 1) {
            if (next[i] === target[i]) { settle[i] = Math.max(0, settle[i]! - left); break; }
            cell[i] = next[i]!; next[i] = nextCell(cell[i]!); p[i] = 0;
          }
          const need = ((1 - p[i]!) * FLIP_SEC) / rate[i]!;
          if (left < need) { p[i] = p[i]! + (left * rate[i]!) / FLIP_SEC; left = 0; } else { left -= need; p[i] = 1; if (next[i] === target[i]) settle[i] = SETTLE_SEC; }
        }
        write(i);
      }
      return active;
    },
    shown: () => Array.from(next),
  };
}
