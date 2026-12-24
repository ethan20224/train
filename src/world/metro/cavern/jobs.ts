import { shellShapes } from '../shell';
import { banyanShapes } from './banyan';
import { cliffShapes } from './cliff';
import { ATLAS } from './foliageAtlas';
import { livingWallShapes } from './livingWall';
import { rockShape } from './rock';
import { terraceShapes } from './terraces';

/** The Living Cavern's shapes and painted leaves for the farm (core/farm). */
export const CAVERN_JOBS = {
  'cavern/livingWall': livingWallShapes, 'cavern/banyan': banyanShapes, 'cavern/cliff': cliffShapes, 'cavern/shell': shellShapes,
  'cavern/terraces': terraceShapes, 'cavern/rock': rockShape, ...ATLAS,
};
export type CavernJob = keyof typeof CAVERN_JOBS;
