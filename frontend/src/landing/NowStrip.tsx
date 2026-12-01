import { useEffect, useId, useState } from "react";
import { loadCme } from "../data/load";
import type { CmeEvent } from "../data/types";
import { useT } from "../i18n";
import NowStatus from "../ui/NowStatus";
import { useSpaceWeather } from "../ui/useSpaceWeather";

export default function NowStrip() {
  const t = useT();
  const titleId = useId();
  const { sw, now } = useSpaceWeather();
  const [cmes, setCmes] = useState<CmeEvent[]>([]);

  useEffect(() => {
    let dead = false;
    loadCme().then(
      (p) => !dead && setCmes(p.source.ok ? p.cmes : []),
      () => {},
    );
    return () => {
      dead = true;
    };
  }, []);

  return (
    <section className="panel now hero-now" aria-labelledby={titleId}>
      <NowStatus sw={sw} cmes={cmes} now={now} titleId={titleId} />
      <a className="now-more" href="/visor">
        {t("nowSeeInViewer")}
      </a>
    </section>
  );
}
