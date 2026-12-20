"""Build contracted road corridors, snap official streetlights/flood zones, and enforce SCC parity."""

from __future__ import annotations

import heapq
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

import numpy as np
from scipy.spatial import cKDTree

from db_schema import CorridorRecord, EdgeInput, NodeRecord, PoiRecord, RepairRecord
from osm_extractor import haversine_m, simplify_coords
from validate_bake import _tarjan_largest_scc

DISRUPT_TO_PCT = {0: 999.0, 1: 10.3, 2: 27.6, 3: 44.8}


def _load_geojson_points(path: Path) -> np.ndarray:
    if not path.exists():
        return np.zeros((0, 2), dtype=float)
    gj = json.loads(path.read_text(encoding="utf-8"))
    pts: List[List[float]] = []
    for f in gj.get("features", []):
        geom = f.get("geometry") or {}
        gt = geom.get("type")
        c = geom.get("coordinates")
        if not c:
            continue
        if gt == "Point":
            pts.append([float(c[0]), float(c[1])])
        elif gt == "LineString":
            for p in c[:: max(1, len(c) // 8)]:
                pts.append([float(p[0]), float(p[1])])
        elif gt == "Polygon":
            ring = c[0] if c else []
            for p in ring[:: max(1, len(ring) // 10)]:
                pts.append([float(p[0]), float(p[1])])
        elif gt == "MultiPolygon":
            for poly in c:
                ring = poly[0] if poly else []
                for p in ring[:: max(1, len(ring) // 10)]:
                    pts.append([float(p[0]), float(p[1])])
    return np.asarray(pts, dtype=float) if pts else np.zeros((0, 2), dtype=float)


def _to_meters(xy: np.ndarray, cos_lat: float) -> np.ndarray:
    if len(xy) == 0:
        return np.zeros((0, 2), dtype=float)
    return np.column_stack([xy[:, 0] * cos_lat * 111320.0, xy[:, 1] * 111320.0])


def _stack_xy(arrays: Sequence[np.ndarray]) -> np.ndarray:
    non_empty = [a for a in arrays if len(a) > 0]
    return np.vstack(non_empty) if non_empty else np.zeros((0, 2), dtype=float)


def _polyline_midpoint(coords: Sequence[Sequence[float]]) -> Tuple[float, float]:
    """Return true geometric midpoint (exact mean for 2-pt segments, arc-length midpoint otherwise)."""
    if not coords:
        return (0.0, 0.0)
    if len(coords) == 1:
        return (float(coords[0][0]), float(coords[0][1]))
    if len(coords) == 2:
        return (
            (float(coords[0][0]) + float(coords[1][0])) / 2.0,
            (float(coords[0][1]) + float(coords[1][1])) / 2.0,
        )
    seg_lens: List[float] = []
    total = 0.0
    for i in range(len(coords) - 1):
        d = haversine_m(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
        seg_lens.append(d)
        total += d
    if total <= 0.0:
        pt = coords[len(coords) // 2]
        return (float(pt[0]), float(pt[1]))
    half = total / 2.0
    acc = 0.0
    for i, d in enumerate(seg_lens):
        if acc + d >= half and d > 0.0:
            t = (half - acc) / d
            return (
                float(coords[i][0]) + t * (float(coords[i + 1][0]) - float(coords[i][0])),
                float(coords[i][1]) + t * (float(coords[i + 1][1]) - float(coords[i][1])),
            )
        acc += d
    pt = coords[len(coords) // 2]
    return (float(pt[0]), float(pt[1]))


def build_road_corridors(
    osm_data: Dict[str, Any],
    raw_dir: Path,
    bbox: Tuple[float, float, float, float],
    max_nodes: int = 12000,
) -> Dict[str, Any]:
    """
    Split OSM ways at junctions, contract degree-2 chains cleanly, fuse K-GIS streetlights
    (lit_source='official_gis') and K-GIS/SWD hydrology disruption tiers, and extract largest SCC.
    """
    min_lon, min_lat, max_lon, max_lat = bbox
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2.0))

    osm_nodes: Dict[int, Tuple[float, float]] = osm_data["osm_nodes"]
    kept_ways: List[dict] = osm_data["kept_ways"]
    parse_maxspeed = osm_data["parse_maxspeed"]
    parse_capacity = osm_data["parse_capacity"]
    is_step_free = osm_data["is_step_free"]

    # 1. Load spatial reference KD-trees (Streetlights, Flood Points, River/SWDs)
    poles_path = raw_dir / "kgis_streetlights_xy.json"
    poles_xy = np.asarray(json.loads(poles_path.read_text(encoding="utf-8")), dtype=float) if poles_path.exists() else np.zeros((0, 2), dtype=float)
    poles_tree = cKDTree(_to_meters(poles_xy, cos_lat)) if len(poles_xy) else None

    flood_pts_xy = _stack_xy([
        _load_geojson_points(raw_dir / "kgis_flood_vulnerable.geojson"),
        _load_geojson_points(raw_dir / "kgis_low_lying.geojson"),
    ])
    flood_tree = cKDTree(_to_meters(flood_pts_xy, cos_lat)) if len(flood_pts_xy) else None

    water_arr = np.asarray(osm_data["water_pts"], dtype=float) if osm_data["water_pts"] else np.zeros((0, 2))
    swd1_xy = _stack_xy([
        _load_geojson_points(raw_dir / "swd_primary.geojson"),
        _load_geojson_points(raw_dir / "kgis_river_flood_2m.geojson"),
        water_arr,
    ])
    swd1_tree = cKDTree(_to_meters(swd1_xy, cos_lat)) if len(swd1_xy) else None

    swd2_xy = _load_geojson_points(raw_dir / "swd_secondary.geojson")
    swd2_tree = cKDTree(_to_meters(swd2_xy, cos_lat)) if len(swd2_xy) else None

    # 2. Identify junctions (nodes shared by >=2 ways or way endpoints)
    node_way_hits: Dict[int, int] = {}
    for w in kept_ways:
        nds = w["nodes"]
        if len(nds) < 2:
            continue
        node_way_hits[nds[0]] = node_way_hits.get(nds[0], 0) + 2
        node_way_hits[nds[-1]] = node_way_hits.get(nds[-1], 0) + 2
        for nid in nds[1:-1]:
            node_way_hits[nid] = node_way_hits.get(nid, 0) + 1

    # Split each way at shared nodes into contracted way segments
    raw_segments: List[Dict[str, Any]] = []
    for w in kept_ways:
        nds = [nid for nid in w["nodes"] if nid in osm_nodes]
        if len(nds) < 2:
            continue
        tags = w.get("tags") or {}
        hw = tags.get("highway", "unclassified")
        name = (tags.get("name") or f"{hw.replace('_', ' ').title()} Corridor").strip()
        name_lower = name.lower()
        bridge_tag = str(tags.get("bridge", "")).lower()
        tunnel_tag = str(tags.get("tunnel", "")).lower()
        layer_tag = str(tags.get("layer", "")).strip()
        is_bridge = bridge_tag in ("yes", "viaduct", "true", "1")
        is_tunnel = tunnel_tag in ("yes", "culvert", "true", "1")
        is_underpass = (
            is_tunnel
            or layer_tag in ("-1", "-2", "-3")
            or any(k in name_lower for k in ("underpass", "subway", "tunnel", "culvert"))
        )
        is_elevated = (
            bridge_tag == "viaduct"
            or (is_bridge and layer_tag in ("1", "2", "3", "4"))
            or any(k in name_lower for k in ("flyover", "overpass", "elevated", "viaduct"))
        )
        oneway_str = str(tags.get("oneway", "")).lower()
        is_roundabout = str(tags.get("junction", "")).lower() == "roundabout"
        if oneway_str == "-1":
            nds = list(reversed(nds))
            is_oneway = True
        else:
            is_oneway = is_roundabout or oneway_str in ("yes", "true", "1")
        speed_fwd = parse_maxspeed(tags.get("maxspeed"), hw)
        # No wrong-way contraflow on motorways/trunks/roundabouts; pedestrian contraflow only on surface streets
        allow_rev = (not is_oneway) or (hw not in ("motorway", "motorway_link", "trunk", "trunk_link") and not is_roundabout)
        speed_rev = 5.0 if (is_oneway and allow_rev) else speed_fwd
        cap = parse_capacity(tags, hw)
        cap_rev = min(cap, 90.0) if (is_oneway and allow_rev) else cap
        sf_val, sf_src = is_step_free(tags, hw)
        lit_tag = str(tags.get("lit", "")).lower()

        # Split nds wherever an interior node has node_way_hits >= 2
        cur_pts = [nds[0]]
        for nid in nds[1:]:
            cur_pts.append(nid)
            if node_way_hits.get(nid, 1) >= 2 or nid == nds[-1]:
                if cur_pts[0] != cur_pts[-1]:
                    coords = [osm_nodes[p] for p in cur_pts]
                    length_m = sum(
                        haversine_m(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
                        for i in range(len(coords) - 1)
                    )
                    if length_m >= 5.0:
                        mid = _polyline_midpoint(coords)
                        raw_segments.append(
                            {
                                "u_osm": cur_pts[0],
                                "v_osm": cur_pts[-1],
                                "coords": coords,
                                "mid": mid,
                                "length_m": length_m,
                                "hw": hw,
                                "name": name,
                                "bridge": is_bridge,
                                "tunnel": is_tunnel,
                                "is_underpass": is_underpass,
                                "is_elevated": is_elevated,
                                "is_oneway": is_oneway,
                                "allow_rev": allow_rev,
                                "speed_fwd": speed_fwd,
                                "speed_rev": speed_rev,
                                "cap": cap,
                                "cap_rev": cap_rev,
                                "step_free": sf_val,
                                "step_source": sf_src,
                                "lit_tag": lit_tag,
                                "way_id": w["id"],
                            }
                        )
                cur_pts = [nid]

    # 3. Vectorized K-GIS streetlight & hydrology scoring across all segments
    mids_m = _to_meters(np.array([s["mid"] for s in raw_segments], dtype=float), cos_lat)
    d_poles = poles_tree.query(mids_m)[0] if poles_tree is not None else np.full(len(raw_segments), 999.0)
    d_flood = flood_tree.query(mids_m)[0] if flood_tree is not None else np.full(len(raw_segments), 9999.0)
    d_swd1 = swd1_tree.query(mids_m)[0] if swd1_tree is not None else np.full(len(raw_segments), 9999.0)
    d_swd2 = swd2_tree.query(mids_m)[0] if swd2_tree is not None else np.full(len(raw_segments), 9999.0)

    # Calibrate K-GIS lighting threshold so corridors with dense poles (<=25m) are lit=1 ('official_gis'),
    # while genuinely pole-sparse segments (>25m) are dark lit=0 ('official_gis') unless explicit OSM lit=yes!
    for i, seg in enumerate(raw_segments):
        lt = seg["lit_tag"]
        if lt == "yes":
            seg["lit"], seg["lit_source"] = 1, "osm_tag"
        elif lt == "no":
            seg["lit"], seg["lit_source"] = 0, "osm_tag"
        elif poles_tree is not None:
            seg["lit"] = 1 if d_poles[i] <= 25.0 else 0
            seg["lit_source"] = "official_gis"
        else:
            seg["lit"] = 1 if seg["hw"] in ("trunk", "primary", "secondary", "tertiary") else 0
            seg["lit_source"] = "highway_proxy"

        # Hydrology hazard score (higher = floods earlier):
        # Underpasses/tunnels/subways/culverts flood first; low-lying surface roads next;
        # elevated flyovers/overpasses/viaducts get strongly reduced hazard.
        h_score = 0.0
        if d_flood[i] <= 260.0:
            h_score += 1000.0 + (260.0 - float(d_flood[i]))
        if seg["is_underpass"]:
            if d_flood[i] <= 1200.0:
                h_score += 900.0 + max(0.0, (1200.0 - float(d_flood[i])) * 0.25)
            elif d_swd1[i] <= 500.0:
                h_score += 750.0 + max(0.0, (500.0 - float(d_swd1[i])) * 0.5)
            else:
                h_score += 650.0
        if d_swd1[i] <= 180.0:
            h_score += 400.0 + (180.0 - float(d_swd1[i]))
        if d_swd2[i] <= 160.0:
            h_score += 220.0 + (160.0 - float(d_swd2[i]))
        if seg["is_elevated"]:
            # Elevated flyovers/overpasses/viaducts only flood in extreme tier-3 river/flood cases
            if d_swd1[i] <= 80.0 or d_flood[i] <= 80.0:
                h_score *= 0.15
            else:
                h_score = 0.0
        elif seg["bridge"]:
            # Ground-level bridges near river/flood points may flood in tier 2/3, never ahead of underpasses
            if d_swd1[i] <= 180.0 or d_flood[i] <= 260.0:
                h_score *= 0.55
            else:
                h_score *= 0.35
        seg["hazard_score"] = h_score
        seg["d_flood"] = float(d_flood[i])

    # 4. Extract Largest DIRECTED SCC on raw segments first (drop dead islands & one-way sinks/sources)
    osm_id_list = sorted({s["u_osm"] for s in raw_segments} | {s["v_osm"] for s in raw_segments})
    tmp_idx = {oid: i for i, oid in enumerate(osm_id_list)}
    adj_tmp: List[List[int]] = [[] for _ in range(len(osm_id_list))]
    for s in raw_segments:
        u, v = tmp_idx[s["u_osm"]], tmp_idx[s["v_osm"]]
        adj_tmp[u].append(v)
        if s["allow_rev"]:
            adj_tmp[v].append(u)
    _, scc_tmp = _tarjan_largest_scc(len(osm_id_list), adj_tmp)
    raw_segments = [
        s for s in raw_segments
        if tmp_idx[s["u_osm"]] in scc_tmp and tmp_idx[s["v_osm"]] in scc_tmp
    ]

    # 5. Inter-way Guarded Degree-2 Contraction (only if attribute tuples match identically!)
    # Protect bridge/tunnel endpoints and hazard/repair boundaries
    deg_map: Dict[int, List[int]] = {}
    for idx, s in enumerate(raw_segments):
        deg_map.setdefault(s["u_osm"], []).append(idx)
        deg_map.setdefault(s["v_osm"], []).append(idx)

    # Sort by hazard_score to assign deterministic 10.3% / 27.6% / 44.8% flood tiers
    hazard_positive = sorted(
        (i for i, s in enumerate(raw_segments) if s["hazard_score"] > 0.0),
        key=lambda i: (-raw_segments[i]["hazard_score"], raw_segments[i]["way_id"]),
    )
    total_segs = len(raw_segments)
    t1_cap = int(round(total_segs * 0.103))
    t2_cap = int(round(total_segs * 0.276))
    t3_cap = int(round(total_segs * 0.448))
    for s in raw_segments:
        s["disruption_tier"] = 0
    for rank, seg_i in enumerate(hazard_positive):
        if rank < t1_cap:
            raw_segments[seg_i]["disruption_tier"] = 1
        elif rank < t2_cap:
            raw_segments[seg_i]["disruption_tier"] = 2
        elif rank < t3_cap:
            raw_segments[seg_i]["disruption_tier"] = 3
        else:
            break

    # Contract uniform degree-2 chains across same attribute signature to fixed point (max 12 passes)
    active = [True] * len(raw_segments)

    def _attr_sig(seg: dict) -> tuple:
        return (
            seg["name"],
            seg["hw"],
            seg["bridge"],
            seg["tunnel"],
            seg["is_underpass"],
            seg["is_elevated"],
            seg["lit"],
            seg["lit_source"],
            seg["step_free"],
            seg["step_source"],
            seg["disruption_tier"],
            seg["cap"],
            seg["cap_rev"],
            seg["is_oneway"],
            seg["allow_rev"],
            seg["speed_fwd"],
            seg["speed_rev"],
        )

    for _pass in range(12):
        adj_seg: Dict[int, List[int]] = {}
        for i, s in enumerate(raw_segments):
            if active[i]:
                adj_seg.setdefault(s["u_osm"], []).append(i)
                adj_seg.setdefault(s["v_osm"], []).append(i)
        merged = 0
        for nid in list(adj_seg.keys()):
            live_inc = list(dict.fromkeys(i for i in adj_seg[nid] if active[i]))
            if len(live_inc) != 2:
                continue
            i1, i2 = live_inc[0], live_inc[1]
            if i1 == i2:
                continue
            s1, s2 = raw_segments[i1], raw_segments[i2]
            if _attr_sig(s1) != _attr_sig(s2):
                continue
            # For one-way streets, only contract strict head-to-tail chains (never reverse a one-way direction!)
            if s1["is_oneway"]:
                if s1["v_osm"] == nid and s2["u_osm"] == nid:
                    c1, u_new = s1["coords"], s1["u_osm"]
                    c2, v_new = s2["coords"], s2["v_osm"]
                elif s2["v_osm"] == nid and s1["u_osm"] == nid:
                    c1, u_new = s2["coords"], s2["u_osm"]
                    c2, v_new = s1["coords"], s1["v_osm"]
                else:
                    continue
            else:
                c1 = s1["coords"] if s1["v_osm"] == nid else list(reversed(s1["coords"]))
                u_new = s1["u_osm"] if s1["v_osm"] == nid else s1["v_osm"]
                c2 = s2["coords"] if s2["u_osm"] == nid else list(reversed(s2["coords"]))
                v_new = s2["v_osm"] if s2["u_osm"] == nid else s2["u_osm"]
            if u_new == v_new:
                continue
            merged_coords = c1 + c2[1:]
            s1["u_osm"] = u_new
            s1["v_osm"] = v_new
            s1["coords"] = merged_coords
            s1["mid"] = _polyline_midpoint(merged_coords)
            s1["length_m"] += s2["length_m"]
            s1["hazard_score"] = max(s1["hazard_score"], s2["hazard_score"])
            s1["d_flood"] = min(s1["d_flood"], s2["d_flood"])
            active[i2] = False
            adj_seg[v_new] = list(dict.fromkeys(i1 if x == i2 else x for x in adj_seg.get(v_new, [])))
            adj_seg[u_new] = list(dict.fromkeys(i1 if x == i2 else x for x in adj_seg.get(u_new, [])))
            adj_seg[nid] = []
            merged += 1
        if merged == 0:
            break

    final_segs = [s for i, s in enumerate(raw_segments) if active[i]]

    # 6. Build contiguous NodeRecords (0 .. N-1) for main DIRECTED SCC road nodes
    # Re-verify single directed SCC after contraction just in case
    used_osm = sorted({s["u_osm"] for s in final_segs} | {s["v_osm"] for s in final_segs})
    u_map = {oid: i for i, oid in enumerate(used_osm)}
    adj_final: List[List[int]] = [[] for _ in range(len(used_osm))]
    for s in final_segs:
        u, v = u_map[s["u_osm"]], u_map[s["v_osm"]]
        adj_final[u].append(v)
        if s["allow_rev"]:
            adj_final[v].append(u)
    scc_sz, scc_set = _tarjan_largest_scc(len(used_osm), adj_final)
    final_segs = [s for s in final_segs if u_map[s["u_osm"]] in scc_set and u_map[s["v_osm"]] in scc_set]

    # Deduplicate parallel corridors with identical rounded LineString geometry and attributes
    deduped_segs: List[Dict[str, Any]] = []
    seen_geom_keys: Set[Tuple[Any, ...]] = set()
    for s in final_segs:
        simp = simplify_coords(s["coords"])
        r_coords = tuple((round(float(pt[0]), 6), round(float(pt[1]), 6)) for pt in simp)
        key_coords = r_coords if s["is_oneway"] else min(r_coords, tuple(reversed(r_coords)))
        ui_mode = "bridge" if s["bridge"] else "road"
        dedup_key = (
            key_coords,
            s["name"],
            ui_mode,
            s["lit"],
            s["step_free"],
            s["disruption_tier"],
            s["cap"],
            s["cap_rev"],
            s["speed_fwd"],
            s["speed_rev"],
            s["is_oneway"],
            s["allow_rev"],
        )
        if dedup_key in seen_geom_keys:
            continue
        seen_geom_keys.add(dedup_key)
        s["simp_coords"] = simp
        deduped_segs.append(s)
    final_segs = deduped_segs

    final_osm_ids = sorted({s["u_osm"] for s in final_segs} | {s["v_osm"] for s in final_segs})
    node_idx_by_osm = {oid: idx for idx, oid in enumerate(final_osm_ids)}
    road_nodes: List[NodeRecord] = [
        NodeRecord(idx, f"N_{oid}", "junction", round(osm_nodes[oid][0], 6), round(osm_nodes[oid][1], 6))
        for idx, oid in enumerate(final_osm_ids)
    ]

    # Temporary fallback repairs (re-ranked after wards & transit are merged by assign_rescue_bottleneck_repairs)
    disrupted_candidates = sorted(
        (i for i, s in enumerate(final_segs) if s["disruption_tier"] in (1, 2, 3) and s["step_free"] == 1),
        key=lambda i: (-(1 if final_segs[i]["bridge"] or final_segs[i]["tunnel"] else 0), -final_segs[i]["cap"], final_segs[i]["d_flood"]),
    )
    repairs: List[RepairRecord] = []
    seen_rep_names: Set[str] = set()
    for seg_i in disrupted_candidates:
        if len(repairs) >= 10:
            break
        s = final_segs[seg_i]
        slug = "".join(ch if ch.isalnum() else "_" for ch in s["name"])[:24].strip("_") or "Arterial"
        if slug in seen_rep_names:
            continue
        seen_rep_names.add(slug)
        r_idx = len(repairs) + 1
        cid = f"C_{seg_i}_{slug}"
        mid = _polyline_midpoint(s["coords"])
        cost_tier = "HIGH" if s["bridge"] else ("MEDIUM" if s["cap"] >= 450 else "LOW")
        repairs.append(RepairRecord(r_idx, f"B{r_idx}_{slug}", s["name"], cid, cost_tier, round(mid[0], 6), round(mid[1], 6)))

    # 8. Emit CorridorRecords & bidirectional EdgeInputs (2-way fault blocking on shared corridor_id)
    corridors: List[CorridorRecord] = []
    road_edges: List[EdgeInput] = []
    seen_pairs: Set[Tuple[int, int, str]] = set()

    for seg_i, s in enumerate(final_segs):
        u_idx = node_idx_by_osm[s["u_osm"]]
        v_idx = node_idx_by_osm[s["v_osm"]]
        if u_idx == v_idx:
            continue
        slug = "".join(ch if ch.isalnum() else "_" for ch in s["name"])[:24].strip("_")
        cid = f"C_{seg_i}_{slug}"
        ui_mode = "bridge" if s["bridge"] else "road"
        tier = s["disruption_tier"]
        cut_pct = DISRUPT_TO_PCT[tier]
        static_caution = max(0, tier - 1) if tier >= 2 else 0
        if not s["step_free"]:
            fault_t = "blocked_stairs"
        elif ui_mode == "bridge":
            fault_t = "broken_bridge"
        elif tier > 0:
            fault_t = "waterlogging"
        elif not s["lit"]:
            fault_t = "dark_street"
        else:
            fault_t = "lane_cut"

        simp = s["simp_coords"]
        c_idx = len(corridors)
        corridors.append(
            CorridorRecord(
                corridor_idx=c_idx,
                corridor_id=cid,
                display_name=s["name"],
                ui_mode=ui_mode,
                lit=s["lit"],
                lit_source=s["lit_source"],
                step_free=s["step_free"],
                step_source=s["step_source"],
                disruption_tier=tier,
                cut_rank_pct=cut_pct,
                static_caution_tier=static_caution,
                repair_candidate=None,
                dynamic_gate_tag=None,
                default_fault_type=fault_t,
                geometry_geojson=json.dumps({"type": "LineString", "coordinates": simp}),
                start_node_idx=u_idx,
            )
        )

        t_fwd = max(0.02, round((s["length_m"] / 1000.0) / s["speed_fwd"] * 60.0, 2))
        t_rev = max(0.02, round((s["length_m"] / 1000.0) / s["speed_rev"] * 60.0, 2))
        if (u_idx, v_idx, cid) not in seen_pairs:
            seen_pairs.add((u_idx, v_idx, cid))
            road_edges.append(
                EdgeInput(
                    f"e_{seg_i}_F", cid, u_idx, v_idx, ui_mode, t_fwd, s["cap"],
                    s["lit"], s["step_free"], tier, cut_pct, static_caution, None, None,
                )
            )
        if s["allow_rev"] and (v_idx, u_idx, cid) not in seen_pairs:
            seen_pairs.add((v_idx, u_idx, cid))
            road_edges.append(
                EdgeInput(
                    f"e_{seg_i}_R", cid, v_idx, u_idx, ui_mode, t_rev, s["cap_rev"],
                    s["lit"], s["step_free"], tier, cut_pct, static_caution, None, None,
                )
            )

    # 9. Snap POIs & dry ward anchors strictly inside step_free=1 Largest SCC (prevents 0%-severity stair stubs)
    sf_adj: List[List[int]] = [[] for _ in range(len(road_nodes))]
    for e in road_edges:
        if e.step_free == 1:
            sf_adj[e.u_idx].append(e.v_idx)
    _, sf_scc_set = _tarjan_largest_scc(len(road_nodes), sf_adj)
    sf_road_nodes = [n for n in road_nodes if n.node_idx in sf_scc_set] or list(road_nodes)

    road_xy_m = _to_meters(np.array([[n.lon, n.lat] for n in sf_road_nodes], dtype=float), cos_lat)
    road_tree = cKDTree(road_xy_m)
    pois: List[PoiRecord] = []
    for p in osm_data["pois"]:
        _, pos = road_tree.query([p["lon"] * cos_lat * 111320.0, p["lat"] * 111320.0])
        snapped = sf_road_nodes[int(pos)]
        pois.append(
            PoiRecord(
                poi_id=p["poi_id"],
                poi_name=p["poi_name"],
                poi_type=p["poi_type"],
                node_idx=snapped.node_idx,
                er_capacity=p["er_capacity"],
                lon=p["lon"],
                lat=p["lat"],
            )
        )

    dry_node_set: Set[int] = (
        {e.u_idx for e in road_edges if e.disruption_tier == 0 and e.step_free == 1}
        & {e.v_idx for e in road_edges if e.disruption_tier == 0 and e.step_free == 1}
        & sf_scc_set
    )
    dry_road_nodes = [n for n in road_nodes if n.node_idx in dry_node_set] or sf_road_nodes

    cor_lit_lookup = {c.corridor_id: (c.lit, c.lit_source) for c in corridors}
    node_lit_votes: Dict[int, List[Tuple[int, str]]] = {}
    for e in road_edges:
        info = cor_lit_lookup.get(e.corridor_id, (e.lit, "highway_proxy"))
        node_lit_votes.setdefault(e.u_idx, []).append(info)
        node_lit_votes.setdefault(e.v_idx, []).append(info)
    road_lit_by_node: Dict[int, Tuple[int, str]] = {}
    for nidx, infos in node_lit_votes.items():
        lit_cnt = sum(1 for lv, _ in infos if lv == 1)
        is_lit = 1 if lit_cnt * 2 >= len(infos) else 0
        src = next((ls for lv, ls in infos if lv == is_lit), infos[0][1])
        road_lit_by_node[nidx] = (is_lit, src)

    return {
        "road_nodes": road_nodes,
        "dry_road_nodes": dry_road_nodes,
        "road_lit_by_node": road_lit_by_node,
        "corridors": corridors,
        "road_edges": road_edges,
        "repairs": repairs,
        "pois": pois,
        "scc_ratio_road": round(scc_sz / max(len(used_osm), 1), 4),
    }


def assign_rescue_bottleneck_repairs(
    nodes: Sequence[NodeRecord],
    wards: Sequence[Any],
    pois: Sequence[PoiRecord],
    corridors: List[CorridorRecord],
    edges: List[EdgeInput],
    fallback_repairs: Sequence[RepairRecord],
) -> Tuple[List[CorridorRecord], List[EdgeInput], List[RepairRecord]]:
    """
    Pick high-leverage road-only 0-1 min-cut flood repairs, a verified active DYNAMIC_5OF5_GATE
    on a dry major junction, plus step_free=0 decoy(s) for /planner prescreen pruning proof.
    """
    nn = len(nodes)
    cor_by_id = {c.corridor_id: c for c in corridors}
    rev_road: List[List[Tuple[int, int]]] = [[] for _ in range(nn)]
    rev_full: List[List[Tuple[int, int]]] = [[] for _ in range(nn)]
    node_nbrs: List[Set[int]] = [set() for _ in range(nn)]
    edge_u_v_by_cid: Dict[str, Tuple[int, int]] = {}
    max_cap_by_cid: Dict[str, float] = {}
    for idx, e in enumerate(edges):
        if e.solver_mode in ("road", "bridge"):
            rev_road[e.v_idx].append((e.u_idx, idx))
            node_nbrs[e.u_idx].add(e.v_idx)
            node_nbrs[e.v_idx].add(e.u_idx)
            edge_u_v_by_cid.setdefault(e.corridor_id, (e.u_idx, e.v_idx))
            if e.capacity > max_cap_by_cid.get(e.corridor_id, 0.0):
                max_cap_by_cid[e.corridor_id] = e.capacity
        if not e.solver_mode.startswith("bus_"):
            rev_full[e.v_idx].append((e.u_idx, idx))

    poi_groups: Dict[str, List[int]] = {"hospital": [], "school": [], "market": []}
    for p in pois:
        if p.poi_type in poi_groups:
            poi_groups[p.poi_type].append(p.node_idx)

    def eval_blocked_travel(blocked_cid: Optional[str], crisis_pct: float = 0.0) -> Tuple[float, Dict[str, int]]:
        hits: Dict[str, int] = {}
        total_t = 0.0
        total_cnt = 0
        for t_nodes in poi_groups.values():
            if not t_nodes:
                continue
            t_set = set(t_nodes)
            dist_loc = [math.inf] * nn
            nxt_loc = [-1] * nn
            pq_loc: List[Tuple[float, int]] = []
            for tn in t_nodes:
                dist_loc[tn] = 0.0
                pq_loc.append((0.0, tn))
            heapq.heapify(pq_loc)
            while pq_loc:
                d, v = heapq.heappop(pq_loc)
                if d > dist_loc[v]:
                    continue
                for u, eidx in rev_full[v]:
                    e = edges[eidx]
                    if not e.step_free or (blocked_cid and e.corridor_id == blocked_cid):
                        continue
                    if crisis_pct > 0.0 and e.cut_threshold_pct <= crisis_pct:
                        continue
                    nd = d + e.base_time_min
                    if nd < dist_loc[u]:
                        dist_loc[u] = nd
                        nxt_loc[u] = eidx
                        heapq.heappush(pq_loc, (nd, u))
            for w in wards:
                d_val = dist_loc[w.centroid_idx]
                total_t += d_val if math.isfinite(d_val) else 60.0
                total_cnt += 1
                if blocked_cid is None and crisis_pct == 0.0 and math.isfinite(d_val):
                    cur = w.centroid_idx
                    vis: Set[int] = set()
                    while cur not in t_set and cur not in vis and nxt_loc[cur] >= 0:
                        vis.add(cur)
                        e = edges[nxt_loc[cur]]
                        hits[e.corridor_id] = hits.get(e.corridor_id, 0) + 1
                        cur = e.v_idx
        return total_t / max(total_cnt, 1), hits

    _, base_hits = eval_blocked_travel(None, 0.0)

    # Compute road-only 0-1 min-cut rescue bundles FIRST (never masked by GTFS)
    bundles: List[Tuple[float, Tuple[str, ...]]] = []
    for p_type, t_nodes in poi_groups.items():
        if not t_nodes:
            continue
        t_set = set(t_nodes)
        dist_mc: List[Tuple[float, float]] = [(math.inf, math.inf)] * nn
        nxt_mc = [-1] * nn
        pq_mc: List[Tuple[float, float, int]] = []
        for tn in t_nodes:
            dist_mc[tn] = (0.0, 0.0)
            pq_mc.append((0.0, 0.0, tn))
        heapq.heapify(pq_mc)
        while pq_mc:
            cuts, tm, v = heapq.heappop(pq_mc)
            if (cuts, tm) > dist_mc[v]:
                continue
            for u, eidx in rev_road[v]:
                e = edges[eidx]
                if not e.step_free:
                    continue
                nc = (cuts + (1.0 if e.disruption_tier > 0 else 0.0), tm + e.base_time_min)
                if nc < dist_mc[u]:
                    dist_mc[u] = nc
                    nxt_mc[u] = eidx
                    heapq.heappush(pq_mc, (nc[0], nc[1], u))

        for w in wards:
            c_need, _ = dist_mc[w.centroid_idx]
            if not math.isfinite(c_need) or c_need <= 0.0:
                continue
            cut_cids: List[str] = []
            cur = w.centroid_idx
            vis: Set[int] = set()
            while cur not in t_set and cur not in vis and nxt_mc[cur] >= 0:
                vis.add(cur)
                e = edges[nxt_mc[cur]]
                if e.disruption_tier > 0 and e.corridor_id not in cut_cids:
                    cut_cids.append(e.corridor_id)
                cur = e.v_idx
            if cut_cids and len(cut_cids) <= 6:
                named_ok = any("Corridor" not in cor_by_id[c].display_name for c in cut_cids)
                max_tier = max(cor_by_id[c].disruption_tier for c in cut_cids)
                max_cap = max(max_cap_by_cid.get(c, 0.0) for c in cut_cids)
                bridge_bonus = 1.5 if any(cor_by_id[c].ui_mode == "bridge" for c in cut_cids) else 1.0
                name_bonus = 4.0 if named_ok else 0.15
                art_bonus = 1.0 + min(max_cap, 2000.0) / 2000.0
                score = (w.peak_demand * bridge_bonus * name_bonus * art_bonus * (1.0 + 0.15 * max_tier)) / (len(cut_cids) ** 1.4)
                bundles.append((score, tuple(cut_cids)))

    bundle_scores: Dict[Tuple[str, ...], float] = {}
    for sc, cids in bundles:
        key = tuple(sorted(set(cids)))
        bundle_scores[key] = bundle_scores.get(key, 0.0) + sc
    ranked_bundles = sorted(bundle_scores.items(), key=lambda x: (-x[1], len(x[0]), x[0]))

    repairs_out: List[RepairRecord] = []
    cid_to_rep: Dict[str, str] = {}
    seen_slugs: Set[str] = set()
    seen_display_names: Dict[str, int] = {}

    def _cor_mid(cid: str) -> Tuple[float, float]:
        coords = json.loads(cor_by_id[cid].geometry_geojson)["coordinates"]
        return _polyline_midpoint(coords)

    def _add_repair(cids_tup: Tuple[str, ...], force_cost: Optional[str] = None, suffix_tag: str = "") -> None:
        primary_cid = max(
            cids_tup,
            key=lambda c: (
                0 if "Corridor" in cor_by_id[c].display_name else 1,
                1 if cor_by_id[c].ui_mode == "bridge" else 0,
                cor_by_id[c].disruption_tier,
                max_cap_by_cid.get(c, 0.0),
                base_hits.get(c, 0),
            ),
        )
        c_rec = cor_by_id[primary_cid]
        raw_name = c_rec.display_name
        if raw_name in seen_display_names:
            seen_display_names[raw_name] += 1
            disp_name = f"{raw_name} #{seen_display_names[raw_name]}"
        else:
            seen_display_names[raw_name] = 1
            disp_name = raw_name

        if suffix_tag:
            max_stem = max(1, 24 - len(suffix_tag) - 1)
            stem = "".join(ch if ch.isalnum() else "_" for ch in raw_name)[:max_stem].strip("_") or "Arterial"
            slug = f"{stem}_{suffix_tag}"
        else:
            slug = "".join(ch if ch.isalnum() else "_" for ch in raw_name)[:20].strip("_") or "Arterial"
        base_slug = slug
        n_suf = 2
        while slug in seen_slugs:
            suf = f"_{n_suf}"
            if suffix_tag and base_slug.endswith(f"_{suffix_tag}"):
                stem = base_slug[: -(len(suffix_tag) + 1)][: max(1, 24 - len(suffix_tag) - 1 - len(suf))].strip("_") or "Arterial"
                slug = f"{stem}{suf}_{suffix_tag}"
            else:
                slug = f"{base_slug[: max(1, 24 - len(suf))]}{suf}"
            n_suf += 1
        seen_slugs.add(slug)

        r_idx = len(repairs_out) + 1
        rep_id = f"B{r_idx}_{slug}"
        mx, my = _cor_mid(primary_cid)
        cost_tier = force_cost or ("HIGH" if c_rec.ui_mode == "bridge" or len(cids_tup) >= 3 else ("MEDIUM" if len(cids_tup) == 2 else "LOW"))
        repairs_out.append(RepairRecord(r_idx, rep_id, disp_name, primary_cid, cost_tier, round(mx, 6), round(my, 6)))
        for cid in cids_tup:
            cid_to_rep[cid] = rep_id

    for cids_tup, _ in ranked_bundles:
        if len(repairs_out) >= 7:
            break
        if any(cid in cid_to_rep for cid in cids_tup):
            continue
        _add_repair(cids_tup)

    # Exclude any corridor touching an endpoint of a tier > 0 repair corridor (prevents series deadlock)
    tier_pos_repair_nodes: Set[int] = set()
    for cid in cid_to_rep:
        c_obj = cor_by_id.get(cid)
        if c_obj and c_obj.disruption_tier > 0:
            uv_r = edge_u_v_by_cid.get(cid)
            if uv_r:
                tier_pos_repair_nodes.add(uv_r[0])
                tier_pos_repair_nodes.add(uv_r[1])

    # Pick verified DYNAMIC_5OF5_GATE on a dry, lit, step-free, degree>=3 arterial junction
    gate_cands = []
    for c in corridors:
        if c.ui_mode not in ("road", "bridge") or c.disruption_tier != 0 or c.static_caution_tier != 0:
            continue
        if c.corridor_id in cid_to_rep:
            continue
        if not c.lit or not c.step_free:
            continue
        uv = edge_u_v_by_cid.get(c.corridor_id)
        if not uv:
            continue
        if uv[0] in tier_pos_repair_nodes or uv[1] in tier_pos_repair_nodes:
            continue
        if len(node_nbrs[uv[0]]) < 3 or len(node_nbrs[uv[1]]) < 3:
            continue
        h = base_hits.get(c.corridor_id, 0)
        if h >= 2:
            is_named = 0 if "Corridor" in c.display_name else 1
            gate_cands.append((is_named, h, max_cap_by_cid.get(c.corridor_id, 0.0), c.corridor_id))
    gate_cands.sort(key=lambda x: (-x[0], -x[1], -x[2], x[3]))

    # Test sensitivity across ALL crisis tiers (0.0%, 10.3%, 27.6%, 44.8%)
    test_tiers = (0.0, 10.3, 27.6, 44.8)
    tier_bases = {tp: eval_blocked_travel(None, tp)[0] for tp in test_tiers}

    gate_cid: Optional[str] = None
    best_min_delta = -math.inf
    for _, _, _, cand_cid in gate_cands[:25]:
        min_delta = math.inf
        for tp in test_tiers:
            t_blk, _ = eval_blocked_travel(cand_cid, tp)
            delta = t_blk - tier_bases[tp]
            if delta < min_delta:
                min_delta = delta
        if min_delta > best_min_delta:
            best_min_delta = min_delta
            gate_cid = cand_cid
        if min_delta >= 0.40:
            break

    if gate_cid and gate_cid not in cid_to_rep:
        _add_repair((gate_cid,), force_cost="LOW", suffix_tag="5of5")

    step0_cands = [
        c for c in corridors
        if c.ui_mode in ("road", "bridge") and c.step_free == 0 and c.corridor_id not in cid_to_rep
    ]
    step0_cands.sort(
        key=lambda c: (
            0 if "Corridor" not in c.display_name else 1,
            -c.disruption_tier,
            -base_hits.get(c.corridor_id, 0),
            c.corridor_id,
        )
    )
    for sc_cor in step0_cands[:2]:
        if len(repairs_out) >= 10:
            break
        _add_repair((sc_cor.corridor_id,), force_cost="HIGH")

    if len(repairs_out) < 4:
        for fb in fallback_repairs:
            if len(repairs_out) >= 6:
                break
            if fb.primary_corridor not in cid_to_rep:
                _add_repair((fb.primary_corridor,), force_cost=fb.est_cost_tier)

    new_corridors = [
        CorridorRecord(
            c.corridor_idx, c.corridor_id, c.display_name, c.ui_mode, c.lit, c.lit_source,
            c.step_free, c.step_source, c.disruption_tier, c.cut_rank_pct, c.static_caution_tier,
            cid_to_rep.get(c.corridor_id),
            "DYNAMIC_5OF5_GATE" if c.corridor_id == gate_cid else None,
            "waterlogging" if c.corridor_id == gate_cid else c.default_fault_type,
            c.geometry_geojson, c.start_node_idx,
        )
        for c in corridors
    ]
    new_edges = [
        EdgeInput(
            e.eid, e.corridor_id, e.u_idx, e.v_idx, e.solver_mode, e.base_time_min,
            e.capacity, e.lit, e.step_free, e.disruption_tier, e.cut_threshold_pct,
            e.static_caution, cid_to_rep.get(e.corridor_id),
            "DYNAMIC_5OF5_GATE" if e.corridor_id == gate_cid else None,
        )
        for e in edges
    ]
    return new_corridors, new_edges, repairs_out
