from __future__ import annotations

import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

from sentinel import sep
from sentinel.catalog import build_catalog
from sentinel.donki import normalize_cmes, normalize_storms
from sentinel.http import SourceError, get_json, get_text
from sentinel.spaceweather import (
    _iso,
    _parse,
    aggregate_wind,
    build_spaceweather,
    kp_series,
    protons10_series,
)

XRAY_URL = "https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json"
GP_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json"
SATCAT_URL = "https://celestrak.org/pub/satcat.csv"
SWPC = {
    "swpc_wind": "https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json",
    "swpc_mag": "https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json",
    "swpc_kp": "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
    "swpc_protons": "https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json",
}


DONKI_PRIMARY = "https://ccmc.gsfc.nasa.gov/DONKI/WS/get/{kind}?startDate={start}&endDate={end}"
DONKI_FALLBACK = "https://api.nasa.gov/DONKI/{kind}?startDate={start}&endDate={end}&api_key={key}"
DONKI_FIRST = date(2010, 1, 1)
DONKI_MAX_DAYS = 31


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
    with ThreadPoolExecutor(len(SWPC) + 1) as ex:
        feeds = {name: ex.submit(fetch, url) for name, url in SWPC.items()}
        alert = ex.submit(flare_alert_payload, fetch, t)
    for name, url in SWPC.items():
        try:
            rows = feeds[name].result()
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
    out["flare_alert"], sources["swpc_xray"] = alert.result()
    out["sources"] = sources
    return out


def flare_alert_payload(fetch: Callable[[str], object], t: datetime) -> tuple[dict | None, dict]:
    try:
        rows = fetch(XRAY_URL)
        if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
            raise SourceError(f"{XRAY_URL}: respuesta no es una lista de objetos")
        day = t.date()
        donki, src = _donki(fetch, "FLR", sep.normalize_flares, (day - timedelta(days=2)).isoformat(), day.isoformat(), t)
        alert = sep.flare_alert(rows, donki if src["ok"] else [], sep.load_model(sep.FLARE_MODEL_PATH),
                                sep.load_model(sep.FLARE_LOC_MODEL_PATH), t)
        return alert, _status(t, True, _newest([r for r in rows if r.get("max_time")], "max_time"))
    except (SourceError, ValueError, TypeError, KeyError, AttributeError) as e:
        return None, _status(t, False, error=str(e))


def donki_fetch(url: str, timeout: float = 60):
    text = get_text(url, timeout)
    try:
        return json.loads(text) if text.strip() else []
    except ValueError as e:
        raise SourceError(f"{url}: respuesta no es JSON") from e


def check_window(start: str, end: str, today: date) -> tuple[date, date]:
    try:
        if not (re.fullmatch(r"\d{4}-\d{2}-\d{2}", start) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", end)):
            raise ValueError
        s, e = date.fromisoformat(start), date.fromisoformat(end)
    except (TypeError, ValueError):
        raise ValueError("start y end deben ser YYYY-MM-DD") from None
    if s < DONKI_FIRST:
        raise ValueError(f"start debe ser >= {DONKI_FIRST.isoformat()}")
    if s > today:
        raise ValueError("start no puede ser posterior a hoy (UTC)")
    if e < s:
        raise ValueError("end debe ser >= start")
    if (e - s).days > DONKI_MAX_DAYS:
        raise ValueError(f"la ventana no puede superar {DONKI_MAX_DAYS} días")
    return s, e


def _donki(fetch, kind, normalize, start, end, t):
    key = os.environ.get("NASA_API_KEY") or "DEMO_KEY"
    errors = []
    for tpl in (DONKI_PRIMARY, DONKI_FALLBACK):
        url = tpl.format(kind=kind, start=start, end=end, key=key)
        try:
            rows = fetch(url)
            if not isinstance(rows, list):
                raise SourceError(f"{url}: respuesta no es una lista")
            items = normalize(rows)
            starts = [i["start"] for i in items if i["start"]]
            return items, _status(t, True, max(starts, default=None))
        except (SourceError, ValueError, TypeError, KeyError, AttributeError) as e:
            errors.append(str(e).replace(key, "***"))
    return [], _status(t, False, error="; ".join(errors))


def cme_payload(fetch: Callable[[str], object], start: str, end: str,
                now: Callable[[], datetime] = utcnow) -> dict:
    t = now()
    s, e = check_window(start, end, t.date())
    with ThreadPoolExecutor(3) as ex:
        cmes = ex.submit(_donki, fetch, "CME", normalize_cmes, s.isoformat(), e.isoformat(), t)
        storms = ex.submit(_donki, fetch, "GST", normalize_storms, s.isoformat(), e.isoformat(), t)
        flares = ex.submit(_donki, fetch, "FLR", sep.normalize_flares, (s - timedelta(days=1)).isoformat(),
                           e.isoformat(), t)
        cmes, source = cmes.result()
        storms, storms_source = storms.result()
        flares, flares_source = flares.result()
    model = sep.load_model()
    for c in cmes:
        f = c["first"]
        c["sep_risk"] = sep.risk(sep.inputs(_parse(c["id"][:19] + "Z"), f["speed"], f["half_angle"], f["lon"],
                                            flares, model), model) if f and flares_source["ok"] else None
    return {
        "generated_at": _iso(t),
        "start": s.isoformat(),
        "end": e.isoformat(),
        "source": source,
        "cmes": cmes,
        "storms_source": storms_source,
        "storms": storms,
        "flares_source": flares_source,
    }
