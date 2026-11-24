# The Flagship — Grand Meridian's walkable mega-train

Date: 2026-11-24 · Status: **approved by the user 2026-11-24** · Working name: "the Flagship" (final name chosen by the user later)

This replaces the ground-level Art Deco streamliner in `src/trains/` with a brand-new flagship train that the player can
board and explore end to end, and reworks the centre of the train shed around it. A family of smaller sister trains,
which cannot be boarded, follows in a later phase. Everything below was decided with the user in conversation unless it is
marked **[builder's call]** or **[director's call]**.

---

## 1. Intent

The user wants a train that redefines what a train can be: a **mini city on wheels**, so large, warm, luxurious and
quietly surreal that you want to stay aboard and could spend hours exploring without ever feeling you are walking down a
corridor. It must out-class the two real benchmarks we compared against:

- **Train Suite Shiki-shima** (JR East): 10 cars, ~34 guests, glass observation cars at both ends, a two-floor suite with
  a cypress bath. Exquisite craft, normal width.
- **Breitspurbahn** (1940s German proposal, never built): 3 m gauge, double-deck cars ~6 m wide, ~7 m tall; trains
  ~500 m. Enormous, but mass transit. We borrow only its engineering premise.

Ours takes Breitspurbahn's scale, exceeds Shiki-shima's craft, and adds spaces neither imagined: triple-height rooms, a
living tree, water, sport, three distinct observation experiences, and one continuous glass-roofed promenade.

The story the train tells: *"the broad-gauge luxury train they never built, finally built."*

### 1.1 What success looks like
- Walking through the central concourse arch, the Flagship's three-storey glass Bow sits dead centre, framed like a
  painting. From the platform its bronze body and glowing glass roofs stretch away for 420 m and you can see a real tree
  inside it.
- Stepping through the two-storey glass doors into the triple-height Atrium is the single best moment in the station.
- Every section you walk into feels like arriving somewhere new.
- Indoors it looks as close as real-time allows to high-end architectural visualisation: soft light pooling under lamps,
  warm bounce off walnut, soft corners. (Calibration: the *rendering realism* of the user's reference images, not their
  design.)

### 1.2 The reference images (described; the files were not kept)
The user shared five images on 2026-11-24. They calibrate **rendering realism only**, never design:
- **Realism bar (interiors):** a warm double-height wooden lounge with a gallery balcony, spiral stair and cove lighting;
  and a double-height atrium with a glass barrel roof, a gallery looking down, copper handrails, walnut lockers and a navy
  carpeted stair. Target: their soft bounce light, contact shadows, believable materials and lamp glow.
- **What not to copy (design):** in the same images — office desks, tatami, bar and bonsai mashed into one room; sci-fi
  city screens in windows; ticket gates, LED lockers and departure screens inside the train; a wobbly zigzag ceiling light.
- **What not to copy (exterior):** two standard-width double-deck concepts in white/silver with black zigzag glazing, blue
  LED accent lines, exposed bogies, visible car joints and a cab face with headlights.
- The whole station still holds ≥ 45 fps on the user's M2 MacBook Air, including inside the train.

## 2. User decisions (binding)

