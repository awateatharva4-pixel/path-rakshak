"""Pure-stdlib GeoJSON route stitching, itinerary collapsing, and operational overlays."""
from __future__ import annotations

import json
import re
from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from app.backend.data_store import CityContext

_BUS_LINK_NUM_RE = re.compile(r"^(Bus Link):\s*(\d.*)$")
_SOURCE_CONSERVATIVE_RANK: dict[str, int] = {
    "official_gis": 0,
    "osm_tag": 1,
    "assumed_transit": 2,
    "highway_proxy": 3,
}


def _format_step_display_name(raw_name: str) -> str:
    m = _BUS_LINK_NUM_RE.match(raw_name.strip())
    if m:
        return f"{m.group(1)}: Route {m.group(2)}"
    return raw_name


def _more_conservative_source(a: str, b: str) -> str:
    return a if _SOURCE_CONSERVATIVE_RANK.get(a, 1) >= _SOURCE_CONSERVATIVE_RANK.get(b, 1) else b


def _corridor_coords(corridor: Mapping[str, Any]) -> tuple[tuple[float, float], ...]:
    """Return corridor coordinates, lazily parsing geometry_geojson when needed."""
    cached = corridor.get("geometry_coords")
    if cached:
        return cached
    raw = corridor.get("geometry_geojson")
    if not raw:
        return ()
    geom = json.loads(raw)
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


def _corridor_geojson_coords(corridor: Mapping[str, Any]) -> list[list[float]]:
    """Return mutable GeoJSON LineString coordinates without caching parsed tuples in RAM."""
    cached = corridor.get("geometry_coords")
    if cached:
        return [[float(pt[0]), float(pt[1])] for pt in cached]
    raw = corridor.get("geometry_geojson")
    if not raw:
        return []
    geom = json.loads(raw)
    coords = geom.get("coordinates")
    if not coords:
        return []
    if geom.get("type") == "MultiLineString":
        flat: list[list[float]] = []
        for part in coords:
            for pt in part:
                flat.append([float(pt[0]), float(pt[1])])
        return flat
    return [[float(pt[0]), float(pt[1])] for pt in coords]


def stitch_edge_polyline(ctx: CityContext, edge_idx_list: Sequence[int]) -> list[list[float]]:
    """Stitch directed edge indices into a continuous [lon, lat] polyline using O(1) lookup."""
    if not edge_idx_list:
        return []
    corridor_idx_arr = ctx.csr.corridor_idx
    edge_u_idx = ctx.edge_u_idx
    targets = ctx.csr.targets
    corridors_by_idx = ctx.corridors_by_idx
    node_coords = ctx.node_coords

    out: list[list[float]] = []
    for ei in edge_idx_list:
        ci = corridor_idx_arr[ei]
        corridor = corridors_by_idx[ci] if 0 <= ci < len(corridors_by_idx) else {}
        coords = _corridor_coords(corridor)
        if coords:
            is_fwd = edge_u_idx[ei] == corridor.get("start_node_idx")
            seq = coords if is_fwd else reversed(coords)
            for pt in seq:
                pair = [float(pt[0]), float(pt[1])]
                if not out or out[-1][0] != pair[0] or out[-1][1] != pair[1]:
                    out.append(pair)
        else:
            u = edge_u_idx[ei]
            v = targets[ei]
            for nidx in (u, v):
                if 0 <= nidx < len(node_coords):
                    lon, lat = node_coords[nidx]
                    pair = [float(lon), float(lat)]
                    if not out or out[-1][0] != pair[0] or out[-1][1] != pair[1]:
                        out.append(pair)
    return out


