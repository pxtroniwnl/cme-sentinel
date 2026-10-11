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

/**
 * Markup de los tramos como string, igual que `panels.ts`. El copy vive en el
 * DOM y no depende de Cesium: si la escena falla, el texto sigue legible.
 */
export function renderStopsHtml(stops: readonly Stop[] = STOPS): string {
  const sections = stops.map((stop) => {
    const tags = (stop.tags ?? [])
      .map((tag) => `<span class="landing-tag">${tag}</span>`)
      .join("");
    const cta = stop.cta
      ? `<a class="landing-cta" href="${stop.cta.href}">${stop.cta.label}</a>`
      : "";
    return [
      `<section id="stop-${stop.id}" data-stop="${stop.id}" class="landing-stop" style="min-height:${SCROLL_VH_PER_STOP}vh">`,
      '<div class="landing-copy cme-panel">',
      `<p class="landing-eyebrow">${stop.eyebrow}</p>`,
      `<h2 class="landing-title">${stop.title}</h2>`,
      `<p class="landing-body">${stop.body}</p>`,
      tags ? `<div class="landing-tags">${tags}</div>` : "",
      cta,
      "</div>",
      "</section>",
    ].join("");
  });

  return sections.join("");
}