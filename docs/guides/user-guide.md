# Guía – Usuario

## 1. Vista general

App 3D para visualizar CMEs + riesgo satelital. Modo **tiempo real** ("Ahora") y **Time Machine** (replay histórico 2012–2026).

## 2. Time Machine

Barra inferior/superior con:
- **Selector fecha/hora UTC** – preciso
- **Slider scrubbing** – arrastra para navegar
- **Play/Pause** – reproducción
- **Velocidades**: 1x, 5x, 10x, 30x, 60x
- **Ir a ahora** – vuelve tiempo real
- **Ir a evento** – enfoca CME seleccionado

## 3. Modos vista

| Modo | Descripción |
|---|---|
| **Divulgativo** | Simplificado. Enfatiza leyenda, incertidumbre visible, menos valores crudos. Ideal público general. |
| **Investigación** | Muestra valores crudos OMNI/DONKI, parámetros cono, scoring, **trazabilidad TLE** (`tleSource`, `tleEpoch`, `deltaDaysToTle`), ventana incertidumbre. Ideal análisis científico. |

## 4. Filtros orbitales

- **Solo LEO (< 2000 km)** – **por defecto**. Enfatiza vulnerables drag.
- **MEO/GEO/Todos** – toggle según necesidad
- **Conteo renderizados** – feedback rendimiento

## 5. Capas de riesgo

Independientes (checkboxes):

| Capa | Significado | Latencia | Color distinto |
|---|---|---|---|
| **Riesgo orbital (drag)** | Probable mayor drag por tormenta geomagnética | Horas–días (retardado) | Sí |
| **Alerta radiación (SEP)** | Probable exposición partículas energéticas | Minutos–horas (inmediato) | Sí (distinto) |

**Ambas probabilísticas**. SEP solo aparece con **dato válido** (nulos no muestran alerta falsa).

## 6. Panel CME

Muestra lista eventos ventana seleccionada:
- Estado: futuro/activo/pasado
- Ventana llegada: **min–max** (franja, no línea)
- Parámetros cono: lat/lon/halfAngle, speed
- Earth-directed: **derivado** (no flag)
- Incertidumbre visible

## 7. Panel OMNI

Serie sincronizada a tiempo seleccionado:
- SYM-H, BZ_GSM (min), AE_INDEX
- Protones 10/30/60 MeV con calidad dato
- Marcadores eventos

## 8. Cómo leer incertidumbre

- **Cono CME**: borde difuminado + opacidad decreciente hacia borde = región menos certera
- **Timeline**: franja sombreada = ventana llegada min–max
- **Satélites riesgo**: halo/transparencia refleja incertidumbre
- **Tooltips**: dicen **"Probable afectación (no confirmada)"** + factores + fuentes

## 9. Reglas prácticas

- **Drag ≠ daño inmediato** – efecto retardado
- **SEP sin telemetría** – alerta, no cuantificación
- **Filtro LEO** por defecto – centrado en vulnerables
- **Modo Investigación** para reproducibilidad/trazabilidad
- **Fechas UTC** siempre

## 10. Validación referencia

**Starlink Feb-2022**: usar replay para ver coherencia ventana riesgo vs reentradas (cualitativa).