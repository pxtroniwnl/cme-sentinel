# Datos – GP History (TLEs históricos, Space-Track)

## Propósito

TLEs históricos para **replay** (no usar TLE actuales en fechas pasadas).

## Características

- Particionado `year=YYYY/part-*.parquet`
- ~12 GB completo
- **Symlink** `data/gp_history` → `/mnt/windows/cme-sentinel-data/...` (NTFS)

## Selección TLE para instante t (política)

**TLE más cercano dentro de ±7 días** por NORAD ID (ADR-0004).

Algoritmo:

1. Dado `t` UTC, ventana `[t-7d, t+7d]`
2. Filtrar NORAD_CAT_ID activo en ese momento (`DECAY_DATE == ""`)
3. Seleccionar TLE con `|t - EPOCH|` mínima
4. Exponer: `tleSource='gp_history'`, `tleEpoch`, `deltaDaysToTle`

Si fuera ventana → marcar advertencia (trazabilidad modo Investigación).

## Tipos/filtrado

- `DECAY_DATE` activo = **`""`** (cadena vacía), **no NaN** → filtrar `.astype(str).ne("")`
- Timestamps UTC
- Índice sugerido: (`year`, `NORAD_CAT_ID`, `EPOCH`) para búsqueda eficiente subset visible

## Descarga

- **Siempre acotar `--start`** (evitar descargar completo innecesario)
- Resume vía `.progress.json`
- Ver `scripts/fetch_gp_history.py` (patrón estilo)

## Uso en API

Solo subset NORADs visibles (viewport + filtro altitud/LEO) para minimizar I/O. Leer por año según rango `t±7d`.
