# Phase 0 baseline performance (flagship branch)

**PARTIAL — stopped early at the user's request; 1470x956@2 incomplete.**

## Run details

- Date: 2026-11-24
- Branch: `flagship` (from `meridian-deep` @ 26e0c7e); working tree also had the user's uncommitted `src/world/metro/halcyonAds.ts` changes.
- Machine: M2 Air 8 GB, headed real-GPU run
- Chrome: Google Chrome 158.0.8127.37
- Command (run in chunks of 3-5 presets, one size per invocation, sequentially): `node scripts/perf-presets.mjs <presets> --sizes=<size>` (defaults: warm 10 s, measure 20 s, auto quality)
- Sizes: 1440x900@1 (complete: 28/28 presets); 1470x956@2 (incomplete: 5/28 presets: balcony, concourse, kiosk, window, arches)
- Machine was NOT guaranteed quiet: the user's own machine, other apps may have been open. Treat borderline results (within a few fps of a floor) as noisy.
- Floors: hall/shed presets 45 fps; metro presets 50 fps.
- Stop note: the run was killed during the second chunk of 1470x956@2 (platform, shed, haze, lounge, booking). No lines from that chunk exist; the `page.waitForTimeout ... browser has been closed` stderr came from the kill itself, not from a preset failure. All captured lines have `err 0`.

## Results

| Size | Preset | Kind | Avg fps | Floor | p95 ms | Max ms | Calls | Tris (M) | Trains | Rung | PR | Err | Below floor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1440x900@1 | balcony | hall/shed | 45.6 | 45 | 33.8 | 232.5 | 298 | 3.23 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | concourse | hall/shed | 54.5 | 45 | 33.3 | 100.0 | 279 | 2.90 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | kiosk | hall/shed | 29.7 | 45 | 50.1 | 250.6 | 266 | 2.84 | 2 | 7 | 0.85 | 0 | **YES** |
| 1440x900@1 | window | hall/shed | 53.9 | 45 | 33.3 | 50.7 | 227 | 2.71 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | arches | hall/shed | 54.0 | 45 | 33.3 | 100.8 | 261 | 2.83 | 2 | 6 | 0.90 | 0 | no |
| 1440x900@1 | platform | hall/shed | 54.9 | 45 | 33.3 | 67.6 | 237 | 2.62 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | shed | hall/shed | 51.8 | 45 | 33.4 | 100.0 | 208 | 1.77 | 2 | 6 | 0.90 | 0 | no |
| 1440x900@1 | haze | hall/shed | 57.8 | 45 | 17.6 | 166.4 | 153 | 1.08 | 2 | 4 | 1.00 | 0 | no |
| 1440x900@1 | lounge | hall/shed | 56.8 | 45 | 17.7 | 199.7 | 113 | 1.34 | 2 | 3 | 1.10 | 0 | no |
| 1440x900@1 | booking | hall/shed | 57.9 | 45 | 17.7 | 67.6 | 115 | 1.36 | 2 | 3 | 1.10 | 0 | no |
| 1440x900@1 | concierge | hall/shed | 56.7 | 45 | 32.4 | 82.4 | 117 | 1.39 | 2 | 3 | 1.10 | 0 | no |
| 1440x900@1 | gates | hall/shed | 58.5 | 45 | 17.3 | 83.3 | 238 | 2.63 | 2 | 2 | 1.20 | 0 | no |
| 1440x900@1 | bridge | hall/shed | 59.0 | 45 | 17.3 | 83.4 | 182 | 1.24 | 2 | 2 | 1.20 | 0 | no |
| 1440x900@1 | bridgedeck | hall/shed | 55.4 | 45 | 33.3 | 34.3 | 260 | 2.75 | 2 | 3 | 1.10 | 0 | no |
| 1440x900@1 | platformend | hall/shed | 60.0 | 45 | 17.1 | 33.3 | 151 | 1.04 | 2 | 0 | 1.50 | 0 | no |
| 1440x900@1 | shops | hall/shed | 58.6 | 45 | 17.5 | 67.1 | 264 | 2.84 | 2 | 3 | 1.10 | 0 | no |
| 1440x900@1 | throat | hall/shed | 59.1 | 45 | 17.4 | 33.8 | 128 | 0.93 | 2 | 0 | 1.50 | 0 | no |
| 1440x900@1 | oculus | metro | 50.8 | 50 | 33.4 | 83.3 | 266 | 2.84 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | rim | metro | 43.1 | 50 | 33.8 | 132.5 | 263 | 2.83 | 2 | 7 | 0.85 | 0 | **YES** |
| 1440x900@1 | void | metro | 51.9 | 50 | 33.4 | 100.4 | 170 | 2.13 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | strata | metro | 49.1 | 50 | 33.6 | 67.3 | 185 | 2.46 | 2 | 7 | 0.85 | 0 | **YES** |
| 1440x900@1 | threshold | metro | 55.2 | 50 | 33.3 | 65.8 | 199 | 1.98 | 2 | 3 | 1.10 | 0 | no |
| 1440x900@1 | crossing | metro | 51.4 | 50 | 33.4 | 100.2 | 214 | 2.27 | 2 | 7 | 0.85 | 0 | no |
| 1440x900@1 | meridian | metro | 32.1 | 50 | 50.0 | 117.1 | 211 | 2.19 | 2 | 7 | 0.85 | 0 | **YES** |
| 1440x900@1 | deep | metro | 44.0 | 50 | 33.7 | 34.3 | 191 | 1.74 | 2 | 7 | 0.85 | 0 | **YES** |
| 1440x900@1 | train | metro | 56.2 | 50 | 33.3 | 50.0 | 218 | 2.00 | 4 | 6 | 0.90 | 0 | no |
| 1440x900@1 | canopy | metro | 55.0 | 50 | 33.3 | 67.4 | 215 | 2.08 | 2 | 4 | 1.00 | 0 | no |
| 1440x900@1 | boardwalk | metro | 58.0 | 50 | 17.6 | 50.6 | 142 | 1.33 | 2 | 4 | 1.00 | 0 | no |
| 1470x956@2 | balcony | hall/shed | 41.7 | 45 | 33.9 | 100.1 | 298 | 3.23 | 2 | 7 | 0.85 | 0 | **YES** |
| 1470x956@2 | concourse | hall/shed | 52.4 | 45 | 33.4 | 99.6 | 279 | 2.90 | 2 | 7 | 0.85 | 0 | no |
| 1470x956@2 | kiosk | hall/shed | 33.3 | 45 | 34.1 | 66.6 | 266 | 2.84 | 2 | 7 | 0.85 | 0 | **YES** |
| 1470x956@2 | window | hall/shed | 41.1 | 45 | 34.1 | 116.8 | 215 | 2.67 | 2 | 7 | 0.85 | 0 | **YES** |
| 1470x956@2 | arches | hall/shed | 37.3 | 45 | 34.2 | 116.6 | 261 | 2.83 | 2 | 7 | 0.85 | 0 | **YES** |

