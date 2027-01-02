export type Regime = "LEO" | "MEO" | "GEO" | "HEO" | "UNKNOWN";

export interface OMM {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  EPOCH: string;
  MEAN_MOTION: number;
  ECCENTRICITY: number;
  INCLINATION: number;
  RA_OF_ASC_NODE: number;
  ARG_OF_PERICENTER: number;
  MEAN_ANOMALY: number;
  EPHEMERIS_TYPE: number;
  CLASSIFICATION_TYPE: string;
  NORAD_CAT_ID: number;
  ELEMENT_SET_NO: number;
  REV_AT_EPOCH: number;
  BSTAR: number;
  MEAN_MOTION_DOT: number;
  MEAN_MOTION_DDOT: number;
}

export interface CatalogObject {
  id: number;
  name: string;
  cospar: string;
  type: string;
  owner: string;
  regime: Regime;
  perigee_km: number;
  apogee_km: number;
  omm: OMM;
}

export interface SourceStatus {
  ok: boolean;
  fetched_at: string;
  latest_sample: string | null;
  error: string | null;
}

export interface Catalog {
  generated_at: string;
  source: SourceStatus;
  objects: CatalogObject[];
}

export interface WindPoint {
  t: string;
  speed: number | null;
  density: number | null;
  bz_min: number | null;
  bt_max: number | null;
}

export interface SpaceWeatherPayload {
  series: {
    wind: WindPoint[];
    kp: { t: string; kp: number }[];
    protons10: { t: string; flux: number }[];
  };
  latest: {
    speed: number | null;
    density: number | null;
    bz_min: number | null;
    bt_max: number | null;
    kp: number | null;
    protons10: number | null;
    t_wind: string | null;
    t_kp: string | null;
    t_protons: string | null;
  };
  status: { g: number; s: number; storm: boolean; sep: boolean };
  flare_alert?: FlareAlert | null;
  generated_at: string;
  sources: Record<"swpc_wind" | "swpc_mag" | "swpc_kp" | "swpc_protons", SourceStatus> & { swpc_xray?: SourceStatus };
}

export interface CmeEvent {
  id: string;
  start: string;
  t21_5?: string | null;
  lat?: number | null;
  lon?: number | null;
  half_angle?: number | null;
  speed: number | null;
  type?: string | null;
  earth_directed: boolean;
  earth_arrival: string | null;
  linked?: string[];
  note?: string | null;
  sep_risk?: SepRisk | null;
}

export interface SepRisk {
  level: "low" | "medium" | "high";
  p: number;
  model: string;
}

export interface Storm {
  id: string;
  start: string;
  kp_max: number | null;
  linked: string[];
}

export interface CmePayload {
  start?: string;
  end?: string;
  source: SourceStatus;
  cmes: CmeEvent[];
  storms?: Storm[];
}

export interface FeaturedCase {
  id: string;
  start: string;
  end: string;
  focus: string;
  title_es: string;
  title_en: string;
  summary_es: string;
  summary_en: string;
  cmes: CmeEvent[];
  storms: Storm[];
}

export interface FlareAlert {
  status: "pending" | "confirmed" | "withdrawn";
  class: string | null;
  peak: string;
  p_fast: number;
  p_located: number | null;
  lon: number | null;
  model: string;
}
