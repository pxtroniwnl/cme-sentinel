# TODO – CME Sentinel: Fases pendientes

Este archivo resume, fase a fase, todo lo pendiente para completar la aplicación web 3D (Time Machine + CMEs + riesgo drag/SEP) siguiendo la documentación creada en `docs/`.

## Estado actual

- **Rama activa**: `docs/repo-organization` (docs-first completo)
- **Commit**: 5e6946c – documentación estructura + ADRs + physics + data + guides
- **Datos**: OMNI/DONKI/gp_history/gunter existen (symlink NTFS). Notebooks documentados (01 roto, 02–03 ejecutados)
- **Base sólida**: gotchas canónicos, principios (incertidumbre visible, probabilístico), trazabilidad TLE ±7d definidos

## Fase 0: Root docs + convenciones Git (COMPLETAR)

**Objetivo**: Pulir documentación raíz y convenciones antes de scaffolding código.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 0.1 | **README.md raíz**: actualizar con quickstart, arquitectura resumen, Time Machine, trazabilidad, citas (USSPACECOM/18 SDS, NASA, Gunter). Enfocar a investigación+divulgación. | Alta | Pendiente |
| 0.2 | **README.es.md**: sincronizar 1:1 con README.md (mismos apartados, enlaces). | Alta | Pendiente |
| 0.3 | **SECURITY.md**: alcance, reporte responsable, no exponer `.env/keys`, política datos, cómo reportar. | Media | Pendiente |
| 0.4 | **CODE_OF_CONDUCT.md**: Contributor Covenant v2.1 (o estándar) en español/inglés coherente. | Media | Pendiente |
| 0.5 | **.editorconfig**: tabs/spaces, finales línea, charset, Markdown/TS/Python. | Baja | Pendiente |
| 0.6 | **.pre-commit-config.yaml**: ruff, mypy (opcional estricto), prettier, markdownlint, trailing-whitespace, end-of-file-fixer, detect-secrets/gitleaks (si disponible). | Media | Pendiente |
| 0.7 | **commitlint.config.cjs**: validar Conventional Commits + `.husky/commit-msg`. Añadir `.husky/` si usa Node tooling. | Media | Pendiente |
| 0.8 | **.markdownlint.json**: coherencia docs (MD013 line length razonable, MD033 allow HTML mínimo, etc.). | Baja | Pendiente |

## Fase 1: GitHub + CI/CD

**Objetivo**: Calidad automática y plantillas PR/Issues.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 1.1 | **.github/PULL_REQUEST_TEMPLATE.md**: qué cambia, por qué, física validada, gotchas afectados, tests, screenshots, riesgo. | Alta | Pendiente |
| 1.2 | **.github/ISSUE_TEMPLATE/bug_report.yml**: repro pasos, entorno, logs, datos (rango fecha), symlink NTFS? | Media | Pendiente |
| 1.3 | **.github/ISSUE_TEMPLATE/feature_request.yml**: objetivo, justificación científica/UX, incertidumbre, trazabilidad. | Media | Pendiente |
| 1.4 | **.github/ISSUE_TEMPLATE/task.yml**: checklist, dependencias, ADR si aplica. | Media | Pendiente |
| 1.5 | **.github/CODEOWNERS**: asignar revisores (opcional si solo 1 dev). | Baja | Pendiente |
| 1.6 | **.github/workflows/ci.yml**: lint (ruff/eslint), typecheck (mypy/tsc), tests (pytest/vitest), build (api/web). | Alta | Pendiente |
| 1.7 | **.github/workflows/docs.yml**: validar Markdown + links internos (lychee opcional). | Media | Pendiente |
| 1.8 | **.github/workflows/release.yml**: tag + changelog release (convencional). | Baja | Pendiente |

## Fase 2: Monorepo scaffolding (apps/packages/infra)

