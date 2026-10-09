# Física – Cadena causal CME → Efecto satelital

## Objetivo

Explicar paso a paso el mecanismo físico que conecta eyecciones de masa coronal con afectaciones a satélites. Base para modelo de riesgo honesto.

## Cadena completa

```text
1. CME (Coronal Mass Ejection)
   ↓
2. Viaje interplanetario (1–3 días) – propagación cono
   ↓
3. Interacción con magnetosfera terrestre (IMF Bz < 0 crítico)
   ↓
4. Tormenta geomagnética (SYM-H ↓, Kp ↑, AE ↑)
   ↓
   ├── VÍA A) Orbital (drag) → calentamiento termósfera → densidad ↑ → drag ↑ → decaimiento/reeentrada
   └── VÍA B) Electrónica (SEP) → partículas energéticas → upsets/radiación (sin efecto directo en TLEs)
```

## 1. CME

Eyección de plasma + campo magnético desde corona solar. Caracterizada por: velocidad, ángulo medio (`halfAngle`), dirección (`latitude/longitude`), tiempo de inicio.

## 2. Tiempo de llegada

DONKI proporciona análisis geométrico (`CMEAnalysis`). Tiempo llegada estimado con incertidumbre (modelo balístico/simple vs análisis CCMC). **Siempre mostrar ventana min–max** (ADR-0005).

## 3. Campo magnético interplanetario (IMF)

`BZ_GSM` componente norte–sur:

- **Bz > 0** (norte): acoplamiento débil
- **Bz < 0** (sur): **reconexión magnética** → transferencia energía eficiente → tormenta geomagnética

**Crítico**: usar **BZ_GSM_min** (más negativo) en ventana relevante.

## 4. Índices geomagnéticos

| Índice | Uso | Notas |
|---|---|---|
| **SYM-H** | Intensidad tormenta (corriente anillo) | Equivale funcionalmente a Dst, mayor resolución. **Disponible OMNI**. Más negativo = más intensa. |
| **Dst** | Clásico | **NO en OMNI**. No confundir con SYM-H (no numéricamente idéntico aunque correlacionados). |
| **AE/AL/AU** | Actividad auroral (electrojets) | Contexto subtormentas. Complementario. |
| **Kp** | Planetario 3h | Histórico, útil referencia. |

Umbrales usados (coherentes repo): **SYM-H ≤ -50 nT O AE_INDEX_max ≥ 1000 nT** para riesgo drag.

## 5. VÍA A – Efecto orbital (drag)

Tras tormenta:

1. **Calentamiento Joule** + precipitación partículas → calientan termósfera
2. **Expansión termósfera** → mayor densidad a altitudes fijas (especialmente 300–700 km)
3. **Aumento arrastre** (drag ~ ρ v^2) → disminuye velocidad orbital
4. **Efecto retardado**: horas–días tras pico geomagnético

**Vulnerables**: LEO < ~700–800 km (Starlink-like). GEO/MEO mucho menos sensibles a drag térmico.

**Observable**: `MEAN_MOTION↑`, `PERIAPSIS↓`, `DECAY_DATE` adelantado (en TLEs/GP_History post-evento).

## 6. VÍA B – Efecto electrónico (SEP)

CME/flare aceleran partículas (protones > 10 MeV) hacia Tierra:

- Alcance **inmediato–horas** (vs drag retardado)
- **NO afecta elementos orbitales TLE** → no visible en órbitas
- Puede causar: **single event upsets (SEU)**, bit-flips, latch-ups, daño en electrónica
- Telemetría operativa **no pública** a escala global

**Fuente pública**: OMNI protones (10/30/60 MeV) + DONKI eventos `SEP`. Alto % nulos (~44,6%) → solo **alerta cualitativa**.

## 7. Implicación para visualización

- **Drag**: colorear satélites por **riesgo probabilístico** (cono + ventana + geomagnetismo)
- **SEP**: **badge/halo independiente** (alerta radiación), sin colorear órbita completa con "daño"
- **Nunca afirmar daño confirmado**: ambos son **probables** con incertidumbre
- **Distinguir latencias**: retardado vs inmediato

## Referencias

- AGENTS.md (cadena física, umbrales)
- [Geomagnetismo](./geomagnetism.md)
- [Radiación SEP](./radiation.md)
- [Decaimiento orbital](./orbital-decay.md)
