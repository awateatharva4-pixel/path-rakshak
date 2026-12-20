"""Fast Reverse-POI Dijkstra + 4-Iteration Symmetric MSA solver for preset_sweeps precomputation."""

from __future__ import annotations

from dataclasses import dataclass
import heapq
import json
import math
from typing import Any, Dict, FrozenSet, List, Optional, Sequence, Set, Tuple

from db_schema import EdgeInput, PoiRecord, RepairRecord, WardRecord

DISCONNECTED_PENALTY_MIN = 60.0
MAX_BPR_RATIO = 2.5
DARK_PENALTY_TIME_MULT = 4.0  # Split-invariant extra weight on dark edges (free-flow total = 5.0 * base_time_min)
ROI_TOP_K_FULL_MSA = 5
SEVERITY_TIERS: List[Tuple[int, float, str]] = [
    (0, 0.0, "CLEAR"),
    (1, 10.3, "CAUTION"),
    (2, 27.6, "EDGE_BLOCK"),
    (3, 44.8, "EDGE_BLOCK"),
]


@dataclass(slots=True)
class _CSRGraph:
    """Compact flat CSR-style integer/float arrays for fast pure-Python Dijkstra/MSA."""

    num_nodes: int
    num_edges: int
    offsets: List[int]
    targets: List[int]
    eidx: List[int]
    rev_offsets: List[int]
    rev_u: List[int]
    rev_eidx: List[int]
    e_v: List[int]
    base_t: List[float]
    inv_cap: List[float]
    alpha: List[float]
    lit: List[int]
    sf: List[int]
    cut_tier: List[int]
    cut_pct: List[float]
    caution_tier: List[int]
    feed_g: List[int]
    rep_idx: List[int]
    rep_id_to_idx: Dict[str, int]
    dyn_gate: List[int]
    dark_extra: List[float]


def build_csr_graph(num_nodes: int, edges: Sequence[EdgeInput]) -> _CSRGraph:
    """Build flat forward/reverse CSR arrays once per solver session."""
    num_edges = len(edges)
    offsets = [0] * (num_nodes + 1)
    rev_offsets = [0] * (num_nodes + 1)
    e_v = [0] * num_edges
    base_t = [0.0] * num_edges
    inv_cap = [0.0] * num_edges
    alpha = [0.0] * num_edges
    lit = [0] * num_edges
    sf = [0] * num_edges
    cut_tier = [0] * num_edges
    cut_pct = [0.0] * num_edges
    caution_tier = [0] * num_edges
    feed_g = [0] * num_edges
    rep_idx = [0] * num_edges
    dyn_gate = [0] * num_edges
    dark_extra = [0.0] * num_edges
    rep_id_to_idx: Dict[str, int] = {}
    next_rep = 1

    for i, e in enumerate(edges):
        u = e.u_idx
        v = e.v_idx
        offsets[u + 1] += 1
        rev_offsets[v + 1] += 1
        e_v[i] = v
        bt = float(e.base_time_min)
        base_t[i] = bt
        inv_cap[i] = 1.0 / max(float(e.capacity), 1.0)
        mode = e.solver_mode
        if mode in ("road", "bridge"):
            alpha[i] = 0.90
            feed_g[i] = 0
        elif mode.startswith("gtfs_"):
            alpha[i] = 0.45
            feed_g[i] = 1
        elif mode.startswith("bus_"):
            alpha[i] = 0.45
            feed_g[i] = 2
        else:
            alpha[i] = 0.45
            feed_g[i] = 0
        is_lit = 1 if e.lit else 0
        lit[i] = is_lit
        if not is_lit:
            dark_extra[i] = DARK_PENALTY_TIME_MULT * bt
        sf[i] = 1 if e.step_free else 0
        cut_tier[i] = e.disruption_tier
        cut_pct[i] = e.cut_threshold_pct
        caution_tier[i] = e.static_caution
        rid = e.repair_id
        if rid:
            r_id = rep_id_to_idx.get(rid)
            if r_id is None:
                r_id = next_rep
                rep_id_to_idx[rid] = r_id
                next_rep += 1
            rep_idx[i] = r_id
        if e.dynamic_gate in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE"):
            dyn_gate[i] = 1

    for n in range(num_nodes):
        offsets[n + 1] += offsets[n]
        rev_offsets[n + 1] += rev_offsets[n]

    targets = [0] * num_edges
    eidx = [0] * num_edges
    rev_u = [0] * num_edges
    rev_eidx = [0] * num_edges
    fwd_pos = offsets[:-1]
    rev_pos = rev_offsets[:-1]
    for i, e in enumerate(edges):
        u = e.u_idx
        v = e.v_idx
        fp = fwd_pos[u]
        targets[fp] = v
        eidx[fp] = i
        fwd_pos[u] = fp + 1
        rp = rev_pos[v]
        rev_u[rp] = u
        rev_eidx[rp] = i
        rev_pos[v] = rp + 1

    return _CSRGraph(
        num_nodes=num_nodes,
        num_edges=num_edges,
        offsets=offsets,
        targets=targets,
        eidx=eidx,
        rev_offsets=rev_offsets,
        rev_u=rev_u,
        rev_eidx=rev_eidx,
        e_v=e_v,
        base_t=base_t,
        inv_cap=inv_cap,
        alpha=alpha,
        lit=lit,
        sf=sf,
        cut_tier=cut_tier,
        cut_pct=cut_pct,
        caution_tier=caution_tier,
        feed_g=feed_g,
        rep_idx=rep_idx,
        rep_id_to_idx=rep_id_to_idx,
        dyn_gate=dyn_gate,
        dark_extra=dark_extra,
    )


