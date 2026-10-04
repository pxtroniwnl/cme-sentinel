"""Shared fixtures.

Every artefact here is synthetic and minimal: each one reproduces exactly one
canonical gotcha from AGENTS.md, so a regression fails loudly instead of
silently producing plausible-looking wrong numbers.
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

FIXTURES = Path(__file__).resolve().parent / "fixtures"


class FakeResponse:
    """Minimal stand-in for requests.Response.

    `raise_for_status` must raise HTTPError carrying `status_code`, because the
    retry logic branches on it (<500 aborts, >=500 retries).
    """

    def __init__(self, *, text: str = "", json_data: object = None, status: int = 200):
        self.text = text
        self._json = json_data
        self.status_code = status

    def json(self) -> object:
        return self._json

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            import requests

            err = requests.exceptions.HTTPError(f"{self.status_code} error")
            err.response = self  # type: ignore[assignment]
            raise err


class FakeSession:
    """Replays canned responses and records the calls it received."""

    def __init__(self, responses: list[FakeResponse]):
        self._responses = list(responses)
        self.calls: list[dict[str, object]] = []

    def get(self, url: str, params: dict | None = None, timeout: int | None = None):
        self.calls.append({"url": url, "params": params, "timeout": timeout})
        if not self._responses:
            raise AssertionError(f"FakeSession exhausted; unexpected GET {url}")
        return self._responses.pop(0)


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES


@pytest.fixture
def omni_csv(fixtures_dir: Path) -> str:
    return (fixtures_dir / "omni_year.csv").read_text(encoding="utf-8")


@pytest.fixture
def omni_fills() -> dict[str, float | None]:
    return {"Pressure": 99.99, "SYM_H": 99999.0, "BZ_GSM": 99999.9}


@pytest.fixture
def progress_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Redirect every collector's PROGRESS_FILE into tmp_path."""
    import fetch_donki
    import fetch_gp_history
    import fetch_gunter
    import fetch_omni

    target = tmp_path / ".progress.json"
    for module in (fetch_omni, fetch_donki, fetch_gp_history, fetch_gunter):
        monkeypatch.setattr(module, "PROGRESS_FILE", target)
    return target


@pytest.fixture
def fake_session_cls():
    return FakeSession


@pytest.fixture
def fake_response_cls():
    return FakeResponse


@pytest.fixture(autouse=True)
def _no_sleep(monkeypatch: pytest.MonkeyPatch) -> None:
    """Collapse every collector's inter-request pause."""
    for name in ("fetch_omni", "fetch_donki", "fetch_gp_history", "fetch_gunter"):
        module = sys.modules.get(name)
        if module is not None and hasattr(module, "time"):
            monkeypatch.setattr(module.time, "sleep", lambda *_: None)
