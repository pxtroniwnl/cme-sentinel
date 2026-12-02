from __future__ import annotations

import json
import math
import re
from datetime import datetime, timedelta
from pathlib import Path

from sentinel.hazard import _num, first_analysis
from sentinel.spaceweather import _iso, _parse

MODEL_PATH = Path(__file__).with_name("sep_v2.json")
OMEGA_SUN = 2.7e-6
R_PARKER_KM = 1.5e8
FLARE_RE = re.compile(r"^([ABCMX])(\d+(?:\.\d+)?)")
FLARE_BASE = {"A": 1e-8, "B": 1e-7, "C": 1e-6, "M": 1e-5, "X": 1e-4}
LOC_RE = re.compile(r"^([NS])(\d+)([EW])(\d+)")
MAX_SOURCE_LON = 120
ALERT_WINDOW = timedelta(hours=24)
MATCH_TOL = timedelta(minutes=30)
LEVELS = ("low", "medium", "high")


def load_model(path: Path = MODEL_PATH) -> dict:
    return json.loads(Path(path).read_text())


def flare_flux(class_type) -> float | None:
    m = FLARE_RE.match(class_type or "") if isinstance(class_type, str) else None
    return FLARE_BASE[m.group(1)] * float(m.group(2)) if m else None


def normalize_flares(raw: list) -> list[dict]:
    out = []
    for f in raw:
        if not isinstance(f, dict):
            continue
        flux, peak = flare_flux(f.get("classType")), f.get("peakTime")
        if flux and isinstance(peak, str):
            end = f.get("endTime")
            out.append({"start": _iso(_parse(f.get("beginTime") or peak)), "peak": _iso(_parse(peak)), "flux": flux,
                        "end": _iso(_parse(end)) if isinstance(end, str) else None, "lon": source_lon(f.get("sourceLocation")),
                        "class": f.get("classType")})
    return out


def source_lon(loc) -> float | None:
    m = LOC_RE.match(loc) if isinstance(loc, str) else None
    if not m:
        return None
    lon = float(m.group(4)) * (1 if m.group(3) == "W" else -1)
    return lon if abs(lon) <= MAX_SOURCE_LON else None


def connection_sep(lon: float, v_wind: float) -> float:
    footpoint = math.degrees(OMEGA_SUN * R_PARKER_KM / v_wind)
    return abs((lon - footpoint + 180) % 360 - 180)


def flare_peak(flares: list[dict], t0: datetime, window_h: list[float]):
    a, b = t0 - timedelta(hours=window_h[0]), t0 + timedelta(hours=window_h[1])
    vals = [f["flux"] for f in flares if a <= _parse(f["peak"]) <= b]
    return math.log10(max(vals)) if vals else None


def inputs(t0: datetime, speed, half_angle, lon, flares: list[dict], model: dict) -> dict:
    return {"t0": _iso(t0), "speed": speed, "half_angle": half_angle, "lon": lon,
            "flare_log_peak": flare_peak(flares, t0, model["flare_window_h"])}


def design(x: dict, model: dict) -> dict:
    log_speed = math.log10(x["speed"])
    sep = 1.0 if x["lon"] is None else connection_sep(x["lon"], model["v_wind"]) / 180
    flare = x["flare_log_peak"]
    return {"log_speed": log_speed, "half_angle": x["half_angle"], "sin_ubicacion": float(x["lon"] is None),
            "sep_conexion": sep, "flare_log_peak": model["no_flare_log_peak"] if flare is None else flare,
            "tiene_flare": float(flare is not None), "log_speed_x_sep": (log_speed - 3) * sep}


def probability(x: dict, model: dict) -> float:
    u = model["universe"]
    if x["speed"] is None or x["half_angle"] is None or x["speed"] < u["speed"] or x["half_angle"] < u["half_angle"]:
        return 0.0
    d = design(x, model)
    z = model["intercept"] + sum(c * (d[f] - m) / s for f, m, s, c in
                                 zip(model["features"], model["mean"], model["scale"], model["coef"]))
    return 1 / (1 + math.exp(-z)) if z >= 0 else math.exp(z) / (1 + math.exp(z))


def level(p: float, model: dict) -> str:
    return "high" if p >= model["levels"]["high"] else "medium" if p >= model["levels"]["medium"] else "low"


def calibrated(p: float, model: dict) -> float:
    c = model.get("calibration")
    if not c or p <= 0:
        return p
    q = min(max(p, 1e-6), 1 - 1e-6)
    z = c["coef"] * math.log(q / (1 - q)) + c["intercept"]
    return 1 / (1 + math.exp(-z)) if z >= 0 else math.exp(z) / (1 + math.exp(z))


def risk(x: dict, model: dict) -> dict:
    p = probability(x, model)
    return {"level": level(p, model), "p": round(calibrated(p, model), 6), "model": model["version"]}


def inputs_for_raw_cme(cme: dict, flares: list[dict], model: dict) -> dict | None:
    a = first_analysis(cme)
    if a is None or not isinstance(cme.get("activityID"), str):
        return None
    lon = _num(a.get("longitude"))
    return {**inputs(_parse(cme["activityID"][:19] + "Z"), _num(a.get("speed")), _num(a.get("halfAngle")),
                     lon if lon is not None and abs(lon) <= 180 else None, flares, model),
            "analysis_submitted": _iso(_parse(a["submissionTime"]))}


