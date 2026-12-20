"""Parse real Peak-Window GTFS feeds (08:00-11:00 & 18:00-21:00) and OSM route=bus fallback edges."""

from __future__ import annotations

import csv
import io
import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple
import zipfile

import numpy as np
from scipy.spatial import cKDTree

from db_schema import CorridorRecord, EdgeInput, NodeRecord
from osm_extractor import haversine_m

RAIL_METRO_ROUTE_TYPES = {"0", "1", "2", "12"}


def _time_to_sec(t_str: str) -> Optional[int]:
    parts = t_str.strip().split(":")
    if len(parts) != 3:
        return None
    try:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    except ValueError:
        return None


def _is_peak_sec(sec: Optional[int]) -> bool:
    if sec is None:
        return False
    return (8 * 3600 <= sec <= 11 * 3600) or (18 * 3600 <= sec <= 21 * 3600)


def _load_gtfs_zip_peak_segments(
    zip_path: Path,
    bbox: Tuple[float, float, float, float],
    tag_prefix: str,
) -> Tuple[
    Dict[str, dict],
    Dict[Tuple[str, str], List[float]],
    Dict[str, int],
    Dict[Tuple[str, str], Dict[str, int]],
]:
    """Stream stops & weekday peak stop_times (08:00-11:00 & 18:00-21:00) into compact hub pairs."""
    min_lon, min_lat, max_lon, max_lat = bbox
    stops_in_box: Dict[str, dict] = {}
    trip_to_route: Dict[str, str] = {}
    trip_to_service: Dict[str, str] = {}
    metro_routes: Set[str] = set()
    route_labels: Dict[str, str] = {}
    weekday_services: Set[str] = set()

    with zipfile.ZipFile(zip_path) as zf:
        names = set(zf.namelist())
        if "routes.txt" in names:
            with zf.open("routes.txt") as fp:
                for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                    rid = f"{tag_prefix}_{row.get('route_id', '')}"
                    rtype = str(row.get("route_type", "")).strip()
                    if rtype in RAIL_METRO_ROUTE_TYPES:
                        metro_routes.add(rid)
                    rshort = (row.get("route_short_name") or "").strip()
                    rlong = (row.get("route_long_name") or "").strip()
                    label = rshort if rshort else rlong[:24]
                    if label:
                        route_labels[rid] = label

        if "calendar.txt" in names:
            with zf.open("calendar.txt") as fp:
                for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                    sid = str(row.get("service_id", "")).strip()
                    if not sid:
                        continue
                    wk_sum = sum(
                        1 for d in ("monday", "tuesday", "wednesday", "thursday", "friday")
                        if str(row.get(d, "0")).strip() == "1"
                    )
                    if wk_sum >= 3:
                        weekday_services.add(sid)

        if not weekday_services and "calendar_dates.txt" in names:
            with zf.open("calendar_dates.txt") as fp:
                for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                    if str(row.get("exception_type", "")).strip() == "1":
                        sid = str(row.get("service_id", "")).strip()
                        if sid:
                            weekday_services.add(sid)

        with zf.open("stops.txt") as fp:
            for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                try:
                    lat = float(row["stop_lat"])
                    lon = float(row["stop_lon"])
                except (KeyError, TypeError, ValueError):
                    continue
                if min_lon <= lon <= max_lon and min_lat <= lat <= max_lat:
                    sid = f"{tag_prefix}:{row['stop_id']}"
                    stops_in_box[row["stop_id"]] = {
                        "id": sid,
                        "name": (row.get("stop_name") or row["stop_id"]).strip(),
                        "lon": lon,
                        "lat": lat,
                        "peak_hits": 0,
                        "services_seen": set(),
                        "is_metro": False,
                    }

        with zf.open("trips.txt") as fp:
            for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                svc_id = str(row.get("service_id", "")).strip()
                if weekday_services and svc_id and svc_id not in weekday_services:
                    continue
                tid = row["trip_id"]
                trip_to_route[tid] = f"{tag_prefix}_{row['route_id']}"
                trip_to_service[tid] = svc_id or "default"

        # Aggregate consecutive stop pairs seen within peak windows per trip
        trip_stops: Dict[str, List[Tuple[int, str, int]]] = {}
        with zf.open("stop_times.txt") as fp:
            for row in csv.DictReader(io.TextIOWrapper(fp, encoding="utf-8-sig")):
                raw_sid = row.get("stop_id", "")
                if raw_sid not in stops_in_box:
                    continue
                t_sec = _time_to_sec(row.get("departure_time") or row.get("arrival_time") or "")
                if not _is_peak_sec(t_sec):
                    continue
                tid = row["trip_id"]
                rid = trip_to_route.get(tid)
                if not rid:
                    continue
                seq = int(row.get("stop_sequence", 0))
                s_entry = stops_in_box[raw_sid]
                s_entry["peak_hits"] += 1
                s_entry["services_seen"].add(trip_to_service.get(tid, "default"))
                if rid in metro_routes or tag_prefix.upper().startswith("METRO"):
                    s_entry["is_metro"] = True
                trip_stops.setdefault(tid, []).append((seq, raw_sid, int(t_sec)))

    pair_times: Dict[Tuple[str, str], List[float]] = {}
    pair_routes: Dict[Tuple[str, str], Dict[str, int]] = {}
    stop_freq: Dict[str, int] = {}
    for tid, seq_list in trip_stops.items():
        if len(seq_list) < 2:
            continue
        seq_list.sort(key=lambda x: x[0])
        rlbl = route_labels.get(trip_to_route.get(tid, ""), "")
        for i in range(len(seq_list) - 1):
            _, sa, ta = seq_list[i]
            _, sb, tb = seq_list[i + 1]
            if sa == sb:
                continue
            dt_min = max(0.8, min(25.0, (tb - ta) / 60.0))
            ida, idb = stops_in_box[sa]["id"], stops_in_box[sb]["id"]
            pair_times.setdefault((ida, idb), []).append(dt_min)
            if rlbl:
                rc = pair_routes.setdefault((ida, idb), {})
                rc[rlbl] = rc.get(rlbl, 0) + 1
            stop_freq[ida] = stop_freq.get(ida, 0) + 1
            stop_freq[idb] = stop_freq.get(idb, 0) + 1

    out_stops: Dict[str, dict] = {}
    for v in stops_in_box.values():
        if v["peak_hits"] > 0:
            n_svc = max(len(v["services_seen"]), 1)
            # Normalize multi-service feeds to effective single-day 6h peak arrivals
            v["daily_peak_hits"] = max(1.0, v["peak_hits"] / n_svc)
            v.pop("services_seen", None)
            out_stops[v["id"]] = v
    return out_stops, pair_times, stop_freq, pair_routes


