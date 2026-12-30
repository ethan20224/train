import { HALL_STONE } from './hallKit';
import { KIT_PIXELS } from '../world/metro/materials';
import { whiteMarblePixels } from './marbleWhite';
import { BARRIER_STONE_JOBS } from '../world/safety/grandBarriers';

/** The painted stones for the farm (core/farm). */
export const STONE_JOBS = { ...HALL_STONE, ...BARRIER_STONE_JOBS, 'stone/white': whiteMarblePixels, ...KIT_PIXELS };
export type StoneJob = keyof typeof STONE_JOBS;
