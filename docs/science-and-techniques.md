# Science and techniques

Every constant, threshold, formula and technique the app and its models use, with its value and the file that holds it.
- Model coefficients live in the JSON files and are not repeated here.
- Results come from `notebooks/` and [`10_informe_final.md`](../notebooks/10_informe_final.md).
- All times are UTC.

## 1. The target: a solar proton event (SEP)

| Item | Value | Where |
|---|---|---|
| SEP event | GOES >10 MeV integral flux ≥ **10 pfu** (NOAA S1 threshold) | notebook [02](../notebooks/02_etiqueta_sep.ipynb), `ml/src/cmeimpact/sep.py` |
| Horizon | event onset within **24 h** after the CME | `sep_v2.json` `target` |
| Events since 2010 | **89** of our own: recovers 84 of NOAA's 86; 86 of 89 confirmed by NOAA or DONKI | notebook [02](../notebooks/02_etiqueta_sep.ipynb) |
| Attribution (rule label) | each event goes to the **fastest CME in the previous 24 h** → 84 positives among 9,794 CMEs (base rate 0.9 %) | notebook [03](../notebooks/03_dataset.ipynb) |
| Hybrid attribution (check only) | if DONKI links the event to a CME launched in the previous 96 h, that CME (the fastest if several); otherwise the rule | `cmeimpact.sep.hybrid_labels` |
| Splits | fit 2010–2019 · calibration 2020–2022 · **test 2023 → July 2026** (38 events). Shipped models refit on 2010–2022. | notebook [03](../notebooks/03_dataset.ipynb), `flare_alert.CUTS` |

