from __future__ import annotations

import json
import math
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sentinel.http import SourceError, get_json
from sentinel.spaceweather import _iso, _parse

MODEL_PATH = Path(__file__).resolve().parents[2] / "data" / "models" / "hazard-v1.json"
AU_KM = 1.495978707e8
E2_THRESHOLD = 1e8
FLARE_FLOOR = -6.0
TARGETS = ("protons", "electrons", "kp5")
SWPC = "https://services.swpc.noaa.gov/"
FEEDS = {
    "kp": SWPC + "products/noaa-planetary-k-index.json",
    "f107": SWPC + "json/f107_cm_flux.json",
    "flares": SWPC + "json/goes/primary/xray-flares-7-day.json",
    "electrons": SWPC + "json/goes/primary/integral-electrons-7-day.json",
    "protons": SWPC + "json/goes/primary/integral-protons-7-day.json",
}


def load_model(path: Path = MODEL_PATH) -> dict:
    return json.loads(Path(path).read_text())


def _sigmoid(x: float) -> float:
    if x >= 0:
        return 1 / (1 + math.exp(-x))
    e = math.exp(x)
    return e / (1 + e)


def predict_target(features: dict, spec: dict, z_clip: float = 1e-9) -> float:
    lin = spec["intercept"]
    for name, med, mu, sd, c in zip(spec["features"], spec["medians"], spec["mean"], spec["scale"], spec["coef"]):
        v = features.get(name)
        if v is None or (isinstance(v, float) and math.isnan(v)):
            v = med
        lin += c * (v - mu) / sd
    p = min(max(_sigmoid(lin), z_clip), 1 - z_clip)
    z = math.log(p / (1 - p))
    return _sigmoid(spec["platt_coef"] * z + spec["platt_intercept"])


def predict(features: dict, model: dict) -> dict:
    clip = model.get("z_clip", 1e-9)
    out = {name: predict_target(features, spec, clip) for name, spec in model["targets"].items()}
    if "any" in out:
        out["any"] = max(out["any"], *(out[t] for t in TARGETS if t in out))
    return out


def _julian(dt: datetime) -> float:
    return dt.timestamp() / 86400 + 2440587.5


def b0_meeus(dt: datetime) -> float:
    jd = _julian(dt)
    t = (jd - 2451545.0) / 36525
    l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t ** 2
    m = math.radians(357.52911 + 35999.05029 * t - 0.0001537 * t ** 2)
    c = ((1.914602 - 0.004817 * t - 0.000014 * t ** 2) * math.sin(m) + (0.019993 - 0.000101 * t) * math.sin(2 * m)
         + 0.000289 * math.sin(3 * m))
    lam = math.radians(l0 + c - 0.00569 - 0.00478 * math.sin(math.radians(125.04 - 1934.136 * t)))
    k = math.radians(73.6667 + 1.3958333 * (jd - 2396758.0) / 36525)
    return math.degrees(math.asin(math.sin(lam - k) * math.sin(math.radians(7.25))))


def geometry(t0: datetime, lat, lon, half_angle) -> dict:
    wide = 1.0 if half_angle is not None and half_angle >= 60 else 0.0
    if lat is None or lon is None:
        return {"ang_tierra": None, "solapamiento": None, "ancha_60": wide}
    b0 = math.radians(b0_meeus(t0))
    la, lo = math.radians(lat), math.radians(lon)
    cos = math.sin(la) * math.sin(b0) + math.cos(la) * math.cos(b0) * math.cos(lo)
    ang = math.degrees(math.acos(min(1.0, max(-1.0, cos))))
    return {"ang_tierra": ang, "solapamiento": None if half_angle is None else half_angle - ang, "ancha_60": wide}


def features_from_inputs(inputs: dict) -> dict:
    t0 = _parse(inputs["t0"])
    out = {k: inputs.get(k) for k in ("speed", "half_angle", "lat", "lon", "kp_max_ayer", "f107_90d",
                                      "e2_log_ayer", "flare_auto")}
    out.update(geometry(t0, inputs.get("lat"), inputs.get("lon"), inputs.get("half_angle")))
    return out


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def first_analysis(cme: dict) -> dict | None:
    rows = [a for a in cme.get("cmeAnalyses") or []
            if isinstance(a, dict) and _num(a.get("speed")) is not None and a.get("submissionTime")]
    return min(rows, key=lambda a: _parse(a["submissionTime"])) if rows else None