**Objetivo**: Estructura sin mover lógica aún. Solo scaffolding + configuración.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 2.1 | **packages/core/**: `pyproject.toml`, `cme_sentinel_core/` con módulos vacíos: `propagation/`, `cone/`, `risk/`, `uncertainty/`, `__init__.py`. **Sin I/O**. | Alta | Pendiente |
| 2.2 | **packages/data-access/**: readers Parquet (OMNI/DONKI/gp_history), normalización, helpers gotchas (ndarray, DECAY_DATE "", fills). | Alta | Pendiente |
| 2.3 | **packages/schemas/**: Pydantic models compartidos + generar tipos TS (o openapi-typescript). | Alta | Pendiente |
| 2.4 | **apps/api/**: FastAPI scaffold. `app/main.py`, `app/api/routers/{cmes,omni,satellites,risk,tles}.py`, `app/core/{config,logging}.py`, `app/services/`, `app/tasks/` (APScheduler). | Alta | Pendiente |
| 2.5 | **apps/web/**: Vite + TypeScript + CesiumJS + Tailwind. Estructura: `src/{components,features,hooks,lib,stores,types,styles}`. `vite.config.ts`, `tsconfig.json`. | Alta | Pendiente |
| 2.6 | **infra/docker/**: `docker-compose.yml` (api+redis), `api.Dockerfile`, `web.Dockerfile`. | Media | Pendiente |
| 2.7 | **infra/systemd/**: units opcionales (bare-metal). | Baja | Pendiente |
| 2.8 | **tests/**: `integration/`, `fixtures/`, `conftest.py`. Fixtures sintéticos pequeños. | Media | Pendiente |
| 2.9 | **Makefile**: comandos `dev`, `test`, `lint`, `typecheck`, `build`, `docs-validate`. | Media | Pendiente |
| 2.10 | **pyproject.toml raíz**: ruff, mypy, pytest config. | Media | Pendiente |

## Fase 3: Core físico (puro, testeable)

**Objetivo**: Extraer/migrar lógica física a `packages/core/`. Sin dependencias externas.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 3.1 | **cone/**: geometría CME (lat/lon/halfAngle), derivar **Earth-directed** (no flag). Incertidumbre angular. | Alta | Pendiente |
| 3.2 | **propagation/**: utilidades tiempo llegada (balístico + fallback), ventana min–max con incertidumbre velocidad. | Alta | Pendiente |
| 3.3 | **uncertainty/**: modelo incertidumbre (ADR-0005). `arrival_min/max`, `angle_uncertainty`, `velocity_uncertainty`. | Alta | Pendiente |
| 3.4 | **risk/**: scoring drag/SEP independientes (ADR-0003). Umbrales `SYM_H≤-50 OR AE_INDEX_max≥1000`. Peso LEO. SEP solo dato válido (nulos). | Alta | Pendiente |
| 3.5 | **tle/selection**: lógica selección TLE histórico ±7d (ADR-0004). Cálculo `deltaDaysToTle`, trazabilidad. (Mover desde futuro service). | Alta | Pendiente |
| 3.6 | **tests core**: unit tests críticos (cono Earth-directed, ventana incertidumbre, selección TLE, scoring drag/SEP). Cobertura razonable. | Alta | Pendiente |

## Fase 4: Data access + schemas

**Objetivo**: Lectura segura Parquet + normalización con gotchas.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 4.1 | **readers/omni.py**: leer por rangos, chunked, respetar HAPI order/fills, exponer `BZ_GSM_min`, columnas con sufijos. | Alta | Pendiente |
| 4.2 | **readers/donki.py**: normalizar listas `ndarray`→list, fechas UTC, **no asumir isEarthDirected**, relaciones GST→CME. | Alta | Pendiente |
| 4.3 | **readers/gp_history.py**: filtrar `DECAY_DATE==""`, selección por ventana ±7d, índices por (year,NORAD,epoch). | Alta | Pendiente |
| 4.4 | **schemas/**: Pydantic (API) + tipos compartidos. Incluir trazabilidad TLE + incertidumbre + dataQuality. | Alta | Pendiente |
| 4.5 | **cache/redis**: helpers claves deterministas (tleSnapshotHash, timeBucket, filtersHash). TTL real-time vs replay. | Alta | Pendiente |

## Fase 5: API (FastAPI) – tiempo real + replay

**Objetivo**: Endpoints alineados con ADRs y trazabilidad.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 5.1 | **core/config**: settings (.env), CORS, Redis URL. | Alta | Pendiente |
| 5.2 | **routers/cmes.py**: `GET /api/cmes?start&end` – incluir ventana min–max + incertidumbre. | Alta | Pendiente |
| 5.3 | **routers/omni.py**: `GET /api/omni/range` – **chunked** para grandes rangos. | Alta | Pendiente |
| 5.4 | **routers/tles.py**: `GET /api/tles/snapshot?time` – metadata snapshot TLE (trazabilidad). | Alta | Pendiente |
| 5.5 | **routers/satellites.py**: `GET /api/satellites/positions` – Time Machine (gp_history ±7d) + modo ahora (celestrak). Subset visible + altFilter leo. Incluir `tleSource/tleEpoch/deltaDaysToTle`. | Alta | Pendiente |
| 5.6 | **routers/risk.py**: `GET /api/risk/cme/{id}` – capas drag/SEP independientes, dataQuality SEP. | Alta | Pendiente |
| 5.7 | **services/**: donki/omni/tle/risk/propagation – orquestan core+data-access. | Alta | Pendiente |
| 5.8 | **tasks/ingest**: APScheduler (DONKI/OMNI/Celestrak). Respeta gotchas, no sobrescribir particiones con menos cols. | Media | Pendiente |
| 5.9 | **OpenAPI**: validar `/docs`, `/redoc`. Esquemas con trazabilidad. | Media | Pendiente |
| 5.10 | **tests api**: integración rangos, snapshot TLE, posiciones con subset, SEP nulos. | Media | Pendiente |

## Fase 6: Frontend (CesiumJS) – Time Machine + capas riesgo

**Objetivo**: UI honesta con incertidumbre visible.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 6.1 | **Scaffold base**: Cesium viewer, Tailwind, rutas/types API. | Alta | Pendiente |
| 6.2 | **Time Machine**: timeline Cesium + controles (scrub/play/velocidades 1x–60x, Ir a ahora/evento), UTC siempre. | Alta | Pendiente |
| 6.3 | **Cargar TLE snapshot**: integrar `/api/tles/snapshot` + `/api/satellites/positions` por `time`. | Alta | Pendiente |
| 6.4 | **Órbitas + LOD**: SGP4-driven via CZML o entidades Cesium. LOD + instancing + frustum culling. Filtro **LEO < 2000 km** default. | Alta | Pendiente |
| 6.5 | **CMEs + conos 3D**: dibujar cono con **borde difuminado + opacidad decreciente**. Ventana min–max (franja sombreada) timeline. Derivar Earth-directed. | Alta | Pendiente |
| 6.6 | **Capas riesgo**: drag (amarillo-naranja-rojo) y SEP (violeta/cian) **independientes**. Sin % deterministas. | Alta | Pendiente |
| 6.7 | **Modos**: toggle Divulgativo/Investigación. Mostrar trazabilidad TLE solo en Investigación. | Alta | Pendiente |
| 6.8 | **Paneles**: CME list + OMNI sync + satélite tooltip (factores, fuentes, incertidumbre, "no confirmado"). | Alta | Pendiente |
| 6.9 | **Manejo nulos SEP**: no mostrar alerta falsa; indicar dataQuality. | Alta | Pendiente |
| 6.10 | **Performance**: subset viewport + paginación + cache cliente ligero. | Media | Pendiente |
| 6.11 | **tests/web**: Vitest componentes críticos + smoke. | Media | Pendiente |

## Fase 7: Validación + pulido

**Objetivo**: Validación científica + UX + documentación final.

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 7.1 | **Starlink Feb-2022 (replay)**: reproducir caso canónico. Ver ventana riesgo coherente con reentradas. Documentar hallazgos. | Alta | Pendiente |
| 7.2 | **Otro evento test** (regresión mínima). | Media | Pendiente |
| 7.3 | **Verificar gotchas**: BZ_GSM_min usado, sin isEarthDirected, GST→CME, ndarray, DECAY_DATE "", SEP nulos. | Alta | Pendiente |
| 7.4 | **Trazabilidad end-to-end**: modo Investigación muestra todo correctamente. | Alta | Pendiente |
| 7.5 | **Rendimiento catálogo completo**: LEO default + toggle Todos estable. | Media | Pendiente |
| 7.6 | **UX español**: tooltips, leyendas, mensajes. Coherente glosario. | Media | Pendiente |
| 7.7 | **Citas UI**: footer con USSPACECOM/18 SDS, OMNI, DONKI, Gunter atribución si usado. | Media | Pendiente |
| 7.8 | **Actualizar README.md/README.es.md** con app final + capturas. | Media | Pendiente |
| 7.9 | **Docs guías**: ampliar user-guide con capturas, troubleshooting casos reales. | Baja | Pendiente |

## Fase 8: Despliegue (opcional MVP)

| Tarea | Descripción | Prioridad | Estado |
|---|---|---|---|
| 8.1 | **.env.example**: completo (API keys, Redis, URLs). | Media | Pendiente |
| 8.2 | **Docker compose prod-like**: api+redis+web (nginx). | Media | Pendiente |
| 8.3 | **Render/Railway/Fly.io**: docs operaciones mínimos. | Baja | Pendiente |

## Notas

- **Principio**: un PR por fase/subfase (pequeño). Docs-first se mantiene.
- **Branching**: crear `feat/api-scaffold`, `feat/web-scaffold`, `refactor/extract-core-physics`, etc desde `main` tras mergear `docs/repo-organization`.
- **Gotchas**: consultar `docs/data/gotchas.md` SIEMPRE antes de tocar ingesta OMNI/DONKI.
- **Trazabilidad**: requisito duro modo Investigación (reproducibilidad científica).
- **Incertidumbre visible**: nunca relajar (ADR-0005).