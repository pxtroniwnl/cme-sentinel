"""DONKI collector: flattening, causal direction and credential hygiene."""

from __future__ import annotations

import json

import fetch_donki
import pandas as pd
import pytest


@pytest.fixture
def gst(fixtures_dir) -> dict:
    records = json.loads((fixtures_dir / "donki_gst.json").read_text(encoding="utf-8"))
    return fetch_donki.flatten_record(records[0])


class TestFlattenRecord:
    def test_linked_events_become_activity_ids(self, gst):
        assert gst["linked_activity_ids"] == [
            "2022-02-16T14:38:04Z",
            "2022-02-16T16:20:00Z",
        ]
        assert gst["linkedEvents_count"] == 2

    def test_kp_index_is_reduced_to_its_maximum(self, gst):
        assert gst["all_kp_max"] == 7
        assert gst["allKpIndex_count"] == 3
        assert len(gst["all_kp_times"]) == 3

    def test_nested_structures_are_serialised_not_dropped(self, gst):
        assert json.loads(gst["linkedEvents"])[0]["catalog"] == "CME"


class TestParquetRoundTrip:
    """The ndarray gotcha: Parquet returns numpy.ndarray, never list."""

    def test_linked_ids_come_back_as_ndarray_not_list(self, gst, tmp_path):
        path = tmp_path / "gst.parquet"
        pd.DataFrame([gst]).to_parquet(path, engine="pyarrow", index=False)

        col = pd.read_parquet(path)["linked_activity_ids"].iloc[0]
        assert not isinstance(col, list), (
            "expected a numpy.ndarray back from Parquet; if this ever becomes a "
            "list the gotcha is gone and isinstance()-based readers must be revisited"
        )
        assert hasattr(col, "__iter__")

    def test_ids_survive_the_roundtrip_intact(self, gst, tmp_path):
        path = tmp_path / "gst.parquet"
        pd.DataFrame([gst]).to_parquet(path, engine="pyarrow", index=False)

        col = pd.read_parquet(path)["linked_activity_ids"].iloc[0]
        assert list(col) == gst["linked_activity_ids"]

    def test_nested_events_stay_json_encoded(self, gst):
        # flatten_record serialises list-of-dicts columns because Parquet cannot
        # store them; readers must json.loads them back.
        assert isinstance(gst["linkedEvents"], str)
        assert json.loads(gst["linkedEvents"])[0]["catalog"] == "CME"


class TestCredentialHygiene:
    def test_redact_removes_the_key(self):
        cleaned = fetch_donki.redact(
            "429 for url: https://api.nasa.gov/DONKI/CME?api_key=SUPERSECRET",
            "SUPERSECRET",
        )
        assert "SUPERSECRET" not in cleaned
        assert "***" in cleaned

    def test_redact_ignores_none_and_empty(self):
        assert fetch_donki.redact("nothing", None) == "nothing"
        assert fetch_donki.redact("nothing", "") == "nothing"

    def test_server_error_log_does_not_leak_the_key(
        self, fake_session_cls, fake_response_cls, caplog
    ):
        session = fake_session_cls([fake_response_cls(status=500)] * 3)

        with caplog.at_level("WARNING"), pytest.raises(RuntimeError):
            fetch_donki.get_json(
                session,
                "https://api.nasa.gov/DONKI/CME",
                {"api_key": "SUPERSECRET"},
                min_interval=0,
                api_key="SUPERSECRET",
            )

        assert "SUPERSECRET" not in caplog.text

    def test_client_error_is_not_retried(self, fake_session_cls, fake_response_cls):
        session = fake_session_cls([fake_response_cls(status=403)])

        with pytest.raises(RuntimeError, match="failed"):
            fetch_donki.get_json(
                session,
                "https://api.nasa.gov/DONKI/CME",
                {"api_key": "SUPERSECRET"},
                min_interval=0,
                api_key="SUPERSECRET",
            )

        assert len(session.calls) == 1, "an invalid key must fail fast"


class TestEndpoints:
    def test_all_seven_endpoints_are_mapped(self):
        assert set(fetch_donki.ENDPOINTS) == {
            "CME",
            "CMEAnalysis",
            "GST",
            "SEP",
            "FLR",
            "IPS",
            "HSS",
        }
