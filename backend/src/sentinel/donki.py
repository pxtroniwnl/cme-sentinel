from __future__ import annotations

from sentinel.hazard import first_analysis
from sentinel.spaceweather import _iso, _parse

NOTE_MAX = 200


def _ts(value) -> str | None:
    try:
        return _iso(_parse(value)) if value else None
    except (ValueError, TypeError, AttributeError):
        return None


def _num(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _linked(event: dict) -> list[str]:
    return [e["activityID"] for e in (event.get("linkedEvents") or [])
            if isinstance(e, dict) and isinstance(e.get("activityID"), str)]


def _analysis(cme: dict) -> dict:
    analyses = [a for a in (cme.get("cmeAnalyses") or []) if isinstance(a, dict)]
    best = next((a for a in analyses if a.get("isMostAccurate")), None)
    return best or next((a for a in reversed(analyses) if _num(a.get("speed")) is not None), {})


def _note(text) -> str | None:
    if not isinstance(text, str) or not text.strip():
        return None
    text = " ".join(text.split())
    return text if len(text) <= NOTE_MAX else text[:NOTE_MAX - 1].rstrip() + "…"


def _first(cme: dict) -> dict | None:
    a = first_analysis(cme)
    if a is None:
        return None
    return {"submitted": _ts(a.get("submissionTime")), "speed": _num(a.get("speed")),
            "half_angle": _num(a.get("halfAngle")), "lon": _num(a.get("longitude"))}


def normalize_cmes(raw: list) -> list[dict]:
    out = []
    for c in raw:
        if not isinstance(c, dict) or not isinstance(c.get("activityID"), str):
            continue
        a = _analysis(c)
        enlil = [e for e in (a.get("enlilList") or []) if isinstance(e, dict)]
        runs = sorted(((_ts(e.get("modelCompletionTime")) or "", _ts(e.get("estimatedShockArrivalTime")))
                       for e in enlil), key=lambda r: r[0])
        arrivals = [arrival for _, arrival in runs if arrival]
        out.append({
            "id": c["activityID"],
            "start": _ts(c.get("startTime")),
            "t21_5": _ts(a.get("time21_5")),
            "lat": _num(a.get("latitude")),
            "lon": _num(a.get("longitude")),
            "half_angle": _num(a.get("halfAngle")),
            "speed": _num(a.get("speed")),
            "type": a.get("type") if isinstance(a.get("type"), str) else None,
            "earth_directed": bool(arrivals) or any(e.get("isEarthGB") is True for e in enlil),
            "earth_arrival": arrivals[-1] if arrivals else None,
            "linked": _linked(c),
            "note": _note(c.get("note")),
            "first": _first(c),
        })
    return out


def normalize_storms(raw: list) -> list[dict]:
    out = []
    for g in raw:
        if not isinstance(g, dict) or not isinstance(g.get("gstID"), str):
            continue
        kps = [_num(k.get("kpIndex")) for k in (g.get("allKpIndex") or []) if isinstance(k, dict)]
        out.append({
            "id": g["gstID"],
            "start": _ts(g.get("startTime")),
            "kp_max": max((k for k in kps if k is not None), default=None),
            "linked": _linked(g),
        })
    return out
