# Path Rakshak (`SC-1`) — Frozen API Contract (`v1.0.0`, SSOT)

> **Source of Truth:** [models.py](file:///e:/atharva/INCURSION_2027/app/backend/models.py) → `openapi.json` → `api.generated.ts`  
> **Binary Graph Format:** `PRCSR001` (frozen for Round 2; `0` heavy GIS deps in backend)  
> **Privacy Invariant:** `pii_stored_bytes: 0` across every endpoint (`commuter_identity: null`, `persistent_id: null`).

---

## 1. Canonical Enum Slugs (Exact Everywhere)
- `CityId`: `"synthetic_pilot" | "bengaluru" | "pune" | "kolhapur" | "custom_venue"`
- `PolicyMode`: `"combined" | "safe_lit" | "step_free" | "fastest_msa"`
- `GtfsMode`: `"full_gtfs" | "osm_bus_fallback" | "road_only"`
- `QueryKind`: `"city_sweep" | "custom_od" | "nearest_er"`
- `UiMode`: `"road" | "bridge" | "bus"`
- `AttrSource`: `"official_gis" | "osm_tag" | "highway_proxy" | "assumed_transit"` *(note: `official_gis` + `osm_tag` = Verified; `highway_proxy` = Unverified proxy; `assumed_transit` = Transit estimate)*
- `FaultCategory`: `"broken_bridge" | "waterlogging" | "dark_street" | "blocked_stairs" | "lane_cut"`
- `QuorumStatus`: `"CLEAR" | "UNVERIFIED_LOGGED" | "CAUTION" | "EDGE_BLOCK"`
- `IsolateReason`: `"none" | "physical_cut" | "accessibility_barrier" | "dark_only"`
- `CorridorStatus`: `"active" | "disrupted" | "quorum_blocked" | "repaired"`
- `PoiType`: `"hospital" | "school" | "market"`
- `SimSource`: `"preset_cache" | "lru_cache" | "live_csr_solver" | "live_custom_od"`

---

## 2. Frozen REST Endpoints (`6` Routes + `/api/health` Alias)

| Method & Path | Response | Notes & Performance |
| :--- | :--- | :--- |
| `GET /health` *(alias `GET /api/health`)* | `HealthResponse` | Live RSS MB (`<< 512`), `loaded_city`, `available_cities`, node/edge/raw-edge counts, `lit_osm_pct`, `step_osm_pct`, `dead_corridors`, `benchmark_50k_ms`, `fault_version`. |
| `GET /api/cities` | `CitiesResponse` | `{ default_city, cities[] }` with live `available: true/false` per file check. |
| `GET /api/base-map?city_id=...&include_geojson=false` | `BaseMapResponse` | Switches active city in RAM (1 city max, evicts prior + `gc.collect()`). Returns metadata, `dynamic_gate_tag`, `dynamic_gate_corridor_id`, `wards`, `pois`, `intersections`, `corridors` (`static_caution_tier` default `0`), `repairs`, `active_faults`, `fault_summary`, and `geojson_url`. Pass `include_geojson=true` only if inline GeoJSON is needed. |
| `GET /api/base-map/geojson?city_id=...` | Pre-compressed `base_map.geojson.gz` | Streams directly from disk via `FileResponse` with `Content-Encoding: gzip`, `Vary: Accept-Encoding`, and `ETag` (`304 Not Modified` on repeat loads!). `0 MB` Python dict RAM, `313 KB` wire for Bengaluru (`14,376` corridors, `100%` top-level `id`). |
| `POST /api/simulate` | `SimulateResponse` | Returns `solve_latency_ms`, `source`, `fault_version`, `solver_config`, `scenario`, `kpis`, `corridor_states`, `ward_states`, `route_breadcrumb`, `routes_geojson`, `naive_routes_geojson`, `disrupted_geojson`, `itinerary_steps`, `overlays` (`simulated_police_a9f2`, `simulated_er_pre_alert`, `simulated_planning_roi` w/ `top3` + `pruned_candidates[]`), `benchmark_rows`. |
| `POST /api/report-fault` | `ReportFaultResponse` | Ephemeral-nonce submit (`session_burst` `1..10` for 1-click demo). Rejects phone/email regexes in `note` with HTTP `400`. Increments `fault_version`, clears city LRU cache. |
| `POST /api/reset-faults` | `ResetFaultsResponse` | Clears all faults for `city_id`, sets `gate_overridden=true` (disables auto pre-seeded gate), increments `fault_version`. |

---

## 3. Frontend Integration Guardrails (Synced With `Maahi` & `tanishka`)
- **Fetch timeouts:** `>= 15000 ms` on `/api/base-map` & `/api/base-map/geojson`; `>= 8000 ms` on `/api/simulate`.
- **MapLibre smoothness:** Load `geojson_url` **once** with `promoteId: "id"` (or top-level `feature.id`) and update corridor colors via `setFeatureState()` — **never** call `setData()` on `14k+` features on slider/fault clicks. Put `routes_geojson` / `naive_routes_geojson` on separate tiny overlay sources.
- **No hardcoded IDs:** Read `dynamic_gate_tag` / `dynamic_gate_corridor_id` / `repairs` dynamically from `BaseMapResponse` (works identically on `synthetic_pilot` `S8_South_Underpass` and `bengaluru` `C_770_Kanakapura_Road`).
- **All `SIMULATED` badges visible:** Police `#A9F2`, ER Pre-Alert, Planning ROI Queue, and 5-Confirm Quorum must visibly display **`SIMULATED`**.
- **No `pmtiles`:** `has_pmtiles: false`.
