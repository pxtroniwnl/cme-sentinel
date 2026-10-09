# ADR-0002: Time Machine – Replay histórico con TLE histórico (±7 días)

- **Estado**: Propuesto
- **Fecha**: 2026-10-03
- **Relacionado**: ADR-0001 (Stack), ADR-0004 (Selección TLE)

## Contexto

Requerimos **replay histórico** 2012–2026 (scrubbing + playback). Posiciones orbitales deben ser correctas para el instante pasado: usar TLE actual para fecha histórica es incorrecto (epoch TLE cambia). Además OMNI/DONKI también varían en tiempo.

Política repo: para evento pasado, **propagar con TLE más cercano (±7 días)** al instante/peak.

## Decisión

Implementamos **Time Machine** con:

- Selector fecha/hora UTC, rango, play/pause, velocidades 1x–60x, "Ir a ahora", "Ir a evento"
- **Fuente TLE histórica**: `gp_history` (Space-Track). Para instante `t`, seleccionar TLE con **epoch más cercano a `t` dentro de ±7 días** por NORAD ID. Si fuera de ventana → excluir o marcar con advertencia (trazabilidad).
- **Datos contexto**: OMNI rangos ±72h alrededor de `t` (chunked), DONKI eventos ±30 días (ventana para CME activo/pasado).
- **Trazabilidad obligatoria** (Modo Investigación): `tleSource` (gp_history|celestrak), `tleEpoch`, `deltaDaysToTle`.

## Justificación

- **Precisión orbital histórica**: Error SGP4 crece con antigüedad TLE. ±7 días al pico/instante minimiza error (alineado con política repo).
- **Reproducibilidad científica**: Mismo `t` → mismo snapshot TLE → posiciones deterministas.
- **Validación**: Caso Starlink Feb-2022 requiere posiciones históricas coherentes para comparar con reentradas.

## Consecuencias

### Positivas

- Replay reproducible y trazable
- Compatible con validación histórica (Feb-2022)
- Determinismo para cache (hash por snapshot TLE)

### Negativas

- Requiere leer gp_history (grande) por rangos (mitigado con índices por año/epoch, subset NORAD IDs visibles)
- Complejidad API (snapshot TLE por tiempo)

### Mitigaciones

- Calcular posiciones **solo subset visible** (viewport + filtro altitud/LEO). Cachear `(timeBucket, noradIdsChunk, tleSnapshotHash)`.
- Exponer advertencia si `|deltaDaysToTle| > 7` en modo Investigación.

## Notas

Ver ADR-0004 para algoritmo detalle. Reproducibilidad → cache determinista.
