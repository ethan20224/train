import { daylight } from '../daylight/state';

/** The tower's clock (pure): it goes by the indoor day and strikes at six, nine, twelve, three, six and nine. */
const STRIKES = [6, 9, 12, 15, 18, 21] as const;
/** Blows for an hour of the day. */
export const blows = (hour: number): number => { const h = Math.round(hour) % 12; return h === 0 ? 12 : h; };
/** Turns of the two hands, radians clockwise from twelve. */
export const handsAt = (hour: number): { readonly hour: number; readonly minute: number } => ({ hour: ((hour % 12) / 12) * Math.PI * 2, minute: (hour % 1) * Math.PI * 2 });
export class TowerClock {
  /** How often it has struck an hour so far, how many blows the last one had, and seconds since its first. */
  struck = 0; count = 0; since = 1e3; private last = NaN; private busy = 0;
  /** `hour` 0..24. Sent round quickly by somebody's hand it holds its tongue, and strikes only if it comes to rest on the hour. */
  update(dt: number, hour: number): void {
    this.since += dt; if (Number.isNaN(this.last)) { this.last = hour; return; } const was = this.last, step = ((hour - was + 36) % 24) - 12; this.last = hour; if (dt <= 0 || Math.abs(step) < 1e-7) { this.settle(hour, dt); return; } const fast = Math.abs(step) / dt > 0.12; if (fast) { this.busy = 0.4; return; } this.busy = 0;
    for (const s of STRIKES) { const a = ((s - was + 36) % 24) - 12, b = ((hour - s + 36) % 24) - 12; if (a > 0 && a <= step + 1e-9 && b >= 0 && b < 1) this.strike(s); }
  }
  private settle(hour: number, dt: number): void { if (this.busy <= 0) return; this.busy -= dt; if (this.busy <= 0) for (const s of STRIKES) if (Math.abs(hour - s) < 0.02) this.strike(s); }
  private strike(h: number): void { this.struck++; this.count = blows(h); this.since = 0; }
  /** Swing of the bell now, radians. */
  get swing(): number { const t = this.since, end = this.count * BLOW; return t > end + 5 ? 0 : 0.42 * Math.sin((t * Math.PI) / BLOW) * Math.min(1, t * 2) * (t > end ? Math.exp(-(t - end) * 0.8) : 1); }
}
/** Seconds from blow to blow. */
export const BLOW = 1.55;
export const towerClock = new TowerClock();
export const now = (): number => daylight.hour;
