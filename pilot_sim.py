"""
Path Rakshak (INCURSION 2027 · Track 5 · SC-1)
Controlled Synthetic Dendritic Corridor Pilot Simulation

Key Design Guarantees:
1. Symmetric 4-iteration MSA (Method of Successive Averages) equilibrium assignment:
   All wards route simultaneously against prior iteration flows -> 100% order-independent.
   Metrics aggregate demand-weighted across ALL recorded MSA batches (zero overwrite).
2. Zero dead corridors: Every physical road, bridge, transit, and fallback corridor
   carries active flow in >=1 policy/scenario (explicitly asserted at runtime).
3. Clean policy & ablation separation across ~10% / ~30% / 50% disruptions:
   - Naive Road-Only (static time, no GTFS, no crowding, no caution)
   - Path Rakshak MSA ablations: no_crowding vs crowding, fastest vs safe_lit vs step_free vs combined
   - Tier-2 OSM route=bus fallback ablation vs Full GTFS at 10% / 30% / 50%
   - Caution multiplier applied ONLY when use_caution=True
4. Real GTFS per-route stop nodes + explicit inter-route hub transfers.
5. Optional secondary synthetic fault-injection confirmation guard connected dynamically to
   S8_South_Underpass (1 unique session = UNVERIFIED_LOGGED [1.0x], 2-4 = CAUTION [1.5x], >=5 = EDGE_BLOCK).
6. Candidate pruning via static cut-component & reverse-POI reachability pre-screen before MSA ROI.
7. Deterministic 50,000-edge weighted array.array CSR Dijkstra latency & RSS memory benchmark.
"""

from __future__ import annotations

from array import array
import ctypes
import heapq
import json
import math
import os
import sys
import time
import tracemalloc
from dataclasses import dataclass
from typing import Dict, List, Optional, Set, Tuple


DISCONNECTED_PENALTY_MIN = 60.0


@dataclass(frozen=True)
class Edge:
    eid: str
    corridor_id: str
    u: str
    v: str
    mode: str  # "road", "bridge", "gtfs_board", "gtfs_ride", "gtfs_xfer", "gtfs_alight", "bus_board", "bus_ride", "bus_alight"
    base_time: float  # minutes
    capacity: float  # commuters / 15-min peak window
    lit: bool
    step_free: bool
    disruption_tier: int  # 0=survives, 1=10%, 2=30%, 3=50%
    static_caution_tier: int = 0  # static disruption caution (+50% penalty when use_caution=True)
    repair_candidate: Optional[str] = None
    dynamic_gate_tag: Optional[str] = None


def verify_synthetic_fault_quorum(confirmations: List[str], quorum: int = 5) -> dict:
    """
    Optional SC-1 synthetic fault-injection confirmation guard using ephemeral session nonces.
    Prevents single-source transient faults from triggering full corridor blocks (0B PII).
    """
    unique_sessions = len(set(confirmations))
    if unique_sessions >= quorum:
        status = "EDGE_BLOCK"
    elif unique_sessions >= 2:
        status = "CAUTION"
    elif unique_sessions == 1:
        status = "UNVERIFIED_LOGGED"
    else:
        status = "CLEAR"
    return {
        "raw_confirmations": len(confirmations),
        "unique_ephemeral_sessions": unique_sessions,
        "status": status,
    }


