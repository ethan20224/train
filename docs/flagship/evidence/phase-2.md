# Phase 2 evidence — Flagship exterior

Date: 2026-11-26 · Branch `flagship` · Gate decision: proposed PASS (director to confirm).

## What changed
- **Materials and environment** (fb6ce06): deep bronze lacquered skin brushed nose-to-tail, champagne plates and frames,
  polished brass pinstripes, warm glass, darker skirts; all metals reflect one capture taken on the platform beside the
  docked train.
- **Body** (82e7f9f, 99cf5f8): one continuous skin swept from the shared cross-section (vertical flank to the Deck-1
  waist, tumblehome, shoulder, 9 m crown), towers stepping with the skyline, flush champagne joint plates with 2 mm
  reveals, recessed skirts, the glass Bow with its amphitheatre and the softer Stern with its terrace; three LODs.
- **Windows** (2affe53): every pane is interior-mapped (a lit room with parallax, per-room yaw, lamp level, curtains).
- **Doors** (956e557): flush bi-parting plug-slide leaves on both sides at every door (guest 1.4 m, Atrium 3.6 m).
  Closed, each leaf is a piece of the skin (same curvature and brushing) inside a 6 mm reveal with a black seal; opening
  pulls in 30 mm along the skin normal, then slides along the skin into pockets (1.6 s). The Atrium portal is two
  storeys of bronze-framed glass with a transom on the waist line whose brass inlay carries the pinstripe across.
  Behind every doorway: jambs, a champagne sill and a lit room. The leaves open 0.3 s after the platform doors stand
  fully open and are shut 0.5 s before the platform doors start closing; never off the dwell; they stay open while the
  player is in the doorway or the train is held (hold remainder 11.3 s). 5 draw calls for every leaf of the train.
- **Boarding runner** (carried from Phase 1): 2.4 m wide, from the walkway edge (2.5 m clear walkway kept) across to the
  platform edge at the portal sill, framed by the stanchion rows (±1.55 m).
- **Docked shadow** (Task 5): `requestStaticShadowRefresh()` in lighting.ts. The Flagship's opaque body casts into the
  static sun map only while docked; the map is refreshed once when it comes to rest and once when it starts to leave.
  With the low western sun the docked train shades FE along its length; after departure the platform is lit again with
  no ghost.
- **Nameplate** (Task 5): a small engraved brass plate (emblem only: ring, meridian line, four-point star, border line)
  beside each Atrium portal on the Bow side, at eye height above the platform barrier. One draw call.

## Tests (run 2026-11-26 on the final commit)
build OK · flagship-test PASS · graph-test PASS · nav-test 24/24 · traffic-sim PASS · train-test PASS · safety-test
PASS · walk-test PASS · route-test PASS.
Safety-test door sequence: train doors first open +0.30 s after the platform doors stand open; last open 0.60 s before
the platform doors start closing; never open off the dwell; never open unless the platform doors are fully open.

## Performance (headed, real GPU Apple M2 / ANGLE Metal, 1440x900@1, auto quality, 20 s after 10 s warm-up)
No Chrome processes were running before the run (checked with `ps`; no stray Playwright browsers to kill).

| preset | avg fps | p95 ms | calls | tris | quality rung / pixel ratio |
|---|---|---|---|---|---|
| arches | 56.2 | 32.0 | 289 | 2.79 M | 2 / 1.20 |
| platform | 55.8 | 32.4 | 253 | 2.66 M | 2 / 1.20 |
| shed | 58.4 | 18.1 | 244 | 1.76 M | 2 / 1.20 |
| haze | 59.9 | 16.8 | 183 | 1.02 M | 0 / 1.50 |
| bridge | 59.1 | 18.6 | 212 | 1.21 M | 2 / 1.20 |
| flagshipbow | 59.1 | 18.6 | 256 | 2.20 M | 2 / 1.20 |
| flagshipside | 56.9 | 31.7 | 226 | 1.27 M | 1 / 1.35 |
| flagshipportal (15 s) | 59.7 | 18.2 | 204 | 1.20 M | 1 / 1.35 |
| flagshipdoor (15 s) | 58.0 | 18.2 | 218 | 1.23 M | 2 / 1.20 |
| boarding (15 s) | 59.6 | 18.0 | 182 | 1.09 M | 1 / 1.35 |
| balcony (15 s) | 57.4 | 18.6 | 320 | 3.17 M | 3 / 1.10 |

Every preset is above the 45 fps floor. Against Phase 1: arches 55.7 → 56.2, platform 54.1 → 55.8, bridge 56.1 → 59.1,
boarding 58.1 → 59.6, balcony 55.8 → 57.4 (draw calls up 15–50 with the detailed train). The auto-quality governor
holds these by stepping the pixel ratio down to 1.10–1.35 in most views (Phase 1 did not record the rung, so that part
is not comparable). arches, platform and flagshipside show a p95 near 32 ms (occasional doubled frames) at a 56–57 fps
average. Fixed high quality (shot harness, pixel ratio 1.5): flagshipside 45–48, flagshipdoor 44–47, flagshipportal
50–54.

## Shots
- `shots/p2-t4b-closed/` flagshipportal, flagshipdoor, boarding — doors closed: guest leaves vanish into the skin; the
  portal reads as two-storey bronze-framed glass.
- `shots/p2-t4/` flagshipportal, flagshipdoor, flagshipside — doors held open (`?flagshipDoors=open`).
- `shots/p2-t4-mid0.15/`, `shots/p2-t4-mid0.5/` — pulled in; mid-slide.
- `shots/p2-t5-docked/` flagshipside, flagshipportal, flagshipnameplate and `shots/p2-t5-departed/` flagshipside,
  flagshipportal (`?flagshipDwell=1&timescale=5`, 12 s) — the docked shadow on FE, then gone after departure, no ghost.
- Earlier tasks: `shots/p2-t1/`, `p2-t2/`, `p2-t3/`, `p2-fix/`.

## Known issues / carried forward
- Open portal: a faint dashed pattern along the head soffit seen from ~9 m below (open state only).
- The doorway rooms are the generic room proxy; Phase 3 brings the real Atrium and vestibules.
- With the train docked, FE is in its shadow for its full length at golden hour. That is correct for the sun, but it
  changes the platform's mood. Director to judge.
- Fixed-high-quality views beside the train sit near the floor (44–48 fps at pixel ratio 1.5); the auto governor
  keeps it above 45 by lowering the pixel ratio.