| Topic | Decision |
|---|---|
| Old train | Remove the current streamliner design entirely, "as if it never existed". Take no design influence from it. The train-arrival logic (traffic, scheduling, interlocking) is kept and adapted. |
| Station | Adapt the station to the train, not the reverse, but **do not rebuild the station**: rework only what the train touches (tracks, platform length/width, heights/clearances, platform doors, the platforms themselves). A purpose-built platform for the Flagship is wanted. |
| Placement | **Centre** of the shed, so it is visible from all sides and framed by the central arch. |
| Fleet | **One walkable Flagship** on its own wide track, plus **smaller sister trains** (same design family, not boardable) on the existing standard tracks — **sister trains are a later phase**. |
| Boarding rule | You can board. While you are aboard, the Flagship never leaves. |
| Operation | The Flagship **comes and goes** on a schedule; sometimes it is not there. **You can get a ticket for it.** |
| Scope of interior | The **entire** interior is walkable, not a sample section. |
| Vibe | **Not sterile.** Warm, alive, tactile, luxurious, modern-futuristic, slightly surreal, **not sci-fi**, plausible (no magic). |
| Exterior | Concept **A**: deep bronze and champagne metal, warm walnut-tinted glass, fine brass reveal lines, "quietly expensive like a luxury watch". Form: **superyacht meets luxury watch** — grand and calm, futuristic through precision. |
| Interior | **Mostly A** (warm grand hotel: walnut, honed travertine, cognac leather, cream bouclé, bronze, deep wool), with a **small mix of B** (living nature) and **C** (jet-age sculpted curves, sunken lounges). |
| Structure | **Neighbourhoods**: one shared A shell everywhere; each district gets its own character on top. No "buildings inside" — "streets and squares" is a metaphor only. |
| Train map | The 15-section map in §6.3, including all three observation experiences (Bow, Dome, Stern). |
| Cargo | A cargo and luggage area on the lowest deck in some sections. |
| Build method | **Hybrid** (§5): structure in code, light baked in Blender, soft/organic objects modelled in Blender. Chosen as the highest-quality option. |
| Performance | Phase it, adapt everything, **no compromise on design**; performance must be achieved by engineering, never by cutting the design. |
| Sci-fi | Out. The user's reference images showed the tells to avoid (blue LED lines, screens in every window, zigzag graphics, gates inside the train). |
| Interim station | **Quiet until the sister-train phase.** After the old train is removed, the four standard tracks stay empty until Phase 8, and the concourse ticket gates let anyone through to the shed in the meantime. The Flagship's own platform doors still require a Flagship ticket. |
| Asset sources | **Everything made by us.** Every model (tree, upholstery, beds, curtains, plants, fixtures) is built by script in code or headless Blender. No AI-generated models, no purchased models, no third-party model libraries. Poly Haven CC0 *textures* remain allowed through the existing fetch pipeline. |
| Download budget | **~150 MB** for all Flagship assets (lightmaps, models, extra textures), hosted on the existing free GitHub Pages deployment. Lightmap resolution and compression are tuned to fit. |

**Quality is the hard requirement; every budget is a target** (user, 2026-11-24: "no quality compromise"). The ~150 MB
download budget, the bake time, draw-call and memory budgets and the make-it-ourselves asset rule are all to be met by
technique (light-only lightmaps over tiled detail textures, denoising, KTX2 compression, streaming, instancing), never by
visibly lowering quality. If a budget or rule would visibly cost quality, the builder stops and brings the user the
trade-off with evidence (screenshots, numbers) for the user to decide. Quality is never lowered silently.

### 2.1 Earlier rules this supersedes
- Grand Meridian design spec (2026-10-05) §1 "No boarding, no train interior" and §5 Art Deco streamliner — **superseded**
  for the Flagship.
- River City expansion spec (2026-10-06) "No train boarding, carriage interiors" — **superseded**.
- Grand Meridian spec §2 "pure Three.js, real-time (no Blender baking)" — **superseded** for the Flagship's interior
  lighting and soft objects only (§5). No new npm dependencies are added; `GLTFLoader`, `KTX2Loader` and the Basis
  transcoder ship inside `three` 0.186.1.
- Meridian Deep's "no boarding of trains" applies to the metro only and is unchanged.

### 2.2 Rules that still hold
No people. No spoken announcements. Fixed golden-hour sun in the hall and shed. Clock frozen at 6:47. Procedural Web
Audio only. `src/layout.ts` is the single source of truth for coordinates and cross-module dimensions. Navigation is the
truth for where you can walk. No new real lights in the scene and never toggle a light's visibility (light comes from the
sun, environment maps, the hemisphere/probe, emissive geometry, and — new — baked lightmaps). Every visual claim is proven
by a real-GPU screenshot; every logic claim by a passing test.

## 3. Goals, non-goals, anti-goals

**Goals**
1. A 420 m, 6 m-wide, two-to-three-deck Flagship with a complete, coherent, walkable interior across all 15 sections.
2. An exterior that reads as one seamless luxury object and whose roofline reads as a city skyline.
3. A boarding experience that is the station's peak moment.
4. Interiors lit to architectural-visualisation quality via baked light.
5. Centre-of-shed integration with a purpose-built platform, working tickets, platform doors and navigation.
6. ≥ 45 fps everywhere on the M2 MacBook Air, including aboard.

