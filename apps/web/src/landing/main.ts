import "cesium/Build/Cesium/Widgets/widgets.css";
import "@phosphor-icons/web/regular";
import "../styles.css";
import "../cesiumWindow";
import "./landing.css";

import { renderStopsHtml, type Stop } from "./content";
import { LANDING_KEYS, sampleCamera, scrollProgress } from "./scrollCamera";
import { createLandingScene, type LandingScene } from "./scene";

export interface LandingDeps {
  createScene: (container: HTMLElement) => LandingScene;
  reducedMotion: () => boolean;
}

export function mountLanding(root: HTMLElement, deps: LandingDeps): () => void {
  // El copy se escribe primero y vive en el DOM: si Cesium falla, el texto
  // sigue legible. La escena se crea recien despues del primer paint.
  root.innerHTML = renderStopsHtml();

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

  // --- camara guiada por scroll ---------------------------------------------
  function paint(progress: number): void {
    if (!scene) return;
    const sample = sampleCamera(LANDING_KEYS, progress);
    scene.applyCamera(sample);
    scene.setNarrativeTime(sample.narrativeMs);
  }

  function currentProgress(): number {
    return scrollProgress(
      window.scrollY,
      document.documentElement.scrollHeight,
      window.innerHeight,
    );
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
      return;
    }

    paint(0);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    dirty = true;
    schedule();
  }

  // Un frame de margen: el primer paint ocurre sin esperar a Cesium (~4 MB).
  requestAnimationFrame(() => requestAnimationFrame(start));

  return function dispose(): void {
    disposed = true;
    if (frame !== 0) cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
    scene?.destroy();
    scene = null;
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