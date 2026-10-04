from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd


def _safe_iterable(x):
    if isinstance(x, (list, tuple)):
        return x
    if isinstance(x, np.ndarray):
        return x.tolist()
    return []


@dataclass
class DonkiEvent:
    activity_id: str | None
    event_type: str | None
    start_time: datetime | None
    end_time: datetime | None


class DonkiReader:
    def __init__(self, base_path: Path):
        self.base_path = Path(base_path)

    def read_cme_range(self, start: datetime, end: datetime) -> pd.DataFrame:
        frames: list[pd.DataFrame] = []
        for p in self.base_path.glob("**/cme*.parquet"):
            try:
                df = pd.read_parquet(p)
            except Exception:
                continue
            if df.empty or "startTime" not in df.columns:
                continue
            t = pd.to_datetime(df["startTime"], utc=True, errors="coerce", format="mixed")
            df = df[t.between(start, end)]
            if not df.empty:
                frames.append(df)
        if not frames:
            return pd.DataFrame()
        out = pd.concat(frames, ignore_index=True)
        out = out.sort_values("startTime")
        return out