def _day(dt: datetime) -> date:
    return dt.astimezone(timezone.utc).date()


def kp_max_day(kp_rows: list, day: date):
    vals = [_num(r.get("Kp")) for r in kp_rows if _day(_parse(r["time_tag"])) == day]
    vals = [v for v in vals if v is not None]
    return max(vals) if vals else None


def f107_90d(f107_rows: list, day: date):
    rows = [(_parse(r["time_tag"]), _num(r.get("ninety_day_mean"))) for r in f107_rows]
    rows = [(t, v) for t, v in rows if v is not None and _day(t) < day]
    return max(rows)[1] if rows else None


def flare_auto(flare_rows: list, t0: datetime) -> float:
    best = None
    for r in flare_rows:
        t, f = r.get("max_time"), _num(r.get("max_xrlong"))
        if t and f and f > 0 and t0 - timedelta(hours=3) <= _parse(t) <= t0:
            best = f if best is None else max(best, f)
    return FLARE_FLOOR if best is None else max(FLARE_FLOOR, math.log10(best))


def e2_fluence_day(electron_rows: list, day: date):
    vals = [_num(r.get("flux")) for r in electron_rows
            if r.get("energy") == ">=2 MeV" and _day(_parse(r["time_tag"])) == day]
    vals = [v for v in vals if v is not None and v >= 0]
    return sum(vals) / len(vals) * 86400 if len(vals) > 0.25 * 288 else None


def inputs_for_cme(cme: dict, feeds: dict) -> dict | None:
    a = first_analysis(cme)
    if a is None or not isinstance(cme.get("activityID"), str):
        return None
    t0 = _parse(cme["activityID"][:19] + "Z")
    yesterday = _day(t0) - timedelta(days=1)
    lat, lon = _num(a.get("latitude")), _num(a.get("longitude"))
    e2 = e2_fluence_day(feeds.get("electrons") or [], yesterday)
    return {
        "t0": _iso(t0),
        "speed": _num(a.get("speed")),
        "half_angle": _num(a.get("halfAngle")),
        "lat": lat if lat is not None and abs(lat) <= 90 else None,
        "lon": lon if lon is not None and abs(lon) <= 180 else None,
        "kp_max_ayer": kp_max_day(feeds.get("kp") or [], yesterday),
        "f107_90d": f107_90d(feeds.get("f107") or [], _day(t0)),
        "e2_log_ayer": math.log10(e2) if e2 else None,
        "flare_auto": flare_auto(feeds.get("flares") or [], t0),
        "analysis_submitted": _iso(_parse(a["submissionTime"])),
    }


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


def predict_cmes(cmes: list, feeds: dict, model: dict, now: datetime, seen: set) -> list[dict]:
    out = []
    for cme in sorted(cmes, key=lambda c: str(c.get("activityID"))):
        inputs = inputs_for_cme(cme, feeds)
        if inputs is None or (cme["activityID"], model["version"]) in seen:
            continue
        p = predict(features_from_inputs(inputs), model)
        out.append({"id": cme["activityID"], "model_version": model["version"], "predicted_at": _iso(now),
                    "inputs": inputs, "p": {k: round(v, 6) for k, v in p.items()}})
        seen.add((cme["activityID"], model["version"]))
    return out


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


def outcomes(inputs: dict, observations: list[dict]) -> dict:
    obs = {date.fromisoformat(r["day"]): r for r in observations}
    t0 = _parse(inputs["t0"])
    kp = _series(obs, "kp", 3)
    p10 = _series(obs, "p10_hourly_max", 1)
    out = {}
    before = _window_max(p10, t0 - timedelta(hours=48), t0, 1)
    after = _window_max(p10, t0, t0 + timedelta(hours=72), 1)
    out["protons"] = None if before is None or after is None or before >= 10 else float(after >= 10)
    after24 = _window_max(p10, t0, t0 + timedelta(hours=24), 1)
    out["sep24"] = None if before is None or after24 is None or before >= 10 else float(after24 >= 10)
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
    for p in predictions:
        key = (p["id"], p["model_version"])
        if key in done or window_end(p["inputs"]) > now:
            continue
        out.append({"id": p["id"], "model_version": p["model_version"], "scored_at": _iso(now),
                    "p": p["p"], "observed": outcomes(p["inputs"], observations)})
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
                       "mean_p": round(sum(p) / len(p), 4)}
    return out
