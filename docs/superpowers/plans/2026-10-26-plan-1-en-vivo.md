# Plan 1 — Visor "en vivo" de punta a punta

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web pública con la Tierra en 3D, todo el catálogo de satélites
activos en su posición real, filtros, buscador, ficha de satélite y panel de
clima espacial en vivo (NOAA), desplegada en Vercel (plan Hobby).

**Architecture:** Un paquete Python stdlib (`pipeline/`) sabe descargar y
normalizar CelesTrak y NOAA SWPC. En el build de Vercel genera el estático
`/data/catalog.json`, que se refresca con un deploy diario disparado por un
cron. La función serverless `api/spaceweather.py` sirve el clima espacial
bajo demanda con caché CDN de 5 min. Un frontend React + CesiumJS (`web/`)
lee ambos y propaga las órbitas con satellite.js en un Web Worker. GitHub
Actions solo corre los tests.

**Tech Stack:** Python 3.12+ (solo stdlib + pytest, gestionado con uv);
Node 22, Vite + React (la versión que traiga la plantilla), TypeScript, CesiumJS 1.146, satellite.js 7.1,
vitest; Vercel (estático + funciones Python + cron + Deploy Hook); GitHub
Actions solo para CI.

**Spec:** `docs/superpowers/specs/2026-10-26-visor-3d-design.md`

Este es el primero de cuatro planes. Los siguientes, que no entran aquí, son:
- Plan 2: CMEs de DONKI, la cuenta regresiva y el riesgo estimado.
- Plan 3: replay medido con OMNI y Space-Track.
- Plan 4: pulido visual estilo NASA Eyes, con etiquetas por proximidad, el Sol en escena y modo móvil degradado.

## Global Constraints

- Todos los timestamps se guardan y se muestran en **UTC** en ISO 8601 con `Z`.
- **Sin comentarios en el código** (AGENTS.md).
- Credenciales solo en `.env` o en los secretos de CI. Este plan no usa ninguna.
- El navegador nunca llama directo a NASA/NOAA/CelesTrak: solo lee `/data/catalog.json` y `/api/spaceweather`.
- La UI tiene todo el texto en español e inglés. Ningún literal visible queda fuera de `web/src/i18n/`.
- No se toca `README.md` (no debe explicar el cómo).
- Pipeline: solo stdlib en runtime (`urllib.request`, `json`, `csv`); pytest como dev.
- Para el globo no se usa ninguna dependencia de Cesium ion ni token. Las texturas son locales.

## Decisiones fijadas en este plan (llamadas mías)

- **Régimen orbital** (misma regla que `notebooks/01_validate_and_explore.ipynb`, con dos huecos cerrados):
  - LEO si perigeo ≤ 2000 y apogeo ≤ 2000.
  - MEO si perigeo > 2000 y apogeo < 35000.
  - GEO si perigeo ≥ 35000 y apogeo ≤ 41000.
  - HEO si apogeo ≥ 35000 y perigeo < 35000, **o** si perigeo ≤ 2000 y 2000 < apogeo < 35000.
  - UNKNOWN en cualquier otro caso. Todas las alturas en km sobre R = 6378.137 km.
- **Perigeo/apogeo desde OMM**: `a = (μ / n²)^(1/3)` con μ = 398600.4418 km³/s² y `n` = MEAN_MOTION·2π/86400 rad/s. Luego `perigeo = a(1−e) − R` y `apogeo = a(1+e) − R`.
- **Tormenta en vivo** = NOAA G-scale con el último Kp: G1 ≥ 5, G2 ≥ 6, G3 ≥ 7, G4 ≥ 8, G5 ≥ 9. El criterio SYM-H/AE del spec es para el replay con OMNI (Plan 3), porque SWPC no publica SYM-H.
- **SEP en vivo** = NOAA S-scale con el flujo GOES ≥10 MeV (pfu): S1 ≥ 10, S2 ≥ 100, S3 ≥ 1e3, S4 ≥ 1e4, S5 ≥ 1e5.
- **Agregación del viento solar 1 min → 10 min**:
  - `speed` y `density`: media.
  - `bz_gsm`: **mínimo**.
  - `bt`: máximo.
  - Solo se usan las filas con `active == true`. Los `null` se ignoran y no cuentan como cero.
- **Umbrales de "dato viejo"** (edad de la última muestra):
  - viento/mag: 45 min
  - protones: 45 min
  - Kp: 6 h
  - catálogo: 48 h
