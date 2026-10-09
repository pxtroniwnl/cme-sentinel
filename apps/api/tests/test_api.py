from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from apps.api.core.config import Settings, get_settings
from apps.api.main import app
from apps.api.tests import factories


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        data_dir=tmp_path,
        omni_dir=tmp_path / "omni",
        donki_dir=tmp_path / "donki",
        gp_history_dirs=[tmp_path / "gp_history"],
        satellite_catalog=tmp_path / "psatcat.tsv",
        research_mode=False,
        enable_scheduler=False,
    )


@pytest.fixture
def client(settings) -> Iterator[TestClient]:
    app.dependency_overrides[get_settings] = lambda: settings
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_cmes_endpoint_exposes_cone_and_derives_earth_directed(client, settings) -> None:
    factories.write_cme_parquet(
        settings.donki_dir / "CME" / "year=2022" / "part-00000.parquet",
        [
            factories.cme("A", "2022-01-01T00:00Z", [factories.analysis(0.0, 0.0, 30.0, 800.0)]),
            factories.cme("B", "2022-01-02T00:00Z", [factories.analysis(-70.0, 120.0, 5.0, 300.0)]),
        ],
    )
    response = client.get(
        "/api/cmes", params={"start": "2022-01-01T00:00Z", "end": "2022-01-03T00:00Z"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["count"] == 2
    assert body["items"][0]["analysis"]["half_angle"] == 30.0
    assert body["items"][0]["earth_directed"] is True
    assert body["items"][1]["earth_directed"] is False


def test_omni_range_marks_storm_by_sym_h_and_ae(client, settings) -> None:
    factories.write_omni_parquet(
        settings.omni_dir / "year=2022" / "part-00000.parquet",
        [
            {"epoch": "2022-01-01T00:00:00Z", "sym_h": 10.0, "ae": 200.0, "bz": -1.0},
            {"epoch": "2022-01-01T01:00:00Z", "sym_h": -120.0, "ae": 1500.0, "bz": -22.0},
            {"epoch": "2022-01-01T02:00:00Z", "sym_h": -10.0, "ae": 300.0, "bz": -3.0},
        ],
    )
    response = client.get(
        "/api/omni/range", params={"start": "2022-01-01T00:00Z", "end": "2022-01-01T03:00Z"}
    )
    assert response.status_code == 200
    items = response.json()["items"]
    assert [p["is_storm"] for p in items] == [False, True, False]
    assert items[1]["bz_gsm_min"] == -22.0
    assert items[0]["proton_data_quality"] == "null"


DONKI_ID = "2022-01-01T00:00Z-CME-001"


def _spy_years(monkeypatch) -> list[int]:
    from apps.api.services.cme_service import CmeService

    scanned: list[int] = []
    original = CmeService.list_cmes

    def spy(self, start, end, **kwargs):
        scanned.append(start.year)
        return original(self, start, end, **kwargs)

    monkeypatch.setattr(CmeService, "list_cmes", spy)
    return scanned


def test_get_cme_scans_only_the_neighbouring_years(settings, monkeypatch) -> None:
    """`get_cme` acota por año a partir del id; sin eso lee 111 años de Parquet."""
    factories.write_cme_parquet(
        settings.donki_dir / "CME" / "year=2022" / "part-00000.parquet",
        [factories.cme(DONKI_ID, "2022-01-01T00:00Z", [factories.analysis()])],
    )
    scanned = _spy_years(monkeypatch)

    from apps.api.services.cme_service import CmeService

    assert CmeService(settings).get_cme(DONKI_ID) is not None
    # 2021 no coincide, 2022 coincide: se detiene sin leer 2023.
    assert scanned == [2021, 2022]


def test_get_cme_falls_back_to_full_scan_for_unparseable_ids(settings, monkeypatch) -> None:
    factories.write_cme_parquet(
        settings.donki_dir / "CME" / "year=2022" / "part-00000.parquet",
        [factories.cme("A", "2022-01-01T00:00Z", [factories.analysis()])],
    )
    scanned = _spy_years(monkeypatch)

    from apps.api.services.cme_service import CmeService

    assert CmeService(settings).get_cme("A") is not None
    assert scanned == [1990]


def test_get_cme_returns_none_for_unknown_id(settings) -> None:
    factories.write_cme_parquet(
        settings.donki_dir / "CME" / "year=2022" / "part-00000.parquet",
        [factories.cme(DONKI_ID, "2022-01-01T00:00Z", [factories.analysis()])],
    )
    from apps.api.services.cme_service import CmeService

    assert CmeService(settings).get_cme("2019-05-05T00:00Z-CME-999") is None


def test_omni_range_rejects_inverted_range(client) -> None:
    response = client.get(
        "/api/omni/range", params={"start": "2022-01-02T00:00Z", "end": "2022-01-01T00:00Z"}
    )
    assert response.status_code == 422


def test_tle_snapshot_exposes_delta_days(client, settings) -> None:
    factories.write_gp_history_parquet(
        settings.gp_history_dirs[0] / "year=2022" / "part-00000.parquet",
        [
            {
                "norad_id": 25544,
                "epoch": "2022-02-01T00:00:00Z",
                "line1": factories.TLE_LINE,
                "line2": factories.TLE_LINE2,
                "decay_date": "",
            },
            {
                "norad_id": 99999,
                "epoch": "2022-02-01T00:00:00Z",
                "line1": factories.TLE_LINE,
                "line2": factories.TLE_LINE2,
                "decay_date": "2022-03-01",
            },
        ],
    )
    response = client.get("/api/tles/snapshot", params={"at": "2022-02-02T00:00Z"})
    assert response.status_code == 200
    body = response.json()
    assert body["count"] == 2
    first = next(i for i in body["items"] if i["norad_id"] == 25544)
    assert first["delta_days_to_epoch"] == 1.0
    assert first["decay_date"] is None


def test_risk_endpoint_returns_independent_layers(client, settings) -> None:
    factories.write_cme_parquet(
        settings.donki_dir / "CME" / "year=2022" / "part-00000.parquet",
        [factories.cme("A", "2022-02-01T00:00Z", [factories.analysis(0.0, 0.0, 45.0, 900.0)])],
    )
    factories.write_omni_parquet(
        settings.omni_dir / "year=2022" / "part-00000.parquet",
        [
            {
                "epoch": f"2022-02-0{d} {h}:00:00Z".replace(" ", "T"),
                "sym_h": -150.0,
                "ae": 1800.0,
                "bz": -25.0,
            }
            for d in range(2, 6)
            for h in range(0, 24, 2)
        ],
    )
    factories.write_gp_history_parquet(
        settings.gp_history_dirs[0] / "year=2022" / "part-00000.parquet",
        [
            {
                "norad_id": 25544,
                "epoch": "2022-02-03T00:00:00Z",
                "line1": factories.TLE_LINE,
                "line2": factories.TLE_LINE2,
                "periapsis_alt": 400.0,
                "apogee_alt": 420.0,
            }
        ],
    )
    response = client.get("/api/risk/cme/A")
    assert response.status_code == 200
    body = response.json()
    assert body["cme"]["earth_directed"] is True
    assert body["satellites"][0]["norad_id"] == 25544
    assert "drag" in body["satellites"][0]
    assert "sep" in body["satellites"][0]
    assert body["sep_layer"]["probabilistic"] is True
    assert body["geomagnetic_context"]["min_sym_h"] == -150.0


def test_risk_endpoint_404_for_unknown_cme(client) -> None:
    assert client.get("/api/risk/cme/NOPE").status_code == 404


def test_research_mode_header_is_echoed(client) -> None:
    response = client.get("/health", headers={"X-Research-Mode": "true"})
    assert response.headers["X-Research-Mode"] == "true"
    plain = client.get("/health")
    assert plain.headers["X-Research-Mode"] == "false"


def test_data_source_header_on_api_routes(client) -> None:
    response = client.get(
        "/api/cmes", params={"start": "2022-01-01T00:00Z", "end": "2022-01-02T00:00Z"}
    )
    assert "DONKI" in response.headers["X-Data-Source"]


def test_research_mode_snapshot_exposes_traceability_metadata(client, settings) -> None:
    """Modo investigación: headers y payload cargan la trazabilidad TLE."""
    factories.write_gp_history_parquet(
        settings.gp_history_dirs[0] / "year=2022" / "part-00000.parquet",
        [
            {
                "norad_id": 25544,
                "epoch": "2022-02-01T00:00:00Z",
                "line1": factories.TLE_LINE,
                "line2": factories.TLE_LINE2,
                "decay_date": "",
            }
        ],
    )
    response = client.get(
        "/api/tles/snapshot",
        params={"at": "2022-02-02T00:00Z"},
        headers={"X-Research-Mode": "true"},
    )
    assert response.status_code == 200
    assert response.headers["X-Research-Mode"] == "true"
    assert response.headers["X-Data-Source"] == "DONKI|OMNI_HRO_5MIN|Space-Track gp_history"
    assert response.headers["X-Data-Available"] in {"true", "false"}

    item = next(i for i in response.json()["items"] if i["norad_id"] == 25544)
    assert item["tle_source"] == "gp_history"
    assert item["epoch"] == "2022-02-01T00:00:00Z"
    assert item["delta_days_to_epoch"] == 1.0
    assert item["line1"] == factories.TLE_LINE
    assert item["line2"] == factories.TLE_LINE2


def test_research_mode_risk_exposes_tle_trace_metadata(client, settings) -> None:
    """Modo investigación: el riesgo por satélite traza el TLE usado."""
    factories.write_cme_parquet(
        settings.donki_dir / "CME" / "year=2022" / "part-00000.parquet",
        [factories.cme("A", "2022-02-01T00:00Z", [factories.analysis(0.0, 0.0, 45.0, 900.0)])],
    )
    factories.write_omni_parquet(
        settings.omni_dir / "year=2022" / "part-00000.parquet",
        [
            {
                "epoch": f"2022-02-0{d} {h}:00:00Z".replace(" ", "T"),
                "sym_h": -150.0,
                "ae": 1800.0,
                "bz": -25.0,
            }
            for d in range(2, 6)
            for h in range(0, 24, 2)
        ],
    )
    factories.write_gp_history_parquet(
        settings.gp_history_dirs[0] / "year=2022" / "part-00000.parquet",
        [
            {
                "norad_id": 25544,
                "epoch": "2022-02-03T00:00:00Z",
                "line1": factories.TLE_LINE,
                "line2": factories.TLE_LINE2,
                "periapsis_alt": 400.0,
                "apogee_alt": 420.0,
            }
        ],
    )
    response = client.get("/api/risk/cme/A", headers={"X-Research-Mode": "true"})
    assert response.status_code == 200
    assert response.headers["X-Research-Mode"] == "true"

    trace = response.json()["satellites"][0]["tle_trace"]
    assert trace["tle_source"] == "gp_history"
    assert trace["tle_epoch"] == "2022-02-03T00:00:00Z"
    assert isinstance(trace["delta_days_to_tle"], float)
    assert trace["delta_days_to_tle"] >= 0


def test_empty_sources_do_not_crash(client) -> None:
    response = client.get(
        "/api/cmes", params={"start": "2022-01-01T00:00Z", "end": "2022-01-02T00:00Z"}
    )
    assert response.status_code == 200
    assert response.json()["count"] == 0
