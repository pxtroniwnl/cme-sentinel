import numpy as np
import pandas as pd

from cmeimpact.stats import rate_by_bin, wilson


def test_wilson_known_value_and_edges():
    lo, hi = wilson(5, 10)
    assert abs(lo - 0.2366) < 1e-3 and abs(hi - 0.7634) < 1e-3
    lo, hi = wilson(0, 20)
    assert lo == 0 and 0 < hi < 0.2


def test_rate_by_bin():
    x = pd.Series([1, 2, 3, 11, 12])
    y = pd.Series([0, 0, 1, 1, 1])
    r = rate_by_bin(x, y, [0, 10, 20])
    assert r["n"].tolist() == [3, 2]
    assert np.allclose(r["tasa"], [1 / 3, 1.0])
