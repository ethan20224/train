# Flagship Phase 3 — Boarding and the Heart Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Flagship boardable: walk from the platform through the two-storey Atrium portal into a triple-height
lobby, the Trunk Room, the Grove with its living maple, and along the Deck-2 Promenade through all 15 sections — lit by
production bakes, streamed per section, with the train held while you are aboard.

**Architecture:** Interiors are code-built per section from `FLAGSHIP` + `flagshipOpenings()` (the Phase 2 opening table)
using a shared A-shell kit; each section module returns geometry, navigation regions, bake anchors and bake tags. A
section manager streams baked sections (per-section KTX2 + GLB under `public/flagship/sections/<id>/`) around the player.
The Phase 0 lab pipeline is generalised into `bake-section.mjs <id>` with the spike's production decisions.

**Tech Stack:** TypeScript strict, three 0.186.1, Blender 5.2.1 headless, basisu, Playwright, tsx.

**Spec:** `docs/superpowers/specs/2026-11-24-flagship-train-design.md` (§6.3–6.8, §7 hold, §9, §11 Phase 3).
**Spike decisions:** `docs/flagship/evidence/phase-0/spike.md` §"Production decisions".

## Global Constraints

- Interior vibe: mostly A (walnut, honed travertine, cognac leather, cream bouclé, bronze/brass, deep wool), small B (living nature), small C (sculpted curves, sunken lounges). Warm, alive, not sterile, no sci-fi, no screens.
- The Promenade runs continuously on Deck 2 through all 15 sections, ≥ 2.0 m clear, never through a private suite; bridges/galleries over triple-height spaces; stairs at least every two sections; section joints invisible from inside.
- Deck floors: y 0 / 3.0 / 6.0 (platform-relative); interior width 5.6; openings only from `flagshipOpenings()`.
- Lighting: baked only (HDR UASTC per section, texel 1.5 cm detail / 2.5 cm plain; trim, glass and soft assets → vertex irradiance, point domain, welded); runtime WB near identity, exposure one knob; boost sun share in glass-roofed sections so golden patches read.
- Everything modelled by us, by script; Poly Haven CC0 textures allowed.
- No new real lights, never toggle light visibility, no new npm deps; library materials never mutated.
- ≥ 45 fps aboard on the M2 (headed, 1440x900@1); no frame > 50 ms while streaming.
- Never stage `src/world/metro/halcyonAds.ts`.

## Review Focus

1. **Stepping off while doors close / train departs with player aboard** → impossible: aboard hold set whenever feet are in any interior region; doors never close on the player (Task 3 browser test).
2. **Streaming hitch or black section** when walking fast along the Promenade → next section loaded before visible; raw fallback never shows in production builds (Task 3 test + route test with frame-time assert).
3. **Falling through decks / stuck on stairs / walking into voids** → every stair both ways, void edges blocked by balustrades exactly at nav edges (Task 2 nav tests).
4. **Interior/exterior mismatch** (window in the exterior not matching the interior opening; light leaks at joints) → shots from inside at joints and from the platform at night-glow angles (Tasks 2, 6).
5. **Download creep** → per-section asset budget tracked; total projection stays ≤ ~125 MB (Task 6 report).

---

### Task 1: Interior kit and section framework

