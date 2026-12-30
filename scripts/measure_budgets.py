"""Reproducible latency, wire-byte, and RSS budget profiler for Path Rakshak.

Uses stdlib + fastapi.testclient + Win32 ctypes / POSIX resource RSS measurement.
Saves structured results to `.plan3_metrics/budgets.json`.
"""
from __future__ import annotations

import ctypes
import gzip
import json
import os
import sys
import time
import tracemalloc
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def measure_rss_mb() -> tuple[float, str]:
    """Measure current process RSS in MB using stdlib only (Win32 ctypes / POSIX resource)."""
    if sys.platform == "win32":
        try:
            from ctypes import wintypes

            class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
                _fields_ = [
                    ("cb", wintypes.DWORD),
                    ("PageFaultCount", wintypes.DWORD),
                    ("PeakWorkingSetSize", ctypes.c_size_t),
                    ("WorkingSetSize", ctypes.c_size_t),
                    ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                    ("PagefileUsage", ctypes.c_size_t),
                    ("PeakPagefileUsage", ctypes.c_size_t),
                ]

            counters = PROCESS_MEMORY_COUNTERS()
            counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
            kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel32.GetCurrentProcess.restype = wintypes.HANDLE
            handle = kernel32.GetCurrentProcess()
            candidates = []
            if hasattr(kernel32, "K32GetProcessMemoryInfo"):
                candidates.append(kernel32.K32GetProcessMemoryInfo)
            try:
                psapi = ctypes.WinDLL("psapi", use_last_error=True)
                if hasattr(psapi, "GetProcessMemoryInfo"):
                    candidates.append(psapi.GetProcessMemoryInfo)
            except OSError:
                pass
            for fn in candidates:
                fn.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESS_MEMORY_COUNTERS), wintypes.DWORD]
                fn.restype = wintypes.BOOL
                if fn(handle, ctypes.byref(counters), counters.cb):
                    return round(counters.WorkingSetSize / (1024.0 * 1024.0), 2), "win32_WorkingSetSize"
        except Exception:
            pass
    else:
        try:
            import resource

            rss_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            divisor = (1024.0 * 1024.0) if sys.platform == "darwin" else 1024.0
            return round(rss_kb / divisor, 2), "posix_ru_maxrss"
        except Exception:
            pass

    if not tracemalloc.is_tracing():
        tracemalloc.start()
    cur, _ = tracemalloc.get_traced_memory()
    return round(cur / (1024.0 * 1024.0), 2), "tracemalloc_current"


def _send_measured(
    client: Any,
    method: str,
    url: str,
    *,
    json_body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, float, int, int, str, dict[str, str], bytes]:
    req_headers = {"Accept-Encoding": "gzip"}
    if headers:
        req_headers.update(headers)
    req = client.build_request(method, url, json=json_body, headers=req_headers)
    t0 = time.perf_counter()
    resp = client.send(req, stream=True)
    try:
        raw_wire = b"".join(resp.iter_raw())
        status = resp.status_code
        resp_headers = {k.lower(): v for k, v in resp.headers.items()}
    finally:
        resp.close()
    wall_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    enc = resp_headers.get("content-encoding", "")
    if status == 304 or not raw_wire:
        decoded = b""
    elif enc == "gzip":
        decoded = gzip.decompress(raw_wire)
    else:
        decoded = raw_wire
    return status, wall_ms, len(decoded), len(raw_wire), enc or "identity", resp_headers, decoded


