import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from cmeimpact import flare_alert, protons, swpc
from cmeimpact.download import RAW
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
CAL_WINDOW = ("2023-01-01", "2025-01-01")
V_WIND = 400.0
HIGH_PRECISION = 1 / 3
OUT = Path(__file__).resolve().parents[3] / "backend" / "src" / "sentinel" / "sep_v2.json"
FLARE_VERSION = "sep-flare-v1"
FLARE2_VERSION = "sep-flare-v2"
FLARE2_OUT = OUT.with_name("sep_flare_v2.json")
CYCLE23 = ("1996-08-01", "2010-03-31")
FLARE_OUT = OUT.with_name("sep_flare_v1.json")
FLARE_LOC_VERSION = "sep-flare-v1-loc"
FLARE_LOC_OUT = OUT.with_name("sep_flare_loc_v1.json")
FLARES = protons.PROTONS_5M.parent / "flares_m.parquet"


def realtime_frame(df: pd.DataFrame) -> pd.DataFrame:
    return df.assign(flare_log_peak=df["flare_auto_log_peak"], tiene_flare=df["flare_auto_log_peak"].notna().astype(int),
                     sep_conexion=connection_sep(df["lon"], V_WIND))


def high_threshold(y: pd.Series, p: np.ndarray, floor: float) -> float:
    for t in np.unique(p[p >= floor]):
        hit = p >= t
        if y[hit].mean() >= HIGH_PRECISION:
            return float(t)
    return float(p.max())


def logit_spec(model, features: list) -> dict:
    scaler, lr = model[0], model[-1]
    return {"features": list(features), "mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist(),
            "coef": lr.coef_[0].tolist(), "intercept": float(lr.intercept_[0])}


def spec_probability(spec: dict, x: pd.DataFrame) -> np.ndarray:
    z = (x[spec["features"]].to_numpy(float) - spec["mean"]) / spec["scale"] @ np.array(spec["coef"]) + spec["intercept"]
    return 1 / (1 + np.exp(-z))


def platt(p: np.ndarray, y: pd.Series) -> dict:
    z = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6))).reshape(-1, 1)
    lr = LogisticRegression(C=1e6, max_iter=5000).fit(z, y)
    return {"method": "platt", "coef": float(lr.coef_[0][0]), "intercept": float(lr.intercept_[0]),
            "fitted_on": f"{CAL_WINDOW[0]}..{CAL_WINDOW[1]}"}


def usable(df: pd.DataFrame) -> pd.Series:
    return (df["sin_dato"] == 0) & (df["evento_en_curso"] == 0)


def cme_probability(spec: dict, df: pd.DataFrame) -> np.ndarray:
    p = pd.Series(0.0, index=df.index)
    u = universe(df)
    p[u] = spec_probability(spec, logit_design(realtime_frame(df[u])))
    return p.to_numpy()


def design_located(fl: pd.DataFrame) -> pd.DataFrame:
    return flare_alert.design(fl, ("log_dur",))


def fit(df: pd.DataFrame) -> dict:
    principal = usable(df)
    tr = principal & df["particion"].isin(["ajuste", "calibración"]) & universe(df)
    x = logit_design(realtime_frame(df[tr]))
    y = df.loc[tr, "y"]
    oof = oof_by_year(make_logit(), x, y, df.loc[tr, "t0"].dt.year).to_numpy()
    medium = best_tss_threshold(y, oof)
    model = make_logit()().fit(x, y)
    cal = principal & universe(df) & (df["t0"] >= CAL_WINDOW[0]) & (df["t0"] < CAL_WINDOW[1])
    return {"version": VERSION, "trained_on": "2010-2022", "target": "SEP >10 MeV >=10 pfu within 24 h",
            **logit_spec(model, x.columns),
            "calibration": platt(model.predict_proba(logit_design(realtime_frame(df[cal])))[:, 1], df.loc[cal, "y"]),
            "universe": {"speed": UNIVERSE_SPEED, "half_angle": UNIVERSE_HALF_ANGLE}, "v_wind": V_WIND,
            "flare_window_h": [3.0, 0.5], "no_flare_log_peak": -7.0,
            "levels": {"medium": medium, "high": high_threshold(y, oof, medium)}}


def fit_flare(fl: pd.DataFrame, parts=("ajuste", "calibración"), version: str = FLARE_VERSION,
              trained_on: str = "2010-2022", design=flare_alert.design_fast) -> dict:
    tr = usable(fl) & fl["particion"].isin(parts)
    x, y = design(fl[tr]), fl.loc[tr, "y"].astype(int)
    oof = oof_by_year(make_logit(), x, y, fl.loc[tr, "peak"].dt.year).to_numpy()
    medium = best_tss_threshold(y, oof)
    return {"version": version, "trained_on": trained_on, "target": "SEP >10 MeV >=10 pfu within 24 h of flare peak",
            **logit_spec(make_logit()().fit(x, y), x.columns), "min_flux": flare_alert.MIN_FLUX,
            "default_dur_min": flare_alert.DEFAULT_DUR_MIN, "v_wind": flare_alert.V_WIND,
            "levels": {"medium": medium, "high": high_threshold(y, oof, medium)}}


def noaa_catalog(start: str, end) -> pd.DataFrame:
    days = pd.date_range(start, end, freq="D")
    keys = set(days.strftime("%Y%m%d"))
    xra, fla = swpc.parse_events({k: v for k, v in swpc.fetch_daily("events", days).items() if k in keys})
    srs = swpc.parse_srs(swpc.fetch_daily("srs", flare_alert.srs_days(xra, fla)))
    return flare_alert.noaa_flares(xra, fla, srs)


def flare_dataset_cycle23() -> pd.DataFrame:
    fl = flare_alert.fast_features(noaa_catalog(CYCLE23[0], CYCLE23[1]))
    fl = flare_alert.label(fl, flare_alert.noaa_event_list(protons.parse_noaa_spe()))
    fl["sin_dato"] = 0
    return fl


def flare_dataset() -> pd.DataFrame:
    fl = noaa_catalog("2010-04-01", pd.Timestamp.now(tz="UTC").date())
    fl.index.name = "id"
    fl = flare_alert.availability(fl, json.loads((RAW / "donki_FLR.json").read_text()))
    p5 = pd.read_parquet(protons.PROTONS_5M)
    events = pd.read_parquet(protons.PROTONS_5M.parent / "sep_events.parquet")
    return flare_alert.build(fl, p5[["p10e", "p10w"]].max(axis=1), events)


def main() -> None:
    df = pd.read_parquet(protons.PROTONS_5M.parent / "dataset_sep_v2.parquet")
    fl = pd.read_parquet(FLARES)
    loc = fit_flare(fl, version=FLARE_LOC_VERSION, design=design_located)
    for spec, out in ((fit(df), OUT), (fit_flare(fl), FLARE_OUT), (loc, FLARE_LOC_OUT)):
        out.write_text(json.dumps(spec, indent=2) + "\n")
        print(f"{spec['version']} -> {out}  levels={spec['levels']}")


if __name__ == "__main__":
    main()
