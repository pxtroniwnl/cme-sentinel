# CME Sentinel

A public 3D viewer for the Sun–Earth chain: the **coronal mass ejections (CMEs)** that leave the Sun, the geomagnetic storms they cause, and the satellites they put at risk.

Live: https://cme-sentinel.vercel.app

## The problem

Every so often the Sun throws out a **coronal mass ejection**, a huge cloud of magnetized plasma that travels through interplanetary space. If it is aimed at Earth, it hits the magnetosphere and can set off a **geomagnetic storm**, which changes the space environment where satellites fly.

A CME can affect a satellite in two ways:

1. **Orbital path.** The storm heats the thermosphere, so the air expands and gets denser at satellite altitudes. Denser air means more **drag**. Drag slows the satellite, lowers its orbit and, in extreme cases, makes it re-enter. This effect is **delayed**: it shows up hours or days later.
2. **Electronic path.** Energetic particles from the CME and from **solar energetic particle (SEP)** events can pass through a satellite's electronics. They cause transient faults or permanent damage. This effect is **immediate** (minutes to hours) and leaves no trace in the orbit.

The research question is whether historical data can show that CMEs really affect satellites through these two paths. If they do, the next question is whether the risk to a specific satellite can be anticipated.

## Architecture

```
  CelesTrak (GP + SATCAT)     NOAA SWPC (wind, IMF, Kp, protons)     NASA DONKI (CMEs)
           │                              │                                │
           ▼                              ▼                                ▼
  ┌──────────────────────────── backend/ (Python package `sentinel`, stdlib only) ──────┐
  │  catalog.py  orbit.py         spaceweather.py                     donki.py          │
  └────────┬──────────────────────────────┬────────────────────────────────┬────────────┘
           │ at build time                │ on request                     │ on request
           ▼                              ▼                                ▼
   frontend/public/data/         api/spaceweather.py               api/cme.py
   catalog.json (static)         (Vercel function, CDN 5 min)      (Vercel function, CDN 30 min)
           │                              │                                │
           └──────────────────────────────┼────────────────────────────────┘
                                          ▼
                 frontend/ (Vite + React + CesiumJS): landing page + 3D viewer
                 SGP4 propagation runs in a Web Worker (satellite.js)
```

- **The browser never calls NASA or NOAA directly.** Everything goes through the backend, either as a static artifact or as a cached function.
- **Fast data** (space weather, CMEs) comes from serverless functions that call the source on demand. The CDN caches the responses, so each source is queried at most a few times an hour no matter how many visitors there are.
- **Slow data** (the satellite catalog, about 17k objects) is generated during the build. A daily Vercel cron calls `api/refresh.py`, which fires a deploy hook and rebuilds the catalog. If CelesTrak is down, the build fails and the previous deployment keeps serving.
- **Curated cases** (Gannon 2024, Starlink 2022 and others) are fetched once from DONKI with `python -m sentinel cases --out backend/data/cases.json`, committed, and copied into `frontend/public/data/` at build time.
- **Freshness is visible.** Every source reports `ok`, `fetched_at` and `latest_sample`, and the UI marks stale data instead of calling it "live".
- **Science rules:**
  - Estimated risk and measured effect are never mixed.
  - Satellite positions far from today are propagated from current TLEs and labelled *approximate*.
  - The ESA Anomaly Dataset is never aligned causally with solar events, because its time axis is anonymized.

## Repository layout

```
api/            Vercel function entry points (thin: they only import backend/).
                Vercel requires Python functions to live in a root-level api/.
backend/        Python package `sentinel` (src layout, stdlib only at runtime)
  src/sentinel/ catalog, orbital regime, space weather, DONKI CMEs, curated cases, CLI
  data/         cases.json: curated CME cases, committed so they work when DONKI is down
  tests/        pytest suite with recorded fixtures
frontend/       Vite + React + TypeScript + CesiumJS
  src/globe/    Cesium viewer, satellite layer, CME rendering
  src/orbits/   SGP4 Web Worker
  src/ui/       panels, cards, time controls
  src/i18n/     Spanish / English
  public/       textures, fonts, icons
docs/           design spec and implementation plans
notebooks/      earlier exploration and validation, kept for reference
vercel.json     build, functions, cron and headers
```

## Running locally

Requirements: Python 3.12+ with [uv](https://docs.astral.sh/uv/), and Node 22+.

```bash
cd backend && uv run pytest
PYTHONPATH=backend/src python3 -m sentinel catalog --out frontend/public/data

cd frontend && npm ci && npm run dev
npx vitest run
```

For the API functions, run `npx vercel dev` from the repository root. The Vite dev server proxies `/api` to it on port 3000.

## Deployment

The site deploys to Vercel on the Hobby plan. A push to `main` deploys to production, and every other branch gets a preview. The project needs two environment variables:

- `CRON_SECRET`: Vercel sends it as a bearer token on the daily cron call.
- `DEPLOY_HOOK_URL`: the deploy hook that rebuilds the catalog.

`NASA_API_KEY` is optional: `api/cme.py` uses it only when the primary DONKI endpoint fails and it falls back to `api.nasa.gov` (otherwise `DEMO_KEY`).

GitHub Actions only runs the tests and the build.

## License

See [LICENSE](LICENSE).
