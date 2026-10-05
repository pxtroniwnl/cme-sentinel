from __future__ import annotations

from datetime import timedelta

from pydantic import BaseModel, Field


class UncertaintyConfig(BaseModel):
    velocity_uncertainty_factor: float = Field(
        default=0.25,
        ge=0.0,
        le=0.5,
        description="Factor incertidumbre velocidad (±25% por defecto). ADR-0005",
    )
    angle_uncertainty_deg: float = Field(
        default=10.0,
        ge=0.0,
        le=30.0,
        description="Incertidumbre angular (grados) para borde difuminado",
    )


class ArrivalUncertainty(BaseModel):
    arrival_min_seconds: float = Field(ge=0)
    arrival_max_seconds: float = Field(ge=0)
    velocity_min_kms: float | None = None
    velocity_max_kms: float | None = None
    angle_uncertainty_deg: float = 0.0

    @property
    def arrival_window_timedelta(self) -> tuple[timedelta, timedelta]:
        return timedelta(seconds=self.arrival_min_seconds), timedelta(
            seconds=self.arrival_max_seconds
        )
