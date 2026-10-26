import { useEffect, useState } from "react";
import { Cartographic, type Cartesian3 } from "cesium";
import type { CatalogObject } from "../data/types";
import { lookup, useLang, useT, type T } from "../i18n";
import { REGIME_COLORS } from "../globe/satelliteLayer";

const km = (v: number, lang: string, t: T) => `${v.toLocaleString(lang, { maximumFractionDigits: 1 })} ${t("unitKm")}`;
const age = (ms: number, t: T, lang: string) => {
  const h = ms / 3.6e6;
  return h < 48
    ? t("ageHours", { n: Math.max(0, Math.round(h)).toLocaleString(lang) })
    : t("ageDays", { n: (h / 24).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
};
const epochMs = (s: string) => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z");
const epochIso = (s: string) => new Date(epochMs(s)).toISOString().replace(/\.\d+Z$/, "Z");

type Props = { obj: CatalogObject; positionOf: () => Cartesian3 | null; onClose: () => void };

export default function SatelliteCard({ obj, positionOf, onClose }: Props) {
  const t = useT();
  const [lang] = useLang();
  const [alt, setAlt] = useState<number | null>(null);

  useEffect(() => {
    const read = () => {
      const p = positionOf();
      setAlt(p ? Cartographic.fromCartesian(p).height / 1000 : null);
    };
    read();
    const id = setInterval(read, 1000);
    return () => clearInterval(id);
  }, [obj, positionOf]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows: [string, string][] = [
    [t("norad"), String(obj.id)],
    [t("cospar"), obj.cospar],
    [t("type"), lookup(t, "type", obj.type)],
    [t("cardOwner"), obj.owner],
    [t("perigee"), km(obj.perigee_km, lang, t)],
    [t("apogee"), km(obj.apogee_km, lang, t)],
    [t("altitude"), alt === null ? t("noDataCard") : km(alt, lang, t)],
    [t("epoch"), `${epochIso(obj.omm.EPOCH)} (${age(Date.now() - epochMs(obj.omm.EPOCH), t, lang)})`],
  ];

  return (
    <aside className="panel card" aria-label={obj.name}>
      <header>
        <div>
          <h2>{obj.name}</h2>
          <span className="regime" style={{ color: REGIME_COLORS[obj.regime] }}>
            {t("regime")} {lookup(t, "regime", obj.regime)}
          </span>
        </div>
        <button type="button" className="close" aria-label={t("cardClose")} onClick={onClose}>
          ×
        </button>
      </header>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
