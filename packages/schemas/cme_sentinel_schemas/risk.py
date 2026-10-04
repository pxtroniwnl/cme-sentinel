from __future__ import annotations

from pydantic import BaseModel, Field

from .common import DataQuality, TleTrace, UncertaintyMeta


class RiskResponse(BaseModel):
    norad_id: int
    level: int = Field(ge=0, le=3)
    probabilistic: bool = True
    reason: str | None = None
    factors: dict = Field(default_factory=dict)
    data_quality: DataQuality = Field(default_factory=DataQuality)
    tle_trace: TleTrace | None = None
    uncertainty: UncertaintyMeta | None = None
