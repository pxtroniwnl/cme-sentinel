---
name: build-placeholder
description: Run the local equivalent of the CI `build-placeholder` job — type-checks and builds the Vite/Cesium web app and imports the FastAPI app to prove it loads. Use after touching TypeScript, Vue components, Cesium code, API routers, or before opening a PR. Replaces the CI job, which is a placeholder echo and compiles nothing.
---

# build-placeholder

The CI job named `build-placeholder` in `.github/workflows/ci.yml` is a placeholder:

```bash
echo "CI básico listo. Tests/build avanzados se activarán en Fases 2–5"
```

It compiles nothing, so a green `build-placeholder` on GitHub means **nothing**. This
skill runs the real thing locally.

## Run it

```bash
# 1. Web: type-check + bundle + copy the Cesium runtime
cd apps/web && npm run build

# 2. API: prove the FastAPI app imports and its routes register
cd ../.. && source .venv/bin/activate
python -c "from apps.api.main import app; print('routes:', len(app.routes))"
```

Both must exit `0`.

## What `npm run build` covers

Per `apps/web/package.json` it is `tsc -b && vite build && npm run copy:cesium`:

- `tsc -b` — TypeScript project build (type errors fail here).
- `vite build` — production bundle into `apps/web/dist/`.
- `copy:cesium` — copies `node_modules/cesium/Build/Cesium` into `dist/cesium`, so
  the globe has its runtime assets. A missing Cesium copy is a silently broken globe,
  not a build error.

Expect roughly 15 s cold and a large `index-*.js` (the 4 MB bundle is normal — it is
mostly Cesium).

## Gotchas

- `apps/web/dist/` is git-ignored. A successful build leaves uncommitted churn only
  if something bypassed `.gitignore`; otherwise the tree stays clean.
- Run `npm ci` (not `npm install`) if `node_modules/` is missing or stale. The repo
  does **not** commit `package-lock.json`, so `npm ci` will fail — use `npm install`.
- Building does not need `data/`. If the API import fails on missing parquet, that is
  an environment problem (the `data/` symlink target is not mounted), not a code bug.
