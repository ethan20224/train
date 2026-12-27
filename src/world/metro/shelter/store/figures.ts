/**
 * What is in store, in tonnes of dry food, and how long it lasts. The stock board, the racks and the welcome hall's plaque all read these numbers
 * (scripts/citadel/store-test.ts adds them up).
 */
export const PEOPLE = 4000, RATION_KG = 0.68;
export type LineId = 'wheat' | 'rice' | 'pulses' | 'oats' | 'pasta' | 'sugar' | 'oil' | 'milk' | 'fruit' | 'salt';
export interface Line { readonly id: LineId; readonly name: string; /** a word for stencils */ readonly short: string; /** tonnes in Stores 1, 2 and 3 */ readonly t: readonly [number, number, number]; readonly kcal: number; /** colour of its beams, flags and stencils: linear, and as ink */ readonly c: readonly [number, number, number]; readonly ink: string }
export const LINES: readonly Line[] = [
  { id: 'wheat', name: 'WHEAT AND FLOUR', short: 'WHEAT', t: [360, 2700, 840], kcal: 3400, c: [0.62, 0.36, 0.06], ink: '#c9942f' },
  { id: 'rice', name: 'RICE', short: 'RICE', t: [216, 950, 284], kcal: 3600, c: [0.07, 0.16, 0.27], ink: '#4d7396' },
  { id: 'pulses', name: 'BEANS, LENTILS, PEAS', short: 'BEANS', t: [288, 0, 1362], kcal: 3400, c: [0.09, 0.2, 0.07], ink: '#577f49' },
  { id: 'oats', name: 'OATS AND BARLEY', short: 'OATS', t: [144, 600, 106], kcal: 3700, c: [0.38, 0.1, 0.035], ink: '#a8532f' },
  { id: 'pasta', name: 'PASTA AND BISCUIT', short: 'BISCUIT', t: [216, 0, 344], kcal: 3800, c: [0.58, 0.19, 0.04], ink: '#cf7a30' },
  { id: 'sugar', name: 'SUGAR, HONEY, JAM', short: 'SUGAR', t: [144, 0, 286], kcal: 3600, c: [0.42, 0.13, 0.12], ink: '#b8605a' },
  { id: 'oil', name: 'OILS AND FATS', short: 'OIL', t: [144, 0, 296], kcal: 8800, c: [0.3, 0.27, 0.06], ink: '#98903a' },
  { id: 'milk', name: 'DRIED MILK, EGG, CHEESE', short: 'MILK', t: [72, 0, 288], kcal: 4900, c: [0.55, 0.5, 0.4], ink: '#cfc4a4' },
  { id: 'fruit', name: 'DRIED FRUIT AND VEGETABLES', short: 'FRUIT', t: [72, 0, 218], kcal: 2900, c: [0.18, 0.05, 0.1], ink: '#7d4560' },
  { id: 'salt', name: 'SALT, YEAST, TEA, COFFEE', short: 'TEA', t: [72, 0, 78], kcal: 600, c: [0.045, 0.2, 0.19], ink: '#3f8580' },
];
export const lineOf = (id: LineId): Line => LINES.find((l) => l.id === id)!;
const sum = (i: 0 | 1 | 2): number => LINES.reduce((a, l) => a + l.t[i], 0);
export const STORES = { store1: sum(0), store2: sum(1), store3: sum(2) } as const;
export const TOTAL_T = STORES.store1 + STORES.store2 + STORES.store3;
/** One pallet, in tonnes: Store 1 is counted in these. */
export const PALLET_T = 0.8;
export const DAY_T = (PEOPLE * RATION_KG) / 1000;
export const DAYS = Math.floor((TOTAL_T * 1000) / (PEOPLE * RATION_KG)), YEARS = Math.floor(DAYS / 365.25);
/** Kilocalories a head a day, to the nearest ten. */
export const KCAL = Math.round((LINES.reduce((a, l) => a + (l.t[0] + l.t[1] + l.t[2]) * l.kcal, 0) / TOTAL_T) * RATION_KG / 10) * 10;
