from __future__ import annotations

from datetime import datetime
from typing import Any

import pandas as pd


def to_utc(value: Any) -> pd.Timestamp | None:
    if value is None:
        return None
    try:
        ts = pd.to_datetime(value, utc=True, format="mixed")
    except (ValueError, TypeError):
        return None
    return None if pd.isna(ts) else ts


def as_iterable(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        return list(value)
    if hasattr(value, "tolist"):
        out = value.tolist()
        return out if isinstance(out, list) else [out]
    if isinstance(value, str):
        return [value]
    return [value]


def finite_or_none(value: Any) -> float | None:
    if value is None:
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return None if pd.isna(num) else num


def year_partitions(base, year: int) -> list:
    return sorted((base / f"year={year}").glob("*.parquet"))


def iter_partitions(base, start_year: int, end_year: int):
    for year in range(start_year, end_year + 1):
        yield from year_partitions(base, year)


def iso_utc(ts: datetime | None) -> str | None:
    if ts is None:
        return None
    stamp = pd.Timestamp(ts)
    if stamp.tzinfo is None:
        stamp = stamp.tz_localize("UTC")
    return stamp.isoformat().replace("+00:00", "Z")
