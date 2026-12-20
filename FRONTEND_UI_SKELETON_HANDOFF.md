# Path Rakshak (`SC-1`) — Pure UI Page & Element Skeleton

*(Structure-only skeleton: pages, sections, inputs, buttons, lists, modals, and backend data bindings. Styling/colors left completely to the UI team.)*

---

## 1. Site Map & Page List

- `/` — **Main Landing Page**
- `/console` — **Live 1-Canvas Recovery Map & Simulator** *(Core App)*
- `/reports` — **SC-1 Synthetic Fault-Injection & Quorum Guard (`5-Confirm`)**
- `/safety` — **Women's Night Safety & Anonymous Police Ping (`#A9F2`)**
- `/planner` — **Town Planner Bridge/Link ROI & 108 EMS Triage**
- `/benchmarks` — **Pilot vs. GPS Comparison & Live Server Telemetry**
- `/settings` — **City Dataset, Offline Mode, Privacy Nonce, Accessibility & Disclosures**
- `*` — **404 Not Found Fallback Page** *(clean redirect back to `/` or `/console`)*
- **Global Overlays:** Top Header Bar · Side Nav Rail · `Flag Hazard` Modal · `Route Steps` Drawer · `Edge Click / Drop-Pin` Popover · `Offline Fallback` Banner · Toast Alerts

---

## 2. Shared App Shell (Wraps `/console` through `/settings`)

### A. Top Bar
- Brand logo / title → clicks back to `/`
- Active city badge (`Synthetic Pilot` / `Pune` / `Kolhapur`)
- Server connection indicator (`API Online + RAM MB` vs `Offline Mock`)
- Active ephemeral session token readout (`Session #7F3A · 0B PII`) + `Regenerate Token` icon button
- Quick button: **`Nearest ER SOS`** *(1-tap jump to `/console` hospital route + opt-in pre-alert)*
- Global button: **`+ Flag Hazard`** (opens `Inject Fault Modal` from anywhere)

### B. Side Navigation Rail (Desktop) / Bottom Tabs (Mobile)
1. `Recovery Map` (`/console`)
2. `Fault Guard` (`/reports`) + live counter badge of active faults
3. `Night Safety` (`/safety`) + active toggle indicator (`ON`/`OFF`)
4. `Planner & EMS` (`/planner`)
5. `Benchmarks` (`/benchmarks`)
6. `Settings` (`/settings`) *(pinned at bottom)*

---

## 3. Page-by-Page Skeleton (Every Minute Element)

### Page 1: `/` — Main Landing Page
- **Navbar:** Brand title · Quick links (`Capabilities`, `Map Preview`, `Proof`, `Team`) · `Flag Hazard` button · `Open Recovery Console` CTA button
- **Hero Section:**
  - Tagline + Headline + Short description
  - Primary CTA (`Open Recovery Console →`) + Secondary CTA (`See Capabilities`)
  - 4-item headline KPI strip (`Access Rescued`, `Lit & Step-Free %`, `ER Delay Drop`, `Memory/Speed`)
  - Interactive Mini Preview Card:
    - Mode selector (`Combined`, `Safe-Lit`, `Step-Free`, `Fastest+MSA`)
    - Severity selector (`10.3%`, `27.6%`, `44.8%`)
    - Mini map diagram + `Police Ping ON/OFF` switch + 4 live KPI numbers
- **Capabilities Section (6 Cards):**
  1. `Multimodal + MSA Load Balance`
  2. `Women's Safe-Lit & Zero-PII Police Ping`
  3. `Step-Free Accessibility Lock`
  4. `5-Confirm Community Guard`
  5. `108 EMS Pre-Alert & Top-3 Repair ROI`
  6. `Pre-Baked Offline CSR Speed`
- **4-Stage Pipeline Strip:** `Stage 01 Graph Baker` → `Stage 02 Cascade & Quorum` → `Stage 03 Resilience & ROI Solver` → `Stage 04 1-Canvas UI` + Stack list
- **Comparison + Quorum Demo Section:**
  - `Standard GPS` vs `Path Rakshak` 4 comparison bars (`Access`, `Safe-Lit`, `Step-Free`, `ER Time`)
  - Interactive test card (`Test 1-Device 6× Spam` vs `Test 5-Session Confirm`)
- **Footer:** Team Shadow names (`Atharva Awate`, `Venkatesh Pai`, `Maahi Kabra`, `Tanishka Jadhav`) · College · MIT License

---

### Page 2: `/console` — Live Recovery Console *(Main Working Screen)*
Split into **Left Control Panel** + **Full-Height Map Canvas** + **Floating Overlays**:

