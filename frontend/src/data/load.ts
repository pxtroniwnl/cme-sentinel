import type { Catalog, SpaceWeatherPayload } from "./types";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

export const loadCatalog = () => getJson<Catalog>("/data/catalog.json");

export const loadSpaceWeather = () =>
  getJson<SpaceWeatherPayload>("/api/spaceweather", { cache: "no-store" });
