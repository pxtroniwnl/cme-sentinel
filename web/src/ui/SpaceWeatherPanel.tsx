import { useEffect, useId, useState } from "react";
import { loadSpaceWeather } from "../data/load";
import type { Catalog, SpaceWeatherPayload } from "../data/types";
import { STALE_MINUTES, freshness } from "../lib/freshness";
import FreshnessBadge from "./FreshnessBadge";

const T = {
  title: "Clima espacial",
  live: "En vivo",
  partial: "Datos parciales",
  speed: "Velocidad del viento solar",
  density: "Densidad",
  bz: "Bz mínimo (10 min)",
  bt: "Bt",
  kp: "Índice Kp",
  protons: "Protones ≥10 MeV",
  g: "Tormenta geomagnética",
  s: "Radiación solar",
  none: "sin dato",
  hours24: "Últimas 24 h",
  catalog: "Catálogo orbital",
};

const NOAA = ["#4a5568", "#f2d33b", "#f5a83b", "#f07f2a", "#e03a2e", "#a3151f"];
const REFRESH_MS = 5 * 60 * 1000;

type Pt = { x: number; y: number | null };

function Spark({ pts, label, zero }: { pts: Pt[]; label: string; zero?: boolean }) {
  const id = useId();
  const ok = pts.filter((p) => p.y !== null) as { x: number; y: number }[];
  if (ok.length < 2) return <svg className="spark" role="img" aria-label={`${label}: ${T.none}`} />;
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

const num = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? T.none : v.toLocaleString("es", { maximumFractionDigits: digits });

const t = (s: string) => new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`).getTime();

type Props = { catalog: Catalog };

export default function SpaceWeatherPanel({ catalog }: Props) {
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
    <div className="wx-row" key={name}>
      <div className="wx-head">
        <span>{name}</span>
        <FreshnessBadge src={src?.[key]} maxMin={STALE_MINUTES[key]} now={now} />
      </div>
      <div className="wx-val">
        <b className={neg ? "south" : undefined}>{value}</b>
        {value !== T.none && <small>{unit}</small>}
        {spark}
      </div>
    </div>
  );
  const sparkOf = (rows: { t: string; v: number | null }[], label: string, zero?: boolean) => (
    <Spark pts={rows.map((r) => ({ x: t(r.t), y: r.v }))} label={`${label}, ${T.hours24}`} zero={zero} />
  );
  const g = sw && src && freshness(src.swpc_kp, STALE_MINUTES.swpc_kp, now) !== "missing" ? sw.status.g : null;
  const s = sw && src && freshness(src.swpc_protons, STALE_MINUTES.swpc_protons, now) !== "missing" ? sw.status.s : null;
  const chip = (prefix: string, level: number | null, label: string) => (
    <span
      className="scale"
      style={{ background: level === null ? "transparent" : NOAA[level], color: level && level < 3 ? "#111" : "#fff" }}
      title={label}
    >
      {prefix}
      {level ?? "–"}
    </span>
  );

  return (
    <aside className="panel weather" aria-label={T.title}>
      <header>
        <h2>{T.title}</h2>
        <span className={`state ${allLive ? "live" : "partial"}`}>{allLive ? T.live : T.partial}</span>
      </header>
      <div className="scales">
        {chip("G", g, T.g)}
        {chip("S", s, T.s)}
      </div>
      {row(T.speed, num(L?.speed), "km/s", "swpc_wind", sparkOf(wind.map((w) => ({ t: w.t, v: w.speed })), T.speed))}
      {row(T.density, num(L?.density, 1), "p/cm³", "swpc_wind")}
      {row(
        T.bz,
        num(L?.bz_min, 1),
        "nT",
        "swpc_mag",
        sparkOf(wind.map((w) => ({ t: w.t, v: w.bz_min })), T.bz, true),
        (L?.bz_min ?? 0) < 0,
      )}
      {row(T.bt, num(L?.bt_max, 1), "nT", "swpc_mag")}
      {row(
        T.kp,
        num(L?.kp, 1),
        "",
        "swpc_kp",
        sparkOf((sw?.series.kp ?? []).map((k) => ({ t: k.t, v: k.kp })), T.kp),
      )}
      {row(T.protons, num(L?.protons10, 2), "pfu", "swpc_protons")}
      <footer>
        <span>{T.catalog}</span>
        <FreshnessBadge src={catalog.source} maxMin={STALE_MINUTES.celestrak} now={now} />
      </footer>
    </aside>
  );
}
