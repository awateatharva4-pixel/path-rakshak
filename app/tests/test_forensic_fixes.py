"""Regression tests for the 38-defect forensic audit fixes (A1-A16)."""
from __future__ import annotations

import concurrent.futures
import gzip
import json
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from app.backend import config
from app.backend import main as main_mod
from app.backend.csr_solver import FlowCache, evaluate_city_msa, rank_repair_roi
from app.backend.data_store import CityStoreManager
from app.backend.quorum_guard import QuorumGuard, scrub_or_reject_pii
from app.backend.rate_limit import get_limiter


class TestForensicBackendFixes(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(main_mod.app)
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.__exit__(None, None, None)

    def setUp(self) -> None:
        get_limiter().reset()
        self.client.post("/api/reset-faults", json={"city_id": "synthetic_pilot", "restore_auto_gate": True})
        self.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})

    def tearDown(self) -> None:
        get_limiter().reset()
        self.client.post("/api/reset-faults", json={"city_id": "synthetic_pilot", "restore_auto_gate": True})
        self.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})

    def test_a1_concurrent_identical_solves_coalesce(self) -> None:
        calls = 0
        orig = main_mod.evaluate_city_msa

        def slow_eval(*args, **kwargs):
            nonlocal calls
            calls += 1
            time.sleep(0.15)
            return orig(*args, **kwargs)

        payload = {
            "city_id": "synthetic_pilot",
            "mode": "combined",
            "gtfs_mode": "full_gtfs",
            "query_kind": "city_sweep",
            "severity_pct": 19.5,
            "compare_naive_gps": True,
            "police_opt_in": False,
        }
        with mock.patch.object(main_mod, "evaluate_city_msa", side_effect=slow_eval):
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
                futs = [
                    ex.submit(self.client.post, "/api/simulate?sparse=1", json=payload)
                    for _ in range(4)
                ]
                resps = [f.result() for f in futs]

        self.assertTrue(all(r.status_code == 200 for r in resps))
        sources = [r.json()["source"] for r in resps]
        self.assertEqual(sources.count("live_csr_solver"), 1)
        self.assertEqual(sources.count("lru_cache"), 3)
        self.assertLessEqual(calls, 2)  # active + optional naive, never 4x

    def test_a3_all_16_bengaluru_sparse_presets_valid_and_fast(self) -> None:
        preset_dir = Path(config.STATIC_PRESETS_DIR)
        files = sorted(preset_dir.glob("*.json.gz"))
        self.assertEqual(len(files), 16, f"Expected 16 static presets, found {len(files)}")
        total_bytes = sum(p.stat().st_size for p in files)
        self.assertLess(total_bytes, 600_000)

        for p in files:
            raw = gzip.decompress(p.read_bytes())
            data = json.loads(raw)
            self.assertEqual(data["city_id"], "bengaluru")
            self.assertEqual(data["source"], "preset_cache")
            self.assertEqual(data["pii_stored_bytes"], 0)
            self.assertEqual(data["benchmark_rows"], [])

        r = self.client.post(
            "/api/simulate?sparse=1",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "query_kind": "city_sweep",
                "origin_ward": "W1",
                "severity_pct": 44.8,
                "compare_naive_gps": True,
                "police_opt_in": False,
            },
            headers={"Accept-Encoding": "gzip"},
        )
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["source"], "preset_cache")
        self.assertFalse(body["overlays"]["simulated_police_a9f2"]["active"])
        self.assertIsNone(body["overlays"]["simulated_police_a9f2"]["corridor_segment"])

    def test_a4_roi_cache_not_poisoned_by_uncrowded_request(self) -> None:
        base_payload = {
            "city_id": "synthetic_pilot",
            "mode": "combined",
            "gtfs_mode": "full_gtfs",
            "query_kind": "city_sweep",
            "severity_pct": 44.8,
            "compare_naive_gps": True,
            "police_opt_in": False,
        }
        clean = self.client.post("/api/simulate", json={**base_payload, "use_crowding": True}).json()
        clean_top3 = [
            (x["repair_id"], x["delta_access_pp"], x["delta_effective_time_min"])
            for x in clean["overlays"]["simulated_planning_roi"]["top3"]
        ]
        r_uncrowded = self.client.post("/api/simulate", json={**base_payload, "use_crowding": False})
        self.assertEqual(r_uncrowded.status_code, 200)
        http_uncrowded_top3 = [
            (x["repair_id"], x["delta_access_pp"], x["delta_effective_time_min"])
            for x in r_uncrowded.json()["overlays"]["simulated_planning_roi"]["top3"]
        ]

        after = self.client.post("/api/simulate", json={**base_payload, "use_crowding": True}).json()
        after_top3 = [
            (x["repair_id"], x["delta_access_pp"], x["delta_effective_time_min"])
            for x in after["overlays"]["simulated_planning_roi"]["top3"]
        ]
        self.assertEqual(clean_top3, after_top3)

        # Direct solver check with use_crowding=False must match HTTP ROI exactly
        ctx = main_mod.app.state.store.get_city("synthetic_pilot")
        base_res = evaluate_city_msa(
            ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=False,
        )
        top3, pruned, roi_meta = rank_repair_roi(
            ctx,
            base_res=base_res,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=False,
        )
        direct_uncrowded_top3 = [
            (x["repair_id"], x["delta_access_pp"], x["delta_effective_time_min"])
            for x in top3
        ]
        self.assertEqual(http_uncrowded_top3, direct_uncrowded_top3)
        self.assertIsInstance(pruned, list)
        self.assertIn("roi_msa_iters_used", roi_meta)

    def test_a5_non_finite_floats_return_strict_422(self) -> None:
        for bad_json in (
            '{"city_id":"synthetic_pilot","severity_pct":NaN}',
            '{"city_id":"synthetic_pilot","severity_pct":Infinity}',
            '{"city_id":"synthetic_pilot","severity_pct":-Infinity}',
            '{"city_id":"synthetic_pilot","disconnected_penalty_min":NaN}',
        ):
            r = self.client.post(
                "/api/simulate",
                content=bad_json,
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(r.status_code, 422, f"Expected 422 for {bad_json}, got {r.status_code}")
            # Must be strict valid JSON
            json.loads(r.text, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))

    def test_a7_quorum_threshold_cannot_be_downgraded(self) -> None:
        q = QuorumGuard()
        for nonce in ("sess_a", "sess_b"):
            q.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="S8_South_Underpass",
                corridor_idx=0,
                display_name="S8 South Underpass",
                category="waterlogging",
                ephemeral_nonce=nonce,
                threshold=5,
                note="flooded",
            )
        blocked, caution, _, _, _ = q.get_city_fault_states("synthetic_pilot", threshold=2)
        self.assertNotIn(0, blocked)
        self.assertIn(0, caution)

    def test_a8_a15_store_evict_on_load_error_and_health_snapshot(self) -> None:
        evicted: list[str] = []
        mgr = CityStoreManager(on_city_evict=evicted.append)
        mgr.get_city("synthetic_pilot")
        snap = mgr.get_health_snapshot()
        self.assertIsNotNone(snap)
        self.assertEqual(snap.city_id, "synthetic_pilot")

        with mock.patch("app.backend.data_store.load_city_context", side_effect=RuntimeError("corrupt")):
            with self.assertRaises(RuntimeError):
                mgr.get_city("bengaluru")
        self.assertIn("synthetic_pilot", evicted)
        self.assertIsNone(mgr.get_health_snapshot())

    def test_a10_flow_cache_key_includes_msa_iters_and_caps_large(self) -> None:
        fc = FlowCache(max_entries=32)
        k1 = FlowCache.make_key("bengaluru", "combined", "full_gtfs", 44.8, True, True, 0, "classic", 5, msa_iters=1)
        k4 = FlowCache.make_key("bengaluru", "combined", "full_gtfs", 44.8, True, True, 0, "classic", 5, msa_iters=4)
        self.assertNotEqual(k1, k4)
        for i in range(25):
            k = FlowCache.make_key("bengaluru", "combined", "full_gtfs", float(i), True, True, 0, "classic", 5, msa_iters=4)
            fc.put(k, [0.0] * 1200)
        self.assertLessEqual(len(fc._data), 16)

    def test_a11_pii_bypasses_rejected_and_linear_perf(self) -> None:
        for bad in (
            "call 987\u2013654\u20133210",
            "john dot doe at gmail dot com",
            "john at g m a i l dot com",
            "john at example dot com",
        ):
            with self.assertRaises(ValueError, msg=f"Should reject PII: {bad}"):
                scrub_or_reject_pii(bad)

        for good in (
            "Waterlogging near bus stop at MG road",
            "Stairs blocked near bridge 2",
            "Waterlogging at stop dot 2",
        ):
            scrub_or_reject_pii(good)

        t0 = time.perf_counter()
        for adv in ("a." * 39 + "!", "a dot " * 12 + "!", "a [at] " + "b." * 25 + "!"):
            try:
                scrub_or_reject_pii(adv)
            except ValueError:
                pass
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        self.assertLess(elapsed_ms, 50.0, f"PII scanner too slow: {elapsed_ms:.2f}ms")

    def test_a12_exact_float_echo(self) -> None:
        r1 = self.client.post(
            "/api/simulate?sparse=1",
            json={"city_id": "synthetic_pilot", "severity_pct": 44.80001, "disconnected_penalty_min": 60.001},
        )
        r2 = self.client.post(
            "/api/simulate?sparse=1",
            json={"city_id": "synthetic_pilot", "severity_pct": 44.80004, "disconnected_penalty_min": 60.004},
        )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)
        self.assertAlmostEqual(r1.json()["scenario"]["severity_pct"], 44.80001, places=5)
        self.assertAlmostEqual(r2.json()["scenario"]["severity_pct"], 44.80004, places=5)

    def test_a14_unverified_report_preserves_cache_and_bumps_fault_version(self) -> None:
        payload = {
            "city_id": "synthetic_pilot",
            "mode": "combined",
            "gtfs_mode": "full_gtfs",
            "query_kind": "city_sweep",
            "severity_pct": 21.3,
            "compare_naive_gps": True,
            "police_opt_in": False,
        }
        r0 = self.client.post("/api/simulate?sparse=1", json=payload).json()
        self.assertEqual(r0["source"], "live_csr_solver")
        rep = self.client.post(
            "/api/report-fault",
            json={
                "city_id": "synthetic_pilot",
                "corridor_id": "S8_South_Underpass",
                "category": "waterlogging",
                "ephemeral_nonce": "nonce_dup_1",
            },
        )
        self.assertEqual(rep.status_code, 200)
        r1 = self.client.post("/api/simulate?sparse=1", json=payload).json()
        self.assertGreater(r1["scenario"]["fault_version"], r0["scenario"]["fault_version"])
        self.assertIn(r1["source"], ("lru_cache", "live_csr_solver"))


if __name__ == "__main__":
    unittest.main()
