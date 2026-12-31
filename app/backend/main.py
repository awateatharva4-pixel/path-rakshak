"""Path Rakshak (SC-1) FastAPI backend with zero-RAM GeoJSON streaming and pure-stdlib CSR solver."""
from __future__ import annotations

import gzip
import hashlib
import json
import logging
import math
import mimetypes
import os
import struct
import threading
import time
import zlib
from collections import OrderedDict
from contextlib import asynccontextmanager
from typing import Any

import anyio
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from app.backend.assistant import handle_assistant_request
from app.backend.assistant_tts import sanitize_tts_text, synthesize_assistant_speech
from app.backend.config import (
    ALLOWED_CORS_ORIGINS,
    BASE_EVAL_CACHE_MAX,
    DARK_PENALTY_TIME_MULT,
    DEFAULT_MSA_ITERS,
    DEFAULT_QUORUM_THRESHOLD,
    DISCONNECTED_PENALTY_MIN,
    FRONTEND_DIST_DIR,
    LARGE_GRAPH_BASE_EVAL_CACHE_MAX,
    LARGE_GRAPH_CORRIDOR_THRESHOLD,
    LARGE_GRAPH_SIM_CACHE_MAX,
    MEMORY_LIMIT_MB,
    PRESET_SEVERITIES,
    SEVERITY_EPS,
    SIMULATE_CACHE_MAX_ENTRIES,
    STATIC_PRESETS_DIR,
)
from app.backend.csr_solver import (
    GLOBAL_FLOW_CACHE,
    MAX_BPR_RATIO,
    benchmark_50k_csr_ms,
    effective_dynamic_gate_status,
    evaluate_city_msa,
    measure_process_rss_mb,
    normalize_gtfs_mode,
    normalize_policy_mode,
    rank_repair_roi,
    severity_pct_to_tier,
    solve_custom_od,
    solve_emergency_fallback,
)
from app.backend.data_store import CityContext, CityStoreManager
from app.backend.models import (
    AssistantRequest,
    AssistantResponse,
    AssistantTtsRequest,
    BaseMapResponse,
    BenchmarksResponse,
    CitiesResponse,
    HealthResponse,
    ReportFaultRequest,
    ReportFaultResponse,
    ResetFaultsRequest,
    ResetFaultsResponse,
    SimulateRequest,
    SimulateResponse,
)
from app.backend.overlays import (
    build_disrupted_geojson,
    build_itinerary_steps,
    build_overlays,
    build_route_breadcrumb,
    build_route_features,
)
from app.backend.quorum_guard import FaultCapacityError, QuorumGuard
from app.backend.rate_limit import get_limiter

logger = logging.getLogger(__name__)
_INIT_LOCK = threading.Lock()
_EVAL_BUNDLE_LOCK = threading.Lock()
_PRESET_LOCK = threading.Lock()
_ROI_FLIGHT_STRIPES: tuple[threading.Lock, ...] = tuple(threading.Lock() for _ in range(64))
_SIM_FLIGHT_STRIPES: tuple[threading.Lock, ...] = tuple(threading.Lock() for _ in range(64))
_STATIC_PRESET_CACHE: dict[str, bytes] = {}
_STATIC_PRESET_PATCHED_CACHE: dict[str, tuple[int, bytes]] = {}
_STATIC_PRESET_MODES: frozenset[str] = frozenset({"combined", "safe_lit", "step_free", "fastest_msa"})
_TRUTHY_QUERY_VALUES: frozenset[str] = frozenset({"1", "true", "yes"})
_GZIP_HEADER: bytes = b"\x1f\x8b\x08\x00\x00\x00\x00\x00\x00\xff"
_SOURCE_CACHE_NEEDLE: bytes = b'"source":"lru_cache"'
_STATIC_ASSET_MEDIA_TYPES: dict[str, str] = {
    ".js": "application/javascript",
    ".mjs": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
}
_SIM_SLOT_TIMEOUT_SEC: float = 8.0
_ROI_FLIGHT_TIMEOUT_SEC: float = 15.0
_MAX_POST_BODY_BYTES: int = 65536


class _BoundedLRU:
    """Thread-safe size-aware bounded LRU cache with per-city epoch invalidation."""

    def __init__(self, max_entries: int, large_max_entries: int | None = None) -> None:
        self._max = max(1, int(max_entries))
        self._large_max = max(1, int(large_max_entries)) if large_max_entries is not None else self._max
        self._lock = threading.Lock()
        self._data: OrderedDict[tuple[Any, ...], Any] = OrderedDict()
        self._epochs: dict[str, int] = {}

    def city_epoch(self, city_id: str) -> int:
        with self._lock:
            return self._epochs.get(city_id, 0)

    def get(self, key: tuple[Any, ...]) -> Any | None:
        with self._lock:
            val = self._data.get(key)
            if val is not None:
                self._data.move_to_end(key)
            return val

    def put(
        self,
        key: tuple[Any, ...],
        value: Any,
        *,
        is_large: bool = False,
        expected_epoch: int | None = None,
    ) -> bool:
        cap = self._large_max if is_large else self._max
        city_id = key[0] if key else None
        with self._lock:
            if expected_epoch is not None and isinstance(city_id, str):
                if self._epochs.get(city_id, 0) != expected_epoch:
                    return False
            if key in self._data:
                self._data.move_to_end(key)
            self._data[key] = value
            while len(self._data) > cap:
                self._data.popitem(last=False)
            return True

    def invalidate_city(self, city_id: str) -> None:
        with self._lock:
            self._epochs[city_id] = self._epochs.get(city_id, 0) + 1
            stale = [k for k in self._data if k and k[0] == city_id]
            for k in stale:
                del self._data[k]


def _get_roi_flight_lock(roi_key: tuple[Any, ...]) -> threading.Lock:
    return _ROI_FLIGHT_STRIPES[hash(roi_key) & 63]


def _get_sim_flight_lock(cache_key: tuple[Any, ...]) -> threading.Lock:
    return _SIM_FLIGHT_STRIPES[hash(cache_key) & 63]


def _clear_roi_flight_locks_for_city(city_id: str) -> None:
    del city_id
    return None


def _encode_json_bytes(payload: Any) -> bytes:
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode(
        "utf-8"
    )


def _sanitize_json_value(value: Any) -> Any:
    if isinstance(value, float):
        return value if math.isfinite(value) else str(value)
    if isinstance(value, dict):
        return {str(k): _sanitize_json_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize_json_value(item) for item in value]
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    if isinstance(value, BaseException):
        return str(value)
    return value


def _build_gzip_member_from_parts(head_raw: bytes, suffix_raw: bytes, tail_deflate: bytes) -> bytes:
    comp_head = zlib.compressobj(4, zlib.DEFLATED, -15)
    head_deflate = comp_head.compress(head_raw) + comp_head.flush(zlib.Z_FULL_FLUSH)
    crc = zlib.crc32(suffix_raw, zlib.crc32(head_raw)) & 0xFFFFFFFF
    total_len = (len(head_raw) + len(suffix_raw)) & 0xFFFFFFFF
    return _GZIP_HEADER + head_deflate + tail_deflate + struct.pack("<II", crc, total_len)


def _encode_sim_responses(
    payload_dict: dict[str, Any],
    *,
    live_source: str,
    wants_gzip: bool,
    cacheable: bool,
) -> tuple[bytes | None, bytes]:
    """Encode JSON once and deflate the large payload tail once for single-member RFC 1952 gzip."""
    if not cacheable:
        payload_dict["source"] = live_source
        raw_live = _encode_json_bytes(payload_dict)
        out_live = gzip.compress(raw_live, compresslevel=4) if wants_gzip else raw_live
        return None, out_live

    payload_dict["source"] = "lru_cache"
    raw_cached = _encode_json_bytes(payload_dict)
    idx = raw_cached.find(_SOURCE_CACHE_NEEDLE)
    if idx < 0:
        gz_cached = gzip.compress(raw_cached, compresslevel=4)
        out_live = gz_cached if wants_gzip else raw_cached
        return gz_cached, out_live

    prefix = raw_cached[:idx]
    suffix = raw_cached[idx + len(_SOURCE_CACHE_NEEDLE) :]
    head_cached = prefix + _SOURCE_CACHE_NEEDLE
    live_needle = f'"source":"{live_source}"'.encode("ascii")
    head_live = prefix + live_needle

    comp_tail = zlib.compressobj(4, zlib.DEFLATED, -15)
    tail_deflate = comp_tail.compress(suffix) + comp_tail.flush(zlib.Z_FINISH)
    gz_cached = _build_gzip_member_from_parts(head_cached, suffix, tail_deflate)
    if wants_gzip:
        out_live = _build_gzip_member_from_parts(head_live, suffix, tail_deflate)
    else:
        out_live = head_live + suffix
    return gz_cached, out_live


