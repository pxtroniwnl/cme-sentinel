# Landing: qué es CME Sentinel y qué nos afecta

La landing vive en `/`; la app 3D quedó en `/app`. Son dos entradas HTML del
mismo build de Vite (`landing.html` + `index.html`), así que comparten Cesium,
las fuentes Geist y los tokens `--cme-*` sin duplicar nada.

## El recorrido

Siete tramos, 140 vh cada uno, y un **único** CTA en el último. El scroll no
reproduce video: mueve la **cámara** y un reloj narrativo, y con él el frente de
la CME y la posición de los satélites.

| # | Tramo | Escena | De dónde sale el copy |
|---|---|---|---|
| 1 | `sol` | Sol y el cono saliendo | `docs/physics/cme-propagation.md` |
| 2 | `viaje` | El cono cruza hacia la Tierra | `docs/physics/cme-propagation.md` |
| 3 | `impacto` | Anillo de impacto, tormenta | `docs/physics/geomagnetism.md` |
| 4 | `orbital` | Cámara baja en LEO, los satélites | `docs/physics/orbital-decay.md` |
| 5 | `electronica` | SEP: la vía invisible en los TLE | `docs/physics/radiation.md` |
| 6 | `tierra` | Qué nos afecta a nosotros | los cuatro anteriores |
| 7 | `cta` | Encuadre final + CTA a `/app` | — |

## La escena es canned, y por qué

La landing **no llama a la API**. Se dibuja con:

- **6 órbitas circulares sintéticas** (`orbitMath.ts`), analíticas y
  deterministas. No se distribuyen TLEs reales y los tests pueden verificar
  altitud y periodo exactos.
- **Una CME fija** (`CANNED_CME`): 12° de separación del eje Tierra-Sol dentro
  de un semiverdadero de 42°, así que `isEarthDirected` la acepta por la misma
  regla que la app. A 1400 km/s cruza 1 AU a los ~29,7 h.
- La geometría sale de `src/geometry.ts` (`cmeConeRings`, `coneFrontDistanceAu`,
  `uncertaintyOpacityRamp`, `cmeImpactRing`), o sea **5 anillos** y la misma
  rampa de opacidad que la app (ADR-0005), en el mismo espacio comprimido.

Consecuencia práctica: **la landing carga aunque la API esté caída**, y eso se
verificó con el backend apagado (0 requests a `/api`).

## Escala comprimida: la trampa de las alturas

`VISUAL_AU_M` vale 20.000 km, así que el Sol está a −20.000 km y el cono llega
hasta la Tierra. **Todo el recorrido de cámara vive entre 2.200 y 70.000 km.**

Las alturas del primer diseño (60.000.000 km) dejaban la Tierra en un sub-pixel
y la primera pantalla era un campo de estrellas vacío. Además, como la cámara se
posiciona con `Cartesian3.fromDegrees(lon, lat, altura)`, está *sobre un punto de
la superficie*: con pitch −55° a 70.000 km la Tierra quedaba fuera de cuadro.
Las claves altas necesitan pitch casi vertical (−78° a −90°).

## Accesibilidad y degradación

| Condición | Comportamiento |
|---|---|
| `prefers-reduced-motion: reduce` | Un solo cuadro fijo, sin scrub, y el anillo de impacto **deja de pulsar** |
| Sin WebGL | El copy sigue legible: vive en el DOM, no en Cesium. Se marca `data-scene="unavailable"` |
| Backend caído | Render completo, 0 llamadas a `/api` |
| Viewport ≤ 860 px | Los 7 tramos siguen visibles y el copy se lee sobre el globo |

El texto pequeño usa `--cme-text-muted`, nunca `slate-500/600` (fallan AA a 12 px).

## Gotchas

- El **pulso del anillo de impacto** usa `performance.now()`, así que anima la
  escena aunque no haya scroll. Hay que apagarlo bajo reduced-motion o el
  criterio "sin scrub" no se cumple.
- El copy se renderiza como **string** desde `content.ts` (el patrón de
  `panels.ts`), no con un DOM test environment: `apps/web` no tiene jsdom y el
  proyecto no suma dependencias.
- `viewer.camera.setView` reasigna `destination` cada frame: se reutiliza un
  `Cartesian3` para no generar basura por frame.

## Tests

```text
src/landing/scrollCamera.test.ts   interpolacion, wraparound, recorte de progreso
src/landing/orbitMath.test.ts      altitud, periodo, un periodo = posicion inicial
src/landing/content.test.ts        7 tramos, un solo CTA -> /app, sin slate-500/600
```

Además `npm run check:entries` falla si el build no emite `index.html`,
`landing.html` y `cesium/`.
