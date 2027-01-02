from __future__ import annotations

import json
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sentinel.http import SourceError, get_json
from sentinel.spaceweather import _iso, _parse

AU_KM = 1.495978707e8
E2_THRESHOLD = 1e8
TARGETS = ("protons", "electrons", "kp5")
DRIFT_FACTOR = 2.0
DRIFT_MIN_N = 100
DRIFT_MIN_POSITIVES = 5
SWPC = "https://services.swpc.noaa.gov/"
FEEDS = {
    "kp": SWPC + "products/noaa-planetary-k-index.json",
    "flares": SWPC + "json/goes/primary/xray-flares-7-day.json",
    "electrons": SWPC + "json/goes/primary/integral-electrons-7-day.json",
    "protons": SWPC + "json/goes/primary/integral-protons-7-day.json",
}


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def first_analysis(cme: dict) -> dict | None:
    rows = [a for a in cme.get("cmeAnalyses") or []
            if isinstance(a, dict) and _num(a.get("speed")) is not None and a.get("submissionTime")]
    return min(rows, key=lambda a: _parse(a["submissionTime"])) if rows else None


def _day(dt: datetime) -> date:
    return dt.astimezone(timezone.utc).date()


def e2_fluence_day(electron_rows: list, day: date):
    vals = [_num(r.get("flux")) for r in electron_rows
            if r.get("energy") == ">=2 MeV" and _day(_parse(r["time_tag"])) == day]
    vals = [v for v in vals if v is not None and v >= 0]
    return sum(vals) / len(vals) * 86400 if len(vals) > 0.25 * 288 else None


def fetch_feeds(fetch=get_json) -> dict:
    return {name: fetch(url) for name, url in FEEDS.items()}


def fetch_cmes(start: date, end: date, fetch=None) -> list:
    return fetch_donki("CME", start, end, fetch)


def fetch_donki(kind: str, start: date, end: date, fetch=None) -> list:
    from sentinel.build import DONKI_FALLBACK, DONKI_PRIMARY, donki_fetch
    fetch = fetch or donki_fetch
    key = os.environ.get("NASA_API_KEY") or "DEMO_KEY"
    errors = []
    for tpl in (DONKI_PRIMARY, DONKI_FALLBACK):
        url = tpl.format(kind=kind, start=start.isoformat(), end=end.isoformat(), key=key)
        try:
            rows = fetch(url)
            if isinstance(rows, list):
                return rows
            errors.append(f"{url}: respuesta no es una lista")
        except SourceError as e:
            errors.append(str(e))
    raise SourceError("; ".join(errors).replace(key, "***"))


def read_jsonl(path: Path) -> list[dict]:
    path = Path(path)
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def append_jsonl(path: Path, rows: list[dict]) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a") as f:
        for r in rows:
            f.write(json.dumps(r, sort_keys=True) + "\n")


