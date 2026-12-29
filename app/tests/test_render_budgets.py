"""Render free-tier hardening, IP-free rate limiter, sparse wire, and budget tests."""
from __future__ import annotations

import ast
import gzip
import json
import os
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import app.backend.main as main_mod
from app.backend.csr_solver import measure_process_rss_mb
from app.backend.main import app
from app.backend.rate_limit import RouteRateLimiter, get_limiter
from app.tests._constants import FORBIDDEN_IMPORTS

APP_ROOT = Path(__file__).resolve().parent.parent
RATE_LIMIT_PATH = APP_ROOT / "backend" / "rate_limit.py"
SPARSE_GZIP_BUDGET_BYTES = 55_000
MAX_SWITCH_RSS_MB = 250.0


class TestRouteRateLimiter(unittest.TestCase):
    def tearDown(self) -> None:
        get_limiter().reset()

    def test_token_bucket_exhaustion_and_reset(self) -> None:
        limiter = RouteRateLimiter(policies={"read": (5.0, 3.0), "heavy_solve": (2.0, 2.0)})
        with patch.dict(os.environ, {"PR_RATE_LIMIT_ENABLED": "1"}):
            self.assertIsNone(limiter.check_rate("heavy_solve"))
            self.assertIsNone(limiter.check_rate("heavy_solve"))
            retry_after = limiter.check_rate("heavy_solve")
            self.assertIsInstance(retry_after, int)
            self.assertGreaterEqual(retry_after, 1)

            # Unknown route class falls back to "read" bucket (burst 3).
            self.assertIsNone(limiter.check_rate("unknown_route"))
            self.assertIsNone(limiter.check_rate("unknown_route"))
            self.assertIsNone(limiter.check_rate("read"))
            read_retry = limiter.check_rate("unknown_route")
            self.assertIsInstance(read_retry, int)
            self.assertGreaterEqual(read_retry, 1)

            limiter.reset()
            self.assertIsNone(limiter.check_rate("heavy_solve"))
            self.assertIsNone(limiter.check_rate("read"))

    def test_rate_limit_disabled_via_env(self) -> None:
        limiter = RouteRateLimiter(policies={"read": (1.0, 1.0), "heavy_solve": (1.0, 1.0)})
        with patch.dict(os.environ, {"PR_RATE_LIMIT_ENABLED": "0"}):
            for _ in range(10):
                self.assertIsNone(limiter.check_rate("heavy_solve"))
                self.assertIsNone(limiter.check_rate("read"))

    def test_solve_slot_enforces_concurrency_and_releases_on_exception(self) -> None:
        with patch.dict(os.environ, {"PR_MAX_CONCURRENT_SOLVES": "1"}):
            limiter = RouteRateLimiter()
            self.assertEqual(limiter.max_concurrent_solves, 1)

            entered = threading.Event()
            release = threading.Event()
            second_acquired: list[bool] = []

            def holder() -> None:
                with limiter.solve_slot(timeout=0.5) as ok:
                    self.assertTrue(ok)
                    entered.set()
                    release.wait(timeout=2.0)

            t = threading.Thread(target=holder)
            t.start()
            self.assertTrue(entered.wait(timeout=1.0))

            with limiter.solve_slot(timeout=0.05) as ok_second:
                second_acquired.append(ok_second)

            release.set()
            t.join(timeout=2.0)
            self.assertEqual(second_acquired, [False])

            # Exception inside context must still release the slot.
            with self.assertRaises(RuntimeError):
                with limiter.solve_slot(timeout=0.2) as ok_exc:
                    self.assertTrue(ok_exc)
                    raise RuntimeError("boom")

            with limiter.solve_slot(timeout=0.2) as ok_after:
                self.assertTrue(ok_after)

        # reset() rebuilds semaphore from env var.
        with patch.dict(os.environ, {"PR_MAX_CONCURRENT_SOLVES": "3"}):
            limiter.reset()
            self.assertEqual(limiter.max_concurrent_solves, 3)

    def test_singleton_get_limiter(self) -> None:
        first = get_limiter()
        second = get_limiter()
        self.assertIs(first, second)

    def test_rate_limit_stdlib_only_and_zero_client_identifiers(self) -> None:
        src = RATE_LIMIT_PATH.read_text(encoding="utf-8")
        tree = ast.parse(src, filename=str(RATE_LIMIT_PATH))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    top = alias.name.split(".")[0]
                    self.assertNotIn(top, FORBIDDEN_IMPORTS)
                    self.assertIn(top, sys.stdlib_module_names, f"Non-stdlib import: {alias.name}")
            elif isinstance(node, ast.ImportFrom) and node.module:
                top = node.module.split(".")[0]
                self.assertNotIn(top, FORBIDDEN_IMPORTS)
                self.assertIn(top, sys.stdlib_module_names, f"Non-stdlib import: {node.module}")

        lowered = src.lower()
        forbidden_tokens = (
            "client" + ".host",
            "x-forwarded" + "-for",
            "forwarded",
            "remote" + "_addr",
            "ip" + "_address",
        )
        for token in forbidden_tokens:
            self.assertNotIn(token, lowered, f"Forbidden identifier token in rate_limit.py: {token}")


class TestRenderBudgetsAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        get_limiter().reset()
        cls._cm = TestClient(app)
        cls.client = cls._cm.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls._cm.__exit__(None, None, None)
        get_limiter().reset()

    def _reset_city(self, city_id: str) -> None:
        r = self.client.post(
            "/api/reset-faults",
            json={"city_id": city_id, "restore_auto_gate": True},
        )
        self.assertEqual(r.status_code, 200, r.text)

    def test_startup_benchmark_disabled_leaves_none(self) -> None:
        prev_bench = getattr(app.state, "benchmark_50k_ms", None)
        try:
            with patch.dict(os.environ, {"PR_STARTUP_BENCHMARK": "0"}):
                app.state.benchmark_50k_ms = None
                with TestClient(app) as client:
                    # Wait past the legacy 0.25s startup delay to verify no benchmark thread ran.
                    time.sleep(0.35)
                    r = client.get("/health")
                    self.assertEqual(r.status_code, 200, r.text)
                    body = r.json()
                    self.assertIsNone(body["benchmark_50k_ms"])
                    self.assertIsNone(main_mod.app.state.benchmark_50k_ms)
        finally:
            app.state.benchmark_50k_ms = prev_bench

    def test_base_map_etag_and_304(self) -> None:
        for city_id in ("synthetic_pilot", "bengaluru"):
            r1 = self.client.get(
                f"/api/base-map?city_id={city_id}",
                headers={"Accept-Encoding": "gzip"},
            )
            self.assertEqual(r1.status_code, 200, r1.text)
            etag = r1.headers.get("etag")
            self.assertTrue(etag, f"Expected ETag header for /api/base-map?city_id={city_id}")

            r304 = self.client.get(
                f"/api/base-map?city_id={city_id}",
                headers={"Accept-Encoding": "gzip", "If-None-Match": etag},
            )
            self.assertEqual(r304.status_code, 304, f"Expected 304 for {city_id}")
            self.assertEqual(r304.headers.get("etag"), etag)

    def test_simulate_bengaluru_sparse_wire_budget(self) -> None:
        self._reset_city("bengaluru")
        req = self.client.build_request(
            "POST",
            "/api/simulate?sparse=1",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": "W1",
            },
            headers={"Accept-Encoding": "gzip"},
        )
        r = self.client.send(req, stream=True)
        try:
            self.assertEqual(r.status_code, 200)
            content_enc = r.headers.get("content-encoding", "")
            raw_wire = b"".join(r.iter_raw())
        finally:
            r.close()

        self.assertLessEqual(
            len(raw_wire),
            SPARSE_GZIP_BUDGET_BYTES,
            f"Sparse Bengaluru wire bytes {len(raw_wire)} exceeded {SPARSE_GZIP_BUDGET_BYTES}",
        )
        decoded = gzip.decompress(raw_wire) if content_enc == "gzip" else raw_wire
        payload = json.loads(decoded.decode("utf-8"))

        self.assertEqual(payload["city_id"], "bengaluru")
        self.assertEqual(payload["pii_stored_bytes"], 0)
        self.assertFalse(payload.get("benchmark_rows"), "Expected benchmark_rows omitted/empty in sparse mode")
        disrupted = payload.get("disrupted_geojson")
        self.assertTrue(
            disrupted is None or len(disrupted.get("features") or []) == 0,
            "Expected disrupted_geojson empty in sparse mode",
        )

        cs = payload["corridor_states"]
        self.assertGreater(len(cs), 0)
        self.assertLess(len(cs), 14376)
        for cid, state in cs.items():
            is_non_default = (
                state.get("status") != "active"
                or float(state.get("load_ratio", 0.0)) > 0.0
                or bool(state.get("on_active_route"))
                or bool(state.get("on_naive_route"))
                or int(state.get("quorum_count", 0)) > 0
            )
            self.assertTrue(is_non_default, f"Default corridor leaked in sparse mode: {cid}={state}")

    def test_simulate_default_full_mode_intact(self) -> None:
        self._reset_city("bengaluru")
        r = self.client.post(
            "/api/simulate",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": "W1",
            },
        )
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertGreater(len(body["benchmark_rows"]), 0)
        self.assertEqual(len(body["corridor_states"]), 14376)
        self.assertGreater(len(body["disrupted_geojson"]["features"]), 0)

    def test_bengaluru_to_pilot_switch_rss_guard(self) -> None:
        self._reset_city("bengaluru")
        r_blr = self.client.post(
            "/api/simulate",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": "W1",
            },
        )
        self.assertEqual(r_blr.status_code, 200, r_blr.text)

        self._reset_city("synthetic_pilot")
        r_pilot = self.client.post(
            "/api/simulate",
            json={
                "city_id": "synthetic_pilot",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": "W1",
            },
        )
        self.assertEqual(r_pilot.status_code, 200, r_pilot.text)

        rss_mb, method = measure_process_rss_mb()
        self.assertLess(
            rss_mb,
            MAX_SWITCH_RSS_MB,
            f"RSS {rss_mb} MB ({method}) exceeded {MAX_SWITCH_RSS_MB} MB after Bengaluru -> pilot switch",
        )


if __name__ == "__main__":
    unittest.main()
