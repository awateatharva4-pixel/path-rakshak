# Path Rakshak

**When roads flood or fail, normal GPS sends people into dead ends. Path Rakshak keeps commuters connected to hospitals, schools, and markets — over lit, step-free roads and public transit — with zero personal data stored.**

Built by **Team Shadow** (KIT's College of Engineering, Kolhapur) for **INCURSION 2027 · Track 5 (Survival City, `SC-1`)**.  
[MIT License](LICENSE) · [Data & Open-Source Notices](NOTICE.md) · [API Contract](API_CONTRACT.md)

| Deliverable | Link |
| --- | --- |
| **Live Web App** | [path-rakshak-seven.vercel.app](https://path-rakshak-seven.vercel.app) |
| **Backend API** | [path-rakshak.onrender.com](https://path-rakshak.onrender.com) ([`/health`](https://path-rakshak.onrender.com/health) · [`/docs`](https://path-rakshak.onrender.com/docs)) |
| **Demo Video** | [Watch on YouTube](https://www.youtube.com/watch?v=YXoGZlsERYc) |
| **Source Code** | [github.com/awateatharva4-pixel/path-rakshak](https://github.com/awateatharva4-pixel/path-rakshak) |

### Headline Results (45% Major Flood Scenario)
- **Bengaluru (14,376 roads · 28,169 directed edges · 10,510 nodes):** Essential access rises **40.0% → 75.0%** (`12 → 5` isolated zones, **80.0%** after Top-1 repair), and Hospital ER time drops **37.4 min → 25.9 min** (`safe_lit` + `full_gtfs`; `26.05 min` under `combined`, `96.8%` lit, `100.0%` step-free).
- **Synthetic 6-Ward Pilot (49 corridors):** Essential access rises **50.0% → 83.3%** (**100.0%** after `#1 B4_SouthEast_Culvert` repair), with **100.0%** lit and **100.0%** step-free routing.
- **Lean Runtime:** Pure Python (`fastapi`, `pydantic`, `uvicorn`) with zero runtime GIS libraries (`numpy`/`osmnx`/`geopandas` stay offline), running at **`~122 MB / 512 MB` RAM** on Render Free Tier.

---

## What It Does

- **Resilient Multimodal Routing:** Couples roads, bridges, BMTC buses, and Namma Metro via quadratic BPR crowding and MSWA `d=1` equilibrium averaging. Switches smoothly between Balanced (`combined`), Safe at Night (`safe_lit`), Step-Free (`step_free`), and Fastest (`fastest_msa`), starting cleanly at **`0% Normal`**.
- **Built-In Safety & Accessibility:** Applies a split-invariant darkness penalty (`4.0 * bt`, `5.0 * bt` total free-flow) on unlit segments, prioritizes step-free routes, and labels every corridor with its source provenance (`official_gis`, `osm_tag`, `highway_proxy`, `assumed_transit`).
- **Practical Commuter UX:** Fuzzy search across all 14,376 Bengaluru roads, live route simulation (`TravelModeTracker`), in-route hazard banners with stateless tab-only road closure previews (`preview_blocked_corridor_ids`), status-colored corridor highlights, emergency fallback routing when primary corridors are severed, and an interactive **spotlight walkthrough** (replay anytime from `?` or `/settings`).
- **Optional AI Route Assistant & Voice:** Zero-PII Gemini assistant with 5 allowlisted UI actions (`set_route`, `set_conditions`, `reset_scenario`, `open_ui_action`, `prepare_road_report` confirmation card) and an isolated Gemini TTS voice endpoint (`POST /api/assistant/tts`, Speaker OFF by default). Instant local English/Hinglish/Marathi parsing and ranked browser `speechSynthesis` take over cleanly when keys aren't set or offline.
- **5-Confirm Community Reports & `SIMULATED` Overlays:** Ephemeral RAM-only quorum guard rejects emails/phone numbers with HTTP `400`, hashes session nonces with salted SHA-256, and surfaces clearly badged `SIMULATED` overlays (`Police #A9F2`, `ER Pre-Alert`, `Top-3 Repair ROI`).

---

## Try It in 2 Minutes

1. **First-time tour:** Open the [live app](https://path-rakshak-seven.vercel.app) — the spotlight tutorial guides you step by step (or hit `Skip Guide` / `Esc` anytime).
2. **Start clean at `0% Normal`:** Notice all 20 Bengaluru zones reach essential services (`20/20`) on the calm basemap.
3. **Trigger a `45% Major Flood`:** Tap **Major Flood (45%)** (or toggle `0% / 45%` on `/benchmarks`) to avoid `4,752` closed corridors (`4,751` static flood cuts + `1` dynamic 5/5 gate when triggered) while keeping elevated flyovers open.
4. **Apply the Top-1 repair:** Open **Repairs** (`/planner`) and preview the #1 ranked fix to watch access climb from `75.0% → 80.0%` (or `83.3% → 100.0%` on `synthetic_pilot`).
5. **Ask the AI Assistant:** Click **Ask AI**, try *"Major flood + Safe at night"* or *"Sarakki to Victoria by scooty"*, and optionally enable the **Speaker** toggle to hear Gemini `Kore` voice playback.
6. **Test privacy & quorum:** In **Reports** (`/reports`), submit a note containing a phone number or email to verify the instant HTTP `400` block, then test a 5-confirm closure or stateless tab-only preview.

---

## Architecture

```mermaid
flowchart LR
    subgraph Offline["1. Offline Baker (Dev-Only)"]
        SRC["OSM + K-GIS Streetlights/Flood<br/>+ BMTC/Namma Metro GTFS"]
        BAKER["app/baker/"]
        SRC --> BAKER
    end

    subgraph Bundle["2. Baked City Bundles (app/data/)"]
        SQL["city_graph.sqlite<br/>(metadata, POIs, sweeps)"]
        CSR["city_csr.bin<br/>(PRCSR001 fwd+rev CSR)"]
        GEO["base_map.geojson.gz<br/>(340 KB Bengaluru)"]
    end

    BAKER --> SQL & CSR & GEO

    subgraph Backend["3. Pure-Python FastAPI Backend"]
        API["app/backend/main.py"]
        SOLVER["csr_solver.py<br/>(BPR + MSWA + Dark Penalty)"]
        GUARD["quorum_guard.py<br/>(RAM-only 5-confirm, PII scrubber)"]
        AI["assistant.py & assistant_tts.py<br/>(optional Gemini + local fallback)"]
        API --> SOLVER & GUARD & AI
    end

    SQL & CSR & GEO --> Backend

    subgraph Frontend["4. React + TypeScript + MapLibre SPA"]
        UI["Map Console, 14k Search, AI Voice,<br/>Spotlight Guide, Repairs, Proof"]
    end

    API <-->|"REST JSON & .geojson.gz"| UI
```

---

## Quickstart

### Local Backend (Python `3.12+`)
```powershell
python -m pip install -r app/backend/requirements.txt
python -m uvicorn app.backend.main:app --host 127.0.0.1 --port 8000 --workers 1
```
Health: `http://127.0.0.1:8000/health` · Docs: `http://127.0.0.1:8000/docs` · OpenAPI contract: [openapi.json](app/backend/contracts/openapi.json) / [api.generated.ts](app/frontend/src/types/api.generated.ts).

### Local Frontend (Node.js `20+`)
Vite proxies `/api` and `/health` to `127.0.0.1:8000` automatically. Leave `VITE_API_BASE_URL` unset for local or unified deploys; set it only for split hosting ([.env.example](app/frontend/.env.example)).
```powershell
cd app/frontend
npm install
npm run typecheck
npm run build
npm run dev
```

### Tests & Quality Checks
```powershell
# Backend unit tests (stdlib unittest, run from repo root)
python -m unittest discover -s app/tests -v

# Dev-only checks (tools live in requirements-dev.txt, never in Docker)
.\scripts\check_prereqs.ps1                 # or ./scripts/check_prereqs.sh
python scripts/check_openapi_sync.py --check
ruff check app/backend app/baker app/tests
npm --prefix app/frontend run lint
```

### Single-Container Docker (Offline Demo Ready)
Stage 1 builds the React app (`node:20-alpine`); Stage 2 serves both API and UI from one non-root `python:3.12-slim` image with zero CORS setup.
```powershell
docker build -f app/Dockerfile -t path-rakshak app
docker run --rm -p 8000:8000 path-rakshak
```
Production runs as a **split deploy** (Vercel frontend + Render Docker API). The repo-root [render.yaml](render.yaml) is the canonical Blueprint for single-origin Render deploys.

### Re-baking City Data (Dev-Only)
Pre-baked bundles are already committed under `app/data/`. To reproduce from raw OSM/GTFS downloads:
```powershell
python -m pip install -r app/baker/requirements_baker.txt
python app/baker/bake_synthetic.py
python app/baker/bake_graph.py --city bengaluru --raw-dir <raw-osm-gtfs-dir>
python app/baker/validate_bake.py --city-dir app/data/bengaluru
```

---

## Environment Variables

| Variable | Scope | Default | Purpose |
| --- | --- | --- | --- |
| `PR_DATA_DIR` | Backend | `<app>/data` | Path to `cities_manifest.json` and baked city folders |
| `PR_FRONTEND_DIST` | Backend | `<app>/frontend/dist` | Built SPA directory served at `/` when present |
| `PR_CORS_ORIGINS` | Backend | Localhost origins | Comma-separated frontend origins (no trailing slash) for split deploys |
| `PR_ALLOW_DEMO_BURST` | Backend | `"0"` | Keep `"0"` in production; `"1"` enables controlled 5-confirm demo bursts |
| `PR_STARTUP_BENCHMARK` | Backend | `"1"` (`"0"` in `render.yaml`) | Run startup 50k CSR benchmark when enabled |
| `PR_MAX_CONCURRENT_SOLVES` | Backend | `"2"` (`"1"` in `render.yaml`) | Global concurrent heavy-solve cap to protect 512 MB RAM |
| `VITE_API_BASE_URL` | Frontend | `""` | Backend base URL at build time (empty for proxy/single-origin) |
| `PORT` | Runtime | `8000` | HTTP bind port injected by Render / Docker |
| `PYTHONPATH` | Backend | `/app` (Docker) | Repo parent path for `app.backend.main:app` imports |
| `GEMINI_API_KEYS` / `GEMINI_API_KEY` / `GEMINI_API_KEY_1..3` | Backend | unset (`local_fallback`) | Ordered, deduplicated keys for `POST /api/assistant` failover (`v1/interactions`, `store: false`) |
| `PR_GEMINI_MODEL` | Backend | `gemini-3.5-flash-lite` | Override Gemini chat model ID |
| `PR_ASSISTANT_TIMEOUT_SEC` | Backend | `4.0` (`0.5–10.0`) | Total chat failover deadline in seconds |
| `GEMINI_TTS_API_KEY` | Backend | unset (HTTP `204` fallback) | Strictly isolated key for `POST /api/assistant/tts` (never falls back to chat keys) |
| `PR_GEMINI_TTS_MODEL` | Backend | `gemini-3.8-flash-lite-tts` | Override Gemini TTS model ID (`v1beta`) |
| `PR_GEMINI_TTS_VOICE` | Backend | `Kore` | Prebuilt Gemini TTS voice name |
| `PR_ASSISTANT_TTS_TIMEOUT_SEC` | Backend | `6.0` (`0.5–10.0`) | Timeout in seconds for TTS WAV synthesis (`max 2 MiB`, `no-store`) |

---

## Verified Benchmarks (`44.8%` Flood Cut)

Reproduced from `city_graph.sqlite` (`preset_sweeps`) and detailed in [PathRakshak_Database_Clean_Summary_Venkatesh.md](docs/PathRakshak_Database_Clean_Summary_Venkatesh.md). All runs use `use_crowding=1` MSA unless marked `0`.

### `synthetic_pilot` (6 Wards · 49 Corridors · 98 Directed Edges)
| Mode | Transit | Crowd | Repair | Access | Isolated | Avg Time | ER Time | Lit | Step-Free | Max Load |
| --- | --- | :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `naive_gps` | `road_only` | `0` | `none` | `50.0%` | `3` | `34.84m` | `35.61m` | `84.1%` | `56.5%` | `1.63×` |
| `combined` | `road_only` | `1` | `none` | `0.0%` | `6` | `46.80m` | `45.61m` | `82.6%` | `100.0%` | `0.87×` |
| `combined` | `osm_bus_fallback` | `1` | `none` | `83.3%` | `1` | `34.84m` | `31.64m` | `100.0%` | `100.0%` | `1.22×` |
| `fastest_msa` | `full_gtfs` | `1` | `none` | `83.3%` | `1` | `24.59m` | `24.29m` | `96.9%` | `86.1%` | `0.99×` |
| `combined` | `full_gtfs` | `1` | `none` | **`83.3%`** | **`1`** | **`26.27m`** | **`24.54m`** | **`100.0%`** | **`100.0%`** | **`0.99×`** |
| `combined` | `full_gtfs` | `1` | **`B4_SouthEast_Culvert`** | **`100.0%`** | **`0`** | **`20.82m`** | **`19.18m`** | **`100.0%`** | **`100.0%`** | **`1.19×`** |

### `bengaluru` (20 Demand Zones · 14,376 Roads · 28,169 Directed Edges · 10,510 Nodes)
| Mode | Transit | Crowd | Repair | Access | Isolated | Avg Time | ER Time | Lit | Step-Free | Max Load |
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

> Elevated flyovers and bridges stay shielded in flood tiers 1–2 (`0` flyovers flooded), while underpasses and subways close first (`100%` flooded). `base_map.geojson.gz` ships as `347,794 B` wire (`17.32×` compression vs `6.02 MB` raw).

---

## Data Sources & Honest Limitations

**Baked Sources (`bengaluru` bbox `[77.515, 12.905, 77.645, 13.015]`):**
- **OpenStreetMap** (ODbL 1.0): `313,980` raw source edges (`lit_osm_pct=4.48%`, `step_osm_pct=0.78%`), contracted with `largest_scc_ratio=1.0` (`dead_corridors=0`).
- **Karnataka GIS (K-GIS):** `548,857` streetlight pole points snapped to `11,605` road/bridge corridors (`official_gis`), `329` flood-vulnerable points, `1,033` stormwater drains, and `369` ward polygons clustered into `20` demand zones.
- **BMTC & Namma Metro GTFS:** `220` GTFS stops (`1,088` `gtfs_ride` edges) plus `95` OSM `bus_stop` fallback nodes (`338` `bus_ride` edges).

**What We Don't Claim:**
- **Approximate equilibrium:** 4-iteration quadratic BPR MSA yields `relative_gap ≈ 0.037–0.047` on Bengaluru (resilience heuristic surrogate, not exact `10⁻⁴` Wardrop convergence).
- **Sparse accessibility tags:** Only `0.78%` of raw Bengaluru OSM edges carry `step_free` tags; most fall back to `highway_proxy`.
- **No live feeds:** No real-time flood sensors, live GPS telemetry, BMTC/Metro arrival APIs, or emergency dispatch integrations.
- **RAM-only quorum & demo reset:** Fault confirmations reset on container restart; `POST /api/reset-faults` is intentionally unauthenticated for judge walkthroughs, and client nonces demonstrate quorum logic rather than hardware-attested anti-Sybil security.
- **Single real city active:** `pune` and `kolhapur` appear in baker config only as future targets, not active bundles. `preset_sweeps` stores KPI-only stubs (`kpi_only: true`); route geometries always solve live from `city_csr.bin`.

---

## Privacy, Safety & Attribution

- **Zero Persistent PII (`0 B`):** No accounts, logins, cookies, IP/access logs (`uvicorn --no-access-log`), or server-side personal storage.
- **Client-side non-PII flags only:** `localStorage` stores one key (`pr_tutorial_done_v1="1"`) to remember if you dismissed the spotlight guide. `sessionStorage` holds tab-local UI flags (`pr_travel_mode`, `pr_engineer_view`, `pr_first_hint_dismissed`, and optional preview IDs `pr_practice_faults_v1`).
- **Optional browser features:** Live GPS tracking stays strictly in-browser; voice input uses the browser's `SpeechRecognition` (`en-IN`, opt-in mic click only), handled by your browser vendor.
- **PII filter caveat:** Free-text notes and AI prompts pass through NFKC normalization, zero-width stripping, and regex screening (HTTP `400` on email/phone matches). Regex filtering can never catch every obfuscated pattern, so please avoid entering personal information.
- **Explicit `SIMULATED` controls:** Patrol alerts, ER pre-alerts, and Top-3 repair queues are simulations — Path Rakshak controls zero real-world infrastructure.
- **Licenses & AI Disclosure:** OpenStreetMap contributors (ODbL 1.0), K-GIS, BMTC/Namma Metro GTFS, and runtime packages (`fastapi`, `pydantic`, `uvicorn`, `react`, `maplibre-gl`, `vite`, `lucide-react`, `typescript`) are credited in [NOTICE.md](NOTICE.md). AI coding assistants helped with scaffolding, documentation, tests, and review under human direction; every metric and contract was verified by deterministic local execution.

---

## Team Shadow

| Member | Ownership |
| --- | --- |
| **Atharva Awate (`Alpha`)** | CSR equilibrium solver (`app/backend/`), FastAPI API, `QuorumGuard`, AI/TTS integration, tests, Docker & Render deploy |
| **Venkatesh Pai (`Beta`)** | Offline GIS/OSM/GTFS baker (`app/baker/`), baked bundles (`app/data/`), `PRCSR001` binary schema, hazard alerts & reports |
| **Maahi Kabra** | React + TypeScript + Vite SPA (`app/frontend/`), simulation controls, route comparison, KPI panels |
| **Tanishka Jadhav** | MapLibre GL JS map rendering, Set B styling, SOS/ER workflows, interactive spotlight tutorial, UI polish |

<details>
<summary><b>Round 1 PPT → Round 2 v5 Reconciliation</b></summary>

| Metric | Round 1 PPT (`pilot_sim.py`) | Round 2 `v5` (Live Repo) | Why It Changed |
| --- | --- | --- | --- |
| `synthetic_pilot` `naive_gps` @ `44.8%` | `41.46m` avg · `45.42m` ER · `77.5%` lit | **`34.84m` avg · `35.61m` ER · `84.1%` lit** | Added `MAX_BPR_RATIO = 2.5` cap + split-invariant `4.0 * bt` darkness penalty |
| `synthetic_pilot` `combined` @ `44.8%` | `83.3%` · `26.27m` · `24.54m` ER · `100%` lit/step | **`83.3%` · `26.27m` · `24.54m` ER · `100%` lit/step** | Exact parity match |
| `synthetic_pilot` corridors | `29` primary | **`49` total** (`29` primary + `20` transit links) | `v5` exposes board/alight/transfer/bus links explicitly |
| Process RSS | `<25 MB` standalone script | **`~122 MB / 512 MB`** on Render | Full ASGI server + loaded Bengaluru CSR graph |
| Darkness penalty | `3.0 * bt + 15.0` min | **`4.0 * bt`** (`5.0 * bt` total) | Removes OSM node-splitting inflation |

</details>

<details>
<summary><b>Academic References</b></summary>

Full derivations live in [RESEARCH_BRIEF_BACKEND.md](RESEARCH_BRIEF_BACKEND.md).

1. **Boeing, G., & Ha, J. (2024).** *Resilient by design: Simulating street network disruptions across every urban area in the world.* *Transportation Research Part A*, 182, 104016. DOI: [`10.1016/j.tra.2024.104016`](https://doi.org/10.1016/j.tra.2024.104016)
2. **Liu, H. X., He, X., & He, B. (2009).** *Method of Successive Weighted Averages (MSWA) and Self-Regulated Averaging Schemes for Solving Stochastic User Equilibrium Problem.* *Networks and Spatial Economics*, 9(4), 485–503. DOI: [`10.1007/s11067-007-9023-x`](https://doi.org/10.1007/s11067-007-9023-x)
3. **Dubey, S., Bailey, A., & Lee, J. (2025).** *Women's perceived safety in public places and public transport.* *Cities*, 156, 105534. DOI: [`10.1016/j.cities.2024.105534`](https://doi.org/10.1016/j.cities.2024.105534)
4. **Boyce, D., Ralevic-Dekic, B., & Bar-Gera, H. (2004).** *Convergence of Traffic Assignments: How Much is Enough?* *Journal of Transportation Engineering*, 130(1), 49–55. DOI: [`10.1061/(ASCE)0733-947X(2004)130:1(49)`](https://doi.org/10.1061/(ASCE)0733-947X(2004)130:1(49))
5. **Wardrop, J. G. (1952).** *Some Theoretical Aspects of Road Traffic Research.* *Proceedings of the ICE*, 1(3), 325–362. DOI: [`10.1680/ipeds.1952.11259`](https://doi.org/10.1680/ipeds.1952.11259)
6. **Sheffi, Y. (1985).** *Urban Transportation Networks.* Prentice-Hall.
7. **U.S. Bureau of Public Roads (1964).** *Traffic Assignment Manual.*

</details>
