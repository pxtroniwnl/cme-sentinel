from __future__ import annotations

import math

from .models import ConeGeometry


def angular_separation_deg(v1: tuple[float, float, float], v2: tuple[float, float, float]) -> float:
    a, b, c = v1
    d, e, f = v2
    dot = a * d + b * e + c * f
    na = math.sqrt(a * a + b * b + c * c)
    nb = math.sqrt(d * d + e * e + f * f)
    if na == 0 or nb == 0:
        return 180.0
    cosang = max(-1.0, min(1.0, dot / (na * nb)))
    return math.degrees(math.acos(cosang))


def is_earth_directed(
    cone: ConeGeometry,
    earth_vec_au: tuple[float, float, float] | None = None,
    margin_deg: float = 0.0,
) -> bool:
    if earth_vec_au is None:
        earth_vec_au = (1.0, 0.0, 0.0)
    axis = cone.axis_vector_au
    if axis is None:
        lat = math.radians(cone.latitude_deg)
        lon = math.radians(cone.longitude_deg)
        x = math.cos(lat) * math.cos(lon)
        y = math.cos(lat) * math.sin(lon)
        z = math.sin(lat)
        axis = (x, y, z)
    sep = angular_separation_deg(axis, earth_vec_au)
    return sep <= cone.half_angle_deg + margin_deg
