import numpy as np
import pandas as pd
from scipy.stats import norm
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ALPHAS = (1, 3, 10, 30, 100)


def s_scale(log_peak) -> np.ndarray:
    lp = np.asarray(log_peak, dtype=float)
    return np.select([lp >= 4, lp >= 3, lp >= 2, lp >= 1], [4, 3, 2, 1], 0)


def make_ridge(alpha: float):
    return make_pipeline(StandardScaler(), Ridge(alpha=alpha))


def loyo_mae(X: pd.DataFrame, y: pd.Series, years: pd.Series, alpha: float | None) -> float:
    """Leave-one-year-out MAE; alpha=None is the training-median (climatology) baseline."""
    errs = []
    for yr in years.unique():
        fit, val = years != yr, years == yr
        pred = np.full(val.sum(), y[fit].median()) if alpha is None else make_ridge(alpha).fit(X[fit], y[fit]).predict(X[val])
        errs.append(np.abs(pred - y[val].to_numpy()))
    return float(np.concatenate(errs).mean())


def fit_p100(log_peak: pd.Series, y_100: pd.Series) -> LogisticRegression:
    return LogisticRegression().fit(log_peak.to_frame("lp"), y_100)


def p100_given(mu: np.ndarray, sd: float, clf: LogisticRegression, n: int = 81) -> np.ndarray:
    """P(>=100 MeV event) integrating the logistic over a normal predictive distribution of log10(peak)."""
    g = np.linspace(-4, 4, n)
    w = norm.pdf(g)
    w /= w.sum()
    lp = np.asarray(mu, dtype=float)[:, None] + sd * g[None, :]
    p = clf.predict_proba(pd.DataFrame({"lp": lp.ravel()}))[:, 1].reshape(lp.shape)
    return (p * w).sum(axis=1)
