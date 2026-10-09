from __future__ import annotations

import datetime as dt
from math import atan2, cos, degrees, hypot, pi, sin, sqrt
from typing import NamedTuple

from sgp4.api import Satrec, jday
from sgp4.propagation import gstime

WGS84_A_KM = 6378.137
WGS84_F = 1.0 / 298.257223563
WGS84_E2 = WGS84_F * (2.0 - WGS84_F)


class GeoPoint(NamedTuple):
    lat: float
    lon: float
    alt_km: float


class ErrorCode(NamedTuple):
    code: int
    message: str


def teme_to_geodetic(x: float, y: float, z: float, jd: float, fr: float) -> GeoPoint:
    """TEME/ECI (km) -> geodesico WGS-84 (grados, grados, km).

    SGP4 devuelve coordenadas en TEME (inerciales). La longitud geografica exige
    rotar por el GMST (`gstime`); sin esa rotacion el satelite cae sobre el
    meridiano equivocado aunque "se mueva". La latitud es invariante bajo esa
    rotacion, pero la altitud necesita el elipsoide (esfera -> ~7 km de error).
    """
    theta = gstime(jd + fr)
    cos_t, sin_t = cos(theta), sin(theta)
    xe = cos_t * x + sin_t * y
    ye = -sin_t * x + cos_t * y
    ze = z

    lon = atan2(ye, xe)
    p = hypot(xe, ye)

    if p < 1e-9:
        lat = atan2(ze, 1e-9) if ze >= 0 else atan2(ze, -1e-9)
        alt_km = hypot(xe, ye, ze) - WGS84_A_KM * (1.0 - WGS84_E2)
        return GeoPoint(lat=degrees(lat), lon=degrees(lon), alt_km=alt_km)

    lat = atan2(ze, p * (1.0 - WGS84_E2))
    n = WGS84_A_KM
    for _ in range(6):
        sin_lat = sin(lat)
        n = WGS84_A_KM / sqrt(1.0 - WGS84_E2 * sin_lat * sin_lat)
        lat = atan2(ze + WGS84_E2 * n * sin_lat, p)
    sin_lat = sin(lat)
    n = WGS84_A_KM / sqrt(1.0 - WGS84_E2 * sin_lat * sin_lat)
    alt_km = p / cos(lat) - n
    return GeoPoint(lat=degrees(lat), lon=degrees(lon), alt_km=alt_km)


def propagate_tle(
    line1: str, line2: str, at: dt.datetime
) -> tuple[GeoPoint | None, ErrorCode | None]:
    """Propaga un TLE al instante UTC `at` y devuelve el subpunto geodesico."""
    at = at.replace(tzinfo=dt.timezone.utc) if at.tzinfo is None else at.astimezone(dt.timezone.utc)
    try:
        sat = Satrec.twoline2rv(line1, line2)
    except Exception:
        return None, ErrorCode(code=-999, message="Invalid TLE lines")

    jd, fr = jday(at.year, at.month, at.day, at.hour, at.minute, at.second + at.microsecond / 1e6)
    e, r, _v = sat.sgp4(jd, fr)
    if e != 0:
        return None, ErrorCode(code=e, message=f"SGP4 error: {e}")
    if r is None:
        return None, ErrorCode(code=-998, message="SGP4 returned None position")
    return teme_to_geodetic(r[0], r[1], r[2], jd, fr), None


def kepler_altitudes_km(line2: str) -> tuple[float, float] | None:
    """Perigeo y apogee (km) derivados de los elementos medios de la linea 2."""
    parts = line2.rstrip().split()
    if len(parts) < 8:
        return None
    try:
        ecc = int(parts[4].strip()) / 1e7
        rev_per_day = float(parts[7])
    except ValueError:
        return None
    mu_km3_s2 = 398600.4418
    n_rad_s = rev_per_day * 2.0 * pi / 86400.0
    a_km = (mu_km3_s2 / n_rad_s**2) ** (1.0 / 3.0)
    return a_km * (1.0 - ecc) - WGS84_A_KM, a_km * (1.0 + ecc) - WGS84_A_KM
