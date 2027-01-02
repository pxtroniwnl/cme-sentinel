# Architecture

How CME Sentinel is built, deployed and kept running. Constants and formulas live in [science-and-techniques.md](science-and-techniques.md); external services in [data-sources.md](data-sources.md).

## 1. Overview

```mermaid
flowchart LR
  subgraph External
    CT[CelesTrak GP + SATCAT]
    DK[NASA DONKI<br/>CME · FLR · GST]
    SW[NOAA SWPC<br/>wind · mag · Kp · protons · X-ray]
  end
  subgraph Vercel
    B[Build<br/>scripts/vercel-build.sh]
    S[Static site<br/>frontend/dist]
    F1[/api/spaceweather/]
    F2[/api/cme/]
    F3[/api/refresh/]
  end
  subgraph Browser
    UI[React UI]
    W1[SGP4 worker]
    W2[Fleet exposure worker]
    G[Cesium globe]
  end
  subgraph GitHub Actions
    SH[shadow.yml daily]
    RT[retrain.yml monthly]
    CI[ci.yml]
  end
  CT --> B --> S --> UI
  SW --> F1 --> UI
  DK --> F2 --> UI
  DK --> F1
  UI --> W1 --> G
  UI --> W2 --> UI
  F3 -- deploy hook --> B
  SW --> SH
  DK --> SH
  RT -- tests, then PR with new models --> HR[Human review]
```

| Part | Where | Runtime |
|---|---|---|
| Frontend (landing + 3D viewer) | `frontend/` | Vite + React + TypeScript + CesiumJS, static |
| API functions | `api/*.py` (thin) → `backend/src/sentinel/` | Vercel Python functions, **stdlib only** |
| Shadow mode and CLI | `backend/src/sentinel/__main__.py`, `hazard.py` | GitHub Actions, `uv` |
| Modelling | `ml/` (`cmeimpact`) + `notebooks/` | Local / GitHub Actions, `uv`, not deployed |

External services: CelesTrak, NASA DONKI (CCMC with an api.nasa.gov fallback), NOAA SWPC; for ML only, NOAA NCEI/NGDC GOES archives, OMNI and DaRUS. See [data-sources.md](data-sources.md).

## 2. Deploy

- **Platform:** one Vercel project (`cme-sentinel`, team `alejandropatronm-6871s-projects`, Hobby plan). Git integration: every PR gets a preview deployment and every merge to `main` deploys to production.
- **`vercel.json`:**
  - `buildCommand: "sh scripts/vercel-build.sh"`. Vercel rejects build commands longer than 256 characters, which is why the steps live in a script;
  - `outputDirectory: frontend/dist`;
  - rewrites `/visor` and `/visor/*` → `/index.html` (SPA);
  - Python functions `api/*.py` with `maxDuration: 30` and `excludeFiles` for `frontend/`, `docs/`, `backend/tests/` and `backend/data/`;
  - cron `0 6 * * *` → `/api/refresh`;
  - `Cache-Control: public, max-age=3600` on `/data/catalog.json`.
- **Environment variables** (Vercel project settings, never committed):

| Variable | Used by | Purpose |
|---|---|---|
| `CRON_SECRET` | `api/refresh.py` | Bearer token Vercel cron sends; anything else gets 401 |
| `DEPLOY_HOOK_URL` | `api/refresh.py` | Vercel deploy hook; a POST rebuilds production (fresh catalog) |
| `NASA_API_KEY` | `build.py`, `hazard.py` | api.nasa.gov DONKI fallback; defaults to `DEMO_KEY` |

- **Quick start (local):** `cd frontend && npm ci && npm run dev:api`. This serves the frontend and the Python functions together; port 5173, or pass `-- --port N`.
  - Backend tests: `cd backend && uv run pytest`.
  - ML: `cd ml && uv run pytest`.

## 3. API endpoints

All return JSON; timestamps are ISO-8601 UTC.

