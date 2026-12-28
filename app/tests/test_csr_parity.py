"""Exact v5 preset_sweeps parity, ROI, MSWA, dynamic-gate & real benchmark tests for csr_solver."""

from __future__ import annotations

import math
import sqlite3
import time
import unittest
from array import array

from app.backend.config import DATA_DIR, DEFAULT_MSA_ITERS, DISCONNECTED_PENALTY_MIN
from app.backend.csr_solver import (
    GLOBAL_FLOW_CACHE,
    FlowCache,
    benchmark_50k_csr_ms,
    effective_dynamic_gate_status,
    evaluate_city_msa,
    measure_process_rss_mb,
    rank_repair_roi,
    solve_custom_od,
)
from app.backend.data_store import CityContext, load_city_context

_KPI_FIELDS = (
    "essential_access_pct",
    "isolated_wards",
    "effective_travel_min",
    "effective_er_min",
    "safe_lit_share_pct",
    "step_free_share_pct",
    "max_edge_load_ratio",
)


def _load_city(city_id: str) -> CityContext:
    city_dir = DATA_DIR / city_id
    manifest_entry = {
        "city_id": city_id,
        "display_name": city_id,
        "center": [0.0, 0.0],
        "zoom": 12.0,
        "has_full_gtfs": True,
        "sqlite_path": str(city_dir / "city_graph.sqlite"),
        "csr_path": str(city_dir / "city_csr.bin"),
        "geojson_path": str(city_dir / "base_map.geojson"),
    }
    return load_city_context(city_id, manifest_entry, base_dir=DATA_DIR)


