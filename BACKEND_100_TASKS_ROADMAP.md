# Path Rakshak (`SC-1`) — Backend 120+ Micro-Task Build Roadmap (`Mona-Lisa` Atomic Breakdown)

> **Methodology:** Every big backend module is sliced into atomic, non-overlapping checkbox steps (`15–30 min` max per item) across **12 ordered folders**, incorporating every audit catch from Waves 1–4 (`kpi_only` preset fallback, `10.3%` pre-seeded `S8` Caution, `BaseMapResponse`, `quorum_threshold`/`disconnected_penalty_min`, `gate_overridden`, `fault_version`, `--workers 1`, `lit_source='official_gis'`).

---

### 📁 01 · Environment, Dependencies & Config (`app/backend/`)
* [ ] Verify Python `3.12+` runs `fastapi`, `uvicorn`, `pydantic`, and built-in `unittest` without external GIS installs.
* [ ] Create empty `e:\atharva\INCURSION_2027\app\backend\__init__.py` and `e:\atharva\INCURSION_2027\app\tests\__init__.py`.
* [ ] Create slim `app/backend/requirements.txt` pinning ONLY `fastapi>=0.115,<1.0`, `uvicorn>=0.30,<1.0`, and `pydantic>=2.7,<3.0`.
* [ ] Explicitly verify `numpy`, `pandas`, `osmnx`, `geopandas`, and `shapely` are absent from `app/backend/requirements.txt`.
* [ ] Create `app/backend/config.py` resolving `APP_ROOT`, `PR_DATA_DIR` (default `app/data`), `MANIFEST_PATH`, and `PR_FRONTEND_DIST`.
* [ ] Add solver constants in `config.py`: `DISCONNECTED_PENALTY_MIN = 60.0`, `DEFAULT_MSA_ITERS = 4`, `LIVE_DELTA_MSA_ITERS = 2`, `DEFAULT_QUORUM_THRESHOLD = 5`, `MEMORY_LIMIT_MB = 512`, `SIMULATE_CACHE_MAX_ENTRIES = 128`.
* [ ] Add preset sweep constants in `config.py`: `PRESET_SEVERITIES = (0.0, 10.3, 27.6, 44.8)` and `CAUTION_TIER_THRESHOLDS = {1: 10.3, 2: 27.6, 3: 44.8}`.
* [ ] Add `ALLOWED_CORS_ORIGINS` list (`http://localhost:5173`, `http://127.0.0.1:5173`, plus `PR_CORS_ORIGINS` env parser) in `config.py`.

---

### 📁 02 · Frozen API Contracts & Pydantic Models (`app/backend/models.py`)
* [ ] Define `Literal` enums: `PolicyMode` (`combined | safe_lit | step_free | fastest_msa`), `GtfsMode` (`full_gtfs | osm_bus_fallback | road_only`), `FaultCategory` (`broken_bridge | waterlogging | dark_street | blocked_stairs | lane_cut`), `QuorumStatus` (`CLEAR | UNVERIFIED_LOGGED | CAUTION | EDGE_BLOCK`), and `IsolateReason` (`none | physical_cut | accessibility_barrier | dark_only`).
* [ ] Define `CitySummary` (`city_id`, `display_name`, `center`, `zoom`, `has_full_gtfs`, `has_pmtiles`, `corridor_count`, `baked_at_iso`, `available`).
* [ ] Define `HealthResponse` (`status`, `rss_mb`, `rss_method`, `memory_limit_mb`, `loaded_city`, `available_cities`, `nodes_count`, `edges_count`, `raw_edge_count`, `corridors_count`, `dead_corridors`, `lit_osm_pct`, `step_osm_pct`, `benchmark_50k_ms`).
* [ ] Define `BaseMapResponse` (`city_id`, `display_name`, `center`, `zoom`, `has_full_gtfs`, `has_pmtiles`, `pmtiles_url`, `baked_at_iso`, `corridors_total`, `base_map_geojson`, `wards`, `pois`, `intersections`, `corridors`, `repairs`, `active_faults`, `fault_summary`).
* [ ] Define `SimulateRequest` with strict bounds: `severity_pct` (`0.0..50.0`), `msa_iters` (`1..8`), `quorum_threshold` (`2..10`), `disconnected_penalty_min` (`10.0..300.0`), `query_kind`, `origin_ward`, `destination_id`, `police_opt_in`, `compare_naive_gps`, `use_crowding`, `use_caution`, `preview_repair_id`, and unlogged optional `ephemeral_nonce`.
* [ ] Define `SimulationKpis` with both Path Rakshak and Naive GPS fields plus `naive_overloaded_edges_count`.
* [ ] Define `CorridorRuntimeState`, `WardRuntimeState`, and `ItineraryStep` (including `lit_source` and `step_source`).
* [ ] Define `PrunedCandidateItem` (`repair_id`, `display_name`, `reason`), `RoiCandidateItem`, `ErTriageRow`, `SimulatedPoliceOverlay` (`commuter_identity: None`, `persistent_id: None`, `corridor_segment`), `SimulatedErOverlay`, `SimulatedPlanningOverlay`, and top-level `SimulateResponse` (incl. `route_breadcrumb` & `benchmark_rows`).
* [ ] Define `ReportFaultRequest` (`city_id`, `corridor_id`, `category`, `ephemeral_nonce`, `note`, `session_burst`, `quorum_threshold`) + `FaultSummary` + `FaultCardItem` + `ReportFaultResponse` (`pii_stored_bytes: int = 0`).
* [ ] Define `ResetFaultsRequest` and `ResetFaultsResponse` (`status`, `city_id`, `all_faults`, `summary`, `fault_version`, `pii_stored_bytes: int = 0`).