def _static_preset_filename(city_id: str, mode: str, severity_pct: float) -> str:
    return f"{city_id}__{mode}__{severity_pct:.1f}.json.gz"


def _load_static_preset_gz(
    city_id: str,
    mode: str,
    severity_pct: float,
    *,
    police_opt_in: bool,
    fault_version: int = 0,
) -> bytes | None:
    fname = _static_preset_filename(city_id, mode, severity_pct)
    base_id = fname if police_opt_in else f"{fname}__nopolice"
    with _PRESET_LOCK:
        hit = _STATIC_PRESET_CACHE.get(base_id)
    if hit is None:
        with _PRESET_LOCK:
            base_gz = _STATIC_PRESET_CACHE.get(fname)
        if base_gz is None:
            presets_root = STATIC_PRESETS_DIR.resolve()
            preset_path = (presets_root / fname).resolve()
            if not preset_path.is_relative_to(presets_root) or not preset_path.is_file():
                return None
            base_gz = preset_path.read_bytes()
            with _PRESET_LOCK:
                _STATIC_PRESET_CACHE[fname] = base_gz

        if police_opt_in:
            hit = base_gz
        else:
            data = json.loads(gzip.decompress(base_gz))
            police = data.get("overlays", {}).get("simulated_police_a9f2")
            if isinstance(police, dict):
                police["active"] = False
                police["corridor_segment"] = None
                police["display_name"] = None
            hit = gzip.compress(_encode_json_bytes(data), compresslevel=4)
            with _PRESET_LOCK:
                _STATIC_PRESET_CACHE[base_id] = hit

    if fault_version == 0:
        return hit

    with _PRESET_LOCK:
        patched = _STATIC_PRESET_PATCHED_CACHE.get(base_id)
    if patched is not None and patched[0] == fault_version:
        return patched[1]

    data = json.loads(gzip.decompress(hit))
    data["fault_version"] = fault_version
    scenario = data.get("scenario")
    if isinstance(scenario, dict):
        scenario["fault_version"] = fault_version
    patched_gz = gzip.compress(_encode_json_bytes(data), compresslevel=4)
    with _PRESET_LOCK:
        _STATIC_PRESET_PATCHED_CACHE[base_id] = (fault_version, patched_gz)
    return patched_gz


def _build_cached_sim_response(
    cached_entry: tuple[int, bytes],
    *,
    fault_version: int,
    wants_gzip: bool,
    t0: float,
) -> Response:
    cached_fv, gz_cached = cached_entry
    if cached_fv == fault_version:
        out_bytes = gz_cached if wants_gzip else gzip.decompress(gz_cached)
    else:
        data = json.loads(gzip.decompress(gz_cached))
        data["fault_version"] = fault_version
        scenario = data.get("scenario")
        if isinstance(scenario, dict):
            scenario["fault_version"] = fault_version
        raw_patched = _encode_json_bytes(data)
        out_bytes = gzip.compress(raw_patched, compresslevel=4) if wants_gzip else raw_patched

    total_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    headers = {
        "Vary": "Accept-Encoding",
        "Server-Timing": f"solve;dur=0.0, total;dur={total_ms}",
    }
    if wants_gzip:
        headers["Content-Encoding"] = "gzip"
    return Response(content=out_bytes, media_type="application/json", headers=headers)


def _check_rate_or_429(route_class: str) -> None:
    retry_after = get_limiter().check_rate(route_class)
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded",
            headers={"Retry-After": str(retry_after)},
        )


def _make_active_state_tuple(res: dict[str, Any]) -> tuple[Any, ...]:
    return (
        (),
        (),
        (),
        res["base_eff"],
        res["alpha_eff"],
        res["w_base"],
        res["inv_cap"],
        res["active_mask"],
        res["dynamic_gate_status"],
    )


def _ensure_state(fastapi_app: FastAPI) -> None:
    with _INIT_LOCK:
        if getattr(fastapi_app.state, "sim_cache", None) is None:
            fastapi_app.state.sim_cache = _BoundedLRU(
                SIMULATE_CACHE_MAX_ENTRIES, LARGE_GRAPH_SIM_CACHE_MAX
            )
        if getattr(fastapi_app.state, "base_eval_cache", None) is None:
            fastapi_app.state.base_eval_cache = _BoundedLRU(
                BASE_EVAL_CACHE_MAX, LARGE_GRAPH_BASE_EVAL_CACHE_MAX
            )
        if getattr(fastapi_app.state, "roi_cache", None) is None:
            fastapi_app.state.roi_cache = _BoundedLRU(
                BASE_EVAL_CACHE_MAX, LARGE_GRAPH_BASE_EVAL_CACHE_MAX
            )
        if getattr(fastapi_app.state, "base_map_cache", None) is None:
            fastapi_app.state.base_map_cache = _BoundedLRU(4, 2)
        if getattr(fastapi_app.state, "store", None) is None:
            def _on_city_evict(evicted_city_id: str) -> None:
                fastapi_app.state.sim_cache.invalidate_city(evicted_city_id)
                fastapi_app.state.base_eval_cache.invalidate_city(evicted_city_id)
                fastapi_app.state.roi_cache.invalidate_city(evicted_city_id)
                fastapi_app.state.base_map_cache.invalidate_city(evicted_city_id)
                _clear_roi_flight_locks_for_city(evicted_city_id)
                GLOBAL_FLOW_CACHE.evict_city(evicted_city_id)

            fastapi_app.state.store = CityStoreManager(on_city_evict=_on_city_evict)
        if getattr(fastapi_app.state, "quorum", None) is None:
            fastapi_app.state.quorum = QuorumGuard()
        if not hasattr(fastapi_app.state, "benchmark_50k_ms"):
            fastapi_app.state.benchmark_50k_ms = None


def _run_startup_benchmark(fastapi_app: FastAPI, stop_event: threading.Event) -> None:
    if stop_event.wait(0.25):
        return
    try:
        bench = benchmark_50k_csr_ms(trials=5)
        if not stop_event.is_set():
            fastapi_app.state.benchmark_50k_ms = float(bench["mean_od_ms"])
    except Exception as exc:
        logger.warning("Startup 50k CSR benchmark failed: %s", exc)
        if not stop_event.is_set():
            fastapi_app.state.benchmark_50k_ms = None


@asynccontextmanager
async def lifespan(fastapi_app: FastAPI):
    _ensure_state(fastapi_app)
    store: CityStoreManager = fastapi_app.state.store
    store.get_city(store.default_city)
    fastapi_app.state.benchmark_50k_ms = None
    run_bench = os.getenv("PR_STARTUP_BENCHMARK", "1").strip().lower() not in (
        "0",
        "false",
        "no",
        "off",
    )
    stop_event: threading.Event | None = None
    if run_bench:
        stop_event = threading.Event()
        bench_thread = threading.Thread(
            target=_run_startup_benchmark,
            args=(fastapi_app, stop_event),
            name="pr-startup-benchmark",
            daemon=True,
        )
        bench_thread.start()
    try:
        yield
    finally:
        if stop_event is not None:
            stop_event.set()


app = FastAPI(title="Path Rakshak API", version="1.0.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    del request
    sanitized: list[dict[str, Any]] = []
    for err in exc.errors():
        cleaned = {k: v for k, v in err.items() if k != "input"}
        sanitized.append(_sanitize_json_value(cleaned))
    return JSONResponse(
        status_code=422,
        content={"detail": sanitized},
    )


class _MaxBodySizeMiddleware:
    """Reject oversized JSON POST request bodies with HTTP 413 before RAM buffering."""

    def __init__(self, app: ASGIApp, max_bytes: int = _MAX_POST_BODY_BYTES) -> None:
        self.app = app
        self._max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") not in ("POST", "PUT", "PATCH"):
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        cl_raw = headers.get("content-length")
        if cl_raw is not None:
            try:
                if int(cl_raw) > self._max_bytes:
                    resp = JSONResponse(
                        status_code=413,
                        content={"detail": f"Request body exceeds {self._max_bytes} bytes limit."},
                    )
                    await resp(scope, receive, send)
                    return
            except ValueError:
                pass
        received = 0
        chunks: list[dict[str, Any]] = []
        more = True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            if message["type"] != "http.request":
                chunks.append(message)
                break
            body = message.get("body", b"")
            received += len(body)
            if received > self._max_bytes:
                resp = JSONResponse(
                    status_code=413,
                    content={"detail": f"Request body exceeds {self._max_bytes} bytes limit."},
                )
                await resp(scope, receive, send)
                return
            chunks.append(message)
            more = bool(message.get("more_body", False))

        idx = 0

        async def _replay_receive() -> dict[str, Any]:
            nonlocal idx
            if idx < len(chunks):
                msg = chunks[idx]
                idx += 1
                return msg
            return {"type": "http.request", "body": b"", "more_body": False}

        await self.app(scope, _replay_receive, send)


_SECURITY_HEADERS: tuple[tuple[bytes, bytes], ...] = (
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"strict-origin-when-cross-origin"),
    (b"x-frame-options", b"DENY"),
)


