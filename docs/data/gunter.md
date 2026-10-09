# Datos – Gunter's Space Page (contexto narrativo)

## Propósito

Contexto narrativo/validación puntual. **No core** del modelo de riesgo probabilístico.

## Artefactos

- `pages/` HTML crudo
- `meta/pages.parquet`
- `tables.parquet`
- `incidents.parquet`
- `gunter_tabular.parquet` (+ CSV) – export sin clasificación causa

## Atribución obligatoria

Derivados deben citar:
> **"© Gunter Dirk Krebs 1996–2026, Gunter's Space Page (https://space.skyrocket.de)"**

**No usar para entrenar IA.**

## Gotchas

- Alias duplicados `/doc_sdat/doc_sdat/<pag>.htm` → normalizar, limpiar con `--prune-aliases`
- No re-crawlear completo innecesariamente
- Export tabular **sin clasificar** (pérdida Starlink Feb-2022 no narrada)

## Cuándo usar

Solo referencia narrativa en tooltips/UI opcional (con atribución). **Nunca** sustituye TLE/OMNI/DONKI para cálculo riesgo.
