"""Tests for catalogue scopes and the risk cache.

Both exist because of integration bugs found after the API was written:

* a filtered download lands in `data/gp_history_<scope>/`, so a service
  pointed at `data/gp_history/` alone never sees the data just downloaded;
* `RedisCache` shipped with no consumer, so the documented cache did nothing.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import pytest
from cme_sentinel_data_access.cache import RedisCache, parse_redis_url, stable_key

from apps.api.core.config import Settings
from apps.api.services.risk_service import RiskService
from apps.api.services.tle_service import TleService
from apps.api.tests import factories


@pytest.fixture(autouse=True)
def _isolate_data_dir(tmp_path, monkeypatch) -> None:
    """Keep catalogue writes inside tmp_path.

    Without this, `fetch_window` creates `year=YYYY/` under the real `data/`,
    and a leftover empty directory makes the API report `available: true` for
    a scope that holds no rows at all.
    """
    import fetch_gp_history as fgh

    monkeypatch.setattr(fgh, "DATA_DIR", tmp_path)
    monkeypatch.setattr(fgh, "OUT_DIR", tmp_path / "gp_history")
    monkeypatch.setattr(fgh, "PROGRESS_FILE", tmp_path / ".progress.json")


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        data_dir=tmp_path,
        omni_dir=tmp_path / "omni",
        donki_dir=tmp_path / "donki",
        gp_history_dirs=[tmp_path / "gp_history", tmp_path / "gp_history_starlink"],
        satellite_catalog=tmp_path / "psatcat.tsv",
        redis_url=None,
        enable_scheduler=False,
    )


def write_tle(directory: Path, year: int, norad_id: int, epoch: str) -> None:
    factories.write_gp_history_parquet(
        directory / f"year={year}" / "part-00000.parquet",
        [
            {
                "norad_id": norad_id,
                "epoch": epoch,
                "line1": factories.TLE_LINE,
                "line2": factories.TLE_LINE2,
            }
        ],
    )


# ---------------------------------------------------------------------------
# Catalogue scopes
# ---------------------------------------------------------------------------


def test_reads_from_every_configured_scope(settings, tmp_path) -> None:
    write_tle(tmp_path / "gp_history", 2022, 25544, "2022-02-01T00:00:00Z")
    write_tle(tmp_path / "gp_history_starlink", 2022, 43013, "2022-02-01T00:00:00Z")

    records = TleService(settings).snapshot(datetime(2022, 2, 2, tzinfo=UTC))

    assert {r.norad_id for r in records} == {25544, 43013}


def test_a_filtered_scope_alone_is_enough(settings, tmp_path) -> None:
    """The Starlink scope is the one a filtered download actually writes."""
    write_tle(tmp_path / "gp_history_starlink", 2022, 43013, "2022-02-01T00:00:00Z")

    records = TleService(settings).snapshot(datetime(2022, 2, 2, tzinfo=UTC))

    assert [r.norad_id for r in records] == [43013]


def test_service_is_available_when_any_scope_has_parquet(settings, tmp_path) -> None:
    assert not TleService(settings).available
    write_tle(tmp_path / "gp_history_starlink", 2022, 43013, "2022-02-01T00:00:00Z")
    assert TleService(settings).available


def test_an_aborted_download_does_not_count_as_available(settings, tmp_path) -> None:
    """The collector creates `year=YYYY/` before writing the first batch.

    An aborted run therefore leaves an empty tree behind, and reporting that
    as available would tell the client the catalogue is ready when there is
    nothing to read.
    """
    (tmp_path / "gp_history_starlink" / "year=2022").mkdir(parents=True)
    assert not TleService(settings).available
    assert TleService(settings).snapshot(datetime(2022, 2, 2, tzinfo=UTC)) == []


def test_same_norad_in_two_scopes_resolves_to_the_closest_epoch(settings, tmp_path) -> None:
    write_tle(tmp_path / "gp_history", 2022, 25544, "2022-02-01T00:00:00Z")
    write_tle(tmp_path / "gp_history_starlink", 2022, 25544, "2022-02-05T00:00:00Z")

    at = datetime(2022, 2, 5, 12, tzinfo=UTC)
    records = TleService(settings).snapshot(at)

    assert len(records) == 1
    assert records[0].epoch == datetime(2022, 2, 5, tzinfo=UTC)


def test_scope_order_does_not_change_the_answer(settings, tmp_path) -> None:
    write_tle(tmp_path / "gp_history", 2022, 25544, "2022-02-01T00:00:00Z")
    write_tle(tmp_path / "gp_history_starlink", 2022, 25544, "2022-02-05T00:00:00Z")

    at = datetime(2022, 2, 1, 6, tzinfo=UTC)
    forward = TleService(settings).snapshot(at)
    reversed_settings = Settings(
        **{**settings.model_dump(), "gp_history_dirs": list(reversed(settings.gp_history_dirs))}
    )
    backward = TleService(reversed_settings).snapshot(at)

    assert forward[0].epoch == backward[0].epoch == datetime(2022, 2, 1, tzinfo=UTC)


def test_missing_scope_directories_are_skipped_silently(settings, tmp_path) -> None:
    write_tle(tmp_path / "gp_history_starlink", 2022, 43013, "2022-02-01T00:00:00Z")
    assert (tmp_path / "gp_history").exists() is False

    records = TleService(settings).snapshot(datetime(2022, 2, 2, tzinfo=UTC))

    assert [r.norad_id for r in records] == [43013]


# ---------------------------------------------------------------------------
# Cache key determinism
# ---------------------------------------------------------------------------


def test_stable_key_ignores_key_order() -> None:
    assert stable_key("risk", {"a": 1, "b": 2}) == stable_key("risk", {"b": 2, "a": 1})


def test_stable_key_separates_namespaces() -> None:
    assert stable_key("risk", {"a": 1}) != stable_key("omni", {"a": 1})


def test_stable_key_changes_with_the_payload() -> None:
    assert stable_key("risk", {"norad_ids": [1]}) != stable_key("risk", {"norad_ids": [2]})


def test_parse_redis_url_extracts_host_port_and_db() -> None:
    parsed = parse_redis_url("redis://user:secret@cache-host:6380/3")
    assert parsed["host"] == "cache-host"
    assert parsed["port"] == 6380
    assert parsed["db"] == 3
    assert parsed["password"] == "secret"


# ---------------------------------------------------------------------------
# Cache behaviour without a server
# ---------------------------------------------------------------------------


def test_cache_is_a_noop_without_a_url() -> None:
    cache = RedisCache(None)
    assert not cache.available
    assert cache.get("risk", {"a": 1}) is None
    assert cache.set("risk", {"a": 1}, {"b": 2}) is False


def test_cache_is_a_noop_when_the_server_is_unreachable() -> None:
    cache = RedisCache("redis://127.0.0.1:1/0", ttl_seconds=1)
    assert not cache.available
    assert cache.get("risk", {"a": 1}) is None


class _FakeRedis:
    def __init__(self) -> None:
        self.store: dict[str, str] = {}
        self.ttl: dict[str, int] = {}

    def get(self, key: str):
        return self.store.get(key)

    def set(self, key: str, value: str, ex: int | None = None) -> None:
        self.store[key] = value
        self.ttl[key] = ex or 0


class _StubCache(RedisCache):
    """Real key handling, in-memory storage."""

    def __init__(self) -> None:
        self.url = "stub"
        self.ttl_seconds = 60
        self._client = _FakeRedis()


def test_cache_round_trips_a_value() -> None:
    cache = _StubCache()
    assert cache.get("risk", {"a": 1}) is None
    assert cache.set("risk", {"a": 1}, {"level": 2})
    assert cache.get("risk", {"a": 1}) == {"level": 2}


def test_cache_respects_the_ttl_it_was_given() -> None:
    cache = _StubCache()
    cache.set("risk", {"a": 1}, {"level": 1})
    key = stable_key("risk", {"a": 1})
    assert cache._client.ttl[key] == 60


# ---------------------------------------------------------------------------
# RiskService wiring
# ---------------------------------------------------------------------------


def test_risk_service_reports_whether_it_can_cache(settings) -> None:
    assert not RiskService(settings).cache_available


def test_risk_service_serves_a_cached_result_without_touching_parquet(settings) -> None:
    cache = _StubCache()
    service = RiskService(settings, cache=cache)
    payload = {"level": 3, "satellites": []}

    assert cache.set(RiskService.CACHE_NAMESPACE, {"activity_id": "X", "norad_ids": None}, payload)
    assert service.assess_cme("X") == payload


def test_risk_cache_key_separates_norad_subsets(settings) -> None:
    """A request for one NORAD must not be served another subset's result."""
    cache = _StubCache()
    cache.set("risk", {"activity_id": "X", "norad_ids": [1]}, {"level": 1})
    cache.set("risk", {"activity_id": "X", "norad_ids": [2]}, {"level": 2})

    service = RiskService(settings, cache=cache)
    assert service.assess_cme("X", [1]) == {"level": 1}
    assert service.assess_cme("X", [2]) == {"level": 2}


def test_risk_cache_key_ignores_norad_order(settings) -> None:
    cache = _StubCache()
    cache.set("risk", {"activity_id": "X", "norad_ids": [1, 2]}, {"level": 2})

    assert RiskService(settings, cache=cache).assess_cme("X", [2, 1]) == {"level": 2}


def test_risk_cache_does_not_serve_an_unfiltered_result_to_a_filtered_request(settings) -> None:
    cache = _StubCache()
    cache.set("risk", {"activity_id": "X", "norad_ids": None}, {"level": 0})

    # No real Parquet, so a miss must fall through and return None, not the
    # unfiltered cached payload.
    assert RiskService(settings, cache=cache).assess_cme("X", [1]) is None
