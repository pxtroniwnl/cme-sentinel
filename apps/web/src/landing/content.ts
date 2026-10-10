export interface Stop {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  tags?: string[];
  cta?: { label: string; href: string };
}

/** Ruta de la Time Machine dentro del mismo despliegue. */
export const APP_HREF = "/app";
export const SCROLL_VH_PER_STOP = 140;

/** Etiqueta del producto en la barra superior. */
export const BRAND = "CME Sentinel";

/**
 * Badge del ciclo solar. El 25 empezo en diciembre de 2019, asi que en 2026 va
 * por su septimo ano. Cifra organica y verificable, no un numero redondo.
 */
export const SOLAR_CYCLE_BADGE = "Ciclo solar 25 · año 7";

/**
 * Seccion obligatoria de B11: el tagline como momento propio de la pagina, no
 * un encabezado mas. Va entre `impacto` y `orbital`, o sea en el medio del
 * argumento y no pegado al hero.
 */
export const TAGLINE =
  "El Sol respira plasma. La Tierra sostiene satélites. CME Sentinel une la física con el riesgo orbital.";

/** Parada despues de la cual se intercala la seccion de tagline. */
export const TAGLINE_AFTER_STOP = "impacto";

/** Opacidad inicial de cada palabra del tagline (B11: 25 a 35 %). */
export const REVEAL_WORD_OPACITY = 0.28;

/** Margen del observer: banda central que dispara el encendido de cada palabra. */
export const REVEAL_ROOT_MARGIN = "-18% 0px -18% 0px";

export const SPEED_LABELS: Readonly<Record<1 | 1.5 | 2, string>> = {
  1: "1×",
  1.5: "1.5×",
  2: "2×",
};

/**
 * Copy derivado de docs/physics/*. No promete tiempo real ni features
 * pendientes (Celestrak y el modo "Ahora" siguen sin implementarse).
 */
export const STOPS: readonly Stop[] = [
  {
    id: "sol",
    eyebrow: "El origen",
    title: "El Sol no está en calma",
    body: "Una eyección de masa coronal (CME) es plasma y campo magnético que el Sol lanza al espacio. No es una bomba: es una eyección cuya dirección y velocidad se miden antes de que salga del Sol.",
    tags: ["plasma", "campo magnético", "heliocéntrico"],
  },
  {
    id: "viaje",
    eyebrow: "El viaje",
    title: "De Sol a Tierra en uno a tres días",
    body: "La nube viaja hacia la Tierra a cientos de kilómetros por segundo. Solo las CMEs dirigidas a nosotros importan: eso lo decide la geometría del cono, no una bandera en los datos.",
    tags: ["cono", "1 AU ≈ 20.000 km", "impacto o no"],
  },
  {
    id: "impacto",
    eyebrow: "Tormenta",
    title: "La tormenta geomagnética",
    body: "Al llegar, el viento solar comprime la magnetósfera. El índice SYM-H baja y el AE sube: con SYM-H ≤ −50 nT o AE ≥ 1000 nT ya hay tormenta. Dura horas, y el viento solar sigue soplando días.",
    tags: ["SYM-H", "AE", "magnetósfera"],
  },
  {
    id: "orbital",
    eyebrow: "Vía orbital",
    title: "Arrastrados por el aire",
    body: "La tormenta calienta la termosfera y la expande: el aire se vuelve menos denso en altura y el arrastre de cada satélite crece. El resultado es decaimiento orbital y reentrada. En febrero de 2022, una CME llevó a reingresar a unos 40 satélites Starlink.",
    tags: ["drag", "decaimiento", "reentrada"],
  },
  {
    id: "electronica",
    eyebrow: "Vía electrónica",
    title: "Partículas que no dejan rastro en los TLE",
    body: "La otra vía es invisible en los catálogos: protones energéticos (SEP) golpean la electrónica y producen cambios de estado y errores. Por eso el riesgo satelital se separa en dos capas independientes: la orbital y la electrónica.",
    tags: ["SEP", "upsets", "dosis"],
  },
  {
    id: "tierra",
    eyebrow: "Nosotros",
    title: "Qué nos toca en la Tierra",
    body: "La misma tormenta afecta el posicionamiento GNSS y su precisión, degrada la radio HF y las comunicaciones de baja frecuencia, puede inducir corrientes en las redes eléctricas, expone a la aviación polar a radiación y dibuja auroras más al sur.",
    tags: ["GNSS", "HF", "redes", "aviación", "auroras"],
  },
  {
    id: "cta",
    eyebrow: "El proyecto",
    title: "Reconstruimos lo que pasó, y sumamos el riesgo",
    body: "CME Sentinel reconstruye tormentas reales y calcula el riesgo por satélite en dos capas separadas, con incertidumbre visible. No es un servicio de tiempo real: es la forma de entender, y de preparar, un tiempo real.",
    tags: ["replay histórico", "riesgo probabilístico"],
    cta: { label: "Abrir la Time Machine 3D", href: APP_HREF },
  },
];

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

