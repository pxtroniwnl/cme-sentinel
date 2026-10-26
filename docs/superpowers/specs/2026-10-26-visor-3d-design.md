# CME Sentinel — Visor 3D en vivo + replay (diseño)

## Intención y porqué

El proyecto investiga si las CME afectan a los satélites por dos vías
(README): **orbital** (tormenta → termosfera más densa → drag → caída de
órbita, retardado horas/días) y **electrónica** (partículas SEP → fallos,
inmediato). Hoy esa investigación vive en notebooks que nadie más puede ver.

Se quiere una **web pública** donde cualquiera explore en 3D la Tierra, los
satélites, el Sol y las CME, y **vea la cadena CME → tormenta → satélite**:
en vivo (qué pasa ahora y qué viene) y en replay (qué pasó en tormentas
históricas y cuánto cayeron las órbitas de verdad). Referencia de calidad y
sensación: **NASA Eyes** (https://eyes.nasa.gov/apps/solar-system/).

## Metas

1. **Exploración 3D estilo NASA Eyes**: espacio oscuro fotorrealista, Tierra
   con texturas día/noche y atmósfera, cámara con vuelos suaves a lo que se
   selecciona, etiquetas por proximidad, buscador. Se puede alejar hasta ver
   el Sol y la CME viajando hacia la Tierra.
2. **Todo el catálogo de satélites activos** (~10k+, opcional debris) en su
   posición real, con **filtros** (tipo, régimen LEO/MEO/GEO/HEO,
   constelación, país) y modo "solo afectados".
3. **Barra de tiempo** abajo: por defecto **"ahora"** (en vivo, con margen
   de unas horas hacia atrás/adelante y velocidad variable) y un selector para
   saltar a **tormentas históricas destacadas** (mínimo: Starlink feb-2022,
   Gannon 2024-05-10). Cada tormenta es una ventana fija de ±2 semanas
   precalculada. **No** se navega a fechas pasadas arbitrarias (decidido por
   el usuario; ampliable después).
4. **Impacto**:
   - **En vivo → riesgo estimado**: colorear/alertar satélites según
     exposición (vía orbital: tormenta activa × altitud LEO baja; vía
     electrónica: flujo de protones × órbitas expuestas). Siempre rotulado
     como *estimado* y con la regla explicada en la UI.
   - **Replay → efecto medido**: caída real de altitud/semieje mayor antes vs
     después de la tormenta (de TLE históricos), reentradas, y anomalías
     documentadas. Las anomalías son una **lista curada a mano con fuente
     citada** por caso (Galaxy 15 y similares, vía Gunter's Space Page y
     prensa/operadores) — decisión mía.
5. **Panel de clima espacial**: viento solar (velocidad, densidad, Bz
   mínimo), SYM-H, AE, Kp, flujo de protones; estado de tormenta; CMEs de
   DONKI dirigidas a la Tierra con **cuenta regresiva de llegada estimada**.
6. **Ficha de satélite** al hacer clic: órbita, altitud, régimen, riesgo
   actual, y en replay su curva de altitud alrededor de la tormenta.
7. **i18n español + inglés** con selector.

## No-metas

- No es un sistema operacional de alertas ni un producto para operadores.
- No predice anomalías individuales con ML (eso es investigación posterior).
- No redistribuye TLE crudos de Space-Track.
- No usa el ESA Anomaly Dataset (eje temporal anonimizado; regla de oro de
  AGENTS.md).

## Anti-metas (falla aunque "funcione")

- **Se ve genérico** / a demo de tutorial, no al nivel de NASA Eyes.
- **Va lento**: tirones al mover la cámara o con miles de satélites.
- **Ciencia dudosa**: mostrar "impactos" no respaldados por datos; mezclar
  riesgo estimado con efecto medido sin distinguirlos.
- **Datos viejos sin avisar**: decir "en vivo" con data desactualizada. Cada
  fuente muestra su timestamp (UTC) y latencia; si está vieja, se marca.

## Fuentes de datos (decidido)

| Fuente | Uso | Notas |
|---|---|---|
| **NASA DONKI** (CCMC) | CMEs, GST, IPS, SEP, FLR; `linkedEvents`; llegada estimada (WSA-Enlil) | Casi en vivo. Cadenas `linkedEvents` no cerradas: tolerar refs rotas (notebook 03 §5.3). |
| **NASA OMNI** (SPDF, HAPI) | Viento solar / SYM-H / AE históricos para replay | Latencia de días: **no** es fuente "en vivo". Agregar 5min→1h con `min` para SYM-H/**Bz** y `max` para protones (corrige el bug `BZ_GSM_max` del notebook 03 §5.1). Nulos de protones ≠ cero. |
| **NOAA SWPC** (DSCOVR/ACE, GOES) | Viento solar, Kp y protones **en vivo** | Llena el hueco de OMNI en el "ahora". |
| **CelesTrak** | TLE/GP actuales para posiciones en vivo y catálogo | Público, sin cuenta. |
| **Space-Track** `gp_history` | Posiciones y efecto medido en replay | Usuario tiene cuenta (credenciales en `.env` / secretos de CI). **Decidido**: el pipeline propaga en servidor y publica solo **derivados** — trayectorias muestreadas por satélite para la ventana, curvas de altitud, reentradas. Nunca TLE crudos al navegador. |
| **Gunter's Space Page** | Metadatos y anomalías documentadas | Ya explorado en notebook 02. |

Definición de tormenta heredada del notebook 03 §4.2: `SYM_H ≤ −50 nT` **o**
`AE ≥ 1000 nT`. OMNI no trae Dst ni Kp; Kp en vivo viene de SWPC.

## Stack (decisión mía, cambiable)

- **Frontend**: React + TypeScript (Vite) + **CesiumJS** (globo realista,
  reloj/timeline nativos, órbitas). En vivo: propagación SGP4 con
  **satellite.js** en **Web Workers** a partir de GP de CelesTrak. En replay:
  interpola las trayectorias precalculadas. Satélites con primitivas en lote
  (no entidades por satélite) para sostener 10k+ a 60 fps.
- **Backend = pipeline de datos en Python** (pandas/pyarrow, como los
  notebooks): collectors por fuente, normalización (UTC, regla de agregación,
  definición de tormenta, riesgo estimado), precálculo de replays, y
  publicación de **artefactos estáticos** (JSON/binario compacto) versionados
  con timestamp de generación. El navegador nunca llama directo a
  NASA/NOAA/Space-Track.
- **Despliegue (decidido: Vercel, plan Hobby gratuito)**. Hobby limita los
  cron a 1/día y los deploys a 100/día, así que los datos se separan por
  ritmo:
  - Clima espacial (y en el Plan 2, DONKI): funciones Python serverless en
    `api/` que consultan la fuente bajo demanda, con caché CDN
    (`s-maxage=300`), lo que da como mucho ~1 consulta a la fuente cada 5 min.
  - Catálogo: se genera en el build como estático. Un cron diario de Vercel
    dispara un Deploy Hook. Si la fuente falla, falla el build y queda el
    deploy anterior.
  - Replays: estáticos, generados una vez.
  - La UI muestra la edad de cada dato. GitHub Actions solo corre los tests.
- **Dispositivos (decidido)**: escritorio primero. En móvil/tablet funciona
  degradado (menos satélites/etiquetas, UI simplificada), sin pulido propio.

## Restricciones

- Timestamps siempre UTC (AGENTS.md).
- Sin comentarios en el código salvo que se pidan (AGENTS.md).
- Credenciales solo en `.env` (ya en `.gitignore`).
- Respetar límites de uso de cada API (caché + collectors, no llamadas por
  visitante).
- El README no explica el cómo mientras el replanteo no esté cerrado.

## Lo que queda al builder

- Estructura de carpetas, formato de los artefactos, frecuencias exactas de
  los jobs, dónde se alojan los artefactos (mismo host del frontend u object
  storage gratuito).
- Lista final de tormentas destacadas más allá de las dos obligatorias, y el
  subconjunto de satélites por replay si el catálogo completo resultara
  demasiado pesado (priorizando los afectados).
- Fórmula exacta del riesgo estimado (debe ser simple, explicable en la UI y
  conservadora).
- Representación visual de la CME (geometría del cono desde los parámetros
  de `CMEAnalysis`: velocidad, ángulos, half-width).
- Hosting concreto de frontend y backend, y token de Cesium ion.
- Diseño visual fino dentro de la referencia NASA Eyes.
- Orden de construcción (sugerido: globo + satélites en vivo → panel clima
  espacial → CMEs DONKI → replay medido → i18n/pulido).

## Verificación

- Backend: tests de collectors con respuestas grabadas; tests de la regla de
  agregación (min SYM-H/Bz, max protones) y de la definición de tormenta.
- Replay Starlink feb-2022: la web muestra caída de altitud en los Starlink
  del lanzamiento afectado y sus reentradas.
- Replay Gannon 2024-05-10: SYM-H mínimo ≈ −233 nT (valor validado en
  notebook 03 §2.4).
- Rendimiento: catálogo completo a ~60 fps en un portátil normal (medir con
  DevTools).
- "En vivo": cada panel muestra timestamp UTC de su fuente y marca datos
  viejos.
