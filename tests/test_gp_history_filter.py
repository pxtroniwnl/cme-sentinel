"""Tests for the filtered download path of `fetch_gp_history`.

The two behaviours pinned here are the ones that would fail *silently*:

* a filtered download must not share an output directory with the complete
  catalogue, and
* its completed windows must not collide with the unfiltered ones in
  `data/.progress.json`, or a later full download would skip them and leave
  the catalogue missing every object outside the filter.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import fetch_gp_history as fgh
import pytest


@pytest.fixture(autouse=True)
def _isolate_data_dir(tmp_path, monkeypatch) -> None:
    """Keep catalogue writes inside tmp_path.

    `fetch_window` creates `year=YYYY/` before the first batch is written, so
    without this the tests litter the real `data/` with empty partitions that
    later make the API report a scope as available.
    """
    monkeypatch.setattr(fgh, "DATA_DIR", tmp_path)
    monkeypatch.setattr(fgh, "OUT_DIR", tmp_path / "gp_history")
    monkeypatch.setattr(fgh, "PROGRESS_FILE", tmp_path / ".progress.json")


def test_window_key_includes_the_scope() -> None:
    start = datetime(2022, 2, 1, tzinfo=UTC)
    end = datetime(2022, 3, 15, tzinfo=UTC)
    assert fgh.window_key(start, end, "full") != fgh.window_key(start, end, "starlink")
    assert fgh.window_key(start, end, "starlink") == fgh.window_key(start, end, "starlink")


def test_scope_from_path_strips_the_manifest_suffix() -> None:
    assert fgh._scope_from_path(Path("config/starlink_designators.txt")) == "starlink"
    assert fgh._scope_from_path(Path("config/Starlink_NORAD_ids.txt")) == "starlink"


def test_scoped_download_never_writes_into_the_full_catalogue(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(fgh, "DATA_DIR", tmp_path)
    full_dir = fgh.out_dir_for("full")
    starlink_dir = fgh.out_dir_for("starlink")
    assert full_dir != starlink_dir
    assert starlink_dir.name == "gp_history_starlink"


def test_download_filter_out_dir_follows_its_scope(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(fgh, "DATA_DIR", tmp_path)
    monkeypatch.setattr(fgh, "OUT_DIR", tmp_path / "gp_history")
    assert fgh.DownloadFilter(scope="starlink").out_dir == tmp_path / "gp_history_starlink"
    assert fgh.DownloadFilter().out_dir == tmp_path / "gp_history"


def test_unfiltered_filter_reports_itself_as_unfiltered() -> None:
    assert fgh.DownloadFilter().is_unfiltered
    assert not fgh.DownloadFilter(designators=("2019-074",)).is_unfiltered
    assert not fgh.DownloadFilter(norad_ids=("25544",)).is_unfiltered


def test_predicate_chunks_respect_the_chunk_size() -> None:
    chunks = fgh._predicate_chunks("designator", [f"2019-{i:03d}" for i in range(95)], 40)
    assert [len(c["designator"].split(",")) for c in chunks] == [40, 40, 15]
    assert len(chunks) == 3


def test_predicate_chunks_keep_every_value_exactly_once() -> None:
    values = [str(i) for i in range(424)]
    chunks = fgh._predicate_chunks("designator", values, 40)
    joined = ",".join(c["designator"] for c in chunks)
    assert joined.split(",") == values


class _FakeClient:
    """Minimal stand-in for SpaceTrackClient.gp_history."""

    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    def gp_history(self, **kwargs):
        self.calls.append(kwargs)
        yield "CCSDS_OMM_VERS,COMMENT,EPOCH\n"
        for i in range(3):
            yield f"row{i},c,2022-02-01T00:00:0{i}"


def test_each_chunk_gets_its_own_request_with_the_predicate(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(fgh, "flush_batch", lambda *a, **k: 3)
    client = _FakeClient()
    fgh.fetch_window(
        client,
        datetime(2022, 2, 1, tzinfo=UTC),
        datetime(2022, 3, 1, tzinfo=UTC),
        download_filter=fgh.DownloadFilter(
            scope="starlink", designators=tuple(f"2019-{i:03d}" for i in range(95))
        ),
    )
    assert len(client.calls) == 3
    assert "designator" in client.calls[0]
    assert len(str(client.calls[0]["designator"]).split(",")) == 40


def test_headers_from_every_chunk_are_not_parsed_as_rows(tmp_path, monkeypatch) -> None:
    """Each chunk repeats the CSV header; a chunk-2 header would become data."""
    rows_written: list[list[str]] = []

    def fake_flush(batch, *_args, **_kwargs):
        rows_written.append(list(batch))
        return len(batch)

    monkeypatch.setattr(fgh, "flush_batch", fake_flush)
    client = _FakeClient()
    rows, _ = fgh.fetch_window(
        client,
        datetime(2022, 2, 1, tzinfo=UTC),
        datetime(2022, 3, 1, tzinfo=UTC),
        download_filter=fgh.DownloadFilter(
            scope="starlink", designators=tuple(f"2019-{i:03d}" for i in range(95))
        ),
    )
    assert rows == 9
    flattened = [line for batch in rows_written for line in batch]
    assert not any(fgh.first_line_is_header(line) for line in flattened)
    assert len(flattened) == 9


def test_unfiltered_window_sends_no_predicate(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(fgh, "flush_batch", lambda *a, **k: 3)
    client = _FakeClient()
    fgh.fetch_window(
        client,
        datetime(2022, 2, 1, tzinfo=UTC),
        datetime(2022, 3, 1, tzinfo=UTC),
        download_filter=fgh.DownloadFilter(),
    )
    assert "designator" not in client.calls[0]
    assert "norad_cat_id" not in client.calls[0]


def test_scope_without_a_filter_is_rejected() -> None:
    assert fgh.main(["--scope", "starlink", "--start", "2022-01-01", "--end", "2022-02-01"]) == 1


def test_both_predicate_flags_is_rejected(tmp_path) -> None:
    designators = tmp_path / "d.txt"
    designators.write_text("2019-074\n")
    norads = tmp_path / "n.txt"
    norads.write_text("25544\n")
    rc = fgh.main(
        [
            "--designators-file",
            str(designators),
            "--norad-ids-file",
            str(norads),
            "--start",
            "2022-01-01",
            "--end",
            "2022-02-01",
        ]
    )
    assert rc == 1


def test_missing_credentials_is_reported(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(fgh, "load_dotenv", lambda *a, **k: None)
    monkeypatch.delenv("SPACE_TRACK_EMAIL", raising=False)
    monkeypatch.delenv("SPACE_TRACK_PASSWORD", raising=False)
    assert fgh.main(["--start", "2022-01-01", "--end", "2022-02-01"]) == 1


def test_load_predicate_file_ignores_comments_and_blanks(tmp_path) -> None:
    path = tmp_path / "list.txt"
    path.write_text("# header\n2019-074\n\n2020-001  # inline\n")
    assert fgh.load_predicate_file(path) == ["2019-074", "2020-001"]


def test_load_predicate_file_rejects_an_empty_list(tmp_path) -> None:
    path = tmp_path / "list.txt"
    path.write_text("# only comments\n\n")
    with pytest.raises(ValueError):
        fgh.load_predicate_file(path)
