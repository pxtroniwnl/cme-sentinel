import json

import numpy as np
import pandas as pd
from sentinel.build import GP_URL, SATCAT_URL, default_fetch
from sentinel.catalog import build_catalog

from cmeimpact.download import RAW

CATALOG = RAW / "celestrak_catalog.json"
MU = 398600.4418
RE = 6371.2
OMEGA_E = 7.2921159e-5
DIPOLE_LAT, DIPOLE_LON = 80.8, -72.8
L_OPEN = 4.0


def fetch_catalog() -> list[dict]:
    if not CATALOG.exists():
        CATALOG.write_text(json.dumps(build_catalog(default_fetch(GP_URL), default_fetch(SATCAT_URL))))
    return json.loads(CATALOG.read_text())


def _dipole_axis() -> np.ndarray:
    la, lo = np.radians(DIPOLE_LAT), np.radians(DIPOLE_LON)
    return np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])


def _gmst(t: pd.DatetimeIndex) -> np.ndarray:
    jd = t.to_julian_date().to_numpy()
    return np.radians((280.46061837 + 360.98564736629 * (jd - 2451545.0)) % 360)


def orbit_l_shells(omm: pd.DataFrame, start: pd.Timestamp, hours: float = 24, step_min: float = 5) -> tuple[np.ndarray, np.ndarray]:
    t = pd.date_range(start, periods=int(hours * 60 / step_min), freq=f"{step_min}min", tz="UTC")
    n = omm["MEAN_MOTION"].to_numpy(float)[:, None] * 2 * np.pi / 86400
    e = omm["ECCENTRICITY"].to_numpy(float)[:, None]
    i, raan, argp, m0 = (np.radians(omm[c].to_numpy(float))[:, None] for c in ("INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY"))
    epoch = pd.to_datetime(omm["EPOCH"], utc=True).dt.tz_convert(None).to_numpy("datetime64[ns]")
    dt = (t.tz_convert(None).to_numpy("datetime64[ns]")[None, :] - epoch[:, None]) / np.timedelta64(1, "s")
    a = (MU / n**2) ** (1 / 3)
    m = m0 + n * dt
    ea = m.copy()
    for _ in range(12):
        ea = ea - (ea - e * np.sin(ea) - m) / (1 - e * np.cos(ea))
    nu = 2 * np.arctan2(np.sqrt(1 + e) * np.sin(ea / 2), np.sqrt(1 - e) * np.cos(ea / 2))
    r = a * (1 - e * np.cos(ea))
    u = argp + nu
    x = r * (np.cos(raan) * np.cos(u) - np.sin(raan) * np.sin(u) * np.cos(i))
    y = r * (np.sin(raan) * np.cos(u) + np.cos(raan) * np.sin(u) * np.cos(i))
    z = r * np.sin(u) * np.sin(i)
    th = _gmst(t)[None, :]
    return _l_shell(x * np.cos(th) + y * np.sin(th), -x * np.sin(th) + y * np.cos(th), z)


def _l_shell(x, y, z) -> tuple[np.ndarray, np.ndarray]:
    r = np.sqrt(x**2 + y**2 + z**2)
    ax = _dipole_axis()
    sin_lam = np.clip((x * ax[0] + y * ax[1] + z * ax[2]) / r, -1, 1)
    return r / RE / np.clip(1 - sin_lam**2, 1e-6, None), np.degrees(np.arcsin(sin_lam))


def l_shell_geo(lat_deg, lon_deg, alt_km) -> tuple[np.ndarray, np.ndarray]:
    la, lo = np.radians(np.asarray(lat_deg, dtype=float)), np.radians(np.asarray(lon_deg, dtype=float))
    r = RE + np.asarray(alt_km, dtype=float)
    return _l_shell(r * np.cos(la) * np.cos(lo), r * np.cos(la) * np.sin(lo), r * np.sin(la))


def exposure_fraction(l_shell: np.ndarray, l_open: float = L_OPEN) -> np.ndarray:
    return (l_shell >= l_open).mean(axis=1)


def risk_level(p_sep: float, thr: float, exposure: np.ndarray, peak_pfu: float) -> np.ndarray:
    exposed = exposure >= 0.1
    high = (p_sep >= thr) & (exposure >= 0.5) & (peak_pfu >= 100)
    medium = (p_sep >= thr) & exposed
    return np.where(high, "alto", np.where(medium, "medio", "bajo"))
