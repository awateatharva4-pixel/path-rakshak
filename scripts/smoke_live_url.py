"""Pure-stdlib live URL smoke checker for deployed Path Rakshak instances."""
from __future__ import annotations

import argparse
import gzip
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

SPARSE_MAX_WIRE_BYTES = 150 * 1024
MAX_RSS_MB = 512.0


def _http_request(
    url: str,
    *,
    method: str = "GET",
    json_body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 60.0,
) -> tuple[int, dict[str, str], bytes, float]:
    req_headers: dict[str, str] = {"User-Agent": "path-rakshak-smoke/1.0"}
    data: bytes | None = None
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    if headers:
        req_headers.update(headers)

    if urllib.parse.urlsplit(url).scheme.lower() not in {"http", "https"}:
        raise ValueError(f"Unsupported URL scheme (expected http:// or https://): {url}")
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = int(resp.status)
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        status = int(exc.code)
        resp_headers = {k.lower(): v for k, v in (exc.headers.items() if exc.headers else [])}
        raw = exc.read() if exc.fp is not None else b""
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return status, resp_headers, raw, elapsed_ms


def _decode_single_pass_gzip(headers: dict[str, str], raw: bytes) -> tuple[bytes, bool]:
    enc = headers.get("content-encoding", "").lower()
    if enc == "gzip":
        return gzip.decompress(raw), True
    return raw, False


