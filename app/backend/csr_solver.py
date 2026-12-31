"""Pure-stdlib CSR Reverse-POI Dijkstra + MSA/MSWA equilibrium solver for Path Rakshak."""

from __future__ import annotations

import ctypes
import heapq
import logging
import math
import sys
import threading
import time
import tracemalloc
from array import array
from collections import OrderedDict, deque
from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Any, Literal

from app.backend.config import (
    CAUTION_SPEED_MULTIPLIER,
    CAUTION_TIER_THRESHOLDS,
    DARK_PENALTY_TIME_MULT,
    DEFAULT_MSA_ITERS,
    DEFAULT_QUORUM_THRESHOLD,
    DISCONNECTED_PENALTY_MIN,
    DYNAMIC_GATE_BLOCK_MIN_PCT,
    DYNAMIC_GATE_CAUTION_MIN_PCT,
    EMERGENCY_FLOOD_PENALTY_MIN,
    EMERGENCY_FLOOD_SPEED_MULT,
    LARGE_GRAPH_EDGE_THRESHOLD,
    LIVE_DELTA_MSA_ITERS,
    MAX_LIVE_ROI_SHORTLIST,
    ROAD_BPR_ALPHA,
    SEVERITY_EPS,
    TRANSIT_BPR_ALPHA,
    TRIP_SHARES,
)

if TYPE_CHECKING:
    from app.backend.data_store import CityContext

logger = logging.getLogger(__name__)
MAX_BPR_RATIO: float = 2.5  # Exact match to v5 baker/precompute_sweeps.py:14
_FLOW_CACHE_MAX_ENTRIES: int = 32
_LARGE_FLOW_CACHE_MAX_ENTRIES: int = 16
_POI_ORDER: tuple[str, ...] = ("hospital", "school", "market")


# ---------------------------------------------------------------------------
# Normalization & Dynamic Gate Helpers
# ---------------------------------------------------------------------------
def normalize_gtfs_mode(gtfs_mode: str) -> str:
    """Normalize transit feed selector ('none' -> 'road_only')."""
    if gtfs_mode == "none":
        return "road_only"
    return gtfs_mode


def normalize_policy_mode(mode: str) -> str:
    """Normalize routing policy selector ('fastest'/'naive_gps' -> 'fastest_msa')."""
    if mode in ("fastest", "naive_gps"):
        return "fastest_msa"
    return mode


def severity_pct_to_tier(severity_pct: float) -> int:
    """Map continuous disruption severity percent to discrete preset tier 0..3."""
    if severity_pct >= CAUTION_TIER_THRESHOLDS[3] - SEVERITY_EPS:
        return 3
    if severity_pct >= CAUTION_TIER_THRESHOLDS[2] - SEVERITY_EPS:
        return 2
    if severity_pct >= CAUTION_TIER_THRESHOLDS[1] - SEVERITY_EPS:
        return 1
    return 0


def effective_dynamic_gate_status(
    severity_pct: float,
    gate_overridden: bool,
    quorum_blocked_idxs: frozenset[int] | set[int],
    quorum_caution_idxs: frozenset[int] | set[int],
    dynamic_gate_corridor_idxs: frozenset[int] | set[int],
) -> str:
    """Resolve effective status ('EDGE_BLOCK' | 'CAUTION' | 'CLEAR') for the 5/5 dynamic gate."""
    if dynamic_gate_corridor_idxs:
        if any(ci in quorum_blocked_idxs for ci in dynamic_gate_corridor_idxs):
            return "EDGE_BLOCK"
        if any(ci in quorum_caution_idxs for ci in dynamic_gate_corridor_idxs):
            return "CAUTION"
    if gate_overridden:
        return "CLEAR"
    if severity_pct >= DYNAMIC_GATE_BLOCK_MIN_PCT - SEVERITY_EPS:
        return "EDGE_BLOCK"
    if severity_pct >= DYNAMIC_GATE_CAUTION_MIN_PCT - SEVERITY_EPS:
        return "CAUTION"
    return "CLEAR"


# ---------------------------------------------------------------------------
# Bounded Thread-Safe Equilibrium Flow Cache (LRU 32)
# ---------------------------------------------------------------------------
class FlowCache:
    """Bounded LRU cache storing baseline equilibrium edge flows as compact array('d')."""

    def __init__(self, max_entries: int = _FLOW_CACHE_MAX_ENTRIES) -> None:
        self._max_entries = max(1, int(max_entries))
        self._lock = threading.Lock()
        self._data: OrderedDict[tuple[Any, ...], array] = OrderedDict()

    @staticmethod
    def make_key(
        city_id: str,
        mode: str,
        gtfs_mode: str,
        severity_pct: float,
        use_crowding: bool,
        use_caution: bool,
        fault_version: int,
        step_schedule: str,
        quorum_threshold: int = DEFAULT_QUORUM_THRESHOLD,
        msa_iters: int = DEFAULT_MSA_ITERS,
    ) -> tuple[Any, ...]:
        return (
            city_id,
            normalize_policy_mode(mode),
            normalize_gtfs_mode(gtfs_mode),
            round(float(severity_pct), 4),
            bool(use_crowding),
            bool(use_caution),
            int(fault_version),
            step_schedule,
            int(quorum_threshold),
            int(msa_iters),
        )

    def evict_city(self, city_id: str) -> int:
        """Drop all cached equilibrium flows belonging to city_id and return evicted count."""
        with self._lock:
            to_delete = [k for k in self._data if k[0] == city_id]
            for k in to_delete:
                del self._data[k]
            return len(to_delete)

    def get(self, key: tuple[Any, ...]) -> array | None:
        with self._lock:
            val = self._data.get(key)
            if val is not None:
                self._data.move_to_end(key)
                return val
            return None

    def put(self, key: tuple[Any, ...], flows: Sequence[float] | array) -> None:
        buf = flows if isinstance(flows, array) and flows.typecode == "d" else array("d", flows)
        cap = (
            min(self._max_entries, _LARGE_FLOW_CACHE_MAX_ENTRIES)
            if len(buf) >= LARGE_GRAPH_EDGE_THRESHOLD
            else self._max_entries
        )
        with self._lock:
            if key in self._data:
                self._data.move_to_end(key)
            self._data[key] = buf
            while len(self._data) > cap:
                self._data.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()


GLOBAL_FLOW_CACHE = FlowCache()


def _ctx_dynamic_gate_corridors(ctx: CityContext) -> frozenset[int]:
    """Return corridor indices carrying dynamic_gate_mask == 1."""
    cached = getattr(ctx, "dynamic_gate_corridor_idxs", None)
    if cached is not None:
        return frozenset(cached)
    csr = ctx.csr
    dg_mask = csr.dynamic_gate_mask
    c_idx = csr.corridor_idx
    found = {c_idx[i] for i in range(csr.num_edges) if dg_mask[i]}
    return frozenset(found)


def _ctx_repair_edges(ctx: CityContext) -> dict[int, tuple[int, ...] | list[int]]:
    """Group directed edge indices by repair_idx > 0, reusing precomputed tuples when present."""
    precomputed = getattr(ctx, "repair_edges_by_idx", None)
    if precomputed:
        return {ri: es for ri, es in enumerate(precomputed) if ri > 0 and es}
    csr = ctx.csr
    rep_arr = csr.repair_idx
    by_rep: dict[int, list[int]] = {}
    for i in range(csr.num_edges):
        ri = rep_arr[i]
        if ri > 0:
            by_rep.setdefault(ri, []).append(i)
    return by_rep


