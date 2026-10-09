# Design spec — Landing page "CME Sentinel" con scroll cinematográfico

- **Fecha:** 2026-10-09
- **Estado:** aprobado en conversación, pendiente de revisión escrita
- **Rama prevista:** `feat/landing`

## 1. Objetivo

Una landing page que explique el proyecto **CME Sentinel** (CME → efecto satelital) y
que **redirija a la app 3D existente** mediante un botón. El héroe es una escena
**scroll-scrubbed**: el scroll maneja una cámara que vuela desde el espacio hasta la
órbita baja, mientras un cono de CME viaja hacia la Tierra y los satélites se mueven.

La landing **no llama a la API**: es una escena *canned* y offline. Si el backend está
caído, la landing sigue funcionando.

## 2. No-objetivos

- Tiempo real / datos vivos. El proyecto es **replay histórico + riesgo
  probabilístico**; Celestrak y el modo "Ahora" están ⏳ y la landing **no** los promete.
- Reimplementar la app. La app actual no se toca más allá del enrutado.
- Generar video con IA (`scroll-world`). Ver §11.

## 3. Decisiones tomadas

| Decisión | Valor | Motivo |
|---|---|---|
| Experiencia del hero | Escena Cesium real, cámara manejada por scroll | `scroll-world` no puede generar su cadena de video: faltan `monid`, `higgsfield` y `ffmpeg`, y la generación se cobra por clip (~$27 por cadena de 6 escenas) |
| Estructura | `/` = landing, `/app` = app | Reusa tokens, fuentes y Cesium ya construidos; un solo build |
| Idioma / CTA | Español, un único CTA primario a `/app` | El proyecto y su público son hispanohablantes |
| Satélites de la escena | Órbitas **circulares sintéticas** analíticas | Determinista, testeable, offline y sin distribuir datos TLE |
| Bundle | Build multi-entrada de Vite | Evita duplicar Cesium ni crear un segundo `package.json` |

## 4. Arquitectura

### 4.1 Archivos nuevos

```text
apps/web/
  landing.html                      # entrada de la landing
  src/landing/
    main.ts                         # montaje: poster → escena → scroll
    content.ts                      # los 7 tramos (copy en español)
    scrollCamera.ts                 #PURO: scroll → keyframes + tiempo narrativo
    orbitMath.ts                    #PURO: órbita circular sintética
    scene.ts                        # Viewer Cesium, satélites, cono CME
    landing.css                     # estilos (tokens existentes + Tailwind)
```

### 4.2 Archivos modificados

| Archivo | Cambio |
|---|---|
| `apps/web/vite.config.ts` | `build.rollupOptions.input = { index: "index.html", landing: "landing.html" }` + plugin dev que sirve `/` como la landing |
| `apps/web/nginx.conf` | `location = /` → `landing.html`; `location = /app` → `index.html`. Se conservan `/cesium/`, `/assets/`, `/api/` y el healthcheck |
| `README.md`, `README.es.md`, `docs/README.md` | Mencionar la landing |

`Dockerfile.web` **no cambia**: `npm run build` ya emite ambas entradas y el guard
`test -d /usr/share/nginx/html/cesium` sigue valiendo.

### 4.3 Mapa de reuso (verificado, no especulativo)

- `src/geometry.ts` — **puro**: su único import de `api.ts` es `import type`, así que
  arrastra cero dependencias de runtime. Se reusan `cmeConeRings`, `cmeFrontDistanceAu`,
  `compressedAuToMeters`, `uncertaintyOpacityRamp`, `cmeImpactRing`, `VISUAL_AU_M`,
  `cmeAxisVector`, `latLonToVector`.
- `src/styles.css` — tokens `--cme-*` (bg `#070b14`, acento `#f97316`, radios,
  transición) y fuentes Geist / Geist Mono self-hosted.
- `src/globe.ts` — **no** se reutiliza la clase `Globe` (está atada a tipos y eventos
  de la API). Se **replica su configuración** de `Viewer` e `UrlTemplateImageryProvider`
  (NASA GIBS `BlueMarble_ShadedRelief_Bathymetry`, `maximumLevel: 8`, `baseLayer: false`,
  `scene.globe.baseColor = #0b1220`).
- `src/cesiumWindow.ts` — se importa. En producción fija `CESIUM_BASE_URL = "/cesium"`
  (ruta absoluta), por lo que servir `index.html` bajo `/app` no rompe la carga de
  workers, shaders ni texturas.

## 5. El motor de scroll

