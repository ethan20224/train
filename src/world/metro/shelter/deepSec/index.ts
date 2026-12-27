import type { ZoneContext, ZoneLive, ZoneModule } from '../citadel/zones';
import { CHAMBERS, DEEP_WAY_CHAMBER_IDS } from './config';
import { createChamberLive } from './live';

/** Runtime module for the Restored-only Deep Way security zone (`vcStart`, `vcMid`, `dwSq1`, `dwSq2`, `bpDw1`, `bpDw2`). */
function liveDeep(c: ZoneContext): ZoneLive {
  const before = new Set(c.group.children);
  const chamberLive = createChamberLive({
    group: c.group,
    chambers: DEEP_WAY_CHAMBER_IDS.map((id) => CHAMBERS[id]),
    leafOf: (id) => c.piece(`deep.${id}`)?.group,
  });
  for (const child of c.group.children) {
    if (!before.has(child)) child.userData.from = ['way', 'lock'];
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
}

export const deep: ZoneModule = { warm: () => [], live: liveDeep };
