import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Viewer } from "cesium";
import { loadCases, loadCme } from "../data/load";
import type { CmeEvent, FeaturedCase, Storm } from "../data/types";
import type { CmeLayer, ViewMode } from "../globe/cmeLayer";
import { setClock, useClock } from "../globe/useClock";
import { useLang, useT, type Messages, type T } from "../i18n";
import { caseAt, cmeWindow, covered, winRange, type Win } from "../lib/cmeWindow";
import { parseUtc } from "../lib/freshness";
import { geometry } from "../lib/helio";
import { parseCaso } from "../lib/route";
import type { CmeFeed } from "../lib/status";
import SourceTag from "./SourceTag";
import TimeControls from "./TimeControls";

export type CmeContext = { cmes: CmeEvent[]; cmeFeed: CmeFeed; clockT: number; active: FeaturedCase | null };
type Props = {
  viewer: Viewer;
  layer: CmeLayer;
  left?: (ctx: CmeContext) => ReactNode;
  onCmes?: (cmes: CmeEvent[]) => void;
  detail?: (cme: CmeEvent, storms: Storm[]) => ReactNode;
};

const relevant = (c: CmeEvent) => c.earth_directed || c.sep_risk?.level === "medium" || c.sep_risk?.level === "high";
type Api = { win: Win; cmes: CmeEvent[]; storms: Storm[]; ok: boolean };

const WEEK = 7 * 864e5;
const iso = (ms: number) => new Date(ms).toISOString();

function countdown(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return d > 0 ? `${d} d ${String(h).padStart(2, "0")} h` : `${h} h ${String(m % 60).padStart(2, "0")} min`;
}

const arrivalLabel = (t: T, arrival: number, now: number) =>
  now >= arrival ? t("cmeArrived") : t("cmeEta", { d: countdown(arrival - now) });

const direction = (lat: number, lon: number) =>
  `${lat >= 0 ? "N" : "S"}${Math.abs(Math.round(lat))} ${lon >= 0 ? "W" : "E"}${Math.abs(Math.round(lon))}`;

