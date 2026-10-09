"""
fetch_gp_history.py
===================

Download the FULL historical orbital catalog from Space-Track.org
(gp_history class) and save it as Apache Parquet files partitioned by
year.

Scope
-----
* Every tracked object (all NORAD_CAT_IDs).
* All time: from 1960-01-01 up to today.
* All OMM columns exposed by the gp_history class (see README for the
  full list of columns).

How it works
------------
1. Reads your Space-Track credentials from the project `.env` file.
2. Logs in via the `spacetrack` client (cookie/session handled for you).
3. Divides the whole time span into time "windows" (yearly for old eras,
   monthly for recent dense eras such as Starlink).
4. Fetches each window with `format=csv` (compressed, allowed by the API).
5. If a window is too big and the server times out/errors, the window is
   split in half recursively until the request succeeds.
6. Streams every window line-by-line, batches the rows in memory and
   writes `data/gp_history/year=YYYY/part-<date>-<batch>.parquet`.

Resume support
--------------
Completed windows are stored in `data/.progress.json`. Any window already
downloaded is skipped on the next run, so the script can be restarted
safely after a network drop or a crash.

Usage
-----
    python scripts/fetch_gp_history.py
    python scripts/fetch_gp_history.py --start 2020-01-01 --limit 5   # test run
"""

from __future__ import annotations

import argparse
import io
import logging
import os
import sys
import time
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from spacetrack import SpaceTrackClient
from spacetrack.operators import inclusive_range

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _progress import (  # noqa: E402
    read_progress_file,
    save_progress_preserving,
)

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

# Root of the repository (parent of the scripts/ folder).
PROJECT_ROOT = Path(__file__).resolve().parent.parent

# Data output directory (git-ignored).
DATA_DIR = PROJECT_ROOT / "data"
PROGRESS_FILE = DATA_DIR / ".progress.json"

# Environment file holding the credentials.
ENV_FILE = PROJECT_ROOT / ".env"

# Default range: from the dawn of the catalog era to today.
DEFAULT_START = datetime(1960, 1, 1, tzinfo=UTC)

# Catalog scopes. Each scope gets its own directory so a filtered download can
# never be mistaken for a complete one: readers glob `year=*/part-*.parquet`
# and would silently mix (or, worse, truncate to) the unfiltered catalogue.
DEFAULT_SCOPE = "full"

# Space-Track rejects very long query strings, so a large predicate list is
# split across several requests per window.
DESIGNATOR_CHUNK = 40
NORAD_CHUNK = 300

# Unfiltered destination. Kept as a module constant because the tests patch it.
OUT_DIR = DATA_DIR / "gp_history"


def out_dir_for(scope: str) -> Path:
    if scope == DEFAULT_SCOPE:
        return OUT_DIR
    return DATA_DIR / f"gp_history_{scope}"


@dataclass(frozen=True)
class DownloadFilter:
    """Which objects to fetch, and where they land.

    `scope` decides the output directory. Two scopes never share a directory,
    so a filtered download can never be read as a complete catalogue.
    """

    scope: str = DEFAULT_SCOPE
    designators: tuple[str, ...] = ()
    norad_ids: tuple[str, ...] = ()

    @property
    def out_dir(self) -> Path:
        return out_dir_for(self.scope)

    @property
    def is_unfiltered(self) -> bool:
        return not self.designators and not self.norad_ids