---

### 📁 03 · Binary CSR & Read-Only SQLite Loader (`app/backend/data_store.py`)
* [ ] Create `CSRGraph` dataclass storing header metadata and flat stdlib `array('I')`, `array('d')`, and `bytearray` buffers.
* [ ] Implement `load_csr_binary(csr_path: Path) -> CSRGraph` unpacking the exact 32-byte little-endian header `struct.unpack_from("<8sIIIIII", raw, 0)`.
* [ ] Assert `magic == b"PRCSR001"` and `version == 1`; compute exact expected file length `32 + 8*(N+1) + 51*E` and raise `ValueError` on mismatch.
* [ ] Slice all `17` sequential body arrays cleanly (`offsets`, `targets`, `base_times`, `capacities`, `cut_threshold_pct`, `7` `bytearray` blocks, `corridor_idx`, `repair_idx`, `rev_offsets`, `rev_sources`, `rev_to_fwd_edge`).
* [ ] Add endianness check calling `.byteswap()` on `array('I')` / `array('d')` slices when `sys.byteorder != "little"`.
* [ ] Implement `load_manifest(manifest_path: Path)` enriching each `cities` row with `available = (sqlite_path.exists() and csr_path.exists())`, `baked_at_iso`, and `corridor_count`.
* [ ] Open `city_graph.sqlite` strictly read-only (`sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)`).
* [ ] Inspect `PRAGMA table_info(city_meta)` and fallback-compute `raw_edge_count` and `lit_osm_pct`/`step_osm_pct` (`!= 'highway_proxy'`) when absent in `synthetic_pilot`.
* [ ] Load `nodes` (`node_idx`, `node_id`, `node_type`, `lon`, `lat`) into `node_id_to_idx`, `idx_to_node_id`, `node_coords`, and selectable `intersections` list.
* [ ] Load `wards` (`ward_id`, `ward_name`, `centroid_idx`, `population`, `peak_demand`, polygon geometry) and `pois` grouped by `poi_type` (`hospital`, `school`, `market`).
* [ ] Inspect `PRAGMA table_info(corridors)` supporting optional `start_node_idx`; parse `geometry_geojson` into immutable `tuple[tuple[float, float], ...]`.
* [ ] Implement `start_node_idx` inference fallback when `NULL` by matching `coords[0]` against `(lon, lat)` of `u_idx` from `directed_edges` (`< 1e-4` deg).
* [ ] Load `repair_candidates` ordered by `repair_idx` (`1..R`) and map `directed_edges` (`edge_eids`, `edge_u_idx` `array('I')`) in `0..E-1` order.
* [ ] Load `base_map.geojson` and inject top-level `"id"` (`props["corridor_id" | "ward_id" | "poi_id"]`) onto every feature missing `"id"` so MapLibre `setFeatureState` never drops silently.
* [ ] Implement `CityStoreManager` holding **at most 1 `CityContext`** in RAM; on switch, clear caches, drop `active_ctx = None`, call `gc.collect()`, then load new city.
* [ ] Implement `fetch_preset_sweep(sqlite_path, sweep_key)` verifying `not payload.get("kpi_only")` and `"corridor_states" in payload` before trusting a cached JSON row.
* [ ] Implement `fetch_benchmark_rows(sqlite_path)` selecting only scalar KPI columns from `preset_sweeps` (excluding `payload_json`) for `/benchmarks` in `<2 ms`.

