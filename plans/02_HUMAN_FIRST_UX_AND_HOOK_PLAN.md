# Plan 2 of 4: Open-Minded Human-First UX, Product Hook & Feature Experience

> **Project:** Path Rakshak — `INCURSION 2027`, Track 5 (`SC-1`: Survival City)  
> **Team:** Team Shadow (`KIT's College of Engineering, Kolhapur`)  
> **Deadline:** **31 December 2026, 11:59 PM IST** (**Feature Freeze: 30 Dec 2026, 11:59 PM IST** — 24h demo/upload buffer)  
> **Plan 2 Budget:** **`16–18h` lean** (`MUST` core) · **`26–30h` nominal** (`MUST` + `HIGH-ROI`, **recommended**) · **~10–12h elapsed** with 3 parallel builders  
> **Mindset:** Open-minded, warm, calm, crystal clear from **7 years old to 70 years old**, zero Blender-like clutter, zero vibe-coder gimmicks, 100% honest data provenance.  
> **Portability Guarantee:** 100% self-contained ("any-PC executable"). Any Antigravity agent on any Windows/macOS/Linux laptop with this repo can execute every step below with zero missing context.  
> **Status:** PLANNING BLUEPRINT ONLY — zero edits were made to `app/`, `docs/`, `README.md`, or `render.yaml`.

---

## Table of Contents

