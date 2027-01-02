import { useId } from "react";
import type { CmeEvent, SpaceWeatherPayload } from "../data/types";
import { useT } from "../i18n";
import type { CmeFeed } from "../lib/status";
import NowStatus from "../ui/NowStatus";

type Props = { sw: SpaceWeatherPayload | null; swFailed: boolean; cmes: CmeEvent[]; cmeFeed: CmeFeed; now: Date };

export default function NowStrip({ sw, swFailed, cmes, cmeFeed, now }: Props) {
  const t = useT();
  const titleId = useId();
  return (
    <section className="panel now hero-now" aria-labelledby={titleId} data-reveal>
      <NowStatus sw={sw} swFailed={swFailed} cmes={cmes} cmeFeed={cmeFeed} now={now} titleId={titleId} />
      <a className="now-more" href="/visor">
        {t("nowSeeInViewer")}
      </a>
    </section>
  );
}
