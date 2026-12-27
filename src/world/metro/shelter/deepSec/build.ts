import type { ZoneBuild } from '../citadel/zones';
import { CHAMBERS, DW_SQUEEZES } from './config';
import { buildArmouredSqueeze, buildBypassCorridor, buildChamberLeaf, buildCheckChamber } from './kit';

/**
 * Restored-only Deep Way security pieces: two riveted Human-Verification chambers (vcStart, vcMid),
 * two 7-metre armoured squeezes (dwSq1, dwSq2), and two disguised flush armoured bypass corridors (bpDw1, bpDw2).
 * Each static piece stays well under the 12-lamp CITADEL_MORE shader limit (3, 6, or 5 lamps).
 */
export const PIECES: ZoneBuild['PIECES'] = {
  'deep.vcStart': { sheet: 1024, build: (k) => buildCheckChamber(k, CHAMBERS.vcStart), from: ['way'] },
  'deep.vcStartA': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcStart, 'a'), host: 'deep.vcStart', from: ['way'] },
  'deep.vcStartB': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcStart, 'b'), host: 'deep.vcStart', from: ['way'] },
  'deep.dwSq1': { sheet: 1024, build: (k) => buildArmouredSqueeze(k, DW_SQUEEZES.dwSq1), from: ['way'] },
  'deep.bpDw1': { sheet: 1024, build: (k) => buildBypassCorridor(k, CHAMBERS.bpDw1), from: ['way'] },
  'deep.bpDw1A': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw1, 'a'), host: 'deep.dwSq1', from: ['way'] },
  'deep.bpDw1B': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw1, 'b'), host: 'deep.dwSq1', from: ['way'] },
  'deep.vcMid': { sheet: 1024, build: (k) => buildCheckChamber(k, CHAMBERS.vcMid), from: ['way', 'lock'] },
  'deep.vcMidA': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcMid, 'a'), host: 'deep.vcMid', from: ['way', 'lock'] },
  'deep.vcMidB': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.vcMid, 'b'), host: 'deep.vcMid', from: ['way', 'lock'] },
  'deep.dwSq2': { sheet: 1024, build: (k) => buildArmouredSqueeze(k, DW_SQUEEZES.dwSq2), from: ['way', 'lock'] },
  'deep.bpDw2': { sheet: 1024, build: (k) => buildBypassCorridor(k, CHAMBERS.bpDw2), from: ['way', 'lock'] },
  'deep.bpDw2A': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw2, 'a'), host: 'deep.dwSq2', from: ['way', 'lock'] },
  'deep.bpDw2B': { sheet: 256, build: (k) => buildChamberLeaf(k, CHAMBERS.bpDw2, 'b'), host: 'deep.dwSq2', from: ['way', 'lock'] },
};
