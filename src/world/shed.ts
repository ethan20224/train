import * as THREE from 'three';
import type { BuildContext, FrameInfo, WorldModule } from '../core/types';
import { hallVersion } from '../core/hallVersion';
import { buildBoardingPoint } from './shed/boardingPoint';
import { buildFurniture } from './shed/furniture';
import { buildPlatforms } from './shed/platforms';
import { buildStructure } from './shed/structure';
import { buildGrandPavilions } from './shed/grandPlatforms/pavilions';
import { buildCarriageMarkers } from './shed/grandPlatforms/markers';
import { buildGrandBelvederes, buildGrandCanopy } from './shed/grandPlatforms/canopyBelvedere';
import { buildGrandPlatformDressing } from './shed/grandPlatforms/dressing';

/** Train shed: iron-and-glass roof, arcade walls, platforms, tracks, buffers, furniture. See src/world/shed/. */
export async function buildShed(ctx: BuildContext): Promise<WorldModule> {
  const root = new THREE.Group();
  root.name = 'shed';
  root.add(buildStructure(ctx), buildPlatforms(ctx), buildFurniture(ctx), buildBoardingPoint(ctx.materials));
  let update: ((f: FrameInfo) => void) | undefined;
  if (hallVersion === 'grand') {
    const dressing = await buildGrandPlatformDressing(ctx);
    root.add(
      buildGrandPavilions(ctx),
      buildCarriageMarkers(ctx),
      buildGrandCanopy(ctx),
      buildGrandBelvederes(ctx),
      dressing.object,
    );
    update = dressing.update;
  }
  return { name: 'shed', object: root, update };
}
