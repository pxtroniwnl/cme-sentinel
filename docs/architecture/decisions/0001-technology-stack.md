# ADR-0001: Elección de stack tecnológico (CesiumJS + FastAPI + Monorepo ligero)

- **Estado**: Propuesto
- **Fecha**: 2026-10-03
- **Relacionado**: ADR-0002 (Time Machine), ADR-0003 (Modelo de riesgo)

## Contexto

Necesitamos una aplicación web 3D para visualizar CMEs y riesgo potencial a satélites con:

- **Replay histórico** 2012–2026 (Time Machine con scrubbing + playback)
- **Tiempo real** (modo "Ahora")
- **Órbitas precisas** con SGP4 usando TLEs históricos/cercanos
- **Conos CME 3D** + ventana de incertidumbre (franja sombreada + borde difuminado)
- **Rendimiento** con catálogo completo de satélites activos (LOD + instancing)
- **Coherencia con repo actual** (scripts Python, Parquet, notebooks, gotchas documentados)
- **Honestidad de incertidumbre** + enfoque investigación+divulgación

## Opciones consideradas

### Opción 1: CesiumJS + FastAPI (Python) + Monorepo ligero

- **Frontend**: CesiumJS (timeline nativa, CZML, replay robusto), Vite + TypeScript + Tailwind
- **Backend**: FastAPI + APScheduler + Redis + Pydantic
- **Estructura**: `apps/api`, `apps/web`, `packages/core`, `packages/data-access`, `packages/schemas`
- **Datos**: lectura directa Parquet (OMNI/DONKI/gp_history)

### Opción 2: Globe.gl + Three.js + satellite.js + FastAPI

- Más ligero, iteración rápida. Pero **timeline/replay histórico a escala** requiere lógica propia (scrubbing preciso, sincronización). Menor madurez para Time Machine.

### Opción 3: Node.js (tRPC/Express) + CesiumJS

- Válido. Pero **menos alineado** con ecosistema actual (scripts, pandas, validación gotchas, notebooks). API ingesta normalización mejor en Python.

## Decisión

Elegimos **Opción 1**: **CesiumJS + FastAPI + Monorepo ligero**.

## Justificación

- **Time Machine robusto**: CesiumJS tiene línea temporal nativa (play/pause, speeds, range, scrubbing). Ideal para replay 2012–2026.
- **CZML**: Permite describir órbitas/estados temporales eficientemente para visualización 3D.
- **Alineación científica**: FastAPI + Python permite reutilizar lógica tipo scripts (lectura Parquet, validación tipos, gotchas). Coherente con `fetch_*.py`, notebooks.
- **Trazabilidad/TLE histórico**: Fácil integrar selección TLE ±7 días + exponer metadatos (`tleSource`, `tleEpoch`, `deltaDaysToTle`).
- **Rendimiento**: Cesium + LOD/instancing permite manejar catálogo completo con filtros LEO por defecto.
- **Separación core/app**: Monorepo ligero (`packages/core` puro, sin I/O) facilita tests unitarios de física (cono, riesgo, incertidumbre) – crítico para reproducibilidad.
- **Mantenimiento**: Estructura clara investigación vs producción.

## Consecuencias

### Positivas

- Timeline profesional para investigación+divulgación
- API Python cohesiva con datos existentes
- Core físico testeable (sin dependencias I/O)
- Fácil exponer trazabilidad científica
- Preparado para replay determinista + cache

### Negativas

- Bundle CesiumJS mayor vs Globe.gl (mitigado con import selectivo, lazy loading)
- Curva Cesium media (compensada con docs guías)
- Monorepo añade algo de complejidad inicial (justificado por claridad)

### Riesgos/mitigaciones

| Riesgo | Mitigación |
|---|---|
| Tamaño bundle | Code splitting, usar Cesium ion no necesario (OSS), optimizar assets |
| Rendimiento catálogo completo | LOD, instancing, frustum culling, filtrar LEO por defecto, paginar posiciones |
| Memoria OMNI rangos grandes | Lectura chunked/paginada, rangos ±72h alrededor de `t` |

## Implementación

- `apps/api/` FastAPI (routers cmes/omni/satellites/risk/tles)
- `apps/web/` Vite + TS + CesiumJS + Tailwind
- `packages/core/` (propagation, cone, risk, uncertainty) – **sin I/O**
- `packages/data-access/` (readers Parquet, Redis)
- `packages/schemas/` tipos compartidos Pydantic↔TS

## Validación

- Caso Starlink Feb-2022 reproducible en replay
- Scrubbing fluido con LEO filtrado
- API devuelve trazabilidad TLE correcta
- Tests core >80% para lógica física crítica

## Notas

Ver [ADR-0002](./0002-time-machine.md) para detalles Time Machine. Coherente con gotchas: BZ_GSM_min, GST→CME, sin `isEarthDirected`.
