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
 * Siete anclas, una por tramo. `narrativeMs` crece de forma estricta: es el
 * tiempo de la historia (frente de CME y posiciones de los satelites), no el
 * reloj UTC real.
 */
export const LANDING_KEYS: readonly CameraKey[] = [
  { scroll: 0, longitudeDeg: 0, latitudeDeg: 0, heightM: 60e9, headingDeg: 0, pitchDeg: -89, narrativeMs: 0 },
  { scroll: 1 / 6, longitudeDeg: 0, latitudeDeg: 0, heightM: 22e9, headingDeg: 0, pitchDeg: -80, narrativeMs: 12 * HOUR_MS },
  { scroll: 2 / 6, longitudeDeg: 0, latitudeDeg: 0, heightM: 13e9, headingDeg: 10, pitchDeg: -70, narrativeMs: 36 * HOUR_MS },
  { scroll: 3 / 6, longitudeDeg: 0, latitudeDeg: 51.5, heightM: 2.5e6, headingDeg: 20, pitchDeg: -25, narrativeMs: 54 * HOUR_MS },
  { scroll: 4 / 6, longitudeDeg: -40, latitudeDeg: 20, heightM: 12e6, headingDeg: 130, pitchDeg: -30, narrativeMs: 62 * HOUR_MS },
  { scroll: 5 / 6, longitudeDeg: -60, latitudeDeg: 0, heightM: 20e9, headingDeg: 200, pitchDeg: -70, narrativeMs: 68 * HOUR_MS },
  { scroll: 1, longitudeDeg: 30, latitudeDeg: 10, heightM: 26e9, headingDeg: 300, pitchDeg: -60, narrativeMs: 72 * HOUR_MS },
];