def build_synthetic_corridor() -> Tuple[Dict[str, dict], Dict[str, List[str]], List[Edge]]:
    """Builds a zero-dead-corridor 6-ward, 3-bridge + 2-route GTFS corridor."""
    wards = {
        "W1": {"name": "North-West Ward", "pop": 18000, "demand": 460},
        "W2": {"name": "North-East Ward", "pop": 22000, "demand": 520},
        "W3": {"name": "Riverfront Low-Ward", "pop": 15000, "demand": 400},
        "W4": {"name": "Central Market Ward", "pop": 20000, "demand": 380},
        "W5": {"name": "South-West Hill Ward", "pop": 16000, "demand": 360},
        "W6": {"name": "South-East Outer Ward", "pop": 19000, "demand": 440},
    }

    pois = {
        "hospital": ["H1_Central_ER", "H2_East_Clinic"],
        "school": ["S1_Central_High", "S2_North_Academy"],
        "market": ["M1_East_Wholesale", "M2_SouthEast_Mkt"],
    }

    edges: List[Edge] = []

    def add_bi(
        cid: str,
        u: str,
        v: str,
        mode: str,
        t: float,
        cap: float,
        lit: bool,
        step_free: bool,
        disrupt: int = 0,
        static_caution: int = 0,
        repair: Optional[str] = None,
        gate_tag: Optional[str] = None,
    ) -> None:
        edges.append(Edge(f"{cid}_f", cid, u, v, mode, t, cap, lit, step_free, disrupt, static_caution, repair, gate_tag))
        edges.append(Edge(f"{cid}_r", cid, v, u, mode, t, cap, lit, step_free, disrupt, static_caution, repair, gate_tag))

    # --- North Bank Roads (8 primary corridors) ---
    add_bi("N1_W1_Hub", "W1", "N_Hub_W", "road", 3.4, 520, True, True, disrupt=0)
    add_bi("N2_W1_W3_Dark", "W1", "W3", "road", 3.0, 320, False, True, disrupt=2)  # unlit flat shortcut; cuts at 30%
    add_bi("N3_W1_W3_Lit", "W1", "W3", "road", 3.9, 520, True, True, disrupt=2)   # lit road; cuts at 30%
    add_bi("N4_North_School", "N_Hub_W", "S2_North_Academy", "road", 3.0, 680, True, True, disrupt=0)
    add_bi("N5_Trunk_Lit", "N_Hub_W", "N_Hub_E", "road", 4.8, 520, True, True, disrupt=1, repair="L_North_Trunk_Arterial")  # cuts at 10%
    add_bi("N6_Stepped_Overpass", "N_Hub_W", "N_Hub_E", "road", 4.2, 340, True, False, disrupt=0)  # lit BUT stepped!
    add_bi("N7_W2_Hub", "W2", "N_Hub_E", "road", 3.3, 620, True, True, disrupt=0, static_caution=1)
    add_bi("N8_East_Clinic", "N_Hub_E", "H2_East_Clinic", "road", 3.4, 580, True, True, disrupt=3, repair="L_East_Hospital_Link")

    # --- 3 River Bridges ---
    add_bi("B1_Central_Bridge", "N_Hub_W", "S_Hub_C", "bridge", 3.8, 480, True, True, disrupt=2, repair="B1_Central_Bridge")
    add_bi("B2_East_Viaduct", "N_Hub_E", "S_Hub_E", "bridge", 4.8, 460, True, True, disrupt=0, static_caution=2)  # survives 50%, bottleneck
    add_bi("B3_Old_Low_Bridge", "W3", "S_Hub_W", "bridge", 4.0, 360, False, False, disrupt=1, repair="B3_Old_Low_Bridge")  # cuts at 10%

    # --- South Bank Roads (12 primary corridors) ---
    add_bi("S1_W5_SW", "S_Hub_W", "W5", "road", 3.9, 520, True, True, disrupt=3)  # cuts at 50% (W5 loses road-SW)
    add_bi("S2_SW_School", "S_Hub_W", "S1_Central_High", "road", 3.2, 620, True, True, disrupt=0)
    add_bi("S3_SW_Center", "S_Hub_W", "S_Hub_C", "road", 4.2, 560, True, True, disrupt=3, repair="L_SouthWest_Feeder")
    add_bi("S4_Center_W4", "S_Hub_C", "W4", "road", 2.6, 820, True, True, disrupt=0)
    add_bi("S5_Center_H1", "S_Hub_C", "H1_Central_ER", "road", 2.9, 860, True, True, disrupt=0)
    add_bi("S6_W5_Center", "W5", "S_Hub_C", "road", 4.4, 460, True, True, disrupt=3)  # cuts at 50% (W5 isolated road-only!)
    # S8 dynamically controlled by synthetic 5-confirmation fault guard (CAUTION at 10%, EDGE_BLOCK at 30%/50%)
    add_bi("S8_South_Underpass", "S_Hub_C", "S_Hub_E", "road", 3.8, 520, True, True, disrupt=0, repair="L_South_Underpass_5of5", gate_tag="S8_5OF5_GATE")
    add_bi("S9_Dark_Bypass", "S_Hub_C", "S_Hub_E", "road", 4.4, 240, False, True, disrupt=0)  # unlit flat bypass -> saturates under Naive/no-crowd!
    add_bi("S10_SE_Culvert", "S_Hub_E", "W6", "road", 3.5, 580, True, True, disrupt=3, repair="B4_SouthEast_Culvert")  # W6 isolated at 50%
    add_bi("S11_East_Market", "S_Hub_E", "M1_East_Wholesale", "road", 2.6, 740, True, True, disrupt=0)
    add_bi("S12_W6_Market", "W6", "M2_SouthEast_Mkt", "road", 3.8, 420, False, True, disrupt=2)
    add_bi("S13_W5_SW_Step", "W5", "S_Hub_W", "road", 3.1, 320, False, False, disrupt=1)  # faster unlit stepped shortcut cut at 10%

    # --- Full GTFS Per-Route Transit Network (Routes A & B + Inter-Route Hub Transfer at SC) ---
    # Route A (West/Riverfront N-S Spine: W1 <-> N_Hub_W <-> W3 <-> S_Hub_C)
    stops_a = [
        ("W1", "GTFS_A@W1"),
        ("N_Hub_W", "GTFS_A@NW"),
        ("W3", "GTFS_A@W3"),
        ("S_Hub_C", "GTFS_A@SC"),
    ]
    for road_n, stop_n in stops_a:
        edges.append(Edge(f"brdA_{road_n}", f"GTFS_A_STOP_{road_n}", road_n, stop_n, "gtfs_board", 4.0, 860, True, True, disruption_tier=0))
        edges.append(Edge(f"algA_{road_n}", f"GTFS_A_STOP_{road_n}", stop_n, road_n, "gtfs_alight", 1.0, 860, True, True, disruption_tier=0))

    add_bi("GTFS_A1", "GTFS_A@W1", "GTFS_A@NW", "gtfs_ride", 2.5, 900, True, True, disrupt=0)
    add_bi("GTFS_A2", "GTFS_A@NW", "GTFS_A@W3", "gtfs_ride", 2.7, 900, True, True, disrupt=0)
    add_bi("GTFS_A3", "GTFS_A@W3", "GTFS_A@SC", "gtfs_ride", 3.9, 880, True, True, disrupt=0)

    # Route B (East-West Feeder: W2 <-> S_Hub_E <-> S_Hub_C <-> W5)
    stops_b = [
        ("W2", "GTFS_B@W2"),
        ("S_Hub_E", "GTFS_B@SE"),
        ("S_Hub_C", "GTFS_B@SC"),
        ("W5", "GTFS_B@W5"),
    ]
    for road_n, stop_n in stops_b:
        edges.append(Edge(f"brdB_{road_n}", f"GTFS_B_STOP_{road_n}", road_n, stop_n, "gtfs_board", 4.4, 840, True, True, disruption_tier=0))
        edges.append(Edge(f"algB_{road_n}", f"GTFS_B_STOP_{road_n}", stop_n, road_n, "gtfs_alight", 1.0, 840, True, True, disruption_tier=0))

    add_bi("GTFS_B1", "GTFS_B@W2", "GTFS_B@SE", "gtfs_ride", 6.8, 860, True, True, disrupt=0)
    add_bi("GTFS_B2", "GTFS_B@SE", "GTFS_B@SC", "gtfs_ride", 3.5, 860, True, True, disrupt=0)
    add_bi("GTFS_B3", "GTFS_B@SC", "GTFS_B@W5", "gtfs_ride", 4.0, 840, True, True, disrupt=0)  # keeps W5 rescued at 50%!

    # Explicit Inter-Route Hub Transfer at Central Hub SC (Board 1.0 + Headway/2 2.0 = 3.0m + crowd)
    add_bi("GTFS_XFER_SC", "GTFS_A@SC", "GTFS_B@SC", "gtfs_xfer", 3.0, 720, True, True, disrupt=0)

    # --- Tier-2 OSM route=bus Fallback Network (used ONLY when gtfs_mode == "osm_bus_fallback") ---
    bus_stops = [
        ("W1", "BUS@W1"),
        ("W2", "BUS@W2"),
        ("W3", "BUS@W3"),
        ("S_Hub_E", "BUS@SE"),
        ("S_Hub_C", "BUS@SC"),
        ("W5", "BUS@W5"),
    ]
    for road_n, stop_n in bus_stops:
        edges.append(Edge(f"bbrd_{road_n}", f"BUS_STOP_{road_n}", road_n, stop_n, "bus_board", 8.5, 580, True, True, disruption_tier=0))
        edges.append(Edge(f"balg_{road_n}", f"BUS_STOP_{road_n}", stop_n, road_n, "bus_alight", 1.2, 580, True, True, disruption_tier=0))

    add_bi("BUS_L1", "BUS@W1", "BUS@W3", "bus_ride", 4.5, 600, True, True, disrupt=0)
    add_bi("BUS_L2", "BUS@W3", "BUS@SC", "bus_ride", 5.8, 600, True, True, disrupt=0)
    add_bi("BUS_L3", "BUS@W2", "BUS@SE", "bus_ride", 9.6, 600, True, True, disrupt=0)
    add_bi("BUS_L4", "BUS@SE", "BUS@SC", "bus_ride", 5.2, 600, True, True, disrupt=0)
    add_bi("BUS_L5", "BUS@SC", "BUS@W5", "bus_ride", 6.0, 600, True, True, disrupt=0)

    return wards, pois, edges


