import { EYE, view, type View } from '../citadel/view';
import { P, T1, T2, T3, V } from './plan';

/** Fixed cameras of the Undercroft. */
const [fx, fz] = V.fountain, [tx, tz] = V.tower;
export const CAVE_VIEWS = {
  croftarch: view([85, T2 + EYE, 31.2], [85, T2 - 1.5, 6], 74, 'Out of the arch from the concourse.'), croftview: view([84.2, T2 + EYE, 20.6], [85.4, P + 4.4, -8], 84, 'The hero view from the head of the belvedere.'), croftpiazza: view([82.2, P + EYE, 12.6], [86.4, P + 4, -8], 80, 'On the piazza.'), croftfountain: view([80.4, P + EYE, 7.0], [fx, P + 1.1, fz], 72, 'The fountain.'), croftclock: view([81.0, P + EYE, -1.0], [tx, P + 9, tz], 80, 'The clock tower.'),
  croftmarket: view([82.2, P + EYE, 3.6], [79, P + 1.4, -4], 78, 'The market.'), croftterrace: view([74.4, T1 + EYE, 9], [75, T1 + 1.2, -9], 80, 'Along the first terrace.'), crofthigh: view([69.4, T3 + EYE, 14], [88, P + 3, -4], 84, 'From the top terrace.'), croftnook: view([74.0, T1 + 1.35, -5.4], [86, P + 2, 2], 82, 'In a nook over the market.'), crofthome: view([71.8, T2 + EYE, 6], [69, T2 + 1.4, 2], 78, 'A front door.'),
} as const satisfies Record<string, View>;
