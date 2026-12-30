"""Path Rakshak (SC-1) pure-stdlib CSR binary loader, SQLite metadata store, and 1-city RAM manager."""
from __future__ import annotations

from array import array
from dataclasses import dataclass, field
import gc
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import struct
import sys
import threading
from typing import Any, Callable, NamedTuple, Optional

from app.backend.config import DATA_DIR, MANIFEST_PATH

_CSR_MAGIC = b"PRCSR001"
_CSR_VERSION = 1
_CSR_HEADER_FMT = "<8sIIIIII"
_CSR_HEADER_SIZE = struct.calcsize(_CSR_HEADER_FMT)
_ETAG_HASH_SIZE_LIMIT = 2_000_000
_POI_TYPES = ("hospital", "school", "market")
_BENCHMARK_COLUMNS = (
    "sweep_key, mode, gtfs_mode, severity_pct, use_crowding, use_caution, "
    "repair_id, essential_access_pct, isolated_wards, effective_travel_min, "
    "effective_er_min, safe_lit_share_pct, step_free_share_pct, max_edge_load_ratio"
)


@dataclass
class CSRGraph:
    """Compact directed+reverse CSR graph buffers loaded from city_csr.bin."""

    version: int
    num_nodes: int
    num_edges: int
    num_corridors: int
    num_repairs: int
    num_wards: int
    offsets: array
    targets: array
    base_times: array
    capacities: array
    cut_threshold_pct: array
    disruption_tiers: bytearray
    static_cautions: bytearray
    lit_flags: bytearray
    step_free_flags: bytearray
    is_road_flags: bytearray
    feed_group: bytearray
    dynamic_gate_mask: bytearray
    corridor_idx: array
    repair_idx: array
    rev_offsets: array
    rev_sources: array
    rev_to_fwd_edge: array


def load_csr_binary(csr_path: Path) -> CSRGraph:
    """Load and validate a v1 PRCSR001 binary file into typed stdlib buffers."""
    if array("I").itemsize != 4 or array("d").itemsize != 8:
        raise ValueError("Unsupported platform array item sizes for CSR binary format")

    raw = csr_path.read_bytes()
    if len(raw) < _CSR_HEADER_SIZE:
        raise ValueError(f"CSR file too small: {len(raw)} bytes ({csr_path})")

    magic, version, num_nodes, num_edges, num_corridors, num_repairs, num_wards = struct.unpack_from(
        _CSR_HEADER_FMT, raw, 0
    )
    if magic != _CSR_MAGIC:
        raise ValueError(f"Invalid CSR magic {magic!r} in {csr_path}")
    if version != _CSR_VERSION:
        raise ValueError(f"Unsupported CSR version {version} in {csr_path}")

    expected_size = _CSR_HEADER_SIZE + 8 * (num_nodes + 1) + 51 * num_edges
    if len(raw) != expected_size:
        raise ValueError(
            f"CSR byte length mismatch for {csr_path}: got {len(raw)}, expected {expected_size}"
        )

    mv = memoryview(raw)
    pos = _CSR_HEADER_SIZE
    need_swap = sys.byteorder != "little"

    def _read_array(typecode: str, count: int) -> array:
        nonlocal pos
        arr = array(typecode)
        nbytes = count * arr.itemsize
        arr.frombytes(mv[pos : pos + nbytes])
        pos += nbytes
        if need_swap:
            arr.byteswap()
        return arr

    def _read_bytearray(count: int) -> bytearray:
        nonlocal pos
        buf = bytearray(mv[pos : pos + count])
        pos += count
        return buf

    n_plus_1 = num_nodes + 1
    offsets = _read_array("I", n_plus_1)
    targets = _read_array("I", num_edges)
    base_times = _read_array("d", num_edges)
    capacities = _read_array("d", num_edges)
    cut_threshold_pct = _read_array("d", num_edges)

    disruption_tiers = _read_bytearray(num_edges)
    static_cautions = _read_bytearray(num_edges)
    lit_flags = _read_bytearray(num_edges)
    step_free_flags = _read_bytearray(num_edges)
    is_road_flags = _read_bytearray(num_edges)
    feed_group = _read_bytearray(num_edges)
    dynamic_gate_mask = _read_bytearray(num_edges)

    corridor_idx = _read_array("I", num_edges)
    repair_idx = _read_array("I", num_edges)
    rev_offsets = _read_array("I", n_plus_1)
    rev_sources = _read_array("I", num_edges)
    rev_to_fwd_edge = _read_array("I", num_edges)

    if pos != expected_size:
        raise ValueError(f"CSR parser cursor mismatch: ended at {pos}, expected {expected_size}")

    return CSRGraph(
        version=version,
        num_nodes=num_nodes,
        num_edges=num_edges,
        num_corridors=num_corridors,
        num_repairs=num_repairs,
        num_wards=num_wards,
        offsets=offsets,
        targets=targets,
        base_times=base_times,
        capacities=capacities,
        cut_threshold_pct=cut_threshold_pct,
        disruption_tiers=disruption_tiers,
        static_cautions=static_cautions,
        lit_flags=lit_flags,
        step_free_flags=step_free_flags,
        is_road_flags=is_road_flags,
        feed_group=feed_group,
        dynamic_gate_mask=dynamic_gate_mask,
        corridor_idx=corridor_idx,
        repair_idx=repair_idx,
        rev_offsets=rev_offsets,
        rev_sources=rev_sources,
        rev_to_fwd_edge=rev_to_fwd_edge,
    )


