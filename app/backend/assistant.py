"""Path Rakshak pure-stdlib Gemini Interactions API route assistant (0B PII, store=False)."""
from __future__ import annotations

import json
import logging
import math
import re
import socket
import time
import unicodedata
import urllib.error
import urllib.request
from typing import Any

from app.backend.config import (
    ASSISTANT_API_REVISION,
    ASSISTANT_INTERACTIONS_URL,
    PRESET_SEVERITIES,
    get_assistant_timeout_sec,
    get_gemini_api_keys,
    get_gemini_model,
)
from app.backend.data_store import CityContext
from app.backend.models import (
    AssistantAction,
    AssistantFallbackReason,
    AssistantRequest,
    AssistantResponse,
    AssistantUiContext,
)
from app.backend.quorum_guard import scrub_or_reject_pii

logger = logging.getLogger(__name__)

_MAX_MESSAGE_CHARS = 240
_MAX_REPLY_CHARS = 400
_MAX_ACTIONS = 4
_MAX_UPSTREAM_RESPONSE_BYTES = 65535
_PRESET_SNAP_TOL = 0.3
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")
_MULTI_SPACE_RE = re.compile(r"\s+")
_WARD_COUNT_SUFFIX_RE = re.compile(r"\s*\(\d+w\)\s*$")

_ALLOWED_QUERY_KINDS = frozenset({"city_sweep", "custom_od", "nearest_er"})
_ALLOWED_POLICY_MODES = frozenset({"combined", "safe_lit", "step_free", "fastest_msa"})
_ALLOWED_GTFS_MODES = frozenset({"full_gtfs", "osm_bus_fallback", "road_only"})
_ALLOWED_TRAVEL_MODES = frozenset({"walk", "bike", "scooty", "car"})
_ALLOWED_FAULT_CATEGORIES = frozenset(
    {"broken_bridge", "waterlogging", "dark_street", "blocked_stairs", "lane_cut"}
)
_FAULT_LABELS = {
    "waterlogging": "Waterlogging / Flooded",
    "broken_bridge": "Broken Bridge",
    "dark_street": "Dark Street",
    "blocked_stairs": "Blocked Stairs",
    "lane_cut": "Blocked / Lane Cut",
}
_CORRIDOR_NORM_RE = re.compile(r"[^a-z0-9]+")
_ALLOWED_UI_ACTIONS = frozenset(
    {
        "open_steps",
        "open_tracker",
        "open_reports",
        "open_safety",
        "open_planner",
        "open_benchmarks",
        "open_settings",
        "toggle_dev_mode",
    }
)
_ALLOWED_TOOLS = frozenset(
    {"set_route", "set_conditions", "reset_scenario", "open_ui_action", "prepare_road_report"}
)

_POLICY_LABELS = {
    "combined": "Combined Safe + Step-Free",
    "safe_lit": "Safe Lit",
    "step_free": "Step-Free",
    "fastest_msa": "Fastest MSA",
}
_GTFS_LABELS = {
    "full_gtfs": "Full GTFS transit",
    "osm_bus_fallback": "OSM bus fallback",
    "road_only": "Road only",
}
_UI_ACTION_LABELS = {
    "open_steps": "turn-by-turn steps",
    "open_tracker": "live tracker",
    "open_reports": "fault reports",
    "open_safety": "safety view",
    "open_planner": "repair planner",
    "open_benchmarks": "benchmarks",
    "open_settings": "settings",
    "toggle_dev_mode": "developer mode",
}

_TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "set_route",
        "description": "Change route query kind, origin ward, destination POI/ward, or travel mode.",
        "parameters": {
            "type": "object",
            "properties": {
                "query_kind": {
                    "type": "string",
                    "enum": ["city_sweep", "custom_od", "nearest_er"],
                },
                "origin_ward_id": {
                    "type": "string",
                    "description": "Exact ward ID from the Wards list in system instructions.",
                },
                "destination_id": {
                    "type": "string",
                    "description": "Exact POI or ward ID from system instructions (required for custom_od).",
                },
                "travel_mode": {
                    "type": "string",
                    "enum": ["walk", "bike", "scooty", "car"],
                },
            },
        },
    },
    {
        "type": "function",
        "name": "set_conditions",
        "description": "Adjust flood severity preset, routing policy, transit mode, or naive overlay.",
        "parameters": {
            "type": "object",
            "properties": {
                "severity_pct": {
                    "type": "number",
                    "description": "Flood severity percent snapped to presets: 0.0, 10.3, 27.6, or 44.8.",
                },
                "policy_mode": {
                    "type": "string",
                    "enum": ["combined", "safe_lit", "step_free", "fastest_msa"],
                },
                "gtfs_mode": {
                    "type": "string",
                    "enum": ["full_gtfs", "osm_bus_fallback", "road_only"],
                },
                "show_naive_overlay": {
                    "type": "boolean",
                },
            },
        },
    },
    {
        "type": "function",
        "name": "reset_scenario",
        "description": "Reset the scenario back to default conditions.",
        "parameters": {
            "type": "object",
            "properties": {},
        },
    },
    {
        "type": "function",
        "name": "open_ui_action",
        "description": "Open a workspace panel or toggle developer mode.",
        "parameters": {
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": [
                        "open_steps",
                        "open_tracker",
                        "open_reports",
                        "open_safety",
                        "open_planner",
                        "open_benchmarks",
                        "open_settings",
                        "toggle_dev_mode",
                    ],
                },
            },
            "required": ["action"],
        },
    },
    {
        "type": "function",
        "name": "prepare_road_report",
        "description": (
            "Draft a road hazard report confirmation card for the user to review. "
            "Never submits directly; the user must tap Confirm or Practice Preview."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "road_query": {
                    "type": "string",
                    "description": "Road or corridor name stated by the user (e.g. '80 Feet Road', 'Millers Road').",
                },
                "fault_category": {
                    "type": "string",
                    "enum": ["waterlogging", "broken_bridge", "dark_street", "blocked_stairs", "lane_cut"],
                },
                "note": {
                    "type": "string",
                    "description": "Optional short non-PII hazard description (max 80 chars).",
                },
            },
            "required": ["road_query", "fault_category"],
        },
    },
]


def _clean_text(value: str, max_len: int) -> str:
    stripped = "".join(ch for ch in value if unicodedata.category(ch) != "Cf")
    collapsed = _MULTI_SPACE_RE.sub(" ", _CONTROL_CHARS_RE.sub(" ", stripped)).strip()
    return collapsed[:max_len].rstrip()


def sanitize_assistant_message(message: str) -> str:
    """Reject PII via scrub_or_reject_pii side-effect without its 80-char truncation."""
    scrub_or_reject_pii(message)
    cleaned = _clean_text(message, _MAX_MESSAGE_CHARS)
    if not cleaned:
        raise ValueError("Message cannot be empty.")
    return cleaned


