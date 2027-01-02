from datetime import date

import numpy as np
import pandas as pd
import pytest

from cmeimpact import download, export, flare_alert
from cmeimpact.models import logit_design, make_logit
from cmeimpact.retrain import performance, summary


def test_summary_reports_threshold_and_coefficient_changes():
    old = {"m.json": {"version": "v", "levels": {"medium": 0.03, "high": 0.1}, "coef": [1.0, -2.0]}}
    new = {"m.json": {"version": "v", "levels": {"medium": 0.031, "high": 0.12}, "coef": [1.2, -2.05]},
           "n.json": {"version": "w", "levels": {"medium": 0.05, "high": 0.3}, "coef": [0.5]}}
    text = summary(old, new)
    assert "0.0300 → 0.0310" in text and "0.200" in text
    assert "| w | 0.0500 | 0.3000 | nuevo |" in text
    assert "no se fusiona solo" in text


def test_fetch_donki_works_on_a_clean_checkout(tmp_path, monkeypatch):
    monkeypatch.setattr(download, "RAW", tmp_path / "data" / "raw")
    monkeypatch.setattr(download, "donki_fetch", lambda url: [{"activityID": url}])
    rows = download.fetch_donki("CME", date(2026, 1, 1), date(2026, 2, 3))
    assert len(rows) == 2 and (tmp_path / "data" / "raw" / "donki_CME.json").exists()


@pytest.fixture
def cmes():
    rng = np.random.default_rng(0)
    n = 400
    speed = rng.uniform(300, 2500, n)
    return pd.DataFrame({"speed": speed, "half_angle": rng.uniform(10, 70, n), "lon": rng.uniform(-180, 180, n),
                         "flare_auto_log_peak": np.where(rng.random(n) < 0.5, rng.uniform(-6, -3.5, n), np.nan),
                         "sin_dato": 0, "evento_en_curso": 0,
                         "particion": np.where(np.arange(n) < 300, "prueba", "posterior"),
                         "y": ((speed > 1500) & (np.arange(n) < 300)).astype(float)})


@pytest.fixture
def flares():
    rng = np.random.default_rng(1)
    n = 200
    flux = rng.uniform(-5, -3, n)
    return pd.DataFrame({"log_flux": flux, "log_dur": rng.uniform(0.5, 2, n), "sep_conexion": rng.uniform(0, 180, n),
                         "sin_dato": 0, "evento_en_curso": 0, "particion": "prueba", "y": (flux > -3.5).astype(float)})


def test_spec_probability_matches_sklearn_and_the_universe(cmes):
    u = export.universe(cmes)
    x = logit_design(export.realtime_frame(cmes[u]))
    model = make_logit()().fit(x, cmes.loc[u, "y"])
    p = export.cme_probability(export.logit_spec(model, x.columns), cmes)
    assert p[u] == pytest.approx(model.predict_proba(x)[:, 1])
    assert (p[~u] == 0).all()


def test_performance_compares_old_and_new_on_data_outside_the_fit(cmes, flares):
    def spec(x, y, version):
        return {"version": version, "levels": {"medium": 0.3, "high": 0.6}, **export.logit_spec(make_logit()().fit(x, y), x.columns)}

    u = export.universe(cmes)
    good = spec(logit_design(export.realtime_frame(cmes[u])), cmes.loc[u, "y"], "cme")
    bad = {**good, "coef": [-c for c in good["coef"]]}
    fast = spec(flare_alert.design_fast(flares), flares["y"], "fast")
    loc = spec(export.design_located(flares), flares["y"], "loc")
    after = {export.OUT.name: good, export.FLARE_OUT.name: fast, export.FLARE_LOC_OUT.name: loc}
    text = performance({export.OUT.name: bad}, after, cmes, flares)
    row = next(line for line in text.splitlines() if line.startswith("| cme | prueba"))
    before_tss, after_tss = (float(v) for v in row.split("|")[4].split("→"))
    assert after_tss > 0.8 > before_tss
    assert "| cme | posterior (ago 2026 →) | 0 | sin eventos | sin eventos | sin eventos |" in text
    assert "| fast | prueba" in text and "| loc | prueba" in text
    assert text in summary({}, after, text)
