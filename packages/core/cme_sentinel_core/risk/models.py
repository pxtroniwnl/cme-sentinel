from __future__ import annotations

from enum import IntEnum

from pydantic import BaseModel, Field


class RiskLevel(IntEnum):
    NONE = 0
    LOW = 1
    MEDIUM = 2
    HIGH = 3


class RiskAssessment(BaseModel):
    level: RiskLevel
    probabilistic: bool = True
    reason: str | None = None
    factors: dict[str, float | str | bool] = Field(default_factory=dict)
    data_quality: dict[str, str] = Field(default_factory=dict)


class GeomagContext(BaseModel):
    sym_h_nt: float | None = None
    ae_index_max_nt: float | None = None
    bz_gsm_min_nt: float | None = None


class ProtonFlux(BaseModel):
    pr_flx_10_mev: float | None = None
    pr_flx_30_mev: float | None = None
    pr_flx_60_mev: float | None = None
    valid: bool = False


class DragRiskInputs(BaseModel):
    geomag: GeomagContext
    altitude_km: float | None = None
    angular_separation_deg: float | None = None
    in_earth_directed_cone: bool = False
    arrival_uncertainty_factor: float = Field(default=0.5, ge=0.0, le=1.0)


class SepRiskInputs(BaseModel):
    proton_flux: ProtonFlux
    has_sep_event: bool = False
