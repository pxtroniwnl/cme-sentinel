import numpy as np

AU_KM = 149_597_870.7
DRAG_DECEL_FLOOR = 400.0
OMEGA_SUN = 2.7e-6
R_PARKER_KM = 1.5e8


def footpoint_lon(v_wind_kms):
    """West longitude (deg) of the Parker spiral footpoint connected to Earth."""
    return np.degrees(OMEGA_SUN * R_PARKER_KM / np.asarray(v_wind_kms, dtype=float))


def connection_sep(lon, v_wind_kms):
    """Absolute angle (deg, 0-180) between a source longitude (west positive) and Earth's footpoint."""
    d = (np.asarray(lon, dtype=float) - footpoint_lon(v_wind_kms) + 180) % 360 - 180
    return np.abs(d)


def angle_to_earth(lat, lon):
    """Angular distance (deg) between the CME axis and the Sun-Earth line."""
    la, lo = np.radians(lat), np.radians(lon)
    return np.degrees(np.arccos(np.clip(np.cos(la) * np.cos(lo), -1, 1)))


def hits_earth(lat, lon, half_angle):
    return angle_to_earth(lat, lon) <= half_angle


def transit_hours(speed_kms):
    """Rough 1 AU transit time using empirical drag toward ~DRAG_DECEL_FLOOR km/s."""
    v = np.asarray(speed_kms, dtype=float)
    v_eff = np.maximum((v + DRAG_DECEL_FLOOR) / 2, DRAG_DECEL_FLOOR) if v.ndim else max((v + DRAG_DECEL_FLOOR) / 2, DRAG_DECEL_FLOOR)
    return AU_KM / v_eff / 3600
