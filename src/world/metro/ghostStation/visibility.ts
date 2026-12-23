import { GHOST_STATION as G, OCULUS, THRESHOLD, VOID } from '../../../layoutMetro';
import { DOOR_AT, EAST_X } from './plan';

/** What to draw of the Ghost Station, and what of the world around it, from the camera. Pure. */
export type GhostTier = 'hidden' | 'glimpse' | 'inside';
export interface GhostView { tier: GhostTier; hideVoid: boolean; hideSurface: boolean }

interface V3 { x: number; y: number; z: number }
/** The camera is behind the void wall at the station's level, or in the first run of the service tunnel, looking back through the iron door. */
export const insideStation = (c: V3): boolean =>
  c.y > G.bedY - 0.5 && c.y < G.springY + G.rise && c.z > 78 && c.z < (Math.abs(c.x - G.tunnel.x) < 2 ? G.zMax + 10 : G.zMax + 1) && c.x > 0 && c.x < 26 && Math.hypot(c.x - OCULUS.cx, c.z - OCULUS.cz) > VOID.rWide;
/** In the passage: the grille is round the corner. */
const inPassage = (c: V3): boolean => c.x > EAST_X;

/** `grille` / `door`: that opening's box is in the frustum; `doorOpen`: the leaf has left its seat. */
export function ghostView(c: V3, grille: boolean, door: boolean, doorOpen: boolean): GhostView {
  if (insideStation(c)) {
    const seeGrille = grille && !inPassage(c);
    // ahead of the bend by the door everything is on already, so opening it never waits for the world to come back
    const byDoor = Math.hypot(c.x - DOOR_AT[0], c.z - DOOR_AT[1]) < 7;
    // the hall above can only show through the oculus, from right under the grille
    return { tier: 'inside', hideVoid: !(seeGrille || byDoor), hideSurface: !((seeGrille && c.z < G.zMin + 1.4) || byDoor) };
  }
  const inShaft = c.y < OCULUS.slabUnderY && c.y > THRESHOLD.y - 1 && Math.hypot(c.x - OCULUS.cx, c.z - OCULUS.cz) <= VOID.rWide;
  return { tier: inShaft && (grille || (door && doorOpen)) ? 'glimpse' : 'hidden', hideVoid: false, hideSurface: false };
}
/** Start loading when the camera is this near the void axis, from the hall down to the Threshold. */
export const nearGhostStation = (c: V3): boolean => insideStation(c) || (c.y < 4 && c.y > THRESHOLD.y - 1 && Math.hypot(c.x - OCULUS.cx, c.z - OCULUS.cz) < 30);
