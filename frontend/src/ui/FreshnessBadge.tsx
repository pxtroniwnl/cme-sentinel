import type { SourceStatus } from "../data/types";
import { useLang, useT } from "../i18n";
import { formatSample, freshness } from "../lib/freshness";

type Props = { src: SourceStatus | undefined; maxMin: number; now: Date; catalog?: boolean };

export default function FreshnessBadge({ src, maxMin, now, catalog }: Props) {
  const t = useT();
  const [lang] = useLang();
  const state = src ? freshness(src, maxMin, now) : "missing";
  const when = state !== "missing" && src?.latest_sample ? formatSample(src.latest_sample, now, lang) : "";
  return (
    <span className={`fresh ${state}`} title={src?.latest_sample ?? undefined}>
      <i aria-hidden="true" />
      {catalog && state === "live" ? t("fresh_updated") : t(`fresh_${state}`)}
      {when && <time dateTime={src?.latest_sample ?? undefined}>{when}</time>}
    </span>
  );
}
