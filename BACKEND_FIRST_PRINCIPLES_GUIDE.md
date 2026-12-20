# Path Rakshak (`SC-1`) — Backend Explained From Zero (First Principles · Plain English)

> **Purpose:** Understand **100% of your Path Rakshak Backend** from absolute scratch—with **zero scary jargon**, real everyday analogies, and exact worked numbers from [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py). Designed for **Atharva Awate (Backend Lead)** and formatted directly for **NotebookLM Audio/Video Explainers**.

---

## Chapter 1 · The Big Picture (How One Click Works End-to-End)

When someone opens Path Rakshak in a browser and drags a flood slider or asks for a safe route to a hospital, **four lightweight parts** work together like a well-rehearsed relay team:

1. **The Pre-Baked Atlas on Disk (`app/data/<city_id>/`) — Prepared Ahead of Time:**
   - Slow geographic tools (`OSMnx`, `GeoPandas`) run **offline before deployment**, never on the live web server.
   - They pack an entire city into tiny read-only files:
     - `cities_manifest.json` — the menu of cities (`synthetic_pilot`, `bengaluru`, `pune`, `kolhapur`).
     - `base_map.geojson` — the road lines, neighborhood polygons, and hospitals drawn once on the browser map.
     - `city_csr.bin` — an ultra-compact binary road network made purely for math (`5,286 bytes` for the 6-ward pilot; `~2.7 MB` even for `50,000` road links).
     - `city_graph.sqlite` — the lookup book linking math edge numbers back to street names, lighting info, hospitals, and pre-solved benchmark snapshots.
2. **The Frontend (`React + MapLibre`) — Just the Drawing Board:**
   - Loads `base_map.geojson` **once** via `GET /api/base-map`.
   - On every slider move or toggle, it sends a tiny JSON question (`POST /api/simulate`) and only paints color updates (`feature-state`) and route lines returned by the server.