/**
 * Markup de los tramos como string, igual que `panels.ts`. El copy vive en el
 * DOM y no depende de Cesium: si la escena falla, el texto sigue legible.
 *
 * La seccion de tagline se intercala como `<section>` propia con el mismo
 * presupuesto de scroll, de modo que el progreso global sigue siendo uniforme
 * entre secciones y las anclas de camara siguen alineadas con las paradas.
 */
export function renderStopsHtml(stops: readonly Stop[] = STOPS): string {
  const sections = stops.map((stop) => {
    const tags = (stop.tags ?? [])
      .map((tag) => `<span class="landing-tag">${escapeHtml(tag)}</span>`)
      .join("");
    const cta = stop.cta
      ? `<a class="landing-cta" href="${escapeAttr(stop.cta.href)}">${escapeHtml(stop.cta.label)}</a>`
      : "";
    const markup = [
      `<section id="stop-${escapeAttr(stop.id)}" data-stop="${escapeAttr(stop.id)}" class="landing-stop" style="min-height:${SCROLL_VH_PER_STOP}vh">`,
      '<div class="landing-copy cme-panel">',
      `<p class="landing-eyebrow">${escapeHtml(stop.eyebrow)}</p>`,
      `<h2 class="landing-title">${escapeHtml(stop.title)}</h2>`,
      `<p class="landing-body">${escapeHtml(stop.body)}</p>`,
      tags ? `<div class="landing-tags">${tags}</div>` : "",
      cta,
      "</div>",
      "</section>",
    ].join("");
    return stop.id === TAGLINE_AFTER_STOP ? markup + renderTaglineHtml() : markup;
  });

  return sections.join("");
}

/**
 * B11: cada palabra en su propio `span` con `data-idx`, para que el observer
 * las encienda una a una y en orden de lectura. El texto completo se mantiene
 * como texto plano del nodo (los spans son continuos, sin saltos extra).
 */
export function renderTaglineHtml(text: string = TAGLINE): string {
  const words = text.trim().split(/\s+/).filter((word) => word.length > 0);
  const spans = words
    .map((word, idx) => `<span class="reveal-word" data-idx="${idx}">${escapeHtml(word)}</span>`)
    .join(" ");
  return [
    `<section id="stop-tagline" data-stop="tagline" class="landing-stop landing-stop--tagline" style="min-height:${SCROLL_VH_PER_STOP}vh">`,
    '<div class="landing-tagline">',
    `<p class="landing-tagline-text" aria-label="${escapeAttr(text)}">${spans}</p>`,
    "</div>",
    "</section>",
  ].join("");
}

/** Barra superior detached tipo capsula (B7). */
export function renderTopBarHtml(): string {
  return [
    '<header class="landing-topbar glass-pill">',
    '<span class="landing-brand">',
    '<span class="landing-brand-mark" aria-hidden="true"></span>',
    escapeHtml(BRAND),
    "</span>",
    `<span class="landing-cycle" role="status">${escapeHtml(SOLAR_CYCLE_BADGE)}</span>`,
    `<a class="landing-topbar-link" href="${escapeAttr(APP_HREF)}">Abrir la Time Machine</a>`,
    "</header>",
  ].join("");
}

/**
 * Barra de control del recorrido: play/pause, velocidad y salto a parada. Los
 * botones de salto llevan el id de la parada, no un indice, para que `main.ts`
 * resuelva el indice del DOM despues de medir (la seccion de tagline corre el
 * conteo).
 */
export function renderControlsHtml(stops: readonly Stop[] = STOPS): string {
  const jumpButtons = stops
    .map(
      (stop) =>
        `<button type="button" class="landing-skip" data-jump-stop="${escapeAttr(stop.id)}">${escapeHtml(stop.eyebrow)}</button>`,
    )
    .join("");
  const speedButtons = ([1, 1.5, 2] as const)
    .map(
      (factor) =>
        `<button type="button" class="landing-speed" data-speed="${factor}" aria-pressed="${factor === 1}">${SPEED_LABELS[factor]}</button>`,
    )
    .join("");

  return [
    '<div class="landing-controls glass-panel" role="group" aria-label="Controles del recorrido cinemático">',
    '<button type="button" class="landing-play" data-autoscroll="toggle" aria-pressed="false">',
    '<span class="landing-play-icon" data-autoscroll-icon="play" aria-hidden="true"></span>',
    '<span data-autoscroll-label>Reproducir recorrido</span>',
    "</button>",
    `<span class="landing-speeds" role="group" aria-label="Velocidad del recorrido">${speedButtons}</span>`,
    `<span class="landing-skips">${jumpButtons}</span>`,
    "</div>",
  ].join("");
}