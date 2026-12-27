import type { PieceDef, ZoneBuild } from '../citadel/zones';
import { Citadel } from '../citadel/kit';
import { belvedere } from './belvedere';
import { forget, hangings } from './kit';
import { square, wires } from './square';
import { southEnd, terraces } from './terraces';
import { roof } from './vault';

/** The Undercroft in pieces: each side of the town, its south end, the belvedere, the piazza, the lanterns over it, and the rock over all. What hangs is a piece of its own beside each (index.ts moves it). */
const TOWN: Readonly<Record<string, readonly [number, (k: Citadel) => void]>> = { 'cave.north': [1024, belvedere], 'cave.square': [2048, square], 'cave.west': [1024, (k) => terraces(k, 'W')], 'cave.east': [1024, (k) => terraces(k, 'E')], 'cave.south': [1024, southEnd] };
const cloths = (id: string, make: (k: Citadel) => void): PieceDef => ({ sheet: 128, host: id, build: (k) => { let list = hangings(id); if (!list) { make(new Citadel(id, 1024, 7)); list = hangings(id); } for (const f of list ?? []) f(k); } });
export const PIECES: ZoneBuild['PIECES'] = { 'cave.vault': { sheet: 64, build: roof }, ...Object.fromEntries(Object.entries(TOWN).flatMap(([id, [sheet, make]]) => [[id, { sheet, build: (k: Citadel) => { forget(id); make(k); } } as PieceDef], [`${id}.cloth`, cloths(id, make)]])), 'cave.wires': { sheet: 64, build: wires, bake: 60000 } };