# ---------------------------------------------------------------------------
# Stage 1: Exact v5 Active-CSR Pre-Compaction
# ---------------------------------------------------------------------------
def _prepare_active_reverse_csr(
    ctx: CityContext,
    mode: str,
    gtfs_mode: str,
    severity_pct: float,
    use_caution: bool,
    *,
    quorum_blocked_idxs: frozenset[int] | set[int] = frozenset(),
    quorum_caution_idxs: frozenset[int] | set[int] = frozenset(),
    gate_overridden: bool = False,
    restored_repair_idxs: frozenset[int] | set[int] = frozenset(),
    gate_status_override: str | None = None,
    build_reverse: bool = True,
) -> tuple[list[int], list[int], list[int], array, array, array, array, bytearray, str]:
    """
    Build active reverse CSR + precomputed base/caution/dark/BPR arrays matching
    baker/precompute_sweeps.py:_prepare_query_state 1-to-1.
    """
    csr = ctx.csr
    num_nodes = csr.num_nodes
    num_edges = csr.num_edges

    feed_group = csr.feed_group
    step_free_flags = csr.step_free_flags
    dyn_gate_mask = csr.dynamic_gate_mask
    corridor_idx = csr.corridor_idx
    repair_idx = csr.repair_idx
    disruption_tiers = csr.disruption_tiers
    cut_thresholds = csr.cut_threshold_pct
    static_cautions = csr.static_cautions
    base_times = csr.base_times
    capacities = csr.capacities
    is_road_flags = csr.is_road_flags
    lit_flags = csr.lit_flags

    norm_mode = normalize_policy_mode(mode)
    norm_gtfs = normalize_gtfs_mode(gtfs_mode)

    if gate_status_override is not None:
        gate_status = gate_status_override
    else:
        gate_status = effective_dynamic_gate_status(
            severity_pct=severity_pct,
            gate_overridden=gate_overridden,
            quorum_blocked_idxs=quorum_blocked_idxs,
            quorum_caution_idxs=quorum_caution_idxs,
            dynamic_gate_corridor_idxs=_ctx_dynamic_gate_corridors(ctx),
        )
    gate_blocked = gate_status == "EDGE_BLOCK"
    gate_caution = gate_status == "CAUTION"

    sev_tier = severity_pct_to_tier(severity_pct)
    sev_pct_eps = float(severity_pct) + SEVERITY_EPS
    penalize_dark = norm_mode in ("safe_lit", "combined")
    lock_step_free = norm_mode in ("step_free", "combined")

    only_road = False
    skip_feed = -1
    if norm_gtfs == "road_only":
        only_road = True
    elif norm_gtfs == "full_gtfs":
        skip_feed = 2
    elif norm_gtfs == "osm_bus_fallback":
        skip_feed = 1

    has_restores = bool(restored_repair_idxs)
    has_q_block = bool(quorum_blocked_idxs)
    has_q_caution = bool(quorum_caution_idxs)
    road_alpha = ROAD_BPR_ALPHA
    transit_alpha = TRANSIT_BPR_ALPHA
    caution_mult = CAUTION_SPEED_MULTIPLIER
    dark_mult = DARK_PENALTY_TIME_MULT

    active = bytearray(num_edges)
    # Compact IEEE-754 float64 buffers (~4x less RAM than Python list[float], bit-exact parity).
    base_eff = array("d", [0.0]) * num_edges
    alpha_eff = array("d", [0.0]) * num_edges
    w_base = array("d", [0.0]) * num_edges
    inv_cap = array("d", [0.0]) * num_edges

    for i in range(num_edges):
        # 1. Feed filter
        fg = feed_group[i]
        if only_road:
            if fg != 0:
                continue
        elif fg == skip_feed:
            continue

        # 2. Step-free policy filter
        if lock_step_free and not step_free_flags[i]:
            continue

        # 3. Restore override -> quorum block -> dynamic gate -> severity cut
        is_rep = has_restores and repair_idx[i] in restored_repair_idxs
        c_idx = corridor_idx[i]
        dg = dyn_gate_mask[i]
        if not is_rep:
            if has_q_block and c_idx in quorum_blocked_idxs:
                continue
            if dg and gate_blocked:
                continue
            ct = disruption_tiers[i]
            if ct > 0 and (cut_thresholds[i] <= sev_pct_eps or ct <= sev_tier):
                continue

        active[i] = 1
        bt = base_times[i]
        cap = capacities[i]
        inv_cap[i] = 1.0 / (cap if cap > 1.0 else 1.0)

        if use_caution:
            if (has_q_caution and c_idx in quorum_caution_idxs) or (dg and gate_caution):
                be = bt * caution_mult
            elif not dg:
                cau = static_cautions[i]
                be = bt * caution_mult if (cau > 0 and sev_tier >= cau) else bt
            else:
                be = bt
        else:
            be = bt

        base_eff[i] = be
        alpha_eff[i] = be * (road_alpha if is_road_flags[i] else transit_alpha)
        # Split-invariant darkness penalty scales with raw bt (matching v5 precompute_sweeps.py:99,434)
        w_base[i] = be + (dark_mult * bt if (penalize_dark and not lit_flags[i]) else 0.0)

    if not build_reverse:
        return [], [], [], base_eff, alpha_eff, w_base, inv_cap, active, gate_status

    rev_offsets = csr.rev_offsets
    rev_sources = csr.rev_sources
    rev_to_fwd = csr.rev_to_fwd_edge
    act_rev_offsets = [0] * (num_nodes + 1)
    act_rev_u: list[int] = []
    act_rev_e: list[int] = []
    append_u = act_rev_u.append
    append_e = act_rev_e.append
    for v in range(num_nodes):
        for p in range(rev_offsets[v], rev_offsets[v + 1]):
            ei = rev_to_fwd[p]
            if active[ei]:
                append_u(rev_sources[p])
                append_e(ei)
        act_rev_offsets[v + 1] = len(act_rev_e)

    return act_rev_offsets, act_rev_u, act_rev_e, base_eff, alpha_eff, w_base, inv_cap, active, gate_status


# ---------------------------------------------------------------------------
# Stage 2: High-Speed Reverse-POI Dijkstra & Forward Custom OD Dijkstra
# ---------------------------------------------------------------------------
def _reverse_multisource_poi(
    num_nodes: int,
    act_rev_offsets: list[int],
    act_rev_u: list[int],
    act_rev_e: list[int],
    edge_w: list[float],
    target_nodes: Sequence[int] | frozenset[int],
    ward_centroid_set: frozenset[int] | set[int] | None = None,
) -> tuple[list[float], list[int]]:
    """Hot-loop Reverse-POI Dijkstra with early exit once all ward centroids settle."""
    heappush = heapq.heappush
    heappop = heapq.heappop
    inf = math.inf

    dist = [inf] * num_nodes
    next_edge = [-1] * num_nodes
    pq: list[tuple[float, int]] = []
    for tn in target_nodes:
        if dist[tn] == inf:
            dist[tn] = 0.0
            pq.append((0.0, tn))
    if len(pq) > 1:
        heapq.heapify(pq)

    target_wards = len(ward_centroid_set) if ward_centroid_set else 0
    settled_wards = 0

    while pq:
        d, v = heappop(pq)
        if d > dist[v]:
            continue
        if target_wards and v in ward_centroid_set:  # type: ignore[operator]
            settled_wards += 1
            if settled_wards == target_wards:
                break
        start = act_rev_offsets[v]
        end = act_rev_offsets[v + 1]
        for p in range(start, end):
            ei = act_rev_e[p]
            nd = d + edge_w[ei]
            u = act_rev_u[p]
            if nd < dist[u]:
                dist[u] = nd
                next_edge[u] = ei
                heappush(pq, (nd, u))
    return dist, next_edge


def trace_ward_path(
    start_u: int,
    target_set: frozenset[int] | set[int],
    next_edge: list[int],
    targets: Sequence[int] | array,
    max_steps: int | None = None,
) -> list[int]:
    """Follow reverse-Dijkstra next_edge pointers from ward centroid to a POI target node."""
    path: list[int] = []
    cur = start_u
    visited: set[int] = set()
    limit = max_steps if max_steps is not None else len(next_edge)
    while cur not in target_set:
        if cur in visited or len(path) >= limit:
            return []
        visited.add(cur)
        ei = next_edge[cur]
        if ei < 0:
            return []
        path.append(ei)
        cur = targets[ei]
    return path


def solve_custom_od(
    ctx: CityContext,
    src_idx: int,
    dst_node_set: frozenset[int] | set[int],
    *,
    mode: str = "combined",
    gtfs_mode: str = "full_gtfs",
    severity_pct: float = 0.0,
    use_crowding: bool = True,
    use_caution: bool = True,
    flows: Sequence[float] | array | None = None,
    quorum_blocked_idxs: frozenset[int] | set[int] = frozenset(),
    quorum_caution_idxs: frozenset[int] | set[int] = frozenset(),
    gate_overridden: bool = False,
    restored_repair_idxs: frozenset[int] | set[int] = frozenset(),
    active_state: tuple[Any, ...] | None = None,
) -> tuple[int | None, list[int], float, float]:
    """
    Forward single-source Dijkstra for query_kind in ('custom_od', 'nearest_er').

    Returns (hit_dst_idx, forward_edge_idx_list, total_cost, total_real_min),
    or (None, [], math.inf, math.inf) when disconnected.
    """
    csr = ctx.csr
    num_nodes = csr.num_nodes
    if src_idx < 0 or src_idx >= num_nodes or not dst_node_set:
        return None, [], math.inf, math.inf

    if active_state is None:
        active_state = _prepare_active_reverse_csr(
            ctx,
            mode=mode,
            gtfs_mode=gtfs_mode,
            severity_pct=severity_pct,
            use_caution=use_caution,
            quorum_blocked_idxs=quorum_blocked_idxs,
            quorum_caution_idxs=quorum_caution_idxs,
            gate_overridden=gate_overridden,
            restored_repair_idxs=restored_repair_idxs,
            build_reverse=False,
        )
    _, _, _, base_eff, alpha_eff, w_base, inv_cap, active, _ = active_state

    if src_idx in dst_node_set:
        return src_idx, [], 0.0, 0.0

    offsets = csr.offsets
    targets = csr.targets
    edge_u_idx = ctx.edge_u_idx
    heappush = heapq.heappush
    heappop = heapq.heappop
    inf = math.inf
    has_flows = bool(use_crowding and flows is not None)
    max_r = MAX_BPR_RATIO

    dist = [inf] * num_nodes
    prev_edge = [-1] * num_nodes
    dist[src_idx] = 0.0
    pq: list[tuple[float, int]] = [(0.0, src_idx)]
    hit_dst: int | None = None
    best_cost = inf

    while pq:
        d, u = heappop(pq)
        if d > dist[u]:
            continue
        if u in dst_node_set:
            hit_dst = u
            best_cost = d
            break
        start = offsets[u]
        end = offsets[u + 1]
        for ei in range(start, end):
            if not active[ei]:
                continue
            if has_flows:
                f_val = flows[ei]  # type: ignore[index]
                if f_val > 0.0:
                    r = f_val * inv_cap[ei]
                    if r > max_r:
                        r = max_r
                    w = w_base[ei] + alpha_eff[ei] * (r * r)
                else:
                    w = w_base[ei]
            else:
                w = w_base[ei]
            nd = d + w
            v = targets[ei]
            if nd < dist[v]:
                dist[v] = nd
                prev_edge[v] = ei
                heappush(pq, (nd, v))

    if hit_dst is None:
        return None, [], inf, inf

    edges_rev: list[int] = []
    cur = hit_dst
    visited: set[int] = set()
    while cur != src_idx:
        if cur in visited or len(edges_rev) >= num_nodes:
            return None, [], inf, inf
        visited.add(cur)
        ei = prev_edge[cur]
        if ei < 0:
            return None, [], inf, inf
        edges_rev.append(ei)
        cur = edge_u_idx[ei]
    edges_rev.reverse()

    total_real_min = 0.0
    if has_flows:
        for ei in edges_rev:
            f_val = flows[ei]  # type: ignore[index]
            if f_val > 0.0:
                r = f_val * inv_cap[ei]
                if r > max_r:
                    r = max_r
                total_real_min += base_eff[ei] + alpha_eff[ei] * (r * r)
            else:
                total_real_min += base_eff[ei]
    else:
        for ei in edges_rev:
            total_real_min += base_eff[ei]

    return hit_dst, edges_rev, best_cost, total_real_min