3. **The FastAPI Traffic Controller (`main.py` + `quorum_guard.py`) — The Receptionist:**
   - Receives every HTTP request, checks inputs for safety (`0B PII`), and keeps **only 1 city in memory at a time** (evicting the previous city first so RAM stays ~`70–115 MB`, far below Render's `512 MB` free limit).
   - If the request matches an untouched preset (`0%`, `10.3%`, `27.6%`, `44.8%`) that already has a full pre-solved answer, it returns it immediately (`<15 ms`). Otherwise it checks a `128`-slot memory cache or calls the solver.
4. **The Pure-Python CSR Solver (`csr_solver.py`) — The Math Brain:**
   - Reads the packed binary `city_csr.bin` directly using built-in Python `array` shelves (no `NumPy`, no `Pandas`), finds safe & accessible routes around flooded bridges and jammed alleys in milliseconds, ranks the Top 3 repairs, and hands back clean JSON.

---

## Chapter 2 · Why `city_csr.bin` Fits a Whole City in `2.7 MB` (`CSR` From Zero)

Imagine a college with **20,000 classrooms (`nodes`)** and **50,000 hallways (`directed_edges`)** connecting them:

- **The Slow Way (Python Objects / Lists of Dicts):**
  Each classroom keeps its own cardboard box holding 50,000 individual paper slips (`Edge` dataclasses), each wrapped with labels and pointers scattered randomly across RAM. Opening 50,000 boxes inside a tight loop wastes hundreds of megabytes and slows Python down.
- **The CSR Way (*Compressed Sparse Row* = One Train Platform + Index Card):**
  Instead of 20,000 separate boxes, sort all 50,000 hallways by starting classroom (`u_idx`), and lay them end-to-end on flat shelves (`array('I')` for whole numbers, `array('d')` for decimals, `bytearray` for `0/1` switches):
  - `targets` holds where every hallway leads (`v_idx`).
  - `base_times` holds how many minutes it takes when empty.
  - `capacities` holds how many people fit in a 15-minute rush.
  - `lit_flags` and `step_free_flags` hold simple `1` or `0` switches.
  - `offsets` is just one tiny index card saying: *"Classroom `u` starts at slot `offsets[u]` and stops right before `offsets[u + 1]`."*
- **The Reverse Twin (`rev_offsets` + `rev_sources` + `rev_to_fwd_edge`):**
  Exactly the same flat shelf, except grouped by *destination* classroom `v` instead of start classroom `u`, with `rev_to_fwd_edge` pointing straight back to the forward hallway slot so we always read live crowds and closures accurately.

Because packed binary shelves avoid Python object wrappers (`~51 bytes/edge + 8 bytes/node`), `50,000` road links take **only ~2.7 MB** in RAM—smaller than a single photo—and load from disk in `<10 ms`. *(For Day-1 `synthetic_pilot`, `31` nodes and `98` directed edges take literally `5,286` bytes.)*

---

## Chapter 3 · How Routing Respects Safety, Wheelchairs & Broken Bridges

Before picking any path, the solver checks each hallway (`directed_edge`) in exact priority order:

1. **Can We Use This Transport Mode (`gtfs_mode`)?**
   - `road_only`: road and bridge edges only (`feed_group == 0`).
   - `full_gtfs`: roads + real bus/metro GTFS stops (`feed_group in {0, 1}`).
   - `osm_bus_fallback`: roads + auto-clustered `route=bus` corridors (`feed_group in {0, 2}`).
2. **Is It Broken—Or Preview-Repaired?**
   - If the user clicked **`Preview Repair`** for this link (`repair_idx` matches), the edge stays **open** even if disrupted or blocked!
   - Else if blocked by the `5-Confirm` fault gate (cutting **both** forward `_f` and reverse `_r` directions together via `corridor_idx`) OR cut because `cut_threshold_pct <= severity_pct`, the edge is closed.
3. **Hard Rule — Wheelchair / Step-Free Barrier:**
   - In `step_free` or `combined` mode, any edge with stairs (`step_free_flags == 0`) gets cost `∞` (**hard wall** — never routed onto steps!).
4. **Soft Rule — Women's Night Lighting Penalty (`Safe-Lit`):**
   - In `safe_lit` or `combined` mode, unlit streets (`lit_flags == 0`, like `S9_Dark_Bypass`) stay open only as a last resort, paying a steep routing penalty of **`3 × base_time + 15.0` minutes** (`e.g. 4.4 min -> 4.4 + 28.2 = 32.6 cost`) so commuters stay on well-lit avenues and buses whenever possible.
   - *Important fairness check:* That `3× + 15` night penalty steers routing *decisions*, while reported clock ETA only sums real travel + crowding minutes!

### The `3×` Speedup Trick: Reverse Multi-Source Dijkstra
- **Naive way:** Imagine `25` city wards each trying to find their closest Hospital, School, and Market. That takes `25 × 3 = 75` separate map searches per crowding round (`300` searches total!).
- **Path Rakshak Reverse Trick:** Instead of walking forward from each ward one by one, **pour water backward simultaneously from ALL Hospitals at once** (`dist = 0` at every surviving hospital) along `rev_offsets`. The moment the rising water reaches every ward centroid, **one single pass solved all 25 wards at once!**
  Doing that once each for Hospitals, Schools, and Markets takes **only `3` searches per round** (`12` total across 4 rounds instead of `300`), finishing `<700 ms` even at city scale.
- **Parallel-Street Guard:** Because a city can have two parallel roads between the same two junctions (`N2_W1_W3_Dark` vs `N3_W1_W3_Lit`), our Dijkstra stores the exact **`edge_idx`** taken (never just the junction node ID), so we never accidentally credit traffic onto the dark road instead of the lit one.

---

## Chapter 4 · Why Narrow Roads Jam & How `4-Iter MSA` Stops Gridlock

Real roads don't keep the same speed when 500 people cram onto a narrow lane. Path Rakshak uses the standard **BPR Crowding Curve**:

$$\text{realized\_time} = \text{base\_time} \times \text{caution\_mult} \times \left(1 + \alpha \cdot \left(\frac{\text{flow}}{\text{capacity}}\right)^2\right)$$

- `caution_mult = 1.5` when the edge has a caution flag (`2–4` confirmations or static flood warning).
- `alpha = 0.90` on roads/bridges (cars/crowds stall steeply) vs `0.45` on scheduled transit.
- Because `(flow / capacity)` is **squared**, doubling crowds past capacity hurts **4× worse**!

### Real Worked Numbers From `pilot_sim.py` (`10.3%` Mild Disruption)
Look at `S8_South_Underpass` (`3.8m` base, `520` cap, currently `1.5× CAUTION = 5.7m`) next to the narrow `S9_Dark_Bypass` (`4.4m` base, tiny `240` cap, unlit):
- **If You Ignore Crowding (`fastest`, 1 shot):** All 4 wards heading to market (`W1=138, W3=120, W4=114, W5=108` commuters) see `4.4m < 5.7m` and **all `480` people pile onto narrow `S9_Dark_Bypass`** (`2.00×` overload!). Its travel time explodes to `4.4 × (1 + 0.90 × 2.0²) = 20.24 minutes` (`17.86 min` city average).
- **With `4-Iteration MSA` (*Method of Successive Averages*):** Instead of flipping everyone blindly on round 1, MSA blends routes in shrinking steps (`1/1 = 100%`, `1/2 = 50%`, `1/3 = 33%`, `1/4 = 25%`):
  - **Round 1 (`100%`):** Sees `S9` jam at `20.24 min`.
  - **Round 2 (`50%` shift):** Shifts excess commuters onto `S8` + `N6+B2`, cutting `S9` load down to `240` (`1.00×`).
  - **Round 3 (`33%` blend):** Balances `S9` (`160`) vs `S8` (`228`).
  - **Round 4 (`25%` settle):** Reaches smooth equilibrium (`S9 = 205.5 / 0.86×` load, `S8 = 171.0 / 0.33×` load) — cutting peak overload from **`2.00×` down to `0.94×`** and city commute time from **`17.86m` down to `13.57m`!**

---

## Chapter 5 · Ranking Which Broken Bridge to Fix First (`Pre-Screen + ROI`)

When `13` corridors fail at `44.8%`, city engineers cannot rebuild everything overnight. Which **1 bridge** rescues the most isolated people?

1. **Fast Pre-Screen Filter (Skip Obvious Losers First):**
   - Any disrupted repair link with stairs (`step_free = 0`, like `B3_Old_Low_Bridge`) or `0` static travel savings (`L_South_Underpass_5of5` under `combined`) is immediately filtered into **`pruned_candidates`** (*Shown in UI `/planner` as "Skipped Candidates"*).
2. **Shortlist MSA Scoring (`top3` ROI):**
   - Remaining candidates are tested one by one by restoring `repair_idx` (offline `precompute_sweeps` uses `4-iter MSA`; live custom fault clicks use fast `2-iter` warm-started delta-MSA `<400 ms`).
   - Example at **`44.8%` Severe Cascade** in `synthetic_pilot`:
     - Baseline `Combined MSA`: **`83.3%` Access** (`1` isolated ward `W6`, `26.27m` eff, `24.54m` ER).
     - **`#1 B4_SouthEast_Culvert`:** Restoring it brings `W6` right back online → **`100.0%` Access (`+16.7pp`, `0` isolated, `-5.45m` saved!)**
     - **`#2 L_North_Trunk_Arterial`:** Relieves congestion (`-1.50m` saved).
     - **`#3 L_East_Hospital_Link`:** Speeds hospital trips (`-1.37m` saved).
3. **Why a Ward Failed (`isolate_reason`):**
   - Strictly *after* equilibrium finishes (zero change to traffic math), if a ward still can't reach a POI, we check why: blocked even for able-bodied pedestrians = **`physical_cut`**, blocked only by stairs = **`accessibility_barrier`**, or penalized by missing lights = **`dark_only`**.

---

## Chapter 6 · Stopping Fake Reports With Zero Personal Data (`0B PII`)

How do you stop one prankster from marking a healthy bridge flooded without tracking phones, names, or logins?

- **Ephemeral Nonce Gate (`quorum_guard.py` in RAM only):**
  - When the browser opens, it picks a short random throwaway token (`ephemeral_nonce`, e.g. `eph_7f3a`). Zero logins, zero phone numbers, zero cookies, zero SQLite user tables.
  - Inside server RAM, each corridor keeps a Python **`set`** of active tokens that reported it.
  - Because a mathematical `set` ignores duplicates, clicking "Flag Hazard" **6 times from 1 session** stays **`1 / 5` (`UNVERIFIED_LOGGED`, `1.0×` — routing unchanged)**.
  - **`2–4` unique sessions** → **`CAUTION` (`1.5×` caution slowdown)**.
  - **`>= 5` unique sessions** → **`EDGE_BLOCK` (`∞`, cuts both `_f` and `_r` directions)**.
  - Optional notes (`<=80` chars) automatically strip/reject any emails or 10-digit phone numbers (`pii_stored_bytes: 0`), and every fault submission or reset increments `fault_version[city_id]` so stale cached simulations immediately refresh.
- **3 `SIMULATED` Operational Overlays (`Guideline 04 Safe`):**
  1. **`SIMULATED_PATROL_A9F2`:** Shows which dark stretch (`lit = 0`) an opt-in night patrol watches, with `"commuter_identity": null` and `"persistent_id": null`.
  2. **`SIMULATED ER Pre-Alert`:** Lists every surviving hospital's ETA vs Naive GPS (`45.42m -> 24.54m`, `-46%`) with `persistent_ids: 0`.
  3. **`SIMULATED Planning Queue`:** Shows Top-3 ROI repairs + `pruned_candidates`.

---

## Chapter 7 · How FastAPI Ties It Together (`<15 ms` Presets, `1`-City RAM & Docker)

- **Strictly Single-Worker (`--workers 1`) on Render `512 MB`:**
  - `quorum_guard` fault flags, `fault_version`, the 128-slot LRU cache, and the single loaded `CityContext` live in one process's RAM (`~70–115 MB` total). Running multiple worker processes would split fault reports across separate RAM copies and double memory!
- **Three Speed Tiers on `POST /api/simulate`:**
  1. **Preset Fast Path (`<15 ms`):** Only if `fault_version == 0`, default solver settings (`4` iters, quorum `5`, `60m` penalty), standard preset (`0 / 10.3 / 27.6 / 44.8`), AND SQLite row `not kpi_only` (contains full `SimulateResponse`).
  2. **LRU RAM Cache (`<2 ms`):** Keyed by all request settings **plus `fault_version[city_id]`** (`128` entries).
  3. **Live Solver (`<30 ms` OD / `<700 ms` City Sweep):** Runs pure-Python CSR Dijkstra/MSA, stitches route coordinates in `O(1)` using `start_node_idx` reversal, attaches `Server-Timing: solve;dur=...`, and returns JSON.
- **Single-Container Offline Fallback (`Dockerfile`):** Serves `/health`, `/api/*`, `/data/*.pmtiles` (`Range`-enabled vector tiles), and compiled `frontend/dist` from one portable container — works with zero venue Wi-Fi at DYPIT Pimpri.

---

## Chapter 8 · Quick Zero-Scary-Jargon Cheat Sheet

| Engineering Term | Simple Everyday Meaning |
| :--- | :--- |
| **CSR (`PRCSR001`)** | Storing all city roads side-by-side on flat number shelves (`array`) + 1 starting-index card (`offsets`) so RAM stays ~2.7 MB. |
| **Reverse Multi-Source Dijkstra** | Flooding water backward from all Hospitals at once to solve every neighborhood's fastest route in 1 pass (`3×` speedup). |
| **BPR Crowding Curve** | Formula making travel time blow up quadratically when too many commuters squeeze onto one narrow street. |
| **4-Iteration MSA** | Splitting commuters in shrinking waves (`100% → 50% → 33% → 25%`) until traffic spreads evenly without jamming one shortcut. |
| **`ephemeral_nonce` (`0B PII`)** | A throwaway random ticket per browser tab used strictly inside RAM to count *5 distinct votes* without knowing *who* anyone is. |
| **Static Pre-Screen Pruning** | Skipping stairs or zero-benefit bridges in `<0.25s` before running full 4-round ROI simulations. |
| **`feature-state` + `start_node_idx`** | Sending tiny corridor IDs so MapLibre re-colors existing map lines in `<2 ms`, flipping vertices only when riding backward (`v → u`). |
