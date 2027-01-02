# Data sources

Every external source the app or the models use. Rules for all of them:
- server-side only: the browser never calls these services directly;
- timeouts on every request;
- a failure is reported (`ok: false` + `error`) and never replaced by invented data;
- timestamps in UTC.

## Runtime sources (the app)

### CelesTrak: active-satellite catalog

| | |
|---|---|
| URLs | `https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json` (OMM/GP elements), `https://celestrak.org/pub/satcat.csv` (owner, type, launch) |
| Used in | `backend/src/sentinel/build.py` (`write_catalog`), `catalog.py` (`build_catalog`) → `frontend/public/data/catalog.json` at build time |
| Fields | OMM keys (`OBJECT_NAME`, `OBJECT_ID`, `EPOCH`, `MEAN_MOTION`, `ECCENTRICITY`, `INCLINATION`, `RA_OF_ASC_NODE`, `ARG_OF_PERICENTER`, `MEAN_ANOMALY`, `BSTAR`, …); SATCAT owner and object type; perigee/apogee and orbit regime are derived |
| Cadence | Daily rebuild (Vercel cron 06:00 UTC); elements are a few hours old |
| Limits | Rate-limits repeated downloads with **HTTP 403**. The build then reuses the production catalog, which keeps its `fetched_at`. The freshness badge turns stale after 48 h (`STALE_MINUTES.celestrak = 2880`). |
| Scope | ~16,900 active objects (all payloads in the "active" group) |

### NASA DONKI: CMEs, flares, storms

