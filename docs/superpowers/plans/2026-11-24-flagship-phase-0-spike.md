# Flagship Phase 0 — Baseline and Baked-Light Spike Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure the station's current frame rate and prove (or disprove) the hybrid pipeline — code-built geometry →
headless Blender bake → KTX2 lightmaps → three.js — on one test room with a scripted sofa and tree, so the user can make
the go/no-go call with evidence.

**Architecture:** A spike-only "lab" module builds a 14 m slice of a two-deck Flagship interior in code at the future
Atrium position. A Playwright step exports it (plus nearby station geometry as occluders) to GLB; Blender, run headless,
unwraps a lightmap UV set, bakes light-only irradiance (atlas for architecture, vertex colours for soft assets), and
re-exports; `basisu` encodes the atlas to KTX2 (HDR and LDR variants). The lab module loads the baked result with
materials that ignore every scene light and take their diffuse light only from the bake.

**Tech Stack:** TypeScript strict, three 0.186.1 (`GLTFExporter`, `GLTFLoader`, `KTX2Loader` from `three/examples/jsm`),
Playwright 1.63, tsx, Blender 5.2.1 LTS headless (`/Applications/Blender.app/Contents/MacOS/Blender`), Basis Universal
2.50 (`/opt/homebrew/bin/basisu`).

**Spec:** `docs/superpowers/specs/2026-11-24-flagship-train-design.md` (§2 quality rule, §4, §5, §9, §11 Phase 0).

## Global Constraints

- Quality is the hard requirement; budgets are targets. Never lower quality silently; report trade-offs with evidence.
- No new npm dependencies. Blender and basisu are build-time tools only; the site never needs them.
- Every model is made by us, by script. Poly Haven CC0 textures via `scripts/fetch-textures.mjs` are allowed.
- Flagship download budget target ~150 MB total (all phases). The spike measures MB per m² against it.
- No new real lights in the scene; never toggle a light's visibility. Baked materials ignore scene lights instead.
- Library materials are shared instances: never mutate them; clone.
- Coordinates: platform top y = 0, rail top y = −1.1 (`RAIL.topY`); Flagship track centre x = 0.
- Asset URLs must work under the GitHub Pages base `/train/`: build them from `import.meta.env.BASE_URL`.
- Frame-rate floor ≥ 45 fps everywhere, measured headed at `1440x900@1` and `1470x956@2` on the M2 MacBook Air.
- Work on a new branch `flagship` created from the current `meridian-deep` HEAD. Never stage unrelated working-tree
  changes (at plan time: `src/world/metro/halcyonAds.ts`).
- Spike code lives under `src/flagship/lab/` and `scripts/flagship/`, `scripts/blender/`; generated intermediates go to
  `build/` (gitignored); shipped outputs go to `public/flagship/lab/`.

## Review Focus

1. **GPU without ASTC-HDR support** → the KTX2 HDR lightmap silently falls back to a large uncompressed half-float
   texture. Expected: the lab reports the actual GPU format and estimated MB, and the evaluation records it (Task 7, 8).
2. **Glass blocks the bake** → interior goes dark because glass panes were treated as opaque in Cycles. Expected: glass is
   transparent to light in the bake and excluded from the atlas (Task 6).
3. **Round-trip changes geometry** (Blender renames objects `.001`, re-triangulates, drops `userData`) → materials or
   lightmaps land on the wrong mesh. Expected: the orchestrator fails loudly on any name, triangle-count or bounds mismatch
   (Task 6).
4. **Double or missing light** → baked meshes also lit by the scene sun/hemisphere (washed out), or black because no
   irradiance reached them. Expected: shader test proves no analytic light terms remain; screenshot shows neither (Tasks
   3, 8).
5. **Blender crash / out of memory on 8 GB** → orchestrator hangs or leaves stale outputs that look like success.
   Expected: non-zero exit, no copy to `public/`, max-RSS recorded (Task 6).