---

### 📁 04 · Edge Activity, Cost, Caution & Fault Rules (`app/backend/csr_solver.py · Part A`)
* [ ] Implement mode slug normalizer accepting `"none" -> "road_only"` and `"fastest" -> "fastest_msa"` internally for unit test parity while using UI canonical slugs externally.
* [ ] Implement `_feed_allowed(feed_val: int, gtfs_mode: str) -> bool` mapping `road_only -> {0}`, `full_gtfs -> {0, 1}`, `osm_bus_fallback -> {0, 2}`.
* [ ] Implement `_edge_is_active(...)` checking `_feed_allowed` first, then `repair_idx[e] in restored_repair_idxs` override, then `corridor_idx[e] in quorum_blocked_corridors`, then `cut_threshold_pct[e] <= severity_pct + 1e-6`.
* [ ] Implement pre-seeded `dynamic_gate_mask` behavior when `quorum_guard.is_pristine(city_id)` is `True`:
  * [ ] Activate `CAUTION (1.5x)` on `dynamic_gate_mask == 1` when `10.3 <= severity_pct + 1e-6 < 27.6`.
  * [ ] Activate `EDGE_BLOCK` on `dynamic_gate_mask == 1` when `severity_pct + 1e-6 >= 27.6`.
  * [ ] Disable pre-seeded auto-gating once `quorum_guard.gate_overridden(city_id)` is `True` (e.g. after `/api/reset-faults` or user reports on that gate).
* [ ] Implement `_caution_multiplier(...)`: return `1.5` when `use_caution=True` and either `corridor_idx in quorum_caution_corridors`, OR (`dynamic_gate_mask == 0` and `static_cautions[e] > 0` and `severity_pct + 1e-6 >= tier_pct`).
* [ ] Implement `_edge_cost(...)` computing exact BPR `t_real = bt * caution_mult * (1.0 + alpha * ratio * ratio)` (`alpha = 0.90` if road/bridge else `0.45`).
* [ ] Enforce `step_free` hard constraint first (`if policy in ("step_free", "combined") and not step_free_flags[e]: return inf, inf`).
* [ ] Add `safe_lit` soft routing penalty (`if policy in ("safe_lit", "combined") and not lit_flags[e]: cost += 3.0 * bt + 15.0`) strictly to `cost`, returning `(cost, t_real)` separately.

---

### 📁 05 · Reverse-POI & Custom Forward Dijkstras (`app/backend/csr_solver.py · Part B`)
* [ ] Implement `_reverse_multisource_poi(ctx, poi_node_idxs, flows, ...)`:
  * [ ] Seed `dist[p] = 0.0` and `pq = [(0.0, p) for p in poi_node_idxs]`.
  * [ ] Track `next_edge = array('i', [-1]) * N` (stores exact **forward `edge_idx`** to distinguish parallel corridors!).
  * [ ] Pop `(d, v)` from `pq`; skip stale `if d > dist[v]`; increment `settled_wards` ONLY at pop time if `v in unique_ward_centroids`.
  * [ ] Early-exit `while pq` as soon as `settled_wards == len(unique_ward_centroids)`.
  * [ ] Iterate `rev_offsets[v] .. rev_offsets[v+1]`, read `u = rev_sources[r_idx]` and `fwd_e = rev_to_fwd_edge[r_idx]`.
  * [ ] Relax using `_edge_is_active(fwd_e)` and `_edge_cost(fwd_e, flows[fwd_e])`; update `dist[u] = nd`, `next_edge[u] = fwd_e` on strict `nd < dist[u]`.
