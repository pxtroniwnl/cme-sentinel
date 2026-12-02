import numpy as np
import pandas as pd

from cmeimpact.intensity import fit_p100, loyo_mae, p100_given, s_scale


def test_s_scale_thresholds():
    assert s_scale([0.5, 1.0, 2.3, 3.0, 4.6]).tolist() == [0, 1, 2, 3, 4]


def test_loyo_climatology_beats_ridge_on_pure_noise():
    rng = np.random.default_rng(42)
    X = pd.DataFrame({"a": rng.normal(size=60), "b": rng.normal(size=60)})
    y = pd.Series(rng.normal(2, 0.5, size=60))
    years = pd.Series(np.repeat(np.arange(2010, 2016), 10))
    assert loyo_mae(X, y, years, None) <= loyo_mae(X, y, years, 1) + 0.05


def test_p100_increases_with_expected_peak():
    lp = pd.Series(np.r_[np.linspace(1, 2.5, 20), np.linspace(2.5, 4, 20)])
    y = pd.Series(np.r_[np.zeros(20, int), np.ones(20, int)])
    clf = fit_p100(lp, y)
    p = p100_given(np.array([1.0, 2.5, 4.0]), 0.5, clf)
    assert p[0] < p[1] < p[2] and ((0 <= p) & (p <= 1)).all()
