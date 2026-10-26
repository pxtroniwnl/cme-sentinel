import type { CatalogObject, Regime } from "../data/types";

export type Filters = {
  regimes: Set<Regime>;
  types: Set<string>;
  owners: Set<string>;
  groups: Set<string>;
  query: string;
};

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const index = new WeakMap<CatalogObject[], { name: string; cospar: string }[]>();

const indexOf = (objs: CatalogObject[]) => {
  let ix = index.get(objs);
  if (!ix) {
    ix = objs.map((o) => ({ name: norm(o.name), cospar: norm(o.cospar) }));
    index.set(objs, ix);
  }
  return ix;
};

const matches = (ix: { name: string; cospar: string }, o: CatalogObject, q: string) =>
  ix.name.includes(q) || ix.cospar === q || String(o.id) === q;

export function constellationGroups(objs: CatalogObject[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const o of objs) {
    const p = o.name.split(/[ -]/)[0];
    if (p && !/^\d+$/.test(p)) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  for (const [k, n] of counts) if (n < 20) counts.delete(k);
  return counts;
}

export function groupOf(name: string, groups: Map<string, number>): string | null {
  const p = name.split(/[ -]/)[0];
  return groups.has(p) ? p : null;
}

export function applyFilters(objs: CatalogObject[], f: Filters): Uint8Array {
  const q = norm(f.query);
  const groups = f.groups.size ? constellationGroups(objs) : null;
  const ix = q ? indexOf(objs) : null;
  const mask = new Uint8Array(objs.length);
  for (let i = 0; i < objs.length; i++) {
    const o = objs[i];
    if (f.regimes.size && !f.regimes.has(o.regime)) continue;
    if (f.types.size && !f.types.has(o.type)) continue;
    if (f.owners.size && !f.owners.has(o.owner)) continue;
    if (groups) {
      const g = groupOf(o.name, groups);
      if (!g || !f.groups.has(g)) continue;
    }
    if (ix && !matches(ix[i], o, q)) continue;
    mask[i] = 1;
  }
  return mask;
}

export function search(objs: CatalogObject[], query: string, limit = 8): number[] {
  const q = norm(query);
  if (!q) return [];
  const ix = indexOf(objs);
  const out: number[] = [];
  for (let i = 0; i < objs.length && out.length < limit; i++) {
    if (matches(ix[i], objs[i], q)) out.push(i);
  }
  return out;
}
