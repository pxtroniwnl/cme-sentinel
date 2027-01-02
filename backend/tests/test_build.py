import json
import threading
from datetime import datetime, timezone
from pathlib import Path

import pytest

from sentinel import build
from sentinel.__main__ import main
from sentinel.http import SourceError

FIX = Path(__file__).parent / "fixtures"
NOW = datetime(2026, 10, 26, 12, 0, tzinfo=timezone.utc)

BY_URL = {
    build.GP_URL: json.loads((FIX / "gp_active.json").read_text()),
    build.SATCAT_URL: (FIX / "satcat.csv").read_text(),
    build.SWPC["swpc_wind"]: json.loads((FIX / "rtsw_wind_1m.json").read_text()),
    build.SWPC["swpc_mag"]: json.loads((FIX / "rtsw_mag_1m.json").read_text()),
    build.SWPC["swpc_kp"]: json.loads((FIX / "kp.json").read_text()),
    build.SWPC["swpc_protons"]: json.loads((FIX / "protons.json").read_text()),
    build.XRAY_URL: json.loads((FIX / "hazard_swpc.json").read_text())["flares"],
}


def fake(down=()):
    def fetch(url):
        if url in down or "DONKI" in url:
            raise SourceError(f"{url}: caído")
        return BY_URL[url]
    return fetch


def test_write_catalog(tmp_path):
    r = build.write_catalog(tmp_path / "a" / "b", fake(), lambda: NOW)
    saved = json.loads((tmp_path / "a" / "b" / "catalog.json").read_text())
    assert saved == r
    assert r["source"]["ok"] and len(r["objects"]) == 3
    assert r["source"]["latest_sample"].endswith("Z")
    assert r["generated_at"] == "2026-10-26T12:00:00Z"
    assert not list(tmp_path.rglob("*.tmp"))


def test_catalog_down_exits_nonzero(tmp_path, monkeypatch):
    monkeypatch.setattr(build.write_catalog, "__defaults__", (fake(down=(build.GP_URL,)), build.utcnow))
    assert main(["catalog", "--out", str(tmp_path)]) == 1
    assert not (tmp_path / "catalog.json").exists()


def test_catalog_down_raises(tmp_path):
    with pytest.raises(SourceError):
        build.write_catalog(tmp_path, fake(down=(build.SATCAT_URL,)), lambda: NOW)
    assert not (tmp_path / "catalog.json").exists()


def test_all_sources_ok():
    p = build.spaceweather_payload(fake(), lambda: NOW)
    assert all(s["ok"] and s["latest_sample"].endswith("Z") for s in p["sources"].values())
    assert set(p["sources"]) == {*build.SWPC, "swpc_xray"}
    assert p["generated_at"] == "2026-10-26T12:00:00Z"


def test_one_source_down_keeps_others():
    p = build.spaceweather_payload(fake(down=(build.SWPC["swpc_kp"],)), lambda: NOW)
    assert p["sources"]["swpc_kp"]["ok"] is False
    assert p["sources"]["swpc_kp"]["error"]
    assert all(p["sources"][k]["ok"] for k in ("swpc_wind", "swpc_mag", "swpc_protons"))
    assert p["latest"]["kp"] is None


def test_default_fetch_dispatch(monkeypatch):
    monkeypatch.setattr(build, "get_text", lambda u: "text")
    monkeypatch.setattr(build, "get_json", lambda u: "json")
    assert build.default_fetch("x.csv") == "text"
    assert build.default_fetch("x.json") == "json"


@pytest.mark.parametrize("bad", [{"time_tag": "garbage", "Kp": 3}, {"Kp": 3}, "x"])
def test_malformed_feed_marks_source_down(bad):
    kp = build.SWPC["swpc_kp"]
    base = fake()

    def fetch(url):
        return BY_URL[kp] + [bad] if url == kp else base(url)

    p = build.spaceweather_payload(fetch, lambda: NOW)
    assert p["sources"]["swpc_kp"]["ok"] is False
    assert p["sources"]["swpc_kp"]["error"]
    assert all(p["sources"][k]["ok"] for k in ("swpc_wind", "swpc_mag", "swpc_protons"))
    assert p["latest"]["kp"] is None


def test_wind_latest_sample_ignores_inactive_spacecraft():
    wind = build.SWPC["swpc_wind"]
    rows = BY_URL[wind]
    active = max((r["time_tag"] for r in rows if r.get("active")), default=None)
    ghost = dict(rows[0], active=False, time_tag="2099-01-01T00:00:00")
    base = fake()

    def fetch(url):
        return rows + [ghost] if url == wind else base(url)

    p = build.spaceweather_payload(fetch, lambda: NOW)
    assert active is not None
    assert p["sources"]["swpc_wind"]["latest_sample"] < "2099"


@pytest.mark.parametrize("rows", [None, {"error": "x"}, ["x"]])
def test_xray_feed_down_is_reported_not_silent(rows):
    base = fake(down=(build.XRAY_URL,))
    p = build.spaceweather_payload(lambda url: rows if rows is not None and url == build.XRAY_URL else base(url), lambda: NOW)
    assert p["flare_alert"] is None
    assert p["sources"]["swpc_xray"]["ok"] is False and p["sources"]["swpc_xray"]["error"]
    assert all(p["sources"][k]["ok"] for k in build.SWPC)


def test_spaceweather_feeds_are_fetched_in_parallel():
    together = threading.Barrier(len(build.SWPC) + 1, timeout=5)
    base = fake()

    def fetch(url):
        if "DONKI" not in url:
            together.wait()
        return base(url)

    p = build.spaceweather_payload(fetch, lambda: NOW)
    assert all(s["ok"] for s in p["sources"].values())
