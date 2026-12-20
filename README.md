# Path Rakshak (`SC-1`) — Resilient Urban Mobility Engine

**Team Shadow** · KIT's College of Engineering, Kolhapur (MH)  
**INCURSION 2027 · Track 5 (Survival City) · `SC-1`:** *Resilient Urban Mobility: Maintaining Transportation Connectivity During Infrastructure Failures*

- **Team & Roles:**
  - **Atharva Awate (`Alpha`)** — Backend Core Solver (`app/backend/`), FastAPI Glue, Tests (`app/tests/`), Render Deploy
  - **Venkatesh Pai (`Beta`)** — Database & Offline Map Baker (`app/baker/`), Baked City Bundles (`app/data/`)
  - **Maahi Kabra** & **Tanishka Jadhav** — Frontend UI (`app/frontend/`: React + TypeScript + Vite + MapLibre GL JS)

---

## Quick Start (Backend — Local)

**Requirements:** Python `3.12+` (zero heavy GIS libraries — only `fastapi`, `pydantic`, `uvicorn`).

```powershell
python -m pip install -r app/backend/requirements.txt
python -m uvicorn app.backend.main:app --host 127.0.0.1 --port 8000 --workers 1
```

- Health Check: `http://127.0.0.1:8000/health` (alias: `/api/health`)
- OpenAPI Docs: `http://127.0.0.1:8000/docs`
- Contract SSOT: [API_CONTRACT.md](API_CONTRACT.md) · [openapi.json](app/backend/contracts/openapi.json) · [api.generated.ts](app/backend/contracts/api.generated.ts)

### Run Automated Tests (`31/31` stdlib `unittest`)
```powershell
python -m unittest discover -s app/tests -v
```

### Offline Docker Fallback (24H Grand Finale)
```bash
docker build -f app/Dockerfile -t path-rakshak-api app
docker run --rm -p 8000:8000 path-rakshak-api
```

### Render Free Tier Deploy
Auto-configured via repo-root [render.yaml](render.yaml) (`rootDir: app`, `--workers 1`, `uvloop`, `httptools`, `healthCheckPath: /health`). Set `PR_CORS_ORIGINS` to your deployed frontend origin(s) without trailing slashes.

---

## Key Engineering Highlights
- **Pure-Python CSR Solver (`PRCSR001`):** Zero `numpy`/`pandas`/`osmnx`/`geopandas` in runtime (`~52–56 MB` RSS cold, `<< 512 MB` Render Free Tier). Exact `0.00` delta parity verified across `107/107` `synthetic_pilot` and `106/106` `bengaluru` `preset_sweeps`.
- **Zero-RAM GeoJSON Streaming:** Pre-compressed `base_map.geojson.gz` (`320,768 B` wire for `14,376` Bengaluru corridors, `14,451` features) served via `FileResponse` with `Content-Encoding: gzip`, `Vary: Accept-Encoding`, and `-gz`/`-raw` ETags (`304 Not Modified`, zero double-gzip).
- **Zero-PII 5-Confirm Ephemeral Fault Guard (`0B PII`):** Salted SHA-256 per-process nonce hashing (raw nonces never stored), NFKC zero-width anti-bypass PII scrubber rejecting email/phone notes with HTTP `400`, RAM-only state, zero disk writes.
- **Explicit `SIMULATED` Operational Overlays:** `#A9F2` Police Patrol visibility cue, ER Pre-Alert triage, and Planning Queue Top-3 Repair ROI are clearly labeled `SIMULATED`.

---

## Peer-Reviewed Foundations & Honest Disclosures
See [RESEARCH_BRIEF_BACKEND.md](RESEARCH_BRIEF_BACKEND.md) for full derivations and parameter notes:
- **Boeing, G., & Ha, J. (2024).** *Resilient by design: Simulating street network disruptions across every urban area in the world.* *Transportation Research Part A*, 182, 104016. DOI: `10.1016/j.tra.2024.104016` (`arXiv:2403.10636`).
- **Liu, H. X., He, X., & He, B. (2009).** *Method of Successive Weighted Averages (MSWA) and Self-Regulated Averaging Schemes for Solving Stochastic User Equilibrium Problem.* *Networks and Spatial Economics*, 9(4), 485–503. DOI: `10.1007/s11067-007-9023-x`.
- **Dubey, S., Bailey, A., & Lee, J. (2025).** *Women's perceived safety in public places and public transport.* *Cities*, 156, 105534. DOI: `10.1016/j.cities.2024.105534`.
- **Boyce, D., Ralevic-Dekic, B., & Bar-Gera, H. (2004).** *Convergence of Traffic Assignments: How Much is Enough?* *Journal of Transportation Engineering*, 130(1), 49–55. DOI: `10.1061/(ASCE)0733-947X(2004)130:1(49)`.
- **Wardrop, J. G. (1952).** *Some Theoretical Aspects of Road Traffic Research.* *Proceedings of the Institution of Civil Engineers*, 1(3), 325–362. DOI: `10.1680/ipeds.1952.11259`.

### Data Provenance & Disclosures
- **`synthetic_pilot`:** Controlled 6-ward, 49-corridor synthetic dendritic network.
- **`bengaluru`:** Baked from OpenStreetMap + BMTC/Namma Metro GTFS + zero-auth K-GIS streetlights (`official_gis` / `osm_tag` / `highway_proxy` / `assumed_transit` tags preserved honestly).
- **Heuristic surrogates:** Quadratic peak-window BPR (`alpha=0.90` road/bridge, `0.45` transit, `beta=2.0`), split-invariant darkness penalty (`4.0 * bt`), and 4-iter equilibrium MSA (`rgap ≈ 0.037–0.047` on Bengaluru).