- **Despliegue**: Vercel Hobby, con estos límites verificados: cron como mucho 1 vez al día, 100 deploys al día y 4.5 MB por respuesta de función.
  - `base` de Vite en `/` y `CESIUM_BASE_URL` en `/cesium`.
  - El catálogo es estático y se regenera en cada build. Un cron diario (`0 6 * * *`) dispara `/api/refresh`, que hace POST al Deploy Hook.
  - El clima espacial lo sirve la función `/api/spaceweather` con `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`.
  - El repo puede quedar privado.

## Endpoints verificados (2026-10-26)

- `https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json`: lista de OMM.
- `https://celestrak.org/pub/satcat.csv`: columnas `OBJECT_ID, NORAD_CAT_ID, OBJECT_TYPE, OWNER, …`.
- `https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json`: `time_tag, active, proton_speed, proton_density`, más recientes primero.
- `https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json`: `time_tag, active, bt, bz_gsm`.
- `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json`: lista de `{time_tag, Kp, …}`.
- `https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json`: `{time_tag, flux, energy}`, filtrando `energy == ">=10 MeV"`.
- Los `time_tag` de SWPC sin `Z` son UTC.
- Ojo: los antiguos `products/solar-wind/*.json` devuelven 404.

## Review Focus

1. **Un satélite cuya propagación falla** (decaído o con elementos corruptos) no debe romper el lote. Su posición queda `NaN` y el punto se oculta. Lo cubre la Task 6.
2. **Una fuente de NOAA caída o devolviendo HTML** no debe tumbar el servicio. `/api/spaceweather` responde 200 con esa fuente en `ok: false`, conserva el resto, y la UI la muestra como "sin dato". Lo cubren las Tasks 3, 4 y 11.
3. **Datos viejos**: si NOAA deja de actualizar o el deploy diario falla, la UI marca cada fuente vencida y no dice "en vivo". Lo cubren las Tasks 4 y 9.
4. **Valores `null` y huecos** en el viento solar no deben promediarse como cero. Lo cubre la Task 3.
5. **Búsqueda sin resultados, o filtros que ocultan todo**: el globo sigue usable y se muestra "0 objetos". Lo cubre la Task 8.

---

### Task 1: Pipeline: esqueleto y mecánica orbital

**Files:**
- Create: `pipeline/pyproject.toml`, `pipeline/src/sentinel/__init__.py`, `pipeline/src/sentinel/orbit.py`
- Test: `pipeline/tests/test_orbit.py`
- Modify: `.gitignore` (añadir `node_modules/`, `web/dist/`, `web/public/data/`)

**Interfaces:**
- Produces: `orbit.perigee_apogee_km(mean_motion_rev_day: float, ecc: float) -> tuple[float, float]`, `orbit.regime(perigee_km: float | None, apogee_km: float | None) -> str` ∈ `{"LEO","MEO","GEO","HEO","UNKNOWN"}`

- [ ] **Step 1:** `pyproject.toml` con `requires-python = ">=3.12"`, paquete `sentinel` en `src/`, `[dependency-groups] dev = ["pytest"]`.
- [ ] **Step 2: Test que falla**

```python
import pytest
from sentinel.orbit import perigee_apogee_km, regime

def test_iss_like():
    p, a = perigee_apogee_km(15.5, 0.0005)
    assert p == pytest.approx(413, abs=5) and a == pytest.approx(420, abs=5)
    assert regime(p, a) == "LEO"

@pytest.mark.parametrize("n,e,expected", [
    (1.0027, 0.0002, "GEO"),
    (2.0056, 0.005, "MEO"),
    (2.0, 0.74, "HEO"),
])
def test_regimes(n, e, expected):
    assert regime(*perigee_apogee_km(n, e)) == expected

def test_regime_edge_cases():
    assert regime(None, 500) == "UNKNOWN"
    assert regime(300, 20000) == "HEO"
    assert regime(36000, 50000) == "UNKNOWN"
```

- [ ] **Step 3:** `cd pipeline && uv run pytest tests/test_orbit.py -v`. Debe fallar con un ImportError.
- [ ] **Step 4:** Implementar ambas funciones con las fórmulas y la regla de "Decisiones fijadas".
- [ ] **Step 5:** Correr de nuevo los tests. Deben pasar (PASS).
- [ ] **Step 6:** Hacer commit: `feat(pipeline): mecánica orbital y régimen`.

### Task 2: Pipeline: catálogo desde CelesTrak

**Files:**
- Create: `pipeline/src/sentinel/http.py`, `pipeline/src/sentinel/catalog.py`
- Test: `pipeline/tests/test_catalog.py`, fixtures `pipeline/tests/fixtures/gp_active.json` (3 OMM reales, entre ellos la ISS 25544) y `pipeline/tests/fixtures/satcat.csv` (encabezado y las mismas 3 filas, más una sin GP)

