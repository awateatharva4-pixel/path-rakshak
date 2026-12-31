# Path Rakshak (`SC-1`) — Resilient Urban Mobility Engine

**Team Shadow** · KIT's College of Engineering, Kolhapur (MH)  
**INCURSION 2027 · Track 5 (Survival City) · Problem Statement `SC-1`:**  
*Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures*

**License:** [MIT License](LICENSE) · **Notices & Data Attribution:** [NOTICE.md](NOTICE.md) · **Runtime:** Pure Python (`fastapi`, `pydantic`, `uvicorn`) + React/TypeScript/MapLibre GL JS · **0 B PII · Zero Live Infrastructure Risk**

---

## Submission Links

| Deliverable | Link |
| --- | --- |
| **Live Demo (Frontend, Vercel)** | [https://path-rakshak-seven.vercel.app](https://path-rakshak-seven.vercel.app) |
| **Live Backend API (Render)** | [https://path-rakshak.onrender.com](https://path-rakshak.onrender.com) (health: [`/health`](https://path-rakshak.onrender.com/health) · OpenAPI: [`/docs`](https://path-rakshak.onrender.com/docs)) |
| **GitHub Repository** | [https://github.com/awateatharva4-pixel/path-rakshak](https://github.com/awateatharva4-pixel/path-rakshak) |
| **3–5 Min Demo Video URL** | `[ADD_YOUTUBE_OR_DRIVE_VIDEO_LINK_BEFORE_SUBMIT]` |

> **Deployment Topology:** Production runs as a **split deploy** — static React/MapLibre SPA on **Vercel** talking over CORS (`PR_CORS_ORIGINS`) to the pure-Python Docker FastAPI service on **Render Free Tier** (`~122 MB / 512 MB` RAM). A **unified single-origin Docker Blueprint** ([render.yaml](render.yaml)) is also included for 1-command offline or single-host deployment.

---

## Team Shadow & Roles

| Member | Role | Primary Ownership |
| --- | --- | --- |
| **Atharva Awate (`Alpha`)** | Backend, Solver & Deploy Lead | Pure-Python CSR equilibrium solver (`app/backend/`), FastAPI REST API, `QuorumGuard`, tests (`app/tests/`), Docker & Render deploy |
| **Venkatesh Pai (`Beta`)** | Data & Offline Map Baker Lead | Offline GIS/OSM/GTFS ingestion & validation (`app/baker/`), deterministic baked city bundles (`app/data/`), `PRCSR001` binary schema |
| **Maahi Kabra** | Frontend Engineering | React + TypeScript + Vite SPA (`app/frontend/`), simulation controls, route comparison, KPI telemetry panels |
| **Tanishka Jadhav** | Frontend & Map Visualization | MapLibre GL JS vector/GeoJSON rendering (`promoteId` + `setFeatureState`), SOS/ER workflows, operational overlays |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Offline["1. Offline Baker (Dev-Only: numpy/scipy)"]
        SRC["OSM + K-GIS Streetlights/Flood<br/>+ BMTC/Namma Metro GTFS"]
        BAKER["app/baker/<br/>(bake_graph.py, validate_bake.py)"]
        SRC --> BAKER
    end

    subgraph Bundle["2. Deterministic Baked Bundles (app/data/)"]
        SQL["city_graph.sqlite<br/>(8 tables, metadata & POIs)"]
        CSR["city_csr.bin<br/>(PRCSR001 binary, fwd+rev CSR)"]
        GEO["base_map.geojson(.gz)<br/>(340 KB gzipped Bengaluru)"]
    end

    BAKER --> SQL
    BAKER --> CSR
    BAKER --> GEO

    subgraph Backend["3. Pure-Python FastAPI Runtime (Zero GIS Bloat)"]
        API["app/backend/main.py<br/>(GZip FileResponse, ETag, SPA)"]
        SOLVER["csr_solver.py<br/>(Quadratic BPR, MSWA d=1, Split-Inv Dark)"]
        GUARD["QuorumGuard<br/>(RAM-only 5-confirm, SHA-256 nonces, PII scrubber)"]
        API --> SOLVER
        API --> GUARD
    end

    SQL --> API
    CSR --> SOLVER
    GEO --> API

    subgraph Frontend["4. React + TypeScript + MapLibre GL JS SPA"]
        UI["Single-Canvas Map UI<br/>(Safe-Lit, Step-Free, TravelModeTracker,<br/>14k Fuzzy Search, Emergency Fallback, SOS, ROI)"]
    end

    API <-->|"REST JSON & .geojson.gz<br/>(Single Origin or CORS)"| UI
```

---

## From-Zero Setup

### 1. Local Backend (Pure Python `3.12+`)
Zero heavy GIS/scientific libraries (`numpy`, `pandas`, `scipy`, `osmnx`, `geopandas`, `shapely`) are required at runtime — only `fastapi`, `pydantic`, and `uvicorn`.

```powershell
# From repository root (<repo-root>)
python -m pip install -r app/backend/requirements.txt
python -m uvicorn app.backend.main:app --host 127.0.0.1 --port 8000 --workers 1
```

- Health check: `http://127.0.0.1:8000/health` (alias: `/api/health`)
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`
- Contract SSOT: [API_CONTRACT.md](API_CONTRACT.md) · [openapi.json](app/backend/contracts/openapi.json) · [api.generated.ts](app/frontend/src/types/api.generated.ts)

### Dev Quality Checks & Portability (Offline Dev/CI Only)
Dev/lint tools (`ruff`, `pytest`, `pytest-cov`, `vulture`, `deptry`, `pre-commit`) live strictly in [requirements-dev.txt](requirements-dev.txt) and are **never** installed in the Render runtime image.
- **Prerequisites probe:** `.\scripts\check_prereqs.ps1` (Windows PowerShell) or `./scripts/check_prereqs.sh` (Linux/macOS)
- **OpenAPI SSOT check:** `python scripts/check_openapi_sync.py --check`
- **Backend checks:** `ruff check app/backend app/baker app/tests` · `pytest --cov=app/backend app/tests`
- **Frontend checks:** `npm --prefix app/frontend run typecheck` · `npm --prefix app/frontend run lint` · `npm --prefix app/frontend run build` *(use `npm.cmd` on Windows if `npm.ps1` is blocked by ExecutionPolicy)*

### 2. Local Frontend (Node.js `20+`)
Vite proxies `/api` and `/health` to `http://127.0.0.1:8000` automatically during dev (`vite.config.ts`). Copy `.env.example` only if deploying the frontend to a separate origin (e.g., Vercel).

```powershell
cd app/frontend
npm install
npm run typecheck
npm run build
npm run dev
```

- Dev UI: `http://127.0.0.1:5173`

### 3. Automated Backend Tests (stdlib `unittest`)
Run from the repository root so `app.*` resolves cleanly:

```powershell
python -m unittest discover -s app/tests -v
```

### 4. Offline Baker Reproduction (`app/baker/`, Dev-Only)
Baked city bundles are already committed under `app/data/` (`synthetic_pilot` and `bengaluru`). To re-bake or inspect validation locally:

```powershell
python -m pip install -r app/baker/requirements_baker.txt
python app/baker/bake_synthetic.py
python app/baker/bake_graph.py --city bengaluru --raw-dir <path-to-raw-osm-gtfs-dir>
python app/baker/validate_bake.py --city-dir app/data/synthetic_pilot
python app/baker/validate_bake.py --city-dir app/data/bengaluru
```

> Raw external GIS/GTFS downloads are intentionally excluded from the runtime image; `requirements_baker.txt` (`numpy`, `scipy`) is **never** installed in `app/Dockerfile` or Render.

### 5. Unified 1-Command Offline Docker (24H Grand Finale Fallback)
Builds the React SPA in Stage 1 (`node:20-alpine`) and bundles it inside the non-root `python:3.12-slim` FastAPI container in Stage 2. One command serves **both** the API and UI offline with zero CORS setup.

```powershell
docker build -f app/Dockerfile -t path-rakshak app
docker run --rm -p 8000:8000 path-rakshak
```

- Open `http://127.0.0.1:8000/` for the full UI and `http://127.0.0.1:8000/health` for container health status.

### 6. Deployment: Split (Vercel + Render) & Unified Docker Blueprint (`render.yaml`)
- **Live Split Deploy (Production):** The static React/MapLibre SPA is deployed on **Vercel** (`https://path-rakshak-seven.vercel.app`) with `VITE_API_BASE_URL=https://path-rakshak.onrender.com` (no trailing slash; see [app/frontend/.env.example](app/frontend/.env.example)), calling the **Render** FastAPI backend (`https://path-rakshak.onrender.com`) configured with `PR_CORS_ORIGINS=https://path-rakshak-seven.vercel.app,https://pathrakshak.vercel.app`.
- **Unified Single-Origin Docker Blueprint (`render.yaml`):** The repo-root [render.yaml](render.yaml) is the **single canonical Blueprint** auto-discovered by Render and can also serve **both** the API and compiled React UI from one single-origin container (`runtime: docker`, `plan: free`, `dockerfilePath: ./app/Dockerfile`, `dockerContext: ./app`, `healthCheckPath: /health`, `~122 MB / 512 MB` RAM). [app/render.yaml](app/render.yaml) is **deprecated** and kept only for reference — do not maintain a separate deploy config there.

---

## Environment Variables

| Variable | Scope | Default | Purpose |
| --- | --- | --- | --- |
| `PR_DATA_DIR` | Backend | `<app>/data` (`/app/app/data` in Docker) | Directory containing `cities_manifest.json` and baked city folders |
| `PR_FRONTEND_DIST` | Backend | `<app>/frontend/dist` (`/app/app/frontend/dist` in Docker) | Built SPA directory mounted at `/` when `index.html` is present |
| `PR_CORS_ORIGINS` | Backend | Localhost dev origins | Comma-separated allowed frontend origins (no trailing slash) for split deploys |
| `PR_ALLOW_DEMO_BURST` | Backend / Render | `"0"` (`render.yaml`) | Strict anti-burst mode in production (`"0"`); set `"1"` only if enabling controlled demo 5-confirm burst walkthroughs |
| `VITE_API_BASE_URL` | Frontend (build-time) | `""` (empty) | Leave empty for unified Docker/Render or Vite proxy; set backend URL only for split deploys |
| `PORT` | Runtime | `8000` | HTTP bind port injected by Render / Docker (`--port ${PORT:-8000}`) |
| `PYTHONPATH` | Backend | `/app` (Docker) | Repo parent path enabling `uvicorn app.backend.main:app` imports |

---

## AI Route Assistant & Voice

Path Rakshak includes an optional, zero-PII natural-language assistant and voice synthesis layer built strictly on Python stdlib (`urllib.request`) with instant local fallbacks when keys are absent or upstream services fail:

- **Route Assistant (`POST /api/assistant`):** Calls Gemini (`gemini-3.5-flash-lite` via `v1/interactions`, `Api-Revision: 2026-05-20`, `store: false`, `thinking_level: "minimal"`) with ordered, deduplicated multi-key failover (`GEMINI_API_KEYS` and `GEMINI_API_KEY` / `GEMINI_API_KEY_1..3`; retries on HTTP `401`/`403`/`429`/`500`/`502`/`503`/`504` and network/OS errors). Executes only **4 allowlisted UI tools** (`set_route`, `set_conditions`, `reset_scenario`, `open_ui_action`). Prompts containing emails or phone numbers are rejected with **HTTP `400`** before calling Gemini. When no key is configured (or on timeout/rate-limit/error), it falls back instantly (`source: "local_fallback"`, `0 ms` when keyless).
- **Dedicated AI Voice TTS (`POST /api/assistant/tts`):** Calls `gemini-3.8-flash-lite-tts` (`v1beta/models/{model}:generateContent`, default voice `Kore`) using a **strictly isolated `GEMINI_TTS_API_KEY`** (never falls back to chat keys). Returns `200 audio/wav` (max `2 MiB`) or `204 No Content` with `X-TTS-Fallback-Reason` so the browser falls back smoothly to ranked `speechSynthesis`. All TTS responses set `Cache-Control: no-store`; the frontend caches up to 8 audio blob URLs in browser RAM only.
- **Browser Voice Input:** Clicking the microphone button invokes the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`, `en-IN`, opt-in mic click only). Audio is handled by the browser vendor's speech service rather than Path Rakshak's backend.

| AI / Voice Variable | Scope | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEYS` / `GEMINI_API_KEY` / `GEMINI_API_KEY_1..3` | Backend | unset (`local_fallback`) | Ordered, deduplicated Gemini keys for `POST /api/assistant` failover (zero keys hardcoded) |
| `PR_GEMINI_MODEL` | Backend | `gemini-3.5-flash-lite` | Override Gemini chat model ID |
| `PR_ASSISTANT_TIMEOUT_SEC` | Backend | `4.0` (`0.5–10.0`) | Total deadline in seconds across chat key failover attempts |
| `GEMINI_TTS_API_KEY` | Backend | unset (HTTP `204` fallback) | Strictly isolated Gemini key for `POST /api/assistant/tts` (never shares chat keys) |
| `PR_GEMINI_TTS_MODEL` | Backend | `gemini-3.8-flash-lite-tts` | Override Gemini TTS model ID |
| `PR_GEMINI_TTS_VOICE` | Backend | `Kore` | Prebuilt Gemini TTS voice name |
| `PR_ASSISTANT_TTS_TIMEOUT_SEC` | Backend | `3.5` (`0.5–8.0`) | Request timeout in seconds for TTS synthesis |

---

## Must-Show Judge Demo Walkthrough (6 Steps)

1. **`synthetic_pilot` @ `44.8%` Flood Cut:** Load the controlled 6-ward network (`49` total corridors / `29` primary road+bridge+GTFS-ride corridors). Compare `naive_gps` (`50.0%` access, `3` isolated wards, `34.84m` avg, `35.61m` ER, `84.1%` lit, `56.5%` step-free) against `combined` (`83.3%` access, `1` isolated ward, `26.27m` avg, `24.54m` ER, **`100.0%` lit + `100.0%` step-free**, `0.99×` load).
2. **Apply `#1 B4_SouthEast_Culvert` Repair:** Trigger the Top-1 ROI recommendation under `44.8%` disruption and watch essential access jump **`83.3% → 100.0%`** (`0` isolated wards), avg travel drop to **`20.82m`**, and ER ETA drop to **`19.18m`**.
3. **Switch to Real-City `bengaluru` (`14,376` Roads / `28,169` Directed Edges / `10,510` Nodes):** Stream the pre-compressed `base_map.geojson.gz` (`347,794 B` wire / `339.6 KB`, `17.32×` gzip compression vs `6.02 MB` raw, `20` demand zones, `55` essential POIs). Under the **`45%` Major Flood** disruption (`4,752` closed corridors: `4,751` static flood cuts + `1` dynamic 5/5 quorum gate corridor when triggered), Essential Access jumps **`40.0% → 75.0%`** (`12 → 5` isolated zones) and Hospital ER time drops **`37.4 min → 25.9 min`** (Safe-Lit + `full_gtfs`; `26.05 min` under full `combined` multi-objective weighting, `96.8%` lit, `100.0%` step-free), reaching **`80.0%`** after `#1` repair (`B4_Nagarabhavi_Road` / `B3_Millers_Road_Underpa` / `B5_20th_Main_Road`).
4. **14k Fuzzy Road Search, `TravelModeTracker` & Emergency Fallback:** Search any of Bengaluru's `14,376` streets with typo-tolerant client-side fuzzy matching (`roadSearch.ts`), track live simulated route progression with **`TravelModeTracker`**, and test **`emergency fallback`** routing (`solve_emergency_fallback`) when primary corridors are severed — alongside Nearest-ER SOS and the `SIMULATED ER Pre-Alert` card.
5. **Women's Safe-Lit Mode + `#A9F2` Cue:** Toggle `safe_lit` to show the split-invariant darkness penalty (`4.0 * base_time_min`, total `5.0 * bt` free-flow on unlit segments) routing commuters onto verified `official_gis` lit corridors alongside the `SIMULATED Police #A9F2` visibility cue.
6. **5-Confirm Zero-PII Guard + PII `400` Reject:** Submit a synthetic fault report note containing an email or phone number to confirm immediate **HTTP `400`** rejection by the NFKC zero-width anti-bypass scrubber, then complete the 5-confirm quorum gate (`S8_South_Underpass` in `synthetic_pilot` / `C_770_Kanakapura_Road` in `bengaluru`) using salted SHA-256 ephemeral nonces and verify the live reroute delta.

---

## Verified Benchmark Comparison (`44.8%` Severity Cut)

Exact values reproduced from `city_graph.sqlite` (`preset_sweeps`) and documented in [PathRakshak_Database_Clean_Summary_Venkatesh.md](docs/PathRakshak_Database_Clean_Summary_Venkatesh.md) (`use_crowding=1` MSA unless marked `crowd=0`):

### `synthetic_pilot` (6 Wards · 49 Total Corridors · 98 Directed Edges)

| Policy (`mode`) | Transit (`gtfs_mode`) | Crowd | Repair | Access % | Isolated | Avg Time | ER Time | Lit % | Step-Free % | Max Load |
| --- | --- | :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `naive_gps` | `road_only` | `0` | `none` | `50.0%` | `3` | `34.84m` | `35.61m` | `84.1%` | `56.5%` | `1.63×` |
| `combined` | `road_only` | `1` | `none` | `0.0%` | `6` | `46.80m` | `45.61m` | `82.6%` | `100.0%` | `0.87×` |
| `combined` | `osm_bus_fallback` | `1` | `none` | `83.3%` | `1` | `34.84m` | `31.64m` | `100.0%` | `100.0%` | `1.22×` |
| `fastest_msa` | `full_gtfs` | `1` | `none` | `83.3%` | `1` | `24.59m` | `24.29m` | `96.9%` | `86.1%` | `0.99×` |
| `combined` | `full_gtfs` | `1` | `none` | **`83.3%`** | **`1`** | **`26.27m`** | **`24.54m`** | **`100.0%`** | **`100.0%`** | **`0.99×`** |
| `combined` | `full_gtfs` | `1` | **`B4_SouthEast_Culvert`** | **`100.0%`** | **`0`** | **`20.82m`** | **`19.18m`** | **`100.0%`** | **`100.0%`** | **`1.19×`** |

### `bengaluru` (20 Demand Zones · 14,376 Roads · 28,169 Directed Edges · 10,510 Nodes)

| Policy (`mode`) | Transit (`gtfs_mode`) | Crowd | Repair | Access % | Isolated | Avg Time | ER Time | Lit % | Step-Free % | Max Load |
| --- | --- | :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `naive_gps` | `road_only` | `0` | `none` | `40.0%` | `12` | `35.24m` | `37.42m` | `87.9%` | `95.1%` | `5.88×` |
| `combined` | `road_only` | `1` | `none` | `40.0%` | `12` | `38.28m` | `39.70m` | `96.5%` | `100.0%` | `3.42×` |
| `combined` | `osm_bus_fallback` | `1` | `none` | `70.0%` | `6` | `29.71m` | `30.61m` | `84.0%` | `100.0%` | `3.42×` |
| `fastest_msa` | `full_gtfs` | `1` | `none` | `75.0%` | `5` | `23.80m` | `24.66m` | `86.4%` | `96.5%` | `1.73×` |
| `safe_lit` | `full_gtfs` | `1` | `none` | **`75.0%`** | **`5`** | `24.92m` | **`25.92m`** | **`96.8%`** | `96.9%` | `2.77×` |
| `combined` | `full_gtfs` | `1` | `none` | **`75.0%`** | **`5`** | **`24.97m`** | **`26.05m`** | **`96.8%`** | **`100.0%`** | **`2.77×`** |
| `combined` | `full_gtfs` | `1` | `B3_Millers_Road_Underpa` | `80.0%` | `4` | `23.46m` | `24.47m` | `96.8%` | `100.0%` | `2.77×` |
| `combined` | `full_gtfs` | `1` | **`B4_Nagarabhavi_Road`** | **`80.0%`** | **`4`** | **`22.76m`** | **`23.56m`** | `82.0%` | **`100.0%`** | `5.47×` |
| `combined` | `full_gtfs` | `1` | `B5_20th_Main_Road` | `80.0%` | `4` | `22.77m` | `23.85m` | `83.9%` | `100.0%` | `2.60×` |

> **45% Major Flood live note:** Under the `45%` Major Flood preset (`44.8%` SQLite sweep cut), **`4,752` closed corridors** (`4,751` static flood cuts + `1` dynamic 5/5 quorum gate corridor when triggered) are avoided while elevated flyovers and bridges remain shielded from surface waterlogging (`0` flyovers in flood tiers 1–2; `100%` of underpasses/subways flood in tiers 1–2). Hospital ER time improves from **`37.4 min → 25.9 min`** (`safe_lit` + `full_gtfs`; `26.05 min` for `combined`).

---

## Round 1 PPT → Round 2 `v5` Engineering Reconciliation

All Round 1 pitch-deck figures are transparently reconciled against the frozen Round 2 `v5` implementation below:

| Metric / Spec | Round 1 PPT (`pilot_sim.py`) | Round 2 `v5` (Live Repo) | Root Cause / Rationale |
| --- | --- | --- | --- |
| `synthetic_pilot` `naive_gps` @ `44.8%` | `41.46m` avg · `45.42m` ER · `77.5%` lit | **`34.84m` avg · `35.61m` ER · `84.1%` lit** | Added `MAX_BPR_RATIO = 2.5` congestion cap + replaced flat `+15.0 min` darkness penalty with split-invariant `4.0 * bt` (`5.0 * bt` total free-flow) |
| `synthetic_pilot` `combined` @ `44.8%` | `83.3%` · `26.27m` · `24.54m` ER · `100%` lit/step · `0.99×` | **`83.3%` · `26.27m` · `24.54m` ER · `100%` lit/step · `0.99×`** | **Exact parity match** |
| Corridor count (`synthetic_pilot`) | `29` primary corridors | **`49` total corridors** (`29` primary + `20` board/alight/xfer/bus links) | Same underlying graph; `v5` exposes transit boarding/alighting/transfer links explicitly as `corridors` rows |
| Process Memory (RSS) | `<25 MB` standalone solver script | **`~122 MB / 512 MB` RAM on Render Free Tier** | Standalone solver RSS vs. full ASGI HTTP server (`uvicorn` + `fastapi` + `pydantic` + loaded Bengaluru CSR graph) |
| Darkness penalty formula | `3.0 * bt + 15.0` min | **`4.0 * bt`** (total `5.0 * bt` free-flow) | Eliminates OSM degree-2 node-splitting inflation (`+15 * N` min per subdivided way) |

---

## Guideline #03 — Data Provenance & Honest Limitations

### Active Baked Data Sources
- **`synthetic_pilot`:** Controlled 6-ward, 31-node, 98-edge dendritic network (`49` total corridors, `6` POIs, `7` repair candidates) for deterministic regression testing and clean baseline storytelling.
- **`bengaluru` (Option B Central BBox `[77.515, 12.905, 77.645, 13.015]`):**
  - **Road & POI Base:** OpenStreetMap (`313,980` raw source edges; `lit_osm_pct=4.48%`, `step_osm_pct=0.78%`), contracted to `10,510` nodes, `28,169` directed edges, `14,376` corridors, `largest_scc_ratio=1.0` (`dead_corridors=0`).
  - **Streetlight Inventory (K-GIS):** `548,857` raw Karnataka GIS (K-GIS) Bengaluru streetlight pole points *(per project data ingestion log in [TEAM_ONBOARDING_BRIEF.md](TEAM_ONBOARDING_BRIEF.md); raw pole JSON stays offline outside `app/data/`)* spatially snapped to `11,605` road/bridge corridors (`12,042` total corridors including `437` bus corridors) as `lit_source='official_gis'`.
  - **Hydrology & Wards:** `329` K-GIS flood-vulnerable/low-lying points + `1,033` stormwater drains (SWDs); `369` GBA ward polygons clustered into `20` demand zones.
  - **Public Transit (GTFS):** BMTC + Namma Metro GTFS feeds (`220` GTFS stops, `1,088` `gtfs_ride` edges, `95` OSM `bus_stop` fallback nodes, `338` `bus_ride` edges).
- **Per-Corridor Provenance Tags (`lit_source` / `step_source`):** Every corridor carries an explicit honesty badge in SQLite, GeoJSON, and the UI:
  - `official_gis` — matched to K-GIS municipal GIS dataset
  - `osm_tag` — explicitly tagged in OpenStreetMap
  - `highway_proxy` — inferred default when official GIS & OSM tags are absent (disclosed as unverified proxy)
  - `assumed_transit` — transit link/vehicle assumption where street-level tags do not apply

### Honest Limitations
- **Approximate Equilibrium (`relative_gap`):** Real-time 4-iteration quadratic BPR MSA yields **`relative_gap ≈ 0.037–0.047`** on Bengaluru rather than planning-grade `10⁻⁴` exact Wardrop convergence (Boyce et al., 2004). Parameters (`alpha=0.90` road/bridge, `0.45` transit, `beta=2.0`, `MAX_BPR_RATIO=2.5`) are calibrated-for-resilience heuristic surrogates, not loop-detector regressions.
- **Sparse `step_free` Coverage:** Only `0.78%` of raw Bengaluru OSM edges carry explicit accessibility tags; most corridors therefore rely on `step_source='highway_proxy'`.
- **RAM-Only Quorum Volatility:** `QuorumGuard` stores fault confirmations solely in process RAM to guarantee zero persistent storage / zero PII — Render Free Tier spin-downs or container restarts reset active confirmations cleanly.
- **Hackathon-Demo Trade-offs:** `POST /api/reset-faults` is an unauthenticated global reset per `city_id` to support fast judge walkthroughs, and client-supplied `ephemeral_nonce` provides a demonstration Sybil quorum (not hardware- or identity-attested anti-Sybil security). Production deployment would gate resets behind admin auth and bind quorum votes to privacy-preserving attestation tokens.
- **Unbaked Cities:** `pune` and `kolhapur` appear in `app/baker/config_cities.json` as planned future bake targets only and are **not** bundled or active in `cities_manifest.json`.
- **No Live Feeds:** No live GPS telemetry, live rain/flood sensors, real-time BMTC/Metro arrival APIs, or live emergency dispatch feeds are connected.
- **`preset_sweeps` Stubs:** SQLite `preset_sweeps.payload_json` holds KPI-only stubs (`kpi_only: true`); route geometries are always solved live from `city_csr.bin`.

---

## Guideline #04 — Safety, Privacy & Controlled Simulation

- **Explicit `SIMULATED` Operational Overlays:** All tactical/operational features — `SIMULATED Police #A9F2` patrol visibility cue, `SIMULATED ER Pre-Alert` hospital triage card, and `SIMULATED Planning Queue` Top-3 repair ROI — carry clear `SIMULATED` badges. Path Rakshak executes **zero** live municipal, traffic-signal, police, or emergency dispatch control.
- **Zero-PII Architecture (`0 B` persistent PII):** No user accounts, logins, names, emails, phone numbers, device IDs, `localStorage`, cookies, or server-side IP/access logs (`uvicorn --no-access-log`; client-agnostic global rate limiting) exist anywhere in the stack. `sessionStorage` stores only 3 non-PII tab-local UI flags (`pr_travel_mode`, `pr_engineer_view`, `pr_first_hint_dismissed`), plus optional tab-local Practice Preview corridor IDs (`pr_practice_faults_v1`). Optional live GPS (`TravelModeTracker`) stays strictly in-browser; optional voice input uses browser `SpeechRecognition` (`en-IN`, opt-in mic click only).
- **Ephemeral 5-Confirm Quorum Guard:** Confirmation tokens are hashed with a per-process salted SHA-256 nonce (raw nonces are never stored or logged). Fault states remain RAM-only with zero disk writes.
- **Regex-Filtered Notes Caveat:** User-entered fault notes pass through an NFKC normalization + zero-width character strip + regex PII scrubber that rejects email/phone patterns with HTTP `400`. As with any regex-only filter, novel obfuscated free-text identifiers cannot be guaranteed 100% caught — users are instructed never to enter personal information, and notes are never persisted to disk.

---

## Guideline #05 — Open-Source Libraries, Data Licenses & AI Disclosure

Full attribution, ODbL 1.0 notices, K-GIS / GTFS credits, and the `0 B` PII & `SIMULATED` overlays statement are maintained in **[NOTICE.md](NOTICE.md)**.

### Software Libraries
| Layer | Package | License |
| --- | --- | --- |
| Backend Runtime | `fastapi` | MIT |
| Backend Validation | `pydantic` | MIT |
| Backend ASGI Server | `uvicorn` (`uvloop`, `httptools` on Linux) | BSD-3-Clause |
| Frontend Framework | `react` / `react-dom` | MIT |
| Routing | `react-router-dom` | MIT |
| Bundler | `vite` | MIT |
| Map Engine | `maplibre-gl` | BSD-3-Clause |
| Icons | `lucide-react` | ISC |
| Type System | `typescript` | Apache-2.0 |
| Dev-Only Baker | `numpy`, `scipy` *(not shipped in runtime container)* | BSD-3-Clause |

### Geospatial & Transit Data Attribution
- **OpenStreetMap contributors** — licensed under **Open Database License (ODbL 1.0)** (`https://www.openstreetmap.org/copyright`).
- **Karnataka GIS (K-GIS)** — official Bengaluru streetlight poles, flood-vulnerable/low-lying points, and SWD reference layers (public zero-auth portal data).
- **BMTC & Namma Metro GTFS** — public transit stop and schedule feeds used for offline graph baking.

### AI-Assisted Development Disclosure
Portions of boilerplate scaffolding, documentation drafting, test authoring, and targeted code reviews were assisted by AI coding tools under direct human architectural direction, verification, and testing by Team Shadow. Every benchmark number, binary schema check, and API contract was verified against deterministic local execution.

---

## Peer-Reviewed Foundations & Citations

Full mathematical derivations and parameter justifications are documented in [RESEARCH_BRIEF_BACKEND.md](RESEARCH_BRIEF_BACKEND.md):

1. **Boeing, G., & Ha, J. (2024).** *Resilient by design: Simulating street network disruptions across every urban area in the world.* *Transportation Research Part A: Policy and Practice*, 182, 104016. DOI: [`10.1016/j.tra.2024.104016`](https://doi.org/10.1016/j.tra.2024.104016) (arXiv: [`2403.10636`](https://arxiv.org/abs/2403.10636)).
2. **Liu, H. X., He, X., & He, B. (2009).** *Method of Successive Weighted Averages (MSWA) and Self-Regulated Averaging Schemes for Solving Stochastic User Equilibrium Problem.* *Networks and Spatial Economics*, 9(4), 485–503. DOI: [`10.1007/s11067-007-9023-x`](https://doi.org/10.1007/s11067-007-9023-x).
3. **Dubey, S., Bailey, A., & Lee, J. (2025).** *Women's perceived safety in public places and public transport: A narrative review of contributing factors and measurement methods.* *Cities*, 156, 105534. DOI: [`10.1016/j.cities.2024.105534`](https://doi.org/10.1016/j.cities.2024.105534).
4. **Boyce, D., Ralevic-Dekic, B., & Bar-Gera, H. (2004).** *Convergence of Traffic Assignments: How Much is Enough?* *Journal of Transportation Engineering*, 130(1), 49–55. DOI: [`10.1061/(ASCE)0733-947X(2004)130:1(49)`](https://doi.org/10.1061/(ASCE)0733-947X(2004)130:1(49)).
5. **Wardrop, J. G. (1952).** *Road Paper. Some Theoretical Aspects of Road Traffic Research.* *Proceedings of the Institution of Civil Engineers*, 1(3), 325–362. DOI: [`10.1680/ipeds.1952.11259`](https://doi.org/10.1680/ipeds.1952.11259).
6. **Sheffi, Y. (1985).** *Urban Transportation Networks: Equilibrium Analysis with Mathematical Programming Methods.* Prentice-Hall.
7. **U.S. Bureau of Public Roads (1964).** *Traffic Assignment Manual.* U.S. Department of Commerce, Bureau of Public Roads.

---

## Ready-to-Paste Unstop Project Summary

> **Path Rakshak (`SC-1` — Team Shadow, KIT's College of Engineering, Kolhapur)** is a zero-PII, pure-Python multimodal urban mobility resilience engine that keeps citizens connected to hospitals, schools, and markets during floods and infrastructure failures. It pre-bakes OpenStreetMap (`© OpenStreetMap contributors`, ODbL 1.0), K-GIS official Bengaluru streetlights/flood points, and BMTC/Namma Metro GTFS into deterministic SQLite + `PRCSR001` binary CSR graphs (`synthetic_pilot`: 49 corridors; `bengaluru`: 14,376 roads, 28,169 directed edges, 10,510 nodes, 340 KB gzipped GeoJSON). Its lightweight FastAPI backend (`~122 MB / 512 MB` RAM on Render Free Tier, zero `numpy`/`osmnx` at runtime) couples road, bridge, and transit links via quadratic BPR crowding + MSWA `d=1` equilibrium averaging, a split-invariant darkness penalty (`4.0 * bt`) for women's safe-lit night routing, an ephemeral RAM-only 5-confirm fault guard with NFKC anti-bypass PII scrubbing, `emergency fallback` routing, client-side `14k` fuzzy road search, `TravelModeTracker`, and ranked Top-3 repair ROI recommendations. Under a `45%` Major Flood disruption (`4,752` closed corridors avoided: `4,751` static flood cuts + `1` dynamic 5/5 gate corridor when triggered), Path Rakshak lifts Bengaluru essential access from `40.0% → 75.0%` (`80.0%` after Top-1 repair) and cuts Hospital ER time from `37.4 min → 25.9 min` (with `100.0%` step-free routing under `combined` and explicit `SIMULATED` operational overlays), and lifts `synthetic_pilot` access from `50.0% → 83.3%` (`100.0%` after `#1 B4_SouthEast_Culvert` repair). Live split deploy: Vercel frontend (`https://path-rakshak-seven.vercel.app`) + Render Docker API (`https://path-rakshak.onrender.com`), with unified single-origin Docker Blueprint fallback.
