import numpy as np

AU_KM = 149_597_870.7
DRAG_DECEL_FLOOR = 400.0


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
