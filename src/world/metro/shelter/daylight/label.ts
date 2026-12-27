import { HOURS, type DayMode } from './state';

/** Words of the label: the mode, and what it means. In a drill the light is out, so the choice shows afterwards. */
export function labelText(mode: DayMode, hour: number, drill: boolean): { title: string; note: string } {
  const title = { morning: 'Morning', noon: 'Noon', evening: 'Evening', auto: 'Auto' }[mode];
  if (drill) return { title, note: 'After the drill' };
  const min = Math.floor((((hour % 24) + 24) % 24) * 6 + 1e-6) * 10; // to ten minutes, as a wall clock is read
  return { title, note: mode === 'auto' ? `The day runs on from ${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}` : 'The light stays here' };
}
/** Where the sun of the little dial stands, degrees from its top: 6 h on the left horizon, 18 h on the right one, and it waits there at night. */
export const dialAngle = (hour: number): number => { const h = ((hour % 24) + 24) % 24; return h >= 18 || h < 1 ? 90 : Math.max(-90, (h - 12) * 15); };

const TINT: Readonly<Record<DayMode, string>> = { morning: '#ffc9a4', noon: '#fff6e6', evening: '#ff9a3f', auto: '#ebd08f' };
const SHOWN_MS = 2500;

const CSS = `
#gm-day-label {
  position: fixed; left: 50%; bottom: clamp(24px, 4.2vh, 44px); z-index: 12;
  display: inline-flex; align-items: center; gap: 1.05rem; padding: 0.72rem 1.5rem 0.78rem 1.1rem;
  border-radius: 2px; border: 1px solid rgba(212, 176, 106, 0.28);
  background: linear-gradient(180deg, rgba(16, 12, 8, 0.88) 0%, rgba(10, 7, 4, 0.92) 100%);
  box-shadow: inset 0 1px 0 rgba(235, 206, 145, 0.12), 0 12px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.32);
  pointer-events: none; user-select: none; opacity: 0; visibility: hidden; transform: translate3d(-50%, 8px, 0);
  transition: opacity 240ms var(--ease-out, ease-out), transform 240ms var(--ease-out, ease-out), visibility 0ms 240ms;
}
#gm-day-label.show { opacity: 1; visibility: visible; transform: translate3d(-50%, 0, 0); transition: opacity 200ms var(--ease-out, ease-out), transform 200ms var(--ease-out, ease-out), visibility 0ms; }
#gm-day-label svg { flex: none; width: 74px; height: 44px; overflow: visible; }
#gm-day-label .arc { fill: none; stroke: rgba(212, 176, 106, 0.5); stroke-width: 1; }
#gm-day-label .ground { stroke: rgba(212, 176, 106, 0.5); stroke-width: 1; }
#gm-day-label .mark { fill: rgba(212, 176, 106, 0.85); }
#gm-day-label .sun { transform-box: view-box; transform-origin: 37px 37px; transition: transform 620ms var(--ease-in-out, ease-in-out); }
#gm-day-label .sun circle { fill: var(--tint); transition: fill 620ms ease; }
#gm-day-label .sun .halo { opacity: 0.2; }
#gm-day-label .copy { display: flex; flex-direction: column; gap: 0.24rem; min-width: 11.6rem; white-space: nowrap; }
#gm-day-label .title { font-family: var(--display, 'Italiana', 'Didot', serif); font-size: 1.32rem; line-height: 1.05; letter-spacing: 0.2em; text-transform: uppercase; color: var(--gold-bright, #e5c888); }
#gm-day-label .note { font-family: var(--sans, 'Gothic A1', sans-serif); font-size: 0.8rem; font-weight: 400; line-height: 1.3; letter-spacing: 0.015em; font-variant-numeric: tabular-nums; color: var(--ivory-soft, rgba(242, 234, 217, 0.84)); }
@media (prefers-reduced-motion: reduce) {
  #gm-day-label, #gm-day-label.show { transform: translate3d(-50%, 0, 0); }
  #gm-day-label .sun, #gm-day-label .sun circle { transition: none; }
}
`;

/** A small bronze plate, kin to the sky hint's: a dial with the sun on its arc, and the mode. Made at the first press. */
export class DayLabel {
  private el: HTMLDivElement | null = null;
  private timer = 0;
  private make(): HTMLDivElement {
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    const el = document.createElement('div'), mark = (h: number): string => { const a = ((h - 12) * 15 * Math.PI) / 180; return `<circle class="mark" cx="${(37 + 30 * Math.sin(a)).toFixed(2)}" cy="${(37 - 30 * Math.cos(a)).toFixed(2)}" r="1.6"/>`; };
    el.id = 'gm-day-label'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.setAttribute('aria-atomic', 'true');
    el.innerHTML = `<svg viewBox="0 0 74 44" aria-hidden="true"><path class="arc" d="M7 37A30 30 0 0 1 67 37"/><path class="ground" d="M0 37.5H74"/>${Object.values(HOURS).map(mark).join('')}<g class="sun"><circle class="halo" cx="37" cy="7" r="9"/><circle cx="37" cy="7" r="4.6"/></g></svg><div class="copy"><span class="title"></span><span class="note"></span></div>`;
    document.body.appendChild(el); void el.offsetWidth; return el;
  }
  /** `hold`: stays (stills). */
  show(mode: DayMode, hour: number, drill: boolean, hold = false): void {
    const el = (this.el ??= this.make()), t = labelText(mode, hour, drill), sun = el.querySelector<SVGGElement>('.sun')!;
    el.querySelector('.title')!.textContent = t.title; el.querySelector('.note')!.textContent = t.note;
    el.style.setProperty('--tint', TINT[mode]); sun.style.transform = `rotate(${dialAngle(mode === 'auto' ? hour : HOURS[mode])}deg)`;
    el.classList.add('show'); window.clearTimeout(this.timer);
    if (!hold) this.timer = window.setTimeout(() => el.classList.remove('show'), SHOWN_MS);
  }
}