| Endpoint | Params | Status | Cache | Payload |
|---|---|---|---|---|
| `GET /api/spaceweather` | none | 200 | `public, s-maxage=300, stale-while-revalidate=600` | `series` (wind, kp, protons10), `latest`, `status` (`g`, `s`, `storm`, `sep`), `flare_alert` (or `null`), `sources` (`swpc_wind`, `swpc_mag`, `swpc_kp`, `swpc_protons`, `swpc_xray`: each `ok`, `fetched_at`, `latest_sample`, `error`), `generated_at` |
| `GET /api/cme` | `start`, `end` (YYYY-MM-DD; default the last 30 days, max window 31 days, not before 2010-01-01) | 200; 400 on a bad window | 200: `public, s-maxage=1800, stale-while-revalidate=3600` when DONKI CME and GST are OK, otherwise `s-maxage=60`; 400: `no-store` | `cmes[]` (id, start, lat, lon, half_angle, speed, earth_directed, earth_arrival, linked, `sep_risk` {level, p, model}), `storms[]` (id, start, kp_max, linked), `source`, `storms_source`, `flares_source`, `start`, `end` |
| `GET /api/refresh` | header `Authorization: Bearer $CRON_SECRET` | 200 `{triggered: true}`; 401; 502 if the hook fails | `no-store` | |

- A source that fails never breaks a response: its `sources[...]`/`*_source` entry carries `ok: false` and `error`, and the data is empty.
- `/api/spaceweather` fetches its feeds in parallel (6 s timeout each). The slowest path, X-rays and then DONKI FLR with its fallback, is about 18 s, inside the 30 s `maxDuration`.
- `flare_alert: null` means "no alert" only when `sources.swpc_xray.ok` is true.
- `sep_risk` is `null` when the CME has no first analysis or DONKI FLR is down.
- `sep_risk.p` is the **calibrated** probability; the level comes from the raw one. The UI shows only the level.

## 4. Build pipeline

```mermaid
flowchart TD
  A[sentinel catalog] -->|CelesTrak OK| C[frontend/public/data/catalog.json]
  A -->|CelesTrak fails / 403| R[curl production /data/catalog.json] --> C
  D[backend/data/cases.json<br/>committed] --> E[frontend/public/data/cases.json]
  C --> N[npm ci && npm run build]
  E --> N --> O[frontend/dist]
```

- `sentinel catalog` (`build.write_catalog`) joins CelesTrak GP (OMM JSON, active group) with SATCAT for owner, type and orbit regime.
- **Fallback:** CelesTrak rate-limits repeated downloads (HTTP 403). The script then reuses the catalog already in production, which keeps its original `fetched_at`, so the freshness badge stays honest.
- `cases.json` (six curated historical cases with their CMEs, storms and `sep_risk`) is regenerated with `sentinel cases` and committed. This way the cases work when DONKI is down.

## 5. Scheduled jobs

| Job | When | What |
|---|---|---|
| Vercel cron → `/api/refresh` | daily 06:00 UTC | POSTs the deploy hook → production rebuild with a fresh catalog |
| `.github/workflows/shadow.yml` | daily 06:00 UTC (+ manual) | `sentinel hazard predict` → `observe` → `score` on the `shadow-log` branch |
| `.github/workflows/retrain.yml` | 2nd of each month, 07:00 UTC (+ manual) | `cmeimpact.retrain`, then the backend and ML tests, then opens a PR `chore(ml): monthly retrain YYYY-MM-DD` with the new model JSONs and `retrain_summary.md`. The summary compares the old and new models (TSS, PR-AUC, false alarms) on the periods outside the fit. The tests run inside this job because GitHub does not start `ci.yml` for PRs opened with the workflow token. **Never auto-merges.** Needs the repo setting "Allow GitHub Actions to create and approve pull requests". |
| `.github/workflows/ci.yml` | every PR / push | backend `uv run pytest`; ML `uv run pytest`; frontend `npm ci`, `npm run lint`, `vitest run`, `npm run build` |

```mermaid
sequenceDiagram
  participant A as shadow.yml
  participant D as DONKI / SWPC
  participant L as shadow-log branch
  A->>D: CMEs, flares, Kp, protons, electrons
  A->>L: predictions.jsonl (sep-v2-rt, sep-flare-v1, sep-flare-v1-loc)
  A->>L: observations.jsonl (daily Kp, hourly max >10 MeV, >2 MeV electron fluence)
  A->>L: outcomes.jsonl + metrics.json (scores once the window closes, plus a drift flag)
```

