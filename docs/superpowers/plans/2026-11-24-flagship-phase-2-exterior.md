# Flagship Phase 2 — Exterior Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Phase 1 massing model with the Flagship's full exterior — one seamless 428 m bronze body with a
city-skyline roofline, upright curved glass prows (Bow fully glazed, Stern framed with a terrace step), flush walnut-tinted
glazing with convincing fake interiors, brass pinstripes, skirts, working doors, LODs and a docked shadow.

**Architecture:** The F track is straight end to end, so the consist is posed as **one rigid body** (articulation joints
are visual only): every section is generated in train-local space from `FLAGSHIP`, then merged per material per LOD into
a handful of meshes. Profiles (tumblehome cross-section, prow surfaces) are analytic, so dimensions stay in `layout.ts`.
Exterior materials are dedicated physical materials with a platform-side environment capture; windows use an
interior-mapping shader fed by a cubemap rendered once at load from a small code-built warm room.

**Tech Stack:** TypeScript strict, three 0.186.1 (MeshPhysicalMaterial, CubeCamera/PMREM, onBeforeCompile), tsx tests,
Playwright shots.

**Spec:** `docs/superpowers/specs/2026-11-24-flagship-train-design.md` (§6.1, §6.2, §6.3 skyline, §9.3, §9.4, §11 Phase 2).

## Global Constraints

- Character: grand and calm, futuristic through precision; superyacht meets luxury watch. Not sleek, not nostalgic, not
  boxy, not faceted. No cab face, no headlights, no logos, no screens, no LED strips, no sci-fi tells (spec §3 anti-goals).
- Materials (spec §2): deep bronze + champagne metal, warm walnut-tinted glass, fine brass reveal lines.
- One continuous skin: section joints hidden behind flush, skin-matched cover plates; glass flush; doors disappear into
  the skin when closed; skirts hide bogies; tumblehome above the Deck-1 waist.
- Dimensions only from `src/layout.ts` (`FLAGSHIP`, `flagshipSectionZ`, `FLAGSHIP_DOORS`, decks, roofs).
- No new real lights; never toggle light visibility; no new npm dependencies.
- ≥ 45 fps on Flagship presets; no existing view regresses > 5 % vs Phase 1 evidence.
- Quality is the hard requirement; never lower it silently. Every visual claim proven by a real-GPU screenshot.
- Never stage `src/world/metro/halcyonAds.ts`.

## Review Focus

1. **Seams between sections or LOD levels** (cracks, z-fighting at cover plates, popping) → none visible at any distance
   (Task 2 shots at 5 m, 30 m, 150 m, 400 m).
2. **Fake interiors reading as wallpaper** (no parallax, same room repeated in lockstep) → per-window variation (room
   seed, lamp on/off, curtain) and correct parallax at grazing angles (Task 3 shots).
3. **Bronze reading as plastic or as chrome** → reflections of the shed's ironwork and golden light visible, roughness
   between satin and polished (Task 1 shots).
4. **Doors and platform doors out of sync** → train doors open only when the platform doors open and close first
   (Task 4 browser test).
5. **Shadow artefacts when docked / ghost shadow after departure** → shadow refreshed on arrival and on departure start
   (Task 5 shot pair).

---

### Task 1: Exterior materials and environment

**Files:** Create `src/flagship/exterior/materials.ts`; Modify `src/flagship/massing.ts` (temporarily use the new materials so they can be judged on the massing).

**Interfaces:**
- Produces: `createFlagshipExteriorMaterials(lib: MaterialLibrary, env: THREE.Texture): FlagshipExteriorMaterials` with
  `bronze` (MeshPhysicalMaterial: metalness 1, warm bronze base ~ linear (0.42, 0.25, 0.13), roughness 0.28 with a subtle
  procedural anisotropic brushing normal along +z, clearcoat 0.6 / clearcoatRoughness 0.12), `champagne` (lighter warm
  metal for frames/plates), `brass` (pinstripes, polished), `glass` (walnut tint, reflective, uses the window shader from
  Task 3 later; plain tinted physical glass for now), `skirt` (darker bronze, roughness 0.45), `rubber` (gasket black).
- `captureFlagshipEnv(renderer, scene, at: THREE.Vector3): THREE.Texture` — one CubeCamera capture at the platform beside
  the docked train (FE, mid-length, y 3) after the world is built, PMREM'd; used only by Flagship exterior materials.