# Columns returned by gp_history, in API order (from the Space-Track
# model definition page). These are assigned to the CSV data we download.
COLUMNS = [
    "CCSDS_OMM_VERS",
    "COMMENT",
    "CREATION_DATE",
    "ORIGINATOR",
    "OBJECT_NAME",
    "OBJECT_ID",
    "CENTER_NAME",
    "REF_FRAME",
    "TIME_SYSTEM",
    "MEAN_ELEMENT_THEORY",
    "EPOCH",
    "MEAN_MOTION",
    "ECCENTRICITY",
    "INCLINATION",
    "RA_OF_ASC_NODE",
    "ARG_OF_PERICENTER",
    "MEAN_ANOMALY",
    "EPHEMERIS_TYPE",
    "CLASSIFICATION_TYPE",
    "NORAD_CAT_ID",
    "ELEMENT_SET_NO",
    "REV_AT_EPOCH",
    "BSTAR",
    "MEAN_MOTION_DOT",
    "MEAN_MOTION_DDOT",
    "SEMIMAJOR_AXIS",
    "PERIOD",
    "APOAPSIS",
    "PERIAPSIS",
    "OBJECT_TYPE",
    "RCS_SIZE",
    "COUNTRY_CODE",
    "LAUNCH_DATE",
    "SITE",
    "DECAY_DATE",
    "FILE",
    "GP_ID",
    "TLE_LINE0",
    "TLE_LINE1",
    "TLE_LINE2",
]

# Numeric columns converted to a dedicated type when writing Parquet.
FLOAT_COLUMNS = [
    "MEAN_MOTION",
    "ECCENTRICITY",
    "INCLINATION",
    "RA_OF_ASC_NODE",
    "ARG_OF_PERICENTER",
    "MEAN_ANOMALY",
    "BSTAR",
    "MEAN_MOTION_DOT",
    "MEAN_MOTION_DDOT",
    "SEMIMAJOR_AXIS",
    "PERIOD",
    "APOAPSIS",
    "PERIAPSIS",
]
INT_COLUMNS = [
    "EPHEMERIS_TYPE",
    "NORAD_CAT_ID",
    "ELEMENT_SET_NO",
    "REV_AT_EPOCH",
    "FILE",
    "GP_ID",
]
DATETIME_COLUMNS = [
    "EPOCH",
    "CREATION_DATE",
]

# Smallest window we are willing to request before giving up on a range.
MIN_WINDOW_DAYS = 1

# Minimum sleep between API requests (seconds) to avoid rate limiting.
DEFAULT_MIN_INTERVAL = 2.0

# Maximum number of retries with backoff before splitting a window.
MAX_RETRIES = 3

# Maximum subdivision depth to prevent infinite splitting.
MAX_SPLIT_DEPTH = 10

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
LOG = logging.getLogger("fetch_gp_history")


# ---------------------------------------------------------------------------
# Window helpers
# ---------------------------------------------------------------------------


def initial_window_days(year: int) -> int:
    """Pick a starting window size for a given year.

    Recent years (Starlink era) hold millions of element sets, so they must
    be fetched in smaller windows to avoid server time-outs. Older eras are
    fetched in bigger windows to reduce the number of requests.
    """
    if year >= 2020:
        return 30  # ~monthly
    if year >= 2016:
        return 91  # ~quarterly
    if year >= 2008:
        return 182  # ~bi-annual
    return 365  # yearly (or larger) for the old catalog


def make_windows(start: datetime, end: datetime) -> list[tuple[datetime, datetime]]:
    """Split [start, end] into contiguous, non-overlapping windows.

    Every window is a closed interval [window_start, window_end]. The end of
    each window is set to one microsecond before the start of the next window
    so there are no gaps and no overlaps.
    """
    windows: list[tuple[datetime, datetime]] = []
    cursor = start
    while cursor <= end:
        step = timedelta(days=initial_window_days(cursor.year))
        window_end = min(cursor + step, end)
        # Make sure the window does not spill into the next calendar year.
        if window_end.year != cursor.year and window_end != end:
            window_end = datetime(cursor.year, 12, 31, 23, 59, 59, 999999, tzinfo=UTC)
        windows.append((cursor, window_end))
        cursor = window_end + timedelta(microseconds=1)
    return windows


def split_window(
    start: datetime, end: datetime
) -> tuple[tuple[datetime, datetime], tuple[datetime, datetime]]:
    """Split a closed window in half at its midpoint."""
    midpoint = start + (end - start) / 2
    left = (start, midpoint - timedelta(microseconds=1))
    right = (midpoint, end)
    return left, right


