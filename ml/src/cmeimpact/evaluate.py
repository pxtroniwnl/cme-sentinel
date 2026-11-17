import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, roc_auc_score

SEED = 42
UNIVERSE_SPEED = 500.0
UNIVERSE_HALF_ANGLE = 20.0


def universe(df: pd.DataFrame) -> pd.Series:
    return (df["speed"] >= UNIVERSE_SPEED) & (df["half_angle"] >= UNIVERSE_HALF_ANGLE)


def scores(y, p, thr: float, base: float) -> dict:
    y, p = np.asarray(y, dtype=float), np.asarray(p, dtype=float)
    yhat = p >= thr
    tp, fp = np.sum(yhat & (y == 1)), np.sum(yhat & (y == 0))
    fn, tn = np.sum(~yhat & (y == 1)), np.sum(~yhat & (y == 0))
    pod = tp / max(tp + fn, 1)
    pofd = fp / max(fp + tn, 1)
    den = (tp + fn) * (fn + tn) + (tp + fp) * (fp + tn)
    brier = np.mean((p - y) ** 2)
    brier_ref = np.mean((base - y) ** 2)
    prec = tp / max(tp + fp, 1)
    spec = tn / max(tn + fp, 1)
    mcc_den = np.sqrt(float(tp + fp) * (tp + fn) * (tn + fp) * (tn + fn))
    both = 0 < y.sum() < len(y)
    return {"TSS": pod - pofd, "HSS": 2 * (tp * tn - fn * fp) / den if den else 0.0, "POD": pod,
            "FAR": fp / max(tp + fp, 1), "PR-AUC": average_precision_score(y, p) if y.sum() else np.nan,
            "Brier": brier, "BSS": 1 - brier / brier_ref, "Precisión": prec, "Recall": pod, "Especificidad": spec,
            "F1": 2 * prec * pod / (prec + pod) if prec + pod else 0.0, "Exactitud balanceada": (pod + spec) / 2,
            "MCC": (tp * tn - fp * fn) / mcc_den if mcc_den else 0.0, "Exactitud": (tp + tn) / len(y),
            "ROC-AUC": roc_auc_score(y, p) if both else np.nan, "TP": tp, "FP": fp, "FN": fn, "TN": tn}


def best_tss_threshold(y, p) -> float:
    cand = np.unique(np.asarray(p)[np.asarray(y) == 1])
    tss = [scores(y, p, t, 0.0)["TSS"] for t in cand]
    return float(cand[int(np.argmax(tss))]) if len(cand) else 0.5


def block_bootstrap(y, preds: dict, groups, base: float, n: int = 1000, seed: int = SEED) -> pd.DataFrame:
    y = np.asarray(y, dtype=float)
    groups = np.asarray(groups)
    labels, inv = np.unique(groups, return_inverse=True)
    members = [np.flatnonzero(inv == k) for k in range(len(labels))]
    rng = np.random.default_rng(seed)
    rows = []
    for b in range(n):
        idx = np.concatenate([members[k] for k in rng.integers(0, len(labels), len(labels))])
        if y[idx].sum() == 0:
            continue
        for name, (p, thr) in preds.items():
            rows.append({"b": b, "modelo": name, **scores(y[idx], np.asarray(p)[idx], thr, base)})
    return pd.DataFrame(rows)


VERIFICATION = ("TSS", "HSS", "POD", "FAR", "PR-AUC", "Brier", "BSS")


def summary(y, preds: dict, groups, base: float, n: int = 1000, metrics=VERIFICATION) -> pd.DataFrame:
    point = pd.DataFrame({k: scores(y, p, t, base) for k, (p, t) in preds.items()}).T
    boot = block_bootstrap(y, preds, groups, base, n)
    out = pd.DataFrame(index=point.index)
    for m in metrics:
        q = boot.groupby("modelo")[m].quantile([0.025, 0.975]).unstack()
        out[m] = [f"{point.at[k, m]:.3f} [{q.at[k, 0.025]:.3f}, {q.at[k, 0.975]:.3f}]" for k in out.index]
    out[["TP", "FP", "FN"]] = point[["TP", "FP", "FN"]].astype(int)
    return out


def paired_diff(y, preds: dict, a: str, b: str, groups, base: float, metric: str = "TSS", n: int = 1000) -> tuple:
    boot = block_bootstrap(y, {a: preds[a], b: preds[b]}, groups, base, n).pivot(index="b", columns="modelo", values=metric)
    d = boot[a] - boot[b]
    return float(d.mean()), float(d.quantile(0.025)), float(d.quantile(0.975)), float((d > 0).mean())


def oof_by_year(make_model, X: pd.DataFrame, y: pd.Series, years: pd.Series) -> pd.Series:
    out = pd.Series(np.nan, index=X.index)
    for yr in sorted(years.unique()):
        te = years == yr
        if y[~te].nunique() < 2:
            continue
        out[te] = make_model().fit(X[~te], y[~te]).predict_proba(X[te])[:, 1]
    return out