def _classify_fallback_verdict(
    *,
    flooded_crossings: int,
    unlit_segments: int,
    stairs_segments: int,
    uses_transit: bool,
    gtfs_mode_used: str,
    policy_mode: str,
    primary_cut_reason: str,
) -> tuple[str, str]:
    """Return (verdict, plain-English verdict_reason) accounting for flood, stair, and dark barriers."""
    transit_tag = (
        "bus & metro"
        if gtfs_mode_used == "full_gtfs"
        else ("OSM bus links" if gtfs_mode_used == "osm_bus_fallback" else "roads")
    )
    if flooded_crossings >= 3:
        return (
            "high_risk",
            f"High risk: crosses {flooded_crossings} flooded stretches ({EMERGENCY_FLOOD_SPEED_MULT:g}x slower); avoid unless urgent.",
        )
    if flooded_crossings >= 1:
        plural = "stretch" if flooded_crossings == 1 else "stretches"
        extra: list[str] = []
        if policy_mode in ("step_free", "combined") and stairs_segments > 0:
            extra.append(f"{stairs_segments} stair segment{'s' if stairs_segments != 1 else ''}")
        if policy_mode in ("safe_lit", "combined") and unlit_segments > 0:
            extra.append(f"{unlit_segments} unlit")
        suffix = f" ({', '.join(extra)})" if extra else ""
        return (
            "caution",
            f"Caution: crosses {flooded_crossings} flooded {plural} ({EMERGENCY_FLOOD_SPEED_MULT:g}x slower){suffix}.",
        )
    # Zero flooded crossings: still verify stair / lighting policy barriers!
    if policy_mode in ("step_free", "combined") and stairs_segments > 0:
        plural = "segment" if stairs_segments == 1 else "segments"
        return (
            "caution",
            f"0 flooded crossings, but includes {stairs_segments} stair {plural} (step-free route unavailable).",
        )
    if (
        policy_mode in ("safe_lit", "combined")
        and primary_cut_reason == "dark_only"
        and unlit_segments > 0
    ):
        plural = "segment" if unlit_segments == 1 else "segments"
        return (
            "caution",
            f"0 flooded crossings, but includes {unlit_segments} unlit {plural} (lit-only route unavailable).",
        )
    if uses_transit:
        return (
            "recommended",
            f"0 flooded crossings using {transit_tag} to stay clear of closed surface roads.",
        )
    return (
        "recommended",
        "0 flooded crossings via open local streets.",
    )


def _emergency_penalty_dijkstra(
    ctx: CityContext,
    src_idx: int,
    dst_set: frozenset[int] | set[int],
    *,
    policy_mode: str,
    gtfs_mode: str,
    severity_pct: float,
    use_crowding: bool,
    use_caution: bool,
    flows: Sequence[float] | array | None,
    quorum_blocked_idxs: frozenset[int] | set[int],
    quorum_caution_idxs: frozenset[int] | set[int],
    gate_overridden: bool,
    restored_repair_idxs: frozenset[int] | set[int],
    dynamic_gate_corridors: frozenset[int],
    repair_edges: dict[int, tuple[int, ...] | list[int]],
    gate_status: str,
) -> dict[str, Any] | None:
    """
    Minimal-flood penalty Dijkstra for emergency fallback ONLY.
    Hard-blocks neighbor-confirmed quorum closures (quorum_blocked_idxs) unless repaired.
    Flooded/severity-cut edges receive EMERGENCY_FLOOD_PENALTY_MIN search weight and
    EMERGENCY_FLOOD_SPEED_MULT realistic traversal slowdown.
    """
    csr = ctx.csr
    num_nodes = csr.num_nodes
    if src_idx < 0 or src_idx >= num_nodes or not dst_set:
        return None

    offsets = csr.offsets
    targets = csr.targets
    base_times = csr.base_times
    capacities = csr.capacities
    cut_thresholds = csr.cut_threshold_pct
    disruption_tiers = csr.disruption_tiers
    static_cautions = csr.static_cautions
    lit_flags = csr.lit_flags
    step_free_flags = csr.step_free_flags
    is_road_flags = csr.is_road_flags
    feed_group = csr.feed_group
    dynamic_gate_mask = csr.dynamic_gate_mask
    corridor_idx = csr.corridor_idx
    repair_idx = csr.repair_idx
    edge_u_idx = ctx.edge_u_idx

    norm_gtfs = normalize_gtfs_mode(gtfs_mode)
    sev_tier = severity_pct_to_tier(severity_pct)
    sev_eps = severity_pct + SEVERITY_EPS
    has_q_block = bool(quorum_blocked_idxs)
    has_q_caution = bool(quorum_caution_idxs)
    has_restores = bool(restored_repair_idxs)
    has_flows = bool(use_crowding and flows is not None)
    max_r = MAX_BPR_RATIO
    is_gate_auto_cut = (not gate_overridden) and (severity_pct >= DYNAMIC_GATE_BLOCK_MIN_PCT - SEVERITY_EPS)

    inf = math.inf
    heappop = heapq.heappop
    heappush = heapq.heappush
    dist = [inf] * num_nodes
    prev_edge = [-1] * num_nodes
    edge_is_flooded: dict[int, bool] = {}
    edge_real_time: dict[int, float] = {}
    dist[src_idx] = 0.0
    pq: list[tuple[float, int]] = [(0.0, src_idx)]
    hit_dst: int | None = None

    while pq:
        d, u = heappop(pq)
        if d > dist[u]:
            continue
        if u in dst_set:
            hit_dst = u
            break
        start = offsets[u]
        end = offsets[u + 1]
        for ei in range(start, end):
            fg = feed_group[ei]
            if norm_gtfs == "road_only":
                if fg != 0:
                    continue
            elif norm_gtfs == "full_gtfs":
                if fg == 2:
                    continue
            elif fg == 1:
                continue

            c_idx = corridor_idx[ei]
            is_rep = has_restores and repair_idx[ei] in restored_repair_idxs

            # Hard-block 5+ neighbor-confirmed closures unless explicitly repaired
            if not is_rep and has_q_block and c_idx in quorum_blocked_idxs:
                continue

            # Determine flooded (severity-cut) status
            ct = disruption_tiers[ei]
            is_dyn = (dynamic_gate_mask[ei] == 1) or (c_idx in dynamic_gate_corridors)
            if is_rep:
                is_flooded = False
            elif is_dyn and gate_status == "EDGE_BLOCK":
                # Auto severity closure (quorum closures already hard-blocked above)
                is_flooded = is_gate_auto_cut or (ct > 0 and (cut_thresholds[ei] <= sev_eps or ct <= sev_tier))
            else:
                is_flooded = ct > 0 and (cut_thresholds[ei] <= sev_eps or ct <= sev_tier)

            bt = base_times[ei]
            is_caut = (not is_rep) and (
                (use_caution and static_cautions[ei] > 0)
                or (has_q_caution and c_idx in quorum_caution_idxs)
                or (is_dyn and gate_status == "CAUTION")
            )

            if is_flooded:
                real_t = bt * EMERGENCY_FLOOD_SPEED_MULT
                search_w = real_t + EMERGENCY_FLOOD_PENALTY_MIN
            else:
                mult = CAUTION_SPEED_MULTIPLIER if is_caut else 1.0
                real_t = bt * mult
                if has_flows:
                    f_val = flows[ei]  # type: ignore[index]
                    if f_val > 0.0:
                        cap = capacities[ei]
                        inv_c = (1.0 / cap) if cap > 0.0 else 0.0
                        r = f_val * inv_c
                        if r > max_r:
                            r = max_r
                        alpha = ROAD_BPR_ALPHA if is_road_flags[ei] else TRANSIT_BPR_ALPHA
                        real_t += (alpha * bt) * (r * r)
                search_w = real_t

            v = targets[ei]
            nd = d + search_w
            if nd < dist[v]:
                dist[v] = nd
                prev_edge[v] = ei
                edge_is_flooded[ei] = is_flooded
                edge_real_time[ei] = real_t
                heappush(pq, (nd, v))

    if hit_dst is None:
        return None

    edges_rev: list[int] = []
    cur = hit_dst
    visited: set[int] = set()
    while cur != src_idx:
        if cur in visited or len(edges_rev) >= num_nodes:
            return None
        visited.add(cur)
        ei = prev_edge[cur]
        if ei < 0:
            return None
        edges_rev.append(ei)
        cur = edge_u_idx[ei]
    edges_rev.reverse()

    flooded_edges: set[int] = set()
    unlit_segments = 0
    stairs_segments = 0
    uses_transit = False
    eta_min = 0.0
    et_map: dict[int, float] = {}

    for ei in edges_rev:
        et = edge_real_time.get(ei, base_times[ei])
        et_map[ei] = et
        eta_min += et
        if edge_is_flooded.get(ei, False):
            flooded_edges.add(ei)
        if not lit_flags[ei]:
            unlit_segments += 1
        if not step_free_flags[ei]:
            stairs_segments += 1
        if feed_group[ei] != 0:
            uses_transit = True

    return {
        "hit_dst": hit_dst,
        "edges": edges_rev,
        "flooded_edge_set": flooded_edges,
        "edge_times": et_map,
        "eta_min": round(eta_min, 2),
        "flooded_crossings": len(flooded_edges),
        "unlit_segments": unlit_segments,
        "stairs_segments": stairs_segments,
        "edge_count": len(edges_rev),
        "uses_transit": uses_transit,
        "gtfs_mode_used": norm_gtfs,
    }


