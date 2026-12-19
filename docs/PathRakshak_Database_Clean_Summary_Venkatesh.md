# Path Rakshak (Incursion 2027 · SC-1) — Clean Database Reference

> **Prepared by:** `venkatesh` (Database & Offline Map Baker owner)
> **For:** `atharva` (`app/backend/`), `tanishka` & `Maahi` (`app/frontend/`)
> **Bundle File on Swarm Hub:** `pathrakshak_v5_beta_bundle.zip` (`3,097,239` bytes)
> **Binary Format Status:** `PRCSR001` **frozen for Round 2** (no breaking changes).
> **Active Cities:** `synthetic_pilot` and `bengaluru` (Option B central bbox). Pune is held until Bengaluru passes full E2E.

---

## 1. Plain-English Overview: What Is Inside the Database?

We do **not** run a heavy cloud database at demo time. Everything is pre-baked offline into **4 clean, deterministic files per city** inside `app/data/<city_id>/`:

| File | What It Is (Plain English) | Who Uses It |
|---|---|---|
| `city_graph.sqlite` | Structured lookup database (8 tables): names, wards, hospitals/schools/markets, streets, repair candidates, and precomputed summary benchmarks. Zero PII. | Backend (metadata, lookups, presets) |
| `city_csr.bin` | Ultra-fast packed binary graph (`PRCSR001`, little-endian) sorted 1-to-1 with SQLite for millisecond Dijkstra/MSA routing. | Backend (`csr_solver.py`) |
| `base_map.geojson` | Simplified map lines/polygons/pins with top-level string `id` on every feature so MapLibre GL v5 can highlight roads via `promoteId` + `setFeatureState`. | Frontend (MapLibre map) |
| `base_map.geojson.gz` | Same GeoJSON compressed with gzip level 9 (byte-exact parity). Cuts Bengaluru download from `5.64 MB` down to **`313 KB`**. | Backend (`GZipMiddleware` / static serving) |

Plus one shared registry file: `app/data/cities_manifest.json` (lists every active city and its exact file paths — zero broken entries, `has_pmtiles: false`).

---

## 2. Exact `cities_manifest.json` (Live)

```json
{
  "default_city": "synthetic_pilot",
  "cities": [
    {
      "city_id": "synthetic_pilot",
      "display_name": "Synthetic 6-Ward Pilot",
      "center": [
        74.24,
        16.701
      ],
      "zoom": 13.4,
      "has_full_gtfs": true,
      "has_pmtiles": false,
      "corridor_count": 49,
      "sqlite_path": "synthetic_pilot/city_graph.sqlite",
      "csr_path": "synthetic_pilot/city_csr.bin",
      "geojson_path": "synthetic_pilot/base_map.geojson"
    },
    {
      "city_id": "bengaluru",
      "display_name": "Bengaluru Baked Graph",
      "center": [
        77.58,
        12.96
      ],
      "zoom": 12.6,
      "has_full_gtfs": true,
      "has_pmtiles": false,
      "corridor_count": 14376,
      "sqlite_path": "bengaluru/city_graph.sqlite",
      "csr_path": "bengaluru/city_csr.bin",
      "geojson_path": "bengaluru/base_map.geojson"
    }
  ]
}
```

---

## 3. Shared Schema (SQLite Tables + `PRCSR001` Binary + Canonical Slugs)

### 3.1 The 8 SQLite Tables

| Table | Purpose | Key Columns |
|---|---|---|
| `city_meta` | 1 summary row per city | `city_id`, `display_name`, `bbox_json`, `center_lon`, `center_lat`, `default_zoom`, `baked_at_iso`, `node_count`, `directed_edge_count`, `corridor_count`, `largest_scc_ratio`, `dead_corridors`, `has_full_gtfs`, `raw_edge_count`, `lit_osm_pct`, `step_osm_pct` |
| `nodes` | Graph intersections & transit stops (`0..N-1`) | `node_idx` (PK), `node_id` (UNIQUE), `node_type` (`junction` / `gtfs_stop` / `bus_stop`), `lon`, `lat` |
| `wards` | Origin demand zones | `ward_id` (PK), `ward_name`, `centroid_idx` (FK→`nodes`), `population`, `peak_demand`, `polygon_geojson` |
| `pois` | Essential destinations | `poi_id` (PK), `poi_name`, `poi_type` (`hospital` / `school` / `market`), `node_idx` (FK→`nodes`), `er_capacity`, `lon`, `lat` |
| `corridors` | User-visible streets & transit links (`0..nC-1`) | `corridor_idx` (PK), `corridor_id` (UNIQUE), `display_name`, `ui_mode` (`road` / `bridge` / `bus`), `lit`, `lit_source`, `step_free`, `step_source`, `disruption_tier`, `cut_rank_pct`, `static_caution_tier`, `repair_candidate`, `dynamic_gate_tag`, `default_fault_type`, `start_node_idx`, `geometry_geojson` |
| `repair_candidates` | Ranked flood repair & gate fixes (`1..nR`) | `repair_idx` (PK), `repair_id` (UNIQUE), `display_name`, `primary_corridor`, `est_cost_tier` (`LOW`/`MEDIUM`/`HIGH`), `lon`, `lat` |
| `directed_edges` | One-way routing edges (`0..E-1`), sorted strictly by `(u_idx, v_idx, eid)` | `edge_idx` (PK), `eid` (UNIQUE), `corridor_id`, `u_idx`, `v_idx`, `solver_mode`, `base_time_min`, `capacity`, `lit`, `step_free`, `disruption_tier`, `cut_threshold_pct`, `static_caution`, `repair_id`, `dynamic_gate` |
| `preset_sweeps` | Precomputed KPI benchmarks (`kpi_only: true` stubs) | `sweep_key` (PK), `mode`, `gtfs_mode`, `severity_pct`, `use_crowding`, `use_caution`, `repair_id`, `essential_access_pct`, `isolated_wards`, `effective_travel_min`, `effective_er_min`, `safe_lit_share_pct`, `step_free_share_pct`, `max_edge_load_ratio`, `payload_json` |

### 3.2 `city_csr.bin` Binary Layout (`PRCSR001` — Frozen for Round 2)

- **Endianness:** strictly little-endian (`<8sIIIIII` 32-byte header: `magic='PRCSR001'`, `version=1`, `N`, `E`, `nC`, `nR`, `nW`).
- **Forward arrays (length `E`, except `offsets` length `N+1`):** `offsets` (`u32`), `targets` (`u32`), `base_times` (`f64`), `capacities` (`f64`), `cut_thresholds` (`f64`), `disruption_tiers` (`u8`), `static_cautions` (`u8`), `lit_flags` (`u8`), `step_free_flags` (`u8`), `is_road_flags` (`u8`), `feed_group` (`u8`: `0=road/bridge`, `1=gtfs`, `2=osm_bus`), `dynamic_gate_mask` (`u8`), `corridor_idx` (`u32`), `repair_idx` (`u32`, `0=none`).
- **Reverse arrays (for Reverse-POI Dijkstra):** `rev_offsets` (`u32[N+1]`), `rev_sources` (`u32[E]`), `rev_to_fwd_edge` (`u32[E]`).
- **Alignment:** verified 1-to-1 with `directed_edges` across **all 14 fields** (`0` mismatches).
- **Optional post-Round-2 format:** `app/baker/csr_compact.py` includes a standalone lossless `PRCSR002` encoder/decoder (`18.99 B/edge`, **`-64.82%`** size reduction, `max err = 9.16e-07`), kept **inactive** so `PRCSR001` stays 100% compatible.

### 3.3 Canonical Slugs & Solver Semantics

- **Routing policies (`mode`):** `combined` | `safe_lit` | `step_free` | `fastest_msa` | `naive_gps`
- **Transit modes (`gtfs_mode`):** `full_gtfs` | `osm_bus_fallback` | `road_only`
- **Severity tiers (`severity_pct`):** `0.0` (CLEAR) | `10.3` (CAUTION) | `27.6` (EDGE_BLOCK) | `44.8` (EDGE_BLOCK)
- **Data provenance tags currently written in live v5 DB (`lit_source` / `step_source`):**
  - `official_gis` — matched against K-GIS official Bengaluru streetlight dataset
  - `osm_tag` — explicitly tagged in OpenStreetMap
  - `assumed_transit` — transit vehicles/links where streetlights/accessibility are assumed (NOTE: Atharva/Maahi mentioned `transit_proxy` — pick ONE canonical name in `models.py`/`api.ts` and tell Venkatesh before re-baking if you want it changed from `assumed_transit`.)
  - `highway_proxy` — inferred default when neither GIS nor OSM tag exists
