import * as THREE from 'three';
import type { MaterialLibrary, MaterialName, PBRMaterial } from '../../core/types';

/**
 * Flagship interior materials (spec §6.5, base vibe A): walnut, honed travertine, warm plaster, brass, glass from the
 * shared library, plus a few interior-only derivatives that are CLONES of library materials (the library is never
 * mutated): deep wool (runner and private carpet), a darker lacquered bronze for handrails / balustrade shoes, the
 * interior glazing (double-sided: each pane is one polygon) and a near-black shadow-gap reveal.
 *
 * Every interior mesh carries `userData.mat` = one of these names, so the bake pipeline (Task 6) and the runtime agree
 * on what a surface is made of.
 */
export type InteriorMatName =
  | 'flagshipWalnut'
  | 'flagshipTravertine'
  | 'flagshipPlaster'
  | 'flagshipBoucle'
  | 'brass'
  | 'wool'
  | 'woolBorder'
  | 'bronze'
  | 'glassInterior'
  | 'shadowGap';

export const INTERIOR_MATS: readonly InteriorMatName[] = [
  'flagshipWalnut', 'flagshipTravertine', 'flagshipPlaster', 'flagshipBoucle', 'brass', 'wool', 'woolBorder', 'bronze', 'glassInterior', 'shadowGap',
];

/** Library material each interior material derives from (shared tile size / texture set). */
export const INTERIOR_BASE: Record<InteriorMatName, MaterialName> = {
  flagshipWalnut: 'flagshipWalnut',
  flagshipTravertine: 'flagshipTravertine',
  flagshipPlaster: 'flagshipPlaster',
  flagshipBoucle: 'flagshipBoucle',
  brass: 'brass',
  wool: 'flagshipBoucle',
  woolBorder: 'flagshipBoucle',
  bronze: 'brass',
  glassInterior: 'glass',
  shadowGap: 'flagshipPlaster',
};

export interface InteriorMaterials {
  get(name: InteriorMatName): PBRMaterial;
  /** Metres per texture repeat (from the base library material). */
  tile(name: InteriorMatName): number;
  readonly lib: MaterialLibrary;
}

const cache = new WeakMap<MaterialLibrary, InteriorMaterials>();

/** One interior material set per library (clones are made once and shared by every section). */
export function interiorMaterials(lib: MaterialLibrary): InteriorMaterials {
  const hit = cache.get(lib);
  if (hit) return hit;
  const derived = new Map<InteriorMatName, PBRMaterial>();
  const tint = (base: MaterialName, name: string, color: number, roughness?: number): PBRMaterial => {
    const m = lib.get(base).clone();
    m.name = name;
    m.color = new THREE.Color(color);
    if (roughness !== undefined) m.roughness = roughness;
    return m;
  };
  // deep bottle-green wool (bouclé loop texture, finer read at runner scale); a cream wool border
  derived.set('wool', tint('flagshipBoucle', 'flagshipWool', 0x2c4636, 1.0));
  derived.set('woolBorder', tint('flagshipBoucle', 'flagshipWoolBorder', 0xd9c6a4, 1.0));
  // dark lacquered bronze: the brass with a deeper, browner colour and a satin finish
  derived.set('bronze', tint('brass', 'flagshipBronze', 0x5b3d22, 0.38));
  // shadow gap: matte near-black plaster (reveals between panels and frames)
  derived.set('shadowGap', tint('flagshipPlaster', 'flagshipShadowGap', 0x17110c, 1.0));
  {
    const g = lib.get('glass').clone();
    g.name = 'flagshipGlassInterior';
    g.side = THREE.DoubleSide;
    derived.set('glassInterior', g);
  }
  const out: InteriorMaterials = {
    lib,
    get: (name) => derived.get(name) ?? lib.get(INTERIOR_BASE[name]),
    tile: (name) => lib.tileSize(INTERIOR_BASE[name]),
  };
  cache.set(lib, out);
  return out;
}
