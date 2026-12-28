"""Deterministic OpenAPI SSOT drift gate for Path Rakshak (app.backend.main:app)."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
OPENAPI_PATH = REPO_ROOT / "app" / "backend" / "contracts" / "openapi.json"


def _render_schema() -> str:
    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    from app.backend.main import app

    spec = app.openapi()
    return json.dumps(spec, indent=2, sort_keys=True) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify or write OpenAPI schema SSOT.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Exit 1 if openapi.json drifts.")
    mode.add_argument("--write", action="store_true", help="Write deterministic openapi.json.")
    args = parser.parse_args()

    rendered = _render_schema()
    if args.write:
        OPENAPI_PATH.parent.mkdir(parents=True, exist_ok=True)
        OPENAPI_PATH.write_text(rendered, encoding="utf-8", newline="\n")
        print(f"Wrote {OPENAPI_PATH} ({len(rendered.encode('utf-8'))} B)")
        return 0

    if not OPENAPI_PATH.exists():
        print(f"MISSING: {OPENAPI_PATH}", file=sys.stderr)
        return 1

    current = OPENAPI_PATH.read_text(encoding="utf-8").replace("\r\n", "\n")
    if current != rendered:
        print(f"DRIFT DETECTED: {OPENAPI_PATH} differs from app.backend.main:app.openapi().", file=sys.stderr)
        print("Run: python scripts/check_openapi_sync.py --write", file=sys.stderr)
        return 1

    print(f"OK: {OPENAPI_PATH} matches app.backend.main:app.openapi() (zero drift).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
