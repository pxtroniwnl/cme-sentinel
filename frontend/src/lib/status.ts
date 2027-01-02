import type { CmeEvent, SepRisk, SpaceWeatherPayload } from "../data/types";
import { headingToEarth } from "./cme";
import { STALE_MINUTES, freshness, parseUtc } from "./freshness";

export type Level = SepRisk["level"];
export type CmeFeed = "loading" | "ok" | "down";
export type NowKind = "unknown" | "calm" | "incoming" | "storm" | "radiation";
export type NowStatus = {
  kind: NowKind;
  g: number | null;
  s: number | null;
  next: CmeEvent | null;
  orbit: Level | null;
  electronics: Level | null;
};

const DAY = 864e5;
const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2 };
const fromScale = (x: number): Level => (x >= 3 ? "high" : x >= 1 ? "medium" : "low");
const worst = (a: Level | null, b: Level | null) => (a === null ? b : b === null ? a : RANK[b] > RANK[a] ? b : a);

export function nowStatus(sw: SpaceWeatherPayload | null, cmes: CmeEvent[], now: Date, cmeFeed: CmeFeed): NowStatus {
  const live = (k: "swpc_kp" | "swpc_protons") => !!sw && freshness(sw.sources[k], STALE_MINUTES[k], now) === "live";
  const g = live("swpc_kp") ? sw!.status.g : null;
  const s = live("swpc_protons") ? sw!.status.s : null;
  const next = headingToEarth(cmes, now)[0] ?? null;
  const t = now.getTime();
  const cmeRisk = cmes
    .filter((c) => {
      const at = parseUtc(c.start).getTime();
      return at <= t && at > t - DAY;
    })
    .reduce<Level | null>((m, c) => worst(m, c.sep_risk?.level ?? null), null);
  const kind: NowKind =
    g !== null && g >= 1 ? "storm" : s !== null && s >= 1 ? "radiation" : next ? "incoming" : g === null || s === null || cmeFeed !== "ok" ? "unknown" : "calm";
  return { kind, g, s, next, orbit: g === null ? null : fromScale(g), electronics: worst(s === null ? null : fromScale(s), cmeRisk) };
}