---

### Task 1: Baseline performance evidence

**Files:**
- Create: `docs/flagship/evidence/phase-0/baseline.md`
- Modify: `.gitignore` (add `build/`)

**Interfaces:**
- Consumes: `scripts/perf-presets.mjs` (existing; prints one line per preset × size).
- Produces: the list of presets below 45 fps, which decides whether a Phase 0b optimisation plan is written.

- [ ] **Step 1: Create branch**

Run: `git checkout -b flagship`
Expected: `Switched to a new branch 'flagship'`; `git status` still shows `src/world/metro/halcyonAds.ts` modified and unstaged.

- [ ] **Step 2: Run the headed baseline on a quiet machine (no other apps, on power)**

Run: `node scripts/perf-presets.mjs balcony,concourse,kiosk,window,arches,platform,shed,haze,lounge,booking,concierge,gates,bridge,bridgedeck,platformend,shops,throat,oculus,rim,void,strata,threshold,crossing,meridian,deep,train,canopy,boardwalk`
Expected: one line per preset per size with `avg … fps  p95 … ms  max … ms  calls …  tris …`, `err 0`.

- [ ] **Step 3: Record results**

Write `baseline.md`: date, machine (M2 Air 8 GB), Chrome version, both sizes, a table of every line, and a final section
"Below floor" listing presets with avg < 45 fps (hall/shed) or < 50 fps (metro). State the decision: empty list → no
Phase 0b; otherwise Phase 0b plan required before Phase 1.

- [ ] **Step 4: Commit**

```bash
git add .gitignore docs/flagship/evidence/phase-0/baseline.md docs/superpowers/specs/2026-11-24-flagship-train-design.md docs/superpowers/plans/2026-11-24-flagship-phase-0-spike.md
git commit -m "docs(flagship): approved design, phase 0 plan, performance baseline"
```

---

### Task 2: `FLAGSHIP` layout block

**Files:**
- Modify: `src/layout.ts` (append a `FLAGSHIP` section after `TRAIN_ROUTE`)
- Create: `scripts/flagship-layout-test.ts`
- Modify: `package.json` (add `"flagship-test"` script)

