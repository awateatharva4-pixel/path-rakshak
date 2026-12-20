# INCURSION 2027 (`SC-1`) — Audit-Hardened 8-Slide PPT Content Draft (Iteration 4)

> **Project Name:** **Path Rakshak**  
> **Team Name:** **Team Shadow** (`Atharva Awate` · `Venkatesh Pai` · `Maahi Kabra` · `Tanishka Jadhav`)  
> **College / City:** `KIT's College of Engineering, Kolhapur, MH`  
> **Track & PS Code:** `TRACK 05: Survival City` · `SC-1` (*Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures*)  
> **Official Template:** [Incursion2027_Idea_Submission_Template_Final.pptx](file:///e:/atharva/INCURSION_2027/Incursion2027_Idea_Submission_Template_Final.pptx) (`720 × 405 pt`, 16:9)  
> **Round 1 Deadline:** `12 December 2026, 10:00 PM IST` (`.pptx` or `.pdf`, max `50 MB`)

---

## Core Architecture & Audit Compliance Anchors
1. **100% `SC-1` Network Resilience Focus:** Explicitly implements all 4 `HUNT FOR` pillars (**Multimodal travel**, **Crowding spillover**, **Women's safety**, **Step-free accessibility**) on organizer **OSM + GTFS** (plus Tier-2 OSM `route=bus` fallback) + **Essential POIs** (`hospitals, schools, markets`) + organizer/synthetic failure sets.
2. **Core Invariant:** Prioritizes multimodal essential access & MSA load balance; optional secondary `SC-1` synthetic fault-injection guard (`1` = `UNVERIFIED_LOGGED`, `2–4` = `CAUTION`, `≥5` = `EDGE_BLOCK`) uses ephemeral session nonces only (`0` persistent IDs).
3. **Render-Safe `<150 MB` Pure-Python Stack:** Pre-baked `array('I')/array('d')` CSR/SQLite graph (`OSMnx` bake-only; zero runtime `OSMnx` or `GeoPandas`), clean Unicode equations (no raw LaTeX), and verified benchmarks from [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py) (`<25 MB` process RSS `<< 512 MB` Render Free Tier; `<1 ms` Pilot 29-corridor OD; `<250 ms` 50k-Edge Weighted CSR Single-OD Target, with precomputed city-wide sweeps).
4. **Template Geometry Safe-Zones:**
   - **Slide 1 Right-Column Slots (`slide1.xml`):** Expand `Text 6, 8, 10, 12` from `h = 21.6 pt` to `h = 40.0 pt` (`anchor="t"`, `tIns=0, bIns=0`) inside the `252 × 43.2 pt` slot intervals (`x = 432..684 pt`) and replace placeholder labels.
   - **Slides 2–8 Content Safe-Zone:** `x = 36..684 pt` (`w = 648 pt`), `y = 95..362 pt` (`h = 267 pt`).

---

## Slide-by-Slide Content & Visual Blueprint

### Slide 1 · Cover
*(Fill directly into the updated `slide1.xml` text frames)*

* **Left Column Branding:**
  * `Text 3` (`22 pt` bold): `Path Rakshak`
  * `Text 4` (`13 pt`): `INCURSION 2027 · Survival City SC-1`
* **Right Column Slots (`252 × 40.0 pt` expanded inside `43.2 pt` rows; `anchor="t"`, `tIns=0, bIns=0`):**
  * **Slot 1 (`Text 6` — `11.0 pt` + two `8.2 pt` sublines):** `Team Shadow — Path Rakshak` / `Atharva Awate · Venkatesh Pai` / `Maahi Kabra · Tanishka Jadhav`
  * **Slot 2 (`Text 8` — `11.5 pt`):** `TRACK 05: Survival City · SC-1`
  * **Slot 3 (`Text 10` — `9.0 pt`, 2 lines):** `Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures`
  * **Slot 4 (`Text 12` — `10.5 pt`, 1 line):** `KIT's College of Engineering, Kolhapur, MH`

---

### Slide 2 · Problem Statement
**Layout (`648 × 267 pt`):** 3 Accent-Top Cards (`≤16 words/body`, `≤32 chars/pill`) + Bottom `Ground Reality` Strip (`≤110 chars`).

* **Card 1 — `01 // NETWORK ISOLATION`** *(Red Top Border)*
  * **Big KPI:** **`8,000+ AREAS`**
  * **Title:** **Chokepoint Cascade Cuts**
  * **Body (`16 words`):** Floods sever bridges, transit; isolating wards from hospitals, schools, markets (Boeing & Ha, 2024).
  * **Bottom Pill (`31 chars`):** `Maps Show Traffic, Not Recovery`

* **Card 2 — `02 // SAFETY & ACCESS`** *(Amber Top Border)*
  * **Big KPI:** **`NO SAFE-LIT MODE`**
  * **Title:** **Blind Night & Step Detours**
  * **Body (`15 words`):** Transit cuts detour women and accessible riders onto dark alleys, stairs (Shah et al., 2017).
  * **Bottom Pill (`30 chars`):** `Zero Lit or Step-Free Recovery`

* **Card 3 — `03 // EMS & CROWDING`** *(Blue Top Border)*
  * **Big KPI:** **`23.15m / 39.41m`** *(sublabel: `arr / trans · MEMS 108 EMS`)*
  * **Title:** **EMS Delays & ER Access Loss**
  * **Body (`16 words`):** MEMS 108 exceeds ≤20m (Jana 2023); Pune loses 5.14% 15m ER access (Priyadarshan & Mishra, 2026).
  * **Bottom Pill (`32 chars`):** `Pune 5.14% ER Penalty · Crowding`

* **Bottom Ground Reality Strip (`105 chars`):**
  `Ground Reality: Monsoon floods in Pune & Maharashtra sever key bridges, crowd detours, and stall ambulances.`

---

### Slide 3 · Proposed Solution
**Layout (`648 × 267 pt`):** 3 Connected Stage Panels (`1. INGEST & STRESS` → `2. MULTIMODAL SOLVER` → `3. SIMULATED ACTION & ROI`) + Bottom `Invariant` Strip (`≤118 chars`, 1 line).

* **Panel 1 — `1. INGEST & STRESS`** *(Blue Header)*
  * Organizer OSM (`lit, steps`) + GTFS/`route=bus` + Hospitals/Schools/Markets
  * Failure Slider (`10%–50%`) & organizer/synthetic failure scenarios
  * Optional `SC-1` 5-confirm fault-injection guard (`1`=Logged, `2–4`=Caution)
  * *(Compact `80 pt` schematic: Sample OSM+GTFS corridor with severed bridge, crowding load & optional 5-confirm fault marker)*

* **Panel 2 — `2. MULTIMODAL SOLVER`** *(Blue-Bordered Highlight)*
  * Road + GTFS: `Transfer = Board + Headway/2 + Crowd`
  * 3 Modes: *Fastest* · *Women's Safe-Lit* · *Step-Free* (+ Combined)
  * MSA Load Balance: deters saturated bottleneck detours
  * *(Crisp runtime badge: `<1 ms Pilot OD · <250 ms 50k CSR Target`)*

* **Panel 3 — `3. SIMULATED ACTION & ROI`** *(Green Header)*
  * Outputs 4 `SC-1` deltas + Top-3 Bridge & Link ROI
  * `✓` **SIMULATED Police `#A9F2`** *(dark-corridor ping)*
  * `✓` **SIMULATED ER Pre-Alert** *(surviving hospital ETA)*
  * `✓` **SIMULATED Planning Queue** *(ranked repairs)*
  * **1 Single-Line Chip (`27 chars`):** `SIMULATED #A9F2 · TOP-3 ROI`

* **Bottom Invariant Strip (`112 chars`, 1 line):**
  `Invariant: Prioritizes multimodal access & load balance; optional 5-confirm fault guard stores 0 persistent IDs.`

---

### Slide 4 · Technical Approach
**Layout (`648 × 267 pt`):** 4 Vertical Stage Columns (`max 3 bullets/column`, `≤6 words/bullet`) with `OUT:` Pills + Bottom Stack Strip (`≤115 chars`).

* **`STAGE 01` — Graph Builder** *(Blue)*
  * OSM + GTFS + `route=bus` fallback
  * Hospitals, Schools & Markets POIs
  * Organizer + `10%–50%` failure sweeps
  * `OUT: BAKED_CSR_SQLITE`

* **`STAGE 02` — Disruption & Crowding** *(Amber)*
  * Cut-bridge cascade sim
  * MSA crowding spillover
  * Organizer + 5-confirm fault set
  * `OUT: DISRUPTION_&_LOAD`

* **`STAGE 03` — Resilience Solver** *(Red)*
  * `Cost = Time+Crowd+Dark/Step` *(4 modes)*
  * `Transfer = Board+Headway/2+Crowd`
  * Pruned Top-3 Bridge & Link ROI *(6 words; static cut-component & reverse-POI pre-screen + MSA refinement)*
  * `OUT: RECOVERY_&_ROI`

* **`STAGE 04` — Unified 1-Canvas UI** *(Green)*
  * Pure-Python `array` CSR (`<25 MB` RSS)
  * FastAPI REST (`/simulate`)
  * MapLibre GL JS + 3 SIMULATED *(6 words)*
  * `OUT: SIMULATED_SC1_APP`

* **Bottom Stack Strip (`96 chars` ≤ `115 chars`, 100% parity with Slide 8 & Unstop):**
  `Python · FastAPI · OSMnx (bake) · Pure-Python CSR · SQLite · React · TypeScript · MapLibre GL JS`

---

### Slide 5 · Key Features & USP
**Layout (`648 × 267 pt`):** Left = 2 Stacked Cards (Red *Why Standard Maps Fail* `≤8 words/bullet` + Green *Path Rakshak 4-Layer Edge* `4 tight lines`) · Right = Dark-Mode Prototype UI Mockup (1-to-1 with `pilot_sim.py` `44.8%` cut sweep) + 3 Bottom Chips.

* **Left-Top Card (Red Border) — `WHY STANDARD MAPS FAIL`**
  * Ignores transit transfers & displaced crowding spillover.
  * Detours women & step-free riders onto dark stairs.
  * Never ranks Top-3 bridges or links for repair.

* **Left-Bottom Card (Green Tint) — `PATH RAKSHAK 4-LAYER EDGE`**
  * **`01` Multimodal+MSA:** Road + GTFS + inter-route transfers smooth bottlenecks.
  * **`02` Women's Safe-Lit:** Penalizes unlit corridors; `SIMULATED #A9F2 patrol ping`.
  * **`03` Step-Free Access:** Blocks stairs (`∞`); Combined enforces lit + step-free.
  * **`04` Top-3 Bridge/Link ROI + Guard:** Pruned `ΔAccess` repairs + 5-confirm fault guard.

* **Right Panel — `SIMULATED SC-1 RECOVERY CONSOLE` (Dark Slate `#0F172A`)**
  * **Map Canvas Mockup Elements (`pilot_sim.py` 50%-Tier / `44.8%` Cut Scenario):**
    * **Severed Bridges & Links:** Cut **`B1_Central_Bridge`**, **`B3_Old_Low_Bridge`** & **`B4_SouthEast_Culvert`** (`S10`) alongside `S8_South_Underpass` (`5-confirm` fault block) and `S9_Dark_Bypass` avoided
    * Rescued wards (`W3` via `GTFS_A`, `W5` via `GTFS_B`, `Hub Xfer SC`) vs shaded **isolated Ward `W6` losing Hospital, School & Market access (`H2` & `M2` cut)**
    * Glowing cyan **Safe-Lit Multimodal Detour** (`W3 → GTFS_A → Hub SC → GTFS_B → S_Hub_E → M1`)
    * **Floating Patrol Badge (Canvas Top-Right):** `SIMULATED PATROL #A9F2 · SEG S9_Dark_Bypass · 0 PERSISTENT IDs`
    * **Delta Box Overlaid in Canvas Corner (`not stacked below`):** `50.0→83.3% Access · 3→1 Iso · 41.5→26.3m · #1 +16.7pp`
  * **3 Bottom Status Chips:**  
    `SAFE-LIT + CROWDING | 5-CONFIRM FAULT GUARD | TOP-3 BRIDGE & LINK ROI`

---

### Slide 6 · Feasibility & Viability
**Layout (`648 × 267 pt`):** 3 Clean Columns (`≤12 words/bullet`, bold lead-ins) + `28 pt` Bottom Readiness Strip.

* **Column 1 — `BUILDABILITY`**
  * **Offline Bake:** Pre-bakes OSM, GTFS, POIs & failures into `array` CSR/SQLite. (`11 words`)
  * **Free-Tier RAM:** `pilot_sim.py` runs under `25 MB` RSS (`<<512 MB` Render). (`11 words`)
  * **City Latency:** `<1 ms` Pilot OD; `<250 ms` single-OD 50k CSR target. (`11 words`)

* **Column 2 — `PRIVACY & SANDBOX`**
  * **Zero PII:** Rotating session nonces only; zero persistent user IDs. (`10 words`)
  * **Organizer/Synthetic:** Official OSM/GTFS/POIs + synthetic fault sets only. (`8 words`)
  * **Sandbox Only:** Police, ER & Planning are strictly SIMULATED overlays. (`10 words`)

* **Column 3 — `ASSUMPTIONS & LIMITATIONS`**
  * **GTFS & Weights:** Static GTFS; `40/30/30%` POI shares; `60m` cut penalty. (`11 words`)
  * **Tag & Render:** Missing `lit`/`steps` use `"Unverified"` proxy; Docker beats cold-start. (`12 words`)
  * **Pruned ROI & Gate:** Static pre-screen seeds MSA; 5-confirm guard is synthetic. (`12 words`)

* **Bottom Readiness Strip (`28 pt`):**
  `₹0 Cloud Cost on Render Free Tier (<25 MB RSS << 512 MB) | Local Docker/SQLite Fallback | Zero Live Infrastructure Risk`

---

### Slide 7 · Impact & Benefits
**Layout (`648 × 267 pt`):** Left = 4 Visual Comparison Bars (`Standard GPS` vs `Path Rakshak` @ `44.8%` Severe Failure Cut) + Right = 4 Plain-English Human Impact Cards (*Commuters*, *Women's Night Safety*, *Wheelchair & 108 EMS*, *Town Planners*) + 1-Line Readiness Strip.  
**Pilot Scope:** `44.8% Severe Failure Pilot (6 Wards · 29 Corridors) — Standard GPS vs. Path Rakshak Impact`

* **Left Panel — Visual Comparison Bars (`Standard GPS` vs `Path Rakshak Combined MSA`):**
  * **City Access Rescued:** `50.0% → 83.3%`
  * **Women's Safe-Lit Routes:** `77.5% → 100%`
  * **Wheelchair Step-Free:** `56.5% → 100%`
  * **ER Delay (`Shorter=Better`):** `45.4m → 24.5m (-46%)`

* **Right Panel — 4 Human Impact Cards:**
  * **`COMMUTERS & WARDS`:** **Stranded Wards Cut `3 → 1`** — Buses bridge broken links; `#1` fix reaches `100%` access.
  * **`WOMEN'S NIGHT SAFETY`:** **`100%` Lit + Zero-PII Police Ping** — Opt-in toggle alerts patrol `#A9F2` with `0` personal IDs.
  * **`WHEELCHAIR & 108 EMS`:** **`100%` Step-Free · `46%` Faster ER** — Zero stairs; crowding drops `1.63× → 0.99×` smooth flow.
  * **`TOWN PLANNERS`:** **Ranks `#1` Repair + `5`-Confirm Shield** — `B4` Culvert (`+16.7pp`); community reports resist trolls.

* **1-Line Bottom Strip:**
  `100% City Access at 10.3% & 27.6% Cuts | 24.0 MB RAM on ₹0 Free Cloud | 66 ms Mean Route (50k Edges)`

  *(Sweep & Ablation parity note: Healthy baseline `12.51m` Fastest / `13.70m` Combined; at `10.3%` cut `Fastest+MSA` reaches `13.57m` vs `17.86m` non-crowding `-4.29m`; Tier-2 `route=bus` fallback also reaches `83.3%` at `44.8%` cut; `50k`-edge CSR runs in `66.2 ms` mean / `147.26 ms` p95 at `24.04 MB` RSS.)*

---

### Slide 8 · Roadmap & References
**Layout (`648 × 267 pt` — Top `≤76 pt`, Bottom `≤175 pt`):** Top 3 Compact Roadmap Cards (`2 tight bullets ≤38 chars each`) + Bottom-Left Verified Citations + Bottom-Right Guideline #05 Disclosure (1-to-1 with Slide 4 & Unstop).

* **Top — Execution Roadmap (`Dec 2026 – Jan 2027`):**
  * **`DEC 13–19 · Core`:**
    * `Offline OSM+GTFS/bus CSR/SQLite baker` (`37 chars`)
    * `MSA, Safe-Lit & Step-Free MapLibre` (`35 chars`)
  * **`DEC 20–25 · R2 MVP`:**
    * `Pruned Top-3 ROI & 10/30/50% sweeps` (`35 chars`)
    * `Render deploy, MIT GitHub & 3m video` (`36 chars`)
  * **`JAN 30–31 · Finale`:**
    * `09:00 AM DYPIT Pimpri 24H adaptation` (`36 chars`)
    * `Local Docker/SQLite offline fallback` (`36 chars`)

* **Bottom-Left — Verified Citations & Data Sources:**
  1. **Boeing & Ha (2024):** *Transp. Res. Part A*, 182:104016 (`10.1016/j.tra.2024.104016`).
  2. **Priyadarshan & Mishra (2026):** *ISPRS Arch.*, L-4/W1-2026:243–249 (`10.5194/isprs-archives-L-4-W1-2026-243-2026`).
  3. **Jana, Sarkar, Parmar & Saunik (2023):** *Sci. Rep.*, 13:21239 (`10.1038/s41598-023-48713-1`; 36-dist t2 `23.15m`/t4 `39.41m`) vs. MoHFW/NHM NAS (`≤20m` urban).
  4. **Shah, Viswanath, Vyas & Gadepalli (2017):** *Women & Transport in Indian Cities*, ITDP India & Safetipin.
  5. **Data:** Organizer OSM (`lit, steps, route=bus`), GTFS, POIs & simulated failures.

* **Bottom-Right — Guideline #05 Open-Source & AI Disclosure:**
  * **Project License:** **`MIT`**
  * **Open-Source Stack (1-to-1 with Slide 4 & Unstop):** `Python` (`PSF-2.0`), `SQLite` (`Public Domain`), `FastAPI`/`OSMnx` *(bake)*/`React` (`MIT`), `MapLibre GL JS` (`BSD-3-Clause`), `TypeScript` (`Apache-2.0`), `Pure-Python CSR` (`stdlib`); data `ODbL` (OSM) & open GTFS.
  * **AI Disclosure:** Gemini/AI assistants used for scaffolding & drafting; all solver math & `pilot_sim.py` audited by Team Shadow.

---

## Copy-Paste Unstop Round 1 Form Text (100% Parity With Slides 1–8)

* **Select Your Hackathon Track:** `TRACK 05: Survival City (Smart Cities & Civic Services)`
* **Select Problem Statement (Survival City):** `SC-1: Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures` *(set other 4 track dropdowns to `Not Applicable (N/A)`)*
* **Project Title:** `Path Rakshak — Resilient Multimodal, Safe-Lit & Crowding-Aware Mobility Engine`
* **Problem Statement:**  
  Floods and infrastructure failures sever bridges and transit hubs, isolating wards from hospitals, schools, and markets across `8,000+` urban areas (Boeing & Ha, 2024). Existing GPS lacks multimodal recovery, overloads bottleneck detours, forces women and accessible riders onto unlit, stepped alleys (Shah et al., 2017), and compounds EMS delays where Maharashtra MEMS 108 averages `23.15 min` arrival and `39.41 min` transit vs. the `≤20 min` NHM target (Jana et al., 2023) alongside Pune's `5.14%` 15-min ER access penalty (Priyadarshan & Mishra, 2026).
* **Proposed Solution:**  
  Path Rakshak pre-bakes organizer OSM (`lit`, `steps`), GTFS (with Tier-2 OSM `route=bus` fallback), Essential POIs (`hospitals, schools, markets`), and organizer/synthetic failures into an ultra-lean pure-Python `array('I')/array('d')` CSR/SQLite multimodal graph (`<25 MB` measured process RSS in `pilot_sim.py`, `<<512 MB` Render Free Tier). Its deterministic solver couples road and transit (`Transfer = Board + Headway/2 + Crowd`) under symmetric MSA crowding load-balancing to compute Fastest, Women's Safe-Lit, Step-Free, and Combined routes (`<1 ms` Pilot 29-corridor OD; `<250 ms` 50k-Edge Weighted CSR Single-OD Design Target, with precomputed city-wide sweeps), ranks pruned Top-3 Bridges & Links ROI via static cut-component & reverse-POI reachability pre-screening followed by MSA refinement, and powers 3 `SIMULATED` overlays (`SIMULATED Police #A9F2`, `SIMULATED ER Pre-Alert`, `SIMULATED Planning Queue`). In our controlled synthetic pilot (`6` wards, `29` primary corridors, `0` dead corridors), Path Rakshak lifts `44.8%`-cut Essential Access from `50.0% → 83.3%` (`3 → 1` isolated wards; `100.0%` at `27.6%` and `10.3%` sweeps) with `100.0%` Safe-Lit & Step-Free share.
* **Key Features:**  
  1) Interactive failure Severity Slider (`10%–50%`) + cascading road/bridge/GTFS outage simulation; 2) Road+GTFS coupling + inter-route transfers (plus Tier-2 OSM `route=bus` fallback) with MSA crowding load-balancing; 3) 4 policy modes (Fastest, Women's Safe-Lit, Step-Free, Combined); 4) Pruned Top-3 Bridges & Links `ΔAccess` ROI ranker (static pre-screen + MSA refinement); 5) Optional secondary `SC-1` synthetic fault-injection guard (`1` = `UNVERIFIED_LOGGED`, `2–4` = `CAUTION`, `≥5` = `EDGE_BLOCK`; rotating session nonces, `0B` PII); 6) 3 `SIMULATED` operational overlays (`SIMULATED Police #A9F2`, `SIMULATED ER Pre-Alert`, `SIMULATED Planning Queue`).
* **Technology Stack:**  
  Python, FastAPI, OSMnx *(bake)*, Pure-Python CSR, SQLite, React, TypeScript, MapLibre GL JS.
* **Proposed Architecture:**  
  Stage 01 (Graph Builder) pre-bakes organizer OSM, GTFS (or `route=bus` fallback), Hospitals/Schools/Markets POIs, and `10%–50%` failure scenarios into `BAKED_CSR_SQLITE` (`<25 MB` RSS; `<<512 MB` Render Free Tier). Stage 02 (Disruption & Crowding) runs cut-bridge cascade simulation, MSA crowding spillover, and organizer + optional 5-confirm synthetic fault sets producing `DISRUPTION_&_LOAD`. Stage 03 (Resilience Solver) optimizes `Cost = Time + Crowd + Dark/Step` with `Transfer = Board + Headway/2 + Crowd` and ranks pruned Top-3 Bridge & Link ROI via static cut-component & reverse-POI pre-screening + MSA refinement (`RECOVERY_&_ROI`). Stage 04 (Unified 1-Canvas UI) serves `FastAPI` REST (`/simulate`) to a `MapLibre GL JS` canvas with 3 `SIMULATED` operational overlays (`SIMULATED_SC1_APP`).
