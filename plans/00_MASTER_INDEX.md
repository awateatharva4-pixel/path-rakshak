# Path Rakshak (`SC-1`) — Master Execution Index & Any-PC Orchestration Pack

> **Event:** INCURSION 2027 · Round 2 Prototype Development (`Track 5: Survival City · SC-1`)  
> **Official Round 2 Email Window:** `27 Dec 2026, 10:00 AM IST` → **`31 Dec 2026, 11:59 PM IST`** *(verify live Unstop listing `1806016` timer first — old local doc still says `25 Dec`)*  
> **Team Shadow (`KIT's College of Engineering, Kolhapur`):** Atharva Awate · Venkatesh Pai · Maahi Kabra · Tanishka Jadhav  
> **Repo:** `https://github.com/awateatharva4-pixel/path-rakshak` *(keep **private** until final Dec 31 morning `gitleaks` check & Public flip)*  
> **Planning Status:** `4/4` Standalone Plans COMPLETE (**zero source code modified during planning!**).

---

## 1. The 4 Standalone Portable Blueprints (Any-PC Executable)

Each plan below was produced by its own **4-agent planning hierarchy (`1 Main Lead + 3 Inner Sub-Agents`)** and is **100% self-contained** — hand any single `.md` file to Antigravity on any PC with this repo and it can execute that stage cleanly:

| Order | Blueprint File | Scope | Decided Execution Team | Retry / Pass Gate | Est. Time (Parallel) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1** | [01_CODE_QUALITY_AND_GITHUB_PLAN.md](01_CODE_QUALITY_AND_GITHUB_PLAN.md) (`709` L) | Phase 0 backup of 42 WIP files, `ruff`/`eslint`/`vulture`/`deptry`/`gitleaks`, `.editorconfig`/`.gitattributes` LF fix, `ci.yml`, production `assert` & silent-`except` fixes, safe modular splits | **`7` agents** (`1` Coord + `4` workers + `2` read-only auditors) | BOTH auditors `>=90/100` & `0` P0/P1 (max `2` retries) | **`~4.0–5.5h`** *(3h refactor cut line)* |
| **2** | [02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md](02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md) (`492` L) | **"Break the Road. Watch the Rescue."** 0-ms hero hook, calm 7-control panel + optional `Engineer View`, clear map hierarchy + map-only `#26323e` dusk *Safe at Night*, offline ward labels + `H/S/M` pins, `SvgFallbackMap`, 5-tab mobile nav (`>=44px`), WCAG AA fixes, 5-dot quorum guard, **plus `AttributionControl` (ODbL 1.0!) from Plan 4** | **`5` agents** (`A0` Lead + `A1` Entry/Shell + `A2` Map/Dusk/SVG + `A3` Trust/ROI/Proof + `A4` Visual/7-to-70 Auditor) | Visual + 7-to-70 + rubric **`>=90/100`** (max `2` retries) | **`~10–12h` elapsed** *(nominal `26–30h` work / `16–18h` lean)* |
| **3** | [03_INSTANT_BACKEND_AND_SCOPE_PLAN.md](03_INSTANT_BACKEND_AND_SCOPE_PLAN.md) | Pre-serialized `(raw, gz4)` byte cache (`131.8 ms → <10 ms`), `/api/base-map` `ETag`/`304` (`982.1 ms → <15 ms`), opt-in `?sparse=1` (`3.47 MB → 34.4 KB` gz), 3 new P0 demo trap fixes, `PR_STARTUP_BENCHMARK=0`, IP-free rate limit & solve semaphore, honest Dec 31 CUT list | **`7` agents** (`1` Coord + `4` workers + `2` read-only auditors) | `>=40` tests + `213/213` exact `0.00` delta + `<150 KB` gz + `<220 MB` hard RSS + BOTH `>=90/100` (max `2` retries) | **`~3.5–4.0h` elapsed** *(nominal `6.25h` / lean `3.5h`)* |
| **4** | [04_JUDGES_EYES_AND_TOP50_PLAN.md](04_JUDGES_EYES_AND_TOP50_PLAN.md) (`495` L) | Anti-vibe-coder integrity reconciliation (`classic 1/k`, `193.3 MB` peak, `relative_gap`, `12,042` K-GIS-lit / `14,376`, `0 B app-persisted PII`), `NOTICE.md` (MIT + ODbL 1.0 carve-out), `3:45` demo video script + OBS checklist, buzzword-free Unstop copy, clean incognito clone + `gitleaks` full history + T-6h submit buffer | **`6` agents across `3` teams** (`Team A` Docs/Compliance + `Team B` Video/Copy + `Team C` Clean-Clone & Cold-Judge Simulator) | **8/8 binary gates + `>=86/100` floor / `88` target / `92` stretch** (max `2` retries) | **`~4–6h`** *(incl. recording & upload)* |

