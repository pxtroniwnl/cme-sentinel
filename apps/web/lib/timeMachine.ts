export const SPEEDS = [1, 60, 600, 3600, 21600] as const;
export const SPEED_LABELS: Record<number, string> = {
  1: "1x",
  60: "1 min/s",
  600: "10 min/s",
  3600: "1 h/s",
  21600: "6 h/s",
};

export interface TimeWindow {
  start: number;
  end: number;
}

/**
 * Time Machine: el tiempo es UTC explicito. `start` y `end` son epoch ms.
 * No se permite ventana invertida ni duracion cero.
 */
export function clampTime(value: number, window: TimeWindow): number {
  return Math.min(Math.max(value, window.start), window.end);
}

export function progress(t: number, window: TimeWindow): number {
  const span = window.end - window.start;
  if (span <= 0) return 0;
  return clampTime(t, window) - window.start;
}

export function progressFraction(t: number, window: TimeWindow): number {
  const span = window.end - window.start;
  if (span <= 0) return 0;
  return progress(t, window) / span;
}

export function tick(
  current: number,
  window: TimeWindow,
  speedMultiplier: number,
  stepSeconds: number,
): number {
  const next = current + speedMultiplier * stepSeconds * 1000;
  return clampTime(next, window);
}

export function atEnd(t: number, window: TimeWindow): boolean {
  return t >= window.end;
}

/** Formato UTC explicito: el usuario nunca debe dudar del zona horaria. */
export function formatUtc(epochMs: number): string {
  return new Date(epochMs).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function formatUtcShort(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 16).replace("T", " ") + "Z";
}

export function toIsoInput(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 16);
}

export function fromIsoInput(value: string): number {
  return Date.parse(value.endsWith("Z") ? value : `${value}:00Z`);
}