def _build_system_instruction(ctx: CityContext, ui: AssistantUiContext) -> str:
    ward_lines = [f"{w['ward_id']}: {w['ward_name']}" for w in ctx.wards]
    poi_lines = [f"{p['poi_id']}: {p['poi_name']} ({p['poi_type']})" for p in ctx.pois]

    kpi_parts: list[str] = []
    if ui.query_kind is not None:
        kpi_parts.append(f"query_kind={ui.query_kind}")
    if ui.origin_ward is not None and ui.origin_ward in ctx.ward_id_to_idx:
        kpi_parts.append(f"origin_ward={ui.origin_ward}")
    if ui.destination_id is not None and (
        ui.destination_id in ctx.poi_id_to_meta or ui.destination_id in ctx.ward_id_to_idx
    ):
        kpi_parts.append(f"destination_id={ui.destination_id}")
    if ui.policy_mode is not None:
        kpi_parts.append(f"policy_mode={ui.policy_mode}")
    if ui.gtfs_mode is not None:
        kpi_parts.append(f"gtfs_mode={ui.gtfs_mode}")
    if ui.severity_pct is not None:
        kpi_parts.append(f"severity_pct={ui.severity_pct:.1f}")
    if ui.travel_mode is not None:
        kpi_parts.append(f"travel_mode={ui.travel_mode}")
    if ui.reachable_wards is not None and ui.total_wards is not None:
        kpi_parts.append(f"reachable={ui.reachable_wards}/{ui.total_wards} wards")
    elif ui.reachable_wards is not None:
        kpi_parts.append(f"reachable_wards={ui.reachable_wards}")
    if ui.er_avg_min is not None:
        kpi_parts.append(f"er_avg_min={ui.er_avg_min:.1f}")
    if ui.corridors_cut is not None:
        kpi_parts.append(f"corridors_cut={ui.corridors_cut}")
    kpi_text = ", ".join(kpi_parts) if kpi_parts else "none provided"

    return (
        f"You are the Path Rakshak route assistant for {ctx.meta.get('display_name', ctx.city_id)} "
        f"(city_id={ctx.city_id}).\n"
        "System facts: 0B PII stored, PRCSR001 read-only graph, zero prompt retention.\n"
        f"Live UI context: {kpi_text}.\n"
        "Rules:\n"
        "- Only use the 5 provided tools. Never invent ward, POI, or corridor IDs; use exact IDs below.\n"
        "- For reporting a flooded, blocked, dark, or broken road, call prepare_road_report (it only drafts a confirmation card; the user must tap Confirm).\n"
        "- Snap flood severities to exact presets: 0.0 (dry/clear), 10.3 (minor), 27.6 (moderate), 44.8 (major/severe).\n"
        "- Never ask for or repeat personal contact details (phone/email).\n"
        "- For factual questions without UI changes, reply in 1-2 short factual sentences using only the live context and system facts.\n"
        "Wards:\n"
        + "\n".join(ward_lines)
        + "\nPOIs:\n"
        + "\n".join(poi_lines)
    )


def _snap_severity(raw: Any) -> float | None:
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    val = float(raw)
    if not math.isfinite(val):
        return None
    clamped = max(0.0, min(45.0, val))
    for preset in PRESET_SEVERITIES:
        if abs(clamped - preset) <= _PRESET_SNAP_TOL:
            return preset
    return round(clamped, 1)


def _norm_lookup(raw: str) -> str:
    return _CORRIDOR_NORM_RE.sub(" ", raw.lower()).strip()


def _resolve_corridor_by_query(query: str, ctx: CityContext) -> tuple[str, str] | None:
    """Resolve a user/model road name against loaded real corridors without inventing IDs."""
    q_norm = _norm_lookup(query)
    if len(q_norm) < 2:
        return None
    q_tokens = [tok for tok in q_norm.split() if len(tok) >= 2]
    best_score = -1
    best_match: tuple[str, str] | None = None
    for corr in ctx.corridors_by_idx:
        cid = str(corr.get("corridor_id", ""))
        dname = str(corr.get("display_name", "")).strip()
        if not cid or not dname:
            continue
        id_norm = _norm_lookup(cid)
        name_norm = _norm_lookup(dname)
        ui_mode = str(corr.get("ui_mode", "road"))
        score = 0
        if q_norm == id_norm or q_norm == name_norm:
            score = 120
        elif name_norm.startswith(q_norm + " ") or name_norm.endswith(" " + q_norm):
            score = 100
        elif q_norm in name_norm and len(q_norm) >= 3:
            score = 86
        elif name_norm in q_norm and len(name_norm) >= 4:
            score = 72
        elif q_tokens:
            c_tokens = [t for t in name_norm.split() if len(t) >= 2]
            if c_tokens:
                hits = sum(
                    1
                    for qt in q_tokens
                    if any(ct == qt or (len(qt) >= 4 and ct.startswith(qt)) for ct in c_tokens)
                )
                if hits > 0:
                    ratio = hits / len(q_tokens)
                    if ratio >= 0.6:
                        score = int(round(ratio * 78))
                        if hits == len(c_tokens):
                            score += 6
        if score <= 0:
            continue
        # Mild preference for road segments over bus links / footways when names tie
        if ui_mode == "road":
            score += 4
        elif ui_mode == "bridge":
            score += 2
        if score > best_score:
            best_score = score
            best_match = (cid, dname)
    return best_match if best_score >= 52 else None


