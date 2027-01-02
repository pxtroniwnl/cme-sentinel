# Models

Every model the app runs or depends on, with:
- what it does;
- why it is used;
- why this one and not the alternatives;
- how it was validated;
- where it lives;
- for trained models: the features, which matter most, the data and a sample row, and the notebooks behind it (links open the notebook on GitHub).

Constants and formulas are in [science-and-techniques.md](science-and-techniques.md). The history behind each choice is in [decisions.md](decisions.md).

> **Rule:** adding, changing, retraining or retiring a model updates this file **in the same PR**: a new card, a changed card, or a move to "Retired". See `AGENTS.md` → "Keeping docs in sync".

## At a glance

| Model | Type | Question it answers | Shown on the web | Code | Notebooks |
|---|---|---|---|---|---|
| [SEP v2](#sep-v2-cme--proton-event-risk) | Logistic regression (ours) | Will this CME bring a solar proton event within 24 h? | Yes: low/medium/high per CME | `backend/src/sentinel/sep.py`, `sep_v2.json` | [03](../notebooks/03_dataset.ipynb) · [05](../notebooks/05_baselines.ipynb) · [06](../notebooks/06_modelo.ipynb) · [07](../notebooks/07_interpretacion_y_errores.ipynb) · [11](../notebooks/11_validacion_produccion.ipynb) |
| [Platt calibration](#platt-calibration) | Logistic recalibration (ours) | What probability does SEP v2's score really mean? | No (API and shadow only) | `sep_v2.json` → `calibration` | [14](../notebooks/14_atribucion_calibracion.ipynb) |
| [Flare alert, fast pass](#flare-alert-two-passes) | Logistic regression (ours) | Will this flare bring a proton event? (minutes after the flare) | Yes: "pending" alert | `sep_flare_v1.json` | [12](../notebooks/12_alerta_fulguracion.ipynb) |
| [Flare alert, located pass](#flare-alert-two-passes) | Logistic regression (ours) | Same, once DONKI gives the source location | Yes: "confirmed" / "withdrawn" | `sep_flare_loc_v1.json` | [12](../notebooks/12_alerta_fulguracion.ipynb) |
| [SGP4](#sgp4-satellite-positions) | Analytical orbit propagator (standard) | Where is each satellite now? | Yes: globe | `frontend/src/orbits/` (satellite.js) | — |
| [Tilted dipole exposure](#tilted-dipole-exposure) | Physics approximation (ours) | How much of the day is a satellite outside the magnetic shield? | Yes: satellite card, CME card | `frontend/src/lib/exposure.ts` | [08](../notebooks/08_exposicion_orbital.ipynb) |
| [Storm cutoff](#storm-cutoff-by-kp) | Empirical rule (published measurements) | How far does a storm widen the exposed region? | Yes | `lOpen` in `exposure.ts` | — |
| [Fleet risk per CME](#fleet-risk-per-cme) | Rule over the two above (ours) | Which satellites would this CME put at risk, by zone? | Yes: CME card | `frontend/src/lib/fleetRisk.ts` | — |
| [Drag increase](#drag-increase-nrlmsis-table) | Empirical atmosphere (NRLMSIS 2.1, precomputed table) | How much denser is the air at this height during this storm? | Yes: now card, satellite card | `frontend/src/lib/drag.ts`, `dragTable.json`, `ml/scripts/drag_table.py` | — |
| [WSA-Enlil](#wsa-enlil-arrival-time-external) | MHD heliosphere model (NASA CCMC, external) | When will the CME reach Earth? | Yes: arrival and countdown | read from DONKI | — |
| [NOAA G and S scales](#noaa-g-and-s-scales-official-rules) | Official thresholds | How strong is the storm or radiation now? | Yes | `backend/src/sentinel/spaceweather.py`, `lib/status.ts` | — |
| [Aurora ovals](#aurora-ovals) | Empirical rule (ours) | Where is the aurora likely? | Yes: globe | `frontend/src/globe/aurora.ts` | — |

---

## SEP v2: CME → proton-event risk

- **What:** probability that a CME is followed by a >10 MeV ≥ 10 pfu proton event (NOAA S1) within 24 h, shown as low/medium/high.
- **Inputs:** only what exists in real time after DONKI's first analysis:
  - speed and half-angle;
  - magnetic connection to Earth (Parker spiral, wind fixed at 400 km/s);
  - peak of the automatic DONKI flare around launch;
  - a speed × connection term.
- **Why this target:** no public dataset says "CME X damaged satellite Y", so the model predicts the **physical hazard**. Orbital physics then says who is exposed. Notebook [09](../notebooks/09_validacion_anomalias.ipynb) shows the hazard matters: TDRS-1 and Flying Laptop had 2.2× more upsets on SEP days.
- **Why a logistic regression:**
  - There are 45 positive events for training. A model with seven physically meaningful terms generalises better than a flexible one.
  - Its partial effects can be checked against physics: faster, wider, brighter flare and better connected all raise the risk. Notebook [07](../notebooks/07_interpretacion_y_errores.ipynb) asserts this.
  - It can be evaluated with stdlib in a Vercel function from seven coefficients, with parity to sklearn tested. No ML runtime is deployed.
- **Why not the alternatives:**

| Alternative | Result | Why not |
|---|---|---|
| Climatology (base rate) | TSS 0 | Baseline only |
| Physical rule (≥ 750 km/s and western source) | TSS 0.61 | Worse; no ranking |
| Speed-only rule (≥ 750 km/s) | TSS 0.69, 256 false alarms per year | TSS within v2's uncertainty, but 4× more false alarms and no ranking |
| v1 (prototype, its features and label) | TSS 0.45 | Label mixed hazards; superseded |
| Monotone gradient boosting | TSS 0.74, PR-AUC 0.40, BSS 0.12 | No better, worse calibrated, needs an ML runtime |
| v2.1 (trained on DONKI-linked labels) | +0.009 TSS, worse BSS | Gain too small to change the shipped model |
| SWPC official proton forecast | MCC 0.18 vs 0.31 | v2 does better on MCC, F1 and PR-AUC and ties on ROC-AUC. Not like for like: SWPC forecasts "an event on this day", the test asks for "an event from this CME" |

- **Validation** (test 2023 → July 2026, 38 events, never used to fit the coefficients, but reused by notebooks 06 and 11–14, so 2027 data has to confirm it):
  - TSS 0.71 (0.81 judged with DONKI-linked attribution), PR-AUC 0.49;
  - the high level catches 26 of 38 events, with 26 % precision.
- **Why levels and not percentages:** in cycle 25, DONKI's speed scale shifted. Between 0.15 and 0.35 announced probability, events happen about 3× less often than announced, so a percentage would overpromise.
- **Live check:** shadow mode scores it with the same rule as the label (each event credited to the fastest CME of the previous 24 h), so live and test results can be compared.
- **Monthly retrain:** refits on the same 2010–2022 window, so it only reacts to corrections in past data. The PR compares the old and new model on 2023 → July 2026 and on August 2026 onward. Those periods are for monitoring, not for choosing a model.
- **Known limit:** it is a ranking after the CME is analysed, not an early warning. 27 of 38 events start before the first analysis exists, and only 9 of 38 are flagged before onset (median 2 h). The flare alert covers the early part.
- **Label circularity:** each event without a DONKI link is credited to the **fastest** CME of the previous 24 h, and speed is also a feature. That inflates the apparent importance of speed. Judging with DONKI links (notebook 14) corrects part of it.

### SEP v2: features

Logistic regression (`StandardScaler` → `LogisticRegression(C=1)`), trained on 2010–2022. Each input is standardised as (x − mean) / scale. The coefficient is per standard deviation, so their sizes can be compared. Intercept −4.868. Values from `backend/src/sentinel/sep_v2.json`, built by `logit_design` (`ml/src/cmeimpact/models.py`) and `realtime_frame` (`ml/src/cmeimpact/export.py`).

| Feature | Definition | Mean | Scale | Coef |
|---|---|---|---|---|
| `log_speed` | log10 of the DONKI first-analysis speed (km/s) | 2.863 | 0.134 | +1.547 |
| `half_angle` | CME half-angle (degrees) | 35.99 | 12.04 | +0.599 |
| `sin_ubicacion` | 1 if the source location is unknown | 0.028 | 0.165 | +0.420 |
| `sep_conexion` | angular distance from the source to Earth's Parker-spiral footpoint (wind fixed at 400 km/s) / 180; 180 when unknown | 0.503 | 0.303 | −1.215 |
| `flare_log_peak` | log10 peak flux (W/m²) of the automatic DONKI flare from −3 h to +0.5 h around launch; −7 if none | −6.521 | 0.974 | +0.843 |
| `tiene_flare` | 1 if that flare exists | 0.210 | 0.407 | −0.405 |
| `log_speed_x_sep` | (`log_speed` − 3) × `sep_conexion` | −0.068 | 0.091 | −1.029 |

- **Scope:** only CMEs with speed ≥ 500 km/s and half-angle ≥ 20° are scored. Every other CME gets p = 0, which shows as low.
- **Levels:** medium from p ≥ 0.0288, high from p ≥ 0.1062.

### SEP v2: most important features

Permutation importance on the test set, measured as the PR-AUC drop from 0.509 ([07](../notebooks/07_interpretacion_y_errores.ipynb)):

| Feature group | PR-AUC drop |
|---|---|
| Speed (`log_speed` + interaction) | 0.476 (95 % CI 0.425–0.514) |
| Magnetic connection | 0.315 |
| Flare | 0.118 |
| Half-angle | 0.081 |

Mean |SHAP| gives the same order: `log_speed` 1.17, then `sep_conexion` and `flare_log_peak` (~1.0 each), then the interaction (0.77).

Ablation ([07](../notebooks/07_interpretacion_y_errores.ipynb) §5):

| Variant | TSS CV | TSS test | PR-AUC test |
|---|---|---|---|
| Final model | 0.743 | 0.750 | 0.509 |
| No flare | 0.729 | 0.757 | 0.528 |
| No connection | **0.632** | 0.736 | 0.484 |
| No half-angle | 0.692 | 0.728 | 0.493 |
| + `proton_fondo_rel` (proton background) | 0.765 | 0.787 | 0.509 |

Removing connection hurts the most in cross-validation. The flare adds little on test but is kept because it is physical and stable in CV. The proton background helps but is not in the real-time model.

> These numbers come from the notebook version of the model. The shipped real-time export uses the automatic DONKI flare and differs slightly. The validation figures above are the ones for the shipped model.

### SEP v2: data

- **Sources:** DONKI CME first analyses, DONKI flares (FLR) and SEP notifications, GOES > 10 MeV protons (5-min), the NOAA SPE list, and OMNI. Details in [data-sources.md](data-sources.md).
- **Label `y`:** 1 if a > 10 MeV ≥ 10 pfu event (89 in total) starts within 24 h after the CME. Each event is credited to the fastest CME in the 24 h before its onset.
- **Excluded rows:** `sin_dato` (no proton data, 111) and `evento_en_curso` (an event already running, 367).
- **File:** `ml/data/processed/dataset_sep_v2.parquet`, 10,272 rows × 42 columns, one row per CME, built in [03](../notebooks/03_dataset.ipynb) (column dictionary in §5).

| Split | Dates | Rows | Positives |
|---|---|---|---|
| Fit (`ajuste`) | 2010–2019 | 2,710 | 38 |
| Calibration (`calibración`) | 2020–2022 | 1,574 | 7 |
| Test (`prueba`) | 2023 → Jul 2026 | 5,179 | 38 |
| Later (`posterior`) | Aug 2026 → | 331 | 1 |

v2 is fitted on fit + calibration, within its scope: 45 positives.

**Sample rows** (raw columns before the transforms above; `sep_conexion` is in degrees here and is divided by 180 in the model):

| id | speed | half_angle | lon_fuente | sep_conexion | flare_auto_log_peak | tiene_flare | particion | y |
|---|---|---|---|---|---|---|---|---|
| 2026-07-30T16:53:00-CME-001 | 1580 | 37 | 65 | 7.0 | −4.72 | 1 | prueba | 1 |
| 2026-11-06T16:15:00-CME-001 | 902 | 45 | −173 | 129.0 | NaN | 0 | posterior | 0 |
| 2026-11-07T09:36:00-CME-001 | 507 | 26 | 168 | 110.0 | NaN | 0 | posterior | 0 |

The first is a fast CME from the western limb, well connected and with a flare, and it was followed by an event. The other two come from the far side and are poorly connected.

### SEP v2: notebooks

- [03](../notebooks/03_dataset.ipynb): builds the dataset and the label.
- [05](../notebooks/05_baselines.ipynb): baselines (climatology, physical rule, speed-only rule, v1 replica).
- [06](../notebooks/06_modelo.ipynb): logistic regression vs monotone gradient boosting, and the chosen model.
- [07](../notebooks/07_interpretacion_y_errores.ipynb): physics checks, permutation importance, SHAP, ablation, errors.
- [11](../notebooks/11_validacion_produccion.ipynb): comparison with the SWPC forecast and lead time.

## Platt calibration

- **What:** p_cal = σ(a·logit(p) + b), fitted on 2023–2024 and checked on 2025 → July 2026. Values: a = 1.0707, b = −0.5124 (`sep_v2.json` → `calibration`).
- **Why Platt:** it is monotone, so it never reorders CMEs or changes their levels. It has two parameters, which suits few events.
- **Why not isotonic regression:** it needs many more events per bin. With about 20 events in the fit window it would overfit into steps.
- **Result:** BSS rises from 0.285 to 0.319, but on only 8 events. It is stored and logged (`sep_risk.p`, shadow mode), and the UI does **not** show percentages until shadow mode has ≥ 20 events.
- **Input:** SEP v2's p only. **Data:** the `dataset_sep_v2.parquet` test rows from 2023–2024 (fit) and 2025 → July 2026 (check).
- **Notebook:** [14](../notebooks/14_atribucion_calibracion.ipynb).

## Flare alert (two passes)

- **What:** an early warning that does not wait for the CME analysis.
  - **Fast pass:** when a ≥ M1 flare ends, log10(peak flux) and log10(duration) give a probability; above the medium threshold the alert is **pending**.
  - **Located pass:** when DONKI publishes the flare's location (hours later), a second logistic model that includes magnetic connection either **confirms** or **withdraws** it.
- **Why:**
  - X-ray flares are seen within minutes, whereas DONKI's CME first analysis takes a median of ~12 h.
  - Flare class and duration carry most of the early signal.
  - The location removes badly connected eastern flares.
- **Why two passes and not one:**
  - The fast pass alone warns 23 of 39 events early, but with ~80 false alarms per year, more than v2's 61.
  - The located pass alone arrives too late.
  - Two passes keep the early warnings and withdraw most bad ones: 23 of 39 warned (median 3.6 h ahead), 56 persistent false alarms per year.
- **Why not more data:** adding cycle 23 (1996–2009, from 30 to 101 positives) left both coefficients and results unchanged. The limit is information, not sample size.
- **Physical ceiling:** only 63 of 89 events have a ≥ M1 flare in the previous 24 h.
- **Notebook:** [12](../notebooks/12_alerta_fulguracion.ipynb) (designs, cycle 23, two-pass evaluation in §8).

### Flare alert: features

Both are logistic regressions on standardised inputs, trained on 2010–2022.

| Feature | Definition | Fast pass coef | Located pass coef |
|---|---|---|---|
| `log_flux` | log10 GOES X-ray peak flux (W/m²); only flares ≥ M1 (1e-5) | +1.010 | +0.867 |
| `log_dur` | log10 duration (min), clipped to 1–720, 20 if unknown | +0.777 | +0.855 |
| `sin_ubicacion` | 1 if the location is unknown | — | −0.081 |
| `sep_conexion` | connection distance / 180, as in SEP v2 | — | −0.939 |
| `log_flux_x_sep` | (`log_flux` + 4) × `sep_conexion` | — | +0.803 |
| Intercept | | −4.370 | −5.273 |

- **Levels:** fast pass medium ≥ 0.0388, high ≥ 0.353. Located pass medium ≥ 0.0330, high ≥ 0.251.
- **Most important** (out-of-fold TSS on 2010–2022, [12](../notebooks/12_alerta_fulguracion.ipynb)): flare class alone 0.619, plus duration 0.661 (fast pass), plus connection 0.710 (located pass). Proton background and its slope added nothing.

### Flare alert: data

- **Source:** NOAA SWPC daily event reports (≥ M1 flares), GOES protons for the label.
- **Label `y`:** a > 10 MeV ≥ 10 pfu event starts within 24 h of the flare peak.
- **File:** `ml/data/processed/flares_m.parquet`, 2,901 rows × 24 columns, one row per flare. The cycle-23 test is in `flares_m_ciclo23.parquet` (1,576 flares, 72 positives).
- **Splits:** fit 714 flares / 25 positives, calibration 220 / 5, test 1,718 / 32.

**Sample rows** (`sep_conexion` in degrees):

| id | peak (UTC) | flux | dur_min | log_flux | log_dur | sep_conexion | particion | y |
|---|---|---|---|---|---|---|---|---|
| 20260905-7430 | 2026-09-05 15:18 | 1.0e-5 | 23 | −5.00 | 1.36 | 7.0 | posterior | 1 |
| 20261119-8100 | 2026-11-19 13:24 | 2.4e-5 | 16 | −4.62 | 1.20 | 41.4 | posterior | 0 |
| 20261119-8110 | 2026-11-19 13:59 | 1.1e-5 | 7 | −4.96 | 0.85 | 1.5 | posterior | 0 |

## SGP4: satellite positions

- **What:** the standard analytical propagator for NORAD general perturbations elements, the ones CelesTrak publishes. It runs in a Web Worker for about 17,000 objects.
- **Why:** the elements are fitted **for SGP4**, so any other propagator applied to them would be less accurate. It is fast enough for every satellite at frame rate.
- **Why not numerical propagation:** it would need force models and initial states that are not public for most satellites.
- **Limit:** accuracy degrades days to weeks from the element epoch. Past dates use current elements, and the UI labels them "approximate positions (current TLEs)". Between worker ticks, positions are extrapolated with a gravity term (≤ 20 s) to keep motion smooth.

## Tilted dipole exposure

- **What:** Earth's field approximated as a dipole tilted to the geomagnetic pole (80.8° N, −72.8°). For each satellite, the share of 24 h spent on field lines beyond the cutoff (L ≥ 5.6 on a quiet day), where solar protons can reach.
- **Why:**
  - It captures the first-order geometry: GEO is always exposed, polar LEO only over the caps, and low-inclination LEO is shielded.
  - It is cheap enough for every satellite in the browser.
  - The L-shell matches the Python in notebook [08](../notebooks/08_exposicion_orbital.ipynb) to 5 decimals. The notebook keeps its original L ≥ 4 threshold.
- **Why not IGRF + Tsyganenko:**
  - They are more accurate, especially in storms and at the South Atlantic Anomaly.
  - But they cost orders of magnitude more per sample (17,000 satellites × 144 samples) and need real-time solar-wind drivers.
  - The extra precision is below the uncertainty of the hazard itself, which only comes as a level.
- **Limit:** a centred dipole has no South Atlantic Anomaly, where 56 % of Flying Laptop's upsets happened. Shielding is ignored.

## Storm cutoff by Kp

- **What:** the invariant latitude where solar protons start to get in: **Λc = 66° − Kp**, with Kp clamped to 1–9. That is 65° (L ≥ 5.6) on a quiet day, 60° (L ≥ 4) at Kp 6 and 57° (L ≥ 3.4) at Kp 9.
- **Why:** it is the line through the SAMPEX measurements for 29–64 MeV protons, 65° at Kp 1 and 60° at Kp 6 (Smart and Shea 2003, as cited by [Dmitriev et al. 2010](https://arxiv.org/pdf/1305.6710)). Kp is available in real time and is already on screen.
- **Why not the earlier rule (60° − 1.5°·(Kp − 2)):** it was our own approximation and put the limit 5° too low on quiet days and 6° too low at Kp 6, so it exposed too many satellites.
- **Why not a Dst fit:** Dst is not in the feeds the app reads, and the published fits disagree: 64.2° + Dst/19.11 (Leske et al. 2001) and 63.6° + Dst/35.7 (Birch et al. 2005).
- **Why not a full cutoff-rigidity model:** it needs a storm-time magnetosphere model (see above).
- **Limits:**
  - above Kp 6 it is an extrapolation. In the deepest storms the Dst fits go lower: at Dst −400 nT they give 43° and 52°, against 57° here, so exposure may be **understated** in extreme storms. Flying Laptop's upsets outside the polar caps rose 3.7× in September 2017;
  - lower-energy protons are stopped at higher latitudes, and the day–night asymmetry (about 1.5°) is ignored.

## Fleet risk per CME

- **What:** for one CME, it combines the CME's SEP v2 level with each satellite's exposure into a level per satellite, grouped by zone: geostationary, medium/high orbit, polar low orbit, shielded low orbit.
- **Why:** it answers "who is at risk from this event", using the same rule as the satellite card, so the two always agree on the level.
- **Design choices:**
  - the exposure profiles are computed once per session in a worker, so re-scoring another CME or storm Kp is instant;
  - the cutoff uses the highest Kp of any DONKI storm **under way in the 24 h after launch**, the same window SEP v2 predicts. A storm counts if it starts within 24 h of the launch, before or after;
  - the storm the CME itself causes usually arrives later (30 to 95 h after launch for the 10 medium or high CMEs with a linked storm in the curated cases), so it is shown as a separate note and does not change the list;
  - satellites launched after the CME are excluded.
- **Limit:** it uses the current orbits, which is acceptable because exposure depends on inclination and height, which change little. DONKI gives the start and peak Kp of a storm but the app does not read its end, hence the 24 h rule. Protons that last for days can meet the later storm, which the note says.

## Drag increase (NRLMSIS table)

- **What:** air density at the satellite's height relative to a quiet day (Kp 1), read from a table of NRLMSIS 2.1 ratios: 28 Kp values × 9 heights (200–1,000 km), interpolated in the logarithm.
- **How the table is made:** `ml/scripts/drag_table.py` runs NRLMSIS 2.1 (`pymsis` 0.13.0) at F10.7 = 150 with a sustained ap, and averages over the globe, four seasons and four hours of the day. `uv run --script ml/scripts/drag_table.py` regenerates `frontend/src/lib/dragTable.json`.
- **Why:**
  - Drag is the main storm effect on low orbits; Starlink lost 38 satellites in February 2022 at Kp 5.
  - A ratio relative to a quiet day cancels most of the model's absolute error.
  - It needs only Kp, which is already on screen, and the browser only reads a 2 kB table.
- **Why not the earlier Jacchia-style formula:** it assumed pure atomic oxygen at a single temperature. Above about 600 km helium and hydrogen take over, so it overstated storms badly:

| Height | Kp 7: old formula | Kp 7: NRLMSIS | Kp 9: old formula | Kp 9: NRLMSIS |
|---|---|---|---|---|
| 400 km | 2.6 | 1.7 | 6.0 | 3.4 |
| 550 km | 4.1 | 2.1 | 14 | 4.9 |
| 700 km | 6.2 | 2.3 | 30 | 6.4 |
| 900 km | 10 | 2.0 | 77 | 6.1 |

- **Why not JB2008:** it needs extra solar indices that the app does not read.
- **Check:** NRLMSISE-00 gives the same ratios within 17 %.
- **Limits:**
  - F10.7 is fixed at 150. At 550 km and Kp 9 the factor is ×11.6 at F10.7 = 70, ×7.7 at 100, ×4.9 at 150 and ×3.8 at 200, so it is **understated** when the Sun is less active;
  - NRLMSIS is itself a model and can fall short in the largest storms;
  - it is a global mean, not the density at the satellite's position.

## WSA-Enlil arrival time (external)

- **What:** NASA CCMC's MHD model of the solar wind and CME propagation. DONKI publishes its estimated shock arrival; we show the latest run.
- **Why:** it is the operational model used by NOAA and NASA forecasters, and its output is public.
- **Why not our own drag-based model:** it would not beat Enlil, and a second, competing arrival time would confuse users.
- **Limit:** typical errors are about ±10 h. The UI labels it "estimated (WSA-Enlil, DONKI), not measured".

## NOAA G and S scales (official rules)

- **What:**
  - G1–G5 from Kp ≥ 5…9;
  - S1–S5 from >10 MeV flux ≥ 10…10⁵ pfu;
  - the now card maps them to drag risk (G) and radiation risk (S, combined with SEP v2).
- **Why:** they are the official scales that operators and the press use. Reusing them keeps the app consistent with every other source.

## Aurora ovals

- **What:** two rings around the magnetic poles whose size and opacity grow with Kp (outer colatitude 23° + 2°·Kp).
- **Why:** a visual cue that the magnetosphere is disturbed, tied to a measured index.
- **Why not OVATION Prime:** the oval is decorative context, not a forecast; it is drawn only from far away.

---

## Retired

| Model | What it was | Why retired |
|---|---|---|
| v1 hazard model (`hazard-v1`) | Logistic models for protons, electrons and Kp ≥ 5 per CME, in shadow mode | Its label mixed hazards and the replica reached only TSS 0.45. Retired in #130, replaced by SEP v2. Label replica in [03](../notebooks/03_dataset.ipynb), TSS in [05](../notebooks/05_baselines.ipynb) and [11](../notebooks/11_validacion_produccion.ipynb). |
| Prototype models A–D (`backend/data/models/modelo_*.json`) | First-prototype models: flare M/X (A), impact, transit quantiles and Kp (B), decay (C), anomaly ESD/ECEMP (D) | Not loaded by any code. Kept only for reference; D used labels that cannot be tied to CMEs. No notebook in this repo. |

## Not shipped (tested)

| Study | Why not | Where |
|---|---|---|
| Event intensity (peak pfu) | No gain over climatology (0.534 vs 0.541 dex MAE) | [13](../notebooks/13_intensidad.ipynb) |
| P(≥ 100 MeV given a SEP) | No better than the base rate | [13](../notebooks/13_intensidad.ipynb) |
| v2.1 with DONKI-linked labels | +0.009 TSS, worse BSS | [14](../notebooks/14_atribucion_calibracion.ipynb) |