- **Dark-street penalty (current v5 baker):** split-invariant proportional `4.0 * base_time_min` extra cost (total `5.0 * base_time_min`) on unlit edges under `safe_lit` and `combined` — ensures splitting one dark street into 5 OSM segments does not inflate its penalty 5x.
- **Crowding semantics (`use_crowding`):** `use_crowding=0` evaluates **true free-flow** (no BPR congestion); `use_crowding=1` runs **symmetric 4-iteration MSA** with quadratic BPR (`ratio` capped at `2.5`). Result: **0 crowding inversions** across both cities.
- **Omitted default keys in `base_map.geojson`:** `cut_rank_pct` (omitted when `999.0`), `static_caution_tier` (omitted when `0`), `repair_id` (omitted when `null`), `dynamic_gate_tag` (omitted when `null`), `default_fault_type` (omitted when `'lane_cut'`). Frontend `CorridorProperties` should treat these 5 keys as optional.

---

## 4. Bengaluru (Option B Central Real-City Graph)

### File Sizes & Counts

| Item | Exact Value |
|---|---|
| `city_id` / `display_name` | `bengaluru` — Bengaluru Baked Graph |
| Bounding Box (`bbox_json`) | `[77.515, 12.905, 77.645, 13.015]` |
| Default Map Center / Zoom | `[77.58, 12.96]`, zoom `12.6` |
| Baked Timestamp (UTC) | `2026-12-19T17:55:55Z` |
| `city_graph.sqlite` | `8,118,272` bytes (`7928.0 KB`), freelist=`0` |
| `city_csr.bin` (`PRCSR001`) | `1,520,739` bytes (`1485.10 KB`, `53.99 B/edge`) |
| `base_map.geojson` | `5,917,753` bytes (`5779.06 KB`), `14,451` features |
| `base_map.geojson.gz` (lvl 9) | `320,768` bytes (`313.25 KB`, `18.45x` compression) |
| SQLite + CSR Total | `9.1925 MB` (target `< 50 MB`) |
| Graph Totals | `10,510` nodes · `28,169` directed edges · `14,376` corridors |
| Directed Largest SCC Ratio | **`1.0`** (`dead_corridors=0`) |
| Raw OSM Source Edges | `313,980` (`lit_osm_pct=4.48%`, `step_osm_pct=0.78%`) |
| SQLite Row Counts | `{"city_meta": 1, "corridors": 14376, "directed_edges": 28169, "nodes": 10510, "pois": 55, "preset_sweeps": 106, "repair_candidates": 10, "sqlite_stat1": 13, "wards": 20}` |
| Node Types | `[('bus_stop', 95), ('gtfs_stop', 220), ('junction', 10195)]` |

### Directed Edge Solver Modes

| `solver_mode` | Edge Count | Avg `base_time_min` | Avg `capacity` |
|---|---:|---:|---:|
| `road` | 25,470 | 0.57 | 324.0 |
| `gtfs_ride` | 1,088 | 3.44 | 1075.9 |
| `bridge` | 613 | 0.69 | 402.9 |
| `bus_ride` | 338 | 2.57 | 640.0 |
| `gtfs_board` | 220 | 3.29 | 860.0 |
| `gtfs_alight` | 220 | 1.0 | 860.0 |
| `bus_board` | 95 | 5.2 | 580.0 |
| `bus_alight` | 95 | 1.0 | 580.0 |
| `gtfs_xfer` | 30 | 3.0 | 720.0 |

### Lighting & Accessibility Provenance (`corridors`)

| `ui_mode` | `lit_source` | `step_source` | Corridors |
|---|---|---|---:|
| `bridge` | `official_gis` | `highway_proxy` | 287 |
| `bridge` | `official_gis` | `osm_tag` | 5 |
| `bridge` | `osm_tag` | `highway_proxy` | 38 |
| `bus` | `assumed_transit` | `assumed_transit` | 559 |
| `bus` | `official_gis` | `assumed_transit` | 182 |
| `bus` | `official_gis` | `highway_proxy` | 255 |
| `bus` | `osm_tag` | `assumed_transit` | 38 |
| `bus` | `osm_tag` | `highway_proxy` | 9 |
| `road` | `official_gis` | `highway_proxy` | 11,225 |
| `road` | `official_gis` | `osm_tag` | 88 |
| `road` | `osm_tag` | `highway_proxy` | 1,626 |
| `road` | `osm_tag` | `osm_tag` | 64 |

- **Lit flag counts (`ui_mode`, `lit`, `count`):** `[('bridge', 0, 61), ('bridge', 1, 269), ('bus', 0, 88), ('bus', 1, 955), ('road', 0, 1646), ('road', 1, 11357)]`
- **Step-free flag counts (`ui_mode`, `step_free`, `count`):** `[('bridge', 0, 5), ('bridge', 1, 325), ('bus', 1, 1043), ('road', 0, 146), ('road', 1, 12857)]`

### Flood Disruption Tiers (`corridors`)

| `ui_mode` | `disruption_tier` | Corridors |
|---|---:|---:|
| `bridge` | 0 | 237 |
| `bridge` | 1 | 1 |
| `bridge` | 2 | 15 |
| `bridge` | 3 | 77 |
| `bus` | 0 | 1,043 |
| `road` | 0 | 8,345 |
| `road` | 1 | 1,398 |
| `road` | 2 | 2,345 |
| `road` | 3 | 915 |

- **Flyovers / Elevated** `(tier, count)`: `[(0, 195), (3, 21)]` *(0 in tier 1 or 2 — elevated roads stay dry!)*
- **Underpasses / Subways / Tunnels** `(tier, count)`: `[(1, 89), (2, 81)]` *(100% flood first in tier 1–2!)*
- **Bridges (`ui_mode='bridge'`)** `(tier, count)`: `[(0, 237), (1, 1), (2, 15), (3, 77)]`

### Active `DYNAMIC_5OF5_GATE` Corridor

- **`C_770_Kanakapura_Road`** — *Kanakapura Road* | tag=`DYNAMIC_5OF5_GATE` | mode=`road` | tier=`0` | lit=`1` | step_free=`1` | repair=`B8_Kanakapura_Road_5of5`

### Repair Candidates (`10` total)

| # | `repair_id` | Display Name | Cost | Edges | Tier Range | `step_free` | Primary Corridor |
|---:|---|---|---|---:|---:|---:|---|
| 1 | `B1_Indiranagar_Double_R` | Indiranagar Double Road | `MEDIUM` | 4 | 2..3 | 1 | `C_11984_Indiranagar_Double_Road` |
| 2 | `B2_35th_Cross_Road` | 35th Cross Road | `MEDIUM` | 4 | 2..3 | 1 | `C_95_35th_Cross_Road` |
| 3 | `B3_Millers_Road_Underpa` | Millers Road Underpass | `MEDIUM` | 4 | 2..2 | 1 | `C_10974_Millers_Road_Underpass` |
| 4 | `B4_Nagarabhavi_Road` | Nagarabhavi Road | `MEDIUM` | 4 | 3..3 | 1 | `C_4659_Nagarabhavi_Road` |
| 5 | `B5_20th_Main_Road` | 20th Main Road | `MEDIUM` | 4 | 2..3 | 1 | `C_4765_20th_Main_Road` |
| 6 | `B6_9th_Cross_Road` | 9th Cross Road | `HIGH` | 6 | 1..3 | 1 | `C_5158_9th_Cross_Road` |
| 7 | `B7_9th_Main_Road` | 9th Main Road | `HIGH` | 6 | 1..1 | 1 | `C_5621_9th_Main_Road` |
| 8 | `B8_Kanakapura_Road_5of5` | Kanakapura Road | `LOW` | 2 | 0..0 | 1 | `C_770_Kanakapura_Road` |
| 9 | `B9_8th_Main_Road` | 8th Main Road | `HIGH` | 2 | 2..2 | 0 | `C_2042_8th_Main_Road` |
| 10 | `B10_Outer_Ring_Road` | Outer Ring Road | `HIGH` | 1 | 2..2 | 0 | `C_523_Outer_Ring_Road` |

### Demand Wards (`20` total)

