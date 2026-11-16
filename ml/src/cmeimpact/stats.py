import numpy as np
import pandas as pd


def wilson(k, n, z: float = 1.96) -> tuple[np.ndarray, np.ndarray]:
    k, n = np.asarray(k, dtype=float), np.asarray(n, dtype=float)
    p = np.divide(k, n, out=np.zeros_like(k), where=n > 0)
    den = 1 + z**2 / np.maximum(n, 1)
    mid = (p + z**2 / (2 * np.maximum(n, 1))) / den
    half = z * np.sqrt(p * (1 - p) / np.maximum(n, 1) + z**2 / (4 * np.maximum(n, 1) ** 2)) / den
    return np.clip(mid - half, 0, 1), np.clip(mid + half, 0, 1)


def rate_by_bin(x: pd.Series, y: pd.Series, bins) -> pd.DataFrame:
    g = pd.DataFrame({"bin": pd.cut(x, bins), "y": y}).groupby("bin", observed=False)["y"]
    out = pd.DataFrame({"n": g.size(), "positivas": g.sum()})
    out["tasa"] = out["positivas"] / out["n"].replace(0, np.nan)
    out["ic_bajo"], out["ic_alto"] = wilson(out["positivas"], out["n"])
    return out
