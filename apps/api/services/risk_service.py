from __future__ import annotations

import math
from datetime import timedelta

import pandas as pd
from cme_sentinel_core.cone.earth_directed import angular_separation_deg
from cme_sentinel_core.cone.models import ConeGeometry
from cme_sentinel_core.propagation.arrival import arrival_window_utc, compute_arrival_from_cone
from cme_sentinel_core.risk.drag import assess_drag_risk
from cme_sentinel_core.risk.models import DragRiskInputs, GeomagContext, ProtonFlux
from cme_sentinel_core.risk.sep import SepRiskInputs, assess_sep_risk
from cme_sentinel_data_access.cache import RedisCache

from apps.api.core.config import Settings
from apps.api.services.cme_service import CmeEvent, CmeService, earth_directed
from apps.api.services.omni_service import OmniService
from apps.api.services.parsing import iso_utc
from apps.api.services.tle_service import TleService

EARTH_RADIUS_KM = 6371.0


class RiskService:
    CACHE_NAMESPACE = "risk"

    def __init__(self, settings: Settings, cache: RedisCache | None = None):
        self._settings = settings
        self._cmes = CmeService(settings)
        self._omni = OmniService(settings)
        self._tles = TleService(settings)
        self._cache = (
            cache
            if cache is not None
            else RedisCache(settings.redis_url, settings.cache_ttl_seconds)
        )

    @property
    def cache_available(self) -> bool:
        return self._cache.available

    def assess_cme(self, activity_id: str, norad_ids: list[int] | None = None) -> dict | None:
        # The risk endpoint is the expensive one: it touches the CME, OMNI and
        # TLE catalogues. The key has to include the satellite subset, or a
        # request for one NORAD would serve another request's full result.
        payload = {
            "activity_id": activity_id,
            "norad_ids": sorted(norad_ids) if norad_ids else None,
        }
        cached = self._cache.get(self.CACHE_NAMESPACE, payload)
        if cached is not None:
            return cached

        result = self._compute_risk(activity_id, norad_ids)
        if result is not None:
            self._cache.set(self.CACHE_NAMESPACE, payload, result)
        return result

    def _compute_risk(self, activity_id: str, norad_ids: list[int] | None = None) -> dict | None:
        event = self._cmes.get_cme(activity_id)
        if event is None:
            return None
        analysis = event.best_analysis
        if analysis is None or analysis.latitude is None or analysis.longitude is None:
            return None

        cone = ConeGeometry(
            latitude_deg=analysis.latitude,
            longitude_deg=analysis.longitude,
            half_angle_deg=analysis.half_angle or 0.0,
            speed_kms=analysis.speed_kms or 0.0,
        )
        directed = earth_directed(event)
        uncertainty = compute_arrival_from_cone(t0=event.start_time, cone=cone, distance_au=1.0)
        arrival_min, arrival_max = arrival_window_utc(event.start_time, uncertainty)

        points = self._omni.read_range(
            arrival_min, arrival_max + timedelta(hours=6), max_points=2000, stride_hours=1
        )
        storm_points = [p for p in points if p.is_storm]
        reference = storm_points or points
        geomag = _geomag_from(reference)
        protons = _protons_from(reference)
        sep_event = self._has_sep_event(event)

        sep = assess_sep_risk(SepRiskInputs(proton_flux=protons, has_sep_event=sep_event))

        candidates = self._tles.snapshot(arrival_min, norad_ids=norad_ids)
        axis = _axis_vector(cone)
        results: list[dict] = []
        for record in candidates:
            separation = _separation_from_tle(record, axis)
            altitude = _mean_altitude(record)
            drag = assess_drag_risk(
                DragRiskInputs(
                    geomag=geomag,
                    altitude_km=altitude,
                    angular_separation_deg=separation,
                    in_earth_directed_cone=directed,
                )
            )
            results.append(
                {
                    "norad_id": record.norad_id,
                    "drag": _risk_dict(drag),
                    "sep": _risk_dict(sep),
                    "level": max(int(drag.level), int(sep.level)),
                    "angular_separation_deg": round(separation, 2)
                    if separation is not None
                    else None,
                    "altitude_km": altitude,
                    "tle_trace": {
                        "tle_source": "gp_history",
                        "tle_epoch": iso_utc(pd.Timestamp(record.epoch)),
                        "delta_days_to_tle": round(
                            abs((record.epoch - arrival_min).total_seconds()) / 86400.0, 3
                        ),
                    },
                }
            )

        results.sort(key=lambda r: (-r["level"], r["angular_separation_deg"] or 999.0))
        return {
            "cme": {
                "activity_id": event.activity_id,
                "start_time": iso_utc(pd.Timestamp(event.start_time)),
                "earth_directed": directed,
                "cone": {
                    "latitude": analysis.latitude,
                    "longitude": analysis.longitude,
                    "half_angle": analysis.half_angle,
                    "speed_kms": analysis.speed_kms,
                },
            },
            "arrival_window": {
                "min": iso_utc(arrival_min),
                "max": iso_utc(arrival_max),
                "velocity_min_kms": uncertainty.velocity_min_kms,
                "velocity_max_kms": uncertainty.velocity_max_kms,
                "angle_uncertainty_deg": uncertainty.angle_uncertainty_deg,
            },
            "geomagnetic_context": {
                "min_sym_h": geomag.sym_h_nt,
                "max_ae_index": geomag.ae_index_max_nt,
                "min_bz_gsm": geomag.bz_gsm_min_nt,
                "storm_hours": len(storm_points),
                "sampled_hours": len(points),
            },
            "satellites": results,
            "sep_layer": _risk_dict(sep),
            "disclaimer": (
                "Riesgo probabilístico basado en clima espacial histórico. "
                "No es un pronóstico ni una confirmación de daño."
            ),
            "sources": ["DONKI (CME)", "OMNI (OMNI_HRO_5MIN)", "Space-Track gp_history"],
        }

    def _has_sep_event(self, event: CmeEvent) -> bool:
        base = self._settings.donki_dir / "SEP"
        if not base.exists():
            return False
        start = pd.Timestamp(event.start_time) - pd.Timedelta(days=1)
        end = pd.Timestamp(event.start_time) + pd.Timedelta(days=2)
        for path in base.glob(f"year={start.year}/*.parquet"):
            try:
                df = pd.read_parquet(path)
            except Exception:
                continue
            if df.empty or "startTime" not in df.columns:
                continue
            stamps = pd.to_datetime(df["startTime"], utc=True, errors="coerce", format="mixed")
            if stamps.between(start, end).any():
                return True
        return False


