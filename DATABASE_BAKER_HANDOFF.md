# Path Rakshak (`SC-1`) — Database & Offline Map Baker Complete Spec + Data Guide

> **Owner:** **Venkatesh Pai** (Database & Offline Map Baker)  
> **Syncs 1-to-1 With:**  
> - **Backend (Atharva):** `app/backend/csr_solver.py`, `quorum_guard.py`, `main.py`  
> - **Frontend (Maahi & Tanishka):** [FRONTEND_UI_SKELETON_HANDOFF.md](file:///e:/atharva/INCURSION_2027/FRONTEND_UI_SKELETON_HANDOFF.md)  
> - **Reference Truth Model:** [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py)  
>
> **Golden Rule:** Heavy GIS libraries (`OSMnx`, `GeoPandas`, `Shapely`, `Pyrosm`) run **ONLY on your dev machine inside `app/baker/`**. They NEVER enter Render `requirements.txt`. Your output is strictly lightweight, pre-baked files in `app/data/<city_id>/` (`city_graph.sqlite`, `city_csr.bin`, `base_map.geojson`, optional `basemap.pmtiles`).

---

## 1. Exact Folder Skeleton (What Venkatesh Builds)

```text
app/
├── baker/
│   ├── requirements_baker.txt     # osmnx, geopandas, shapely, networkx, requests (DEV ONLY)
│   ├── config_cities.json         # City bounding boxes, target node caps, OSM/GTFS URLs
│   ├── bake_synthetic.py          # Converts pilot_sim.py exact 6-ward graph -> SQLite + CSR + GeoJSON
│   ├── osm_extractor.py           # Pulls OSM roads, bridges, lit/steps tags, hospitals/schools/markets
│   ├── gtfs_loader.py             # Parses GTFS zip OR builds Tier-2 OSM route=bus fallback network
│   ├── corridor_grouper.py        # Merges fragmented OSM ways into named corridors + B1..Bn repair IDs
│   ├── ward_generator.py          # Loads ward GeoJSON OR builds K-means synthetic wards + demand
│   ├── precompute_sweeps.py       # Runs Atharva's csr_solver offline for 0/10.3/27.6/44.8% & Top-3 ROI
│   ├── schema_adapter.py          # 24H Finale CLI flag adapter for custom organizer CSV/OSM/GTFS
│   ├── bake_graph.py              # Master CLI entrypoint (--city pune --bbox ... --gtfs ...)
│   └── validate_bake.py           # Quality gates (largest SCC > 90%, 0 unmatched POIs, 0 dead edges)
└── data/
    ├── cities_manifest.json       # Registry read by GET /health & Frontend /settings switcher
    ├── synthetic_pilot/           # 6-ward exact pilot_sim.py dataset (Day-1 default!)
    │   ├── city_graph.sqlite
    │   ├── city_csr.bin
    │   └── base_map.geojson
    ├── pune/                      # Real city #1 (Full GTFS + OSM)
    │   ├── city_graph.sqlite
    │   ├── city_csr.bin
    │   ├── base_map.geojson
    │   └── basemap.pmtiles        # Offline MapLibre vector tiles (zero-WiFi DYPIT finale proof)
    └── kolhapur/                  # Real city #2 (Tier-2 OSM route=bus Fallback proof!)
        ├── city_graph.sqlite
        ├── city_csr.bin
        ├── base_map.geojson
        └── basemap.pmtiles
```

---

## 2. Exact Data Sources — What You Need & Where to Get Everything

| Data Layer | Needed Attributes | Primary Source (Exact Place to Download) | Backup / Finale Offline Method |
| :--- | :--- | :--- | :--- |
| **1. Road & Walk Graph** | `highway`, `bridge`, `tunnel`, `lit`, `steps`, `wheelchair`, `lanes`, `maxspeed`, `length`, coordinates | **Overpass / OSMnx Python** (`ox.graph_from_bbox(...)`) OR **Geofabrik Western India** `.osm.pbf` (`download.geofabrik.de/asia/india/western-zone-latest.osm.pbf`) | **BBBike Custom Extract** (`extract.bbbike.org` — pick Pune or Kolhapur bbox `.osm.pbf`, small ~15–40 MB file) |
| **2. Essential POIs** | Hospitals/Clinics, Schools/Colleges, Food Markets/Mandis | Same **OSM Overpass/OSMnx** query:<br>• Hospital: `amenity=hospital` / `amenity=clinic`<br>• School: `amenity=school` / `amenity=college`<br>• Market: `amenity=marketplace` / `shop=supermarket` | **data.gov.in / NHM Hospital Directory CSV** (`data.gov.in` health centers lat/lon) + manual 6-POI JSON override for 24H finale |
| **3. Public Transit (Full GTFS)** | `stops.txt`, `routes.txt`, `trips.txt`, `stop_times.txt` (Pune PMPML) | **OpenCity India** (`data.opencity.in` -> search `PMPML GTFS`), **MobilityData Catalog** (`database.mobilitydata.org`), or GitHub Indian GTFS mirrors | If GTFS zip is missing/stale for a city, script auto-falls back to **OSM `route=bus`** (`gtfs_loader.py`) |
| **4. Transit Tier-2 Fallback (`route=bus`)** | Bus stop nodes & bus route ways (Kolhapur KMT / fallback) | **OSM Overpass query:** `rel["type"="route"]["route"="bus"](bbox)` + `node["highway"="bus_stop"](bbox)` | Auto-cluster bus stops along `highway=primary|secondary` corridors every `600m` |
| **5. Wards & Population Demand** | Ward boundaries (`W1..Wn`), ward centroid, `demand` (15-min peak commuters) | **DataMeet Municipal Wards** (`github.com/datameet/Municipal_Spatial_Data`) + **OpenCity Pune Wards GeoJSON** | **Grid / K-Means Polygon Fallback** (`ward_generator.py` splits bbox into 6–20 equal demand zones if no GeoJSON exists) |
| **6. Offline Map Tiles (Zero-WiFi)** | Base streets, water, buildings for MapLibre GL JS | **Protomaps CLI** (`pmtiles extract https://build.protomaps.com/<latest>.pmtiles city.pmtiles --bbox=...`) — creates a single `<15 MB` offline tile archive | Simplified **local `base_map.geojson`** rendered directly as MapLibre vector/line layers (zero tile server needed!) |
| **7. Day-1 Synthetic Truth Dataset** | Exact 6 wards, 29 corridors (49 incl. GTFS/bus), 6 POIs | **Already inside** [pilot_sim.py](file:///e:/atharva/INCURSION_2027/pilot_sim.py) (`build_synthetic_corridor()`) | Assign clean synthetic `(lon, lat)` grid coordinates in `bake_synthetic.py` (see Section 5 below) |

---

## 3. Complete SQLite Schema (`city_graph.sqlite`) — Strictly `0B PII`

> **Privacy Law (`SC-1` + `0B PII`):** There are **NO** `users`, `phones`, `accounts`, `emails`, `ips`, or `trip_history` tables anywhere in SQLite. Even fault-guard ephemeral nonces stay in RAM inside Atharva's `quorum_guard.py` (never persisted to disk).

```sql
PRAGMA journal_mode = WAL;     -- During offline bake ONLY; run `PRAGMA journal_mode = DELETE; VACUUM;` before copying to app/data/ for Render read-only safety!
PRAGMA foreign_keys = ON;

-- 1. Metadata about the baked city dataset (feeds GET /health & Page 7 /settings)
CREATE TABLE city_meta (
    city_id             TEXT PRIMARY KEY,   -- 'synthetic_pilot' | 'pune' | 'kolhapur' | 'custom_venue'
    display_name        TEXT NOT NULL,
    bbox_json           TEXT NOT NULL,      -- "[min_lon, min_lat, max_lon, max_lat]"
    center_lon          REAL NOT NULL,
    center_lat          REAL NOT NULL,
    default_zoom        REAL NOT NULL,
    baked_at_iso        TEXT NOT NULL,      -- ISO UTC timestamp e.g. '2026-12-17T14:30:00Z'
    node_count          INTEGER NOT NULL,
    directed_edge_count INTEGER NOT NULL,
    raw_edge_count      INTEGER NOT NULL DEFAULT 0, -- Pre-contraction OSM directed edge count (for /benchmarks transparency)
    corridor_count      INTEGER NOT NULL,
    lit_osm_pct         REAL NOT NULL DEFAULT 100.0, -- % of corridors tagged explicitly via OSM lit=* (vs highway_proxy)
    step_osm_pct        REAL NOT NULL DEFAULT 100.0, -- % of corridors tagged explicitly via OSM steps/wheelchair
    largest_scc_ratio   REAL NOT NULL,      -- Quality gate: must be > 0.90
    dead_corridors      INTEGER NOT NULL,   -- Must be 0
    has_full_gtfs       INTEGER NOT NULL    -- 1 = True, 0 = OSM route=bus fallback only
);

-- 2. Graph vertices (maps integer idx <-> string node_id used by solver & GeoJSON)
CREATE TABLE nodes (
    node_idx   INTEGER PRIMARY KEY,         -- 0 .. N-1 (matches CSR offsets index!)
    node_id    TEXT UNIQUE NOT NULL,        -- e.g. 'W1', 'N_Hub_W', 'GTFS_A@W1', 'H1_Central_ER'
    node_type  TEXT NOT NULL,               -- 'ward' | 'hub' | 'poi' | 'gtfs_stop' | 'bus_stop' | 'road_jct'
    lon        REAL NOT NULL,
    lat        REAL NOT NULL
);

-- 3. Urban Wards / Origin Zones (feeds /console dropdowns, ward shading, Page 6 sweeps)
CREATE TABLE wards (
    ward_id       TEXT PRIMARY KEY,         -- 'W1' .. 'W6' (or ward code)
    ward_name     TEXT NOT NULL,
    centroid_idx  INTEGER NOT NULL REFERENCES nodes(node_idx),
    population    INTEGER NOT NULL,
    peak_demand   REAL NOT NULL,            -- commuters / 15-min peak window
    polygon_geojson TEXT NOT NULL           -- GeoJSON Polygon geometry string for MapLibre Ward layer
);

-- 4. Essential Destinations (Hospitals, Schools, Markets)
CREATE TABLE pois (
    poi_id        TEXT PRIMARY KEY,         -- 'H1_Central_ER', 'S1_Central_High', 'M1_East_Wholesale'
    poi_name      TEXT NOT NULL,
    poi_type      TEXT NOT NULL,            -- 'hospital' | 'school' | 'market'
    node_idx      INTEGER NOT NULL REFERENCES nodes(node_idx),
    er_capacity   INTEGER DEFAULT 0,        -- ER triage beds (for SIMULATED ER Pre-Alert)
    lon           REAL NOT NULL,
    lat           REAL NOT NULL
);

-- 5. Logical Physical Corridors (group fragmented OSM ways; power Map clicks, Popovers & /reports)
CREATE TABLE corridors (
    corridor_idx        INTEGER UNIQUE NOT NULL, -- 0 .. C-1 (matches CSR corridor_idx array!)
    corridor_id         TEXT PRIMARY KEY,   -- e.g. 'B1_Central_Bridge', 'S8_South_Underpass', 'S9_Dark_Bypass'
    display_name        TEXT NOT NULL,      -- Human readable street/bridge name
    ui_mode             TEXT NOT NULL,      -- 'road' | 'bridge' | 'bus' (matches EdgeClickPopover)
    lit                 INTEGER NOT NULL,   -- 1 = Safe-Lit, 0 = Unlit/Dark
    lit_source          TEXT NOT NULL DEFAULT 'osm_tag',      -- 'osm_tag' | 'highway_proxy' (PPT Slide 6 transparency)
    step_free           INTEGER NOT NULL,   -- 1 = Wheelchair Accessible, 0 = Stepped/Overpass
    step_source         TEXT NOT NULL DEFAULT 'osm_tag',      -- 'osm_tag' | 'highway_proxy' (UI shows Unverified proxy badge)
    disruption_tier     INTEGER NOT NULL,   -- 0=survives, 1=cuts @10.3%, 2=cuts @27.6%, 3=cuts @44.8%
    cut_rank_pct        REAL NOT NULL,      -- Smooth slider threshold (0.0..50.0, or 999.0 if survives 50%)
    static_caution_tier INTEGER NOT NULL,   -- 0=none, 1=caution @10.3%+, 2=caution @27.6%+
    repair_candidate    TEXT,               -- NULL or repair ID e.g. 'B4_SouthEast_Culvert'
    dynamic_gate_tag    TEXT,               -- NULL or 'S8_5OF5_GATE' / 'DYNAMIC_5OF5_GATE' (1 real flood underpass per city)
    default_fault_type  TEXT,               -- 'broken_bridge'|'waterlogging'|'dark_street'|'blocked_stairs'|'lane_cut'
    start_node_idx      INTEGER,            -- u_idx orientation of geometry_geojson for O(1) v->u polyline reversal
    geometry_geojson    TEXT NOT NULL       -- Douglas-Peucker (~5m, 5-decimal) simplified GeoJSON LineString
);

-- 6. Repair Candidates (powers Page 5 /planner Top-3 ROI & Pruning Log)
CREATE TABLE repair_candidates (
    repair_idx       INTEGER UNIQUE NOT NULL, -- 1 .. R (0 reserved for NULL / no repair)
    repair_id        TEXT PRIMARY KEY,        -- 'B4_SouthEast_Culvert', 'L_North_Trunk_Arterial'
    display_name     TEXT NOT NULL,
    primary_corridor TEXT NOT NULL REFERENCES corridors(corridor_id),
    est_cost_tier    TEXT NOT NULL,           -- 'LOW' | 'MEDIUM' | 'HIGH' (synthetic label)
    lon              REAL NOT NULL,
    lat              REAL NOT NULL
);

-- 7. Directed Edges linking SQLite <-> city_csr.bin exact index
CREATE TABLE directed_edges (
    edge_idx          INTEGER PRIMARY KEY,    -- 0 .. E-1 (exact index inside city_csr.bin!)
    eid               TEXT UNIQUE NOT NULL,   -- 'N1_W1_Hub_f', 'brdA_W1'
    corridor_id       TEXT NOT NULL REFERENCES corridors(corridor_id),
    u_idx             INTEGER NOT NULL REFERENCES nodes(node_idx),
    v_idx             INTEGER NOT NULL REFERENCES nodes(node_idx),
    solver_mode       TEXT NOT NULL,          -- 'road'|'bridge'|'gtfs_board'|'gtfs_ride'|'gtfs_xfer'|'gtfs_alight'|'bus_board'|'bus_ride'|'bus_alight'
    base_time_min     REAL NOT NULL,
    capacity          REAL NOT NULL,
    lit               INTEGER NOT NULL,
    step_free         INTEGER NOT NULL,
    disruption_tier   INTEGER NOT NULL,
    cut_threshold_pct REAL NOT NULL,          -- Mirrors corridors.cut_rank_pct for continuous slider
    static_caution    INTEGER NOT NULL,
    repair_id         TEXT,
    dynamic_gate      TEXT
);

-- 8. Pre-Computed Policy Sweeps (instant <15 ms response for /console presets & /benchmarks table)
CREATE TABLE preset_sweeps (
    sweep_key            TEXT PRIMARY KEY,  -- '{mode}:{gtfs_mode}:{severity_pct:.1f}:{use_crowding}:{use_caution}:{repair_id}'
    mode                 TEXT NOT NULL,     -- 'combined'|'safe_lit'|'step_free'|'fastest_msa'|'naive_gps'
    gtfs_mode            TEXT NOT NULL,     -- 'full_gtfs'|'osm_bus_fallback'|'road_only'
    severity_pct         REAL NOT NULL,     -- 0.0 | 10.3 | 27.6 | 44.8
    use_crowding         INTEGER NOT NULL,  -- 1 = 4-iter MSA, 0 = No-Crowding baseline
    use_caution          INTEGER NOT NULL,  -- 1 = Caution 1.5x enabled, 0 = off
    repair_id            TEXT NOT NULL,     -- 'none' or repair_candidates.repair_id
    essential_access_pct REAL NOT NULL,
    isolated_wards       INTEGER NOT NULL,
    effective_travel_min REAL NOT NULL,
    effective_er_min     REAL NOT NULL,
    safe_lit_share_pct   REAL NOT NULL,
    step_free_share_pct  REAL NOT NULL,
    max_edge_load_ratio  REAL NOT NULL,
    payload_json         TEXT NOT NULL      -- Full cached SimulateResponse JSON (routes, wards, ROI, pruned_candidates, er_triage_rows)
);

-- Helpful Indexes for Fast API Queries
CREATE INDEX idx_edges_corridor ON directed_edges(corridor_id);
CREATE INDEX idx_edges_repair   ON directed_edges(repair_id);
CREATE INDEX idx_nodes_type     ON nodes(node_type);
```

---

## 4. Compact CSR Binary Layout (`city_csr.bin`) — Synced to `pilot_sim.py`

Atharva's `csr_solver.py` loads this directly with Python stdlib `array` + `struct` in `<10 ms` (`<35 MB` RAM even at `50,000` edges, zero NumPy needed).

**Mandatory Serialization & Sort Rules (1-to-1 Sync):**
- **Strict Sort Order:** Assign `directed_edges.edge_idx` (`0..E-1`) ONLY AFTER sorting edges strictly by `(u_idx, v_idx, eid)`. Build `rev_offsets` / `rev_sources` / `rev_to_fwd_edge` sorted by `(v_idx, u_idx, edge_idx)`.
- **Little-Endian (`<`):** Pack header with `struct.pack("<8sIIIIII", b"PRCSR001", 1, N, E, num_corridors, num_repairs, num_wards)` and store all `array('I')` / `array('d')` blocks in little-endian (`if sys.byteorder != "little": arr.byteswap()`). Keep `lit_flags` and `step_free_flags` strictly as `0/1` `bytearray` bytes (proxy flags stay in SQLite/GeoJSON only).

| Section | Binary Format | Type | Purpose in `csr_solver.py` |
| :--- | :--- | :--- | :--- |
| **Header (32B)** | `8sIIIIII` | `b"PRCSR001"`, `version=1`, `N`, `E`, `num_corridors`, `num_repairs`, `num_wards` | Magic check + array lengths (`<IIIIII` little-endian) |
| **Forward Graph** | `array('I')` len `N+1` | `offsets` | Standard CSR row pointer `u -> [offsets[u], offsets[u+1])` |
| | `array('I')` len `E` | `targets` | Destination `node_idx` `v` |
| | `array('d')` len `E` | `base_times` | Free-flow travel time (minutes) |
| | `array('d')` len `E` | `capacities` | 15-min peak capacity |
| | `array('d')` len `E` | `cut_threshold_pct` | Smooth severity % cut point (`10.3`, `27.6`, `44.8`, or `999.0`) |
| | `bytearray` len `E` | `disruption_tiers` | `0..3` |
| | `bytearray` len `E` | `static_cautions` | `0..2` |
| | `bytearray` len `E` | `lit_flags` | `1` or `0` |
| | `bytearray` len `E` | `step_free_flags` | `1` or `0` |
| | `bytearray` len `E` | `is_road_flags` | `1` (`alpha=0.90` for road/bridge), `0` (`alpha=0.45` for transit) |
| | `bytearray` len `E` | `feed_group` | `0=road/bridge`, `1=full_gtfs`, `2=osm_bus_fallback` |
| | `bytearray` len `E` | `dynamic_gate_mask` | `1` if `S8_5OF5_GATE` else `0` (instant 5-confirm block check) |
| | `array('I')` len `E` | `corridor_idx` | Integer mapping to SQLite `corridors.corridor_idx` |
| | `array('I')` len `E` | `repair_idx` | Integer mapping to SQLite `repair_candidates.repair_idx` (`0` = none) |
| **Reverse CSR** | `array('I')` len `N+1` | `rev_offsets` | **Enables 3 reverse-POI Dijkstras (`Hospital/School/Market`) in <0.7s!** |
| | `array('I')` len `E` | `rev_sources` | Upstream node `u` |
| | `array('I')` len `E` | `rev_to_fwd_edge` | Exact index into forward `edge_idx` arrays (reads dynamic flows/blocks!) |

---

## 5. ACTUAL FILLED DATA — Day-1 Synthetic Pilot (`synthetic_pilot`)

**Use this exact filled data on Day 1** so Maahi, Tanishka, Atharva, and Venkatesh all test on identical IDs while Pune & Kolhapur OSM extracts finish baking. Coordinates below center nicely around `(74.2400, 16.7000)` (riverfront grid layout: North Bank roads north of `16.705`, River bridges across `16.700–16.705`, South Bank south of `16.700`):

### A. Filled `wards` Table (All 6 Wards from `pilot_sim.py`)
| `ward_id` | `ward_name` | `centroid_idx` | `population` | `peak_demand` | `(lon, lat)` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `W1` | `North-West Ward` | `0` | `18000` | `460.0` | `(74.222, 16.712)` |
| `W2` | `North-East Ward` | `1` | `22000` | `520.0` | `(74.258, 16.712)` |
| `W3` | `Riverfront Low-Ward` | `2` | `15000` | `400.0` | `(74.222, 16.704)` |
| `W4` | `Central Market Ward` | `3` | `20000` | `380.0` | `(74.240, 16.693)` |
| `W5` | `South-West Hill Ward` | `4` | `16000` | `360.0` | `(74.222, 16.692)` |
| `W6` | `South-East Outer Ward` | `5` | `19000` | `440.0` | `(74.258, 16.690)` |

### B. Filled `pois` Table (All 6 Essential POIs from `pilot_sim.py`)
| `poi_id` | `poi_name` | `poi_type` | `(lon, lat)` |
| :--- | :--- | :--- | :--- |
| `H1_Central_ER` | `Central Trauma & 108 ER` | `hospital` | `(74.242, 16.695)` |
| `H2_East_Clinic` | `East Riverfront Clinic` | `hospital` | `(74.256, 16.707)` |
| `S1_Central_High` | `Central High School` | `school` | `(74.226, 16.696)` |
| `S2_North_Academy` | `North Bank Academy` | `school` | `(74.230, 16.713)` |
| `M1_East_Wholesale` | `East Wholesale Grain Market` | `market` | `(74.254, 16.695)` |
| `M2_SouthEast_Mkt` | `South-East Community Market` | `market` | `(74.260, 16.687)` |

### C. Filled `nodes` Table (All 31 Nodes with Exact `node_idx` `0..30` & Coordinates)
| `node_idx` | `node_id` | `node_type` | `(lon, lat)` | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `0..5` | `W1..W6` | `ward` | *(See Section 5A)* | 6 Ward centroids |
| `6..11` | `H1_Central_ER .. M2_SouthEast_Mkt` | `poi` | *(See Section 5B)* | 6 Essential POIs |
| `12` | `N_Hub_W` | `hub` | `(74.2320, 16.7080)` | North-West bridge approach hub |
| `13` | `N_Hub_E` | `hub` | `(74.2480, 16.7080)` | North-East bridge approach hub |
| `14` | `S_Hub_W` | `hub` | `(74.2240, 16.6980)` | South-West hub |
| `15` | `S_Hub_C` | `hub` | `(74.2400, 16.6980)` | Central Transit + ER Hub |
| `16` | `S_Hub_E` | `hub` | `(74.2500, 16.6980)` | South-East hub |
| `17..20` | `GTFS_A@W1`, `GTFS_A@NW`, `GTFS_A@W3`, `GTFS_A@SC` | `gtfs_stop` | Parent `(lon+0.0005, lat+0.0004)` | Distinct Route A stop nodes (`0.0005 deg` visual offset) |
| `21..24` | `GTFS_B@W2`, `GTFS_B@SE`, `GTFS_B@SC`, `GTFS_B@W5` | `gtfs_stop` | Parent `(lon+0.0005, lat-0.0004)` | Distinct Route B stop nodes |
| `25..30` | `BUS@W1`, `BUS@W2`, `BUS@W3`, `BUS@SE`, `BUS@SC`, `BUS@W5` | `bus_stop` | Parent `(lon-0.0005, lat-0.0004)` | Tier-2 `osm_bus_fallback` stops |

### D. Filled Key `corridors` Rows (Exact Values from `pilot_sim.py` — 29 Primary `road/bridge/gtfs_ride` + 20 Board/Alight/Xfer/Bus = 49 Total)
| `corridor_id` | `u -> v` | `ui_mode` | `base_time` | `capacity` | `lit` | `step_free` | `disrupt` | `static_caution` | `repair_candidate` | `gate_tag` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `N1_W1_Hub` | `W1 <-> N_Hub_W` | `road` | `3.4` | `520` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `N2_W1_W3_Dark` | `W1 <-> W3` | `road` | `3.0` | `320` | `0` | `1` | `2` | `0` | `NULL` | `NULL` |
| `N3_W1_W3_Lit` | `W1 <-> W3` | `road` | `3.9` | `520` | `1` | `1` | `2` | `0` | `NULL` | `NULL` |
| `N4_North_School` | `N_Hub_W <-> S2_North_Academy` | `road` | `3.0` | `680` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `N5_Trunk_Lit` | `N_Hub_W <-> N_Hub_E` | `road` | `4.8` | `520` | `1` | `1` | `1` | `0` | `L_North_Trunk_Arterial` | `NULL` |
| `N6_Stepped_Overpass` | `N_Hub_W <-> N_Hub_E` | `road` | `4.2` | `340` | `1` | `0` | `0` | `0` | `NULL` | `NULL` |
| `N7_W2_Hub` | `W2 <-> N_Hub_E` | `road` | `3.3` | `620` | `1` | `1` | `0` | `1` | `NULL` | `NULL` |
| `N8_East_Clinic` | `N_Hub_E <-> H2_East_Clinic` | `road` | `3.4` | `580` | `1` | `1` | `3` | `0` | `L_East_Hospital_Link` | `NULL` |
| `B1_Central_Bridge` | `N_Hub_W <-> S_Hub_C` | `bridge` | `3.8` | `480` | `1` | `1` | `2` | `0` | `B1_Central_Bridge` | `NULL` |
| `B2_East_Viaduct` | `N_Hub_E <-> S_Hub_E` | `bridge` | `4.8` | `460` | `1` | `1` | `0` | `2` | `NULL` | `NULL` |
| `B3_Old_Low_Bridge` | `W3 <-> S_Hub_W` | `bridge` | `4.0` | `360` | `0` | `0` | `1` | `0` | `B3_Old_Low_Bridge` | `NULL` |
| `S1_W5_SW` | `S_Hub_W <-> W5` | `road` | `3.9` | `520` | `1` | `1` | `3` | `0` | `NULL` | `NULL` |
| `S2_SW_School` | `S_Hub_W <-> S1_Central_High` | `road` | `3.2` | `620` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `S3_SW_Center` | `S_Hub_W <-> S_Hub_C` | `road` | `4.2` | `560` | `1` | `1` | `3` | `0` | `L_SouthWest_Feeder` | `NULL` |
| `S4_Center_W4` | `S_Hub_C <-> W4` | `road` | `2.6` | `820` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `S5_Center_H1` | `S_Hub_C <-> H1_Central_ER` | `road` | `2.9` | `860` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `S6_W5_Center` | `W5 <-> S_Hub_C` | `road` | `4.4` | `460` | `1` | `1` | `3` | `0` | `NULL` | `NULL` |
| **`S8_South_Underpass`** | `S_Hub_C <-> S_Hub_E` | `road` | `3.8` | `520` | `1` | `1` | `0` | `0` | `L_South_Underpass_5of5` | **`S8_5OF5_GATE`** |
| **`S9_Dark_Bypass`** | `S_Hub_C <-> S_Hub_E` | `road` | `4.4` | `240` | **`0`** | `1` | `0` | `0` | `NULL` | `NULL` |
| **`S10_SE_Culvert`** | `S_Hub_E <-> W6` | `road` | `3.5` | `580` | `1` | `1` | `3` | `0` | **`B4_SouthEast_Culvert`** | `NULL` |
| `S11_East_Market` | `S_Hub_E <-> M1_East_Wholesale` | `road` | `2.6` | `740` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `S12_W6_Market` | `W6 <-> M2_SouthEast_Mkt` | `road` | `3.8` | `420` | `0` | `1` | `2` | `0` | `NULL` | `NULL` |
| `S13_W5_SW_Step` | `W5 <-> S_Hub_W` | `road` | `3.1` | `320` | `0` | **`0`** | `1` | `0` | `NULL` | `NULL` |
| `GTFS_A1..A3` | Route A (`W1..NW..W3..SC`) | `bus` (`gtfs_ride`) | `2.5, 2.7, 3.9` | `880–900` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `GTFS_B1..B3` | Route B (`W2..SE..SC..W5`) | `bus` (`gtfs_ride`) | `6.8, 3.5, 4.0` | `840–860` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `GTFS_XFER_SC` | `GTFS_A@SC <-> GTFS_B@SC` | `bus` (`gtfs_xfer`) | `3.0` | `720` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `GTFS_A_STOP_*` (4 stops) | `W1/N_Hub_W/W3/S_Hub_C -> GTFS_A@*` | `bus` (`gtfs_board` / `gtfs_alight`) | `4.0 / 1.0` | `860` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `GTFS_B_STOP_*` (4 stops) | `W2/S_Hub_E/S_Hub_C/W5 -> GTFS_B@*` | `bus` (`gtfs_board` / `gtfs_alight`) | `4.4 / 1.0` | `840` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `BUS_L1..L5` | Tier-2 `osm_bus_fallback` | `bus` (`bus_ride`) | `4.5, 5.8, 9.6, 5.2, 6.0` | `600` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |
| `BUS_STOP_*` (6 stops) | `W1/W2/W3/S_Hub_E/S_Hub_C/W5 -> BUS@*` | `bus` (`bus_board` / `bus_alight`) | `8.5 / 1.2` | `580` | `1` | `1` | `0` | `0` | `NULL` | `NULL` |

*(Map `cut_rank_pct` cleanly from `disruption_tier`: `0 -> 999.0`, `1 -> 10.3`, `2 -> 27.6`, `3 -> 44.8`, or interpolate within tiers so dragging the slider smoothly removes corridors one-by-one.)*

### E. Filled `repair_candidates` & `preset_sweeps` Anchor Values
**All 7 `repair_candidates` in `pilot_sim.py`:**
| `repair_idx` | `repair_id` | `primary_corridor` | `est_cost_tier` | Notes (`44.8%` Severe Cut Rank) |
| :--- | :--- | :--- | :--- | :--- |
| `1` | `B4_SouthEast_Culvert` | `S10_SE_Culvert` | `MEDIUM` | **#1 ROI (`+16.7pp` -> `100.0%` access, `0` iso)** |
| `2` | `L_North_Trunk_Arterial` | `N5_Trunk_Lit` | `MEDIUM` | **#2 ROI (`-1.50 min` effective time)** |
| `3` | `L_East_Hospital_Link` | `N8_East_Clinic` | `LOW` | **#3 ROI (`-1.37 min` effective time)** |
| `4` | `B1_Central_Bridge` | `B1_Central_Bridge` | `HIGH` | Evaluated / shortlisted (`-1.15m`) |
| `5` | `B3_Old_Low_Bridge` | `B3_Old_Low_Bridge` | `HIGH` | **Pruned out** (`step_free=0`, non-accessible!) |
| `6` | `L_SouthWest_Feeder` | `S3_SW_Center` | `LOW` | Evaluated by prescreen |
| `7` | `L_South_Underpass_5of5` | `S8_South_Underpass` | `LOW` | 5-Confirm dynamic gate repair target |

**Verified `preset_sweeps` Anchor Values (`44.8% Severe Cut`):**
- `naive_gps:road_only:44.8:0:0:none` -> `essential_access_pct = 50.0`, `isolated_wards = 3`, `effective_travel_min = 41.46`, `effective_er_min = 45.42`, `safe_lit_share_pct = 77.5`, `step_free_share_pct = 56.5`, `max_edge_load_ratio = 1.63`
- `combined:full_gtfs:44.8:1:1:none` -> `essential_access_pct = 83.3`, `isolated_wards = 1` (`W6`), `effective_travel_min = 26.27`, `effective_er_min = 24.54`, `safe_lit_share_pct = 100.0`, `step_free_share_pct = 100.0`, `max_edge_load_ratio = 0.99`
- `combined:full_gtfs:44.8:1:1:B4_SouthEast_Culvert` -> `essential_access_pct = 100.0` (`+16.7pp`), `isolated_wards = 0`

### F. Filled `cities_manifest.json` & `base_map.geojson` Contract
`app/data/cities_manifest.json` *(loaded at FastAPI boot & sent to `/settings` + Top Bar)*:
```json
{
  "default_city": "synthetic_pilot",
  "cities": [
    {
      "city_id": "synthetic_pilot",
      "display_name": "Synthetic 6-Ward Pilot",
      "center": [74.2400, 16.7010],
      "zoom": 13.4,
      "has_full_gtfs": true,
      "has_pmtiles": false,
      "corridor_count": 49,
      "sqlite_path": "synthetic_pilot/city_graph.sqlite",
      "csr_path": "synthetic_pilot/city_csr.bin",
      "geojson_path": "synthetic_pilot/base_map.geojson"
    },
    {
      "city_id": "pune",
      "display_name": "Pune Baked Graph",
      "center": [73.8567, 18.5204],
      "zoom": 12.2,
      "has_full_gtfs": true,
      "has_pmtiles": true,
      "sqlite_path": "pune/city_graph.sqlite",
      "csr_path": "pune/city_csr.bin",
      "geojson_path": "pune/base_map.geojson",
      "pmtiles_path": "pune/basemap.pmtiles"
    },
    {
      "city_id": "kolhapur",
      "display_name": "Kolhapur Baked Graph",
      "center": [74.2433, 16.7050],
      "zoom": 12.6,
      "has_full_gtfs": false,
      "has_pmtiles": true,
      "sqlite_path": "kolhapur/city_graph.sqlite",
      "csr_path": "kolhapur/city_csr.bin",
      "geojson_path": "kolhapur/base_map.geojson",
      "pmtiles_path": "kolhapur/basemap.pmtiles"
    }
  ]
}
```

`base_map.geojson` Feature Property Contract *(single offline GeoJSON FeatureCollection combining `corridor`, `ward`, and `poi` features for MapLibre styling & clicks)*:
```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": { "type": "LineString", "coordinates": [[74.232, 16.708], [74.240, 16.698]] },
      "properties": {
        "feature_kind": "corridor",
        "corridor_id": "B1_Central_Bridge",
        "display_name": "B1 Central Bridge",
        "ui_mode": "bridge",
        "lit": true,
        "lit_source": "osm_tag",
        "step_free": true,
        "step_source": "osm_tag",
        "disruption_tier": 2,
        "cut_rank_pct": 27.6,
        "static_caution_tier": 0,
        "repair_id": "B1_Central_Bridge",
        "dynamic_gate_tag": null,
        "default_fault_type": "broken_bridge"
      }
    },
    {
      "type": "Feature",
      "geometry": { "type": "Polygon", "coordinates": [[[74.218,16.708],[74.226,16.708],[74.226,16.716],[74.218,16.716],[74.218,16.708]]] },
      "properties": { "feature_kind": "ward", "ward_id": "W1", "ward_name": "North-West Ward", "population": 18000, "peak_demand": 460.0 }
    },
    {
      "type": "Feature",
      "geometry": { "type": "Point", "coordinates": [74.242, 16.695] },
      "properties": { "feature_kind": "poi", "poi_id": "H1_Central_ER", "poi_name": "Central Trauma & 108 ER", "poi_type": "hospital", "er_capacity": 120 }
    }
  ]
}
```

---

## 6. Real City Bake Rules (Pune & Kolhapur OSM/GTFS Hygiene)

Indian OSM exports have missing `lit` and `steps` tags. **Never crash or mark every road dark.** Apply these deterministic rules in `osm_extractor.py` & `corridor_grouper.py`:

1. **Speed & `base_time_min` Fallback:**
   - Use OSM `maxspeed` (km/h) if numeric; else default speeds: `trunk=45`, `primary=35`, `secondary=28`, `tertiary=22`, `residential=15`, `footway/path=4.5` km/h.
   - `base_time_min = (length_m / 1000.0) / speed_kmh * 60.0` (clamp `>= 0.25 min`).
2. **Capacity (`15-min peak window`) Heuristic:**
   - `motorway/trunk=900`, `primary=700`, `secondary=520`, `tertiary=380`, `residential=260`, `footway/bridge_narrow=220`. Multiply by `lanes / 2.0` if `lanes` tag exists.
3. **Women's Night `lit` Fallback (`lit IN (0, 1)` + `lit_source`):**
   - `lit=no` -> **`0` (Dark)**, `lit_source='osm_tag'`
   - `lit=yes` -> **`1` (Lit)**, `lit_source='osm_tag'`
   - Missing `lit` tag -> `1` if `highway IN {'trunk', 'primary', 'secondary', 'tertiary'}`; `0` if `highway IN {'footway', 'path', 'track', 'service', 'unclassified'}` — set **`lit_source='highway_proxy'`** so UI displays `Unverified (proxy)` per Slide 6.
4. **Accessibility `step_free` Fallback (`step_free IN (0, 1)` + `step_source`):**
   - Explicit `highway=steps`, `wheelchair=no`, or `incline >= 10%` -> **`0`**, `step_source='osm_tag'` (`wheelchair=yes` -> `1`, `osm_tag`).
   - Otherwise fallback **`1`** with **`step_source='highway_proxy'`**.
5. **Corridor Grouping & Guarded Degree-2 Contraction (`corridor_grouper.py`):**
   - Group consecutive OSM edges sharing `(name, highway, bridge_flag)` between junctions into **one `corridor_id`**.
   - **Degree-2 Contraction Guard:** Contract pure degree-2 intermediate geometry nodes (`~50k` raw edges -> `~11k–15k` contracted solver edges, `<20 ms` Dijkstra) **ONLY across consecutive segments with identical `(lit, step_free, highway, capacity)`** and **NEVER** contract a ward centroid, POI, GTFS/bus stop, or bridge endpoint (preserves quadratic BPR math identically!). Keep full simplified polyline coordinates (`~5m` Douglas-Peucker, 5-decimal) + `start_node_idx` in SQLite/`base_map.geojson` for `<2 ms` MapLibre `feature-state` rendering & `O(1)` `Point A->B` polyline reversal.
   - Any edge with `bridge=yes` (or crossing river geometry) gets `ui_mode='bridge'` and a candidate `repair_id` (`B_<idx>_<slug>`).
6. **Hydrology-Driven Failure Simulation Tiers (`disruption_tier` 1 / 2 / 3) & Generic 5-Confirm Gate:**
   - Query OSM `waterway=river|stream|canal` + `bridge=yes` + `tunnel`/underpasses (Pune Mula-Mutha/Pavana `[73.800,18.475,73.925,18.575]`, Kolhapur Panchganga/Rankala `[74.195,16.670,74.285,16.735]`):
     - `Tier 1 (~10.3%)`: Low-clearance causeways/bridges `<=40m` from river + unlit stepped footbridges.
     - `Tier 2 (~27.6%)`: Primary river bridges + flood-prone underpasses (`waterlogging`).
     - `Tier 3 (~44.8%)`: Riverfront ward culverts/feeders.
   - **Anti-Stub Guard:** Never cut artificial POI or ward-centroid snap connectors in Tiers 1–3 so ward isolation reflects real city topology (`isolate_reason`: `'physical_cut' | 'accessibility_barrier' | 'dark_only'`).
   - Tag 1 major flood underpass per city with `dynamic_gate_tag='DYNAMIC_5OF5_GATE'` (Pune: Swargate/Bhide; Kolhapur: Panchganga; Pilot: `S8_South_Underpass` / `S8_5OF5_GATE`).
7. **Peak-Window GTFS -> Directed Edge Conversion (`gtfs_loader.py`):**
   - Filter real GTFS `stop_times.txt` to **peak windows (`08:00–11:00` and `18:00–21:00`)** so sparse night schedules don't skew evacuation headways.
   - Snap each GTFS `stop` to nearest road node (`<= 120m`).
   - Create distinct route stop node `GTFS_<route>@<stop_id>`:
     - `gtfs_board`: `road_node -> stop_node`, `base_time = headway_min / 2.0` (default `4.0 min`), `capacity = 860`
     - `gtfs_ride`: `stop_a -> stop_b`, `base_time = stop_times diff`
     - `gtfs_alight`: `stop_node -> road_node`, `base_time = 1.0 min`
     - `gtfs_xfer`: connect different routes within `<= 80m`, `base_time = 3.0 min`.
8. **Quality Gate (`validate_bake.py` — Bake FAILS Unless All Pass):**
   - `largest_scc_ratio > 0.90`
   - `0` unmatched POIs (`hospital`, `school`, `market` all snapped to main SCC)
   - `0` disconnected wards at `0%` healthy state
   - `sqlite + csr.bin < 50 MB` per city so total Render RAM stays `<< 512 MB`
   - **`preset_sweeps` Scope:** Pre-bake full **4-iter Reverse-POI MSA** for `'none'` + Top-3 repair candidates across `{0.0, 10.3, 27.6, 44.8}` × policies × `{full_gtfs, osm_bus_fallback, road_only}` × `{use_crowding=0/1}` (live custom fault injections run `3` Reverse-POI Dijkstras + `2-iter` warm-started delta-MSA ROI in `<700 ms`).
   - **Offline `basemap.pmtiles` Size:** Bake Pune & Kolhapur with `--maxzoom=14` (`<20 MB` each for GitHub).
   - Final SQLite export MUST execute `PRAGMA journal_mode = DELETE; VACUUM;` so containers can mount read-only without `.sqlite-wal` sidecars.
9. **24H Finale Dataset Swap (`schema_adapter.py`):**
   - Accepts `--osm <file.osm.pbf>`, `--gtfs <gtfs.zip>` *(optional)*, `--pois <pois.csv>` *(optional)*, `--wards <wards.geojson>` *(optional)*, `--city custom_venue` to emit a drop-in folder under `app/data/custom_venue/` in `<10 mins`.

---

## 7. Full 3-Way Sync Matrix (Database <-> Backend <-> Frontend)

Every single UI screen in [FRONTEND_UI_SKELETON_HANDOFF.md](file:///e:/atharva/INCURSION_2027/FRONTEND_UI_SKELETON_HANDOFF.md) maps directly to these tables/files:

| Frontend Screen / Control | Backend Endpoint (Atharva) | DB / File Source (Venkatesh) | Exact Sync Field / Value |
| :--- | :--- | :--- | :--- |
| **Top Bar + Page 7 `/settings` City Radio** | `GET /health` | `cities_manifest.json` + `city_meta` | `city_id`: `'synthetic_pilot'`, `'pune'`, `'kolhapur'`, `'custom_venue'` |
| **Page 6 `/benchmarks` Live RAM & Graph Counts** | `GET /health` | `city_meta` + runtime RSS | `node_count`, `directed_edge_count`, `dead_corridors: 0`, `rss_mb` |
| **Page 2 `/console` Map Skeleton, Wards & POIs** | `GET /api/base-map?city_id=...` | `base_map.geojson` + `wards` + `pois` + `corridors` | Feature properties: `corridor_id`, `ui_mode`, `lit`, `step_free`, `repair_id` |
| **`/console` Search Bar + Origin/Dest Dropdowns** | `GET /api/base-map` | `wards`, `pois`, `corridors` | `ward_id` (`W1..W6`), `poi_id` (`H1_Central_ER`), `corridor_id` |
| **Policy Switch + Transit Feed + Severity Slider** | `POST /api/simulate` | Hit `preset_sweeps` (`<15ms`) OR run `city_csr.bin` (`<150ms`) | `mode`: `'combined'\|'safe_lit'\|'step_free'\|'fastest_msa'`<br>`gtfs_mode`: `'full_gtfs'\|'osm_bus_fallback'\|'road_only'` |
| **Click-on-Road Popover + `Route Steps Drawer`** | `POST /api/simulate` | `corridors` + `directed_edges` (`edge_idx` trace) | Joins solver `edge_idx` list back to `corridors.display_name`, `lit`, `step_free` |
| **Page 3 `/reports` + `InjectFaultModal`** | `POST /api/report-fault` & `POST /api/reset-faults` | `corridors.corridor_id` + `corridors.dynamic_gate_tag` | `category`: `'broken_bridge'\|'waterlogging'\|'dark_street'\|'blocked_stairs'\|'lane_cut'`<br>Updates in-memory `corridor_idx` lock (`1=UNVERIFIED`, `2-4=CAUTION`, `>=5=EDGE_BLOCK`) |
| **Page 4 `/safety` Dark Segments List & `#A9F2`** | `GET /api/base-map` & `POST /api/simulate` | `corridors WHERE lit = 0` (e.g. `S9_Dark_Bypass`, `N2_W1_W3_Dark`) | Highlights unlit segments; `commuter_identity: null`, `persistent_id: null` |
| **Page 5 `/planner` Top-3 ROI + 108 ER Triage** | `POST /api/simulate` | `repair_candidates` + `pois WHERE poi_type='hospital'` | Maps `repair_id` (`B4_SouthEast_Culvert`) -> `Preview Repair` live overlay |
| **24H Finale Offline / Zero-WiFi Fallback** | `OfflineFallbackBanner` | `app/data/<city_id>/basemap.pmtiles` + `base_map.geojson` + `preset_sweeps` | Frontend loads local vector GeoJSON + cached sweep JSON automatically if offline |

---

## 8. Venkatesh's Build Checklist (Dec 16 – Dec 21)

1. **Dec 16:** Install `osmnx`, `geopandas`, `shapely` in a local dev venv ONLY -> create `app/baker/requirements_baker.txt` + `config_cities.json`.
2. **Dec 17:** Build `bake_synthetic.py` exporting `app/data/synthetic_pilot/` (`city_graph.sqlite`, `city_csr.bin`, `base_map.geojson`) matching Section 5 exactly -> run Atharva's parity check (`44.8% -> 83.3%`, `0 dead corridors`).
3. **Dec 18–19:** Build `osm_extractor.py` + `corridor_grouper.py` + `gtfs_loader.py` + `ward_generator.py` + `validate_bake.py` -> generate `app/data/pune/` (Full GTFS) and `app/data/kolhapur/` (`OSM route=bus` fallback).
4. **Dec 20:** Run `precompute_sweeps.py` to fill `preset_sweeps` (`0% / 10.3% / 27.6% / 44.8%`) for all 3 cities + bundle `basemap.pmtiles` / offline `base_map.geojson`.
5. **Dec 21:** Verify CLI swap (`python app/baker/bake_graph.py --city custom_venue --bbox ...`) finishes end-to-end in `<10 mins` ahead of the **Jan 30–31 DYPIT Pimpri 24H Finale**!
