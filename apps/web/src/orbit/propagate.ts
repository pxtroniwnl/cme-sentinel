import { eciToGeodetic, gstime, propagate, twoline2satrec } from "satellite.js";

export interface ClientPoint {
  lat: number;
  lon: number;
  altKm: number;
}

/**
 * Paridad con `cme_sentinel_core.propagation.sgp4`: mismo SGP4, misma GMST
 * (`gstime`), mismo geodésico WGS-84. Los valores congelados en
 * `fixtures.json` los produjo esa cadena validada; divergencias > 0.01°
 * rompen el test de paridad.
 */
export function propagateTle(line1: string, line2: string, atMs: number): ClientPoint | null {
  let rec;
  try {
    rec = twoline2satrec(line1, line2);
  } catch {
    return null;
  }
  if (!rec) return null;

  const date = new Date(atMs);
  const state = propagate(rec, date);
  if (typeof state.position !== "object" || state.position === null) return null;
  const { x, y, z } = state.position;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;

  const geo = eciToGeodetic(state.position, gstime(date));
  if (!Number.isFinite(geo.latitude) || !Number.isFinite(geo.longitude)) return null;

  const lat = (geo.latitude * 180) / Math.PI;
  const lon = ((((geo.longitude * 180) / Math.PI + 180) % 360) + 360) % 360 - 180;
  return { lat, lon, altKm: geo.height };
}
