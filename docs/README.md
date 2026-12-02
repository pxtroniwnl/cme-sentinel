# CME Sentinel documentation

CME Sentinel is a public 3D viewer for the Sun–Earth chain:
- the coronal mass ejections (CMEs) and flares the Sun throws out;
- the radiation and geomagnetic storms they cause;
- the satellites those storms put at risk.

## How the app works, in one paragraph

A Vercel deployment serves a static React + CesiumJS frontend and three small Python functions. The build pulls the active-satellite catalog from CelesTrak, and the browser propagates every orbit with SGP4 in a Web Worker. Two functions proxy NASA DONKI and NOAA SWPC:
- `/api/spaceweather` returns the latest solar wind, Kp, proton flux, NOAA scales and a two-pass flare alert;
- `/api/cme` returns the CMEs in a time window, each scored by the **SEP v2** model, a logistic regression trained in `ml/` on 2010–2022 that gives a low/medium/high risk of a solar proton event.

The frontend turns those levels into risk for each satellite with a tilted-dipole magnetic shield (exposure), an empirical upper-atmosphere model (drag), and a per-CME list of exposed satellites. A daily GitHub Action logs every prediction in shadow mode and scores it against what was observed. A monthly one retrains the models and opens a PR.

## Documents

| Document | What it covers |
|---|---|
| [architecture.md](architecture.md) | Components, deploy, endpoints, build pipeline, scheduled jobs, stored data, ML pipeline, frontend, real vs modelled, known gaps, changelog. Mermaid diagrams. |
| [data-sources.md](data-sources.md) | Every external source: URL, fields used, cadence, limits, failure behaviour, where it is used. Includes why no public dataset links a satellite failure to a CME. |
| [models.md](models.md) | Every model: what it does, why it is used, why this one and not the alternatives, how it was validated, what was retired or not shipped. **Updated in the same PR as any model change.** |
| [science-and-techniques.md](science-and-techniques.md) | Every constant, threshold, formula and technique, with its value and file. "Every number on screen" maps each figure in the UI to its origin. "Honest limits" lists what the app does not claim. |
| [decisions.md](decisions.md) | Decision log: what was changed or evaluated, the result, the decision and why. Includes the purpose of every notebook. |

Other docs that stay next to their code:
- [`../README.md`](../README.md): project overview and quick start;
- [`../ml/README.md`](../ml/README.md): the `cmeimpact` modelling package;
- [`../notebooks/10_informe_final.md`](../notebooks/10_informe_final.md): the full model report, in Spanish.

## Rules

- **Keeping docs in sync** and **Honest science** are defined in [`../AGENTS.md`](../AGENTS.md).
- Code is not done until these docs describe it.
- Every change, evaluation or decision adds an entry to [decisions.md](decisions.md).
