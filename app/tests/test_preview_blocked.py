"""Tests for stateless read-only preview_blocked_corridor_ids on POST /api/simulate."""
from __future__ import annotations

import unittest

from fastapi.testclient import TestClient

from app.backend.csr_solver import GLOBAL_FLOW_CACHE
from app.backend.main import app


class TestPreviewBlockedCorridors(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client_cm = TestClient(app)
        cls.client = cls.client_cm.__enter__()
        cls.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.post("/api/reset-faults", json={"city_id": "bengaluru", "restore_auto_gate": True})
        cls.client_cm.__exit__(None, None, None)

    def _sim(self, **overrides):
        body = {
            "city_id": "bengaluru",
            "mode": "combined",
            "gtfs_mode": "full_gtfs",
            "severity_pct": 44.8,
            "query_kind": "nearest_er",
            "origin_ward": "W12",
            "police_opt_in": False,
            "compare_naive_gps": True,
            "use_crowding": True,
            "use_caution": True,
        }
        body.update(overrides)
        return self.client.post("/api/simulate", json=body)

    def test_bgs_flyover_preview_reroutes_real_solver_without_mutating_quorum(self) -> None:
        quorum = app.state.quorum
        self.assertTrue(quorum.is_pristine("bengaluru"))
        base_r = self._sim()
        self.assertEqual(base_r.status_code, 200, base_r.text)
        base = base_r.json()
        fv_before = base["fault_version"]
        er_base = base["overlays"]["simulated_er_pre_alert"]
        flow_keys_before = set(GLOBAL_FLOW_CACHE._cache.keys()) if hasattr(GLOBAL_FLOW_CACHE, "_cache") else set()

        prev_r = self._sim(preview_blocked_corridor_ids=["C_4435_BGS_Flyover"])
        self.assertEqual(prev_r.status_code, 200, prev_r.text)
        prev = prev_r.json()
        er_prev = prev["overlays"]["simulated_er_pre_alert"]

        # Real reroute happened: Victoria -> Popular Hospital, ~12.55 -> ~15.85 min
        self.assertIn("Victoria", er_base["hospital_name"])
        self.assertIn("Popular", er_prev["hospital_name"])
        self.assertGreater(er_prev["eta_min"], er_base["eta_min"] + 2.0)

        # Corridor state shows quorum_blocked visually while quorum_count stays honest (0)
        bgs_state = prev["corridor_states"]["C_4435_BGS_Flyover"]
        self.assertEqual(bgs_state["status"], "quorum_blocked")
        self.assertEqual(bgs_state["quorum_count"], 0)
        self.assertFalse(bgs_state["on_active_route"])

        # QuorumGuard & fault_version stay 100% untouched (zero global pollution!)
        self.assertTrue(quorum.is_pristine("bengaluru"))
        self.assertEqual(prev["fault_version"], fv_before)
        if hasattr(GLOBAL_FLOW_CACHE, "_cache"):
            self.assertEqual(set(GLOBAL_FLOW_CACHE._cache.keys()), flow_keys_before)

        # Subsequent normal request still returns Victoria (~12.55 min) unpolluted
        after_r = self._sim()
        self.assertEqual(after_r.status_code, 200)
        after = after_r.json()
        self.assertIn("Victoria", after["overlays"]["simulated_er_pre_alert"]["hospital_name"])
        self.assertAlmostEqual(
            after["overlays"]["simulated_er_pre_alert"]["eta_min"],
            er_base["eta_min"],
            delta=0.05,
        )

    def test_unknown_and_excess_preview_ids_rejected(self) -> None:
        bad = self._sim(preview_blocked_corridor_ids=["C_DOES_NOT_EXIST"])
        self.assertEqual(bad.status_code, 400)
        too_many = self._sim(
            preview_blocked_corridor_ids=[
                "C_4435_BGS_Flyover",
                "C_770_Kanakapura_Road",
                "C_13265_Indian_Oil_Flyover",
                "C_10113_Cunningham_Road",
                "C_361_Outer_Ring_Road",
                "C_0_80_Feet_Road",
            ]
        )
        self.assertEqual(too_many.status_code, 422)

    def test_production_burst_guard_still_blocks_session_burst_5(self) -> None:
        resp = self.client.post(
            "/api/report-fault",
            json={
                "city_id": "bengaluru",
                "corridor_id": "C_4435_BGS_Flyover",
                "category": "waterlogging",
                "ephemeral_nonce": "test_burst_guard_01",
                "session_burst": 5,
            },
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("PR_ALLOW_DEMO_BURST", resp.json()["detail"])


if __name__ == "__main__":
    unittest.main()
