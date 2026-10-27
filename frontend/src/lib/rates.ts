export const RATES = [-86400, -3600, -60, 1, 60, 3600, 86400, 604800];

export function stepRate(rate: number, dir: 1 | -1): number {
  let i = 0;
  for (let k = 1; k < RATES.length; k++) if (Math.abs(RATES[k] - rate) < Math.abs(RATES[i] - rate)) i = k;
  return RATES[Math.min(RATES.length - 1, Math.max(0, i + dir))];
}

export const isLive = (clockMs: number, nowMs: number, rate: number, playing: boolean) =>
  playing && rate === 1 && Math.abs(clockMs - nowMs) <= 60_000;

const UNITS = [
  [604800, "rateWeek"],
  [86400, "rateDay"],
  [3600, "rateHour"],
  [60, "rateMin"],
] as const;

export type RateKey = "rateReal" | (typeof UNITS)[number][1];

export const rateKey = (rate: number): RateKey =>
  UNITS.find(([s]) => Math.abs(rate) === s)?.[1] ?? "rateReal";
