import { useEffect, useState, type ReactNode } from "react";
import { loadCme, loadSpaceWeather } from "../data/load";
import type { CmePayload, SourceStatus, SpaceWeatherPayload } from "../data/types";
import { useLang, useT } from "../i18n";
import { headingToEarth } from "../lib/cme";
import { NOAA, STALE_MINUTES, formatSample, freshness, scaleView } from "../lib/freshness";
import FreshnessBadge from "../ui/FreshnessBadge";

type Key = "swpc_wind" | "swpc_mag" | "swpc_kp" | "swpc_protons";

function Tile({ label, value, unit, badge, foot }: { label: string; value: ReactNode; unit?: string; badge?: ReactNode; foot: ReactNode }) {
  return (
    <div className="now-tile">
      <h3 className="eyebrow">{label}</h3>
      <p className="now-value">
        <span className="num">{value}</span>
        {unit && <small>{unit}</small>}
        {badge}
      </p>
      {foot}
    </div>
  );
}

export default function NowStrip() {
  const t = useT();
  const [lang] = useLang();
  const [sw, setSw] = useState<SpaceWeatherPayload | null | undefined>(undefined);
  const [cme, setCme] = useState<CmePayload | null | undefined>(undefined);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let dead = false;
    loadSpaceWeather().then((p) => !dead && setSw(p), () => !dead && setSw(null));
    loadCme().then((p) => !dead && setCme(p), () => !dead && setCme(null));
    const i = setInterval(() => setNow(new Date()), 60_000);
    return () => {
      dead = true;
      clearInterval(i);
    };
  }, []);

  const L = sw?.latest;
  const src = sw?.sources;
  const loading = sw === undefined;
  const num = (v: number | null | undefined, digits: number) =>
    loading ? "—" : v === null || v === undefined ? t("wxNone") : v.toLocaleString(lang, { maximumFractionDigits: digits });
  const badge = (key: Key) => <FreshnessBadge src={src?.[key]} maxMin={STALE_MINUTES[key]} now={now} />;
  const scale = (prefix: string, key: "swpc_kp" | "swpc_protons", level: number | undefined) => {
    if (!sw || !src) return null;
    const v = scaleView(level ?? 0, freshness(src[key], STALE_MINUTES[key], now));
    if (v.level === null) return null;
    return (
      <span
        className={`scale${v.stale ? " stale" : ""}`}
        style={{ background: NOAA[v.level], color: v.level > 0 && v.level < 4 ? "#111" : "#fff" }}
      >
        {prefix}
        {v.level}
      </span>
    );
  };

  const cmeOk = cme && cme.source?.ok;
  const heading = cmeOk ? headingToEarth(cme.cmes ?? [], now) : [];
  const cmeSrc: SourceStatus | undefined = cmeOk
    ? { ...cme.source, latest_sample: cme.source.fetched_at }
    : undefined;
  const next = heading[0]?.earth_arrival;

  return (
    <div className="now-grid">
      <Tile label={t("wxKp")} value={num(L?.kp, 1)} badge={scale("G", "swpc_kp", sw?.status.g)} foot={badge("swpc_kp")} />
      <Tile label={t("wxSpeed")} value={num(L?.speed, 0)} unit={t("unitSpeed")} foot={badge("swpc_wind")} />
      <Tile
        label={t("wxBz")}
        value={<span className={(L?.bz_min ?? 0) < 0 ? "south" : undefined}>{num(L?.bz_min, 1)}</span>}
        unit={t("unitField")}
        foot={badge("swpc_mag")}
      />
      <Tile label={t("wxProtons")} value={num(L?.protons10, 2)} unit={t("unitFlux")} badge={scale("S", "swpc_protons", sw?.status.s)} foot={badge("swpc_protons")} />
      <Tile
        label={t("nowCme")}
        value={cme === undefined ? "—" : cmeOk ? heading.length : <span className="na">{t("nowCmeUnavailable")}</span>}
        foot={
          cmeOk ? (
            <p className="now-note">
              {next ? t("nowCmeNext", { d: formatSample(next, now, lang, -Infinity) }) : t("nowCmeNone")}
              <FreshnessBadge catalog src={cmeSrc} maxMin={60} now={now} />
            </p>
          ) : (
            <span className="fresh missing">
              <i aria-hidden="true" />
              {cme === undefined ? t("nowLoading") : t("fresh_missing")}
            </span>
          )
        }
      />
    </div>
  );
}
