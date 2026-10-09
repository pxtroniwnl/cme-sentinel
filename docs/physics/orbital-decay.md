# Física – Decaimiento orbital por drag

## Mecanismo

Tormenta geomagnética → calentamiento termósfera → densidad atmosférica (ρ) aumenta a altitudes LEO → arrastre `D ~ (1/2) ρ v^2 C_D A/m` aumenta → energía cinética disminuye → altitud/perigeo bajan → `MEAN_MOTION` sube.

## Sensibilidad por altitud

| Altitud | Sensibilidad drag | Comentario |
|---|---|---|
| < 400 km | **Muy alta** | Decaimiento rápido tras intensas tormentas |
| 400–600 km | **Alta** | Starlink-like (~550 km) muy sensible |
| 600–800 km | **Media–Alta** | Sigue sensible a tormentas intensas |
| > 1000 km | **Baja** | Menor efecto drag térmico |
| MEO/GEO | **Muy baja** | Dominan otros efectos (radiación, lunisolar) |

**Recomendación UI**: **LEO < 2000 km por defecto** resaltado. Peso mayor < 700–800 km en scoring drag.

## ¿Qué vemos en TLEs/GP_History?

Post-tormenta (retardado):

- `MEAN_MOTION` aumenta (más revoluciones/día)
- `PERIAPSIS` (`PERIGEE`) disminuye
- `DECAY_DATE` se adelanta o satélite decae antes
- `ECCENTRICITY`, otros cambian

**Importante**: `DECAY_DATE` activo = `""` (cadena vacía) en Parquet gp_history.

## Rol TLE histórico (Time Machine)

Para replay pasado, necesitamos **posición correcta en t**. TLE epoch cercano (±7d) fundamental (ADR-0004). No usar TLE actual.

## Implicación riesgo

Riesgo orbital = **probabilístico** (no predice decaimiento exacto). Señala **aumento probabilidad** de mayor drag en ventana post-pico (con incertidumbre llegada).

## Validación

Caso **Starlink Feb-2022**: CME 3 Feb → tormenta geomagnética → ~40 Starlink reentrados días después. Validación cualitativa coherente con ventana riesgo.
