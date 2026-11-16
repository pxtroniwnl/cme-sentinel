import pandas as pd
import pytest

from cmeimpact.dataset import add_label, flare_flux


def test_flare_flux():
    assert flare_flux("X2.0") == pytest.approx(2e-4)
    assert flare_flux("M1.5") == pytest.approx(1.5e-5)
    assert flare_flux(None) != flare_flux(None)


def test_label_window_and_coverage():
    t = pd.date_range("2024-01-01", periods=24 * 10, freq="h", tz="UTC").astype("datetime64[us, UTC]")
    omni = pd.DataFrame({"kp": 3.0, "p10": 0.1}, index=t)
    omni.loc[t[48], "kp"] = 8.0
    df = pd.DataFrame({"arrival": pd.to_datetime(["2024-01-03", "2024-01-07", "2024-01-09"], utc=True)
                       .astype("datetime64[us, UTC]")})
    out = add_label(df, omni)
    assert out["y_geo"].tolist() == [1, 0]
    assert len(out) == 2


def test_e2_label_and_attribution():
    from cmeimpact.dataset import add_e2

    t = pd.date_range("2024-01-01", periods=24 * 10, freq="h", tz="UTC").astype("datetime64[us, UTC]")
    e2 = pd.Series(10.0, index=t)
    e2.loc[t[60]] = 2000.0
    e2.loc[t[10]] = 1500.0
    df = pd.DataFrame({
        "start": pd.to_datetime(["2024-01-02 06:00", "2024-01-02 12:00"], utc=True).astype("datetime64[us, UTC]"),
        "arrival": pd.to_datetime(["2024-01-03 18:00", "2024-01-03 12:00"], utc=True).astype("datetime64[us, UTC]"),
    })
    out = add_e2(df, e2)
    assert out["y_elec"].tolist() == [1, 1]
    assert out["attributable"].tolist() == [False, True]
    e2.loc[t[20]] = 1500.0
    assert add_e2(df, e2)["attributable"].tolist() == [False, False]


def test_relative_label_and_shock_anchor():
    from cmeimpact.dataset import add_e2, add_l1

    t = pd.date_range("2024-01-01", periods=24 * 10, freq="h", tz="UTC").astype("datetime64[us, UTC]")
    e2 = pd.Series(100.0, index=t)
    e2.loc[t[60:70]] = 800.0
    omni = pd.DataFrame({"v": 400.0, "bz": 2.0, "b": 5.0, "n": 5.0, "pdyn": 2.0}, index=t)
    omni.loc[t[55]:, "v"] = 650.0
    omni.loc[t[56], "bz"] = -12.0
    df = pd.DataFrame({
        "start": pd.to_datetime(["2024-01-02 06:00"], utc=True).astype("datetime64[us, UTC]"),
        "arrival": pd.to_datetime(["2024-01-03 12:00"], utc=True).astype("datetime64[us, UTC]"),
    })
    out = add_l1(add_e2(df, e2), omni, e2)
    assert out["y_rel"].tolist() == [1]
    assert out["y_elec"].tolist() == [0]
    assert out["shock_found"].tolist() == [1]
    assert out["shock"].iloc[0] == t[55]
    assert out["bz_min"].iloc[0] == -12.0