def predict_cmes(cmes: list, flares: list[dict], model: dict, now: datetime, seen: set) -> list[dict]:
    out = []
    for cme in sorted(cmes, key=lambda c: str(c.get("activityID"))):
        x = inputs_for_raw_cme(cme, flares, model)
        if x is None or (cme["activityID"], model["version"]) in seen:
            continue
        out.append({"id": cme["activityID"], "model_version": model["version"], "predicted_at": _iso(now),
                    "inputs": x, "p": {"sep24": round(calibrated(probability(x, model), model), 6)}})
        seen.add((cme["activityID"], model["version"]))
    return out


FLARE_MODEL_PATH = Path(__file__).with_name("sep_flare_v1.json")
FLARE_LOC_MODEL_PATH = Path(__file__).with_name("sep_flare_loc_v1.json")


def _logistic(x: dict, model: dict) -> float:
    z = model["intercept"] + sum(c * (x[f] - m) / s for f, m, s, c in
                                 zip(model["features"], model["mean"], model["scale"], model["coef"]))
    return 1 / (1 + math.exp(-z)) if z >= 0 else math.exp(z) / (1 + math.exp(z))


def _log_dur(dur_min, model: dict) -> float:
    dur = dur_min if dur_min and dur_min > 0 else model["default_dur_min"]
    return math.log10(min(max(dur, 1.0), 720.0))


def flare_probability(flux: float, dur_min, model: dict) -> float:
    return _logistic({"log_flux": math.log10(flux), "log_dur": _log_dur(dur_min, model)}, model)


def flare_loc_probability(flux: float, dur_min, lon, model: dict) -> float:
    lf = math.log10(flux)
    sep = 1.0 if lon is None else connection_sep(lon, model["v_wind"]) / 180
    return _logistic({"log_flux": lf, "sin_ubicacion": float(lon is None), "sep_conexion": sep,
                      "log_flux_x_sep": (lf + 4) * sep, "log_dur": _log_dur(dur_min, model)}, model)


def _minutes(a, b) -> float | None:
    return (_parse(b) - _parse(a)).total_seconds() / 60 if a and b else None


def flare_alert(swpc_rows: list, donki: list[dict], fast: dict, loc: dict, now: datetime) -> dict | None:
    """Two-pass flare alert: fast pass from the GOES flare feed, then withdrawn or confirmed once DONKI locates it."""
    hits = []
    for r in swpc_rows:
        flux, peak, end = _num(r.get("max_xrlong")), r.get("max_time"), r.get("end_time")
        if not (flux and peak and end) or flux < fast["min_flux"]:
            continue
        t = _parse(peak)
        if not now - ALERT_WINDOW <= t <= now:
            continue
        dur = _minutes(r.get("begin_time"), end)
        p = flare_probability(flux, dur, fast)
        if p >= fast["levels"]["medium"]:
            hits.append((t, p, dur, r))
    if not hits:
        return None
    t, p, dur, r = max(hits, key=lambda h: h[0])
    near = [f for f in donki if abs(_parse(f["peak"]) - t) <= MATCH_TOL]
    match = min(near, key=lambda f: abs(_parse(f["peak"]) - t)) if near else None
    out = {"status": "pending", "class": r.get("max_class"), "peak": _iso(t), "p_fast": round(p, 4), "p_located": None,
           "lon": None, "model": fast["version"]}
    if match and match["lon"] is not None:
        pl = flare_loc_probability(match["flux"], dur, match["lon"], loc)
        out.update(status="confirmed" if pl >= loc["levels"]["medium"] else "withdrawn", p_located=round(pl, 4), lon=match["lon"])
    return out


def predict_flares_loc(flares: list[dict], model: dict, now: datetime, seen: set) -> list[dict]:
    out = []
    for f in flares:
        if f["flux"] < model["min_flux"] or f["lon"] is None:
            continue
        key = (f"FLRLOC-{f['peak']}", model["version"])
        if key in seen:
            continue
        dur = _minutes(f["start"], f["end"])
        out.append({"id": key[0], "model_version": model["version"], "predicted_at": _iso(now),
                    "inputs": {"t0": f["peak"], "speed": None, "flux": f["flux"], "dur_min": dur, "lon": f["lon"]},
                    "p": {"sep24": round(flare_loc_probability(f["flux"], dur, f["lon"], model), 6)}})
        seen.add(key)
    return out


def predict_flares(rows: list, model: dict, now: datetime, seen: set) -> list[dict]:
    out = []
    for r in rows:
        flux, peak, begin, end = _num(r.get("max_xrlong")), r.get("max_time"), r.get("begin_time"), r.get("end_time")
        if not (flux and peak and end) or flux < model["min_flux"]:
            continue
        key = (f"FLR-{peak}", model["version"])
        if key in seen:
            continue
        dur = (_parse(end) - _parse(begin)).total_seconds() / 60 if begin else None
        out.append({"id": key[0], "model_version": model["version"], "predicted_at": _iso(now),
                    "inputs": {"t0": _iso(_parse(peak)), "speed": None, "flux": flux, "dur_min": dur},
                    "p": {"sep24": round(flare_probability(flux, dur, model), 6)}})
        seen.add(key)
    return out