---

## 2. Master Execution Flowchart (Collision-Free Order)

```mermaid
flowchart TD
    T0["PHASE 0 · Safety Checkpoint (5 min)\nCommit/tag 42 WIP files on backup/pre-plan1-wip\nVerify live Unstop timer (Dec 31 11:59 PM IST)"] --> P1

    subgraph P1["PLAN 1 · Code Quality & GitHub (7 agents)"]
        P1A["Add .editorconfig, .gitattributes (LF),\nruff, eslint, gitleaks, ci.yml"] --> P1B["Fix production asserts, silent excepts,\ndouble splitBaseGeoJson, hardcoded paths"]
        P1B --> P1G{"Dual Auditors\n>=90/100 + 0 P0/P1?"}
        P1G -->|No <=2| P1B
    end

    P1G -->|Tag: plan1-complete-green| P2

    subgraph P2["PLAN 2 · Human-First UX & Hook (5 agents)"]
        P2A["0-ms Hero Hook + 7-Control Panel\n+ Engineer View toggle (OFF default)"]
        P2B["Map Hierarchy + #26323e Dusk safe_lit\n+ AttributionControl (ODbL!) + SvgFallbackMap"]
        P2C["5-Tab Mobile Nav + WCAG AA Fixes\n+ 5-Dot Quorum + Pure-CSS Bars"]
        P2A --> P2G{"Visual / 7-to-70 Auditor\n>=90/100 (Desktop+Mobile)?"}
        P2B --> P2G
        P2C --> P2G
        P2G -->|No <=2| P2A
    end

    P2G -->|Tag: plan2-ux-green| P3

    subgraph P3["PLAN 3 · Instant Backend & Scope (7 agents)"]
        P3A["Byte Cache (raw,gz4) + BaseMap ETag/304\n+ Opt-in ?sparse=1 (34.4 KB gz)"]
        P3B["Fix 3 P0 Demo Traps (Repair Undo,\nsetCityId stale 404, custom_od null)"]
        P3C["Render Hardening: Startup Bench=0,\nIP-free Rate Limit + Semaphore"]
        P3A --> P3G{"213/213 Parity + >=40 Tests\n+ <220MB RSS + BOTH >=90/100?"}
        P3B --> P3G
        P3C --> P3G
        P3G -->|No <=2| P3A
    end

    P3G -->|Tag: plan3-instant-green| P4

    subgraph P4["PLAN 4 · Judges' Eyes & Submission (6 agents)"]
        P4A["NOTICE.md (MIT+ODbL) + Final README\n+ Exact Numbers Reconciliation"]
        P4B["Deploy Unified Docker on Render\n+ Record 3:45 Demo Video + Drive Mirror"]
        P4C{"Clean-Clone + gitleaks\n+ Cold-Judge 8/8 & >=86/100?"}
        P4A --> P4C
        P4B --> P4C
        P4C -->|No <=2| P4A
    end

    P4C -->|Dec 31 AM: Flip Public + Verify Incognito| SUB["SUBMIT ON UNSTOP\nTarget: 31 Dec, 06:00 PM IST (T-6h buffer!)"]
```

---

## 3. Honest Score Progression (Anti-Inflation Anchors)

| Stage | Est. Weighted Rubric Score | What Moves the Score |
| :--- | :---: | :--- |
| **Baseline (`27 Dec 2026`, uncommitted WIP)** | **`69.5 / 100`** | Strong real CSR engine & v5 data, dragged down by cluttered UI, 3 P0 demo traps, `3.47 MB` payloads, missing ODbL attribution, no CI, no video/live URL |
| **After Plans `1 → 2 → 3`** | **`82.0 / 100`** | Clean CI/lint/zero-drift repo, 7-to-70 hook UX + dusk *Safe at Night* + mobile nav + WCAG AA, `<10 ms` hits + `34 KB` `?sparse=1` + Render hardening + 3 P0 traps killed |
| **After Plan `4` (Target Ship)** | **`86.0 / 100` floor** *(88 target · 92 stretch)* | `NOTICE.md` + `AttributionControl` ODbL 1.0 compliance, zero-fluff honesty (`classic 1/k`, `relative_gap`, `193.3 MB` peak, `0 B app-persisted PII`), green CI + clean clone + `3:45` live proof video |