def build_transit_layers(
    gtfs_zips: Sequence[Tuple[Path, str]],
    bbox: Tuple[float, float, float, float],
    osm_bus_stops: Sequence[dict],
    scc_road_nodes: Sequence[NodeRecord],
    next_node_idx: int,
    next_corridor_idx: int,
    max_bus_hubs: int = 180,
    preferred_snap_nodes: Optional[Sequence[NodeRecord]] = None,
    osm_bus_routes: Sequence[Sequence[int]] = (),
    road_lit_by_node: Optional[Dict[int, Tuple[int, str]]] = None,
) -> Tuple[List[NodeRecord], List[CorridorRecord], List[EdgeInput]]:
    """
    Build clean Full-GTFS transit hubs/rides/transfers + Tier-2 OSM route=bus fallback edges.
    """
    min_lon, min_lat, max_lon, max_lat = bbox
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2.0))
    road_xy_m = np.array([[n.lon * cos_lat * 111320.0, n.lat * 111320.0] for n in scc_road_nodes], dtype=float)
    road_tree = cKDTree(road_xy_m)
    dry_pool = list(preferred_snap_nodes) if preferred_snap_nodes else []
    dry_tree = (
        cKDTree(np.array([[n.lon * cos_lat * 111320.0, n.lat * 111320.0] for n in dry_pool], dtype=float))
        if dry_pool
        else None
    )

    def snap_to_road(lon: float, lat: float, pref_max_m: float = 850.0) -> Tuple[int, float]:
        q = [lon * cos_lat * 111320.0, lat * 111320.0]
        if dry_tree is not None:
            d_dry, pos_dry = dry_tree.query(q)
            if float(d_dry) <= pref_max_m:
                return int(dry_pool[int(pos_dry)].node_idx), float(d_dry)
        d_m, pos = road_tree.query(q)
        return int(scc_road_nodes[int(pos)].node_idx), float(d_m)

    def access_lit_info(road_nidx: int) -> Tuple[int, str]:
        if road_lit_by_node and road_nidx in road_lit_by_node:
            return road_lit_by_node[road_nidx]
        return 1, "highway_proxy"

    new_nodes: List[NodeRecord] = []
    new_corridors: List[CorridorRecord] = []
    new_edges: List[EdgeInput] = []
    seen_eids: Set[str] = set()
    cur_nidx = next_node_idx
    cur_cidx = next_corridor_idx

    def add_corridor_bi_or_dir(
        cid: str,
        display_name: str,
        u_idx: int,
        v_idx: int,
        coords: List[List[float]],
        solver_mode: str,
        base_time_min: float,
        capacity: float,
        bidirectional: bool = True,
        lit_val: int = 1,
        lit_src: Optional[str] = None,
    ) -> None:
        nonlocal cur_cidx
        if u_idx == v_idx:
            return
        eid_fwd = f"{cid}_F"
        if eid_fwd in seen_eids:
            return
        seen_eids.add(eid_fwd)
        resolved_lit_src = lit_src or "assumed_transit"
        resolved_step_src = "assumed_transit" if solver_mode.startswith("gtfs_") else "highway_proxy"
        new_corridors.append(
            CorridorRecord(
                corridor_idx=cur_cidx,
                corridor_id=cid,
                display_name=display_name,
                ui_mode="bus",
                lit=lit_val,
                lit_source=resolved_lit_src,
                step_free=1,
                step_source=resolved_step_src,
                disruption_tier=0,
                cut_rank_pct=999.0,
                static_caution_tier=0,
                repair_candidate=None,
                dynamic_gate_tag=None,
                default_fault_type="lane_cut",
                geometry_geojson=json.dumps({"type": "LineString", "coordinates": coords}),
                start_node_idx=u_idx,
            )
        )
        cur_cidx += 1
        new_edges.append(
            EdgeInput(eid_fwd, cid, u_idx, v_idx, solver_mode, round(base_time_min, 2), capacity, lit_val, 1, 0, 999.0, 0, None, None)
        )
        if bidirectional:
            eid_rev = f"{cid}_R"
            seen_eids.add(eid_rev)
            new_edges.append(
                EdgeInput(eid_rev, cid, v_idx, u_idx, solver_mode, round(base_time_min, 2), capacity, lit_val, 1, 0, 999.0, 0, None, None)
            )

    # --- 1. Full GTFS (Clustered Bus hubs + Rail/Metro stations via route_type) ---
    all_stops: Dict[str, dict] = {}
    all_pairs: Dict[Tuple[str, str], List[float]] = {}
    all_pair_routes: Dict[Tuple[str, str], Dict[str, int]] = {}
    for zpath, prefix in gtfs_zips:
        if not zpath.exists():
            continue
        stops, pairs, _, pair_routes = _load_gtfs_zip_peak_segments(zpath, bbox, prefix)
        all_stops.update(stops)
        for k, vals in pairs.items():
            all_pairs.setdefault(k, []).extend(vals)
        for k, rcounts in pair_routes.items():
            dst = all_pair_routes.setdefault(k, {})
            for rlbl, cnt in rcounts.items():
                dst[rlbl] = dst.get(rlbl, 0) + cnt

    metro_stops = [s for s in all_stops.values() if s.get("is_metro")]
    bus_stops_sorted = sorted((s for s in all_stops.values() if not s.get("is_metro")), key=lambda x: -x["daily_peak_hits"])

    kept_metro_hubs: List[dict] = list(metro_stops)
    kept_bus_hubs: List[dict] = []
    for s in bus_stops_sorted:
        if len(kept_bus_hubs) >= max_bus_hubs:
            break
        if any(haversine_m(s["lon"], s["lat"], h["lon"], h["lat"]) < 350.0 for h in kept_bus_hubs):
            continue
        kept_bus_hubs.append(s)

    kept_hubs: List[dict] = kept_metro_hubs + kept_bus_hubs

    # Separate KD-trees so Bus stops never snap onto Metro stations & vice versa
    metro_tree = (
        cKDTree(np.array([[h["lon"] * cos_lat * 111320.0, h["lat"] * 111320.0] for h in kept_metro_hubs], dtype=float))
        if kept_metro_hubs
        else None
    )
    bus_tree = (
        cKDTree(np.array([[h["lon"] * cos_lat * 111320.0, h["lat"] * 111320.0] for h in kept_bus_hubs], dtype=float))
        if kept_bus_hubs
        else None
    )
    stop_to_hub: Dict[str, dict] = {}
    for sid, s in all_stops.items():
        q = [s["lon"] * cos_lat * 111320.0, s["lat"] * 111320.0]
        if s.get("is_metro") and metro_tree is not None:
            _, idx = metro_tree.query(q)
            stop_to_hub[sid] = kept_metro_hubs[int(idx)]
        elif not s.get("is_metro") and bus_tree is not None:
            _, idx = bus_tree.query(q)
            stop_to_hub[sid] = kept_bus_hubs[int(idx)]
        elif metro_tree is not None:
            _, idx = metro_tree.query(q)
            stop_to_hub[sid] = kept_metro_hubs[int(idx)]

    hub_node_idx: Dict[str, int] = {}
    hub_by_id: Dict[str, dict] = {h["id"]: h for h in kept_hubs}
    node_coord_by_idx: Dict[int, Tuple[float, float]] = {n.node_idx: (n.lon, n.lat) for n in scc_road_nodes}

    for i, h in enumerate(kept_hubs):
        is_m = bool(h.get("is_metro"))
        road_nidx, dist_m = snap_to_road(h["lon"], h["lat"], pref_max_m=850.0)
        if dist_m > 1200.0:
            continue
        gid = f"GTFS_{'M' if is_m else 'B'}@{i}"
        nrec = NodeRecord(cur_nidx, gid, "gtfs_stop", round(h["lon"], 6), round(h["lat"], 6))
        new_nodes.append(nrec)
        node_coord_by_idx[cur_nidx] = (nrec.lon, nrec.lat)
        hub_node_idx[h["id"]] = cur_nidx
        cur_nidx += 1

        # Peak headway from normalized daily 6h (360 min) peak hits -> board time (2.0..7.5 min)
        headway_min = max(4.0, min(15.0, 360.0 / max(h["daily_peak_hits"], 1.0)))
        board_t = round(headway_min / 2.0, 2)
        lit_val, lit_src = access_lit_info(road_nidx)
        rx, ry = node_coord_by_idx[road_nidx]
        cid = f"GTFS_ACCESS_{i}"
        new_corridors.append(
            CorridorRecord(
                cur_cidx, cid, f"Stop Access: {h['name'][:36]}", "bus", lit_val, lit_src, 1, "assumed_transit",
                0, 999.0, 0, None, None, "lane_cut",
                json.dumps({"type": "LineString", "coordinates": [[round(rx, 5), round(ry, 5)], [round(nrec.lon, 5), round(nrec.lat, 5)]]}),
                road_nidx,
            )
        )
        cur_cidx += 1
        new_edges.append(EdgeInput(f"gbrd_{i}", cid, road_nidx, nrec.node_idx, "gtfs_board", board_t, 860.0, lit_val, 1, 0, 999.0, 0, None, None))
        new_edges.append(EdgeInput(f"galg_{i}", cid, nrec.node_idx, road_nidx, "gtfs_alight", 1.0, 860.0, lit_val, 1, 0, 999.0, 0, None, None))

    # Aggregate GTFS ride segments between kept hubs
    hub_pair_times: Dict[Tuple[str, str], List[float]] = {}
    hub_pair_routes: Dict[Tuple[str, str], Dict[str, int]] = {}
    for (sa, sb), dts in all_pairs.items():
        ha = stop_to_hub.get(sa)
        hb = stop_to_hub.get(sb)
        if not ha or not hb or ha["id"] == hb["id"]:
            continue
        if ha["id"] not in hub_node_idx or hb["id"] not in hub_node_idx:
            continue
        d_km = haversine_m(ha["lon"], ha["lat"], hb["lon"], hb["lat"]) / 1000.0
        if d_km > 12.0:
            continue
        hub_pair_times.setdefault((ha["id"], hb["id"]), []).extend(dts)
        rc_src = all_pair_routes.get((sa, sb))
        if rc_src:
            rc_dst = hub_pair_routes.setdefault((ha["id"], hb["id"]), {})
            for rlbl, cnt in rc_src.items():
                rc_dst[rlbl] = rc_dst.get(rlbl, 0) + cnt

    sorted_pairs = sorted(hub_pair_times.items(), key=lambda kv: -len(kv[1]))
    seen_hub_links: Set[Tuple[int, int]] = set()
    ride_cnt = 0
    for (hid_a, hid_b), dts in sorted_pairs:
        if ride_cnt >= 1400:
            break
        u = hub_node_idx[hid_a]
        v = hub_node_idx[hid_b]
        key = (min(u, v), max(u, v))
        if key in seen_hub_links:
            continue
        seen_hub_links.add(key)
        dts_sorted = sorted(dts)
        med_t = dts_sorted[len(dts_sorted) // 2]
        ux, uy = node_coord_by_idx[u]
        vx, vy = node_coord_by_idx[v]
        dist_km = max(0.25, haversine_m(ux, uy, vx, vy) / 1000.0)
        ride_min = max(1.0, min(25.0, max(med_t, dist_km / 38.0 * 60.0)))
        cap = min(1400.0, 620.0 + len(dts) * 8.0)
        ha = hub_by_id[hid_a]
        hb = hub_by_id[hid_b]
        mode_label = "Metro Link" if (ha.get("is_metro") and hb.get("is_metro")) else "Bus Link"
        merged_rc: Dict[str, int] = dict(hub_pair_routes.get((hid_a, hid_b)) or {})
        for rlbl, cnt in (hub_pair_routes.get((hid_b, hid_a)) or {}).items():
            merged_rc[rlbl] = merged_rc.get(rlbl, 0) + cnt
        if merged_rc:
            top_route = max(merged_rc.items(), key=lambda kv: kv[1])[0]
            ride_name = f"{mode_label}: {top_route}"
        else:
            ride_name = f"{mode_label}: {ha['name'][:18]} - {hb['name'][:18]}"
        add_corridor_bi_or_dir(
            f"GTFS_RIDE_{ride_cnt}",
            ride_name,
            u,
            v,
            [[round(ux, 5), round(uy, 5)], [round(vx, 5), round(vy, 5)]],
            "gtfs_ride",
            ride_min,
            cap,
            bidirectional=True,
        )
        ride_cnt += 1

    # Add GTFS inter-hub transfers within <= 120m (e.g., Metro <-> Bus)
    active_hubs = [h for h in kept_hubs if h["id"] in hub_node_idx]
    if len(active_hubs) >= 2:
        act_xy = np.array([[h["lon"] * cos_lat * 111320.0, h["lat"] * 111320.0] for h in active_hubs], dtype=float)
        act_tree = cKDTree(act_xy)
        xfer_cnt = 0
        for idx_a, hi in enumerate(active_hubs):
            nbrs = act_tree.query_ball_point(act_xy[idx_a], r=120.0)
            for j in nbrs:
                if j <= idx_a:
                    continue
                hj = active_hubs[j]
                u, v = hub_node_idx[hi["id"]], hub_node_idx[hj["id"]]
                if u == v:
                    continue
                ux, uy = node_coord_by_idx[u]
                vx, vy = node_coord_by_idx[v]
                p1 = [round(ux, 5), round(uy, 5)]
                p2 = [round(vx, 5), round(vy, 5)]
                if haversine_m(ux, uy, vx, vy) < 1.0 or p1 == p2:
                    # Distinct stop nodes (e.g., stacked metro interchange) share identical or
                    # sub-grid GPS coords; offset display endpoint by ~2 m to avoid zero-length LineStrings.
                    p2 = [round(p1[0] + 0.00002, 5), p1[1]]
                add_corridor_bi_or_dir(
                    f"GTFS_XFER_{xfer_cnt}",
                    f"Hub Transfer {xfer_cnt}",
                    u,
                    v,
                    [p1, p2],
                    "gtfs_xfer",
                    3.0,
                    720.0,
                    bidirectional=True,
                )
                xfer_cnt += 1

    # --- 2. Tier-2 OSM route=bus Fallback Network (using real route sequences first, then kNN) ---
    fallback_hubs: List[dict] = []
    for bs in osm_bus_stops:
        if any(haversine_m(bs["lon"], bs["lat"], fh["lon"], fh["lat"]) < 650.0 for fh in fallback_hubs):
            continue
        fallback_hubs.append(bs)
        if len(fallback_hubs) >= 95:
            break

    fb_node_idx: Dict[int, int] = {}
    fb_road_nidx: Dict[int, int] = {}
    for i, fh in enumerate(fallback_hubs):
        road_nidx, dist_m = snap_to_road(fh["lon"], fh["lat"])
        if dist_m > 1200.0:
            continue
        bid = f"BUS@{i}"
        nrec = NodeRecord(cur_nidx, bid, "bus_stop", round(fh["lon"], 6), round(fh["lat"], 6))
        new_nodes.append(nrec)
        node_coord_by_idx[cur_nidx] = (nrec.lon, nrec.lat)
        fb_node_idx[i] = cur_nidx
        fb_road_nidx[i] = road_nidx
        cur_nidx += 1

        lit_val, lit_src = access_lit_info(road_nidx)
        rx, ry = node_coord_by_idx[road_nidx]
        cid = f"OSM_BUS_STOP_{i}"
        new_corridors.append(
            CorridorRecord(
                cur_cidx, cid, f"OSM Bus Stop: {fh['name'][:32]}", "bus", lit_val, lit_src, 1, "highway_proxy",
                0, 999.0, 0, None, None, "lane_cut",
                json.dumps({"type": "LineString", "coordinates": [[round(rx, 5), round(ry, 5)], [round(nrec.lon, 5), round(nrec.lat, 5)]]}),
                road_nidx,
            )
        )
        cur_cidx += 1
        new_edges.append(EdgeInput(f"bbrd_{i}", cid, road_nidx, nrec.node_idx, "bus_board", 5.2, 580.0, lit_val, 1, 0, 999.0, 0, None, None))
        new_edges.append(EdgeInput(f"balg_{i}", cid, nrec.node_idx, road_nidx, "bus_alight", 1.0, 580.0, lit_val, 1, 0, 999.0, 0, None, None))

    fb_indices = sorted(fb_node_idx.keys())
    if len(fb_indices) >= 2:
        fb_m = np.array([[fallback_hubs[i]["lon"] * cos_lat * 111320.0, fallback_hubs[i]["lat"] * 111320.0] for i in fb_indices], dtype=float)
        fb_tree = cKDTree(fb_m)
        stop_id_to_fb_pos: Dict[int, int] = {}
        for bs in osm_bus_stops:
            _, p = fb_tree.query([bs["lon"] * cos_lat * 111320.0, bs["lat"] * 111320.0])
            stop_id_to_fb_pos[int(bs["id"])] = fb_indices[int(p)]

        bus_link_cnt = 0
        seen_fb: Set[Tuple[int, int]] = set()

        def emit_fb_link(idx_a: int, idx_b: int, max_km: float = 4.5) -> None:
            nonlocal bus_link_cnt
            if idx_a == idx_b:
                return
            u, v = fb_node_idx[idx_a], fb_node_idx[idx_b]
            k_pair = (min(u, v), max(u, v))
            if k_pair in seen_fb:
                return
            ux, uy = node_coord_by_idx[u]
            vx, vy = node_coord_by_idx[v]
            d_km = haversine_m(ux, uy, vx, vy) / 1000.0
            if d_km > max_km:
                return
            seen_fb.add(k_pair)
            t_min = max(1.6, d_km / 22.0 * 60.0)
            ra = fb_road_nidx.get(idx_a)
            rb = fb_road_nidx.get(idx_b)
            lit_candidates: List[Tuple[int, str]] = []
            if road_lit_by_node:
                if ra is not None and ra in road_lit_by_node:
                    lit_candidates.append(road_lit_by_node[ra])
                if rb is not None and rb in road_lit_by_node:
                    lit_candidates.append(road_lit_by_node[rb])
            if lit_candidates:
                lit_val = 1 if all(lv == 1 for lv, _ in lit_candidates) else 0
                if all(ls == "osm_tag" for _, ls in lit_candidates):
                    lit_src = "osm_tag"
                else:
                    lit_src = next((ls for lv, ls in lit_candidates if lv == lit_val), lit_candidates[0][1])
            else:
                lit_val = 1
                lit_src = "assumed_transit"
            add_corridor_bi_or_dir(
                f"OSM_BUS_L{bus_link_cnt}",
                f"OSM Bus Corridor {bus_link_cnt}",
                u,
                v,
                [[round(ux, 5), round(uy, 5)], [round(vx, 5), round(vy, 5)]],
                "bus_ride",
                t_min,
                640.0,
                bidirectional=True,
                lit_val=lit_val,
                lit_src=lit_src,
            )
            bus_link_cnt += 1

        # 2a. Connect consecutive OSM relation stop pairs first
        for seq in osm_bus_routes:
            mapped = [stop_id_to_fb_pos[sid] for sid in seq if sid in stop_id_to_fb_pos]
            for j in range(len(mapped) - 1):
                emit_fb_link(mapped[j], mapped[j + 1], max_km=5.0)

        # 2b. Pad isolated hubs via local spatial kNN so fallback network stays connected
        for pos_a, idx_a in enumerate(fb_indices):
            _, nbrs = fb_tree.query(fb_m[pos_a], k=min(4, len(fb_indices)))
            for pos_b in (nbrs if hasattr(nbrs, "__iter__") else [nbrs]):
                emit_fb_link(idx_a, fb_indices[int(pos_b)], max_km=3.5)

    return new_nodes, new_corridors, new_edges
