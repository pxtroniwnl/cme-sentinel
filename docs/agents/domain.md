# Domain Docs

Cómo los engineering skills deben consumir la documentación de dominio de este repo al explorar el código.

## Before exploring, read these

- **`docs/glossary.md`** — glosario en español que unifica términos entre código, docs, UI y análisis (A–Z).
- **`docs/architecture/decisions/README.md`** — índice de ADRs (0001–0005). Leé los ADRs que toquen el área en la que vas a trabajar.

Si alguno de estos archivos no existe, **continuá en silencio**. No señales su ausencia ni propongas crearlos de antemano. El skill `/domain-modeling` (al que se llega vía `/grill-with-docs` e `/improve-codebase-architecture`) los crea de forma perezosa cuando un término o una decisión realmente se resuelve.

## File structure

Repo single-context:

```text
/
├── docs/
│   ├── glossary.md                      ← glosario único
│   └── architecture/
│       └── decisions/                   ← ADRs + README con índice
├── packages/
│   ├── core/
│   ├── data-access/
│   └── schemas/
└── apps/
    ├── api/
    └── web/
```

## Use the glossary's vocabulary

Cuando tu salida nombre un concepto de dominio (en un título de issue, una propuesta de refactor, una hipótesis, el nombre de un test), usá el término tal como está definido en `docs/glossary.md`. No derives a sinónimos que el glosario evite explícitamente.

Si el concepto que necesitás no está en el glosario todavía, es una señal: o estás inventando lenguaje que el proyecto no usa (reconsiderá) o hay un hueco real (anotalo para `/domain-modeling`).

## Flag ADR conflicts

Si tu salida contradice un ADR existente, surfacealo explícitamente en vez de pisarlo en silencio:

> _Contradice el ADR-0005 (representación de incertidumbre), pero vale la pena reabrirlo porque…_
