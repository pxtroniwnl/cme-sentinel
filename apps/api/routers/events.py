from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query

from apps.api.core.config import Settings, get_settings
from apps.api.services.cme_service import CmeService, cme_to_dict
from apps.api.services.omni_service import OmniService, point_to_dict

router = APIRouter(tags=["events"])


@router.get("/cmes", summary="Listar CMEs (DONKI)")
def list_cmes(
    start: datetime = Query(..., description="Inicio (UTC, ISO-8601)"),
    end: datetime = Query(..., description="Fin (UTC, ISO-8601)"),
    earth_directed_only: bool = Query(False, description="Solo CMEs con cono Earth-directed"),
    limit: int = Query(500, ge=1, le=5000),
    settings: Settings = Depends(get_settings),
) -> dict:
    _validate_range(start, end, settings)
    service = CmeService(settings)
    events = service.list_cmes(start, end, earth_directed_only=earth_directed_only, limit=limit)
    return {
        "count": len(events),
        "start": start.isoformat(),
        "end": end.isoformat(),
        "earth_directed_only": earth_directed_only,
        "items": [cme_to_dict(e) for e in events],
        "source": "DONKI",
        "note": (
            "earth_directed se deriva de la geometria del cono (latitude/longitude/halfAngle); "
            "DONKI no expone un flag isEarthDirected."
        ),
    }


@router.get("/omni/range", summary="Serie OMNI horaria (OMNI_HRO_5MIN agregado)")
def omni_range(
    start: datetime = Query(..., description="Inicio (UTC, ISO-8601)"),
    end: datetime = Query(..., description="Fin (UTC, ISO-8601)"),
    stride_hours: int = Query(1, ge=1, le=24, description="Submuestreo horario"),
    max_points: int = Query(5000, ge=10, le=100000),
    settings: Settings = Depends(get_settings),
) -> dict:
    _validate_range(start, end, settings)
    service = OmniService(settings)
    points = service.read_range(start, end, max_points=max_points, stride_hours=stride_hours)
    return {
        "count": len(points),
        "start": start.isoformat(),
        "end": end.isoformat(),
        "stride_hours": stride_hours,
        "truncated": len(points) >= max_points,
        "items": [point_to_dict(p) for p in points],
        "source": "OMNI_HRO_5MIN",
        "notes": [
            "OMNI no expone Dst ni Kp: los indices son SYM_H y AE_INDEX_max.",
            "BZ_GSM se agregado con min (columna BZ_GSM_min): es el componente sur.",
            "Los protones tienen ~44.6% de nulos; proton_data_quality distingue 'valid' de 'null'.",
        ],
    }


@router.get("/omni/storms", summary="Ventanas de tormenta por umbral")
def omni_storms(
    start: datetime = Query(...),
    end: datetime = Query(...),
    min_hours: int = Query(2, ge=1, le=168),
    settings: Settings = Depends(get_settings),
) -> dict:
    _validate_range(start, end, settings)
    service = OmniService(settings)
    windows = service.storm_windows(start, end, min_hours=min_hours)
    return {
        "count": len(windows),
        "threshold": "SYM_H <= -50 nT OR AE_INDEX_max >= 1000 nT",
        "items": windows,
        "source": "OMNI_HRO_5MIN",
    }


def _validate_range(start: datetime, end: datetime, settings: Settings) -> None:
    if end <= start:
        raise HTTPException(status_code=422, detail="`end` debe ser posterior a `start`.")
    if (end - start) > timedelta(days=settings.max_range_days):
        raise HTTPException(
            status_code=422,
            detail=f"Rango maximo: {settings.max_range_days} dias. Achicar la ventana.",
        )
