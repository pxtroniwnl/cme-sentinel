# Guía de Contribución – CME Sentinel

## Flujo de trabajo (Git)

Usamos **Feature Branch + PR + Squash Merge** (trunk-based ligero). Rama estable: `main`.

### Crear rama

```bash
git checkout main && git pull --rebase origin main
git checkout -b <tipo>/<slug>
```

Tipos válidos: `feat`, `fix`, `docs`, `chore`, `refactor`, `perf`, `test`, `build`, `ci`, `revert`.

Slug kebab-case: `repo-organization`, `time-machine-replay`.

### Commits

Obligatorio **Conventional Commits** (inglés técnico):

```text
<tipo>[alcance opcional]: <descripción>

[body opcional]

[footer opcional: BREAKING CHANGE: ...]
```

Ejemplos:

- `docs(repo): add complete documentation structure + ADRs`
- `fix(omni): correct BZ_GSM aggregation to min`
- `feat(replay): add Time Machine with TLE historical ±7d`

### PR hacia main

- Rellenar template (cambio, justificación, física/validación, tests)
- Checks CI deben pasar (lint, typecheck, tests, build)
- Squash and merge recomendado
- Borrar rama tras merge

## Documentación (docs-first)

- Decisiones no triviales → **ADR** en `docs/architecture/decisions/`
- Feature nueva → actualizar `docs/guides/*`, `docs/api/*`, `docs/physics/*` si afecta modelo
- Seguir [gotchas canónico](./docs/data/gotchas.md)
- Español docs usuario/arquitectura. Commits/branch names inglés técnico.

## Código

- **Core puro**: `packages/core/` sin I/O (Parquet/Redis/HTTP)
- **I/O aislado**: `packages/data-access/`
- **Trazabilidad**: exponer metadatos modo Investigación (`tleSource`, `tleEpoch`, `deltaDaysToTle`)
- **Honestidad incertidumbre**: ventana min–max visible, nunca % deterministas
- **Separar drag vs SEP**
- **Sin asumir `isEarthDirected`**; derivar por geometría
- **Respetar GST→CME**, ndarray DONKI, DECAY_DATE `""`, BZ_GSM_min

## Tests

- `packages/core/` tests unitarios (física) prioritarios
- API integración básica
- Frontend unitarios + E2E opcional

## Calidad

Pre-commit + commitlint (cuando configurados). Ruff/mypy/ESLint/Prettier.

## Datos

Nunca commitear `data/`, `.env`, `*.parquet`, `.venv/`. Respeto symlink NTFS. Citar fuentes.
