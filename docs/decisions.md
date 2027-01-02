# Decision log

Every change, evaluation or decision, newest first. Each entry has:
- **what** was changed or evaluated;
- the **result** (numbers);
- the **decision**;
- **why**.

Add a new entry with every PR that changes behaviour, a model, data or the docs structure, and every time a notebook is added or re-run with a new conclusion. Never edit an old entry to change its conclusion; add a new one that supersedes it.

## Notebooks: what each one asked and decided

| Notebook | Question | Finding | Decision it drove |
|---|---|---|---|
| 01 ingest | Do we have the data for a proton-event label and real-time features? | DONKI CME/FLR/SEP since 2010; GOES-13/15 EPEAD to 2020-02 and GOES-16/19 SGPS from 2020-11; NOAA SEP list; OMNI. Gaps documented. | Build our own label from GOES rather than trust one catalogue |
| 02 SEP label | What exactly is "an event", and why that target? | 89 events (>10 MeV ≥ 10 pfu); recovers 84 of 86 NOAA events; 86 of 89 confirmed by NOAA or DONKI | The target is the physical hazard (SEP), not satellite damage, which has no public label |
| 03 dataset | Which CME caused each event, and how do we split by time? | Rule "fastest CME in the previous 24 h": 84 positives / 9,794 CMEs (0.9 %). Splits: fit 2010–2019, calibration 2020–2022, test 2023 → July 2026. | Time-ordered splits, no leakage; one row per CME with first-analysis inputs only |
| 04 EDA | Do the physical hypotheses hold? | Speed, width, flare and western connection all raise the rate; the velocity scale shifts in cycle 25 (2–3× more ≥ 1000 km/s CMEs); DONKI backfilled 2010–2012 | Universe: speed ≥ 500 and half-angle ≥ 20; log speed; a speed × connection term |
| 05 baselines | What must a model beat? | Climatology 0; physical rule (≥ 750 km/s, west) TSS 0.61; speed-only rule 0.69; v1 replica 0.45 | Every model is judged against these on the same test set |
| 06 model | Logistic or gradient boosting? | Logistic v2: TSS 0.75, PR-AUC 0.51, BSS 0.30; monotone GBM: 0.74 / 0.40 / 0.12 | Ship the logistic: with 45 training positives, explicit physics generalises better |
| 07 interpretation | Does it respect physics, and where does it fail? | Partial dependences are physical (with 2000 km/s, p goes from 0.70 well connected to 0.01 badly connected). 5 of 8 misses and ~40 of 205 false alarms come from attribution or the 24 h window. | Keep the model; the weak spot is the label, revisited in notebook 14 |
| 08 orbital exposure | Which satellites does an event reach? | Tilted dipole, L ≥ 4 open; GEO is always exposed, ISS ≈ 0–10 %, polar LEO ≈ 15–50 % | Stage 2 is physics, not ML; ported to `frontend/src/lib/exposure.ts` |
| 09 anomaly validation | Does high proton flux mean more electronic upsets in real satellites? | TDRS-1 2.2× (p = 7·10⁻⁵⁹), Flying Laptop 2.2× in the polar caps (p = 6·10⁻⁵), NCEI multi-satellite 1.7×; ESD does not respond | The exposure framing is justified; never claim damage |
| 10 final report | Summary of 01–09 and everything after | See `notebooks/10_informe_final.md` | Living report, updated with every phase |
| 11 production check | Is it good enough for production, against SWPC? | MCC 0.31 vs SWPC 0.18; 57 vs 170 false alarms per year; but 27 of 38 events start before the prediction exists | Publish as a post-CME risk ranking, not as an early warning; look for a faster trigger |
| 12 flare alert | Can a flare (seen in minutes) warn earlier? | Fast pass: 23 of 39 warned early, ~80 false alarms per year; adding cycle 23 does not help; two passes: 23 of 39 with 56 persistent false alarms per year | Ship the two-pass alert (criteria met); the single fast pass alone stayed in shadow |
| 13 intensity | Can we predict how strong the event will be, or ≥ 100 MeV? | No gain over climatology (0.534 vs 0.541 dex); ≥ 100 MeV Brier matches the base rate | Not shipped; documented as a limit |
| 14 attribution + calibration | Is the label hurting the model? Can we calibrate without touching the test? | With DONKI links, the same v2 scores TSS 0.81 vs 0.71; v2.1 only gains +0.009 TSS; Platt raises BSS 0.285 → 0.319 on 8 events | Keep v2; ship the calibration internally; no percentages yet |
| `ngdc_spacecraft_anomalies` | What do operators' anomaly reports contain? | The only public source with cause (`ADIAG`) and symptom; ends in 1994 | Used only for validation, never as a label |

