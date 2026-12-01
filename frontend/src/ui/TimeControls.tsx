import { useRef } from "react";
import type { Viewer } from "cesium";
import type { CmeEvent } from "../data/types";
import { setClock, useClock } from "../globe/useClock";
import { useLang, useT } from "../i18n";
import { FIRST } from "../lib/cmeWindow";
import { parseUtc } from "../lib/freshness";
import { isLive, rateKey, stepRate } from "../lib/rates";

type Props = {
  viewer: Viewer;
  cmes: CmeEvent[];
  range: [number, number] | null;
  selected: string | null;
  onPick: (c: CmeEvent) => void;
  approx: boolean;
};

const iso = (ms: number) => new Date(ms).toISOString();

export default function TimeControls({ viewer, cmes, range, selected, onPick, approx }: Props) {
  const t = useT();
  const [lang] = useLang();
  const c = useClock(viewer, 250);
  const picker = useRef<HTMLInputElement>(null);
  const now = Date.now();
  const live = isLive(c.t, now, c.rate, c.playing);
  const d = new Date(c.t);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat(lang, { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  const date = `${p.day} ${p.month.replace(".", "")} ${p.year}`;
  const time = iso(c.t).slice(11, 19);
  const key = rateKey(c.rate);
  const rate = `${c.rate < 0 ? "−" : ""}${t(key)}`;
  const step = (dir: 1 | -1) => setClock(viewer, { rate: stepRate(viewer.clock.multiplier, dir), playing: true });
  const pos = (ms: number) => (range ? ((ms - range[0]) / (range[1] - range[0])) * 100 : 0);
  const head = range && c.t >= range[0] && c.t <= range[1] ? pos(c.t) : null;
  const ticks = range
    ? cmes
        .map((m) => ({ m, at: parseUtc(m.t21_5 ?? m.start).getTime() }))
        .filter(({ at }) => at >= range[0] && at <= range[1])
    : [];

  const pickDate = (v: string) => {
    if (!v) return;
    const ms = Date.parse(`${v}T${time}Z`);
    if (!Number.isNaN(ms)) setClock(viewer, { t: Math.min(Math.max(ms, FIRST), now) });
  };

  return (
    <>
      <section className="tc" aria-label={t("timeControls")}>
        {approx && <p className="tc-approx">{t("approxPositions")}</p>}
        {range && (
          <div className="tc-track" aria-label={t("eventTrack")}>
            <span className="tc-edge num">{iso(range[0]).slice(5, 10)}</span>
            <div className="tc-rail">
              {ticks.map(({ m, at }) => (
                <button
                  key={m.id}
                  type="button"
                  className={`tc-tick${m.earth_directed ? " is-earth" : ""}${m.id === selected ? " sel" : ""}${head !== null && Math.abs(pos(at) - head) < 1.2 ? " near" : ""}`}
                  style={{ left: `${pos(at)}%` }}
                  title={`CME ${iso(at).slice(0, 16).replace("T", " ")} UTC${m.speed ? ` · ${Math.round(m.speed)} km/s` : ""}`}
                  aria-label={`CME ${iso(at).slice(0, 16).replace("T", " ")} UTC`}
                  onClick={() => onPick(m)}
                />
              ))}
              {head !== null && <i className="tc-head" style={{ left: `${head}%` }} />}
            </div>
            <span className="tc-edge num">{iso(range[1] - 1).slice(5, 10)}</span>
          </div>
        )}
        {range && ticks.length > 0 && <p className="tc-legend">{t("timelineLegend")}</p>}
        <div className="tc-main">
          <svg className="tc-arc" viewBox="0 0 560 70" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="tc-arc-g" x1="0" x2="1">
                <stop offset="0" stopColor="#fff" stopOpacity="0" />
                <stop offset="0.25" stopColor="#fff" stopOpacity="0.45" />
                <stop offset="0.5" stopColor="#fff" stopOpacity="0.7" />
                <stop offset="0.75" stopColor="#fff" stopOpacity="0.45" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d="M4 66 Q280 -10 556 66" fill="none" stroke="url(#tc-arc-g)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </svg>
          <button type="button" className="tc-date num" title={t("pickDate")} onClick={() => picker.current?.showPicker()}>
            {date}
          </button>
          <input
            ref={picker}
            className="tc-picker"
            type="date"
            tabIndex={-1}
            aria-label={t("pickDate")}
            min="2010-01-01"
            max={iso(now).slice(0, 10)}
            value={iso(c.t).slice(0, 10)}
            onChange={(e) => pickDate(e.target.value)}
          />
          <div className="tc-center">
            <span className="tc-rate">{rate}</span>
            <div className="tc-dialrow">
              <button type="button" className="tc-step" aria-label={t("slower")} onClick={() => step(-1)}>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M8 3 4 7l4 4M12 3 8 7l4 4" fill="none" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </button>
              <button
                type="button"
                className={`tc-dial${c.playing ? " on" : ""}`}
                aria-label={c.playing ? t("pause") : t("play")}
                aria-pressed={c.playing}
                onClick={() => setClock(viewer, { playing: !c.playing })}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  {c.playing ? <path d="M5 3v10M11 3v10" stroke="currentColor" strokeWidth="1.6" /> : <path d="M5 2.5v11l9-5.5z" fill="currentColor" />}
                </svg>
              </button>
              <button type="button" className="tc-step" aria-label={t("faster")} onClick={() => step(1)}>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M6 3l4 4-4 4M2 3l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </button>
            </div>
          </div>
          <span className="tc-time num">
            {time}
            <small>UTC</small>
          </span>
        </div>
      </section>
      <button
        type="button"
        className={`tc-live${live ? " on" : ""}`}
        aria-pressed={live}
        title={live ? undefined : t("backToLive")}
        onClick={() => setClock(viewer, { t: Date.now(), rate: 1, playing: true })}
      >
        <i aria-hidden="true" />
        {t("live")}
      </button>
    </>
  );
}
