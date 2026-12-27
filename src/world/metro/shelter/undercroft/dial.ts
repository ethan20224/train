import { P, V } from './plan';

/** The clock tower's faces and bell, for the builder and for what turns them (pure): height of a face's middle over the piazza, its radius, and how far out of the tower's axis the hands lie. */
export const DIAL = { y: 9.45, r: 1.12, out: V.tower[2] / 2 + 0.085 } as const;
export const TOWER_AXIS = [V.tower[0], V.tower[1]] as const;
export { P };
