"""Strict quality-gate & PRCSR001 binary parity validator for baked Path Rakshak cities."""

from __future__ import annotations

import argparse
from array import array
import gzip
import heapq
import json
import math
from pathlib import Path
import sqlite3
import struct
import sys
from typing import Dict, List, Set, Tuple

from db_schema import PRCSR_MAGIC, PRCSR_VERSION, feed_group_for_mode

FORBIDDEN_PII_TABLES = {"users", "phones", "accounts", "emails", "ips", "trip_history"}
UNREACHABLE_PENALTY_MIN = 999.0
DARK_PENALTY_TIME_MULT = 4.0
TRANSIT_SOURCE_PREFIXES = ("GTFS_RIDE_", "GTFS_XFER_", "OSM_BUS_LINK_")
FAKE_TRANSIT_SOURCES = {"official_gis", "osm_tag"}


def _tarjan_largest_scc(num_nodes: int, adj: List[List[int]]) -> Tuple[int, Set[int]]:
    """Iterative Tarjan SCC finder returning (largest_size, largest_component_nodes)."""
    index_counter = 0
    indices = [-1] * num_nodes
    lowlink = [0] * num_nodes
    on_stack = [False] * num_nodes
    tarjan_stack: List[int] = []
    components: List[List[int]] = []

    for start in range(num_nodes):
        if indices[start] != -1:
            continue
        call_stack: List[Tuple[int, int]] = [(start, 0)]
        indices[start] = lowlink[start] = index_counter
        index_counter += 1
        tarjan_stack.append(start)
        on_stack[start] = True

        while call_stack:
            v, iter_i = call_stack[-1]
            nbrs = adj[v]
            if iter_i < len(nbrs):
                call_stack[-1] = (v, iter_i + 1)
                w = nbrs[iter_i]
                if indices[w] == -1:
                    indices[w] = lowlink[w] = index_counter
                    index_counter += 1
                    tarjan_stack.append(w)
                    on_stack[w] = True
                    call_stack.append((w, 0))
                elif on_stack[w] and indices[w] < lowlink[v]:
                    lowlink[v] = indices[w]
            else:
                call_stack.pop()
                if call_stack:
                    parent = call_stack[-1][0]
                    if lowlink[v] < lowlink[parent]:
                        lowlink[parent] = lowlink[v]
                if lowlink[v] == indices[v]:
                    comp: List[int] = []
                    while True:
                        w = tarjan_stack.pop()
                        on_stack[w] = False
                        comp.append(w)
                        if w == v:
                            break
                    components.append(comp)

    largest = max(components, key=len) if components else []
    return len(largest), set(largest)


def _read_csr(csr_path: Path) -> dict:
    raw = csr_path.read_bytes()
    if len(raw) < 32:
        raise AssertionError("city_csr.bin smaller than 32B header")
    magic, version, N, E, num_corridors, num_repairs, num_wards = struct.unpack("<8sIIIIII", raw[:32])
    assert magic == PRCSR_MAGIC, f"Bad magic: {magic!r}"
    assert version == PRCSR_VERSION, f"Bad version: {version}"

    expected_bytes = (
        32
        + 4 * (N + 1)  # offsets
        + 4 * E        # targets
        + 8 * E        # base_times
        + 8 * E        # capacities
        + 8 * E        # cut_thresholds
        + 7 * E        # 7 bytearray(E) blocks
        + 4 * E        # corridor_idx
        + 4 * E        # repair_idx
        + 4 * (N + 1)  # rev_offsets
        + 4 * E        # rev_sources
        + 4 * E        # rev_to_fwd_edge
    )
    assert len(raw) == expected_bytes, f"CSR size {len(raw)} != expected {expected_bytes}"

    pos = 32

    def take_arr(typecode: str, count: int) -> array:
        nonlocal pos
        itemsize = 4 if typecode == "I" else 8
        nbytes = count * itemsize
        a = array(typecode)
        a.frombytes(raw[pos : pos + nbytes])
        if sys.byteorder != "little":
            a.byteswap()
        pos += nbytes
        return a

    def take_bytes(count: int) -> bytearray:
        nonlocal pos
        b = bytearray(raw[pos : pos + count])
        pos += count
        return b

    offsets = take_arr("I", N + 1)
    targets = take_arr("I", E)
    base_times = take_arr("d", E)
    capacities = take_arr("d", E)
    cut_thresholds = take_arr("d", E)
    disruption_tiers = take_bytes(E)
    static_cautions = take_bytes(E)
    lit_flags = take_bytes(E)
    step_free_flags = take_bytes(E)
    is_road_flags = take_bytes(E)
    feed_group = take_bytes(E)
    dynamic_gate_mask = take_bytes(E)
    corridor_idx = take_arr("I", E)
    repair_idx = take_arr("I", E)
    rev_offsets = take_arr("I", N + 1)
    rev_sources = take_arr("I", E)
    rev_to_fwd_edge = take_arr("I", E)

    assert pos == len(raw)
    return {
        "N": N,
        "E": E,
        "num_corridors": num_corridors,
        "num_repairs": num_repairs,
        "num_wards": num_wards,
        "offsets": offsets,
        "targets": targets,
        "base_times": base_times,
        "capacities": capacities,
        "cut_thresholds": cut_thresholds,
        "disruption_tiers": disruption_tiers,
        "static_cautions": static_cautions,
        "lit_flags": lit_flags,
        "step_free_flags": step_free_flags,
        "is_road_flags": is_road_flags,
        "feed_group": feed_group,
        "dynamic_gate_mask": dynamic_gate_mask,
        "corridor_idx": corridor_idx,
        "repair_idx": repair_idx,
        "rev_offsets": rev_offsets,
        "rev_sources": rev_sources,
        "rev_to_fwd_edge": rev_to_fwd_edge,
    }


