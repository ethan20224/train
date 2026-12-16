# Threshold v2 (Meridian Deep step 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Threshold (y −30) as a "cathedral of light": Blender-modelled fare gates on one curved line round the sky hole,
warm-white ribs with light between them on the lower void wall, a pale polished stone floor with dark paths and line inlays, overlook
benches on the empty south arc, Blender-modelled escalator ends, and baked lighting. It sets the quality bar for every later step.

**Architecture:** Hero objects are parametric Blender Python scripts (the `scripts/blender/assets/sofa.py` pattern) exported as GLB
with `mat` names that map to the runtime material library, instanced at runtime. Static architecture (deck, floor bands, ribs, rib-gap
panels, benches, wall skirting) is exported from the running page as a skeleton GLB, baked in Cycles, and loaded back as a baked area
GLB with a KTX2 lightmap (the `scripts/flagship/bake-lab.mjs` → `scripts/blender/bake_lab.py` → `src/flagship/bake/loadBaked.ts`
pattern, generalised to "areas"). Metals and glass take reflections from a Threshold-specific environment capture.

**Tech Stack:** TypeScript (strict), three 0.186.1, postprocessing 6.39.5, n8ao 2.0.1, Vite 8, tsx tests, Playwright, Blender 5.2.1
headless (`/Applications/Blender.app/Contents/MacOS/Blender`), `basisu` (`/opt/homebrew/bin/basisu`).

**Spec:** `docs/superpowers/specs/2026-12-16-meridian-deep-v2-design.md` (§7.1 is this plan; §2, §3, §6, §9 apply).

## Global Constraints

- No new npm dependencies. three's own `examples/jsm` loaders and exporters are allowed (GLTFLoader and KTX2Loader now enter the main bundle).
- Metro coordinates live only in `src/layoutMetro.ts` (dependency-free, no three.js).
- Blender always runs headless: `-b --factory-startup --python-exit-code 1`, with env `CYCLES_METAL_DISABLE_BINARY_ARCHIVES=1` for Cycles.
  No Blender MCP is needed for this plan.
- Bake and asset outputs are committed under `public/metro/threshold/`. CI and GitHub Pages build without Blender.
- 45 fps floor, headed, on the M2 MacBook Air at 1440x900, pixel ratio 1, with no other browser tab rendering; whole station including the Grand Hall.
- Draw-call budget for the `threshold` preset: at most baseline + 6. Triangle budget: at most baseline + 400k. New files under `public/`: at most 20 MB in total.
- Triangle limits per asset: gate cabinet 6k, gate leaf 0.5k, totem 3k, newel 8k, rib 3k, bench 6k.
- Anti-goals (spec §3): nothing may read as a primitive or placeholder; no neon, holograms, glowing outlines or floating UI; no people, music or voices.
- Emissive convention: HDR colour above 1.2 is an emitter (`vertexGlow` in `src/world/metro/glow.ts`); LED constants `LED = { idle: 1.3, peak: 3.4 }` are kept.
- Never show raw code-built placeholder shapes in a shipped view: if the baked area is missing, the fallback is the raw skeleton with
  live light (the lab precedent), which is allowed only in development and must log a console warning.
- Look approval gate: no runtime integration of the new look (Tasks 8 to 11) before Ethan approves the Task 7 renders.

## Review Focus

1. **Seal leaks.** A player squeezing between the end cabinet, the divider glass and the sky-hole balustrade gets into the paid zone
   without passing a lane. Expected: the only paths between paid and unpaid run through lanes. Pinned in Task 2 (flood-fill seal test).
2. **Arc lanes.** Leaves must open for a player approaching an arc lane from any angle, and stay open while they stand anywhere in it.
   Expected: the same feel as the straight lanes. Pinned in Task 8 (pure open-state test using lane frames).
3. **Missing or unsupported textures.** A GPU without ASTC-HDR or BC6H support silently gets a huge RGBA16F lightmap.
   Expected: the LDR KTX2 is chosen automatically. Pinned in Task 10 (format-selection unit test).
4. **Brightness jump.** Riding F3 down from the unbaked upper void (analytic light) into the baked Threshold shows a visible exposure
   step. Expected: a continuous descent. Pinned in Task 11 (`rim`, `escalator` and `threshold` shots compared in one review).
