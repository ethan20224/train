import * as THREE from 'three';
import type { MaterialLibrary } from '../../../../core/types';
import type { TrainState } from '../../../../metro/timetable';
import { buildBoard, type DepartureBoard } from './board';
import { buildCity, type CityTrain } from './city';
import { surfaceMaterial } from './kit';
import { buildPendulum, type Pendulum } from './pendulum';

/** The three Threshold centrepieces (layout: THRESHOLD_CENTREPIECES): Foucault pendulum, split-flap departure board, living city model. */
export interface Centrepieces {
  group: THREE.Group;
  /** Once per simulation step. `etas`: seconds to the next arrival per track, in TRACKS order. */
  update(dt: number, trains: readonly TrainState[], etas: () => ReadonlyArray<number | null>): void;
  /** Shows the present timetable at once, after it has been run forward for a fixed camera. */
  stage(trains: readonly TrainState[], etas: ReadonlyArray<number | null>): void;
  snapshot(): { pendulum: ReturnType<Pendulum['snapshot']>; board: ReturnType<DepartureBoard['snapshot']>; city: CityTrain[] };
  stats: Record<'pendulum' | 'board' | 'city', { calls: number; triangles: number }>;
}

export function buildCentrepieces(lib: MaterialLibrary): Centrepieces {
  const group = new THREE.Group();
  group.name = 'thresholdCentrepieces';
  const metal = surfaceMaterial('centreMetal');
  const pendulum = buildPendulum(metal), board = buildBoard(metal), city = buildCity(lib, metal);
  group.add(pendulum.group, board.group, city.group);
  return {
    group,
    update(dt, trains, etas) { pendulum.update(dt); board.update(dt, etas); city.update(trains); },
    stage(trains, etas) { board.snap(etas); city.update(trains); },
    snapshot: () => ({ pendulum: pendulum.snapshot(), board: board.snapshot(), city: city.snapshot() }),
    stats: { pendulum: pendulum.stats, board: board.stats, city: city.stats },
  };
}