class _SecurityHeadersMiddleware:
    """Append defensive HTTP security headers without buffering streaming responses."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def _send_with_headers(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.start":
                raw_headers = list(message.get("headers") or ())
                existing = {k.lower() for k, _ in raw_headers}
                for k, v in _SECURITY_HEADERS:
                    if k not in existing:
                        raw_headers.append((k, v))
                message = {**message, "headers": raw_headers}
            await send(message)

        await self.app(scope, receive, _send_with_headers)


app.add_middleware(_MaxBodySizeMiddleware, max_bytes=_MAX_POST_BODY_BYTES)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept", "If-None-Match"],
    expose_headers=["ETag", "Server-Timing", "Vary", "Retry-After"],
)
class _StrictGZipMiddleware:
    """Apply Starlette GZipMiddleware only when HTTP Accept-Encoding truly accepts gzip (q > 0)."""

    def __init__(self, app: ASGIApp, minimum_size: int = 1024, compresslevel: int = 4) -> None:
        self.app = app
        self._gzip = GZipMiddleware(app, minimum_size=minimum_size, compresslevel=compresslevel)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        if _accepts_gzip(headers.get("accept-encoding", "")):
            await self._gzip(scope, receive, send)
        else:
            await self.app(scope, receive, send)


# Starlette 1.x GZipMiddleware skips responses that already set Content-Encoding (no double-gzip),
# and _StrictGZipMiddleware prevents Starlette's naive `"gzip" in header` check from compressing gzip;q=0.
app.add_middleware(_StrictGZipMiddleware, minimum_size=1024, compresslevel=4)
app.add_middleware(_SecurityHeadersMiddleware)


def _get_city_or_404(store: CityStoreManager, city_id: str) -> CityContext:
    try:
        return store.get_city(city_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown city_id '{city_id}'") from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=f"City data unavailable for '{city_id}'") from exc


def _etag_matches(if_none_match: str | None, current_etag: str) -> bool:
    if not if_none_match or not current_etag:
        return False
    norm_cur = current_etag.strip()
    for part in if_none_match.split(","):
        token = part.strip()
        if token == "*":
            return True
        if token.startswith("W/"):
            token = token[2:].strip()
        if token == norm_cur:
            return True
    return False


def _accepts_gzip(header_value: str) -> bool:
    """Parse HTTP Accept-Encoding q-values strictly (rejects gzip;q=0 and substring matches)."""
    if not header_value:
        return False
    gzip_q: float | None = None
    star_q: float | None = None
    for part in header_value.split(","):
        tokens = [tok.strip() for tok in part.split(";")]
        coding = tokens[0].lower()
        if not coding:
            continue
        q_val = 1.0
        for param in tokens[1:]:
            if "=" not in param:
                continue
            k, v = param.split("=", 1)
            if k.strip().lower() == "q":
                try:
                    parsed = float(v.strip())
                except ValueError:
                    q_val = 0.0
                    break
                if not (0.0 <= parsed <= 1.0):
                    q_val = 0.0
                else:
                    q_val = parsed
                break
        if coding == "gzip":
            gzip_q = q_val
        elif coding == "*":
            star_q = q_val
    if gzip_q is not None:
        return gzip_q > 0.0
    if star_q is not None:
        return star_q > 0.0
    return False


def _edge_travel_times_sparse(
    res: dict[str, Any], edge_idx_list: list[int], use_crowding: bool
) -> dict[int, float]:
    """Compute real travel minutes only for edges on the active route polyline."""
    base_eff: list[float] = res["base_eff"]
    if not use_crowding:
        return {ei: base_eff[ei] for ei in edge_idx_list}
    flows: list[float] = res["flows"]
    alpha_eff: list[float] = res["alpha_eff"]
    inv_cap: list[float] = res["inv_cap"]
    max_r = MAX_BPR_RATIO
    out: dict[int, float] = {}
    for ei in edge_idx_list:
        f_val = flows[ei]
        if f_val > 0.0:
            r = f_val * inv_cap[ei]
            if r > max_r:
                r = max_r
            out[ei] = base_eff[ei] + alpha_eff[ei] * (r * r)
        else:
            out[ei] = base_eff[ei]
    return out


def _pick_representative_path(
    res: dict[str, Any], origin_ward: str
) -> tuple[list[int], str | None]:
    ward_paths: dict[tuple[str, str], list[int]] = res.get("ward_paths") or {}
    for p_type in ("hospital", "school", "market"):
        path = ward_paths.get((origin_ward, p_type))
        if path:
            return path, p_type
    for (_, p_type), path in ward_paths.items():
        if path:
            return path, p_type
    return [], None


def _resolve_origin_node_or_404(ctx: CityContext, origin_ward: str) -> int:
    w_pos = ctx.ward_id_to_idx.get(origin_ward)
    if w_pos is not None:
        return int(ctx.wards[w_pos]["centroid_idx"])
    if origin_ward in ctx.node_id_to_idx:
        return int(ctx.node_id_to_idx[origin_ward])
    if origin_ward in ctx.poi_id_to_meta:
        return int(ctx.poi_id_to_meta[origin_ward]["node_idx"])
    raise HTTPException(
        status_code=404,
        detail=f"Unknown origin_ward '{origin_ward}' in city '{ctx.city_id}'",
    )


def _resolve_dest_nodes_or_404(
    ctx: CityContext, query_kind: str, destination_id: str | None
) -> frozenset[int]:
    if query_kind == "nearest_er":
        return ctx.poi_node_sets.get("hospital", frozenset())
    if not destination_id:
        raise HTTPException(
            status_code=404,
            detail="destination_id is required for query_kind='custom_od'",
        )
    if destination_id in ctx.poi_id_to_meta:
        return frozenset((int(ctx.poi_id_to_meta[destination_id]["node_idx"]),))
    w_pos = ctx.ward_id_to_idx.get(destination_id)
    if w_pos is not None:
        return frozenset((int(ctx.wards[w_pos]["centroid_idx"]),))
    if destination_id in ctx.node_id_to_idx:
        return frozenset((int(ctx.node_id_to_idx[destination_id]),))
    raise HTTPException(
        status_code=404,
        detail=f"Unknown destination_id '{destination_id}' in city '{ctx.city_id}'",
    )


def _invalidate_city_caches(
    fastapi_app: FastAPI,
    city_id: str,
    *,
    topology_changed: bool = True,
) -> None:
    fastapi_app.state.base_map_cache.invalidate_city(city_id)
    if topology_changed:
        fastapi_app.state.sim_cache.invalidate_city(city_id)
        fastapi_app.state.base_eval_cache.invalidate_city(city_id)
        fastapi_app.state.roi_cache.invalidate_city(city_id)
        _clear_roi_flight_locks_for_city(city_id)
        GLOBAL_FLOW_CACHE.evict_city(city_id)


# ---------------------------------------------------------------------------
# Frozen API Routes (1-to-1 with app/backend/contracts/openapi.json)
# ---------------------------------------------------------------------------
@app.get("/health", response_model=HealthResponse, tags=["system"])
@app.get("/api/health", response_model=HealthResponse, tags=["system"])
async def health() -> Any:
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    quorum: QuorumGuard = app.state.quorum
    snap = store.get_health_snapshot()
    if snap is None and not store.is_loading() and not store.has_loaded_once():
        try:
            await anyio.to_thread.run_sync(store.ensure_default_city_loaded)
        except Exception as exc:
            logger.warning("Cold-start city initialization in /health failed: %s", exc)
        snap = store.get_health_snapshot()
    rss_mb, rss_method = measure_process_rss_mb()
    available_cities = list(store.list_cities_snapshot())
    if snap is None:
        is_loading = store.is_loading()
        if not is_loading:
            return JSONResponse(
                status_code=503,
                content={
                    "status": "degraded",
                    "rss_mb": rss_mb,
                    "rss_method": rss_method,
                    "memory_limit_mb": MEMORY_LIMIT_MB,
                    "loaded_city": "unavailable",
                    "available_cities": available_cities,
                    "nodes_count": 0,
                    "edges_count": 0,
                    "raw_edge_count": 0,
                    "corridors_count": 0,
                    "dead_corridors": 0,
                    "lit_osm_pct": 0.0,
                    "step_osm_pct": 0.0,
                    "benchmark_50k_ms": app.state.benchmark_50k_ms,
                    "fault_version": 0,
                    "pii_stored_bytes": 0,
                },
            )
        return HealthResponse(
            status="ok",
            rss_mb=rss_mb,
            rss_method=rss_method,
            memory_limit_mb=MEMORY_LIMIT_MB,
            loaded_city="loading",
            available_cities=available_cities,
            nodes_count=0,
            edges_count=0,
            raw_edge_count=0,
            corridors_count=0,
            dead_corridors=0,
            lit_osm_pct=0.0,
            step_osm_pct=0.0,
            benchmark_50k_ms=app.state.benchmark_50k_ms,
            fault_version=0,
            pii_stored_bytes=0,
        )
    return HealthResponse(
        status="ok",
        rss_mb=rss_mb,
        rss_method=rss_method,
        memory_limit_mb=MEMORY_LIMIT_MB,
        loaded_city=snap.city_id,
        available_cities=available_cities,
        nodes_count=snap.node_count,
        edges_count=snap.directed_edge_count,
        raw_edge_count=snap.raw_edge_count,
        corridors_count=snap.corridor_count,
        dead_corridors=snap.dead_corridors,
        lit_osm_pct=snap.lit_osm_pct,
        step_osm_pct=snap.step_osm_pct,
        benchmark_50k_ms=app.state.benchmark_50k_ms,
        fault_version=quorum.get_fault_version(snap.city_id),
        pii_stored_bytes=0,
    )


@app.get("/api/cities", response_model=CitiesResponse, tags=["cities"])
def list_cities() -> Any:
    _check_rate_or_429("read")
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    return CitiesResponse(default_city=store.default_city, cities=store.list_cities())


@app.get("/api/benchmarks", response_model=BenchmarksResponse, tags=["simulation"])
def get_benchmarks(city_id: str = Query(default="synthetic_pilot", max_length=128)) -> Any:
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    snap = store.get_health_snapshot()
    is_switch = snap is None or snap.city_id != city_id
    _check_rate_or_429("heavy_solve" if is_switch else "read")
    ctx = _get_city_or_404(store, city_id)
    return BenchmarksResponse(city_id=ctx.city_id, benchmark_rows=ctx.benchmark_rows)


@app.get("/api/base-map", response_model=BaseMapResponse, tags=["map"])
def base_map(
    request: Request,
    city_id: str = Query(default="synthetic_pilot", max_length=128),
    include_geojson: bool = False,
) -> Any:
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    quorum: QuorumGuard = app.state.quorum
    base_map_cache: _BoundedLRU = app.state.base_map_cache
    snap = store.get_health_snapshot()
    is_switch = snap is None or snap.city_id != city_id
    _check_rate_or_429("heavy_solve" if is_switch else "read")
    bm_epoch = base_map_cache.city_epoch(city_id)
    ctx = _get_city_or_404(store, city_id)
    if include_geojson and ctx.meta["corridor_count"] > 500:
        raise HTTPException(
            status_code=400,
            detail="Use /api/base-map/geojson for large cities.",
        )
    is_large = ctx.meta["corridor_count"] >= LARGE_GRAPH_CORRIDOR_THRESHOLD
    # threshold=None preserves each stored FaultRecord's persisted quorum_threshold.
    _, _, cards, summary, _ = quorum.get_city_fault_states(city_id, threshold=None)
    fault_version = int(summary["fault_version"])
    bm_key = (ctx.city_id, bool(include_geojson), fault_version)

    cached_entry = base_map_cache.get(bm_key)
    if cached_entry is None:
        corridors_out = [
            {
                "corridor_idx": c["corridor_idx"],
                "corridor_id": c["corridor_id"],
                "display_name": c["display_name"],
                "ui_mode": c["ui_mode"],
                "lit": c["lit"],
                "lit_source": c["lit_source"],
                "step_free": c["step_free"],
                "step_source": c["step_source"],
                "disruption_tier": c["disruption_tier"],
                "cut_rank_pct": c["cut_rank_pct"],
                "static_caution_tier": c["static_caution_tier"],
                "repair_candidate": c["repair_candidate"],
                "dynamic_gate_tag": c["dynamic_gate_tag"],
                "default_fault_type": c["default_fault_type"],
            }
            for c in ctx.corridors_by_idx
            if c
        ]
        repairs_out = [r for r in ctx.repairs_by_idx if r is not None]

        model = BaseMapResponse(
            city_id=ctx.city_id,
            display_name=ctx.meta["display_name"],
            center=[ctx.meta["center_lon"], ctx.meta["center_lat"]],
            zoom=ctx.meta["default_zoom"],
            has_full_gtfs=ctx.meta["has_full_gtfs"],
            has_pmtiles=bool(ctx.manifest_entry.get("has_pmtiles", False)),
            pmtiles_url=None,
            geojson_url=f"/api/base-map/geojson?city_id={ctx.city_id}",
            baked_at_iso=ctx.meta["baked_at_iso"],
            corridors_total=ctx.meta["corridor_count"],
            nodes_count=ctx.meta["node_count"],
            edges_count=ctx.meta["directed_edge_count"],
            raw_edge_count=ctx.meta["raw_edge_count"],
            lit_osm_pct=ctx.meta["lit_osm_pct"],
            step_osm_pct=ctx.meta["step_osm_pct"],
            dynamic_gate_tag=ctx.dynamic_gate_tag,
            dynamic_gate_corridor_id=ctx.dynamic_gate_corridor_id,
            dynamic_gate_repair_id=ctx.dynamic_gate_repair_id,
            wards=ctx.wards,
            pois=ctx.pois,
            intersections=ctx.intersections,
            corridors=corridors_out,
            repairs=repairs_out,
            active_faults=cards,
            fault_summary=summary,
            base_map_geojson=ctx.read_base_map_geojson_dict() if include_geojson else None,
        )
        raw_bytes = model.model_dump_json().encode("utf-8")
        gz4_bytes = gzip.compress(raw_bytes, compresslevel=4)
        digest = hashlib.sha256(raw_bytes).hexdigest()[:24]
        raw_etag = f'"{digest}-raw"'
        gz_etag = f'"{digest}-gz"'
        cached_entry = (raw_bytes, gz4_bytes, raw_etag, gz_etag)
        if quorum.get_fault_version(ctx.city_id) == fault_version:
            base_map_cache.put(bm_key, cached_entry, is_large=is_large, expected_epoch=bm_epoch)

    raw_bytes, gz4_bytes, raw_etag, gz_etag = cached_entry
    wants_gzip = _accepts_gzip(request.headers.get("accept-encoding", ""))
    etag = gz_etag if wants_gzip else raw_etag
    headers = {
        "ETag": etag,
        "Vary": "Accept-Encoding",
        "Cache-Control": "no-cache",
    }
    if _etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)
    if wants_gzip:
        headers["Content-Encoding"] = "gzip"
        return Response(content=gz4_bytes, media_type="application/json", headers=headers)
    return Response(content=raw_bytes, media_type="application/json", headers=headers)


@app.get("/api/base-map/geojson", tags=["map"])
def base_map_geojson(
    request: Request,
    city_id: str = Query(default="synthetic_pilot", max_length=128),
) -> Any:
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    snap = store.get_health_snapshot()
    is_switch = snap is None or snap.city_id != city_id
    _check_rate_or_429("heavy_solve" if is_switch else "read")
    ctx = _get_city_or_404(store, city_id)

    wants_gzip = _accepts_gzip(request.headers.get("accept-encoding", ""))
    file_path = None
    etag: str | None = None
    is_gzip_repr = False

    if (
        wants_gzip
        and ctx.geojson_gz_path is not None
        and ctx.geojson_gz_path.is_file()
        and ctx.geojson_gz_etag
    ):
        file_path = ctx.geojson_gz_path
        etag = ctx.geojson_gz_etag
        is_gzip_repr = True
    elif ctx.geojson_path.is_file() and ctx.geojson_raw_etag:
        file_path = ctx.geojson_path
        etag = ctx.geojson_raw_etag
        is_gzip_repr = False

    if file_path is None or not etag:
        raise HTTPException(status_code=404, detail=f"GeoJSON not found for city '{city_id}'")

    base_headers = {
        "ETag": etag,
        "Vary": "Accept-Encoding",
        "Cache-Control": "public, max-age=3600",
    }
    if _etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=base_headers)

    if is_gzip_repr:
        base_headers["Content-Encoding"] = "gzip"
    return FileResponse(file_path, media_type="application/json", headers=base_headers)


@app.post("/api/simulate", response_model=SimulateResponse, tags=["simulation"])
def simulate(body: SimulateRequest, request: Request) -> Any:
    t0 = time.perf_counter()
    limiter = get_limiter()
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    quorum: QuorumGuard = app.state.quorum
    sim_cache: _BoundedLRU = app.state.sim_cache
    base_eval_cache: _BoundedLRU = app.state.base_eval_cache
    roi_cache: _BoundedLRU = app.state.roi_cache

    wants_gzip = _accepts_gzip(request.headers.get("accept-encoding", ""))
    # Read opt-in sparse flag via query_params so frozen openapi.json stays zero-drift.
    is_sparse = request.query_params.get("sparse", "").strip().lower() in _TRUTHY_QUERY_VALUES

    # Capture per-city cache epochs before loading city context so a concurrent
    # city switch/eviction invalidates stale repopulation writes even across _get_city_or_404 and sim_lock waits.
    sim_epoch = sim_cache.city_epoch(body.city_id)
    eval_epoch = base_eval_cache.city_epoch(body.city_id)
    roi_epoch = roi_cache.city_epoch(body.city_id)

    # Charge heavy_solve before switching to a known inactive city (matches /api/base-map).
    snap = store.get_health_snapshot()
    is_switch = snap is None or snap.city_id != body.city_id
    charged_heavy = False
    if is_switch and any(c.get("city_id") == body.city_id for c in store.list_cities_snapshot()):
        _check_rate_or_429("heavy_solve")
        charged_heavy = True

    try:
        ctx = _get_city_or_404(store, body.city_id)
        is_large = ctx.meta["corridor_count"] >= LARGE_GRAPH_CORRIDOR_THRESHOLD

        # Validate explicit IDs before solving or caching.
        src_idx = _resolve_origin_node_or_404(ctx, body.origin_ward)
        dst_set: frozenset[int] | None = None
        if body.query_kind in ("custom_od", "nearest_er"):
            dst_set = _resolve_dest_nodes_or_404(ctx, body.query_kind, body.destination_id)

        restored_repair_idxs: frozenset[int] = frozenset()
        if body.preview_repair_id:
            r_idx = ctx.repair_id_to_idx.get(body.preview_repair_id)
            if r_idx is None or r_idx <= 0:
                raise HTTPException(
                    status_code=404,
                    detail=f"Unknown preview_repair_id '{body.preview_repair_id}' in city '{ctx.city_id}'",
                )
            restored_repair_idxs = frozenset((r_idx,))

        # Stateless read-only Practice Preview closures (never mutates QuorumGuard!)
        preview_blocked_idxs_mut: set[int] = set()
        for raw_cid in body.preview_blocked_corridor_ids:
            cid = str(raw_cid).strip()
            if not cid:
                continue
            p_idx = ctx.corridor_id_to_idx.get(cid)
            if p_idx is None:
                raise HTTPException(
                    status_code=400,
                    detail=f"Unknown preview_blocked_corridor_id '{cid}' in city '{ctx.city_id}'",
                )
            preview_blocked_idxs_mut.add(p_idx)
        preview_blocked_idxs = frozenset(preview_blocked_idxs_mut)
        is_preview = bool(preview_blocked_idxs)
    except HTTPException:
        if not charged_heavy:
            _check_rate_or_429("read")
        raise

    # Single atomic fault snapshot prevents TOCTOU fault_version mismatch.
    q_blocked, q_caution, cards, fault_summary, gate_overridden = quorum.get_city_fault_states(
        ctx.city_id, threshold=body.quorum_threshold
    )
    fault_version = int(fault_summary["fault_version"])
    fault_by_cid = {card["corridor_id"]: card for card in cards}
    q_blocked_effective = q_blocked | preview_blocked_idxs
    preview_blocked_key = tuple(sorted(preview_blocked_idxs))
    topo_key = (tuple(sorted(q_blocked_effective)), tuple(sorted(q_caution)), bool(gate_overridden))
    quorum_state_key = (
        topo_key,
        tuple((c["corridor_id"], c["unique_ephemeral_sessions"], c["status"]) for c in cards),
    )

    norm_mode = normalize_policy_mode(body.mode)
    norm_gtfs = normalize_gtfs_mode(body.gtfs_mode)
    raw_sev = float(body.severity_pct)
    raw_disc_pen = float(body.disconnected_penalty_min)
    sev_key = round(raw_sev, 1)
    disc_pen_key = round(raw_disc_pen, 1)
    dest_key = (body.destination_id or "") if body.query_kind == "custom_od" else ""
    default_origin_ward = ctx.wards[0]["ward_id"] if ctx.wards else ""

    # Fast pre-baked Bengaluru sparse=1 preset path (charges "read" token).
    if (
        is_sparse
        and ctx.city_id == "bengaluru"
        and body.preview_repair_id is None
        and not is_preview
        and norm_mode in _STATIC_PRESET_MODES
        and norm_gtfs == "full_gtfs"
        and raw_sev in PRESET_SEVERITIES
        and body.query_kind == "city_sweep"
        and body.origin_ward == default_origin_ward
        and body.use_crowding
        and body.use_caution
        and body.compare_naive_gps
        and int(body.msa_iters) == DEFAULT_MSA_ITERS
        and int(body.quorum_threshold) == DEFAULT_QUORUM_THRESHOLD
        and raw_disc_pen == DISCONNECTED_PENALTY_MIN
        and quorum.is_pristine(ctx.city_id)
    ):
        preset_gz = _load_static_preset_gz(
            ctx.city_id,
            norm_mode,
            raw_sev,
            police_opt_in=bool(body.police_opt_in),
            fault_version=fault_version,
        )
        if preset_gz is not None:
            if not charged_heavy:
                _check_rate_or_429("read")
            return _build_cached_sim_response(
                (fault_version, preset_gz),
                fault_version=fault_version,
                wants_gzip=wants_gzip,
                t0=t0,
            )

    cache_key = (
        ctx.city_id,
        norm_mode,
        norm_gtfs,
        raw_sev,
        body.query_kind,
        body.origin_ward,
        dest_key,
        bool(body.police_opt_in),
        bool(body.compare_naive_gps),
        bool(body.use_crowding),
        bool(body.use_caution),
        body.preview_repair_id or "",
        preview_blocked_key,
        int(body.msa_iters),
        int(body.quorum_threshold),
        raw_disc_pen,
        quorum_state_key,
        is_sparse,
    )

    cached_entry = sim_cache.get(cache_key)
    if cached_entry is not None:
        if not charged_heavy:
            _check_rate_or_429("read")
        return _build_cached_sim_response(
            cached_entry,
            fault_version=fault_version,
            wants_gzip=wants_gzip,
            t0=t0,
        )

    if not charged_heavy:
        _check_rate_or_429("heavy_solve")

    sim_lock = _get_sim_flight_lock(cache_key)
    if not sim_lock.acquire(timeout=_SIM_SLOT_TIMEOUT_SEC):
        raise HTTPException(
            status_code=503,
            detail="Server busy solving another request; retry shortly.",
            headers={"Retry-After": "3"},
        )
    try:
        cached_entry = sim_cache.get(cache_key)
        if cached_entry is not None:
            return _build_cached_sim_response(
                cached_entry,
                fault_version=fault_version,
                wants_gzip=wants_gzip,
                t0=t0,
            )

        with limiter.solve_slot(timeout=_SIM_SLOT_TIMEOUT_SEC) as acquired:
            if not acquired:
                raise HTTPException(
                    status_code=503,
                    detail="Server busy solving another request; retry shortly.",
                    headers={"Retry-After": "3"},
                )

            cached_entry = sim_cache.get(cache_key)
            if cached_entry is not None:
                return _build_cached_sim_response(
                    cached_entry,
                    fault_version=fault_version,
                    wants_gzip=wants_gzip,
                    t0=t0,
                )

            active_is_naive = (
                norm_mode == "fastest_msa"
                and norm_gtfs == "road_only"
                and not body.use_crowding
                and not body.use_caution
            )

            # Base equilibrium evaluation cache keyed on effective fault topology (not raw fault_version)
            # and narrowed so origin_ward / destination_id / police_opt_in / compare_naive_gps share solves.
            eval_key = (
                ctx.city_id,
                norm_mode,
                norm_gtfs,
                sev_key,
                bool(body.use_crowding),
                bool(body.use_caution),
                tuple(sorted(restored_repair_idxs)),
                int(body.msa_iters),
                disc_pen_key,
                topo_key,
            )
            eval_bundle = base_eval_cache.get(eval_key)
            if eval_bundle is None:
                active_res = evaluate_city_msa(
                    ctx,
                    mode=norm_mode,
                    gtfs_mode=norm_gtfs,
                    severity_pct=sev_key,
                    use_crowding=body.use_crowding,
                    use_caution=body.use_caution,
                    quorum_blocked_idxs=q_blocked_effective,
                    quorum_caution_idxs=q_caution,
                    gate_overridden=gate_overridden,
                    restored_repair_idxs=restored_repair_idxs,
                    msa_iters=body.msa_iters,
                    disconnected_penalty_min=disc_pen_key,
                    fault_version=fault_version,
                    quorum_threshold=body.quorum_threshold,
                    include_diagnostics=True,
                    store_flow_cache=not is_preview,
                )
                eval_bundle = {
                    "active_res": active_res,
                    "naive_res": active_res if active_is_naive else None,
                }
                if not is_preview and quorum.get_fault_version(ctx.city_id) == fault_version:
                    base_eval_cache.put(
                        eval_key, eval_bundle, is_large=is_large, expected_epoch=eval_epoch
                    )

            active_res = eval_bundle["active_res"]
            naive_res: dict[str, Any] | None = None
            if body.compare_naive_gps:
                if active_is_naive:
                    naive_res = active_res
                else:
                    with _EVAL_BUNDLE_LOCK:
                        naive_res = eval_bundle.get("naive_res")
                    if naive_res is None:
                        naive_res = evaluate_city_msa(
                            ctx,
                            mode="fastest_msa",
                            gtfs_mode="road_only",
                            severity_pct=sev_key,
                            use_crowding=False,
                            use_caution=False,
                            quorum_blocked_idxs=q_blocked_effective,
                            quorum_caution_idxs=q_caution,
                            gate_overridden=gate_overridden,
                            restored_repair_idxs=restored_repair_idxs,
                            msa_iters=1,
                            disconnected_penalty_min=disc_pen_key,
                            fault_version=fault_version,
                            quorum_threshold=body.quorum_threshold,
                            include_diagnostics=True,
                            store_flow_cache=False,
                        )
                        if (
                            not is_preview
                            and quorum.get_fault_version(ctx.city_id) == fault_version
                            and base_eval_cache.city_epoch(ctx.city_id) == eval_epoch
                        ):
                            with _EVAL_BUNDLE_LOCK:
                                eval_bundle["naive_res"] = naive_res

            # Baseline un-repaired ROI cache keyed WITHOUT restored_repair_idxs so previewing a
            # repair keeps top3 populated, and WITH use_crowding + msa_iters to prevent ROI poisoning.
            roi_key = (
                ctx.city_id,
                norm_mode,
                norm_gtfs,
                sev_key,
                bool(body.use_crowding),
                bool(body.use_caution),
                int(body.msa_iters),
                disc_pen_key,
                topo_key,
            )
            if body.query_kind == "city_sweep" or restored_repair_idxs:
                cached_roi = roi_cache.get(roi_key)
                if cached_roi is None:
                    flight_lock = _get_roi_flight_lock(roi_key)
                    if not flight_lock.acquire(timeout=_ROI_FLIGHT_TIMEOUT_SEC):
                        raise HTTPException(
                            status_code=503,
                            detail="Server busy computing repair rankings; retry shortly.",
                            headers={"Retry-After": "3"},
                        )
                    try:
                        cached_roi = roi_cache.get(roi_key)
                        if cached_roi is None:
                            if not restored_repair_idxs:
                                baseline_res = active_res
                            else:
                                roi_base_msa_iters = int(body.msa_iters)
                                base_unrep_key = (
                                    ctx.city_id,
                                    norm_mode,
                                    norm_gtfs,
                                    sev_key,
                                    bool(body.use_crowding),
                                    bool(body.use_caution),
                                    (),
                                    roi_base_msa_iters,
                                    disc_pen_key,
                                    topo_key,
                                )
                                base_unrep_bundle = base_eval_cache.get(base_unrep_key)
                                if base_unrep_bundle is not None:
                                    baseline_res = base_unrep_bundle["active_res"]
                                else:
                                    baseline_res = evaluate_city_msa(
                                        ctx,
                                        mode=norm_mode,
                                        gtfs_mode=norm_gtfs,
                                        severity_pct=sev_key,
                                        use_crowding=body.use_crowding,
                                        use_caution=body.use_caution,
                                        quorum_blocked_idxs=q_blocked_effective,
                                        quorum_caution_idxs=q_caution,
                                        gate_overridden=gate_overridden,
                                        restored_repair_idxs=frozenset(),
                                        msa_iters=roi_base_msa_iters,
                                        disconnected_penalty_min=disc_pen_key,
                                        fault_version=fault_version,
                                        quorum_threshold=body.quorum_threshold,
                                        include_diagnostics=True,
                                        store_flow_cache=not is_preview,
                                    )
                                    if not is_preview and quorum.get_fault_version(ctx.city_id) == fault_version:
                                        base_eval_cache.put(
                                            base_unrep_key,
                                            {
                                                "active_res": baseline_res,
                                                "naive_res": None,
                                            },
                                            is_large=is_large,
                                            expected_epoch=eval_epoch,
                                        )
                            top3, pruned, roi_meta = rank_repair_roi(
                                ctx,
                                baseline_res,
                                mode=norm_mode,
                                gtfs_mode=norm_gtfs,
                                severity_pct=sev_key,
                                use_crowding=body.use_crowding,
                                use_caution=body.use_caution,
                                quorum_blocked_idxs=q_blocked_effective,
                                quorum_caution_idxs=q_caution,
                                gate_overridden=gate_overridden,
                                disconnected_penalty_min=disc_pen_key,
                                fault_version=fault_version,
                                quorum_threshold=body.quorum_threshold,
                            )
                            cached_roi = (top3, pruned, roi_meta)
                            if not is_preview and quorum.get_fault_version(ctx.city_id) == fault_version:
                                roi_cache.put(
                                    roi_key, cached_roi, is_large=is_large, expected_epoch=roi_epoch
                                )
                    finally:
                        flight_lock.release()
                top3, pruned, roi_meta = cached_roi
            else:
                cached_roi = roi_cache.get(roi_key)
                if cached_roi is not None:
                    top3, pruned, roi_meta = cached_roi
                else:
                    top3, pruned, roi_meta = [], [], {
                        "total_disrupted_candidates": 0,
                        "shortlist_evaluated_with_msa": 0,
                        "roi_msa_iters_used": 0,
                        "pruning_method": "static_reachability_prescreen_then_delta_msa",
                    }

            # Route selection & GeoJSON stitching (reuse precomputed active_state arrays)
            naive_route_edges: list[int] = []
            emergency_fallback_payload: dict[str, Any] | None = None
            if body.query_kind in ("custom_od", "nearest_er"):
                if dst_set is None:
                    raise HTTPException(
                        status_code=400,
                        detail="Destination set is required for custom_od and nearest_er queries.",
                    )
                active_state = _make_active_state_tuple(active_res)
                hit_dst, active_route_edges, _, od_real_min = solve_custom_od(
                    ctx,
                    src_idx,
                    dst_set,
                    mode=norm_mode,
                    gtfs_mode=norm_gtfs,
                    severity_pct=sev_key,
                    use_crowding=body.use_crowding,
                    use_caution=body.use_caution,
                    flows=active_res["flows"],
                    quorum_blocked_idxs=q_blocked_effective,
                    quorum_caution_idxs=q_caution,
                    gate_overridden=gate_overridden,
                    restored_repair_idxs=restored_repair_idxs,
                    active_state=active_state,
                )
                route_extra = {
                    "query_kind": body.query_kind,
                    "origin_ward": body.origin_ward,
                    "destination_node_idx": hit_dst,
                    "travel_min": round(od_real_min, 2) if hit_dst is not None else None,
                }
                if hit_dst is None and src_idx not in dst_set:
                    raw_fb = solve_emergency_fallback(
                        ctx,
                        src_idx,
                        dst_set,
                        query_kind=body.query_kind,
                        origin_ward_id=body.origin_ward,
                        active_result=active_res,
                        mode=norm_mode,
                        gtfs_mode=norm_gtfs,
                        severity_pct=sev_key,
                        use_crowding=body.use_crowding,
                        use_caution=body.use_caution,
                        flows=active_res["flows"],
                        quorum_blocked_idxs=q_blocked_effective,
                        quorum_caution_idxs=q_caution,
                        gate_overridden=gate_overridden,
                        restored_repair_idxs=restored_repair_idxs,
                        active_state=active_state,
                    )
                    fb_options_out: list[dict[str, Any]] = []
                    for opt in raw_fb["options"]:
                        opt_edges = opt.pop("_edges")
                        opt_flooded = opt.pop("_flooded_edge_set")
                        opt_edge_times = opt.pop("_edge_times")
                        opt_flows = opt.pop("_cand_flows")
                        opt_dst_node = opt.pop("_destination_node_idx")
                        opt_extra = {
                            "query_kind": body.query_kind,
                            "origin_ward": body.origin_ward,
                            "destination_node_idx": opt_dst_node,
                            "travel_min": opt["eta_min"],
                            "fallback_option_id": opt["option_id"],
                        }
                        opt_steps = build_itinerary_steps(
                            ctx,
                            opt_edges,
                            opt_flows,
                            opt_edge_times,
                            flooded_edge_set=opt_flooded,
                            include_coords=True,
                        )
                        opt["routes_geojson"] = build_route_features(ctx, opt_edges, "fallback", opt_extra)
                        opt["itinerary_steps"] = opt_steps
                        opt["route_breadcrumb"] = build_route_breadcrumb(opt_steps)
                        fb_options_out.append(opt)
                    raw_fb["options"] = fb_options_out
                    emergency_fallback_payload = raw_fb
                if naive_res is not None:
                    if active_is_naive:
                        n_hit, naive_route_edges, n_real_min = hit_dst, active_route_edges, od_real_min
                    else:
                        naive_state = _make_active_state_tuple(naive_res)
                        n_hit, naive_route_edges, _, n_real_min = solve_custom_od(
                            ctx,
                            src_idx,
                            dst_set,
                            mode="fastest_msa",
                            gtfs_mode="road_only",
                            severity_pct=sev_key,
                            use_crowding=False,
                            use_caution=False,
                            flows=None,
                            quorum_blocked_idxs=q_blocked_effective,
                            quorum_caution_idxs=q_caution,
                            gate_overridden=gate_overridden,
                            restored_repair_idxs=restored_repair_idxs,
                            active_state=naive_state,
                        )
                    naive_extra = {
                        "query_kind": body.query_kind,
                        "origin_ward": body.origin_ward,
                        "destination_node_idx": n_hit,
                        "travel_min": round(n_real_min, 2) if n_hit is not None else None,
                    }
                else:
                    naive_extra = None
                source_label = "live_custom_od"
            else:
                active_route_edges, picked_type = _pick_representative_path(active_res, body.origin_ward)
                route_extra = {
                    "query_kind": "city_sweep",
                    "origin_ward": body.origin_ward,
                    "poi_type": picked_type,
                }
                if naive_res is not None:
                    naive_route_edges, n_picked_type = _pick_representative_path(naive_res, body.origin_ward)
                    naive_extra = {
                        "query_kind": "city_sweep",
                        "origin_ward": body.origin_ward,
                        "poi_type": n_picked_type,
                    }
                else:
                    naive_extra = None
                source_label = "live_csr_solver"

            edge_times = _edge_travel_times_sparse(active_res, active_route_edges, body.use_crowding)
            routes_geojson = build_route_features(ctx, active_route_edges, "active", route_extra)
            naive_routes_geojson = (
                build_route_features(ctx, naive_route_edges, "naive", naive_extra)
                if naive_res is not None
                else None
            )
            itinerary_steps = build_itinerary_steps(ctx, active_route_edges, active_res["flows"], edge_times)
            route_breadcrumb = build_route_breadcrumb(itinerary_steps)

            # Corridor runtime states
            gate_status = effective_dynamic_gate_status(
                severity_pct=sev_key,
                gate_overridden=gate_overridden,
                quorum_blocked_idxs=q_blocked,
                quorum_caution_idxs=q_caution,
                dynamic_gate_corridor_idxs=ctx.dynamic_gate_corridor_idxs,
            )
            sev_tier = severity_pct_to_tier(sev_key)
            sev_eps = sev_key + SEVERITY_EPS
            corridor_loads: dict[int, float] = active_res.get("corridor_loads") or {}
            active_route_cidxs = {ctx.csr.corridor_idx[e] for e in active_route_edges}
            naive_route_cidxs = {ctx.csr.corridor_idx[e] for e in naive_route_edges}
            repaired_cidxs: set[int] = set()
            if restored_repair_idxs:
                c_arr = ctx.csr.corridor_idx
                rep_edges_by_idx = ctx.repair_edges_by_idx
                for ri in restored_repair_idxs:
                    if 0 < ri < len(rep_edges_by_idx):
                        for ei in rep_edges_by_idx[ri]:
                            repaired_cidxs.add(c_arr[ei])

            corridor_states: dict[str, dict[str, Any]] = {}
            disrupted_cidxs: set[int] = set()
            quorum_blocked_cidxs: set[int] = set()
            corridors_cut = 0

            for c in ctx.corridors_by_idx:
                if not c:
                    continue
                ci = c["corridor_idx"]
                cid = c["corridor_id"]
                is_dg = ci in ctx.dynamic_gate_corridor_idxs
                f_card = fault_by_cid.get(cid)
                q_count = int(f_card["unique_ephemeral_sessions"]) if f_card else 0
                q_status = str(f_card["status"]) if f_card else (gate_status if is_dg else "CLEAR")
                if is_dg and gate_status == "EDGE_BLOCK":
                    q_status = "EDGE_BLOCK"

                would_be_blocked = (ci in q_blocked_effective) or (is_dg and gate_status == "EDGE_BLOCK")
                would_be_disrupted = c["disruption_tier"] > 0 and (
                    c["cut_rank_pct"] <= sev_eps or c["disruption_tier"] <= sev_tier
                )

                if ci in repaired_cidxs and (would_be_blocked or would_be_disrupted):
                    status = "repaired"
                elif would_be_blocked:
                    status = "quorum_blocked"
                    quorum_blocked_cidxs.add(ci)
                    corridors_cut += 1
                elif would_be_disrupted:
                    status = "disrupted"
                    disrupted_cidxs.add(ci)
                    corridors_cut += 1
                else:
                    status = "active"

                lr = round(float(corridor_loads.get(ci, 0.0)), 2)
                on_active = ci in active_route_cidxs
                on_naive = ci in naive_route_cidxs
                if is_sparse and (
                    status == "active"
                    and lr == 0.0
                    and not on_active
                    and not on_naive
                    and q_count == 0
                ):
                    continue

                corridor_states[cid] = {
                    "status": status,
                    "load_ratio": lr,
                    "on_active_route": on_active,
                    "on_naive_route": on_naive,
                    "quorum_count": q_count,
                    "quorum_status": q_status,
                }

            disrupted_geojson = (
                {"type": "FeatureCollection", "features": []}
                if is_sparse
                else build_disrupted_geojson(ctx, disrupted_cidxs, quorum_blocked_cidxs)
            )

            # Ward runtime states
            naive_er_map: dict[str, float | None] = {}
            if naive_res is not None:
                for nwr in naive_res.get("ward_results") or ():
                    naive_er_map[str(nwr["ward_id"])] = nwr.get("er_eta_min")
            ward_states = [
                {
                    "ward_id": wr["ward_id"],
                    "ward_name": wr["ward_name"],
                    "reachable": wr["reachable"],
                    "isolate_reason": wr["isolate_reason"],
                    "best_er_id": wr["best_er_id"],
                    "best_er_name": wr["best_er_name"],
                    "er_eta_min": wr["er_eta_min"],
                    "naive_er_eta_min": naive_er_map.get(wr["ward_id"]),
                }
                for wr in active_res.get("ward_results") or ()
            ]

            overlay_corridor_idxs = (
                active_route_cidxs
                if body.query_kind != "city_sweep"
                else (active_res.get("active_corridor_idxs") or active_route_cidxs)
            )
            od_er_override: dict[str, Any] | None = None
            if body.query_kind == "nearest_er":
                hit_poi = None
                if route_extra.get("destination_node_idx") is not None:
                    h_node = route_extra["destination_node_idx"]
                    for p in ctx.pois:
                        if p.get("poi_type") == "hospital" and int(p.get("node_idx", -1)) == int(h_node):
                            hit_poi = p
                            break
                od_er_override = {
                    "active": hit_poi is not None,
                    "nearest_hospital_id": hit_poi["poi_id"] if hit_poi else None,
                    "hospital_name": hit_poi["poi_name"] if hit_poi else None,
                    "eta_min": route_extra.get("travel_min"),
                    "naive_eta_min": naive_extra.get("travel_min") if naive_extra else None,
                }
            overlays = build_overlays(
                ctx=ctx,
                active_result=active_res,
                naive_result=naive_res,
                top3=top3,
                pruned=pruned,
                roi_meta=roi_meta,
                police_opt_in=body.police_opt_in,
                active_corridor_idxs=overlay_corridor_idxs,
                origin_ward_id=body.origin_ward,
                od_er_override=od_er_override,
            )

            kpis = {
                "essential_access_pct": active_res["essential_access_pct"],
                "naive_access_pct": naive_res["essential_access_pct"] if naive_res else None,
                "hospital_access_pct": active_res["hospital_access_pct"],
                "school_access_pct": active_res["school_access_pct"],
                "market_access_pct": active_res["market_access_pct"],
                "full_access_wards": active_res["full_access_wards"],
                "isolated_wards": active_res["isolated_wards"],
                "naive_isolated_wards": naive_res["isolated_wards"] if naive_res else None,
                "reachable_pairs": active_res["reachable_pairs"],
                "avg_reachable_min": active_res["avg_reachable_min"],
                "effective_travel_min": active_res["effective_travel_min"],
                "naive_travel_min": naive_res["effective_travel_min"] if naive_res else None,
                "avg_er_reachable_min": active_res["avg_er_reachable_min"],
                "effective_er_min": active_res["effective_er_min"],
                "naive_er_min": naive_res["effective_er_min"] if naive_res else None,
                "safe_lit_share_pct": active_res["safe_lit_share_pct"],
                "naive_lit_share_pct": naive_res["safe_lit_share_pct"] if naive_res else None,
                "step_free_share_pct": active_res["step_free_share_pct"],
                "naive_step_free_share_pct": naive_res["step_free_share_pct"] if naive_res else None,
                "max_edge_load_ratio": active_res["max_edge_load_ratio"],
                "naive_load_ratio": naive_res["max_edge_load_ratio"] if naive_res else None,
                "overloaded_edges_count": active_res["overloaded_edges_count"],
                "naive_overloaded_edges_count": naive_res["overloaded_edges_count"] if naive_res else None,
            }

            solve_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            payload_dict: dict[str, Any] = {
                "city_id": ctx.city_id,
                "solve_latency_ms": solve_ms,
                "source": source_label,
                "fault_version": fault_version,
                "solver_config": {
                    "msa_iters_used": active_res["msa_iters_used"],
                    "roi_msa_iters_used": int(roi_meta.get("roi_msa_iters_used", 0)),
                    "dark_penalty_time_mult": DARK_PENALTY_TIME_MULT,
                    "disconnected_penalty_min": raw_disc_pen,
                    "quorum_threshold": body.quorum_threshold,
                    "use_crowding": body.use_crowding,
                    "use_caution": body.use_caution,
                },
                "scenario": {
                    "mode": norm_mode,
                    "gtfs_mode": norm_gtfs,
                    "severity_pct": raw_sev,
                    "corridors_cut": corridors_cut,
                    "corridors_total": ctx.meta["corridor_count"],
                    "corridors_blocked_quorum": len(quorum_blocked_cidxs),
                    "dynamic_gate_status": gate_status,
                    "preview_repair_id": body.preview_repair_id,
                    "fault_version": fault_version,
                },
                "kpis": kpis,
                "corridor_states": corridor_states,
                "ward_states": ward_states,
                "route_breadcrumb": route_breadcrumb,
                "routes_geojson": routes_geojson,
                "naive_routes_geojson": naive_routes_geojson,
                "disrupted_geojson": disrupted_geojson,
                "itinerary_steps": itinerary_steps,
                "overlays": overlays,
                "benchmark_rows": [] if is_sparse else ctx.benchmark_rows,
                "emergency_fallback": emergency_fallback_payload,
                "pii_stored_bytes": 0,
            }

            cacheable = (not is_preview) and quorum.get_fault_version(ctx.city_id) == fault_version
            gz_cached, out_bytes = _encode_sim_responses(
                payload_dict,
                live_source=source_label,
                wants_gzip=wants_gzip,
                cacheable=cacheable,
            )
            if cacheable and gz_cached is not None:
                sim_cache.put(
                    cache_key, (fault_version, gz_cached), is_large=is_large, expected_epoch=sim_epoch
                )

            total_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            headers = {
                "Vary": "Accept-Encoding",
                "Server-Timing": f"solve;dur={solve_ms}, total;dur={total_ms}",
            }
            if wants_gzip:
                headers["Content-Encoding"] = "gzip"
            return Response(content=out_bytes, media_type="application/json", headers=headers)
    finally:
        sim_lock.release()


@app.post("/api/report-fault", response_model=ReportFaultResponse, tags=["faults"])
def report_fault(body: ReportFaultRequest) -> Any:
    _check_rate_or_429("quorum_write")
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    quorum: QuorumGuard = app.state.quorum
    ctx = _get_city_or_404(store, body.city_id)

    c_idx = ctx.corridor_id_to_idx.get(body.corridor_id)
    if c_idx is None:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown corridor_id '{body.corridor_id}' in city '{ctx.city_id}'",
        )
    corridor = ctx.corridors_by_idx[c_idx]
    topo_before = quorum.get_topology_version(ctx.city_id)
    try:
        result = quorum.submit_fault(
            city_id=ctx.city_id,
            corridor_id=body.corridor_id,
            corridor_idx=c_idx,
            display_name=corridor["display_name"],
            category=body.category,
            ephemeral_nonce=body.ephemeral_nonce,
            note=body.note,
            session_burst=body.session_burst,
            threshold=body.quorum_threshold,
            is_dynamic_gate=c_idx in ctx.dynamic_gate_corridor_idxs,
        )
    except FaultCapacityError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    topo_changed = quorum.get_topology_version(ctx.city_id) != topo_before
    _invalidate_city_caches(app, ctx.city_id, topology_changed=topo_changed)
    return ReportFaultResponse(**result)


@app.post("/api/reset-faults", response_model=ResetFaultsResponse, tags=["faults"])
def reset_faults(body: ResetFaultsRequest) -> Any:
    _check_rate_or_429("quorum_write")
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    quorum: QuorumGuard = app.state.quorum
    ctx = _get_city_or_404(store, body.city_id)
    topo_before = quorum.get_topology_version(ctx.city_id)
    result = quorum.reset_city(ctx.city_id, restore_auto_gate=body.restore_auto_gate)
    topo_changed = quorum.get_topology_version(ctx.city_id) != topo_before
    _invalidate_city_caches(app, ctx.city_id, topology_changed=topo_changed)
    return ResetFaultsResponse(**result)


@app.post("/api/assistant", response_model=AssistantResponse, tags=["assistant"])
def assistant_endpoint(body: AssistantRequest) -> Any:
    _check_rate_or_429("assistant")
    _ensure_state(app)
    store: CityStoreManager = app.state.store
    ctx = _get_city_or_404(store, body.city_id)
    try:
        return handle_assistant_request(body, ctx)
    except ValueError as exc:
        detail = (
            "Message cannot be empty."
            if "empty" in str(exc).lower()
            else "Personal contact details are not sent or stored."
        )
        raise HTTPException(
            status_code=400,
            detail=detail,
        ) from exc


@app.post(
    "/api/assistant/tts",
    tags=["assistant"],
    responses={
        200: {"content": {"audio/wav": {}}, "description": "Synthesized WAV audio"},
        204: {"description": "TTS unavailable; client falls back to browser speechSynthesis"},
    },
)
def assistant_tts_endpoint(body: AssistantTtsRequest) -> Response:
    _check_rate_or_429("assistant_tts")
    try:
        cleaned_text = sanitize_tts_text(body.text)
    except ValueError as exc:
        detail = (
            "Text cannot be empty."
            if "empty" in str(exc).lower()
            else "Personal contact details are not sent or stored."
        )
        raise HTTPException(
            status_code=400,
            detail=detail,
        ) from exc

    wav_bytes, fallback_reason = synthesize_assistant_speech(cleaned_text)
    if wav_bytes is None:
        return Response(
            status_code=204,
            headers={
                "Cache-Control": "no-store",
                "X-TTS-Fallback-Reason": fallback_reason or "upstream_error",
            },
        )
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "Cache-Control": "no-store",
            "X-TTS-Source": "gemini",
        },
    )


# Optional unified offline SPA catch-all (excluded from OpenAPI schema so frozen contract stays exact)
def serve_spa(full_path: str, request: Request | None = None) -> Response:
    if full_path == "health" or full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    dist_root = FRONTEND_DIST_DIR.resolve()
    if not dist_root.is_dir():
        raise HTTPException(status_code=404, detail="Not found")
    if full_path:
        candidate = (dist_root / full_path).resolve()
        if not candidate.is_relative_to(dist_root):
            raise HTTPException(status_code=404, detail="Not found")
        if candidate.is_file():
            assets_root = dist_root / "assets"
            if candidate.is_relative_to(assets_root):
                asset_headers = {
                    "Cache-Control": "public, max-age=31536000, immutable",
                    "Vary": "Accept-Encoding",
                }
                accept_enc = request.headers.get("accept-encoding", "") if request is not None else ""
                if _accepts_gzip(accept_enc):
                    gz_candidate = candidate.with_name(candidate.name + ".gz").resolve()
                    if gz_candidate.is_relative_to(dist_root) and gz_candidate.is_file():
                        suffix = candidate.suffix.lower()
                        media_type = (
                            _STATIC_ASSET_MEDIA_TYPES.get(suffix)
                            or mimetypes.guess_type(candidate.name)[0]
                            or "application/octet-stream"
                        )
                        asset_headers["Content-Encoding"] = "gzip"
                        return FileResponse(gz_candidate, media_type=media_type, headers=asset_headers)
                return FileResponse(candidate, headers=asset_headers)
            return FileResponse(candidate)
    index_file = dist_root / "index.html"
    if index_file.is_file():
        return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
    raise HTTPException(status_code=404, detail="Not found")


@app.get("/{full_path:path}", include_in_schema=False)
def _serve_spa_route(full_path: str, request: Request) -> Response:
    return serve_spa(full_path, request)
