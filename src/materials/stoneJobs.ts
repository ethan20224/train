import { HALL_STONE } from './hallKit';
import { whiteMarblePixels } from './marbleWhite';

/** The painted stones for the farm (core/farm). */
export const STONE_JOBS = { ...HALL_STONE, 'stone/white': whiteMarblePixels };
export type StoneJob = keyof typeof STONE_JOBS;
