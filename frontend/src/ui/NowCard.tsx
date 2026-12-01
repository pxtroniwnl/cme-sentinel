import { useId, useState } from "react";
import type { Viewer } from "cesium";
import type { Catalog, CmeEvent, FeaturedCase } from "../data/types";
import { setClock } from "../globe/useClock";
import { useLang, useT, type Messages } from "../i18n";
import NowStatus from "./NowStatus";
import SpaceWeatherPanel from "./SpaceWeatherPanel";
import { useSpaceWeather } from "./useSpaceWeather";

const PAST_MS = 6 * 3.6e6;

type Props = { catalog: Catalog; cmes: CmeEvent[]; viewer: Viewer; clockT: number; active: FeaturedCase | null };

export default function NowCard({ catalog, cmes, viewer, clockT, active }: Props) {
  const t = useT();
  const [lang] = useLang();
  const { sw, now } = useSpaceWeather();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const bodyId = useId();

  if (active || Math.abs(clockT - now.getTime()) > PAST_MS) {
    const day = new Intl.DateTimeFormat(lang, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(clockT);
    return (
      <section className="panel now past" aria-labelledby={titleId}>
        <h2 id={titleId}>{t("nowPastTitle", { d: day })}</h2>
        {active && (
          <p className="now-case">
            <b>{t(`case_${active.id}_title` as keyof Messages)}.</b> {t(`case_${active.id}_summary` as keyof Messages)}
          </p>
        )}
        <p className="now-sub">{t("nowPastNote")}</p>
        <button type="button" className="now-back" onClick={() => setClock(viewer, { t: Date.now(), rate: 1, playing: true })}>
          {t("backToNow")}
        </button>
      </section>
    );
  }

  return (
    <section className="panel now" aria-labelledby={titleId}>
      <NowStatus sw={sw} cmes={cmes} now={now} titleId={titleId} />
      <button type="button" className="panel-toggle now-more" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
        {t("nowTechnical")}
        <svg className="chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      </button>
      <div id={bodyId} hidden={!open}>
        <SpaceWeatherPanel catalog={catalog} sw={sw} now={now} />
      </div>
    </section>
  );
}
