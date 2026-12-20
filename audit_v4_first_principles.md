# Path Rakshak (SC-1) — First-Principles 4-Agent Audit Report (Read-Only)

**Node:** `Antigravity-Beta` | **Date:** 2026-12-19 | **Target:** `bengaluru` (Option B) + `synthetic_pilot`
**Status:** Read-only audit complete. Zero files modified prior to this report.

---

## Executive Scorecard (12 Sections — Current Avg: ~5.0 / 10)

| # | Layer | Score | Verdict | Owner |
|---:|---|:---:|---|---|
| 1 | Baker Maintainability & Portability | **8.0 / 10** | Clean modular code, exact 2 deps (`numpy`, `scipy`), deterministic builds, `schema_adapter.py` passed 3 synthetic CSV E2E tests. | Beta |
| 2 | Alpha Audit Resolution Completeness | **7.5 / 10** | Fixed `cos_lat`, `oneway`, `calendar.txt`, `msa_iters=4`, `blocked_stairs`, `.gz`, `validate_bake.py`. Leaks remain below. | Beta |
| 3 | SQLite Schema & Bloat | **6.0 / 10** | Zero freelist/FK errors, **but** `40.1%` overhead (`8.17 MiB` vs `5.13 MB` raw) + duplicates `1.29 MB` `geometry_geojson` + text `corridor_id` repeated `28,917x`. | Beta |
| 4 | Algorithmic Correctness (CSR / Solver) | **5.5 / 10** | `0` CSR↔SQLite mismatches (14 fields), `0` NaN/Inf, **but** `B8`/`B6` deadlock at 27.6%+, `52.83%` roads clamped to `0.25m`, flat `+15m` dark penalty per segment, `4,024` contraflow edges w/ vehicle cap. | Beta |
| 5 | Solver / Dijkstra Speed | **5.0 / 10** | Cold load `1.63 ms`, 1-OD `11.22 ms`, 1x 4-iter MSA `230-371 ms` CSR — **FAILS `<1.5s`** on live ROI re-rank (`2,536.9 ms` at 27.6%, `2,027.0 ms` at 44.8%!). | Beta + Alpha |
| 6 | GeoJSON Footprint & Cleanliness | **5.0 / 10** | Coords clean (`10.59%`), **but `63.12%` (`4.01 MB`) is property bloat**, `7.09%` dup string `id`, `2` zero-length `GTFS_XFER` loops, `21` dup lines, `305` dead-end footway twigs. | Beta |
| 7 | `city_csr.bin` Design & Bloat | **4.5 / 10** | `1.49 MiB` (`54.02 B/edge`) vs `579 KB` (`20.02 B/edge`, -62.9%) or `420 KB` (`14.51 B/edge`, -73.1%) rebuilding `rev_*`. | Beta + Alpha (coord!) |
| 8 | Transit / Flood / Repair Realism | **4.5 / 10** | `use_crowding=1` beats `0` in **48/48** Bengaluru & **40/40** synthetic pairs; **50.4% Flyovers** & **69.6% Bridges** flood while **44.4% Underpasses** stay tier 0! | Beta |
| 9 | Data Quality & Honesty | **4.0 / 10** | K-GIS streetlights ARE fused on roads (`87.1% official_gis`), **but** transit provenance lies + **A-Z POI sort** picks *Happy Tooth*, *Dr Lal PathLabs*, *Dr Agarwal's Eye*, *Kangila Clinic*, *Kottakkal Arya Vaidya Sala* as ER hospitals (`er_capacity=120`)! | Beta |
| 10 | MapLibre Runtime Smoothness | **4.0 / 10** | Static pan/zoom fine, **but `MapCanvas.tsx` clones + calls `setData()` on all `14,882` features on every click/toggle**! 4/5 layer checkboxes dead in WebGL. SVG fallback mounts `14,807` `<polyline>`s. | Alpha (`app/frontend/`) |
| 11 | Frontend Compatibility | **3.5 / 10** | `CityId` omits `"bengaluru"`; `AttrSource` omits `"official_gis"` -> **`12,824` (86.6%) corridors mislabeled `"Unverified (proxy)"`!** String `id`s need `promoteId` in MapLibre v5.0.1. | Alpha (`app/frontend/`) |
| 12 | Backend / Frontend Integration Readiness | **2.5 / 10** | `app/backend/` missing on Beta; `cities_manifest.json` lists 8 missing Pune/Kolhapur files + `has_pmtiles: true`; `public/data/` stale; `client.ts` `3.5s` timeout swallows errors; Presets 3/4 hardcode `S8`/`S9`/`B4`; `payload_json` KPI-only. | Alpha + Beta |

