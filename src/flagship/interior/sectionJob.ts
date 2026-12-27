import type * as THREE from 'three';
import { FLAGSHIP_SECTION_IDS, type FlagshipSectionId } from '../../layout';
import { shapeLibrary } from '../../materials/shapeLibrary';
import type { Region } from '../../player/regions';
import { tick } from './foliage';
import type { InteriorMatName } from './materials';
import { buildPromenadeSection } from './promenade';

export interface SectionInstanceData { matrix: Float32Array; color: Float32Array | null }
export interface SectionMeshPart {
  name: string;
  mat: InteriorMatName;
  bake: unknown;
  geometry: THREE.BufferGeometry;
  position?: [number, number, number];
  renderOrder?: number;
  animated?: boolean;
  occluder?: boolean;
  vertexColors?: boolean;
  instance?: { id: number; count: number; sphere: [number, number, number, number] | null };
}
export interface SectionLodData { name: string; position: [number, number, number]; levels: Array<{ mesh: number | null; distance: number }> }

/** One section of the Flagship's interior as the farm hands it over: geometry by material name, and where people can walk. */
export interface SectionParts {
  regions: Region[];
  meshes: SectionMeshPart[];
  instances?: SectionInstanceData[];
  lods?: SectionLodData[];
}

export function sectionParts(id: FlagshipSectionId): SectionParts {
  const b = buildPromenadeSection(id, shapeLibrary);
  const instances: SectionInstanceData[] = [];
  const instIds = new Map<THREE.InstancedBufferAttribute, number>();
  const meshIdx = new Map<THREE.Object3D, number>();
  const meshes: SectionMeshPart[] = b.meshes.map((m, i) => {
    meshIdx.set(m, i);
    const part: SectionMeshPart = { name: m.name, mat: m.userData.mat as InteriorMatName, bake: m.userData.bake as unknown, geometry: m.geometry };
    if (m.position.x !== 0 || m.position.y !== 0 || m.position.z !== 0) part.position = [m.position.x, m.position.y, m.position.z];
    if (m.renderOrder !== 0) part.renderOrder = m.renderOrder;
    if (m.onBeforeRender === tick) part.animated = true;
    if (typeof m.userData.occluder === 'boolean') part.occluder = m.userData.occluder;
    if (!Array.isArray(m.material) && m.material.vertexColors && !(m as THREE.InstancedMesh).isInstancedMesh) part.vertexColors = true;
    const im = m as THREE.InstancedMesh;
    if (im.isInstancedMesh) {
      let iid = instIds.get(im.instanceMatrix);
      if (iid === undefined) {
        iid = instances.length;
        instIds.set(im.instanceMatrix, iid);
        instances.push({
          matrix: im.instanceMatrix.array as Float32Array,
          color: im.instanceColor ? (im.instanceColor.array as Float32Array) : null,
        });
      }
      const s = im.boundingSphere;
      part.instance = { id: iid, count: im.count, sphere: s ? [s.center.x, s.center.y, s.center.z, s.radius] : null };
    }
    return part;
  });
  const lods: SectionLodData[] = [];
  b.group.traverse((o) => {
    if (!(o as THREE.LOD).isLOD) return;
    const l = o as THREE.LOD;
    lods.push({
      name: l.name,
      position: [l.position.x, l.position.y, l.position.z],
      levels: l.levels.map((lv) => ({ mesh: meshIdx.get(lv.object) ?? null, distance: lv.distance })),
    });
  });
  return {
    regions: b.regions,
    meshes,
    ...(instances.length ? { instances } : {}),
    ...(lods.length ? { lods } : {}),
  };
}
export type SectionJob = `section/${FlagshipSectionId}`;
export const SECTION_JOBS = Object.fromEntries(FLAGSHIP_SECTION_IDS.map((id) => [`section/${id}`, () => sectionParts(id)])) as Record<SectionJob, () => SectionParts>;