| `ward_id` | Ward Name | `centroid_idx` | Population | `peak_demand` |
|---|---|---:|---:|---:|
| `W1` | Sagayapuram Zone (9w) | 964 | 213,058 | 444.7 |
| `W10` | Anubhava Nagara Zone (13w) | 2936 | 304,132 | 634.8 |
| `W11` | Cheluvadi Palya Zone (11w) | 6528 | 248,102 | 517.8 |
| `W12` | Bapuji Nagara Zone (17w) | 1384 | 411,909 | 680.0 |
| `W13` | Ambedkarnagar Zone (11w) | 4989 | 255,532 | 533.4 |
| `W14` | Venkat Reddy Nagara Zone (12w) | 248 | 245,806 | 513.1 |
| `W15` | Thyagarajnagar Zone (12w) | 8566 | 293,363 | 612.3 |
| `W16` | Jakkasandra Zone (3w) | 5900 | 67,266 | 260.0 |
| `W17` | Ittamadu Zone (3w) | 9758 | 71,061 | 260.0 |
| `W18` | New Tavarekere Zone (11w) | 7910 | 253,723 | 529.6 |
| `W19` | Padmanabhanagara Zone (6w) | 6088 | 141,696 | 295.8 |
| `W2` | Subbayanapalya Zone (6w) | 1742 | 144,204 | 301.0 |
| `W20` | Sarakki Zone (7w) | 2794 | 157,642 | 329.0 |
| `W3` | Kempegowda Layout Zone (12w) | 614 | 289,458 | 604.2 |
| `W4` | Gayathri Nagara Zone (8w) | 2746 | 199,430 | 416.3 |
| `W5` | Ramaswamy Palya Zone (5w) | 9005 | 130,888 | 273.2 |
| `W6` | Swatantra Palya Ward Zone (10w) | 1402 | 233,981 | 488.4 |
| `W7` | Shivajinagar Zone (5w) | 6688 | 114,803 | 260.0 |
| `W8` | Dr Rajkumar Ward Zone (13w) | 2959 | 299,061 | 624.2 |
| `W9` | Jogpalya Zone (6w) | 7896 | 140,983 | 294.3 |

### Essential POIs (`55` total)

| `poi_id` | Type | Name | `node_idx` | `er_capacity` | `lon` | `lat` |
|---|---|---|---:|---:|---:|---:|
| `H10_Sagar_Hospitals` | `hospital` | Sagar Hospitals | 9062 | 205 | 77.599855 | 12.927899 |
| `H11_Rajshekhar_Hospital` | `hospital` | Rajshekhar Hospital | 531 | 140 | 77.579773 | 12.911014 |
| `H12_Popular_Hospital` | `hospital` | Popular Hospital | 3930 | 140 | 77.570356 | 12.951485 |
| `H13_Prashanth_Hospital` | `hospital` | Prashanth Hospital | 4192 | 140 | 77.626508 | 12.906713 |
| `H14_St_Marthas_Hospital` | `hospital` | St Marthas Hospital | 6458 | 140 | 77.585743 | 12.970818 |
| `H15_Sevakshetra_Hospital` | `hospital` | Sevakshetra Hospital, Bengaluru Urban | 9694 | 140 | 77.572165 | 12.921672 |
| `H16_Gayathri_Hospital__Ben` | `hospital` | Gayathri Hospital, Bengaluru Urban | 3125 | 140 | 77.542682 | 12.974405 |
| `H17_P_D__Hinduja_Sindhi_Ho` | `hospital` | P.D. Hinduja Sindhi Hospital | 1545 | 140 | 77.592675 | 12.964441 |
| `H18_Gangothri_Hospital` | `hospital` | Gangothri Hospital | 939 | 140 | 77.613822 | 12.916288 |
| `H19_Suguna_Hospital` | `hospital` | Suguna Hospital | 3065 | 140 | 77.560039 | 12.98823 |
| `H1_Victoria_Hospital` | `hospital` | Victoria Hospital | 6379 | 217 | 77.573695 | 12.963496 |
| `H20_DG_Hospital` | `hospital` | DG Hospital | 1873 | 140 | 77.559867 | 12.920665 |
| `H2_St_John_s_Medical_Coll` | `hospital` | St.John's Medical College Hospital | 5892 | 217 | 77.618593 | 12.929648 |
| `H3_Sanjay_Gandhi_Accident` | `hospital` | Sanjay Gandhi Accident and Trauma Hospital | 2630 | 217 | 77.593594 | 12.935639 |
| `H4_Sri_Jayadeva_Institute` | `hospital` | Sri Jayadeva Institute Of Cardiology | 1833 | 212 | 77.599218 | 12.918526 |
| `H5_Hosmat_Hospital` | `hospital` | Hosmat Hospital | 10121 | 210 | 77.613323 | 12.969103 |
| `H6_Manipal_Hospital_Yeshw` | `hospital` | Manipal Hospital Yeshwantpur | 6384 | 210 | 77.556078 | 13.014294 |
| `H7_Radhakrishna_Multispec` | `hospital` | Radhakrishna Multispeciality Hospital | 7834 | 210 | 77.545562 | 12.940961 |
| `H8_Gurushree_Hitech_Multi` | `hospital` | Gurushree Hitech Multispeciality Hospital | 10077 | 210 | 77.526505 | 12.959314 |
| `H9_Bhagwan_Mahaveer_Jain` | `hospital` | Bhagwan Mahaveer Jain Hospital | 9888 | 210 | 77.595299 | 12.991488 |
| `M10_Johnson_Market` | `market` | Johnson Market | 6309 | 0 | 77.606253 | 12.964171 |
| `M11_Murphy_Town_Market` | `market` | Murphy Town Market | 1980 | 0 | 77.627672 | 12.97889 |
| `M12_Madiwala_Market` | `market` | Madiwala Market | 6258 | 0 | 77.622572 | 12.922615 |
| `M13_Cox_Town_Market` | `market` | Cox Town Market | 7675 | 0 | 77.620307 | 12.998436 |
| `M14_HOPCOMS` | `market` | HOPCOMS | 3826 | 0 | 77.59133 | 12.950656 |
| `M15_Banashankari_Market` | `market` | Banashankari Market | 10025 | 0 | 77.573819 | 12.916762 |
| `M1_City_Market` | `market` | City Market | 6874 | 0 | 77.576265 | 12.965707 |
| `M2_Jayanagar_9th_Block_ma` | `market` | Jayanagar 9th Block market | 760 | 0 | 77.593609 | 12.919072 |
| `M3_APMC` | `market` | APMC | 2439 | 0 | 77.562777 | 12.965304 |
| `M4_Russel_Market` | `market` | Russel Market | 6471 | 0 | 77.605869 | 12.985055 |
| `M5_Janata_Bazaar` | `market` | Janata Bazaar | 3346 | 0 | 77.577514 | 12.975068 |
| `M6_Yediyur_Market` | `market` | Yediyur Market | 5973 | 0 | 77.575896 | 12.930994 |
| `M7_Sampangi_Rama_Nagar_Ve` | `market` | Sampangi Rama Nagar Vegetables Market | 4275 | 0 | 77.592509 | 12.966608 |
| `M8_Janatha_Bazaar` | `market` | Janatha Bazaar | 7110 | 0 | 77.582133 | 13.006672 |
| `M9_Sri_Krishnadevaraya_Pa` | `market` | Sri Krishnadevaraya Palike Bazaar | 6607 | 0 | 77.537714 | 12.97177 |
| `S10_Dayanand_Sagar_College` | `school` | Dayanand Sagar College of Engineering | 1297 | 0 | 77.566434 | 12.908939 |
| `S11_National_Public_School` | `school` | National Public School Kormangala | 6167 | 0 | 77.621244 | 12.949276 |
| `S12_Goodwill_Girls__High_S` | `school` | Goodwill Girls’ High School & Composite Pre-university College | 6752 | 0 | 77.609117 | 12.995785 |
| `S13_Bishop_Cotton_Boys_Sch` | `school` | Bishop Cotton Boys School | 8075 | 0 | 77.599236 | 12.96842 |
| `S14_New_Horizon_Public_Sch` | `school` | New Horizon Public School | 989 | 0 | 77.642005 | 12.967735 |
| `S15_Clarence_High_School` | `school` | Clarence High School | 452 | 0 | 77.615801 | 13.002891 |
| `S16_National_Public_School` | `school` | National Public School, Rajajinagar | 8777 | 0 | 77.549668 | 12.984145 |
| `S17_RV_Public_School` | `school` | RV Public School | 4978 | 0 | 77.58071 | 12.949088 |
| `S18_National_Public_School` | `school` | National Public School Sadashivanagar | 1649 | 0 | 77.575373 | 13.013525 |
| `S19_Assumption_English_Hig` | `school` | Assumption English High School | 3000 | 0 | 77.554919 | 12.992508 |
| `S1_St_Josephs_College_of` | `school` | St Josephs College of Commerce | 4734 | 0 | 77.607403 | 12.969996 |
| `S20_Government_High_School` | `school` | Government High School | 9728 | 0 | 77.628825 | 12.944739 |
| `S2_St__John_s_Medical_Col` | `school` | St. John's Medical College | 2445 | 0 | 77.617127 | 12.929679 |
| `S3_Bishop_Cotton_s_Women` | `school` | Bishop Cotton's Women's Christian College | 9406 | 0 | 77.586985 | 12.962691 |
| `S4_St__Francis_Composite` | `school` | St. Francis Composite PU College | 9049 | 0 | 77.630146 | 12.927049 |
| `S5_National_College_Jayan` | `school` | National College Jayanagar | 754 | 0 | 77.578838 | 12.925507 |
| `S6_St__Anne_s_First_Grade` | `school` | St. Anne's First Grade College for Women | 7503 | 0 | 77.590588 | 12.988373 |
| `S7_St_Anne_s_Degree_Colle` | `school` | St Anne's Degree College | 7866 | 0 | 77.625664 | 12.974021 |
| `S8_University_Visvesvaray` | `school` | University Visvesvaraya College of Engineering | 6050 | 0 | 77.586101 | 12.974698 |
| `S9_BMS_College_of_Enginee` | `school` | BMS College of Engineering | 90 | 0 | 77.565905 | 12.941524 |