def _validate_action(name: Any, args: Any, ctx: CityContext) -> AssistantAction | None:
    if not isinstance(name, str) or name not in _ALLOWED_TOOLS:
        return None
    if name == "reset_scenario" and args is None:
        args = {}
    if not isinstance(args, dict):
        return None

    if name == "reset_scenario":
        return AssistantAction(tool="reset_scenario")

    if name == "prepare_road_report":
        raw_query = args.get("road_query")
        raw_cat = args.get("fault_category")
        if not isinstance(raw_query, str) or not isinstance(raw_cat, str):
            return None
        if raw_cat not in _ALLOWED_FAULT_CATEGORIES:
            return None
        clean_query = _clean_text(raw_query, 80)
        if not clean_query:
            return None
        try:
            scrub_or_reject_pii(clean_query)
        except ValueError:
            return None
        resolved = _resolve_corridor_by_query(clean_query, ctx)
        if resolved is None:
            return None
        cid, dname = resolved
        clean_note: str | None = None
        raw_note = args.get("note")
        if isinstance(raw_note, str):
            candidate = _clean_text(raw_note, 80)
            if candidate:
                try:
                    scrub_or_reject_pii(candidate)
                    clean_note = candidate
                except ValueError:
                    clean_note = None
        return AssistantAction(
            tool="prepare_road_report",
            corridor_id=cid,
            corridor_label=dname,
            fault_category=raw_cat,  # type: ignore[arg-type]
            report_note=clean_note,
        )

    if name == "open_ui_action":
        action = args.get("action")
        if isinstance(action, str) and action in _ALLOWED_UI_ACTIONS:
            return AssistantAction(tool="open_ui_action", action=action)  # type: ignore[arg-type]
        return None

    if name == "set_route":
        raw_qk = args.get("query_kind")
        query_kind = raw_qk if isinstance(raw_qk, str) and raw_qk in _ALLOWED_QUERY_KINDS else None

        raw_origin = args.get("origin_ward_id")
        origin_ward_id = (
            raw_origin if isinstance(raw_origin, str) and raw_origin in ctx.ward_id_to_idx else None
        )

        raw_dest = args.get("destination_id")
        destination_id = (
            raw_dest
            if isinstance(raw_dest, str)
            and (raw_dest in ctx.poi_id_to_meta or raw_dest in ctx.ward_id_to_idx)
            else None
        )

        raw_tm = args.get("travel_mode")
        travel_mode = raw_tm if isinstance(raw_tm, str) and raw_tm in _ALLOWED_TRAVEL_MODES else None

        if query_kind == "custom_od" and destination_id is None:
            return None
        if query_kind is None and origin_ward_id is None and destination_id is None and travel_mode is None:
            return None
        return AssistantAction(
            tool="set_route",
            query_kind=query_kind,  # type: ignore[arg-type]
            origin_ward_id=origin_ward_id,
            destination_id=destination_id,
            travel_mode=travel_mode,  # type: ignore[arg-type]
        )

    # set_conditions
    severity_pct = _snap_severity(args.get("severity_pct"))
    raw_pm = args.get("policy_mode")
    policy_mode = raw_pm if isinstance(raw_pm, str) and raw_pm in _ALLOWED_POLICY_MODES else None
    raw_gm = args.get("gtfs_mode")
    gtfs_mode = raw_gm if isinstance(raw_gm, str) and raw_gm in _ALLOWED_GTFS_MODES else None
    raw_naive = args.get("show_naive_overlay")
    show_naive_overlay = raw_naive if isinstance(raw_naive, bool) else None

    if severity_pct is None and policy_mode is None and gtfs_mode is None and show_naive_overlay is None:
        return None
    return AssistantAction(
        tool="set_conditions",
        severity_pct=severity_pct,
        policy_mode=policy_mode,  # type: ignore[arg-type]
        gtfs_mode=gtfs_mode,  # type: ignore[arg-type]
        show_naive_overlay=show_naive_overlay,
    )


