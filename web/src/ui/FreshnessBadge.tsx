import type { SourceStatus } from "../data/types";
import { freshness, parseUtc } from "../lib/freshness";

const T = {
  live: "En vivo",
  stale: "Dato viejo",
  missing: "Sin dato",
  utc: "UTC",
};

export const hhmm = (s: string) => `${parseUtc(s).toISOString().slice(11, 16)} ${T.utc}`;

type Props = { src: SourceStatus | undefined; maxMin: number; now: Date };

export default function FreshnessBadge({ src, maxMin, now }: Props) {
  const state = src ? freshness(src, maxMin, now) : "missing";
  const when = state !== "missing" && src?.latest_sample ? ` · ${hhmm(src.latest_sample)}` : "";
  return (
    <span className={`fresh ${state}`} title={src?.latest_sample ?? undefined}>
      {T[state]}
      {when}
    </span>
  );
}
