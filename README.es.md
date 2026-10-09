# CME Sentinel

> Visualización 3D e investigación causal: **CME → efecto satelital** (replay histórico 2012–2026 + tiempo real). Distinción entre vía orbital (drag, retardada) y vía electrónica (SEP, inmediata), con **riesgo probabilístico** e **incertidumbre visible**.

## Estado de las funcionalidades

Leyenda: ✅ implementado y verificado · 🚧 parcial · ⏳ no implementado · ❌ fuera de alcance

| Funcionalidad | Estado | Notas |
|---|---|---|
| **Landing page** (`/` → `/app`) | ✅ | Camara guiada por scroll sobre una escena **canned**: Sol, cono de CME, 6 orbitas sinteticas. Sin llamadas a la API — sobrevive al backend caido |
| **Time Machine** (scrub, play/pause, 5 velocidades) | ✅ | Reloj siempre en UTC explícito; los satelites se propagan **en el navegador** (Web Worker) |
| **Visualización 3D** (CesiumJS, globo) | ✅ | Imágenes de NASA GIBS, sin token |
| **Conos CME 3D** | ✅ | Cono viajero Sol→Tierra con **escala de distancia comprimida** (chip `1 UA ≈ 20.000 km`) |
| **Incertidumbre visible** (cono difuminado + banda) | ✅ | 5 anillos con opacidad decreciente + banda de llegada min/max + anillo de impacto ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)) |
| **Capas de riesgo drag / SEP** independientes | ✅ | Probabilístico, nunca determinista ([ADR-0003](docs/architecture/decisions/0003-risk-model.md)) |
| **Modos Divulgativo / Investigación** | ✅ | El cliente declara el modo vía `X-Research-Mode` |
| **Earth-directed derivado** (no flag) | ✅ | Geometría del cono; `GST→CME` respetada |
| **Nulos SEP** sin interpolar | ✅ | `proton_data_quality` distingue `valid` de `null` |
| **API FastAPI** (9 endpoints) | ✅ | Ver [docs/api](docs/api/overview.md) |
| **Trazabilidad TLE ±7 días** | ✅ | Expuesta en modo investigación; solo el scope Starlink (`gp_history_starlink`) está en disco, no el catálogo completo |
| **Riesgo por satélite** | ✅ | Devuelve capas por satélite para los objetos de `gp_history_starlink` |
| **Redis** | ✅ | Cache del endpoint de riesgo, degrada a no-op sin Redis |
| **Docker Compose + guía de despliegue** | ✅ | [docs/ops/deployment.md](docs/ops/deployment.md) |
| **Propagación SGP4** | ✅ | Subpunto TLE → marco inercial → WGS-84 al instante `t` (rotación GMST); verificado contra posición publicada externa (~0,0003°) |
| **Celestrak / modo "Ahora"** | ⏳ | Sin fuente de TLEs en tiempo real |
| **Filtro orbital LEO/MEO/GEO** | ⏳ | No implementado |
| **Modo "Ir a ahora" / "Ir a evento"** | ⏳ | No implementado |

### Por qué está así

Este README antes prometía SGP4, Celestrak y filtro orbital antes de que
existieran. Marcar el estado real es más útil que prometer: lo que está en 🚧
depende de una descarga pendiente (el catálogo completo de Space-Track), y lo
que está en ⏳ es trabajo que todavía no se hizo.

## Características detailadas

- **Time Machine**: Scrubbing + playback con velocidades 1x, 60x, 600x, 3600x y
  21600x (1x a 6 h/s) sobre la ventana elegida. Las posiciones de satelites se
  **propagan en local** (SGP4 vía satellite.js en un Web Worker) desde un
  snapshot de TLEs (≤ 2000 objetos; se re-descarga solo si el reloj se desvía
  > 12 h), así el playback y el scrub nunca golpean la red por frame. Si el
  snapshot falla, el cliente cae a `/positions` del servidor.
- **Conos CME 3D**: El frente viaja Sol→Tierra por el eje del cono. La
  distancia está **comprimida**: `1 UA` se dibuja como `20.000 km`
  (`VISUAL_AU_M`), con el Sol en `−K·eje` y la Tierra en el origen, y el chip
  `1 UA ≈ 20.000 km` queda visible siempre que hay conos
  ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)). Cada CME son
  5 anillos en el frente con opacidad decreciente (el borde nunca llega a
  opaco), una **banda** translúcida entre los frentes rápido y lento
  (incertidumbre de llegada ±40 %), y un **anillo de impacto** pulsante cuando
  el frente cruza 1 UA.
- **TLE histórico**: Selección del TLE más cercano al instante `t` dentro de
  **±7 días** por NORAD ID ([ADR-0004](docs/architecture/decisions/0004-tle-historical.md)),
  con `tle_source`, `tle_epoch` y `delta_days_to_tle` expuestos.
