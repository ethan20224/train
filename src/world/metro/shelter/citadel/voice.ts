import type { Voice } from '../../../../audio/shelterAudio';
import { DEEP_VOICES } from '../deepSec/sound';
import { LOCK_VOICES } from '../greatLock/sound';
import { LIFE_VOICES } from '../lifePlant/sound';
import { STORE_VOICES } from '../store/sound';
import { CAVE_VOICES } from '../undercroft/sound';

/** Everything that is heard in the citadel: loops that swell and fade, and things that happen once. Levels are read once a frame (audio/shelterAudio.ts). */
export const citadelVoices: readonly Voice[] = [...DEEP_VOICES, ...LOCK_VOICES, ...LIFE_VOICES, ...CAVE_VOICES, ...STORE_VOICES];