def build_adj(edges: List[Edge]) -> Dict[str, List[Edge]]:
    adj: Dict[str, List[Edge]] = {}
    for e in edges:
        adj.setdefault(e.u, []).append(e)
        adj.setdefault(e.v, adj.get(e.v, []))
    return adj


def edge_active(
    e: Edge,
    severity_tier: int,
    gtfs_mode: str,
    restored: Set[str],
    s8_blocked: bool,
) -> bool:
    if gtfs_mode == "none" and (e.mode.startswith("gtfs_") or e.mode.startswith("bus_")):
        return False
    if gtfs_mode == "full_gtfs" and e.mode.startswith("bus_"):
        return False
    if gtfs_mode == "osm_bus_fallback" and e.mode.startswith("gtfs_"):
        return False

    if e.dynamic_gate_tag == "S8_5OF5_GATE" and s8_blocked:
        if e.repair_candidate and e.repair_candidate in restored:
            return True
        return False

    if e.disruption_tier > 0 and e.disruption_tier <= severity_tier:
        if e.repair_candidate and e.repair_candidate in restored:
            return True
        return False
    return True


def edge_caution_multiplier(
    e: Edge,
    severity_tier: int,
    use_caution: bool,
    s8_caution: bool,
) -> float:
    """Separates static disruption caution_tier cleanly from the dynamic 5-confirm fault guard."""
    if not use_caution:
        return 1.0
    if e.dynamic_gate_tag == "S8_5OF5_GATE":
        return 1.5 if s8_caution else 1.0
    if e.static_caution_tier > 0 and severity_tier >= e.static_caution_tier:
        return 1.5
    return 1.0


def edge_realized_time(
    e: Edge,
    flow: float,
    severity_tier: int,
    use_caution: bool,
    s8_caution: bool,
) -> float:
    alpha = 0.90 if e.mode in ("road", "bridge") else 0.45
    ratio = flow / max(e.capacity, 1.0)
    caution_mult = edge_caution_multiplier(e, severity_tier, use_caution, s8_caution)
    return e.base_time * caution_mult * (1.0 + alpha * (ratio ** 2))


