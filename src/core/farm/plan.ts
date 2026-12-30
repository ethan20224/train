import type { HallVersion } from '../hallVersion';
import type { JobName } from './jobs';

/** What the start needs from the farm, roughly in the order the builders ask for it, the long ones first. The sound only has to be there at the visitor's click. */
const HALL: Record<HallVersion, readonly JobName[]> = {
  classic: ['hall/hotel', 'hall/shops'],
  grand: ['hall/hotel', 'hall/concourse', 'hall/shops', 'hall/cream', 'hall/siena', 'hall/verde', 'hall/ashlar', 'hall/limestone', 'hall/barrierFW', 'hall/barrierFE', 'hall/barrierA', 'hall/barrierVerde'],
};
const VOID = (hall: HallVersion): readonly JobName[] => [`forest/shapes/${hall}`, 'forest/bark', 'forest/ground', 'void/discGlass', 'void/escalators', 'deep/escalators', 'void/city', 'stream/water', 'train/meridian', 'train/vesper', 'train/halcyon', 'train/vesperClassic'];
const CAVERN: readonly JobName[] = ['cavern/banyan', 'cavern/livingWall', 'cavern/cliff', 'cavern/shell', 'cavern/terraces', 'cavern/rock', 'atlas/garden', 'atlas/jungle'];
export const metroJobs = (hall: HallVersion): JobName[] => [...(hall === 'grand' ? CAVERN : []), ...VOID(hall)];
export const startJobs = (hall: HallVersion): JobName[] => [...HALL[hall], `hall/safety/${hall}`, 'flagship/body', 'stone/white', 'stone/honed', 'stone/onyx', 'stone/brushed', ...metroJobs(hall)];
export const SOUND: readonly JobName[] = ['sound/hall', 'sound/deep', 'sound/brown', 'sound/white', 'sound/pinkA', 'sound/pinkB'];
