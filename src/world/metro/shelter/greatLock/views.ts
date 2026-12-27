import { CITADEL as W } from '../../../../layoutMetro';
import { EYE, view, type View } from '../citadel/view';
import { F, LINE, POOL, T } from './plan';
import type { GreatLock } from './state';

/** Fixed cameras of the Great Lock and the garden tunnel, and how each one finds the doors and washes. */
const E = F + EYE, B = W.deepWay.balcony[4] + EYE, G = T.y + EYE;
export const LOCK_VIEWS = {
  lockbalcony: view([67.3, B, 55.3], [84, F + 3.0, 45.6], 84, 'Out of the Deep Way onto the balcony: the whole length of the white hall below, the glowing arch, the clean side behind the glass.'),
  locklanding: view([68.9, E - 0.2, 48.2], [79.5, F + 4.1, 50.6], 84, 'Up out of the floor from the garden tunnel: the vault opens, the outer blast door ahead.'),
  lockouter: view([73.2, E, 47.9], [77.6, F + 1.75, 49.5], 78, 'The outer blast door running back into its wall; the arch glows beyond it.'),
  lockdirty: view([78.6, E, 51.7], [85.6, F + 1.5, 49.3], 86, 'The dirty zone: boot trough, coats on their rail, the hatch for bags; behind bronze and glass the ring of the arch.'),
  lockwater: view([78.75, E, 46.95], [83.0, F - 0.25, 46.5], 78, 'The water trap: seven steps down into clean spring water, light along its sides, and the wall that comes down into it.'),
  lockunder: view([81.7, POOL.face - 0.5, 46.75], [84.6, POOL.face - 0.12, 46.55], 84, 'Under: three steps with everything blue-green and far away, light rippling ahead.'),
  lockcheck: view([84.35, E, 49.7], [85.15, F + 1.42, 52.7], 74, 'The Human Check: cream enamel, brass, one warm eye.'),
  lockcheckpass: view([85.25, E - 0.02, 51.0], [84.98, F + 1.42, 52.7], 66, 'It has made up its mind.'),
  lockdrydoor: view([79.5, E, 50.7], [83.6, F + 1.15, 50.9], 76, 'Beside the water, the dry door: for small ones, old ones, stretchers. It opens from the other side.'),
  lockprivacy: view([95.3, E, 50.9], [98.0, F + 1.4, 47.0], 84, 'The showers with their glass gone milky, and the button that did it.'),
  lockprivacyout: view([87.6, E, 41.0], [95.4, F + 1.7, 45.6], 80, 'The same from the clean side: milky light, and a small sign.'),
  lockdoubleglass: view([68.6, E, 44.35], [74.4, F + 1.9, 45.35], 70, 'Two leaves of armoured glass in bronze and steel, a warm line in the gap between them.'),
  lockmantrap: view([71.4, E, 40.3], [73.9, F + 1.45, 43.6], 76, 'The steel room before the door that only lets people out.'),
  lockmantrapscan: view([72.95, E, 43.65], [74.5, F + 1.45, 44.75], 88, 'Inside it: one door shut, the other not yet open, and a warm eye taking its time.'),
  lockboard: view([102.5, E, 40.6], [101.6, F + 2.2, 33.4], 70, 'The first thing anybody sees, coming in clean.'),
  tunnelsqueeze: view([52.9, G, 48.45], [56.6, T.y + 1.05, 48.2], 72, 'The armoured squeeze: seven metres that nothing bigger than a person gets through.'),
  tunnelsqueezein: view([57.1, T.y + 1.44, 48.18], [61.9, T.y + 1.1, 48.2], 84, 'In it, one shoulder first: ribs of steel, warm lamps, the stair\u2019s light ahead.'),
  lockscanred: view([85.1, E, 50.6], [88.4, F + 2.6, 49.1], 78, 'The arch has found something: red, and the board says what.'),
  lockscangreen: view([87.15, E - 0.05, 49.75], [91.5, F + 2.0, 49.1], 88, 'Under the arch, all green; the next door is open.'),
  lockair: view([91.1, E, 50.2], [93.5, F + 1.35, 48.9], 88, 'The air shower blowing: twenty-four jets, dust going with them.'),
  lockshower: view([94.95, E, 50.9], [98.4, F + 1.15, 48.4], 84, 'Warm water from six roses, steam, the floor running wet.'),
  lockdress: view([100.1, E, 48.0], [103.9, F + 1.2, 51.6], 84, 'Cedar and lamplight: clean clothes by size, somebody\u2019s boots under the bench.'),
  lockinner: view([101.4, E, 49.3], [102.8, F + 1.45, 44.6], 74, 'The inner door drawing back; the concourse and its trees outside.'),
  lockconcourse: view([66.2, E, 40.7], [92, F + 3.2, 43.0], 80, 'The clean concourse from Main Street\u2019s arch: glass and arch on the left, trees, the mouth of the Undercroft on the right.'),
  lockglass: view([84.6, E, 40.4], [90.2, F + 2.3, 49.4], 80, 'Through the glass: every stage of the line at once.'),
  lockstreet: view([57.4, E, 42.3], [70, F + 2.0, 42.5], 60, 'From Main Street, through its new arch, all the way down the hall to East Street.'),
  locknook: view([70.35, F + 1.5, 32.1], [76.6, F + 1.75, 40], 88, 'Sitting in the alcove: rock behind, low oak overhead, the whole Lock in front.'),
  lockdrill: view([73.0, E, 38.4], [90, F + 3.4, 46.5], 84, 'The same hall in a drill: the day has gone out, amber has come up, the line still lets people in.'),
  tunnelhead: view([24.0, E, 51.4], [28.6, F + 0.6, 46.2], 84, 'Inside the hidden garden door: the old airlock, green now, and the stair down out of it.'),
  tunnelexitonly: view([26.0, E, 47.0 - 0.62], [28.4, F + 1.55, 45.0], 82, 'The door straight into Main Street, shut from this side, and the notice that says why.'),
  tunnelbend: view([36.2, G, W.tunnel.z[0] + 0.45], [43.4, T.y + 1.25, 51.0], 78, 'The tunnel swinging away: sage tile, ferns, the line in the floor going ahead.'),
  tunnelup: view([62.15, G, 48.25], [68.4, F + 1.4, 48.2], 80, 'Its end: a white stair up into the light of the hall.'),
} as const satisfies Record<string, View>;
type Stage = Parameters<GreatLock['stage_']>[0];
const JOBS = ['boots', 'suit', 'bag'] as const;
export const LOCK_STAGES: Partial<Record<string, Stage>> = {
  lockbalcony: {}, locklanding: {}, lockouter: { open: ['d1'] }, lockdirty: { run: { boots: 0.5 }, done: ['suit'] }, lockscanred: { done: ['boots', 'bag'], verdict: 'red', open: ['d2'] }, lockscangreen: { done: [...JOBS, 'scan'], verdict: 'green', open: ['d3'] }, lockair: { done: [...JOBS, 'scan'], verdict: 'green', run: { air: 0.5 } }, lockshower: { done: [...JOBS, 'scan', 'air'], verdict: 'green', run: { water: 0.5 } }, lockdress: { done: [...JOBS, 'scan', 'air', 'water'], verdict: 'green' }, lockinner: { done: [...JOBS, 'scan', 'air', 'water', 'clothes'], verdict: 'green', open: ['d6'] },
  lockconcourse: {}, lockglass: { done: [...JOBS], run: { scan: 0.45 } }, lockstreet: {}, locknook: {}, lockdrill: {}, tunnelsqueeze: {}, tunnelsqueezein: {}, lockwater: {}, lockunder: {}, lockcheck: { done: [...JOBS], run: { check: 0.5 } }, lockcheckpass: { done: [...JOBS, 'check'] }, lockdrydoor: { done: [...JOBS] }, lockprivacy: { priv: ['shower'] }, lockprivacyout: { priv: ['check', 'air', 'shower', 'dress'] }, lockdoubleglass: {}, lockmantrap: { open: ['trap'] }, lockmantrapscan: { run: { trap: 0.55 } }, lockboard: {}, tunnelhead: {}, tunnelexitonly: {}, tunnelbend: {}, tunnelup: {},
};
void LINE;