### Key Precomputed Benchmark Highlights (`use_crowding=1` MSA unless noted)

| Severity | `mode` | `gtfs_mode` | `crowd` | `repair_id` | Access % | Isolated | Avg Time | ER Time | Lit % | Step-Free % | Max Load |
|---:|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 0.0% | `combined` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 9.96m | 10.45m | 93.7% | 100.0% | 5.93 |
| 0.0% | `fastest_msa` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 8.54m | 9.04m | 81.2% | 94.1% | 5.93 |
| 0.0% | `combined` | `osm_bus_fallback` | 1 | `none` | 100.0% | 0 | 9.87m | 10.28m | 93.3% | 100.0% | 5.93 |
| 0.0% | `combined` | `road_only` | 1 | `none` | 100.0% | 0 | 9.82m | 9.99m | 91.9% | 100.0% | 5.93 |
| 0.0% | `naive_gps` | `road_only` | 0 | `none` | 100.0% | 0 | 5.93m | 6.20m | 80.3% | 92.9% | 5.93 |
| 10.3% | `combined` | `full_gtfs` | 1 | `none` | 95.0% | 1 | 13.74m | 14.04m | 92.9% | 100.0% | 2.95 |
| 10.3% | `fastest_msa` | `full_gtfs` | 1 | `none` | 95.0% | 1 | 12.24m | 12.52m | 77.8% | 94.0% | 3.19 |
| 10.3% | `combined` | `osm_bus_fallback` | 1 | `none` | 95.0% | 1 | 14.07m | 14.41m | 90.6% | 100.0% | 3.39 |
| 10.3% | `combined` | `road_only` | 1 | `none` | 90.0% | 2 | 16.66m | 16.85m | 90.7% | 100.0% | 3.39 |
| 10.3% | `naive_gps` | `road_only` | 0 | `none` | 90.0% | 2 | 13.03m | 13.19m | 77.5% | 90.2% | 4.94 |
| 27.6% | `combined` | `full_gtfs` | 1 | `B1_Indiranagar_Double_R` | 90.0% | 2 | 18.35m | 19.66m | 87.5% | 100.0% | 3.04 |
| 27.6% | `combined` | `full_gtfs` | 1 | `B3_Millers_Road_Underpa` | 90.0% | 2 | 17.97m | 19.01m | 86.3% | 100.0% | 2.82 |
| 27.6% | `combined` | `full_gtfs` | 1 | `B8_Kanakapura_Road_5of5` | 90.0% | 2 | 18.38m | 19.69m | 86.7% | 100.0% | 3.04 |
| 27.6% | `combined` | `full_gtfs` | 1 | `none` | 90.0% | 2 | 18.43m | 19.69m | 86.7% | 100.0% | 3.04 |
| 27.6% | `fastest_msa` | `full_gtfs` | 1 | `none` | 90.0% | 2 | 16.88m | 17.80m | 77.9% | 95.8% | 3.04 |
| 27.6% | `combined` | `osm_bus_fallback` | 1 | `none` | 75.0% | 5 | 36.29m | 39.41m | 84.1% | 100.0% | 5.43 |
| 27.6% | `combined` | `road_only` | 1 | `none` | 45.0% | 11 | 33.36m | 35.10m | 86.2% | 100.0% | 3.29 |
| 27.6% | `naive_gps` | `road_only` | 0 | `none` | 45.0% | 11 | 29.20m | 31.98m | 80.9% | 96.1% | 5.88 |
| 44.8% | `combined` | `full_gtfs` | 1 | `B3_Millers_Road_Underpa` | 80.0% | 4 | 23.46m | 24.47m | 96.8% | 100.0% | 2.77 |
| 44.8% | `combined` | `full_gtfs` | 1 | `B4_Nagarabhavi_Road` | 80.0% | 4 | 22.76m | 23.56m | 82.0% | 100.0% | 5.47 |
| 44.8% | `combined` | `full_gtfs` | 1 | `B5_20th_Main_Road` | 80.0% | 4 | 22.77m | 23.85m | 83.9% | 100.0% | 2.60 |
| 44.8% | `combined` | `full_gtfs` | 1 | `none` | 75.0% | 5 | 24.97m | 26.05m | 96.8% | 100.0% | 2.77 |
| 44.8% | `fastest_msa` | `full_gtfs` | 1 | `none` | 75.0% | 5 | 23.80m | 24.66m | 86.4% | 96.5% | 1.73 |
| 44.8% | `combined` | `osm_bus_fallback` | 1 | `none` | 70.0% | 6 | 29.71m | 30.61m | 84.0% | 100.0% | 3.42 |
| 44.8% | `combined` | `road_only` | 1 | `none` | 40.0% | 12 | 38.28m | 39.70m | 96.5% | 100.0% | 3.42 |
| 44.8% | `naive_gps` | `road_only` | 0 | `none` | 40.0% | 12 | 35.24m | 37.42m | 87.9% | 95.1% | 5.88 |

### Appendix: All `106` `preset_sweeps` Rows (`bengaluru`)

