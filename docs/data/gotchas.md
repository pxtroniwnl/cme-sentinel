# Gotchas (Compendio Canónico)

> **Importante**: Este documento es la fuente de verdad sobre trampas conocidas. Cualquier descubrimiento nuevo debe actualizarse aquí. Los puntos reflejan el estado actual del repositorio y las correcciones aplicadas.

## 1. OMNI – HAPI, columnas y encabezados

- **CSV sin fila de encabezado**: OMNI HAPI **no trae header**. Al leer con pandas hay que usar `header=None, names=<nombres de /info>`. Si no se hace, la primera fila de datos pasa a ser nombres de columnas → Parquet corrupto en silencio. El colector debe abortar si no puede enumerar `/info`.
- **Orden de parámetros (`Parameter out of order`)**: `--parameters` está atado al **orden exacto** de `/info`. HAPI devuelve solo lo pedido pero rechaza subconjuntos **desordenados** con error **1411 `Parameter out of order`** (devuelto con HTTP 200). Solución: **reordenar** el subconjunto según `/info`.
- **No sobrescribir con menos columnas**: Al hacer un fetch con menos columnas (p.ej. prueba con solo `SYM_H`) **no debe sobrescribir** una partición completa que ya tiene 45 columnas. Sin ese guard, se borran otras columnas del año en silencio. Solo con `--reset` se permite reescribir la partición completa.
- **Sufijos por agregación horaria**: Las columnas con extremo horario llevan sufijo (`BZ_GSM_min` —tras corrección—, `AE_INDEX_max`, `PR-FLX_10_max`). `SYM_H`/`SYM_D` son `min` **sin sufijo** (excepción deliberada, ver `AGG_MIN_SUFFIXED` en `scripts/fetch_omni.py`). El mapeo es **posicional** según orden de `/info` (riesgoso si cambia orden). Revalidar contra valores conocidos (mínimos anuales SYM-H) si se toca dataset/script.
- **Fill values (centinelas por parámetro)**: OMNI `OMNI_HRO_5MIN` usa **centinelas pequeños por parámetro** (99.99 en `Pressure`, 99999.9 en `flow_speed`, 99999 en `SYM_H`, etc.), **no** `-1e31`. Se obtienen del campo `fill` de `HAPI /info`. Umbral genérico `1e20` **no** los captura.

## 2. OMNI – Agregación y componente Bz

- **BZ_GSM (RESUELTO)**: Anteriormente se agregaba con `AGG_MAX` (guardaba el extremo norte), lo cual era incorrecto para evaluar componente sur. **Ahora está corregido a `AGG_MIN`** y la columna resultante es **`BZ_GSM_min`**. Esto está **congelado por test**: `tests/test_fetch_omni.py::test_bz_gsm_south_component_is_preserved` usa un fixture asimétrico diseñado para que un `max` **no** pase por accidente.
- **Interesa el mínimo (más negativo)**: Para eyecciones con componente **sur** (reconexión magnética) usamos el **mínimo** (`BZ_GSM_min`), no el máximo. **No usar `BZ_GSM_max`** para umbrales de componente sur.
- **Covertura servidor**: Cobertura llega ~24 días antes de la fecha de consulta. Re-correr completa años pendientes.

## 3. Collectors – Progreso compartido, atomicidad y robustez

- **`.progress.json` es compartido**: Los 4 scripts (`fetch_omni.py`, `fetch_donki.py`, `fetch_gp_history.py`, `fetch_gunter.py`) comparten `data/.progress.json`. Cada script escribe solo sus claves, pero antes pisaba el archivo entero borrando claves ajenas. **Corregido**: todas las escrituras usan `save_progress_preserving` en `scripts/_progress.py` (fusiona, no pisa). Cubierto por `tests/test_progress_contract.py`.
- **`--reset` no borra estado ajeno**: Un `--reset` de un solo script limpia su set en memoria, pero **las claves de otros scripts permanecen** en disco. Esto evita pérdida accidental de progreso cruzado.
- **Nunca marcar ventana como completa si el stream se cortó**: `fetch_gp_history.fetch_window` levanta `PartialWindowError` si escribe filas y después falla. Los datos ya escritos **no se borran** (válidos), pero la ventana queda pendiente y se subdivide. Ese caso **no pasa por el retry normal** (evita duplicados al reintentar).
- **Escritura atómica**: Los 4 collectors escriben a `.tmp` y hacen `os.replace` (`write_parquet_atomic`). Un corte abrupto (p.ej. `kill -9`) **no deja un Parquet truncado** que pueda leerse como "válido".
- **`--limit` cuenta descargas, no ventanas omitidas**: Si contaba ventanas ya completas/omitidas, `--limit 1` sobre datos ya completos no bajaba nada y parecía un bug de red. Ahora cuenta **descargas efectivas**.

## 4. DONKI – Causalidad y relaciones

