import * as THREE from 'three';
import { isReleased } from './release';
import type { BuildContext } from './types';
import { programSteps, programsPending } from './warmup';

/**
 * The cavern is not in sight until a quarter of a minute's walk after the start, but the first look at it must not stall. Its programs are
 * linked and its buffers and pictures go to the graphics card in small helpings while the visitor is still upstairs; whoever is quicker than
 * that finds the rest done in one go before the cavern can be seen.
 */
/** A layer nothing else uses: the helpings are drawn on it, into a single pixel of the frame's own format. */
const LAYER = 29;
/** Vertex data per helping. */
const BYTES = 1.5e6;
/** Milliseconds a frame, upstairs and behind the start screen. */
const BUDGET = { walking: 4, waiting: 30 };
/** The gate: below this height the shaft leads to the cavern's airlock (y -16). */
const GATE_Y = -5;

export function warmDeep(ctx: BuildContext, roots: readonly THREE.Object3D[], waiting: () => boolean, done: () => void): void {
  const { renderer, scene, camera } = ctx, target = new THREE.WebGLRenderTarget(1, 1, { type: ctx.frameTarget.texture.type, depthBuffer: true, stencilBuffer: ctx.frameTarget.stencilBuffer });
  target.texture.colorSpace = ctx.frameTarget.texture.colorSpace;
  const lights: THREE.Light[] = [];
  scene.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o as THREE.Light); });

  const meshes: THREE.Mesh[] = [];
  for (const r of roots) r.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Points).isPoints) meshes.push(m); });
  /** What a geometry still has to send: a released array (core/release.ts) is on the card already. */
  const bytesOf = (g: THREE.BufferGeometry): number => [...Object.values(g.attributes), g.index].reduce((n, a) => n + (a && !isReleased(a as THREE.BufferAttribute) ? (a as THREE.BufferAttribute).array.byteLength : 0), 0);

  /** Draws these once where nobody sees it: buffers, vertex layouts and pipelines are made for the materials they really have. */
  const draw = (list: readonly THREE.Mesh[]): void => {
    const undo: Array<() => void> = [], mask = camera.layers.mask, { matrixWorldAutoUpdate, background } = scene, rt = renderer.getRenderTarget(), shadow = renderer.shadowMap.needsUpdate;
    const set = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]): void => { const old = o[k]; if (old !== v) { o[k] = v; undo.push(() => { o[k] = old; }); } };
    const glass = new Set<THREE.Material>();
    for (const m of list) {
      m.layers.enable(LAYER); undo.push(() => m.layers.disable(LAYER));
      set(m, 'frustumCulled', false);
      for (let o: THREE.Object3D | null = m; o; o = o.parent) set(o, 'visible', true);
      for (const x of [m.material].flat()) if (x.transparent && x.side === THREE.DoubleSide && !x.forceSinglePass) glass.add(x);
    }
    for (const l of lights) { l.layers.enable(LAYER); undo.push(() => l.layers.disable(LAYER)); }
    camera.layers.set(LAYER);
    scene.matrixWorldAutoUpdate = false;
    scene.background = null;
    renderer.shadowMap.needsUpdate = false; // a pending shadow pass would only see this helping
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    if (glass.size) { // and as the AO's glass mask draws them (core/glassMask.ts)
      for (const x of glass) x.forceSinglePass = true;
      renderer.render(scene, camera);
      for (const x of glass) x.forceSinglePass = false;
    }
    renderer.setRenderTarget(rt);
    renderer.shadowMap.needsUpdate = shadow;
    scene.background = background;
    scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
    camera.layers.mask = mask;
    for (const u of undo.reverse()) u();
  };

  /** Pictures of these materials the card does not have yet. */
  const pictures = (): Set<THREE.Texture> => {
    const out = new Set<THREE.Texture>();
    for (const m of meshes) for (const mat of [m.material].flat()) {
      const seen = (renderer.properties.get(mat) as { uniforms?: Record<string, THREE.IUniform> }).uniforms ?? {};
      for (const v of [...Object.values(mat), ...Object.values(seen).map((u) => u?.value as unknown)]) {
        const t = v as THREE.Texture | null;
        if (t?.isTexture && !t.isRenderTargetTexture && t.version > 0 && t.image && (renderer.properties.get(t) as { __version?: number }).__version !== t.version) out.add(t);
      }
    }
    return out;
  };
  const helpings: THREE.Mesh[][] = [];
  let bytes = Infinity;
  for (const m of meshes) { const b = bytesOf(m.geometry); if (bytes + b > BYTES || helpings.at(-1)!.length >= 12) { helpings.push([]); bytes = 0; } helpings.at(-1)!.push(m); bytes += b; }

  function* work(): Generator<'wait' | undefined> {
    for (const s of programSteps(ctx, roots)) { s(); yield; }
    const pending = programsPending(renderer);
    while (pending()) yield 'wait';
    for (const t of pictures()) { renderer.initTexture(t); yield; }
    for (const h of helpings) { draw(h); yield; }
    target.dispose();
    done();
  }
  const job = work();
  const tick = (): void => {
    const urgent = camera.position.y < GATE_Y, budget = waiting() ? BUDGET.waiting : BUDGET.walking, t0 = performance.now();
    for (;;) {
      const r = job.next();
      if (r.done) return;
      if (urgent) continue;
      if (r.value === 'wait' || performance.now() - t0 >= budget) break;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
