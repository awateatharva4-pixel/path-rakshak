"""Display-only offline transit geometry snapper for Bengaluru (PRCSR001 & parity safe).

Replaces straight 2-point chords on Bengaluru bus/metro corridors (and long >150 m
access/transfer connectors) with road-aligned polylines from:
  1. BMTC GTFS shapes.txt (`bmtc_bus.zip`) for GTFS_RIDE_* Bus Links
  2. Namma Metro GTFS shapes.txt (`namma_metro.zip`) for GTFS_RIDE_* Metro Links
  3. Dijkstra shortest path over existing road+bridge geometry_geojson as fallback
     (and for all OSM_BUS_L* corridors and >150 m access/transfer chords).

Strictly preserves:
  - `city_csr.bin` (PRCSR001) bytes & SHA-256 (opened read-only for assertion only)
  - All `directed_edges`, `nodes`, `wards`, `pois`, `repair_candidates`, `preset_sweeps`
  - Exact corridor endpoints (`coords[0]` at `start_node_idx`, `coords[-1]` at opposite node)
  - `base_map.geojson` feature ordering, IDs, and properties
  - `base_map.geojson.gz` compressed at `compresslevel=9, mtime=0`
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import heapq
import io
import json
import math
import shutil
import sqlite3
import tempfile
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
EXPECTED_BLR_CSR_SHA256 = "9f9cd4e45fbce38f2811108577062e5049b7c974c0934009f75045fcb89a6d3a"
COS_LAT = math.cos(math.radians(12.96))
M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = M_PER_DEG_LAT * COS_LAT

BUS_MAX_ENDPOINT_DIST_M = 500.0
METRO_MAX_ENDPOINT_DIST_M = 250.0
SHAPE_STUB_BRIDGE_MIN_M = 30.0
ACCESS_SNAP_MIN_LEN_M = 150.0
ACCESS_SNAP_MAX_EP_M = 120.0
ACCESS_SNAP_MAX_DETOUR = 3.0
RIDE_FALLBACK_MAX_EP_M = 120.0
RIDE_FALLBACK_MAX_DETOUR = 2.5
DETOUR_RATIO_MIN = 0.85
DETOUR_RATIO_MAX = 2.5
DP_EPS_DEG = 0.00012  # ~13 m tolerance on already-curved links without payload bloat
DP_EPS_FINE_DEG = 0.000072  # ~8 m tolerance for previously-2pt spans & >150 m OSM access chords

OSM_NON_WALK_HIGHWAYS = frozenset({"motorway", "motorway_link"})
OSM_NON_DRIVE_HIGHWAYS = frozenset({"footway", "steps", "path", "pedestrian"})


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fp:
        for chunk in iter(lambda: fp.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def dist_m(p1: tuple[float, float] | list[float], p2: tuple[float, float] | list[float]) -> float:
    return math.hypot((p2[0] - p1[0]) * M_PER_DEG_LON, (p2[1] - p1[1]) * M_PER_DEG_LAT)


def polyline_len_m(coords: list[tuple[float, float]]) -> float:
    total = 0.0
    for i in range(len(coords) - 1):
        total += dist_m(coords[i], coords[i + 1])
    return total


def _point_seg_dist(
    p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]
) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    if dx == 0.0 and dy == 0.0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    proj_x = a[0] + t * dx
    proj_y = a[1] + t * dy
    return math.hypot(p[0] - proj_x, p[1] - proj_y)


def simplify_dp(
    coords: list[tuple[float, float]], eps: float = DP_EPS_DEG
) -> list[tuple[float, float]]:
    """Iterative Douglas-Peucker simplification preserving exact start and end points."""
    if len(coords) <= 2:
        return coords
    keep = [False] * len(coords)
    keep[0] = True
    keep[-1] = True
    stack: list[tuple[int, int]] = [(0, len(coords) - 1)]
    while stack:
        lo, hi = stack.pop()
        if hi - lo <= 1:
            continue
        a, b = coords[lo], coords[hi]
        best_idx = -1
        best_d = -1.0
        for i in range(lo + 1, hi):
            d = _point_seg_dist(coords[i], a, b)
            if d > best_d:
                best_d = d
                best_idx = i
        if best_d > eps and best_idx != -1:
            keep[best_idx] = True
            stack.append((lo, best_idx))
            stack.append((best_idx, hi))
    return [pt for pt, k in zip(coords, keep, strict=True) if k]


def dedupe_and_round(coords: list[tuple[float, float]]) -> list[list[float]]:
    out: list[list[float]] = []
    for lon, lat in coords:
        pair = [round(float(lon), 5), round(float(lat), 5)]
        if not out or out[-1][0] != pair[0] or out[-1][1] != pair[1]:
            out.append(pair)
    return out


def _nearest_vertex(
    pts: list[tuple[float, float]], target: tuple[float, float]
) -> tuple[int, float]:
    best_i = 0
    best_d = math.inf
    for i, pt in enumerate(pts):
        d = dist_m(pt, target)
        if d < best_d:
            best_d = d
            best_i = i
    return best_i, best_d


def load_gtfs_shapes(
    zip_path: Path, needed_labels: set[str]
) -> tuple[dict[str, set[str]], dict[str, list[tuple[float, float]]]]:
    """Load only shapes linked to needed route_short_name labels."""
    label_to_shapes: dict[str, set[str]] = defaultdict(set)
    needed_sids: set[str] = set()
    with zipfile.ZipFile(zip_path) as zf:
        route_to_label: dict[str, str] = {}
        with zf.open("routes.txt") as fp:
            for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                lbl = (row.get("route_short_name") or "").strip()
                if lbl in needed_labels:
                    route_to_label[row["route_id"]] = lbl
        with zf.open("trips.txt") as fp:
            for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                rid = row.get("route_id", "")
                sid = (row.get("shape_id") or "").strip()
                if rid in route_to_label and sid:
                    lbl = route_to_label[rid]
                    label_to_shapes[lbl].add(sid)
                    needed_sids.add(sid)
        raw_shapes: dict[str, list[tuple[int, float, float]]] = defaultdict(list)
        if needed_sids and "shapes.txt" in zf.namelist():
            with zf.open("shapes.txt") as fp:
                for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                    sid = (row.get("shape_id") or "").strip()
                    if sid in needed_sids:
                        raw_shapes[sid].append(
                            (
                                int(row["shape_pt_sequence"]),
                                float(row["shape_pt_lon"]),
                                float(row["shape_pt_lat"]),
                            )
                        )
    shapes: dict[str, list[tuple[float, float]]] = {}
    for sid, items in raw_shapes.items():
        items.sort(key=lambda x: x[0])
        shapes[sid] = [(lon, lat) for _, lon, lat in items]
    return label_to_shapes, shapes


def build_road_graph(
    conn: sqlite3.Connection,
) -> tuple[
    dict[int, tuple[float, float]],
    set[int],
    dict[int, list[tuple[int, float, str, int]]],
    dict[str, tuple[int, list[tuple[float, float]]]],
]:
    nodes: dict[int, tuple[float, float]] = {}
    road_nodes: set[int] = set()
    for nidx, lon, lat in conn.execute("SELECT node_idx, lon, lat FROM nodes"):
        nodes[int(nidx)] = (float(lon), float(lat))

    cor_geom: dict[str, tuple[int, list[tuple[float, float]]]] = {}
    for cid, sn, gstr in conn.execute(
        "SELECT corridor_id, start_node_idx, geometry_geojson FROM corridors"
    ):
        pts = [(float(p[0]), float(p[1])) for p in json.loads(gstr)["coordinates"]]
        cor_geom[cid] = (int(sn), pts)

    road_adj: dict[int, list[tuple[int, float, str, int]]] = defaultdict(list)
    seen_undir: dict[tuple[int, int], float] = {}
    for u, v, cid, bt in conn.execute(
        "SELECT u_idx, v_idx, corridor_id, base_time_min FROM directed_edges "
        "WHERE solver_mode IN ('road', 'bridge')"
    ):
        u_i, v_i, w = int(u), int(v), max(float(bt), 0.01)
        road_nodes.add(u_i)
        road_nodes.add(v_i)
        road_adj[u_i].append((v_i, w, cid, u_i))
        seen_undir[(u_i, v_i)] = w
    for u_i in list(road_adj.keys()):
        for v_i, w, cid, _orig_u in list(road_adj[u_i]):
            if (v_i, u_i) not in seen_undir:
                road_adj[v_i].append((u_i, w * 1.15, cid, v_i))
                seen_undir[(v_i, u_i)] = w * 1.15

    return nodes, road_nodes, road_adj, cor_geom


def dijkstra_road_coords(
    src_road: int,
    dst_road: int,
    road_adj: dict[int, list[tuple[int, float, str, int]]],
    cor_geom: dict[str, tuple[int, list[tuple[float, float]]]],
) -> list[tuple[float, float]] | None:
    if src_road == dst_road:
        return None
    dist: dict[int, float] = {src_road: 0.0}
    prev: dict[int, tuple[int, str]] = {}
    pq: list[tuple[float, int]] = [(0.0, src_road)]
    found = False
    while pq:
        d, u = heapq.heappop(pq)
        if u == dst_road:
            found = True
            break
        if d > dist.get(u, math.inf):
            continue
        for v, w, cid, _ in road_adj.get(u, ()):
            nd = d + w
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                prev[v] = (u, cid)
                heapq.heappush(pq, (nd, v))
    if not found:
        return None

    hops: list[tuple[int, str]] = []
    cur = dst_road
    while cur != src_road:
        pu, cid = prev[cur]
        hops.append((pu, cid))
        cur = pu
    hops.reverse()

    out: list[tuple[float, float]] = []
    for pu, cid in hops:
        sn, pts = cor_geom[cid]
        seq = pts if pu == sn else list(reversed(pts))
        for pt in seq:
            if not out or out[-1] != pt:
                out.append(pt)
    return out if len(out) >= 2 else None


def find_nearest_road_node(
    pt: tuple[float, float],
    road_nodes: list[int],
    nodes: dict[int, tuple[float, float]],
) -> int:
    best_n = road_nodes[0]
    best_d = math.inf
    for nidx in road_nodes:
        d = dist_m(nodes[nidx], pt)
        if d < best_d:
            best_d = d
            best_n = nidx
    return best_n


def build_osm_tile_graph(
    raw_dir: Path,
) -> tuple[
    dict[int, tuple[float, float]],
    dict[tuple[int, int], list[int]],
    dict[int, list[tuple[int, float, bool]]],
] | None:
    """Build a deduplicated walkable+drivable graph from cached osm_roads_*.json tiles."""
    tile_files = sorted(raw_dir.glob("osm_roads_*.json"))
    if not tile_files:
        return None
    osm_nodes: dict[int, tuple[float, float]] = {}
    seen_ways: set[int] = set()
    adj: dict[int, list[tuple[int, float, bool]]] = defaultdict(list)
    seen_edges: dict[tuple[int, int], bool] = {}

    for tf in tile_files:
        data = json.loads(tf.read_text(encoding="utf-8"))
        elems = data.get("elements") or []
        for el in elems:
            if el.get("type") == "node":
                nid = int(el["id"])
                if nid not in osm_nodes:
                    osm_nodes[nid] = (float(el["lon"]), float(el["lat"]))
        for el in elems:
            if el.get("type") != "way":
                continue
            wid = int(el["id"])
            if wid in seen_ways:
                continue
            seen_ways.add(wid)
            hw = str((el.get("tags") or {}).get("highway") or "")
            if not hw:
                continue
            walk_ok = hw not in OSM_NON_WALK_HIGHWAYS
            drive_ok = hw not in OSM_NON_DRIVE_HIGHWAYS
            if not walk_ok and not drive_ok:
                continue
            nds = el.get("nodes") or []
            for i in range(len(nds) - 1):
                a, b = int(nds[i]), int(nds[i + 1])
                if a == b or a not in osm_nodes or b not in osm_nodes:
                    continue
                key = (a, b) if a < b else (b, a)
                if key in seen_edges:
                    if drive_ok and not seen_edges[key]:
                        seen_edges[key] = True
                    continue
                seen_edges[key] = drive_ok
                w = max(dist_m(osm_nodes[a], osm_nodes[b]), 0.1)
                adj[a].append((b, w, drive_ok))
                adj[b].append((a, w, drive_ok))

    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for nid in adj:
        lon, lat = osm_nodes[nid]
        grid[(int(math.floor(lon * 1000)), int(math.floor(lat * 1000)))].append(nid)
    return osm_nodes, grid, adj


def find_nearest_osm_node(
    pt: tuple[float, float],
    osm_nodes: dict[int, tuple[float, float]],
    grid: dict[tuple[int, int], list[int]],
    max_dist_m: float,
) -> tuple[int, float] | None:
    gx, gy = int(math.floor(pt[0] * 1000)), int(math.floor(pt[1] * 1000))
    cell_span = max(1, int(math.ceil(max_dist_m / 100.0)))
    best_nid = -1
    best_d = max_dist_m + 1e-6
    for dx in range(-cell_span, cell_span + 1):
        for dy in range(-cell_span, cell_span + 1):
            for nid in grid.get((gx + dx, gy + dy), ()):
                d = dist_m(osm_nodes[nid], pt)
                if d < best_d:
                    best_d = d
                    best_nid = nid
    if best_nid == -1 or best_d > max_dist_m:
        return None
    return best_nid, best_d


def astar_osm_coords(
    p_start: tuple[float, float],
    p_end: tuple[float, float],
    osm_nodes: dict[int, tuple[float, float]],
    grid: dict[tuple[int, int], list[int]],
    adj: dict[int, list[tuple[int, float, bool]]],
    max_ep_m: float,
    max_detour: float,
    drive_only: bool = False,
) -> tuple[list[tuple[float, float]], float, float, float] | None:
    """Return (coords, snap_u_m, snap_v_m, detour_ratio) or None if gates fail."""
    straight = max(dist_m(p_start, p_end), 1.0)
    max_total = straight * max_detour
    su = find_nearest_osm_node(p_start, osm_nodes, grid, max_ep_m)
    sv = find_nearest_osm_node(p_end, osm_nodes, grid, max_ep_m)
    if su is None or sv is None:
        return None
    src, du = su
    dst, dv = sv
    if src == dst or du + dv > max_total:
        return None
    max_path_budget = max_total - du - dv
    dst_pt = osm_nodes[dst]
    g_score: dict[int, float] = {src: 0.0}
    prev: dict[int, int] = {}
    pq: list[tuple[float, float, int]] = [(dist_m(osm_nodes[src], dst_pt), 0.0, src)]
    found = False
    while pq:
        f, g, u = heapq.heappop(pq)
        if u == dst:
            found = True
            break
        if g > g_score.get(u, math.inf) or f > max_path_budget:
            continue
        for v, w, drive_ok in adj.get(u, ()):
            if drive_only and not drive_ok:
                continue
            ng = g + w
            if ng <= max_path_budget and ng < g_score.get(v, math.inf):
                g_score[v] = ng
                prev[v] = u
                heapq.heappush(pq, (ng + dist_m(osm_nodes[v], dst_pt), ng, v))
    if not found:
        return None
    seq: list[int] = []
    cur = dst
    while cur != src:
        seq.append(cur)
        cur = prev[cur]
    seq.append(src)
    seq.reverse()
    coords = [p_start] + [osm_nodes[n] for n in seq] + [p_end]
    path_len = g_score[dst]
    ratio = (path_len + du + dv) / straight
    if ratio > max_detour:
        return None
    return coords, du, dv, ratio


def snap_city(city_dir: Path, raw_dir: Path, dry_run: bool = False) -> dict[str, Any]:
    csr_path = city_dir / "city_csr.bin"
    db_path = city_dir / "city_graph.sqlite"
    gj_path = city_dir / "base_map.geojson"
    gz_path = city_dir / "base_map.geojson.gz"

    pre_csr_sha = sha256_file(csr_path)
    if city_dir.name == "bengaluru" and pre_csr_sha != EXPECTED_BLR_CSR_SHA256:
        raise RuntimeError(f"Unexpected pre-snap city_csr.bin SHA-256: {pre_csr_sha}")

    conn = sqlite3.connect(str(db_path))
    nodes, road_node_set, road_adj, cor_geom = build_road_graph(conn)
    road_nodes_list = sorted(road_node_set)

    node_to_road: dict[int, int] = {rn: rn for rn in road_node_set}
    for u, v in conn.execute(
        "SELECT u_idx, v_idx FROM directed_edges "
        "WHERE corridor_id LIKE 'GTFS_ACCESS_%' OR corridor_id LIKE 'OSM_BUS_STOP_%'"
    ):
        u_i, v_i = int(u), int(v)
        if u_i in road_node_set and v_i not in road_node_set:
            node_to_road[v_i] = u_i
        elif v_i in road_node_set and u_i not in road_node_set:
            node_to_road[u_i] = v_i

    bus_rows = conn.execute(
        "SELECT corridor_id, display_name, start_node_idx, geometry_geojson "
        "FROM corridors WHERE ui_mode='bus' ORDER BY corridor_idx"
    ).fetchall()

    opp_node: dict[str, int] = {}
    for cid, _dn, sn_raw, _gs in bus_rows:
        sn = int(sn_raw)
        edges = conn.execute(
            "SELECT u_idx, v_idx FROM directed_edges WHERE corridor_id=?", (cid,)
        ).fetchall()
        for u, v in edges:
            if int(u) == sn:
                opp_node[cid] = int(v)
                break
            if int(v) == sn:
                opp_node[cid] = int(u)
                break

    needed_bus_labels = {
        dn.removeprefix("Bus Link: ").strip()
        for cid, dn, _, _ in bus_rows
        if cid.startswith("GTFS_RIDE_") and dn.startswith("Bus Link:")
    }
    needed_metro_labels = {
        dn.removeprefix("Metro Link: ").strip()
        for cid, dn, _, _ in bus_rows
        if cid.startswith("GTFS_RIDE_") and dn.startswith("Metro Link:")
    }
    print(f"Loading GTFS shapes: {len(needed_bus_labels)} BMTC labels, {len(needed_metro_labels)} Metro labels...")
    bmtc_l2s, bmtc_shapes = load_gtfs_shapes(raw_dir / "bmtc_bus.zip", needed_bus_labels)
    metro_l2s, metro_shapes = load_gtfs_shapes(raw_dir / "namma_metro.zip", needed_metro_labels)
    print(f"Loaded {len(bmtc_shapes)} BMTC shapes, {len(metro_shapes)} Metro shapes.")
    osm_graph = build_osm_tile_graph(raw_dir)
    if osm_graph is not None:
        osm_nodes, osm_grid, osm_adj = osm_graph
        print(f"Loaded OSM tile graph: {len(osm_adj)} nodes.")
    else:
        osm_nodes, osm_grid, osm_adj = {}, {}, {}
        print("No osm_roads_*.json tiles found; using SQLite road fallback only.")

    def road_node_for(nidx: int, pt: tuple[float, float]) -> int:
        if nidx in node_to_road:
            return node_to_road[nidx]
        rn = find_nearest_road_node(pt, road_nodes_list, nodes)
        node_to_road[nidx] = rn
        return rn

    def best_shape_slice(
        p_start: tuple[float, float],
        p_end: tuple[float, float],
        sids: set[str],
        shapes: dict[str, list[tuple[float, float]]],
        max_ep_dist_m: float,
    ) -> tuple[list[tuple[float, float]], float, float] | None:
        straight = max(dist_m(p_start, p_end), 1.0)
        best: tuple[float, float, float, list[tuple[float, float]]] | None = None
        for sid in sids:
            pts = shapes.get(sid)
            if not pts or len(pts) < 2:
                continue
            iu, du = _nearest_vertex(pts, p_start)
            iv, dv = _nearest_vertex(pts, p_end)
            score = max(du, dv)
            if score > max_ep_dist_m or iu == iv:
                continue
            sliced = pts[iu : iv + 1] if iu < iv else list(reversed(pts[iv : iu + 1]))
            if len(sliced) < 2:
                continue
            seg_len = polyline_len_m(sliced)
            ratio = seg_len / straight
            if not (DETOUR_RATIO_MIN <= ratio <= DETOUR_RATIO_MAX):
                continue
            if best is None or score < best[0]:
                best = (score, du, dv, sliced)
        if best is None:
            return None
        return best[3], best[1], best[2]

    updates: dict[str, list[list[float]]] = {}
    stats: dict[str, int] = defaultdict(int)

    for cid, dn, sn_raw, gstr in bus_rows:
        sn = int(sn_raw)
        raw_pts = [(float(p[0]), float(p[1])) for p in json.loads(gstr)["coordinates"]]
        p_start, p_end = raw_pts[0], raw_pts[-1]
        straight = dist_m(p_start, p_end)
        vn = opp_node.get(cid)
        snapped: list[tuple[float, float]] | None = None
        src_tag = "kept_short"

        if cid.startswith("GTFS_RIDE_") and dn.startswith("Bus Link:"):
            lbl = dn.removeprefix("Bus Link: ").strip()
            match = best_shape_slice(
                p_start, p_end, bmtc_l2s.get(lbl, set()), bmtc_shapes, BUS_MAX_ENDPOINT_DIST_M
            )
            if match is not None:
                sliced, du, dv = match
                prefix: list[tuple[float, float]] = [p_start]
                if du > SHAPE_STUB_BRIDGE_MIN_M:
                    rn_a = road_node_for(sn, p_start)
                    rn_b = find_nearest_road_node(sliced[0], road_nodes_list, nodes)
                    bridge = dijkstra_road_coords(rn_a, rn_b, road_adj, cor_geom)
                    if bridge and polyline_len_m(bridge) <= max(du * 2.5, 250.0):
                        prefix.extend(bridge)
                suffix: list[tuple[float, float]] = []
                if dv > SHAPE_STUB_BRIDGE_MIN_M:
                    rn_c = find_nearest_road_node(sliced[-1], road_nodes_list, nodes)
                    rn_d = road_node_for(vn, p_end) if vn is not None else rn_c
                    bridge = dijkstra_road_coords(rn_c, rn_d, road_adj, cor_geom)
                    if bridge and polyline_len_m(bridge) <= max(dv * 2.5, 250.0):
                        suffix.extend(bridge)
                suffix.append(p_end)
                snapped = prefix + sliced + suffix
                src_tag = "bmtc_shape"
            elif vn is not None:
                rn_u = road_node_for(sn, p_start)
                rn_v = road_node_for(vn, p_end)
                rpath = dijkstra_road_coords(rn_u, rn_v, road_adj, cor_geom)
                if rpath and len(rpath) > 2 and cid != "GTFS_RIDE_51":
                    snapped = [p_start] + rpath + [p_end]
                    src_tag = "bus_road_fallback"
                elif osm_adj:
                    ores = astar_osm_coords(
                        p_start,
                        p_end,
                        osm_nodes,
                        osm_grid,
                        osm_adj,
                        max_ep_m=RIDE_FALLBACK_MAX_EP_M,
                        max_detour=RIDE_FALLBACK_MAX_DETOUR,
                        drive_only=True,
                    )
                    if ores is not None:
                        snapped = ores[0]
                        src_tag = "bus_osm_fallback"
                    elif rpath:
                        snapped = [p_start] + rpath + [p_end]
                        src_tag = "bus_road_fallback"
                elif rpath:
                    snapped = [p_start] + rpath + [p_end]
                    src_tag = "bus_road_fallback"

        elif cid.startswith("GTFS_RIDE_") and dn.startswith("Metro Link:"):
            lbl = dn.removeprefix("Metro Link: ").strip()
            match = best_shape_slice(
                p_start, p_end, metro_l2s.get(lbl, set()), metro_shapes, METRO_MAX_ENDPOINT_DIST_M
            )
            if match is not None:
                sliced, _du, _dv = match
                snapped = [p_start] + sliced + [p_end]
                src_tag = "metro_shape"
            elif vn is not None:
                rn_u = road_node_for(sn, p_start)
                rn_v = road_node_for(vn, p_end)
                rpath = dijkstra_road_coords(rn_u, rn_v, road_adj, cor_geom)
                if rpath:
                    snapped = [p_start] + rpath + [p_end]
                    src_tag = "metro_road_fallback"

        elif cid.startswith("OSM_BUS_L") and vn is not None:
            rn_u = road_node_for(sn, p_start)
            rn_v = road_node_for(vn, p_end)
            rpath = dijkstra_road_coords(rn_u, rn_v, road_adj, cor_geom)
            if rpath:
                snapped = [p_start] + rpath + [p_end]
                src_tag = "osm_bus_road"

        elif (
            cid.startswith(("GTFS_ACCESS_", "OSM_BUS_STOP_", "GTFS_XFER_"))
            and straight > ACCESS_SNAP_MIN_LEN_M
            and vn is not None
        ):
            if osm_adj:
                ores = astar_osm_coords(
                    p_start,
                    p_end,
                    osm_nodes,
                    osm_grid,
                    osm_adj,
                    max_ep_m=ACCESS_SNAP_MAX_EP_M,
                    max_detour=ACCESS_SNAP_MAX_DETOUR,
                    drive_only=False,
                )
                if ores is not None:
                    snapped = ores[0]
                    src_tag = "access_osm_snapped"
                else:
                    src_tag = "access_kept_straight_barrier"
            else:
                rn_u = road_node_for(sn, p_start)
                rn_v = road_node_for(vn, p_end)
                rpath = dijkstra_road_coords(rn_u, rn_v, road_adj, cor_geom)
                if rpath and polyline_len_m(rpath) <= straight * ACCESS_SNAP_MAX_DETOUR:
                    snapped = [p_start] + rpath + [p_end]
                    src_tag = "access_road_snapped"
                else:
                    src_tag = "access_kept_straight_barrier"

        if snapped is not None:
            dedup_raw: list[tuple[float, float]] = []
            for pt in snapped:
                if not dedup_raw or dist_m(dedup_raw[-1], pt) > 0.5:
                    dedup_raw.append(pt)
            simp_eps = (
                DP_EPS_FINE_DEG
                if (len(raw_pts) <= 2 or src_tag in ("access_osm_snapped", "bus_osm_fallback"))
                else DP_EPS_DEG
            )
            simp = simplify_dp(dedup_raw, eps=simp_eps)
            simp[0] = p_start
            simp[-1] = p_end
            rounded = dedupe_and_round(simp)
            if len(rounded) >= 2 and rounded[0] != rounded[-1]:
                updates[cid] = rounded
                stats[src_tag] += 1
            else:
                stats["skipped_degenerate"] += 1
        else:
            stats[src_tag] += 1

    if not dry_run:
        conn.close()
        with tempfile.TemporaryDirectory() as td:
            tmp_db = Path(td) / "city_graph.sqlite"
            shutil.copy2(db_path, tmp_db)
            wconn = sqlite3.connect(str(tmp_db))
            with wconn:
                for cid, coords in updates.items():
                    geom_json = json.dumps(
                        {"type": "LineString", "coordinates": coords}, separators=(",", ":")
                    )
                    wconn.execute(
                        "UPDATE corridors SET geometry_geojson=? WHERE corridor_id=?",
                        (geom_json, cid),
                    )
            jmode = wconn.execute("PRAGMA journal_mode").fetchone()[0]
            if str(jmode).lower() != "delete":
                wconn.execute("PRAGMA journal_mode=delete")
            wconn.close()
            shutil.copy2(tmp_db, db_path)
    else:
        conn.close()

    if not dry_run:
        gj = json.loads(gj_path.read_text(encoding="utf-8"))
        for feat in gj.get("features", []):
            props = feat.get("properties") or {}
            if props.get("feature_kind") == "corridor":
                cid = props.get("corridor_id")
                if cid in updates:
                    feat["geometry"] = {"type": "LineString", "coordinates": updates[cid]}
        raw_out = json.dumps(gj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        gj_path.write_bytes(raw_out)
        gz_out = gzip.compress(raw_out, compresslevel=9, mtime=0)
        gz_path.write_bytes(gz_out)

    post_csr_sha = sha256_file(csr_path)
    if post_csr_sha != pre_csr_sha:
        raise RuntimeError(f"SACRED LOCK VIOLATION: city_csr.bin changed! {pre_csr_sha} -> {post_csr_sha}")

    ride_2pt_remaining = 0
    max_step_m = 0.0
    access_gt250_2pt = 0
    for cid, _dn, _sn, gstr in bus_rows:
        pts = updates.get(cid) or json.loads(gstr)["coordinates"]
        if cid.startswith(("GTFS_RIDE_", "OSM_BUS_L")):
            if len(pts) <= 2 and dist_m(pts[0], pts[-1]) > 25.0:
                ride_2pt_remaining += 1
            for i in range(len(pts) - 1):
                st = dist_m(pts[i], pts[i + 1])
                if st > max_step_m:
                    max_step_m = st
        elif cid.startswith(("GTFS_ACCESS_", "OSM_BUS_STOP_", "GTFS_XFER_")):
            if len(pts) <= 2 and dist_m(pts[0], pts[-1]) > 250.0:
                access_gt250_2pt += 1

    summary = {
        "city_id": city_dir.name,
        "dry_run": dry_run,
        "updated_corridors": len(updates),
        "stats": dict(sorted(stats.items())),
        "ride_2pt_remaining_gt25m": ride_2pt_remaining,
        "ride_max_vertex_step_m": round(max_step_m, 1),
        "access_gt250_2pt_remaining": access_gt250_2pt,
        "csr_sha256_unchanged": post_csr_sha == pre_csr_sha,
        "csr_sha256": post_csr_sha,
        "geojson_bytes": gj_path.stat().st_size,
        "geojson_gz_bytes": gz_path.stat().st_size,
    }
    print(json.dumps(summary, indent=2))
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Display-only Bengaluru transit geometry snapper.")
    parser.add_argument(
        "--city-dir",
        type=Path,
        default=REPO_ROOT / "app" / "data" / "bengaluru",
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        required=True,
        help="Path to local bengaluru_raw/ containing bmtc_bus.zip and namma_metro.zip",
    )
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    snap_city(args.city_dir, args.raw_dir, dry_run=args.dry_run)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
