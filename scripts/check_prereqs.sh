#!/usr/bin/env sh
set -eu

ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
echo "Repo root: $ROOT"
MISSING=0

req() {
  if [ "$2" = "0" ]; then
    echo "[REQUIRED OK] $1 ($3)"
  else
    echo "[REQUIRED MISSING] $1 ($3)"
    MISSING=$((MISSING + 1))
  fi
}

opt() {
  if [ "$2" = "0" ]; then
    echo "[OPTIONAL OK] $1 ($3)"
  else
    echo "[OPTIONAL MISSING] $1 ($3)"
  fi
}

PY=""
if [ -x "$ROOT/.venv/bin/python" ]; then PY="$ROOT/.venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then PY="$(command -v python3)"
elif command -v python >/dev/null 2>&1; then PY="$(command -v python)"
fi

if [ -n "$PY" ]; then
  req "Python" 0 "$("$PY" --version 2>&1) @ $PY"
  for mod in fastapi pydantic uvicorn; do
    if "$PY" -c "import $mod" 2>/dev/null; then req "Python pkg: $mod" 0 "$PY"
    else req "Python pkg: $mod" 1 "$PY"; fi
  done
  for mod in numpy scipy ruff pytest vulture deptry; do
    if "$PY" -c "import $mod" 2>/dev/null; then opt "Python dev/baker pkg: $mod" 0 "$PY"
    else opt "Python dev/baker pkg: $mod" 1 "$PY"; fi
  done
else
  req "Python" 1 "Not found"
fi

if command -v node >/dev/null 2>&1; then req "Node.js" 0 "$(node --version)"; else req "Node.js" 1 "Not found"; fi
if command -v npm >/dev/null 2>&1; then req "npm" 0 "$(command -v npm)"; else req "npm" 1 "Not found"; fi
if [ -f "$ROOT/app/data/cities_manifest.json" ]; then req "cities_manifest.json" 0 "$ROOT/app/data/cities_manifest.json"; else req "cities_manifest.json" 1 "Missing"; fi
for bin in gitleaks docker; do
  if command -v "$bin" >/dev/null 2>&1; then opt "$bin" 0 "$(command -v "$bin")"; else opt "$bin" 1 "Runs in GitHub CI"; fi
done

[ "$MISSING" -eq 0 ]
