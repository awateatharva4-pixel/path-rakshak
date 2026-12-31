# Path Rakshak (`SC-1`) — Frozen API Contract (`v1.0.0`, SSOT)

> **Source of Truth:** [models.py](app/backend/models.py) → `openapi.json` → `api.generated.ts`  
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
- `AssistantSource`: `"gemini" | "local_fallback"`
- `AssistantFallbackReason`: `"no_api_key" | "timeout" | "rate_limited" | "upstream_error" | "invalid_tool_output"`
- `TravelMode`: `"walk" | "bike" | "scooty" | "car"`
- `AssistantUiActionKind`: `"open_steps" | "open_tracker" | "open_reports" | "open_safety" | "open_planner" | "open_benchmarks" | "open_settings" | "toggle_dev_mode"`
- `AssistantToolName`: `"set_route" | "set_conditions" | "reset_scenario" | "open_ui_action"`

---

## 2. REST Endpoints (`9` Routes + `/api/health` Alias)

| Method & Path | Response | Notes & Performance |
| :--- | :--- | :--- |
| `GET /health` *(alias `GET /api/health`)* | `HealthResponse` | Live RSS MB (`<< 512`), `loaded_city`, `available_cities`, node/edge/raw-edge counts, `lit_osm_pct`, `step_osm_pct`, `dead_corridors`, `benchmark_50k_ms`, `fault_version`. |
| `GET /api/cities` | `CitiesResponse` | `{ default_city, cities[] }` with live `available: true/false` per file check. |
| `GET /api/benchmarks?city_id=...` | `BenchmarksResponse` | Precomputed `preset_sweeps` KPI benchmark rows for `city_id`. |
| `GET /api/base-map?city_id=...&include_geojson=false` | `BaseMapResponse` | Switches active city in RAM (1 city max, evicts prior + `gc.collect()`). Returns metadata, `dynamic_gate_tag`, `dynamic_gate_corridor_id`, `wards`, `pois`, `intersections`, `corridors` (`static_caution_tier` default `0`), `repairs`, `active_faults`, `fault_summary`, and `geojson_url`. Pass `include_geojson=true` only if inline GeoJSON is needed. |
| `GET /api/base-map/geojson?city_id=...` | Pre-compressed `base_map.geojson.gz` | Streams directly from disk via `FileResponse` with `Content-Encoding: gzip`, `Vary: Accept-Encoding`, and `ETag` (`304 Not Modified` on repeat loads!). `0 MB` Python dict RAM, `340 KB` (`347,794 B`) wire for Bengaluru (`14,376` corridors, `100%` top-level `id`). |
| `POST /api/simulate` | `SimulateResponse` | Accepts optional `preview_blocked_corridor_ids` (up to `5` corridor IDs, stateless per-request closures treated as 5/5 blocked; never mutates `QuorumGuard`, skips cache writes). Returns `solve_latency_ms`, `source`, `fault_version`, `solver_config`, `scenario`, `kpis`, `corridor_states`, `ward_states`, `route_breadcrumb`, `routes_geojson`, `naive_routes_geojson`, `disrupted_geojson`, `itinerary_steps`, `overlays` (`simulated_police_a9f2`, `simulated_er_pre_alert`, `simulated_planning_roi` w/ `top3` + `pruned_candidates[]`), `benchmark_rows`, `emergency_fallback`. |
| `POST /api/report-fault` | `ReportFaultResponse` | Ephemeral-nonce submit (`session_burst` `1..10` for 1-click demo when `PR_ALLOW_DEMO_BURST=1`). Rejects phone/email regexes in `note` with HTTP `400`. Increments `fault_version`, clears city LRU cache on topology changes. |
| `POST /api/reset-faults` | `ResetFaultsResponse` | Unauthenticated demo-only global reset for `city_id` (`restore_auto_gate: bool = true`; pass `false` to set `gate_overridden=true` and disable auto pre-seeded gate). Increments `fault_version`. |
| `POST /api/assistant` | `AssistantResponse` | Gemini `v1/interactions` (`store: false`, multi-key failover) with 4 allowlisted UI tools or instant `local_fallback`. PII rejected HTTP `400` pre-dispatch. |
| `POST /api/assistant/tts` | `200 audio/wav` or `204` | Isolated `GEMINI_TTS_API_KEY` (`v1beta`, default voice `Kore`). `Cache-Control: no-store`. `204` returns `X-TTS-Fallback-Reason` for browser `speechSynthesis` fallback. |

