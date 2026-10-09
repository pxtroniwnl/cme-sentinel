"""Tests for the filtered download path of `fetch_gp_history`.

The two behaviours pinned here are the ones that would fail *silently*:

* a filtered download must not share an output directory with the complete
  catalogue, and
* its completed windows must not collide with the unfiltered ones in
  `data/.progress.json`, or a later full download would skip them and leave
  the catalogue missing every object outside the filter.
"""

from __future__ import annotations

import re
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
    # Space-Track exposes the COSPAR designator as OBJECT_ID (`2019-029K`),
    # never as `designator`. Requesting an invented name raises *before* the
    # request goes out, so every chunk fails for a reason that has nothing to
    # do with the API's load and the window is left pending forever.
    assert "object_id" in client.calls[0]
    values = str(client.calls[0]["object_id"]).split(",")
    assert len(values) == 40
    assert all(value.startswith("^") for value in values), (
        f"OBJECT_ID needs a prefix match, got {values[:3]}"
    )


# Verbatim from `SpaceTrackClient.get_predicates("gp_history")` (40 names).
# Hardcoded so the suite stays offline, and hardcoded on purpose: this is the
# check that stops a name someone inferred from the API docs -- `designator`,
# say -- from reaching the retries, where it looks like a server-side failure.
GP_HISTORY_PREDICATES = frozenset(
    {
        "ccsds_omm_vers",
        "comment",
        "creation_date",
        "originator",
        "object_name",
        "object_id",
        "center_name",
        "ref_frame",
        "time_system",
        "mean_element_theory",
        "epoch",
        "mean_motion",
        "eccentricity",
        "inclination",
        "ra_of_asc_node",
        "arg_of_pericenter",
        "mean_anomaly",
        "ephemeris_type",
        "classification_type",
        "norad_cat_id",
        "element_set_no",
        "rev_at_epoch",
        "bstar",
        "mean_motion_dot",
        "mean_motion_ddot",
        "semimajor_axis",
        "period",
        "apoapsis",
        "periapsis",
        "object_type",
        "rcs_size",
        "country_code",
        "launch_date",
        "site",
        "decay_date",
        "file",
        "gp_id",
        "tle_line0",
        "tle_line1",
        "tle_line2",
    }
)


def test_every_predicate_the_filter_sends_is_real() -> None:
    """The designator filter used to send `designator`, which does not exist.

    The client raises `TypeError` for an unknown keyword, the retry loop
    reports it three times as a transient failure, and the window is left
    pending -- all without ever reaching Space-Track.
    """
    designators = tuple(f"2019-{i:03d}" for i in range(95))
    predicates = fgh.build_predicates(fgh.DownloadFilter(designators=designators))
    names = {name for chunk in predicates for name in chunk}
    assert names, "el filtro de designators no produjo ningun predicado"
    unknown = names - GP_HISTORY_PREDICATES
    assert not unknown, f"predicados inexistentes en gp_history: {sorted(unknown)}"


def test_designators_match_by_launch_prefix() -> None:
    """The manifest stores `2019-029`, the API stores `2019-029K`.

    An exact match returns zero rows for every satellite in the launch.
    """
    predicates = fgh.build_predicates(fgh.DownloadFilter(designators=("2019-029",)))
    assert predicates == [{"object_id": "^2019-029"}]


def test_manifest_designators_are_carspar_launch_numbers() -> None:
    """Every entry must be `YYYY-NNN`.

    That shape is what makes the `^` prefix safe: the number is fixed-width,
    so `^2019-029` can never reach into launch `2019-0290` (which would not be
    a valid COSPAR id anyway). A free-form entry would silently widen the
    prefix match to unrelated launches.
    """
    path = Path("config/starlink_designators.txt")
    if not path.exists():
        pytest.skip("manifiesto no generado")
    designators = fgh.load_predicate_file(path)
    assert designators, "el manifiesto esta vacio"
    malformed = [d for d in designators if not re.fullmatch(r"\d{4}-\d{3}", d)]
    assert not malformed, f"designators con formato inesperado: {malformed[:5]}"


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
    # Asserting on the specific names would be vacuous now: the point is that
    # an unfiltered download sends *no* filter at all, so one missing source
    # cannot silently restrict the window.
    assert not (set(client.calls[0]) & {"object_id", "norad_cat_id"})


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
