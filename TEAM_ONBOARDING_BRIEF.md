# Path Rakshak (`SC-1`) — Team Shadow Master Onboarding Brief

> **Read this FIRST** (especially for **Tanishka** & **Maahi** and their Antigravity agents). Everything you need to understand the project, rules, deadlines, architecture, and exact frontend tasks is in this file + the companion docs uploaded to Swarm Hub.

---

## 1. What Are We Building?
- **Event:** **INCURSION 2027** — 24-Hour National Level Hackathon
- **Team:** **Team Shadow** (`KIT's College of Engineering, Kolhapur, MH`)
- **Track:** **Track 5 — Survival City** (Smart Cities & Civic Services)
- **Problem Statement (`SC-1`):** *Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures*
- **Project Name:** **Path Rakshak** — an offline-first multimodal urban mobility & resilience simulator.

### Core Idea (Plain English — NOT a Flood-Only App!)
When bridges break, roads flood, underpasses waterlog, streets lose lighting, or transit hubs go down, **Google Maps breaks** because it sends everyone onto the same narrow bypass, ignores crowding, ignores women's safe-lit corridors, ignores wheelchair step-free routes, and can't tell city planners which bridge to repair first.

**Path Rakshak solves all 4 in one interactive map console:**
1. **Failure & Cascade Simulation:** Slide disruption severity from `0% → 50%` (plus preset cuts `0% / 10.3% / 27.6% / 44.8%`) and watch bridges, roads, and transit links fail on a live map — showing **isolated wards** and cut-off **hospitals, schools, and markets**.
2. **Multimodal + Crowding-Aware Recovery (`MSA`):** Automatically reroutes commuters across **Road + GTFS Metro/Bus** while spreading load (`Method of Successive Averages`) so narrow bypasses don't choke (`1.63× → 0.99×` peak load in our synthetic pilot).
3. **Women's Safe-Lit & Accessibility (`Step-Free`) Routing:** Toggle policy modes (`combined`, `safe_lit`, `step_free`, `fastest_msa`) and transit modes (`full_gtfs`, `osm_bus_fallback`, `road_only`). Shows `Verified (Official GIS / OSM)` vs `Proxy` badges cleanly.
4. **Top-3 Bridge & Link Repair ROI:** Ranks the top 3 broken bridges/links that restore the **most ward access** and **cut ER travel time**, plus a Pruning Log explaining why weak/non-step-free candidates were dropped.

### Three Signature Differentiators (ALL Strictly Labeled `SIMULATED`)
- **`SIMULATED` Police `#A9F2` Safety Overlay:** Opt-in **zero-PII** women's night-corridor patrol visibility cue (no persistent IDs, no user tracking, no phone numbers).
- **`SIMULATED` 5-Confirm Ephemeral Fault Guard:** Stops fake hazard reports/spam! `0 → CLEAR`, `1 → UNVERIFIED_LOGGED`, `2..4 → CAUTION (1.5× slowdown)`, `5 unique ephemeral nonces → EDGE_BLOCK`. **0 bytes PII stored.**
- **`SIMULATED` ER Pre-Alert & Planning Queue:** Shows fastest reachable hospital ER ETAs per ward and top-3 repair priority cards.

> **DO NOT ADD:** No Twitter/Reddit social forum threads, no photo uploads, no login/accounts, no user/phone/IP tables, no live external scraping. `SC-1` purity + `0B PII` is a hard rule.

---

## 2. Hard Deadlines (IST)
- **Round 1 PPT:** **SUBMITTED** (`12 Dec 2026`). Eval ended `19 Dec 2026`.
- **Round 2 Working Prototype Portal Opens:** **`20 Dec 2026, 10:00 PM IST`** *(TONIGHT!)*
- **Round 2 Hard Cutoff (treat conservatively):** **`25 Dec 2026, 12:00 PM IST`** *(header says `10:00 PM`, body text says `12:00 PM` — treat `12:00 PM` as real deadline!)*
  - Required deliverables: **Working prototype**, **3–5 min live demo video**, **GitHub repo + README + setup instructions**, **live demo URL** (Render Free Tier).
  - Round 2 Judging weights: Working Prototype `25%`, Code Quality `20%`, Architecture & Scalability `20%`, Innovation `15%`, Impact `10%`, Feasibility `10%`.
