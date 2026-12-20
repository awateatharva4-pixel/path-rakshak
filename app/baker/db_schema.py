"""Shared SQLite schema, PRCSR001 binary CSR writer, and GeoJSON exporter for Path Rakshak."""

from __future__ import annotations

from array import array
from dataclasses import dataclass
import gzip
import json
import os
from pathlib import Path
import sqlite3
import struct
import sys
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

PRCSR_MAGIC = b"PRCSR001"
PRCSR_VERSION = 1

SCHEMA_SQL = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE city_meta (
    city_id             TEXT PRIMARY KEY,
    display_name        TEXT NOT NULL,
    bbox_json           TEXT NOT NULL,
    center_lon          REAL NOT NULL,
    center_lat          REAL NOT NULL,
    default_zoom        REAL NOT NULL,
    baked_at_iso        TEXT NOT NULL,
    node_count          INTEGER NOT NULL,
    directed_edge_count INTEGER NOT NULL,
    corridor_count      INTEGER NOT NULL,
    largest_scc_ratio   REAL NOT NULL,
    dead_corridors      INTEGER NOT NULL,
    has_full_gtfs       INTEGER NOT NULL,
    raw_edge_count      INTEGER NOT NULL DEFAULT 0,
    lit_osm_pct         REAL NOT NULL DEFAULT 100.0,
    step_osm_pct        REAL NOT NULL DEFAULT 100.0
);

CREATE TABLE nodes (
    node_idx   INTEGER PRIMARY KEY,
    node_id    TEXT UNIQUE NOT NULL,
    node_type  TEXT NOT NULL,
    lon        REAL NOT NULL,
    lat        REAL NOT NULL
);

CREATE TABLE wards (
    ward_id         TEXT PRIMARY KEY,
    ward_name       TEXT NOT NULL,
    centroid_idx    INTEGER NOT NULL REFERENCES nodes(node_idx),
    population      INTEGER NOT NULL,
    peak_demand     REAL NOT NULL,
    polygon_geojson TEXT NOT NULL
);

CREATE TABLE pois (
    poi_id      TEXT PRIMARY KEY,
    poi_name    TEXT NOT NULL,
    poi_type    TEXT NOT NULL,
    node_idx    INTEGER NOT NULL REFERENCES nodes(node_idx),
    er_capacity INTEGER DEFAULT 0,
    lon         REAL NOT NULL,
    lat         REAL NOT NULL
);

CREATE TABLE corridors (
    corridor_idx        INTEGER UNIQUE NOT NULL,
    corridor_id         TEXT PRIMARY KEY,
    display_name        TEXT NOT NULL,
    ui_mode             TEXT NOT NULL,
    lit                 INTEGER NOT NULL,
    lit_source          TEXT NOT NULL DEFAULT 'osm_tag',
    step_free           INTEGER NOT NULL,
    step_source         TEXT NOT NULL DEFAULT 'osm_tag',
    disruption_tier     INTEGER NOT NULL,
    cut_rank_pct        REAL NOT NULL,
    static_caution_tier INTEGER NOT NULL,
    repair_candidate    TEXT,
    dynamic_gate_tag    TEXT,
    default_fault_type  TEXT,
    start_node_idx      INTEGER,
    geometry_geojson    TEXT NOT NULL
);

CREATE TABLE repair_candidates (
    repair_idx       INTEGER UNIQUE NOT NULL,
    repair_id        TEXT PRIMARY KEY,
    display_name     TEXT NOT NULL,
    primary_corridor TEXT NOT NULL REFERENCES corridors(corridor_id),
    est_cost_tier    TEXT NOT NULL,
    lon              REAL NOT NULL,
    lat              REAL NOT NULL
);