1. [Context Capsule (For Any PC / Any Antigravity)](#1-context-capsule-for-any-pc--any-antigravity)
2. [Real-App Competitive Matrix & Path Rakshak's Unforgettable Hook](#2-real-app-competitive-matrix--path-rakshaks-unforgettable-hook)
3. [7-to-70 Usability, Jargon & Accessibility Audit (`file:line` Verified)](#3-7-to-70-usability-jargon--accessibility-audit-fileline-verified)
4. [Open-Minded Feature-by-Feature Experience Blueprint](#4-open-minded-feature-by-feature-experience-blueprint)
5. [Exact Debate Log (Where the 3 Sub-Agents Disagreed & Final Call)](#5-exact-debate-log-where-the-3-sub-agents-disagreed--final-call)
6. [Exact Agentic Execution Team Design](#6-exact-agentic-execution-team-design)
7. [BIG Visual Mermaid Diagrams](#7-big-visual-mermaid-diagrams)
8. [Step-by-Step Portable Execution Roadmap (Any-PC Instructions)](#8-step-by-step-portable-execution-roadmap-any-pc-instructions)
9. [Copy-Paste Execution Prompt](#9-copy-paste-execution-prompt)
10. [Anti-Gimmick / Anti-Bloat "Do NOT Do" List & Failure Contingencies](#10-anti-gimmick--anti-bloat-do-not-do-list--failure-contingencies)

---

## 1. Context Capsule (For Any PC / Any Antigravity)

### 1.1 Project Identity & Real Capabilities
- **System:** Path Rakshak — deterministic zero-PII, `PRCSR001` CSR-backed multimodal urban corridor recovery & fault-resilient routing engine. Single-origin Docker deployment (`./render.yaml` → `./app/Dockerfile`) serves both FastAPI backend and React + TypeScript + Vite + MapLibre GL JS SPA.
- **Active Baked Cities (verified in `README.md:155-190, 213-218`):**
  - **`synthetic_pilot` (6-Ward Demo):** `6` wards, `31` nodes, `98` directed edges, `49` total corridors (`29` primary road+bridge+GTFS-ride + `20` transit link rows), `6` POIs, `7` repair candidates.
    - At `44.8%` cut: `naive_gps` (`road_only`, `crowd=0`) = **`50.0%`** access, `3` isolated, `34.84m` avg, **`35.61m` ER**, `84.1%` lit, `56.5%` step-free, `1.63×` load.
    - `combined` + `full_gtfs` (`crowd=1`) = **`83.3%`** access, `1` isolated, `26.27m` avg, **`24.54m` ER**, **`100.0%` lit**, **`100.0%` step-free**, **`0.99×` load**.
    - After `#1 B4_SouthEast_Culvert` repair = **`100.0%`** access, `0` isolated, `20.82m` avg, **`19.18m` ER**, `100.0%` lit, `100.0%` step-free, `1.19×` load.
  - **`bengaluru` (Real City Option B BBox `[77.515, 12.905, 77.645, 13.015]`):** `10,510` nodes, `28,169` directed edges, **`14,376` corridors**, `20` demand zones, `55` POIs, `320,768 B` gzipped wire (`18.45×` compression). Raw data: `548,857` K-GIS streetlights (`official_gis`), `329` flood-vulnerable points, `1,033` SWDs, BMTC + Namma Metro GTFS. Honest note: only **`0.78%`** of raw Bengaluru OSM edges carry explicit `step_free` tags (`4.48%` `lit` OSM tags before K-GIS snap); most `step_free` values rely on disclosed `highway_proxy`.
    - At `44.8%` cut (`35.35%` realized road+bridge cut because elevated flyovers/bridges are shielded from surface waterlogging): `naive_gps` = **`40.0%`** (`12` isolated) → `combined` + `full_gtfs` = **`75.0%`** (`5` isolated, `96.8%` lit, `100.0%` step-free) → Top-1 repair (`B4_Nagarabhavi_Road` / `B3_Millers_Road_Underpa` / `B5_20th_Main_Road`) = **`80.0%`** (`4` isolated).
- **Operational Overlays:** `SIMULATED Police #A9F2` patrol cue, `SIMULATED ER Pre-Alert` triage card, `SIMULATED Planning Queue` Top-3 ROI repair ranking, and RAM-only `QuorumGuard` (5 unique salted SHA-256 ephemeral nonces, NFKC + regex PII scrubber returning HTTP `400`).

### 1.2 Verified Frontend Stack & Baseline
- **Path:** `app/frontend/` (22 source files under `src/`).
- **Runtime Dependencies (`app/frontend/package.json` — KEEP ZERO NEW HEAVY DEPS!):** `lucide-react@^0.468.0`, `maplibre-gl@^4.7.1`, `react@^18.3.1`, `react-dom@^18.3.1`, `react-router-dom@^6.28.0`.
- **Fonts Already Loaded (`app/frontend/index.html`):** `Bricolage Grotesque` (600, 700), `Newsreader` (400, 500, 600), `Plus Jakarta Sans` (400–700), `JetBrains Mono` (400, 500). Zero new font downloads needed!
- **Existing Palette (`app/frontend/src/index.css:1-26`):** Already a warm daylight editorial palette (`#fcfbf8` canvas, `#f4f0e6` map ground, `#2c5e4f` sage, `#b86b35` terracotta, `#b45309` amber, `#1e3a5f` indigo, `#9a2c20` danger). **Plan 2 refines hierarchy, contrast, readability, and map orientation — it does NOT rip out this tasteful foundation for a dark-mode/neon fad!**
- **Existing API Richness (No Backend Edits Required!):** `api.generated.ts` already returns `ward_states[].isolate_reason` (`physical_cut | accessibility_barrier | dark_only`), `corridor_states[].on_active_route / on_naive_route / load_ratio`, `RoiCandidateItem.est_cost_tier`, `pruned_candidates[].reason`, `simulation.solver_config`, `simulation.source` (`preset_cache | lru_cache | live_csr_solver | live_custom_od`), and `pii_stored_bytes: 0`.
- **Note on Repo-Specific Strings:** The strings `PRCSR001`, `213/213`, and literal `bengaluru` (only in a code comment at `InjectFaultModal.tsx:97`) do not currently appear in the 16 audited frontend TSX/CSS files. They belong inside optional `Engineer View` / `/benchmarks` metadata, NOT forced onto citizen screens.

### 1.3 Plan 1 Alignment & Sacred Invariants — DO NOT BREAK!
Plan 1 (`plans/01_CODE_QUALITY_AND_GITHUB_PLAN.md`) runs **before or strictly disjoint from** Plan 2:
1. **`PRCSR001` Binary Contract Frozen:** Never touch `app/backend/data_store.py`, `app/baker/bake_graph.py`, or `app/data/**`.
2. **`213/213` Exact `0.00` Parity:** Never modify `app/backend/csr_solver.py` or backend math.
3. **`api.generated.ts` SSOT:** Never hand-edit `app/frontend/src/types/api.generated.ts` or `app/backend/contracts/openapi.json`.
4. **`client.ts` & `mockFaultStore.ts`:** Plan 1 owns splitting the mock store and fixing the double `splitBaseGeoJson` pass in `client.ts`. Plan 2 makes **ZERO** edits to `app/frontend/src/api/client.ts` or `app/backend/**`.
5. **`0B PII` & `SIMULATED` Honesty:** Keep `pii_stored_bytes: 0` literal `0`, keep explicit `SIMULATED` labels on every patrol/ER/ROI operational overlay, keep `official_gis` / `osm_tag` / `highway_proxy` / `assumed_transit` distinctions honest, and never hide offline mock status.
6. **Zero New Runtime npm Packages:** Do NOT add `framer-motion`, `recharts`, `chart.js`, `d3`, `tailwindcss`, `zustand`, `radix`, or external tile SDKs. `package-lock.json` stays untouched!
7. **GitHub Privacy:** Keep `origin` **PRIVATE** until official Round 2 submission.
8. **Execution Note:** Because Plan 1 adds ESLint flat config and fixes `MapCanvas.tsx:53-73,352` hook deps + `removeFeatureState`, run Plan 1 first (or cherry-pick those cleanups first) so Plan 2 inherits green `npm run lint`, `typecheck`, and `build`.

---

## 2. Real-App Competitive Matrix & Path Rakshak's Unforgettable Hook

### 2.1 Verified Competitive Matrix
*(Every URL below was verified verbatim via live web search during Plan 2 planning — zero fabricated URLs or stats.)*

| App / Platform | Verified URL | What They Nail in UX | Where They Honestly Fail Citizens (Floods / Broken Bridges / Dark Streets / Stairs) | Borrow vs. Avoid for Path Rakshak |
| --- | --- | --- | --- | --- |
| **Google Maps** | [support.google.com/maps](https://support.google.com/maps) | Unmatched POI completeness, SOS alerts during major disasters, wheelchair-accessible transit option & elevator-outage alerts in select cities. | **Stale crisis ground truth & tragedy risk:** Verified real-world failure — on **Nov 24, 2024**, 3 people died on the Khalpur–Dataganj road (Bareilly–Budaun, UP) when GPS routed them ~50 ft off a flood-damaged/incomplete Ramganga River bridge lacking barricades ([The Hindu](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHJpDqgV7Epnz3M9YLUZ7kIv5M1UlL2nSy2wWwT23i4G_eTPj9WjUEOCzHuq8NUeQbUC8gFYsnnMGENbfJ699v8t5XoVV4j5Gno76ODU4rts54KBBJm0IgptaiwdYHXSWtmKUWLkOruuPLAApuThVu-J9YvzhhvR6NGgHtPyY1YaIuBbnHg8CXXTBIb4BDwu1NDDmxt_Y6ixdxLTLn3pwJQPPFI9FabfLjyLfyjWtfW6YjgA3oaZ2vCob3BVucaxY7EBqqRWqGMfZq1kvUr82DKzomL0e6-JUYjxbyS), [ThePrint](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFTHuQ6oe-fq5BCdLBsF4gfJBSS3RwOYNVfsVkRhPpBuX0HZW-N0npL_xUNC1aCD6ZalLNzG8BPr0elxSTbkToNscCPPfYG02hROwWk_dDBTYqV022sXcQOEJk5u_S8NBIhL_vV1FBcQA7LBAgtkN1qS3WGDFabnLDobqb0-nOJ5VvPrcdB)). Also no streetlight-weighted night walking, sparse micro-obstacles, heavy POI clutter, account expectations. | **Borrow:** Contextual warning banners & progressive disclosure sheets. **Avoid:** Cluttered POI soup, fake absolute certainty, burying `step-free` behind sub-menus. |
| **Apple Maps** | [apple.com/maps](https://www.apple.com/maps/) | **Gold standard for calm legibility:** muted desaturated base canvas, generous negative space, crisp typographic hierarchy, landmark turn cues, restrained low-glare night styling. | Ecosystem-locked; hides actionable layers behind deep sheets; lacks India hyper-local underpass/waterlogging routing, streetlight penalties, quorum hazard guards, and repair-ROI prioritization. | **Borrow:** Quiet muted base map so *only the active route and hazard pop*, progressive disclosure, low-glare night map tone. **Avoid:** Burying life-safety toggles (stairs/flood/darkness). |
| **Waze** | [waze.com](https://www.waze.com/) | Effortless crowdsourced hazard reporting, coordinate-locking on tap (marks where you *spotted* it), implicit clearing via flow speed. | **Friction vs. spam paradox:** Points/ranks create prank or traffic-deflection spam; false positives trigger **"cry wolf" fatigue**. Car-centric (poor for walkers, wheelchairs, dark lanes). | **Borrow:** Instant tap-location anchoring + "still there?" verification mindset. **Avoid:** Gamification points/leaderboards, 1-report instant road closures. |
| **Citymapper** | [citymapper.com](https://citymapper.com/) | **Human warmth & plain-language trip cues:** giant context-first `"Get Me Home"` button, `"Rain-Safe"` / `"Walk Less"` pills, conversational GO steps, low-cognitive-load cues. | Requires healthy live-API transit cities; not built for zero-feed disaster resilience, Indian underpass flooding, municipal streetlight audits, 5-neighbor quorum guards, or repair ROI. | **Borrow:** Warm everyday button language (*"Get me to help"*, *"Safe at Night"*), 1-tap routing pills. **Avoid:** Playful emoji clutter inside emergency ER workflows. |
| **Safetipin / MySafetipin** | [safetipin.com](https://safetipin.com) | Structured objective-first safety audits (Lighting, Openness, Visibility, People, Security, Walkpath, Public Transport, Gender Diversity, Feeling) + red/orange/green street scores. | **Audit-labor fatigue & privacy anxiety:** 9-question photo forms stall organic adoption; GPS-tracking anxiety deters vulnerable commuters; civic cynicism when dark spots remain unfixed. | **Borrow:** Grounding night safety in **physical municipal lighting** (`official_gis` K-GIS streetlights) + connecting gaps to civic fixability (ROI!). **Avoid:** Heavy 9-field forms, live tracking anxiety, black-box scores. |
| **Wheelmap** | [wheelmap.org](https://wheelmap.org) | **Best-in-class 3-second clarity:** traffic-light accessibility metaphor (Green/Yellow/Red/**Grey = unknown**), **zero account required** to contribute. | Single color misses segment-level nuance; huge unmapped "Grey deserts" in Indian cities (raw Bengaluru OSM has only `0.78%` explicit `step_free` tags). | **Borrow:** Zero-login access + **honestly showing `Unknown / Best guess` instead of lying green!** **Avoid:** Over-promising accessibility where tags are proxies. |
| **Google Flood Hub** | [floodhub.google.com](https://floodhub.google.com) · [research](https://sites.research.google/gr/floodforecasting/) | Free riverine (up to 7-day) & urban flash-flood forecasts across 150+ countries; clean open ethos. | **Macro-vs-micro action gap:** Tells you a basin/zone may flood, **NOT** *"is my underpass blocked and which lit step-free bus+bridge reaches ER?"* | **Borrow:** Honest forecasting framing + public-utility calm. **Avoid:** Static danger polygons with zero street-level detour action. |
| **Mappls (MapmyIndia)** | [mappls.com](https://www.mappls.com) | Hyper-local Indian addressing, junctions, weather/safety alert layers. | Still commercial live-feed navigation — lags sudden cloudbursts; doesn't unify zero-PII 5-neighbor quorum, K-GIS lighting, step-free equilibrium, and Top-1 culvert ROI in one calm view. | **Borrow:** Respecting Indian urban topology (underpasses, subways, elevated flyovers). **Avoid:** Super-app feature sprawl. |
| **Civic Flood Portals** (`Varunamitra` / `MumbaiFlood`) | [varunamitra.karnataka.gov.in](https://www.varunamitra.karnataka.gov.in) · [mumbaiflood.in](https://mumbaiflood.in) | Local rain gauges/SWD sensors, flood-vulnerable hotspot lists (Bengaluru), catchment/tidal modeling + crowdsourced flood maps (Mumbai). | **Point-vs-action & UX gap:** Static flooded-spot lists don't compute multimodal *road+bus+lit+step-free* recovery routes or survive low-bandwidth chaos calmly. | **Borrow:** Flood-prone low-lying vs elevated flyover honesty. **Avoid:** Dense GIS portals unreadable in 3 seconds during panic. |

### 2.2 The 5-Second Unforgettable Hook: **"Break the Road. Watch the Rescue."**
*(Replaces the static decorative SVG AND fake free-text inputs on `LandingPage.tsx` with a real-data, 0-ms-load interactive toggle card!)*

1. **Exact 5-Second Experience (works even while Render Free Tier cold-sleeps!):**
   - Headline stays calm and warm: **`Your safe way home`**.
   - Inside the hero map card sits **ONE tactile two-state switch**: **`Normal GPS`** | **`Path Rakshak`** *(caption: `Example: 6-ward flood · 45% roads closed · simulated`)*.
   - **State A — `Normal GPS`:** Calm muted neighborhood map shows flooded underpass/bridge softly washed out. Dashed orange GPS route slams into dead ends/dark lanes. Plain sentence underneath: **`"3 of 6 neighborhoods cut off. Hospital trip: 36 min."`** *(subtle exact line for judges: `50.0% access · 35.61m ER · 56.5% step-free`)*.
   - **State B — `Path Rakshak`:** One smooth morph shifts the solid sage-green route onto the high-ground bridge + bus link, visibly marked **Lit · Step-Free**. Sentence flips: **`"5 of 6 reach help — bright & step-free. Hospital trip: 25 min."`** *(exact: `83.3% access · 24.54m ER · 100% lit & step-free · 0.99× load`)*.
   - **Follow-Up Payoff Chip (appears calmly after flipping!):** **`Fix 1 culvert → 6 of 6 (100%)`** — tapping reveals `B4_SouthEast_Culvert` opening up (**`19 min` hospital trip / `19.18m`, `0` isolated**!).
   - **Action Row:** Primary **`Open Live Map →`** + two quiet deep-link pills: **`Try Bengaluru (14,376 roads) →`** and **`Nearest Hospital`**.
2. **Why It Lands Across All 3 Audiences in 5 Seconds:**
   - **7-year-old:** *"The road flooded, I flipped the switch, and the bus found a safe bright bridge to the hospital!"*
   - **70-year-old:** *"It keeps me off water, stairs, and dark lanes — and I don't need to sign up or type anything."*
   - **Judge:** *"OH — Google Maps can't do THAT! In one tap it solves flood detours, transit bridging, K-GIS night lighting, step-free access, AND identifies the single culvert fix that reconnects 100% of the city!"*

### 2.3 Two Rejected Alternative Hooks (Why They Lose as Primary)
| Alternative Hook | Strength | Why Explicitly Rejected as Primary | Where Reused |
| --- | --- | --- | --- |
| **Alt A: "11 PM Night-Walk Dial"** (Daylight ↔ Dark Street toggle) | Huge emotional resonance (Safetipin territory); showcases `548,857` K-GIS streetlights & `4.0×bt` darkness penalty. | Shrinks `SC-1` identity into *"just a women's safety app"* — hides flood recovery, transit bridging, wheelchair routing, and culvert ROI from the first 5 seconds. | **Reused as Act 2:** *Safe at Night* dusk map-tint feature on `/console`! |
| **Alt B: "Mayor's ₹1-Fix Button"** (Open 1 culvert, unlock wards) | Judges and civic planners love repair-ROI math (`83.3% → 100.0%` pilot; `75.0% → 80.0%` Bengaluru). | Fails 7yo & 70yo human warmth test — opens like a cold B2G engineering tool instead of *"Your safe way home"*. Citizens care about reaching family/ER *first*, civic fixes *second*. | **Reused as Payoff Chip** inside hero + full `/planner` page! |

### 2.4 Turning Constraints into Active Emotional Trust Hooks
| Honest Asset | Boring Legal Framing (Cut!) | Active Human Trust Framing (Ship!) | Always-Visible Caveat |
| --- | --- | --- | --- |
| **`SIMULATED` + Provenance** | *"Disclaimer: simulated operational overlays."* | **"No fake certainty. We tell you what's real vs. guessed."** *(Direct answer to the Bareilly–Dataganj bridge tragedy!)* Plain chips: `City data` (`official_gis`) · `Map tag` (`osm_tag`) · `Best guess` (`highway_proxy`) · `Bus rule` (`assumed_transit`) · `Simulated` (overlays). | No live rain gauges, GPS feeds, police, or hospital dispatch connected. Only `0.78%` of raw Bengaluru OSM edges have explicit `step_free` tags. |
| **`0B PII` Zero Tracking** | *"0B persistent PII, salted SHA-256 nonces."* | **"No sign-in. No tracking. Never remembers where you walked."** *(Solves Safetipin/maps surveillance anxiety.)* | Free-text note filter uses NFKC + regex; no regex catches every obfuscation, so don't type personal info. |
| **`5-Neighbor Quorum`** | *"RAM-only 5-confirm anti-burst QuorumGuard."* | **"One rumor can't close a road. Five neighbors confirm it first."** *(Solves Waze prank/spam fatigue without gamification!)* | Stored strictly in temporary RAM; restarts reset confirmations cleanly. Demo burst exists for walkthroughs. |

---

## 3. 7-to-70 Usability, Jargon & Accessibility Audit (`file:line` Verified)

### 3.1 Key Verbatim Jargon & Plain-Language Replacement Table
*(Curated top 38 high-impact strings across all 16 audited frontend files — every `file:line` and quote verified verbatim by Sub-Agent 1.)*

| # | `file:line` | Exact Current UI Text | Confused User | Plain Human Replacement (Default) | Optional `Engineer View` Detail |
| --- | --- | --- | --- | --- | --- |
| 1 | `App.tsx:54` | `"404 — Route Not Found"` | 7yo / 70yo | `"We couldn't find that page"` | `"HTTP 404 · Unknown SPA route"` |
| 2 | `App.tsx:60` | `"Open Recovery Console"` | 7yo / 70yo | `"Open Map"` | `"Route: /console"` |
| 3 | `AppShell.tsx:42` | `"Offline Mock (Forced)"` | 7yo / 70yo | `"Practice Mode (offline)"` | `"forceMock=true · local snapshot"` |
| 4 | `AppShell.tsx:44` | `"Offline Snapshot"` | 70yo | `"Saved Offline Map"` | `"API unreachable · bundled snapshot"` |
| 5 | `AppShell.tsx:45` | `` `API Online · ${health.rss_mb} MB` `` | 7yo / 70yo | `"Live"` (static green dot) | `` `FastAPI online · ${health.rss_mb} MB RSS` `` |
| 6 | `AppShell.tsx:83` | `"{ephemeralNonce.slice(0, 12)}… · 0B PII"` | 7yo / 70yo | `"Private · No Sign-In"` | `` `Nonce ${ephemeralNonce} · 0B PII` `` |
| 7 | `AppShell.tsx:107` | `"Nearest ER SOS"` | 7yo | `"Nearest Hospital"` (short `"ER"` mobile) | `"nearest_er (SIMULATED triage only)"` |
| 8 | `AppShell.tsx:117` | `"+ Flag Hazard"` | 70yo (vague) | `"+ Report Road"` | `"Submit to 5-confirm quorum guard"` |
| 9 | `AppShell.tsx:149,158,190` | `"Recovery Map"`, `"Fault Guard"`, `"Planner & EMS"` | 7yo / 70yo / Judge | `"Map"`, `"Reports"`, `"Repairs"` | Keep route URLs (`/console`, `/reports`, `/planner`) unchanged! |
| 10 | `AppShell.tsx:233,245,249` | `"Guard"`, `"Bench"`, `"Setup"` *(mobile)* | 70yo (mismatch) | 5-tab bar: `"Map"`, `"Reports"`, `"Safety"`, `"Repairs"`, `"More"` | `More` holds `Proof`, `Settings`, `Home` |
| 11 | `LandingPage.tsx:41` | `"INCURSION 2027 · SC-1"` | 7yo / 70yo | Move to footer; keep topbar calm | `"INCURSION 2027 · Track 5 · SC-1"` |
| 12 | `LandingPage.tsx:157` | `"5-Confirm Guard"` | 7yo / 70yo | `"How Fake Reports Are Blocked"` | `"5 unique nonces → EDGE_BLOCK"` |
| 13 | `LandingPage.tsx:173,185` | `"Pilot Access (44.8% Cut)"`, `"Peak Load (MSA)"` | 7yo / 70yo / Judge | `"Reach help in flood"`, `"Crowd balance"` (`"5 of 6"`) | `"synthetic_pilot 44.8% · 1.63× → 0.99× MSA"` |
| 14 | `RecoveryConsolePage.tsx:39-71` | *(silent drop of unmatched `?from=`/`?to=`)* | All | Gentle banner: `"Couldn't find '<name>' — showing whole city"` | `"Query param unmatched; defaulted"` |
| 15 | `ControlPanel.tsx:7,10` | `"Lit + Step-Free + MSA"`, `"Fastest + MSA"` | 7yo / 70yo | `"Balanced (Safe & Flat)"`, `"Fastest"` | `"combined"`, `"fastest_msa"` |
| 16 | `ControlPanel.tsx:14,15` | `"Full GTFS"`, `"OSM Bus"` | 7yo / 70yo / Judge | `"All Buses & Metro"`, `"Basic Bus Map"` | `"full_gtfs"`, `"osm_bus_fallback"` |
| 17 | `ControlPanel.tsx:20,21` | `"City Sweep"`, `"Custom A→B"` | 7yo / 70yo / Judge | `"Whole City"`, `"My Trip"` | `"city_sweep"`, `"custom_od"` |
| 18 | `ControlPanel.tsx:192,256` | `"Routing Policy"`, `"Transit Feed Mode"` | 7yo / 70yo | `"What matters most?"`, `"Buses available"` | `"policy"`, `"gtfs_mode"` |
| 19 | `ControlPanel.tsx:250` | `"Corridors Cut: {…} / {corridorsTotal}"` | 7yo / 70yo | `"Closed roads: X of Y"` | Exact cut ratio & count |
| 20 | `ControlPanel.tsx:288,321` | `"Naive: {…}%"`, `"Show Naive GPS Route Overlay"` | 7yo / 70yo | `"Normal GPS: X%"`, `"Compare with normal GPS"` | `"naive_routes_geojson overlay"` |
| 21 | `ControlPanel.tsx:333` | `"Police Ping #A9F2"` | 7yo / 70yo | `"Simulated Patrol Alert"` | `"SIMULATED Police Ping #A9F2"` |
| 22 | `ControlPanel.tsx:362` | `"View Step-by-Step Route Itinerary"` | 7yo / 70yo | `"See Turn-by-Turn Steps"` | `"Open RouteStepsDrawer"` |
| 23 | `MapCanvas.tsx:486` | `"Lightweight SVG Fallback Map (WebGL unavailable)"` | 7yo / 70yo | `"Lite Map View (live routes, low-graphics mode)"` | `"WebGL unavailable · SVG projector"` |
| 24 | `MapCanvas.tsx:513` | `["Origin", "GTFS Hub", "Nearest ER"]` | 7yo / 70yo | `["Start", "Bus Stop", "Hospital"]` | Fallback breadcrumb pre-simulate |
| 25 | `MapCanvas.tsx:596` | `` `${topRoi.display_name} (+${topRoi.delta_access_pp}pp)` `` | 7yo / 70yo | `"{name} helps +{X}% more people"` | `` `delta_access_pp: +${val}pp` `` |
| 26 | `EdgeClickPopover.tsx:10` | `` `Unverified proxy (${source})` `` | 7yo / 70yo | `"Best guess (not yet ground-checked)"` | Raw `lit_source` / `step_source` |
| 27 | `EdgeClickPopover.tsx:68,73` | `"Load Ratio"`, `"Quorum Count"` | 7yo / 70yo | `"How crowded"`, `"Confirmed by"` (`0/5`) | `"MSA load_ratio"`, `"unique_sessions/threshold"` |
| 28 | `RouteStepsDrawer.tsx:53,99` | `"Crowding-aware order"`, raw `"{step.lit_source}"` | All | `"Less crowded route"`, plain `"City data"` / `"Best guess"` | Raw enum chip |
| 29 | `InjectFaultModal.tsx:12,275,327` | `"Lane Cut"`, `"Demo 5-Session Burst (5 unique nonces → EDGE_BLOCK)"`, `"Submit Fault"` | 7yo / 70yo | `"Road Narrowed"`, separate `"Demo: pretend 5 neighbors confirmed"`, `"Send Report"` | `"lane_cut"`, `"session_burst=5"` |
| 30 | `InjectFaultModal.tsx:279` | `"Optional Note (max 80 chars · 0B PII)"` | 7yo / 70yo | `"Short note (no phone numbers or emails)"` | `"maxLength=80 · NFKC regex guard"` |
| 31 | `FaultGuardPage.tsx:129,168` | `"Edge Blocked (≥5)"`, `"1 = UNVERIFIED_LOGGED (1.0×) · 2–4 = CAUTION (1.5×) · ≥quorum unique nonces = EDGE_BLOCK."` | 7yo / 70yo | `"Closed by 5+ neighbors"`, `"1 person: noted · 2–4: warning · 5+ different people: closed"` | Raw state machine enum legend |
| 32 | `FaultGuardPage.tsx:176,200` | `"Test 6× Spam From 1 Session"`, `"Reset & Restore Auto Gate"` | 70yo / Judge | `"Try 6 fake reports (same device)"`, `"Undo demo & restore roads"` | `"6 POSTs same nonce"`, `"restoreAutoGate=true"` |
| 33 | `PlannerRoiPage.tsx:42,63,98` | `"Wards: +{…}"`, `"Algorithmic Pruning Log"`, `"Delta vs Naive"` | 7yo / 70yo | `"Wards reconnected"` *(sign-safe!)*, `"Roads skipped"`, `"Time saved vs normal GPS"` | Raw `delta_isolated_wards`, pruning enum |
| 34 | `WomenSafetyPage.tsx:61,113` | `"Local Ephemeral Session Token..."`, `"Live Police Payload Inspector"` | 7yo / 70yo | `"Your temporary code (never shared)"`, plain summary + collapsible `"Technical payload"` | `"ephemeralNonce"`, raw JSON |
| 35 | `BenchmarksPage.tsx:20,30,87,90` | `"50k CSR Bench:"`, raw `simulation?.city_id`, `"4.0×bt"`, `"MAX_BPR_RATIO=2.5"` | 7yo / 70yo | `"Big-city speed test"`, friendly city name, plain sentences + collapsible math details | Exact solver constants & `source` |
| 36 | `SettingsPage.tsx:96,118,132` | `"API Base URL (blank = Vite proxy /api)"`, `"Force Offline Mock Mode"`, `"Regenerate Ephemeral Session Nonce"` | 7yo / 70yo | Move URL + nonce into `"Advanced"` fold; `"Practice Mode (no internet needed)"` | Raw config controls |
| 37 | `SettingsPage.tsx:165` | `"Open-Source Licenses & AI Disclosure (Guideline #05)"` | 7yo / 70yo | `"Credits & AI Help"` | `"Licenses & Guideline #05"` |
| 38 | `FaultGuardPage.tsx:20` *(UX bug!)* | *(silently targets `baseMap?.corridors[0]` without naming road)* | All | Show exact road name selector (`targetCorridor.display_name`) before clicking! | Corridor ID shown in Engineer View |

### 3.2 Per-Screen Cognitive Load Scorecard (Current Baseline → Target)
| Screen | Now (1–10) | Main Friction Found (`file:line`) | Target After Plan 2 |
| --- | :---: | --- | :---: |
| `LandingPage.tsx` | **8.0** | Fake free-text inputs (`:7-8,134-149`) silently fail; static decorative SVG (`:96-128`) hides the real hook; jargon strip (`MSA`, `44.8% Cut`). | **9.5** |
| `AppShell.tsx` | **4.5** | 6+ topbar pills/buttons wrap on `390×844`; **7 cramped mobile nav tabs** (`:222-251`); `12×12px` nonce refresh icon (`:84-97`). | **9.0** |
| `RecoveryConsole` + `ControlPanel` | **3.5** | **~19 controls + 12 numbers** crammed in `376px` box (`ControlPanel.tsx:70-364`); no Reset button; `See Steps` scrolled off-screen; default `city_sweep` hides A→B. | **9.0** |
| `MapCanvas.tsx` | **5.0** | Flat `#f4f0e6` void (`:67`); **all 3 routes dashed** (`:235,248,266`); zero legend; unlabeled color-only POIs (`:276-302`); `.console-right-stack { display: none; }` **hides Layers/ER/ROI on mobile** (`index.css:610-612`). | **9.0** |
| `EdgeClickPopover.tsx` | **5.0** | Raw enums (`highway_proxy`, `Load Ratio`, `Quorum Count`); no Escape close; collides with mobile zoom controls (`index.css:613-617`). | **8.8** |
| `RouteStepsDrawer.tsx` | **6.0** | Raw `step.lit_source` (`:99`); missing `role="dialog"`, backdrop click-close, focus trap. | **9.0** |
| `InjectFaultModal.tsx` | **4.5** | Citizen form mixes in raw `"Demo 5-Session Burst"` (`:275`); raw `<select>` instead of friendly icons; missing focus trap & `aria-describedby`. | **8.8** |
| `FaultGuardPage.tsx` | **5.5** | Unnamed `corridors[0]` test target (`:20`); destructive reset with no confirm/undo (`:186-193`); text-only quorum rules. | **9.0** |
| `PlannerRoiPage.tsx` | **6.5** | Sign ambiguity on `delta_isolated_wards` (`:42`); raw pruning reason enums; unused `est_cost_tier`; no 1-click flood CTA at `0%`. | **9.0** |
| `WomenSafetyPage.tsx` | **6.0** | Raw JSON leads page (`:115-128`) instead of plain privacy summary; repeated raw `highway_proxy` chips. | **9.0** |
| `BenchmarksPage.tsx` | **4.0** | Raw `synthetic_pilot` ID (`:30`); dense inline text; zero visual comparison bars; math jargon exposed unconditionally. | **8.8** |
| `SettingsPage.tsx` | **6.0** | Mixes simple city/practice toggles with dev URL/nonce; reset fires with no confirm (`:134-141`). | **8.8** |

### 3.3 Visual & Accessibility (A11y) Audit Summary (`index.css` & TSX)
- **Font-Size Floor Violations (70yo Readability!):** Multiple elements sit at **`10px`** (`.badge-simulated`, `.mobile-nav-item`, `ControlPanel.tsx:209,283-314`, `RouteStepsDrawer.tsx:98`, `WomenSafetyPage.tsx:100`) and **`10.5–11px`**. **Fix:** Floor = **`12px`** for labels/hints/nav (min `11px` only on tight uppercase status pills), **`14px`** controls, **`15px`** body text.
- **Confirmed WCAG AA Contrast Fails (`index.css`):**
  - `.btn-danger` (`#ffffff` on `#b86b35`, `index.css:16,302-306`): **`~4.04:1` → FAIL AA!** Switch to `#9a2c20` (`~6.8:1+`).
  - `--text-muted` on `--bg-muted` (`#78716c` on `#f1ede4`, `WomenSafetyPage.tsx:61`): **`~4.11:1` → FAIL AA!** Darken muted text token to `#5d5f5b` (`~5.5:1+`) or `#66605a`.
  - `.frosted-panel` over dark corridors (`rgba(255,255,255,0.84)` over `#9a2c20`): **`~3.67:1` → FAIL AA!** Bump alpha to **`0.94`** (protects dusk mode too!).
  - `.badge-simulated` (`#b45309` on `#fef3c7` at `10px`, `index.css:223-228`): razor-edge **`~4.51:1`** — darken text to **`#92400e`** (`~6.1:1+`) and bump size to `11px`.
  - Token drift: unify `#2d6a4f` (`AppShell.tsx:56,177-178`, `InjectFaultModal.tsx:308`) → `var(--accent-sage)` (`#2c5e4f`).
- **Color-Only Encoding Fix:** `MapCanvas.tsx:288-298` differentiates Hospital / School / Market POIs solely by circle color (`#9a2c20`, `#1e3a5f`, `#b45309`). **Fix:** Add crisp letter/symbol markers (`H`, `S`, `M` or distinct shapes) + hover/click labels for colorblind accessibility.
- **Tap Target Fixes (WCAG 2.2 AA `24px` min; mobile `44×44px` target):**
  - `AppShell.tsx:84-97` nonce refresh icon: `12×12px` → **`>=36×36px`** (`44px` on mobile).
  - `ControlPanel.tsx:90,242,264` chips & `:338` Police Ping pill: `~21–24px` → **`>=36px`** desktop / **`44px`** mobile.
  - `AppShell.tsx:133` offline Retry button: `~22px` → **`>=32px`**.
  - `EdgeClickPopover.tsx:48`, `RouteStepsDrawer.tsx:56`, `InjectFaultModal.tsx:200` close `X` buttons → **`>=36×36px`**.
  - `MapCanvas.tsx:219` `corridors-hit` invisible touch line: `10px` → **`20px`** (`24px` on coarse pointer!).
- **Motion, Semantics, ARIA & Keyboard:**
  - Honor `prefers-reduced-motion` on `map.flyTo` (`duration: 0`), dusk background transitions, and `.btn`/`.glass-tile` transitions.
  - Add **`<h1>`** on `FaultGuardPage`, `PlannerRoiPage`, `WomenSafetyPage`, `BenchmarksPage`, and `SettingsPage` (currently jump straight to `<h2>`!).
  - Add `role="dialog"` + `aria-modal="true"` + focus trap + return-focus + backdrop click-close on `RouteStepsDrawer` and focus trap + `aria-labelledby` + `aria-describedby` on `InjectFaultModal`; add Escape key close on `EdgeClickPopover`.
  - Add `aria-live="polite"` for `"Updating routes…"` and KPI updates; add `role="img"` + `aria-label` on hero/fallback SVGs.

### 3.4 Progressive Disclosure Architecture (2 Calm Layers)
- **Layer 1 — Default `Human View` (7yo to 70yo friendly):**
  - Plain labels, ~7 core controls in Map panel (`Where?`, `What matters most?`, `How bad is the flood?`, `See Turn-by-Turn Steps`, `Reset`, compact 2-card summary + quiet `Compare normal GPS` switch).
  - Always shows honest **`Simulated`** pill on patrol/ER/ROI overlays + plain provenance tags (`City data`, `Map tag`, `Best guess`, `Bus rule`).
  - Always shows **`Live`** / **`Saved Offline Map`** / **`Practice Mode`** honesty status.
- **Layer 2 — Optional `Engineer View` toggle (1 pill in topbar, `sessionStorage`-persisted, default `false`):**
  - Reveals: full `ephemeralNonce` + rotate button, raw enum IDs (`combined`, `full_gtfs`, `osm_bus_fallback`, `road_only`, `highway_proxy`), full 4-KPI grid incl. `Peak Load (MSA)` & `solve_latency_ms`, `corridors_cut / total`, `Demo 5-Session Burst`, raw JSON payload, `simulation.source`, `MAX_BPR_RATIO=2.5` & `4.0×bt` notes.
  - **Zero truth hidden!** Even with `Engineer View` OFF, `/benchmarks` stays 1 click away (`Proof`).

---

## 4. Open-Minded Feature-by-Feature Experience Blueprint

### 4.1 All 11 Core Experiences

| # | Feature | User Goal | First-Second Feeling | Visual / Sensory / Motion Experience | Micro-Copy Example | States Covered | Honest Engineering Behind It | Dec 31 Tier & Hours |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **1** | **Arrival / Entry** (`LandingPage.tsx`) | Understand Path Rakshak & launch in 1 tap | Warm, calm, *"Wait — Google Maps can't do THAT!"* | Centered warm daylight card; tighten `.drop-title` `2.15s → 1.15s`; **real-data interactive `Normal GPS` ↔ `Path Rakshak` map toggle** + **`Fix 1 culvert → 6 of 6`** payoff chip; replace free-text inputs with 1-click launch buttons. | *"Your safe way home"* · *"3 of 6 cut off · 36 min ER"* ↔ *"5 of 6 reach help · 25 min ER"* · *"Open Live Map →"* | Idle (`Normal GPS` / `Path Rakshak` / `Culvert Fix`), offline badge, keyboard focus, reduced-motion. | Baked exact `synthetic_pilot` @ `44.8%` snapshot JSON (**0 ms load**, no Render cold-start wait!); deep links with `?mode=&cut=`. | **MUST** · `2.5–3.0h` |
| **2** | **City Switching** (`AppShell.tsx`, `SettingsPage.tsx`) | Toggle intuitive `6-Ward Demo` ↔ real `Bengaluru` | Seamless zoom from storybook neighborhood → real metropolis | Plain labels: `"6-Ward Demo"` vs `"Bengaluru (14,376 roads)"`. Keep map mounted with translucent pill *"Loading Bengaluru roads…"* + gentle `flyTo` (`500–650ms`, `0ms` reduced-motion). Unbaked Pune/Kolhapur shown muted only in Settings. | *"Switching to Bengaluru (14,376 roads)…"*; quiet badge *"Demo: 6 wards"* / *"Real OSM + K-GIS"* | Ready, loading (abort prior via `mapAbortRef`), offline fallback notice, Settings unavailable note. | Existing `apiClient.getCities()`, `baseMap`, `center`, `zoom`. Zero backend changes. | **MUST** · `1.5h` |
| **3** | **Journey & Emergency ER** (`ControlPanel.tsx`, `AppShell.tsx`) | Choose whole city, A→B trip, or nearest hospital fast | Helpful local guide + calm unmistakable red ER path | Plain tabs: **`Whole City`** · **`My Trip`** · **`Hospital`**. Topbar **`Nearest Hospital`** (`ER` on mobile) in `#9a2c20` (no neon blink!). ER mode auto-focuses route + opens `SIMULATED` ER ETA card vs normal GPS. | *"Nearest open ER: Central Trauma ER · 25 min (normal GPS: 36 min)"* · *"Simulated pre-alert"* | Whole-city, A→B (POIs grouped first + swap), ER active, unreachable ward suggestion (*"Try Repair #1"*). | Existing `queryKind`, `originWard`, `destinationId`, `overlays.simulated_er_pre_alert`, `?sos=1`. | **MUST** · `2.0h` |
| **4** | **Crisis Unfolding** (`MapCanvas.tsx`, `ControlPanel.tsx`, `RouteStepsDrawer.tsx`) | Watch what broke, why GPS failed, why detour wins | Instant *"aha!"* — zero spreadsheet reading | Story presets: **`Normal (0%)`** · **`Heavy Rain (10%)`** · **`Bridge Out (28%)`** · **`Major Flood (45%)`** (slider tucked under *"Fine-tune"*). Fix 3-way dashed confusion: **Active Safe = SOLID `#2c5e4f` `4.5px` + white `8.5px` halo**, **Normal GPS = dashed `#b86b35`**, **Cut = dashed `#9a2c20`**. Compact floating delta + 1-line deterministic **"Why this route?"** explainer + 4-item legend + clickable labeled POIs + ward `isolate_reason` tooltip. | *"Example: Major Flood (45% closed) — tap Normal to clear."* · *"Avoids 3 closed roads & dark lanes; uses bus link to prevent crowding."* | `0% → 45%` debounced drag, preset tap, GPS compare toggle, edge click, ward isolation reason (`physical_cut` / `accessibility_barrier` / `dark_only`). | Existing `SimulateResponse` (`corridor_states`, `ward_states[].isolate_reason`, `kpis.naive_*`, `routes_geojson`). Zero new deps. *(Optional 1-shot step replay = `HIGH-ROI` +1.5h)* | **MUST** · `4.5–5.5h` *(+`1.5h` replay HIGH-ROI)* |
| **5** | **Safe at Night + Simulated Patrol** (`WomenSafetyPage.tsx`, `ControlPanel.tsx`) | Pick lit evening path + optional zero-PII patrol cue | Reassuring, respectful, lamplight calm — zero surveillance vibe | Mode tile: **`Safe at Night`** (*"Bright streets & bus hubs"*). Map-only **soft dusk slate tint** (`#26323e`) with warm lamplight lit corridors (`#f4c95d`) when `safe_lit` active; floating cards stay crisp white `0.94` alpha! `WomenSafetyPage` leads with plain ✓/✗ privacy card; raw JSON inside collapsible `<details>`. | *"Share anonymous alert with simulated patrol (#A9F2)"* · *"✓ Street name · ✗ Name · ✗ Phone · ✗ History"* | OFF (default), ON (top pill + card), rotate temp code, inspect collapsed JSON, empty all-lit state, honest `City data` / `Best guess` chips. | Existing `safe_lit`, `policePing`, `ephemeralNonce`, `overlays.simulated_police_a9f2` (`commuter_identity: null`). | **MUST** `2.5h` *(+`1.0h` dusk map tint `HIGH-ROI`)* |
| **6** | **Wheelchair / No Stairs** (`ControlPanel.tsx`, `MapCanvas.tsx`, `RouteStepsDrawer.tsx`) | Truly step-free path + honest notice if only stairs remain | Seen, respected, first-class mode | Tile: **`No Stairs`** (*"Wheelchair, stroller & knee-friendly"*). Emphasize stair-blocked edges clearly when active. Big friendly drawer icons (`Step-free ✓`, `Stairs avoided`). Callout any `accessibility_barrier` ward clearly + point to `#1` repair. | *"1 neighborhood only reachable via stairs under this flood."* · *"Flat & step-free · Best guess (osm proxy)"* | ON/OFF, stair layer emphasis, `accessibility_barrier` notice, honest proxy caveat (`0.78%` explicit Bengaluru tags!). | Existing `step_free`, `step_source`, `kpis.step_free_share_pct`, `ward_states[].isolate_reason`. | **MUST** · `1.5h` |
| **7** | **Best Fix First (Repair ROI)** (`PlannerRoiPage.tsx`, `MapCanvas.tsx`) | See which ONE repair reconnects the most people | Empowering immediate cause-and-effect | Map card + active top pill when previewing: **`"Previewing fix: South Underpass · [Exit Preview]"`**. Surface unused `est_cost_tier` chip! Sign-safe wording (`"Wards reconnected"` via `Math.abs`). Plain-English skipped reasons (`non_step_free`, `zero_static_gain`, `capped_low_relief`). CSS comparison bars on ER triage table. | *"If crews can fix only one road today, start here."* · *"All roads open — try Major Flood to rank repairs."* | Top-3 cards, active `?repair=` preview, exit preview, collapsible plain skipped log, empty `0%` state with 1-tap flood button. | Existing `overlays.simulated_planning_roi`, `est_cost_tier`, `pruned_candidates`, `previewRepairId`. | **MUST** · `2.5h` |
| **8** | **5-Neighbor Hazard Reporting** (`InjectFaultModal.tsx`, `FaultGuardPage.tsx`) | Report hazard in 10s; prove 1 spammer can't fake a closure | Fair, tamper-proof, effortless even for a 7yo | **5-dot visual quorum meter** (`●●○○○ 2 of 5 neighbors`)! 5 friendly icon buttons in modal (Bridge, Flood, Dark, Stairs, Narrowed). Separate Judge `"Demo: 5 neighbors confirm"` inside labeled demo strip (hidden or muted for casual citizens). Show **exact road selector name** on `FaultGuardPage` (fixes `corridors[0]` bug!). Keep live email/phone blocker. Confirm/Undo before Reset. | *"1 voice: noted · 2–4: warning · 5 different people: closed"* · *"Spam blocked! 6 taps from 1 device = still 1 voice."* | Searchable road list (keeps Bengaluru preselection!), 5 icon chips, PII `400` inline block, single submit vs demo burst, spam proof log, Undo/Reset confirm. | Existing `reportFault`, `resetFaults`, `quorum_threshold`, `raw_confirmations` vs `unique_ephemeral_sessions`, `pii_stored_bytes: 0`. | **MUST** · `3.0h` |
| **9** | **Proof / Technical Benchmarks** (`BenchmarksPage.tsx`) | Verify hard numbers, speed, math & Round 1→2 honesty | Calm editorial lab — zero hacker gauge noise | Keep off main citizen screens (`/benchmarks` = **`Proof`**). Pure-CSS proportional bars (**Path Rakshak vs Normal GPS** — zero chart library!). 4 clean health tiles (`RAM`, `Graph`, `Solve Time`, `50k Test`). Surface `simulation.source` & friendly city name (fix raw `synthetic_pilot`). Explicit offline snapshot banner when mock active. | *"For engineers & judges: live timing, solver math & honest baseline comparison."* | Live API ping, loading, empty sweep fallback, horizontal scroll on mobile, collapsible Round 1→2 math details. | Existing `health`, `benchmark_rows`, `kpis`, `solver_config`, `source`. | **HIGH-ROI** · `1.5–2.0h` |
| **10** | **Mobile (`390×844`) vs Desktop (`1280×800`)** (`AppShell.tsx`, `index.css`, `ControlPanel.tsx`) | Effortless one-handed phone AND commanding projector | Native, spacious, zero cramped chrome | **Desktop:** slimmer `340–356px` left panel (~70% map visible), non-colliding `EdgeClickPopover`. **Mobile:** 1-row topbar (Brand + City + `ER`), **5 thumb-friendly bottom tabs** (`Map | Reports | Safety | Repairs | More`, `>=44px`), **2-snap collapsible bottom sheet** restoring **Layers, ER & #1 Fix** (no longer `display: none`!). | Mobile peek: *"5 of 6 reach help · 25m ER · Controls ↑"* | Collapsed/expanded sheet (`useState`, zero drag lib), `More` popover, safe-area inset, zero horizontal overflow across all 7 routes. | Pure CSS media queries + small React toggle state — zero new deps. | **MUST** · `3.5–4.5h` |
| **11** | **Empty / Loading / Error / Offline / WebGL Fallback** (`MapCanvas.tsx`, `SvgFallbackMap.tsx`, `AppContext.tsx`) | Never hit a dead end, blank box, or fake fallback | Resilient even offline or on low-graphics laptops | Non-blocking pill *"Updating routes…"* (keeps prior route visible at 65% opacity!). Clear error alert with **`Retry`**. Clear Practice vs Offline Snapshot banner. **NEW ~60-line real GeoJSON-to-SVG projector (`SvgFallbackMap.tsx`)** replacing hardcoded fake Bezier curves (cap ~700 background edges for Bengaluru speed!). | *"Lite Map View (no 3D graphics needed) · Showing live routes"* · *"Server offline — exploring saved map. [Retry]"* | `loadingMap`, `loadingSim`, `simError` + retry, `forceMock`, `isOfflineMock`, empty lists, `webglFailed` / `webglcontextlost`, `404`. | Pure TS projection over existing `baseGeoJson` + `simulation` GeoJSON! Zero deps. | **MUST** `1.5h` + **SVG Fallback HIGH-ROI** `2.0h` |

### 4.2 Independent Planner Verdict on Optional Expressive Ideas
- **Atmospheric / Time-of-Day Shifts:** **YES — strictly scoped, map-canvas-only.** Warm daylight editorial default everywhere (`#fcfbf8` / `#f4f0e6`). ONLY when **`Safe at Night`** (`safe_lit`) is toggled, gently shift the **map canvas** to low-glare dusk slate (`#26323e`) with warm lamplight lit corridors (`#f4c95d`), keeping floating cards high-contrast white (`rgba(255,255,255,0.94)`). Instant switch under `prefers-reduced-motion`. **NO** global dark-mode toggle or clock slider. *(Safety fallback: if dusk contrast looks muddy on Bengaluru during Audit Round 1, swap to soft cool twilight `#e3e9ef` in 1 line.)*
- **Map Context (Offline Vector-Only vs External Tiles):** **OFFLINE VECTOR-ONLY — NEVER rely on online raster/vector tiles.** External tile CDNs violate the offline-first flood promise and risk blank boxes at the hackathon venue. Instead: (a) keep `synthetic_pilot`'s warm non-data park/river shapes aligned with the Landing hero, (b) render **real ward centroid name labels** + **clickable labeled POI markers (`H`/`S`/`M`)** on **both** `synthetic_pilot` and `bengaluru` directly from existing bundled GeoJSON (`0` network calls, `0` extra MB!).
- **Sound / Haptics:** **CUT.** Silent by default. Hackathon halls are noisy/shared, autoplay startles judges, and visual clarity beats gimmicks.
- **Guided First-Run Onboarding:** **Zero-modal live hint chip ONLY — CUT 3-step modal tours.** One small dismissible chip on `/console`: *"Tip: tap **Major Flood** to watch roads reroute, or tap any road to inspect it."* Clears on first click or `×` (`sessionStorage`, `0B PII`).
- **Brand Visual Direction:** **Civic craft & calm confidence** (Apple Maps calm × Citymapper warmth × Wheelmap honesty). Keep existing fonts (`Bricolage Grotesque` / `Newsreader` / `Plus Jakarta Sans` / `JetBrains Mono` with `tabular-nums`), warm daylight base, `1px solid #d4ccbc`, `rgba(255,255,255,0.94)` cards, gentle `cubic-bezier(0.22, 1, 0.36, 1)` motion (`160–260ms` panels, `500–650ms` `flyTo`).

---

## 5. Exact Debate Log (Where the 3 Sub-Agents Disagreed & Final Call)

| # | Creative Tension | Sub-Agent 1 (7-to-70 Simplicity) | Sub-Agent 2 (Competitive Hook) | Sub-Agent 3 (Feature & Team) | Lead Planner Final Verdict |
| --- | --- | --- | --- | --- | --- |
| **1** | **Landing Hero: 1-Click Launcher vs. Interactive Toggle** | Drop fake free-text inputs; offer calm 1-click buttons so nobody hits silent dead-ends. | Replace decorative SVG with interactive **`Normal GPS` ↔ `Path Rakshak`** toggle + **`Fix 1 culvert`** chip. | Keep centered editorial card; tighten `.drop-title` to `1.15–1.3s`; replace fake inputs with real pickers or intent pills. | **FUSED:** Real-data **`Normal GPS` ↔ `Path Rakshak`** toggle + **`Fix 1 culvert → 6 of 6`** payoff chip + **`Open Live Map →`** + 2 quiet pills (`Try Bengaluru →` · `Nearest Hospital`). Zero fake inputs! |
| **2** | **Hero Numbers: Rounded vs. Exact Decimals** | Plain words (`5 of 6`, `25 min`) — no `MSA` or `pp` jargon for 7yo/70yo. | Judges love cross-checking exact `83.3%`, `24.54m`, `35.61m` vs `README.md`. | Plain primary labels with `tabular-nums` & technical page separate. | **BOTH (Hierarchical):** Bold headline **`5 of 6 reach help · 25 min ER (was 36)`** + quiet muted subline **`83.3% · 24.54m vs 35.61m · 0.99× load`** (or exact line under `Engineer View` / hover + `/benchmarks`). |
| **3** | **`Engineer View` Default & `SIMULATED` Badge Fatigue** | Default Human View (`engineerView=false`); cut 10 repeating amber badges to calm `"Demo Data"` tone. | Turn `SIMULATED`, `0B PII`, & `5-Neighbor Quorum` into **active trust hooks** — never hide honesty! | Always keep `SIMULATED` explicit; tuck JSON inside `<details>`. | **DEFAULT HUMAN + ALWAYS HONEST:** Keep `Engineer View` default `false` (hides raw nonces, `gtfs_mode`, `MSA`, JSON, demo-burst internals), **never hide `Simulated` or provenance!** Darken badge text to `#92400e` (`>=6.1:1`) & use calm plain tags (`City data`, `Map tag`, `Best guess`, `Bus rule`, `Simulated`). |
| **4** | **Dusk Map Tint in *Safe at Night*** | Warns `.frosted-panel` (`0.84`) fails contrast over dark lines! | Endorses subtle Apple-Maps-calm low-glare night switch ONLY in `safe_lit`. | Recommends map-only `#26323e` dusk slate + `#f4c95d` lit corridors (`HIGH-ROI`, `~1h`). | **SHIP AS `HIGH-ROI`:** Map-canvas-only dusk tint paired with `.frosted-panel` alpha **`0.94`** (AAA card contrast!) + instant 1-line cool-twilight fallback (`#e3e9ef`) if Bengaluru audit spots muddiness. |
| **5** | **Default Map Severity (`44.8%` vs `0%`)** | `44.8%` on load might make a 70yo think the app is broken! | Instant flood tension shows the rescue immediately without forcing a slider drag. | Story presets (`Normal`, `Heavy Rain`, `Bridge Out`, `Major Flood`) clarify intent. | **KEEP `44.8%` + CALM BANNER:** Keep `44.8%` default for instant judge magic & URL parity, **plus** a 1-line scenario banner: *"Example: Major Flood (45% roads closed) — tap Normal (0%) to clear."* + **`Reset`** button. |
| **6** | **Solid vs. Dashed Active Route** | Visual hierarchy must instantly separate safe path from blocked/normal GPS. | Apple Maps rule: only *one* active route pops cleanly. | Found `MapCanvas.tsx:235,248,266` makes **all 3 routes dashed**! | **SOLID SAFE ROUTE:** Active recovered route = **SOLID `#2c5e4f` `4.5px` + white `8.5px` halo**; Normal GPS = dashed `#b86b35`; Disrupted/Blocked = dashed `#9a2c20`. Keep gentle dash animation *only* if desired on landing preview. |
| **7** | **Mobile Nav & Hidden Panels** | 7 cramped items (`10px` text) + hidden `.console-right-stack` fails 70yo mobile! | Instant clarity on any device matters for real citizens. | Proposes 5 tabs + `More` popover + 2-snap mobile bottom sheet. | **5 TABS + `More` + 2-SNAP SHEET:** `Map | Reports | Safety | Repairs | More` (`>=44px`), restore **Layers, ER & #1 Fix** on mobile inside compact sheet chips. |
| **8** | **Real-Browser Verification Without Playwright CI Bloat** | Must verify `390×844` & `1280×800` + contrast + WebGL fallback visually. | Must prove zero overlaps & real interactive hero works. | Plan 1 wisely skipped Playwright in `package.json`/CI — use tiered zero-bloat local check! | **TIERED ZERO-BLOAT QA:** (1) Chrome DevTools MCP if available → (2) installed Chrome/Edge `--headless=new --screenshot` (incl. `--disable-webgl`!) → (3) crisp 10-point human checklist. Zero npm bloat! |

---

## 6. Exact Agentic Execution Team Design

**Decided Size:** **5 Agents Total** (**1 Lead Integrator + 3 Disjoint Parallel Builders + 1 Read-Only Visual/Rubric Auditor**) across **3 lean roles**: *Foundation → Parallel Build → Independent Audit & Retry Loop*. Zero backend agents needed!

| Agent | Role | Permission Tier | Exact Non-Overlapping File Ownership | Key Deliverables |
| --- | --- | --- | --- | --- |
| **`A0`** | **Lead Integrator & Gatekeeper** | Read + Write (`src/` tokens/shared only) | `src/index.css`, `src/App.tsx`, `src/utils/plainLabels.ts` *(new)*, `src/data/heroPilotSnapshot.ts` *(new tiny static baked pilot JSON)* | Locks WCAG-safe tokens, `12px` floor, `.frosted-panel` `0.94`, dusk vars, shared plain-label dictionary, hero pilot snapshot, `<h1>`/404 polish; merges `A1/A2/A3`; runs `typecheck`/`lint`/`build` + Dec 31 freeze. |
| **`A1`** | **Entry, Shell & Plain-Language Flows Builder** | Read + Write | `src/components/layout/AppShell.tsx`, `src/pages/LandingPage.tsx`, `src/pages/RecoveryConsolePage.tsx`, `src/components/console/ControlPanel.tsx`, `src/components/map/RouteStepsDrawer.tsx`, `src/state/AppContext.tsx` *(UI booleans only: `engineerView`, `firstHintDismissed` — zero API contract edits!)* | Interactive hero toggle card, calm topbar + `Engineer View` toggle, 5-tab mobile nav + `More`, decluttered 7-control `ControlPanel` + 2-snap mobile sheet + `Reset` + scenario banner + `"Why this route?"`, accessible `RouteStepsDrawer`, param fallback banner. |
| **`A2`** | **Map, Dusk Safety & Fallback Builder** | Read + Write (`components/map/` only) | `src/components/map/MapCanvas.tsx`, `src/components/map/EdgeClickPopover.tsx`, `src/components/map/SvgFallbackMap.tsx` *(new ~60-line real-GeoJSON SVG projector)* | Solid sage halo active route hierarchy, `safe_lit` dusk tint (`#26323e` + `#f4c95d` lit), offline ward name labels + clickable labeled POIs (`H`/`S`/`M`), `synthetic_pilot` subtle park/river context, `20–24px` touch hit target, 4-item compact legend, non-colliding `EdgeClickPopover` + Escape, repair preview banner, real GeoJSON-to-SVG fallback. |
| **`A3`** | **Trust, Guard, ROI & Proof Pages Builder** | Read + Write | `src/pages/WomenSafetyPage.tsx`, `src/pages/FaultGuardPage.tsx`, `src/pages/PlannerRoiPage.tsx`, `src/pages/BenchmarksPage.tsx`, `src/pages/SettingsPage.tsx`, `src/components/modals/InjectFaultModal.tsx` | Plain ✓/✗ privacy card + `<details>` JSON, 5-dot quorum meter + 5 icon fault chips + separated demo burst + visible road picker on Fault Guard + Undo/Reset confirm, `est_cost_tier` + sign-safe wording + plain pruning reasons on Planner, CSS comparison bars + `simulation.source` on Benchmarks, Simple vs Advanced Settings. |
| **`A4`** | **Independent Visual, 7-to-70 & Rubric Auditor** | **READ-ONLY** *(screenshots to scratch dir only)* | **Zero repo files owned!** Produces defect tickets + rubric scorecard only. | Checks `1280×800` + `390×844` + WebGL-off SVG fallback + `Engineer View` ON/OFF + Offline Mock; validates Plan 1 invariants (`0B PII`, `SIMULATED`, zero console errors, zero overflow); scores `>=90/100` gate (**max `2` retry rounds!**). |

### Handoff Contracts & Judge Rubric (`>=90/100`, Max `2` Retries)
- **Handoff 0 (`A0 → A1/A2/A3`):** Frozen `src/utils/plainLabels.ts` + CSS tokens + `heroPilotSnapshot.ts` (`synthetic_pilot` @ `44.8%` exact values matching `README.md:172-177`). Zero duplicated enum-to-English tables!
- **Handoff 1 (`A1/A2/A3 → A0`):** Builder reports exact files edited, `npm run typecheck` pass, zero edits outside owned paths, and residual edge notes.
- **Handoff 2 (`A0 → A4`):** Clean `npm run build` served via `vite preview --port 4173` (both live backend if running AND `Force Offline Mock` ON).
- **Handoff 3 (`A4 → A0/A1/A2/A3`):** Ticket list (`BLOCKER | POLISH`, route, viewport, exact symptom, owning agent).

| Rubric Dimension | Points | Pass Standard |
| --- | :---: | --- |
| **7-to-70 Plain-Language Clarity** | `25` | Zero unexplained acronyms/enums in Human View; every primary button clear to 7yo & 70yo. |
| **5-Second Hook & Crisis Storytelling** | `25` | Interactive hero toggle + culprit fix chip, solid sage vs dashed GPS/cut, dusk *Safe at Night*, *No Stairs* barrier callout, active `#1` repair banner. |
| **Honesty & Plan 1 Invariants** | `20` | `Simulated` + provenance honest, `0B PII` literal `0`, offline banner honest, `client.ts`/`api.generated.ts`/`backend/` untouched. |
| **Visual Craft, Contrast & Mobile Parity** | `20` | AA+ contrast, `>=12px` floor, `>=44px` mobile taps, zero `390×844` overflow, ER/Layers/Repair accessible on mobile, zero popover collisions. |
| **Resilience & Performance** | `10` | Clean `typecheck` + `build` (+ `lint` if Plan 1 installed), zero console errors, fast Bengaluru switch, working real GeoJSON SVG fallback. |
| **Total Gate** | **`100`** | **Must score `>=90/100` AND `0 BLOCKER`s (max 2 fix-and-reaudit cycles!).** |

---

## 7. BIG Visual Mermaid Diagrams

### Diagram 1 — Full Agentic Hierarchy & UX Review Tree
```mermaid
flowchart TD
    USER["Team Shadow Lead / Teammate (Any PC)"] --> A0["A0: Lead Integrator & Gatekeeper (tokens, plainLabels, App.tsx, merges)"]
    A0 -->|"Contract 0: Frozen Tokens + plainLabels.ts"| BUILD["Parallel Build Squad (Strictly Disjoint Files)"]
    subgraph BUILD["Parallel Build Squad"]
        A1["A1: Entry, Shell & Flows (Landing, AppShell, ControlPanel, Drawer, AppContext)"]
        A2["A2: Map, Dusk & Fallback (MapCanvas, EdgeClickPopover, SvgFallbackMap)"]
        A3["A3: Trust, Guard & Proof (Safety, FaultGuard, Planner, Benchmarks, Settings, Modal)"]
    end
    A1 -->|"Contract 1: typecheck pass"| MERGE["A0 Integration & Build Gate (typecheck + lint + vite build)"]
    A2 -->|"Contract 1: typecheck pass"| MERGE
    A3 -->|"Contract 1: typecheck pass"| MERGE
    MERGE -->|"Contract 2: preview :4173"| A4["A4: Independent Visual, 7-to-70 & Rubric Auditor (READ-ONLY)"]
    A4 -->|"Tier 1 DevTools MCP / Tier 2 Headless Chrome / Tier 3 Human Checklist"| GATE{"Rubric >= 90/100 & 0 BLOCKERS?"}
    GATE -->|"No (Retry 1 or 2)"| FIX["Targeted Ticket Dispatch back to A1 / A2 / A3"]
    FIX --> A1
    FIX --> A2
    FIX --> A3
    GATE -->|"Yes (or Cap Reached -> Log Deferred)"| SHIP["Clean Git Commit & Freeze (30 Dec 11:59 PM IST)"]
```

### Diagram 2 — End-to-End Execution Flowchart (With Audit & Retry Loops)
```mermaid
flowchart LR
    P0["Phase 0: Git Branch + Prereqs + Verify Plan 1 Baseline"] --> P1["Phase 1: A0 Foundation (index.css WCAG, plainLabels.ts, heroPilotSnapshot.ts, App.tsx)"]
    P1 --> P2A["Phase 2A (A1): Interactive Hero + Calm Shell + 7-Control Panel + 5-Tab Mobile Sheet"]
    P1 --> P2B["Phase 2B (A2): Solid Route Hierarchy + Dusk Tint + Offline Labels/POIs + Legend + SvgFallbackMap"]
    P1 --> P2C["Phase 2C (A3): 5-Dot Quorum + Icon Modal + Road Picker + Privacy Card + ROI + CSS Bars"]
    P2A --> P3["Phase 3: A0 Merge + npm run typecheck + npm run build (+ backend 35/35 smoke)"]
    P2B --> P3
    P2C --> P3
    P3 --> P4["Phase 4: A4 Visual Audit (1280x800 + 390x844 + WebGL Off + Offline Mock + Engineer View)"]
    P4 --> D{"Score >= 90/100 & 0 BLOCKERS?"}
    D -->|"No & Retries < 2"| P5["Phase 5: Surgical Fix Tickets (Owner File Only)"]
    P5 --> P3
    D -->|"Yes"| P6["Phase 6: Final Freeze Commit + 6-Step Demo Dry Run + Video Prep"]
    D -->|"Retries == 2 & Minor Polish"| P6
```

### Diagram 3 — Complete User Journey & Screen-to-Screen Flow
```mermaid
flowchart TD
    START["Arrival: / (Warm Daylight Editorial Card)"] --> HOOK{"Interactive Hero Switch"}
    HOOK -->|"Normal GPS"| BAD["3 of 6 Cut Off · 36 min ER · Dashed Dead-End"]
    HOOK -->|"Path Rakshak"| GOOD["5 of 6 Reach Help · 25 min ER · Lit & Step-Free"]
    GOOD --> CHIP["Payoff Chip: Fix 1 Culvert -> 6 of 6 (19 min ER)"]
    BAD --> OPEN["Tap: Open Live Map"]
    GOOD --> OPEN
    CHIP --> OPEN
    START -->|"Quick Pill"| ER_DEEP["/console?sos=1 (Nearest Hospital)"]
    START -->|"Quick Pill"| BLR_DEEP["/console?city=bengaluru (14,376 Real Roads)"]
    OPEN --> CONSOLE["/console: Calm Map + 7-Control Panel + Scenario Banner"]
    CONSOLE --> MODE{"What matters most?"}
    MODE -->|"Safe at Night"| DUSK["Map-Only Dusk Tint + Warm Lit Corridors + Simulated Patrol"]
    MODE -->|"No Stairs"| STAIRS["Step-Free Filter + Barrier Callout + Proxy Honesty"]
    MODE -->|"Whole City / My Trip"| ROUTE["Solid Sage Route vs Dashed Normal GPS + Why Explainer"]
    CONSOLE --> DRAWER["Turn-by-Turn Steps Drawer (Plain Badges + Escape Close)"]
    CONSOLE --> EDGE["Tap Road -> EdgeClickPopover -> Report Road"]
    EDGE --> REPORT["/reports: 5-Dot Quorum Guard + Spam Block Proof + Undo"]
    CONSOLE --> REPAIR["Topbar / Card -> /planner: Best Fix First + Preview on Map"]
    CONSOLE --> ENG["Topbar Toggle: Engineer View (Optional Nonces, MSA, Raw Enums)"]
    ENG --> PROOF["/benchmarks: CSS Bars + Solver Source + Round 1->2 Honesty"]
    CONSOLE --> SET["/settings: City + Practice Mode + Advanced Dev Fold"]
```

---

## 8. Step-by-Step Portable Execution Roadmap (Any-PC Instructions)

> Run all commands from the **repository root** (`<repo-root>`), using PowerShell on Windows or Bash on macOS/Linux. Zero hardcoded user paths!

### Phase 0 — Pre-Flight & Safety Checkpoint (`15 min`)
1. Confirm clean branch & backup off latest Plan-1-ready commit:
   ```powershell
   git status --short
   git checkout -b feat/plan2-human-ux
   ```
   *(Bash identical: `git status --short && git checkout -b feat/plan2-human-ux`)*
2. Verify toolchain & baseline build:
   ```powershell
   node --version
   npm --prefix app/frontend run typecheck
   npm --prefix app/frontend run build
   ```
   *(If `node_modules` missing on a fresh PC: run `npm --prefix app/frontend ci` first.)*
3. **Exit Gate:** Branch `feat/plan2-human-ux` created, `typecheck` + `build` exit `0`.

### Phase 1 — `A0` Shared Foundation (`1.5–2.0h`)
- **Files touched:** `app/frontend/src/index.css`, `app/frontend/src/App.tsx`, `app/frontend/src/utils/plainLabels.ts` *(new)*, `app/frontend/src/data/heroPilotSnapshot.ts` *(new)*.
- **Actions:**
  1. In `index.css`: fix WCAG fails (`.btn-danger` → `#9a2c20`, muted text token → `#5d5f5b` / `#66605a`, `.badge-simulated` text → `#92400e` at `11px`, `.frosted-panel` alpha → `0.94`, enforce `12px` minimum control/nav font, unify `#2d6a4f` → `var(--accent-sage)`), add `data-map-theme="dusk"` scoped variables, bump mobile tap targets `>=44px`, add reduced-motion transitions, replace `.console-right-stack { display: none; }` with compact mobile-accessible styles, fix `.console-floating-panel` bottom clearance & 5-tab `.mobile-bottom-nav`.
  2. Create `src/utils/plainLabels.ts`: single mapper for cities (`"6-Ward Demo"`, `"Bengaluru"`), policy labels (`"Balanced"`, `"Safe at Night"`, `"No Stairs"`, `"Fastest"`), GTFS labels, source badges (`official_gis` → `"City data"`, `osm_tag` → `"Map tag"`, `highway_proxy` → `"Best guess"`, `assumed_transit` → `"Bus rule"`), quorum labels, `isolate_reason` sentences, and `pruned_candidates[].reason` sentences.
  3. Create `src/data/heroPilotSnapshot.ts`: tiny static object containing verified `synthetic_pilot` @ `44.8%` metrics from `README.md:172-177` (Normal GPS vs Path Rakshak vs `B4_SouthEast_Culvert` repaired) + simplified hero SVG corridor paths so Landing works in `0 ms` with zero network call.
  4. In `App.tsx`: warm plain-language 404 (`"We couldn't find that page"` + `"Open Map"`).
- **Checkpoint commit:** `git commit -m "chore(ux): WCAG tokens, shared plainLabels, and baked hero snapshot"`
- **Exit Gate:** `npm --prefix app/frontend run typecheck` exits `0`.

### Phase 2 — Parallel Build Squad (`A1` + `A2` + `A3` — `5–7h` elapsed / `15–19h` combined work)
- **`A1` (`AppShell`, `LandingPage`, `RecoveryConsolePage`, `ControlPanel`, `RouteStepsDrawer`, `AppContext`):**
  - Build interactive **`Normal GPS` ↔ `Path Rakshak`** hero card + **`Fix 1 culvert → 6 of 6`** chip; remove fake free-text inputs; tighten `.drop-title` to `1.15s`; move `INCURSION 2027 · SC-1` to footer.
  - Declutter `AppShell` topbar (Brand, City dropdown, Live/Offline dot, `+ Report Road`, `Nearest Hospital`, **`Engineer View`** pill); 5-tab mobile bottom nav + `More` popover; enlarge nonce refresh hit target `>=36px`.
  - Add `engineerView` (`sessionStorage`) + `firstHintDismissed` to `AppContext`.
  - Rebuild `ControlPanel`: 7 clean default controls, scenario ribbon (`"Example: Major Flood — tap Normal to clear"`), **`Reset`** button, story presets (`Normal`/`Heavy Rain`/`Bridge Out`/`Major Flood`), deterministic 1-line `"Why this route?"`, always-visible `See Turn-by-Turn Steps`, collapsible `Engineer View` section, 2-snap mobile bottom sheet chips (`Layers`, `ER`, `#1 Fix`).
  - Upgrade `RecoveryConsolePage` param validation (`?from=`, `?to=`, `?mode=`, `?cut=`, `?sos=1`, `?city=`) with gentle fallback banner.
  - Upgrade `RouteStepsDrawer`: `role="dialog"`, focus trap, backdrop close, friendly icons + plain source tags.
- **`A2` (`MapCanvas`, `EdgeClickPopover`, `SvgFallbackMap`):**
  - Make **Active Safe Route SOLID `#2c5e4f` `4.5px` + `8.5px` white halo**; Normal GPS dashed `#b86b35`; Disrupted dashed `#9a2c20`.
  - Implement `safe_lit` **map-only dusk tint** (`#26323e` ground, `#f4c95d` lit corridors, zero neon; reduced-motion instant).
  - Add offline vector **ward centroid labels**, **clickable labeled POIs** (`H` / `S` / `M` shape+letter for colorblind safety), and subtle non-data park/river shapes ONLY when `cityId === 'synthetic_pilot'`.
  - Add compact **4-item legend** (desktop bottom-left, toggleable mobile chip); bump `corridors-hit` `10px → 20px` (`24px` coarse pointer); honor `prefers-reduced-motion` on `map.flyTo`.
  - Add **Active Repair Preview Banner** (`"Previewing fix: [Name] · [Exit Preview]"`); fix `EdgeClickPopover` plain labels, Escape close, non-colliding mobile anchor.
  - Build `SvgFallbackMap.tsx` (~60-line real GeoJSON-to-SVG projector, capped at ~700 background corridors for Bengaluru speed) wired into `webglFailed` / `webglcontextlost`.
  - *(Do NOT regress Plan 1's `MapCanvas.tsx` hook deps or bulk `removeFeatureState` fix!)*
- **`A3` (`WomenSafetyPage`, `FaultGuardPage`, `PlannerRoiPage`, `BenchmarksPage`, `SettingsPage`, `InjectFaultModal`):**
  - Add **`<h1>`** to all 5 secondary pages!
  - `WomenSafetyPage`: plain ✓/✗ privacy card first; raw JSON inside `<details>`; plain `City data` / `Best guess` source chips; calm empty state.
  - `InjectFaultModal`: 5 icon fault buttons; plain note helper + keep live PII regex blocker; separate clearly labeled `"Demo: pretend 5 neighbors confirmed"`; focus trap, `aria-labelledby`, `aria-describedby`.
  - `FaultGuardPage`: **5-dot visual quorum meter**; visible **road selector showing exact road name** (fixes silent `corridors[0]` bug!); spam-test feedback banner; Confirm/Undo before Reset.
  - `PlannerRoiPage`: display **`est_cost_tier`**, sign-safe `"Wards reconnected"` wording, plain skipped reasons, CSS comparison bars on ER triage table, 1-click flood CTA at `0%` empty state.
  - `BenchmarksPage`: friendly city name (not raw `synthetic_pilot`), **pure-CSS comparison bars** (Path Rakshak vs Normal GPS), surface `simulation.source`, explicit offline snapshot warning, collapsible Round 1→2 math details.
  - `SettingsPage`: split **Everyday Settings** (City + Practice Mode) from **Advanced** (API URL + temp code rotation); Confirm/Undo on Reset Hazards.
- **Exit Gate:** All 3 builders report clean `npm --prefix app/frontend run typecheck` and zero edits outside owned paths.

### Phase 3 — Integration & Build Gate (`A0` — `45 min`)
1. Run full frontend checks:
   ```powershell
   npm --prefix app/frontend run typecheck
   npm --prefix app/frontend run build
   # Only if Plan 1 ESLint config is installed:
   # npm --prefix app/frontend run lint
   ```
2. Verify zero backend / sacred file drift:
   ```powershell
   git diff --stat app/backend app/baker app/data app/frontend/src/api/client.ts app/frontend/src/types/api.generated.ts
   ```
   *(Expected output: **empty**!)*
3. If Python backend is available, run quick smoke check:
   ```powershell
   python -m unittest discover -s app/tests -v
   ```
4. Checkpoint commit: `git commit -m "feat(ux): complete human-first UX, interactive hero, dusk safety, and mobile parity"`
5. Start preview server for `A4`:
   ```powershell
   npm --prefix app/frontend run preview -- --port 4173 --host 127.0.0.1
   ```

### Phase 4 — Independent Tiered Browser Audit (`A4` — `1.5–2.0h`, Max `2` Retries)
*(Zero permanent Playwright dependency added to `package.json`!)*
- **Tier 1 (Preferred — Chrome DevTools MCP if available):** Inspect all 7 routes at `1280×800` and `390×844`, check console errors = `0`, verify `document.documentElement.scrollWidth <= window.innerWidth`, test `Normal GPS` ↔ `Path Rakshak` ↔ `Culvert Fix`, `Safe at Night` dusk contrast, `No Stairs`, `Bengaluru` switch, `Engineer View` toggle, `Force Offline Mock`, and `InjectFaultModal` PII rejection.
- **Tier 2 (Zero-install fallback on any Windows/macOS/Linux PC with Chrome/Edge):**
  ```powershell
  # Example (swap path to msedge.exe or google-chrome on macOS/Linux):
  & "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-gpu --window-size=1280,800 --screenshot="$env:TEMP\pr_landing_1280.png" http://127.0.0.1:4173/
  & "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-gpu --window-size=390,844 --screenshot="$env:TEMP\pr_console_390.png" http://127.0.0.1:4173/console
  & "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-webgl --window-size=1280,800 --screenshot="$env:TEMP\pr_svgfallback.png" http://127.0.0.1:4173/console
  ```
- **Tier 3 (Human 3-Minute Checklist if headless unavailable):** Walk 10 boxes on laptop + phone: Entry toggle → 6-Ward flood → Safe at Night dusk → No Stairs → Bengaluru switch → Flag Hazard 5-dot quorum → Spam 6× test → Preview `#1` Repair → Nearest Hospital ER → Offline Snapshot.
- **Exit Gate:** Rubric score **`>=90/100`** and **`0 BLOCKER`s**. If failing, run **Phase 5** surgical fixes (max `2` rounds total!).

### Phase 5 — Surgical Audit Fix Loop (`1–2h` if needed, max `2` cycles)
- Dispatch only failing tickets to the owning agent (`A1` / `A2` / `A3`). Re-run Phase 3 build + Phase 4 affected screenshots only.

### Phase 6 — Feature Freeze & Demo Dry Run (`30 Dec 2026, 11:59 PM IST`, `1h`)
- Commit clean milestone, verify `git status` clean, record 3–5 min video walking the exact 6-step judge story (`README.md:155-160`).
- **Rollback Plan:** Because `A1`, `A2`, and `A3` own disjoint files on `feat/plan2-human-ux`, revert any single flaky slice cleanly with `git checkout <phase1-commit> -- <file>` (e.g., revert dusk tint in `MapCanvas.tsx` only without losing Landing/ControlPanel/FaultGuard wins!). `package-lock.json` is never touched.

### Realistic Total Time Budget (Dec 27 Night → Dec 31, 11:59 PM IST)
- **Lean Ship (`MUST` only — skip dusk tint, SVG fallback, CSS bars, step replay):** **`16–18` work-hours** (~`7–8h` parallel elapsed).
- **Nominal Plan (`MUST` + dusk tint + `SvgFallbackMap` + Benchmarks CSS bars — RECOMMENDED):** **`26–30` work-hours** (~`10–12h` parallel elapsed + `24h` freeze buffer on Dec 31).
- **Hard Freeze:** **30 Dec 2026, 11:59 PM IST** — revert anything unfinished instead of risking regressions on Dec 31!

---

## 9. Copy-Paste Execution Prompt

> Paste this prompt into Antigravity on **any PC** inside this repo clone to execute Plan 2 cleanly:

```text
You are A0 (Lead Integrator & Gatekeeper) executing Plan 2 of 4 for Path Rakshak (INCURSION 2027, Track 5 SC-1).
Read `plans/02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md` completely and follow it strictly.

HARD RULES:
1. Do NOT touch `app/backend/`, `app/baker/`, `app/data/`, `app/frontend/src/api/client.ts`, `app/frontend/src/types/api.generated.ts`, or `app/frontend/package.json` / `package-lock.json`. Zero new runtime npm dependencies!
2. Preserve all Plan 1 invariants: `PRCSR001` frozen, `213/213` parity untouched, `0B PII` literal `0`, explicit `SIMULATED` badges and honest `official_gis`/`osm_tag`/`highway_proxy`/`assumed_transit` provenance (in plain human words upfront + raw enums in optional `Engineer View`).
3. Keep the warm daylight editorial palette — NO dark-mode rewrite, NO neon, NO glassmorphism slop, NO external tile CDNs. Only apply the subtle dusk map-canvas-only tint when `safe_lit` ("Safe at Night") is active.
4. Create branch `feat/plan2-human-ux` first. Commit after Phase 1 (tokens + `src/utils/plainLabels.ts` + `src/data/heroPilotSnapshot.ts` + 404).
5. Spawn 3 parallel builders with strictly disjoint file ownership (`A1`: AppShell/Landing/RecoveryConsole/ControlPanel/RouteStepsDrawer/AppContext UI flags; `A2`: MapCanvas/EdgeClickPopover/SvgFallbackMap; `A3`: WomenSafety/FaultGuard/PlannerRoi/Benchmarks/Settings/InjectFaultModal) and 1 READ-ONLY auditor (`A4`).
6. Run `npm --prefix app/frontend run typecheck` and `npm --prefix app/frontend run build` (plus `lint` if installed) after integration, verify `git diff --stat` shows zero backend/contract changes, then have `A4` audit Desktop `1280x800`, Mobile `390x844`, WebGL-disabled SVG fallback, Offline Mock, and `Engineer View` ON/OFF using Tier 1 (DevTools MCP) -> Tier 2 (headless Chrome/Edge) -> Tier 3 (checklist).
7. Enforce the `>=90/100` rubric gate & `0 BLOCKER`s (max 2 retry rounds). If dusk tint creates contrast issues on Bengaluru, revert only the dusk CSS var back to cool twilight `#e3e9ef`. Stop and summarize files changed, rubric score, screenshots/checks verified, and any deferred polish items.
```

---

## 10. Anti-Gimmick / Anti-Bloat "Do NOT Do" List & Failure Contingencies

### Do NOT Do (Protects Timelessness, Honesty & Dec 31 Deadline)
1. **NO fake pulsing `LIVE` / `AI ACTIVE` / `SENSOR CONNECTED` dots** on simulated overlays — instant credibility killer with senior judges!
2. **NO dark-mode cyberpunk, neon glowing routes, or heavy glassmorphism** — keep Apple-Maps-calm daylight clarity for sunlit streets and 70-year-old eyes.
3. **NO external basemap tile APIs** (CARTO/MapTiler/OSM raster CDNs) — breaks offline-first promise and risks blank venue demos.
4. **NO gamified hazard reporting** (points, streaks, leaderboards) — Waze proved this fuels spam and false reports.
5. **NO fake `100% safe` or `100% accessible` claims** — copy Wheelmap's honesty: show `Best guess` where raw Bengaluru OSM lacks tags (`99.2%` of `step_free`).
6. **NO multi-step blocking modal onboarding tour** — dismissed in 0.4s and hides the hero; use 1 quiet dismissible chip only.
7. **NO sound effects, Web Audio, drag-physics gesture libraries, or chart libraries** (`recharts`, `d3`, `framer-motion`) — pure CSS bars & calm visual feedback only.
8. **NO `CSR`/`BPR`/`MSWA`/`NFKC`/`SHA-256` jargon walls above the fold** — plain human layer upfront, rigorous proof inside `Engineer View` / `/benchmarks`.
9. **NO free-text fake search inputs on Landing** — every interactive element must react with real data or valid city entities.
10. **NO i18n/Marathi suite, full PMTiles pipeline, or global dark-theme toggle before Dec 31** — defer cleanly to post-hackathon v2 roadmap.

### Failure-Mode Contingency Plan
| Failure Mode | Trigger Signal | Concrete 2-Minute Recovery |
| --- | --- | --- |
| **Dusk tint looks muddy on Bengaluru 14k edges** | `A4` flags low contrast in Audit Round 1 | Flip `data-map-theme="dusk"` map ground from `#26323e` → soft cool twilight `#e3e9ef` and keep dark slate line colors; zero code refactor! |
| **Bengaluru SVG fallback feels sluggish on weak laptop** | Frame drop when WebGL disabled | Tighten background road sample cap in `SvgFallbackMap.tsx` from `700` → `350` (always keep 100% of active route, naive route, disrupted roads, and POIs!). |
| **Mobile `390×844` topbar still wraps** | Scroll/height check shows 2 rows | Hide `Live` text word on `<=420px` (keep green dot + accessible `aria-label`) and shorten CTA to `ER` / `+ Report`. |
| **Running short on time (Dec 29 night)** | `A1/A2/A3` still open on `HIGH-ROI` items | Drop step-by-step replay & optional dusk tint immediately; ship **Lean `MUST` core** (`16–18h` tier) so Dec 30 freeze holds firm! |
| **Plan 1 ESLint catches hook/type warnings** | `npm run lint` non-zero on untouched code | Fix only lines touched by Plan 2 (or add surgical scoped patch noted in PR); never disable rules globally or touch `api.generated.ts`. |
| **Render Free Tier cold-sleeps during live demo** | API takes >15s on first hit | Landing hero runs **0 ms** from baked `heroPilotSnapshot.ts`; `/console` stays calm on `Saved Offline Map` with 1-tap `Retry Live Server` once awake! |
