# Plan 3 of 4: Instant Working Backend, Real End-to-End Features & Honest Achievable Scope

> **Project:** Path Rakshak — `INCURSION 2027`, Track 5 (`SC-1`: Survival City)  
> **Team:** Team Shadow (`KIT's College of Engineering, Kolhapur`)  
> **Deadline:** **31 December 2026, 11:59 PM IST** (**Feature Freeze: 30 Dec 2026, 11:59 PM IST** — 24h demo/submission buffer)  
> **Plan 3 Budget:** **`3.5h` lean** (`MUST DO` only) · **`6.25h` nominal** (~`3.5–4.0h` elapsed with parallel workers, **recommended**) · **`8.5h` hard cap**  
> **Mindset:** Brutally honest engineering — **ZERO over-promising, ZERO fake caching tricks, ZERO vibe-coder shortcuts.** Every millisecond, byte, MB, and `file:line` in this blueprint was measured or read directly from disk on `27 Dec 2026`.  
> **Portability Guarantee:** 100% self-contained ("any-PC executable"). Any Antigravity agent on any Windows/macOS/Linux laptop with a clone of this repo can execute every step below with zero missing context.  
> **Status:** PLANNING BLUEPRINT ONLY — zero edits were made to `app/`, `docs/`, `README.md`, or `render.yaml`.

---

## Table of Contents

