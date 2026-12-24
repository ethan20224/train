import { SHELTER } from '../../../../layoutMetro';
import { EYE, view, type View } from '../citadel/view';

/** Fixed cameras for the districts of the Restored refuge, one each. */
const Y = SHELTER.quarters.y, E = Y + EYE;
export const DISTRICT_VIEWS = {
  distmain: view([49.4, E, 42.9], [63, Y + 1.9, 42.3], 72, 'Main Street, toward the Great Lock.'), distsquare: view([36.6, E, 43.3], [43.4, Y + 1.85, 41.9], 78, 'The square.'), distcross: view([39.9, E, 33.2], [39.6, Y + 1.45, 20], 70, 'Cross Street.'), distkitchen: view([48.6, E, 45.9], [51.8, Y + 1.3, 51.2], 76, 'The kitchens: the range.'), distcommand: view([33.6, E, 36.6], [26.4, Y + 1.0, 32], 76, 'Command: the plotting table.'), distworks: view([36.9, E, 17.4], [27.6, Y + 1.5, 13.2], 76, 'The works: Agnes and Bertha.'),
  disthomes: view([54, E, 37.6], [44.4, Y + 1.15, 35.2], 74, 'Homes: a bunk room.'), distlane: view([43.0, E, 30.8], [60, Y + 1.4, 30.5], 70, 'Lamp Lane.'), distcare: view([50.5, E, 16.2], [43.6, Y + 1, 11.8], 74, 'Care: the infirmary.'), distgarden: view([42.9, E, 5.3], [56, Y + 1.3, 4.7], 74, 'The garden.'), disteast: view([108.4, E, 42.9], [134, Y + 1.7, 42.3], 68, 'East Street, toward the vault.'), distnook: view([53, E - 0.35, 43.6], [42, Y + 1.7, 42], 78, 'The window seat on Main Street.'),
} as const satisfies Record<string, View>;
