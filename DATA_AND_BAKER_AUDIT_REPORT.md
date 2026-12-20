# Path Rakshak (`SC-1`) — Master Data, Baker & Contract Audit + `/mona-lisa` Execution Chain

> **Audited Artifacts (`2026-12-19`):**  
> `D:\mesh_workspace\incoming\bengaluru\` (Option B v3: `10,925` nodes · `14,920` corridors · `29,840` edges · `9.84 MB` SQLite+CSR · `7.02 MB` GeoJSON), `synthetic_pilot/`, `baker/` (`12` scripts), `beta_option_b_docs/01..04`, `cities_manifest.json`, and repo specs (`DATABASE_BAKER_HANDOFF.md`, `BACKEND_ARCHITECTURE_SKELETON.md`, `FRONTEND_UI_SKELETON_HANDOFF.md`, `pilot_sim.py`).  
> **Verification Method:** Direct Python SQLite/CSR/GeoJSON forensic probe + 4 parallel specialist audit subagents (`Baker Core`, `Pipeline/Parity`, `Cross-Doc Reconciler`, `Deep Research`).

---

## 1. Executive Scorecard — What Is Solid vs. What Is Broken

| Pillar | Status | Exact Verified Proof |
| :--- | :--- | :--- |
| **`PRCSR001` Binary Integrity** | **PASS** | `bengaluru` (`1,609,280 B == 32 + 8*10926 + 51*29840`) & `synthetic_pilot` (`5,286 B`): `0` FK errors, `journal_mode=delete`, `0` NaN/Inf, strictly sorted `(u_idx, v_idx, eid)`, `0` rev mismatches, `0` PII tables. |
| **`osm_bus_fallback` vs `full_gtfs` (@ `44.8%`)** | **PASS** *(bug at `0%`)* | `44.8%` static access: `road_only 35.0%` → `osm_bus_fallback 55.0%` → `full_gtfs 80.0%`. *(Fix `0%` inversion & `cos_lat` bug below.)* |
| **`DYNAMIC_5OF5_GATE` (Bengaluru)** | **CRITICAL FAIL** | Landed on `C_7472_1st_Cross_Road`: dead-end stub (`u=1222` deg 1), `0` traffic hits (`0.00m / 0.0pp` delta across ALL severities), `disruption_tier=2` (collides w/ slider), `repair_candidate=None`. |
| **GTFS/Bus Dry-Road Snapping** | **CRITICAL FAIL** | `gtfs_loader.py:126` multiplies `n.lat` by `cos_lat` (~`36.8 km` shift in Bengaluru, `106.8 km` in Pune) → `dry_tree` NEVER matches! |
| **Degree-2 Contraction (`oneway`)** | **CRITICAL FAIL** | `corridor_grouper.py:253-290` omits `(speed_fwd, speed_rev, is_oneway)` from `_attr_sig` and reverses coords without swapping speeds. |
| **ROI & `precompute_sweeps.py` Parity** | **CRITICAL FAIL** | Runs `base_res` at `msa_iters=4` vs candidates at `msa_iters=2`; omits `DYNAMIC_5OF5_GATE` repairs & `_prescreen_roi_candidates` pruning; `B5..B10` are `0.0pp / 0.00m` padded; `#1 B1_Tertiary_Corridor` is unnamed & unlit. |
| **`base_map.geojson` Size & MapLibre `id`** | **HIGH BLOAT** | `7.36 MB` raw (props = `70.8%`!) **gzips 21× to `349.7 KB`** (`268.5 KB` slimmed), `0/14,995` features have top-level `id`. |
| **Backend ↔ Frontend Contracts** | **CRITICAL DRIFT** | `04` `api.ts` and `BACKEND` `models.py` disagree on field names across ALL `5` endpoints; `official_gis` missing from `AttrSource`; `bengaluru` missing from specs; `client.ts` `3500 ms` timeout aborts large responses; all `107` `preset_sweeps` rows are `kpi_only: true`. |
| **24H Finale Readiness (`schema_adapter.py`)** | **CRITICAL STUB** | `43`-line stub: `--gtfs`, `--wards`, `--pois` parsed & ignored; zero `.osm.pbf`/CSV readers; mutates `config_cities.json`; `requirements_baker.txt` misses `numpy`/`scipy` while listing 5 unused GIS libs. |