def observe(feeds: dict, today: date) -> list[dict]:
    days: dict[date, dict] = {}

    def slot(day):
        return days.setdefault(day, {"day": day.isoformat(), "kp": [None] * 8, "p10_hourly_max": [None] * 24,
                                     "e2_fluence": None})

    for r in feeds.get("kp") or []:
        t, v = _parse(r["time_tag"]), _num(r.get("Kp"))
        if v is not None and _day(t) < today:
            slot(_day(t))["kp"][t.hour // 3] = v
    for r in feeds.get("protons") or []:
        t, v = _parse(r["time_tag"]), _num(r.get("flux"))
        if r.get("energy") == ">=10 MeV" and v is not None and v >= 0 and _day(t) < today:
            h = slot(_day(t))["p10_hourly_max"]
            h[t.hour] = v if h[t.hour] is None else max(h[t.hour], v)
    for d in {_day(_parse(r["time_tag"])) for r in feeds.get("electrons") or []}:
        if d < today:
            slot(d)["e2_fluence"] = e2_fluence_day(feeds["electrons"], d)
    return [days[d] for d in sorted(days)]


def merge_observations(old: list[dict], new: list[dict]) -> list[dict]:
    by_day = {r["day"]: r for r in old}
    for r in new:
        prev = by_day.get(r["day"])
        if prev is None:
            by_day[r["day"]] = r
            continue
        merged = dict(prev)
        for key in ("kp", "p10_hourly_max"):
            merged[key] = [b if b is not None else a for a, b in zip(prev[key], r[key])]
        if r.get("e2_fluence") is not None:
            merged["e2_fluence"] = r["e2_fluence"]
        by_day[r["day"]] = merged
    return [by_day[d] for d in sorted(by_day)]


def _series(obs: dict, key: str, step_h: int) -> list[tuple[datetime, float | None]]:
    out = []
    for day, r in obs.items():
        base = datetime.combine(day, datetime.min.time(), timezone.utc)
        out += [(base + timedelta(hours=i * step_h), v) for i, v in enumerate(r[key])]
    return out


def _window_max(series, a: datetime, b: datetime, span_h: int):
    vals = [(v) for t, v in series if t < b and t + timedelta(hours=span_h) > a]
    if not vals or any(v is None for v in vals):
        return None
    return max(vals)


def transit_hours(speed: float | None) -> float:
    return 72.0 if not speed else min(96.0, max(36.0, AU_KM / speed / 3600))


def window_end(inputs: dict) -> datetime:
    t0 = _parse(inputs["t0"])
    tt = transit_hours(inputs["speed"])
    day0 = datetime.combine(_day(t0), datetime.min.time(), timezone.utc)
    return max(t0 + timedelta(hours=72), t0 + timedelta(hours=tt + 24), day0 + timedelta(days=6))


def _strength(inputs: dict) -> float:
    return inputs.get("flux") or inputs.get("speed") or 0.0


def sep24_outcome(inputs: dict, p10: list[tuple[datetime, float | None]], rivals: list[dict]) -> float | None:
    """Same rule as the training label: an event counts only for the strongest source in the 24 h before its onset."""
    t0, day = _parse(inputs["t0"]), timedelta(hours=24)
    current = _window_max(p10, t0, t0 + timedelta(seconds=1), 1)
    if current is None or current >= 10 or _window_max(p10, t0, t0 + day, 1) is None:
        return None
    onsets = [t for (_, a), (t, b) in zip(p10, p10[1:]) if b is not None and b >= 10 and (a is None or a < 10)]
    for onset in (t for t in onsets if t0 < t <= t0 + day):
        near = [r for r in rivals if onset - day <= _parse(r["t0"]) < onset]
        best = max(sorted([inputs, *near], key=lambda r: _parse(r["t0"])), key=_strength)
        if _parse(best["t0"]) == t0 and _strength(best) == _strength(inputs):
            return 1.0
    return 0.0


def outcomes(inputs: dict, observations: list[dict], rivals: list[dict] = ()) -> dict:
    obs = {date.fromisoformat(r["day"]): r for r in observations}
    t0 = _parse(inputs["t0"])
    kp = _series(obs, "kp", 3)
    p10 = _series(obs, "p10_hourly_max", 1)
    out = {}
    before = _window_max(p10, t0 - timedelta(hours=48), t0, 1)
    after = _window_max(p10, t0, t0 + timedelta(hours=72), 1)
    out["protons"] = None if before is None or after is None or before >= 10 else float(after >= 10)
    out["sep24"] = sep24_outcome(inputs, p10, rivals)
    d0 = _day(t0)
    yesterday = (obs.get(d0 - timedelta(days=1)) or {}).get("e2_fluence")
    window = [(obs.get(d0 + timedelta(days=k)) or {}).get("e2_fluence") for k in range(2, 6)]
    known = [v for v in window if v is not None]
    if (yesterday is not None and yesterday >= E2_THRESHOLD) or len(known) < 3:
        out["electrons"] = None
    else:
        out["electrons"] = float(any(v >= E2_THRESHOLD for v in known))
    tt = transit_hours(inputs["speed"])
    prev = _window_max(kp, t0 - timedelta(hours=24), t0, 3)
    fut = _window_max(kp, t0 + timedelta(hours=tt - 24), t0 + timedelta(hours=tt + 24), 3)
    out["kp5"] = None if prev is None or fut is None or prev >= 5 else float(fut >= 5)
    vals = [out[t] for t in TARGETS]
    out["any"] = None if any(v is None for v in vals) else max(vals)
    return out


def score(predictions: list[dict], observations: list[dict], done: set, now: datetime) -> list[dict]:
    out = []
    sources: dict[str, list[dict]] = {}
    for p in predictions:
        sources.setdefault(p["model_version"], []).append(p["inputs"])
    for p in predictions:
        key = (p["id"], p["model_version"])
        if key in done or window_end(p["inputs"]) > now:
            continue
        out.append({"id": p["id"], "model_version": p["model_version"], "scored_at": _iso(now),
                    "p": p["p"], "observed": outcomes(p["inputs"], observations, sources[p["model_version"]])})
        done.add(key)
    return out


def average_precision(y: list[float], p: list[float]) -> float | None:
    pos = sum(y)
    if pos == 0:
        return None
    hits, ap = 0, 0.0
    for k, (_, yi) in enumerate(sorted(zip(p, y), key=lambda r: -r[0]), start=1):
        if yi:
            hits += 1
            ap += hits / k
    return ap / pos


def drift(mean_p: float, rate: float, n: int, positives: int) -> dict:
    """Calibration-in-the-large: flags when the mean forecast is off the observed rate by more than DRIFT_FACTOR."""
    ratio = mean_p / rate if rate > 0 else None
    enough = n >= DRIFT_MIN_N and positives >= DRIFT_MIN_POSITIVES
    off = ratio is not None and not 1 / DRIFT_FACTOR <= ratio <= DRIFT_FACTOR
    return {"calibration_ratio": None if ratio is None else round(ratio, 3), "drift": bool(enough and off)}


def metrics(scored: list[dict]) -> dict:
    out = {}
    for target in (*TARGETS, "any", "sep24"):
        pairs = [(r["p"][target], r["observed"][target]) for r in scored
                 if r["observed"].get(target) is not None and target in r["p"]]
        if not pairs:
            out[target] = {"n": 0}
            continue
        p, y = [a for a, _ in pairs], [b for _, b in pairs]
        rate = sum(y) / len(y)
        brier = sum((a - b) ** 2 for a, b in pairs) / len(pairs)
        clim = sum((rate - b) ** 2 for b in y) / len(y)
        out[target] = {"n": len(pairs), "positives": int(sum(y)), "brier": round(brier, 5),
                       "bss": round(1 - brier / clim, 4) if clim > 0 else None,
                       "pr_auc": None if (ap := average_precision(y, p)) is None else round(ap, 4),
                       "mean_p": round(sum(p) / len(p), 4), **drift(sum(p) / len(p), rate, len(pairs), int(sum(y)))}
    return out