## 6. Data at rest

There is no database. State lives in files:

| Data | Where | Written by | Schema |
|---|---|---|---|
| Active-satellite catalog | `frontend/public/data/catalog.json` (build output, not committed) | `sentinel catalog` | `{generated_at, source, objects[{id, name, cospar, type, owner, regime, perigee_km, apogee_km, omm}]}` |
| Curated cases | `backend/data/cases.json` (committed) | `sentinel cases` | `{generated_at, cases[{id, start, end, focus, title_*, summary_*, cmes[], storms[]}]}` |
| Model coefficients | `backend/src/sentinel/sep_v2.json`, `sep_flare_v1.json`, `sep_flare_loc_v1.json` (committed) | `cmeimpact.export` | `version, trained_on, target, features, mean, scale, coef, intercept, levels{medium, high}`, plus model-specific keys (see science doc) |
| Shadow log | branch `shadow-log`: `predictions.jsonl`, `observations.jsonl`, `outcomes.jsonl`, `metrics.json` | `shadow.yml` | one JSON object per line; `metrics.json` adds `drift` per model |
| ML raw and derived data | `ml/data/` (git-ignored; `raw/` is never modified by hand) | `cmeimpact.download`, notebooks | parquet / CSV |

## 7. ML pipeline

```mermaid
flowchart LR
  R[ml/data/raw<br/>DONKI · GOES · NOAA · OMNI] --> N1[01 ingest] --> N2[02 SEP label] --> N3[03 dataset]
  N3 --> N4[04 EDA] & N5[05 baselines] & N6[06 model] & N7[07 interpretation]
  N6 --> N8[08 orbital exposure] --> N9[09 anomaly validation]
  N6 --> N11[11 production check] & N12[12 flare alert] & N13[13 intensity] & N14[14 attribution + calibration]
  N3 --> X[cmeimpact.export] --> J[backend JSON models]
```

- One command: `cd ml && uv run python -m cmeimpact.pipeline` downloads what is missing and runs the notebooks in order.
- `cmeimpact.export` refits the shipped models on 2010–2022 and writes the three JSONs; `cmeimpact.retrain` wraps download → notebooks 01–03 → export.
- The backend never imports sklearn: it evaluates the logistic models from the JSON with stdlib, and a test checks parity with sklearn.

## 8. Frontend

**Routes:**
- `/` is the landing page;
- `/visor` is the 3D viewer, with optional `?sat=<NORAD id>` (open a satellite) and `?caso=<id>` (open a curated case: `gannon-2024`, `starlink-2022`, `st-patrick-2015`, `sep-2017`, `oct-2024`, `jul-2012`).

```mermaid
flowchart TD
  CAT[/data/catalog.json/] --> APP[App.tsx]
  APP --> W1[propagator.worker<br/>SGP4 every tick] --> SL[SatelliteLayer<br/>points, labels, 3D models]
  SWAPI[/api/spaceweather/] --> NOW[NowCard / NowStatus<br/>now card, flare alert]
  SWAPI --> AUR[aurora ovals by Kp]
  CMEAPI[/api/cme/] & CASES[/data/cases.json/] --> CV[CmeView<br/>CME list, card, time bar]
  CV --> FR[FleetRisk] --> W2[exposure.worker<br/>24 h L-shell profiles, once]
  FR -->|select / highlight| SL
  SL --> SC[SatelliteCard<br/>exposure, drag, risk]
```

| Area | Files |
|---|---|
| Globe | `globe/createViewer.ts` (Cesium setup, 8K textures, quality governor), `satelliteLayer.ts`, `motion.ts` (extrapolation, model ranking), `cmeLayer.ts` (Sun–Earth view), `aurora.ts`, `orbitTrail.ts`, `models.ts` |
| Models in the browser | `lib/exposure.ts`, `lib/drag.ts`, `lib/fleetRisk.ts`, `lib/status.ts`, `lib/helio.ts` |
| Panels | `ui/NowCard.tsx`, `NowStatus.tsx`, `CmeView.tsx`, `FleetRisk.tsx`, `SatelliteCard.tsx`, `FilterPanel.tsx`, `TimeControls.tsx`, `SourceTag.tsx` |
| Provenance | `lib/provenance.ts`: every figure has a `SourceTag` (portal, physics model, statistical model, official rule, curated) |
| Landing | `landing/` |
| i18n | `i18n/es.ts`, `i18n/en.ts` (UI is bilingual; Spanish by default) |

