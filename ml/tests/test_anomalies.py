import numpy as np
import pandas as pd

from cmeimpact.anomalies import in_saa, rate_ratio, superposed_epoch
from cmeimpact.exposure import l_shell_geo


def test_superposed_epoch_aligns_on_event_day():
    days = pd.date_range("2024-01-01", periods=30, freq="D", tz="UTC")
    s = pd.Series(np.arange(30, dtype=float), index=days)
    ep = superposed_epoch(s, pd.Series([days[10], days[20]]), days=2)
    assert ep.columns.tolist() == [-2, -1, 0, 1, 2]
    assert ep.loc[0].tolist() == [8, 9, 10, 11, 12] and ep.loc[1, 0] == 20


def test_rate_ratio_detects_excess():
    counts = pd.Series([5, 6, 0, 0, 1, 0, 0, 0, 1, 0])
    high = pd.Series([True, True] + [False] * 8)
    r = rate_ratio(counts, high)
    assert r["razón de tasas"] == (11 / 2) / (2 / 8) and r["p (una cola)"] < 0.001


def test_geo_helpers():
    assert in_saa([-25, 10], [-45, -45]).tolist() == [True, False]
    L, lam = l_shell_geo([80.8, 0.0], [-72.8, -72.8], [0.0, 0.0])
    assert L[0] > 100 and abs(lam[0] - 90) < 1e-6
