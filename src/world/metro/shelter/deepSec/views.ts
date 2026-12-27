import { CITADEL } from '../../../../layoutMetro';
import { EYE, view, type View } from '../citadel/view';
import type { DeepSecurity } from './state';

/** Fixed cameras and deterministic stages for the Deep Way security structures and the Garden Tunnel disguised bypass. */
const Y1 = -37.7, Y2 = -65.2, YG = CITADEL.tunnel.y;
const E1 = Y1 + EYE, E2 = Y2 + EYE, EG = YG + EYE, STOOP = 1.44;

export const DEEP_VIEWS = {
  deepvcstart: view([-4.3, E1, 133.95], [-4.3, Y1 + 1.48, 136.6], 76, 'From the landing above the Command Gallery: the start Human Check chamber closing Run 0.'),
  deepvcstartin: view([-4.95, E1, 136.95], [-3.45, Y1 + 1.38, 137.9], 86, 'Inside vcStart: cream enamel, glowing eye-lens mid-scan, Warm/Pulse dials, and the north exit bulkhead.'),
  deepsq1: view([1.8, E1, 141.25], [4.4, Y1 + 1.0, 141.0], 74, 'Run 1 west approach: concrete collar, brass plaque, sideways sign, and mouth of Deep Way Squeeze I.'),
  deepsq1in: view([4.6, Y1 + STOOP, 141.0], [9.9, Y1 + 1.05, 141.0], 84, 'Stooped inside Deep Way Squeeze I: rolled pressure-hull ribs, brass grab rails, and warm caged lamps.'),
  deepbp1: view([1.15, E1, 140.25], [1.75, Y1 + 1.25, 142.3], 72, 'Run 1 north wall: disguised flush concrete slab for Level Bypass I, subtle brass emblem and status pin.'),
  deepbp1in: view([5.2, E1, 143.35], [7.1, Y1 + 1.32, 144.75], 82, 'Inside Level Bypass I: wide cream-enamel corridor, structural ribs, and Human Check scanner bay.'),
  deepvcmid: view([66.2, -64.71 + EYE, 96.4], [66.4, Y2 + 1.35, 93.6], 72, 'Approaching vcMid down Run 8: riveted steel arch, Human Check signboard, and flanking opal sconces.'),
  deepvcmidin: view([67.05, E2, 92.9], [65.5, Y2 + 1.38, 91.6], 88, 'Inside vcMid after clearing the scan: green readout, exit door open toward the shifted rest benches.'),
  deepsq2: view([66.1, E2, 70.6], [66.4, Y2 + 1.0, 67.6], 74, 'Run 9 north approach clear of the rest benches: concrete collar and mouth of Deep Way Squeeze II.'),
  deepsq2in: view([66.4, Y2 + STOOP, 66.9], [66.4, Y2 + 1.05, 61.5], 84, 'Stooped inside Deep Way Squeeze II looking south toward the Great Lock balcony end.'),
  deepbp2: view([65.7, E2, 69.95], [67.7, Y2 + 1.25, 69.45], 72, 'Run 9 east wall: disguised flush concrete slab for Level Bypass II.'),
  deepbp2in: view([68.75, E2, 66.25], [70.15, Y2 + 1.32, 64.35], 82, 'Inside Level Bypass II: cream-enamel bypass corridor with Human Check cabinet mid-scan.'),
  tunnelbp: view([53.25, EG, 48.95], [53.55, YG + 1.15, 47.0], 74, 'Garden Tunnel south wall: disguised flush tile slab cutting into the curved vault with proud concrete collar.'),
  tunnelbpin: view([56.4, EG, 45.95], [58.35, YG + 1.3, 44.65], 82, 'Inside the Garden Tunnel bypass corridor: wide level route with Human Check cleared and exit door open.'),
} as const satisfies Record<string, View>;

type Stage = Parameters<DeepSecurity['stage_']>[0];
export const DEEP_STAGES: Partial<Record<string, Stage>> = {
  deepvcstart: {},
  deepvcstartin: { entry: { vcStart: 'a' }, scan: { vcStart: 0.52 } },
  deepsq1: {},
  deepsq1in: {},
  deepbp1: {},
  deepbp1in: { entry: { bpDw1: 'a' }, scan: { bpDw1: 0.55 } },
  deepvcmid: {},
  deepvcmidin: { entry: { vcMid: 'a' }, done: ['vcMid'], open: ['vcMidB'] },
  deepsq2: {},
  deepsq2in: {},
  deepbp2: {},
  deepbp2in: { entry: { bpDw2: 'a' }, scan: { bpDw2: 0.48 } },
  tunnelbp: {},
  tunnelbpin: { entry: { bpGarden: 'a' }, done: ['bpGarden'], open: ['bpGardenB'] },
};