def _open_sqlite_ro(sqlite_path: Path) -> sqlite3.Connection:
    uri = f"{sqlite_path.resolve().as_uri()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _table_columns(conn: sqlite3.Connection, table_name: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table_name})")}


def _resolve_data_path(raw_path: str, base_dir: Path) -> Path:
    path = Path(raw_path)
    return path if path.is_absolute() else (base_dir / path).resolve()


def _compute_etag(path: Optional[Path], suffix: str) -> Optional[str]:
    if path is None or not path.is_file():
        return None
    stat = path.stat()
    if stat.st_size <= _ETAG_HASH_SIZE_LIMIT:
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:24]
    else:
        sig = f"{stat.st_size}:{stat.st_mtime_ns}".encode("ascii")
        digest = hashlib.sha256(sig).hexdigest()[:24]
    return f'"{digest}-{suffix}"'


def _inject_feature_ids(geojson_obj: dict[str, Any]) -> dict[str, Any]:
    features = geojson_obj.get("features")
    if isinstance(features, list):
        for feat in features:
            if not isinstance(feat, dict):
                continue
            if feat.get("id") not in (None, ""):
                continue
            props = feat.get("properties")
            if isinstance(props, dict):
                fid = props.get("corridor_id") or props.get("ward_id") or props.get("poi_id")
                if fid not in (None, ""):
                    feat["id"] = fid
    return geojson_obj


def _parse_line_coords(geometry_geojson: Optional[str]) -> tuple[tuple[float, float], ...]:
    if not geometry_geojson:
        return ()
    geom = json.loads(geometry_geojson)
    coords = geom.get("coordinates")
    if not coords:
        return ()
    if geom.get("type") == "MultiLineString":
        flat: list[tuple[float, float]] = []
        for part in coords:
            for pt in part:
                flat.append((float(pt[0]), float(pt[1])))
        return tuple(flat)
    return tuple((float(pt[0]), float(pt[1])) for pt in coords)


