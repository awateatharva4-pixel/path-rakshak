# Path Rakshak (`SC-1`) — Complete Backend Architecture & Implementation Skeleton

> **Owner:** **Atharva Awate** (Backend Core Solver & FastAPI Glue)  
> **Runtime Target:** Python `3.12` (`FastAPI` + `Uvicorn` + `Pydantic v2` + Python stdlib `sqlite3`, `array`, `heapq`, `struct` ONLY)  
> **Memory & Latency Budget:** `< 120 MB` RSS (`<< 512 MB` Render Free Tier) · `< 15 ms` Cached Preset · `< 150 ms` Custom `A -> B` · `< 700 ms` Live City Fault + Top-3 ROI  
> **Zero-PII Guarantee:** Strict `0B PII` (`commuter_identity: null`, `persistent_id: null`, RAM-only rotating ephemeral nonces, zero user/IP logs).  
> **Syncs 1-to-1 With:**  
> - **Reference Truth:** [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py)  
> - **Database / Map Baker:** [DATABASE_BAKER_HANDOFF.md](file:///e:/atharva/INCURSION_2027/DATABASE_BAKER_HANDOFF.md)  
> - **Frontend UI:** [FRONTEND_UI_SKELETON_HANDOFF.md](file:///e:/atharva/INCURSION_2027/FRONTEND_UI_SKELETON_HANDOFF.md)  

---

## 1. Complete Folder & Module Skeleton (`app/backend/` + `app/tests/`)

```text
app/
├── backend/
│   ├── __init__.py
│   ├── requirements.txt       # ONLY fastapi, uvicorn[standard], pydantic (ZERO numpy/osmnx/geopandas!)
│   ├── config.py              # Paths, DATA_DIR lookup, RAM limit constants, solver defaults
│   ├── models.py              # Pydantic v2 Request/Response contracts (1-to-1 with UI types/api.ts)
│   ├── data_store.py          # Loads cities_manifest.json, PRCSR001 CSR binary, SQLite + GeoJSON RAM cache
│   ├── csr_solver.py          # Pure-Python CSR Dijkstra, 3x Reverse-POI MSA, Top-3 ROI & 50k benchmark
│   ├── quorum_guard.py        # Ephemeral-nonce 5-Confirm anti-troll guard (in-memory only, 0B PII)
│   ├── overlays.py            # Route GeoJSON stitcher + 3 SIMULATED overlays (#A9F2, ER Pre-Alert, ROI)
│   └── main.py                # FastAPI app, 1-city RAM manager, 5 REST endpoints + static UI serving
├── tests/
│   ├── __init__.py
│   ├── test_csr_parity.py     # Exact numeric parity vs pilot_sim.py + 0 dead corridors + <150ms OD check
│   ├── test_quorum.py         # 1-session 6x spam == 1/5 UNVERIFIED; 5 unique == 5/5 EDGE_BLOCK; 0B PII check
│   └── test_api.py            # FastAPI TestClient integration across all 5 endpoints + slider + repair preview
├── Dockerfile                 # Multi-stage / slim Python 3.12 container (serves API + built UI offline!)
└── render.yaml                # Render Free Tier blueprint (uvicorn app.backend.main:app --workers 1)
```

---

## 2. Internal Request Execution Flows

### Flow A — `POST /api/simulate` (Fast Preset Path vs. Live CSR Solver Path)
```mermaid
flowchart TD
    REQ["POST /api/simulate (city_id, mode, gtfs_mode, severity_pct, origin_ward, ...)"] --> CHK_CITY{"Same city loaded in RAM?"}
    CHK_CITY -->|No| EVICT["Unload prior city + gc.collect() -> Load new SQLite + PRCSR001"]
    CHK_CITY -->|Yes| CHK_FAST
    EVICT --> CHK_FAST{"Default Sweep & NO custom fault/OD/repair?"}
    CHK_FAST -->|Yes: hits preset_sweeps w/ full JSON| HIT["Return cached SQLite sweep (<15 ms)"]
    CHK_FAST -->|No: Custom A->B, continuous slider, live fault, or repair preview| SOLVE{"Query Type?"}
    SOLVE -->|Custom Point A -> B| OD["run_custom_od_dijkstra() w/ active MSA flows (<30 ms) + stitch GeoJSON"]
    SOLVE -->|City-Wide + Slider / Live Fault / Preview Repair| MSA["3x Reverse Multi-Source POI MSA (2-4 iters) + Pruned ROI (<700 ms)"]
    OD --> OVL["Build SIMULATED #A9F2, ER Pre-Alert, Planning ROI + Itinerary"]
    MSA --> OVL
    HIT --> RESP["SimulateResponse JSON + Server-Timing header"]
    OVL --> RESP
```

### Flow B — `POST /api/report-fault` (Zero-PII Quorum State Machine)
```text
Request { city_id, corridor_id, category, ephemeral_nonce }
   │
   ▼
quorum_guard.submit(city_id, corridor_id, category, nonce)
   ├── 0 unique nonces  -> CLEAR             (mult = 1.0x, blocked = False)
   ├── 1 unique nonce   -> UNVERIFIED_LOGGED (mult = 1.0x, blocked = False)  <-- 6x same nonce stays HERE!
   ├── 2..4 nonces      -> CAUTION           (mult = 1.5x, blocked = False)
   └── >= 5 nonces      -> EDGE_BLOCK        (mult = inf,  blocked = True)   <-- cuts both _f and _r via corridor_idx!
```

---

## 3. Module-by-Module Design & Exact Function Skeleton

### Module 1: `app/backend/requirements.txt` & `config.py`
- **`requirements.txt`:**
  ```text
  fastapi>=0.115,<1.0
  uvicorn>=0.30,<1.0
  pydantic>=2.7,<3.0
  ```
  *(Zero `numpy`, `pandas`, `osmnx`, `geopandas`, or `shapely` -> cold RAM ~`45–75 MB` on Render's `512 MB` Free Tier.)*
- **`config.py`:**
  - `APP_ROOT = Path(__file__).resolve().parent.parent`
  - `DATA_DIR = Path(os.getenv("PR_DATA_DIR", APP_ROOT / "data"))`
  - `MANIFEST_PATH = DATA_DIR / "cities_manifest.json"`
  - `FRONTEND_DIST_DIR = Path(os.getenv("PR_FRONTEND_DIST", APP_ROOT / "frontend" / "dist"))`
  - `DISCONNECTED_PENALTY_MIN = 60.0`
  - `DEFAULT_MSA_ITERS = 4` · `LIVE_DELTA_MSA_ITERS = 2` · `DEFAULT_QUORUM_THRESHOLD = 5`
  - `SIMULATE_CACHE_MAX_ENTRIES = 128`

---

### Module 2: `app/backend/models.py` (Frozen 1-to-1 Pydantic Contracts)

All enum literals match [FRONTEND_UI_SKELETON_HANDOFF.md](file:///e:/atharva/INCURSION_2027/FRONTEND_UI_SKELETON_HANDOFF.md) and [DATABASE_BAKER_HANDOFF.md](file:///e:/atharva/INCURSION_2027/DATABASE_BAKER_HANDOFF.md) identically:

1. **Enums / Literals:**
   - `PolicyMode = Literal["combined", "safe_lit", "step_free", "fastest_msa"]`
   - `GtfsMode = Literal["full_gtfs", "osm_bus_fallback", "road_only"]`
   - `FaultCategory = Literal["broken_bridge", "waterlogging", "dark_street", "blocked_stairs", "lane_cut"]`
   - `QuorumStatus = Literal["CLEAR", "UNVERIFIED_LOGGED", "CAUTION", "EDGE_BLOCK"]`
   - `IsolateReason = Literal["none", "physical_cut", "accessibility_barrier", "dark_only"]`

2. **`HealthResponse` (`GET /health`):**
   - `status: Literal["ok"]`
   - `rss_mb: float`
   - `rss_method: str`
   - `memory_limit_mb: int = 512`
   - `loaded_city: str`
   - `available_cities: list[CitySummary]` *(from `cities_manifest.json`)*
   - `nodes_count: int`
   - `edges_count: int`
   - `raw_edge_count: int`
   - `corridors_count: int`
   - `dead_corridors: int`
   - `lit_osm_pct: float`
   - `step_osm_pct: float`

3. **`SimulateRequest` (`POST /api/simulate`):**
   - `city_id: str = "synthetic_pilot"`
   - `mode: PolicyMode = "combined"`
   - `gtfs_mode: GtfsMode = "full_gtfs"`
   - `severity_pct: float = 44.8` *(continuous `0.0 .. 50.0`)*
   - `query_kind: Literal["city_sweep", "custom_od", "nearest_er"] = "city_sweep"`
   - `origin_ward: str = "W1"` *(ward_id or node_id)*
   - `destination_id: Optional[str] = None` *(poi_id / node_id; auto-picks nearest surviving ER if `nearest_er`)*
   - `police_opt_in: bool = True`
   - `compare_naive_gps: bool = True`
   - `use_crowding: bool = True`
   - `use_caution: bool = True`
   - `preview_repair_id: Optional[str] = None`
   - `msa_iters: int = 4`
   - `ephemeral_nonce: Optional[str] = None` *(optional, never logged/stored)*

4. **`SimulateResponse` (`POST /api/simulate`):**
   - `city_id: str`
   - `solve_ms: float`
   - `source: Literal["preset_cache", "live_csr_solver", "live_custom_od"]`
   - `scenario: dict` *(`mode`, `gtfs_mode`, `severity_pct`, `corridors_cut`, `corridors_total`, `corridors_blocked_quorum`)*
   - `kpis: SimulationKpis` *(matches `pilot_sim.py` exact keys + Naive comparison)*:
     - `essential_access_pct: float` · `naive_access_pct: Optional[float]`
     - `hospital_access_pct: float` · `school_access_pct: float` · `market_access_pct: float`
     - `isolated_wards: int` · `naive_isolated_wards: Optional[int]`
     - `effective_travel_min: float` · `naive_travel_min: Optional[float]`
     - `effective_er_min: float` · `naive_er_min: Optional[float]`
     - `safe_lit_share_pct: float` · `naive_lit_share_pct: Optional[float]`
     - `step_free_share_pct: float` · `naive_step_free_share_pct: Optional[float]`
     - `max_edge_load_ratio: float` · `naive_load_ratio: Optional[float]`
   - `corridor_states: dict[str, CorridorRuntimeState]` *(for instant `<2 ms` MapLibre `feature-state`: `status: "active" | "disrupted" | "quorum_blocked" | "repaired"`, `load_ratio: float`, `on_active_route: bool`, `on_naive_route: bool`, `quorum_count: int`, `quorum_status: QuorumStatus`)*
   - `ward_states: list[WardRuntimeState]` *(`ward_id`, `ward_name`, `reachable`, `isolate_reason: IsolateReason`, `best_er_id`, `er_eta_min`)*
   - `routes_geojson: dict` *(FeatureCollection for Custom `A -> B` / Nearest ER / Key rescue detours)*
   - `naive_routes_geojson: Optional[dict]` *(drawn when `compare_naive_gps=True`)*
   - `disrupted_geojson: dict`
   - `itinerary_steps: list[ItineraryStep]` *(`step_idx`, `corridor_id`, `display_name`, `mode`, `minutes`, `lit`, `lit_source`, `step_free`, `step_source`, `load_ratio`)*
   - `overlays: OperationalOverlays`:
     - `simulated_police_a9f2: { active: bool, patrol_unit: "SIMULATED_PATROL_A9F2", corridor_id: Optional[str], display_name: Optional[str], commuter_identity: None, persistent_id: None, dark_corridors_in_city: list[dict] }`
     - `simulated_er_pre_alert: { active: bool, nearest_hospital_id: Optional[str], hospital_name: Optional[str], eta_min: Optional[float], naive_eta_min: Optional[float], er_triage_rows: list[dict], persistent_ids: 0 }`
     - `simulated_planning_roi: { top3: list[RoiCandidateItem], pruned_candidates: list[str], pruning_method: str }`
   - `benchmark_rows: list[dict]` *(preset ablation matrix for `/benchmarks`: `0%`, `10.3%`, `27.6%`, `44.8%`, `Full GTFS` vs `OSM route=bus`, `No-Crowding` vs `MSA`)*

5. **`ReportFaultRequest` & `ReportFaultResponse` (`POST /api/report-fault` & `POST /api/reset-faults`):**
   - `ReportFaultRequest`: `city_id: str`, `corridor_id: str`, `category: FaultCategory`, `ephemeral_nonce: str`, `note: Optional[str] = None` *(truncated `<=80` chars, synthetic label only, **rejected/stripped if phone/email regex detected!**)*
   - Also support optional `session_burst: int = 1` *(only for the Page 3 `"Simulate 5 Distinct Ephemeral Sessions"` demo button so frontend can run 1 call or 5 calls cleanly!)*.
   - `ReportFaultResponse`: `corridor_id`, `display_name`, `category`, `raw_confirmations`, `unique_ephemeral_sessions`, `quorum_threshold`, `status: QuorumStatus`, `all_faults: list[FaultCardItem]`, `pii_stored_bytes: 0`.

---

### Module 3: `app/backend/data_store.py` (Binary CSR + SQLite RAM Loader)

1. **`CSRGraph` Dataclass (All stdlib `array` / `bytearray`):**
   - Header fields: `version: int`, `num_nodes: int`, `num_edges: int`, `num_corridors: int`, `num_repairs: int`, `num_wards: int`
   - Forward arrays: `offsets ('I')`, `targets ('I')`, `base_times ('d')`, `capacities ('d')`, `cut_threshold_pct ('d')`, `disruption_tiers (bytearray)`, `static_cautions (bytearray)`, `lit_flags (bytearray)`, `step_free_flags (bytearray)`, `is_road_flags (bytearray)`, `feed_group (bytearray)`, `dynamic_gate_mask (bytearray)`, `corridor_idx ('I')`, `repair_idx ('I')`
   - Reverse arrays: `rev_offsets ('I')`, `rev_sources ('I')`, `rev_to_fwd_edge ('I')`
   - Exact loader asserts `magic == b"PRCSR001"` + reads little-endian (`<`) sequentially matching `bytes_expected` cleanly.
2. **`CityContext` Dataclass (Held in RAM for ONLY 1 Active City at a Time):**
   - `city_id: str`, `manifest_entry: dict`, `meta: dict`, `csr: CSRGraph`
   - Lookup tables built ONCE at city load (`<5 ms`):
     - `node_id_to_idx: dict[str, int]`, `idx_to_node_id: list[str]`, `node_coords: list[tuple[float, float]]`
     - `wards: list[dict]` (`ward_id`, `ward_name`, `centroid_idx`, `peak_demand`, `geometry`)
     - `pois_by_type: dict[str, list[dict]]` (`hospital`, `school`, `market`) & `poi_node_set`
     - `corridors_by_idx: list[dict]` & `corridor_id_to_idx: dict[str, int]`
       - **Schema-Tolerant Fallbacks (`PRAGMA table_info`):**
         - If `city_meta` lacks `raw_edge_count` / `lit_osm_pct` / `step_osm_pct` *(e.g. Day-1 `synthetic_pilot`)*, derive them automatically from `directed_edges` & `corridors`!
         - Pre-parse corridor `geometry_geojson` coordinates into lightweight `tuple[tuple[float, float], ...]` + infer `start_node_idx` from the corridor's `u_idx` / first coordinate match so `O(1)` polyline reversal always works!
     - `repairs_by_idx: list[dict]` & `repair_id_to_idx: dict[str, int]`
     - `edge_eids: list[str]`, `edge_u_idx: array('I')` *(from `directed_edges` for instant step summaries)*
     - `base_map_geojson: dict` *(cached JSON dict served directly by `GET /api/base-map`)*
     - `sqlite_path: Path` *(opened read-only `file:...?mode=ro`, `uri=True` during `/api/simulate` cache hits)*

---

### Module 4: `app/backend/csr_solver.py` (The Core Engine — Exact Parity + `<700ms` Scale)

1. **Active Edge & Cost Functions (1-to-1 with [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py)):**
   - `_edge_is_active(e_idx, severity_pct, gtfs_mode, restored_repair_idxs, quorum_blocked_corridors, quorum_preseeded_gate_blocked)`:
     - Checks `feed_group`:
       - `road_only` -> allow `feed_group == 0` only
       - `full_gtfs` -> allow `feed_group in (0, 1)`
       - `osm_bus_fallback` -> allow `feed_group in (0, 2)`
     - Checks if `repair_idx[e_idx] in restored_repair_idxs`: if yes, **restore active!**
     - Checks dynamic quorum block: `if corridor_idx[e_idx] in quorum_blocked_corridors: return False` *(also honors `dynamic_gate_mask[e_idx] == 1` when synthetic severity >= `27.6%` unless user has overridden/reset faults!)*.
     - Checks continuous disruption cut: `if cut_threshold_pct[e_idx] <= severity_pct + 1e-6: return False`.
   - `_edge_cost(e_idx, flow, severity_pct, mode_policy, use_crowding, use_caution, quorum_caution_corridors)`:
     - `ratio = (flow / max(capacities[e_idx], 1.0)) if use_crowding else 0.0`
     - `alpha = 0.90 if is_road_flags[e_idx] else 0.45`
     - `caution_mult = 1.5 if (use_caution and (corridor_idx[e_idx] in quorum_caution_corridors or (static_cautions[e_idx] > 0 and severity_pct >= tier_pct))) else 1.0`
     - `realized_t = base_times[e_idx] * caution_mult * (1.0 + alpha * ratio * ratio)`
     - Policy filters:
       - If `mode_policy in ("step_free", "combined")` and `not step_free_flags[e_idx]`: return `math.inf`
       - If `mode_policy in ("safe_lit", "combined")` and `not lit_flags[e_idx]`: cost += `3.0 * base_times[e_idx] + 15.0`
     - Returns `(cost, realized_t)`.

2. **Two High-Speed Pure-Python Dijkstras:**
   - **`_reverse_multisource_poi(ctx, poi_type, flows, ...)`** *(for City-Wide Ward MSA)*:
     - Seeds **ALL surviving POIs of `poi_type`** (`hospital` / `school` / `market`) in `pq = [(0.0, poi_node_idx), ...]`!
     - Relaxes **incoming** edges via `rev_offsets / rev_sources / rev_to_fwd_edge`.
     - Records `next_edge[u] = fwd_e_idx` and `next_node[u] = v` (`u -> v` toward nearest POI!).
     - Early-exits as soon as `settled_wards == len(ward_centroids)`!
     - Traces forward `cur = ward_centroid -> next_edge[cur]` to collect path edges & realized times (`O(path_len)`).
     - **Result:** Evaluates ALL wards × ALL POI types in **3 Dijkstras/iter** instead of `W × 3`!
   - **`solve_custom_od(ctx, src_node_idx, dst_node_idxs, flows, ...)`** *(for `Custom A -> B` & `1-Tap Nearest ER`)*:
     - Forward Dijkstra via `offsets / targets` with `prev_edge[v] = e_idx` and early-exit on first target settled in `dst_node_idxs` -> reconstructs exact forward `[e_idx, ...]` path in `<30 ms` even on 50k edges!

3. **Symmetric MSA Equilibrium (`evaluate_city_msa`):**
   - `iters = msa_iters if use_crowding else 1` (`4` standard, `2` warm-started when previewing live ROI).
   - Accumulates demand-weighted KPIs across ALL batches (`0.40` hospital / `0.30` school / `0.30` market — exact `pilot_sim.py` weighting!) + computes per-ward `isolate_reason`:
     - Re-checks failed `(ward, poi)` with relaxed `step_free` / `lit` if blocked under `combined`/`step_free` so `/planner` reports **`physical_cut`** vs **`accessibility_barrier`** vs **`dark_only`** accurately!

4. **Static Pre-Screen & Top-3 Repair ROI (`rank_repair_roi`):**
   - Finds all currently disrupted/quorum-blocked repair candidates (`repair_idx > 0`).
   - Runs fast static reachability pre-screen (`3` reverse multi-source + `1` multi-ward reachability check -> prunes `not any(step_free)` & zero-gain links into `pruned_candidates`).
   - Runs MSA refinement on shortlisted candidates (offline: 4-iter; live interactive fault toggle: 2-iter warm-started delta-MSA from base flows -> `<400 ms`!), sorts by `(-delta_access_pp, -delta_effective_time_min, repair_id)`, returns Top `3` + `pruned_candidates`.

5. **50k-Edge Benchmark + Process RSS (`benchmark_50k_csr_ms` & `measure_process_rss_mb`):**
   - Ports `pilot_sim.py` deterministic 50k-edge CSR trial directly + Win32 `WorkingSetSize` / POSIX `ru_maxrss` meter so `GET /health` & `/benchmarks` report live telemetry honestly.

---

### Module 5: `app/backend/quorum_guard.py` (RAM-Only `0B PII` Anti-Troll Gate)

- **State:** `_faults: dict[tuple[str, str], FaultRecord]` where `FaultRecord` stores ONLY:
  - `city_id: str`, `corridor_id: str`, `category: FaultCategory`, `nonces: set[str]`, `notes: list[str]` *(max 3 synthetic tags `<=80 chars`, regex-scrubbed against emails/10-digit phones!)*, `updated_at: float`
- **Public Methods:**
  - `submit_fault(city_id, corridor_id, category, ephemeral_nonce, note=None, burst=1, threshold=5)`
  - `get_city_fault_states(city_id, threshold=5)` -> returns `(blocked_corridor_idxs, caution_corridor_idxs, fault_cards)`
  - `reset_city(city_id)`
- **Default Scenario Mode Sync:** When `/api/report-fault` hasn't been touched yet (`_faults` empty), preset scenarios (`>= 27.6%`) optionally activate the baked `DYNAMIC_5OF5_GATE` / `S8_5OF5_GATE` underpass simulation cleanly so Round 1 PPT `44.8%` parity passes out of the box, and `/api/reset-faults` clears everything back to `CLEAR` (`0/5`).

---

### Module 6: `app/backend/main.py` (5 Frozen Endpoints)

1. **`GET /health`**: Reports live RSS MB (`<< 512`), active `city_id`, `available_cities` from `cities_manifest.json`, node/edge/raw-edge/corridor counts, `dead_corridors: 0`, and OSM tag transparency `%`.
2. **`GET /api/base-map?city_id=...`**: Switches active city in RAM if needed (unloading prior city first), injects live ward/POI/corridor metadata, returns `base_map_geojson` + ward/POI/corridor lists for search & dropdowns.
3. **`POST /api/simulate`**: Checks SQLite `preset_sweeps` / LRU cache first (`<15 ms`), else invokes `csr_solver` + `quorum_guard` + `overlays`, caches result, and returns `SimulateResponse` with `Server-Timing: solve;dur=...`.
4. **`POST /api/report-fault`**: Updates `quorum_guard`, invalidates simulation LRU cache for that city, returns `ReportFaultResponse`.
5. **`POST /api/reset-faults`**: Resets all synthetic fault flags for `city_id`, invalidates LRU cache, returns clean `status: "ok"`.

---

## 4. Exact Verification Matrix Before Moving Forward (`app/tests/`)

1. **`test_csr_parity.py`:**
   - Assert `0` dead corridors across all policies/scenarios on `synthetic_pilot` `city_csr.bin`.
   - Assert exact numeric match with [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py):
     - `44.8%` Naive GPS: `50.0% access · 3 iso · 41.46m eff · 45.42m ER · 77.5% Lit · 56.5% Step · 1.63x`
     - `44.8%` Combined MSA: `83.3% access · 1 iso (W6) · 26.27m eff · 24.54m ER · 100.0% Lit & Step · 0.99x`
     - `44.8%` w/ `#1 Repair B4_SouthEast_Culvert`: `100.0% access (+16.7pp) · 0 iso`
     - `10.3%` Combined vs No-Crowding: `13.57m vs 17.86m`, `0.94x vs 2.00x`
   - Assert Custom OD `W1 -> H1_Central_ER` latency `< 15 ms` and `50k CSR` single-OD `< 250 ms` + RSS `< 150 MB`.
2. **`test_quorum.py`:**
   - Assert same `ephemeral_nonce` submitted `6×` stays `1/5 UNVERIFIED_LOGGED`.
   - Assert `3` distinct nonces -> `CAUTION (1.5×)` and `5` distinct nonces -> `EDGE_BLOCK`, blocking both forward & reverse edges of `corridor_idx` while keeping `pii_stored_bytes == 0`.
3. **`test_api.py`:**
   - FastAPI `TestClient` tests all 5 endpoints (`GET /health`, `GET /api/base-map`, `POST /api/simulate` for `city_sweep` + `custom_od` + `nearest_er` + `preview_repair_id` + `police_opt_in=true/false`, `POST /api/report-fault`, `POST /api/reset-faults`).
