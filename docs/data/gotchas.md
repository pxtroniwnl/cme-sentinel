# Gotchas (Compendio Canónico)

> **Importante**: Este documento es la fuente de verdad sobre trampas conocidas. Cualquier descubrimiento nuevo debe actualizarse aquí. Todos los puntos salen directamente de `AGENTS.md` y decisiones del proyecto.

## 1. OMNI – HAPI, columnas y encabezados

- **CSV sin fila de encabezado**: OMNI HAPI **no trae header**. Al leer con pandas hay que usar `header=None, names=<nombres de /info>`. Si no se hace, la primera fila de datos pasa a ser nombres de columnas → Parquet corrupto en silencio. El colector debe abortar si no puede enumerar `/info`.
- **Orden de parámetros (`Parameter out of order`)**: `--parameters` está atado al **orden exacto** de `/info`. HAPI devuelve solo lo pedido pero rechaza subconjuntos **desordenados** con error **1411 `Parameter out of order`** (devuelto con HTTP 200). Solución: **reordenar** el subconjunto según `/info`.
- **No sobrescribir con menos columnas**: Al hacer un fetch con menos columnas (p.ej. prueba con solo `SYM_H`) **no debe sobrescribir** una partición completa que ya tiene 45 columnas. Sin ese guard, se borran otras columnas del año en silencio. Solo con `--reset` se permite reescribir la partición completa.
- **Sufijos por agregación horaria**: Columnas con extremo horario llevan sufijo (`BZ_GSM_max`, `AE_INDEX_max`, `PR-FLX_10_max`). `SYM_H`/`SYM_D` son `min` sin sufijo. El mapeo es **posicional** según orden de `/info` (risky si cambia orden). Revalidar contra valores conocidos (mínimos anuales SYM-H) si se toca dataset/script.
- **Fill values (centinelas por parámetro)**: OMNI `OMNI_HRO_5MIN` usa **centinelas pequeños por parámetro** (99.99 en `Pressure`, 99999.9 en `flow_speed`, 99999 en `SYM_H`, etc.), **no** `-1e31`. Se obtienen del campo `fill` de `HAPI /info`. Umbral genérico `1e20` **no** los captura.

## 2. OMNI – Agregación y componente Bz

- **BZ_GSM: agg debe ser MIN (componente sur)**: En `scripts/fetch_omni.py:95` hay `AGG_MAX` para `BZ_GSM` (comentado en línea 44). Para eyecciones con componente **sur** (reconexión) nos interesa el **mínimo** (más negativo), no el máximo. `BZ_GSM_max` representa el campo norte, **no sirve** para sideways/Bz negativo.
- **Acción requerida (corrección)**: Cambiar agregación a `min` y **volver a descargar** las ventanas que se vayan a usar para análisis de dirección/umbral de Bz sur. Exponer **`BZ_GSM_min`** explícitamente (nunca usar `BZ_GSM_max` para umbrales de componente sur).
- **Covertura servidor**: Cobertura llega ~24 días antes de la fecha de consulta (parada histórica). Re-correr completa años pendientes.

## 3. DONKI – Causalidad y relaciones

- **Causalidad invertida**: Va **`GST → CME`**, no al revés. Cada `GST` lista en `linked_activity_ids` los eventos que lo causaron. El `CME` **no** tiene back-reference hacia GST. Buscar `gstID` dentro de `CME.linked_activity_ids` da **0 filas** y se interpreta erróneamente como "sin dato causal".
- **Listas llegan como numpy.ndarray**: Columnas-lista en Parquet llegan como **`numpy.ndarray`**, no `list`. `isinstance(x, list)` las descarta **en silencio** y deja mapa de relaciones vacío. Usar `hasattr(x, "__iter__") and not isinstance(x, (str, bytes))` o chequear `np.ndarray`.
- **NO existe `isEarthDirected`**: DONKI no lo tiene ni columna ni en `cmeAnalyses`. La dirección a Tierra se **deriva** de geometría del cono (`latitude`, `longitude`, `halfAngle` en `CMEAnalysis`). **Nunca asumir flag**. Calcular intersección Earth-directed por geometría + propagación.
- **Eventos SEP sin escritura Parquet**: En algunos años (p.ej. SEP 2018–2019) `.progress.json` marcaba completado pero **no escribieron Parquet** (API devolvió 0 eventos). Resultado: menos archivos de lo esperado. Para recuperarlos: **borrar esa clave `completed`** del endpoint/año en `.progress.json` y re-ejecutar (no se recupera solo re-corriendo).
- **Fechas ISO-8601 UTC**: Fechas DONKI son **strings ISO-8601 UTC**, no timestamps. Convertir con `pd.to_datetime(..., utc=True, format="mixed")`.

