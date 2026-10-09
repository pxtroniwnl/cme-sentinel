# Física – Geomagnetismo: SYM-H vs Dst, Bz_GSM, AE

## SYM-H vs Dst

| Aspecto | SYM-H | Dst |
|---|---|---|
| Fuente OMNI | **Sí** (`SYM_H`, `SYM_D`) | **No** |
| Resolución | 1 minuto (HRO 5-min) | 1 hora (clásico) |
| Definición | Componente H simétrico (corriente anillo) derivado estaciones ecuatoriales | Disturbance Storm Time (corriente anillo) |
| Uso proyecto | **Principal** (mayor resolución temporal) | Referencia histórica |
| Interpretación | Más negativo = tormenta más intensa | Más negativo = más intensa |

**Nota crítica**: OMNI **no trae Dst**. Nunca asumir Dst disponible. Usar **SYM-H**.

## Campo magnético interplanetario (BZ_GSM)

IMF transportado viento solar, coordenadas GSM.

- `BZ_GSM < 0` (sur): favorece **reconexión dayside** → inyección energía magnetosfera
- Umbral práctica: Bz muy negativo (p.ej. -10 nT sostenido) aumenta probabilidad tormenta

**Agregación (gotcha crítico):**

- Interesa **mínimo** (más negativo) → **`BZ_GSM_min`**
- **NO usar `BZ_GSM_max`** para componente sur (representa valores más positivos/norte)

Ver [gotchas OMNI](../data/gotchas.md#2-omni--agregación-y-componente-bz).

## AE_INDEX (Auroral Electrojet)

Mide intensidad corrientes aurorales. Útil para subtormentas/actividad auroral intensa.

- Valores altos → actividad electrojet fuerte
- Umbral proyecto: **`AE_INDEX_max ≥ 1000 nT`** (usado en OR con SYM-H)

## Umbrales riesgo orbital (drag)

Coherentes AGENTS.md:

```text
Riesgo geomagnético significativo si (SYM_H ≤ -50 nT OR AE_INDEX_max ≥ 1000 nT)
```

Aplicar con ventana temporal (evento activo + retraso térmico horas–días) y **ponderación altitud** (LEO < 700–800 km mucho más sensible).

## Notas práctica

- `SYM_H` aparece **sin sufijo** (min por construcción), `BZ_GSM` en OMNI HRO 5-min tiene variantes con sufijo según agregación horaria (ver [OMNI](../data/omni.md)).
- Siempre validar con datos válidos (no fill).
