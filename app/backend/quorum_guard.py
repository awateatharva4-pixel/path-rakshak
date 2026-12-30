"""Path Rakshak (SC-1) zero-PII, RAM-only ephemeral 5-confirm quorum guard."""
from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
import re
import secrets
import threading
import time
from typing import Any, Optional
import unicodedata

from app.backend.config import (
    ALLOW_DEMO_BURST,
    DEFAULT_QUORUM_THRESHOLD,
    MAX_TRACKED_FAULTS_PER_CITY,
    MAX_TRACKED_NONCES_PER_FAULT,
)


class FaultCapacityError(RuntimeError):
    """Raised when a city exceeds MAX_TRACKED_FAULTS_PER_CITY tracked fault records."""

_PROCESS_SALT = secrets.token_bytes(16)

_TLD_SET = frozenset({"com", "org", "net", "in", "edu", "gov", "io", "co", "ai", "tech"})
_KNOWN_MAIL_DOMAIN_SET = frozenset(
    {
        "gmail",
        "yahoo",
        "outlook",
        "hotmail",
        "proton",
        "protonmail",
        "icloud",
        "rediffmail",
        "live",
        "msn",
        "ymail",
        "gmx",
        "aol",
        "zoho",
    }
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")
_EMAIL_RE = re.compile(
    r"[\w+-]+(?:\s*\.\s*[\w+-]+)*\s*@\s*[\w-]+(?:\s*\.\s*[\w-]+)+",
    re.IGNORECASE,
)
_AT_SPLIT_RE = re.compile(r"(\[at\]|\(at\)|\{at\}|\bat\b)", re.IGNORECASE)
_DOT_SPLIT_RE = re.compile(r"(\[dot\]|\(dot\)|\{dot\}|\s+dot\s+|\.)", re.IGNORECASE)
_WS_RE = re.compile(r"\s+")
_ENDS_IDENT_RE = re.compile(r"[\w+-]$")
_LEAD_LABEL_RE = re.compile(r"[\w-]+")
_DOMAIN_LABEL_RE = re.compile(r"[\w-]+")
_DOTTED_LOCAL_END_RE = re.compile(
    r"[\w+-]+(?:\s*(?:\[dot\]|\(dot\)|\{dot\}|\.)\s*|\s+dot\s+)[\w+-]+$",
    re.IGNORECASE,
)
_PHONE_CANDIDATE_RE = re.compile(r"(?:\+?[\d(][\d\s()./_,:+\-\u2010-\u2015\u2212]{7,}\d)")
_DIGIT_WORD = r"(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)"
_SPELLED_PHONE_RE = re.compile(
    rf"\b{_DIGIT_WORD}(?:[\s,./_\-\u2010-\u2015\u2212]+{_DIGIT_WORD}){{6,}}\b",
    re.IGNORECASE,
)


def _contains_obfuscated_email(text: str) -> bool:
    """Linear-time detector for obfuscated email patterns without nested-quantifier backtracking."""
    for match in _AT_SPLIT_RE.finditer(text):
        token = match.group(1)
        is_bracketed_at = token[0] in "[({"
        left = text[: match.start()].rstrip()
        if not left or not _ENDS_IDENT_RE.search(left):
            continue
        right = text[match.end() :].lstrip()
        dm = _DOT_SPLIT_RE.search(right)
        if dm is None:
            continue

        raw_label = right[: dm.start()].strip()
        if not raw_label:
            continue
        dot_tok = dm.group(1)
        dot_is_obf = dot_tok != "."
        after_dot = right[dm.end() :].lstrip()
        nm = _LEAD_LABEL_RE.match(after_dot)
        if nm is None:
            continue
        next_tok = nm.group(0).lower()
        collapsed_label = _WS_RE.sub("", raw_label).lower()
        valid_single_label = _DOMAIN_LABEL_RE.fullmatch(raw_label) is not None

        if is_bracketed_at:
            if valid_single_label or collapsed_label in _KNOWN_MAIL_DOMAIN_SET:
                return True
            continue

        if collapsed_label in _KNOWN_MAIL_DOMAIN_SET and next_tok in _TLD_SET:
            return True
        if dot_is_obf and valid_single_label and next_tok in _TLD_SET:
            return True
        if valid_single_label and _DOTTED_LOCAL_END_RE.search(left):
            if next_tok in _TLD_SET:
                return True
            tail = after_dot[nm.end() :].lstrip()
            for _ in range(3):
                tm = _DOT_SPLIT_RE.match(tail)
                if tm is None:
                    break
                tail = tail[tm.end() :].lstrip()
                lm = _LEAD_LABEL_RE.match(tail)
                if lm is None:
                    break
                if lm.group(0).lower() in _TLD_SET:
                    return True
                tail = tail[lm.end() :].lstrip()
    return False


def _hash_nonce(nonce: str) -> str:
    """One-way per-process salted hash so raw client nonces are never retained."""
    return hashlib.sha256(_PROCESS_SALT + nonce.encode("utf-8")).hexdigest()[:16]


def scrub_or_reject_pii(note: Optional[str]) -> Optional[str]:
    """Validate note for email/phone PII (raising ValueError) and return a <=80-char synthetic tag."""
    if note is None:
        return None
    normalized = unicodedata.normalize("NFKC", note)
    # Strip invisible/format/zero-width chars before matching so bypasses collapse.
    compact = "".join(ch for ch in normalized if unicodedata.category(ch) != "Cf")
    if not _CONTROL_CHARS_RE.sub(" ", compact).strip():
        return None

    if ("@" in compact and _EMAIL_RE.search(compact)) or _contains_obfuscated_email(compact):
        raise ValueError("PII rejected: email address detected in note")

    for match in _PHONE_CANDIDATE_RE.finditer(compact):
        digit_count = sum(1 for ch in match.group(0) if ch.isdigit())
        if digit_count >= 10:
            raise ValueError("PII rejected: phone number detected in note")

    if _SPELLED_PHONE_RE.search(compact):
        raise ValueError("PII rejected: spelled-out phone number detected in note")

    cleaned = _CONTROL_CHARS_RE.sub(" ", compact).strip()
    cleaned = cleaned[:80].rstrip()
    return cleaned or None


@dataclass
class FaultRecord:
    """In-memory ephemeral fault entry (zero disk writes, hashed nonces only)."""

    city_id: str
    corridor_id: str
    corridor_idx: int
    category: str
    nonces: set[str] = field(default_factory=set)
    raw_confirmations: int = 0
    notes: list[str] = field(default_factory=list)
    updated_at: float = 0.0
    display_name: str = ""
    quorum_threshold: int = DEFAULT_QUORUM_THRESHOLD
    _burst_seq: int = 0
    _seq: int = 0


class QuorumGuard:
    """Thread-safe RAM-only 5-confirm quorum gate with zero-PII enforcement."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._faults: dict[tuple[str, str], FaultRecord] = {}
        self._fault_version: dict[str, int] = {}
        self._topology_version: dict[str, int] = {}
        self._last_topology: dict[str, tuple[frozenset[int], frozenset[int], bool]] = {}
        self._gate_overridden: dict[str, bool] = {}
        self._seq: int = 0

    def get_topology_version(self, city_id: str) -> int:
        with self._lock:
            return self._topology_version.get(city_id, 0)

    def _bump_topology_if_changed_unlocked(
        self,
        city_id: str,
        blocked: frozenset[int],
        caution: frozenset[int],
        gate_overridden: bool,
    ) -> None:
        topo = (blocked, caution, gate_overridden)
        prev = self._last_topology.get(city_id, (frozenset(), frozenset(), False))
        if topo != prev:
            self._last_topology[city_id] = topo
            self._topology_version[city_id] = self._topology_version.get(city_id, 0) + 1

    @staticmethod
    def status_for_count(unique_count: int, threshold: int = DEFAULT_QUORUM_THRESHOLD) -> str:
        if unique_count <= 0:
            return "CLEAR"
        if unique_count == 1:
            return "UNVERIFIED_LOGGED"
        if unique_count < threshold:
            return "CAUTION"
        return "EDGE_BLOCK"

    def get_fault_version(self, city_id: str) -> int:
        with self._lock:
            return self._fault_version.get(city_id, 0)

    def is_gate_overridden(self, city_id: str) -> bool:
        with self._lock:
            return self._gate_overridden.get(city_id, False)

    def is_pristine(self, city_id: str) -> bool:
        with self._lock:
            if self._gate_overridden.get(city_id, False):
                return False
            return not any(cid == city_id for (cid, _) in self._faults)

    def _build_city_snapshot_unlocked(
        self, city_id: str, threshold: Optional[int] = None
    ) -> tuple[frozenset[int], frozenset[int], list[dict[str, Any]], dict[str, Any], bool]:
        blocked_idxs: set[int] = set()
        caution_idxs: set[int] = set()
        cards: list[dict[str, Any]] = []
        unverified_count = 0
        caution_count = 0
        blocked_count = 0

        city_records = [rec for (cid, _), rec in self._faults.items() if cid == city_id]
        city_records.sort(key=lambda r: (-len(r.nonces), -r.updated_at, r.corridor_id))

        for rec in city_records:
            unique_count = len(rec.nonces)
            eff_threshold = (
                rec.quorum_threshold
                if threshold is None
                else max(rec.quorum_threshold, threshold)
            )
            status = self.status_for_count(unique_count, threshold=eff_threshold)
            if status == "UNVERIFIED_LOGGED":
                unverified_count += 1
            elif status == "CAUTION":
                caution_count += 1
                caution_idxs.add(rec.corridor_idx)
            elif status == "EDGE_BLOCK":
                blocked_count += 1
                blocked_idxs.add(rec.corridor_idx)

            cards.append(
                {
                    "corridor_id": rec.corridor_id,
                    "display_name": rec.display_name or rec.corridor_id,
                    "category": rec.category,
                    "raw_confirmations": rec.raw_confirmations,
                    "unique_ephemeral_sessions": unique_count,
                    "quorum_threshold": eff_threshold,
                    "status": status,
                    "notes": list(rec.notes),
                    "updated_at": rec.updated_at,
                }
            )

        gate_overridden = self._gate_overridden.get(city_id, False)
        summary = {
            "total_tracked": len(cards),
            "unverified_count": unverified_count,
            "caution_count": caution_count,
            "blocked_count": blocked_count,
            "fault_version": self._fault_version.get(city_id, 0),
            "gate_overridden": gate_overridden,
            "pii_stored_bytes": 0,
        }
        return frozenset(blocked_idxs), frozenset(caution_idxs), cards, summary, gate_overridden

    def submit_fault(
        self,
        city_id: str,
        corridor_id: str,
        corridor_idx: int,
        display_name: str,
        category: str,
        ephemeral_nonce: str,
        note: Optional[str] = None,
        session_burst: int = 1,
        threshold: int = DEFAULT_QUORUM_THRESHOLD,
        is_dynamic_gate: bool = False,
    ) -> dict[str, Any]:
        """Record an ephemeral fault report after strict PII validation."""
        cleaned_note = scrub_or_reject_pii(note)
        if session_burst < 1:
            raise ValueError("session_burst must be >= 1")
        if session_burst > 1 and not ALLOW_DEMO_BURST:
            raise ValueError("session_burst > 1 is disabled when PR_ALLOW_DEMO_BURST=0")

        nonce_hash = _hash_nonce(ephemeral_nonce)
        key = (city_id, corridor_id)
        now = time.time()

        with self._lock:
            rec = self._faults.get(key)
            if rec is None:
                city_faults = [
                    (k, r) for k, r in self._faults.items() if k[0] == city_id
                ]
                if len(city_faults) >= MAX_TRACKED_FAULTS_PER_CITY:
                    unverified = [
                        (k, r) for k, r in city_faults if len(r.nonces) <= 1
                    ]
                    if unverified:
                        evict_key, _ = min(unverified, key=lambda pair: (pair[1]._seq, pair[0][1]))
                        del self._faults[evict_key]
                    else:
                        raise FaultCapacityError(
                            f"Fault capacity exceeded for city '{city_id}' "
                            f"(max {MAX_TRACKED_FAULTS_PER_CITY} tracked corridors)"
                        )
                rec = FaultRecord(
                    city_id=city_id,
                    corridor_id=corridor_id,
                    corridor_idx=corridor_idx,
                    category=category,
                    display_name=display_name,
                    quorum_threshold=threshold,
                    updated_at=now,
                )
                self._faults[key] = rec
            else:
                rec.corridor_idx = corridor_idx
                rec.category = category
                rec.display_name = display_name
                # Lock rec.quorum_threshold at creation to prevent downgrade attacks (e.g. 5 -> 2).

            eff_threshold = rec.quorum_threshold
            nonce_cap = max(eff_threshold, MAX_TRACKED_NONCES_PER_FAULT)

            if session_burst == 1:
                if len(rec.nonces) < nonce_cap or nonce_hash in rec.nonces:
                    rec.nonces.add(nonce_hash)
            else:
                remaining = max(0, nonce_cap - len(rec.nonces))
                add_count = min(session_burst, remaining)
                for _ in range(add_count):
                    rec.nonces.add(f"{nonce_hash}:b:{rec._burst_seq}")
                    rec._burst_seq += 1

            rec.raw_confirmations += session_burst
            if cleaned_note is not None and cleaned_note not in rec.notes:
                rec.notes.append(cleaned_note)
                if len(rec.notes) > 3:
                    rec.notes = rec.notes[-3:]
            rec.updated_at = now
            self._seq += 1
            rec._seq = self._seq

            new_version = self._fault_version.get(city_id, 0) + 1
            self._fault_version[city_id] = new_version
            # Do NOT set _gate_overridden here: unverified reports must not unblock
            # the severity-driven dynamic gate. Use reset_city(restore_auto_gate=False)
            # to explicitly override the auto gate.

            blocked, caution, cards, summary, gate_overridden = self._build_city_snapshot_unlocked(
                city_id, threshold=None
            )
            self._bump_topology_if_changed_unlocked(city_id, blocked, caution, gate_overridden)
            unique_count = len(rec.nonces)
            status = self.status_for_count(unique_count, threshold=eff_threshold)

            return {
                "corridor_id": rec.corridor_id,
                "display_name": rec.display_name or rec.corridor_id,
                "category": rec.category,
                "raw_confirmations": rec.raw_confirmations,
                "unique_ephemeral_sessions": unique_count,
                "quorum_threshold": eff_threshold,
                "status": status,
                "all_faults": cards,
                "summary": summary,
                "fault_version": new_version,
                "pii_stored_bytes": 0,
            }

    def get_city_fault_states(
        self, city_id: str, threshold: Optional[int] = None
    ) -> tuple[frozenset[int], frozenset[int], list[dict[str, Any]], dict[str, Any], bool]:
        with self._lock:
            return self._build_city_snapshot_unlocked(city_id, threshold=threshold)

    def reset_city(self, city_id: str, restore_auto_gate: bool = True) -> dict[str, Any]:
        with self._lock:
            stale_keys = [key for key in self._faults if key[0] == city_id]
            for key in stale_keys:
                del self._faults[key]
            self._gate_overridden[city_id] = not restore_auto_gate
            new_version = self._fault_version.get(city_id, 0) + 1
            self._fault_version[city_id] = new_version
            blocked, caution, cards, summary, gate_overridden = self._build_city_snapshot_unlocked(city_id)
            self._bump_topology_if_changed_unlocked(city_id, blocked, caution, gate_overridden)
            return {
                "status": "ok",
                "city_id": city_id,
                "all_faults": cards,
                "summary": summary,
                "fault_version": new_version,
                "pii_stored_bytes": 0,
            }
