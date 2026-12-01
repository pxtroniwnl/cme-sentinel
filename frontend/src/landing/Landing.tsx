import { useEffect, useState } from "react";
import { loadCases } from "../data/load";
import type { FeaturedCase } from "../data/types";
import { useLang, useT, type Messages } from "../i18n";
import { MODELS } from "../lib/provenance";
import { CASE_IDS } from "../lib/route";
import SourceTag from "../ui/SourceTag";
import Logo from "../ui/Logo";
import TopBar from "../ui/TopBar";
import NowStrip from "./NowStrip";
import Starfield from "./Starfield";

const REPO = "https://github.com/pxtroniwnl/cme-sentinel";
const CROPS = ["18% 30%", "52% 28%", "30% 42%", "78% 34%", "88% 30%", "60% 34%"];

export default function Landing() {
  const t = useT();
  const [lang] = useLang();
  const [cases, setCases] = useState<FeaturedCase[] | null>(null);

  useEffect(() => {
    loadCases().then(setCases, () => setCases(null));
  }, []);

  useEffect(() => {
    document.title = t("metaTitle");
  }, [t]);

  const k = (id: string, part: "title" | "date" | "summary") => `case_${id}_${part}` as keyof Messages;
  const fromJson = (id: string) => cases?.find((c) => c.id === id);

  return (
    <div className="landing">
      <TopBar>
        <a className="btn btn-quiet" href="/visor">
          {t("openViewer")}
        </a>
      </TopBar>

      <section className="hero">
        <Starfield />
        <div className="earth" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hero-text">
            <h1>{t("heroTitle")}</h1>
            <p className="lead">{t("heroLead")}</p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="/visor">
                {t("openViewer")}
              </a>
              <span className="hero-note">{t("heroNote")}</span>
            </div>
          </div>
          <NowStrip />
        </div>
      </section>

      <section className="band paths" aria-labelledby="paths-title">
        <div className="wrap">
          <div className="band-head">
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
              <article key={kind} className={`panel path path-${kind}`}>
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
          <div className="band-head">
            <h2 id="cases-title">{t("casesTitle")}</h2>
            <p>{t("casesLead")}</p>
          </div>
          <ul className="case-list">
            {CASE_IDS.map((id, i) => {
              const c = fromJson(id);
              return (
                <li key={id}>
                  <a className="panel event-card" href={`/visor?caso=${id}`}>
                    <div className="event-text">
                      <h3>{c ? (lang === "en" ? c.title_en : c.title_es) : t(k(id, "title"))}</h3>
                      <p className="meta">{t(k(id, "date"))}</p>
                      <p>{c ? (lang === "en" ? c.summary_en : c.summary_es) : t(k(id, "summary"))}</p>
                      <span className="event-link">{t("caseOpen")}</span>
                    </div>
                    <div className="event-img" style={{ backgroundPosition: CROPS[i] }} aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="band sources" aria-labelledby="sources-title">
        <div className="wrap">
          <div className="band-head">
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

function PathFigure({ kind }: { kind: "orbit" | "elec" }) {
  return kind === "orbit" ? (
    <svg className="path-fig" viewBox="0 0 240 120" aria-hidden="true">
      <path d="M0 112 Q120 76 240 112" fill="none" stroke="#09c" strokeWidth="1" opacity=".7" />
      <path d="M0 120 Q120 90 240 120" fill="#0b2a36" />
      <path d="M8 36 C70 30 120 40 160 58 S220 92 232 100" fill="none" stroke="#ffcb47" strokeWidth="1.2" strokeDasharray="3 4" />
      <circle cx="8" cy="36" r="3" fill="#fff" />
      <circle cx="232" cy="100" r="3" fill="#ffcb47" />
    </svg>
  ) : (
    <svg className="path-fig" viewBox="0 0 240 120" aria-hidden="true">
      <rect x="96" y="40" width="48" height="40" fill="none" stroke="#fff" strokeOpacity=".6" />
      <path d="M104 52h32M104 60h32M104 68h20" stroke="#fff" strokeOpacity=".35" />
      {[14, 34, 58, 82, 100].map((y, i) => (
        <path key={y} d={`M${10 + i * 6} ${y} L${120} 60`} stroke="#ffcb47" strokeWidth="1" opacity={0.25 + i * 0.12} />
      ))}
      <path d="M144 60 L230 60" stroke="#fff" strokeOpacity=".2" strokeDasharray="2 4" />
      <circle cx="120" cy="60" r="3" fill="#ffcb47" />
    </svg>
  );
}
