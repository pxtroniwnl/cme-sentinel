from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

try:
    import redis  # type: ignore[import-untyped]
except ImportError:  # pragma: no cover - redis is an optional dependency
    redis = None  # type: ignore[assignment]

__all__ = ["RedisCache", "stable_key"]


def stable_key(namespace: str, payload: dict[str, Any]) -> str:
    """Deterministic cache key.

    `sort_keys` matters: without it, the same query built with the arguments in
    a different order would produce a different key and the cache would never
    hit.
    """
    payload_json = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha256(payload_json.encode("utf-8")).hexdigest()[:16]
    return f"cme:{namespace}:{digest}"


def _json_default(value: Any) -> str:
    if isinstance(value, datetime):
        stamp = value if value.tzinfo else value.replace(tzinfo=UTC)
        return stamp.astimezone(UTC).isoformat().replace("+00:00", "Z")
    if isinstance(value, Path):
        return str(value)
    return str(value)


def parse_redis_url(url: str) -> dict[str, Any]:
    parsed = urlparse(url)
    database = int(parsed.path.lstrip("/")) if parsed.path.strip("/") else 0
    return {
        "host": parsed.hostname or "localhost",
        "port": parsed.port or 6379,
        "db": database,
        "password": parsed.password,
        "decode_responses": True,
    }


class RedisCache:
    """Best-effort JSON cache.

    Every method is a no-op when Redis is unreachable: the API must keep
    serving Parquet data instead of failing, so cache problems are reported
    through `available`, never raised.
    """

    def __init__(self, url: str | None = None, ttl_seconds: int = 3600) -> None:
        self.url = url
        self.ttl_seconds = ttl_seconds
        self._client: Any = None
        if redis is None or not url:
            return
        try:
            self._client = redis.Redis(**parse_redis_url(url))
            self._client.ping()
        except Exception:  # noqa: BLE001 - any connection problem means "no cache"
            self._client = None

    @property
    def available(self) -> bool:
        return self._client is not None

    def get(self, namespace: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        if not self.available:
            return None
        try:
            raw = self._client.get(stable_key(namespace, payload))
            if raw is None:
                return None
            decoded = json.loads(raw)
            return decoded if isinstance(decoded, dict) else None
        except Exception:  # noqa: BLE001
            return None

    def set(self, namespace: str, payload: dict[str, Any], value: dict[str, Any]) -> bool:
        if not self.available:
            return False
        try:
            self._client.set(
                stable_key(namespace, payload),
                json.dumps(value, default=_json_default),
                ex=self.ttl_seconds,
            )
            return True
        except Exception:  # noqa: BLE001
            return False