**Interfaces:**
- Consumes: `orbit.perigee_apogee_km`, `orbit.regime`
- Produces:
  - `http.get_json(url: str, timeout: float = 60) -> object` y `http.get_text(url: str, timeout: float = 60) -> str`. Usan `urllib.request` con User-Agent `cme-sentinel/0.1`. Lanzan `SourceError` si el status no es 200 o si el JSON no parsea, por ejemplo cuando llega HTML.
  - `catalog.build_catalog(omms: list[dict], satcat_csv: str) -> list[dict]`. Cada objeto tiene estas claves: `id` (int), `name`, `cospar`, `type` (PAY/R/B/DEB/UNK, del SATCAT o `"UNK"`), `owner` (del SATCAT o `"UNK"`), `regime`, `perigee_km`, `apogee_km` (redondeados a 1 decimal) y `omm`, que guarda solo las claves que pide `json2satrec`: OBJECT_NAME, OBJECT_ID, EPOCH, MEAN_MOTION, ECCENTRICITY, INCLINATION, RA_OF_ASC_NODE, ARG_OF_PERICENTER, MEAN_ANOMALY, EPHEMERIS_TYPE, CLASSIFICATION_TYPE, NORAD_CAT_ID, ELEMENT_SET_NO, REV_AT_EPOCH, BSTAR, MEAN_MOTION_DOT, MEAN_MOTION_DDOT.

- [ ] **Step 1: Test que falla**
  - `test_iss_enriched`: el objeto 25544 tiene `regime == "LEO"`, `type == "PAY"` y `owner` igual al del fixture. Además, `set(obj["omm"]) == OMM_KEYS`.
  - `test_missing_satcat_row_gives_unk`: un OMM sin fila en el SATCAT da `type == owner == "UNK"`.
  - `test_omm_with_bad_mean_motion_is_dropped`: con `MEAN_MOTION: 0`, el objeto se excluye y no se lanza excepción.
  - `test_get_json_html_raises`: hace monkeypatch de `urlopen` para que devuelva `b"<html>"` y espera `SourceError`.
- [ ] **Step 2:** Correr los tests. Deben fallar (FAIL).
- [ ] **Step 3:** Implementar `http.py` y `catalog.py`. Usar `csv.DictReader` indexado por `NORAD_CAT_ID`.
- [ ] **Step 4:** Correr los tests. Deben pasar (PASS).
- [ ] **Step 5:** Hacer commit: `feat(pipeline): catálogo CelesTrak + SATCAT`.

### Task 3: Pipeline: clima espacial en vivo (NOAA SWPC)

**Files:**
- Create: `pipeline/src/sentinel/spaceweather.py`
- Test: `pipeline/tests/test_spaceweather.py`, fixtures recortadas `rtsw_wind_1m.json`, `rtsw_mag_1m.json`, `kp.json`, `protons.json` en `pipeline/tests/fixtures/`

**Interfaces:**
- Produces:
  - `aggregate_wind(wind: list[dict], mag: list[dict], minutes: int = 10) -> list[dict]`. Devuelve filas `{t, speed, density, bz_min, bt_max}` ordenadas por `t` ascendente. `t` es el inicio del bloque en ISO con `Z`, y los valores son `float | None`.
  - `kp_series(raw: list[dict]) -> list[dict]` → `{t, kp}`.
  - `protons10_series(raw: list[dict]) -> list[dict]` → `{t, flux}`.
  - `g_scale(kp: float | None) -> int` (0–5) y `s_scale(flux_pfu: float | None) -> int` (0–5).
  - `build_spaceweather(wind, mag, kp, protons) -> dict` con `{series: {wind, kp, protons10}, latest: {speed, density, bz_min, bt_max, kp, protons10, t_wind, t_kp, t_protons}, status: {g, s, storm: g >= 1, sep: s >= 1}}`.

- [ ] **Step 1: Test que falla**

