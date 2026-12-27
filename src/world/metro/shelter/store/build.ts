import type { ZoneBuild } from '../citadel/zones';
import { BACK_PIECES } from './back';
import { CRANE_PIECES } from './crane';
import { FRONT_PIECES } from './front';
import { RACK_PIECES } from './racks';

/** The Long Store, piece by piece: what stands by the gate first, then the racks, the far end, and what moves overhead. */
export const PIECES: ZoneBuild['PIECES'] = { ...FRONT_PIECES, ...RACK_PIECES, ...BACK_PIECES, ...CRANE_PIECES };
