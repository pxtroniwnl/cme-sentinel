import json
from pathlib import Path

import numpy as np
import pandas as pd

from cmeimpact import protons
from cmeimpact.evaluate import (
    UNIVERSE_HALF_ANGLE,
    UNIVERSE_SPEED,
    best_tss_threshold,
    oof_by_year,
    universe,
)
from cmeimpact.geometry import connection_sep
from cmeimpact.models import logit_design, make_logit

VERSION = "sep-v2-rt"
V_WIND = 400.0
HIGH_PRECISION = 1 / 3
OUT = Path(__file__).resolve().parents[3] / "backend" / "src" / "sentinel" / "sep_v2.json"


def realtime_frame(df: pd.DataFrame) -> pd.DataFrame:
    return df.assign(flare_log_peak=df["flare_auto_log_peak"], tiene_flare=df["flare_auto_log_peak"].notna().astype(int),
                     sep_conexion=connection_sep(df["lon"], V_WIND))


def high_threshold(y: pd.Series, p: np.ndarray, floor: float) -> float:
    for t in np.unique(p[p >= floor]):
        hit = p >= t
        if y[hit].mean() >= HIGH_PRECISION:
            return float(t)
    return float(p.max())


def fit(df: pd.DataFrame) -> dict:
    principal = (df["sin_dato"] == 0) & (df["evento_en_curso"] == 0)
    tr = principal & df["particion"].isin(["ajuste", "calibración"]) & universe(df)
    x = logit_design(realtime_frame(df[tr]))
    y = df.loc[tr, "y"]
    oof = oof_by_year(make_logit(), x, y, df.loc[tr, "t0"].dt.year).to_numpy()
    medium = best_tss_threshold(y, oof)
    model = make_logit()().fit(x, y)
    scaler, lr = model[0], model[-1]
    return {"version": VERSION, "trained_on": "2010-2022", "target": "SEP >10 MeV >=10 pfu within 24 h",
            "features": list(x.columns), "mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist(),
            "coef": lr.coef_[0].tolist(), "intercept": float(lr.intercept_[0]),
            "universe": {"speed": UNIVERSE_SPEED, "half_angle": UNIVERSE_HALF_ANGLE}, "v_wind": V_WIND,
            "flare_window_h": [3.0, 0.5], "no_flare_log_peak": -7.0,
            "levels": {"medium": medium, "high": high_threshold(y, oof, medium)}}


def main() -> None:
    df = pd.read_parquet(protons.PROTONS_5M.parent / "dataset_sep_v2.parquet")
    spec = fit(df)
    OUT.write_text(json.dumps(spec, indent=2) + "\n")
    print(f"{spec['version']} -> {OUT}  levels={spec['levels']}")


if __name__ == "__main__":
    main()