CREATE TABLE directed_edges (
    edge_idx          INTEGER PRIMARY KEY,
    eid               TEXT UNIQUE NOT NULL,
    corridor_id       TEXT NOT NULL REFERENCES corridors(corridor_id),
    u_idx             INTEGER NOT NULL REFERENCES nodes(node_idx),
    v_idx             INTEGER NOT NULL REFERENCES nodes(node_idx),
    solver_mode       TEXT NOT NULL,
    base_time_min     REAL NOT NULL,
    capacity          REAL NOT NULL,
    lit               INTEGER NOT NULL,
    step_free         INTEGER NOT NULL,
    disruption_tier   INTEGER NOT NULL,
    cut_threshold_pct REAL NOT NULL,
    static_caution    INTEGER NOT NULL,
    repair_id         TEXT,
    dynamic_gate      TEXT
);

CREATE TABLE preset_sweeps (
    sweep_key            TEXT PRIMARY KEY,
    mode                 TEXT NOT NULL,
    gtfs_mode            TEXT NOT NULL,
    severity_pct         REAL NOT NULL,
    use_crowding         INTEGER NOT NULL,
    use_caution          INTEGER NOT NULL,
    repair_id            TEXT NOT NULL,
    essential_access_pct REAL NOT NULL,
    isolated_wards       INTEGER NOT NULL,
    effective_travel_min REAL NOT NULL,
    effective_er_min     REAL NOT NULL,
    safe_lit_share_pct   REAL NOT NULL,
    step_free_share_pct  REAL NOT NULL,
    max_edge_load_ratio  REAL NOT NULL,
    payload_json         TEXT NOT NULL
);

