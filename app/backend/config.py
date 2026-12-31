"""Path Rakshak (SC-1) runtime configuration and frozen solver constants."""
from __future__ import annotations

import logging
import math
import os
from pathlib import Path

logger = logging.getLogger(__name__)

APP_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("PR_DATA_DIR", str(APP_ROOT / "data"))).resolve()
MANIFEST_PATH = DATA_DIR / "cities_manifest.json"
FRONTEND_DIST_DIR = Path(os.getenv("PR_FRONTEND_DIST", str(APP_ROOT / "frontend" / "dist"))).resolve()
STATIC_PRESETS_DIR = Path(
    os.getenv("PR_STATIC_PRESETS_DIR", str(Path(__file__).resolve().parent / "static_presets"))
).resolve()

# Solver invariants synced 1-to-1 with v5 baker/precompute_sweeps.py
DISCONNECTED_PENALTY_MIN: float = 60.0
DARK_PENALTY_TIME_MULT: float = 4.0  # Split-invariant (free-flow total = 5.0 * bt)
ROAD_BPR_ALPHA: float = 0.90
TRANSIT_BPR_ALPHA: float = 0.45
CAUTION_SPEED_MULTIPLIER: float = 1.5
SEVERITY_EPS: float = 1e-9
EMERGENCY_FLOOD_PENALTY_MIN: float = 100.0
EMERGENCY_FLOOD_SPEED_MULT: float = 2.5

DEFAULT_MSA_ITERS: int = 4
LIVE_DELTA_MSA_ITERS: int = 2
MAX_LIVE_ROI_SHORTLIST: int = 4
LARGE_GRAPH_EDGE_THRESHOLD: int = 1000
LARGE_GRAPH_CORRIDOR_THRESHOLD: int = 1000
DEFAULT_QUORUM_THRESHOLD: int = 5
MAX_TRACKED_NONCES_PER_FAULT: int = 64
MAX_TRACKED_FAULTS_PER_CITY: int = 256
ALLOW_DEMO_BURST: bool = os.getenv("PR_ALLOW_DEMO_BURST", "0").strip().lower() not in (
    "0",
    "false",
    "no",
    "off",
)
MEMORY_LIMIT_MB: int = 512

# Size-aware LRU cache caps (prevents Render Free Tier 512 MB OOM on Bengaluru)
SIMULATE_CACHE_MAX_ENTRIES: int = 16
LARGE_GRAPH_SIM_CACHE_MAX: int = 16
BASE_EVAL_CACHE_MAX: int = 4
LARGE_GRAPH_BASE_EVAL_CACHE_MAX: int = 4

# Demand trip shares across essential destination types
TRIP_SHARES: dict[str, float] = {
    "hospital": 0.40,
    "school": 0.30,
    "market": 0.30,
}

# Preset severity tiers & caution thresholds
PRESET_SEVERITIES: tuple[float, ...] = (0.0, 10.3, 27.6, 44.8)
CAUTION_TIER_THRESHOLDS: dict[int, float] = {
    1: 10.3,
    2: 27.6,
    3: 44.8,
}
DYNAMIC_GATE_CAUTION_MIN_PCT: float = 10.3
DYNAMIC_GATE_BLOCK_MIN_PCT: float = 27.6

# CORS configuration (override via comma-separated PR_CORS_ORIGINS)
_DEFAULT_CORS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def get_allowed_cors_origins() -> list[str]:
    raw = os.getenv("PR_CORS_ORIGINS", "").strip()
    if not raw:
        if os.getenv("RENDER", "").lower() in ("true", "1"):
            logger.info(
                "PR_CORS_ORIGINS is unset on Render; defaulting to localhost origins only. "
                "Single-origin Docker serving does not require CORS. "
                "Set comma-separated frontend origins (no trailing slash) only for split-origin deploys."
            )
        return list(_DEFAULT_CORS)
    return [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]


ALLOWED_CORS_ORIGINS: list[str] = get_allowed_cors_origins()

# AI Route Assistant (Gemini Interactions API, pure-stdlib urllib.request)
ASSISTANT_INTERACTIONS_URL: str = "https://generativelanguage.googleapis.com/v1/interactions"
ASSISTANT_API_REVISION: str = "2026-05-20"
DEFAULT_GEMINI_MODEL: str = "gemini-3.5-flash-lite"


def get_gemini_api_keys() -> list[str]:
    """Return ordered, deduplicated Gemini API keys from env vars (zero keys hardcoded)."""
    candidates: list[str] = []
    raw_csv = os.getenv("GEMINI_API_KEYS", "").strip()
    if raw_csv:
        candidates.extend(part.strip() for part in raw_csv.split(","))
    for name in ("GEMINI_API_KEY", "GEMINI_API_KEY_1", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3"):
        val = os.getenv(name, "").strip()
        if val:
            candidates.append(val)
    seen: set[str] = set()
    ordered: list[str] = []
    for key in candidates:
        if key and key not in seen:
            seen.add(key)
            ordered.append(key)
    return ordered


def get_gemini_model() -> str:
    return os.getenv("PR_GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL


def get_assistant_timeout_sec() -> float:
    raw = os.getenv("PR_ASSISTANT_TIMEOUT_SEC", "4.0").strip()
    try:
        parsed = float(raw)
    except ValueError:
        return 4.0
    if not math.isfinite(parsed):
        return 4.0
    return max(0.5, min(10.0, parsed))


# Dedicated AI Voice TTS (strictly isolated GEMINI_TTS_API_KEY — never shares chat keys)
ASSISTANT_TTS_URL_TEMPLATE: str = (
    "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
)
DEFAULT_GEMINI_TTS_MODEL: str = "gemini-3.8-flash-lite-tts"
DEFAULT_GEMINI_TTS_VOICE: str = "Kore"


def get_gemini_tts_api_key() -> str | None:
    """Return dedicated GEMINI_TTS_API_KEY only (zero fallback to chat GEMINI_API_KEY*)."""
    raw = os.getenv("GEMINI_TTS_API_KEY", "").strip()
    return raw or None


def get_gemini_tts_model() -> str:
    return os.getenv("PR_GEMINI_TTS_MODEL", DEFAULT_GEMINI_TTS_MODEL).strip() or DEFAULT_GEMINI_TTS_MODEL


def get_gemini_tts_voice() -> str:
    return os.getenv("PR_GEMINI_TTS_VOICE", DEFAULT_GEMINI_TTS_VOICE).strip() or DEFAULT_GEMINI_TTS_VOICE


def get_assistant_tts_timeout_sec() -> float:
    raw = os.getenv("PR_ASSISTANT_TTS_TIMEOUT_SEC", "6.0").strip()
    try:
        parsed = float(raw)
    except ValueError:
        return 6.0
    if not math.isfinite(parsed):
        return 6.0
    return max(0.5, min(10.0, parsed))
