import { useEffect, useId, useRef, useState } from "react";
import type { Regime } from "../data/types";
import { REGIME_COLORS } from "../globe/satelliteLayer";
import { useT, type Messages } from "../i18n";
import { SOURCE_IDS } from "../lib/provenance";
import SourceTag from "./SourceTag";

const KEYS = ["creditsCesium", "creditsTextures", "creditsCelestrak", "creditsSwpc", "creditsDonki", "creditsModels", "creditsScale"] as const;
const REGIMES: Regime[] = ["LEO", "MEO", "GEO", "HEO"];

export default function Help() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", close);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("pointerdown", close);
    };
  }, [open]);

  return (
    <div className="credits" ref={ref}>
      <button type="button" className="credits-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {t("help")}
      </button>
      {open && (
        <div id={id} className="panel credits-pop help-pop" role="dialog" aria-label={t("helpTitle")}>
          <h2 className="panel-title">{t("helpTitle")}</h2>
          <p className="help-lead">{t("helpLead")}</p>
          <h3>{t("helpSatellites")}</h3>
          <ul className="help-legend">
            {REGIMES.map((r) => (
              <li key={r}>
                <i style={{ background: REGIME_COLORS[r] }} aria-hidden="true" />
                <span>{t(`regimeDesc_${r}`)}</span>
              </li>
            ))}
          </ul>
          <h3>{t("helpCmes")}</h3>
          <ul className="help-legend">
            <li>
              <i className="is-earth" aria-hidden="true" />
              <span>{t("helpCmeEarth")}</span>
            </li>
            <li>
              <i className="tick" aria-hidden="true" />
              <span>{t("helpTimeline")}</span>
            </li>
          </ul>
          <h3>{t("sourcesMethods")}</h3>
          <ul className="help-sources">
            {SOURCE_IDS.map((id) => (
              <li key={id}>
                <b>{t(`src_${id}_name` as keyof Messages)}</b>
                <SourceTag id={id} />
              </li>
            ))}
          </ul>
          <h3>{t("creditsTitle")}</h3>
          <ul>
            {KEYS.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
