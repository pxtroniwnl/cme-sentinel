import type { RiskLevel, SatelliteRisk } from "./api";

/**
 * Clasificacion de satelites para los filtros rapidos.
 *
 * HONESTIDAD DEL DATO: el payload de riesgo NO trae ni nombre ni constelacion
 * (`SatelliteRisk` solo tiene `norad_id`, `altitude_km` y niveles). Todo lo de
 * abajo es una INFERENCIA sobre esos dos campos, no un dato de catalogo:
 *
 * - `orbitRegime` sale de `altitude_km`, que si es fisico y no admite
 *   discusion: LEO hasta 2.000 km, MEO hasta 35.000 km, GEO en la banda de
 *   35.786 km.
 * - `starlink` se deduce por banda de NORAD mas altitud LEO. Es una
 *   aproximacion gruesa: cubre losinx launches de Starlink sin mantener un
 *   catalogo, y puede capturar algun objeto no-Starlink de la misma banda.
 * - `gnss` NO se puede derivar sin catalogo. Se aproxima como "banda MEO de
 *   navegacion, no Starlink" (GPS, Galileo, GLONASS y BeiDou caen ahi), y la
 *   UI lo rotula como aproximado para que no se lea como hecho.
 *
 * Cuando exista catalogo, estas tres funciones son el unico punto a cambiar.
 */

export type OrbitRegime = "leo" | "meo" | "geo" | "unknown";
export type ConstellationFilter = "all" | "starlink" | "gnss" | "leo" | "geo";

/** GEO practico: la Processed y la graveyard de la estacion geoaw%. */
export const GEO_ALT_KM = 35_786;
export const LEO_MAX_KM = 2_000;
export const GEO_MIN_KM = 35_000;

/** Banda de NORAD donde vive la mayor parte de Starlink. */
const STARLINK_NORAD_MIN = 43_000;
const STARLINK_NORAD_MAX = 60_000;

/** GPS, Galileo, GLONASS, BeiDou: todos caen en esta franja de altitud. */
const GNSS_MIN_KM = 18_000;
const GNSS_MAX_KM = 24_500;

export interface FilterOption {
  id: ConstellationFilter;
  label: string;
  /** Se muestra como `title`: deja claro que el filtro es una inferencia. */
  hint: string;
}

export const CONSTELLATION_FILTERS: readonly FilterOption[] = [
  { id: "all", label: "Todos", hint: "Sin filtro" },
  { id: "starlink", label: "Starlink", hint: "Familia estimada por banda de NORAD y altitud LEO" },
  { id: "gnss", label: "GNSS", hint: "Aproximado: banda MEO de navegacion, sin catalogo GNSS" },
  { id: "leo", label: "LEO", hint: "Altitud menor a 2.000 km" },
  { id: "geo", label: "GEO", hint: "Banda geoestacionaria, ~35.786 km" },
];

export function orbitRegime(altitudeKm: number | null): OrbitRegime {
  if (altitudeKm === null || !Number.isFinite(altitudeKm)) return "unknown";
  if (altitudeKm < LEO_MAX_KM) return "leo";
  if (altitudeKm >= GEO_MIN_KM) return "geo";
  return "meo";
}

export function isStarlink(sat: SatelliteRisk): boolean {
  return (
    sat.norad_id >= STARLINK_NORAD_MIN &&
    sat.norad_id <= STARLINK_NORAD_MAX &&
    orbitRegime(sat.altitude_km) === "leo"
  );
}

export function isGnssApprox(sat: SatelliteRisk): boolean {
  const alt = sat.altitude_km;
  if (alt === null || !Number.isFinite(alt)) return false;
  if (isStarlink(sat)) return false;
  return alt >= GNSS_MIN_KM && alt <= GNSS_MAX_KM;
}

export interface RiskSummary {
  total: number;
  high: number;
  medium: number;
  low: number;
  none: number;
}

export function riskSummary(sats: readonly SatelliteRisk[]): RiskSummary {
  const out: RiskSummary = { total: sats.length, high: 0, medium: 0, low: 0, none: 0 };
  for (const sat of sats) out[byLevel(sat.level)] += 1;
  return out;
}

function byLevel(level: RiskLevel): "high" | "medium" | "low" | "none" {
  if (level >= 3) return "high";
  if (level === 2) return "medium";
  if (level === 1) return "low";
  return "none";
}

/**
 * Filtra por familia/regimen y por busqueda instantanea. La busqueda acepta el
 * NORAD exacto o un prefijo, y tambien la palabra de la constelacion
 * ("starlink", "gnss", "leo", "geo") porque no hay campo de nombre.
 */
export function filterSatellites(
  sats: readonly SatelliteRisk[],
  filter: ConstellationFilter,
  query: string,
): SatelliteRisk[] {
  const needle = query.trim().toLowerCase();
  // La palabra de constelacion se busca contra TODAS las opciones, no solo la
  // activa: con el filtro en "Todos", "starlink" tiene que encontrar Starlink.
  const keyword = CONSTELLATION_FILTERS.find((o) => o.label.toLowerCase() === needle)?.id ?? null;
  return sats.filter((sat) => {
    if (!matchesFilter(sat, filter)) return false;
    if (needle === "") return true;
    if (String(sat.norad_id).includes(needle)) return true;
    return keyword !== null && matchesFilter(sat, keyword);
  });
}

export function matchesFilter(sat: SatelliteRisk, filter: ConstellationFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "starlink":
      return isStarlink(sat);
    case "gnss":
      return isGnssApprox(sat);
    case "leo":
      return orbitRegime(sat.altitude_km) === "leo";
    case "geo":
      return orbitRegime(sat.altitude_km) === "geo";
  }
}

/** Etiqueta corta de la familia/regimen para la columna de la tabla. */
export function familyLabel(sat: SatelliteRisk): string {
  if (isStarlink(sat)) return "Starlink";
  if (isGnssApprox(sat)) return "GNSS aprox.";
  switch (orbitRegime(sat.altitude_km)) {
    case "leo":
      return "LEO";
    case "meo":
      return "MEO";
    case "geo":
      return "GEO";
    case "unknown":
      return "sin altitud";
  }
}

/**
 * Severidad de velocidad del frente. Los cortes son de clase, no depronostico:
 * describen el tramo del rango de DONKI, no el efecto en la Tierra.
 */
export type SpeedSeverity = "lenta" | "media" | "rapida";

export function speedSeverity(speedKms: number | null): SpeedSeverity | null {
  if (speedKms === null || !Number.isFinite(speedKms)) return null;
  if (speedKms < 500) return "lenta";
  if (speedKms < 1_000) return "media";
  return "rapida";
}
