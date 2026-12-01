import { useId } from "react";
import type { CmeEvent, SpaceWeatherPayload } from "../data/types";
import { useT } from "../i18n";
import NowStatus from "../ui/NowStatus";

type Props = { sw: SpaceWeatherPayload | null; cmes: CmeEvent[]; now: Date };

export default function NowStrip({ sw, cmes, now }: Props) {
  const t = useT();
  const titleId = useId();
  return (
    <section className="panel now hero-now" aria-labelledby={titleId} data-reveal>
      <NowStatus sw={sw} cmes={cmes} now={now} titleId={titleId} />
      <a className="now-more" href="/visor">
        {t("nowSeeInViewer")}
      </a>
    </section>
  );
}
