import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from cmeimpact.dataset import combined_e2
from cmeimpact.evaluate import SEED
from cmeimpact.geometry import angle_to_earth

V1_FEATURES = ["speed", "half_angle", "lat", "lon", "ang_tierra", "solapamiento", "ancha_60", "kp_max_ayer", "f107_90d",
               "e2_log_ayer", "flare_auto_log_peak"]
GBM_FEATURES = ["log_speed", "half_angle", "sep_conexion", "flare_log_peak", "tiene_flare"]


def add_v1_features(df: pd.DataFrame, omni: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    day = df["t0"].dt.floor("D")
    prev = day - pd.Timedelta(days=1)
    df["kp_max_ayer"] = omni["kp"].resample("D").max().reindex(prev).to_numpy()
    f107 = omni["f107"].resample("D").mean()
    df["f107_90d"] = f107.rolling(90, min_periods=60).mean().shift(1).reindex(day).to_numpy()
    df["e2_log_ayer"] = np.log10(combined_e2().resample("D").mean().reindex(prev).to_numpy())
    df["ang_tierra"] = angle_to_earth(df["lat"], df["lon"])
    df["solapamiento"] = df["half_angle"] - df["ang_tierra"]
    df["ancha_60"] = (df["half_angle"] >= 60).astype(float)
    return df


def _logit(p):
    p = np.clip(p, 1e-9, 1 - 1e-9)
    return np.log(p / (1 - p))


class PlattV1:
    def __init__(self, fit: pd.DataFrame, cal: pd.DataFrame, label: str):
        self.model = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                                   LogisticRegression(C=0.3, max_iter=5000)).fit(fit[V1_FEATURES], fit[label])
        z = _logit(self.model.predict_proba(cal[V1_FEATURES])[:, 1]).reshape(-1, 1)
        self.platt = LogisticRegression(C=1e6, max_iter=5000).fit(z, cal[label])

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        z = _logit(self.model.predict_proba(df[V1_FEATURES])[:, 1]).reshape(-1, 1)
        return self.platt.predict_proba(z)[:, 1]


def logit_design(df: pd.DataFrame) -> pd.DataFrame:
    x = pd.DataFrame(index=df.index)
    x["log_speed"] = np.log10(df["speed"])
    x["half_angle"] = df["half_angle"]
    x["sin_ubicacion"] = df["sep_conexion"].isna().astype(float)
    x["sep_conexion"] = df["sep_conexion"].fillna(180.0) / 180.0
    x["flare_log_peak"] = df["flare_log_peak"].fillna(-7.0)
    x["tiene_flare"] = df["tiene_flare"]
    x["log_speed_x_sep"] = (x["log_speed"] - 3) * x["sep_conexion"]
    return x


def make_logit(c: float = 1.0):
    return lambda: make_pipeline(StandardScaler(), LogisticRegression(C=c, max_iter=5000))


FINAL_GBM = {"depth": 3, "lr": 0.05, "iters": 100, "leaf": 40, "l2": 1.0}
PHYSICAL_SIGN = {"log_speed": 1, "speed_pct": 1, "half_angle": 1, "sep_conexion": -1, "flare_log_peak": 1, "tiene_flare": 0}


def make_gbm(depth: int = 2, lr: float = 0.05, iters: int = 150, leaf: int = 30, l2: float = 1.0, monotonic: dict | None = None):
    return lambda: HistGradientBoostingClassifier(max_depth=depth, learning_rate=lr, max_iter=iters, min_samples_leaf=leaf,
                                                  l2_regularization=l2, monotonic_cst=monotonic, random_state=SEED)


def predict_in_universe(model, design, df: pd.DataFrame, mask: pd.Series) -> pd.Series:
    p = pd.Series(0.0, index=df.index)
    if mask.any():
        p[mask] = model.predict_proba(design(df[mask]))[:, 1]
    return p
