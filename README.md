# CME Sentinel

> 3D visualisation and causal research: **CME → satellite effect** (historical
> replay + probabilistic risk). Separates the orbital path (drag, delayed) from
> the electronic path (SEP, immediate), with **probabilistic risk** and
> **visible uncertainty**.

[Español](README.es.md)

## Feature status

Legend: ✅ implemented and verified · 🚧 partial · ⏳ not implemented · ❌ out of scope

| Feature | Status | Notes |
|---|---|---|
| **Landing page** (`/` → `/app`) | ✅ | Scroll-driven camera over a **canned** scene: Sun, CME cone, 6 synthetic orbits. No API calls — it survives the backend being down |
| **Time Machine** (scrub, play/pause, 5 speeds) | ✅ | Clock is always explicit UTC; satellites propagate **in the browser** (Web Worker) |
| **3D globe** (CesiumJS) | ✅ | NASA GIBS imagery, no token needed |
| **3D CME cones** | ✅ | Traveling cone Sun→Earth with **compressed distance scale** (chip `1 AU ≈ 20,000 km`) |
| **Visible uncertainty** (soft cone + arrival band) | ✅ | 5 rings decreasing opacity + min/max arrival band + impact ring ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)) |
| **Independent drag / SEP risk layers** | ✅ | Probabilistic, never deterministic ([ADR-0003](docs/architecture/decisions/0003-risk-model.md)) |
| **Divulgative / Investigation modes** | ✅ | The client declares its mode via `X-Research-Mode` |
| **Earth-directed derived** (no flag) | ✅ | Cone geometry; `GST→CME` causality respected |
| **SEP nulls not imputed** | ✅ | `proton_data_quality` separates `valid` from `null` |
| **FastAPI** (9 endpoints) | ✅ | See [docs/api](docs/api/overview.md) |
| **TLE traceability ±7 days** | ✅ | Exposed in research mode; only the Starlink scope (`gp_history_starlink`) is on disk, not the full catalogue |
| **Per-satellite risk** | ✅ | Returns per-satellite layers for the objects in `gp_history_starlink` |
| **Redis** | ✅ | Caches the risk endpoint, degrades to a no-op |
| **Docker Compose + deploy guide** | ✅ | [docs/ops/deployment.md](docs/ops/deployment.md) |
| **SGP4 propagation** | ✅ | TLE → inertial → WGS-84 subpoint at instant `t` (GMST rotation); checked against an external published position (~0.0003°) |
| **Celestrak / "Now" mode** | ⏳ | No real-time TLE source |
| **LEO/MEO/GEO filter** | ⏳ | Not implemented |
| **"Go to now" / "Go to event"** | ⏳ | Not implemented |

### Why it is listed this way

This README used to promise SGP4, Celestrak and an orbital filter before any
of them existed. Marking the real state is more useful than promising: what is
🚧 depends on one pending download (the full Space-Track catalogue), and what
is ⏳ is work that has not been done yet.

## Feature details

- **Landing page**: `/` serves a marketing page whose hero is a Cesium scene
  driven by scroll — the camera flies from the Sun, through the travelling CME
  cone, down into LEO, and back out, with one CTA into the app at `/app`. The
  scene is **canned**: six synthetic circular orbits (analytic, no TLE
  redistribution) and one hardcoded Earth-directed CME, built with the same
  `geometry.ts` helpers the app uses, so it renders in the same compressed
  space and carries the same `1 AU ≈ 20.000 km` chip. It makes **no API calls**.
  Copy lives in the DOM, so if WebGL is unavailable the text still reads.
  Under `prefers-reduced-motion` the camera holds a single frame and the impact
  ring stops pulsing.
- **Time Machine**: scrubbing and playback at 1x, 60x, 600x, 3600x and 21600x
  (1x to 6 h/s) over the selected window. Satellite positions are **propagated
  locally** (SGP4 via satellite.js in a Web Worker) from a TLE snapshot
  (≤ 2000 objects; refreshed only when the clock drifts > 12 h), so playback
  and scrubbing never hit the network per frame. If the snapshot fails, the
  client falls back to server-side `/positions`.