- [ ] **Step 1:** Implement; apply to the massing; `npm run build`.
- [ ] **Step 2: Look** `npm run shot -- flagshipbow flagshipside platform --out=p2-t1` — bronze shows shed ironwork reflections and warm sky; not plastic, not chrome. Iterate.
- [ ] **Step 3: Commit** `git commit -m "feat(flagship): exterior materials and platform environment capture"`

---

### Task 2: Body, skyline, prows, skirts

**Files:** Create `src/flagship/exterior/profile.ts`, `src/flagship/exterior/body.ts`, `src/flagship/exterior/prow.ts`, `scripts/flagship-exterior-test.ts`; Modify `src/trains/scheduler.ts` (use the new model), delete `src/flagship/massing.ts` once replaced.

**Interfaces:**
- Produces:
  - `crossSection(decks: 2 | 3): P2[]` — closed train-local (x, y) outline: flat underside at skirt bottom (rail + 0.25 m), vertical sides from skirt to the Deck-1 waist (y = deck-2 floor), tumblehome arc inward to roof shoulder (half-width 2.75 at the roof), roof crown radius 9 m; y relative to rail top. Two- and three-deck variants share the lower body exactly so the skyline steps only above the waist.
  - `flagshipOpenings(id: FlagshipSectionId): readonly Opening[]` in `src/layout.ts` (`Opening { side: 'west' | 'east' | 'roof' | 'end'; deck: 1 | 2 | 3; z0: number; z1: number; y0: number; y1: number; kind: 'ribbon' | 'window' | 'curtain' | 'door' | 'roofGlass' | 'dome' }`, train-local z from the nose, y rail-relative) — the single window/door/roof-glass table; Phase 3 interiors cut the same openings from it. Test: openings never overlap each other or the joint cover plates; doors coincide with `FLAGSHIP_DOORS`.
  - `buildFlagshipBody(mats: FlagshipExteriorMaterials, lod: 0 | 1 | 2): THREE.Group` — all 15 sections in train-local space (+z from the nose), merged per material: skin (with window openings cut per deck: Deck-1 continuous ribbon, Deck-2 tall windows on a 2.0 m rhythm, full-height curtain walls on `grove` and `atrium`), joint cover plates (champagne, 0.6 m, flush, 2 mm reveal lines), glass, brass pinstripes (one continuous 22 mm line at the waist and one at each roof shoulder, stepping vertically at tower ends with 45° radiused bends), roof glazing strips (Promenade strip over two-deck sections, full glass roofs over `grove` and `atrium`), Dome on `nightLounge` (glass bubble, champagne ribs every 1.5 m), skirts (to 0.25 m above rail, recessed 40 mm), gaskets.
  - `buildProw(end: 'bow' | 'stern', mats, lod): THREE.Group` — upright, softly curved three-storey glass face in a bronze frame, raked forward 8° from vertical, plan curvature radius 7 m, corner radius 1.2 m blending into the tumblehome; Bow: single sweep of glass from Deck-1 floor to roof with thin champagne mullions at deck lines only; Stern: framed glass end inset 1.2 m creating an open-air terrace step at Deck 2 with a glass balustrade.
  - LOD 0 (≤ 120 m from camera): full detail; LOD 1 (≤ 400 m): no gaskets/reveal lines, coarser curves; LOD 2: silhouette + glazing bands. Swap per section by distance with hysteresis (no popping visible at swap distance).
- [ ] **Step 1: Failing tests** `scripts/flagship-exterior-test.ts`: crossSection max |x| = 3.0 at the waist and ≤ 2.75 at the roof; two-deck roof y = 7.4, tower roof y = 10.4, dome top ≤ 11.8 (rail-relative); body bounding box length = `flagshipLength()`; no section's geometry exceeds the body envelope; per-LOD draw-call count (distinct materials) ≤ 8; triangle counts LOD0 ≤ 900 k, LOD1 ≤ 250 k, LOD2 ≤ 40 k.
- [ ] **Step 2: Run** `./node_modules/.bin/tsx scripts/flagship-exterior-test.ts` — FAIL.
- [ ] **Step 3: Implement**; scheduler poses the rigid body along F (single transform).
- [ ] **Step 4: Run** tests + `npm run build` — PASS.
- [ ] **Step 5: Look** shots at 5 m (`flagshipbow`), 30 m (`flagshipside`), 150 m (`arches`), 400 m (`haze` looking back), `bridge` (roofline from above): seamless, skyline reads as a city, prows are the hero, no cracks.
- [ ] **Step 6: Commit** `git commit -m "feat(flagship): seamless bronze body, skyline, prows and skirts with LODs"`