def window_key(start: datetime, end: datetime, scope: str = DEFAULT_SCOPE) -> str:
    """Stable identifier for a window, used for the progress tracker.

    The scope is part of the key on purpose. Without it, a filtered download
    (say `starlink`) would mark `2022-02-01|2022-03-15` as complete, and a
    later unfiltered download would skip that window and leave the catalogue
    missing every non-Starlink object -- with no error anywhere.
    """
    return f"{start.isoformat()}|{end.isoformat()}|{scope}"


# ---------------------------------------------------------------------------
# Progress tracking
# ---------------------------------------------------------------------------


def load_progress() -> set[str]:
    """Load the set of completed windows from disk."""
    data = read_progress_file(PROGRESS_FILE)
    if not data:
        LOG.warning("No progress at %s, starting from scratch.", PROGRESS_FILE)
    completed = data.get("completed")
    return set(completed) if isinstance(completed, list) else set()


def save_progress(completed: set[str]) -> None:
    """Persist the set of completed windows to disk."""
    save_progress_preserving(PROGRESS_FILE, completed=completed)


# ---------------------------------------------------------------------------
# Data conversion
# ---------------------------------------------------------------------------


def parse_batch(lines: list[str]) -> pd.DataFrame:
    """Parse a batch of CSV lines (already serialized) into a DataFrame.

    Spaces-Track returns RFC-4180 quoted CSV, so pandas' default CSV parser
    can safely handle commas that appear inside quoted fields.
    """
    raw = "\n".join(lines)
    df = pd.read_csv(
        io.StringIO(raw),
        header=None,
        names=COLUMNS,
        dtype=str,
        keep_default_na=False,
        na_filter=False,
        engine="python",
    )
    return normalize_dtypes(df)


def normalize_dtypes(df: pd.DataFrame) -> pd.DataFrame:
    """Convert string columns into proper pandas/Parquet types."""
    for col in DATETIME_COLUMNS:
        # ISO-8601 is the only shape the API emits; being explicit avoids
        # pandas guessing element by element, which warns and is slower.
        df[col] = pd.to_datetime(df[col], errors="coerce", utc=True, format="ISO8601")
    for col in FLOAT_COLUMNS:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    for col in INT_COLUMNS:
        series = pd.to_numeric(df[col], errors="coerce")
        df[col] = series.astype("Int64")
    return df


def first_line_is_header(first_line: str) -> bool:
    """Detect whether the API prefixed the stream with the field-name row."""
    probe = first_line.strip().removeprefix('"').split(",")[0].strip('"')
    return probe == COLUMNS[0]


def first_line_is_error(first_line: str) -> bool:
    """Detect the `error` line the API sends instead of data.

    Observed verbatim for a range the server deems too large (HTTP 200):

        error
        "Query range out of bounds, please try again later or limit your
         range further... 0x6087972"

    Parsed as CSV those two lines become rows with every column null except
    CCSDS_OMM_VERS='error' -- indistinguishable from data once written to
    Parquet, so the window would be recorded as complete and the whole range
    would silently vanish from the catalogue.
    """
    probe = first_line.strip().split(",")[0].strip().strip('"')
    return probe == "error"


# ---------------------------------------------------------------------------
# Core fetch logic
# ---------------------------------------------------------------------------


class PartialWindowError(Exception):
    """Raised when a window's stream ends early after rows were already written.

    The rows on disk are valid, so the window must not be retried as-is (that
    would duplicate them) nor recorded as complete (that would lose the tail).
    The caller subdivides the window instead.
    """

    def __init__(self, rows: int, batches: int):
        super().__init__(f"window truncated after {rows} rows in {batches} batches")
        self.rows = rows
        self.batches = batches


class QueryRangeError(Exception):
    """Raised when the API answers HTTP 200 with an error body instead of data.

    Verbatim for a range the server deems too large (observed 2026-10):

        error
        "Query range out of bounds, please try again later or limit your
         range further... 0x6087972"

    Parsed as CSV those two lines are rows with every column null except
    CCSDS_OMM_VERS='error', so without this guard they reach Parquet looking
    like valid data and the window is recorded as complete -- the whole range
    silently vanishes from the catalogue.

    The rejection is deterministic (same window, same answer), so retries
    with backoff are pointless: the caller must subdivide instead.
    """