@dataclass
class CityContext:
    """Active city runtime context kept in RAM (at most 1 active city)."""

    city_id: str
    manifest_entry: dict[str, Any]
    meta: dict[str, Any]
    csr: CSRGraph
    sqlite_path: Path
    geojson_path: Path
    geojson_gz_path: Optional[Path]
    geojson_gz_etag: Optional[str]
    geojson_raw_etag: Optional[str]
    node_id_to_idx: dict[str, int]
    node_coords: list[tuple[float, float]]
    intersections: list[dict[str, Any]]
    wards: list[dict[str, Any]]
    ward_id_to_idx: dict[str, int]
    ward_centroid_set: frozenset[int]
    ward_centroid_to_idx: dict[int, int]
    pois: list[dict[str, Any]]
    pois_by_type: dict[str, list[dict[str, Any]]]
    poi_node_sets: dict[str, frozenset[int]]
    poi_id_to_meta: dict[str, dict[str, Any]]
    corridors_by_idx: list[dict[str, Any]]
    corridor_id_to_idx: dict[str, int]
    dynamic_gate_corridor_idxs: frozenset[int]
    dynamic_gate_tag: Optional[str]
    dynamic_gate_corridor_id: Optional[str]
    dynamic_gate_repair_id: Optional[str]
    repairs_by_idx: list[Optional[dict[str, Any]]]
    repair_id_to_idx: dict[str, int]
    edge_u_idx: array
    edge_solver_modes: list[str]
    benchmark_rows: list[dict[str, Any]]
    repair_edges_by_idx: tuple[tuple[int, ...], ...] = ()
    idx_to_node_id: list[str] = field(default_factory=list)
    edge_eids: list[str] = field(default_factory=list)

    @property
    def geojson_etag(self) -> Optional[str]:
        """Backward-compatible alias preferring the compressed representation ETag."""
        return self.geojson_gz_etag or self.geojson_raw_etag

    def read_base_map_geojson_dict(self) -> dict[str, Any]:
        """Read and parse base_map GeoJSON on demand without retaining it in RAM."""
        if self.geojson_gz_path is not None and self.geojson_gz_path.is_file():
            raw_text = gzip.decompress(self.geojson_gz_path.read_bytes()).decode("utf-8")
        elif self.geojson_path.is_file():
            raw_text = self.geojson_path.read_text(encoding="utf-8")
        else:
            return {"type": "FeatureCollection", "features": []}
        return _inject_feature_ids(json.loads(raw_text))


