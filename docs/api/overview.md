# API – Visión General

## Diseño

REST + FastAPI. Enfoque: **rangos temporales** (replay), **subseting** (visibles), **trazabilidad** (modo Investigación).

## Endpoints (propuestos MVP)

| Endpoint | Método | Propósito |
|---|---|---|
| `/api/cmes` | GET | CMEs DONKI en rango `[start,end]` (±30d). Incluye CMEAnalysis, GST links, ventana llegada min–max |
| `/api/omni/range` | GET | OMNI serie por rango. **Chunked** para rangos grandes |
| `/api/satellites/positions` | GET | Posiciones SGP4 por `time` + filtros (altFilter leo/all). Devuelve riesgo precalculado + trazabilidad TLE |
| `/api/risk/cme/{id}` | GET | Riesgo por CME en `time`/ventana activa |
| `/api/tles/snapshot` | GET | Metadata snapshot TLE usado para `time` (trazabilidad, reproducibilidad) |

## Parámetros clave

- `time` (ISO8601 UTC) – Time Machine
- `altFilter=leo|all` – default `leo` (<2000 km)
- `start,end` (ISO UTC) – rangos chunked
- `viewport`/bbox + límites (subset visible) – optimización

## Respuestas: trazabilidad obligatoria

Modo Investigación (o siempre en metadata):

```json
{
  "tleSource": "gp_history|celestrak",
  "tleEpoch": "2022-02-02T12:34:56Z",
  "deltaDaysToTle": 1.42,
  "uncertainty": {"arrival_min":"...","arrival_max":"...","angle_uncertainty":0.15,"velocity_uncertainty":0.25},
  "dataQuality": {"sep":"valid|null|low"}
}
```

## Principios API

- **Determinista**: mismas params → mismo resultado (cache keys estables)
- **Chunked/paginado**: rangos grandes OMNI/posiciones
- **Subseting**: reducir payload (viewport + filtros)
- **Versionado**: `/api/v1/...` futuro
- **OpenAPI**: auto-generado (`/docs`, `/redoc`)

## Performance

Cache Redis: TTL corto (real-time), TTL largo (replay cacheado). Hash incluye tleSnapshotHash + filtros.

## Notas gotchas

Respetar ndarray DONKI, DECAY_DATE "", BZ_GSM_min, sin isEarthDirected, SEP nulos (no interpolar).
