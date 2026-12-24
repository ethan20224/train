import { HALL_STONE } from './hallKit';
import { KIT_PIXELS } from '../world/metro/materials';
import { whiteMarblePixels } from './marbleWhite';

/** The painted stones for the farm (core/farm). */
export const STONE_JOBS = { ...HALL_STONE, 'stone/white': whiteMarblePixels, ...KIT_PIXELS };
export type StoneJob = keyof typeof STONE_JOBS;
