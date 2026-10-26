import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path

from sentinel.http import SourceError

ROOT = Path(__file__).resolve().parents[2]


def load(name):
    spec = importlib.util.spec_from_file_location(f"api_{name}", ROOT / "api" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_spaceweather_cache_header_and_partial_ok():
    sw = load("spaceweather")

    def fetch(url):
        if "k-index" in url:
            raise SourceError("caido")
        return []

    status, headers, body = sw.respond(fetch, lambda: datetime(2026, 10, 26, tzinfo=timezone.utc))
    assert status == 200
    assert "s-maxage=300" in headers["Cache-Control"]
    assert json.loads(body)["sources"]["swpc_kp"]["ok"] is False


def test_cme_status_codes_and_headers():
    cme = load("cme")
    now = lambda: datetime(2026, 10, 26, 12, tzinfo=timezone.utc)
    urls = []

    def fetch(url):
        urls.append(url)
        return []

    status, headers, body = cme.respond("", fetch, now)
    assert status == 200
    assert headers["Cache-Control"] == "public, s-maxage=1800, stale-while-revalidate=3600"
    p = json.loads(body)
    assert (p["start"], p["end"]) == ("2026-09-26", "2026-10-26")
    assert "startDate=2026-09-26&endDate=2026-10-26" in urls[0]

    status, _, body = cme.respond("start=2024-05-08&end=2024-05-12", fetch, now)
    assert status == 200 and json.loads(body)["start"] == "2024-05-08"

    for q in ("start=2024-01-01&end=2024-03-01", "start=abc", "start=2009-01-01&end=2009-01-02"):
        status, headers, body = cme.respond(q, fetch, now)
        assert status == 400 and headers["Cache-Control"] == "no-store" and "error" in json.loads(body)

    def down(url):
        raise SourceError("caido")

    status, headers, body = cme.respond("start=2024-05-08&end=2024-05-12", down, now)
    assert status == 200 and json.loads(body)["source"]["ok"] is False
    assert headers["Cache-Control"] == "public, s-maxage=60"

    def gst_down(url):
        if "GST" in url:
            raise SourceError("caido")
        return []

    status, headers, body = cme.respond("start=2024-05-08&end=2024-05-12", gst_down, now)
    p = json.loads(body)
    assert status == 200 and p["source"]["ok"] and p["storms_source"]["ok"] is False
    assert headers["Cache-Control"] == "public, s-maxage=60"


def test_cme_start_only_defaults_end():
    cme = load("cme")
    now = lambda: datetime(2026, 10, 26, 12, tzinfo=timezone.utc)
    for q, end in (("start=2024-05-01", "2024-05-31"), ("start=2026-10-20", "2026-10-26")):
        status, _, body = cme.respond(q, lambda url: [], now)
        assert status == 200 and json.loads(body)["end"] == end
    assert cme.respond("start=2026-11-01", lambda url: [], now)[0] == 400
    assert cme.respond("start=nope", lambda url: [], now)[0] == 400


def test_refresh_rejects_without_secret():
    rf = load("refresh")
    env = {"CRON_SECRET": "y", "DEPLOY_HOOK_URL": "http://h"}
    post = lambda url: 200
    assert rf.respond(None, env, post)[0] == 401
    assert rf.respond("Bearer x", env, post)[0] == 401
    assert rf.respond("Bearer y", {"DEPLOY_HOOK_URL": "http://h"}, post)[0] == 401
    assert rf.respond("Bearer ", {"CRON_SECRET": "", "DEPLOY_HOOK_URL": "http://h"}, post)[0] == 401


def test_refresh_triggers_hook():
    rf = load("refresh")
    calls = []
    env = {"CRON_SECRET": "y", "DEPLOY_HOOK_URL": "http://h"}
    status, headers, body = rf.respond("Bearer y", env, lambda u: calls.append(u) or 201)
    assert status == 200 and calls == ["http://h"]
    assert json.loads(body) == {"triggered": True}
    assert headers["Cache-Control"] == "no-store"


def test_refresh_hook_failure_is_502():
    rf = load("refresh")
    env = {"CRON_SECRET": "y", "DEPLOY_HOOK_URL": "http://h"}

    def post(u):
        raise OSError("http://h secreto")

    status, _, body = rf.respond("Bearer y", env, post)
    assert status == 502 and b"http://h" not in body


def test_refresh_missing_hook_or_bad_status_is_502():
    rf = load("refresh")
    assert rf.respond("Bearer y", {"CRON_SECRET": "y"}, lambda u: 200)[0] == 502
    env = {"CRON_SECRET": "y", "DEPLOY_HOOK_URL": "http://h"}
    assert rf.respond("Bearer y", env, lambda u: 500)[0] == 502
