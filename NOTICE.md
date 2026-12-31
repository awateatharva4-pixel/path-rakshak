# Third-Party Notices, Data Attributions & Simulation Disclaimer

**Project:** Path Rakshak (`SC-1`) — Resilient Urban Mobility Engine  
**Team:** Team Shadow · KIT's College of Engineering, Kolhapur (MH)  
**Event:** INCURSION 2027 · Track 5 (Survival City) · Problem Statement `SC-1`

---

## 1. Software License (MIT)

The source code authored by Team Shadow in this repository is licensed under the **MIT License**. See [LICENSE](LICENSE) for the full text.

> Copyright (c) 2026 Team Shadow — KIT's College of Engineering, Kolhapur

Third-party libraries and external geospatial/transit datasets retain their respective licenses listed below.

---

## 2. Geospatial & Public Transit Data Attributions

### OpenStreetMap (ODbL 1.0)
- **Attribution:** `© OpenStreetMap contributors`
- **License:** Open Database License **ODbL 1.0** — <https://www.openstreetmap.org/copyright> and <https://opendatacommons.org/licenses/odbl/1-0/>
- **Usage:** Road, bridge, underpass, footpath, POI, and fallback bus-stop base geometry baked offline into `app/data/bengaluru/` (`14,376` corridors, `28,169` directed edges, `10,510` nodes; contracted from `313,980` raw source edges in central Bengaluru bbox `[77.515, 12.905, 77.645, 13.015]`).
- **Derived Databases Note:** Baked graph artifacts (`city_graph.sqlite`, `city_csr.bin`, `base_map.geojson`, `base_map.geojson.gz`) combine OpenStreetMap base ways with public reference layers; any redistribution of derived road geometry remains subject to ODbL 1.0 attribution and share-alike terms where applicable.

### Karnataka Geographic Information System (K-GIS)
- **Source:** Karnataka Geographic Information System (K-GIS), Government of Karnataka public GIS portal reference layers (zero-auth public data).
- **Usage:** Offline reference matching for Bengaluru municipal streetlight inventory (`lit_source='official_gis'`), flood-vulnerable/low-lying point indicators (`329` points), stormwater drain (SWD) reference geometry (`1,033` drains), and administrative ward polygon clustering (`20` demand zones). Raw bulk pole dumps remain offline outside the repository and runtime container.

### BMTC & Namma Metro GTFS Schedules
- **Sources:** Public General Transit Feed Specification (GTFS) stop and schedule reference feeds for Bengaluru Metropolitan Transport Corporation (BMTC) and Namma Metro (BMRCL).
- **Usage:** Offline transit-graph integration (`220` GTFS stops, `1,088` `gtfs_ride` edges; plus `95` OSM `bus_stop` fallback nodes and `338` `bus_ride` edges) used strictly for deterministic resilience modeling. No live vehicle-location, arrival, or dispatch APIs are connected.

### Per-Corridor Provenance Honesty Tags
Every corridor in the baked bundles and UI exposes `lit_source` and `step_source` tags:
- `official_gis` — matched to K-GIS municipal reference layers
- `osm_tag` — explicitly tagged in OpenStreetMap
- `highway_proxy` — inferred default when official GIS and OSM tags are absent (disclosed as proxy)
- `assumed_transit` — transit-link assumption where street-level attributes do not apply

---

## 3. Open-Source Software Credits

| Layer | Library / Package | License |
| --- | --- | --- |
| Map Rendering | `maplibre-gl` (`^4.7.1`) | BSD-3-Clause |
| UI Framework | `react` (`^18.3.1`), `react-dom` (`^18.3.1`) | MIT |
| Client Routing | `react-router-dom` (`^6.28.0`) | MIT |
| Icons | `lucide-react` (`^0.468.0`) | ISC |
| Frontend Build & Types | `vite` (`^6.0.3`), `typescript` (`^5.6.3`) | MIT / Apache-2.0 |
| Backend API Framework | `fastapi` (`>=0.115,<1.0`) | MIT |
| Schema Validation | `pydantic` (`>=2.7,<3.0`) | MIT |
| ASGI Server | `uvicorn` (`>=0.30,<1.0`, optional Linux `uvloop`/`httptools` extras) | BSD-3-Clause |
| Offline Baker *(Dev-Only; excluded from runtime image)* | `numpy` (`>=1.26.0`), `scipy` (`>=1.11.0`) | BSD-3-Clause |

---

## 4. `0 B` PII & Simulated Overlays Notice

Path Rakshak is built for hackathon demonstration, civic resilience planning, and transparent evaluation with **zero live municipal, emergency, or personal-data risk**:

- **`0 B` Persistent PII:** No user accounts, logins, names, emails, phone numbers, device IDs, tracking cookies, or background GPS location histories are collected or persisted anywhere in the backend, database, or browser storage.
- **Ephemeral Quorum Guard:** Community fault confirmations in `QuorumGuard` reside strictly in process RAM (resetting cleanly on container restart or spin-down). Confirmation tokens are hashed with a per-process salted SHA-256 nonce; raw nonces are never stored or logged.
- **Note Scrubber Caveat:** User-entered fault report notes pass through NFKC normalization, zero-width character stripping, and regex PII screening (returning HTTP `400` on detected emails/phones). As with any regex filter, novel obfuscated free text cannot be guaranteed 100% caught — users are instructed never to enter personal information, and notes are never written to disk.
- **Explicitly `SIMULATED` Operational Overlays:** All tactical and dispatch-like cues displayed in the UI are **simulated approximations** — Path Rakshak performs **zero** live traffic-signal, transit, police, or hospital control:
  1. **Simulated Flood Severity:** Deterministic percentage-cut disruption tiers (`0%–45%` / `44.8%` preset sweeps) applied to baked road/underpass vulnerability profiles, **not** live rainfall, IMD, or IoT water-level sensor feeds.
  2. **Simulated Patrol `#A9F2`:** Illustrative police-visibility cue paired with Safe-Lit routing mode; **not** a live law-enforcement unit, badge, or dispatch location.
  3. **Simulated ER Pre-Alert:** Illustrative hospital triage ETA comparison card shown alongside Nearest-ER SOS routing; transmits **no** alerts to real hospitals or ambulance services.
  4. **Simulated Repair ROI:** Ranked Top-3 planning-queue intervention estimates derived from counterfactual CSR graph re-solves; **not** live municipal work orders or engineering cost certifications.

---

## 5. AI-Assisted Development Disclosure

Portions of boilerplate scaffolding, documentation drafting, test authoring, and targeted code reviews were assisted by AI coding tools under direct human architectural direction, verification, and testing by Team Shadow. Runtime benchmarks, API contracts, and bundled graph metrics are reproduced from deterministic execution against this repository.
