"""Geometría cono CME + Earth-directed derivado (no flag)."""
from .models import ConeGeometry
from .earth_directed import is_earth_directed, angular_separation_deg

__all__ = ["ConeGeometry", "is_earth_directed", "angular_separation_deg"]
