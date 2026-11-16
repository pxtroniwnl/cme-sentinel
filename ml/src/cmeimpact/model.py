import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

SEED = 42
SPLIT = pd.Timestamp("2024-01-01", tz="UTC")
FEATURES = ["speed", "angle", "half_angle", "transit_h", "log_flare", "is_halo", "kp_pre24", "dst_pre24", "f107_pre81",
            "prior_n", "prior_vmax", "log_e2_pre"]


L1_FEATURES = ["shock_found", "shock_dv", "bz_min", "b_max", "v_max", "pdyn_max", "n_max"]


def features(df: pd.DataFrame) -> pd.DataFrame:
    x = pd.DataFrame(index=df.index)
    x["speed"], x["angle"], x["half_angle"] = df["speed"], df["angle"], df["half_angle"]
    x["transit_h"] = (df["arrival"] - df["start"]).dt.total_seconds() / 3600
    x["log_flare"] = np.log10(df["flare_flux"]).fillna(-8)
    x["is_halo"] = (df["type"] == "O").astype(int)
    for c in ("kp_pre24", "dst_pre24", "f107_pre81"):
        x[c] = df[c]
    x["prior_n"], x["prior_vmax"] = df["prior_n"], df["prior_vmax"]
    x["log_e2_pre"] = np.log10(df["e2_pre24"] + 1)
    for c in L1_FEATURES:
        if c in df:
            x[c] = df[c]
    return x


def split(df: pd.DataFrame):
    return df[df["start"] < SPLIT], df[df["start"] >= SPLIT]


def models() -> dict:
    return {
        "majority": DummyClassifier(strategy="prior"),
        "speed_only": make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression()),
        "logreg": make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                                LogisticRegression(class_weight="balanced", max_iter=1000)),
        "hgb": HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=150,
                                              class_weight="balanced", random_state=SEED),
    }


def _fit_predict(name, m, tr, te, label, cols=None):
    cols = ["speed"] if name == "speed_only" else (cols or FEATURES)
    m.fit(features(tr)[cols], tr[label])
    return m.predict_proba(features(te)[cols])[:, 1]


def _boot_ci(y, p, n=1000):
    rng = np.random.default_rng(SEED)
    y, p = np.asarray(y), np.asarray(p)
    vals = []
    for _ in range(n):
        i = rng.integers(0, len(y), len(y))
        if y[i].sum():
            vals.append(average_precision_score(y[i], p[i]))
    return np.percentile(vals, [2.5, 97.5])


def _row(name, y, p):
    lo, hi = _boot_ci(y, p)
    k = max(1, round(0.2 * len(y)))
    top = np.argsort(-np.asarray(p))[:k]
    return {"model": name, "pr_auc": average_precision_score(y, p), "ci_lo": lo, "ci_hi": hi,
            "prec_top20": float(np.asarray(y)[top].mean()), "base": float(np.mean(y)),
            "roc_auc": roc_auc_score(y, p), "brier": brier_score_loss(y, p), "n": len(y), "pos": int(y.sum())}


def evaluate(df: pd.DataFrame, label: str = "y_elec", cols=None) -> pd.DataFrame:
    tr, te = split(df)
    return pd.DataFrame([_row(n, te[label], _fit_predict(n, m, tr, te, label, cols))
                         for n, m in models().items()]).set_index("model")


def forward_chain(df: pd.DataFrame, label: str = "y_elec", first_year: int = 2015, cols=None) -> pd.DataFrame:
    years = df["start"].dt.year
    parts = {n: [] for n in models()}
    ys = []
    for yr in range(first_year, int(years.max()) + 1):
        tr, te = df[years < yr], df[years == yr]
        if te.empty or tr[label].nunique() < 2:
            continue
        ys.append(te[label])
        for n, m in models().items():
            parts[n].append(pd.Series(_fit_predict(n, m, tr, te, label, cols), index=te.index))
    y = pd.concat(ys)
    return pd.DataFrame([_row(n, y, pd.concat(p).loc[y.index]) for n, p in parts.items()]).set_index("model")
