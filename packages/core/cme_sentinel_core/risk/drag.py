from __future__ import annotations

from .models import DragRiskInputs, RiskAssessment, RiskLevel


def assess_drag_risk(inputs: DragRiskInputs) -> RiskAssessment:
    g = inputs.geomag
    triggered = False
    if g.sym_h_nt is not None and g.sym_h_nt <= -50.0:
        triggered = True
    if g.ae_index_max_nt is not None and g.ae_index_max_nt >= 1000.0:
        triggered = True
    if not triggered and not inputs.in_earth_directed_cone:
        return RiskAssessment(
            level=RiskLevel.NONE,
            reason="Sin trigger geomagnético y fuera de cono Earth-directed",
            factors={
                "sym_h_le_neg50": bool(g.sym_h_nt is not None and g.sym_h_nt <= -50.0),
                "ae_ge_1000": bool(g.ae_index_max_nt is not None and g.ae_index_max_nt >= 1000.0),
                "earth_directed": inputs.in_earth_directed_cone,
            },
        )
    level = RiskLevel.LOW
    altitude = inputs.altitude_km
    if altitude is not None:
        if altitude < 400:
            level = RiskLevel.HIGH
        elif altitude < 600:
            level = RiskLevel.HIGH
        elif altitude < 800:
            level = RiskLevel.MEDIUM
        elif altitude < 1200:
            level = RiskLevel.LOW
    ang = inputs.angular_separation_deg
    if ang is not None and ang > 30:
        if level > RiskLevel.LOW:
            level = RiskLevel.MEDIUM
    unc = inputs.arrival_uncertainty_factor
    factors = {
        "triggered": triggered,
        "altitude_km": altitude if altitude is not None else "unknown",
        "angular_separation_deg": ang if ang is not None else "unknown",
        "arrival_uncertainty_factor": round(unc, 2),
        "earth_directed": inputs.in_earth_directed_cone,
        "sym_h_nt": g.sym_h_nt if g.sym_h_nt is not None else "unknown",
        "ae_index_max_nt": g.ae_index_max_nt if g.ae_index_max_nt is not None else "unknown",
        "bz_gsm_min_nt": g.bz_gsm_min_nt if g.bz_gsm_min_nt is not None else "unknown",
    }
    return RiskAssessment(
        level=level,
        probabilistic=True,
        reason="Riesgo orbital (drag) – probabilístico (no confirmado)",
        factors=factors,
    )