def _clean_ward_label(name: str) -> str:
    return _WARD_COUNT_SUFFIX_RE.sub("", name).strip()


def _lookup_place_name(place_id: str, ctx: CityContext) -> str:
    w_idx = ctx.ward_id_to_idx.get(place_id)
    if w_idx is not None:
        return _clean_ward_label(str(ctx.wards[w_idx]["ward_name"]))
    poi = ctx.poi_id_to_meta.get(place_id)
    if poi is not None:
        return str(poi["poi_name"])
    return place_id


def _synthesize_action_reply(actions: list[AssistantAction], ctx: CityContext) -> str:
    parts: list[str] = []
    for act in actions:
        if act.tool == "reset_scenario":
            parts.append("Reset scenario to defaults")
        elif act.tool == "open_ui_action" and act.action is not None:
            label = _UI_ACTION_LABELS.get(act.action, act.action.replace("_", " "))
            parts.append(f"Opened {label}")
        elif act.tool == "prepare_road_report" and act.corridor_id:
            road_label = act.corridor_label or act.corridor_id
            cat_label = _FAULT_LABELS.get(act.fault_category or "", "hazard")
            parts.append(f"Ready to report {road_label} as {cat_label} — please confirm below")
        elif act.tool == "set_route":
            if act.query_kind == "nearest_er":
                er_bits = ["Routing to the nearest reachable hospital"]
                if act.origin_ward_id:
                    er_bits.append(f"from {_lookup_place_name(act.origin_ward_id, ctx)}")
                if act.travel_mode:
                    er_bits.append(f"by {act.travel_mode}")
                parts.append(" ".join(er_bits))
            elif act.query_kind == "city_sweep":
                sweep_bits = ["Switched to city sweep view"]
                if act.origin_ward_id:
                    sweep_bits.append(f"from {_lookup_place_name(act.origin_ward_id, ctx)}")
                if act.travel_mode:
                    sweep_bits.append(f"by {act.travel_mode}")
                parts.append(" ".join(sweep_bits))
            else:
                route_bits: list[str] = []
                if act.origin_ward_id and act.destination_id:
                    orig = _lookup_place_name(act.origin_ward_id, ctx)
                    dest = _lookup_place_name(act.destination_id, ctx)
                    route_bits.append(f"from {orig} to {dest}")
                elif act.origin_ward_id:
                    route_bits.append(f"from {_lookup_place_name(act.origin_ward_id, ctx)}")
                elif act.destination_id:
                    route_bits.append(f"to {_lookup_place_name(act.destination_id, ctx)}")
                if act.travel_mode:
                    route_bits.append(f"by {act.travel_mode}")
                parts.append("Updated route " + " ".join(route_bits) if route_bits else "Updated route")
        elif act.tool == "set_conditions":
            cond_bits: list[str] = []
            if act.severity_pct is not None:
                cond_bits.append(f"flood {act.severity_pct:.1f}%")
            if act.policy_mode is not None:
                cond_bits.append(_POLICY_LABELS.get(act.policy_mode, act.policy_mode))
            if act.gtfs_mode is not None:
                cond_bits.append(_GTFS_LABELS.get(act.gtfs_mode, act.gtfs_mode))
            if act.show_naive_overlay is not None:
                cond_bits.append("naive overlay on" if act.show_naive_overlay else "naive overlay off")
            parts.append("Set " + ", ".join(cond_bits) if cond_bits else "Updated conditions")
    text = ". ".join(parts) + "."
    return _clean_text(text, _MAX_REPLY_CHARS) or "Updated scenario."


