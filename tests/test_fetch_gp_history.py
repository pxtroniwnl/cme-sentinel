"""Space-Track gp_history collector: typing, windows and truncated streams."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import fetch_gp_history as gp
import pandas as pd
import pytest


@pytest.fixture
def gp_csv(fixtures_dir) -> str:
    return (fixtures_dir / "gp_window.csv").read_text(encoding="utf-8")


@pytest.fixture
def gp_lines(gp_csv) -> list[str]:
    """Header + data rows, mirroring what fetch_window hands to parse_batch.

    fetch_window strips each line and skips the empty ones before batching, so
    the fixture must not carry a trailing blank line.
    """
    return [line for line in gp_csv.splitlines() if line.strip()]


@pytest.fixture
def gp_df(gp_lines) -> pd.DataFrame:
    """Data rows only: fetch_window strips the header before batching."""
    return gp.parse_batch(gp_lines[1:])


class _Stream:
    """Yields `lines`, then raises if the stream was declared to die early."""

    def __init__(self, lines: list[str], fail_after: int | None):
        self._lines = lines
        self._fail_after = fail_after

    def gp_history(self, **kwargs):
        def gen():
            for i, line in enumerate(self._lines):
                if self._fail_after is not None and i >= self._fail_after:
                    raise ConnectionError("stream died mid-window")
                yield line

        return gen()


class TestDecayDate:
    def test_active_object_keeps_the_empty_string(self, gp_df):
        assert gp_df[gp_df["NORAD_CAT_ID"] == 46050]["DECAY_DATE"].iloc[0] == ""

    def test_decay_date_stays_a_string_so_the_documented_filter_holds(self, gp_df):
        # DECAY_DATE is deliberately NOT parsed as a datetime: an active object
        # must keep "" (not NaT) because the canonical filter is
        # `.astype(str).ne("")`. If it were parsed, NaT would stringify to "NaT",
        # compare unequal to "" and every live object would look decayed.
        assert "DECAY_DATE" not in gp.DATETIME_COLUMNS
        assert str(gp_df["DECAY_DATE"].dtype) == "str"

    def test_the_documented_filter_actually_works(self, gp_df):
        active = gp_df[gp_df["DECAY_DATE"].astype(str).ne("")]
        assert len(active) == 1
        assert active["NORAD_CAT_ID"].iloc[0] == 46500


class TestTyping:
    def test_norad_id_is_nullable_int64(self, gp_df):
        assert str(gp_df["NORAD_CAT_ID"].dtype) == "Int64"

    def test_float_columns_are_numeric(self, gp_df):
        assert pd.api.types.is_numeric_dtype(gp_df["MEAN_MOTION"])
        assert gp_df["MEAN_MOTION"].iloc[0] == pytest.approx(15.064)

    def test_epoch_is_timezone_aware_utc(self, gp_df):
        assert str(gp_df["EPOCH"].dtype).endswith("UTC]")
        assert gp_df["EPOCH"].iloc[0].tzinfo is not None

    def test_no_warning_is_emitted_while_parsing(self, gp_lines):
        import warnings

        with warnings.catch_warnings():
            warnings.simplefilter("error")
            gp.parse_batch(gp_lines)


class TestHeaderDetection:
    def test_recognises_the_header_row(self, gp_lines):
        assert gp.first_line_is_header(gp_lines[0]) is True

    def test_rejects_a_data_row(self, gp_lines):
        assert gp.first_line_is_header(gp_lines[1]) is False


class TestWindows:
    def test_windows_never_cross_a_year_boundary(self):
        windows = gp.make_windows(
            datetime(2021, 12, 1, tzinfo=UTC),
            datetime(2022, 1, 31, tzinfo=UTC),
        )
        assert all(s.year == e.year for s, e in windows)

    def test_windows_are_contiguous(self):
        windows = gp.make_windows(
            datetime(2021, 1, 1, tzinfo=UTC),
            datetime(2021, 6, 1, tzinfo=UTC),
        )
        for (_, prev_end), (next_start, _) in zip(windows, windows[1:], strict=False):
            assert next_start - prev_end == timedelta(microseconds=1)

    def test_split_window_is_lossless(self):
        start = datetime(2022, 1, 1, tzinfo=UTC)
        end = datetime(2022, 12, 31, tzinfo=UTC)
        left, right = gp.split_window(start, end)

        assert left[0] == start
        assert right[1] == end
        assert right[0] - left[1] == timedelta(microseconds=1)

    def test_window_key_is_stable(self):
        s = datetime(2022, 1, 1, tzinfo=UTC)
        e = datetime(2022, 1, 2, tzinfo=UTC)
        assert gp.window_key(s, e) == gp.window_key(s, e)


class TestFormat:
    def test_json_is_not_offered(self):
        with pytest.raises(SystemExit):
            gp.parse_args(["--format", "json"])

    def test_csv_is_still_offered(self):
        assert gp.parse_args([]).format == "csv"


class TestErrorBody:
    """N2: oversized ranges answer HTTP 200 with an `error` body, not CSV.

    Observed verbatim (2026-10):

        error
        "Query range out of bounds, please try again later or limit your
         range further... 0x6087972"

    Parsed as CSV those two lines become rows with every column null except
    CCSDS_OMM_VERS='error'. The collector wrote them to Parquet as data and
    marked the window complete, so the range silently vanished from the
    catalogue: 8 calendar years "downloaded" as 2 null rows each.
    """

    ERROR_LINES = [
        "error",
        '"Query range out of bounds, please try again later or limit your range further... 0x1234"',
    ]

    def test_detection_matches_the_literal_error_line(self):
        assert gp.first_line_is_error("error") is True
        assert gp.first_line_is_error('"error"') is True

    def test_detection_ignores_headers_and_data_rows(self, gp_lines):
        assert gp.first_line_is_error(gp_lines[0]) is False
        assert gp.first_line_is_error(gp_lines[1]) is False

    def test_error_body_is_never_written_as_data(self, tmp_path, monkeypatch):
        monkeypatch.setattr(gp, "OUT_DIR", tmp_path)
        client = _Stream(self.ERROR_LINES, None)

        with pytest.raises(gp.QueryRangeError, match="out of bounds"):
            gp.fetch_window(
                client,
                datetime(2002, 1, 1, tzinfo=UTC),
                datetime(2002, 12, 31, tzinfo=UTC),
                batch_size=100,
            )

        assert not list(tmp_path.rglob("*.parquet")), "el cuerpo de error no es datos"

    def test_error_body_is_not_retried(self, monkeypatch):
        attempts = []

        def counting(*args, **kwargs):
            attempts.append(1)
            raise gp.QueryRangeError("Query range out of bounds")

        monkeypatch.setattr(gp, "fetch_window", counting)

        with pytest.raises(gp.QueryRangeError):
            gp.fetch_window_with_retries(
                _Stream([], None),
                datetime(2002, 1, 1, tzinfo=UTC),
                datetime(2002, 1, 2, tzinfo=UTC),
                "csv",
                100,
                0.0,
            )

        assert len(attempts) == 1, "una ventana demasiado grande no se arregla reintentando"

    def test_error_body_triggers_subdivision_not_completion(self, tmp_path, monkeypatch):
        monkeypatch.setattr(gp, "OUT_DIR", tmp_path)
        monkeypatch.setattr(gp, "PROGRESS_FILE", tmp_path / ".progress.json")

        def too_big(*args, **kwargs):
            raise gp.QueryRangeError("Query range out of bounds")

        monkeypatch.setattr(gp, "fetch_window_with_retries", too_big)
        completed: set[str] = set()

        gp.fetch_window_with_subdivision(
            None,
            datetime(2002, 2, 1, tzinfo=UTC),
            datetime(2002, 2, 4, tzinfo=UTC),
            "csv",
            100,
            completed,
            0.0,
        )

        assert completed == set(), "una ventana rechazada no se marca completa"


class TestTruncatedStream:
    """N1: a window cut short must never be recorded as complete."""

    def test_truncated_window_raises_partial(self, gp_lines, tmp_path, monkeypatch):
        monkeypatch.setattr(gp, "OUT_DIR", tmp_path)
        # Skip the header, let the first data row flush, then die.
        client = _Stream(gp_lines, fail_after=2)

        with pytest.raises(gp.PartialWindowError):
            gp.fetch_window(
                client,
                datetime(2022, 2, 1, tzinfo=UTC),
                datetime(2022, 2, 2, tzinfo=UTC),
                batch_size=1,
            )

    def test_clean_window_returns_normally(self, gp_lines, tmp_path, monkeypatch):
        monkeypatch.setattr(gp, "OUT_DIR", tmp_path)
        client = _Stream(gp_lines, fail_after=None)

        rows, batches = gp.fetch_window(
            client,
            datetime(2022, 2, 1, tzinfo=UTC),
            datetime(2022, 2, 2, tzinfo=UTC),
            batch_size=10,
        )

        assert rows == 2
        assert batches == 1

    def test_unsplittable_window_is_left_pending(self, tmp_path, monkeypatch, caplog):
        monkeypatch.setattr(gp, "OUT_DIR", tmp_path)
        monkeypatch.setattr(gp, "PROGRESS_FILE", tmp_path / ".progress.json")

        def boom(*args, **kwargs):
            raise gp.PartialWindowError(10, 1)

        monkeypatch.setattr(gp, "fetch_window_with_retries", boom)
        completed: set[str] = set()
        start = datetime(2022, 2, 1, tzinfo=UTC)
        end = start + timedelta(days=gp.MIN_WINDOW_DAYS - 1)

        with caplog.at_level("ERROR"):
            gp.fetch_window_with_subdivision(None, start, end, "csv", 100, completed, 0.0)

        assert completed == set(), "a failed window must not be marked complete"

    def test_retry_does_not_duplicate_a_partial_window(self, monkeypatch):
        attempts = []

        def counting(*args, **kwargs):
            attempts.append(1)
            raise gp.PartialWindowError(10, 1)

        monkeypatch.setattr(gp, "fetch_window", counting)

        with pytest.raises(gp.PartialWindowError):
            gp.fetch_window_with_retries(
                _Stream([], None),
                datetime(2022, 2, 1, tzinfo=UTC),
                datetime(2022, 2, 2, tzinfo=UTC),
                "csv",
                100,
                0.0,
            )

        assert len(attempts) == 1, "a partial window must not be retried as-is"

    def test_partial_error_carries_the_row_count(self):
        err = gp.PartialWindowError(42, 3)
        assert err.rows == 42
        assert err.batches == 3
        assert "42" in str(err)
