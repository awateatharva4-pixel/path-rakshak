"""Tests for isolated pure-stdlib Gemini TTS endpoint (/api/assistant/tts)."""
from __future__ import annotations

import ast
import base64
import io
import json
import os
import socket
import struct
import sys
import time
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from app.backend.assistant_tts import sanitize_tts_text, wrap_pcm_as_wav
from app.backend.main import app
from app.backend.rate_limit import get_limiter


class _FakeHttpResponse:
    def __init__(self, payload: bytes) -> None:
        self._buf = io.BytesIO(payload)

    def read(self, n: int = -1) -> bytes:
        return self._buf.read(n)

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, *args: object) -> None:
        return None


def _make_pcm_gemini_response(pcm: bytes, mime: str = "audio/L16;codec=pcm;rate=24000") -> bytes:
    payload = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "inlineData": {
                                "mimeType": mime,
                                "data": base64.b64encode(pcm).decode("ascii"),
                            }
                        }
                    ]
                }
            }
        ]
    }
    return json.dumps(payload).encode("utf-8")


class TestAssistantTts(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)
        get_limiter().reset()

    def test_assistant_tts_uses_stdlib_only(self) -> None:
        src_path = Path(__file__).resolve().parent.parent / "backend" / "assistant_tts.py"
        tree = ast.parse(src_path.read_text(encoding="utf-8"))
        stdlib = sys.stdlib_module_names
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root = alias.name.split(".")[0]
                    self.assertTrue(root in stdlib or root == "app", f"Non-stdlib import: {alias.name}")
            elif isinstance(node, ast.ImportFrom) and node.module:
                root = node.module.split(".")[0]
                self.assertTrue(root in stdlib or root == "app", f"Non-stdlib import: {node.module}")

    def test_key_isolation_ignores_chat_keys(self) -> None:
        env = {
            "GEMINI_API_KEY": "chat-key-0",
            "GEMINI_API_KEY_1": "chat-key-1",
            "GEMINI_API_KEY_2": "chat-key-2",
            "GEMINI_API_KEY_3": "chat-key-3",
            "GEMINI_API_KEYS": "chat-a,chat-b",
        }
        with mock.patch.dict(os.environ, env, clear=False):
            os.environ.pop("GEMINI_TTS_API_KEY", None)
            t0 = time.perf_counter()
            res = self.client.post("/api/assistant/tts", json={"text": "Safe route updated."})
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
        self.assertEqual(res.status_code, 204)
        self.assertEqual(res.headers.get("x-tts-fallback-reason"), "no_api_key")
        self.assertLess(elapsed_ms, 50.0)

    def test_pii_rejected_with_400_zero_echo(self) -> None:
        phone = "9876543210"
        res = self.client.post("/api/assistant/tts", json={"text": f"Call me at {phone} now"})
        self.assertEqual(res.status_code, 400)
        self.assertNotIn(phone, res.text)
        email = "user@example.com"
        res2 = self.client.post("/api/assistant/tts", json={"text": f"Send route to {email}"})
        self.assertEqual(res2.status_code, 400)
        self.assertNotIn(email, res2.text)

    def test_max_240_chars_enforced_422(self) -> None:
        res = self.client.post("/api/assistant/tts", json={"text": "a" * 241})
        self.assertEqual(res.status_code, 422)

    def test_whitespace_text_returns_empty_error_detail(self) -> None:
        res = self.client.post("/api/assistant/tts", json={"text": "   \t  "})
        self.assertEqual(res.status_code, 400, res.text)
        self.assertEqual(res.json()["detail"], "Text cannot be empty.")

    def test_sanitize_preserves_valid_text(self) -> None:
        text = "Updated map to Major Flood, 45 percent, Safe at Night."
        self.assertEqual(sanitize_tts_text(text), text)

    def test_wraps_raw_pcm_24khz_with_44_byte_wav_header(self) -> None:
        pcm = b"\x01\x00\x02\x00" * 120  # 480 bytes raw 16-bit mono PCM
        body = _make_pcm_gemini_response(pcm, mime="audio/L16;codec=pcm;rate=24000")
        captured: dict[str, object] = {}

        def _fake_urlopen(req, timeout=None):
            captured["url"] = req.full_url
            captured["key_hdr"] = req.get_header("X-goog-api-key")
            captured["timeout"] = timeout
            captured["payload"] = json.loads(req.data.decode("utf-8"))
            return _FakeHttpResponse(body)

        with mock.patch.dict(os.environ, {"GEMINI_TTS_API_KEY": "tts-secret-test"}, clear=False):
            with mock.patch("app.backend.assistant_tts.urllib.request.urlopen", side_effect=_fake_urlopen):
                res = self.client.post("/api/assistant/tts", json={"text": "Route ready."})

        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("content-type"), "audio/wav")
        self.assertEqual(res.headers.get("x-tts-source"), "gemini")
        self.assertEqual(res.headers.get("cache-control"), "no-store")
        wav = res.content
        self.assertEqual(len(wav), 44 + len(pcm))
        self.assertEqual(wav[:4], b"RIFF")
        self.assertEqual(wav[8:12], b"WAVE")
        # Verify PCM fmt chunk: format=1, ch=1, rate=24000, bits=16
        audio_fmt, ch, rate, _, _, bits = struct.unpack("<HHIIHH", wav[20:36])
        self.assertEqual((audio_fmt, ch, rate, bits), (1, 1, 24000, 16))
        self.assertEqual(wav[44:], pcm)
        # Verify v1beta endpoint + header-only key (never query param)
        url = str(captured["url"])
        self.assertIn("/v1beta/models/gemini-3.8-flash-lite-tts:generateContent", url)
        self.assertNotIn("key=", url)
        self.assertEqual(captured["key_hdr"], "tts-secret-test")
        self.assertEqual(captured["timeout"], 6.0)
        gen_cfg = captured["payload"]["generationConfig"]  # type: ignore[index]
        self.assertEqual(gen_cfg["responseModalities"], ["AUDIO"])
        self.assertEqual(gen_cfg["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"], "Kore")

    def test_passthrough_already_wav_no_double_header(self) -> None:
        pcm = b"\x00\x01" * 100
        existing_wav = wrap_pcm_as_wav(pcm, sample_rate=24000)
        body = _make_pcm_gemini_response(existing_wav, mime="audio/wav")
        with mock.patch.dict(os.environ, {"GEMINI_TTS_API_KEY": "tts-secret-test"}, clear=False):
            with mock.patch(
                "app.backend.assistant_tts.urllib.request.urlopen",
                return_value=_FakeHttpResponse(body),
            ):
                res = self.client.post("/api/assistant/tts", json={"text": "Already wav."})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.content, existing_wav)
        self.assertEqual(len(res.content), 44 + len(pcm))

    def test_fallback_matrix_429_timeout_500_invalid(self) -> None:
        cases = [
            (
                "rate_limited",
                urllib.error.HTTPError("https://example.test", 429, "Too Many", None, None),
            ),
            ("timeout", socket.timeout("timed out")),
            (
                "upstream_error",
                urllib.error.HTTPError("https://example.test", 500, "Server Err", None, None),
            ),
        ]
        with mock.patch.dict(os.environ, {"GEMINI_TTS_API_KEY": "tts-secret-test"}, clear=False):
            for expected_reason, err in cases:
                get_limiter().reset()
                with mock.patch("app.backend.assistant_tts.urllib.request.urlopen", side_effect=err):
                    res = self.client.post("/api/assistant/tts", json={"text": "Test fallback."})
                self.assertEqual(res.status_code, 204)
                self.assertEqual(res.headers.get("x-tts-fallback-reason"), expected_reason)

            # Invalid JSON body
            get_limiter().reset()
            with mock.patch(
                "app.backend.assistant_tts.urllib.request.urlopen",
                return_value=_FakeHttpResponse(b"not json"),
            ):
                res = self.client.post("/api/assistant/tts", json={"text": "Test invalid json."})
            self.assertEqual(res.status_code, 204)
            self.assertEqual(res.headers.get("x-tts-fallback-reason"), "upstream_error")

    def test_separate_rate_limit_bucket_isolated_from_assistant(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("GEMINI_TTS_API_KEY", None)
            for i in range(8):
                r = self.client.post("/api/assistant/tts", json={"text": f"Msg {i}."})
                self.assertEqual(r.status_code, 204, f"Call {i+1} should pass burst")
            r9 = self.client.post("/api/assistant/tts", json={"text": "Burst exceeded."})
            self.assertEqual(r9.status_code, 429)
            # Text assistant bucket must remain untouched!
            r_chat = self.client.post("/api/assistant", json={"city_id": "bengaluru", "message": "major flood"})
            self.assertEqual(r_chat.status_code, 200)


if __name__ == "__main__":
    unittest.main()
