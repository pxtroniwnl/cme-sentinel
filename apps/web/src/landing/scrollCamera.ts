export interface CameraKey {
  scroll: number;
  longitudeDeg: number;
  latitudeDeg: number;
  heightM: number;
  headingDeg: number;
  pitchDeg: number;
  narrativeMs: number;
}

export interface CameraSample {
  longitudeDeg: number;
  latitudeDeg: number;
  heightM: number;
  headingDeg: number;
  pitchDeg: number;
  narrativeMs: number;
}

const DEG = 180;

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Diferencia angular con wraparound: de 350 a 10 va por 0, no por 20. */
function shortestDeltaDeg(from: number, to: number): number {
  return (((to - from) % 360) + 540) % 360 - 180;
}

function wrap360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  return wrap360(a + shortestDeltaDeg(a, b) * t);
}

/**
 * Progreso global del scroll en [0,1]. Si la pagina no scrollea (por ejemplo
 * cuando la barra de URL del movil colapsa y `scrollHeight` queda por debajo
 * del viewport) devuelve 0 en vez de dividir por cero o devolver negativo.
 */
export function scrollProgress(scrollTop: number, scrollHeight: number, viewportH: number): number {
  const scrollable = scrollHeight - viewportH;
  if (!Number.isFinite(scrollable) || scrollable <= 0) return 0;
  return clamp01(scrollTop / scrollable);
}

function findInterval(keys: readonly CameraKey[], p: number): number {
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (p <= keys[i + 1].scroll) return i;
  }
  return keys.length - 2;
}

export function sampleCamera(keys: readonly CameraKey[], p: number): CameraSample {
  if (keys.length === 0) {
    return { longitudeDeg: 0, latitudeDeg: 0, heightM: 0, headingDeg: 0, pitchDeg: 0, narrativeMs: 0 };
  }
  if (keys.length === 1) {
    const only = keys[0];
    return {
      longitudeDeg: only.longitudeDeg,
      latitudeDeg: only.latitudeDeg,
      heightM: only.heightM,
      headingDeg: only.headingDeg,
      pitchDeg: only.pitchDeg,
      narrativeMs: only.narrativeMs,
    };
  }

  const progress = clamp01(p);
  const i = findInterval(keys, progress);
  const a = keys[i];
  const b = keys[i + 1];
  const span = b.scroll - a.scroll;
  const local = span > 0 ? clamp01((progress - a.scroll) / span) : 0;
  const t = smoothstep(local);

  const heading = wrap360(a.headingDeg + shortestDeltaDeg(a.headingDeg, b.headingDeg) * t);
  // Desenrolla respecto del ancla para que el heading no salte al cruzar 0/360.
  let unwrapped = heading;
  while (unwrapped - a.headingDeg > DEG) unwrapped -= 360;
  while (unwrapped - a.headingDeg < -DEG) unwrapped += 360;

  return {
    longitudeDeg: lerp(a.longitudeDeg, b.longitudeDeg, t),
    latitudeDeg: lerp(a.latitudeDeg, b.latitudeDeg, t),
    heightM: lerp(a.heightM, b.heightM, t),
    headingDeg: unwrapped,
    pitchDeg: lerp(a.pitchDeg, b.pitchDeg, t),
    narrativeMs: lerp(a.narrativeMs, b.narrativeMs, t),
  };
}

const HOUR_MS = 3600 * 1000;

/**
 * Ocho anclas: siete tramos de copy mas la seccion de tagline de B11, que
 * esta entre `impacto` y `orbital`. `narrativeMs` crece de forma estricta: es
 * el tiempo de la historia (frente de CME y posiciones de los satelites), no
 * el reloj UTC real.
 *
 * Las alturas estan en la escala COMPRIMIDA del proyecto: `VISUAL_AU_M` vale
 * 20.000 km, o sea que el Sol esta a -20.000 km y el cono llega hasta la Tierra.
 * Una camara a 60.000.000 km (la cifra que traia el plan) deja la Tierra en un
 * sub-pixel, asi que el recorrido vive entre 2.200 y 70.000 km.
 * El frente cruza 1 AU a los ~29,7 h con speed_kms = 1400, asi que el tramo
 * `impacto` cae justo despues del choque.
 *
 * El tagline no cambia la toma: es el mismo plano de impacto sostenido mientras
 * el texto se enciende palabra por palabra. Por eso su ancla cae a mitad de
 * camino entre `impacto` y `orbital`, con el tiempo interpolado.
 */
export const LANDING_KEYS: readonly CameraKey[] = [
  { scroll: 0, longitudeDeg: 0, latitudeDeg: 88, heightM: 7.0e7, headingDeg: 0, pitchDeg: -90, narrativeMs: 0 },
  { scroll: 1 / 7, longitudeDeg: 0, latitudeDeg: 88, heightM: 3.5e7, headingDeg: 0, pitchDeg: -88, narrativeMs: 12 * HOUR_MS },
  { scroll: 2 / 7, longitudeDeg: 0, latitudeDeg: 60, heightM: 1.6e7, headingDeg: 0, pitchDeg: -80, narrativeMs: 30 * HOUR_MS },
  { scroll: 3 / 7, longitudeDeg: 0, latitudeDeg: 30, heightM: 2.2e6, headingDeg: 20, pitchDeg: -40, narrativeMs: 54 * HOUR_MS },
  { scroll: 4 / 7, longitudeDeg: 0, latitudeDeg: 32, heightM: 5.6e6, headingDeg: 10, pitchDeg: -55, narrativeMs: 58 * HOUR_MS },
  { scroll: 5 / 7, longitudeDeg: 0, latitudeDeg: 40, heightM: 9.0e6, headingDeg: 0, pitchDeg: -70, narrativeMs: 62 * HOUR_MS },
  { scroll: 6 / 7, longitudeDeg: 0, latitudeDeg: 70, heightM: 2.0e7, headingDeg: 0, pitchDeg: -80, narrativeMs: 68 * HOUR_MS },
  { scroll: 7 / 7, longitudeDeg: 0, latitudeDeg: 85, heightM: 2.8e7, headingDeg: 0, pitchDeg: -78, narrativeMs: 72 * HOUR_MS },
];