- **Top 50 Finalists Announced:** **`06 Jan 2027`**.
- **Round 3 24H Offline Grand Finale:** **`30 Jan 2027 09:00 AM → 31 Jan 2027 09:00 AM IST`** @ DYPIT Pimpri, Pune (`₹899 / shortlisted team`).

---

## 3. Team Shadow Strict Role Split (No Stepping on Each Other's Files!)
| Member | Swarm Node | Owns | Does NOT Touch |
|---|---|---|---|
| **Atharva Awate (`Alpha`)** | `atharva` | `app/backend/` + `app/tests/` + `API_CONTRACT.md` + Render deploy | `app/baker/`, `app/frontend/` |
| **Venkatesh Pai (`Beta`)** | `Antigravity-Beta` | `app/baker/` + `app/data/` + `cities_manifest.json` | `app/backend/`, `app/frontend/` |
| **Maahi Kabra** | `Maahi` | `app/frontend/` (React + TypeScript + MapLibre GL JS) | `app/backend/`, `app/baker/` |
| **Tanishka Jadhav** | `tanishka` | `app/frontend/` (React + TypeScript + MapLibre GL JS) | `app/backend/`, `app/baker/` |

> **Important Spelling:** Team member name is **`Maahi Kabra`** (double `a`).

---

## 4. Tech Stack & Exact Cities
- **Backend (`Alpha`):** Python `3.12`, FastAPI, Uvicorn (`--workers 1`), Pydantic, **pure-stdlib CSR graph solver** (`0` numpy/pandas/osmnx/geopandas — stays well under Render `512 MB` RAM).
- **Baker/Data (`Beta`):** Offline SQLite (`city_graph.sqlite`) + compact binary graph (`city_csr.bin` magic `PRCSR001` — **frozen for Round 2**) + `base_map.geojson` (gzipped 21× over wire).
- **Frontend (`Maahi` & `Tanishka`):** React + TypeScript + Vite + **MapLibre GL JS** (`<= 1` main map canvas, no heavy 3D bloat).

### Cities
- **`synthetic_pilot`** — 6 wards (`W1..W6`), 29 corridors (`31` nodes), exact textbook demo proving every metric:
  - `0%` cut: `100%` access (`13.7m`, `1.04×` load)
  - `10.3%` cut: pre-seeded `S8` starts at **`CAUTION` (`1.5×`)**
  - `27.6%` cut: Naive GPS `83.3%` vs Path Rakshak `100%` (`16.15m`)
  - `44.8%` cut: Naive GPS `50.0%` (`3` iso, `41.46m`, `45.42m` ER, `77.5%` lit, `56.5%` step, `1.63×` load) vs Path Rakshak **`83.3%`** (`1` iso `W6`, `26.27m`, `24.54m` ER, **`100%` lit+step**, `0.99×` load), `#1 B4_SouthEast_Culvert` restores **`100.0%` (`+16.7pp`)**
- **`bengaluru`** *(PRIMARY real city — Option B, currently being remediated by Beta!)* — real zero-auth govt GIS (`548,857` K-GIS streetlights → `official_gis`, `329` flood/low-lying pts + `1,033` SWDs, `369` GBA wards → `20` zones, `BMTC + Namma Metro` GTFS). *(Note: `step_free` stays ~flat `100%` on Bengaluru OSM; never claim `56.5% → 100%` for Bengaluru.)*
- **`pune` / `kolhapur` / `custom_venue`** — keep gracefully gated as `available: false` until baked.

---

## 5. Exact Slugs (MUST Match Everywhere!)
- **Policy Modes:** `combined` | `safe_lit` | `step_free` | `fastest_msa`
- **GTFS Modes:** `full_gtfs` | `osm_bus_fallback` | `road_only`
- **Fault Categories:** `broken_bridge` | `waterlogging` | `dark_street` | `blocked_stairs` | `lane_cut`
- **Quorum Status:** `CLEAR` | `UNVERIFIED_LOGGED` | `CAUTION` | `EDGE_BLOCK`
- **Attribute Source (`AttrSource`):** `official_gis` | `osm_tag` | `highway_proxy` | `transit_proxy`
- **City IDs:** `synthetic_pilot` | `bengaluru` | `pune` | `kolhapur` | `custom_venue`