def _geomag_from(points) -> GeomagContext:
    if not points:
        return GeomagContext()
    sym_h = [p.sym_h for p in points if p.sym_h is not None]
    ae = [p.ae_index_max for p in points if p.ae_index_max is not None]
    bz = [p.bz_gsm_min for p in points if p.bz_gsm_min is not None]
    return GeomagContext(
        sym_h_nt=min(sym_h) if sym_h else None,
        ae_index_max_nt=max(ae) if ae else None,
        bz_gsm_min_nt=min(bz) if bz else None,
    )


def _protons_from(points) -> ProtonFlux:
    for point in points:
        if point.proton_data_quality == "valid":
            return ProtonFlux(
                pr_flx_10_mev=point.pr_flx_10_max,
                pr_flx_30_mev=point.pr_flx_30_max,
                pr_flx_60_mev=point.pr_flx_60_max,
                valid=True,
            )
    return ProtonFlux(valid=False)


def _risk_dict(assessment) -> dict:
    return {
        "level": int(assessment.level),
        "probabilistic": assessment.probabilistic,
        "reason": assessment.reason,
        "factors": assessment.factors,
        "data_quality": assessment.data_quality,
    }


def _axis_vector(cone) -> tuple[float, float, float]:
    lat = math.radians(cone.latitude_deg)
    lon = math.radians(cone.longitude_deg)
    return (
        math.cos(lat) * math.cos(lon),
        math.cos(lat) * math.sin(lon),
        math.sin(lat),
    )


def _subpoint(record) -> tuple[float, float, float] | None:
    if not record.line2:
        return None
    parts = record.line2.rstrip("\n").split()
    if len(parts) < 8:
        return None
    try:
        inclination = math.radians(float(parts[2]))
        raan = math.radians(float(parts[3]))
        mean_anomaly = math.radians(float(parts[6]))
        arg_lat = math.radians(float(parts[5]))
    except ValueError:
        return None
    u = arg_lat + mean_anomaly
    lat = math.asin(math.sin(inclination) * math.sin(u))
    lon = (raan + math.atan2(math.cos(inclination) * math.sin(u), math.cos(u))) % (2 * math.pi)
    x = math.cos(lat) * math.cos(lon)
    y = math.cos(lat) * math.sin(lon)
    z = math.sin(lat)
    return x, y, z


def _separation_from_tle(record, axis) -> float | None:
    sub = _subpoint(record)
    if sub is None:
        return None
    return angular_separation_deg(axis, sub)


def _mean_altitude(record) -> float | None:
    if record.periapsis_alt_km is None or record.apogee_alt_km is None:
        return None
    return (record.periapsis_alt_km + record.apogee_alt_km) / 2.0
