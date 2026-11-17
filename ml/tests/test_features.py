import numpy as np
import pandas as pd

from cmeimpact.features import (
    _window_mean,
    parse_location,
    speed_percentile,
    window_coverage,
)
from cmeimpact.geometry import connection_sep, footpoint_lon


def test_parse_location_west_positive():
    assert parse_location("S08W88") == (-8.0, 88.0)
    assert parse_location("N12E45") == (12.0, -45.0)
    assert all(np.isnan(parse_location(None)))


def test_connection_geometry():
    assert abs(footpoint_lon(400.0) - 58.0) < 0.1
    assert abs(connection_sep(58.0, 400.0)) < 0.1
    assert abs(connection_sep(-150.0, 400.0) - 152.0) < 0.1


def test_windows_use_only_the_past_and_count_gaps():
    t = pd.date_range("2024-01-01", periods=24, freq="5min", tz="UTC")
    s = pd.Series(np.arange(24, dtype=float), index=t)
    s.iloc[12:18] = np.nan
    end = pd.Series([t[12]])
    assert _window_mean(s, end, 0.5)[0] == np.mean(np.arange(6, 12))
    assert window_coverage(s, pd.Series([t[12]]), 1)[0] == 0.5


def test_speed_percentile_uses_only_prior_analysed_cmes():
    t = pd.date_range("2024-01-01", periods=5, freq="D", tz="UTC")
    df = pd.DataFrame({"t0": t, "t_analisis": t + pd.Timedelta(hours=1), "speed": [100.0, 200.0, 300.0, 400.0, 250.0]})
    df.loc[3, "t_analisis"] = t[4] + pd.Timedelta(hours=5)
    p = speed_percentile(df, days=365, min_prior=2)
    assert np.isnan(p[0]) and np.isnan(p[1])
    assert p[2] == 1.0
    assert p[4] == 2 / 3
