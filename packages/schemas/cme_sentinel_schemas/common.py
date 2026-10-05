from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class TleTrace(BaseModel):
    tle_source: str = Field(description="gp_history|celestrak")
    tle_epoch: datetime
    delta_days_to_tle: float = Field(ge=0)


class UncertaintyMeta(BaseModel):
    arrival_min: datetime | None = None
    arrival_max: datetime | None = None
    angle_uncertainty_deg: float = 0.0
    velocity_uncertainty_factor: float = 0.25


class DataQuality(BaseModel):
    sep: str = Field(default="unknown", pattern="^(valid|null|low|unknown)$")