- **Propagación SGP4**: `GET /api/satellites/positions?at=…` aplica SGP4 a ese
  TLE, rota las coordenadas inerciales a fijo-Tierra con el GMST y convierte a
  WGS-84. Los objetos que SGP4 rechaza (ya decaídos) responden
  `propagated=false` con un `error`, y el globo los saltea en vez de romper el
  render.
- **Capas de riesgo independientes**: **Riesgo orbital (drag)** (retardado) y
  **Alerta radiación (SEP)** (inmediato), con escalas cromáticas distintas.
- **Honestidad de incertidumbre**: Ventana de llegada min–max siempre visible,
  y la escala de distancia comprimida se declara en pantalla siempre que el
  cono se renderiza ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)).
- **Sin asumir `isEarthDirected`**: Se deriva por geometría del cono (DONKI).
- **Manejo de nulos SEP**: ~44,6% de nulos. **No se interpolan**; se indica
  `proton_data_quality` y solo se alerta con dato válido.

## Cadena causal (resumen)

1. **CME** (DONKI) → propagación interplanetaria (ventana de llegada con incertidumbre)
2. **Interacción IMF** (OMNI `BZ_GSM_min` < 0 favorece reconexión)
3. **Tormenta geomagnética** (OMNI `SYM-H ↓`, `AE_INDEX ↑`)

- **Vía A (orbital – drag)**: Calentamiento termósfera → densidad ↑ → arrastre ↑ → decaimiento/reeentrada (**retardado**, horas–días). Visible indirectamente vía TLEs.
- **Vía B (electrónica – SEP)**: Partículas energéticas → posibles upsets/radiación (**inmediato**, minutos–horas). **No visible en TLEs**; alerta cualitativa (sin telemetría pública).

Ver [Cadena causal completa](docs/physics/causal-chain.md).

## Stack

