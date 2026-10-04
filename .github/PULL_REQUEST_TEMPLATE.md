## Qué cambia y por qué

Describe brevemente qué cambia este PR y por qué es necesario.

## ADR relacionado (si aplica)

Menciona ADRs relevantes: [ADRs](docs/architecture/decisions/README.md)

## Física validada / caso de referencia

- Caso de referencia: (p.ej. Starlink Feb-2022)
- Validación: (cualitativa/cuantitativa, reproducible)

## Gotchas afectados

Lista gotchas tocados (consultar [docs/data/gotchas.md](docs/data/gotchas.md)).

## Tests

- [ ] Tests unitarios (core)
- [ ] Tests integración (API)
- [ ] Tests frontend (Vitest/Playwright)
- [ ] Validado manualmente

## Screenshots (si afecta UI)

Añadir capturas si hay cambios visuales.

## Checklist

- [ ] Sigue [CONTRIBUTING.md](../CONTRIBUTING.md)
- [ ] Commits siguen [Conventional Commits](https://www.conventionalcommits.org/)
- [ ] Actualiza documentación relevante (docs/, README, ADR si cambia decisión)
- [ ] Añade/actualiza tests
- [ ] CI pasa (lint, typecheck, tests)
- [ ] No rompe `data/`, `notebooks/` o symlink NTFS
- [ ] Principios: incertidumbre visible, probabilístico (nunca determinista), separación drag/SEP, trazabilidad

## Closes

Closes #XX