5. **Footprints.** Ribs or benches intrude on walkable floor without matching obstacles (walking "into" geometry). Expected: visuals
   match navigation. Pinned in Task 2 (rib foot inside the wall clearance; bench obstacle circles cover each bench).

---

## Design decisions this plan fixes (from the spec, made concrete)

- **Gate arc.** `GATE_ARC = { r: 13.5, halfAngle: Math.asin(8.1 / 13.5) }` (≈ 36.87°), centred on north (+z) about the oculus axis
  (0, 74). The arc ends meet the dividers at x = ±8.1, z = 84.8. Lanes are radial; the paid side is inside (r < 12.7). Lane order
  from west to east: one wide lane (1.2), twelve standard lanes (0.9), one wide lane (1.2); 15 cabinets, each 1.6 long (radial) by
  0.2 thick, centred on r = 13.5. Widths are measured as arc length at r = 13.5. The remaining arc length is split equally into two end
  glass runs.
- **Dividers.** Glass from the sky-hole edge (x = ±8.1, z ≈ 79.86) north to the arc end at z = 84.8: F3 exits stay unpaid, F4 heads paid.
- **Lift lobby and funicular lines** keep their positions and lane counts (`LIFT_LOBBY`, funicular x = 19.3), but use the new cabinet model.
- **The `east` and `west` lines are deleted.**
- **Ribs.** `THRESHOLD_RIBS = { count: 60, yFoot: -30, yTop: -22, footDepth: 0.35, footWidth: 0.22, topWidth: 0.12 }`, evenly spaced
  at 6° on the drum wall (r = 20), skipping every rib whose angle is within `funPortalHalfAng + 1.5°` of east (the funicular portal).
  The two ribs nearest the portal on each side are **portal ribs** (1.5 times wider); so are the two ribs nearest each end of the
  lift-lobby sector on the west wall (between the lobby cross screens at z = 71 and z = 85), so the lift lobby reads as its own lit
  bay. The rib foot must stay within r ≥ 19.6 (the wall
  clearance), so navigation does not change. Two lean variants are built for the look render: **A** vertical, **B** leaning inward
  0.85 m at the top. Ethan picks one.
- **Rib-gap panels.** Opal backlit panels between ribs from y −29.6 to −22.4, warm white (≈3500 K), HDR 1.6, over a 0.4 m dark stone
  skirting. They replace the polished honed panels, the light rings at −26.5 and −29, and the onyx band at −24, below y −22 only.
  Everything above −22 is unchanged.
- **Benches.** `THRESHOLD_BENCHES`: 3 monolithic pale-stone benches on the south arc, centre radius 15.8, arc length 4.0, seat height
  0.45, depth 0.55, at bearings south and south ±22°, facing the sky hole.
- **Floor.** A pale, warm, polished stone field (CC0 Poly Haven set chosen in Task 3, roughness about 0.15, slabs about 1.2 m) with dark
  stone bands:
  - a 0.5 m band round the sky-hole edge (r 10 to 10.5, plus the bridge chord);
  - a 0.4 m skirting band under the ribs (r 19.6 to 20);
  - a 1.2 m band following the gate arc on its unpaid side.
  Line inlays are three parallel 40 mm enamel strips, 60 mm apart, in blue, green and red (the line colours in the layout): from the
  arc's centre lane south to the bridge between the F4 heads; green and red to the lift lobby; green to the funicular line.
- **Escalator ends.** One newel GLB replaces the code-built newels on every void flight (F1 to F4), so all ends match.
- **Totems.** They keep their footprint (`TICKET_HALL.totem`) and canvas faces, inside a new Blender stele (`gate.glb`, node `gate:totem`).
- **Metals and glass** (gates, newels, totems) are lit by a Threshold environment capture at (0, −28.3, 74) only: no analytic void light, no bake.
  Diffuse static parts are baked.

---

### Task 1: Fix the pre-existing `nav-metro-test` failure

**Files:**
- Modify: `scripts/nav-metro-test.ts:69` (the route segment `[6.5,100] → [1.0,106]`)

The Meridian waiting lounge (`layoutMetro.ts` `lounge: [31, 1]`, walls at x = ±1.5, z 102.5 to 107.5) blocks the waypoint
(1.0, 106). The route predates the lounge.

