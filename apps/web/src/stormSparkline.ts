import type { OmniPoint } from "./api";

/**
 * Mapa de densidad de tormentas para el scrubber temporal.
 *
 * Lee la serie SYM_H de la ventana y la dibuja como una banda: la altura de
 * cada columna es que tan hondo baja el indice, y las horas de tormenta quedan
 * marcadas aparte. Va detras del range input, asi que comparte su eje X: la
 * posicion temporal es la misma que la del pulgar.
 *
 * HONESTIDAD DEL DATO, dos puntos:
 *
 * - Un SYM_H nulo es AUSENCIA DE MEDIDA, no calma. Se dibuja como hueco
 *   rayado, nunca como columna de altura cero: si no, el panel estaria
 *   afirmando que no hubo tormenta donde simplemente no se midio.
 * - Las horas de tormenta usan el `is_storm` que ya calcula la API (que
 *   combina SYM_H con AE), no un umbral reinventado aca. La altura, en
 *   cambio, sale solo de SYM_H porque es lo que la banda representa.
 */

/** Referencia de la escala: SYM_H a -400 nT satura la columna. */
export const SPARKLINE_FLOOR_NT = -400;

/** Coordenada interna del SVG; el ancho real lo resuelve `preserveAspectRatio`. */
export const SPARKLINE_UNITS = 1000;
export const SPARKLINE_HEIGHT_UNITS = 100;

/** Columnas maximas: agrupa por el peor valor para que una tormenta breve no se pierda. */
const MAX_COLUMNS = 160;

export interface SparklineColumn {
  /** Fraccion de la ventana [0,1]. */
  t: number;
  /** SYM_H mas negativo del tramo; `null` si el tramo no tiene ninguna medida. */
  symH: number | null;
  /** Profundidad normalizada [0,1]. */
  depth: number;
  /** El tramo cae en horas de tormenta segun la API. */
  storm: boolean;
  /** El tramo no tiene medida utilizable: se dibuja como hueco, no como calma. */
  missing: boolean;
}

export interface SparklineOptions {
  start: number;
  end: number;
  units?: number;
  heightUnits?: number;
  columns?: number;
}

/** Normaliza SYM_H a profundidad [0,1]. Valores calmados quedan planos. */
export function stormDepth(symH: number): number {
  if (!Number.isFinite(symH)) return 0;
  const ratio = -symH / -SPARKLINE_FLOOR_NT;
  if (!Number.isFinite(ratio)) return 0;
  return Math.min(1, Math.max(0, ratio));
}

/**
 * Reduce la serie a columnas. Cada columna toma el SYM_H MAS NEGATIVO de su
 * tramo: para un mapa de densidad promediar taparia el pico de una tormenta
 * corta, que es justo lo que se quiere ver.
 */
export function stormColumns(
  points: readonly OmniPoint[],
  options: SparklineOptions,
): SparklineColumn[] {
  const { start, end } = options;
  const count = Math.max(1, Math.floor(options.columns ?? MAX_COLUMNS));
  const span = end - start;
  if (!Number.isFinite(span) || span <= 0) return [];

  const buckets: SparklineColumn[] = Array.from({ length: count }, (_, i) => ({
    t: (i + 0.5) / count,
    symH: null,
    depth: 0,
    storm: false,
    missing: true,
  }));

  for (const point of points) {
    const at = Date.parse(point.time);
    if (!Number.isFinite(at)) continue;
    const t = (at - start) / span;
    if (t < 0 || t > 1) continue;

    const index = Math.min(count - 1, Math.floor(t * count));
    const bucket = buckets[index];
    if (point.is_storm) bucket.storm = true;

    const symH = point.sym_h;
    if (symH === null || !Number.isFinite(symH)) continue;

    if (bucket.symH === null || symH < bucket.symH) bucket.symH = symH;
  }

  for (const bucket of buckets) {
    if (bucket.symH === null) continue;
    bucket.missing = false;
    bucket.depth = stormDepth(bucket.symH);
  }

  return buckets;
}

function num(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : "0";
}

/**
 * Devuelve el SVG de la banda. String, sin DOM: el contenedor lo inyecta con
 * `innerHTML` como el resto del markup de `panels.ts`.
 */
export function renderStormSparkline(
  points: readonly OmniPoint[],
  options: SparklineOptions,
): string {
  const units = options.units ?? SPARKLINE_UNITS;
  const heightUnits = options.heightUnits ?? SPARKLINE_HEIGHT_UNITS;
  const columns = stormColumns(points, options);

  if (columns.length === 0) return "";

  const step = units / columns.length;
  const width = Math.max(step, 0.6);

  const bars = columns
    .map((column) => {
      const x = num(column.t * units - width / 2);
      if (column.missing) return "";
      const h = Math.max(column.depth * heightUnits, column.depth > 0 ? 0.8 : 0);
      const y = num(heightUnits - h);
      return `<rect x="${x}" y="${y}" width="${num(width)}" height="${num(h)}" fill="var(--cme-accent)" />`;
    })
    .join("");

  const stormMarks = columns
    .map((column) => {
      if (!column.storm) return "";
      const x = num(column.t * units - width / 2);
      return `<rect x="${x}" y="0" width="${num(width)}" height="${num(heightUnits)}" fill="var(--cme-risk-high)" />`;
    })
    .join("");

  const gaps = columns
    .map((column) => {
      if (!column.missing) return "";
      const x = num(column.t * units - width / 2);
      return `<rect x="${x}" y="0" width="${num(width)}" height="${num(heightUnits)}" fill="var(--cme-text-faint)" opacity="0.16" />`;
    })
    .join("");

  return [
    `<svg class="spark" viewBox="0 0 ${units} ${heightUnits}" preserveAspectRatio="none"`,
    ` aria-hidden="true" focusable="false">`,
    gaps,
    bars,
    stormMarks,
    `</svg>`,
  ].join("");
}

/** Texto accesible del mapa: cuanta horas medidas, con tormenta y sin dato. */
export function stormSparklineCaption(points: readonly OmniPoint[]): string {
  let measured = 0;
  let storm = 0;
  let missing = 0;
  for (const point of points) {
    if (point.sym_h === null || !Number.isFinite(point.sym_h)) {
      missing += 1;
      continue;
    }
    measured += 1;
    if (point.is_storm) storm += 1;
  }
  if (points.length === 0) return "Sin datos de tormenta en la ventana.";
  return `Mapa de tormentas: ${storm} horas con actividad de ${measured} medidas, ${missing} sin dato.`;
}
