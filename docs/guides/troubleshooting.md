# Troubleshooting

Síntomas reales, ordenados por frecuencia. La mayoría no son bugs: son datos
que no están donde la app los busca.

## Índice

- [La web no carga](#la-web-no-carga)
- [El globo sale negro](#el-globo-sale-negro)
- [El layout está roto](#el-layout-está-roto)
- [La API devuelve vacío](#la-api-devuelve-vacío)
- [No aparecen satélites](#no-aparecen-satélites)
- [Los valores no coinciden con lo esperado](#los-valores-no-coinciden-con-lo-esperado)
- [Los tests fallan](#los-tests-fallan)

---

## La web no carga

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:5173/
```

Si devuelve `000`, el dev server no está corriendo:

```bash
cd apps/web && npm install && npm run dev
```

Para verla desde otra máquina en la red, hace falta `--host 0.0.0.0` (no
`127.0.0.1`) y abrir `http://<ip-de-tu-maquina>:5173/`.

Si la web carga pero la API no, la app funciona y muestra cero datos. El
estado aparece arriba a la derecha.

## El globo sale negro

El error en consola es:

```text
InvalidStateError: The source image could not be decoded.
```

Es **Cesium sin assets**. Vite no empaqueta los workers, shaders ni texturas
de CesiumJS: se piden a `CESIUM_BASE_URL`, que se fija en
`src/cesiumWindow.ts`.

| Entorno | `CESIUM_BASE_URL` | Qué hacer |
|---|---|---|
| dev | `/node_modules/cesium/Build/Cesium` | Nada, es el default |
| build | `/cesium` | `npm run copy:cesium` |

Verificar que existe:

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  http://127.0.0.1:5173/node_modules/cesium/Build/Cesium/Assets/Textures/moon_small.jpg
```

Un `404` significa que el dev server no está sirviendo `node_modules`. En
`vite.config.ts`, `server.fs.allow` debe incluir el raíz del repo.

### Las texturas fallan con 400

El `TileMatrixSet` de NASA GIBS es **`GoogleMapsCompatible_Level8`**, no
`Level9`. Con Level9 GIBS responde 400 y el globo queda negro.

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/2/1/2.jpeg"
```

## El layout está roto

Paneles apilados, texto encima del globo, todo shifted.

**Sintoma diagnóstico**: el CSS pesa ~25 kB en vez de ~34 kB. Significa que
**Tailwind no se procesó**, y las utilidades (`absolute`, `inset-0`, `z-10`)
no existen.

Causa: falta `apps/web/postcss.config.js`. Sin ese archivo, PostCSS no corre
ningún plugin.

```bash
ls apps/web/postcss.config.js
```

### Un panel aparece del lado equivocado

`position: relative` gana sobre `position: absolute` **en la hoja de estilos**,
no por el orden de las clases en el HTML. Poner ambas produce un elemento
posicionado relativamente, dentro de un contenedor normal.

## La API devuelve vacío

Casi siempre es `CME_DATA_DIR`. La API **no falla** cuando una fuente falta:
devuelve la estructura vacía con `available: false`, para que un origen
ausente no rompa la app.

```bash
curl -s localhost:8000/api/meta/sources | jq '.sources'
```

| Fuente | Ruta esperada |
|---|---|
| `omni` | `data/omni/year=YYYY/` |
| `donki` | `data/donki/CME/year=YYYY/` |
| `gp_history` | `data/gp_history*/year=YYYY/` |

### `available: false` con datos en disco

`available` en `gp_history` significa **que hay Parquet real**, no que el
directorio exista. El colector crea `year=YYYY/` *antes* de escribir el primer
batch, así que una descarga abortada deja un árbol vacío que parece disponible.

```bash
find data/gp_history -name '*.parquet' | head
```

Si no devuelve nada, la descarga no llegó a escribir nada.

## No aparecen satélites

Tres causas posibles, en orden de frecuencia:

**1. El catálogo orbital no está descargado.** El panel de riesgo lo dice
explícitamente. Ver [gp-history.md](../data/gp-history.md).

**2. El scope no está declarado.** Las descargas filtradas van a su propio
directorio, y por diseño la API solo lee los scopes que conoce:

```bash
CME_GP_HISTORY_DIRS='["/srv/data/gp_history","/srv/data/gp_history_starlink"]'
```

Un scope no declarado es invisible. Eso es deliberado: es lo que impide
confundir una descarga parcial con el catálogo completo.

**3. La fecha está fuera de lo descargado.** Cada TLE se elige dentro de ±7
días del instante evaluado ([ADR-0004](../architecture/decisions/0004-tle-historical.md)).
Fuera de esa ventana no hay nada que mostrar, y la app lo dice en vez de
inventar una posición.

## Los valores no coinciden con lo esperado

### Buscando `Dst` o `Kp`

**No existen en OMNI.** Los índices disponibles son `SYM_H`/`SYM_D` y
`AE_INDEX`/`AL_INDEX`/`AU_INDEX`. Los umbrales del proyecto son
`SYM_H ≤ -50 nT` **o** `AE_INDEX_max ≥ 1000 nT`.

`SYM_H` reemplaza a `Dst` pero **no es numéricamente comparable**.

### Buscando `isEarthDirected`

**No existe en DONKI**, ni como columna ni dentro del JSON `cmeAnalyses`. La
dirección a Tierra se deriva de la geometría del cono.

Consecuencia: el criterio es un umbral de separación angular y es una
simplificación. Una CME marcada "no dirigido" puede afectar igual.

### Buscando la cadena causal al revés

La cadena va **`GST → CME`**: cada `GST` lista en `linked_activity_ids` los
eventos que lo causaron. El `CME` no tiene back-reference.

Buscar el `gstID` dentro de `CME.linked_activity_ids` da **cero filas** y
parece "no hay dato causal" cuando en realidad es el endpoint equivocado.

Solo una fracción de los CMEs tiene tormenta atribuida: en 2022, 8 de 21
enlaces GST apuntan a un CME.

### `BZ_GSM` con el signo invertido

`BZ_GSM` se agrega con **min** y la columna se llama **`BZ_GSM_min`**: es el
componente sur, el que favorece reconexión. Con `max` se guardaría el extremo
norte y cualquier umbral de reconexión usaría el campo equivocado.

### Protones que aparecen como cero

Un nulo **significa "no hubo evento"**, no "hubo flujo cero". Casi la mitad de
las horas no tienen dato. Cuando falta, la app muestra "Sin dato".

Si una partición está 100% nula, es normal: no hubo evento SEP.

### El cono se ve raro o al revés

El corte del cono sobre la esfera solar usa el **ángulo de inclinación**
(complemento del semiancho), no el semiancho directo. El radio del anillo es
exactamente `90° − halfAngle`.

Un semiancho **menor** produce un círculo **mayor**: es un cono más divergente.

## Los tests fallan

### `ModuleNotFoundError: No module named 'fetch_donki'`

Falta la raíz de `scripts/` en el path de pytest. Está en `pyproject.toml`:

```toml
[tool.pytest.ini_options]
pythonpath = [".", "scripts"]
```

### `ModuleNotFoundError: No module named 'cme_sentinel_core'`

Los packages no están instalados:

```bash
pip install -e packages/core -e packages/data-access -e packages/schemas
```

### Tests que escriben en `data/`

`fetch_window` crea `year=YYYY/` antes de escribir el primer batch. Los tests
que lo llaman tienen que parchear `DATA_DIR`, `OUT_DIR` y `PROGRESS_FILE` a
`tmp_path`. Hay un fixture `autouse` para eso; si un test nuevo escribe en el
`data/` real, va a dejar un árbol vacío que después hace que la API reporte
`available: true`.

### `datetime has no attribute UTC`

`datetime.UTC` es 3.11+. El `mypy` estaba configurado con
`python_version = "3.10"` y fallaba aunque el código fuera correcto.

### Tests de gotchas que fallan de golpe

`tests/test_gotchas_e2e.py` lee los Parquet reales. Si un dato se
re-descargó con un esquema distinto, esos tests son los primeros en avisar.
No los skips: esos son los que están bien.

## Reportar un bug

Incluí:

```bash
curl -s localhost:8000/api/meta/sources | jq .
git rev-parse --short HEAD
```

Y el resultado de `python scripts/fetch_gp_history.py --limit 1` si el
problema tiene que ver con datos.
