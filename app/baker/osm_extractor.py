"""Extract OSM roads, walkways, bridges, waterways, POIs, and bus metadata from cached Overpass JSON."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

import numpy as np
from scipy.spatial import cKDTree

DEFAULT_SPEED_KMH = {
    "motorway": 55.0,
    "motorway_link": 40.0,
    "trunk": 45.0,
    "trunk_link": 35.0,
    "primary": 35.0,
    "primary_link": 28.0,
    "secondary": 28.0,
    "secondary_link": 22.0,
    "tertiary": 22.0,
    "tertiary_link": 18.0,
    "unclassified": 16.0,
    "residential": 15.0,
    "living_street": 10.0,
    "pedestrian": 5.0,
    "footway": 4.5,
    "path": 4.5,
    "steps": 3.0,
}

DEFAULT_CAPACITY = {
    "motorway": 1100.0,
    "motorway_link": 850.0,
    "trunk": 900.0,
    "trunk_link": 700.0,
    "primary": 700.0,
    "primary_link": 550.0,
    "secondary": 520.0,
    "secondary_link": 420.0,
    "tertiary": 380.0,
    "tertiary_link": 320.0,
    "unclassified": 280.0,
    "residential": 260.0,
    "living_street": 220.0,
    "pedestrian": 240.0,
    "footway": 220.0,
    "path": 200.0,
    "steps": 180.0,
}

BACKBONE_HIGHWAYS = {
    "motorway",
    "motorway_link",
    "trunk",
    "trunk_link",
    "primary",
    "primary_link",
    "secondary",
    "secondary_link",
    "tertiary",
    "tertiary_link",
}


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def simplify_coords(coords: Sequence[Tuple[float, float]], tol_deg: float = 0.00005) -> List[List[float]]:
    """Douglas-Peucker simplification (~5m) keeping 5-decimal coordinates."""
    if len(coords) <= 2:
        return [[round(c[0], 5), round(c[1], 5)] for c in coords]

    def perp_dist(pt: Tuple[float, float], a: Tuple[float, float], b: Tuple[float, float]) -> float:
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == 0.0 and dy == 0.0:
            return math.hypot(pt[0] - a[0], pt[1] - a[1])
        t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)
        t = max(0.0, min(1.0, t))
        return math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))

    stack = [(0, len(coords) - 1)]
    keep = [False] * len(coords)
    keep[0] = True
    keep[-1] = True
    while stack:
        s_i, e_i = stack.pop()
        if e_i - s_i <= 1:
            continue
        max_d, max_idx = -1.0, -1
        for i in range(s_i + 1, e_i):
            d = perp_dist(coords[i], coords[s_i], coords[e_i])
            if d > max_d:
                max_d, max_idx = d, i
        if max_d > tol_deg and max_idx > 0:
            keep[max_idx] = True
            stack.append((s_i, max_idx))
            stack.append((max_idx, e_i))
    return [[round(coords[i][0], 5), round(coords[i][1], 5)] for i in range(len(coords)) if keep[i]]


def _parse_maxspeed(val: Optional[str], hw: str) -> float:
    if val:
        digits = "".join(ch for ch in str(val).split(";")[0] if ch.isdigit() or ch == ".")
        if digits:
            try:
                spd = float(digits)
                if 3.0 <= spd <= 100.0:
                    return spd
            except ValueError:
                pass
    return DEFAULT_SPEED_KMH.get(hw, 18.0)


def _parse_capacity(tags: dict, hw: str) -> float:
    cap = DEFAULT_CAPACITY.get(hw, 260.0)
    lanes_raw = tags.get("lanes")
    if lanes_raw:
        digits = "".join(ch for ch in str(lanes_raw).split(";")[0] if ch.isdigit() or ch == ".")
        if digits:
            try:
                lanes = max(1.0, min(8.0, float(digits)))
                cap *= lanes / 2.0
            except ValueError:
                pass
    return round(cap, 1)


def _is_step_free(tags: dict, hw: str) -> Tuple[int, str]:
    if hw == "steps" or str(tags.get("wheelchair", "")).lower() == "no":
        return 0, "osm_tag"
    inc = str(tags.get("incline", "")).strip().lower()
    if inc in ("up", "down", "steep"):
        return 0, "osm_tag"
    if inc.endswith("%"):
        try:
            if abs(float(inc[:-1])) >= 10.0:
                return 0, "osm_tag"
        except ValueError:
            pass
    if str(tags.get("wheelchair", "")).lower() == "yes":
        return 1, "osm_tag"
    return 1, "highway_proxy"


_HOSPITAL_EXCLUDE_RE = re.compile(
    r"dental|tooth|teeth|dentist|orthodont|\beye\b|ophthalm|nethralaya|netralaya"
    r"|\bent\b|\bskin\b|derma|cosmetic|\bhair\b|pathlab|pathlabs|diagnostic"
    r"|laboratory|\blabs?\b|\bclinic\b|dispensary|ayurved|homeopath|homoeopath"
    r"|unani|siddha|vaidya|naturopath|\bvet\b|veterinary|animal|\bpets?\b"
    r"|physio|pharmacy|medical\s+store|blood\s+bank|nursing\s+home",
    re.IGNORECASE,
)
_HOSPITAL_EXCLUDE_HEALTHCARE = {
    "dentist",
    "clinic",
    "optometrist",
    "laboratory",
    "pharmacy",
    "physiotherapist",
    "alternative",
    "blood_bank",
    "blood_donation",
    "veterinary",
}
_HOSPITAL_MAJOR_RE = re.compile(
    r"multi.?special|general\s+hospital|medical\s+college|trauma|nimhans|victoria"
    r"|bowring|st\.?\s*john|manipal|apollo|fortis|ramaiah|jayadeva|narayana|sakra"
    r"|columbia|\baster\b|baptist|kidwai|hosmat|chinmaya|\bsagar\b|\bjain\b"
    r"|mallige|cloudnine|command\s+hospital|\bk\.?\s*c\.?\s*general\b|vanivilas|\bminto\b",
    re.IGNORECASE,
)
_HOSPITAL_TERTIARY_RE = re.compile(
    r"general\s+hospital|medical\s+college|trauma|nimhans|victoria|bowring"
    r"|st\.?\s*john|jayadeva|kidwai|command\s+hospital|\bk\.?\s*c\.?\s*general\b|vanivilas",
    re.IGNORECASE,
)
_HOSPITAL_OPHTHALM_ALLOW_RE = re.compile(r"\bminto\b", re.IGNORECASE)
_HOSPITAL_NURSING_OR_CLINIC_RE = re.compile(r"nursing\s+home|\bclinic\b", re.IGNORECASE)

_SCHOOL_EXCLUDE_RE = re.compile(
    r"\bhostel\b|\bdorms?\b|\bdormitory\b|\bpg\b|paying\s+guest|admin\s+office"
    r"|administration|career\s+institute|\bcoaching\b|\btuition\b|\bdental\b|\bparking\b",
    re.IGNORECASE,
)
_SCHOOL_PREMIER_RE = re.compile(r"\biit\b|\biisc\b|indian\s+institute\s+of\s+(?:science|technology)", re.IGNORECASE)
_SCHOOL_CORE_RE = re.compile(
    r"public\s+school|high\s+school|vidyalaya|kendriya|\bdps\b|delhi\s+public"
    r"|bishop|\bst\.?\s+|\bnational\b",
    re.IGNORECASE,
)
_SCHOOL_ENGG_RE = re.compile(r"engineering|institute\s+of\s+technology", re.IGNORECASE)

_MARKET_EXCLUDE_RE = re.compile(
    r"\broad\b|\bcross\b|\bstalls?\b|\bfootpath\b|\bvendors?\b|\bfurniture\b"
    r"|\bhomemart\b|\bshowroom\b|\bparking\b",
    re.IGNORECASE,
)
_MARKET_MAJOR_RE = re.compile(
    r"k\.?\s*r\.?\s*market|city\s+market|russell|gandhi\s+bazaar|malleswaram|jayanagar|apmc",
    re.IGNORECASE,
)
_MARKET_KEYWORD_RE = re.compile(r"\bmarket\b|\bbazaars?\b|\bbazar\b|\bmandi\b|shopping\s+complex|hopcoms", re.IGNORECASE)
_MARKET_CHAIN_RE = re.compile(
    r"reliance\s+fresh|relaince\s+fresh|dmart|d-mart|\bmore\b|supermarket|hypermarket|big\s+bazaar|spencer",
    re.IGNORECASE,
)

_NOTABLE_TAG_KEYS = (
    "wikipedia",
    "wikidata",
    "website",
    "contact:website",
    "phone",
    "contact:phone",
    "opening_hours",
    "operator",
    "addr:street",
    "addr:full",
)


def _parse_beds(val: Any) -> int:
    if val is None:
        return 0
    m = re.search(r"\d+", str(val))
    if not m:
        return 0
    try:
        beds = int(m.group(0))
        return beds if 0 < beds <= 10000 else 0
    except ValueError:
        return 0


def _classify_and_score_poi(tags: dict, name: str, lon: float, lat: float) -> Optional[Dict[str, Any]]:
    """Filter non-relevant POIs and return scored POI dict with richness tie-break metadata."""
    am = str(tags.get("amenity", "")).strip().lower()
    hc = str(tags.get("healthcare", "")).strip().lower()
    shop = str(tags.get("shop", "")).strip().lower()
    is_emergency = str(tags.get("emergency", "")).strip().lower() == "yes"
    beds = _parse_beds(tags.get("beds"))
    has_wiki = 1 if (tags.get("wikipedia") or tags.get("wikidata")) else 0
    notability = sum(1 for k in _NOTABLE_TAG_KEYS if tags.get(k))
    tag_count = len(tags)

    if am in ("hospital", "clinic") or hc == "hospital":
        if hc in _HOSPITAL_EXCLUDE_HEALTHCARE and not (hc == "clinic" and is_emergency):
            return None
        if am == "clinic" and not is_emergency:
            return None
        excl_matches = list(_HOSPITAL_EXCLUDE_RE.finditer(name))
        if excl_matches:
            # Allow nursing homes/clinics only when explicitly emergency=yes, and Minto govt hospital
            if _HOSPITAL_OPHTHALM_ALLOW_RE.search(name) and not re.search(
                r"dental|tooth|teeth|pathlab|diagnostic|laboratory|\blabs?\b|\bclinic\b|pharmacy|veterinary|\bvet\b|ayurved|homeopath|homoeopath|unani|siddha|vaidya",
                name,
                re.IGNORECASE,
            ):
                pass
            elif is_emergency and all(_HOSPITAL_NURSING_OR_CLINIC_RE.fullmatch(m.group(0)) for m in excl_matches):
                pass
            else:
                return None

        is_major_hosp = bool(_HOSPITAL_MAJOR_RE.search(name))
        is_tertiary = bool(_HOSPITAL_TERTIARY_RE.search(name))
        score = (100 if is_emergency else 0) + (40 if (am == "hospital" or hc == "hospital") else 0)
        if beds > 0:
            score += min(80, int(round(math.sqrt(beds) * 3.0)))
        if is_major_hosp:
            score += 50
        if is_tertiary:
            score += 15
        if re.search(r"\bhospital\b", name, re.IGNORECASE):
            score += 10

        if am == "clinic" and is_emergency:
            er_cap = 60
        elif is_tertiary or score >= 160 or beds >= 300:
            base = 160 + beds // 10 if beds >= 200 else 180 + max(0, score - 140) // 2
            er_cap = max(180, min(250, base))
        elif is_major_hosp:
            base = 145 + beds // 12 if beds > 0 else 150 + max(0, score - 90) // 2
            er_cap = max(140, min(195, base))
        else:
            base = 100 + beds // 8 if beds > 0 else 100 + max(0, score - 40) // 2
            er_cap = max(100, min(140, base))

        return {
            "name": name,
            "type": "hospital",
            "lon": lon,
            "lat": lat,
            "er_capacity": er_cap,
            "score": score,
            "has_emergency": 1 if is_emergency else 0,
            "beds": beds,
            "has_wiki": has_wiki,
            "notability": notability,
            "tag_count": tag_count,
        }

    if am in ("school", "college", "university"):
        if str(tags.get("building", "")).strip().lower() in ("dormitory", "office"):
            return None
        if _SCHOOL_EXCLUDE_RE.search(name):
            return None

        score = 70 if am == "university" else (60 if am == "college" else 50)
        if _SCHOOL_PREMIER_RE.search(name):
            score += 60
        if _SCHOOL_CORE_RE.search(name):
            score += 40
        if _SCHOOL_ENGG_RE.search(name):
            score += 35
        if re.search(r"\bcollege\b|\bschool\b", name, re.IGNORECASE):
            score += 10

        return {
            "name": name,
            "type": "school",
            "lon": lon,
            "lat": lat,
            "er_capacity": 0,
            "score": score,
            "has_emergency": 0,
            "beds": 0,
            "has_wiki": has_wiki,
            "notability": notability,
            "tag_count": tag_count,
        }

    if am == "marketplace" or shop in ("supermarket", "department_store"):
        if _MARKET_EXCLUDE_RE.search(name):
            return None

        score = 80 if am == "marketplace" else (35 if shop == "supermarket" else 30)
        if _MARKET_MAJOR_RE.search(name):
            score += 50
        if _MARKET_KEYWORD_RE.search(name):
            score += 25
        if _MARKET_CHAIN_RE.search(name):
            score += 10

        return {
            "name": name,
            "type": "market",
            "lon": lon,
            "lat": lat,
            "er_capacity": 0,
            "score": score,
            "has_emergency": 0,
            "beds": 0,
            "has_wiki": has_wiki,
            "notability": notability,
            "tag_count": tag_count,
        }

    return None


def extract_osm_data(
    raw_dir: Path,
    bbox: Tuple[float, float, float, float],
    max_nodes_budget: int = 12000,
) -> Dict[str, Any]:
    """Load cached Overpass tiles + POIs/water/bus into clean deduplicated structures."""
    min_lon, min_lat, max_lon, max_lat = bbox
    osm_nodes: Dict[int, Tuple[float, float]] = {}
    osm_ways: Dict[int, dict] = {}

    raw_ways_buf: List[dict] = []
    for tile in sorted(raw_dir.glob("osm_roads_*.json")):
        data = json.loads(tile.read_text(encoding="utf-8"))
        for el in data.get("elements", []):
            if el.get("type") == "node":
                osm_nodes[el["id"]] = (float(el["lon"]), float(el["lat"]))
            elif el.get("type") == "way":
                tags = el.get("tags") or {}
                if "highway" in tags and len(el.get("nodes", [])) >= 2:
                    raw_ways_buf.append(el)

    for el in raw_ways_buf:
        tags = el.get("tags") or {}
        # Clip ways strictly to contiguous node runs inside bbox so sub-city bakes stay true to bbox
        run: List[int] = []
        sub_idx = 0
        for nid in el["nodes"]:
            xy = osm_nodes.get(nid)
            if xy is not None and min_lon <= xy[0] <= max_lon and min_lat <= xy[1] <= max_lat:
                run.append(nid)
            else:
                if len(run) >= 2:
                    key = el["id"] * 100 + sub_idx if sub_idx else el["id"]
                    osm_ways[key] = {"id": key, "orig_id": el["id"], "nodes": run, "tags": tags}
                    sub_idx += 1
                run = []
        if len(run) >= 2:
            key = el["id"] * 100 + sub_idx if sub_idx else el["id"]
            osm_ways[key] = {"id": key, "orig_id": el["id"], "nodes": run, "tags": tags}

    # Collect raw telemetry counts before filtering
    raw_edge_count = 0
    raw_lit_tagged = 0
    raw_step_tagged = 0
    for w in osm_ways.values():
        tags = w.get("tags") or {}
        hw = tags.get("highway", "")
        segs = max(1, len(w["nodes"]) - 1)
        raw_edge_count += segs * 2
        if str(tags.get("lit", "")).lower() in ("yes", "no"):
            raw_lit_tagged += segs * 2
        _, step_src = _is_step_free(tags, hw)
        if step_src == "osm_tag":
            raw_step_tagged += segs * 2

    lit_osm_pct = round(100.0 * raw_lit_tagged / max(raw_edge_count, 1), 2)
    step_osm_pct = round(100.0 * raw_step_tagged / max(raw_edge_count, 1), 2)

    # Parse bus routes/stops first so bus-route ways are always preserved
    bus_meta_path = raw_dir / "osm_bus_meta.json"
    bus_data = json.loads(bus_meta_path.read_text(encoding="utf-8")) if bus_meta_path.exists() else {"elements": []}
    bus_way_ids: Set[int] = set()
    osm_bus_stops: List[Dict[str, Any]] = []
    osm_bus_routes: List[List[int]] = []
    for el in bus_data.get("elements", []):
        et = el.get("type")
        if et == "node" and (el.get("tags") or {}).get("highway") == "bus_stop":
            lon, lat = float(el["lon"]), float(el["lat"])
            if min_lon <= lon <= max_lon and min_lat <= lat <= max_lat:
                osm_bus_stops.append(
                    {
                        "id": el["id"],
                        "name": (el.get("tags") or {}).get("name") or f"Bus Stop {el['id']}",
                        "lon": lon,
                        "lat": lat,
                    }
                )
        elif et == "relation":
            stop_seq: List[int] = []
            for m in el.get("members", []):
                if m.get("type") == "way":
                    bus_way_ids.add(int(m["ref"]))
                elif m.get("type") == "node" and "stop" in str(m.get("role", "")):
                    stop_seq.append(int(m["ref"]))
            if len(stop_seq) >= 2:
                osm_bus_routes.append(stop_seq)

    # Parse POIs & waterways
    pw_path = raw_dir / "osm_pois_water.json"
    pw_data = json.loads(pw_path.read_text(encoding="utf-8")) if pw_path.exists() else {"elements": []}
    water_pts: List[Tuple[float, float]] = []
    raw_pois: Dict[str, List[Dict[str, Any]]] = {"hospital": [], "school": [], "market": []}
    seen_poi_keys: Set[Tuple[str, str, float, float]] = set()

    for el in pw_data.get("elements", []):
        tags = el.get("tags") or {}
        if "waterway" in tags:
            c = el.get("center")
            if c:
                wx, wy = float(c["lon"]), float(c["lat"])
                if min_lon <= wx <= max_lon and min_lat <= wy <= max_lat:
                    water_pts.append((wx, wy))
            continue
        lon = el.get("lon") or (el.get("center") or {}).get("lon")
        lat = el.get("lat") or (el.get("center") or {}).get("lat")
        if lon is None or lat is None:
            continue
        lon, lat = float(lon), float(lat)
        if not (min_lon <= lon <= max_lon and min_lat <= lat <= max_lat):
            continue
        name = (tags.get("name") or "").strip()
        if not name:
            continue
        poi = _classify_and_score_poi(tags, name, lon, lat)
        if poi is None:
            continue
        ptype_key = poi["type"]
        dedup_key = (ptype_key, name.lower(), round(lon, 3), round(lat, 3))
        if dedup_key in seen_poi_keys:
            continue
        seen_poi_keys.add(dedup_key)
        raw_pois[ptype_key].append(poi)

    # Spatial diversity filter for POIs: pick top ~20 hospitals, ~20 schools, ~15 markets spread across bbox
    selected_pois: List[Dict[str, Any]] = []
    caps = {"hospital": 20, "school": 20, "market": 15}
    for ptype, limit in caps.items():
        cand = sorted(
            raw_pois[ptype],
            key=lambda x: (
                -x["score"],
                -x["has_emergency"],
                -x["beds"],
                -x["has_wiki"],
                -x["notability"],
                -x["tag_count"],
                -len(x["name"]),
                x["name"].lower(),
            ),
        )
        picked: List[Dict[str, Any]] = []
        for p in cand:
            if len(picked) >= limit:
                break
            # Enforce >= 900m separation so POIs cover all city quadrants cleanly
            if any(haversine_m(p["lon"], p["lat"], q["lon"], q["lat"]) < 900.0 for q in picked):
                continue
            picked.append(p)
        for i, p in enumerate(picked, start=1):
            prefix = "H" if ptype == "hospital" else ("S" if ptype == "school" else "M")
            selected_pois.append(
                {
                    "poi_id": f"{prefix}{i}_{''.join(ch if ch.isalnum() else '_' for ch in p['name'])[:22].strip('_')}",
                    "poi_name": p["name"],
                    "poi_type": ptype,
                    "lon": round(p["lon"], 6),
                    "lat": round(p["lat"], 6),
                    "er_capacity": p["er_capacity"],
                }
            )

    # Filter kept OSM ways cleanly so city backbone + tagged bridges/steps/lit + unclassified fit <= max_nodes_budget
    def select_ways(include_unclassified: bool, include_local_near_poi: bool) -> List[dict]:
        poi_xy = np.array([[p["lon"], p["lat"]] for p in selected_pois], dtype=float)
        cos_lat = math.cos(math.radians((min_lat + max_lat) / 2.0))
        poi_tree = cKDTree(np.column_stack([poi_xy[:, 0] * cos_lat * 111320.0, poi_xy[:, 1] * 111320.0])) if len(poi_xy) else None

        kept: List[dict] = []
        for wid, w in osm_ways.items():
            tags = w.get("tags") or {}
            hw = tags.get("highway", "")
            is_bridge = str(tags.get("bridge", "")).lower() == "yes"
            is_tunnel = str(tags.get("tunnel", "")).lower() == "yes"
            is_lit_explicit = str(tags.get("lit", "")).lower() in ("yes", "no")
            is_step_or_wc = hw == "steps" or str(tags.get("wheelchair", "")).lower() in ("yes", "no")

            keep = (
                hw in BACKBONE_HIGHWAYS
                or w.get("orig_id", wid) in bus_way_ids
                or is_bridge
                or is_tunnel
                or is_step_or_wc
                or (include_unclassified and hw in ("unclassified", "pedestrian", "living_street"))
                or (include_unclassified and is_lit_explicit and hw in ("residential", "footway"))
            )
            if not keep and include_local_near_poi and poi_tree is not None:
                nid0 = w["nodes"][0]
                if nid0 in osm_nodes:
                    x0, y0 = osm_nodes[nid0]
                    d_m, _ = poi_tree.query([x0 * cos_lat * 111320.0, y0 * 111320.0])
                    if d_m <= 280.0:
                        keep = True
            if keep:
                kept.append(w)
        return kept

    kept_ways = select_ways(include_unclassified=True, include_local_near_poi=True)
    # Estimate junction count (nodes shared by >=2 ways or endpoints); trim if too huge
    def count_junctions(ways: List[dict]) -> int:
        deg: Dict[int, int] = {}
        for w in ways:
            nds = w["nodes"]
            deg[nds[0]] = deg.get(nds[0], 0) + 1
            deg[nds[-1]] = deg.get(nds[-1], 0) + 1
            for n in nds[1:-1]:
                deg[n] = deg.get(n, 0) + 1
        return sum(1 for v in deg.values() if v >= 2)

    if count_junctions(kept_ways) > max_nodes_budget:
        kept_ways = select_ways(include_unclassified=True, include_local_near_poi=False)
    if count_junctions(kept_ways) > max_nodes_budget:
        kept_ways = select_ways(include_unclassified=False, include_local_near_poi=False)

    return {
        "osm_nodes": osm_nodes,
        "kept_ways": kept_ways,
        "pois": selected_pois,
        "water_pts": water_pts,
        "osm_bus_stops": osm_bus_stops,
        "osm_bus_routes": osm_bus_routes,
        "raw_edge_count": raw_edge_count,
        "lit_osm_pct": lit_osm_pct,
        "step_osm_pct": step_osm_pct,
        "parse_maxspeed": _parse_maxspeed,
        "parse_capacity": _parse_capacity,
        "is_step_free": _is_step_free,
    }
