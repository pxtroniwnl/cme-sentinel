from __future__ import annotations

from datetime import datetime, timezone

from .models import ArrivalUncertainty, UncertaintyConfig


def compute_arrival_uncertainty(
    t0: datetime,
    distance_au: float,
    velocity_kms: float,
    config: UncertaintyConfig | None = None,
) -> ArrivalUncertainty:
    if t0.tzinfo is None:
        t0 = t0.replace(tzinfo=timezone.utc)
    cfg = config or UncertaintyConfig()
    v = max(velocity_kms, 1.0)
    f = cfg.velocity_uncertainty_factor
    v_min = v * (1.0 - f)
    v_max = v * (1.0 + f)
    v_min = max(v_min, 1.0)
    dist_km = distance_au * 149597870.7
    t_min_s = dist_km / v_max if v_max > 0 else 0.0
    t_max_s = dist_km / v_min if v_min > 0 else 0.0
    if t_min_s > t_max_s:
        t_min_s, t_max_s = t_max_s, t_min_s
    return ArrivalUncertainty(
        arrival_min_seconds=t_min_s,
        arrival_max_seconds=t_max_s,
        velocity_min_kms=v_min,
        velocity_max_kms=v_max,
        angle_uncertainty_deg=cfg.angle_uncertainty_deg,
    )


def arrival_window_utc(
    t0: datetime,
    uncertainty: ArrivalUncertainty,
) -> tuple[datetime, datetime]:
    if t0.tzinfo is None:
        t0 = t0.replace(tzinfo=timezone.utc)
    from datetime import timedelta

    t_min, t_max = uncertainty.arrival_window_timedelta
    return t0 + t_min, t0 + t_max