```python
def test_bz_uses_min_and_ignores_null_and_inactive():
    wind = [{"time_tag": "2026-10-26T18:0%d:00" % m, "active": True,
             "proton_speed": 400.0, "proton_density": None if m == 1 else 5.0} for m in range(3)]
    mag = [{"time_tag": "2026-10-26T18:0%d:00" % m, "active": True, "bt": 5.0, "bz_gsm": bz}
           for m, bz in [(0, 2.0), (1, -7.5), (2, 1.0)]]
    mag.append({"time_tag": "2026-10-26T18:03:00", "active": False, "bt": 99.0, "bz_gsm": -99.0})
    [row] = aggregate_wind(wind, mag)
    assert row["t"] == "2026-10-26T18:00:00Z"
    assert row["bz_min"] == -7.5 and row["bt_max"] == 5.0
    assert row["density"] == 5.0 and row["speed"] == 400.0

@pytest.mark.parametrize("kp,g", [(None, 0), (4.67, 0), (5.0, 1), (6.33, 2), (8.67, 4), (9.0, 5)])
def test_g_scale(kp, g): assert g_scale(kp) == g

@pytest.mark.parametrize("f,s", [(None, 0), (9.9, 0), (10, 1), (150, 2), (1e5, 5)])
def test_s_scale(f, s): assert s_scale(f) == s

def test_protons_only_10mev(): ...
```

  En `test_protons_only_10mev`, el fixture mezcla energías y se comprueba que solo quedan las filas `>=10 MeV`. Añadir también `test_build_spaceweather_from_fixtures`: `status` y `latest` se calculan a partir de la última muestra de cada fixture.
- [ ] **Step 2:** Correr los tests. Deben fallar (FAIL).
- [ ] **Step 3:** Implementar. Al parsear `time_tag`, si viene sin zona se asume UTC. El bloque es `floor(t, 10 min)`. Si un bloque no tiene valores válidos, el resultado es `None`.
- [ ] **Step 4:** Correr los tests. Deben pasar (PASS).
- [ ] **Step 5:** Hacer commit: `feat(pipeline): clima espacial NOAA en vivo`.

### Task 4: Pipeline: comando `catalog` y payload de clima espacial

**Files:**
- Create: `pipeline/src/sentinel/__main__.py`, `pipeline/src/sentinel/build.py`
- Test: `pipeline/tests/test_build.py`

**Interfaces:**
- Consumes: Tasks 2 y 3.
- Produces:
  - `SourceStatus` = `{ok: bool, fetched_at: str, latest_sample: str | null, error: str | null}`.
  - `build.write_catalog(out_dir: Path, fetch: Callable[[str], object] = default_fetch, now: Callable[[], datetime] = utcnow) -> dict`. Escribe `<out_dir>/catalog.json` = `{generated_at, source: SourceStatus, objects}` de forma atómica (`.tmp` + `os.replace`, `separators=(",", ":")`). Si CelesTrak o el SATCAT fallan, lanza `SourceError` y no escribe nada.
  - CLI: `python -m sentinel catalog --out <dir>`. Sale con código 0 si todo va bien y con 1 si se produce un `SourceError`, imprimiendo el error en stderr.
  - `build.spaceweather_payload(fetch=default_fetch, now=utcnow) -> dict`. Devuelve la salida de `build_spaceweather` más `generated_at` y `sources: {swpc_wind, swpc_mag, swpc_kp, swpc_protons: SourceStatus}`. Si una fuente falla, queda `ok: false` con `error`, y en `build_spaceweather` sus datos se tratan como lista vacía. Nunca lanza por una fuente caída.

- [ ] **Step 1: Test que falla**
  - `test_write_catalog`: `fetch` falso servido desde fixtures. Se espera `catalog.json` escrito con `source.ok` y 3 objetos.
  - `test_catalog_down_exits_nonzero`: `fetch` lanza `SourceError` para la URL de CelesTrak. Se espera que `main(["catalog", "--out", d])` devuelva 1 y que no exista `catalog.json`.
  - `test_one_source_down_keeps_others`: `fetch` lanza para la URL de Kp. Se espera `sources.swpc_kp.ok is False`, con `error` lleno, el resto en `ok`, y `latest.kp is None`.
- [ ] **Step 2:** Correr los tests. Deben fallar (FAIL).
- [ ] **Step 3:** Implementar `build.py` y `__main__.py` (argparse con el subcomando `catalog`; `main(argv) -> int`).
- [ ] **Step 4:** Correr los tests. Deben pasar (PASS).
- [ ] **Step 5: Smoke real:** `cd pipeline && uv run python -m sentinel catalog --out ../web/public/data` debe dar más de 10000 objetos. `uv run python -c "from sentinel.build import spaceweather_payload as p; import json; print(json.dumps(p()['sources'], indent=1))"` debe mostrar las 4 fuentes con `ok: true`.
- [ ] **Step 6:** Hacer commit: `feat(pipeline): comando catalog y payload de clima espacial`.

### Task 5: Web: esqueleto + globo realista