**Why a SEP and not "damage":** no public dataset links a satellite failure to a CME (see [data-sources.md](data-sources.md#satellite-anomalies-why-the-model-predicts-exposure-not-damage)). The model predicts the physical hazard; orbital physics decides who is exposed.

## 2. SEP v2: CME → proton risk (on the web)

File: `backend/src/sentinel/sep_v2.json` (`version: sep-v2-rt`, trained 2010–2022). Code: `backend/src/sentinel/sep.py`.

**Notebooks:** [03](../notebooks/03_dataset.ipynb) dataset and label · [05](../notebooks/05_baselines.ipynb) baselines · [06](../notebooks/06_modelo.ipynb) model choice · [07](../notebooks/07_interpretacion_y_errores.ipynb) interpretation and ablation · [11](../notebooks/11_validacion_produccion.ipynb) vs SWPC. Coefficients, most important features, training data and sample rows: [models.md → SEP v2](models.md#sep-v2-features).

**Universe:** a CME with speed < **500 km/s** or half-angle < **20°** gets p = 0 (`universe`).

**Features** (standardised with the JSON `mean`/`scale`, logistic regression):

| Feature | Definition |
|---|---|
| `log_speed` | log10(first-analysis speed, km/s) |
| `half_angle` | first-analysis half-angle (°) |
| `sin_ubicacion` | 1 if the longitude is missing |
| `sep_conexion` | magnetic-connection separation / 180 (1 if no longitude) |
| `flare_log_peak` | log10 of the peak X-ray flux of DONKI flares from **3 h before to 0.5 h after** the CME (`flare_window_h`); **−7** if none |
| `tiene_flare` | 1 if a flare was found |
| `log_speed_x_sep` | (log_speed − 3) × sep_conexion |

**Magnetic connection** (Parker spiral):
- footpoint longitude = Ω☉·r/v_wind, with Ω☉ = **2.7·10⁻⁶ rad/s**, r = **1.5·10⁸ km** and v_wind fixed at **400 km/s** (`OMEGA_SUN`, `R_PARKER_KM`, `v_wind`);
- separation = |((lon − footpoint + 180) mod 360) − 180|;
- the footpoint is ≈ W58°, so western sources are well connected.

**Levels** (chosen on 2010–2022 and computed on the **raw** p):

| Level | Threshold | Meaning | Test 2023–2026 |
|---|---|---|---|
| High | p ≥ **0.1062** | 1 in 3 alerts hit in validation | 98 CMEs, 26 of 38 events (26 %) |
| Medium | p ≥ **0.0288** | TSS-optimal threshold | 185 CMEs, 3 events (1.6 %) |
| Low | below | | 4,896 CMEs, 9 events (0.2 %) |

**Calibration (Platt):**
- notebook [14](../notebooks/14_atribucion_calibracion.ipynb);
- p_cal = σ(1.0707·logit(p) − 0.5124), fitted on 2023-01-01..2025-01-01 (`calibration`);
- it raises BSS from 0.285 to 0.319 on 2025–July 2026, but that period has only 8 events;
- `sep_risk.p` carries the calibrated value, while **the UI shows only the level**.

**Test performance** (2023 → July 2026, 38 events):
- the real-time variant reaches TSS **0.71**, PR-AUC 0.49;
- judged with DONKI-linked attribution, TSS is **0.81**;
- the offline final model: TSS 0.75 [0.59; 0.89], PR-AUC 0.51, BSS 0.30;
- against SWPC's official forecast: MCC 0.31 vs 0.18; 57 vs 170 false alarms per year; ROC-AUC ties. SWPC forecasts days, not CMEs, so it is not like for like;
- against the speed-only rule (TSS 0.69), the TSS difference is within the uncertainty; the gain is in false alarms (57 vs 256 per year) and PR-AUC.

**Lead time:** it is a ranking after the CME's first analysis, not an early warning.
- With the first analysis as input, 27 of 38 events start before the prediction exists; 9 of 38 are flagged before onset (median 2 h).
- DONKI's first analysis takes a median of ~12 h.

## 3. Early flare alert (two passes, on the web)

Files: `sep_flare_v1.json` (fast) and `sep_flare_loc_v1.json` (located). Code: `sep.flare_alert`.

**Notebook:** [12](../notebooks/12_alerta_fulguracion.ipynb). Coefficients, most important features, training data and sample rows: [models.md → Flare alert](models.md#flare-alert-features).

| Pass | Model | Features | Medium / high |
|---|---|---|---|
| 1, fast (minutes after the flare ends) | `sep-flare-v1` | log10(GOES peak flux), log10(duration in minutes, default 20, clipped to 1–720) | 0.0388 / 0.353 |
| 2, located (when DONKI publishes the location) | `sep-flare-v1-loc` | log_flux, `sin_ubicacion`, sep_conexion/180, (log_flux + 4)·sep, log_dur | 0.0330 / 0.251 |

**Rules:**
- **Candidates:** flares ≥ **M1** (`min_flux` 10⁻⁵ W/m²) that peaked in the last **24 h**.
- **Pass 1:** the latest flare with p_fast ≥ medium raises a **pending** alert.
- **Matching:** a DONKI flare within **±30 min** of that peak counts as the same flare.
- **Pass 2:** if it has a longitude, the alert becomes **confirmed** when p_located ≥ medium, otherwise **withdrawn**.
- **Ignored sources:** |longitude| > 120°.

**Result** (test 2023 → July 2026):
- **23 of 39** events warned before onset (59 %, median 3.6 h);
- **56 persistent false alarms per year** (v2: 61), with 23 per year withdrawn.

The criteria were fixed beforehand: ≥ 50 % warned and false alarms ≤ v2. The alert met both. Physical ceiling: only 63 of 89 events have an ≥M1 flare in the previous 24 h.

## 4. Exposure: who is outside the magnetic shield

Code: `frontend/src/lib/exposure.ts` (matches the Python in notebook [08](../notebooks/08_exposicion_orbital.ipynb) to 5 decimals in L).

| Item | Value |
|---|---|
| Field model | tilted dipole, north geomagnetic pole at **80.8° N, −72.8°** (`DIPOLE`) |
| L-shell | L = (r / R_E) / (1 − sin²λ_m), where λ_m is the magnetic latitude from the dipole axis and R_E = 6,371.2 km |
| Open to solar protons (quiet, Kp ≤ 1 or unknown) | **L ≥ 5.6**, invariant latitude 65° (`L_OPEN`) |
| Storm cutoff | invariant cutoff latitude Λc = 66° − Kp, Kp clamped to 1–9 → L_open = 1/cos²Λc (5.6 at Kp 1, 4.0 at Kp 6, 3.4 at Kp 9). Line through the 29–64 MeV measurements of Smart and Shea (2003), 65° at Kp 1 and 60° at Kp 6; extrapolated above Kp 6. (`cutoffLatitude`, `lOpen`) |
| Satellite card | SGP4 every **5 min** over **24 h** centred on now; share of samples with L ≥ cutoff, using the current Kp |
| Satellite risk rule | exposure < **10 %** → low; radiation high and exposure ≥ **50 %** → high; otherwise medium if the radiation is medium or high, low if it is low (`satelliteRisk`) |
| Radiation level ("now") | the worse of the NOAA S scale mapped to a level (S ≥ 3 → high, S ≥ 1 → medium) and the highest SEP v2 level among CMEs launched in the last 24 h (`lib/status.ts`) |

## 5. Fleet risk per CME

Code: `frontend/src/lib/fleetRisk.ts`, `orbits/exposure.worker.ts`.

- **Profiles:** a worker computes 24 h L-shell profiles for every catalog satellite, **144 steps × 10 min**, once per session and only when a CME card asks for them. The orbits are the current ones.
- **Cutoff:** L_open from the **max Kp of DONKI storms that start within ±24 h of the launch** (`sepWindowKp`), because SEP v2 predicts the 24 h after launch; the quiet cutoff if there is none.
- **Later storm:** the max Kp of linked storms that start after that window (`laterStormKp`) is shown as a note with its own cutoff; it does not change the list.
- **Level:** `satelliteRisk(cme.sep_risk.level, fraction)`. A low-risk CME keeps everyone low, still ranked by exposure.
- **Exclusions:** satellites whose COSPAR launch year is later than the CME's year.
- **Zones:**

| Zone | Rule |
|---|---|
| Geostationary | regime GEO |
| Medium and high orbit | regime MEO or HEO |
| Polar low orbit | LEO with exposure ≥ 10 % |
| Shielded low orbit | LEO with exposure < 10 % |

- **Display:** the 20 most exposed satellites per zone; "Show on the globe" masks the satellite layer to the exposed ones and colours them by zone (geostationary #ffc857, medium/high #b28cff, polar low #ff8a3d, shielded low #8a8f98; `ZONE_COLORS`). Opening a zone shows only that zone.

## 6. Orbital drag

Code: `frontend/src/lib/drag.ts`, which reads `dragTable.json`. The table is made by `ml/scripts/drag_table.py` with **NRLMSIS 2.1** (`pymsis` 0.13.0).

- **Table:** ρ(Kp)/ρ(Kp 1) for 28 Kp values (0 to 9 in thirds) and heights of 200–1,000 km every 100 km.
- **Inputs:** F10.7 = F̄10.7 = **150** fixed; ap from the standard Kp–ap table (400 at Kp 9), sustained in all seven ap inputs.
- **Average:** latitudes ±75° every 15° (weighted by cos), longitudes every 60°, equinoxes and solstices, 0/6/12/18 UTC.
- **Interpolation:** linear in Kp and height on the logarithm of the ratio; under 2 % error against NRLMSIS between heights. Heights are clamped to 200–1,000 km; the factor is shown only below 1,000 km.

| Kp | ×N at 400 km | ×N at 550 km | ×N at 800 km |
|---|---|---|---|
| 3 | 1.2 | 1.2 | 1.2 |
| 5 | 1.4 | 1.5 | 1.6 |
| 7 | 1.7 | 2.1 | 2.3 |
| 9 | 3.4 | 4.9 | 6.7 |

With a less active Sun the real increase is larger (×11.6 instead of ×4.9 at 550 km and Kp 9 when F10.7 = 70).

## 7. NOAA scales and the now card

| Item | Value | Where |
|---|---|---|
| G scale | Kp ≥ 5, 6, 7, 8, 9 → G1–G5 | `backend/src/sentinel/spaceweather.py` |
| S scale | >10 MeV ≥ 10, 10², 10³, 10⁴, 10⁵ pfu → S1–S5 | same |
| Drag risk ("orbit") | from G: G ≥ 3 high, G ≥ 1 medium, else low | `lib/status.ts` |
| Status kind | storm (G ≥ 1) > radiation (S ≥ 1) > incoming CME > unknown (Kp or protons stale or missing, or DONKI CMEs not available) > calm | `nowStatus` |
| Freshness | live if the newest sample is younger than: wind/mag/protons 45 min, Kp 360 min, catalog 2,880 min | `lib/freshness.ts` |
| Aurora ovals | outer colatitude 23° + 2°·Kp, width 6° + 0.5°·Kp around both magnetic poles; opacity 0.05 + 0.035·Kp (max 0.36); drawn when the camera is beyond 2,500 km | `globe/aurora.ts` |

## 8. Shadow mode and drift

Code: `backend/src/sentinel/hazard.py`.
- **Outcomes:**
  - `sep24`: a >10 MeV ≥ 10 pfu event starts within 24 h of the source. It follows the training label: each event counts only for the **fastest CME** (or the brightest flare) logged by that model in the 24 h before onset, and sources launched while an event is in progress are excluded. Onsets come from hourly maxima, so they are good to the hour (`sep24_outcome`);
  - `protons`: >10 MeV ≥ 10 pfu within 72 h, for any CME, with no event in the 48 h before (not comparable with SEP v2);
  - `kp5`: Kp ≥ 5 within transit ±24 h (transit = AU/speed, clipped to 36–96 h);
  - `electrons`: >2 MeV fluence over its threshold on days 2–5.
- **Drift flag:** mean predicted p differs from the observed rate by more than **×2**, once there are **≥ 100** scored predictions and **≥ 5** positives (`DRIFT_FACTOR`, `DRIFT_MIN_N`, `DRIFT_MIN_POSITIVES`).

## 9. Studies that did not ship

| Study | Result | Why not shipped |
|---|---|---|
| Event intensity (peak pfu), notebook [13](../notebooks/13_intensidad.ipynb) | Ridge regression vs climatology in leave-one-year-out: 0.534 vs 0.541 dex MAE (no gain); about a factor-of-4 error | Does not beat the baseline on validation |
| P(≥100 MeV given a SEP), notebook [13](../notebooks/13_intensidad.ipynb) | Brier 0.17–0.18 for every approach | No better than the base rate (~20–30 %) |
| v2.1 with hybrid labels, notebook [14](../notebooks/14_atribucion_calibracion.ipynb) | +0.009 TSS, worse BSS | Gain too small |
| Gradient boosting, notebook [06](../notebooks/06_modelo.ipynb) | TSS 0.74 vs 0.75 for the logistic | Logistic generalises better with 45 positives |
| More data (cycle 23) for the flare model, notebook [12](../notebooks/12_alerta_fulguracion.ipynb) | 30 → 101 positives, same result | The limit is information, not sample size |

## 10. Viewer techniques

| Technique | Values | Where |
|---|---|---|
| Native resolution | `useBrowserRecommendedResolution: false`, MSAA ×4, FXAA | `globe/createViewer.ts` |
| Quality governor | sampled every 2 s. Scale −0.15 when FPS < **40**; +0.15 after 2 windows above **55**. Floor = CSS resolution; cap = **2×** device pixel ratio. | `globe/quality.ts` |
| Textures | 8K day/night Earth when `MAX_TEXTURE_SIZE` ≥ 8,192 | `createViewer.ts` |
| Smooth motion | worker states (ECF position and velocity) extrapolated with a gravity term between ticks, up to **20 s** | `globe/motion.ts` |
| 3D model hysteresis | models appear within **2,000 km** of the camera and stay until **2,500 km**; re-ranked every **150 ms**; 250 ms fade; up to 12 labels within 1,500 km | `globe/satelliteLayer.ts` |
| Orbit trail | 240 samples drawn in 1.4 s | `globe/orbitTrail.ts` |
| CME geometry | cone from DONKI lat, lon and half-angle at the reported speed; impact flash 3 h before to 6 h after the arrival estimate | `lib/helio.ts`, `globe/cmeLayer.ts` |
| Reduced motion | `prefers-reduced-motion` disables pulses and animations | `satelliteLayer.ts`, CSS |

## Every number on screen

| Figure | Where in the UI | Origin | Kind |
|---|---|---|---|
| Satellite position | globe | CelesTrak elements + SGP4 in the browser | measured + physics |
| Orbit class (LEO/MEO/GEO/HEO), owner, type | satellite card, filters | CelesTrak SATCAT + perigee/apogee rule | rule |
| Solar wind speed, density, Bz, Bt | now card, landing strip | NOAA SWPC RTSW (1 min) | measured |
| Kp, G scale | now card | NOAA SWPC Kp; G from the NOAA table | measured / rule |
| >10 MeV protons, S scale | now card | GOES via SWPC; S from the NOAA table | measured / rule |
| Drag risk (orbit) | now card | G scale → level (§7) | rule |
| "Air density ×N at 400 km" | now card | NRLMSIS 2.1 table with current Kp (§6) | physics |
| Radiation risk (electronics) | now card | S scale + SEP v2 of CMEs in the last 24 h (§4) | rule + statistical |
| Early flare alert (pending/confirmed/withdrawn) | now card | GOES X-ray flares + DONKI FLR + flare models (§3) | statistical |
| CME speed, half-angle, direction | CME card | DONKI analysis (most accurate) | curated |
| Arrival time / countdown | CME card | WSA-Enlil via DONKI (latest run) | physics (others') |
| Proton risk low/medium/high | CME list and card | SEP v2 (§2) | statistical |
| Satellites exposed: counts, zones, % per satellite, level | CME card | fleet risk (§5) | physics + rule |
| "% of the day" exposed, 24 h strip, current L | satellite card | dipole exposure (§4) | physics |
| "Exposed region widens to L ≥ x" | satellite and CME cards | Kp cutoff (§4) | physics |
| "Drag now ×N" | satellite card (below 1,000 km) | NRLMSIS 2.1 table at the satellite's height (§6) | physics |
| Risk to this satellite (now / from this CME) | satellite card | `satelliteRisk` (§4) | rule |
| Aurora ovals | globe | Kp (§7) | rule |
| Freshness badges | everywhere data is live | `sources[...]` timestamps vs §7 limits | measured |

## Honest limits

What the app does **not** claim:

- **No damage or failure prediction.** "Exposure risk", never "this satellite will fail". Shielding and parts are not public.
- **No percentages** for the SEP risk until shadow mode confirms the calibration (≥ 20 new events).
- **Not an early warning for CMEs.** SEP v2 ranks risk after DONKI's first analysis. The flare alert is the early part and is labelled "not confirmed" until located.
- **No intensity** (S1 vs S3) and **no ≥100 MeV** forecast: tested, no better than climatology.
- **Approximate geometry:** a tilted dipole with a cutoff by Kp, measured up to Kp 6 and extrapolated above. In the most extreme storms it can understate exposure. Past positions use current TLEs. The CME cone is a sketch of DONKI's parameters.
- **Approximate drag:** NRLMSIS global mean at a fixed F10.7 of 150; understated when the Sun is less active.
- **Exposure per CME covers its first 24 h.** The storm that CME causes usually arrives later and is shown as a note.
- **The test years were reused.** 2023 → July 2026 served notebooks 06 and 11–14, and Platt was fitted on 2023–2024. The 2027 shadow log is the clean confirmation.
- **Label circularity:** without a DONKI link, an event is credited to the fastest CME, and speed is a feature, so its importance is inflated.
- **Anomaly p-values are too small.** The tests behind TDRS-1 (p = 7·10⁻⁵⁹) and Flying Laptop treat upsets as independent, but they cluster by event. The ratio (2.2×) is the useful figure, and Flying Laptop's rests on 9 days of one month.
- **Not covered:** electron charging, trapped protons in the SAA, and galactic cosmic rays.
- **Model drift:** the velocity scale in DONKI changed in cycle 25, with 2–3× more "≥ 1000 km/s" CMEs per unit of activity. This is watched by the drift flag.
