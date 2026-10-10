# Landing — Autoscroll cinemático, Tagline Reveal y barras flotantes

> Plan de trabajo derivado de `.opencode/skills/landing-page-design/SKILL.md` (Part B)
> y del plan base `2026-10-09-landing-page.md`.

**Objetivo:** convertir la landing existente en un recorrido cinemático autónomo
(autoscroll con control manual), con la sección obligatoria de tagline reveal (B11),
barra superior detached tipo cápsula y barra de control flotante.

## Restricciones heredadas

- **Sin jsdom.** `apps/web` no trae entorno DOM de test. Ningún módulo nuevo
  puede depender de `document` en tiempo de import: la lógica va en funciones
  puras y todo markup se devuelve como string (convención `panels.ts` /
  `renderStopsHtml`). El autoscroll recibe un `ScrollHost` inyectado.
- **Sin dependencias npm nuevas.**
- **Copy en español**, sin guiones, sin clichés de IA, cifras orgánicas.
- **Tokens existentes** (`--cme-*`), sin paleta nueva.
- **B7:** curvas `cubic-bezier(0.32, 0.72, 0, 1)`; los reveals de scroll usan
  `IntersectionObserver`, nunca un listener de scroll sin throttle.
- **Reduced motion**: sin autoscroll y sin scrub de cámara.

## Decisiones

1. **`autoscroll.ts` = núcleo puro + `ScrollHost` inyectado.** El núcleo
   (`velocityProfile`, `nextScrollY`, `easeOutQuint`, `clampDt`) se testea sin
   DOM; la clase `Autoscroll` (rAF, decoupling por usuario, `jumpToStop`) se
   testea con un host falso que simula el reloj. Esto respeta "no jsdom" sin
   ceder la cobertura de los comportamientos críticos.
2. **Perfil de velocidad cinematico**:*rampa de entrada* (smoothstep sobre el
   8 % inicial del recorrido) × *rampa de salida* (smoothstep sobre el 12 %
   final), de modo que el scroll acelera y frena en los extremos en vez de
   arrancar y topar contra el final. `dt` se limita a 50 ms para que volver a
   la pestaña no dé un salto de varios segundos.
3. **Decoupling por usuario** = `wheel` / `touchstart` / `keydown`
   (flechas, `PageUp`/`PageDown`, `Home`/`End`, `Space`) registrada por el host.
   Al dispararse, el motor **cancela el rAF y no escribe más `scrollY`**: no hay
   salto porque nunca se interpola hacia el destino, simplemente se detiene en
   la posición actual y emite `onChange({playing:false, reason:"user"})`.
4. **`jumpToStop(i)`** interpola hacia el offset registrado de la parada con
   `easeOutQuint` en 700 ms (la curva de B7) y **pausa** el autoscroll con
   `reason:"jump"` — mismo criterio que el takeover manual. `play()` durante un
   salto cancela la interpolación y sigue desde donde esté.
5. **La sección B11 es una `<section>` propia**, insertada entre las paradas
   `impacto` y `orbital`, con el mismo presupuesto de scroll (`SCROLL_VH_PER_STOP`)
   para que el progreso global siga siendo uniforme. Eso obliga a pasar
   `LANDING_KEYS` de 7 a 8 anclas en `i/7`; el tiempo narrativo se mantiene
   estrictamente creciente (se intercala 58 h entre 54 h y 62 h), que es lo
   único que `scene.setNarrativeTime` necesita.
6. **Palabras del tagline**: `<span class="reveal-word" data-idx="n">`, una por
   palabra, con `opacity` inicial `0.28` y transición a `1` individual. Un
   `IntersectionObserver` por palabra con `rootMargin` de línea de disparo.
7. **Barras como strings** (`renderTopBarHtml`, `renderControlsHtml`) para
   poder testear el markup sin DOM. La barra de control se conecta por
   `data-*`, no por ids secuenciales frágiles.

## Tareas

- [x] T1 `autoscroll.ts` — núcleo puro + clase `Autoscroll`.
- [x] T2 `content.ts` — `TAGLINE`, `renderTaglineHtml`, `renderTopBarHtml`,
      `renderControlsHtml`, tagline inyectada entre paradas.
