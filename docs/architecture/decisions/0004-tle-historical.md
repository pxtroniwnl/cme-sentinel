# ADR-0004: Selección TLE histórico – TLE más cercano al instante t (±7 días)

- **Estado**: Propuesto
- **Fecha**: 2026-10-03
- **Relacionado**: ADR-0002 (Time Machine), gotcha gp_history

## Contexto

Para replay histórico correcto, usar TLE con epoch próximo al instante `t`. Política repo: propagación con TLE más cercano (±7 días) al pico/instante.

## Decisión

Para cada NORAD ID y tiempo `t` (UTC):

1. Buscar TLEs en `gp_history` con `EPOCH` en `[t-7d, t+7d]`
2. Seleccionar aquel con **mínima |t - EPOCH|** (más cercano)
3. Si no existe ninguno → **no propagar** ese satélite para `t` (o excluir del subset visible). Marcar con `tleAvailable=false` + advertencia modo Investigación.
4. Exponer metadatos: `tleSource='gp_history'`, `tleEpoch` (ISO UTC), `deltaDaysToTle = (t - EPOCH).days+frac` (valor absoluto/firmado).

Modo "Ahora": usar `celestrak` (`tleSource='celestrak'`).

## Justificación

- Minimiza error SGP4 temporal (antigüedad TLE)
- Reproducible, determinista
- Alineado AGENTS.md (±7 días)

## Consecuencias

### Positivas

- Precisión histórica adecuada para análisis causal/validación
- Trazabilidad científica completa

### Negativas

- Búsqueda por ventana por NORAD (optimizar con índices por año + epoch)
- gp_history grande (leer por rangos + subset visible)

### Mitigaciones

- Índice por `year` + `NORAD_CAT_ID` + `EPOCH`. Buscar solo NORADs en viewport/filtro.
- Cache snapshot TLE por `(timeBucket, setNoradIds)` (hash estable).
- Advertencia visual si `|deltaDaysToTle| > 7.0` (fuera política) en modo Investigación.

## Notas

Caso Feb-2022: validar ventana ±7 días cubre TLEs relevantes. `DECAY_DATE` activo `""` → filtrar activos.