### `POST /api/simulate` — Stateless `preview_blocked_corridor_ids`
- **Field:** `preview_blocked_corridor_ids: list[str] = []` (`max_length=5`).
- **Behavior:** Temporarily unions the supplied corridor IDs into the blocked set for **that request only** (Practice Preview). Never mutates `QuorumGuard`, never bumps `fault_version`, and bypasses `sim_cache`, `base_eval_cache`, `roi_cache`, `GLOBAL_FLOW_CACHE`, and pre-baked static presets.
- **Errors:** HTTP `400` if any corridor ID is unknown in `city_id`; HTTP `422` if more than `5` IDs are supplied.

### `POST /api/assistant` — Request & Response Contract
- **Request (`AssistantRequest`):** `{ message: str (1..240), city_id: str = "bengaluru", context: AssistantUiContext }`
  - `AssistantUiContext` (all optional non-PII live UI state): `query_kind`, `origin_ward`, `destination_id`, `policy_mode`, `gtfs_mode`, `severity_pct (0..50)`, `travel_mode`, `reachable_wards`, `total_wards`, `er_avg_min`, `corridors_cut`.
- **Response (`AssistantResponse`):**
  - `source`: `"gemini" | "local_fallback"`
  - `reply`: `str` (`1..400` chars)
  - `actions`: `list[AssistantAction]` (max `4` items; only allowlisted tools `set_route`, `set_conditions`, `reset_scenario`, `open_ui_action`)
  - `fallback_reason`: `"no_api_key" | "timeout" | "rate_limited" | "upstream_error" | "invalid_tool_output" | null`
  - `pii_stored_bytes`: `0` (literal invariant)
- **Status Codes:**
  - `200 OK` — Gemini response or graceful `local_fallback`.
  - `400 Bad Request` — PII (email/phone) detected by `scrub_or_reject_pii` **before** calling Gemini, or blank message after stripping control/format chars.
  - `404 Not Found` — Unknown `city_id`.
  - `422 Unprocessable Entity` — Request schema validation failure (e.g., `message` length `> 240`).
  - `429 Too Many Requests` — Global client-agnostic rate limit exceeded (`assistant`: `0.25 req/s`, burst `12`; includes `Retry-After`).

### `POST /api/assistant/tts` — Request & Response Contract
- **Request (`AssistantTtsRequest`):** `{ text: str (1..240), city_id?: str }`
- **Responses:**
  - `200 OK` — `Content-Type: audio/wav` (RIFF/WAVE passthrough or 24 kHz 16-bit mono PCM wrapped in a 44-byte WAV header, capped at `2 MiB`), `Cache-Control: no-store`, `X-TTS-Source: gemini`.
  - `204 No Content` — Empty body with `Cache-Control: no-store` and `X-TTS-Fallback-Reason: no_api_key | timeout | rate_limited | upstream_error | invalid_audio`. Client falls back to ranked browser `speechSynthesis`.
- **Status Codes:**
  - `400 Bad Request` — PII detected by `scrub_or_reject_pii` **before** calling Gemini, or empty text after normalization.
  - `422 Unprocessable Entity` — Request schema validation failure (e.g., `text` length `> 240`).
  - `429 Too Many Requests` — Global client-agnostic rate limit exceeded (`assistant_tts`: `0.2 req/s`, burst `8`; includes `Retry-After`).
- **Key Isolation:** Uses `GEMINI_TTS_API_KEY` exclusively (zero fallback to chat `GEMINI_API_KEY*`).

---

## 3. Frontend Integration Guardrails (Synced With `Maahi` & `tanishka`)
- **Fetch timeouts:** `>= 15000 ms` on `/api/base-map` & `/api/base-map/geojson`; `>= 8000 ms` on `/api/simulate`.
- **MapLibre smoothness:** Load `geojson_url` **once** with `promoteId: "id"` (or top-level `feature.id`) and update corridor colors via `setFeatureState()` — **never** call `setData()` on `14k+` features on slider/fault clicks. Put `routes_geojson` / `naive_routes_geojson` on separate tiny overlay sources.
- **No hardcoded IDs:** Read `dynamic_gate_tag` / `dynamic_gate_corridor_id` / `repairs` dynamically from `BaseMapResponse` (works identically on `synthetic_pilot` `S8_South_Underpass` and `bengaluru` `C_770_Kanakapura_Road`).
- **All `SIMULATED` badges visible:** Police `#A9F2`, ER Pre-Alert, Planning ROI Queue, and 5-Confirm Quorum must visibly display **`SIMULATED`**.
- **No `pmtiles`:** `has_pmtiles: false`.