def _edge_caution_mult(e: EdgeInput, severity_tier: int, use_caution: bool, s8_caution: bool) -> float:
    if not use_caution:
        return 1.0
    if e.dynamic_gate in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE"):
        return 1.5 if s8_caution else 1.0
    if e.static_caution > 0 and severity_tier >= e.static_caution:
        return 1.5
    return 1.0


def _edge_realized_time(e: EdgeInput, flow: float, severity_tier: int, use_caution: bool, s8_caution: bool) -> float:
    alpha = 0.90 if e.solver_mode in ("road", "bridge") else 0.45
    ratio = min(flow / max(e.capacity, 1.0), MAX_BPR_RATIO)
    mult = _edge_caution_mult(e, severity_tier, use_caution, s8_caution)
    return e.base_time_min * mult * (1.0 + alpha * (ratio * ratio))


TIER_TO_PCT = {0: 0.0, 1: 10.3, 2: 27.6, 3: 44.8}


def _edge_active(
    e: EdgeInput,
    severity_tier: int,
    gtfs_mode: str,
    restored_repair_id: Optional[str],
    s8_blocked: bool,
) -> bool:
    if gtfs_mode == "road_only" and (e.solver_mode.startswith("gtfs_") or e.solver_mode.startswith("bus_")):
        return False
    if gtfs_mode == "full_gtfs" and e.solver_mode.startswith("bus_"):
        return False
    if gtfs_mode == "osm_bus_fallback" and e.solver_mode.startswith("gtfs_"):
        return False

    rep_active = restored_repair_id not in (None, "", "none") and e.repair_id == restored_repair_id

    if e.dynamic_gate in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE") and s8_blocked:
        return bool(rep_active)

    sev_pct = TIER_TO_PCT.get(severity_tier, 0.0)
    is_cut = (e.disruption_tier > 0 and e.cut_threshold_pct <= sev_pct + 1e-9) or (
        e.disruption_tier > 0 and e.disruption_tier <= severity_tier
    )
    if is_cut:
        return bool(rep_active)
    return True