def load_city_context(
    city_id: str, manifest_entry: dict[str, Any], base_dir: Path = DATA_DIR
) -> CityContext:
    """Load CSR buffers and lightweight SQLite metadata for one city."""
    sqlite_path = _resolve_data_path(manifest_entry["sqlite_path"], base_dir)
    csr_path = _resolve_data_path(manifest_entry["csr_path"], base_dir)
    geojson_path = _resolve_data_path(manifest_entry["geojson_path"], base_dir)

    if not sqlite_path.is_file():
        raise FileNotFoundError(f"SQLite graph not found for city '{city_id}': {sqlite_path}")
    if not csr_path.is_file():
        raise FileNotFoundError(f"CSR binary not found for city '{city_id}': {csr_path}")

    cand_gz = geojson_path.with_name(geojson_path.name + ".gz")
    geojson_gz_path = cand_gz if cand_gz.is_file() else None
    geojson_gz_etag = _compute_etag(geojson_gz_path, "gz")
    geojson_raw_etag = _compute_etag(geojson_path if geojson_path.is_file() else None, "raw")

    csr = load_csr_binary(csr_path)

    conn = _open_sqlite_ro(sqlite_path)
    try:
        meta_cols = _table_columns(conn, "city_meta")
        meta_row = conn.execute("SELECT * FROM city_meta LIMIT 1").fetchone()
        raw_meta = dict(meta_row) if meta_row is not None else {}

        raw_dir_edges = raw_meta.get("directed_edge_count")
        directed_edge_count = int(raw_dir_edges) if raw_dir_edges is not None else csr.num_edges
        raw_city_id = raw_meta.get("city_id")
        raw_display_name = raw_meta.get("display_name")
        raw_center_lon = raw_meta.get("center_lon")
        raw_center_lat = raw_meta.get("center_lat")
        raw_default_zoom = raw_meta.get("default_zoom")
        raw_node_count = raw_meta.get("node_count")
        raw_corridor_count = raw_meta.get("corridor_count")
        raw_scc = raw_meta.get("largest_scc_ratio") if "largest_scc_ratio" in meta_cols else None
        raw_dead = raw_meta.get("dead_corridors") if "dead_corridors" in meta_cols else None
        raw_has_gtfs = raw_meta.get("has_full_gtfs")
        raw_edge_count = raw_meta.get("raw_edge_count") if "raw_edge_count" in meta_cols else None
        raw_lit_pct = raw_meta.get("lit_osm_pct") if "lit_osm_pct" in meta_cols else None
        raw_step_pct = raw_meta.get("step_osm_pct") if "step_osm_pct" in meta_cols else None

        meta: dict[str, Any] = {
            "city_id": str(raw_city_id) if raw_city_id is not None else city_id,
            "display_name": str(raw_display_name)
            if raw_display_name is not None
            else manifest_entry.get("display_name", city_id),
            "center_lon": float(raw_center_lon)
            if raw_center_lon is not None
            else float(manifest_entry["center"][0]),
            "center_lat": float(raw_center_lat)
            if raw_center_lat is not None
            else float(manifest_entry["center"][1]),
            "default_zoom": float(raw_default_zoom)
            if raw_default_zoom is not None
            else float(manifest_entry.get("zoom", 12.5)),
            "baked_at_iso": raw_meta.get("baked_at_iso") if "baked_at_iso" in meta_cols else None,
            "node_count": int(raw_node_count) if raw_node_count is not None else csr.num_nodes,
            "directed_edge_count": directed_edge_count,
            "corridor_count": int(raw_corridor_count)
            if raw_corridor_count is not None
            else csr.num_corridors,
            "largest_scc_ratio": float(raw_scc) if raw_scc is not None else 1.0,
            "dead_corridors": int(raw_dead) if raw_dead is not None else 0,
            "has_full_gtfs": bool(
                raw_has_gtfs if raw_has_gtfs is not None else manifest_entry.get("has_full_gtfs", False)
            ),
            "raw_edge_count": int(raw_edge_count) if raw_edge_count is not None else directed_edge_count,
            "lit_osm_pct": float(raw_lit_pct) if raw_lit_pct is not None else 0.0,
            "step_osm_pct": float(raw_step_pct) if raw_step_pct is not None else 0.0,
        }

        # Nodes (skip unused idx_to_node_id list to save RAM on large graphs)
        node_id_to_idx: dict[str, int] = {}
        node_coords: list[tuple[float, float]] = [(0.0, 0.0)] * csr.num_nodes
        intersections: list[dict[str, Any]] = []
        for row in conn.execute("SELECT node_idx, node_id, node_type, lon, lat FROM nodes ORDER BY node_idx"):
            nidx = int(row["node_idx"])
            nid = str(row["node_id"])
            ntype = str(row["node_type"])
            lon = float(row["lon"])
            lat = float(row["lat"])
            node_id_to_idx[nid] = nidx
            if 0 <= nidx < len(node_coords):
                node_coords[nidx] = (lon, lat)
            if ntype != "junction":
                intersections.append(
                    {
                        "node_idx": nidx,
                        "node_id": nid,
                        "node_type": ntype,
                        "lon": lon,
                        "lat": lat,
                    }
                )

        # Wards
        wards: list[dict[str, Any]] = []
        ward_id_to_idx: dict[str, int] = {}
        ward_centroid_to_idx: dict[int, int] = {}
        for w_pos, row in enumerate(
            conn.execute(
                "SELECT ward_id, ward_name, centroid_idx, population, peak_demand FROM wards ORDER BY rowid"
            )
        ):
            wid = str(row["ward_id"])
            cidx = int(row["centroid_idx"])
            lon, lat = node_coords[cidx] if 0 <= cidx < len(node_coords) else (None, None)
            wards.append(
                {
                    "ward_id": wid,
                    "ward_name": str(row["ward_name"]),
                    "centroid_idx": cidx,
                    "population": int(row["population"]),
                    "peak_demand": float(row["peak_demand"]),
                    "lon": lon,
                    "lat": lat,
                }
            )
            ward_id_to_idx[wid] = w_pos
            ward_centroid_to_idx[cidx] = w_pos
        ward_centroid_set = frozenset(ward_centroid_to_idx.keys())

        # POIs
        pois: list[dict[str, Any]] = []
        pois_by_type: dict[str, list[dict[str, Any]]] = {pt: [] for pt in _POI_TYPES}
        poi_node_lists: dict[str, set[int]] = {pt: set() for pt in _POI_TYPES}
        poi_id_to_meta: dict[str, dict[str, Any]] = {}
        for row in conn.execute(
            "SELECT poi_id, poi_name, poi_type, node_idx, er_capacity, lon, lat FROM pois ORDER BY rowid"
        ):
            pid = str(row["poi_id"])
            ptype = str(row["poi_type"])
            nidx = int(row["node_idx"])
            item = {
                "poi_id": pid,
                "poi_name": str(row["poi_name"]),
                "poi_type": ptype,
                "node_idx": nidx,
                "er_capacity": int(row["er_capacity"] or 0),
                "lon": float(row["lon"]),
                "lat": float(row["lat"]),
            }
            pois.append(item)
            pois_by_type.setdefault(ptype, []).append(item)
            poi_node_lists.setdefault(ptype, set()).add(nidx)
            poi_id_to_meta[pid] = item
        poi_node_sets = {ptype: frozenset(nset) for ptype, nset in poi_node_lists.items()}

        # Directed edges (skip unused edge_eids list to save RAM on large graphs)
        edge_u_idx = array("I", [0]) * csr.num_edges
        edge_solver_modes: list[str] = [""] * csr.num_edges
        first_u_by_corridor_id: dict[str, int] = {}
        for row in conn.execute(
            "SELECT edge_idx, corridor_id, u_idx, solver_mode FROM directed_edges ORDER BY edge_idx"
        ):
            eidx = int(row["edge_idx"])
            u_val = int(row["u_idx"])
            cid = str(row["corridor_id"])
            if 0 <= eidx < csr.num_edges:
                edge_u_idx[eidx] = u_val
                edge_solver_modes[eidx] = str(row["solver_mode"])
            if cid not in first_u_by_corridor_id:
                first_u_by_corridor_id[cid] = u_val

        # Corridors
        corr_cols = _table_columns(conn, "corridors")
        has_start_node_col = "start_node_idx" in corr_cols
        corr_select = (
            "SELECT corridor_idx, corridor_id, display_name, ui_mode, lit, lit_source, "
            "step_free, step_source, disruption_tier, cut_rank_pct, static_caution_tier, "
            "repair_candidate, dynamic_gate_tag, default_fault_type, "
            + ("start_node_idx, " if has_start_node_col else "")
            + "geometry_geojson FROM corridors ORDER BY corridor_idx"
        )
        corridor_rows = conn.execute(corr_select).fetchall()
        max_cidx = max((int(r["corridor_idx"]) for r in corridor_rows), default=-1)
        corridors_by_idx: list[dict[str, Any]] = [{} for _ in range(max(csr.num_corridors, max_cidx + 1))]
        corridor_id_to_idx: dict[str, int] = {}
        dyn_gate_idxs: set[int] = set()
        dynamic_gate_tag: Optional[str] = None
        dynamic_gate_corridor_id: Optional[str] = None
        dynamic_gate_repair_id: Optional[str] = None

        for row in corridor_rows:
            cidx = int(row["corridor_idx"])
            cid = str(row["corridor_id"])
            raw_start = row["start_node_idx"] if has_start_node_col else None
            start_node_idx = (
                int(raw_start)
                if raw_start is not None
                else first_u_by_corridor_id.get(cid, 0)
            )
            dg_tag = row["dynamic_gate_tag"]
            if dg_tag == "":
                dg_tag = None
            repair_cand = row["repair_candidate"]
            if repair_cand == "":
                repair_cand = None

            cdict: dict[str, Any] = {
                "corridor_idx": cidx,
                "corridor_id": cid,
                "display_name": str(row["display_name"]),
                "ui_mode": str(row["ui_mode"]),
                "lit": bool(row["lit"]),
                "lit_source": str(row["lit_source"]),
                "step_free": bool(row["step_free"]),
                "step_source": str(row["step_source"]),
                "disruption_tier": int(row["disruption_tier"]),
                "cut_rank_pct": float(row["cut_rank_pct"]),
                "static_caution_tier": int(row["static_caution_tier"] or 0),
                "repair_candidate": repair_cand,
                "dynamic_gate_tag": dg_tag,
                "default_fault_type": str(row["default_fault_type"] or "lane_cut"),
                "start_node_idx": start_node_idx,
                # Retain raw JSON string and parse coordinates lazily in overlays.py.
                "geometry_geojson": row["geometry_geojson"],
            }
            corridors_by_idx[cidx] = cdict
            corridor_id_to_idx[cid] = cidx

            if dg_tag is not None:
                dyn_gate_idxs.add(cidx)
                if dynamic_gate_tag is None:
                    dynamic_gate_tag = str(dg_tag)
                    dynamic_gate_corridor_id = cid
                    dynamic_gate_repair_id = repair_cand

        # Repair candidates (index 0 is reserved as None)
        repair_rows = conn.execute(
            "SELECT repair_idx, repair_id, display_name, primary_corridor, est_cost_tier, lon, lat "
            "FROM repair_candidates ORDER BY repair_idx"
        ).fetchall()
        max_ridx = max((int(r["repair_idx"]) for r in repair_rows), default=0)
        repairs_by_idx: list[Optional[dict[str, Any]]] = [None] * (max(csr.num_repairs, max_ridx) + 1)
        repair_id_to_idx: dict[str, int] = {}
        for row in repair_rows:
            ridx = int(row["repair_idx"])
            rid = str(row["repair_id"])
            repairs_by_idx[ridx] = {
                "repair_idx": ridx,
                "repair_id": rid,
                "display_name": str(row["display_name"]),
                "primary_corridor": str(row["primary_corridor"]),
                "est_cost_tier": str(row["est_cost_tier"]),
                "lon": float(row["lon"]),
                "lat": float(row["lat"]),
            }
            repair_id_to_idx[rid] = ridx

        # Benchmark scalar rows only (exclude payload_json to save RAM)
        benchmark_rows: list[dict[str, Any]] = []
        for row in conn.execute(f"SELECT {_BENCHMARK_COLUMNS} FROM preset_sweeps ORDER BY rowid"):
            benchmark_rows.append(
                {
                    "sweep_key": str(row["sweep_key"]),
                    "mode": str(row["mode"]),
                    "gtfs_mode": str(row["gtfs_mode"]),
                    "severity_pct": float(row["severity_pct"]),
                    "use_crowding": bool(row["use_crowding"]),
                    "use_caution": bool(row["use_caution"]),
                    "repair_id": str(row["repair_id"]),
                    "essential_access_pct": float(row["essential_access_pct"]),
                    "isolated_wards": int(row["isolated_wards"]),
                    "effective_travel_min": float(row["effective_travel_min"]),
                    "effective_er_min": float(row["effective_er_min"]),
                    "safe_lit_share_pct": float(row["safe_lit_share_pct"]),
                    "step_free_share_pct": float(row["step_free_share_pct"]),
                    "max_edge_load_ratio": float(row["max_edge_load_ratio"]),
                }
            )
    finally:
        conn.close()

    repair_edge_lists: list[list[int]] = [[] for _ in range(len(repairs_by_idx))]
    for eidx, ridx in enumerate(csr.repair_idx):
        if 0 < ridx < len(repair_edge_lists):
            repair_edge_lists[ridx].append(eidx)
    repair_edges_by_idx = tuple(tuple(bucket) for bucket in repair_edge_lists)

    enriched_entry = dict(manifest_entry)
    enriched_entry["available"] = True
    enriched_entry["corridor_count"] = meta["corridor_count"]
    enriched_entry["baked_at_iso"] = meta["baked_at_iso"]

    return CityContext(
        city_id=city_id,
        manifest_entry=enriched_entry,
        meta=meta,
        csr=csr,
        sqlite_path=sqlite_path,
        geojson_path=geojson_path,
        geojson_gz_path=geojson_gz_path,
        geojson_gz_etag=geojson_gz_etag,
        geojson_raw_etag=geojson_raw_etag,
        node_id_to_idx=node_id_to_idx,
        node_coords=node_coords,
        intersections=intersections,
        wards=wards,
        ward_id_to_idx=ward_id_to_idx,
        ward_centroid_set=ward_centroid_set,
        ward_centroid_to_idx=ward_centroid_to_idx,
        pois=pois,
        pois_by_type=pois_by_type,
        poi_node_sets=poi_node_sets,
        poi_id_to_meta=poi_id_to_meta,
        corridors_by_idx=corridors_by_idx,
        corridor_id_to_idx=corridor_id_to_idx,
        dynamic_gate_corridor_idxs=frozenset(dyn_gate_idxs),
        dynamic_gate_tag=dynamic_gate_tag,
        dynamic_gate_corridor_id=dynamic_gate_corridor_id,
        dynamic_gate_repair_id=dynamic_gate_repair_id,
        repairs_by_idx=repairs_by_idx,
        repair_id_to_idx=repair_id_to_idx,
        edge_u_idx=edge_u_idx,
        edge_solver_modes=edge_solver_modes,
        benchmark_rows=benchmark_rows,
        repair_edges_by_idx=repair_edges_by_idx,
    )


