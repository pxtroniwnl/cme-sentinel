import os
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import binomtest

from cmeimpact.download import RAW
from cmeimpact.goes import _save

NCEI = RAW.parent / "external" / "ngdc_anomalies"
FLP_RAW = RAW / "flying_laptop_seu.csv"
FLP_URL = "https://darus.uni-stuttgart.de/api/access/datafile/548?format=original"
SAA = {"lat": (-50.0, 0.0), "lon": (-90.0, 40.0)}


def load_ncei(name: str) -> pd.DataFrame:
    with open(os.devnull, "w") as quiet:
        df = pd.read_excel(NCEI / name, engine="xlrd", engine_kwargs={"logfile": quiet})
    df["ADATE"] = pd.to_datetime(df["ADATE"]).dt.tz_localize("UTC")
    return df


def fetch_flying_laptop() -> Path:
    if not _save(FLP_URL, FLP_RAW):
        raise RuntimeError("Flying Laptop SEU file not available")
    return FLP_RAW


def load_flying_laptop(path: Path = FLP_RAW) -> pd.DataFrame:
    df = pd.read_csv(path)
    df.columns = ["lon", "lat", "alt_m", "ms", "time", "fuente"]
    df["t"] = pd.to_datetime(df["ms"], unit="ms", utc=True)
    return df.drop_duplicates(["ms", "lat", "lon"]).sort_values("t").reset_index(drop=True)


def in_saa(lat, lon) -> np.ndarray:
    lat, lon = np.asarray(lat), np.asarray(lon)
    return (lat >= SAA["lat"][0]) & (lat <= SAA["lat"][1]) & (lon >= SAA["lon"][0]) & (lon <= SAA["lon"][1])


def superposed_epoch(daily: pd.Series, dates: pd.Series, days: int = 10) -> pd.DataFrame:
    offsets = list(range(-days, days + 1))
    rows = [daily.reindex(dates.dt.floor("D") + pd.Timedelta(days=k)).to_numpy(dtype=float) for k in offsets]
    return pd.DataFrame(np.vstack(rows).T, columns=offsets)


def rate_ratio(counts: pd.Series, high: pd.Series) -> dict:
    k1, k2 = int(counts[high].sum()), int(counts[~high].sum())
    n1, n2 = int(high.sum()), int((~high).sum())
    p = binomtest(k1, k1 + k2, n1 / (n1 + n2), alternative="greater").pvalue if k1 + k2 else np.nan
    r1, r2 = k1 / max(n1, 1), k2 / max(n2, 1)
    return {"días alto": n1, "anomalías en días alto": k1, "días tranquilos": n2, "anomalías en días tranquilos": k2,
            "tasa alto (por día)": r1, "tasa tranquila (por día)": r2, "razón de tasas": r1 / r2 if r2 else np.inf, "p (una cola)": p}