- **3D CME cones**: the front travels Sun→Earth along the cone axis. Distance
  is **compressed**: `1 AU` is drawn as `20,000 km` (`VISUAL_AU_M`), with the
  Sun at `−K·axis` and Earth at the origin, and the chip `1 AU ≈ 20.000 km`
  stays visible whenever cones are shown
  ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)). Each CME is
  5 rings at the front with decreasing opacity (the edge stays soft), a
  translucent **band** between the fast and slow fronts (arrival uncertainty
  ±40 %), and a pulsing **impact ring** when the front crosses 1 AU.
- **Historical TLE**: nearest TLE to instant `t` within **±7 days** per NORAD id
  ([ADR-0004](docs/architecture/decisions/0004-tle-historical.md)), exposing
  `tle_source`, `tle_epoch` and `delta_days_to_tle`.
- **SGP4 propagation**: `GET /api/satellites/positions?at=…` runs SGP4 on that
  TLE, rotates the inertial coordinates to Earth-fixed with GMST and converts
  to WGS-84. Objects SGP4 rejects (decayed) answer `propagated=false` with an
  `error`, and the globe skips them instead of breaking the render.
- **Independent risk layers**: **orbital risk (drag)** (delayed) and **radiation
  alert (SEP)** (immediate), with separate colour scales.
- **Uncertainty honesty**: arrival window min–max always shown, and the
  compressed-distance scale is declared on screen whenever the cone renders
  ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md)).
- **No `isEarthDirected` assumption**: derived from cone geometry (DONKI).
- **SEP nulls**: ~44.6% null. **Not interpolated**; `proton_data_quality` is
  reported and an alert only fires on valid data.

## Causal chain (summary)

1. **CME** (DONKI) → interplanetary propagation (arrival window with uncertainty)
2. **IMF interaction** (OMNI `BZ_GSM_min` < 0 favours reconnection)
3. **Geomagnetic storm** (OMNI `SYM-H ↓`, `AE_INDEX ↑`)

- **Path A (orbital – drag)**: thermosphere heating → density ↑ → drag ↑ →
  decay/reentry (**delayed**, hours–days). Indirectly visible through TLEs.
- **Path B (electronic – SEP)**: energetic particles → possible upsets/radiation
  (**immediate**, minutes–hours). **Not visible in TLEs**; qualitative alert only.

See the [full causal chain](docs/physics/causal-chain.md).

## Stack

