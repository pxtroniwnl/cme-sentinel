# To do

Open work, most important first. Each item says why it matters and what gates it. When an item is done, delete it here and log the outcome in [decisions.md](decisions.md).

## Models

- [ ] **Review shadow mode at ≥ 20 new events.**
  - Confirm SEP v2's Platt calibration on live data and decide whether the UI may show percentages next to the level.
  - Re-measure the two-pass flare alert on 2027 data.
  - *Gate:* ≥ 20 scored SEP events in `shadow-log/outcomes.jsonl`.
- [ ] **Real-time F10.7 for drag.**
  - Add the SWPC F10.7 feed to `/api/spaceweather` and pass it to `lib/drag.ts` instead of the fixed 150.
  - Compare against NRLMSIS for a few storms.
  - *Why:* at solar minimum or maximum, the ×N can be off by a lot.
- [ ] **New real-time signals for intensity and ≥ 100 MeV.**
  - Test the low-energy proton background (seed population) and type II radio bursts (shock) in notebook 13.
  - *Gate:* ship only if they beat climatology in leave-one-year-out.
- [ ] **CDAW/LASCO for SEP v2 (cycle 23).**
  - Only if sample size becomes the bottleneck. So far it has not (notebook 12 showed more data did not help the flare model).

## Operations

- [ ] **Allow Actions to open PRs:** turn on *Settings → Actions → "Allow GitHub Actions to create and approve pull requests"*, or the monthly retrain cannot open its PR. The first run is the full end-to-end test.
- [ ] **Vercel MCP access:** the connector returns 403 for this project's deployments. Re-authorize it in `/mcp` with access to `cme-sentinel`; until then, use the Vercel CLI.

## Frontend

- [ ] **Bundle size:** the main chunk is ~4.2 MB (1.1 MB gzip). Lazy-load Cesium and the heavy panels.
- [ ] **One exposure sampler:** fleet risk uses 10-minute steps from load time, while the satellite card uses 5-minute steps centred on now. Unify them so the % matches between the CME list and the card.
- [ ] **Show the highlighted count:** while "Show on the globe" is on, the filter panel still shows the filtered total.
- [ ] **Lint:** 7 pre-existing warnings.
