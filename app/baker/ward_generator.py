"""Generate ~20-25 spatially clustered municipal demand zones from raw ward GeoJSONs."""

from __future__ import annotations

import json
import math
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
from scipy.spatial import ConvexHull, cKDTree


def _extract_outer_rings(geom: dict) -> list[list[tuple[float, float]]]:
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    rings: list[list[tuple[float, float]]] = []
    if gtype == "Polygon" and coords:
        rings.append([(float(p[0]), float(p[1])) for p in coords[0]])
    elif gtype == "MultiPolygon":
        for poly in coords:
            if poly and poly[0]:
                rings.append([(float(p[0]), float(p[1])) for p in poly[0]])
    return rings


def _convex_polygon_geojson(pts: Sequence[tuple[float, float]], max_pts: int = 32) -> str:
    arr = np.asarray(pts, dtype=float)
    if len(arr) >= 3:
        try:
            hull = ConvexHull(arr)
            ring = [[round(float(arr[i, 0]), 5), round(float(arr[i, 1]), 5)] for i in hull.vertices]
            if len(ring) > max_pts:
                step = max(1, len(ring) // max_pts)
                ring = ring[::step]
            ring.append(ring[0])
            return json.dumps({"type": "Polygon", "coordinates": [ring]})
        except Exception:
            pass
    cx, cy = float(arr[:, 0].mean()), float(arr[:, 1].mean())
    d = 0.005
    ring = [
        [round(cx - d, 5), round(cy - d, 5)],
        [round(cx + d, 5), round(cy - d, 5)],
        [round(cx + d, 5), round(cy + d, 5)],
        [round(cx - d, 5), round(cy + d, 5)],
        [round(cx - d, 5), round(cy - d, 5)],
    ]
    return json.dumps({"type": "Polygon", "coordinates": [ring]})


def _deterministic_kmeans(coords: np.ndarray, k: int, iters: int = 25) -> np.ndarray:
    """Deterministic farthest-first initialization + Lloyd K-Means (zero randomness)."""
    n = len(coords)
    k = min(k, n)
    # Seed 0 = closest to mean center, then farthest-first
    center0 = coords.mean(axis=0)
    d0 = np.sum((coords - center0) ** 2, axis=1)
    chosen = [int(np.argmin(d0))]
    min_d2 = np.sum((coords - coords[chosen[0]]) ** 2, axis=1)
    for _ in range(1, k):
        nxt = int(np.argmax(min_d2))
        chosen.append(nxt)
        min_d2 = np.minimum(min_d2, np.sum((coords - coords[nxt]) ** 2, axis=1))

    centroids = coords[chosen].copy()
    labels = np.zeros(n, dtype=int)
    for _ in range(iters):
        dists = np.sum((coords[:, None, :] - centroids[None, :, :]) ** 2, axis=2)
        new_labels = np.argmin(dists, axis=1)
        if np.array_equal(new_labels, labels):
            break
        labels = new_labels
        for j in range(k):
            mask = labels == j
            if np.any(mask):
                centroids[j] = coords[mask].mean(axis=0)
    return labels


def build_clustered_wards(
    wards_geojson_path: Path | None,
    bbox: tuple[float, float, float, float],
    scc_node_xy: np.ndarray,
    scc_node_indices: Sequence[int],
    n_clusters: int = 24,
    excluded_node_indices: Sequence[int] | None = None,
    node_degrees: dict[int, int] | None = None,
) -> list[dict[str, Any]]:
    """
    Cluster detailed municipal wards inside bbox into ~20-25 demand zones, snapping
    centroids to main-SCC road nodes (Anti-Stub Guard preserves ward reachability).
    Falls back cleanly to grid clusters if wards_geojson_path is absent.
    """
    min_lon, min_lat, max_lon, max_lat = bbox
    raw_wards: list[dict[str, Any]] = []

    if wards_geojson_path and wards_geojson_path.exists():
        gj = json.loads(wards_geojson_path.read_text(encoding="utf-8"))
        for idx, feat in enumerate(gj.get("features", [])):
            geom = feat.get("geometry") or {}
            rings = _extract_outer_rings(geom)
            if not rings:
                continue
            pts = [pt for ring in rings for pt in ring]
            cx = sum(p[0] for p in pts) / len(pts)
            cy = sum(p[1] for p in pts) / len(pts)
            if not (min_lon <= cx <= max_lon and min_lat <= cy <= max_lat):
                continue
            props = feat.get("properties") or {}
            pop_raw = props.get("TOT_P") or props.get("total_pop") or props.get("TotalPop") or props.get("population") or 25000
            try:
                pop = max(1000, int(float(pop_raw)))
            except (TypeError, ValueError):
                pop = 25000
            wname = str(props.get("ward_name") or props.get("WardName") or props.get("name") or f"Ward {idx + 1}").strip()
            raw_wards.append({"cx": cx, "cy": cy, "pop": pop, "name": wname, "pts": pts})

    if not raw_wards:
        # Synthetic bbox grid fallback (schema_adapter compatible)
        cols = max(3, int(round(math.sqrt(n_clusters))))
        rows = max(2, int(math.ceil(n_clusters / cols)))
        dlon = (max_lon - min_lon) / cols
        dlat = (max_lat - min_lat) / rows
        for r in range(rows):
            for c in range(cols):
                cx = min_lon + (c + 0.5) * dlon
                cy = min_lat + (r + 0.5) * dlat
                pts = [
                    (cx - dlon * 0.48, cy - dlat * 0.48),
                    (cx + dlon * 0.48, cy - dlat * 0.48),
                    (cx + dlon * 0.48, cy + dlat * 0.48),
                    (cx - dlon * 0.48, cy + dlat * 0.48),
                ]
                raw_wards.append({"cx": cx, "cy": cy, "pop": 30000, "name": f"Zone {r * cols + c + 1}", "pts": pts})

    coords = np.array([[w["cx"], w["cy"]] for w in raw_wards], dtype=float)
    labels = _deterministic_kmeans(coords, k=n_clusters)

    groups: dict[int, list[dict[str, Any]]] = {}
    for w, lbl in zip(raw_wards, labels.tolist(), strict=True):
        groups.setdefault(lbl, []).append(w)

    # Order deterministically north-to-south, west-to-east
    ordered_groups = sorted(
        groups.values(),
        key=lambda grp: (-sum(x["cy"] for x in grp) / len(grp), sum(x["cx"] for x in grp) / len(grp)),
    )

    mean_pop = sum(sum(x["pop"] for x in g) for g in ordered_groups) / max(len(ordered_groups), 1)
    # Scale node snap in meters around mean lat
    cos_lat = math.cos(math.radians((min_lat + max_lat) / 2.0))
    scc_m = np.column_stack([scc_node_xy[:, 0] * cos_lat * 111320.0, scc_node_xy[:, 1] * 111320.0])
    tree = cKDTree(scc_m)
    excluded = set(excluded_node_indices or ())
    k_q = min(64, len(scc_node_indices))

    out_wards: list[dict[str, Any]] = []
    for z_num, grp in enumerate(ordered_groups, start=1):
        cx = sum(x["cx"] for x in grp) / len(grp)
        cy = sum(x["cy"] for x in grp) / len(grp)
        pop_sum = sum(x["pop"] for x in grp)
        # Scale peak commuter demand cleanly relative to road capacities (~280..680 per zone)
        demand = round(max(260.0, min(680.0, 440.0 * (pop_sum / max(mean_pop, 1.0)))), 1)

        # Pick the ward closest to cluster center as representative readable hub name
        rep = min(grp, key=lambda x: (x["cx"] - cx) ** 2 + (x["cy"] - cy) ** 2)
        zone_name = f"{rep['name']} Zone ({len(grp)}w)" if len(grp) > 1 else rep["name"]

        q_m = np.array([cx * cos_lat * 111320.0, cy * 111320.0])
        dists, nbrs = tree.query(q_m, k=k_q)
        dist_list = dists.tolist() if hasattr(dists, "__iter__") else [float(dists)]
        cand_list = nbrs.tolist() if hasattr(nbrs, "__iter__") else [int(nbrs)]
        nearest_dist = float(dist_list[0]) if dist_list else 0.0
        # Prefer SCC-interior nodes with deg >= 2 within a wider fallback radius before accepting a deg == 1 cul-de-sac
        fallback_radius_m = max(1500.0, nearest_dist * 5.0)
        best_deg2: int | None = None
        best_any: int | None = None
        for d_val, pos in zip(dist_list, cand_list, strict=True):
            cand = int(scc_node_indices[int(pos)])
            if cand in excluded:
                continue
            if best_any is None:
                best_any = cand
            if node_degrees is None or node_degrees.get(cand, 0) >= 2:
                if best_any == cand or float(d_val) <= fallback_radius_m:
                    best_deg2 = cand
                    break
        snap_node_idx = (
            best_deg2
            if best_deg2 is not None
            else (best_any if best_any is not None else int(scc_node_indices[int(cand_list[0])]))
        )
        excluded.add(snap_node_idx)

        all_pts = [pt for item in grp for pt in item["pts"]]
        out_wards.append(
            {
                "ward_id": f"W{z_num}",
                "ward_name": zone_name,
                "centroid_idx": snap_node_idx,
                "population": pop_sum,
                "peak_demand": demand,
                "polygon_geojson": _convex_polygon_geojson(all_pts),
            }
        )

    return out_wards
