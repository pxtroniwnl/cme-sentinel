# CME Sentinel

> Visualización 3D e investigación causal: **CME → efecto satelital** (replay histórico 2012–2026 + tiempo real). Distinción entre vía orbital (drag, retardada) y vía electrónica (SEP, inmediata), con **riesgo probabilístico** e **incertidumbre visible**.

## Características

- **Time Machine**: Scrubbing + playback con velocidades 1x–5x–10x–30x–60x. Soporta **replay histórico 2012–2026** y modo "Ahora".
- **Visualización 3D**: Tierra, órbitas (SGP4) y conos CME 3D con ventana de incertidumbre (franja min–max + borde difuminado + opacidad decreciente hacia el borde).
- **TLE histórico**: Selección del TLE más cercano al instante `t` dentro de **±7 días** por NORAD ID ([ADR-0004](docs/architecture/decisions/0004-tle-historical.md)). Exposición de `tleSource`, `tleEpoch`, `deltaDaysToTle` en modo Investigación.
- **Capas de riesgo independientes**: **Riesgo orbital (drag)** (retardado) y **Alerta radiación (SEP)** (inmediato), con escalas cromáticas distintas. **Probabilístico, nunca determinista**.
- **Modos**: `Divulgativo` / `Investigación`. Modo Investigación muestra valores crudos, parámetros del cono, scoring y trazabilidad completa.
- **Filtro orbital**: **LEO < 2000 km por defecto** (prioriza vulnerables). Toggle para mostrar MEO/GEO/Todos.
- **Honestidad de incertidumbre**: Ventana de llegada min–max siempre visible, cono con borde difuminado y opacidad decreciente ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)).
- **Sin asumir `isEarthDirected`**: Se deriva por geometría del cono (DONKI). Causalidad **GST→CME** respetada.
- **Manejo de nulos SEP**: ~44,6% de nulos. **No se interpolan**; se indica `dataQuality` y solo se alerta con dato válido.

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
| **Frontend** | [CesiumJS](https://cesium.com/platform/cesiumjs/) + [Vite](https://vitejs.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Tailwind CSS](https://tailwindcss.com/) | Time Machine robusto, visualización 3D, timeline nativa |
| **Backend** | [FastAPI](https://fastapi.tiangolo.com/) + [APScheduler](https://apscheduler.readthedocs.io/) + [Redis](https://redis.io/) + [Pydantic](https://docs.pydantic.dev/) | Coherente con ecosistema Python + ingesta |
| **Core físico** | `packages/core/` (Python) | Lógica pura, sin I/O. Testeable (cono, propagación, incertidumbre, riesgo) |
| **Data Access** | `packages/data-access/` | Lectores Parquet (OMNI/DONKI/gp_history), normalización con gotchas |
| **Datos** | Parquet particionado por año (`year=YYYY/`) | OMNI/DONKI/gp_history/gunter en `data/` (symlink NTFS) |

Ver [Arquitectura – Visión general](docs/architecture/overview.md) y [Data Flow](docs/architecture/data-flow.md).

## Quickstart (desarrollo)

### Prerrequisitos

- Python 3.10+
- Node.js 18+/20+
- Redis (local o Docker)
- `data/` accesible (symlink a NTFS montado)

### Setup

```bash
# 1. Clonar y activar entorno
cd cme-sentinel
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 2. Variables entorno
cp .env.example .env
# Completar NASA_API_KEY (requerido para ingesta DONKI)
# SPACE_TRACK_EMAIL/PASSWORD opcionales según uso

# 3. Verificar datos
ls -la data/ | head  # debe listar subcarpetas (omni/donki/gp_history/gunter)

# 4. Levantar Redis (opcional con Docker)
docker run -d --name redis-cme -p 6379:6379 redis:alpine

# 5. Ejecutar API + Web (tras scaffolding Fase 2–5)
# API: cd apps/api && uvicorn app.main:app --reload --port 8000
# Web: cd apps/web && npm run dev
```

Más detalles: [Guía del Desarrollador](docs/guides/developer-guide.md).

## Datos (2012–2026)

| Fuente | Uso | Notas |
|---|---|---|
| **[DONKI (NASA CCMC)](https://ccmc.gsfc.nasa.gov/tools/DONKI/)** | CMEs, CMEAnalysis, GST, SEP | Geometría de cono. **Sin `isEarthDirected`** (derivado). **Causalidad GST→CME**. |
| **[OMNI HAPI (NASA GSFC SPDF)](https://cdaweb.gsfc.nasa.gov/hapi/)** | SYM-H, BZ_GSM, AE, protones 10/30/60 MeV | Horario/5-min. Usa **SYM-H** (no Dst). Interesa **BZ_GSM_min**. Protones ~44,6% nulos. |
| **[Celestrak](https://celestrak.org/)** | TLEs tiempo real | Modo "Ahora". |
| **[Space-Track gp_history](https://www.space-track.org/)** | TLEs históricos | Replay histórico. Selección **TLE más cercano ±7 días** ([ADR-0004](docs/architecture/decisions/0004-tle-historical.md)). |
| **[Gunter's Space Page](https://space.skyrocket.de/)** | Contexto narrativo (opcional) | Atribución obligatoria (ver abajo). |

Ver [Datos – Visión general](docs/data/overview.md), [Gotchas canónicos](docs/data/gotchas.md).

## Documentación

- **[Mapa completo](docs/README.md)** – Índice navegable con orden de lectura sugerido
- **[Física](docs/physics/)** – Cadena causal, geomagnetismo, propagación CME, SEP, decaimiento orbital
- **[Datos](docs/data/)** – OMNI/DONKI/gp_history/Gunter + gotchas
- **[Arquitectura](docs/architecture/)** – Visión general, data-flow, ADRs (0001–0005)
- **[API](docs/api/overview.md)** – Diseño, trazabilidad, rangos chunked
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

## Estado

- **Docs-first completo**: Estructura, ADRs, física, datos, guías, roadmap
- **Fases pendientes**: Ver [Roadmap – Milestones + Issues](docs/ROADMAP.md)
- **Notebooks**: `01_validate_and_explore.ipynb` **roto** (catálogo orbital completo ya no en disco). `02_gunter_tabular.ipynb` y `03_omni_donki_explore.ipynb` **ejecutados**. Ver [notebooks/README.md](notebooks/README.md).

## Licencia

Ver `LICENSE` (si aplica).