- [ ] **Step 1:** Run `npx tsx scripts/nav-metro-test.ts`. Expected: FAIL `x at (1, 106): 1.92… vs 1`.
- [ ] **Step 2:** Move the waypoint to the lounge's east side, at x = 2.6 (lounge wall 1.5 + wall circle 0.1 + player 0.35 + margin),
  keeping the route's destination. Do not move the lounge.
- [ ] **Step 3:** Run `npm run metro-test`. Expected: all pass.
- [ ] **Step 4:** Commit `test(nav): route around the Meridian lounge (pre-existing failure)`.

### Task 2: Layout and navigation for the arc gate line, ribs and benches

**Files:**
- Modify: `src/layoutMetro.ts` (fare-line types and `fareLines()` around lines 303 to 470; new constants)
- Modify: `src/metro/navData.ts` (`fareHoles()` to OBB holes; bench obstacles), `src/obstacles.ts` (bench circles at `THRESHOLD.y`)
- Modify: `scripts/nav-metro-test.ts` (seal and lane tests for the new lines), `scripts/metro-layout-test.ts`
- Create: `scripts/threshold-layout-test.ts`; register `threshold-layout-test` in `package.json` and append it to `metro-test`

**Interfaces:**
- Produces (in `src/layoutMetro.ts`):
  - `GATE_ARC: { r: 13.5; halfAngle: number }`
  - `interface FareFrame { cx: number; cz: number; ux: number; uz: number }`: centre and unit pass direction, from unpaid to paid.
  - `FareLineId = 'arc' | 'lobby' | 'funicular'`
  - `SpeedGateLane` gains `frame: FareFrame` and `clear: number`; `FareCabinet` gains `frame: FareFrame` (cabinet long axis = pass direction).
  - `FareGlassRun` becomes `{ line: FareLineId; x0: number; z0: number; x1: number; z1: number; end0: GlassEnd; end1: GlassEnd }`.
    Lobby cross screens and divider runs use the same type.
  - `fareLines()`, `speedGateLanes()`, `speedGateCabinets()` keep their names; `fareBlockers()` returns `ObbShape[]`.
  - `THRESHOLD_RIBS` (the values above) and `thresholdRibAngles(): number[]` (radians, measured like the disc code: point = centre + r (cos a, sin a)).
  - `THRESHOLD_BENCHES` and `thresholdBenchObstacleCircles(): Array<{ x: number; z: number; r: number }>`.
- Consumes: `OCULUS`, `THRESHOLD`, `SPEED_GATES`, `LIFT_LOBBY`, `FUNICULAR`, `LANDINGS.thresholdBridge`, `funPortalHalfAng` (move it into the layout if it is only in `void.ts`).

- [ ] **Step 1: Write the failing tests** in `scripts/threshold-layout-test.ts`:
  - `arc lanes`: 14 lanes; widths `[1.2, 0.9×12, 1.2]` to within 1e-6 of arc length at r = 13.5; 15 cabinets; every lane frame is
    unit length and points at the axis (dot with the direction to (0, 74) > 0.999); the lanes span bearings −36.87° to +36.87°.
  - `arc ends`: the end glass runs meet x = ±8.1 at z = 84.8 ± 0.02; the divider runs go from z ≤ 79.9 to z = 84.8 on x = ±8.1.
  - `ribs`: the count after the portal skip is 60 minus the skipped ribs, every angle is outside `funPortalHalfAng + 1.5°` of 0, and
    the foot radius is `20 − footDepth` ≥ 19.6.
  - `benches`: 3 benches; every bench point is covered by its obstacle circles (sample every 0.1 m along the seat front and back edges);
    no circle reaches r < 10.5 or r > 19.6.
- [ ] **Step 2:** Run `npx tsx scripts/threshold-layout-test.ts`. Expected: FAIL (exports missing).
- [ ] **Step 3:** Implement the layout. Express the lobby and funicular lines as frames (axis-aligned frames reproduce today's lanes
  exactly), build the arc, the dividers and the end runs, and delete the `east`/`west` lines.
- [ ] **Step 4:** Update `scripts/nav-metro-test.ts`:
  - The lane tests iterate frames: walkable within ±0.2 m of the lane centre line along its frame, passable end to end, and every cabinet solid (OBB probes).
  - The seal tests keep the control-without-mask idea. From the F3 landings (x = ±10.2, z = 80.3): no F4 head (x = ±6, z = 80.3),
    no lift door, no funicular side, and no point at (0, 84), (±5, 82) is reachable with lanes masked. (0, 90) and (±5, 88) **are**
    reachable (the north plaza is unpaid now). The reverse holds from the F4 heads.
  - The escalator route walks F3 → north plaza → arc lane 7 → F4 head.