def _load_preset_sweeps(city_id: str) -> list[dict]:
    db_path = DATA_DIR / city_id / "city_graph.sqlite"
    conn = sqlite3.connect(f"{db_path.resolve().as_uri()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in conn.execute("SELECT * FROM preset_sweeps ORDER BY rowid")]
    finally:
        conn.close()


class TestCsrParityAndSolver(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        GLOBAL_FLOW_CACHE.clear()
        cls.pilot_ctx = _load_city("synthetic_pilot")
        cls.blr_ctx = _load_city("bengaluru")
        cls.pilot_sweeps = _load_preset_sweeps("synthetic_pilot")
        cls.blr_sweeps = _load_preset_sweeps("bengaluru")

    def _assert_sweep_parity(self, ctx: CityContext, sweeps: list[dict], label: str) -> None:
        self.assertGreater(len(sweeps), 0, f"{label}: no preset_sweeps rows found")
        self.assertEqual(ctx.meta["dead_corridors"], 0, f"{label}: expected 0 dead corridors")
        mismatches: list[str] = []
        for row in sweeps:
            rep_id = row["repair_id"]
            restored = (
                frozenset((ctx.repair_id_to_idx[rep_id],))
                if rep_id not in (None, "", "none")
                else frozenset()
            )
            res = evaluate_city_msa(
                ctx,
                mode=row["mode"],
                gtfs_mode=row["gtfs_mode"],
                severity_pct=float(row["severity_pct"]),
                use_crowding=bool(row["use_crowding"]),
                use_caution=bool(row["use_caution"]),
                restored_repair_idxs=restored,
                msa_iters=DEFAULT_MSA_ITERS,
                disconnected_penalty_min=DISCONNECTED_PENALTY_MIN,
                step_schedule="classic",
                include_diagnostics=False,
                store_flow_cache=False,
            )
            for field in _KPI_FIELDS:
                got = res[field]
                exp = row[field]
                if field == "isolated_wards":
                    if int(got) != int(exp):
                        mismatches.append(f"{row['sweep_key']} {field}: got={got} exp={exp}")
                else:
                    if abs(float(got) - float(exp)) > 0.0:
                        mismatches.append(f"{row['sweep_key']} {field}: got={got} exp={exp}")
        self.assertEqual(
            mismatches,
            [],
            f"{label}: {len(mismatches)}/{len(sweeps)} parity mismatches:\n" + "\n".join(mismatches[:20]),
        )
        print(f"\n[PARITY] {label}: {len(sweeps)}/{len(sweeps)} preset_sweeps rows EXACT 0.00 delta")

    def test_01_synthetic_pilot_exact_parity(self) -> None:
        self._assert_sweep_parity(self.pilot_ctx, self.pilot_sweeps, "synthetic_pilot")

    def test_02_bengaluru_exact_parity(self) -> None:
        self._assert_sweep_parity(self.blr_ctx, self.blr_sweeps, "bengaluru")

    def test_03_synthetic_pilot_roi_w6_restored(self) -> None:
        base_res = evaluate_city_msa(
            self.pilot_ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=DEFAULT_MSA_ITERS,
            step_schedule="classic",
        )
        top3, pruned, meta = rank_repair_roi(
            self.pilot_ctx,
            base_res,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_caution=True,
            step_schedule="classic",
        )
        self.assertGreaterEqual(len(top3), 1)
        winner = top3[0]
        self.assertEqual(winner["rank"], 1)
        self.assertEqual(winner["repair_id"], "B4_SouthEast_Culvert")
        self.assertEqual(winner["post_access_pct"], 100.0)
        self.assertGreater(winner["delta_access_pp"], 0.0)
        pruned_reasons = {p["repair_id"]: p["reason"] for p in pruned}
        self.assertEqual(pruned_reasons.get("B3_Old_Low_Bridge"), "non_step_free")
        print(
            f"\n[PILOT ROI] #1={winner['repair_id']} post={winner['post_access_pct']}% "
            f"delta=+{winner['delta_access_pp']}pp pruned={pruned_reasons} meta={meta}"
        )

    def test_04_bengaluru_gtfs_monotonicity_and_dynamic_gate(self) -> None:
        ctx = self.blr_ctx
        res_by_gtfs = {}
        for gtfs in ("road_only", "osm_bus_fallback", "full_gtfs"):
            res_by_gtfs[gtfs] = evaluate_city_msa(
                ctx,
                mode="combined",
                gtfs_mode=gtfs,
                severity_pct=44.8,
                use_crowding=True,
                use_caution=True,
                msa_iters=DEFAULT_MSA_ITERS,
                step_schedule="classic",
            )
        self.assertLessEqual(
            res_by_gtfs["road_only"]["essential_access_pct"],
            res_by_gtfs["osm_bus_fallback"]["essential_access_pct"],
        )
        self.assertLessEqual(
            res_by_gtfs["osm_bus_fallback"]["essential_access_pct"],
            res_by_gtfs["full_gtfs"]["essential_access_pct"],
        )

        # Verify dynamic gate status transitions across tiers
        dg_idxs = ctx.dynamic_gate_corridor_idxs
        self.assertGreater(len(dg_idxs), 0)
        self.assertEqual(effective_dynamic_gate_status(0.0, False, set(), set(), dg_idxs), "CLEAR")
        self.assertEqual(effective_dynamic_gate_status(10.3, False, set(), set(), dg_idxs), "CAUTION")
        self.assertEqual(effective_dynamic_gate_status(27.6, False, set(), set(), dg_idxs), "EDGE_BLOCK")
        self.assertEqual(effective_dynamic_gate_status(44.8, False, set(), set(), dg_idxs), "EDGE_BLOCK")
        self.assertEqual(effective_dynamic_gate_status(44.8, True, set(), set(), dg_idxs), "CLEAR")
        self.assertEqual(effective_dynamic_gate_status(0.0, True, dg_idxs, set(), dg_idxs), "EDGE_BLOCK")
        self.assertEqual(effective_dynamic_gate_status(0.0, True, set(), dg_idxs, dg_idxs), "CAUTION")

        # Verify gate blocked vs cleared/repaired creates measurable delta on Bengaluru
        rep_id = "B8_Kanakapura_Road_5of5"
        self.assertIn(rep_id, ctx.repair_id_to_idx)
        gate_clear = evaluate_city_msa(
            ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            gate_overridden=True,
            msa_iters=DEFAULT_MSA_ITERS,
            include_diagnostics=False,
            store_flow_cache=False,
        )
        gate_blocked = res_by_gtfs["full_gtfs"]
        self.assertEqual(gate_blocked["dynamic_gate_status"], "EDGE_BLOCK")
        self.assertEqual(gate_clear["dynamic_gate_status"], "CLEAR")
        self.assertGreaterEqual(gate_clear["essential_access_pct"], gate_blocked["essential_access_pct"])
        self.assertLessEqual(gate_clear["effective_travel_min"], gate_blocked["effective_travel_min"] + 1e-6)
        print(
            f"\n[BLR MONOTONIC] road_only={res_by_gtfs['road_only']['essential_access_pct']}% "
            f"osm_bus={res_by_gtfs['osm_bus_fallback']['essential_access_pct']}% "
            f"full_gtfs={res_by_gtfs['full_gtfs']['essential_access_pct']}% | "
            f"gate_44.8 blocked={gate_blocked['effective_travel_min']}m vs clear={gate_clear['effective_travel_min']}m"
        )

    def test_05_mswa_schedule_and_relative_gap(self) -> None:
        for ctx, label in ((self.pilot_ctx, "synthetic_pilot"), (self.blr_ctx, "bengaluru")):
            res = evaluate_city_msa(
                ctx,
                mode="combined",
                gtfs_mode="full_gtfs",
                severity_pct=44.8,
                use_crowding=True,
                use_caution=True,
                msa_iters=DEFAULT_MSA_ITERS,
                step_schedule="mswa",
                include_diagnostics=True,
                store_flow_cache=False,
            )
            self.assertEqual(res["step_schedule"], "mswa")
            self.assertGreaterEqual(res["relative_gap"], 0.0)
            self.assertLessEqual(res["relative_gap"], 1.0)
            self.assertEqual(len(res["ward_results"]), len(ctx.wards))
            print(
                f"\n[MSWA] {label}: access={res['essential_access_pct']}% "
                f"eff={res['effective_travel_min']}m rgap={res['relative_gap']}"
            )

    def test_06_custom_od_chaining(self) -> None:
        ctx = self.blr_ctx
        src = ctx.wards[0]["centroid_idx"]
        hospitals = ctx.poi_node_sets["hospital"]
        hit, edge_list, cost, real_min = solve_custom_od(
            ctx,
            src,
            hospitals,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=0.0,
            use_crowding=False,
            use_caution=True,
        )
        self.assertIsNotNone(hit)
        self.assertIn(hit, hospitals)
        self.assertGreater(real_min, 0.0)
        self.assertGreaterEqual(cost, real_min)
        cur = src
        for ei in edge_list:
            self.assertEqual(ctx.edge_u_idx[ei], cur)
            cur = ctx.csr.targets[ei]
        self.assertEqual(cur, hit)

        # Out-of-range node returns disconnected cleanly
        miss_hit, miss_edges, miss_cost, miss_real = solve_custom_od(ctx, -1, hospitals)
        self.assertIsNone(miss_hit)
        self.assertEqual(miss_edges, [])
        self.assertTrue(math.isinf(miss_cost))
        self.assertTrue(math.isinf(miss_real))

    def test_07_real_bengaluru_timings_and_50k_bench(self) -> None:
        ctx = self.blr_ctx
        GLOBAL_FLOW_CACHE.clear()

        # 1) Cold 4-iter MSA on Bengaluru
        t0 = time.perf_counter()
        base_res = evaluate_city_msa(
            ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=DEFAULT_MSA_ITERS,
            step_schedule="classic",
            include_diagnostics=True,
            store_flow_cache=True,
        )
        msa_4_ms = (time.perf_counter() - t0) * 1000.0

        # 2) Warm-started 2-iter cap-4 live ROI on Bengaluru
        t1 = time.perf_counter()
        top3, pruned, roi_meta = rank_repair_roi(
            ctx,
            base_res,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_caution=True,
            step_schedule="classic",
            full_roi=False,
        )
        live_roi_ms = (time.perf_counter() - t1) * 1000.0

        # 3) Custom OD forward Dijkstra on Bengaluru
        src = ctx.wards[0]["centroid_idx"]
        hospitals = ctx.poi_node_sets["hospital"]
        t2 = time.perf_counter()
        hit, _, _, real_min = solve_custom_od(
            ctx,
            src,
            hospitals,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            flows=base_res["flows"],
        )
        custom_od_ms = (time.perf_counter() - t2) * 1000.0
        self.assertIsNotNone(hit)

        # 4) Deterministic 50k CSR benchmark
        bench = benchmark_50k_csr_ms()
        rss_mb, rss_method = measure_process_rss_mb()

        print(
            f"\n[BENCHMARKS - REAL MEASURED]\n"
            f"  Bengaluru 4-iter MSA (cold):        {msa_4_ms:.2f} ms (rgap={base_res['relative_gap']})\n"
            f"  Bengaluru live ROI (warm 2-iter):   {live_roi_ms:.2f} ms "
            f"(shortlist={roi_meta['shortlist_evaluated_with_msa']}, "
            f"top3={[c['repair_id'] for c in top3]}, "
            f"pruned={len(pruned)})\n"
            f"  Bengaluru custom OD (src={src}->{hit}): {custom_od_ms:.2f} ms ({real_min:.2f} min)\n"
            f"  50k-edge CSR bench (mean/p95/max):  {bench['mean_od_ms']:.2f} / "
            f"{bench['p95_od_ms']:.2f} / {bench['max_od_ms']:.2f} ms\n"
            f"  Process RSS:                        {rss_mb:.2f} MB ({rss_method})"
        )

    def test_08_flow_cache_key_quorum_precision_and_evict_city(self) -> None:
        cache = FlowCache(max_entries=8)
        k_q3 = FlowCache.make_key("synthetic_pilot", "combined", "full_gtfs", 27.61234, True, True, 0, "classic", quorum_threshold=3)
        k_q5 = FlowCache.make_key("synthetic_pilot", "combined", "full_gtfs", 27.61234, True, True, 0, "classic", quorum_threshold=5)
        k_q5_b = FlowCache.make_key("synthetic_pilot", "combined", "full_gtfs", 27.6124, True, True, 0, "classic", quorum_threshold=5)
        k_blr = FlowCache.make_key("bengaluru", "combined", "full_gtfs", 27.6, True, True, 0, "classic", quorum_threshold=5)

        self.assertNotEqual(k_q3, k_q5)
        self.assertEqual(k_q5[3], 27.6123)
        self.assertNotEqual(k_q5, k_q5_b)

        # disconnected_penalty_min was removed from FlowCache.make_key
        with self.assertRaises(TypeError):
            FlowCache.make_key(  # type: ignore[call-arg]
                "synthetic_pilot", "combined", "full_gtfs", 27.6, True, True, 0, "classic", disconnected_penalty_min=60.0
            )

        cache.put(k_q3, [1.0, 2.0])
        cache.put(k_q5, [3.0, 4.0])
        cache.put(k_blr, [5.0, 6.0])
        self.assertEqual(cache.evict_city("synthetic_pilot"), 2)
        self.assertIsNone(cache.get(k_q3))
        self.assertIsNone(cache.get(k_q5))
        self.assertIsNotNone(cache.get(k_blr))
        self.assertIsInstance(cache.get(k_blr), array)

    def test_09_warm_mswa_weights_and_flows_array_type(self) -> None:
        base = evaluate_city_msa(
            self.pilot_ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=4,
            step_schedule="classic",
            include_diagnostics=False,
            store_flow_cache=False,
        )
        self.assertIsInstance(base["flows"], array)
        self.assertEqual(base["flows"].typecode, "d")
        self.assertEqual(base["batch_weights"], [0.25, 0.25, 0.25, 0.25])

        cold_mswa = evaluate_city_msa(
            self.pilot_ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=4,
            step_schedule="mswa",
            include_diagnostics=False,
            store_flow_cache=False,
        )
        for got, exp in zip(cold_mswa["batch_weights"], (0.10, 0.20, 0.30, 0.40), strict=True):
            self.assertAlmostEqual(got, exp, places=12)

        warm_classic = evaluate_city_msa(
            self.pilot_ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=2,
            step_schedule="classic",
            warm_start_flows=base["flows"],
            include_diagnostics=False,
            store_flow_cache=False,
        )
        self.assertAlmostEqual(sum(warm_classic["batch_weights"]), 1.0, places=12)
        for got, exp in zip(warm_classic["batch_weights"], (0.5, 0.5), strict=True):
            self.assertAlmostEqual(got, exp, places=12)

        warm_mswa = evaluate_city_msa(
            self.pilot_ctx,
            mode="combined",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=2,
            step_schedule="mswa",
            warm_start_flows=base["flows"],
            include_diagnostics=False,
            store_flow_cache=False,
        )
        self.assertIsInstance(warm_mswa["flows"], array)
        self.assertEqual(warm_mswa["flows"].typecode, "d")
        self.assertAlmostEqual(sum(warm_mswa["batch_weights"]), 1.0, places=12)
        for got, exp in zip(warm_mswa["batch_weights"], (0.4, 0.6), strict=True):
            self.assertAlmostEqual(got, exp, places=12)

    def test_10_fastest_roi_does_not_prune_non_step_free(self) -> None:
        base_fast = evaluate_city_msa(
            self.pilot_ctx,
            mode="fastest_msa",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_crowding=True,
            use_caution=True,
            msa_iters=DEFAULT_MSA_ITERS,
            step_schedule="classic",
        )
        top3, pruned, _ = rank_repair_roi(
            self.pilot_ctx,
            base_fast,
            mode="fastest_msa",
            gtfs_mode="full_gtfs",
            severity_pct=44.8,
            use_caution=True,
            step_schedule="classic",
        )
        pruned_reasons = {p["repair_id"]: p["reason"] for p in pruned}
        self.assertNotEqual(pruned_reasons.get("B3_Old_Low_Bridge"), "non_step_free")
        self.assertGreaterEqual(len(top3), 1)
        print(f"\n[FASTEST ROI] top3={[c['repair_id'] for c in top3]} pruned={pruned_reasons}")


if __name__ == "__main__":
    unittest.main()
