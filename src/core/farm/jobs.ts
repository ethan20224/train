import type { SoundJob } from '../../audio/samples';
import type { SectionJob } from '../../flagship/interior/sectionJob';
import type { StoneJob } from '../../materials/stoneJobs';
import type { DesignId } from '../../metro/trainDesigns';
import type { CavernJob } from '../../world/metro/cavern/jobs';
import type { ForestJob } from '../../world/metro/forest';

/**
 * Every job of the farm. The modules are only loaded by the worker that does the work (type imports above, dynamic ones here); each job is the
 * same function its builder falls back on.
 */
export type JobName = StoneJob | SoundJob | SectionJob | CavernJob | ForestJob | `train/${DesignId}`
  | 'hall/concourse' | 'hall/hotel' | 'hall/shops' | 'hall/safety/classic' | 'hall/safety/grand' | 'flagship/body' | 'void/discGlass' | 'void/escalators' | 'deep/escalators' | 'void/city' | 'stream/water';

type Work = (name: never) => Promise<unknown>;
/** A table of jobs in a module of its own. */
const table = <K extends string>(load: () => Promise<Record<K, () => unknown>>) => async (name: K): Promise<unknown> => (await load())[name]();
const stone: Work = table(async () => (await import('../../materials/stoneJobs')).STONE_JOBS);
const cavern: Work = table(async () => (await import('../../world/metro/cavern/jobs')).CAVERN_JOBS);
const escalators: Work = table(async () => (await import('../../world/metro/escalators')).ESCALATOR_SHAPES);
const ONE: Record<string, Work> = {
  'hall/concourse': async () => (await import('../../world/concourse')).concourseShapes(),
  'hall/hotel': async () => (await import('../../world/hotel')).hotelShapes(),
  'hall/shops': async () => (await import('../../world/shops')).shopShapes(),
  'hall/safety/classic': async () => (await import('../../world/safety')).safetyShapesClassic(),
  'hall/safety/grand': async () => (await import('../../world/safety')).safetyShapesGrand(),
  'flagship/body': async () => (await import('../../flagship/exterior/body')).bodyShapes(),
  'void/discGlass': async () => (await import('../../world/metro/discGlass')).discGlassShapes(),
  'void/city': async () => (await import('../../world/metro/threshold/centrepieces/city')).cityShapes(),
  'stream/water': async () => (await import('../../world/metro/stream')).streamWaterShape(),
  'void/escalators': escalators, 'deep/escalators': escalators,
};
const KIND: Record<string, Work> = {
  hall: stone, stone, cavern, atlas: cavern,
  forest: table(async () => (await import('../../world/metro/forest')).FOREST_JOBS),
  sound: table(async () => (await import('../../audio/samples')).SOUND_JOBS),
  section: table(async () => (await import('../../flagship/interior/sectionJob')).SECTION_JOBS),
  train: async (name: string) => (await import('../../metro/trainModel')).trainShapes(name.slice('train/'.length) as DesignId),
};
export const work = (name: JobName): Promise<unknown> => (ONE[name] ?? KIND[name.slice(0, name.indexOf('/'))]!)(name as never);