def edge_routing_cost(
    e: Edge,
    flow: float,
    severity_tier: int,
    mode_policy: str,
    use_crowding: bool,
    use_caution: bool,
    s8_caution: bool,
) -> float:
    t = edge_realized_time(e, flow if use_crowding else 0.0, severity_tier, use_caution, s8_caution)
    cost = t
    if mode_policy in ("safe_lit", "combined") and not e.lit:
        cost += 3.0 * e.base_time + 15.0
    if mode_policy in ("step_free", "combined") and not e.step_free:
        return math.inf
    return cost


def shortest_path(
    adj: Dict[str, List[Edge]],
    src: str,
    targets: Set[str],
    flows: Dict[str, float],
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_crowding: bool,
    use_caution: bool,
    restored: Set[str],
    s8_blocked: bool,
    s8_caution: bool,
) -> Tuple[Optional[str], List[Edge]]:
    dist: Dict[str, float] = {src: 0.0}
    prev_edge: Dict[str, Edge] = {}
    pq: List[Tuple[float, str]] = [(0.0, src)]
    visited: Set[str] = set()

    while pq:
        d, u = heapq.heappop(pq)
        if u in visited:
            continue
        visited.add(u)
        if u in targets:
            path: List[Edge] = []
            cur = u
            while cur != src:
                pe = prev_edge[cur]
                path.append(pe)
                cur = pe.u
            path.reverse()
            return u, path
        for e in adj.get(u, []):
            if not edge_active(e, severity_tier, gtfs_mode, restored, s8_blocked):
                continue
            w = edge_routing_cost(e, flows.get(e.eid, 0.0), severity_tier, mode_policy, use_crowding, use_caution, s8_caution)
            if math.isinf(w):
                continue
            nd = d + w
            if nd < dist.get(e.v, math.inf):
                dist[e.v] = nd
                prev_edge[e.v] = e
                heapq.heappush(pq, (nd, e.v))
    return None, []


def evaluate_policy(
    wards: Dict[str, dict],
    pois: Dict[str, List[str]],
    adj: Dict[str, List[Edge]],
    severity_tier: int,
    gtfs_mode: str,
    mode_policy: str,
    use_crowding: bool,
    use_caution: bool,
    s8_gate_status: str = "CLEAR",
    restored: Optional[Set[str]] = None,
    msa_iters: int = 4,
    used_corridors_out: Optional[Set[str]] = None,
) -> dict:
    """
    Symmetric MSA equilibrium assignment (when use_crowding=True) or static shortest-path (1 iter).
    Aggregates exact demand-weighted metrics across ALL recorded MSA batches (zero overwrite).
    """
    restored = restored or set()
    s8_blocked = s8_gate_status == "EDGE_BLOCK"
    s8_caution = s8_gate_status == "CAUTION"

    iters = msa_iters if use_crowding else 1
    flows: Dict[str, float] = {}
    batch_records: List[Tuple[str, str, float, Optional[str], List[Edge]]] = []
    batch_weight = 1.0 / iters

    for k in range(1, iters + 1):
        aux_flows: Dict[str, float] = {}
        for w_id, w_meta in wards.items():
            for p_type, p_nodes in pois.items():
                trip_share = 0.40 if p_type == "hospital" else 0.30
                full_od_demand = w_meta["demand"] * trip_share
                tgt, path = shortest_path(
                    adj, w_id, set(p_nodes), flows, severity_tier, gtfs_mode, mode_policy,
                    use_crowding, use_caution, restored, s8_blocked, s8_caution
                )
                batch_records.append((w_id, p_type, full_od_demand * batch_weight, tgt, path))
                if tgt is not None:
                    for e in path:
                        aux_flows[e.eid] = aux_flows.get(e.eid, 0.0) + full_od_demand
                        if used_corridors_out is not None:
                            used_corridors_out.add(e.corridor_id)

        step = 1.0 / k
        all_eids = set(flows.keys()) | set(aux_flows.keys())
        flows = {
            eid: (1.0 - step) * flows.get(eid, 0.0) + step * aux_flows.get(eid, 0.0)
            for eid in all_eids
        }

    ward_poi_reachable: Dict[Tuple[str, str], bool] = {}
    reachable_demand_sum = 0.0
    total_demand_sum = 0.0
    reachable_time_weighted = 0.0
    effective_time_weighted = 0.0
    lit_time_weighted = 0.0
    step_free_demand_weighted = 0.0
    er_reachable_demand = 0.0
    er_total_demand = 0.0
    er_time_weighted = 0.0
    er_eff_weighted = 0.0

    for w_id, p_type, b_demand, tgt, path in batch_records:
        total_demand_sum += b_demand
        is_reach = tgt is not None and len(path) > 0
        ward_poi_reachable[(w_id, p_type)] = ward_poi_reachable.get((w_id, p_type), False) or is_reach
        if p_type == "hospital":
            er_total_demand += b_demand

        if is_reach:
            t_real = sum(edge_realized_time(e, flows.get(e.eid, 0.0), severity_tier, use_caution, s8_caution) for e in path)
            t_lit = sum(
                edge_realized_time(e, flows.get(e.eid, 0.0), severity_tier, use_caution, s8_caution)
                for e in path if e.lit
            )
            reachable_demand_sum += b_demand
            reachable_time_weighted += b_demand * t_real
            effective_time_weighted += b_demand * t_real
            lit_time_weighted += b_demand * t_lit
            if all(e.step_free for e in path):
                step_free_demand_weighted += b_demand
            if p_type == "hospital":
                er_reachable_demand += b_demand
                er_time_weighted += b_demand * t_real
                er_eff_weighted += b_demand * t_real
        else:
            effective_time_weighted += b_demand * DISCONNECTED_PENALTY_MIN
            if p_type == "hospital":
                er_eff_weighted += b_demand * DISCONNECTED_PENALTY_MIN

    full_access_wards = 0
    isolated_wards = 0
    poi_reach_counts = {k: 0 for k in pois}
    for w_id in wards:
        cnt = 0
        for p_type in pois:
            if ward_poi_reachable.get((w_id, p_type), False):
                cnt += 1
                poi_reach_counts[p_type] += 1
        if cnt == len(pois):
            full_access_wards += 1
        else:
            isolated_wards += 1

    n_wards = len(wards)
    reachable_pairs = sum(1 for v in ward_poi_reachable.values() if v)
    total_pairs = len(wards) * len(pois)

    return {
        "essential_access_pct": round(100.0 * full_access_wards / n_wards, 1),
        "hospital_access_pct": round(100.0 * poi_reach_counts["hospital"] / n_wards, 1),
        "school_access_pct": round(100.0 * poi_reach_counts["school"] / n_wards, 1),
        "market_access_pct": round(100.0 * poi_reach_counts["market"] / n_wards, 1),
        "full_access_wards": full_access_wards,
        "isolated_wards": isolated_wards,
        "reachable_pairs": f"{reachable_pairs}/{total_pairs}",
        "avg_reachable_min": round(reachable_time_weighted / max(reachable_demand_sum, 1e-6), 2),
        "effective_travel_min": round(effective_time_weighted / max(total_demand_sum, 1e-6), 2),
        "avg_er_reachable_min": round(er_time_weighted / max(er_reachable_demand, 1e-6), 2),
        "effective_er_min": round(er_eff_weighted / max(er_total_demand, 1e-6), 2),
        "safe_lit_share_pct": round(100.0 * lit_time_weighted / max(reachable_time_weighted, 1e-6), 1),
        "step_free_share_pct": round(100.0 * step_free_demand_weighted / max(reachable_demand_sum, 1e-6), 1),
        "max_edge_load_ratio": round(
            max((flows.get(e.eid, 0.0) / e.capacity for lst in adj.values() for e in lst), default=0.0), 2
        ),
    }


