# Física – Radiación: SEP y protones energéticos

## ¿Qué son SEP?

**Solar Energetic Particles (SEP)**: partículas (protones, electrones, iones) aceleradas por choques CME o flare. Alcanzan Tierra minutos–horas tras evento.

## Efectos en satélites

- **Single Event Upset (SEU)**: bit-flip transitorio
- **Single Event Latch-up (SEL)**: puede requerir power cycle
- **Degradación componentes** (acumulativa)
- **Pérdida de datos** / errores operativos

**Crucial**: **NO visible en TLEs**. Telemetría de anomalías **no pública** a escala global.

## OMNI – protones

Canales disponibles: `PR-FLX_10`, `PR-FLX_30`, `PR-FLX_60` (MeV) – según HAPI.

- **Alto % nulos**: ~**44,6%** (sin dato de evento, no flujo cero)
- **Centinelas fills**: respetar fills por parámetro (ver gotchas)
- **Agregar horaria**: puede tener `_max` (p.ej. `PR-FLX_10_max`)

## Cuándo alertar (política honesta)

- **Solo con dato válido**: flujo > 0 y **no fill/nulo**
- **O evento SEP DONKI activo**: usar evento `SEP` endpoint si disponible
- **NO interpolar** valores nulos (engañoso)
- Marcar `dataQuality: 'valid'|'null'|'low'|'unknown'`
- **Alerta cualitativa**: "Alerta radiación (SEP) – probable exposición" (no "daño confirmado")
- Escala cromática **distinta** a capa drag

## Diferencia con drag

| Aspecto | SEP (vía B) | Drag (vía A) |
|---|---|---|
| Latencia | Minutos–horas (inmediata relativa) | Horas–días (retardada) |
| Visible en TLEs | **No** | **Indirecto** post-evento |
| Cuantificación pública | **Limitada** | **Indirecta** |
| Visualización | Badge/halo independiente | Colorear satélites (riesgo) |

## Notas

- Múltiples eventos pueden solaparse
- GEO también expuesto (radiación) aunque menos drag
- Enfoque conservador: **alertar cuando hay evidencia válida, callar con honestidad cuando nulo**.