**User journey:**
1. The landing page shows a live strip, a "Code on GitHub" button and a note that the viewer is made for a computer.
2. "Now" card: plain-language status, NOAA G and S scales, drag and radiation risk, early flare alert. It says "calm" only when Kp, protons and DONKI all answered; otherwise the status is "unconfirmed" and says which source is missing. If the API fails it shows "no data", not an endless "loading".
3. CME list for the visible time window.
4. Opening a CME shows its card: speed, direction, arrival, SEP risk, and the satellites exposed by zone. "Show on the globe" colours them by zone; opening a zone shows only that zone.
5. Clicking a satellite opens its card: exposure over 24 h, drag, and risk now or from that CME. On a computer the card takes the place of the left column (status and filters come back when it closes), so the centre stays free for the globe and the 3D model. On a small screen it stays a bottom sheet.
6. On a small or touch screen the viewer shows a dismissible "made for a computer" notice (`ui/DesktopNote.tsx`, remembered in `localStorage`). The top bar links to the repository (hidden in the viewer below 700 px).

## 9. Real vs estimated vs modelled

| Category | What | How the UI marks it |
|---|---|---|
| **Measured** | SWPC solar wind, Kp, >10 MeV protons, GOES X-ray flares | `SourceTag` "measured" + freshness badge |
| **Analyst-curated** | DONKI CME speed, direction, half-angle, links | "curated" tag |
| **Physics-model estimate by others** | WSA-Enlil arrival time (DONKI) | "Estimated arrival (WSA-Enlil, DONKI), not measured" |
| **Our statistical models** | SEP v2 level, flare alert | "statistical" tag; levels only, no percentages |
| **Our physics approximations** | Exposure (tilted dipole), storm cutoff, drag (NRLMSIS 2.1 table), CME geometry in the Sun–Earth view | "physics" tag + stated limits |
| **Approximate positions** | Satellites on past dates use current TLEs | "Approximate positions (current TLEs)" label in the time bar |
| **Official rules** | NOAA G/S scales | "rule" tag |

Nothing is simulated or invented: if a source is down, the UI shows "no data", never a placeholder value.

## 10. Known gaps and open work

- **Shadow review at ≥ 20 new events:** confirm SEP v2's calibration on live data (and decide whether to show percentages); re-measure the two-pass flare alert on 2027 data.
- **First retrain run:** `retrain.yml` had never run when it was fixed (2027-01-01). The start on a clean checkout is tested; the full ~1.3 GB download and notebooks 01–03 on a GitHub runner are not.
- **Retraining does not learn from new events:** the fit window is fixed at 2010–2022, so a retrain only picks up corrections to past data. Moving the window is a model change and needs a fresh test period.
- **Shadow mode is slow to confirm:** SEP events ran at about 10 per year in 2023–2026, so 20 new events may take about two years.
- **Drag uses a fixed F10.7 of 150:** add the SWPC F10.7 feed to `/api/spaceweather` and a third dimension to `dragTable.json`. At 550 km and Kp 9 the factor goes from ×3.8 (F10.7 = 200) to ×11.6 (70).
- **Intensity and ≥ 100 MeV:** try new real-time signals (low-energy proton background, type II radio bursts); ship only if they beat climatology.
- **Retraining PRs:** need *Settings → Actions → "Allow GitHub Actions to create and approve pull requests"*.
- **Vercel MCP:** the connector returns 403 for this project's deployments. Use the Vercel CLI (`vercel inspect <id> --logs`, `vercel api /v13/deployments/<id>`).
- **Fleet exposure only knows DONKI storms:** it uses the quiet cutoff (L ≥ 5.6) until DONKI lists a storm within ±24 h of the launch. Live Kp and the real end of each storm are not used.
- **Cutoff above Kp 6 is extrapolated:** a Dst feed would allow a check against the published Dst fits in extreme storms.
- **Launch filter by year only:** a satellite launched in December 2024 still appears in the May 2024 case, and satellites that have re-entered are missing from past cases.
- **Polar low orbits never reach "high":** the rule needs 50 % of the day exposed, whatever the strength of the event.
- **Two exposure samplers:** the CME card uses 10-minute steps from load time and the satellite card 5-minute steps centred on now, so their % can differ by a few points.
- **Frontend:** the main chunk is ~4.2 MB (1.1 MB gzip), the highlighted count is not shown in the filter panel, and lint reports 7 pre-existing warnings.