def solve_emergency_fallback(
    ctx: CityContext,
    src_idx: int,
    dst_set: frozenset[int] | set[int],
    *,
    query_kind: str,
    origin_ward_id: str,
    active_result: dict[str, Any],
    mode: str,
    gtfs_mode: str,
    severity_pct: float,
    use_crowding: bool = True,
    use_caution: bool = True,
    flows: Sequence[float] | array | None = None,
    quorum_blocked_idxs: frozenset[int] | set[int] = frozenset(),
    quorum_caution_idxs: frozenset[int] | set[int] = frozenset(),
    gate_overridden: bool = False,
    restored_repair_idxs: frozenset[int] | set[int] = frozenset(),
    active_state: tuple[Any, ...] | None = None,
) -> dict[str, Any]:
    """
    Compute compulsory structured fallback options when primary solve_custom_od returns None.
    Never mutates evaluate_city_msa() parity. Uses matched-subnet flows only (flows=None for
    cross-subnet transit/osm_bus candidates, flagged via is_uncrowded_estimate=True).
    """
    norm_mode = normalize_policy_mode(mode)
    norm_gtfs = normalize_gtfs_mode(gtfs_mode)
    q_blocked = frozenset(quorum_blocked_idxs)
    q_caution = frozenset(quorum_caution_idxs)
    restored = frozenset(restored_repair_idxs)
    dyn_corrs = _ctx_dynamic_gate_corridors(ctx)
    rep_edges = _ctx_repair_edges(ctx)
    gate_status = effective_dynamic_gate_status(
        severity_pct=severity_pct,
        gate_overridden=gate_overridden,
        quorum_blocked_idxs=q_blocked,
        quorum_caution_idxs=q_caution,
        dynamic_gate_corridor_idxs=dyn_corrs,
    )

    # Determine primary_cut_reason (using FallbackCutReason literal — supports quorum_blocked!)
    primary_cut_reason = "physical_cut"
    if q_blocked:
        no_q_hit, _, _, _ = solve_custom_od(
            ctx,
            src_idx,
            dst_set,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_crowding=use_crowding,
            use_caution=use_caution,
            flows=flows,
            quorum_blocked_idxs=frozenset(),
            quorum_caution_idxs=q_caution,
            gate_overridden=gate_overridden,
            restored_repair_idxs=restored,
            active_state=None,
        )
        if no_q_hit is not None:
            primary_cut_reason = "quorum_blocked"
    if primary_cut_reason != "quorum_blocked":
        ward_iso = "none"
        for wr in active_result.get("ward_results") or ():
            if str(wr.get("ward_id")) == origin_ward_id:
                ward_iso = str(wr.get("isolate_reason") or "none")
                break
        if ward_iso in ("physical_cut", "accessibility_barrier", "dark_only"):
            primary_cut_reason = ward_iso
        elif norm_mode == "step_free":
            primary_cut_reason = "accessibility_barrier"
        elif norm_mode == "safe_lit":
            primary_cut_reason = "dark_only"

    # Build POI node lookup for hospitals (and target POIs)
    poi_by_node: dict[int, dict[str, Any]] = {}
    hosp_nodes: set[int] = set()
    for p in ctx.pois:
        nidx = int(p.get("node_idx", -1))
        if nidx >= 0:
            if p.get("poi_type") == "hospital":
                hosp_nodes.add(nidx)
                poi_by_node[nidx] = p
            elif nidx not in poi_by_node:
                poi_by_node[nidx] = p
    hosp_fset = frozenset(hosp_nodes)

    candidate_specs: list[tuple[str, str, str, frozenset[int], bool]] = []
    # (kind, label_prefix, cand_gtfs, target_nodes, is_same_dest_query)
    if query_kind == "custom_od":
        candidate_specs.append(
            ("emergency_road_same_dest", "Same destination (emergency road)", "road_only", frozenset(dst_set), True)
        )
    candidate_specs.append(
        ("emergency_road_nearest_hospital", "Nearest hospital (emergency road)", "road_only", hosp_fset, False)
    )
    if norm_gtfs != "osm_bus_fallback":
        if query_kind == "custom_od":
            candidate_specs.append(
                ("osm_bus_same_dest", "Same destination (OSM bus links)", "osm_bus_fallback", frozenset(dst_set), True)
            )
        candidate_specs.append(
            ("osm_bus_nearest_hospital", "Nearest hospital (OSM bus links)", "osm_bus_fallback", hosp_fset, False)
        )
    if norm_gtfs != "full_gtfs" and bool(ctx.meta.get("has_full_gtfs", True)):
        if query_kind == "custom_od":
            candidate_specs.append(
                ("transit_same_dest", "Same destination (bus & metro)", "full_gtfs", frozenset(dst_set), True)
            )
        candidate_specs.append(
            ("transit_nearest_hospital", "Nearest hospital (bus & metro)", "full_gtfs", hosp_fset, False)
        )

    verdict_rank = {"recommended": 0, "caution": 1, "high_risk": 2}
    deduped: dict[tuple[int, str, tuple[int, ...]], dict[str, Any]] = {}

    for kind, label_prefix, cand_gtfs, target_nodes, _ in candidate_specs:
        if not target_nodes:
            continue
        # Matched-subnet flow rule: never feed road_only flows into full_gtfs or osm_bus_fallback!
        cand_flows = flows if (flows is not None and cand_gtfs == norm_gtfs) else None
        is_uncrowded = cand_flows is None
        res = _emergency_penalty_dijkstra(
            ctx,
            src_idx,
            target_nodes,
            policy_mode=norm_mode,
            gtfs_mode=cand_gtfs,
            severity_pct=severity_pct,
            use_crowding=use_crowding and (cand_flows is not None),
            use_caution=use_caution,
            flows=cand_flows,
            quorum_blocked_idxs=q_blocked,
            quorum_caution_idxs=q_caution,
            gate_overridden=gate_overridden,
            restored_repair_idxs=restored,
            dynamic_gate_corridors=dyn_corrs,
            repair_edges=rep_edges,
            gate_status=gate_status,
        )
        if res is None:
            continue
        hit_dst = int(res["hit_dst"])
        is_same_dest = bool(query_kind == "custom_od" and hit_dst in dst_set)
        verdict, verdict_reason = _classify_fallback_verdict(
            flooded_crossings=res["flooded_crossings"],
            unlit_segments=res["unlit_segments"],
            stairs_segments=res["stairs_segments"],
            uses_transit=res["uses_transit"],
            gtfs_mode_used=cand_gtfs,
            policy_mode=norm_mode,
            primary_cut_reason=primary_cut_reason,
        )
        poi = poi_by_node.get(hit_dst)
        dest_id = str(poi["poi_id"]) if poi else None
        dest_name = str(poi["poi_name"]) if poi else f"Node {hit_dst}"
        dest_type = str(poi["poi_type"]) if poi else None
        opt_id = f"{kind}:{dest_id or hit_dst}"
        candidate = {
            "option_id": opt_id,
            "kind": kind,
            "label": label_prefix,
            "verdict": verdict,
            "verdict_reason": verdict_reason,
            "destination_id": dest_id,
            "destination_name": dest_name,
            "destination_type": dest_type,
            "eta_min": res["eta_min"],
            "is_uncrowded_estimate": is_uncrowded,
            "flooded_crossings": res["flooded_crossings"],
            "unlit_segments": res["unlit_segments"],
            "stairs_segments": res["stairs_segments"],
            "edge_count": res["edge_count"],
            "uses_transit": res["uses_transit"],
            "gtfs_mode_used": cand_gtfs,
            "is_same_dest": is_same_dest,
            # Internal fields used by main.py to stitch GeoJSON & ItinerarySteps
            "_edges": res["edges"],
            "_flooded_edge_set": res["flooded_edge_set"],
            "_edge_times": res["edge_times"],
            "_cand_flows": cand_flows,
            "_destination_node_idx": hit_dst,
        }
        sig = (hit_dst, cand_gtfs, tuple(res["edges"]))
        prev = deduped.get(sig)
        if prev is None or (candidate["is_same_dest"] and not prev["is_same_dest"]):
            deduped[sig] = candidate

    options = list(deduped.values())
    if query_kind == "custom_od":
        options.sort(
            key=lambda o: (
                verdict_rank.get(o["verdict"], 9),
                o["flooded_crossings"],
                0 if o["is_same_dest"] else 1,
                o["eta_min"],
                o["unlit_segments"] + o["stairs_segments"],
                o["option_id"],
            )
        )
    else:
        options.sort(
            key=lambda o: (
                verdict_rank.get(o["verdict"], 9),
                o["flooded_crossings"],
                o["eta_min"],
                o["unlit_segments"] + o["stairs_segments"],
                o["option_id"],
            )
        )

    rec_id = options[0]["option_id"] if options else None
    note = (
        f"Emergency detours penalize flooded stretches (+{EMERGENCY_FLOOD_PENALTY_MIN:g} min weight, "
        f"{EMERGENCY_FLOOD_SPEED_MULT:g}x slower). Neighbor-confirmed closures stay hard-blocked."
    )
    if not options:
        note = (
            "All routes (including emergency narrow-road detours and transit) are blocked "
            "under current flood and neighbor-confirmed closures."
        )
    return {
        "label": "SIMULATED",
        "primary_cut_reason": primary_cut_reason,
        "quorum_blocked_avoided": len(q_blocked),
        "recommended_option_id": rec_id,
        "flood_penalty_note": note,
        "options": options,
    }


# ---------------------------------------------------------------------------
# Stage 3: Equilibrium Solver (Classic MSA & MSWA d=1 + Warm-Start Delta-MSA)
# ---------------------------------------------------------------------------
def _build_reverse_from_active(
    num_nodes: int,
    rev_offsets: array,
    rev_sources: array,
    rev_to_fwd: array,
    active: bytearray,
) -> tuple[list[int], list[int], list[int]]:
    """Build active reverse CSR adjacency lists from a precomputed active edge mask."""
    act_rev_offsets = [0] * (num_nodes + 1)
    act_rev_u: list[int] = []
    act_rev_e: list[int] = []
    append_u = act_rev_u.append
    append_e = act_rev_e.append
    for v in range(num_nodes):
        for p in range(rev_offsets[v], rev_offsets[v + 1]):
            ei = rev_to_fwd[p]
            if active[ei]:
                append_u(rev_sources[p])
                append_e(ei)
        act_rev_offsets[v + 1] = len(act_rev_e)
    return act_rev_offsets, act_rev_u, act_rev_e


