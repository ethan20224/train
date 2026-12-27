/**
 * Power and air of the Life Plant, worked out rather than claimed (pure; scripts/citadel/lifeplant-figures.ts checks every sum). The board, the switchboard,
 * the plaques and the welcome hall's capacity plaque all read from here.
 *
 * The loop: people turn food and oxygen into carbon dioxide. Towers take it out of the air. A Bosch reactor turns it, with hydrogen, into water and carbon.
 * The cells split water into oxygen, which is breathed, and hydrogen, which goes back to the reactor. Algae and the garden do a small share of the same.
 */
const G = { o2: 31.998, h2: 2.016, h2o: 18.015, co2: 44.009, c: 12.011 } as const;
export const PEOPLE = 4000;

// ---- the spring ----------------------------------------------------------------------------------------------------------------------------
/** A bore into hot rock; the water gives its heat to a second fluid that boils at blood heat, and goes back down (a binary cycle: nothing is burned, nothing gets out). */
export const WELL = { depthM: 1900, flowKgS: 95, hotC: 140, backC: 72, barHead: 6.2 } as const;
/** Heat taken from the water (MW), the share a cycle this cool can turn into current, and what comes out. */
export const HEAT_MW = (WELL.flowKgS * 4.2 * (WELL.hotC - WELL.backC)) / 1000, CYCLE = 0.09, TURBINE_MW = HEAT_MW * CYCLE;
/** The rest warms the houses, the fountain and the baths, and then the cold aquifer, by so many degrees. */
export const COOLING = { flowKgS: 295, coldC: 11, warmC: 11 + ((HEAT_MW - TURBINE_MW) * 1000) / (295 * 4.2) } as const;
export const TURBINE = { name: 'Clara', rpm: 1500, hz: 50 } as const;

// ---- the air -------------------------------------------------------------------------------------------------------------------------------
/** Oxygen a person uses in a day (kg), and carbon dioxide given back per oxygen used (by molecules: a diet of grain and beans). */
const BREATH_KG = 0.84, RQ = 0.92, GREEN = 0.04, GREEN_Q = 1.36;
const o2 = (PEOPLE * BREATH_KG) / G.o2, green = o2 * GREEN, cells = o2 - green, co2 = o2 * RQ, bosch = co2 - green / GREEN_Q; // kmol a day
/** Everything in kilograms a day. CO2 + 2 H2 = C + 2 H2O in the reactor; 2 H2O = 2 H2 + O2 in the cells. */
export const LOOP = {
  oxygen: o2 * G.o2, byCells: cells * G.o2, byGreen: green * G.o2, waterSplit: 2 * cells * G.h2o, hydrogen: 2 * cells * G.h2,
  co2: co2 * G.co2, toReactor: bosch * G.co2, hydrogenUsed: 2 * bosch * G.h2, waterBack: 2 * bosch * G.h2o, carbon: bosch * G.c,
  /** What is left over is the hydrogen that was in the food. It goes up the old flue, through a valve that only opens outward. */
  hydrogenLeft: 2 * (cells - bosch) * G.h2, waterFromSpring: 2 * (cells - bosch) * G.h2o,
} as const;
/** Oxygen kept in the three bottles over the cells, and how long everybody could breathe it with the cells shut down. */
export const STORE = { m3: 12, bar: 150, kg: 12 * 150 * 1.31, hours: (12 * 150 * 1.31) / ((PEOPLE * BREATH_KG) / 24) } as const;
/** 50 kWh for a kilogram of hydrogen, as good cells do. */
export const CELLS_KW = (LOOP.hydrogen * 50) / 24;

// ---- who uses the current (kW) -------------------------------------------------------------------------------------------------------------
export const USES: ReadonlyArray<readonly [string, number]> = [['Oxygen cells', Math.round(CELLS_KW)], ['Garden and algae lamps', 285], ['Fans and towers', 240], ['Light', 235], ['Kitchens, laundry, baths', 130], ['Pumps', 95], ['Lifts and workshops', 65]];
export const USE_KW = USES.reduce((s, [, v]) => s + v, 0);
export const POWER = { springMW: Math.round(TURBINE_MW * 100) / 100, useMW: Math.round(USE_KW / 10) / 100 } as const;
/** The spring gives more than the shelter uses, and nothing is burned: power and air have no end date. */
export const ENDLESS = POWER.springMW > POWER.useMW && LOOP.oxygen <= LOOP.byCells + LOOP.byGreen + 1e-6;

// ---- now -----------------------------------------------------------------------------------------------------------------------------------
/** In words, for any board that wants to say it. */
export const STATUS = { air: 'MADE HERE', surfaceAir: 'NOT NEEDED', power: 'SPRING 100 %', diesel: 'STANDBY' } as const;
export interface Now { o2: number; co2: number; humidity: number; springMW: number; useMW: number }
/** What the instruments read at a moment (seconds): people breathe, towers change over, somebody puts a kettle on. */
export function airNow(t: number, out: Now = { o2: 0, co2: 0, humidity: 0, springMW: 0, useMW: 0 }): Now {
  const s = (period: number, phase = 0): number => Math.sin((t * Math.PI * 2) / period + phase);
  out.o2 = 20.93 + 0.02 * s(230) + 0.012 * s(61, 1); out.co2 = 612 + 16 * s(192) + 7 * s(47, 2); out.humidity = 47 + 1.4 * s(310, 0.5); out.springMW = POWER.springMW + 0.012 * s(83) + 0.006 * s(19, 1); out.useMW = POWER.useMW + 0.03 * s(140, 2) + 0.012 * s(23); return out;
}
/** One tower in four is being driven clean at any moment: which, and how far it has got (0..1). `load`: how full each bed is. */
export const TOWERS = 4, TURN = 48;
export function beds(t: number, load: number[] = [0, 0, 0, 0]): { cleaning: number; at: number; load: number[] } {
  const p = t / TURN, n = Math.floor(p), at = p - n, cleaning = ((n % TOWERS) + TOWERS) % TOWERS;
  for (let i = 0; i < TOWERS; i++) { const since = (((n - i) % TOWERS) + TOWERS) % TOWERS; load[i] = since === 0 ? 1 - Math.min(1, at * 1.08) : (since - 1 + at) / (TOWERS - 1); }
  return { cleaning, at, load };
}
