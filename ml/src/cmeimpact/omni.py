import pandas as pd

from cmeimpact.download import RAW

COLS = {0: "year", 1: "doy", 2: "hour", 8: "b", 16: "bz", 23: "n", 24: "v", 28: "pdyn", 38: "kp10", 39: "ssn", 40: "dst",
        45: "p10", 50: "f107"}
FILLS = {"kp10": 99, "ssn": 999, "dst": 99999, "p10": 99999.99, "f107": 999.9, "b": 999.9, "bz": 999.9, "n": 999.9,
         "v": 9999.0, "pdyn": 99.99}


def load_omni(path=None) -> pd.DataFrame:
    df = pd.read_csv(path or RAW / "omni2_all_years.dat", sep=r"\s+", header=None,
                     usecols=list(COLS)).rename(columns=COLS)
    for c, fill in FILLS.items():
        df[c] = df[c].where(df[c] < fill)
    t = pd.to_datetime(df["year"].astype(int).astype(str), format="%Y") \
        + pd.to_timedelta(df["doy"] - 1, unit="D") + pd.to_timedelta(df["hour"], unit="h")
    out = df[["kp10", "ssn", "dst", "p10", "f107", "b", "bz", "n", "v", "pdyn"]].copy()
    out["kp"] = out.pop("kp10") / 10
    out.index = t.dt.tz_localize("UTC")
    out.index.name = "time"
    return out.sort_index()
