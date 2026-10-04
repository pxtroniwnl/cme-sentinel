from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import pandas as pd


@dataclass
class TleRow:
    norad_id: int
    epoch: datetime
    line1: str | None
    line2: str | None
    decay_date: str | None


class GpHistoryReader:
    def __init__(self, base_path: Path):
        self.base_path = Path(base_path)

    def find_nearest(self, norad_id: int, t: datetime, window_days: float = 7.0) -> TleRow | None:
        if t.tzinfo is None:
            t = t.replace(tzinfo=pd.Timestamp(t).tzinfo or __import__("datetime").timezone.utc)
        t = pd.Timestamp(t, tz="UTC")
        candidates = []
        for p in self.base_path.glob("**/*.parquet"):
            try:
                df = pd.read_parquet(p)
            except Exception:
                continue
            if df.empty:
                continue
            mask = (df["NORAD_CAT_ID"] == norad_id) if "NORAD_CAT_ID" in df else False
            dfc = df[mask] if hasattr(mask, "__len__") else df
            if dfc.empty:
                continue
            if "EPOCH" in dfc:
                epochs = pd.to_datetime(dfc["EPOCH"], utc=True, errors="coerce")
                dfc = dfc[epochs.notna()]
                epochs = epochs[epochs.notna()]
            else:
                continue
            for _, row in dfc.iterrows():
                e = epochs.iloc[_] if False else pd.Timestamp(row["EPOCH"], tz="UTC") if "EPOCH" in row else t
                decay = str(row.get("DECAY_DATE", "")) if "DECAY_DATE" in row else ""
                if decay != "":
                    continue
                delta_d = abs((t - pd.Timestamp(e)).total_seconds()) / 86400.0
                if delta_d <= window_days:
                    candidates.append(
                        TleRow(
                            norad_id=int(row["NORAD_CAT_ID"]),
                            epoch=pd.Timestamp(e).to_pydatetime(),
                            line1=row.get("TLE_LINE1"),
                            line2=row.get("TLE_LINE2"),
                            decay_date=decay,
                        )
                    )
        if not candidates:
            return None
        return min(candidates, key=lambda x: abs((t - pd.Timestamp(x.epoch)).total_seconds()))
