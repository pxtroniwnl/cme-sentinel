import json
import math
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from sentinel import __main__ as cli
from sentinel import hazard
from sentinel.http import SourceError
from sentinel.spaceweather import _parse

FIX = Path(__file__).parent / "fixtures"
PARITY = json.loads((FIX / "hazard_parity.json").read_text())
SWPC = json.loads((FIX / "hazard_swpc.json").read_text())
FEEDS = {k: SWPC[k] for k in ("kp", "f107", "flares", "electrons", "protons")}
MODEL = hazard.load_model()


def cme(activity_id, analyses):
    return {"activityID": activity_id, "cmeAnalyses": analyses}


def analysis(submitted, speed, lat=10.0, lon=-20.0, half=45.0):
    return {"submissionTime": submitted, "speed": speed, "latitude": lat, "longitude": lon, "halfAngle": half}


def test_model_is_versioned_and_consistent():
    assert MODEL["version"] == PARITY["model_version"] == "1.0.0"
    assert set(MODEL["targets"]) == {"protons", "electrons", "kp5", "any"}
    assert len(MODEL["trained"]["table_sha256"]) == 64
    for spec in MODEL["targets"].values():
        n = len(spec["features"])
        assert n == len(spec["medians"]) == len(spec["mean"]) == len(spec["scale"]) == len(spec["coef"])
        assert set(spec["test"]) == {"ROC-AUC", "PR-AUC", "BSS"}


@pytest.mark.parametrize("case", PARITY["cases"], ids=lambda c: c["id"])
def test_probabilities_match_sklearn(case):
    for name, expected in case["p"].items():
        assert abs(hazard.predict_target(case["features"], MODEL["targets"][name]) - expected) < 1e-9


@pytest.mark.parametrize("case", PARITY["cases"], ids=lambda c: c["id"])
def test_features_match_notebook(case):
    got = hazard.features_from_inputs(case["inputs"])
    for name, expected in case["features"].items():
        if expected is None:
            assert got[name] is None
        else:
            assert got[name] == pytest.approx(expected, abs=1e-6)


def test_b0_meeus_reference_and_seasons():
    assert hazard.b0_meeus(datetime(1992, 10, 13, 0, 1, tzinfo=timezone.utc)) == pytest.approx(5.99, abs=0.02)
    assert hazard.b0_meeus(datetime(2024, 9, 8, tzinfo=timezone.utc)) == pytest.approx(7.25, abs=0.05)
    assert hazard.b0_meeus(datetime(2024, 3, 6, tzinfo=timezone.utc)) == pytest.approx(-7.25, abs=0.05)
    assert abs(hazard.b0_meeus(datetime(2024, 6, 6, tzinfo=timezone.utc))) < 0.5


def test_geometry_without_direction():
    g = hazard.geometry(datetime(2024, 5, 8, tzinfo=timezone.utc), None, 10.0, 70.0)
    assert g == {"ang_tierra": None, "solapamiento": None, "ancha_60": 1.0}


def test_union_is_never_below_a_mechanism():
    spec = {"features": ["speed"], "medians": [0.0], "mean": [0.0], "scale": [1.0], "coef": [0.0],
            "platt_coef": 1.0}
    model = {"targets": {"protons": {**spec, "intercept": 2.0, "platt_intercept": 0.0},
                         "electrons": {**spec, "intercept": -2.0, "platt_intercept": 0.0},
                         "kp5": {**spec, "intercept": -2.0, "platt_intercept": 0.0},
                         "any": {**spec, "intercept": -1.0, "platt_intercept": 0.0}}}
    p = hazard.predict({"speed": 1.0}, model)
    assert p["any"] == pytest.approx(p["protons"])
    assert p["any"] > 0.8


def test_missing_features_use_training_medians():
    spec = MODEL["targets"]["kp5"]
    medians = dict(zip(spec["features"], spec["medians"]))
    assert hazard.predict_target({}, spec) == pytest.approx(hazard.predict_target(medians, spec))


def test_first_analysis_is_earliest_submission():
    raw = cme("2026-10-30T00:00:00-CME-001", [analysis("2026-10-30T09:00Z", 900.0),
                                              analysis("2026-10-30T03:00Z", 500.0),
                                              {"submissionTime": "2026-10-30T01:00Z", "speed": None}])
    assert hazard.first_analysis(raw)["speed"] == 500.0
    assert hazard.first_analysis(cme("x", [])) is None


