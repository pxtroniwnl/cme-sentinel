from __future__ import annotations

from datetime import datetime, timedelta, timezone

from packages.core.cme_sentinel_core.cone.models import ConeGeometry
from packages.core.cme_sentinel_core.uncertainty.models import ArrivalUncertainty, UncertaintyConfig
from packages.core.cme_sentinel_core.uncertainty.propagation import compute_arrival_uncertainty


def compute_arrival_from_cone(
    t0: datetime,
    cone: ConeGeometry,
    distance_au: float = 1.0,
    config: UncertaintyConfig | None = None,
) -> ArrivalUncertainty:
    if t0.tzinfo is None:
        t0 = t0.replace(tzinfo=timezone.utc)
    return compute_arrival_uncertainty(t0, distance_au, cone.speed_kms, config)


def arrival_window_utc(t0: datetime, uncertainty: ArrivalUncertainty) -> tuple[datetime, datetime]:
    if t0.tzinfo is None:
        t0 = t0.replace(tzinfo=timezone.utc)
    t_min, t_max = uncertainty.arrival_window_timedelta
    return t0 + t_min, t0 + t_max
