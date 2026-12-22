# Meridian Deep v2, steps 1 and 2: verification evidence

Baseline `89962bc`, branch `meridian-deep-v2` at `ec1b54c`. Measured 2026-12-23.

## Verdict

- **45 fps floor: pass.** All 15 branch presets averaged at least 45 fps in both runs. Worst: overlook 51.4, midride 52.2, escalator 52.7.
- **The pass depends on auto quality lowering resolution.** Many presets end at a lower pixel ratio on the branch than on the baseline (threshold: 1.35 on the baseline, 1.10 on the branch), and several have p95 near 33 ms (frames dropping to 30 fps) where the baseline is near 18 ms. No preset was measured at a pinned quality rung.
- **Threshold geometry budget: fail on both counts.** Calls 199 to 228 (+29, budget +20). Triangles 1.98M to 2.43M (+0.45M, budget +0.40M).

The threshold figures compare `ec1b54c` with `89962bc`, so they include Step 2 (metro-wide floors, mega-lift) as well as the Threshold step. The Threshold ledger recorded 208 calls when its lighting task ended; that was not re-measured here, so the split between the two steps is not established.

## Method

- `scripts/perf-presets.mjs` (the `ec1b54c` copy for both arms), headed Chrome, Apple M2, 1440x900@1, 10 s warm-up, 20 s sample, auto quality, one browser per preset. Order: B1, H1, B2, H2.
- Each arm was served from its own clean detached worktree (baseline on port 5187, branch on 5186), because another builder was editing the main checkout.
- An earlier branch run served from the main checkout was discarded (contaminated; one preset also timed out on load). A partial B2 run that overlapped another agent's `nav-test` was discarded and re-run.
- B2 and H2 waited before each preset for other node/build processes to go idle, and found none busy before or after any preset. B1 and H1 had no such check. B1 agrees with B2, and H1 with H2, to within 5 fps.
- The Mac was on battery for the whole session (83% down to under 60%), low power mode off.
- `arrival`, `overlook` and `midride` do not exist on the baseline, so they are branch only.
- All runs: 0 console errors, 2 trains.

### Frame rate (avg fps and p95 frame ms)

| preset | base B1 fps | base B2 fps | branch H1 fps | branch H2 fps | base p95 (B1 / B2) | branch p95 (H1 / H2) |
|---|---|---|---|---|---|---|
| balcony | 54.0 | 58.8 | 57.8 | 57.9 | 33.3 / 18.5 | 18.6 / 18.3 |
| oculus | 58.5 | 58.7 | 57.2 | 57.4 | 18.5 / 18.5 | 18.6 / 18.6 |
| rim | 57.0 | 57.4 | 54.8 | 54.5 | 18.7 / 18.6 | 33.3 / 33.3 |
| void | 58.8 | 58.9 | 55.8 | 56.3 | 18.4 / 18.3 | 32.2 / 32.1 |
| escalator | 57.4 | 58.0 | 52.7 | 53.0 | 18.7 / 18.4 | 33.3 / 33.3 |
| threshold | 60.0 | 60.0 | 56.6 | 56.0 | 16.8 / 16.8 | 31.9 / 32.5 |
| speedgates | 60.0 | 60.0 | 59.5 | 59.6 | 16.8 / 16.8 | 17.9 / 17.5 |
| tickethall | 60.0 | 60.0 | 59.5 | 59.5 | 17.7 / 17.0 | 17.9 / 17.9 |
| arrival | - | - | 55.9 | 56.2 | - | 32.5 / 32.1 |
| overlook | - | - | 51.4 | 54.8 | - | 33.4 / 33.2 |
| disc | 57.6 | 57.3 | 54.2 | 59.1 | 18.7 / 18.7 | 33.2 / 18.6 |
| midride | - | - | 52.2 | 57.0 | - | 33.4 / 18.7 |
| meridian | 60.0 | 60.0 | 55.5 | 58.3 | 18.6 / 16.8 | 32.8 / 18.7 |
| crossing | 57.5 | 57.7 | 55.1 | 53.7 | 18.6 / 18.5 | 32.8 / 33.3 |
| deep | 60.0 | 59.9 | 55.9 | 57.6 | 16.8 / 18.0 | 32.4 / 18.6 |

