"""Path Rakshak pure-stdlib Gemini TTS synthesis (isolated GEMINI_TTS_API_KEY, 0B PII)."""
from __future__ import annotations

import base64
import binascii
import json
import logging
import re
import socket
import struct
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from app.backend.config import (
    ASSISTANT_TTS_URL_TEMPLATE,
    get_assistant_tts_timeout_sec,
    get_gemini_tts_api_key,
    get_gemini_tts_model,
    get_gemini_tts_voice,
)
from app.backend.quorum_guard import scrub_or_reject_pii

logger = logging.getLogger(__name__)

_MAX_TTS_CHARS = 240
_MAX_AUDIO_BYTES = 2 * 1024 * 1024  # 2 MiB safety cap for Render 512 MB free tier
_MAX_UPSTREAM_JSON_BYTES = 4 * 1024 * 1024  # base64 overhead guard
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")
_MULTI_SPACE_RE = re.compile(r"\s+")
_SAMPLE_RATE_RE = re.compile(r"rate\s*=\s*(\d{4,6})", re.IGNORECASE)
_DEFAULT_SAMPLE_RATE = 24000
_DEFAULT_CHANNELS = 1
_DEFAULT_BITS_PER_SAMPLE = 16


def sanitize_tts_text(raw: str) -> str:
    """Normalize text, enforce <=240 chars, and reject PII via quorum_guard (zero truncation)."""
    normalized = unicodedata.normalize("NFC", raw or "")
    cleaned = _CONTROL_CHARS_RE.sub(" ", normalized)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip()
    if not cleaned:
        raise ValueError("Speech text is empty.")
    if len(cleaned) > _MAX_TTS_CHARS:
        cleaned = cleaned[:_MAX_TTS_CHARS].rstrip()
    # Strictly reject personal contact details; discard scrubbed output so valid phrasing stays intact.
    scrub_or_reject_pii(cleaned)
    return cleaned


def wrap_pcm_as_wav(
    pcm: bytes,
    sample_rate: int = _DEFAULT_SAMPLE_RATE,
    channels: int = _DEFAULT_CHANNELS,
    bits_per_sample: int = _DEFAULT_BITS_PER_SAMPLE,
) -> bytes:
    """Wrap raw signed little-endian PCM bytes in a standard 44-byte RIFF/WAVE header."""
    byte_rate = sample_rate * channels * (bits_per_sample // 8)
    block_align = channels * (bits_per_sample // 8)
    data_size = len(pcm)
    riff_size = 36 + data_size
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        riff_size,
        b"WAVE",
        b"fmt ",
        16,  # PCM fmt chunk size
        1,  # AudioFormat = 1 (linear PCM)
        channels,
        sample_rate,
        byte_rate,
        block_align,
        bits_per_sample,
        b"data",
        data_size,
    )
    return header + pcm


def _parse_sample_rate(mime_type: str) -> int:
    match = _SAMPLE_RATE_RE.search(mime_type or "")
    if not match:
        return _DEFAULT_SAMPLE_RATE
    try:
        rate = int(match.group(1))
    except ValueError:
        return _DEFAULT_SAMPLE_RATE
    if 8000 <= rate <= 48000:
        return rate
    return _DEFAULT_SAMPLE_RATE


def _extract_audio_bytes(payload: dict[str, Any]) -> tuple[bytes | None, str | None]:
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return None, "invalid_audio"
    first = candidates[0]
    if not isinstance(first, dict):
        return None, "invalid_audio"
    content = first.get("content")
    if not isinstance(content, dict):
        return None, "invalid_audio"
    parts = content.get("parts")
    if not isinstance(parts, list) or not parts:
        return None, "invalid_audio"

    for part in parts:
        if not isinstance(part, dict):
            continue
        inline = part.get("inlineData") or part.get("inline_data")
        if not isinstance(inline, dict):
            continue
        b64_data = inline.get("data")
        if not isinstance(b64_data, str) or not b64_data.strip():
            continue
        mime_type = str(inline.get("mimeType") or inline.get("mime_type") or "")
        try:
            raw = base64.b64decode(b64_data, validate=True)
        except (binascii.Error, ValueError):
            return None, "invalid_audio"
        if not raw:
            return None, "invalid_audio"
        if len(raw) > _MAX_AUDIO_BYTES:
            return None, "invalid_audio"
        # Gemini 3.8 unary REST returns RIFF/WAV by default; streaming/L16 returns headerless PCM.
        if raw.startswith(b"RIFF") and len(raw) >= 44 and raw[8:12] == b"WAVE":
            return raw, None
        sample_rate = _parse_sample_rate(mime_type)
        wav = wrap_pcm_as_wav(raw, sample_rate=sample_rate)
        if len(wav) > _MAX_AUDIO_BYTES:
            return None, "invalid_audio"
        return wav, None

    return None, "invalid_audio"


def synthesize_assistant_speech(text: str) -> tuple[bytes | None, str | None]:
    """Synthesize spoken audio via Gemini v1beta TTS using isolated GEMINI_TTS_API_KEY.

    Returns (wav_bytes, None) on success or (None, fallback_reason) on any miss/failure.
    Never logs API keys, request text, or personal information.
    """
    api_key = get_gemini_tts_api_key()
    if not api_key:
        return None, "no_api_key"

    model = get_gemini_tts_model()
    voice_name = get_gemini_tts_voice()
    timeout_sec = get_assistant_tts_timeout_sec()
    url = ASSISTANT_TTS_URL_TEMPLATE.format(model=urllib.parse.quote(model, safe=""))

    body: dict[str, Any] = {
        "contents": [
            {
                "parts": [
                    {
                        "text": text,
                    }
                ]
            }
        ],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {
                        "voiceName": voice_name,
                    }
                }
            },
        },
    }
    encoded = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=encoded,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            raw_json = resp.read(_MAX_UPSTREAM_JSON_BYTES + 1)
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            logger.warning("Gemini TTS rate limited (status=429)")
            return None, "rate_limited"
        logger.warning("Gemini TTS upstream HTTP error (status=%s)", exc.code)
        return None, "upstream_error"
    except (TimeoutError, socket.timeout):
        logger.warning("Gemini TTS request timed out (timeout=%.1fs)", timeout_sec)
        return None, "timeout"
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, (TimeoutError, socket.timeout)):
            logger.warning("Gemini TTS URL timed out (timeout=%.1fs)", timeout_sec)
            return None, "timeout"
        logger.warning("Gemini TTS upstream network error")
        return None, "upstream_error"
    except Exception:
        logger.warning("Gemini TTS unexpected upstream failure")
        return None, "upstream_error"

    if len(raw_json) > _MAX_UPSTREAM_JSON_BYTES:
        logger.warning("Gemini TTS upstream payload exceeded size cap")
        return None, "invalid_audio"

    try:
        parsed = json.loads(raw_json.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        logger.warning("Gemini TTS returned invalid JSON payload")
        return None, "upstream_error"

    if not isinstance(parsed, dict):
        return None, "invalid_audio"

    wav_bytes, err = _extract_audio_bytes(parsed)
    if err or not wav_bytes:
        return None, err or "invalid_audio"
    return wav_bytes, None
