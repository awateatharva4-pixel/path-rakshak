# Plan 1 of 4: Code Quality, GitHub Best-Practice Tooling & Repo Organization

> **Project:** Path Rakshak — `INCURSION 2027`, Track 5 (`SC-1`: Survival City)  
> **Team:** Team Shadow  
> **Deadline:** **31 December 2026, 11:59 PM IST** (Plan 1 budget: **`4h 00m` lean / `5h 30m` nominal / `7h 15m` hard cap**)  
> **Rubric Target:** Code Quality & Engineering Standards (**20% of Round 2 evaluation**)  
> **Portability Guarantee:** 100% self-contained ("any-PC executable"). Any Antigravity agent on any Windows/macOS/Linux laptop with a clone of this repo can execute this blueprint end-to-end with zero missing context.  
> **Status:** PLANNING BLUEPRINT ONLY — no source files in `app/`, `docs/`, `README.md`, or `render.yaml` were modified to create this plan.

---

## Table of Contents

1. [Context Capsule (For Any PC / Any Antigravity)](#1-context-capsule-for-any-pc--any-antigravity)
2. [Curated GitHub Tooling & Reference Repository Matrix](#2-curated-github-tooling--reference-repository-matrix)
3. [Current Codebase Diagnostic (`file:line` Verified)](#3-current-codebase-diagnostic-fileline-verified)
4. [Decided Target Repository & Folder Architecture](#4-decided-target-repository--folder-architecture)
5. [Exact Agentic Execution Team Design](#5-exact-agentic-execution-team-design)
6. [Visual Mermaid Diagrams](#6-visual-mermaid-diagrams)
7. [Step-by-Step Executable Roadmap (Any-PC Instructions)](#7-step-by-step-executable-roadmap-any-pc-instructions)
8. [Copy-Paste Execution Prompt](#8-copy-paste-execution-prompt)
9. [Anti-Bloat "Do NOT Do" List, Trade-Off Decisions & Risk Register](#9-anti-bloat-do-not-do-list-trade-off-decisions--risk-register)

---

## 1. Context Capsule (For Any PC / Any Antigravity)

### 1.1 Project & Team Identity
- **System:** Path Rakshak — deterministic zero-PII, CSR-backed urban corridor recovery & fault-resilient routing engine serving both a FastAPI backend and a React + TypeScript + Vite + MapLibre SPA from a single Docker origin (`./render.yaml` → `./app/Dockerfile`).
- **Hackathon Context:** `INCURSION 2027`, Track 5 (`SC-1`: Survival City), Round 2 deadline **31 December 2026, 11:59 PM IST**.
- **Team Shadow Ownership Alignment:** Core backend/solver (`app/backend/`), offline data baker (`app/baker/`), frontend SPA (`app/frontend/`), tests & verification (`app/tests/`), docs/infra (`README.md`, `docs/`, `render.yaml`).
- **GitHub Visibility:** **KEEP `origin` PRIVATE** until official hackathon submission. (Branches present: `main`, `origin/main`, `origin/docs/db-v5`.)

### 1.2 Verified Local Baseline (Checked 27 Dec 2026)

| Metric | Verified Value | How Verified |
|---|---|---|
| Tracked files (`git ls-files`) | **91 files** | PowerShell `(git ls-files).Count` |
| Uncommitted entries (`git status --porcelain`) | **42 entries** (33 `M`, 3 `R` → `docs/archive/`, 5+ untracked: `LICENSE`, `app/frontend/.env.example`, `app/frontend/src/vite-env.d.ts`, `docs/PathRakshak_Database_Clean_Summary_Venkatesh.md`, `docs/audit_v5_team2_scorecard.md`) | `git status --porcelain` |
| Latest commit on `main` | `39cab9c` (`feat(frontend): sync latest v5 maahi_frontend_prototype.html...`) | `git log -n 5 --oneline` |
| Test suite baseline | **`35/35` passing** (`python -m unittest discover -s app/tests -v`) | Ground-truth baseline from repo docs (`README.md:105`) |
| CSR numerical parity | **`213/213` exact parity (`0.00` delta)** across `synthetic_pilot` & `bengaluru` | Verified in `app/tests/test_csr_parity.py:70-115` |
| Frontend TypeScript / Vite build | **`0` TS errors, clean Vite build** | Baseline state before Plan 1 |
| Runtime dependencies (`app/backend/requirements.txt`) | **4 lines** (`fastapi`, `pydantic`, `uvicorn[standard]` / `uvicorn` platform-split) | Direct `read_file` |
| Baker dependencies (`app/baker/requirements_baker.txt`) | **3 lines** (`numpy`, `scipy`, **dev-only**) | Direct `read_file` |
| Frontend dependencies (`app/frontend/package.json`) | **5 runtime deps** (`lucide-react`, `maplibre-gl`, `react`, `react-dom`, `react-router-dom`) + **5 devDeps** | Direct `read_file` |
| Reference dev PC toolchain | Python `3.12.10`, Node `v24.19.0`, npm `11.17.0`, git `2.56.0.windows.4` | Shell check (do NOT hardcode to these exact patch versions) |
| Tracked files >500 KB | `Incursion2027_Track5_Survival_City.pdf` (2.94 MB), `Path_Rakshak_SC1_Incursion2027.pdf` (548 KB), `Path_Rakshak_SC1_Incursion2027.pptx` (3.91 MB), `app/data/bengaluru/base_map.geojson` (5.92 MB), `city_csr.bin` (1.52 MB), `city_graph.sqlite` (8.12 MB) | `git ls-files` size scan |
| Large local files already `.gitignore`d | `*.mp4` (~165 MB), `*.zip`, `incoming_v5/`, `app_data_dec15_backup/`, `app/_backup_data_dec15/`, Track 1–4 PDFs, `Incursion2027_Idea_Submission_Template_Final.pptx` | `.gitignore:28-40` |

### 1.3 Sacred Invariants — MUST NEVER BREAK
1. **`PRCSR001` Binary Contract Frozen:** `app/backend/data_store.py:19-22, 61-152` (`b"PRCSR001"`, version `1`, header `<8sIIIIII`) and `app/baker/bake_graph.py:205`. Do **NOT** swap runtime to `PRCSR002` (`app/baker/csr_compact.py`). Keep `csr_compact.py` intact as documented post-Round-2 opt-in (`docs/audit_v5_team2_scorecard.md:4,19`).
2. **`213/213` Exact `0.00` Parity:** Do **NOT** reorder floating-point expressions or loops in `app/backend/csr_solver.py:706-1089` (`evaluate_city_msa`).
3. **`0B PII` & Ephemeral Quorum Guard:** `app/backend/models.py:60,85,109,123,427` (`pii_stored_bytes: Literal[0] = 0`), `app/backend/main.py:356,893`, and `app/backend/quorum_guard.py:24-86`.
4. **Zero Heavy GIS/Scientific Deps in Runtime:** Never add `numpy`, `scipy`, `pandas`, `osmnx`, `geopandas`, or `shapely` to `app/backend/requirements.txt` or import them in `app/backend/` (enforced by AST tests at `app/tests/test_api.py:21` and `app/tests/test_quorum.py:33`).
5. **Defensive HTTP & Path-Traversal Guards:** Keep `_StrictGZipMiddleware` (`main.py:164-185`), `_accepts_gzip` (`main.py:209-244`), and `candidate.is_relative_to(dist_root)` (`main.py:958`) intact.
6. **Never touch `.env` / secrets / local backups / `app/data/**`:** Never run `git clean -fdx` or `git add -A` blindly.

---

## 2. Curated GitHub Tooling & Reference Repository Matrix

Every URL, CLI command, and role below was verified directly via live search (`search_web`). Star counts omitted where not directly returned by snippets. **Every adopted dev/CI tool adds ZERO bytes to runtime containers or production JS bundles.**

### 2.1 Quality, Audit, Contract & CI Tooling Matrix

| Tool | Verified GitHub URL & Docs | Official Role | Install Cost / CLI Command | Runtime Bloat | Decision & Rationale (4-Day Window) |
|---|---|---|---|---|---|
| **Ruff** | [astral-sh/ruff](https://github.com/astral-sh/ruff) · [docs.astral.sh/ruff](https://docs.astral.sh/ruff/) | Python linter + formatter + import sorter (replaces Flake8, Black, isort, pyupgrade) | Low (`pip install ruff`) · `ruff check .` & `ruff format --check .` via `[tool.ruff]` in `pyproject.toml` | **0** (dev/CI) | **MUST ADOPT NOW.** Fastest single-tool win; replaces 4 legacy Python tools cleanly. |
| **Vulture** | [jendrikseipp/vulture](https://github.com/jendrikseipp/vulture) | Python dead-code finder (unused vars, imports, funcs, classes) | Low (`pip install vulture`) · `vulture app/ --min-confidence 80 --exclude tests/` | **0** (dev/CI) | **MUST ADOPT (one-time audit + advisory).** Whitelist FastAPI route handlers & `csr_compact.py` (`PRCSR002`). |
| **Deptry** | [osprey-oss/deptry](https://github.com/osprey-oss/deptry) *(migrated from `fpgmaas/deptry`)* · [deptry.com](https://deptry.com/) | Checks unused/missing/transitive Python dependencies | Low (`pip install deptry` in active venv) · `deptry app/backend --requirements-files app/backend/requirements.txt` | **0** (dev/CI) | **MUST ADOPT (one-time audit).** Cryptographically proves lean runtime `requirements.txt` claim (check baker separately). |
| **pytest + pytest-cov** | [pytest-dev/pytest](https://github.com/pytest-dev/pytest) · [pytest-dev/pytest-cov](https://github.com/pytest-dev/pytest-cov) | Coverage wrapper around existing stdlib `unittest` suite | Trivial (`pip install pytest-cov`) · `pytest --cov=app/backend --cov-report=term-missing app/tests` | **0** (dev/CI) | **MUST ADOPT (CI metric).** Keep `python -m unittest discover -s app/tests -v` as primary zero-dep runner; use `pytest-cov` in CI for quantified coverage %. |
| **ESLint (Flat Config) + TS + React Hooks** | [eslint/eslint](https://github.com/eslint/eslint) · [typescript-eslint/typescript-eslint](https://typescript-eslint.io/) · `eslint-plugin-react-hooks` (`facebook/react`) | Standard TS/React linter (`eslint.config.mjs` with `reactHooks.configs.flat.recommended`) | Medium (`npm i -D eslint @eslint/js typescript-eslint eslint-plugin-react-hooks eslint-plugin-react-refresh`) · `npm --prefix app/frontend run lint` | **0** (dev/CI) | **DECIDED FRONTEND LINTER.** Catches real `MapCanvas.tsx:53-73,352` hook bug; highest judge recognition. Do **NOT** pair with Biome. |
| **Biome** | [biomejs/biome](https://github.com/biomejs/biome) · [biomejs.dev](https://biomejs.dev/) | All-in-one Rust linter + formatter for JS/TS/JSON/CSS | Low (`npm i -D --save-exact @biomejs/biome`) · `npx @biomejs/biome ci .` | **0** (dev/CI) | **ALTERNATIVE ONLY (DO NOT install alongside ESLint).** Faster setup, but weaker deep TS/React ecosystem recognition than ESLint flat config. Deferred post-hackathon. |
| **Prettier** | [prettier/prettier](https://github.com/prettier/prettier) · [prettier.io](https://prettier.io/docs/en/) | JS/TS/CSS/MD formatter | Low (`npm i -D prettier`) | **0** (dev/CI) | **SKIP FOR NOW.** Avoids ESLint/Prettier rule conflicts; `.editorconfig` + `.gitattributes` solve urgent LF/CRLF + indent issues in 2 min. |
| **Knip** | [webpro-nl/knip](https://github.com/webpro-nl/knip) · [knip.dev](https://knip.dev/) | Unused files, exports, and `package.json` deps finder (built-in Vite plugin) | Zero-install (`npx knip --no-exit-code`; Node `>=20.19.0`) | **0** (dev/CI) | **MUST ADOPT (report-only audit).** Surfaces dead exports/components safely without blind deletions. |
| **openapi-typescript** | [openapi-ts/openapi-typescript](https://github.com/openapi-ts/openapi-typescript) · [openapi-ts.dev](https://openapi-ts.dev/) | Generates static TS types from `openapi.json` | Zero-install (`npx openapi-typescript app/backend/contracts/openapi.json -o ...`) | **0** (types only) | **ADOPT FOR CONTRACT VERIFICATION.** Keeps `openapi.json` → TS 100% synced. Skip `openapi-fetch` (adds runtime dep unnecessarily). |
| **Gitleaks** | [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) · `gitleaks/gitleaks-action@v3` | Secret scanner for git history & working tree | Low (CLI binary / CI action with `fetch-depth: 0`) · `gitleaks git --source=. --verbose` or `gitleaks dir . --redact` | **0** (dev/CI) | **MUST ADOPT NOW.** Prevents accidental API key/token exposure before judges inspect the repo. |
| **pre-commit** | [pre-commit/pre-commit](https://github.com/pre-commit/pre-commit) · [pre-commit.com](https://pre-commit.com/) | Local git hook manager (`.pre-commit-config.yaml`) | Low (`pip install pre-commit`) · `pre-commit run --all-files` | **0** (dev/CI) | **OPTIONAL (opt-in for teammates).** Nice hygiene signal; never block a teammate mid-demo. |
| **EditorConfig** | [editorconfig.org](https://editorconfig.org/) | Cross-editor formatting defaults (LF, UTF-8, indents) | Zero install (15-line file) | **0** | **MUST ADOPT NOW.** Immediately stops Windows/Linux indentation & line-ending churn. |
| **GitHub Actions Core** | `actions/checkout@v7` · `actions/setup-python@v7` · `actions/setup-node@v7` | Automated CI runner (`.github/workflows/ci.yml`) | Zero install (ESM v7 requires runner `>=v2.327.1`; `ubuntu-latest` hosted handles this) | **0** (CI only) | **MUST ADOPT NOW.** Green CI badge on `README.md` is the #1 60-second rubric signal. *(Verify first run for any runner notice; drop back to verified tag if self-hosted.)* |
| **Pyright** | [microsoft/pyright](https://github.com/microsoft/pyright) | Fast static Python type checker | Medium (`pip install pyright` / `npm`) | **0** (dev/CI) | **OPTIONAL (advisory only).** Pick Pyright OR Mypy, never both. Skip strict typing in 4-day sprint. |
| **Mypy** | [python/mypy](https://github.com/python/mypy) | Reference Python static type checker | Medium (`pip install mypy`) · `mypy app/backend --ignore-missing-imports` | **0** (dev/CI) | **SKIP/DEFER (or advisory only).** Heavy annotation churn for low Round 2 ROI; `pyproject.toml` can include a minimal non-blocking `[tool.mypy]` stub if desired. |
| **Playwright** | [microsoft/playwright](https://github.com/microsoft/playwright) | Headless browser E2E testing | **HIGH** (~150–300 MB Chromium + ~100–120 MB driver; Docker ~900 MB–1.5 GB+) | **0** prod, **HUGE** CI bloat | **SKIP/DEFER.** Headless WebGL MapLibre rendering is flaky in CI. Rely on `35/35` unit/API/parity + `tsc` + `vite build` + recorded demo. |

### 2.2 Reference Architecture Repos (Surgical Borrowing Only — NO Rewrites!)
- **[zhanymkanov/fastapi-best-practices](https://github.com/zhanymkanov/fastapi-best-practices):** Borrow *only* `pyproject.toml` + Ruff baseline, typed config conventions, and clean helper separation when extracting `cache.py` / `benchmark.py`. Do **NOT** rewrite `app/backend/` into domain-driven folders 4 days before submission.
- **[alan2207/bulletproof-react](https://github.com/alan2207/bulletproof-react):** Borrow *only* clean separation of transport client vs offline mock store (`src/api/mockFaultStore.ts`) and keeping UI components decoupled from data fetching. Do **NOT** move every existing page/component across new feature directories.

### 2.3 Judge 60-Second Repo Audit Checklist
| "Vibe Coder" Red Flags (Avoid!) | "Senior Engineer" Signals (Deliver in Plan 1!) |
|---|---|
| 1,500+ line monoliths mixing math, caching, benchmarks, HTTP, UI | Focused modules with clear sacred boundaries + README note explaining core solver locality |
| Dead duplicate files (`app/render.yaml`, duplicate `api.generated.ts` differing by CRLF) | Single source of truth (`render.yaml`, `openapi.json`, `.gitattributes` LF normalization) |
| Hardcoded local paths (`e:\atharva\INCURSION_2027`) | 100% relative paths + `scripts/check_prereqs.ps1`/`.sh` |
| Missing `pyproject.toml`, ESLint, `.editorconfig`, CI workflow | Green GitHub Actions CI badge + `ruff` + `eslint` + `deptry` + `gitleaks` |
| Silent `except Exception: pass` & production `assert` | Structured `logging` + explicit `RuntimeError`/`HTTPException` |
| Uncommitted 42-file dump or single mega-commit | Clean atomic Conventional Commits (`checkpoint`, `chore(tooling)`, `chore(cleanup)`, `fix(contracts)`) |
| Missing `LICENSE`, `.env.example`, or reproducible commands | Present `LICENSE`, `app/frontend/.env.example`, copy-paste Quickstart + `35/35` & `213/213` parity proof |

---

## 3. Current Codebase Diagnostic (`file:line` Verified)

> **Line-Count Accuracy Note:** Earlier directory-scan summaries undercounted blank lines (e.g., PowerShell `Measure-Object -Line` vs total file lines). Total line counts below were verified directly via `read_file` and `[System.IO.File]::ReadAllLines`.

### 3.1 Confirmed Code Smells & Defects

#### Backend (`app/backend/`)
| File & Line(s) | Total Lines | Confirmed Smell / Defect | Severity |
|---|---:|---|---|
| `app/backend/csr_solver.py:1294, 1420, 1454` | 1,658 | Production `assert r_meta is not None` (silently stripped under `python -O`) | P1 |
| `app/backend/main.py:650` | 965 | Production `assert dst_set is not None` (stripped under `python -O`) | P1 |
| `app/backend/main.py:129-131` | — | Silent `except Exception:` swallowing startup benchmark failures without logging | P1 |
| `app/backend/csr_solver.py:1554-1555` | — | Silent `except Exception: pass` in `measure_process_rss_mb` | P2 |
| `app/backend/config.py:77-78` | 83 | Ad-hoc `print(..., file=sys.stderr)` + `warnings.warn()` instead of `logging` | P2 |
| `app/backend/csr_solver.py:706-1089` | — | God-function `evaluate_city_msa` (384 L) — **SACRED PARITY LOOP: DO NOT SPLIT** | Info (Frozen) |
| `app/backend/csr_solver.py:1095-1503` | — | God-function `rank_repair_roi` (409 L) — **DO NOT REWRITE** | Info (Frozen) |
| `app/backend/main.py:469-898` | — | God-function `simulate` (430 L) — defer full split post-Round-2 | Info (Defer) |
| `app/backend/csr_solver.py:1563-1658` | — | `benchmark_50k_csr_ms` bundled inside hot routing solver | P2 |
| `app/backend/csr_solver.py:37-38, 813, 1066-1071, 1259, 1289, 1330, 1372, 1402, 1405, 1478` | — | Constants (`MAX_BPR_RATIO`, `_FLOW_CACHE_MAX_ENTRIES`) misplaced vs `config.py:38-41`; magic numbers (`0.30`, `1e-12`, `0.05`, `1e-6`) | P2 |
| `app/backend/scripts/export_openapi.py:29-54, 92-110, 119-130, 156-162` | 168 | Hand-maintained duplicate FastAPI app (`build_contract_app`), hardcoded TS union literals, writes ONLY to `app/backend/contracts/api.generated.ts` (misses frontend copy!) | P1 |
| `app/backend/data_store.py:19-22, 61-152` | 713 | `PRCSR001` loader — **SACRED FROZEN CONTRACT** | Sacred |

#### Baker (`app/baker/`)
| File & Line(s) | Total Lines | Confirmed Smell / Defect | Severity |
|---|---:|---|---|
| `app/baker/bake_graph.py:133-134, 143-144` | 263 | `wards_file = next(..., None)` passed to `build_clustered_wards` with **no `None` guard** | P1 |
| `app/baker/bake_graph.py:78` | — | Inline `import csv` inside `bake_city` | P3 |
| `app/baker/corridor_grouper.py:14-16` | 894 | Bare sibling imports + private cross-module import `from validate_bake import _tarjan_largest_scc` | P2 |
| `app/baker/bake_graph.py:75,112,117,126,131,163,165,195,201,203,205,247` | — | `print()` instead of `logging` | P3 |
| `app/baker/csr_compact.py:1-66` | 526 | `PRCSR002` encoder/decoder intentionally **inactive** post-Round-2 opt-in (do NOT delete!) | Info (Keep) |

#### Frontend (`app/frontend/`)
| File & Line(s) | Total Lines | Confirmed Smell / Defect | Severity |
|---|---:|---|---|
| `app/frontend/src/api/client.ts:475-481, 502-508, 514-520` + `MapCanvas.tsx:370` | 596 / 615 | **Wasted double `splitBaseGeoJson` pass** on 14k+ Bengaluru features (splits, re-flattens, then splits again on every city load!) | P1 |
| `app/frontend/src/api/client.ts:418-420, 438-440, 461-464, 511-523` | — | Silent fallback to mock data swallows real HTTP 5xx/404 errors (inconsistent with `simulate`/`reportFault`/`resetFaults` at `542-546, 565-568, 591-594`) | P1 |
| `app/frontend/src/api/client.ts:218-402, 334` | — | 185 L stateful offline mock fault store embedded inside HTTP client; burst nonce mutation `` `${req.ephemeral_nonce}_b${i}_${Date.now()}` `` breaks idempotent semantics in mock mode | P2 |
| `app/frontend/src/components/map/MapCanvas.tsx:53-73, 352` | — | `useEffect` reads `baseMap?.center` / `baseMap?.zoom` with empty `[]` deps (`react-hooks/exhaustive-deps` violation) + hardcoded Kolhapur fallback `[74.24, 16.701]` while default city is `synthetic_pilot` | P1 |
| `app/frontend/src/components/map/MapCanvas.tsx:335-337` | — | Bare `catch { setWebglFailed(true); }` swallows WebGL init error without logging | P2 |
| `app/frontend/src/components/map/MapCanvas.tsx:398-411` | — | Loops `map.removeFeatureState` per ID instead of bulk `map.removeFeatureState({ source: "corridors" })` | P2 |
| `app/frontend/src/api/client.ts:84,120` + `AppContext.tsx:126,129` | 348 | `window.setTimeout` / `clearTimeout` instead of `globalThis` | P3 |
| `app/frontend/src/api/mockData.ts:1-1005` | 1,005 | Monolithic hardcoded fixture blob — leave functional, ignore in strict lint noise | Info (Defer) |

#### Duplication, Hygiene & Portability Gaps
| Issue | Exact Evidence | Impact |
|---|---|---|
| **Duplicate `api.generated.ts` (ZERO semantic drift!)** | `app/backend/contracts/api.generated.ts` (11,915 B, **LF**) vs `app/frontend/src/types/api.generated.ts` (12,333 B, **CRLF**) — exact 418 B delta = 418 line endings! | Phantom diffs & manual copy risk |
| **Duplicate `BoundedLRU` + invalidation** | `csr_solver.py:95-155` vs `main.py:67-97` & `main.py:110-113` vs `322-325` | Maintainability duplication |
| **Duplicate `BPR` & edge-cut checks** | `csr_solver.py:486-491,523-528,786-789,889-892,912-915` + `main.py:260-265`; `csr_solver.py:283-290,1174-1182` + `main.py:766-769` | Low-priority cleanup (defer math touch!) |
| **Duplicate `FORBIDDEN_IMPORTS` constant** | `app/tests/test_api.py:21` vs `app/tests/test_quorum.py:33` | Easy shared-helper extraction |
| **Duplicate hardcoded gate IDs in mock** | `app/frontend/src/api/client.ts:250-251` vs `345-346` | Extract inside `mockFaultStore.ts` |
| **Duplicate `render.yaml`** | Root `render.yaml:1-26` (canonical) vs `app/render.yaml:1-19` (`DEPRECATED LOCATION`, missing `PR_CORS_ORIGINS` comment) | Judge confusion |
| **Hardcoded local Windows paths** | `README.md:79` (`e:\atharva\INCURSION_2027`) + `API_CONTRACT.md:3` (`file:///e:/atharva/INCURSION_2027/app/backend/models.py`) | Breaks portability on other PCs |
| **CRLF/LF mix across repo** | CRLF: `app/frontend/package.json`, `tsconfig.json`, `vite.config.ts`, `src/types/api.ts`, `src/types/api.generated.ts`, `docs/audit_v5_team2_scorecard.md`. LF: `README.md`, `render.yaml`, `app/Dockerfile`, `.gitignore`, `client.ts`, `MapCanvas.tsx` | Noise in diffs & CI |
| **Missing configs (all confirmed absent)** | `pyproject.toml`, `.editorconfig`, `.gitattributes`, `.github/workflows/ci.yml`, `app/frontend/eslint.config.mjs`, `.pre-commit-config.yaml`, `requirements-dev.txt`, `scripts/check_prereqs.*`, `scripts/check_openapi_sync.py` | Major 20% rubric gap |
| **`.gitignore` missing tool caches** | Needs `.ruff_cache/`, `.mypy_cache/`, `.coverage`, `coverage/`, `htmlcov/`, `.eslintcache`, `*.bak`, `.plan1_baseline/` | Risk of committing caches |

### 3.2 Honest "Leave Alone vs Surgical Refactor vs Zero-Risk Hygiene" Matrix

| Category | Items | Why |
|---|---|---|
| **Leave Alone (Sacred / High Risk)** | `PRCSR001` binary format (`data_store.py:19-22,78`, `bake_graph.py:205`); `evaluate_city_msa` & `rank_repair_roi` math order (`csr_solver.py:706-1503`); `quorum_guard.py:24-86`; `_StrictGZipMiddleware`/`serve_spa` (`main.py:164-185,209-244,958`); `requirements.txt` & `requirements_baker.txt`; `csr_compact.py` (`PRCSR002` inactive); `MapCanvas.tsx` WebGL init lifecycle; `mockData.ts` | Zero risk of breaking `213/213` parity, `0B PII`, Render Docker deploy, or MapLibre rendering 4 days before deadline. |
| **Safe Surgical Refactor (Phase 3/4)** | Replace 4 `assert`s with explicit errors + add `logging` in silent `except` & `config.py:77`; fix `bake_graph.py:78,134`; extract `BoundedLRU` → `app/backend/cache.py` & `benchmark_50k_csr_ms` → `app/backend/benchmark.py` (with re-export shim); extract `mockFaultStore.ts` out of `client.ts` & eliminate double `splitBaseGeoJson` pass; log WebGL error & bulk `removeFeatureState` in `MapCanvas.tsx`; move `FORBIDDEN_IMPORTS` → `app/tests/_constants.py`; make `client.ts` consistently log/rethrow HTTP 5xx | High code-quality & perf ROI with crisp unit/build verification and instant rollback. |
| **Zero-Risk Hygiene (Phase 2/3/5)** | Add `.editorconfig`, `.gitattributes`, `pyproject.toml`, `requirements-dev.txt`, `app/frontend/eslint.config.mjs`, `app/frontend/knip.json`, `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, `scripts/check_prereqs.ps1`/`.sh`, `scripts/check_openapi_sync.py`; harden `.gitignore`; fix hardcoded paths in `README.md:79` & `API_CONTRACT.md:3`; resolve `app/render.yaml` deprecation note; unify/sync `api.generated.ts` with LF | Massive judge rubric boost (**20% Code Quality**) with **0** changes to solver math or runtime deps. |

---

## 4. Decided Target Repository & Folder Architecture

Surgical **before → after** structure (zero reckless folder rewrites; `app/Dockerfile` context `./app` remains 100% intact!):

```text
INCURSION_2027/
├── .editorconfig                          # [NEW] UTF-8, LF default, py=4sp, ts/tsx/json=2sp
├── .gitattributes                         # [NEW] * text=auto eol=lf; *.ps1/*.bat eol=crlf; binary locks
├── .gitignore                             # [MOD] + .ruff_cache/, .mypy_cache/, .coverage, .eslintcache, .plan1_baseline/
├── .pre-commit-config.yaml                # [NEW] opt-in hooks: ruff, check-yaml, large-files, detect-private-key
├── .github/
│   └── workflows/
│       └── ci.yml                         # [NEW] backend + frontend + security-hygiene + docker-smoke (PR/main)
├── pyproject.toml                         # [NEW] [tool.ruff], [tool.pytest.ini_options], [tool.vulture], [tool.deptry]
├── requirements-dev.txt                   # [NEW] DEV/CI ONLY: ruff, pytest, pytest-cov, vulture, deptry, pre-commit
├── LICENSE                                # [KEEP]
├── README.md                              # [MOD] Fix hardcoded path line 79, add CI badge + Dev Tooling section
├── API_CONTRACT.md                        # [MOD] Fix hardcoded file:/// path line 3
├── render.yaml                            # [KEEP] Canonical Unified Docker Blueprint
├── docs/                                  # [KEEP] Active summaries + archive/ (no deletion of local history)
├── plans/                                 # [KEEP] Blueprints 01..04
├── scripts/
│   ├── check_prereqs.ps1                  # [NEW] Read-only Windows PS 5.1/7+ prereq validator
│   ├── check_prereqs.sh                   # [NEW] Read-only Linux/macOS POSIX prereq validator
│   └── check_openapi_sync.py              # [NEW] Deterministic app.backend.main:app.openapi() drift gate
└── app/
    ├── Dockerfile                         # [KEEP UNTOUCHED] Lean runtime image (context: ./app)
    ├── render.yaml                        # [KEEP w/ DEPRECATED banner — OR remove after confirming Render dashboard]
    ├── backend/
    │   ├── requirements.txt               # [KEEP UNTOUCHED] Strictly 4 lines (fastapi, pydantic, uvicorn)
    │   ├── config.py                      # [MOD] Logging instead of print() + optional MAX_BPR_RATIO constant
    │   ├── cache.py                       # [NEW - Phase 4 Split 1] Shared BoundedLRU + city invalidation
    │   ├── benchmark.py                   # [NEW - Phase 4 Split 1] benchmark_50k_csr_ms (re-exported in csr_solver.py)
    │   ├── csr_solver.py                  # [MOD - minimal] Replace 3 asserts + log RSS except + re-export shim (MATH FROZEN!)
    │   ├── main.py                        # [MOD - minimal] Replace 1 assert + log startup benchmark except + use cache.py
    │   ├── data_store.py                  # [KEEP UNTOUCHED] PRCSR001 frozen
    │   ├── models.py                      # [KEEP UNTOUCHED] 0B PII frozen
    │   ├── overlays.py                    # [KEEP]
    │   ├── quorum_guard.py                # [KEEP UNTOUCHED] Security-critical
    │   ├── scripts/export_openapi.py      # [MOD - Phase 5] Emit LF to frontend/src/types/api.generated.ts (or dual sync)
    │   └── contracts/
    │       ├── openapi.json               # [SSOT] Verified by scripts/check_openapi_sync.py --check
    │       └── api.generated.ts           # [SYNCED w/ LF or retired cleanly once README link updated]
    ├── baker/
    │   ├── requirements_baker.txt         # [KEEP UNTOUCHED] 3 lines (dev-only)
    │   ├── bake_graph.py                  # [MOD - minimal] Move import csv up + guard wards_file is None
    │   ├── csr_compact.py                 # [KEEP UNTOUCHED] Documented inactive PRCSR002 opt-in
    │   └── *.py                           # [MOD - safe ruff --fix only, zero schema/bake change]
    ├── data/                              # [FROZEN READ-ONLY] bengaluru + synthetic_pilot PRCSR001 bundles
    ├── frontend/
    │   ├── eslint.config.mjs              # [NEW] ESLint 9 flat config (TS + React Hooks + Refresh)
    │   ├── knip.json                      # [NEW] Report-only dead-export/dep scanner config
    │   ├── package.json                   # [MOD] Add lint/lint:fix/knip scripts + devDeps ONLY (zero runtime dep churn)
    │   ├── package-lock.json              # [MOD] DevDeps lock update
    │   └── src/
    │       ├── api/
    │       │   ├── client.ts              # [MOD] Consistent 5xx handling + single GeoJSON parse + import mockFaultStore
    │       │   ├── mockFaultStore.ts      # [NEW - Phase 4 Split 2] Extracted 185 L mock fault store + gate ID constants
    │       │   └── mockData.ts            # [KEEP]
    │       ├── components/map/
    │       │   └── MapCanvas.tsx          # [MOD - minimal] Remove 2nd splitBaseGeoJson, log WebGL err, bulk removeFeatureState
    │       ├── types/
    │       │   ├── api.ts                 # [KEEP]
    │       │   └── api.generated.ts       # [SYNCED LF] Single frontend generated contract
    │       └── ...                        # [KEEP]
    └── tests/
        ├── _constants.py                  # [NEW] Shared FORBIDDEN_IMPORTS AST set
        ├── test_api.py                    # [MOD] Import shared FORBIDDEN_IMPORTS
        ├── test_quorum.py                 # [MOD] Import shared FORBIDDEN_IMPORTS
        └── test_csr_parity.py             # [KEEP] 213/213 exact 0.00 parity gate
```

---

## 5. Exact Agentic Execution Team Design

**Decided Size: `7 Agents Total` = `1 Coordinator (C-0) + 4 Disjoint Parallel Workers (W-A, W-B, W-C, W-D) + 2 Independent Read-Only Auditors (A-1, A-2)`**  
*(Low-concurrency laptop fallback: fold `W-D` into `W-A` → `1 + 3 + 2 = 6` agents, or run workers sequentially under `C-0` + 1 merged Auditor.)*

### 5.1 Why `1 + 4 + 2` Is Optimal
- **Why NOT 1 agent?** Context pollution across Python + React/TS + GitHub Actions + PowerShell/Linux portability, zero parallelism in Phases 2–3, and severe **"grade your own homework" bias**.
- **Why NOT 10–15 agents?** Plan 1 is a lean repo (`requirements.txt` = 4 L, `package.json` = 26 L) inside a 4-day deadline with 3 more plans queued. More agents cause lock contention on `pyproject.toml`/`package.json` and extra token burn with zero wall-time gain.
- **Why `1 + 4 + 2`?** Each worker owns a **strictly disjoint directory zone** (zero write collisions!), matching Team Shadow's natural repo boundaries, while two fresh-context read-only auditors enforce independent sign-off (`>=90/100` each).

### 5.2 Roster, Permissions, Skills & Disjoint File Ownership

| Agent ID | Role | Team | Model / Permission Tier | Tools / Skills | Exact Write Ownership (Disjoint!) | Handoff Artifact |
|---|---|---|---|---|---|---|
| **C-0** | Coordinator & Git Gatekeeper | Command | High-reasoning · **Sole Git commit/tag/merge writer** (no direct app edits except cherry-pick/revert) | Git CLI, diff boundary checks, subagent dispatch | Git branches/tags (`backup/pre-plan1-wip`, `feat/plan1-quality-tooling`, `plan1-p*`), `.plan1_baseline/` (gitignored scratch) | `baseline_manifest.json`, `defect_manifest.json`, `plan1_handoff_report.md` |
| **W-A** | Repo, CI & Hygiene Engineer | Infra | Fast-mid · Read/Write root configs & docs only | File edit, YAML/TOML/link check, `karpathy-guidelines` | `.github/workflows/ci.yml`, `pyproject.toml`, `requirements-dev.txt`, `.editorconfig`, `.gitattributes`, `.pre-commit-config.yaml`, `.gitignore`, `README.md`, `API_CONTRACT.md` | `worker_a_report.md` (changed files + YAML/TOML parse logs) |
| **W-B** | Backend & Contract Engineer | Core | Mid-high · Read/Write `app/backend/` & `app/tests/` only | `unittest`, `pytest-cov`, `ruff`, `vulture`, `deptry`, OpenAPI export | `app/backend/*.py`, `app/backend/scripts/**`, `app/backend/contracts/openapi.json` (+ synced TS), `app/tests/**`, `scripts/check_openapi_sync.py` | `worker_b_report.md` (`35/35`, coverage %, OpenAPI SHA-256, `deptry` output) |
| **W-C** | Frontend & Static-Analysis Engineer | UI | Mid-high · Read/Write `app/frontend/` only | Node/npm, `tsc`, ESLint 9, `knip`, Vite build | `app/frontend/eslint.config.mjs`, `app/frontend/knip.json`, `app/frontend/package.json` (scripts + devDeps only), `app/frontend/package-lock.json`, `app/frontend/src/**` | `worker_c_report.md` (`typecheck`, `lint`, `build`, `knip` summary) |
| **W-D** | Portability & Baker-Check Engineer | Ops/Data | Mid · Read/Write `scripts/check_prereqs.*` & `app/baker/*.py` (lint + 2 tiny fixes) | PowerShell 5.1, POSIX `sh`, `ruff`, `validate_bake.py` | `scripts/check_prereqs.ps1`, `scripts/check_prereqs.sh`, `app/baker/*.py` *(never touches `app/data/` or `csr_compact.py`!)* | `worker_d_report.md` (`validate_bake.py` exit `0` both cities + `city_csr.bin` SHA-256) |
| **A-1** | Functional, Parity & Contract Red-Team | Audit | High-reasoning · **READ + EXEC ONLY (0 writes)** | `unittest`, `validate_bake.py`, `tsc`/`vite build`, OpenAPI diff, SHA-256 | **NONE** | `audit_a1_parity.json` (score `/100`, P0/P1/P2 list, repro commands) |
| **A-2** | Hygiene, Security & Portability Red-Team | Audit | High-reasoning · **READ + EXEC ONLY (0 writes)** | `gitleaks`/regex scan, hardcoded-path scan, `.gitignore`/CRLF/YAML/GIS-dep check | **NONE** | `audit_a2_hygiene.json` (score `/100`, P0/P1/P2 list, repro commands) |

### 5.3 Strict Collision & Lock Rules
1. **Single-writer lock on `pyproject.toml`:** ONLY `W-A` edits `pyproject.toml`. If `W-B` or `W-D` needs a Ruff/Vulture whitelist entry, they message `C-0` → `W-A` applies it sequentially.
2. **Read-Only Frozen Zone (ALL workers forbidden):** `app/data/**`, `app/backend/requirements.txt`, `app/baker/requirements_baker.txt`, `app/backend/data_store.py`, `app/backend/quorum_guard.py`, `app/backend/models.py`, `app/baker/csr_compact.py`, `app/Dockerfile`, `render.yaml`, `LICENSE`, and all gitignored local backups/media.
3. **Sole Git Committer:** Workers NEVER run `git add`, `git commit`, or `git push`. `C-0` verifies `git diff --name-only` matches each worker's zone before committing and tagging.

### 5.4 Independent Dual Audit Rubrics (Pass Threshold: BOTH `>=90/100` & `0` P0/P1)
- **`A-1` Functional/Parity/Contract (100 pts):** `35/35` tests pass (`30`), `213/213` CSR parity + `validate_bake.py` exit `0` both cities (`25`), `PRCSR001` & `app/data/` SHA-256 identical (`15`), `tsc` + `eslint` + `vite build` clean (`15`), OpenAPI↔TS SSOT zero drift (`15`).
- **`A-2` Hygiene/Security/Portability (100 pts):** `gitleaks` / zero secrets & `0B PII` (`25`), zero hardcoded PC paths outside `docs/archive/` (`20`), zero heavy GIS deps in runtime `requirements.txt` or `app/backend/` imports (`15`), CI workflow + `render.yaml` + `Dockerfile` paths valid (`15`), `.gitignore`/`.editorconfig`/`.gitattributes` prevent caches & CRLF drift (`15`), `check_prereqs.*` + README quickstart accurate (`10`).
- **Retry Cap:** Max **`2` retries**. If Retry #2 still scores `<90` or fails any check, `C-0` hard-reverts the offending commit to the last green tag, records the item under "Known Post-Round-2 Follow-ups", and finishes Plan 1 cleanly so Plans 2–4 are never blocked.

---

## 6. Visual Mermaid Diagrams

### Diagram 1 — Agentic Hierarchy & Disjoint Reporting Tree

```mermaid
flowchart TD
    USER["Atharva / Team Shadow (Human Approval Gate)"]
    C0["C-0: Coordinator & Git Gatekeeper (Sole Commit/Tag Writer)"]

    subgraph WORKERS["Execution Layer (4 Strictly Disjoint Parallel Workers)"]
        WA["W-A: Repo, CI & Hygiene (root configs, .github/, README.md, API_CONTRACT.md)"]
        WB["W-B: Backend & Contracts (app/backend/, app/tests/, scripts/check_openapi_sync.py)"]
        WC["W-C: Frontend & Static Analysis (app/frontend/ incl. eslint.config.mjs, knip.json)"]
        WD["W-D: Portability & Baker-Check (scripts/check_prereqs.*, app/baker/*.py lint)"]
    end

    subgraph AUDIT["Independent Verification Layer (Read + Exec Only, Zero Edits)"]
        A1["A-1: Functional, Parity & Contract Red-Team (35/35, 213/213, PRCSR001, OpenAPI)"]
        A2["A-2: Hygiene, Security & Portability Red-Team (gitleaks, paths, GIS deps, CI/CRLF)"]
    end

    FROZEN["FROZEN READ-ONLY ZONE (app/data/, requirements*.txt, quorum_guard.py, data_store.py, csr_compact.py, Dockerfile, render.yaml)"]

    USER -->|"Launch Blueprint"| C0
    C0 -->|"Assign Zone A"| WA
    C0 -->|"Assign Zone B"| WB
    C0 -->|"Assign Zone C"| WC
    C0 -->|"Assign Zone D"| WD

    WB -.->|"Rule req via C-0 only"| WA
    WD -.->|"Never writes"| FROZEN
    WB -.->|"Never writes"| FROZEN

    C0 -->|"Fresh-Context Audit"| A1
    C0 -->|"Fresh-Context Audit"| A2

    A1 -->|"audit_a1_parity.json"| C0
    A2 -->|"audit_a2_hygiene.json"| C0
    C0 -->|"PR Summary & Final Scores"| USER
```

### Diagram 2 — End-to-End Execution DAG (With Timebox Cut Line & Bounded Retry Loop)

```mermaid
flowchart TD
    P0["Phase 0: Checkpoint 42 WIP (branch backup/pre-plan1-wip + tag plan1-p0-baseline)"]
    P1["Phase 1: Baseline Capture (35/35 tests, 213/213 parity, SHA-256, build, gitleaks)"]
    P0 --> P1

    subgraph P2["Phase 2: Tooling & Hygiene Configs (Zero App Logic Touched)"]
        P2A["W-A: ci.yml, pyproject.toml, requirements-dev.txt, .editorconfig, .gitattributes, .gitignore, pre-commit"]
        P2B["W-B: scripts/check_openapi_sync.py"]
        P2C["W-C: eslint.config.mjs, knip.json, package.json dev scripts"]
        P2D["W-D: scripts/check_prereqs.ps1 & .sh"]
    end

    P1 -->|"Baseline Green"| P2A
    P1 -->|"Baseline Green"| P2B
    P1 -->|"Baseline Green"| P2C
    P1 -->|"Baseline Green"| P2D

    G2["Gate G2: YAML/TOML/JSON parse + 0 logic changes -> tag plan1-p2-tooling"]
    P2A --> G2
    P2B --> G2
    P2C --> G2
    P2D --> G2

    subgraph P3["Phase 3: Safe Automated Cleanup & Tiny Bug Fixes"]
        P3A["W-A: Fix README:79 & API_CONTRACT:3 hardcoded paths + Dev section"]
        P3B["W-B: ruff safe --fix + replace 4 asserts + log silent except + test _constants.py"]
        P3C["W-C: eslint --fix + knip report-only + MapCanvas err log & bulk removeFeatureState"]
        P3D["W-D: ruff safe --fix app/baker + bake_graph None guard & top import csv"]
    end

    G2 --> P3A
    G2 --> P3B
    G2 --> P3C
    G2 --> P3D

    G3["Gate G3: 35/35 + 213/213 + tsc + eslint + build + SHA-256 lock -> tag plan1-p3-cleanup"]
    P3A --> G3
    P3B --> G3
    P3C --> G3
    P3D --> G3

    CUT{"Elapsed < 3h 00m?"}
    G3 --> CUT

    subgraph P4["Phase 4: Surgical Modularization (Max 3 Sequential Splits)"]
        S1["Split 1 (W-B): cache.py + benchmark.py (re-export shim) + Parity Gate"]
        S2["Split 2 (W-C): mockFaultStore.ts + single splitBaseGeoJson + Build Gate"]
        S3["Split 3 (W-D): Optional baker helper + Hash Gate"]
        S1 --> S2 --> S3
    end

    CUT -->|"YES"| S1
    CUT -->|"NO (TIMEBOX CUT LINE)"| P5["Phase 5: OpenAPI <-> TS Single-Source Contract Sync (LF normalized)"]
    S3 -->|"All green"| P5
    S1 -.->|"Fail / >30m -> reset plan1-p3-cleanup"| P5
    S2 -.->|"Fail / >30m -> reset plan1-p4-split1"| P5
    S3 -.->|"Fail / >25m -> reset plan1-p4-split2"| P5

    G6["Phase 6a: Full CI-Equivalent Local Gate (unittest, pytest-cov, validate_bake, deptry, vulture, tsc, lint, build, gitleaks)"]
    P5 --> G6

    subgraph AUDIT6["Phase 6b: Independent Dual Red-Team Audit"]
        RA1["A-1: Parity & Contract (/100)"]
        RA2["A-2: Hygiene, Security & Portability (/100)"]
    end

    G6 -->|"PASS"| RA1
    G6 -->|"PASS"| RA2

    DEC{"Both >= 90/100 and 0 P0/P1?"}
    RA1 --> DEC
    RA2 --> DEC

    RETRY{"Retry count < 2?"}
    G6 -->|"FAIL"| RETRY
    DEC -->|"NO (defect_manifest.json)"| RETRY

    FIX["Owning Worker Applies Surgical Fix"]
    RETRY -->|"YES (Retry 1 or 2)"| FIX
    FIX --> G6

    REV["Hard Revert to Last Green Tag + Log Deferred Follow-ups"]
    RETRY -->|"NO (Cap = 2 hit)"| REV

    P7["Phase 7: Diff Check, Private-Repo Verify, Tag plan1-complete-green, Open PR"]
    DEC -->|"YES (PASS)"| P7
    REV --> P7
```

### Diagram 3 — Target Codebase & Dependency Boundary Architecture

```mermaid
flowchart LR
    subgraph CLIENT["Browser / SPA (app/frontend/dist)"]
        UI["React 18 + Vite Pages & Components"]
        MAP["MapCanvas.tsx (MapLibre GL, single GeoJSON parse)"]
        API_C["src/api/client.ts (HTTP transport, strict 5xx)"]
        MOCK["src/api/mockFaultStore.ts (offline dev only)"]
        TYPES["src/types/api.generated.ts (LF static TS types)"]
    end

    subgraph RUNTIME["Lean Docker Runtime (app/Dockerfile, 4-line requirements.txt)"]
        MAIN["app/backend/main.py (FastAPI + GZip + SPA Guard)"]
        CACHE["app/backend/cache.py (BoundedLRU)"]
        SOLVER["app/backend/csr_solver.py (MSA/MSWA - MATH FROZEN)"]
        BENCH["app/backend/benchmark.py (startup 50k bench)"]
        GUARD["app/backend/quorum_guard.py (0B PII, salted hash)"]
        STORE["app/backend/data_store.py (PRCSR001 frozen loader)"]
        DATA[("app/data/ (bengaluru & synthetic_pilot)")]
    end

    subgraph OFFLINE["Offline Dev / CI Only (Zero Runtime Footprint)"]
        BAKER["app/baker/ (numpy/scipy isolated, PRCSR001 writer)"]
        PRCSR2["app/baker/csr_compact.py (PRCSR002 inactive opt-in)"]
        SSOT["app/backend/contracts/openapi.json (SSOT)"]
        CI[".github/workflows/ci.yml (Ruff, Deptry, Vulture, ESLint, Knip, Gitleaks, Parity)"]
    end

    UI --> MAP
    UI --> API_C
    API_C -.->|"offline fallback only"| MOCK
    API_C --> TYPES
    API_C -->|"REST JSON (single origin)"| MAIN

    MAIN --> CACHE
    MAIN --> SOLVER
    MAIN --> BENCH
    MAIN --> GUARD
    MAIN --> STORE
    STORE --> DATA

    BAKER -.->|"bakes offline"| DATA
    BAKER -.->|"dormant v2"| PRCSR2
    MAIN -.->|"verified by check_openapi_sync.py"| SSOT
    SSOT -.->|"openapi-typescript / export_openapi.py"| TYPES
    CI -.->|"gates every PR"| RUNTIME
    CI -.->|"gates every PR"| CLIENT
```

---

## 7. Step-by-Step Executable Roadmap (Any-PC Instructions)

> **Cross-Platform Shell Note:** Windows PowerShell `5.1` does **not** support `&&`! Use `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }` in PowerShell scripts. Commands below show PowerShell primary with POSIX equivalents noted where different. **Always run from `<repo-root>` (`INCURSION_2027`).**

### Time Budget Summary
- **Nominal Total:** **`5h 30m` (330 min)** · **Lean Cut-Line Path:** **`4h 00m` (240 min)** · **Hard Cap (2 retries):** **`7h 15m` (435 min)**

| Phase | Owner(s) | Mode | Est. Time | Cumulative | Exit Tag |
|---|---|---|---:|---:|---|
| 0. Safety Checkpoint (42 WIP) | `C-0` | Sequential | 20 min | `0h 20m` | `plan1-p0-baseline` |
| 1. Baseline Capture | `C-0` | Sequential | 20 min | `0h 40m` | — |
| 2. Tooling & Hygiene Configs | `W-A \|\| W-B \|\| W-C \|\| W-D` | Parallel | 65 min | `1h 45m` | `plan1-p2-tooling` |
| 3. Safe Cleanup & Tiny Bug Fixes | `W-A \|\| W-B \|\| W-C \|\| W-D` | Parallel | 50 min | `2h 35m` | `plan1-p3-cleanup` |
| 4. Surgical Splits (max 3) *(CUT LINE)* | `W-B → W-C → W-D` | Sequential | 75 min | `3h 50m` | `plan1-p4-split1..3` |
| 5. Contract Sync Check | `W-B`, `W-C` | Short | 15 min | `4h 05m` | `plan1-p5-contracts` |
| 6. Auto Gate + Dual Audit (0–2 retries) | `C-0`, `A-1 \|\| A-2` | Parallel | 45 min (+40–105m) | `4h 50m` *(base)* | — |
| 7. PR Summary & GitHub Check | `C-0` | Sequential | 25 min | `5h 15m` *(base)* | `plan1-complete-green` |

> **MANDATORY TIMEBOX CUT LINE:** If elapsed time reaches **`3h 00m`** before Phase 4 begins, OR any Phase 4 split takes **`>30 min`**, **SKIP Phase 4 completely** and jump straight **Phase 3 → Phase 5 → Phase 6 → Phase 7**.

---

### Phase 0 — Checkpoint the 42 Uncommitted Changes (`20 min` · Owner: `C-0`)
**Inputs:** Current working tree (`42` uncommitted entries on `main`).  
**Outputs:** Branch `backup/pre-plan1-wip`, tag `plan1-p0-baseline`, active working branch `feat/plan1-quality-tooling`.

```powershell
# PowerShell (run from repo root)
git status --short; git diff --stat; git rev-parse --abbrev-ref HEAD

# Guardrail 1: Warn on any file > 5 MB before staging
git status --porcelain | ForEach-Object { $_.Substring(3) } | ForEach-Object {
  if (Test-Path -LiteralPath $_ -PathType Leaf) {
    $mb = (Get-Item -LiteralPath $_).Length / 1MB
    if ($mb -gt 5) { Write-Warning ("LARGE FILE ({0:N2} MB): {1}" -f $mb, $_) }
  }
}

# Guardrail 2: Verify secrets/backups/media stay ignored
git check-ignore -v .env .hub_config.json incoming_v5/ app_data_dec15_backup/ app/_backup_data_dec15/

# Optional secret scan (if gitleaks installed)
if (Get-Command gitleaks -ErrorAction SilentlyContinue) { gitleaks dir . --redact }

# Explicit staging (NO blind `git add -A`!)
git checkout -b backup/pre-plan1-wip
git add -u
git add LICENSE app/frontend/.env.example app/frontend/src/vite-env.d.ts `
        docs/PathRakshak_Database_Clean_Summary_Venkatesh.md docs/audit_v5_team2_scorecard.md
git diff --cached --stat
git commit -m "checkpoint(v5): preserve working 42-file baseline (35/35 tests, 213/213 CSR)"
git tag -a plan1-p0-baseline -m "Pre-Plan-1 verified working baseline"
git checkout -b feat/plan1-quality-tooling
```
**Verification Gate:** `git status --short` shows clean working tree; `git tag -l plan1-p0-baseline` returns the tag; zero secrets / MP4s / backup folders in `git show --stat HEAD`.  
**Rollback:** `git reset` (before commit) or `git checkout main` (branch untouched).

---

### Phase 1 — Baseline Verification Capture (`20 min` · Owner: `C-0`)
**Inputs:** Clean `feat/plan1-quality-tooling` at `plan1-p0-baseline`.  
**Outputs:** Gitignored `.plan1_baseline/` containing pass logs and SHA-256 lock hashes.

```powershell
$env:PYTHONUTF8 = "1"
New-Item -ItemType Directory -Force -Path .plan1_baseline | Out-Null

# 1. Backend unit/API/parity/quorum tests (must be 35/35 OK)
python -m unittest discover -s app/tests -v 2>&1 | Tee-Object .plan1_baseline/unittest.log
if ($LASTEXITCODE -ne 0) { throw "Baseline unittest failed!" }

# 2. Baker parity checks (must exit 0 on both cities)
python app/baker/validate_bake.py --city-dir app/data/synthetic_pilot
if ($LASTEXITCODE -ne 0) { throw "synthetic_pilot validate_bake failed!" }
python app/baker/validate_bake.py --city-dir app/data/bengaluru
if ($LASTEXITCODE -ne 0) { throw "bengaluru validate_bake failed!" }

# 3. Record immutable SHA-256 lock manifest
$lockFiles = @(
  "app/data/synthetic_pilot/city_csr.bin",
  "app/data/synthetic_pilot/city_graph.sqlite",
  "app/data/bengaluru/city_csr.bin",
  "app/data/bengaluru/city_graph.sqlite",
  "app/backend/contracts/openapi.json"
)
Get-FileHash -Algorithm SHA256 $lockFiles | Select-Object Path, Hash | Format-Table -AutoSize | Out-File .plan1_baseline/sha256_lock.txt

# 4. Frontend typecheck + production build
npm --prefix app/frontend run typecheck; if ($LASTEXITCODE -ne 0) { throw "Baseline typecheck failed!" }
npm --prefix app/frontend run build; if ($LASTEXITCODE -ne 0) { throw "Baseline vite build failed!" }
```
*(POSIX bash note: swap `Get-FileHash` with `sha256sum` and `PYTHONUTF8=1` inline.)*  
**Exit Gate:** ALL 4 checks exit `0`. If ANY fails, **STOP** and diagnose before modifying any file.

---

### Phase 2 — Tooling & Hygiene Config Layer FIRST (`65 min` · Parallel: `W-A || W-B || W-C || W-D`)
**Rule:** ZERO application logic files edited in this phase!

- **`W-A` (root configs):**
  1. Create `.editorconfig` (`end_of_line = lf`, `charset = utf-8`, `indent_size = 4` for `*.py`, `2` for `*.{ts,tsx,js,mjs,json,yml,yaml,css,html}`, `*.ps1`/`*.bat` = `crlf`).
  2. Create `.gitattributes` (`* text=auto eol=lf`, `*.ps1 text eol=crlf`, `*.bat text eol=crlf`, binary flags for `*.bin`, `*.sqlite`, `*.gz`, `*.png`, `*.mp4`, `*.zip`, `*.pdf`, `*.pptx`).
  3. Create `pyproject.toml` with `[tool.ruff]` (`line-length = 100`, `target-version = "py312"`, `select = ["E", "F", "I", "UP", "B"]`, exclude `app/data`, `app/backend/contracts`), `[tool.pytest.ini_options]` (`testpaths = ["app/tests"]`), `[tool.vulture]` (`min_confidence = 80`, paths `["app/backend", "app/baker"]`, ignore `csr_compact.py` / FastAPI decorators), `[tool.deptry]` hints. **NO `[build-system]` changes!**
  4. Create `requirements-dev.txt` (commented `DEV/CI ONLY — NEVER install in Dockerfile/Render`): `ruff`, `pytest`, `pytest-cov`, `vulture`, `deptry`, `pre-commit`.
  5. Harden `.gitignore`: append `.ruff_cache/`, `.mypy_cache/`, `.coverage`, `coverage/`, `htmlcov/`, `.eslintcache`, `*.bak`, `.plan1_baseline/`.
  6. Create `.pre-commit-config.yaml` (opt-in: `trailing-whitespace`, `end-of-file-fixer`, `check-yaml`, `check-added-large-files --maxkb=2048` excluding `^app/data/`, `detect-private-key`, `ruff`).
  7. Create `.github/workflows/ci.yml` with `concurrency` cancel-in-progress and 4 jobs:
     - `backend`: `actions/checkout@v7`, `actions/setup-python@v7` (`3.12`), install `app/backend/requirements.txt` + `requirements-dev.txt`, `ruff check`, `deptry app/backend --requirements-files app/backend/requirements.txt`, AST zero-GIS check, `pytest --cov=app/backend --cov-report=term-missing app/tests`, separate baker step installing `app/baker/requirements_baker.txt` and running `validate_bake.py` on both cities + `scripts/check_openapi_sync.py --check`.
     - `frontend`: `actions/checkout@v7`, `actions/setup-node@v7` (`20`), `npm ci` (`working-directory: app/frontend`), `npm run typecheck`, `npm run lint`, `npm run build`.
     - `security-hygiene`: `actions/checkout@v7` (`fetch-depth: 0`), `gitleaks/gitleaks-action@v3`, hardcoded-path regex check, `render.yaml` path verification.
     - `docker-smoke` (`if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'`): `docker build -f app/Dockerfile -t path-rakshak:ci app`.
- **`W-B`:** Create `scripts/check_openapi_sync.py` (uses `Path(__file__).resolve().parents[1]`, imports `app.backend.main:app`, compares/writes deterministic `json.dumps(schema, sort_keys=True, indent=2) + "\n"`, flags `--check` and `--write`).
- **`W-C`:** Install devDeps ONLY (`npm --prefix app/frontend install -D eslint @eslint/js typescript-eslint eslint-plugin-react-hooks eslint-plugin-react-refresh`), add `app/frontend/eslint.config.mjs` (flat config ignoring `dist/` & `*.generated.ts`) and `app/frontend/knip.json`, add `"lint": "eslint ."`, `"lint:fix": "eslint . --fix"`, `"knip": "knip --no-exit-code"` to `app/frontend/package.json`. Verify `dependencies` section untouched!
- **`W-D`:** Create `scripts/check_prereqs.ps1` (PS 5.1+ compatible) and `scripts/check_prereqs.sh` (POSIX `sh`), probing repo root via `git rev-parse --show-toplevel`, `.venv`/`venv`/`python`/`python3` (`>=3.12`), `fastapi`/`pydantic`/`uvicorn`, Node `>=20`/`npm`, `app/data/cities_manifest.json` (`[REQUIRED]`), plus `[OPTIONAL]` warnings for `numpy`/`scipy`, `ruff`, `pytest`, `vulture`, `deptry`, `gitleaks`, `docker`.

**Verification Gate `G2` (`C-0`):** Validate YAML/TOML/JSON syntax; confirm `git diff --name-only` touches zero files in `app/backend/*.py`, `app/baker/*.py`, `app/frontend/src/`, `app/data/`. Commit `chore(tooling): add CI, ruff, eslint, gitattributes, and portability checks` + tag `plan1-p2-tooling`.  
**Rollback:** `git reset --hard plan1-p0-baseline`.

---

### Phase 3 — Safe Automated Cleanup & High-ROI Micro-Fixes (`50 min` · Parallel: `W-A || W-B || W-C || W-D`)

- **`W-A`:** Fix hardcoded `e:\atharva\INCURSION_2027` in `README.md:79` → `<repo-root>`; fix hardcoded `file:///e:/atharva/INCURSION_2027/app/backend/models.py` in `API_CONTRACT.md:3` → relative link `app/backend/models.py`; add CI badge placeholder + concise "Dev Quality Checks & Portability" section linking `scripts/check_prereqs.*` & `requirements-dev.txt`. *(Do NOT delete local backups, MP4s, or `app/render.yaml` unless Render dashboard confirmed!)*
- **`W-B`:**
  1. Run `ruff check --select F,I,UP,E,B --fix app/backend app/tests` (**NO `--unsafe-fixes`!**) and review diff.
  2. Replace 4 production `assert`s (`csr_solver.py:1294,1420,1454`, `main.py:650`) with explicit `RuntimeError` / `HTTPException`.
  3. Add `logger.warning(...)` in `main.py:129-131` and `csr_solver.py:1554-1555`; replace `print()` in `config.py:77-78` with `logging.getLogger(__name__).error(...)`.
  4. Extract shared `FORBIDDEN_IMPORTS` (`test_api.py:21`, `test_quorum.py:33`) into `app/tests/_constants.py`.
  5. Run `vulture app/backend --min-confidence 80` and `deptry app/backend --requirements-files app/backend/requirements.txt` (log findings — zero blind deletions!).
- **`W-C`:**
  1. Run `npm --prefix app/frontend run lint:fix` (safe rules only); run `npm --prefix app/frontend run knip` and save report for review (no blind deletions!).
  2. Fix `MapCanvas.tsx:335-337` (log caught WebGL init error with `console.warn`), `MapCanvas.tsx:398-411` (bulk `map.removeFeatureState({ source: "corridors" })`), and document/fix `MapCanvas.tsx:53-73,352` hook deps safely (only if `useEffect` mount behavior remains identical!).
  3. Make `client.ts:418-420, 438-440, 461-464, 511-523` log `console.warn` on fallback AND rethrow `ApiHttpError` consistently (verify offline demo mode still works when network fetch fails!).
- **`W-D`:** Run `ruff check --select F,I,UP,E,B --fix app/baker`; fix `bake_graph.py:78` (move `import csv` to top) & `bake_graph.py:133-134,143-144` (add explicit `if wards_file is None:` guard). **Do NOT touch `csr_compact.py` or `PRCSR001` writer.**

**Verification Gate `G3` (`C-0`):** `unittest` (`35/35`), `validate_bake.py` both cities (`213/213`), SHA-256 lock identical, `typecheck`, `lint`, `vite build`. Commit `chore(cleanup): safe lint fixes, logging, asserts, and portable docs` + tag `plan1-p3-cleanup`.  
**Rollback:** `git reset --hard plan1-p2-tooling`.

---

### Phase 4 — Surgical Modularization (`75 min` max · SEQUENTIAL · **Subject to `3h 00m` Cut Line!**)

| Split | Owner | Exact Scope | Required Parity Gate | Time Cap / Rollback |
|---|---|---|---|---|
| **Split 1** | `W-B` | Extract `BoundedLRU` → `app/backend/cache.py` & `benchmark_50k_csr_ms` → `app/backend/benchmark.py` (**re-export in `csr_solver.py`!**). **ZERO math changes in `evaluate_city_msa` / `rank_repair_roi`.** | `unittest` `35/35` + `check_openapi_sync.py --check` + zero GIS import check | `30 min` · `git reset --hard plan1-p3-cleanup` |
| **Split 2** | `W-C` | Extract `client.ts:218-402` → `src/api/mockFaultStore.ts` (dedupe gate IDs, fix mock burst nonce quirk) & eliminate wasted double `splitBaseGeoJson` pass (`client.ts:502-508`, `MapCanvas.tsx:370`). | `typecheck` + `lint` + `vite build` | `30 min` · `git reset --hard plan1-p4-split1` |
| **Split 3** | `W-D` | *(Optional only if time remains)* Clean bare `import` warning / helper in `corridor_grouper.py` without changing output. | `validate_bake.py` exit `0` both cities + `city_csr.bin` SHA-256 identical | `15 min` · `git reset --hard plan1-p4-split2` |

Commit & tag after EACH green split: `plan1-p4-split1`, `plan1-p4-split2`, `plan1-p4-split3`.

---

### Phase 5 — Contract Sync Verification (SSOT) (`15 min` · Owners: `W-B`, `W-C`)
```powershell
python scripts/check_openapi_sync.py --check
# Normalize & confirm zero semantic drift between backend/contracts & frontend/src/types:
npx --yes openapi-typescript app/backend/contracts/openapi.json -o app/frontend/src/types/api.generated.ts
# Verify tsc + build after regeneration:
npm --prefix app/frontend run typecheck; npm --prefix app/frontend run build
```
*(Decision option: if `export_openapi.py` is updated to write LF directly to `app/frontend/src/types/api.generated.ts`, either delete duplicate `app/backend/contracts/api.generated.ts` + update `README.md:86`, OR keep both strictly byte-identical LF via CI check!)*  
**Exit Gate:** Zero diff on `check_openapi_sync.py --check`, LF endings verified, tag `plan1-p5-contracts`.

---

### Phase 6 — Full Automated Gate + Independent Dual Red-Team Audit (`45 min` + bounded retries)
1. **Run Full Local CI-Equivalent Suite (`C-0`):**
   ```powershell
   $env:PYTHONUTF8 = "1"
   .\scripts\check_prereqs.ps1
   python -m unittest discover -s app/tests -v
   pytest --cov=app/backend --cov-report=term-missing app/tests
   ruff check app/backend app/baker app/tests
   deptry app/backend --requirements-files app/backend/requirements.txt
   vulture app/backend --min-confidence 80
   python app/baker/validate_bake.py --city-dir app/data/synthetic_pilot
   python app/baker/validate_bake.py --city-dir app/data/bengaluru
   python scripts/check_openapi_sync.py --check
   npm --prefix app/frontend run typecheck
   npm --prefix app/frontend run lint
   npm --prefix app/frontend run build
   if (Get-Command gitleaks -ErrorAction SilentlyContinue) { gitleaks git --source=. --redact }
   ```
   *(Verify `sha256_lock.txt` matches `.plan1_baseline/sha256_lock.txt` identically!)*
2. **Spawn Fresh-Context Read-Only Auditors (`A-1 || A-2`):** score against Section 5.4 rubrics.
3. **Retry Loop:** Both `>=90/100` & `0` P0/P1 → Phase 7. Otherwise emit `defect_manifest.json` → owning worker fixes → re-run Gate + impacted Auditor (max **`2` retries**, then hard-revert to last green tag & log follow-up!).

---

### Phase 7 — Final PR Summary & GitHub Readiness (`25 min` · Owner: `C-0`)
1. `git diff --stat plan1-p0-baseline..HEAD` — confirm tight, readable diff, zero secrets/binaries/caches.
2. Confirm GitHub remote `origin` visibility is still **PRIVATE**.
3. Tag `plan1-complete-green`, push branch + tags (`git push -u origin feat/plan1-quality-tooling --tags`), open PR into `main` for Team Shadow quick review.
4. Note Plan 1 completion & hand off cleanly to **Plan 2**!

---

## 8. Copy-Paste Execution Prompt

Paste the prompt below into Antigravity on **any PC** with a clone of `INCURSION_2027` to execute Plan 1 end-to-end:

```text
Execute Plan 1 of 4 for Path Rakshak (INCURSION 2027, Track 5 SC-1) by reading and strictly following:
plans/01_CODE_QUALITY_AND_GITHUB_PLAN.md

Operating Rules:
1. First run Phase 0 EXACTLY as specified to safely checkpoint all existing uncommitted work on branch `backup/pre-plan1-wip` with tag `plan1-p0-baseline` BEFORE editing any file. Never run `git add -A` or `git clean -fdx`.
2. Verify baseline in Phase 1 (35/35 unittest, 213/213 CSR parity via validate_bake.py on both cities, SHA-256 lock on app/data/, frontend typecheck + vite build). Stop immediately if baseline fails.
3. Respect the Sacred Frozen Zone: PRCSR001 (`data_store.py`, `bake_graph.py:205`), `evaluate_city_msa` / `rank_repair_roi` floating-point math (`csr_solver.py`), `quorum_guard.py`, `models.py` (0B PII), `app/backend/requirements.txt` (4 lines, ZERO heavy GIS deps), `app/baker/requirements_baker.txt`, `app/baker/csr_compact.py` (inactive PRCSR002 opt-in), `app/Dockerfile`, `render.yaml`, `app/data/**`, and keep GitHub repo PRIVATE.
4. Execute with the `1 Coordinator (C-0) + 4 Disjoint Parallel Workers (W-A/W-B/W-C/W-D) + 2 Independent Read-Only Auditors (A-1/A-2)` hierarchy (or fold W-D into W-A if concurrency-limited). Enforce single-writer lock on `pyproject.toml` and C-0 as sole git committer.
5. Respect the MANDATORY 3h 00m Timebox Cut Line: skip Phase 4 splits if elapsed >= 3h 00m or any split exceeds 30 minutes.
6. Run the full Phase 6 automated gate + dual read-only audit (PASS requires BOTH A-1 >= 90/100 AND A-2 >= 90/100 with 0 P0/P1 defects; max 2 retries, else revert cleanly to last green tag and document follow-ups).
7. Detect OS/shell automatically (Windows PowerShell 5.1 uses `;` + `$LASTEXITCODE`, never `&&`; pass `PYTHONUTF8=1`; resolve repo root dynamically via `git rev-parse --show-toplevel`).
8. Finish by tagging `plan1-complete-green` and returning a crisp summary: commit SHA, test/parity/coverage results, A-1 & A-2 scores, files changed, deferred items, and CI status.
```

---

## 9. Anti-Bloat "Do NOT Do" List & Risk Register

### 9.1 Anti-Bloat "Do NOT Do" Guardrails
- **DO NOT** rewrite `app/backend/` into domain-driven folders or `app/frontend/` into a new feature-slice tree 4 days before deadline.
- **DO NOT** refactor floating-point evaluation order in `evaluate_city_msa` (`csr_solver.py:706-1089`) or `rank_repair_roi` (`csr_solver.py:1095-1503`).
- **DO NOT** delete `app/baker/csr_compact.py` (`PRCSR002`) — it is an intentional post-Round-2 opt-in!
- **DO NOT** install **both** ESLint and Biome, or **both** Mypy and Pyright, or add **Playwright** (~150–300 MB Chromium + flaky headless WebGL).
- **DO NOT** add `ruff`, `pytest`, `vulture`, `deptry`, or `openapi-fetch` to `app/backend/requirements.txt`, `app/Dockerfile`, or `app/frontend/package.json` runtime `dependencies`.
- **DO NOT** run `ruff check --unsafe-fixes` or bulk `git add --renormalize .` inside the same commit as logic edits.
- **DO NOT** delete gitignored local backups (`incoming_v5/`, `app_data_dec15_backup/`, `app/_backup_data_dec15/`), `*.mp4` videos, or run `git clean -fdx`.
- **DO NOT** make the GitHub repository public before official submission.

### 9.2 Key Trade-Off Decisions Resolved
1. **ESLint 9 Flat Config over Biome** — higher judge recognition + directly catches `MapCanvas.tsx:53-73,352` hook bug; Prettier skipped to avoid conflicts.
2. **Stdlib `unittest` primary + `pytest-cov` dev/CI wrapper** — preserves zero-dep test command while exposing coverage % for judges.
3. **Skip Phase 4 splits cleanly if `3h 00m` cut line hits** — protects Plans 2, 3, and 4 before `31 Dec 2026`.
4. **Keep `app/render.yaml` with deprecation banner by default** — zero risk to Render deploys; delete only after confirming Render dashboard uses root `render.yaml`.
5. **Keep `openapi.json` as SSOT + LF-normalized TS generation** — kills the 418-byte CRLF/LF phantom diff permanently.

### 9.3 Risk Register & Contingencies
| Risk | Probability | Impact | Concrete Mitigation |
|---|---|---|---|
| Accidental staging of `.env`, secret, or 165 MB MP4 | Low | Critical | Explicit `git add` whitelist in Phase 0 + >5 MB warning script + `gitleaks` scan |
| Parity regression (`!= 0.00`) during Phase 3/4 | Medium | High | `validate_bake.py` both cities + `test_csr_parity.py` + SHA-256 lock after Phases 1, 3, every Phase 4 split, & 6; instant `git reset --hard` to previous green tag |
| `actions/checkout@v7` / `setup-node@v7` runner mismatch | Low | Low | Hosted `ubuntu-latest` supports ESM v7; check first Actions log & pin verified runner-compatible tag if warning appears |
| `client.ts` strict 5xx rethrow breaks offline demo mode | Medium | High | Network failure (`TypeError`) still falls back to `mockFaultStore` with `console.warn`; only explicit HTTP `5xx`/`4xx` `ApiHttpError` surfaces clearly — manually verify offline toggle! |
| CRLF/LF phantom diffs on Windows teammates' PCs | High | Medium | `.editorconfig` + `.gitattributes` (`* text=auto eol=lf`); isolate any normalization commit cleanly |
| Plan 1 overruns 4-day schedule | Medium | High | Hard `3h 00m` Timebox Cut Line bypassing Phase 4 + Hard Cap `2` audit retries |
| PowerShell 5.1 `&&` syntax crash or `cp1252` Unicode crash | High | Low | Use `;` + `$LASTEXITCODE`, `PYTHONUTF8=1`, dynamic repo root via `git rev-parse --show-toplevel` |
