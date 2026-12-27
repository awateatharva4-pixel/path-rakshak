$ErrorActionPreference = "Continue"
$env:PYTHONUTF8 = "1"
$root = git rev-parse --show-toplevel 2>$null
if (-not $root) { $root = (Get-Location).Path }
Write-Host "Repo root: $root"

$missingReq = 0

function Check-Required($label, $ok, $detail) {
  if ($ok) {
    Write-Host "[REQUIRED OK] $label ($detail)" -ForegroundColor Green
  } else {
    Write-Host "[REQUIRED MISSING] $label ($detail)" -ForegroundColor Red
    $script:missingReq++
  }
}

function Check-Optional($label, $ok, $detail) {
  if ($ok) {
    Write-Host "[OPTIONAL OK] $label ($detail)" -ForegroundColor Cyan
  } else {
    Write-Host "[OPTIONAL MISSING] $label ($detail)" -ForegroundColor Yellow
  }
}

$py = Join-Path $root ".venv\python.exe"
if (-not (Test-Path $py)) { $py = Join-Path $root ".venv\Scripts\python.exe" }
if (-not (Test-Path $py)) { $py = (Get-Command python -ErrorAction SilentlyContinue).Source }
if ($py) {
  $pyVer = & $py --version 2>&1
  Check-Required "Python (>=3.12 recommended)" ($LASTEXITCODE -eq 0) "$pyVer @ $py"
  foreach ($mod in @("fastapi", "pydantic", "uvicorn")) {
    & $py -c "import $mod" 2>$null
    Check-Required "Python pkg: $mod" ($LASTEXITCODE -eq 0) $py
  }
  foreach ($mod in @("numpy", "scipy", "ruff", "pytest", "vulture", "deptry")) {
    & $py -c "import $mod" 2>$null
    Check-Optional "Python dev/baker pkg: $mod" ($LASTEXITCODE -eq 0) $py
  }
} else {
  Check-Required "Python" $false "Not found"
}

$node = Get-Command node -ErrorAction SilentlyContinue
Check-Required "Node.js (>=20)" ($null -ne $node) $(if ($node) { & node --version } else { "Not found" })
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) { $npm = Get-Command npm -ErrorAction SilentlyContinue }
Check-Required "npm" ($null -ne $npm) $(if ($npm) { $npm.Source } else { "Not found" })

$manifest = Join-Path $root "app\data\cities_manifest.json"
Check-Required "cities_manifest.json" (Test-Path $manifest) $manifest

foreach ($bin in @("gitleaks", "docker")) {
  $cmd = Get-Command $bin -ErrorAction SilentlyContinue
  Check-Optional $bin ($null -ne $cmd) $(if ($cmd) { $cmd.Source } else { "Runs in GitHub CI" })
}

if ($missingReq -gt 0) { exit 1 }
exit 0