**Files:**
- Create: `web/` (Vite React TS), `web/vite.config.ts`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/globe/createViewer.ts`, `web/src/styles.css`, `web/public/textures/earth-day.jpg`, `web/public/textures/earth-night.jpg`, `web/public/textures/SOURCES.md`

**Interfaces:**
- Produces: `createViewer(container: HTMLElement): Cesium.Viewer`.

- [ ] **Step 1:** Crear el proyecto con `npm create vite@latest web -- --template react-ts` y luego `npm i cesium@1.146 satellite.js@7.1` y `npm i -D vite-plugin-static-copy vitest`.
- [ ] **Step 2:** Configurar `vite.config.ts`:
  - `base: "/"`.
  - `viteStaticCopy` copia `node_modules/cesium/Build/Cesium/{Workers,ThirdParty,Assets,Widgets}` a `cesium/`.
  - `define: { CESIUM_BASE_URL: JSON.stringify("/cesium") }`.
  - Importar `cesium/Build/Cesium/Widgets/widgets.css`.
- [ ] **Step 3:** Texturas de 4096×2048 en dominio público:
  - Día: NASA Blue Marble Next Generation (topo + bathy).
  - Noche: NASA Black Marble 2016.
  - Anotar las URLs de origen en `SOURCES.md`. Cada archivo debe pesar 3 MB o menos.
- [ ] **Step 4:** Implementar `createViewer`:
  - `baseLayer`: la textura de día con `SingleTileImageryProvider.fromUrl` y `dayAlpha: 1, nightAlpha: 0`. Encima va la capa de noche con `dayAlpha: 0, nightAlpha: 1`.
  - `globe.enableLighting = true`, `globe.dynamicAtmosphereLighting = true`, `skyAtmosphere.show = true`.
  - Widgets apagados: `baseLayerPicker`, `geocoder`, `homeButton`, `sceneModePicker`, `navigationHelpButton`, `fullscreenButton`, `infoBox`, `selectionIndicator`.
  - Activos: `timeline: true`, `animation: true`.
  - Reloj en `JulianDate.now()`, `shouldAnimate = true`, `multiplier = 1`.
  - Sin terreno.
- [ ] **Step 5:** `npm run build` debe salir con código 0. Con `npm run dev`, el globo debe verse con el día y la noche correctos para la hora UTC actual, sin errores en la consola ni pedidos a `ion.cesium.com` (revisar con la skill `run` o en el navegador).
- [ ] **Step 6:** Hacer commit: `feat(web): globo Cesium con día/noche local`.

### Task 6: Web: propagación de órbitas en Worker

**Files:**
- Create: `web/src/data/types.ts`, `web/src/orbits/propagate.ts`, `web/src/orbits/propagator.worker.ts`
- Test: `web/src/orbits/propagate.test.ts`

**Interfaces:**
- Produces:
  - `types.ts`: `Regime`, `CatalogObject` (es el espejo de las claves de la Task 2), `Catalog` (`{generated_at, source: SourceStatus, objects}`), `SpaceWeatherPayload` (salida de `spaceweather_payload`, con `sources: Record<"swpc_wind"|"swpc_mag"|"swpc_kp"|"swpc_protons", SourceStatus>`) y `SourceStatus`, que reflejan la Task 4.
  - `buildSatrecs(objs: CatalogObject[]): (SatRec | null)[]`. Usa `json2satrec(obj.omm)` y devuelve `null` si lanza.
  - `positionsEcf(satrecs: (SatRec | null)[], date: Date, out: Float64Array): number`. Escribe en `out` las posiciones xyz en **metros** ECF (3 por objeto), pone `NaN` donde falla y devuelve cuántos fallaron.
  - Mensajes del worker:
    - entrada: `{type: "init", omms: CatalogObject["omm"][]}` y `{type: "tick", t: number}` (ms epoch).
    - salida: `{type: "positions", t: number, buf: Float64Array}` (transferido) y `{type: "ready", failed: number}`.

- [ ] **Step 1: Test que falla**
  - `iss position has plausible altitude`: el OMM de la ISS del fixture, en su EPOCH, da `|r|` entre 6.7e6 y 6.85e6 m.
  - `bad omm yields NaN and counts failure`: con `MEAN_MOTION: -1` o con un OMM decaído que propaga a `null`, `out` queda en `NaN` en ese índice, retorna `1` y los demás índices son finitos.
- [ ] **Step 2:** `cd web && npx vitest run src/orbits`. Debe fallar (FAIL).
- [ ] **Step 3:** Implementar con `propagate`, `gstime` y `eciToEcf` de satellite.js, multiplicando ×1000. El worker reutiliza el buffer: después de cada `positions`, espera a que el hilo principal lo devuelva o asigna uno nuevo.
- [ ] **Step 4:** Correr vitest. Debe pasar (PASS).
- [ ] **Step 5:** Hacer commit: `feat(web): propagación SGP4 en worker`.

### Task 7: Web: capa de satélites en vivo

**Files:**
- Create: `web/src/data/load.ts`, `web/src/globe/satelliteLayer.ts`
- Modify: `web/src/App.tsx`

**Interfaces:**
- Consumes: `createViewer`, el worker de la Task 6 y los tipos.
- Produces:
  - `loadCatalog(): Promise<Catalog>` lee `/data/catalog.json`. `loadSpaceWeather(): Promise<SpaceWeatherPayload>` lee `/api/spaceweather`. Ambas lanzan si el status no es OK. En `npm run dev`, Vite hace proxy de `/api` a `vercel dev` (puerto 3000) si está corriendo; si no, el panel muestra "sin dato".
  - `class SatelliteLayer`, con:
    - `constructor(viewer, objs)`.
    - `setPositions(buf: Float64Array)`: oculta los puntos `NaN`.
    - `setVisible(mask: Uint8Array)`.
    - `pick(windowPos: Cartesian2): number | null`.
    - `setSelected(i: number | null)`.
  - Colores por régimen como constantes en el archivo: LEO `#5ec8ff`, MEO `#b28cff`, GEO `#ffc857`, HEO `#ff7aa8`, UNKNOWN `#8a8f98`.
  - Usa **una sola** `PointPrimitiveCollection` con `pixelSize` 2.5 y `scaleByDistance`. El seleccionado pasa a `pixelSize` 8 con contorno blanco.