## Changelog

Newest first. One line per change that touches the architecture, data, models or user journey.

| Date | PR | Change |
|---|---|---|
| 2027-01-01 | fix | Now card no longer claims calm with a source missing; `swpc_xray` source status; `/api/spaceweather` fetches in parallel; shadow `sep24` uses the training attribution; retrain starts on a clean checkout, reports metrics and runs tests; CI runs ML tests and lint; Vite and DOMPurify updated. |
| 2027-01-01 | fix | Drag from an NRLMSIS 2.1 table instead of the Jacchia-style formula; exposure cutoff Λc = 66° − Kp (L ≥ 5.6 on quiet days); fleet exposure per CME uses the storms of its first 24 h, and its own later storm is a note; README claims tightened. |
| 2026-12-02 | frontend | Satellite card docked in the left column instead of the centre. |
| 2026-12-02 | frontend | Fleet zones coloured on the globe; "made for a computer" notice on the landing and on small screens; repository button. |
| 2026-12-02 | docs | `science-and-techniques.md` links its notebooks and the model cards. |
| 2026-12-02 | docs | Model cards list features, importance, training data, sample rows and notebook links. |
| 2026-12-02 | docs | README rewritten (logo, how it works, links to docs); `docs/models.md` added; `todos.md` folded into §10. |
| 2026-12-02 | #135 | `docs/` rebuilt: architecture, data sources, science, decision log, todos. Docs-sync and honest-science rules in AGENTS.md / CLAUDE.md. Old spec, plans and ML handoff removed (in git history). |
| 2026-12-02 | #134 | CME card lists exposed satellites by zone and risk; fleet exposure worker; satellite card shows the CME's risk when opened from it. |
| 2026-12-02 | #133 | Build moved to `scripts/vercel-build.sh` (256-char `buildCommand` limit). |
| 2026-12-02 | #132 | Build falls back to the published catalog when CelesTrak fails. |
| 2026-12-02 | #131 | Storm-time exposure cutoff by Kp; Jacchia-style drag in the satellite and now cards. |
| 2026-12-02 | #130 | v1 hazard model retired; monthly retrain workflow; drift flag in shadow metrics. |
| 2026-12-02 | #129 | Two-pass flare alert published in the now card; located pass in shadow. |
| 2026-12-02 | #128 | Platt calibration in `sep_v2.json`; hybrid DONKI attribution check (v2.1 not shipped). |
| 2026-12-02 | #127 | Intensity and ≥100 MeV study (not shipped). |
| 2026-12-01 | #126 | Proton exposure per satellite (stage 2) in the satellite card. |
| 2026-12-01 | #125 | Source tag for every figure; purposeful animations. |
| 2026-12-01 | #124 | Landing aligned with the viewer's design. |
| 2026-12-01 | #123 | Native-resolution globe, quality governor, stable satellite models. |
| 2026-12-01 | #122 | Viewer reorganized around a plain-language now card. |
| 2026-12-01 | #121 | SEP risk in curated cases; cycle 23 test for the flare alert. |
| 2026-12-01 | #120 | SEP v2 risk on the web; flare alert in shadow mode. |
| 2026-11-17 | #119 | SEP v2 production check against SWPC. |
| 2026-11-16 | #116–117 | SEP v2 model (`ml/`, notebooks 01–09). |
| 2026-10-26 → 31 | #114 + | 3D viewer, DONKI CMEs, `/api/cme`, curated cases, 3D models, shadow mode v1. |
