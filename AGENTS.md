# AGENTS.md — CME Sentinel

Contexto para agentes que trabajen en este repo. Léelo completo antes de
tocar código. El usuario trabaja en **español**: responde en español salvo que
indique lo contrario.

## Propósito

Proyecto de investigación causal **CME → efecto satelital**. Objetivo final:
demostrar con datos históricos que las eyecciones de masa coronal afectan a
los satélites (decaimiento orbital por drag y fallas electrónicas) y, a
futuro, generar **aviso anticipado** (predicción de tormentas + riesgo de
daño por satélite específico) y **visualizaciones 3D**. Ver README §1 y §6.

Cadena física (el modelo mental de todo el proyecto):

- **Vía orbital**: CME → tormenta geomagnética (Dst↓ / Kp↑) → calentamiento de
  la termósfera → drag↑ → decaimiento/reeentry (visible en `MEAN_MOTION↑`,
  `PERIAPSIS↓`, `DECAY_DATE`).
- **Vía electrónica**: CME/SEP → partículas energéticas → upsets / daño por
  radiación (no visible en TLEs; requiere telemetría/anomalías).
- Caso de validación canónico: **Starlink feb-2022** (~40 sats reentrados tras
  una CME).

## Fuentes de datos (mapa de verdad)

| Fuente | Rol en la cadena | Estado |
|---|---|---|
| Space-Track `gp_history` | Efecto (órbita/decaimiento) | ⚠️ **NO en disco** (se borró para liberar espacio). Re-descargar **acotado** con `--start` |
| OMNI (NASA GSFC) | Driver continuo + SYM-H/AE/protones | ✅ Descargado 2012-01-01 → 2026-09-03, 128.617 filas horarias, 20 MB (`scripts/fetch_omni.py`, HAPI `cdaweb.gsfc.nasa.gov/hapi`, dataset `OMNI_HRO_5MIN`). Diccionario: `docs/datos_omni.md` |
| DONKI (NASA CCMC) | Eventos discretos (CME/GST/SEP/flares/HSS) | ✅ Descargado 2012-01-01 → 2026-09-03, 7 endpoints, 24.610 eventos, 6,3 MB (`scripts/fetch_donki.py`; requiere `NASA_API_KEY`). Diccionario: `docs/datos_donki.md` |
| Gunter's Space Page | Estado/falla por satélite — capa narrativa extra | ✅ Descargado (`data/gunter`), ver `fetch_gunter.py` |
| ESA Anomaly Dataset | Benchmark de telemetría — **fuera de la correlación causal** | 📄 Solo documentado |

**Regla de oro**: el ESA Anomaly Dataset tiene el **eje temporal anonymizado**
(paper: la anonimización "impide esperar anomalías en tiempos específicos,
p. ej. durante actividad solar aumentada"). **Nunca** lo alinees contra
DONKI/OMNI ni lo uses en el análisis causal.

## Layout

- `README.md` — doc de referencia completa en inglés (fuente de verdad del
  data model, del pipeline §2, de la compaginación §3 y del estado de cada
  fase).
- `README.es.md` — traducción completa del README al español; misma
  estructura; mantenela sincronizada si se edita el README.
- `docs/proceso_extraccion_gunter.md` — crónica paso a paso de la extracción
  de Gunter's (crawl, dataset de fallas, export tabular).
- `docs/datos_gunter.md` — diccionario de datos y estadísticas de los
  artefactos en `data/gunter` (`tables`, `incidents`, `gunter_tabular`,
  `meta/pages`, `pages/`).
- `docs/datos_omni.md` — diccionario de columnas de `data/omni`, regla de
  agregación 5 min → horario, tabla de fill values y validación ejecutada.
- `scripts/fetch_gp_history.py` — descargador del catálogo orbital; es el
  **patrón de estilo** que deben seguir los futuros descargadores.
- `scripts/fetch_omni.py` — OMNI horario 1963+ vía HAPI (público, sin key).
- `scripts/fetch_donki.py` — eventos discretos DONKI, JSON flateado.
- `scripts/fetch_gunter.py` — crawler completo de Gunter's (raw + tablas).
- `notebooks/01_validate_and_explore.ipynb` — validación y exploración de
  `gp_history`. **Roto**: los outputs son de un `data/` con el catálogo orbital
  completo, que ya no está en disco. Re-ejecutar tras re-descargar.
- `notebooks/03_omni_donki_explore.ipynb` — diccionario, validación cruzada
  OMNI×DONKI y estimación del tiempo de llegada del shock (ya ejecutado).
- `notebooks/02_gunter_tabular.ipynb` — export tabular de Gunter's (1 fila
  por objeto, **sin clasificación** de causa; ya ejecutado).