---

### Task 3: Fake interiors behind the glass

**Files:** Create `src/flagship/exterior/interiorMap.ts`, `src/flagship/exterior/roomProxy.ts`.

**Interfaces:**
- Produces:
  - `buildRoomProxyCubemap(renderer, lib): THREE.CubeTexture` — renders once at load a small code-built warm room (walnut panelling, plaster ceiling with a glowing cove, travertine floor, a lamp pool, a sofa block, a curtain edge) with emissive-only lighting into a 256² cubemap; disposed scene afterwards.
  - `applyInteriorMapping(glass: THREE.MeshPhysicalMaterial, cube: THREE.CubeTexture, opts: { roomDepth: number }): THREE.MeshPhysicalMaterial` — clone; fragment injection: per-window room cell from glass UVs (cell = one window), ray-box intersection inside a virtual room of depth `roomDepth` (2.8 m on Deck 1/2, 6 m on curtain walls), sample cube; per-cell hash varies yaw (0/90/180/270°), lamp intensity (0.3–1.0), 15 % cells with half-drawn curtain; mixed under the glass reflection with Fresnel; emissive contribution so windows glow warmly from the platform.
- [ ] **Step 1:** Implement; apply to all exterior glass except the Bow and the Dome (they show sky/through-views only until Phase 4).
- [ ] **Step 2: Look** `npm run shot -- flagshipside platform haze --out=p2-t3` — inhabited warm rooms with parallax, no visible repetition, reflections still read.
- [ ] **Step 3: Commit** `git commit -m "feat(flagship): interior-mapped windows with per-room variation"`

---

### Task 4: Doors

**Files:** Create `src/flagship/exterior/doors.ts`; Modify `src/trains/scheduler.ts`, `scripts/safety-test.mjs`.

**Interfaces:**
- Produces: `buildFlagshipDoors(mats): { group: THREE.Group; setOpen(id: 'guestFwd' | 'atrium' | 'guestAft', side: 'west' | 'east', t: number): void }` — leaves flush with the skin when closed (same curvature), on both sides at `FLAGSHIP_DOORS` offsets; open = pull in 30 mm then slide along the skin over 1.6 s; the atrium portal is two-storey (Deck-1 floor to Deck-2 ceiling, 3.6 m wide, bronze-framed glass leaves). Doors open 0.3 s after the platform doors finish opening and close 0.5 s before the platform doors start closing.
- [ ] **Step 1: Failing test** `safety-test.mjs`: with a Flagship ticket during dwell, `__meridian.flagshipDoors()` reports atrium open after platform doors open; closed before platform doors close; never open while moving.
- [ ] **Step 2–4:** Run → FAIL; implement; run `node scripts/safety-test.mjs` → PASS.
- [ ] **Step 5: Look** `npm run shot -- flagshipside --out=p2-t4` with doors open (use the debug hook to hold doors open for the shot).
- [ ] **Step 6: Commit** `git commit -m "feat(flagship): flush sliding doors and two-storey atrium portal"`

---

### Task 5: Docked shadow, nameplate, polish, acceptance

**Files:** Modify `src/trains/scheduler.ts`, `src/lighting/lighting.ts` (expose `requestStaticShadowRefresh()`), Create `src/flagship/exterior/nameplate.ts`, `docs/flagship/evidence/phase-2.md`.

**Interfaces:**
- Produces: `requestStaticShadowRefresh(): void` (sets the static shadow map to re-render once next frame); the Flagship casts into the static map only while docked (refresh when it comes to rest and when it starts departing); a small engraved brass nameplate (emblem only, no text until the user names the train) beside each atrium portal.
- [ ] **Step 1:** Implement; build.
- [ ] **Step 2: Look** shot pair `flagshipside` docked vs. after departure: shadow present then gone, no ghost.
- [ ] **Step 3: Full tests** `npm run build && npm run flagship-test && npm run graph-test && npm run nav-test && ./node_modules/.bin/tsx scripts/traffic-sim.ts && node scripts/train-test.mjs && node scripts/safety-test.mjs && node scripts/walk-test.mjs`.
- [ ] **Step 4: Perf** `node scripts/perf-presets.mjs arches,platform,shed,haze,bridge,flagshipbow,flagshipside --sizes=1440x900@1` vs Phase 1 evidence.
- [ ] **Step 5:** Write `phase-2.md` (shots, perf, gate decision); commit `git commit -m "feat(flagship): docked shadow, nameplate; phase 2 evidence"`.