---

## 2. Ranked Technical Flaws (Exact File + Line Evidence)

### CRITICAL Bugs (`Must Fix Before Integration`)
1. **`gtfs_loader.py:126` — `dry_tree` `cos_lat` Bug:** `n.lat * cos_lat * 111320.0` vs query `lat * 111320.0` shifts every dry node `36.8 km` south in Bengaluru (`106.8 km` Pune / `78.4 km` Kolhapur). Proof: `1` `gtfs_stop` + `3` `bus_stop` landed on `100%` flooded nodes.
2. **`corridor_grouper.py:372-400` — Dead `DYNAMIC_5OF5_GATE`:** `C_7472_1st_Cross_Road` (`u_idx=1222`, degree `2` directed edges = cul-de-sac, `0` shortest-path hits, `disruption_tier=2`, `repair_candidate=None`) yields **`0.00m / 0.0pp` delta** when toggled `0/5 → 3/5 → 5/5` across `0%..44.8%`.
3. **`corridor_grouper.py:253-292` — Degree-2 Contraction Reverses Oneways:** `_attr_sig` excludes `(speed_fwd, speed_rev, is_oneway)`; reversing chains flips one-way speeds backward; `mid` stays stale; parallel loops can duplicate `adj_seg` entries.
4. **`gtfs_loader.py:208-226` & `bake_graph.py:115-121` — Mixed Metro/Bus KD-Tree + Hardcoded Filenames:** Bus stops snap onto Metro hubs; non-Bengaluru Metro zips lose priority.
5. **`precompute_sweeps.py:264-283` — ROI Math Skew:** `base_res` uses `msa_iters=4`, candidates use `msa_iters=2`; omits `DYNAMIC_5OF5_GATE` / `S8_5OF5_GATE` repairs (`disruption_tier==0`); omits `_prescreen_roi_candidates` static pruning.
6. **`corridor_grouper.py:517,542-546` & `627-641` — Weak Repair Candidates:** Min-cut leaves `gtfs_*` active (masking road isolation); picks unnamed `B1_Tertiary_Corridor` (`lit=0`, actually `-0.31m` slower at `27.6%`) + `"Living Street Corridor"`; pads `B5..B10` with **`0.0pp / 0.00m` delta**.
7. **`osm_extractor.py:212,240,243` & `corridor_grouper.py:79-93,166` — Missing-File Crashes & Name-Dedup Loss:** Unchecked `osm_bus_meta.json`/`osm_pois_water.json`, `np.vstack([])` crashes on empty flood layers, global `seen_poi_names` collapses distinct `"Government Hospital"` / `"Municipal School"` POIs city-wide.
8. **`schema_adapter.py:16-39` — Stub Finale Adapter:** `--gtfs`/`--wards`/`--pois` never forwarded to `bake_city()`; no `.osm.pbf` or CSV/GeoJSON tabular adapters; mutates `config_cities.json` in place.
9. **Backend ↔ Frontend Schema Drift (`04` vs `BACKEND_ARCHITECTURE_SKELETON.md`):** Field mismatches on ALL `5` endpoints (`active_city`/`loaded_city`, `route_scope`/`query_kind`, `police_ping_enabled`/`police_opt_in`, `fault_type`/`category`, `session_mode`/`session_burst`, flat vs nested `police_payload`, `list[str]` vs `PrunedCandidate[]`, missing `BaseMapResponse`, `solver_config`, `fault_version`, `official_gis` in `AttrSource`).
10. **`validate_bake.py` Blind Spots:** Missing checks for `PRAGMA integrity_check`/`foreign_key_check`, dynamic gate sensitivity (`CLEAR < CAUTION < EDGE_BLOCK`), `repair_candidates` connectivity, `osm_bus_fallback` reachability, top-level GeoJSON `id`, non-finite floats, duplicate `(u,v,eid)` edges, self-loops, asymmetric bidirectional corridors, and iterative (non-recursive) Tarjan SCC.