- `docs/datos_donki.md` — diccionario por endpoint de `data/donki`, dirección
  de la cadena causal, huecos reales y trampas de tipo.
- `data/` — **symlink a `/mnt/windows/cme-sentinel-data`** (partición NTFS
  `Windows-SSD`, UUID `E438D1CF38D1A0BA`). El catálogo orbital completo son
  ~12 GB y no entra en la partición raíz de Linux, así que los datos
  crudos viven en el disco de Windows y el repo solo los ve por el symlink.
  Montaje en `/etc/fstab` con `defaults,nofail,x-systemd.automount,uid=1000,
  gid=1000`: si Windows no está disponible el arranque no se rompe y `data/`
  queda como symlink roto (fallo ruidoso, no escritura silenciosa).
  Gotcha: `noacl` **no** es una opción válida de `ntfs3` (es de `ntfs-3g`);
  el kernel responde `ntfs3: Unknown parameter 'noacl'`.
  Gotcha: al editar `/etc/fstab` hay que usar `systemctl daemon-reload` y montar
  con `systemctl start mnt-windows.mount`; `mount /mnt/windows` pasa las opciones
  propias de systemd al kernel y falla con EINVAL.
- `data/gp_history/year=YYYY/part-*.parquet` — catálogo orbital (git-ignored).
- `data/gunter/` — páginas crudas (`pages/`, `meta/pages.parquet`),
  `tables.parquet`, `incidents.parquet` y el export tabular
  `gunter_tabular.parquet` (+`.csv`) de `notebooks/02_gunter_tabular.ipynb`
  (todo git-ignored).
- `data/.progress.json` — ventanas completadas para resume (git-ignored).
- `.env` — credenciales (`SPACE_TRACK_EMAIL`, `SPACE_TRACK_PASSWORD`,
  `NASA_API_KEY`). **Nunca commitear.**
- `.env.example` — plantilla de credenciales; mantenela al día.

`data/`, `.env`, `.venv/` y cualquier `*.parquet` están en `.gitignore`.

## Comandos

