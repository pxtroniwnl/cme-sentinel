from __future__ import annotations

from .models import RiskAssessment, RiskLevel, SepRiskInputs


def assess_sep_risk(inputs: SepRiskInputs) -> RiskAssessment:
    pf = inputs.proton_flux
    factors: dict[str, float | str | bool] = {
        "pr_flx_10_mev": pf.pr_flx_10_mev if pf.pr_flx_10_mev is not None else "unknown",
        "pr_flx_30_mev": pf.pr_flx_30_mev if pf.pr_flx_30_mev is not None else "unknown",
        "pr_flx_60_mev": pf.pr_flx_60_mev if pf.pr_flx_60_mev is not None else "unknown",
        "has_sep_event": inputs.has_sep_event,
        "valid": pf.valid,
    }
    if not pf.valid and not inputs.has_sep_event:
        return RiskAssessment(
            level=RiskLevel.NONE,
            reason="Sin dato válido de protones ni evento SEP activo",
            factors=factors,
            data_quality={"sep": "null"},
        )
    level = RiskLevel.LOW
    if pf.valid:
        v10 = pf.pr_flx_10_mev or 0.0
        v30 = pf.pr_flx_30_mev or 0.0
        if v10 >= 10.0 or v30 >= 1.0:
            level = RiskLevel.MEDIUM
        if v10 >= 100.0 or v30 >= 10.0:
            level = RiskLevel.HIGH
    if inputs.has_sep_event and level < RiskLevel.LOW:
        level = RiskLevel.LOW
    dq = "valid" if pf.valid else "low"
    return RiskAssessment(
        level=level,
        probabilistic=True,
        reason="Alerta radiación (SEP) – probabilística (no confirmación de daño)",
        factors=factors,
        data_quality={"sep": dq},
    )