* [ ] Write `trace_ward_path(ctx, w_centroid, dist, next_edge, poi_set)`: check `dist[w] != inf` and `next_edge[w] != -1`, walk `e = next_edge[cur]; cur = targets[e]` until `cur in poi_set` (with cycle guard `len <= N`), return `(cur_poi, edge_idx_list)`.
* [ ] Implement forward `solve_custom_od(ctx, src_idx, dst_set, flows, ...)` storing `prev_edge = array('i', [-1]) * N` and returning `(hit_dst_idx, reversed_edge_idx_list, total_cost, total_real_min)`.
* [ ] Return clean `(None, [], math.inf, math.inf)` when destination is disconnected without crashing.

---

### 📁 06 · 4-Iteration MSA Equilibrium & Isolate Reasons (`app/backend/csr_solver.py · Part C`)
* [ ] Implement `evaluate_city_msa(ctx, mode, gtfs_mode, severity_pct, ...)` supporting `msa_iters` (`4` full, `1` if `use_crowding=False`, `2` when `warm_start_flows` passed for fast live ROI).
* [ ] Initialize `flows = array('d', warm_start_flows)` if supplied, else zeros length `E`.
* [ ] On each iteration `k = 1..iters`, run ONLY `3` calls to `_reverse_multisource_poi` (`hospital`, `school`, `market`).
* [ ] Accumulate `aux_flows[e_idx] += demand * trip_share` (`0.40` hospital, `0.30` school, `0.30` market) and append `(w_idx, p_type, batch_demand, tgt_poi, edge_path)` to `batch_records` (never overwrite prior iterations!).
* [ ] Blend `flows[e] = (1.0 - step) * flows[e] + step * aux_flows[e]` with `step = 1.0 / k` across all `E` edges.
* [ ] Compute all KPIs across **every recorded batch using final equilibrium `flows`** (`t_real` summed post-MSA, `disconnected_penalty_min` added on failed batches, `lit_time_weighted / reachable_time_weighted` for `safe_lit_share_pct`, demand-weighted `all(step_free)` for `step_free_share_pct`, `max(flows[e]/cap[e])` and `overloaded_edges_count`).
* [ ] Implement post-MSA `_classify_isolate_reason(ctx, ward_centroid, poi_sets, flows, ...)` strictly on failed `(ward, poi_type)` pairs: test `"fastest_msa"` reachability first (`None -> "physical_cut"`), then verify `step_free` relaxation (`"accessibility_barrier"` vs `"dark_only"`).
* [ ] Record active path edges and ward ER ETAs cleanly (`best_er_id`, `er_eta_min`) per ward for overlays.

---

### 📁 07 · Pre-Screen Pruning, Top-3 ROI & 50k Telemetry (`app/backend/csr_solver.py · Part D`)
* [ ] Collect all disrupted/quorum-blocked repair indices `cands = {repair_idx[e] ...}` (`> 0`).
* [ ] Implement `_prescreen_candidates(ctx, cands, ...)`: run `3` reverse POI static runs + exact per-ward static Dijkstra (`combined` cost) so candidate savings use true `od_demand * (old_c - (du + sc + dv))`.
* [ ] Prune any candidate with `not any(step_free_flags[e])` (reason `"non_step_free"`) OR `reconn_pairs == 0 and static_saved <= 0.0` (reason `"zero_static_gain"`), capping excess relief candidates (`max_relief_shortlist = 4`, reason `"capped_low_relief"`).
* [ ] Sort `pruned_candidates` deterministically into `PrunedCandidateItem` dicts for UI `/planner` accordion.
* [ ] Evaluate each shortlisted candidate via `evaluate_city_msa(..., restored_repair_idxs={cand})` (4-iter if offline/pilot `<200` edges, 2-iter warm-started delta-MSA on large live city updates).
* [ ] Sort ROI by `(-delta_access_pp, -delta_effective_time_min, repair_id)` and return `top3 = ranked[:3]`.
* [ ] Port `benchmark_50k_csr_ms(num_nodes=12500, out_degree=4, trials=20)` and `measure_process_rss_mb()` (`win32_WorkingSetSize` / `posix_ru_maxrss` / `tracemalloc`) verbatim from `pilot_sim.py`.

---

