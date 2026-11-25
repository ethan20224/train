# Flagship Phase 1 — Station Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the old streamliner entirely and rework the centre of the shed for the Flagship: a 3.0 m-gauge track at
x = 0 with two purpose-built platforms, Flagship-aware traffic (one placeholder massing model running the schedule),
platform doors from the Flagship door table, a raised footbridge over the Grove, a split throat, renumbered platforms,
Concierge tickets, open gates and closed booking windows.

**Architecture:** `src/layout.ts` stays the single source of truth: new `TrackDef`/`TRACKS`/`ISLANDS`, a Flagship door
table and platform block, new `FOOTBRIDGE` values. Traffic gains per-train length, per-platform stop and an active-platform
allow-list, so the existing interlocked traffic engine runs only the Flagship. A massing model (correct sections, decks,
dome) stands in for the real exterior until Phase 2.

**Tech Stack:** TypeScript strict, three 0.186.1, tsx tests, Playwright browser tests against the :5173 dev server.

**Spec:** `docs/superpowers/specs/2026-11-24-flagship-train-design.md` (§6.2, §6.3, §7, §8, §11 Phase 1).
**Reference:** `.superpowers/sdd/phase1-integration-map.md` (file/line map of every consumer; read it before each task).

## Global Constraints

- `src/layout.ts` is the only home of coordinates and cross-module dimensions; consumers derive, never hard-code.
- Do not touch the Meridian Deep metro: `src/metro/*`, `src/world/metro/*`, preset `train`, `metro-*` scripts.
- No new npm dependencies. No new real lights; never toggle light visibility.
- Station look outside the touched area stays as is (hall, shed structure, islands A and C).
- Quality is the hard requirement; never lower it silently.
- Never stage `src/world/metro/halcyonAds.ts` (user's uncommitted work).
- Every walkable change gets a navigation test; every logic change a passing test; every visual change a real-GPU
  screenshot looked at and judged.
- Track ids stay `T1`, `T2`, `T5`, `T6` (public platform numbers 1–4 west→east); the Flagship track id is `F`.

## Review Focus

1. **Player standing in a door threshold when doors close / train departs** → doors never close on the player; the train
   never departs while the player is on the Flagship platform edge zone in a door opening (Task 3 test).
2. **Flagship ticket held but train away** → requesting summons it; it arrives and docks; board and doors follow
   (Task 3 traffic-sim case, Task 6 walk test).
3. **Walking off the new platform ends (z ≈ 545) or onto the 3.0 m track** → impossible; end railing matches nav
   (Task 2 nav test, Task 4 visuals).
4. **Old footbridge geometry or presets left at the old height** → no orphan piers/stairs at z 228; every bridge preset
   frames the new deck (Task 5 screenshots).
5. **Tests silently hard-coding 6 tracks or z 111** → every test derives from `TRACKS`/`RAIL`; grep proves no literal
   `T3`/`T4`/island `B` remains outside the metro (Task 7).

---

### Task 1: Traffic — per-train length, per-platform stop, active-platform allow-list, hold

**Files:**
- Modify: `src/trains/traffic.ts`, `src/tracks/topology.ts` (export `platformStopS(k)` replacing `PLATFORM_STOP_S` uses)
- Modify: `scripts/traffic-sim.ts`

**Interfaces:**
- Produces:
  - `TrafficOptions { trainLength(k: number): number; activePlatforms: readonly number[]; maxActive: number; yard: boolean; startDocked?: number }` passed to `new Traffic(graph, interlocking, opts, hooks)`.
  - `Train.length: number` (replaces global `TRAIN_L` everywhere; `TRAIN_L` export removed).
  - `Traffic.setHold(k: number, on: boolean): void` — while on, the train on platform k never starts departing; its dwell extends; releasing resumes the normal countdown (≥ `PLATFORM_SAFETY.closedBeforeDeparture` + 2 s remain).
  - `TrackStateOut` unchanged in shape.

- [ ] **Step 1: Failing tests in `scripts/traffic-sim.ts`** (run on the CURRENT 6-track topology with `trainLength = () => 154`, `activePlatforms = all`, `yard: true` — behaviour identical to today: existing assertions still pass), plus new cases:

```ts
test('per-train length: a 428.4 m train stops nose at RAIL.trainStopNoseZ and departs fully', /* activePlatforms=[2], trainLength=()=>428.4, maxActive=1, yard=false; nose error < 0.05 m; departs and deactivates */);
test('allow-list: no train ever appears on a platform outside activePlatforms over 3600 s sim', ...);
test('hold: setHold(k,true) during dwell keeps it docked for 1800 s; release -> departs within dwell remainder', ...);
test('startDocked: train k begins in dwell at the stop at t=0', ...);
```

- [ ] **Step 2: Run** `npx tsx scripts/traffic-sim.ts` — Expected: FAIL on the new cases (options not supported).
- [ ] **Step 3: Implement** in `traffic.ts` (replace every `TRAIN_L` use listed in the map; `PLAN_START`, `DEP_U0`, `SIDING_U0` become per-train; director/tryPending/freePlatforms filter by `activePlatforms`; `yard:false` disables stabled/shunt logic; `maxActive` replaces `MAX_ACTIVE`).
- [ ] **Step 4: Run** `npx tsx scripts/traffic-sim.ts && npm run graph-test` — Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "feat(traffic): per-train length, per-platform stop, active platforms, hold"`

---

### Task 2: Layout contract, split throat, navigation

**Files:**
- Modify: `src/layout.ts`, `src/tracks/topology.ts`, `src/tracks/graph.ts` (`PathDef.gauge?: number`), `src/player/navigation.ts`, `src/core/ticket.ts` (types only), `src/core/presets.ts` (remove the import-time island-B/T3 throw; temporary positions are fine — Task 7 finalises)
- Modify (compile-only adaptations, no visual redesign yet): every consumer in map §2 that destructures `ISLANDS`/indexes 6 tracks
- Create: `scripts/flagship-station-test.ts`; Modify: `scripts/graph-test.ts`, `scripts/nav-test.ts`, `scripts/traffic-sim.ts`, `package.json` (`flagship-test` also runs `flagship-station-test.ts`)

**Interfaces:**
- Produces (layout):
  - `IslandPlatform.id: 'A' | 'FW' | 'FE' | 'C'`; `ISLANDS` = A x[−25,−15] z[108,380]; FW x[−10.0,−3.1] z[108,545]; FE x[3.1,10.0] z[108,545]; C x[15,25] z[108,380] (FW/FE edges derived: `±(FLAGSHIP.bodyWidth/2 + FLAGSHIP_PLATFORM.edgeGapFlagship)` and `±(|T2.centerX| − SISTER_HALF_WIDTH − FLAGSHIP_PLATFORM.edgeGapSister)` with `SISTER_HALF_WIDTH = 1.6`).
  - `TrackDef { id: 'T1'|'T2'|'F'|'T5'|'T6'; centerX: number; gauge: number; platformNumber: 1|2|3|4|null; serves: readonly { island: IslandPlatform['id']; side: 'west'|'east' }[] }`; `TRACKS` = T1(−27.5, 1.435, 1, [A west]), T2(−12.5, 1.435, 2, [A east]), F(0, 3.0, null, [FW east, FE west]), T5(12.5, 1.435, 3, [C west]), T6(27.5, 1.435, 4, [C east]); `FLAGSHIP_TRACK = TRACKS.findIndex(t => t.id === 'F')`.
  - `FLAGSHIP_PLATFORM = { zMax: 545, edgeGapFlagship: 0.1, edgeGapSister: 0.9 }`.
  - `FLAGSHIP_DOORS: readonly { id: 'guestFwd'|'atrium'|'guestAft'; offset: number; width: number; opening: number }[]` — offsets from the nose derived as section-centre − `FLAGSHIP.noseZ`: guestFwd = `library` centre (42.6), atrium = `atrium` centre (185.6), guestAft = `suites2` centre (385.8); widths 1.4 / 3.6 / 1.4; platform openings 1.6 / 4.0 / 1.6.
  - `PLATFORM_SAFETY`: remove `consist`, `carDoorLocalZ`, `carDoorWidth`, `doorOffsets`; add `sisterDoorOffsets` = the exact numeric list today's `doorOffsets()` produces (frozen literal, comment: kept so islands A/C look unchanged until Phase 8 sister trains); add `flagshipZMax = FLAGSHIP_PLATFORM.zMax − 0.35`.
  - `FOOTBRIDGE`: `centerZ 268, zMin 266.2, zMax 269.8, deckTopY 11.3, soffitY 10.5, walkXMin −21.4, walkXMax 21.4, structureXMin −29, structureXMax 29, stairCentersX [−20, −6.55, 6.55, 20], stairHalfWidth 1.4, stairSlope 7/12, stairTopZ 266.2, stairBottomZ = stairTopZ − deckTopY / stairSlope` (FW/FE stair centres derived from the platform centres).
  - `GATES.requireTicket = false` (comment: quiet station until Phase 8 — spec §2).
  - Delete `TRAIN_ROUTE`.
- Produces (topology): remove `inn` paths (old T3/T4), scissors `X1W/E`, `X3W/E`, `XC`, `XM1`, `XM3`, `XMC`, branches `T3b/T4b`, `M_IN` lines; keep out/mid per side with `X2W/E`, Q lanes, yard off T1, spurs `E1/E2` and goods `G` off T6; add path `F`: straight x = 0 from `TRACK_START_Z` to z 2000, role `platform`, rank 0, `startKind 'buffer'`, `endKind 'far'`, `gauge 3.0`, pushed to `farPaths`. Re-route `G` so it never crosses x < 12 (arc north-east instead of west over the mains).
- Produces (navigation): FW/FE regions (edge inset as other islands, end inset at 545), footbridge stairs/landings at the new centres and heights (one stair per island in `ISLANDS` order), deck at the new z/y.

- [ ] **Step 1: Failing tests**
  - `scripts/flagship-station-test.ts`: FW/FE edges at ±3.1 and ±10.0 (1e-9); Flagship body (±3.0) clears FW/FE by 0.1; sister envelope on T2/T5 (±1.6) clears FW/FE by ≥ 0.9; door offsets 42.6 / 185.6 / 385.8 and each door lies inside its section; `FOOTBRIDGE.soffitY − (RAIL.topY + FLAGSHIP.roofAboveRail.tower) ≥ 1.2`; deck clears the shed roof by ≥ 3 m at `walkX` extremes (roof circle through (±32, 10) and (0, 34)); FW/FE z range covers the docked train (zMax ≥ `flagshipSectionZ('stern').zMax` + 5).
  - `scripts/graph-test.ts`: platforms are T1, T2, F, T5, T6; F is straight for its whole length and intersects no other path; every platform reaches a far end; G only from T6; yard only from T1.
  - `scripts/nav-test.ts`: cannot step from FW or FE onto F (x ∈ (−3.1, 3.1)); can walk cross platform → FW → z 540 and back; cannot pass z 545; footbridge: climb FW stair to y 11.3, cross deck to FE stair, descend; island A/C stairs work; old deck at z 228 not walkable.
- [ ] **Step 2: Run** `npx tsx scripts/flagship-station-test.ts; npm run graph-test; npm run nav-test` — Expected: FAIL.
- [ ] **Step 3: Implement** layout, topology, navigation, test updates, compile adaptations (traffic-sim and scheduler now construct `Traffic` with `activePlatforms: [FLAGSHIP_TRACK]`, `maxActive: 1`, `yard: false`, `trainLength: k => k === FLAGSHIP_TRACK ? flagshipLength() : 154`).
- [ ] **Step 4: Run** `npm run build && npm run flagship-test && npm run graph-test && npm run nav-test && npx tsx scripts/traffic-sim.ts && npm run metro-test` — Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "feat(station): centre Flagship track and platforms, split throat, new footbridge contract"`

---

### Task 3: Remove the old train; Flagship massing model; scheduler; platform doors

**Files:**
- Delete: `src/trains/trainModel.ts`, `src/trains/textures.ts`, `src/trains/geom.ts`
- Create: `src/flagship/massing.ts`
- Modify: `src/trains/scheduler.ts`, `src/world/safety.ts`, `src/world/safety/edgeLight.ts`, `src/world/platformEnds/signals.ts` (if needed), `scripts/train-test.mjs`, `scripts/safety-test.mjs`, `scripts/route-test.mjs`

**Interfaces:**
- Consumes: `FLAGSHIP`, `flagshipSectionZ`, `FLAGSHIP_DOORS`, `FLAGSHIP_TRACK`, Task 1 `TrafficOptions`/`setHold`.
- Produces:
  - `VehicleDef { start: number; end: number; centre: number; bogieA: number; bogieB: number }` (distances from the nose).
  - `buildFlagshipMassing(lib: MaterialLibrary): { group: THREE.Group; vehicles: readonly VehicleDef[] }` — 15 section volumes at true size: Deck-1 waist width 6.0 with the tumblehome profile, two-deck roof y 6.3 / tower roof y 9.3 / dome on `nightLounge`, flush glass bands per deck, glass prow faces at both ends, skirts; aged-brass body (library `brass`), `glass` bands; ≤ 12 draw calls; the massing will be replaced in Phase 2, but it must read as a deliberate architectural model, not grey boxes.
  - `poseVehicles(group, vehicles, sample: (d: number, out: RigPoint) => void): void`.
  - `trainControl.setHold(track: number, on: boolean): void` (added to `TrainControl`).
  - Doors: Flagship platform-door runs on FW east and FE west edges with openings at `FLAGSHIP_DOORS` (z = nose + offset); they open only when the F train is in `dwell` **and** `tickets.held?.track === FLAGSHIP_TRACK`, and never close while the player is inside an opening; standard tracks keep runs with openings at `PLATFORM_SAFETY.sisterDoorOffsets`, always closed; `edgeLight` sized by `TRACKS.length`.
  - Flagship starts docked on load (`startDocked: FLAGSHIP_TRACK`).
- [ ] **Step 1: Failing browser tests** (dev server :5173): `train-test.mjs` — exactly one train exists, on F, docked at load with nose z 111 ± 0.05; after `?timescale=60` it departs tail-first and returns; `safety-test.mjs` — F doors closed without a ticket; open with a Flagship ticket during dwell (use the existing `setRequireTicket`/ticket debug hooks or `tickets.set` via `window.__meridian`); A/C doors always closed; doors stay open while the player stands in the atrium opening past the dwell end.
- [ ] **Step 2: Run** `node scripts/train-test.mjs && node scripts/safety-test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement**; delete old files; `grep -rn "trainModel\|LIVERY\|TRAIN_L" src scripts` returns only metro hits.
- [ ] **Step 4: Run** `npm run build && npx tsx scripts/traffic-sim.ts && node scripts/train-test.mjs && node scripts/safety-test.mjs && node scripts/route-test.mjs` — Expected: all pass.
- [ ] **Step 5: Look** `npm run shot -- arches platform shed --out=p1-t3` — massing model visible through the central arch, docked, no errors.
- [ ] **Step 6: Commit** `git commit -m "feat(flagship): remove old train; massing model, scheduler and platform doors"`

---

### Task 4: Station visuals for the new centre

**Files:**
- Modify: `src/world/shed/platforms.ts`, `src/world/shed/layoutData.ts`, `src/world/shed/furniture.ts`, `src/world/tracks.ts`, `src/world/tracks/sleepers.ts`, `src/world/tracks/sweep.ts`, `src/world/trackDetails.ts`, `src/world/platformEnds/data.ts`, `src/world/platformEnds/ends.ts`, `src/world/props/details.ts`, `src/world/gates/sign.ts`
- Create: `src/world/shed/boardingPoint.ts`

**Interfaces:**
- Produces: `buildBoardingPoint(lib: MaterialLibrary): THREE.Group` — at each atrium opening (FW and FE): a carpet runner (deep oxblood wool, brass edge rods) from the platform centre line to the door, two rows of brass stanchions with braided rope, a walnut concierge lectern with a brass lamp; obstacles registered for navigation.
- Visual rules: FW/FE built in the existing platform vocabulary (stone, coping, edge line, lamps, benches, signs) along z 108–545, with an end railing and end lamps at 545; platform signs show `1–4` and the Flagship platforms show an engraved "FLAGSHIP" panel in the same sign style; arch signs read "PLATFORMS 1 · 2 / FLAGSHIP / PLATFORMS 3 · 4"; F track rails at 3.0 m gauge with longer sleepers (4.2 m) and its own buffer stop scaled to the gauge; ballast spans follow `ISLANDS` order generically; island-B barrow/end props removed or rehomed onto FW/FE; signals/stop boards only for tracks in `TRACKS`.
- [ ] **Step 1: Implement**; `npm run build`.
- [ ] **Step 2: Run** `npm run nav-test` (obstacles from the boarding point and furniture must not block the 2.5 m walkway) — Expected: pass.
- [ ] **Step 3: Look** `npm run shot -- arches platform shed haze platformend --out=p1-t4` — judge: coherent platforms, no z-fighting, gauge visibly wider, signs legible, boarding point reads as an arrival.
- [ ] **Step 4: Commit** `git commit -m "feat(station): Flagship platforms, boarding point, wide-gauge track, signage"`

---

### Task 5: Raised footbridge over the Grove

**Files:**
- Modify: `src/world/footbridge/build.ts`, `src/world/footbridge/data.ts`, `src/core/presets.ts` (`bridge`, `bridgedeck`, `throatbridge`), `scripts/walk-test.mjs`

**Interfaces:**
- Produces: the footbridge built entirely from `FOOTBRIDGE` (replace every hard-coded height in the map's list with values derived from `deckTopY`/`soffitY`; stair rise count from `deckTopY` at the existing riser height); four stairs (A, FW, FE, C) with an intermediate landing every ≤ 18 risers (navigation: landing regions at the matching heights); no geometry remains at z 228.
- [ ] **Step 1: Failing test** `walk-test.mjs` bridge section: walk FW stair → deck at y 11.3 (eye 13.0) → FE stair → platform; landings walkable; cannot fall off the deck.
- [ ] **Step 2: Run** `node scripts/walk-test.mjs` — Expected: FAIL at the bridge section.
- [ ] **Step 3: Implement** (nav landings in `navigation.ts` must match the visual landings exactly).
- [ ] **Step 4: Run** `npm run nav-test && node scripts/walk-test.mjs` — Expected: pass.
- [ ] **Step 5: Look** `npm run shot -- bridge bridgedeck throatbridge --out=p1-t5` — the bridge reads as the station's ironwork, clears the massing towers with visible air, deck looks down onto the train roof.
- [ ] **Step 6: Commit** `git commit -m "feat(station): footbridge raised and relocated over the Grove"`

---

### Task 6: Tickets, Concierge, closed windows, board

**Files:**
- Modify: `src/core/ticket.ts`, `src/core/interaction.ts`, `src/ui/ticketUi.ts`, `src/world/props/board.ts`, `src/world/hotel/booking.ts`

**Interfaces:**
- Produces:
  - `Ticket.platform: string` ('1'–'4' or 'FLAGSHIP'); `car`/`seat` optional; `suite?: string`.
  - `buildFlagshipTicket(destination: string, rnd?: () => number): Ticket` — track `FLAGSHIP_TRACK`, platform 'FLAGSHIP', suite one of `Grand Suite 1–4` or `Suite 1–12`, serial `GM-F` + 6 digits.
  - E at the Concierge bell rings it **and** issues the Flagship ticket (prompt "Ring for the concierge"); it calls `trainControl.requestTrain(FLAGSHIP_TRACK)` (summon if away / extend dwell if docked) and forces the board row.
  - Booking windows: prompt "No departures", not actionable; a small engraved "NO DEPARTURES" placard in each window (booking.ts).
  - Board: row 1 is the Flagship (time, destination, `FLAGSHIP`, status `BOARDING` while docked / `DUE` while away); remaining rows blank flaps; random entries disabled.
  - Ticket card shows Suite instead of Car/Seat when `suite` is set.
- [ ] **Step 1: Failing test** `walk-test.mjs` ticket section: gates open without a ticket; window prompt reads "No departures" and E does nothing; bell → ticket with platform 'FLAGSHIP' and a suite; board row 1 shows FLAGSHIP.
- [ ] **Step 2: Run** `node scripts/walk-test.mjs` — Expected: FAIL at the ticket section.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run build && node scripts/walk-test.mjs && node scripts/safety-test.mjs` — Expected: pass.
- [ ] **Step 5: Look** `npm run shot -- booking concierge concourse --out=p1-t6`.
- [ ] **Step 6: Commit** `git commit -m "feat(tickets): Concierge books the Flagship; windows closed; board shows the Flagship"`

---

### Task 7: Presets, acceptance, evidence

**Files:**
- Modify: `src/core/presets.ts`; Create: `docs/flagship/evidence/phase-1.md`

**Interfaces:**
- Produces presets: `platform` (FW, x −6.5, z 150, looking north along the train), `haze` (FW, z 330), `platformend` (FW, z 530), `throat` (FW end looking out), plus new `flagshipbow` (cross platform x 0, z 104.5, eye 1.7, looking at the Bow), `flagshipside` (FE, x 6.5, z 125, three-quarter north-west), `flagshipbridge` (deck over the Grove looking down at the roof).
- [ ] **Step 1: Grep** `grep -rnE "'T3'|'T4'|island B|ISLANDS\[1\]|\b111\b" src scripts --include=*.ts --include=*.mjs | grep -v metro` — Expected: no hits (derive from layout instead).
- [ ] **Step 2: Full test run** `npm run build && npm run flagship-test && npm run graph-test && npm run nav-test && npx tsx scripts/traffic-sim.ts && npm run metro-test && node scripts/train-test.mjs && node scripts/safety-test.mjs && node scripts/walk-test.mjs && node scripts/route-test.mjs` — Expected: all pass.
- [ ] **Step 3: Screenshots** of every preset touched in this phase; judge each with the project checklist.
- [ ] **Step 4: Perf** `node scripts/perf-presets.mjs balcony,concourse,arches,platform,shed,haze,bridge,flagshipbow,flagshipside` — compare with `docs/flagship/evidence/phase-0/baseline.md`; no view regresses by more than 5 %.
- [ ] **Step 5: Write `phase-1.md`** (tests, screenshots list, perf table, director gate decision) and commit `git commit -m "docs(flagship): phase 1 evidence"`.