**Files:** Create `src/flagship/interior/kit.ts`, `src/flagship/interior/section.ts`, `src/flagship/interior/materials.ts`, `scripts/flagship-interior-test.ts`.
**Interfaces:**
- `interface SectionBuild { id: FlagshipSectionId; group: THREE.Group; regions: Region[]; anchors: BakeAnchors; meshes: THREE.Mesh[] }` (`Region` from `src/player/regions.ts`; `BakeAnchors` generalises the lab's `LabAnchors`: lamps, cove lines, assets with transforms, sunBoost).
- `buildShell(id, lib): Partial<SectionBuild>` — inner skin following the tumblehome, decks and ceilings per `FLAGSHIP.sections[i].decks`, openings cut from `flagshipOpenings(id)`, walnut panelling with vertical grain on panels / horizontal on rails, plaster ceilings with cove recesses, travertine (public) / wool (private) floors, brass trim; every mesh tagged `userData.mat` and `userData.bake`; no hidden or coplanar faces (reuse the lab's hygiene tests).
- Test: shell of each of the 15 sections fits the body envelope minus 0.2 m; openings match `flagshipOpenings`; no coplanar overlaps; tags present.
- Commit `feat(flagship): interior kit and section framework`.

### Task 2: Promenade spine through all sections

**Files:** Create `src/flagship/interior/promenade.ts`, `src/flagship/interior/stairs.ts`; Modify `src/player/navigation.ts` (register train regions as dynamic regions, train-local → world via the docked pose).
**Interfaces:** `buildPromenade(lib): SectionBuild[]` for all 15 sections: Deck-2 walkway on the west side (2.2 m clear, glass roof strip in two-deck sections), bridges across the Grove, Atrium and Library voids, closed, solid walnut doors with brass numerals to the rooms built in Phases 4–6 (no signage saying "coming soon"; doors stay shut until their room exists); straight stairs Deck 1↔2 at least every two sections and Deck 2↔3 in towers; balustrades exactly at nav edges.
- Tests: walk the whole Promenade nose→tail and back in nav; every stair both ways; cannot enter voids or closed rooms; joints continuous.
- Shots from inside at three joints; commit `feat(flagship): promenade spine and stairs through all sections`.

### Task 3: Boarding, aboard hold, section streaming

**Files:** Create `src/flagship/interior/sectionManager.ts`, `src/flagship/boarding.ts`; Modify `src/world/safety.ts`, `src/trains/scheduler.ts`, `scripts/safety-test.mjs`, `scripts/walk-test.mjs`.
**Interfaces:** door threshold regions connecting FW/FE to Deck 1 at each `FLAGSHIP_DOORS` opening, walkable only while docked + doors open; `isAboard(feet): boolean`; `trainControl.setHold(FLAGSHIP_TRACK, 'aboard', aboard)`; `SectionManager.update(cameraZ, aboard)` loads/unloads section bakes (current ±1 plus void-visible set; preload ahead in walk direction), hides interiors when the player is ≥ 80 m away and not aboard (exterior fake interiors take over).
- Tests: board with a ticket → aboard hold set; train never departs while aboard (1 h sim at timescale 60); step off → departs ≥ 30 s later; doors never close in a threshold; walk-test boards and walks nose→tail with no frame > 50 ms.
- Commit `feat(flagship): boarding thresholds, aboard hold, section streaming`.

### Task 4: Grand Atrium and Trunk Room

**Files:** Create `src/flagship/interior/sections/atrium.ts`, `scripts/blender/assets/trunks.py`, `scripts/blender/assets/armchair.py`.
**Content:** triple-height lobby (Deck 1 floor to tower roof), two-storey portals both sides, a floating walnut-and-bronze stair rising Deck 1→2→3 in one sculpted sweep (C), a travertine floor with a brass compass inlay, a reception settee group (bouclé sofa from Phase 0 refined: finer bouclé UV, more sag), cognac leather armchairs, a large floral arrangement, a tea table set with a steaming teapot (sprite steam); aft half Deck 1: **Trunk Room** — glass walls, walnut racks, 12 scripted steamer trunks in leather and brass, brass luggage trolley; the Grove's maple visible through the forward glass.
- Shots: `atriumentry` (stepping in through the portal), `atriumstair`, `trunkroom`. Commit `feat(flagship): grand atrium and trunk room`.

### Task 5: The Grove

**Files:** Create `src/flagship/interior/sections/grove.ts`, `src/flagship/interior/water.ts`; Modify `scripts/blender/assets/tree.py` (maple v2).
**Content:** triple-height glass-roofed void; maple v2 — narrower vase/tiered Japanese maple (crown ≤ 4.6 m, height ≤ 8.2 m, strong horizontal tiers, curved twigs, blended forks, leaf colour variety deep red→amber), rising from a carved stone planter on Deck 1; moss and fern walls (scripted fern cards + moss displacement); a water channel in carved stone with a cheap animated normal shader; the Promenade bridge crossing at Deck 2 with a glass balustrade; benches; dappled sun through the roof (sun boost).
- Shots: `grovebridge`, `grovefloor`, `groveroof` (from the footbridge overlook through the glass roof). Commit `feat(flagship): the grove`.

### Task 6: Production bake pipeline and bakes

**Files:** Create `scripts/flagship/bake-section.mjs`, `scripts/blender/bake_section.py` (generalised from the lab), `src/flagship/bake/sectionBake.ts`; Modify `src/flagship/bake/loadBaked.ts` (move walnut/bark corrections into `src/materials/library.ts` tuning).
**Rules:** per-section export via Playwright of the section's code skeleton + assets + nearby occluders (adjacent sections + station); HDR only; two texel densities by tag; point-domain vertex irradiance welded (maple ≤ 5 MB); per-section manifest; atomic publish; comparator gate. Bake: Atrium, Grove and all 15 spine sections.
- Report: per-section MB, bake minutes, projected total. Commit `feat(flagship): production section bakes`.

### Task 7: Acceptance

Shots of every new preset; walk route test (concourse → Concierge ticket → board at the Atrium → Grove → Promenade nose→tail → alight); perf aboard (`atriumentry`, `grovebridge`, Promenade mid) ≥ 45 fps; evidence `docs/flagship/evidence/phase-3.md`; commit.
