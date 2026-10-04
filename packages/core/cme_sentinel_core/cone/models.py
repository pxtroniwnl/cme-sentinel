from __future__ import annotations

from pydantic import BaseModel, Field


class ConeGeometry(BaseModel):
    latitude_deg: float = Field(ge=-90, le=90)
    longitude_deg: float = Field(ge=-180, le=180)
    half_angle_deg: float = Field(ge=0, le=180)
    speed_kms: float = Field(ge=0)
    axis_vector_au: tuple[float, float, float] | None = None
