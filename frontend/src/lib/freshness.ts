import type { SourceStatus } from "../data/types";

export const STALE_MINUTES = {
  swpc_wind: 45,
  swpc_mag: 45,
  swpc_protons: 45,
  swpc_kp: 360,
  celestrak: 2880,
};

export type Freshness = "live" | "stale" | "missing";

export const parseUtc = (s: string) => new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);

export function freshness(src: SourceStatus, maxMin: number, now: Date): Freshness {
  if (!src.ok || !src.latest_sample) return "missing";
  const t = parseUtc(src.latest_sample).getTime();
  if (Number.isNaN(t)) return "missing";
  return (now.getTime() - t) / 60000 <= maxMin ? "live" : "stale";
}

export function scaleView(level: number, f: Freshness): { level: number | null; stale: boolean } {
  return f === "missing" ? { level: null, stale: false } : { level, stale: f === "stale" };
}

export function formatSample(s: string, now: Date, lang: "es" | "en" = "es", withDateAfterH = 24): string {
  const d = parseUtc(s);
  const iso = d.toISOString();
  const time = `${iso.slice(11, 16)} UTC`;
  if ((now.getTime() - d.getTime()) / 3.6e6 <= withDateAfterH) return time;
  const day = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  return `${day} ${time}`;
}
export const NOAA = ["#2c2c33", "#f2d33b", "#f5a83b", "#f07f2a", "#e03a2e", "#a3151f"];
