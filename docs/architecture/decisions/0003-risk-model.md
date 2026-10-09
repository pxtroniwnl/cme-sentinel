# ADR-0003: Modelo de riesgo probabilístico – Separar drag vs SEP + incertidumbre

- **Estado**: Propuesto
- **Fecha**: 2026-10-03
- **Relacionado**: ADR-0005 (Incertidumbre), ADR-0002 (Time Machine)

## Contexto

Necesitamos mostrar "qué satélites probablemente afectados" sin engañar. Dos vías distintas:

1. **Orbital (drag)**: retardada (horas–días), observable indirecto vía órbitas, depende SYM-H/AE/Bz
2. **Electrónica (SEP)**: inmediata (minutos–horas), **no visible en TLEs**, telemetría pública limitada (protones OMNI, eventos SEP DONKI)

Principio: **probabilístico, nunca determinista**. Incertidumbre siempre visible.

## Decisión

- **Capas independientes**: `Riesgo orbital (drag)` y `Alerta radiación (SEP)` (checkboxes separados, escalas cromáticas distintas).
- **Scoring cualitativo**: 0–3 con etiquetas `sin riesgo / bajo / medio / alto (probabilístico)`. **No usar porcentajes**.
- **Umbrales drag**: `SYM_H ≤ -50 nT` **o** `AE_INDEX_max ≥ 1000 nT` (coherente AGENTS.md). Ponderar altitud (LEO < 700–800 km peso mayor), ángulo vs cono, ventana llegada.
- **SEP**: Alertar **solo con dato válido** o evento `SEP` DONKI activo. Manejo nulos (~44,6%): `dataQuality: low|null`, **no interpolar engañosamente**. Umbrales por energía (10/30/60 MeV) + contexto.
- **Representación incertidumbre**: Ventana min–max (franja sombreada), cono borde difuminado + opacidad decreciente, halo con transparencia (ADR-0005).
- **Lenguaje**: Tooltips "Probable afectación (no confirmada) + factores + fuentes".

## Justificación

- **Honestidad científica**: separa causalidades/latencias distintas.
- **Evita sobreafirmación**: SEP sin telemetría pública → alerta cualitativa, no cuantificación daño.
- **Coherente con repo**: umbrales y gotchas (nulos, sin isEarthDirected).

## Consecuencias

### Positivas

- UX clara (distingue retardado vs inmediato)
- Reduce riesgo de interpretación errónea
- Cumple principio incertidumbre visible

### Negativas

- Más complejo UI (2 capas) pero necesario

## Notas

Scoring explicable por factores. Modo Divulgativo simplifica, Modo Investigación muestra parámetros crudos + scoring.
