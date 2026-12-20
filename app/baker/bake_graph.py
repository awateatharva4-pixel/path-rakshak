"""Master CLI entrypoint for baking real cities (e.g., Bengaluru) into SQLite + CSR + GeoJSON."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import List, Tuple

import numpy as np

from corridor_grouper import assign_rescue_bottleneck_repairs, build_road_corridors
from db_schema import WardRecord, feed_group_for_mode, write_city_bundle
from gtfs_loader import build_transit_layers
from osm_extractor import extract_osm_data
from precompute_sweeps import compute_city_preset_sweeps
from validate_bake import _tarjan_largest_scc, validate_city
from ward_generator import build_clustered_wards


def update_manifest_entry(
    data_root: Path,
    city_id: str,
    cfg: dict,
    corridor_count: int,
) -> Path:
    manifest_path = data_root / "cities_manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"default_city": "synthetic_pilot", "cities": []}

    entry = {
        "city_id": city_id,
        "display_name": cfg["display_name"],
        "center": cfg["center"],
        "zoom": cfg["zoom"],
        "has_full_gtfs": bool(cfg.get("has_full_gtfs", True)),
        "has_pmtiles": bool(cfg.get("has_pmtiles", False)),
        "corridor_count": corridor_count,
        "sqlite_path": f"{city_id}/city_graph.sqlite",
        "csr_path": f"{city_id}/city_csr.bin",
        "geojson_path": f"{city_id}/base_map.geojson",
    }
    if entry["has_pmtiles"]:
        entry["pmtiles_path"] = f"{city_id}/basemap.pmtiles"
    cities = [c for c in manifest.get("cities", []) if c.get("city_id") != city_id]
    cities.append(entry)
    manifest["cities"] = cities
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest_path


def bake_city(
    city_id: str,
    raw_dir: Path,
    data_root: Path,
    config_path: Path,
    ward_clusters_override: int | None = None,
    cfg_override: dict | None = None,
    gtfs_paths: list[Path] | None = None,
    wards_override: Path | None = None,
    pois_override: Path | None = None,
) -> Path:
    if cfg_override is not None:
        cfg = cfg_override
    else:
        cfg_all = json.loads(config_path.read_text(encoding="utf-8"))
        if city_id not in cfg_all["cities"]:
            raise KeyError(f"Unknown city_id '{city_id}' in {config_path}")
        cfg = cfg_all["cities"][city_id]
    bbox = tuple(float(x) for x in cfg["bbox"])  # (min_lon, min_lat, max_lon, max_lat)

    print(f"[1/6] Extracting OSM backbone, POIs, waterways & bus meta for {city_id}...")
    osm_data = extract_osm_data(raw_dir, bbox, max_nodes_budget=int(cfg.get("max_nodes", 12000)))
    if pois_override and pois_override.exists():
        import csv
        ext_pois = []
        if pois_override.suffix.lower() == ".csv":
            with pois_override.open(encoding="utf-8-sig") as fp:
                for i, row in enumerate(csv.DictReader(fp), start=1):
                    pt = (row.get("poi_type") or row.get("type") or "hospital").strip().lower()
                    nm = (row.get("poi_name") or row.get("name") or f"POI {i}").strip()
                    ext_pois.append({
                        "poi_id": row.get("poi_id") or f"{pt[0].upper()}{i}_{''.join(c if c.isalnum() else '_' for c in nm)[:20]}",
                        "poi_name": nm,
                        "poi_type": pt,
                        "lon": float(row["lon"]),
                        "lat": float(row["lat"]),
                        "er_capacity": int(row.get("er_capacity") or (100 if pt == "hospital" else 0)),
                    })
        elif pois_override.suffix.lower() in (".geojson", ".json"):
            gj = json.loads(pois_override.read_text(encoding="utf-8"))
            for i, feat in enumerate(gj.get("features", []), start=1):
                c = (feat.get("geometry") or {}).get("coordinates") or []
                if len(c) >= 2:
                    pr = feat.get("properties") or {}
                    pt = str(pr.get("poi_type") or pr.get("type") or "hospital").lower()
                    nm = str(pr.get("poi_name") or pr.get("name") or f"POI {i}")
                    ext_pois.append({
                        "poi_id": pr.get("poi_id") or f"{pt[0].upper()}{i}_{''.join(ch if ch.isalnum() else '_' for ch in nm)[:20]}",
                        "poi_name": nm,
                        "poi_type": pt,
                        "lon": float(c[0]),
                        "lat": float(c[1]),
                        "er_capacity": int(pr.get("er_capacity") or (100 if pt == "hospital" else 0)),
                    })
        if ext_pois:
            osm_data["pois"] = ext_pois

    print(
        f"      Kept {len(osm_data['kept_ways'])} OSM ways | raw_edges={osm_data['raw_edge_count']} "
        f"| lit_osm_pct={osm_data['lit_osm_pct']}% | POIs={len(osm_data['pois'])}"
    )

    print("[2/6] Grouping corridors, fusing K-GIS streetlights & flood tiers, contracting...")
    road_res = build_road_corridors(osm_data, raw_dir, bbox, max_nodes=int(cfg.get("max_nodes", 12000)))
    road_nodes = road_res["road_nodes"]
    dry_road_nodes = road_res["dry_road_nodes"]
    road_lit_by_node = road_res["road_lit_by_node"]
    corridors = road_res["corridors"]
    road_edges = road_res["road_edges"]
    repairs = road_res["repairs"]
    pois = road_res["pois"]
    print(
        f"      Contracted road SCC: {len(road_nodes)} nodes ({len(dry_road_nodes)} dry), {len(corridors)} corridors, "
        f"{len(road_edges)} directed road edges, {len(repairs)} repair candidates"
    )

    print("[3/6] Clustering GBA wards into granular demand zones & snapping centroids...")
    wards_file = wards_override if (wards_override and wards_override.exists()) else (raw_dir / "wards_bengaluru_gba.geojson")
    if not wards_file.exists():
        wards_file = next(raw_dir.glob("*wards*.geojson"), None)
    scc_xy = np.array([[n.lon, n.lat] for n in dry_road_nodes], dtype=float)
    scc_indices = [n.node_idx for n in dry_road_nodes]
    nbrs_by_node: dict[int, set[int]] = {}
    for e in road_edges:
        if e.step_free == 1 and e.u_idx != e.v_idx:
            nbrs_by_node.setdefault(e.u_idx, set()).add(e.v_idx)
            nbrs_by_node.setdefault(e.v_idx, set()).add(e.u_idx)
    road_node_degrees = {idx: len(nbrs) for idx, nbrs in nbrs_by_node.items()}
    ward_dicts = build_clustered_wards(
        wards_file,
        bbox,
        scc_xy,
        scc_indices,
        n_clusters=ward_clusters_override or int(cfg.get("ward_clusters", 24)),
        excluded_node_indices=[p.node_idx for p in pois],
        node_degrees=road_node_degrees,
    )
    wards = [
        WardRecord(
            ward_id=w["ward_id"],
            ward_name=w["ward_name"],
            centroid_idx=w["centroid_idx"],
            population=w["population"],
            peak_demand=w["peak_demand"],
            polygon_geojson=w["polygon_geojson"],
        )
        for w in ward_dicts
    ]
    print(f"      Generated {len(wards)} clustered demand zones")

    print("[4/6] Loading Peak-Window GTFS (08:00-11:00 & 18:00-21:00) + OSM fallback...")
    gtfs_inputs: List[Tuple[Path, str]] = []
    if gtfs_paths:
        for i, zp in enumerate(gtfs_paths):
            if zp and zp.exists():
                gtfs_inputs.append((zp, f"GTFS{i if i else ''}"))
    else:
        for idx, zp in enumerate(sorted(raw_dir.glob("*.zip"))):
            stem = zp.stem.upper()
            prefix = "METRO" if "METRO" in stem else ("BMTC" if "BMTC" in stem else f"GTFS{idx if idx else ''}")
            gtfs_inputs.append((zp, prefix))

    t_nodes, t_corridors, t_edges = build_transit_layers(
        gtfs_inputs,
        bbox,
        osm_data["osm_bus_stops"],
        road_nodes,
        next_node_idx=len(road_nodes),
        next_corridor_idx=len(corridors),
        preferred_snap_nodes=dry_road_nodes,
        osm_bus_routes=osm_data["osm_bus_routes"],
        road_lit_by_node=road_lit_by_node,
    )
    all_nodes = road_nodes + t_nodes
    all_corridors = corridors + t_corridors
    all_edges = road_edges + t_edges
    all_corridors, all_edges, repairs = assign_rescue_bottleneck_repairs(
        all_nodes, wards, pois, all_corridors, all_edges, repairs
    )
    sorted_edges = sorted(all_edges, key=lambda e: (e.u_idx, e.v_idx, e.eid))
    print(
        f"      Added {len(t_nodes)} transit nodes, {len(t_corridors)} transit corridors, "
        f"{len(t_edges)} transit edges (Total: {len(all_nodes)} nodes, {len(sorted_edges)} edges, {len(repairs)} rescue-ranked repairs)",
        flush=True,
    )

    print("[5/6] Precomputing Reverse-POI MSA preset_sweeps (lightweight KPI mode)...")
    preset_sweeps = compute_city_preset_sweeps(len(all_nodes), wards, pois, repairs, sorted_edges)
    print(f"      Precomputed {len(preset_sweeps)} preset_sweeps rows")

    print("[6/6] Writing SQLite + PRCSR001 CSR + base_map.geojson & validating...")
    skip_group = 2 if cfg.get("has_full_gtfs", True) else -1
    adj_active: List[List[int]] = [[] for _ in range(len(all_nodes))]
    active_nodes = set()
    for e in sorted_edges:
        if feed_group_for_mode(e.solver_mode) == skip_group:
            continue
        adj_active[e.u_idx].append(e.v_idx)
        active_nodes.add(e.u_idx)
        active_nodes.add(e.v_idx)
    scc_sz, _ = _tarjan_largest_scc(len(all_nodes), adj_active)
    true_scc_ratio = round(scc_sz / max(len(active_nodes), 1), 6)

    city_meta = {
        "city_id": city_id,
        "display_name": cfg["display_name"],
        "bbox": list(bbox),
        "center_lon": cfg["center"][0],
        "center_lat": cfg["center"][1],
        "default_zoom": cfg["zoom"],
        "baked_at_iso": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "largest_scc_ratio": true_scc_ratio,
        "dead_corridors": 0,
        "has_full_gtfs": 1 if cfg.get("has_full_gtfs", True) else 0,
        "raw_edge_count": osm_data["raw_edge_count"],
        "lit_osm_pct": osm_data["lit_osm_pct"],
        "step_osm_pct": osm_data["step_osm_pct"],
    }
    city_dir = data_root / city_id
    write_city_bundle(
        city_dir=city_dir,
        city_meta=city_meta,
        nodes=all_nodes,
        wards=wards,
        pois=pois,
        corridors=all_corridors,
        repairs=repairs,
        edges=sorted_edges,
        preset_sweeps=preset_sweeps,
    )
    update_manifest_entry(data_root, city_id, cfg, len(all_corridors))
    summary = validate_city(city_dir)
    print("[VALIDATED]", json.dumps(summary, indent=2))
    return city_dir


def main() -> None:
    parser = argparse.ArgumentParser(description="Bake real Path Rakshak city bundle.")
    parser.add_argument("--city", required=True, help="City ID in config_cities.json (e.g., bengaluru)")
    parser.add_argument("--raw-dir", type=Path, required=True, help="Directory holding raw OSM/GTFS/GIS files")
    parser.add_argument("--data-root", type=Path, default=Path(__file__).resolve().parents[1] / "data")
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parent / "config_cities.json")
    parser.add_argument("--ward-clusters", type=int, default=None)
    args = parser.parse_args()
    bake_city(args.city, args.raw_dir, args.data_root, args.config, args.ward_clusters)


if __name__ == "__main__":
    main()