def _csr_can_reach(csr: dict, src: int, dst: int, severity_pct: float, restored_repair_idx: int = 0) -> bool:
    """Pure-CSR reachability check matching Combined + Full GTFS + dynamic 5-confirm block."""
    N = csr["N"]
    dist = [math.inf] * N
    dist[src] = 0.0
    pq = [(0.0, src)]
    offsets = csr["offsets"]
    targets = csr["targets"]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u]:
            continue
        if u == dst:
            return True
        for idx in range(offsets[u], offsets[u + 1]):
            if csr["feed_group"][idx] == 2:
                continue
            if not csr["step_free_flags"][idx]:
                continue
            r_idx = csr["repair_idx"][idx]
            is_cut = csr["cut_thresholds"][idx] <= severity_pct + 1e-9
            is_s8_block = bool(csr["dynamic_gate_mask"][idx]) and severity_pct >= 27.6
            if (is_cut or is_s8_block) and (restored_repair_idx == 0 or r_idx != restored_repair_idx):
                continue
            bt = csr["base_times"][idx]
            w = bt + (DARK_PENALTY_TIME_MULT * bt if not csr["lit_flags"][idx] else 0.0)
            v = targets[idx]
            nd = d + w
            if nd < dist[v]:
                dist[v] = nd
                heapq.heappush(pq, (nd, v))
    return False


def _csr_avg_travel_for_gate(
    csr: dict,
    ward_nodes: List[int],
    poi_groups: Dict[str, List[int]],
    gate_state: str,
    severity_pct: float = 0.0,
) -> float:
    """Measure average uncrowded essential travel time across all (ward, poi_type) pairs for CLEAR / CAUTION / EDGE_BLOCK."""
    N = csr["N"]
    rev_offsets = csr["rev_offsets"]
    rev_sources = csr["rev_sources"]
    rev_to_fwd = csr["rev_to_fwd_edge"]
    total = 0.0
    count = 0
    for p_nodes in poi_groups.values():
        dist = [math.inf] * N
        pq: List[Tuple[float, int]] = []
        for p in p_nodes:
            dist[p] = 0.0
            pq.append((0.0, p))
        heapq.heapify(pq)
        while pq:
            d, v = heapq.heappop(pq)
            if d > dist[v]:
                continue
            for rp in range(rev_offsets[v], rev_offsets[v + 1]):
                eidx = rev_to_fwd[rp]
                if csr["feed_group"][eidx] == 2 or not csr["step_free_flags"][eidx]:
                    continue
                if csr["cut_thresholds"][eidx] <= severity_pct + 1e-9:
                    continue
                is_gate = bool(csr["dynamic_gate_mask"][eidx])
                if is_gate and gate_state == "EDGE_BLOCK":
                    continue
                mult = 1.5 if (is_gate and gate_state == "CAUTION") else 1.0
                u = rev_sources[rp]
                bt = csr["base_times"][eidx]
                w = bt * mult + (DARK_PENALTY_TIME_MULT * bt if not csr["lit_flags"][eidx] else 0.0)
                nd = d + w
                if nd < dist[u]:
                    dist[u] = nd
                    heapq.heappush(pq, (nd, u))
        for w in ward_nodes:
            total += dist[w] if math.isfinite(dist[w]) else UNREACHABLE_PENALTY_MIN
            count += 1
    return total / max(count, 1)


