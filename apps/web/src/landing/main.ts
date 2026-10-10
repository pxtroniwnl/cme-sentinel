import "cesium/Build/Cesium/Widgets/widgets.css";
import "@phosphor-icons/web/regular";
import "../styles.css";
import "../cesiumWindow";
import "./landing.css";

import { Autoscroll, type AutoscrollState, type ScrollHost, type SpeedFactor } from "./autoscroll";
import {
  REVEAL_ROOT_MARGIN,
  REVEAL_WORD_OPACITY,
  renderControlsHtml,
  renderStopsHtml,
  renderTopBarHtml,
  type Stop,
} from "./content";
import { LANDING_KEYS, sampleCamera, scrollProgress } from "./scrollCamera";
import { createLandingScene, type LandingScene } from "./scene";

export interface LandingDeps {
  createScene: (container: HTMLElement) => LandingScene;
  reducedMotion: () => boolean;
}

/** Teclas que el usuario puede usar para tomar el control del recorrido. */
const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

/**
 * `ScrollHost` sobre la ventana real. El motor de autoscroll no toca el DOM:
 * recibe esto y asi queda testeable sin jsdom (el repo no trae entorno DOM).
 */
function createDomScrollHost(): ScrollHost {
  function maxScroll(): number {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }

  function onUserInput(handler: () => void): () => void {
    const wheel = () => handler();
    const keydown = (event: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(event.key)) return;
      // Si el foco esta en un control, la tecla es del control y no del scroll:
      // sin este filtro, Space sobre el boton de play pausa en el keydown y
      // vuelve a arrancar en el click que dispara el propio boton.
      const target = event.target as HTMLElement | null;
      if (target?.closest(".landing-controls")) return;
      handler();
    };
    // `touchstart` y no `touchmove`: la intencion se captura al apoyar el dedo,
    // antes de que el scroll por inercia empiece a pelear con el motor.
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("touchstart", wheel, { passive: true });
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("touchstart", wheel);
      window.removeEventListener("keydown", keydown);
    };
  }

  return {
    getScrollY: () => window.scrollY,
    getMaxScroll: maxScroll,
    setScrollY: (y) => window.scrollTo({ top: y, left: 0, behavior: "instant" }),
    onUserInput,
    requestFrame: (cb) => requestAnimationFrame(cb),
    cancelFrame: (handle) => cancelAnimationFrame(handle),
    now: () => performance.now(),
    prefersReducedMotion: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

function measureStopOffsets(sections: readonly HTMLElement[]): number[] {
  return sections.map((section) => {
    const top = section.getBoundingClientRect().top + window.scrollY;
    // Se apunta al tercio superior de la seccion: es donde el copy queda sticky
    // y donde la camara ya esta en el ancla de esa parada.
    return Math.max(0, top + window.innerHeight * 0.22);
  });
}

export function mountLanding(root: HTMLElement, deps: LandingDeps): () => void {
  // El copy se escribe primero y vive en el DOM: si Cesium falla, el texto
  // sigue legible. La escena se crea recien despues del primer paint.
  root.innerHTML = renderStopsHtml();

  const chrome = document.createElement("div");
  chrome.className = "landing-chrome";
  chrome.innerHTML = renderTopBarHtml();
  document.body.appendChild(chrome);

  // El anclaje envuelve la barra y queda con `pointer-events: none`; el panel
  // de adentro es el que lleva el estado. Referenciar el wrapper por error
  // hacia que `is-playing` y `data-autoscroll` caigan en el elemento que CSS no
  // mira, y el estado se pierde en silencio.
  const controlsAnchor = document.createElement("div");
  controlsAnchor.className = "landing-controls-anchor";
  controlsAnchor.innerHTML = renderControlsHtml();
  document.body.appendChild(controlsAnchor);
  const controls = controlsAnchor.querySelector<HTMLElement>(".landing-controls");

  const chip = document.createElement("div");
  chip.className = "landing-chip";
  chip.textContent = "1 AU \u2248 20.000 km";
  root.appendChild(chip);

  const sections = Array.from(root.querySelectorAll<HTMLElement>(".landing-stop"));
  const reduced = deps.reducedMotion();

  let scene: LandingScene | null = null;
  let dirty = true;
  let frame = 0;
  let lastProgress = -1;
  let disposed = false;

  // --- copy: revelado por visibilidad, no por el reloj ------------------------
  const observer =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              (entry.target as HTMLElement).classList.toggle("is-visible", entry.isIntersecting);
            }
          },
          { rootMargin: "-35% 0px -35% 0px" },
        )
      : null;

  if (observer) {
    for (const section of sections) observer.observe(section);
  } else {
    for (const section of sections) section.classList.add("is-visible");
  }

  // --- B11: encendido palabra por palabra, en orden de lectura ---------------
  const words = Array.from(root.querySelectorAll<HTMLElement>(".reveal-word"));
  const wordObserver =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              (entry.target as HTMLElement).classList.add("is-lit");
              // Cada palabra se observa una sola vez: no hace falta seguirla
              // bajando ni volver a apagarla.
              wordObserver?.unobserve(entry.target);
            }
          },
          { rootMargin: REVEAL_ROOT_MARGIN, threshold: 0 },
        )
      : null;

  if (wordObserver) {
    for (const word of words) wordObserver.observe(word);
  } else {
    for (const word of words) word.classList.add("is-lit");
  }

  root.style.setProperty("--reveal-word-opacity", String(REVEAL_WORD_OPACITY));

  // --- barra de control del recorrido ---------------------------------------
  const playButton = controls?.querySelector<HTMLButtonElement>('[data-autoscroll="toggle"]') ?? null;
  const playLabel = controls?.querySelector<HTMLElement>("[data-autoscroll-label]") ?? null;
  const playIcon = controls?.querySelector<HTMLElement>("[data-autoscroll-icon]") ?? null;
  const speedButtons = Array.from(controls?.querySelectorAll<HTMLButtonElement>("[data-speed]") ?? []);
  const skipButtons = Array.from(
    controls?.querySelectorAll<HTMLButtonElement>("[data-jump-stop]") ?? [],
  );

  // Los offsets se miden una vez y solo se vuelven a medir en un resize.
  // Medirlos en cada evento de scroll obligaba a un reflow sincrono por frame
  // (ocho `getBoundingClientRect` por frame) y el recorrido se trababa.
  let stopOffsets = measureStopOffsets(sections);

  // `scrollHeight` e `innerHeight` tambien son lecturas de layout: cacheadas y
  // refrescadas solo en el resize, porque leerlas por frame forced a relayout.
  let scrollHeight = document.documentElement.scrollHeight;
  let viewportHeight = window.innerHeight;

  function refreshViewport(): void {
    scrollHeight = document.documentElement.scrollHeight;
    viewportHeight = window.innerHeight;
  }

  function refreshStopOffsets(): void {
    stopOffsets = measureStopOffsets(sections);
  }

  const autoscroll = new Autoscroll({
    host: createDomScrollHost(),
    stopOffsets,
    onChange: (state: AutoscrollState) => {
      if (playButton) playButton.setAttribute("aria-pressed", String(state.playing));
      if (playLabel) playLabel.textContent = state.playing ? "Pausar recorrido" : "Reproducir recorrido";
      if (playIcon) playIcon.dataset.autoscrollIcon = state.playing ? "pause" : "play";
      controls?.classList.toggle("is-playing", state.playing);
      chrome.classList.toggle("is-travelling", state.playing);
    },
  });

  if (reduced) {
    // Con reduced motion el recorrido automatico no existe: queda el scroll
    // manual y los controles lo dicen en vez de fingir que funciona.
    controls?.setAttribute("data-autoscroll", "unavailable");
    if (playButton) {
      playButton.disabled = true;
      playButton.title = "Recorrido automatico desactivado por prefers-reduced-motion";
    }
  }

  playButton?.addEventListener("click", () => {
    autoscroll.toggle();
  });

  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      const factor = Number(button.dataset.speed);
      if (!Number.isFinite(factor)) return;
      autoscroll.setSpeed(factor as SpeedFactor);
      for (const other of speedButtons) {
        other.setAttribute("aria-pressed", String(other === button));
      }
    });
  }

  for (const button of skipButtons) {
    button.addEventListener("click", () => {
      const id = button.dataset.jumpStop;
      const index = sections.findIndex((section) => section.dataset.stop === id);
      if (index < 0) return;
      autoscroll.jumpToStop(index);
      for (const other of skipButtons) {
        other.classList.toggle("is-current", other === button);
      }
    });
  }

  function onResize(): void {
    refreshStopOffsets();
    refreshViewport();
    autoscroll.setStopOffsets(stopOffsets);
    onScroll();
  }

  // --- camara guiada por scroll ---------------------------------------------
  function paint(progress: number): void {
    if (!scene) return;
    const sample = sampleCamera(LANDING_KEYS, progress);
    scene.applyCamera(sample);
    scene.setNarrativeTime(sample.narrativeMs);
  }

  function currentProgress(): number {
    return scrollProgress(window.scrollY, scrollHeight, viewportHeight);
  }

  function tick(): void {
    frame = 0;
    if (disposed || !dirty || !scene) return;
    dirty = false;
    const progress = currentProgress();
    if (Math.abs(progress - lastProgress) < 1e-5) return;
    lastProgress = progress;
    paint(progress);
  }

  function schedule(): void {
    if (frame !== 0) return;
    frame = requestAnimationFrame(tick);
  }

  function onScroll(): void {
    dirty = true;
    schedule();
    markCurrentStop();
  }

  let lastMarkedStop: string | null = null;

  function markCurrentStop(): void {
    if (skipButtons.length === 0 || stopOffsets.length === 0) return;
    // Usa los offsets cacheados: leer el layout aqui seria un reflow por frame.
    const threshold = window.scrollY + window.innerHeight * 0.4;
    let current = 0;
    for (let i = 0; i < stopOffsets.length; i += 1) {
      if (threshold >= stopOffsets[i]) current = i;
    }
    const id = sections[current]?.dataset.stop ?? null;
    if (id === lastMarkedStop) return;
    lastMarkedStop = id;
    for (const button of skipButtons) {
      button.classList.toggle("is-current", button.dataset.jumpStop === id);
    }
  }

  function start(): void {
    const world = document.getElementById("world");
    if (!world) return;

    try {
      scene = deps.createScene(world);
    } catch (error) {
      // Sin WebGL o sin contexto: el copy queda, la escena no.
      console.warn("[landing] no se pudo crear la escena Cesium", error);
      world.setAttribute("data-scene", "unavailable");
      scene = null;
      return;
    }

    if (reduced) {
      // Sin scrub: un solo cuadro, el ultimo, como imagen fija.
      paint(1);
      for (const word of words) word.classList.add("is-lit");
      return;
    }

    paint(0);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    dirty = true;
    schedule();

    // El recorrido arranca solo tras una pausa breve, para que el primer plano
    // se lea antes de que la pagina empiece a moverse sola.
    window.setTimeout(() => {
      if (!disposed) autoscroll.play();
    }, 2600);
  }

  // Un frame de margen: el primer paint ocurre sin esperar a Cesium (~4 MB).
  requestAnimationFrame(() => requestAnimationFrame(start));

  return function dispose(): void {
    disposed = true;
    if (frame !== 0) cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    wordObserver?.disconnect();
    autoscroll.destroy();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
    scene?.destroy();
    scene = null;
    chrome.remove();
    controlsAnchor.remove();
  };
}

export type { Stop };

const root = document.getElementById("stops");

if (root) {
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  mountLanding(root, {
    // Sin pulso: el anillo de impacto parpadea con performance.now() y eso es
    // movimiento continuo, que es justo lo que reduced-motion debe evitar.
    createScene: (container) => createLandingScene(container, { pulse: !reducedMotion() }),
    reducedMotion,
  });
}