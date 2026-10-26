from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from sentinel.catalog import build_catalog
from sentinel.http import SourceError, get_json, get_text
from sentinel.spaceweather import (
    _iso, _parse, aggregate_wind, build_spaceweather, kp_series, protons10_series,
)

GP_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json"
SATCAT_URL = "https://celestrak.org/pub/satcat.csv"
SWPC = {
    "swpc_wind": "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json",
    "swpc_mag": "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json",
    "swpc_kp": "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
    "swpc_protons": "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json",
}


def default_fetch(url: str):
    return get_text(url) if url.endswith(".csv") else get_json(url)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _status(now, ok, latest=None, error=None) -> dict:
    return {"ok": ok, "fetched_at": _iso(now), "latest_sample": latest, "error": error}


def _newest(rows, key) -> str | None:
    times = [_parse(r[key]) for r in rows]
    return _iso(max(times)) if times else None


CHECKS = {
    "swpc_wind": lambda rows: aggregate_wind(rows, []),
    "swpc_mag": lambda rows: aggregate_wind([], rows),
    "swpc_kp": kp_series,
    "swpc_protons": protons10_series,
}


def write_catalog(out_dir: Path, fetch: Callable[[str], object] = default_fetch,
                  now: Callable[[], datetime] = utcnow) -> dict:
    omms = fetch(GP_URL)
    objects = build_catalog(omms, fetch(SATCAT_URL))
    t = now()
    result = {
        "generated_at": _iso(t),
        "source": _status(t, True, min(_newest([o["omm"] for o in objects], "EPOCH") or _iso(t), _iso(t))),
        "objects": objects,
    }
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp = out_dir / "catalog.json.tmp"
    tmp.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, out_dir / "catalog.json")
    return result


def spaceweather_payload(fetch: Callable[[str], object] = default_fetch,
                         now: Callable[[], datetime] = utcnow) -> dict:
    t = now()
    data, sources = {}, {}
    for name, url in SWPC.items():
        try:
            rows = fetch(url)
            if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
                raise SourceError(f"{url}: respuesta no es una lista de objetos")
            live = [r for r in rows if r.get("active")] if name in ("swpc_wind", "swpc_mag") else rows
            latest = _newest(live, "time_tag")
            CHECKS[name](rows)
            data[name] = rows
            sources[name] = _status(t, True, latest)
        except (SourceError, ValueError, TypeError, KeyError) as e:
            data[name] = []
            sources[name] = _status(t, False, error=str(e))
    out = build_spaceweather(data["swpc_wind"], data["swpc_mag"], data["swpc_kp"], data["swpc_protons"])
    out["generated_at"] = _iso(t)
    out["sources"] = sources
    return out
