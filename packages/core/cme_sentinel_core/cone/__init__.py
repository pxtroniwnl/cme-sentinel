"""Geometría cono CME + Earth-directed derivado (no flag)."""

from .earth_directed import angular_separation_deg, is_earth_directed
from .models import ConeGeometry

__all__ = ["ConeGeometry", "is_earth_directed", "angular_separation_deg"]