- [ ] **Step 5:** Run `npm run metro-test` and `npm run nav-test`. Expected: all pass.
- [ ] **Step 6:** Commit `feat(threshold): arc fare line round the sky hole, dividers, rib and bench layout, OBB navigation`.

### Task 3: Blender metro kit and stone texture sets

**Files:**
- Create: `scripts/blender/metro_kit.py` (metro materials and preview helpers, built on `scripts/blender/common.py`)
- Create: `scripts/metro/fetch-textures.mjs` (downloads CC0 Poly Haven 2k diff, nor and arm sets into `public/textures/<name>/`)
- Modify: `public/textures/CREDITS.md`, `src/materials/library.ts` (new names `metroStonePale`, `metroStoneDark`; tile sizes)
- Modify: `scripts/flagship/make-assets.mjs`: accept `--set metro` with output `build/metro/assets` and the metro triangle limits (it stays one orchestrator)

**Interfaces:**
- Produces (`metro_kit.py`):
  - `brushed_steel(name)`, `satin_steel(name)`, `black_glass(name)`, `clear_glass(name)`, `white_paint(name)`, `stone(name, set)`, `emitter(name, rgb, strength)`.
    Each sets `m['mat']` to a library material name (the export contract) and builds a full-texture preview shader.
  - `preview_rig(target, size)`: AgX, OIDN, a bright neutral studio plus one HDRI from `public/textures` if present.
  - `render_turntable(objs, out_dir, name, views=4)`.
- Produces (library): `metroStonePale`, `metroStoneDark`, `metroSteelBrushed`, `metroSteelSatin`, `metroGlassBlack`, `metroWhitePaint`,
  `metroEmit` (vertex/instance-coloured emitter via `vertexGlow`), `metroOpal` (emissive panel, HDR 1.6, ≈3500 K) as `MaterialName`s,
  with `{diff, nor, arm}` where textured.