### 📁 08 · Zero-PII 5-Confirm Quorum Guard (`app/backend/quorum_guard.py`)
* [ ] Create `FaultRecord` dataclass storing ONLY `city_id`, `corridor_id`, `corridor_idx`, `category`, `nonces: set[str]`, `raw_confirmations: int`, `notes: list[str]`, `updated_at: float`.
* [ ] Write `scrub_or_reject_pii(note: Optional[str]) -> Optional[str]` detecting email & 10-digit Indian/global phone regexes (`\b(?:\+?\d[\d -]{8,}\d)\b`, `[A-Za-z0-9._%+-]+@...`) and rejecting with `ValueError` (HTTP `400`).
* [ ] Implement `submit_fault(city_id, corridor_id, corridor_idx, category, ephemeral_nonce, note=None, session_burst=1, threshold=5)`:
  * [ ] If `session_burst == 1`: add exact `ephemeral_nonce` to `nonces` (`6x` same nonce keeps `len(nonces) == 1`).
  * [ ] If `session_burst > 1`: register `session_burst` unique synthetic nonces (`f"{ephemeral_nonce}_burst_{i}"`).
  * [ ] Increment `raw_confirmations += session_burst`, `fault_version[city_id] += 1`, and mark `gate_overridden[city_id] = True` if `corridor_id` is a dynamic gate corridor.
* [ ] Implement dynamic status helper: `0 -> CLEAR`, `1 -> UNVERIFIED_LOGGED`, `2..threshold-1 -> CAUTION`, `>=threshold -> EDGE_BLOCK`.
* [ ] Implement `get_city_fault_states(city_id, threshold=5)` returning `(blocked_corridor_idxs, caution_corridor_idxs, fault_cards, fault_summary, gate_overridden)`.
* [ ] Implement `reset_city(city_id)` clearing `_faults` for `city_id`, setting `gate_overridden[city_id] = True`, and incrementing `fault_version[city_id] += 1`.
* [ ] Assert zero disk writes, zero SQLite inserts, and zero nonce logging inside `quorum_guard.py`.

---

### 📁 09 · Route Stitcher & 3 `SIMULATED` Overlays (`app/backend/overlays.py`)
* [ ] Implement `build_corridor_states(ctx, flows, base_active_edges, disrupted_corridors, blocked_corridors, repaired_corridors, active_route_edges, naive_route_edges, fault_cards)` emitting lightweight `dict[corridor_id, CorridorRuntimeState]` for `<2 ms` MapLibre `feature-state`.
* [ ] Implement `stitch_path_geojson(ctx, edge_path, route_kind="active")` using `O(1)` `start_node_idx` check to reverse corridor vertex tuples when `edge_u_idx[e] != corr.start_node_idx` and deduplicate shared endpoints.
* [ ] Build `itinerary_steps` + `route_breadcrumb` joining each hop `e_idx` to `corridor_id`, `display_name`, `solver_mode`, `t_real`, `lit`, `lit_source`, `step_free`, `step_source`, `load_ratio`.
* [ ] Build `build_police_overlay(ctx, police_opt_in, mode, active_edges, corridor_states)` choosing the monitored unlit corridor dynamically (`S9_Dark_Bypass` prioritized when present/unlit, or first avoided dark stretch), populating `dark_corridors_in_city`, and enforcing `commuter_identity: None`, `persistent_id: None`.
* [ ] Build `build_er_overlay(ctx, base_flows, naive_flows, query_kind, ...)` computing `er_triage_rows` across every `poi_type == 'hospital'` (`Path Rakshak ETA`, `Naive GPS ETA`, `time_saved_min`, `pre_alert_status: "SIMULATED_DISPATCHED" | "STANDBY"`, `persistent_ids: 0`).
* [ ] Build `build_planning_overlay(ctx, top3, pruned_candidates, pruning_method)` populating `SIMULATED Planning ROI` cards cleanly.

---

