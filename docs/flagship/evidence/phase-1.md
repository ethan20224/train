# Phase 1 evidence — station rework

Date: 2026-11-25 · Branch `flagship` · Director gate: PASS.

## What changed
- The old streamliner is deleted. The Flagship (428.4 m) runs alone on centre track F (3.0 m gauge, x = 0) as an architectural massing model: docked at load, timetable dwell 420–540 s, away 120–180 s, approach 60–90 s, arrives Bow-first, departs Stern-first.
- Island B and tracks T3/T4 are replaced by Flagship platforms FW/FE (x ±3.1…±10.0, z 108–545) with lamps, benches, signs, end railings, and a boarding point at the Atrium doors (oxblood runner, brass stanchions, walnut concierge lectern).
- The throat is split into independent west (T1/T2) and east (T5/T6) halves around a straight, intersect-free F line to z 2000. Goods line G was re-routed east.
- Platform doors on F use the Flagship door table (1.6 / 4.0 / 1.6 m), open only with a Flagship ticket while docked, and never close on the player (reason-keyed holds).
- The footbridge was raised (deck y 11.3) and moved over the Grove (z 268): four flights per stair with landings, iron lattice, clear of the train roof.
- Tickets: the Concierge bell issues a Flagship suite ticket and summons/extends the train. Booking windows show NO DEPARTURES. The board shows the Flagship row. Gates are open until sister trains exist.
- Signs read PLATFORMS 1 · 2 / FLAGSHIP / PLATFORMS 3 · 4.

## Tests (run 2026-11-25 on the final commit)
build OK · flagship-test OK · graph-test PASS · nav-test 24/24 · traffic-sim PASS · train-test PASS · safety-test PASS · walk-test PASS · route-test PASS. `metro-test`: `nav-metro-test` fails identically back to commit db036a6 (pre-existing, not Flagship).

## Performance (headed, 1440x900@1, auto quality)
| preset | fps | calls | tris |
|---|---|---|---|
| balcony | 55.8 | 274 | 3.18 M |
| arches | 55.7 | 237 | 2.77 M |
| platform | 54.1 | 237 | 2.64 M |
| bridge | 56.1 | 159 | 1.19 M |
| boarding | 58.1 | 151 | 1.07 M |

All views are above the 45 fps floor, and better than the Phase 0 partial baseline (for example, balcony 45.6 before).

## Shots
`shots/p1-t3/` (massing in the central arch), `shots/p1-t4/` (platforms, boarding point), `shots/p1-t5/` (footbridge), `shots/p1-t6/` (booking, concierge).

## Carried forward
Presets `flagshipbow`, `flagshipside` and `flagshipbridge` will be added in Phase 2 Task 1. The carpet runner will be extended once the Atrium portal exists. The sister-train gantry clearance will be fixed in Phase 8.