def _extract_text_from_item(item: dict[str, Any]) -> str:
    content = item.get("content")
    if isinstance(content, list):
        chunks = [
            part["text"]
            for part in content
            if isinstance(part, dict) and part.get("type") in (None, "text") and isinstance(part.get("text"), str)
        ]
        if chunks:
            return " ".join(chunks)
    if isinstance(content, str):
        return content
    if isinstance(item.get("text"), str):
        return item["text"]
    return ""


def _parse_interaction_response(
    raw: Any, ctx: CityContext
) -> tuple[list[AssistantAction], str]:
    if not isinstance(raw, dict):
        return [], ""

    items: Any = raw.get("steps")
    if not isinstance(items, list):
        items = raw.get("outputs")
    if not isinstance(items, list):
        return [], ""

    actions: list[AssistantAction] = []
    trailing_text = ""

    for item in items:
        if not isinstance(item, dict):
            continue
        item_type = item.get("type")
        if item_type == "function_call":
            raw_args = item.get("arguments")
            if raw_args is None:
                raw_args = item.get("args")
            if isinstance(raw_args, str):
                try:
                    raw_args = json.loads(raw_args)
                except json.JSONDecodeError:
                    raw_args = None
            validated = _validate_action(item.get("name"), raw_args, ctx)
            if validated is not None and len(actions) < _MAX_ACTIONS:
                actions.append(validated)
        elif item_type in ("model_output", "text"):
            extracted = _clean_text(_extract_text_from_item(item), _MAX_REPLY_CHARS)
            if extracted:
                trailing_text = extracted

    return actions, trailing_text


def _local_fallback(reason: AssistantFallbackReason, reply: str) -> AssistantResponse:
    return AssistantResponse(
        source="local_fallback",
        reply=_clean_text(reply, _MAX_REPLY_CHARS) or "Switched to instant local mode.",
        actions=[],
        fallback_reason=reason,
        pii_stored_bytes=0,
    )


_RETRYABLE_HTTP_CODES: frozenset[int] = frozenset({401, 403, 429, 500, 502, 503, 504})


