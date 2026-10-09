# Despliegue

Como levar CME Sentinel a produccion. Cubre el stack de `docker-compose` y
los tres proveedores con los que mas se usa: Render, Railway y Fly.io.

## Indice

1. [Requisitos previos](#1-requisitos-previos)
2. [Variables de entorno](#2-variables-de-entorno)
3. [Los datos son el cuello de botella](#3-los-datos-son-el-cuello-de-botella)
4. [Docker Compose (stack completo)](#4-docker-compose)
5. [Render](#5-render)
6. [Railway](#6-railway)
7. [Fly.io](#7-flyio)
8. [Healthchecks y monitoreo](#8-healthchecks-y-monitoreo)
9. [Troubleshooting](#9-troubleshooting)

---

## 1. Requisitos previos

| Componente | Version | Nota |
|---|---|---|
| Python | 3.11+ | El codigo usa `datetime.UTC`, que es 3.11+ |
| Node.js | 20+ | Solo para construir la web |
| Redis | 7 | **Opcional.** Sin Redis el cache degrada a no-op |

```bash
pip install -e ".[dev]" -e packages/core -e packages/data-access -e packages/schemas
```

## 2. Variables de entorno

La lista completa, con comentarios, esta en [`.env.example`](../../.env.example).
Lo minimo para que la API arranque:

```bash
CME_HOST=0.0.0.0
CME_PORT=8000
CME_REDIS_URL=redis://redis:6379/0
CME_CORS_ORIGINS=["https://tu-dominio.com"]
```

Lo minimo para que la API devuelva datos:

```bash
CME_DATA_DIR=/srv/data
CME_GP_HISTORY_DIRS=["/srv/data/gp_history","/srv/data/gp_history_starlink"]
```

> `CME_CORS_ORIGINS` es una lista JSON. Ponerla como `a,b` hace que FastAPI
> la rechace al arrancar.

## 3. Los datos son el cuello de botella

Este proyecto no se despliega sin sus Parquet. Son ~340 MB sin el catalogo
orbital y **~2 GB con Starlink**. Las implicaciones:

- **No subirlos al contenedor de aplicacion.** Montarlos en volumen.
- **No subirlos al repositorio.** Son datos, no codigo, y `.gitignore` los excluye.
- En Railway/Fly, un volumen persistente cuesta dinero; considerá un bucket y
  un paso de descarga al desplegar.

El catalogo orbital completo de Space-Track son ~12 GB y es clase
`1 / lifetime`. Se baja filtrado por designator:

```bash
python scripts/fetch_gp_history.py \
    --designators-file config/starlink_designators.txt \
    --start 2019-05-01 --scope starlink
```

Ver [gp-history.md](../data/gp-history.md) para el detalle.

## 4. Docker Compose

```bash
docker compose -f docker-compose.prod.yml up --build
```

| Servicio | URL |
|---|---|
| Web (nginx) | http://localhost:8080 |
| API + docs | http://localhost:8000/docs |

Notas de la configuracion:

- **`data/` se monta read-only** (`:ro`). La API solo lee; un montaje
  escribible esconderia problemas de permisos hasta produccion.
- **Redis esta acotado** a 256 MB con `allkeys-lru`. El cache no necesita
  persistir: una evaluacion de riesgo nunca tiene que sobrevivir a un restart.
- **nginx hace de reverse proxy** del `/api/`, asi que el navegador habla con
  un solo origen y CORS desaparece en produccion.
- El build de web **falla si no esta `dist/cesium`**. Vite no empaqueta los
  workers, shaders ni texturas de CesiumJS; sin ese paso el globo sale negro.

En este equipo `data/` es un symlink a la particion de Windows. El bind mount
apunta a la ruta real, no al symlink:

```bash
CME_DATA_DIR=/mnt/windows/cme-sentinel-data docker compose -f docker-compose.prod.yml up --build
```

## 5. Render

1. **New > Web Service**, conectado al repo.
2. **Runtime:** Docker. Comando: `docker compose -f docker-compose.prod.yml up`.
   Render lee el compose si no se selecciona build manual.
3. **Health check path:** `/health`
4. Variables de entorno (Settings):

   ```bash
   CME_HOST=0.0.0.0
   CME_PORT=8000
   CME_CORS_ORIGINS=["https://tu-servicio.onrender.com"]
   CME_DATA_DIR=/srv/data
   ```

5. **Persistent disk** montado en `/srv/data`, del tamano que necesites.
6. Redis: Render ofrece un add-on; usalo en `CME_REDIS_URL`.

> La primera construccion instala pandas, pyarrow y numpy. Va several minutos.
> El plan gratis se duerme tras inactividad: el primer request despues tarda.

## 6. Railway

1. **New Project > Deploy from GitHub repo.**
2. Railway detecta `railway.json` o `Dockerfile`. Como el repo tiene dos
   (`Dockerfile.api`, `Dockerfile.web`), conviene un `railway.json` explicito
   o seleccionar el servicio a mano.
3. **Volumes** para `/srv/data`.
4. **Redis**: boton *New > Database > Redis*, y Railway inyecta
   `REDIS_URL`. Copiarlo a `CME_REDIS_URL`.
5. Variables: iguales que en Render.

## 7. Fly.io

```bash
fly launch --no-deploy          # genera fly.toml
fly volumes create cme_data --size 10     # 10 GB
fly secrets set CME_DATA_DIR=/data
fly deploy
fly ips allocate
fly cert add --app <app> --domain <dominio>
```

`fly.toml` relevante:

```toml
[mounts]
  source = "cme_data"
  destination = "/data"

[env]
  CME_HOST = "0.0.0.0"
  CME_PORT = "8000"
  CME_DATA_DIR = "/data"

[[services]]
  internal_port = 8000
  http_checks = [{ path = "/health", interval = "30s", timeout = "5s" }]
```

Redis: `fly redis create`, y `fly secrets set CME_REDIS_URL=<url>`.

## 8. Healthchecks y monitoreo

`/health` responde sin tocar los catalogos. `/api/meta/sources` informa que
fuentes estan efectivamente disponibles:

```bash
curl -s localhost:8000/api/meta/sources | jq '.sources'
```

`available` en `gp_history` significa **que hay Parquet real**, no que el
directorio exista: el colector crea `year=YYYY/` antes de escribir el primer
batch, asi que una descarga abortada deja un arbol vacio.

Esa distincion importa: un `available: true` con el arbol vacio daria por bueno
un catalogo que no tiene ni una fila.

## 9. Troubleshooting

### La API arranca pero devuelve vacio

Casi siempre es `CME_DATA_DIR`. Comprobar:

```bash
curl -s localhost:8000/api/meta/sources | jq '.sources.gp_history'
```

Un path equivocado no da error: los endpoints devuelven la estructura vacia
con `available: false`, para que un origen faltante no rompa la app.

### El globo sale negro

Es el caso clasico de Cesium sin assets. Los workers, shaders y texturas se
piden a `CESIUM_BASE_URL`, que Vite no empaqueta:

- En dev: apunta a `/node_modules/cesium/Build/Cesium`
- En build: `npm run copy:cesium` los copia a `dist/cesium`

El error en consola es `The source image could not be decoded`. El
`Dockerfile.web` falla el build si falta `dist/cesium`, para que no llegue a
produccion.

### La web compila pero sale sin estilos

Falta `apps/web/postcss.config.js`. Tailwind no se procesa y las utilidades
(`absolute`, `inset-0`, `z-10`) no existen: el layout se rompe entero. El
sintoma diagnostico es que el CSS pese ~25 kB en vez de ~34 kB.

### Las texturas del globo fallan con 400

El TileMatrixSet de NASA GIBS es `GoogleMapsCompatible_Level8`, **no**
`Level9`. Con Level9 responde 400.

### El cache no parece funcionar

```bash
redis-cli ping
curl -s localhost:8000/api/meta/sources | jq .
```

Si Redis no responde, el cache degrada a no-op **sin error**: la API sigue
leyendo Parquet en cada request, solo que mas lento. Para ver si esta activo,
mirar el tiempo de respuesta de `/api/risk/cme/{id}`: con cache el segundo
request es casi inmediato.

### El catalogo orbital no aparece aunque este descargado

Las descargas filtradas van a su propio directorio. Hay que declararlo:

```bash
CME_GP_HISTORY_DIRS='["/srv/data/gp_history","/srv/data/gp_history_starlink"]'
```

Un scope no declarado es invisible para la API, por diseno: es lo que impide
confundir una descarga parcial con el catalogo completo.

### `CORS` bloquea la web

```text
Access to fetch at '...' has been blocked by CORS policy
```

`CME_CORS_ORIGINS` tiene que incluir el origen exacto de la web, con esquema
y puerto, y en formato JSON:

```bash
CME_CORS_ORIGINS=["https://tu-dominio.com"]     # correcto
CME_CORS_ORIGINS=https://tu-dominio.com         # incorrecto: no parsea
```

### El deploy falla por espacio en disco

El build de la web copia los assets de Cesium (~40 MB) mas el bundle
(~4 MB sin comprimir, ~1.1 MB gzip). Si el error es de espacio, casi seguro es
la imagen de la API con las wheels de pyarrow.

## Atribucion

Los derivados deben citar las fuentes. Ver la seccion de citas del
[README](../../README.es.md).
