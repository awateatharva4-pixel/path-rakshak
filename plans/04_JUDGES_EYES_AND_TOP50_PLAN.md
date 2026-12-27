# Plan 4 of 4: Judges' Eyes, Real Engineering Integrity & Top-50 Submission Strategy

> **Project:** Path Rakshak — `INCURSION 2027`, Track 5 (`SC-1`: Survival City)  
> **Team:** Team Shadow (`Atharva Awate` · `Venkatesh Pai` · `Maahi Kabra` · `Tanishka Jadhav`) — *KIT's College of Engineering, Kolhapur (MH)*  
> **Target Deadline:** **`31 December 2026, 11:59 PM IST`** (**Internal Hard Submit Cutoff: `31 Dec 2026, 06:00 PM IST` — T-6h buffer**)  
> **Rubric Focus:** Full `100%` Round 2 Evaluation + Submission Integrity + Zero-"Vibe-Coder" Positioning  
> **Portability Guarantee:** 100% self-contained ("any-PC executable"). Any Antigravity agent on any Windows/macOS/Linux laptop with a clone of this repository can execute every step below with zero missing context.  
> **Status:** PLANNING BLUEPRINT ONLY — zero edits were made to `app/`, `docs/`, `README.md`, `render.yaml`, or any source file.

> [!CAUTION]
> **T-0 URGENT PORTAL BLOCKER (`25 Dec` vs. `31 Dec` Mismatch):**  
> [INCURSION_2027_OFFICIAL_GUIDELINES.md](file:///e:/atharva/INCURSION_2027/INCURSION_2027_OFFICIAL_GUIDELINES.md#L14-L18) records Round 2 closing **`25 Dec 2026, 10:00 PM IST`** (with body text noting `12:00 PM IST`), whereas Plans `01–04` operate against **`31 Dec 2026, 11:59 PM IST`** (extended deadline per Team Shadow). **Before starting any sprint work tonight (`27 Dec 2026`), Team Leader Atharva MUST log into live Unstop listing `1806016`, verify the active countdown timer & open submission slot, and save a timestamped screenshot.**

---

## Table of Contents

1. [Context Capsule & Round 2 Judging Rubric (`100%` Weight Map)](#1-context-capsule--round-2-judging-rubric-100-weight-map)
2. [The "Anti-Vibe-Coder" Integrity Audit (`file:line` Verified)](#2-the-anti-vibe-coder-integrity-audit-fileline-verified)
3. [Top 12 Brutal Judge Attack Questions + Bulletproof 20-Second Answers](#3-top-12-brutal-judge-attack-questions--bulletproof-20-second-answers)
4. [Shot-by-Shot Demo Video Production Blueprint (`3:45` Target, `<= 4:30` Max)](#4-shot-by-shot-demo-video-production-blueprint-345-target--430-max)
5. [Ready-to-Paste Unstop Submission Copy & Compliance Matrix (`Guidelines 01–05`)](#5-ready-to-paste-unstop-submission-copy--compliance-matrix-guidelines-0105)
6. [Exact Agentic Execution Team Design & Cold-Judge Simulator Gate](#6-exact-agentic-execution-team-design--cold-judge-simulator-gate)
7. [BIG Visual Mermaid Diagrams (Hierarchy, Execution DAG & Judge Attention Arc)](#7-big-visual-mermaid-diagrams-hierarchy-execution-dag--judge-attention-arc)
8. [Step-by-Step Portable Execution Roadmap (Any-PC Instructions)](#8-step-by-step-portable-execution-roadmap-any-pc-instructions)
9. [Copy-Paste Execution Prompt (Any-PC Ready)](#9-copy-paste-execution-prompt-any-pc-ready)
10. [Anti-Hype / Anti-Disqualification "Do NOT Do" List & Failure Contingencies](#10-anti-hype--anti-disqualification-do-not-do-list--failure-contingencies)
11. [Lead Planner Synthesis & Conflict Debate Log](#11-lead-planner-synthesis--conflict-debate-log)

---

## 1. Context Capsule & Round 2 Judging Rubric (`100%` Weight Map)

### 1.1 Verified Repo & Execution Context (Checked `27 Dec 2026, 22:39 IST`)
- **Repository:** `https://github.com/awateatharva4-pixel/path-rakshak.git` (**currently `PRIVATE`** — flip to `PUBLIC` ONLY on Dec 31 morning after `gitleaks` exits `0`!).
- **Current Git State:** Branch `main` at `39cab9c`; secondary remote branch `origin/docs/db-v5`; **`42+` uncommitted WIP entries** (33 `M`, 3 `R` → `docs/archive/`, untracked `LICENSE`, `app/frontend/.env.example`, `app/frontend/src/vite-env.d.ts`, `docs/PathRakshak_Database_Clean_Summary_Venkatesh.md`, `docs/audit_v5_team2_scorecard.md`, `plans/`).
- **Verified Live SPA Routes (`app/frontend/src/App.tsx:72-81`):** `/`, `/console`, `/reports`, `/safety`, `/planner`, `/benchmarks`, `/settings`. *(Note: `/sos` does **NOT** exist — Nearest-ER SOS is triggered via `/console?sos=1`.)*
- **Verified Runtime Stack:**
  - Backend (`app/backend/requirements.txt:1-4`): 4 lines only — `fastapi`, `pydantic`, `uvicorn` (`uvloop`/`httptools` on Linux). **Zero** `numpy`/`scipy`/`pandas`/`osmnx`/`geopandas`/`shapely` in production.
  - Baker (`app/baker/requirements_baker.txt`): dev-only `numpy`, `scipy` (never shipped in `app/Dockerfile`).
  - Frontend (`app/frontend/package.json`): `react 18.3.1`, `react-dom 18.3.1`, `react-router-dom 6.30.6`, `maplibre-gl 4.7.1`, `lucide-react 0.468.0` (dev: `typescript`, `vite`).
  - Tests: **`35/35` passing** (`python -m unittest discover -s app/tests -v`), **`213/213` exact `0.00`-delta CSR parity** (`107` pilot + `106` Bengaluru).
- **Wave Sequence & Zero Collision Contract:**
  - **`Plan 1`** ([01_CODE_QUALITY_AND_GITHUB_PLAN.md](file:///e:/atharva/INCURSION_2027/plans/01_CODE_QUALITY_AND_GITHUB_PLAN.md)): CI, Ruff/ESLint, `.editorconfig`, `pyproject.toml`, P1 `assert`/`except` fixes, `gitleaks`, repo cleanup → tag `plan1-complete-green`.
  - **`Plan 2`** ([02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md](file:///e:/atharva/INCURSION_2027/plans/02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md)): `"Break the Road. Watch the Rescue."` hero hook, plain-language copy, mobile polish, **plus 3-line P0 OSM corner `AttributionControl` ticket in `MapCanvas.tsx`** → tag `plan2-complete-green`.
  - **`Plan 3`** ([03_INSTANT_BACKEND_AND_SCOPE_PLAN.md](file:///e:/atharva/INCURSION_2027/plans/03_INSTANT_BACKEND_AND_SCOPE_PLAN.md)): Byte caching, `?sparse=1`, startup 50k bench disable, P0 live-demo trap fixes, rate limiter, Render Free Tier deploy → tag `plan3-complete-green` (**APP CODE FREEZE**).
  - **`Plan 4` (This Blueprint):** Compliance, `NOTICE.md`, `LIMITATIONS_AND_DATA_SOURCES.md`, `DEMO_SCRIPT.md`, `JUDGE_QA.md`, video recording/dual-upload, final `README.md` URL fill, clean incognito clone test, Cold-Judge Simulator gate, public flip & Unstop submit (**ZERO edits** to `app/backend/`, `app/frontend/src/`, `app/data/`, `app/baker/`, `app/tests/`, `render.yaml`, or `.github/`!).
- **Grand Finale Anchor:** Round 3 (`24H Offline`) = **`30 Jan 2027, 09:00 AM → 31 Jan 2027, 09:00 AM IST`**, Dr. D. Y. Patil Institute of Technology, Pimpri, Pune (**Top 50 shortlisted teams only**, `₹899`/team; announced `6 Jan 2027` per guidelines extract).

### 1.2 Round 2 Judging Rubric (`100%` Weight Map — Brutally Honest, Zero Inflation)
Weights verified verbatim from [INCURSION_2027_OFFICIAL_GUIDELINES.md](file:///e:/atharva/INCURSION_2027/INCURSION_2027_OFFICIAL_GUIDELINES.md#L61-L62):

| Evaluation Criterion (Weight) | **NOW** (`27 Dec 2026`) | **After Plans `1 → 2 → 3`** | **After Plan `4`** *(Honest Target)* | Brutally Honest Deduction Drivers (`NOW`) & Realistic Ceiling Notes |
| :--- | :---: | :---: | :---: | :--- |
| **Working Prototype & Functionality (`25%`)** | **`16.0 / 25`** (`64%`) | **`20.5 / 25`** (`82%`) | **`22.0 / 25`** (`88%`) | `[PASTE_...]` dead links in `README.md:15-17` (instant triage penalty); 3 P0 demo traps (`Preview Repair` unmount, `setCityId` stale `baseMap` 404, `custom_od` null dest 404); fabricated `0.85×` load ratio; fake landing inputs; mock-vs-live quorum drift. |
| **Technical Implementation & Code Quality (`20%`)** | **`13.0 / 20`** (`65%`) | **`16.5 / 20`** (`82.5%`) | **`17.0 / 20`** (`85%`) | Strong core (`PRCSR001`, `35/35`, `213/213`, NFKC scrubber, 4-line `requirements.txt`), **docked** for 42 uncommitted files, zero CI/`pyproject.toml`/ESLint/`.editorconfig`, 4 prod `assert`s, silent `except Exception`, 1,658-L monolith, double `splitBaseGeoJson`, 5xx→mock swallowing, hardcoded `e:\atharva\...`. |
| **System Architecture & Scalability (`20%`)** | **`14.0 / 20`** (`70%`) | **`16.5 / 20`** (`82.5%`) | **`17.0 / 20`** (`85%`) | Clean baker/runtime split & `320,768 B` `.geojson.gz`, **docked** for `982.1 ms` `/api/base-map`, `3.47 MB` raw / `166,968 B` gz9 `/api/simulate` + `131.8 ms` wasted cache-hit serialization, `193.3 MB` peak RSS vs `<25 MB`/`~52–72 MB` claims, dead `fetch_preset_sweep` (`kpi_only`), startup 50k bench fighting `0.1 CPU`, no rate limiter, single-worker RAM-only state. |
| **Innovation & Originality (`15%`)** | **`11.5 / 15`** (`77%`) | **`12.5 / 15`** (`83%`) | **`13.0 / 15`** (`87%`) | Genuine differentiation (road+GTFS+BPR+split-invariant `4.0 * bt` dark+step-free+ROI+zero-PII quorum+honest provenance), but underlying algorithms are established heuristics — not novel optimization theory. Static SVG hero currently hides your hook. |
| **Problem Relevance & Impact (`10%`)** | **`8.0 / 10`** (`80%`) | **`8.5 / 10`** (`85%`) | **`9.0 / 10`** (`90%`) | Hits all 4 `HUNT FOR` pillars + all 3 Bonus items. Docked for Round 1 `Pune` → Round 2 `Bengaluru` switch (`pune` unbaked), `0.78%` raw OSM `step_free` coverage, and `35.35%` realized road+bridge cut at the `44.8%` slider stop. |
| **Feasibility & Practical Application (`10%`)** | **`7.0 / 10`** (`70%`) | **`7.5 / 10`** (`75%`) | **`8.0 / 10`** (`80%`) | Unified offline Docker is gold for 24H finale (`DYPIT Pimpri`). Docked for Render `15 min` spin-down / `20–60s+` cold start, `PR_ALLOW_DEMO_BURST="1"` demo switch, RAM-only quorum volatility, uncalibrated BPR surrogates, and no municipal pilot. |
| **TOTAL (`100%`)** | **`69.5 / 100`** | **`82.0 / 100`** | **`86.0 / 100`** *(stretch `88–92` w/ perfection)* | **NOW:** Risky / bubble (incomplete submission vibes). **Plans 1→3:** Solid Top-50 contender. **Plan 4:** Top 15–25 caliber. *Why not fake `98/100`?* Honest national judges cap static-data / heuristic-BPR / single-pod student prototypes around **`86–88/100`** — claiming perfection triggers suspicion! |

### 1.3 Core Editorial Rule: What to Fix Silently vs. What to Show Proudly
| **HIDE / FIX SILENTLY** *(Carelessness, NOT Honesty)* | **SHOW PROUDLY** *(Your Single Biggest Credibility Weapon!)* |
| :--- | :--- |
| `[PASTE_...]` dead links, 42 uncommitted files, missing CI badge, deprecated `app/render.yaml`, hardcoded `e:\atharva\...`, fabricated `0.85×` fallback (`EdgeClickPopover.tsx:69`), P0 UI traps, `ERROR: PR_CORS_ORIGINS` log noise, CRLF/LF churn. | `0.78%` raw OSM `step_free` coverage (`highway_proxy`), `35.35%` realized Bengaluru cut (elevated flyovers shielded!), `relative_gap ≈ 0.037–0.047` approximate equilibrium, measured boot/peak RSS (`49.02 MB` / `193.3 MB` pre-Plan-3), Round 1 → Round 2 reconciliation table, `SIMULATED` badges, `classic` (`1/k`) default vs `mswa` opt-in, `PR_ALLOW_DEMO_BURST="1"` demo switch! |

---

## 2. The "Anti-Vibe-Coder" Integrity Audit (`file:line` Verified)

> Every single claim shift, code smell, and data nuance below was verified directly on disk across `SC1_PPT_CONTENT_DRAFT.md`, `pilot_sim.py`, `README.md`, `app/backend/`, `app/frontend/src/`, `render.yaml`, and `plans/01..03`.

### 2.1 Claim-vs-Code Reconciliation (`Round 1 PPT → Round 2 v5 → Plan 3 Measured Reality`)

| # | Metric / Claim | Round 1 PPT (`pilot_sim.py`) | Round 2 `v5` (`README.md`) | Actual Code / Measured Reality (`27 Dec 2026`) | Exact Truthful Wording to Ship |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | **Process RSS Memory** | `<25 MB` (`24.04 MB` standalone solver script; `SC1_PPT_CONTENT_DRAFT.md:15,154,189,191`) | `~52–72 MB` full FastAPI server (`README.md:205,286`) | **`49.02 MB` boot**, climbing to **`193.3 MB` peak** (`win32_WorkingSetSize`) on 13-call Bengaluru sweep pre-Plan-3 (`plans/03:62,84`) | Quote **measured boot + peak RSS** post-Plan-3 (e.g., *"49 MB boot, peak X MB during full Bengaluru sweep — safely under Render's 512 MB cap"*). |
| 2 | **50k CSR Speed Target** | `<250 ms` / `66.2 ms` mean, `147.26 ms` p95 (`SC1_PPT_CONTENT_DRAFT.md:15,77,155,191`) | Same narrative referenced | `benchmark_50k_csr_ms` (`csr_solver.py:1563-1600`) tests a **synthetic mod-arithmetic ring graph**, NOT a planar road map! Real Bengaluru cold `/api/simulate` = **`1,385.9 ms` local** (`~2.5–6+ s` on Render `0.1 CPU`, `plans/03:62,76`). | Quote **real Bengaluru cold & warm latencies** (plus pre-serialized byte cache / `?sparse=1` post-Plan-3) and disable startup synthetic 50k bench (`PR_STARTUP_BENCHMARK=0`). |
| 3 | **`MSWA d=1` vs `classic` (`1/k`)** | `MSA load balance` | Mermaid & Unstop blurb advertise **`MSWA d=1`** (`README.md:54,286`) | **`csr_solver.py:720,731-732` defaults to `step_schedule="classic"` (`1/k`)!** `main.py` never passes `"mswa"` (`plans/03:116`). | Change `README.md:54,286` & Unstop copy to **`classic (1/k) MSA default`** *(note: `mswa` exists as optional solver parameter, inactive in prod to preserve `213/213` parity)*. |
| 4 | **`relative_gap` Equilibrium** | Not mentioned | `README.md:226` discloses `≈ 0.037–0.047` | Computed in `csr_solver.py:803,863-878,1074`, **silently dropped** before `SimulateResponse` (`models.py:238-271,410-427`; `main.py:831-894`)! | Expose `relative_gap` in `/api/simulate` / `/benchmarks` (Plan 3) so judges can inspect approximation error live! |
| 5 | **`preset_cache` vs `kpi_only` DB** | Precomputed city sweeps | `README.md:231` discloses `kpi_only: true` | `data_store.py:597-615` (`fetch_preset_sweep`) rejects `kpi_only` (`:613`) and is **never imported in `main.py`**! `SimSource = "preset_cache"` (`models.py:21`) is dead code until Plan 3 sidecars. | Either land Plan 3's pre-serialized byte cache / sidecars, or state plainly: *"preset sweeps store KPI-only stubs; live routes solve from `city_csr.bin` (with byte caching)."* |
| 6 | **`0B PII` Wording Precision** | `0 persistent IDs` (`SC1_PPT_CONTENT_DRAFT.md:14,87,158`) | `0 B persistent PII` (`README.md:238-240`) | `models.py:60,85,109,123,427` hardcode `pii_stored_bytes: 0`. `quorum_guard.py:24-86` keeps **salted SHA-256 hashes + 80-char notes in RAM**; NFKC+regex cannot catch all obfuscation; **Render's proxy/HTTP stack transiently handles client IPs**. | Always say **`"0 B app-persisted PII"`** (never imply network-level anonymity or 100% magical regex perfection!). |
| 7 | **`official_gis` vs `highway_proxy`** | Missing tags marked `"Unverified"` (`SC1_PPT_CONTENT_DRAFT.md:164`) | `100.0%` step-free headline (`README.md:157,187,286`) | Raw Bengaluru OSM has only **`4.48%` `lit`** and **`0.78%` `step_free`** (`README.md:215,227`)! K-GIS upgraded `lit` (`official_gis`); **`step_free` stays 99%+ `highway_proxy`!** | Never print Bengaluru `"100.0% step-free"` naked — **always pair** with `"(0.78% explicit OSM; rest highway_proxy)"`! |
| 8 | **Bengaluru `12,042` vs `14,376` & `313 KB` vs `320,768 B`** | N/A | `README.md:216` ambiguously writes *"`12,042` total corridors"*; `README.md:45,286` say `313 KB` while `:157` says `320,768 B`. | Per `Clean Summary:144-157`, **`12,042`** is **K-GIS-lit corridors** (`11,605` road/bridge + `437` bus) **out of `14,376` total corridors**! And `320,768 B = 313.25 KiB = 320.8 KB` (`18.45×` gzip)! | Fix `README.md:216` wording and always write **`320,768 B (~313 KiB / ~321 KB gzipped)`**. |
| 9 | **`44.8%` Slider vs `35.35%` Realized Cut** | `44.8%` cut (`synthetic_pilot`) | Footnote at `README.md:192` | On Bengaluru, elevated flyovers/bridges are shielded from surface waterlogging → realized road+bridge cut is **`35.35%`**. | Surface `35.35% realized surface cut (flyovers shielded)` right beside the slider KPI! |
| 10 | **`Pune` Narrative vs `Bengaluru` Baked** | Pune/Maharashtra (`5.14%` ER penalty; `SC1_PPT_CONTENT_DRAFT.md:56,60,229`) | `README.md:229` notes `pune`/`kolhapur` unbaked | `app/data/cities_manifest.json:1-35` bakes **only `synthetic_pilot` & `bengaluru`** (`app/baker/config_cities.json:21-38` are config stubs). | State upfront: *"Bengaluru chosen for Round 2 because K-GIS provides 548,857 real streetlight poles + GTFS; Pune/Kolhapur queued for 24H finale."* |
| 11 | **Round 1 `naive_gps` & Dark Penalty Shift** | `41.46m` avg · `45.42m` ER · `77.5%` lit (`3.0*bt + 15.0` min, uncapped BPR; `pilot_sim.py:258-276`) | **`34.84m` avg · `35.61m` ER · `84.1%` lit** (`4.0 * bt`, `MAX_BPR_RATIO=2.5`; `README.md:202`) | `combined` @ `44.8%` matches Round 1 **100% identically** (`83.3% · 26.27m · 24.54m ER · 100% lit/step · 0.99×`). | Keep the transparent Round 1 → Round 2 reconciliation table in `README.md` + `/benchmarks` + Unstop Limitations! |
| 12 | **`PR_ALLOW_DEMO_BURST="1"` Anti-Sybil Tension** | Optional 5-confirm guard | `README.md:146` documents env flag | `render.yaml:22-23`, `app/render.yaml:18-19`, `config.py:30-34`, `quorum_guard.py:208-209,246-251`: defaults to **`"1"`** in prod! Single caller sending `session_burst: 5` (allowed `le=10` in `models.py:94`) triggers `EDGE_BLOCK` via synthetic `{nonce_hash}:b:{seq}` entries. | Keep `"1"` for smooth 1-tab judge demo, **explicitly label** demo burst button & document `"0"` = strict anti-burst mode! |

### 2.2 Remaining Codebase & Repo "Vibe-Coder" Red Flags (Owned by Plans 1–3!)
| # | `file:line` | Confirmed Defect / Smell | Plan Owner |
| :-: | :--- | :--- | :--- |
| 13 | `README.md:15-17` | Literal `[PASTE_LIVE_RENDER_URL_HERE]`, `[PASTE_DEMO_VIDEO_URL_HERE]`, `[PASTE_GITHUB_REPO_URL_HERE]` | **Plan 4 (`P4-A2`)** |
| 14 | `git status --porcelain` | 42+ uncommitted WIP files; zero CI badge / `pyproject.toml` / ESLint / `.editorconfig` | **Plan 1** |
| 15 | `app/backend/main.py:650`; `csr_solver.py:1294,1420,1454`; `main.py:129-131`; `csr_solver.py:1554-1555` | 4 production `assert`s (stripped under `python -O`) + 2 silent `except Exception` blocks | **Plan 1** |
| 16 | `app/backend/csr_solver.py` (`1,658 L`), `main.py` (`965 L`), `app/render.yaml:1-19` | God-files + deprecated duplicate `app/render.yaml` | **Plan 1** (delete/keep sacred solver note) |
| 17 | `EdgeClickPopover.tsx:69,75`; `MapCanvas.tsx:592`; `AppContext.tsx:136-149`; `client.ts:418-464`; `LandingPage.tsx:96-149`; `InjectFaultModal.tsx:15-28,325` | Fabricated `0.85×` load fallback; Repair Preview unmounts its own Exit button; `setCityId` forgets `setBaseMap(null)` (404); 5xx→mock swallowing; fake hero text inputs; client regex hiding backend HTTP `400` demo! | **Plan 2 / Plan 3** |
| 18 | `README.md:79`; `API_CONTRACT.md:3`; `build_ppt.py:9-12,337`; `config.py:72-78`; `BenchmarksPage.tsx:44-63`; `Incursion2027_Track5_Survival_City.pdf` (`2.80 MB`) | Hardcoded `e:\atharva\...` paths; spurious `ERROR: PR_CORS_ORIGINS` log on single-origin Docker; missing table cols on `/benchmarks`; tracked organizer PDF & Round 1 `*.pptx`/`SC1_PPT_CONTENT_DRAFT.md` cluttering root | **Plan 1 / Plan 2 / Plan 3 / Plan 4 hygiene** |

---

## 3. Top 12 Brutal Judge Attack Questions + Bulletproof 20-Second Answers

*(Rehearse aloud — every answer uses ONLY verified facts, owns real trade-offs, and avoids defensive bluffing!)*

| # | Brutal Judge Attack | The Trap (DO NOT Fall In!) | Bulletproof 20-Second Honest Answer |
| :-: | :--- | :--- | :--- |
| **1** | **"Your `render.yaml` ships `PR_ALLOW_DEMO_BURST=1` and `models.py` allows `session_burst=10`. Doesn't that break anti-Sybil?"** | Claiming it's Sybil-proof in production. | *"You caught a real config flag: `PR_ALLOW_DEMO_BURST=1` is on solely so judges can test the 5-confirm flow in one tab. Setting it to `0` rejects `session_burst > 1` with HTTP `400` in `quorum_guard.py`. In production, real Sybil defense requires server-issued device attestations or neighborhood tokens — not client nonces."* |
| **2** | **"Round 1 pitched Pune floods & MEMS 108. Why is Pune unbaked and Bengaluru live?"** | Pretending Pune is ready. | *"Pune lacked a public streetlight pole GIS dataset comparable to Karnataka GIS's `548,857` Bengaluru poles plus BMTC/Namma Metro GTFS. Rather than fake Pune lighting, we proved our `PRCSR001` schema on real Bengaluru (`14,376` corridors, `official_gis` lighting). `config_cities.json` already reserves Pune for the 24H finale once organizer data drops."* |
| **3** | **"Why `alpha=0.90/0.45, beta=2.0, cap=2.5` instead of standard U.S. BPR (`0.15, beta=4`)?"** | Calling them calibrated Bengaluru regressions. | *"They are heuristic resilience surrogates, not loop-detector regressions. Standard `beta=4` explodes under sudden 45% bridge cuts without elastic demand. We cap `v/c` at `2.5` with quadratic BPR to preserve monotonic crowding spillover without unphysical 200-minute spikes, and disclose that explicitly in `README.md`."* |
| **4** | **"Why pure Python `heapq` instead of C++ / Rust / NetworkX?"** | Claiming Python beats C++. | *"Zero compiled or GIS deps lets our runtime install from 4 lines of `requirements.txt` and load `city_csr.bin` fast on a ₹0 Render `512 MB` container — zero `numpy`/`scipy`/`osmnx` bloat. For 28k edges, pure-Python `array` CSR handles custom OD in ~`220 ms` locally (`<15 ms` cached). At 500k+ edges, we'd swap just the hot loop to Rust/PyO3 behind the exact same `PRCSR001` contract."* |
| **5** | **"1,658 lines of solver + React + Docker from 1st-year students — how much was AI vibe-coded?"** | Saying *"zero AI"* OR *"AI wrote everything."* | *"We disclosed AI assistance directly under Guideline #05 — we used it for scaffolding, tests, and docs. Every math invariant is enforced by deterministic code we own and can walk you through live: our `213/213` exact `0.00`-delta parity suite, the split-invariant `4.0 * bt` dark-penalty fix replacing Round 1's `+15m` bug, and the `PRCSR001` binary header."* |
| **6** | **"Police `#A9F2`, ER pre-alert, flood slider — is ANY of this actually live?"** | Implying live municipal feeds exist. | *"No — `SC-1` says live feeds aren't required and Guideline #04 forbids live infra/PII. Our **road graph, K-GIS streetlights, flood hotspots, and GTFS** are real baked datasets; every **patrol cue, ER pre-alert, repair queue, and disruption slider** is deterministic simulation and labeled `SIMULATED` on screen."* |
| **7** | **"What about client IPs in Render logs or obfuscated phone numbers in fault notes?"** | Claiming *"100% impossible to leak PII."* | *"Our app persists `0 B` of PII on disk or DB: no accounts, cookies, GPS history, or DB writes from `QuorumGuard` — tokens are salted SHA-256 hashes in RAM. Notes pass NFKC + zero-width strip + regex (`HTTP 400`), though regex can't catch every creative obfuscation and reverse proxies handle IPs transiently. We tell users never to enter personal info."* |
| **8** | **"Render Free sleeps after 15 min and solves Bengaluru in 1.4 s local — what if 5 judges click at once?"** | Quoting the `<250 ms` PPT target. | *"On Render Free (`0.1 CPU`), wake-up takes `20–60 s` and uncached solves take several seconds. That's why we stream a `320,768 B` (`~313 KiB`) gzipped GeoJSON, add pre-serialized byte caching + `?sparse=1` (`~33 KB` gz), disable the startup 50k bench, add an IP-free rate limiter, and ship a 1-command offline Docker image."* |
| **9** | **"Google Maps already routes around closures and has wheelchair transit — why this?"** | Claiming Google Maps has no traffic. | *"Google optimizes one car's ETA with stale crisis truth — it doesn't jointly solve road+GTFS bridging under displaced crowding, weight night walking by `548,857` municipal K-GIS streetlight poles, enforce lit+step-free routing across city-wide sweeps, or rank which *one* culvert fix (`#1 B4_SouthEast_Culvert`) restores `83.3% → 100%` connectivity."* |
| **10** | **"You say `100.0%` step-free on Bengaluru when only `0.78%` of OSM edges have `step_free` tags. Isn't that misleading?"** | Defending `100%` as ground truth. | *"Fair hit — `0.78%` explicit OSM coverage means `99%+` of Bengaluru edges use `highway_proxy` (assuming paved roads without `steps`/`stairway` tags are passable). That's literally why every corridor stamps `highway_proxy` / `Best guess` instead of faking a green badge, and we never claim verified sidewalk audits."* |
| **11** | **"At the 24H Offline Finale (`30 Jan 2027, 09:00 AM @ DYPIT Pimpri`), Wi-Fi dies and we hand you a fresh Pune zip. Ready?"** | Relying on Render or CDN map tiles. | *"Our UI uses zero external tile CDNs, and `app/Dockerfile` serves both API and React SPA offline on `localhost:8000`. Honest caveat: `schema_adapter.py` is battle-tested on Bengaluru/GTFS zips right now, so we'll dry-run a fresh Pune OSM+GTFS bake *before* Jan 30 rather than debugging adapters at 2 AM."* |
| **12** | **"4 MSA iterations on Bengaluru — did it even converge to Wardrop equilibrium?"** | Saying *"yes, exact equilibrium."* | *"No — 4-iteration classic (`1/k`) MSA reaches **`relative_gap ≈ 0.037–0.047`**, NOT planning-grade `10⁻⁴` (Boyce et al., 2004). That math is already computed in `csr_solver.py:873`, and we're exposing it in the API/Benchmarks view so judges can see the speed-vs-precision trade-off directly."* |

---

## 4. Shot-by-Shot Demo Video Production Blueprint (`3:45` Target, `<= 4:30` Max)

- **Target Length:** **`3:45` (`225 s`, `~520` spoken words ≈ `139 WPM`)** — squarely inside Unstop's `3–5 min` window with a generous `45 s` cushion.
- **Voice & Audio:** Calm, humble, crisp human narration (no loud EDM, no spinning 3D intro, optional subtle ambient bed at `-28 to -32 dB` ducked under speech).
- **Hosting Strategy:** **PRIMARY = YouTube (`Unlisted`)** (zero login wall, no quota exceeded lock, adaptive 1080p streaming, timestamp chapters, `.srt` captions!). **BACKUP = Google Drive (`Anyone with the link can view`, `<100 MB` to skip virus-scan warning!)** + checksummed local copies on 2 team laptops.
- **Pre-Warming Rule:** Hit `<LIVE_RENDER_URL>/health` **2 minutes before pressing Record**. Record primary take against **live Render** (proves real deploy!). If Render stalls or errors, switch immediately to **local unified Docker** (`docker run --rm -p 8000:8000 path-rakshak`) and put one honest lower-third line: *"Recorded on identical local single-origin Docker image."*

| Shot | Time | Screen / Route | Exact Action / Click | Verbatim Plain-English Narration *(~135–145 WPM)* | On-Screen Proof Overlay / Badge | Fallback (Pre-Plan-2/3) |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Hook** | `0:00–0:22` (`22s`) | `/` (`LandingPage`) + citation lower-third | Hold calmly on `/` hero card (zero frantic scrolling). | *"In November 2024, three people died near Bareilly after GPS directed them off a flood-damaged bridge. Most maps assume the city is intact. When floods close roads, they send everyone onto the same dark, jammed detours. So we built Path Rakshak: break the road, watch the rescue."* (`47w`) | `INCURSION 2027 · Track 5 · SC-1`<br>`Source: The Hindu / ThePrint (Nov 2024) · Boeing & Ha (2024)` | Hero runs `0 ms` from baked snapshot (works even while Render wakes!). Pre-Plan-2: start on `/console` @ `44.8%`. |
| **2. Team & 5s Hook** | `0:22–0:42` (`20s`) | `/` interactive toggle | Click **`Normal GPS`** → wait `2s` → click **`Path Rakshak`** → click **`Fix 1 culvert → 6 of 6`** → click **`Open Live Map →`**. | *"We are Team Shadow, first-year B.Tech AIML students from KIT Kolhapur. Right here, no login, no server wait. Flip from Normal GPS to Path Rakshak: five of six wards reach help, bright and step-free. Open one culvert, and all six reconnect."* (`43w`) | `Normal GPS: 3/6 cut · 36m ER` → `Path Rakshak: 5/6 · 25m ER · 100% lit/step` → `#1 Fix: 6/6 · 19m ER` | Disclose `"local Docker"` caption only if fallback used. |
| **3. Live Proof (`synthetic_pilot`)** | `0:42–1:12` (`30s`) | `/console` → `/planner` | Confirm `6-Ward Demo` @ **`44.8%`**. Toggle **`Compare with normal GPS`**. Apply **`#1 B4_SouthEast_Culvert`** preview, then **Exit Preview**. | *"On our six-ward pilot at a 44.8 percent flood cut, Normal GPS leaves three wards isolated, 50 percent access, a 35.61 minute hospital trip, and 56.5 percent step-free. Balanced mode with full GTFS jumps to 83.3 percent, 100 percent lit and step-free, load down to 0.99x. Repair number one, B4 SouthEast Culvert, reaches 100 percent access, zero isolated wards, ER 19.18 minutes."* (`66w`) | `naive_gps: 50.0% · 3 isol · 35.61m ER · 1.63×`<br>`combined: 83.3% · 1 isol · 24.54m ER · 0.99×`<br>`+ B4 Culvert: 100.0% · 0 isol · 19.18m ER` | Pre-Plan-3: apply `#1` via `/planner` so card doesn't unmount! |
| **4. Real City (`bengaluru`)** | `1:12–1:42` (`30s`) | `/console` → `bengaluru` | Switch city to **`Bengaluru`** (`14,376` corridors). Show flyovers shielded vs underpasses flooded, toggle compare, show `#1` repair (`75.0% → 80.0%`). | *"To prove this isn't a toy graph, here is central Bengaluru: 14,376 corridors, 28,169 directed edges, streamed in a 313 KiB gzipped map. Real Karnataka GIS data contributes 548,857 streetlight poles. At the 44.8 percent slider cut, surface roads close 35.35 percent while elevated flyovers stay shielded. Essential access jumps from 40 percent to 75 percent, and 80 percent after the top single repair."* (`68w`) | `Bengaluru · 14,376 corridors · 28,169 edges`<br>`Wire: 320,768 B (~313 KiB) gzipped (18.45×)`<br>`40.0% → 75.0% → 80.0% (Top-1 ROI)` | Pre-load Bengaluru once during rehearsal. Trim dead spinner time honestly. |
| **5. ER SOS, Step-Free & Honesty** | `1:42–2:05` (`23s`) | `/console?sos=1` | Click topbar **`Nearest Hospital`** → show **`SIMULATED ER Pre-Alert`** → open Turn-by-Turn → point at `Best guess` (`highway_proxy`) & `City data` (`official_gis`). | *"Clicking Nearest Hospital triggers a simulated ER pre-alert comparison and turn-by-turn steps. Notice we never fake data: only 0.78 percent of raw Bengaluru OSM edges carry explicit step-free tags, so every corridor displays an honest badge: City data, Map tag, or Best guess highway proxy."* (`47w`) | `SIMULATED ER Pre-Alert`<br>`City data · Map tag · Best guess (highway_proxy)`<br>`Raw Bengaluru OSM step_free = 0.78%` | Close drawer with `Esc` cleanly. |
| **6. Women's Safe-Lit** | `2:05–2:27` (`22s`) | `/console` (`Safe at Night`) → `/safety` | Toggle **`Safe at Night`** (`safe_lit`, hold `3s` on dusk tint) → navigate to `/safety` → highlight **`SIMULATED Police #A9F2`** privacy table. | *"Toggling Safe at Night adds a split-invariant 4.0 times base-time darkness penalty, steering commuters onto verified lit corridors instead of dark alleys. On Night Safety, an opt-in cue shares only a street name with simulated patrol unit A9F2 — no account, no phone number, no GPS history stored."* (`49w`) | `Penalty: 4.0 × base_time (5.0 × bt free-flow)`<br>`SIMULATED Police #A9F2 · 0 B app-persisted PII` | Pre-Plan-2: omit saying *"dusk tint"* if unchanged. |
| **7. `QuorumGuard` + PII `400`** | `2:27–2:55` (`28s`) | `/reports` + `InjectFaultModal` | Submit fake email (`test@example.com`) → show **`HTTP 400`** → clear → click **`Try 6 fake reports`** (stays `1/5`) → trigger **`Demo: 5 neighbors confirm`** on `S8_South_Underpass` → **`EDGE_BLOCK`**. | *"One rumor shouldn't close a road. Our Fault Guard stores zero persistent personal data: emails or phone numbers hit an NFKC regex scrubber returning HTTP 400. Six reports from one session count as one voice. Demo burst mode is enabled here so you can test five unique salted SHA-256 nonces in one tab — flip one env flag to zero for strict mode."* (`66w`) | `Email/Phone → HTTP 400 (NFKC + Regex)`<br>`6× Same Session → 1 Voice`<br>`PR_ALLOW_DEMO_BURST=1 (Demo) · 0 = Strict` | Pre-Plan-3: if modal blocks client-side before FastAPI, show real `curl`/DevTools `400` JSON — NEVER fake a `400`! |
| **8. Engineering Proof & Limits** | `2:55–3:22` (`27s`) | `/benchmarks` → terminal & GitHub repo | Show `/benchmarks` → quick `8s` cut to `app/backend/requirements.txt` (4 lines) + real `unittest` output + GitHub repo *(CI badge ONLY if Plan 1 workflow exists!)*. | *"Our runtime requirements file is just four lines of pure Python: FastAPI, Pydantic, and Uvicorn — zero numpy or osmnx in production. Running unittest passes 35 tests with 213 exact parity checks. We also publish our limits: approximate 0.04 relative gap, RAM-only quorum resets, and our exact Round 1 to Round 2 formula changes."* (`59w`) | `4-line requirements.txt · Zero GIS bloat`<br>`35/35 unittest (update post-Plan-3!) · 213/213 parity`<br>`Limits: rel. gap ~0.037–0.047 · RAM-only quorum` | Update *"35 tests"* to exact printed post-Plan-3 count (e.g., `40+ tests`). Omit CI badge if missing! |
| **9. Finale Close** | `3:22–3:45` (`23s`) | Clean `#fcfbf8` end-card (`16:9`) | Display Project, Team Shadow (4 roles), `docker build -f app/Dockerfile -t path-rakshak app`, real Live/Repo URLs, `MIT + ODbL`. Hold `3s`. | *"For the 24-hour Grand Finale, one Docker command serves API and map offline on zero-cost Render Free Tier, and Pune or Kolhapur can be baked offline next. No fake sensors, no live dispatch claims — just honest civic engineering. We are Team Shadow. Links are below."* (`46w`) | `Path Rakshak (SC-1) · Team Shadow`<br>`Atharva · Venkatesh · Maahi · Tanishka`<br>`KIT Kolhapur · MIT Code · ODbL Data · Offline Docker` | Exact clean stop at **`3:45`**. |

### OBS Technical Recording Checklist (`1080p` Sharp Text)
- **Canvas & Output:** `1920×1080` → `1920×1080` (1:1 — zero scaling blur!), **`30 fps`**, **`.mkv`** (crash-safe; remux to `.mp4` after), encoder `NVENC H.264` / `AMD HW` / `x264`, **CQP/CRF `15–18`** (target **`<100 MB` final `.mp4`** so Drive backup skips the >100 MB virus scan warning!).
- **Color & Priority:** Process Priority `Above Normal`, `NV12`, Color Space `709`, Range `Full`, write directly to SSD.
- **Browser Framing:** Clean guest/dedicated Chrome profile (no bookmarks bar, no extensions), **`125%` zoom** (`140–150%` on code/terminal), Windows **Do Not Disturb ON**, exact 4 pre-ordered tabs: `1: /`, `2: /console`, `3: /benchmarks`, `4: GitHub repo`.
- **Audio:** Quiet room, mic `15–20 cm` off-axis; filters: **`RNNoise` → Noise Gate → Mild Compressor (`3:1`) → Limiter (`-1.5 dB`)**; peak `-12 to -6 dB`.
- **Captions & Chapters:** Upload clean English **`.srt`** captions (`Path Rakshak`, `Kolhapur`, `GTFS`, `K-GIS`, `QuorumGuard`, `PRCSR001`, `B4_SouthEast_Culvert`) + YouTube description timestamp chapters matching Shots `1–9`.

---

## 5. Ready-to-Paste Unstop Submission Copy & Compliance Matrix (`Guidelines 01–05`)

*(Zero buzzwords like "revolutionary", "cutting-edge", "AI-powered", "seamless", or "game-changing". Reconciled against actual runtime code — `classic (1/k)` default, `0 B app-persisted PII`, `320,768 B (~313 KiB)`, `PR_ALLOW_DEMO_BURST=1`, `0.78%` OSM `step_free`, `12,042` K-GIS-lit out of `14,376`!)*

### 5.1 Unstop Form Fields (Copy-Paste Ready)

- **Project Title (`57 chars`):**
  ```text
  Path Rakshak — Resilient Multimodal Urban Mobility Engine
  ```
- **One-Line Tagline (`123 chars` ≤ `140`):**
  ```text
  Offline-ready flood detour, safe-lit & step-free transit routing with 0B PII, 5-neighbor hazard checks, and top-repair ROI.
  ```
- **Executive Summary (`145 words`):**
  ```text
  Path Rakshak is a zero-PII, pure-Python urban mobility resilience tool built by Team Shadow (KIT Kolhapur) for INCURSION 2027 SC-1. Standard navigation assumes roads remain intact; during floods it sends commuters toward closed underpasses, dark lanes, stairs, and jammed detours. Path Rakshak pre-bakes OpenStreetMap, Karnataka GIS streetlights and flood hotspots, and BMTC/Namma Metro GTFS feeds into compact SQLite and PRCSR001 binary CSR graphs. Its lightweight FastAPI backend couples road, bridge, and public transit links under crowding-aware equilibrium routing, adds women's safe-lit night routing, guards crowd reports behind a RAM-only 5-confirm zero-PII quorum, and ranks which single damaged link to repair first. Under a 44.8% simulated disruption cut, essential access rises from 50.0% to 83.3% (100.0% after repairing #1 B4_SouthEast_Culvert) on our 6-ward pilot and 40.0% to 75.0% (80.0% after top-1 repair) across 14,376 Bengaluru corridors—running offline in one Docker container.
  ```
- **Problem & Real-World Validation:**
  ```text
  Urban mobility fails when floods or earthquakes sever bridges and transit links, cutting neighborhoods off from hospitals, schools, and markets. Simulating 2.4B+ trips across 8,000+ urban areas in 178 countries (Boeing & Ha, 2024, Transportation Research Part A) shows how fragile single-mode road networks become under localized outages. Real-world navigation failures turn fatal: on November 24, 2024, three people died on the Khalpur–Dataganj road near Bareilly (UP) after GPS routed them off a flood-damaged bridge lacking barricades. In India, disaster detours compound existing access gaps—Maharashtra MEMS 108 ambulances average 23.15 min arrival and 39.41 min transit vs. the ≤20 min NHM target (Jana et al., 2023), while women and wheelchair riders face unlit, stepped streets (Shah et al., 2017; Dubey et al., 2025). Static flood maps highlight danger zones, not safe, working detours.
  ```
- **Proposed Solution & Key Features (`SC-1` Mapped):**
  ```text
  • SC-1 Objective (Critical Infrastructure + Recovery): Pre-bakes OSM roads/bridges, K-GIS flood hotspots/SWDs, and BMTC/Namma Metro GTFS into deterministic multimodal graphs (synthetic_pilot: 6 wards, 49 total corridors; bengaluru: 20 zones, 14,376 corridors, 28,169 directed edges, 55 essential POIs).
  • Must-Show Demo (Multiple Failures + Before/After Strategy): Simulates cascading road, underpass, and transit closures across 0%–50% severity stops (shielding elevated Bengaluru flyovers from surface waterlogging). Compares naive road-only GPS vs. crowding-aware multimodal recovery before and after applying repairs.
  • Verified Metrics (@ 44.8% Slider Cut):
    – synthetic_pilot: Access 50.0% → 83.3% (100.0% after #1 B4_SouthEast_Culvert); isolated wards 3 → 1 → 0; avg 34.84m → 26.27m → 20.82m; ER ETA 35.61m → 24.54m → 19.18m; lit/step-free 84.1%/56.5% → 100.0%/100.0%; peak load 1.63× → 0.99×.
    – bengaluru (35.35% realized surface cut): Access 40.0% → 75.0% (80.0% after top-1 repair: B4_Nagarabhavi_Road / B3_Millers_Road_Underpa / B5_20th_Main_Road); isolated zones 12 → 5 → 4; avg 35.24m → 24.97m; ER ETA 37.42m → 26.05m; lit 87.9% → 96.8%; step-free 95.1% → 100.0% (see proxy caveat below); peak load 5.88× → 2.77×.
  • Bonus 1 (Women's Safety & Accessibility): Safe-lit mode applies a split-invariant darkness penalty (4.0 * base_time_min, 5.0 * bt free-flow) using K-GIS streetlight poles (12,042 K-GIS-lit corridors out of 14,376 total Bengaluru corridors), plus step-free filtering and explicit provenance badges (official_gis, osm_tag, highway_proxy, assumed_transit).
  • Bonus 2 (Ranked Critical Links / Repair ROI): Ranks Top-3 repair candidates via static cut-component pre-screening + equilibrium refinement.
  • Bonus 3 (What-If Severity + Zero-PII Guard): Interactive severity controls, Tier-2 OSM bus fallback toggle, Nearest-ER SOS (/console?sos=1), and RAM-only 5-confirm QuorumGuard with salted SHA-256 ephemeral nonces and NFKC anti-bypass PII rejection (HTTP 400).
  • Controlled Operational Overlays: SIMULATED Police #A9F2 visibility cue, SIMULATED ER Pre-Alert, and SIMULATED Planning Queue.
  ```
- **System Architecture Summary:**
  ```text
  1. Offline Baker (app/baker/, dev-only numpy/scipy): Ingests OSM, K-GIS streetlights/flood hotspots/SWDs, and BMTC/Namma Metro GTFS feeds, runs validate_bake.py, and emits deterministic city bundles under app/data/. Heavy GIS libraries never ship in production Docker.
  2. Baked City Bundles (app/data/): city_graph.sqlite (8 metadata/POI/sweep tables), city_csr.bin (PRCSR001 binary forward+reverse CSR; 5,286 B pilot / 1,520,739 B Bengaluru), and pre-compressed base_map.geojson.gz (2,184 B pilot / 320,768 B ≈ 313 KiB Bengaluru, 18.45× gzip).
  3. Pure-Python FastAPI Runtime (app/backend/): 4-line requirements.txt (fastapi, pydantic, uvicorn). csr_solver.py couples road, bridge, and GTFS links using 4-iteration quadratic BPR crowding with classic (1/k) MSA averaging by default (optional mswa parameter inactive in prod to preserve 213/213 exact parity; alpha=0.90 road/bridge, 0.45 transit, beta=2.0, MAX_BPR_RATIO=2.5) and split-invariant darkness penalty (4.0 * bt). QuorumGuard stores confirmations strictly in RAM with salted SHA-256 nonces and NFKC regex PII scrubbing (HTTP 400).
  4. Frontend SPA (app/frontend/): React 18 + TypeScript + Vite + MapLibre GL JS (promoteId + setFeatureState, zero external tile CDNs). Routes: /, /console (?sos=1 ER mode), /reports, /safety, /planner, /benchmarks, /settings. Served from the same single-origin container as the API.
  ```
- **Tech Stack (Exact Parity w/ `requirements.txt` & `package.json`):**
  ```text
  Backend (4-line requirements.txt): Python 3.12+, FastAPI, Pydantic, Uvicorn (uvloop/httptools on Linux), pure-stdlib CSR solver & QuorumGuard (zero numpy/pandas/scipy/osmnx/geopandas/shapely at runtime).
  Storage: SQLite, PRCSR001 binary CSR (array-backed), pre-compressed .geojson.gz.
  Offline Baker (dev-only): Python, NumPy, SciPy.
  Frontend: React 18.3, TypeScript, Vite, React Router 6, MapLibre GL JS 4.7, Lucide React.
  QA & Deploy: Python stdlib unittest (35/35 baseline, 213/213 exact 0.00-delta parity), multi-stage Docker (node:20-alpine → python:3.12-slim, non-root), Render Free Tier single-origin blueprint (render.yaml).
  ```
- **Feasibility, Limitations & Practical Impact (Honest!):**
  ```text
  Feasibility: Runs at ₹0 on Render Free Tier (512 MB RAM, 0.1 CPU; first load after 15 min idle wakes in ~30–60 s). Ships as one offline Docker command (`docker build -f app/Dockerfile -t path-rakshak app`) requiring zero internet, zero API keys, and zero external map tiles for the 24H Grand Finale at DYPIT Pimpri, Pune.

  Honest Limitations:
  1. Sparse Accessibility Tags: Only 0.78% of raw Bengaluru OSM edges carry explicit step_free tags (4.48% raw lit before K-GIS snap). Missing values fall back to highway_proxy and are stamped honestly—never disguised as verified sidewalk audits.
  2. Approximate Equilibrium: 4-iteration classic MSA yields relative_gap ≈ 0.037–0.047 on Bengaluru rather than planning-grade 10⁻⁴ convergence (Boyce et al., 2004). BPR parameters are heuristic resilience surrogates, not loop-detector regressions.
  3. No Live Feeds or Dispatch: Zero live GPS, rain gauges, transit APIs, or emergency dispatch hooks. All tactical overlays carry explicit SIMULATED badges.
  4. Demo Burst & RAM Volatility: PR_ALLOW_DEMO_BURST=1 is enabled on the demo instance so judges can test 5-confirm quorum in one browser tab (set to 0 for strict single-session anti-burst). RAM-only confirmations reset on container spin-down/restart.
  5. Privacy Wording Precision: 0 B app-persisted PII (no DB/disk writes, no accounts/cookies/GPS history); reverse proxies transiently handle transport IPs, and NFKC+regex filtering cannot guarantee catching every obfuscated string.
  6. City Scope & Formula Shift: Only synthetic_pilot and bengaluru are baked today (pune/kolhapur are planned baker configs). Replacing Round 1's +15.0 min flat darkness penalty with split-invariant 4.0 * bt and adding MAX_BPR_RATIO=2.5 shifted naive_gps @ 44.8% from 41.46m avg / 45.42m ER / 77.5% lit (R1) to 34.84m avg / 35.61m ER / 84.1% lit (R2 v5); combined mode matches R1 identically.
  ```
- **Data Sources, Licensing & AI-Assistance Disclosure:**
  ```text
  Code & Docs: MIT License (LICENSE). Data Carve-Out: app/data/bengaluru/ derivative data is provided under ODbL 1.0 (NOTICE.md).
  Contains information from OpenStreetMap, which is made available here under the Open Database License (ODbL). © OpenStreetMap contributors — https://www.openstreetmap.org/copyright
  Additional Sources: Karnataka GIS (K-GIS) / KSRSAC (https://kgis.ksrsac.in/) public streetlight poles (548,857 raw points), flood points (329), SWDs (1,033); BMTC & Namma Metro public GTFS feeds (verify exact upstream feed snapshot in NOTICE.md).
  Third-Party Libraries: FastAPI/Pydantic/React/React-DOM/React-Router/Vite (MIT), Uvicorn/Starlette/MapLibre-GL/NumPy/SciPy (BSD-3-Clause), Lucide-React (ISC), TypeScript (Apache-2.0), Python (PSF-2.0), SQLite (Public Domain).
  References: Boeing & Ha (2024); Liu, He & He (2009); Dubey, Bailey & Lee (2025); Boyce, Ralevic-Dekic & Bar-Gera (2004); Jana et al. (2023); Shah et al. (2017); Priyadarshan & Mishra (2026); Wardrop (1952); Sheffi (1985); U.S. BPR (1964).
  AI-Assistance Disclosure: Portions of boilerplate scaffolding, documentation drafting, test authoring, and code reviews were assisted by AI coding tools under direct human architectural direction. Core design decisions—including quadratic BPR heuristic limits, split-invariant 4.0 * bt penalty, PRCSR001 binary contract, QuorumGuard threat model, and independent test/benchmark verification—were authored, audited, and verified locally by Team Shadow.
  ```

### 5.2 Guidelines `01–05`, License & Attribution Compliance Matrix

| Guideline / Legal Item | Status (`27 Dec`) | Evidence (`file:line`) | Required Action / Exact Fix |
| :--- | :---: | :--- | :--- |
| **G-01 Implementation Freedom** | **PASS** | `INCURSION_2027_OFFICIAL_GUIDELINES.md:68`; `requirements.txt:1-4` | None (pure-Python + React/MapLibre compliant). |
| **G-02 MVP & Must-Show Demo** | **PARTIAL** | `README.md:15-17,153-160` | Replace all 3 `[PASTE_...]` placeholders after Render deploy & video upload. |
| **G-03 Data Provenance & Limits** | **PARTIAL** | `README.md:210-231`; `Clean Summary:142-157` | Fix `README.md:216` (`12,042 K-GIS-lit corridors out of 14,376 total`) + create `docs/LIMITATIONS_AND_DATA_SOURCES.md`. |
| **G-04 Safety, Privacy & `SIMULATED`** | **PASS** *(polish)* | `quorum_guard.py:24-59`; `39` `SIMULATED` badges in `app/frontend/src/` | Use exact wording **`0 B app-persisted PII`** + note transient proxy IPs & regex heuristic limits. |
| **G-05 Originality, Licenses & AI** | **PARTIAL** | `LICENSE:1-21` *(untracked!)*; `README.md:244-267` | Commit `LICENSE`; create `NOTICE.md` adding transitive deps (`starlette 1.10.0`, `pydantic-core 2.46.5`) + BSD-3 non-endorsement note + expanded human-owned AI disclosure. |
| **ODbL 1.0 — Map Corner Attribution** | **GAP (P0 Ticket!)** | `MapCanvas.tsx:58-75,89,132,223-225,270` | **3-line handoff to Plan 2** (do NOT edit from Plan 4!): add `new maplibregl.AttributionControl({ compact: true, customAttribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL) · K-GIS / KSRSAC · BMTC / BMRCL GTFS' })` in `MapCanvas.tsx`. |
| **ODbL 1.0 — Derived Repo Data** | **GAP (Important!)** | `app/data/bengaluru/{base_map.geojson,city_graph.sqlite,city_csr.bin}` | Add explicit **MIT code / ODbL 1.0 Bengaluru data carve-out** in `NOTICE.md` & `README.md` (`synthetic_pilot/` stays MIT). |
| **K-GIS / KSRSAC License Terms** | **VERIFY** | `README.md:216-217,262`; no Terms PDF archived | State honestly in `NOTICE.md` that dataset-level PDF wasn't archived locally; **Venkatesh** archives portal URL + download date + Terms note. |
| **BMTC & Namma Metro GTFS Source** | **VERIFY** | `README.md:218,263`; exact repo URL absent | Mark `VERIFY_WITH_DATA_LEAD (Venkatesh)`: confirm whether sourced from `Vonter/bmtc-gtfs` / `Vonter/bmrcl-gtfs` (ODbL-1.0) or another snapshot — **NEVER fabricate a source URL!** |
| **MIT Compat w/ 3P Dependencies** | **PASS** | Verified locally (`fastapi 0.165.0` MIT, `pydantic 2.13.5` MIT, `pydantic-core 2.46.5` MIT, `uvicorn 0.54.0` BSD-3, `starlette 1.10.0` BSD-3, `react 18.3.1` MIT, `maplibre-gl 4.7.1` BSD-3, `lucide-react 0.468.0` ISC, `typescript 5.9.3` Apache-2.0, `vite 6.4.6` MIT, dev-only `numpy 2.5.3` BSD-3/0BSD/MIT/Zlib/CC0) | Retain all notices in `NOTICE.md`; verify Linux extras (`uvloop`/`httptools`) inside Docker build. |
| **Secrets & Repo Hygiene** | **PARTIAL** | Regex scan found `0` secrets; `Incursion2027_Track5_Survival_City.pdf` (`2.80 MB`) tracked; `plans/` untracked | Gate public flip on **`gitleaks detect --source . --redact --exit-code 1` (exit `0`, scanning `origin/docs/db-v5` too!)**. Consider `git rm --cached` organizer PDF & `.gitignore`ing internal `plans/`. |

---

## 6. Exact Agentic Execution Team Design & Cold-Judge Simulator Gate

### 6.1 Decided Structure: **3 Teams · 6 Total Agents** *(100% Disjoint from Plans 1–3!)*

| Team | Agent ID | Role | Tier / Permissions | Exact Disjoint File Ownership | Core Deliverable |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Team A: Compliance & Docs** | **`P4-A1`** | License & Data-Provenance Architect | High-reasoning · Write (`NOTICE.md`, `docs/LIMITATIONS_AND_DATA_SOURCES.md`) | `NOTICE.md`, `docs/LIMITATIONS_AND_DATA_SOURCES.md` | MIT + ODbL 1.0 carve-out, full dependency/transitive license matrix, K-GIS/GTFS verification slots, `0.78%` `step_free`, `0 B app-persisted PII`, AI disclosure. |
| **Team A: Compliance & Docs** | **`P4-A2`** | Submission & Final README Editor | Mid-tier · Write (**sequential** after Plans `1–3` freeze!) | `docs/SUBMISSION_PACKAGE.md`, `README.md` *(final pass ONLY)* | Zero `[PASTE_...]`, exact `12,042 of 14,376` & `320,768 B (~313 KiB)` & `classic (1/k)` fixes, Render wake-up note, Unstop copy, YouTube + Drive mirror URLs. |
| **Team B: Story & Media Prep** | **`P4-B1`** | Demo Script & Judge Q&A Strategist | High-reasoning · Write (`docs/DEMO_SCRIPT.md`, `docs/JUDGE_QA.md`) | `docs/DEMO_SCRIPT.md`, `docs/JUDGE_QA.md` | Final `3:45` shot list (updated with real post-Plan-3 numbers/test count!) + 20 hard judge Q&As. |
| **Team B: Story & Media Prep** | **`P4-B2`** | Media & Accessibility QA Engineer | Fast-mid · Write (`docs/MEDIA_CAPTURE_CHECKLIST.md`) | `docs/MEDIA_CAPTURE_CHECKLIST.md` | OBS 1080p30 `<100 MB` settings, `.srt` caption template, timestamp chapters, thumbnail spec, incognito playback QA. |
| **Team C: Independent Release Gate** | **`P4-V1`** | Clean-Clone & Security Verifier | High-reasoning · **READ + EXEC ONLY** (`0` repo edits) | Runs strictly in `/tmp` / `C:\Temp` | Executes Clean Incognito Clone test + `gitleaks` full-history scan (incl. `origin/docs/db-v5`) + `smoke_live_url.py` + `git grep "PASTE_"` + verifies `MapCanvas.tsx` OSM corner attribution shipped by Plan 2! |
| **Team C: Independent Release Gate** | **`P4-V2`** | **Cold-Judge Simulator** | Highest-reasoning · **READ-ONLY** (writes ONLY verdict log) | `docs/COMPLIANCE_SIGNOFF_REPORT.md` | Adversarial 6-minute external-judge audit enforcing Tier-1 binary gates + anchored Round 2 rubric (**max `2` retries!**). |

> **Human Team Shadow Responsibilities:** Verify Unstop portal deadline screenshot (`Atharva`), confirm K-GIS/GTFS upstream URLs (`Venkatesh`), record & upload YouTube Unlisted + Drive backup (`Atharva`/team), flip GitHub `Private → Public`, click final Unstop **Submit** (`Team Leader Atharva`).

### 6.2 Anti-Inflation **"Cold-Judge Simulator"** Sign-Off Gate (`Tier 1 + Tier 2`)
> **Why dual-tier instead of blind `>= 92/100`?** Asking an LLM to hit `>= 92/100` without hard deduction caps encourages **rubber-stamping / score inflation**. Honest national judges cap heuristic static-data prototypes around `86–88/100`. So we enforce **hard binary gates first**, then **anchored scoring** (`>= 86/100` ship floor, `88/100` target, `>= 92/100` stretch — **never** inflated!):

- **Tier 1 — 8 Mandatory Binary Gates (`ANY FAIL = BLOCKED`):**
  1. Live Unstop portal deadline screenshot saved (`T-0`)
  2. `gitleaks detect --source . --redact --exit-code 1` exits `0` across ALL branches/history
  3. Zero `[PASTE_...]` or `VERIFY_WITH_DATA_LEAD` leftovers in `README.md` or `docs/SUBMISSION_PACKAGE.md`
  4. Clean incognito clone passes `unittest discover`, `npm ci && typecheck && build`, and Docker `/health` `200`
  5. Live Render URL returns `200` on `/health` + `/` with `Content-Encoding: gzip` (`~313 KiB` Bengaluru map)
  6. YouTube Unlisted URL plays at `1080p` with audio in **incognito browser** (zero login wall) + Drive mirror verified (`<100 MB`)
  7. `LICENSE` committed + `NOTICE.md` ODbL 1.0 carve-out + `MapCanvas.tsx` OSM corner attribution shipped by Plan 2
  8. Every numeric claim in `README.md`, `DEMO_SCRIPT.md`, and `SUBMISSION_PACKAGE.md` matches live DB/test output (`classic (1/k)`, `320,768 B`, `12,042 of 14,376`, `0.78%` OSM `step_free`, measured RSS)
- **Tier 2 — Hard Deduction Caps (Anti-Inflation Anchors):**
  - Missing live URL → Functionality capped `<= 18/25`
  - Missing OSM corner attribution → Code Quality capped `<= 16/20`
  - Any README/video number contradicting `city_graph.sqlite` → Technical capped `<= 14/20`
  - Missing `SIMULATED`, `highway_proxy`, or `PR_ALLOW_DEMO_BURST` disclosure → Feasibility capped `<= 7/10`
- **Circuit Breaker:** **Max `2` fix-and-resimulate loops.** Every retry requires concrete `file:line` diffs. If Loop 2 still fails a binary gate or scores `< 86/100`, **STOP** and escalate the exact gap list to Atharva for a human ship/cut decision!

---

## 7. BIG Visual Mermaid Diagrams (Hierarchy, Execution DAG & Judge Attention Arc)

### Diagram 1: Full Plan 4 Agentic Hierarchy & Cold-Judge Audit Loop
```mermaid
flowchart TD
    LEAD["Human Lead: Atharva (Team Shadow)\n+ Venkatesh (Data Source Sign-Off)"]
    LEAD --> ORCH["Plan 4 Execution Orchestrator\n(Zero app/ Code Edits!)"]

    subgraph TA["Team A: Compliance & Final Docs"]
        A1["P4-A1: License & Provenance Architect\n(NOTICE.md, LIMITATIONS_AND_DATA_SOURCES.md)"]
        A2["P4-A2: Submission & Final README Editor\n(SUBMISSION_PACKAGE.md, README.md final pass)"]
    end

    subgraph TB["Team B: Story & Media Prep"]
        B1["P4-B1: Demo Script & Q&A Strategist\n(DEMO_SCRIPT.md, JUDGE_QA.md)"]
        B2["P4-B2: Media & Accessibility QA\n(MEDIA_CAPTURE_CHECKLIST.md)"]
    end

    subgraph TC["Team C: Independent Release Gate"]
        V1["P4-V1: Clean-Clone & Security Verifier\n(READ/EXEC in C:/Temp or /tmp + gitleaks)"]
        V2["P4-V2: Cold-Judge Simulator\n(Tier-1 Binary + Anchored Rubric)"]
    end

    ORCH --> A1
    ORCH --> B1
    ORCH --> B2
    A1 --> A2
    B1 --> MEDIA["Human Recording & Dual Upload\n(YouTube Unlisted + Drive <100MB)"]
    B2 --> MEDIA
    MEDIA --> A2
    A2 --> V1
    V1 -->|"8/8 Env & Secrets Checked"| V2
    V2 -->|"PASS: 8/8 Binary + >=86/100\n(Target 88, Stretch 92)"| SIGN["docs/COMPLIANCE_SIGNOFF_REPORT.md\nREADY FOR PUBLIC FLIP & SUBMIT"]
    V2 -->|"FAIL (Retry 1 or 2 of Max 2)"| FIX["Targeted file:line Doc/Config Fix\n(No Infinite Loops!)"]
    FIX --> V1
    V2 -->|"FAIL After Retry 2"| ESC["STOP & Escalate Delta List\nto Human Lead (Ship/Cut Call)"]
```

### Diagram 2: End-to-End Submission & Final Verification Flowchart (`27 Dec → 31 Dec, 06:00 PM IST`)
```mermaid
flowchart LR
    T0["Sun 27 Dec Night\nT-0: Verify Unstop Deadline\n& Screenshot + Backup Git"]
    P1["Mon 28 Dec (09:00-15:00)\nPlan 1: Code Quality, CI,\nLICENSE, gitleaks\n[tag: plan1-complete-green]"]
    P2["Mon 28 Dec (15:30-23:00)\nPlan 2: Hero Hook, UX +\n3-Line MapCanvas OSM Attr\n[tag: plan2-complete-green]"]
    P3["Tue 29 Dec (09:00-15:30)\nPlan 3: Byte Cache, ?sparse=1,\nP0 Fixes, Render Deploy\n[tag: plan3-complete-green / FREEZE]"]
    P4AB["Tue 29 Dec (16:00-22:00)\nPlan 4 Teams A1/B1/B2\nDocs, Script, Rehearsal"]
    REC["Wed 30 Dec (10:00-17:00)\nRecord 3:45 1080p30 Take\nUpload YT Unlisted + Drive"]
    GATE["Wed 30 Dec (17:30-20:00)\nP4-A2 Final README +\nP4-V1 Clean Clone + P4-V2 Judge"]
    FLIP["Thu 31 Dec (09:00-11:30)\nOffline git bundle Backup +\nFlip GitHub Private -> Public"]
    SUB["Thu 31 Dec (12:00-17:00)\nUnstop Submit <= 18:00 IST\n(6-Hour Safety Buffer!)"]
    POST["Thu 31 Dec (18:00-22:00)\nMobile/Incognito Smoke Check\nREPO HANDS-OFF FROZEN"]

    T0 --> P1 --> P2 --> P3 --> P4AB --> REC --> GATE --> FLIP --> SUB --> POST
    GATE -.->|"Fix Loop (Max 2)"| P4AB
```

### Diagram 3: Judge's 3-Minute Attention Arc (`3:45` Video Pacing & Rubric Hits)
```mermaid
flowchart LR
    H["0:00-0:42 · HOOK\nBareilly Bridge Tragedy +\nBreak the Road, Watch Rescue\n[Impact 10% · Innovation 15%]"]
    P["0:42-1:12 · LIVE PROOF\nsynthetic_pilot 44.8% Cut\n50% -> 83.3% -> 100% (#1 Fix)\n[Prototype 25%]"]
    R["1:12-1:42 · REAL CITY\nBengaluru 14,376 Corridors\n313 KiB gz · 40%->75%->80%\n[Architecture 20%]"]
    T["1:42-2:55 · SAFETY & TRUST\nER SOS · Best-Guess Badges\nSafe-Lit 4x · PII 400 · Quorum\n[Impact 10% · Feasibility 10%]"]
    E["2:55-3:22 · REAL ENGINEERING\n4-Line reqs · unittest + 213 Parity\nHonest Limits (rel_gap, RAM)\n[Code Quality 20%]"]
    C["3:22-3:45 · MEMORABLE CLOSE\n1-Cmd Offline Docker\n24H Finale Ready · Links\n[Feasibility 10%]"]

    H --> P --> R --> T --> E --> C
```

---

## 8. Step-by-Step Portable Execution Roadmap (Any-PC Instructions)

> **Prerequisite Check (Any OS):** `git`, `python` (`3.12+`), `node` (`20+`), `npm`, optional `docker`, optional `gitleaks`. Run every command from the repository root (`INCURSION_2027/`).

### Phase 0 — Tonight (`Sun 27 Dec, 22:45–23:30 IST`, `T-97h`)
1. **Verify Unstop Deadline (`Atharva`):** Open live Unstop listing `1806016`, confirm exact close timestamp (`31 Dec 2026, 11:59 PM IST` vs `25 Dec`), save screenshot outside repo (`deadline_proof.png`).
2. **Confirm Data Source URLs (`Venkatesh`):** Record exact K-GIS portal URL + download date + Terms note, AND confirm exact BMTC/Namma Metro GTFS feed URLs/commits (`Vonter/bmtc-gtfs` / `Vonter/bmrcl-gtfs` or other) + licenses.
3. **Safety Snapshot:** Create a local backup of dirty WIP before Plan 1 touches anything:
   ```powershell
   # Windows PowerShell
   git status --short
   git diff > ..\pre_plan1_wip_backup.patch
   ```

### Phase 1–3 — Upstream Code Plans (`Mon 28 Dec – Tue 29 Dec, 15:30 IST`)
- Execute **Plan 1** → tag `plan1-complete-green` (`unittest`, `ruff`, `eslint`, CI green, `LICENSE` committed, `README.md:79` hardcoded path fixed).
- Execute **Plan 2** → tag `plan2-complete-green` (**confirm 3-line OSM corner `AttributionControl` in `MapCanvas.tsx` is included!**).
- Execute **Plan 3** → tag `plan3-complete-green` (**APP CODE FREEZE!** Verify real post-Plan-3 numbers: RSS, cold/warm latency, `?sparse=1` bytes, `relative_gap`, test count, and single live Render deploy with `PR_ALLOW_DEMO_BURST="1"`).

### Phase 4 — Docs, Compliance & Script Prep (`Tue 29 Dec, 16:00–22:00 IST`)
Run **`P4-A1`**, **`P4-B1`**, and **`P4-B2`** in parallel:
- Create `NOTICE.md` (MIT + ODbL 1.0 data carve-out + full dependency/transitive table + K-GIS/GTFS source lines + BSD-3 non-endorsement + AI disclosure).
- Create `docs/LIMITATIONS_AND_DATA_SOURCES.md` (`0.78%` OSM `step_free`, `35.35%` realized cut, `relative_gap`, `classic (1/k)` default, `PR_ALLOW_DEMO_BURST=1`, `0 B app-persisted PII`, Round 1 → Round 2 reconciliation).
- Create `docs/DEMO_SCRIPT.md` & `docs/JUDGE_QA.md` (updated with **exact measured post-Plan-3 numbers** and test count!).
- Create `docs/MEDIA_CAPTURE_CHECKLIST.md` (`1080p30`, `<100 MB`, `.srt`, chapters, thumbnail).
- Rehearse Shot `1–9` once straight through on live Render URL (wake `/health` 2 min prior).

### Phase 5 — Video Capture & Dual Upload (`Wed 30 Dec, 10:00–17:00 IST`)
1. Pre-warm Render (`curl -fsS <LIVE_RENDER_URL>/health`).
2. Record clean `3:45` take (`<= 4:30` max) using OBS checklist in Section 4. Remux `.mkv → .mp4`, confirm file `<100 MB`, save `SHA-256` checksum on 2 laptops.
3. Upload to **YouTube (`Unlisted`)** + paste chapters + upload `.srt` captions + wait for `1080p HD` badge (`5–20 min`).
4. Upload same `.mp4` to **Google Drive (`Anyone with the link can view`)** as backup mirror.
5. Verify **both** links in an **incognito browser window** with audio ON.

### Phase 6 — Final `README.md` + Clean Incognito Clone + Cold-Judge Gate (`Wed 30 Dec, 17:30–20:00 IST`)
1. **`P4-A2`:** Populate `docs/SUBMISSION_PACKAGE.md` & final `README.md` pass (replace all 3 `[PASTE_...]`, verify `12,042 K-GIS-lit out of 14,376`, `320,768 B (~313 KiB)`, `classic (1/k)`, Render wake-up note, ODbL carve-out).
2. **`P4-V1` (Zero-Edit Verification on Fresh Temp Clone):**
   - **Windows PowerShell 5.1:**
     ```powershell
     $env:GIT_TERMINAL_PROMPT = "0"
     git grep -n "PASTE_" -- README.md docs/SUBMISSION_PACKAGE.md
     gitleaks detect --source . --redact --exit-code 1
     # Clone cleanly into a temp folder outside the repo:
     git clone --depth 1 https://github.com/awateatharva4-pixel/path-rakshak.git C:\Temp\pr_verify
     Set-Location C:\Temp\pr_verify
     python -m venv .venv
     .\.venv\Scripts\python.exe -m pip install -r app/backend/requirements.txt
     .\.venv\Scripts\python.exe -m unittest discover -s app/tests -v
     Set-Location app/frontend; npm ci; npm run typecheck; npm run build; Set-Location ..\..
     docker build -f app/Dockerfile -t path-rakshak:clean-test app
     docker run -d --name pr-clean -p 8000:8000 -e PORT=8000 path-rakshak:clean-test
     Start-Sleep -Seconds 5; Invoke-RestMethod http://127.0.0.1:8000/health
     docker rm -f pr-clean
     ```
   - **POSIX Bash (macOS / Linux):**
     ```bash
     GIT_TERMINAL_PROMPT=0 git clone --depth 1 https://github.com/awateatharva4-pixel/path-rakshak.git /tmp/pr_verify
     cd /tmp/pr_verify
     python3 -m venv .venv && .venv/bin/pip install -r app/backend/requirements.txt
     .venv/bin/python -m unittest discover -s app/tests -v
     (cd app/frontend && npm ci && npm run typecheck && npm run build)
     docker build -f app/Dockerfile -t path-rakshak:clean-test app
     docker run -d --name pr-clean -p 8000:8000 -e PORT=8000 path-rakshak:clean-test
     sleep 5 && curl -fsS http://127.0.0.1:8000/health && docker rm -f pr-clean
     ```
   - *(Note: Run clone test using local repo path `file://...` OR credentialed HTTPS BEFORE public flip, then re-verify zero-auth `GIT_TERMINAL_PROMPT=0` HTTPS clone immediately AFTER flipping Public on Dec 31!)*
   - Run `python scripts/smoke_live_url.py <LIVE_RENDER_URL>` (from Plan 3) + verify `Content-Encoding: gzip` on `/api/base-map/geojson`.
3. **`P4-V2` (Cold-Judge Simulator):** Evaluate all 8 Tier-1 binary gates + anchored Round 2 rubric → write verdict to `docs/COMPLIANCE_SIGNOFF_REPORT.md` (max `2` retries!).
   - **Exit Gate:** **`8/8` Tier-1 PASS + `>= 86/100`** (target `88`, stretch `92`). Tag `plan4-rc1`.

### Phase 7 — Public Flip, Submit (`<= 06:00 PM IST`) & Hands-Off Freeze (`Thu 31 Dec`)
1. **09:00–11:30 IST — Pre-Flip & Public Flip:**
   - Save offline backup bundle outside repo: `git bundle create ..\path-rakshak-backup-20261231.bundle --all`.
   - Optional root cleanup: `git rm --cached Incursion2027_Track5_Survival_City.pdf` + `.gitignore` `plans/` if keeping public judge repo spotless.
   - Flip `path-rakshak` **Private → Public** in GitHub Settings.
   - Confirm in **incognito browser** (`https://github.com/awateatharva4-pixel/path-rakshak`): `LICENSE`, CI badge, Mermaid diagram, `NOTICE.md`, zero `[PASTE_...]`, and zero-auth `GIT_TERMINAL_PROMPT=0 git clone` succeeds!
2. **12:00–17:00 IST — Unstop Submit (`HARD CUTOFF: 18:00 IST`, T-6h Buffer!):**
   - Pre-warm Render `/health` 2 min prior.
   - Team Leader **Atharva** fills Unstop Round 2 form verbatim from `docs/SUBMISSION_PACKAGE.md`.
   - Click **Submit** → save confirmation email + screenshot!
3. **18:00–22:00 IST — Post-Submit Smoke Check (Mobile / Different Network):**
   - On an incognito phone on cellular data: open GitHub URL, YouTube Unlisted URL, and live Render URL (`bengaluru` map + 1 simulate).
   - **HANDS-OFF FREEZE:** Do NOT push risky late edits after submitting!

---

## 9. Copy-Paste Execution Prompt (Any-PC Ready)

```text
Execute Plan 4 of 4 (Judges' Eyes, Compliance, Demo Prep & Launch Gate) for Path Rakshak (`INCURSION 2027`, Track 5 `SC-1`) by reading `plans/04_JUDGES_EYES_AND_TOP50_PLAN.md` end-to-end and following every rule strictly.

PRECONDITIONS TO VERIFY FIRST:
1. Confirm live Unstop deadline screenshot exists (`T-0` blocker) and confirm Plans 1, 2, and 3 tags (`plan1-complete-green`, `plan2-complete-green`, `plan3-complete-green`) are merged — including MapCanvas.tsx OSM corner attribution and real post-Plan-3 measured metrics.
2. NEVER edit `app/backend/`, `app/frontend/src/`, `app/data/`, `app/baker/`, `app/tests/`, `render.yaml`, or `.github/`. Plan 4 ONLY owns `NOTICE.md`, `docs/LIMITATIONS_AND_DATA_SOURCES.md`, `docs/DEMO_SCRIPT.md`, `docs/JUDGE_QA.md`, `docs/MEDIA_CAPTURE_CHECKLIST.md`, `docs/SUBMISSION_PACKAGE.md`, `docs/COMPLIANCE_SIGNOFF_REPORT.md`, and the final URL/wording pass on `README.md`.

RUN THE 3-TEAM, 6-AGENT EXECUTION WORKFLOW:
- Team A: `P4-A1` writes `NOTICE.md` (MIT + ODbL 1.0 data carve-out + full dependency/transitive matrix + honest K-GIS/GTFS verification notes + AI disclosure) and `docs/LIMITATIONS_AND_DATA_SOURCES.md` (`0.78%` OSM step_free, `35.35%` realized cut, `relative_gap`, `classic (1/k)` default, `PR_ALLOW_DEMO_BURST=1`, `0 B app-persisted PII`, Round 1 -> Round 2 reconciliation).
- Team B: `P4-B1` writes `docs/DEMO_SCRIPT.md` (`3:45` target, `<=4:30`, real post-Plan-3 numbers & test count) and `docs/JUDGE_QA.md` (20 tough Q&As); `P4-B2` writes `docs/MEDIA_CAPTURE_CHECKLIST.md` (`1080p30`, `<100 MB`, `.srt`, chapters, incognito QA).
- Pause for human video recording + YouTube Unlisted + Drive backup upload (both verified in incognito!).
- Team A: `P4-A2` populates `docs/SUBMISSION_PACKAGE.md` and final `README.md` pass (zero `[PASTE_...]` placeholders, exact `12,042 of 14,376`, `320,768 B (~313 KiB)`, `classic (1/k)`, Render wake-up note).
- Team C: `P4-V1` (read/exec only in temp clone outside repo) runs `gitleaks detect --source . --redact --exit-code 1`, Clean Incognito Clone test (`venv` + `unittest` + `npm ci && typecheck && build` + Docker `/health`), `smoke_live_url.py`, and confirms OSM corner attribution. `P4-V2` (Cold-Judge Simulator, read-only) enforces all 8 Tier-1 binary gates + anchored Round 2 rubric (`>=86/100` ship floor, `88` target, `92` stretch, max `2` fix loops) and writes `docs/COMPLIANCE_SIGNOFF_REPORT.md`.

Never fabricate URLs, license links, test counts, or rubric scores. Report final binary-gate checklist, anchored score, and exact remaining human actions (`Public flip` + `Unstop Submit <= 31 Dec, 06:00 PM IST`).
```

---

## 10. Anti-Hype / Anti-Disqualification "Do NOT Do" List & Failure Contingencies

### 10.1 "Do NOT Do" List
- **DO NOT** flip GitHub `Public` before `gitleaks` exits `0` across ALL branches (`main` + `origin/docs/db-v5`) and offline `git bundle` backup exists.
- **DO NOT** leave `[PASTE_...]`, `VERIFY_WITH_DATA_LEAD`, or hardcoded `e:\atharva\...` strings in `README.md` or Unstop submission text.
- **DO NOT** claim `"MSWA d=1"` in production (default is `classic (1/k)`!), `"exact Wardrop equilibrium"` (`relative_gap ≈ 0.037–0.047`!), `"verified Bengaluru wheelchair map"` (`0.78%` explicit OSM!), `"Sybil-proof live URL"` (`PR_ALLOW_DEMO_BURST=1`!), `"live sensors / dispatch"`, or `"100% unbypassable PII filter"`.
- **DO NOT** use banned hype words in Unstop/video (*"revolutionary"*, *"game-changing"*, *"cutting-edge"*, *"AI-powered"*, *"seamless"*, *"next-gen"*, *"100% accurate"*).
- **DO NOT** quote pre-recorded `<25 MB` PPT RSS or synthetic `<250 ms` 50k ring-graph speed as if it were live Bengaluru Render latency.
- **DO NOT** put loud EDM, spinning 3D logo intros, or robotic TTS narration in the `3:45` demo video.
- **DO NOT** rely solely on Google Drive for video hosting (`Quota exceeded` + `>100 MB` virus warning!) — YouTube Unlisted is primary!
- **DO NOT** push untested commits directly to `main` / Render auto-deploy on `31 Dec` after `06:00 PM IST`!
- **DO NOT** let the Cold-Judge Simulator rubber-stamp `95/100` without verifying all 8 Tier-1 binary gates and real SQLite/test output.
- **DO NOT** skip archiving/verifying `K-GIS` and `BMTC/BMRCL GTFS` actual upstream URLs — never invent a source URL.

### 10.2 Failure-Mode Contingency Matrix
| Failure Mode | Immediate Recovery |
| :--- | :--- |
| **Unstop portal shows `25 Dec` closed (not extended)** | Contact organizers immediately with official listing `1806016` screenshot + `Team Shadow` details; check email/Discord/WhatsApp announcements before investing extra sprint hours. |
| **Render sleeps / errors during recording** | Capture crisp video on local unified Docker (`docker run --rm -p 8000:8000 path-rakshak`) with honest caption *"Recorded on identical local Docker build"*; fix Render separately. |
| **Render `5 GB/mo` bandwidth or `500 min/mo` build cap hit** | Build locally before pushing; keep `gzip` active (`~15,500` Bengaluru map loads per `5 GB`). Backup: deploy same `app/Dockerfile` on a second free workspace / Hugging Face Spaces (`Docker`) / Railway trial. |
| **Unstop rejects YouTube link or wants MP4** | Supply Google Drive backup (`<100 MB` — zero virus warning!) or direct H.264 `.mp4` (`ffmpeg -crf 24` if shrinking needed), keeping YouTube Unlisted in `README.md`. |
| **`gitleaks` flags a credential in history** | **STOP — DO NOT FLIP PUBLIC!** Revoke/rotate credential immediately, purge history on backup clone via `git filter-repo` if sensitive, re-run `gitleaks` until exit `0`. |
| **Teammate PC lacks Docker** | Verify `venv` + `unittest` + `npm ci && typecheck && build` + `uvicorn` locally; let CI (`.github/workflows/ci.yml` on `ubuntu-latest`) or another teammate PC run the single Docker check. |
| **Wi-Fi outage on `31 Dec`** | Hard cutoff is **`06:00 PM IST` (T-6h)**; keep 2 mobile hotspots (different carriers) + brief a second Team Shadow member with `docs/SUBMISSION_PACKAGE.md` ready as backup submitter. |

---

## 11. Lead Planner Synthesis & Conflict Debate Log

| Tension / Disagreement Between Inner Sub-Agents | Debate Summary | Final Lead Planner Decision |
| :--- | :--- | :--- |
| **`MSWA d=1` vs `classic (1/k)` default** *(Sub-Agent 2 Unstop draft vs Sub-Agent 1 code audit)* | Sub-Agent 2 repeated `README.md`'s `"MSA/MSWA"`; Sub-Agent 1 proved `csr_solver.py:720,731-732` defaults to `classic (1/k)` and `main.py` never passes `mswa`. | **Sided with code truth (`Sub-Agent 1`).** Updated every Unstop/README/video line to `classic (1/k)` default + noted `mswa` is inactive in prod for `213/213` parity. |
| **`PR_ALLOW_DEMO_BURST="1"`** *(Sub-Agent 1 anti-Sybil flag vs Sub-Agent 3 UX call)* | Sub-Agent 1 flagged it as a live Sybil hole; Sub-Agent 3 noted judges need 1-tab demo flow. | **Balanced compromise:** Keep `"1"` for Round 2 so judges can click 5-confirm smoothly, **AND** disclose it openly in Shot 7, UI tooltip, `README.md`, and Unstop Limitations (`"0"` = strict anti-burst). |
| **Cold-Judge `>= 92/100` vs Honest `86/100` Ceiling** *(Prompt vs Sub-Agent 1 vs Sub-Agent 3)* | Sub-Agent 1 capped honest score at `86.0/100`; Sub-Agent 3 warned blind `>= 92/100` causes rubber-stamping and suggested `>= 88/100` + binary gates. | **Dual-tier anti-inflation gate:** `8/8` mandatory Tier-1 binary gates + anchored Tier-2 rubric (**`>= 86/100` ship floor, `88` target, `92` stretch only**). Honesty beats fake `98/100`. |
| **Video Length `3:45` vs `4:20` & Render vs Local Docker** *(Sub-Agent 2 vs Sub-Agent 3)* | Tighter `3:45` keeps busy judges engaged; longer `4:20` adds sweep details. Live Render proves deploy; local Docker is snappier. | **`3:45` target (`<= 4:30` max)**, **pre-warmed live Render primary**, local Docker fallback **with honest caption**. |
| **Showing Warts vs Sounding Weak** *(Sub-Agent 1 vs Sub-Agent 2)* | Apologetic disclaimers weaken pitches; hiding limits destroys trust with senior evaluators. | **Engineering candor, zero apology:** Fix sloppy bugs silently; present genuine scientific/data limits as deliberate design trade-offs. |
| **GitHub Visibility Flip Timing** *(Sub-Agent 3)* | Early flip exposes uncommitted/unscanned WIP or organizer PDF; late flip risks Unstop broken link. | **Single clean flip on `Thu 31 Dec, 09:00–11:30 IST`** — strictly AFTER `gitleaks` exit `0`, offline `git bundle`, and incognito checks, BEFORE `06:00 PM IST` submit. |

---

*Synthesized cleanly from 3 independent inner sub-agent audits (`judge_skeptic`, `story_director`, `compliance_architect`) verified directly against `e:\atharva\INCURSION_2027` (`27 Dec 2026`). Zero source files outside `e:\atharva\INCURSION_2027\plans\` were created, edited, or deleted.*
