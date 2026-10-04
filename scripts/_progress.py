"""Shared helpers for the fetch collectors."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

PROGRESS_FIELDS = ("completed", "frontier")


def read_progress_file(path: Path) -> dict[str, Any]:
    """Read the shared progress file, tolerating a missing or corrupt one."""
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}
    return data if isinstance(data, dict) else {}


def save_progress_preserving(path: Path, **updates: Any) -> None:
    """Write `updates` into the shared progress file, keeping foreign keys.

    Every collector owns a namespace of `completed` keys, and `fetch_gunter`
    additionally owns the `frontier` list. Rewriting the file from scratch would
    silently drop the other collectors' state, so each write merges into what is
    already on disk and only the keys named in `updates` are replaced.
    """
    existing = read_progress_file(path)
    merged: dict[str, Any] = dict(existing)

    for field, value in updates.items():
        if field != "completed":
            merged[field] = value
            continue
        previous = existing.get("completed")
        keep = set(previous) if isinstance(previous, list) else set()
        merged["completed"] = sorted(keep | set(value))

    for field in PROGRESS_FIELDS:
        merged.setdefault(field, [])

    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(merged, indent=2), encoding="utf-8")
    os.replace(tmp, path)  # noqa: PTH105 - atomic rename, not a Path method


def write_parquet_atomic(df: Any, path: Path) -> None:
    """Write a Parquet file atomically.

    A collector killed mid-write would otherwise leave a truncated Parquet that
    reads back as a corrupt-but-plausible dataset. Writing to a sibling temp file
    and renaming means the destination is either the old file or the new one.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    df.to_parquet(tmp, engine="pyarrow", index=False)
    os.replace(tmp, path)  # noqa: PTH105 - atomic rename, not a Path method
