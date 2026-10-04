from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import pandas as pd


@dataclass
class OmniRow:
    time: datetime
    sym_h: float | None
    sym_d: float | None
    bz_gsm_min: float | None
    ae_index: float | None
    ae_index_max: float | None
    au_index: float | None
    al_index: float | None
    pr_flx_10: float | None
    pr_flx_30: float | None
    pr_flx_60: float | None
    pr_flx_10_max: float | None
    pr_flx_30_max: float | None
    pr_flx_60_max: float | None


class OmniReader:
    def __init__(self, base_path: Path):
        self.base_path = Path(base_path)

    def read_range(self, start: datetime, end: datetime) -> pd.DataFrame:
        frames: list[pd.DataFrame] = []
        start_year = start.year
        end_year = end.year
        for y in range(start_year, end_year + 1):
            p = self.base_path / f"year={y}"
            if not p.exists():
                continue
            for f in p.glob("*.parquet"):
                try:
                    df = pd.read_parquet(f)
                except Exception:
                    continue
                if "Time" not in df.columns:
                    continue
                t = pd.to_datetime(df["Time"], utc=True, errors="coerce")
                df = df[t.between(start, end)]
                if not df.empty:
                    frames.append(df)
        if not frames:
            return pd.DataFrame()
        out = pd.concat(frames, ignore_index=True)
        out = out.sort_values("Time")
        return out