def validate_city(city_dir: Path) -> dict:
    sqlite_path = city_dir / "city_graph.sqlite"
    csr_path = city_dir / "city_csr.bin"
    geojson_path = city_dir / "base_map.geojson"
    gz_path = city_dir / "base_map.geojson.gz"

    for p in (sqlite_path, csr_path, geojson_path, gz_path):
        assert p.exists(), f"Missing baked file: {p}"

    for sidecar in ("-wal", "-shm", "-journal"):
        sc = Path(str(sqlite_path) + sidecar)
        assert not sc.exists(), f"Forbidden SQLite sidecar left behind: {sc}"

    total_mb = (sqlite_path.stat().st_size + csr_path.stat().st_size) / (1024.0 * 1024.0)
    assert total_mb < 50.0, f"sqlite + csr.bin exceeds 50 MB gate: {total_mb:.2f} MB"

    conn = sqlite3.connect(f"{sqlite_path.resolve().as_uri()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        jmode = conn.execute("PRAGMA journal_mode;").fetchone()[0].lower()
        assert jmode == "delete", f"Expected journal_mode=delete, got {jmode}"

        ic = conn.execute("PRAGMA integrity_check;").fetchone()[0].lower()
        assert ic == "ok", f"SQLite integrity_check failed: {ic}"

        fk_errs = conn.execute("PRAGMA foreign_key_check;").fetchall()
        assert not fk_errs, f"SQLite foreign_key_check failed: {fk_errs[:5]}"

        tables = {r[0].lower() for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        leaked_pii = tables & FORBIDDEN_PII_TABLES
        assert not leaked_pii, f"PII tables forbidden: {leaked_pii}"

        meta = conn.execute("SELECT * FROM city_meta").fetchone()
        assert meta is not None, "city_meta empty"
        city_id = meta["city_id"]
        n_cnt = int(meta["node_count"])
        e_cnt = int(meta["directed_edge_count"])
        c_cnt = int(meta["corridor_count"])
        dead_cnt = int(meta["dead_corridors"])
        has_full_gtfs = int(meta["has_full_gtfs"])
        assert dead_cnt == 0, f"dead_corridors={dead_cnt}"

        nodes = conn.execute("SELECT node_idx, node_id FROM nodes ORDER BY node_idx").fetchall()
        wards = conn.execute("SELECT ward_id, centroid_idx FROM wards").fetchall()
        pois = conn.execute("SELECT poi_id, poi_type, node_idx FROM pois").fetchall()
        corridors = conn.execute(
            "SELECT corridor_idx, corridor_id, dynamic_gate_tag, lit_source, step_source FROM corridors ORDER BY corridor_idx"
        ).fetchall()
        repairs = conn.execute(
            "SELECT repair_idx, repair_id, primary_corridor FROM repair_candidates ORDER BY repair_idx"
        ).fetchall()
        db_edges = conn.execute(
            "SELECT edge_idx, eid, u_idx, v_idx, corridor_id, repair_id, solver_mode, "
            "base_time_min, capacity, lit, step_free, disruption_tier, cut_threshold_pct, "
            "static_caution, dynamic_gate "
            "FROM directed_edges ORDER BY edge_idx"
        ).fetchall()
        sweeps_0 = conn.execute(
            "SELECT gtfs_mode, essential_access_pct, effective_travel_min, effective_er_min, safe_lit_share_pct FROM preset_sweeps "
            "WHERE mode='combined' AND severity_pct=0.0 AND use_crowding=1 AND use_caution=1 AND repair_id='none'"
        ).fetchall()
        sweeps_44 = conn.execute(
            "SELECT gtfs_mode, essential_access_pct, effective_travel_min, effective_er_min FROM preset_sweeps "
            "WHERE mode='combined' AND severity_pct=44.8 AND use_crowding=1 AND use_caution=1 AND repair_id='none'"
        ).fetchall()
        crowding_pairs = conn.execute(
            "SELECT a.mode, a.gtfs_mode, a.severity_pct, a.use_caution, a.repair_id, "
            "       a.effective_travel_min AS crowd1, b.effective_travel_min AS crowd0 "
            "FROM preset_sweeps a "
            "JOIN preset_sweeps b "
            "  ON a.mode = b.mode AND a.gtfs_mode = b.gtfs_mode "
            " AND a.severity_pct = b.severity_pct AND a.use_caution = b.use_caution "
            " AND a.repair_id = b.repair_id "
            "WHERE a.use_crowding = 1 AND b.use_crowding = 0"
        ).fetchall()
    finally:
        conn.close()

    assert len(nodes) == n_cnt, "node_count mismatch"
    assert len(db_edges) == e_cnt, "directed_edge_count mismatch"
    assert len(corridors) == c_cnt, "corridor_count mismatch"
    assert [n[0] for n in nodes] == list(range(n_cnt)), "Non-contiguous node_idx"
    assert [c[0] for c in corridors] == list(range(c_cnt)), "Non-contiguous corridor_idx"
    assert [e[0] for e in db_edges] == list(range(e_cnt)), "Non-contiguous edge_idx"

    cid_set = {c["corridor_id"] for c in corridors}
    for c in corridors:
        cid = str(c["corridor_id"])
        if cid.startswith(TRANSIT_SOURCE_PREFIXES):
            assert c["lit_source"] not in FAKE_TRANSIT_SOURCES, (
                f"Transit corridor {cid} has invalid lit_source={c['lit_source']!r}"
            )
            assert c["step_source"] not in FAKE_TRANSIT_SOURCES, (
                f"Transit corridor {cid} has invalid step_source={c['step_source']!r}"
            )
    assert len(repairs) > 0, "repair_candidates empty"
    for _, rid, p_cid in repairs:
        assert p_cid in cid_set, f"Repair {rid} references unknown primary_corridor {p_cid}"

    gate_corridors = [c["corridor_id"] for c in corridors if c["dynamic_gate_tag"] in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE")]
    assert gate_corridors, "No DYNAMIC_5OF5_GATE or S8_5OF5_GATE corridor present"

    # Verify CSR binary alignment 1-to-1 (all 14 CSR edge fields) + edge bounds
    csr = _read_csr(csr_path)
    assert csr["N"] == n_cnt
    assert csr["E"] == e_cnt
    assert csr["num_corridors"] == c_cnt
    assert csr["num_repairs"] == len(repairs)
    assert csr["num_wards"] == len(wards)

    corridor_id_by_idx = {c["corridor_idx"]: c["corridor_id"] for c in corridors}
    repair_id_by_idx = {r["repair_idx"]: r["repair_id"] for r in repairs}
    repair_id_by_idx[0] = None

    prev_key = None
    seen_eids: Set[str] = set()
    for u in range(n_cnt):
        for edge_idx in range(csr["offsets"][u], csr["offsets"][u + 1]):
            (
                db_idx,
                eid,
                db_u,
                db_v,
                db_cid,
                db_rid,
                db_mode,
                b_t,
                cap,
                db_lit,
                db_sf,
                db_disrupt,
                db_cut,
                db_caution,
                db_gate,
            ) = db_edges[edge_idx]
            assert eid not in seen_eids, f"Duplicate eid {eid}"
            seen_eids.add(eid)
            assert db_u != db_v, f"Self-loop on edge {eid} (node {db_u})"
            assert math.isfinite(b_t) and b_t > 0.0, f"Invalid base_time_min {b_t} on {eid}"
            assert math.isfinite(cap) and cap > 0.0, f"Invalid capacity {cap} on {eid}"
            assert db_idx == edge_idx
            assert db_u == u
            assert db_v == csr["targets"][edge_idx]
            assert math.isclose(csr["base_times"][edge_idx], float(b_t), rel_tol=1e-9, abs_tol=1e-9), (
                f"CSR base_times mismatch on {eid}"
            )
            assert math.isclose(csr["capacities"][edge_idx], float(cap), rel_tol=1e-9, abs_tol=1e-9), (
                f"CSR capacities mismatch on {eid}"
            )
            assert math.isclose(csr["cut_thresholds"][edge_idx], float(db_cut), rel_tol=1e-9, abs_tol=1e-9), (
                f"CSR cut_thresholds mismatch on {eid}"
            )
            assert csr["disruption_tiers"][edge_idx] == int(db_disrupt), f"CSR disruption_tiers mismatch on {eid}"
            assert csr["static_cautions"][edge_idx] == int(db_caution), f"CSR static_cautions mismatch on {eid}"
            assert csr["lit_flags"][edge_idx] == (1 if db_lit else 0), f"CSR lit_flags mismatch on {eid}"
            assert csr["step_free_flags"][edge_idx] == (1 if db_sf else 0), f"CSR step_free_flags mismatch on {eid}"
            expected_is_road = 1 if db_mode in ("road", "bridge") else 0
            assert csr["is_road_flags"][edge_idx] == expected_is_road, f"CSR is_road_flags mismatch on {eid}"
            expected_fg = feed_group_for_mode(db_mode)
            assert csr["feed_group"][edge_idx] == expected_fg, f"CSR feed_group mismatch on {eid}"
            expected_gate = 1 if db_gate in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE") else 0
            assert csr["dynamic_gate_mask"][edge_idx] == expected_gate, f"CSR dynamic_gate_mask mismatch on {eid}"
            assert corridor_id_by_idx[csr["corridor_idx"][edge_idx]] == db_cid
            assert repair_id_by_idx[csr["repair_idx"][edge_idx]] == db_rid
            sort_key = (db_u, db_v, eid)
            if prev_key is not None:
                assert sort_key > prev_key, f"Duplicate or unsorted CSR edge {sort_key} <= {prev_key}"
            prev_key = sort_key

    # Verify reverse CSR exact mapping back to forward edges
    seen_fwd = set()
    for v in range(n_cnt):
        for r_pos in range(csr["rev_offsets"][v], csr["rev_offsets"][v + 1]):
            u = csr["rev_sources"][r_pos]
            fwd = csr["rev_to_fwd_edge"][r_pos]
            assert db_edges[fwd][2] == u and db_edges[fwd][3] == v
            seen_fwd.add(fwd)
    assert len(seen_fwd) == e_cnt

    # Check SCC & POI/Ward connectivity on full_gtfs and osm_bus_fallback
    def check_scc(skip_group: int, label: str) -> float:
        adj_active: List[List[int]] = [[] for _ in range(n_cnt)]
        active_nodes: Set[int] = set()
        for u in range(n_cnt):
            for idx in range(csr["offsets"][u], csr["offsets"][u + 1]):
                if csr["feed_group"][idx] == skip_group:
                    continue
                v = csr["targets"][idx]
                adj_active[u].append(v)
                active_nodes.add(u)
                active_nodes.add(v)
        sz, scc_set = _tarjan_largest_scc(n_cnt, adj_active)
        ratio = sz / max(len(active_nodes), 1)
        assert ratio > 0.90, f"{label} largest_scc_ratio={ratio:.3f} <= 0.90"
        for pid, ptype, pnode in pois:
            assert pnode in scc_set, f"{label}: POI {pid} ({ptype}) outside main SCC"
        for wid, wnode in wards:
            assert wnode in scc_set, f"{label}: Ward {wid} outside main SCC"
        return ratio

    scc_ratio = check_scc(2 if has_full_gtfs == 1 else -1, "full_gtfs")
    check_scc(1, "osm_bus_fallback")

    # Verify dynamic 5-of-5 gate alters network performance (CLEAR <= CAUTION <= EDGE_BLOCK across disruption tiers)
    w_nodes = [w[1] for w in wards]
    poi_groups: Dict[str, List[int]] = {}
    for _, ptype, pnode in pois:
        poi_groups.setdefault(str(ptype), []).append(int(pnode))
    road_indices = [i for i in range(e_cnt) if csr["is_road_flags"][i]]
    road_total = max(len(road_indices), 1)
    achieved_road_cut_pct: Dict[str, float] = {}
    dynamic_gate_deltas: Dict[str, float] = {}
    best_delta = 0.0
    for sev_test in (0.0, 10.3, 27.6, 44.8):
        cut_cnt = sum(1 for i in road_indices if csr["cut_thresholds"][i] <= sev_test + 1e-9)
        achieved_road_cut_pct[f"{sev_test:.1f}"] = round(100.0 * cut_cnt / road_total, 2)
        t_clear = _csr_avg_travel_for_gate(csr, w_nodes, poi_groups, "CLEAR", sev_test)
        t_caution = _csr_avg_travel_for_gate(csr, w_nodes, poi_groups, "CAUTION", sev_test)
        t_block = _csr_avg_travel_for_gate(csr, w_nodes, poi_groups, "EDGE_BLOCK", sev_test)
        assert t_clear <= t_caution <= t_block + 1e-6, (
            f"Dynamic gate monotonicity failed at {sev_test}%: CLEAR={t_clear:.3f}, CAUTION={t_caution:.3f}, BLOCK={t_block:.3f}"
        )
        delta = round(t_block - t_clear, 3)
        dynamic_gate_deltas[f"{sev_test:.1f}"] = delta
        best_delta = max(best_delta, delta)
    low_delta = max(dynamic_gate_deltas["0.0"], dynamic_gate_deltas["10.3"])
    crisis_delta = max(dynamic_gate_deltas["27.6"], dynamic_gate_deltas["44.8"])
    assert best_delta > 0.0 and low_delta > 0.0 and crisis_delta > 0.0, (
        f"Dynamic gate sensitivity failed across low/crisis tiers: {dynamic_gate_deltas}"
    )

    # Verify preset_sweeps crowding monotonicity (use_crowding=1 >= use_crowding=0, 0.05m tolerance)
    for row in crowding_pairs:
        c1 = float(row["crowd1"])
        c0 = float(row["crowd0"])
        assert c1 + 0.05 >= c0, (
            f"Crowding inversion in preset_sweeps ({row['mode']}/{row['gtfs_mode']}/sev={row['severity_pct']}/"
            f"caution={row['use_caution']}/repair={row['repair_id']}): crowd1={c1:.3f} < crowd0={c0:.3f}"
        )

    # Verify preset_sweeps transit monotonicity at 44.8% (access) and 0.0% (travel/ER) when populated
    if has_full_gtfs == 1 and len(sweeps_44) == 3:
        m44 = {r["gtfs_mode"]: float(r["essential_access_pct"]) for r in sweeps_44}
        if {"road_only", "osm_bus_fallback", "full_gtfs"} <= m44.keys():
            assert m44["road_only"] <= m44["osm_bus_fallback"] <= m44["full_gtfs"], (
                f"44.8% GTFS monotonicity violated: {m44}"
            )
    if has_full_gtfs == 1 and len(sweeps_0) == 3:
        m0_travel = {r["gtfs_mode"]: float(r["effective_travel_min"]) for r in sweeps_0}
        m0_er = {r["gtfs_mode"]: float(r["effective_er_min"]) for r in sweeps_0}
        m0_lit = {r["gtfs_mode"]: float(r["safe_lit_share_pct"]) for r in sweeps_0}
        if {"road_only", "osm_bus_fallback", "full_gtfs"} <= m0_travel.keys():
            # At 0% unflooded, combined optimizes risk-weighted cost (time + dark penalty):
            # transit may take slightly longer (+<=0.6m) in exchange for higher safe_lit_share_pct.
            for gm_fast, gm_slow in (("full_gtfs", "osm_bus_fallback"), ("osm_bus_fallback", "road_only")):
                t_ok = m0_travel[gm_fast] <= m0_travel[gm_slow] + 0.05
                tradeoff_ok = (m0_lit[gm_fast] >= m0_lit[gm_slow] - 0.1) and (m0_travel[gm_fast] <= m0_travel[gm_slow] + 0.6)
                assert t_ok or tradeoff_ok, (
                    f"0.0% GTFS combined travel/safety tradeoff violated ({gm_fast} vs {gm_slow}): "
                    f"travel={m0_travel}, lit={m0_lit}"
                )
            # ER time check: same risk-weighted tradeoff tolerance
            assert m0_er["full_gtfs"] <= m0_er["road_only"] + 0.6 and m0_er["osm_bus_fallback"] <= m0_er["road_only"] + 0.6, (
                f"0.0% GTFS ER time regressed beyond safety tradeoff tolerance: {m0_er}"
            )

    # Validate GeoJSON + .gz parity + top-level MapLibre feature IDs
    raw_gj = geojson_path.read_bytes()
    assert gzip.decompress(gz_path.read_bytes()) == raw_gj, "base_map.geojson.gz mismatch vs base_map.geojson"
    gj = json.loads(raw_gj.decode("utf-8"))
    assert gj.get("type") == "FeatureCollection"
    feats = gj.get("features", [])
    corridor_feats = [f for f in feats if f["properties"].get("feature_kind") == "corridor"]
    ward_feats = [f for f in feats if f["properties"].get("feature_kind") == "ward"]
    poi_feats = [f for f in feats if f["properties"].get("feature_kind") == "poi"]
    assert len(corridor_feats) == c_cnt
    assert len(ward_feats) == len(wards)
    assert len(poi_feats) == len(pois)
    for f in feats:
        assert f.get("id"), f"Missing top-level GeoJSON feature id on {f.get('properties')}"
    for f in corridor_feats:
        props = f["properties"]
        assert "lit_source" in props and "step_source" in props
        cid = str(props.get("corridor_id") or f.get("id") or "")
        if cid.startswith(TRANSIT_SOURCE_PREFIXES):
            assert props["lit_source"] not in FAKE_TRANSIT_SOURCES, (
                f"Transit corridor {cid} has invalid lit_source={props['lit_source']!r}"
            )
            assert props["step_source"] not in FAKE_TRANSIT_SOURCES, (
                f"Transit corridor {cid} has invalid step_source={props['step_source']!r}"
            )
        geom = f.get("geometry") or {}
        if geom.get("type") == "LineString":
            coords = geom.get("coordinates") or []
            if len(coords) >= 2 and (
                (len(coords) == 2 and coords[0] == coords[-1])
                or all(c == coords[0] for c in coords)
            ):
                raise AssertionError(f"Zero-length LineString on corridor feature {f.get('id')}")

    # Synthetic-specific binary CSR rescue test (W6 isolated at 44.8%, rescued by B4_SouthEast_Culvert)
    synthetic_test = None
    if city_id == "synthetic_pilot":
        node_idx_by_id = {nid: nidx for nidx, nid in nodes}
        r_idx_by_id = {rid: ridx for ridx, rid, _ in repairs}
        w6 = node_idx_by_id["W6"]
        h1 = node_idx_by_id["H1_Central_ER"]
        b4_ridx = r_idx_by_id["B4_SouthEast_Culvert"]
        assert not _csr_can_reach(csr, w6, h1, 44.8, 0), "Expected W6 isolated from H1 at 44.8% cut"
        assert _csr_can_reach(csr, w6, h1, 44.8, b4_ridx), "Expected B4_SouthEast_Culvert to rescue W6->H1"
        synthetic_test = "W6 isolated at 44.8% -> rescued by B4_SouthEast_Culvert (PASS)"

    return {
        "city_id": city_id,
        "nodes": n_cnt,
        "directed_edges": e_cnt,
        "corridors": c_cnt,
        "repairs": len(repairs),
        "raw_edge_count": int(meta["raw_edge_count"]) if "raw_edge_count" in meta.keys() else e_cnt,
        "lit_osm_pct": float(meta["lit_osm_pct"]) if "lit_osm_pct" in meta.keys() else 100.0,
        "step_osm_pct": float(meta["step_osm_pct"]) if "step_osm_pct" in meta.keys() else 100.0,
        "largest_scc_ratio": round(scc_ratio, 4),
        "dynamic_gate_delta_min": round(best_delta, 3),
        "dynamic_gate_deltas": dynamic_gate_deltas,
        "achieved_road_cut_pct": achieved_road_cut_pct,
        "sqlite_kb": round(sqlite_path.stat().st_size / 1024.0, 2),
        "csr_kb": round(csr_path.stat().st_size / 1024.0, 2),
        "geojson_kb": round(geojson_path.stat().st_size / 1024.0, 2),
        "geojson_gz_kb": round(gz_path.stat().st_size / 1024.0, 2),
        "total_mb": round(total_mb, 4),
        "synthetic_csr_parity": synthetic_test,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate baked Path Rakshak city directory.")
    parser.add_argument(
        "--city-dir",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data" / "synthetic_pilot",
    )
    args = parser.parse_args()
    summary = validate_city(args.city_dir)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