def handle_assistant_request(req: AssistantRequest, ctx: CityContext) -> AssistantResponse:
    """Validate prompt for PII, call Gemini v1/interactions with multi-key failover, or fall back cleanly."""
    clean_msg = sanitize_assistant_message(req.message)

    api_keys = get_gemini_api_keys()
    if not api_keys:
        return _local_fallback("no_api_key", "Instant local assistant mode is active.")

    payload = {
        "model": get_gemini_model(),
        "store": False,
        "system_instruction": _build_system_instruction(ctx, req.context),
        "input": clean_msg,
        "tools": _TOOL_DECLARATIONS,
        "generation_config": {"thinking_level": "minimal"},
    }
    encoded_body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")

    deadline = time.monotonic() + get_assistant_timeout_sec()
    raw_bytes: bytes | None = None
    last_reason: AssistantFallbackReason = "upstream_error"
    last_reply = "AI assistant unavailable; switched to local mode."

    for idx, api_key in enumerate(api_keys):
        remaining = deadline - time.monotonic()
        if remaining < 0.2:
            last_reason = "timeout"
            last_reply = "AI assistant timed out; switched to local mode."
            break
        http_req = urllib.request.Request(
            url=ASSISTANT_INTERACTIONS_URL,
            data=encoded_body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
                "Api-Revision": ASSISTANT_API_REVISION,
            },
        )
        has_next = idx + 1 < len(api_keys)
        attempt_timeout = (
            min(remaining, max(1.0, remaining / 2.0))
            if (has_next and remaining > 1.2)
            else remaining
        )
        try:
            with urllib.request.urlopen(http_req, timeout=attempt_timeout) as resp:
                raw_bytes = resp.read(_MAX_UPSTREAM_RESPONSE_BYTES + 1)
                break
        except urllib.error.HTTPError as exc:
            try:
                exc.close()
            except Exception:
                pass
            if exc.code == 429:
                logger.info("Gemini assistant key #%d rate limited (HTTP 429)", idx + 1)
                last_reason = "rate_limited"
                last_reply = "AI assistant is busy; switched to local mode."
            else:
                logger.warning("Gemini assistant key #%d HTTP error (status=%s)", idx + 1, exc.code)
                last_reason = "upstream_error"
                last_reply = "AI assistant unavailable; switched to local mode."
            if has_next and exc.code in _RETRYABLE_HTTP_CODES and (deadline - time.monotonic()) >= 0.4:
                continue
            return _local_fallback(last_reason, last_reply)
        except (TimeoutError, socket.timeout):
            logger.info("Gemini assistant timed out (key #%d)", idx + 1)
            last_reason = "timeout"
            last_reply = "AI assistant timed out; switched to local mode."
            if has_next and (deadline - time.monotonic()) >= 0.4:
                continue
            return _local_fallback(last_reason, last_reply)
        except urllib.error.URLError as exc:
            reason = exc.reason
            if isinstance(reason, (TimeoutError, socket.timeout)) or "timed out" in str(reason).lower():
                logger.info("Gemini assistant URLError timeout (key #%d)", idx + 1)
                last_reason = "timeout"
                last_reply = "AI assistant timed out; switched to local mode."
                if has_next and (deadline - time.monotonic()) >= 0.4:
                    continue
                return _local_fallback(last_reason, last_reply)
            logger.warning("Gemini assistant network error (key #%d)", idx + 1)
            last_reason = "upstream_error"
            last_reply = "AI assistant unreachable; switched to local mode."
            if has_next and (deadline - time.monotonic()) >= 0.4:
                continue
            return _local_fallback(last_reason, last_reply)
        except OSError:
            logger.warning("Gemini assistant socket/OS error (key #%d)", idx + 1)
            last_reason = "upstream_error"
            last_reply = "AI assistant unavailable; switched to local mode."
            if has_next and (deadline - time.monotonic()) >= 0.4:
                continue
            return _local_fallback(last_reason, last_reply)

    if raw_bytes is None:
        return _local_fallback(last_reason, last_reply)
    if len(raw_bytes) > _MAX_UPSTREAM_RESPONSE_BYTES:
        logger.warning("Gemini assistant upstream payload exceeded %d bytes", _MAX_UPSTREAM_RESPONSE_BYTES)
        return _local_fallback("invalid_tool_output", "AI response could not be parsed; using local mode.")

    try:
        raw_json = json.loads(raw_bytes.decode("utf-8"))
        actions, trailing_text = _parse_interaction_response(raw_json, ctx)
    except (UnicodeDecodeError, json.JSONDecodeError, TypeError, KeyError, AttributeError):
        logger.warning("Gemini assistant returned invalid JSON payload")
        return _local_fallback("invalid_tool_output", "AI response could not be parsed; using local mode.")

    if actions:
        return AssistantResponse(
            source="gemini",
            reply=_synthesize_action_reply(actions, ctx),
            actions=actions,
            fallback_reason=None,
            pii_stored_bytes=0,
        )

    if trailing_text:
        return AssistantResponse(
            source="gemini",
            reply=trailing_text,
            actions=[],
            fallback_reason=None,
            pii_stored_bytes=0,
        )

    return _local_fallback("invalid_tool_output", "AI returned no valid actions; using local mode.")
