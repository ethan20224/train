import type * as THREE from 'three';
import { FLAGSHIP_SECTION_IDS, type FlagshipSectionId } from '../../layout';
import { shapeLibrary } from '../../materials/shapeLibrary';
import type { Region } from '../../player/regions';
import type { InteriorMatName } from './materials';
import { buildPromenadeSection } from './promenade';

/** One section of the Flagship's interior as the farm hands it over: geometry by material name, and where people can walk. */
export interface SectionParts { regions: Region[]; meshes: Array<{ name: string; mat: InteriorMatName; bake: unknown; geometry: THREE.BufferGeometry }> }

export function sectionParts(id: FlagshipSectionId): SectionParts {
  const b = buildPromenadeSection(id, shapeLibrary);
  return { regions: b.regions, meshes: b.meshes.map((m) => ({ name: m.name, mat: m.userData.mat as InteriorMatName, bake: m.userData.bake as unknown, geometry: m.geometry })) };
}
export type SectionJob = `section/${FlagshipSectionId}`;
export const SECTION_JOBS = Object.fromEntries(FLAGSHIP_SECTION_IDS.map((id) => [`section/${id}`, () => sectionParts(id)])) as Record<SectionJob, () => SectionParts>;
