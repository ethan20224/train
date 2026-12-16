# Threshold v2: director notes (handoff for a fresh session)

Read with: spec `docs/superpowers/specs/2026-12-16-meridian-deep-v2-design.md`, plan `docs/superpowers/plans/2026-12-16-threshold-v2.md`,
ledger `.superpowers/sdd/2026-12-16-threshold-v2/progress.md` (git-ignored; recover from `git log` if missing). Execution: superpowers
subagent-driven-development; Opus directs and reviews, Sonnet builds, Haiku does chores.

## Who Ethan is and what he wants

- Non-technical, strong taste. Wants it to genuinely impress; "no compromise on quality", and also cost-aware.
- Hates: anything primitive or placeholder, "low quality three.js", boring empty space, round 1's result (code bevels on boxes).
- Asked to stop once mid-task ("just stop for a moment"). When he says stop, stop all agents immediately and wait.
- Communicate in plain language, with pictures when possible (open them with `open <png>` so he sees them in Preview).

## Taste calibration (the reasons behind the rulings so far)

- Floor: warm cream limestone (Poly Haven marble_01, `metroStonePale`, ~1.2 m slabs, polished ~0.15). Rejected: speckled granite and
  terrazzo (read as the asphalt we are removing), slate cobbles, darkMarble crazy-paving with copper joints (wrong era, busy).
- Dark paths: the same limestone desaturated and tinted to warm charcoal (~#2a2826), polished ~0.22. Elegant, quiet; no orange or copper.
- Light colour: warm white (~3000 to 3500 K) everywhere in 2035 spaces. No cool blue LEDs. Glow only on real light sources.
- Metal: real brushed stainless, brushing visible; never smooth plastic-looking satin.
- Gates (first draft reviewed): rounded half-round ends, floating dark plinth and black-glass deck are right. Fixes sent:
  - leaves block the lane (hinge on the lane face, extend across the lane, origin on the hinge, +Z when closed; runtime rotates 90° to open);
  - visible horizontal brushing;
  - a 3 mm shadow-line reveal at 0.62 m;
  - warm LED and ring;
  - a legible Ø110 mm validator ring with a contactless glyph.
- Cathedral of light: warm white (not stark white); only at the Threshold and the bridge underside. The garden keeps its green, shaded mood.

## Review checklist for every model (the director gate)

1. Silhouette reads as a real, expensive product or architecture at 10 m, and the detail rewards a look at 1 m.
2. No flat slab faces, no hard CG edges (2 to 3 mm bevels), no tube or pipe reading.
3. Materials respond like the real thing under a bright environment (brushing, glass edges, stone sheen).
4. Colour temperature is warm; nothing glows that isn't a light.
5. Proportion matches the layout numbers exactly (footprints drive navigation).
6. Triangle limits are met (cabinet 6k, leaf 0.5k, totem 3k, newel 8k, rib 3k, bench 6k).

## Cost rules: MANDATORY (Ethan's explicit instruction; quality must not drop)

1. **No double review.** For model tasks (gate, newel, ribs, panels, benches), the controller's image review IS the gate. Do not also
   dispatch a code reviewer per model task. One combined code review of all the Blender scripts after Task 6. Code tasks 8 to 11 get
   one review each, never two.
2. **One contact sheet per render round.** Every implementer delivers a single labelled `_sheet.png` with all views. Drafts render at
   ~1000 px per tile, 64 samples + OIDN. Full resolution and samples only for the final approved pass. The controller reads only the
   sheet, never individual PNGs.
3. **One builder per same-pattern batch.** The newel, ribs, panels, skirting and benches (Tasks 5 and 6) go to ONE implementer in one
   dispatch. Resume the same agent for revisions (SendMessage) instead of spawning a new one.
4. **Cheapest model for chores.** Copying files, registering materials, renaming, small one-file fixes and ledger-style edits use haiku.
   Modelling and real code use sonnet. Opus only directs and reviews.
5. Dispatch prompts point at brief files and never paste history. Reports stay short (the details live in the report files).

## Process rulings in force

- Tasks 4 to 6: the gate is the controller's image review; one combined code review after Task 6. Tasks 5 and 6 go to one implementer.
- Renders: one labelled contact sheet per round, draft at ~1000 px per tile with 64 samples + OIDN, final at full quality.
- The Task 7 rib variant (A vertical or B leaning): the controller picks if Ethan doesn't (the /goal said don't stop), and shows him.
- The arc lanes' inner clear width is 0.835 m (inherent to radial cabinets); mention it to Ethan at the end.
- The GPU compile check of the `antiTile`/`darkenStone` shaders happens at Task 9 (shot plus console errors).
