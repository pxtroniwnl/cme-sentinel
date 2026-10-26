import { useEffect, useId, useMemo, useState } from "react";
import type { CatalogObject } from "../data/types";
import { search } from "../lib/filters";

const T = {
  label: "Buscar satélite",
  placeholder: "Nombre, COSPAR o NORAD",
  none: "Sin resultados",
};

type Props = { objs: CatalogObject[]; onSelect: (i: number) => void; onQuery: (q: string) => void };

export default function SearchBox({ objs, onSelect, onQuery }: Props) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const listId = useId();
  const results = useMemo(() => search(objs, q), [objs, q]);

  useEffect(() => {
    const id = setTimeout(() => onQuery(q), 150);
    return () => clearTimeout(id);
  }, [q, onQuery]);

  const pick = (i: number) => {
    setOpen(false);
    setQ(objs[i].name);
    onSelect(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setCursor((c) => Math.min(c + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter" && open && results[cursor] !== undefined) {
      e.preventDefault();
      pick(results[cursor]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="panel search">
      <input
        type="search"
        role="combobox"
        aria-label={T.label}
        aria-expanded={open && q !== ""}
        aria-controls={listId}
        aria-activedescendant={open && results.length ? `${listId}-${cursor}` : undefined}
        placeholder={T.placeholder}
        value={q}
        autoComplete="off"
        onChange={(e) => {
          setQ(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKey}
      />
      {open && q.trim() !== "" && (
        <ul id={listId} role="listbox" className="results">
          {results.length === 0 && <li className="none">{T.none}</li>}
          {results.map((i, k) => (
            <li
              key={i}
              id={`${listId}-${k}`}
              role="option"
              aria-selected={k === cursor}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(i);
              }}
              onMouseEnter={() => setCursor(k)}
            >
              <span>{objs[i].name}</span>
              <small>{objs[i].id}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