### MEDIUM Issues & Stale-Doc Conflicts
1. **`0%` `osm_bus_fallback` Inversion:** `15.91m` (ER `16.48m`, fake `96.4%` lit) vs `road_only 15.41m` (ER `15.59m`, `90.7%` lit) — caused by hardcoded `lit=1, lit_source="osm_tag"` on `bus_*` edges + `8.5m` boarding wait + phantom Euclidean kNN bus corridors ignoring `osm_bus_routes`.
2. **GTFS `calendar.txt` Missing:** All `220` Bengaluru `gtfs_board` stops clamped identically to `2.0m` (`360/peak_hits` overcounts all service IDs!).
3. **Oneway Contraflow on Motorways (`corridor_grouper.py:121-125`):** Gives cars/EMS `5 km/h` wrong-way on `motorway`/`trunk`, ignores `oneway=-1` & `junction=roundabout`.
4. **Hydrology vs Stairs Mix (`corridor_grouper.py:199-200`):** Unlit `steps` add `+300` flood hazard → dry hilltop stairs labeled `"waterlogging"` instead of `"blocked_stairs"`.
5. **Option A vs Option B Bleed & Doc Drift:** `16,217`/`13.6 MB`/`109` rows/`3.172 ms`/`B1_36th_Cross_Road`/`24 zones` mixed into docs alongside Option B `14,920`/`7.02 MB`/`107` rows/`12.12 ms`/`B2_5th_Cross_Road`/`20 wards` (and `"21.35m avg / 21.90m ER"` mixes `B2` avg + `B1` ER!).
6. **`requirements_baker.txt` Mismatch:** Lists 5 unused heavy libs (`osmnx`, `geopandas`, `shapely`, `networkx`, `requests`) while omitting `numpy` and `scipy` (actually imported!).
7. **`step_free` Flat `100%` on Bengaluru:** Real OSM marks only `137` corridors `step_free=0` → UI/docs must NOT claim Bengaluru jumps `56.5% → 100%` (that belongs to `synthetic_pilot`).
8. **`preset_sweeps` `kpi_only: true` & `client.ts` `3500 ms` Timeout & `has_pmtiles: false`:** All `107` rows are `kpi_only: true` (`0` full `SimulateResponse` rows), `client.ts` aborts at `3500 ms`, `pmtiles` npm package is NOT installed, and `cities_manifest.json` omits `corridor_count` for `pune`/`kolhapur`.
9. **`bake_synthetic.py` Overwrites Manifest & Hardcodes Missing Path:** Overwrites full `cities_manifest.json` + defaults `--pilot-path` to non-existent `D:\mesh_workspace\incoming\PathRakshak\pilot_sim.py`.
10. **Docs Bloat:** `04_Backend_Frontend_Contract_And_Handoff.md` (`908` lines) pastes an outdated **v1** `DATABASE_BAKER_HANDOFF.md` verbatim.

### Measured `base_map.geojson` Bloat Breakdown (`7.36 MB` → `0.26–0.35 MB` Wire!)
| Stage (Zero `corridor_id` Loss) | Raw Disk / Parse | `gzip -6` Wire |
| :--- | ---: | ---: |
| **Current Option B (`14,995` features)** | `7,359,449 B` (`7.02 MB`) | **`349,704 B` (`341.5 KB` — 21× smaller!)** |
| **Drop `null`/defaults + unused `start_node_idx`** | `4,514,467 B` (`4.31 MB`, `-38.7%`) | `326,398 B` (`318.7 KB`) |
| **+ Short keys + top-level `id` (`promoteId`)** | **`3,172,362 B` (`3.03 MB`, `-56.9%`)** | **`268,473 B` (`262.2 KB`)** |

*(Properties alone = `5.21 MB` = **`70.8%`** of raw bytes! Coords are already 5 decimals = only `1.16 MB` = `15.8%`.)*

---

## 3. `/mona-lisa` Atomic Execution Chain (`Data → Baker → Contracts → Backend → Frontend → QA`)

*(Each folder feeds the next like a locked chain — zero guessing, zero bloat, zero rework.)*

