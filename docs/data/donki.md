# Datos – DONKI (NASA CCMC)

## Endpoints usados

| Endpoint | Uso |
|---|---|
| `CME` | Eventos eyección + `cmeAnalyses` (cono) |
| `CMEAnalysis` | Geometría detallada (lat/lon/halfAngle/speed) |
| `GST` | Geomagnetic Storms (causales) |
| `SEP` | Solar Energetic Particles (alertas) |
| `FLR` (flare) | Contexto |
| `HSS` (High Speed Stream) | Contexto |
| `IPS` (Interplanetary Shock) | Contexto |

## Claves proyecto

- **Geometría cono**: `CMEAnalysis.latitude/longitude/halfAngle/speed`
- **SIN `isEarthDirected`**: derivado por geometría. **Nunca asumir flag**.
- **Causalidad**: **GST → CME**. `GST.linked_activity_ids` lista CMEs causados. CME **no** referencia GST inverso. Buscar GST por CME da 0 filas.
- **Relaciones listas**: llegan como **`numpy.ndarray`** (no `list`). Usar iteración segura.
- **Fechas**: strings ISO-8601 UTC → `pd.to_datetime(..., utc=True, format="mixed")`

## Replay contexto

Cargar `[t-30d, t+30d]` para ver CMEs relevantes/activos en ventana llegada.

## Notas SEP

Endpoint `SEP` puede devolver 0 eventos años concretos. Si `.progress.json` marca completado pero sin Parquet → borrar clave `completed`.

## Diccionario extendido

Ver `docs/datos_donki.md` existente (más detallado). Este doc resume puntos críticos proyecto.