### 5.1 Modelo de datos

```ts
interface CameraKey {
  scroll: number;       // ancla 0..1
  longitudeDeg: number;
  latitudeDeg: number;
  heightM: number;
  headingDeg: number;
  pitchDeg: number;
  narrativeMs: number;  // mueve el frente de CME y los satélites
}

interface CameraSample {
  longitudeDeg: number;
  latitudeDeg: number;
  heightM: number;
  headingDeg: number;   // desenrollado (monótono)
  pitchDeg: number;
  narrativeMs: number;
}

function sampleCamera(keys: CameraKey[], p: number): CameraSample;
```

`scrollCamera.ts` es **puro** (sin Cesium, sin DOM) para poder testearlo.

### 5.2 Estructura del scroll

El documento tiene un track de scroll de **7 tramos × 140 vh ≈ 980 vh**. Cada tramo
ocupa su propio bloque y su copy vive en el DOM de forma estática (ver §5.5). El
progreso global es `p = scrollTop / (scrollHeight - innerHeight)`, que es lo que se
pasa a `sampleCamera`. El chip `1 AU ≈ 20.000 km` permanece visible siempre que haya
cono, igual que en la app (ADR-0005).

### 5.3 Interpolación

- Posición: `smoothstep` sobre `p` entre dos anclas contiguas; se elige el intervalo por
  búsqueda binaria sobre `scroll`.
- Ángulos: diferencia mínima con *wraparound* de 360°; el `heading` se **desenrolla** para
  que no dé un salto de 359°→1°.
- `narrativeMs` interpola linealmente y es **monótono creciente**.
- La salida se aplica a `viewer.camera.setView` en cada frame.

### 5.4 Bucle de render

- `scroll` listener **pasivo**; marca `dirty = true`.
- Un único `requestAnimationFrame` en vuelo; si no hay `dirty`, no renderiza
  (no hay rAF perpetuo).
- Cero asignaciones por frame: los `CameraKey` y samples se preasignan.

### 5.5 Accesibilidad y degradación

- `prefers-reduced-motion: reduce` → **no** hay scrub. Se muestran posters estáticos por
  tramo y la cámara salta al ancla cuando el tramo entra en viewport
  (`IntersectionObserver`).
- Sin JavaScript / fallo al crear el `Viewer` → el copy sigue legible (el copy vive en el
  DOM, no se genera desde Cesium).

## 6. La escena (`scene.ts`)

- `Viewer` con la configuración replicada de `globe.ts`.
- **Satélites**: 6 órbitas circulares sintéticas (inclinaciones y fases distintas),
  altitud 550 km. `orbitMath.ts` calcula la posición ECI y aplica
  `Transforms.computeIcrfToFixedMatrix` para pasar a ECEF — que es exactamente la
  rotación por GMST que exige el gotcha de SGP4 del repo.
- **Cono CME**: un `CmeAnalysis` *canned* (latitud/longitud/`halfAngle` de una CME
  dirigida a Tierra) alimentando los helpers de `geometry.ts`. Se respetan las 5
  anillos con rampa de opacidad decreciente (ADR-0005) y la escala comprimida
  `VISUAL_AU_M` (`1 AU ≈ 20.000 km`).
- El frente avanza con `cmeFrontDistanceAu(speedKms, elapsedSeconds)` usando
  `narrativeMs`.

## 7. Contenido (`content.ts`)

```ts
interface Stop {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  tags?: string[];
  cta?: { label: string; href: string };
}
```

| # | Tramo | Contenido | Escena |
|---|---|---|---|
| 1 | `sol` | El Sol no está en calma; qué es una CME | cámara lejos, campo de estrellas |
| 2 | `viaje` | La CME cruza hacia la Tierra (cono real) | cono en avance |
| 3 | `impacto` | Tormenta geomagnética (SYM-H↓ / AE↑) | frente llegando a 1 AU |
| 4 | `orbital` | Vía orbital: termosfera caliente → drag↑ → decaimiento / reentrada (caso Starlink feb-2022) | cámara baja, satélites con deriva |
| 5 | `electronica` | Vía electrónica: SEP → upsets y daño, invisible en los TLE | anillo de impacto |
| 6 | `tierra` | Qué nos afecta: GNSS/GPS, radio HF y comunicaciones, redes eléctricas, aviación polar, auroras | vista de la Tierra |
| 7 | `cta` | Replay histórico + riesgo probabilístico, no tiempo real | encuadre final |

