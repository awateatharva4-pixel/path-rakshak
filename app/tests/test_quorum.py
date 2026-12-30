"""Unit tests for Path Rakshak zero-PII quorum guard and CSR/SQLite data store."""
from __future__ import annotations

import ast
import gzip
import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.backend.config import DATA_DIR, MANIFEST_PATH, MAX_TRACKED_FAULTS_PER_CITY
from app.backend.data_store import (
    CityStoreManager,
    fetch_preset_sweep,
    load_csr_binary,
    load_manifest,
)
from app.backend.models import (
    BenchmarkRow,
    CitySummary,
    CorridorMeta,
    IntersectionMeta,
    PoiMeta,
    RepairCandidateMeta,
    ReportFaultResponse,
    ResetFaultsResponse,
    WardMeta,
)
from app.backend.quorum_guard import FaultCapacityError, QuorumGuard, scrub_or_reject_pii
from app.tests._constants import FORBIDDEN_IMPORTS as _FORBIDDEN_IMPORTS


class TestQuorumGuard(unittest.TestCase):
    def setUp(self) -> None:
        self.guard = QuorumGuard()

    def test_six_same_nonce_stays_unverified(self) -> None:
        res = {}
        for _ in range(6):
            res = self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="S8_South_Underpass",
                corridor_idx=17,
                display_name="S8 South Underpass",
                category="waterlogging",
                ephemeral_nonce="same-session-nonce-001",
                note="water 2ft deep",
            )
        parsed = ReportFaultResponse.model_validate(res)
        self.assertEqual(parsed.raw_confirmations, 6)
        self.assertEqual(parsed.unique_ephemeral_sessions, 1)
        self.assertEqual(parsed.status, "UNVERIFIED_LOGGED")
        self.assertEqual(parsed.fault_version, 6)
        self.assertEqual(parsed.pii_stored_bytes, 0)
        self.assertEqual(parsed.summary.pii_stored_bytes, 0)

        blocked, caution, cards, summary, overridden = self.guard.get_city_fault_states(
            "synthetic_pilot"
        )
        self.assertEqual(blocked, frozenset())
        self.assertEqual(caution, frozenset())
        self.assertEqual(len(cards), 1)
        self.assertEqual(summary["unverified_count"], 1)
        self.assertFalse(overridden)

    def test_two_to_four_distinct_nonces_caution(self) -> None:
        for i in range(1, 5):
            res = self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="C1",
                corridor_idx=3,
                display_name="Corridor 1",
                category="lane_cut",
                ephemeral_nonce=f"sess-{i:04d}",
            )
            blocked, caution, _, summary, _ = self.guard.get_city_fault_states("synthetic_pilot")
            if i == 1:
                self.assertEqual(res["status"], "UNVERIFIED_LOGGED")
                self.assertNotIn(3, caution)
                self.assertNotIn(3, blocked)
            else:
                self.assertEqual(res["status"], "CAUTION")
                self.assertIn(3, caution)
                self.assertNotIn(3, blocked)
                self.assertEqual(summary["caution_count"], 1)
                self.assertEqual(summary["blocked_count"], 0)

    def test_five_distinct_nonces_edge_block(self) -> None:
        res = {}
        for i in range(1, 6):
            res = self.guard.submit_fault(
                city_id="bengaluru",
                corridor_id="C_770_Kanakapura_Road",
                corridor_idx=770,
                display_name="Kanakapura Road",
                category="broken_bridge",
                ephemeral_nonce=f"blr-sess-{i:04d}",
            )
        parsed = ReportFaultResponse.model_validate(res)
        self.assertEqual(parsed.raw_confirmations, 5)
        self.assertEqual(parsed.unique_ephemeral_sessions, 5)
        self.assertEqual(parsed.status, "EDGE_BLOCK")
        blocked, caution, _, summary, _ = self.guard.get_city_fault_states("bengaluru")
        self.assertIn(770, blocked)
        self.assertNotIn(770, caution)
        self.assertEqual(summary["blocked_count"], 1)
        self.assertEqual(summary["pii_stored_bytes"], 0)

    def test_session_burst_five_reaches_edge_block(self) -> None:
        with patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", True):
            res = self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="S8_South_Underpass",
                corridor_idx=17,
                display_name="S8 South Underpass",
                category="waterlogging",
                ephemeral_nonce="burst-nonce-abc",
                session_burst=5,
            )
            self.assertEqual(res["raw_confirmations"], 5)
            self.assertEqual(res["unique_ephemeral_sessions"], 5)
            self.assertEqual(res["status"], "EDGE_BLOCK")

            res2 = self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="S8_South_Underpass",
                corridor_idx=17,
                display_name="S8 South Underpass",
                category="waterlogging",
                ephemeral_nonce="burst-nonce-abc",
                session_burst=2,
            )
            self.assertEqual(res2["raw_confirmations"], 7)
            self.assertEqual(res2["unique_ephemeral_sessions"], 7)

    def test_raw_nonce_is_hashed_never_stored(self) -> None:
        raw_nonce = "secret-raw-ephemeral-token-xyz"
        self.guard.submit_fault(
            city_id="synthetic_pilot",
            corridor_id="C_HASH",
            corridor_idx=4,
            display_name="Hash Test",
            category="lane_cut",
            ephemeral_nonce=raw_nonce,
        )
        rec = self.guard._faults[("synthetic_pilot", "C_HASH")]
        self.assertEqual(len(rec.nonces), 1)
        self.assertNotIn(raw_nonce, rec.nonces)
        self.assertTrue(all(raw_nonce not in stored for stored in rec.nonces))
        # Burst entries also never embed raw nonce
        with patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", True):
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="C_HASH",
                corridor_idx=4,
                display_name="Hash Test",
                category="lane_cut",
                ephemeral_nonce=raw_nonce,
                session_burst=3,
            )
        self.assertTrue(all(raw_nonce not in stored for stored in rec.nonces))

    def test_repeated_burst_is_capped_and_fast(self) -> None:
        with patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", True):
            for _ in range(12):
                res = self.guard.submit_fault(
                    city_id="synthetic_pilot",
                    corridor_id="C_CAP",
                    corridor_idx=5,
                    display_name="Cap Test",
                    category="waterlogging",
                    ephemeral_nonce="burst-spam-nonce",
                    session_burst=10,
                )
        self.assertEqual(res["raw_confirmations"], 120)
        self.assertEqual(res["unique_ephemeral_sessions"], 64)
        self.assertEqual(res["status"], "EDGE_BLOCK")

    def test_threshold_persists_when_snapshot_threshold_is_none(self) -> None:
        with patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", True):
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="C_T3",
                corridor_idx=6,
                display_name="Threshold 3",
                category="lane_cut",
                ephemeral_nonce="t3-nonce",
                session_burst=3,
                threshold=3,
            )
        blocked, caution, cards, summary, _ = self.guard.get_city_fault_states("synthetic_pilot")
        self.assertIn(6, blocked)
        self.assertNotIn(6, caution)
        self.assertEqual(cards[0]["quorum_threshold"], 3)
        self.assertEqual(cards[0]["status"], "EDGE_BLOCK")
        self.assertEqual(summary["blocked_count"], 1)

        # Explicit override still applies when caller provides threshold=5
        blocked5, caution5, cards5, _, _ = self.guard.get_city_fault_states(
            "synthetic_pilot", threshold=5
        )
        self.assertNotIn(6, blocked5)
        self.assertIn(6, caution5)
        self.assertEqual(cards5[0]["quorum_threshold"], 5)
        self.assertEqual(cards5[0]["status"], "CAUTION")

    def test_dynamic_gate_override_and_reset_city(self) -> None:
        self.assertTrue(self.guard.is_pristine("synthetic_pilot"))
        self.assertFalse(self.guard.is_gate_overridden("synthetic_pilot"))
        self.assertEqual(self.guard.get_fault_version("synthetic_pilot"), 0)

        self.guard.submit_fault(
            city_id="synthetic_pilot",
            corridor_id="S8_South_Underpass",
            corridor_idx=17,
            display_name="S8 South Underpass",
            category="waterlogging",
            ephemeral_nonce="gate-nonce-1",
            is_dynamic_gate=True,
        )
        # P0 fix: 1 unverified report must NOT override/unblock the dynamic gate.
        self.assertFalse(self.guard.is_gate_overridden("synthetic_pilot"))
        self.assertFalse(self.guard.is_pristine("synthetic_pilot"))
        self.assertEqual(self.guard.get_fault_version("synthetic_pilot"), 1)

        reset_res = self.guard.reset_city("bengaluru", restore_auto_gate=False)
        parsed = ResetFaultsResponse.model_validate(reset_res)
        self.assertEqual(parsed.status, "ok")
        self.assertEqual(parsed.all_faults, [])
        self.assertEqual(parsed.fault_version, 1)
        self.assertTrue(parsed.summary.gate_overridden)
        self.assertEqual(parsed.pii_stored_bytes, 0)
        self.assertTrue(self.guard.is_gate_overridden("bengaluru"))
        self.assertFalse(self.guard.is_pristine("bengaluru"))

        reset_pilot = self.guard.reset_city("synthetic_pilot", restore_auto_gate=False)
        self.assertEqual(reset_pilot["fault_version"], 2)
        self.assertEqual(reset_pilot["all_faults"], [])
        self.assertTrue(reset_pilot["summary"]["gate_overridden"])
        self.assertEqual(reset_pilot["pii_stored_bytes"], 0)

        restored = self.guard.reset_city("synthetic_pilot")
        self.assertEqual(restored["fault_version"], 3)
        self.assertFalse(restored["summary"]["gate_overridden"])
        self.assertFalse(self.guard.is_gate_overridden("synthetic_pilot"))
        self.assertTrue(self.guard.is_pristine("synthetic_pilot"))

    def test_pii_rejection_and_safe_tags(self) -> None:
        bad_notes = [
            "reach me at alice@example.com",
            "User.Name+tag@domain.co.in",
            "alice [at] example [dot] com",
            "alice {at} gmail {dot} com",
            "alice\uff20example\uff0ecom",
            "alice\n@\nexample.com",
            "alice at gmail.com",
            "user [dot] name at gmail.com",
            "call +91 98765-43210 now",
            "phone 9876543210",
            "contact (987) 654-3210",
            "98 76 54 32 10",
            "ph9876543210",
            "9876543210x",
            "98765/43210",
            "98765_43210",
            "98765\u200b43210",
            "nine eight seven six five four three two one zero",
        ]
        for bad in bad_notes:
            with self.subTest(note=bad):
                with self.assertRaises(ValueError):
                    scrub_or_reject_pii(bad)
                with self.assertRaises(ValueError):
                    self.guard.submit_fault(
                        city_id="synthetic_pilot",
                        corridor_id="C_PII",
                        corridor_idx=1,
                        display_name="PII Test",
                        category="lane_cut",
                        ephemeral_nonce="pii-nonce-1",
                        note=bad,
                    )
        # No state mutated by rejected PII calls
        self.assertTrue(self.guard.is_pristine("synthetic_pilot"))
        self.assertEqual(self.guard.get_fault_version("synthetic_pilot"), 0)

        self.assertEqual(scrub_or_reject_pii("water 2ft deep"), "water 2ft deep")
        self.assertEqual(scrub_or_reject_pii("3 lanes cut at 10am"), "3 lanes cut at 10am")
        self.assertEqual(scrub_or_reject_pii("severity 44.8 pct"), "severity 44.8 pct")
        self.assertEqual(scrub_or_reject_pii("turn at signal.com"), "turn at signal.com")
        self.assertEqual(scrub_or_reject_pii("   \n\t  "), None)
        self.assertEqual(len(scrub_or_reject_pii("x" * 120) or ""), 80)

        # Keep at most 3 notes
        for i in range(5):
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="C_NOTE",
                corridor_idx=2,
                display_name="Note Test",
                category="lane_cut",
                ephemeral_nonce=f"note-nonce-{i}",
                note=f"tag {i} safe",
            )
        _, _, cards, _, _ = self.guard.get_city_fault_states("synthetic_pilot")
        self.assertEqual(len(cards[0]["notes"]), 3)
        self.assertEqual(cards[0]["notes"], ["tag 2 safe", "tag 3 safe", "tag 4 safe"])

    def test_zero_disk_writes_on_quorum_ops(self) -> None:
        data_snapshot = {
            p.relative_to(DATA_DIR).as_posix(): (p.stat().st_size, p.stat().st_mtime_ns)
            for p in DATA_DIR.rglob("*")
            if p.is_file()
        }
        with patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", True):
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="S8_South_Underpass",
                corridor_idx=17,
                display_name="S8 South Underpass",
                category="waterlogging",
                ephemeral_nonce="mem-only-nonce",
                session_burst=5,
            )
        self.guard.reset_city("synthetic_pilot")
        after_snapshot = {
            p.relative_to(DATA_DIR).as_posix(): (p.stat().st_size, p.stat().st_mtime_ns)
            for p in DATA_DIR.rglob("*")
            if p.is_file()
        }
        self.assertEqual(data_snapshot, after_snapshot)

    def test_threshold_locked_at_creation(self) -> None:
        r1 = self.guard.submit_fault(
            city_id="synthetic_pilot",
            corridor_id="C_LOCK",
            corridor_idx=9,
            display_name="Lock Test",
            category="lane_cut",
            ephemeral_nonce="lock-1",
            threshold=5,
        )
        self.assertEqual(r1["quorum_threshold"], 5)
        self.assertEqual(r1["status"], "UNVERIFIED_LOGGED")

        # Attempt to downgrade threshold 5 -> 2 on existing record must be ignored
        r2 = self.guard.submit_fault(
            city_id="synthetic_pilot",
            corridor_id="C_LOCK",
            corridor_idx=9,
            display_name="Lock Test",
            category="lane_cut",
            ephemeral_nonce="lock-2",
            threshold=2,
        )
        self.assertEqual(r2["quorum_threshold"], 5)
        self.assertEqual(r2["unique_ephemeral_sessions"], 2)
        self.assertEqual(r2["status"], "CAUTION")

        blocked, caution, cards, _, _ = self.guard.get_city_fault_states("synthetic_pilot")
        self.assertNotIn(9, blocked)
        self.assertIn(9, caution)
        self.assertEqual(cards[0]["quorum_threshold"], 5)

    def test_fault_capacity_limit_per_city(self) -> None:
        # Fill city with verified (2-nonce) faults -> FaultCapacityError on overflow
        for i in range(MAX_TRACKED_FAULTS_PER_CITY):
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id=f"C_CAP_{i}",
                corridor_idx=i,
                display_name=f"Cap {i}",
                category="lane_cut",
                ephemeral_nonce=f"cap-nonce-{i}-a",
            )
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id=f"C_CAP_{i}",
                corridor_idx=i,
                display_name=f"Cap {i}",
                category="lane_cut",
                ephemeral_nonce=f"cap-nonce-{i}-b",
            )

        with self.assertRaises(FaultCapacityError):
            self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="C_OVERFLOW",
                corridor_idx=MAX_TRACKED_FAULTS_PER_CITY,
                display_name="Overflow",
                category="lane_cut",
                ephemeral_nonce="overflow-nonce",
            )

        # Updating an existing corridor at capacity still succeeds
        existing = self.guard.submit_fault(
            city_id="synthetic_pilot",
            corridor_id="C_CAP_0",
            corridor_idx=0,
            display_name="Cap 0",
            category="lane_cut",
            ephemeral_nonce="cap-nonce-extra",
        )
        self.assertEqual(existing["unique_ephemeral_sessions"], 3)

        # Another city has its own independent capacity bucket
        other = self.guard.submit_fault(
            city_id="bengaluru",
            corridor_id="BLR_CAP_0",
            corridor_idx=1,
            display_name="BLR 0",
            category="waterlogging",
            ephemeral_nonce="blr-cap-nonce",
        )
        self.assertEqual(other["unique_ephemeral_sessions"], 1)

    def test_session_burst_disabled_flag(self) -> None:
        with patch("app.backend.quorum_guard.ALLOW_DEMO_BURST", False):
            with self.assertRaises(ValueError):
                self.guard.submit_fault(
                    city_id="synthetic_pilot",
                    corridor_id="C_BURST_OFF",
                    corridor_idx=10,
                    display_name="Burst Off",
                    category="lane_cut",
                    ephemeral_nonce="burst-off-1",
                    session_burst=2,
                )
            ok = self.guard.submit_fault(
                city_id="synthetic_pilot",
                corridor_id="C_BURST_OFF",
                corridor_idx=10,
                display_name="Burst Off",
                category="lane_cut",
                ephemeral_nonce="burst-off-1",
                session_burst=1,
            )
            self.assertEqual(ok["unique_ephemeral_sessions"], 1)


