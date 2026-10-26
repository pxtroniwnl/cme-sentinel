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