### Draw calls, triangles, and where auto quality ended (rung / pixel ratio; higher rung = lower quality)

| preset | calls base | calls branch | delta | tris base | tris branch | delta | rung B1 | rung B2 | rung H1 | rung H2 |
|---|---|---|---|---|---|---|---|---|---|---|
| balcony | 320 | 347 | +27 | 3.17M | 3.62M | +0.45M | 2 / 1.20 | 3 / 1.10 | 3 / 1.10 | 3 / 1.10 |
| oculus | 294 | 320 | +26 | 2.80M | 3.25M | +0.45M | 2 / 1.20 | 2 / 1.20 | 2 / 1.20 | 2 / 1.20 |
| rim | 291 | 316 | +25 | 2.80M | 3.25M | +0.45M | 2 / 1.20 | 2 / 1.20 | 2 / 1.20 | 2 / 1.20 |
| void | 182 | 206 | +24 | 2.15M | 2.55M | +0.40M | 1 / 1.35 | 1 / 1.35 | 3 / 1.10 | 3 / 1.10 |
| escalator | 190 | 210 | +20 | 2.47M | 2.87M | +0.40M | 1 / 1.35 | 1 / 1.35 | 3 / 1.10 | 3 / 1.10 |
| threshold | 199 | 228 | +29 | 1.98M | 2.43M | +0.45M | 1 / 1.35 | 1 / 1.35 | 3 / 1.10 | 3 / 1.10 |
| speedgates | 187 | 215 | +28 | 1.79M | 2.23M | +0.44M | 1 / 1.35 | 1 / 1.35 | 1 / 1.35 | 1 / 1.35 |
| tickethall | 165 | 190 | +25 | 1.75M | 2.19M | +0.44M | 1 / 1.35 | 1 / 1.35 | 1 / 1.35 | 1 / 1.35 |
| arrival | - | 222 | - | - | 2.48M | - | - | - | 2 / 1.20 | 2 / 1.20 |
| overlook | - | 230 | - | - | 2.59M | - | - | - | 4 / 1.00 | 3 / 1.10 |
| disc | 188 | 207 | +19 | 2.18M | 2.50M | +0.32M | 1 / 1.35 | 1 / 1.35 | 3 / 1.10 | 2 / 1.20 |
| midride | - | 201 | - | - | 2.41M | - | - | - | 4 / 1.00 | 3 / 1.10 |
| meridian | 211 | 240 | +29 | 2.19M | 2.64M | +0.45M | 1 / 1.35 | 1 / 1.35 | 2 / 1.20 | 1 / 1.35 |
| crossing | 214 | 243 | +29 | 2.27M | 2.73M | +0.46M | 2 / 1.20 | 2 / 1.20 | 4 / 1.00 | 4 / 1.00 |
| deep | 191 | 198 | +7 | 1.74M | 1.81M | +0.07M | 1 / 1.35 | 1 / 1.35 | 2 / 1.20 | 2 / 1.20 |

## Likely cost sources (not isolated by measurement)

1. Brushed steel takes 4 environment samples per pixel (flagged unverified for fps in the Threshold ledger).
2. Mega-lift masts, guide arms, carriages and docking ring: added triangles and calls around `disc`, `midride`, `meridian`, `crossing`.
3. Threshold ribs, benches, newels, fare gates and the analytic rib-gap strip lighting.

## Tests (clean worktree at `ec1b54c`)

| command | result |
|---|---|
| `npm run build` | exit 0, 226 modules; Vite warns a chunk is over 1500 kB |
| `npm run metro-test` | exit 0, all suites pass (layout 17, regions 6, metro nav 24, runtime 16, zones 4, escalator phase 3, train 15, train model 7, choreography 11, map 4, forest 13, root wall 21, day/night 5, sky hint 6, threshold layout 4, fare gates 6, threshold light 8, mega-lift layout 6, mega-lift visual 11) |
| `npm run nav-test` | exit 0, 24 passed |
| `npm run graph-test` | exit 0, GRAPH TEST PASS |

