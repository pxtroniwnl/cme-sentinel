import numpy as np
import pandas as pd

from cmeimpact.dataset import flare_flux
from cmeimpact.features import (
    _window_mean,
    flare_table,
    parse_location,
    window_coverage,
)
from cmeimpact.geometry import connection_sep
from cmeimpact.sep import attribute

MIN_FLUX = 1e-5
WINDOW_H = 24.0
V_WIND = 400.0
DEFAULT_DUR_MIN = 20.0
FAST_FEATURES = ["log_flux", "log_dur"]
FAST_DELAY_MIN = 5
CUTS = {"ciclo 23": "1996-01-01", "ajuste": "2010-01-01", "calibración": "2020-01-01", "prueba": "2023-01-01", "posterior": "2026-08-01"}


def submissions(flr_raw: list) -> pd.Series:
    s = pd.Series({f["flrID"]: f.get("submissionTime") for f in flr_raw if f.get("flrID")})
    s = s[~s.index.duplicated()]
    return pd.to_datetime(s, utc=True)


def partition(t: pd.Series) -> pd.Series:
    bins = [pd.Timestamp(v) for v in CUTS.values()] + [pd.Timestamp("2100-01-01")]
    return pd.cut(t.dt.tz_localize(None), bins=bins, labels=list(CUTS), right=False).astype(str)


def availability(fl: pd.DataFrame, flr_raw: list, tol_min: float = 30) -> pd.DataFrame:
    """When each flare became public in real time: its DONKI submissionTime, else the DONKI median latency of that year."""
    d = flare_table(flr_raw)
    d["sub"] = submissions(flr_raw).reindex(d.index)
    d = d.dropna(subset=["peak", "sub"]).sort_values("peak")
    d = d[d["flux"] >= MIN_FLUX]
    lat_h = (d["sub"] - d["peak"]).dt.total_seconds() / 3600
    med = lat_h.groupby(d["peak"].dt.year).median()
    m = pd.merge_asof(fl[["peak"]].reset_index().sort_values("peak"), d[["peak", "sub"]].rename(columns={"peak": "p_donki"}),
                      left_on="peak", right_on="p_donki", direction="nearest",
                      tolerance=pd.Timedelta(minutes=tol_min)).set_index(fl.index.name or "index")
    out = fl.copy()
    out["t_disponible"] = m["sub"].reindex(out.index)
    out["disponible_estimado"] = out["t_disponible"].isna()
    fallback = out["peak"] + pd.to_timedelta(out["peak"].dt.year.map(med).fillna(lat_h.median()), unit="h")
    out["t_disponible"] = out["t_disponible"].fillna(fallback)
    return out


def build(fl: pd.DataFrame, p10: pd.Series, events: pd.DataFrame) -> pd.DataFrame:
    fl = fast_features(fl)
    t = fl["peak"]
    fl["sep_conexion"] = connection_sep(fl["lon"], V_WIND)
    hourly = p10.resample("1h").mean()
    pre = _window_mean(p10, t, 6)
    base = hourly.rolling("27D", closed="left").median().reindex(t.dt.floor("h")).to_numpy()
    fl["proton_fondo_rel"] = np.log10(pre / base)
    fl["proton_pendiente"] = np.log10(_window_mean(p10, t, 1) / _window_mean(p10, t - pd.Timedelta(hours=1), 5))
    fl["h_hasta_disponible"] = (fl["t_disponible"] - t).dt.total_seconds() / 3600
    fl = label(fl, events)
    fl["sin_dato"] = (window_coverage(p10, t, WINDOW_H) < 0.5).astype(int)
    return fl


def fast_features(fl: pd.DataFrame) -> pd.DataFrame:
    fl = fl[(fl["flux"] >= MIN_FLUX) & fl["peak"].notna()].sort_values("peak").copy()
    fl["log_flux"] = np.log10(fl["flux"])
    fl["log_dur"] = np.log10(fl["dur_min"].clip(1, 720)).fillna(np.log10(DEFAULT_DUR_MIN))
    return fl


def label(fl: pd.DataFrame, events: pd.DataFrame) -> pd.DataFrame:
    _, lab = attribute(events, fl.assign(t0=fl["peak"], speed=fl["flux"]), WINDOW_H)
    fl = fl.copy()
    fl[["y", "ambigua", "evento_en_curso", "evento"]] = lab[["y", "ambigua", "evento_en_curso", "evento"]]
    fl["particion"] = partition(fl["peak"])
    return fl


def noaa_event_list(spe: pd.DataFrame) -> pd.DataFrame:
    """NOAA SPE list as events: onset known, end unknown, so the in-progress window closes at the peak."""
    return pd.DataFrame({"inicio": spe["inicio"], "fin": spe["pico"].fillna(spe["inicio"]).clip(lower=spe["inicio"])})


def design(df: pd.DataFrame, extra: tuple = ()) -> pd.DataFrame:
    x = pd.DataFrame(index=df.index)
    x["log_flux"] = df["log_flux"]
    x["sin_ubicacion"] = df["sep_conexion"].isna().astype(float)
    x["sep_conexion"] = df["sep_conexion"].fillna(180.0) / 180.0
    x["log_flux_x_sep"] = (x["log_flux"] + 4) * x["sep_conexion"]
    for c in extra:
        x[c] = df[c].fillna(0.0)
    return x


def design_fast(df: pd.DataFrame) -> pd.DataFrame:
    return df[FAST_FEATURES].copy()


