"""Unit tests for compulsory emergency fallback solver, wrong-hospital pill fix, and step geometry."""
from __future__ import annotations

import gzip
import json
import unittest

from fastapi.testclient import TestClient

from app.backend.config import STATIC_PRESETS_DIR
from app.backend.main import app
from app.backend.models import EmergencyFallbackBundle, SimulateResponse


class TestEmergencyFallback(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client_cm = TestClient(app)
        cls.client = cls.client_cm.__enter__()
        cls.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})
        cls.client_cm.__exit__(None, None, None)

    def tearDown(self) -> None:
        self.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})

    def _sim(self, **overrides):
        body = {
            "city_id": "bengaluru",
            "mode": "safe_lit",
            "gtfs_mode": "road_only",
            "severity_pct": 30.5,
            "query_kind": "nearest_er",
            "origin_ward": "W8",
            "police_opt_in": False,
            "compare_naive_gps": False,
            "use_crowding": True,
            "use_caution": True,
        }
        body.update(overrides)
        resp = self.client.post("/api/simulate", json=body)
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        SimulateResponse.model_validate(data)
        return data

    def test_w8_road_only_30_5_no_wrong_hospital_lie(self) -> None:
        data = self._sim(query_kind="nearest_er", origin_ward="W8", gtfs_mode="road_only", severity_pct=30.5)
        er = data["overlays"]["simulated_er_pre_alert"]
        self.assertFalse(er["active"])
        self.assertIsNone(er["hospital_name"])
        self.assertIsNone(er["eta_min"])

        data_cs = self._sim(query_kind="city_sweep", origin_ward="W8", gtfs_mode="road_only", severity_pct=30.5)
        er_cs = data_cs["overlays"]["simulated_er_pre_alert"]
        self.assertFalse(er_cs["active"])
        self.assertIsNone(er_cs["hospital_name"])
        self.assertIsNone(er_cs["eta_min"])

    def test_w8_nearest_er_returns_full_gtfs_osm_bus_and_road_detour(self) -> None:
        data = self._sim(query_kind="nearest_er", origin_ward="W8", gtfs_mode="road_only", severity_pct=30.5)
        fb = data["emergency_fallback"]
        self.assertIsNotNone(fb)
        EmergencyFallbackBundle.model_validate(fb)
        self.assertEqual(fb["label"], "SIMULATED")
        kinds = {o["kind"]: o for o in fb["options"]}
        self.assertIn("transit_nearest_hospital", kinds)
        self.assertIn("osm_bus_nearest_hospital", kinds)
        self.assertIn("emergency_road_nearest_hospital", kinds)

        t_opt = kinds["transit_nearest_hospital"]
        b_opt = kinds["osm_bus_nearest_hospital"]
        r_opt = kinds["emergency_road_nearest_hospital"]

        self.assertTrue(t_opt["is_uncrowded_estimate"])
        self.assertTrue(b_opt["is_uncrowded_estimate"])
        self.assertFalse(r_opt["is_uncrowded_estimate"])

        self.assertEqual(t_opt["flooded_crossings"], 0)
        self.assertEqual(t_opt["verdict"], "recommended")
        self.assertAlmostEqual(t_opt["eta_min"], 12.07, delta=1.5)
        self.assertAlmostEqual(b_opt["eta_min"], 24.74, delta=2.0)
        self.assertGreaterEqual(r_opt["flooded_crossings"], 1)
        self.assertEqual(r_opt["verdict"], "caution")

        self.assertEqual(fb["recommended_option_id"], fb["options"][0]["option_id"])
        self.assertEqual(fb["options"][0]["flooded_crossings"], 0)

        for opt in fb["options"]:
            feats = opt["routes_geojson"]["features"]
            self.assertGreaterEqual(len(feats), 1)
            self.assertGreaterEqual(len(feats[0]["geometry"]["coordinates"]), 2)
            self.assertGreaterEqual(len(opt["itinerary_steps"]), 1)
            self.assertGreaterEqual(len(opt["itinerary_steps"][0]["segment_coords"]), 2)

    def test_w8_custom_od_victoria_honors_same_dest_0_flood(self) -> None:
        bm = self.client.get("/api/base-map?city_id=bengaluru").json()
        vic = next(p for p in bm["pois"] if "Victoria" in p["poi_name"])
        data = self._sim(
            query_kind="custom_od",
            origin_ward="W8",
            destination_id=vic["poi_id"],
            gtfs_mode="road_only",
            severity_pct=30.5,
        )
        fb = data["emergency_fallback"]
        self.assertIsNotNone(fb)
        kinds = {o["kind"]: o for o in fb["options"]}
        self.assertIn("transit_same_dest", kinds)
        self.assertIn("osm_bus_same_dest", kinds)
        self.assertIn("emergency_road_same_dest", kinds)
        self.assertIn("transit_nearest_hospital", kinds)

        ts = kinds["transit_same_dest"]
        self.assertTrue(ts["is_same_dest"])
        self.assertTrue(ts["is_uncrowded_estimate"])
        self.assertEqual(ts["flooded_crossings"], 0)
        self.assertAlmostEqual(ts["eta_min"], 20.16, delta=0.5)
        self.assertEqual(fb["recommended_option_id"], ts["option_id"])

    def test_quorum_blocked_closure_is_hard_blocked(self) -> None:
        bundle = EmergencyFallbackBundle(
            primary_cut_reason="quorum_blocked",
            quorum_blocked_avoided=3,
            recommended_option_id=None,
            flood_penalty_note="Test note",
            options=[],
        )
        self.assertEqual(bundle.primary_cut_reason, "quorum_blocked")

        blocked = ("C_5360_Chord_Road", "C_5326_66th_Cross_Road", "C_5365_Chord_Road")
        for cid in blocked:
            for i in range(5):
                r = self.client.post(
                    "/api/report-fault",
                    json={
                        "city_id": "bengaluru",
                        "corridor_id": cid,
                        "category": "broken_bridge",
                        "ephemeral_nonce": f"qcut_{cid}_{i}",
                        "session_burst": 1,
                    },
                )
                self.assertEqual(r.status_code, 200, r.text)

        data = self._sim(query_kind="nearest_er", origin_ward="W8", severity_pct=0.0, gtfs_mode="road_only")
        fb = data["emergency_fallback"]
        self.assertIsNotNone(fb)
        self.assertEqual(fb["primary_cut_reason"], "quorum_blocked")
        self.assertGreaterEqual(fb["quorum_blocked_avoided"], 3)
        blocked_set = set(blocked)
        for opt in fb["options"]:
            used = {s["corridor_id"] for s in opt["itinerary_steps"]}
            self.assertTrue(blocked_set.isdisjoint(used), f"Fallback crossed quorum-blocked edge: {used & blocked_set}")

    def test_step_free_barrier_not_stamped_recommended_flood_copy(self) -> None:
        from app.backend.csr_solver import _classify_fallback_verdict

        verdict, reason = _classify_fallback_verdict(
            flooded_crossings=0,
            unlit_segments=0,
            stairs_segments=2,
            uses_transit=False,
            gtfs_mode_used="road_only",
            policy_mode="step_free",
            primary_cut_reason="accessibility_barrier",
        )
        self.assertEqual(verdict, "caution")
        self.assertIn("stair", reason.lower())

        verdict_d, reason_d = _classify_fallback_verdict(
            flooded_crossings=0,
            unlit_segments=3,
            stairs_segments=0,
            uses_transit=False,
            gtfs_mode_used="road_only",
            policy_mode="safe_lit",
            primary_cut_reason="dark_only",
        )
        self.assertEqual(verdict_d, "caution")
        self.assertIn("unlit", reason_d.lower())

    def test_normal_reachable_trip_has_null_fallback_and_step_coords(self) -> None:
        data = self._sim(query_kind="nearest_er", origin_ward="W8", severity_pct=0.0, gtfs_mode="road_only")
        self.assertIsNone(data["emergency_fallback"])
        self.assertTrue(data["overlays"]["simulated_er_pre_alert"]["active"])
        self.assertGreaterEqual(len(data["itinerary_steps"]), 1)
        self.assertIsInstance(data["itinerary_steps"][0]["segment_coords"], list)
        self.assertGreaterEqual(len(data["itinerary_steps"][0]["segment_coords"]), 2)

    def test_same_ward_od_has_null_fallback(self) -> None:
        data = self._sim(
            query_kind="custom_od",
            origin_ward="W8",
            destination_id="W8",
            severity_pct=30.5,
            gtfs_mode="road_only",
        )
        self.assertIsNone(data["emergency_fallback"])

    def test_all_16_static_presets_validate_against_model(self) -> None:
        presets = sorted(STATIC_PRESETS_DIR.glob("bengaluru__*.json.gz"))
        self.assertEqual(len(presets), 16, f"Expected 16 Bengaluru presets, found {len(presets)}")
        for p in presets:
            payload = json.loads(gzip.decompress(p.read_bytes()).decode("utf-8"))
            SimulateResponse.model_validate(payload)


if __name__ == "__main__":
    unittest.main()