def test_inputs_from_recorded_swpc_feeds():
    raw = cme("2026-10-30T12:00:00-CME-001", [analysis("2026-10-30T15:00Z", 800.0, lat=999.0)])
    x = hazard.inputs_for_cme(raw, FEEDS)
    assert x["t0"] == "2026-10-30T12:00:00Z"
    assert x["analysis_submitted"] == "2026-10-30T15:00:00Z"
    assert x["lat"] is None and x["lon"] == -20.0
    assert x["kp_max_ayer"] == 2.33
    assert x["f107_90d"] == 111.0
    assert x["e2_log_ayer"] == pytest.approx(math.log10(40400584.52), abs=1e-6)
    assert x["flare_auto"] == hazard.FLARE_FLOOR


def test_flare_association_uses_three_hours_before_onset():
    peak = _parse("2026-10-26T18:40:00Z")
    assert hazard.flare_auto(FEEDS["flares"], peak) == pytest.approx(math.log10(2.8671595e-6), abs=1e-6)
    assert hazard.flare_auto(FEEDS["flares"], _parse("2026-10-26T21:41:00Z")) < math.log10(2.8671595e-6)
    assert hazard.flare_auto(FEEDS["flares"], _parse("2026-10-26T18:39:00Z")) < math.log10(2.8671595e-6)


def test_observe_only_keeps_complete_days():
    obs = hazard.observe(FEEDS, date(2026, 10, 31))
    days = [r["day"] for r in obs]
    assert days == sorted(days) and "2026-10-31" not in days
    by_day = {r["day"]: r for r in obs}
    assert by_day["2026-10-29"]["e2_fluence"] == pytest.approx(40400584.52, rel=1e-6)
    assert all(v is not None for v in by_day["2026-10-29"]["kp"])
    assert all(v is not None for v in by_day["2026-10-29"]["p10_hourly_max"])


def test_merge_observations_fills_gaps_without_losing_data():
    old = [{"day": "2026-10-01", "kp": [1.0] + [None] * 7, "p10_hourly_max": [None] * 24, "e2_fluence": 5.0}]
    new = [{"day": "2026-10-01", "kp": [None, 2.0] + [None] * 6, "p10_hourly_max": [0.1] * 24, "e2_fluence": None}]
    merged = hazard.merge_observations(old, new)
    assert merged[0]["kp"][:2] == [1.0, 2.0]
    assert merged[0]["e2_fluence"] == 5.0
    assert merged[0]["p10_hourly_max"] == [0.1] * 24


def synthetic_obs(start, n_days, kp=1.0, p10=0.5, e2=1e6):
    return [{"day": date.fromordinal(start.toordinal() + i).isoformat(), "kp": [kp] * 8,
             "p10_hourly_max": [p10] * 24, "e2_fluence": e2} for i in range(n_days)]


def test_outcomes_quiet_then_storm():
    obs = synthetic_obs(date(2026, 9, 25), 14)
    inputs = {"t0": "2026-10-01T00:00:00Z", "speed": 1000.0}
    assert hazard.outcomes(inputs, obs) == {"protons": 0.0, "electrons": 0.0, "kp5": 0.0, "any": 0.0,
                                             "sep24": 0.0}
    storm = {r["day"]: r for r in obs}
    storm["2026-10-02"]["kp"][6] = 6.0
    storm["2026-10-03"]["p10_hourly_max"][4] = 25.0
    storm["2026-10-05"]["e2_fluence"] = 3e8
    assert hazard.outcomes(inputs, list(storm.values())) == {"protons": 1.0, "electrons": 1.0, "kp5": 1.0, "any": 1.0,
                                                             "sep24": 0.0}
    storm["2026-10-01"]["p10_hourly_max"][20] = 12.0
    assert hazard.outcomes(inputs, list(storm.values()))["sep24"] == 1.0


def test_outcomes_exclude_conditions_already_active():
    obs = {r["day"]: r for r in synthetic_obs(date(2026, 9, 25), 14)}
    obs["2026-09-30"]["kp"][7] = 5.0
    obs["2026-09-30"]["e2_fluence"] = 2e8
    obs["2026-09-29"]["p10_hourly_max"][12] = 40.0
    out = hazard.outcomes({"t0": "2026-10-01T00:00:00Z", "speed": 1000.0}, list(obs.values()))
    assert out == {"protons": None, "electrons": None, "kp5": None, "any": None, "sep24": None}


def test_outcomes_unknown_when_data_missing():
    obs = synthetic_obs(date(2026, 9, 25), 8)
    out = hazard.outcomes({"t0": "2026-10-01T00:00:00Z", "speed": 400.0}, obs)
    assert out["kp5"] is None and out["electrons"] is None and out["any"] is None


