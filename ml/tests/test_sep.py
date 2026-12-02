import numpy as np
import pandas as pd

from cmeimpact.sep import attribute, detect_events, has_onset, match_events


def _series(values):
    t = pd.date_range("2024-01-01", periods=len(values), freq="5min", tz="UTC")
    return pd.Series(values, index=t, dtype=float)


def test_detect_requires_three_points_and_bridges_short_gaps():
    s = _series([1, 20, 20, 1, 1, 15, 30, np.nan, 25, 12, 1, 1])
    ev = detect_events(s)
    assert len(ev) == 1
    assert ev.loc[0, "inicio"] == s.index[5]
    assert ev.loc[0, "fin"] == s.index[9]
    assert ev.loc[0, "pico"] == 30


def test_detect_merges_close_runs():
    s = _series([20, 20, 20, 1, 20, 20, 20])
    assert len(detect_events(s)) == 2
    assert len(detect_events(s, merge_h=1)) == 1


def test_match_events_tolerance():
    t = pd.Timestamp("2024-01-01", tz="UTC")
    ev = pd.DataFrame({"inicio": [t], "fin": [t + pd.Timedelta(hours=10)]})
    ref = pd.Series([t - pd.Timedelta(hours=5), t + pd.Timedelta(hours=14), t + pd.Timedelta(days=3)])
    assert match_events(ev, ref).isna().tolist() == [False, False, True]
    assert match_events(ev, ref, tol_h=1).isna().tolist() == [True, True, True]


def test_has_onset_half_open_window():
    t = pd.Timestamp("2024-01-01", tz="UTC")
    onsets = pd.Series([t])
    starts = pd.Series([t, t - pd.Timedelta(hours=2), t + pd.Timedelta(minutes=1)])
    assert has_onset(onsets, starts, starts + pd.Timedelta(hours=1)).tolist() == [True, False, False]
    assert has_onset(onsets, starts, starts + pd.Timedelta(hours=3)).tolist() == [True, True, False]


def test_attribute_fastest_candidate_and_flags():
    t = pd.Timestamp("2024-01-02", tz="UTC")
    events = pd.DataFrame({"inicio": [t], "fin": [t + pd.Timedelta(hours=10)]})
    cmes = pd.DataFrame({"t0": [t - pd.Timedelta(hours=30), t - pd.Timedelta(hours=5), t - pd.Timedelta(hours=2),
                                t + pd.Timedelta(hours=3)],
                         "speed": [3000.0, 800.0, 1500.0, 2000.0]}, index=list("abcd"))
    ev, out = attribute(events, cmes, window_h=24)
    assert ev.loc[0, "cme"] == "c" and ev.loc[0, "n_candidatas"] == 2 and ev.loc[0, "retardo_h"] == 2
    assert out["y"].to_dict() == {"a": 0, "b": 0, "c": 1, "d": 0}
    assert out["ambigua"].to_dict() == {"a": 0, "b": 1, "c": 0, "d": 0}
    assert out["evento_en_curso"].to_dict() == {"a": 0, "b": 0, "c": 0, "d": 1}


def test_hybrid_labels_credit_the_donki_linked_cme():
    import pandas as pd

    from cmeimpact.sep import hybrid_labels

    t = lambda s: pd.Timestamp(s, tz="UTC")
    cmes = pd.DataFrame(
        {"t0": [t("2024-01-01 00:00"), t("2024-01-02 10:00"), t("2024-02-01")], "speed": [900, 1500, 800],
         "y": [0.0, 1.0, 1.0], "y_donki": [1, 0, 0], "evento": [pd.NA, 0, 1]},
        index=["donki", "fast", "other"],
    )
    events = pd.DataFrame({"inicio": [t("2024-01-02 20:00"), t("2024-02-01 12:00")]})
    y = hybrid_labels(cmes, events)
    assert y.tolist() == [1.0, 0.0, 1.0]
