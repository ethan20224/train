import type { ZoneBuild } from '../citadel/zones';
import { concourse } from './concourse';
import { DOOR_PARTS } from './doors';
import { vault } from './hall';
import { landing } from './landing';
import { line, plant } from './line';
import { POOL_PIECES } from './pool';
import { dress, wash } from './wash';

/** The Great Lock, piece by piece: the vault first (it is what is seen from anywhere), then the floor under it from west to east, then the parts that move. */
export const PIECES: ZoneBuild['PIECES'] = {
  'lock.vault': { sheet: 1536, build: vault }, 'lock.concourse': { sheet: 2560, build: concourse }, 'lock.landing': { sheet: 1536, build: landing }, 'lock.line': { sheet: 1536, build: line }, 'lock.plant': { sheet: 768, build: plant }, 'lock.wash': { sheet: 1024, build: wash }, 'lock.dress': { sheet: 1536, build: dress },
  ...DOOR_PARTS, ...POOL_PIECES,
};