def _poi_types_and_sets(ctx: CityContext) -> tuple[list[tuple[str, frozenset[int]]], dict[int, tuple[str, str]]]:
    """Extract ordered (poi_type, node_frozenset) pairs and hospital node -> (id, name) map."""
    cached = getattr(ctx, "_poi_lookup_cache", None)
    if cached is not None:
        return cached
    poi_node_sets: Mapping[str, frozenset[int]] = ctx.poi_node_sets
    items: list[tuple[str, frozenset[int]]] = []
    for pt in _POI_ORDER:
        if pt in poi_node_sets:
            items.append((pt, frozenset(poi_node_sets[pt])))
    for pt, nodes in poi_node_sets.items():
        if pt not in _POI_ORDER:
            items.append((pt, frozenset(nodes)))

    hosp_lookup: dict[int, tuple[str, str]] = {}
    for p in ctx.pois_by_type.get("hospital", ()):
        hosp_lookup.setdefault(p["node_idx"], (p["poi_id"], p["poi_name"]))
    result = (items, hosp_lookup)
    try:
        ctx._poi_lookup_cache = result  # type: ignore[attr-defined]
    except Exception:
        pass
    return result


def _reverse_bfs_reachable(
    num_nodes: int,
    act_rev_offsets: list[int],
    act_rev_u: list[int],
    target_nodes: Sequence[int] | frozenset[int],
    ward_centroid_set: frozenset[int] | set[int] | None = None,
) -> bytearray:
    """Unweighted reverse BFS reachability with early exit once all ward centroids are visited."""
    visited = bytearray(num_nodes)
    q: deque[int] = deque()
    target_wards = len(ward_centroid_set) if ward_centroid_set else 0
    seen_wards = 0
    for tn in target_nodes:
        if not visited[tn]:
            visited[tn] = 1
            q.append(tn)
            if target_wards and tn in ward_centroid_set:  # type: ignore[operator]
                seen_wards += 1
    if target_wards and seen_wards == target_wards:
        return visited
    popleft = q.popleft
    append = q.append
    while q:
        v = popleft()
        start = act_rev_offsets[v]
        end = act_rev_offsets[v + 1]
        for p in range(start, end):
            u = act_rev_u[p]
            if not visited[u]:
                visited[u] = 1
                if target_wards and u in ward_centroid_set:  # type: ignore[operator]
                    seen_wards += 1
                    if seen_wards == target_wards:
                        return visited
                append(u)
    return visited


def _classify_isolate_reasons(
    ctx: CityContext,
    missing_pairs: list[tuple[str, str]],
    mode: str,
    gtfs_mode: str,
    severity_pct: float,
    use_caution: bool,
    quorum_blocked_idxs: frozenset[int] | set[int],
    quorum_caution_idxs: frozenset[int] | set[int],
    gate_overridden: bool,
    restored_repair_idxs: frozenset[int] | set[int],
) -> dict[str, str]:
    """Classify failed (ward_id, poi_type) pairs into physical_cut / accessibility_barrier / dark_only."""
    if not missing_pairs:
        return {}
    norm_mode = normalize_policy_mode(mode)
    ward_by_id = {w["ward_id"]: w for w in ctx.wards}
    ward_centroid_set = ctx.ward_centroid_set
    poi_node_sets = ctx.poi_node_sets
    num_nodes = ctx.csr.num_nodes

    if norm_mode == "fastest_msa":
        return {w_id: "physical_cut" for w_id, _ in missing_pairs}

    # Check reachability under fastest_msa (ignores lighting and step-free barriers) via BFS
    fastest_state = _prepare_active_reverse_csr(
        ctx,
        mode="fastest_msa",
        gtfs_mode=gtfs_mode,
        severity_pct=severity_pct,
        use_caution=use_caution,
        quorum_blocked_idxs=quorum_blocked_idxs,
        quorum_caution_idxs=quorum_caution_idxs,
        gate_overridden=gate_overridden,
        restored_repair_idxs=restored_repair_idxs,
    )
    fastest_reach_cache: dict[str, bytearray] = {}
    step_free_reach_cache: dict[str, bytearray] = {}
    step_free_state: tuple[Any, ...] | None = None

    priority = {"none": 0, "dark_only": 1, "accessibility_barrier": 2, "physical_cut": 3}
    reasons: dict[str, str] = {}

    for w_id, p_type in missing_pairs:
        c_idx = ward_by_id[w_id]["centroid_idx"]
        t_nodes = poi_node_sets[p_type]
        if p_type not in fastest_reach_cache:
            fastest_reach_cache[p_type] = _reverse_bfs_reachable(
                num_nodes,
                fastest_state[0],
                fastest_state[1],
                t_nodes,
                ward_centroid_set,
            )
        if not fastest_reach_cache[p_type][c_idx]:
            r = "physical_cut"
        elif norm_mode == "safe_lit":
            r = "dark_only"
        else:
            # combined or step_free: check whether step-free alone blocks this pair
            if step_free_state is None:
                step_free_state = _prepare_active_reverse_csr(
                    ctx,
                    mode="step_free",
                    gtfs_mode=gtfs_mode,
                    severity_pct=severity_pct,
                    use_caution=use_caution,
                    quorum_blocked_idxs=quorum_blocked_idxs,
                    quorum_caution_idxs=quorum_caution_idxs,
                    gate_overridden=gate_overridden,
                    restored_repair_idxs=restored_repair_idxs,
                )
            if p_type not in step_free_reach_cache:
                step_free_reach_cache[p_type] = _reverse_bfs_reachable(
                    num_nodes,
                    step_free_state[0],
                    step_free_state[1],
                    t_nodes,
                    ward_centroid_set,
                )
            r = "accessibility_barrier" if not step_free_reach_cache[p_type][c_idx] else "dark_only"

        prev = reasons.get(w_id, "none")
        if priority[r] > priority[prev]:
            reasons[w_id] = r

    return reasons


def _compute_step_and_batch_weights(iters: int, is_mswa: bool, is_warm: bool) -> tuple[list[float], list[float]]:
    """Compute exact per-iteration step sizes and normalized auxiliary weights for MSA/MSWA + warm start."""
    steps: list[float] = []
    weights: list[float] = []
    for k in range(1, iters + 1):
        eff_k = k + 1 if is_warm else k
        step_k = (2.0 / (eff_k + 1.0)) if is_mswa else (1.0 / eff_k)
        steps.append(step_k)
        one_minus = 1.0 - step_k
        for j in range(len(weights)):
            weights[j] *= one_minus
        weights.append(step_k)
    total = sum(weights)
    if total > 0.0:
        weights = [w / total for w in weights]
    else:
        bw = 1.0 / max(iters, 1)
        weights = [bw] * iters
    return steps, weights