## Log

### 2027-01-01 · Drag, magnetic cutoff and timing of the exposure
- **What:** a theory review found two physics errors and one timing mismatch, and some claims stated too strongly.
  - **Drag:** the Jacchia-style formula assumed pure oxygen. Against NRLMSIS 2.1 it gave ×14 instead of ×4.9 at 550 km and Kp 9, and ×77 instead of ×6.1 at 900 km. It is now a table of NRLMSIS ratios.
  - **Cutoff:** ours was 60° on quiet days and 54° at Kp 6. Measurements for 29–64 MeV protons give 65° and 60° (Smart and Shea 2003, cited in Dmitriev et al. 2010). It is now Λc = 66° − Kp.
  - **Timing:** SEP v2 predicts the 24 h after launch, but the list of satellites used the peak Kp of the storm that arrives 30 to 95 h later. It now uses the storms under way in those 24 h and mentions the later one in a note.
  - **Claims:** the README and `models.md` now say that the TSS is not clearly better than the speed-only rule, that the SWPC comparison is not like for like, that the test years were reused, and that SEP v2 flags only 9 of 38 events before onset.
- **Result:** over the 17,033 satellites in the catalog, for a high-risk CME whose Kp 9 storm arrives after the first 24 h:

| Level | Before | Now |
|---|---|---|
| High | 1,193 | 746 |
| Medium | 11,820 | 6,194 |
| Low | 4,020 | 10,093 |

  The ISS goes from 19 % of the day exposed to 0 %. GPS on a quiet day goes from 100 % to 57 %.