- [x] T3 `scrollCamera.ts` — `LANDING_KEYS` pasa a 8 anclas en `i/7`.
- [x] T4 `main.ts` — `DomScrollHost`, montaje de barras, autoscroll, observer de
      palabras, reduced motion.
- [x] T5 `landing.css` — `.glass-pill`, `.glass-panel`, microbordes,
      `text-wrap: balance` / `pretty`, chips monocromáticos, estados B9.
- [x] T6 Tests: `autoscroll.test.ts` nuevo; `content.test.ts` y
      `scrollCamera.test.ts` actualizados.
- [x] T7 Verificación: `npm --prefix apps/web test`, `tsc -b`, `build`.

## Verificación

```bash
npm --prefix apps/web test
cd apps/web && npx tsc -b && npm run build && npm run check:entries
```

Resultado: **231 tests en verde** (140 antes de este trabajo), `tsc` sin errores
en `src/landing/`, build de las dos entradas OK.

## Defectos que encontró la verificación en navegador

Ninguno de estos se ve leyendo el código; aparecieron al conducir la página de
verdad con Chromium (headless, SwiftShader).

1. **El recorrido se quedaba clavado a un pelo del borde, para siempre.** La
   integracion partia de `window.scrollY`, y el navegador cuantiza `scrollTo` a
   pixeles enteros: cerca del final (donde la rampa de salida deja el avance por
   debajo de 1 px) cada frame redondeaba al mismo pixel y el motor se quedaba
   en 8831 de 9208 sin excepcion y sin avanzar. El sintoma era `playing: true`
   con el scroll congelado. Se arregla carrying una posicion virtual en coma
   flotante (`Autoscroll.position`), re-sincronizada con el scroll real cada vez
   que el usuario vuelve a darle play. Cubierto por un doble que cuantiza a
   pixeles enteros, como el navegador.
2. **Meseta al final del recorrido.** Al arreglar (1) aparecio el problema
   siguiente: la rampa de salida tendia a cero, asi que los ultimos ~60 px
   avanzaban a menos de 1 px/s. Se le pone suelo a la ganancia (`EXIT_GAIN_FLOOR`)
   y se estrecha la rampa (12 % → 6 % del recorrido).
3. **TDZ que abortaba el montaje.** `refreshViewport()` se llamaba antes de que
   existiera el `let` de `scrollHeight`: `ReferenceError` que tumbaba
   `mountLanding` entero. Los tests no lo veian (no hay DOM) y la consola
   tampoco lo delataba claro.
4. **El estado de la barra caia en el elemento equivocado.** `is-playing` y
   `data-autoscroll` se escribian en el wrapper `.landing-controls-anchor`, y el
   CSS apunta a `.landing-controls`. El recorrido andaba y la barra no se enteraba.
5. **Reflow por frame.** `markCurrentStop()` remedía las ocho secciones en cada
   evento de scroll (ocho `getBoundingClientRect` por frame) y `currentProgress`
   leia `scrollHeight` por frame. Ahora ambos usan caches que solo se refrescan en
   el resize.
6. **Barra de control cortada.** El anclaje era `sticky` con `height: 0`, que
   ancla una caja vacia: el panel se desbordaba por debajo del viewport. Ahora
   el anclaje es `fixed`.
7. **Space con foco en un control.** El takeover global por teclado y la
   activacion nativa del boton se peleaban: Space pausaba en el `keydown` y
   rearrancaba en el `click`. Ahora se ignora la tecla si el foco esta en la
   barra de control.

## Nota de concurrencia

Durante el trabajo, otro proceso edito `apps/web/src/main.ts`, `panels.ts`,
`globe.ts`, `geometry.ts`, `styles.css` y agrego `src/satellites.ts`. En una
ventana `npm run build` fallo por un error de tipos **de esos archivos**
(`satellites.ts(27,7): 'GEO_ALT_KM' is declared but never read`). Los archivos de
este trabajo son solo `src/landing/*` y `landing.html`, y estan limpios de tipos.