def load_predicate_file(path: Path) -> list[str]:
    """Read one predicate per line; `#` comments and blank lines are ignored."""
    values: list[str] = []
    with path.open("r", encoding="utf-8") as handle:
        for raw in handle:
            line = raw.split("#", 1)[0].strip()
            if line:
                values.append(line)
    if not values:
        raise ValueError(f"{path} no tiene entradas.")
    return values


def _scope_from_path(path: Path) -> str:
    """Derive a scope name from the manifest filename.

    `config/starlink_designators.txt` -> `starlink`, so the output lands in
    `data/gp_history_starlink/` without the operator having to think about it.
    """
    stem = path.stem.lower()
    for suffix in ("_designators", "_designator", "_norad_ids", "_norad_id"):
        if stem.endswith(suffix):
            stem = stem[: -len(suffix)]
    cleaned = "".join(ch if ch.isalnum() else "_" for ch in stem).strip("_")
    return cleaned or "filtered"


def _predicate_chunks(
    predicate_name: str,
    values: list[str],
    size: int,
) -> list[dict[str, str]]:
    return [{predicate_name: ",".join(values[i : i + size])} for i in range(0, len(values), size)]


def build_predicates(scope_filter: DownloadFilter) -> list[dict[str, str]]:
    """The Space-Track predicates for one download filter.

    Returns `[{}]` when unfiltered, so a caller can splat it without a special
    case.
    """
    if scope_filter.designators:
        # Space-Track has no `designator` predicate. Requesting it raises a
        # TypeError *before* the request goes out, so every retry reports an
        # unrelated error and the window is left pending forever.
        #
        # The COSPAR designator lives in OBJECT_ID as `<launch><piece>`
        # (`2019-029K`), while the manifest stores the launch alone
        # (`2019-029`), so `^` turns it into a prefix match over every
        # satellite of that launch. Only that launch: COSPAR launch numbers are
        # exactly 3 digits, so `^2019-029` cannot reach `2019-0290`.
        return _predicate_chunks(
            "object_id", [f"^{d}" for d in scope_filter.designators], DESIGNATOR_CHUNK
        )
    if scope_filter.norad_ids:
        return _predicate_chunks("norad_cat_id", list(scope_filter.norad_ids), NORAD_CHUNK)
    return [{}]


def _stream_window(
    st: SpaceTrackClient,
    epoch_range,
    fmt: str,
    predicates: Sequence[dict[str, str]],
) -> Iterator[str]:
    """Yield the CSV lines of every predicate chunk, one request at a time.

    Lazy on purpose: building a list of iterators up front would hold every
    response open at once, and an exception raised inside a chunk would only
    surface once the caller started consuming it.

    Each chunk's header row is dropped here rather than in the caller. The
    caller buffers rows across chunks, so "nothing buffered yet" is false by
    the time chunk 2 starts, and a header test at that level lets chunk 2's
    and 3's headers through as data rows.

    A chunk whose first line is the literal `error` is the API rejecting the
    range under HTTP 200 (see `QueryRangeError`); the detail line is folded
    into the exception so the operator sees why the window must shrink.
    """
    for index, predicate in enumerate(predicates):
        if len(predicates) > 1:
            LOG.info("    chunk %d/%d", index + 1, len(predicates))
        first = True
        error_detail = False
        for line in st.gp_history(
            epoch=epoch_range,
            format=fmt,
            orderby="EPOCH",
            iter_lines=True,
            **predicate,
        ):
            if error_detail:
                detail = line.strip().strip('"')
                raise QueryRangeError(f"API rejected the range: {detail}")
            if first:
                first = False
                if first_line_is_header(line):
                    continue
                if first_line_is_error(line):
                    error_detail = True
                    continue
            yield line
        if error_detail:
            raise QueryRangeError("API rejected the range (no detail line in the body)")