1. [Context Capsule (For Any PC / Any Antigravity)](#1-context-capsule-for-any-pc--any-antigravity)
2. [Real Latency, Payload & Memory Bottleneck Audit (`file:line` Verified)](#2-real-latency-payload--memory-bottleneck-audit-fileline-verified)
3. [End-to-End Feature Completeness Matrix](#3-end-to-end-feature-completeness-matrix)
4. [Honest Scope Cut Line (`31 Dec 2026, 11:59 PM IST`)](#4-honest-scope-cut-line-31-dec-2026-1159-pm-ist)
5. [Exact Debate Log (Sub-Agent Disagreements & Final Engineering Calls)](#5-exact-debate-log-sub-agent-disagreements--final-engineering-calls)
6. [Exact Agentic Execution Team Design](#6-exact-agentic-execution-team-design)
7. [BIG Visual Mermaid Diagrams](#7-big-visual-mermaid-diagrams)
8. [Step-by-Step Portable Execution Roadmap (Any-PC Instructions)](#8-step-by-step-portable-execution-roadmap-any-pc-instructions)
9. [Copy-Paste Execution Prompt](#9-copy-paste-execution-prompt)
10. [Anti-Bloat / Anti-Over-Engineering "Do NOT Do" List & Failure Contingencies](#10-anti-bloat--anti-over-engineering-do-not-do-list--failure-contingencies)

---

## 1. Context Capsule (For Any PC / Any Antigravity)

### 1.1 Verified Local Baseline (Measured 27 Dec 2026 via Exact-Schema Profiler)
- **Active Baked Cities (`app/data/cities_manifest.json`):**
  - `synthetic_pilot`: `6` wards, `31` nodes, `98` directed edges, `49` corridors (`city_csr.bin` = `5,286 B`, `base_map.geojson` = `20,998 B` raw / `2,184 B` `.gz`, `city_graph.sqlite` = `172,032 B`).
  - `bengaluru`: `20` demand zones, `10,510` nodes, `28,169` directed edges, `14,376` corridors (`city_csr.bin` = `1,520,739 B`, `base_map.geojson` = `5,917,753 B` raw / `320,768 B` `.gz`, `city_graph.sqlite` = `8,118,272 B`).
- **CRITICAL Disk Reality Check (`preset_sweeps` SQLite):** Both `synthetic_pilot` (`107` rows) and `bengaluru` (`106` rows) store **`{"kpi_only": true, ...}`** inside `preset_sweeps.payload_json`. Therefore `fetch_preset_sweep` (`app/backend/data_store.py:597-615`, which rejects `kpi_only` rows at `:613`) **cannot** serve full `/api/simulate` responses without either pre-baked sidecar preset JSON or runtime pre-serialized byte caching!
- **Baseline Test Suite & Contracts:** `35/35` passing (`python -m unittest discover -s app/tests -v`: `9` `test_api` + `10` `test_csr_parity` + `13` `TestQuorumGuard` + `3` `TestDataStore`), **`213/213` exact `0.00`-delta parity** (`107` pilot + `106` Bengaluru).
- **Runtime Stack (`app/backend/requirements.txt`):** **4 lines only** (`fastapi`, `pydantic`, `uvicorn[standard]` / `uvicorn` platform-split). Zero heavy GIS deps (`numpy`, `scipy`, `pandas`, `osmnx`, `geopandas`, `shapely`).
- **Render Free Tier Verified Limits (Official `render.com` docs):**
  - **RAM:** `512 MB` hard cap. **CPU:** `0.1` shared/throttled CPU.
  - **Instance Hours:** `750` free hrs/mo per workspace. **Outbound Bandwidth:** `5 GB/mo` (Hobby workspace; raw Bengaluru `base_map.geojson` drains `~844` hits vs gzipped `321 KB` = `~15,500` hits!).
  - **Idle Spin-Down:** Sleeps after **`15 min`** zero inbound HTTP/WS traffic; ephemeral filesystem wiped on restart (resets RAM-only `QuorumGuard` cleanly).
  - **Cold Start:** **`20 s` to `>1 min`** with Render interstitial page. **Proxy Timeout:** keep all HTTP responses well under **`~30 s`** (note: Render ignores Dockerfile `HEALTHCHECK` and uses `healthCheckPath: /health` in root `render.yaml:16`).
  - **Build Minutes:** `~500 min/mo` — keep Docker rebuilds disciplined before Dec 31!

### 1.2 Alignment With Plan 1 & Plan 2 (Wave Sequence & Zero Collision)
- **Strict Execution Order:** `Plan 1` (Code Quality / CI / Hygiene, `plans/01_CODE_QUALITY_AND_GITHUB_PLAN.md`) → `Plan 2` (Human-First UX / Hook / Mobile, `plans/02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md`) → **`Plan 3`** (this blueprint: Instant Backend, E2E Reliability Fixes, Render Free Tier Hardening & Honest Ship Scope).
- **Note on Overlapping Files:** Plan 1 touches `app/frontend/src/api/client.ts` (mock split + double `splitBaseGeoJson` fix) and `MapCanvas.tsx` (hook deps + `removeFeatureState`). Plan 2 owns UI copy, hero card, mobile layout, and `ControlPanel.tsx` / `AppShell.tsx` / `LandingPage.tsx`. **Plan 3 executes AFTER `plan1-complete-green` and Plan 2's commit freeze**, applying only **minimal surgical diffs** to backend + P0 E2E bug fixes, with disjoint new files (`rate_limit.py`, `exportSnapshot.ts`, `test_render_budgets.py`, `scripts/measure_budgets.py`, `scripts/smoke_live_url.py`, `docs/DEPLOYMENT_RENDER.md`).

### 1.3 Sacred Invariants — MUST NEVER BREAK
1. **`PRCSR001` Binary Contract Frozen:** Never modify `app/backend/data_store.py:19-22, 61-152`, `app/baker/bake_graph.py:205`, or `app/data/**` (`5,286 B` pilot / `1,520,739 B` Bengaluru SHA-256 locked). Keep `app/baker/csr_compact.py` (`PRCSR002`) dormant on disk!
2. **`213/213` Exact `0.00`-Delta Parity:** Do **NOT** reorder floating-point math or change default `step_schedule="classic"` in `app/backend/csr_solver.py:706-1089` (`evaluate_city_msa`).
3. **`0B PII` & Ephemeral Quorum Guard:** `pii_stored_bytes: Literal[0] = 0` everywhere (`models.py:60,85,109,123,427`), NFKC + regex scrubber intact, **NO IP addresses stored or logged even in the rate limiter!**
4. **Zero Heavy GIS/Scientific Deps in Runtime:** Never add `numpy`, `scipy`, `pandas`, `osmnx`, `geopandas`, or `shapely` to `app/backend/requirements.txt` or import them in `app/backend/` (AST-enforced in `test_api.py:21` & `test_quorum.py:33`).
5. **Backward-Compatible Default Contract:** Keep default `POST /api/simulate` returning `"full"` `SimulateResponse` (`corridor_states`, `disrupted_geojson`, `benchmark_rows` intact) so `api.generated.ts`, Plan 2, and all `35/35` existing tests pass untouched. Sparse wire mode is **strictly opt-in** (`?sparse=1`).
6. **GitHub Privacy:** Keep `origin` **PRIVATE** until official Round 2 submission.
7. **Defensive Guards Intact:** Preserve `_StrictGZipMiddleware`, `_accepts_gzip` (`gzip;q=0` & `NaN` safe), and `candidate.is_relative_to(dist_root)` (`main.py:958`).

---

## 2. Real Latency, Payload & Memory Bottleneck Audit (`file:line` Verified)

### 2.1 Measured Baseline → Projected After (Local Dev Machine, `27 Dec 2026`)
*(Measured via Python `TestClient` with `Accept-Encoding: gzip` on `e:\atharva\INCURSION_2027` — `import_ms = 799.3 ms`, `lifespan_boot_ms = 98.0 ms`, `rss_after_boot = 49.02 MB (win32_WorkingSetSize)`. Note: Render `0.1 CPU` adds a **~5–15× CPU multiplier** on live solves — flagged honestly below!)*

| Endpoint / Metric | City | Measured **NOW** (Wall ms) | Decoded Bytes | Wire Gzip Bytes | RSS MB | Exact Bottleneck (`file:line`) | Projected **AFTER** (Phase 1+2) |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `GET /health` | pilot | **`14.0 ms`** | `777 B` | — | `49.4` | Startup `benchmark_50k_csr_ms` fights CPU `0.25s` post-boot (`main.py:122-147`) | **`<10 ms`** (`PR_STARTUP_BENCHMARK=0`) |
| `GET /api/cities` | both | **`6.9 ms`** | `484 B` | — | `49.4` | `load_manifest` opens SQLite per city just for `baked_at_iso` (`data_store.py:635-654`) | **`<5 ms`** |
| `GET /api/base-map` | `synthetic_pilot` | **`5.9 ms`** | `22,321 B` | `2,651 B` | `49.6` | Rebuilds dicts + Pydantic every call (`main.py:367-425`) | **`<3 ms`**, `304` ETag |
| `GET /api/base-map/geojson` | `synthetic_pilot` | **`13.1 ms`** | `20,998 B` | `2,184 B` | `49.8` | Already pre-gzipped `FileResponse` (`.is_file()` + double `Accept-Encoding` parse) | **`<5 ms`**, `2,184 B` |
| `POST /api/simulate` `preset_448` (cold) | `synthetic_pilot` | **`24.6 ms`** | `56,134 B` | `5,078 B` | `50.5` | `benchmark_rows` = **`38,428 B` (`68.5%`!)**; `preset_cache` dead code | **`<10 ms`** (pre-warmed) / **`~2 KB` gz** (`?sparse=1`) |
| `POST /api/simulate` `preset_448` (warm LRU) | `synthetic_pilot` | **`9.8 ms`** | `56,127 B` | `5,075 B` | `50.7` | Pydantic re-serialization + `gz9` on cache hit (`main.py:526-530`) | **`<3 ms`** (cached bytes) |
| `POST /api/simulate` `custom_od` / `nearest_er` | `synthetic_pilot` | **`10.9–12.4 ms`** | `~56 KB` | `~5 KB` | `51.7` | Re-runs `_prepare_active_reverse_csr` twice (`main.py:651-690`) | **`<8 ms`** |
| `GET /api/base-map` | **`bengaluru`** | **`982.1 ms`** | **`5,030,270 B` (`5.03 MB`!)** | `159,008 B` | `94.3` | **Rebuilds 14,376 dicts + Pydantic validation + `gz9` every hit (`main.py:367-425`)!** | **`<15 ms`** cached bytes + `ETag`/`304` |
| `GET /api/base-map/geojson` | **`bengaluru`** | **`21.9 ms`** | `5,917,753 B` | `320,768 B` | `101.3` | Already optimal pre-gzipped sidecar! (`main.py:439-466`) | **`<15 ms`**, `320,768 B` (stays cached `max-age=3600`) |
| `POST /api/simulate` `preset_0` (cold) | **`bengaluru`** | **`620.0 ms`** | `2,245,001 B` | `67,520 B` | `132.0` | Live solve + 14,376 `corridor_states` + `gz9` | **`<15 ms`** (pre-baked sidecar) / `<30 KB` gz |
| `POST /api/simulate` `preset_448` (cold) | **`bengaluru`** | **`1,385.9 ms`** | **`3,474,175 B` (`3.47 MB`!)** | **`166,968 B`** (`gz9`) | `172.0` | Live MSA + ROI + `cs=2.19 MB` + `disrupted=1.22 MB` + `bench=38 KB` + `gz9` | **`<15 ms`** (sidecar) · **`32.7–34.4 KB` gz** (`?sparse=1`) |
| `POST /api/simulate` `preset_448` (warm LRU) | **`bengaluru`** | **`131.8 ms`** | **`3,474,166 B`** | **`166,965 B`** | `176.9` | **100% wasted Pydantic re-dump + `gz9` on cache hit (`main.py:526-530, 169`)!** | **`<10 ms`** (cached bytes) · **`32.7 KB` gz** (`?sparse=1`) |
| `POST /api/simulate` `slider_33` (live) | **`bengaluru`** | **`1,430.8 ms`** | `3,216,624 B` | `147,766 B` | `181.3` | Live 4-iter MSA + ROI + `3.22 MB` Pydantic + `gz9` | **`~450–700 ms`** local (`~2.5–6 s` Render 0.1 CPU) + **`~28 KB` gz** |
| `POST /api/simulate` `slider_33` (warm LRU) | **`bengaluru`** | **`131.8 ms`** | `3,216,615 B` | `147,763 B` | `182.7` | Same `response_model` + `gz9` re-compression wall | **`<10 ms`** (cached bytes) |
| `POST /api/simulate` `custom_od` / `custom_od_poi` | **`bengaluru`** | **`341.4–357.2 ms`** | `3,473,344 B` | `166,801 B` | `188.5` | `~132 ms` serialization wall + **2× redundant `_prepare_active_reverse_csr` (`main.py:651-690`)** | **`<150–220 ms`** (warm base eval) · **`<35 KB` gz** |
| `POST /api/simulate` `nearest_er` | **`bengaluru`** | **`274.2 ms`** | `3,469,926 B` | `166,482 B` | `188.6` | Same `~132 ms` serialization + redundant CSR rebuild | **`<120–180 ms`** (warm base eval) · **`<35 KB` gz** |
| `POST /api/simulate` `repair_preview` | **`bengaluru`** | **`1,892.0 ms`** | `3,471,884 B` | `166,582 B` | `188.6` | Re-runs full ROI (and buggily drops `top3`!) + `gz9` | **`~600–900 ms`** local (reuses baseline ROI!) · **`<35 KB` gz** |
| `POST /api/simulate` `safe_lit_448` / `step_free_448` | **`bengaluru`** | **`1,528–1,772 ms`** | `3,474,179 B` | `166,965 B` | `192.7` | Live MSA + ROI + `gz9` + full payload | **`~600–900 ms`** local + **`<35 KB` gz** |
| `POST /api/simulate` `road_only_448` | **`bengaluru`** | **`1,146.7 ms`** | `3,468,709 B` | `165,340 B` | **`193.3`** | Full payload + Pydantic cache bloat | **`~500–750 ms`** local + **`<35 KB` gz** |
| Switch `bengaluru → synthetic_pilot` | pilot | **`73.3 ms`** | — | — | `122.1` | Synchronous `gc.collect()` under `_lock` (`data_store.py:707`) + full cache wipe | **`<25 ms`** (no lock GC stall) |
| `POST /api/report-fault` / `reset-faults` | `bengaluru` | **`29.2 / 5.9 ms`** | `632 / 242 B` | — | — | Unconditionally wipes equilibrium caches even on dup nonce / report #1! (`main.py:933,944`) | **`<10 ms`**, **zero spurious cache wipe!** |

> **Honest Wire-Size Measurement (`bengaluru` `44.8%` `POST /api/simulate`):**
>
> | Payload Mode | Raw JSON Bytes | `gz4` Wire Bytes | `gz6` Wire Bytes | `gz9` Wire Bytes | Notes |
> | --- | ---: | ---: | ---: | ---: | --- |
> | **`FULL`** *(current default)* | `3,474,175 B` | `193,703 B` | `175,755 B` | `166,969 B` | `corridor_states` = **`2,189,774 B` (`63.0%`)**, `disrupted_geojson` = **`1,222,918 B` (`35.2%`)**, `benchmark_rows` = `37,994 B` |
> | **`SPARSE_A`** *(DECIDED `?sparse=1`!)* | **`896,594 B`** (`-74.2%`) | **`34,390 B`** | **`32,705 B`** | — | Keeps exact `corridor_states` dict shape (only `5,643` non-default entries); drops duplicate `disrupted_geojson` + static `benchmark_rows` |
> | **`SPARSE_B`** *(post-Round-2 ref)* | `181,763 B` (`-94.8%`) | `31,525 B` | `29,934 B` | — | Columnar `corridor_deltas` arrays (`cut=4,751`, `load=891`, `act=35`, `naive=9`, `q=1`) — bigger client diff; deferred |
> | **`SPARSE_C`** *(drop geojson/bench only)* | `2,213,224 B` | `76,653 B` | — | — | Still forces JS to parse 14,376 entries |

### 2.2 Complete Verified Bottleneck Index (`file:line`)
1. **Dead `preset_cache` + `kpi_only` SQLite reality:** `data_store.py:597-615` (`fetch_preset_sweep`) is never imported in `main.py`, and both cities' SQLite `preset_sweeps` rows store `{"kpi_only": true}` (rejected at `:613`).
2. **Cache-hit serialization + `compresslevel=9` wall:** `main.py:526-530` returns `cached.model_copy(...)` through `response_model=SimulateResponse` (`:469`), re-validating & serializing `14,376` objects via stdlib `json`, then `_StrictGZipMiddleware` (`main.py:169`) uses Starlette's slow default **`compresslevel=9`** on **every** hit (`131.8 ms` wasted!). `elapsed_ms` (`:528, 857`) is captured *before* serialization/gzip, hiding true latency in `Server-Timing`.
3. **Unoptimized `/api/base-map` (`982.1 ms` on Bengaluru!):** `main.py:367-425` rebuilds `14,376` `corridors_out` dicts + Pydantic validation + `gz9` on every request with **no byte cache and no `ETag`/`304`**.
4. **Startup 50k benchmark steals 0.1 CPU & inflates Linux peak `ru_maxrss`:** `main.py:122-147` waits only `0.25 s` before running `benchmark_50k_csr_ms(trials=5)` (`7` Dijkstras at `csr_solver.py:1610`). On Linux, `ru_maxrss` (`csr_solver.py:1551`) permanently records lifetime peak RSS!
5. **Fragmented tiny LRU cache:** `config.py:39, 41` caps large-graph LRU at `2` entries, and `main.py:507-524` includes `origin_ward`, `destination_id`, `police_opt_in`, and `compare_naive_gps` in `city_sweep` keys — toggling police duplicates a full `3.47 MB` response and evicts valid solves!
6. **Redundant CSR rebuilds & edge scans:**
   - `main.py:741-747` & `csr_solver.py:172-181, 1140` ignore precomputed `ctx.repair_edges_by_idx` (`data_store.py:548-552`).
   - `main.py:651-690` passes `active_state=None` to `solve_custom_od`, triggering `_prepare_active_reverse_csr` **twice** (`csr_solver.py:438-450`).
   - `csr_solver.py:621, 657` rebuilds active CSR up to `2×` inside `_classify_isolate_reasons`.
   - `csr_solver.py:1237, 1260-1262` rebuilds base active CSR inside `rank_repair_roi`; `_ROI_LOCK` (`main.py:609-631`) is **not** held across `rank_repair_roi` (duplicate concurrent solves!).
7. **Memory & load-time waste (`193.3 MB` peak measured):**
   - `data_store.py:458-493` calls `json.loads` on all `14,376` geometries eagerly on load.
   - `data_store.py:344, 355, 422, 433` retains unused `idx_to_node_id` and `edge_eids` arrays.
   - `csr_solver.py:261-264` uses Python `list[float]` instead of `array("d")` (`~4×` RAM bloat per array; identical IEEE-754 doubles → `0.00` parity delta!).
   - `data_store.py:66-126` reads full `city_csr.bin` into `raw: bytes` before copying (`~2×` peak load RAM).
   - `data_store.py:707` runs synchronous `gc.collect()` **while holding `self._lock`**.
8. **Spurious cache invalidation on harmless fault reports:** `main.py:933, 944` unconditionally calls `_invalidate_city_caches` even when confirmation #1 (`CLEAR → UNVERIFIED_LOGGED`) or a duplicate nonce (`quorum_guard.py:244`) changes **zero** blocked/caution topology!
9. **Pointless sort of all unlit corridors:** `overlays.py:206-215, 227-236` collects and sorts every unlit corridor in ascending `ci` order (already sorted!) just to slice `[:15]`.
10. **Computed-but-dropped diagnostics:** `csr_solver.py:863-878, 1074-1076` computes `relative_gap` on every solve and `main.py` drops it before `SimulateResponse`; `csr_solver.py:720` supports `step_schedule="mswa"` but `main.py` never exposes it.
11. **Minor noisy production log:** `config.py:69-79` prints `ERROR: PR_CORS_ORIGINS is unset on Render` even on canonical single-origin Docker where CORS is unnecessary!

---

## 3. End-to-End Feature Completeness Matrix

*(Every user-facing feature traced `UI → AppContext.tsx → client.ts → FastAPI main.py → solver/quorum/overlays → response → UI render`.)*

| # | Feature | Status | Exact Verified Bug / Gap (`file:line`) | Minimal Surgical Fix |
| ---: | --- | --- | --- | --- |
| 1 | **Landing Hero & Deep Links** | **PARTIAL** | `LandingPage.tsx:7-13, 134-149` passes free-text defaults with no city param; `RecoveryConsolePage.tsx:44-47, 63-70` uses ambiguous `.includes()` and silently drops unmatched `?from`/`?to`; `App.tsx:69-72` eagerly runs `refreshAll()` + `runSimulation()` while sitting on `/`. | Handled visually by Plan 2's 0-ms hero toggle + friendly banner; Plan 3 defers eager `/api/simulate` on `/` until `/console` or adds clean unmatched-param message. |
| 2 | **Whole City / My Trip / Nearest Hospital** | **EDGE-BUG (P0)** | `ControlPanel.tsx:93-95` leaves `destinationId=null` if `pois` unloaded → `main.py:304-308` returns **HTTP 404**! Controlled `<select>` (`:139-171`) shows `pois[0]` while state is `null`. `travel_min` from `routes_geojson` never rendered; `custom_od`/`nearest_er` returns empty `top3`/`pruned` (`main.py:608-645`). `mockData.ts:669-1005` ignores `query_kind`/`destination_id`. | Auto-pick `pois[0].poi_id` in effect + add `<option value="">Select...</option>` + guard `AppContext.tsx:222` against `custom_od` w/ `null` dest. Display OD `travel_min` + reuse cached `roi`. |
| 3 | **`0 / 10.3 / 27.6 / 44.8%` Presets & Slider** | **PARTIAL** | Bengaluru realized road+bridge cut plateaus at **`35.35%`** at `44.8%` (flyovers shielded) — undisclosed in UI (`ControlPanel.tsx:249-251`). `mockData.ts:678-688` flips dynamic gate at `40%` instead of `27.6%` (`config.py:57-58`). `AppContext.tsx:85-86, 304-305` never clears `previewRepairId` when slider drags! | Show realized `%` (`corridors_cut / corridors_total`) + honest flyover-shield note for Bengaluru; align mock thresholds to `10.3` / `27.6`; clear `previewRepairId` on severity change. |
| 4 | **Safe at Night + `SIMULATED #A9F2` Patrol** | **PARTIAL** | No MapLibre highlight layer for `policeOverlay.corridor_segment` (`MapCanvas.tsx:516-532`). `WomenSafetyPage.tsx:23-24` ignores `dark_corridors_in_city` route-aware sort (`overlays.py:217-236`). `overlays.py:240-242` assigns patrol even if `on_active_route=false`. Mock Bengaluru has all `lit: true` yet assigns patrol to `C_770_Kanakapura_Road` (`mockData.ts:155, 933-934`). | Highlight active patrol corridor on MapLibre; read `overlays.police_dispatch.dark_corridors_in_city` on `WomenSafetyPage`; add honest `(off-route watch)` label if unrouted; fix mock Bengaluru `lit: false` sample. |
| 5 | **Wheelchair / No Stairs (`step_free`)** | **PARTIAL** | `csr_solver.py:596-682` computes `isolate_reason` (`physical_cut` / `accessibility_barrier` / `dark_only`) returned at `main.py:805`, **never rendered anywhere in UI!** `RouteStepsDrawer.tsx:68, 95-100` omits **`step_source`** badge (Bengaluru has only `0.78%` OSM `step_free` tags!). | Render `isolate_reason` plain-language chip on isolated ward cards & add `step_source` badge in `RouteStepsDrawer` (`City data` / `Map tag` / `Best guess`). |
| 6 | **Transit Feed Modes (`full_gtfs` / `osm_bus_fallback` / `road_only`)** | **PARTIAL** | Live solver works accurately. `ControlPanel.tsx:259-270` ignores `has_full_gtfs`. `mockData.ts:681, 798, 916-924` keeps KPIs and bus names identical on `road_only`! `MapCanvas.tsx:167-177` doesn't dim bus corridors on `road_only`. | Dim bus lines in `MapCanvas` on `road_only`; respect `has_full_gtfs`; make mock drop bus links + KPIs honestly on `road_only`. |
| 7 | **Top-3 Repairs + Preview Repair + Pruning Log** | **EDGE-BUG (P0 TRAP!)** | **CRITICAL DEMO TRAP (`main.py:556-625` + `csr_solver.py:1476-1478` + `MapCanvas.tsx:592`):** Clicking `Preview Repair` solves `active_res` *with* `REP_1` restored, then calls `rank_repair_roi` *without* `restored_repair_idxs` → every candidate shows `<=0` gain → `top3` becomes **`[]`** → **`MapCanvas.tsx:592` (`{topRoi && ...}`) unmounts the entire card AND undo button, trapping the user!** Also `PlannerRoiPage.tsx:42` prints ambiguous `Wards: +1` (looks like +1 isolated!). | Reuse **un-repaired baseline `roi`** keyed without `restored_repair_idxs` in `main.py:554-633`, **AND** render fallback `"Exit Repair Preview"` button whenever `previewRepairId !== null` even if `topRoi` is absent! Fix wording to `"Wards reconnected"` + signed delta. |
| 8 | **Report Hazard + 5-Confirm + PII 400 + Burst + Reset** | **EDGE-BUG (P1)** | `InjectFaultModal.tsx:15-28, 325` blocks standard emails/phones client-side so judges can't trigger live NFKC HTTP 400 easily. **5 mock-vs-live drifts (`client.ts:248-391`):** pre-seeds 3/5 fault, sets `gateOverridden=true` on submit, downgrades `quorum_threshold`, **zero PII check**, and `reset(restoreAutoGate=true)` re-seeds 3/5 fault! `FaultGuardPage.tsx:20` hardcodes `corridors[0]` (no selector) & hides `notes` (`:149-160`). | Align mock store 1:1 with `quorum_guard.py` (start empty, lock threshold, no `gateOverridden` flip, clear all on reset, matching PII check throwing HTTP 400). Add soft warning or `"Test Backend 400"` path + corridor selector + `notes` display on `FaultGuardPage`. |
| 9 | **Benchmarks Page + `relative_gap` + `MSWA` + 50k Bench** | **PARTIAL** | `relative_gap` computed in `csr_solver.py:863-877, 1074` & dropped before `SimulateResponse`/UI. `step_schedule="mswa"` unreachable from API/UI. `health.benchmark_50k_ms` stays `—` (single mount fetch; `PR_STARTUP_BENCHMARK=0` on Render means explicit trigger!). `BenchmarksPage.tsx:44-63` omits `gtfs_mode`/`repair_id`/`use_crowding` (duplicate-looking rows!). `mockData.ts:1003` leaks pilot benchmarks into Bengaluru! | Add `gtfs_mode`/`repair_id`/`use_crowding` columns to `BenchmarksPage`; surface `relative_gap` in additive optional `SolverConfigEcho` field (only if doing additive contract slice); provide on-demand `"Run 50k Bench"` button or honest note when disabled on Render Free Tier. |
| 10 | **City Switch (`synthetic_pilot ↔ bengaluru`) & Races** | **EDGE-BUG (P0)** | `AppContext.tsx:136-149` clears `simulation`/`baseGeoJson` **but forgets `setBaseMap(null)`** → submitting a fault during switch sends **new `cityId` + old `corridor_id` → HTTP 404**! Also doesn't close `faultModalOpen`, hardcodes `setOriginWard("W1")`, and `/api/health` races 1-city RAM eviction (`main.py:337-338`). | Add `setBaseMap(null)` and `setFaultModalOpen(false)` in `setCityId`; reset `originWard` safely once new `baseMap` loads; debounce city switch cleanly. |
| 11 | **Offline Mode / `forceMock` / Error Handling / Polling** | **EDGE-BUG (P1)** | `AppShell.tsx:134` **`Retry` calls `refreshAll()` WITHOUT `runSimulation()`** → banner clears while KPIs/routes stay stuck on stale mock data! `SettingsPage.tsx:124-127` has stale-closure double-fetch on URL apply. `client.ts:418, 438, 461, 511` swallows HTTP 404/500 silently into mock. Zero health polling; `forceMock`/`apiBaseUrl` lost on reload. | Call `runSimulation()` on `Retry` & mock→live transition; fix `SettingsPage` double-fetch; re-fetch GeoJSON when exiting mock; surface real HTTP status banner (separate from unreachable network offline mode). |
| 12 | **Export JSON / CSV Snapshot** | **MISSING** | Zero export endpoints or client download/copy actions anywhere. | Add **pure client-side `Blob` exporter** (`src/utils/exportSnapshot.ts`): JSON + CSV of KPIs, Top-3 ROI repairs, active faults, `0B PII` + `SIMULATED` watermark! Works offline too, zero backend bloat! |
| 13 | **Edge Click Popover & `RouteStepsDrawer`** | **EDGE-BUG (P1)** | `EdgeClickPopover.tsx:69` **fabricates `0.85×`** (`state?.load_ratio ?? 0.85`) when absent! Line `:75` hardcodes `/5`; hides `status`; lacks `Escape`; overlaps right stack. `RouteStepsDrawer.tsx:62-65` shows misleading empty message on same-ward/unreachable 0-edge OD; omits `step_source`; overlaps popover (`zIndex: 40` vs `30`). | Render `"—"` instead of fake `0.85×`; read dynamic `quorum_threshold`; show `status` badge + `Escape` key; close popover when drawer opens; distinguish `!simulation`, same-ward, and unreachable paths; show `step_source`. |

---

## 4. Honest Scope Cut Line (`31 Dec 2026, 11:59 PM IST`)

*(Total team budget ahead of **30 Dec 2026, 11:59 PM IST** feature freeze: Plan 1 `4–5.5h` + Plan 2 `16–18h lean / 26–30h nominal (~10–12h parallel)` + Plan 3 `3.5h lean / 6.25h nominal (~3.5–4.0h parallel)` + **24h Dec 31 demo & upload buffer**.)*

| Item | Tier | Explicit Verdict & Brutally Honest Engineering Rationale | Est. Effort | Risk if Done / Skipped |
| --- | --- | --- | ---: | --- |
| **Fix 3 P0 E2E Traps** *(Repair Preview trap, `setCityId` stale `baseMap` 404, `custom_od` null dest 404)* | **MUST DO** | Literally prevents live judge crashes/dead-ends during Round 2 demo! | `1.0h` | Fatal if skipped |
| **Pre-Serialized `(raw, gz4)` Byte Cache + `compresslevel=4` + Cached `/api/base-map` + `ETag`/`304`** | **MUST DO** | Turns Bengaluru `lru_cache` hit from **`131.8 ms → <10 ms`** and `/api/base-map` from **`982.1 ms → <15 ms`** with **zero schema/contract changes!** | `1.25h` | Very low risk, massive UX win |
| **Opt-in `?sparse=1` (`SPARSE_A`) Wire Mode** *(keep default `"full"`!)* | **MUST DO** | Shrinks Bengaluru `/api/simulate` from **`3.47 MB` raw / `167 KB` gz9 → `897 KB` raw / `32.7–34.4 KB` gz** (`-80%` wire, **4.6× under `150 KB` budget!**) with **10-line client hydration** and zero breaking changes! | `1.0h` | Low risk; default stays `"full"` |
| **Disable Startup 50k Bench on Render (`PR_STARTUP_BENCHMARK=0`) + Single-Origin CORS `INFO` Log** | **MUST DO** | Stops `7` Dijkstras from fighting `0.1 CPU` and permanently spiking Linux `ru_maxrss` right on cold boot; cleans false-alarm `ERROR:` log. | `0.25h` | Zero risk |
| **Pure-Stdlib IP-Free Rate Limiter + Solve Semaphore (`app/backend/rate_limit.py`)** | **MUST DO** | Protects `512 MB` / `0.1 CPU` against accidental judge tab storms (`429`/`503` + `Retry-After`) **with ZERO IP storage (`0B PII` intact!)**. | `1.0h` | Zero PII risk, protects live demo |
| **Solver & RAM Quick Wins** *(reuse `repair_edges_by_idx`, pass `active_state` in `custom_od`, `array("d")` eval arrays, lazy geometry parse, drop unused `idx_to_node_id`/`edge_eids`, topology-keyed fault invalidation, drop `dark_other` sort, ROI single-flight lock, `gc.collect()` outside lock)* | **MUST DO** | Cuts `custom_od`/`nearest_er` **`~274–357 ms → <150–220 ms`**, eliminates redundant cache wipes on spam nonces, and drops steady-state Bengaluru RSS **`193 MB → ~95–135 MB`**! | `1.5h` | Low risk — gated by `213/213` exact `0.00` parity! |
| **Fix P1 Honesty Bugs** *(fake `0.85×` load ratio, `Retry` missing `runSimulation`, `Settings` double-fetch, mock-vs-live quorum parity, `Benchmarks` columns, `step_source` badge, `isolate_reason` chip)* | **MUST DO** | Zero fake numbers, zero stale-mock confusion during live demos! | `1.5h` | Low risk |
| **Render Spin-Down Honesty Docs + No 24/7 Ping Bot Policy** | **MUST DO** | TOS-clean, honest disclosure of `15 min` spin-down, ephemeral quorum reset, and `PR_ALLOW_DEMO_BURST="1"`. Manual wake 2 min before demo/video. | `0.5h` | Zero risk |
| **Pre-Baked 4 Bengaluru `SPARSE_A` Disk Preset Sidecars (`~132 KB` total)** | **HIGH-ROI** | Makes even the **very first cold click** on Bengaluru `0 / 10.3 / 27.6 / 44.8%` return in **`<15 ms`** with `~0 MB` RAM spike (falls back cleanly to live solver if `!quorum.is_pristine`). | `0.75h` | Optional; low risk |
| **Client-Side JSON/CSV Snapshot Exporter (`src/utils/exportSnapshot.ts`)** | **HIGH-ROI** | Pure client `Blob` download (KPIs, Top-3 ROI, active faults, `0B PII` + `SIMULATED` watermark) + Copy JSON on Night Safety page. Zero backend/RAM impact! | `1.0h` | Cut first if tight on Dec 30 |
| **Additive `relative_gap` + Opt-In `step_schedule="mswa"` Toggle (`classic` stays default!)** | **HIGH-ROI** | Surfaces already-computed `relative_gap` & exposes `mswa` inside `/benchmarks` Engineer View without touching `213/213` `classic` parity! Requires running `export_openapi.py` + `check_openapi_sync.py`. | `0.75h` | Skip if freezing `openapi.json` strictly |
| **`PRCSR002` (`app/baker/csr_compact.py`)** | **CUT** | **Keep dormant on disk!** Saves only `~985 KB` disk (`1.52 MB → 535 KB`), **0 ms** runtime win, huge regression risk (tests lock `5,286` / `1,520,739` B). Cite honestly as verified `-64.82%` post-Round-2 opt-in! | `0h` | High risk if touched |
| **`Pune` City #3 (`config_cities.json:21-29`)** | **CUT** | Real Bengaluru (`14,376` corridors) + `synthetic_pilot` beats a rushed half-verified 3rd city. Baking Pune takes `8–16h+` + `+15 MB` repo/Docker/RAM bloat. List as roadmap config. | `0h` | Severe deadline/quality risk |
| **Raw OSM `sidewalk` Tag Re-Bake** | **CUT** | Only `0.78%` explicit Bengaluru OSM `step_free` tags exist. Re-baking breaks SHA-256 locks & `213/213` parity. **Disclose honestly** via `Best guess` / `highway_proxy` chips instead! | `0h` | Breaks parity locks |
| **Drop `benchmark_rows` From Default `/api/simulate` (`FULL` mode)** | **CUT (Use `?sparse=1`)** | `test_api.py:179` asserts `benchmark_rows` present in default response! Default stays `"full"`; `?sparse=1` drops it automatically (`-38 KB` raw!). | `0h` | Zero contract break |
| **`24/7` External Keep-Alive Ping Bot (UptimeRobot / Cron)** | **CUT (Ethical/TOS)** | Consumes `~720 / 750` free hrs/mo, defeats Render's free-tier idle design, brittle & gray-area. Use 0-ms hero snapshot + `"Waking free server…"` UX + manual wake 2 min before judging! | `0h` | Clean TOS compliance |
| **Vercel Split Frontend Deploy** | **CUT (Fallback Only)** | Single-origin Render Docker = zero CORS, 1 URL, zero drift. Document Vercel split *only* as backup if Render's wake-up interstitial hurts dry runs. | `0h` | Adds 2nd platform risk |
| **Adding `orjson` to `requirements.txt`** | **DEFER (Optional)** | Pre-serialized `(raw, gz4)` byte cache already removes JSON encoding from `95%+` of requests with **zero new deps**! Only add `orjson` if cold cache-miss serialization exceeds `40 ms` after `?sparse=1`. | `0h` | Keeps `requirements.txt` at 4 lines |

---

## 5. Exact Debate Log (Sub-Agent Disagreements & Final Engineering Calls)

| # | Contested Engineering Decision | Sub-Agent Tension | **Final Call & Hard Evidence** |
| ---: | --- | --- | --- |
| **1** | **Sparse `/api/simulate` payload vs backward compatibility (`api.generated.ts` / Plan 2 / `35` tests)** | SA-1 showed `<150 KB` on Bengaluru is **impossible** in full mode (`167 KB gz9` / `194 KB gz4`). SA-3 warned against breaking frozen `openapi.json` & `test_api.py:179`. | **OPT-IN `?sparse=1` USING `SPARSE_A`, DEFAULT STAYS `"full"`!** We measured `SPARSE_A` = **`34,390 B gz4` (`32,705 B gz6`)** — **4.6× below `150 KB`**, keeping the exact `corridor_states` dict shape (10-line client hydration, zero component edits!) while `SPARSE_B` (`181 KB` raw) is deferred post-Round-2. Zero OpenAPI break via query param! |
| **2** | **Pre-warming presets & `fetch_preset_sweep` vs cold-boot RAM/CPU** | SA-1 proposed wiring dead `fetch_preset_sweep` (`data_store.py:597-615`) to skip RAM pre-warming. | **DISK FACT-CHECK CAUGHT A TRAP:** Both SQLite DBs store `{"kpi_only": true}` — `fetch_preset_sweep` returns `None`! **Final Call:** Pre-warm *only* `synthetic_pilot` default (`~24 ms`), cache pre-serialized `(raw, gz4)` bytes at runtime for Bengaluru, and optionally add **4 pre-baked `SPARSE_A` JSON sidecars (`~132 KB` disk, `0 MB` RAM spike)** checked against `quorum.is_pristine`. |
| **3** | **RSS `<150 MB` target vs real measured `193.3 MB`** | SA-3 set `<150 MB` gate based on older docs; Lead Planner measured **`193.3 MB`** `WorkingSetSize` on Windows during a 13-call Bengaluru sweep! | **HONEST RECONCILIATION:** Steady-state target **after** Plan 3 (lazy geometry parse + drop unused `idx_to_node_id`/`edge_eids` + `array("d")` + byte-cached LRU) = **`<150 MB` target** · **`<220 MB` hard CI gate** · `512 MB` Render Free Tier ceiling (`>2.3×` safety margin). Document Linux `ru_maxrss` = lifetime peak! |
| **4** | **`MSWA` default vs `classic` `0.00` parity + `relative_gap`** | SA-2 wanted `step_schedule="mswa"` + `relative_gap` exposed in UI/API; SA-1 & SA-3 warned `classic` is locked to `213/213` parity and `openapi.json` is frozen. | **`classic` STAYS DEFAULT (NON-NEGOTIABLE!).** `relative_gap` + opt-in `step_schedule="mswa"` are placed in the **`HIGH-ROI` additive-contract slice** — ship *only* with `export_openapi.py` + `check_openapi_sync.py`, skip cleanly in lean mode if freezing `openapi.json`. |
| **5** | **Public Rate Limiting without storing IPs (`0B PII`)** | Standard rate limiters key on client IP (`X-Forwarded-For`), which conflicts with Team Shadow's literal `0B PII` promise. | **PURE-STDLIB IP-FREE GLOBAL + ROUTE-CLASS TOKEN BUCKET + SOLVE SEMAPHORE** (`max_concurrent_solves=1` on Render `0.1 CPU`, `2` locally). Zero IPs, zero headers stored, HTTP `429`/`503` + `Retry-After`. Disclose trade-off honestly (protects service stability over per-user fairness). |
| **6** | **Benchmark Payload Split (`benchmark_rows`)** | SA-1 flagged `38 KB` repeated on every call (`68.5%` of pilot!); SA-3 noted `test_api.py:179` asserts it. | **Keep in default `"full"` mode, omit automatically in `?sparse=1`!** Gets 100% of the savings for browser clients with 0% test breakage. |
| **7** | **1-City Eviction vs Keeping Both Cities in RAM** | Alternating cities reloads Bengaluru from disk; keeping both risks RAM growth on `512 MB`. | **Keep strict 1-active-city `CityContext`**, move `gc.collect()` outside `_lock`, and use lazy geometry parsing + `array("d")` so city switches drop to **`~25 ms` (pilot)** / **`~120–250 ms` (Bengaluru)** safely inside `512 MB`! |

---

## 6. Exact Agentic Execution Team Design

### 6.1 Decided Team Size: **`7 Agents Total` = `1 Coordinator (B-0) + 4 Disjoint Workers (B-1, B-2, B-3, B-4) + 2 Independent Read-Only Auditors (V-1, V-2)`**
*(Low-concurrency fallback: fold `B-4` into `B-3` → `6` agents. Executes strictly AFTER `plan1-complete-green` and Plan 2's commit freeze!)*

| Agent ID | Role | Permission Tier | Exact Disjoint File Ownership | Primary Deliverables |
| --- | --- | --- | --- | --- |
| **`B-0`** | **Release Coordinator & Gatekeeper** | High-reasoning · Sole Git commit/tag/deploy writer | Git tags (`plan3-p0-base`, `plan3-p1-perf`, `plan3-p2-e2e`, `plan3-complete-green`), `.plan3_metrics/` (gitignored), Render deploy trigger | Pre-flight check, `git diff --name-only` fence enforcement per worker, runs full verification gate, triggers rollback if Retry #2 fails. |
| **`B-1`** | **Backend Performance & Solver Engineer** | Read/Write (`app/backend/` perf slices only) | `app/backend/main.py` *(perf/cache/sparse/startup flag/ROI fix/rate-limit hook)*, `app/backend/data_store.py` *(lazy geom, drop unused scans, `readinto`, lock-free GC — **NEVER touch `PRCSR001` header/loader contract!**)*, `app/backend/csr_solver.py` *(ONLY `array("d")`, `repair_edges_by_idx`, `active_state` reuse, cached POI sets — **NEVER touch `evaluate_city_msa` math order!**)*, `app/backend/overlays.py` *(drop `dark_other` sort, off-route label)*, `app/backend/config.py` *(cache caps, CORS `INFO` log)*, `app/backend/quorum_guard.py` *(topology-change flag return only)* | `<10 ms` cached hits, `<15 ms` `/api/base-map`, `32.7 KB` gz `?sparse=1`, `~150–220 ms` `custom_od`/`nearest_er`, baseline ROI fix (Repair Preview trap!), topology-keyed cache invalidation. |
| **`B-2`** | **Render Hardening & Budget Tests Engineer** | Read/Write (`render.yaml`, new stdlib modules & tests) | `render.yaml` *(add `PR_STARTUP_BENCHMARK=0`)*, `app/backend/rate_limit.py` *(new pure-stdlib IP-free token bucket + semaphore)*, `app/tests/test_render_budgets.py` *(new)*, optional `scripts/bake_sparse_presets.py` *(new, writes `HIGH-ROI` 4 Bengaluru sidecars to `app/backend/static_presets/` — **NOT** `app/data/`!)* | IP-free `429`/`503` + `Retry-After` limiter, startup bench flag, automated latency/byte/RSS/sparse/rate-limit test suite. |
| **`B-3`** | **E2E Reliability & Client Hydration Engineer** | Read/Write (surgical frontend bug fixes post-Plan-2) | `app/frontend/src/api/client.ts` *(opt-in `?sparse=1` 10-line hydration + HTTP error surface + mock quorum parity)*, `app/frontend/src/api/mockFaultStore.ts` *(or mock section in `client.ts` if Plan 1 hasn't split)*, `app/frontend/src/api/mockData.ts` *(thresholds `10.3`/`27.6`, `road_only`, Bengaluru lit/benchmarks)*, `app/frontend/src/state/AppContext.tsx` *(`setBaseMap(null)` on switch, `custom_od` guard, `Retry` → `runSimulation`, clear `previewRepairId` on slider)*, `app/frontend/src/components/map/EdgeClickPopover.tsx` *(no fake `0.85×`, dynamic `/threshold`, `status`, `Escape`)*, `app/frontend/src/components/map/RouteStepsDrawer.tsx` *(`step_source`, 0-edge states)*, `app/frontend/src/components/map/MapCanvas.tsx` *(fallback Exit Repair Preview pill + road_only bus dim + patrol highlight)*, `app/frontend/src/pages/SettingsPage.tsx` *(double-fetch fix)*, `app/frontend/src/pages/BenchmarksPage.tsx` *(columns)*, `app/frontend/src/pages/FaultGuardPage.tsx` *(corridor selector, `notes`, mock label)*, `app/frontend/src/components/modals/InjectFaultModal.tsx` *(Backend 400 demo path)*, `app/frontend/src/components/layout/AppShell.tsx` *(`Retry` calls `runSimulation`)*, `app/frontend/src/pages/WomenSafetyPage.tsx` *(use sorted dark list)*, `app/frontend/src/pages/PlannerRoiPage.tsx` *(reconnected wording)* | Fixes ALL 13 E2E matrix bugs cleanly + enables `?sparse=1` in browser! |
| **`B-4`** | **Export, Docs & Live Smoke Engineer** | Read/Write (100% new files only + tiny export button mount) | `app/frontend/src/utils/exportSnapshot.ts` *(new `HIGH-ROI` pure-TS JSON/CSV Blob exporter + Copy JSON)*, `scripts/measure_budgets.py` *(new)*, `scripts/smoke_live_url.py` *(new)*, `docs/DEPLOYMENT_RENDER.md` *(new)*, `docs/BENCHMARKS_AND_BUDGETS.md` *(new)*, `docs/SUBMISSION_CHECKLIST.md` *(new)* | Offline-capable JSON/CSV export, reproducible benchmark script, live Render URL smoke checker, honest submission docs. |
| **`V-1`** | **Parity, Latency, Byte & RSS Auditor** | **READ + EXEC ONLY (0 writes)** | **NONE** | Runs `35+` unittest, `213/213` `0.00`-delta parity, `validate_bake.py`, `measure_budgets.py`, `test_render_budgets.py`, Docker build smoke, `tsc` + `vite build`. Outputs `.plan3_metrics/audit_v1_budgets.json` (`/100`). |
| **`V-2`** | **Honesty, Zero-PII & Reliability Red-Team** | **READ + EXEC ONLY (0 writes)** | **NONE** | Verifies `0B PII` (zero IPs in `rate_limit.py`!), no fake `0.85×`, live-vs-mock quorum parity, Repair Preview trap fixed, `PRCSR001` SHA-256 unchanged, `openapi.json` unchanged (unless opt-in additive slice), no 24/7 keep-alive cron, `origin` PRIVATE. Outputs `.plan3_metrics/audit_v2_honesty.json` (`/100`). |

*Strictly LOCKED / Untouched Files:* `app/data/**`, `app/baker/**`, `app/backend/requirements.txt`, `app/frontend/package.json` / `package-lock.json`, `LICENSE`, `app/backend/data_store.py` (`PRCSR001` binary parser lines `19-22, 61-152`), `app/backend/csr_solver.py` (`evaluate_city_msa` math order).

### 6.2 Automated Verification Gate (Hard Pass Criteria — Max `2` Retries)
| Gate | Exact Command / Check | Pass Threshold |
| --- | --- | --- |
| **1. Test Suite** | `python -m unittest discover -s app/tests -v` | **`>= 40` passing (`35` baseline + new `test_render_budgets.py`), `0` failed** |
| **2. Exact Numerical Parity** | `python -m unittest app/tests/test_csr_parity.py -v` + `validate_bake.py` both cities | **`213/213` exact `0.00` delta**, `exit 0` both cities |
| **3. Latency Budgets (Local)** | `python scripts/measure_budgets.py` | Presets/cache hits **`< 50 ms`** (target `<15 ms`) · Bengaluru `custom_od`/`nearest_er` (warm base) **`< 250 ms`** · `/api/base-map` **`< 50 ms`** · `/health` **`< 50 ms`** |
| **4. Wire Byte Budgets** | `python scripts/measure_budgets.py` (raw undecoded gzip) | Bengaluru `?sparse=1` `/api/simulate` **`<= 50 KB` gz** (hard budget `<150 KB`!) · default `"full"` intact · `base_map.geojson` `<= 350 KB` gz |
| **5. Memory (RSS)** | `python scripts/measure_budgets.py` | **Target `< 150 MB` steady-state**, **hard gate `< 220 MB`**, Render ceiling **`512 MB`** |
| **6. Frontend Build & Types** | `npm --prefix app/frontend run typecheck` & `build` (& `lint` if Plan 1 done) | **`0` TS errors, clean Vite build** |
| **7. Zero-Dep / Contract / PII Locks** | `test_no_forbidden_imports`, `city_csr.bin` byte checks (`5286` / `1520739`), `pii_stored_bytes == 0`, IP-free `rate_limit.py` grep | **100% pass, 0 drift** |
| **8. Docker + Live Smoke** | `docker build -f app/Dockerfile -t path-rakshak:p3 app` + `python scripts/smoke_live_url.py <url>` | Clean build, `PORT=10000`, `PR_STARTUP_BENCHMARK=0`, `/health` `200`, `429`/`503` verified |
| **9. Dual Independent Audit** | `V-1` & `V-2` scorecards | **BOTH `>= 90/100` AND `0` P0/P1** (max `2` retries → rollback!) |

---

## 7. BIG Visual Mermaid Diagrams

### Diagram 1: Full Agentic Hierarchy & Audit Loop
```mermaid
flowchart TD
    B0["B-0: Release Coordinator & Gatekeeper (Sole Git / Tag / Deploy Writer)"]

    subgraph WORKERS["Parallel Disjoint Execution Workers (Post Plan 1 + Plan 2 Freeze)"]
        direction LR
        B1["B-1: Backend Perf & Solver Engineer (cache, sparse, ROI fix, array-d)"]
        B2["B-2: Render Hardening & Budget Tests (rate_limit.py, render.yaml, sidecars)"]
        B3["B-3: E2E Reliability & Client Hydration (sparse merge, P0/P1 UI fixes)"]
        B4["B-4: Export, Docs & Live Smoke (exportSnapshot.ts, runbooks, smoke)"]
    end

    subgraph AUDIT["Independent Read-Only Dual Audit Gate (0 Writes)"]
        direction LR
        V1["V-1: Parity, Latency, Bytes & RSS Auditor (audit_v1_budgets.json)"]
        V2["V-2: Honesty, 0B PII & Red-Team Auditor (audit_v2_honesty.json)"]
    end

    GATE{"Gate: 40+ tests AND 213/213 0.00 delta AND sparse <=150KB AND RSS <150/220MB AND V-1 & V-2 >=90/100?"}
    RETRY{"Retry Count <= 2?"}
    FIX["Targeted Surgical Fix Only (Failed Files Only)"]
    ROLLBACK["Hard Rollback to plan3-p0-base + Log Deferred Item"]
    SHIP["Tag plan3-complete-green -> Render Deploy -> smoke_live_url.py -> Final Ship Card"]

    B0 -->|"Phase 0: tag plan3-p0-base + baseline"| WORKERS
    B1 -->|"diff fence verified"| V1
    B2 -->|"diff fence verified"| V1
    B3 -->|"diff fence verified"| V2
    B4 -->|"diff fence verified"| V2
    V1 --> GATE
    V2 --> GATE
    GATE -->|"PASS"| SHIP
    GATE -->|"FAIL"| RETRY
    RETRY -->|"Yes (Retry 1 or 2)"| FIX
    FIX --> V1
    FIX --> V2
    RETRY -->|"No (>2)"| ROLLBACK
```

### Diagram 2: End-to-End Backend Optimization & Verification Flowchart
```mermaid
flowchart TD
    P0["Phase 0: Pre-Flight + Baseline Capture (measure_budgets.py -> .plan3_metrics/)"]
    P1["Phase 1: Backend Zero-Break Perf & RAM (B-1: byte cache, gz4, base-map ETag, lazy geom, array-d, ROI fix, topology invalidation)"]
    P2["Phase 2: Opt-In ?sparse=1 Wire Mode + Client Hydration (B-1 + B-3: SPARSE_A ~32.7 KB gz, default FULL intact)"]
    P3["Phase 3: Render Free Tier Hardening (B-2: PR_STARTUP_BENCHMARK=0, IP-free rate_limit.py, CORS INFO log)"]
    P4["Phase 4: E2E P0/P1 Reliability Fixes (B-3: Repair Preview trap, setCityId null, custom_od 404, mock parity, no fake 0.85x, Retry fix)"]
    P5["Phase 5: HIGH-ROI Extras (B-2/B-4: 4 BLR sparse sidecars, JSON/CSV Blob export, Render runbook, optional relative_gap/MSWA)"]
    P6["Phase 6: Automated Test + Parity + Budget Gate (unittest, 213/213, measure_budgets.py, tsc/vite, Docker build)"]
    P7["Phase 7: Dual Audit (V-1 || V-2) -> Tag plan3-complete-green -> Render Deploy -> smoke_live_url.py"]

    P0 --> P1
    P0 --> P3
    P1 --> P2
    P2 --> P4
    P3 --> P5
    P4 --> P5
    P5 --> P6
    P6 -->|"Fail (<=2 retries)"| P1
    P6 -->|"Pass"| P7
    P7 -->|"Audit <90 (<=2 retries)"| P4
    P7 -->|"Both >=90 & 0 P0/P1"| DONE["READY FOR DEC 31 SUBMISSION (24h Buffer)"]
```

### Diagram 3: Runtime Request Pipeline (Browser → Render `512 MB` / `0.1 CPU` Guardrails)
```mermaid
flowchart LR
    U["Browser / Citizen (0-ms Hero Snapshot on /)"]
    RL["IP-Free Token Bucket & Solve Semaphore (rate_limit.py, 0B PII, 429/503 Retry-After)"]
    ROUTE{"Endpoint Class"}

    GEO["GET /api/base-map/geojson (Pre-Gzipped .gz FileResponse, ETag/304, 321 KB BLR)"]
    BM["GET /api/base-map (Cached (raw, gz4) Bytes, ETag/304, <15 ms)"]
    SIM["POST /api/simulate?sparse=1"]
    FLT["POST /api/report-fault / reset-faults (QuorumGuard NFKC 400, Topology-Keyed Invalidation)"]

    BCACHE{"Byte Cache Hit? (raw, gz4) Keyed on Topology"}
    PRESET{"Pristine + Sidecar Preset Exists?"}
    SOLVE["Active 1-City CSR Solver (array-d, repair_edges_by_idx, classic 213/213 parity)"]
    BASE_EV["Warm Base Equilibrium Reuse (custom_od / nearest_er <200 ms)"]
    SPARSE["SPARSE_A Serializer (~897 KB raw -> ~32.7 KB gz4) + Store Bytes"]
    HYDRATE["client.ts 10-Line Hydration (default active state) -> MapLibre Render"]

    U --> RL
    RL --> ROUTE
    ROUTE --> GEO
    ROUTE --> BM
    ROUTE --> SIM
    ROUTE --> FLT
    SIM --> BCACHE
    BCACHE -->|"HIT (<10 ms)"| HYDRATE
    BCACHE -->|"MISS"| PRESET
    PRESET -->|"HIT (<15 ms, 0 MB spike)"| HYDRATE
    PRESET -->|"MISS"| BASE_EV
    BASE_EV -->|"Warm Base"| SPARSE
    BASE_EV -->|"Cold Sweep"| SOLVE
    SOLVE --> SPARSE
    SPARSE --> HYDRATE
    FLT -->|"Only if blocked/caution changed!"| BCACHE
```

---

## 8. Step-by-Step Portable Execution Roadmap (Any-PC Instructions)

> Works on **Windows PowerShell 5.1** AND **macOS/Linux bash/zsh** using relative paths only. Run from repo root (`INCURSION_2027/`).

### Phase 0 — Pre-Flight & Anchor Tag (`15 min`, `B-0`)
- **Precondition:** `Plan 1` (`plan1-complete-green`) and `Plan 2` committed cleanly, `git status` clean.
- **Commands (PowerShell 5.1 / POSIX):**
  ```powershell
  # PowerShell 5.1
  git status -sb; git tag -f plan3-p0-base; New-Item -ItemType Directory -Force .plan3_metrics | Out-Null
  python -m unittest discover -s app/tests -v
  ```
  ```bash
  # POSIX (macOS/Linux)
  git status -sb && git tag -f plan3-p0-base && mkdir -p .plan3_metrics
  python3 -m unittest discover -s app/tests -v
  ```
- **Exit Gate:** `35/35` passing, `plan3-p0-base` tag created. Capture exact baseline timings/bytes/RSS before editing!

### Phase 1 — Backend Zero-Break Perf & RAM (`1.5h`, `B-1`)
- **Exact Changes (zero OpenAPI break!):**
  1. `app/backend/main.py`:
     - Add `(raw_bytes, gz4_bytes)` LRU cache for `/api/simulate` (return `Response` directly while keeping `response_model=SimulateResponse` on decorator so OpenAPI stays identical!). Capture `elapsed_ms` *after* building bytes or add `total;dur=` alongside `solve;dur=` in `Server-Timing`.
     - Lower dynamic `_StrictGZipMiddleware` `compresslevel=4` (`:169`) and cache `/api/base-map` pre-serialized bytes + `ETag`/`304` (`:367-425`).
     - Narrow `city_sweep` cache key (`:507-524`) so `origin_ward` / `destination_id` / `police_opt_in` / `compare_naive_gps` don't fragment unrelated sweeps!
     - Use **effective fault topology** `(q_blocked, q_caution, gate_overridden)` instead of raw `fault_version` in `base_eval_cache` & `GLOBAL_FLOW_CACHE` keys (keep `fault_version` incrementing accurately in responses!).
     - Gate `_run_startup_benchmark` behind `PR_STARTUP_BENCHMARK` env flag (default `"1"` locally, `"0"` in `render.yaml`!).
     - Reuse `ctx.repair_edges_by_idx` (`:741-747`), pass precomputed `active_state` into `solve_custom_od` (`:651-690`), hold single-flight lock per `eval_key` around `rank_repair_roi` (`:609-631`).
     - **Fix P0 Repair Preview Trap (`:556-625`):** Cache/reuse baseline un-repaired `roi` keyed without `restored_repair_idxs` so previewing `REP_1` keeps `top3` populated!
  2. `app/backend/csr_solver.py`: Convert `base_eff`, `alpha_eff`, `w_base`, `inv_cap` to `array("d")` (`:261-264`), reuse `ctx.repair_edges_by_idx` (`:172-181, 1140`), cache `poi_items`/`hosp_lookup` (`:541-555`), reuse base active CSR inside `rank_repair_roi` (`:1237`). **DO NOT alter `evaluate_city_msa` loop/math order!**
  3. `app/backend/data_store.py`: Lazy-parse `geometry_geojson` on demand (`:458-493`), stop loading unused `idx_to_node_id`/`edge_eids` (`:344, 355, 422, 433`), populate `baked_at_iso` from manifest if present (`:635-654`), move `gc.collect()` **outside** `self._lock` (`:707`). **DO NOT touch `PRCSR001` header/binary format!**
  4. `app/backend/overlays.py`: Cap `dark_other` at `15` without full sort (`:206-215`); mark off-route patrol segments explicitly.
  5. `app/backend/config.py`: Downgrade Render single-origin `ERROR:` to `INFO` (`:69-79`); raise `LARGE_GRAPH_BASE_EVAL_CACHE_MAX` safely from `2 → 4` after `array("d")` shrinks RAM.
- **Verify:** `python -m unittest app/tests/test_csr_parity.py -v` → **`213/213` exact `0.00` delta!**
- **Rollback:** `git checkout plan3-p0-base -- app/backend/`

### Phase 2 — Opt-In `?sparse=1` (`SPARSE_A`) Wire Mode (`45 min`, `B-1` + `B-3`)
- **Backend (`app/backend/main.py`):** Add query param `sparse: bool = Query(default=False)` on `POST /api/simulate`. When `sparse=true`:
  - Emit only `corridor_states` where `status != "active" or load_ratio > 0 or on_active_route or on_naive_route or quorum_count > 0`.
  - Omit `disrupted_geojson` and `benchmark_rows` (client styles disrupted IDs directly from already-loaded `/api/base-map/geojson` features matching `feature.id = corridor_id`, and fetches `benchmark_rows` once!).
  - When `sparse=false` (default): byte-identical `"full"` response!
- **Frontend (`app/frontend/src/api/client.ts`):** Pass `?sparse=1` on interactive map calls; hydrate missing `corridor_states` entries lazily via helper (`getCorridorState(id) ?? DEFAULT_ACTIVE_STATE`) and cache `benchmark_rows` per city.
- **Exit Gate:** Bengaluru `?sparse=1` `gz4` wire **`<= 50 KB`** (measured `~34.4 KB`!). Default `"full"` tests `35/35` green!

### Phase 3 — Render Free Tier Hardening (`1.0h`, `B-2`, parallel with Phase 1)
- Create `app/backend/rate_limit.py`: pure-stdlib global + route-class (`heavy_solve`, `quorum_write`, `read`) token bucket + `threading.Semaphore` (`PR_MAX_CONCURRENT_SOLVES`, default `1` on Render, `2` locally). Returns HTTP `429` (rate limit) / `503` (busy) with `Retry-After` header. **Zero IP reading, zero headers stored, zero logging of client identifiers!**
- Update `render.yaml`: add `PR_STARTUP_BENCHMARK: "0"` and `PR_MAX_CONCURRENT_SOLVES: "1"` under `envVars`.
- Create `app/tests/test_render_budgets.py`: tests `PR_STARTUP_BENCHMARK=0` leaves `benchmark_50k_ms` `None`, `?sparse=1` shape & byte ceiling, `429`/`503` + `Retry-After` headers, zero IP strings inside `rate_limit.py`, and Bengaluru→pilot RSS ceiling.
- **Exit Gate:** `python -m unittest app/tests/test_render_budgets.py -v` passes `100%`.

### Phase 4 — E2E P0/P1 Reliability Fixes (`1.5h`, `B-3`)
- Fix ALL P0/P1 bugs from Section 3:
  1. `AppContext.tsx`: `setBaseMap(null)` + `setFaultModalOpen(false)` on `setCityId`; clear `previewRepairId` on severity drag; guard `custom_od` with `null` `destinationId`; trigger `runSimulation()` when `Retry` runs or exiting offline mock; poll `/health` lightly while `benchmark_50k_ms == null` (if enabled).
  2. `ControlPanel.tsx`: auto-pick `pois[0].poi_id` on `custom_od` + placeholder `<option>`; display OD `travel_min` & Bengaluru realized cut `%` note; respect `has_full_gtfs`.
  3. `MapCanvas.tsx`: always render fallback `"Exit Repair Preview"` pill whenever `previewRepairId !== null` even if `topRoi` empty; highlight `policeOverlay.corridor_segment`; dim bus links on `road_only`.
  4. `EdgeClickPopover.tsx`: replace fake `0.85×` with `"—"`; use dynamic `quorum_threshold`; add `status` badge + `Escape` handler.
  5. `RouteStepsDrawer.tsx`: add `step_source` badge; distinguish `!simulation`, same-ward, and unreachable 0-edge states; close popover when opening.
  6. `client.ts` + `mockData.ts`: align mock quorum 1:1 with `quorum_guard.py` (empty init, lock threshold, no `gateOverridden` flip, PII check → HTTP `400`, reset clears all); align mock dynamic gate to `10.3%` / `27.6%`; fix `road_only` mock & Bengaluru `lit: false` / benchmark leak.
  7. `AppShell.tsx` (`Retry` → `runSimulation`), `SettingsPage.tsx` (fix stale double-fetch), `BenchmarksPage.tsx` (add `gtfs_mode`/`repair_id`/`use_crowding` cols), `FaultGuardPage.tsx` (corridor selector + `notes` + mock label), `InjectFaultModal.tsx` (soft warning / `"Test Backend 400"` path), `WomenSafetyPage.tsx` (use sorted `dark_corridors_in_city`), `PlannerRoiPage.tsx` (`"Wards reconnected"` + signed delta).
- **Verify:** `npm --prefix app/frontend run typecheck` && `npm --prefix app/frontend run build` → `0` errors!

### Phase 5 — `HIGH-ROI` Extras & Honest Docs (`1.25h`, `B-2` + `B-4`, parallel)
- **Sidecars (`B-2`, optional):** `scripts/bake_sparse_presets.py` generates 4 pre-gzipped `SPARSE_A` JSON files (`0 / 10.3 / 27.6 / 44.8%` `combined`, `full_gtfs`, `bengaluru`) into `app/backend/static_presets/` (`~132 KB` total disk) — loaded *only* when `quorum.is_pristine("bengaluru")`.
- **Snapshot Export (`B-4`, optional):** `app/frontend/src/utils/exportSnapshot.ts` — pure client-side `Blob` download (`JSON` + `CSV` with `SIMULATED` + `0B PII` header) + Copy JSON button on `WomenSafetyPage`.
- **Scripts & Docs (`B-4`):**
  - `scripts/measure_budgets.py`: reproducible table of cold/warm latency, raw/gz wire bytes, and RSS for both cities.
  - `scripts/smoke_live_url.py`: CLI taking `<url>` — verifies `/health`, `gzip` single-pass, `ETag`/`304`, `?sparse=1` `<150 KB`, `0B PII`, PII `400`, `429`/`503` readiness.
  - `docs/DEPLOYMENT_RENDER.md`, `docs/BENCHMARKS_AND_BUDGETS.md`, `docs/SUBMISSION_CHECKLIST.md` (honest 15-min spin-down, manual wake 2 min before demo, no 24/7 ping bot, `PR_ALLOW_DEMO_BURST="1"`, `PRCSR002` & `Pune` roadmap, `0.78%` OSM `step_free` disclosure).
- *(Optional additive contract slice — skip if keeping `openapi.json` strictly frozen!)*: add `relative_gap: Optional[float]` to `SolverConfigEcho` + `step_schedule: Literal["classic","mswa"] = "classic"` to `SimulateRequest`, regenerate via `export_openapi.py`, check with `check_openapi_sync.py`.

### Phase 6 — Full Gate, Docker Smoke & Dual Audit (`1.0h`, `B-0` + `V-1 || V-2`)
```powershell
# PowerShell 5.1 — Full Verification Gate
python -m unittest discover -s app/tests -v
python scripts/measure_budgets.py
npm --prefix app/frontend run typecheck; if ($LASTEXITCODE -ne 0) { exit 1 }
npm --prefix app/frontend run build; if ($LASTEXITCODE -ne 0) { exit 1 }
docker build -f app/Dockerfile -t path-rakshak:p3 app
```
```bash
# POSIX — Live URL Smoke Check (run after Render deploy & 2-min manual wake)
python3 scripts/smoke_live_url.py https://<your-render-service>.onrender.com
```
- `V-1` writes `.plan3_metrics/audit_v1_budgets.json`; `V-2` writes `.plan3_metrics/audit_v2_honesty.json`.
- **Both `>= 90/100` and `0` P0/P1** → `git tag plan3-complete-green` → deploy Render → run `smoke_live_url.py`!
- **Failure Recovery:** Max `2` surgical retry loops. After Retry #2 failure, revert cleanly via `git reset --hard plan3-p0-base` (or per-worker `git checkout plan3-p0-base -- <files>`) and log deferred items.

### Realistic Time Budget Summary
- **Lean (`MUST DO` only, Phases 0–4 + 6):** **`~3.5h–4.5h`** sequential (`~2.5h` parallel)
- **Nominal (`MUST DO` + `HIGH-ROI`, recommended):** **`~6.25h`** total effort (**`~3.5–4.0h` elapsed** with `B-1..B-4` parallel!)
- **Hard Cap (incl. 2 retries + live Render deploy):** **`8.5h`** — finish by **30 Dec 2026, 11:59 PM IST**, keeping all of **31 Dec 2026** for demo video, manual wake check, and submission upload!

---

## 9. Copy-Paste Execution Prompt

> Paste this verbatim into ANY Antigravity session on ANY laptop with `INCURSION_2027` cloned (after Plan 1 & Plan 2 are committed cleanly!):

```text
Execute Plan 3 (`plans/03_INSTANT_BACKEND_AND_SCOPE_PLAN.md`) strictly as documented.
First read `plans/03_INSTANT_BACKEND_AND_SCOPE_PLAN.md` completely.

Operating rules:
1. Verify precondition: `Plan 1` & `Plan 2` are committed cleanly and `python -m unittest discover -s app/tests -v` passes 35/35. Tag `plan3-p0-base` and run baseline measurements into `.plan3_metrics/`.
2. Respect ALL sacred invariants: PRCSR001 frozen (`app/data/**`, `data_store.py` binary contract untouched), 213/213 exact 0.00-delta parity (`evaluate_city_msa` math order & `step_schedule="classic"` default untouched), 0B PII (ZERO IP addresses stored/logged in `rate_limit.py`!), zero heavy GIS deps in runtime, default `/api/simulate` returns `"full"` (sparse is strictly opt-in `?sparse=1` using `SPARSE_A`), keep `origin` PRIVATE, NO 24/7 keep-alive ping bot.
3. Run the 7-agent disjoint hierarchy (`B-0` coordinator + `B-1` backend perf/RAM + `B-2` Render hardening/tests + `B-3` E2E P0/P1 fixes & `?sparse=1` hydration + `B-4` export/docs/scripts + read-only `V-1` & `V-2` auditors). Enforce strict file ownership fences before committing each slice.
4. Do NOT implement CUT items (`PRCSR002`, `Pune`, raw `sidewalk` re-bake, default `benchmark_rows` break, 24/7 keep-alive cron, Vercel split).
5. Gate before completion: `>=40` tests passing, `213/213` exact `0.00` delta parity, Bengaluru `?sparse=1` `<=50 KB` gz (hard `<150 KB`), cache/preset hits `<50 ms`, steady-state RSS target `<150 MB` (`<220 MB` hard gate), `0` TS errors + clean Vite build, Docker build smoke green, AND both `V-1` & `V-2` score `>=90/100` with `0` P0/P1 (max 2 retries, else rollback to `plan3-p0-base`).
6. Output a concise Final Ship Card with real measured before→after latency/byte/RSS table, test counts, tag name, and any deferred items.
```

---

## 10. Anti-Bloat / Anti-Over-Engineering "Do NOT Do" List & Failure Contingencies

### Do NOT Do (Strict Guardrails)
1. **DO NOT** swap runtime to `PRCSR002` (`csr_compact.py`) before Dec 31 — breaks exact byte locks for `0 ms` runtime benefit.
2. **DO NOT** bake `Pune`, scrape `sidewalk` tags, or mutate `app/data/**` — breaks `213/213` parity & blows up deadline/bandwidth.
3. **DO NOT** flip default `step_schedule` from `"classic"` to `"mswa"` — destroys `213/213` exact `0.00`-delta parity!
4. **DO NOT** break default `/api/simulate` `"full"` contract (`api.generated.ts` / `test_api.py:179`) — keep `?sparse=1` strictly opt-in!
5. **DO NOT** add `numpy`, `scipy`, `pandas`, `osmnx`, `geopandas`, `shapely`, `redis`, `celery`, `gunicorn`, or `prometheus-client` to `app/backend/requirements.txt`.
6. **DO NOT** store or log client IP addresses (`X-Forwarded-For`, `request.client.host`) in `rate_limit.py` — violates `0B PII`!
7. **DO NOT** deploy a 24/7 external keep-alive ping bot (UptimeRobot/cron/GitHub Actions) — burns 720/750 free hrs/mo and violates Render Free Tier spirit.
8. **DO NOT** run `benchmark_50k_csr_ms` on Render cold boot (`PR_STARTUP_BENCHMARK=0`) — steals `0.1 CPU` and locks Linux peak `ru_maxrss`.
9. **DO NOT** pre-warm Bengaluru presets in RAM at boot — risks OOM spike and slow cold boot; use byte cache + optional `132 KB` disk sidecars.
10. **DO NOT** leave fake fallback numbers like `0.85×` load ratio in UI — always render `"—"` when runtime state is absent!
11. **DO NOT** silently catch HTTP `4xx`/`5xx` into offline mock without telling the user clearly.

### Failure-Mode Contingency Plan
| Failure Mode | Immediate Safe Fallback |
| --- | --- |
| Render Free Tier cold-sleeps right when a judge clicks the URL | Plan 2's 0-ms `heroPilotSnapshot.ts` renders Landing immediately; `/console` shows calm `"Waking free server (~30–60s) or explore Practice Mode"` + auto-retries. Manually open `/health` 2 min before live pitch/video! |
| Two judges trigger cold Bengaluru sweeps simultaneously on `0.1 CPU` | `rate_limit.py` semaphore (`max_concurrent_solves=1`) serves #1 cleanly, returns `503 Retry-After: 3` (never OOM-crashes container or hits 30s gateway timeout!). |
| `array("d")` or lazy geometry introduces even `0.01` delta in `test_csr_parity.py` | Immediately revert that single hunk in `csr_solver.py` / `data_store.py`; keep byte cache + `?sparse=1` + `PR_STARTUP_BENCHMARK=0` (still achieves `>85%` of latency & wire wins!). |
| Render Hobby `5 GB/mo` bandwidth climbs fast during viral demo | `?sparse=1` cuts `/api/simulate` by **`-80%` (`~34 KB` gz vs `167 KB`)**; `base_map.geojson` is immutable `max-age=3600` + `304`. Emergency backup: deploy static SPA on Vercel (`PR_CORS_ORIGINS` already documented in root `render.yaml:5-8`!). |
| Docker rebuild approaches Render `500 min/mo` cap | Run full `docker build` + `smoke_live_url.py` **locally first**; push to Render only on tagged green commits (`plan3-complete-green`). |
| Time runs tight on `30 Dec 2026` | Immediately cut `HIGH-ROI` items (`exportSnapshot.ts`, sidecars, optional `relative_gap`/`MSWA` OpenAPI slice). Ship **Lean `MUST DO` (`~3.5h`)** cleanly before `11:59 PM IST` freeze! |
