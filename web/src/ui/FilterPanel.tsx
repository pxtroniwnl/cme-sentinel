import type { Regime } from "../data/types";
import { REGIME_COLORS } from "../globe/satelliteLayer";
import type { Filters } from "../lib/filters";

const T = {
  title: "Filtros",
  visible: "objetos visibles",
  empty: "Ningún objeto coincide con los filtros.",
  clear: "Limpiar",
  regime: "Régimen",
  type: "Tipo",
  owner: "País u operador",
  group: "Constelación",
  types: { PAY: "Carga útil", "R/B": "Cohete", DEB: "Escombro", UNK: "Desconocido" } as Record<string, string>,
};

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
    <aside className="panel filters" aria-label={T.title}>
      <header>
        <h2>{T.title}</h2>
        {active && (
          <button
            type="button"
            className="link"
            onClick={() =>
              onChange({ ...filters, regimes: new Set(), types: new Set(), owners: new Set(), groups: new Set() })
            }
          >
            {T.clear}
          </button>
        )}
      </header>
      <p className="count" aria-live="polite">
        <b>{count.toLocaleString("es")}</b> {T.visible}
      </p>
      {count === 0 && <p className="empty">{T.empty}</p>}
      <h3>{T.regime}</h3>
      {chips("regimes", REGIMES, (v) => v, (v) => REGIME_COLORS[v as Regime])}
      <h3>{T.type}</h3>
      {chips("types", types, (v) => T.types[v] ?? v)}
      <h3>{T.group}</h3>
      {chips("groups", groups, (v) => v)}
      <h3>{T.owner}</h3>
      {chips("owners", owners, (v) => v)}
    </aside>
  );
}
