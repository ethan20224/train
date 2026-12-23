import * as THREE from 'three';
import type { MetroMaterials } from './materials';
import { buildBoardwalk } from './boardwalk';
import { buildCanopyWalk } from './canopyWalk';
import { WalkBags, createWalkMaterials } from './walkKit';

/**
 * Canopy walk + both forest boardwalks as one build: every part is merged per material, so the whole thing is 4 draw calls
 * (oak, stainless, glass, warm LED), 5 with the west arm's glass deck. Plans and nav share src/metro/walks.ts; coordinates live in layoutMetro.ts.
 */
export interface WalksBuild {
  group: THREE.Group;
  deepMaterials: THREE.Material[];
  stats: { calls: number; triangles: number };
}

export function buildWalks(renderer: THREE.WebGLRenderer, kit: MetroMaterials): WalksBuild {
  const group = new THREE.Group();
  group.name = 'metroWalks';
  const bags = new WalkBags();
  buildCanopyWalk(bags);
  buildBoardwalk(bags, 1);
  buildBoardwalk(bags, -1);

  const mats = createWalkMaterials(renderer);
  const extra: THREE.Material[] = [];
  let triangles = 0;
  const add = (list: THREE.BufferGeometry[], mat: THREE.Material, name: string, noShadow = false, renderOrder = 0): void => {
    const g = bags.merge(list);
    if (!g) return;
    triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    if (noShadow) m.userData.noShadow = true;
    if (renderOrder) m.renderOrder = renderOrder;
    group.add(m);
  };
  add(bags.timber, mats.timber, 'walksTimber');
  add(bags.metal, mats.metal, 'walksMetal');
  add(bags.glass, kit.deep.glass, 'walksGlass', true, 3);
  if (bags.deckGlass.length) {
    // walked on, it is thicker and greener than a balustrade and shows more of what is under it than of the sky
    const deck = kit.deep.glass.clone(); deck.name = 'metroDeepWalkDeckGlass'; deck.color.setRGB(0.32, 0.46, 0.38); deck.opacity = 0.26; deck.envMapIntensity = 0.35; deck.roughness = 0.12;
    extra.push(deck);
    add(bags.deckGlass, deck, 'walksDeckGlass', true, 3);
  }
  add(bags.led, kit.deep.emissive.coveStrip, 'walksLed', true);
  return { group, deepMaterials: [mats.timber, mats.metal, ...extra], stats: { calls: group.children.length, triangles } };
}
