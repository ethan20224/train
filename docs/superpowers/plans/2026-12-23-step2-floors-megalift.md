# Step 2: Floors metro-wide and the oculus mega-lift

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Checkbox steps.

**Goal:** Replace the black "asphalt" terrazzo on every metro level with the Threshold's stone language. Turn the floating Sinking
Floor (the oculus disc, y 0 → −70) into a visible mega-lift: four white masts, counterweights, a crown under the hall, a light that
follows the disc, a glass barrier with gate leaves, scan validators at the hall rim, and a stone docking ring at the Crossing.

**Spec:** `docs/superpowers/specs/2026-12-16-meridian-deep-v2-design.md` §7.2 and §7.9. Director notes:
`docs/superpowers/evidence/2026-12-16-threshold-v2-director-notes.md` (taste and MANDATORY cost rules).

**Tech:** TypeScript strict, three 0.186.1, code only (no Blender, no bake; Ethan, 2026-12-17). Materials come from the runtime
library (`src/materials/library.ts`): `metroStonePale`, `metroStoneDark`, `metroWhitePaint`, `metroSteelSatin`, `metroGlassClear`,
`metroEmit`. Attach them with `voidMaterial()` from `src/world/metro/threshold/glbParts.ts`, which re-attaches the antiTile/darkenStone hooks.

## Global constraints

- Metro coordinates live only in `src/layoutMetro.ts`. Navigation is the truth: every new solid gets an obstacle or hole, plus a test.
- No new npm dependencies. No new real three.js lights. Warm white only (~3000 to 3500 K). Emitters are HDR > 1.2.
- Anti-goals: no primitive reading. Every visible edge gets a bevel or round (ExtrudeGeometry with bevel, or rounded profiles).
  No neon, no floating UI.
- The Grand Hall look does not change, except the validators at the gangway, in the hall's bronze vocabulary.
- 45 fps floor (M2 Air). Draw-call budget for this step: at most +14 across the `disc`, `crossing` and `meridian` presets.
- The deep floors keep `installSensingHalo` (`src/world/metro/materials.ts:403-408`) if the terrazzo had it.
- Tests stay green: `npm run build`, `npm run metro-test`, `npm run nav-test`, `npm run graph-test`. `npx tsx` fails in agent
  shells, so use `./node_modules/.bin/tsx`.
- Shots: ONE contact sheet per task, at ~800 px per tile. The dev server is on http://localhost:5173 (`DEV_URL`). Don't report fps
  from shots.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Design decisions (fixed)

- **Mega-lift masts.** `MEGA_LIFT`:
  - 4 masts at azimuths 45°, 135°, 225° and 315° about (0, 74), mast centre radius 4.9;
  - section: a tapered rounded box, 0.42 (radial) × 0.30 (tangential) at the base, 0.30 × 0.22 at the top, edge radius 0.04;
  - runs from y −70 (Crossing floor) to y −2.5, ending in a **crown**: a white steel ring beam at r 4.9, 0.5 deep, at y −2.5 to −2.0,
    with 4 instanced sheave housings over the masts, set under the hall slab (−1.5) and hidden from the hall by the slab;
  - material: `metroWhitePaint` (warm white).
  - Mast inner edges sit at r ≥ 4.9 − 0.21 = 4.69, which clears the disc (3.5) and the well rings (4.06 + collars).
  - |x| at 45° is ≈ 3.46 ± 0.15, which clears the escalator trusses (|x| ≥ 4.22).
- **Counterweights.** One per mast: a dark satin-steel block, 0.26 × 0.18 × 1.6, running in a slot on the mast's outer face.
  Its y = (topY + bottomY) − discY, clamped to the mast. It moves opposite the disc.
- **Follow-light.** A 12 mm warm emissive slot down each mast's inner face. A shader uniform `uDiscY` brightens a band ±3 m round the
  disc height: idle HDR 1.25, peak 3.0, with a smooth falloff.
- **Penetrations.** At the Meridian deck (y −46) and the Crossing floor (−70), each mast passes through a dark-stone collar
  (r +0.08 around the mast section). Navigation gets an obstacle circle of r 0.32 at each mast, on both levels.
- **Disc barrier.** A glass balustrade (`metroGlassClear`, 12 mm) at r 3.38, height 1.1, with a slim brass cap (the hall vocabulary
  carried on the disc). It replaces the brass handrail, knee rail and stanchions. There is a south opening of ±17° with two curved sliding
  glass leaves that open while docked (`disc.gateOpen(end)`), over `GANGWAY.gateSeconds` 0.35.
- **Disc underside.** A warm emissive ring (HDR 1.6) at r 3.2 under the slab, so the disc glows as it descends.
- **Hall validators.** Two bronze steles either side of the gangway on the hall side of the rim gate, at x = ±1.55, z = 64.7 − 0.75,
  body height 0.95, with a tilted smoked-glass reader and a warm ring (HDR 1.3, peak 3.0 when the player is within 1.2 m).
  Navigation gets obstacle circles of r 0.16.
- **Docking ring (Crossing, y −70).** A stone collar ring (`metroStoneDark`), r 4.06 to 4.7, raised 0.12 with a 20 mm rounded edge,
  carrying the existing well glass. Below the floor in the pit, a satin-steel cradle ring at r 3.55 with 8 buffer blocks (visible
  through the gap as the disc settles).
