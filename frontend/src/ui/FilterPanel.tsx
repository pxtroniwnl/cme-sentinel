import { useId, useState } from "react";
import type { Regime } from "../data/types";
import { REGIME_COLORS } from "../globe/satelliteLayer";
import { lookup, useLang, useT } from "../i18n";
import type { Filters } from "../lib/filters";

const REGIMES: Regime[] = ["LEO", "MEO", "GEO", "HEO", "UNKNOWN"];

type Key = "regimes" | "types" | "owners" | "groups";

type Props = {
  filters: Filters;
  onChange: (f: Filters) => void;
  count: number;
  types: string[];
  owners: string[];
  groups: string[];
};

export default function FilterPanel({ filters, onChange, count, types, owners, groups }: Props) {
  const t = useT();
  const [lang] = useLang();
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 700);
  const bodyId = useId();
  const toggle = (key: Key, v: string) => {
    const next = new Set<string>(filters[key]);
    if (!next.delete(v)) next.add(v);
    onChange({ ...filters, [key]: next } as Filters);
  };
  const active = filters.regimes.size + filters.types.size + filters.owners.size + filters.groups.size > 0;

  const chips = (key: Key, values: string[], label: (v: string) => string, dot?: (v: string) => string) => (
    <div className="chips">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          className="chip"
          aria-pressed={filters[key].has(v as never)}
          onClick={() => toggle(key, v)}
        >
          {dot && <i style={{ background: dot(v) }} />}
          {label(v)}
        </button>
      ))}
    </div>
  );

  return (
    <aside className="panel filters" aria-label={t("filtersTitle")}>
      <header>
        <button type="button" className="panel-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
          <span className="eyebrow">{t("filtersTitle")}</span>
          <svg className="chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </button>
        {active && (
          <button
            type="button"
            className="link"
            onClick={() =>
              onChange({ ...filters, regimes: new Set(), types: new Set(), owners: new Set(), groups: new Set() })
            }
          >
            {t("clear")}
          </button>
        )}
      </header>
      <p className="count" aria-live="polite">
        <b>{count.toLocaleString(lang)}</b> {t("visibleObjects")}
      </p>
      {count === 0 && <p className="empty">{t("noMatch")}</p>}
      <div id={bodyId} hidden={!open}>
        <h3>{t("regime")}</h3>
        {chips("regimes", REGIMES, (v) => lookup(t, "regime", v), (v) => REGIME_COLORS[v as Regime])}
        <h3>{t("type")}</h3>
        {chips("types", types, (v) => lookup(t, "type", v))}
        <h3>{t("group")}</h3>
        {chips("groups", groups, (v) => v)}
        <h3>{t("owner")}</h3>
        {chips("owners", owners, (v) => v)}
      </div>
    </aside>
  );
}