def _prescreen_roi_candidates(
    repairs: Sequence[RepairRecord],
    sorted_edges: Sequence[EdgeInput],
    severity_tier: int,
    s8_blocked: bool,
) -> List[str]:
    """Static prescreen pruning step_free=0 decoys & repairs with zero blocked edges at this severity."""
    sev_pct = TIER_TO_PCT.get(severity_tier, 0.0)
    edges_by_rep: Dict[str, List[EdgeInput]] = {}
    for e in sorted_edges:
        if e.repair_id:
            edges_by_rep.setdefault(e.repair_id, []).append(e)

    kept: List[str] = []
    for r in repairs:
        es = edges_by_rep.get(r.repair_id, [])
        if not es:
            continue
        if any(e.step_free == 0 for e in es):
            continue  # Prune inaccessible step_free=0 decoys before full MSA
        has_blocked = any(
            ((e.disruption_tier > 0 and e.cut_threshold_pct <= sev_pct + 1e-9) or (e.disruption_tier > 0 and e.disruption_tier <= severity_tier))
            or (s8_blocked and e.dynamic_gate in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE"))
            for e in es
        )
        if has_blocked:
            kept.append(r.repair_id)
    return kept


def _solve_reverse_poi(
    num_nodes: int,
    edges: Sequence[EdgeInput],
    rev_list: List[List[Tuple[int, int]]],
    flows: List[float],
    target_nodes: Sequence[int],
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_crowding: bool,
    use_caution: bool,
    restored_repair_id: Optional[str],
    s8_blocked: bool,
    s8_caution: bool,
) -> Tuple[List[float], List[int]]:
    dist = [math.inf] * num_nodes
    next_edge = [-1] * num_nodes
    pq: List[Tuple[float, int]] = []
    for tn in target_nodes:
        dist[tn] = 0.0
        pq.append((0.0, tn))
    heapq.heapify(pq)

    penalize_dark = mode_policy in ("safe_lit", "combined")
    lock_step_free = mode_policy in ("step_free", "combined")

    while pq:
        d, v = heapq.heappop(pq)
        if d > dist[v]:
            continue
        for u, edge_idx in rev_list[v]:
            e = edges[edge_idx]
            if not _edge_active(e, severity_tier, gtfs_mode, restored_repair_id, s8_blocked):
                continue
            if lock_step_free and not e.step_free:
                continue
            t = _edge_realized_time(e, flows[edge_idx] if use_crowding else 0.0, severity_tier, use_caution, s8_caution)
            w = t + (DARK_PENALTY_TIME_MULT * e.base_time_min if (penalize_dark and not e.lit) else 0.0)
            nd = d + w
            if nd < dist[u]:
                dist[u] = nd
                next_edge[u] = edge_idx
                heapq.heappush(pq, (nd, u))
    return dist, next_edge


def _trace_path(start_u: int, target_set: Set[int], next_edge: Sequence[int], edges: Sequence[EdgeInput]) -> List[int]:
    path: List[int] = []
    cur = start_u
    visited: Set[int] = set()
    while cur not in target_set:
        if cur in visited:
            return []
        visited.add(cur)
        eidx = next_edge[cur]
        if eidx < 0:
            return []
        path.append(eidx)
        cur = edges[eidx].v_idx
    return path


def _trace_path_csr(start_u: int, target_set: FrozenSet[int], next_edge: List[int], e_v: List[int]) -> List[int]:
    path: List[int] = []
    cur = start_u
    visited: Set[int] = set()
    while cur not in target_set:
        if cur in visited:
            return []
        visited.add(cur)
        ei = next_edge[cur]
        if ei < 0:
            return []
        path.append(ei)
        cur = e_v[ei]
    return path


def _solve_reverse_poi_csr(
    num_nodes: int,
    rev_offsets: List[int],
    rev_u: List[int],
    rev_eidx: List[int],
    edge_w: List[float],
    target_nodes: Sequence[int],
) -> Tuple[List[float], List[int]]:
    """Hot-loop Reverse-POI Dijkstra over pre-filtered active flat CSR with bound locals."""
    heappush = heapq.heappush
    heappop = heapq.heappop
    inf = math.inf

    dist = [inf] * num_nodes
    next_edge = [-1] * num_nodes
    pq: List[Tuple[float, int]] = []
    for tn in target_nodes:
        dist[tn] = 0.0
        pq.append((0.0, tn))
    if len(pq) > 1:
        heapq.heapify(pq)

    while pq:
        d, v = heappop(pq)
        if d > dist[v]:
            continue
        start = rev_offsets[v]
        end = rev_offsets[v + 1]
        for p in range(start, end):
            nd = d + edge_w[rev_eidx[p]]
            u = rev_u[p]
            if nd < dist[u]:
                dist[u] = nd
                next_edge[u] = rev_eidx[p]
                heappush(pq, (nd, u))
    return dist, next_edge


def _prepare_query_state(
    csr: _CSRGraph,
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_caution: bool,
    restored_repair_id: Optional[str],
    s8_blocked: bool,
    s8_caution: bool,
) -> Tuple[List[int], List[int], List[int], List[float], List[float], List[float]]:
    """Build active reverse CSR + precomputed base/dark/BPR edge arrays for one policy query."""
    num_nodes = csr.num_nodes
    num_edges = csr.num_edges
    feed_g = csr.feed_g
    sf = csr.sf
    dyn_gate = csr.dyn_gate
    rep_idx = csr.rep_idx
    cut_tier = csr.cut_tier
    cut_pct = csr.cut_pct
    caution_tier = csr.caution_tier
    base_t = csr.base_t
    alpha = csr.alpha
    dark_extra = csr.dark_extra
    lit = csr.lit

    sev_pct = TIER_TO_PCT.get(severity_tier, 0.0) + 1e-9
    penalize_dark = mode_policy in ("safe_lit", "combined")
    lock_step_free = mode_policy in ("step_free", "combined")
    skip_feed = -1
    only_road = False
    if gtfs_mode == "road_only":
        only_road = True
    elif gtfs_mode == "full_gtfs":
        skip_feed = 2
    elif gtfs_mode == "osm_bus_fallback":
        skip_feed = 1

    rep_target = 0
    if restored_repair_id not in (None, "", "none"):
        rep_target = csr.rep_id_to_idx.get(str(restored_repair_id), -1)

    active = bytearray(num_edges)
    base_eff = [0.0] * num_edges
    alpha_eff = [0.0] * num_edges
    w_base = [0.0] * num_edges

    for i in range(num_edges):
        fg = feed_g[i]
        if only_road:
            if fg != 0:
                continue
        elif fg == skip_feed:
            continue
        if lock_step_free and not sf[i]:
            continue
        is_rep = rep_target > 0 and rep_idx[i] == rep_target
        dg = dyn_gate[i]
        if dg and s8_blocked:
            if not is_rep:
                continue
        else:
            ct = cut_tier[i]
            if ct > 0 and (cut_pct[i] <= sev_pct or ct <= severity_tier):
                if not is_rep:
                    continue
        active[i] = 1
        bt = base_t[i]
        if use_caution:
            if dg:
                be = bt * 1.5 if s8_caution else bt
            else:
                cau = caution_tier[i]
                be = bt * 1.5 if (cau > 0 and severity_tier >= cau) else bt
        else:
            be = bt
        base_eff[i] = be
        alpha_eff[i] = be * alpha[i]
        w_base[i] = be + (dark_extra[i] if (penalize_dark and not lit[i]) else 0.0)

    rev_offsets = csr.rev_offsets
    rev_u = csr.rev_u
    rev_eidx = csr.rev_eidx
    act_offsets = [0] * (num_nodes + 1)
    act_u: List[int] = []
    act_e: List[int] = []
    append_u = act_u.append
    append_e = act_e.append
    for v in range(num_nodes):
        for p in range(rev_offsets[v], rev_offsets[v + 1]):
            ei = rev_eidx[p]
            if active[ei]:
                append_u(rev_u[p])
                append_e(ei)
        act_offsets[v + 1] = len(act_e)

    return act_offsets, act_u, act_e, base_eff, alpha_eff, w_base


def _evaluate_policy_csr(
    csr: _CSRGraph,
    wards: Sequence[WardRecord],
    poi_groups: Dict[str, List[int]],
    target_sets: Dict[str, FrozenSet[int]],
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_crowding: bool,
    use_caution: bool,
    s8_gate_status: str = "CLEAR",
    restored_repair_id: Optional[str] = None,
    msa_iters: int = 4,
) -> dict:
    """Fast CSR Reverse-POI MSA solver with capped BPR, split-invariant dark penalty, and free-flow crowd=0."""
    s8_blocked = s8_gate_status == "EDGE_BLOCK"
    s8_caution = s8_gate_status == "CAUTION"
    iters = msa_iters if use_crowding else 1
    num_nodes = csr.num_nodes
    num_edges = csr.num_edges
    inv_cap = csr.inv_cap
    e_v = csr.e_v
    lit = csr.lit
    sf = csr.sf

    act_offsets, act_u, act_e, base_eff, alpha_eff, w_base = _prepare_query_state(
        csr, severity_tier, gtfs_mode, mode_policy, use_caution,
        restored_repair_id, s8_blocked, s8_caution,
    )

    flows = [0.0] * num_edges
    edge_w = list(w_base)
    active_flow_edges: Set[int] = set()
    batch_weight = 1.0 / iters
    batch_records: List[Tuple[str, str, float, List[int], bool]] = []
    inf = math.inf
    max_ratio_cap = MAX_BPR_RATIO
    poi_items = list(poi_groups.items())

    for k in range(1, iters + 1):
        aux = [0.0] * num_edges
        aux_edges: Set[int] = set()
        rev_cache: Dict[FrozenSet[int], Tuple[List[float], List[int]]] = {}
        for p_type, t_nodes in poi_items:
            trip_share = 0.40 if p_type == "hospital" else 0.30
            t_set = target_sets[p_type]
            cached = rev_cache.get(t_set)
            if cached is None:
                cached = _solve_reverse_poi_csr(num_nodes, act_offsets, act_u, act_e, edge_w, t_nodes)
                rev_cache[t_set] = cached
            dist, next_edge = cached
            for w in wards:
                full_od = w.peak_demand * trip_share
                c_idx = w.centroid_idx
                if dist[c_idx] == inf:
                    batch_records.append((w.ward_id, p_type, full_od * batch_weight, [], False))
                    continue
                if c_idx in t_set:
                    batch_records.append((w.ward_id, p_type, full_od * batch_weight, [], True))
                    continue
                path = _trace_path_csr(c_idx, t_set, next_edge, e_v)
                batch_records.append((w.ward_id, p_type, full_od * batch_weight, path, len(path) > 0))
                for ei in path:
                    aux[ei] += full_od
                    aux_edges.add(ei)

        step = 1.0 / k
        one_minus = 1.0 - step
        new_active: Set[int] = set()
        touched = active_flow_edges | aux_edges
        if k < iters:
            for ei in touched:
                nf = one_minus * flows[ei] + step * aux[ei]
                flows[ei] = nf
                if nf > 0.0:
                    new_active.add(ei)
                    r = nf * inv_cap[ei]
                    if r > max_ratio_cap:
                        r = max_ratio_cap
                    edge_w[ei] = w_base[ei] + alpha_eff[ei] * (r * r)
                else:
                    edge_w[ei] = w_base[ei]
        else:
            for ei in touched:
                nf = one_minus * flows[ei] + step * aux[ei]
                flows[ei] = nf
                if nf > 0.0:
                    new_active.add(ei)
        active_flow_edges = new_active

    # Evaluate realized travel time without BPR congestion when crowding is disabled so crowd=1 >= crowd=0.
    ward_poi_reach: Dict[Tuple[str, str], bool] = {}
    reach_dem = total_dem = reach_tw = eff_tw = lit_tw = step_dem = er_reach_dem = er_total_dem = er_tw = er_eff_w = 0.0
    if use_crowding:
        real_t_cache: Dict[int, float] = {}
        for ei in active_flow_edges:
            r = flows[ei] * inv_cap[ei]
            if r > max_ratio_cap:
                r = max_ratio_cap
            real_t_cache[ei] = base_eff[ei] + alpha_eff[ei] * (r * r)
        for w_id, p_type, b_dem, path, reachable in batch_records:
            total_dem += b_dem
            ward_poi_reach[(w_id, p_type)] = ward_poi_reach.get((w_id, p_type), False) or reachable
            if p_type == "hospital":
                er_total_dem += b_dem
            if reachable:
                t_real = 0.0
                t_lit = 0.0
                all_sf = True
                for ei in path:
                    tr = real_t_cache.get(ei, base_eff[ei])
                    t_real += tr
                    if lit[ei]:
                        t_lit += tr
                    if not sf[ei]:
                        all_sf = False
                reach_dem += b_dem
                reach_tw += b_dem * t_real
                eff_tw += b_dem * t_real
                lit_tw += b_dem * t_lit
                if all_sf:
                    step_dem += b_dem
                if p_type == "hospital":
                    er_reach_dem += b_dem
                    er_tw += b_dem * t_real
                    er_eff_w += b_dem * t_real
            else:
                eff_tw += b_dem * DISCONNECTED_PENALTY_MIN
                if p_type == "hospital":
                    er_eff_w += b_dem * DISCONNECTED_PENALTY_MIN
    else:
        for w_id, p_type, b_dem, path, reachable in batch_records:
            total_dem += b_dem
            ward_poi_reach[(w_id, p_type)] = ward_poi_reach.get((w_id, p_type), False) or reachable
            if p_type == "hospital":
                er_total_dem += b_dem
            if reachable:
                t_real = 0.0
                t_lit = 0.0
                all_sf = True
                for ei in path:
                    tr = base_eff[ei]
                    t_real += tr
                    if lit[ei]:
                        t_lit += tr
                    if not sf[ei]:
                        all_sf = False
                reach_dem += b_dem
                reach_tw += b_dem * t_real
                eff_tw += b_dem * t_real
                lit_tw += b_dem * t_lit
                if all_sf:
                    step_dem += b_dem
                if p_type == "hospital":
                    er_reach_dem += b_dem
                    er_tw += b_dem * t_real
                    er_eff_w += b_dem * t_real
            else:
                eff_tw += b_dem * DISCONNECTED_PENALTY_MIN
                if p_type == "hospital":
                    er_eff_w += b_dem * DISCONNECTED_PENALTY_MIN

    full_access = 0
    isolated = 0
    num_poi_types = len(poi_groups)
    for w in wards:
        cnt = sum(1 for pt in poi_groups if ward_poi_reach.get((w.ward_id, pt), False))
        if cnt == num_poi_types:
            full_access += 1
        else:
            isolated += 1

    max_ratio = max((flows[ei] * inv_cap[ei] for ei in active_flow_edges), default=0.0)
    n_wards = max(len(wards), 1)
    return {
        "essential_access_pct": round(100.0 * full_access / n_wards, 1),
        "isolated_wards": isolated,
        "effective_travel_min": round(eff_tw / max(total_dem, 1e-6), 2),
        "effective_er_min": round(er_eff_w / max(er_total_dem, 1e-6), 2),
        "safe_lit_share_pct": round(100.0 * lit_tw / max(reach_tw, 1e-6), 1),
        "step_free_share_pct": round(100.0 * step_dem / max(reach_dem, 1e-6), 1),
        "max_edge_load_ratio": round(max_ratio, 2),
    }


def evaluate_policy_fast(
    num_nodes: int,
    wards: Sequence[WardRecord],
    poi_groups: Dict[str, List[int]],
    edges: Sequence[EdgeInput],
    rev_list: List[List[Tuple[int, int]]],
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_crowding: bool,
    use_caution: bool,
    s8_gate_status: str = "CLEAR",
    restored_repair_id: Optional[str] = None,
    msa_iters: int = 4,
    *,
    csr: Optional[_CSRGraph] = None,
    target_sets: Optional[Dict[str, FrozenSet[int]]] = None,
) -> dict:
    """Symmetric 4-iteration Reverse-POI MSA matching pilot_sim.py metrics."""
    graph = csr if csr is not None else build_csr_graph(num_nodes, edges)
    tsets = target_sets if target_sets is not None else {pt: frozenset(nodes) for pt, nodes in poi_groups.items()}
    return _evaluate_policy_csr(
        graph, wards, poi_groups, tsets,
        severity_tier, gtfs_mode, mode_policy, use_crowding, use_caution,
        s8_gate_status=s8_gate_status,
        restored_repair_id=restored_repair_id,
        msa_iters=msa_iters,
    )


def _rank_roi_candidates_csr(
    csr: _CSRGraph,
    wards: Sequence[WardRecord],
    poi_groups: Dict[str, List[int]],
    target_sets: Dict[str, FrozenSet[int]],
    cands: Sequence[str],
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_caution: bool,
    s8_status: str,
    base_res: dict,
    msa_iters: int = 4,
    top_k_full: int = ROI_TOP_K_FULL_MSA,
) -> Tuple[List[Tuple[float, float, str]], Dict[str, dict]]:
    """Fast 1-iter CSR prescreen across surviving candidates, then full msa_iters=4 on Top-K."""
    if not cands:
        return [], {}

    # Stage 1: fast 1-iter free-flow CSR prescreen on surviving candidates
    if len(cands) > top_k_full:
        base_fast = _evaluate_policy_csr(
            csr, wards, poi_groups, target_sets,
            severity_tier, gtfs_mode, mode_policy, False, use_caution,
            s8_gate_status=s8_status, restored_repair_id=None, msa_iters=1,
        )
        prescored: List[Tuple[float, float, str]] = []
        for cand in cands:
            fast_res = _evaluate_policy_csr(
                csr, wards, poi_groups, target_sets,
                severity_tier, gtfs_mode, mode_policy, False, use_caution,
                s8_gate_status=s8_status, restored_repair_id=cand, msa_iters=1,
            )
            d_acc = round(fast_res["essential_access_pct"] - base_fast["essential_access_pct"], 1)
            t_sav = round(base_fast["effective_travel_min"] - fast_res["effective_travel_min"], 2)
            prescored.append((d_acc, t_sav, cand))
        prescored.sort(key=lambda x: (-x[0], -x[1], x[2]))
        shortlist = [cand for _, _, cand in prescored[:top_k_full]]
    else:
        shortlist = list(cands)

    # Stage 2: exact msa_iters=4 scoring on Top-K promising candidates
    scored: List[Tuple[float, float, str]] = []
    full_results: Dict[str, dict] = {}
    for cand in shortlist:
        r_res = _evaluate_policy_csr(
            csr, wards, poi_groups, target_sets,
            severity_tier, gtfs_mode, mode_policy, True, use_caution,
            s8_gate_status=s8_status, restored_repair_id=cand, msa_iters=msa_iters,
        )
        full_results[cand] = r_res
        d_acc = round(r_res["essential_access_pct"] - base_res["essential_access_pct"], 1)
        t_sav = round(base_res["effective_travel_min"] - r_res["effective_travel_min"], 2)
        if d_acc > 0.0 or t_sav >= 0.05:
            scored.append((d_acc, t_sav, cand))
    scored.sort(key=lambda x: (-x[0], -x[1], x[2]))
    return scored, full_results


def compute_city_preset_sweeps(
    num_nodes: int,
    wards: Sequence[WardRecord],
    pois: Sequence[PoiRecord],
    repairs: Sequence[RepairRecord],
    sorted_edges: Sequence[EdgeInput],
) -> List[Dict[str, Any]]:
    """Compute lightweight preset_sweeps rows across policies, GTFS modes, severities & Top-3 repairs."""
    poi_groups: Dict[str, List[int]] = {"hospital": [], "school": [], "market": []}
    for p in pois:
        if p.poi_type in poi_groups:
            poi_groups[p.poi_type].append(p.node_idx)
    target_sets = {pt: frozenset(nodes) for pt, nodes in poi_groups.items()}
    csr = build_csr_graph(num_nodes, sorted_edges)

    policy_map = [
        ("combined", "combined", 1),
        ("safe_lit", "safe_lit", 1),
        ("step_free", "step_free", 1),
        ("fastest_msa", "fastest", 1),
        ("naive_gps", "fastest", 0),
    ]
    gtfs_map = [("full_gtfs", "full_gtfs"), ("osm_bus_fallback", "osm_bus_fallback"), ("road_only", "road_only")]

    rows: List[Dict[str, Any]] = []
    seen_keys: Set[str] = set()

    for tier, sev_pct, s8_status in SEVERITY_TIERS:
        top3_repairs = ["none"]
        s8_blocked = s8_status == "EDGE_BLOCK"
        cached_combined_results: Dict[str, dict] = {}
        if tier > 0 or s8_blocked:
            cands = _prescreen_roi_candidates(repairs, sorted_edges, tier, s8_blocked)
            base_res = _evaluate_policy_csr(
                csr, wards, poi_groups, target_sets,
                tier, "full_gtfs", "combined", True, True, s8_status, None, msa_iters=4,
            )
            cached_combined_results["none"] = base_res
            scored, full_results = _rank_roi_candidates_csr(
                csr, wards, poi_groups, target_sets, cands,
                tier, "full_gtfs", "combined", True, s8_status, base_res, msa_iters=4,
            )
            cached_combined_results.update(full_results)
            top3_repairs.extend(c for _, _, c in scored[:3])

        for gtfs_slug, _ in gtfs_map:
            for mode_slug, policy_arg, default_caution in policy_map:
                if mode_slug == "naive_gps" and gtfs_slug != "road_only":
                    continue
                crowd_choices = [0] if mode_slug == "naive_gps" else [1, 0]
                for use_crowd in crowd_choices:
                    repairs_for_cfg = ["none"] if (mode_slug == "naive_gps" or tier == 0 or use_crowd == 0) else top3_repairs
                    for rep_id in repairs_for_cfg:
                        if rep_id != "none" and not (mode_slug == "combined" and gtfs_slug == "full_gtfs"):
                            continue
                        use_caution = 0 if mode_slug == "naive_gps" else default_caution
                        if (
                            mode_slug == "combined"
                            and gtfs_slug == "full_gtfs"
                            and use_crowd == 1
                            and use_caution == 1
                            and rep_id in cached_combined_results
                        ):
                            res = cached_combined_results[rep_id]
                        else:
                            res = _evaluate_policy_csr(
                                csr, wards, poi_groups, target_sets,
                                tier, gtfs_slug, policy_arg, bool(use_crowd), bool(use_caution),
                                s8_status, None if rep_id == "none" else rep_id, msa_iters=4,
                            )
                        key = f"{mode_slug}:{gtfs_slug}:{sev_pct:.1f}:{use_crowd}:{use_caution}:{rep_id}"
                        if key in seen_keys:
                            continue
                        seen_keys.add(key)
                        rows.append(
                            {
                                "sweep_key": key,
                                "mode": mode_slug,
                                "gtfs_mode": gtfs_slug,
                                "severity_pct": sev_pct,
                                "use_crowding": use_crowd,
                                "use_caution": use_caution,
                                "repair_id": rep_id,
                                "essential_access_pct": res["essential_access_pct"],
                                "isolated_wards": res["isolated_wards"],
                                "effective_travel_min": res["effective_travel_min"],
                                "effective_er_min": res["effective_er_min"],
                                "safe_lit_share_pct": res["safe_lit_share_pct"],
                                "step_free_share_pct": res["step_free_share_pct"],
                                "max_edge_load_ratio": res["max_edge_load_ratio"],
                                "payload_json": json.dumps({"kpi_only": True, "metrics": res}),
                            }
                        )
    return rows
