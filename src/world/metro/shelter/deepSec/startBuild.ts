import type { ZoneBuild } from '../citadel/zones';
import { CHAMBERS, DW_SQUEEZES } from './config';
import { buildArmouredSqueeze, buildBypassCorridor, buildChamberLeaf, buildCheckChamber } from './kit';

/**
 * Upper-level Restored-only Deep Way security pieces (y = -37.7):
 * verification chamber `vcStart`, armoured squeeze `dwSq1`, disguised bypass `bpDw1`, and their four door leaves.
 */
export const PIECES: ZoneBuild['PIECES'] = {
  'deep.vcStart': { sheet: 1024, build: (k) => buildCheckChamber(k, CHAMBERS.vcStart), from: ['way'] },
  'deep.vcStartA': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcStart, 'a'), host: 'deep.vcStart', from: ['way'] },
  'deep.vcStartB': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcStart, 'b'), host: 'deep.vcStart', from: ['way'] },
  'deep.dwSq1': { sheet: 1024, build: (k) => buildArmouredSqueeze(k, DW_SQUEEZES.dwSq1), from: ['way'] },
  'deep.bpDw1': { sheet: 1024, build: (k) => buildBypassCorridor(k, CHAMBERS.bpDw1), from: ['way'] },
  'deep.bpDw1A': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw1, 'a'), host: 'deep.dwSq1', from: ['way'] },
  'deep.bpDw1B': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw1, 'b'), host: 'deep.dwSq1', from: ['way'] },
};
