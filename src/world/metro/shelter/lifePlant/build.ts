import type { ZoneBuild } from '../citadel/zones';
import { board, cells, handwheel, towers } from './air';
import { control } from './control';
import { algae, nook } from './green';
import { hall } from './hall';
import { fan } from './moving';
import { exchangers, well } from './spring';
import { balls, rotor, spare, turbine } from './turbine';

/** The Life Plant, piece by piece: the hall first, then what is seen from its door, then the corners, then the parts that move (host: whose light they stand in). */
export const PIECES: ZoneBuild['PIECES'] = {
  'life.hall': { sheet: 1536, build: hall }, 'life.algae': { sheet: 768, build: algae }, 'life.turbine': { sheet: 1024, build: turbine }, 'life.control': { sheet: 1536, build: control },
  'life.spare': { sheet: 512, build: spare }, 'life.towers': { sheet: 768, build: towers }, 'life.cells': { sheet: 1024, build: cells }, 'life.board': { sheet: 1024, build: board }, 'life.well': { sheet: 768, build: well }, 'life.exchangers': { sheet: 768, build: exchangers }, 'life.nook': { sheet: 768, build: nook },
  'life.rotor': { sheet: 64, build: rotor, host: 'life.turbine' }, 'life.balls': { sheet: 64, build: balls, host: 'life.turbine' }, 'life.fan': { sheet: 64, build: fan, host: 'life.hall' }, 'life.wheel': { sheet: 64, build: handwheel, host: 'life.towers' },
};