- **Decision:** ship the three changes. F10.7 stays at 150 until a feed is added. Supersedes the formulas of 2026-12-02 (#131). Notebook 08 keeps L ≥ 4 as the record of that study.
- **Why:** the old values exaggerated both effects, and an exposure tool that flags almost every satellite is of little use. The risk now lies on the other side: above Kp 6 the cutoff is extrapolated, and the Dst fits of Leske et al. (2001) and Birch et al. (2005) go lower in extreme storms (43° and 52° at Dst −400 nT, against 57° here), so exposure may be understated there. The UI says so.

### 2027-01-01 · Honest status, shadow label and model operations
- **What:** a review of the whole project found and fixed:
  - the now card said "calm" when only Kp or only protons was missing, or when DONKI was down, and stayed on "loading" if the API failed;
  - a broken X-ray feed looked the same as "no flare alert";
  - `/api/spaceweather` fetched its feeds one after another, up to about 36 s against a 30 s limit;
  - shadow `sep24` marked every CME in the 24 h before an event as a hit, while the training label credits only the fastest one;
  - `cmeimpact.retrain` failed on a clean checkout because `ml/data/raw` did not exist, and its PR had no performance figures;
  - backend parity tests pinned numbers from the shipped coefficients, so any retrain that changed them would have failed;
  - CI did not run the ML tests or the linter; `npm audit` listed Vite (critical) and DOMPurify (high).
- **Result:** the five source states were checked in the browser with simulated failures. Re-scoring the real shadow log (104 `sep24` rows) still gives 0 positives; 5 rows excluded for data gaps in the 48 h before launch are now scored as 0, because, as in training, only an event in progress at launch excludes a source. `npm audit` reports 0.
- **Decision:**
  - "calm" needs Kp, protons and DONKI; otherwise the status is "unconfirmed";
  - shadow mode uses the training attribution;
  - parity tests use frozen copies of the models in `backend/tests/fixtures/`, and the shipped models get format and physics checks;
  - the retrain job runs the tests itself and reports old → new metrics;
  - the fit window stays at 2010–2022.
- **Why:** missing data must read as missing. With the old shadow rule, calibration would have looked wrong from the first event for reasons unrelated to the model. Widening the fit window would use up the test period, so it needs its own study.

### 2026-12-02 · Satellite card in the left column
- **What:** the satellite card moved from the bottom centre to the left column, replacing the status and filter panels while it is open, with a single-column layout (380 px).
- **Result:** checked at 1600 px on the Gannon case: the 3D model and the globe stay visible in the centre. At 390 px it is still a bottom sheet.
- **Decision:** replace the left column rather than stack on it, so nothing overlaps.
- **Why:** the centred card covered the satellite and its 3D model, which is what the user is looking at.

### 2026-12-02 · Fleet zones on the globe, desktop notice, repository button
- **What:** "Show on the globe" now colours exposed satellites by zone, and opening a zone filters the globe to it. The landing and small or touch screens say the viewer is made for a computer. The repository is linked from the top bar and the hero.
- **Result:** checked in the browser on the Nov 30 CME (Earth arrival Dec 3 12:00 UTC): the zones (GEO 570, medium/high 189, polar LEO 6,197, shielded LEO 5,862) show in their colours, and the notice appears at 390 px.
- **Decision:** zone colours reuse the regime palette where a zone matches a regime (GEO, MEO), and add orange and grey for the two LEO zones.
- **Why:** the zones were only in the card list, so the globe did not show where the exposed satellites are. On a phone the viewer is slow and hides panels, and nothing said so.

### 2026-12-02 · Features, data and notebook links in model cards
- **What:** each trained model in `docs/models.md` (SEP v2, Platt, flare alert) now lists its features with coefficients, the most important features (permutation, SHAP, ablation), the training data with splits, sample rows, and links to the notebooks behind it. The "At a glance" table has a Notebooks column. `science-and-techniques.md` links every notebook it cites and points to these cards instead of repeating them.
- **Result:** split counts and coefficients were checked against `dataset_sep_v2.parquet`, `flares_m.parquet` and the exported JSONs.
- **Decision:** a model card must say what data and which notebook produced the model.
- **Why:** readers could not trace a model back to its data and evidence without opening every notebook.

### 2026-12-02 · README rewrite and model cards
- **What:**
  - rewrote the root README: logo, what the app is, what you can do, how it works, headline results, links to every doc;
  - added `docs/models.md` with one card per model (what it does, why it is used, why not the alternatives, validation, limits);
  - removed `docs/todos.md`, whose open items moved to `architecture.md` §10.
- **Decision:** a model change is not done until `docs/models.md` is updated in the same PR (rule in AGENTS.md and CLAUDE.md).
- **Why:** the reasons behind each model were spread across notebooks in Spanish. Readers need one place that says why this model and not another.

### 2026-12-02 · Rebuild `docs/` and add docs-sync rules
- **What:** removed the old visor spec, plans, ML plan/handoff and anomaly-source note (all kept in git history), plus an untracked walkthrough HTML. Wrote architecture, data sources, science and techniques, this log, and todos. Added "Keeping docs in sync" and "Honest science" to `AGENTS.md` and a new `CLAUDE.md`.
- **Decision:** no plans or specs live in the repo. Planning goes in the PR; outcomes and reasons go here.
- **Why:** the old docs described a design that no longer matched the code, and nothing explained the numbers shown to users.

### 2026-12-02 · Satellites exposed to each CME (#134)
- **What:** the CME card lists every satellite that would be exposed, by zone and risk level. A worker computes 24 h L-shell profiles for the whole catalog once.
- **Result:** high-risk Gannon CME: 688 high / 2,721 medium / 3,148 low; about 11 s to compute in headless Chromium, then instant.
- **Decision:** show it for every CME with a SEP risk, low included (ranked by exposure). The satellite card shows the CME's risk when opened from the list.
- **Why:** the user wants to see who is at risk from a given event. Using the current orbits is acceptable because exposure depends on inclination and height, which change little; satellites launched later are excluded.

### 2026-12-02 · Build from a script, with a catalog fallback (#132, #133)
- **What:** production deploys of #130 and #131 failed (`BUILD_UTILS_SPAWN_1`) at the CelesTrak step, which returned 403. The first fix made `buildCommand` longer than Vercel's 256-character limit.
- **Decision:** move the build into `scripts/vercel-build.sh` and fall back to the catalog already in production.
- **Why:** CelesTrak rate-limits repeated downloads. The fallback keeps the original `fetched_at`, so freshness stays honest.

### 2026-12-02 · Storm-time exposure and orbital drag (#131)
- **What:** the exposure cutoff drops with Kp (Λc = 60° − 1.5°·(Kp − 2)). Jacchia-style drag gives ×1.8 / ×2.6 / ×6 at 400 km for Kp 5 / 7 / 9.
- **Decision:** ship both with explicit limits and source tags.
- **Why:** the dipole underestimates exposure in storms (Flying Laptop tripled its upsets outside the caps in September 2017), and drag is the main storm effect on low orbits. F10.7 is fixed at 150 until a real-time feed is added (see todos).

### 2026-12-02 · Retire v1, monthly retraining, drift checks (#130)
- **What:** removed the v1 hazard model and its prediction code. Added `cmeimpact.retrain` and `retrain.yml`, and a drift flag in shadow metrics (×2, n ≥ 100, ≥ 5 positives).
- **Decision:** the retrain opens a PR and never merges by itself.
- **Why:** v1 was superseded (TSS 0.45 replica). A human must review a model change.

### 2026-12-02 · Two-pass early flare alert (#129, notebook 12 §8)
- **What:** the fast flare alert is withdrawn when DONKI's location makes the located model drop below its threshold.
- **Result:** 23 of 39 warned before onset (median 3.6 h); 56 persistent false alarms per year (v2: 61).
- **Decision:** published in the now card as pending, confirmed or withdrawn.
- **Why:** it met both criteria fixed beforehand (≥ 50 % warned, false alarms ≤ v2).

### 2026-12-02 · Hybrid attribution and Platt calibration (#128, notebook 14)
- **Result:** with the DONKI-linked label, v2 scores TSS 0.81 (vs 0.71). Retraining on it (v2.1) adds +0.009 and worsens BSS. Platt (fitted 2023–2024) raises BSS from 0.285 to 0.319 on 2025–2026, with only 8 events.
- **Decision:** keep v2. Store the calibration and log calibrated p in shadow; the UI keeps levels only.
- **Why:** the "errors" were partly label errors. Eight events are too few to promise that "27 %" means 27 %.

### 2026-12-02 · Intensity and ≥ 100 MeV (#127, notebook 13)
- **Result:** ridge regression does not beat climatology (0.534 vs 0.541 dex MAE, leave-one-year-out). P(≥ 100 MeV) is no better than the base rate.
- **Decision:** not shipped.
- **Why:** the rule fixed beforehand is to ship only what beats its baseline on validation and is confirmed on test.

### 2026-12-01 · Exposure per satellite on the web (#126)
- **What:** the satellite card shows the 24 h exposure fraction, a strip, the current L and a risk level.
- **Why:** it turns "there will be protons" into "this satellite is exposed X % of the day". It matches the Python to 5 decimals.

### 2026-12-01 · Viewer for the curious public (#122–#125)
- **What:**
  - a plain-language now card;
  - a native-resolution globe with a quality governor and stable 3D models;
  - a landing page aligned with the viewer;
  - a source tag on every figure;
  - purposeful animations.
- **Why:** users could not tell what each figure was or where it came from.

### 2026-12-01 · SEP v2 on the web (#120, #121)
- **What:** a real-time variant of v2 that uses only real-time inputs (automatic DONKI flare, CME longitude, wind fixed at 400 km/s).
- **Result:** validation TSS 0.76 (final model 0.74); test TSS 0.71, PR-AUC 0.49.
- **Decision:** show low/medium/high on every CME (thresholds 0.0288 and 0.1062), with no percentage. Log it in shadow as `sep-v2-rt`. The flare alert ran in shadow only at that point.
- **Why:** it beats SWPC's forecast and v1. Calibration drifts in cycle 25, so levels are safer than percentages.

### 2026-11-17 · Production check against SWPC (#119, notebook 11)
- **Decision:** v2 is a post-CME risk ranking, not an operational early warning.
- **Why:** 27 of 38 events start before DONKI's first analysis exists.

### 2026-11-16 · SEP v2 model (#116, #117, notebooks 01–09)
- **What:** new label (our own GOES-based SEP events), new dataset and a logistic model with physical features.
- **Result:** TSS 0.75 vs 0.45 for the v1 replica. Most of the gain comes from the label (+0.28 TSS).
- **Why:** v1's label mixed hazards and was not physically grounded.

### 2026-11-08 · No public label links failures to CMEs (#115)
- **What:** reviewed every public anomaly source (NGDC, EXIS, Flying Laptop, Richardson & Cane, DONKI).
- **Decision:** model exposure to a physical hazard, not damage. Use anomalies only for validation.
- **Why:** none of the datasets states a solar cause. The ESA Anomaly Dataset has an anonymised time axis and is banned from causal analysis.