- Setup: `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
- Calidad: `pytest` (77 tests en `tests/`, sin red), `ruff check scripts/ tests/`,
  `ruff format`, `mypy scripts/`. Configuración en `pyproject.toml`; extras de
  dev vía `pip install -e ".[dev]"`. Los tests usan Parquets sintéticos en
  `tests/fixtures/`, uno por gotcha, así que corren sin `data/` ni credenciales.
- Descarga orbital: `python scripts/fetch_gp_history.py --start 2000-01-01` —
  **siempre acotar `--start`**: el archivo completo son ~12 GB y no entra en la
  partición raíz. Resume automático; `--limit 5` para pruebas; `--reset` solo
  intencional (clase "1 / lifetime").
- OMNI: `python scripts/fetch_omni.py --start 2012-01-01` (`--limit 1` para
  probar). Sin key. Ya ejecutado para 2012→2026; para 1963+ extendé el
  `--start` (el resume por año saltea lo ya bajado).
- DONKI: `python scripts/fetch_donki.py` (`--endpoints GST,SEP` para probar).
  Ya ejecutado para 2012→2026 en los 7 endpoints; el resume saltea lo ya bajado.
  Requiere `NASA_API_KEY`.
- Gunter's: `python scripts/fetch_gunter.py` (`--max-pages 100 --delay 2.0`
  para probar). Crawler por batches; resume-safe. Ya ejecutado (solo crawl
  completo una vez; si se re-corre, `--prune-aliases` limpia los alias
  `/doc_sdat/doc_sdat/<pag>` del sitio).
  Export tabular: `notebooks/02_gunter_tabular.ipynb` (ya ejecutado) →
  `data/gunter/gunter_tabular.parquet`.
- Credenciales: copiar `.env.example` → `.env` y completar (incluye
  `NASA_API_KEY`).
- **Atribución Gunter's obligatoria** (robots.txt permite crawlear pero la
  site se declara `noai`): derivados → "© Gunter Dirk Krebs 1996–2026,
  Gunter's Space Page (https://space.skyrocket.de)". No usar para entrenar IA.

## Convenciones (aplicar a todo script nuevo)

- Espejo de `fetch_gp_history.py`: `argparse` con `--help` descriptivo,
  `logging` (`%(asctime)s [%(levelname)s] %(message)s`), **retries con backoff
  exponencial** y **resume** vía claves estables en `data/.progress.json`.
- Salida en **Parquet particionado por año** (`year=YYYY/`), columnas
  normalizadas (datetimes en UTC, `Int64` nullable para enteros).
- Cortesía con APIs ajenas: pausa mínima entre requests, respetar rate limits,
  ventanas que se subdividen si fallan.
- Crawler de sitios web (`fetch_gunter.py`): respetar `robots.txt`, delay
  mínimo entre requests, guardar el HTML/texto crudo además de las tablas.
- **No agregar comentarios** al código salvo que se pidan.
- Cada fuente vive en su subcarpeta bajo `data/` (`data/gp_history`, después
  `data/omni`, `data/donki`, `data/gunter`).

## Decisiones registradas

- **Posición orbital exacta (SGP4)** para la Fase 3, propagando el TLE más
  cercano (±7 días) al pico de cada tormenta; el error de SGP4 crece con la
  antigüedad del TLE.
- **Event study poblacional** (efectos fijos por satélite) con Starlink
  feb-2022 como validación canónica.
- **Gunter's = capa narrativa** extra (fechas gruesas, causa en prosa): fuera
  del event study, solo validación puntual.
- Gotcha OMNI: **en OMNI no hay `Dst` ni `Kp`**. Los índices disponibles son
  `SYM_H`/`SYM_D` (corriente en anillo; `SYM_H` reemplaza a `Dst` pero **no** es
  numéricamente comparable) y `AE_INDEX`/`AL_INDEX`/`AU_INDEX`. Solo 3 canales
  de protones (10/30/60 MeV), y con **44,6% de nulos** (nulo = sin dato de
  evento, no flujo cero). Los umbrales de tormenta del §3.2 son
  `SYM_H ≤ −50 nT` **o** `AE_INDEX_max ≥ 1000 nT`.
- Gotcha OMNI: el CSV de HAPI **no trae fila de encabezado** — hay que pasar
  `header=None, names=<los nombres de /info>`. Sin eso, la primera fila de
  datos se vuelve el nombre de las columnas y el Parquet queda corrupto en
  silencio. El colector aborta si no logra enumerar `/info`.
- Gotcha OMNI: los fills de `OMNI_HRO_5MIN` son centinelas **pequeños por
  parámetro** (99.99 en `Pressure`, 99999.9 en `flow_speed`, 99999 en `SYM_H`,
  …), no `-1e31`. Se toman del campo `fill` de `HAPI /info`; un umbral `1e20`
  no los captura.
- Gotcha OMNI: `--parameters` está atado al orden de `/info`. HAPI devuelve
  solo lo pedido (hay que incluir `Time` explícitamente o no hay eje temporal) y
  rechaza subconjuntos desordenados con **error 1411 `Parameter out of order`**
  *devuelto con HTTP 200*. El colector reordena el subconjunto según `/info`.
  Además **no sobrescribe** una partición completa con un fetch de menos
  columnas sin `--reset`: sin ese guard una prueba con `--parameters SYM_H`
  borra en silencio las otras 45 columnas del año.
- Gotcha OMNI: las columnas con extremo horario llevan sufijo (`BZ_GSM_min`,
  `AE_INDEX_max`, `PR-FLX_10_max`); `SYM_H`/`SYM_D` son `min` **sin** sufijo
  (excepción deliberada, ver `AGG_MIN_SUFFIXED`). El
  mapeo es **posicional** según el orden de `/info`: un corrimiento de columnas
  no daría error visible, así que hay que revalidar contra valores conocidos
  (mínimos anuales de `SYM_H`) si se toca el dataset o el script.
- Gotcha OMNI: la cobertura del servidor llega ~24 días antes de la fecha de
  consulta (parada en 2026-09-03). Re-correr el colector completa 2026.
- Gotcha DONKI: la cadena causal va **`GST → CME`**, no al revés. Cada `GST`
  lista en `linked_activity_ids` los eventos que lo causaron; el `CME` no
  tiene back-reference. Buscar `gstID` dentro de `CME.linked_activity_ids`
  da **cero** filas y parece "no hay dato causal" cuando es el endpoint
  equivocado. Solo 138 de 9.951 CME están atribuidas a una tormenta.
- Gotcha DONKI: las columnas-lista de Parquet llegan como **`numpy.ndarray`**,
  no como `list`, así que `isinstance(x, list)` las descarta **en silencio**
  y deja el mapa de relaciones vacío. Usar `hasattr(x, "__iter__")`.
- Gotcha DONKI: **DONKI no tiene `isEarthDirected`**, ni como columna ni
  dentro del JSON `cmeAnalyses`. La dirección a Tierra se deriva de la
  geometría del cono (`latitude`/`longitude`/`halfAngle` en `CMEAnalysis`).
  El README afirmaba lo contrario; ya corregido.
- Gotcha DONKI: `SEP` 2018 y 2019 están en `.progress.json` como completadas
  pero **no escribieron Parquet** (la API devuelve 0 eventos). Por eso hay
  103 archivos y no 105. Re-correr no las recupera: hay que borrar la clave
  de `completed` a mano.
- Gotcha DONKI: las fechas son **strings ISO-8601 en UTC**, no timestamps;
  convertir con `pd.to_datetime(..., utc=True, format="mixed")`.
- Gotcha OMNI (RESUELTO): **`BZ_GSM` se agregaba con `AGG_MAX`**, o sea que
  los parquets guardaban el extremo *norte* y cualquier umbral de reconexión
  sur usaba el campo equivocado. Ahora está en `AGG_MIN` y la columna es
  `BZ_GSM_min` (ver `AGG_MIN_SUFFIXED` en `scripts/fetch_omni.py`). Congelado
  por `tests/test_fetch_omni.py::test_bz_gsm_south_component_is_preserved`,
  cuyo fixture es asimétrico a propósito para que un `max` no pase por
  accidente. Todos los años se re-descargaron con `--reset`.
- Gotcha collectors: `data/.progress.json` es un archivo **compartido por los
  4 scripts**. Cada uno escribe solo sus claves, pero antes cada uno
  reescribía el archivo entero y **borraba las claves de los otros** (la
  `frontier` de Gunter ya se perdió una vez en disco). Ahora todas las
  escrituras pasan por `save_progress_preserving` en `scripts/_progress.py`,
  que fusiona en vez de pisar. Cubierto por
  `tests/test_progress_contract.py`.
- Gotcha collectors: un `--reset` de un solo script **no** debe borrar el
  estado de los demás. `--reset` limpia el set en memoria de ese script, pero
  las claves ajenas sobreviven en disco.
- Gotcha collectors: **nunca marcar una ventana como completa si el stream se
  cortó**. `fetch_gp_history.fetch_window` levanta `PartialWindowError` si
  escribe filas y después falla: los datos en disco son válidos (no se borran),
  pero la ventana queda pendiente y se subdivide. Reintentar la misma ventana
  duplicaría las filas ya escritas, por eso ese caso no pasa por el retry normal.
- Gotcha Space-Track: **`gp_history` responde HTTP 200 con un cuerpo `error`**
  (`"Query range out of bounds..."`) cuando la ventana es grande. Parseado como
  CSV son filas con todas las columnas null salvo `CCSDS_OMM_VERS='error'`:
  el collector las escribía a Parquet como datos válidos y marcaba la ventana
  completa (8 años enteros perdidos en silencio). Ahora `QueryRangeError` lo
  levanta antes de tocar Parquet y, al ser rechazo **determinista**, no pasa
  por retries: el caller subdivide directamente.
- Gotcha collectors: **escritura atómica**. Los 4 collectors escriben a `.tmp`
  y hacen `os.replace` (`write_parquet_atomic`), así que un `kill -9` a mitad
  no deja un parquet truncado que se lee como "válido".
- Gotcha collectors: `--limit` cuenta **descargas**, no ventanas consideradas.
  Si contaba las omitidas, `--limit 1` sobre datos ya completos no bajaba nada
  y parecía un bug de red.
- Gotcha Gunter's: `load_existing` **no** debe tragar una excepción y devolver
  `[]`; eso hacía que `flush` reescribiera `tables.parquet` solo con las filas
  nuevas, perdiendo el corpus entero. Ahora levanta `CorpusUnreadableError`.
- Gotcha: en los parquet de `gp_history`, `DECAY_DATE` activo es `""` (no
  `NaN`) → filtrar con `.astype(str).ne("")`. Por eso `DECAY_DATE` está
  **deliberadamente fuera** de `DATETIME_COLUMNS`: parsearlo lo volvería
  `NaT`, y `str(NaT) != ""` haría que todo objeto vivo pareciera decaído.
- Gotcha Gunter's: el sitio sirve **alias duplicados** `/doc_sdat/doc_sdat/<pag>.htm`
  que redirigen al canónico. El crawler los normaliza y puede limpiarse con
  `--prune-aliases`; no volver a crawlear el sitio completo (lento y
  churnoso). El export tabular es **sin clasificar**; la pérdida
  de Starlink feb-2022 no está narrada por Gunter.
- Gotcha SGP4: la librería devuelve coordenadas **TEME (inerciales)**. Sin rotar
  por el GMST (`sgp4.propagation.gstime(jd + fr)`) la longitud sale
  desplazada cientos de grados: el satélite "se mueve" pero sobre el meridiano
  equivocado. La latitud no se afecta (la rotación es sobre Z) y la altitud
  necesita el elipsoide WGS-84 (esfera → ~7 km de error). Cadena completa
  validada contra posición publicada de la ISS: Δ ~0,0003° / 12 m.
  Congelado en `tests/test_sgp4_propagation.py` (el desplazamiento del track
  terrestre ~23,7° al oeste por órbita solo sale con GMST bien).
- Gotcha API: `TleService.snapshot` tardaba ~20 s con `df.iterrows()` +
  `to_utc()` por fila sobre 271k filas (el parquet se lee en 0,24 s). Ahora
  está vectorizado: `to_datetime` una vez por columna y `groupby().idxmin()`
  para ganadores (~1 s); `_to_record` solo se llama por ganador.
- Gotcha web: `Cartesian3.fromDegrees(null, …)` lanza `DeveloperError`. Un
  solo satélite con `propagated=false` (objeto reentrando, `SGP4 error 1/6`)
  abortaba el render de los 1.462 siguientes y el `catch` lo ocultaba.
  `Globe.renderSatellites` saltea coordenadas no finitas; el tipo
  `SatellitePosition` refleja `latitude_deg/longitude_deg: number | null`.
- Gotcha entorno: **nunca `pkill -f <palabra>` en un comando que contiene esa
  palabra** — el cmdline del propio shell coincide y se mata a sí mismo (dejó
  Vite "reiniciado" sin reiniciar y mató la API). Matar por PID sacado de
  `ss -tlnp | grep ':puerto'`.
- Gotcha web (geometría CME, `geometry.ts`): el frame del cono es el
  **heliocéntrico de DONKI** (`lat/lon` del `CMEAnalysis`, lon 0/lat 0 = Tierra).
  El mundo Cesium no usa unidades físicas para el viaje Sol→Tierra: distancia
  comprimida `VISUAL_AU_M` (1 AU real → 20 000 km), Sol en `−K·eje`, Tierra en
  el origen, frente en `−K·eje + K·d(t)·eje`. El chip `1 AU ≈ 20.000 km` se
  renderiza siempre que hay conos (ADR-0005). Los 5 anillos del frente respetan
  el emparejamiento de la superficie solar: índice 0 = más ancho y más opaco
  (0.85) → estrecho difuminado (0.08).
- Gotcha web (paridad SGP4): la propagación en cliente usa **satellite.js@5**
  (JS puro) con `propagate(satrec, Date)`, no `sgp4` manual ni @7 (WASM rompe
  el prebundle de Vite). v5 devuelve `{position}` con nulos **o** `[false,
  false]`/boolean en error SGP4: el guard es
  `typeof state.position !== "object" || state.position === null`. La paridad
  contra la cadena Python (`packages/core`) está congelada en fixtures:
  `apps/web/scripts/gen_fixtures.py` (4 casos, 8 ok + 3 error) y
  `propagate.test.ts` (Δ < 0.01°/0.1 km). Un TLE decaído (p. ej. 48560) falla
  igual en JS y Python (error 1/6).
- Gotcha web (worker + snapshot): `api.tleSnapshot` limita a **2000** objetos y
  el cliente propaga en un Web Worker; `updateSatellitePositions` por frame
  solo asigna coordenadas. El fallback a `/positions` (servidor) solo entra si
  el snapshot falla; play/scrub no piden posiciones por frame (log esperado:
  `positions_requests_during_play=0`). La población del snapshot (orden
  `norad_id`, límite 2000) es la misma que la de `positioner`/`positions`: al
  cruzar de año un objeto puede quedar fuera si su TLE activo está en el año
  nuevo (filtro `epochs.dt.year`).
- Gotcha web (rediseño): fuentes Geist/Geist Mono y Phosphor self-hosted
  (sin CDN): los `.woff2` de Geist viven en `src/assets/fonts/`; los iconos se
  importan con `import "@phosphor-icons/web/regular"` (familia única, clases
  `ph ph-<nombre>`). `package-lock.json` **no se commitea**. AA: el texto
  pequeño usa `slate-400` o tokens (`--cme-text-faint: #6f809c`); `slate-500/600`
  fallan contraste a 12px sobre `#070b14`.

## Política de datos

- Space-Track `GP_HISTORY` es clase "1 / lifetime": el archivo completo son
  ~12 GB y **no entra** en la partición raíz de Linux (56 GB, 98% lleno). Va
  acotado por fechas (`--start`) y su destino es `data/`, que debe apuntar a
  la partición de Windows. Antes de descargar: reservar el disco, no asumir
  que "ya está".
- USSPACECOM permite redistribución de datos SSA básicos citando
  `USSPACECOM/18 SDS`.
- Todos los timestamps son **UTC**.

## Agent skills

### Issue tracker

Los issues y specs viven como GitHub issues en `pxtroniwnl/cme-sentinel`,
gestionados con la CLI `gh`. Ver `docs/agents/issue-tracker.md`.

### Triage labels

Cinco estados de triage, todos bajo el prefijo `status:` (`status:needs-triage`,
`status:needs-info`, `status:ready-for-agent`, `status:ready-for-human`,
`status:wontfix`). Ver `docs/agents/triage-labels.md`.

### Domain docs

Single-context: un glosario (`docs/glossary.md`) y un set de ADRs
(`docs/architecture/decisions/`). Ver `docs/agents/domain.md`.
