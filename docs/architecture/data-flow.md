# Arquitectura – Data Flow (End-to-End)

## Visión general

Flujo unificado para **tiempo real** y **replay histórico**. Diferencia clave: en replay usamos **TLE histórico gp_history ±7d** en lugar de Celestrak.

## Diagrama conceptual

```text
[DONKI API] ──(ingest)──► [APScheduler] ──► [Cache Redis] ──┐
[OMNI HAPI] ──(ingest)──►                └──► [FastAPI] ◄─── [apps/web CesiumJS]
[Celestrak TLEs] ──(ingest)──────────────►                ▲
                                                          │
[Parquet data/] ◄────────────────────────────────────────┘
  ├── omni/year=YYYY/*.parquet
  ├── donki/*/*.parquet (7 endpoints)
  ├── gp_history/year=YYYY/*.parquet  (TLEs históricos)
  └── gunter/* (narrativo opcional)
```

## 1. Ingesta (tiempo real / fondo)

Cron cada X min (configurable):

- **DONKI**: fetch eventos últimos 72–120h + delta. Normalizar (listas ndarray, fechas UTC, **no asumir isEarthDirected**, respetar GST→CME).
- **OMNI HAPI**: últimos rangos (evitar reescribir particiones completas). Corregir lógica **BZ_GSM_min** (usar agg min). Manejo fills.
- **Celestrak**: TLEs catálogo activo (cada 30–60 min). Guardar snapshot cache con timestamp.

## 2. Solicitud Time Machine (replay)

`GET /api/satellites/positions?time=2022-02-03T...&altFilter=leo|all&...`

Pasos:

1. Parse `time` (UTC)
2. **Seleccionar TLE histórico**: por NORAD, epoch más cercano ±7d en gp_history (ADR-0004). Crear `tleSnapshot` (hash estable)
3. **Cargar contexto temporal**: OMNI `[t-72h, t+72h]` (chunked), DONKI `[t-30d, t+30d]` para CMEs relevantes
4. **Determinar CMEs activos en ventana**: intersección cono + ventana llegada (min–max) con incertidumbre (ADR-0005)
5. **Calcular posiciones SGP4**: solo subset (viewport + altFilter). Agrupar por `timeBucket`
6. **Calcular riesgo**: capas drag/SEP independientes (ADR-0003). Incluir trazabilidad
7. **Cachear respuesta** con clave: `pos:{tleSnapHash}:{timeBucket}:{noradChunk}:{filtersHash}`

## 3. Modo "Ahora" (tiempo real)

Similar pero:

- `tleSource='celestrak'` (snapshot reciente)
- OMNI/DONKI últimos rangos desde cache + Parquet si necesario
- Actualización vía polling/SSE (60–120s) para eventos DONKI (event-based)

## 4. Cálculo de riesgo – detalle

### A) Riesgo orbital (drag) – retardado

Entradas: cono intersecta región orbital + ventana llegada (min–max) + geomagnetismo
Condiciones: `SYM_H ≤ -50 nT` **o** `AE_INDEX_max ≥ 1000 nT`
Ponderación: altitud (< 700–800 km ↑), ángulo relativo a cono central, incertidumbre llegada
Salida: nivel 0–3 (probabilístico)

### B) Alerta radiación (SEP) – inmediato

Entradas: flujo protones OMNI válido por energía (10/30/60 MeV) O evento `SEP` DONKI activo
Regla: **solo alertar con dato válido**. Si nulo → **no alertar**, marcar `dataQuality`
Ponderación conservadora (sin cuantificar daño). Escala cromática distinta.

## 5. Rendimiento

- **Subseting**: solo NORADs visibles (viewport Cesium) + `altFilter=leo` (default) → reduce ~80% típico
- **LOD**: puntos/orbitas según distancia
- **Instancing**: agrupar satélites
- **Frustum culling**: fuera cámara
- **Chunked**: OMNI rangos grandes paginados; posiciones por chunks
- **Cache Redis**: buckets temporales evitan recomputar frames cercanos
- **Determinismo**: evita re-cálculos redundantes

## 6. Trazabilidad (crítica)

Cada posición/riesgo en modo Investigación incluye:

```json
{
  "tleSource": "gp_history|celestrak",
  "tleEpoch": "YYYY-MM-DDTHH:MM:SSZ",
  "deltaDaysToTle": 2.34,
  "dataSources": {"omni": "...", "donki": "..."},
  "uncertainty": {"arrival_min": "...", "arrival_max": "...", "angle_uncertainty": 0.15, "velocity_uncertainty": 0.25}
}
```

## 7. Gotchas aplicados

- **BZ_GSM_min** (no max) para componente sur
- **Sin isEarthDirected** (derivado geometría)
- **GST→CME** (relaciones correctas)
- **ndarray DONKI** manejado
- **DECAY_DATE ""** filtrado
- **OMNI fills/HAPI header** respetados
- **SEP nulos** no interpolados

## 8. Validación end-to-end

Caso **Starlink Feb-2022**: replay exacto con TLE histórico ±7d → ventana riesgo coherente con reentradas observadas. Usado como test regresión.