| `sweep_key` | Access % | Iso | Travel | ER | Lit % | SF % | Load |
|---|---:|---:|---:|---:|---:|---:|---:|
| `combined:full_gtfs:0.0:1:1:none` | 100.0% | 0 | 9.96m | 10.45m | 93.7% | 100.0% | 5.93 |
| `combined:full_gtfs:0.0:0:1:none` | 100.0% | 0 | 7.19m | 7.41m | 94.7% | 100.0% | 5.93 |
| `fastest_msa:full_gtfs:0.0:1:1:none` | 100.0% | 0 | 8.54m | 9.04m | 81.2% | 94.1% | 5.93 |
| `fastest_msa:full_gtfs:0.0:0:1:none` | 100.0% | 0 | 5.93m | 6.20m | 80.3% | 92.9% | 5.93 |
| `safe_lit:full_gtfs:0.0:1:1:none` | 100.0% | 0 | 9.88m | 10.29m | 93.7% | 94.7% | 5.93 |
| `safe_lit:full_gtfs:0.0:0:1:none` | 100.0% | 0 | 7.14m | 7.28m | 94.7% | 94.7% | 5.93 |
| `step_free:full_gtfs:0.0:1:1:none` | 100.0% | 0 | 8.58m | 9.16m | 81.2% | 100.0% | 5.93 |
| `step_free:full_gtfs:0.0:0:1:none` | 100.0% | 0 | 5.99m | 6.33m | 80.5% | 100.0% | 5.93 |
| `combined:osm_bus_fallback:0.0:1:1:none` | 100.0% | 0 | 9.87m | 10.28m | 93.3% | 100.0% | 5.93 |
| `combined:osm_bus_fallback:0.0:0:1:none` | 100.0% | 0 | 7.34m | 7.68m | 95.1% | 100.0% | 5.93 |
| `fastest_msa:osm_bus_fallback:0.0:1:1:none` | 100.0% | 0 | 8.55m | 9.04m | 81.1% | 94.1% | 5.93 |
| `fastest_msa:osm_bus_fallback:0.0:0:1:none` | 100.0% | 0 | 5.93m | 6.20m | 80.3% | 92.9% | 5.93 |
| `safe_lit:osm_bus_fallback:0.0:1:1:none` | 100.0% | 0 | 9.80m | 10.13m | 93.2% | 95.0% | 5.93 |
| `safe_lit:osm_bus_fallback:0.0:0:1:none` | 100.0% | 0 | 7.29m | 7.55m | 95.1% | 94.7% | 5.93 |
| `step_free:osm_bus_fallback:0.0:1:1:none` | 100.0% | 0 | 8.60m | 9.16m | 81.1% | 100.0% | 5.93 |
| `step_free:osm_bus_fallback:0.0:0:1:none` | 100.0% | 0 | 5.99m | 6.33m | 80.5% | 100.0% | 5.93 |
| `combined:road_only:0.0:1:1:none` | 100.0% | 0 | 9.82m | 9.99m | 91.9% | 100.0% | 5.93 |
| `combined:road_only:0.0:0:1:none` | 100.0% | 0 | 6.98m | 6.96m | 93.3% | 100.0% | 5.93 |
| `fastest_msa:road_only:0.0:1:1:none` | 100.0% | 0 | 8.55m | 9.04m | 81.1% | 94.1% | 5.93 |
| `fastest_msa:road_only:0.0:0:1:none` | 100.0% | 0 | 5.93m | 6.20m | 80.3% | 92.9% | 5.93 |
| `naive_gps:road_only:0.0:0:0:none` | 100.0% | 0 | 5.93m | 6.20m | 80.3% | 92.9% | 5.93 |
| `safe_lit:road_only:0.0:1:1:none` | 100.0% | 0 | 9.74m | 9.84m | 91.8% | 95.0% | 5.93 |
| `safe_lit:road_only:0.0:0:1:none` | 100.0% | 0 | 6.92m | 6.83m | 93.3% | 94.7% | 5.93 |
| `step_free:road_only:0.0:1:1:none` | 100.0% | 0 | 8.60m | 9.16m | 81.1% | 100.0% | 5.93 |
| `step_free:road_only:0.0:0:1:none` | 100.0% | 0 | 5.99m | 6.33m | 80.5% | 100.0% | 5.93 |
| `combined:full_gtfs:10.3:1:1:none` | 95.0% | 1 | 13.74m | 14.04m | 92.9% | 100.0% | 2.95 |
| `combined:full_gtfs:10.3:0:1:none` | 95.0% | 1 | 12.07m | 12.36m | 95.6% | 100.0% | 4.94 |
| `fastest_msa:full_gtfs:10.3:1:1:none` | 95.0% | 1 | 12.24m | 12.52m | 77.8% | 94.0% | 3.19 |
| `fastest_msa:full_gtfs:10.3:0:1:none` | 95.0% | 1 | 10.41m | 10.44m | 75.8% | 93.0% | 4.94 |
| `safe_lit:full_gtfs:10.3:1:1:none` | 95.0% | 1 | 13.67m | 13.91m | 92.9% | 95.7% | 2.95 |
| `safe_lit:full_gtfs:10.3:0:1:none` | 95.0% | 1 | 12.00m | 12.28m | 95.6% | 95.9% | 4.94 |
| `step_free:full_gtfs:10.3:1:1:none` | 95.0% | 1 | 12.33m | 12.65m | 78.4% | 100.0% | 3.19 |
| `step_free:full_gtfs:10.3:0:1:none` | 95.0% | 1 | 10.49m | 10.52m | 76.3% | 100.0% | 4.94 |
| `combined:osm_bus_fallback:10.3:1:1:none` | 95.0% | 1 | 14.07m | 14.41m | 90.6% | 100.0% | 3.39 |
| `combined:osm_bus_fallback:10.3:0:1:none` | 95.0% | 1 | 12.43m | 12.39m | 95.0% | 100.0% | 4.94 |
| `fastest_msa:osm_bus_fallback:10.3:1:1:none` | 95.0% | 1 | 12.59m | 12.89m | 76.6% | 92.1% | 2.95 |
| `fastest_msa:osm_bus_fallback:10.3:0:1:none` | 95.0% | 1 | 10.48m | 10.52m | 75.1% | 90.9% | 4.94 |
| `safe_lit:osm_bus_fallback:10.3:1:1:none` | 95.0% | 1 | 13.91m | 14.13m | 90.6% | 92.7% | 3.39 |
| `safe_lit:osm_bus_fallback:10.3:0:1:none` | 95.0% | 1 | 12.28m | 12.10m | 95.0% | 93.8% | 4.94 |
| `step_free:osm_bus_fallback:10.3:1:1:none` | 95.0% | 1 | 12.79m | 13.21m | 77.4% | 100.0% | 2.95 |
| `step_free:osm_bus_fallback:10.3:0:1:none` | 95.0% | 1 | 10.63m | 10.79m | 76.2% | 100.0% | 4.94 |
| `combined:road_only:10.3:1:1:none` | 90.0% | 2 | 16.66m | 16.85m | 90.7% | 100.0% | 3.39 |
| `combined:road_only:10.3:0:1:none` | 90.0% | 2 | 15.18m | 15.04m | 95.0% | 100.0% | 4.94 |
| `fastest_msa:road_only:10.3:1:1:none` | 90.0% | 2 | 15.36m | 15.73m | 75.6% | 91.5% | 2.95 |
| `fastest_msa:road_only:10.3:0:1:none` | 90.0% | 2 | 13.45m | 13.57m | 75.4% | 90.1% | 4.94 |
| `naive_gps:road_only:10.3:0:0:none` | 90.0% | 2 | 13.03m | 13.19m | 77.5% | 90.2% | 4.94 |
| `safe_lit:road_only:10.3:1:1:none` | 90.0% | 2 | 16.51m | 16.57m | 90.6% | 92.2% | 3.39 |
| `safe_lit:road_only:10.3:0:1:none` | 90.0% | 2 | 15.03m | 14.75m | 94.9% | 93.3% | 4.94 |
| `step_free:road_only:10.3:1:1:none` | 90.0% | 2 | 15.56m | 16.05m | 76.5% | 100.0% | 2.95 |
| `step_free:road_only:10.3:0:1:none` | 90.0% | 2 | 13.60m | 13.84m | 76.7% | 100.0% | 4.94 |
| `combined:full_gtfs:27.6:1:1:B1_Indiranagar_Double_R` | 90.0% | 2 | 18.35m | 19.66m | 87.5% | 100.0% | 3.04 |
| `combined:full_gtfs:27.6:1:1:B3_Millers_Road_Underpa` | 90.0% | 2 | 17.97m | 19.01m | 86.3% | 100.0% | 2.82 |
| `combined:full_gtfs:27.6:1:1:B8_Kanakapura_Road_5of5` | 90.0% | 2 | 18.38m | 19.69m | 86.7% | 100.0% | 3.04 |
| `combined:full_gtfs:27.6:1:1:none` | 90.0% | 2 | 18.43m | 19.69m | 86.7% | 100.0% | 3.04 |
| `combined:full_gtfs:27.6:0:1:none` | 90.0% | 2 | 15.41m | 16.10m | 91.6% | 100.0% | 5.64 |
| `fastest_msa:full_gtfs:27.6:1:1:none` | 90.0% | 2 | 16.88m | 17.80m | 77.9% | 95.8% | 3.04 |
| `fastest_msa:full_gtfs:27.6:0:1:none` | 90.0% | 2 | 14.13m | 14.45m | 79.6% | 94.7% | 5.88 |
| `safe_lit:full_gtfs:27.6:1:1:none` | 90.0% | 2 | 18.38m | 19.56m | 86.6% | 97.5% | 3.04 |
| `safe_lit:full_gtfs:27.6:0:1:none` | 90.0% | 2 | 15.37m | 16.02m | 91.6% | 97.5% | 5.64 |
| `step_free:full_gtfs:27.6:1:1:none` | 90.0% | 2 | 16.92m | 17.92m | 78.8% | 100.0% | 3.04 |
| `step_free:full_gtfs:27.6:0:1:none` | 90.0% | 2 | 14.24m | 14.53m | 80.5% | 100.0% | 5.88 |
| `combined:osm_bus_fallback:27.6:1:1:none` | 75.0% | 5 | 36.29m | 39.41m | 84.1% | 100.0% | 5.43 |
| `combined:osm_bus_fallback:27.6:0:1:none` | 75.0% | 5 | 22.89m | 24.56m | 90.7% | 100.0% | 16.59 |
| `fastest_msa:osm_bus_fallback:27.6:1:1:none` | 75.0% | 5 | 33.72m | 36.38m | 80.1% | 96.8% | 5.43 |
| `fastest_msa:osm_bus_fallback:27.6:0:1:none` | 75.0% | 5 | 21.22m | 22.89m | 78.3% | 97.2% | 5.88 |
| `safe_lit:osm_bus_fallback:27.6:1:1:none` | 75.0% | 5 | 36.24m | 39.28m | 84.1% | 97.2% | 5.43 |
| `safe_lit:osm_bus_fallback:27.6:0:1:none` | 75.0% | 5 | 22.86m | 24.48m | 90.6% | 97.2% | 16.59 |
| `step_free:osm_bus_fallback:27.6:1:1:none` | 75.0% | 5 | 33.77m | 36.51m | 80.2% | 100.0% | 5.43 |
| `step_free:osm_bus_fallback:27.6:0:1:none` | 75.0% | 5 | 21.26m | 22.97m | 78.4% | 100.0% | 5.88 |
| `combined:road_only:27.6:1:1:none` | 45.0% | 11 | 33.36m | 35.10m | 86.2% | 100.0% | 3.29 |
| `combined:road_only:27.6:0:1:none` | 45.0% | 11 | 30.03m | 32.79m | 89.9% | 100.0% | 3.29 |
| `fastest_msa:road_only:27.6:1:1:none` | 45.0% | 11 | 32.88m | 34.48m | 81.9% | 95.6% | 3.29 |
| `fastest_msa:road_only:27.6:0:1:none` | 45.0% | 11 | 29.42m | 32.07m | 81.0% | 96.1% | 5.88 |
| `naive_gps:road_only:27.6:0:0:none` | 45.0% | 11 | 29.20m | 31.98m | 80.9% | 96.1% | 5.88 |
| `safe_lit:road_only:27.6:1:1:none` | 45.0% | 11 | 33.31m | 34.97m | 86.1% | 96.1% | 3.29 |
| `safe_lit:road_only:27.6:0:1:none` | 45.0% | 11 | 30.00m | 32.71m | 89.8% | 96.1% | 3.29 |
| `step_free:road_only:27.6:1:1:none` | 45.0% | 11 | 32.93m | 34.61m | 82.2% | 100.0% | 3.29 |
| `step_free:road_only:27.6:0:1:none` | 45.0% | 11 | 29.45m | 32.15m | 81.1% | 100.0% | 5.88 |
| `combined:full_gtfs:44.8:1:1:B3_Millers_Road_Underpa` | 80.0% | 4 | 23.46m | 24.47m | 96.8% | 100.0% | 2.77 |
| `combined:full_gtfs:44.8:1:1:B4_Nagarabhavi_Road` | 80.0% | 4 | 22.76m | 23.56m | 82.0% | 100.0% | 5.47 |
| `combined:full_gtfs:44.8:1:1:B5_20th_Main_Road` | 80.0% | 4 | 22.77m | 23.85m | 83.9% | 100.0% | 2.60 |
| `combined:full_gtfs:44.8:1:1:none` | 75.0% | 5 | 24.97m | 26.05m | 96.8% | 100.0% | 2.77 |
| `combined:full_gtfs:44.8:0:1:none` | 75.0% | 5 | 23.20m | 24.02m | 97.9% | 100.0% | 5.14 |
| `fastest_msa:full_gtfs:44.8:1:1:none` | 75.0% | 5 | 23.80m | 24.66m | 86.4% | 96.5% | 1.73 |
| `fastest_msa:full_gtfs:44.8:0:1:none` | 75.0% | 5 | 22.27m | 22.61m | 87.6% | 96.9% | 5.88 |
| `safe_lit:full_gtfs:44.8:1:1:none` | 75.0% | 5 | 24.92m | 25.92m | 96.8% | 96.9% | 2.77 |
| `safe_lit:full_gtfs:44.8:0:1:none` | 75.0% | 5 | 23.17m | 23.94m | 97.9% | 96.9% | 5.14 |
| `step_free:full_gtfs:44.8:1:1:none` | 75.0% | 5 | 23.84m | 24.76m | 86.8% | 100.0% | 1.73 |
| `step_free:full_gtfs:44.8:0:1:none` | 75.0% | 5 | 22.30m | 22.69m | 87.7% | 100.0% | 5.88 |
| `combined:osm_bus_fallback:44.8:1:1:none` | 70.0% | 6 | 29.71m | 30.61m | 84.0% | 100.0% | 3.42 |
| `combined:osm_bus_fallback:44.8:0:1:none` | 70.0% | 6 | 25.47m | 26.03m | 90.5% | 100.0% | 7.05 |
| `fastest_msa:osm_bus_fallback:44.8:1:1:none` | 70.0% | 6 | 28.25m | 28.96m | 73.7% | 96.5% | 3.42 |
| `fastest_msa:osm_bus_fallback:44.8:0:1:none` | 70.0% | 6 | 23.70m | 24.27m | 75.0% | 96.9% | 5.88 |
| `safe_lit:osm_bus_fallback:44.8:1:1:none` | 70.0% | 6 | 29.65m | 30.48m | 83.9% | 96.9% | 3.42 |
| `safe_lit:osm_bus_fallback:44.8:0:1:none` | 70.0% | 6 | 25.44m | 25.95m | 90.5% | 96.9% | 7.05 |
| `step_free:osm_bus_fallback:44.8:1:1:none` | 70.0% | 6 | 28.30m | 29.08m | 73.9% | 100.0% | 3.42 |
| `step_free:osm_bus_fallback:44.8:0:1:none` | 70.0% | 6 | 23.74m | 24.35m | 75.1% | 100.0% | 5.88 |
| `combined:road_only:44.8:1:1:none` | 40.0% | 12 | 38.28m | 39.70m | 96.5% | 100.0% | 3.42 |
| `combined:road_only:44.8:0:1:none` | 40.0% | 12 | 35.79m | 38.15m | 98.4% | 100.0% | 3.42 |
| `fastest_msa:road_only:44.8:1:1:none` | 40.0% | 12 | 38.03m | 39.39m | 89.0% | 94.4% | 3.42 |
| `fastest_msa:road_only:44.8:0:1:none` | 40.0% | 12 | 35.24m | 37.42m | 87.9% | 95.1% | 5.88 |
| `naive_gps:road_only:44.8:0:0:none` | 40.0% | 12 | 35.24m | 37.42m | 87.9% | 95.1% | 5.88 |
| `safe_lit:road_only:44.8:1:1:none` | 40.0% | 12 | 38.23m | 39.57m | 96.5% | 95.1% | 3.42 |
| `safe_lit:road_only:44.8:0:1:none` | 40.0% | 12 | 35.75m | 38.07m | 98.4% | 95.1% | 3.42 |
| `step_free:road_only:44.8:1:1:none` | 40.0% | 12 | 38.08m | 39.52m | 89.3% | 100.0% | 3.42 |
| `step_free:road_only:44.8:0:1:none` | 40.0% | 12 | 35.27m | 37.51m | 88.0% | 100.0% | 5.88 |

