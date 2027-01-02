import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { loadCases, loadCme } from "../data/load";
import type { CmeEvent, FeaturedCase } from "../data/types";
import { useLang, useT, type Messages } from "../i18n";
import { headingToEarth } from "../lib/cme";
import { MODELS } from "../lib/provenance";
import { CASE_IDS } from "../lib/route";
import type { CmeFeed } from "../lib/status";
import SourceTag from "../ui/SourceTag";
import Logo from "../ui/Logo";
import TopBar, { REPO } from "../ui/TopBar";
import { useSpaceWeather } from "../ui/useSpaceWeather";
import NowStrip from "./NowStrip";
import SolarWind from "./SolarWind";
import Starfield from "./Starfield";
import { useReveal } from "./useReveal";

const CROPS = ["18% 30%", "52% 28%", "30% 42%", "78% 34%", "88% 30%", "60% 34%"];

export default function Landing() {
  const t = useT();
  const [lang] = useLang();
  const [cases, setCases] = useState<FeaturedCase[] | null>(null);
  const [cmes, setCmes] = useState<CmeEvent[]>([]);
  const [cmeFeed, setCmeFeed] = useState<CmeFeed>("loading");
  const { sw, now, failed } = useSpaceWeather();
  const root = useRef<HTMLDivElement>(null);
  const earth = useRef<HTMLDivElement>(null);
  useReveal(root);

  useEffect(() => {
    let dead = false;
    loadCme().then(
      (p) => {
        if (dead) return;
        setCmes(p.source.ok ? p.cmes : []);
        setCmeFeed(p.source.ok ? "ok" : "down");
      },
      () => !dead && setCmeFeed("down"),
    );
    return () => {
      dead = true;
    };
  }, []);

  const earthRect = useCallback(() => earth.current?.getBoundingClientRect() ?? null, []);
  const kp = sw?.latest.kp ?? 0;

  useEffect(() => {
    loadCases().then(setCases, () => setCases(null));
  }, []);

  useEffect(() => {
    document.title = t("metaTitle");
  }, [t]);

  const k = (id: string, part: "title" | "date" | "summary") => `case_${id}_${part}` as keyof Messages;
  const fromJson = (id: string) => cases?.find((c) => c.id === id);

  return (
    <div className="landing" ref={root}>
      <TopBar>
        <a className="btn btn-quiet" href="/visor">
          {t("openViewer")}
        </a>
      </TopBar>

      <section className="hero">
        <Starfield />
        <SolarWind speed={sw?.latest.speed} cmeIncoming={headingToEarth(cmes, now).length > 0} target={earthRect} />
        <div className="earth" ref={earth} aria-hidden="true" style={{ "--aurora": Math.min(1, 0.25 + kp / 7) } as CSSProperties} />
        <div className="hero-copy">
          <div className="hero-text" data-reveal>
            <h1>{t("heroTitle")}</h1>
            <p className="lead">{t("heroLead")}</p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="/visor">
                {t("openViewer")}
              </a>
              <a className="btn btn-quiet" href={REPO} target="_blank" rel="noreferrer">
                {t("footerRepo")}
              </a>
              <span className="hero-note">
                {t("heroNote")}
                <br />
                {t("desktopNote")}
              </span>
            </div>
          </div>
          <NowStrip sw={sw} swFailed={failed} cmes={cmes} cmeFeed={cmeFeed} now={now} />
        </div>
      </section>

      <section className="band paths" aria-labelledby="paths-title">
        <div className="wrap">
          <div className="band-head" data-reveal>
            <h2 id="paths-title">{t("pathsTitle")}</h2>
            <p>{t("pathsLead")}</p>
          </div>
          <div className="path-grid">
            {(
              [
                ["pathOrbitTitle", "pathOrbitWhen", "pathOrbitText", "orbit"],
                ["pathElecTitle", "pathElecWhen", "pathElecText", "elec"],
              ] as const
            ).map(([title, when, text, kind]) => (
              <article key={kind} className={`panel path path-${kind}`} data-reveal style={{ "--d": kind === "elec" ? 1 : 0 } as CSSProperties}>
                <PathFigure kind={kind} />
                <h3>{t(title)}</h3>
                <p className="meta">{t(when)}</p>
                <p>{t(text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="band cases" aria-labelledby="cases-title">
        <div className="wrap">
          <div className="band-head" data-reveal>
            <h2 id="cases-title">{t("casesTitle")}</h2>
            <p>{t("casesLead")}</p>
          </div>
          <ul className="case-list">
            {CASE_IDS.map((id, i) => {
              const c = fromJson(id);
              return (
                <li key={id} data-reveal style={{ "--d": i % 2 } as CSSProperties}>
                  <a className="panel event-card" href={`/visor?caso=${id}`}>
                    <div className="event-text">
                      <h3>{c ? (lang === "en" ? c.title_en : c.title_es) : t(k(id, "title"))}</h3>
                      <p className="meta">{t(k(id, "date"))}</p>
                      <p>{c ? (lang === "en" ? c.summary_en : c.summary_es) : t(k(id, "summary"))}</p>
                      <span className="event-link">{t("caseOpen")}</span>
                    </div>
                    <div className="event-img" style={{ backgroundPosition: CROPS[i] }} aria-hidden="true">
                      <svg className="event-orbit" viewBox="0 0 100 100" preserveAspectRatio="none">
                        <ellipse cx="50" cy="50" rx="44" ry="16" transform="rotate(-18 50 50)" pathLength={100} />
                      </svg>
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="band sources" aria-labelledby="sources-title">
        <div className="wrap">
          <div className="band-head" data-reveal>
            <h2 id="sources-title">{t("sourcesTitle")}</h2>
          </div>
          <h3 className="source-group">{t("sourcesPortals")}</h3>
          <dl className="source-list">
            {(
              [
                ["srcCelestrak", "srcCelestrakText"],
                ["srcSwpc", "srcSwpcText"],
                ["srcDonki", "srcDonkiText"],
              ] as const
            ).map(([name, text]) => (
              <div key={name}>
                <dt>{t(name)}</dt>
                <dd>{t(text)}</dd>
              </div>
            ))}
          </dl>
          <h3 className="source-group">{t("sourcesModels")}</h3>
          <dl className="source-list models">
            {MODELS.map((id) => (
              <div key={id}>
                <dt>{t(`src_${id}_name` as keyof Messages)}</dt>
                <dd>{t(`src_${id}_what` as keyof Messages)}</dd>
                <dd className="source-tags">
                  <SourceTag id={id} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <footer className="site-foot">
        <div className="wrap">
          <div className="foot-brand">
            <Logo />
            <span className="wordmark">CME Sentinel</span>
          </div>
          <div className="foot-meta">
            <p>{t("footerNote")}</p>
            <p>CelesTrak · NOAA SWPC · NASA DONKI</p>
            <a href={REPO}>{t("footerRepo")}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

const REDUCED = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const FALL = "M8 36 C70 30 120 40 160 58 S220 92 232 100";

function PathFigure({ kind }: { kind: "orbit" | "elec" }) {
  return kind === "orbit" ? (
    <svg className="path-fig" viewBox="0 0 240 120" aria-hidden="true">
      <path className="atmo-glow" d="M0 112 Q120 76 240 112" fill="none" stroke="#09c" strokeWidth="1" opacity=".7" />
      <path className="atmo" d="M0 120 Q120 90 240 120" fill="#0b2a36" />
      <path className="traj" d={FALL} fill="none" stroke="#ffcb47" strokeWidth="1.2" strokeDasharray="3 4" />
      <circle cx="8" cy="36" r="3" fill="#fff" />
      <circle className="faller" r="3" fill="#ffcb47" cx={REDUCED ? 232 : 0} cy={REDUCED ? 100 : 0}>
        {!REDUCED && <animateMotion dur="4.5s" repeatCount="indefinite" path={FALL} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.5 0 0.9 0.6" />}
      </circle>
    </svg>
  ) : (
    <svg className="path-fig" viewBox="0 0 240 120" aria-hidden="true">
      <rect className="chip" x="96" y="40" width="48" height="40" fill="none" stroke="#fff" strokeOpacity=".6" />
      <path d="M104 52h32M104 60h32M104 68h20" stroke="#fff" strokeOpacity=".35" />
      {[14, 34, 58, 82, 100].map((y, i) => (
        <path
          key={y}
          className="ray"
          d={`M${10 + i * 6} ${y} L${120} 60`}
          stroke="#ffcb47"
          strokeWidth="1"
          opacity={0.25 + i * 0.12}
          style={{ animationDelay: `${i * 0.37}s` }}
        />
      ))}
      <path d="M144 60 L230 60" stroke="#fff" strokeOpacity=".2" strokeDasharray="2 4" />
      <circle className="hit" cx="120" cy="60" r="3" fill="#ffcb47" />
    </svg>
  );
}