def run_measurements() -> dict[str, Any]:
    os.environ.setdefault("PR_STARTUP_BENCHMARK", "0")

    t_imp0 = time.perf_counter()
    from fastapi.testclient import TestClient

    from app.backend.main import app

    import_ms = round((time.perf_counter() - t_imp0) * 1000.0, 2)
    rows: list[dict[str, Any]] = []

    def record(
        name: str,
        city: str,
        mode: str,
        status: int,
        wall_ms: float,
        raw_b: int,
        wire_b: int,
        enc: str,
        note: str = "",
    ) -> None:
        rss_mb, rss_method = measure_rss_mb()
        rows.append(
            {
                "name": name,
                "city": city,
                "mode": mode,
                "status": status,
                "wall_ms": wall_ms,
                "raw_bytes": raw_b,
                "wire_bytes": wire_b,
                "encoding": enc,
                "rss_mb": rss_mb,
                "rss_method": rss_method,
                "note": note,
            }
        )

    t_boot0 = time.perf_counter()
    with TestClient(app) as client:
        boot_ms = round((time.perf_counter() - t_boot0) * 1000.0, 2)
        boot_rss_mb, boot_rss_method = measure_rss_mb()

        # System endpoints
        for path in ("/health", "/api/cities"):
            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(client, "GET", path)
            record(f"GET {path}", "-", "default", st, ms, raw_b, wire_b, enc)

        for city_id in ("synthetic_pilot", "bengaluru"):
            # Reset faults for deterministic pristine state
            rst = client.post("/api/reset-faults", json={"city_id": city_id, "restore_auto_gate": True})
            if rst.status_code != 200:
                record("POST /api/reset-faults", city_id, "reset", rst.status_code, 0.0, 0, 0, "identity", "reset failed")

            # /api/base-map cold, warm, 304
            st, ms, raw_b, wire_b, enc, hdrs, bm_decoded = _send_measured(
                client, "GET", f"/api/base-map?city_id={city_id}"
            )
            etag = hdrs.get("etag", "")
            origin_ward = "W1"
            try:
                bm_json = json.loads(bm_decoded.decode("utf-8")) if bm_decoded else {}
                wards = bm_json.get("wards") or []
                if wards:
                    origin_ward = str(wards[0]["ward_id"])
            except ValueError:
                pass
            record("GET /api/base-map (cold)", city_id, "default", st, ms, raw_b, wire_b, enc)

            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                client, "GET", f"/api/base-map?city_id={city_id}"
            )
            record("GET /api/base-map (warm)", city_id, "default", st, ms, raw_b, wire_b, enc)

            if etag:
                st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                    client,
                    "GET",
                    f"/api/base-map?city_id={city_id}",
                    headers={"If-None-Match": etag},
                )
                record("GET /api/base-map (304)", city_id, "etag", st, ms, raw_b, wire_b, enc)
            else:
                record("GET /api/base-map (304)", city_id, "etag", 0, 0.0, 0, 0, "identity", "missing ETag")

            # /api/base-map/geojson
            st, ms, raw_b, wire_b, enc, hdrs, _ = _send_measured(
                client, "GET", f"/api/base-map/geojson?city_id={city_id}"
            )
            record("GET /api/base-map/geojson", city_id, "gzip", st, ms, raw_b, wire_b, enc)

            sim_payload = {
                "city_id": city_id,
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": origin_ward,
            }
            # full (cold + warm)
            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                client, "POST", "/api/simulate", json_body=sim_payload
            )
            record("POST /api/simulate (cold)", city_id, "full", st, ms, raw_b, wire_b, enc)
            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                client, "POST", "/api/simulate", json_body=sim_payload
            )
            record("POST /api/simulate (warm)", city_id, "full", st, ms, raw_b, wire_b, enc)

            # sparse=1 (cold + warm)
            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                client, "POST", "/api/simulate?sparse=1", json_body=sim_payload
            )
            record("POST /api/simulate (cold)", city_id, "sparse=1", st, ms, raw_b, wire_b, enc)
            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                client, "POST", "/api/simulate?sparse=1", json_body=sim_payload
            )
            record("POST /api/simulate (warm)", city_id, "sparse=1", st, ms, raw_b, wire_b, enc)

            # nearest_er reusing warm equilibrium
            er_payload = {**sim_payload, "query_kind": "nearest_er"}
            st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
                client, "POST", "/api/simulate?sparse=1", json_body=er_payload
            )
            record("POST /api/simulate nearest_er", city_id, "sparse=1", st, ms, raw_b, wire_b, enc)

        # Measure switch bengaluru -> synthetic_pilot
        st, ms, raw_b, wire_b, enc, _, _ = _send_measured(
            client, "GET", "/api/base-map?city_id=synthetic_pilot"
        )
        record("Switch BLR -> pilot", "synthetic_pilot", "switch", st, ms, raw_b, wire_b, enc)

    return {
        "timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "import_ms": import_ms,
        "lifespan_boot_ms": boot_ms,
        "rss_after_boot_mb": boot_rss_mb,
        "rss_method": boot_rss_method,
        "measurements": rows,
    }


def _print_table(report: dict[str, Any]) -> None:
    print(
        f"import_ms={report['import_ms']}  "
        f"boot_ms={report['lifespan_boot_ms']}  "
        f"rss_after_boot={report['rss_after_boot_mb']} MB ({report['rss_method']})"
    )
    header = (
        f"{'Endpoint':<32} {'City':<16} {'Mode':<9} {'St':>3} "
        f"{'Wall ms':>8} {'Raw B':>10} {'Wire B':>9} {'Enc':<8} {'RSS MB':>7}"
    )
    print(header)
    print("-" * len(header))
    for r in report["measurements"]:
        print(
            f"{r['name']:<32} {r['city']:<16} {r['mode']:<9} {r['status']:>3} "
            f"{r['wall_ms']:>8.2f} {r['raw_bytes']:>10,d} {r['wire_bytes']:>9,d} "
            f"{r['encoding']:<8} {r['rss_mb']:>7.2f}"
        )


def main() -> int:
    enforce = "--enforce" in sys.argv[1:]
    report = run_measurements()
    _print_table(report)
    out_path = REPO_ROOT / ".plan3_metrics" / "budgets.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nSaved JSON report to {out_path}")
    if enforce:
        failures = [r for r in report["measurements"] if r["status"] not in (200, 304)]
        if failures:
            print(f"Budget enforcement failed on {len(failures)} checks.")
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
