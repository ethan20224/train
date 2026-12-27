import type { ZoneBuild } from '../citadel/zones';
import { PIECES as END_PIECES } from './endBuild';
import { PIECES as START_PIECES } from './startBuild';

/**
 * Combined Restored-only Deep Way security pieces (upper `startBuild` + lower `endBuild`),
 * kept for callers and tests that address the single `deep` zone.
 */
export const PIECES: ZoneBuild['PIECES'] = {
  ...START_PIECES,
  ...END_PIECES,
};
