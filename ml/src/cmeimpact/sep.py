import numpy as np
import pandas as pd
from sentinel.hazard import first_analysis

THR = 10.0
ONSET_POINTS = 3
FILL_GAP = 12


def detect_events(flux: pd.Series, thr: float = THR, merge_h: float = 0.0) -> pd.DataFrame:
    above = (flux >= thr).astype(float).where(flux.notna()).ffill(limit=FILL_GAP).fillna(0).to_numpy(bool)
    edges = np.diff(np.r_[0, above.astype(int), 0])
    starts, ends = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1) - 1
    keep = ends - starts + 1 >= ONSET_POINTS
    starts, ends = starts[keep], ends[keep]
    t = flux.index
    runs = []
    for a, b in zip(starts, ends):
        if runs and (t[a] - t[runs[-1][1]]) <= pd.Timedelta(hours=merge_h):
            runs[-1][1] = b
        else:
            runs.append([a, b])
    rows = []
    for a, b in runs:
        seg = flux.iloc[a:b + 1]
        rows.append({"inicio": t[a], "pico_t": seg.idxmax(), "pico": seg.max(), "fin": t[b]})
    out = pd.DataFrame(rows, columns=["inicio", "pico_t", "pico", "fin"])
    out["duracion_h"] = (out["fin"] - out["inicio"]).dt.total_seconds() / 3600
    return out


def match_events(events: pd.DataFrame, ref: pd.Series, tol_h: float = 6.0) -> pd.Series:
    tol = pd.Timedelta(hours=tol_h)
    hit = [events.index[(events["inicio"] - tol <= t) & (t <= events["fin"] + tol)] for t in ref]
    return pd.Series([h[0] if len(h) else pd.NA for h in hit], index=ref.index, dtype="object")


def cme_first_analysis(cme_raw: list) -> pd.DataFrame:
    rows = []
    for c in cme_raw:
        a = first_analysis(c)
        if a is None:
            continue
        rows.append({"id": c["activityID"], "t0": c["startTime"], "t_analisis": a["submissionTime"],
                     "speed": a.get("speed"), "half_angle": a.get("halfAngle"),
                     "lat": a.get("latitude"), "lon": a.get("longitude"), "ar": c.get("activeRegionNum")})
    df = pd.DataFrame(rows).drop_duplicates("id").set_index("id")
    for c in ("t0", "t_analisis"):
        df[c] = pd.to_datetime(df[c], utc=True)
    df = df.astype({"speed": float, "half_angle": float, "lat": float, "lon": float})
    df["lat"] = df["lat"].where(df["lat"].abs() <= 90)
    df["lon"] = df["lon"].where(df["lon"].abs() <= 180)
    return df[df["speed"] > 0].sort_values("t0")


def window_max(flux: pd.Series, starts: pd.Series, hours: float) -> np.ndarray:
    v, t = flux.to_numpy(dtype=float), flux.index
    a = t.searchsorted(starts)
    b = t.searchsorted(starts + pd.Timedelta(hours=hours))
    return np.array([np.nanmax(v[i:j]) if j > i and not np.isnan(v[i:j]).all() else np.nan for i, j in zip(a, b)])


def has_onset(onsets: pd.Series, starts: pd.Series, ends: pd.Series) -> np.ndarray:
    o = np.sort(onsets.to_numpy())
    return o.searchsorted(ends.to_numpy()) > o.searchsorted(starts.to_numpy())


def add_labels(df: pd.DataFrame, events: pd.DataFrame, flux: pd.Series, window_h: float, coverage: np.ndarray,
               noaa_onsets: pd.Series, donki_cmes: set) -> pd.DataFrame:
    _, cm = attribute(events, df, window_h)
    _, cm_conf = attribute(events[events["confirmado"]], df, window_h)
    out = df.copy()
    out["cobertura"] = coverage
    sin_dato = out["cobertura"] < 0.5
    out["sin_dato"] = sin_dato.astype(int)
    out["ambigua"], out["evento_en_curso"], out["evento"] = cm["ambigua"], cm["evento_en_curso"], cm["evento"]
    out["y"] = cm["y"].astype(float).mask(sin_dato)
    out["y_conf"] = cm_conf["y"].astype(float).mask(sin_dato)
    ev = events.reindex(out["evento"].astype("Int64"))
    out["y_100"] = (out["y"] * ev["y_100"].fillna(0).to_numpy()).astype(float)
    out["log_pico_evento"] = np.log10(ev["pico"].to_numpy()) * np.where(out["y"] == 1, 1, np.nan)
    out["log_pico_ventana"] = np.log10(window_max(flux, out["t0"], window_h))
    out.loc[sin_dato, "log_pico_ventana"] = np.nan
    out["y_donki"] = out.index.isin(donki_cmes).astype(float)
    out.loc[sin_dato, "y_donki"] = np.nan
    t0 = out["t0"]
    prev = has_onset(noaa_onsets, t0 - pd.Timedelta(hours=48), t0)
    out["y_v1"] = np.where(prev, np.nan, has_onset(noaa_onsets, t0, t0 + pd.Timedelta(hours=72)).astype(float))
    return out


def attribute(events: pd.DataFrame, cmes: pd.DataFrame, window_h: float) -> tuple[pd.DataFrame, pd.DataFrame]:
    cmes = cmes.copy()
    cmes["y"], cmes["ambigua"], cmes["evento"] = 0, 0, pd.NA
    t0 = cmes["t0"]
    cmes["evento_en_curso"] = 0
    for _, e in events.iterrows():
        cmes.loc[(t0 >= e["inicio"]) & (t0 <= e["fin"]), "evento_en_curso"] = 1
    events = events.copy()
    events["cme"], events["n_candidatas"], events["retardo_h"] = None, 0, np.nan
    for i, e in events.iterrows():
        cand = cmes[(t0 < e["inicio"]) & (t0 >= e["inicio"] - pd.Timedelta(hours=window_h))]
        events.at[i, "n_candidatas"] = len(cand)
        if cand.empty:
            continue
        best = cand["speed"].idxmax()
        events.at[i, "cme"] = best
        events.at[i, "retardo_h"] = (e["inicio"] - cand.at[best, "t0"]).total_seconds() / 3600
        cmes.loc[best, ["y", "evento"]] = [1, i]
        rest = cand.index.drop(best)
        cmes.loc[rest, "ambigua"] = 1
    cmes.loc[cmes["y"] == 1, "ambigua"] = 0
    return events, cmes


def hybrid_labels(cmes: pd.DataFrame, events: pd.DataFrame, hours: float = 96) -> pd.Series:
    """Rule labels, except that an event DONKI links to a CME (y_donki) is credited to the fastest linked CME
    launched within `hours` before onset."""
    y = cmes["y"].copy()
    span = pd.Timedelta(hours=hours)
    for i, e in events.iterrows():
        cand = cmes[(cmes["y_donki"] == 1) & (cmes["t0"] < e["inicio"]) & (cmes["t0"] >= e["inicio"] - span)]
        if cand.empty:
            continue
        y[cmes.index[(cmes["evento"] == i) & (cmes["y"] == 1)]] = 0
        y[cand["speed"].idxmax()] = 1
    return y.where(cmes["y"].notna())
