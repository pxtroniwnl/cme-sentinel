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
                                                                   + SEP v2 risk level per CME (sep.py)
           │                              │                                │
           └──────────────────────────────┼────────────────────────────────┘
                                          ▼
                 frontend/ (Vite + React + CesiumJS): landing page + 3D viewer
                 SGP4 propagation runs in a Web Worker (satellite.js)

  backend/src/sentinel/sep_v2.json, sep_flare_v1.json, sep_flare_loc_v1.json
                                          │
  GitHub Actions (daily, shadow.yml) ──▶ sep.py + hazard.py: DONKI first analysis and
                                          flares, SWPC Kp, F10.7, X-ray flares, GOES
                                          electrons/protons
                                          │
                                          ▼
                              branch shadow-log: predictions, observations,
                              outcomes and metrics (JSONL); never shown on the site
```

- **The browser never calls NASA or NOAA directly.** Everything goes through the backend, either as a static artifact or as a cached function.
- **Fast data** (space weather, CMEs) comes from serverless functions that call the source on demand. The CDN caches the responses, so each source is queried at most a few times an hour no matter how many visitors there are.
- **Slow data** (the satellite catalog, about 17k objects) is generated during the build. A daily Vercel cron calls `api/refresh.py`, which fires a deploy hook and rebuilds the catalog. If CelesTrak is down or rate-limits the build, it reuses the catalog already published in production; the catalog freshness badge then shows its real age.
- **Curated cases** (Gannon 2024, Starlink 2022 and others) are fetched once from DONKI with `python -m sentinel cases --out backend/data/cases.json`, committed, and copied into `frontend/public/data/` at build time.
- **Freshness is visible.** Every source reports `ok`, `fetched_at` and `latest_sample`, and the UI marks stale data instead of calling it "live".
- **Shadow mode.** A daily GitHub Actions job (`.github/workflows/shadow.yml`) logs predictions of the exported models in pure Python (parity with scikit-learn is tested): SEP v2 for every new CME (`sep-v2-rt`, calibrated probability) and both passes of the flare-triggered early warning (`sep-flare-v1` for every M1+ flare in the SWPC feed, `sep-flare-v1-loc` once DONKI locates it). `hazard.py` archives the observed SWPC conditions and scores each prediction against a 24 h proton outcome once its window closes, and `metrics.json` flags calibration drift. Everything is appended to the `shadow-log` branch. The old v1 hazard model was retired in December 2026.
- **SEP risk on the site.** `sep.py` evaluates the SEP v2 logistic model (exported from `ml/` to `backend/src/sentinel/sep_v2.json`, inside the package because Vercel excludes `backend/data/` from functions). `api/cme.py` also fetches DONKI flares and adds `sep_risk` (`low`, `medium` or `high`, never a percentage) to each CME, computed from its first DONKI analysis. If the flare source fails, `sep_risk` is `null`. It is a ranking after the CME is analysed, not an early warning: the first analysis usually arrives after the proton event has started (see `notebooks/10_informe_final.md`).
- **3D models.** Every object has a glTF model. Well-known satellites (ISS, Hubble, Terra, Aqua, Landsat, GOES and others) use public-domain NASA models; the rest use a family archetype (Starlink, OneWeb, GNSS, Iridium, CubeSat, GEO comsat, rocket body, debris), chosen by NORAD ID, name, type and regime (`src/globe/models.ts`). Selecting an object enters inspection mode: the camera tracks the model along its real SGP4 orbit, oriented by its velocity, and it can be rotated and zoomed. A custom shader tints the body with the regime color through a `_TINT` vertex attribute, while solar arrays and antennas keep their material. `/visor?sat=<NORAD>` opens a satellite directly. The models are built by `frontend/scripts/models/build-models.mjs` (glTF Transform + meshopt); sources and licenses are in `frontend/public/models/CREDITS.md`.
- **Science rules:**
  - Estimated risk and measured effect are never mixed.
  - Satellite positions far from today are propagated from current TLEs and labelled *approximate*.
  - The ESA Anomaly Dataset is never aligned causally with solar events, because its time axis is anonymized.

## Repository layout

```
api/            Vercel function entry points (thin: they only import backend/).
                Vercel requires Python functions to live in a root-level api/.
backend/        Python package `sentinel` (src layout, stdlib only at runtime)
  src/sentinel/ catalog, orbital regime, space weather, DONKI CMEs, curated cases,
                shadow observation and scoring (hazard.py), SEP v2 risk and flare alert (sep.py,
                sep_v2.json, sep_flare_v1.json, sep_flare_loc_v1.json), CLI
  data/         cases.json: curated CME cases, committed so they work when DONKI is down
  data/models/  legacy model files from the first prototype (unused)
  tests/        pytest suite with recorded fixtures
frontend/       Vite + React + TypeScript + CesiumJS
  src/globe/    Cesium viewer, satellite layer, CME rendering, 3D models,
                orbit tint shader, inspection mode
  src/orbits/   SGP4 Web Workers (positions; 24 h fleet exposure)
  src/lib/      exposure, drag and fleet-risk models (pure, tested)
  src/ui/       panels, cards, time controls; each CME card lists the
                satellites exposed to it by zone and risk level
  src/i18n/     Spanish / English
  public/       textures, fonts, icons, 3D models (models/, see CREDITS.md)
  scripts/models/ glTF pipeline: NASA models + procedural archetypes
ml/             modelling package `cmeimpact` (own uv environment, not deployed)
  src/cmeimpact/ ingestion (DONKI, OMNI, GOES electrons and protons, NOAA SEP list),
                NOAA daily event reports, SEP event detection and CME attribution,
                flare-triggered alert (flare_alert.py), model export (export.py)
  data/         raw/ and processed/ are local only (git-ignored); external/ holds NCEI anomaly files
notebooks/      SEP v2 research notebooks 01-09 (ingestion, SEP label, dataset, EDA, baselines, model,
                interpretation, orbital exposure, anomaly validation), 11 production check vs SWPC,
                12 flare-triggered early warning,
                and 10_informe_final.md, in Spanish
docs/           architecture, data sources, science and techniques, decision log, todos (start at docs/README.md)
.github/        workflows: ci.yml (tests and build), shadow.yml (daily shadow mode),
                retrain.yml (monthly retrain that opens a pull request)
vercel.json     build, functions, cron and headers
```

## Running locally

Requirements: Python 3.12+ with [uv](https://docs.astral.sh/uv/), and Node 22+.

```bash
cd backend && uv run pytest
PYTHONPATH=backend/src python3 -m sentinel catalog --out frontend/public/data
PYTHONPATH=backend/src python3 -m sentinel hazard predict --log shadow/predictions.jsonl

cd frontend && npm ci && npm run dev
npx vitest run
```

For the modelling work:

```bash
cd ml && uv run pytest
uv run python -m cmeimpact.pipeline                   # download missing raw data, run notebooks 01-09
uv run python -m cmeimpact.pipeline 06_modelo         # re-run selected notebooks only
```

For the API functions, run `npx vercel dev` from the repository root. The Vite dev server proxies `/api` to it on port 3000.

## Deployment

The site deploys to Vercel on the Hobby plan. A push to `main` deploys to production, and every other branch gets a preview. The project needs two environment variables:

- `CRON_SECRET`: Vercel sends it as a bearer token on the daily cron call.
- `DEPLOY_HOOK_URL`: the deploy hook that rebuilds the catalog.

`NASA_API_KEY` is optional: `api/cme.py` uses it only when the primary DONKI endpoint fails and it falls back to `api.nasa.gov` (otherwise `DEMO_KEY`).

GitHub Actions runs the tests and the build (`ci.yml`) and the daily shadow mode (`shadow.yml`). The shadow job needs no new secrets: it pushes to `shadow-log` with the built-in `GITHUB_TOKEN`, and uses the `NASA_API_KEY` repository secret only if it exists.

## License

See [LICENSE](LICENSE).