## Raw lines

```
1440x900@1 balcony    avg 45.6 fps  p95 33.8 ms  max 232.5 ms  calls 298  tris 3.23M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 concourse  avg 54.5 fps  p95 33.3 ms  max 100.0 ms  calls 279  tris 2.90M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 kiosk      avg 29.7 fps  p95 50.1 ms  max 250.6 ms  calls 266  tris 2.84M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 window     avg 53.9 fps  p95 33.3 ms  max 50.7 ms  calls 227  tris 2.71M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 arches     avg 54.0 fps  p95 33.3 ms  max 100.8 ms  calls 261  tris 2.83M  trains 2  rung 6 pr 0.90  err 0
1440x900@1 platform   avg 54.9 fps  p95 33.3 ms  max 67.6 ms  calls 237  tris 2.62M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 shed       avg 51.8 fps  p95 33.4 ms  max 100.0 ms  calls 208  tris 1.77M  trains 2  rung 6 pr 0.90  err 0
1440x900@1 haze       avg 57.8 fps  p95 17.6 ms  max 166.4 ms  calls 153  tris 1.08M  trains 2  rung 4 pr 1.00  err 0
1440x900@1 lounge     avg 56.8 fps  p95 17.7 ms  max 199.7 ms  calls 113  tris 1.34M  trains 2  rung 3 pr 1.10  err 0
1440x900@1 booking    avg 57.9 fps  p95 17.7 ms  max 67.6 ms  calls 115  tris 1.36M  trains 2  rung 3 pr 1.10  err 0
1440x900@1 concierge  avg 56.7 fps  p95 32.4 ms  max 82.4 ms  calls 117  tris 1.39M  trains 2  rung 3 pr 1.10  err 0
1440x900@1 gates      avg 58.5 fps  p95 17.3 ms  max 83.3 ms  calls 238  tris 2.63M  trains 2  rung 2 pr 1.20  err 0
1440x900@1 bridge     avg 59.0 fps  p95 17.3 ms  max 83.4 ms  calls 182  tris 1.24M  trains 2  rung 2 pr 1.20  err 0
1440x900@1 bridgedeck avg 55.4 fps  p95 33.3 ms  max 34.3 ms  calls 260  tris 2.75M  trains 2  rung 3 pr 1.10  err 0
1440x900@1 platformend avg 60.0 fps  p95 17.1 ms  max 33.3 ms  calls 151  tris 1.04M  trains 2  rung 0 pr 1.50  err 0
1440x900@1 shops      avg 58.6 fps  p95 17.5 ms  max 67.1 ms  calls 264  tris 2.84M  trains 2  rung 3 pr 1.10  err 0
1440x900@1 throat     avg 59.1 fps  p95 17.4 ms  max 33.8 ms  calls 128  tris 0.93M  trains 2  rung 0 pr 1.50  err 0
1440x900@1 oculus     avg 50.8 fps  p95 33.4 ms  max 83.3 ms  calls 266  tris 2.84M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 rim        avg 43.1 fps  p95 33.8 ms  max 132.5 ms  calls 263  tris 2.83M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 void       avg 51.9 fps  p95 33.4 ms  max 100.4 ms  calls 170  tris 2.13M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 strata     avg 49.1 fps  p95 33.6 ms  max 67.3 ms  calls 185  tris 2.46M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 threshold  avg 55.2 fps  p95 33.3 ms  max 65.8 ms  calls 199  tris 1.98M  trains 2  rung 3 pr 1.10  err 0
1440x900@1 crossing   avg 51.4 fps  p95 33.4 ms  max 100.2 ms  calls 214  tris 2.27M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 meridian   avg 32.1 fps  p95 50.0 ms  max 117.1 ms  calls 211  tris 2.19M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 deep       avg 44.0 fps  p95 33.7 ms  max 34.3 ms  calls 191  tris 1.74M  trains 2  rung 7 pr 0.85  err 0
1440x900@1 train      avg 56.2 fps  p95 33.3 ms  max 50.0 ms  calls 218  tris 2.00M  trains 4  rung 6 pr 0.90  err 0
1440x900@1 canopy     avg 55.0 fps  p95 33.3 ms  max 67.4 ms  calls 215  tris 2.08M  trains 2  rung 4 pr 1.00  err 0
1440x900@1 boardwalk  avg 58.0 fps  p95 17.6 ms  max 50.6 ms  calls 142  tris 1.33M  trains 2  rung 4 pr 1.00  err 0
1470x956@2 balcony    avg 41.7 fps  p95 33.9 ms  max 100.1 ms  calls 298  tris 3.23M  trains 2  rung 7 pr 0.85  err 0
1470x956@2 concourse  avg 52.4 fps  p95 33.4 ms  max 99.6 ms  calls 279  tris 2.90M  trains 2  rung 7 pr 0.85  err 0
1470x956@2 kiosk      avg 33.3 fps  p95 34.1 ms  max 66.6 ms  calls 266  tris 2.84M  trains 2  rung 7 pr 0.85  err 0
1470x956@2 window     avg 41.1 fps  p95 34.1 ms  max 116.8 ms  calls 215  tris 2.67M  trains 2  rung 7 pr 0.85  err 0
1470x956@2 arches     avg 37.3 fps  p95 34.2 ms  max 116.6 ms  calls 261  tris 2.83M  trains 2  rung 7 pr 0.85  err 0
```

## Below floor

### 1440x900@1 (complete)

- kiosk (hall/shed) @ 1440x900@1: 29.7 fps < 45
- rim (metro) @ 1440x900@1: 43.1 fps < 50
- strata (metro) @ 1440x900@1: 49.1 fps < 50
- meridian (metro) @ 1440x900@1: 32.1 fps < 50
- deep (metro) @ 1440x900@1: 44.0 fps < 50

### 1470x956@2 (partial, 5 of 28 presets)

- balcony (hall/shed) @ 1470x956@2: 41.7 fps < 45
- kiosk (hall/shed) @ 1470x956@2: 33.3 fps < 45
- window (hall/shed) @ 1470x956@2: 41.1 fps < 45
- arches (hall/shed) @ 1470x956@2: 37.3 fps < 45

Unique presets below floor in captured data: 8 (kiosk, rim, strata, meridian, deep, balcony, window, arches).

## Decision

Below-floor list is NON-EMPTY: **a Phase 0b optimisation plan is required before Phase 1.**

Caveats: 1470x956@2 data covers only 5 of 28 presets, so the retina-size picture is incomplete; the Phase 0b plan should treat the missing 23 presets at that size as unmeasured, and re-run them on a quiet machine on power if exact numbers are needed.