def evaluate_city_msa(
    ctx: CityContext,
    *,
    mode: str = "combined",
    gtfs_mode: str = "full_gtfs",
    severity_pct: float = 0.0,
    use_crowding: bool = True,
    use_caution: bool = True,
    quorum_blocked_idxs: frozenset[int] | set[int] = frozenset(),
    quorum_caution_idxs: frozenset[int] | set[int] = frozenset(),
    gate_overridden: bool = False,
    restored_repair_idxs: frozenset[int] | set[int] = frozenset(),
    msa_iters: int = DEFAULT_MSA_ITERS,
    disconnected_penalty_min: float = DISCONNECTED_PENALTY_MIN,
    step_schedule: Literal["classic", "mswa"] = "classic",
    warm_start_flows: Sequence[float] | array | None = None,
    fault_version: int = 0,
    quorum_threshold: int = DEFAULT_QUORUM_THRESHOLD,
    include_diagnostics: bool = True,
    store_flow_cache: bool = True,
    gate_status_override: str | None = None,
) -> dict[str, Any]:
    """
    Evaluate citywide essential access & travel equilibrium using Reverse-POI Dijkstra + MSA/MSWA.

    - step_schedule='classic' (step=1/k): exact 0.00 parity against v5 preset_sweeps.
    - step_schedule='mswa' (step=2/(k+1)): Liu, He, & He (2009) weighted averaging.
    - warm_start_flows: initializes flows from baseline equilibrium for delta-MSA ROI perturbations.
    """
    csr = ctx.csr
    num_nodes = csr.num_nodes
    num_edges = csr.num_edges
    targets = csr.targets
    lit_flags = csr.lit_flags
    step_free_flags = csr.step_free_flags
    corridor_idx = csr.corridor_idx
    wards = ctx.wards
    ward_centroid_set = ctx.ward_centroid_set
    poi_items, hosp_lookup = _poi_types_and_sets(ctx)

    norm_mode = normalize_policy_mode(mode)
    norm_gtfs = normalize_gtfs_mode(gtfs_mode)
    iters = max(1, int(msa_iters)) if use_crowding else 1
    is_mswa = step_schedule == "mswa"
    is_warm = bool(use_crowding and warm_start_flows is not None)

    (
        act_rev_offsets,
        act_rev_u,
        act_rev_e,
        base_eff,
        alpha_eff,
        w_base,
        inv_cap,
        active,
        gate_status,
    ) = _prepare_active_reverse_csr(
        ctx,
        mode=norm_mode,
        gtfs_mode=norm_gtfs,
        severity_pct=severity_pct,
        use_caution=use_caution,
        quorum_blocked_idxs=quorum_blocked_idxs,
        quorum_caution_idxs=quorum_caution_idxs,
        gate_overridden=gate_overridden,
        restored_repair_idxs=restored_repair_idxs,
        gate_status_override=gate_status_override,
    )

    max_ratio_cap = MAX_BPR_RATIO
    edge_w = list(w_base)
    active_flow_edges: set[int] = set()

    if is_warm:
        flows = array("d", warm_start_flows)  # type: ignore[arg-type]
        for ei in range(num_edges):
            if active[ei]:
                f_val = flows[ei]
                if f_val > 0.0:
                    active_flow_edges.add(ei)
                    r = f_val * inv_cap[ei]
                    if r > max_ratio_cap:
                        r = max_ratio_cap
                    edge_w[ei] = w_base[ei] + alpha_eff[ei] * (r * r)
            else:
                flows[ei] = 0.0
    else:
        flows = array("d", [0.0] * num_edges)

    # Exact normalized auxiliary weights derived from the actual step sequence
    steps, batch_weights = _compute_step_and_batch_weights(iters, is_mswa, is_warm)

    batch_records: list[tuple[str, str, float, list[int], bool]] = []
    ward_paths: dict[tuple[str, str], list[int]] = {}
    ward_hospital_hit: dict[str, int | None] = {}
    active_corridor_idxs: set[int] = set()
    inf = math.inf
    relative_gap = 1.0

    for k in range(1, iters + 1):
        aux = [0.0] * num_edges
        aux_edges: set[int] = set()
        rev_cache: dict[frozenset[int], tuple[list[float], list[int]]] = {}
        bw_k = batch_weights[k - 1]
        is_last = k == iters

        for p_type, t_set in poi_items:
            trip_share = TRIP_SHARES.get(p_type, 0.30)
            cached = rev_cache.get(t_set)
            if cached is None:
                cached = _reverse_multisource_poi(
                    num_nodes,
                    act_rev_offsets,
                    act_rev_u,
                    act_rev_e,
                    edge_w,
                    t_set,
                    ward_centroid_set,
                )
                rev_cache[t_set] = cached
            dist, next_edge = cached

            for w in wards:
                w_id = w["ward_id"]
                full_od = w["peak_demand"] * trip_share
                c_idx = w["centroid_idx"]
                if dist[c_idx] == inf:
                    batch_records.append((w_id, p_type, full_od * bw_k, [], False))
                    if is_last:
                        ward_paths[(w_id, p_type)] = []
                        if p_type == "hospital":
                            ward_hospital_hit[w_id] = None
                    continue
                if c_idx in t_set:
                    batch_records.append((w_id, p_type, full_od * bw_k, [], True))
                    if is_last:
                        ward_paths[(w_id, p_type)] = []
                        if p_type == "hospital":
                            ward_hospital_hit[w_id] = c_idx
                    continue
                path = trace_ward_path(c_idx, t_set, next_edge, targets, max_steps=num_nodes)
                reachable = len(path) > 0
                batch_records.append((w_id, p_type, full_od * bw_k, path, reachable))
                for ei in path:
                    aux[ei] += full_od
                    aux_edges.add(ei)
                if is_last:
                    ward_paths[(w_id, p_type)] = path
                    if reachable:
                        for ei in path:
                            active_corridor_idxs.add(corridor_idx[ei])
                        if p_type == "hospital":
                            ward_hospital_hit[w_id] = targets[path[-1]]
                    elif p_type == "hospital":
                        ward_hospital_hit[w_id] = None

        # Compute link-based Relative Gap right before updating flows on the final iteration
        if is_last:
            if active_flow_edges:
                cost_x = 0.0
                for ei in active_flow_edges:
                    cost_x += edge_w[ei] * flows[ei]
                if cost_x > 0.0:
                    cost_y = 0.0
                    for ei in aux_edges:
                        cost_y += edge_w[ei] * aux[ei]
                    gap = (cost_x - cost_y) / cost_x
                    relative_gap = round(gap if gap > 0.0 else 0.0, 6)
                else:
                    relative_gap = 0.0
            else:
                relative_gap = 1.0 if use_crowding else 0.0

        step = steps[k - 1]
        one_minus = 1.0 - step
        new_active: set[int] = set()
        touched = active_flow_edges | aux_edges
        if not is_last:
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

    # Post-MSA demand-weighted KPI evaluation
    ward_poi_reach: dict[tuple[str, str], bool] = {}
    reach_dem = total_dem = reach_tw = eff_tw = lit_tw = step_dem = 0.0
    er_reach_dem = er_total_dem = er_tw = er_eff_w = 0.0
    disc_pen = float(disconnected_penalty_min)

    real_t_cache: dict[int, float] = {}
    if use_crowding:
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
            if use_crowding:
                for ei in path:
                    tr = real_t_cache.get(ei, base_eff[ei])
                    t_real += tr
                    if lit_flags[ei]:
                        t_lit += tr
                    if not step_free_flags[ei]:
                        all_sf = False
            else:
                for ei in path:
                    tr = base_eff[ei]
                    t_real += tr
                    if lit_flags[ei]:
                        t_lit += tr
                    if not step_free_flags[ei]:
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
            eff_tw += b_dem * disc_pen
            if p_type == "hospital":
                er_eff_w += b_dem * disc_pen

    num_poi_types = len(poi_items)
    poi_type_keys = [pt for pt, _ in poi_items]
    type_access_counts = {pt: 0 for pt in poi_type_keys}
    full_access = 0
    isolated = 0
    reached_pairs = 0
    missing_pairs: list[tuple[str, str]] = []

    for w in wards:
        w_id = w["ward_id"]
        cnt = 0
        for pt in poi_type_keys:
            if ward_poi_reach.get((w_id, pt), False):
                cnt += 1
                reached_pairs += 1
                type_access_counts[pt] += 1
            else:
                missing_pairs.append((w_id, pt))
        if cnt == num_poi_types:
            full_access += 1
        else:
            isolated += 1

    max_ratio = 0.0
    overloaded_edges = 0
    for ei in active_flow_edges:
        r = flows[ei] * inv_cap[ei]
        if r > max_ratio:
            max_ratio = r
        if r > 1.0:
            overloaded_edges += 1

    n_wards = max(len(wards), 1)
    total_pairs = len(wards) * num_poi_types

    # Per-ward ER info & isolate reason diagnostics
    isolate_reasons: dict[str, str] = {}
    if include_diagnostics and missing_pairs:
        isolate_reasons = _classify_isolate_reasons(
            ctx,
            missing_pairs=missing_pairs,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_caution=use_caution,
            quorum_blocked_idxs=quorum_blocked_idxs,
            quorum_caution_idxs=quorum_caution_idxs,
            gate_overridden=gate_overridden,
            restored_repair_idxs=restored_repair_idxs,
        )

    ward_results: list[dict[str, Any]] = []
    if include_diagnostics:
        for w in wards:
            w_id = w["ward_id"]
            w_reach = all(ward_poi_reach.get((w_id, pt), False) for pt in poi_type_keys)
            hit_node = ward_hospital_hit.get(w_id)
            h_path = ward_paths.get((w_id, "hospital"), [])
            if hit_node is not None:
                er_id, er_name = hosp_lookup.get(hit_node, (None, None))
                if use_crowding:
                    er_eta = round(sum(real_t_cache.get(ei, base_eff[ei]) for ei in h_path), 2)
                else:
                    er_eta = round(sum(base_eff[ei] for ei in h_path), 2)
            else:
                er_id, er_name, er_eta = None, None, None
            ward_results.append(
                {
                    "ward_id": w_id,
                    "ward_name": w["ward_name"],
                    "reachable": w_reach,
                    "isolate_reason": "none" if w_reach else isolate_reasons.get(w_id, "physical_cut"),
                    "best_er_id": er_id,
                    "best_er_name": er_name,
                    "er_eta_min": er_eta,
                }
            )

    if store_flow_cache and not restored_repair_idxs and not is_warm:
        cache_key = FlowCache.make_key(
            city_id=ctx.city_id,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_crowding=use_crowding,
            use_caution=use_caution,
            fault_version=fault_version,
            step_schedule=step_schedule,
            quorum_threshold=quorum_threshold,
            msa_iters=iters,
        )
        GLOBAL_FLOW_CACHE.put(cache_key, flows)

    corridor_loads: dict[int, float] = {}
    if include_diagnostics:
        for ei in active_flow_edges:
            r = flows[ei] * inv_cap[ei]
            ci = corridor_idx[ei]
            prev = corridor_loads.get(ci, 0.0)
            if r > prev:
                corridor_loads[ci] = r

    return {
        "essential_access_pct": round(100.0 * full_access / n_wards, 1),
        "hospital_access_pct": round(100.0 * type_access_counts.get("hospital", 0) / n_wards, 1),
        "school_access_pct": round(100.0 * type_access_counts.get("school", 0) / n_wards, 1),
        "market_access_pct": round(100.0 * type_access_counts.get("market", 0) / n_wards, 1),
        "full_access_wards": full_access,
        "isolated_wards": isolated,
        "reachable_pairs": f"{reached_pairs}/{total_pairs}",
        "avg_reachable_min": round(reach_tw / max(reach_dem, 1e-6), 2),
        "effective_travel_min": round(eff_tw / max(total_dem, 1e-6), 2),
        "avg_er_reachable_min": round(er_tw / max(er_reach_dem, 1e-6), 2),
        "effective_er_min": round(er_eff_w / max(er_total_dem, 1e-6), 2),
        "safe_lit_share_pct": round(100.0 * lit_tw / max(reach_tw, 1e-6), 1),
        "step_free_share_pct": round(100.0 * step_dem / max(reach_dem, 1e-6), 1),
        "max_edge_load_ratio": round(max_ratio, 2),
        "overloaded_edges_count": overloaded_edges,
        "relative_gap": relative_gap,
        "step_schedule": step_schedule,
        "batch_weights": batch_weights,
        "msa_iters_used": iters,
        "dynamic_gate_status": gate_status,
        "flows": flows,
        "active_mask": active,
        "base_eff": base_eff,
        "alpha_eff": alpha_eff,
        "w_base": w_base,
        "inv_cap": inv_cap,
        "ward_results": ward_results,
        "ward_paths": ward_paths,
        "active_corridor_idxs": active_corridor_idxs,
        "corridor_loads": corridor_loads,
    }