## Assets

`public/` went from 65,322,232 to 67,911,539 bytes: **+2.59 MB** (limit 20 MB).

## Shots

Local files; `shots/` is gitignored, so these links do not resolve on a fresh clone.

- [Threshold, lit](../../../shots/threshold-v2/lit/_sheet.png)
- [Step 2 floors and mega-lift](../../../shots/step2/_sheet.png)

## Rulings (from the SDD ledgers)

### Threshold (`.superpowers/sdd/2026-12-16-threshold-v2/progress.md`)

Scope and process:
- No Blender after Task 6 (Task 7 look render dropped). No Cycles bake: Tasks 10 and 11 replaced by code lighting (rib-gap strip sources, Threshold env capture, N8AO kept, exposure seam). Less bounce-light realism, chosen for cost.
- Rib variant B (leaning) chosen. Existing gate, newel, rib and bench GLBs stay.
- Threshold draw-call budget raised from +6 to +20, since the bake that +6 assumed was dropped. The 45 fps floor stays binding.
- Asset tasks gated by director image review plus one combined code review; renders delivered as one contact sheet; chores on haiku, code on sonnet; parallel agents in isolated worktrees; perf measured only when nothing else renders.

Design and code:
- Pale stone is Poly Haven `marble_01`; dark stone is the existing dark marble set (dark tint).
- Arc lane inner clear width 0.835 m (inherent to the radial design). 55 ribs after skipping the portal.
- Leaf origin at the hinge axis on the floor; closed leaf at 0.55 of cabinet length from the unpaid end.
- Runtime materials key off node `extras.mat`, not glTF material names.
- North "name bay" (no ribs across the lettering), cream floor.
- F4 and hole rim warm-neutral steel; panels never clip or bloom and the Threshold is the brightest place.
- Controller decides approval gates during the overnight run and shows pictures afterwards.

Deferred minors and unverified:
- Task 2: stale `collidePad` comment, vacuous `!r.has(0,84)`, dead `void` lines, thin wide-lane mask margin.
- Task 3: slab repeat at 3.7 m faintly visible at 16 m.
- T4-T6: `darkenStone` cache key omits mid; oak has no anti-tiling (intended); `_probe.mjs` untracked.
- Task 8: floor chevrons removed (lost open-state cue on the floor); spine sinks about 7 mm into the lane-left cabinet face; 22 mm S-bow on wide lanes; possible unhandled rejection of `assetsLoading` if a sync build throws.
- Task 9: newel `mergeGeometries` has no null guard; band math assumes `OCULUS.cx=0`; stale onyx comment at `void.ts:478`.
- Task 10: band cache key is tag-only; gap feather dims panels within about 7 degrees of the portal; reference test reuses the y-kernel.
- Task 11: night mode not verified.

### Step 2, floors and mega-lift (`.superpowers/sdd/2026-12-23-step2-floors-megalift/progress.md`)

- Docking ring and mast bases overlap: the ring is the masts' foot plinth; 0.3 m overlap accepted.
- Cavern strips removed; r2.45 underside kept.
- Physical guide arms and roller carriages added on the masts, with slots in the well glass and deck at -46 and -70, to answer the "disc floats" complaint.
- Accepted: horns to -0.14, 2 light lines per mast, wider bands.
- Director fix round 1: Halcyon floor too black, to polished `#4a4440`; L1 pink to cream. The ledger has no closing entry for this round.
- Step-only draw-call check at build: +7/+9/+9, within +14 (ledger figures, not re-measured). Against `89962bc` the totals are higher (table above).
- S2-1 minors: mast colliders overlap the well hole (no trap); mast x extent is 0.25, not 0.15 (still clears).
