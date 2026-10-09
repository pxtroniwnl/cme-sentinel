# Física – Propagación CME, cono y tiempo de llegada

## Modelo de cono (DONKI CMEAnalysis)

DONKI modela CME como **cono**:

- `latitude`, `longitude`: dirección eje cono (HEEQ/geométrico según análisis)
- `halfAngle`: semiángulo cono (extensión angular)
- `speed`: velocidad radial (km/s)
- `startTime`, análisis asociados

**Importante**: DONKI **no tiene `isEarthDirected`**. Determinar si apunta a Tierra por **geometría** (intersección eje/cono con línea Sol–Tierra + extensión angular). Nunca asumir flag.

## ¿Earth-directed?

Criterio geométrico (derivado):

- Ángulo entre eje cono y vector Sun→Earth < `halfAngle + margen incertidumbre` (conservador)
- Considerar latitud/longitud CMEAnalysis + propagación radial
- Marcar con incertidumbre angular (borde difuminado)

## Tiempo de llegada (arrival)

Aproximaciones:

| Modelo | Complejidad | Precisión | Uso |
|---|---|---|---|
| Balístico (v=cte, 1 AU) | Baja | Media-Baja | Fallback MVP |
| Estimados DONKI (si existen) | Baja | Media | Preferido (CCMC) |
| Cono+expansión (ENLIL-like) | Alta | Mejor | Fase 2+ (no necesario MVP) |

**Regla proyecto**: usar estimados DONKI cuando existan, sino balístico. **Siempre ventana min–max**.

## Incertidumbre propagación

Fuentes incertidumbre: velocidad (variabilidad), halfAngle, modelo cono.

- Definir `velocity_uncertainty` (ej. ±20–40% o rango conservador)
- `angle_uncertainty` (margen angular borde)
- Calcular `arrival_min = t0 + d / v_max`, `arrival_max = t0 + d / v_min` (conservador)

Ver [ADR-0005](../architecture/decisions/0005-uncertainty.md).

## Visualización (3D)

- Cono 3D con **opacidad decreciente hacia borde** (mitad exterior más transparente)
- **Borde difuminado/halo** representando incertidumbre angular
- **Franja sombreada** ventana llegada (timeline), no línea única

## Notas

- Causalidad: al enriquecer, recordar **GST→CME** (no invertir)
- CME puede actualizarse (reanálisis) → recalcular riesgo (idempotente, cache por parámetros)