# ---------------------------------------------------------------------------
# Stage 4: Static Pre-Screen Pruning & Top-3 Repair ROI
# ---------------------------------------------------------------------------
def rank_repair_roi(
    ctx: CityContext,
    base_res: dict[str, Any],
    *,
    mode: str = "combined",
    gtfs_mode: str = "full_gtfs",
    severity_pct: float = 44.8,
    use_crowding: bool = True,
    use_caution: bool = True,
    quorum_blocked_idxs: frozenset[int] | set[int] = frozenset(),
    quorum_caution_idxs: frozenset[int] | set[int] = frozenset(),
    gate_overridden: bool = False,
    disconnected_penalty_min: float = DISCONNECTED_PENALTY_MIN,
    step_schedule: Literal["classic", "mswa"] = "classic",
    full_roi: bool = False,
    fault_version: int = 0,
    quorum_threshold: int = DEFAULT_QUORUM_THRESHOLD,
    base_active_state: tuple[Any, ...] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, str]], dict[str, Any]]:
    """
    Prune ineligible/zero-gain repair candidates and score shortlist for Top-3 ROI.

    Small graphs (E < LARGE_GRAPH_EDGE_THRESHOLD) evaluate cold 4-iter MSA.
    Large graphs (E >= LARGE_GRAPH_EDGE_THRESHOLD) cap shortlist at MAX_LIVE_ROI_SHORTLIST
    and warm-start LIVE_DELTA_MSA_ITERS=2 from baseline equilibrium flows (unless full_roi=True).
    """
    csr = ctx.csr
    num_nodes = csr.num_nodes
    num_edges = csr.num_edges
    is_large = num_edges >= LARGE_GRAPH_EDGE_THRESHOLD
    norm_mode = normalize_policy_mode(mode)
    norm_gtfs = normalize_gtfs_mode(gtfs_mode)
    lock_step_free = norm_mode in ("step_free", "combined")
    penalize_dark = norm_mode in ("safe_lit", "combined")

    gate_status = effective_dynamic_gate_status(
        severity_pct=severity_pct,
        gate_overridden=gate_overridden,
        quorum_blocked_idxs=quorum_blocked_idxs,
        quorum_caution_idxs=quorum_caution_idxs,
        dynamic_gate_corridor_idxs=_ctx_dynamic_gate_corridors(ctx),
    )
    gate_blocked = gate_status == "EDGE_BLOCK"
    gate_caution = gate_status == "CAUTION"
    sev_tier = severity_pct_to_tier(severity_pct)
    sev_pct_eps = float(severity_pct) + SEVERITY_EPS

    rep_edges = _ctx_repair_edges(ctx)
    repairs_by_idx = ctx.repairs_by_idx
    step_free_flags = csr.step_free_flags
    corridor_idx = csr.corridor_idx
    dyn_gate_mask = csr.dynamic_gate_mask
    disruption_tiers = csr.disruption_tiers
    cut_thresholds = csr.cut_threshold_pct
    feed_group = csr.feed_group
    base_times = csr.base_times
    static_cautions = csr.static_cautions
    lit_flags = csr.lit_flags
    targets = csr.targets
    edge_u_idx = ctx.edge_u_idx

    pruned: list[dict[str, str]] = []
    eligible: list[int] = []

    for r_idx in range(1, len(repairs_by_idx)):
        r_meta = repairs_by_idx[r_idx]
        if r_meta is None:
            continue
        es = rep_edges.get(r_idx, [])
        if not es:
            pruned.append(
                {
                    "repair_id": r_meta["repair_id"],
                    "display_name": r_meta["display_name"],
                    "reason": "not_disrupted",
                }
            )
            continue

        is_disrupted = False
        for ei in es:
            if (quorum_blocked_idxs and corridor_idx[ei] in quorum_blocked_idxs) or (
                dyn_gate_mask[ei] and gate_blocked
            ):
                is_disrupted = True
                break
            ct = disruption_tiers[ei]
            if ct > 0 and (cut_thresholds[ei] <= sev_pct_eps or ct <= sev_tier):
                is_disrupted = True
                break
        if not is_disrupted:
            pruned.append(
                {
                    "repair_id": r_meta["repair_id"],
                    "display_name": r_meta["display_name"],
                    "reason": "not_disrupted",
                }
            )
            continue

        if lock_step_free and all(step_free_flags[ei] == 0 for ei in es):
            pruned.append(
                {
                    "repair_id": r_meta["repair_id"],
                    "display_name": r_meta["display_name"],
                    "reason": "non_step_free",
                }
            )
            continue

        eligible.append(r_idx)

    total_disrupted_candidates = len(eligible) + sum(1 for p in pruned if p["reason"] == "non_step_free")
    if not eligible:
        return [], pruned, {
            "total_disrupted_candidates": total_disrupted_candidates,
            "shortlist_evaluated_with_msa": 0,
            "roi_msa_iters_used": 0,
            "pruning_method": "static_reachability_prescreen_then_delta_msa",
        }

    # Exact zero-loss static prescreen: full Reverse-POI dists once per POI type (no early exit)
    # so reduced-cost check base_dist[v] + w_e <= base_dist[u] + 1e-12 is exact across all nodes.
    poi_items, _ = _poi_types_and_sets(ctx)
    wards = ctx.wards
    ward_centroid_set = ctx.ward_centroid_set
    disc_pen = float(disconnected_penalty_min)
    inf = math.inf
    only_road = norm_gtfs == "road_only"
    skip_feed = 2 if norm_gtfs == "full_gtfs" else (1 if norm_gtfs == "osm_bus_fallback" else -1)
    has_q_caution = bool(quorum_caution_idxs)
    caution_mult = CAUTION_SPEED_MULTIPLIER
    dark_mult = DARK_PENALTY_TIME_MULT

    if base_active_state is not None and len(base_active_state) >= 8 and base_active_state[0]:
        b_rev_offsets, b_rev_u, b_rev_e, b_base_eff, _, b_w_base, _, b_active = base_active_state[:8]
    elif (
        base_res
        and base_res.get("active_mask") is not None
        and base_res.get("base_eff") is not None
        and base_res.get("w_base") is not None
        and len(base_res["active_mask"]) == num_edges
    ):
        b_active = base_res["active_mask"]
        b_base_eff = base_res["base_eff"]
        b_w_base = base_res["w_base"]
        b_rev_offsets, b_rev_u, b_rev_e = _build_reverse_from_active(
            num_nodes, csr.rev_offsets, csr.rev_sources, csr.rev_to_fwd_edge, b_active
        )
    else:
        (
            b_rev_offsets,
            b_rev_u,
            b_rev_e,
            b_base_eff,
            _,
            b_w_base,
            _,
            b_active,
            _,
        ) = _prepare_active_reverse_csr(
            ctx,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_caution=use_caution,
            quorum_blocked_idxs=quorum_blocked_idxs,
            quorum_caution_idxs=quorum_caution_idxs,
            gate_overridden=gate_overridden,
            gate_status_override=gate_status,
        )

    base_dists: dict[str, list[float]] = {}
    base_poi_stats: dict[str, list[tuple[bool, float]]] = {}
    total_dem = 0.0
    base_eff_tw = 0.0
    poi_type_keys = [pt for pt, _ in poi_items]
    num_poi_types = len(poi_items)
    n_wards = max(len(wards), 1)
    base_ward_reach_cnt = [0] * len(wards)

    for p_type, t_set in poi_items:
        trip_share = TRIP_SHARES.get(p_type, 0.30)
        b_dist, b_next = _reverse_multisource_poi(
            num_nodes, b_rev_offsets, b_rev_u, b_rev_e, b_w_base, t_set, None
        )
        base_dists[p_type] = b_dist
        stats: list[tuple[bool, float]] = []
        for wi, w in enumerate(wards):
            full_od = w["peak_demand"] * trip_share
            total_dem += full_od
            c_idx = w["centroid_idx"]
            if b_dist[c_idx] == inf:
                stats.append((False, disc_pen))
                base_eff_tw += full_od * disc_pen
            elif c_idx in t_set:
                stats.append((True, 0.0))
                base_ward_reach_cnt[wi] += 1
            else:
                path = trace_ward_path(c_idx, t_set, b_next, targets, max_steps=num_nodes)
                if path:
                    t_real = sum(b_base_eff[ei] for ei in path)
                    stats.append((True, t_real))
                    base_ward_reach_cnt[wi] += 1
                    base_eff_tw += full_od * t_real
                else:
                    stats.append((False, disc_pen))
                    base_eff_tw += full_od * disc_pen
        base_poi_stats[p_type] = stats

    base_full_access = sum(1 for c in base_ward_reach_cnt if c == num_poi_types)
    base_fast_access = round(100.0 * base_full_access / n_wards, 1)
    base_fast_eff = round(base_eff_tw / max(total_dem, 1e-6), 2)

    static_survivors: list[tuple[float, float, str, int]] = []
    for r_idx in eligible:
        r_meta = repairs_by_idx[r_idx]
        if r_meta is None:
            raise RuntimeError(f"Missing repair metadata for eligible repair_idx={r_idx}")
        cand_edge_info: list[tuple[int, int, float]] = []
        for ei in rep_edges[r_idx]:
            if b_active[ei]:
                continue
            fg = feed_group[ei]
            if only_road:
                if fg != 0:
                    continue
            elif fg == skip_feed:
                continue
            if lock_step_free and not step_free_flags[ei]:
                continue
            bt = base_times[ei]
            c_idx = corridor_idx[ei]
            dg = dyn_gate_mask[ei]
            if use_caution:
                if (has_q_caution and c_idx in quorum_caution_idxs) or (dg and gate_caution):
                    be = bt * caution_mult
                elif not dg:
                    cau = static_cautions[ei]
                    be = bt * caution_mult if (cau > 0 and sev_tier >= cau) else bt
                else:
                    be = bt
            else:
                be = bt
            w_e = be + (dark_mult * bt if (penalize_dark and not lit_flags[ei]) else 0.0)
            cand_edge_info.append((edge_u_idx[ei], targets[ei], w_e))

        improvable_types: list[tuple[str, frozenset[int]]] = []
        if cand_edge_info:
            for p_type, t_set in poi_items:
                b_dist = base_dists[p_type]
                can_improve = False
                for u, v, w_e in cand_edge_info:
                    dv = b_dist[v]
                    if dv < inf and dv + w_e <= b_dist[u] + 1e-12:
                        can_improve = True
                        break
                if can_improve:
                    improvable_types.append((p_type, t_set))

        if not improvable_types:
            pruned.append(
                {
                    "repair_id": r_meta["repair_id"],
                    "display_name": r_meta["display_name"],
                    "reason": "zero_static_gain",
                }
            )
            continue

        (
            r_rev_offsets,
            r_rev_u,
            r_rev_e,
            r_base_eff,
            _,
            r_w_base,
            _,
            _,
            _,
        ) = _prepare_active_reverse_csr(
            ctx,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_caution=use_caution,
            quorum_blocked_idxs=quorum_blocked_idxs,
            quorum_caution_idxs=quorum_caution_idxs,
            gate_overridden=gate_overridden,
            restored_repair_idxs=frozenset((r_idx,)),
            gate_status_override=gate_status,
        )
        imp_map = dict(improvable_types)
        cand_reach_cnt = [0] * len(wards)
        cand_eff_tw = 0.0
        for p_type in poi_type_keys:
            trip_share = TRIP_SHARES.get(p_type, 0.30)
            if p_type in imp_map:
                t_set = imp_map[p_type]
                c_dist, c_next = _reverse_multisource_poi(
                    num_nodes, r_rev_offsets, r_rev_u, r_rev_e, r_w_base, t_set, ward_centroid_set
                )
                for wi, w in enumerate(wards):
                    full_od = w["peak_demand"] * trip_share
                    c_idx = w["centroid_idx"]
                    if c_dist[c_idx] == inf:
                        cand_eff_tw += full_od * disc_pen
                    elif c_idx in t_set:
                        cand_reach_cnt[wi] += 1
                    else:
                        path = trace_ward_path(c_idx, t_set, c_next, targets, max_steps=num_nodes)
                        if path:
                            cand_reach_cnt[wi] += 1
                            cand_eff_tw += full_od * sum(r_base_eff[ei] for ei in path)
                        else:
                            cand_eff_tw += full_od * disc_pen
            else:
                stats = base_poi_stats[p_type]
                for wi, w in enumerate(wards):
                    reached, t_val = stats[wi]
                    if reached:
                        cand_reach_cnt[wi] += 1
                    cand_eff_tw += (w["peak_demand"] * trip_share) * t_val

        cand_full_access = sum(1 for c in cand_reach_cnt if c == num_poi_types)
        cand_access = round(100.0 * cand_full_access / n_wards, 1)
        cand_eff = round(cand_eff_tw / max(total_dem, 1e-6), 2)
        d_acc = round(cand_access - base_fast_access, 1)
        t_sav = round(base_fast_eff - cand_eff, 2)
        if d_acc <= 0.0 and t_sav < 0.05:
            pruned.append(
                {
                    "repair_id": r_meta["repair_id"],
                    "display_name": r_meta["display_name"],
                    "reason": "zero_static_gain",
                }
            )
        else:
            static_survivors.append((d_acc, t_sav, r_meta["repair_id"], r_idx))

    static_survivors.sort(key=lambda x: (-x[0], -x[1], x[2]))
    if is_large and not full_roi and len(static_survivors) > MAX_LIVE_ROI_SHORTLIST:
        for _, _, _, r_idx in static_survivors[MAX_LIVE_ROI_SHORTLIST:]:
            r_meta = repairs_by_idx[r_idx]
            if r_meta is None:
                raise RuntimeError(f"Missing repair metadata for pruned repair_idx={r_idx}")
            pruned.append(
                {
                    "repair_id": r_meta["repair_id"],
                    "display_name": r_meta["display_name"],
                    "reason": "capped_low_relief",
                }
            )
        shortlist = [item[3] for item in static_survivors[:MAX_LIVE_ROI_SHORTLIST]]
    else:
        shortlist = [item[3] for item in static_survivors]

    use_warm_delta = bool(use_crowding and is_large and not full_roi)
    roi_iters = (LIVE_DELTA_MSA_ITERS if use_warm_delta else DEFAULT_MSA_ITERS) if use_crowding else 1
    warm_flows: Sequence[float] | array | None = None
    if use_warm_delta:
        base_msa_iters = max(1, int(base_res.get("msa_iters_used", DEFAULT_MSA_ITERS)))
        cache_key = FlowCache.make_key(
            city_id=ctx.city_id,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_crowding=use_crowding,
            use_caution=use_caution,
            fault_version=fault_version,
            step_schedule=step_schedule,
            quorum_threshold=quorum_threshold,
            msa_iters=base_msa_iters,
        )
        warm_flows = GLOBAL_FLOW_CACHE.get(cache_key)
        if warm_flows is None:
            warm_flows = base_res.get("flows")

    scored: list[tuple[float, float, str, dict[str, Any]]] = []
    for r_idx in shortlist:
        r_meta = repairs_by_idx[r_idx]
        if r_meta is None:
            raise RuntimeError(f"Missing repair metadata for shortlisted repair_idx={r_idx}")
        r_res = evaluate_city_msa(
            ctx,
            mode=norm_mode,
            gtfs_mode=norm_gtfs,
            severity_pct=severity_pct,
            use_crowding=use_crowding,
            use_caution=use_caution,
            quorum_blocked_idxs=quorum_blocked_idxs,
            quorum_caution_idxs=quorum_caution_idxs,
            gate_overridden=gate_overridden,
            restored_repair_idxs=frozenset((r_idx,)),
            msa_iters=roi_iters,
            disconnected_penalty_min=disconnected_penalty_min,
            step_schedule=step_schedule,
            warm_start_flows=warm_flows,
            fault_version=fault_version,
            quorum_threshold=quorum_threshold,
            include_diagnostics=False,
            store_flow_cache=False,
            gate_status_override=gate_status,
        )
        d_acc = round(r_res["essential_access_pct"] - base_res["essential_access_pct"], 1)
        t_sav = round(base_res["effective_travel_min"] - r_res["effective_travel_min"], 2)
        if d_acc > 0.0 or t_sav >= 0.05:
            scored.append((d_acc, t_sav, r_meta["repair_id"], {
                "repair_id": r_meta["repair_id"],
                "display_name": r_meta["display_name"],
                "primary_corridor": r_meta["primary_corridor"],
                "est_cost_tier": r_meta["est_cost_tier"],
                "post_access_pct": r_res["essential_access_pct"],
                "delta_access_pp": d_acc,
                "delta_isolated_wards": base_res["isolated_wards"] - r_res["isolated_wards"],
                "delta_effective_time_min": t_sav,
                "post_er_min": r_res["effective_er_min"],
            }))

    scored.sort(key=lambda x: (-x[0], -x[1], x[2]))
    top3: list[dict[str, Any]] = []
    for rank, (_, _, _, item) in enumerate(scored[:3], start=1):
        entry = dict(item)
        entry["rank"] = rank
        top3.append(entry)

    return top3, pruned, {
        "total_disrupted_candidates": total_disrupted_candidates,
        "shortlist_evaluated_with_msa": len(shortlist),
        "roi_msa_iters_used": roi_iters,
        "pruning_method": "static_reachability_prescreen_then_delta_msa",
    }


