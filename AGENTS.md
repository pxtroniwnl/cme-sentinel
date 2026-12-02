# AGENTS.md — CME Sentinel

Contexto para agentes que trabajen en este repo. Léelo completo antes de
tocar nada. El usuario trabaja en **español**: responde en español salvo que
indique lo contrario.

## Propósito

Proyecto de investigación causal **CME → efecto satelital**: entender cómo las
eyecciones de masa coronal del Sol afectan a los satélites en órbita. El
`README.md` define el problema y documenta la arquitectura.

## Estado actual

El repo contiene:

- `README.md` — en **inglés**: el problema, la arquitectura y la organización
  de carpetas.
- `api/` — puntos de entrada de las funciones Python de Vercel. Son finos:
  solo importan `backend/`. Vercel exige que vivan en `api/` en la raíz.
- `backend/` — paquete Python `sentinel` (solo stdlib en runtime): catálogo,
  clima espacial, CMEs, modelos SEP y modo sombra. Tests en `backend/tests`.
- `frontend/` — landing y visor 3D (Vite + React + Cesium).
- `ml/` — paquete `cmeimpact` de modelado SEP v2 (entorno `uv` propio, no se despliega). Ver `ml/README.md`.
- `notebooks/` — notebooks 01–14 del modelo, en español, y el informe `10_informe_final.md`.
- `docs/` — documentación viva, en **inglés**: `README.md` (índice),
  `architecture.md`, `data-sources.md`, `science-and-techniques.md`,
  `models.md` (cada modelo: qué, por qué y por qué no otros),
  `decisions.md` (registro de decisiones).
- `scripts/vercel-build.sh` — build de Vercel.
- `AGENTS.md` (este archivo) y `CLAUDE.md`.
- `LICENSE` y `.gitignore`.

No se guardan planes ni specs en el repo: el plan va en la descripción de la
PR; el resultado y su porqué, en `docs/decisions.md`.

## Convenciones

- **No agregar comentarios** al código salvo que se pidan.
- Todos los timestamps, si aparecen, en **UTC**.

## Regla de oro

El **ESA Anomaly Dataset** tiene el **eje temporal anonimizado**: nunca
alinearlo causalmente contra eventos solares ni usarlo en análisis causal.

## Modo Autónomo (Always-Proceed / Auto-Approve)

- **Modo siempre activo:** Actuar en modo de ejecución autónoma continua.
- **Sin bloqueos ni preguntas de permiso:** Proceder directamente con la implementación, edición de archivos, comandos de terminal, pruebas y despliegues sin detenerse a pedir confirmación ("¿quieres que lo ejecute?", "¿procedo?", o esperando botones de aprobación) salvo ante acciones destructivas irreversibles (como eliminar repositorios o ramas remotas).
- **Flujo de trabajo:** Diagnosticar -> Implementar -> Ejecutar pruebas/verificaciones -> Reportar resultados directamente.

## Keeping docs in sync

Docs: follow this section. Any change to endpoints, stored data, the build
pipeline, data sources, deploy or the user journey updates `docs/architecture.md`
(diagrams + changelog) and, for data sources, `docs/data-sources.md`.

Code is not done until the docs describe it. In every PR, check:

| If you change... | Update |
|---|---|
| An endpoint, its params, status codes, cache headers or payload | `docs/architecture.md` §3 |
| Deployment, `vercel.json`, the build script, environment variables | `docs/architecture.md` §2 and §4, and the README quick start |
| A scheduled job (Vercel cron, `shadow.yml`, `retrain.yml`, `ci.yml`) | `docs/architecture.md` §5 |
| Stored data: catalog/cases JSON, model JSON schema, shadow-log files | `docs/architecture.md` §6 |
| **A model: added, changed, retrained, retired or tested and not shipped** | **`docs/models.md` in the same PR** (what it does, inputs, why it is used, why not the alternatives, validation, limits, code), plus `docs/science-and-techniques.md` for its constants and `docs/decisions.md` |
| The ML pipeline, a notebook or an exported model | `docs/architecture.md` §7 and `docs/science-and-techniques.md` |
| Routes, components, the user journey or frontend data flow | `docs/architecture.md` §8 |
| An external data source (URL, fields, cadence, limits, fallback) | `docs/data-sources.md` and `docs/architecture.md` §1 |
| A constant, threshold, formula, model or technique (levels, cutoffs, drag, quality, motion, retries) | `docs/science-and-techniques.md`, including "Every number on screen" when it is shown |
| What is measured vs estimated vs modelled | `docs/architecture.md` §9 |
| Anything that changes behaviour, a model, data, or the result of an evaluation, including a new or re-run notebook | a new entry in `docs/decisions.md` (what, result, decision, why) and a line in the `docs/architecture.md` changelog |
| Pending work or known gaps | `docs/architecture.md` §10 (add, or delete when done) |
| You find docs that no longer match the code | Fix them, or list them in `docs/architecture.md` §10 |

Mermaid diagrams must render on GitHub: no `;` inside node labels or sequence messages (it ends the statement), and validate them with `mermaid.parse` before committing.

## Honest science (part of the product)

- The UI says **"exposure risk"**, never "damage" or "this satellite will fail".
- Every figure carries a source tag that says whether it is measured,
  curated, an official rule, a physics model or a statistical model.
- Model output is shown as **levels** (low/medium/high). No percentages until
  shadow mode confirms the calibration.
- Estimates and approximations are labelled as such: WSA-Enlil arrival,
  positions on past dates (current TLEs), dipole exposure, Jacchia-style drag.
- If a source is down, show "no data"; never invent or carry a placeholder value.
- Nothing ships unless it beats its baseline on data not used to choose it.
  What did not beat it is documented in `docs/decisions.md`, not hidden.
- The ESA golden rule above is never broken.

