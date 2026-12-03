import { FLAGSHIP, FLAGSHIP_DOORS, ISLANDS, PLAYER, flagshipSectionLocal, type FlagshipSectionId } from '../layout';
import { inRegion, type Region } from '../player/regions';
import { inTrainRegion } from '../player/navigation';

/**
 * Boarding (Phase 3 Task 3, spec 7): door-threshold regions from platforms FW / FE into Deck 1 at every
 * FLAGSHIP_DOORS opening, walkable only while the train stands docked AND both its own doors and the platform doors
 * stand fully open (which needs a Flagship ticket); and the "aboard" test behind the 'aboard' hold.
 *
 * Train-local frame (x across, y above the rail top, z from the nose); world = local + flagshipDockedOffset().
 * Deck-1 floor is local y 1.1 = platform top (world 0), so a threshold is flat.
 *  - threshold: x from 5 cm onto the platform's walkable edge (island long edge minus the 0.6 m nav inset) to 5 cm into
 *    the Deck-1 floor (inner skin minus the wall clearance); z: the train door's clear width minus the wall clearance.
 *  - Deck-1 landing for each door: the Atrium portal opens onto the existing Deck-1 hall (promenade.ts); the forward
 *    guest door opens into the Library's Deck-1 hall (enclosed by its two partitions); the aft guest door into a
 *    vestibule across the Suites II hall (its rooms come in Phases 4-6).
 */
const C = PLAYER.wallClearance;
const DECK1_Y = FLAGSHIP.deckFloorAboveRail[0];
/** Island nav inset from the long edges (navigation.ts: islands are walkable to 0.6 m from the track edge). */
const ISLAND_INSET = 0.6;
const INNER = 2.8; // interior inner skin at deck 1 (body 3.0 - 0.2)

export interface DoorState {
  /** Platform doors on track F, 0 shut .. 1 open. */
  platform: number;
  /** The Flagship's own doors, 0 .. 1. */
  train: number;
}
/** Written every frame by platform safety (world/safety.ts). */
export const flagshipDoorState: DoorState = { platform: 0, train: 0 };
const doorsOpen = (): boolean => flagshipDoorState.platform >= 0.999 && flagshipDoorState.train >= 0.999;

const fw = ISLANDS.find((i) => i.id === 'FW')!;
const fe = ISLANDS.find((i) => i.id === 'FE')!;
const sectionOf = (offset: number): FlagshipSectionId => {
  const s = FLAGSHIP.sections.find((sec) => {
    const { z0, z1 } = flagshipSectionLocal(sec.id);
    return offset > z0 && offset < z1;
  });
  return s!.id;
};

/** Threshold regions (train-local), one per door per side. */
export function thresholdRegions(): Region[] {
  const out: Region[] = [];
  const xPlatW = fw.xMax - ISLAND_INSET - 0.05; // world == local x (track F centre x 0)
  const xPlatE = fe.xMin + ISLAND_INSET + 0.05;
  for (const d of FLAGSHIP_DOORS) {
    const half = d.width / 2 - C;
    out.push({ xMin: xPlatW, xMax: -INNER + C + 0.05, zMin: d.offset - half, zMax: d.offset + half, y: DECK1_Y, when: doorsOpen, strict: true });
    out.push({ xMin: INNER - C - 0.05, xMax: xPlatE, zMin: d.offset - half, zMax: d.offset + half, y: DECK1_Y, when: doorsOpen, strict: true });
  }
  return out;
}

/** Deck-1 landings behind the guest doors (the Atrium's hall is part of its section's regions). */
export function landingRegions(): Region[] {
  const out: Region[] = [];
  for (const d of FLAGSHIP_DOORS) {
    if (d.id === 'atrium') continue;
    const id = sectionOf(d.offset);
    if (id === 'library') {
      // the Library's Deck-1 hall between its partitions at the gallery ends (promenade.ts: partition at v.z0 / v.z1)
      const { z0, z1 } = flagshipSectionLocal(id);
      const v0 = z0 + 0.85; // gallery void z0 (layout: 29.45 local) ; partitions stand there
      const v1 = z1 - 0.85;
      out.push({ xMin: -INNER + C, xMax: INNER - C, zMin: v0 + 0.15 + C, zMax: v1 - 0.15 - C, y: DECK1_Y });
    } else {
      out.push({ xMin: -INNER + C, xMax: INNER - C, zMin: d.offset - d.width / 2 - 1.2, zMax: d.offset + d.width / 2 + 1.2, y: DECK1_Y });
    }
  }
  return out;
}

/** Every boarding region (train-local): thresholds first, then the Deck-1 landings. */
export function boardingRegions(): Region[] {
  return [...thresholdRegions(), ...landingRegions()];
}

const OFFSET_Z = FLAGSHIP.noseZ;
const thresholds = thresholdRegions();
/** Feet (world) inside a door threshold (any door, either side; gates ignored). */
export function inThreshold(x: number, y: number, z: number): boolean {
  if (Math.abs(y) > 0.6) return false;
  const lz = z - OFFSET_Z;
  return thresholds.some((r) => inRegion(r, x, lz));
}

/** True whenever the feet (world) stand in any of the train's regions: the train holds for them (spec 7). */
export function isAboard(feet: { x: number; y: number; z: number }): boolean {
  return inTrainRegion(feet.x, feet.y, feet.z);
}