**Interfaces:**
- Produces (exported from `src/layout.ts`):
  - `FLAGSHIP_SECTION_IDS`: readonly tuple `['bow','library','grandSuites1','grandSuites2','spa','grove','atrium','dining1','dining2','cinema','racquet','nightLounge','suites1','suites2','stern']`
  - `type FlagshipSectionId = (typeof FLAGSHIP_SECTION_IDS)[number]`
  - `FLAGSHIP` = `{ gauge: 3.0, bodyWidth: 6.0, interiorWidth: 5.6, deckFloorAboveRail: [1.1, 4.1, 7.1], clearCeiling: 2.7, roofAboveRail: { twoDeck: 7.4, tower: 10.4, dome: 11.8 }, sectionLength: 28, jointLength: 0.6, noseZ: RAIL.trainStopNoseZ, sections: readonly { id: FlagshipSectionId; decks: 2 | 3; dome?: true }[] }` with decks per id `3,2,3,3,2,3,3,2,2,2,3,2,2,2,3` and `dome: true` on `nightLounge`
  - `flagshipLength(): number`
  - `flagshipDeckY(deck: 1 | 2 | 3): number` (world y of that deck's floor top)
  - `flagshipSectionZ(id: FlagshipSectionId): { zMin: number; zMax: number }`

- [ ] **Step 1: Write the failing test** (`scripts/flagship-layout-test.ts`, same harness style as `scripts/zones-test.ts`)

```ts
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
test('length: 15 x 28 m + 14 x 0.6 m joints', () => near(flagshipLength(), 428.4));
test('deck floors: deck 1 flush with platform top', () => {
  assert.equal(flagshipDeckY(1), 0); assert.equal(flagshipDeckY(2), 3); assert.equal(flagshipDeckY(3), 6);
});
test('sections: bow docks at the stop, atrium is the 7th, stern ends at 539.4', () => {
  near(flagshipSectionZ('bow').zMin, 111);
  near(flagshipSectionZ('atrium').zMin, 282.6); near(flagshipSectionZ('atrium').zMax, 310.6);
  near(flagshipSectionZ('stern').zMax, 539.4);
});
test('seven three-deck towers, one dome', () => {
  assert.equal(FLAGSHIP.sections.filter((s) => s.decks === 3).length, 7);
  assert.deepEqual(FLAGSHIP.sections.filter((s) => s.dome).map((s) => s.id), ['nightLounge']);
});
test('interior narrower than body; tower roof y 9.3', () => {
  assert.ok(FLAGSHIP.interiorWidth < FLAGSHIP.bodyWidth);
  assert.equal(RAIL.topY + FLAGSHIP.roofAboveRail.tower, 9.3);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx scripts/flagship-layout-test.ts`
Expected: FAIL — `FLAGSHIP` / `flagshipLength` not exported.

- [ ] **Step 3: Implement the block in `src/layout.ts`** with JSDoc comments citing spec §6.2/§6.3, in the file's existing style (dependency-free).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx scripts/flagship-layout-test.ts`
Expected: all `ok`, no assertion errors.

- [ ] **Step 5: Add `"flagship-test": "tsx scripts/flagship-layout-test.ts"` to `package.json`, run `npm run build`**

Expected: `tsc --noEmit` and `vite build` succeed.

- [ ] **Step 6: Commit**

```bash
git add src/layout.ts scripts/flagship-layout-test.ts package.json
git commit -m "feat(flagship): FLAGSHIP layout block (dimensions, decks, section map)"
```

---

### Task 3: Baked-light materials

**Files:**
- Modify: `src/lighting/sunMask.ts` (extract the balanced-block scan into `stripBlock`; `stripDirectionalBlock` calls it)
- Create: `src/lighting/bakedLight.ts`
- Create: `scripts/flagship-lighting-test.ts`
- Modify: `package.json` (`flagship-test` runs this file too)

**Interfaces:**
- Produces:
  - `stripBlock(chunk: string, marker: string): string` (sunMask.ts) — removes the `#if` block starting at `marker`, balanced scan, throws if absent/unbalanced.
  - `stripSceneLights(chunk: string): string` (bakedLight.ts) — from three's `lights_fragment_begin`, removes the point, spot, directional, rect-area and hemisphere light blocks and zeroes the ambient and light-probe irradiance terms. Leaves `lights_fragment_maps` (lightmap) and IBL untouched (they are separate chunks).
  - `makeBaked(src: THREE.MeshStandardMaterial, irr: { lightMap: THREE.Texture; intensity?: number } | { vertexIrradiance: true }): THREE.MeshStandardMaterial` — returns a clone; lightmap variant sets `lightMap` (with `channel = 1`) and `lightMapIntensity`; vertex variant injects `attribute vec3 bakedIrr` added to `irradiance`; both apply `stripSceneLights` via `onBeforeCompile` and set a distinct `customProgramCacheKey`.

- [ ] **Step 1: Write the failing test**

```ts
import { ShaderChunk, MeshStandardMaterial, Texture } from 'three';
const out = stripSceneLights(ShaderChunk.lights_fragment_begin);
test('no analytic light terms remain', () => {
  for (const s of ['NUM_POINT_LIGHTS', 'NUM_SPOT_LIGHTS', 'NUM_DIR_LIGHTS', 'NUM_RECT_AREA_LIGHTS', 'NUM_HEMI_LIGHTS', 'getAmbientLightIrradiance', 'getLightProbeIrradiance'])
    assert.ok(!out.includes(s), s);
});
test('preprocessor stays balanced', () => {
  const opens = (out.match(/^\s*#(if|ifdef|ifndef)\b/gm) ?? []).length;
  assert.equal(opens, (out.match(/^\s*#endif\b/gm) ?? []).length);
});
test('makeBaked clones, never mutates the source', () => {
  const src = new MeshStandardMaterial(); const lm = new Texture();
  const m = makeBaked(src, { lightMap: lm, intensity: 2 });
  assert.notEqual(m, src); assert.equal(src.lightMap, null);
  assert.equal(m.lightMap, lm); assert.equal(lm.channel, 1); assert.equal(m.lightMapIntensity, 2);
  assert.notEqual(m.customProgramCacheKey(), src.customProgramCacheKey());
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx tsx scripts/flagship-lighting-test.ts`
Expected: FAIL — module `src/lighting/bakedLight` not found.

- [ ] **Step 3: Implement `stripBlock` refactor, `stripSceneLights`, `makeBaked`**

Read the actual r186 `lights_fragment_begin` text first; markers are its `#if ( NUM_…_LIGHTS > 0 ) …` lines. Replace the
ambient/probe assignment lines with `vec3 irradiance = vec3( 0.0 );` so later chunks still compile.

- [ ] **Step 4: Run both tests**

Run: `npx tsx scripts/flagship-lighting-test.ts && npx tsx scripts/zones-test.ts`
Expected: all `ok`.

- [ ] **Step 5: Commit**

```bash
git add src/lighting/sunMask.ts src/lighting/bakedLight.ts scripts/flagship-lighting-test.ts package.json
git commit -m "feat(lighting): baked-only materials (strip scene lights, lightmap or vertex irradiance)"
```

---

### Task 4: Lab room skeleton, lab module, presets

**Files:**
- Create: `src/flagship/lab/labRoom.ts`
- Create: `src/flagship/lab/labModule.ts`
- Modify: `src/main.ts` (push the lab builder into the module list when the lab is enabled)
- Modify: `src/core/presets.ts` (presets `labroom`, `labgallery`, `labwindow`)
- Modify: `src/core/types.ts` + `src/materials/textureManifest.json` (new materials `flagshipWalnut`, `flagshipTravertine`, `flagshipPlaster`, `flagshipBoucle`)
- Create: `scripts/flagship-lab-test.ts`

**Interfaces:**
- Consumes: `FLAGSHIP`, `flagshipDeckY`, `flagshipSectionZ('atrium')` (Task 2).
- Produces:
  - `LAB` constants (exported from `labRoom.ts`): `zMin = flagshipSectionZ('atrium').zMin`, `length = 14`, `floorLift = 0.01` (spike-only, avoids coplanar overlap with island B's deck), `voidLength = 9`, `galleryWidth = 2.0`, `waistHeight = 1.0`, `roofInnerWidth = 5.0`, `glassRoofWidth = 1.6`.
  - `buildLabRoomSkeleton(lib: MaterialLibrary): { group: THREE.Group; meshes: THREE.Mesh[]; anchors: LabAnchors }`
  - `interface LabAnchors { sofa: Vec3; sofaYaw: number; tree: Vec3; lamps: Vec3[]; cove: [Vec3, Vec3][]; sunDirection: Vec3 }` (`Vec3` from `src/layout.ts`; `sunDirection = SUN_DIRECTION`)
  - `buildFlagshipLab(ctx: BuildContext): Promise<WorldModule>`
  - `window.__flagshipLab: { mode: 'raw' | 'baked'; exportGLB(): Promise<string>; exportContextGLB(): Promise<string>; anchors(): LabAnchors; stats(): { lightmapFormat: string; lightmapMB: number; meshes: number } }` (base64 strings; in raw mode `stats()` returns `lightmapFormat: 'none'`, `lightmapMB: 0`)
  - Lab enabled when `?lab=flagship` or the camera preset name starts with `lab`; `&labraw=1` forces the code skeleton with live light.

Room content (spec §6.4–6.5 in miniature): a 14 m two-deck slice centred on x = 0, Deck-1 floor top at
`flagshipDeckY(1) + LAB.floorLift`; a double-height void over `LAB.voidLength`, a Deck-2 gallery (`galleryWidth`, west side)
over the rest with a bronze-capped glass balustrade; tumblehome side walls (vertical to `waistHeight`, curving to
`roofInnerWidth` under the roof); Deck-1 window ribbon and tall Deck-2 windows as real openings with flush glass panes; a
glass roof strip over the void; a straight stair Deck 1 → Deck 2 at the gallery end; walnut wall panelling and joinery,
travertine floor, plaster ceiling with cove recess, brass trim. One mesh per (surface group, material), uniquely named
`lab:<part>`, each with `userData.mat = <MaterialName>`. Pick the four Poly Haven sets via the API (`/assets?t=textures`):
warm mid-brown walnut with straight grain, honed (not polished) cream travertine, warm off-white plaster, cream
bouclé-like fabric; record choices and `metersPerTile` in the manifest.

- [ ] **Step 1: Write the failing test** (`scripts/flagship-lab-test.ts`, stub `MaterialLibrary` whose `get` returns a new `MeshStandardMaterial` and whose `applyWorldUVs` adds a zeroed `uv` attribute)

```ts
const { meshes, anchors } = buildLabRoomSkeleton(stubLib);
test('every mesh named lab:*, unique, with a material tag', () => {
  const names = meshes.map((m) => m.name);
  assert.ok(names.every((n) => n.startsWith('lab:'))); assert.equal(new Set(names).size, names.length);
  assert.ok(meshes.every((m) => typeof m.userData.mat === 'string'));
});
test('every geometry has position, normal, uv and no degenerate triangles', () => { /* area > 1e-8 m² per triangle */ });
test('fits inside the body envelope', () => { /* union bbox: |x| <= FLAGSHIP.bodyWidth / 2 */ });
test('deck floors at the right heights', () => {
  /* lab:floor1 max y == flagshipDeckY(1) + LAB.floorLift; lab:gallery max y == flagshipDeckY(2) + LAB.floorLift (1e-6) */
});
test('anchors inside the room', () => { /* sofa, tree, lamps within x ±2.8 and z [LAB.zMin, LAB.zMin + LAB.length] */ });
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx tsx scripts/flagship-lab-test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `labRoom.ts`**, then `labModule.ts` (raw mode only for now: adds the skeleton; `exportGLB` runs `GLTFExporter.parseAsync(group, { binary: true })` in the page; `exportContextGLB` exports opaque station meshes whose world bounding box intersects x ∈ [−32, 32], z ∈ [LAB.zMin − 60, LAB.zMin + LAB.length + 60], excluding the lab group), the main.ts hook, the three presets (eye 1.7 m: `labroom` on Deck 1 looking along the void toward the stair; `labgallery` on the gallery looking down into the void; `labwindow` on island B outside the glass looking in), and fetch the textures (`npm run fetch-textures`).

- [ ] **Step 4: Run tests and build**

Run: `npx tsx scripts/flagship-lab-test.ts && npm run build`
Expected: all `ok`; build clean.

- [ ] **Step 5: Look at it**

Run: `npm run shot -- labroom labgallery labwindow --out=phase0-raw`
Expected: three PNGs in `shots/phase0-raw/`, console shows no errors. Open each PNG: room reads as one coherent warm
interior, correct proportions, no z-fighting with island B, no missing faces.

- [ ] **Step 6: Commit**

```bash
git add src/flagship/lab src/main.ts src/core/presets.ts src/core/types.ts src/materials/textureManifest.json scripts/flagship-lab-test.ts public/textures package.json
git commit -m "feat(flagship): phase-0 lab room skeleton, lab module and presets"
```

---

### Task 5: Scripted soft assets (sofa, maple study)

**Files:**
- Create: `scripts/blender/common.py` (reset scene to factory, metric units, GLB export with extras and colour attributes, preview render)
- Create: `scripts/blender/assets/sofa.py`
- Create: `scripts/blender/assets/tree.py`
- Create: `scripts/flagship/make-assets.mjs` (spawns Blender for each asset; non-zero exit on failure)

**Interfaces:**
- Produces: `build/flagship/assets/sofa.glb`, `build/flagship/assets/tree.glb`, preview PNGs beside them. Object names
  `asset:sofa`, `asset:tree:wood`, `asset:tree:leaves`; `extras.mat` on each (`flagshipBoucle`, `wood`, a leaf material
  defined in the asset).

Sofa: three-seat, 2.2 m wide, seat height 0.42 m, depth 0.95 m, back height 0.78 m; walnut plinth; cream bouclé body;
cushions with rounded, slightly sagging tops (cloth simulation or shape-key sag) and piped seams; ≤ 40 k triangles.
Maple: multi-stem Japanese maple, 5.5 m tall (fits the lab's double height), 3–5 stems grown by space colonisation in
Python, bark as beveled curves with tapering radius, leaves as alpha cards using a palmate 5–7-lobe red-gold leaf
texture drawn by script; ≤ 150 k triangles. Both made only by script (spec §2: everything made by us).

- [ ] **Step 1: Run the asset build**

Run: `node scripts/flagship/make-assets.mjs`
Expected: exit 0; both GLBs and both PNG previews exist; console prints triangle counts within the limits above.

- [ ] **Step 2: Review previews**

Open both PNGs. Sofa: reads as upholstered, soft edges, believable proportions. Maple: natural branching, no visible
repetition, leaf canopy with depth. If either reads as procedural or toy-like, iterate before Task 6 — quality is the
hard requirement.

- [ ] **Step 3: Commit**

```bash
git add scripts/blender scripts/flagship/make-assets.mjs
git commit -m "feat(flagship): scripted Blender sofa and maple study"
```

---

### Task 6: Bake pipeline

**Files:**
- Create: `scripts/blender/bake_lab.py`
- Create: `scripts/flagship/glb-compare.mjs` (pure: parses a GLB's JSON chunk; `compareGltfJson(a, b, tol)`)
- Create: `scripts/flagship/glb-compare-test.mjs`
- Create: `scripts/flagship/bake-lab.mjs` (orchestrator)
- Create: `public/basis/basis_transcoder.js`, `public/basis/basis_transcoder.wasm` (copied from `node_modules/three/examples/jsm/libs/basis/`)

**Interfaces:**
- Consumes: `window.__flagshipLab.exportGLB/exportContextGLB/anchors` (Task 4), assets (Task 5), `SUN_DIRECTION` (sent in the anchors JSON).
- Produces in `public/flagship/lab/`: `room.glb` (skeleton with `TEXCOORD_1` lightmap UVs, extras preserved), `lightmap.ktx2` (HDR), `lightmap-ldr.ktx2` (LDR), `sofa.glb`, `tree.glb` (baked irradiance in `COLOR_0`), `manifest.json` `{ lightmap, lightmapLdr, ldrScale, atlasSize, samples, bakeSeconds, maxRssMB, bakedAt }`.
- `compareGltfJson(a: object, b: object, tol: number): string[]` — per mesh name: present in both, same triangle count, bounds equal within `tol`; returns mismatch messages (empty = match).

Bake scene (`bake_lab.py`): import skeleton (extras on) and context (occluders only, never baked); place assets at
anchors; Cycles on Metal GPU; Nishita sky + sun along `SUN_DIRECTION`; glass panes and the station's roof glass get a
transparent shader and are excluded from bake targets; 2700 K lamps at `anchors.lamps` and cove line lights along
`anchors.cove`; add UV map `lightmap` to every skeleton object with Lightmap Pack (all objects into one texture space,
margin ≥ 8 px at 2048²); bake DIFFUSE with Direct + Indirect only (no Color) into one float atlas; bake soft assets to a
float colour attribute; denoise the atlas with the compositor Denoise node; save `lightmap.exr` (half) and an LDR PNG
scaled by `ldrScale` (chosen so the 99.5th-percentile luminance maps to 1.0); export GLBs keeping `UVMap` as `TEXCOORD_0`
and `lightmap` as `TEXCOORD_1`, object names unchanged.

- [ ] **Step 1: Write the failing comparator test**

```js
const a = { meshes: [{ name: 'lab:floor1', tris: 12, min: [0,0,0], max: [1,1,1] }] }; // fixture via a tiny JSON builder in the test
assert.deepEqual(compareGltfJson(gltf(a), gltf(a), 1e-4), []);
assert.match(compareGltfJson(gltf(a), gltf({ meshes: [] }), 1e-4)[0], /lab:floor1 missing/);
assert.match(compareGltfJson(gltf(a), gltf(withTris(a, 14)), 1e-4)[0], /triangle count/);
assert.match(compareGltfJson(gltf(a), gltf(withMax(a, [1, 1, 1.01])), 1e-4)[0], /bounds/);
```

- [ ] **Step 2: Run to verify it fails**

Run: `node scripts/flagship/glb-compare-test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `glb-compare.mjs`; run the test**

Run: `node scripts/flagship/glb-compare-test.mjs`
Expected: PASS.

- [ ] **Step 4: Implement `bake_lab.py` and `bake-lab.mjs`**

Orchestrator order: require the dev server on :5173 (exit 1 with a clear message if absent) → Playwright `?cam=labroom&labraw=1&autostart=1` → write `build/flagship/lab/{skeleton,context}.glb` and `anchors.json` → run Blender under `/usr/bin/time -l` (parse wall seconds and max RSS) → verify outputs exist → `compareGltfJson(skeleton, baked, 1e-4)` must be empty → `basisu` HDR encode of `lightmap.exr` and UASTC LDR encode of the PNG to KTX2 (confirm exact flags with `basisu -help`) → copy outputs and write `manifest.json` → print a summary (bake s, max RSS MB, every output's size). Any failure: non-zero exit, nothing copied to `public/`.

- [ ] **Step 5: Run the pipeline**

Run: `node scripts/flagship/make-assets.mjs && node scripts/flagship/bake-lab.mjs`
Expected: exit 0; summary printed; `public/flagship/lab/` contains the six files; `basisu -info public/flagship/lab/lightmap.ktx2` reports an HDR format.

- [ ] **Step 6: Prove failure is loud**

Run: `node scripts/flagship/bake-lab.mjs --blender=/nonexistent/Blender; echo "exit $?"`
Expected: a clear error, `exit 1`, and `git status public/flagship/lab` shows no changes.

- [ ] **Step 7: Commit**

```bash
git add scripts/blender/bake_lab.py scripts/flagship public/basis public/flagship/lab
git commit -m "feat(flagship): headless Blender bake pipeline for the lab room"
```

---

### Task 7: Load the bake at runtime

**Files:**
- Create: `src/flagship/bake/loadBaked.ts`
- Modify: `src/flagship/lab/labModule.ts` (baked mode is the default when `public/flagship/lab/manifest.json` loads; `&labldr=1` selects the LDR lightmap)

**Interfaces:**
- Consumes: `makeBaked` (Task 3), `LAB`, `buildLabRoomSkeleton` (Task 4), outputs (Task 6).
- Produces:
  - `interface BakedManifest { lightmap: string; lightmapLdr: string; ldrScale: number; atlasSize: number }`
  - `loadBakedRoom(ctx: BuildContext, baseUrl: string, opts: { ldr: boolean }): Promise<{ group: THREE.Group; lightmap: THREE.Texture }>` — GLTFLoader + KTX2Loader (`setTranscoderPath(import.meta.env.BASE_URL + 'basis/')`, `detectSupport(renderer)`); each mesh gets `makeBaked(lib.get(mesh.userData.mat), { lightMap, intensity: opts.ldr ? manifest.ldrScale : 1 })`; lightmap `flipY = false`, linear colour space.
  - `loadBakedAsset(ctx: BuildContext, url: string): Promise<THREE.Group>` — renames geometry attribute `color` → `bakedIrr`; materials via `makeBaked(…, { vertexIrradiance: true })`; leaf material `alphaTest = 0.5`, `side = DoubleSide`.
  - Lab `finalize`: one `CubeCamera` capture at the void centre → PMREM → `envMap` on the lab's baked materials only (never `scene.environment`).
  - `__flagshipLab.stats()` reports the lightmap's actual GPU format (`texture.format`/`type` decoded to a name such as `RGBA_ASTC_4x4` HDR or `RGBA16F fallback`) and estimated MB.

- [ ] **Step 1: Wire loader and module; build**

Run: `npm run build`
Expected: clean.

- [ ] **Step 2: Verify in the real GPU browser**

Run: `npm run shot -- labroom labgallery labwindow --out=phase0-baked`
Expected: no console errors; then in the page (or a two-line Playwright check) `window.__flagshipLab.mode === 'baked'` and `stats().lightmapFormat` is recorded.

- [ ] **Step 3: Add `--extra=<query>` to `scripts/shot.mjs`** (appended verbatim to the page URL), then take LDR and raw sets

Run: `npm run shot -- labroom labgallery --out=phase0-ldr --extra=labldr=1 && npm run shot -- labroom labgallery --out=phase0-raw2 --extra=labraw=1`
Expected: three comparable sets exist (`phase0-raw2` / `phase0-baked` / `phase0-ldr`), same framing.

- [ ] **Step 4: Commit**

```bash
git add src/flagship/bake src/flagship/lab scripts/shot.mjs
git commit -m "feat(flagship): load baked lab room and soft assets at runtime"
```

---

### Task 8: Spike evaluation and gate

**Files:**
- Create: `docs/flagship/evidence/phase-0/spike.md`

**Interfaces:**
- Consumes: everything above.
- Produces: the go/no-go recommendation for the user.

- [ ] **Step 1: Performance in the lab**

Run: `node scripts/perf-presets.mjs labroom,labgallery,labwindow`
Expected: lines at both sizes; record avg / p95 / max, calls, tris.

- [ ] **Step 2: Measurements and extrapolation**

Record: lightmapped surface area of the lab (m², from the skeleton), lightmap KTX2 bytes (HDR and LDR), GPU format and
MB, bake seconds and max RSS. Extrapolate to the whole train using the spec's map (15 sections; estimate interior surface
per two-deck and three-deck section from the lab's m² per metre of length): projected download MB vs ~150 MB, projected
bake hours per district, projected GPU MB with streaming of current + neighbour districts.

- [ ] **Step 3: Quality review**

Put the raw / HDR / LDR shots side by side in `spike.md`. Judge against spec §9.5 and §1.2: soft light pooling under
lamps, warm bounce, soft corners, no seams or leaks, sofa and maple read as real. State plainly where it falls short.

- [ ] **Step 4: Recommendation**

Write go / no-go with reasons, chosen lightmap variant (HDR vs LDR) and atlas texel density for production, and any
budget trade-off the user must decide (quality is never lowered silently). If bakes were too slow or ran out of memory,
first re-run with denoised low-sample settings and record whether overnight per-district batches fit; only then call it a
no-go (spec §11 Phase 0).

- [ ] **Step 5: Commit and present to the user**

```bash
git add docs/flagship/evidence/phase-0/spike.md
git commit -m "docs(flagship): phase 0 spike evaluation"
```
Show the user the shots and numbers on `http://localhost:5173/?cam=labroom&autostart=1`; the user decides go/no-go.
Phase 0b (if the baseline found views below the floor) and Phase 1 get their own plans after this gate.