- [ ] **Step 1:** Implementar el ciclo:
  - En `viewer.clock.onTick`, si no hay un pedido en curso, se envía `tick` con `JulianDate.toDate(clock.currentTime)`.
  - Cuando llega `positions`, se llama a `setPositions` y se devuelve el buffer.
  - Así las posiciones siguen el reloj de Cesium, incluso a velocidad ×N.
- [ ] **Step 2:** Verificar en `npm run dev` con datos reales de la Task 4:
  - Se ven más de 10k puntos con la ISS en LEO y el anillo GEO visible.
  - Con la velocidad del widget de animación a ×100, los puntos se mueven de forma fluida.
  - Con DevTools → Performance, 10 s de interacción deben dar unos 60 fps, sin long tasks de más de 50 ms en el hilo principal.
  - Anotar el resultado en el mensaje de commit.
- [ ] **Step 3:** Hacer commit: `feat(web): catálogo completo en vivo`.

### Task 8: Web: filtros, buscador y ficha con vuelo de cámara

**Files:**
- Create: `web/src/lib/filters.ts`, `web/src/ui/FilterPanel.tsx`, `web/src/ui/SearchBox.tsx`, `web/src/ui/SatelliteCard.tsx`
- Test: `web/src/lib/filters.test.ts`
- Modify: `web/src/App.tsx`

**Interfaces:**
- Produces:
  - `type Filters = { regimes: Set<Regime>; types: Set<string>; owners: Set<string>; groups: Set<string>; query: string }`. Un set vacío significa "todos". `owners` es el país u operador del SATCAT; `groups`, la constelación.
  - `applyFilters(objs: CatalogObject[], f: Filters): Uint8Array`.
  - `search(objs, query, limit = 8): number[]`. Busca por nombre sin distinguir mayúsculas, minúsculas ni acentos, por COSPAR o por NORAD exacto.
  - `constellationGroups(objs: CatalogObject[]): Map<string, number>`: prefijo del nombre antes del primer espacio o guion, solo cuando aparece 20 veces o más (STARLINK, ONEWEB…). `groupOf(name, groups): string | null`.

- [ ] **Step 1: Test que falla**
  - `empty filters show all`.
  - `regime LEO hides GEO`.
  - `query that matches nothing gives all-zero mask and search returns []`.
  - `search "25544" finds ISS`.
  - `search "starlínk" ignores accents`.
- [ ] **Step 2:** `npx vitest run src/lib`. Debe fallar (FAIL).
- [ ] **Step 3:** Implementar `filters.ts`.
- [ ] **Step 4:** Correr vitest. Debe pasar (PASS).
- [ ] **Step 5:** Montar la UI:
  - El panel muestra el contador `N objetos visibles`. Con 0 muestra el estado vacío y el globo sigue navegable.
  - Al hacer clic en un punto o elegir un resultado de búsqueda, se llama a `setSelected`, la cámara hace `flyTo` a la posición actual más 2000 km sobre la radial, durante 2 s, y se abre `SatelliteCard`.
  - La ficha muestra nombre, NORAD, COSPAR, tipo, dueño, régimen, perigeo/apogeo, altitud actual (calculada desde el último buffer) y la época del TLE con su edad.
