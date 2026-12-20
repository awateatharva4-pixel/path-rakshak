# Path Rakshak (`SC-1`) — Backend Solver Research Brief

> **Purpose:** Verified mathematical and peer-reviewed backing for `app/backend/csr_solver.py`, `/benchmarks`, and Round 2 `README.md`. Every citation below was checked against primary publication metadata; engineering heuristics are labeled explicitly.

---

## 1. BPR Volume-Delay Parameters & Transit Crowding

The classic Bureau of Public Roads (BPR) link-performance function (U.S. BPR *Traffic Assignment Manual*, 1964; Sheffi, 1985) is:

$$t_a(x_a) = t_a^0 \left[ 1 + \alpha \left(\frac{x_a}{c_a}\right)^\beta \right]$$

Standard planning defaults are `alpha = 0.15, beta = 4.0`. Path Rakshak's reference solver (`pilot_sim.py:258-261`) replaces those with a **quadratic peak-window surrogate**: `beta = 2.0`, `alpha = 0.90` (road/bridge), and `alpha = 0.45` (transit), multiplied by `caution_mult` (`1.5x` when caution is active).

| `v/c` ratio | Classic BPR (`0.15, 4`) | Road/Bridge (`0.90, 2`) | Transit (`0.45, 2`) |
| --- | --- | --- | --- |
| `0.5` | `1.009x` | `1.225x` | `1.113x` |
| `1.0` | `1.150x` | `1.900x` | `1.450x` |
| `1.5` | `1.759x` | `3.025x` | `2.013x` |
| `2.0` | `3.400x` | `4.600x` | `2.800x` |

**Why quadratic BPR fits a 4-iteration MSA loop:**
- **Avoids flat-then-cliff oscillation:** Quartic `beta = 4` hides congestion below `v/c = 1.0` (`+0.9%` at `0.5`) and spikes sharply above `1.5`, triggering all-or-nothing flip-flops inside a 4-iteration budget without a Frank-Wolfe line search.
- **Early smooth diversion:** Quadratic `beta = 2, alpha = 0.90` applies meaningful drag at `v/c = 0.5..1.0` (`+22.5%` to `+90%`), spreading peak flows smoothly across parallel bridges/arterials by iteration 2.
- **Transit damping:** Lower `alpha = 0.45` reflects higher throughput stability on trunk transit compared to mixed-traffic bridge bottlenecks while still penalizing surge overcrowding.
- **Honest labeling:** `(0.90/0.45, 2.0)` are **calibrated-for-resilience heuristic surrogates** for 15-minute peak stress tests, not empirically fitted loop-detector regressions.

---

## 2. MSA Step-Size, Relative Gap & Warm-Start Delta-MSA

**Classic MSA vs. MSWA (`Liu, He, & He, 2009`):**
- Classic MSA (Sheffi, 1985) uses `step_k = 1/k`, assigning equal final weight to all `K` auxiliary flows (`[0.25, 0.25, 0.25, 0.25]` for `K=4`). It is parameter-free and guaranteed non-oscillatory, but over-weights the un-congested `k=1` all-or-nothing pass.
- **MSWA** generalizes step sizes via `step_k = k^d / sum_{i=1}^k i^d` (`Liu, He, & He, 2009`). At `d = 0`, it reduces to classic MSA (`1/k`). At **`d = 1`**, it yields **`step_k = 2 / (k + 1)`**, producing final weights `[0.10, 0.20, 0.30, 0.40]` for `K=4`—down-weighting the cold `k=1` pass with zero extra runtime cost.
- **Self-regulated averaging** adapts `step_k` dynamically using consecutive flow-residual trends (larger step when monotonic, smaller when oscillating); useful for larger iteration budgets (`K >= 10`), overkill for `K = 4`.

**Link-Based Relative Gap (convergence diagnostic):**

$$\text{RGap} = \frac{\sum_a t_a(x_a)\, x_a - \sum_a t_a(x_a)\, y_a}{\sum_a t_a(x_a)\, x_a}$$

where `x_a` is current averaged flow and `y_a` is the all-or-nothing auxiliary flow computed under `t_a(x_a)`. Boyce, Ralevic-Dekic, & Bar-Gera (2004) show regional planning studies require `RGap <= 10^-4` to prevent assignment noise from masking build/no-build deltas. A 4-iter real-time simulator will not reach `10^-4`; **`csr_solver.py` should compute and expose `relative_gap` honestly in `/benchmarks`** rather than claiming exact Wardrop convergence.

**Warm-Start Delta-MSA for ROI Repair Perturbations:**
- For Top-3 ROI ranking across candidate repairs, initializing `flows` from the disrupted baseline equilibrium `x_base` (instead of zeros), re-opening only the candidate corridor's edge pair (`_f`, `_r`), and running `LIVE_DELTA_MSA_ITERS = 2` keeps most of the shortest-path tree intact while avoiding cold-start spikes.
- **Guardrail:** Re-verify the winning Top-3 order against a cold 4-iter solve in unit/benchmark tests because warm-start heuristics can introduce minor path-dependence if the initial delta step is too small.

