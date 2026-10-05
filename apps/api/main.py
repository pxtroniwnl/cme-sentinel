from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from apps.api.core.config import Settings, get_settings
from apps.api.routers import events_router, orbit_router
from apps.api.services.tle_service import TleService

logger = logging.getLogger(__name__)
settings = get_settings()

DESCRIPTION = """
API de CME Sentinel: **Time Machine** de clima espacial y riesgo satelital.

### Modo divulgativo vs. investigación
Sin `X-Research-Mode: true` la API devuelve una vista redondeada pensada para
mostrar. Con el header devuelve los valores crudos y la trazabilidad completa
(fuente, época del TLE, deltas). El cliente declara en qué modo está mirando.

### Trazabilidad
Cada respuesta incluye `X-Data-Source` y `X-Data-Available`. Cuando un origen
no está descargado, el endpoint responde con la estructura vacía y
`X-Data-Available: false` en vez de fallar.

### Lo que esta API NO es
- **No es un pronóstico**: reconstruye condiciones históricas de una CME pasada.
- **No confirma daño**: el riesgo por satélite es probabilístico (ADR-0003).
- **No usa `Dst` ni `Kp`**: en OMNI no existen; los umbrales son `SYM_H` y
  `AE_INDEX_max`.
"""

TAGS_METADATA = [
    {"name": "events", "description": "CMEs (DONKI) y series OMNI."},
    {"name": "orbit", "description": "TLE historicos, catalogo y riesgo orbital."},
    {"name": "meta", "description": "Estado de la API y de las fuentes de datos."},
]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not settings.data_available:
        logger.warning("data/ no disponible: los endpoints devolveran vacio")
    if settings.enable_scheduler:
        from apps.api.tasks.scheduler import start_scheduler

        start_scheduler()
    yield
    if settings.enable_scheduler:
        from apps.api.tasks.scheduler import stop_scheduler

        stop_scheduler()


app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description=DESCRIPTION,
    openapi_tags=TAGS_METADATA,
    lifespan=lifespan,
    contact={"name": "CME Sentinel Contributors"},
    license_info={"name": "MIT"},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["*"],
    expose_headers=["X-Data-Source", "X-Data-Available", "X-Research-Mode"],
)


@app.middleware("http")
async def traceability_headers(request: Request, call_next):
    response = await call_next(request)
    research = request.headers.get("X-Research-Mode", "").lower() in {"1", "true", "yes"}
    response.headers["X-Research-Mode"] = "true" if research else "false"
    response.headers["X-Data-Available"] = "true" if settings.data_available else "false"
    if request.url.path.startswith("/api/"):
        response.headers["X-Data-Source"] = "DONKI|OMNI_HRO_5MIN|Space-Track gp_history"
    return response


app.include_router(events_router, prefix="/api")
app.include_router(orbit_router, prefix="/api")


@app.get("/health", tags=["meta"], summary="Liveness")
def health() -> dict:
    return {"status": "ok", "version": settings.version}


@app.get("/api/meta/sources", tags=["meta"], summary="Estado de las fuentes de datos")
def sources(config: Settings = Depends(get_settings)) -> dict:
    tle_service = TleService(config)
    return {
        "data_dir": str(config.data_dir),
        "data_available": config.data_available,
        "sources": {
            "omni": {"path": str(config.omni_dir), "available": config.omni_dir.exists()},
            "donki": {"path": str(config.donki_dir), "available": config.donki_dir.exists()},
            "gp_history": {
                "paths": [str(p) for p in config.gp_history_dirs],
                "available": tle_service.available,
            },
            "psatcat": {
                "path": str(config.satellite_catalog),
                "available": config.satellite_catalog.exists(),
            },
        },
        "research_mode": config.research_mode,
        "attribution_gunter": config.attribution_gunter,
    }