- [ ] **Step 6:** Hacer commit: `feat(web): filtros, búsqueda y ficha de satélite`.

### Task 9: Web: panel de clima espacial y frescura de datos

**Files:**
- Create: `web/src/lib/freshness.ts`, `web/src/ui/SpaceWeatherPanel.tsx`, `web/src/ui/FreshnessBadge.tsx`
- Test: `web/src/lib/freshness.test.ts`

**Interfaces:**
- Consumes: `loadSpaceWeather`, `SpaceWeatherPayload`, `Catalog.source`.
- Produces:
  - `STALE_MINUTES = { swpc_wind: 45, swpc_mag: 45, swpc_protons: 45, swpc_kp: 360, celestrak: 2880 }`.
  - `freshness(src: SourceStatus, maxMin: number, now: Date): "live" | "stale" | "missing"`. Da `missing` si `ok` es false o si `latest_sample` es null.

- [ ] **Step 1: Test que falla**
  - Con `latest_sample` de hace 10 min y máximo 45, da `live`.
  - Con 50 min, da `stale`.
  - Con `ok: false`, da `missing`.
  - Un `latest_sample` sin `Z` se interpreta como UTC.
- [ ] **Step 2:** Correr vitest. Debe fallar (FAIL).
- [ ] **Step 3:** Implementar `freshness.ts`.
- [ ] **Step 4:** Correr vitest. Debe pasar (PASS).
- [ ] **Step 5:** Montar el panel:
  - Valores actuales: velocidad, densidad, Bz mínimo 10 min, Bt, Kp, flujo ≥10 MeV.
  - Chips G y S con los colores NOAA, y un sparkline SVG de 24 h para la velocidad, Bz y Kp.
  - Cada valor lleva su `FreshnessBadge`, con la hora UTC de la muestra y el estado.
  - El encabezado dice "En vivo" solo si todas las fuentes de SWPC están en `live`. Si no, dice "Datos parciales".
  - Se vuelve a pedir `/api/spaceweather` cada 5 min. La frescura del catálogo (`catalog.source`, umbral `celestrak`) se muestra en el pie o en la ficha.
- [ ] **Step 6:** Hacer commit: `feat(web): panel de clima espacial con frescura`.

### Task 10: Web: i18n español/inglés

**Files:**
- Create: `web/src/i18n/es.ts`, `web/src/i18n/en.ts`, `web/src/i18n/index.ts`, `web/src/ui/LanguageToggle.tsx`
- Test: `web/src/i18n/i18n.test.ts`
- Modify: todos los componentes de `web/src/ui/`

**Interfaces:**
- Produces:
  - `type Messages = typeof es`.
  - `en: Messages`.
  - `useT(): (key: keyof Messages, vars?: Record<string, string | number>) => string`.
  - `useLang(): ["es" | "en", (l) => void]`. El idioma inicial sale de `navigator.language`, se recuerda en `localStorage` con try/catch y por defecto es `es`.

- [ ] **Step 1: Test que falla**
  - `en has exactly the same keys as es`.
  - `interpolates {n}`.
- [ ] **Step 2:** Correr el test. Debe fallar (FAIL).
- [ ] **Step 3:** Implementar y migrar todos los literales de la UI.
- [ ] **Step 4:** Correr el test. Debe pasar (PASS).
- [ ] **Step 5:** Hacer `grep -rnE '>[A-Za-zÁ-ú][^<{]*<' web/src/ui`. No debe quedar texto visible fuera del i18n.
- [ ] **Step 6:** Hacer commit: `feat(web): interfaz es/en`.

### Task 11: Despliegue en Vercel

**Files:**
- Create: `api/spaceweather.py`, `api/refresh.py`, `vercel.json`, `.github/workflows/ci.yml`
- Test: `pipeline/tests/test_api.py`
- Modify: `AGENTS.md` (sección "Estado actual": el repo ahora contiene `api/`, `pipeline/`, `web/` y `docs/superpowers/`; el replanteo quedó definido en el spec)

