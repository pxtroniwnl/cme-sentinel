from __future__ import annotations

import math

MU = 398600.4418
R = 6378.137


def perigee_apogee_km(mean_motion_rev_day: float, ecc: float) -> tuple[float, float]:
    n = mean_motion_rev_day * 2 * math.pi / 86400
    a = (MU / n**2) ** (1 / 3)
    return a * (1 - ecc) - R, a * (1 + ecc) - R


def regime(perigee_km: float | None, apogee_km: float | None) -> str:
    if perigee_km is None or apogee_km is None:
        return "UNKNOWN"
    if perigee_km <= 2000 and apogee_km <= 2000:
        return "LEO"
    if perigee_km > 2000 and apogee_km < 35000:
        return "MEO"
    if perigee_km >= 35000 and apogee_km <= 41000:
        return "GEO"
    if (apogee_km >= 35000 and perigee_km < 35000) or (
        perigee_km <= 2000 and 2000 < apogee_km < 35000
    ):
        return "HEO"
    return "UNKNOWN"
