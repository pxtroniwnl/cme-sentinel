# Roadmap

El roadmap vive como **Milestones + Issues** en GitHub. Este archivo es solo un índice de alto nivel para facilitar la navegación.

> **Nota:** El estado de completado se actualiza automáticamente cuando se cierran los Issues vinculados a cada Milestone.

## Fases

| Fase | Milestone | Enlaces | Alcance |
|---|---|---|---|
| **Fase 0** | Root docs + convenciones Git | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/0) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%220%22) | README.md/es, SECURITY.md, CODE_OF_CONDUCT.md, .editorconfig, pre-commit, commitlint, markdownlint |
| **Fase 1** | GitHub + CI/CD | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/1) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%221%22) | Plantillas Issues/PR, CODEOWNERS, Workflows CI/docs/release |
| **Fase 2** | Monorepo scaffolding | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/2) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%222%22) | apps/api, apps/web, packages/core/data-access/schemas, infra, tests, Makefile |
| **Fase 3** | Core físico (testeable) | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/3) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%223%22) | Cono, propagación, incertidumbre (ADR-0005), riesgo drag/SEP (ADR-0003), TLE ±7d (ADR-0004). Sin I/O |
| **Fase 4** | Data access + schemas | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/4) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%224%22) | Lectores Parquet (OMNI/DONKI/gp_history) con gotchas, Redis cache determinista, Pydantic↔TS |
| **Fase 5** | API (Time Machine + trazabilidad) | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/5) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%225%22) | Routers, services, ingest APScheduler, OpenAPI, trazabilidad tleSource/tleEpoch/deltaDaysToTle |
| **Fase 6** | Frontend (CesiumJS + incertidumbre) | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/6) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%226%22) | Time Machine, conos con borde difuminado + franja min–max, capas drag/SEP independientes, modos Divulgativo/Investigación |
| **Fase 7** | Validación + pulido | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/7) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%227%22) | Caso Starlink Feb-2022 (replay), verificación gotchas, rendimiento catálogo completo, UX/citas |
| **Fase 8** | Despliegue | [Ver Milestone](https://github.com/pxtroniwnl/cme-sentinel/milestone/8) · [Ver Issues](https://github.com/pxtroniwnl/cme-sentinel/issues?q=milestone%3A%228%22) | Docker, env, despliegue (Render/Railway/Fly.io) |

## Principios

- **Issues = fuente de verdad**: cada tarea es un Issue atómico, vinculado a su Milestone.
- **Progreso automático**: los Milestones calculan % según Issues cerrados/abiertos.
- **Trazable**: los PRs cierran Issues (`Closes #XX`) y quedan ligados al roadmap.
- **Vivo, no estático**: este índice enlaza al estado real en GitHub (no requiere tachar manualmente).

## Cómo trabajar con esto

1. Elige un Issue abierto de la fase que quieras empezar
2. Crea rama `tipo/slug` siguiendo [CONTRIBUTING.md](../CONTRIBUTING.md)
3. Abre PR hacia `main` con `Closes #XX` en la descripción
4. Al hacer merge, el Issue se cierra y el Milestone actualiza su progreso automáticamente