### 📁 01 · Freeze One Clean Single-Source-of-Truth Contract (`Docs Cleanup`)
* [ ] Archive stale Option A/v1 memos (`beta_reply.md`, `beta_discussion_prompt.md`, `beta_architecture_sync.md`, `beta_debate_brief.md`, `04_Backend_Frontend_Contract_And_Handoff.md`) into `incoming/archive/`.
* [ ] Add `"bengaluru"` to `DATABASE_BAKER_HANDOFF.md`, `BACKEND_ARCHITECTURE_SKELETON.md`, and `FRONTEND_UI_SKELETON_HANDOFF.md`.
* [ ] Expand `AttrSource` enum to `"official_gis" | "osm_tag" | "highway_proxy"` (plus `"transit_proxy"` for transit edges) across all specs and `types/api.ts`.
* [ ] Publish ONE slim `API_CONTRACT.md` reconciling all 12 Backend ↔ Frontend mismatches (`BaseMapResponse`, `solver_config`, `fault_version`, `PolicePayload.corridor_segment`, `PrunedCandidate[]`, `ErTriageRow`, `ResetFaultsResponse`, `kpi_only` vs `full`).
* [ ] Set `has_pmtiles: false` until `pmtiles` npm package + `.pmtiles` files actually exist.
* [ ] Update `cities_manifest.json` with consistent optional `corridor_count`, `baked_at_iso`, and Bengaluru `20` wards (`W1..W20`).

### 📁 02 · Fix Critical Baker Bugs (`Antigravity-Beta` · `app/baker/`)
* [ ] Fix `gtfs_loader.py:126` (`n.lat * 111320.0`, removing stray `* cos_lat`) so dry-road snapping works in all cities.
* [ ] Separate `metro_tree` and `bus_tree` in `gtfs_loader.py:208-226`; detect rail/metro by GTFS `route_type` (`0/1/2`) instead of filename prefix.
* [ ] Add `calendar.txt`/`calendar_dates.txt` weekday filter (or normalize by distinct `service_id`) so `gtfs_board` headways are realistic instead of clamped `2.0m`.
* [ ] Inherit snapped road node's real `lit`/`lit_source` onto `gtfs_board`/`bus_board`/`bus_alight`, and lower `bus_board` fallback wait to `5.5–6.0m` to eliminate the `0%` `osm_bus_fallback` inversion.
* [ ] Wire `osm_bus_routes` + original `el["id"]` `bus_way_ids` into `gtfs_loader.py`; use real stop sequences before Euclidean kNN fallback.
* [ ] Add `(speed_fwd, speed_rev, is_oneway)` to `corridor_grouper.py:_attr_sig`, swap speeds if reversed, recompute `mid`, and deduplicate `adj_seg`.
* [ ] Fix `oneway=-1`, `junction=roundabout`, and block car wrong-way contraflow on `motorway`/`motorway_link`/`trunk`.
* [ ] Separate unlit `steps` safety score from flood `hazard_score` (`default_fault_type="blocked_stairs"` vs `"waterlogging"`).
* [ ] Guard optional JSON reads (`osm_bus_meta.json`, `osm_pois_water.json`), guard `np.vstack([])`, and fix `seen_poi_names` dedup key to `(poi_type, name.lower(), round(lon,3), round(lat,3))`.
* [ ] Replace `requirements_baker.txt` with actual imports (`numpy>=1.26`, `scipy>=1.11`, removing 5 unused heavy GIS packages).
* [ ] Wire `schema_adapter.py` explicit `--gtfs`/`--wards`/`--pois`/`--edges-csv`/`--pois-csv` paths cleanly without mutating `config_cities.json`.