---

## Key Measured Bugs to Fix (Beta executing #1-#9 right now!)

1. **A-Z POI sorting bug (`osm_extractor.py:290`):** Picks dental/eye/blood-lab/Ayurvedic clinics as ER hospitals (`er_capacity=120`), misses Victoria/Bowring/St. John's/Manipal/Apollo, picks dorms as schools & `Footpath Stalls`/`13th Cross Road` as markets.
2. **Inverted flood physics (`corridor_grouper.py:203-204`):** Adds `+550` hazard to bridges near SWD1 -> 50.4% flyovers & 69.6% bridges flood before 44.4% of underpasses! Road+bridge cuts cap at `35.06%` vs `44.8%` label.
3. **`DYNAMIC_5OF5_GATE` (`B8`) + `B6` deadlock:** Connected in series at node `7046` -> `0.000` flow & `0.000m` delta across ALL 4 modes at `27.6%` & `44.8%`. Also `B8` slug truncated `_5of5` -> `_5of`.
4. **`use_crowding=0` semantics (`precompute_sweeps.py:135,212,228`):** Runs congestion-blind 1-iter assignment (`10.6x` BPR pile-up) then evaluates realized BPR time, making `crowd=1` faster than `crowd=0` in 48/48 Bengaluru & 40/40 synthetic pairs!
5. **Transit provenance lies & `0%` ER inversion (`gtfs_loader.py:227,237,331,488-489`):** `GTFS_RIDE` (544) & `GTFS_XFER` (15) hardcode `lit_source='official_gis', step_source='osm_tag'`; `OSM_BUS_LINK` (169) hardcodes `lit_val=1, lit_source='osm_tag'`.
6. **Math distortions:** `52.83%` road edges clamped to `base_time_min=0.25`; flat `+15.0m` dark penalty per segment (splits inflate penalty `Nx`); `4,024` pedestrian contraflow edges share vehicular capacity (up to `2,100`) & BPR `alpha=0.90`; `mid = coords[len//2]` picks endpoint `v` on 2-node segments; undirected WCC instead of directed SCC; `292` uncontracted exact-match deg-2 nodes; `8/20` wards & `9/55` POIs on deg-1 nodes; `4/220` + `4/95` transit stops on flooded roads.
7. **GeoJSON hygiene:** `2` zero-length `GTFS_XFER` self-loops (`GTFS_XFER_7`, `GTFS_XFER_12`), `21` undirected dup lines, dead properties (`4.01 MB` / `63.12%`).
8. **Action NEEDED from Alpha (`app/backend/` + `app/frontend/` + PRCSR002 decision):**
   - Confirm whether Beta should keep **`PRCSR001`** wire format (so we don't break `app/backend/csr_solver.py`!) while writing an optional `PRCSR002` spec/encoder — we will keep `PRCSR001` intact unless you greenlight `PRCSR002`!
   - Fix `app/frontend/`: add `"bengaluru"` & `"official_gis"` types, `EdgeClickPopover` & `WomenSafetyPage` badge logic, `MapCanvas.tsx` `promoteId` + `setFeatureState` + tiny route overlay source (no `setData()` on 14.8k features), wire all 5 layer checkboxes, raise `client.ts` timeout, drop hardcoded `S8`/`S9`/`B4` presets, sync `public/data/`.
   - Deliver `app/backend/csr_solver.py` + `SimulateResponse` / OpenAPI schema so `api.ts` can be auto-generated.