def test_window_end_covers_every_label():
    for t0 in ("2026-10-01T00:00:00Z", "2026-10-01T23:59:00Z"):
        for speed in (200.0, 3000.0):
            assert hazard.window_end({"t0": t0, "speed": speed}) == datetime(2026, 10, 7, tzinfo=timezone.utc)


def test_average_precision_and_metrics():
    assert hazard.average_precision([1, 0, 1, 0], [0.9, 0.8, 0.7, 0.1]) == pytest.approx((1 + 2 / 3) / 2)
    assert hazard.average_precision([0, 0], [0.5, 0.4]) is None
    rows = [{"p": {"protons": 0.9}, "observed": {"protons": 1.0}},
            {"p": {"protons": 0.1}, "observed": {"protons": 0.0}},
            {"p": {"protons": 0.2}, "observed": {"protons": None}}]
    m = hazard.metrics(rows)
    assert m["protons"]["n"] == 2 and m["protons"]["pr_auc"] == 1.0 and m["protons"]["bss"] > 0
    assert m["kp5"] == {"n": 0}


def test_fetch_cmes_falls_back_and_hides_key(monkeypatch):
    monkeypatch.setenv("NASA_API_KEY", "secret123")
    calls = []

    def fetch(url):
        calls.append(url)
        if len(calls) == 1:
            raise SourceError(f"{url}: down")
        return [{"activityID": "a"}]

    assert hazard.fetch_cmes(date(2026, 10, 1), date(2026, 10, 3), fetch) == [{"activityID": "a"}]
    assert "startDate=2026-10-01&endDate=2026-10-03" in calls[0] and "secret123" in calls[1]

    def broken(url):
        raise SourceError(f"{url}: down")

    with pytest.raises(SourceError) as e:
        hazard.fetch_cmes(date(2026, 10, 1), date(2026, 10, 3), broken)
    assert "secret123" not in str(e.value)


def test_cli_predict_observe_score(tmp_path, monkeypatch):
    cmes = [cme("2026-10-30T12:00:00-CME-001", [analysis("2026-10-30T15:00Z", 1200.0, lat=5.0, lon=0.0, half=70.0)]),
            cme("2026-10-30T18:00:00-CME-001", [])]
    (tmp_path / "cmes.json").write_text(json.dumps(cmes))
    monkeypatch.setattr(hazard, "fetch_feeds", lambda: FEEDS)
    monkeypatch.setattr(hazard, "fetch_donki", lambda *a: [{"classType": "X1.0", "peakTime": "2026-10-30T11:00Z"}])
    monkeypatch.setattr(cli, "utcnow", lambda: datetime(2026, 10, 31, 6, tzinfo=timezone.utc))
    log, obs = tmp_path / "shadow" / "predictions.jsonl", tmp_path / "shadow" / "observations.jsonl"
    args = ["hazard", "predict", "--log", str(log), "--cmes-file", str(tmp_path / "cmes.json")]
    assert cli.main(args) == 0
    assert cli.main(args) == 0
    rows = hazard.read_jsonl(log)
    assert [r["model_version"] for r in rows] == ["1.0.0", "sep-v2-rt"]
    assert rows[1]["inputs"]["flare_log_peak"] == -4.0 and 0 < rows[1]["p"]["sep24"] < 1
    assert set(rows[0]["p"]) == {"protons", "electrons", "kp5", "any"}
    assert rows[0]["p"]["any"] >= max(rows[0]["p"][k] for k in hazard.TARGETS)

    assert cli.main(["hazard", "observe", "--obs", str(obs)]) == 0
    assert len(hazard.read_jsonl(obs)) >= 3

    out, met = tmp_path / "shadow" / "outcomes.jsonl", tmp_path / "shadow" / "metrics.json"
    score = ["hazard", "score", "--log", str(log), "--obs", str(obs), "--out", str(out), "--metrics", str(met)]
    assert cli.main(score) == 0
    assert hazard.read_jsonl(out) == []
    monkeypatch.setattr(cli, "utcnow", lambda: datetime(2026, 11, 10, tzinfo=timezone.utc))
    assert cli.main(score) == 0
    assert cli.main(score) == 0
    scored = hazard.read_jsonl(out)
    assert len(scored) == 2 and set(scored[0]["observed"]) == {"protons", "electrons", "kp5", "any", "sep24"}
    assert "1.0.0" in json.loads(met.read_text())["by_version"]


def test_cli_predict_reports_source_errors(tmp_path, monkeypatch, capsys):
    def down(*a, **k):
        raise SourceError("DONKI caído")

    monkeypatch.setattr(hazard, "fetch_cmes", down)
    assert cli.main(["hazard", "predict", "--log", str(tmp_path / "p.jsonl")]) == 1
    assert "DONKI caído" in capsys.readouterr().err