def _static_combined_cost(
    e: Edge, severity_tier: int, s8_caution: bool
) -> float:
    if not e.step_free:
        return math.inf
    caution_mult = edge_caution_multiplier(e, severity_tier, True, s8_caution)
    cost = e.base_time * caution_mult
    if not e.lit:
        cost += 3.0 * e.base_time + 15.0
    return cost


def _prescreen_roi_candidates(
    wards: Dict[str, dict],
    pois: Dict[str, List[str]],
    adj: Dict[str, List[Edge]],
    edges: List[Edge],
    candidates: List[str],
    severity_tier: int,
    s8_gate_status: str,
    max_relief_shortlist: int = 4,
) -> Tuple[List[str], dict]:
    """
    Fast static cut-component & reverse multi-source POI reachability pre-screen.
    1. Prunes candidates that are step-free infeasible or cannot improve any ward->POI path.
    2. Always retains candidates that reconnect an isolated (ward, POI) pair; caps pure relief
       candidates to top-K static demand-weighted savings before full 4-iter MSA refinement.
    """
    s8_blocked = s8_gate_status == "EDGE_BLOCK"
    s8_caution = s8_gate_status == "CAUTION"

    rev_adj: Dict[str, List[Edge]] = {}
    for e in edges:
        if edge_active(e, severity_tier, "full_gtfs", set(), s8_blocked) and e.step_free:
            rev_adj.setdefault(e.v, []).append(e)

    rev_cost: Dict[str, Dict[str, float]] = {}
    for p_type, p_nodes in pois.items():
        dist: Dict[str, float] = {pn: 0.0 for pn in p_nodes}
        pq: List[Tuple[float, str]] = [(0.0, pn) for pn in p_nodes]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, math.inf):
                continue
            for e in rev_adj.get(u, []):
                nd = d + _static_combined_cost(e, severity_tier, s8_caution)
                if nd < dist.get(e.u, math.inf):
                    dist[e.u] = nd
                    heapq.heappush(pq, (nd, e.u))
        rev_cost[p_type] = dist

    ward_cost: Dict[str, Dict[str, float]] = {}
    for w_id in wards:
        dist = {w_id: 0.0}
        pq = [(0.0, w_id)]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, math.inf):
                continue
            for e in adj.get(u, []):
                if not edge_active(e, severity_tier, "full_gtfs", set(), s8_blocked) or not e.step_free:
                    continue
                nd = d + _static_combined_cost(e, severity_tier, s8_caution)
                if nd < dist.get(e.v, math.inf):
                    dist[e.v] = nd
                    heapq.heappush(pq, (nd, e.v))
        ward_cost[w_id] = dist

    base_wp_cost = {
        (w_id, p_type): min((ward_cost[w_id].get(pn, math.inf) for pn in p_nodes), default=math.inf)
        for w_id in wards
        for p_type, p_nodes in pois.items()
    }

    reconnecting: List[Tuple[int, float, str]] = []
    relief: List[Tuple[float, str]] = []
    pruned_out: List[str] = []

    for cand in candidates:
        c_edges = [e for e in edges if e.repair_candidate == cand]
        if not any(e.step_free for e in c_edges):
            pruned_out.append(cand)
            continue

        reconn_pairs = 0
        static_saved = 0.0
        for w_id, w_meta in wards.items():
            for p_type in pois:
                trip_share = 0.40 if p_type == "hospital" else 0.30
                od_demand = w_meta["demand"] * trip_share
                old_c = base_wp_cost[(w_id, p_type)]
                best_c = old_c
                for e in c_edges:
                    sc = _static_combined_cost(e, severity_tier, s8_caution)
                    if math.isinf(sc):
                        continue
                    du = ward_cost[w_id].get(e.u, math.inf)
                    dv = rev_cost[p_type].get(e.v, math.inf)
                    if du + sc + dv < best_c:
                        best_c = du + sc + dv
                if math.isinf(old_c) and not math.isinf(best_c):
                    reconn_pairs += 1
                    static_saved += od_demand * max(DISCONNECTED_PENALTY_MIN - best_c, 1.0)
                elif best_c < old_c - 1e-6:
                    static_saved += od_demand * (old_c - best_c)

        if reconn_pairs > 0:
            reconnecting.append((reconn_pairs, static_saved, cand))
        elif static_saved > 0.0:
            relief.append((static_saved, cand))
        else:
            pruned_out.append(cand)

    reconnecting.sort(key=lambda x: (-x[0], -x[1], x[2]))
    relief.sort(key=lambda x: (-x[0], x[1]))
    kept_relief = relief[:max_relief_shortlist]
    for _, dropped in relief[max_relief_shortlist:]:
        pruned_out.append(dropped)

    shortlist = [c for _, _, c in reconnecting] + [c for _, c in kept_relief]
    meta = {
        "pruning_method": "static_reachability_prescreen_then_msa_refinement",
        "total_disrupted_candidates": len(candidates),
        "shortlist_evaluated_with_msa": len(shortlist),
        "pruned_candidates": sorted(pruned_out),
    }
    return shortlist, meta