class TestDataStore(unittest.TestCase):
    def test_manifest_and_city_switch_eviction(self) -> None:
        default_city, entries = load_manifest(MANIFEST_PATH)
        self.assertEqual(default_city, "synthetic_pilot")
        by_id = {e["city_id"]: e for e in entries}
        self.assertIn("synthetic_pilot", by_id)
        self.assertIn("bengaluru", by_id)
        for entry in entries:
            self.assertTrue(entry["available"])
            self.assertIsNotNone(entry["baked_at_iso"])
            self.assertGreater(entry["corridor_count"], 0)
            CitySummary.model_validate(entry)

        evicted: list[str] = []
        mgr = CityStoreManager(MANIFEST_PATH, on_city_evict=evicted.append)
        self.assertIsNone(mgr.active_city_id)

        pilot = mgr.get_city("synthetic_pilot")
        self.assertEqual(mgr.active_city_id, "synthetic_pilot")
        self.assertEqual(evicted, [])
        pilot_csr_path = DATA_DIR / "synthetic_pilot" / "city_csr.bin"
        self.assertEqual(pilot_csr_path.stat().st_size, 5286)
        self.assertEqual(pilot.csr.num_nodes, 31)
        self.assertEqual(pilot.csr.num_edges, 98)
        self.assertEqual(pilot.csr.num_corridors, 49)
        self.assertIsNotNone(pilot.geojson_gz_path)
        self.assertTrue(pilot.geojson_gz_path.is_file())
        self.assertIsNotNone(pilot.geojson_gz_etag)
        self.assertIsNotNone(pilot.geojson_raw_etag)
        self.assertTrue(pilot.geojson_gz_etag.endswith('-gz"'))
        self.assertTrue(pilot.geojson_raw_etag.endswith('-raw"'))
        self.assertNotEqual(pilot.geojson_gz_etag, pilot.geojson_raw_etag)
        self.assertEqual(pilot.geojson_etag, pilot.geojson_gz_etag)
        self.assertEqual(len(pilot.wards), 6)
        self.assertEqual(len(pilot.pois_by_type["hospital"]), 2)
        self.assertIn("S8_South_Underpass", pilot.corridor_id_to_idx)
        self.assertIsNone(pilot.repairs_by_idx[0])
        self.assertEqual(len(pilot.repair_edges_by_idx), len(pilot.repairs_by_idx))
        self.assertTrue(any(len(b) > 0 for b in pilot.repair_edges_by_idx[1:]))
        self.assertTrue(pilot.dynamic_gate_corridor_idxs)
        self.assertEqual(len(pilot.benchmark_rows), 107)
        self.assertFalse(hasattr(pilot, "base_map_geojson"))

        # Validate metadata items against frozen Pydantic models
        for w in pilot.wards:
            WardMeta.model_validate(w)
        for p in pilot.pois:
            PoiMeta.model_validate(p)
        for i in pilot.intersections:
            IntersectionMeta.model_validate(i)
        for c in pilot.corridors_by_idx:
            CorridorMeta.model_validate(c)
        for r in pilot.repairs_by_idx[1:]:
            RepairCandidateMeta.model_validate(r)
        BenchmarkRow.model_validate(pilot.benchmark_rows[0])

        # On-demand GeoJSON read preserves top-level id
        pilot_gj = pilot.read_base_map_geojson_dict()
        self.assertEqual(pilot_gj["type"], "FeatureCollection")
        self.assertTrue(all("id" in f for f in pilot_gj["features"]))

        # kpi_only preset sweep must be rejected (return None)
        first_key = pilot.benchmark_rows[0]["sweep_key"]
        self.assertIsNone(fetch_preset_sweep(pilot.sqlite_path, first_key))

        # Switch to Bengaluru -> evicts pilot (1 active city max)
        blr = mgr.get_city("bengaluru")
        self.assertEqual(mgr.active_city_id, "bengaluru")
        self.assertEqual(evicted, ["synthetic_pilot"])
        blr_csr_path = DATA_DIR / "bengaluru" / "city_csr.bin"
        self.assertEqual(blr_csr_path.stat().st_size, 1520739)
        self.assertEqual(blr.csr.num_nodes, 10510)
        self.assertEqual(blr.csr.num_edges, 28169)
        self.assertEqual(blr.csr.num_corridors, 14376)
        self.assertIsNotNone(blr.geojson_gz_path)
        self.assertTrue(blr.geojson_gz_path.is_file())
        self.assertIsNotNone(blr.geojson_gz_etag)
        self.assertIsNotNone(blr.geojson_raw_etag)
        self.assertTrue(blr.geojson_gz_etag.endswith('-gz"'))
        self.assertTrue(blr.geojson_raw_etag.endswith('-raw"'))
        self.assertNotEqual(blr.geojson_gz_etag, blr.geojson_raw_etag)
        self.assertIsNone(blr.repairs_by_idx[0])
        self.assertEqual(len(blr.repair_edges_by_idx), len(blr.repairs_by_idx))
        self.assertTrue(any(len(b) > 0 for b in blr.repair_edges_by_idx[1:]))
        self.assertEqual(len(blr.benchmark_rows), 106)
        self.assertTrue(blr.dynamic_gate_corridor_idxs)
        self.assertEqual(blr.dynamic_gate_tag, "DYNAMIC_5OF5_GATE")
        self.assertFalse(hasattr(blr, "base_map_geojson"))
        self.assertIsNone(fetch_preset_sweep(blr.sqlite_path, blr.benchmark_rows[0]["sweep_key"]))

        blr_gj = blr.read_base_map_geojson_dict()
        self.assertEqual(len(blr_gj["features"]), 14451)
        self.assertTrue(all("id" in f for f in blr_gj["features"]))

        # Verify gz read matches raw content and top-level id fallback works when id is omitted
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            sample_gz = tmp_path / "base_map.geojson.gz"
            raw_gj = {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]},
                        "properties": {"corridor_id": "TEST_C1"},
                    }
                ],
            }
            sample_gz.write_bytes(gzip.compress(json.dumps(raw_gj).encode("utf-8")))
            pilot_orig_gz = pilot.geojson_gz_path
            try:
                pilot.geojson_gz_path = sample_gz
                loaded = pilot.read_base_map_geojson_dict()
                self.assertEqual(loaded["features"][0]["id"], "TEST_C1")
            finally:
                pilot.geojson_gz_path = pilot_orig_gz

        # Unknown city raises KeyError
        with self.assertRaises(KeyError):
            mgr.get_city("nonexistent_city")

    def test_load_csr_validation_errors(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp) / "bad.bin"
            bad.write_bytes(struct.pack("<8sIIIIII", b"BADMAGIC", 1, 0, 0, 0, 0, 0))
            with self.assertRaises(ValueError):
                load_csr_binary(bad)

            bad_len = Path(tmp) / "bad_len.bin"
            bad_len.write_bytes(struct.pack("<8sIIIIII", b"PRCSR001", 1, 2, 1, 1, 0, 0))
            with self.assertRaises(ValueError):
                load_csr_binary(bad_len)

    def test_no_forbidden_imports_across_backend_and_tests(self) -> None:
        root = Path(__file__).resolve().parent.parent
        py_files = sorted(
            list((root / "backend").rglob("*.py")) + list((root / "tests").rglob("*.py"))
        )
        self.assertGreater(len(py_files), 0)
        for py_file in py_files:
            rel = py_file.relative_to(root).as_posix()
            tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=rel)
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        self.assertNotIn(top, _FORBIDDEN_IMPORTS, f"Forbidden import {top} in {rel}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    top = node.module.split(".")[0]
                    self.assertNotIn(top, _FORBIDDEN_IMPORTS, f"Forbidden import {top} in {rel}")


if __name__ == "__main__":
    unittest.main()