- Copy en español, redactado desde `docs/physics/*` (causal-chain, orbital-decay,
  geomagnetism, radiation). **Nada de física inventada ni promesas sobre features ⏳.**
- Un **único** CTA primario: "Abrir la Time Machine 3D" → `/app`. Aparece en el tramo 7.
- Los tramos 1–6 llevan `tags` como pistas visuales (p. ej. `SYM-H`, `drag`, `SEP`).

## 8. Sistema visual

Se sigue la skill `landing-page-design` (Parte A estructura, Parte B sistema visual)
**sobre los tokens existentes**, sin introducir una segunda paleta:

- Fondo `--cme-bg #070b14`, superficies `--cme-surface` / `--cme-surface-2`.
- Acento único `--cme-accent #f97316`, usado solo para el CTA y elementos de emphasis.
- Texto `--cme-text` / `--cme-text-muted`; nada de `slate-500/600` (fallan contraste AA a
  12 px, gotcha registrado en `AGENTS.md`).
- Tipografía: `Geist Variable` (display) y `Geist Mono Variable` (datos, UTC, cifras).
- Radios y curva de transición heredados de `styles.css`.

## 9. Rendimiento

- Cesium pesa ~4 MB: la escena se **inicializa después del primer paint** (poster CSS
  primero). El copy es visible y legible sin esperar a Cesium.
- Chunk compartido: al ser build multi-entrada, Cesium se extrae a un chunk común que
  ambos HTML cachean.

## 10. Pruebas

| Prueba | Tipo | Qué garantiza |
|---|---|---|
| `src/landing/scrollCamera.test.ts` | unidad | interpolación, `wraparound`, `clamp`, `narrativeMs` monótona |
| `src/landing/orbitMath.test.ts` | unidad | altitud constante, periodo correcto, subpunto conocido tras N periodos |
| `src/landing/content.test.ts` | unidad | todo tramo tiene copy; **exactamente un** CTA y apunta a `/app` |
| `apps/web/scripts/check-entries.mjs` | integración | el build emite `dist/index.html`, `dist/landing.html` y `dist/cesium/` |

## 11. Por qué no `scroll-world` literal

La skill genera un diorama isométrico en video con `higgsfield` (stills) y `monid`
(cadena de video, cobro por clip). En esta máquina faltan `monid`, `higgsfield`, `ffmpeg`
y `ffprobe` (verificado). Se conserva la **idea** —"el scroll gobierna el tiempo y la
cámara"— pero con geometría real del proyecto en vez de video generado. Queda como
opción futura si el usuario decide pagar e instalar las CLIs.

## 12. Riesgos

| Riesgo | Mitigación |
|---|---|
| Multi-entrada cambia el chunking y rompe la app | Verificar visualmente la app tras el build; `check-entries.mjs` falla si falta cualquier salida |
| Cambiar `/` rompe el healthcheck de Docker | `wget -qO- http://127.0.0.1/` sigue sirviendo HTML desde la landing; verificar en el build de imagen |
| Coste de scroll en equipos lentos | rAF condicional, cero asignaciones por frame, init diferido de Cesium |
| Sobrerredacción científica | Copy derivado de `docs/physics/*`; sin afirmaciones fuera de lo que el repo documenta |

## 13. Criterios de aceptación

1. `npm run build` emite `dist/index.html`, `dist/landing.html` y `dist/cesium/`.
2. `vitest` en verde, incluidos los 3 archivos de test nuevos.
3. `pytest` sin cambios (185 passed / 27 skipped).
4. En `/`, la landing carga y hace scroll sin ninguna petición a `/api`.
5. En `/app`, la app 3D funciona igual que antes (globo, Time Machine, conos).
6. Con `prefers-reduced-motion: reduce` no hay scrub y el copy sigue legible.
7. Exactamente un CTA primario, apuntando a `/app`.
8. Workflows **CI** y **Docs** en verde en `main`.

## 14. Entrega

Rama `feat/landing` → PR → squash merge + borrado de rama, igual que #96, #97 y #98.
Actualizar README / README.es / índice de docs.

## 15. Fases (para `writing-plans`)

1. Plomería de build: multi-entrada de Vite, plugin dev, nginx, landing estática
   placeholder.
2. Módulos puros + sus tests (`scrollCamera`, `orbitMath`, `content`).
3. Escena Cesium estática: viewer + satélites + cono.
4. Controlador de scroll + overlay de copy + CTA.
5. Rendimiento, `prefers-reduced-motion`, móvil.
6. Documentación, verificación y PR.
