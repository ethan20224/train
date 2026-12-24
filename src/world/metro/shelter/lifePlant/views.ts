import { EYE, view, type View } from '../citadel/view';
import { L } from './plan';

/** Fixed cameras of the Life Plant. */
const E = L.y + EYE;
export const LIFE_VIEWS = {
  lifedoor: view([24.6, E, 11.0], [10, L.y + 2.6, 5], 70, 'Through the door from the generator hall.'), lifehall: view([19.4, E, 9.6], [-6, L.y + 3.2, 0], 82, 'The whole hall from its door.'), lifeturbine: view([11.6, E, 7.2], [3.6, L.y + 1.4, 2.8], 74, 'The turbine-generator.'), lifealgae: view([-3.6, E, 0], [-11, L.y + 3.4, 0], 84, 'The algae columns.'),
  lifescrub: view([5.4, E, -3.2], [10.6, L.y + 2.2, -6.6], 78, 'Scrubber towers.'), lifewell: view([-1.6, E, 8.4], [-5.5, L.y + 1.8, 10.8], 78, 'The wellhead.'), lifecontrol: view([0.0, E, 8.2], [7.5, L.y + 2.2, 11.8], 76, 'The control room.'), lifeboard: view([16.4, E, 4.8], [18, L.y + 2.8, -7.8], 76, 'The board.'),
} as const satisfies Record<string, View>;
