import json
import re

import numpy as np
import pandas as pd
from sentinel.donki import normalize_cmes

from cmeimpact.download import RAW
from cmeimpact.geometry import angle_to_earth, hits_earth, transit_hours
from cmeimpact.goes import E2_PARQUET

KP_THR = 7.0
P10_THR = 10.0
PRE_H = 6
FLARE_PRE_H = 3
FLARE_POST_H = 0.5
PRIOR_H = 72
E2_THR = 1000.0
REL_K = 3.0
REL_FLOOR = 10.0
SHOCK_DV = 50.0
SHOCK_SEARCH_H = 24
NOW_H = 3
POST_H = 72
FLARE_RE = re.compile(r"^([ABCMX])(\d+(?:\.\d+)?)")
FLARE_BASE = {"A": 1e-8, "B": 1e-7, "C": 1e-6, "M": 1e-5, "X": 1e-4}


def flare_flux(class_type) -> float:
    m = FLARE_RE.match(class_type or "")
    return FLARE_BASE[m.group(1)] * float(m.group(2)) if m else np.nan


def cme_table(cme_raw: list) -> pd.DataFrame:
    df = pd.DataFrame(normalize_cmes(cme_raw))
    for c in ("start", "t21_5", "earth_arrival"):
        df[c] = pd.to_datetime(df[c], utc=True)
    return df.drop(columns=["linked", "note"]).drop_duplicates("id").set_index("id")


def _np(s: pd.Series) -> np.ndarray:
    return s.dt.tz_convert("UTC").dt.tz_localize(None).to_numpy("datetime64[us]")


def flare_table(flr_raw: list) -> pd.DataFrame:
    rows = [(f.get("peakTime"), flare_flux(f.get("classType"))) for f in flr_raw if isinstance(f, dict)]
    df = pd.DataFrame(rows, columns=["peak", "flux"]).dropna()
    df["peak"] = pd.to_datetime(df["peak"], utc=True)
    return df.sort_values("peak").reset_index(drop=True)


def add_flare_time(df: pd.DataFrame, flares: pd.DataFrame) -> pd.DataFrame:
    peaks, flux = _np(flares["peak"]), flares["flux"].to_numpy()
    lo = np.searchsorted(peaks, _np(df["start"] - pd.Timedelta(hours=FLARE_PRE_H)))
    hi = np.searchsorted(peaks, _np(df["start"] + pd.Timedelta(hours=FLARE_POST_H)))
    df = df.copy()
    df["flare_flux"] = [flux[a:b].max() if b > a else np.nan for a, b in zip(lo, hi)]
    return df


def add_prior(df: pd.DataFrame) -> pd.DataFrame:
    starts = _np(df["start"])
    speed = df["speed"].to_numpy()
    df = df.copy()
    n, vmax = [], []
    for i, t in enumerate(starts):
        a = np.searchsorted(starts, t - np.timedelta64(PRIOR_H, "h"))
        n.append(i - a)
        v = speed[a:i]
        vmax.append(np.nanmax(v) if len(v) and not np.all(np.isnan(v)) else np.nan)
    df["prior_n"], df["prior_vmax"] = n, vmax
    return df


def add_geometry(df: pd.DataFrame) -> pd.DataFrame:
    df = df.dropna(subset=["start", "speed", "lat", "lon", "half_angle"]).copy()
    df["angle"] = angle_to_earth(df["lat"], df["lon"])
    df["hits"] = hits_earth(df["lat"], df["lon"], df["half_angle"])
    df["arrival_est"] = df["start"] + pd.to_timedelta(transit_hours(df["speed"].to_numpy()), unit="h")
    df["arrival"] = df["earth_arrival"].fillna(df["arrival_est"]).dt.round("s").astype("datetime64[us, UTC]")
    return df


def add_context(df: pd.DataFrame, omni: pd.DataFrame) -> pd.DataFrame:
    kp, dst, f107, p10 = omni["kp"], omni["dst"], omni["f107"], omni["p10"]
    r24 = lambda s, fn: getattr(s.rolling("24h", closed="left"), fn)()
    df = df.copy()
    idx = df["start"].dt.floor("h")
    df["kp_pre24"] = r24(kp, "max").reindex(idx).to_numpy()
    df["dst_pre24"] = r24(dst, "min").reindex(idx).to_numpy()
    df["p10_pre24"] = r24(p10, "max").reindex(idx).to_numpy()
    df["f107_pre81"] = f107.rolling("81D", closed="left").mean().reindex(idx).to_numpy()
    return df


