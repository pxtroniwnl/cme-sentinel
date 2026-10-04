from __future__ import annotations

import hashlib
import json
from datetime import datetime
from typing import Any
from urllib.parse import urlparse

try:
    import redis  # type: ignore
except Exception:  # pragma: no cover
    redis = None


def _stable_key(namespace: str, payload: dict[str, Any]) -> str:
    s = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    h = hashlib.sha256(s.encode("utf-8")).hexdigest()[:16]
    return f"cme:{namespace}:{h}"


def _parse_redis_url(url: str) -> dict[str, Any]:
    p = urlparse(url)
    db = int(p.path.lstrip("/")) if p.path and p.path != "/" else 0
    return {
        "host": p.hostname or "localhost",
        "port": p.port or 6379,
        "db": db,
        "password": p.password,
        "decode_responses": True,
    }


class RedisCache:
    def __init__(self, url: str | None = None, ttl_seconds: int = 3600):
        self.url = url
        self.ttl_seconds = ttl_seconds
        self._client = None
        if redis is not None and url:
            try:
                self._client = redis.Redis(**_parse_redis_url(url))
                self._client.ping()
            except Exception:
                self._client = None

    @property
    def available(self) -> bool:
        return self._client is not None

    def get(self, namespace: str, payload: dict[str, Any]) -> Any | None:
        if not self.available:
            return None
        try:
            k = _stable_key(namespace, payload)
            data = self._client.get(k)  # type: ignore
            if data is None:
                return None
            return json.loads(data)
        except Exception:
            return None

    def set(self, namespace: str, payload: dict[str, Any], value: Any) -> None:
        if not self.available:
            return None
        try:
            k = _stable_key(namespace, payload)
            self._client.set(k, json.dumps(value, default=_json_default), ex=self.ttl_seconds)  # type: ignore
        except Exception:
            return None


def _json_default(obj: Any) -> str:
    if isinstance(obj, datetime):
        if obj.tzinfo is None:
            return obj.replace(tzinfo=__import__("datetime").timezone.utc).isoformat().replace("+00:00", "Z")
        return obj.astimezone(__import__("datetime").timezone.utc).isoformat().replace("+00:00", "Z")
    return str(obj)


__all__ = ["RedisCache", "_stable_key"]
