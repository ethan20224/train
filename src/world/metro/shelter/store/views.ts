import { EYE, view, type View } from '../citadel/view';
import { S } from './plan';

/** Fixed cameras of the Long Store. */
const E = S.y + EYE;
export const STORE_VIEWS = {
  storegate: view([96.5, E, 2.5], [120, S.y + 3, 2.5], 66, 'Through the goods gate.'), storehall: view([107.4, E, 3.4], [150, S.y + 3.6, 2.2], 78, 'The whole length from the gate.'), storeaisle: view([128, E, 2.5], [160, S.y + 3, 2.5], 74, 'Down the main aisle.'), storedesk: view([110.6, E, 6.0], [108.2, S.y + 1, 9.6], 76, 'The quartermaster\u2019s desk.'),
  storeboard: view([109.8, E, 0], [106, S.y + 3.4, -3.5], 76, 'The stock board.'), storecrane: view([124, E, -4.2], [146, S.y + 8.4, 2.5], 78, 'The gantry crane.'), storedoors: view([163.4, E, 2.5], [171.4, S.y + 2.2, 2.5], 76, 'STORE 2 and STORE 3.'), storeback: view([169.6, E, 4.4], [118, S.y + 3.6, 2.4], 74, 'Back toward the gate.'),
} as const satisfies Record<string, View>;
