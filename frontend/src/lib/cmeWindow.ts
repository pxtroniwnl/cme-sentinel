import type { FeaturedCase } from "../data/types";

const DAY = 864e5;
export const FIRST = Date.UTC(2010, 0, 1);

export type Win = { start: string; end: string };

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const floorDay = (ms: number) => Math.floor(ms / DAY) * DAY;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function cmeWindow(t: number, now: number): Win {
  const today = floorDay(now);
  const s = clamp(floorDay(t) - 20 * DAY, FIRST, today);
  const e = clamp(floorDay(t) + 5 * DAY, s, Math.min(today, s + 30 * DAY));
  return { start: day(s), end: day(e) };
}

export const winRange = (w: Win): [number, number] => [Date.parse(w.start), Date.parse(w.end) + DAY];

export function covered(t: number, now: number, w: Win | null): boolean {
  if (!w) return false;
  const [s, e] = winRange(w);
  const tt = clamp(t, FIRST, now);
  return Math.max(tt - 5 * DAY, FIRST) >= s && tt <= e;
}

export function caseAt(t: number, cases: FeaturedCase[]): FeaturedCase | null {
  return cases.find((c) => {
    const [s, e] = winRange(c);
    return t >= s && t < e;
  }) ?? null;
}
