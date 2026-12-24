/** What is in store (package 4 fills the lines in; the welcome hall's plaque reads the total): tonnes of dry food, and how long it lasts. */
export const PEOPLE = 4000, RATION_KG = 0.68;
export const STORES = { store1: 1728, store2: 4250, store3: 4102 } as const;
export const TOTAL_T = STORES.store1 + STORES.store2 + STORES.store3;
export const DAYS = Math.floor((TOTAL_T * 1000) / (PEOPLE * RATION_KG)), YEARS = Math.floor(DAYS / 365.25);