def fetch_preset_sweep(sqlite_path: Path, sweep_key: str) -> Optional[dict[str, Any]]:
    """Fetch a full cached preset sweep payload; reject kpi_only rows."""
    if not sqlite_path.is_file():
        return None
    conn = _open_sqlite_ro(sqlite_path)
    try:
        row = conn.execute(
            "SELECT payload_json FROM preset_sweeps WHERE sweep_key = ? LIMIT 1",
            (sweep_key,),
        ).fetchone()
    finally:
        conn.close()

    if row is None or not row["payload_json"]:
        return None
    payload = json.loads(row["payload_json"])
    if not isinstance(payload, dict) or payload.get("kpi_only") or "corridor_states" not in payload:
        return None
    return payload


def load_manifest(manifest_path: Path = MANIFEST_PATH) -> tuple[str, list[dict[str, Any]]]:
    """Load cities_manifest.json and enrich each entry with availability and baked metadata."""
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    default_city = str(data["default_city"])
    base_dir = manifest_path.parent
    enriched: list[dict[str, Any]] = []

    for raw_entry in data.get("cities", []):
        entry = dict(raw_entry)
        sqlite_path = _resolve_data_path(entry["sqlite_path"], base_dir)
        csr_path = _resolve_data_path(entry["csr_path"], base_dir)
        available = sqlite_path.is_file() and csr_path.is_file()
        entry["available"] = available
        entry.setdefault("has_pmtiles", False)
        entry.setdefault("baked_at_iso", None)
        entry.setdefault("corridor_count", None)

        if available and (entry["baked_at_iso"] is None or entry["corridor_count"] is None):
            conn = _open_sqlite_ro(sqlite_path)
            try:
                cols = _table_columns(conn, "city_meta")
                sel_parts = []
                if "baked_at_iso" in cols:
                    sel_parts.append("baked_at_iso")
                if "corridor_count" in cols:
                    sel_parts.append("corridor_count")
                if sel_parts:
                    row = conn.execute(
                        f"SELECT {', '.join(sel_parts)} FROM city_meta LIMIT 1"
                    ).fetchone()
                    if row is not None:
                        if entry["baked_at_iso"] is None and "baked_at_iso" in cols:
                            entry["baked_at_iso"] = row["baked_at_iso"]
                        if entry["corridor_count"] is None and "corridor_count" in cols:
                            entry["corridor_count"] = int(row["corridor_count"])
            finally:
                conn.close()

        enriched.append(entry)

    return default_city, enriched