**Non-goals (this spec)**
- Riding the train while it moves. The Flagship never departs with the player aboard.
- People, crew or passengers. Life is suggested, never shown (§6.8).
- Sitting, inspecting or using objects. Exploration only (consistent with the station's existing ethos).
- A night face for the interior. The hall and shed have a fixed golden-hour sun (verified: `looks.ts` applies day/night
  only in the deep metro zone). The bake pipeline must allow a second bake later, but none is made now.
- Sister trains (later phase; brief in §10).
- A sci-fi or mega-capacity urban variant (user explored this out of curiosity; explicitly not to be added).

**Anti-goals (would be a failure even if it "works")**
- Sterile, clinical or showroom-cold. Plain white surfaces dominating a space.
- Sci-fi tells: neon, blue LEDs, holograms, glowing UI, screens in windows, greebles, chrome aero noses, glowing stair
  treads, hover/maglev styling.
- A themed-hotel feel where districts look unrelated. The A shell must unify them.
- An AI-slop mash-up room (office desks + tatami + bar + bonsai in one space). Every room has one clear purpose.
- Any space that feels like a corridor. Circulation is always an experience (§6.4).
- Airport cues inside the train: ticket gates, lockers with LEDs, departure screens.
- Visible car joints, exposed wheels, or a cab face with headlights reading as a commuter train.
- Hitting the frame-rate floor by simplifying the design.

## 4. Constraints

- **Stack:** Vite, TypeScript strict, `three@0.186.1`, `postprocessing@6.39.5`, `n8ao@2.0.1`. No new dependencies. Blender
  5.2.1 LTS (installed at `/Applications/Blender.app`, verified) is a *build-time* tool run headless; it is never needed to
  run the site.
- **Hardware:** M2 MacBook Air, 8 GB unified memory, fanless, Chrome at a normal window size. Floor ≥ 45 fps everywhere
  (whole station including the hall), measured headed at 1440×900@1 and 1470×956@2. Known risk: an October measurement
  had the hall below this floor (balcony ~20 fps in the shot harness); Phase 0 re-measures before any work.
- **Memory:** GPU texture memory for the whole station stays < 450 MB (original spec budget). Flagship interiors stream.
- **Deployment:** the site is deployed to GitHub Pages, built in CI without Blender, so bake outputs are committed to the
  repo. Flagship assets stay within **~150 MB** total; interiors load after first paint, never blocking entry. Keep
  re-bakes deliberate (each one adds to repo history).
- **Assets:** every model is made by us, by script (§2). The tree, upholstery and drapery are the hardest pieces; the
  Phase 0 spike must include one scripted hero soft object (an armchair or sofa) and a first scripted tree study, so the
  quality risk is tested at the start, not discovered in Phase 3.
- **Plausibility:** every element must be buildable with real 2030s engineering. Precedents we lean on: Breitspurbahn
  (3 m gauge, 6 m cars), Vista-Dome cars (1950s), Shiki-shima's moving-train cypress bath, the Titanic's pool and squash
  court, Royal Caribbean Oasis-class ships' on-board park with real trees.

## 5. Approaches considered

| | 1. All code, live lighting | 2. All Blender, baked | **3. Hybrid (chosen)** |
|---|---|---|---|
| Method | Everything procedural in TS, as the station is today; live sun + emissive | Whole train modelled in Blender, interior light baked, exported to GLB | Structure procedural in TS from `layout.ts`; Blender bakes interior light and models soft/organic objects |
| Interior realism | Lowest: even light, no lamp pools, weak furniture/tree | Highest | **Highest (same as 2)** |
| Runtime cost | Highest (many emissive/lit surfaces, no GI) | Lowest | **Lowest** |
| Station consistency | Exact | Weakest: dimensions drift from platform doors and navigation | **Exact**: doors, platform doors and nav derive from one table |
| Iteration | Instant | Slow; every change re-bakes | Layout changes instant; re-bake only the changed district |

**Why 3:** the user asked for no compromise on looks; only baked light reaches archviz quality and only a modelling tool
makes a convincing tree, upholstery and drapery. Keeping the skeleton in code preserves the codebase's single-source-of-
truth contract, so the train's doors, the platform doors and the walkable areas can never disagree, and tests enforce it.
Fine sculptural pieces (the curved glass Bow, a carved stair) may still be modelled in Blender, sized from `layout.ts`.

## 6. The train

### 6.1 Exterior
**Character:** grand and calm, futuristic through precision. Not sleek (a pointed nose says speed and wastes the best
observation space), not nostalgic, not boxy, not faceted (Shiki-shima is already angular and champagne-gold; we must
differ in *form*).

- **One continuous skin** of deep bronze and champagne metal, 420 m long. Section joints are hidden behind flush,
  skin-matched cover plates so it reads as a single object.
- **Flush glazing** in warm walnut-tinted glass. Doors disappear into the skin when closed.
- **Skirts** hide bogies and wheels; the train appears to rest on the platform.
- **Tumblehome:** the sides curve gently inward above the Deck-1 waist, like a ship's hull.
- **Brass pinstripes:** fine horizontal brass reveal lines run the whole length and step up and down with the roofline.
- **Glazing rhythm:** a continuous ribbon of glass on Deck 1, taller windows on Deck 2, full-height glass curtain walls on
  the Grove and Atrium towers (the tree and the floating stair are visible from the platform), glass roofs over the Grove,
  the Atrium and the Promenade strip, and a glass bubble Dome over the Night Lounge.
- **Skyline:** two decks for most of the length, rising to three-deck towers (§6.3). The neighbourhoods are readable from
  outside.
- **Ends:** no locomotive and no cab face. Traction is distributed under the floors; the train is **driverless**
  [director's call], so both ends belong to passengers. Each end is an upright, softly curved three-storey glass face in a
  bronze frame, raked slightly forward like a superyacht's bridge window. The **Bow** is fully glazed. The **Stern** is
  more enclosed: a framed glass end with an open-air terrace step, so the two ends differ.
- **Symmetric operation:** at a terminus the train reverses, which is why both ends are glass prows. It arrives Bow-first
  (Bow docks at the concourse end) and departs Stern-first.
- **Lettering:** a small engraved nameplate only. No large logos, no screens on the exterior.
- **Glow:** warm interior light visible through all glass at all times (golden hour); when interiors are not streamed in,
  windows show convincing fake interiors (§9.4), never black glass or flat emissive.

### 6.2 Dimensions and decks
World frame for the docked train: track centre x = 0, platform top y = 0, rail top y = −1.1 (`RAIL.topY`), the train
extends from the Bow at the buffer end toward +z.

| Item | Value |
|---|---|
| Track gauge | 3.0 m |
| Body width | 6.0 m at the Deck-1 waist (tumblehome above) |
| Deck 1 floor | 1.1 m above rail = **y 0, flush with the platform** (boarding level) |
| Deck 2 floor | 4.1 m above rail (y 3.0) |
| Deck 3 floor | 7.1 m above rail (y 6.0), towers only |
| Clear ceiling per deck | ~2.7 m |
| Two-deck roof | 7.4 m above rail (y 6.3) |
| Tower roof | 10.4 m above rail (y 9.3) |
| Dome top | ~11.8 m above rail (y ~10.7) |
| Sections | 15 sections of ~28 m, joined by ~0.6 m flush-covered articulations |
| Overall length | ~428 m (Bow nose at z ≈ 111 when docked → Stern at z ≈ 539) |
| Guests | target ~12–16 suites, ~24–36 guests [builder's call within this range] — the most space per passenger of any vehicle ever built |

All of these become named constants in `src/layout.ts` (a new `FLAGSHIP` block). The section table, door table and deck
heights there are the single source of truth for the model, the platform doors, the platform edges and navigation.

### 6.3 Train map (front to back, as docked)
Approximate z ranges assume 28 m sections + 0.6 m joints from nose z 111; the builder derives exact values in `layout.ts`.

| # | District | Decks | z (approx) | Under shed roof? | What's there / signature moment |
|---|---|---|---|---|---|
| 0 | **The Bow** | 3 | 111–139 | yes | Observation amphitheatre: three tiered terraces step down toward the floor-to-roof glass nose; the lowest tier is a **sunken conversation pit** (C) at the glass, its floor at or below Deck 1, so you sit face to face with the rails running away ahead. Seen head-on through the central concourse arch. |
| 1 | **Library & Gallery** | 2 | 140–168 | yes | Two-storey library: shelves through both decks, a spiral stair, rolling ladders, reading chairs. Art in lit alcoves along the Promenade (collector's-house layer). |
| 2 | **Grand Suites I** | 3 | 168–196 | yes | Each grand suite owns all three floors: lounge, bedroom under a glass ceiling, bath with a window. |
| 3 | **Grand Suites II** | 3 | 197–225 | yes | As above, different finish palette. |
| 4 | **Spa** | 2 | 225–253 | yes | Stone soaking bath with a panorama window, steam room, treatment room, a lap pool with an automatic motion cover (shown open when docked). |
| 5 | **The Grove** | 3 | 254–282 | yes | The heart. A real tree (multi-stem Japanese maple [director's call]) rising through three floors from a stone planter; moss and fern walls; a water channel in carved stone; the Promenade crosses on a bridge; glass roof. The image people screenshot. |
| 6 | **Grand Atrium** | 3 | 283–311 | yes | The boarding hall. Two-storey bronze-framed glass portals on both sides open onto a triple-height lobby with a floating stair; the Grove's tree visible beyond. **The Trunk Room** on Deck 1: a glass-walled luggage hall with guests' trunks on display. |
| 7 | **Dining I** | 2 | 311–339 | yes | The Grand Restaurant: double height, one long marble table plus private alcoves. Kitchen behind staff doors on Deck 1. |
| 8 | **Dining II** | 2 | 340–368 | mostly | Chef's counter; the café on the Promenade; a glass floor over the **wine cellar** on Deck 1; kitchen stores behind staff doors. |
| 9 | **Cinema** | 2 | 368–396 | no | Tiered ~30-seat screening room in velvet recliners spanning both decks. |
| 10 | **Racquet & Gym** | 3 | 397–425 | no | A squash-style court through Decks 1–2 (scaled to the ~5.6 m interior width), a gym with a view on Deck 3; **cargo hold** with flush platform-side loading doors on Deck 1 beside the court. |
| 11 | **Night Lounge** | 2 + Dome | 425–453 | no | Jet-age sunken bar (C), curved banquettes, a self-playing piano, and **the Dome** above: a glass bubble open to the sky. |
| 12 | **Suites I** | 2 | 454–482 | no | Two-floor suites. Luggage hold (walkable service corridor with racks) on Deck 1 where not used by suites. |
| 13 | **Suites II** | 2 | 483–511 | no | As above. |
| 14 | **The Stern** | 3 | 511–539 | no | Rear observation drawing room looking back down the line, a water-vapour fireplace, the open-air terrace step; "the edge of the city", under open sky. |

Skyline (decks): 3 · 2 · 3 · 3 · 2 · 3 · 3 · 2 · 2 · 2 · 3 · 2+dome · 2 · 2 · 3.

### 6.4 Circulation: never a corridor
- **The Promenade** runs continuously on **Deck 2** through all 15 sections. Minimum clear width 2.0 m. A glass roof strip
  over it in two-deck sections. Where it meets a triple-height space (Bow, Grove, Atrium, Library void, Restaurant) it
  becomes a **bridge or gallery looking down into it** — the "squares". It is never routed through a private suite.
- Stairs between decks at least every two sections, plus the signature stairs (Atrium floating stair, Library spiral,
  Bow terraces, grand-suite private stairs).
- Every public district is reachable from the Promenade. Deck 1 need not be continuous.
- Section joints are invisible from inside: no gangway feel, no door-and-step transitions between public sections.
- Exact Promenade side/placement per section, and how suites fit beside it, are **[builder's call]** within these rules.

### 6.5 Interior material language
- **Base (A, everywhere):** walnut panelling and joinery, honed travertine floors in public spaces, deep wool carpet in
  private ones, cognac leather, cream bouclé, bronze and brass hardware, warm plaster ceilings with cove light. The same
  window frames, ceiling profile, handrails and light fittings run through every section.
- **B (nature):** the Grove; planters and moss panels along the Promenade; the Spa's stone and water; real plants in
  suites. Water moves wherever it appears.
- **C (jet-age forms):** sculpted curves at ceilings and stair stringers, the Bow's sunken pit, the Night Lounge's sunken
  bar and banquettes, rounded window corners. Red accents may appear in the Night Lounge only.
- **District accents** sit on top of the shared shell (materials, furniture, colour), never replacing it.
- **Signage:** engraved brass, minimal. No screens anywhere except the cinema screen.

### 6.6 Cargo, luggage and back-of-house
Heavy things sit low (centre of gravity): the Trunk Room (Atrium, Deck 1, walkable, on display), luggage holds (Suites,
Deck 1, walkable service corridors), the cargo hold (Racquet section, Deck 1, visible through its platform-side doors and
walkable), kitchen stores and wine cellar (Dining, Deck 1; cellar visible through a glass floor). **Crew quarters and
kitchens are behind staff-only doors and not modelled** [director's call]; they make the train believable without
spending effort on unseen space.

### 6.7 Observation trio
1. **Bow** — three-tier amphitheatre to the glass nose, sunken pit at track level.
2. **Dome** — glass bubble over the Night Lounge, open to the sky beyond the shed roof.
3. **Stern** — enclosed drawing room with fireplace and terrace step, looking back down the line.

### 6.8 Alive without people
Tables set for dinner; steam from a teapot and the espresso machine; a water-vapour fireplace (real, train-safe
technology); a self-playing piano with moving keys; running water in the Grove channel and the Spa; curtains stirring in
the air-conditioning; open books, a coat over a chair, flowers. All animation is cheap (shader or tiny sprite systems).

## 7. Operation and the ticket

- **Schedule:** the Flagship arrives from the haze on its own line, docks with the Bow at z ≈ 111, dwells, then departs
  Stern-first into the haze, and returns later. Default timings [builder's call, tunable]: dwell ~8 min, away ~2–3 min,
  approach ~60–90 s from spawn.
- **Ticket:** the **Concierge desk** issues the Flagship ticket [director's call: luxury travel is booked through a
  concierge]. Until sister trains exist (Phase 8), the concourse gates let everyone through and the booking windows issue
  nothing (shutters down, "no departures") [director's call on how the windows show it]; from Phase 8 the windows issue
  sister-train tickets and the gates return to requiring a ticket, with a Flagship ticket opening them like any other. If the Flagship is away, a Flagship ticket summons it (it arrives promptly);
  if it is docked, the ticket extends its dwell. Uses the existing `requestTrain`/reservation pattern.
- **Boarding:** the Flagship's platform doors open only when it is docked **and** the player holds a Flagship ticket
  [director's call: matches the station's ticket ritual]. Without one you can admire it from the platform but not board.
- **Hold:** while the player is aboard (inside the train's navigation regions), the train never departs, however long.
- **Leaving:** after the player steps off, the train may depart, but no sooner than ~30 s later; doors close at least the
  existing `closedBeforeDeparture` (6 s) before departure, and never while the player is in a door threshold.
- **Board/announcements:** the departures board shows the Flagship's row with its name and status. No spoken
  announcements.

## 8. Station rework (centre placement)

Only what the train touches changes. Everything else in the hall and shed stays as is.

- **Remove** island B (x −5…5) and tracks T3 and T4. **Add** the Flagship's 3 m-gauge track at x = 0 and **two Flagship
  platforms**, one each side, so it can be boarded and admired from both sides. **Edge gaps** [director's call]: on the
  Flagship side, a near-flush ~0.1 m gap for level boarding with no bridge plate (modern platform practice; it supports
  the "rests on the platform" look); on the sister-track side (T2/T5), keep the existing islands' ~0.9 m gap. That gives
  platforms of roughly x −10.0…−3.1 and 3.1…10.0 (~6.9 m wide). Exact edges are derived in `layout.ts` and pinned by
  layout invariant tests against the Flagship body (at its widest, the Deck-1 waist) and the sister-train envelope.
- **Platform length:** the Flagship platforms run from the cross platform (z 108) to ~z 545, beyond the shed roof
  (z 360) and through the old platform-end zone (z 380–396). Island-B platform-end props, barrows, signals and furniture
  are removed or rehomed.
- **Purpose-built platform character:** Beaux-Arts station vocabulary (it is the station's platform, not the train's
  interior). At the Atrium portals: a boarding point with a carpet runner, brass stanchions and a concierge lectern, so the
  walk to the two-storey doors feels like an arrival. Benches and lamps along the length as on other islands.
- **Platform doors:** rebuilt for the Flagship from its door table: the two-storey Atrium portal plus two guest doors per
  side (near the Library and near Suites II) [director's call: few doors suit 30 guests; luggage goes through the Trunk
  Room]. Same half-height edge-door language and edge light as the other platforms. Cargo doors have no platform door
  (they are not passenger doors).
- **Footbridge:** its soffit (y 6.2) clashes with even the two-deck body. Raise it to clear the towers and **relocate it
  over the Grove** (z ≈ 268) [director's call], turning it into an overlook onto the Grove's glass roof and the tree.
  Stairs (and/or lifts using the existing lift system) [builder's call] land on islands A and C and the Flagship
  platforms. The shed roof has ample height there (≈ 26 m at x ±21).
- **Shed clearance:** towers (y 9.3) and Dome (y ~10.7) sit near x = 0 where the arched roof is ~30 m+ high; verify with
  an invariant. The Dome is beyond the roof (z ~425–453) under open sky.
- **Throat and route out:** the Flagship's line continues straight north at x = 0 to the haze. The standard throat is
  re-laid as **two independent halves** (T1/T2 to western main lines, T5/T6 to eastern), flanking the broad-gauge line,
  without crossing it [director's call: least rework, no mixed-gauge pointwork; the loss of west-east cross-connection is
  invisible to the player]. The goods-line flyover and carriage-yard lead must still work or be rerouted; graph,
  interlocking and traffic tests must pass.
- **Numbering and signage:** sister platforms renumbered 1–4 (west to east) [director's call]; the Flagship platforms
  carry the train's name. Update the departures board, platform signs, tickets (`ticket.ts` currently assumes 6 tracks and
  "car/seat"; the Flagship ticket shows a suite), info screens and presets.
- **Navigation:** new platform regions; Flagship interior regions per deck with stairs as ramps; boarding thresholds that
  connect platform and train **only while docked and doors open**. The existing navigation supports straight stairs;
  spiral stairs and the Bow's terraces may require extending it (helical ramps) **[builder's call, with tests]**.
- **Old train removal:** delete the streamliner model, its textures and liveries (`src/trains/trainModel.ts`,
  `textures.ts`, livery code) and every reference (`world/safety.ts` imports its consist constants; `layout.ts`
  `PLATFORM_SAFETY.consist` mirrors them). This includes the parked sets in the carriage yard. Keep and adapt
  `traffic.ts`, `scheduler.ts` and `src/tracks/*`; until Phase 8 they run only the Flagship, and the standard tracks,
  their platform doors and signals sit idle (doors closed, signals at danger).

## 9. Rendering and performance

### 9.1 Pipeline (hybrid)
1. **Code builds the skeleton** from `layout.ts`: shell, decks, walls, stairs, doors, glazing, fixed joinery.
2. **Blender, headless, at build time**, receives that geometry (exported via `GLTFExporter` from a Node script) plus
   Blender-modelled soft/organic assets (tree, sofas, beds, curtains, plants, the Bow's curved glass if needed), lights the
   interior per district (golden-hour daylight through the actual windows plus warm 2700 K lamps) and **bakes lightmaps**
   with Cycles.
3. Lightmaps (KTX2-compressed) and soft assets (GLB) are written to `public/` and loaded by the train module, keyed to the
   code-built meshes (second UV set). Per-district reflection environments are baked or captured once.
4. A scripted, repeatable pipeline: re-running it for one district re-bakes only that district. Bake time per district
   on the M2 is an unknown to measure in Phase 0.

### 9.2 Streaming and visibility
- The exterior is always available at LOD (near/mid/far).
- Interior districts load and render only near the player: the district you are in, its neighbours, and anything visible
  through a void or glass wall (e.g. the Grove from the Atrium). Everything else is hidden and, if needed, unloaded.
  Toggle renderables only, never lights (the established airlock rule).
- Loading never hitches: no frame over 50 ms while walking the full length or crossing a boarding threshold.
- While moving or far away, the train shows fake interiors behind glass (§9.4).

### 9.3 Budgets (starting points; Phase 0 refines)
- Whole frame ≤ 250 draw calls and ≤ 2.5 M triangles (original station budget), including the view from inside the train
  out to the shed.
- GPU textures < 450 MB station-wide, with Flagship lightmaps streamed.
- Flagship exterior: draw calls kept to a small fixed number per LOD via merging/instancing [builder's call].
- When the Flagship comes to rest, refresh the static sun shadow map once so its 420 m body casts onto the platforms
  (the map is not updated per frame).

### 9.4 Fake interiors
An interior-mapping shader on exterior glass shows warm, plausible rooms (with parallax) whenever real interiors are not
loaded, so the train always looks inhabited from outside.

### 9.5 Quality bar (screenshot review)
Each district passes the project's screenshot checklist plus: reads as warm and alive (not sterile), one clear purpose per
room, no sci-fi tells, materials at correct world scale, soft baked light visibly pooling, no light leaks or seams at
section joints, the A shell continuous across districts.

## 10. Sister trains (later phase, brief)
Standard gauge on the existing tracks, existing loading gauge (≤ 3.2 m wide), sized to the existing 272 m platforms.
Same design family: bronze skin, flush walnut glass, brass pinstripes, glass ends, skirts. Not boardable; fake interiors
only. They restore the station's rhythm of arrivals and departures via the kept traffic logic. Designed in their own
brief when that phase begins.

## 11. Phases (each ends with a gate: tests pass, screenshots reviewed, fps measured, user sees it)

| Phase | Content |
|---|---|
| 0 | Re-measure fps baseline. **If any existing view is below 45 fps, a station optimisation pass (0b) comes before Phase 1** [director's call: the user's floor is whole-station, and every later gate depends on it]. **Pipeline spike**: one test room through code → Blender bake → KTX2 → three.js, judged against the quality bar; measure bake time, M2 memory headroom and runtime cost. Go/no-go on the hybrid pipeline. If bakes are too slow or run out of memory, first try denoised low-sample bakes and overnight per-district batches; if quality still fails, report results to the user before changing approach. |
| 1 | Remove the old train. Station rework: centre track, two Flagship platforms, platform doors, footbridge overlook, throat split, renumbering, ticket/Concierge, board, navigation. A placeholder Flagship body runs the schedule. |
| 2 | Flagship exterior in full: skin, skyline, Bow and Stern, glazing, skirts, doors, LODs, fake interiors, arrival/dwell/departure and reverse running, docked shadow. |
| 3 | Boarding and the heart: Atrium (+ Trunk Room), the Grove, the Promenade spine through all sections, boarding hold logic, interior streaming, production bake pipeline. |
| 4 | Observation trio: Bow, Dome (+ Night Lounge), Stern. |
| 5 | Hospitality: Dining I & II (+ cellar), Library & Gallery, Cinema. |
| 6 | Living: Grand Suites I & II, Suites I & II, Spa, Racquet & Gym, luggage and cargo holds. |
| 7 | Sound (per-district room tone, footsteps by floor material, water, fireplace, piano, doors, arrival rumble and brakes), polish, full performance acceptance. |
| 8 | Sister trains. |

## 12. Left to the builder
Exact z/x values (derived in `layout.ts` from the rules here); Promenade placement per section; suite count within
12–16 and their internal layouts; stair positions; LOD and merging strategy; streaming radius; bake settings and lightmap
resolution; schedule timings; footbridge stair/lift design; navigation extensions for spiral stairs and terraces;
district-level furniture and accent palettes within §6.5.

## 13. Verification
- `npm run build` clean; all existing test suites pass after adaptation (`metro-test`, `nav-test`, `graph-test`,
  `traffic-sim`, train tests); new tests for: layout invariants (clearances against body, towers, Dome, footbridge; platform
  edges; door table ↔ platform doors), navigation (every stair both ways, boarding thresholds only open when docked + doors
  open + ticket, no access to staff areas, cannot fall onto track), operation (never departs with player aboard; doors
  never close on the player; ticket summons and extends).
- Route test: concourse → Concierge → gates → Flagship platform → board → walk Bow to Stern on every deck → alight, with
  no frame over 50 ms.
- Headed perf on the M2 at both window sizes: every preset ≥ 45 fps, including new presets: central-arch view of the Bow,
  platform three-quarter, Atrium entry, Grove from the bridge, footbridge overlook, Bow pit, Dome, Stern, each district.
- Real-GPU screenshots of every district reviewed against §9.5 before each gate.
