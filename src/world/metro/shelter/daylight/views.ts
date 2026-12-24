import { LOCK_VIEWS } from '../greatLock/views';

/** The indoor day, looked at from one place: the concourse at each hour, the lantern hour, a drill, and the key's label. */
const V = LOCK_VIEWS.lockconcourse;
export const DAY_VIEWS = { daymorning: V, daynoon: V, dayevening: V, daylantern: V, daydrill: V, daylabel: V } as const;
