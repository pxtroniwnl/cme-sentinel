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
                     "lat": a.get("latitude"), "lon": a.get("longitude")})
    df = pd.DataFrame(rows).drop_duplicates("id").set_index("id")
    for c in ("t0", "t_analisis"):
        df[c] = pd.to_datetime(df[c], utc=True)
    df = df.astype({"speed": float, "half_angle": float, "lat": float, "lon": float})
    return df[df["speed"] > 0].sort_values("t0")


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