- **Workspace Top Strip (Inside `/console`):**
  - **Search Bar:** Jump straight to any Ward, Intersection, Corridor ID, or Hospital (`e.g. W6`, `B4 Culvert`, `H1_Central_ER`)
  - **4 Quick-Demo Scenario Presets:** `1. Night Safety #A9F2` · `2. Severe 44.8% Cascade` · `3. 5-Confirm Anti-Troll` · `4. #1 Culvert Repair`

- **Left Control Panel:**
  1. **Route Mode & Endpoints:**
     - Switch: `City-Wide Ward Sweep` vs `Custom Point A → Point B`
     - `Origin (A)` dropdown / map-pick · `Destination (B)` dropdown (`Nearest ER` or intersection) · **`Swap A ↔ B`** button
     - **`1-Tap Nearest Hospital + Send SIMULATED ER Pre-Alert`** quick button *(computes fastest safe ER route & dispatches opt-in ETA notice, `0B PII`)*
  2. **Routing Policy Switch (4 Modes — Exact API slugs):**
     - `Combined` (`combined`) *(Lit + Step-Free + MSA)*
     - `Safe-Lit` (`safe_lit`) *(Women's Night)*
     - `Step-Free` (`step_free`) *(Wheelchair / Elderly)*
     - `Fastest + MSA` (`fastest_msa`) *(Travel time + crowding balance)*
  3. **Transit Feed Mode Selector (Exact API slugs):**
     - `Full GTFS` (`full_gtfs`) | `OSM route=bus Fallback` (`osm_bus_fallback`) | `Road Only (Naive)` (`road_only`)
  4. **Disruption Severity Slider:**
     - Continuous slider `0% → 50%` with quick-snap presets (`0%`, `10.3%`, `27.6%`, `44.8%`)
     - Text readout: `Corridors Cut: X / Total`
  5. **Comparison Toggle:**
     - Checkbox: `Show Naive GPS Route Overlay` (draws naive route + bottleneck overload count)
  6. **Women's Night Police Toggle:**
     - `OFF / ON` switch
     - Subtext showing `Active (#A9F2 · 0B PII)` vs `Inactive`
  7. **2×2 Live KPI Summary Box:**
     - `Essential Access %` (vs Naive %)
     - `Isolated Wards Count`
     - `Effective ER Time (min)`
     - `Safe-Lit % / Step-Free %`
     - Server solve latency badge (`XX ms`)
  8. **Button:** `View Step-by-Step Route Itinerary` (opens `Route Steps Drawer`)

- **Main Map Canvas (`MapLibre GL JS`):**
  - **Layers:** Base city road skeleton · Ward boundaries (Rescued vs Isolated states) · GTFS transit stops & `route=bus` lines · Severed bridges & 5-confirm blocked segments · Active recovered multimodal path · Naive GPS comparison path (optional) · Reported hazard pins
  - **Map Top-Left Overlay:** Active route breadcrumb + current mode (`e.g. W3 → GTFS_A → Hub SC → GTFS_B → H1`)
  - **Map Top-Right Overlay (visible only when Police toggle ON):** `SIMULATED PATROL #A9F2 · Segment Name · 0 Persistent IDs`
  - **Map Bottom-Left Legend & Layer Checklist:**
    - Collapsible **`Map Layers`** checkboxes: `Unlit Night Stretches` · `Stepped Stairs` · `GTFS / Bus Stops & Hubs` · `Ward Zones` · `Hazard Pins`
    - Line key + **`Drop Pin to Flag Hazard`** cursor toggle *(click anywhere on map to auto-snap to nearest road corridor)*
  - **Map Bottom-Right Collapsible Panel (3 `SIMULATED` Operational Cards):**
    - `SIMULATED Police #A9F2` (status + corridor monitored)
    - `SIMULATED ER Pre-Alert` (nearest surviving hospital + ETA)
    - `SIMULATED #1 Repair ROI` (top candidate + `+[X]pp` + **`Preview Repair`** toggle button to test restoring it live on the map)
  - **Click-on-Road Popover:** Appears where user clicks an intersection/edge:
    - Corridor Name & Mode (`road` / `bridge` / `bus`)
    - Attributes: `Lit (Yes/No · Verified/Unverified proxy badge)` · `Step-Free (Yes/No · Verified/Unverified proxy badge)` · `Current Load Ratio` · `Quorum Count (X/5)`
    - Button: **`Flag Hazard Here`** (opens `Inject Fault Modal` pre-filled with this edge)

---

### Page 3: `/reports` — SC-1 Synthetic Fault-Injection & Quorum Guard (`5-Confirm`)
*(Aligned 1-to-1 with submitted Round 1 PPT: synthetic fault guard only, zero PII, zero social feed/photo uploads)*
- **Summary Counters Row:** `Corridors Monitored` · `Edge Blocked (≥5)` · `Caution (2–4)` · `Unverified (1)` · `PII Stored (0B)`
- **Left Column (Active Synthetic Fault Scenarios & Guard Feed):**
  - Search input (`Filter by corridor ID`)
  - Filter tabs (`All`, `Edge Block (≥5)`, `Caution (2–4)`, `Unverified (1)`)
  - **Fault Card List** *(each card has)*:
    - Corridor Name + Disruption Type Tag (`Broken Bridge` / `Waterlogging` / `Dark Street` / `Blocked Stairs` / `Lane Cut`)
    - Status badge (`UNVERIFIED_LOGGED`, `CAUTION 1.5×`, `EDGE_BLOCK`)
    - 5-step visual quorum bar (`X / 5 unique ephemeral sessions`)
    - Action 1: **`+ Inject Confirmation (+1 Session)`** (submits using current ephemeral nonce)
    - Action 2: **`Show on Map`** (opens `/console` focused on this corridor)
- **Right Column (Anti-Manipulation Quorum Tester):**
  - Rules card explaining `1 = UNVERIFIED_LOGGED (1.0×)`, `2–4 = CAUTION (1.5×)`, `≥5 = EDGE_BLOCK (Reroute)`
  - Button 1: **`Test 6× Spam From 1 Session`** → displays output log showing counter stays `1/5 UNVERIFIED_LOGGED`
  - Button 2: **`Simulate 5 Distinct Ephemeral Sessions`** → dispatches 5 unique nonces and flips edge to `5/5 EDGE_BLOCK`
  - Button 3: **`Reset Fault Scenarios`** (calls `/api/reset-faults`)

---

### Page 4: `/safety` — Women's Night Safety & Police Ping Console
- **Privacy Banner:** States clearly what is NOT stored (`0` names, `0` phones, `0` login IDs, `0` location history)
- **Left Card (User Controls):**
  - Dark-corridor Avoidance Switch (`Enforce Safe-Lit Penalty` + weight readout)
  - Master **Opt-In Dark-Corridor Police Ping Toggle** (`ON` / `OFF`)
  - List of unlit road segments currently avoided vs flagged in the loaded city
  - Ephemeral Session Box: current random token (`eph_7f3a`), session expiry timer, **`Rotate Session Token`** button
- **Right Card (Live Police Payload Inspector — `SIMULATED PATROL #A9F2`):**
  - If Toggle `ON`: prints exact JSON sent (`patrol_unit`, `corridor_segment`, `commuter_identity: null`, `persistent_id: null`)
  - If Toggle `OFF`: shows empty state (`"No beacon active — all routing stays on-device / local"`)

---

### Page 5: `/planner` — Municipal Repair ROI & 108 EMS Triage
- **Top Section — Pruned Top-3 Repair Priority List (`SIMULATED Planning Queue`):**
  - Cards `#1`, `#2`, `#3` showing:
    - Candidate Bridge/Link Name
    - `Access Gain (+pp)` · `Wards Reconnected` · `Time Saved (min)`
    - Button: **`Preview Fix on Map`** (links to `/console?repair=<candidate_id>`)
  - Expandable Accordion: **`Skipped Candidates (Algorithmic Pruning Log)`** — lists candidates pruned before full MSA (e.g. non-step-free or zero-gain links)
- **Bottom Section — Hospital / 108 ER Triage Table (`SIMULATED ER Pre-Alert`):**
  - Columns: `Hospital Name` · `Reachable Status` · `Path Rakshak ETA` · `Naive GPS ETA` · `Time Saved` · `Pre-Alert Status`

---

### Page 6: `/benchmarks` — Impact Proof & Live Server Telemetry
- **Top Section — Live Backend Health (`GET /health`):**
  - Server RAM Usage (`e.g. 64 MB / 512 MB limit`)
  - Loaded Graph Counts (`Nodes`, `Directed Edges`, `Dead Corridors: 0`)
  - **`Ping Server Now`** refresh button + response time (`ms`)
- **Middle Section — Before/After Visual Bars:**
  - `Essential Access %`, `Safe-Lit %`, `Step-Free %`, `ER Delay` (Naive GPS vs Path Rakshak)
- **Bottom Section — Full Sweep & Ablation Table:**
  - Rows: `0% Healthy`, `10.3% Mild`, `27.6% Moderate`, `44.8% Severe`
  - Toggle/Tab: `Full GTFS Mode` vs `Tier-2 OSM route=bus Fallback Mode` + `No-Crowding vs MSA Comparison` (`2.00× → 0.94×`)

---

### Page 7: `/settings` — Configuration, Offline Mode & Disclosures
- **1. City Dataset Switcher:**
  - Radio list (`city_id`): `Synthetic 6-Ward Pilot` (`synthetic_pilot`) · `Pune Baked Graph` (`pune`) · `Kolhapur Baked Graph` (`kolhapur`) · `Custom Venue Bake` (`custom_venue`)
  - Status text showing currently baked date & corridor count
- **2. Backend & Offline Resilience:**
  - API Base URL text field (`http://localhost:8000` / Render URL) + `Test Connection` button
  - Toggle: **`Force Offline Mock Mode`** *(safety fallback if internet/Render sleeps)*
  - Toggle: **`Use Local Basemap Files`** (`Offline PMTiles/GeoJSON` vs `Online Vector Tiles`)
- **3. Solver Defaults & Accessibility Overrides:**
  - Numeric/slider inputs (with **`Reset Defaults`** button): `MSA Iterations (4)`, `Quorum Threshold (5)`, `Disconnected Penalty (60 min)`
  - Accessibility Toggles: **`Large Text / High-Contrast UI`** · **`Keyboard Shortcut Hints`** *(full `aria-label` + keyboard focus support across sliders & tabs)*
- **4. Session & Export Tools:**
  - `Regenerate Ephemeral Session Nonce`
  - `Reset All Simulated Hazard Flags`
  - `Download Current Run Snapshot (.json)`
- **5. Sandbox Compliance, Licenses & Guideline #05 Disclosure:**
  - Explicit **SIMULATED Sandbox Notice** *(Police `#A9F2`, ER Pre-Alert, and Planning Queue are simulated sandbox overlays — no live emergency dispatch)*
  - Team Shadow roster + KIT College of Engineering, Kolhapur
  - Project License (`MIT`) + Open-source stack & data (`OSM ODbL`, `GTFS`) + AI assistance disclosure

---

## 4. Popups, Drawers & Edge States

1. **`Inject Fault / Flag Hazard Modal`** *(opens from `+ Flag Hazard`, edge click, or map Drop-Pin)*:
   - `Corridor` dropdown (auto-snapped from clicked map pin/edge, or manual pick)
   - `Fault Type` selector (`Broken Bridge` `broken_bridge`, `Waterlogging` `waterlogging`, `Dark Street` `dark_street`, `Blocked Stairs` `blocked_stairs`, `Lane Cut` `lane_cut`)
   - `Session Mode` (`Current Ephemeral Nonce (+1)` vs `Demo 5-Session Burst`)
   - `Optional Note` input (max 80 chars, synthetic label only, `0B PII`)
   - `Cancel` & `Submit Fault` buttons
2. **`Route Steps Drawer`** *(slide-over panel on `/console`)*:
   - Vertical timeline of each hop (`Segment Name`, `Mode: Walk / Bus / Transfer`, `Minutes`, `Lit ✓/✗`, `Step-Free ✓/✗`)
   - Summary total at bottom
3. **`Offline Fallback Banner`:**
   - Slim alert strip at top when API fails/times out: *"Backend unreachable — running on local snapshot. [Retry]"*
4. **`Map Error Fallback`:**
   - If WebGL fails on a laptop/projector, automatically displays the lightweight SVG map instead of a blank error screen.
5. **Loading Skeletons, Empty States & `404` Route:**
   - Skeleton placeholder rows while `/simulate` loads; clear `"No hazards reported yet"` card on `/reports` if count is `0`; catch-all `*` `404` page linking back to `/` and `/console`.
   - **Accessibility Baseline (`a11y`):** Every interactive button, policy toggle, map filter, and slider has `aria-label` + visible keyboard `:focus-visible` outlines.

---

## 5. Folder Tree & Split Between Both UI Members

```text
app/frontend/src/
├── api/          # client.ts, mockData.ts
├── state/        # AppContext.tsx
├── types/        # api.ts
├── components/
│   ├── layout/   # AppShell, TopBar, SideNav
│   ├── map/      # MapCanvas, EdgeClickPopover, RouteStepsDrawer
│   ├── console/  # ControlPanel, PoliceToggleCard, KpiStrip, SimOverlaysDrawer
│   └── modals/   # InjectFaultModal, OfflineBanner, Toasts
└── pages/        # Landing, RecoveryConsole, FaultGuard, WomenSafety, PlannerRoi, Benchmarks, Settings
```

- **UI Member 1:** `App.tsx`, `types/api.ts`, `LandingPage`, `RecoveryConsolePage` (`MapCanvas` + `ControlPanel` + `EdgeClickPopover`), `WomenSafetyPage`, `RouteStepsDrawer`
- **UI Member 2:** `AppShell` (`TopBar` + `SideNav`), `mockData.ts`, `client.ts`, `FaultGuardPage`, `PlannerRoiPage`, `BenchmarksPage`, `SettingsPage`, `InjectFaultModal`, `OfflineBanner`

### Backend Endpoints Needed from Atharva
- `GET /health`
- `GET /api/base-map?city_id=...`
- `POST /api/simulate`
- `POST /api/report-fault`
- `POST /api/reset-faults`