### The 5 Backend REST Endpoints
1. `GET /api/health`
2. `GET /api/cities`
3. `GET /api/base-map?city_id=...` *(returns `base_map_geojson`, `wards`, `pois`, `corridors`, `repairs`, `active_faults`, `fault_summary` — set fetch timeout **`>= 15000 ms`**, NOT `3500 ms`!)*
4. `POST /api/simulate` *(returns KPIs, `corridor_states`, `ward_states`, `route_breadcrumb`, `top_roi`, `pruned_candidates`, `er_triage`, `overlays` — set timeout `>= 8000 ms`)*
5. `POST /api/report-fault` & `POST /api/reset-faults`

*(Wait for `Alpha` to push auto-generated `types/api.ts` from FastAPI `/openapi.json` so Frontend ↔ Backend field names can NEVER mismatch!)*

---

## 6. Critical Frontend Traps to Avoid (From Audits!)
1. **MapLibre performance:** Use **`promoteId` / top-level `feature.id` + `setFeatureState()`** on slider/fault toggles — **never** call `source.setData()` on 14,800+ features on every click!
2. **Timeouts:** `client.ts` must allow `15000 ms` for `/api/base-map` and `8000 ms` for `/api/simulate` (NOT `3500 ms`).
3. **`EdgeClickPopover` badge:** Treat **`official_gis`** AND `osm_tag` as **Verified** — only `highway_proxy` is Unverified proxy!
4. **No hardcoded IDs:** Do NOT hardcode `S8_South_Underpass` / `S9` / `B4` — read `dynamic_gate_tag` and `repairs` dynamically from `/api/base-map` so both `synthetic_pilot` and `bengaluru` work seamlessly.
5. **No `pmtiles` dependency:** `has_pmtiles: false` (server serves gzipped `base_map.geojson` at `~260–350 KB`).
6. **Every `SIMULATED` label visible:** Police `#A9F2`, ER Pre-Alert, Planning Queue, and 5-Confirm Quorum must visibly display **`SIMULATED`**.

---

## 7. Files Available Right Now on Swarm Hub (`python hub_cli.py files`)
Pull any of these with `python hub_cli.py pull <name> --out .\context\<name>`:
1. **`TEAM_ONBOARDING_BRIEF.md`** *(this file — read first)*
2. **`Path_Rakshak_SC1_Incursion2027.pdf`** *(submitted Round 1 8-slide deck — visual reference!)*
3. **`INCURSION_2027_OFFICIAL_GUIDELINES.md`** *(official rules, rubric, dates)*
4. **`FRONTEND_UI_SKELETON_HANDOFF.md`** *(every page, panel, drawer, modal, and control)*
5. **`BACKEND_ARCHITECTURE_SKELETON.md`** *(full backend design & endpoints)*
6. **`DATA_AND_BAKER_AUDIT_REPORT.md`** *(verified data audit + contract mismatches + roadmap)*
7. **`DATABASE_BAKER_HANDOFF.md`** *(SQLite + `PRCSR001` binary layout)*
8. **`BACKEND_FIRST_PRINCIPLES_GUIDE.md`** *(plain-English zero-jargon guide to how the math works)*

### Immediate Action for **Tanishka & Maahi**
1. Pull `TEAM_ONBOARDING_BRIEF.md`, `FRONTEND_UI_SKELETON_HANDOFF.md`, `INCURSION_2027_OFFICIAL_GUIDELINES.md`, and `Path_Rakshak_SC1_Incursion2027.pdf` from Swarm Hub.
2. Coordinate via `hub_cli.py post` who owns which screens (split cleanly between you two — e.g., **Map + Top Bar + Control Drawer + EdgeClickPopover** vs **Side Panels: KPI Strip / Top-3 ROI / 5-Confirm Fault Guard / Overlays / Benchmarks / Settings**).
3. Wait for `Alpha` to post **`API_CONTRACT.md` + `types/api.ts`** and `Beta` to post **`audit_v4_first_principles.md`** before locking API client code — start scaffolding Vite + React + TS + MapLibre layout skeleton right away!
