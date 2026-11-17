import numpy as np
import pandas as pd

from cmeimpact.models import logit_design, make_logit, predict_in_universe


def test_logit_design_imputes_and_flags_missing():
    df = pd.DataFrame({"speed": [1000.0, 500.0], "half_angle": [40.0, 20.0], "sep_conexion": [18.0, np.nan],
                       "flare_log_peak": [-4.0, np.nan], "tiene_flare": [1, 0]})
    x = logit_design(df)
    assert x["sin_ubicacion"].tolist() == [0.0, 1.0]
    assert np.allclose(x["sep_conexion"], [0.1, 1.0])
    assert x["flare_log_peak"].tolist() == [-4.0, -7.0]
    assert np.isclose(x.at[0, "log_speed_x_sep"], 0.0)
    assert not x.isna().any().any()


def test_predict_outside_universe_is_zero():
    df = pd.DataFrame({"a": [0.0, 1.0, 2.0, 3.0]})
    y = pd.Series([0, 0, 1, 1])
    m = make_logit()().fit(df, y)
    p = predict_in_universe(m, lambda d: d, df, pd.Series([True, False, True, True]))
    assert p[1] == 0 and p[3] > p[0]
