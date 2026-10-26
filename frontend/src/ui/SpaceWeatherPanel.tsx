import { useEffect, useId, useState } from "react";
import { loadSpaceWeather } from "../data/load";
import type { Catalog, SpaceWeatherPayload } from "../data/types";
import { useLang, useT, type T } from "../i18n";
import { NOAA, STALE_MINUTES, freshness, formatSample, scaleView } from "../lib/freshness";
import FreshnessBadge from "./FreshnessBadge";

const REFRESH_MS = 5 * 60 * 1000;

type Pt = { x: number; y: number | null };

function Spark({ pts, label, zero }: { pts: Pt[]; label: string; zero?: boolean }) {
  const id = useId();
  const t = useT();
  const ok = pts.filter((p) => p.y !== null) as { x: number; y: number }[];
  if (ok.length < 2) return <svg className="spark" role="img" aria-label={`${label}: ${t("wxNone")}`} />;
  const W = 120;
  const H = 26;
  const xs = ok.map((p) => p.x);
  const ys = ok.map((p) => p.y);
  const x0 = Math.min(...xs);
  const dx = Math.max(...xs) - x0 || 1;
  const lo = Math.min(...ys, zero ? 0 : Infinity);
  const hi = Math.max(...ys, zero ? 0 : -Infinity);
  const dy = hi - lo || 1;
  const px = (x: number) => ((x - x0) / dx) * W;
  const py = (y: number) => H - 2 - ((y - lo) / dy) * (H - 4);
  const d = ok.map((p, i) => `${i ? "L" : "M"}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join("");
  const zy = py(0);
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {zero ? (
        <>
          <clipPath id={`${id}a`}>
            <rect x="0" y="0" width={W} height={zy} />
          </clipPath>
          <clipPath id={`${id}b`}>
            <rect x="0" y={zy} width={W} height={H - zy} />
          </clipPath>
          <line x1="0" x2={W} y1={zy} y2={zy} stroke="var(--line)" strokeDasharray="2 2" />
          <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.5" clipPath={`url(#${id}a)`} />
          <path d={d} fill="none" stroke="#ff6b5e" strokeWidth="1.5" clipPath={`url(#${id}b)`} />
        </>
      ) : (
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
      )}
    </svg>
  );
}

const num = (v: number | null | undefined, digits: number, lang: string, t: T) =>
  v === null || v === undefined ? t("wxNone") : v.toLocaleString(lang, { maximumFractionDigits: digits });

const ts = (s: string) => new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`).getTime();

type Props = { catalog: Catalog; compact?: boolean };

export default function SpaceWeatherPanel({ catalog, compact }: Props) {
  const t = useT();
  const [lang] = useLang();
  const n = (v: number | null | undefined, digits = 0) => num(v, digits, lang, t);
  const [sw, setSw] = useState<SpaceWeatherPayload | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let dead = false;
    const run = () =>
      loadSpaceWeather()
        .then((p) => !dead && setSw(p))
        .catch(() => !dead && setSw(null))
        .finally(() => !dead && setNow(new Date()));
    run();
    const i = setInterval(run, REFRESH_MS);
    return () => {
      dead = true;
      clearInterval(i);
    };
  }, []);

  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(i);
  }, []);

  const src = sw?.sources;
  const allLive =
    !!src &&
    (["swpc_wind", "swpc_mag", "swpc_kp", "swpc_protons"] as const).every(
      (k) => freshness(src[k], STALE_MINUTES[k], now) === "live",
    );
  const L = sw?.latest;
  const wind = sw?.series.wind ?? [];
  const row = (
    name: string,
    value: string,
    unit: string,
    key: "swpc_wind" | "swpc_mag" | "swpc_kp" | "swpc_protons",
    spark?: React.ReactNode,
    neg?: boolean,
  ) => (
    <div className={`wx-row${name === t("wxDensity") || name === t("wxBt") ? " extra" : ""}`} key={name}>
      <div className="wx-head">
        <span>{name}</span>
        <FreshnessBadge src={src?.[key]} maxMin={STALE_MINUTES[key]} now={now} />
      </div>
      <div className="wx-val">
        <b className={neg ? "south" : undefined}>{value}</b>
        {value !== t("wxNone") && <small>{unit}</small>}
        {spark}
      </div>
    </div>
  );
  const sparkOf = (rows: { t: string; v: number | null }[], label: string, zero?: boolean) => {
    const pts = rows.map((r) => ({ x: ts(r.t), y: r.v }));
    const end = pts.length ? pts[pts.length - 1].x : 0;
    return <Spark pts={pts.filter((p) => p.x >= end - 864e5)} label={`${label}, ${t("wxHours24")}`} zero={zero} />;
  };
  const view = (level: number | undefined, key: "swpc_kp" | "swpc_protons") =>
    sw && src ? scaleView(level ?? 0, freshness(src[key], STALE_MINUTES[key], now)) : { level: null, stale: false };
  const chip = (prefix: string, key: "swpc_kp" | "swpc_protons", level: number | undefined, label: string) => {
    const v = view(level, key);
    const sample = src?.[key].latest_sample;
    return (
      <span className="scale-wrap">
        <span
          className={`scale${v.stale ? " stale" : ""}`}
          style={{ background: v.level === null ? "transparent" : NOAA[v.level], color: v.level && v.level < 4 ? "#111" : "#fff" }}
          title={label}
        >
          {prefix}
          {v.level ?? "–"}
        </span>
        {v.stale && sample && (
          <small className="fresh stale">
            <i aria-hidden="true" />
            {t("fresh_stale")}
            <time dateTime={sample}>{formatSample(sample, now, lang)}</time>
          </small>
        )}
      </span>
    );
  };

  return (
    <aside className={`panel weather${compact ? " compact" : ""}`} aria-label={t("wxTitle")}>
      <header>
        <h2 className="eyebrow">{t("wxTitle")}</h2>
        <span className={`state ${allLive ? "live" : "partial"}`}>
          <i aria-hidden="true" />
          {allLive ? t("fresh_live") : t("wxPartial")}
        </span>
      </header>
      <div className="scales">
        {chip("G", "swpc_kp", sw?.status.g, t("wxG"))}
        {chip("S", "swpc_protons", sw?.status.s, t("wxS"))}
      </div>
      {row(
        t("wxSpeed"),
        n(L?.speed),
        t("unitSpeed"),
        "swpc_wind",
        sparkOf(wind.map((w) => ({ t: w.t, v: w.speed })), t("wxSpeed")),
      )}
      {row(t("wxDensity"), n(L?.density, 1), t("unitDensity"), "swpc_wind")}
      {row(
        t("wxBz"),
        n(L?.bz_min, 1),
        t("unitField"),
        "swpc_mag",
        sparkOf(wind.map((w) => ({ t: w.t, v: w.bz_min })), t("wxBz"), true),
        (L?.bz_min ?? 0) < 0,
      )}
      {row(t("wxBt"), n(L?.bt_max, 1), t("unitField"), "swpc_mag")}
      {row(
        t("wxKp"),
        n(L?.kp, 1),
        "",
        "swpc_kp",
        sparkOf((sw?.series.kp ?? []).map((k) => ({ t: k.t, v: k.kp })), t("wxKp")),
      )}
      {row(t("wxProtons"), n(L?.protons10, 2), t("unitFlux"), "swpc_protons")}
      <footer>
        <span>{t("wxCatalog")}</span>
        <FreshnessBadge catalog src={catalog.source} maxMin={STALE_MINUTES.celestrak} now={now} />
      </footer>
    </aside>
  );
}
