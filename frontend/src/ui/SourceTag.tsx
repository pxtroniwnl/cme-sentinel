import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT, type Messages } from "../i18n";
import { SOURCES, type SourceId } from "../lib/provenance";

const POP_W = 300;

export default function SourceTag({ id, compact }: { id: SourceId; compact?: boolean }) {
  const t = useT();
  const src = SOURCES[id];
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const popId = useId();
  const k = (part: string) => t(`src_${id}_${part}` as keyof Messages);
  const kinds = src.kinds.map((x) => t(`kind_${x}` as keyof Messages)).join(" + ");

  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") {
          setPos(null);
          btn.current?.focus();
        }
        return;
      }
      const target = e.target as Node;
      if (!pop.current?.contains(target) && !btn.current?.contains(target)) setPos(null);
    };
    const drop = () => setPos(null);
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", close);
    window.addEventListener("resize", drop);
    window.addEventListener("scroll", drop, true);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", drop);
      window.removeEventListener("scroll", drop, true);
    };
  }, [pos]);

  const toggle = () => {
    if (pos) return setPos(null);
    const r = btn.current!.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left), window.innerWidth - POP_W - 8);
    const up = r.bottom > window.innerHeight * 0.6;
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, up });
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`src-tag src-${src.kinds[0]}${compact ? " compact" : ""}`}
        aria-expanded={!!pos}
        aria-controls={pos ? popId : undefined}
        aria-label={t("srcTitle", { name: k("name") })}
        onClick={toggle}
      >
        <i aria-hidden="true" />
        {compact ? src.label : `${src.label} · ${kinds}`}
      </button>
      {pos &&
        createPortal(
        <div
          ref={pop}
          id={popId}
          role="dialog"
          aria-label={t("srcTitle", { name: k("name") })}
          className={`panel src-pop${pos.up ? " up" : ""}`}
          style={{ left: pos.left, top: pos.top, width: POP_W }}
        >
          <p className="src-pop-name">{k("name")}</p>
          <dl>
            <dt>{t("srcWhat")}</dt>
            <dd>{k("what")}</dd>
            <dt>{t("srcFrom")}</dt>
            <dd>
              <a href={src.url} target="_blank" rel="noreferrer">
                {src.label}
                <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M3 2h5v5M8 2 2.5 7.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              </a>
            </dd>
            <dt>{t("srcMethod")}</dt>
            <dd>{kinds}</dd>
            <dt>{t("srcUpdates")}</dt>
            <dd>{k("updates")}</dd>
            <dt>{t("srcLimit")}</dt>
            <dd>{k("limit")}</dd>
          </dl>
        </div>,
          document.body,
        )}
    </>
  );
}
