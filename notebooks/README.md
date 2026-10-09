# Notebooks – Investigación y validación

Notebooks exploratorios/validación científica. **Investigación**, no producción directa.

## Estado actual

| Notebook | Propósito | Estado | Notas |
|---|---|---|---|
| `01_validate_and_explore.ipynb` | Validación/exploración gp_history | **Roto** | Outputs con catálogo orbital completo ya no en disco. Re-ejecutar tras re-descarga acotada. |
| `02_gunter_tabular.ipynb` | Export tabular Gunter's | **Ejecutado** | Genera `data/gunter/gunter_tabular.parquet` (+CSV). Sin clasificación causa. |
| `03_omni_donki_explore.ipynb` | Validación cruzada OMNI×DONKI, T.A. shock | **Ejecutado** | Útil referencia (muestra causalidad GST→CME, tratamiento). |

## Principio

**Lógica producción** → mover a `packages/core/` (testeable, sin I/O). **Exploración/validación** → queda en `notebooks/`.

## Orden lectura sugerido

1. `03_omni_donki_explore.ipynb` (contexto cruzado)
2. `02_gunter_tabular.ipynb` (capa narrativa)
3. `01_validate_and_explore.ipynb` (orbital, requiere datos)

## Re-ejecución

Requiere `data/` montado (NTFS). Usar rangos acotados.

## Archivo

Mantener aquí para trazabilidad científica. No borrar sin documentar.