def build_route_features(
    ctx: CityContext,
    edge_idx_list: Sequence[int],
    route_kind: str,
    extra_props: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build a GeoJSON FeatureCollection containing a single stitched route LineString."""
    coords = stitch_edge_polyline(ctx, edge_idx_list)
    if len(coords) < 2:
        return {"type": "FeatureCollection", "features": []}
    props: dict[str, Any] = {"route_kind": route_kind}
    if extra_props:
        props.update(extra_props)
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": props,
            }
        ],
    }


def _edge_time(
    ei: int,
    mults_or_times: Mapping[int, float] | Sequence[float] | None,
    base_times: Sequence[float],
) -> float:
    if mults_or_times is None:
        return float(base_times[ei])
    if isinstance(mults_or_times, Mapping):
        return float(mults_or_times.get(ei, base_times[ei]))
    return float(mults_or_times[ei])


def _oriented_edge_coords(ctx: CityContext, ei: int, corridor: Mapping[str, Any]) -> list[list[float]]:
    coords = _corridor_coords(corridor)
    if coords:
        is_fwd = ctx.edge_u_idx[ei] == corridor.get("start_node_idx")
        seq = coords if is_fwd else reversed(coords)
        return [[round(float(pt[0]), 6), round(float(pt[1]), 6)] for pt in seq]
    out: list[list[float]] = []
    for nidx in (ctx.edge_u_idx[ei], ctx.csr.targets[ei]):
        if 0 <= nidx < len(ctx.node_coords):
            lon, lat = ctx.node_coords[nidx]
            out.append([round(float(lon), 6), round(float(lat), 6)])
    return out


def build_itinerary_steps(
    ctx: CityContext,
    edge_idx_list: Sequence[int],
    flows: Sequence[float] | None,
    mults_or_times: Mapping[int, float] | Sequence[float] | None,
    *,
    flooded_edge_set: frozenset[int] | set[int] = frozenset(),
    include_coords: bool = True,
) -> list[dict[str, Any]]:
    """Collapse consecutive edges sharing (display_name, mode, lit, step_free, flooded) into ItineraryStep dicts."""
    if not edge_idx_list:
        return []
    corridor_idx_arr = ctx.csr.corridor_idx
    capacities = ctx.csr.capacities
    base_times = ctx.csr.base_times
    corridors_by_idx = ctx.corridors_by_idx
    edge_solver_modes = ctx.edge_solver_modes
    has_flood_set = bool(flooded_edge_set)

    steps: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None

    for ei in edge_idx_list:
        ci = corridor_idx_arr[ei]
        corridor = corridors_by_idx[ci] if 0 <= ci < len(corridors_by_idx) else {}
        cid = str(corridor.get("corridor_id", f"C_{ci}"))
        raw_name = str(corridor.get("display_name", cid))
        disp_name = _format_step_display_name(raw_name)
        mode = (
            edge_solver_modes[ei]
            if ei < len(edge_solver_modes) and edge_solver_modes[ei]
            else str(corridor.get("ui_mode", "road"))
        )
        lit = bool(corridor.get("lit", True))
        lit_source = str(corridor.get("lit_source", "highway_proxy"))
        step_free = bool(corridor.get("step_free", True))
        step_source = str(corridor.get("step_source", "highway_proxy"))
        is_flooded = has_flood_set and (ei in flooded_edge_set)
        edge_min = _edge_time(ei, mults_or_times, base_times)
        cap = capacities[ei] if ei < len(capacities) else 1.0
        f_val = float(flows[ei]) if (flows is not None and ei < len(flows)) else 0.0
        load_ratio = f_val / (cap if cap > 1.0 else 1.0)
        seg_pts = _oriented_edge_coords(ctx, ei, corridor) if include_coords else None

        if (
            cur is not None
            and cur["flooded"] == is_flooded
            and (
                cur["corridor_id"] == cid
                or (
                    cur["display_name"] == disp_name
                    and cur["mode"] == mode
                    and cur["lit"] == lit
                    and cur["step_free"] == step_free
                )
            )
        ):
            cur["_minutes_raw"] += edge_min
            if load_ratio > cur["_load_raw"]:
                cur["_load_raw"] = load_ratio
            cur["lit_source"] = _more_conservative_source(cur["lit_source"], lit_source)
            cur["step_source"] = _more_conservative_source(cur["step_source"], step_source)
            if include_coords and seg_pts:
                if cur["segment_coords"] is None:
                    cur["segment_coords"] = []
                existing: list[list[float]] = cur["segment_coords"]
                for pt in seg_pts:
                    if not existing or existing[-1][0] != pt[0] or existing[-1][1] != pt[1]:
                        existing.append(pt)
        else:
            step_coords: list[list[float]] | None = None
            if include_coords and seg_pts:
                step_coords = []
                for pt in seg_pts:
                    if not step_coords or step_coords[-1][0] != pt[0] or step_coords[-1][1] != pt[1]:
                        step_coords.append(pt)
            cur = {
                "step_idx": len(steps) + 1,
                "corridor_id": cid,
                "display_name": disp_name,
                "mode": mode,
                "lit": lit,
                "lit_source": lit_source,
                "step_free": step_free,
                "step_source": step_source,
                "flooded": is_flooded,
                "segment_coords": step_coords,
                "_minutes_raw": edge_min,
                "_load_raw": load_ratio,
            }
            steps.append(cur)

    for step in steps:
        step["minutes"] = round(step.pop("_minutes_raw"), 2)
        step["load_ratio"] = round(step.pop("_load_raw"), 2)
    return steps


def build_route_breadcrumb(steps: Sequence[dict[str, Any]]) -> list[str]:
    """Return compact ordered display names deduplicating adjacent repeats."""
    crumbs: list[str] = []
    for step in steps:
        label = str(step.get("display_name") or step.get("mode") or step.get("corridor_id") or "")
        if not label:
            continue
        if not crumbs or crumbs[-1] != label:
            crumbs.append(label)
    return crumbs


def build_disrupted_geojson(
    ctx: CityContext,
    disrupted_corridor_idxs: frozenset[int] | set[int] | Sequence[int],
    quorum_blocked_idxs: frozenset[int] | set[int] | Sequence[int],
) -> dict[str, Any]:
    """Build compact GeoJSON FeatureCollection of cut/quorum-blocked corridors."""
    blocked_set = set(quorum_blocked_idxs)
    all_idxs = sorted(set(disrupted_corridor_idxs) | blocked_set)
    corridors_by_idx = ctx.corridors_by_idx
    features: list[dict[str, Any]] = []

    for ci in all_idxs:
        if not (0 <= ci < len(corridors_by_idx)):
            continue
        corridor = corridors_by_idx[ci]
        if not corridor:
            continue
        coords = _corridor_geojson_coords(corridor)
        if len(coords) < 2:
            continue
        cid = str(corridor["corridor_id"])
        features.append(
            {
                "type": "Feature",
                "id": cid,
                "geometry": {
                    "type": "LineString",
                    "coordinates": coords,
                },
                "properties": {
                    "corridor_id": cid,
                    "display_name": str(corridor.get("display_name", cid)),
                    "status": "quorum_blocked" if ci in blocked_set else "disrupted",
                },
            }
        )
    return {"type": "FeatureCollection", "features": features}


def build_overlays(
    ctx: CityContext,
    active_result: dict[str, Any],
    naive_result: dict[str, Any] | None,
    top3: list[dict[str, Any]],
    pruned: list[dict[str, str]],
    roi_meta: dict[str, Any],
    police_opt_in: bool,
    active_corridor_idxs: frozenset[int] | set[int],
    origin_ward_id: str,
    od_er_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build strictly-labeled SIMULATED police, ER pre-alert, and planning ROI overlays."""
    corridor_loads: dict[int, float] = active_result.get("corridor_loads") or {}
    dark_on_route: list[tuple[float, int, dict[str, Any]]] = []
    dark_other: list[tuple[int, dict[str, Any]]] = []

    for ci, corridor in enumerate(ctx.corridors_by_idx):
        if not corridor or corridor.get("lit", True):
            continue
        if ci in active_corridor_idxs:
            dark_on_route.append((float(corridor_loads.get(ci, 0.0)), ci, corridor))
        elif len(dark_other) < 15:
            # ctx.corridors_by_idx is already in ascending ci order, so no full sort needed.
            dark_other.append((ci, corridor))

    dark_on_route.sort(key=lambda x: (-x[0], x[1]))

    dark_summary: list[dict[str, Any]] = []
    for _, _, corridor in dark_on_route[:15]:
        dark_summary.append(
            {
                "corridor_id": str(corridor["corridor_id"]),
                "display_name": str(corridor["display_name"]),
                "lit_source": str(corridor["lit_source"]),
                "on_active_route": True,
            }
        )
    if len(dark_summary) < 15:
        for _, corridor in dark_other[: 15 - len(dark_summary)]:
            dark_summary.append(
                {
                    "corridor_id": str(corridor["corridor_id"]),
                    "display_name": str(corridor["display_name"]),
                    "lit_source": str(corridor["lit_source"]),
                    "on_active_route": False,
                }
            )

    patrol_seg: str | None = None
    patrol_name: str | None = None
    if police_opt_in and dark_summary:
        top_dark = dark_summary[0]
        patrol_seg = top_dark["corridor_id"]
        patrol_name = top_dark["display_name"]
        if not top_dark["on_active_route"] and "(off-route watch)" not in patrol_name:
            patrol_name = f"{patrol_name} (off-route watch)"

    simulated_police = {
        "label": "SIMULATED",
        "active": bool(police_opt_in),
        "patrol_unit": "SIMULATED_PATROL_A9F2",
        "corridor_segment": patrol_seg,
        "display_name": patrol_name,
        "commuter_identity": None,
        "persistent_id": None,
        "dark_corridors_in_city": dark_summary,
    }

    # ER Pre-Alert Triage Table
    naive_er_by_ward: dict[str, float | None] = {}
    if naive_result:
        for wr in naive_result.get("ward_results") or ():
            naive_er_by_ward[str(wr["ward_id"])] = wr.get("er_eta_min")

    ward_results = active_result.get("ward_results") or []
    er_triage_rows: list[dict[str, Any]] = []
    for wr in ward_results:
        wid = str(wr["ward_id"])
        eta = wr.get("er_eta_min")
        naive_eta = naive_er_by_ward.get(wid)
        delta_min = (
            round(float(eta) - float(naive_eta), 2)
            if (eta is not None and naive_eta is not None)
            else None
        )
        er_triage_rows.append(
            {
                "ward_id": wid,
                "ward_name": str(wr["ward_name"]),
                "nearest_hospital_id": wr.get("best_er_id"),
                "hospital_name": wr.get("best_er_name"),
                "eta_min": eta,
                "naive_eta_min": naive_eta,
                "delta_min": delta_min,
                "reachable": eta is not None,
            }
        )

    def _ward_sort_key(row: dict[str, Any]) -> tuple[int, str]:
        wid = row["ward_id"]
        if wid.startswith("W") and wid[1:].isdigit():
            return (0, f"{int(wid[1:]):06d}")
        return (1, wid)

    er_triage_rows.sort(key=_ward_sort_key)

    # Lock selected_row strictly to origin_ward_id — never substitute another ward's hospital!
    selected_row: dict[str, Any] | None = None
    for row in er_triage_rows:
        if row["ward_id"] == origin_ward_id:
            selected_row = row
            break

    if od_er_override is not None:
        simulated_er = {
            "label": "SIMULATED",
            "active": bool(od_er_override.get("active", False)),
            "nearest_hospital_id": od_er_override.get("nearest_hospital_id"),
            "hospital_name": od_er_override.get("hospital_name"),
            "eta_min": od_er_override.get("eta_min"),
            "naive_eta_min": od_er_override.get("naive_eta_min"),
            "er_triage_rows": er_triage_rows,
            "persistent_ids": 0,
        }
    else:
        simulated_er = {
            "label": "SIMULATED",
            "active": bool(selected_row is not None and selected_row["reachable"]),
            "nearest_hospital_id": selected_row["nearest_hospital_id"] if selected_row else None,
            "hospital_name": selected_row["hospital_name"] if selected_row else None,
            "eta_min": selected_row["eta_min"] if selected_row else None,
            "naive_eta_min": selected_row["naive_eta_min"] if selected_row else None,
            "er_triage_rows": er_triage_rows,
            "persistent_ids": 0,
        }

    ranked_top3: list[dict[str, Any]] = []
    for idx, item in enumerate(top3[:3], start=1):
        entry = dict(item)
        entry["rank"] = idx
        ranked_top3.append(entry)

    simulated_roi = {
        "label": "SIMULATED",
        "top3": ranked_top3,
        "pruned_candidates": list(pruned),
        "total_disrupted_candidates": int(roi_meta.get("total_disrupted_candidates", 0)),
        "shortlist_evaluated_with_msa": int(roi_meta.get("shortlist_evaluated_with_msa", 0)),
        "pruning_method": str(
            roi_meta.get("pruning_method", "static_reachability_prescreen_then_delta_msa")
        ),
    }

    return {
        "simulated_police_a9f2": simulated_police,
        "simulated_er_pre_alert": simulated_er,
        "simulated_planning_roi": simulated_roi,
    }