def fetch_window(
    st: SpaceTrackClient,
    start: datetime,
    end: datetime,
    fmt: str = "csv",
    batch_size: int = 200_000,
    download_filter: DownloadFilter | None = None,
) -> tuple[int, int]:
    """Fetch one window and write it to Parquet parts.

    Returns (rows_written, batches_written). Raises on API failure so the
    caller can decide whether to split the window.
    """
    scope_filter = download_filter or DownloadFilter()
    year = start.year
    year_dir = scope_filter.out_dir / f"year={year}"
    year_dir.mkdir(parents=True, exist_ok=True)
    prefix = f"part-{start:%Y%m%d}"

    # Filter value understood by the API: [start;end].
    epoch_range = inclusive_range(start, end)

    predicates = build_predicates(scope_filter)

    if len(predicates) > 1:
        LOG.info(
            "  %d designators -> %d requests per window",
            len(scope_filter.designators or scope_filter.norad_ids),
            len(predicates),
        )

    lines: Iterator[str] = _stream_window(st, epoch_range, fmt, predicates)

    batch: list[str] = []
    batch_index = 0
    total_rows = 0
    total_batches = 0

    try:
        for line in lines:
            line = line.strip()
            if not line:
                continue
            # `_stream_window` already drops each chunk's header. This stays as
            # a cheap guard for a chunk whose header arrives after some blank
            # lines have already been skipped.
            if not batch and first_line_is_header(line):
                continue
            batch.append(line)
            if len(batch) >= batch_size:
                total_rows += flush_batch(batch, year_dir, prefix, batch_index, year)
                batch_index += 1
                total_batches += 1
    except Exception as exc:
        # Rows already flushed are valid and must not be discarded, but the
        # window is NOT complete: the caller must not record it as done, or the
        # missing tail is never fetched again. It must also not retry the same
        # window, or the flushed rows are written twice. Subdividing is the only
        # safe continuation, hence the dedicated exception type.
        if total_rows > 0 or batch:
            LOG.warning(
                "  Truncated download: %d rows written before the stream failed; "
                "window %s -> %s stays pending: %s",
                total_rows,
                start.isoformat(),
                end.isoformat(),
                exc,
            )
            if batch:
                total_rows += flush_batch(batch, year_dir, prefix, batch_index, year)
                total_batches += 1
            raise PartialWindowError(total_rows, total_batches) from exc
        raise

    if batch:
        total_rows += flush_batch(batch, year_dir, prefix, batch_index, year)
        total_batches += 1

    if total_rows == 0:
        LOG.info("  window %s -> %s empty", start.date(), end.date())
    return total_rows, total_batches


def flush_batch(batch: list[str], year_dir: Path, prefix: str, batch_index: int, year: int) -> int:
    """Write one batch of CSV lines to a Parquet part file."""
    df = parse_batch(batch)
    df["year"] = year
    part_path = year_dir / f"{prefix}-{batch_index:05d}.parquet"
    df.to_parquet(part_path, engine="pyarrow", index=False)
    batch.clear()
    return len(df)


def fetch_window_with_retries(
    st: SpaceTrackClient,
    start: datetime,
    end: datetime,
    fmt: str,
    batch_size: int,
    min_interval: float,
    download_filter: DownloadFilter | None = None,
) -> tuple[int, int]:
    """Fetch one window with exponential-backoff retries.

    Returns (rows, batches). Raises only after MAX_RETRIES failures.
    """
    last_exc: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        # Always sleep at least min_interval between requests.
        time.sleep(min_interval)
        try:
            rows, batches = fetch_window(st, start, end, fmt, batch_size, download_filter)
            return rows, batches
        except PartialWindowError:
            # Rows are already on disk; retrying this same window would
            # duplicate them. The caller must subdivide instead.
            raise
        except QueryRangeError:
            # Deterministic rejection: the same window yields the same
            # answer, so backoff retries only burn time and API goodwill.
            # The caller must subdivide instead.
            raise
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            status = getattr(getattr(exc, "response", None), "status_code", 0)
            if 0 < status < 500:
                raise
            backoff = min_interval * (2**attempt)
            LOG.warning(
                "  Attempt %d/%d failed: %s - retrying in %.1fs",
                attempt,
                MAX_RETRIES,
                exc,
                backoff,
            )
            time.sleep(backoff)
    raise last_exc  # type: ignore[misc]


