import math
from datetime import datetime, timezone

import pytest

from sentinel import sep

MODEL = sep.load_model()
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