CREATE INDEX idx_edges_corridor ON directed_edges(corridor_id);
CREATE INDEX idx_edges_repair   ON directed_edges(repair_id) WHERE repair_id IS NOT NULL;
CREATE INDEX idx_nodes_type     ON nodes(node_type);
"""


@dataclass(frozen=True)
class NodeRecord:
    node_idx: int
    node_id: str
    node_type: str
    lon: float
    lat: float


@dataclass(frozen=True)
class WardRecord:
    ward_id: str
    ward_name: str
    centroid_idx: int
    population: int
    peak_demand: float
    polygon_geojson: str


@dataclass(frozen=True)
class PoiRecord:
    poi_id: str
    poi_name: str
    poi_type: str
    node_idx: int
    er_capacity: int
    lon: float
    lat: float


@dataclass(frozen=True)
class CorridorRecord:
    corridor_idx: int
    corridor_id: str
    display_name: str
    ui_mode: str
    lit: int
    lit_source: str
    step_free: int
    step_source: str
    disruption_tier: int
    cut_rank_pct: float
    static_caution_tier: int
    repair_candidate: Optional[str]
    dynamic_gate_tag: Optional[str]
    default_fault_type: Optional[str]
    geometry_geojson: str
    start_node_idx: Optional[int] = None


@dataclass(frozen=True)
class RepairRecord:
    repair_idx: int
    repair_id: str
    display_name: str
    primary_corridor: str
    est_cost_tier: str
    lon: float
    lat: float


@dataclass(frozen=True)
class EdgeInput:
    eid: str
    corridor_id: str
    u_idx: int
    v_idx: int
    solver_mode: str
    base_time_min: float
    capacity: float
    lit: int
    step_free: int
    disruption_tier: int
    cut_threshold_pct: float
    static_caution: int
    repair_id: Optional[str]
    dynamic_gate: Optional[str]


def feed_group_for_mode(solver_mode: str) -> int:
    """Map solver_mode string to CSR feed_group byte (0=road/bridge, 1=full_gtfs, 2=osm_bus_fallback)."""
    if solver_mode in ("road", "bridge"):
        return 0
    if solver_mode.startswith("gtfs_"):
        return 1
    if solver_mode.startswith("bus_"):
        return 2
    raise ValueError(f"Unsupported solver_mode: {solver_mode}")


def _to_le_bytes(arr: array) -> bytes:
    """Serialize array('I') or array('d') strictly in little-endian byte order."""
    out = array(arr.typecode, arr)
    if sys.byteorder != "little":
        out.byteswap()
    return out.tobytes()


def write_csr_binary(
    out_path: Path,
    num_nodes: int,
    num_corridors: int,
    num_repairs: int,
    num_wards: int,
    sorted_edges: Sequence[EdgeInput],
    corridor_to_idx: Dict[str, int],
    repair_to_idx: Dict[str, int],
) -> None:
    """
    Write PRCSR001 binary file.

    Precondition: sorted_edges MUST already be sorted strictly by (u_idx, v_idx, eid).
    """
    num_edges = len(sorted_edges)

    # Forward CSR offsets
    offsets = array("I", [0]) * (num_nodes + 1)
    for e in sorted_edges:
        offsets[e.u_idx + 1] += 1
    for u in range(num_nodes):
        offsets[u + 1] += offsets[u]

    targets = array("I", (e.v_idx for e in sorted_edges))
    base_times = array("d", (float(e.base_time_min) for e in sorted_edges))
    capacities = array("d", (float(e.capacity) for e in sorted_edges))
    cut_thresholds = array("d", (float(e.cut_threshold_pct) for e in sorted_edges))

    disruption_tiers = bytearray(int(e.disruption_tier) for e in sorted_edges)
    static_cautions = bytearray(int(e.static_caution) for e in sorted_edges)
    lit_flags = bytearray(1 if e.lit else 0 for e in sorted_edges)
    step_free_flags = bytearray(1 if e.step_free else 0 for e in sorted_edges)
    is_road_flags = bytearray(1 if e.solver_mode in ("road", "bridge") else 0 for e in sorted_edges)
    feed_group = bytearray(feed_group_for_mode(e.solver_mode) for e in sorted_edges)
    dynamic_gate_mask = bytearray(1 if e.dynamic_gate in ("S8_5OF5_GATE", "DYNAMIC_5OF5_GATE") else 0 for e in sorted_edges)

    corridor_idx = array("I", (corridor_to_idx[e.corridor_id] for e in sorted_edges))
    repair_idx = array("I", (repair_to_idx[e.repair_id] if e.repair_id else 0 for e in sorted_edges))

    # Reverse CSR sorted strictly by (v_idx, u_idx, edge_idx)
    rev_entries = sorted(
        ((e.v_idx, e.u_idx, edge_idx) for edge_idx, e in enumerate(sorted_edges)),
        key=lambda x: (x[0], x[1], x[2]),
    )
    rev_offsets = array("I", [0]) * (num_nodes + 1)
    for v_idx, _, _ in rev_entries:
        rev_offsets[v_idx + 1] += 1
    for v in range(num_nodes):
        rev_offsets[v + 1] += rev_offsets[v]
    rev_sources = array("I", (u_idx for _, u_idx, _ in rev_entries))
    rev_to_fwd_edge = array("I", (edge_idx for _, _, edge_idx in rev_entries))

    header = struct.pack(
        "<8sIIIIII",
        PRCSR_MAGIC,
        PRCSR_VERSION,
        num_nodes,
        num_edges,
        num_corridors,
        num_repairs,
        num_wards,
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(header)
        for arr in (offsets, targets, base_times, capacities, cut_thresholds):
            f.write(_to_le_bytes(arr))
        for buf in (
            disruption_tiers,
            static_cautions,
            lit_flags,
            step_free_flags,
            is_road_flags,
            feed_group,
            dynamic_gate_mask,
        ):
            f.write(bytes(buf))
        for arr in (corridor_idx, repair_idx, rev_offsets, rev_sources, rev_to_fwd_edge):
            f.write(_to_le_bytes(arr))


def _round_point(pt: Sequence[Any], precision: int = 5) -> List[float]:
    return [round(float(v), precision) for v in pt]


def _dedupe_ring_or_line(
    coords: Sequence[Sequence[Any]],
    is_ring: bool,
    precision: int = 5,
) -> Tuple[List[List[float]], bool]:
    """Round coordinates and drop consecutive duplicates while preserving valid GeoJSON geometry."""
    rounded = [_round_point(p, precision) for p in coords]
    if not rounded:
        return [], False
    out: List[List[float]] = [rounded[0]]
    for pt in rounded[1:]:
        if pt != out[-1]:
            out.append(pt)
    if is_ring:
        if len(out) < 4:
            return rounded, False
        if out[0] != out[-1]:
            out.append(out[0])
        return out, False
    # LineString: preserve at least 2 points for valid GeoJSON geometry; flag if zero-length.
    if len(out) < 2 and len(rounded) >= 2:
        return [rounded[0], rounded[-1]], True
    return out, False


def _slim_geometry(geom: Dict[str, Any], precision: int = 5) -> Tuple[Dict[str, Any], bool]:
    """Round geometry coordinates to `precision` decimals and drop consecutive duplicate points."""
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    degenerate = False
    if gtype == "Point":
        new_coords: Any = _round_point(coords, precision)
    elif gtype == "LineString":
        new_coords, degenerate = _dedupe_ring_or_line(coords, is_ring=False, precision=precision)
    elif gtype == "MultiLineString":
        parts = []
        for line in coords:
            p, d = _dedupe_ring_or_line(line, is_ring=False, precision=precision)
            parts.append(p)
            degenerate = degenerate or d
        new_coords = parts
    elif gtype == "Polygon":
        new_coords = [_dedupe_ring_or_line(ring, is_ring=True, precision=precision)[0] for ring in coords]
    elif gtype == "MultiPolygon":
        new_coords = [
            [_dedupe_ring_or_line(ring, is_ring=True, precision=precision)[0] for ring in poly]
            for poly in coords
        ]
    else:
        return geom, False
    return {"type": gtype, "coordinates": new_coords}, degenerate


def write_city_bundle(
    city_dir: Path,
    city_meta: Dict[str, Any],
    nodes: Sequence[NodeRecord],
    wards: Sequence[WardRecord],
    pois: Sequence[PoiRecord],
    corridors: Sequence[CorridorRecord],
    repairs: Sequence[RepairRecord],
    edges: Sequence[EdgeInput],
    preset_sweeps: Sequence[Dict[str, Any]],
) -> Tuple[Path, Path, Path]:
    """
    Write city_graph.sqlite, city_csr.bin, and base_map.geojson in complete 1-to-1 alignment.

    Enforces sorted directed_edges (u_idx, v_idx, eid) -> edge_idx = 0..E-1 and closes
    SQLite with PRAGMA journal_mode = DELETE; VACUUM; for Render read-only safety.
    """
    city_dir.mkdir(parents=True, exist_ok=True)
    sqlite_path = city_dir / "city_graph.sqlite"
    csr_path = city_dir / "city_csr.bin"
    geojson_path = city_dir / "base_map.geojson"

    # Build cleanly into a staging SQLite file, then replace atomically (handles transient Windows AV locks)
    tmp_sqlite = city_dir / "city_graph.sqlite.tmp"
    for base in (sqlite_path, tmp_sqlite):
        for ext in ("-wal", "-shm", "-journal"):
            p = Path(str(base) + ext)
            if p.exists():
                for _ in range(5):
                    try:
                        p.unlink()
                        break
                    except PermissionError:
                        time.sleep(0.4)
    if tmp_sqlite.exists():
        tmp_sqlite.unlink()

    sorted_edges = sorted(edges, key=lambda e: (e.u_idx, e.v_idx, e.eid))
    corridor_to_idx = {c.corridor_id: c.corridor_idx for c in corridors}
    repair_to_idx = {r.repair_id: r.repair_idx for r in repairs}

    conn = sqlite3.connect(str(tmp_sqlite))
    try:
        conn.executescript(SCHEMA_SQL)
        conn.execute(
            """
            INSERT INTO city_meta (
                city_id, display_name, bbox_json, center_lon, center_lat, default_zoom,
                baked_at_iso, node_count, directed_edge_count, corridor_count,
                largest_scc_ratio, dead_corridors, has_full_gtfs,
                raw_edge_count, lit_osm_pct, step_osm_pct
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                city_meta["city_id"],
                city_meta["display_name"],
                json.dumps(city_meta["bbox"]),
                float(city_meta["center_lon"]),
                float(city_meta["center_lat"]),
                float(city_meta["default_zoom"]),
                city_meta["baked_at_iso"],
                len(nodes),
                len(sorted_edges),
                len(corridors),
                float(city_meta["largest_scc_ratio"]),
                int(city_meta["dead_corridors"]),
                int(city_meta["has_full_gtfs"]),
                int(city_meta.get("raw_edge_count", len(sorted_edges))),
                float(city_meta.get("lit_osm_pct", 100.0)),
                float(city_meta.get("step_osm_pct", 100.0)),
            ),
        )
        conn.executemany(
            "INSERT INTO nodes (node_idx, node_id, node_type, lon, lat) VALUES (?, ?, ?, ?, ?)",
            [(n.node_idx, n.node_id, n.node_type, n.lon, n.lat) for n in nodes],
        )
        conn.executemany(
            """
            INSERT INTO wards (ward_id, ward_name, centroid_idx, population, peak_demand, polygon_geojson)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [(w.ward_id, w.ward_name, w.centroid_idx, w.population, w.peak_demand, w.polygon_geojson) for w in wards],
        )
        conn.executemany(
            "INSERT INTO pois (poi_id, poi_name, poi_type, node_idx, er_capacity, lon, lat) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [(p.poi_id, p.poi_name, p.poi_type, p.node_idx, p.er_capacity, p.lon, p.lat) for p in pois],
        )
        conn.executemany(
            """
            INSERT INTO corridors (
                corridor_idx, corridor_id, display_name, ui_mode, lit, lit_source,
                step_free, step_source, disruption_tier, cut_rank_pct, static_caution_tier,
                repair_candidate, dynamic_gate_tag, default_fault_type, start_node_idx, geometry_geojson
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    c.corridor_idx,
                    c.corridor_id,
                    c.display_name,
                    c.ui_mode,
                    c.lit,
                    c.lit_source,
                    c.step_free,
                    c.step_source,
                    c.disruption_tier,
                    c.cut_rank_pct,
                    c.static_caution_tier,
                    c.repair_candidate,
                    c.dynamic_gate_tag,
                    c.default_fault_type,
                    c.start_node_idx,
                    c.geometry_geojson,
                )
                for c in corridors
            ],
        )
        conn.executemany(
            """
            INSERT INTO repair_candidates (
                repair_idx, repair_id, display_name, primary_corridor, est_cost_tier, lon, lat
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (r.repair_idx, r.repair_id, r.display_name, r.primary_corridor, r.est_cost_tier, r.lon, r.lat)
                for r in repairs
            ],
        )
        conn.executemany(
            """
            INSERT INTO directed_edges (
                edge_idx, eid, corridor_id, u_idx, v_idx, solver_mode, base_time_min,
                capacity, lit, step_free, disruption_tier, cut_threshold_pct,
                static_caution, repair_id, dynamic_gate
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    idx,
                    e.eid,
                    e.corridor_id,
                    e.u_idx,
                    e.v_idx,
                    e.solver_mode,
                    e.base_time_min,
                    e.capacity,
                    e.lit,
                    e.step_free,
                    e.disruption_tier,
                    e.cut_threshold_pct,
                    e.static_caution,
                    e.repair_id,
                    e.dynamic_gate,
                )
                for idx, e in enumerate(sorted_edges)
            ],
        )
        conn.executemany(
            """
            INSERT INTO preset_sweeps (
                sweep_key, mode, gtfs_mode, severity_pct, use_crowding, use_caution,
                repair_id, essential_access_pct, isolated_wards, effective_travel_min,
                effective_er_min, safe_lit_share_pct, step_free_share_pct,
                max_edge_load_ratio, payload_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    s["sweep_key"],
                    s["mode"],
                    s["gtfs_mode"],
                    float(s["severity_pct"]),
                    int(s["use_crowding"]),
                    int(s["use_caution"]),
                    s["repair_id"],
                    float(s["essential_access_pct"]),
                    int(s["isolated_wards"]),
                    float(s["effective_travel_min"]),
                    float(s["effective_er_min"]),
                    float(s["safe_lit_share_pct"]),
                    float(s["step_free_share_pct"]),
                    float(s["max_edge_load_ratio"]),
                    s["payload_json"],
                )
                for s in preset_sweeps
            ],
        )
        conn.commit()
        conn.execute("PRAGMA journal_mode = DELETE;")
        conn.execute("PRAGMA optimize;")
        conn.execute("VACUUM;")
        conn.commit()
    finally:
        conn.close()

    for _ in range(8):
        try:
            os.replace(str(tmp_sqlite), str(sqlite_path))
            break
        except PermissionError:
            time.sleep(0.5)
    else:
        os.replace(str(tmp_sqlite), str(sqlite_path))

    write_csr_binary(
        csr_path,
        num_nodes=len(nodes),
        num_corridors=len(corridors),
        num_repairs=len(repairs),
        num_wards=len(wards),
        sorted_edges=sorted_edges,
        corridor_to_idx=corridor_to_idx,
        repair_to_idx=repair_to_idx,
    )

    features: List[Dict[str, Any]] = []
    zero_len_lines = 0
    for c in corridors:
        props: Dict[str, Any] = {
            "feature_kind": "corridor",
            "corridor_id": c.corridor_id,
            "display_name": c.display_name,
            "ui_mode": c.ui_mode,
            "lit": bool(c.lit),
            "lit_source": c.lit_source,
            "step_free": bool(c.step_free),
            "step_source": c.step_source,
            "disruption_tier": c.disruption_tier,
        }
        if c.default_fault_type and c.default_fault_type != "lane_cut":
            props["default_fault_type"] = c.default_fault_type
        if c.cut_rank_pct != 999.0:
            props["cut_rank_pct"] = c.cut_rank_pct
        if c.static_caution_tier:
            props["static_caution_tier"] = c.static_caution_tier
        if c.repair_candidate:
            props["repair_id"] = c.repair_candidate
        if c.dynamic_gate_tag:
            props["dynamic_gate_tag"] = c.dynamic_gate_tag
        slim_geom, is_degenerate = _slim_geometry(json.loads(c.geometry_geojson), precision=5)
        if is_degenerate:
            zero_len_lines += 1
        features.append(
            {
                "type": "Feature",
                "id": c.corridor_id,
                "geometry": slim_geom,
                "properties": props,
            }
        )
    if zero_len_lines:
        print(
            f"[db_schema] Warning: {zero_len_lines} corridor LineString(s) collapse to zero length at 5 decimal places",
            file=sys.stderr,
        )
    for w in wards:
        slim_poly, _ = _slim_geometry(json.loads(w.polygon_geojson), precision=5)
        features.append(
            {
                "type": "Feature",
                "id": w.ward_id,
                "geometry": slim_poly,
                "properties": {
                    "feature_kind": "ward",
                    "ward_id": w.ward_id,
                    "ward_name": w.ward_name,
                    "population": w.population,
                    "peak_demand": w.peak_demand,
                },
            }
        )
    for p in pois:
        features.append(
            {
                "type": "Feature",
                "id": p.poi_id,
                "geometry": {"type": "Point", "coordinates": _round_point((p.lon, p.lat), precision=5)},
                "properties": {
                    "feature_kind": "poi",
                    "poi_id": p.poi_id,
                    "poi_name": p.poi_name,
                    "poi_type": p.poi_type,
                    "er_capacity": p.er_capacity,
                },
            }
        )

    gj_bytes = json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")).encode("utf-8")
    geojson_path.write_bytes(gj_bytes)
    geojson_path.with_suffix(".geojson.gz").write_bytes(gzip.compress(gj_bytes, compresslevel=9, mtime=0))
    return sqlite_path, csr_path, geojson_path
