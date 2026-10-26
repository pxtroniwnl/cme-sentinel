import type { Catalog, CmePayload, FeaturedCase, SpaceWeatherPayload } from "./types";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

export const loadCatalog = () => getJson<Catalog>("/data/catalog.json");

export const loadSpaceWeather = () =>
  getJson<SpaceWeatherPayload>("/api/spaceweather", { cache: "no-store" });

export const loadCme = () => getJson<CmePayload>("/api/cme", { cache: "no-store" });

export const loadCases = () => getJson<{ cases: FeaturedCase[] }>("/data/cases.json").then((d) => d.cases);
