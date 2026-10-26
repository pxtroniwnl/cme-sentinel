import http.client
import json
import urllib.request


class SourceError(Exception):
    pass


def _get(url, timeout):
    req = urllib.request.Request(url, headers={"User-Agent": "cme-sentinel/0.1"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            if r.status != 200:
                raise SourceError(f"{url}: status {r.status}")
            return r.read()
    except (OSError, http.client.HTTPException) as e:
        raise SourceError(f"{url}: {e}") from e


def get_text(url: str, timeout: float = 60) -> str:
    return _get(url, timeout).decode("utf-8")


def get_json(url: str, timeout: float = 60):
    try:
        return json.loads(_get(url, timeout))
    except ValueError as e:
        raise SourceError(f"{url}: respuesta no es JSON") from e
