# Meridian Deep v2: design

Date: 2026-12-16 · Branch: `meridian-deep-v2` (from `89962bc`) · Status: decisions made with Ethan in conversation; this document awaits his approval.

Supersedes the round-1 refinement (`meridian-refine`, commits `3836714..f256a9b`), which Ethan rejected as low quality. That branch and a
stash (`meridian-refine partial revert`) are kept as an archive only; nothing here builds on them.

## 1. Intent

Meridian Deep is already impressive in concept. It is let down by execution: hero objects read as code-made primitives, surfaces are
flat colour, lighting is flat, and big floors are empty. Ethan wants it to look like expensive, real architecture and machinery, and he
wants it to be *more*: a station with secrets and a second life. The bar is "would genuinely impress me". A good-looking result that drops
below 45 fps, or anything that looks like a placeholder, is a failure.

### Why round 1 failed (do not repeat)

Round 1 kept every root cause and polished on top: code-built shapes (bevelled boxes), vertex-colour finishes, the "no new lights" rule,
and the same empty compositions. Polish cannot beat those. v2 changes the root causes: **shape** (Blender-modelled), **surface** (real
texture sets), **light** (baked), **composition** (each place designed as a place).

## 2. Decisions

Made by Ethan:
- Hero objects modelled in **Blender** with real PBR textures: fare gates, escalator ends, oculus mega-lift, funicular, capsule lifts, trains.
- **Baked lighting** for static architecture; live light only on moving things. **45 fps floor** on the M2 MacBook Air holds.
- Style for the arrival: **"cathedral of light"** (reference: Calatrava's WTC Oculus: repeating white ribs, light between them, polished floor).
- **Threshold + fare gates first**, pushed to full quality as the bar for everything else.
- New places: **Ghost Station** (−10), **Baths** (−82), and a **hidden shelter** that ties them together.
- Ghost Station is the 1910 platform **left as the 1940s wartime shelter**, as if people walked out yesterday.
- Shelter: **discover** (hidden parts) **plus a drill switch** in a hidden control room at the **end of the Ghost Station's old tunnel**.
- Baths: **dark stone, Zumthor (Therme Vals) style**. **Walk around only**; no entering the water.
- Drill sound: **one deep horn plus machinery sounds**. No voices, no klaxon.
- Drill trains: **one last train per line glides in, opens its doors and parks; blast doors then close over every tunnel mouth**.
- Secrets: **subtle trail** (a shared engraved emblem on every hidden panel, a 1940s shelter map in the Ghost Station).
- Reset: **shelter mode stays until the switch is flipped back**, then everything visibly reverses.
- Small fix: move the Meridian departure board back from the escalator down to the Vesper (green) line.
- Rejected: Meridiana sundial, machine monument, pneumatic post, library, data vault. Do not re-pitch.

Proposed by Claude, accepted by Ethan with the full list ("this is great"):
- Cathedral style applies to the **Threshold and the Meridian bridge underside only** (warm white there). Other levels keep or get their own mood (§4).
- **New floor everywhere** in the metro: warm, pale, polished stone with darker stone walking paths and line-colour inlays.
- Bridge underside: **ribbed belly + glass slots showing the train overhead + light that runs with the train**.
- Funicular: **Stoosbahn-style barrel cabins that rotate to keep the floor level**.
- Build order in §8.

Claude's calls (Ethan to check while reading):
- The old tunnel ends in a **command gallery high in the Crossing wall**, behind the stone panels, with a long viewing slot over the
  cavern, so pulling the switch lets you watch the Crossing transform. A 1940s-style **mechanical status board** (flip indicators per
  zone) on the gallery wall: real hardware, no floating UI.
- Mirror-steel bridge belly is dropped (real reflections cost too much).
- Each later area (oculus lift, funicular, Ghost Station, Baths, shelter) gets a **Blender look render for Ethan's approval before it is
  integrated**. This is the visual check Ethan never had in round 1.

## 3. Goals, non-goals, anti-goals

Goals
1. Every object a visitor walks up to or rides reads as real, expensive design: modelled form, real material response, visible mechanism.
2. Each depth has its own light and mood, so the descent reads as a journey (§4).
3. Three new places that make the station worth exploring and talking about: Ghost Station, Baths, shelter with drill.
4. Every open drop on a walkable surface has a protective barrier that keeps the view.
5. Whole station, Grand Hall included, at least 45 fps on the M2 Air (see memory: the hall baseline is already marginal).

Non-goals
- The Grand Hall's look does not change (only the oculus scan gates are added at its rim).
- No boarding of metro trains (watch only), except the parked drill trains, which may be walked into (open doors).
- No entering the bath water.

Anti-goals (a failure even if it technically works)
- Anything that reads as a primitive, a placeholder or "three.js demo".
- Neon, holograms, glowing outlines, floating UI, sci-fi. Drama comes from scale, light, material and machinery.
- People, music or voice announcements (the drill horn is the single, deliberate exception).
- White-washing the garden: the Crossing keeps its green, shaded, quiet mood.
- Secrets that are signposted. Hidden must stay genuinely hidden to anyone not curious.

## 4. The journey by depth

| Depth | Place | Light and mood |
|---|---|---|
| 0 | Grand Hall | Golden 1910 evening (unchanged) |
| 0 to −10 | Void, carved stone band | Unchanged; a bronze grille now gives a glimpse of amber light |
| −10 | Ghost Station (new) | Amber gaslight, dust in the air, tiled vault |
| −10 to −22 | Void, raw rock band | Unchanged, darker by contrast |
| −22 to −30 | Void, lower band + Threshold | **Cathedral of light**: white ribs rising from the Threshold floor, light between them |
| −46 | Meridian bridge | Bright, open, view; new barrier; ribbed warm-white belly underneath |
| −70 | Crossing garden | Green under warm stone, broken sunlight (kept) |
| −82 | Halcyon hall + Baths (new) | Dark stone, steam, water lit from below |

## 5. Approaches considered

**Build method.** (a) Code-built shapes and finishes: tried in round 1, ceiling too low. (b) Code shapes + real texture sets: better
surfaces, shapes still limited. **(c) Blender-modelled hero objects and baked architecture (chosen)**: real form and light; costs file
size and iteration speed. The repo already has a proven path from the Flagship spike: `scripts/blender/` (`bake_lab.py`, `common.py`,
asset scripts), `src/flagship/bake/loadBaked.ts` (glTF + KTX2 lightmap), `src/lighting/bakedLight.ts` (baked-light-only materials),
`public/basis` (transcoder). v2 extends this path; it does not invent a new one.

**Cathedral scope.** (A) objects only: room stays empty. **(B) Threshold + lower void band becomes the cathedral, upper void keeps its
stone and rock (chosen)**: keeps the time-travel descent and lands in light. (C) ribs all the way up: strongest single image but erases
the 1910 → rock → modern story.

**Lighting.** **Baked (chosen)**: rich light for near-zero frame cost. Live lights with a 30 fps target: rejected. No new lights: round 1's limit.

## 6. Constraints

- three 0.186.1, postprocessing 6.39.5, n8ao 2.0.1; no new npm dependencies (three's own example loaders are fine).
- Bakes run locally in Blender (5.2 installed); outputs (glTF, KTX2) are committed. CI and GitHub Pages build without Blender.
- Metro coordinates live only in `src/layoutMetro.ts`. Navigation is the truth: every walkable change gets a navigation test, visuals match nav edges.
- The live sun in the buried sky still casts real shadows; baked light covers static architecture only. Moving things (disc, cabins,
  trains, doors) take live light and environment reflections.
- Hidden areas (Ghost Station, tunnel, gallery, quarters, Baths) load only when the player is near them (the Flagship's section
  streaming is the precedent), so they cost nothing elsewhere.
- Download size: the Threshold bake is the first measurement; set a per-area budget from it before the second area.
- Existing tests stay green: `npm run build`, `npm run metro-test`, `npm run nav-test`, `npm run graph-test`. Note: `nav-metro-test`
  fails at route point (1, 106) on `89962bc` already (a platform prop blocks the route); fix it early since it is a navigation truth test.

## 7. Areas

### 7.1 Threshold and fare gates (first; the quality bar)

Today: a ring floor (r 10 to 20 at y −30) round the sky hole, at the foot of the 30 m void. Four straight gate lines (east and west at
x = ±8.1, plus the lift lobby and funicular lines) sit against walls at angles unrelated to where the escalators land. The front and back
of the ring are empty. Lifts are west (−17, 74/80), the funicular top station east (x 19 to 24.8).

Design:
- **Ribs.** Repeating warm-white ribs rise from the Threshold floor and fan up the void wall over the polished band (y −22 to −30),
  with light between them. They give the ring its rhythm and its brightness.
- **Gates.** One sculpted gate line (or a symmetric pair) aligned to the escalator arrival axis, following the rib rhythm. Blender
  models: slender, sculpted, steel and glass, real validator readers. They must not be wardrobe-shaped slabs.
- **Purpose for the empty arcs.** The funicular top station and the lift lobby each sit in their own lit rib bay, so routes are obvious
  from the gate line. Remaining arcs get designed furniture or architectural features, not filler.
- **Escalator ends.** The newels and balustrade ends at the Threshold are Blender-modelled; they currently read as tubes.
- **Floor.** The new pale polished stone with path bands and line-colour inlays (§7.9).
- **Bake.** The whole Threshold level and the lower void band are baked.
- **Approval.** A Blender look render of the Threshold before integration.

The re-layout touches navigation: gate lines, lanes and obstacle footprints move, so their tests and `layoutMetro.ts` entries change with them.

### 7.2 Oculus mega-lift (the sinking floor)

- The disc rides inside **four huge white ribs**, in the Threshold's language, so its support is visible: it no longer floats.
- **Counterweights** visibly slide opposite the disc; **light inside each rib follows the disc** down.
- A **protective barrier** all round the disc, closing at the gangway with gate leaves.
- **Scan gates at the hall rim** before boarding (in the 1910 bronze vocabulary, since they stand in the hall).
- **Bottom:** the disc settles into a **stone docking ring** at the Crossing, and its gates open. No more bare railed hole.
- Disc radius stays (it ripples through navigation and the hall).

### 7.3 Funicular

- **Barrel cabins (Stoosbahn principle):** the cabin rotates inside its frame as it moves, so the floor stays level on the ~51° slope.
- Track: a real rail structure (girders, rails, haul rope, rollers), not a beam.
- **Top station:** a lit rib bay on the Threshold with glass screen doors. **Bottom station:** a proper station at the east end of the
  Crossing floor with screen doors.
- The `funicular` camera preset must show it fairly (round 1's view from under the trees hid it).

### 7.4 Capsule lifts

- Glass capsules on a **visible white steel spine**, with cables and turning sheaves in a **glass machine room at the top**.
- **Lit cabin undersides** so the cabins glow like lanterns as they come down through the sky.
- Stops unchanged: −30 / −70 / −82.

### 7.5 Meridian bridge (−46)

- **Barrier:** a low protective edge everywhere the platform drops, keeping the view (it currently feels unsafe).
- **Departure board:** move the column-mounted board back from the escalator down to the Vesper line (F5), so the path is clear.
  Confirm the exact board in-game first.
- **Underside:** a curved, ribbed warm-white belly instead of the flat slab; narrow **glass slots** so the train's underside is visible
  passing overhead (its shadow and flicker sweep the floor below); **light in the belly brightens ahead of an arriving train and runs
  with it**.

### 7.6 Trains (one character per line)

- **Meridian (blue):** the view train. Long nose, panoramic glazing, light and airy.
- **Vesper (green):** the garden train. Timber-lined interior, wide windows, softer rounded form.
- **Halcyon (red):** the deep night express. Dark, heavy, bronze details.
- Shared door positions and envelope (platform screen doors and `METRO_TRAIN` stay valid). Timetable logic untouched.

### 7.7 Ghost Station (−10)

- **Where:** behind the void wall at about −10. The first escalator landing (L1, |x| ≤ 17, z 79.8 to 83.8) ends about 1.4 m short of
  the wall; the layout shows only rock there. Confirm against the hall's own underground parts before designing.
- **Glimpse:** from escalators F1 and F2, a **bronze grille** in the carved stone band shows amber light, a tiled vault and an old wooden car.
- **Entry:** a hidden door off L1, marked only by the shelter emblem.
- **Inside:** a 1910 platform with a tiled vault (City Hall station / Guastavino reference). The **1940s shelter left mid-life**:
  bunks made up, coats on hooks, teacups, a dated newspaper, painted shelter signs, gas-mask hooks. The **old wooden car** is a first-aid
  post. **Gaslight amber.** Not horror: abandoned, not haunted.
- **Clue:** a 1940s shelter map on the wall hints at the old tunnel.
- **Exit:** the old service tunnel winds down through the rock to the command gallery (§7.10).

### 7.8 Baths (−82)

- **Where:** beside the Halcyon hall (diagonal, centre (−20, 74), y −82). The rock either side is free except the lift shafts and F6.
- **Style:** Therme Vals. Stacked grey-green stone, narrow slots of light, pools lit from below, steam.
- **Trains:** Halcyon trains slide past behind **fluted glass** in the shared wall.
- **Walk only:** stone edges, steps, bridges between pools. No entering the water.
- **Shelter role:** the hot spring supplies heat and the water reserve; in shelter mode the Baths visibly switch to reserve (§7.10).

### 7.9 Floors (metro-wide)

- Replace the black speckled field (it reads as asphalt: speckle too big, matte, no borders) with **warm, pale, polished stone** that has
  a soft baked-in sheen, **darker stone path bands** along routes and edges, and **line-colour inlays** on the paths leading to each line.
- In the garden, the same stone in a warmer tone so it sits with the trees.

### 7.10 The shelter

Story: **Meridian Deep was always a refuge.** The 1940s shelter is in the Ghost Station; the 2035 shelter is hidden throughout; the hot
spring keeps it alive.

Discover (always present, hidden):
- **Blast doors** disguised as stone wall panels, shown only by a hairline seam and the shelter **emblem**.
- **Gear lockers** behind ordinary-looking panels: water, filters, cots, lamps, medical kits.
- **Living quarters** behind flush doors on the deep level: sleeping rooms, a mess hall, an air plant room. Ready, silent, empty.
- **Command gallery** at the end of the old tunnel, high in the Crossing wall, with a viewing slot over the cavern and a mechanical status board.

Drill (switch in the gallery):
1. One long deep horn.
2. The last train of each line glides in, opens its doors and parks.
3. Blast doors close over every tunnel mouth; hidden wall doors open; lockers slide out; cots fold down; light shifts to amber.
4. The Baths switch to reserve (visible change at the pools and the plant room).
5. The status board flips zone by zone as each part seals.
6. Sound: machinery only (doors grinding, bolts, fans spinning up).
7. **Stays** in shelter mode until the switch is flipped back; then the whole sequence reverses.

Implementation notes for the builder: the drill is a station-wide state machine; trains must reach a safe parked state through the
existing scheduler, not by teleporting; navigation changes with door states (doors closed = blocked, open = walkable), and that needs tests.

## 8. Build order

1. **Threshold + gates** (also proves the Blender model and bake workflow for metro areas, and sets the size and fps budgets).
2. **Floors** metro-wide, then the **oculus mega-lift** with its scan gates, barrier and docking ring.
3. **Funicular** and **capsule lifts**.
4. **Meridian bridge** (barrier, board, underside) and the **trains**.
5. **Ghost Station**.
6. **Baths**.
7. **Shelter** system and drill.

Each step: a short design note, a Blender look render approved by Ethan, build, a before/after real-GPU screenshot review, and a headed
fps check on the M2 Air (`scripts/perf-presets.mjs`) before the next step.

## 9. Verification

- Real-GPU before and after screenshots of the same presets, plus a review against the anti-goals in §3.
- `npm run build`, `npm run metro-test`, `npm run nav-test`, `npm run graph-test`, plus new tests: every barrier, gate, door state
  and new walkable area; a test that every walkable edge with a drop over 1 m has barrier geometry.
- Headed fps on the M2 Air at every step: whole station at least 45 fps, with no other browser tab rendering (round 1's invalid A/B).

## 10. Left to the builder

Exact rib count, pitch and section; gate count and lane widths within the alignment rule; furniture in the Threshold arcs; texture
resolutions and atlas packing; the Ghost Station's exact length and car model; the Baths' pool layout; the drill timings and the
order of events within the sequence above; streaming radii.

## 11. Open items

- Blender MCP add-on is outdated (Ethan: run `uvx mcp-for-blender install-addon`, restart Blender, Start MCP Server). Headless
  `blender -b -P` scripts (the Flagship path) may make this unnecessary for bakes; MCP is still useful for look renders.
- Space at −10 and −82: layout data says clear; confirm in-scene before those steps.
