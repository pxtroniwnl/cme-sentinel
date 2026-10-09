# Arquitectura – Visión General

## Objetivo

Diseñar sistema honesto: **visualizar riesgo probabilístico** de afectación satelital por CMEs, con **replay histórico** trazable y **tiempo real**. Separar vías, hacer incertidumbre visible, garantizar reproducibilidad científica.

## Principios rectores

1. **Honestidad de incertidumbre** – Ventana min–max siempre visible. Cono con borde difuminado + opacidad decreciente hacia borde.
2. **Probabilístico, nunca determinista** – Sin % exactos. Etiquetas cualitativas (bajo/medio/alto – probabilístico).
3. **Separación de vías** – `Riesgo orbital (drag)` (retardado, horas–días) vs `Alerta radiación (SEP)` (inmediato, minutos–horas). Escalas distintas.
4. **Reproducibilidad científica** – Mismo `time` + contexto → mismo resultado. Cache determinista por hashes estables.
5. **Trazabilidad** – Exponer `tleSource`, `tleEpoch`, `deltaDaysToTle`, fuentes (DONKI/OMNI), ventana incertidumbre. Visible en **Modo Investigación**.
6. **Defensive con gotchas** – Seguir [compendio canónico](../data/gotchas.md). Cualquier corrección → actualizarlo.
7. **Investigación + Divulgación** – Modo dual: divulgativo (simple) vs investigación (valores crudos + trazabilidad).
8. **Core puro, I/O aislado** – Lógica física en `packages/core/` (sin I/O). Lectura/parquet/cache en `packages/data-access/`. Facilita tests.
9. **Docs-first** – Decisiones en ADRs. Física/data explicados antes de código.
10. **Preservar legado** – `notebooks/`, `scripts/`, `data/` symlink intactos. Investigación vs producción separados.

## Arquitectura de alto nivel

```text
Usuario (Browser)
  ↓ (REST + tiempo)
apps/web (CesiumJS + Vite + TS)
  ↓ HTTP/REST
apps/api (FastAPI)
  ├── routers: cmes, omni, satellites, risk, tles
  ├── services: donki/omni/tle/risk/propagation
  ├── tasks: ingest cron (DONKI/OMNI/Celestrak)
  ↓ usa
packages/
  ├── core (física pura: cone/propagation/risk/uncertainty) – testable
  ├── data-access (readers Parquet, Redis cache)
  └── schemas (Pydantic ↔ TS shared types)
↓ lee
data/ (OMNI/DONKI/gp_history/gunter) – symlink NTFS
```

## Componentes clave

| Componente | Descripción |
|---|---|
| **Time Machine** | Scrubbing + playback, velocidades, rango, salto a evento. Usa TLE histórico ±7d (ADR-0002). |
| **Selección TLE** | Por NORAD+`t`: TLE con epoch más cercano ±7d. Metadatos trazables (ADR-0004). |
| **Modelo cono CME** | Geometría DONKI (lat/lon/halfAngle). **No usar `isEarthDirected`** → derivado. Causalidad GST→CME respetada. |
| **Cálculo riesgo** | Capas drag+SEP independientes, scoring cualitativo, nulos SEP manejados (ADR-0003). |
| **Incertidumbre** | Ventana min–max, cono difuminado, opacidad (ADR-0005). |
| **Cache** | Redis: tiempo real (TTL corto), replay (TTL largo, determinista). Hash por snapshot TLE + ventana. |

## Flujo Data Flow (resumen)

1. **Ingesta** (cron APScheduler): DONKI últimos eventos, OMNI últimos rangos, Celestrak TLEs (tiempo real). Escribe/actualiza cache + referencia a Parquet histórico.
2. **Replay**: API recibe `time`. Selecciona snapshot TLE gp_history (±7d). Lee OMNI rango ±72h, DONKI ±30d. Calcula posiciones SGP4 subset visible. Calcula riesgo con incertidumbre.
3. **Render**: Web pide posiciones+risk+CME+OMNI. Cesium dibuja Tierra, órbitas, conos, capas riesgo. Timeline sincronizada.
4. **Rendimiento**: LOD + instancing + frustum culling. Filtro **LEO < 2000 km** por defecto. Paginación/chunked.

## Reproducibilidad

- Snapshot TLE hashable
- Parámetros incertidumbre/versionados
- Resultados cacheados con clave determinista
- Trazabilidad expuesta en modo Investigación

## Validación

Caso canónico **Starlink Feb-2022** como test de regresión (replay reproduce coherencia razonable con reentradas).
