# Architecture Decision Records (ADRs)

Los ADRs registran **por qué** tomamos ciertas decisiones técnicas/críticas, no **cómo**. Esto evita re-discutir lo mismo y mantiene trazabilidad.

## Índice

| ID | Título | Estado | Fecha |
|---|---|---|---|
| [ADR-0001](./0001-technology-stack.md) | Elección de stack: CesiumJS + FastAPI + Monorepo ligero | Propuesto | 2026-10-03 |
| [ADR-0002](./0002-time-machine.md) | Time Machine: replay histórico con TLE histórico (±7 días) | Propuesto | 2026-10-03 |
| [ADR-0003](./0003-risk-model.md) | Modelo de riesgo probabilístico: separar drag vs SEP + incertidumbre | Propuesto | 2026-10-03 |
| [ADR-0004](./0004-tle-historical.md) | Selección TLE histórico: TLE más cercano al instante t (±7 días) | Propuesto | 2026-10-03 |
| [ADR-0005](./0005-uncertainty.md) | Representación de incertidumbre: ventana min–max + cono difuminado | Propuesto | 2026-10-03 |

## Plantilla

Usar [plantilla estándar](../../adr/templates/adr-template.md).

## Estado

- **Propuesto**: En discusión/planificación (aún no implementado)
- **Aceptado**: Aprobado e implementado
- **Rechazado**: Descartado con justificación
- **Superseded**: Reemplazado por ADR posterior
- **Deprecated**: Ya no aplicable

## Convención de nombres

`NNNN-descripcion-corta.md` con NNNN secuencial (0001, 0002...).
