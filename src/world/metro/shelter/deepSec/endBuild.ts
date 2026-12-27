import type { ZoneBuild } from '../citadel/zones';
import { CHAMBERS, DW_SQUEEZES } from './config';
import { buildArmouredSqueeze, buildBypassCorridor, buildChamberLeaf, buildCheckChamber } from './kit';

/**
 * Lower-level Restored-only Deep Way security pieces (y = -65.2):
 * verification chamber `vcMid` (only visible from `way`), plus armoured squeeze `dwSq2` and disguised bypass `bpDw2`
 * (visible from both `way` and the Great Lock balcony).
 */
export const PIECES: ZoneBuild['PIECES'] = {
  'deep.vcMid': { sheet: 1024, build: (k) => buildCheckChamber(k, CHAMBERS.vcMid), from: ['way'] },
  'deep.vcMidA': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcMid, 'a'), host: 'deep.vcMid', from: ['way'] },
  'deep.vcMidB': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcMid, 'b'), host: 'deep.vcMid', from: ['way'] },
  'deep.dwSq2': { sheet: 1024, build: (k) => buildArmouredSqueeze(k, DW_SQUEEZES.dwSq2), from: ['way', 'lock'] },
  'deep.bpDw2': { sheet: 1024, build: (k) => buildBypassCorridor(k, CHAMBERS.bpDw2), from: ['way', 'lock'] },
  'deep.bpDw2A': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw2, 'a'), host: 'deep.dwSq2', from: ['way', 'lock'] },
  'deep.bpDw2B': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw2, 'b'), host: 'deep.dwSq2', from: ['way', 'lock'] },
};
