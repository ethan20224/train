# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Portfolio & studio showcase visitors:** People arriving via a shared link on desktop who form their impression of craft, art direction, and engineering quality within the first 30 seconds.
- **Atmospheric 3D world explorers:** Friends, collaborators, and creative-community visitors who enjoy wandering richly detailed architectural spaces and discovering hidden places organically at their own pace.

## Product Purpose

Grand Meridian is an interactive first-person 3D architectural and spatial-audio world in the browser. Visitors begin on the balcony of a sunlit 1910 Beaux-Arts railway terminal (offered in two architectural editions: *Restored Grandeur* and *1910 Original*) and are free to wander at will — from the Grand Hall, train shed, First-Class Lounge, and walkable multi-deck Flagship train, down through the Oculus into the subterranean *Meridian Deep* transit cavern, buried sky, forest boardwalk, thermal baths, and hidden 1941 Ghost Station. Success means the very first seconds (loading, title reveal, entering the hall, and pausing) feel like stepping into a finished, museum-grade studio release rather than a prototype.

## Positioning

A real-time, walk-anywhere multi-world architectural and procedural 3D spatial-audio experience running natively in the browser — built around unguided discovery, real architectural scale, and physical acoustic depth rather than gamified checklists, tours, or generic web templates.

## Operating Context

- Desktop-first browser experience using keyboard and mouse (first-person walking with `W A S D` / arrows, `Shift` to run, mouse to look, `E` to interact with in-world objects, `N` to cycle the buried sky once inside Meridian Deep, `Esc` to pause).
- Heavy real-time 3D scene startup involving texture and model loading, multi-module world construction, graphics shader compilation, multiple environment/lighting captures across both surface and subterranean zones, and shadow/post-processing warmup.
- Existing automated Playwright verification scripts exercise `#intro`, edition switching (`?hall=classic` / `?hall=grand`), keyboard entry, `?autostart=1`, `?cam=<preset>`, and `?q=low|med|high`.

## Capabilities and Constraints

- **Two Grand Hall editions:** *Restored Grandeur* (default, `?hall=grand`) and *1910 Original* (`?hall=classic`). Only one hall is built per page load; switching editions reloads the page while preserving other URL parameters.
- **Adaptive visual quality:** Supports `auto`, `high`, `med`, and `low` quality tiers under the hood (`QualityController`), currently exposed only via URL parameters.
- **Procedural 3D spatial audio:** Synthesizes hall reverb, footsteps by floor material, ticking four-faced kiosk clock, trains, concierge bell, ticket sounds, and subterranean acoustics; browser audio policy requires a user gesture (entering the terminal) to begin playback.
- **GPU overlay constraint:** Avoid `backdrop-filter` blur over the live WebGL canvas, which previously caused half-painted overlay artifacts on GPU-heavy frames.
- **Strict in-world purity constraint:** Exploration inside the world must remain completely untouched — no demo tour, no fast-travel, no places list, no added movement hints, no added center reticle/aiming cue, and no added zone subtitles. Overhaul scope is strictly the loading screen, title screen, entry transition, Pause menu, and outer document polish (favicon/meta/responsive/error states).

## Brand Commitments

- Name: **Grand Meridian** (also referred to on tickets and headers as *Grand Meridian Terminal* / *Grand Meridian Limited*).
- Edition names: **Restored Grandeur** and **1910 Original**.
- Binding direction confirmed by the creator:
  - Live sunlit Grand Hall revealed behind the title screen as soon as loading finishes, with a gentle breathing camera drift before entering.
  - One primary **Enter Terminal** action with a subtle architectural edition toggle (*Restored Grandeur* vs. *1910 Original*) beside it.
  - Pure organic discovery (no demo tour or spoiler navigation).
  - Architectural Monograph restraint: warm off-black, brushed champagne brass, crisp editorial typography, whisper-quiet presence.

## Evidence on Hand

- Live local build served at `http://localhost:5180/` (`npm run dev` / `vite`).
- Real rendered world screenshots in `docs/meridian-deep-handoff/refs/good-08-hall-upstairs-reference.jpg`, `docs/meridian-deep-handoff/evidence/phase-4/balcony.jpg`, `shots/threshold-v2/lit/tickethall.png`, and `shots/step4/raw/crossing.png`.
- Existing UI implementation in `index.html`, `src/ui/intro.ts`, `src/ui/ticketUi.ts`, and `src/ui/skyHint.ts`.
- Startup phase timings not yet measured empirically; must be profiled before tuning progress weights or claiming speedup.

## Product Principles

1. **Let the architecture lead:** Every interface element exists to serve the threshold into the world and vanish once inside.
2. **Honesty over fake speed:** Loading feedback reflects real startup milestones transparently with smooth motion so the wait never feels frozen.
3. **Preserve mystery and silence:** Never spoil hidden worlds, never add tours or checklists, and never clutter first-person exploration.
4. **Tactile restraint:** Every button, toggle, transition, and utility control feels physically milled, responsive, and quietly intentional.
5. **Respect hardware limits:** Smooth performance across laptops and high-end desktops, with zero canvas-glitches and accessible reduced-motion support.

## Accessibility & Inclusion

- Respect `prefers-reduced-motion` (calm camera drift and replace motion with gentle opacity transitions).
- Full keyboard accessibility (`Enter`/`Space` entry, visible focus states, logical tab order).
- Clean responsive collapse on narrow viewports (`430x800` tested) and a clear desktop-experience note on touch-only devices.