## 4. gp_history (TLEs) – Particionado y tipos

- **DECAY_DATE activo vacío**: En Parquet, `DECAY_DATE` para satélites activos aparece como **`""`** (cadena vacía), **no `NaN`/null**. Filtrar con `.astype(str).ne("")` para activos.
- **Particionado por año**: Salida `year=YYYY/part-*.parquet`. Usar lectura por rangos (no cargar año completo innecesario) en API para replay.
- **Gran tamaño**: Catálogo completo ~12 GB. Vive en `data/` (symlink NTFS). **Siempre acotar `--start`** al descargar. No asumir ya existe.
- **TLE histórico para replay**: Para instante `t`, seleccionar **TLE con epoch más cercano a `t` dentro de ±7 días** por NORAD ID (política del repo). No usar TLEs actuales para fechas históricas.

## 5. Gunter's Space Page

- **Alias duplicados**: Serve alias `/doc_sdat/doc_sdat/<pag>.htm` que redirigen al canónico. Crawler normaliza; limpiar con `--prune-aliases`. **No re-crawlear completo innecesariamente** (lento).
- **Export tabular sin clasificar**: `gunter_tabular.parquet` es **sin clasificación de causa**. Pérdida Starlink Feb-2022 no está narrada por Gunter.
- **Atribución obligatoria**: Derivados → **"© Gunter Dirk Krebs 1996–2026, Gunter's Space Page (https://space.skyrocket.de)"**. **No usar para entrenar IA**.

## 6. Datos, política y entorno

- **Symlink `data/` → NTFS**: Montado en `/mnt/windows/cme-sentinel-data`. Si Windows offline, symlink queda **roto** (fallo ruidoso, no escritura silenciosa). Correcto por diseño.
- **ntfs3: `noacl` no válido**: `noacl` es opción de `ntfs-3g`, **no** de `ntfs3` (kernel). Uso incorrecto provoca `Unknown parameter 'noacl'`. Montaje vía systemd: `systemctl daemon-reload` y `systemctl start mnt-windows.mount` (no `mount /mnt/windows` con opciones kernel conflictivas).
- **Space-Track GP_HISTORY clase "1/lifetime"**: ~12 GB, **no entra** en raíz Linux. Destino obligatorio `data/` (NTFS). Reservar disco antes de descargar.
- **Citas obligatorias**: USSPACECOM/18 SDS para datos orbitales derivados. NASA GSFC (OMNI), NASA CCMC (DONKI). Atribución Gunter si usa narrativa.
- **ESA Anomaly Dataset**: Eje temporal **anonimizado** → **nunca alinear** causalmente con DONKI/OMNI.

## 7. Ingesta, particionado y resume

- **Resume vía `.progress.json`**: Claves estables por ventana (año/endpoint). Borrar clave `completed` **manualmente** si Parquet no se escribió (caso SEP 2018–2019).
- **Particionado año**: `year=YYYY/` obligatorio. Lectura por **rangos temporales** en API (chunked) para evitar cargar años completos.
- **Proteger columnas**: Fetch parcial **no sobrescribe** partición con columnas faltantes (sin `--reset`). Esto evita pérdida silenciosa de columnas.
- **Re-descargas acotadas**: Siempre usar `--start` (y `--end` si procede). `--reset` solo **intencional**.

## 8. Cálculo riesgo y Time Machine (replay)

- **Nulos SEP**: Alto % nulos (~44,6%). **No interpolar engañosamente**. Mostrar `dataQuality: low|null`, alertar **solo con dato válido** o evento SEP DONKI activo.
- **Determinismo replay**: Para mismo `time` + contexto CME → resultado **determinista**. Cachear por hash estable (`cmeId + timeWindowHash + tleSnapshotHash`).
- **Trazabilidad obligatoria (modo Investigación)**: Exponer `tleSource` (gp_history|celestrak), `tleEpoch`, `deltaDaysToTle` por satélite. Fundamental para reproducibilidad científica.
- **Sin afirmar certeza**: Ventana llegada = **franja sombreada** (min–max). Cono con borde **difuminado** + opacidad decreciente hacia borde. Evitar porcentajes. Etiquetas **probabilísticas** (drag vs SEP separados).

## 9. Performance y memoria

- **Catálogo completo**: Render con **LOD + instancing + frustum culling**. Filtrar por LEO (<2000 km) **por defecto**. Calcular posiciones **solo subset visible** (viewport + filtros).
- **Chunked OMNI**: Rangos grandes → respuesta chunked/paginada. No cargar meses completos en memoria.
- **Cache por buckets temporales**: `(timeBucket, noradIdsChunk)` para posiciones SGP4 en replay (evitar recomputación masiva).