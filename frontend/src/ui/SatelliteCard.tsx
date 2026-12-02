import { useEffect, useId, useMemo, useState } from "react";
import { Cartographic, type Cartesian3 } from "cesium";
import type { CatalogObject } from "../data/types";
import { lookup, useLang, useT, type Messages, type T } from "../i18n";
import { es } from "../i18n/es";
import { REGIME_COLORS } from "../globe/satelliteLayer";
import type { ModelInfo } from "../globe/models";
import TypeIcon from "./TypeIcon";
import SourceTag from "./SourceTag";
import { dragFactor } from "../lib/drag";
import { exposureFraction, exposureProfile, lOpen, lShell, satelliteRisk } from "../lib/exposure";
import type { Level } from "../lib/status";
import { buildSatrecs } from "../orbits/propagate";

const fmt = (v: number, lang: string, digits = 1) => v.toLocaleString(lang, { maximumFractionDigits: digits });
const age = (ms: number, t: T, lang: string) => {
  const h = ms / 3.6e6;
  return h < 48
    ? t("ageHours", { n: Math.max(0, Math.round(h)).toLocaleString(lang) })
    : t("ageDays", { n: (h / 24).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
};
const epochMs = (s: string) => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z");
const epochIso = (s: string) => new Date(epochMs(s)).toISOString().slice(0, 16).replace("T", " ") + " UTC";

type Row = [string, string, string?];
type Props = {
  obj: CatalogObject;
  model: ModelInfo;
  radiation: Level | null;
  kp: number | null;
  cmeRisk?: { level: Level; kp: number | null } | null;
  positionOf: () => Cartesian3 | null;
  onClose: () => void;
};

const HALF_DAY_MS = 12 * 3.6e6;

const DRAG_MAX_KM = 1000;

function runs(ls: Float64Array, threshold: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  ls.forEach((l, i) => {
    const inside = l >= threshold;
    if (inside && start < 0) start = i;
    if (!inside && start >= 0) {
      out.push([start, i]);
      start = -1;
    }
  });
  if (start >= 0) out.push([start, ls.length]);
  return out;
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section>
      <h3 className="eyebrow">{title}</h3>
      <dl>
        {rows.map(([k, v, unit]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <span className={/^[-\d]/.test(v) ? "num" : undefined}>{v}</span>
              {unit && <small>{unit}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function SatelliteCard({ obj, model, radiation, kp: liveKp, cmeRisk, positionOf, onClose }: Props) {
  const kp = cmeRisk ? cmeRisk.kp : liveKp;
  const t = useT();
  const [lang] = useLang();
  const [alt, setAlt] = useState<number | null>(null);
  const [lNow, setLNow] = useState<number | null>(null);
  const [start] = useState(() => Date.now() - HALF_DAY_MS);
  const profile = useMemo(() => exposureProfile(buildSatrecs([obj])[0], start), [obj, start]);
  const cutoff = lOpen(kp);
  const fraction = exposureFraction(profile, cutoff);
  const drag = alt !== null && alt < DRAG_MAX_KM && liveKp !== null ? dragFactor(liveKp!, alt) : null;
  const risk = satelliteRisk(cmeRisk ? cmeRisk.level : radiation, fraction);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"about" | "data">("about");
  const bodyId = useId();

  useEffect(() => {
    const read = () => {
      const p = positionOf();
      setAlt(p ? Cartographic.fromCartesian(p).height / 1000 : null);
      setLNow(p ? lShell(p.x, p.y, p.z) : null);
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

  const { omm } = obj;
  const year = /^\d{4}/.exec(obj.cospar)?.[0];
  const km = t("unitKm");
  const deg = "°";

  const orbit: Row[] = [
    [t("regime"), lookup(t, "regime", obj.regime)],
    [t("altitude"), alt === null ? t("noDataCard") : fmt(alt, lang), alt === null ? undefined : km],
    [t("perigee"), fmt(obj.perigee_km, lang), km],
    [t("apogee"), fmt(obj.apogee_km, lang), km],
    [t("inclination"), fmt(omm.INCLINATION, lang, 2), deg],
    [t("period"), fmt(1440 / omm.MEAN_MOTION, lang), t("unitMin")],
  ];
  const identity: Row[] = [
    [t("cardOwner"), obj.owner],
    [t("type"), lookup(t, "type", obj.type)],
    ...(year ? [[t("launchYear"), year] as Row] : []),
  ];
  const ids: Row[] = [
    [t("norad"), String(obj.id)],
    [t("cospar"), obj.cospar],
    [t("epoch"), `${epochIso(omm.EPOCH)}`, age(Date.now() - epochMs(omm.EPOCH), t, lang)],
  ];
  const elements: Row[] = [
    [t("meanMotion"), fmt(omm.MEAN_MOTION, lang, 5), t("unitRevDay")],
    [t("eccentricity"), fmt(omm.ECCENTRICITY, lang, 7)],
    [t("inclination"), fmt(omm.INCLINATION, lang, 4), deg],
    [t("raan"), fmt(omm.RA_OF_ASC_NODE, lang, 4), deg],
    [t("argp"), fmt(omm.ARG_OF_PERICENTER, lang, 4), deg],
    [t("meanAnomaly"), fmt(omm.MEAN_ANOMALY, lang, 4), deg],
    [t("bstar"), omm.BSTAR.toExponential(4)],
  ];

  return (
    <aside className={`sheet${open ? " open" : ""}`} aria-label={obj.name}>
      <header>
        <button type="button" className="sheet-head" aria-expanded={open} aria-controls={bodyId} title={open ? t("cardCollapse") : t("cardExpand")} onClick={() => setOpen(!open)}>
          <span className="sheet-name">{obj.name}</span>
          <span className="sheet-meta">
            <TypeIcon type={obj.type} />
            {lookup(t, "type", obj.type)}
            {year && <span className="sep">{t("launched", { y: year })}</span>}
            <span className="sep regime">
              <i style={{ borderColor: REGIME_COLORS[obj.regime] }} />
              {obj.regime === "UNKNOWN" ? lookup(t, "regime", obj.regime) : obj.regime}
            </span>
          </span>
          <svg className="chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 9 7 5l4 4" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        <button type="button" className="icon-btn" aria-label={t("cardClose")} onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
      </header>
      <div className="exposure">
        <div className="exp-row">
          <span>{t("expTitle")}</span>
          <b className="num">{fraction === null ? t("noDataCard") : t("expFraction", { p: Math.round(fraction * 100) })}</b>
        </div>
        <svg className="exp-strip" viewBox={`0 0 ${profile.length} 10`} preserveAspectRatio="none" role="img" aria-label={t("expStripLabel")}>
          <rect className="exp-base" x="0" y="3" width={profile.length} height="4" />
          {runs(profile, cutoff).map(([a, b]) => (
            <rect key={a} className="exp-open" x={a} y="1" width={b - a} height="8" />
          ))}
          <line className="exp-now-mark" x1={profile.length / 2} x2={profile.length / 2} y1="0" y2="10" />
        </svg>
        <div className="exp-axis" aria-hidden="true">
          <span>{t("expMinus12")}</span>
          <span>{t("expNow")}</span>
          <span>{t("expPlus12")}</span>
        </div>
        {lNow !== null && (
          <p className={`exp-now${lNow >= cutoff ? " open" : ""}`}>
            {t(lNow >= cutoff ? "expNowOpen" : "expNowShielded", { l: lNow.toLocaleString(lang, { maximumFractionDigits: 1 }) })}
          </p>
        )}
        {kp !== null && kp > 2 && (
          <p className="exp-storm">{t("expStorm", { kp: kp.toLocaleString(lang, { maximumFractionDigits: 1 }), l: cutoff.toLocaleString(lang, { maximumFractionDigits: 1 }) })}</p>
        )}
        {drag !== null && (
          <div className="exp-row">
            <span>{t("dragNow")}</span>
            <b className="num">{t("dragTimes", { x: drag.toLocaleString(lang, { maximumFractionDigits: 1 }) })}</b>
          </div>
        )}
        <div className="exp-row">
          <span>{t(cmeRisk ? "expRiskCme" : "expRisk")}</span>
          <b className={`lvl${risk ? ` lvl-${risk}` : ""}`}>{risk ? t(`sepLevel_${risk}` as keyof Messages) : t("wxNone")}</b>
        </div>
        <p className="src-row">
          <SourceTag id="exposure" />
          {drag !== null && <SourceTag id="dragModel" />}
          <SourceTag id="radiationRisk" />
        </p>
      </div>
      <div className="inspect-bar">
        <span className="inspect-model">
          {t(model.source === "nasa" ? "modelNasa" : "modelArchetype", {
            name: `model_${model.key}` in es ? t(`model_${model.key}` as keyof Messages) : model.label,
          })}
        </span>
        <span className="inspect-hint">{t("inspectHint")}</span>
        <button type="button" className="inspect-overview" onClick={onClose}>
          {t("overview")}
        </button>
      </div>
      <div id={bodyId} className="sheet-body" hidden={!open}>
        <div className="segmented" role="tablist">
          {(["about", "data"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {t(k === "about" ? "tabAbout" : "tabData")}
            </button>
          ))}
        </div>
        {tab === "about" ? (
          <div className="sheet-grid" role="tabpanel">
            <p className="regime-desc">{t(`regimeDesc_${obj.regime}` as keyof Messages)}</p>
            <p className="src-row">
              <SourceTag id="satPosition" />
              <SourceTag id="orbitClass" />
            </p>
            <Section title={t("secOrbit")} rows={orbit} />
            <Section title={t("secIdentity")} rows={identity} />
          </div>
        ) : (
          <div className="sheet-grid" role="tabpanel">
            <p className="src-row">
              <SourceTag id="satPosition" />
            </p>
            <Section title={t("secIdentity")} rows={ids} />
            <Section title={t("secElements")} rows={elements} />
          </div>
        )}
      </div>
    </aside>
  );
}
