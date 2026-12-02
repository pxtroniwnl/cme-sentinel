import type { CmeEvent, FlareAlert, SpaceWeatherPayload } from "../data/types";
import { useLang, useT, type Messages } from "../i18n";
import { dragFactor } from "../lib/drag";
import { formatSample } from "../lib/freshness";
import { nowStatus, type Level } from "../lib/status";
import SourceTag from "./SourceTag";

type Props = { sw: SpaceWeatherPayload | null; cmes: CmeEvent[]; now: Date; titleId: string; loading?: boolean };

export default function NowStatus({ sw, cmes, now, titleId, loading }: Props) {
  const t = useT();
  const [lang] = useLang();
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
  const waiting = loading ?? sw === null;

  return (
    <>
      <div aria-live="polite">
        <h2 key={waiting ? "wait" : title} id={titleId} className={`now-title${waiting ? "" : ` now-${s.kind}`}`}>
          {waiting ? t("nowLoading") : title}
        </h2>
        {!waiting && <p className="now-sub">{sub}</p>}
        {!waiting && (
          <p className="src-row">
            <SourceTag id="noaaScales" />
            {s.next && <SourceTag id="enlil" />}
          </p>
        )}
      </div>
      {!waiting && sw?.flare_alert && <FlareAlertRow alert={sw.flare_alert} />}
      <dl className="now-risks">
        <div>
          <dt>
            {t("riskOrbit")}
            <small>{t("riskOrbitHelp")}</small>
            {sw?.latest.kp != null && (
              <small className="drag-now">{t("dragAt400", { x: dragFactor(sw.latest.kp, 400).toLocaleString(lang, { maximumFractionDigits: 1 }) })}</small>
            )}
            <SourceTag id="dragRisk" />
            <SourceTag id="dragModel" />
          </dt>
          {level(s.orbit)}
        </div>
        <div>
          <dt>
            {t("riskElectronics")}
            <small>{t("riskElectronicsHelp")}</small>
            <SourceTag id="radiationRisk" />
          </dt>
          {level(s.electronics)}
        </div>
      </dl>
      <p className="now-note">{t("nowExposureNote")}</p>
    </>
  );
}

function FlareAlertRow({ alert }: { alert: FlareAlert }) {
  const t = useT();
  const time = `${alert.peak.slice(11, 16)} UTC`;
  const c = alert.class ?? "M+";
  if (alert.status === "withdrawn") return <p className="flare-alert withdrawn">{t("alertWithdrawn", { c, t: time })}</p>;
  const confirmed = alert.status === "confirmed";
  return (
    <div className={`flare-alert${confirmed ? " confirmed" : ""}`} role="status">
      <p className="flare-alert-title">{t(confirmed ? "alertConfirmed" : "alertPending", { c, t: time })}</p>
      <p className="flare-alert-sub">{t(confirmed ? "alertConfirmedSub" : "alertPendingSub")}</p>
      <SourceTag id="flareAlert" />
    </div>
  );
}