---

## 4. Hard Sacred Locks (Never Violate Across Any Plan!)
- **Frozen Binary Format:** `PRCSR001` (`csr_compact.py` / `PRCSR002` stays dormant).
- **Exact Math Parity:** `213/213` `preset_sweeps` rows (`107` pilot + `106` Bengaluru) stay **exact `0.00` delta**; `classic (1/k)` remains default (`mswa` optional only!).
- **Zero Heavy Runtime Deps:** `app/backend/requirements.txt` contains ONLY `fastapi`, `pydantic`, `uvicorn` (`0` `numpy`/`pandas`/`osmnx`/`geopandas`/`shapely`).
- **Privacy & Honesty:** `"0 B app-persisted PII"`, explicit `SIMULATED` labels on Police `#A9F2`, ER Pre-Alert, Planning ROI, and 5-Confirm Quorum.
- **No Unapproved Scope:** NO `Pune` city #3, NO external crime scraping, NO raw `sidewalk` re-bake, NO `24/7` keep-alive cron bot (`720/750` free hrs/mo), NO `orjson`.
- **Mandatory Cross-Plan Patch Carried Into Plan 2:** Add MapLibre `AttributionControl` (ODbL 1.0 legal attribution!) inside `MapCanvas.tsx` during Plan 2 execution.

---

## 5. Exact Decisions for Atharva Before Starting Execution (1 Minute)
1. **Unstop Check (Tonight):** Verify live listing `1806016` timer says `31 Dec, 11:59 PM IST` (save screenshot!).
2. **Plan 1 choices:** ESLint 9 flat config *(rec: YES)* · Retire duplicate `app/backend/contracts/api.generated.ts` *(rec: YES — keep `app/frontend/src/types/api.generated.ts` as SSOT)*.
3. **Plan 2 choices:** Map-only dusk `#26323e` in *Safe at Night* *(rec: YES)* · `Engineer View` default `OFF` *(rec: YES)* · Hero plain + quiet exact decimals *(rec: YES)*.
4. **Plan 3 choices:** Opt-in `?sparse=1` (`SPARSE_A`, `34.4 KB` gz) *(rec: YES)* · Single-origin Render Docker, NO 24/7 keep-alive *(rec: YES)* · `<150 MB` target / `<220 MB` hard RSS gate *(rec: YES)*.
5. **Plan 4 choices (with Venkatesh):** Confirm exact K-GIS portal URL/date & GTFS repo URLs for `NOTICE.md`; keep `PR_ALLOW_DEMO_BURST="1"` on Render (disclosed as demo flag); `.gitignore` internal `plans/` & check organizer PDF before flipping Public on Dec 31 morning.

---

## 6. Copy-Paste Any-PC Execution Kickoff Prompt
```text
You are executing Path Rakshak (INCURSION 2027 Track 5 SC-1) on a fresh PC with repo awateatharva4-pixel/path-rakshak.
Read plans/00_MASTER_INDEX.md first, then execute ONLY the next uncompleted plan file strictly in order:
1) plans/01_CODE_QUALITY_AND_GITHUB_PLAN.md  (tag: plan1-complete-green)
2) plans/02_HUMAN_FIRST_UX_AND_HOOK_PLAN.md  (+ MapCanvas AttributionControl for ODbL 1.0! tag: plan2-ux-green)
3) plans/03_INSTANT_BACKEND_AND_SCOPE_PLAN.md (tag: plan3-instant-green)
4) plans/04_JUDGES_EYES_AND_TOP50_PLAN.md     (Cold-Judge gate: 8/8 binary + >=86/100 floor)

Respect every Sacred Lock in Section 4 (PRCSR001 frozen, 213/213 exact 0.00 delta, zero heavy runtime deps, 0 B app-persisted PII, SIMULATED badges, keep repo private until final Plan 4 gitleaks pass). Follow each plan's exact agent team structure, file ownership, commands, and retry-capped audit gates. Report verified outputs only.
```
