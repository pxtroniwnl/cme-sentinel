import re

import numpy as np
import pandas as pd

from cmeimpact.dataset import add_flare_time, flare_flux
from cmeimpact.geometry import connection_sep

LOC_RE = re.compile(r"^([NS])(\d+)([EW])(\d+)")
FAST = 1000.0
H = pd.Timedelta(hours=1)


def parse_location(s) -> tuple[float, float]:
    m = LOC_RE.match(s or "")
    if not m:
        return np.nan, np.nan
    lat = float(m[2]) * (1 if m[1] == "N" else -1)
    lon = float(m[4]) * (1 if m[3] == "W" else -1)
    return lat, lon


def flare_table(flr_raw: list) -> pd.DataFrame:
    rows = []
    for f in flr_raw:
        lat, lon = parse_location(f.get("sourceLocation"))
        rows.append({"id": f["flrID"], "begin": f.get("beginTime"), "peak": f.get("peakTime"), "end": f.get("endTime"),
                     "flux": flare_flux(f.get("classType")), "lat": lat, "lon": lon, "ar": f.get("activeRegionNum")})
    df = pd.DataFrame(rows).drop_duplicates("id").set_index("id")
    for c in ("begin", "peak", "end"):
        df[c] = pd.to_datetime(df[c], utc=True)
    df["dur_min"] = (df["end"] - df["begin"]).dt.total_seconds() / 60
    df["rise_min"] = (df["peak"] - df["begin"]).dt.total_seconds() / 60
    df["dur_min"] = df["dur_min"].where(df["dur_min"].between(0, 720))
    df["rise_min"] = df["rise_min"].where((df["rise_min"] >= 0) & (df["rise_min"] <= df["dur_min"]))
    df["lat"] = df["lat"].where(df["lat"].abs() <= 90)
    df["lon"] = df["lon"].where(df["lon"].abs() <= 180)
    return df


def linked_flares(cme_raw: list, flr_raw: list, flares: pd.DataFrame) -> pd.Series:
    links: dict[str, set] = {}
    for c in cme_raw:
        for x in c.get("linkedEvents") or []:
            if "-FLR-" in x["activityID"]:
                links.setdefault(c["activityID"], set()).add(x["activityID"])
    for f in flr_raw:
        for x in f.get("linkedEvents") or []:
            if "-CME-" in x["activityID"]:
                links.setdefault(x["activityID"], set()).add(f["flrID"])
    best = {}
    for cid, ids in links.items():
        cand = flares.reindex(sorted(ids)).dropna(subset=["flux"])
        if len(cand):
            best[cid] = cand["flux"].idxmax()
    return pd.Series(best, dtype="object")


def _window_sum(s: pd.Series, starts: pd.Series, ends: pd.Series) -> np.ndarray:
    cs = np.r_[0.0, s.to_numpy(dtype=float).cumsum()]
    return cs[s.index.searchsorted(ends)] - cs[s.index.searchsorted(starts)]


def _window_mean(s: pd.Series, ends: pd.Series, hours: float) -> np.ndarray:
    starts = ends - pd.Timedelta(hours=hours)
    num = _window_sum(s.notna(), starts, ends)
    return np.where(num > 0, _window_sum(s.fillna(0), starts, ends) / np.maximum(num, 1), np.nan)


def window_coverage(p10: pd.Series, starts: pd.Series, hours: float) -> np.ndarray:
    return _window_sum(p10.notna(), starts, starts + pd.Timedelta(hours=hours)) / (hours * 12)


def history(cmes: pd.DataFrame, flares: pd.DataFrame) -> pd.DataFrame:
    t0, ta, v = cmes["t0"].to_numpy(), cmes["t_analisis"].to_numpy(), cmes["speed"].to_numpy()
    n24, nfast, vmax, nreg = [], [], [], []
    fpeak, far = flares["peak"].to_numpy(), flares["ar"].to_numpy()
    for i in range(len(cmes)):
        prev = (t0 < t0[i]) & (t0 >= t0[i] - np.timedelta64(24, "h")) & (ta <= ta[i])
        n24.append(int(prev.sum()))
        nfast.append(int((v[prev] >= FAST).sum()))
        vmax.append(float(v[prev].max()) if prev.any() else 0.0)
        ar = cmes["ar"].iat[i]
        if pd.isna(ar):
            nreg.append(0)
        else:
            nreg.append(int(((far == ar) & (fpeak < t0[i]) & (fpeak >= t0[i] - np.timedelta64(48, "h"))).sum()))
    return pd.DataFrame({"n_cme_24h": n24, "n_cme_rapidas_24h": nfast, "vmax_cme_24h": vmax,
                         "flares_region_48h": nreg}, index=cmes.index)


def speed_percentile(df: pd.DataFrame, days: int = 365, min_prior: int = 50) -> pd.Series:
    order = df.sort_values("t0")
    t0, ta, v = order["t0"].to_numpy(), order["t_analisis"].to_numpy(), order["speed"].to_numpy()
    out = np.full(len(order), np.nan)
    for i in range(len(order)):
        prior = (t0 < t0[i]) & (t0 >= t0[i] - np.timedelta64(days, "D")) & (ta <= ta[i])
        if prior.sum() >= min_prior:
            out[i] = (v[prior] < v[i]).mean()
    return pd.Series(out, index=order.index).reindex(df.index)


def build(cmes: pd.DataFrame, flares: pd.DataFrame, linked: pd.Series, omni: pd.DataFrame, p10: pd.Series) -> pd.DataFrame:
    df = cmes.copy()
    fl = flares.reindex(linked.reindex(df.index))
    fl.index = df.index
    df["tiene_flare"] = fl["flux"].notna().astype(int)
    df["flare_log_peak"] = np.log10(fl["flux"])
    df["flare_duracion"], df["flare_rise"] = fl["dur_min"], fl["rise_min"]
    df["flare_lat"], df["flare_lon"] = fl["lat"], fl["lon"]
    df["ar"] = fl["ar"].fillna(df["ar"])
    auto = add_flare_time(df.rename(columns={"t0": "start"}), flares.dropna(subset=["peak", "flux"]).reset_index())
    df["flare_auto_log_peak"] = np.log10(auto["flare_flux"]).to_numpy()
    df["log_speed"] = np.log10(df["speed"])
    t_omni = df["t0"].dt.floor("h")
    df["v_viento"] = _window_mean(omni["v"], t_omni, 6)
    df["f107_81d"] = omni["f107"].rolling("81D", closed="left").mean().reindex(t_omni).to_numpy()
    df["speed_rel"] = df["speed"] - df["v_viento"]
    v_fp = df["v_viento"].fillna(400.0)
    df["lon_fuente"] = df["flare_lon"].fillna(df["lon"])
    df["sep_conexion"] = connection_sep(df["lon_fuente"], v_fp)
    df["sep_conexion_cme"] = connection_sep(df["lon"], v_fp)
    pre = _window_mean(p10, df["t0"], 6)
    base = p10.resample("1h").mean().rolling("27D", closed="left").median().reindex(t_omni).to_numpy()
    df["proton_fondo"] = np.log10(pre)
    df["proton_fondo_rel"] = np.log10(pre / base)
    df = df.join(history(df, flares))
    return df
