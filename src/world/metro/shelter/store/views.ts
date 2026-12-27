import { EYE, view, type View } from '../citadel/view';
import { S } from './plan';

/** Fixed cameras of the Long Store. */
const E = S.y + EYE;
export const STORE_VIEWS = {
  storegate: view([102.5, E, 2.6], [120, S.y + 2.45, 2.3], 62, 'Through the goods gate.'), storehall: view([105.4, E, 3.3], [128, S.y + 4.3, -0.4], 74, 'The whole length from the gate.'), storeaisle: view([125.4, E, 3.5], [152, S.y + 2.9, 2.3], 70, 'Down the main aisle.'), storedesk: view([112.2, E, 8.5], [107.4, S.y + 1.12, 9.65], 60, 'The quartermaster\u2019s desk.'),
  storeboard: view([107.1, E, -4.2], [113, S.y + 4.2, -3.1], 74, 'The stock board.'), storecrane: view([126.6, E, 3.7], [144, S.y + 7.3, 2.3], 54, 'The crane.'), storedoors: view([164.3, E, 2.5], [171.6, S.y + 2.3, 2.5], 74, 'STORE 2 and STORE 3.'), storeback: view([168.6, E, 3.9], [140, S.y + 3.3, 2.0], 70, 'Back toward the gate.'),
} as const satisfies Record<string, View>;