### 📁 03 · Fix `DYNAMIC_5OF5_GATE`, `repair_candidates` & `base_map.geojson` (`Beta` · Re-Bake)
* [ ] Rewrite `DYNAMIC_5OF5_GATE` picker: require `disruption_tier=0`, `cut_rank_pct=999.0`, `static_caution_tier=0`, `lit=1`, `step_free=1`, `deg(u)>=3 && deg(v)>=3`, `hits>=2`, verified `Δt_block >= 0.40m` (`CLEAR < CAUTION < EDGE_BLOCK`), and linked `repair_candidate`.
* [ ] Fix `assign_rescue_bottleneck_repairs`: compute road-only min-cuts (not masked by `gtfs_*`), exclude generic unnamed `"* Corridor"` primaries when named bridges/arterials exist, drop zero-delta `B5..B10` padding from Top-3 (route to `pruned_candidates`), and include `1–2` `step_free=0` decoys for `/planner` Pruning Log proof.
* [ ] Fix `precompute_sweeps.py`: run `msa_iters=4` on **both** base and candidates, include `DYNAMIC_5OF5_GATE` repairs at `EDGE_BLOCK`, port `_prescreen_roi_candidates`, cut by `cut_threshold_pct <= severity_pct + 1e-9`, accept `"none"` alias, and keep `preset_sweeps` KPI-only (+ optional 4 hero full payloads after `models.py` locks).
* [ ] Slim `base_map.geojson`: strip `null`/defaults + unused `start_node_idx`, emit top-level `"id"` (`corridor_id`/`ward_id`/`poi_id`) for MapLibre `setFeatureState`, and pre-bake `base_map.geojson.gz` (`<0.35 MB` wire with zero dropped corridors!).
* [ ] Upgrade `validate_bake.py`: add `PRAGMA integrity_check`/`foreign_key_check`, iterative Tarjan SCC, finite/positive bounds, strict unique `(u,v,eid)`, `road_only <= osm_bus_fallback <= full_gtfs` monotonicity, dynamic gate sensitivity check, `repair_candidates` check, and GeoJSON top-level `id` check.
* [ ] Fix `bake_synthetic.py` manifest merge (`update_manifest_entry`) + repo-relative `--pilot-path`.

### 📁 04 · Build & Verify Backend Core + API (`Alpha` · `app/backend/` & `app/tests/`)
* [ ] Sync cleaned `synthetic_pilot/` + `bengaluru/` + `cities_manifest.json` into `e:\atharva\INCURSION_2027\app\data\`.
* [ ] Build `config.py`, `models.py` (exact single-source-of-truth contract!), `data_store.py` (1-city RAM eviction + `base_map.geojson.gz` serving + `PRAGMA table_info` safety), and `quorum_guard.py` (`0B PII`, `fault_version`, `gate_overridden`, PII regex rejector).
* [ ] Build `csr_solver.py` (`3×` Reverse-POI Dijkstra storing exact `edge_idx`, `10.3%` `CAUTION`, `27.6%+` `EDGE_BLOCK`, `4-iter` offline / `2-iter` live delta-MSA, `isolate_reason`, Top-3 ROI + pruning, `50k` bench) and `overlays.py` (`O(1)` polyline reversal + 3 `SIMULATED` overlays).
* [ ] Build `main.py` with `GZipMiddleware(minimum_size=1024)`, `CORSMiddleware`, `ETag` + `Cache-Control`, `Server-Timing`, all `5` routes, `14`-tuple LRU keyed by `fault_version`, and `--workers 1` `Dockerfile` + `render.yaml`.
* [ ] Generate `app/frontend/src/types/api.ts` directly from FastAPI `/openapi.json` so Frontend/Backend drift is permanently impossible.
* [ ] Pass `unittest` suite (`test_csr_parity.py`, `test_quorum.py`, `test_api.py`) against BOTH `synthetic_pilot` and `bengaluru`.

### 📁 05 · Frontend Integration & Final City Decision (`Post-Backend Lock`)
* [ ] Raise `client.ts` `/api/base-map` timeout `3500 → 15000 ms` (and `/simulate` to `8000 ms`).
* [ ] Add `bengaluru` to `public/data/`, `mockData.ts`, Top Bar, and `/settings`; wire `Official GIS` badge + dynamic `dynamic_gate_tag` lookup (never hardcode `S8_South_Underpass`).
* [ ] Use `promoteId` / top-level `id` `setFeatureState` in `MapCanvas.tsx` (zero `setData()` re-parse on slider/fault toggles!).
* [ ] Decide City #2 (`Pune PMC+PCMC DYPIT`) once Bengaluru passes full E2E localhost test!
