from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query

from apps.api.core.config import Settings, get_settings
from apps.api.services.risk_service import RiskService
from apps.api.services.tle_service import TleService, record_to_dict, satellite_catalog

router = APIRouter(tags=["orbit"])


@router.get("/tles/snapshot", summary="Snapshot TLE desde Space-Track gp_history")
def tle_snapshot(
    at: datetime = Query(..., description="Instante de referencia (UTC, ISO-8601)"),
    norad_ids: list[int] | None = Query(None, description="Filtrar por NORAD"),
    limit: int = Query(500, ge=1, le=5000),
    settings: Settings = Depends(get_settings),
) -> dict:
    service = TleService(settings)
    records = service.snapshot(at, norad_ids=norad_ids)
    records = records[:limit]
    return {
        "count": len(records),
        "at": at.isoformat(),
        "items": [record_to_dict(r, at) for r in records],
        "source": "Space-Track gp_history",
        "notes": [
            "DECAY_DATE vacio significa objeto vivo: se filtra con astype(str).ne('') y no se parsea.",
            "El error de SGP4 crece con la antiguedad del TLE; se expone delta_days_to_epoch.",
        ],
    }


@router.get("/satellites/catalog", summary="Catalogo de objetos (psatcat)")
def satellite_list(
    limit: int = Query(200, ge=1, le=50000),
    offset: int = Query(0, ge=0),
    settings: Settings = Depends(get_settings),
) -> dict:
    rows = satellite_catalog(settings)
    window = rows[offset : offset + limit]
    return {
        "count": len(window),
        "total": len(rows),
        "offset": offset,
        "limit": limit,
        "items": window,
        "source": "Gunter's Space Page (psatcat)",
        "attribution": settings.attribution_gunter,
    }


@router.get("/satellites/positions", summary="Subpuntos orbitales desde lineas TLE")
def satellite_positions(
    at: datetime = Query(...),
    norad_ids: list[int] | None = Query(None),
    limit: int = Query(2000, ge=1, le=50000),
    settings: Settings = Depends(get_settings),
) -> dict:
    service = TleService(settings)
    records = service.snapshot(at, norad_ids=norad_ids)[:limit]
    items: list[dict] = []
    for record in records:
        subpoint = _subpoint(record)
        if subpoint is None:
            continue
        lat, lon = subpoint
        items.append(
            {
                "norad_id": record.norad_id,
                "epoch": record.epoch.isoformat().replace("+00:00", "Z"),
                "latitude_deg": round(lat, 4),
                "longitude_deg": round(lon, 4),
                "altitude_km": (
                    round((record.periapsis_alt_km + record.apogee_alt_km) / 2.0, 1)
                    if record.periapsis_alt_km is not None and record.apogee_alt_km is not None
                    else None
                ),
                "tle_source": "gp_history",
            }
        )
    return {
        "count": len(items),
        "at": at.isoformat(),
        "items": items,
        "method": "subpoint propagado desde TLE_LINE2 (sin SGP4)",
        "caveat": (
            "Posicion aproximada derivada de elementos orbitales medios. "
            "Una prediccion orbital exacta requiere propagacion SGP4 (ADR-0004)."
        ),
    }


@router.get("/risk/cme/{activity_id}", summary="Riesgo por satelite para un CME")
def risk_for_cme(
    activity_id: str,
    norad_ids: list[int] | None = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    settings: Settings = Depends(get_settings),
) -> dict:
    service = RiskService(settings)
    result = service.assess_cme(activity_id, norad_ids=norad_ids)
    if result is None:
        raise HTTPException(status_code=404, detail=f"CME no encontrado: {activity_id}")
    if limit:
        result["satellites"] = result["satellites"][:limit]
    return result


def _subpoint(record) -> tuple[float, float] | None:
    import math

    if not record.line2:
        return None
    parts = record.line2.rstrip().split()
    if len(parts) < 8:
        return None
    try:
        inclination = math.radians(float(parts[2]))
        raan = math.radians(float(parts[3]))
        arg_lat = math.radians(float(parts[5]))
        mean_anomaly = math.radians(float(parts[6]))
    except ValueError:
        return None
    u = arg_lat + mean_anomaly
    lat = math.asin(max(-1.0, min(1.0, math.sin(inclination) * math.sin(u))))
    lon = math.degrees(raan + math.atan2(math.cos(inclination) * math.sin(u), math.cos(u)))
    return round(math.degrees(lat), 4), round((lon + 180.0) % 360.0 - 180.0, 4)