def fetch_window_with_subdivision(
    st: SpaceTrackClient,
    start: datetime,
    end: datetime,
    fmt: str,
    batch_size: int,
    completed: set[str],
    min_interval: float,
    download_filter: DownloadFilter | None = None,
    depth: int = 0,
) -> int:
    """Fetch a window, splitting it recursively when it is too large.

    Returns the number of rows downloaded for this top-level window.
    """
    scope_filter = download_filter or DownloadFilter()
    # Already done during a previous run?
    key = window_key(start, end, scope_filter.scope)
    if key in completed:
        return 0

    span_days = (end - start).total_seconds() / 86_400
    LOG.info(
        "Fetching %s -> %s (%.1f days, depth=%d, scope=%s)",
        start.isoformat(),
        end.isoformat(),
        span_days,
        depth,
        scope_filter.scope,
    )

    try:
        rows, batches = fetch_window_with_retries(
            st,
            start,
            end,
            fmt,
            batch_size,
            min_interval,
            scope_filter,
        )
        completed.add(key)
        save_progress(completed)
        LOG.info("  OK: %d rows in %d batches", rows, batches)
        return rows
    except Exception as exc:  # noqa: BLE001
        if isinstance(exc, QueryRangeError):
            # Deterministic rejection, no retries were attempted.
            LOG.warning("  Range rejected by the API: %s", exc)
        else:
            LOG.warning("  Request failed after %d retries: %s", MAX_RETRIES, exc)

        # Don't split below the minimum window size or max depth.
        too_small = span_days <= MIN_WINDOW_DAYS
        too_deep = depth >= MAX_SPLIT_DEPTH
        if too_small or too_deep:
            LOG.error(
                "  Cannot split further (%s days, depth=%d); window %s is left "
                "PENDING and will be retried on the next run.",
                span_days,
                depth,
                key,
            )
            return 0

        left, right = split_window(start, end)
        LOG.info(
            "  Splitting into %s -> %s and %s -> %s",
            left[0].isoformat(),
            left[1].isoformat(),
            right[0].isoformat(),
            right[1].isoformat(),
        )
        rows_left = fetch_window_with_subdivision(
            st,
            left[0],
            left[1],
            fmt,
            batch_size,
            completed,
            min_interval,
            scope_filter,
            depth + 1,
        )
        rows_right = fetch_window_with_subdivision(
            st,
            right[0],
            right[1],
            fmt,
            batch_size,
            completed,
            min_interval,
            scope_filter,
            depth + 1,
        )
        return rows_left + rows_right


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    """Parse command line arguments."""
    parser = argparse.ArgumentParser(
        description=(
            "Download the full gp_history catalog from Space-Track.org as "
            "Parquet files partitioned by year."
        )
    )
    parser.add_argument(
        "--start",
        default=DEFAULT_START.strftime("%Y-%m-%d"),
        help="Start date (YYYY-MM-DD, UTC). Default: 1960-01-01.",
    )
    parser.add_argument(
        "--end",
        default=datetime.now(UTC).strftime("%Y-%m-%d"),
        help="End date (YYYY-MM-DD, UTC). Default: today.",
    )
    parser.add_argument(
        "--designators-file",
        type=Path,
        default=None,
        help=(
            "File with one COSPAR designator per line (e.g. 2019-074). Only "
            "objects from those launches are fetched. Use this instead of the "
            "full catalogue: 424 Starlink designators are ~2 GB instead of ~12 GB."
        ),
    )
    parser.add_argument(
        "--norad-ids-file",
        type=Path,
        default=None,
        help="File with one NORAD_CAT_ID per line. Alternative to --designators-file.",
    )
    parser.add_argument(
        "--scope",
        default=None,
        help=(
            "Sub-directory under data/ for this download (default 'full'). "
            "A filtered download MUST use its own scope, otherwise its Parquet "
            "parts are indistinguishable from the complete catalogue's."
        ),
    )
    parser.add_argument(
        "--format",
        default="csv",
        choices=["csv"],
        help=(
            "API format to request. Only 'csv' is supported: the parser and the "
            "column mapping are built for it, and it is by far the most compact "
            "for a multi-GB catalogue."
        ),
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=200_000,
        help="Number of records buffered in memory before writing a Parquet file.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Stop after this many top-level time windows (for testing).",
    )
    parser.add_argument(
        "--min-interval",
        type=float,
        default=DEFAULT_MIN_INTERVAL,
        help="Minimum sleep in seconds between API requests (default: 2.0).",
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Ignore existing progress and re-download everything.",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)

    # --- Credentials ----------------------------------------------------
    load_dotenv(ENV_FILE)
    identity = os.getenv("SPACE_TRACK_EMAIL")
    password = os.getenv("SPACE_TRACK_PASSWORD")
    if not identity or not password:
        LOG.error(
            "Missing credentials. Set SPACE_TRACK_EMAIL and SPACE_TRACK_PASSWORD in %s",
            ENV_FILE,
        )
        return 1

    # --- Date range -----------------------------------------------------
    start = datetime.fromisoformat(args.start).replace(tzinfo=UTC)
    end = datetime.fromisoformat(args.end).replace(tzinfo=UTC)
    if end.date() >= datetime.now(UTC).date():
        end = datetime.now(UTC)
    if start >= end:
        LOG.error("--start must be before --end.")
        return 1

    # --- Filter ---------------------------------------------------------
    if args.designators_file and args.norad_ids_file:
        LOG.error("Use --designators-file or --norad-ids-file, not both.")
        return 1

    designators: tuple[str, ...] = ()
    norad_ids: tuple[str, ...] = ()
    if args.designators_file:
        try:
            designators = tuple(load_predicate_file(args.designators_file))
        except (OSError, ValueError) as exc:
            LOG.error("Cannot read %s: %s", args.designators_file, exc)
            return 1
    elif args.norad_ids_file:
        try:
            norad_ids = tuple(load_predicate_file(args.norad_ids_file))
        except (OSError, ValueError) as exc:
            LOG.error("Cannot read %s: %s", args.norad_ids_file, exc)
            return 1

    if designators or norad_ids:
        # A filtered download gets its own directory unless one is named
        # explicitly, because a reader cannot tell a filtered Parquet part
        # from a complete one just by looking at it.
        scope = args.scope or _scope_from_path(args.designators_file or args.norad_ids_file)
        LOG.info("Filter: %d predicates", len(designators or norad_ids))
    else:
        if args.scope and args.scope != DEFAULT_SCOPE:
            LOG.error("--scope %s requires --designators-file or --norad-ids-file.", args.scope)
            return 1
        scope = DEFAULT_SCOPE
        LOG.info("No filter: downloading every tracked object.")

    download_filter = DownloadFilter(
        scope=scope,
        designators=designators,
        norad_ids=norad_ids,
    )

    # --- Progress -------------------------------------------------------
    completed = set() if args.reset else load_progress()
    LOG.info("Output directory: %s", download_filter.out_dir)
    LOG.info("Completed windows so far: %d", len(completed))

    # --- Login in a context-managed session -----------------------------
    try:
        with SpaceTrackClient(identity, password) as st:
            LOG.info("Logged in to Space-Track as %s", identity)

            windows = make_windows(start, end)
            LOG.info(
                "Planned %d time windows from %s to %s.",
                len(windows),
                start.date(),
                end.date(),
            )

            downloaded = 0
            for win_start, win_end in windows:
                if args.limit is not None and downloaded >= args.limit:
                    LOG.info("--limit reached; stopping.")
                    break
                rows = fetch_window_with_subdivision(
                    st,
                    win_start,
                    win_end,
                    args.format,
                    args.batch_size,
                    completed,
                    args.min_interval,
                    download_filter,
                )
                # Only count a window that actually fetched something, so
                # --limit measures downloads rather than windows considered.
                if rows:
                    downloaded += 1

            LOG.info("Done.")
            return 0
    except Exception as exc:  # noqa: BLE001 - report the cause clearly
        LOG.error("Fatal error: %s", exc)
        return 1


if __name__ == "__main__":
    sys.exit(main())
