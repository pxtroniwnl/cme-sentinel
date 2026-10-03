# Datos – OMNI (NASA GSFC HAPI)

## Origen

OMNI HRO 5-min vía [HAPI CDAWeb](https://cdaweb.gsfc.nasa.gov/hapi/info.html). Dataset combinado parámetros L1.

## Campos clave proyecto

| Columna | Uso | Notas |
|---|---|---|
| `Time` (UTC) | Eje temporal | ISO/parse. Particionado por año. |
| `SYM_H` | Tormenta geomagnética | **Sin sufijo** (min). Usar como principal (vs Dst). |
| `SYM_D` | Componente D | Complementario. |
| `BZ_GSM` | IMF componente sur/norte | Usar **`BZ_GSM_min`** (crítico). Ver gotchas. |
| `BZ_GSM_max` | Extremo norte | **No usar** umbral sur. |
| `AE_INDEX` / `AU_INDEX` / `AL_INDEX` | Electrojet auroral | `AE_INDEX_max` para umbral OR. |
| `PR-FLX_10/30/60` (+ `_max`) | Protones MeV | Alto % nulos (~44,6%). Solo dato válido para alertar. |

## HAPI – detalles técnicos

- **Sin header CSV**: leer `/info` para nombres + orden. `header=None, names=...`
- **Orden parámetros**: subset debe respetar **orden `/info`**. Error 1411 `Parameter out of order` (HTTP 200).
- **Fills**: centinelas por parámetro (99.99, 99999.9, 99999...). **No -1e31**. Usar `fill` de `/info`.
- **Parcial vs completo**: fetch con menos columnas **no sobrescribe** partición completa sin `--reset`.

## Agregación crítica

`BZ_GSM`: **cambiar a `min`** (componente sur). Exponer `BZ_GSM_min` explícito.

Ver [Gotchas OMNI](./gotchas.md#1-omni--hapi-columnas-y-encabezados) completo.

## Lectura por rangos

Para replay: pedir `[t-72h, t+72h]` chunked (evitar meses memoria). Particionado `year=YYYY/`.