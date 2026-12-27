import { daylight } from '../daylight/state';
import { deepSec } from '../deepSec/state';
import { DEEP_STAGES } from '../deepSec/views';
import { LOCK_STAGES } from '../greatLock/views';
import { greatLock } from '../greatLock/state';

/** Puts everything in the citadel the way a fixed camera wants it (stills, scripts). Unknown names leave it alone. */
export function stageView(name: string | null): void {
  const l = name ? LOCK_STAGES[name] : undefined; if (l) greatLock.stage_(l);
  const d = name ? DEEP_STAGES[name] : undefined; if (d) deepSec.stage_(d);
  if (name === 'daymorning') daylight.stage('morning'); else if (name === 'dayevening') daylight.stage('evening'); else if (name && /^(day|lock|tunnel|deep)/.test(name)) daylight.stage('noon');
}
