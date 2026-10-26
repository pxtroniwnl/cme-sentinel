import type { SourceStatus } from "../data/types";
import { formatSample, freshness } from "../lib/freshness";

const T = {
  live: "En vivo",
  stale: "Dato viejo",
  missing: "Sin dato",
  updated: "Actualizado",
};

type Props = { src: SourceStatus | undefined; maxMin: number; now: Date; catalog?: boolean };

export default function FreshnessBadge({ src, maxMin, now, catalog }: Props) {
  const state = src ? freshness(src, maxMin, now) : "missing";
  const when = state !== "missing" && src?.latest_sample ? ` · ${formatSample(src.latest_sample, now)}` : "";
  return (
    <span className={`fresh ${state}`} title={src?.latest_sample ?? undefined}>
      {catalog && state === "live" ? T.updated : T[state]}
      {when}
    </span>
  );
}
