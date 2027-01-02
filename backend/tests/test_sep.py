import math
from itertools import pairwise
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from sentinel import sep

FIX = Path(__file__).parent / "fixtures"
MODEL = sep.load_model(FIX / "sep_v2.json")
T0 = datetime(2024, 5, 8, 12, tzinfo=timezone.utc)


def x(speed, half_angle, lon, flare):
    return {"speed": speed, "half_angle": half_angle, "lon": lon, "flare_log_peak": flare}


@pytest.mark.parametrize("case, expected", [
    (x(1500.0, 45.0, 60.0, -4.0), 0.8432223037325339),
    (x(800.0, 30.0, None, None), 0.01636620439532148),
    (x(1200.0, 25.0, -70.0, -5.3), 0.006855506414643127),
])
def test_probability_matches_sklearn(case, expected):
    assert math.isclose(sep.probability(case, MODEL), expected, abs_tol=1e-9)


def test_outside_universe_is_zero_and_low():
    assert sep.risk(x(450.0, 60.0, 0.0, -4.0), MODEL) == {"level": "low", "p": 0.0, "model": "sep-v2-rt"}
    assert sep.probability(x(1500.0, 15.0, 0.0, -4.0), MODEL) == 0.0
    assert sep.probability(x(None, 40.0, 0.0, None), MODEL) == 0.0


def test_levels_follow_thresholds():
    lv = MODEL["levels"]
    assert sep.level(lv["high"], MODEL) == "high"
    assert sep.level(lv["medium"], MODEL) == "medium"
    assert sep.level(lv["medium"] / 2, MODEL) == "low"


def test_flare_window_and_parsing():
    flares = sep.normalize_flares([
        {"classType": "M2.5", "beginTime": "2024-05-08T09:00Z", "peakTime": "2024-05-08T09:30Z"},
        {"classType": "X1.1", "peakTime": "2024-05-08T12:20Z"},
        {"classType": "X9.0", "peakTime": "2024-05-08T13:00Z"},
        {"classType": "bad", "peakTime": "2024-05-08T12:00Z"},
    ])
    assert len(flares) == 3
    assert sep.flare_peak(flares, T0, [3.0, 0.5]) == pytest.approx(math.log10(1.1e-4))
    assert sep.flare_peak(flares, T0, [1.0, 0.0]) is None


def test_connection_is_west_biased():
    assert sep.connection_sep(58.0, 400.0) < 1.0
    assert sep.connection_sep(-60.0, 400.0) == pytest.approx(118.0, abs=0.5)


FLARE = sep.load_model(FIX / "sep_flare_v1.json")


def test_flare_probability_matches_sklearn():
    assert math.isclose(sep.flare_probability(1e-4, 90.0, FLARE), 0.3140682185223094, abs_tol=1e-9)
    assert math.isclose(sep.flare_probability(2e-5, 1.0, FLARE), 0.00044265701249148343, abs_tol=1e-9)


def test_predict_flares_filters_and_dedupes():
    rows = [{"max_xrlong": 1e-4, "max_time": "2024-05-11T01:23:00Z", "begin_time": "2024-05-11T01:10:00Z",
             "end_time": "2024-05-11T01:39:00Z"},
            {"max_xrlong": 3e-6, "max_time": "2024-05-11T05:00:00Z", "begin_time": "2024-05-11T04:50:00Z",
             "end_time": "2024-05-11T05:10:00Z"},
            {"max_xrlong": 2e-4, "max_time": "2024-05-11T09:00:00Z", "begin_time": "2024-05-11T08:50:00Z",
             "end_time": None}]
    seen = set()
    out = sep.predict_flares(rows, FLARE, T0, seen)
    assert [r["id"] for r in out] == ["FLR-2024-05-11T01:23:00Z"]
    assert out[0]["inputs"]["dur_min"] == 29.0 and 0 < out[0]["p"]["sep24"] < 1
    assert sep.predict_flares(rows, FLARE, T0, seen) == []


