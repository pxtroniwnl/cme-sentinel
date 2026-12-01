import http.client
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from sentinel import build, cases
from sentinel import http as sentinel_http
from sentinel.__main__ import main
from sentinel import sep
from sentinel.donki import normalize_cmes, normalize_storms
from sentinel.http import SourceError

FIX = Path(__file__).parent / "fixtures"
CME = json.loads((FIX / "donki_cme.json").read_text())
GST = json.loads((FIX / "donki_gst.json").read_text())
NOW = datetime(2026, 10, 26, 12, 0, tzinfo=timezone.utc)


def test_normalize_recorded_cmes():
    cmes = normalize_cmes(CME)
    assert [c["id"] for c in cmes] == [c["activityID"] for c in CME]
    gannon = cmes[0]
    assert gannon["start"] == "2024-05-08T05:36:00Z"
    assert gannon["t21_5"] == "2024-05-08T09:30:00Z"
    assert (gannon["lat"], gannon["lon"], gannon["half_angle"], gannon["speed"]) == (-7.0, 9.0, 43.0, 870.0)
    assert gannon["type"] == "C"
    assert gannon["earth_directed"] is True
    assert gannon["earth_arrival"] == "2024-05-10T12:50:00Z"
    assert "2024-05-10T15:00:00-GST-001" in gannon["linked"]
    assert gannon["note"] and len(gannon["note"]) <= 200
    empty = cmes[2]
    assert empty["start"] == "2012-07-28T05:36:00Z"
    assert all(empty[k] is None for k in ("t21_5", "lat", "lon", "half_angle", "speed", "type", "earth_arrival"))
    assert empty["earth_directed"] is False and empty["linked"] == []


def test_normalize_tolerates_broken_input():
    raw = [
        None,
        {"startTime": "2020-01-01T00:00Z"},
        {"activityID": "A", "startTime": "garbage", "linkedEvents": [None, {}, {"activityID": "X"}],
         "cmeAnalyses": [{"isMostAccurate": False, "speed": 500.0, "latitude": 1.0},
                         {"isMostAccurate": False, "speed": None, "latitude": 2.0},
                         None]},
        {"activityID": "B", "linkedEvents": None, "cmeAnalyses": [
            {"isMostAccurate": True, "speed": "fast", "enlilList": [{"isEarthGB": True}]}]},
        {"activityID": "C", "cmeAnalyses": [{"isMostAccurate": True, "enlilList": [
            {"modelCompletionTime": "2024-05-09T00:00Z", "estimatedShockArrivalTime": "2024-05-12T00:00Z"},
            {"modelCompletionTime": "2024-05-10T00:00Z", "estimatedShockArrivalTime": "2024-05-11T00:00Z"},
            {"modelCompletionTime": "2024-05-11T00:00Z", "estimatedShockArrivalTime": None},
            {"modelCompletionTime": "2024-05-11T00:00Z"},
        ]}]},
    ]
    a, b, c = normalize_cmes(raw)
    assert c["earth_arrival"] == "2024-05-11T00:00:00Z" and c["earth_directed"] is True
    assert a["start"] is None and a["speed"] == 500.0 and a["lat"] == 1.0 and a["linked"] == ["X"]
    assert b["speed"] is None and b["earth_directed"] is True and b["earth_arrival"] is None and b["linked"] == []


def test_normalize_storms():
    s, g = normalize_storms(GST + [{"gstID": None}, {"gstID": "G", "allKpIndex": None, "linkedEvents": None}])
    assert (s["id"], s["start"], s["kp_max"]) == ("2024-05-10T15:00:00-GST-001", "2024-05-10T15:00:00Z", 9.0)
    assert "2024-05-08T05:36:00-CME-001" in s["linked"]
    assert g == {"id": "G", "start": None, "kp_max": None, "linked": []}


@pytest.mark.parametrize("start,end", [
    ("2024-5-1", "2024-05-02"), ("20240501", "20240502"), ("2009-12-31", "2010-01-02"),
    ("2024-05-10", "2024-05-09"), ("2024-01-01", "2024-02-02"), ("2024-02-30", "2024-03-01"), (None, "2024-01-01"),
    ("2026-10-27", "2026-10-28"),
])
def test_invalid_window(start, end):
    with pytest.raises(ValueError):
        build.check_window(start, end, NOW.date())


