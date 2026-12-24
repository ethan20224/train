/** Power and air of the Life Plant (package 2 fills the board in; the welcome hall's plaque reads whether they ever run out). */
export const POWER = { springMW: 2.4, useMW: 1.9 } as const;
/** The spring gives more than the shelter uses, and nothing is burned: power and air have no end date. */
export const ENDLESS = POWER.springMW > POWER.useMW;