---

## 3. Split-Invariant Night-Safety / Darkness Penalty

Suppose an unlit physical corridor of free-flow travel time `T` is subdivided by `N - 1` degree-2 OSM geometry/tag nodes into `N` directed edges `e_1, ..., e_N` with `sum(t_i) = T` and uniform link flow `v`.

- **Defect in legacy `pilot_sim.py:276` (`cost += 3.0 * bt + 15.0`):**
  $$\sum_{i=1}^{N} (4.0\, t_i + 15.0) = 4.0\, T + 15.0\, N$$
  The flat `+15.0 min` term scales linearly with **vertex subdivision count `N`** (a 4-way split adds `+60 min` instead of `+15 min`), distorting routing away from real OSM ways with high node density.
- **Split-invariant formulation (`cost += 4.0 * bt`, total `5.0 * bt` free-flow):**
  $$\sum_{i=1}^{N} \bigl[t_i \bigl(1 + \alpha (v/c)^2\bigr) + 4.0\, t_i\bigr] = T\bigl[5.0 + \alpha(v/c)^2\bigr]$$
  Strictly invariant for every `N >= 1`, because both BPR delay and the darkness penalty scale linearly with `t_i`.
- **Behavioral justification:** Dubey, Bailey, & Lee (2025) synthesize lighting continuity and darkness exposure as primary determinants of women's perceived night safety—making penalty proportional to **time exposed to darkness** mathematically sound and topology-safe.

---

## 4. Verified Peer-Reviewed Citations (`README.md` & `/benchmarks`)

### Core 3 Citations
1. **Street Network Disruption & Resilience:** Boeing, G., & Ha, J. (2024). *Resilient by design: Simulating street network disruptions across every urban area in the world.* *Transportation Research Part A: Policy and Practice*, 182, 104016. DOI: [10.1016/j.tra.2024.104016](https://doi.org/10.1016/j.tra.2024.104016) (PII: `S0965856424000648`; preprint: [arXiv:2403.10636](https://arxiv.org/abs/2403.10636)).
2. **Weighted Traffic Equilibrium Averaging (MSWA / MSA):** Liu, H. X., He, X., & He, B. (2009). *Method of Successive Weighted Averages (MSWA) and Self-Regulated Averaging Schemes for Solving Stochastic User Equilibrium Problem.* *Networks and Spatial Economics*, 9(4), 485–503. DOI: [10.1007/s11067-007-9023-x](https://doi.org/10.1007/s11067-007-9023-x).
3. **Women's Night Safety & Street Lighting:** Dubey, S., Bailey, A., & Lee, J. (B.) (2025). *Women's perceived safety in public places and public transport: A narrative review of contributing factors and measurement methods.* *Cities*, 156, 105534. DOI: [10.1016/j.cities.2024.105534](https://doi.org/10.1016/j.cities.2024.105534).

### Supporting Equilibrium Foundations
4. **User Equilibrium Principle:** Wardrop, J. G. (1952). *Road Paper. Some Theoretical Aspects of Road Traffic Research.* *Proceedings of the Institution of Civil Engineers*, 1(3), 325–362. DOI: [10.1680/ipeds.1952.11259](https://doi.org/10.1680/ipeds.1952.11259).
5. **Relative Gap Stopping Criterion:** Boyce, D., Ralevic-Dekic, B., & Bar-Gera, H. (2004). *Convergence of Traffic Assignments: How Much is Enough?* *Journal of Transportation Engineering*, 130(1), 49–55. DOI: [10.1061/(ASCE)0733-947X(2004)130:1(49)](https://doi.org/10.1061/(ASCE)0733-947X(2004)130:1(49)).
6. **Classic BPR & MSA Textbook:** Sheffi, Y. (1985). *Urban Transportation Networks: Equilibrium Analysis with Mathematical Programming Methods.* Prentice-Hall. *(Origin of default BPR `0.15, 4.0`: U.S. Bureau of Public Roads, *Traffic Assignment Manual*, 1964; no DOI verified.)*

---

## 5. Top 2 Actionable Recommendations for Wave 2 Builder B (`csr_solver.py`)

1. **Replace flat `+15.0` darkness penalty with split-invariant `4.0 * bt` (total `5.0 * bt` free-flow):** Eliminates degree-2 OSM node-splitting inflation (`+15*N min`) across baked city graphs while preserving penalty proportionality to darkness exposure. Keep `safe_lit` parity test expectations explicitly documented as the intentional upgrade over legacy `pilot_sim.py:276`.
2. **Switch MSA step size to MSWA `d=1` (`2/(k+1)`) and emit live `relative_gap`:** Zero added complexity over `1/k`, cuts cold `k=1` AON bias from `25%` to `10%` in 4 iterations, and lets `/benchmarks` report exact realized convergence (`RGap`) alongside `solve_ms` — plus warm-start `flows` from baseline equilibrium for `LIVE_DELTA_MSA_ITERS = 2` ROI perturbation sweeps (verified against cold 4-iter ranking).