def test_valid_window_edges():
    build.check_window("2010-01-01", "2010-02-01", NOW.date())
    build.check_window("2024-05-10", "2024-05-10", NOW.date())
    build.check_window("2026-10-26", "2026-10-30", NOW.date())


def fake(down=()):
    calls = []

    def fetch(url):
        calls.append(url)
        if any(d in url for d in down):
            raise SourceError(f"{url}: caído")
        return CME if "CME" in url else GST
    return fetch, calls


def test_payload_primary():
    fetch, calls = fake()
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert all("ccmc.gsfc.nasa.gov" in u for u in calls) and len(calls) == 3
    assert p["source"]["ok"] and p["storms_source"]["ok"]
    assert p["source"]["latest_sample"] == "2024-05-08T12:24:00Z"
    assert len(p["cmes"]) == 3 and p["storms"][0]["kp_max"] == 9.0
    assert (p["start"], p["end"], p["generated_at"]) == ("2024-05-08", "2024-05-12", "2026-10-26T12:00:00Z")


def test_payload_fallback_hides_key(monkeypatch):
    monkeypatch.setenv("NASA_API_KEY", "s3cret")
    fetch, calls = fake(down=("ccmc.gsfc.nasa.gov",))
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert p["source"]["ok"] and len(p["cmes"]) == 3
    assert any(u.startswith("https://api.nasa.gov/DONKI/CME?") and "api_key=s3cret" in u for u in calls)
    fetch, _ = fake(down=("ccmc.gsfc.nasa.gov", "api.nasa.gov"))
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert "s3cret" not in json.dumps(p)


def test_payload_both_down():
    fetch, _ = fake(down=("ccmc", "api.nasa.gov"))
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert p["source"]["ok"] is False and p["cmes"] == [] and p["source"]["error"]
    assert p["storms_source"]["ok"] is False and p["storms"] == []


def test_payload_storms_down_only():
    fetch, _ = fake(down=("GST",))
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert p["source"]["ok"] and len(p["cmes"]) == 3
    assert p["storms_source"]["ok"] is False and p["storms"] == []


def test_donki_fetch_empty_body(monkeypatch):
    monkeypatch.setattr(build, "get_text", lambda url, timeout: "")
    assert build.donki_fetch("u") == []
    monkeypatch.setattr(build, "get_text", lambda url, timeout: "<html>")
    with pytest.raises(SourceError):
        build.donki_fetch("u")


def test_write_cases(tmp_path):
    fetch, _ = fake()
    out = tmp_path / "x" / "cases.json"
    r = cases.write_cases(out, fetch, lambda: NOW)
    saved = json.loads(out.read_text(encoding="utf-8"))
    assert saved == r and saved["generated_at"] == "2026-10-26T12:00:00Z"
    assert [c["id"] for c in saved["cases"]] == [c["id"] for c in cases.CASES]
    assert all(len(c["cmes"]) == 3 and c["storms"] and c["summary_es"] and c["summary_en"] for c in saved["cases"])
    assert all("sep_risk" in m for c in saved["cases"] for m in c["cmes"])


def test_cases_cli_source_down(tmp_path, monkeypatch):
    def down(url, timeout):
        raise SourceError(f"{url}: caído")

    monkeypatch.setattr(build, "get_text", down)
    out = tmp_path / "cases.json"
    assert main(["cases", "--out", str(out)]) == 1
    assert not out.exists()


def test_truncated_response_is_source_error(monkeypatch):
    def urlopen(req, timeout):
        raise http.client.IncompleteRead(b"[{", 100)

    monkeypatch.setattr(sentinel_http.urllib.request, "urlopen", urlopen)
    p = build.cme_payload(build.donki_fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert p["source"]["ok"] is False and p["cmes"] == []
    assert "IncompleteRead" in p["source"]["error"]


def test_case_windows_are_valid():
    for c in cases.CASES:
        build.check_window(c["start"], c["end"], NOW.date())
        assert c["start"] <= c["focus"] <= c["end"]


def test_payload_sep_risk():
    fetch, _ = fake()
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert p["flares_source"]["ok"]
    assert all(c["sep_risk"] is None or c["sep_risk"]["level"] in sep.LEVELS for c in p["cmes"])
    assert any(c["sep_risk"] for c in p["cmes"])
    fetch, _ = fake(down=("FLR",))
    p = build.cme_payload(fetch, "2024-05-08", "2024-05-12", lambda: NOW)
    assert p["flares_source"]["ok"] is False and all(c["sep_risk"] is None for c in p["cmes"])
