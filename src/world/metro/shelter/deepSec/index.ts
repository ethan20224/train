import type { Neighbour, ZoneId } from '../citadel/plan';
import type { ZoneContext, ZoneLive, ZoneModule } from '../citadel/zones';
import { CHAMBERS, DEEP_WAY_CHAMBER_IDS, type ChamberId } from './config';
import { createChamberLive, warmChambers } from './live';

/** Runtime modules for the Restored-only Deep Way security chambers (split into upper `deepStart` and lower `deepEnd`, plus combined `deep`). */
const makeLive = (ids: readonly ChamberId[], from: readonly (ZoneId | Neighbour)[]) => (c: ZoneContext): ZoneLive => {
  const before = new Set(c.group.children);
  const chamberLive = createChamberLive({
    group: c.group,
    chambers: ids.map((id) => CHAMBERS[id]),
    leafOf: (id) => c.piece(`deep.${id}`)?.group,
  });
  for (const child of c.group.children) {
    if (!before.has(child)) child.userData.from = [...from];
  }
  let elapsed = 0;
  return {
    update(dt) {
      elapsed += Math.max(0, dt);
      chamberLive.update(dt, elapsed);
    },
    dispose() {
      chamberLive.dispose();
    },
  };
};

export const deepStart: ZoneModule = { warm: warmChambers, live: makeLive(['vcStart', 'bpDw1'], ['way']) };
export const deepEnd: ZoneModule = { warm: () => [], live: makeLive(['vcMid', 'bpDw2'], ['way', 'lock']) };
export const deep: ZoneModule = { warm: warmChambers, live: makeLive(DEEP_WAY_CHAMBER_IDS, ['way', 'lock']) };
