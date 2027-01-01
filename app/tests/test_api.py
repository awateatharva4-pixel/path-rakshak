"""End-to-end API, zero-double-gzip, OpenAPI drift, and forbidden-import tests for Path Rakshak."""
from __future__ import annotations

import ast
import gzip
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

import app.backend.main as main_mod
from app.backend.main import app
from app.tests._constants import FORBIDDEN_IMPORTS

APP_ROOT = Path(__file__).resolve().parent.parent
OPENAPI_PATH = APP_ROOT / "backend" / "contracts" / "openapi.json"


class TestPathRakshakAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._cm = TestClient(app)
        cls.client = cls._cm.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls._cm.__exit__(None, None, None)

    def _reset_city(self, city_id: str, restore_auto_gate: bool = False) -> dict:
        r = self.client.post(
            "/api/reset-faults",
            json={"city_id": city_id, "restore_auto_gate": restore_auto_gate},
        )
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def tearDown(self) -> None:
        from app.backend.rate_limit import get_limiter

        get_limiter().reset()
        self.client.post("/api/reset-faults", json={"city_id": "synthetic_pilot", "restore_auto_gate": True})
        self.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})

    def test_01_health_endpoints(self) -> None:
        for path in ("/health", "/api/health"):
            t0 = time.perf_counter()
            r = self.client.get(path)
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            self.assertEqual(r.status_code, 200, r.text)
            body = r.json()
            self.assertEqual(body["status"], "ok")
            self.assertLess(body["rss_mb"], 512.0)
            self.assertEqual(body["pii_stored_bytes"], 0)
            self.assertEqual(body["dead_corridors"], 0)
            if body["benchmark_50k_ms"] is not None:
                self.assertGreater(body["benchmark_50k_ms"], 0.0)
            self.assertLess(elapsed_ms, 100.0)

    def test_02_cities(self) -> None:
        r = self.client.get("/api/cities")
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual(body["default_city"], "synthetic_pilot")
        by_id = {c["city_id"]: c for c in body["cities"]}
        self.assertTrue(by_id["synthetic_pilot"]["available"])
        self.assertTrue(by_id["bengaluru"]["available"])

    def test_03_base_map_metadata_and_include_geojson(self) -> None:
        for cid in ("synthetic_pilot", "bengaluru"):
            r = self.client.get(f"/api/base-map?city_id={cid}")
            self.assertEqual(r.status_code, 200, r.text)
            body = r.json()
            self.assertEqual(body["city_id"], cid)
            self.assertTrue(body["dynamic_gate_tag"])
            self.assertIsNone(body["base_map_geojson"])
            self.assertEqual(body["geojson_url"], f"/api/base-map/geojson?city_id={cid}")

        r_geo = self.client.get("/api/base-map?city_id=synthetic_pilot&include_geojson=true")
        self.assertEqual(r_geo.status_code, 200, r_geo.text)
        geo = r_geo.json()["base_map_geojson"]
        self.assertIsInstance(geo, dict)
        self.assertEqual(geo["type"], "FeatureCollection")
        self.assertGreater(len(geo["features"]), 0)
        self.assertIn("id", geo["features"][0])

        r_404 = self.client.get("/api/base-map?city_id=no_such_city")
        self.assertEqual(r_404.status_code, 404)

    def test_04_geojson_zero_double_gzip_etags_and_qvalues(self) -> None:
        # Undecoded wire stream with gzip accepted.
        req_gz = self.client.build_request(
            "GET",
            "/api/base-map/geojson?city_id=bengaluru",
            headers={"Accept-Encoding": "gzip"},
        )
        r_gz = self.client.send(req_gz, stream=True)
        try:
            self.assertEqual(r_gz.status_code, 200)
            self.assertEqual(r_gz.headers.get("content-encoding"), "gzip")
            self.assertIn("accept-encoding", r_gz.headers.get("vary", "").lower())
            gz_etag = r_gz.headers.get("etag")
            self.assertTrue(gz_etag and gz_etag.endswith('-gz"'))
            raw_wire = b"".join(r_gz.iter_raw())
        finally:
            r_gz.close()

        # Exactly ONE gzip.decompress() must yield valid JSON FeatureCollection with >= 14,000 features.
        decompressed = gzip.decompress(raw_wire)
        payload = json.loads(decompressed.decode("utf-8"))
        self.assertEqual(payload["type"], "FeatureCollection")
        self.assertGreaterEqual(len(payload["features"]), 14000)

        # Conditional gzip request returns 304 Not Modified with -gz ETag.
        r_304 = self.client.get(
            "/api/base-map/geojson?city_id=bengaluru",
            headers={"Accept-Encoding": "gzip", "If-None-Match": gz_etag},
        )
        self.assertEqual(r_304.status_code, 304)
        self.assertEqual(r_304.headers.get("etag"), gz_etag)

        # Representation-specific ETag: gzip ETag sent with identity must return 200 + -raw ETag.
        req_raw = self.client.build_request(
            "GET",
            "/api/base-map/geojson?city_id=bengaluru",
            headers={"Accept-Encoding": "identity", "If-None-Match": gz_etag},
        )
        r_raw = self.client.send(req_raw, stream=True)
        try:
            self.assertEqual(r_raw.status_code, 200)
            self.assertNotEqual(r_raw.headers.get("content-encoding"), "gzip")
            raw_etag = r_raw.headers.get("etag")
            self.assertTrue(raw_etag and raw_etag.endswith('-raw"'))
            self.assertNotEqual(raw_etag, gz_etag)
            r_raw.read()
        finally:
            r_raw.close()

        # Accept-Encoding q-value exclusion (gzip;q=0 and substring mygzip) must return plain JSON.
        for enc in ("gzip;q=0", "identity;q=1, gzip;q=0", "mygzip"):
            req_q = self.client.build_request(
                "GET",
                "/api/base-map/geojson?city_id=synthetic_pilot",
                headers={"Accept-Encoding": enc},
            )
            r_q = self.client.send(req_q, stream=True)
            try:
                self.assertEqual(r_q.status_code, 200, f"Failed for {enc}")
                self.assertNotEqual(r_q.headers.get("content-encoding"), "gzip", f"Got gzip for {enc}")
                self.assertTrue(r_q.headers.get("etag", "").endswith('-raw"'))
                plain_obj = json.loads(b"".join(r_q.iter_raw()).decode("utf-8"))
                self.assertEqual(plain_obj["type"], "FeatureCollection")
            finally:
                r_q.close()

    def test_05_simulate_pilot_cache_repair_od_er_and_bengaluru(self) -> None:
        self._reset_city("synthetic_pilot", restore_auto_gate=True)
        req_body = {
            "city_id": "synthetic_pilot",
            "mode": "combined",
            "gtfs_mode": "full_gtfs",
            "severity_pct": 44.8,
            "query_kind": "city_sweep",
            "origin_ward": "W1",
            "police_opt_in": True,
            "compare_naive_gps": True,
            "use_crowding": True,
            "use_caution": True,
        }
        r1 = self.client.post("/api/simulate", json=req_body)
        self.assertEqual(r1.status_code, 200, r1.text)
        self.assertIn("solve;dur=", r1.headers.get("server-timing", ""))
        d1 = r1.json()
        self.assertEqual(d1["source"], "live_csr_solver")
        self.assertEqual(d1["kpis"]["essential_access_pct"], 83.3)
        self.assertEqual(d1["pii_stored_bytes"], 0)
        self.assertEqual(d1["overlays"]["simulated_police_a9f2"]["label"], "SIMULATED")
        self.assertTrue(d1["overlays"]["simulated_police_a9f2"]["active"])
        self.assertIsNone(d1["overlays"]["simulated_police_a9f2"]["commuter_identity"])
        self.assertEqual(d1["overlays"]["simulated_er_pre_alert"]["persistent_ids"], 0)
        self.assertGreater(len(d1["overlays"]["simulated_planning_roi"]["top3"]), 0)
        self.assertGreater(len(d1["benchmark_rows"]), 0)

        # Repeat exact request -> LRU cache hit
        r2 = self.client.post("/api/simulate", json=req_body)
        self.assertEqual(r2.status_code, 200, r2.text)
        d2 = r2.json()
        self.assertEqual(d2["source"], "lru_cache")
        self.assertEqual(d2["kpis"]["essential_access_pct"], 83.3)

        # Police opt-in False
        r_no_pol = self.client.post("/api/simulate", json={**req_body, "police_opt_in": False})
        self.assertEqual(r_no_pol.status_code, 200, r_no_pol.text)
        pol = r_no_pol.json()["overlays"]["simulated_police_a9f2"]
        self.assertFalse(pol["active"])
        self.assertIsNone(pol["corridor_segment"])

        # Preview repair B4_SouthEast_Culvert -> 100.0%
        r_rep = self.client.post(
            "/api/simulate",
            json={**req_body, "preview_repair_id": "B4_SouthEast_Culvert"},
        )
        self.assertEqual(r_rep.status_code, 200, r_rep.text)
        self.assertEqual(r_rep.json()["kpis"]["essential_access_pct"], 100.0)

        # custom_od & nearest_er
        r_od = self.client.post(
            "/api/simulate",
            json={
                **req_body,
                "query_kind": "custom_od",
                "origin_ward": "W1",
                "destination_id": "H1_Central_ER",
            },
        )
        self.assertEqual(r_od.status_code, 200, r_od.text)
        d_od = r_od.json()
        self.assertEqual(d_od["source"], "live_custom_od")
        self.assertGreater(len(d_od["routes_geojson"]["features"]), 0)
        self.assertGreater(len(d_od["itinerary_steps"]), 0)
        self.assertGreater(len(d_od["route_breadcrumb"]), 0)

        # origin == destination self-OD -> travel_min == 0.0 (not None)
        r_self = self.client.post(
            "/api/simulate",
            json={
                **req_body,
                "query_kind": "custom_od",
                "origin_ward": "W1",
                "destination_id": "W1",
            },
        )
        self.assertEqual(r_self.status_code, 200, r_self.text)
        self.assertEqual(r_self.json()["source"], "live_custom_od")
        # Empty polyline FeatureCollection, check directly on ward_states / no error
        self.assertEqual(r_self.json()["routes_geojson"]["type"], "FeatureCollection")
        # Verify solver self-OD produces 0.0 travel_min via direct solve_custom_od check
        from app.backend.csr_solver import solve_custom_od
        ctx_pilot = app.state.store.get_city("synthetic_pilot")
        w1_node = ctx_pilot.wards[ctx_pilot.ward_id_to_idx["W1"]]["centroid_idx"]
        hit_dst, _, _, t_min = solve_custom_od(ctx_pilot, w1_node, frozenset((w1_node,)))
        self.assertEqual(hit_dst, w1_node)
        self.assertEqual(t_min, 0.0)

        r_er = self.client.post(
            "/api/simulate",
            json={**req_body, "query_kind": "nearest_er", "origin_ward": "W2"},
        )
        self.assertEqual(r_er.status_code, 200, r_er.text)
        self.assertEqual(r_er.json()["source"], "live_custom_od")

        # Hard 404 on invalid IDs (origin_ward, custom_od destination_id, preview_repair_id, city_id)
        for bad_payload in (
            {"city_id": "atlantis"},
            {"city_id": "synthetic_pilot", "origin_ward": "W999"},
            {"city_id": "synthetic_pilot", "query_kind": "custom_od", "origin_ward": "W1"},
            {
                "city_id": "synthetic_pilot",
                "query_kind": "custom_od",
                "origin_ward": "W1",
                "destination_id": "NO_SUCH_POI",
            },
            {"city_id": "synthetic_pilot", "preview_repair_id": "NO_SUCH_REPAIR"},
        ):
            r_bad = self.client.post("/api/simulate", json=bad_payload)
            self.assertEqual(r_bad.status_code, 404, f"Expected 404 for {bad_payload}")

        # Bengaluru 44.8% -> 75.0% access + live ROI populated; triggers pilot cache eviction
        self._reset_city("bengaluru", restore_auto_gate=True)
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
        d_blr = r_blr.json()
        self.assertEqual(d_blr["kpis"]["essential_access_pct"], 75.0)
        self.assertEqual(len(d_blr["overlays"]["simulated_planning_roi"]["top3"]), 3)
        self.assertEqual(len(d_blr["corridor_states"]), 14376)

        # Switching to bengaluru evicted synthetic_pilot caches
        self.assertFalse(any(k[0] == "synthetic_pilot" for k in app.state.sim_cache._data))
        self.assertFalse(any(k[0] == "synthetic_pilot" for k in app.state.base_eval_cache._data))

        # Fast nearest_er reusing cached equilibrium
        t0 = time.perf_counter()
        r_blr_od = self.client.post(
            "/api/simulate",
            json={
                "city_id": "bengaluru",
                "mode": "combined",
                "gtfs_mode": "full_gtfs",
                "severity_pct": 44.8,
                "query_kind": "nearest_er",
                "origin_ward": "W1",
            },
        )
        blr_od_ms = (time.perf_counter() - t0) * 1000.0
        self.assertEqual(r_blr_od.status_code, 200, r_blr_od.text)
        # Coverage bytecode tracing (sys.gettrace / sys.monitoring) slows pure-Python Dijkstra ~4-8x.
        monitoring = getattr(sys, "monitoring", None)
        cov_active = sys.gettrace() is not None or (
            monitoring is not None
            and monitoring.get_tool(monitoring.COVERAGE_ID) is not None
        )
        max_solve_ms = 10000.0 if cov_active else 500.0
        max_wall_ms = 12000.0 if cov_active else 1500.0
        self.assertLess(r_blr_od.json()["solve_latency_ms"], max_solve_ms)
        self.assertLess(blr_od_ms, max_wall_ms)

        # Switching back to synthetic_pilot evicts bengaluru caches
        self.client.get("/api/base-map?city_id=synthetic_pilot")
        self.assertFalse(any(k[0] == "bengaluru" for k in app.state.sim_cache._data))
        self.assertFalse(any(k[0] == "bengaluru" for k in app.state.base_eval_cache._data))

    def test_06_report_fault_quorum_threshold_persist_pii_and_reset(self) -> None:
        bm = self.client.get("/api/base-map?city_id=synthetic_pilot").json()
        cid = bm["corridors"][0]["corridor_id"]
        v0 = self._reset_city("synthetic_pilot")["fault_version"]

        # 6x same nonce -> UNVERIFIED_LOGGED (unique == 1)
        last = None
        for _ in range(6):
            r = self.client.post(
                "/api/report-fault",
                json={
                    "city_id": "synthetic_pilot",
                    "corridor_id": cid,
                    "category": "waterlogging",
                    "ephemeral_nonce": "same_nonce_abc",
                    "note": "flooded crossing",
                },
            )
            self.assertEqual(r.status_code, 200, r.text)
            last = r.json()
        assert last is not None
        self.assertEqual(last["status"], "UNVERIFIED_LOGGED")
        self.assertEqual(last["unique_ephemeral_sessions"], 1)
        self.assertEqual(last["raw_confirmations"], 6)
        self.assertGreater(last["fault_version"], v0)

        # Custom quorum_threshold=3 persists on GET /api/base-map (explicitly enable demo burst)
        cid2 = bm["corridors"][1]["corridor_id"]
        with mock.patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", True):
            r_t3 = self.client.post(
                "/api/report-fault",
                json={
                    "city_id": "synthetic_pilot",
                    "corridor_id": cid2,
                    "category": "dark_street",
                    "ephemeral_nonce": "thresh3_seed",
                    "session_burst": 3,
                    "quorum_threshold": 3,
                },
            )
            self.assertEqual(r_t3.status_code, 200, r_t3.text)
            self.assertEqual(r_t3.json()["status"], "EDGE_BLOCK")
            bm_after = self.client.get("/api/base-map?city_id=synthetic_pilot").json()
            card2 = next(c for c in bm_after["active_faults"] if c["corridor_id"] == cid2)
            self.assertEqual(card2["quorum_threshold"], 3)
            self.assertEqual(card2["status"], "EDGE_BLOCK")

            # session_burst=5 -> EDGE_BLOCK
            v_before = r_t3.json()["fault_version"]
            r_block = self.client.post(
                "/api/report-fault",
                json={
                    "city_id": "synthetic_pilot",
                    "corridor_id": cid,
                    "category": "waterlogging",
                    "ephemeral_nonce": "burst_seed_xyz",
                    "session_burst": 5,
                },
            )
            self.assertEqual(r_block.status_code, 200, r_block.text)
            b = r_block.json()
            self.assertEqual(b["status"], "EDGE_BLOCK")
            self.assertGreater(b["fault_version"], v_before)

        # PII rejected with 400 (email and phone)
        for bad_note in ("contact user@example.com now", "call +91 98765 43210 asap"):
            r_pii = self.client.post(
                "/api/report-fault",
                json={
                    "city_id": "synthetic_pilot",
                    "corridor_id": cid,
                    "category": "dark_street",
                    "ephemeral_nonce": "pii_test_nonce",
                    "note": bad_note,
                },
            )
            self.assertEqual(r_pii.status_code, 400, f"Expected 400 for {bad_note!r}")

        # Unknown corridor -> 404
        r_unknown = self.client.post(
            "/api/report-fault",
            json={
                "city_id": "synthetic_pilot",
                "corridor_id": "NO_SUCH_CORRIDOR",
                "category": "lane_cut",
                "ephemeral_nonce": "valid_nonce_99",
            },
        )
        self.assertEqual(r_unknown.status_code, 404)

        # Explicit restore_auto_gate=False sets gate_overridden=True
        reset_res = self._reset_city("synthetic_pilot", restore_auto_gate=False)
        self.assertEqual(reset_res["all_faults"], [])
        self.assertTrue(reset_res["summary"]["gate_overridden"])
        self.assertGreater(reset_res["fault_version"], b["fault_version"])

        # Default reset (restore_auto_gate=True) clears gate_overridden
        reset_auto = self._reset_city("synthetic_pilot", restore_auto_gate=True)
        self.assertEqual(reset_auto["all_faults"], [])
        self.assertFalse(reset_auto["summary"]["gate_overridden"])
        self.assertGreater(reset_auto["fault_version"], reset_res["fault_version"])

    def test_07_openapi_zero_drift_full_dict(self) -> None:
        frozen = json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
        live = app.openapi()
        self.assertEqual(live, frozen)

    def test_08_no_forbidden_imports(self) -> None:
        for fname in ("overlays.py", "main.py"):
            src_path = APP_ROOT / "backend" / fname
            tree = ast.parse(src_path.read_text(encoding="utf-8"), filename=str(src_path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertNotIn(top, FORBIDDEN_IMPORTS, f"{fname} imports {alias.name}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertNotIn(top, FORBIDDEN_IMPORTS, f"{fname} imports from {node.module}")

    def test_09_threshold_lock_capacity_429_and_spa_catch_all(self) -> None:
        bm = self.client.get("/api/base-map?city_id=synthetic_pilot").json()
        c0 = bm["corridors"][0]["corridor_id"]
        c1 = bm["corridors"][1]["corridor_id"]
        c2 = bm["corridors"][2]["corridor_id"]
        self._reset_city("synthetic_pilot", restore_auto_gate=True)

        # Threshold lock via API: cannot downgrade 5 -> 2
        r_first = self.client.post(
            "/api/report-fault",
            json={
                "city_id": "synthetic_pilot",
                "corridor_id": c0,
                "category": "lane_cut",
                "ephemeral_nonce": "api_lock_1",
                "quorum_threshold": 5,
            },
        )
        self.assertEqual(r_first.status_code, 200, r_first.text)
        r_downgrade = self.client.post(
            "/api/report-fault",
            json={
                "city_id": "synthetic_pilot",
                "corridor_id": c0,
                "category": "lane_cut",
                "ephemeral_nonce": "api_lock_2",
                "quorum_threshold": 2,
            },
        )
        self.assertEqual(r_downgrade.status_code, 200, r_downgrade.text)
        self.assertEqual(r_downgrade.json()["quorum_threshold"], 5)
        self.assertEqual(r_downgrade.json()["status"], "CAUTION")

        # Fault capacity limit returns HTTP 429 when filled with verified (2-nonce) faults
        self._reset_city("synthetic_pilot", restore_auto_gate=True)
        with patch("app.backend.quorum_guard.MAX_TRACKED_FAULTS_PER_CITY", 2):
            for cid, nonce in ((c0, "cap_a"), (c1, "cap_b")):
                for suffix in ("_1", "_2"):
                    r_ok = self.client.post(
                        "/api/report-fault",
                        json={
                            "city_id": "synthetic_pilot",
                            "corridor_id": cid,
                            "category": "waterlogging",
                            "ephemeral_nonce": f"{nonce}{suffix}",
                        },
                    )
                    self.assertEqual(r_ok.status_code, 200, r_ok.text)
            r_429 = self.client.post(
                "/api/report-fault",
                json={
                    "city_id": "synthetic_pilot",
                    "corridor_id": c2,
                    "category": "waterlogging",
                    "ephemeral_nonce": "cap_c",
                },
            )
            self.assertEqual(r_429.status_code, 429, r_429.text)
        self._reset_city("synthetic_pilot", restore_auto_gate=True)

        # SPA catch-all using isolated temp directory (never mutates app/frontend/dist)
        with tempfile.TemporaryDirectory() as outer_tmp:
            outer_path = Path(outer_tmp)
            secret = outer_path / "secret.txt"
            secret.write_text("top-secret", encoding="utf-8")
            dist_dir = outer_path / "dist"
            assets_dir = dist_dir / "assets"
            assets_dir.mkdir(parents=True)
            (dist_dir / "index.html").write_text("<html><body>SPA_INDEX</body></html>", encoding="utf-8")
            (assets_dir / "app.js").write_text("console.log('ASSET_OK');", encoding="utf-8")

            with patch.object(main_mod, "FRONTEND_DIST_DIR", dist_dir):
                r_spa = self.client.get("/console")
                self.assertEqual(r_spa.status_code, 200)
                self.assertIn("SPA_INDEX", r_spa.text)

                r_asset = self.client.get("/assets/app.js")
                self.assertEqual(r_asset.status_code, 200)
                self.assertIn("ASSET_OK", r_asset.text)

                r_api_404 = self.client.get("/api/nope")
                self.assertEqual(r_api_404.status_code, 404)

                r_api_root_404 = self.client.get("/api")
                self.assertEqual(r_api_root_404.status_code, 404)

                r_trav = self.client.get("/%2e%2e/secret.txt")
                self.assertEqual(r_trav.status_code, 404)
                with self.assertRaises(HTTPException) as ctx:
                    main_mod.serve_spa("../secret.txt")
                self.assertEqual(ctx.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