class ActiveCityHealthSnapshot(NamedTuple):
    """Atomic immutable tuple snapshot of active city metadata for lock-free /health reads."""

    city_id: str
    node_count: int
    directed_edge_count: int
    raw_edge_count: int
    corridor_count: int
    dead_corridors: int
    lit_osm_pct: float
    step_osm_pct: float


class CityStoreManager:
    """Thread-safe 1-active-city RAM manager with explicit eviction on city switch."""

    def __init__(
        self,
        manifest_path: Path = MANIFEST_PATH,
        on_city_evict: Optional[Callable[[str], None]] = None,
    ) -> None:
        self._lock = threading.Lock()
        self._manifest_path = manifest_path
        self._data_dir = manifest_path.parent
        self._on_city_evict = on_city_evict
        default_city, entries = load_manifest(manifest_path)
        self._default_city = default_city
        self._entries = entries
        self._entries_by_id = {entry["city_id"]: entry for entry in entries}
        self._entries_snapshot: tuple[dict[str, Any], ...] = tuple(dict(entry) for entry in entries)
        self._active_ctx: Optional[CityContext] = None
        self._health_snapshot: Optional[ActiveCityHealthSnapshot] = None
        self._is_loading: bool = False
        self._has_loaded_once: bool = False

    @staticmethod
    def _make_health_snapshot(ctx: CityContext) -> ActiveCityHealthSnapshot:
        meta = ctx.meta
        return ActiveCityHealthSnapshot(
            city_id=ctx.city_id,
            node_count=meta["node_count"],
            directed_edge_count=meta["directed_edge_count"],
            raw_edge_count=meta["raw_edge_count"],
            corridor_count=meta["corridor_count"],
            dead_corridors=meta["dead_corridors"],
            lit_osm_pct=meta["lit_osm_pct"],
            step_osm_pct=meta["step_osm_pct"],
        )

    def get_health_snapshot(self) -> Optional[ActiveCityHealthSnapshot]:
        """Return the latest atomic active-city health snapshot without acquiring _lock."""
        return self._health_snapshot

    def is_loading(self) -> bool:
        """Return whether a city load/switch is currently in progress without acquiring _lock."""
        return self._is_loading

    def has_loaded_once(self) -> bool:
        """Return whether at least one city has ever finished loading without acquiring _lock."""
        return self._has_loaded_once

    def list_cities_snapshot(self) -> tuple[dict[str, Any], ...]:
        """Return an immutable snapshot copy of manifest city entries without acquiring _lock."""
        snap = self._entries_snapshot
        return tuple(dict(entry) for entry in snap)

    def ensure_default_city_loaded(self) -> None:
        """Cold-start load default_city only if no city is active and none has ever been loaded."""
        with self._lock:
            if self._active_ctx is not None or self._has_loaded_once:
                return
            entry = self._entries_by_id.get(self._default_city)
            if entry is None or not entry.get("available"):
                return
            self._is_loading = True
            try:
                ctx = load_city_context(self._default_city, entry, base_dir=self._data_dir)
                self._active_ctx = ctx
                self._health_snapshot = self._make_health_snapshot(ctx)
                self._entries_snapshot = tuple(dict(item) for item in self._entries)
                self._has_loaded_once = True
            finally:
                self._is_loading = False

    @property
    def default_city(self) -> str:
        return self._default_city

    @property
    def active_city_id(self) -> Optional[str]:
        with self._lock:
            return self._active_ctx.city_id if self._active_ctx is not None else None

    def list_cities(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(entry) for entry in self._entries]

    def get_city(self, city_id: Optional[str] = None) -> CityContext:
        target = city_id if city_id is not None else self._default_city
        evicted_city_id: Optional[str] = None
        did_evict = False
        try:
            with self._lock:
                entry = self._entries_by_id.get(target)
                if entry is None:
                    raise KeyError(f"Unknown city_id: '{target}'")
                if self._active_ctx is not None and self._active_ctx.city_id == target:
                    return self._active_ctx
                if not entry.get("available"):
                    raise FileNotFoundError(f"City '{target}' artifacts are not available on disk")
                # Enforce at most 1 active CityContext in RAM.
                self._is_loading = True
                try:
                    if self._active_ctx is not None:
                        evicted_city_id = self._active_ctx.city_id
                        self._active_ctx = None
                        self._health_snapshot = None
                        self._entries_snapshot = tuple(dict(item) for item in self._entries)
                        did_evict = True
                    ctx = load_city_context(target, entry, base_dir=self._data_dir)
                    self._active_ctx = ctx
                    self._health_snapshot = self._make_health_snapshot(ctx)
                    self._entries_snapshot = tuple(dict(item) for item in self._entries)
                    self._has_loaded_once = True
                    return ctx
                finally:
                    self._is_loading = False
        finally:
            # Fire eviction hook and GC outside _lock so external cache locks never deadlock or stall,
            # including when load_city_context raises after clearing _active_ctx.
            if evicted_city_id is not None and self._on_city_evict is not None:
                self._on_city_evict(evicted_city_id)
            if did_evict:
                gc.collect()