def test_calibration_is_monotonic_and_keeps_levels():
    raw = [0.0, 0.01, 0.05, 0.2, 0.6]
    cal = [sep.calibrated(p, MODEL) for p in raw]
    assert cal[0] == 0.0 and all(a < b for a, b in pairwise(cal[1:]))
    assert sep.calibrated(0.2, {**MODEL, "calibration": None}) == 0.2
    r = sep.risk(x(1500.0, 45.0, 60.0, -4.0), MODEL)
    assert r["level"] == "high" and 0 < r["p"] < 0.8432223037325339


LOC = sep.load_model(FIX / "sep_flare_loc_v1.json")


def test_located_flare_probability_matches_sklearn():
    assert math.isclose(sep.flare_loc_probability(1e-4, 60.0, 55.0, LOC), 0.43081049872045357, abs_tol=1e-9)
    assert math.isclose(sep.flare_loc_probability(2e-5, 15.0, -60.0, LOC), 0.0007390046354083917, abs_tol=1e-9)
    assert math.isclose(sep.flare_loc_probability(3e-4, 40.0, None, LOC), 0.1774837060129547, abs_tol=1e-9)


def test_source_lon_parses_and_rejects_far_side():
    assert sep.source_lon("N12W34") == 34.0
    assert sep.source_lon("S05E70") == -70.0
    assert sep.source_lon("N10W130") is None
    assert sep.source_lon(None) is None


NOW = datetime(2024, 5, 11, 3, tzinfo=timezone.utc)
SWPC_X = [{"max_xrlong": 3e-5, "max_time": "2024-05-11T01:23:00Z", "begin_time": "2024-05-11T00:53:00Z",
           "end_time": "2024-05-11T01:53:00Z", "max_class": "M3.0"}]


def test_flare_alert_two_passes():
    pending = sep.flare_alert(SWPC_X, [], FLARE, LOC, NOW)
    assert pending["status"] == "pending" and pending["class"] == "M3.0"
    west = sep.normalize_flares([{"classType": "M3.0", "peakTime": "2024-05-11T01:23Z", "beginTime": "2024-05-11T00:53Z",
                                  "endTime": "2024-05-11T01:53Z", "sourceLocation": "S15W45"}])
    east = [{**west[0], "lon": -70.0}]
    assert sep.flare_alert(SWPC_X, west, FLARE, LOC, NOW)["status"] == "confirmed"
    assert sep.flare_alert(SWPC_X, east, FLARE, LOC, NOW)["status"] == "withdrawn"
    assert sep.flare_alert(SWPC_X, west, FLARE, LOC, NOW + timedelta(days=2)) is None
    weak = [{**SWPC_X[0], "max_xrlong": 2e-6}]
    assert sep.flare_alert(weak, [], FLARE, LOC, NOW) is None


SHIPPED = [sep.load_model(p) for p in (sep.MODEL_PATH, sep.FLARE_MODEL_PATH, sep.FLARE_LOC_MODEL_PATH)]


@pytest.mark.parametrize("model", SHIPPED, ids=lambda m: m["version"])
def test_shipped_model_is_well_formed(model):
    n = len(model["features"])
    assert n and all(len(model[k]) == n for k in ("mean", "scale", "coef"))
    assert all(math.isfinite(v) for k in ("mean", "scale", "coef") for v in model[k]) and min(model["scale"]) > 0
    assert 0 < model["levels"]["medium"] <= model["levels"]["high"] < 1


def test_shipped_models_follow_the_physics():
    cme, fast, loc = SHIPPED
    west = sep.probability(x(1500.0, 45.0, 60.0, -4.0), cme)
    assert west > sep.probability(x(1500.0, 45.0, -70.0, -4.0), cme)
    assert west > sep.probability(x(700.0, 45.0, 60.0, -4.0), cme)
    assert sep.level(west, cme) == "high"
    assert sep.flare_probability(1e-4, 60.0, fast) > sep.flare_probability(1e-5, 10.0, fast)
    assert sep.flare_loc_probability(1e-4, 60.0, 55.0, loc) > sep.flare_loc_probability(1e-4, 60.0, -70.0, loc)