- [ ] **Step 1:** Write `scripts/metro/fetch-textures.mjs`. It takes Poly Haven asset ids, fetches 2k JPGs through the public API
  (`https://api.polyhaven.com/files/<id>`), and writes `diff.jpg`, `nor.jpg` and `arm.jpg` (packed R = AO, G = roughness, B = metalness;
  pack with Blender's Python if the API lacks an `arm` map).
- [ ] **Step 2:** Fetch at least three pale candidates (white or warm marble, limestone, terrazzo) and two dark candidates. Render each
  on a 6 × 6 m polished floor patch with `preview_rig`. Save the renders to `shots/threshold-v2/stones/`.
- [ ] **Step 3 (director checkpoint):** The controller picks one pale and one dark set from the renders, against "warm, pale, polished,
  real stone, no visible tiling at 10 m". Delete the rejected sets from `public/textures`.
- [ ] **Step 4:** Register the chosen sets in `src/materials/library.ts`. Run `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(metro): Blender metro kit and pale/dark stone texture sets`.

### Task 4: Gate family model (cabinet, leaf, totem)

**Files:**
- Create: `scripts/blender/assets/metro/gate.py` → `build/metro/assets/gate.glb`
- Copy the approved output to `public/metro/threshold/gate.glb`

**Interfaces:**
- Produces: GLB nodes `gate:cabinet`, `gate:leaf`, `gate:totem`, each at its origin with mesh children whose extras carry `mat`.
  - Cabinet origin: footprint centre at floor level; +X = pass direction (unpaid to paid); length along X.
  - Leaf origin: on its hinge axis; it extends along +X when closed.
  - Emissive parts are separate children named `:led`, `:ring` (`mat = 'metroEmit'`), so the runtime can recolour them per instance.

Form (the director checks every point):
- **Footprint:** 1.6 × 0.2 × 1.0 (`SPEED_GATES`).
- **Plan:** a sculpted blade. The sides are gently convex (0.2 at the centre, 0.17 at the ends) and both ends are full half-rounds.
  No flat slab faces, no wardrobe silhouette.
- **Base:** it floats on a dark recessed plinth with a 30 mm shadow gap, 60 mm high.
- **Body:** brushed stainless, brushing horizontal along the length.
- **Top:** a 12 mm black-glass deck inset 8 mm from the edge, sloping 20 mm down toward the unpaid end. On the unpaid end there is a
  Ø110 mm validator ring engraved into the glass (`:ring`).
- **LED line:** one 6 mm slot per long side, 60 mm under the top edge (`:led`). Nothing else glows.
- **Leaf:** 10 mm clear glass, height 1.35 (`SPEED_GATES.leafHeight`), a softly curved plan, a 25 mm polished-steel hinge spine, and a
  rounded top edge.
- **Totem:** the stele keeps the totem footprint (0.56 × 0.12 × 2.4). Stainless frame and plinth in the gate language, with a recessed
  face plane exactly where the canvas face goes (`TICKET_HALL.totem.faceY0/faceY1/faceWidth`).
- **Edges:** every edge is bevelled (2 to 3 mm with 3 segments); no hard CG edges.

- [ ] **Step 1:** Write `gate.py` with all dimensions read from a header dict that mirrors `SPEED_GATES` and `TICKET_HALL.totem` values.
- [ ] **Step 2:** Run `node scripts/flagship/make-assets.mjs --set metro gate`. Expected: `TRIS` lines within the limits, and the GLB written.
- [ ] **Step 3:** Render the turntable (4 views, plus a close-up of the validator end) to `shots/threshold-v2/gate/`.
- [ ] **Step 4 (director checkpoint):** The controller reviews the renders against the form list and returns them for revision until every point holds.
- [ ] **Step 5:** Copy to `public/metro/threshold/gate.glb`. Commit `feat(threshold): Blender gate family (cabinet, leaf, totem)`.

### Task 5: Escalator newel model

**Files:**
- Create: `scripts/blender/assets/metro/newel.py` → `public/metro/threshold/newel.glb` (node `esc:newel`)
- Read first: `src/world/metro/escalators.ts` around lines 385 to 390 (`newelNose`, the newel sweep) and `ESCALATOR_VIS` / `ESC_DETAIL` in `src/layoutMetro.ts`

**Interfaces:**
- Produces: node `esc:newel`, with its origin at the point where the code-built newel is placed today and +X along the flight
  direction (away from the steps). Children carry `mat`. The handrail return meets the code-built handrail with its section radius
  exactly `ESCALATOR_VIS.handrailLoopR` (0.1) at the joint.

Form:
- A stainless balustrade end that wraps the glass with a sculpted lozenge nose.
- The handrail returns in a smooth loop into a black inlet boot.
- A comb plate with fine teeth and a warm step-light line (`metroEmit`) across the landing edge.
- Bevelled everywhere. No tube or pipe reading.

- [ ] **Step 1:** Write `newel.py`, with dimensions mirrored from the layout constants in a header dict.
- [ ] **Step 2:** Build it with `make-assets.mjs --set metro newel` (limit 8k tris) and render to `shots/threshold-v2/newel/`.
- [ ] **Step 3 (director checkpoint):** Review the renders; iterate until it holds.
- [ ] **Step 4:** Commit `feat(escalators): Blender newel`.

### Task 6: Rib, rib-gap panel and bench models

**Files:**
- Create: `scripts/blender/assets/metro/rib.py` → `rib.glb`, with nodes `rib:a` (vertical), `rib:b` (leaning), `rib:portal_a`, `rib:portal_b`, `rib:panel`, `rib:skirting`
- Create: `scripts/blender/assets/metro/bench.py` → `bench.glb`, node `bench:south` (a 4.0 m arc segment at radius 15.8)

**Interfaces:**
- Rib origin: at the foot on the wall face (r = 20, y = −30); +X points into the room (toward the axis); +Y is up.
  `rib:panel` spans one 6° gap (its arc at r = 19.95, from y −29.6 to −22.4) with `mat = 'metroOpal'` (emissive at HDR 1.6, ≈3500 K).
  `rib:skirting` spans the same gap.
- Bench origin: at the arc centre, so the runtime places it by rotating about the oculus axis.

Form:
- **Rib:** a tapered blade with soft, rounded edges, from `footWidth` to `topWidth`. Its depth runs from 0.35 at the foot (variant B
  grows to 0.85 at the top as it leans in). Warm white paint (`metroWhitePaint`), smooth, with a faint satin sheen.
- **Portal rib:** the same rib at 1.5 times the width.
- **Bench:** a monolithic pale stone body (`metroStonePale`) with 30 mm soft radii, a recessed shadow gap at the foot, and an oak seat
  insert (existing `wood`).

- [ ] **Step 1:** Write both scripts; build them (limits: rib 3k, bench 6k).
- [ ] **Step 2:** Render 2 bays of 3 ribs each (A and B) with panels lit, plus one bench, to `shots/threshold-v2/ribs/`.
- [ ] **Step 3 (director checkpoint):** Review the renders; iterate.
- [ ] **Step 4:** Commit `feat(threshold): Blender ribs, rib-gap panels, skirting and benches`.

### Task 7: Threshold look render → STOP for Ethan's approval

**Files:**
- Modify: `src/world/metro.ts`: a dev hook `window.__metroBake` (only with `?metrobake=1`, via a dynamic import of three's `GLTFExporter`)
  exposing `exportArea('threshold')`, `exportContext('threshold')` and `anchors('threshold')`, following `window.__flagshipLab`.
  The area holds the static meshes that will be baked; the context holds every other visible mesh within 40 m of (0, −30, 74) as occluders.
- Create: `scripts/blender/look_area.py`: imports the skeleton, the context and the assets placed at the anchors (gates on the arc and
  lines, ribs, panels, benches, newels, totems), applies the real preview materials and the real light sources, and renders Cycles stills.
- Create: `scripts/metro/look-threshold.mjs` (orchestrator; dev server on :5173)

**Interfaces:**
- `anchors('threshold')` returns `{ cabinets: FareFrame[], leaves: Array<FareFrame & { side: 1 | -1 }>, ribs: Array<{ angle: number; kind: 'rib' | 'portal' }>,
  benches: Array<{ angle: number }>, newels: Array<{ x: number; y: number; z: number; yaw: number }>, totems: Array<{ x: number; z: number; yaw: number }> }`.
  Task 10 reuses this.

Light sources in the render (and later in the bake):
- the rib-gap panels (emitters);
- the void rings above −22 and the rim cove, exported as emissive meshes;
- an upward area light over the sky hole (disc r = 10 at y = −32, colour from `SKY_LOOK`, strength tuned so the hole reads as the brightest thing in view).

- [ ] **Step 1:** Implement the hook, the script and the orchestrator.
- [ ] **Step 2:** Render 5 stills at 1440×900 from the existing presets `threshold`, `speedgates` and `tickethall`, plus two new ones:
  `arrival` (eye height on the F3 landing at (10.2, −28.3, 80.3), looking north-west at the arc) and `overlook` (from the centre bench
  looking north across the hole). Render each for rib variants A and B. Save to `shots/threshold-v2/look/`.
- [ ] **Step 3: STOP.** Send Ethan the 10 images, with rib A against rib B side by side. Ask for approval and for the variant choice.
  Do not start Task 8 until he approves. Record his answers in the spec §2.

### Task 8: Runtime fare gates from the GLB

**Files:**
- Create: `src/world/metro/assets.ts`: `loadMetroAssets(ctx: BuildContext): Promise<MetroAssets>` (GLTFLoader plus KTX2Loader with transcoder `${BASE_URL}basis/`)
- Create: `src/world/metro/threshold/fareGates.ts`
- Create: `scripts/fare-gates-test.ts`; register it in `package.json` and `metro-test`
- Modify: `src/world/metro/gates.ts` (remove the fare line; keep the ticket hall and lift heads), `src/world/metro.ts` (await the assets; pass them in)
- Delete: `src/world/metro/fareLine.ts` once nothing imports it

**Interfaces:**
- `MetroAssets = { node(name: string): THREE.Object3D }`. It throws with the asset name if the node is missing.
- `buildFareGates(assets: MetroAssets, lib: MaterialLibrary, opts: { onSpeedGate?(x: number, y: number, z: number, open: boolean): void }):
  { group: THREE.Group; update(dt: number, feet: { x: number; y: number; z: number }): void; envMaterials: THREE.MeshStandardMaterial[]; stats: { calls: number; triangles: number } }`
- Pure helper (exported, tested): `laneOpenTarget(lane: SpeedGateLane, feet: {x,z}, vel: {x,z}, wasOpen: boolean, y: number): boolean`.
  It keeps today's rule (`approachR` 3.0, `lookAheadSec` 0.6, `closeExtra` 0.5, `|y − −30| < 1.6`), measured in the lane frame.

- [ ] **Step 1: Write the failing test** `scripts/fare-gates-test.ts`:
  - For each arc lane, `laneOpenTarget` is true for feet 2.5 m before it along `-frame`, true inside the lane, false at 4 m sideways, false at y −20.
  - Hysteresis holds at `approachR + 0.25`.
  - The instance counts equal the `fareLines()` cabinet count and 2 leaves per lane (use a fake `MetroAssets` with box nodes).
- [ ] **Step 2:** Run `npx tsx scripts/fare-gates-test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement:
  - One `InstancedMesh` per GLB child material (cabinet body, plinth, black glass, `:led`, `:ring`, leaf glass, leaf spine) using cabinet and leaf frames.
  - Leaves swing about their hinge over `panelSeconds` 0.35 through per-instance matrices, parking toward the unpaid side as today.
  - LED and ring brightness per instance via `setColorAt`, between `LED.idle` and `LED.peak`.
  - The audio hook is unchanged.
- [ ] **Step 4:** Run `npm run metro-test` and `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(threshold): instanced Blender fare gates on the arc, lobby and funicular lines`.

### Task 9: Ribs, panels, benches, newels, totems and floor in the scene

**Files:**
- Create: `src/world/metro/threshold/architecture.ts`: builds ribs (the approved variant), panels, skirting, benches and the floor
  field plus bands and inlays as one `THREE.Group` of static meshes, each tagged `userData.mat` and `userData.bake = 'lightmap'`
  (inlays and panels: `'none'`)
- Modify: `src/world/metro/void.ts`:
  - stop building, below y −22, the polished panels, the light rings, the onyx band and the terrazzo Threshold deck;
  - the deck structure (slab edge, girder, lips, rim cove, balustrade) stays;
  - feed the panels into the void light sources only as far as the upper void needs them.
- Modify: `src/world/metro/escalators.ts`: void-flight newels become `esc:newel` instances
- Modify: `src/world/metro/ticketHall.ts`: totem frames become `gate:totem` instances; canvas faces stay
- Modify: `src/world/metro.ts`: add the architecture group to `voidGroup`

**Interfaces:**
- `buildThresholdArchitecture(assets: MetroAssets, lib: MaterialLibrary): { group: THREE.Group; bakeMeshes: THREE.Mesh[]; stats: { calls: number; triangles: number } }`

- [ ] **Step 1:** Implement. The floor field and bands are flat meshes generated from the layout (`slabGeo`-style polygons with holes).
  They carry world UVs from `applyWorldUVs` at the chosen stone tile size. The inlays sit 1 mm above the field and are tagged `bake: 'none'`.
- [ ] **Step 2:** Run `npm run metro-test`, `npm run nav-test`, `npm run graph-test` and `npm run build`. Expected: PASS.
- [ ] **Step 3:** Run `npm run shot -- threshold speedgates tickethall arrival overlook rim escalator --out=threshold-v2/raw` (add the two new presets
  to `PRESET_NAMES` in `src/core/presets.ts`). This is still live light.
- [ ] **Step 4 (director checkpoint):** Compare against the approved look render for form and placement only (light comes in Task 10). Fix any divergence.
- [ ] **Step 5:** Commit `feat(threshold): ribs, rib-gap light, benches, stone floor with paths and inlays; Blender newels and totems`.

### Task 10: Generalised area bake

**Files:**
- Create: `scripts/blender/bake_common.py`: move the shared functions out of `bake_lab.py` (`weld`, `unwrap_lightmap`, `pack_islands`
  use, `setup_cycles`, the bake call, `denoise_atlas`, the exports). `bake_lab.py` imports them, and its behaviour is unchanged.
- Create: `scripts/blender/bake_area.py` and `scripts/metro/bake-area.mjs <area>` (from `bake-lab.mjs`: export, then Blender, then
  `basisu` HDR and LDR, then an atomic publish to `public/metro/<area>/`; `--probe` bakes without publishing)
- Create: `src/lighting/bakedArea.ts`: the runtime loader, generalised from `src/flagship/bake/loadBaked.ts`, which then uses it
- Create: `scripts/baked-area-test.ts`; register it

**Interfaces:**
- `bake_area.py` args: `--skeleton --context --anchors --assets --out --samples 256 --atlas 2048`.
  - Static area meshes and ribs, panels, skirting and benches (placed at the anchors) bake to one lightmap atlas.
  - Outputs: `area.glb` (TEXCOORD_1), `lightmap.ktx2` (UASTC HDR 4x4), `lightmap-ldr.ktx2`, and `manifest.json` (the `BakedManifest`
    fields plus `area`, `bakeSeconds`, `samples`).
- `loadBakedArea(ctx: BuildContext, area: string): Promise<{ group: THREE.Group; manifest: BakedManifest } | null>` returns null (and
  warns) when the manifest is missing or invalid.
- `pickLightmapFormat(renderer: THREE.WebGLRenderer): 'hdr' | 'ldr'` returns `'hdr'` only when `EXT_texture_compression_astc` with the HDR
  profile, or BC6H (`EXT_texture_compression_bptc`), is available.

- [ ] **Step 1: Write the failing test** `scripts/baked-area-test.ts`: `parseManifest` rejects HTML and missing fields;
  `pickLightmapFormat` returns `'ldr'` for a fake renderer without either extension, and `'hdr'` with each.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. Regression: `node scripts/flagship/bake-lab.mjs --probe` still completes, and `scripts/flagship/glb-compare-test.mjs` passes.
- [ ] **Step 4:** Run `node scripts/metro/bake-area.mjs threshold`. Expected: publish to `public/metro/threshold/`, with bake time and sizes printed;
  the lightmap is at most 4 MB and `area.glb` at most 8 MB.
- [ ] **Step 5:** Commit the tooling, the loader and the published bake, with sizes in the message.

### Task 11: Baked Threshold in the game; reflections; exposure match

**Files:**
- Modify: `src/world/metro.ts`: when `loadBakedArea(ctx, 'threshold')` succeeds, hide the raw `bakeMeshes` and add the baked group;
  otherwise keep the raw group and warn
- Modify: `src/lighting/looks.ts`: add a Threshold cube capture at (0, −28.3, 74), applied to the `envMaterials` of the fare gates,
  newels and totems (excluded from the void capture set)
- Modify: `src/lighting/looks.ts` or the metro look constants in `layoutMetro.ts`: a `THRESHOLD_BAKE_EXPOSURE` that matches the
  baked Threshold to the analytic upper void at the −22 seam

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Run `npm run shot -- rim escalator threshold speedgates tickethall arrival overlook lifts --out=threshold-v2/baked`.
- [ ] **Step 3 (director checkpoint):**
  - Review the shots side by side with the approved look renders.
  - Check the descent sequence `rim` → `escalator` → `threshold` for a brightness step (Review Focus 4).
  - Tune `THRESHOLD_BAKE_EXPOSURE` and the white balance until the seam is invisible and the Threshold reads as the brightest place in the void.
- [ ] **Step 4:** Commit `feat(threshold): baked light, Threshold reflection capture, exposure seam`.

### Task 12: Verification, evidence, and STOP for Ethan

**Files:**
- Create: `docs/superpowers/evidence/2026-12-16-threshold-v2.md`

- [ ] **Step 1:** Run `npm run build`, `npm run metro-test`, `npm run nav-test` and `npm run graph-test`. Expected: all pass. Paste the summaries.
- [ ] **Step 2:** Do a headed perf A/B with no other browser tab open:
  `node scripts/perf-presets.mjs balcony,oculus,rim,void,escalator,threshold,speedgates,tickethall,crossing --sizes=1440x900@1 --warm=10 --secs=20`,
  run on `89962bc` and on this branch, alternating twice.
  Expected: every preset is at least 45 fps on this branch; `threshold` draw calls are at most baseline + 6 and triangles at most baseline + 400k.
  If any check fails, stop and report the failing numbers; do not hide the failure.
- [ ] **Step 3:** Record the asset sizes (the `public/` delta is at most 20 MB), the bake time and the perf tables in the evidence doc.
- [ ] **Step 4:** Commit the evidence. **STOP.** Show Ethan the before and after shots (`shots/audit/threshold.png` against `shots/threshold-v2/baked/*`)
  and the numbers, and ask for sign-off before step 2 of the spec (floors and the oculus mega-lift).
