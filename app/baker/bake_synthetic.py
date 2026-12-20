"""Bake pilot_sim.py controlled synthetic 6-ward network into SQLite + PRCSR001 CSR + GeoJSON."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Set, Tuple

from db_schema import (
    CorridorRecord,
    EdgeInput,
    NodeRecord,
    PoiRecord,
    RepairRecord,
    WardRecord,
    write_city_bundle,
)
from precompute_sweeps import compute_city_preset_sweeps

DISRUPT_TO_PCT = {0: 999.0, 1: 10.3, 2: 27.6, 3: 44.8}
SEVERITY_TIERS = [(0, 0.0, "CLEAR"), (1, 10.3, "CAUTION"), (2, 27.6, "EDGE_BLOCK"), (3, 44.8, "EDGE_BLOCK")]

WARD_SPECS = [
    ("W1", "North-West Ward", 74.222, 16.712, 18000, 460.0),
    ("W2", "North-East Ward", 74.258, 16.712, 22000, 520.0),
    ("W3", "Riverfront Low-Ward", 74.222, 16.704, 15000, 400.0),
    ("W4", "Central Market Ward", 74.240, 16.693, 20000, 380.0),
    ("W5", "South-West Hill Ward", 74.222, 16.692, 16000, 360.0),
    ("W6", "South-East Outer Ward", 74.258, 16.690, 19000, 440.0),
]

POI_SPECS = [
    ("H1_Central_ER", "Central Trauma & 108 ER", "hospital", 74.242, 16.695, 120),
    ("H2_East_Clinic", "East Riverfront Clinic", "hospital", 74.256, 16.707, 60),
    ("S1_Central_High", "Central High School", "school", 74.226, 16.696, 0),
    ("S2_North_Academy", "North Bank Academy", "school", 74.230, 16.713, 0),
    ("M1_East_Wholesale", "East Wholesale Grain Market", "market", 74.254, 16.695, 0),
    ("M2_SouthEast_Mkt", "South-East Community Market", "market", 74.260, 16.687, 0),
]

HUB_SPECS = [
    ("N_Hub_W", 74.2320, 16.7080),
    ("N_Hub_E", 74.2480, 16.7080),
    ("S_Hub_W", 74.2240, 16.6980),
    ("S_Hub_C", 74.2400, 16.6980),
    ("S_Hub_E", 74.2500, 16.6980),
]

GTFS_A_STOPS = [
    ("GTFS_A@W1", "W1"),
    ("GTFS_A@NW", "N_Hub_W"),
    ("GTFS_A@W3", "W3"),
    ("GTFS_A@SC", "S_Hub_C"),
]

GTFS_B_STOPS = [
    ("GTFS_B@W2", "W2"),
    ("GTFS_B@SE", "S_Hub_E"),
    ("GTFS_B@SC", "S_Hub_C"),
    ("GTFS_B@W5", "W5"),
]

BUS_STOPS = [
    ("BUS@W1", "W1"),
    ("BUS@W2", "W2"),
    ("BUS@W3", "W3"),
    ("BUS@SE", "S_Hub_E"),
    ("BUS@SC", "S_Hub_C"),
    ("BUS@W5", "W5"),
]

REPAIR_SPECS = [
    (1, "B4_SouthEast_Culvert", "B4 South-East Culvert", "S10_SE_Culvert", "MEDIUM"),
    (2, "L_North_Trunk_Arterial", "North Trunk Arterial", "N5_Trunk_Lit", "MEDIUM"),
    (3, "L_East_Hospital_Link", "East Hospital Link", "N8_East_Clinic", "LOW"),
    (4, "B1_Central_Bridge", "B1 Central Bridge", "B1_Central_Bridge", "HIGH"),
    (5, "B3_Old_Low_Bridge", "B3 Old Low Bridge", "B3_Old_Low_Bridge", "HIGH"),
    (6, "L_SouthWest_Feeder", "South-West Feeder Link", "S3_SW_Center", "LOW"),
    (7, "L_South_Underpass_5of5", "South Underpass (5-Confirm)", "S8_South_Underpass", "LOW"),
]

PARALLEL_OFFSETS = {
    "N2_W1_W3_Dark": 0.0007,
    "N3_W1_W3_Lit": -0.0007,
    "N5_Trunk_Lit": 0.0007,
    "N6_Stepped_Overpass": -0.0007,
    "S8_South_Underpass": 0.0007,
    "S9_Dark_Bypass": -0.0007,
}


def load_pilot_module(pilot_path: Path):
    """Dynamically load pilot_sim.py without duplicating solver code."""
    spec = importlib.util.spec_from_file_location("pilot_sim", str(pilot_path))
    if spec is None or spec.loader is None:
        raise ImportError(f"Unable to load pilot_sim.py from {pilot_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["pilot_sim"] = mod
    spec.loader.exec_module(mod)
    return mod


def _ward_polygon(lon: float, lat: float, dlon: float = 0.0045, dlat: float = 0.0038) -> str:
    ring = [
        [round(lon - dlon, 6), round(lat - dlat, 6)],
        [round(lon + dlon, 6), round(lat - dlat, 6)],
        [round(lon + dlon, 6), round(lat + dlat, 6)],
        [round(lon - dlon, 6), round(lat + dlat, 6)],
        [round(lon - dlon, 6), round(lat - dlat, 6)],
    ]
    return json.dumps({"type": "Polygon", "coordinates": [ring]})


def _corridor_linestring(
    corridor_id: str,
    u_xy: Tuple[float, float],
    v_xy: Tuple[float, float],
) -> Tuple[str, Tuple[float, float]]:
    offset = PARALLEL_OFFSETS.get(corridor_id, 0.0)
    mx = (u_xy[0] + v_xy[0]) / 2.0
    my = (u_xy[1] + v_xy[1]) / 2.0
    if offset != 0.0:
        dx = v_xy[0] - u_xy[0]
        dy = v_xy[1] - u_xy[1]
        norm = (dx * dx + dy * dy) ** 0.5 or 1.0
        mx += (-dy / norm) * offset
        my += (dx / norm) * offset
        coords = [
            [round(u_xy[0], 6), round(u_xy[1], 6)],
            [round(mx, 6), round(my, 6)],
            [round(v_xy[0], 6), round(v_xy[1], 6)],
        ]
    else:
        coords = [[round(u_xy[0], 6), round(u_xy[1], 6)], [round(v_xy[0], 6), round(v_xy[1], 6)]]
    return json.dumps({"type": "LineString", "coordinates": coords}), (round(mx, 6), round(my, 6))


def _ui_mode(solver_mode: str) -> str:
    if solver_mode == "bridge":
        return "bridge"
    if solver_mode.startswith(("gtfs_", "bus_")):
        return "bus"
    return "road"


def _fault_type(corridor_id: str, ui_mode: str, lit: bool, step_free: bool) -> str:
    if ui_mode == "bridge":
        return "broken_bridge"
    if corridor_id in ("S8_South_Underpass", "S10_SE_Culvert"):
        return "waterlogging"
    if not step_free:
        return "blocked_stairs"
    if not lit:
        return "dark_street"
    return "lane_cut"


def _display_name(corridor_id: str) -> str:
    return corridor_id.replace("_", " ")


def build_nodes_and_wards() -> Tuple[List[NodeRecord], List[WardRecord], List[PoiRecord], Dict[str, NodeRecord]]:
    nodes: List[NodeRecord] = []
    wards: List[WardRecord] = []
    pois: List[PoiRecord] = []
    by_id: Dict[str, NodeRecord] = {}

    def add_node(node_id: str, node_type: str, lon: float, lat: float) -> NodeRecord:
        rec = NodeRecord(len(nodes), node_id, node_type, round(lon, 6), round(lat, 6))
        nodes.append(rec)
        by_id[node_id] = rec
        return rec

    for wid, wname, lon, lat, pop, demand in WARD_SPECS:
        n = add_node(wid, "ward", lon, lat)
        wards.append(WardRecord(wid, wname, n.node_idx, pop, demand, _ward_polygon(lon, lat)))

    for pid, pname, ptype, lon, lat, er_cap in POI_SPECS:
        n = add_node(pid, "poi", lon, lat)
        pois.append(PoiRecord(pid, pname, ptype, n.node_idx, er_cap, n.lon, n.lat))

    for hid, lon, lat in HUB_SPECS:
        add_node(hid, "hub", lon, lat)

    for stop_id, parent_id in GTFS_A_STOPS:
        p = by_id[parent_id]
        add_node(stop_id, "gtfs_stop", p.lon + 0.0005, p.lat + 0.0004)

    for stop_id, parent_id in GTFS_B_STOPS:
        p = by_id[parent_id]
        add_node(stop_id, "gtfs_stop", p.lon + 0.0005, p.lat - 0.0004)

    for stop_id, parent_id in BUS_STOPS:
        p = by_id[parent_id]
        add_node(stop_id, "bus_stop", p.lon - 0.0005, p.lat - 0.0004)

    return nodes, wards, pois, by_id


def compute_preset_sweeps(pilot_mod, wards, pois, adj, raw_edges) -> List[Dict[str, Any]]:
    """Populate preset_sweeps summary KPIs across canonical policy, transit, crowding & Top-3 repair sweeps."""
    rows: List[Dict[str, Any]] = []
    seen_keys: Set[str] = set()

    policy_map = [
        ("combined", "combined", 1),
        ("safe_lit", "safe_lit", 1),
        ("step_free", "step_free", 1),
        ("fastest_msa", "fastest", 1),
        ("naive_gps", "fastest", 0),
    ]
    gtfs_map = [
        ("full_gtfs", "full_gtfs"),
        ("osm_bus_fallback", "osm_bus_fallback"),
        ("road_only", "none"),
    ]

    for tier, sev_pct, s8_status in SEVERITY_TIERS:
        top3_repairs = ["none"]
        if tier > 0:
            roi, _ = pilot_mod.rank_bridge_and_link_roi(wards, pois, adj, raw_edges, tier, s8_status)
            top3_repairs.extend(r["candidate"] for r in roi)

        for gtfs_slug, pilot_gtfs in gtfs_map:
            for mode_slug, pilot_policy, default_caution in policy_map:
                if mode_slug == "naive_gps" and gtfs_slug != "road_only":
                    continue
                crowd_choices = [0] if mode_slug == "naive_gps" else [1, 0]
                for use_crowd in crowd_choices:
                    repairs_for_cfg = ["none"] if (mode_slug == "naive_gps" or tier == 0 or use_crowd == 0) else top3_repairs
                    for rep_id in repairs_for_cfg:
                        if rep_id != "none" and not (mode_slug == "combined" and gtfs_slug == "full_gtfs"):
                            continue
                        use_caution = 0 if mode_slug == "naive_gps" else default_caution
                        restored = set() if rep_id == "none" else {rep_id}
                        res = pilot_mod.evaluate_policy(
                            wards,
                            pois,
                            adj,
                            severity_tier=tier,
                            gtfs_mode=pilot_gtfs,
                            mode_policy=pilot_policy,
                            use_crowding=bool(use_crowd),
                            use_caution=bool(use_caution),
                            s8_gate_status=s8_status,
                            restored=restored,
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


def update_cities_manifest(data_root: Path, corridor_count: int) -> Path:
    manifest_path = data_root / "cities_manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"default_city": "synthetic_pilot", "cities": []}
    manifest["default_city"] = manifest.get("default_city") or "synthetic_pilot"
    entry = {
        "city_id": "synthetic_pilot",
        "display_name": "Synthetic 6-Ward Pilot",
        "center": [74.2400, 16.7010],
        "zoom": 13.4,
        "has_full_gtfs": True,
        "has_pmtiles": False,
        "corridor_count": corridor_count,
        "sqlite_path": "synthetic_pilot/city_graph.sqlite",
        "csr_path": "synthetic_pilot/city_csr.bin",
        "geojson_path": "synthetic_pilot/base_map.geojson",
    }
    cities = [c for c in manifest.get("cities", []) if c.get("city_id") != "synthetic_pilot"]
    cities.insert(0, entry)
    manifest["cities"] = cities
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest_path


def bake_synthetic(pilot_path: Path, data_root: Path) -> Path:
    pilot_mod = load_pilot_module(pilot_path)
    p_wards, p_pois, p_edges = pilot_mod.build_synthetic_corridor()
    adj = pilot_mod.build_adj(p_edges)

    nodes, wards, pois, node_by_id = build_nodes_and_wards()

    # Preserve deterministic corridor insertion order from pilot_sim.py
    corridor_first_edge: Dict[str, Any] = {}
    for e in p_edges:
        corridor_first_edge.setdefault(e.corridor_id, e)

    corridors: List[CorridorRecord] = []
    corridor_midpoints: Dict[str, Tuple[float, float]] = {}
    for idx, (cid, rep_edge) in enumerate(corridor_first_edge.items()):
        u_node = node_by_id[rep_edge.u]
        v_node = node_by_id[rep_edge.v]
        geom_json, mid_xy = _corridor_linestring(cid, (u_node.lon, u_node.lat), (v_node.lon, v_node.lat))
        corridor_midpoints[cid] = mid_xy
        ui_mode = _ui_mode(rep_edge.mode)
        is_transit = cid.startswith(("GTFS_", "BUS_"))
        corridors.append(
            CorridorRecord(
                corridor_idx=idx,
                corridor_id=cid,
                display_name=_display_name(cid),
                ui_mode=ui_mode,
                lit=1 if rep_edge.lit else 0,
                lit_source="assumed_transit" if is_transit else "osm_tag",
                step_free=1 if rep_edge.step_free else 0,
                step_source="assumed_transit" if is_transit else "osm_tag",
                disruption_tier=rep_edge.disruption_tier,
                cut_rank_pct=DISRUPT_TO_PCT[rep_edge.disruption_tier],
                static_caution_tier=rep_edge.static_caution_tier,
                repair_candidate=rep_edge.repair_candidate,
                dynamic_gate_tag=rep_edge.dynamic_gate_tag,
                default_fault_type=_fault_type(cid, ui_mode, rep_edge.lit, rep_edge.step_free),
                geometry_geojson=geom_json,
                start_node_idx=u_node.node_idx,
            )
        )

    repairs: List[RepairRecord] = []
    for r_idx, rep_id, rep_name, primary_cid, cost_tier in REPAIR_SPECS:
        mx, my = corridor_midpoints[primary_cid]
        repairs.append(RepairRecord(r_idx, rep_id, rep_name, primary_cid, cost_tier, mx, my))

    edge_inputs: List[EdgeInput] = []
    for e in p_edges:
        edge_inputs.append(
            EdgeInput(
                eid=e.eid,
                corridor_id=e.corridor_id,
                u_idx=node_by_id[e.u].node_idx,
                v_idx=node_by_id[e.v].node_idx,
                solver_mode=e.mode,
                base_time_min=float(e.base_time),
                capacity=float(e.capacity),
                lit=1 if e.lit else 0,
                step_free=1 if e.step_free else 0,
                disruption_tier=int(e.disruption_tier),
                cut_threshold_pct=DISRUPT_TO_PCT[e.disruption_tier],
                static_caution=int(e.static_caution_tier),
                repair_id=e.repair_candidate,
                dynamic_gate=e.dynamic_gate_tag,
            )
        )

    sorted_edges = sorted(edge_inputs, key=lambda e: (e.u_idx, e.v_idx, e.eid))
    preset_sweeps = compute_city_preset_sweeps(len(nodes), wards, pois, repairs, sorted_edges)

    city_meta = {
        "city_id": "synthetic_pilot",
        "display_name": "Synthetic 6-Ward Pilot",
        "bbox": [74.215, 16.684, 74.265, 16.718],
        "center_lon": 74.2400,
        "center_lat": 16.7010,
        "default_zoom": 13.4,
        "baked_at_iso": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "largest_scc_ratio": 1.0,
        "dead_corridors": 0,
        "has_full_gtfs": 1,
        "raw_edge_count": len(edge_inputs),
        "lit_osm_pct": 100.0,
        "step_osm_pct": 100.0,
    }

    city_dir = data_root / "synthetic_pilot"
    write_city_bundle(
        city_dir=city_dir,
        city_meta=city_meta,
        nodes=nodes,
        wards=wards,
        pois=pois,
        corridors=corridors,
        repairs=repairs,
        edges=edge_inputs,
        preset_sweeps=preset_sweeps,
    )
    update_cities_manifest(data_root, len(corridors))
    return city_dir


def _default_pilot_path() -> Path:
    candidates = [
        Path(__file__).resolve().parents[2] / "pilot_sim.py",
        Path(__file__).resolve().parent / "pilot_sim.py",
        Path(r"D:\mesh_workspace\incoming\PathRakshak\pilot_sim.py"),
    ]
    for p in candidates:
        if p.exists():
            return p
    return candidates[0]


def main() -> None:
    parser = argparse.ArgumentParser(description="Bake Path Rakshak synthetic_pilot dataset.")
    parser.add_argument(
        "--pilot-path",
        type=Path,
        default=_default_pilot_path(),
    )
    parser.add_argument(
        "--data-root",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data",
    )
    args = parser.parse_args()
    city_dir = bake_synthetic(args.pilot_path, args.data_root)
    print(f"[+] Baked synthetic_pilot -> {city_dir}")


if __name__ == "__main__":
    main()
