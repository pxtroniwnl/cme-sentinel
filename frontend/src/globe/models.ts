import type { CatalogObject } from "../data/types";

export type ModelSource = "nasa" | "archetype";

export interface ModelInfo {
  key: string;
  url: string;
  label: string;
  source: ModelSource;
  radius: number;
}

const model = (key: string, label: string, source: ModelSource, radius: number): ModelInfo => ({
  key,
  url: `/models/${key}.glb`,
  label,
  source,
  radius,
});

export const MODELS = {
  iss: model("iss", "ISS", "nasa", 69),
  hubble: model("hubble", "Hubble", "nasa", 11),
  terra: model("terra", "Terra", "nasa", 16),
  aqua: model("aqua", "Aqua", "nasa", 10),
  aura: model("aura", "Aura", "nasa", 9),
  landsat: model("landsat", "Landsat 8", "nasa", 7),
  suomi: model("suomi-npp", "Suomi NPP", "nasa", 5),
  goes: model("goes", "GOES-R", "nasa", 9),
  tdrs: model("tdrs", "TDRS", "nasa", 13),
  icesat2: model("icesat2", "ICESat-2", "nasa", 5),
  grace: model("grace", "GRACE", "nasa", 2),
  jason: model("jason", "Sentinel-6", "nasa", 4),
  oco2: model("oco2", "OCO-2", "nasa", 5),
  swift: model("swift", "Swift", "nasa", 4),
  station: model("iss", "ISS", "archetype", 69),
  geoComsat: model("geo-comsat", "SSL-1300", "archetype", 14),
  cubesat: model("cubesat", "CubeSat", "archetype", 0.35),
  starlink: model("starlink", "Starlink", "archetype", 5.4),
  oneweb: model("oneweb", "OneWeb", "archetype", 3),
  gnss: model("gnss", "GNSS", "archetype", 6.5),
  iridium: model("iridium", "Iridium", "archetype", 4.4),
  smallsat: model("smallsat", "smallsat", "archetype", 2.2),
  sat: model("generic-sat", "satellite", "archetype", 5.3),
  rocket: model("generic-rocket", "rocket body", "archetype", 6.2),
  debris: model("generic-debris", "debris", "archetype", 0.6),
} satisfies Record<string, ModelInfo>;

const BY_ID: Record<number, ModelInfo> = {
  25544: MODELS.iss,
  20580: MODELS.hubble,
  25994: MODELS.terra,
  27424: MODELS.aqua,
  28376: MODELS.aura,
  39084: MODELS.landsat,
  49260: MODELS.landsat,
  37849: MODELS.suomi,
  43013: MODELS.suomi,
  54234: MODELS.suomi,
  43613: MODELS.icesat2,
  43476: MODELS.grace,
  43477: MODELS.grace,
  41240: MODELS.jason,
  46984: MODELS.jason,
  40059: MODELS.oco2,
  28485: MODELS.swift,
  48274: MODELS.station,
};

const BY_NAME: [RegExp, ModelInfo][] = [
  [/^GOES \d/, MODELS.goes],
  [/^TDRS/, MODELS.tdrs],
  [/^STARLINK/, MODELS.starlink],
  [/^ONEWEB/, MODELS.oneweb],
  [/NAVSTAR|^GPS\b|GALILEO|^GSAT0|BEIDOU|GLONASS|^QZS/, MODELS.gnss],
  [/^IRIDIUM/, MODELS.iridium],
  [/FLOCK|LEMUR|CUBESAT|DOVE|SPIRE|\bCUBE\b/, MODELS.cubesat],
  [/SKYSAT|ICEYE|CAPELLA|HAWK|NEWSAT|KINEIS|SATELLOGIC|UMBRA/, MODELS.smallsat],
];

export function modelFor(obj: Pick<CatalogObject, "id" | "name" | "type" | "regime">): ModelInfo {
  const known = BY_ID[obj.id];
  if (known) return known;
  const name = (obj.name ?? "").toUpperCase();
  const type = (obj.type ?? "").toUpperCase();
  if (type === "R/B" || type.includes("ROCKET")) return MODELS.rocket;
  if (type === "DEB" || type.includes("DEBRIS")) return MODELS.debris;
  for (const [re, m] of BY_NAME) if (re.test(name)) return m;
  if (/^COSMOS/.test(name) && obj.regime === "MEO") return MODELS.gnss;
  if (obj.regime === "GEO") return MODELS.geoComsat;
  return MODELS.sat;
}