def add_label(df: pd.DataFrame, omni: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    kp_end = omni["kp"].last_valid_index()
    kp_max = omni["kp"].to_numpy()
    t = omni.index
    lo = t.searchsorted(df["arrival"] - pd.Timedelta(hours=PRE_H))
    hi = t.searchsorted(df["arrival"] + pd.Timedelta(hours=POST_H))
    p10 = omni["p10"].to_numpy()
    wmax = lambda a, l, h: np.nanmax(a[l:h]) if h > l and not np.all(np.isnan(a[l:h])) else np.nan
    df["kp_win"] = [wmax(kp_max, l, h) for l, h in zip(lo, hi)]
    df["p10_win"] = [wmax(p10, l, h) for l, h in zip(lo, hi)]
    covered = df["arrival"] + pd.Timedelta(hours=POST_H) <= kp_end
    df = df[covered & df["kp_win"].notna()].copy()
    df["y_geo"] = (df["kp_win"] >= KP_THR).astype(int)
    df["y_full"] = ((df["kp_win"] >= KP_THR) | (df["p10_win"].fillna(0) >= P10_THR)).astype(int)
    df["p10_known"] = df["p10_win"].notna()
    return df


def _win_max(series: pd.Series, lo: pd.Series, hi: pd.Series) -> list:
    t, v = _np(series.index.to_series()), series.to_numpy()
    a, b = np.searchsorted(t, _np(lo)), np.searchsorted(t, _np(hi))
    return [np.nanmax(v[i:j]) if j > i and not np.all(np.isnan(v[i:j])) else np.nan for i, j in zip(a, b)]


def add_e2(df: pd.DataFrame, e2: pd.Series) -> pd.DataFrame:
    df = df.copy()
    end = e2.dropna().index.max()
    df["e2_win"] = _win_max(e2, df["arrival"] - pd.Timedelta(hours=PRE_H), df["arrival"] + pd.Timedelta(hours=POST_H))
    df["e2_pre24"] = _win_max(e2, df["start"] - pd.Timedelta(hours=24), df["start"])
    df = df[df["e2_win"].notna() & (df["arrival"] + pd.Timedelta(hours=POST_H) <= end)].copy()
    df["y_elec"] = (df["e2_win"] >= E2_THR).astype(int)
    df["attributable"] = ~(df["e2_pre24"] >= E2_THR)
    df["y_rel"] = (df["e2_win"] / (df["e2_pre24"].fillna(0) + REL_FLOOR) >= REL_K).astype(int)
    return df


def add_l1(df: pd.DataFrame, omni: pd.DataFrame, e2: pd.Series) -> pd.DataFrame:
    dv = omni["v"].diff(2)
    shock, found, jump = [], [], []
    for arr in df["arrival"]:
        w = dv.loc[arr - pd.Timedelta(hours=SHOCK_SEARCH_H): arr + pd.Timedelta(hours=SHOCK_SEARCH_H)].dropna()
        ok = len(w) > 0 and w.max() >= SHOCK_DV
        shock.append(w.idxmax() if ok else arr)
        found.append(int(ok))
        jump.append(w.max() if len(w) else np.nan)
    df = df.copy()
    df["shock"], df["shock_found"], df["shock_dv"] = shock, found, jump
    end = df["shock"] + pd.Timedelta(hours=NOW_H)
    for name, col, fn in (("bz_min", "bz", "min"), ("b_max", "b", "max"), ("v_max", "v", "max"),
                          ("pdyn_max", "pdyn", "max"), ("n_max", "n", "max")):
        vals = _win_max(omni[col] if fn == "max" else -omni[col], df["shock"], end)
        df[name] = vals if fn == "max" else [-x for x in vals]
    df["e2_now"] = _win_max(e2, end, df["shock"] + pd.Timedelta(hours=POST_H))
    df["e2_pre_shock"] = _win_max(e2, df["shock"] - pd.Timedelta(hours=24), df["shock"])
    df = df[df["e2_now"].notna()].copy()
    df["y_now"] = (df["e2_now"] >= E2_THR).astype(int)
    df["y_now_rel"] = (df["e2_now"] / (df["e2_pre_shock"].fillna(0) + REL_FLOOR) >= REL_K).astype(int)
    return df


def quantile_map(x: pd.Series, src: pd.Series, ref: pd.Series, n: int = 200) -> pd.Series:
    q = np.linspace(0, 1, n + 1)
    sq, rq = np.quantile(src, q), np.quantile(ref, q)
    return pd.Series(np.interp(x.to_numpy(), sq, rq), index=x.index)


def combined_e2(path=None, overlap=("2019-01-01", "2020-03-04")) -> pd.Series:
    g = pd.read_parquet(path or E2_PARQUET)
    o = g.loc[overlap[0]:overlap[1]].dropna()
    ep = g["epead"].dropna()
    mapped = quantile_map(ep, o["epead"], o["mpsh"])
    return g["mpsh"].combine_first(mapped).dropna().sort_index()


def build(omni: pd.DataFrame) -> pd.DataFrame:
    cme = json.loads((RAW / "donki_CME.json").read_text())
    flr = json.loads((RAW / "donki_FLR.json").read_text())
    df = cme_table(cme).dropna(subset=["start"]).sort_values("start")
    df = add_prior(add_flare_time(df, flare_table(flr)))
    df = add_label(add_context(add_geometry(df), omni), omni)
    return df[df["hits"]].sort_values("start")