def rank_bridge_and_link_roi(
    wards: Dict[str, dict],
    pois: Dict[str, List[str]],
    adj: Dict[str, List[Edge]],
    edges: List[Edge],
    severity_tier: int,
    s8_gate_status: str,
) -> Tuple[List[dict], dict]:
    base = evaluate_policy(
        wards, pois, adj, severity_tier, gtfs_mode="full_gtfs", mode_policy="combined",
        use_crowding=True, use_caution=True, s8_gate_status=s8_gate_status
    )
    candidates = sorted({
        e.repair_candidate
        for e in edges
        if e.repair_candidate and (
            (e.disruption_tier > 0 and e.disruption_tier <= severity_tier)
            or (e.dynamic_gate_tag == "S8_5OF5_GATE" and s8_gate_status == "EDGE_BLOCK")
        )
    })
    shortlist, prescreen_meta = _prescreen_roi_candidates(
        wards, pois, adj, edges, candidates, severity_tier, s8_gate_status
    )
    ranked = []
    for cand in shortlist:
        res = evaluate_policy(
            wards, pois, adj, severity_tier, gtfs_mode="full_gtfs", mode_policy="combined",
            use_crowding=True, use_caution=True, s8_gate_status=s8_gate_status, restored={cand}
        )
        delta_access = round(res["essential_access_pct"] - base["essential_access_pct"], 1)
        delta_iso = base["isolated_wards"] - res["isolated_wards"]
        delta_eff_time = round(base["effective_travel_min"] - res["effective_travel_min"], 2)
        ranked.append(
            {
                "candidate": cand,
                "post_access_pct": res["essential_access_pct"],
                "delta_access_pp": delta_access,
                "delta_isolated_wards": delta_iso,
                "delta_effective_time_min": delta_eff_time,
            }
        )
    ranked.sort(key=lambda r: (-r["delta_access_pp"], -r["delta_effective_time_min"], r["candidate"]))
    return ranked[:3], prescreen_meta


def measure_single_od_latency_ms(
    adj: Dict[str, List[Edge]], severity_tier: int, s8_gate_status: str, iterations: int = 1000
) -> float:
    flows: Dict[str, float] = {}
    targets = {"H1_Central_ER", "H2_East_Clinic"}
    s8_blocked = s8_gate_status == "EDGE_BLOCK"
    s8_caution = s8_gate_status == "CAUTION"
    t0 = time.perf_counter()
    for _ in range(iterations):
        shortest_path(
            adj, "W1", targets, flows, severity_tier, "full_gtfs", "combined", True, True, set(), s8_blocked, s8_caution
        )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return round(elapsed_ms / iterations, 4)


def measure_process_rss_mb() -> Tuple[float, str]:
    """Measures current process RSS (WorkingSetSize on Windows, getrusage on POSIX, tracemalloc fallback)."""
    if sys.platform == "win32":
        from ctypes import wintypes

        class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = PROCESS_MEMORY_COUNTERS()
        counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        handle = kernel32.GetCurrentProcess()
        candidates = []
        if hasattr(kernel32, "K32GetProcessMemoryInfo"):
            candidates.append(kernel32.K32GetProcessMemoryInfo)
        try:
            psapi = ctypes.WinDLL("psapi", use_last_error=True)
            if hasattr(psapi, "GetProcessMemoryInfo"):
                candidates.append(psapi.GetProcessMemoryInfo)
        except OSError:
            pass
        for fn in candidates:
            fn.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESS_MEMORY_COUNTERS), wintypes.DWORD]
            fn.restype = wintypes.BOOL
            if fn(handle, ctypes.byref(counters), counters.cb):
                return round(counters.WorkingSetSize / (1024.0 * 1024.0), 2), "win32_WorkingSetSize"
    else:
        try:
            import resource  # type: ignore

            rss_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            divisor = (1024.0 * 1024.0) if sys.platform == "darwin" else 1024.0
            return round(rss_kb / divisor, 2), "posix_ru_maxrss"
        except Exception:
            pass

    if not tracemalloc.is_tracing():
        tracemalloc.start()
    cur, _ = tracemalloc.get_traced_memory()
    return round(cur / (1024.0 * 1024.0), 2), "tracemalloc_current"


