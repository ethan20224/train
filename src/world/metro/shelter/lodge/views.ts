import { SHELTER } from '../../../../layoutMetro';
import { EYE, view, type View } from '../citadel/view';

/** Fixed cameras for the districts of the Restored refuge, one each. */
const Y = SHELTER.quarters.y, E = Y + EYE;
export const DISTRICT_VIEWS = {
  distmain: view([49.4, E, 42.9], [63, Y + 1.9, 42.3], 72, 'Main Street, toward the Great Lock.'), distsquare: view([36.6, E, 43.3], [43.4, Y + 1.85, 41.9], 78, 'The square.'), distcross: view([40.3, E, 36.0], [39.5, Y + 1.6, 22], 72, 'Cross Street.'), distkitchen: view([48.6, E, 45.9], [51.8, Y + 1.3, 51.2], 76, 'The kitchens: the range.'), distcommand: view([33.6, E, 36.6], [26.4, Y + 1.0, 32], 76, 'Command: the plotting table.'), distworks: view([36.9, E, 17.4], [27.6, Y + 1.5, 13.2], 76, 'The works: Agnes and Bertha.'),
  disthomes: view([54, E, 37.6], [44.4, Y + 1.15, 35.2], 74, 'Homes: a bunk room.'), distlane: view([42.7, E, 30.75], [58, Y + 1.75, 30.55], 72, 'Lamp Lane.'), distcare: view([50.5, E, 16.2], [43.6, Y + 1, 11.8], 74, 'Care: the infirmary.'), distgarden: view([52.6, E, 5.2], [63.4, Y + 1.95, 5.1], 76, 'The garden.'), disteast: view([108.4, E, 42.9], [134, Y + 1.7, 42.3], 68, 'East Street, toward the vault.'), distnook: view([54.36, E - 0.32, 43.98], [44.6, Y + 1.36, 43.0], 80, 'The window seat on Main Street.'),
} as const satisfies Record<string, View>;