---

## 5. Synthetic Pilot (6-Ward Controlled Graph)

### File Sizes & Counts

| Item | Exact Value |
|---|---|
| `city_id` / `display_name` | `synthetic_pilot` — Synthetic 6-Ward Pilot |
| Bounding Box (`bbox_json`) | `[74.215, 16.684, 74.265, 16.718]` |
| Default Map Center / Zoom | `[74.24, 16.701]`, zoom `13.4` |
| Baked Timestamp (UTC) | `2026-12-19T17:56:03Z` |
| `city_graph.sqlite` | `172,032` bytes (`168.0 KB`), freelist=`0` |
| `city_csr.bin` (`PRCSR001`) | `5,286` bytes (`5.16 KB`, `53.94 B/edge`) |
| `base_map.geojson` | `20,998` bytes (`20.51 KB`), `61` features |
| `base_map.geojson.gz` (lvl 9) | `2,184` bytes (`2.13 KB`, `9.61x` compression) |
| SQLite + CSR Total | `0.1691 MB` (target `< 50 MB`) |
| Graph Totals | `31` nodes · `98` directed edges · `49` corridors |
| Directed Largest SCC Ratio | **`1.0`** (`dead_corridors=0`) |
| Raw OSM Source Edges | `98` (`lit_osm_pct=100.0%`, `step_osm_pct=100.0%`) |
| SQLite Row Counts | `{"city_meta": 1, "corridors": 49, "directed_edges": 98, "nodes": 31, "pois": 6, "preset_sweeps": 107, "repair_candidates": 7, "sqlite_stat1": 13, "wards": 6}` |
| Node Types | `[('bus_stop', 6), ('gtfs_stop', 8), ('hub', 5), ('poi', 6), ('ward', 6)]` |

