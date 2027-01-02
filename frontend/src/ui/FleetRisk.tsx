import { useEffect, useMemo, useState } from "react";
import type { CatalogObject, CmeEvent, Storm } from "../data/types";
import { useLang, useT, type Messages } from "../i18n";
import { lOpen } from "../lib/exposure";
import { TOP_PER_ZONE, ZONES, ZONE_COLORS, fleetRisk, laterStormKp, sepWindowKp, zoneHighlight, type Highlight, type Zone } from "../lib/fleetRisk";
import type { Level } from "../lib/status";
import SourceTag from "./SourceTag";

type Props = {
  cme: CmeEvent;
  storms: Storm[];
  objs: CatalogObject[];
  profiles: Float32Array | null;
  onNeed: () => void;
  onSelect: (idx: number, level: Level, kp: number | null) => void;
  onHighlight: (h: Highlight | null) => void;
};

const LEVELS: Level[] = ["high", "medium", "low"];

export default function FleetRisk({ cme, storms, objs, profiles, onNeed, onSelect, onHighlight }: Props) {
  const t = useT();
  const [lang] = useLang();
  const [open, setOpen] = useState<Zone | null>(null);
  const [shown, setShown] = useState(false);
  const kp = sepWindowKp(cme, storms);
  const laterKp = laterStormKp(cme, storms);
  const rows = useMemo(() => (profiles ? fleetRisk(objs, profiles, cme, kp) : null), [objs, profiles, cme, kp]);
  const pct = (f: number) => `${Math.round(f * 100).toLocaleString(lang)} %`;

  useEffect(() => onNeed(), [onNeed]);
  useEffect(() => () => onHighlight(null), [onHighlight]);

  const exposed = useMemo(() => (rows ? rows.filter((r) => r.fraction > 0) : []), [rows]);

  useEffect(() => {
    if (!shown) return onHighlight(null);
    onHighlight(zoneHighlight(objs.length, exposed, open));
  }, [shown, exposed, objs, open, onHighlight]);

  if (!rows) return <p className="fleet-wait">{t("fleetComputing")}</p>;

  const num = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
  const cutoff = num(lOpen(kp));
  const byZone = ZONES.map((z) => ({ zone: z, list: exposed.filter((r) => r.zone === z) })).filter((g) => g.list.length);

  return (
    <section className="fleet" aria-label={t("fleetTitle")}>
      <h4>{t("fleetTitle")}</h4>
      <p className="fleet-sub">
        {kp !== null ? t("fleetCutStorm", { kp: num(kp), l: cutoff }) : t("fleetCutQuiet", { l: cutoff })}
      </p>
      {laterKp !== null && laterKp > (kp ?? 1) && <p className="fleet-sub">{t("fleetCutLater", { kp: num(laterKp), l: num(lOpen(laterKp)) })}</p>}
      <p className="fleet-counts">
        {LEVELS.map((lv) => (
          <span key={lv}>
            <b className={`risk sep-${lv}`}>{t(`sepLevel_${lv}`)}</b>
            <span className="num">{exposed.filter((r) => r.level === lv).length.toLocaleString(lang)}</span>
          </span>
        ))}
      </p>
      {byZone.length === 0 && <p className="fleet-sub">{t("fleetNone")}</p>}
      <ul className="fleet-zones">
        {byZone.map(({ zone, list }) => (
          <li key={zone}>
            <button type="button" className="fleet-zone" aria-expanded={open === zone} onClick={() => setOpen(open === zone ? null : zone)}>
              <span>
                <i className="zone-dot" style={{ background: ZONE_COLORS[zone] }} aria-hidden="true" />
                {t(`zone_${zone}` as keyof Messages)}
                <small>{t(`zoneHelp_${zone}` as keyof Messages)}</small>
              </span>
              <span className="num">{list.length.toLocaleString(lang)}</span>
            </button>
            {open === zone && (
              <ol className="fleet-sats">
                {list.slice(0, TOP_PER_ZONE).map((r) => (
                  <li key={r.idx}>
                    <button type="button" onClick={() => onSelect(r.idx, r.level, kp)}>
                      <span className="fleet-name">{objs[r.idx].name}</span>
                      <span className="num">{pct(r.fraction)}</span>
                      <b className={`risk sep-${r.level}`}>{t(`sepLevel_${r.level}`)}</b>
                    </button>
                  </li>
                ))}
                {list.length > TOP_PER_ZONE && <li className="fleet-more">{t("fleetMore", { n: (list.length - TOP_PER_ZONE).toLocaleString(lang) })}</li>}
              </ol>
            )}
          </li>
        ))}
      </ul>
      {exposed.length > 0 && (
        <button type="button" className="link" onClick={() => setShown(!shown)}>
          {shown ? t("fleetHide") : t("fleetShow", { n: exposed.length.toLocaleString(lang) })}
        </button>
      )}
      <p className="src-row">
        <SourceTag id="exposure" />
        <SourceTag id="sepModel" />
      </p>
      <p className="cme-est">{t("fleetNote")}</p>
    </section>
  );
}
