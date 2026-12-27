import { CITADEL_ON } from '../../../../layoutMetro';
import { deepSec } from '../deepSec/state';
import { greatLock, type Act } from '../greatLock/state';

/**
 * What E works in the citadel, one list for all of its spaces (pure). Each space adds a control: it says what somebody is looking at, in which words,
 * and does it. Classic never has any.
 */
interface V3 { readonly x: number; readonly y: number; readonly z: number }
export interface Control {
  /** Once per displayed frame before the player moves (real time). */
  update?(dt: number, feet: V3): void;
  aim(feet: V3, eye: V3, fwd: V3): string | null;
  /** Words at the target, and whether E does anything. */
  prompt(id: string): { text: string; can: boolean };
  press(id: string, feet: V3): boolean;
}
const controls = new Map<string, Control>();
export function control(space: string, c: Control): void { controls.set(space, c); }
if (CITADEL_ON) {
  control('lock', { update: (dt, p) => greatLock.update(dt, p), aim: (a, b, c) => greatLock.aim(a, b, c), prompt: (id) => greatLock.prompt(id as Act), press: (id, p) => greatLock.press(id as Act, p) });
  control('deepSec', { update: (dt, p) => deepSec.update(dt, p), aim: (a, b, c) => deepSec.aim(a, b, c), prompt: (id) => deepSec.prompt(id), press: (id, p) => deepSec.press(id, p) });
}

export const citadelAim = {
  update(dt: number, feet: V3): void { for (const c of controls.values()) c.update?.(dt, feet); },
  /** `space:thing`, or null. */
  aim(feet: V3, eye: V3, fwd: V3): string | null { for (const [n, c] of controls) { const id = c.aim(feet, eye, fwd); if (id) return `${n}:${id}`; } return null; },
  prompt(id: string): { text: string; can: boolean } { const [n, q] = cut(id); return controls.get(n)?.prompt(q) ?? { text: '', can: false }; },
  press(id: string, feet: V3): boolean { const [n, q] = cut(id); return controls.get(n)?.press(q, feet) ?? false; },
};
const cut = (id: string): [string, string] => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };
