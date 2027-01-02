<p align="center">
  <img src="frontend/public/favicon.svg" alt="CME Sentinel logo" width="96" height="96">
</p>

<h1 align="center">CME Sentinel</h1>

<p align="center">
  <strong>A live 3D viewer of solar storms and the satellites they put at risk.</strong><br>
  <a href="https://cme-sentinel.vercel.app">Live site</a> ·
  <a href="https://cme-sentinel.vercel.app/visor">3D viewer</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="docs/models.md">Models</a> ·
  <a href="notebooks/10_informe_final.md">Model report (ES)</a>
</p>

---

## What it is

The Sun regularly throws out **coronal mass ejections (CMEs)**, billion-tonne clouds of magnetized plasma, and **flares**, bursts of X-rays. Some of them hurt satellites in two ways:

| Path | What happens | When | What CME Sentinel shows |
|---|---|---|---|
| **Radiation** | Solar energetic protons hit electronics and cause bit flips (SEUs) or permanent damage | minutes to hours | Proton-event risk per CME, an early alert per flare, and which satellites are outside Earth's magnetic shield |
| **Drag** | A geomagnetic storm heats and inflates the upper atmosphere, so low satellites slow down and sink | hours to days | Storm level (NOAA G) and how much denser the air gets at each satellite's height |

CME Sentinel puts all of it on one globe: about **17,000 active satellites** moving in real time, the latest CMEs and flares, the current space weather, and six famous storms you can replay, such as Gannon 2024 and the 38 lost Starlinks of 2022.

It is built for the curious public. Every number carries a tag saying where it comes from: a measurement, an official NOAA rule, a NASA analyst, or one of our models. Models show **risk levels**, never "this satellite will fail".

## What you can do

- **See the state right now.**
  - The "Now" card explains in plain language whether there is a storm, a radiation event or a CME on its way.
  - It also shows the NOAA G and S scales, drag and radiation risk, and an early flare alert when one is active.
- **Explore CMEs.**
  - Pick any CME since 2010 to see its speed, direction, estimated arrival and **proton-event risk** (low, medium or high).
  - Its card also lists the **satellites it would expose**, grouped by zone, each with its risk.
- **Open any satellite.** Search by name, COSPAR or NORAD ID, or click it on the globe. Its card shows:
  - its 3D model on its real orbit;
  - how much of the day it spends outside the magnetic shield;
  - how much drag the current storm adds;
  - its risk level.
- **Replay history.** Use the time controls and six curated cases (`/visor?caso=gannon-2024`); deep links open a satellite directly (`/visor?sat=25544`).

## How it works

```mermaid
flowchart LR
  CT[CelesTrak<br/>satellite catalog] -->|daily build| WEB
  SWPC[NOAA SWPC<br/>wind · Kp · protons · X-rays] --> F1[/api/spaceweather/]
  DONKI[NASA DONKI<br/>CMEs · flares · storms] --> F2[/api/cme/]
  DONKI --> F1
  F1 & F2 --> WEB[Browser<br/>React + CesiumJS]
  WEB --> SGP4[SGP4 worker<br/>17k orbits]
  WEB --> EXP[Exposure worker<br/>magnetic shield]
  GH[GitHub Actions] -->|daily| SHADOW[(shadow-log<br/>predictions vs reality)]
  GH -->|monthly| PR[Retrain PR]
```

1. **Data.** The build downloads the active-satellite catalog from CelesTrak. Two small Python functions on Vercel proxy NOAA SWPC and NASA DONKI, and the CDN caches them (5 min and 30 min). The browser never calls those services directly. → [data sources](docs/data-sources.md)
2. **Models.** Each CME is scored by **SEP v2**, a logistic regression trained on 2010–2022 that predicts a solar proton event within 24 h. Each large flare is scored by a **two-pass early alert**. The browser then turns those levels into risk per satellite with a **tilted-dipole magnetic shield**, a **storm cutoff by Kp** and a **drag table computed with NRLMSIS 2.1**. → [models: what, why and why not the alternatives](docs/models.md)
3. **Honesty.**
   - The models are tested against climatology, simple rules, the previous model and NOAA's own forecast, on years after the training data (2010–2022). Those test years were reused across several studies, and the internal calibration was fitted on 2023–2024, so the real confirmation is the 2027 shadow log.
   - Anything that did not beat its baseline was not shipped, and that is documented.
   - Live predictions are logged every day and scored once the outcome is known. → [decision log](docs/decisions.md)

**SEP v2 in numbers** (test 2023 → July 2026, 38 proton events):

| | SEP v2 | NOAA SWPC forecast | Speed-only rule |
|---|---|---|---|
| Skill (TSS) | **0.71** (0.81 with DONKI attribution) | — | 0.69 |
| MCC | **0.31** | 0.18 | 0.15 |
| False alarms per year | **57** | 170 | 256 |

How to read it:
- TSS is from the real-time variant on the web; MCC and false alarms come from the production check (notebook 11), which compared the offline v2 with SWPC's forecast issued after the CME.
- **The TSS is not clearly better than the speed-only rule:** with 38 events the difference is within the uncertainty. The clear gain is far fewer false alarms.
- **The SWPC comparison is not like for like:** SWPC forecasts "a proton event on this day", v2 "an event from this CME", and the test uses v2's definition. On ROC-AUC the two tie.
- **It is not an early warning:** DONKI's analysis arrives after most events have started, so only **9 of 38** are flagged before onset (median 2 h ahead).

The early flare alert warns **23 of 39** events before they start (median 3.6 h ahead), with 56 false alarms per year that stay up and about 23 more that the second pass withdraws. What the models do **not** claim is listed in [Honest limits](docs/science-and-techniques.md#honest-limits).

## Documentation

| Doc | Read it to learn |
|---|---|
| [docs/README.md](docs/README.md) | Where to start |
| [docs/architecture.md](docs/architecture.md) | How the pieces fit: deploy, API, build, scheduled jobs, data, frontend (with diagrams and changelog) |
| [docs/models.md](docs/models.md) | Every model: what it does, why it is used, why not the alternatives, how it was validated |
| [docs/science-and-techniques.md](docs/science-and-techniques.md) | Every constant and formula, and where **every number on screen** comes from |
| [docs/data-sources.md](docs/data-sources.md) | Every external source, its limits and its failure behaviour |
| [docs/decisions.md](docs/decisions.md) | Why things are the way they are: each notebook and each decision, with results |
| [ml/README.md](ml/README.md) | Reproducing the models |

## Repository layout

```
api/          Vercel Python functions (thin wrappers around backend/)
backend/      package `sentinel`, stdlib only: catalog, space weather, DONKI,
              SEP models (sep.py + *.json), shadow mode (hazard.py), CLI
frontend/     Vite + React + TypeScript + CesiumJS: landing page and 3D viewer
  src/globe/  Cesium scene, satellites, CMEs, aurora, quality governor
  src/lib/    exposure, drag, fleet risk, status (pure, tested)
  src/ui/     now card, CME card, satellite card, filters, time controls
ml/           package `cmeimpact` (own uv env, not deployed): data, label, models, export, retrain
notebooks/    research notebooks 01–14 and the final report (Spanish)
docs/         living documentation (English)
scripts/      vercel-build.sh
.github/      ci.yml, shadow.yml (daily), retrain.yml (monthly)
```

## Run it locally

Requirements: Python 3.12+ with [uv](https://docs.astral.sh/uv/), and Node 22+.

```bash
# frontend + API functions together (Vite serves both)
cd frontend && npm ci && npm run dev:api

# tests
cd backend && uv run pytest
cd frontend && npx vitest run
cd ml && uv run pytest

# rebuild the satellite catalog by hand
PYTHONPATH=backend/src python3 -m sentinel catalog --out frontend/public/data

# reproduce the models: download missing data and run the notebooks
cd ml && uv run python -m cmeimpact.pipeline
```

## Deploy

Vercel (Hobby). Every PR gets a preview, and `main` deploys to production. The build runs `scripts/vercel-build.sh`. A daily cron rebuilds with a fresh catalog; if CelesTrak refuses, the build reuses the published one.

| Variable | Required | Purpose |
|---|---|---|
| `CRON_SECRET` | yes | Protects `/api/refresh` |
| `DEPLOY_HOOK_URL` | yes | Rebuild triggered by the daily cron |
| `NASA_API_KEY` | no | DONKI fallback through api.nasa.gov |

Details in [docs/architecture.md §2](docs/architecture.md#2-deploy).

## Contributing

Read [AGENTS.md](AGENTS.md) first.
- Small Conventional Commits on a branch, with a PR to `main`.
- Tests pass, and the real app is checked for behaviour changes.
- **Code is not done until the docs describe it.** Every model added or changed updates [docs/models.md](docs/models.md) in the same PR, and every decision gets an entry in [docs/decisions.md](docs/decisions.md).

## License

See [LICENSE](LICENSE). 3D model sources and licenses: [frontend/public/models/CREDITS.md](frontend/public/models/CREDITS.md).