def fast_available(df: pd.DataFrame) -> pd.Series:
    """Real-time availability through the SWPC GOES feed: flare end (or peak + 30 min) plus a short delay."""
    return df["end"].fillna(df["peak"] + pd.Timedelta(minutes=30)) + pd.Timedelta(minutes=FAST_DELAY_MIN)


def lead_by_event(events: pd.DataFrame, alerts: pd.DataFrame, window_h: float = WINDOW_H) -> pd.DataFrame:
    """For each event, the earliest alert (t_source within window_h before onset) and when it became available."""
    rows = []
    for i, e in events.iterrows():
        a = alerts[(alerts["t_fuente"] < e["inicio"]) & (alerts["t_fuente"] >= e["inicio"] - pd.Timedelta(hours=window_h))]
        a = a[a["alerta"]]
        first = a["t_disponible"].min() if len(a) else pd.NaT
        rows.append({"evento": i, "inicio": e["inicio"], "avisado": len(a) > 0,
                     "h_antes": (e["inicio"] - first).total_seconds() / 3600 if len(a) else np.nan})
    out = pd.DataFrame(rows).set_index("evento")
    out["avisado_antes"] = out["h_antes"] > 0
    return out


def false_alarms_per_year(alerts: pd.DataFrame, events: pd.DataFrame, years: float, window_h: float = WINDOW_H) -> float:
    on = np.sort(events["inicio"].dt.tz_convert(None).to_numpy("datetime64[ns]"))
    t = alerts.loc[alerts["alerta"], "t_fuente"].dt.tz_convert(None).to_numpy("datetime64[ns]")
    hit = on.searchsorted(t + np.timedelta64(int(window_h * 3600), "s")) > on.searchsorted(t)
    return float((~hit).sum() / years)


ROT_DEG_DAY = 13.2


def noaa_flares(xra: pd.DataFrame, fla: pd.DataFrame, srs: pd.DataFrame, min_flux: float = MIN_FLUX) -> pd.DataFrame:
    x = xra.assign(flux=xra["clase"].map(flare_flux)).query("flux >= @min_flux").dropna(subset=["pico"]).copy()
    x.index = x["dia"] + "-" + x["evento"]
    x = x[~x.index.duplicated()]
    same = x[["dia", "evento"]].merge(fla[["dia", "evento", "ubicacion"]].drop_duplicates(["dia", "evento"]),
                                      on=["dia", "evento"], how="left")["ubicacion"].to_numpy()
    lat, lon = zip(*[parse_location(s if isinstance(s, str) else None) for s in same])
    x["lat"], x["lon"], x["fuente_ubicacion"] = lat, lon, np.where(pd.notna(same), "FLA", None)
    s = srs.copy()
    s[["lat", "lon"]] = [parse_location(u if isinstance(u, str) else None) for u in s["ubicacion"]]
    s = s.sort_values("valido")
    for i in x.index[x["lon"].isna() & x["region"].notna()]:
        r = s[(s["region"] == x.at[i, "region"]) & (s["valido"] <= x.at[i, "pico"] + pd.Timedelta(days=1))]
        if r.empty:
            continue
        r = r.iloc[(r["valido"] - x.at[i, "pico"]).abs().argmin()]
        dt_days = (x.at[i, "pico"] - r["valido"]).total_seconds() / 86400
        x.loc[i, ["lat", "lon", "fuente_ubicacion"]] = [r["lat"], r["lon"] + ROT_DEG_DAY * dt_days, "SRS"]
    x.loc[x["lon"].abs() > 120, ["lat", "lon", "fuente_ubicacion"]] = [np.nan, np.nan, None]
    out = x.rename(columns={"inicio": "begin", "pico": "peak", "fin": "end"})
    out["dur_min"] = (out["end"] - out["begin"]).dt.total_seconds() / 60
    out["rise_min"] = (out["peak"] - out["begin"]).dt.total_seconds() / 60
    return out[["begin", "peak", "end", "flux", "lat", "lon", "region", "fuente_ubicacion", "dur_min", "rise_min"]]


def srs_days(xra: pd.DataFrame, fla: pd.DataFrame, min_flux: float = MIN_FLUX) -> list:
    big = xra[xra["clase"].map(flare_flux) >= min_flux]
    known = set(zip(fla["dia"], fla["evento"]))
    need = {d for d, e in zip(big["dia"], big["evento"]) if (d, e) not in known}
    return sorted({pd.Timestamp(d) + pd.Timedelta(days=k) for d in need for k in (0, 1)})


def lead_two_pass(events: pd.DataFrame, alerts: pd.DataFrame, window_h: float = WINDOW_H) -> pd.DataFrame:
    """Like lead_by_event, but an alert with t_retirada (second pass withdrew it) only counts if the event
    started before the withdrawal."""
    rows = []
    for i, e in events.iterrows():
        a = alerts[alerts["alerta"] & (alerts["t_fuente"] < e["inicio"]) & (alerts["t_fuente"] >= e["inicio"] - pd.Timedelta(hours=window_h))]
        a = a[a["t_retirada"].isna() | (a["t_retirada"] > e["inicio"])]
        first = a["t_disponible"].min() if len(a) else pd.NaT
        rows.append({"evento": i, "inicio": e["inicio"], "avisado": len(a) > 0,
                     "h_antes": (e["inicio"] - first).total_seconds() / 3600 if len(a) else np.nan})
    out = pd.DataFrame(rows).set_index("evento")
    out["avisado_antes"] = out["h_antes"] > 0
    return out
