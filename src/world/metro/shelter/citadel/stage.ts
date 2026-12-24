import { daylight } from '../daylight/state';
import { LOCK_STAGES } from '../greatLock/views';
import { greatLock } from '../greatLock/state';

/** Puts everything in the citadel the way a fixed camera wants it (stills, scripts). Unknown names leave it alone. */
export function stageView(name: string | null): void {
  const l = name ? LOCK_STAGES[name] : undefined; if (l) greatLock.stage_(l);
  if (name === 'daymorning') daylight.stage('morning'); else if (name === 'dayevening') daylight.stage('evening'); else if (name && /^(day|lock|tunnel)/.test(name)) daylight.stage('noon');
}