- **Meridian info screen.** It currently sits inside the disc sweep (centre (0, 71), column at r 3.29). Move it to z = 66.5, on the
  centre line, outside r ≥ 5.5 and clear of the F4 landing and the walking line. This is also Ethan's "move the board back" request.
- **Floors.** Replace terrazzo with stone:
  - Meridian island: a pale field with 0.5 m dark bands along both platform edges and round the well collar.
  - Crossing floor and the Vesper platforms: a pale field with 0.5 m dark bands along the platform edges and the glass-floor border.
    Remove the 1.5 m stainless grid; the slab joints come from the texture.
  - Halcyon island: a DARK field with 0.3 m pale borders (the deep night express mood).
  - L1 and L2 landings: pale.
  - Cavern base (not walkable): dark.
  - Keep every line-colour enamel inlay.

---

### Task S2-1: Layout and navigation for the mega-lift, validators and info screen

Files: `src/layoutMetro.ts` (add `MEGA_LIFT`, `HALL_VALIDATOR`, `DOCK_RING`; move `INFO_SCREENS.meridian`), `src/metro/navData.ts`,
`src/obstacles.ts`, and a new `scripts/megalift-layout-test.ts` (register it in `metro-test`).

Interfaces produced:
- `megaLiftMastCentres(): Array<{x, z, angle}>`
- `megaLiftObstacleCircles(y): Array<{x, z, r}>` for y in {−46, −70}
- `hallValidatorObstacleCircles()`
- `MEGA_LIFT`, `HALL_VALIDATOR`, `DOCK_RING`

Tests:
1. Every mast's inner edge is at r ≥ DISC.r + 0.6, and every mast clears |x| ≥ 4.22 minus its half-width (escalator trusses) at every height.
2. Navigation is blocked at each mast centre on the Meridian deck and the Crossing floor, and is still walkable 0.6 m outside.
3. The validators are blocked, and the gangway (|x| ≤ 0.8 at z = 64) stays walkable.
4. The Meridian board centre is at r ≥ 5.5, and the existing escalator route in `nav-metro-test` still passes.

Commit: `feat(megalift): layout and navigation for masts, validators, docking ring; Meridian board out of the disc sweep`.

### Task S2-2: Stone floors metro-wide

Files: `meridian.ts`, `crossing.ts`, `halcyon.ts`, `shell.ts`, `void.ts` (landings), and the materials wiring. Cut the mast collar
holes at −46 and −70 from `megaLiftMastCentres()`.

Shots (one sheet): `meridian`, `crossing`, `floor`, `deep`, `void`, `glassfloor`, `wellgate`, `mapwall`.

The director checks:
- no asphalt anywhere;
- the slab scale is right (~1.2 m);
- the bands follow the edges;
- the inlays are visible;
- the garden is still warm and green;
- Halcyon is dark and calm.

Commit: `feat(floors): stone floors on every metro level`.

### Task S2-3: Masts, crown, counterweights, follow-light

Files: create `src/world/metro/megaLift.ts`, exporting
`buildMegaLift(lib, kit): { voidGroup, deepGroup, update(discY: number): void, stats }`. Wire it in `metro.ts`, and call `update`
from the frame hook with the disc's current y. Split the masts at y −16 into the void and deep groups (zone visibility). Add the collars.

Shots (one sheet): `disc`, `oculusdown`, `void`, `skyhole`, `meridian`, `crossing`, plus a close shot of the mast and counterweight.

The director checks:
- the masts read as engineered architecture, not boxes;
- the counterweights move opposite the disc;
- the light follows the disc;
- nothing pierces the hall floor.

Commit: `feat(megalift): white masts, crown, counterweights and a light that follows the disc`.

### Task S2-4: Disc barrier, gate leaves, underside glow

Files: `src/world/metro/disc.ts`, and `src/metro/disc.ts` (read-only use of `gateOpen`).

Test: the leaves' open fraction is 1 when docked with the gate open, 0 in motion, monotone over 0.35 s (a pure helper, tested).

Shots: `disc`, `wellgate`, plus a mid-ride shot.

Commit: `feat(megalift): glass barrier with gate leaves and lit underside on the sinking floor`.

### Task S2-5: Hall validators and the Crossing docking ring

Files: `oculus.ts` (the validators, in the bronze vocabulary of `buildGate`), `crossing.ts` (the collar ring and the pit cradle).

Shots: `oculus`, `disc`, `wellgate`, `crossing`.

Commit: `feat(megalift): bronze validators at the hall gangway, stone docking ring at the Crossing`.

### Task S2-6: Verification

Run all four test suites. Make one sheet of 10 presets. Record draw calls and triangles against the step budget in
`docs/superpowers/evidence/2026-12-23-step2.md`. Perf is batched into the final whole-project A/B, run when nothing else renders.

## Order and parallelism

S2-1 first. Then S2-2 runs in parallel with S2-3; they have disjoint files, because S2-2 owns the floor meshes including the collar
holes, and S2-3 owns the new `megaLift.ts`, `metro.ts` wiring and the collars. Then S2-4 runs in parallel with S2-5 (`disc.ts` versus
`oculus.ts`/`crossing.ts`; S2-5 waits for S2-2's `crossing.ts` to merge). Then S2-6.
