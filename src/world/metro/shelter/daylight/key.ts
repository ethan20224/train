import { shelter } from '../control';
import { placeOf } from '../refuge';
import { DayLabel } from './label';
import { daylight } from './state';

/**
 * The J key: each press brings the indoor day round to Morning, Noon, Evening, and then lets it run by itself again. Only inside the shelter, where its
 * light is. Called once when the Restored shelter is built; from then on the day runs, unless a fixed camera wants it to stand still (citadel/stage.ts).
 */
export function installDayKey(): void {
  if (typeof document === 'undefined') return;
  const cam = new URLSearchParams(window.location.search).get('cam'), label = new DayLabel();
  if (!cam) daylight.run();
  const show = (hold = false): void => label.show(daylight.mode, daylight.hour, shelter.state.amber01 > 0.5, hold);
  if (cam === 'daylabel') show(true);
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyJ' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
    const eye = window.__meridian?.camera?.position; if (!eye || !placeOf(eye)) return;
    daylight.next(); show();
  });
}
