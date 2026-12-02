# Models

Every model the app runs or depends on, with:
- what it does;
- why it is used;
- why this one and not the alternatives;
- how it was validated;
- where it lives.

Constants and formulas are in [science-and-techniques.md](science-and-techniques.md). The history behind each choice is in [decisions.md](decisions.md).

> **Rule:** adding, changing, retraining or retiring a model updates this file **in the same PR**: a new card, a changed card, or a move to "Retired". See `AGENTS.md` → "Keeping docs in sync".

## At a glance

| Model | Type | Question it answers | Shown on the web | Code |
|---|---|---|---|---|
| [SEP v2](#sep-v2-cme--proton-event-risk) | Logistic regression (ours) | Will this CME bring a solar proton event within 24 h? | Yes: low/medium/high per CME | `backend/src/sentinel/sep.py`, `sep_v2.json` |
| [Platt calibration](#platt-calibration) | Logistic recalibration (ours) | What probability does SEP v2's score really mean? | No (API and shadow only) | `sep_v2.json` → `calibration` |
| [Flare alert, fast pass](#flare-alert-two-passes) | Logistic regression (ours) | Will this flare bring a proton event? (minutes after the flare) | Yes: "pending" alert | `sep_flare_v1.json` |
| [Flare alert, located pass](#flare-alert-two-passes) | Logistic regression (ours) | Same, once DONKI gives the source location | Yes: "confirmed" / "withdrawn" | `sep_flare_loc_v1.json` |
| [SGP4](#sgp4-satellite-positions) | Analytical orbit propagator (standard) | Where is each satellite now? | Yes: globe | `frontend/src/orbits/` (satellite.js) |
| [Tilted dipole exposure](#tilted-dipole-exposure) | Physics approximation (ours) | How much of the day is a satellite outside the magnetic shield? | Yes: satellite card, CME card | `frontend/src/lib/exposure.ts` |
| [Storm cutoff](#storm-cutoff-by-kp) | Empirical approximation (ours) | How far does a storm widen the exposed region? | Yes | `lOpen` in `exposure.ts` |
| [Fleet risk per CME](#fleet-risk-per-cme) | Rule over the two above (ours) | Which satellites would this CME put at risk, by zone? | Yes: CME card | `frontend/src/lib/fleetRisk.ts` |
| [Jacchia-style drag](#jacchia-style-drag) | Empirical atmosphere (ours, simplified) | How much denser is the air at this height during this storm? | Yes: now card, satellite card | `frontend/src/lib/drag.ts` |
| [WSA-Enlil](#wsa-enlil-arrival-time-external) | MHD heliosphere model (NASA CCMC, external) | When will the CME reach Earth? | Yes: arrival and countdown | read from DONKI |
| [NOAA G and S scales](#noaa-g-and-s-scales-official-rules) | Official thresholds | How strong is the storm or radiation now? | Yes | `backend/src/sentinel/spaceweather.py`, `lib/status.ts` |
| [Aurora ovals](#aurora-ovals) | Empirical rule (ours) | Where is the aurora likely? | Yes: globe | `frontend/src/globe/aurora.ts` |

---

## SEP v2: CME → proton-event risk

- **What:** probability that a CME is followed by a >10 MeV ≥ 10 pfu proton event (NOAA S1) within 24 h, shown as low/medium/high.
- **Inputs:** only what exists in real time after DONKI's first analysis:
  - speed and half-angle;
  - magnetic connection to Earth (Parker spiral, wind fixed at 400 km/s);
  - peak of the automatic DONKI flare around launch;
  - a speed × connection term.
- **Why this target:** no public dataset says "CME X damaged satellite Y", so the model predicts the **physical hazard**. Orbital physics then says who is exposed. Notebook 09 shows the hazard matters: TDRS-1 and Flying Laptop had 2.2× more upsets on SEP days.
- **Why a logistic regression:**
  - There are 45 positive events for training. A model with seven physically meaningful terms generalises better than a flexible one.
  - Its partial effects can be checked against physics: faster, wider, brighter flare and better connected all raise the risk. Notebook 07 asserts this.
  - It can be evaluated with stdlib in a Vercel function from seven coefficients, with parity to sklearn tested. No ML runtime is deployed.
- **Why not the alternatives:**

| Alternative | Result | Why not |
|---|---|---|
| Climatology (base rate) | TSS 0 | Baseline only |
| Physical rule (≥ 750 km/s and western source) | TSS 0.61 | Worse; no ranking |
| Speed-only rule (≥ 750 km/s) | TSS 0.69, 256 false alarms per year | Close in TSS, but 4× more false alarms and no ranking |
| v1 (prototype, its features and label) | TSS 0.45 | Label mixed hazards; superseded |
| Monotone gradient boosting | TSS 0.74, PR-AUC 0.40, BSS 0.12 | No better, worse calibrated, needs an ML runtime |
| v2.1 (trained on DONKI-linked labels) | +0.009 TSS, worse BSS | Gain too small to change the shipped model |
| SWPC official proton forecast | MCC 0.18 vs 0.31 | It is the benchmark v2 beats |

- **Validation** (test 2023 → July 2026, 38 events, never used to choose):
  - TSS 0.71 (0.81 judged with DONKI-linked attribution), PR-AUC 0.49;
  - the high level catches 26 of 38 events, with 26 % precision.
- **Why levels and not percentages:** in cycle 25, DONKI's speed scale shifted. Between 0.15 and 0.35 announced probability, events happen about 3× less often than announced, so a percentage would overpromise.
- **Known limit:** it is a ranking after the CME is analysed, not an early warning. 27 of 38 events start before the first analysis exists. The flare alert covers the early part.

## Platt calibration

- **What:** p_cal = σ(a·logit(p) + b), fitted on 2023–2024 and checked on 2025 → July 2026.
- **Why Platt:** it is monotone, so it never reorders CMEs or changes their levels. It has two parameters, which suits few events.
- **Why not isotonic regression:** it needs many more events per bin. With about 20 events in the fit window it would overfit into steps.
- **Result:** BSS rises from 0.285 to 0.319, but on only 8 events. It is stored and logged (`sep_risk.p`, shadow mode), and the UI does **not** show percentages until shadow mode has ≥ 20 events.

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

## SGP4: satellite positions

- **What:** the standard analytical propagator for NORAD general perturbations elements, the ones CelesTrak publishes. It runs in a Web Worker for about 17,000 objects.
- **Why:** the elements are fitted **for SGP4**, so any other propagator applied to them would be less accurate. It is fast enough for every satellite at frame rate.
- **Why not numerical propagation:** it would need force models and initial states that are not public for most satellites.
- **Limit:** accuracy degrades days to weeks from the element epoch. Past dates use current elements, and the UI labels them "approximate positions (current TLEs)". Between worker ticks, positions are extrapolated with a gravity term (≤ 20 s) to keep motion smooth.

## Tilted dipole exposure

- **What:** Earth's field approximated as a dipole tilted to the geomagnetic pole (80.8° N, −72.8°). For each satellite, the share of 24 h spent on field lines with L ≥ 4, where solar protons can reach.
- **Why:**
  - It captures the first-order geometry: GEO is always exposed, polar LEO only over the caps, and low-inclination LEO is shielded.
  - It is cheap enough for every satellite in the browser.
  - It matches the Python in notebook 08 to 5 decimals.
- **Why not IGRF + Tsyganenko:**
  - They are more accurate, especially in storms and at the South Atlantic Anomaly.
  - But they cost orders of magnitude more per sample (17,000 satellites × 144 samples) and need real-time solar-wind drivers.
  - The extra precision is below the uncertainty of the hazard itself, which only comes as a level.
- **Limit:** it underestimates exposure during storms; see the storm cutoff below. Shielding is ignored.

## Storm cutoff by Kp

- **What:** the invariant cutoff latitude drops 1.5° per Kp step above 2 (60° at quiet times), so the open region grows from L ≥ 4 to about L ≥ 2.4 at Kp 9.
- **Why:** observed cutoffs move equatorward in storms, in line with Leske et al. (2001). In September 2017, Flying Laptop tripled its upsets outside the polar caps. Kp is available in real time and is already on screen.
- **Why not a full cutoff-rigidity model:** it needs a storm-time magnetosphere model (see above). The linear Kp rule gets the size of the effect right at negligible cost.

## Fleet risk per CME

- **What:** for one CME, it combines the CME's SEP v2 level with each satellite's exposure into a level per satellite, grouped by zone: geostationary, medium/high orbit, polar low orbit, shielded low orbit.
- **Why:** it answers "who is at risk from this event", using the same rule as the satellite card, so the two always agree on the level.
- **Design choices:**
  - the exposure profiles are computed once per session in a worker, so re-scoring another CME or storm Kp is instant;
  - the cutoff uses the Kp of the storm that DONKI links to that CME;
  - satellites launched after the CME are excluded.
- **Limit:** it uses the current orbits, which is acceptable because exposure depends on inclination and height, which change little.

## Jacchia-style drag

- **What:**
  - exospheric temperature from Kp (Jacchia 1970 form, with F10.7 fixed at 150);
  - an isothermal atomic-oxygen scale height;
  - density at the satellite's height relative to a quiet day (Kp 1).
- **Why:**
  - Drag is the main storm effect on low orbits; Starlink lost 38 satellites in February 2022 at Kp 5.
  - A ratio relative to a quiet day cancels most of the model's absolute error.
  - It needs only Kp, which is already on screen, and runs instantly.
- **Why not NRLMSIS or JB2008:** both are the reference models, but they need F10.7 and its 81-day mean, Ap history and (JB2008) extra solar indices, plus a heavier implementation. The simplified model is within a factor of about 2 of observed storm enhancements (×2.6 at 400 km for Kp 7).
- **Limit:** order of magnitude only.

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
| v1 hazard model (`hazard-v1`) | Logistic models for protons, electrons and Kp ≥ 5 per CME, in shadow mode | Its label mixed hazards and the replica reached only TSS 0.45. Retired in #130, replaced by SEP v2. |
| Prototype models A–D (`backend/data/models/modelo_*.json`) | First-prototype models: flare M/X (A), impact, transit quantiles and Kp (B), decay (C), anomaly ESD/ECEMP (D) | Not loaded by any code. Kept only for reference; D used labels that cannot be tied to CMEs. |

## Not shipped (tested)

| Study | Why not | Where |
|---|---|---|
| Event intensity (peak pfu) | No gain over climatology (0.534 vs 0.541 dex MAE) | notebook 13 |
| P(≥ 100 MeV given a SEP) | No better than the base rate | notebook 13 |
| v2.1 with DONKI-linked labels | +0.009 TSS, worse BSS | notebook 14 |