def benchmark_50k_csr_ms(num_nodes: int = 12500, out_degree: int = 4, trials: int = 20) -> dict:
    """
    Deterministic 50,000-edge weighted CSR single-OD Dijkstra benchmark using typed array.array
    ('I' / 'd') + bytearray in pure Python stdlib. Evaluates edge_active, lit, step_free,
    and BPR flow/capacity edge-cost inside the relaxation loop, matching Path Rakshak's
    Combined policy cost model, and measures process RSS memory.
    """
    offsets = array("I", (i * out_degree for i in range(num_nodes + 1)))
    total_edges = num_nodes * out_degree
    targets = array("I", [0]) * total_edges
    base_times = array("d", [0.0]) * total_edges
    capacities = array("d", [1.0]) * total_edges
    flows = array("d", [0.0]) * total_edges
    edge_active_arr = bytearray([1] * total_edges)
    edge_lit_arr = bytearray([1] * total_edges)
    edge_step_free_arr = bytearray([1] * total_edges)
    edge_is_road_arr = bytearray([1] * total_edges)
    edge_caution_arr = array("d", [1.0]) * total_edges

    for u in range(num_nodes):
        base = u * out_degree
        nbrs = (
            (u + 1) % num_nodes,
            (u + 113) % num_nodes,
            (u * 7 + 19) % num_nodes,
            (u + 997) % num_nodes,
        )
        for j, v in enumerate(nbrs):
            idx = base + j
            targets[idx] = v
            base_times[idx] = 1.0 + ((u * 3 + j) % 9) * 0.35
            cap = 400.0 + ((u + j * 37) % 5) * 100.0
            capacities[idx] = cap
            flows[idx] = ((u * 5 + j * 17) % 7) * 85.0
            # Keep deterministic disruptions, dark edges, stepped edges, and caution edges
            edge_active_arr[idx] = 0 if ((u * 13 + j) % 10 == 0 and j > 0) else 1
            edge_lit_arr[idx] = 0 if (u + j) % 5 == 0 else 1
            edge_step_free_arr[idx] = 0 if ((u * 3 + j) % 8 == 0 and j > 0) else 1
            edge_is_road_arr[idx] = 0 if (u + j) % 4 == 0 else 1
            edge_caution_arr[idx] = 1.5 if (u + j) % 19 == 0 else 1.0

    inf = math.inf
    times_ms: List[float] = []
    reached = 0
    for t in range(-2, trials):  # 2 warmup runs excluded from stats
        src = (abs(t) * 521) % num_nodes
        dst = (src + num_nodes // 2) % num_nodes
        dist = [inf] * num_nodes
        dist[src] = 0.0
        pq: List[Tuple[float, int]] = [(0.0, src)]
        t0 = time.perf_counter()
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist[u]:
                continue
            if u == dst:
                if t >= 0:
                    reached += 1
                break
            start = offsets[u]
            end = offsets[u + 1]
            for idx in range(start, end):
                if not edge_active_arr[idx] or not edge_step_free_arr[idx]:
                    continue
                ratio = flows[idx] / capacities[idx]
                alpha = 0.90 if edge_is_road_arr[idx] else 0.45
                bt = base_times[idx]
                w = bt * edge_caution_arr[idx] * (1.0 + alpha * ratio * ratio)
                if not edge_lit_arr[idx]:
                    w += 3.0 * bt + 15.0
                nd = d + w
                v = targets[idx]
                if nd < dist[v]:
                    dist[v] = nd
                    heapq.heappush(pq, (nd, v))
        if t >= 0:
            times_ms.append((time.perf_counter() - t0) * 1000.0)

    times_ms.sort()
    rss_mb, rss_method = measure_process_rss_mb()
    return {
        "nodes": num_nodes,
        "directed_edges": total_edges,
        "trials": trials,
        "reached_count": reached,
        "csr_storage": "array('I')/array('d') + bytearray",
        "in_loop_checks": ["edge_active", "step_free", "lit_penalty", "BPR_flow_cap", "caution_mult"],
        "mean_od_ms": round(sum(times_ms) / len(times_ms), 2),
        "p95_od_ms": round(times_ms[int(0.95 * len(times_ms)) - 1], 2),
        "max_od_ms": round(times_ms[-1], 2),
        "process_rss_mb": rss_mb,
        "rss_method": rss_method,
    }


def main() -> None:
    wards, pois, edges = build_synthetic_corridor()
    adj = build_adj(edges)

    gate_tests = {
        "single_source_1": verify_synthetic_fault_quorum(["eph_01"] * 6),
        "3_confirmations": verify_synthetic_fault_quorum(["eph_01", "eph_02", "eph_03"]),
        "5_confirmations": verify_synthetic_fault_quorum(["eph_01", "eph_02", "eph_03", "eph_04", "eph_05"]),
    }
    assert gate_tests["single_source_1"]["unique_ephemeral_sessions"] == 1
    assert gate_tests["single_source_1"]["status"] == "UNVERIFIED_LOGGED"
    assert gate_tests["3_confirmations"]["unique_ephemeral_sessions"] == 3
    assert gate_tests["3_confirmations"]["status"] == "CAUTION"
    assert gate_tests["5_confirmations"]["unique_ephemeral_sessions"] == 5
    assert gate_tests["5_confirmations"]["status"] == "EDGE_BLOCK"

    # Primary physical network corridors (excludes Tier-2 fallback-only bus_* edges)
    primary_corridors = {e.corridor_id for e in edges if e.mode in ("road", "bridge", "gtfs_ride")}
    used_corridors: Set[str] = set()

    healthy_fastest = evaluate_policy(
        wards, pois, adj, severity_tier=0, gtfs_mode="full_gtfs", mode_policy="fastest",
        use_crowding=True, use_caution=True, s8_gate_status="CLEAR", used_corridors_out=used_corridors
    )
    healthy_combined = evaluate_policy(
        wards, pois, adj, severity_tier=0, gtfs_mode="full_gtfs", mode_policy="combined",
        use_crowding=True, use_caution=True, s8_gate_status="CLEAR", used_corridors_out=used_corridors
    )

    sweep_cfg = {
        1: ("10% Mild Disruption", gate_tests["3_confirmations"]["status"]),
        2: ("30% Moderate Flood", gate_tests["5_confirmations"]["status"]),
        3: ("50% Severe Cascade", gate_tests["5_confirmations"]["status"]),
    }

    sweeps = {}
    for tier, (label, s8_status) in sweep_cfg.items():
        down = {
            e.corridor_id
            for e in edges
            if e.mode in ("road", "bridge", "gtfs_ride")
            and ((0 < e.disruption_tier <= tier) or (e.dynamic_gate_tag == "S8_5OF5_GATE" and s8_status == "EDGE_BLOCK"))
        }
        naive = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="none", mode_policy="fastest",
            use_crowding=False, use_caution=False, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        pr_no_crowd = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="full_gtfs", mode_policy="fastest",
            use_crowding=False, use_caution=True, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        pr_fastest_msa = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="full_gtfs", mode_policy="fastest",
            use_crowding=True, use_caution=True, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        pr_safe_lit = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="full_gtfs", mode_policy="safe_lit",
            use_crowding=True, use_caution=True, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        pr_step_free = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="full_gtfs", mode_policy="step_free",
            use_crowding=True, use_caution=True, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        pr_combined = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="full_gtfs", mode_policy="combined",
            use_crowding=True, use_caution=True, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        pr_bus_fallback = evaluate_policy(
            wards, pois, adj, severity_tier=tier, gtfs_mode="osm_bus_fallback", mode_policy="combined",
            use_crowding=True, use_caution=True, s8_gate_status=s8_status, used_corridors_out=used_corridors
        )
        roi, roi_prescreen = rank_bridge_and_link_roi(
            wards, pois, adj, edges, severity_tier=tier, s8_gate_status=s8_status
        )
        od_ms = measure_single_od_latency_ms(adj, severity_tier=tier, s8_gate_status=s8_status)

        sweeps[label] = {
            "s8_dynamic_gate_status": s8_status,
            "corridors_disrupted": f"{len(down)}/{len(primary_corridors)} ({round(100.0 * len(down) / len(primary_corridors), 1)}%)",
            "naive_road_only": naive,
            "ablation_multimodal_no_crowding": pr_no_crowd,
            "path_rakshak_fastest_msa": pr_fastest_msa,
            "path_rakshak_safe_lit": pr_safe_lit,
            "path_rakshak_step_free": pr_step_free,
            "path_rakshak_combined": pr_combined,
            "tier2_osm_bus_fallback": pr_bus_fallback,
            "roi_prescreen": roi_prescreen,
            "top_3_bridge_and_link_roi": roi,
            "pilot_single_od_ms": od_ms,
        }

    all_corridors = {e.corridor_id for e in edges}
    dead_corridors = sorted(all_corridors - used_corridors)
    assert not dead_corridors, f"Dead corridors detected: {dead_corridors}"

    csr_50k = benchmark_50k_csr_ms()

    output = {
        "network_summary": {
            "wards": len(wards),
            "pois": sum(len(v) for v in pois.values()),
            "total_corridors_and_connectors": len(all_corridors),
            "primary_road_bridge_gtfs_corridors": len(primary_corridors),
            "dead_corridors_count": len(dead_corridors),
            "msa_iterations": 4,
            "disconnected_penalty_min": DISCONNECTED_PENALTY_MIN,
        },
        "synthetic_fault_quorum_guard": {
            "scope_note": "Optional SC-1 synthetic fault-injection guard (1 = UNVERIFIED_LOGGED, 2-4 = CAUTION, >=5 = EDGE_BLOCK); zero PII, ephemeral session nonces only.",
            "tests": gate_tests,
        },
        "healthy_baseline_fastest": healthy_fastest,
        "healthy_baseline_combined": healthy_combined,
        "sweeps": sweeps,
        "city_scale_50k_csr_benchmark": csr_50k,
    }

    print("=== PATH RAKSHAK CONTROLLED SYNTHETIC DENDRITIC CORRIDOR PILOT (MSA EQUILIBRIUM) ===")
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