| Component | Technology | Notes |
|---|---|---|
| **Frontend** | [CesiumJS](https://cesium.com/platform/cesiumjs/) + [Vite](https://vitejs.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Tailwind CSS](https://tailwindcss.com/) | Time Machine, 3D globe, custom timer; dark mission-control UI (Geist / Geist Mono, Phosphor icons, self-hosted) |
| **Globe imagery** | [NASA EOSDIS GIBS](https://earthdata.nasa.gov/gibs) | BlueMarble, public imagery with **no token** (unlike Cesium ion) |
| **Backend** | [FastAPI](https://fastapi.tiangolo.com/) + [APScheduler](https://apscheduler.readthedocs.io/) + [Redis](https://redis.io/) + [Pydantic](https://docs.pydantic.dev/) | 9 endpoints, scheduled ingest |
| **Physics core** | `packages/core/` (Python) | Pure logic, no I/O. Testable (cone, propagation, uncertainty, risk) |
| **Data access** | `packages/data-access/` | Deterministic Redis cache |
| **Data** | Parquet partitioned by year (`year=YYYY/`) | OMNI/DONKI/gp_history/gunter under `data/` |

## Quickstart

### Requirements

- Python 3.11+ (the code uses `datetime.UTC`)
- Node.js 20+
- Redis (optional)
- `data/` reachable

### Setup

```bash
git clone <repo> && cd cme-sentinel
python -m venv .venv && source .venv/bin/activate

pip install -e ".[dev]" -e packages/core -e packages/data-access -e packages/schemas

cp .env.example .env          # NASA_API_KEY; SPACE_TRACK_* for the orbital catalogue
cd apps/web && npm install && cd ../..

# API
.venv/bin/uvicorn apps.api.main:app --reload --port 8000

# Web (another terminal)
cd apps/web && npm run dev
```

| Service | URL |
|---|---|
| Web | http://127.0.0.1:5173/ |
| API + docs | http://127.0.0.1:8000/docs |
| Source status | http://127.0.0.1:8000/api/meta/sources |

### Tests

```bash
.venv/bin/python -m pytest              # 168 tests, no network
cd apps/web && npx vitest run           # 96 pure-logic tests
```

A few tests `skip` when the orbital catalogue is not downloaded.

## Data

| Source | Use | Notes |
|---|---|---|
| **[DONKI (NASA CCMC)](https://ccmc.gsfc.nasa.gov/tools/DONKI/)** | CMEs, CMEAnalysis, GST, SEP | Cone geometry. **No `isEarthDirected`** (derived). **GST→CME causality**. |
| **[OMNI HAPI (NASA GSFC SPDF)](https://cdaweb.gsfc.nasa.gov/hapi/)** | SYM-H, BZ_GSM, AE, 10/30/60 MeV protons | Hourly. Uses **SYM-H** (not Dst). **BZ_GSM_min** is the one that matters. Protons ~44.6% null. |
| **[Space-Track gp_history](https://www.space-track.org/)** | Historical TLEs | Downloaded **filtered by designator** for Starlink; the full catalogue is ~12 GB. |
| **[Gunter's Space Page](https://space.skyrocket.de/)** | Narrative context (optional) | Attribution required (below). |

See [Data overview](docs/data/overview.md) and [canonical gotchas](docs/data/gotchas.md).

## Documentation

- **[Full map](docs/README.md)** – navigable index with a suggested reading order
- **[Operations](docs/ops/deployment.md)** – Docker Compose, Render, Railway, Fly.io, troubleshooting
- **[Physics](docs/physics/)** – causal chain, geomagnetism, CME propagation, SEP, orbital decay
- **[Data](docs/data/)** – OMNI/DONKI/gp_history/Gunter + [canonical gotchas](docs/data/gotchas.md)
- **[Architecture](docs/architecture/)** – overview, data flow, ADRs (0001–0005)
- **[API](docs/api/overview.md)** – endpoints, traceability, chunked ranges
- **[Guides](docs/guides/)** – developer / user
- **[Glossary](docs/glossary.md)** – unified terminology
- **[Roadmap](docs/ROADMAP.md)** – live GitHub milestones and issues

## Principles

- **Uncertainty honesty** – always visible (min–max window, soft cone edge) ([ADR-0005](docs/architecture/decisions/0005-uncertainty.md))
- **Probabilistic, never deterministic** – no exact percentages, qualitative labels
- **Path separation** – drag (delayed) vs SEP (immediate), independent scales ([ADR-0003](docs/architecture/decisions/0003-risk-model.md))
- **Scientific reproducibility** – same `time` + context → same result
- **Traceability** – `tle_source`, `tle_epoch`, `delta_days_to_tle`, sources
- **Gotcha-aware** – see the [canonical compendium](docs/data/gotchas.md)
- **Docs-first** – decisions live in [ADRs](docs/architecture/decisions/README.md)

## Citations

- **TLEs/orbits**: `USSPACECOM/18 SDS`. Derived data must cite `USSPACECOM/18 SDS`.
- **OMNI**: NASA Goddard Space Flight Center (GSFC), Space Physics Data Facility.
- **DONKI**: NASA Community Coordinated Modeling Center (CCMC).
- **NASA GIBS imagery**: NASA EOSDIS Global Imagery Browse Services.
- **Gunter's Space Page**: © Gunter Dirk Krebs 1996–2026, [space.skyrocket.de](https://space.skyrocket.de). That site declares `noai`; derivatives must keep the attribution. **Do not use to train AI.**
- **ESA Anomaly Dataset**: time axis **anonymised** → **never** align causally with DONKI/OMNI.

## Project status

- **Phases 0–6 complete**: root docs, CI/CD, scaffolding, physics core, data access, API, frontend
- **Phase 7 partial**: gotchas verified end-to-end; event regressions still need the orbital catalogue
- **Phase 8 partial**: deploy stack and guide written; untested because Docker is not installed here
- **Main blocker**: downloading `gp_history`. It is what enables per-satellite
  risk, the project's central result
- **Notebooks**: `01_validate_and_explore.ipynb` is **broken** (needs the orbital
  catalogue). `02_gunter_tabular.ipynb` and `03_omni_donki_explore.ipynb` **have been run**

## License

MIT. See `LICENSE`.