### Directed Edge Solver Modes

| `solver_mode` | Edge Count | Avg `base_time_min` | Avg `capacity` |
|---|---:|---:|---:|
| `road` | 40 | 3.57 | 538.0 |
| `gtfs_ride` | 12 | 3.9 | 873.3 |
| `bus_ride` | 10 | 6.22 | 600.0 |
| `gtfs_board` | 8 | 4.2 | 850.0 |
| `gtfs_alight` | 8 | 1.0 | 850.0 |
| `bus_board` | 6 | 8.5 | 580.0 |
| `bus_alight` | 6 | 1.2 | 580.0 |
| `bridge` | 6 | 4.2 | 433.3 |
| `gtfs_xfer` | 2 | 3.0 | 720.0 |

### Lighting & Accessibility Provenance (`corridors`)

| `ui_mode` | `lit_source` | `step_source` | Corridors |
|---|---|---|---:|
| `bridge` | `osm_tag` | `osm_tag` | 3 |
| `bus` | `assumed_transit` | `assumed_transit` | 26 |
| `road` | `osm_tag` | `osm_tag` | 20 |

- **Lit flag counts (`ui_mode`, `lit`, `count`):** `[('bridge', 0, 1), ('bridge', 1, 2), ('bus', 1, 26), ('road', 0, 4), ('road', 1, 16)]`
- **Step-free flag counts (`ui_mode`, `step_free`, `count`):** `[('bridge', 0, 1), ('bridge', 1, 2), ('bus', 1, 26), ('road', 0, 2), ('road', 1, 18)]`

### Flood Disruption Tiers (`corridors`)

| `ui_mode` | `disruption_tier` | Corridors |
|---|---:|---:|
| `bridge` | 0 | 1 |
| `bridge` | 1 | 1 |
| `bridge` | 2 | 1 |
| `bus` | 0 | 26 |
| `road` | 0 | 10 |
| `road` | 1 | 2 |
| `road` | 2 | 3 |
| `road` | 3 | 5 |

- **Flyovers / Elevated** `(tier, count)`: `[]` *(0 in tier 1 or 2 — elevated roads stay dry!)*
- **Underpasses / Subways / Tunnels** `(tier, count)`: `[(0, 1)]` *(100% flood first in tier 1–2!)*
- **Bridges (`ui_mode='bridge'`)** `(tier, count)`: `[(0, 1), (1, 1), (2, 1)]`

### Active `DYNAMIC_5OF5_GATE` Corridor

- **`S8_South_Underpass`** — *S8 South Underpass* | tag=`S8_5OF5_GATE` | mode=`road` | tier=`0` | lit=`1` | step_free=`1` | repair=`L_South_Underpass_5of5`

### Repair Candidates (`7` total)

| # | `repair_id` | Display Name | Cost | Edges | Tier Range | `step_free` | Primary Corridor |
|---:|---|---|---|---:|---:|---:|---|
| 1 | `B4_SouthEast_Culvert` | B4 South-East Culvert | `MEDIUM` | 2 | 3..3 | 1 | `S10_SE_Culvert` |
| 2 | `L_North_Trunk_Arterial` | North Trunk Arterial | `MEDIUM` | 2 | 1..1 | 1 | `N5_Trunk_Lit` |
| 3 | `L_East_Hospital_Link` | East Hospital Link | `LOW` | 2 | 3..3 | 1 | `N8_East_Clinic` |
| 4 | `B1_Central_Bridge` | B1 Central Bridge | `HIGH` | 2 | 2..2 | 1 | `B1_Central_Bridge` |
| 5 | `B3_Old_Low_Bridge` | B3 Old Low Bridge | `HIGH` | 2 | 1..1 | 0 | `B3_Old_Low_Bridge` |
| 6 | `L_SouthWest_Feeder` | South-West Feeder Link | `LOW` | 2 | 3..3 | 1 | `S3_SW_Center` |
| 7 | `L_South_Underpass_5of5` | South Underpass (5-Confirm) | `LOW` | 2 | 0..0 | 1 | `S8_South_Underpass` |

### Demand Wards (`6` total)

| `ward_id` | Ward Name | `centroid_idx` | Population | `peak_demand` |
|---|---|---:|---:|---:|
| `W1` | North-West Ward | 0 | 18,000 | 460.0 |
| `W2` | North-East Ward | 1 | 22,000 | 520.0 |
| `W3` | Riverfront Low-Ward | 2 | 15,000 | 400.0 |
| `W4` | Central Market Ward | 3 | 20,000 | 380.0 |
| `W5` | South-West Hill Ward | 4 | 16,000 | 360.0 |
| `W6` | South-East Outer Ward | 5 | 19,000 | 440.0 |

### Essential POIs (`6` total)

| `poi_id` | Type | Name | `node_idx` | `er_capacity` | `lon` | `lat` |
|---|---|---|---:|---:|---:|---:|
| `H1_Central_ER` | `hospital` | Central Trauma & 108 ER | 6 | 120 | 74.242 | 16.695 |
| `H2_East_Clinic` | `hospital` | East Riverfront Clinic | 7 | 60 | 74.256 | 16.707 |
| `M1_East_Wholesale` | `market` | East Wholesale Grain Market | 10 | 0 | 74.254 | 16.695 |
| `M2_SouthEast_Mkt` | `market` | South-East Community Market | 11 | 0 | 74.26 | 16.687 |
| `S1_Central_High` | `school` | Central High School | 8 | 0 | 74.226 | 16.696 |
| `S2_North_Academy` | `school` | North Bank Academy | 9 | 0 | 74.23 | 16.713 |

### Key Precomputed Benchmark Highlights (`use_crowding=1` MSA unless noted)

