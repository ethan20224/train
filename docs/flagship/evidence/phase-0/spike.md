# Phase 0 spike evaluation — hybrid baked-light pipeline

Date: 2026-11-25 · Branch `flagship` · Decision by the director (user asked for phases 0–5 without stopping; evidence kept here for the user's review).

## Verdict: GO

The hybrid pipeline works end to end. The lab room is code-built, exported by Playwright, baked headless in Blender (Cycles, Metal GPU), encoded to KTX2 and loaded in three.js with materials that ignore every scene light. It reads as a warm, softly lit interior: lamp pools, cove glow, bounce in the corners, and a scripted sofa and maple sitting naturally in the light. It runs inside the frame-rate floor.

## Evidence

| Item | Result |
|---|---|
| Frame rate (headed, 1440x900@1, auto quality) | labroom 59.3 fps (p95 17.8 ms), labgallery 55.3 fps (p95 32.4 ms), labwindow 60.0 fps |
| Draw calls / triangles | 150–294 calls, 1.2–3.0 M tris, of which the station is 85–93 %; the lab itself is ~200 k tris / ~30 calls |
| Bake | 256 spp atlas, 512 spp vertex, 2048² atlas, 603 s, peak RSS 2.1 GB, Metal GPU (needs `CYCLES_METAL_DISABLE_BINARY_ARCHIVES=1` on Blender 5.2.1) |
| Lightmap | UASTC HDR 4x4 KTX2, 3.1 MB download, 4 MB GPU (ASTC HDR native on M2), ~1.5 cm texels, 55 % atlas coverage, no overlaps, ≥ 8 px island margins, V orientation verified |
| Assets | sofa 33.9 k tris (3.9 MB baked), maple 120.9 k tris (18.1 MB baked; inflated by corner-domain colours, see below) |
| Round trip | names, triangle counts, bounds and extras identical (comparator is a hard gate) |
| Shots | `shots/phase0-raw2/` (live light) vs `shots/phase0-baked/` (HDR) vs `shots/phase0-ldr/` |

Quality vs §9.5: soft light pooling under lamps — yes; warm bounce — yes; soft corners — yes; no seams or leaks — none seen at 1440x900; sofa and maple read real at room distance — yes. Remaining shortfalls: sun patches are faint (the sun is ~6 % of baked light), plaster and travertine sit a little warmer and more saturated than target, and two albedo trims (walnut, bark) live in the lab loader instead of the material library.

## Projection for the full train (428 m)

- **Download.** The lab slice is 14 m of two-deck interior with one 3.1 MB atlas. The full train is ~31 slice-lengths; three-deck towers add ~20 %. At 1.5 cm everywhere that is ~115 MB of lightmaps, too close to the ~150 MB target once models are added. **Production density:** 1.5 cm on detailed/near surfaces, 2.5 cm on large plain ones (ceilings, upper walls, floors under furniture) → ~70–80 MB. Ship HDR only (drop the LDR variant). Models: repeated suites share geometry; the maple must be re-exported with point-domain irradiance, welded and quantised (18 MB → ~4 MB). Projected total ~110–125 MB. Under target.
- **Bake time.** ~10 min per 14 m at full quality → ~20 min per 28 m section → ~5–6 h for all 15 sections, run overnight per district; a district re-bake is ~20–40 min.
- **GPU memory.** 4 MB per 2048² HDR atlas; streaming the current section plus neighbours (~3–6 atlases) costs ~12–24 MB.

## Production decisions carried into Phases 3–5

1. HDR UASTC lightmaps only; per-district atlases; two texel densities via per-mesh scale.
2. Trim, hardware, glass and all soft/organic assets bake to vertex irradiance (point domain, welded).
3. Bake light constants live in the bake script (sun 4500 K, physical sky, lamps 2700 K, cove 3000 K); runtime white balance stays near identity ([0.8, 1.08, 1.18]) with exposure as the one knob.
4. Move the walnut/bark albedo corrections into the material library.
5. Boost the sun's share in towers with glass roofs (Grove, Atrium) so golden patches read.
6. The Grove's maple must be narrower and more tiered (crown ≤ 4.6 m in a 5.6 m-wide interior).

## Deferred

- Pre-existing station views below 45 fps (see `baseline.md`) — fixed after Phase 5 (ruling in the ledger).
- The whole-branch code review runs once at the end of Phase 5, covering phases 0–5.
