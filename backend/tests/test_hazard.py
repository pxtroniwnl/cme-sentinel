import json
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from sentinel import __main__ as cli
from sentinel import hazard
from sentinel.http import SourceError

FIX = Path(__file__).parent / "fixtures"
SWPC = json.loads((FIX / "hazard_swpc.json").read_text())
FEEDS = {k: SWPC[k] for k in ("kp", "flares", "electrons", "protons")}


def cme(activity_id, analyses):
    return {"activityID": activity_id, "cmeAnalyses": analyses}


def analysis(submitted, speed, lat=10.0, lon=-20.0, half=45.0):
    return {"submissionTime": submitted, "speed": speed, "latitude": lat, "longitude": lon, "halfAngle": half}























def test_first_analysis_is_earliest_submission():
    raw = cme("2026-10-30T00:00:00-CME-001", [analysis("2026-10-30T09:00Z", 900.0),
                                              analysis("2026-10-30T03:00Z", 500.0),
                                              {"submissionTime": "2026-10-30T01:00Z", "speed": None}])
    assert hazard.first_analysis(raw)["speed"] == 500.0
    assert hazard.first_analysis(cme("x", [])) is None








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
    assert out == {"protons": None, "electrons": None, "kp5": None, "any": None, "sep24": 0.0}
    obs["2026-10-01"]["p10_hourly_max"][0] = 40.0
    assert hazard.outcomes({"t0": "2026-10-01T00:30:00Z", "speed": 1000.0}, list(obs.values()))["sep24"] is None


def test_sep24_credits_only_the_strongest_source_like_the_training_label():
    obs = {r["day"]: r for r in synthetic_obs(date(2026, 9, 25), 14)}
    for h in range(12, 24):
        obs["2026-10-01"]["p10_hourly_max"][h] = 50.0
    rows = list(obs.values())

    def prediction(i, t0, **inputs):
        return {"id": i, "model_version": "v", "inputs": {"t0": t0, "speed": None, **inputs}, "p": {"sep24": 0.1}}

    def observed(predictions):
        scored = hazard.score(predictions, rows, set(), datetime(2026, 11, 1, tzinfo=timezone.utc))
        return {r["id"]: r["observed"]["sep24"] for r in scored}

    assert observed([
        prediction("slow", "2026-10-01T02:00:00Z", speed=250.0),
        prediction("fast", "2026-10-01T10:00:00Z", speed=1800.0),
        prediction("tie", "2026-10-01T11:00:00Z", speed=1800.0),
        prediction("too-early", "2026-09-30T11:00:00Z", speed=2500.0),
        prediction("during", "2026-10-01T13:00:00Z", speed=2500.0),
    ]) == {"slow": 0.0, "fast": 1.0, "tie": 0.0, "too-early": 0.0, "during": None}
    assert observed([
        prediction("weak", "2026-10-01T02:00:00Z", flux=1e-5),
        prediction("strong", "2026-10-01T04:00:00Z", flux=2e-4),
    ]) == {"weak": 0.0, "strong": 1.0}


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
    assert [r["model_version"] for r in rows] == ["sep-v2-rt"]
    assert rows[0]["inputs"]["flare_log_peak"] == -4.0 and 0 < rows[0]["p"]["sep24"] < 1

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
    assert len(scored) == 1 and set(scored[0]["observed"]) == {"protons", "electrons", "kp5", "any", "sep24"}
    assert "sep-v2-rt" in json.loads(met.read_text())["by_version"]


def test_cli_predict_reports_source_errors(tmp_path, monkeypatch, capsys):
    def down(*a, **k):
        raise SourceError("DONKI caído")

    monkeypatch.setattr(hazard, "fetch_cmes", down)
    assert cli.main(["hazard", "predict", "--log", str(tmp_path / "p.jsonl")]) == 1
    assert "DONKI caído" in capsys.readouterr().err


def test_drift_flags_only_with_enough_data_and_large_miscalibration():
    assert hazard.drift(0.05, 0.01, 500, 5) == {"calibration_ratio": 5.0, "drift": True}
    assert hazard.drift(0.012, 0.01, 500, 5)["drift"] is False
    assert hazard.drift(0.05, 0.01, 50, 5)["drift"] is False
    assert hazard.drift(0.05, 0.0, 500, 0) == {"calibration_ratio": None, "drift": False}
