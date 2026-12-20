"""24H Finale offline dataset swap adapter supporting Overpass JSON, CSV roads/POIs, optional GTFS/wards."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import shutil
import tempfile
from typing import Dict, List, Optional, Tuple

import zipfile

from bake_graph import bake_city


def _is_valid_gtfs_zip(zip_path: Optional[Path]) -> bool:
    if not zip_path or not zip_path.exists() or not zip_path.is_file():
        return False
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = {Path(n).name.lower() for n in zf.namelist()}
            return "stops.txt" in names and "stop_times.txt" in names
    except (zipfile.BadZipFile, OSError):
        return False


def _edges_csv_to_overpass_json(edges_csv: Path, out_json: Path) -> Tuple[float, float, float, float]:
    """Convert a generic edges CSV (u_lon,u_lat,v_lon,v_lat[,name,highway,lit,oneway,bridge]) into Overpass JSON."""
    node_id_by_xy: Dict[Tuple[float, float], int] = {}
    elements: List[dict] = []
    next_nid = 1000000
    next_wid = 2000000
    min_x, min_y, max_x, max_y = 180.0, 90.0, -180.0, -90.0

    def get_nid(lon: float, lat: float) -> int:
        nonlocal next_nid, min_x, min_y, max_x, max_y
        k = (round(lon, 6), round(lat, 6))
        min_x, max_x = min(min_x, k[0]), max(max_x, k[0])
        min_y, max_y = min(min_y, k[1]), max(max_y, k[1])
        if k not in node_id_by_xy:
            nid = next_nid
            next_nid += 1
            node_id_by_xy[k] = nid
            elements.append({"type": "node", "id": nid, "lon": k[0], "lat": k[1]})
        return node_id_by_xy[k]

    ways: List[dict] = []
    with edges_csv.open(encoding="utf-8-sig") as fp:
        for row in csv.DictReader(fp):
            u_lon = float(row.get("u_lon") or row["from_lon"])
            u_lat = float(row.get("u_lat") or row["from_lat"])
            v_lon = float(row.get("v_lon") or row["to_lon"])
            v_lat = float(row.get("v_lat") or row["to_lat"])
            u_nid = get_nid(u_lon, u_lat)
            v_nid = get_nid(v_lon, v_lat)
            if u_nid == v_nid:
                continue
            tags = {
                "highway": (row.get("highway") or "secondary").strip(),
                "name": (row.get("name") or row.get("road_name") or "CSV Corridor").strip(),
            }
            if str(row.get("lit", "")).strip().lower() in ("1", "true", "yes", "no", "0"):
                tags["lit"] = "yes" if str(row["lit"]).strip().lower() in ("1", "true", "yes") else "no"
            if str(row.get("bridge", "")).strip().lower() in ("1", "true", "yes"):
                tags["bridge"] = "yes"
            if str(row.get("oneway", "")).strip().lower() in ("1", "true", "yes", "-1"):
                tags["oneway"] = "-1" if str(row["oneway"]).strip() == "-1" else "yes"
            sf_raw = str(row.get("step_free", "")).strip().lower()
            if sf_raw in ("1", "true", "yes"):
                tags["wheelchair"] = "yes"
            elif sf_raw in ("0", "false", "no"):
                tags["wheelchair"] = "no"
            wc_raw = str(row.get("wheelchair", "")).strip().lower()
            if wc_raw in ("yes", "no", "limited", "designated"):
                tags["wheelchair"] = wc_raw
            incline_raw = str(row.get("incline", "")).strip()
            if incline_raw:
                tags["incline"] = incline_raw
            maxspeed_raw = str(row.get("maxspeed", "")).strip()
            if maxspeed_raw:
                tags["maxspeed"] = maxspeed_raw
            lanes_raw = str(row.get("lanes", "")).strip()
            if lanes_raw:
                tags["lanes"] = lanes_raw
            tunnel_raw = str(row.get("tunnel", "")).strip().lower()
            if tunnel_raw in ("1", "true", "yes"):
                tags["tunnel"] = "yes"
            elif tunnel_raw in ("0", "false", "no"):
                tags["tunnel"] = "no"
            ways.append({"type": "way", "id": next_wid, "nodes": [u_nid, v_nid], "tags": tags})
            next_wid += 1

    elements.extend(ways)
    out_json.write_text(json.dumps({"elements": elements}), encoding="utf-8")
    pad = 0.005
    return (min_x - pad, min_y - pad, max_x + pad, max_y + pad)


def main() -> None:
    parser = argparse.ArgumentParser(description="Offline Finale dataset swap adapter -> app/data/<city>/")
    parser.add_argument("--city", default="custom_venue", help="Target city_id (default: custom_venue)")
    parser.add_argument("--raw-dir", type=Path, required=True, help="Local directory with cached OSM/GTFS/wards/POIs")
    parser.add_argument("--gtfs", type=Path, default=None, help="Optional GTFS zip path")
    parser.add_argument("--wards", type=Path, default=None, help="Optional wards GeoJSON path")
    parser.add_argument("--pois", type=Path, default=None, help="Optional POIs CSV/GeoJSON path")
    parser.add_argument("--edges-csv", type=Path, default=None, help="Optional generic edges CSV to convert to Overpass JSON")
    parser.add_argument("--bbox", type=float, nargs=4, default=None, metavar=("MIN_LON", "MIN_LAT", "MAX_LON", "MAX_LAT"))
    parser.add_argument("--ward-clusters", type=int, default=12)
    parser.add_argument("--data-root", type=Path, default=Path(__file__).resolve().parents[1] / "data")
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parent / "config_cities.json")
    args = parser.parse_args()

    cfg_all = json.loads(args.config.read_text(encoding="utf-8")) if args.config.exists() else {"cities": {}}
    cfg_override: Optional[dict] = None
    inferred_bbox: Optional[Tuple[float, float, float, float]] = None

    staging_tmp: Optional[tempfile.TemporaryDirectory] = None
    effective_raw = args.raw_dir
    try:
        if args.edges_csv and args.edges_csv.exists():
            staging_tmp = tempfile.TemporaryDirectory(prefix="pr_adapter_")
            effective_raw = Path(staging_tmp.name)
            for item in args.raw_dir.iterdir():
                if item.is_file() and not item.name.startswith("osm_roads_"):
                    shutil.copy2(item, effective_raw / item.name)
            inferred_bbox = _edges_csv_to_overpass_json(args.edges_csv, effective_raw / "osm_roads_csv.json")

        bbox = tuple(args.bbox) if args.bbox else inferred_bbox
        if args.city in cfg_all.get("cities", {}) and bbox is None:
            cfg_override = dict(cfg_all["cities"][args.city])
        elif bbox is not None:
            min_lon, min_lat, max_lon, max_lat = bbox
            cfg_override = {
                "display_name": f"{args.city.replace('_', ' ').title()} Venue Graph",
                "bbox": [min_lon, min_lat, max_lon, max_lat],
                "center": [round((min_lon + max_lon) / 2.0, 5), round((min_lat + max_lat) / 2.0, 5)],
                "zoom": 13.0,
                "has_full_gtfs": (
                    _is_valid_gtfs_zip(args.gtfs)
                    if args.gtfs
                    else any(_is_valid_gtfs_zip(zp) for zp in effective_raw.glob("*.zip"))
                ),
                "has_pmtiles": False,
                "max_nodes": 15000,
                "ward_clusters": args.ward_clusters,
            }
        else:
            raise SystemExit(f"City '{args.city}' not in {args.config}; provide --bbox or --edges-csv.")

        bake_city(
            args.city,
            effective_raw,
            args.data_root,
            args.config,
            ward_clusters_override=args.ward_clusters,
            cfg_override=cfg_override,
            gtfs_paths=[args.gtfs] if args.gtfs else None,
            wards_override=args.wards,
            pois_override=args.pois,
        )
    finally:
        if staging_tmp is not None:
            staging_tmp.cleanup()


if __name__ == "__main__":
    main()