| | |
|---|---|
| URLs | Primary `https://ccmc.gsfc.nasa.gov/DONKI/WS/get/{kind}?startDate=…&endDate=…`; fallback `https://api.nasa.gov/DONKI/{kind}?…&api_key=$NASA_API_KEY` (`DEMO_KEY` if unset) |
| Kinds used | `CME` (with `cmeAnalyses`), `FLR` (flares: class, peak, source location), `GST` (geomagnetic storms with Kp and links) |
| Used in | `/api/cme` (`build.cme_payload`), `/api/spaceweather` (FLR for the flare alert's located pass), shadow mode (`hazard.fetch_cmes`, `fetch_donki`), `cases.json` |
| Fields | CME, displayed: the `isMostAccurate` analysis (speed, half-angle, lat/lon, `time21_5`), plus `estimatedShockArrivalTime` from its most recent WSA-Enlil run, and `linkedEvents`. CME, model input: the **first** analysis (`submissionTime`, speed, half-angle, longitude), which is what existed in real time. FLR: `classType`, `peakTime`, `endTime`, `sourceLocation`. GST: `allKpIndex`, `linkedEvents`. |
| Window | 2010-01-01 onward; at most 31 days per request (`DONKI_MAX_DAYS`) |
| Cadence | Analyst-curated: a CME's first analysis takes a median of ~12 h; flare locations take hours |
| Caveat | DONKI backfilled 2010–2012 retrospectively, so those "first analyses" are more accurate than real time was. Before 2014 DONKI's flare list is incomplete. |

### NOAA SWPC: real-time space weather

| Feed | URL | Used for | Stale after |
|---|---|---|---|
| Solar wind plasma | `json/rtsw/rtsw_wind_1m.json` | speed, density (active spacecraft only) | 45 min |
| Solar wind field | `json/rtsw/rtsw_mag_1m.json` | Bz min, Bt max | 45 min |
| Planetary Kp | `products/noaa-planetary-k-index.json` | Kp, NOAA G scale, aurora ovals, storm exposure cutoff, drag | 360 min |
| GOES integral protons (1 day) | `json/goes/primary/integral-protons-1-day.json` | >10 MeV flux, NOAA S scale | 45 min |
| GOES X-ray flares (7 days) | `json/goes/primary/xray-flares-7-day.json` | fast pass of the flare alert | none; a failed feed gives `sources.swpc_xray.ok: false` and the now card says the alert has no data |
| GOES integral protons/electrons (7 days) | `json/goes/primary/integral-{protons,electrons}-7-day.json` | shadow-mode observations | none |

- Base URL: `https://services.swpc.noaa.gov/`.
- Used in `build.spaceweather_payload` and `hazard.FEEDS`.
- Each feed is validated (`CHECKS`). A broken feed gives `ok: false` for that source only.

## Modelling sources (`ml/`, not deployed)

| Source | URL | Used for |
|---|---|---|
| GOES-13/15 EPEAD 5-min protons (2010 → 2020-02) | `https://www.ncei.noaa.gov/data/goes-space-environment-monitor/access/avg/…` | SEP label (>10 MeV ≥10 pfu) |
| GOES-16/19 SGPS and MPS-HI L2 5-min (2020-11 →) | `https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/{sat}/l2/data/…` | SEP label; we integrate the differential channels ourselves |
| NOAA SEP event list | `https://www.ngdc.noaa.gov/stp/space-weather/interplanetary-data/solar-proton-events/…` | label check (our list recovers 84 of NOAA's 86 events) |
| NOAA/SWPC daily reports (RSGA, events, SRS) | `https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/…` | SWPC's official proton forecast (baseline), complete ≥M1 flare catalogue, cycle 23 flares, active-region locations |
| OMNI2 hourly | `https://spdf.gsfc.nasa.gov/pub/data/omni/low_res_omni/omni2_all_years.dat` | solar wind context in EDA |
| DONKI (CME, FLR, SEP) since 2010-04 | as above | features, hybrid attribution |
| Flying Laptop SEU log (DaRUS-443, CC BY 4.0) | `https://darus.uni-stuttgart.de/api/access/datafile/548` | anomaly validation (notebook 09) |
| NGDC spacecraft anomalies (`anom5j`, `tdrs5j`, 1963–1994) | NGDC archive | anomaly validation (notebook 09) |
| NRLMSIS 2.1 (US Naval Research Laboratory) | Python package `pymsis` 0.13.0, run offline | storm-to-quiet density ratios in `frontend/src/lib/dragTable.json` (`ml/scripts/drag_table.py`). Only the resulting numbers are in the repo |

All raw downloads go to `ml/data/raw/` (git-ignored) and are never edited by hand.

## Satellite anomalies: why the model predicts exposure, not damage

Reviewed 2026-11-08. **No public dataset links a satellite failure directly to a CME.** The pieces exist separately:

| Piece | Source | Has | Lacks |
|---|---|---|---|
| Failures with mechanism | NGDC `anom5j` / `tdrs5j` (1963–1994) | satellite, date, symptom, physical cause (ESD/SEU) | solar origin; ends in 1994 |
| Modern failures | EXIS GOES-16/17 (2016–2022) | ~1,770 UTC timestamps | cause and symptom |
| Modern SEUs with position | Flying Laptop, DaRUS-443 (2017-08 → 2018-05) | 2,129 SEUs with lat/lon/alt and ms UTC | solar cause; one LEO satellite |
| CMEs with their effect at Earth | Richardson & Cane ICME list (1996–2026) | in-situ ICME, LASCO CME, Dst | satellite failures |
| CMEs and storms with links | DONKI | CME, GST, IPS, linked activities | satellite failures |

That is why the project is split in two stages:
- **Stage 1** predicts the physical hazard: a SEP event.
- **Stage 2** computes which satellites are exposed to it.

Notebook 09 checks that the hazard matters, using the homogeneous anomaly sets:
- TDRS-1 has 2.2× more SEUs on SEP days;
- Flying Laptop has 2.2× more in the polar caps;
- electrostatic discharges (negative control) do not respond.

### Golden rule: ESA Anomaly Dataset

The **ESA Anomaly Dataset** has an **anonymised time axis**. Never align it with solar events and never use it in any causal analysis.
