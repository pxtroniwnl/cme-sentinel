import { useId, useState } from "react";
import type { Viewer } from "cesium";
import type { Catalog, CmeEvent, FeaturedCase } from "../data/types";
import { setClock } from "../globe/useClock";
import { useLang, useT, type Messages } from "../i18n";
import { formatSample } from "../lib/freshness";
import { nowStatus, type Level } from "../lib/status";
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

  const s = nowStatus(sw, cmes, now);
  const arrival = s.next?.earth_arrival ? t("nowArrival", { d: formatSample(s.next.earth_arrival, now, lang, -Infinity) }) : null;
  const title =
    s.kind === "storm"
      ? t("nowStorm", { name: t(`scaleName_${Math.min(s.g!, 5)}` as keyof Messages), g: `G${s.g}` })
      : s.kind === "radiation"
        ? t("nowRadiation", { name: t(`scaleName_${Math.min(s.s!, 5)}` as keyof Messages), s: `S${s.s}` })
        : t(`now_${s.kind}` as keyof Messages);
  const sub = s.kind === "calm" || s.kind === "unknown" ? t(`now_${s.kind}_sub` as keyof Messages) : arrival ?? t("nowSourcesNote");
  const level = (l: Level | null) => (
    <dd className={`lvl${l ? ` lvl-${l}` : ""}`}>{l ? t(`sepLevel_${l}` as keyof Messages) : t("wxNone")}</dd>
  );

  return (
    <section className="panel now" aria-labelledby={titleId}>
      <div aria-live="polite">
        <h2 id={titleId} className={`now-title now-${s.kind}`}>
          {sw === null ? t("nowLoading") : title}
        </h2>
        {sw !== null && <p className="now-sub">{sub}</p>}
      </div>
      <dl className="now-risks">
        <div>
          <dt>
            {t("riskOrbit")}
            <small>{t("riskOrbitHelp")}</small>
          </dt>
          {level(s.orbit)}
        </div>
        <div>
          <dt>
            {t("riskElectronics")}
            <small>{t("riskElectronicsHelp")}</small>
          </dt>
          {level(s.electronics)}
        </div>
      </dl>
      <p className="now-note">{t("nowExposureNote")}</p>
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
