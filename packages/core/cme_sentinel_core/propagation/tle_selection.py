from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pydantic import BaseModel


class TleCandidate(BaseModel):
    norad_id: int
    epoch: datetime
    tle_line1: str | None = None
    tle_line2: str | None = None
    tle_source: str = "gp_history"


def tle_delta_days(t: datetime, epoch: datetime) -> float:
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    if epoch.tzinfo is None:
        epoch = epoch.replace(tzinfo=timezone.utc)
    return abs((t - epoch).total_seconds()) / 86400.0


def select_tle_nearest(
    candidates: list[TleCandidate],
    t: datetime,
    window_days: float = 7.0,
) -> TleCandidate | None:
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    best: TleCandidate | None = None
    best_delta = float("inf")
    for c in candidates:
        e = c.epoch
        if e.tzinfo is None:
            e = e.replace(tzinfo=timezone.utc)
        d = abs((t - e).total_seconds()) / 86400.0
        if d > window_days:
            continue
        if d < best_delta:
            best_delta = d
            best = c
        elif d == best_delta and best is None:
            best = c
    return best