### 📁 10 · FastAPI Glue, LRU Cache & Static UI Serving (`app/backend/main.py`)
* [ ] Configure FastAPI `lifespan` context manager loading `cities_manifest.json` and warming default city (`synthetic_pilot`) on boot.
* [ ] Initialize thread-safe `OrderedDict` LRU simulation cache (`MAX = 128`) keyed by full 14-tuple composite key incl. `quorum_guard.get_fault_version(city_id)`.
* [ ] Add `CORSMiddleware` (`ALLOWED_CORS_ORIGINS`, `expose_headers=["Server-Timing"]`) and timing helper setting `Server-Timing: solve;dur=...`.
* [ ] Implement `GET /health` (`run_benchmark: bool = False`) returning live RSS, counts, manifest cities, and optional `benchmark_50k_ms`.
* [ ] Implement `GET /api/base-map` (`city_id: str = "synthetic_pilot"`): verify city exists (`404` if missing/unbaked), switch active `CityContext` safely, return `BaseMapResponse`.
* [ ] Implement `POST /api/simulate`: validate `origin_ward` / `destination_id` / `preview_repair_id` (`400`/`404` on unknown ID), check `preset_sweeps` (`if is_pristine and not kpi_only`), check LRU cache, else run live `csr_solver` + Naive GPS comparison (if requested) + `overlays`, store in LRU, return `SimulateResponse`.
* [ ] Implement `POST /api/report-fault` (validates `corridor_id` & `ephemeral_nonce`, enforces PII scrubber returning `400` on phone/email, updates quorum + increments `fault_version`).
* [ ] Implement `POST /api/reset-faults` (clears city faults, sets `gate_overridden=True`, increments `fault_version`, clears city LRU entries).
* [ ] Mount `/data` (if `DATA_DIR.exists()`) supporting HTTP `Range` requests for offline `.pmtiles`, and optional `FRONTEND_DIST_DIR` SPA catch-all returning JSON `404` on unknown `/api/*` paths.

---

### 📁 11 · Automated Parity, Quorum & API Verification (`app/tests/`)
* [ ] Write `test_csr_parity.py`: assert `0` dead corridors across all sweeps on `synthetic_pilot/city_csr.bin`.
* [ ] Assert exact float parity against `pilot_sim.py` for `0%`, `10.3%` (`S8 CAUTION` + No-Crowding `2.00x -> 0.94x` MSA), `27.6%`, and `44.8%` (`Naive 50.0% -> Combined 83.3% -> B4 Repair 100.0%`).
* [ ] Assert Top-3 ROI rank order (`B4_SouthEast_Culvert +16.7pp`, `L_North_Trunk_Arterial -1.50m`, `L_East_Hospital_Link -1.37m`) and `pruned_candidates` (`B3_Old_Low_Bridge`, `L_South_Underpass_5of5`).
* [ ] Assert Reverse-POI equilibrium vs reference forward Dijkstra match on all ward-POI costs and custom OD `W1 -> H1_Central_ER` solves in `< 15 ms` (`50k CSR` `< 250 ms`, RSS `< 150 MB`).
* [ ] Write `test_quorum.py`: assert `1` nonce sent `6x` == `1/5 UNVERIFIED_LOGGED`, `3` nonces == `CAUTION 1.5x`, `5` nonces == `EDGE_BLOCK` blocking `_f` & `_r`, PII phone/email note rejected (`ValueError`), and `/reset-faults` prevents pre-seeded gate re-triggering.
* [ ] Write `test_api.py` using `fastapi.testclient.TestClient`: test all 5 endpoints (`200` valid, `404` bad city, `400` bad corridor / PII note), `fault_version` cache invalidation, `Server-Timing` header, and `commuter_identity is None`.
* [ ] Execute `python -m unittest discover -s app/tests -v` cleanly with `0` failures and `0` skipped assertions.

---

### 📁 12 · Render `512 MB` & Offline Container Deployment (`app/`)
* [ ] Create `app/Dockerfile` (Python `3.12-slim`, copies `app/backend/`, `app/data/`, optional `app/frontend/dist/`, sets `PYTHONUNBUFFERED=1`, runs `--workers 1`).
* [ ] Create `app/.dockerignore` excluding `.git`, `__pycache__`, `baker/` GIS raw files, `.venv`, and `tests/`.
* [ ] Create `app/render.yaml` pinning `plan: free`, `pip install -r app/backend/requirements.txt`, and start command `uvicorn app.backend.main:app --host 0.0.0.0 --port $PORT --workers 1`.
* [ ] Verify `GET /health` live RSS inside single-worker Uvicorn stays strictly `< 120 MB` (`<< 512 MB`).