def run_smoke(base_url: str, timeout: float = 60.0) -> list[dict[str, Any]]:
    base = base_url.rstrip("/")
    results: list[dict[str, Any]] = []

    def check(name: str, ok: bool, detail: str) -> None:
        results.append({"name": name, "ok": ok, "detail": detail})

    # 1. GET /health
    try:
        st, hdrs, raw, ms = _http_request(f"{base}/health", timeout=timeout)
        body_bytes, _ = _decode_single_pass_gzip(hdrs, raw)
        data = json.loads(body_bytes.decode("utf-8"))
        ok = (
            st == 200
            and data.get("status") == "ok"
            and data.get("pii_stored_bytes") == 0
            and float(data.get("rss_mb", 9999.0)) < MAX_RSS_MB
        )
        check(
            "GET /health",
            ok,
            f"status={st} rss={data.get('rss_mb')}MB pii={data.get('pii_stored_bytes')} "
            f"bench={data.get('benchmark_50k_ms')} ({ms}ms)",
        )
    except Exception as exc:
        check("GET /health", False, f"error: {exc}")

    # 2. GET /api/cities
    try:
        st, hdrs, raw, ms = _http_request(f"{base}/api/cities", timeout=timeout)
        body_bytes, _ = _decode_single_pass_gzip(hdrs, raw)
        data = json.loads(body_bytes.decode("utf-8"))
        by_id = {c["city_id"]: c for c in data.get("cities", [])}
        ok = (
            st == 200
            and bool(by_id.get("synthetic_pilot", {}).get("available"))
            and bool(by_id.get("bengaluru", {}).get("available"))
        )
        check("GET /api/cities", ok, f"status={st} cities={sorted(by_id)} ({ms}ms)")
    except Exception as exc:
        check("GET /api/cities", False, f"error: {exc}")

    # 3. GET /api/base-map/geojson (gzip single-pass + ETag/304)
    try:
        geo_url = f"{base}/api/base-map/geojson?city_id=bengaluru"
        st, hdrs, raw, ms = _http_request(geo_url, headers={"Accept-Encoding": "gzip"}, timeout=timeout)
        decoded, was_gz = _decode_single_pass_gzip(hdrs, raw)
        payload = json.loads(decoded.decode("utf-8"))
        etag = hdrs.get("etag", "")
        feat_count = len(payload.get("features") or [])
        ok_200 = st == 200 and was_gz and payload.get("type") == "FeatureCollection" and feat_count >= 14000 and bool(etag)
        check(
            "GET /api/base-map/geojson (gz)",
            ok_200,
            f"status={st} gz={was_gz} wire={len(raw):,}B features={feat_count} etag={bool(etag)} ({ms}ms)",
        )
        if etag:
            st304, _, _, ms304 = _http_request(
                geo_url,
                headers={"Accept-Encoding": "gzip", "If-None-Match": etag},
                timeout=timeout,
            )
            check("GET /api/base-map/geojson (304)", st304 == 304, f"status={st304} ({ms304}ms)")
        else:
            check("GET /api/base-map/geojson (304)", False, "missing ETag from 200 response")
    except Exception as exc:
        check("GET /api/base-map/geojson (gz)", False, f"error: {exc}")

    # 4. GET /api/base-map (gzip single-pass + ETag/304)
    sample_corridor_id = "C_1"
    try:
        bm_url = f"{base}/api/base-map?city_id=bengaluru"
        st, hdrs, raw, ms = _http_request(bm_url, headers={"Accept-Encoding": "gzip"}, timeout=timeout)
        decoded, was_gz = _decode_single_pass_gzip(hdrs, raw)
        payload = json.loads(decoded.decode("utf-8"))
        etag = hdrs.get("etag", "")
        corridors = payload.get("corridors") or []
        if corridors:
            sample_corridor_id = str(corridors[0]["corridor_id"])
        ok_200 = (
            st == 200
            and was_gz
            and payload.get("city_id") == "bengaluru"
            and bool(etag)
            and bool(corridors)
            and bool(payload.get("wards"))
            and bool(payload.get("pois"))
        )
        check(
            "GET /api/base-map (gz+ETag)",
            ok_200,
            f"status={st} gz={was_gz} wire={len(raw):,}B corridors={len(corridors)} etag={bool(etag)} ({ms}ms)",
        )
        if etag:
            st304, _, _, ms304 = _http_request(
                bm_url,
                headers={"Accept-Encoding": "gzip", "If-None-Match": etag},
                timeout=timeout,
            )
            check("GET /api/base-map (304)", st304 == 304, f"status={st304} ({ms304}ms)")
        else:
            check("GET /api/base-map (304)", False, "missing ETag from 200 response")
    except Exception as exc:
        check("GET /api/base-map (gz+ETag)", False, f"error: {exc}")

    # 5. POST /api/simulate?sparse=1 (< 150 KB gz, pii_stored_bytes == 0)
    try:
        sim_body = {
            "city_id": "bengaluru",
            "mode": "combined",
            "gtfs_mode": "full_gtfs",
            "severity_pct": 44.8,
            "query_kind": "city_sweep",
            "origin_ward": "W1",
        }
        st, hdrs, raw, ms = _http_request(
            f"{base}/api/simulate?sparse=1",
            method="POST",
            json_body=sim_body,
            headers={"Accept-Encoding": "gzip"},
            timeout=timeout,
        )
        decoded, was_gz = _decode_single_pass_gzip(hdrs, raw)
        payload = json.loads(decoded.decode("utf-8"))
        ok_sim = (
            st == 200
            and was_gz
            and len(raw) < SPARSE_MAX_WIRE_BYTES
            and payload.get("pii_stored_bytes") == 0
            and not payload.get("benchmark_rows")
            and len(payload.get("corridor_states") or {}) > 0
        )
        check(
            "POST /api/simulate?sparse=1",
            ok_sim,
            f"status={st} gz={was_gz} wire={len(raw):,}B (<{SPARSE_MAX_WIRE_BYTES:,}B) "
            f"raw={len(decoded):,}B pii={payload.get('pii_stored_bytes')} "
            f"cs={len(payload.get('corridor_states') or {})} ({ms}ms)",
        )
    except Exception as exc:
        check("POST /api/simulate?sparse=1", False, f"error: {exc}")

    # 6. PII 400 rejection on POST /api/report-fault
    try:
        pii_body = {
            "city_id": "bengaluru",
            "corridor_id": sample_corridor_id,
            "category": "dark_street",
            "ephemeral_nonce": "smoke_pii_check",
            "note": "contact smoke.test@example.com urgently",
        }
        st, hdrs, raw, ms = _http_request(
            f"{base}/api/report-fault",
            method="POST",
            json_body=pii_body,
            timeout=timeout,
        )
        decoded_err, _ = _decode_single_pass_gzip(hdrs, raw)
        err_text = decoded_err.decode("utf-8", errors="replace").lower()
        ok_pii = st == 400 and "pii" in err_text
        check("POST /api/report-fault (PII 400)", ok_pii, f"status={st} pii_msg={'pii' in err_text} ({ms}ms)")
    except Exception as exc:
        check("POST /api/report-fault (PII 400)", False, f"error: {exc}")

    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke-check a live Path Rakshak deployment URL.")
    parser.add_argument("url", help="Base URL, e.g. https://path-rakshak.onrender.com")
    parser.add_argument("--timeout", type=float, default=60.0, help="Per-request timeout in seconds")
    args = parser.parse_args()

    results = run_smoke(args.url, timeout=args.timeout)
    passed = 0
    for item in results:
        tag = "PASS" if item["ok"] else "FAIL"
        if item["ok"]:
            passed += 1
        print(f"[{tag}] {item['name']:<32} {item['detail']}")

    total = len(results)
    print(f"\nSummary: {passed}/{total} checks passed.")
    return 0 if passed == total else 1


if __name__ == "__main__":
    raise SystemExit(main())