export default function CmeView({ viewer, layer, left, onCmes, detail }: Props) {
  const t = useT();
  const [lang] = useLang();
  const clock = useClock(viewer, 1000);
  const [cases, setCases] = useState<FeaturedCase[] | null>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>(layer.mode);
  const [casesOpen, setCasesOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const booted = useRef(false);
  const now = Date.now();

  useEffect(() => {
    loadCases().then(setCases, () => setCases([]));
  }, []);

  useEffect(() => layer.changed.addEventListener((m: ViewMode) => setMode(m)), [layer]);

  useEffect(() => {
    layer.setLabels(t("sun"), t("earth"));
    layer.arrivalText = (arrival, at) => arrivalLabel(t, arrival, at).toUpperCase();
  }, [layer, t]);

  const active = cases ? caseAt(clock.t, cases) : null;
  const want = cases && !active && !covered(clock.t, now, api?.win ?? null) ? cmeWindow(clock.t, now) : null;
  const key = want ? `${want.start}/${want.end}` : "";

  useEffect(() => {
    if (!want) return;
    let dead = false;
    const id = setTimeout(() => {
      loadCme(want.start, want.end).then(
        (p) => !dead && setApi({ win: want, cmes: p.source.ok ? p.cmes : [], storms: p.storms ?? [], ok: p.source.ok }),
        () => !dead && setApi({ win: want, cmes: [], storms: [], ok: false }),
      );
    }, 400);
    return () => {
      dead = true;
      clearTimeout(id);
    };
  }, [key]);

  const data = useMemo(
    () =>
      active
        ? { cmes: active.cmes, storms: active.storms, range: winRange(active), ok: true }
        : api
          ? { cmes: api.cmes, storms: api.storms, range: winRange(api.win), ok: api.ok }
          : null,
    [active, api],
  );
  const cmes = useMemo(
    () => [...(data?.cmes ?? [])].sort((a, b) => parseUtc(a.start).getTime() - parseUtc(b.start).getTime()),
    [data],
  );

  useEffect(() => {
    layer.setCmes(cmes, data?.range);
  }, [layer, cmes, data]);

  useEffect(() => {
    onCmes?.(cmes);
  }, [onCmes, cmes]);

  useEffect(() => {
    layer.setSelected(sel);
  }, [layer, sel]);

  const openCase = useCallback(
    (c: FeaturedCase) => {
      setCasesOpen(false);
      setSel(null);
      setClock(viewer, { t: Date.parse(`${c.focus}T00:00:00Z`) });
      layer.setMode("sun");
    },
    [viewer, layer],
  );

  useEffect(() => {
    if (!cases || booted.current) return;
    booted.current = true;
    const id = parseCaso(location.search);
    const c = id && cases.find((x) => x.id === id);
    if (c) openCase(c);
  }, [cases, openCase]);

  const pick = useCallback(
    (c: CmeEvent) => {
      setSel(c.id);
      setClock(viewer, { t: parseUtc(c.t21_5 ?? c.start).getTime() });
      if (geometry(c) && layer.mode !== "sun") layer.setMode("sun");
    },
    [viewer, layer],
  );

  const cmeFeed: CmeFeed = active ? "ok" : want || !api ? "loading" : api.ok ? "ok" : "down";
  const selected = cmes.find((c) => c.id === sel) ?? null;
  const shown = showAll ? cmes : cmes.filter((c) => relevant(c) || c.id === sel);
  const caseTitle = (c: FeaturedCase) => t(`case_${c.id}_title` as keyof Messages);
  const fmtDay = (ms: number) =>
    new Intl.DateTimeFormat(lang, { timeZone: "UTC", day: "2-digit", month: "short" }).format(new Date(ms)).replace(".", "");

  return (
    <>
      <nav className="viewbar" aria-label={t("viewLabel")}>
        <div className="segmented" role="group">
          <button type="button" aria-pressed={mode === "earth"} onClick={() => layer.setMode("earth")}>
            {t("viewEarth")}
          </button>
          <button type="button" aria-pressed={mode === "sun"} onClick={() => layer.setMode("sun")}>
            {t("viewSunEarth")}
          </button>
        </div>
        <div className="cases-wrap">
          <button type="button" className="segmented-solo" aria-expanded={casesOpen} onClick={() => setCasesOpen(!casesOpen)}>
            {t("casesPanel")}
            <svg className="chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
          {casesOpen && (
            <ul className="panel cases-pop">
              {(cases ?? []).map((c) => (
                <li key={c.id}>
                  <button type="button" aria-current={active?.id === c.id} onClick={() => openCase(c)}>
                    <span className="case-name">{caseTitle(c)}</span>
                    <span className="num">{c.focus}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </nav>

      {left && <div className="left-col">{left({ cmes, cmeFeed, clockT: clock.t, active })}</div>}

      <div className="side">
        <aside className="panel cme-panel" aria-labelledby="cme-title">
          <header>
            <h2 id="cme-title" className="panel-title">{t("cmeTitle")}</h2>
            {!active && want ? <span className="cme-src">{t("cmeLoading")}</span> : !active && data && !data.ok ? <span className="cme-src">{t("cmeError")}</span> : <SourceTag id="donki" compact />}
          </header>
          <p className="cme-intro">{t("cmeIntro")}</p>
          {selected && (
            <div className="cme-card">
              <div className="cme-card-head">
                <span className="num">{iso(parseUtc(selected.start).getTime()).slice(0, 16).replace("T", " ")} UTC</span>
                <button type="button" className="icon-btn" aria-label={t("cmeClose")} onClick={() => setSel(null)}>
                  <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
                    <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.4" />
                  </svg>
                </button>
              </div>
              <dl>
                <div>
                  <dt>{t("cmeSpeed")}</dt>
                  <dd className="num">{selected.speed == null ? "—" : `${Math.round(selected.speed).toLocaleString(lang)} km/s`}</dd>
                </div>
                <div>
                  <dt>{t("cmeHalf")}</dt>
                  <dd className="num">{selected.half_angle == null ? "—" : `${selected.half_angle}°`}</dd>
                </div>
                <div>
                  <dt>{t("cmeDir")}</dt>
                  <dd className="num">{geometry(selected) ? direction(selected.lat!, selected.lon!) : t("cmeNoGeo")}</dd>
                </div>
                <div>
                  <dt>{t("cmeArrival")}</dt>
                  <dd>
                    {selected.earth_arrival ? (
                      <>
                        <span className="num">{iso(parseUtc(selected.earth_arrival).getTime()).slice(0, 16).replace("T", " ")} UTC</span>
                        <small className="cme-eta">{arrivalLabel(t, parseUtc(selected.earth_arrival).getTime(), clock.t)}</small>
                        <SourceTag id="enlil" />
                      </>
                    ) : (
                      t("cmeNoArrival")
                    )}
                  </dd>
                </div>
                {selected.sep_risk && (
                  <div>
                    <dt>{t("cmeSep")}</dt>
                    <dd className={`sep-${selected.sep_risk.level}`}>
                      {t(`sepLevel_${selected.sep_risk.level}`)}
                      <SourceTag id="sepModel" />
                    </dd>
                  </div>
                )}
              </dl>
              <p className="src-row">
                <SourceTag id="donki" />
                <SourceTag id="helio" />
              </p>
              <p className="cme-est">{t("cmeEstimated")}</p>
              {selected.sep_risk && <p className="cme-est cme-sep-note">{t("cmeSepNote")}</p>}
              {selected.sep_risk && detail?.(selected, data?.storms ?? [])}
            </div>
          )}
          {cmes.length === 0 ? (
            <p className="cme-none">{want ? t("cmeLoading") : t("cmeNone")}</p>
          ) : (
            <>
              <p className="cme-legend">
                <span>
                  <i className="is-earth" aria-hidden="true" />
                  {t("cmeLegendEarth")}
                </span>
                <span>
                  <b className="risk sep-high" aria-hidden="true">
                    {t("sepLevel_high")}
                  </b>
                  {t("cmeLegendRisk")}
                </span>
              </p>
              {shown.length === 0 && <p className="cme-none">{t("cmeNoneRelevant")}</p>}
              <ol className="cme-list">
                {shown.map((c) => {
                  const at = parseUtc(c.start).getTime();
                  const risk = c.sep_risk && c.sep_risk.level !== "low" ? c.sep_risk.level : null;
                  return (
                    <li key={c.id}>
                      <button type="button" aria-current={c.id === sel} className={geometry(c) ? undefined : "nogeo"} onClick={() => pick(c)}>
                        <span className="num cme-when">
                          {fmtDay(at)} {iso(at).slice(11, 16)}
                        </span>
                        <span className="num cme-v">{c.speed == null ? "—" : Math.round(c.speed)}</span>
                        {risk ? (
                          <b className={`risk sep-${risk}`} title={`${t("cmeSep")}: ${t(`sepLevel_${risk}`)}`}>
                            {t(`sepLevel_${risk}`)}
                          </b>
                        ) : (
                          <span aria-hidden="true" />
                        )}
                        <i
                          className={c.earth_directed ? "is-earth" : undefined}
                          title={c.earth_directed ? t("cmeEarthDirected") : undefined}
                          role={c.earth_directed ? "img" : undefined}
                          aria-label={c.earth_directed ? t("cmeEarthDirected") : undefined}
                        />
                      </button>
                    </li>
                  );
                })}
              </ol>
              {shown.length < cmes.length || showAll ? (
                <button type="button" className="link cme-all" onClick={() => setShowAll(!showAll)}>
                  {showAll ? t("cmeShowRelevant") : t("cmeShowAll", { n: cmes.length })}
                </button>
              ) : null}
            </>
          )}
        </aside>
      </div>

      <TimeControls
        viewer={viewer}
        cmes={cmes}
        range={data?.range ?? null}
        selected={sel}
        onPick={pick}
        approx={Math.abs(clock.t - now) > WEEK}
      />
    </>
  );
}