**Interfaces:**
- Consumes: `build.spaceweather_payload`, el CLI `sentinel catalog` y `npm run build`.
- Produces:
  - `GET /api/spaceweather`: `class handler(BaseHTTPRequestHandler)`. Agrega `pipeline/src` a `sys.path` (calculado desde `__file__`) y responde 200 con `spaceweather_payload()`, `Content-Type: application/json` y `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`. Responde 200 incluso con fuentes caídas.
  - `GET /api/refresh`: si el header `Authorization` no es `Bearer $CRON_SECRET`, o si falta `CRON_SECRET`, responde 401. Si coincide, hace POST a `$DEPLOY_HOOK_URL` y responde 200 con `{"triggered": true}`, o 502 si el hook falla. Siempre con `Cache-Control: no-store`.
  - Para testear sin red, cada módulo expone su lógica pura: `spaceweather.respond(fetch, now) -> tuple[int, dict[str, str], bytes]` y `refresh.respond(auth_header: str | None, env: Mapping[str, str], post: Callable[[str], int]) -> tuple[int, dict[str, str], bytes]`. El `handler` solo los llama.

- [ ] **Step 1: Test que falla** (`pipeline/tests/test_api.py`, que importa `api/*.py` con `importlib` por ruta)
  - `test_spaceweather_cache_header_and_partial_ok`: `fetch` falla para Kp. Se espera status 200, `s-maxage=300` en `Cache-Control` y `sources.swpc_kp.ok is False` en el body.
  - `test_refresh_rejects_without_secret`: devuelve 401 con `None`, con `"Bearer x"` cuando el secreto es `"y"`, y cuando `CRON_SECRET` falta en el env, aunque el header venga.
  - `test_refresh_triggers_hook`: con el header correcto, `post` se llama una vez con `DEPLOY_HOOK_URL` y se espera 200.
- [ ] **Step 2:** `cd pipeline && uv run pytest tests/test_api.py -v`. Debe fallar (FAIL).
- [ ] **Step 3:** Implementar los dos handlers con stdlib (`urllib.request` para el POST).
- [ ] **Step 4:** Correr los tests. Deben pasar (PASS).
- [ ] **Step 5:** Escribir `vercel.json` con:
  - `"buildCommand": "PYTHONPATH=pipeline/src python3 -m sentinel catalog --out web/public/data && cd web && npm ci && npm run build"`
  - `"outputDirectory": "web/dist"`
  - `"functions": {"api/*.py": {"excludeFiles": "{web/**,notebooks/**,docs/**,pipeline/tests/**}"}}`
  - `"crons": [{"path": "/api/refresh", "schedule": "0 6 * * *"}]`
  - `"headers"` para `/data/catalog.json` con `Cache-Control: public, max-age=3600`
- [ ] **Step 6:** Escribir `.github/workflows/ci.yml`. Se dispara en `push` y `pull_request`. Usa `astral-sh/setup-uv` y `cd pipeline && uv run pytest`; después `setup-node@v4` (Node 22) y `cd web && npm ci && npx vitest run && npm run build`. No despliega.
- [ ] **Step 7:** Actualizar `AGENTS.md`.
- [ ] **Step 8:** Hacer commit: `feat: despliegue en Vercel (función clima espacial, cron diario, CI)`.
- [ ] **Step 9 (con confirmación del usuario):**
  1. Crear el proyecto en Vercel ligado al repo GitHub, con Root Directory en la raíz.
  2. Crear un Deploy Hook para `main`.
  3. Definir `DEPLOY_HOOK_URL` y `CRON_SECRET` (aleatorio de 32 bytes) en Production.
- [ ] **Step 10:** Push de la rama, lo que genera un preview deploy. Verificar:
  - El build termina bien. Esto valida el riesgo de que la imagen de build tenga `python3`; si no lo tiene, parar y reportar.
  - `curl -sI <preview>/api/spaceweather` devuelve 200 con `s-maxage=300`.
  - `curl -s -o /dev/null -w '%{http_code}' <preview>/api/refresh` devuelve `401`.
  - `curl -s <preview>/data/catalog.json | python3 -c "import json,sys; print(len(json.load(sys.stdin)['objects']))"` devuelve más de 10000.
  - El globo carga en el navegador.

## Verificación end-to-end

- `cd pipeline && uv run pytest` y `cd web && npx vitest run` pasan en verde, y también en CI.
- Smoke real de la Task 4: el catálogo tiene más de 10000 objetos y las 4 fuentes SWPC están en `ok`.
- En el preview de Vercel:
  1. Buscar "ISS" y comprobar que la cámara vuela y se abre la ficha.
  2. Filtrar solo GEO y comprobar que queda el anillo.
  3. Poner la velocidad en ×100.
  4. Cambiar a inglés.
  5. Comprobar que el panel dice "En vivo" y que las fechas son UTC.
- Unos 60 fps con el catálogo completo, medido con DevTools.
- `/api/refresh` sin el secreto devuelve 401.