# ---------------------------------------------------------------------------
# Telemetry: Process RSS & Deterministic 50k-Edge CSR Benchmark
# ---------------------------------------------------------------------------
def measure_process_rss_mb() -> tuple[float, str]:
    """Measure current process RSS (WorkingSetSize on Windows, getrusage on POSIX, tracemalloc fallback)."""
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
        except Exception as exc:
            logger.debug("POSIX RSS measurement unavailable, falling back to tracemalloc: %s", exc)

    if not tracemalloc.is_tracing():
        tracemalloc.start()
    cur, _ = tracemalloc.get_traced_memory()
    return round(cur / (1024.0 * 1024.0), 2), "tracemalloc_current"


def benchmark_50k_csr_ms(num_nodes: int = 12500, out_degree: int = 4, trials: int = 20) -> dict[str, Any]:
    """
    Deterministic 50,000-edge weighted CSR single-OD Dijkstra benchmark in pure Python stdlib
    with split-invariant darkness penalty (DARK_PENALTY_TIME_MULT = 4.0) and BPR flow/capacity.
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
            edge_active_arr[idx] = 0 if ((u * 13 + j) % 10 == 0 and j > 0) else 1
            edge_lit_arr[idx] = 0 if (u + j) % 5 == 0 else 1
            edge_step_free_arr[idx] = 0 if ((u * 3 + j) % 8 == 0 and j > 0) else 1
            edge_is_road_arr[idx] = 0 if (u + j) % 4 == 0 else 1
            edge_caution_arr[idx] = CAUTION_SPEED_MULTIPLIER if (u + j) % 19 == 0 else 1.0

    inf = math.inf
    heappush = heapq.heappush
    heappop = heapq.heappop
    dark_mult = DARK_PENALTY_TIME_MULT
    road_alpha = ROAD_BPR_ALPHA
    transit_alpha = TRANSIT_BPR_ALPHA

    times_ms: list[float] = []
    reached = 0
    for t in range(-2, trials):
        src = (abs(t) * 521) % num_nodes
        dst = (src + num_nodes // 2) % num_nodes
        dist = [inf] * num_nodes
        dist[src] = 0.0
        pq: list[tuple[float, int]] = [(0.0, src)]
        t0 = time.perf_counter()
        while pq:
            d, u = heappop(pq)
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
                ratio = min(flows[idx] / capacities[idx], MAX_BPR_RATIO)
                alpha = road_alpha if edge_is_road_arr[idx] else transit_alpha
                bt = base_times[idx]
                w = bt * edge_caution_arr[idx] * (1.0 + alpha * ratio * ratio)
                if not edge_lit_arr[idx]:
                    w += dark_mult * bt
                nd = d + w
                v = targets[idx]
                if nd < dist[v]:
                    dist[v] = nd
                    heappush(pq, (nd, v))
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
        "in_loop_checks": ["edge_active", "step_free", "lit_penalty_split_invariant", "BPR_flow_cap", "caution_mult"],
        "mean_od_ms": round(sum(times_ms) / len(times_ms), 2),
        "p95_od_ms": round(times_ms[max(0, int(0.95 * len(times_ms)) - 1)], 2),
        "max_od_ms": round(times_ms[-1], 2),
        "process_rss_mb": rss_mb,
        "rss_method": rss_method,
    }