| Componente | Tecnología | Notas |
|---|---|---|
| **Frontend** | [CesiumJS](https://cesium.com/platform/cesiumjs/) + [Vite](https://vitejs.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Tailwind CSS](https://tailwindcss.com/) | Time Machine, visualización 3D, temporizador propio; UI mission-control oscura (Geist / Geist Mono, iconos Phosphor, self-hosted) |
| **Imágenes del globo** | [NASA EOSDIS GIBS](https://earthdata.nasa.gov/gibs) | BlueMarble, imagery pública **sin token** (a diferencia de Cesium ion) |
| **Backend** | [FastAPI](https://fastapi.tiangolo.com/) + [APScheduler](https://apscheduler.readthedocs.io/) + [Redis](https://redis.io/) + [Pydantic](https://docs.pydantic.dev/) | 9 endpoints, ingesta programada |
| **Core físico** | `packages/core/` (Python) | Lógica pura, sin I/O. Testeable (cono, propagación, incertidumbre, riesgo) |
| **Data Access** | `packages/data-access/` | Cache Redis determinista |
| **Datos** | Parquet particionado por año (`year=YYYY/`) | OMNI/DONKI/gp_history/gunter en `data/` (symlink a partición Windows) |

Ver [Arquitectura – Visión general](docs/architecture/overview.md) y [Data Flow](docs/architecture/data-flow.md).

## Quickstart (desarrollo)

### Prerrequisitos

- Python 3.11+ (el código usa `datetime.UTC`)
- Node.js 20+
- Redis (opcional)
- `data/` accesible (symlink a la partición de Windows)

### Setup

```bash
# 1. Clonar y activar entorno
cd cme-sentinel
python -m venv .venv
source .venv/bin/activate

# 2. Instalar el proyecto y sus packages
pip install -e ".[dev]" -e packages/core -e packages/data-access -e packages/schemas

# 3. Variables entorno
cp .env.example .env
# NASA_API_KEY para DONKI; SPACE_TRACK_* para el catálogo orbital

# 4. Instalar la web
cd apps/web && npm install && cd ../..

# 5. Redis (opcional; sin Redis el cache degrada a no-op)
docker run -d --name redis-cme -p 6379:6379 redis:alpine

# 6. Levantar la API
.venv/bin/uvicorn apps.api.main:app --reload --port 8000

# 7. Levantar la web (otra terminal)
cd apps/web && npm run dev
```

| Servicio | URL |
|---|---|
| Web | http://127.0.0.1:5173/ |
| API + docs | http://127.0.0.1:8000/docs |
| Estado de las fuentes | http://127.0.0.1:8000/api/meta/sources |

### Tests

```bash
.venv/bin/python -m pytest              # 168 tests, sin red
cd apps/web && npx vitest run           # 96 tests de lógica pura
```

Unos pocos tests hacen `skip` si el catálogo orbital no está descargado.

Más detalles: [Guía del Desarrollador](docs/guides/developer-guide.md).

## Datos (2012–2026)

| Fuente | Uso | Notas |
|---|---|---|
| **[DONKI (NASA CCMC)](https://ccmc.gsfc.nasa.gov/tools/DONKI/)** | CMEs, CMEAnalysis, GST, SEP | Geometría de cono. **Sin `isEarthDirected`** (derivado). **Causalidad GST→CME**. |
| **[OMNI HAPI (NASA GSFC SPDF)](https://cdaweb.gsfc.nasa.gov/hapi/)** | SYM-H, BZ_GSM, AE, protones 10/30/60 MeV | Horario/5-min. Usa **SYM-H** (no Dst). Interesa **BZ_GSM_min**. Protones ~44,6% nulos. |
| **[Space-Track gp_history](https://www.space-track.org/)** | TLEs históricos | Replay histórico. Selección **TLE más cercano ±7 días** ([ADR-0004](docs/architecture/decisions/0004-tle-historical.md)). Se descarga **filtrado por designator** para Starlink: el catálogo completo son ~12 GB. |
| **[Gunter's Space Page](https://space.skyrocket.de/)** | Contexto narrativo (opcional) | Atribución obligatoria (ver abajo). |

Ver [Datos – Visión general](docs/data/overview.md), [Gotchas canónicos](docs/data/gotchas.md).

## Documentación

- **[Mapa completo](docs/README.md)** – Índice navegable con orden de lectura sugerido
- **[Operaciones](docs/ops/deployment.md)** – Despliegue: Docker Compose, Render, Railway, Fly.io, troubleshooting
- **[Física](docs/physics/)** – Cadena causal, geomagnetismo, propagación CME, SEP, decaimiento orbital
- **[Datos](docs/data/)** – OMNI/DONKI/gp_history/Gunter + [gotchas canónicos](docs/data/gotchas.md)
- **[Arquitectura](docs/architecture/)** – Visión general, data-flow, ADRs (0001–0005)
- **[API](docs/api/overview.md)** – Endpoints, trazabilidad, rangos chunked
- **[Guías](docs/guides/)** – Desarrollador / Usuario
- **[Glosario](docs/glossary.md)** – Terminología unificada (español)
- **[Roadmap](docs/ROADMAP.md)** – Milestones + Issues vivos (GitHub)

## Principios

- **Honestidad de incertidumbre** – Siempre visible (ventana min–max, cono difuminado) ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md))
- **Probabilístico, nunca determinista** – Sin % exactos. Etiquetas cualitativas (bajo/medio/alto – probabilístico)
- **Separación de vías** – Drag (retardado) vs SEP (inmediato), escalas independientes ([ADR-0003](docs/architecture/decisions/0003-risk-model.md))
- **Reproducibilidad científica** – Mismo `time` + contexto → mismo resultado. Trazabilidad obligatoria en modo Investigación
- **Trazabilidad** – `tleSource`, `tleEpoch`, `deltaDaysToTle`, fuentes, incertidumbre
- **Defensive con gotchas** – Consultar [compendio canónico](docs/data/gotchas.md)
- **Docs-first** – Decisiones en [ADRs](docs/architecture/decisions/README.md)

## Citas y atribución

- **TLEs/órbitas**: `USSPACECOM/18 SDS` (18th Space Defense Squadron). Datos derivados deben citar `USSPACECOM/18 SDS`.
- **OMNI**: NASA Goddard Space Flight Center (GSFC), Space Physics Data Facility (SPDF).
- **DONKI**: NASA Community Coordinated Modeling Center (CCMC).
- **Gunter's Space Page**: © Gunter Dirk Krebs 1996–2026, [space.skyrocket.de](https://space.skyrocket.de). Derivados deben mantener atribución. **No usar para entrenar IA**.
- **ESA Anomaly Dataset**: Eje temporal **anonimizado** → **nunca alinear** causalmente con DONKI/OMNI (ver [AGENTS.md](AGENTS.md)).

## Estado del proyecto

- **Fases 0–6 completas**: root docs, CI/CD, scaffolding, core físico, data access, API, frontend
- **Fase 7 parcial**: verificación de gotchas end-to-end hecha; faltan las regresiones de eventos, que requieren el catálogo orbital
- **Fase 8 parcial**: stack de despliegue y guía listos; falta probarlos con Docker (no instalado en la máquina de desarrollo)
- **Bloqueo principal**: falta descargar `gp_history`. Es lo que habilita el riesgo por satélite, que es el resultado central del proyecto
- **Notebooks**: `01_validate_and_explore.ipynb` **roto** (requiere el catálogo orbital). `02_gunter_tabular.ipynb` y `03_omni_donki_explore.ipynb` **ejecutados**

## Licencia

MIT. Ver `LICENSE`.
