"""Targeted P0 regression tests added after the 4-pass full-stack audit."""
from __future__ import annotations

import asyncio
import os
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from app.backend import config
from app.backend import main as main_mod
from app.backend.quorum_guard import QuorumGuard
from app.backend.rate_limit import get_limiter

REPO_ROOT = Path(__file__).resolve().parents[2]


class TestRegressionP0(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        os.environ["PR_STARTUP_BENCHMARK"] = "0"
        cls.client = TestClient(main_mod.app)
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.__exit__(None, None, None)

    def setUp(self) -> None:
        get_limiter().reset()
        self.client.post("/api/reset-faults", json={"city_id": "synthetic_pilot"})
        self.client.post("/api/reset-faults", json={"city_id": "bengaluru"})

    def tearDown(self) -> None:
        get_limiter().reset()
        self.client.post("/api/reset-faults", json={"city_id": "synthetic_pilot"})
        self.client.post("/api/reset-faults", json={"city_id": "bengaluru"})

    def test_01_render_yaml_production_safety(self) -> None:
        text = (REPO_ROOT / "render.yaml").read_text(encoding="utf-8")
        self.assertIn("PR_ALLOW_DEMO_BURST", text)
        lines = [ln.strip() for ln in text.splitlines()]
        for i, ln in enumerate(lines):
            if ln == "- key: PR_ALLOW_DEMO_BURST":
                self.assertEqual(lines[i + 1], 'value: "0"')
            if ln == "- key: PR_STARTUP_BENCHMARK":
                self.assertEqual(lines[i + 1], 'value: "0"')
            if ln == "- key: PR_MAX_CONCURRENT_SOLVES":
                self.assertEqual(lines[i + 1], 'value: "1"')

    def test_02_cors_exposes_retry_after(self) -> None:
        origin = config.ALLOWED_CORS_ORIGINS[0]
        r = self.client.get("/api/cities", headers={"Origin": origin})
        self.assertEqual(r.status_code, 200)
        exposed = r.headers.get("access-control-expose-headers", "").lower()
        self.assertIn("retry-after", exposed)

    def test_03_default_reset_preserves_auto_gate_and_preset_cache(self) -> None:
        rst = self.client.post("/api/reset-faults", json={"city_id": "bengaluru"})
        self.assertEqual(rst.status_code, 200)
        self.assertFalse(rst.json()["summary"]["gate_overridden"])
        r = self.client.post(
            "/api/simulate?sparse=1",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": "W1",
                "police_opt_in": False,
            },
        )
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["source"], "preset_cache")
        self.assertEqual(body["fault_version"], rst.json()["fault_version"])

    def test_04_include_geojson_guard_for_large_city(self) -> None:
        r = self.client.get("/api/base-map?city_id=bengaluru&include_geojson=true")
        self.assertEqual(r.status_code, 400)
        self.assertIn("geojson", r.json()["detail"].lower())

    def test_05_large_graph_base_eval_cache_cap(self) -> None:
        self.assertLessEqual(config.LARGE_GRAPH_BASE_EVAL_CACHE_MAX, 4)
        cache = main_mod.app.state.base_eval_cache
        for i in range(10):
            cache.put(("bengaluru", "test", i), {"dummy": i}, is_large=True)
        self.assertLessEqual(len(cache._data), 4)
        cache.invalidate_city("bengaluru")

    def test_06_async_health_not_blocked_by_solve_slot(self) -> None:
        limiter = get_limiter()
        with limiter.solve_slot(timeout=1.0) as acquired:
            self.assertTrue(acquired)
            t0 = time.perf_counter()
            r = self.client.get("/health")
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            self.assertEqual(r.status_code, 200)
            self.assertLess(elapsed_ms, 500.0)

    def test_07_quorum_evicts_oldest_unverified_at_capacity(self) -> None:
        q = QuorumGuard()
        with mock.patch("app.backend.quorum_guard.time.time", return_value=1000.0):
            for i in range(config.MAX_TRACKED_FAULTS_PER_CITY):
                q.submit_fault(
                    city_id="bengaluru",
                    corridor_id=f"U_{i}",
                    corridor_idx=i,
                    display_name=f"U {i}",
                    category="lane_cut",
                    ephemeral_nonce=f"n_{i}",
                )
            # Even with identical timestamps (Windows clock tick tie), monotonic _seq evicts U_0 first.
            res = q.submit_fault(
                city_id="bengaluru",
                corridor_id="U_NEW",
                corridor_idx=999,
                display_name="U NEW",
                category="lane_cut",
                ephemeral_nonce="n_new",
            )
        self.assertEqual(res["corridor_id"], "U_NEW")
        self.assertEqual(res["summary"]["total_tracked"], config.MAX_TRACKED_FAULTS_PER_CITY)
        tracked_ids = {card["corridor_id"] for card in res["all_faults"]}
        self.assertNotIn("U_0", tracked_ids)
        self.assertIn("U_NEW", tracked_ids)

    def test_08_benchmarks_endpoint_zero_solve(self) -> None:
        r = self.client.get("/api/benchmarks?city_id=bengaluru")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["city_id"], "bengaluru")
        self.assertGreater(len(body["benchmark_rows"]), 0)

    def test_09_oversized_post_rejected_with_413(self) -> None:
        huge = '{"city_id":"synthetic_pilot","pad":"' + ("x" * 70000) + '"}'
        r = self.client.post(
            "/api/simulate",
            content=huge,
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(r.status_code, 413)

    def test_10_validation_error_strips_raw_input(self) -> None:
        r = self.client.post(
            "/api/simulate",
            content='{"city_id":"synthetic_pilot","severity_pct":NaN}',
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(r.status_code, 422)
        for item in r.json().get("detail", []):
            self.assertNotIn("input", item)

    def test_11_itinerary_steps_merge_adjacent_same_name(self) -> None:
        r = self.client.post(
            "/api/simulate?sparse=1",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "nearest_er",
                "origin_ward": "W1",
                "police_opt_in": False,
            },
        )
        self.assertEqual(r.status_code, 200)
        body = r.json()
        steps = body["itinerary_steps"]
        self.assertGreater(len(steps), 0)
        for a, b in zip(steps, steps[1:], strict=False):
            same_key = (
                a["display_name"] == b["display_name"]
                and a["mode"] == b["mode"]
                and a["lit"] == b["lit"]
                and a["step_free"] == b["step_free"]
            )
            self.assertFalse(same_key, f"Unmerged adjacent duplicate step: {a['display_name']}")
        for s in steps:
            if s["display_name"].startswith("Bus Link:"):
                self.assertIn("Route ", s["display_name"])

    def test_12_epoch_prevents_stale_cache_repopulation(self) -> None:
        cache = main_mod.app.state.sim_cache
        ep = cache.city_epoch("synthetic_pilot")
        cache.invalidate_city("synthetic_pilot")
        inserted = cache.put(("synthetic_pilot", "stale"), b"bad", expected_epoch=ep)
        self.assertFalse(inserted)
        self.assertIsNone(cache.get(("synthetic_pilot", "stale")))

    def test_13_bengaluru_preset_police_opt_in_true(self) -> None:
        r = self.client.post(
            "/api/simulate?sparse=1",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "city_sweep",
                "origin_ward": "W1",
                "police_opt_in": True,
            },
        )
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["source"], "preset_cache")
        self.assertTrue(body["overlays"]["simulated_police_a9f2"]["active"])

    def test_14_get_city_id_max_length_422(self) -> None:
        too_long = "x" * 129
        for path in ("/api/benchmarks", "/api/base-map", "/api/base-map/geojson"):
            r = self.client.get(path, params={"city_id": too_long})
            self.assertEqual(r.status_code, 422, f"Expected 422 for {path}, got {r.status_code}")

    def test_15_health_nonblocking_when_store_lock_held(self) -> None:
        store = main_mod.app.state.store
        store.get_city("bengaluru")
        orig_snap = store._health_snapshot
        orig_loading = store._is_loading
        self.assertTrue(store._lock.acquire(timeout=1.0))
        try:
            t0 = time.perf_counter()
            r_active = self.client.get("/health")
            elapsed_active_ms = (time.perf_counter() - t0) * 1000.0
            self.assertEqual(r_active.status_code, 200)
            self.assertEqual(r_active.json()["loaded_city"], "bengaluru")
            self.assertLess(elapsed_active_ms, 500.0)

            # Simulate active city switch where _health_snapshot is transiently None
            store._health_snapshot = None
            store._is_loading = True
            with mock.patch.object(store, "get_city", side_effect=AssertionError("must not call get_city")):
                t1 = time.perf_counter()
                r_loading = self.client.get("/health")
                elapsed_loading_ms = (time.perf_counter() - t1) * 1000.0
            self.assertEqual(r_loading.status_code, 200)
            body = r_loading.json()
            self.assertEqual(body["status"], "ok")
            self.assertEqual(body["loaded_city"], "loading")
            self.assertEqual(body["nodes_count"], 0)
            self.assertLess(elapsed_loading_ms, 500.0)
        finally:
            store._health_snapshot = orig_snap
            store._is_loading = orig_loading
            store._lock.release()

    def test_16_max_body_size_middleware_disconnect_noop(self) -> None:
        called = False

        async def _inner(scope, receive, send) -> None:
            nonlocal called
            called = True

        async def _receive() -> dict[str, object]:
            return {"type": "http.disconnect"}

        async def _send(msg) -> None:
            raise AssertionError("must not send on disconnect")

        mw = main_mod._MaxBodySizeMiddleware(_inner, max_bytes=1024)
        asyncio.run(mw({"type": "http", "method": "POST", "headers": []}, _receive, _send))
        self.assertFalse(called)

    def test_17_preset_fast_path_requires_exact_floats(self) -> None:
        with mock.patch.object(main_mod, "_load_static_preset_gz") as mock_preset:
            r = self.client.post(
                "/api/simulate?sparse=1",
                json={
                    "city_id": "bengaluru",
                    "mode": "combined",
                    "gtfs_mode": "full_gtfs",
                    "severity_pct": 44.80001,
                    "disconnected_penalty_min": 60.001,
                    "query_kind": "city_sweep",
                    "origin_ward": "W1",
                    "police_opt_in": False,
                },
            )
            self.assertEqual(r.status_code, 200)
            mock_preset.assert_not_called()
            body = r.json()
            self.assertAlmostEqual(body["scenario"]["severity_pct"], 44.80001, places=5)
            self.assertAlmostEqual(body["solver_config"]["disconnected_penalty_min"], 60.001, places=3)


if __name__ == "__main__":
    unittest.main()