- **Causalidad invertida**: Va **`GST → CME`**, no al revés. Cada `GST` lista en `linked_activity_ids` los eventos que lo causaron. El `CME` **no** tiene back-reference hacia GST. Buscar `gstID` dentro de `CME.linked_activity_ids` da **0 filas**.
- **Listas llegan como numpy.ndarray**: Columnas-lista en Parquet llegan como **`numpy.ndarray`**, no `list`. `isinstance(x, list)` las descarta **en silencio**. Usar `hasattr(x, "__iter__") and not isinstance(x, (str, bytes))` o chequear `np.ndarray`.
- **NO existe `isEarthDirected`**: DONKI no lo tiene. Dirección a Tierra se **deriva** por geometría del cono (`latitude`, `longitude`, `halfAngle`). **Nunca asumir flag**.
- **Eventos SEP sin escritura Parquet**: En algunos años `.progress.json` marcaba completado pero **no escribieron Parquet** (API devolvió 0 eventos). Solución: **borrar esa clave `completed`** del endpoint/año en `.progress.json` y re-ejecutar.
- **Fechas ISO-8601 UTC**: Convertir con `pd.to_datetime(..., utc=True, format="mixed")`.

## 5. gp_history (TLEs) – Particionado y tipos

- **DECAY_DATE activo vacío**: `DECAY_DATE` para activos aparece como **`""`** (cadena vacía), **no `NaN`/null**. Filtrar con `.astype(str).ne("")`. Por diseño, **`DECAY_DATE` está deliberadamente fuera de `DATETIME_COLUMNS`**: parsearlo lo convertiría en `NaT` y `str(NaT) != ""` haría que objetos vivos parezcan decaídos.
- **HTTP 200 con cuerpo `error` (rango demasiado grande)**: Space-Track responde **200 OK** con un cuerpo de dos líneas (`error` + `"Query range out of bounds..."`) cuando la ventana es grande. Parseado como CSV son filas con **todas las columnas null** salvo `CCSDS_OMM_VERS='error'` → Parquet basura marcado como ventana completa (8 años enteros perdidos en silencio). `QueryRangeError` lo levanta antes de tocar Parquet; como el rechazo es **determinista**, no pasa por retries y el caller **subdivide** de inmediato.
- **Predicado del filtro de designators**: Space-Track **no tiene `designator`** en `gp_history`; el COSPAR vive en **`object_id`** (`2019-029K`). El manifiestro guarda solo el launch (`2019-029`), así que el filtro usa **prefijo `^`** (`^2019-029`). Pedir un nombre inexistente lanza `TypeError` antes del request y la ventana queda pendiente para siempre.
- **Particionado por año**: `year=YYYY/part-*.parquet`. Leer por rangos en API/replay.
- **Gran tamaño**: ~12 GB. Symlink NTFS. **Siempre acotar `--start`**.
- **TLE histórico para replay**: TLE con **epoch más cercano a `t` dentro de ±7 días** por NORAD ID (ADR-0004).

## 6. Gunter's Space Page

- **Alias duplicados**: Normalizar con `--prune-aliases`.
- **Export tabular sin clasificar**: `gunter_tabular.parquet` sin clasificación de causa.
- **Atribución obligatoria**: © Gunter Dirk Krebs 1996–2026, https://space.skyrocket.de. **No usar para entrenar IA**.
- **Carga corpus robusta**: `load_existing` **no** debe tragar excepciones y devolver `[]`. Eso provocaba pérdida del corpus al hacer flush parcial. Ahora levanta `CorpusUnreadableError`.

## 7. Datos, política y entorno

- **Symlink `data/` → NTFS**: Si Windows offline queda roto (esperado). **No usar `noacl`** (es de ntfs-3g, no ntfs3).
- **gp_history clase "1/lifetime"**: ~12 GB, destino obligatorio `data/` (NTFS). Acotar `--start`.
- **Citas obligatorias**: USSPACECOM/18 SDS, NASA GSFC (OMNI), NASA CCMC (DONKI). Atribución Gunter si aplica.
- **ESA Anomaly Dataset**: Eje temporal anonimizado → **nunca alinear causalmente** con DONKI/OMNI.

## 8. Tests y reproducibilidad

- **Tests sin red/credenciales**: Suite en `tests/`, usan Parquets sintéticos en `tests/fixtures/` (uno por gotcha) y `tmp_path`. Corren sin `data/` ni credenciales. Ver `pyproject.toml` (extras dev: `pip install -e ".[dev]"`).
- **Verificación end-to-end contra datos reales**: `tests/test_gotchas_e2e.py` comprueba los gotchas de este documento **leyendo los Parquet de `data/`**. Un gotcha que solo está escrito es documentación; este módulo lo convierte en un test que falla si se regresiona.
  - `EPOCH` es el eje temporal de OMNI y **`Time` no existe** (la columna equivocada devolvería todo vacío en silencio)
  - `BZ_GSM_min` es el **mínimo**: el mínimo anual cae por debajo de −20 nT, imposible para el extremo norte
  - `cmeAnalyses` llega como **JSON string**, no `ndarray` ni lista
  - **`DECAY_DATE` activo es `""`**, no `NaN` ni `NaT`
  - La cadena causal corre **`GST → CME`**, y solo una fracción de los CMEs tiene tormenta atribuida
  - Los protones pueden estar **100% nulos** en una partición (sin evento ≠ flujo cero)
  - El **ESA Anomaly Dataset** no aparece en `data/` ni se referencia en `apps/`
  - La **atribución de Gunter's** está en el README y en el manifiesto de Starlink
  - Los **3 skips** son los checks de `gp_history` (no descargado) y el rango de protones de la partición sin evento SEP
- **Calidad**: `pytest`, `ruff check scripts/ tests/ apps/ packages/`, `ruff format`, `mypy scripts/ apps/`.