| Severity | `mode` | `gtfs_mode` | `crowd` | `repair_id` | Access % | Isolated | Avg Time | ER Time | Lit % | Step-Free % | Max Load |
|---:|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 0.0% | `combined` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 13.70m | 12.09m | 100.0% | 100.0% | 1.04 |
| 0.0% | `fastest_msa` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 12.51m | 11.68m | 92.4% | 78.8% | 0.88 |
| 0.0% | `combined` | `osm_bus_fallback` | 1 | `none` | 100.0% | 0 | 14.94m | 13.46m | 100.0% | 100.0% | 1.19 |
| 0.0% | `combined` | `road_only` | 1 | `none` | 100.0% | 0 | 16.77m | 15.40m | 100.0% | 100.0% | 1.65 |
| 0.0% | `naive_gps` | `road_only` | 0 | `none` | 100.0% | 0 | 9.26m | 8.51m | 89.7% | 74.1% | 1.11 |
| 10.3% | `combined` | `full_gtfs` | 1 | `L_North_Trunk_Arterial` | 100.0% | 0 | 14.23m | 12.40m | 100.0% | 100.0% | 1.04 |
| 10.3% | `combined` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 14.82m | 12.30m | 100.0% | 100.0% | 1.04 |
| 10.3% | `fastest_msa` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 13.57m | 12.30m | 91.2% | 88.1% | 0.94 |
| 10.3% | `combined` | `osm_bus_fallback` | 1 | `none` | 100.0% | 0 | 17.21m | 14.58m | 100.0% | 100.0% | 1.11 |
| 10.3% | `combined` | `road_only` | 1 | `none` | 100.0% | 0 | 19.97m | 17.20m | 100.0% | 100.0% | 1.65 |
| 10.3% | `naive_gps` | `road_only` | 0 | `none` | 100.0% | 0 | 9.61m | 8.82m | 93.1% | 93.9% | 1.65 |
| 27.6% | `combined` | `full_gtfs` | 1 | `B1_Central_Bridge` | 100.0% | 0 | 15.39m | 12.57m | 100.0% | 100.0% | 1.04 |
| 27.6% | `combined` | `full_gtfs` | 1 | `L_North_Trunk_Arterial` | 100.0% | 0 | 14.87m | 13.02m | 100.0% | 100.0% | 1.04 |
| 27.6% | `combined` | `full_gtfs` | 1 | `L_South_Underpass_5of5` | 100.0% | 0 | 15.58m | 13.54m | 100.0% | 100.0% | 1.04 |
| 27.6% | `combined` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 16.15m | 13.47m | 100.0% | 100.0% | 1.04 |
| 27.6% | `fastest_msa` | `full_gtfs` | 1 | `none` | 100.0% | 0 | 14.81m | 13.10m | 91.3% | 81.4% | 1.04 |
| 27.6% | `combined` | `osm_bus_fallback` | 1 | `none` | 100.0% | 0 | 20.86m | 17.05m | 100.0% | 100.0% | 1.09 |
| 27.6% | `combined` | `road_only` | 1 | `none` | 66.7% | 2 | 28.45m | 28.06m | 84.3% | 100.0% | 1.20 |
| 27.6% | `naive_gps` | `road_only` | 0 | `none` | 83.3% | 1 | 17.39m | 16.41m | 88.6% | 77.9% | 1.28 |
| 44.8% | `combined` | `full_gtfs` | 1 | `B4_SouthEast_Culvert` | 100.0% | 0 | 20.82m | 19.18m | 100.0% | 100.0% | 1.19 |
| 44.8% | `combined` | `full_gtfs` | 1 | `L_East_Hospital_Link` | 83.3% | 1 | 24.90m | 21.21m | 100.0% | 100.0% | 0.94 |
| 44.8% | `combined` | `full_gtfs` | 1 | `L_North_Trunk_Arterial` | 83.3% | 1 | 24.77m | 24.29m | 100.0% | 100.0% | 0.99 |
| 44.8% | `combined` | `full_gtfs` | 1 | `none` | 83.3% | 1 | 26.27m | 24.54m | 100.0% | 100.0% | 0.99 |
| 44.8% | `fastest_msa` | `full_gtfs` | 1 | `none` | 83.3% | 1 | 24.59m | 24.29m | 96.9% | 86.1% | 0.99 |
| 44.8% | `combined` | `osm_bus_fallback` | 1 | `none` | 83.3% | 1 | 34.84m | 31.64m | 100.0% | 100.0% | 1.22 |
| 44.8% | `combined` | `road_only` | 1 | `none` | 0.0% | 6 | 46.80m | 45.61m | 82.6% | 100.0% | 0.87 |
| 44.8% | `naive_gps` | `road_only` | 0 | `none` | 50.0% | 3 | 34.84m | 35.61m | 84.1% | 56.5% | 1.63 |

---

## 6. Automated Validation Status (`validate_bake.py` — Exit `0` on Both)

- **CSR ↔ SQLite parity:** `0` mismatches across all 14 edge fields (`u`, `v`, `corridor_idx`, `repair_idx`, `base_time_min`, `capacity`, `cut_threshold_pct`, `disruption_tier`, `static_caution`, `lit`, `step_free`, `is_road`, `feed_group`, `dynamic_gate`).
- **Dynamic 5-of-5 Gate sensitivity:** strictly positive on **all 4 tiers**:
  - Bengaluru (`C_770_Kanakapura_Road` / `B8_Kanakapura_Road_5of5`): uncrowded `Δt` = `{0.0: 0.123, 10.3: 0.123, 27.6: 0.118, 44.8: 0.118}` min; MSA `Δt` = `{0.0: +0.02, 10.3: +0.04, 27.6: +0.05, 44.8: +0.05}` min.
  - Synthetic (`S8_South_Underpass` / `L_South_Underpass_5of5`): uncrowded `Δt` = `{0.0: 1.0, 10.3: 1.556, 27.6: 1.422, 44.8: 0.894}` min.
- **Achieved road+bridge cut % at slider stops:**
  - Bengaluru: `0.0% → 0.0%`, `10.3% → 10.32%`, `27.6% → 27.9%`, `44.8% → 35.35%` (short of 44.8% honestly because elevated flyovers stay dry!).
  - Synthetic: `0.0% → 0.0%`, `10.3% → 13.04%`, `27.6% → 30.43%`, `44.8% → 52.17%`.
- **Crowding monotonicity (`crowd=1 >= crowd=0`):** `0` inversions on both cities.
- **Transit provenance honesty:** `0` fabricated `official_gis`/`osm_tag` labels on `GTFS_RIDE_*` / `GTFS_XFER_*`; all `169` `OSM_BUS_L*` links inherit real snapped road lighting (`48` unlit `official_gis`, `116` lit `official_gis`, `5` lit `osm_tag`).
- **Anchor hygiene (Bengaluru):** `0/20` wards on deg-1 nodes; `0/220` GTFS + `0/95` OSM bus stops truly stranded (all incident roads tier ≥ 3).
- **GeoJSON hygiene:** `0` zero-length 2-point loops; top-level string `id` on `100%` of features; byte-exact `.geojson.gz` parity.
- **Zero PII:** no user IDs, GPS traces, phone numbers, or emails stored anywhere.

---

## 7. Honest Known Limitations (Good for Slide 6 / Judges)

1. **`preset_sweeps.payload_json` stores KPI-only stubs** (`kpi_only: true`), not full `SimulateResponse` route polylines — live routes/steps are computed from `city_csr.bin` by the backend.
2. **Pure-Python 8-candidate live ROI re-rank** in `precompute_sweeps.py` takes `~2.33 s` on Bengaluru (single 4-iter MSA is **`220.8 ms`**, CSR cold load is **`2.34 ms`**). Backend `csr_solver.py` uses static pre-screen + cap-4 + warm-started 2-iter delta-MSA to hit `< 700 ms`.
3. **`step_free` coverage in OSM Bengaluru is sparse** (`step_osm_pct = 0.78%`), so most roads default to `step_source = 'highway_proxy'`. Lighting has strong official coverage (`official_gis` K-GIS streetlights on `11,605` road/bridge corridors).
4. **Bengaluru max flood cut reaches `35.35%`** of road+bridge corridors at the `44.8%` slider stop because elevated flyovers/bridges are intentionally protected from surface waterlogging.
5. **`max_edge_load_ratio` reaches `5.93`** on a few capped pedestrian contraflow segments (`cap <= 120`), bounded cleanly by the BPR `ratio <= 2.5` multiplier cap.
6. **`PRCSR001` is intentionally verbose (`53.99 B/edge`)** to stay frozen for Round 2; lossless `PRCSR002` (`18.99 B/edge`, `-64.82%`) is ready in `app/baker/csr_compact.py` for post-Round-2.

---

## 8. Team Handoff Checklist

- **Atharva (`app/backend/`):**
  - Confirm `AttrSource` enum choice: live v5 data uses **`assumed_transit`** (say if you want `transit_proxy` instead, or map/accept `assumed_transit` directly).
  - Align `csr_solver.py` dark penalty (`4.0 * bt` split-invariant across both cities) and keep `PRCSR001` frozen.
  - Serve `base_map.geojson` with `GZipMiddleware` (transfers at **`313.25 KB`** for Bengaluru!).
- **Tanishka & Maahi (`app/frontend/`):**
  - Sync `app/frontend/public/data/` from `pathrakshak_v5_beta_bundle.zip` (`synthetic_pilot/` + `bengaluru/` + `cities_manifest.json`).
  - Use `promoteId` + `setFeatureState` in `MapCanvas.tsx` (top-level `id` strings are ready on 100% of features) and a separate tiny GeoJSON source for active/naive routes.
  - Allow `15000 ms` timeout on `/api/base-map`, `8000 ms` on `/api/simulate`.
  - Treat omitted `CorridorProperties` keys (`cut_rank_pct`, `static_caution_tier`, `repair_id`, `dynamic_gate_tag`, `default_fault_type`) as optional.
  - Resolve active dynamic gate / dark street / top repair dynamically from loaded city corridors (`dynamic_gate_tag != null`), never hardcoded `S8`/`S9`/`B4`.
  - Render honest `AttrSource` badges (`official_gis` → *Verified Official GIS*, `osm_tag` → *Verified OSM*, `assumed_transit` → *Transit proxy*, `highway_proxy` → *Unverified proxy*).
