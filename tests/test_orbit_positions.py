"""The Time Machine must actually move satellites.

Regression module for the "satellites are frozen" bug: the positions endpoint
has to propagate each TLE with SGP4 to the requested instant `at`, not report
the TLE epoch position. Reads real `data/gp_history*` catalogues and skips
when they are absent, like `test_gotchas_e2e.py`.
"""

from __future__ import annotations

from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
GP_HISTORY = PROJECT_ROOT / "data" / "gp_history"
GP_HISTORY_STARLINK = PROJECT_ROOT / "data" / "gp_history_starlink"

pytest.importorskip("fastapi")

from fastapi.testclient import TestClient  # noqa: E402


def _require_data() -> None:
    if not any(p.exists() for p in (GP_HISTORY, GP_HISTORY_STARLINK)):
        pytest.skip("gp_history catalogue not on disk")


@pytest.fixture(scope="module")
def client() -> TestClient:
    from apps.api.main import app

    return TestClient(app)


def test_positions_are_propagated_to_requested_instant(client: TestClient) -> None:
    _require_data()
    resp = client.get(
        "/api/satellites/positions",
        params={"at": "2022-02-05T12:00:00Z", "limit": 5},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["at"].endswith("Z"), "el instante devuelto debe ser ISO-8601 UTC"
    assert body["count"] > 0, "sin posiciones no hay Time Machine"
    item = body["items"][0]
    assert item["propagated"] is True, f"SGP4 no propagó: {item}"
    assert item["error"] is None, item["error"]
    assert item["latitude_deg"] is not None
    assert item["longitude_deg"] is not None
    assert item["altitude_km"] is not None


def test_satellite_moves_when_time_advances(client: TestClient) -> None:
    _require_data()
    params = {"limit": 5, "norad_ids": [44238]}
    first = client.get("/api/satellites/positions", params={"at": "2022-02-05T12:00:00Z", **params})
    second = client.get(
        "/api/satellites/positions", params={"at": "2022-02-05T13:00:00Z", **params}
    )
    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text

    a = first.json()["items"]
    b = second.json()["items"]
    if not a or not b:
        pytest.skip("NORAD 44238 fuera del catálogo descargado")

    pos_a, pos_b = a[0], b[0]
    assert pos_a["propagated"] and pos_b["propagated"]
    moved = (
        pos_a["latitude_deg"] != pos_b["latitude_deg"]
        or pos_a["longitude_deg"] != pos_b["longitude_deg"]
    )
    assert moved, (
        f"satélite congelado entre 12:00Z y 13:00Z: "
        f"{pos_a['latitude_deg']},{pos_a['longitude_deg']} "
        f"-> {pos_b['latitude_deg']},{pos_b['longitude_deg']}"
    )


def test_missing_at_is_rejected(client: TestClient) -> None:
    resp = client.get("/api/satellites/positions")
    assert resp.status_code == 422
