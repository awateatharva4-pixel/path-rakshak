"""Pure-stdlib, client-agnostic global rate limiter and solve concurrency guard.

Guarantees zero client identifiers stored, hashed, or logged (0B PII).
Limits are applied globally per route class to protect small single-instance
deployments from runaway request loops and concurrent heavy solves.
"""
from __future__ import annotations

import math
import os
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

DEFAULT_ROUTE_POLICIES: dict[str, tuple[float, float]] = {
    "read": (120.0, 240.0),
    "heavy_solve": (10.0, 30.0),
    "quorum_write": (15.0, 30.0),
    "assistant": (0.25, 12.0),
    "assistant_tts": (0.2, 8.0),
}
_DISABLED_VALUES: frozenset[str] = frozenset({"0", "false", "no", "off"})


def _read_enabled_env() -> bool:
    raw = os.getenv("PR_RATE_LIMIT_ENABLED", "1").strip().lower()
    return raw not in _DISABLED_VALUES


def _read_max_concurrent_solves_env() -> int:
    raw = os.getenv("PR_MAX_CONCURRENT_SOLVES", "2").strip()
    try:
        parsed = int(raw)
    except ValueError:
        return 2
    return max(1, parsed)


@dataclass
class _TokenBucket:
    rate_per_sec: float
    capacity: float
    tokens: float
    last_refill: float

    def take(self, now: float) -> int | None:
        elapsed = now - self.last_refill
        if elapsed > 0.0:
            self.tokens = min(self.capacity, self.tokens + elapsed * self.rate_per_sec)
            self.last_refill = now
        if self.tokens >= 1.0:
            self.tokens -= 1.0
            return None
        deficit = 1.0 - self.tokens
        wait_seconds = deficit / self.rate_per_sec if self.rate_per_sec > 0.0 else 1.0
        return max(1, math.ceil(wait_seconds))

    def refill_full(self, now: float) -> None:
        self.tokens = self.capacity
        self.last_refill = now


class RouteRateLimiter:
    """Thread-safe global per-route-class token bucket and solve semaphore.

    Completely client-agnostic: zero client identifiers are read, stored, or logged.
    """

    def __init__(self, policies: dict[str, tuple[float, float]] | None = None) -> None:
        self._lock = threading.Lock()
        self._policies: dict[str, tuple[float, float]] = dict(
            policies if policies is not None else DEFAULT_ROUTE_POLICIES
        )
        if "read" not in self._policies:
            self._policies["read"] = DEFAULT_ROUTE_POLICIES["read"]
        now = time.monotonic()
        self._buckets: dict[str, _TokenBucket] = {
            name: _TokenBucket(rate_per_sec=rate, capacity=burst, tokens=burst, last_refill=now)
            for name, (rate, burst) in self._policies.items()
        }
        self._max_concurrent_solves: int = _read_max_concurrent_solves_env()
        self._solve_sem: threading.Semaphore = threading.Semaphore(self._max_concurrent_solves)

    @property
    def max_concurrent_solves(self) -> int:
        with self._lock:
            return self._max_concurrent_solves

    def check_rate(self, route_class: str) -> int | None:
        """Consume one token for ``route_class``; return ``None`` if allowed else retry-after seconds."""
        if not _read_enabled_env():
            return None
        now = time.monotonic()
        with self._lock:
            bucket = self._buckets.get(route_class)
            if bucket is None:
                bucket = self._buckets["read"]
            return bucket.take(now)

    @contextmanager
    def solve_slot(self, timeout: float = 0.5) -> Iterator[bool]:
        """Acquire a bounded solve concurrency slot; yields True if acquired else False."""
        with self._lock:
            sem = self._solve_sem
        wait_timeout = max(0.0, float(timeout))
        acquired = sem.acquire(blocking=True, timeout=wait_timeout)
        try:
            yield acquired
        finally:
            if acquired:
                sem.release()

    def reset(self) -> None:
        """Reset all token buckets to full capacity and rebuild the solve semaphore from env."""
        now = time.monotonic()
        max_solves = _read_max_concurrent_solves_env()
        with self._lock:
            for bucket in self._buckets.values():
                bucket.refill_full(now)
            self._max_concurrent_solves = max_solves
            self._solve_sem = threading.Semaphore(max_solves)


_SINGLETON_LOCK = threading.Lock()
_LIMITER: RouteRateLimiter | None = None


def get_limiter() -> RouteRateLimiter:
    """Return the process-wide singleton ``RouteRateLimiter``."""
    global _LIMITER
    if _LIMITER is None:
        with _SINGLETON_LOCK:
            if _LIMITER is None:
                _LIMITER = RouteRateLimiter()
    return _LIMITER
