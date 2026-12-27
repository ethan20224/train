import { EYE, view, type View } from '../citadel/view';
import { P, T1, T2, T3, V } from './plan';

/** Fixed cameras of the Undercroft. */
const [fx, fz] = V.fountain, [tx, tz] = V.tower;
export const CAVE_VIEWS = {
  croftarch: view([85, T2 + EYE, 31.2], [85, T2 - 1.0, 6], 74, 'Out of the arch from the concourse.'), croftview: view([84.1, T2 + EYE, 20.35], [85.3, P + 5.6, -8], 78, 'The hero view from the head of the belvedere.'), croftpiazza: view([84.0, P + EYE, 14.4], [85.6, P + 4.4, -8], 76, 'On the piazza.'), croftfountain: view([80.2, P + EYE, 7.6], [fx + 0.4, P + 1.5, fz], 66, 'The fountain.'), croftclock: view([82.3, P + EYE, -0.3], [tx, P + 7.9, tz], 78, 'The clock tower.'),
  croftmarket: view([81.5, P + EYE, 3.9], [79.0, P + 1.45, -3.6], 76, 'The market.'), croftterrace: view([74.5, T1 + EYE, 9.4], [74.5, T1 + 1.3, -9], 78, 'Along the first terrace.'), crofthigh: view([69.5, T3 + EYE, 13], [87, P + 4.4, -5], 84, 'From the top terrace.'), croftnook: view([71.42, T1 + 1.27, -5.62], [86, P + 2.9, -5.6], 86, 'In a nook over the market.'), crofthome: view([72.78, T2 + EYE - 0.1, 3.7], [69.8, T2 + 1.32, 3.35], 80, 'A front door.'),
} as const satisfies Record<string, View>;
