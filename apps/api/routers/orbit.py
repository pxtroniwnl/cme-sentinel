from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query

from apps.api.core.config import Settings, get_settings
from apps.api.services.orbit_service import OrbitService
from apps.api.services.parsing import to_utc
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


@router.get(
    "/satellites/positions",
    summary="Subpuntos orbitales propagados con SGP4 al instante t",
)
def satellite_positions(
    at: datetime = Query(..., description="Instante UTC al que propagar (ISO-8601)"),
    norad_ids: list[int] | None = Query(None, description="Filtrar por NORAD"),
    limit: int = Query(2000, ge=1, le=50000),
    settings: Settings = Depends(get_settings),
) -> dict:
    at_ts = to_utc(at)
    if at_ts is None:
        raise HTTPException(status_code=400, detail=f"at invalido: {at!r}")

    service = OrbitService(settings)
    items = service.positions_at(at_ts, norad_ids=norad_ids, limit=limit)
    return {
        "count": len(items),
        "at": at_ts.isoformat().replace("+00:00", "Z"),
        "items": [
            {
                "norad_id": item.norad_id,
                "epoch": item.epoch.isoformat().replace("+00:00", "Z") if item.epoch else None,
                "latitude_deg": item.latitude_deg,
                "longitude_deg": item.longitude_deg,
                "altitude_km": item.altitude_km,
                "tle_source": item.tle_source,
                "tle_epoch": item.tle_epoch.isoformat().replace("+00:00", "Z")
                if item.tle_epoch
                else None,
                "delta_days_to_tle": item.delta_days_to_tle,
                "propagated": item.propagated,
                "error": item.error,
            }
            for item in items
        ],
        "method": "SGP4 propagado al instante solicitado (ADR-0004)",
        "notes": [
            "delta_days_to_tle mide la distancia entre el instante pedido y la epoca del TLE usado; "
            "el error de SGP4 crece con esa antiguedad.",
            "propagated=false y error!=None indican TLE invalido o fallo de SGP4 para ese objeto.",
        ],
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
