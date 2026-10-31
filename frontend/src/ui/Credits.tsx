import { useEffect, useId, useRef, useState } from "react";
import { useT } from "../i18n";

const KEYS = ["creditsCesium", "creditsTextures", "creditsCelestrak", "creditsSwpc", "creditsDonki", "creditsModels", "creditsScale"] as const;

export default function Credits() {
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
        {t("credits")}
      </button>
      {open && (
        <div id={id} className="panel credits-pop" role="dialog" aria-label={t("creditsTitle")}>
          <h2 className="eyebrow">{t("creditsTitle")}</h2>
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
