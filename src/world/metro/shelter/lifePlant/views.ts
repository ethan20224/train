import { EYE, view, type View } from '../citadel/view';
import { L, UP } from './plan';

/** Fixed cameras of the Life Plant. */
const E = L.y + EYE;
export const LIFE_VIEWS = {
  lifedoor: view([23.0, E, 11.2], [10, L.y + 2.0, 8.2], 62, 'Through the door from the generator hall.'), lifehall: view([18.8, E, 6.3], [-6, L.y + 3.3, 1.5], 78, 'The whole hall from its door.'), lifeturbine: view([6.3, E, 6.1], [2.5, L.y + 1.75, 2.5], 72, 'Clara: the hood, the wheel, the shaft going round.'), lifealgae: view([-4.6, E, -0.6], [-11, L.y + 3.9, 3.2], 84, 'The algae columns.'),
  lifescrub: view([7.0, E, -1.9], [11.4, L.y + 2.3, -6.6], 78, 'Scrubber towers.'), lifewell: view([-2.9, E, 7.0], [-5.7, L.y + 1.5, 11.2], 76, 'The wellhead.'), lifecontrol: view([12.2, L.y + UP + EYE, 10.7], [6.4, L.y + UP + 1.62, 12.0], 80, 'The control room.'), lifeboard: view([16.4, E, -1.6], [18.7, L.y + 3.1, -7.8], 74, 'The board.'),
} as const satisfies Record<string, View>;
