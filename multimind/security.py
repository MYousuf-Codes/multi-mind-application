"""Shared API hardening: CORS, request limits, and best-effort rate limiting.

The limiter below is process-local. Vercel may run several isolated instances,
so it is deliberately described as a best-effort abuse safeguard rather than a
global quota. A shared store (for example Redis/Upstash) can be wired in by
replacing ``SlidingWindowLimiter`` without changing the routes.
"""

from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import allowed_origins, max_request_bytes, rate_limit_per_minute

WINDOW_SECONDS = 60


class SlidingWindowLimiter:
    """Small in-memory sliding-window limiter keyed by client identifier."""

    def __init__(self, limit: int, window_seconds: int = WINDOW_SECONDS) -> None:
        self.limit = max(1, limit)
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.limit:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])))
                return False, retry_after
            bucket.append(now)
            # Opportunistically drop empty buckets to keep memory bounded.
            if len(self._hits) > 5000:
                for stale_key in [k for k, v in self._hits.items() if not v]:
                    self._hits.pop(stale_key, None)
            return True, 0


def client_identifier(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real_ip = request.headers.get("x-real-ip", "")
    if real_ip:
        return real_ip.strip()
    return request.client.host if request.client else "unknown"


def apply_security(app: FastAPI) -> None:
    """Attach CORS, body-size limits, rate limiting, and safe headers."""

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins(),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
        max_age=600,
    )

    limiter = SlidingWindowLimiter(rate_limit_per_minute())
    body_limit = max_request_bytes()

    @app.middleware("http")
    async def security_guard(request: Request, call_next):
        if request.method == "POST":
            content_length = request.headers.get("content-length")
            if content_length and content_length.isdigit():
                if int(content_length) > body_limit:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "Request body is too large."},
                    )

            allowed, retry_after = limiter.allow(client_identifier(request))
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": "Too many requests. Please wait a moment and try again."
                    },
                    headers={"Retry-After": str(retry_after)},
                )

        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        return response
