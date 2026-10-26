import { describe, expect, it } from "vitest";
import type { CatalogObject, Regime } from "../data/types";
import { applyFilters, constellationGroups, groupOf, search, type Filters } from "./filters";

const mk = (id: number, name: string, regime: Regime, cospar = `2000-${id}A`): CatalogObject =>
  ({ id, name, cospar, type: "PAY", owner: "US", regime, perigee_km: 0, apogee_km: 0 }) as CatalogObject;

const objs = [
  mk(25544, "ISS (ZARYA)", "LEO", "1998-067A"),
  mk(1, "STARLINK-1", "LEO"),
  mk(2, "GOES 16", "GEO"),
];

const empty = (): Filters => ({
  regimes: new Set(),
  types: new Set(),
  owners: new Set(),
  groups: new Set(),
  query: "",
});

describe("filters", () => {
  it("empty filters show all", () => {
    expect(Array.from(applyFilters(objs, empty()))).toEqual([1, 1, 1]);
  });

  it("regime LEO hides GEO", () => {
    const f = { ...empty(), regimes: new Set<Regime>(["LEO"]) };
    expect(Array.from(applyFilters(objs, f))).toEqual([1, 1, 0]);
  });

  it("query that matches nothing gives all-zero mask and search returns []", () => {
    const f = { ...empty(), query: "zzzz" };
    expect(Array.from(applyFilters(objs, f))).toEqual([0, 0, 0]);
    expect(search(objs, "zzzz")).toEqual([]);
  });

  it("query filters the mask by name", () => {
    expect(Array.from(applyFilters(objs, { ...empty(), query: "iss" }))).toEqual([1, 0, 0]);
    expect(Array.from(applyFilters(objs, { ...empty(), query: "ISS" }))).toEqual([1, 0, 0]);
  });

  it('search "25544" finds ISS', () => {
    expect(search(objs, "25544")).toEqual([0]);
  });

  it('search "starlínk" ignores accents', () => {
    expect(search(objs, "starlínk")).toEqual([1]);
  });

  it("constellation groups need 20 or more", () => {
    const many = Array.from({ length: 20 }, (_, i) => mk(i, `STARLINK-${i}`, "LEO"));
    const yr = Array.from({ length: 20 }, (_, i) => mk(200 + i, `2026-${i}`, "LEO"));
    const g = constellationGroups([...many, ...yr, mk(99, "ONEWEB-1", "LEO")]);
    expect(g.has("2026")).toBe(false);
    expect(g.get("STARLINK")).toBe(20);
    expect(g.has("ONEWEB")).toBe(false);
    expect(groupOf("STARLINK-5", g)).toBe("STARLINK");
    expect(groupOf("ISS (ZARYA)", g)).toBeNull();
  });
});
