"""Pre-bake 16 standard Bengaluru sparse=1 simulation presets into app/backend/static_presets/."""
from __future__ import annotations

import gzip
import json
import os
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

os.environ.setdefault("PR_STARTUP_BENCHMARK", "0")
os.environ.setdefault("PR_RATE_LIMIT_ENABLED", "0")

from fastapi.testclient import TestClient  # noqa: E402

from app.backend import main as backend_main  # noqa: E402
from app.backend.config import (  # noqa: E402
    DEFAULT_MSA_ITERS,
    DEFAULT_QUORUM_THRESHOLD,
    DISCONNECTED_PENALTY_MIN,
    PRESET_SEVERITIES,
    STATIC_PRESETS_DIR,
)

CITY_ID = "bengaluru"
POLICY_MODES: tuple[str, ...] = ("combined", "safe_lit", "step_free", "fastest_msa")


def main() -> int:
    out_dir = STATIC_PRESETS_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as empty_dir:
        prev_dir = backend_main.STATIC_PRESETS_DIR
        backend_main.STATIC_PRESETS_DIR = Path(empty_dir)
        backend_main._STATIC_PRESET_CACHE.clear()
        try:
            with TestClient(backend_main.app) as client:
                bm = client.get("/api/base-map", params={"city_id": CITY_ID})
                bm.raise_for_status()
                wards = bm.json().get("wards") or []
                if not wards:
                    raise RuntimeError(f"No wards found for city '{CITY_ID}'")
                origin_ward = str(wards[0]["ward_id"])

                total_bytes = 0
                written = 0
                for mode in POLICY_MODES:
                    for sev in PRESET_SEVERITIES:
                        payload = {
                            "city_id": CITY_ID,
                            "mode": mode,
                            "gtfs_mode": "full_gtfs",
                            "severity_pct": float(sev),
                            "query_kind": "city_sweep",
                            "origin_ward": origin_ward,
                            "police_opt_in": True,
                            "compare_naive_gps": True,
                            "use_crowding": True,
                            "use_caution": True,
                            "preview_repair_id": None,
                            "msa_iters": DEFAULT_MSA_ITERS,
                            "quorum_threshold": DEFAULT_QUORUM_THRESHOLD,
                            "disconnected_penalty_min": DISCONNECTED_PENALTY_MIN,
                        }
                        resp = client.post(
                            "/api/simulate",
                            params={"sparse": "1"},
                            json=payload,
                            headers={"Accept-Encoding": "identity"},
                        )
                        resp.raise_for_status()
                        data = resp.json()
                        data["source"] = "preset_cache"
                        data["solve_latency_ms"] = 0.0
                        data["fault_version"] = 0
                        if isinstance(data.get("scenario"), dict):
                            data["scenario"]["fault_version"] = 0

                        raw = json.dumps(
                            data, separators=(",", ":"), ensure_ascii=False, allow_nan=False
                        ).encode("utf-8")
                        gz = gzip.compress(raw, compresslevel=6)
                        fname = backend_main._static_preset_filename(CITY_ID, mode, float(sev))
                        target = out_dir / fname
                        target.write_bytes(gz)
                        total_bytes += len(gz)
                        written += 1
                        print(f"[{written:02d}/16] {fname}: raw={len(raw):,} B -> gz={len(gz):,} B")

                print(f"Done: wrote {written} presets to {out_dir} ({total_bytes / 1024:.1f} KiB total)")
        finally:
            backend_main.STATIC_PRESETS_DIR = prev_dir
            backend_main._STATIC_PRESET_CACHE.clear()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
